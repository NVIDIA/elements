// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Rect } from '@nvidia-elements/core/internal';

import { allocateWorkspace } from '../geometry/allocation.utils.js';
import { decidePlacement, decidePointerPlacement } from './placement-decision.utils.js';
import { getPanelIds } from '../model/layout.utils.js';
import { createDetachedLayout } from '../model/operations.utils.js';
import { planWorkspacePlacement } from '../placement/planner.utils.js';
import { WorkspaceEvaluation } from '../evaluation.utils.js';

import type { WorkspaceDragPreview, WorkspaceDropIntent } from './drag-preview.utils.js';
import type { WorkspacePlacementCatalog } from '../evaluation.utils.js';

import type { WorkspaceLayout } from '../../workspace.types.js';

import '../../define.js';

afterEach(() => vi.restoreAllMocks());

const makeGroup = (id: string) => ({ type: 'group' as const, panels: [id], active: id });
const currentLayout: WorkspaceLayout = {
  version: 1,
  closed: [],
  root: {
    type: 'split',
    axis: 'horizontal',
    weights: [1, 1, 1],
    children: [makeGroup('a'), makeGroup('b'), makeGroup('c')]
  }
};

const bounds = { x: 0, y: 0, width: 900, height: 300 };

const available = ['a', 'b', 'c'];
const allocate = (layout: WorkspaceLayout) =>
  allocateWorkspace({
    gap: 6,
    root: layout.root,
    rect: bounds,
    minimum: () => ({ width: 0, height: 0 }),
    policy: 'stop'
  });

function createCatalog(layout: WorkspaceLayout, options: { source: string[]; bounds: Rect }) {
  const { source, bounds: frame } = options;
  const host = document.createElement('div');
  vi.spyOn(host, 'getBoundingClientRect').mockReturnValue(new DOMRect(frame.x, frame.y, frame.width, frame.height));
  const evaluation = new WorkspaceEvaluation(host, {
    panels: getPanelIds(layout.root).map(id => {
      const panel = document.createElement('nve-workspace-panel');
      panel.id = id;
      return panel;
    }),
    layout,
    source,
    measurements: { ...frame, gap: 6, headerHeight: 0, gripWidth: 0, actionWidth: 0, tabWidth: 0, tabMinWidth: 0 },
    policy: 'stop',
    strip: () => null
  });
  return (value: WorkspaceLayout) => evaluation.targetCatalog(source, evaluation.geometry(value)).regions;
}

function input(source: string, reserved: boolean) {
  const catalog = allocate(currentLayout);
  const sourceReservation = reserved
    ? catalog.groups.find(group => group.group.panels.includes(source))!.rect
    : undefined;
  const preview: WorkspaceDragPreview = reserved
    ? {
        source: [source],
        phase: 'detached',
        blocked: false,
        allocation: 'reserved',
        layout: currentLayout,
        intent: {
          kind: 'order',
          destination: { target: source === 'c' ? 'b' : 'c', position: source === 'c' ? 'right' : 'left' }
        },
        cue: { kind: 'group', rect: sourceReservation! }
      }
    : {
        source: [source],
        phase: 'detached',
        blocked: false,
        allocation: 'overlay',
        intent: { kind: 'split', destination: { target: 'a', position: 'bottom' } },
        cue: { kind: 'group', rect: bounds }
      };
  const regionCatalog = createCatalog(currentLayout, { source: [source], bounds });
  const detached = createDetachedLayout(currentLayout, [source]);
  const regions = regionCatalog(detached);
  const orderingRegions = regionCatalog(reserved ? currentLayout : detached);
  return {
    gap: 6,
    source: [source],
    currentLayout,
    available,
    regions,
    orderingRegions,
    sourceReservation,
    preview,
    bounds,

    header: false,
    point: { x: 0, y: 150 },
    local: preview.intent
  };
}

