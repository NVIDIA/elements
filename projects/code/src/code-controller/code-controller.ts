// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import { MemoryCodeProvider, type CodeResourceProvider, type CodeDiagnosticSource } from '../resources/index.js';
import type {
  CodeCommandTarget,
  CodeEditorTarget,
  CodeOutlineItem,
  CodeOutlineTarget,
  CodeRevealOptions,
  CodeSearchQuerySpec,
  CodeSearchTarget,
  CodeLanguageService,
  CodeRegistration
} from '../internal/editor/types.js';
import styles from './code-controller.css?inline';

type EditorEndpoint = CodeEditorTarget &
  Partial<CodeCommandTarget & CodeSearchTarget> & {
    registerLanguageService?(service: CodeLanguageService): CodeRegistration<CodeLanguageService>;
  };
interface ServiceAttachment {
  active: boolean;
  value: CodeLanguageService;
  readonly views: Map<HTMLElement, CodeRegistration<CodeLanguageService>>;
}
interface Membership {
  activationOrder: number;
  readonly current: () => boolean;
  release(): void;
}

/**
 * @element nve-code-controller
 * @description Coordinates resource views and routes commands to the active editor. Applications own resource creation, layout, and navigation.
 * @documentation https://nvidia.github.io/elements/docs/code/code-controller/
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/code/code-controller
 * @slot - Resource views, companions, and application content. Adds no layout box.
 * @event controller-change - Resource authority changed; views reacquire their bindings.
 * @event active-editor-change - The contextual editor changed without changing document or view state.
 * @event resource-change - The active document context changed.
 * @event document-change - The active document accepted text edits. Controller-origin notifications work for nested and external views; original view events preserve their normal bubbling behavior.
 * @event search-change - The active view's native search state changed.
 * @event find-request - The active view requests application-owned Find controls. Original source requests preserve their normal propagation.
 * @event outline-change - The active view's document-symbol analysis changed.
 * @event capability-change - An active-view capability changed availability.
 * @event diagnostics-change - The project diagnostic source changed.
 * @event command-availability-change - Query supported command availability again.
 * @command --undo - Undoes the active resource document's previous supported edit.
 * @command --redo - Redoes the active resource document's next supported edit.
 * @command --select-all - Selects all working source in the active view.
 * @command --trigger-completion - Opens enabled completion in the active view.
 * @command --find - Requests Find for the active view; never searches the whole project.
 * @command --find-next - Reveals the active view's next query match.
 * @command --find-previous - Reveals the active view's previous query match.
 * @command --replace-next - Replaces the active view's next query match.
 * @command --replace-all - Replaces matches in the active document only.
 * @command --select-matches - Selects query matches in the active view.
 * @command --close-search - Closes search highlighting in the active view.
 * @command --show-diagnostic - Opens the diagnostic explanation at the active view's selection.
 * @command --next-diagnostic - Reveals the active document's next diagnostic.
 * @command --previous-diagnostic - Reveals the active document's previous diagnostic.
 * @command --indent - Indents selected source lines in the active view.
 * @command --outdent - Removes one indentation level from the active view's selected lines.
 * @stable false
 */
export class CodeController extends LitElement implements CodeCommandTarget, CodeSearchTarget, CodeOutlineTarget {
  static readonly metadata = { tag: 'nve-code-controller', version: '0.0.0' };
  static styles = useStyles([styles]);

  /** Application-owned resource authority. Disconnecting never disposes it. */
  @property({ attribute: false }) provider: CodeResourceProvider = new MemoryCodeProvider();
  #members = new Map<HTMLElement, Membership>();
  #active: HTMLElement | null = null;
  #activationSequence = 0;
  #transition = 0;
  #services = new Map<object, ServiceAttachment>();

  /** Persistent editing context. Explicit activation need not move keyboard focus. */
  @property({ attribute: false })
  get activeEditorElement(): HTMLElement | null {
    return this.#active;
  }

  set activeEditorElement(editor: HTMLElement | null) {
    if (editor === null) this.#setActiveEditor(null);
    else this.activateEditor(editor);
  }

  /** Project resource diagnostics remain available without an active editor. */
  get diagnosticSource(): CodeDiagnosticSource | undefined {
    return this.provider.diagnostics;
  }

