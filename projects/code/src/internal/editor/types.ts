// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { CodeResourceProvider, TextSnapshot } from '../resources/types.js';
import type {
  CompletionItem,
  CompletionList,
  CompletionParams,
  DocumentSymbol,
  DocumentSymbolParams,
  DocumentDiagnosticParams,
  FullDocumentDiagnosticReport,
  SymbolInformation
} from 'vscode-languageserver-protocol';

export interface CodeSelection {
  readonly anchor: number;
  readonly head: number;
}

/** View-local navigation. Oversized ranges follow the native viewport's available space. */
export interface CodeRevealOptions {
  /** Updates this view's selection to the revealed range unless opted out. */
  readonly select?: boolean;
  /** Focuses this view after revealing the range unless opted out. */
  readonly focus?: boolean;
  /** Horizontal placement; nearest moves only as far as necessary. Defaults to nearest. */
  readonly x?: 'nearest' | 'start' | 'end' | 'center';
  /** Vertical placement; nearest moves only as far as necessary. Defaults to nearest. */
  readonly y?: 'nearest' | 'start' | 'end' | 'center';
  /** Horizontal space in CSS pixels around the range, ignored for center. */
  readonly xMargin?: number;
  /** Vertical space in CSS pixels around the range, ignored for center. */
  readonly yMargin?: number;
}

/** Immutable text coordinates, independent of resource association. */
export type CodeDocumentSnapshot = Pick<TextSnapshot, 'text' | 'length' | 'revision'>;

export interface CodeSelectionContext {
  readonly snapshot: CodeDocumentSnapshot;
  readonly selections: readonly CodeSelection[];
  readonly primary: number;
}

export interface CodeRegistration<T> {
  update(value: T): void;
  dispose(): void;
}

/** The exact working document and cancellation lifetime of a local language request. */
export interface CodeLanguageServiceContext {
  /** Resource analysis authority, absent for a private Input. */
  readonly provider?: CodeResourceProvider;
  readonly snapshot: TextSnapshot;
  readonly signal: AbortSignal;
}

/**
 * A local analyzer using LSP request and result shapes without a server or CodeMirror dependency.
 * Completion supports plain text and snippet insertions, replacement ranges, additional edits,
 * labels, kinds, filtering, sorting, and text documentation. Resolve requests and commands are
 * outside this contract. A completion list uses one common replacement range. Positions use
 * zero-based UTF-16 LSP coordinates within the supplied snapshot. Registration follows the
 * editor across resource changes; canceled and stale responses do not enter presentation.
 * Invalid or overlapping additional edits suppress the item rather than applying a partial edit.
 * Code Input can pull full single-document diagnostic reports. Resource/project diagnostics
 * remain independently published through their provider. Services do not own resource routing or editor state.
 */
export interface CodeLanguageService {
  /** Optional Code Input analysis. Full current-document reports only; no result caching or related-document publishing. */
  documentDiagnostics?(
    params: DocumentDiagnosticParams,
    context: CodeLanguageServiceContext
  ): FullDocumentDiagnosticReport | Promise<FullDocumentDiagnosticReport>;
  completion?(
    params: CompletionParams,
    context: CodeLanguageServiceContext
  ): readonly CompletionItem[] | CompletionList | null | Promise<readonly CompletionItem[] | CompletionList | null>;
  documentSymbols?(
    params: DocumentSymbolParams,
    context: CodeLanguageServiceContext
  ):
    | readonly DocumentSymbol[]
    | readonly SymbolInformation[]
    | null
    | Promise<readonly DocumentSymbol[] | readonly SymbolInformation[] | null>;
}

/** Semantic symbol names shared by language servers and parser-backed providers. */
export type CodeOutlineKind =
  | 'file'
  | 'module'
  | 'namespace'
  | 'package'
  | 'class'
  | 'method'
  | 'property'
  | 'field'
  | 'constructor'
  | 'enum'
  | 'interface'
  | 'function'
  | 'variable'
  | 'constant'
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'key'
  | 'null'
  | 'enum-member'
  | 'struct'
  | 'event'
  | 'operator'
  | 'type-parameter'
  | 'section'
  | 'document';

export interface CodeOutlineItem {
  /**
   * Opaque, best-effort reconciliation key within a resource.
   * Use it to preserve UI state while the key remains unchanged.
   * It does not guarantee symbol identity across edits or serve as a persistent symbol reference.
   */
  readonly id: string;
  readonly label: string;
  readonly kind?: CodeOutlineKind;
  readonly detail?: string;
  /** Navigation selection, usually the symbol name. */
  readonly from: number;
  readonly to: number;
  /** Enclosing range, including nested symbols. */
  readonly range?: { readonly from: number; readonly to: number };
  readonly children?: readonly CodeOutlineItem[];
}

/** Serializable query options for one editor view's native search state. */
export interface CodeSearchQuerySpec {
  readonly search: string;
  readonly replace: string;
  readonly caseSensitive: boolean;
  readonly regexp: boolean;
  readonly wholeWord: boolean;
}

export interface CodeSearchQuery extends CodeSearchQuerySpec {
  readonly valid: boolean;
}

/** Commands shared by Inputs, resource views, and contextual Controllers. */
export interface CodeCommandTarget extends HTMLElement {
  isCommandAvailable(command: string): boolean;
  executeCommand(command: string): boolean;
}

/** Native per-view search state, observed without opening or modifying search. */
export interface CodeSearchTarget extends CodeCommandTarget {
  readonly searchReady: boolean;
  readonly searchQuery?: CodeSearchQuery;
  setSearchQuery(query: Partial<CodeSearchQuerySpec>): boolean;
}

/** Specific symbol/navigation capability, independent of anchors and decorations. */
export interface CodeOutlineTarget extends HTMLElement {
  readonly hasDocumentSymbols?: boolean;
  getOutline(signal: AbortSignal): Promise<readonly CodeOutlineItem[]>;
  reveal(from: number, to?: number, options?: CodeRevealOptions): void;
}

/** View-specific interaction used by instruments; Controllers do not impersonate native views. */
export interface CodeEditorTarget extends CodeOutlineTarget {
  getSelectionContext(): CodeSelectionContext | undefined;
}
