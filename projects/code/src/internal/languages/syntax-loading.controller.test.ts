// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { parser } from '@lezer/json';
import { parser as python } from '@lezer/python';
import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { registerLanguageResources, loadParser } from './registry.js';
import { SyntaxLoadingController } from './syntax-loading.controller.js';
import '@nvidia-elements/code/code-block/define.js';
import '@nvidia-elements/code/code-textarea/define.js';

let sequence = 0;
let fixture: HTMLElement;
let controller: SyntaxLoadingController | undefined;
afterEach(() => {
  controller?.hostDisconnected();
  controller = undefined;
  removeFixture(fixture);
});

async function consumers(id = `consumer-${++sequence}`) {
  fixture = await createFixture(html`
    <form>
      <nve-code-block .language=${id} .code=${'{"answer":42}'}></nve-code-block>
      <nve-code-textarea .language=${id}>
        <label>Source</label><textarea name="source">{"answer":42}</textarea>
      </nve-code-textarea>
    </form>
  `);
  const block = fixture.querySelector('nve-code-block')!;
  const control = fixture.querySelector('nve-code-textarea')!;
  const textarea = fixture.querySelector('textarea')!;
  const stable = () => Promise.all([elementIsStable(block), elementIsStable(control)]);
  await stable();
  return { id, block, control, textarea, stable };
}

function highlightedRanges(element: HTMLElement) {
  const code = element.shadowRoot?.querySelector('code');
  const textarea = element.querySelector('textarea');
  return Array.from(CSS.highlights).flatMap(([name, highlight]) =>
    Array.from(highlight)
      .filter(range => (textarea ? 'disconnect' in range : !!code?.contains(range.startContainer)))
      .map(range => ({ name, range }))
  );
}

function spans(element: HTMLElement) {
  return highlightedRanges(element).map(({ name, range }) => [name, range.startOffset, range.endOffset]);
}

