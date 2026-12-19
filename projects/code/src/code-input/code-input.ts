// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { FormControlMixin } from '@nvidia-elements/forms/mixins';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { EditingSurface } from '../internal/editor/editing-surface.js';
import { InputFormController } from '../internal/editor/form.controller.js';
import { EditorBinding } from '../internal/editor/editor-binding.js';
import { MemoryCodeProvider } from '../resources/memory-provider.js';
import { replacementEdits } from '../internal/resources/text-replacement.js';
import { InputDiagnostics } from '../internal/editor/input-diagnostics.js';
import type { CodeLanguageService, CodeRegistration } from '../internal/editor/types.js';
import styles from './code-input.css?inline';

const forms = new WeakMap<HTMLElement, InputFormController>();

/**
 * @element nve-code-input
 * @description Edits code as a private form value. Use the `value` attribute for its initial text and reset default.
 * @documentation https://nvidia.github.io/elements/docs/code/code-input/
 * @entrypoint \@nvidia-elements/code/code-input
 * @since 0.0.0
 * @stable false
 * @slot - Companions and consumer content.
 * @slot loading - Presentation while the private editing surface initializes.
 * @cssprop --background - Field background color.
 * @cssprop --color - Source text color.
 * @cssprop --border-radius - Field corner radius.
 * @cssprop --padding - Space around source text.
 * @attribute value - Initial value and form-reset default.
 * @attribute {string} form - ID of an external form owner. Uses native form association.
 * @event input - Accepted user edits.
 * @event change - User edits committed when focus leaves the field.
 * @event command-availability-change - Query command availability again.
 * @command --undo - Undoes the current document's previous supported edit.
 * @command --redo - Redoes the current document's next supported edit.
 * @command --select-all - Selects all working source in this view.
 * @command --trigger-completion - Opens enabled completion at this view's selection.
 * @command --find - Requests Find controls and opens native search for this view.
 * @command --find-next - Reveals the next match of this view's query.
 * @command --find-previous - Reveals the previous match of this view's query.
 * @command --replace-next - Replaces the next match through the document authority.
 * @command --replace-all - Replaces this document's matches through its authority.
 * @command --select-matches - Selects this view's query matches.
 * @command --close-search - Closes native search highlighting in this view.
 * @command --show-diagnostic - Opens the diagnostic explanation at this view's selection.
 * @command --next-diagnostic - Reveals the next diagnostic in this document.
 * @command --previous-diagnostic - Reveals the previous diagnostic in this document.
 * @command --indent - Indents selected source lines using this view's preferences. Tab preserves normal focus navigation.
 * @command --outdent - Removes one indentation level from selected source lines.
 */
@scopedRegistry()
export class CodeInput extends FormControlMixin<typeof EditingSurface, string>(EditingSurface) {
  static readonly metadata = { tag: 'nve-code-input', version: '0.0.0', valueSchema: { type: 'string' as const } };
  static override styles = useStyles([...EditingSurface.styles, styles]);

  #form = this.#createForm();
  #uri = `private:/${crypto.randomUUID()}`;
  #privateProvider = new MemoryCodeProvider([{ uri: this.#uri, text: '' }]);
  #binding?: EditorBinding;
  #diagnostics = new InputDiagnostics(this.#privateProvider.diagnostics, error => this.reportError(error));
  #fieldsetDisabled = false;
  #resetting = false;

