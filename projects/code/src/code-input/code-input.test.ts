// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { EditorEngine, editorEngines } from '../internal/editor/editor-engine.js';
import { MemoryCodeProvider } from '../resources/index.js';
import type { CodeInput } from './code-input.js';
import '../code-controller/define.js';
import '../code-editor/define.js';
import './define.js';

describe('nve-code-input private form document', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });
  async function setup() {
    fixture = await createFixture(
      html`<form><label for="source">Source</label><nve-code-input id="source" name="source" value="initial" required search></nve-code-input></form>`
    );
    const input = fixture.querySelector('nve-code-input')!;
    await input.whenReady();
    return { input, form: fixture.querySelector('form')! };
  }
  it('keeps its source API private and form associated', () => {
    expectTypeOf<CodeInput['value']>().toBeString();
    expectTypeOf<CodeInput['reset']>().toEqualTypeOf<() => void>();
    expectTypeOf<CodeInput>().not.toHaveProperty('src');
    expectTypeOf<CodeInput>().not.toHaveProperty('getDocumentContext');
  });

  it('owns a form value without a public resource-binding API', async () => {
    const { input, form } = await setup();
    expect(input.value).toBe('initial');
    expect(new FormData(form).get('source')).toBe('initial');
    expect('src' in input).toBe(false);
    expect('provider' in input).toBe(false);
    expect('providerElement' in input).toBe(false);
    expect('resourceProvider' in input).toBe(false);
    expect('session' in input).toBe(false);
    expect(input.checkValidity()).toBe(true);
  });
  it('initializes attribute and pre-ready values without an undo step to an empty document', async () => {
    const { input, form } = await setup();
    expect(input.isCommandAvailable('--undo')).toBe(false);
    input.value = 'changed';
    expect(input.isCommandAvailable('--undo')).toBe(true);
    form.reset();
    expect(input.value).toBe('initial');
    expect(input.executeCommand('--undo')).toBe(true);
    expect(input.value).toBe('changed');
    const early = document.createElement('nve-code-input');
    early.value = 'assigned before connection';
    fixture.append(early);
    await early.whenReady();
    expect(early.value).toBe('assigned before connection');
    expect(early.isCommandAvailable('--undo')).toBe(false);
  });
  it('keeps native-style dirty defaults and resets only its own field', async () => {
    const { input, form } = await setup();
    input.defaultValue = 'next';
    expect(input.value).toBe('next');
    input.value = 'edited';
    input.defaultValue = 'reset';
    expect(input.value).toBe('edited');
    form.reset();
    expect(input.value).toBe('reset');
    expect(new FormData(form).get('source')).toBe('reset');
    input.value = '';
    expect(input.validity.valueMissing).toBe(true);
    input.setCustomValidity('Review this field');
    expect(input.validationMessage).toBe('Review this field');
  });
  it('uses Forms reset notification after resetting its private value and dirty default', async () => {
    const { input, form } = await setup();
    input.value = 'edited';
    const reset = vi.fn(() => {
      expect(input.value).toBe('initial');
      input.defaultValue = 'new baseline';
      expect(input.value).toBe('new baseline');
    });
    input.addEventListener('reset', reset);
    form.reset();
    expect(reset).toHaveBeenCalledOnce();
    expect(new FormData(form).get('source')).toBe('new baseline');
  });
  it('resets a missing default to empty repeatedly after preconnection and later assignments', async () => {
    fixture = await createFixture(html`<form></form>`);
    const form = fixture.querySelector('form')!;
    const input = document.createElement('nve-code-input');
    input.name = 'source';
    input.value = 'assigned before connection';
    form.append(input);
    await input.whenReady();

    input.reset();
    expect(input.value).toBe('');
    expect(new FormData(form).get('source')).toBe('');
    input.value = 'later assignment';
    input.reset();
    expect(input.value).toBe('');
    input.defaultValue = 'new default';
    expect(input.value).toBe('new default');
  });
  it('keeps assignments from reset listeners dirty and permits a later reset', async () => {
    const { input } = await setup();
    input.value = 'edited';
    input.addEventListener(
      'reset',
      () => {
        expect(input.value).toBe('initial');
        input.value = 'listener assignment';
        input.defaultValue = 'later default';
      },
      { once: true }
    );

    input.reset();
    expect(input.value).toBe('listener assignment');
    input.defaultValue = 'latest default';
    expect(input.value).toBe('listener assignment');
    input.reset();
    expect(input.value).toBe('latest default');
  });
  it('clears reset mode after a failed default write before accepting ordinary assignments', async () => {
    const { input } = await setup();
    input.value = 'edited';
    const prepare = vi.spyOn(input, 'prepareFormEdit').mockImplementationOnce(() => {
      throw new Error('Reset write failed');
    });

    expect(() => input.reset()).toThrow('Reset write failed');
    expect(input.value).toBe('edited');
    input.value = 'ordinary assignment';
    input.defaultValue = 'later default';
    expect(input.value).toBe('ordinary assignment');
    input.reset();
    expect(input.value).toBe('later default');
    prepare.mockRestore();
  });
  it('accepts synchronous error-listener recovery after a native form reset fails', async () => {
    const { input, form } = await setup();
    input.value = 'edited';
    const prepare = vi.spyOn(input, 'prepareFormEdit').mockImplementationOnce(() => {
      throw new Error('Reset write failed');
    });
    const recover = vi.fn(() => {
      input.value = 'recovered assignment';
      input.defaultValue = 'recovery default';
    });
    input.addEventListener('code-error', recover);

    form.reset();
    expect(recover).toHaveBeenCalledOnce();
    expect(input.value).toBe('recovered assignment');
    expect(new FormData(form).get('source')).toBe('recovered assignment');
    input.reset();
    expect(input.value).toBe('recovery default');
    prepare.mockRestore();
  });
  it('resets JSON-looking defaults as literal source and reports canceled attachment readiness', async () => {
    const { input, form } = await setup();
    const source = '{"mode":"private","value":"source"}';
    input.defaultValue = source;
    input.value = 'edited';
    form.reset();
    expect(input.value).toBe(source);
    const pending = input.whenReady();
    input.remove();
    await expect(pending).rejects.toThrow('disconnected');
  });
  it('keeps its private document when moved into a controller or reconnected', async () => {
    const { input } = await setup();
    input.value = 'private edit';
    const session = editorEngines.get(input)?.session;
    const controller = document.createElement('nve-code-controller');
    fixture.append(controller);
    controller.append(input);
    await input.whenReady();
    expect(input.value).toBe('private edit');
    expect(editorEngines.get(input)?.session).toBe(session);
    input.remove();
    input.value = 'disconnected edit';
    controller.append(input);
    await input.whenReady();
    expect(input.value).toBe('disconnected edit');
  });
  it('accepts native input and emits one committed change after focus leaves', async () => {
    const { input, form } = await setup();
    const changed = vi.fn(),
      edited = vi.fn();
    input.addEventListener('change', changed);
    input.addEventListener('input', edited);
    input.reveal(0, input.value.length);
    await userEvent.keyboard('typed');
    expect(input.value).toBe('typed');
    expect(new FormData(form).get('source')).toBe('typed');
    expect(edited).toHaveBeenCalledTimes(5);
    const button = document.createElement('button');
    fixture.append(button);
    button.focus();
    await expect.poll(() => changed.mock.calls.length).toBe(1);
  });
  it('uses form-disabled state and keeps readonly values successful', async () => {
    const { input, form } = await setup();
    input.readOnly = true;
    await elementIsStable(input);
    expect(new FormData(form).get('source')).toBe('initial');
    expect(input.isCommandAvailable('--indent')).toBe(false);
    input.value = 'application';
    expect(input.value).toBe('application');
    input.disabled = true;
    await elementIsStable(input);
    expect(new FormData(form).get('source')).toBeNull();
  });
  it('restores private string state independently of reset', async () => {
    const { input, form } = await setup();
    const edited = vi.fn(),
      changed = vi.fn();
    input.addEventListener('input', edited);
    input.addEventListener('change', changed);
    input.formStateRestoreCallback('restored', 'restore');
    expect(input.value).toBe('restored');
    expect(new FormData(form).get('source')).toBe('restored');
    await input.whenReady();
    expect(input.value).toBe('restored');
    form.reset();
    expect(input.value).toBe('initial');
    expect(edited).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });
  it('restores empty string state as an empty required form value', async () => {
    const { input, form } = await setup();
    input.formStateRestoreCallback('', 'restore');
    expect(input.value).toBe('');
    expect(new FormData(form).get('source')).toBe('');
    expect(input.validity.valueMissing).toBe(true);
  });
  it('preserves JSON-looking source when restoring native form state', async () => {
    const { input, form } = await setup();
    const state = '{"mode":"standalone","value":"literal source"}';
    input.formStateRestoreCallback(state, 'restore');
    expect(input.value).toBe(state);
    expect(new FormData(form).get('source')).toBe(state);
  });
  it('rejects disconnected readiness and treats null and undefined as empty private values', async () => {
    const input = document.createElement('nve-code-input');
    await expect(input.whenReady()).rejects.toThrow();
    input.value = null;
    expect(input.value).toBe('');
    input.value = undefined;
    expect(input.value).toBe('');
    fixture = await createFixture(html`<div></div>`);
    fixture.append(input);
    await input.whenReady();
    input.value = 42;
    expect(input.value).toBe('42');
    input.remove();
    expect(input.ready).toBe(false);
    await expect(input.whenReady()).rejects.toThrow();
  });

  it('inherits disabled fieldset elements without losing its private value', async () => {
    fixture = await createFixture(html`
      <form><fieldset disabled><legend>Source</legend>
        <label for="source">Source code</label>
        <nve-code-input id="source" name="source" value="const answer = 42;"></nve-code-input>
      </fieldset></form>
    `);
    const input = fixture.querySelector('nve-code-input')!;
    const fieldset = fixture.querySelector('fieldset')!;
    const form = fixture.querySelector('form')!;
    await input.whenReady();
    await elementIsStable(input);
    expect(new FormData(form).has('source')).toBe(false);
    expect(input.shadowRoot!.querySelector('.cm-content')!.getAttribute('contenteditable')).toBe('false');
    fieldset.disabled = false;
    await elementIsStable(input);
    expect(new FormData(form).get('source')).toBe('const answer = 42;');
    expect(input.shadowRoot!.querySelector('.cm-content')!.getAttribute('contenteditable')).toBe('true');
  });
});

