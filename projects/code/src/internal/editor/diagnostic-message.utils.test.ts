// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';
import { CodeDiagnostics } from '../../resources/diagnostics.js';
import type { CodeDiagnostic } from '../../resources/types.js';
import {
  activateDiagnosticDocumentation,
  diagnosticDocumentationHref,
  diagnosticMessage
} from './diagnostic-message.utils.js';

function context(diagnostic: CodeDiagnostic) {
  const source = new CodeDiagnostics();
  source.createPublisher('eslint').replace('file:///main.html', 'r1', [diagnostic]);
  return { target: document.createElement('div'), batch: source.batches[0]!, diagnostic };
}
const diagnostic: CodeDiagnostic = { id: 'rule', from: 0, to: 1, severity: 'error', message: '<b>Literal text</b>' };

describe('diagnostic documentation presentation', () => {
  it('shows literal text and preserves unlinked codes without treating messages as documentation', () => {
    const content = diagnosticMessage(document, context(diagnostic));
    expect(content.querySelector('.nve-code-diagnostic-message')?.textContent).toBe(diagnostic.message);
    expect(content.querySelector('.nve-code-diagnostic-attribution')?.textContent).toBe('eslint');
    expect(content.querySelector('b')).toBeNull();
    expect(diagnosticDocumentationHref(diagnostic)).toBeUndefined();
  });

  it('keeps a numeric diagnostic code literal when its documentation target is unsafe', () => {
    const rendered = diagnosticMessage(
      document,
      context({ ...diagnostic, code: 0, codeDescription: { href: 'command:run' } })
    );
    expect(rendered.querySelector('a')).toBeNull();
    expect(rendered.querySelector('.nve-code-diagnostic-code')?.textContent).toBe('0');
    expect(rendered.querySelector('.nve-code-diagnostic-attribution')?.textContent).toBe('eslint (0)');
  });

  it('keeps a HTML-looking diagnostic code literal when its documentation target is unsafe', () => {
    const rendered = diagnosticMessage(
      document,
      context({ ...diagnostic, code: '<a>rule</a>', codeDescription: { href: 'command:run' } })
    );
    expect(rendered.querySelector('a')).toBeNull();
    expect(rendered.querySelector('.nve-code-diagnostic-code')?.textContent).toBe('<a>rule</a>');
    expect(rendered.querySelector('.nve-code-diagnostic-attribution')?.textContent).toBe('eslint (<a>rule</a>)');
  });
  it('labels documentation when the diagnostic code is missing', () => {
    const value = context({ ...diagnostic, code: undefined, codeDescription: { href: 'https://EXAMPLE.COM/docs' } });
    const rendered = diagnosticMessage(document, value);
    const link = rendered.querySelector('a')!;
    expect(link.textContent).toBe('Documentation');
    expect(link.href).toBe('https://example.com/docs');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.getAttribute('aria-label')).toBe('Documentation for eslint diagnostic');
    expect(rendered.querySelector('.nve-code-diagnostic-attribution')?.textContent).toBe('eslint · Documentation');
    const activated = vi.fn((event: Event) => event.preventDefault());
    value.target.addEventListener('diagnostic-documentation-activate', activated);
    const event = new MouseEvent('click', { cancelable: true });
    link.dispatchEvent(event);
    expect(activated).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it('labels documentation when the diagnostic code is empty', () => {
    const value = context({ ...diagnostic, code: '', codeDescription: { href: 'https://EXAMPLE.COM/docs' } });
    const rendered = diagnosticMessage(document, value);
    const link = rendered.querySelector('a')!;
    expect(link.textContent).toBe('Documentation');
    expect(link.href).toBe('https://example.com/docs');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.getAttribute('aria-label')).toBe('Documentation for eslint diagnostic');
    expect(rendered.querySelector('.nve-code-diagnostic-attribution')?.textContent).toBe('eslint · Documentation');
    const activated = vi.fn((event: Event) => event.preventDefault());
    value.target.addEventListener('diagnostic-documentation-activate', activated);
    const event = new MouseEvent('click', { cancelable: true });
    link.dispatchEvent(event);
    expect(activated).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it('preserves normal browser navigation when the application accepts the documentation request', () => {
    const value = context({ ...diagnostic, codeDescription: { href: 'https://example.com/docs' } });
    const activated = vi.fn();
    value.target.addEventListener('diagnostic-documentation-activate', activated);
    const event = new MouseEvent('click', { cancelable: true });
    activateDiagnosticDocumentation(event, value);
    expect(activated).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(false);
  });

  it('ignores documentation activation that the application already canceled', () => {
    const value = context({ ...diagnostic, codeDescription: { href: 'https://example.com/docs' } });
    const activated = vi.fn();
    value.target.addEventListener('diagnostic-documentation-activate', activated);
    const event = new MouseEvent('click', { cancelable: true });
    event.preventDefault();
    activateDiagnosticDocumentation(event, value);
    expect(activated).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('ignores documentation activation without a safe documentation target', () => {
    const value = context(diagnostic);
    const activated = vi.fn();
    value.target.addEventListener('diagnostic-documentation-activate', activated);
    const event = new MouseEvent('click', { cancelable: true });
    activateDiagnosticDocumentation(event, value);
    expect(activated).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('leaves a middle-button click to normal browser link handling', () => {
    const value = context({ ...diagnostic, codeDescription: { href: 'https://example.com/docs' } });
    const activated = vi.fn();
    value.target.addEventListener('diagnostic-documentation-activate', activated);
    const event = new MouseEvent('click', { button: 1, cancelable: true });
    activateDiagnosticDocumentation(event, value);
    expect(activated).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('leaves a Control-click to normal browser link handling', () => {
    const value = context({ ...diagnostic, codeDescription: { href: 'https://example.com/docs' } });
    const activated = vi.fn();
    value.target.addEventListener('diagnostic-documentation-activate', activated);
    const event = new MouseEvent('click', { ctrlKey: true, cancelable: true });
    activateDiagnosticDocumentation(event, value);
    expect(activated).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('leaves a Meta-click to normal browser link handling', () => {
    const value = context({ ...diagnostic, codeDescription: { href: 'https://example.com/docs' } });
    const activated = vi.fn();
    value.target.addEventListener('diagnostic-documentation-activate', activated);
    const event = new MouseEvent('click', { metaKey: true, cancelable: true });
    activateDiagnosticDocumentation(event, value);
    expect(activated).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('leaves a Shift-click to normal browser link handling', () => {
    const value = context({ ...diagnostic, codeDescription: { href: 'https://example.com/docs' } });
    const activated = vi.fn();
    value.target.addEventListener('diagnostic-documentation-activate', activated);
    const event = new MouseEvent('click', { shiftKey: true, cancelable: true });
    activateDiagnosticDocumentation(event, value);
    expect(activated).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('leaves an Alt-click to normal browser link handling', () => {
    const value = context({ ...diagnostic, codeDescription: { href: 'https://example.com/docs' } });
    const activated = vi.fn();
    value.target.addEventListener('diagnostic-documentation-activate', activated);
    const event = new MouseEvent('click', { altKey: true, cancelable: true });
    activateDiagnosticDocumentation(event, value);
    expect(activated).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});
