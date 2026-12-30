// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export type SceneSubmission = ReturnType<typeof createSceneSubmission>;

export function createSceneSubmission() {
  const { promise, resolve, reject }: PromiseWithResolvers<void> = Promise.withResolvers();
  void promise.catch(() => undefined);
  let settled = false;
  return {
    promise,
    get settled() {
      return settled;
    },
    resolve() {
      settled = true;
      resolve();
    },
    reject(reason: unknown) {
      settled = true;
      reject(reason);
    }
  };
}
