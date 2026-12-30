// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { reportError } from '../../diagnostics/reporter.service.js';
import { setFrameConstraint } from '../frame/local-state.js';
import { getElementName, getNameScope, getScopedFrameName } from '../frame/registry.js';

interface Connection {
  readonly joint: HTMLElement;
  readonly parent: HTMLElement | undefined;
  readonly child: HTMLElement | undefined;
  readonly message: string | null;
}

interface Connections {
  readonly parents: Map<HTMLElement, HTMLElement | null>;
  readonly edges: readonly Connection[];
}

/** Captures explicit body connections; the existing frame evaluator composes their transforms. */
export function captureJointConnections(scene: HTMLElement, frames: readonly HTMLElement[]): Connections {
  const parents = new Map<HTMLElement, HTMLElement | null>();
  const edges = frames
    .filter(frame => frame.localName === 'nve-scene-joint')
    .map(joint => {
      const connection = captureConnection(scene, joint);
      const { parent, child, message } = connection;
      const previous = child && parents.get(child);
      const connected = message === null && previous === undefined;
      parents.set(joint, connected ? (parent ?? null) : null);
      if (child) {
        // The child slot already records its incoming joint or unresolved relationship.
        parents.set(child, connected ? joint : null);
        if (previous) parents.set(previous, null);
      } else {
        for (const body of unresolvedChildren(scene, joint, frames)) parents.set(body, null);
      }
      return connection;
    });
  return { parents, edges };
}

function captureConnection(scene: HTMLElement, joint: HTMLElement): Connection {
  const parentTarget = bodyTarget(scene, joint, 'parent');
  const childTarget = bodyTarget(scene, joint, 'child');
  const parent = parentTarget.body;
  const child = childTarget.body;
  const message = parentTarget.error ?? childTarget.error ?? connectionFailure(parent, child);
  return { joint, parent, child, message };
}

/** Ambiguous child names must suppress their candidate bodies instead of placing them at the root. */
function unresolvedChildren(scene: HTMLElement, joint: HTMLElement, frames: readonly HTMLElement[]): HTMLElement[] {
  const name = readBodyName(joint, 'child');
  if (!name) return [];
  const scope = getNameScope(joint, scene);
  return frames.filter(
    body => body.localName === 'nve-scene-body' && getNameScope(body, scene) === scope && getElementName(body) === name
  );
}

function connectionFailure(parent: HTMLElement | undefined, child: HTMLElement | undefined): string | null {
  if (parent === child) return 'A joint must connect two distinct bodies.';
  const frame: unknown = child ? Reflect.get(child, 'frame') : null;
  return typeof frame === 'string' && frame.trim() ? 'A joint child body cannot also declare a frame reference.' : null;
}

type BodyTarget =
  | { readonly body: HTMLElement; readonly error?: never }
  | { readonly body?: never; readonly error: string };

function readBodyName(joint: HTMLElement, property: 'parent' | 'child'): string {
  const value: unknown = Reflect.get(joint, property);
  return typeof value === 'string' ? value.trim() : '';
}

function bodyTarget(scene: HTMLElement, joint: HTMLElement, property: 'parent' | 'child'): BodyTarget {
  const name = readBodyName(joint, property);
  const qualified = name.includes('/');
  const body = name && !qualified ? getScopedFrameName(scene, name, joint) : undefined;
  if (body === null) return { error: `The ${property} name identifies more than one frame in this joint scope.` };
  if (qualified || (body && (body.localName !== 'nve-scene-body' || body.closest('nve-scene') !== scene))) {
    return { error: `The ${property} must name a body directly in this joint scope without a qualified path.` };
  }
  return body ? { body } : { error: `The ${property} name must identify a body in this joint scope.` };
}

function connectionMessage(
  { message, joint, parent, child }: Connection,
  capturedParents: ReadonlyMap<HTMLElement, HTMLElement | null>,
  parents: ReadonlyMap<HTMLElement, HTMLElement | null>
): string | null {
  if (message) return message;
  if (capturedParents.get(joint) === null) return 'The child body has more than one incoming joint.';
  return !child || parents.get(joint) !== parent || parents.get(child) !== joint
    ? 'The joint connection belongs to a frame cycle.'
    : null;
}

/** Reports topology failures after cycle rejection, before any render snapshot can use the graph. */
export function reportJointConnections(
  connections: Connections,
  parents: ReadonlyMap<HTMLElement, HTMLElement | null>
): void {
  for (const connection of connections.edges) {
    const { joint } = connection;
    const message = connectionMessage(connection, connections.parents, parents);
    const active = message !== null;
    setFrameConstraint(joint, 'joint-connection', !active);
    reportError(joint, 'joint-connection', active && message);
  }
}