describe('nve-code-input private ownership', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });
  it('keeps a nested Input private and omits resource views from form submission and reset', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'memory:/shared', text: 'resource text' }]);
    fixture = await createFixture(html`<form><nve-code-controller .provider=${provider}>
      <nve-code-input name="field" value="field default"></nve-code-input>
      <div><nve-code-editor name="resource" src="memory:/shared"></nve-code-editor></div>
    </nve-code-controller></form>`);
    const form = fixture.querySelector('form')!,
      input = fixture.querySelector('nve-code-input')!,
      editor = fixture.querySelector('nve-code-editor')!,
      controller = fixture.querySelector('nve-code-controller')!;
    await Promise.all([input.whenReady(), editor.whenReady()]);
    expect('src' in input).toBe(false);
    expect('session' in input).toBe(false);
    expect('provider' in input).toBe(false);
    expect('resourceProvider' in input).toBe(false);
    expect('providerElement' in input).toBe(false);
    expect('value' in editor).toBe(false);
    expect('defaultValue' in editor).toBe(false);
    expect('name' in editor).toBe(false);
    expect('required' in editor).toBe(false);
    expect('form' in editor).toBe(false);
    expect('reset' in editor).toBe(false);
    expect('checkValidity' in editor).toBe(false);
    expect('getDocumentContext' in input).toBe(false);
    input.value = 'private working value';
    input.focus();
    expect(controller.activeEditorElement).toBe(editor);
    expect(new FormData(form).get('field')).toBe('private working value');
    expect(new FormData(form).has('resource')).toBe(false);
    form.reset();
    expect(input.value).toBe('field default');
    expect(editor.session?.snapshot.text).toBe('resource text');
  });
});

