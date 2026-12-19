// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';
import { CodeDiagnostics } from './diagnostics.js';
import { MemoryCodeProvider } from './memory-provider.js';

describe('code diagnostics', () => {
  it('snapshots nested metadata and republishes metadata changes without cloning publisher identity', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 2, column: 3, endLine: 2, endColumn: 6 };
    const related = { uri: 'file:///related.ts', message: 'Declared here', location: { ...location } };
    const codeDescription = { href: 'https://example.com/100' };
    const issue = {
      id: 'x',
      from: 0,
      to: 3,
      severity: 'error',
      message: 'Invalid',
      source: 'typescript',
      code: 100,
      location,
      codeDescription,
      relatedInformation: [related]
    } as const;
    publisher.replace('file:///main.ts', 'r1', [issue]);
    const before = source.batches[0]!;
    location.line = 9;
    related.message = 'Mutated';
    codeDescription.href = 'https://example.com/mutated';
    expect(before.diagnostics[0]).toMatchObject({
      location: { line: 2 },
      codeDescription: { href: 'https://example.com/100' },
      relatedInformation: [{ message: 'Declared here' }]
    });
    expect(Object.isFrozen(before.diagnostics[0]?.location)).toBe(true);
    expect(Object.isFrozen(before.diagnostics[0]?.relatedInformation?.[0]?.location)).toBe(true);
    publisher.replace('file:///main.ts', 'r1', [issue]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.owner).toBe(before.owner);
    expect(source.batches[0]?.diagnostics[0]?.location?.line).toBe(9);
  });
  it('retains unversioned workspace results without opening resources and replaces one URI at a time', () => {
    const provider = new MemoryCodeProvider([]);
    const publisher = provider.diagnostics.createPublisher('language server');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///unopened.ts', undefined, [issue]);
    publisher.replace('file:///other.ts', undefined, [issue]);
    expect(provider.diagnostics.batches).toMatchObject([
      { uri: 'file:///unopened.ts', revision: undefined, diagnostics: [issue] },
      { uri: 'file:///other.ts', revision: undefined, diagnostics: [issue] }
    ]);

    publisher.replace('file:///unopened.ts', undefined, []);
    expect(provider.diagnostics.batches).toMatchObject([
      { uri: 'file:///unopened.ts', diagnostics: [] },
      { uri: 'file:///other.ts', diagnostics: [issue] }
    ]);
    publisher.clear();
    expect(provider.diagnostics.batches).toEqual([]);
  });

  it('preserves batch identity and observers when a producer repeats the same report', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [{ ...issue }]);
    expect(source.batches[0]).toBe(original);
    expect(listener).not.toHaveBeenCalled();
    const second = source.createPublisher('analyzer');
    second.replace('file:///a', 'r1', [{ ...issue }]);
    expect(source.batches).toHaveLength(2);
    expect(source.batches[0]).toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes a changed diagnostic ID', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [{ ...issue, id: 'changed' }]);
    expect(source.batches[0]).not.toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes a changed diagnostic start', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [{ ...issue, from: 1 }]);
    expect(source.batches[0]).not.toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes a changed diagnostic end', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [{ ...issue, to: 2 }]);
    expect(source.batches[0]).not.toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes a changed diagnostic severity', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [{ ...issue, severity: 'warning' as const }]);
    expect(source.batches[0]).not.toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes a changed diagnostic message', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [{ ...issue, message: 'Updated explanation' }]);
    expect(source.batches[0]).not.toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes a changed diagnostic source', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [{ ...issue, source: 'language server' }]);
    expect(source.batches[0]).not.toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes a changed diagnostic code', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [{ ...issue, code: 42 }]);
    expect(source.batches[0]).not.toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes changed diagnostic documentation', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [{ ...issue, codeDescription: { href: 'https://example.com/42' } }]);
    expect(source.batches[0]).not.toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes an added diagnostic location', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [{ ...issue, location: { line: 1, column: 1, endLine: 1, endColumn: 2 } }]);
    expect(source.batches[0]).not.toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes added related diagnostic information', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const original = source.batches[0];
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r1', [
      {
        ...issue,
        relatedInformation: [
          {
            uri: 'file:///related.ts',
            message: 'Related',
            location: { line: 1, column: 1, endLine: 1, endColumn: 2 }
          }
        ]
      }
    ]);
    expect(source.batches[0]).not.toBe(original);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it('publishes revision and diagnostic-order changes even when entries match', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('analyzer');
    const first = { id: 'first', from: 0, to: 1, severity: 'error', message: 'First' } as const;
    const second = { ...first, id: 'second', message: 'Second' };
    publisher.replace('file:///a', 'r1', [first, second]);
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    listener.mockClear();
    publisher.replace('file:///a', 'r2', [first, second]);
    expect(source.batches[0]?.revision).toBe('r2');
    publisher.replace('file:///a', 'r2', [second, first]);
    expect(source.batches[0]?.diagnostics.map(issue => issue.id)).toEqual(['second', 'first']);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it('isolates producers with identical labels and cleans up only the owning registration', () => {
    const source = new CodeDiagnostics();
    const first = source.createPublisher('analyzer');
    const second = source.createPublisher('analyzer');
    const listener = vi.fn();
    const dispose = source.subscribe(listener);
    const issue = { id: 'x', from: 0, to: 1, severity: 'error', message: 'Invalid value' } as const;
    first.replace('file:///a', 'r1', [issue]);
    second.replace('file:///a', 'r2', [issue]);
    expect(source.batches).toHaveLength(2);
    expect(source.batches.every(batch => batch.source === source)).toBe(true);
    first.clear('file:///a');
    expect(source.batches.map(batch => batch.revision)).toEqual(['r2']);
    second.dispose();
    second.replace('file:///a', 'r3', [issue]);
    expect(source.batches).toEqual([]);
    dispose();
    const calls = listener.mock.calls.length;
    first.clear();
    expect(listener).toHaveBeenCalledTimes(calls);
  });
  it('preserves batch identity for equivalent nested diagnostic metadata', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    publisher.replace('file:///a', 'r1', [
      {
        ...issue,
        location: { ...location },
        relatedInformation: [{ ...issue.relatedInformation[0]!, location: { ...location } }]
      }
    ]);
    expect(source.batches[0]).toBe(before);
  });

  it('publishes a changed diagnostic line', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    const changed = { ...issue, location: { ...location, line: 2 } };
    publisher.replace('file:///a', 'r1', [changed]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.diagnostics[0]).toEqual(changed);
  });

  it('publishes a changed diagnostic column', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    const changed = { ...issue, location: { ...location, column: 2 } };
    publisher.replace('file:///a', 'r1', [changed]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.diagnostics[0]).toEqual(changed);
  });

  it('publishes a changed diagnostic end line', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    const changed = { ...issue, location: { ...location, endLine: 2 } };
    publisher.replace('file:///a', 'r1', [changed]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.diagnostics[0]).toEqual(changed);
  });

  it('publishes a changed diagnostic end column', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    const changed = { ...issue, location: { ...location, endColumn: 3 } };
    publisher.replace('file:///a', 'r1', [changed]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.diagnostics[0]).toEqual(changed);
  });

  it('publishes a changed related resource URI', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    const changed = { ...issue, relatedInformation: [{ ...issue.relatedInformation[0]!, uri: 'file:///changed' }] };
    publisher.replace('file:///a', 'r1', [changed]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.diagnostics[0]).toEqual(changed);
  });

  it('publishes a changed related explanation', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    const changed = { ...issue, relatedInformation: [{ ...issue.relatedInformation[0]!, message: 'Changed' }] };
    publisher.replace('file:///a', 'r1', [changed]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.diagnostics[0]).toEqual(changed);
  });

  it('publishes a changed related source location', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    const changed = {
      ...issue,
      relatedInformation: [{ ...issue.relatedInformation[0]!, location: { ...location, column: 3 } }]
    };
    publisher.replace('file:///a', 'r1', [changed]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.diagnostics[0]).toEqual(changed);
  });

  it('publishes an empty related information list', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    const changed = { ...issue, relatedInformation: [] };
    publisher.replace('file:///a', 'r1', [changed]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.diagnostics[0]).toEqual(changed);
  });

  it('publishes removal of related information', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    const changed = { ...issue, relatedInformation: undefined };
    publisher.replace('file:///a', 'r1', [changed]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.diagnostics[0]).toEqual(changed);
  });

  it('publishes removal of a diagnostic location', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const location = { line: 1, column: 1, endLine: 1, endColumn: 2 };
    const issue = {
      id: 'a',
      from: 0,
      to: 1,
      severity: 'error' as const,
      message: 'Issue',
      location,
      relatedInformation: [{ uri: 'file:///related', message: 'Related', location }]
    };
    publisher.replace('file:///a', 'r1', [issue]);
    const before = source.batches[0];
    const changed = { ...issue, location: undefined };
    publisher.replace('file:///a', 'r1', [changed]);
    expect(source.batches[0]).not.toBe(before);
    expect(source.batches[0]?.diagnostics[0]).toEqual(changed);
  });

  it('keeps a disposed publisher inert', () => {
    const source = new CodeDiagnostics();
    const publisher = source.createPublisher('compiler');
    const issue = { id: 'a', from: 0, to: 1, severity: 'error', message: 'Issue' } as const;
    publisher.replace('file:///a', 'r1', [issue]);
    const listener = vi.fn();
    const stop = source.subscribe(listener);
    publisher.dispose();
    expect(source.batches).toEqual([]);
    listener.mockClear();
    publisher.clear();
    publisher.replace('file:///a', 'r1', [issue]);
    expect(listener).not.toHaveBeenCalled();
    expect(source.batches).toEqual([]);
    stop();
  });
});
