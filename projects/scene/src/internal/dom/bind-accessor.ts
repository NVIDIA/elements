// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { LitElement } from 'lit';

export type ScenePropertyHost = HTMLElement & Pick<LitElement, 'requestUpdate'>;

/** Connects a typed accessor to Scene state before any outer Lit property decorator wraps it. */
export function bindSceneAccessor<Name extends string, Value>(
  get: (host: LitElement) => Value,
  set: (host: LitElement & Record<Name, Value>, value: Value) => void
) {
  return () =>
    (prototype: LitElement & Record<Name, Value>, name: Name, descriptor: TypedPropertyDescriptor<Value>): void => {
      descriptor.get = function (this: LitElement) {
        return get(this);
      };
      descriptor.set = function (this: LitElement & Record<Name, Value>, value: Value) {
        set(this, value);
      };
      Object.defineProperty(prototype, name, descriptor);
    };
}

/** The same authored limit applies to marker, vertex and label layers. */
export function bindCountLimit(controls: {
  getCount: (layer: HTMLElement) => number | undefined;
  setCount: (layer: HTMLElement, count: number | undefined) => void;
}) {
  return bindSceneAccessor<'countLimit', number | undefined>(controls.getCount, controls.setCount)();
}
