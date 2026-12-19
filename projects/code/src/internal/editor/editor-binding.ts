// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { CodeResourceProvider, TextLease } from '../resources/types.js';

interface BindingOptions {
  readonly provider: CodeResourceProvider;
  readonly uri: string;
  readonly current: () => boolean;
  readonly attach: (
    lease: TextLease,
    provider: CodeResourceProvider,
    own: (detach: () => void) => void
  ) => Promise<() => void>;
  readonly changed: () => void;
  readonly failed: (error: unknown) => void;
}

type BindingState = 'idle' | 'pending' | 'ready' | 'closed';

/** Owns one acquisition attempt, including resources returned after cancellation. */
export class EditorBinding {
  readonly #abort = new AbortController();
  #state: BindingState = 'idle';
  #lease?: TextLease;
  #detach?: () => void;
  #stop?: () => void;
  #resolve!: () => void;
  #reject!: (error: unknown) => void;
  readonly completion = new Promise<void>((resolve, reject) => {
    this.#resolve = resolve;
    this.#reject = reject;
  });

  constructor(private readonly options: BindingOptions) {
    void this.completion.catch(() => {});
  }

  get current(): boolean {
    return this.#state !== 'closed' && this.options.current();
  }

  get ready(): boolean {
    return this.#state === 'ready' && this.current;
  }

  get loading(): boolean {
    return this.#state === 'pending' && this.current;
  }

  get session() {
    return this.current ? this.#lease?.session : undefined;
  }

  start(): void {
    if (this.#state !== 'idle') return;
    this.#state = 'pending';
    this.options.changed();
    void this.#open().catch(error => {
      const report = this.current;
      this.close(error);
      if (report && this.options.current()) this.options.failed(error);
    });
  }

  async #open(): Promise<void> {
    if (!this.current) throw new DOMException('Binding superseded.', 'AbortError');
    const uri = this.options.provider.resolveUri(this.options.uri);
    if (!this.current) throw new DOMException('Binding superseded.', 'AbortError');
    const lease = await this.options.provider.openText(uri, {
      signal: this.#abort.signal
    });
    if (!this.current) {
      lease.release();
      throw new DOMException('Binding superseded.', 'AbortError');
    }
    this.#lease = lease;
    this.#observe(lease);
    if (!this.current) return;
    const detach = await this.options.attach(lease, this.options.provider, cleanup => {
      if (this.current) this.#detach = cleanup;
      else cleanup();
    });
    this.#acceptAttachment(detach);
  }

  #acceptAttachment(detach: () => void): void {
    if (!this.current) {
      detach();
      return;
    }
    this.#detach = detach;
    this.#state = 'ready';
    this.#resolve();
    this.options.changed();
  }

  #observe(lease: TextLease): void {
    const stop = lease.session.subscribe(update => {
      if (update.kind === 'closed' && this.current) this.close();
    });
    if (this.current) this.#stop = stop;
    else stop();
  }

  #takeAcquisition() {
    const lease = this.#lease;
    const cleanups = [this.#detach, this.#stop];
    this.#lease = undefined;
    this.#detach = undefined;
    this.#stop = undefined;
    return { lease, cleanups };
  }

  close(error: unknown = new DOMException('Binding ended.', 'AbortError')): void {
    if (this.#state === 'closed') return;
    const pending = this.#state === 'pending';
    this.#state = 'closed';
    const { lease, cleanups } = this.#takeAcquisition();
    this.#abort.abort();
    const errors: unknown[] = [];
    for (const cleanup of cleanups) {
      try {
        cleanup?.();
      } catch (failure) {
        errors.push(failure);
      }
    }
    const finish = () => {
      try {
        lease?.release();
      } catch (failure) {
        errors.push(failure);
      }
      this.#reject(error);
      if (errors.length && this.options.current())
        this.options.failed(new AggregateError(errors, 'Binding cleanup failed.'));
    };
    // A synchronous startup callback can close before subscribe returns its cleanup.
    // Let that stack unwind before releasing its lease, while invalidating now.
    if (pending && lease) queueMicrotask(finish);
    else finish();
    this.options.changed();
  }
}
