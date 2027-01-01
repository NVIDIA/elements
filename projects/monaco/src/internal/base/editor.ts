// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';

import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type * as monaco from '@nvidia-elements/monaco';
import type { Monaco } from '@nvidia-elements/monaco';

import { loadEditorStyles, loadMonaco } from '../../monaco.js';
import { updateThemeForColorScheme } from '../../themes/index.js';
import styles from './editor.css?inline';

/**
 * Base class for Monaco editor wrapper custom elements.
 * @cssprop --background
 * @cssprop --min-height
 * @event canceled - Dispatched when the editor cancels initialization.
 * @event ready - Dispatched when the editor finishes initialization and becomes ready.
 */
export abstract class BaseMonacoEditor<T extends monaco.editor.IEditor> extends LitElement {
  /** @private */
  declare _internals: ElementInternals;

  static styles = useStyles([styles]);

  /**
   * Provides access to the Monaco Editor instance.
   */
  @property({ type: Object })
  get editor(): T | undefined {
    return this.#editor;
  }

  /**
   * Provides access to the Monaco Editor API.
   */
  @property({ type: Object })
  get monaco(): Monaco | undefined {
    return this.#monaco;
  }

  #editor?: T;
  #monaco?: Monaco;
  #loadedEditorStyles = false;

  get #colorSchemeProbe(): HTMLElement | null {
    return this.shadowRoot!.querySelector('#color-scheme-probe');
  }

  get #editorContainer(): HTMLElement | null {
    return this.shadowRoot!.querySelector('#editor');
  }

  protected abstract _createEditor(container: HTMLElement, monaco: Monaco): T;

  connectedCallback() {
    super.connectedCallback();
    attachInternals(this);

    void this.updateComplete.then(() => {
      this.#initialize(); // eslint-disable-line @typescript-eslint/no-floating-promises

      this.#colorSchemeProbe?.addEventListener('transitionrun', this.#updateThemeForColorScheme);

      this.#editorContainer?.addEventListener('input', this.#stopPropagation);
      this.#editorContainer?.addEventListener('change', this.#stopPropagation);
    });
  }

  disconnectedCallback() {
    this.#colorSchemeProbe?.removeEventListener('transitionrun', this.#updateThemeForColorScheme);

    this.#editorContainer?.removeEventListener('input', this.#stopPropagation);
    this.#editorContainer?.removeEventListener('change', this.#stopPropagation);

    this.#editor?.dispose();
    this.#editor = undefined;
  }

  abstract render(): TemplateResult;

  async #loadEditorStyles() {
    if (this.#loadedEditorStyles) {
      return;
    }
    const editorStyles = await loadEditorStyles();
    this.shadowRoot!.adoptedStyleSheets = [editorStyles, ...this.shadowRoot!.adoptedStyleSheets];
    this.#loadedEditorStyles = true;
  }

  async #initialize() {
    await this.#loadEditorStyles();

    const monaco = await loadMonaco();

    if (!this.isConnected) {
      this.dispatchEvent(new CustomEvent('canceled', { bubbles: true })); // eslint-disable-line local/require-composed-events -- internal base class event, must not cross shadow DOM
      return;
    }

    this.#monaco = monaco;

    const container = this.#editorContainer as HTMLElement;
    this.#editor = this._createEditor(container, monaco);

    this.#updateThemeForColorScheme();

    this._internals.states.add('ready');
    this.dispatchEvent(new CustomEvent('ready', { bubbles: true })); // eslint-disable-line local/require-composed-events -- internal base class event, must not cross shadow DOM
  }

  #updateThemeForColorScheme = () => {
    if (!this.#monaco) {
      return;
    }

    updateThemeForColorScheme(this.#monaco, this);
  };

  #stopPropagation = (e: Event) => {
    e.stopPropagation();
  };
}
