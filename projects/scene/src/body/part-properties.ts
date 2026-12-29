// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { LitElement } from 'lit';

/** Keep equal tuples and request a Lit update only for a changed body part. */
export class PartProperties<Part> {
  readonly values: Part;
  readonly #host: LitElement;

  constructor(host: LitElement, values: Part) {
    this.#host = host;
    this.values = values;
  }

  set<Key extends keyof Part>(name: Key, value: Part[Key]): boolean {
    const previous = this.values[name];
    if (
      value === previous ||
      (Array.isArray(value) &&
        Array.isArray(previous) &&
        value.length === previous.length &&
        value.every((entry, index) => entry === previous[index]))
    )
      return false;
    this.values[name] = value;
    this.#host.requestUpdate(name, previous);
    return true;
  }
}
