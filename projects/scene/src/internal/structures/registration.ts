// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Keep optional lookups and checked reads on the same registration map. */
export class Registration<Key extends object, State extends object> extends WeakMap<Key, State> {
  readonly #message: string;

  constructor(message: string) {
    super();
    this.#message = message;
  }

  require(key: Key): State {
    const state = this.get(key);
    if (!state) throw new TypeError(this.#message);
    return state;
  }
}
