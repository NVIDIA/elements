// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export interface GenerationTask<Input> {
  readonly value: Input;
  readonly isCurrent: () => boolean;
  complete(): boolean;
}

export interface GenerationOwner<Input> {
  pending?: GenerationTask<Input>;
}

/** Identity distinguishes attempts even when they share an input. Release the owner on settlement. */
export function startGenerationTask<Input, Value extends Input>(
  owner: GenerationOwner<Input>,
  value: Value
): GenerationTask<Value> {
  owner.pending?.complete();
  let current: GenerationOwner<Input> | undefined = owner;
  const task: GenerationTask<Value> = {
    value,
    isCurrent: () => current !== undefined,
    complete() {
      if (!current) return false;
      current.pending = undefined;
      current = undefined;
      return true;
    }
  };
  return (owner.pending = task);
}
