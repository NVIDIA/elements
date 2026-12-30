// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

type PickReader<T> = () => T | null | PromiseLike<T | null>;

interface PendingPick<T> {
  readonly read: PickReader<T>;
  onComplete?: (hit: T | null) => void;
  outcome?: PickOutcome<T>;
}

type PickOutcome<T> = { readonly hit: T | null } | null;

/**
 * Coordinates asynchronous GPU readbacks without imposing GPU ordering. Down,
 * up, and click leave the coordinator in request order. Hover keeps at most one
 * resolver in flight and one latest request queued.
 */
export class PickCoordinator<T> {
  #activeHover?: PendingPick<T>;
  #queuedHover?: PendingPick<T>;
  readonly #ordered = new Set<PendingPick<T>>();

  get hasPendingCompletions(): boolean {
    return this.#ordered.size > 0 || this.#activeHover?.onComplete !== undefined || this.#queuedHover !== undefined;
  }

  /** Invalidates hover work without disturbing ordered pointer requests. */
  cancelHover(): void {
    if (this.#activeHover) this.#activeHover.onComplete = undefined;
    this.#activeHover = undefined;
    this.#queuedHover = undefined;
  }

  /** Releases event callbacks while outstanding reads settle on a retired queue. */
  discardCompletions(): void {
    for (const pending of this.#ordered) pending.onComplete = undefined;
    if (this.#activeHover) this.#activeHover.onComplete = undefined;
    if (this.#queuedHover) this.#queuedHover.onComplete = undefined;
  }

  /** Delivers ordered results in dispatch order and suppresses failed or superseded reads. */
  request(kind: 'ordered' | 'hover', read: PickReader<T>, onComplete: (hit: T | null) => void): void {
    const pending = { read, onComplete };
    if (kind === 'ordered') this.#requestOrdered(pending);
    else if (this.#activeHover) this.#queuedHover = pending;
    else this.#startHover(pending);
  }

  #startHover(pending: PendingPick<T>): void {
    this.#activeHover = pending;
    this.#read(pending, outcome => this.#settleActiveHover(pending, outcome));
  }

  #settleActiveHover(pending: PendingPick<T>, outcome: PickOutcome<T>): void {
    if (this.#activeHover !== pending) return;
    try {
      if (!this.#queuedHover && outcome) this.#complete(pending, outcome.hit ?? null);
    } catch {
      // Automatic picking has no caller waiting on the dispatch result.
    } finally {
      if (this.#activeHover === pending) this.#activeHover = undefined;
      const queued = this.#queuedHover;
      this.#queuedHover = undefined;
      if (queued) this.#startHover(queued);
    }
  }

  #requestOrdered(pending: PendingPick<T>): void {
    this.#ordered.add(pending);
    this.#read(pending, outcome => {
      pending.outcome = outcome;
      this.#releaseOrdered();
    });
  }

  #read(pending: PendingPick<T>, report: (outcome: PickOutcome<T>) => void): void {
    void Promise.resolve()
      .then(pending.read)
      .then(
        hit => report({ hit }),
        () => report(null)
      );
  }

  #releaseOrdered(): void {
    for (const pending of this.#ordered) {
      if (pending.outcome === undefined) return;
      this.#ordered.delete(pending);
      if (pending.outcome) this.#complete(pending, pending.outcome.hit);
    }
  }

  #complete(pending: PendingPick<T>, hit: T | null): void {
    const onComplete = pending.onComplete;
    pending.onComplete = undefined;
    onComplete?.(hit);
  }
}