describe('workspace content drop directions', () => {
  function splitPosition(x: number, y: number, target: { rect: Rect; headerHeight: number }) {
    const result = decidePointerPlacement({
      placement: {
        targets: [{ ...target, panels: ['b'], tabs: [] }],
        regions: [],
        bounds: target.rect
      },
      canonicalRoot: null,
      currentLayout: { version: 1, root: null, closed: [] },
      source: ['a'],
      point: { x, y },
      heldIntent: { kind: 'invalid' },
      groupable: true,
      gap: 6,
      available: ['a', 'b']
    });
    return result.intent?.kind === 'split' ? result.intent.destination.position : undefined;
  }

  const contentRect = { x: 10, y: 20, width: 400, height: 236 };

  it('uses directional splits throughout the content, including its center region', () => {
    expect(splitPosition(180, 156, { rect: contentRect, headerHeight: 36 })).toBe('left');
    expect(splitPosition(240, 156, { rect: contentRect, headerHeight: 36 })).toBe('right');
    expect(splitPosition(210, 136, { rect: contentRect, headerHeight: 36 })).toBe('top');
    expect(splitPosition(210, 176, { rect: contentRect, headerHeight: 36 })).toBe('bottom');
  });

  it('normalizes distance by content dimensions for wide and short groups', () => {
    expect(splitPosition(210, 110, { rect: contentRect, headerHeight: 36 })).toBe('top');
    expect(splitPosition(230, 190, { rect: contentRect, headerHeight: 36 })).toBe('bottom');
    expect(splitPosition(40, 170, { rect: contentRect, headerHeight: 36 })).toBe('left');
  });

  it('keeps all four directions available above a short group minimum', () => {
    const short = { x: 0, y: 0, width: 400, height: 100 };
    expect(splitPosition(200, 45, { rect: short, headerHeight: 36 })).toBe('top');
    expect(splitPosition(200, 90, { rect: short, headerHeight: 36 })).toBe('bottom');
    expect(splitPosition(30, 68, { rect: short, headerHeight: 36 })).toBe('left');
    expect(splitPosition(370, 68, { rect: short, headerHeight: 36 })).toBe('right');
  });
});

describe('pointer placement decisions', () => {
  const rect = { x: 0, y: 0, width: 200, height: 200 };
  const target = {
    panels: ['b', 'c'],
    rect,
    headerHeight: 30,
    tabs: [{ id: 'c', rect: { x: 0, y: 0, width: 100, height: 30 } }]
  };
  const canonicalRoot = { type: 'group' as const, panels: ['a', 'b', 'c'], active: 'a' };
  const heldIntent: WorkspaceDropIntent = { kind: 'split', destination: { target: 'c', position: 'bottom' } };

  function decision(placement: Partial<WorkspacePlacementCatalog>, groupable = true, held = heldIntent) {
    return decidePointerPlacement({
      placement: { targets: [], regions: [], bounds: rect, ...placement },
      canonicalRoot,
      currentLayout: { version: 1, root: null, closed: [] },
      source: ['a'],
      point: { x: 40, y: 15 },
      heldIntent: held,
      groupable,
      gap: 6,
      available
    });
  }

  it('uses saved group order for header insertion rather than displayed tab order', () => {
    expect(decision({ headerTarget: target }).intent).toEqual({
      kind: 'tab',
      destination: { target: 'b', position: 'tab', index: 2 }
    });
  });

  it('allows reordering within an existing group when grouping is disabled', () => {
    expect(decision({ headerTarget: target }, false).intent?.kind).toBe('tab');
  });

  it('rejects joining another group when grouping is disabled', () => {
    const result = decidePointerPlacement({
      placement: { targets: [], regions: [], bounds: rect, headerTarget: target },
      canonicalRoot: currentLayout.root,
      currentLayout: { version: 1, root: null, closed: [] },
      source: ['a'],
      point: { x: 40, y: 15 },
      heldIntent,
      groupable: false,
      gap: 6,
      available
    });
    expect(result.intent).toBeUndefined();
  });

  it('retains the session intent over a reserved body', () => {
    expect(decision({ targets: [target], reservationHit: 'group' }).intent).toBe(heldIntent);
  });

  it('retains a tab intent over its reserved header position', () => {
    const held: WorkspaceDropIntent = { kind: 'tab', destination: { target: 'c', position: 'tab', index: 2 } };
    expect(decision({ headerTarget: target, reservationHit: 'tab' }, true, held).intent).toBe(held);
  });

  it('selects a content split when the pointer is outside headers', () => {
    expect(decision({ targets: [target] }).intent).toEqual({
      kind: 'split',
      destination: { target: 'b', position: 'top' }
    });
  });
});

