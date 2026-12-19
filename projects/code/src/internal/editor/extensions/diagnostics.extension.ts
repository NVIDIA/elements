// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  forEachDiagnostic,
  diagnosticCount,
  linter,
  nextDiagnostic,
  previousDiagnostic,
  setDiagnostics,
  setDiagnosticsEffect,
  type Diagnostic
} from '@codemirror/lint';
import type { Extension, TransactionSpec } from '@codemirror/state';
import { activateHover, EditorView, keymap } from '@codemirror/view';
import type { CodeDiagnostic, CodeDiagnosticBatch, TextSnapshot } from '../../resources/types.js';
import { diagnosticMessage } from '../diagnostic-message.utils.js';

const diagnosticTheme = EditorView.theme({
  '.cm-lintRange': { backgroundImage: 'none', paddingBlockEnd: '0' },
  '.cm-lintRange-active': { backgroundColor: 'var(--nve-sys-interaction-highlighted-background)' },
  '.cm-tooltip-lint': {
    display: 'flex',
    flexDirection: 'column',
    padding: 'var(--nve-ref-space-sm)',
    lineHeight: 'var(--nve-ref-font-line-height-moderate)',
    boxSizing: 'border-box',
    maxWidth: 'min(40rem, calc(100vw - 2rem))',
    maxHeight: 'min(24rem, calc(100vh - 2rem))',
    overflow: 'auto',
    overflowWrap: 'anywhere',
    whiteSpace: 'pre-wrap'
  },
  '.cm-tooltip-lint .cm-diagnostic, .cm-tooltip-lint .cm-diagnosticText, .nve-code-diagnostic': {
    display: 'flex',
    flexDirection: 'column',
    minWidth: '0',
    minHeight: '0'
  },
  '.nve-code-diagnostic-message': { display: 'block', overflowWrap: 'anywhere', overflow: 'auto', minHeight: '0' },
  '.nve-code-diagnostic-attribution': {
    display: 'block',
    flex: 'none',
    overflowWrap: 'anywhere',
    color: 'var(--nve-sys-text-muted-color)'
  },
  '.nve-code-diagnostic-attribution a': { color: 'var(--nve-sys-text-link-color)', textDecoration: 'underline' },
  '.nve-code-diagnostic-attribution a:hover, .nve-code-diagnostic-attribution a:focus-visible': {
    color: 'var(--nve-sys-text-link-hover-color)'
  },
  '.cm-diagnostic-error': { borderLeftColor: 'var(--nve-sys-support-danger-emphasis-color)' },
  '.cm-diagnostic-warning': { borderLeftColor: 'var(--nve-sys-support-warning-emphasis-color)' },
  '.cm-diagnostic-info, .cm-diagnostic-hint': { borderLeftColor: 'var(--nve-sys-text-muted-color)' },
  '.cm-diagnosticSource': { fontSize: 'inherit', color: 'inherit' },
  // Keep native source metadata for commands and announcements; our renderer includes its attribution.
  '.cm-diagnostic:has(.nve-code-diagnostic) .cm-diagnosticSource': { display: 'none' },
  '.cm-lintPoint-error::after': { borderBottomColor: 'var(--nve-sys-support-danger-emphasis-color)' },
  '.cm-lintPoint-warning::after': { borderBottomColor: 'var(--nve-sys-support-warning-emphasis-color)' },
  '.cm-lintPoint-info::after, .cm-lintPoint-hint::after': { borderBottomColor: 'var(--nve-sys-text-muted-color)' }
});

/** Native lint owns marks, pointer explanations, and keyboard navigation. */
export function diagnosticsExtensions(): Extension {
  return [
    linter(null),
    diagnosticTheme,
    keymap.of([
      { key: 'F8', run: view => executeDiagnostic(view, '--next-diagnostic') },
      { key: 'Shift-F8', run: view => executeDiagnostic(view, '--previous-diagnostic') },
      { key: 'Alt-F8', run: view => executeDiagnostic(view, '--show-diagnostic') }
    ])
  ];
}

