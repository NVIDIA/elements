// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import type { CodeTextarea } from '@nvidia-elements/code/code-textarea';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
// eslint-disable-next-line no-restricted-imports -- Exercise emitted syntax downloads without source aliases.
import '../../../dist/bundles/index.js';

let fixture: HTMLElement;

afterEach(async () => {
  await cdp().send('Network.setBlockedURLs', { urls: [] });
  await cdp().send('Network.disable');
  removeFixture(fixture);
});

function syntaxRequests() {
  return performance
    .getEntriesByType('resource')
    .filter(entry => new URL(entry.name).pathname.endsWith('/syntax-json.js'));
}

describe('emitted syntax download failure', () => {
  it('keeps the native input usable without retrying while editing or rendering', { retry: 0 }, async () => {
    await cdp().send('Network.enable');
    await cdp().send('Network.setBlockedURLs', { urls: ['*/syntax-json.js*'] });
    performance.clearResourceTimings();
    fixture = await createFixture(html`
      <form>
        <nve-code-textarea><label>Source</label><textarea name="source">{"answer":42}</textarea></nve-code-textarea>
      </form>
    `);
    const control = fixture.querySelector<CodeTextarea>('nve-code-textarea')!;
    const textarea = fixture.querySelector('textarea')!;
    control.language = 'json';

    await expect.poll(() => syntaxRequests().length).toBe(1);
    await elementIsStable(control);
    expect(textarea.value).toBe('{"answer":42}');

    await cdp().send('Network.setBlockedURLs', { urls: [] });
    await userEvent.click(textarea);
    await userEvent.keyboard('{End} ');
    textarea.setSelectionRange(10, 12, 'backward');
    const selection = [textarea.selectionStart, textarea.selectionEnd, textarea.selectionDirection];
    control.requestUpdate();
    await elementIsStable(control);

    expect(syntaxRequests()).toHaveLength(1);
    expect(control.input).toBe(textarea);
    expect(textarea.value).toBe('{"answer":42} ');
    expect([textarea.selectionStart, textarea.selectionEnd, textarea.selectionDirection]).toEqual(selection);
    expect(new FormData(textarea.form!).get('source')).toBe(textarea.value);
    expect([...(CSS.highlights.get('nve-code-number') ?? [])]).toEqual([]);
  });
});
