// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

interface DeferredResourceOptions<Module, Value> {
  readonly load: () => Promise<Module>;
  readonly create: (module: Module) => Value;
  readonly onReady?: (value: Value) => void;
  readonly onFailure?: (error: unknown) => void;
  readonly retry?: 'after-failure';
}

interface ResourceAttempt<Value> {
  value?: Value;
  pending?: Promise<Value | undefined>;
}

/** Allocates a deferred resource only for the current attempt and owns it until reset. */
export class DeferredResourceTask<Value> {
  #attempt?: ResourceAttempt<Value>;
  readonly #release?: (value: Value) => void;

  constructor(release?: (value: Value) => void) {
    this.#release = release;
  }

  get value(): Value | undefined {
    return this.#attempt?.value;
  }

  get needsLoad(): boolean {
    return !this.#attempt;
  }

  start<Module>(options: DeferredResourceOptions<Module, Value>): Promise<Value | undefined> {
    if (this.#attempt) return this.#attempt.pending ?? Promise.resolve(this.#attempt.value);
    const attempt: ResourceAttempt<Value> = {};
    this.#attempt = attempt;
    return (attempt.pending = this.#load(attempt, options));
  }

  reset(): void {
    const value = this.value;
    this.#attempt = undefined;
    this.#dispose(value);
  }

  async #load<Module>(
    attempt: ResourceAttempt<Value>,
    options: DeferredResourceOptions<Module, Value>
  ): Promise<Value | undefined> {
    const { create, load, onReady } = options;
    try {
      const module = await load();
      if (this.#attempt !== attempt) return undefined;
      const value = create(module);
      if (this.#attempt !== attempt) {
        this.#dispose(value);
        return undefined;
      }
      attempt.value = value;
      onReady?.(value);
      return this.#attempt === attempt ? value : undefined;
    } catch (error) {
      this.#reject(attempt, error, options);
      return undefined;
    } finally {
      attempt.pending = undefined;
    }
  }

  #reject(
    attempt: ResourceAttempt<Value>,
    error: unknown,
    { onFailure, retry }: Pick<DeferredResourceOptions<unknown, Value>, 'onFailure' | 'retry'>
  ): void {
    if (this.#attempt !== attempt) return;
    if (!retry) {
      const value = attempt.value;
      attempt.value = undefined;
      this.#dispose(value);
    }
    try {
      if (this.#attempt !== attempt) return;
      if (!onFailure) throw error;
      onFailure(error);
    } finally {
      if (retry && attempt.value === undefined && this.#attempt === attempt) this.reset();
    }
  }

  #dispose(value: Value | undefined): void {
    if (value !== undefined) this.#release?.(value);
  }
}
