// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PickCompletion, PickRequest, PickRequestKind, ScenePickHit } from './types.js';

interface PickCoordinatorOptions<T = ScenePickHit> {
  readonly onComplete?: (completion: PickCompletion<T>) => void;
  readonly onStaleHover?: (request: PickRequest) => void;
}

interface PickRequestHandle<T = ScenePickHit> {
  readonly request: PickRequest;
  /** Resolves in dispatch order for pointer requests; stale hovers resolve null. */
  readonly result: Promise<T | null>;
}

interface PendingPick<T> {
  readonly request: PickRequest;
  readonly reject: (reason?: unknown) => void;
  readonly resolve: (hit: T | null) => void;
  readonly resolver: (request: PickRequest) => T | null | PromiseLike<T | null>;
}

type PickOutcome<T> = { readonly hit: T | null } | { readonly error: unknown };

interface PendingOrdered<T> extends PendingPick<T> {
  outcome?: PickOutcome<T>;
}

/**
 * Coordinates asynchronous GPU readbacks without imposing GPU ordering. Down,
 * up, and click leave the coordinator in request order. Hover keeps at most one
 * resolver in flight and one latest request queued.
 */
export class PickCoordinator<T = ScenePickHit> {
  #nextSequence = 0;
  #nextOrdered = 1;
  #nextOrderedToRelease = 1;
  #activeHover?: PendingPick<T>;
  #queuedHover?: PendingPick<T>;
  readonly #ordered = new Map<number, PendingOrdered<T>>();
  readonly #onComplete?: (completion: PickCompletion<T>) => void;
  readonly #onStaleHover?: (request: PickRequest) => void;

  constructor(options: PickCoordinatorOptions<T> = {}) {
    this.#onComplete = options.onComplete;
    this.#onStaleHover = options.onStaleHover;
  }

  get latestSequence(): number {
    return this.#nextSequence;
  }

  /** Invalidates hover work without disturbing ordered pointer requests. */
  cancelHover(): void {
    const active = this.#activeHover;
    const queued = this.#queuedHover;
    this.#activeHover = undefined;
    this.#queuedHover = undefined;
    if (active) this.#settleStaleHover(active);
    if (queued) this.#settleStaleHover(queued);
  }

  request(
    kind: PickRequestKind,
    resolver: (request: PickRequest) => T | null | PromiseLike<T | null>
  ): PickRequestHandle<T> {
    const request: PickRequest = Object.freeze({ kind, sequence: ++this.#nextSequence });
    const result = new Promise<T | null>((resolve, reject) => {
      const pending = { request, resolver, resolve, reject };
      if (kind !== 'hover') {
        this.#requestOrdered(pending);
      } else if (!this.#activeHover) {
        this.#startHover(pending);
      } else {
        if (this.#queuedHover) this.#settleStaleHover(this.#queuedHover);
        this.#queuedHover = pending;
      }
    });
    return { request, result };
  }

  #startHover(pending: PendingPick<T>): void {
    this.#activeHover = pending;
    this.#read(pending, outcome => this.#settleActiveHover(pending, outcome));
  }

  #settleActiveHover(pending: PendingPick<T>, outcome: PickOutcome<T>): void {
    if (this.#activeHover !== pending) return;
    try {
      if (this.#queuedHover) {
        this.#settleStaleHover(pending);
      } else {
        this.#settle(pending, outcome);
      }
    } catch (error) {
      pending.reject(error);
    } finally {
      if (this.#activeHover === pending) this.#activeHover = undefined;
      const queued = this.#queuedHover;
      this.#queuedHover = undefined;
      if (queued) this.#startHover(queued);
    }
  }

  #settleStaleHover(pending: PendingPick<T>): void {
    try {
      this.#onStaleHover?.(pending.request);
      pending.resolve(null);
    } catch (error) {
      pending.reject(error);
    }
  }

  #requestOrdered(pending: PendingOrdered<T>): void {
    this.#ordered.set(this.#nextOrdered++, pending);
    this.#read(pending, outcome => {
      pending.outcome = outcome;
      this.#releaseOrdered();
    });
  }

  #read(pending: PendingPick<T>, report: (outcome: PickOutcome<T>) => void): void {
    void Promise.resolve()
      .then(() => pending.resolver(pending.request))
      .then(
        hit => report({ hit: pending.request.kind === 'hover' ? (hit ?? null) : hit }),
        (error: unknown) => report({ error })
      );
  }

  #releaseOrdered(): void {
    for (;;) {
      const pending = this.#ordered.get(this.#nextOrderedToRelease);
      if (!pending?.outcome) return;
      this.#ordered.delete(this.#nextOrderedToRelease);
      this.#nextOrderedToRelease += 1;
      this.#settle(pending, pending.outcome);
    }
  }

  #settle(pending: PendingPick<T>, outcome: PickOutcome<T>): void {
    if ('error' in outcome) {
      pending.reject(outcome.error);
      return;
    }
    this.#onComplete?.({ request: pending.request, hit: outcome.hit });
    pending.resolve(outcome.hit);
  }
}

export type { PickCompletion } from './types.js';
