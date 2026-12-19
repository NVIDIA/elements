// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { runAxe } from '@internals/testing/axe';
import { MemoryCodeProvider } from '../resources/index.js';
import './define.js';
import '../code-editor/define.js';

describe('nve-code-controller accessibility', () => {
  let fixture: HTMLElement;

  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('preserves accessible nested source', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'app:///source', text: 'const answer = 42;' }]);
    fixture = await createFixture(html`
      <nve-code-controller .provider=${provider}>
        <nve-code-editor src="app:///source" label="Source code"></nve-code-editor>
      </nve-code-controller>
    `);
    const editor = fixture.querySelector('nve-code-editor')!;
    await editor.whenReady();
    await elementIsStable(editor);
    expect((await runAxe(['nve-code-controller'])).violations).toEqual([]);
  });
});
