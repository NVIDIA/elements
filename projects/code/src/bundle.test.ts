// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import type { CodeBlock } from '@nvidia-elements/code/code-block';
// eslint-disable-next-line no-restricted-imports -- Verify the emitted bundle rather than the source entrypoint.
import {
  CodeEditor as BundleEditor,
  CodeInput as BundleInput,
  CodeController as BundleController
} from '../dist/bundles/index.js';
// eslint-disable-next-line no-restricted-imports -- Compare independently evaluated published entry points.
import { CodeEditor as PreservedEditor } from '../dist/code-editor/index.js';
// eslint-disable-next-line no-restricted-imports -- Compare independently evaluated published entry points.
import { CodeInput as PreservedInput } from '../dist/code-input/index.js';
// eslint-disable-next-line no-restricted-imports -- Compare independently evaluated published entry points.
import { CodeController as PreservedController } from '../dist/code-controller/index.js';
// eslint-disable-next-line no-restricted-imports -- Acquire structural sessions from the second published graph.
import { MemoryCodeProvider as PreservedMemoryCodeProvider } from '../dist/resources/index.js';
// eslint-disable-next-line no-restricted-imports -- Evaluate duplicate same-version definitions after the aggregate.
import '../dist/code-controller/define.js';
// eslint-disable-next-line no-restricted-imports -- Evaluate duplicate same-version definitions after the aggregate.
import '../dist/code-editor/define.js';
// eslint-disable-next-line no-restricted-imports -- Evaluate duplicate same-version definitions after the aggregate.
import '../dist/code-input/define.js';

describe('cdn bundle', () => {
  let fixture: HTMLElement;
  let element: CodeBlock;

  function highlightedTokens(category: string, source: string) {
    const code = element.shadowRoot?.querySelector('code');
    const ranges = [...(CSS.highlights.get(`nve-code-${category}`) ?? [])];

    return ranges
      .filter(range => code?.contains(range.startContainer))
      .map(range => source.slice(range.startOffset, range.endOffset));
  }

  beforeEach(async () => {
    fixture = await createFixture(html`<nve-code-block></nve-code-block>`);
    const control = fixture.querySelector('nve-code-block');
    if (!control) throw new Error('Missing codeblock fixture');
    element = control;
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should register bundled custom elements', () => {
    expect(customElements.get('nve-code-block')).toBeDefined();
    expect(customElements.get('nve-codeblock')).toBeDefined();
    expect(customElements.get('nve-code-block-header')).toBeDefined();
    expect(customElements.get('nve-code-block-footer')).toBeDefined();
    expect(customElements.get('nve-code-textarea')).toBeDefined();
    expect(customElements.get('nve-code-controller')).toBeDefined();
    expect(customElements.get('nve-code-editor')).toBeDefined();
    expect(customElements.get('nve-code-input')).toBeDefined();
  });

  it('highlights CSS properties with the bundled parser', async () => {
    const source = '.panel { color: red; }';
    element.language = 'css';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('property', source)).toContain('color');
  });

  it('highlights Go keywords with the bundled parser', async () => {
    const source = 'package main\nfunc run() {}';
    element.language = 'go';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('keyword', source)).toContain('func');
  });

  it('highlights HTML tags with the bundled parser', async () => {
    const source = '<article>Ready</article>';
    element.language = 'html';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('tag', source)).toContain('article');
  });

  it('highlights JavaScript keywords with the bundled parser', async () => {
    const source = 'const count = 42;';
    element.language = 'javascript';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('keyword', source)).toContain('const');
  });

  it('highlights JSON numbers with the bundled parser', async () => {
    const source = '{"count":42}';
    element.language = 'json';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('number', source)).toContain('42');
  });

  it('highlights Markdown headings with the bundled parser', async () => {
    const source = '# Ready';
    element.language = 'markdown';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('meta', source)).toContain('#');
  });

  it('highlights Python function names with the bundled parser', async () => {
    const source = 'def greet(): return "Hello"';
    element.language = 'python';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('function', source)).toContain('greet');
  });

  it('highlights TSX tags with the bundled parser', async () => {
    const source = 'const card = <Card />;';
    element.language = 'tsx';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('tag', source)).toContain('Card');
  });

  it('highlights TypeScript types with the bundled parser', async () => {
    const source = 'const count: number = 42;';
    element.language = 'typescript';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('type', source)).toContain('number');
  });

  it('highlights XML tags with the bundled parser', async () => {
    const source = '<status />';
    element.language = 'xml';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('tag', source)).toContain('status');
  });

  it('highlights YAML properties with the bundled parser', async () => {
    const source = 'status: ready';
    element.language = 'yaml';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('property', source)).toContain('status');
  });
});