  get #target(): EditorEndpoint | undefined {
    const editor = this.activeEditorElement;
    return editor && this.#members.get(editor)?.current() ? (editor as EditorEndpoint) : undefined;
  }

  /** Whether the active editor has enabled native search. No active editor means unavailable. */
  get searchReady(): boolean {
    return this.#target?.searchReady ?? false;
  }

  /** The active editor's existing query. Activation never copies or resets query state. */
  get searchQuery() {
    return this.#target?.searchQuery;
  }

  /** Whether the active editor has document-symbol analysis. */
  get hasDocumentSymbols(): boolean {
    return this.#target?.hasDocumentSymbols ?? false;
  }

  /** Reads the active view's search state; activation never installs another view's query. */
  setSearchQuery(query: Partial<CodeSearchQuerySpec>): boolean {
    return this.#target?.setSearchQuery?.(query) ?? false;
  }

  /** Reports current applicability at the resolved active editor. Resource aggregation does not imply workspace commands. */
  isCommandAvailable(command: string): boolean {
    return this.#target?.isCommandAvailable?.(command) ?? false;
  }

  /** Invokes an available command on the current active editor after checking eligibility again. */
  executeCommand(command: string): boolean {
    const target = this.#target;
    return !!target?.isCommandAvailable?.(command) && target === this.#target && !!target.executeCommand?.(command);
  }

  /** Requests active-document symbols without making the Controller their analysis authority. */
  getOutline(signal: AbortSignal): Promise<readonly CodeOutlineItem[]> {
    const target = this.#target;
    return target?.getOutline(signal) ?? Promise.resolve([]);
  }

  /** Reveals a working-source range in the current active editor. */
  reveal(from: number, to: number = from, options?: CodeRevealOptions): void {
    this.#target?.reveal(from, to, options);
  }

  /** Shares one application-owned analyzer configuration across this controller's resource views. */
  registerLanguageService(value: CodeLanguageService): CodeRegistration<CodeLanguageService> {
    const key = {},
      entry: ServiceAttachment = { active: true, value, views: new Map() };
    this.#services.set(key, entry);
    try {
      for (const editor of this.#members.keys()) this.#attachService(editor as EditorEndpoint, entry);
    } catch (error) {
      this.#services.delete(key);
      entry.active = false;
      const registrations = [...entry.views.values()];
      entry.views.clear();
      for (const registration of registrations) registration.dispose();
      throw error;
    }
    return {
      update: next => {
        if (this.#services.get(key) !== entry) return;
        entry.value = next;
        for (const registration of entry.views.values()) registration.update(next);
      },
      dispose: () => {
        if (!this.#services.delete(key)) return;
        entry.active = false;
        const registrations = [...entry.views.values()];
        entry.views.clear();
        for (const registration of registrations) registration.dispose();
      }
    };
  }

  #attachService(editor: EditorEndpoint, entry: ServiceAttachment): void {
    if (!entry.active) return;
    const membership = this.#members.get(editor);
    const registration = editor.registerLanguageService?.(entry.value);
    if (!registration) return;
    if (entry.active && membership && this.#members.get(editor) === membership) entry.views.set(editor, registration);
    else registration.dispose();
  }

  /** @internal Registers an associated resource view; private form Inputs never register. */
  registerEditor(editor: CodeEditorTarget, current: () => boolean = () => editor.isConnected): () => void {
    if (!this.isConnected || !editor.isConnected) return () => {};
    this.#members.get(editor)?.release();
    // Cleanup can install a newer membership or disconnect either element.
    if (!this.isConnected || !editor.isConnected || this.#members.has(editor)) return () => {};
    return this.#createMembership(editor, current).release;
  }

  #createMembership(editor: CodeEditorTarget, current: () => boolean): Membership {
    const listeners = new AbortController();
    const membership: Membership = {
      activationOrder: 0,
      current,
      release: () => {
        if (this.#members.get(editor) !== membership) return;
        this.#members.delete(editor);
        listeners.abort();
        const registrations = [...this.#services.values()].flatMap(entry => {
          const registration = entry.views.get(editor);
          entry.views.delete(editor);
          return registration ? [registration] : [];
        });
        for (const registration of registrations) registration.dispose();
        if (this.#active === editor) this.#setActiveEditor(this.#findFallbackEditor());
      }
    };
    this.#members.set(editor, membership);
    try {
      for (const entry of this.#services.values()) this.#attachService(editor, entry);
      if (!this.#active && this.#members.get(editor) === membership) this.#setActiveEditor(this.#findFallbackEditor());
    } catch (error) {
      membership.release();
      throw error;
    }
    if (this.#members.get(editor) === membership) this.#observeEditor(editor, listeners.signal);
    return membership;
  }

  #observeEditor(editor: HTMLElement, signal: AbortSignal): void {
    editor.addEventListener(
      'focusin',
      event => {
        const endpoint = event
          .composedPath()
          .find(node => node instanceof HTMLElement && 'getSelectionContext' in node);
        if (endpoint === editor && this.#members.get(editor)?.current()) this.activateEditor(editor);
      },
      { signal }
    );
    editor.addEventListener(
      'find-request',
      event => this.#forwardViewEvent(editor, event, new CustomEvent('find-request')),
      { signal }
    );
    this.#observeDocumentContext(editor, signal);
    this.#observeViewCapabilities(editor, signal);
  }

  #observeDocumentContext(editor: HTMLElement, signal: AbortSignal): void {
    editor.addEventListener(
      'document-change',
      event =>
        this.#forwardViewEvent(
          editor,
          event,
          new CustomEvent('document-change', { detail: event instanceof CustomEvent ? event.detail : undefined })
        ),
      { signal }
    );
    editor.addEventListener(
      'resource-change',
      event =>
        this.#forwardViewEvent(
          editor,
          event,
          new CustomEvent('resource-change', { detail: event instanceof CustomEvent ? event.detail : undefined })
        ),
      { signal }
    );
    editor.addEventListener(
      'outline-change',
      event =>
        this.#forwardViewEvent(
          editor,
          event,
          new CustomEvent('outline-change', { detail: event instanceof CustomEvent ? event.detail : undefined })
        ),
      { signal }
    );
  }

  #observeViewCapabilities(editor: HTMLElement, signal: AbortSignal): void {
    editor.addEventListener(
      'search-change',
      event =>
        this.#forwardViewEvent(
          editor,
          event,
          new CustomEvent('search-change', { detail: event instanceof CustomEvent ? event.detail : undefined })
        ),
      { signal }
    );
    editor.addEventListener(
      'capability-change',
      event =>
        this.#forwardViewEvent(
          editor,
          event,
          new CustomEvent('capability-change', { detail: event instanceof CustomEvent ? event.detail : undefined })
        ),
      { signal }
    );
    editor.addEventListener(
      'command-availability-change',
      event =>
        this.#forwardViewEvent(
          editor,
          event,
          new CustomEvent('command-availability-change', {
            detail: event instanceof CustomEvent ? event.detail : undefined
          })
        ),
      { signal }
    );
  }

  #forwardViewEvent(editor: HTMLElement, source: Event, notification: Event): void {
    const membership = this.#members.get(editor);
    if (
      !membership ||
      source.composedPath()[0] !== editor ||
      !this.#isActiveMembership(editor, membership) ||
      !membership.current()
    )
      return;
    if (this.#isActiveMembership(editor, membership)) this.dispatchEvent(notification);
  }

  #isActiveMembership(editor: HTMLElement, membership: Membership): boolean {
    return (
      this.isConnected && editor.isConnected && this.#active === editor && this.#members.get(editor) === membership
    );
  }

  /** Activates an associated view without focus, resource routing, or query changes. */
  activateEditor(editor: HTMLElement): void {
    const membership = this.#members.get(editor);
    if (!membership || !editor.isConnected) return;
    membership.activationOrder = ++this.#activationSequence;
    this.#setActiveEditor(editor);
  }

  #findFallbackEditor(): HTMLElement | null {
    let selected: HTMLElement | null = null;
    let lastActivation = -1;
    for (const [editor, membership] of this.#members) {
      if (editor.isConnected && membership.activationOrder > lastActivation) {
        selected = editor;
        lastActivation = membership.activationOrder;
      }
    }
    return selected;
  }

  #setActiveEditor(editor: HTMLElement | null): void {
    if (this.#active === editor) return;
    const previous = this.#active;
    const transition = ++this.#transition;
    this.#active = editor;
    this.requestUpdate('activeEditorElement', previous);
    if (!this.isConnected) return;
    const membership = editor ? this.#members.get(editor) : undefined;
    const provider = this.provider;
    const current = () =>
      this.isConnected &&
      this.#transition === transition &&
      this.provider === provider &&
      (!editor || this.#members.get(editor) === membership);
    this.dispatchEvent(new CustomEvent('active-editor-change'));
    const notifications = [
      new CustomEvent('resource-change'),
      new CustomEvent('outline-change'),
      new CustomEvent('search-change'),
      new CustomEvent('capability-change'),
      new CustomEvent('command-availability-change')
    ];
    for (const notification of notifications) {
      if (!current()) break;
      this.dispatchEvent(notification);
    }
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('command', this.#command);
  }

  disconnectedCallback(): void {
    for (const member of [...this.#members.values()]) member.release();
    this.removeEventListener('command', this.#command);
    super.disconnectedCallback();
  }

  #command = (event: Event): void => {
    if (!(event instanceof CommandEvent) || event.target !== this || event.defaultPrevented) return;
    if (this.isCommandAvailable(event.command)) {
      event.preventDefault();
      this.executeCommand(event.command);
    }
  };

  protected updated(changed: PropertyValues<this>): void {
    if (changed.has('provider')) {
      this.dispatchEvent(new CustomEvent('controller-change'));
      this.dispatchEvent(new CustomEvent('diagnostics-change'));
      this.dispatchEvent(new CustomEvent('command-availability-change'));
    }
  }

  render() {
    return html`<div internal-host><slot></slot></div>`;
  }
}
