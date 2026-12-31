// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { getMock } from '../../test/mocks.js';
import { restoreScenePlatform } from '../../test/platform.js';
import { meshUploadRanges } from '../../test/rendering.js';
import { createSceneLayerRenderItem, resolveSceneLayer } from '../internal/composition/scene/layer-record.js';
import { scenePlatform } from '../internal/gpu/platform.js';
import { resolveSceneFeatureId } from '../internal/interaction/feature-ids.js';
import '@nvidia-elements/scene/mesh/define.js';

import { MarkerBuffer } from '../internal/layers/markers/buffer.js';
import { markerLayers } from '../internal/layers/markers/layer-state.js';
import { meshLayers } from '../internal/layers/mesh/layer-state.js';
import { SceneMesh } from './mesh.js';

const triangle = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);

describe(SceneMesh.metadata.tag, () => {
  let fixture: HTMLElement | undefined;

  afterEach(() => {
    if (fixture) removeFixture(fixture);
    fixture = undefined;
    restoreScenePlatform();
  });

  it('exposes the exact marker layout and typed geometry property', () => {
    const mesh = new SceneMesh();
    expect(SceneMesh.layout.name).toBe('nve.marker');
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    expect(mesh.geometry?.positions).toBe(triangle);
    expect(mesh.hasAttribute('geometry')).toBe(false);
    expect(mesh.color).toBe('#ffffff');
  });

  it('uses the validated attribute for both the snapshot and producer', () => {
    const mesh = new SceneMesh();
    let reads = 0;
    mesh.publishGeometry({
      get attribute(): 'positions' | 'normals' {
        return ++reads === 1 ? 'positions' : 'normals';
      },
      source: triangle
    });
    expect(mesh.geometry?.positions).toBe(triangle);
    expect(mesh.geometry?.normals).toBeUndefined();
    expect(reads).toBe(1);
  });

  it('exposes optional geometry properties and clears them', () => {
    const mesh = new SceneMesh();
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const uvs = new Float32Array([0, 0, 1, 0, 0, 1]);
    const colors = new Float32Array(12).fill(1);
    const indices = new Uint32Array([0, 1, 2]);

    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    mesh.publishGeometry({ attribute: 'normals', source: normals });
    mesh.publishGeometry({ attribute: 'uvs', source: uvs });
    mesh.publishGeometry({ attribute: 'colors', source: colors });
    mesh.publishGeometry({ attribute: 'indices', source: indices });

    expect(mesh.geometry?.normals).toBe(normals);
    expect(mesh.geometry?.uvs).toBe(uvs);
    expect(mesh.geometry?.colors).toBe(colors);
    expect(mesh.geometry?.indices).toBe(indices);

    mesh.publishGeometry({ attribute: 'normals', source: null });
    mesh.publishGeometry({ attribute: 'uvs', source: null });
    mesh.publishGeometry({ attribute: 'colors', source: null });
    mesh.publishGeometry({ attribute: 'indices', source: null });
    expect(mesh.geometry?.normals).toBeUndefined();
    expect(mesh.geometry?.uvs).toBeUndefined();
    expect(mesh.geometry?.colors).toBeUndefined();
    expect(mesh.geometry?.indices).toBeUndefined();
  });

  it('accepts MarkerBuffer instances while preserving mesh geometry', () => {
    const mesh = new SceneMesh();
    const markers = new MarkerBuffer({ capacity: 2 });
    markers.add({ color: 'cyan', position: [0, 0, 1] });
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    mesh.source = markers;

    expect(mesh.geometry?.positions).toBe(triangle);
    expect(mesh.source).toBe(markers);
    expect(markerLayers.take(mesh)).toMatchObject({ count: 1, ready: true });
    expect(meshLayers.read(mesh).identityInstance).toBe(false);
  });

  it('uses singular identity only for an uninstanced mesh and warns when instances take precedence', () => {
    const mesh = new SceneMesh();
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    mesh.featureId = 0;
    const record = resolveSceneLayer(mesh);
    if (!record) throw new Error('Expected a registered mesh layer.');

    expect(resolveSceneFeatureId(createSceneLayerRenderItem(record)?.featureIds, 0)).toBe(0);

    const errors: string[] = [];
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mesh.addEventListener('nve-scene-error', event => {
      errors.push((event as CustomEvent<{ code: string }>).detail.code);
    });
    const markers = new MarkerBuffer({ capacity: 1 });
    markers.add({ featureId: 1842 });
    mesh.source = markers;
    const instanced = createSceneLayerRenderItem(record);

    expect(resolveSceneFeatureId(instanced?.featureIds, 0)).toBe(1842);
    expect(errors).toEqual(['feature-id-inactive']);
    expect(warning).toHaveBeenCalledOnce();
  });

  it('captures a complete geometry replacement without retaining producer arrays', () => {
    const mesh = new SceneMesh();
    const positions = new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0, 2, 2, 0]);
    const indices = new Uint32Array([0, 1, 2, 1, 3, 2]);
    mesh.geometry = { indices, positions };
    const published = meshLayers.read(mesh);
    expect(published).toMatchObject({ colors: null, normals: null, ready: true, uvs: null });
    expect(published.positions).not.toBe(positions);
    expect(published.indices).not.toBe(indices);
    positions[0] = 99;
    indices[0] = 3;
    expect(meshLayers.read(mesh).positions?.[0]).toBe(0);
    expect(meshLayers.read(mesh).indices?.[0]).toBe(0);

    mesh.geometry = null;
    expect(meshLayers.read(mesh)).toMatchObject({ positions: null, ready: false });
  });

  it('treats reassignment of reused geometry arrays as full attribute updates', () => {
    const mesh = new SceneMesh();
    const positions = new Float32Array(triangle);
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const uvs = new Float32Array([0, 0, 1, 0, 0, 1]);
    const colors = new Float32Array(12).fill(1);
    const indices = new Uint32Array([0, 1, 2]);
    mesh.geometry = { colors, indices, normals, positions, uvs };
    meshLayers.take(mesh);

    positions[0] = 0.25;
    normals[0] = 0.5;
    uvs[0] = 0.25;
    colors[3] = 0.5;
    indices.set([0, 2, 1]);
    mesh.publishGeometry({ attribute: 'positions', source: positions });
    mesh.publishGeometry({ attribute: 'normals', source: normals });
    mesh.publishGeometry({ attribute: 'uvs', source: uvs });
    mesh.publishGeometry({ attribute: 'colors', source: colors });
    mesh.publishGeometry({ attribute: 'indices', source: indices });
    const rendered = meshLayers.take(mesh);

    expect(rendered.positions?.[0]).toBe(0.25);
    expect(rendered.normals?.[0]).toBe(0.5);
    expect(rendered.uvs?.[0]).toBe(0.25);
    expect(rendered.colors?.[3]).toBe(0.5);
    expect(rendered.indices).toEqual(indices);
  });

  it('publishes reused producer ranges and keeps uncommitted edits out of snapshots', () => {
    const mesh = new SceneMesh();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2, 1, 0]);
    const normals = new Float32Array(18).fill(1);
    const colors = new Float32Array(24).fill(1);
    mesh.geometry = { colors, normals, positions };
    meshLayers.take(mesh);

    positions[0] = 4;
    mesh.publishGeometry({ attribute: 'positions', count: 1, start: 0 });
    positions[3] = 5;
    mesh.publishGeometry({ attribute: 'positions', count: 1, start: 1 });
    positions[6] = 99;
    colors[7] = 0.5;
    mesh.publishGeometry({ attribute: 'colors', count: 1, start: 1 });
    const published = meshLayers.take(mesh);

    expect(published.positions?.slice(0, 7)).toEqual(new Float32Array([4, 0, 0, 5, 0, 0, 0]));
    expect(published.colors?.[7]).toBe(0.5);
    expect(meshUploadRanges(published)).toEqual([
      { attribute: 'positions', offset: 0, size: 24 },
      { attribute: 'colors', offset: 16, size: 16 }
    ]);
    expect(meshUploadRanges(meshLayers.take(mesh))).toEqual([]);
  });

  it('rejects invalid geometry publications without changing the committed snapshot', () => {
    const mesh = new SceneMesh();
    const positions = new Float32Array(triangle);
    mesh.publishGeometry({ attribute: 'positions', source: positions });
    const committed = meshLayers.read(mesh).positions;
    positions[0] = Number.NaN;

    expect(() => mesh.publishGeometry({ attribute: 'positions', count: 1 })).toThrow(RangeError);
    expect(meshLayers.read(mesh).positions).toEqual(committed);
    expect(() => mesh.publishGeometry({ attribute: 'positions', count: 2, start: 2 })).toThrow(RangeError);
    expect(() => mesh.publishGeometry({ attribute: 'normals' })).toThrow(
      expect.objectContaining({ name: 'InvalidStateError' })
    );
  });

  it('retains per-attribute upload unions across reads and clears them on consumption or topology replacement', () => {
    const mesh = new SceneMesh();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const normals = new Float32Array(9).fill(1);
    mesh.geometry = { normals, positions };
    meshLayers.take(mesh);
    mesh.publishGeometry({ attribute: 'positions', count: 1, start: 1 });
    mesh.publishGeometry({ attribute: 'positions', count: 1, start: 0 });
    mesh.publishGeometry({ attribute: 'normals', count: 1, start: 0 });
    const expected = [
      { attribute: 'positions', offset: 0, size: 24 },
      { attribute: 'normals', offset: 0, size: 12 }
    ];
    const snapshot = meshLayers.read(mesh);
    expect(meshUploadRanges(snapshot)).toEqual(expected);
    expect(meshUploadRanges(meshLayers.read(mesh))).toEqual(expected);
    expect(meshUploadRanges(meshLayers.take(mesh))).toEqual(expected);
    expect(meshUploadRanges(meshLayers.take(mesh))).toEqual([]);

    mesh.publishGeometry({ attribute: 'positions', count: 1, start: 2 });
    mesh.geometry = { normals, positions, indices: new Uint32Array([0, 1, 2]) };
    expect(meshUploadRanges(meshLayers.read(mesh))).toEqual([]);
    expect(meshUploadRanges(snapshot)).toEqual(expected);
  });

  it('treats published index edits as topology changes', () => {
    const mesh = new SceneMesh();
    const positions = new Float32Array(12);
    const normals = new Float32Array(12);
    const indices = new Uint32Array([0, 1, 2]);
    mesh.geometry = { indices, normals, positions };
    const topology = meshLayers.read(mesh).topologyVersion;
    indices[1] = 2;
    indices[2] = 1;

    mesh.publishGeometry({ attribute: 'indices' });

    expect(meshLayers.read(mesh).topologyVersion).toBeGreaterThan(topology);
    expect(meshLayers.read(mesh).indices).toEqual(indices);
  });

  it('makes an invalid complete geometry inert and recovers atomically', () => {
    const mesh = new SceneMesh();
    mesh.geometry = { indices: new Uint32Array([0, 1, 9]), positions: triangle };
    expect(meshLayers.read(mesh)).toMatchObject({ geometryError: true, ready: false });
    mesh.geometry = { positions: triangle };
    expect(meshLayers.read(mesh)).toMatchObject({ geometryError: false, indices: null, ready: true });
  });

  it('reports malformed complete geometry without throwing or retaining partial input', () => {
    const mesh = new SceneMesh();
    const errors: HTMLElementEventMap['nve-scene-error'][] = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mesh.addEventListener('nve-scene-error', event => errors.push(event));

    expect(() => {
      mesh.geometry = { positions: [] } as never;
    }).not.toThrow();
    expect(mesh.geometry).toBeNull();
    expect(meshLayers.read(mesh)).toMatchObject({ geometryError: true, positions: null, ready: false });
    expect(errors.at(-1)?.detail.code).toBe('mesh-geometry');

    expect(() => {
      mesh.geometry = 1 as never;
    }).not.toThrow();

    mesh.geometry = { positions: triangle };
    expect(meshLayers.read(mesh)).toMatchObject({ geometryError: false, ready: true });
  });

  it('rejects wrong geometry types synchronously', () => {
    expect(() => {
      new SceneMesh().publishGeometry({ attribute: 'positions', source: [] as never });
    }).toThrow(TypeError);
    expect(() => {
      new SceneMesh().publishGeometry({ attribute: 'indices', source: new Float32Array() } as never);
    }).toThrow(TypeError);
    expect(() => meshLayers.read(document.createElement('div'))).toThrow(TypeError);
    expect(() => meshLayers.read(document.createElement('div')).topologyVersion).toThrow(TypeError);
  });

  it('exposes registration, versions, and render snapshots for a mesh', () => {
    const mesh = new SceneMesh();
    expect(meshLayers.registered(mesh)).toBe(true);
    expect(meshLayers.read(mesh).topologyVersion).toBe(0);
    expect(meshLayers.take(mesh)).toMatchObject({
      ready: false,
      geometryError: false,
      identityInstance: false
    });
  });

  it('reports invalid geometry with composed noncancelable errors and recovers', async () => {
    fixture = await createFixture(html`<nve-scene-mesh></nve-scene-mesh>`);
    const mesh = fixture.querySelector(SceneMesh.metadata.tag) as SceneMesh;
    const details: HTMLElementEventMap['nve-scene-error'][] = [];
    fixture.addEventListener('nve-scene-error', event => details.push(event));
    mesh.publishGeometry({ attribute: 'positions', source: new Float32Array(6) });
    await elementIsStable(mesh);
    const error = details.find(event => event.detail.code === 'mesh-geometry');
    expect(error?.detail.severity).toBe('error');
    expect(error?.bubbles).toBe(true);
    expect(error?.composed).toBe(true);
    expect(error?.cancelable).toBe(false);
    expect(meshLayers.read(mesh).ready).toBe(false);
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    await elementIsStable(mesh);
    expect(meshLayers.read(mesh).geometryError).toBe(false);
    mesh.publishGeometry({ attribute: 'positions', source: new Float32Array(6) });
    await elementIsStable(mesh);
    expect(details.filter(event => event.detail.code === 'mesh-geometry')).toHaveLength(2);
  });

  it('diagnoses every planar-array validation family and recovers each episode', () => {
    const mesh = new SceneMesh();
    const cases: Array<[string, () => void, () => void]> = [
      [
        'empty positions',
        () => {
          mesh.publishGeometry({ attribute: 'positions', source: new Float32Array() });
        },
        () => {
          mesh.publishGeometry({ attribute: 'positions', source: triangle });
        }
      ],
      [
        'missing positions',
        () => {
          mesh.publishGeometry({ attribute: 'positions', source: null });
          mesh.publishGeometry({ attribute: 'normals', source: new Float32Array(3) });
        },
        () => {
          mesh.publishGeometry({ attribute: 'normals', source: null });
          mesh.publishGeometry({ attribute: 'positions', source: triangle });
        }
      ],
      [
        'normal count',
        () => {
          mesh.publishGeometry({ attribute: 'normals', source: new Float32Array(3) });
        },
        () => {
          mesh.publishGeometry({ attribute: 'normals', source: null });
        }
      ],
      [
        'normal nonfinite',
        () => {
          mesh.publishGeometry({ attribute: 'normals', source: new Float32Array(9).fill(Number.NaN) });
        },
        () => {
          mesh.publishGeometry({ attribute: 'normals', source: null });
        }
      ],
      [
        'uv count',
        () => {
          mesh.publishGeometry({ attribute: 'uvs', source: new Float32Array(2) });
        },
        () => {
          mesh.publishGeometry({ attribute: 'uvs', source: null });
        }
      ],
      [
        'uv nonfinite',
        () => {
          mesh.publishGeometry({ attribute: 'uvs', source: new Float32Array(6).fill(Number.NaN) });
        },
        () => {
          mesh.publishGeometry({ attribute: 'uvs', source: null });
        }
      ],
      [
        'color count',
        () => {
          mesh.publishGeometry({ attribute: 'colors', source: new Float32Array(3) });
        },
        () => {
          mesh.publishGeometry({ attribute: 'colors', source: null });
        }
      ],
      [
        'color nonfinite',
        () => {
          mesh.publishGeometry({ attribute: 'colors', source: new Float32Array(12).fill(Number.NaN) });
        },
        () => {
          mesh.publishGeometry({ attribute: 'colors', source: null });
        }
      ],
      [
        'color range',
        () => {
          mesh.publishGeometry({ attribute: 'colors', source: new Float32Array(12).fill(2) });
        },
        () => {
          mesh.publishGeometry({ attribute: 'colors', source: null });
        }
      ],
      [
        'index count',
        () => {
          mesh.publishGeometry({ attribute: 'indices', source: new Uint32Array([0, 1]) });
        },
        () => {
          mesh.publishGeometry({ attribute: 'indices', source: null });
        }
      ],
      [
        'index range',
        () => {
          mesh.publishGeometry({ attribute: 'indices', source: new Uint32Array([0, 1, 9]) });
        },
        () => {
          mesh.publishGeometry({ attribute: 'indices', source: null });
        }
      ]
    ];
    const events: string[] = [];
    mesh.addEventListener('nve-scene-error', event => events.push(event.detail.code));
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    for (const [, invalidate, recover] of cases) {
      invalidate();
      expect(meshLayers.read(mesh).geometryError).toBe(true);
      recover();
      expect(meshLayers.read(mesh).geometryError).toBe(false);
    }
    expect(events.filter(code => code === 'mesh-geometry')).toHaveLength(cases.length);
  });

  it('accepts indexed positions that do not form a nonindexed triple', () => {
    const mesh = new SceneMesh();
    mesh.publishGeometry({ attribute: 'positions', source: new Float32Array(12) });
    mesh.publishGeometry({ attribute: 'indices', source: new Uint32Array([0, 1, 2]) });
    expect(meshLayers.read(mesh).geometryError).toBe(false);
  });

  it('keeps topology stable for same-length position updates', () => {
    const mesh = new SceneMesh();
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    const initial = meshLayers.read(mesh).topologyVersion;
    mesh.publishGeometry({ attribute: 'positions', source: new Float32Array(triangle) });
    expect(meshLayers.read(mesh).topologyVersion).toBe(initial);
    mesh.publishGeometry({ attribute: 'positions', source: new Float32Array(18) });
    expect(meshLayers.read(mesh).topologyVersion).toBeGreaterThan(initial);
  });

  it('tracks topology changes from UV and index sources and ignores repeated assignments', () => {
    const mesh = new SceneMesh();
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    const initial = meshLayers.read(mesh).topologyVersion;
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    expect(meshLayers.read(mesh).topologyVersion).toBe(initial);
    mesh.publishGeometry({ attribute: 'uvs', source: new Float32Array(6) });
    const withUvs = meshLayers.read(mesh).topologyVersion;
    expect(withUvs).toBeGreaterThan(initial);
    mesh.publishGeometry({ attribute: 'uvs', source: new Float32Array(6) });
    expect(meshLayers.read(mesh).topologyVersion).toBe(withUvs);
    mesh.publishGeometry({ attribute: 'indices', source: new Uint32Array([0, 1, 2]) });
    expect(meshLayers.read(mesh).topologyVersion).toBeGreaterThan(withUvs);
    mesh.publishGeometry({ attribute: 'indices', source: null });
    expect(meshLayers.read(mesh).topologyVersion).toBeGreaterThan(withUvs);
  });

  it('invalidates topology when replacing indices with different same-length values', () => {
    const mesh = new SceneMesh();
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    mesh.publishGeometry({ attribute: 'normals', source: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]) });
    mesh.publishGeometry({ attribute: 'indices', source: new Uint32Array([0, 1, 2]) });
    const indexed = meshLayers.read(mesh).topologyVersion;

    const reordered = new Uint32Array([0, 2, 1]);
    mesh.publishGeometry({ attribute: 'indices', source: reordered });
    const replaced = meshLayers.read(mesh).topologyVersion;
    expect(replaced).toBeGreaterThan(indexed);

    reordered[1] = 1;
    reordered[2] = 2;
    mesh.publishGeometry({ attribute: 'indices', source: reordered });

    expect(meshLayers.read(mesh).topologyVersion).toBeGreaterThan(replaced);
  });

  it('invalidates indexed topology when normals switch between supplied and generated modes', () => {
    const mesh = new SceneMesh();
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    mesh.publishGeometry({ attribute: 'indices', source: new Uint32Array([0, 1, 2]) });
    const generated = meshLayers.read(mesh).topologyVersion;

    mesh.publishGeometry({ attribute: 'normals', source: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]) });
    const supplied = meshLayers.read(mesh).topologyVersion;
    expect(supplied).toBeGreaterThan(generated);

    mesh.publishGeometry({ attribute: 'normals', source: null });
    expect(meshLayers.read(mesh).topologyVersion).toBeGreaterThan(supplied);
  });

  it('warns and ignores textures without UVs, then clears the warning', async () => {
    if (typeof ImageBitmap === 'undefined') return;
    const mesh = new SceneMesh();
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    const events: HTMLElementEventMap['nve-scene-error'][] = [];
    mesh.addEventListener('nve-scene-error', event => events.push(event));
    const texture = Object.assign(Object.create(ImageBitmap.prototype), { close: vi.fn() }) as ImageBitmap;
    scenePlatform.captureImageBitmap = () => Promise.resolve(texture);
    await mesh.setTexture(Object.create(ImageBitmap.prototype) as ImageBitmap);
    expect(events.at(-1)?.detail).toMatchObject({ code: 'mesh-texture-without-uvs', severity: 'warning' });
    expect(meshLayers.read(mesh).texture).toBeNull();
    mesh.publishGeometry({ attribute: 'uvs', source: new Float32Array(6) });
    expect(events.filter(event => event.detail.code === 'mesh-texture-without-uvs')).toHaveLength(1);
    expect(meshLayers.read(mesh).texture).not.toBeNull();
  });

  it('rejects invalid texture sources and falls back for invalid CSS colors', async () => {
    const mesh = new SceneMesh();
    await expect(mesh.setTexture({} as ImageBitmap)).rejects.toThrow(TypeError);
    fixture = await createFixture(html`<nve-scene-mesh color="var(--missing-color)"></nve-scene-mesh>`);
    const connected = fixture.querySelector(SceneMesh.metadata.tag) as SceneMesh;
    await elementIsStable(connected);
    expect(meshLayers.read(connected).color).toEqual([1, 1, 1, 1]);
    connected.color = 'rgba(255, 0, 0, 0.5)';
    await elementIsStable(connected);
    expect(meshLayers.read(connected).transparent).toBe(true);
    expect(connected.getAttribute('color')).toBe('var(--missing-color)');
    const colorVersion = meshLayers.read(connected).topologyVersion;
    connected.geometry = { positions: triangle };
    const geometryVersion = meshLayers.read(connected).topologyVersion;
    expect(geometryVersion).toBeGreaterThan(colorVersion);
    await elementIsStable(connected);
    expect(meshLayers.read(connected).topologyVersion).toBe(geometryVersion);
  });

  it('captures owned textures with newest-request-wins cleanup', async () => {
    if (typeof ImageBitmap === 'undefined') return;
    const mesh = new SceneMesh();
    mesh.geometry = { positions: triangle, uvs: new Float32Array(6) };
    const source = Object.create(ImageBitmap.prototype) as ImageBitmap;
    const firstCapture = deferred<ImageBitmap>();
    const secondCapture = deferred<ImageBitmap>();
    const firstOwned = Object.assign(Object.create(ImageBitmap.prototype), { close: vi.fn() }) as ImageBitmap;
    const secondOwned = Object.assign(Object.create(ImageBitmap.prototype), { close: vi.fn() }) as ImageBitmap;
    scenePlatform.captureImageBitmap = vi
      .fn()
      .mockReturnValueOnce(firstCapture.promise)
      .mockReturnValueOnce(secondCapture.promise);

    const first = mesh.setTexture(source);
    const second = mesh.setTexture(source);
    secondCapture.resolve(secondOwned);
    await expect(second).resolves.toEqual({ status: 'applied' });
    firstCapture.resolve(firstOwned);
    await expect(first).resolves.toEqual({ status: 'superseded' });
    expect(getMock(firstOwned, 'close')).toHaveBeenCalledOnce();
    expect(meshLayers.read(mesh).texture).toBe(secondOwned);

    await expect(mesh.setTexture(null)).resolves.toEqual({ status: 'applied' });
    expect(getMock(secondOwned, 'close')).toHaveBeenCalledOnce();
    expect(meshLayers.read(mesh).texture).toBeNull();

    scenePlatform.captureImageBitmap = () => Promise.reject(new Error('capture failed'));
    const errors: string[] = [];
    mesh.addEventListener('nve-scene-error', event => errors.push(event.detail.code));
    await expect(mesh.setTexture(source)).resolves.toEqual({ status: 'failed' });
    expect(meshLayers.read(mesh)).toMatchObject({ geometryError: true, ready: false });
    expect(errors).toContain('mesh-texture-capture');
  });

  it('lets clear supersede capture without closing caller-owned inputs', async () => {
    if (typeof ImageBitmap === 'undefined') return;
    const mesh = new SceneMesh();
    mesh.geometry = { positions: triangle, uvs: new Float32Array(6) };
    const source = Object.assign(Object.create(ImageBitmap.prototype), { close: vi.fn() }) as ImageBitmap;
    const capture = deferred<ImageBitmap>();
    const obsolete = Object.assign(Object.create(ImageBitmap.prototype), { close: vi.fn() }) as ImageBitmap;
    scenePlatform.captureImageBitmap = () => capture.promise;

    const pending = mesh.setTexture(source);
    await expect(mesh.setTexture(null)).resolves.toEqual({ status: 'applied' });
    capture.resolve(obsolete);

    await expect(pending).resolves.toEqual({ status: 'superseded' });
    expect(getMock(obsolete, 'close')).toHaveBeenCalledOnce();
    expect(getMock(source, 'close')).not.toHaveBeenCalled();
    expect(meshLayers.read(mesh).texture).toBeNull();
  });

  it('does not use identity fallback when count is explicitly zero or children exist', () => {
    const mesh = new SceneMesh();
    mesh.publishGeometry({ attribute: 'positions', source: triangle });
    expect(meshLayers.read(mesh).identityInstance).toBe(true);
    mesh.source = new MarkerBuffer({ capacity: 0 });
    mesh.countLimit = 0;
    expect(meshLayers.read(mesh).identityInstance).toBe(false);
    mesh.source = null;
    mesh.append(document.createElement('span'));
    expect(meshLayers.read(mesh).identityInstance).toBe(false);
  });

  it('preserves captured geometry through child validation and reconnection', async () => {
    fixture = await createFixture(html`<nve-scene-mesh></nve-scene-mesh>`);
    const mesh = fixture.querySelector(SceneMesh.metadata.tag) as SceneMesh;
    const positions = new Float32Array(triangle);
    mesh.geometry = { positions };
    await elementIsStable(mesh);
    const captured = meshLayers.read(mesh).positions;
    positions[0] = NaN;
    const errors: string[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mesh.addEventListener('nve-scene-error', event => errors.push(event.detail.code));

    for (let episode = 0; episode < 2; episode += 1) {
      const child = document.createElement('span');
      mesh.append(child);
      await elementIsStable(mesh);
      expect(meshLayers.read(mesh)).toMatchObject({ geometryError: false, identityInstance: false });
      child.remove();
      await elementIsStable(mesh);
      expect(meshLayers.read(mesh)).toMatchObject({ geometryError: false, identityInstance: true });
    }
    expect(errors).toEqual(['layer-child', 'layer-child']);

    mesh.remove();
    fixture.append(mesh);
    await elementIsStable(mesh);
    expect(meshLayers.read(mesh)).toMatchObject({ geometryError: false, identityInstance: true });
    expect(meshLayers.read(mesh).positions).toBe(captured);
    expect(captured).toEqual(triangle);
  });

  it.each(['malformed arrays', 'invalid indices'] as const)(
    'keeps %s invalid through connection, child edits, and reconnection',
    async input => {
      fixture = await createFixture(html`<div></div>`);
      const mesh = new SceneMesh();
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      if (input === 'malformed arrays') mesh.geometry = { positions: [] } as never;
      else mesh.geometry = { positions: triangle, indices: new Uint32Array([0, 1, 9]) };
      expect(meshLayers.read(mesh)).toMatchObject({ geometryError: true, ready: false });
      await mesh.setTexture(null);
      expect(meshLayers.read(mesh)).toMatchObject({ geometryError: true, ready: false });

      fixture.append(mesh);
      await elementIsStable(mesh);
      expect(meshLayers.read(mesh)).toMatchObject({ geometryError: true, ready: false });
      const child = document.createElement('span');
      mesh.append(child);
      await elementIsStable(mesh);
      child.remove();
      await elementIsStable(mesh);
      expect(meshLayers.read(mesh)).toMatchObject({ geometryError: true, ready: false });

      mesh.remove();
      fixture.append(mesh);
      await elementIsStable(mesh);
      expect(meshLayers.read(mesh)).toMatchObject({ geometryError: true, ready: false });
      mesh.geometry = { positions: triangle };
      await elementIsStable(mesh);
      expect(meshLayers.read(mesh)).toMatchObject({ geometryError: false, ready: true, identityInstance: true });
    }
  );
});

function deferred<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(settle => {
    resolve = settle;
  });
  return { promise, resolve };
}
