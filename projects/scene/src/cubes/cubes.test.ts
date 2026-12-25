// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MARKER } from '@nvidia-elements/scene';

import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
import { createExternalRecordFixture, readMarker } from '../../test/records.js';
import { registerSceneRenderNotifications } from '../internal/composition/scene/notifications.js';
import { resolveSceneFeatureId } from '../internal/interaction/feature-ids.js';
import { MarkerBuffer } from '../internal/layers/markers/buffer.js';
import './define.js';
import { MarkerLayerElement } from '../internal/layers/markers/layer-element.js';
import { takeMarkerLayerRenderData, takeMarkerLayerFeatureIdSnapshot } from '../internal/layers/markers/layer-state.js';
import { SphereBuffer } from '../internal/layers/markers/semantic-buffer.js';
import { CubeBuffer, SceneCubes } from './cubes.js';

class ThrowingMarkerLayer extends MarkerLayerElement<CubeBuffer, object> {
  constructor() {
    super('cube', {
      create: () => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- Verifies defensive handling of foreign adapters.
        throw 'non-error failure';
      },
      kind: 'cube'
    });
  }
}

customElements.define('test-throwing-marker-layer', ThrowingMarkerLayer);

describe(SceneCubes.metadata.tag, () => {
  let fixture: HTMLElement | undefined;

  afterEach(() => fixture && removeFixture(fixture));

  it('should resolve JSON and matching buffer sources', async () => {
    fixture = await createFixture(html` <nve-scene-cubes source='[{"position":[0,0,0]}]'></nve-scene-cubes> `);
    const layer = required(fixture.querySelector<SceneCubes>(SceneCubes.metadata.tag), 'Expected cubes fixture.');
    await elementIsStable(layer);

    expect(customElements.get(SceneCubes.metadata.tag)).toBe(SceneCubes);
    expect(SceneCubes.layout).toBe(MARKER);
    expect(layer.source).toBeInstanceOf(CubeBuffer);
    expect(layer.interactive).toBe(false);

    layer.setAttribute('interactive', 'false');
    await elementIsStable(layer);
    expect(layer.interactive).toBe(true);
    layer.interactive = false;
    await elementIsStable(layer);
    expect(layer.interactive).toBe(false);
    expect(layer.hasAttribute('interactive')).toBe(true);
    layer.removeAttribute('interactive');

    const records = new CubeBuffer({ capacity: 1 });
    const record = records.add({ featureId: 1842, position: [1, 2, 3] });
    expect(record.featureId).toBe(1842);
    layer.source = records;
    layer.countLimit = 1;
    expect(layer.source).toBe(records);
    expect(layer.countLimit).toBe(1);
    expect(() => layer.publish({ count: 1, start: 0 })).not.toThrow();
  });

  it('rejects arrays and mismatched local buffers while accepting external marker sources', async () => {
    fixture = await createFixture(html`<nve-scene-cubes></nve-scene-cubes>`);
    const layer = required(fixture.querySelector<SceneCubes>(SceneCubes.metadata.tag), 'Expected cubes fixture.');
    const generic = new MarkerBuffer({ records: [{}] });
    const external = createExternalRecordFixture('marker', { bytes: generic.mutableBytes, count: generic.count });

    expect(() => Reflect.set(layer, 'source', [])).toThrow(TypeError);
    expect(() => Reflect.set(layer, 'source', generic)).toThrow(TypeError);
    expect(() => Reflect.set(layer, 'source', new SphereBuffer({ records: [{}] }))).toThrow(TypeError);
    layer.source = external;
    expect(layer.source).toBe(external);
  });

  it('reports malformed attributes, recovers atomically, and clears on removal', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fixture = await createFixture(html`<nve-scene-cubes></nve-scene-cubes>`);
    const layer = required(fixture.querySelector<SceneCubes>(SceneCubes.metadata.tag), 'Expected cubes fixture.');
    const diagnostics: HTMLElementEventMap['nve-scene-error'][] = [];
    layer.addEventListener('nve-scene-error', event => diagnostics.push(event));

    layer.setAttribute('source', '{}');
    expect(layer.source).toBeNull();
    layer.setAttribute('source', 'not json');
    expect(layer.source).toBeNull();
    layer.setAttribute('source', '[{"position":[1,2,3]}]');
    expect(layer.source).toBeInstanceOf(CubeBuffer);
    expect((layer.source as CubeBuffer).at(0).position.toArray()).toEqual([1, 2, 3]);
    layer.removeAttribute('source');
    expect(layer.source).toBeNull();
    expect(error).toHaveBeenCalledOnce();
    expect(diagnostics).toHaveLength(1);
  });

  it('does not reflect property-assigned buffers into the source attribute', async () => {
    fixture = await createFixture(html`<nve-scene-cubes></nve-scene-cubes>`);
    const layer = required(fixture.querySelector<SceneCubes>(SceneCubes.metadata.tag), 'Expected cubes fixture.');
    layer.source = new CubeBuffer({ records: [{}] });
    await elementIsStable(layer);
    expect(layer.hasAttribute('source')).toBe(false);
  });

  it('reports non-error failures from a source adapter', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fixture = await createFixture(html`<test-throwing-marker-layer></test-throwing-marker-layer>`);
    const layer = required(
      fixture.querySelector<ThrowingMarkerLayer>('test-throwing-marker-layer'),
      'Expected throwing marker layer.'
    );
    layer.setAttribute('source', '[]');
    expect(layer.source).toBeNull();
    expect(error).toHaveBeenCalledOnce();
  });

  it('publishes merged dirty ranges once and retains gaps and other layers’ snapshots', async () => {
    fixture = await createFixture(html`
      <nve-scene>
        <nve-scene-cubes></nve-scene-cubes>
        <nve-scene-cubes></nve-scene-cubes>
      </nve-scene>
    `);
    const scene = required(fixture.querySelector('nve-scene'), 'Expected a Scene fixture.');
    const [first, second] = fixture.querySelectorAll<SceneCubes>(SceneCubes.metadata.tag);
    const layer = required(first, 'Expected the first cubes layer.');
    const other = required(second, 'Expected the second cubes layer.');
    await Promise.all([elementIsStable(layer), elementIsStable(other)]);
    const records = new CubeBuffer({ records: [{}, {}, {}, {}, {}, {}] });
    layer.source = records;
    other.source = records;
    takeMarkerLayerRenderData(layer);
    takeMarkerLayerRenderData(other);
    const notify = vi.fn();
    const unobserve = registerSceneRenderNotifications(scene, notify);

    for (const index of [0, 1, 2, 3, 5]) records.at(index).position.x = index + 10;
    layer.publish({
      ranges: [
        { start: 5, count: 1 },
        { start: 2, count: 1 },
        { start: 1, count: 1 },
        { start: 0, count: 2 },
        { start: 3, count: 0 }
      ]
    });
    unobserve();

    const changed = takeMarkerLayerRenderData(layer);
    const retained = takeMarkerLayerRenderData(other);
    expect(notify).toHaveBeenCalledExactlyOnceWith(layer, 'render');
    expect(changed.uploadRanges).toEqual([
      { offset: 0, size: 3 * MARKER.stride },
      { offset: 5 * MARKER.stride, size: MARKER.stride }
    ]);
    expect(readPositions(changed)).toEqual([10, 11, 12, 0, 0, 15]);
    expect(retained.uploadRanges).toEqual([]);
    expect(readPositions(retained)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('includes a growing prefix without publishing unlisted active records', async () => {
    fixture = await createFixture(html`<nve-scene-cubes></nve-scene-cubes>`);
    const layer = required(fixture.querySelector<SceneCubes>(SceneCubes.metadata.tag), 'Expected cubes fixture.');
    await elementIsStable(layer);
    const records = new CubeBuffer({ records: [{}, {}, {}, { featureId: 31 }] });
    layer.source = records;
    takeMarkerLayerRenderData(layer);

    layer.publish({ ranges: [], activeCount: 2 });
    expect(takeMarkerLayerRenderData(layer)).toMatchObject({ count: 2, uploadRanges: [] });
    for (const index of [0, 1, 2, 3]) records.at(index).position.x = index + 10;
    records.at(3).featureId = 42;
    layer.publish({ ranges: [{ start: 0, count: 1 }] });

    const regrown = takeMarkerLayerRenderData(layer);
    expect(regrown.count).toBe(4);
    expect(regrown.uploadRanges).toEqual([
      { offset: 0, size: MARKER.stride },
      { offset: 2 * MARKER.stride, size: 2 * MARKER.stride }
    ]);
    expect(readPositions(regrown)).toEqual([10, 0, 12, 13]);
    expect(resolveSceneFeatureId(takeMarkerLayerFeatureIdSnapshot(layer, 4), 3)).toBe(42);
  });

  it('rejects malformed batches before changing a published snapshot', async () => {
    fixture = await createFixture(html`<nve-scene-cubes></nve-scene-cubes>`);
    const layer = required(fixture.querySelector<SceneCubes>(SceneCubes.metadata.tag), 'Expected cubes fixture.');
    await elementIsStable(layer);
    const records = new CubeBuffer({ records: [{}, {}, {}, {}] });
    layer.source = records;
    const initial = takeMarkerLayerRenderData(layer);
    records.at(0).position.x = 10;

    for (const ranges of [undefined, null, {}, [{ start: 0 }], [{ start: '1', count: 1 }], [null]]) {
      expect(() => {
        Reflect.apply(layer.publish.bind(layer), layer, [{ ranges }]);
      }).toThrow(TypeError);
    }
    for (const single of [{ start: 0 }, { count: 0 }]) {
      expect(() => {
        Reflect.apply(layer.publish.bind(layer), layer, [{ ...single, ranges: [] }]);
      }).toThrow(TypeError);
    }
    for (const invalid of [
      { start: 4, count: 1 },
      { start: 2, count: -1 },
      { start: 2.5, count: 1 }
    ]) {
      expect(() => layer.publish({ ranges: [{ start: 0, count: 1 }, invalid], activeCount: 1 })).toThrow(RangeError);
    }
    expect(() => layer.publish({ ranges: [], activeCount: 5 })).toThrow(RangeError);
    const current = takeMarkerLayerRenderData(layer);
    expect(current).toMatchObject({ count: 4, ready: true, uploadRanges: [], version: initial.version });
    expect(readPositions(current)).toEqual([0, 0, 0, 0]);
  });

  it('keeps earlier edits unpublished when later geometry fails validation and recovers on retry', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fixture = await createFixture(html`<nve-scene-cubes></nve-scene-cubes>`);
    const layer = required(fixture.querySelector<SceneCubes>(SceneCubes.metadata.tag), 'Expected cubes fixture.');
    await elementIsStable(layer);
    const records = new CubeBuffer({ records: [{}, {}, { featureId: 3 }] });
    layer.source = records;
    takeMarkerLayerRenderData(layer);
    records.at(0).position.x = 10;
    records.at(2).featureId = 33;
    records.mutableBytes.fill(0, 2 * MARKER.stride + 12, 2 * MARKER.stride + 28);

    layer.publish({
      ranges: [
        { start: 0, count: 1 },
        { start: 2, count: 1 }
      ]
    });
    const failed = takeMarkerLayerRenderData(layer);
    expect(failed).toMatchObject({ count: 0, ready: false, uploadRanges: [] });
    expect(readPositions(failed)).toEqual([0, 0, 0]);
    expect(resolveSceneFeatureId(takeMarkerLayerFeatureIdSnapshot(layer, 3), 2)).toBe(3);
    expect(error).toHaveBeenCalledOnce();

    records.at(2).orientation.set(0, 0, 0, 1);
    layer.publish({ ranges: [{ start: 2, count: 1 }] });
    const recovered = takeMarkerLayerRenderData(layer);
    expect(recovered).toMatchObject({
      count: 3,
      ready: true,
      uploadRanges: [{ offset: 2 * MARKER.stride, size: MARKER.stride }]
    });
    expect(readPositions(recovered)).toEqual([0, 0, 0]);
    expect(resolveSceneFeatureId(takeMarkerLayerFeatureIdSnapshot(layer, 3), 2)).toBe(33);
  });
});

function readPositions(snapshot: ReturnType<typeof takeMarkerLayerRenderData>): number[] {
  const bytes = required(snapshot.bytes, 'Expected a marker snapshot.');
  return Array.from({ length: bytes.length / MARKER.stride }, (_, index) => readMarker(bytes, index).position[0]);
}
