// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getWebUrl } from '../url/index.js';
import type { CodeDiagnostic, CodeDiagnosticBatch, CodeDiagnosticDocumentationDetail } from '../resources/types.js';

interface DiagnosticContext {
  readonly target: HTMLElement;
  readonly batch: CodeDiagnosticBatch;
  readonly diagnostic: CodeDiagnostic;
}

/** Resolves structured documentation only; diagnostic message text never creates links. */
export function diagnosticDocumentationHref(diagnostic: CodeDiagnostic): string | undefined {
  return diagnostic.codeDescription ? getWebUrl(diagnostic.codeDescription.href) : undefined;
}

/** Native modified and auxiliary activation use browser link behavior. */
export function activateDiagnosticDocumentation(event: MouseEvent, context: DiagnosticContext): void {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    return;
  const { diagnostic, batch, target } = context;
  const href = diagnosticDocumentationHref(diagnostic);
  if (!href) return;
  if (
    !target.dispatchEvent(
      new CustomEvent<CodeDiagnosticDocumentationDetail>('diagnostic-documentation-activate', {
        detail: { href, batch, diagnostic },
        bubbles: true,
        composed: true,
        cancelable: true
      })
    )
  )
    event.preventDefault();
}

function documentationLink(ownerDocument: Document, context: DiagnosticContext, href: string): HTMLAnchorElement {
  const link = ownerDocument.createElement('a');
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = String(context.diagnostic.code ?? '') || 'Documentation';
  link.setAttribute('aria-label', diagnosticDocumentationLabel(context.batch, context.diagnostic));
  link.addEventListener('click', event => activateDiagnosticDocumentation(event, context));
  return link;
}

/** Includes the originator when a documentation link receives focus on its own. */
function diagnosticDocumentationLabel(batch: CodeDiagnosticBatch, diagnostic: CodeDiagnostic): string {
  const source = diagnostic.source ?? batch.producer;
  return `Documentation for ${source ? `${source} ` : ''}diagnostic${diagnostic.code === undefined || diagnostic.code === '' ? '' : ` ${diagnostic.code}`}`;
}

function diagnosticAttribution(ownerDocument: Document, context: DiagnosticContext): HTMLElement {
  const { diagnostic, batch } = context;
  const source = diagnostic.source ?? batch.producer;
  const href = diagnosticDocumentationHref(diagnostic);
  const metadata = ownerDocument.createElement('span');
  metadata.className = 'nve-code-diagnostic-attribution';
  metadata.textContent = source;
  if (diagnostic.code !== undefined && diagnostic.code !== '') {
    const code = ownerDocument.createElement('span');
    code.className = 'nve-code-diagnostic-code';
    if (href) code.append(documentationLink(ownerDocument, context, href));
    else code.textContent = String(diagnostic.code);
    if (source) metadata.append(' (', code, ')');
    else metadata.append(code);
  } else if (href) {
    if (source) metadata.append(' · ');
    metadata.append(documentationLink(ownerDocument, context, href));
  }
  return metadata;
}

/** Native lint owns the resulting DOM and releases its listeners with the tooltip. */
export function diagnosticMessage(ownerDocument: Document, context: DiagnosticContext): HTMLElement {
  const content = ownerDocument.createElement('span');
  content.className = 'nve-code-diagnostic';
  content.setAttribute('role', 'group');
  content.setAttribute('aria-label', 'Diagnostic explanation');
  const message = ownerDocument.createElement('span');
  message.tabIndex = 0;
  message.className = 'nve-code-diagnostic-message';
  message.textContent = context.diagnostic.message;
  content.append(message);
  content.append(diagnosticAttribution(ownerDocument, context));
  return content;
}
