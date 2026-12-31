// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { PRIMITIVE_ENCLOSING_RADII } from '../../math/primitive-bounds.js';
import type { PrimitiveKind } from '../../math/primitive-geometry.js';
import { MARKER, markerOffset } from '../../records/layouts/built-ins.js';
import type { RecordPublicationRange } from '../../records/packed-record-source.js';
import type { PackedSourcePublication } from '../../records/packed-source-publication.js';
import { INVALID_RECORD, RecordStorage, type RecordIssue, type PreparedSourceCache } from '../../records/storage.js';
import type { FlagPrefixIndex } from '../../structures/flag-prefix-index.js';
import { MarkerBoundsIndex, type MarkerBounds } from './bounds.js';

function validateMarkerRange(view: DataView, start: number, end: number) {
  for (let index = start; index < end; index++) {
    if (scanRecord(view, index * MARKER.stride, 'validate')) return false;
  }
  return true;
}
const FACE_ALPHA_OFFSET = markerOffset.color + 3;
const OUTLINE_ALPHA_OFFSET = markerOffset['outline-color'] + 3;
const PARTIAL_FACE_ALPHA = 2;
const PARTIAL_OUTLINE_ALPHA = 4;
const VISIBLE_OUTLINE_ALPHA = 8;
const OPAQUE_FACE_ALPHA = 16;
const OPAQUE_OUTLINE_ALPHA = 32;

const preparedSources: PreparedSourceCache<MarkerBoundsIndex> = new WeakMap();

export class MarkerInstanceBuffer extends RecordStorage<MarkerBoundsIndex> {
  protected readonly preparedSources = preparedSources;
  #alphaStatus?: ReturnType<typeof markerAlphaStatus>;
  #boundsStatus?: { bounds: MarkerBounds | null; count: number; version: number };
  #status?: { issues: ReadonlySet<RecordIssue>; version: number };

  /** Bounds each record with the local bounds of the primitive kind that its layer draws. */
  constructor(kind: PrimitiveKind) {
    super({
      stride: MARKER.stride,
      flags: 6,
      label: 'marker',
      format: kind,
      index: new MarkerBoundsIndex(PRIMITIVE_ENCLOSING_RADII[kind])
    });
  }

  get ready(): boolean {
    return this.getIssues().size === 0;
  }

  protected commitRange(source: ArrayBufferView, range: RecordPublicationRange): void {
    this.#commitRanges(source, [range]);
  }

  /** Checks the candidate before modifying captured bytes, bounds, or validity flags. */
  capturePublication(publication: PackedSourcePublication): boolean {
    if (!this.validatePublication(publication, validateMarkerRange)) return false;
    const { bytes: source, ranges } = publication;
    if (ranges.length) this.#commitRanges(source, ranges);
    return true;
  }

