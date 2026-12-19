// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { editorEngines } from '../internal/editor/editor-engine.js';
import { MemoryCodeProvider } from '../resources/memory-provider.js';
import type { CodeEditor } from '../code-editor/code-editor.js';
import type { CodeLanguageService, CodeSearchQuery } from '../internal/editor/types.js';
import type { CodeResourceProvider } from '../resources/index.js';
import type { CodeDiagnostics } from '../resources/diagnostics.js';
import type { CodeController } from './code-controller.js';
import './define.js';
import '../code-editor/define.js';
import '../code-input/define.js';

describe('nve-code-controller', () => {
  let fixture: HTMLElement;
  const releases: (() => void)[] = [];
  afterEach(() => {
    for (const release of releases.splice(0)) release();
    if (fixture) removeFixture(fixture);
  });
  async function setup() {
    fixture = await createFixture(
      html`<nve-code-controller id="first"></nve-code-controller><nve-code-controller id="second"></nve-code-controller>`
    );
    return [...fixture.querySelectorAll('nve-code-controller')];
  }
  function view(controller: CodeController, text: string) {
    const query: CodeSearchQuery = {
      search: text,
      replace: '',
      caseSensitive: false,
      wholeWord: false,
      regexp: false,
      valid: true
    };
    const execute = vi.fn(() => true),
      patch = vi.fn(() => true),
      reveal = vi.fn();
    const service = vi.fn((_value: CodeLanguageService) => ({ update: vi.fn(), dispose: vi.fn() }));
    const node = Object.assign(document.createElement('div'), {
      registerLanguageService: service,
      searchReady: true,
      searchQuery: query,
      hasDocumentSymbols: true,
      getOutline: async () => [{ id: text, label: text, from: 0, to: 1 }],
      reveal,
      getSelectionContext: () => undefined,
      isCommandAvailable: (command: string) => command === '--find-next',
      executeCommand: execute,
      setSearchQuery: patch
    });
    controller.append(node);
    const release = controller.registerEditor(node);
    releases.push(release);
    return { node, query, execute, patch, reveal, release, service };
  }
  it('keeps its source API separate from resource authority', () => {
    expectTypeOf<CodeController['provider']>().toEqualTypeOf<CodeResourceProvider>();
    expectTypeOf<MemoryCodeProvider>().toExtend<CodeResourceProvider>();
    expectTypeOf<CodeController>().toExtend<NonNullable<CodeEditor['commandForElement']>>();
    expectTypeOf<CodeController['activeEditorElement']>().toEqualTypeOf<HTMLElement | null>();
    expectTypeOf<CodeController>().not.toHaveProperty('openText');
  });

  it('changes observation and command routing without copying queries or moving focus', async () => {
    const [controller] = await setup();
    const a = view(controller!, 'first'),
      b = view(controller!, 'second');
    const focus = document.activeElement;
    expect(controller!.activeEditorElement).toBe(a.node);
    expect(controller!.searchQuery).toBe(a.query);
    controller!.activeEditorElement = b.node;
    expect(controller!.searchQuery).toBe(b.query);
    expect(a.patch).not.toHaveBeenCalled();
    expect(b.patch).not.toHaveBeenCalled();
    expect(a.execute).not.toHaveBeenCalled();
    expect(b.execute).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(focus);
    expect(controller!.executeCommand('--find-next')).toBe(true);
    expect(b.execute).toHaveBeenCalledWith('--find-next');
    expect(a.execute).not.toHaveBeenCalled();
  });
  it('routes a native invoker command to the active member without relying on bubbling', async () => {
    const [controller] = await setup();
    const first = view(controller!, 'first');
    const second = view(controller!, 'second');
    controller!.activeEditorElement = second.node;
    const button = document.createElement('button');
    button.setAttribute('commandfor', controller!.id);
    button.setAttribute('command', '--find-next');
    fixture.append(button);
    const observed: { bubbles: boolean; prevented: boolean }[] = [];
    controller!.addEventListener('command', event => {
      observed.push({ bubbles: event.bubbles, prevented: event.defaultPrevented });
    });

    button.click();
    expect(second.execute).toHaveBeenCalledExactlyOnceWith('--find-next');
    expect(first.execute).not.toHaveBeenCalled();
    expect(observed).toEqual([{ bubbles: false, prevented: true }]);

    controller!.activeEditorElement = null;
    button.click();
    expect(second.execute).toHaveBeenCalledOnce();
    expect(observed).toEqual([
      { bubbles: false, prevented: true },
      { bubbles: false, prevented: false }
    ]);
  });

  it('leaves canceled invoker commands and descendant command actions untouched', async () => {
    const [controller] = await setup();
    const active = view(controller!, 'active');
    const button = document.createElement('button');
    button.setAttribute('commandfor', controller!.id);
    button.setAttribute('command', '--find-next');
    fixture.append(button);
    controller!.addEventListener('command', event => event.preventDefault(), { capture: true });

    button.click();
    expect(active.execute).not.toHaveBeenCalled();
    const descendantCommand = new CommandEvent('command', { command: '--find-next', bubbles: true });
    active.node.dispatchEvent(descendantCommand);
    expect(active.execute).not.toHaveBeenCalled();
  });

  it('keeps active interaction independent between controllers sharing one provider', async () => {
    const [first, second] = await setup();
    const provider = new MemoryCodeProvider();
    first!.provider = provider;
    second!.provider = provider;
    const a = view(first!, 'a'),
      b = view(first!, 'b'),
      c = view(second!, 'c');
    first!.activateEditor(b.node);
    expect(first!.activeEditorElement).toBe(b.node);
    expect(second!.activeEditorElement).toBe(c.node);
    a.node.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(first!.activeEditorElement).toBe(a.node);
    expect(second!.activeEditorElement).toBe(c.node);
  });
  it('keeps aggregate diagnostics when context is empty and rejects view commands', async () => {
    const [controller] = await setup();
    const source = controller!.provider.diagnostics!;
    const publisher = (source as CodeDiagnostics).createPublisher('test');
    releases.push(() => publisher.dispose());
    publisher.replace('memory:/unopened', 'revision', [
      { id: 'warning', from: 0, to: 1, severity: 'warning', message: 'Headless' }
    ]);
    const a = view(controller!, 'a');
    controller!.activeEditorElement = null;
    expect(controller!.diagnosticSource).toBe(source);
    expect(controller!.diagnosticSource!.batches.map(batch => batch.uri)).toEqual(['memory:/unopened']);
    expect(controller!.searchQuery).toBeUndefined();
    expect(controller!.searchReady).toBe(false);
    expect(controller!.isCommandAvailable('--find-next')).toBe(false);
    expect(await controller!.getOutline(new AbortController().signal)).toEqual([]);
    expect(controller!.executeCommand('--find-next')).toBe(false);
    expect(a.execute).not.toHaveBeenCalled();
  });
  it('falls back to a surviving view and ignores obsolete membership cleanup', async () => {
    const [controller] = await setup();
    const a = view(controller!, 'a'),
      b = view(controller!, 'b');
    controller!.activateEditor(b.node);
    b.release();
    expect(controller!.activeEditorElement).toBe(a.node);
    const newer = controller!.registerEditor(a.node);
    releases.push(newer);
    a.release();
    expect(controller!.activeEditorElement).toBe(a.node);
    newer();
    expect(controller!.activeEditorElement).toBeNull();
  });
  it('forwards active-view updates and observes provider replacement without disposing it', async () => {
    const [controller] = await setup();
    const a = view(controller!, 'a'),
      b = view(controller!, 'b');
    const changed = vi.fn();
    controller!.addEventListener('search-change', changed);
    b.node.dispatchEvent(new CustomEvent('search-change'));
    expect(changed).not.toHaveBeenCalled();
    a.node.dispatchEvent(new CustomEvent('search-change'));
    expect(changed).toHaveBeenCalledTimes(1);
    const providerChanged = vi.fn();
    controller!.addEventListener('controller-change', providerChanged);
    const dispose = vi.fn();
    const replacement = Object.assign(new MemoryCodeProvider(), { dispose });
    controller!.provider = replacement;
    await controller!.updateComplete;
    expect(providerChanged).toHaveBeenCalledTimes(1);
    controller!.remove();
    expect(dispose).not.toHaveBeenCalled();
  });
  it('attaches shared analyzer configuration to current and future views without owning the service', async () => {
    const [controller] = await setup();
    const original: CodeLanguageService = { documentSymbols: () => [] };
    const registration = controller!.registerLanguageService(original);
    releases.push(() => registration.dispose());
    const first = view(controller!, 'first');
    expect(first.service).toHaveBeenCalledWith(original);
    const updated: CodeLanguageService = { documentSymbols: () => [] };
    registration.update(updated);
    expect(first.service.mock.results[0]!.value.update).toHaveBeenCalledWith(updated);
    const second = view(controller!, 'second');
    expect(second.service).toHaveBeenCalledWith(updated);
    first.release();
    expect(first.service.mock.results[0]!.value.dispose).toHaveBeenCalledTimes(1);
    registration.dispose();
    expect(second.service.mock.results[0]!.value.dispose).toHaveBeenCalledTimes(1);
  });
  it('retains activation across unrelated focus and falls back by activation then membership order', async () => {
    const [controller] = await setup();
    const a = view(controller!, 'a'),
      b = view(controller!, 'b'),
      c = view(controller!, 'c');
    controller!.activateEditor(a.node);
    controller!.activateEditor(b.node);
    b.release();
    expect(controller!.activeEditorElement).toBe(a.node);
    a.release();
    expect(controller!.activeEditorElement).toBe(c.node);
    const button = document.createElement('button');
    fixture.append(button);
    button.focus();
    expect(controller!.activeEditorElement).toBe(c.node);
    controller!.activeEditorElement = null;
    expect(controller!.activeEditorElement).toBeNull();
    c.node.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(controller!.activeEditorElement).toBe(c.node);
    controller!.activeEditorElement = null;
    view(controller!, 'new');
    expect(controller!.activeEditorElement).toBe(c.node);
  });

  it('does not activate an outer member when a nested private Input receives focus', async () => {
    const [controller] = await setup();
    const a = view(controller!, 'a'),
      b = view(controller!, 'b');
    const input = document.createElement('nve-code-input');
    b.node.append(input);
    await input.whenReady();
    controller!.activeEditorElement = a.node;
    input.focus();
    expect(controller!.activeEditorElement).toBe(a.node);
  });

  it('ends obsolete notification fan-out after reentrant activation returns to the same member', async () => {
    const [controller] = await setup();
    const a = view(controller!, 'a'),
      b = view(controller!, 'b');
    let redirect = true;
    const observed: HTMLElement[] = [];
    controller!.addEventListener('active-editor-change', () => {
      if (redirect && controller!.activeEditorElement === b.node) {
        redirect = false;
        controller!.activeEditorElement = a.node;
        controller!.activeEditorElement = b.node;
      }
    });
    controller!.addEventListener('resource-change', event => {
      if (event.composedPath()[0] === controller) observed.push(controller!.activeEditorElement!);
    });
    controller!.activeEditorElement = b.node;
    expect(observed).toEqual([a.node, b.node]);
    expect(controller!.activeEditorElement).toBe(b.node);
  });

  it('preserves application flex positions and gaps through its host and wrapper', async () => {
    fixture = await createFixture(html`
      <div style="display:flex;flex-direction:column;gap:12px">
        <nve-code-controller>
          <span style="display:block;width:40px;height:20px">First</span>
          <span style="display:block;width:40px;height:20px">Second</span>
        </nve-code-controller>
        <span style="display:block;width:40px;height:20px">Third</span>
      </div>
    `);
    const controller = fixture.querySelector('nve-code-controller')!;
    await elementIsStable(controller);
    const [first, second, third] = [...fixture.querySelectorAll('span')].map(child => child.getBoundingClientRect());
    expect(getComputedStyle(controller).display).toBe('contents');
    expect(first!.width).toBe(40);
    expect(second!.top - first!.bottom).toBe(12);
    expect(third!.top - second!.bottom).toBe(12);
    expect([second!.left, third!.left]).toEqual([first!.left, first!.left]);
  });
});

