// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { property } from 'lit/decorators/property.js';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { EditingSurface } from '../internal/editor/editing-surface.js';
import { EditorBinding } from '../internal/editor/editor-binding.js';
import { AssociationController } from '../internal/controllers/association.controller.js';
import type { CodeResourceProvider, CodeTextSession, TextSnapshot } from '../resources/types.js';
import type { CodeEditorTarget } from '../internal/editor/types.js';

type Controller = HTMLElement & {
  provider: CodeResourceProvider;
  registerEditor(editor: CodeEditorTarget, current: () => boolean): () => void;
};

function isResourceProvider(value: unknown): value is CodeResourceProvider {
  return (
    typeof value === 'object' &&
    value !== null &&
    'openText' in value &&
    typeof value.openText === 'function' &&
    'resolveUri' in value &&
    typeof value.resolveUri === 'function'
  );
}

function isController(element: HTMLElement): element is Controller {
  return (
    element.isConnected &&
    'provider' in element &&
    isResourceProvider(element.provider) &&
    'registerEditor' in element &&
    typeof element.registerEditor === 'function'
  );
}

/**
 * @element nve-code-editor
 * @description Edits shared resource text with selection and search local to each view. Set `src` to an existing resource in the controller's `provider`.
 * @documentation https://nvidia.github.io/elements/docs/code/code-editor/
 * @entrypoint \@nvidia-elements/code/code-editor
 * @since 0.0.0
 * @stable false
 * @slot - Companions and consumer content.
 * @slot loading - Presentation while acquiring the resource and editing surface.
 * @event resource-change - The bound resource changed.
 * @event input - Accepted user edits in this view.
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
 * @stable false
 */
@scopedRegistry()
export class CodeEditor extends EditingSurface {
  static readonly metadata = { tag: 'nve-code-editor', version: '0.0.0' };
  /** Resource URI within the controller provider. Missing src leaves this view unbound. Create resources and import languages explicitly; a URI never implies fetching or syntax inference. */
  @property({ type: String }) src = '';
  /** Explicit controller ID within the current document or shadow root. Takes precedence over ancestor discovery; an unresolved ID never falls back. */
  @property({ type: String }) commandfor = '';
  /** Explicit controller element reference, including across shadow roots. */
  @property({ attribute: false }) commandForElement: HTMLElement | null = null;
  #controller?: Controller;
  #binding?: EditorBinding;
  #identity?: {
    readonly src: string;
    readonly controller: Controller;
    readonly provider: CodeResourceProvider;
    readonly id: string;
    readonly reference: HTMLElement | null;
  };
  #unregister?: () => void;
  #registeredController?: Controller;
  #association = new AssociationController(this, {
    id: () => this.commandfor,
    element: () => this.commandForElement,
    implicit: true,
    accepts: isController,
    changed: controller => {
      this.#controller?.removeEventListener('controller-change', this.#controllerChanged);
      this.#controller = controller;
      controller?.addEventListener('controller-change', this.#controllerChanged);
      this.requestUpdate();
    }
  });
  #controllerChanged = () => this.requestUpdate();

  protected override get documentCurrent(): boolean {
    return this.#isBindingCurrent();
  }

  /** Current resource session, or undefined while this binding is unavailable. */
  get session(): CodeTextSession | undefined {
    return this.#isBindingCurrent() ? this.#binding?.session : undefined;
  }

  /** Immutable snapshot of the current resource session. */
  get snapshot(): TextSnapshot | undefined {
    return this.session?.snapshot;
  }

  /** Structural authority for this resource binding; independent of the Controller interaction scope. */
  get resourceProvider(): CodeResourceProvider | undefined {
    return this.#isBindingCurrent() ? this.#identity?.provider : undefined;
  }

  /** Whether this binding has its current resource and editing surface. Syntax and services have independent readiness. */
  get ready(): boolean {
    return this.#isBindingCurrent() && !!this.#binding?.ready;
  }

  #isBindingCurrent(): boolean {
    const identity = this.#identity;
    return (
      !!identity &&
      this.isConnected &&
      this.src === identity.src &&
      this.commandfor === identity.id &&
      this.commandForElement === identity.reference &&
      this.#association.target === identity.controller &&
      identity.controller.provider === identity.provider
    );
  }

  override disconnectedCallback(): void {
    this.#binding?.close();
    this.#binding = undefined;
    this.#identity = undefined;
    this.#unregister?.();
    this.#unregister = undefined;
    this.#registeredController = undefined;
    this.detachDocument();
    super.disconnectedCallback();
  }

  protected override willUpdate(): void {
    this.#syncMembership();
    if (!this.#isBindingCurrent()) this.#replaceBinding();
  }

  #syncMembership(): void {
    const membership = this.src ? this.#association.target : undefined;
    if (membership === this.#registeredController) return;
    this.#unregister?.();
    this.#unregister = undefined;
    this.#registeredController = membership;
    if (membership) this.#registerMembership(membership);
  }

  #registerMembership(membership: Controller): void {
    const unregister = membership.registerEditor(this, () => this.#isBindingCurrent());
    if (
      !this.isConnected ||
      this.#registeredController !== membership ||
      this.#association.target !== membership ||
      !this.src
    ) {
      unregister();
    } else {
      this.#unregister = unregister;
    }
  }

  #replaceBinding(): void {
    const controller = this.#association.target;
    if (!this.#binding && (!this.src || !controller)) {
      this.resourceLoadingChanged(false);
      return;
    }
    this.#releaseBinding();
    if (this.src && controller && this.isConnected) this.#openBinding(controller);
    else this.resourceLoadingChanged(false);
  }

  #releaseBinding(): void {
    const previous = this.#binding;
    this.#binding = undefined;
    this.#identity = undefined;
    previous?.close();
    this.detachDocument();
  }

  #openBinding(controller: Controller): void {
    const identity = {
      src: this.src,
      controller,
      provider: controller.provider,
      id: this.commandfor,
      reference: this.commandForElement
    };
    this.#identity = identity;
    const binding: EditorBinding = new EditorBinding({
      provider: identity.provider,
      uri: identity.src,
      current: () => this.#binding === binding && this.#isBindingCurrent(),
      attach: (lease, provider, own) => this.attachDocument(lease, provider, own),
      changed: () => {
        if (this.#binding !== binding) return;
        this.resourceLoadingChanged(binding.loading);
        this.queueEvent(new CustomEvent('resource-change', { bubbles: true, composed: true }));
      },
      failed: error => this.reportError(error)
    });
    this.#binding = binding;
    this.preloadPresentation();
    binding.start();
  }

  override async whenReady(): Promise<void> {
    if (!this.isConnected) throw new DOMException('Editing surface is disconnected.', 'InvalidStateError');
    if (!this.#isBindingCurrent()) this.requestUpdate();
    await this.updateComplete;
    const binding = this.#binding;
    if (!binding) throw new DOMException('A resource and controller are required.', 'InvalidStateError');
    await binding.completion;
    if (binding !== this.#binding || !binding.ready) throw new DOMException('Binding superseded.', 'AbortError');
  }

  /** @internal */
  override engineClosed(): void {
    this.#binding?.close();
    this.detachDocument();
  }
}
