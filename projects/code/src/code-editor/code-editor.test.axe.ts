// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { createFixture, removeFixture } from '@internals/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { runAxe } from '@internals/testing/axe';
import { MemoryCodeProvider } from '../resources/index.js';

import '../code-controller/define.js';
import './define.js';

describe('nve-code-editor accessibility', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });
  it('keeps active shared editing surfaces accessible', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'app:///source', text: 'const answer = 42;' }]);
    fixture = await createFixture(html`
      <nve-code-controller id="project" .provider=${provider}></nve-code-controller>
      <nve-code-editor commandfor="project" src="app:///source" label="Source code"></nve-code-editor>
    `);
    await fixture.querySelector('nve-code-editor')!.whenReady();
    const result = await runAxe(['nve-code-editor']);
    expect(result.violations).toEqual([]);
  });

  it('keeps delayed resource loading accessible with the default progress presentation', async () => {
    const memory = new MemoryCodeProvider([{ uri: 'file:///delayed.ts', text: 'const ready = true;' }]);
    let release!: () => void;
    const waiting = new Promise<void>(resolve => {
      release = resolve;
    });
    fixture = await createFixture(html`
      <nve-code-controller id="accessible-loading" .provider=${{
        resolveUri: (value: string) => value,
        openText: async (uri: string) => {
          await waiting;
          return memory.openText(uri);
        }
      }}></nve-code-controller>
      <nve-code-editor commandfor="accessible-loading" src="file:///delayed.ts" label="Source"></nve-code-editor>
    `);
    const editor = fixture.querySelector('nve-code-editor')!;
    try {
      await expect
        .poll(() => getComputedStyle(editor.shadowRoot!.querySelector('[data-code-loading]')!).visibility)
        .toBe('visible');
      const result = await runAxe(['nve-code-editor']);
      expect(result.violations).toEqual([]);
    } finally {
      release();
      await editor.whenReady();
    }
  });
});
