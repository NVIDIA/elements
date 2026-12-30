// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { required } from '@internals/testing';
import { requiredAt } from '../../../../test/values.js';
import { drape, prepareHeightfieldSampler } from './query.js';

describe('heightfield queries', () => {
  const bilinearGrid = prepareHeightfieldSampler({
    origin: [10, -5],
    spacing: 2,
    columns: 2,
    rows: 2,
    heights: new Float32Array([0, 2, 4, 10])
  });

  it('interpolates exact sample and cell-center heights', () => {
    expect(bilinearGrid.heightAt(10, -5)).toBe(0);
    expect(bilinearGrid.heightAt(12, -5)).toBe(2);
    expect(bilinearGrid.heightAt(10, -3)).toBe(4);
    expect(bilinearGrid.heightAt(12, -3)).toBe(10);
    expect(bilinearGrid.heightAt(11, -4)).toBe(4);
  });

  it('includes final extent edges and excludes values beyond them', () => {
    expect(bilinearGrid.heightAt(12, -3)).toBe(10);
    expect(bilinearGrid.normalAt(12, -3)).toBeDefined();
    expect(bilinearGrid.heightAt(12.000_001, -3)).toBeUndefined();
    expect(bilinearGrid.heightAt(12, -2.999_999)).toBeUndefined();
    expect(bilinearGrid.normalAt(Number.NaN, -5)).toBeUndefined();
  });

  it('returns the analytic bilinear normal and plane slope', () => {
    const plane = prepareHeightfieldSampler({
      spacing: 1,
      columns: 3,
      rows: 3,
      heights: new Float32Array([0, 2, 4, 3, 5, 7, 6, 8, 10])
    });
    const expectedNormal = normalize(-2, -3, 1);
    expectCloseArray(required(plane.normalAt(1.25, 0.75), 'Expected normal at.'), expectedNormal, 12);
    expect(plane.slopeAt(1.25, 0.75)).toBeCloseTo(Math.atan(Math.hypot(2, 3)), 6);
  });

  it('drapes only in-bounds points, preserves outside bits, and leaves input unchanged', () => {
    const points = new Float32Array([11, -4, 99, 13, -4, -0, 10, -5, 123]);
    const inputBits = new Uint32Array(points.buffer.slice(0));
    const result = drape(bilinearGrid, points, { lift: 0.25 });

    expect(result).not.toBe(points);
    expect(result[2]).toBe(4.25);
    expect(result[5]).toBe(-0);
    expect(Object.is(result[5], -0)).toBe(true);
    expect(result[8]).toBe(0.25);
    expect([...new Uint32Array(points.buffer)]).toEqual([...inputBits]);
  });

  it('uses null-grid semantics and rejects malformed drape input', () => {
    const points = new Float32Array([1, 2, 3]);
    expect(drape(null, points)).toEqual(points);
    expect(drape(null, points)).not.toBe(points);
    expect(() => drape(null, new Float32Array(4))).toThrow(RangeError);
    expect(() => drape(null, points, { lift: Number.NaN })).toThrow(RangeError);
  });

  it('samples the same top-right-to-bottom-left triangles as rendered terrain', () => {
    const saddle = prepareHeightfieldSampler({
      spacing: 1,
      columns: 2,
      rows: 2,
      heights: new Float32Array([0, 0, 0, 4])
    });

    expect(saddle.heightAt(0.5, 0.5)).toBe(1);
    expect(saddle.heightAt(0.5, 0.5, 'triangle')).toBe(0);
    expect(saddle.heightAt(0.25, 0.25, 'triangle')).toBe(0);
    expect(saddle.heightAt(0.75, 0.75, 'triangle')).toBe(2);
    expect(saddle.heightAt(1, 1, 'triangle')).toBe(4);
    expect(saddle.heightAt(1.000_001, 1, 'triangle')).toBeUndefined();
    expect(saddle.normalAt(0.5, 0.5, 'triangle')).toEqual([0, 0, 1]);
    expect(saddle.slopeAt(0.5, 0.5, 'triangle')).toBe(0);
    expect(drape(saddle, new Float32Array([0.5, 0.5, 9]), { lift: 0.25, interpolation: 'triangle' })).toEqual(
      new Float32Array([0.5, 0.5, 0.25])
    );
    expect(bilinearGrid.heightAt(11, -4, 'triangle')).toBe(3);
    expect(bilinearGrid.heightAt(11.5, -3.5, 'triangle')).toBe(6.5);
    expect(bilinearGrid.heightAt(12, -3, 'triangle')).toBe(10);
    expectCloseArray(
      required(bilinearGrid.normalAt(10.5, -4.5, 'triangle'), 'Expected surface normal at.'),
      normalize(-1, -2, 1),
      12
    );
    expect(drape(bilinearGrid, new Float32Array([11, -4, 99]), { interpolation: 'triangle' })).toEqual(
      new Float32Array([11, -4, 3])
    );
  });
});

function normalize(x: number, y: number, z: number): [number, number, number] {
  const inverseLength = 1 / Math.hypot(x, y, z);
  return [x * inverseLength, y * inverseLength, z * inverseLength];
}

function expectCloseArray(actual: readonly number[], expected: readonly number[], precision: number): void {
  for (let index = 0; index < expected.length; index += 1) {
    expect(actual[index]).toBeCloseTo(requiredAt(expected, index), precision);
  }
}
