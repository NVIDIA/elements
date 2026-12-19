// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import { createFixture, removeFixture, elementIsStable } from '@internals/testing';
import { EditorView } from '@codemirror/view';
import type { CodeEditor } from '../../../code-editor/code-editor.js';
import { MemoryCodeProvider } from '../../../resources/index.js';
import '../../../code-controller/define.js';
import '../../../code-editor/define.js';

function sourceView(host: CodeEditor) {
  const content = host.shadowRoot?.querySelector<HTMLElement>('.cm-content');
  if (!content) throw new Error('Missing editor content');
  const view = EditorView.findFromDOM(content);
  if (!view) throw new Error('Missing native view');
  return { content, view };
}

describe('editor font size CSS configuration', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('remeasures a single-line document after CSS font size changes', async () => {
    const text =
      'const longLine = "A deliberately long source line to check wrapping and measured character widths.";\n'.repeat(
        1
      );
    const backend = new MemoryCodeProvider([{ uri: 'file:///font.txt', text }]);
    fixture = await createFixture(html`
      <div style="font-size: 18px; width: 420px">
        <nve-code-controller id="font-project" .provider=${backend}></nve-code-controller>
        <nve-code-editor commandfor="font-project" src="file:///font.txt" line-wrap line-numbers style="--height: 220px"></nve-code-editor>
      </div>
    `);
    const host = fixture.querySelector<CodeEditor>('nve-code-editor');
    if (!host) throw new Error('Missing font configuration surface');
    await host.whenReady();
    await elementIsStable(host);
    const { content, view } = sourceView(host);
    const snapshot = host.session?.snapshot;
    await expect.poll(() => getComputedStyle(content).fontSize).toBe('18px');
    await expect.poll(() => view.defaultLineHeight).toBeCloseTo(25.2, 0);
    host.style.setProperty('--font-size', '12px');
    await expect.poll(() => getComputedStyle(content).fontSize).toBe('12px');
    await expect.poll(() => view.defaultLineHeight).toBeCloseTo(16.8, 0);
    const smallWidth = view.defaultCharacterWidth;

    host.style.setProperty('--font-size', '20px');
    await expect.poll(() => getComputedStyle(content).fontSize).toBe('20px');
    await expect.poll(() => view.defaultLineHeight).toBeCloseTo(28, 0);
    expect(view.defaultCharacterWidth).toBeGreaterThan(smallWidth * 1.5);
    host.style.setProperty('--font-size', '0.5em');
    await expect.poll(() => getComputedStyle(content).fontSize).toBe('9px');
    await expect.poll(() => view.defaultLineHeight).toBeCloseTo(12.6, 0);
    host.style.removeProperty('--font-size');
    await expect.poll(() => getComputedStyle(content).fontSize).toBe('18px');
    await expect.poll(() => view.defaultLineHeight).toBeCloseTo(25.2, 0);
    expect(host.session?.snapshot).toEqual(snapshot);
    expect(host.isCommandAvailable('--undo')).toBe(false);
  });

  it('remeasures a multiline document after CSS font size changes', async () => {
    const text =
      'const longLine = "A deliberately long source line to check wrapping and measured character widths.";\n'.repeat(
        50
      );
    const backend = new MemoryCodeProvider([{ uri: 'file:///font.txt', text }]);
    fixture = await createFixture(html`
      <div style="font-size: 18px; width: 420px">
        <nve-code-controller id="font-project" .provider=${backend}></nve-code-controller>
        <nve-code-editor commandfor="font-project" src="file:///font.txt" line-wrap line-numbers style="--height: 220px"></nve-code-editor>
      </div>
    `);
    const host = fixture.querySelector<CodeEditor>('nve-code-editor');
    if (!host) throw new Error('Missing font configuration surface');
    await host.whenReady();
    await elementIsStable(host);
    const { content, view } = sourceView(host);
    const snapshot = host.session?.snapshot;
    await expect.poll(() => getComputedStyle(content).fontSize).toBe('18px');
    await expect.poll(() => view.defaultLineHeight).toBeCloseTo(25.2, 0);
    host.style.setProperty('--font-size', '12px');
    await expect.poll(() => getComputedStyle(content).fontSize).toBe('12px');
    await expect.poll(() => view.defaultLineHeight).toBeCloseTo(16.8, 0);
    const smallWidth = view.defaultCharacterWidth;
    const smallHeight = content.getBoundingClientRect().height;
    host.style.setProperty('--font-size', '20px');
    await expect.poll(() => getComputedStyle(content).fontSize).toBe('20px');
    await expect.poll(() => view.defaultLineHeight).toBeCloseTo(28, 0);
    expect(view.defaultCharacterWidth).toBeGreaterThan(smallWidth * 1.5);
    expect(content.getBoundingClientRect().height).toBeGreaterThan(smallHeight);
    host.style.setProperty('--font-size', '0.5em');
    await expect.poll(() => getComputedStyle(content).fontSize).toBe('9px');
    await expect.poll(() => view.defaultLineHeight).toBeCloseTo(12.6, 0);
    host.style.removeProperty('--font-size');
    await expect.poll(() => getComputedStyle(content).fontSize).toBe('18px');
    await expect.poll(() => view.defaultLineHeight).toBeCloseTo(25.2, 0);
    expect(host.session?.snapshot).toEqual(snapshot);
    expect(host.isCommandAvailable('--undo')).toBe(false);
  });
});
