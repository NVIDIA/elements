// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { resolveWorkspacePlacement } from './placement-request.utils.js';

import type { WorkspaceLayout } from '../../workspace.types.js';

describe('workspace placement requests', () => {
  const defaultLayout: WorkspaceLayout = {
    version: 1,
    closed: [],
    root: {
      type: 'split',
      axis: 'horizontal',
      weights: [1, 1],
      children: [
        { type: 'group', panels: ['a'], active: 'a' },
        { type: 'group', panels: ['b'], active: 'b' }
      ]
    }
  };

  function resolveDefaultPlacement(placement: unknown) {
    return resolveWorkspacePlacement({ layout: defaultLayout, available: ['a', 'b'], anchor: 'a', placement });
  }

  it('accepts supported source modes', () => {
    const placement = { operation: 'split', target: 'b', position: 'left' };
    expect(resolveDefaultPlacement({ ...placement, source: undefined })).toBeDefined();
    expect(resolveDefaultPlacement({ ...placement, source: 'panel' })).toBeDefined();
    expect(resolveDefaultPlacement({ ...placement, source: 'group' })).toBeDefined();
  });

  it('rejects an unsupported source mode', () => {
    expect(
      resolveDefaultPlacement({ operation: 'split', source: 'unknown', target: 'b', position: 'left' })
    ).toBeUndefined();
  });

  it('rejects an unsupported placement operation', () => {
    expect(resolveDefaultPlacement({ operation: 'unknown', target: 'b' })).toBeUndefined();
  });

  it('rejects a split with an invalid direction', () => {
    expect(resolveDefaultPlacement({ operation: 'split', target: 'b', position: 'diagonal' })).toBeUndefined();
  });

  it('resolves a split targeting a panel named root', () => {
    const layout: WorkspaceLayout = {
      version: 1,
      closed: [],
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [1, 1],
        children: [
          { type: 'group', panels: ['root'], active: 'root' },
          { type: 'group', panels: ['a', 'companion'], active: 'companion' }
        ]
      }
    };
    const request = resolveWorkspacePlacement({
      layout,
      available: ['root', 'a', 'companion'],
      anchor: 'companion',
      placement: { operation: 'split', target: 'root', position: 'right' }
    });

    expect(request?.intent).toEqual({ kind: 'split', destination: { target: 'root', position: 'right' } });
  });

  it('rejects a nonfinite tab index when joining a group', () => {
    expect(resolveDefaultPlacement({ operation: 'join', target: 'b', index: Number.NaN })).toBeUndefined();
  });

  it('rejects a negative tab index when joining a group', () => {
    expect(resolveDefaultPlacement({ operation: 'join', target: 'b', index: -1 })).toBeUndefined();
  });

  describe('whole-group reorder', () => {
    const layout: WorkspaceLayout = {
      version: 1,
      closed: [],
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [1, 1],
        children: [
          { type: 'group', panels: ['first', 'a'], active: 'a' },
          { type: 'group', panels: ['b'], active: 'b' }
        ]
      }
    };
    const placement = { operation: 'reorder', source: 'group', target: 'b', position: 'after' };

    it('keeps the first saved panel in the moving group when it is closed', () => {
      const request = resolveWorkspacePlacement({
        layout: { ...layout, closed: ['first'] },
        available: ['first', 'a', 'b'],
        anchor: 'a',
        placement
      });

      expect(request).toEqual({
        source: ['first', 'a'],
        intent: { kind: 'order', destination: { target: 'b', region: 'root.1', position: 'right' } }
      });
    });

    it('keeps the first saved panel in the moving group when it is unsupplied', () => {
      const request = resolveWorkspacePlacement({
        layout,
        available: ['a', 'b'],
        anchor: 'a',
        placement
      });

      expect(request).toEqual({
        source: ['first', 'a'],
        intent: { kind: 'order', destination: { target: 'b', region: 'root.1', position: 'right' } }
      });
    });
  });

  it('rejects an insertion with an invalid scope', () => {
    expect(resolveDefaultPlacement({ operation: 'insert', scope: 'root', position: 'top' })).toBeUndefined();
  });

  it('rejects a panel target on a workspace-scoped insertion', () => {
    expect(
      resolveDefaultPlacement({ operation: 'insert', scope: 'workspace', target: 'b', position: 'top' })
    ).toBeUndefined();
  });

  it('resolves workspace-scoped insertion around the root of the layout', () => {
    const request = resolveDefaultPlacement({ operation: 'insert', scope: 'workspace', position: 'top' });

    expect(request?.intent).toEqual({
      kind: 'insert',
      destination: { target: 'b', region: 'root', position: 'top' }
    });
  });
});