describe('language consumers', () => {
  it('requests registered syntax through component initialization and shares the initial load', async () => {
    const id = `initial-${++sequence}`;
    let resolve!: (value: typeof parser) => void;
    const loader = vi.fn(() => new Promise<typeof parser>(done => (resolve = done)));
    registerLanguageResources({ id, loadParser: loader });

    expect(loader).not.toHaveBeenCalled();

    const { block, control, textarea } = await consumers(id);

    await expect.poll(() => loader.mock.calls.length).toBe(1);
    expect(block.shadowRoot?.querySelector('code')?.textContent).toBe('{"answer":42}');
    expect(textarea.value).toBe('{"answer":42}');
    expect(spans(block)).toEqual([]);
    expect(spans(control)).toEqual([]);

    resolve(parser);

    await expect.poll(() => spans(block).length).toBeGreaterThan(0);
    await expect.poll(() => spans(control).length).toBeGreaterThan(0);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('refreshes both mounted consumers on late registration of available syntax', async () => {
    const { id, block, control, stable } = await consumers();

    expect(spans(block)).toEqual([]);
    expect(spans(control)).toEqual([]);

    registerLanguageResources({ id, loadParser: () => parser });
    await loadParser(id);
    await stable();

    expect(spans(block).length).toBeGreaterThan(0);
    expect(spans(control).length).toBeGreaterThan(0);
  });

  it('clears obsolete highlights while the selected language loads', async () => {
    const id = `switch-pending-${++sequence}`;
    const nextId = id + '-python';
    let resolve!: (value: typeof python) => void;
    const pending = new Promise<typeof python>(done => (resolve = done));
    registerLanguageResources({ id, loadParser: () => parser });
    registerLanguageResources({ id: nextId, loadParser: () => pending });
    const { block, control, textarea, stable } = await consumers(id);

    expect(spans(block).length).toBeGreaterThan(0);
    expect(spans(control).length).toBeGreaterThan(0);

    block.setAttribute('language', nextId);
    control.setAttribute('language', nextId);
    await stable();

    expect(spans(block)).toEqual([]);
    expect(spans(control)).toEqual([]);
    expect(block.shadowRoot?.querySelector('code')?.textContent).toBe('{"answer":42}');
    expect(textarea.value).toBe('{"answer":42}');

    resolve(python);

    await expect.poll(() => spans(block).length).toBeGreaterThan(0);
    await expect.poll(() => spans(control).length).toBeGreaterThan(0);
    expect(spans(block).some(([name]) => name === 'nve-code-property')).toBe(false);
    expect(spans(control).some(([name]) => name === 'nve-code-property')).toBe(false);
  });

  it('handles a cached language change in one update and retains ranges on unrelated updates', async () => {
    const id = `cached-${++sequence}`;
    const nextId = `${id}-python`;
    registerLanguageResources({ id, loadParser: () => parser });
    registerLanguageResources({ id: nextId, loadParser: () => python });
    await Promise.all([loadParser(id), loadParser(nextId)]);
    const { block, control, stable } = await consumers(id);
    const blockUpdated = vi.spyOn(block, 'updated');
    const textareaUpdated = vi.spyOn(control, 'updated');

    block.setAttribute('language', nextId);
    control.setAttribute('language', nextId);
    await stable();

    expect(blockUpdated).toHaveBeenCalledTimes(1);
    expect(textareaUpdated).toHaveBeenCalledTimes(1);
    expect(spans(block).some(([name]) => name === 'nve-code-property')).toBe(false);
    expect(spans(control).some(([name]) => name === 'nve-code-property')).toBe(false);

    const blockRanges = highlightedRanges(block).map(({ range }) => range);
    const textareaRanges = highlightedRanges(control).map(({ range }) => range);

    expect(blockRanges.length).toBeGreaterThan(0);
    expect(textareaRanges.length).toBeGreaterThan(0);

    block.requestUpdate();
    control.requestUpdate();
    await stable();
    const nextBlockRanges = highlightedRanges(block).map(({ range }) => range);
    const nextTextareaRanges = highlightedRanges(control).map(({ range }) => range);

    expect(nextBlockRanges).toHaveLength(blockRanges.length);
    expect(nextTextareaRanges).toHaveLength(textareaRanges.length);

    for (const range of blockRanges) expect(nextBlockRanges).toContain(range);
    for (const range of textareaRanges) expect(nextTextareaRanges).toContain(range);
  });

  it('shares a lazy load and preserves native editing, selection, focus, form value, and undo', async () => {
    const { id, block, control, textarea, stable } = await consumers();
    let resolve!: (value: typeof parser) => void;
    const loader = vi.fn(() => new Promise<typeof parser>(done => (resolve = done)));
    registerLanguageResources({ id, loadParser: loader });
    await stable();

    expect(loader).toHaveBeenCalledTimes(1);
    expect(block.shadowRoot?.querySelector('code')?.textContent).toBe('{"answer":42}');

    await userEvent.click(textarea);
    textarea.setSelectionRange(10, 12);
    await userEvent.keyboard('7');
    const value = textarea.value;
    const selection = [textarea.selectionStart, textarea.selectionEnd, textarea.selectionDirection];
    resolve(parser);
    await loadParser(id);
    await stable();

    expect(control.input).toBe(textarea);
    expect(document.activeElement).toBe(textarea);
    expect(textarea.value).toBe(value);
    expect([textarea.selectionStart, textarea.selectionEnd, textarea.selectionDirection]).toEqual(selection);
    expect(new FormData(textarea.form!).get('source')).toBe(value);
    expect(spans(block).length).toBeGreaterThan(0);
    expect(spans(control).length).toBeGreaterThan(0);

    await cdp().send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', commands: ['undo'] });

    expect(textarea.value).toBe('{"answer":42}');
  });

  it('ignores stale syntax after switching languages', async () => {
    const { id, block, control, stable } = await consumers();
    let resolve!: (value: typeof parser) => void;
    const pending = new Promise<typeof parser>(done => (resolve = done));
    registerLanguageResources({ id, loadParser: () => pending });
    registerLanguageResources({ id: id + '-other', loadParser: () => python });
    await stable();
    const old = loadParser(id);

    block.setAttribute('language', id + '-other');
    control.setAttribute('language', id + '-other');
    await stable();
    resolve(parser);
    await old;
    await stable();

    expect(spans(block).length).toBeGreaterThan(0);
    expect(spans(control).length).toBeGreaterThan(0);
    expect(spans(block).some(([name]) => name === 'nve-code-property')).toBe(false);
    expect(spans(control).some(([name]) => name === 'nve-code-property')).toBe(false);
  });

  it('does not retry failed syntax while editing or rendering', async () => {
    const { id, block, control, textarea, stable } = await consumers();
    const loader = vi.fn().mockRejectedValue(new Error('offline'));
    registerLanguageResources({ id, loadParser: loader });
    await expect(loadParser(id)).rejects.toThrow('offline');

    textarea.value += ' ';
    textarea.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    block.requestUpdate();
    control.requestUpdate();
    await stable();

    expect(loader).toHaveBeenCalledTimes(1);
    expect(spans(block)).toEqual([]);
    expect(spans(control)).toEqual([]);
    expect(textarea.value).toBe('{"answer":42} ');
  });

  it('shares a retry when consumers switch back to a failed language', async () => {
    const { id, block, control, textarea, stable } = await consumers();
    let resolve!: (value: typeof parser) => void;
    const pending = new Promise<typeof parser>(done => (resolve = done));
    const loader = vi.fn().mockRejectedValueOnce(new Error('offline')).mockReturnValue(pending);
    registerLanguageResources({ id, loadParser: loader });
    await expect(loadParser(id)).rejects.toThrow('offline');

    block.language = 'text';
    control.language = 'text';
    await stable();
    block.setAttribute('language', id);
    control.setAttribute('language', id);
    await stable();

    expect(loader).toHaveBeenCalledTimes(2);
    expect(spans(block)).toEqual([]);
    expect(spans(control)).toEqual([]);

    resolve(parser);

    await expect.poll(() => spans(block).length).toBeGreaterThan(0);
    await expect.poll(() => spans(control).length).toBeGreaterThan(0);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(control.input).toBe(textarea);
    expect(textarea.value).toBe('{"answer":42}');
  });

  it('shares a retry when failed consumers reconnect', async () => {
    const { id, block, control, textarea, stable } = await consumers();
    let resolve!: (value: typeof parser) => void;
    const pending = new Promise<typeof parser>(done => (resolve = done));
    const loader = vi.fn().mockRejectedValueOnce(new Error('offline')).mockReturnValue(pending);
    registerLanguageResources({ id, loadParser: loader });
    await expect(loadParser(id)).rejects.toThrow('offline');

    block.remove();
    control.remove();
    fixture.querySelector('form')!.append(block, control);
    await stable();

    expect(loader).toHaveBeenCalledTimes(2);
    expect(spans(block)).toEqual([]);
    expect(spans(control)).toEqual([]);

    resolve(parser);

    await expect.poll(() => spans(block).length).toBeGreaterThan(0);
    await expect.poll(() => spans(control).length).toBeGreaterThan(0);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(control.input).toBe(textarea);
    expect(textarea.value).toBe('{"answer":42}');
    expect(new FormData(textarea.form!).get('source')).toBe('{"answer":42}');
  });

  it('unsubscribes disconnected consumers and catches up on reconnect after loading', async () => {
    const { id, block, control, stable } = await consumers();
    let resolve!: (value: typeof parser) => void;
    registerLanguageResources({
      id,
      loadParser: () => new Promise<typeof parser>(done => (resolve = done))
    });
    await stable();
    block.remove();
    control.remove();
    const blockUpdate = vi.spyOn(block, 'requestUpdate');
    const controlUpdate = vi.spyOn(control, 'requestUpdate');
    resolve(parser);
    await loadParser(id);

    expect(blockUpdate).not.toHaveBeenCalled();
    expect(controlUpdate).not.toHaveBeenCalled();

    fixture.append(block, control);
    await stable();

    expect(spans(block).length).toBeGreaterThan(0);
    expect(spans(control).length).toBeGreaterThan(0);
  });
});

describe('syntax change notifications', () => {
  async function setup() {
    fixture = await createFixture(html`<div></div>`);
    const host = Object.assign(fixture, {
      language: `notification-${++sequence}`,
      addController: vi.fn(),
      removeController: vi.fn(),
      updateComplete: Promise.resolve(true),
      requestUpdate: vi.fn()
    });
    const onSyntaxChange = vi.fn();
    const loading = new SyntaxLoadingController(host, { onSyntaxChange });
    controller = loading;
    loading.hostConnected();
    return { host, loading, onSyntaxChange };
  }

  it('notifies once when the selected syntax becomes available', async () => {
    const { host, onSyntaxChange } = await setup();

    expect(onSyntaxChange).not.toHaveBeenCalled();
    expect(host.requestUpdate).not.toHaveBeenCalled();

    registerLanguageResources({ id: host.language, loadParser: () => parser });
    await loadParser(host.language);

    expect(onSyntaxChange).toHaveBeenCalledTimes(1);
    expect(host.requestUpdate).toHaveBeenCalledTimes(1);

    registerLanguageResources({ id: `${host.language}-unrelated`, loadParser: () => python });
    await loadParser(host.language);

    expect(onSyntaxChange).toHaveBeenCalledTimes(1);
    expect(host.requestUpdate).toHaveBeenCalledTimes(1);
  });

  it('waits for pending syntax before notifying the host', async () => {
    const { host, onSyntaxChange } = await setup();
    let resolve!: (value: typeof parser) => void;
    const pending = new Promise<typeof parser>(done => (resolve = done));
    registerLanguageResources({ id: host.language, loadParser: () => pending });

    expect(onSyntaxChange).not.toHaveBeenCalled();
    expect(host.requestUpdate).not.toHaveBeenCalled();

    resolve(parser);
    await loadParser(host.language);

    expect(onSyntaxChange).toHaveBeenCalledTimes(1);
    expect(host.requestUpdate).toHaveBeenCalledTimes(1);
  });

  it('leaves a language change to the host update when syntax arrives before it', async () => {
    const { host, loading, onSyntaxChange } = await setup();
    host.language += '-next';
    let resolve!: (value: typeof parser) => void;
    const pending = new Promise<typeof parser>(done => (resolve = done));
    registerLanguageResources({ id: host.language, loadParser: () => pending });
    resolve(parser);
    await loadParser(host.language);

    expect(onSyntaxChange).not.toHaveBeenCalled();
    expect(host.requestUpdate).not.toHaveBeenCalled();

    loading.hostUpdate();

    expect(onSyntaxChange).not.toHaveBeenCalled();
    expect(host.requestUpdate).not.toHaveBeenCalled();
  });

  it('establishes current syntax on reconnect and subscribes to subsequent language availability', async () => {
    const { host, loading, onSyntaxChange } = await setup();
    let resolve!: (value: typeof parser) => void;
    const pending = new Promise<typeof parser>(done => (resolve = done));
    registerLanguageResources({ id: host.language, loadParser: () => pending });
    loading.hostDisconnected();
    resolve(parser);
    await loadParser(host.language);

    expect(onSyntaxChange).not.toHaveBeenCalled();
    expect(host.requestUpdate).not.toHaveBeenCalled();

    loading.hostConnected();

    expect(onSyntaxChange).not.toHaveBeenCalled();
    expect(host.requestUpdate).not.toHaveBeenCalled();

    host.language += '-next';
    loading.hostUpdate();
    registerLanguageResources({ id: host.language, loadParser: () => python });
    await loadParser(host.language);

    expect(onSyntaxChange).toHaveBeenCalledTimes(1);
    expect(host.requestUpdate).toHaveBeenCalledTimes(1);
  });
});
