// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { requiredAt } from '../../../../test/values.js';
import { invalidateFrameTransform, setFrameTransform } from '../frame/local-state.js';
import { SceneContent } from './content.js';
import '@nvidia-elements/scene/cubes/define.js';
import '@nvidia-elements/scene/frame/define.js';
import '@nvidia-elements/scene/heightfield/define.js';
import '@nvidia-elements/scene/lines/define.js';
import '@nvidia-elements/scene/mesh/define.js';
import '@nvidia-elements/scene/body/define.js';
import '@nvidia-elements/scene/points/define.js';
import '@nvidia-elements/scene/polygon/define.js';

describe(SceneContent.name, () => {
  it('composes opacity along the resolved frame chain without changing transforms or source records', () => {
    const host = document.createElement('nve-scene');
    const outer = document.createElement('nve-scene-frame');
    const inner = document.createElement('nve-scene-frame');
    const unrelated = document.createElement('nve-scene-frame');
    const layer = document.createElement('nve-scene-cubes');
    host.append(outer, unrelated);
    outer.append(inner);
    unrelated.append(layer);
    inner.name = 'target';
    layer.frame = 'target';
    unrelated.opacity = 0;
    outer.setAttribute('opacity', '0.5');
    inner.opacity = 0.5;
    layer.opacity = 0.8;
    layer.interactive = true;
    layer.setAttribute('source', '[{"position":[1,0,0],"color":[1,1,1,0.25]}]');
    const content = new SceneContent(host);
    content.refresh();
    content.resolveFrames();
    const before = content.compileRenderItems()[0];
    expect(before?.opacity).toBeCloseTo(0.2);
    expect(content.hasInteractiveTargets()).toBe(true);
    outer.opacity = 0;
    const after = content.compileRenderItems()[0];
    expect(after?.opacity).toBe(0);
    expect(content.hasInteractiveTargets()).toBe(false);
    expect(after?.frameMatrix).toEqual(before?.frameMatrix);
    if (before?.type !== 'marker' || after?.type !== 'marker') throw new Error('Expected cubes');
    expect(after.data.bytes).toBe(before.data.bytes);
    expect(after.data.version).toBe(before.data.version);
    expect(after.data.uploadRanges).toEqual([]);
    outer.removeAttribute('opacity');
    expect(outer.opacity).toBe(1);
    expect(content.compileRenderItems()[0]?.opacity).toBeCloseTo(0.4);
    expect(before.opacity).toBeCloseTo(0.2);
  });

  it('defaults opacity to one, clamps finite values and resets invalid input', () => {
    for (const node of [
      document.createElement('nve-scene-frame'),
      document.createElement('nve-scene-lines'),
      document.createElement('nve-scene-heightfield'),
      document.createElement('nve-scene-mesh')
    ]) {
      expect(node.opacity).toBe(1);
      node.opacity = -3;
      expect(node.opacity).toBe(0);
      node.opacity = 1.4;
      expect(node.opacity).toBe(1);
      node.setAttribute('opacity', '0.2');
      expect(node.opacity).toBe(0.2);
      node.opacity = Number.NaN;
      expect(node.opacity).toBe(1);
      node.setAttribute('opacity', 'invalid');
      expect(node.opacity).toBe(1);
      node.setAttribute('opacity', '0');
      expect(node.opacity).toBe(0);
      node.removeAttribute('opacity');
      expect(node.opacity).toBe(1);
    }
  });

  it('shares matrices within each snapshot and observes transform edits and reparenting on the next snapshot', () => {
    const host = document.createElement('nve-scene');
    const first = document.createElement('nve-scene-frame');
    const second = document.createElement('nve-scene-frame');
    const layers = [document.createElement('nve-scene-cubes'), document.createElement('nve-scene-points')];
    host.append(first, second);
    first.append(...layers);
    setFrameTransform(first, { position: [2, 0, 0], orientation: [0, 0, 0, 1] });
    setFrameTransform(second, { position: [7, 0, 0], orientation: [0, 0, 0, 1] });
    const content = new SceneContent(host);
    content.refresh();

    const before = content.compileRenderItems();
    expect(before[0]?.frameMatrix).toBe(before[1]?.frameMatrix);
    expect(before.map(item => item.frameMatrix[12])).toEqual([2, 2]);
    setFrameTransform(first, { position: [4, 0, 0], orientation: [0, 0, 0, 1] });
    expect(content.compileRenderItems().map(item => item.frameMatrix[12])).toEqual([4, 4]);
    second.append(requiredAt(layers, 1));
    expect(content.compileRenderItems().map(item => item.frameMatrix[12])).toEqual([4, 7]);
    expect(before.map(item => item.frameMatrix[12])).toEqual([2, 2]);
  });

  it('skips name and reference resolution until composition inputs are invalidated', () => {
    const host = document.createElement('nve-scene');
    const first = document.createElement('nve-scene-frame');
    const second = document.createElement('nve-scene-frame');
    const points = document.createElement('nve-scene-points');
    first.name = 'target';
    points.frame = 'target';
    host.append(first, second, points);
    setFrameTransform(first, { position: [2, 0, 0], orientation: [0, 0, 0, 1] });
    setFrameTransform(second, { position: [5, 0, 0], orientation: [0, 0, 0, 1] });
    const content = new SceneContent(host);
    content.refresh();
    content.resolveFrames();
    expect(content.compileRenderItems().map(item => item.frameMatrix[12])).toEqual([2]);

    first.name = 'other';
    second.name = 'target';
    content.resolveFrames();
    expect(content.compileRenderItems().map(item => item.frameMatrix[12])).toEqual([2]);

    content.invalidateComposition();
    content.resolveFrames();
    expect(content.compileRenderItems().map(item => item.frameMatrix[12])).toEqual([5]);
  });

  it('keeps a nested scene independent of frames surrounding its host', () => {
    const surrounding = document.createElement('nve-scene-frame');
    const host = document.createElement('nve-scene');
    const layer = document.createElement('nve-scene-cubes');
    surrounding.append(host);
    host.append(layer);
    setFrameTransform(surrounding, { position: [100, 0, 0], orientation: [0, 0, 0, 1] });
    const content = new SceneContent(host);
    content.refresh();

    expect(content.compileRenderItems()[0]?.frameMatrix[12]).toBe(0);
    invalidateFrameTransform(surrounding);
    expect(content.compileRenderItems()[0]?.frameMatrix[12]).toBe(0);
  });

  it('ignores hidden and unregistered renderable layers', () => {
    const host = document.createElement('nve-scene');
    const hidden = document.createElement('nve-scene-cubes');
    hidden.hidden = true;
    const unregisteredHeightfield = document.createElementNS('urn:nvidia-elements:test', 'nve-scene-heightfield');
    const unregisteredCubes = document.createElementNS('urn:nvidia-elements:test', 'nve-scene-cubes');
    const unregisteredMesh = document.createElementNS('urn:nvidia-elements:test', 'nve-scene-mesh');
    const unregisteredBody = document.createElementNS('urn:nvidia-elements:test', 'nve-scene-body');
    const unregisteredPolygon = document.createElementNS('urn:nvidia-elements:test', 'nve-scene-polygon');
    host.append(
      hidden,
      unregisteredHeightfield,
      unregisteredCubes,
      unregisteredMesh,
      unregisteredBody,
      unregisteredPolygon
    );
    const content = new SceneContent(host);

    content.refresh();

    expect(content.compileRenderItems()).toEqual([]);
    hidden.remove();
    content.refresh();
  });

  it('tracks ownership for elements, text nodes, and unrelated nodes', () => {
    const host = document.createElement('nve-scene');
    const child = document.createElement('span');
    const text = document.createTextNode('content');
    const outside = document.createElement('div');
    host.append(child, text);
    const content = new SceneContent(host);

    expect(content.ownsNode(child)).toBe(true);
    expect(content.ownsNode(text)).toBe(true);
    expect(content.ownsNode(outside)).toBe(false);
  });

  it('resolves frames when no registered frames or layers exist', () => {
    const content = new SceneContent(document.createElement('nve-scene'));

    content.refresh();

    content.resolveFrames();
  });

  it('compiles registered marker and streaming layers', () => {
    const host = document.createElement('nve-scene');
    const cubes = document.createElement('nve-scene-cubes');
    const points = document.createElement('nve-scene-points');
    cubes.interactive = true;
    host.append(cubes, points);
    const content = new SceneContent(host);

    content.refresh();

    expect(content.compileRenderItems().map(item => item.interactive)).toEqual([true, false]);
  });

  it('falls back to validated stream configuration values when a malformed layer bypasses its accessor', () => {
    const host = document.createElement('nve-scene');
    const points = document.createElement('nve-scene-points');
    const lines = document.createElement('nve-scene-lines');
    Object.defineProperty(points, 'sizeUnit', { configurable: true, value: 'invalid' });
    Object.defineProperty(lines, 'topology', { configurable: true, value: 'invalid' });
    Object.defineProperty(lines, 'widthUnit', { configurable: true, value: 'invalid' });
    host.append(points, lines);
    const content = new SceneContent(host);

    content.refresh();

    expect(content.compileRenderItems()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizeUnit: 'pixel', type: 'point' }),
        expect.objectContaining({ topology: 'strip', type: 'line', widthUnit: 'world' })
      ])
    );
  });

  it('tracks only owned, visible, frame-valid interactive targets', () => {
    const host = document.createElement('nve-scene');
    const layer = document.createElement('nve-scene-cubes');
    const hidden = document.createElement('nve-scene-points');
    const innerScene = document.createElement('nve-scene');
    const nested = document.createElement('nve-scene-cubes');
    layer.interactive = true;
    hidden.interactive = true;
    hidden.hidden = true;
    nested.interactive = true;
    innerScene.append(nested);
    host.append(layer, hidden, innerScene);
    const content = new SceneContent(host);

    content.refresh();
    expect(content.hasInteractiveTargets()).toBe(true);
    layer.remove();
    content.refresh();
    expect(content.hasInteractiveTargets()).toBe(false);
    hidden.hidden = false;
    expect(content.hasInteractiveTargets()).toBe(true);
  });

  it.each(['nve-scene-heightfield', 'nve-scene-mesh', 'nve-scene-body', 'nve-scene-polygon'] as const)(
    'recognizes an interactive %s as a pick target',
    tag => {
      const host = document.createElement('nve-scene');
      const layer = document.createElement(tag);
      layer.interactive = true;
      host.append(layer);
      const content = new SceneContent(host);

      content.refresh();

      expect(content.hasInteractiveTargets()).toBe(true);
    }
  );

  it('suppresses renderable layers beneath an invalid frame without suppressing valid duplicate-name subtrees', () => {
    const host = document.createElement('nve-scene');
    const first = document.createElement('nve-scene-frame');
    const second = document.createElement('nve-scene-frame');
    const firstLayer = document.createElement('nve-scene-cubes');
    const secondLayer = document.createElement('nve-scene-cubes');
    first.name = 'duplicate';
    second.name = 'duplicate';
    first.append(firstLayer);
    second.append(secondLayer);
    host.append(first, second);
    const content = new SceneContent(host);

    content.refresh();
    content.resolveFrames();

    expect(content.compileRenderItems().map(item => item.layer)).toEqual([firstLayer, secondLayer]);

    invalidateFrameTransform(first);

    expect(content.compileRenderItems().map(item => item.layer)).toEqual([secondLayer]);
  });
});
