// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { assert, describe, expect, it } from 'vitest';

import { createFixture, removeFixture } from '@internals/testing';

import { getAvailableSlots, providesSlotContent } from './detailset-content.utils.js';

describe('detailset content utils', () => {
  it('counts authored elements as slot content even when hidden', () => {
    const content = document.createElement('p');
    content.hidden = true;

    expect(providesSlotContent(content)).toBe(true);
  });

  it('excludes uninstantiated templates from slot content', () => {
    const template = document.createElement('template');
    template.innerHTML = '<p>Overview</p>';

    expect(providesSlotContent(template)).toBe(false);
  });

  it('excludes templates adopted from another realm from available slots', async () => {
    const fixture = await createFixture(html`<iframe title="Template source"></iframe>`);
    try {
      const iframe = fixture.querySelector('iframe');
      assert.isNotNull(iframe);
      const frameDocument = iframe.contentDocument;
      assert.isNotNull(frameDocument);
      const template = frameDocument.createElement('template');
      template.slot = 'overview';
      template.innerHTML = '<p>Overview</p>';
      const primary = document.createElement('p');
      fixture.append(primary, template);

      expect(template.ownerDocument).toBe(document);
      expect(template instanceof HTMLTemplateElement).toBe(false);
      expect(getAvailableSlots([primary, template])).toEqual(new Set(['']));
    } finally {
      removeFixture(fixture);
    }
  });

  it('counts non-HTML elements named template as slot content', () => {
    const content = document.createElementNS('http://www.w3.org/2000/svg', 'template');

    expect(providesSlotContent(content)).toBe(true);
  });

  it('gets distinct available slots without counting templates', () => {
    const primary = document.createElement('p');
    const reduced = document.createElement('p');
    reduced.slot = 'reduced';
    const anotherReduced = document.createElement('p');
    anotherReduced.slot = 'reduced';
    const template = document.createElement('template');
    template.slot = 'overview';

    expect(getAvailableSlots([primary, reduced, anotherReduced, template])).toEqual(new Set(['', 'reduced']));
  });

  it('ignores slot names outside the supported detail representations', () => {
    const content = document.createElement('div');
    content.innerHTML = `
      <p>Primary</p>
      <p slot="reduced">Reduced</p>
      <p slot="overview">Overview</p>
      <p slot="full">Unassigned full</p>
      <p slot="default">Unassigned default</p>
      <p slot="custom">Unassigned custom</p>
    `;

    expect(getAvailableSlots(content.children)).toEqual(new Set(['', 'reduced', 'overview']));
  });
});