/** Provider batches remain authoritative; only current, valid ranges reach the view. */
export function diagnosticTransaction(
  view: EditorView,
  options: {
    readonly batches: readonly CodeDiagnosticBatch[];
    readonly snapshot: TextSnapshot;
    readonly documentationTarget?: HTMLElement;
  }
): TransactionSpec {
  const { batches, snapshot } = options;
  const diagnostics: Diagnostic[] = [];
  for (const batch of batches) {
    if (batch.uri !== snapshot.uri || batch.revision !== snapshot.revision) continue;
    for (const diagnostic of batch.diagnostics) {
      const { from, to, severity, message } = diagnostic;
      if (!validRange(diagnostic, snapshot.length)) continue;
      diagnostics.push({
        from,
        to,
        severity: severity === 'information' ? 'info' : severity,
        message,
        source: diagnostic.source ?? batch.producer,
        renderMessage: () =>
          diagnosticMessage(view.dom.ownerDocument, {
            target: options.documentationTarget ?? view.dom,
            batch,
            diagnostic
          }),
        markClass: `nve-code-${severity === 'hint' ? 'information' : severity}`
      });
    }
  }
  return setDiagnostics(view.state, diagnostics);
}

function validRange(diagnostic: CodeDiagnostic, length: number): boolean {
  return (
    Number.isSafeInteger(diagnostic.from) &&
    Number.isSafeInteger(diagnostic.to) &&
    diagnostic.from >= 0 &&
    diagnostic.to >= diagnostic.from &&
    diagnostic.to <= length
  );
}

export function canShowDiagnostic(view: EditorView): boolean {
  return diagnosticAtCursor(view) !== undefined;
}

export function isDiagnosticCommandAvailable(view: EditorView, command: string): boolean {
  if (command === '--show-diagnostic') return canShowDiagnostic(view);
  return (command === '--next-diagnostic' || command === '--previous-diagnostic') && diagnosticCount(view.state) > 0;
}

export function executeDiagnostic(view: EditorView, command: string): boolean {
  if (!isDiagnosticCommandAvailable(view, command)) return false;
  if (!view.hasFocus) view.focus();
  if (command === '--next-diagnostic' || command === '--previous-diagnostic') {
    const moved = command === '--next-diagnostic' ? nextDiagnostic(view) : previousDiagnostic(view);
    if (moved) announceDiagnostic(view);
    return moved;
  }
  if (command !== '--show-diagnostic') return false;
  const position = diagnosticAtCursor(view);
  if (position === undefined) return false;
  // The public hover command also supports other installed language hover sources.
  activateHover(view, position, 1, {
    until: transaction =>
      transaction.docChanged ||
      !!transaction.selection ||
      transaction.effects.some(effect => effect.is(setDiagnosticsEffect))
  });
  announceDiagnostic(view);
  return true;
}

/** Native lint opens a visual tooltip; the native live region exposes its text to assistive technology. */
function announceDiagnostic(view: EditorView): void {
  const cursor = view.state.selection.main.head;
  const messages: string[] = [];
  forEachDiagnostic(view.state, (diagnostic, from, to) => {
    if (cursor < from || cursor > to) return;
    const source = diagnostic.source ? ` (${diagnostic.source})` : '';
    messages.push(`${diagnostic.severity}: ${diagnostic.message}${source}`);
  });
  if (messages.length) view.dispatch({ effects: EditorView.announce.of(messages.join('\n')) });
}

function diagnosticAtCursor(view: EditorView): number | undefined {
  const cursor = view.state.selection.main.head;
  let position: number | undefined;
  forEachDiagnostic(view.state, (_diagnostic, from, to) => {
    if (position === undefined && cursor >= from && cursor <= to) position = from;
  });
  return position;
}