describe('workspace unified placement decisions', () => {
  it('gives a receiving endcap priority over its header while leaving the header interior available for joining', () => {
    const layout: WorkspaceLayout = {
      version: 1,
      closed: [],
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [0.4, 0.6],
        children: [
          { type: 'group', panels: ['a', 'companion'], active: 'a' },
          { type: 'split', axis: 'vertical', weights: [0.5, 0.5], children: [makeGroup('b'), makeGroup('c')] }
        ]
      }
    };
    const frame = { x: 0, y: 0, width: 600, height: 300 };
    const source = ['companion'];
    const catalog = createCatalog(layout, { source, bounds: frame });
    const query = {
      gap: 6,
      currentLayout: layout,
      source,
      available: ['a', 'companion', 'b', 'c'],
      regions: catalog(createDetachedLayout(layout, source)),
      bounds: frame,
      header: true,
      headers: [{ ...frame, height: 40 }],
      local: { kind: 'tab' as const, destination: { target: 'b', position: 'tab' as const } }
    };

    expect(decidePlacement({ ...query, point: { x: 500, y: 12 } }).intent?.kind).toBe('insert');
    expect(decidePlacement({ ...query, point: { x: 500, y: 24 } }).intent?.kind).toBe('tab');
  });

  it('uses retained group membership for peer ordering eligibility while geometry omits closed members', () => {
    const evaluation = input('a', false);
    const grouped: WorkspaceLayout = {
      ...currentLayout,
      closed: ['dormant'],
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [1, 1, 1],
        children: [{ type: 'group', panels: ['dormant', 'a'], active: 'a' }, makeGroup('b'), makeGroup('c')]
      }
    };
    const base = {
      ...evaluation,
      currentLayout: grouped,
      available: [...available, 'dormant'],
      point: { x: 3, y: 150 }
    };
    expect(decidePlacement({ ...base, gap: 6, source: ['dormant', 'a'] }).intent?.kind).toBe('order');
    expect(decidePlacement({ ...base, gap: 6, source: ['a'] }).intent?.kind).toBe('insert');
  });

  it('uses the actual original C reservation at its shared seam and ignores an underlying prospective header', () => {
    const evaluation = input('c', true);
    const decision = decidePlacement({ ...evaluation, point: { x: 601, y: 150 } });
    expect(decision.intent?.kind).toBe('order');
    expect(decision.hint).toBeUndefined();
    const owned = decidePlacement({
      ...evaluation,
      point: { x: 750, y: 20 },
      local: { kind: 'tab', destination: { target: 'b', position: 'tab' } },
      header: true
    });
    expect(owned.intent).toEqual(evaluation.preview.intent);
  });

  it('uses resized exploration gaps instead of original seams after a split is selected', () => {
    const evaluation = input('b', false);
    const phantom = decidePlacement({ ...evaluation, point: { x: 299, y: 150 } });
    expect(phantom.intent?.kind).toBe('split');
    expect(phantom.hint).toBeUndefined();
    const approach = decidePlacement({ ...evaluation, point: { x: 432, y: 150 } });
    expect(approach.hint?.rect).toEqual({ x: 444, y: 0, width: 12, height: 300 });
    expect(decidePlacement({ ...evaluation, point: { x: 450, y: 150 } }).intent?.kind).toBe('order');
  });

  it('keeps the selected visible source reservation stable, then allows prospective split exit', () => {
    const evaluation = input('b', true);
    expect(
      decidePlacement({
        ...evaluation,
        point: { x: 450, y: 150 },
        local: { kind: 'split', destination: { target: 'a', position: 'right' } }
      }).intent
    ).toEqual(evaluation.preview.intent);
    expect(
      decidePlacement({
        ...evaluation,
        point: { x: 750, y: 150 },
        local: { kind: 'split', destination: { target: 'c', position: 'left' } }
      }).intent?.kind
    ).toBe('split');
  });
});

