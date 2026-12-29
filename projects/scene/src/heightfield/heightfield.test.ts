// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { HEIGHTFIELD_GRID, LAYER_CHILD } from '../internal/diagnostics/errors.js';
import { takeHeightfieldLayerRenderData } from '../internal/layers/heightfield/layer-state.js';
import type { SceneErrorDetail } from '../scene/scene.js';
import { SceneHeightfield } from './heightfield.js';
import './define.js';

const validGrid = (
  overrides: Partial<{
    columns: number;
    colors: Uint8Array;
    heights: Float32Array;
    origin: [number, number];
    rows: number;
    spacing: number;
  }> = {}
) => ({
  columns: 2,
  heights: new Float32Array([0, 1, 2, 3]),
  rows: 2,
  spacing: 1,
  ...overrides
});

describe(SceneHeightfield.metadata.tag, () => {
  let fixture: HTMLElement | undefined;

  afterEach(() => {
    if (fixture) removeFixture(fixture);
    fixture = undefined;
  });

  it('provides a normalized color and a property-only grid without reflection', async () => {
    fixture = await createFixture(html`<nve-scene-heightfield color="#123456" feature-id="0"></nve-scene-heightfield>`);
    const heightfield = fixture.querySelector(SceneHeightfield.metadata.tag) as SceneHeightfield;
    await elementIsStable(heightfield);
    expect(heightfield.color).toBe('#123456');
    expect(heightfield.interactive).toBe(false);
    expect(heightfield.featureId).toBe(0);
    expect(heightfield.hasAttribute('grid')).toBe(false);
    heightfield.toggleAttribute('interactive', true);
    await elementIsStable(heightfield);
    expect(heightfield.interactive).toBe(true);
    heightfield.interactive = true;
    expect(heightfield.interactive).toBe(true);
    heightfield.setAttribute('color', 'not-a-color');
    await elementIsStable(heightfield);
    expect(heightfield).toMatchObject({ color: '#808080' });
    expect(heightfield.getAttribute('color')).toBe('not-a-color');
  });

  it('reports validation failures, is inert, recovers, and begins a new error episode', async () => {
    fixture = await createFixture(html`<nve-scene-heightfield></nve-scene-heightfield>`);
    const heightfield = fixture.querySelector(SceneHeightfield.metadata.tag) as SceneHeightfield;
    const errors: CustomEvent<SceneErrorDetail>[] = [];
    heightfield.addEventListener('nve-scene-error', event => errors.push(event));
    const invalids = [
      validGrid({ heights: new Float32Array(3) }),
      validGrid({ colors: new Uint8Array(3) }),
      validGrid({ spacing: 0 }),
      validGrid({ rows: 1 }),
      validGrid({ columns: 1 }),
      validGrid({ rows: 2.5 }),
      validGrid({ columns: Number.MAX_SAFE_INTEGER }),
      validGrid({ origin: [Number.NaN, 0] }),
      validGrid({ heights: new Float32Array([0, 1, 2, Number.NaN]) }),
      { ...validGrid(), heights: [] },
      { ...validGrid(), colors: new Float32Array(16) }
    ];
    heightfield.grid = invalids[0] as never;
    heightfield.grid = invalids[0] as never;
    expect(errors.filter(error => error.detail.code === HEIGHTFIELD_GRID)).toHaveLength(1);
    heightfield.grid = validGrid();
    for (const grid of invalids) {
      heightfield.grid = grid as never;
      expect(takeHeightfieldLayerRenderData(heightfield).ready).toBe(false);
      heightfield.grid = validGrid();
      expect(takeHeightfieldLayerRenderData(heightfield).ready).toBe(true);
    }
    heightfield.grid = validGrid({ spacing: 0 });
    expect(errors.filter(error => error.detail.code === HEIGHTFIELD_GRID)).toHaveLength(invalids.length + 2);
    const error = errors[0];
    if (!error) throw new Error('Expected a heightfield-grid error.');
    expect(error).toMatchObject({ bubbles: true, cancelable: false, composed: true });
    expect(error.detail).toMatchObject({ code: HEIGHTFIELD_GRID, element: heightfield, severity: 'error' });
  });

  it('observes same-reference reassignment only after snapshot and retains topology', () => {
    const heightfield = new SceneHeightfield();
    const grid = validGrid();
    heightfield.grid = grid;
    const topologyVersion = takeHeightfieldLayerRenderData(heightfield).topologyVersion;
    const version = takeHeightfieldLayerRenderData(heightfield).version;
    grid.heights[0] = 7;
    expect(heightfield.heightAt(0, 0)).toBe(0);
    heightfield.grid = grid;
    expect(heightfield.heightAt(0, 0)).toBe(7);
    expect(takeHeightfieldLayerRenderData(heightfield).topologyVersion).toBe(topologyVersion);
    expect(takeHeightfieldLayerRenderData(heightfield).version).toBeGreaterThan(version);
    heightfield.grid = validGrid({ spacing: 2 });
    expect(takeHeightfieldLayerRenderData(heightfield).topologyVersion).toBeGreaterThan(topologyVersion);
  });

  it('multiplies parsed base color with samples and treats alpha as transparent', () => {
    const heightfield = new SceneHeightfield();
    heightfield.color = '#123456';
    const version = takeHeightfieldLayerRenderData(heightfield).version;
    heightfield.color = '#123456';
    expect(takeHeightfieldLayerRenderData(heightfield).version).toBe(version);
    heightfield.grid = validGrid({
      colors: new Uint8Array([255, 255, 255, 128, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255])
    });
    expect(takeHeightfieldLayerRenderData(heightfield)).toMatchObject({
      color: [0x12 / 255, 0x34 / 255, 0x56 / 255, 1],
      transparent: true
    });
  });

  it('publishes a full grid synchronously and keeps later edits private, even for a large capture', async () => {
    const terrain = new SceneHeightfield();
    const heights = new Float32Array(91 * 39);
    const colors = new Uint8Array(heights.length * 4).fill(255);
    terrain.grid = { columns: 91, rows: 39, spacing: 1, heights, colors };
    await terrain.loadComplete;
    const initial = takeHeightfieldLayerRenderData(terrain);
    heights[0] = 7;
    colors[3] = 64;
    terrain.publish();
    heights[0] = 9;
    colors[3] = 255;
    expect(terrain.surfaceHeightAt(0, 0)).toBe(7);
    const edited = takeHeightfieldLayerRenderData(terrain);
    expect(edited.topologyVersion).toBe(initial.topologyVersion);
    expect(edited.transparent).toBe(true);
    expect(edited.heightfield?.colors?.[3]).toBe(64);
    terrain.publish();
    expect(terrain.heightAt(0, 0)).toBe(9);
    expect(takeHeightfieldLayerRenderData(terrain).transparent).toBe(false);
  });

  it('updates only selected samples, colors, bounds and neighboring surface queries', () => {
    const scene = document.createElement('nve-scene');
    const terrain = new SceneHeightfield();
    scene.append(terrain);
    const colors = new Uint8Array(48).fill(255);
    const heights = new Float32Array(12);
    terrain.grid = { columns: 4, rows: 3, origin: [10, 20], spacing: 2, heights, colors };
    const bounds = () => scene.getBounds({ content: [terrain] });
    expect(bounds()?.maximum[2]).toBe(0);
    heights.fill(8);
    heights[0] = Number.NaN;
    colors[3] = 0;
    colors[43] = 80;
    const region = { column: 1, row: 1, width: 2, height: 2 };
    terrain.publish(region);
    expect(terrain.heightAt(10, 20)).toBe(0);
    expect(terrain.surfaceHeightAt(14, 24)).toBe(8);
    expect(terrain.surfaceHeightAt(16, 24)).toBe(0);
    expect(terrain.normalAt(11, 21)?.[2]).toBeLessThan(1);
    expect(terrain.drapeToSurface(new Float32Array([14, 24, 0]))[2]).toBe(8);
    expect(bounds()?.maximum[2]).toBe(8);
    expect(takeHeightfieldLayerRenderData(terrain).transparent).toBe(true);
    colors[43] = 255;
    heights.fill(-1);
    terrain.publish(region);
    expect(takeHeightfieldLayerRenderData(terrain).transparent).toBe(false);
    expect(bounds()?.minimum[2]).toBe(-1);
    expect(bounds()?.maximum[2]).toBe(0);
  });

  it('rejects invalid edits before changing any row or superseding a pending capture', async () => {
    const terrain = new SceneHeightfield();
    expect(() => terrain.publish()).toThrow(DOMException);
    const colors = new Uint8Array(16).fill(255);
    const grid = validGrid({ colors });
    terrain.grid = grid;
    const before = takeHeightfieldLayerRenderData(terrain);
    const region = { column: 0, row: 0, width: 1, height: 2 };
    for (const invalid of [{ column: -1 }, { row: 1 }, { width: 0 }, { width: 3 }, { height: 1.5 }]) {
      expect(() => terrain.publish({ ...region, ...invalid })).toThrow(RangeError);
    }
    grid.spacing = 2;
    expect(() => terrain.publish()).toThrow(RangeError);
    grid.spacing = 1;
    grid.heights[0] = 7;
    grid.heights[2] = Infinity;
    colors[3] = 0;
    terrain.grid = { columns: 200, rows: 200, spacing: 1, heights: new Float32Array(40_000) };
    const pending = terrain.loadComplete;
    expect(() => terrain.publish(region)).toThrow(RangeError);
    expect(terrain.heightAt(0, 0)).toBe(0);
    expect(takeHeightfieldLayerRenderData(terrain)).toMatchObject({ version: before.version, transparent: false });
    expect(terrain.loadComplete).toBe(pending);
    grid.heights[2] = 1;
    terrain.publish(region);
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await terrain.loadComplete;
    expect(terrain.heightAt(0, 0)).toBe(7);
    expect(terrain.grid).toBe(grid);
  });

  it('rejects structural edits and publishes heights without colors after reassignment', () => {
    const terrain = new SceneHeightfield();
    const grid = validGrid({ origin: [1, 2] });
    terrain.grid = grid;
    grid.origin = [2, 2];
    expect(() => terrain.publish()).toThrow(RangeError);
    grid.origin = [1, 2];
    grid.colors = new Uint8Array(16);
    expect(() => terrain.publish()).toThrow(RangeError);
    delete grid.colors;
    terrain.grid = grid;
    grid.heights[3] = 8;
    terrain.publish({ column: 1, row: 1, width: 1, height: 1 });
    expect(terrain.heightAt(2, 3)).toBe(8);
    terrain.grid = null;
    expect(() => terrain.publish()).toThrow(DOMException);
  });

  it('uses owned terrain for local queries and drape semantics', () => {
    const heightfield = new SceneHeightfield();
    heightfield.grid = validGrid();
    expect(heightfield.heightAt(0.5, 0.5)).toBe(1.5);
    expect(heightfield.heightAt(-1, 0)).toBeUndefined();
    expect(heightfield.normalAt(0.5, 0.5)?.[2]).toBeGreaterThan(0);
    expect(heightfield.slopeAt(0.5, 0.5)).toBeGreaterThan(0);
    const points = new Float32Array([0, 0, 99, 4, 4, 7]);
    expect(heightfield.drape(points, 1)).toEqual(new Float32Array([0, 0, 1, 4, 4, 7]));
    expect(heightfield.surfaceHeightAt(0.5, 0.5)).toBe(1.5);
    expect(heightfield.surfaceNormalAt(0.5, 0.5)?.[2]).toBeGreaterThan(0);
    expect(heightfield.surfaceSlopeAt(0.5, 0.5)).toBeGreaterThan(0);
    expect(heightfield.drapeToSurface(points, 1)).toEqual(new Float32Array([0, 0, 1, 4, 4, 7]));
    expect(points[2]).toBe(99);
    heightfield.grid = null;
    expect(heightfield.heightAt(0, 0)).toBeUndefined();
    expect(heightfield.normalAt(0, 0)).toBeUndefined();
    expect(heightfield.slopeAt(0, 0)).toBeUndefined();
    expect(heightfield.surfaceNormalAt(0, 0)).toBeUndefined();
    expect(heightfield.surfaceSlopeAt(0, 0)).toBeUndefined();
    expect(heightfield.drape(points)).toEqual(points);
  });

  it('uses generic child diagnostics and recovers after removal', async () => {
    fixture = await createFixture(html`<nve-scene-heightfield></nve-scene-heightfield>`);
    const heightfield = fixture.querySelector(SceneHeightfield.metadata.tag) as SceneHeightfield;
    const errors: SceneErrorDetail[] = [];
    heightfield.addEventListener('nve-scene-error', event => errors.push(event.detail));
    heightfield.grid = validGrid();
    heightfield.append(document.createElement('span'));
    await elementIsStable(heightfield);
    expect(errors.at(-1)).toMatchObject({ code: LAYER_CHILD, element: heightfield, severity: 'error' });
    expect(takeHeightfieldLayerRenderData(heightfield).ready).toBe(false);
    heightfield.replaceChildren();
    await elementIsStable(heightfield);
    expect(takeHeightfieldLayerRenderData(heightfield).ready).toBe(true);
  });
});
