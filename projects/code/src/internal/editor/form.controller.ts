// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { CodeTextSession, TextApplyResult } from '../resources/types.js';

interface FormHost extends HTMLElement {
  readonly name: string;
  readonly _internals: ElementInternals;
  checkValidity(): boolean;
  dispatchInputEvent(): void;
  dispatchChangeEvent(): void;
  reportError(error: unknown): void;
  prepareFormEdit(): void;
}

/** Projects one private field document into native form state. It never binds public resources. */
export class InputFormController {
  #session?: CodeTextSession;
  #stop?: () => void;
  #localValue = '';
  #dirty = false;
  #edited = false;
  #focused = false;
  #focusValue = '';

  constructor(
    private readonly host: FormHost,
    private readonly write: (session: CodeTextSession, value: string, addToHistory?: false) => TextApplyResult
  ) {}

  get value(): string {
    return this.#session?.snapshot.text ?? this.#localValue;
  }

  set value(value: string) {
    this.#dirty = true;
    if (this.#session) this.#apply(value);
    else this.#localValue = value;
    this.sync();
  }

  get defaultValue(): string {
    return this.host.getAttribute('value') ?? '';
  }

  set defaultValue(value: string) {
    this.host.setAttribute('value', value);
  }

  attributeValueChanged(value: string | null): void {
    if (!this.#dirty) {
      if (this.#session) this.#apply(value ?? '');
      else this.#localValue = value ?? '';
    }
    this.sync();
  }

  bind(session?: CodeTextSession): void {
    if (session === this.#session) return;
    if (this.#session) this.#localValue = this.#session.snapshot.text;
    this.#stop?.();
    this.#stop = undefined;
    const initial = !this.#session;
    this.#session = session;
    if (session) {
      if (initial && !this.#dirty) this.#localValue = this.defaultValue;
      this.#apply(this.#localValue, initial ? false : undefined);
      this.#stop = session.subscribe(() => this.sync());
    }
    this.sync();
  }

  sync(): void {
    const value = this.value;
    this.host._internals.setFormValue(this.host.name ? value : null, value);
    this.host.checkValidity();
  }

  userEdited(): void {
    this.#dirty = true;
    this.#edited = true;
    this.sync();
    this.host.dispatchInputEvent();
  }

  beginFocus(): void {
    if (this.#focused) return;
    this.#focused = true;
    this.#focusValue = this.value;
  }

  commit(): void {
    this.#focused = false;
    const changed = this.#edited && this.value !== this.#focusValue;
    this.#edited = false;
    if (changed) this.host.dispatchChangeEvent();
  }

  reset(): void {
    this.#edited = false;
    this.#dirty = false;
    if (this.#session) this.#apply(this.defaultValue);
    else this.#localValue = this.defaultValue;
    this.sync();
  }

  restore(state: string | File | FormData | null): void {
    if (typeof state === 'string') this.value = state;
  }

  #apply(value: string, addToHistory?: false): void {
    const session = this.#session;
    if (!session || value === session.snapshot.text) return;
    if (!session.writer) throw new DOMException('The field does not allow writes.', 'NoModificationAllowedError');
    this.host.prepareFormEdit();
    const result = addToHistory === false ? this.write(session, value, false) : this.write(session, value);
    if (result.kind !== 'applied' && result.kind !== 'unchanged')
      throw new DOMException(`The field rejected the edit: ${result.kind}.`, 'InvalidStateError');
  }
}
