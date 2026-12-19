// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import { ProgressBar } from '@nvidia-elements/core/progress-bar';
import type {
  CodeResourceProvider,
  CodeTextSession,
  CodeDiagnosticSource,
  TextEditRequest,
  TextApplyResult,
  TextLease
} from '../resources/types.js';
import { EditorLanguageServices } from './language-services.js';
import { requestLanguageServiceOutline } from './language-service.utils.js';
import type * as EditorEngineModule from './editor-engine.js';
import type {
  CodeLanguageService,
  CodeEditorTarget,
  CodeOutlineItem,
  CodeSelection,
  CodeRevealOptions,
  CodeSelectionContext,
  CodeRegistration,
  CodeSearchQuerySpec,
  CodeCommandTarget,
  CodeSearchTarget,
  CodeOutlineTarget
} from './types.js';
import styles from './editing-surface.css?inline';
import palette from '../highlight/highlights.css?inline';

interface SurfaceAttachment {
  readonly lease: TextLease;
  readonly provider: CodeResourceProvider;
  readonly cleanup: () => void;
  diagnosticSource?: CodeDiagnosticSource;
}

const searchCommands = new Set([
  '--find',
  '--find-next',
  '--find-previous',
  '--replace-next',
  '--replace-all',
  '--select-matches',
  '--close-search'
]);
const diagnosticCommands = new Set(['--show-diagnostic', '--next-diagnostic', '--previous-diagnostic']);
const indentationCommands = new Set(['--indent', '--outdent']);
/**
 * Coordinates native rendering, commands, and feature loading for resource and form hosts.
 * @csspart progress-bar - Default loading indicator in the loading slot.
 * @cssprop --height - Host height; auto grows with content. The source fills a height allocated by CSS or layout.
 * @cssprop --min-height - Smallest host height. Set to 0 when a bounded parent must allow a smaller surface.
 * @cssprop --font-family - Source and gutter font family.
 * @cssprop --font-size - Source and gutter font size. Inherits surrounding text size when unset; changes update native measurements.
 * @cssprop --background - Fill behind source text.
 * @cssprop --color - Editing surface foreground.
 * @event input - An accepted user edit originated in this view. Mirrored and programmatic edits do not emit input.
 * @event resource-change - The document attachment changed.
 * @event document-change - The attached document accepted text edits.
 * @event selection-change - This view's selection changed.
 * @event view-change - Source geometry or viewport changed.
 * @event capability-change - An optional view capability changed availability.
 * @event command-availability-change - Command applicability may have changed. Query isCommandAvailable again.
 * @event search-change - This view's native search query or highlighting state changed.
 * @event outline-change - Registered document-symbol analysis changed.
 * @event find-request - A Find command requests application-owned search controls for this view.
 * @event code-error - Document loading or an editing capability failed. Detail contains the error.
 * @event diagnostic-documentation-activate - Cancelable documentation navigation for an unmodified primary diagnostic link activation. Detail contains href, batch, and diagnostic. Prevent default to present documentation within the application.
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
export class EditingSurface extends LitElement implements CodeCommandTarget, CodeSearchTarget, CodeOutlineTarget {
  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };
  static styles = useStyles([styles, palette.replace(/code::highlight\(([^)]+)\)/gu, '.$1')]);
  static elementDefinitions = { [ProgressBar.metadata.tag]: ProgressBar };
  /** @internal */
  _internals = this.attachInternals();
  /** Prevents edits while preserving selectable source and keyboard focus. */
  @property({ type: Boolean, attribute: 'readonly' }) readOnly = false;
  /** Disables interaction. Input also observes disabled `<fieldset>` elements. */
  @property({ type: Boolean }) disabled = false;
  /** @internal */
  get interactionDisabled(): boolean {
    return this.disabled;
  }

  /** @internal */
  get composedLabel(): string {
    const root = this.getRootNode();
    if (!(root instanceof Document || root instanceof ShadowRoot)) return '';
    return [...root.querySelectorAll('label')]
      .filter(label => !!this.id && label.htmlFor === this.id)
      .map(label => label.textContent ?? '')
      .join(' ')
      .trim();
  }

  /** Registered language identifier. Loads library-owned syntax and editing support independently; never starts language services. */
  @property({ type: String }) language = 'text';
  /** Accessible name for the editing surface. */
  @property({ type: String }) label = '';
  /** Displays line numbers in this view. */
  @property({ type: Boolean, attribute: 'line-numbers' }) lineNumbers = false;
  /** Wraps long lines in this view. */
  @property({ type: Boolean, attribute: 'line-wrap' }) lineWrap = false;
  /** Indentation for Enter and explicit indentation commands. Preserves existing whitespace. */
  @property({ type: String, attribute: 'indent-style' }) indentStyle: 'spaces' | 'tabs' = 'spaces';
  /** Spaces per indentation level, from 1 to 16. Invalid values use 2. */
  @property({ type: Number, attribute: 'indent-size' }) indentSize = 2;
  /** Display width of existing tab characters, from 1 to 16. Invalid values use 2. */
  @property({ type: Number, attribute: 'tab-size' }) tabSize = 2;
  /** Highlights matching brackets around the cursor. Set the property to false to disable. */
  @property({ type: Boolean, attribute: 'bracket-matching' }) bracketMatching = true;
  /** Inserts and skips paired brackets and quotes. Enabled pairing installs before attachment readiness. Set the property to false to disable. */
  @property({ type: Boolean, attribute: 'close-brackets' }) closeBrackets = true;
  /** Enables completion UI. Its adapter loads on source focus or an explicit completion command. Registration alone does not start it. */
  @property({ type: Boolean }) completion = false;
  /** Enables native find and replace with a view-local query and lazy-loads its module. */
  @property({ type: Boolean }) search = false;
  /** Displays document diagnostics and explanations. Existing marks map through edits while fresh validation is pending. */
  @property({ type: Boolean }) diagnostics = false;
  #services = new EditorLanguageServices(() => this.#servicesChanged());
  #loading = false;
  #presentation = '';
  #labelObserver?: MutationObserver;
  #attachment?: SurfaceAttachment;
  #engine?: EditorEngineModule.EditorEngine;
  #engineModulePromise?: Promise<typeof EditorEngineModule>;
  #engineModule?: typeof EditorEngineModule;
  #events = new Map<string, Event>();

  /** @internal Live eligibility checked by private presentation before local edits. */
  get editingCurrent(): boolean {
    return this.isConnected && this.documentCurrent;
  }

  /** @internal Resource analysis authority; private fields override this with undefined. */
  get editingAnalysisProvider(): CodeResourceProvider | undefined {
    return this.attachedProvider;
  }

  protected get documentCurrent(): boolean {
    return true;
  }

  protected get attachedSession(): CodeTextSession | undefined {
    return this.documentCurrent ? this.#attachment?.lease.session : undefined;
  }

  protected get attachedProvider(): CodeResourceProvider | undefined {
    return this.documentCurrent ? this.#attachment?.provider : undefined;
  }

  protected get presentationChanging(): boolean {
    return this.#engine?.reconfiguringView ?? false;
  }

  /** @internal */
  userEdited(): void {
    this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  }

  /** @internal */
  prepareFormEdit(): void {
    this.#engine?.prepareHistory();
  }

  /** Current-document diagnostic reports for companion observation. */
  get diagnosticSource() {
    return this.documentCurrent ? this.#attachment?.diagnosticSource : undefined;
  }

  /** Whether document attachment and the editing surface are initializing. Optional features load independently. */
  get loading(): boolean {
    return this.#loading;
  }

  /** @internal */
  resourceLoadingChanged(loading: boolean): void {
    if (this.#loading === loading) return;
    this.#loading = loading;
    if (loading) this._internals.states.add('loading');
    else this._internals.states.delete('loading');
    this._internals.ariaBusy = String(loading);
    this.requestUpdate();
  }

  /** Whether this view has configured its enabled completion presentation. */
  get completionReady(): boolean {
    return this.documentCurrent && (this.#engine?.completionReady ?? false);
  }

  /** Whether enabled native search is available in the current view. */
  get searchReady(): boolean {
    return this.documentCurrent && (this.#engine?.searchReady ?? false);
  }

  /** Current view-local query, or undefined while search is unavailable. Reading it never opens search. */
  get searchQuery() {
    return this.documentCurrent ? this.#engine?.searchQuery : undefined;
  }

  /** Patches this view's native search query. Returns false until search is ready. */
  setSearchQuery(query: Partial<CodeSearchQuerySpec>): boolean {
    return this.documentCurrent && (this.#engine?.setSearchQuery(query) ?? false);
  }

  /** Focuses the current editing surface, or the host while no resource is open. */
  focus(options?: FocusOptions): void {
    if (this.interactionDisabled) return;
    const content = this.documentCurrent ? this.#engine?.view.contentDOM : undefined;
    if (content) content.focus(options);
    else super.focus(options);
  }

  /** Whether enabled diagnostic presentation has finished loading for this view. */
  get diagnosticsReady(): boolean {
    return this.documentCurrent && (this.#engine?.diagnosticsReady ?? false);
  }

  /** @internal */
  engineClosed(): void {
    this.detachDocument();
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.tabIndex = this.interactionDisabled ? -1 : 0;
    this.requestUpdate();
    this.addEventListener('command', this.#command);
    this.addEventListener('focusin', this.#focusEditingSurface);
    let label = this.composedLabel;
    this.#labelObserver = new MutationObserver(() => {
      const current = this.composedLabel;
      if (current !== label) {
        label = current;
        this.requestUpdate();
      }
    });
    this.#labelObserver.observe(this.getRootNode(), {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['for', 'id']
    });
  }

  disconnectedCallback(): void {
    this.removeEventListener('command', this.#command);
    this.removeEventListener('focusin', this.#focusEditingSurface);
    this.#labelObserver?.disconnect();
    super.disconnectedCallback();
    this.#engineModule?.clearViewStates(this);
  }

  #loadEngine() {
    return (this.#engineModulePromise ??= import('./editor-engine.js').then(module => {
      this.#engineModule = module;
      return module;
    }));
  }

  /** Starts private implementation loading only when a document binding is actually requested. */
  protected preloadPresentation(): void {
    if (this.#engineModulePromise) return;
    // Load the editing engine concurrently with asynchronous resource acquisition.
    void this.#loadEngine().catch(() => {});
  }

  protected updated(changed: PropertyValues<this>): void {
    const configuration = new Map(changed);
    const presentation = JSON.stringify([this.label, this.composedLabel, this.readOnly, this.interactionDisabled]);
    if (presentation !== this.#presentation) {
      this.#presentation = presentation;
      for (const key of ['label', 'readOnly', 'interactionDisabled'] as const) configuration.set(key, undefined);
    }
    this.tabIndex = this.interactionDisabled ? -1 : 0;
    if (this.interactionDisabled) this._internals.states.add('disabled');
    else this._internals.states.delete('disabled');
    this.#engine?.configure(configuration);
  }

  /** Waits for document attachment and native presentation, including enabled default pairing. Syntax, completion, and services have separate readiness. */
  async whenReady(): Promise<void> {
    await this.updateComplete;
  }

  protected async attachDocument(
    lease: TextLease,
    provider: CodeResourceProvider,
    own?: (detach: () => void) => void
  ): Promise<() => void> {
    const attachment = this.#beginDocument(lease, provider, own);
    await this.updateComplete;
    if (!this.#isAttachmentCurrent(attachment)) return attachment.cleanup;
    const module = await this.#loadEngine();
    if (this.#isAttachmentCurrent(attachment)) {
      await this.#mountPresentation(module, attachment);
    }
    return attachment.cleanup;
  }

  #beginDocument(
    lease: TextLease,
    provider: CodeResourceProvider,
    own?: (detach: () => void) => void
  ): SurfaceAttachment {
    const attachment: SurfaceAttachment = {
      lease,
      provider,
      cleanup: () => {
        if (this.#ownsAttachment(attachment)) this.detachDocument();
      }
    };
    const previousEngine = this.#engine;
    this.#engine = undefined;
    this.#attachment = attachment;
    try {
      try {
        own?.(attachment.cleanup);
      } finally {
        previousEngine?.destroy();
      }
      this.#initializeAttachmentDiagnostics(attachment);
    } catch (error) {
      attachment.cleanup();
      throw error;
    }
    return attachment;
  }

  #ownsAttachment(attachment: SurfaceAttachment): boolean {
    return this.#attachment === attachment;
  }

  #isAttachmentCurrent(attachment: SurfaceAttachment): boolean {
    return this.isConnected && this.documentCurrent && this.#ownsAttachment(attachment);
  }

  #initializeAttachmentDiagnostics(attachment: SurfaceAttachment): void {
    if (!this.#ownsAttachment(attachment)) return;
    const session = attachment.lease.session;
    if (!this.#ownsAttachment(attachment)) return;
    const source = attachment.provider.diagnostics;
    if (this.#ownsAttachment(attachment)) attachment.diagnosticSource = this.#documentDiagnostics(session, source);
  }

  #documentDiagnostics(session: CodeTextSession, source?: CodeDiagnosticSource): CodeDiagnosticSource | undefined {
    if (!source) return;
    return {
      get batches() {
        return source.batches.filter(
          batch =>
            batch.uri === session.snapshot.uri &&
            (batch.revision === undefined || batch.revision === session.snapshot.revision)
        );
      },
      subscribe: listener => source.subscribe(listener)
    };
  }

  async #mountPresentation(module: typeof EditorEngineModule, attachment: SurfaceAttachment): Promise<void> {
    const parent = this.renderRoot.querySelector<HTMLElement>('[data-editor]');
    if (!parent) throw new Error('Missing editing surface');
    const session = attachment.lease.session;
    if (!this.#isAttachmentCurrent(attachment)) return;
    const engine = new module.EditorEngine(this, parent, {
      session,
      provider: attachment.provider,
      services: this.#services
    });
    if (!this.#isAttachmentCurrent(attachment)) {
      engine.destroy();
      return;
    }
    this.#engine = engine;
    try {
      engine.start();
      await engine.whenKeyboardConfigured();
    } catch (error) {
      attachment.cleanup();
      throw error;
    }
    if (!this.#isAttachmentCurrent(attachment)) engine.destroy();
    else this.queueEvent(new CustomEvent('resource-change', { bubbles: true, composed: true }));
  }

  protected detachDocument(): void {
    this.#attachment = undefined;
    try {
      this.#detachPresentation();
    } finally {
      this.queueEvent(new CustomEvent('resource-change', { bubbles: true, composed: true }));
    }
  }

  #detachPresentation(): void {
    const engine = this.#engine;
    this.#engine = undefined;
    engine?.destroy();
  }

  /** Applies revision-guarded edits through the current view. */
  applyEdits(request: Omit<TextEditRequest, 'origin' | 'id'>): TextApplyResult {
    const session = this.attachedSession;
    const writer = session?.writer;
    const engine = this.#engine;
    if (this.readOnly || this.interactionDisabled || !writer) return { kind: 'rejected', reason: 'readonly' };
    engine?.prepareHistory();
    if (session !== this.attachedSession || engine !== this.#engine || !this.documentCurrent)
      return { kind: 'rejected', reason: 'readonly' };
    return writer.apply({ ...request, id: crypto.randomUUID(), origin: this.#editOrigin() });
  }

  #editOrigin(): string {
    return this.#engine?.origin ?? this.id;
  }

  /** Captures the current snapshot, all view selections, and the primary selection index. */
  getSelectionContext(): CodeSelectionContext | undefined {
    return this.documentCurrent ? this.#engine?.getSelectionContext() : undefined;
  }

  /** Sets view-local selections without changing any other view's selection state. */
  setSelections(selections: readonly CodeSelection[], primary: number = 0): void {
    if (this.documentCurrent) this.#engine?.select(selections, primary);
  }

  /** Reveals a source range. Selects and focuses by default; options control placement and preserve either independently. */
  reveal(from: number, to: number = from, options?: CodeRevealOptions): void {
    if (this.documentCurrent) this.#engine?.reveal(from, to, options);
  }

  /** Registers local LSP-shaped language requests without starting a server or enabling completion UI. */
  registerLanguageService(service: CodeLanguageService): CodeRegistration<CodeLanguageService> {
    return this.#services.register(service);
  }

  /** Reports whether a language service supplies document symbols. */
  get hasDocumentSymbols(): boolean {
    return [...this.#services.languageServices.values()].some(service => !!service.documentSymbols);
  }

  /** Combines outline contributions and rejects results for a stale or aborted snapshot. */
  async getOutline(signal: AbortSignal): Promise<readonly CodeOutlineItem[]> {
    const session = this.attachedSession;
    const provider = this.attachedProvider;
    if (!session || !provider) return [];
    const snapshot = session.snapshot;
    const results = await Promise.all(
      [...this.#services.languageServices.values()].map(service =>
        requestLanguageServiceOutline(service, { provider: this.editingAnalysisProvider, snapshot, signal })
      )
    );
    if (
      signal.aborted ||
      this.attachedProvider !== provider ||
      this.attachedSession !== session ||
      this.attachedSession.snapshot.revision !== snapshot.revision
    )
      return [];
    return validOutline(results.flat(), snapshot.length);
  }

  /** Reports current applicability for supported invoker commands. */
  isCommandAvailable(command: string): boolean {
    if (!this.documentCurrent || !this.#engine || this.interactionDisabled) return false;
    const session = this.#engine.session;
    const editable = !this.readOnly && Boolean(session.writer);
    const history = session.history;
    if (command === '--undo' || command === '--redo') return this.#historyEnabled(command, editable, history);
    if (command === '--select-all') return true;
    if (indentationCommands.has(command)) return editable;
    return this.#featureEnabled(command, editable);
  }

  #historyEnabled(command: string, editable: boolean, history: TextLease['session']['history']): boolean {
    if (!editable || !history) return false;
    return command === '--undo' ? history.canUndo : history.canRedo;
  }

  /** Invokes an applicable command. Async failures emit code-error; true indicates acceptance. */
  executeCommand(command: string): boolean {
    const engine = this.#engine;
    if (!engine || !this.isCommandAvailable(command) || engine !== this.#engine || !engine.current) return false;
    switch (command) {
      case '--undo':
      case '--redo':
        this.#executeHistory(command, engine);
        break;
      case '--select-all':
        engine.reveal(0, engine.session.snapshot.length);
        break;
      case '--trigger-completion':
        void engine.triggerCompletion().catch(error => {
          if (engine.current) this.reportError(error);
        });
        break;
      default:
        if (!this.#executeFeature(command, engine)) return false;
    }
    this.queueEvent(new CustomEvent('command-availability-change', { bubbles: true, composed: true }));
    return true;
  }

  #executeHistory(command: '--undo' | '--redo', engine: EditorEngineModule.EditorEngine): void {
    engine.prepareHistory();
    const history = engine.session.history;
    const result = command === '--undo' ? history?.undo(engine.origin) : history?.redo(engine.origin);
    if (result?.kind === 'applied') this.userEdited();
  }

  #featureEnabled(command: string, editable: boolean): boolean {
    if (command === '--trigger-completion') return this.completion && editable;
    if (searchCommands.has(command)) return this.search && (!command.startsWith('--replace-') || editable);
    if (diagnosticCommands.has(command))
      return this.diagnostics && !!this.#engine?.isDiagnosticCommandAvailable(command);
    return false;
  }

  #executeFeature(command: string, engine: EditorEngineModule.EditorEngine): boolean {
    if (indentationCommands.has(command)) return engine.executeIndentation(command);
    if (searchCommands.has(command)) {
      void engine.executeSearch(command).catch(error => {
        if (engine.current) this.reportError(error);
      });
      return true;
    }
    if (diagnosticCommands.has(command)) {
      engine.executeDiagnostic(command);
      return true;
    }
    return false;
  }

  #focusEditingSurface = (): void => {
    if (this.shadowRoot?.activeElement === this.#engine?.view.scrollDOM) this.focus();
  };

  #command = (event: Event): void => {
    if (!(event instanceof CommandEvent) || event.target !== this || event.defaultPrevented) return;
    if (this.isCommandAvailable(event.command)) {
      event.preventDefault();
      this.executeCommand(event.command);
    }
  };

  /** @internal */
  queueEvent(event: Event): void {
    const pending = this.#events.size > 0;
    this.#events.set(event.type, event);
    if (!pending) queueMicrotask(() => this.#flushEvents());
  }

  #flushEvents(): void {
    if (!this.#events.size) return;
    const events = this.#events;
    this.#events = new Map();
    if (!this.isConnected) return;
    if (events.has('resource-change')) this.requestUpdate();
    if (
      !events.has('command-availability-change') &&
      ['document-change', 'resource-change', 'selection-change', 'capability-change'].some(type => events.has(type))
    )
      events.set('command-availability-change', new CustomEvent('command-availability-change'));
    for (const event of events.values()) this.dispatchEvent(event);
  }

  /** @internal */
  reportError(error: unknown): void {
    this.dispatchEvent(new CustomEvent('code-error', { detail: { error }, bubbles: true, composed: true }));
  }

  #servicesChanged(): void {
    this.#engine?.refreshCompletion();
    this.queueEvent(new CustomEvent('outline-change', { bubbles: true, composed: true }));
  }

  render() {
    return html`<div internal-host>
      <div data-code-loading aria-hidden=${!this.loading}>
        <slot name="loading"><nve-progress-bar part="progress-bar" class="loading-progress" aria-label="Loading source"></nve-progress-bar></slot>
      </div>
      <div data-editor></div>
      <div data-code-tooltips popover="manual"></div>
      <slot></slot>
    </div>`;
  }
}

function validOutline(items: readonly CodeOutlineItem[], length: number): readonly CodeOutlineItem[] {
  const validRange = (range: { readonly from: number; readonly to: number }) =>
    Number.isSafeInteger(range.from) &&
    Number.isSafeInteger(range.to) &&
    range.from >= 0 &&
    range.to >= range.from &&
    range.to <= length;
  return items.flatMap(item => {
    const children = item.children ? validOutline(item.children, length) : undefined;
    const valid =
      validRange(item) &&
      (!item.range || (validRange(item.range) && item.from >= item.range.from && item.to <= item.range.to));
    return valid ? [{ ...item, children }] : (children ?? []);
  });
}
