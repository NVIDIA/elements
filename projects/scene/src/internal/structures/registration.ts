// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Keep optional lookups and checked reads on the same registration map. */
export class Registration<Key extends object, State extends object> extends WeakMap<Key, State> {
  readonly #message: string;

  constructor(message: string) {
    super();
    this.#message = message;
  }

  readonly registered = this.has.bind(this);

  /** Only render snapshots consume pending uploads. Bounds queries leave them intact. */
  readers<Data>(capture: (key: Key, mode: 'read' | 'take') => Data) {
    return {
      registered: this.registered,
      read: (key: Key) => capture(key, 'read'),
      take: (key: Key) => capture(key, 'take')
    };
  }

  select<Field extends keyof State>(field: Field): (key: Key) => State[Field] {
    return key => this.require(key)[field];
  }

  require(key: Key): State {
    const state = this.get(key);
    if (!state) throw new TypeError(this.#message);
    return state;
  }
}
