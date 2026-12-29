// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Shares a pending module import and ignores activations for disconnected owners. */
export class DeferredModuleLoad<Value = void> {
  #pending?: Promise<Value | undefined>;

  get pending(): Promise<Value | undefined> | undefined {
    return this.#pending;
  }

  start<Module>(
    load: () => Promise<Module>,
    activate: (module: Module) => Value,
    onFailure?: (error: unknown) => void
  ): Promise<Value | undefined> {
    if (this.#pending) return this.#pending;
    const activated = load().then(module => (this.#pending === pending ? activate(module) : undefined));
    const settled = onFailure
      ? activated.catch((error: unknown) => {
          if (this.#pending === pending) onFailure(error);
          return undefined;
        })
      : activated;
    const pending: Promise<Value | undefined> = settled.finally(() => {
      if (this.#pending === pending) this.#pending = undefined;
    });
    return (this.#pending = pending);
  }

  reset(): void {
    this.#pending = undefined;
  }
}

/** A resource whose installation belongs to one renderer/device generation. */
export interface DeferredResource<Value = never> {
  readonly value?: Value;
  activate(): void;
  dispose(): void;
}

interface DeferredResourceOptions<Value> {
  /** Returns false as soon as the owning renderer has changed generation. */
  readonly isCurrent: () => boolean;
  readonly load: () => Promise<DeferredResource<Value>>;
  readonly onFailure: (error: unknown) => void;
  readonly onReady: () => void;
}

/** Creates a resource that allocates only when its current attempt activates. */
export function createDeferredResource<Value>(
  create: () => Value,
  release?: (value: Value) => void
): DeferredResource<Value> {
  let value: Value | undefined;
  return {
    get value() {
      return value;
    },
    activate: () => {
      value = create();
    },
    dispose: () => {
      if (value !== undefined) release?.(value);
    }
  };
}

type DeferredResourceStatus = 'idle' | 'loading' | 'ready' | 'failed';

/**
 * Serializes lazy resource loading without allowing an obsolete completion to
 * mutate a newer renderer generation. The resource, rather than the caller,
 * owns cleanup for both activated and never-activated results.
 */
export class DeferredResourceTask<Value = never> {
  #attempt = 0;
  readonly #disposed = new WeakSet<DeferredResource<Value>>();
  #installed?: DeferredResource<Value>;
  #pending?: Promise<void>;
  #status: DeferredResourceStatus = 'idle';

  get value(): Value | undefined {
    return this.#installed?.value;
  }

  get needsLoad(): boolean {
    return this.#status === 'idle' || (this.#status === 'loading' && this.#pending === undefined);
  }

  start(options: DeferredResourceOptions<Value>): Promise<void> {
    if (this.#status === 'loading' && this.#pending) return this.#pending;
    if (this.#status === 'ready' || this.#status === 'failed') return Promise.resolve();

    const attempt = ++this.#attempt;
    this.#status = 'loading';
    const pending = this.#startAttempt(attempt, options);
    this.#pending = pending;
    return pending;
  }

  /** Invalidates every outstanding completion before releasing its resource. */
  reset(): void {
    this.#attempt += 1;
    this.#pending = undefined;
    this.#status = 'idle';
    this.#releaseInstalled();
  }

  async #startAttempt(attempt: number, options: DeferredResourceOptions<Value>): Promise<void> {
    let resource: DeferredResource<Value> | undefined;
    try {
      resource = await options.load();
      this.#activateCurrent(attempt, options, resource);
    } catch (error) {
      if (resource && this.#installed !== resource) this.#dispose(resource);
      if (this.#isCurrent(attempt, options)) this.#failCurrent(options, error);
    } finally {
      if (attempt === this.#attempt) this.#pending = undefined;
    }
  }

  #activateCurrent(attempt: number, options: DeferredResourceOptions<Value>, resource: DeferredResource<Value>): void {
    if (!this.#isCurrent(attempt, options)) {
      this.#dispose(resource);
      return;
    }
    this.#installed = resource;
    resource.activate();
    if (!this.#isCurrent(attempt, options) || this.#installed !== resource) {
      if (this.#installed === resource) this.#installed = undefined;
      this.#dispose(resource);
      return;
    }
    this.#status = 'ready';
    options.onReady();
  }

  #failCurrent(options: DeferredResourceOptions<Value>, error: unknown): void {
    this.#releaseInstalled();
    this.#status = 'failed';
    options.onFailure(error);
  }

  #releaseInstalled(): void {
    const installed = this.#installed;
    this.#installed = undefined;
    if (installed) this.#dispose(installed);
  }

  #isCurrent(attempt: number, options: DeferredResourceOptions<Value>): boolean {
    return attempt === this.#attempt && options.isCurrent();
  }

  #dispose(resource: DeferredResource<Value>): void {
    if (this.#disposed.has(resource)) return;
    this.#disposed.add(resource);
    resource.dispose();
  }
}
