// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getPanelIds, getSplitSide } from '../model/layout.utils.js';
import { createDetachedLayout, projectLayout } from '../model/operations.utils.js';
import { findDeepestProjectionCarrier, rebaseProjectedSplit, sameProjectionShape } from '../model/projection.utils.js';
import { findWorkspaceRegion, placeRegion } from './region.utils.js';

import type { WorkspaceDestination } from '../model/operations.utils.js';
import type { WorkspaceLayoutProjector } from '../model/projection.utils.js';
import type { WorkspacePlacementPlan, WorkspacePlacementPlanner } from './planner.utils.js';
import type { WorkspacePlacementSession } from './session.utils.js';

import type { WorkspaceLayout, WorkspaceNode, WorkspaceSplit } from '../../workspace.types.js';

interface InsertionInput {
  layout: WorkspaceLayout;
  source: string[];
  destination: WorkspaceDestination;
  available: string[];
  projectLayout?: WorkspaceLayoutProjector;
}

export interface GroupInsertionInputs {
  readonly plan: Pick<WorkspacePlacementPlan, 'layout'>;
  readonly source: string[];
  readonly available: string[];
  readonly projectLayout?: WorkspaceLayoutProjector;
  readonly placementSession?: WorkspacePlacementSession;
  readonly planPlacement?: WorkspacePlacementPlanner;
}

export interface GroupInsertion {
  axis: WorkspaceSplit['axis'];
  index: number;
  members: string[];
  previous?: string[];
  next?: string[];
  key: string;
}

export function getGroupInsertion(input: GroupInsertionInputs): GroupInsertion | undefined {
  return input.placementSession && !input.planPlacement
    ? input.placementSession.getInsertion(input)
    : computeGroupInsertion(input);
}

export function planGroupInsertion(input: InsertionInput): WorkspacePlacementPlan | undefined {
  const context = insertionContext(input);
  if (!context) return undefined;
  const topology = insertionTopology(input, context);
  return topology ? sizeInsertion({ input, context, topology }) : undefined;
}

function insertionTopology(input: InsertionInput, context: NonNullable<ReturnType<typeof insertionContext>>) {
  const { peers, insertionIndex, visible, root, axis } = context;
  const donorIndex = Math.min(insertionIndex, peers.length - 1);
  const donor = peers[donorIndex]!;
  const projectLayoutForCandidate = input.projectLayout ?? projectLayout;
  const carrier = findDeepestProjectionCarrier(root, donor.node, node => {
    const residualLayout = createDetachedLayout({ version: 1, root: node, closed: [] }, input.source);
    return projectLayoutForCandidate(residualLayout, visible).root;
  });
  const key = carrier && nodeKey(root, carrier);
  if (!key || !carrier) return undefined;
  const before = insertionIndex < peers.length;
  const destination: WorkspaceDestination = {
    target: getPanelIds(carrier)[0]!,
    region: key,
    position: getSplitSide(axis, before ? 'before' : 'after')
  };
  const topology = placeRegion({ ...input, destination });
  return topology;
}

function sizeInsertion({
  input,
  context,
  topology
}: {
  input: InsertionInput;
  context: NonNullable<ReturnType<typeof insertionContext>>;
  topology: WorkspacePlacementPlan;
}): WorkspacePlacementPlan | undefined {
  const { owner, peers, visible, axis } = context;
  const projectedRoot = (input.projectLayout ?? projectLayout)(topology.layout, visible).root;
  const moving = input.source.filter(id => visible.includes(id));
  const branch = movingOwner(projectedRoot, moving);
  if (!branch || branch.axis !== axis || branch.children.length !== peers.length + 1) return undefined;
  const weights = insertedWeights({
    branch,
    peers,
    moving
  });
  if (!weights) return undefined;
  const layout = insertionWeights({ layout: topology.layout, branch, weights, available: input.available });
  if (!layout) return undefined;
  return {
    kind: 'insert',
    layout,
    scope: { kind: 'rail', members: [...new Set([...getPanelIds(owner), ...moving])] }
  };
}

function insertionBasis(input: InsertionInput) {
  const { destination, layout } = input;
  if (!destination.region || destination.position === 'tab') return undefined;
  const visible = input.available.filter(id => !layout.closed.includes(id));
  const root = (input.projectLayout ?? projectLayout)(layout, visible).root;
  const target = findWorkspaceRegion(root, destination.region);
  if (!root || !target) return undefined;
  const axis: WorkspaceSplit['axis'] =
    destination.position === 'left' || destination.position === 'right' ? 'horizontal' : 'vertical';
  const owner = insertionOwner({ root, target, key: destination.region, axis });
  if (!owner) return undefined;
  return {
    visible,
    root,
    target,
    axis,
    owner
  };
}