describe('nve-code-input keyboard readiness', () => {
  let fixture: HTMLElement | undefined;
  let releaseConfiguration: (() => void) | undefined;
  afterEach(() => {
    releaseConfiguration?.();
    releaseConfiguration = undefined;
    if (fixture) removeFixture(fixture);
    vi.restoreAllMocks();
  });

  async function mount(closeBrackets = true, onCapability?: (source: CodeInput) => void) {
    fixture = await createFixture(html`<form></form>`);
    const form = fixture.querySelector('form')!;
    const source = document.createElement('nve-code-input');
    source.name = 'source';
    source.label = 'Keyboard source';
    source.closeBrackets = closeBrackets;
    source.completion = true;
    if (onCapability) source.addEventListener('capability-change', () => onCapability(source), { once: true });
    form.append(source);
    const readiness = source.whenReady();
    void readiness.catch(() => {});
    return { source, readiness };
  }

  it('has input pairing installed at readiness without warming completion', async () => {
    const { source, readiness } = await mount();
    await readiness;
    expect(source.ready).toBe(true);
    expect(source.completionReady).toBe(false);
    // No native-facet polling or extra readiness wait precedes the first input.
    source.focus();
    await userEvent.keyboard('(');
    expect(source.value).toBe('()');
    expect(source.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(new FormData(fixture!.querySelector('form')!).get('source')).toBe('()');
    expect(source.executeCommand('--undo')).toBe(true);
    expect(source.value).toBe('');
    const value = new FormData(fixture!.querySelector('form')!).get('source');
    expect(value).toBe('');
  });

  it('respects input pairing disabled before connection', async () => {
    const { source, readiness } = await mount(false);
    await readiness;
    expect(source.ready).toBe(true);
    expect(source.completionReady).toBe(false);
    source.focus();
    await userEvent.keyboard('(');
    expect(source.value).toBe('(');
    expect(source.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(new FormData(fixture!.querySelector('form')!).get('source')).toBe('(');
    expect(source.executeCommand('--undo')).toBe(true);
    expect(source.value).toBe('');
  });

  it('uses the latest input pairing setting while readiness settles', async () => {
    const { source, readiness } = await mount();
    source.closeBrackets = false;
    await readiness;
    expect(source.ready).toBe(true);
    expect(source.completionReady).toBe(false);
    source.focus();
    await userEvent.keyboard('(');
    expect(source.value).toBe('(');
    expect(source.executeCommand('--undo')).toBe(true);
    expect(source.value).toBe('');
  });

  it('honors input pairing disabled by its initial capability callback', async () => {
    let readyAtCallback: boolean | undefined;
    const { source, readiness } = await mount(true, current => {
      readyAtCallback = current.ready;
      current.closeBrackets = false;
    });
    await readiness;
    expect(readyAtCallback).toBe(false);
    expect(source.ready).toBe(true);
    expect(source.closeBrackets).toBe(false);
    expect(source.completionReady).toBe(false);
    source.focus();
    await userEvent.keyboard('(');
    expect(source.value).toBe('(');
    expect(source.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(source.executeCommand('--undo')).toBe(true);
    expect(source.value).toBe('');
  });

  it('rejects input readiness when its initial capability callback disconnects it', async () => {
    let readyAtCallback: boolean | undefined;
    const { source, readiness } = await mount(true, current => {
      readyAtCallback = current.ready;
      current.remove();
    });
    await expect(readiness).rejects.toThrow();
    expect(readyAtCallback).toBe(false);
    expect(source.ready).toBe(false);
    expect(source.isConnected).toBe(false);
    expect(source.getSelectionContext()).toBeUndefined();
    expect(source.shadowRoot?.querySelector('.cm-content')).toBeNull();
    expect(source.executeCommand('--undo')).toBe(false);
  });
  it('keeps attachment readiness pending until its owned keyboard configuration completes', async () => {
    let entered = false;
    const configured = EditorEngine.prototype.whenKeyboardConfigured;
    const pending = new Promise<void>(resolve => {
      releaseConfiguration = resolve;
    });
    vi.spyOn(EditorEngine.prototype, 'whenKeyboardConfigured').mockImplementationOnce(async function (
      this: EditorEngine
    ) {
      entered = true;
      await configured.call(this);
      await pending;
    });
    const { source, readiness } = await mount();
    let settled = false;
    void readiness.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      }
    );

    await expect.poll(() => entered).toBe(true);
    expect(source.ready).toBe(false);
    expect(settled).toBe(false);
    releaseConfiguration!();
    await readiness;
    source.focus();
    await userEvent.keyboard('(');
    expect(source.value).toBe('()');
    expect(source.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(source.executeCommand('--undo')).toBe(true);
    expect(source.value).toBe('');
  });

  it('rejects pending keyboard readiness after its attachment disconnects', async () => {
    let entered = false;
    const configured = EditorEngine.prototype.whenKeyboardConfigured;
    const pending = new Promise<void>(resolve => {
      releaseConfiguration = resolve;
    });
    vi.spyOn(EditorEngine.prototype, 'whenKeyboardConfigured').mockImplementationOnce(async function (
      this: EditorEngine
    ) {
      entered = true;
      await configured.call(this);
      await pending;
    });
    const { source, readiness } = await mount();

    await expect.poll(() => entered).toBe(true);
    source.remove();
    releaseConfiguration!();
    await expect(readiness).rejects.toThrow();
    expect(source.ready).toBe(false);
    expect(source.shadowRoot?.querySelector('.cm-content')).toBeNull();
  });

  it('tears down rejected keyboard configuration and keeps the attachment terminal', async () => {
    vi.spyOn(EditorEngine.prototype, 'whenKeyboardConfigured').mockRejectedValueOnce(
      new Error('Keyboard configuration failed')
    );
    const { source, readiness } = await mount();
    const reported = vi.fn();
    source.addEventListener('code-error', reported);

    await expect(readiness).rejects.toThrow('Keyboard configuration failed');
    expect(source.ready).toBe(false);
    expect(source.shadowRoot?.querySelector('.cm-content')).toBeNull();
    expect(reported).toHaveBeenCalledOnce();
    source.lineNumbers = true;
    await elementIsStable(source);
    await expect(source.whenReady()).rejects.toThrow();
    expect(source.ready).toBe(false);
  });
});

describe('nve-code-input pending completion', () => {
  let fixture: HTMLElement | undefined;
  let releaseSuggestions: (() => void) | undefined;
  afterEach(() => {
    releaseSuggestions?.();
    releaseSuggestions = undefined;
    if (fixture) removeFixture(fixture);
  });

  it('keeps typing and Undo usable while suggestions are pending, then accepts a current suggestion', async () => {
    const suggestions = new Promise<void>(resolve => {
      releaseSuggestions = resolve;
    });
    fixture = await createFixture(html`<form></form>`);
    const form = fixture.querySelector('form')!;
    const source = document.createElement('nve-code-input');
    source.label = 'Source code';
    source.closeBrackets = true;
    source.completion = true;
    source.id = 'source';
    source.name = 'source';
    source.value = 'con';
    let calls = 0;
    source.registerLanguageService({
      completion: async params => {
        calls++;
        await suggestions;
        return [
          {
            label: 'console',
            textEdit: { range: { start: { line: 0, character: 0 }, end: params.position }, newText: 'console' }
          }
        ];
      }
    });
    const complete = document.createElement('button');
    complete.type = 'button';
    complete.setAttribute('commandfor', 'source');
    complete.setAttribute('command', '--trigger-completion');
    form.append(source, complete);
    const readiness = source.whenReady();

    await readiness;
    expect(source.ready).toBe(true);
    expect(source.completionReady).toBe(false);
    expect(calls).toBe(0);
    source.setSelections([{ anchor: 3, head: 3 }]);
    expect(source.isCommandAvailable('--trigger-completion')).toBe(true);
    await userEvent.click(complete);
    await expect.poll(() => calls).toBeGreaterThan(0);
    source.focus();
    await userEvent.keyboard('x');
    expect(source.value).toBe('conx');
    const modifier = navigator.platform.includes('Mac') ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`);
    await expect.poll(() => source.value).toBe('con');
    expect(source.shadowRoot?.querySelector('.cm-tooltip-autocomplete')).toBeNull();
    releaseSuggestions!();
    expect(source.executeCommand('--trigger-completion')).toBe(true);
    await expect.poll(() => source.shadowRoot?.querySelector('.cm-completionLabel')?.textContent).toBe('console');
    const suggestion = source.shadowRoot!.querySelector<HTMLElement>('.cm-completionLabel')!;
    await userEvent.click(suggestion);
    await expect.poll(() => source.value).toBe('console');
    expect(calls).toBeGreaterThan(0);
    expect(new FormData(form).get('source')).toBe('console');
  });
});
