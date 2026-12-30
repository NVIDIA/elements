// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement, html, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
import { bindSceneAccessor } from './bind-accessor.js';

const values = new WeakMap<LitElement, number>();
const bindValue = bindSceneAccessor<'value', number>(
  host => values.get(host) ?? 1,
  (host, value) => values.set(host, Math.max(0, value))
);

class AccessorHost extends LitElement {
  @property({ type: Number })
  @bindValue()
  accessor value!: number;

  previousValue: number | undefined;

  protected override updated(changes: PropertyValues<AccessorHost>): void {
    this.previousValue = changes.get('value');
  }
}

class AccessorSubclass extends AccessorHost {
  override get value(): number {
    return super.value;
  }

  override set value(value: number) {
    super.value = value;
  }
}

customElements.define('scene-accessor-subclass', AccessorSubclass);

describe(bindSceneAccessor.name, () => {
  let fixture: HTMLElement;
  let element: AccessorSubclass;

  beforeEach(async () => {
    fixture = await createFixture(html`<scene-accessor-subclass></scene-accessor-subclass>`);
    element = required(
      fixture.querySelector<AccessorSubclass>('scene-accessor-subclass'),
      'Expected a Scene accessor fixture.'
    );
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('binds property and attribute writes through the subclass and supplies Lit with the previous value', async () => {
    expect(element.value).toBe(1);

    element.value = -3;
    await elementIsStable(element);

    expect(element.value).toBe(0);
    expect(element.previousValue).toBe(1);

    element.setAttribute('value', '4');
    await elementIsStable(element);

    expect(element.value).toBe(4);
    expect(element.previousValue).toBe(0);
  });
});
