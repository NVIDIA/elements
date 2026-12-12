// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getPanelIds, getSplitSide } from '../model/layout.utils.js';
import { findGroup, isValidInsertionIndex, projectLayout } from '../model/operations.utils.js';

import type { WorkspacePlacementIntent } from './placement.types.js';

import type {
  WorkspaceLayout,
  WorkspaceNode,
  WorkspacePlacement,
  WorkspaceSide,
  WorkspaceSplit
} from '../../workspace.types.js';

/** Resolves panel IDs to placement operations without exposing region paths. */
export function resolveWorkspacePlacement(input: {
  layout?: WorkspaceLayout;
  available: string[];
  anchor: string;
  placement: unknown;
}): { source: string[]; intent: WorkspacePlacementIntent } | undefined {
  const { layout, available, anchor, placement } = input;
  if (!layout || !isWorkspacePlacement(placement)) return undefined;

  const source = resolvePlacementSource({ layout, available, anchor, mode: placement.source });
  if (!source) return undefined;

  const visibleRoot = projectLayout(layout, available).root;
  const intent = resolvePlacementIntent({ visibleRoot, anchor, source, placement });
  if (!intent) return undefined;

  return { source, intent };
}

function isWorkspacePlacement(value: unknown): value is WorkspacePlacement {
  if (!isRecord(value) || !isValidSource(value.source)) return false;
  switch (value.operation) {
    case 'split':
      return hasUnscopedTarget(value) && isWorkspaceSide(value.position);
    case 'join':
      return hasValidJoinFields(value);
    case 'reorder':
      return hasValidReorderFields(value);
    case 'insert':
      return hasValidInsertionFields(value);
    default:
      return false;
  }
}

function isValidSource(value: unknown) {
  return value === undefined || value === 'panel' || value === 'group';
}

function hasValidJoinFields(value: Record<string, unknown>) {
  const index = value.index;
  return (
    hasUnscopedTarget(value) && (index === undefined || (typeof index === 'number' && isValidInsertionIndex(index)))
  );
}

function hasValidReorderFields(value: Record<string, unknown>) {
  return hasUnscopedTarget(value) && (value.position === 'before' || value.position === 'after');
}

function hasValidInsertionFields(value: Record<string, unknown>) {
  return (
    isWorkspaceSide(value.position) &&
    ((value.scope === 'workspace' && value.target === undefined) ||
      (value.scope === 'arrangement' && isNonemptyString(value.target)))
  );
}

function hasUnscopedTarget(value: Record<string, unknown>) {
  return value.scope === undefined && isNonemptyString(value.target);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonemptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isWorkspaceSide(value: unknown): value is WorkspaceSide {
  return value === 'left' || value === 'right' || value === 'top' || value === 'bottom';
}

function resolvePlacementSource({
  layout,
  available,
  anchor,
  mode
}: {
  layout: WorkspaceLayout;
  available: string[];
  anchor: string;
  mode: WorkspacePlacement['source'];
}): string[] | undefined {
  if (!available.includes(anchor) || layout.closed.includes(anchor)) return undefined;
  const group = findGroup(layout.root, anchor);
  if (!group) return undefined;

  return mode === 'group' ? [...group.panels] : [anchor];
}

function resolvePlacementIntent({
  visibleRoot,
  anchor,
  source,
  placement
}: {
  visibleRoot: WorkspaceNode | null;
  anchor: string;
  source: string[];
  placement: WorkspacePlacement;
}): WorkspacePlacementIntent | undefined {
  if (placement.operation === 'insert' && placement.scope === 'workspace') {
    return resolveWorkspaceInsertion(visibleRoot, source, placement.position);
  }

  const target = placement.target;
  if (!findGroup(visibleRoot, target)) return undefined;

  switch (placement.operation) {
    case 'split':
      if (source.includes(target)) return undefined;

      return { kind: 'split', destination: { target, position: placement.position } };
    case 'join':
      return { kind: 'tab', destination: { target, position: 'tab', index: placement.index } };
    case 'reorder':
      return resolvePeerReorder({ visibleRoot, anchor, target, position: placement.position });
    case 'insert':
      return resolveArrangementInsertion(visibleRoot, target, placement.position);
  }
}

function resolvePeerReorder({
  visibleRoot,
  anchor,
  target,
  position
}: {
  visibleRoot: WorkspaceNode | null;
  anchor: string;
  target: string;
  position: 'before' | 'after';
}): WorkspacePlacementIntent | undefined {
  const parent = findParentSplit(visibleRoot, anchor);
  if (!parent) return undefined;
  const targetIndex = parent.split.children.findIndex(child => findGroup(child, target) !== undefined);
  if (targetIndex < 0 || targetIndex === parent.childIndex) return undefined;

  const side = getSplitSide(parent.split.axis, position);
  return { kind: 'order', destination: { target, region: `${parent.path}.${targetIndex}`, position: side } };
}

function resolveArrangementInsertion(
  visibleRoot: WorkspaceNode | null,
  target: string,
  position: WorkspaceSide
): WorkspacePlacementIntent | undefined {
  const parent = findParentSplit(visibleRoot, target);
  if (!parent) return undefined;

  return { kind: 'insert', destination: { target, region: parent.path, position } };
}

function resolveWorkspaceInsertion(
  visibleRoot: WorkspaceNode | null,
  source: string[],
  position: WorkspaceSide
): WorkspacePlacementIntent | undefined {
  const target = getPanelIds(visibleRoot).find(id => !source.includes(id));
  if (!target) return undefined;

  return { kind: 'insert', destination: { target, region: 'root', position } };
}

function findParentSplit(
  node: WorkspaceNode | null,
  id: string,
  path = 'root'
): { split: WorkspaceSplit; path: string; childIndex: number } | undefined {
  if (node?.type !== 'split') return undefined;
  for (const [childIndex, child] of node.children.entries()) {
    if (child.type === 'group') {
      if (child.panels.includes(id)) return { split: node, path, childIndex };
      continue;
    }
    const parent = findParentSplit(child, id, `${path}.${childIndex}`);
    if (parent) return parent;
  }
  return undefined;
}