describe('workspace reserved group hints', () => {
  function createInputs() {
    const base = input('b', false);
    const layout: WorkspaceLayout = {
      ...currentLayout,
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [1, 1, 1],
        children: [makeGroup('b'), makeGroup('a'), makeGroup('c')]
      }
    };
    const preview: WorkspaceDragPreview = {
      phase: 'detached',
      source: ['b'],
      blocked: false,
      allocation: 'reserved',
      layout,
      intent: { kind: 'order', destination: { target: 'a', position: 'left' } },
      cue: { kind: 'group', rect: { x: 430, y: 0, width: 40, height: 300 } }
    };
    return { ...base, preview, sourceReservation: preview.cue.rect, point: { x: 432, y: 150 } };
  }

  it.each([false, true])(
    'hints an eligible enclosing edge from a computed hero reservation, transposed %s',
    transpose => {
      const mainAxis = transpose ? 'vertical' : 'horizontal';
      const crossAxis = transpose ? 'horizontal' : 'vertical';
      const layout: WorkspaceLayout = {
        version: 1,
        closed: [],
        root: {
          type: 'split',
          axis: mainAxis,
          weights: [1, 4],
          children: [
            makeGroup('outline'),
            {
              type: 'split',
              axis: crossAxis,
              weights: [3, 2],
              children: [
                {
                  type: 'split',
                  axis: mainAxis,
                  weights: [3, 2],
                  children: [makeGroup('editor'), makeGroup('preview')]
                },
                { type: 'group', panels: ['notes', 'activity', 'tasks'], active: 'notes' }
              ]
            }
          ]
        }
      };
      const frame = transpose ? { x: 0, y: 0, width: 930, height: 860 } : { x: 0, y: 0, width: 860, height: 930 };
      const source = ['preview'];
      const visible = ['outline', 'editor', 'preview', 'notes', 'activity', 'tasks'];
      const destination = {
        target: 'editor',
        region: 'root.1',
        position: transpose ? ('top' as const) : ('left' as const)
      };
      const plan = planWorkspacePlacement({ layout, source, destination, operation: 'insert', available: visible })!;
      const allocation = (value: WorkspaceLayout) =>
        allocateWorkspace({
          gap: 6,
          root: value.root,
          rect: frame,
          minimum: () => ({ width: 0, height: 0 }),
          policy: 'stop'
        });
      const reserved = allocation(plan.layout);
      const catalog = createCatalog(layout, { source, bounds: frame });
      const sourceReservation = reserved.groups.find(item => item.group.panels.includes('preview'))!.rect;
      const preview: WorkspaceDragPreview = {
        phase: 'detached',
        source,
        blocked: false,
        allocation: 'reserved',
        layout: plan.layout,
        intent: { kind: 'insert', destination },
        cue: { kind: 'group', rect: sourceReservation }
      };
      const base = {
        gap: 6,
        currentLayout: layout,
        source,
        available: visible,
        bounds: frame,
        regions: catalog(createDetachedLayout(layout, source)),
        orderingRegions: catalog(plan.layout),
        sourceReservation,
        local: preview.intent,
        header: false,
        point: transpose ? { x: 20, y: 190 } : { x: 190, y: 20 }
      };
      const unreserved = decidePlacement(base);
      const result = decidePlacement({ ...base, preview });
      expect(unreserved.hint?.owner).toBe('root.1.0');
      expect(result.hint?.owner).toBe('root.1');
      expect(result.hint!.destination.position).toBe(transpose ? 'left' : 'top');
      expect(Math.min(result.hint!.rect.width, result.hint!.rect.height)).toBe(12);
      expect(result.acquisition).toEqual(unreserved.acquisition);
      expect(result.intent).toEqual(unreserved.intent);
    }
  );

  it('hides a fully interior painted cue without changing its acquired placement', () => {
    const base = createInputs();
    const near = decidePlacement(base);
    expect(near.hint).toBeUndefined();
    expect(near.intent).toEqual(base.preview.intent);
    const hit = decidePlacement({ ...base, point: { x: 450, y: 150 } });
    const unreserved = decidePlacement({ ...input('b', false), point: { x: 450, y: 150 } });
    expect(hit.acquisition).toEqual(unreserved.acquisition);
    expect(hit.intent).toEqual(unreserved.intent);
    expect(hit.hint).toBeUndefined();
  });

  it.each([
    { name: 'normal leading edge', sourceReservation: { x: 444, y: 0, width: 30, height: 300 } },
    { name: 'normal trailing edge', sourceReservation: { x: 430, y: 0, width: 26, height: 300 } },
    { name: 'crossing cue', sourceReservation: { x: 448, y: 0, width: 30, height: 300 } },
    { name: 'partially overlapping cue', sourceReservation: { x: 430, y: 0, width: 20, height: 300 } },
    { name: 'tangential overflow', sourceReservation: { x: 430, y: 5, width: 40, height: 290 } }
  ])('retains a cue at the $name of occupied space', ({ sourceReservation }) => {
    const result = decidePlacement({ ...createInputs(), sourceReservation });
    expect(result.hint?.rect).toMatchObject({ y: 0, width: 12, height: 300 });
  });

  it('uses exact fractional interior containment without a tolerance', () => {
    expect(
      decidePlacement({ ...createInputs(), sourceReservation: { x: 443.875, y: 0, width: 12.25, height: 300 } }).hint
    ).toBeUndefined();
    expect(
      decidePlacement({ ...createInputs(), sourceReservation: { x: 444, y: 0, width: 12.125, height: 300 } }).hint
    ).toBeDefined();
  });

  it('compares clipped paint and occupancy in the same scrolled client coordinate space', () => {
    const base = createInputs();
    const shift = (rect: Rect): Rect => ({ ...rect, x: rect.x + 101.25, y: rect.y - 77.5 });
    const result = decidePlacement({
      ...base,
      bounds: { x: 101.25, y: 27.5, width: 900, height: 200 },
      point: { x: base.point.x + 101.25, y: base.point.y - 77.5 },
      sourceReservation: shift(base.sourceReservation),
      regions: base.regions.map(region => ({ ...region, rect: shift(region.rect) })),
      orderingRegions: base.orderingRegions.map(region => ({ ...region, rect: shift(region.rect) }))
    });
    expect(result.hint).toBeUndefined();
    expect(result.intent).toEqual(base.preview.intent);
  });

  it('retains hints for split overlays, joined tab reservations, and blocked previews', () => {
    const base = createInputs();
    const overlay: WorkspaceDragPreview = {
      ...base.preview,
      allocation: 'overlay',
      intent: { kind: 'split', destination: { target: 'a', position: 'bottom' } }
    };
    const joined: WorkspaceDragPreview = {
      ...base.preview,
      cue: { kind: 'tab', rect: base.sourceReservation },
      intent: { kind: 'tab', destination: { target: 'a', position: 'tab' } }
    };
    expect(decidePlacement({ ...base, preview: overlay }).hint).toBeDefined();
    expect(decidePlacement({ ...base, preview: joined }).hint).toBeDefined();
    expect(decidePlacement({ ...base, preview: { ...base.preview, blocked: true } }).hint).toBeDefined();
  });
});

