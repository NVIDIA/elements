// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import {
  closePanel,
  createDetachedLayout,
  findGroup,
  getFullscreenWorkspaceLayout,
  openAndSelectPanel,
  openPanel,
  placePanels,
  projectLayout,
  reconcilePanels,
  selectPanel
} from './operations.utils.js';

import type { WorkspaceGroup, WorkspaceLayout, WorkspaceNode, WorkspaceSplit } from '../../workspace.types.js';

function group(...panels: string[]): WorkspaceGroup {
  return { type: 'group', panels, active: panels[0] ?? '' };
}

function layout(...panels: string[]): WorkspaceLayout {
  return { version: 1, root: panels.length ? group(...panels) : null, closed: [] };
}

function split(): WorkspaceLayout {
  return {
    version: 1,
    root: {
      type: 'split',
      axis: 'horizontal',
      weights: [0.2, 0.3, 0.5],
      children: [group('a', 'b'), group('c'), group('d')]
    },
    closed: []
  };
}

const modelSplit = (axis: WorkspaceSplit['axis'], children: WorkspaceNode[], weights: number[]): WorkspaceSplit => ({
  type: 'split',
  axis,
  children,
  weights
});

function freezeLayoutNode(node: WorkspaceNode) {
  if (node.type === 'group') Object.freeze(node.panels);
  else {
    node.children.forEach(freezeLayoutNode);
    Object.freeze(node.children);
    Object.freeze(node.weights);
  }
  Object.freeze(node);
}

