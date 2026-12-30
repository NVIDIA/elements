// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { LitElement } from 'lit';

import { notifyOwningScene } from '../composition/scene/notifications.js';

/** Installs synchronous assignment tracking on native accessors declared with Lit's noAccessor option. */
export function trackSceneInputs<Host extends LitElement>(
  prototype: Host,
  names: readonly string[],
  options: {
    readonly record: (host: Host, name: string) => 'render' | 'composition' | undefined;
    readonly enumerable?: boolean;
    readonly normalize?: (value: unknown) => unknown;
  }
): void {
  for (const name of names) {
    const descriptor: TypedPropertyDescriptor<unknown> | undefined = Object.getOwnPropertyDescriptor(prototype, name);
    if (!descriptor?.get || !descriptor.set) throw new TypeError(`Scene input ${name} requires a writable accessor.`);
    const { get, set } = descriptor;
    Object.defineProperty(prototype, name, {
      ...descriptor,
      enumerable: options.enumerable ?? descriptor.enumerable,
      set(this: Host, value: unknown) {
        const previous: unknown = get.call(this);
        set.call(this, options.normalize ? options.normalize(value) : value);
        const notification = options.record(this, name);
        this.requestUpdate(name, previous);
        if (notification) notifyOwningScene(this, notification);
      }
    });
  }
}
