// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Shares a pending module import and ignores activations for disconnected owners. */
export class DeferredModuleLoad<Value = void> {
  #pending?: Promise<Value | undefined>;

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

interface ResourceAttempt<Value> {
  resource?: DeferredResource<Value>;
  pending?: Promise<void>;
}

/** Owns a single pending or settled resource until the renderer changes generation. */
export class DeferredResourceTask<Value = never> {
  #attempt?: ResourceAttempt<Value>;

  get value(): Value | undefined {
    return this.#attempt?.resource?.value;
  }

  get needsLoad(): boolean {
    return !this.#attempt;
  }

  start(options: DeferredResourceOptions<Value>): Promise<void> {
    if (this.#attempt) return this.#attempt.pending ?? Promise.resolve();
    const attempt: ResourceAttempt<Value> = {};
    this.#attempt = attempt;
    return (attempt.pending = this.#load(attempt, options));
  }

  reset(): void {
    const attempt = this.#attempt;
    this.#attempt = undefined;
    attempt?.resource?.dispose();
  }

  async #load(
    attempt: ResourceAttempt<Value>,
    { load, isCurrent, onReady, onFailure }: DeferredResourceOptions<Value>
  ): Promise<void> {
    const current = () => this.#attempt === attempt && isCurrent();
    try {
      const resource = await load();
      if (!current()) return resource.dispose();
      attempt.resource = resource;
      resource.activate();
      if (current()) onReady();
    } catch (error) {
      if (this.#attempt !== attempt) return;
      const resource = attempt.resource;
      attempt.resource = undefined;
      resource?.dispose();
      if (current()) onFailure(error);
    } finally {
      attempt.pending = undefined;
      if (this.#attempt === attempt && !isCurrent()) this.reset();
    }
  }
}
