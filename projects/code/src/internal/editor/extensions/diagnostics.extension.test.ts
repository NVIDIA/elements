// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';
import { html } from 'lit';
import { createFixture, removeFixture } from '@internals/testing';
import { userEvent } from 'vitest/browser';
import { Compartment, EditorState, StateEffect } from '@codemirror/state';
import { EditorView, hasHoverTooltips, runScopeHandlers } from '@codemirror/view';
import { diagnosticCount, forEachDiagnostic } from '@codemirror/lint';
import { CodeDiagnostics } from '../../../resources/diagnostics.js';
import { createTooltipExtension } from './tooltips.extension.js';
import {
  isDiagnosticCommandAvailable,
  canShowDiagnostic,
  diagnosticTransaction,
  diagnosticsExtensions,
  executeDiagnostic
} from './diagnostics.extension.js';

describe('native diagnostic presentation', () => {
  let fixture: HTMLElement;
  let view: EditorView;
  const snapshot = { uri: 'file:///test.ts', revision: 'v1', length: 18, text: 'const answer = 42;' };

  afterEach(() => {
    view?.destroy();
    if (fixture) removeFixture(fixture);
  });

  async function setup() {
    fixture = await createFixture(html`<div></div>`);
    view = new EditorView({
      parent: fixture,
      state: EditorState.create({ doc: snapshot.text, extensions: diagnosticsExtensions() })
    });
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    return { source, publisher };
  }

  it('presents current valid batches including point diagnostics without changing source ownership', async () => {
    const { source, publisher } = await setup();
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'range', from: 6, to: 12, severity: 'information', message: 'Name explanation' },
      { id: 'point', from: 17, to: 17, severity: 'hint', message: 'Point explanation' },
      { id: 'invalid', from: -1, to: 3, severity: 'error', message: 'Invalid range' }
    ]);
    source
      .createPublisher('old')
      .replace(snapshot.uri, 'old', [{ id: 'old', from: 0, to: 5, severity: 'error', message: 'Old revision' }]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    expect(isDiagnosticCommandAvailable(view, '--next-diagnostic')).toBe(true);
    expect(diagnosticCount(view.state)).toBe(2);
    const severities: string[] = [];
    forEachDiagnostic(view.state, diagnostic => severities.push(diagnostic.severity));
    expect(severities).toEqual(['info', 'hint']);
    expect(fixture.querySelector('.nve-code-information')?.textContent).toBe('answer');
    expect(fixture.querySelector('[title]')).toBeNull();
    expect(source.batches).toHaveLength(2);
  });

  it('opens the native contextual explanation at the caret and closes it when selection changes', async () => {
    const { source, publisher } = await setup();
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'range', from: 6, to: 12, severity: 'error', message: 'Name explanation' }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    expect(canShowDiagnostic(view)).toBe(false);
    expect(executeDiagnostic(view, '--show-diagnostic')).toBe(false);
    view.dispatch({ selection: { anchor: 8 } });
    expect(canShowDiagnostic(view)).toBe(true);
    expect(executeDiagnostic(view, '--show-diagnostic')).toBe(true);
    await expect.poll(() => fixture.querySelector('.cm-tooltip-lint')?.textContent).toContain('Name explanation');
    expect(fixture.querySelector('.cm-diagnosticSource')?.textContent).toBe('compiler');
    expect(fixture.querySelector('.cm-announced')?.textContent).toContain('error: Name explanation (compiler)');
    view.dispatch({ selection: { anchor: 0 } });
    expect(hasHoverTooltips(view.state)).toBe(false);
  });

  it('presents literal messages and structured rule documentation through the native popup', async () => {
    const { source, publisher } = await setup();
    publisher.replace(snapshot.uri, snapshot.revision, [
      {
        id: 'rule',
        from: 6,
        to: 12,
        severity: 'error',
        message: '<img src=x onerror=alert(1)>',
        source: 'eslint',
        code: 0,
        codeDescription: { href: 'https://example.com/rules/test' }
      }
    ]);
    const documentation = vi.fn((event: Event) => event.preventDefault());
    fixture.addEventListener('diagnostic-documentation-activate', documentation);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot, documentationTarget: fixture }));
    view.dispatch({ selection: { anchor: 8 } });
    executeDiagnostic(view, '--show-diagnostic');
    await expect.poll(() => fixture.querySelector('.cm-tooltip-lint a')?.textContent).toBe('0');
    const link = fixture.querySelector<HTMLAnchorElement>('.cm-tooltip-lint a')!;
    expect(link.href).toBe('https://example.com/rules/test');
    expect(link.rel).toBe('noopener noreferrer');
    expect(fixture.querySelector('.cm-tooltip-lint img')).toBeNull();
    expect(fixture.querySelector('.cm-diagnosticSource')?.textContent).toBe('eslint');
    expect(fixture.querySelector('.nve-code-diagnostic-attribution')?.textContent).toBe('eslint (0)');
    expect(getComputedStyle(fixture.querySelector('.cm-diagnosticSource')!).display).toBe('none');
    expect(link.getAttribute('aria-label')).toBe('Documentation for eslint diagnostic 0');
    const click = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(documentation).toHaveBeenCalledOnce();
    expect(documentation.mock.calls[0]?.[0]).toMatchObject({
      detail: { batch: source.batches[0], diagnostic: { code: 0 } }
    });
    link.focus();
    await userEvent.keyboard('{Enter}');
    expect(documentation).toHaveBeenCalledTimes(2);
    publisher.replace(snapshot.uri, snapshot.revision, [
      {
        id: 'unsafe',
        from: 6,
        to: 12,
        severity: 'error',
        message: 'https://example.com/plain',
        code: 'unsafe',
        codeDescription: { href: 'javascript:alert(1)' }
      }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    executeDiagnostic(view, '--show-diagnostic');
    await expect.poll(() => fixture.querySelector('.cm-tooltip-lint')?.textContent).toContain('unsafe');
    expect(fixture.querySelector('.cm-tooltip-lint a')).toBeNull();
  });

  it('bounds an unbroken diagnostic message within the viewport', async () => {
    const { source, publisher } = await setup();
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'long', from: 6, to: 12, severity: 'error', message: 'a'.repeat(3600) }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    view.dispatch({ selection: { anchor: 8 } });
    executeDiagnostic(view, '--show-diagnostic');
    await expect.poll(() => fixture.querySelector('.cm-tooltip-lint')?.textContent).toContain('a'.repeat(3600));
    const popup = fixture.querySelector<HTMLElement>('.cm-tooltip-lint')!;
    await expect.poll(() => popup.getBoundingClientRect().width).toBeLessThanOrEqual(window.innerWidth - 30);
    const rect = popup.getBoundingClientRect();
    expect(rect.height).toBeLessThanOrEqual(Math.min(384, window.innerHeight - 30));
    expect(popup.scrollWidth).toBeLessThanOrEqual(popup.clientWidth + 1);
    const messageElement = popup.querySelector<HTMLElement>('.nve-code-diagnostic-message')!;
    expect(messageElement.scrollHeight).toBeGreaterThan(messageElement.clientHeight);
    expect(popup.textContent).toContain('a'.repeat(3600));
  });

  it('bounds a verbose diagnostic message within the viewport', async () => {
    const { source, publisher } = await setup();
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'long', from: 6, to: 12, severity: 'error', message: 'Many words in a verbose diagnostic. '.repeat(220) }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    view.dispatch({ selection: { anchor: 8 } });
    executeDiagnostic(view, '--show-diagnostic');
    await expect
      .poll(() => fixture.querySelector('.cm-tooltip-lint')?.textContent)
      .toContain('Many words in a verbose diagnostic. '.repeat(220));
    const popup = fixture.querySelector<HTMLElement>('.cm-tooltip-lint')!;
    await expect.poll(() => popup.getBoundingClientRect().width).toBeLessThanOrEqual(window.innerWidth - 30);
    const rect = popup.getBoundingClientRect();
    expect(rect.height).toBeLessThanOrEqual(Math.min(384, window.innerHeight - 30));
    expect(popup.scrollWidth).toBeLessThanOrEqual(popup.clientWidth + 1);
    const messageElement = popup.querySelector<HTMLElement>('.nve-code-diagnostic-message')!;
    expect(messageElement.scrollHeight).toBeGreaterThan(messageElement.clientHeight);
    expect(popup.textContent).toContain('Many words in a verbose diagnostic. '.repeat(220));
  });

  it('bounds a multiline diagnostic message within the viewport', async () => {
    const { source, publisher } = await setup();
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'long', from: 6, to: 12, severity: 'error', message: 'A line\n'.repeat(180) }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    view.dispatch({ selection: { anchor: 8 } });
    executeDiagnostic(view, '--show-diagnostic');
    await expect.poll(() => fixture.querySelector('.cm-tooltip-lint')?.textContent).toContain('A line\n'.repeat(180));
    const popup = fixture.querySelector<HTMLElement>('.cm-tooltip-lint')!;
    await expect.poll(() => popup.getBoundingClientRect().width).toBeLessThanOrEqual(window.innerWidth - 30);
    const rect = popup.getBoundingClientRect();
    expect(rect.height).toBeLessThanOrEqual(Math.min(384, window.innerHeight - 30));
    expect(popup.scrollWidth).toBeLessThanOrEqual(popup.clientWidth + 1);
    const messageElement = popup.querySelector<HTMLElement>('.nve-code-diagnostic-message')!;
    expect(messageElement.scrollHeight).toBeGreaterThan(messageElement.clientHeight);
    expect(popup.textContent).toContain('A line\n'.repeat(180));
  });

  it('lets keyboard users enter and scroll a top-layer explanation and return with Escape', async () => {
    const { source, publisher } = await setup();
    const parent = document.createElement('div');
    parent.popover = 'manual';
    fixture.append(parent);
    view.dispatch({ effects: StateEffect.appendConfig.of(createTooltipExtension(parent)) });
    publisher.replace(snapshot.uri, snapshot.revision, [
      {
        id: 'long',
        from: 6,
        to: 12,
        severity: 'error',
        message: 'A complete diagnostic line.\n'.repeat(160)
      }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    view.dispatch({ selection: { anchor: 8 } });
    executeDiagnostic(view, '--show-diagnostic');
    await expect.poll(() => parent.querySelector('.nve-code-diagnostic')).not.toBeNull();
    const explanation = parent.querySelector<HTMLElement>('.nve-code-diagnostic-message')!;
    expect(view.hasFocus).toBe(true);
    await userEvent.tab();
    expect(explanation.matches(':focus')).toBe(true);
    const scroll = explanation.scrollTop;
    await userEvent.keyboard('{PageDown}');
    await expect.poll(() => explanation.scrollTop).toBeGreaterThan(scroll);
    await userEvent.keyboard('{Escape}');
    expect(parent.matches(':popover-open')).toBe(false);
    expect(view.hasFocus).toBe(true);
  });

  it('uses native F8 navigation and popup behavior in both directions', async () => {
    const { source, publisher } = await setup();
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'first', from: 6, to: 12, severity: 'error', message: 'First explanation' },
      { id: 'second', from: 15, to: 17, severity: 'warning', message: 'Second explanation' }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'F8' }), 'editor')).toBe(true);
    expect(view.state.selection.main.from).toBe(6);
    expect(fixture.querySelector('.cm-announced')?.textContent).toContain('error: First explanation (compiler)');
    await expect.poll(() => fixture.querySelector('.cm-tooltip-lint')?.textContent).toContain('First explanation');
    expect(executeDiagnostic(view, '--next-diagnostic')).toBe(true);
    expect(view.state.selection.main.from).toBe(15);
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'F8', shiftKey: true }), 'editor')).toBe(true);
    expect(view.state.selection.main.from).toBe(6);
  });

  it('explains a zero-width diagnostic through the current-diagnostic keyboard shortcut', async () => {
    const { source, publisher } = await setup();
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'point', from: 17, to: 17, severity: 'hint', message: 'Insert a value here' }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    view.dispatch({ selection: { anchor: 17 } });
    expect(canShowDiagnostic(view)).toBe(true);
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'F8', altKey: true }), 'editor')).toBe(true);
    await expect.poll(() => fixture.querySelector('.cm-tooltip-lint')?.textContent).toContain('Insert a value here');
    publisher.replace(snapshot.uri, snapshot.revision, []);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    expect(hasHoverTooltips(view.state)).toBe(false);
    expect(canShowDiagnostic(view)).toBe(false);
  });

  it('maps native marks through edits while dismissing the current keyboard explanation', async () => {
    const { source, publisher } = await setup();
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'range', from: 6, to: 12, severity: 'error', message: 'Name explanation' }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    view.dispatch({ selection: { anchor: 8 } });
    executeDiagnostic(view, '--show-diagnostic');
    expect(hasHoverTooltips(view.state)).toBe(true);
    view.dispatch({ changes: { from: 0, insert: '//' }, filter: false });
    expect(diagnosticCount(view.state)).toBe(1);
    expect(fixture.querySelector('.nve-code-error')?.textContent).toBe('answer');
    expect(hasHoverTooltips(view.state)).toBe(false);
    expect(source.batches).toHaveLength(1);
  });

  it('removes native lint state and explanations when the optional compartment is uninstalled', async () => {
    const { source, publisher } = await setup();
    const compartment = new Compartment();
    view.dispatch({ effects: StateEffect.reconfigure.of(compartment.of(diagnosticsExtensions())) });
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'range', from: 6, to: 12, severity: 'error', message: 'Name explanation' }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    view.dispatch({ selection: { anchor: 8 } });
    executeDiagnostic(view, '--show-diagnostic');
    expect(hasHoverTooltips(view.state)).toBe(true);
    view.dispatch({ effects: compartment.reconfigure([]) });
    expect(diagnosticCount(view.state)).toBe(0);
    expect(hasHoverTooltips(view.state)).toBe(false);
    expect(fixture.querySelector('.nve-code-error')).toBeNull();
    expect(isDiagnosticCommandAvailable(view, '--next-diagnostic')).toBe(false);
    view.dispatch({ effects: compartment.reconfigure(diagnosticsExtensions()) });
    expect(diagnosticCount(view.state)).toBe(0);
    expect(source.batches).toHaveLength(1);
  });

  it('focuses the source editor for external --show-diagnostic actions so Escape dismisses the popup', async () => {
    const { source, publisher } = await setup();
    const tooltipParent = document.createElement('div');
    tooltipParent.popover = 'manual';
    fixture.append(tooltipParent);
    view.dispatch({ effects: StateEffect.appendConfig.of(createTooltipExtension(tooltipParent)) });
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'name', from: 6, to: 12, severity: 'error', message: 'Name explanation' }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    view.dispatch({ selection: { anchor: 8 } });
    const button = document.createElement('button');
    button.textContent = 'Explain problem';
    button.addEventListener('click', () => executeDiagnostic(view, '--show-diagnostic'));
    fixture.append(button);
    button.focus();
    expect(document.activeElement).toBe(button);
    button.click();
    expect(view.hasFocus).toBe(true);
    expect(tooltipParent.matches(':popover-open')).toBe(true);
    expect(fixture.querySelector('.cm-announced')?.textContent).toContain('error: Name explanation (compiler)');
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(tooltipParent.matches(':popover-open')).toBe(false);
    expect(hasHoverTooltips(view.state)).toBe(false);
    expect(view.hasFocus).toBe(true);
  });

  it('focuses the source editor for external --next-diagnostic actions so Escape dismisses the popup', async () => {
    const { source, publisher } = await setup();
    const tooltipParent = document.createElement('div');
    tooltipParent.popover = 'manual';
    fixture.append(tooltipParent);
    view.dispatch({ effects: StateEffect.appendConfig.of(createTooltipExtension(tooltipParent)) });
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'name', from: 6, to: 12, severity: 'error', message: 'Name explanation' }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    const button = document.createElement('button');
    button.textContent = 'Explain problem';
    button.addEventListener('click', () => executeDiagnostic(view, '--next-diagnostic'));
    fixture.append(button);
    button.focus();
    expect(document.activeElement).toBe(button);
    button.click();
    expect(view.hasFocus).toBe(true);
    expect(tooltipParent.matches(':popover-open')).toBe(true);
    expect(fixture.querySelector('.cm-announced')?.textContent).toContain('error: Name explanation (compiler)');
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(tooltipParent.matches(':popover-open')).toBe(false);
    expect(hasHoverTooltips(view.state)).toBe(false);
    expect(view.hasFocus).toBe(true);
  });

  it('focuses the source editor for external --previous-diagnostic actions so Escape dismisses the popup', async () => {
    const { source, publisher } = await setup();
    const tooltipParent = document.createElement('div');
    tooltipParent.popover = 'manual';
    fixture.append(tooltipParent);
    view.dispatch({ effects: StateEffect.appendConfig.of(createTooltipExtension(tooltipParent)) });
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'name', from: 6, to: 12, severity: 'error', message: 'Name explanation' }
    ]);
    view.dispatch(diagnosticTransaction(view, { batches: source.batches, snapshot }));
    const button = document.createElement('button');
    button.textContent = 'Explain problem';
    button.addEventListener('click', () => executeDiagnostic(view, '--previous-diagnostic'));
    fixture.append(button);
    button.focus();
    expect(document.activeElement).toBe(button);
    button.click();
    expect(view.hasFocus).toBe(true);
    expect(tooltipParent.matches(':popover-open')).toBe(true);
    expect(fixture.querySelector('.cm-announced')?.textContent).toContain('error: Name explanation (compiler)');
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(tooltipParent.matches(':popover-open')).toBe(false);
    expect(hasHoverTooltips(view.state)).toBe(false);
    expect(view.hasFocus).toBe(true);
  });
});