describe('nve-code-controller activation lifecycle', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });
  it('does not retain a view removed synchronously during first activation', async () => {
    fixture = await createFixture(html`<nve-code-controller></nve-code-controller>`);
    const controller = fixture.querySelector('nve-code-controller')!;
    controller.provider = new MemoryCodeProvider([{ uri: 'memory:/a', text: 'alpha' }]);
    await elementIsStable(controller);
    const editor = document.createElement('nve-code-editor');
    editor.src = 'memory:/a';
    controller.addEventListener('active-editor-change', () => {
      if (controller.activeEditorElement === editor) editor.remove();
    });
    controller.append(editor);
    await editor.updateComplete;
    expect(editor.isConnected).toBe(false);
    expect(controller.activeEditorElement).toBeNull();
    expect(controller.hasDocumentSymbols).toBe(false);
    expect(controller.isCommandAvailable('--select-all')).toBe(false);
  });
});

describe('Controller Find requests from active resource views', () => {
  type Placement = 'nested' | 'external';
  interface Observation {
    readonly event: Event;
    readonly target: EventTarget | null;
    readonly origin: EventTarget | undefined;
  }
  function presentation(editor: CodeEditor): HTMLElement {
    const root = editorEngines.get(editor)?.view.dom;
    if (!(root instanceof HTMLElement)) throw new Error('Missing initialized source presentation');
    return root;
  }
  function findEvent(): CustomEvent {
    return new CustomEvent('find-request', { bubbles: true, composed: true });
  }

  let fixture: HTMLElement;
  const providers: MemoryCodeProvider[] = [];
  afterEach(() => {
    if (fixture) removeFixture(fixture);
    for (const provider of providers.splice(0)) provider.dispose();
  });
  async function setup(placement: Placement) {
    const provider = new MemoryCodeProvider([
      { uri: 'memory:/first', text: 'alpha beta alpha' },
      { uri: 'memory:/second', text: 'other source' }
    ]);
    providers.push(provider);
    fixture = await createFixture(html`<nve-code-controller id="project" .provider=${provider}></nve-code-controller>`);
    const controller = fixture.querySelector('nve-code-controller')!;
    const layout = document.createElement('div');
    const editor = document.createElement('nve-code-editor');
    editor.src = 'memory:/first';
    editor.search = true;
    editor.label = 'Find source';
    if (placement === 'nested') {
      controller.append(layout);
      layout.append(editor);
    } else {
      fixture.append(layout);
      editor.commandForElement = controller;
      layout.attachShadow({ mode: 'open' }).append(editor);
    }
    const other = document.createElement('nve-code-editor');
    other.commandForElement = controller;
    other.src = 'memory:/second';
    other.search = true;
    other.label = 'Other source';
    fixture.append(other);
    await Promise.all([editor.whenReady(), other.whenReady()]);
    await expect.poll(() => editor.searchReady && other.searchReady).toBe(true);
    controller.activeEditorElement = editor;
    const original: Observation[] = [];
    const propagated: Event[] = [];
    const contextual: Observation[] = [];
    editor.addEventListener('find-request', event => {
      original.push({ event, target: event.target, origin: event.composedPath()[0] });
    });
    fixture.addEventListener('find-request', event => {
      if (event.composedPath().includes(editor)) propagated.push(event);
    });
    controller.addEventListener('find-request', event => {
      if (event.target === controller)
        contextual.push({ event, target: event.target, origin: event.composedPath()[0] });
    });
    return { controller, editor, other, original, propagated, contextual };
  }

  it('publishes one endpoint request for actual Find in a nested view', async () => {
    const { controller, editor, original, propagated, contextual } = await setup('nested');
    expect(controller.executeCommand('--find')).toBe(true);
    await expect.poll(() => contextual.length).toBe(1);
    expect(original).toHaveLength(1);
    expect(propagated).toEqual([original[0]!.event]);
    expect(original[0]!.origin).toBe(editor);
    expect(original[0]!.target).toBe(editor);
    expect(original[0]!.event.bubbles).toBe(true);
    expect(original[0]!.event.composed).toBe(true);
    expect(original[0]!.event.defaultPrevented).toBe(false);
    expect(contextual[0]!.event).not.toBe(original[0]!.event);
    expect(contextual[0]!.target).toBe(controller);
    expect(contextual[0]!.origin).toBe(controller);
  });
  it('publishes one endpoint request for actual Find in an external view', async () => {
    const { controller, editor, original, propagated, contextual } = await setup('external');
    expect(controller.executeCommand('--find')).toBe(true);
    await expect.poll(() => contextual.length).toBe(1);
    expect(original).toHaveLength(1);
    expect(propagated).toEqual([original[0]!.event]);
    expect(original[0]!.origin).toBe(editor);
    expect(original[0]!.target).toBe(editor);
    expect(original[0]!.event.bubbles).toBe(true);
    expect(original[0]!.event.composed).toBe(true);
    expect(original[0]!.event.defaultPrevented).toBe(false);
    expect(contextual[0]!.event).not.toBe(original[0]!.event);
    expect(contextual[0]!.target).toBe(controller);
    expect(contextual[0]!.origin).toBe(controller);
  });

  it('publishes a normalized request when the native view is wrapped inside its presentation host', async () => {
    const { controller, editor, original, propagated, contextual } = await setup('nested');
    const native = presentation(editor);
    const wrapper = document.createElement('div');
    native.replaceWith(wrapper);
    wrapper.append(native);

    expect(controller.executeCommand('--find')).toBe(true);
    await expect.poll(() => contextual.length).toBe(1);
    expect(original).toHaveLength(1);
    expect(original[0]!.origin).toBe(editor);
    expect(propagated).toEqual([original[0]!.event]);
    expect(contextual[0]!.origin).toBe(controller);
  });

  it('ignores a slotted companion request from a nested Editor', async () => {
    const { editor, contextual, propagated } = await setup('nested');
    const control = document.createElement('button');
    editor.append(control);
    const request = findEvent();
    control.dispatchEvent(request);
    expect(contextual).toHaveLength(0);
    expect(propagated).toEqual([request]);
  });

  it('ignores a control inside the native presentation request from a nested Editor', async () => {
    const { editor, contextual, propagated } = await setup('nested');
    const control = document.createElement('button');
    presentation(editor).append(control);
    const request = findEvent();
    control.dispatchEvent(request);
    expect(contextual).toHaveLength(0);
    expect(propagated).toEqual([request]);
  });

  it('ignores a separate shadow control request from a nested Editor', async () => {
    const { editor, contextual, propagated } = await setup('nested');
    const control = document.createElement('button');
    editor.shadowRoot!.append(control);
    const request = findEvent();
    control.dispatchEvent(request);
    expect(contextual).toHaveLength(0);
    expect(propagated).toEqual([request]);
  });

  it('ignores a slotted companion request from a externally associated Editor', async () => {
    const { editor, contextual, propagated } = await setup('external');
    const control = document.createElement('button');
    editor.append(control);
    const request = findEvent();
    control.dispatchEvent(request);
    expect(contextual).toHaveLength(0);
    expect(propagated).toEqual([request]);
  });

  it('ignores a control inside the native presentation request from a externally associated Editor', async () => {
    const { editor, contextual, propagated } = await setup('external');
    const control = document.createElement('button');
    presentation(editor).append(control);
    const request = findEvent();
    control.dispatchEvent(request);
    expect(contextual).toHaveLength(0);
    expect(propagated).toEqual([request]);
  });

  it('ignores a separate shadow control request from a externally associated Editor', async () => {
    const { editor, contextual, propagated } = await setup('external');
    const control = document.createElement('button');
    editor.shadowRoot!.append(control);
    const request = findEvent();
    control.dispatchEvent(request);
    expect(contextual).toHaveLength(0);
    expect(propagated).toEqual([request]);
  });

  it('ignores actual Find from an inactive Editor', async () => {
    const { controller, editor, other, contextual, propagated } = await setup('external');
    controller.activeEditorElement = other;
    expect(editor.executeCommand('--find')).toBe(true);
    await expect.poll(() => propagated.length).toBe(1);
    expect(contextual).toHaveLength(0);
    expect(controller.activeEditorElement).toBe(other);
  });

  it('ignores an obsolete request immediately when its source URI changes', async () => {
    const { editor, contextual, propagated } = await setup('external');
    editor.src = 'memory:/second';
    const request = findEvent();
    editor.dispatchEvent(request);
    expect(propagated).toEqual([request]);
    expect(contextual).toHaveLength(0);
  });

  it('ignores an obsolete request immediately when its explicit target ID becomes unresolved', async () => {
    const { editor, contextual, propagated } = await setup('external');
    editor.commandfor = 'missing-controller';
    const request = findEvent();
    editor.dispatchEvent(request);
    expect(propagated).toEqual([request]);
    expect(contextual).toHaveLength(0);
  });

  it('ignores an obsolete request immediately when its direct Controller reference changes', async () => {
    const { editor, contextual, propagated } = await setup('external');
    editor.commandForElement = document.createElement('nve-code-controller');
    const request = findEvent();
    editor.dispatchEvent(request);
    expect(propagated).toEqual([request]);
    expect(contextual).toHaveLength(0);
  });

  it('ignores an obsolete request immediately when its Provider authority changes', async () => {
    const { controller, editor, contextual, propagated } = await setup('external');
    const replacement = new MemoryCodeProvider();
    providers.push(replacement);
    controller.provider = replacement;
    const request = findEvent();
    editor.dispatchEvent(request);
    expect(propagated).toEqual([request]);
    expect(contextual).toHaveLength(0);
  });

  it('does not redirect an old request when a source observer selects another view', async () => {
    const { controller, editor, other, contextual, propagated } = await setup('external');
    const before = other.getSelectionContext();
    const query = other.searchQuery;
    editor.addEventListener(
      'find-request',
      () => {
        controller.activeEditorElement = other;
      },
      { once: true, capture: true }
    );
    expect(controller.executeCommand('--find')).toBe(true);
    await expect.poll(() => propagated.length).toBe(1);
    expect(controller.activeEditorElement).toBe(other);
    expect(contextual).toHaveLength(0);
    expect(other.getSelectionContext()).toEqual(before);
    expect(other.searchQuery).toEqual(query);
  });

  it('preserves a normalized request when presentation changes during live membership eligibility evaluation', async () => {
    const { controller, editor, contextual, propagated } = await setup('external');
    const engine = editorEngines.get(editor);
    if (!engine) throw new Error('Missing editing engine');
    let replacePresentation = false;
    controller.registerEditor(editor, () => {
      if (replacePresentation) {
        replacePresentation = false;
        engine.reconstruct();
      }
      return true;
    });
    controller.activeEditorElement = editor;
    const original = presentation(editor);
    editor.addEventListener(
      'find-request',
      () => {
        replacePresentation = true;
      },
      { once: true }
    );

    expect(controller.executeCommand('--find')).toBe(true);
    await expect.poll(() => propagated.length).toBe(1);
    expect(presentation(editor)).not.toBe(original);
    expect(controller.activeEditorElement).toBe(editor);
    expect(contextual).toHaveLength(1);
  });

  it('ignores requests after the Controller disconnects', async () => {
    const { controller, editor, contextual } = await setup('external');
    controller.remove();
    editor.dispatchEvent(findEvent());
    expect(contextual).toHaveLength(0);
  });
  it('ignores requests after the Editor disconnects', async () => {
    const { editor, contextual } = await setup('external');
    editor.remove();
    editor.dispatchEvent(findEvent());
    expect(contextual).toHaveLength(0);
  });
});