describe('code-editor published aggregate and preserved resource history', () => {
  let fixture: HTMLElement | undefined;
  let provider: PreservedMemoryCodeProvider | undefined;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
    provider?.dispose();
  });

  it('keeps the first same-version definitions and preserves Input form ownership across published formats', async () => {
    expect(BundleEditor).not.toBe(PreservedEditor);
    expect(BundleInput).not.toBe(PreservedInput);
    expect(BundleController).not.toBe(PreservedController);
    expect(customElements.get('nve-code-editor')).toBe(BundleEditor);
    expect(customElements.get('nve-code-input')).toBe(BundleInput);
    expect(customElements.get('nve-code-controller')).toBe(BundleController);
    provider = new PreservedMemoryCodeProvider([{ uri: 'app:///source', text: 'export const shared = 1;' }]);
    fixture = await createFixture(html`<form>
      <nve-code-input name="source" language="javascript" value="const privateValue = 1;" label="Private source"></nve-code-input>
      <nve-code-controller .provider=${provider}><nve-code-editor src="app:///source" language="javascript" label="Resource source"></nve-code-editor></nve-code-controller>
    </form>`);
    const input = fixture.querySelector('nve-code-input')!;
    const editor = fixture.querySelector('nve-code-editor')!;
    await Promise.all([input.whenReady(), editor.whenReady()]);
    await expect.poll(() => editor.shadowRoot?.querySelector('.nve-code-keyword')?.textContent).toBe('export');
    expect(input.value).toBe('const privateValue = 1;');
    expect(new FormData(fixture.querySelector('form')!).get('source')).toBe('const privateValue = 1;');
    const snapshot = editor.snapshot!;
    expect(
      editor.applyEdits({
        expectedRevision: snapshot.revision,
        edits: [{ from: snapshot.length, to: snapshot.length, insert: '!' }]
      }).kind
    ).toBe('applied');
    expect(editor.snapshot!.text).toBe('export const shared = 1;!');
    expect(editor.executeCommand('--undo')).toBe(true);
    expect(editor.snapshot!.text).toBe('export const shared = 1;');
  });

  it('shares a typed edit and Undo across independently evaluated published graphs', async () => {
    expect(customElements.get('nve-code-editor')).toBe(BundleEditor);
    expect(BundleEditor).not.toBe(PreservedEditor);
    const initial = 'alpha beta';
    provider = new PreservedMemoryCodeProvider([{ uri: 'app:///history', text: initial }]);
    fixture = await createFixture(html`<nve-code-controller .provider=${provider}>
      <nve-code-editor id="first" src="app:///history" label="First source"></nve-code-editor>
      <nve-code-editor id="second" src="app:///history" label="Second source"></nve-code-editor>
    </nve-code-controller>`);
    const first = fixture.querySelector('#first') as HTMLElementTagNameMap['nve-code-editor'];
    const second = fixture.querySelector('#second') as HTMLElementTagNameMap['nve-code-editor'];
    await Promise.all([first.whenReady(), second.whenReady()]);
    first.reveal(initial.length);
    await userEvent.keyboard('x');
    expect(first.snapshot!.text).toBe(initial + 'x');
    expect(second.snapshot!.text).toBe(initial + 'x');
    second.focus();
    const modifier = navigator.platform.includes('Mac') ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`);
    expect(first.snapshot!.text).toBe(initial);
    expect(second.snapshot!.text).toBe(initial);
    expect(first.isCommandAvailable('--undo')).toBe(false);
  });
});
