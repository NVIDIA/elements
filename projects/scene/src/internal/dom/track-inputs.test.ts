// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement, type PropertyDeclaration } from 'lit';
import { property } from 'lit/decorators/property.js';
import { describe, expect, it } from 'vitest';

import { registerSceneRenderNotifications } from '../composition/scene/notifications.js';
import { trackSceneInputs } from './track-inputs.js';

class TrackedHost extends LitElement {
  static {
    trackSceneInputs(this.prototype, ['value'], {
      enumerable: true,
      record(host) {
        host.calls.push(['assignment', host.value]);
        return 'composition';
      }
    });
  }

  @property({ type: Number, noAccessor: true })
  accessor value = 1;

  readonly calls: unknown[][] = [];

  override requestUpdate(name?: PropertyKey, previous?: unknown, options?: PropertyDeclaration): void {
    if (name === 'value') this.calls.push(['update', previous]);
    super.requestUpdate(name, previous, options);
  }
}

customElements.define('scene-tracked-host', TrackedHost);

describe(trackSceneInputs.name, () => {
  it('records same-value assignments and notifies the scene after Lit receives the previous value', () => {
    const scene = document.createElement('nve-scene');
    const host = new TrackedHost();
    scene.append(host);
    const release = registerSceneRenderNotifications(scene, (_element, kind) => host.calls.push([kind]));

    host.value = 1;
    host.setAttribute('value', '3');

    expect(host.calls).toEqual([
      ['assignment', 1],
      ['update', 1],
      ['composition'],
      ['assignment', 3],
      ['update', 1],
      ['composition']
    ]);
    expect(Object.getOwnPropertyDescriptor(TrackedHost.prototype, 'value')?.enumerable).toBe(true);
    release();
  });
});
