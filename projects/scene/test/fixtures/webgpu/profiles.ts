// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export const shaderCoverageMarkerCount = 25_000;

export const streamingOperations = {
  'point-replacement': 'point',
  'marker-publication': 'marker',
  'automatic-pick': 'pick'
} as const;

const streaming = {
  category: 'streaming',
  mode: 'baseline',
  dpr: 1,
  markerCount: 10_000,
  pointCount: 100_000,
  operations: Object.keys(streamingOperations)
} as const;

const matrix = { category: 'matrix', dpr: 1, markerCount: 10_000, pointCount: 10_000 } as const;

export const profiles = [
  { ...streaming, name: 'required' },
  { ...streaming, name: 'stress-dpr2', dpr: 2 },
  { ...streaming, name: 'stress-million-points', pointCount: 1_000_000 },
  { ...streaming, name: 'stress-translucent', mode: 'translucent' },
  {
    ...matrix,
    name: 'shader-coverage',
    markerCount: shaderCoverageMarkerCount,
    pointCount: 1,
    operations: ['shader-coverage-camera-motion']
  },
  {
    ...matrix,
    name: 'partitioned-storage',
    pointCount: 1_000_000,
    operations: ['partitioned-storage-update', 'partitioned-storage-pick']
  },
  {
    ...matrix,
    name: 'mesh-updates',
    operations: ['mesh-instance-edit', 'mesh-derived-geometry-update', 'mesh-texture-replacement']
  },
  {
    ...matrix,
    name: 'labels-10k',
    operations: ['label-numeric-publication', 'label-text-preparation', 'label-glyph-pick']
  },
  { ...matrix, name: 'camera-composition', operations: ['camera-composition-edit'] },
  { ...matrix, name: 'body-edits', operations: ['body-declarative-edit', 'body-bulk-assignment'] },
  { ...matrix, name: 'layer-tracking', operations: ['layer-edit', 'layer-reinsertion'] },
  { ...matrix, name: 'lazy-recovery', markerCount: 1, pointCount: 1, operations: ['scene-reconnect'] }
] as const;

export type ProfileDefinition = (typeof profiles)[number];
export type WorkloadProfile = Omit<ProfileDefinition, 'category'> & {
  mode: 'baseline' | 'translucent' | Extract<ProfileDefinition, { category: 'matrix' }>['name'];
  translucent: boolean;
};

export function resolveProfile(name: string | null): ProfileDefinition {
  const requested = name ?? 'required';
  const profile = profiles.find(entry => entry.name === requested);
  if (!profile) throw new RangeError(`Unknown Scene workload profile: ${JSON.stringify(requested)}`);
  return profile;
}