  #createForm(): InputFormController {
    const form = new InputFormController(this, (session, value, addToHistory) =>
      session.writer!.apply({
        id: crypto.randomUUID(),
        origin: 'form-value',
        addToHistory,
        expectedRevision: session.snapshot.revision,
        edits: replacementEdits(session.snapshot.text, value)
      })
    );
    forms.set(this, form);
    return form;
  }

  /** Current private field text projected through Forms for submission and validation. Programmatic writes do not emit input or change. Browser restoration preserves the raw string. */
  override get value(): string {
    return forms.get(this)?.value ?? '';
  }

  override set value(value: unknown) {
    // Only the default assignment resets field bookkeeping; reentrant writes remain ordinary assignments.
    if (this.#resetting) {
      this.#resetting = false;
      this.#form.reset();
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-base-to-string -- Text controls intentionally use platform string coercion for assigned values.
    this.#form.value = value === null || value === undefined ? '' : String(value);
  }

  /** Private field reset default, supplied by the value attribute.  */
  override get defaultValue(): string {
    return forms.get(this)?.defaultValue ?? this.getAttribute('value') ?? '';
  }

  override set defaultValue(value: unknown) {
    this.#form.defaultValue = String(value);
  }

  /** @internal */
  override get interactionDisabled(): boolean {
    return this.disabled || this.#fieldsetDisabled;
  }

  /** Whether the private document and editing surface are ready. Syntax and services load independently. */
  get ready(): boolean {
    return !!this.#binding?.ready;
  }

  /** @internal A field-local service receives no resource authority. */
  override get editingAnalysisProvider(): undefined {
    return undefined;
  }

  /** @internal */
  override _handleAttributeChange(name: string, value: string | null): void {
    if (name === 'value') forms.get(this)?.attributeValueChanged(value);
    else super._handleAttributeChange(name, value);
  }

  /** @internal */
  override _updateFormState(): void {
    const form = forms.get(this);
    if (form) form.sync();
    else super._updateFormState();
  }

  override updateValue(value: string): void {
    this.value = value;
  }

  override reset(): void {
    this.#resetting = true;
    try {
      super.reset();
    } finally {
      this.#resetting = false;
    }
  }

  /** @internal */
  override formResetCallback(): void {
    try {
      this.reset();
    } catch (error) {
      this.reportError(error);
    }
  }

  /** @internal */
  override formStateRestoreCallback(state: string, _reason: string): void {
    this.#form.restore(state);
  }

  /** @internal */
  override formDisabledCallback(disabled: boolean): void {
    const previous = this.interactionDisabled;
    this.#fieldsetDisabled = disabled;
    this.requestUpdate('interactionDisabled', previous);
  }

  /** @internal */
  override userEdited(): void {
    this.#form.userEdited();
  }

  #focusIn = () => this.#form.beginFocus();
  #focusOut = () => {
    if (!this.presentationChanging && !this.matches(':focus-within')) this.#form.commit();
  };

  override connectedCallback(): void {
    super.connectedCallback();
    this.#diagnostics.connect();
    this.addEventListener('focusin', this.#focusIn);
    this.addEventListener('focusout', this.#focusOut);
  }

  override disconnectedCallback(): void {
    this.#diagnostics.disconnect();
    this.removeEventListener('focusin', this.#focusIn);
    this.removeEventListener('focusout', this.#focusOut);
    this.#binding?.close();
    this.#binding = undefined;
    this.#form.bind(undefined);
    this.detachDocument();
    super.disconnectedCallback();
  }

  protected override willUpdate(): void {
    if (this.#binding || !this.isConnected) return;
    const binding: EditorBinding = new EditorBinding({
      provider: this.#privateProvider,
      uri: this.#uri,
      current: () => this.#binding === binding && this.isConnected,
      attach: (lease, provider, own) => {
        this.#form.bind(lease.session);
        this.#diagnostics.attach(lease.session, provider);
        return this.attachDocument(lease, provider, own);
      },
      changed: () => {
        if (this.#binding === binding) {
          this.resourceLoadingChanged(binding.loading);
          this.queueEvent(new CustomEvent('resource-change', { bubbles: true, composed: true }));
        }
      },
      failed: error => this.reportError(error)
    });
    this.#binding = binding;
    this.preloadPresentation();
    binding.start();
  }

  /** Registers field-local completion, symbols, and optional full document diagnostics. */
  override registerLanguageService(service: CodeLanguageService): CodeRegistration<CodeLanguageService> {
    const registration = super.registerLanguageService(service);
    const analysis = this.#diagnostics.register(service);
    return {
      update: value => {
        registration.update(value);
        analysis.update(value);
      },
      dispose: () => {
        registration.dispose();
        analysis.dispose();
      }
    };
  }

  override async whenReady(): Promise<void> {
    if (!this.isConnected) throw new DOMException('Editing surface is disconnected.', 'InvalidStateError');
    await this.updateComplete;
    const binding = this.#binding;
    if (!binding) throw new DOMException('Input is disconnected.', 'InvalidStateError');
    await binding.completion;
    if (binding !== this.#binding || !binding.ready) throw new DOMException('Binding superseded.', 'AbortError');
  }

  /** @internal */
  override engineClosed(): void {
    this.#binding?.close();
    this.detachDocument();
  }
}
