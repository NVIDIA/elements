// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createFixture, removeFixture } from '@internals/testing';
import type { FullDocumentDiagnosticReport } from 'vscode-languageserver-protocol';
import type { CodeLanguageService } from './types.js';
import '../../code-input/define.js';

function report(message: string): FullDocumentDiagnosticReport {
  return {
    kind: 'full',
    items: [
      {
        range: { start: { line: 0, character: 0 }, end: { line: 0, character: 3 } },
        message,
        severity: 1,
        source: 'local analyzer',
        code: 'invalid'
      }
    ]
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('private Code Input document diagnostics', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });
  async function setup(service?: CodeLanguageService) {
    fixture = await createFixture(html`<form></form>`);
    const input = document.createElement('nve-code-input');
    input.id = 'field';
    input.name = 'field';
    input.defaultValue = 'bad';
    input.diagnostics = true;
    const registration = service && input.registerLanguageService(service);
    fixture.querySelector('form')!.append(input);
    await input.whenReady();
    return { input, registration, form: fixture.querySelector('form')! };
  }
  it('feeds accepted private reports to native marks and document observation', async () => {
    const analyze = vi.fn<NonNullable<CodeLanguageService['documentDiagnostics']>>((_params, context) =>
      report(context.snapshot.text)
    );
    const { input } = await setup({ documentDiagnostics: analyze });
    await expect.poll(() => input.diagnosticSource?.batches[0]?.diagnostics[0]?.message).toBe('bad');
    await expect.poll(() => input.shadowRoot?.querySelector('.nve-code-error')?.textContent).toBe('bad');
    expect(analyze.mock.calls[0]?.[0].textDocument.uri).toBe(analyze.mock.calls[0]?.[1].snapshot.uri);
    expect(analyze.mock.calls[0]?.[0].previousResultId).toBeUndefined();
    expect(analyze.mock.calls[0]?.[1].provider).toBeUndefined();
    expect('session' in input).toBe(false);
    expect('provider' in input).toBe(false);
    expect('src' in input).toBe(false);
    expect('resourceProvider' in input).toBe(false);
  });
  it('retains diagnostic metadata and field IDs with raw CRLF and emoji offsets', async () => {
    const { input } = await setup({
      documentDiagnostics: () => ({
        kind: 'full',
        items: [
          {
            range: { start: { line: 1, character: 1 }, end: { line: 1, character: 3 } },
            message: 'Check emoji',
            severity: 2,
            source: 'field analyzer',
            code: 42,
            codeDescription: { href: 'https://example.com/42' },
            relatedInformation: [
              {
                location: {
                  uri: 'file:///definition.ts',
                  range: { start: { line: 0, character: 2 }, end: { line: 0, character: 4 } }
                },
                message: 'Definition'
              }
            ]
          }
        ]
      })
    });
    input.value = 'header\r\nA😀Z';
    await expect.poll(() => input.diagnosticSource?.batches[0]?.diagnostics[0]?.message).toBe('Check emoji');
    const diagnostic = input.diagnosticSource?.batches[0]?.diagnostics[0];
    expect(diagnostic).toMatchObject({
      id: JSON.stringify([9, 11, 'field analyzer', 42, 'Check emoji']),
      from: 9,
      to: 11,
      severity: 'warning',
      source: 'field analyzer',
      code: 42,
      codeDescription: { href: 'https://example.com/42' },
      location: { line: 2, column: 2, endLine: 2, endColumn: 4 },
      relatedInformation: [
        {
          uri: 'file:///definition.ts',
          message: 'Definition',
          location: { line: 1, column: 3, endLine: 1, endColumn: 5 }
        }
      ]
    });
    expect(input.value.slice(diagnostic!.from, diagnostic!.to)).toBe('😀');
  });
  it('cancels text-stale and disconnected analysis even if the analyzer ignores abort', async () => {
    const requests: {
      readonly text: string;
      readonly signal: AbortSignal;
      readonly result: ReturnType<typeof deferred<FullDocumentDiagnosticReport>>;
    }[] = [];
    const { input } = await setup({
      documentDiagnostics: (_params, context) => {
        const result = deferred<FullDocumentDiagnosticReport>();
        requests.push({ text: context.snapshot.text, signal: context.signal, result });
        return result.promise;
      }
    });
    await expect.poll(() => requests.length).toBe(1);
    input.value = 'old';
    await expect.poll(() => requests.length).toBe(2);
    input.value = 'new';
    await expect.poll(() => requests.length).toBe(3);
    expect(requests[0]!.signal.aborted).toBe(true);
    expect(requests[1]!.signal.aborted).toBe(true);
    requests[2]!.result.resolve(report('current'));
    await expect.poll(() => input.diagnosticSource?.batches[0]?.diagnostics[0]?.message).toBe('current');
    requests[1]!.result.resolve(report('stale'));
    requests[0]!.result.resolve(report('initial'));
    await Promise.resolve();
    expect(input.diagnosticSource?.batches[0]?.diagnostics[0]?.message).toBe('current');
    input.value = 'end';
    await expect.poll(() => requests.length).toBe(4);
    input.remove();
    expect(requests[3]!.signal.aborted).toBe(true);
    requests[3]!.result.resolve(report('disconnected'));
    fixture.querySelector('form')!.append(input);
    await input.whenReady();
    await expect.poll(() => requests.length).toBe(5);
    expect(input.diagnosticSource?.batches).toEqual([]);
    requests[4]!.result.resolve(report('reconnected'));
    await expect.poll(() => input.diagnosticSource?.batches[0]?.diagnostics[0]?.message).toBe('reconnected');
  });
  it('isolates registration producers and rejects results after service update or disposal', async () => {
    const old = deferred<FullDocumentDiagnosticReport>();
    const { input, registration } = await setup({ documentDiagnostics: () => old.promise });
    const second = input.registerLanguageService({ documentDiagnostics: () => report('second') });
    await expect.poll(() => input.diagnosticSource?.batches.length).toBe(1);
    registration!.update({ documentDiagnostics: () => report('updated') });
    await expect.poll(() => input.diagnosticSource?.batches.length).toBe(2);
    old.resolve(report('obsolete'));
    await Promise.resolve();
    expect(
      input.diagnosticSource?.batches.flatMap(batch => batch.diagnostics.map(item => item.message)).sort()
    ).toEqual(['second', 'updated']);
    const owners = input.diagnosticSource!.batches.map(batch => batch.owner);
    expect(owners[0]).not.toBe(owners[1]);
    registration!.dispose();
    await expect.poll(() => input.diagnosticSource?.batches.length).toBe(1);
    expect(input.diagnosticSource?.batches[0]?.diagnostics[0]?.message).toBe('second');
    second.dispose();
    expect(input.diagnosticSource?.batches).toEqual([]);
  });
  it('reanalyzes programmatic edits, native typing, and reset through the same private authority', async () => {
    const analyze = vi.fn<NonNullable<CodeLanguageService['documentDiagnostics']>>((_params, context) =>
      context.snapshot.text === 'bad' ? report('bad value') : { kind: 'full', items: [] }
    );
    const { input, form } = await setup({ documentDiagnostics: analyze });
    await expect.poll(() => input.diagnosticSource?.batches[0]?.diagnostics.length).toBe(1);
    const count = analyze.mock.calls.length;
    input.value = 'bad';
    await Promise.resolve();
    expect(analyze).toHaveBeenCalledTimes(count);
    input.value = 'good';
    await expect.poll(() => input.diagnosticSource?.batches[0]?.diagnostics.length).toBe(0);
    input.reveal(0, input.value.length);
    await userEvent.keyboard('bad');
    await expect.poll(() => input.diagnosticSource?.batches[0]?.diagnostics.length).toBe(1);
    input.value = 'good';
    await expect.poll(() => input.diagnosticSource?.batches[0]?.diagnostics.length).toBe(0);
    form.reset();
    await expect.poll(() => input.diagnosticSource?.batches[0]?.diagnostics.length).toBe(1);
    expect(new FormData(form).get('field')).toBe('bad');
  });
});