describe('Controller observation across composition boundaries', () => {
  async function editorFixture() {
    const provider = new MemoryCodeProvider([
      { uri: 'file:///main.ts', text: 'const answer = 42;\n' },
      { uri: 'file:///other.ts', text: 'other' }
    ]);
    const fixture = await createFixture(html`
      <nve-code-controller id="project" .provider=${provider}></nve-code-controller>
      <nve-code-editor id="first" commandfor="project" src="file:///main.ts" label="First editor"></nve-code-editor>
      <nve-code-editor id="second" commandfor="project" src="file:///main.ts" label="Second editor"></nve-code-editor>
    `);
    const first = fixture.querySelector('nve-code-editor');
    const second = fixture.querySelectorAll('nve-code-editor')[1];
    if (!first || !second) throw new Error('Missing editor fixture');
    await Promise.all([first.whenReady(), second.whenReady()]);
    return { fixture, first, second, provider };
  }

  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('activates an external shadow view and preserves its original composed notification', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const controller = fixture.querySelector('nve-code-controller')!;
    const host = document.createElement('div');
    fixture.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const editor = document.createElement('nve-code-editor');
    editor.commandForElement = controller;
    editor.src = 'file:///main.ts';
    shadow.append(editor);
    await editor.whenReady();
    controller.activeEditorElement = setup.first;
    editor.focus();
    expect(controller.activeEditorElement).toBe(editor);
    const original: Event[] = [];
    const contextual: Event[] = [];
    fixture.addEventListener('document-change', event => {
      if (event.composedPath()[0] === editor) original.push(event);
    });
    controller.addEventListener('document-change', event => {
      if (event.composedPath()[0] === controller) contextual.push(event);
    });
    const detail = { source: 'external-view' };
    const notification = new CustomEvent('document-change', { detail, bubbles: true, composed: true });
    editor.dispatchEvent(notification);
    expect(original).toEqual([notification]);
    expect(contextual).toHaveLength(1);
    expect((contextual[0] as CustomEvent).detail).toBe(detail);
  });

  it('keeps source notifications observable without making inactive views contextual', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'memory:/shared', text: 'alpha beta' }]);
    fixture = await createFixture(html`<nve-code-controller .provider=${provider}>
      <nve-code-editor src="memory:/shared"></nve-code-editor>
      <nve-code-editor src="memory:/shared"></nve-code-editor>
    </nve-code-controller>`);
    const controller = fixture.querySelector('nve-code-controller')!;
    const [first, second] = [...fixture.querySelectorAll('nve-code-editor')];
    await Promise.all([first!.whenReady(), second!.whenReady()]);
    controller.activeEditorElement = first!;
    const origins: EventTarget[] = [];
    controller.addEventListener('document-change', event => origins.push(event.composedPath()[0]!));
    first!.dispatchEvent(new CustomEvent('document-change', { bubbles: true, composed: true }));
    expect(origins.filter(origin => origin === controller)).toHaveLength(1);
    expect(origins.filter(origin => origin === first)).toHaveLength(1);
    origins.length = 0;
    second!.dispatchEvent(new CustomEvent('document-change', { bubbles: true, composed: true }));
    expect(origins).toEqual([second]);
  });

  it('rejects stale routing immediately when authority or explicit association changes', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const controller = fixture.querySelector('nve-code-controller')!;
    const other = document.createElement('nve-code-controller');
    other.provider = new MemoryCodeProvider([{ uri: 'file:///main.ts', text: 'another authority' }]);
    fixture.append(other);
    await other.updateComplete;
    controller.activeEditorElement = setup.first;
    const session = setup.first.session;
    const contextual: Event[] = [];
    controller.addEventListener('document-change', event => {
      if (event.composedPath()[0] === controller) contextual.push(event);
    });
    expect(controller.isCommandAvailable('--select-all')).toBe(true);
    controller.provider = other.provider;
    expect(controller.isCommandAvailable('--select-all')).toBe(false);
    expect(controller.executeCommand('--select-all')).toBe(false);
    setup.first.dispatchEvent(new CustomEvent('document-change', { bubbles: true, composed: true }));
    expect(contextual).toHaveLength(0);
    controller.provider = setup.provider;
    controller.activeEditorElement = setup.second;
    setup.first.commandForElement = other;
    setup.first.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(controller.activeEditorElement).toBe(setup.second);
    expect(setup.first.getSelectionContext()).toBeUndefined();
    expect(setup.first.executeCommand('--select-all')).toBe(false);
    await setup.first.whenReady();
    expect(setup.first.resourceProvider).toBe(other.provider);
    expect(setup.first.session).not.toBe(session);
    setup.first.focus();
    expect(other.activeEditorElement).toBe(setup.first);
  });

  it('retains ownership of service attachments recreated during membership disposal', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const controller = fixture.querySelector('nve-code-controller')!;
    const registrations: { disposals: number }[] = [];
    const register = setup.first.registerLanguageService.bind(setup.first);
    let reattach = false;
    let releaseReplacement: (() => void) | undefined;
    setup.first.registerLanguageService = service => {
      const registration = register(service);
      const observed = { disposals: 0 };
      registrations.push(observed);
      return {
        update: value => registration.update(value),
        dispose: () => {
          observed.disposals++;
          registration.dispose();
          if (reattach) {
            reattach = false;
            releaseReplacement = controller.registerEditor(setup.first);
          }
        }
      };
    };
    const shared = controller.registerLanguageService({ documentSymbols: () => [] });
    try {
      const release = controller.registerEditor(setup.first);
      reattach = true;
      release();
      expect(registrations).toHaveLength(3);
      const latest = registrations.at(-1)!;
      expect(latest.disposals).toBe(0);
      shared.dispose();
      expect(latest.disposals).toBe(1);
    } finally {
      reattach = false;
      shared.dispose();
      releaseReplacement?.();
    }
  });

  it('disposes a late attachment when its shared service ends inside the attachment callback', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const controller = fixture.querySelector('nve-code-controller')!;
    const shared = controller.registerLanguageService({ documentSymbols: () => [] });
    const editor = document.createElement('nve-code-editor');
    const register = editor.registerLanguageService.bind(editor);
    let disposals = 0;
    editor.registerLanguageService = service => {
      const registration = register(service);
      shared.dispose();
      return {
        update: value => registration.update(value),
        dispose: () => {
          disposals++;
          registration.dispose();
        }
      };
    };
    editor.commandForElement = controller;
    editor.src = 'file:///main.ts';
    fixture.append(editor);
    await editor.whenReady();
    expect(disposals).toBe(1);
    shared.dispose();
    editor.remove();
    expect(disposals).toBe(1);
  });

  it('does not overwrite a replacement membership installed during registration cleanup', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const controller = fixture.querySelector('nve-code-controller')!;
    const register = setup.first.registerLanguageService.bind(setup.first);
    const registrations: { disposals: number }[] = [];
    let replace = true;
    let releaseReplacement: (() => void) | undefined;
    setup.first.registerLanguageService = service => {
      const registration = register(service);
      const observed = { disposals: 0 };
      registrations.push(observed);
      return {
        update: value => registration.update(value),
        dispose: () => {
          observed.disposals++;
          registration.dispose();
          if (replace) {
            replace = false;
            releaseReplacement = controller.registerEditor(setup.first);
          }
        }
      };
    };
    const shared = controller.registerLanguageService({ documentSymbols: () => [] });
    try {
      const releaseOuter = controller.registerEditor(setup.first);
      controller.activeEditorElement = setup.first;
      const contextual: Event[] = [];
      controller.addEventListener('document-change', event => {
        if (event.composedPath()[0] === controller) contextual.push(event);
      });
      setup.first.dispatchEvent(new CustomEvent('document-change', { bubbles: true, composed: true }));
      expect(contextual).toHaveLength(1);
      releaseOuter();
      expect(controller.activeEditorElement).toBe(setup.first);
      shared.dispose();
      expect(registrations.every(registration => registration.disposals === 1)).toBe(true);
    } finally {
      replace = false;
      shared.dispose();
      releaseReplacement?.();
    }
  });
});