describe('workspace operations', () => {
  it('selects an open panel without changing group membership or the saved input', () => {
    const saved = layout('a', 'b');
    expect(selectPanel(saved, 'b')).toEqual({ ...saved, root: { ...group('a', 'b'), active: 'b' } });
    expect(saved).toEqual(layout('a', 'b'));
  });

  it.each(['a', 'closed', 'missing'])('keeps selection of %s silent when it cannot change the active panel', id => {
    const saved = { ...layout('a', 'closed'), closed: ['closed'] };
    expect(selectPanel(saved, id)).toBeUndefined();
  });

  it('projects the complete anchored group for fullscreen without changing saved membership', () => {
    const saved = { ...split(), closed: ['b'] };
    const result = getFullscreenWorkspaceLayout(saved, 'a');
    expect(result).toEqual({ ...saved, root: group('a', 'b') });
    expect(saved.root).toEqual(split().root);
    expect(getFullscreenWorkspaceLayout(saved, 'missing')).toBeUndefined();
    expect(getFullscreenWorkspaceLayout(saved, undefined)).toBeUndefined();
  });

  it('moves a tab into its own split and keeps the other tabs together', () => {
    const saved = layout('a', 'b', 'c');
    expect(placePanels({ layout: saved, source: ['b'], destination: { target: 'a', position: 'right' } })).toEqual({
      version: 1,
      root: { type: 'split', axis: 'horizontal', weights: [0.5, 0.5], children: [group('a', 'c'), group('b')] },
      closed: []
    });
    expect(saved).toEqual(layout('a', 'b', 'c'));
  });

  it('reorders against original insertion positions and retains the active tab', () => {
    const saved = layout('a', 'b', 'c', 'd');
    expect(
      placePanels({ layout: saved, source: ['a'], destination: { target: 'b', position: 'tab', index: 3 } })?.root
    ).toEqual({
      type: 'group',
      panels: ['b', 'c', 'a', 'd'],
      active: 'a'
    });
    expect(
      placePanels({ layout: saved, source: ['c'], destination: { target: 'a', position: 'tab', index: 0 } })?.root
    ).toEqual({
      type: 'group',
      panels: ['c', 'a', 'b', 'd'],
      active: 'a'
    });
  });

  it('returns the original layout for a valid unchanged tab placement', () => {
    const saved = layout('a', 'b', 'c');
    expect(placePanels({ layout: saved, source: ['b'], destination: { target: 'a', position: 'tab', index: 1 } })).toBe(
      saved
    );
    expect(placePanels({ layout: saved, source: ['b'], destination: { target: 'a', position: 'tab', index: 2 } })).toBe(
      saved
    );
  });

  it('moves a complete ordered group and preserves its active tab', () => {
    const saved = split();
    if (saved.root?.type === 'split') saved.root.children[0] = { ...group('a', 'b'), active: 'b' };
    expect(
      placePanels({ layout: saved, source: ['a', 'b'], destination: { target: 'c', position: 'tab', index: 0 } })
    ).toEqual({
      version: 1,
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [0.3 / 0.8, 0.5 / 0.8],
        children: [{ type: 'group', panels: ['a', 'b', 'c'], active: 'b' }, group('d')]
      },
      closed: []
    });
  });

  it('rejects missing anchors, repeated sources, partial groups, and invalid indices', () => {
    const saved = layout('a', 'b', 'c');
    for (const source of [[], ['missing'], ['a', 'a'], ['a', 'b'], ['c', 'b', 'a']]) {
      expect(
        placePanels({ layout: saved, source: source, destination: { target: 'c', position: 'left' } })
      ).toBeUndefined();
    }
    expect(placePanels({ layout: saved, source: ['a', 'b', 'c'], destination: { target: 'c', position: 'tab' } })).toBe(
      saved
    );
    expect(
      placePanels({ layout: saved, source: ['a'], destination: { target: 'missing', position: 'tab' } })
    ).toBeUndefined();
    expect(
      placePanels({ layout: saved, source: ['a'], destination: { target: 'b', position: 'tab', index: -1 } })
    ).toBeUndefined();
    expect(
      placePanels({ layout: saved, source: ['a'], destination: { target: 'b', position: 'tab', index: 0.5 } })
    ).toBeUndefined();
  });

  it('flattens splits on the same axis and preserves sibling proportions', () => {
    const moved = placePanels({ layout: split(), source: ['b'], destination: { target: 'c', position: 'left' } });
    expect(moved?.root).toEqual({
      type: 'split',
      axis: 'horizontal',
      weights: [0.2, 0.15, 0.15, 0.5],
      children: [group('a'), group('b'), group('c'), group('d')]
    });
  });

  it('retains alternating axes for top and bottom destinations', () => {
    for (const position of ['top', 'bottom'] as const) {
      const moved = placePanels({ layout: split(), source: ['b'], destination: { target: 'c', position } });
      expect(moved?.root?.type).toBe('split');
      if (moved?.root?.type !== 'split') throw new Error('Expected a split');
      expect(moved.root.children[1]).toEqual({
        type: 'split',
        axis: 'vertical',
        weights: [0.5, 0.5],
        children: position === 'top' ? [group('b'), group('c')] : [group('c'), group('b')]
      });
    }
  });

  it('closes the active tab without rewriting saved placement or selection', () => {
    const saved = layout('a', 'b');
    const closed = closePanel(saved, 'a');
    expect(closed).toEqual({ ...saved, closed: ['a'] });
    expect(closed?.root).toBe(saved.root);
    expect(projectLayout(closed!, ['a', 'b']).root).toEqual(group('b'));
    expect(closePanel(saved, 'missing')).toBeUndefined();
    expect(saved).toEqual(layout('a', 'b'));
  });

  it('collapses all-closed groups only in the visible projection and restores their exact preferences', () => {
    const saved = split();
    const closed = closePanel(saved, 'c')!;
    expect(closed.root).toEqual(saved.root);
    expect(projectLayout(closed, ['a', 'b', 'c', 'd']).root).toEqual({
      type: 'split',
      axis: 'horizontal',
      weights: [0.2 / 0.7, 0.5 / 0.7],
      children: [group('a', 'b'), group('d')]
    });
    expect(openPanel(closed, 'c')).toEqual(saved);
    const only = closePanel(layout('a'), 'a')!;
    expect(only.root).toEqual(group('a'));
    expect(projectLayout(only, ['a']).root).toBeNull();
    expect(closePanel(only, 'a')).toBeUndefined();
    expect(openPanel(only, 'a')).toEqual(layout('a'));
    expect(openPanel(saved, 'a')).toBeUndefined();
  });

  it('opens a closed panel and makes it active', () => {
    const saved = { ...layout('a', 'b', 'c'), closed: ['b', 'c'] };

    expect(openAndSelectPanel(saved, 'b')).toEqual({
      ...saved,
      root: { ...group('a', 'b', 'c'), active: 'b' },
      closed: ['c']
    });
  });

  it('reopens a closed panel that is already the saved active panel', () => {
    const saved = { ...layout('a', 'b'), closed: ['a'] };

    expect(openAndSelectPanel(saved, 'a')).toEqual(layout('a', 'b'));
  });

  it('selects an already open inactive panel', () => {
    const saved = layout('a', 'b');

    expect(openAndSelectPanel(saved, 'b')).toEqual({ ...saved, root: { ...group('a', 'b'), active: 'b' } });
  });

  it('returns no layout change when opening the active open panel', () => {
    expect(openAndSelectPanel(layout('a', 'b'), 'a')).toBeUndefined();
  });

  it('moves closed companions with a whole group while a tab move leaves them at their saved source', () => {
    const saved = closePanel(split(), 'b')!;
    const moved = placePanels({ layout: saved, source: ['a', 'b'], destination: { target: 'c', position: 'tab' } })!;
    expect(moved.closed).toEqual(['b']);
    expect(moved.root?.type === 'split' && moved.root.children[0]).toEqual({
      type: 'group',
      panels: ['c', 'a', 'b'],
      active: 'a'
    });
    const tab = placePanels({ layout: saved, source: ['a'], destination: { target: 'c', position: 'tab' } })!;
    expect(tab.root?.type === 'split' && tab.root.children[0]).toEqual(group('b'));
    expect(tab.closed).toEqual(['b']);
    expect(projectLayout(tab, ['a', 'b', 'c', 'd']).root?.type).toBe('split');
    expect(openPanel(tab, 'b')?.root).toEqual(tab.root);
  });

  it('preserves closed-tab ordering and preferred activity while visible tabs reorder', () => {
    const saved = closePanel(layout('a', 'b', 'c', 'd'), 'b')!;
    const moved = placePanels({
      layout: saved,
      source: ['d'],
      destination: { target: 'a', position: 'tab', index: 1 }
    })!;
    expect(moved.root).toEqual(group('a', 'd', 'b', 'c'));
    expect(openPanel(moved, 'b')?.root).toEqual(group('a', 'd', 'b', 'c'));
    expect(saved.root).toEqual(group('a', 'b', 'c', 'd'));
  });

  it('reconciles new identities while retaining missing and closed identities', () => {
    const saved = closePanel(split(), 'a')!;
    const reconciled = reconcilePanels(saved, ['b', 'new', 'new', 'a']);
    expect(reconciled.root?.type === 'split' && reconciled.root.children[0]).toEqual(group('a', 'b', 'new'));
    expect(reconciled.closed).toEqual(['a']);
    expect(reconcilePanels(saved, ['b'])).toBe(saved);
    expect(reconcilePanels(layout(), ['x', 'x', 'y'])).toEqual(layout('x', 'y'));
  });

  it('projects available identities without losing the saved active identity', () => {
    const saved = split();
    expect(projectLayout(saved, ['b', 'd'])).toEqual({
      version: 1,
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [0.2 / 0.7, 0.5 / 0.7],
        children: [group('b'), group('d')]
      },
      closed: []
    });
    expect(saved).toEqual(split());
    expect(projectLayout(saved, [])).toEqual(layout());
    expect(projectLayout(saved, ['d']).root).toEqual(group('d'));
    expect(projectLayout(closePanel(saved, 'a')!, ['a', 'b']).root).toEqual(group('b'));
  });

  it('preserves exact nested normalization weights and serialized field order during projection', () => {
    const saved: WorkspaceLayout = {
      version: 1,
      root: {
        type: 'split',
        axis: 'vertical',
        weights: [2, 3],
        children: [
          { type: 'split', axis: 'horizontal', weights: [1, 4, 1], children: [group('a'), group('b'), group('c')] },
          group('d')
        ]
      },
      closed: []
    };
    const projected = projectLayout(saved, ['a', 'b', 'c', 'd']);
    expect(JSON.stringify(projected)).toBe(
      JSON.stringify({
        version: 1,
        root: {
          type: 'split',
          axis: 'vertical',
          children: [
            {
              type: 'split',
              axis: 'horizontal',
              children: [group('a'), group('b'), group('c')],
              weights: [0.16666666666666669, 0.6666666666666667, 0.16666666666666669]
            },
            group('d')
          ],
          weights: [0.4, 0.6]
        },
        closed: []
      })
    );
  });

  it('returns independent closed-panel arrays for changed and projected snapshots', () => {
    const saved = split();
    const reconciled = reconcilePanels(saved, ['new']);
    const projected = projectLayout(saved, ['a', 'b', 'c', 'd', 'closed']);
    for (const result of [reconciled, projected]) {
      expect(result.closed).not.toBe(saved.closed);
    }
  });
  it('isolates projected and selected groups from frozen authored panel arrays', () => {
    const root = modelSplit('horizontal', [group('a', 'companion'), group('b'), group('dormant')], [2, 3, 5]);
    const saved: WorkspaceLayout = { version: 1, root, closed: ['dormant'] };
    freezeLayoutNode(root);
    Object.freeze(saved.closed);
    Object.freeze(saved);
    const before = JSON.stringify(saved);
    const projected = projectLayout(saved, ['a', 'companion', 'b', 'dormant']);
    const selected = selectPanel(saved, 'companion');
    expect(selected).toBeDefined();
    findGroup(projected.root, 'b')!.panels.push('projected-only');
    findGroup(selected!.root, 'b')!.panels.push('selected-only');
    expect(JSON.stringify(saved)).toBe(before);
    expect(findGroup(selected!.root, 'a')!.active).toBe('companion');
    expect(selected!.closed).toEqual(['dormant']);
  });

  it('keeps placed layouts independent while preserving dormant groups', () => {
    const root = modelSplit(
      'horizontal',
      [group('a', 'companion'), modelSplit('vertical', [group('b'), group('dormant')], [3, 7]), group('c')],
      [2, 3, 5]
    );
    const saved: WorkspaceLayout = { version: 1, root, closed: ['dormant'] };
    freezeLayoutNode(root);
    Object.freeze(saved.closed);
    Object.freeze(saved);
    const before = JSON.stringify(saved);
    const placed = placePanels({
      layout: saved,
      source: ['companion'],
      destination: { target: 'b', position: 'left' }
    });
    expect(placed).toBeDefined();
    expect(placed).not.toBe(saved);
    const untouched = findGroup(placed!.root, 'c')!;
    expect(untouched).not.toBe(findGroup(root, 'c'));
    untouched.panels.push('placed-only');
    expect(findGroup(placed!.root, 'dormant')).toBeDefined();
    expect(placed!.closed).toEqual(['dormant']);
    expect(JSON.stringify(saved)).toBe(before);
  });
});

