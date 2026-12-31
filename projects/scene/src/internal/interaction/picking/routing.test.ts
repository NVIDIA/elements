// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { copyPickHit, type ScenePickResult } from './routing.js';

function result(layer: HTMLElement): ScenePickResult {
  return {
    clientX: 60,
    clientY: 30,
    layer,
    instanceIndex: 2,
    target: { index: 2, kind: 'instance' },
    worldPosition: [1, 2, 3]
  };
}

describe('pick routing', () => {
  it('copies a result into a fresh immutable public hit', () => {
    const layer = document.createElement('div');
    const original = { ...result(layer), featureId: 1842 };
    const hit = copyPickHit(original);
    const second = copyPickHit(original);
    expect(second).not.toBe(hit);
    expect(second.worldPosition).not.toBe(hit.worldPosition);
    expect(hit.worldPosition).not.toBe(original.worldPosition);
    expect(hit.target).not.toBe(original.target);
    expect(hit).toEqual({
      clientX: 60,
      clientY: 30,
      element: layer,
      featureId: 1842,
      layer,
      target: { index: 2, kind: 'instance' },
      worldPosition: [1, 2, 3]
    });
    expect(Object.isFrozen(hit)).toBe(true);
    expect(Object.isFrozen(hit.target)).toBe(true);
    expect(Object.isFrozen(hit.worldPosition)).toBe(true);
  });

  it('validates a renderer result before creating a public hit', () => {
    const original = result(document.createElement('div'));
    expect(() => copyPickHit({ ...original, instanceIndex: -1 })).toThrow(RangeError);
    expect(() => copyPickHit({ ...original, instanceIndex: 0.5 })).toThrow(RangeError);
    expect(() => copyPickHit({ ...original, layer: {} as HTMLElement })).toThrow(TypeError);
    expect(() => copyPickHit({ ...original, worldPosition: [1, Number.NaN, 3] })).toThrow(RangeError);
    expect(() => copyPickHit({ ...original, worldPosition: [1, 2] as never })).toThrow(RangeError);
  });

  it('retains immutable topology snapshots when the renderer target changes', () => {
    const vertexIndices: [number, number, number] = [0, 1, 2];
    const original: ScenePickResult = {
      ...result(document.createElement('div')),
      target: { index: 0, kind: 'triangle', vertexIndices }
    };
    const hit = copyPickHit(original);
    vertexIndices[0] = 9;
    expect(hit.target).toEqual({ index: 0, kind: 'triangle', vertexIndices: [0, 1, 2] });
    expect(Object.isFrozen(hit.target)).toBe(true);
    if (hit.target.kind !== 'triangle') throw new Error('Expected a triangle target.');
    expect(Object.isFrozen(hit.target.vertexIndices)).toBe(true);
    expect(copyPickHit({ ...original, featureId: 0 }).featureId).toBe(0);
    expect(copyPickHit(original)).not.toHaveProperty('featureId');
  });
});
