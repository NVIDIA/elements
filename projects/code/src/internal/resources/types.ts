// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** A canonical absolute URI within one provider's namespace. */
export type ResourceUri = string;

/** An opaque equality token scoped to a working session, independent of storage versions. */
export type TextRevision = string;

/** A replacement over a half-open range of UTF-16 code units. */
export interface TextEdit {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

export interface TextSnapshot {
  readonly uri: ResourceUri;
  readonly revision: TextRevision;
  /** Number of UTF-16 code units, available without materializing the text. */
  readonly length: number;
  /** Immutable revision text. Implementations may materialize and cache it on first access. */
  readonly text: string;
}

/** Edits address one snapshot in ascending order, without overlapping ranges or equal starts. */
export interface TextEditRequest {
  readonly id: string;
  readonly expectedRevision: TextRevision;
  readonly edits: readonly TextEdit[];
  readonly origin: string;
  readonly historyGroup?: string;
  /** Excludes remote or derived edits from local undo while mapping existing history. */
  readonly addToHistory?: boolean;
}

export interface TextChange {
  readonly id: string;
  readonly before: TextRevision;
  readonly after: TextRevision;
  readonly edits: readonly TextEdit[];
  readonly origin: string;
}

export type TextApplyResult =
  | { readonly kind: 'applied'; readonly change: TextChange }
  | { readonly kind: 'unchanged'; readonly revision: TextRevision }
  | { readonly kind: 'conflict'; readonly current: TextSnapshot }
  | { readonly kind: 'rejected'; readonly reason: 'invalid-edits' | 'notifying' | 'closed' | 'readonly' };

export type TextSessionUpdate =
  | { readonly kind: 'reset'; readonly snapshot: TextSnapshot }
  | { readonly kind: 'change'; readonly change: TextChange }
  | { readonly kind: 'closed' };

export interface TextWriter {
  /** Accepts an atomic local edit. Persistence happens outside this operation. */
  apply(request: TextEditRequest): TextApplyResult;
}

export interface CodeTextSession {
  readonly snapshot: TextSnapshot;
  readonly writer?: TextWriter;
  readonly history?: CodeTextHistory;

  /**
   * Delivers the current snapshot immediately, followed by ordered changes without gaps.
   * Notifications run synchronously after acceptance. Writes during notification fail.
   * Listener errors reach the host error handler without interrupting other listeners.
   */
  subscribe(listener: (update: TextSessionUpdate) => void): () => void;
}

export interface CodeTextHistory {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  undo(origin: string): TextApplyResult;
  redo(origin: string): TextApplyResult;
}

export interface TextLease {
  readonly session: CodeTextSession;
  /** Releases this acquisition once. Dispose subscriptions before releasing the lease. */
  release(): void;
}

/** Providers share one working session for each canonical URI while retaining that session. */
export interface CodeResourceProvider {
  readonly diagnostics?: CodeDiagnosticSource;
  resolveUri(input: string, base?: ResourceUri): ResourceUri;
  openText(uri: ResourceUri, options?: { readonly signal?: AbortSignal }): Promise<TextLease>;
}

/** One-based UTF-16 source coordinates associated with the diagnostic batch revision. */
export interface CodeDiagnosticLocation {
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
}

export interface CodeDiagnosticRelatedInformation {
  readonly uri: ResourceUri;
  readonly message: string;
  readonly location: CodeDiagnosticLocation;
}

export interface CodeDiagnostic {
  readonly id: string;
  readonly from: number;
  readonly to: number;
  readonly severity: 'error' | 'warning' | 'information' | 'hint';
  readonly message: string;
  readonly source?: string;
  readonly code?: string | number;
  readonly codeDescription?: { readonly href: string };
  readonly location?: CodeDiagnosticLocation;
  readonly relatedInformation?: readonly CodeDiagnosticRelatedInformation[];
}

/** Documentation navigation is separate from opening a source resource. */
export interface CodeDiagnosticDocumentationDetail {
  readonly href: string;
  readonly batch: CodeDiagnosticBatch;
  readonly diagnostic: CodeDiagnostic;
}

export interface CodeDiagnosticBatch {
  readonly source: CodeDiagnosticSource;
  /** Opaque registration identity, stable across this producer's reports. Labels need not be unique. */
  readonly owner?: object;
  readonly producer: string;
  readonly uri: ResourceUri;
  /** Undefined when the producer cannot associate these results with a working snapshot. */
  readonly revision: TextRevision | undefined;
  readonly diagnostics: readonly CodeDiagnostic[];
}

export interface CodeDiagnosticSource {
  readonly batches: readonly CodeDiagnosticBatch[];
  subscribe(listener: () => void): () => void;
}

export interface CodeDiagnosticPublisher {
  /** Replaces this producer's results for one URI, including resources without an open session. */
  replace(uri: ResourceUri, revision: TextRevision | undefined, diagnostics: readonly CodeDiagnostic[]): void;
  clear(uri?: ResourceUri): void;
  dispose(): void;
}

export interface MemoryTextResource {
  readonly uri: ResourceUri;
  readonly text: string;
  readonly readonly?: boolean;
}
