// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** An attempt releases its key exactly once, including when superseded or cancelled. */
export class GenerationTask<Input> {
  #release?: () => void;

  constructor(
    readonly value: Input,
    release: () => void
  ) {
    this.#release = release;
  }

  readonly isCurrent = () => this.#release !== undefined;

  complete(): boolean {
    if (!this.#release) return false;
    this.#release();
    this.#release = undefined;
    return true;
  }

  fail(): boolean {
    return this.complete();
  }
}

/** Owns one pending generation per key, independently of scheduling, results, and resource cleanup. */
export class GenerationTasks<Key, Input> {
  readonly #tasks = new Map<Key, GenerationTask<Input>>();

  get(key: Key): Input | undefined {
    return this.#tasks.get(key)?.value;
  }

  /** Supersedes pending work even when its replacement reuses the same input. */
  start<Value extends Input>(key: Key, value: Value): GenerationTask<Value> {
    this.cancel(key);
    const task = new GenerationTask(value, () => this.#tasks.delete(key));
    this.#tasks.set(key, task);
    return task;
  }

  cancel(key: Key): void {
    this.#tasks.get(key)?.complete();
  }

  clear(): void {
    for (const task of this.#tasks.values()) task.complete();
  }
}
