// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CodeBlockFooter } from '@nvidia-elements/code/code-block';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import '@nvidia-elements/code/code-block/define.js';

describe(CodeBlockFooter.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: CodeBlockFooter;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-code-block>
        <nve-code-block-footer>
          <span slot="prefix">Prefix</span>
          <span>Content</span>
          <span slot="suffix">Suffix</span>
        </nve-code-block-footer>
      </nve-code-block>
    `);
    element = fixture.querySelector('nve-code-block-footer')!;
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should register the component', () => {
    expect(customElements.get(CodeBlockFooter.metadata.tag)).toBe(CodeBlockFooter);
  });

  it('should reflect its footer slot assignment', () => {
    expect(element.slot).toBe('footer');
    expect(element.getAttribute('slot')).toBe('footer');
  });

  it('should project content through the default slot', () => {
    const slot = element.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])');

    expect(slot).not.toBeNull();

    const content = element.querySelector('span:not([slot])');

    expect(slot!.assignedElements()).toEqual([content]);
  });

  it('should project content through the prefix slot', () => {
    const slot = element.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="prefix"]');

    expect(slot).not.toBeNull();

    const content = element.querySelector('[slot="prefix"]');

    expect(slot!.assignedElements()).toEqual([content]);
  });

  it('should project content through the suffix slot', () => {
    const slot = element.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="suffix"]');

    expect(slot).not.toBeNull();

    const content = element.querySelector('[slot="suffix"]');

    expect(slot!.assignedElements()).toEqual([content]);
  });
});
