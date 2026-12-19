// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';
import type { CodeTextSession } from '../../resources/types.js';
import { TextSession } from '../resources/text-session.js';
import { InputFormController } from './form.controller.js';

class FormHarnessTest extends HTMLElement {
  static formAssociated = true;
  name = 'source';
  _internals = this.attachInternals();
  checkValidity = () => true;
  dispatchInputEvent = vi.fn();
  dispatchChangeEvent = vi.fn();
  reportError = vi.fn();
  prepareFormEdit = vi.fn();
}
customElements.define('code-input-form-controller-test', FormHarnessTest);
function setup() {
  const host = new FormHarnessTest();
  host.setAttribute('value', 'initial');
  const session = new TextSession({ uri: 'private:/field', text: '' });
  const write = vi.fn((document: CodeTextSession, value: string) =>
    document.writer!.apply({
      id: crypto.randomUUID(),
      origin: 'private-field',
      expectedRevision: document.snapshot.revision,
      edits: [{ from: 0, to: document.snapshot.length, insert: value }]
    })
  );
  const controller = new InputFormController(host, write);
  controller.bind(session);
  return { host, session, write, controller };
}

describe('private input form projection', () => {
  it('keeps defaults and restoration consistent before any session is attached', () => {
    const host = new FormHarnessTest();
    const controller = new InputFormController(host, vi.fn());
    controller.attributeValueChanged(null);
    expect(controller.value).toBe('');
    controller.attributeValueChanged('initial');
    expect(controller.value).toBe('initial');
    controller.value = 'dirty';
    controller.attributeValueChanged('later');
    expect(controller.value).toBe('dirty');
    controller.reset();
    expect(controller.value).toBe('');
    controller.beginFocus();
    controller.beginFocus();
    controller.commit();
    expect(host.dispatchChangeEvent).not.toHaveBeenCalled();
  });
  it('retains the accepted field value while detached and then follows its clean default', () => {
    const { session, controller } = setup();
    controller.bind(undefined);
    controller.attributeValueChanged(null);
    expect(controller.value).toBe('');
    controller.bind(session);
    expect(controller.value).toBe('initial');
    controller.reset();
    session.close();
  });
  it('rejects writes to a nonwriting or rejecting session without pretending to accept them', () => {
    const { host, session } = setup();
    const closed = {
      snapshot: session.snapshot,
      writer: undefined,
      subscribe: () => () => {}
    } as CodeTextSession;
    const controller = new InputFormController(host, () => ({ kind: 'rejected', reason: 'closed' }));
    controller.value = 'needs write';
    expect(() => controller.bind(closed)).toThrow('does not allow writes');
    const rejected = new InputFormController(host, () => ({ kind: 'rejected', reason: 'closed' }));
    rejected.value = 'needs write';
    expect(() => rejected.bind(session)).toThrow('rejected');
    session.close();
  });
  it('resets its private document to the attribute default as an ordinary edit', () => {
    const { host, session, controller } = setup();
    controller.value = 'working';
    controller.reset();
    expect(controller.value).toBe('initial');
    expect(session.snapshot.text).toBe('initial');
    expect(host.reportError).not.toHaveBeenCalled();
    expect(host.dispatchInputEvent).not.toHaveBeenCalled();
    session.close();
  });
  it('restores raw strings and supplies the same string to native form state', () => {
    const { host, session, controller } = setup();
    const setFormValue = vi.spyOn(host._internals, 'setFormValue');
    const state = 'restored private value';
    controller.restore(state);
    expect(controller.value).toBe(state);
    expect(session.snapshot.text).toBe(state);
    expect(setFormValue).toHaveBeenLastCalledWith(state, state);
    expect(host.dispatchInputEvent).not.toHaveBeenCalled();
    expect(host.dispatchChangeEvent).not.toHaveBeenCalled();
    setFormValue.mockRestore();
    session.close();
  });
  it('restores an empty string instead of retaining the previous value', () => {
    const { session, controller } = setup();
    controller.restore('');
    expect(controller.value).toBe('');
    expect(session.snapshot.text).toBe('');
    session.close();
  });
  it('restores JSON-looking strings without decoding their contents', () => {
    const { session, controller } = setup();
    const state = '{"mode":"standalone","value":"literal source"}';
    controller.restore(state);
    expect(controller.value).toBe(state);
    expect(session.snapshot.text).toBe(state);
    session.close();
  });
  it('ignores null restoration state', () => {
    const { session, controller } = setup();
    controller.restore(null);
    expect(controller.value).toBe('initial');
    session.close();
  });

  it('ignores FormData restoration state', () => {
    const { session, controller } = setup();
    controller.restore(new FormData());
    expect(controller.value).toBe('initial');
    session.close();
  });

  it('ignores File restoration state', () => {
    const { session, controller } = setup();
    controller.restore(new File(['ignored'], 'source.txt'));
    expect(controller.value).toBe('initial');
    session.close();
  });

  it('does not lose pending change bookkeeping when the same session is attached again', () => {
    const { host, session, controller } = setup();
    controller.beginFocus();
    controller.value = 'working';
    controller.userEdited();
    controller.bind(session);
    controller.commit();
    expect(host.dispatchInputEvent).toHaveBeenCalledOnce();
    expect(host.dispatchChangeEvent).toHaveBeenCalledOnce();
    session.close();
  });
  it('keeps unnamed browser restoration state as the raw private string', () => {
    const { host, session, controller } = setup();
    host.name = '';
    const setFormValue = vi.spyOn(host._internals, 'setFormValue');
    const value = '{"mode":"resource","source":"literal"}';
    controller.value = value;
    expect(setFormValue).toHaveBeenLastCalledWith(null, value);
    controller.restore('');
    expect(setFormValue).toHaveBeenLastCalledWith(null, '');
    setFormValue.mockRestore();
    session.close();
  });
});
