// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { createLabelItem, createLineItem, createMarkerItem, createMeshItem } from '../../../test/rendering.js';
import {
  getPickItemCount,
  hasPickTargets,
  isCubeMarkerRenderItem,
  isInteractiveItem,
  isLabelRenderItem,
  isMeshRenderItem,
  isOpaqueItem,
  isTransparentItem,
  markerOutlinePassIsVisible
} from './render-items.js';

describe('render item classification', () => {
  it('moves opaque fills and outlines into the transparent pass and excludes zero opacity from picks', () => {
    const cube = createMarkerItem();
    const marker = { ...cube, data: { ...cube.data, outlineOpaque: true, outlineVisible: true } };
    for (const item of [marker, createMeshItem(), createLineItem(4, 'strip'), createLabelItem()]) {
      const faded = { ...item, opacity: 0.4 };
      expect(isOpaqueItem(faded)).toBe(false);
      expect(isTransparentItem(faded)).toBe(true);
      expect(hasPickTargets([faded])).toBe(true);
      const invisible = { ...item, opacity: 0 };
      expect(isOpaqueItem(invisible)).toBe(false);
      expect(isTransparentItem(invisible)).toBe(false);
      expect(hasPickTargets([invisible])).toBe(false);
    }
    expect(markerOutlinePassIsVisible({ ...marker, opacity: 0.5 }, false)).toBe(false);
    expect(markerOutlinePassIsVisible({ ...marker, opacity: 0.5 }, true)).toBe(true);
    expect(markerOutlinePassIsVisible({ ...marker, opacity: 0 }, true)).toBe(false);
  });

  it('counts logical targets for each connected line topology and mesh placement mode', () => {
    expect(getPickItemCount(createLineItem(4, 'strip'))).toBe(3);
    expect(getPickItemCount(createLineItem(4, 'loop'))).toBe(4);
    expect(getPickItemCount(createLineItem(4, 'segments'))).toBe(2);
    const mesh = createMeshItem();
    expect(getPickItemCount(mesh)).toBe(1);
    expect(getPickItemCount({ ...mesh, data: { ...mesh.data, identityInstance: false } })).toBe(0);
    expect(hasPickTargets([createMarkerItem(0)])).toBe(false);
    expect(hasPickTargets([mesh])).toBe(true);
  });

  it('honors interaction and outline transparency independently of the main marker surface', () => {
    const marker = createMarkerItem();
    expect(isCubeMarkerRenderItem(marker)).toBe(true);
    const outline = { ...marker, data: { ...marker.data, outlineTransparent: true, outlineOpaque: false } };
    expect(isTransparentItem(outline)).toBe(true);
    expect(markerOutlinePassIsVisible(outline, true)).toBe(true);
    expect(markerOutlinePassIsVisible(outline, false)).toBe(false);
    expect(isInteractiveItem({ ...marker, interactive: false })).toBe(false);
    const label = createLabelItem();
    expect(isLabelRenderItem(label)).toBe(true);
    const mesh = createMeshItem();
    expect(isMeshRenderItem(mesh)).toBe(true);
    expect(isOpaqueItem(mesh)).toBe(true);
  });

  it('skips the opaque pass when all visible mesh instances are translucent', () => {
    const mesh = createMeshItem();
    const item = {
      ...mesh,
      data: { ...mesh.data, identityInstance: false },
      instances: { ...createMarkerItem().data, opaque: false, transparent: true }
    };
    expect([isOpaqueItem(item), isTransparentItem(item)]).toEqual([false, true]);
  });

  it('allows material transparency only when mesh instances can contribute pixels', () => {
    const mesh = createMeshItem();
    const data = { ...mesh.data, identityInstance: false, transparent: true };
    const item = { ...mesh, data, instances: createMarkerItem().data };
    expect([isOpaqueItem(item), isTransparentItem(item)]).toEqual([true, true]);
    const invisible = { ...item, instances: { ...item.instances, opaque: false, transparent: false } };
    expect([isOpaqueItem(invisible), isTransparentItem(invisible)]).toEqual([false, false]);
  });

  it('keeps identity meshes independent of the empty instance buffer', () => {
    const mesh = createMeshItem();
    const item = { ...mesh, data: { ...mesh.data, transparent: true }, instances: createMarkerItem(0).data };
    expect([isOpaqueItem(item), isTransparentItem(item)]).toEqual([true, true]);
  });
});
