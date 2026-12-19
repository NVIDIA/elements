// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  Compartment,
  EditorSelection,
  EditorState,
  Prec,
  StateEffect,
  Transaction,
  type Extension,
  type TransactionSpec
} from '@codemirror/state';
import { defaultKeymap, indentLess, indentMore } from '@codemirror/commands';
import { syntaxHighlighting } from '@codemirror/language';
import { drawSelection, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { highlighter as syntaxHighlighter } from '../highlight/syntax.js';
import { loadParser, subscribeLanguages } from '../languages/registry.js';
import {
  codeMirrorSessions,
  sessionTransactions,
  synchronizationAnnotations,
  synchronizedTransaction
} from '../resources/codemirror-session.js';
import { adaptEditorLanguage } from './language-adapter.js';
import { storeViewState, takeViewState } from './view-state.js';
import { createFontSizeExtension } from './extensions/font-size.extension.js';
import { createTooltipExtension } from './extensions/tooltips.extension.js';
import { editorConfiguration } from './extensions/configuration.extension.js';
import type {
  CodeDiagnosticBatch,
  CodeResourceProvider,
  CodeTextSession,
  TextApplyResult,
  TextChange,
  TextEdit,
  TextRevision,
  TextSessionUpdate,
  TextSnapshot,
  TextWriter
} from '../resources/types.js';
import type { EditorLanguageServices } from './language-services.js';
import type { CodeRevealOptions, CodeSearchQuerySpec, CodeSelectionContext } from './types.js';
import type * as CompletionModule from './extensions/completion.extension.js';
import type * as DiagnosticsModule from './extensions/diagnostics.extension.js';
import type * as SearchModule from './extensions/search.extension.js';

let searchModule: typeof SearchModule | undefined;
let diagnosticsModule: typeof DiagnosticsModule | undefined;

export interface EditorEngineHost extends HTMLElement {
  readonly editingCurrent: boolean;
  readonly editingAnalysisProvider?: CodeResourceProvider;
  readonly language: string;
  readonly label: string;
  readonly readOnly: boolean;
  readonly interactionDisabled: boolean;
  readonly composedLabel: string;
  readonly lineNumbers: boolean;
  readonly lineWrap: boolean;
  readonly indentStyle: 'spaces' | 'tabs';
  readonly indentSize: number;
  readonly tabSize: number;
  readonly bracketMatching: boolean;
  readonly closeBrackets: boolean;
  readonly completion: boolean;
  readonly search: boolean;
  readonly diagnostics: boolean;
  executeCommand(command: string): boolean;
  queueEvent(event: Event): void;
  reportError(error: unknown): void;
  engineClosed(): void;
  userEdited(): void;
}

export const editorEngines = new WeakMap<HTMLElement, EditorEngine>();

/** Private CodeMirror view adapter. The shared session remains the text authority. */
export class EditorEngine {
  readonly services: EditorLanguageServices;
  #view: EditorView;
  #parent: HTMLElement;
  readonly session: CodeTextSession;
  readonly provider: CodeResourceProvider;
  readonly origin = crypto.randomUUID();
  completionReady = false;
  #completionApi?: typeof CompletionModule;
  #completionGeneration = 0;
  #completionTask?: Promise<void>;
  #bracketsGeneration = 0;
  #bracketsTask?: Promise<void>;
  #bracketSupport?: Extension;
  #keyboardTask: Promise<void> = Promise.resolve();
  #resolveKeyboardChange?: () => void;
  #requestedPairing?: boolean;
  #initialKeyboardConfigured = false;
  searchReady = false;
  diagnosticsReady = false;
  reconfiguringView = false;
  #core = new Compartment();
  #language = new Compartment();
  #completion = new Compartment();
  #search = new Compartment();
  #diagnostics = new Compartment();
  #brackets = new Compartment();
  #stop: (() => void)[] = [];
  #pending?: Transaction;
  #disposed = false;
  #cacheable = false;
  #started = false;
  #dispatching = false;
  #presentationDirty = false;
  #languageGeneration = 0;
  #searchGeneration = 0;
  #diagnosticsGeneration = 0;
  #presentedDiagnosticRevision?: TextRevision;
  #presentedDiagnosticBatches: readonly CodeDiagnosticBatch[] = [];
  #searchTask: Promise<void> = Promise.resolve();
  #revision: string;

  constructor(
    readonly host: EditorEngineHost,
    parent: HTMLElement,
    resource: {
      readonly session: CodeTextSession;
      readonly provider: CodeResourceProvider;
      readonly services: EditorLanguageServices;
    }
  ) {
    this.services = resource.services;
    const { session, provider } = resource;
    this.session = session;
    this.provider = provider;
    this.#parent = parent;
    this.#revision = session.snapshot.revision;
    const retained = takeViewState(host, session);
    this.#view = this.#createPlainView(this.#createState(session.snapshot.text, retained?.state), retained?.scroll);
  }

  /** The attachment installs this owner before observing application-owned services. */
  start(): void {
    if (this.#started || this.#disposed) return;
    this.#started = true;
    this.#observeDocument(this.session, this.provider);
    this.#cacheable = !this.#disposed;
  }

  #ownStop(stop: () => void): void {
    if (this.#disposed) stop();
    else this.#stop.push(stop);
  }

  #observeDocument(session: CodeTextSession, provider: CodeResourceProvider): void {
    try {
      editorEngines.set(this.host, this);
      this.#ownStop(session.subscribe(update => this.#receive(update)));
      if (this.#disposed) return;
      this.#ownStop(
        subscribeLanguages(names => {
          if (names.includes(this.host.language?.toLowerCase() ?? '')) this.#refreshLanguage();
        })
      );
      if (provider.diagnostics) this.#ownStop(provider.diagnostics.subscribe(() => this.#refreshPresentation()));
      if (this.#disposed) return;
      this.#initializeCapabilities();
      this.#refreshLanguage();
    } catch (error) {
      this.#cacheable = false;
      this.destroy();
      throw error;
    }
  }

  /** A request belongs to this exact presentation owner, not only its reusable host element. */
  get current(): boolean {
    return !this.#disposed && this.host.editingCurrent && editorEngines.get(this.host) === this;
  }

  get view(): EditorView {
    return this.#view;
  }

  #createPlainView(state: EditorState, scrollTo?: ReturnType<EditorView['scrollSnapshot']>): EditorView {
    return new EditorView({
      parent: this.#parent,
      root: this.host.shadowRoot ?? undefined,
      state,
      scrollTo,
      dispatchTransactions: transactions => this.#dispatchTransactions(transactions)
    });
  }

  #dispatchTransactions(transactions: readonly Transaction[]): void {
    this.#dispatching = true;
    try {
      for (const transaction of transactions) this.#dispatch(transaction);
    } finally {
      this.#dispatching = false;
      if (this.#presentationDirty) {
        this.#presentationDirty = false;
        this.#refreshPresentation();
      }
    }
  }

  #initializeCapabilities(): void {
    this.#refreshPresentation();
    this.#refreshBrackets();
    this.refreshCompletion();
    if (this.host.search) this.refreshSearch();
    if (this.host.diagnostics) {
      void this.#configureDiagnostics(++this.#diagnosticsGeneration).catch(error => this.host.reportError(error));
    }
  }

  #createState(doc: string, retained?: EditorState): EditorState {
    const extensions = this.#createExtensions();
    return retained
      ? retained.update({ effects: StateEffect.reconfigure.of(extensions), filter: false }).state
      : EditorState.create({ doc, extensions });
  }

  #createExtensions(previous?: EditorState): Extension[] {
    const tooltipParent = this.host.shadowRoot?.querySelector<HTMLElement>('[data-code-tooltips]');
    if (!tooltipParent) throw new Error('Missing editor tooltip host');
    const retained = (compartment: Compartment, fallback: Extension): Extension =>
      (previous && compartment.get(previous)) ?? fallback;
    return [
      createTooltipExtension(tooltipParent),
      createFontSizeExtension(),
      drawSelection(),
      this.#search.of(
        retained(this.#search, this.host.search && searchModule ? searchModule.searchExtensions(this.#requestFind) : [])
      ),
      this.#diagnostics.of(
        retained(
          this.#diagnostics,
          this.host.diagnostics && diagnosticsModule ? diagnosticsModule.diagnosticsExtensions() : []
        )
      ),
      this.#brackets.of(retained(this.#brackets, this.#bracketExtensions())),
      EditorState.lineSeparator.of('\n'),
      this.#core.of(this.#coreExtensions()),
      this.#language.of(this.#languageExtensions()),
      this.#completion.of(
        retained(
          this.#completion,
          this.host.completion && this.#completionApi ? this.#completionApi.completionExtensions(this) : []
        )
      ),
      EditorView.updateListener.of(update => {
        if (this.host.search && searchModule?.searchChanged(update))
          this.host.queueEvent(new CustomEvent('search-change', { bubbles: true, composed: true }));
        if (update.selectionSet || update.docChanged)
          this.host.queueEvent(new CustomEvent('selection-change', { bubbles: true, composed: true }));
        if (update.geometryChanged || update.viewportChanged)
          this.host.queueEvent(new CustomEvent('view-change', { bubbles: true, composed: true }));
      })
    ];
  }

  configure(changed: ReadonlyMap<PropertyKey, unknown>): void {
    if (this.#disposed) return;
    this.#configureCore(changed);
    this.#configureTypingSupport(changed);
    if (changed.has('language')) this.#refreshLanguage();
    if (changed.has('diagnostics')) {
      void this.#configureDiagnostics(++this.#diagnosticsGeneration).catch(error => this.host.reportError(error));
    }
    if (changed.has('search')) this.refreshSearch();
    this.host.queueEvent(new CustomEvent('command-availability-change', { bubbles: true, composed: true }));
  }

  #configureTypingSupport(changed: ReadonlyMap<PropertyKey, unknown>): void {
    if (changed.has('closeBrackets') && (!this.host.closeBrackets || !this.#bracketsTask)) this.#refreshBrackets();
    if (changed.has('completion') && (!this.host.completion || !this.#completionTask)) this.refreshCompletion();
  }

  #configureCore(changed: ReadonlyMap<PropertyKey, unknown>): void {
    if (
      [
        'label',
        'readOnly',
        'interactionDisabled',
        'lineNumbers',
        'lineWrap',
        'indentStyle',
        'indentSize',
        'tabSize',
        'bracketMatching'
      ].some(property => changed.has(property))
    ) {
      this.view.dispatch({ effects: this.#core.reconfigure(this.#coreExtensions()) });
    }
  }

  #destroySurface(): void {
    this.view.destroy();
  }

  #updateView(transaction: Transaction): void {
    this.view.update([transaction]);
  }

  #refreshBrackets(): void {
    this.#resolveKeyboardChange?.();
    this.#resolveKeyboardChange = undefined;
    this.#keyboardTask = Promise.resolve();
    this.#requestedPairing = this.host.closeBrackets;
    ++this.#bracketsGeneration;
    this.#bracketsTask = undefined;
    if (!this.host.closeBrackets) this.view.dispatch({ effects: this.#brackets.reconfigure([]) });
    else this.#ensureBrackets();
  }

  #ensureBrackets(): void {
    if (
      !this.current ||
      !this.host.closeBrackets ||
      this.#bracketsTask ||
      (this.#bracketSupport && this.#brackets.get(this.view.state) === this.#bracketSupport)
    )
      return;
    const generation = ++this.#bracketsGeneration;
    const task = this.#configureBrackets(generation);
    this.#bracketsTask = task;
    const changed = new Promise<void>(resolve => {
      this.#resolveKeyboardChange = resolve;
    });
    this.#keyboardTask = Promise.race([task, changed]);
    void this.#keyboardTask.catch(() => {});
    void task
      .finally(() => {
        if (this.#bracketsTask === task) this.#bracketsTask = undefined;
      })
      .catch(error => {
        if (
          this.#initialKeyboardConfigured &&
          this.current &&
          this.host.closeBrackets &&
          generation === this.#bracketsGeneration
        )
          this.host.reportError(error);
      });
  }

  /** Only required keyboard configuration participates in attachment readiness. */
  async whenKeyboardConfigured(): Promise<void> {
    while (this.current) {
      if (this.#requestedPairing !== this.host.closeBrackets) this.#refreshBrackets();
      const task = this.#keyboardTask;
      try {
        await task;
      } catch (error) {
        if (this.#isKeyboardConfigurationCurrent(task)) throw error;
        continue;
      }
      if (this.#isKeyboardConfigurationCurrent(task)) {
        this.#initialKeyboardConfigured = true;
        return;
      }
    }
    throw new DOMException('Keyboard configuration superseded.', 'AbortError');
  }

  #isKeyboardConfigurationCurrent(task: Promise<void>): boolean {
    return this.current && task === this.#keyboardTask && this.#requestedPairing === this.host.closeBrackets;
  }

  #bracketExtensions(): Extension {
    return this.host.closeBrackets ? (this.#bracketSupport ?? []) : [];
  }

  async #configureBrackets(generation: number): Promise<void> {
    const module = await import('@codemirror/autocomplete');
    if (!this.current || !this.host.closeBrackets || generation !== this.#bracketsGeneration) return;
    const support = this.#bracketSupport ?? [module.closeBrackets(), keymap.of(module.closeBracketsKeymap)];
    this.#bracketSupport = support;
    this.view.dispatch({ effects: this.#brackets.reconfigure(support) });
    this.host.queueEvent(new CustomEvent('capability-change', { bubbles: true, composed: true }));
  }

  #languageExtensions(): Extension {
    return Prec.lowest(adaptEditorLanguage(this.host.language)?.extension ?? []);
  }

  #refreshLanguage(): void {
    if (this.#disposed) return;
    const generation = ++this.#languageGeneration;
    const language = this.host.language;
    const current = () => !this.#disposed && generation === this.#languageGeneration && language === this.host.language;
    const reconfigure = () => {
      if (current()) {
        this.view.dispatch({ effects: this.#language.reconfigure(this.#languageExtensions()) });
      }
    };
    const report = (error: unknown) => {
      if (current()) this.host.reportError(error);
    };
    reconfigure();
    void loadParser(language).then(reconfigure).catch(report);
  }

  /** Source focus and explicit invocation request enabled support without changing core editing. */
  #requestTypingSupport(): void {
    this.#ensureBrackets();
    this.#ensureCompletion();
  }

  refreshCompletion(): void {
    if (this.#disposed) return;
    const requested = Boolean(this.#completionTask);
    ++this.#completionGeneration;
    this.#completionTask = undefined;
    this.completionReady = false;
    if (!this.host.completion) this.view.dispatch({ effects: this.#completion.reconfigure([]) });
    else if (requested || this.view.hasFocus || this.#completionApi) this.#ensureCompletion();
  }

  #ensureCompletion(): void {
    if (!this.current || !this.host.completion || this.completionReady || this.#completionTask) return;
    const generation = ++this.#completionGeneration;
    const task = this.#configureCompletion(generation);
    this.#completionTask = task;
    void task
      .finally(() => {
        if (this.#completionTask === task) this.#completionTask = undefined;
      })
      .catch(error => {
        if (this.current && this.host.completion && generation === this.#completionGeneration)
          this.host.reportError(error);
      });
  }

  async #configureCompletion(generation: number): Promise<void> {
    const module = await (this.#completionApi ?? import('./extensions/completion.extension.js'));
    if (!this.current || !this.host.completion || generation !== this.#completionGeneration) return;
    const extensions = module.completionExtensions(this);
    if (!this.current || !this.host.completion || generation !== this.#completionGeneration) return;
    this.#completionApi = module;
    this.view.dispatch({ effects: this.#completion.reconfigure(extensions) });
    this.completionReady = true;
    this.host.queueEvent(new CustomEvent('capability-change', { bubbles: true, composed: true }));
  }

  #editable(): boolean {
    return this.host.editingCurrent && !this.host.readOnly && !this.host.interactionDisabled && !!this.session.writer;
  }

  #coreExtensions(): Extension[] {
    const host = this.host;
    return [
      EditorView.contentAttributes.of({
        'aria-label': host.label || host.composedLabel || 'Code editor',
        'aria-readonly': String(host.readOnly || !this.session.writer),
        'aria-disabled': String(host.interactionDisabled),
        tabindex: host.interactionDisabled ? '-1' : '0'
      }),
      EditorState.readOnly.of(!this.#editable()),
      EditorView.editable.of(this.#editable()),
      EditorState.allowMultipleSelections.of(true),
      editorConfiguration(host),
      host.lineNumbers ? lineNumbers() : [],
      host.lineWrap ? EditorView.lineWrapping : [],
      syntaxHighlighting({
        style: tags =>
          syntaxHighlighter
            .style(tags)
            ?.split(' ')
            .map(category => `nve-code-${category}`)
            .join(' ') ?? null
      }),
      EditorView.domEventHandlers({
        focus: () => {
          this.#requestTypingSupport();
          return false;
        },
        beforeinput: event => {
          const command =
            event.inputType === 'historyUndo' ? '--undo' : event.inputType === 'historyRedo' ? '--redo' : undefined;
          if (!command) return false;
          event.preventDefault();
          host.executeCommand(command);
          return true;
        }
      }),
      keymap.of([
        { key: 'Ctrl-Space', run: () => host.executeCommand('--trigger-completion') },
        { key: 'Mod-f', run: () => this.host.search && host.executeCommand('--find'), preventDefault: false },
        { key: 'Mod-z', run: () => host.executeCommand('--undo'), preventDefault: true },
        { key: 'Mod-Shift-z', run: () => host.executeCommand('--redo'), preventDefault: true },
        { key: 'Mod-y', run: () => host.executeCommand('--redo'), preventDefault: true },
        ...defaultKeymap
      ])
    ];
  }

  executeIndentation(command: string): boolean {
    if (!this.#editable()) return false;
    this.prepareHistory();
    const accepted = command === '--indent' ? indentMore(this.view) : command === '--outdent' && indentLess(this.view);
    if (accepted) this.view.focus();
    return accepted;
  }

  #dispatch(transaction: Transaction): void {
    if (this.#disposed || !this.host.editingCurrent) return;
    if (transaction.startState !== this.view.state) {
      this.host.reportError(new Error('Cannot apply a transaction from stale view state'));
      return;
    }
    if (!transaction.docChanged) {
      this.#updateLocalState(transaction);
      return;
    }
    const writer = this.session.writer;
    if (!writer || !this.#editable()) return;
    this.#pending = transaction;
    try {
      const result = this.#write(transaction, writer);
      this.#pending = undefined;
      this.#acceptViewResult(transaction, result);
    } finally {
      this.#pending = undefined;
    }
  }

  #acceptViewResult(transaction: Transaction, result: TextApplyResult): void {
    if (this.#disposed || !this.host.editingCurrent) return;
    if (result.kind === 'unchanged') this.#updateView(transaction);
    if (result.kind === 'applied' && transaction.annotation(Transaction.userEvent)) this.host.userEdited();
    if (result.kind === 'conflict' || result.kind === 'rejected') {
      this.host.reportError(new Error(`Session rejected editor transaction: ${result.kind}`));
    }
  }

  #updateLocalState(transaction: Transaction): void {
    if (transaction.selection && !transaction.annotation(synchronizedTransaction)) {
      codeMirrorSessions.get(this.session)?.apply(transaction, this.origin, this.#revision);
    }
    this.#updateView(transaction);
  }

  #write(transaction: Transaction, writer: TextWriter): TextApplyResult {
    const native = codeMirrorSessions.get(this.session);
    if (native) return native.apply(transaction, this.origin, this.#revision);
    const edits: TextEdit[] = [];
    // eslint-disable-next-line max-params -- CodeMirror supplies inserted text as its fifth callback argument.
    transaction.changes.iterChanges((from, to, _fromB, _toB, insert) =>
      edits.push({ from, to, insert: insert.toString() })
    );
    return writer.apply({
      id: crypto.randomUUID(),
      origin: this.origin,
      expectedRevision: this.#revision,
      edits,
      addToHistory: transaction.annotation(Transaction.addToHistory)
    });
  }

  prepareHistory(): void {
    codeMirrorSessions.get(this.session)?.select(this.view.state.selection);
  }

  #receive(update: TextSessionUpdate): void {
    if (this.#disposed) return;
    if (update.kind === 'reset') {
      if (update.snapshot.revision !== this.#revision) this.#reset(update.snapshot);
      return;
    }
    if (update.kind === 'closed') {
      this.#cacheable = false;
      this.host.engineClosed();
      return;
    }
    this.#change(update.change);
  }

  #change(change: TextChange): void {
    if (change.before !== this.#revision) {
      this.host.reportError(new Error('Resource change stream lost revision continuity'));
      this.#reset(this.session.snapshot);
      return;
    }
    this.#revision = change.after;
    const pending = change.origin === this.origin ? this.#pending : undefined;
    const canonical = sessionTransactions.get(change);
    const historySelection =
      change.origin === this.origin && canonical && (canonical.isUserEvent('undo') || canonical.isUserEvent('redo'))
        ? canonical.newSelection
        : undefined;
    this.#updateView(
      pending ??
        this.view.state.update({
          changes: change.edits,
          selection: historySelection,
          annotations: synchronizationAnnotations(),
          filter: false,
          scrollIntoView: Boolean(historySelection)
        })
    );
    this.#refreshPresentation();
    this.host.queueEvent(new CustomEvent('document-change', { bubbles: true, composed: true }));
  }

  #reset(snapshot: TextSnapshot): void {
    this.#revision = snapshot.revision;
    this.view.setState(this.#createState(snapshot.text));
    this.#refreshPresentation();
    this.refreshCompletion();
    this.host.queueEvent(new CustomEvent('document-change', { bubbles: true, composed: true }));
  }

  #refreshPresentation(): void {
    if (this.#disposed) return;
    if (this.#dispatching) {
      this.#presentationDirty = true;
      return;
    }
    const snapshot = this.session.snapshot;
    if (snapshot.revision !== this.#revision) return;
    const diagnostic = this.#diagnosticPresentation(snapshot);
    if (diagnostic) this.view.dispatch(diagnostic);
    this.host.queueEvent(new CustomEvent('command-availability-change', { bubbles: true, composed: true }));
  }

  #diagnosticPresentation(snapshot: TextSnapshot): TransactionSpec | undefined {
    if (!this.diagnosticsReady || !diagnosticsModule) return;
    const resourceBatches = (this.provider.diagnostics?.batches ?? []).filter(batch => batch.uri === snapshot.uri);
    const batches = resourceBatches.filter(batch => batch.revision === snapshot.revision);
    // Keep native mapped ranges while validation is pending. An older report can never establish a new base.
    if (
      !batches.length &&
      resourceBatches.length &&
      diagnosticsModule.isDiagnosticCommandAvailable(this.view, '--next-diagnostic')
    )
      return;
    if (
      this.#presentedDiagnosticRevision === snapshot.revision &&
      sameDiagnosticBatches(batches, this.#presentedDiagnosticBatches)
    )
      return;
    this.#presentedDiagnosticRevision = snapshot.revision;
    this.#presentedDiagnosticBatches = batches;
    return diagnosticsModule.diagnosticTransaction(this.view, { batches, snapshot, documentationTarget: this.host });
  }

  async triggerCompletion(): Promise<void> {
    this.#requestTypingSupport();
    let task: Promise<void> | undefined;
    do {
      task = this.#completionTask;
      await task;
    } while (task !== this.#completionTask && this.current);
    if (!this.current || !this.#editable() || !this.host.completion || !this.completionReady || !this.#completionApi)
      return;
    this.view.focus();
    this.#completionApi.start(this.view);
  }

  refreshSearch(): void {
    if (this.#disposed) return;
    this.#searchTask = this.#configureSearch(++this.#searchGeneration);
    void this.#searchTask.catch(error => this.host.reportError(error));
  }

  get searchQuery() {
    return this.searchReady ? searchModule?.readSearchQuery(this.view) : undefined;
  }

  setSearchQuery(query: Partial<CodeSearchQuerySpec>): boolean {
    if (this.#disposed || !this.host.search || !this.searchReady || !searchModule) return false;
    searchModule.updateSearchQuery(this.view, query);
    return true;
  }

  async #configureSearch(generation: number): Promise<void> {
    this.searchReady = false;
    if (!this.host.search) {
      this.view.dispatch({ effects: this.#search.reconfigure([]) });
      this.host.queueEvent(new CustomEvent('capability-change', { bubbles: true, composed: true }));
      return;
    }
    const module = searchModule ?? (await import('./extensions/search.extension.js'));
    searchModule = module;
    if (!this.current || generation !== this.#searchGeneration) return;
    this.view.dispatch({ effects: this.#search.reconfigure(module.searchExtensions(this.#requestFind)) });
    this.searchReady = true;
    this.host.queueEvent(new CustomEvent('capability-change', { bubbles: true, composed: true }));
  }

  #requestFind = (view: EditorView): void => {
    if (this.current && view === this.view)
      this.host.dispatchEvent(new CustomEvent('find-request', { bubbles: true, composed: true }));
  };

  async executeSearch(command: string): Promise<void> {
    if (!this.searchReady && this.host.search) this.refreshSearch();
    let task: Promise<void>;
    do {
      task = this.#searchTask;
      await task;
    } while (this.current && task !== this.#searchTask);
    if (this.current && this.host.search && this.searchReady) searchModule?.executeSearch(this.view, command);
  }

  async #configureDiagnostics(generation: number): Promise<void> {
    this.#presentedDiagnosticRevision = undefined;
    this.#presentedDiagnosticBatches = [];
    this.diagnosticsReady = false;
    if (!this.host.diagnostics) {
      this.view.dispatch({ effects: this.#diagnostics.reconfigure([]) });
      this.#refreshPresentation();
      return;
    }
    const module = diagnosticsModule ?? (await import('./extensions/diagnostics.extension.js'));
    diagnosticsModule = module;
    if (this.#disposed || generation !== this.#diagnosticsGeneration) return;
    this.view.dispatch({ effects: this.#diagnostics.reconfigure(module.diagnosticsExtensions()) });
    this.diagnosticsReady = true;
    this.#refreshPresentation();
    this.host.queueEvent(new CustomEvent('capability-change', { bubbles: true, composed: true }));
  }

  isDiagnosticCommandAvailable(command: string): boolean {
    return this.diagnosticsReady && Boolean(diagnosticsModule?.isDiagnosticCommandAvailable(this.view, command));
  }

  executeDiagnostic(command: string): void {
    if (this.isDiagnosticCommandAvailable(command)) diagnosticsModule?.executeDiagnostic(this.view, command);
  }

  getSelectionContext(): CodeSelectionContext {
    const snapshot = this.session.snapshot;
    return Object.freeze({
      snapshot: Object.freeze({
        revision: snapshot.revision,
        length: snapshot.length,
        get text() {
          return snapshot.text;
        }
      }),
      selections: Object.freeze(
        this.view.state.selection.ranges.map(range => Object.freeze({ anchor: range.anchor, head: range.head }))
      ),
      primary: this.view.state.selection.mainIndex
    });
  }

  select(selections: readonly { readonly anchor: number; readonly head: number }[], primary = 0): void {
    if (!selections.length || !Number.isInteger(primary) || primary < 0 || primary >= selections.length)
      throw new RangeError('Invalid selection');
    this.view.dispatch({
      selection: EditorSelection.create(
        selections.map(range => EditorSelection.range(range.anchor, range.head)),
        primary
      )
    });
  }

  reveal(from: number, to = from, options: CodeRevealOptions = {}): void {
    const { select = true, focus = true, ...scroll } = options;
    const range = EditorSelection.range(from, to);
    const effects: StateEffect<unknown>[] = [];
    // Keep the requested starting position visible when the range cannot fit.
    effects.push(EditorView.scrollIntoView(EditorSelection.range(to, from), scroll));
    this.view.dispatch({ selection: select ? range : undefined, effects });
    if (focus) this.view.focus();
  }

  /** Rebuilds private presentation while retaining attachment, Forms projection, and supported view state. */
  reconstruct(): void {
    if (this.#disposed || !this.host.editingCurrent) return;
    const state = this.#createState(this.session.snapshot.text, this.view.state);
    const scroll = this.view.scrollSnapshot();
    const focused = this.view.hasFocus;
    this.reconfiguringView = true;
    try {
      this.#destroySurface();
      this.#view = this.#createPlainView(state, scroll);
      if (focused) this.view.focus();
    } catch (error) {
      this.#cacheable = false;
      this.host.engineClosed();
      throw error;
    } finally {
      this.reconfiguringView = false;
    }
  }

  #retainedState(): EditorState {
    const extensions: Extension[] = [EditorState.lineSeparator.of('\n'), EditorState.allowMultipleSelections.of(true)];
    if (this.searchReady && searchModule) extensions.push(searchModule.searchExtensions());
    if (this.diagnosticsReady && diagnosticsModule) extensions.push(diagnosticsModule.diagnosticsExtensions());
    // Preserve supported native fields, not old service closures, plugins, or executable overrides.
    return this.view.state.update({ effects: StateEffect.reconfigure.of(extensions), filter: false }).state;
  }

  #stopPresentation(): unknown[] {
    const cleanups = [...this.#stop, () => this.#destroySurface()];
    this.#stop = [];
    const failures: unknown[] = [];
    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch (error) {
        failures.push(error);
      }
    }
    return failures;
  }

  destroy(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#resolveKeyboardChange?.();
    this.#resolveKeyboardChange = undefined;
    if (editorEngines.get(this.host) === this) editorEngines.delete(this.host);
    const retained =
      this.#cacheable && this.host.isConnected
        ? { state: this.#retainedState(), scroll: this.view.scrollSnapshot() }
        : undefined;
    const failures = this.#stopPresentation();
    if (retained) {
      try {
        storeViewState(this.host, this.session, retained);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError(failures, 'Presentation cleanup failed.');
  }
}

function sameDiagnosticBatches(first: readonly CodeDiagnosticBatch[], second: readonly CodeDiagnosticBatch[]): boolean {
  return first.length === second.length && first.every((batch, index) => batch === second[index]);
}

export { clearViewStates } from './view-state.js';