  #commitRanges(source: ArrayBufferView, ranges: readonly RecordPublicationRange[]): void {
    const ownedBytes = this.writable();
    if (!ownedBytes) return;
    const [first] = ranges;
    if (ranges.length === 1 && first?.count === this.capacity) {
      this.copyRecords(source, ownedBytes, first);
      this.validateRecords();
    } else {
      const view = this.dataView;
      if (!view) return;
      for (const range of ranges) {
        this.copyRecords(source, ownedBytes, range);
        for (let index = range.start; index < range.start + range.count; index++) {
          this.summary.updateFlags(index, scanRecord(view, index * MARKER.stride, 'normalize'));
        }
      }
      this.index.updateRanges(view, ranges, this.capacity);
    }
    this.version += 1;
  }

  getIssues(): ReadonlySet<RecordIssue> {
    if (this.#status?.version !== this.version) this.#status = { issues: this.recordIssues(), version: this.version };
    return this.#status.issues;
  }

  getBounds(count: number): MarkerBounds | null {
    const resolvedCount = Math.min(Math.max(0, count), this.capacity);
    if (this.#boundsStatus?.version === this.version && this.#boundsStatus.count === resolvedCount) {
      return this.#boundsStatus.bounds;
    }
    const bounds = this.index.getBounds(resolvedCount, this.dataView);
    this.#boundsStatus = { bounds, count: resolvedCount, version: this.version };
    return bounds;
  }

  protected validateRecords(): void {
    const view = this.dataView;
    if (!view) return;
    const count = this.capacity;
    this.index.reset(count);
    for (let index = 0; index < count; index++) {
      this.summary.setInitialFlags(index, scanRecord(view, index * MARKER.stride, 'normalize'));
    }
    this.summary.finishInitialFlags();
    this.index.updateRanges(view, [{ start: 0, count }], count);
  }

  getAlphaStatus(count: number) {
    if (this.#alphaStatus?.version === this.version && this.#alphaStatus.count === count) return this.#alphaStatus;
    return (this.#alphaStatus = markerAlphaStatus(this.summary, count, this.version));
  }
}

function markerAlphaStatus(summary: FlagPrefixIndex, count: number, version: number) {
  return {
    count,
    opaqueFace: summary.has(OPAQUE_FACE_ALPHA, count),
    opaqueOutline: summary.has(OPAQUE_OUTLINE_ALPHA, count),
    partialFace: summary.has(PARTIAL_FACE_ALPHA, count),
    partialOutline: summary.has(PARTIAL_OUTLINE_ALPHA, count),
    version,
    visibleOutline: summary.has(VISIBLE_OUTLINE_ALPHA, count)
  } as const;
}

// Normalize rotations only in the owned snapshot to preserve producer bytes.
// eslint-disable-next-line max-statements -- @hotpath Scalar loads avoid per-record allocations.
function scanRecord(view: DataView, offset: number, mode: 'validate' | 'normalize'): number {
  const x = view.getFloat32(offset + markerOffset.position, true);
  const y = view.getFloat32(offset + markerOffset.position + 4, true);
  const z = view.getFloat32(offset + markerOffset.position + 8, true);
  const rotation = offset + markerOffset.orientation;
  const qx = view.getFloat32(rotation, true);
  const qy = view.getFloat32(rotation + 4, true);
  const qz = view.getFloat32(rotation + 8, true);
  const qw = view.getFloat32(rotation + 12, true);
  const sx = view.getFloat32(offset + markerOffset.scale, true);
  const sy = view.getFloat32(offset + markerOffset.scale + 4, true);
  const sz = view.getFloat32(offset + markerOffset.scale + 8, true);
  const lengthSquared = qx * qx + qy * qy + qz * qz + qw * qw;
  const valid = Number.isFinite(x + y + z + qx + qy + qz + qw + sx + sy + sz) && lengthSquared !== 0;
  if (mode === 'validate') return valid ? 0 : INVALID_RECORD;
  if (valid && lengthSquared !== 1) {
    const inverse = 1 / Math.sqrt(lengthSquared);
    view.setFloat32(rotation, qx * inverse, true);
    view.setFloat32(rotation + 4, qy * inverse, true);
    view.setFloat32(rotation + 8, qz * inverse, true);
    view.setFloat32(rotation + 12, qw * inverse, true);
  }
  const flags = markerAlphaFlags(view, offset);
  return valid ? flags : flags | INVALID_RECORD;
}

function markerAlphaFlags(view: DataView, offset: number): number {
  const faceAlpha = view.getUint8(offset + FACE_ALPHA_OFFSET);
  const outlineAlpha = view.getUint8(offset + OUTLINE_ALPHA_OFFSET);
  const face = faceAlpha === 255 ? OPAQUE_FACE_ALPHA : faceAlpha ? PARTIAL_FACE_ALPHA : 0;
  if (!outlineAlpha) return face;
  return face | VISIBLE_OUTLINE_ALPHA | (outlineAlpha === 255 ? OPAQUE_OUTLINE_ALPHA : PARTIAL_OUTLINE_ALPHA);
}