describe('workspace identified scoped offers', () => {
  it.each([
    { source: 'b', side: 'top' as const, target: 'c', y: 12 },
    { source: 'd', side: 'bottom' as const, target: 'c', y: 468 }
  ])('hints the workspace $side edge while retaining the selected column endcap', ({ source, side, target, y }) => {
    const layout: WorkspaceLayout = {
      version: 1,
      closed: [],
      root: {
        type: 'split',
        axis: 'horizontal',
        weights: [2, 3],
        children: [
          makeGroup('a'),
          {
            type: 'split',
            axis: 'vertical',
            weights: [2, 3, 5],
            children: [makeGroup('b'), makeGroup('c'), makeGroup('d')]
          }
        ]
      }
    };
    const frame = { x: 0, y: 0, width: 900, height: 480 };
    const visible = ['a', 'b', 'c', 'd'];
    const allocation = (value: WorkspaceLayout) =>
      allocateWorkspace({
        gap: 6,
        root: value.root,
        rect: frame,
        minimum: () => ({ width: 0, height: 0 }),
        policy: 'stop'
      });
    const currentAllocation = allocation(layout);
    const catalog = createCatalog(layout, { source: [source], bounds: frame });
    const intent = { kind: 'order' as const, destination: { target, position: side } };
    const sourceReservation = currentAllocation.groups.find(group => group.group.panels.includes(source))!.rect;
    const preview: WorkspaceDragPreview = {
      phase: 'detached',
      source: [source],
      blocked: false,
      allocation: 'reserved',
      layout,
      intent,
      cue: { kind: 'group', rect: sourceReservation }
    };
    const decision = decidePlacement({
      gap: 6,
      currentLayout: layout,
      source: [source],
      available: visible,
      bounds: frame,
      regions: catalog(createDetachedLayout(layout, [source])),
      orderingRegions: catalog(layout),
      sourceReservation,
      preview,
      local: intent,
      header: side === 'top',
      point: { x: 700, y }
    });
    expect(decision.intent?.kind).toBe('order');
    expect(decision.hint?.owner).toBe('root');
    expect(decision.hint?.destination.position).toBe(side);
    expect(decision.hint?.rect).toEqual({ x: 0, y: side === 'top' ? 0 : 474, width: 900, height: 6 });
  });

  describe.each([false, true])('nested scope decisions, transposed %s', transpose => {
    function createInputs() {
      const layout: WorkspaceLayout = {
        version: 1,
        closed: [],
        root: {
          type: 'split',
          axis: transpose ? 'vertical' : 'horizontal',
          weights: [1, 1],
          children: [
            { type: 'group', panels: ['a', 'companion'], active: 'a' },
            {
              type: 'split',
              axis: transpose ? 'horizontal' : 'vertical',
              weights: [1, 4],
              children: [makeGroup('b'), makeGroup('c')]
            }
          ]
        }
      };
      const visible = ['a', 'companion', 'b', 'c'];
      const frame = { x: 0, y: 0, width: 900, height: 360 };
      const allocation = (candidate: WorkspaceLayout) =>
        allocateWorkspace({
          gap: 6,
          root: candidate.root,
          rect: frame,
          minimum: () => ({ width: 0, height: 0 }),
          policy: 'stop'
        });
      const catalog = createCatalog(layout, { source: ['b'], bounds: frame });
      const regions = catalog(createDetachedLayout(layout, ['b']));
      const base = {
        currentLayout: layout,
        available: visible,
        source: ['b'],
        regions,
        orderingRegions: regions,
        bounds: frame,
        header: false,

        local: {
          kind: 'split' as const,
          destination: { target: 'c', position: transpose ? ('right' as const) : ('bottom' as const) }
        }
      };
      const localPoint = transpose ? { x: 886, y: 270 } : { x: 690, y: 346 };
      const outerPoint = transpose ? { x: 894, y: 270 } : { x: 690, y: 354 };
      return { allocation, catalog, base, frame, localPoint, outerPoint };
    }

    function reservedPreview(
      placement: ReturnType<typeof decidePlacement>,
      frame: typeof bounds
    ): WorkspaceDragPreview {
      const preview: WorkspaceDragPreview = {
        phase: 'detached',
        source: ['b'],
        blocked: false,
        allocation: 'reserved',
        layout: placement.hint!.plan.layout,
        intent: placement.intent!,
        cue: { kind: 'group', rect: frame }
      };
      return preview;
    }

    it('distinguishes local ordering from whole-arrangement insertion', () => {
      const { base, localPoint, outerPoint, frame } = createInputs();
      const local = decidePlacement({ ...base, gap: 6, point: localPoint });
      const outer = decidePlacement({ ...base, gap: 6, point: outerPoint });
      expect(local.intent?.kind).toBe('order');
      expect(outer.intent?.kind).toBe('insert');
      expect(local.hint!.insertion.key).not.toBe(outer.hint!.insertion.key);
      expect(local.hint!.plan.kind).toBe('reorder');
      expect(outer.hint!.plan.kind).toBe('insert');
      expect(local.hint!.insertion.members).toEqual(['c']);
      expect(outer.hint!.insertion.members).toEqual(['a', 'companion', 'c']);
      expect(local.hint!.insertion.index).toBe(1);
      expect(outer.hint!.insertion.index).toBe(1);
      const tangent = transpose ? 'height' : 'width';
      expect(outer.hint!.rect[tangent]).toBe(frame[tangent]);
      expect(local.hint!.rect[tangent]).toBeLessThan(frame[tangent]);
    });

    it('preserves offer priority for equally near insertion hints', () => {
      const { base } = createInputs();
      const receiving = base.regions.find(region => region.node.type === 'group' && region.node.panels.includes('c'))!;
      const point = transpose
        ? { x: receiving.rect.x + 23, y: receiving.rect.y + 17 }
        : { x: receiving.rect.x + 17, y: receiving.rect.y + 23 };
      const tied = decidePlacement({ ...base, gap: 6, point });
      expect(tied.acquisition).toBeUndefined();
      expect(tied.hint?.destination).toEqual({
        target: 'c',
        region: transpose ? 'root.1' : 'root.1.1',
        position: 'top'
      });
      const nearerLeft = decidePlacement({ ...base, gap: 6, point: { ...point, y: point.y + 0.5 } });
      expect(nearerLeft.hint?.destination).toEqual({
        target: 'c',
        region: transpose ? 'root.1.1' : 'root.1',
        position: 'left'
      });
    });

    it('keeps the local scope reachable after either scope reserves space', () => {
      const { allocation, catalog, base, localPoint, outerPoint } = createInputs();
      const local = decidePlacement({ ...base, gap: 6, point: localPoint });
      const outer = decidePlacement({ ...base, gap: 6, point: outerPoint });
      [outer.hint!, local.hint!].forEach(offer => {
        const reserved = allocation(offer.plan.layout);
        const orderingRegions = catalog(offer.plan.layout);
        const sourceReservation = reserved.groups.find(group => group.group.panels.includes('b'))!.rect;
        for (const offset of [-1, 0, 1]) {
          const point = transpose
            ? { ...localPoint, x: localPoint.x + offset }
            : { ...localPoint, y: localPoint.y + offset };
          const acquired = decidePlacement({ ...base, gap: 6, orderingRegions, sourceReservation, point });
          expect(acquired.intent).toEqual(local.intent);
          expect(acquired.hint?.insertion.key).toBe(local.hint!.insertion.key);
        }
      });
    });

    it('lets the outer edge override the current local reservation', () => {
      const { base, frame, localPoint, outerPoint } = createInputs();
      const local = decidePlacement({ ...base, gap: 6, point: localPoint });
      const outer = decidePlacement({ ...base, gap: 6, point: outerPoint });
      const preview = reservedPreview(local, frame);
      const override = decidePlacement({ ...base, gap: 6, preview, sourceReservation: frame, point: outerPoint });
      expect(override.intent?.kind).toBe('insert');
      expect(override.hint!.insertion.key).toBe(outer.hint!.insertion.key);
    });

    it('suppresses the hint for an already selected outer insertion', () => {
      const { base, frame, localPoint, outerPoint } = createInputs();
      const local = decidePlacement({ ...base, gap: 6, point: localPoint });
      const outer = decidePlacement({ ...base, gap: 6, point: outerPoint });
      const preview = reservedPreview(local, frame);
      const selected = decidePlacement({
        gap: 6,
        ...base,
        preview: { ...preview, layout: outer.hint!.plan.layout, intent: outer.intent! },
        sourceReservation: frame,
        point: outerPoint
      });
      expect(selected.hint).toBeUndefined();
    });

    it('suppresses the hint for a blocked outer insertion', () => {
      const { base, frame, outerPoint } = createInputs();
      const outer = decidePlacement({ ...base, gap: 6, point: outerPoint });
      const blocked: WorkspaceDragPreview = {
        phase: 'detached',
        source: ['b'],
        blocked: true,
        allocation: 'overlay',
        intent: outer.intent!,
        cue: { kind: 'group', rect: frame }
      };
      expect(decidePlacement({ ...base, gap: 6, preview: blocked, point: outerPoint }).hint).toBeUndefined();
    });
  });

  it('does not acquire a group insertion from outside an identified painted target', () => {
    const evaluation = input('b', false);
    const result = decidePlacement({
      ...evaluation,

      point: { x: 200, y: 150 },
      local: { kind: 'split', destination: { target: 'a', position: 'bottom' } }
    });
    expect(result.intent?.kind).toBe('split');
    expect(result.hint).toBeUndefined();
  });
});