function insertionOwner(input: {
  root: WorkspaceNode;
  target: WorkspaceNode;
  key: string;
  axis: WorkspaceSplit['axis'];
}) {
  if (input.target.type === 'split' && input.target.axis === input.axis) return input.target;
  const parent = findWorkspaceRegion(input.root, input.key.split('.').slice(0, -1).join('.'));
  if (parent?.type === 'split' && parent.axis === input.axis) return parent;
  return input.target.type === 'split' ? input.target : undefined;
}

function insertionContext(input: InsertionInput) {
  const basis = insertionBasis(input);
  if (!basis) return undefined;
  const { owner, target, axis } = basis;
  const residual = createDetachedLayout({ version: 1, root: owner, closed: [] }, input.source).root;
  if (!residual) return undefined;
  const peers = insertionPeers(residual, axis);
  const selected = new Set(getPanelIds(target).filter(id => !input.source.includes(id)));
  const matches = peers.flatMap((peer, index) => (getPanelIds(peer.node).every(id => selected.has(id)) ? [index] : []));
  if (!matches.length) return undefined;
  const before = input.destination.position === 'left' || input.destination.position === 'top';
  return { ...basis, peers, insertionIndex: before ? matches[0]! : matches.at(-1)! + 1 };
}

function insertionPeers(residual: WorkspaceNode, axis: WorkspaceSplit['axis']) {
  if (residual.type !== 'split' || residual.axis !== axis) return [{ node: residual, weight: 1 }];
  return residual.children.map((node, index) => ({ node, weight: residual.weights[index]! }));
}

function insertedWeights(input: {
  branch: WorkspaceSplit;
  peers: { node: WorkspaceNode; weight: number }[];
  moving: string[];
}) {
  const incoming = input.peers.reduce((sum, peer) => sum + peer.weight, 0) / input.peers.length;
  const weights = input.branch.children.map(child => {
    if (isMovingGroup(child, input.moving)) return incoming;
    const index = input.peers.findIndex(peer => sameProjectionShape(peer.node, child));
    if (index < 0) return undefined;
    const weight = input.peers[index]!.weight;
    return weight;
  });
  return weights.every((weight): weight is number => weight !== undefined) ? weights : undefined;
}

function movingOwner(node: WorkspaceNode | null, moving: string[]): WorkspaceSplit | undefined {
  if (node?.type !== 'split') return undefined;
  if (node.children.some(child => child.type === 'group' && child.panels.length > 0 && isMovingGroup(child, moving)))
    return node;
  for (const child of node.children) {
    const found = movingOwner(child, moving);
    if (found) return found;
  }
  return undefined;
}

function isMovingGroup(node: WorkspaceNode, moving: string[]) {
  return node.type === 'group' && node.panels.every(id => moving.includes(id));
}

function nodeKey(node: WorkspaceNode, target: WorkspaceNode, key = 'root'): string | undefined {
  if (node === target) return key;
  if (node.type !== 'split') return undefined;
  for (const [index, child] of node.children.entries()) {
    const found = nodeKey(child, target, `${key}.${index}`);
    if (found) return found;
  }
  return undefined;
}

function insertionWeights(input: {
  layout: WorkspaceLayout;
  branch: WorkspaceSplit;
  weights: number[];
  available: string[];
}) {
  const rebased = rebaseProjectedSplit(input.layout, input.branch, input.weights, input.available);
  if (rebased) return rebased;
  const total = input.weights.reduce((sum, weight) => sum + weight, 0);
  return input.branch.weights.every((weight, index) => Math.abs(weight - input.weights[index]! / total) < 1e-10)
    ? input.layout
    : undefined;
}

export function computeGroupInsertion(input: GroupInsertionInputs): GroupInsertion | undefined {
  const visible = input.available.filter(id => !input.plan.layout.closed.includes(id));
  const moving = input.source.filter(id => visible.includes(id));
  const owner = movingOwner((input.projectLayout ?? projectLayout)(input.plan.layout, visible).root, moving);
  if (!owner) return undefined;
  const index = owner.children.findIndex(child => isMovingGroup(child, moving));
  if (index < 0) return undefined;
  return {
    axis: owner.axis,
    index,
    members: getPanelIds(owner).filter(id => !moving.includes(id)),
    previous: owner.children[index - 1] ? getPanelIds(owner.children[index - 1]!) : undefined,
    next: owner.children[index + 1] ? getPanelIds(owner.children[index + 1]!) : undefined,
    key: JSON.stringify([owner.axis, index, placementShape(input.plan.layout.root), input.plan.layout.closed])
  };
}

function placementShape(node: WorkspaceNode | null): unknown {
  if (!node) return null;
  return node.type === 'group' ? ['group', node.panels, node.active] : [node.axis, node.children.map(placementShape)];
}