describe('workspace detached projection', () => {
  it('detaches a source once while preserving latent identities and saved state', () => {
    const saved: WorkspaceLayout = {
      version: 1,
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [0.2, 0.3, 0.5],
        children: [group('moving'), group('b'), group('latent')]
      },
      closed: ['latent']
    };
    const original = JSON.stringify(saved);
    expect(createDetachedLayout(saved, ['moving'])).toEqual({
      ...saved,
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [0.3 / 0.8, 0.5 / 0.8],
        children: [group('b'), group('latent')]
      }
    });
    expect(JSON.stringify(saved)).toBe(original);
  });

  it('collapses an entire source group including unavailable members', () => {
    const saved: WorkspaceLayout = {
      version: 1,
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [0.5, 0.5],
        children: [group('moving', 'missing'), group('b', 'latent')]
      },
      closed: []
    };
    expect(createDetachedLayout(saved, ['moving', 'missing']).root).toEqual(group('b', 'latent'));
    expect(createDetachedLayout({ ...saved, root: group('moving') }, ['moving']).root).toBeNull();
  });

  it('selects the first remaining body when an active source tab is detached', () => {
    const saved: WorkspaceLayout = { version: 1, root: group('moving', 'b', 'c'), closed: [] };
    expect(createDetachedLayout(saved, ['moving']).root).toEqual(group('b', 'c'));
  });
});
