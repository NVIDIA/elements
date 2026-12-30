// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as gpu from '../../gpu/platform.js';
import { BUFFER_USAGE } from '../../gpu/platform.js';
import { reconstructWorldPosition } from '../../interaction/picking/coordinates.js';
import type { Matrix4, Vec3 } from '../../math/types.js';

/** A renderer-owned target snapshot retained until its asynchronous map completes. */
interface PickFrame<T> {
  readonly decodeTarget: (id: number) => T | undefined;
  readonly inverseViewProjection: Matrix4;
}

interface PickPixel {
  readonly depth: number;
  /** ID zero means that no geometry covered the pixel. */
  readonly id: number;
}

interface PickPixelResult<T> {
  readonly target: T;
  readonly worldPosition: Vec3;
}

type PickReadbackDevice = gpu.SceneGPUDevice & Pick<gpu.SceneGPUBufferUploadDevice, 'createBuffer'>;

export interface PickTextures {
  readonly depth: gpu.SceneGPUTexture;
  readonly id: gpu.SceneGPUTexture;
}

interface PickReadbackRequest<T> {
  readonly frame: PickFrame<T>;
  readonly pixel: { readonly x: number; readonly y: number };
  readonly size: { readonly height: number; readonly width: number };
}

const MAP_READ = 0x01;
const PIXEL_ROW_BYTES = 256;
const READBACK_BYTES = PIXEL_ROW_BYTES * 2;
const READBACK_POOL_CAPACITY = 4;

/**
 * Copies the ID and depth attachments into one aligned map-read buffer.
 *
 * Outstanding requests own their buffers until mapping completes. Sequential
 * requests reuse a small pool, avoiding allocation churn without stalling the
 * render path or allowing concurrent maps to share a buffer.
 */
export class PickReadback<T> {
  #available: gpu.SceneGPUBuffer[] = [];
  readonly #device: PickReadbackDevice;
  #disposed = false;

  constructor(device: PickReadbackDevice) {
    this.#device = device;
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const buffer of this.#available) buffer.destroy();
    this.#available = [];
  }

  copy(
    options: PickReadbackRequest<T> & {
      readonly encoder: gpu.SceneGPUCommandEncoder;
      readonly textures: PickTextures;
    }
  ): Promise<PickPixelResult<T> | null> {
    const { encoder, pixel, textures } = options;
    if (!encoder.copyTextureToBuffer) return Promise.resolve(null);
    const buffer = this.#acquireBuffer();
    try {
      const extent = { width: 1, height: 1 };
      const origin = { x: pixel.x, y: pixel.y };
      const layout = { buffer, bytesPerRow: PIXEL_ROW_BYTES };
      encoder.copyTextureToBuffer({ texture: textures.id, origin }, layout, extent);
      encoder.copyTextureToBuffer({ texture: textures.depth, origin }, { ...layout, offset: PIXEL_ROW_BYTES }, extent);
    } catch (error) {
      this.#releaseBuffer(buffer, false);
      throw error;
    }
    // Mapping before the caller submits the encoder leaves the buffer mapped
    // during submit, which WebGPU rejects. A microtask lets the caller submit
    // the recorded copies before mapAsync begins without waiting for GPU work.
    return Promise.resolve().then(() => this.#map(buffer, options));
  }

  async #map(
    buffer: gpu.SceneGPUBuffer,
    { frame, pixel, size }: PickReadbackRequest<T>
  ): Promise<PickPixelResult<T> | null> {
    let reusable = false;
    try {
      if (!buffer.mapAsync || !buffer.getMappedRange) return null;
      await buffer.mapAsync(MAP_READ);
      const bytes = new Uint8Array(buffer.getMappedRange());
      const sample = decodePickPixel(bytes);
      const target = sample.id === 0 ? undefined : frame.decodeTarget(sample.id);
      if (target === undefined || !Number.isFinite(sample.depth)) {
        reusable = true;
        return null;
      }
      const worldPosition = reconstructWorldPosition({
        inverseViewProjection: frame.inverseViewProjection,
        pixel,
        depth: sample.depth,
        size
      });
      reusable = true;
      return { target, worldPosition };
    } finally {
      buffer.unmap?.();
      this.#releaseBuffer(buffer, reusable);
    }
  }

  #acquireBuffer(): gpu.SceneGPUBuffer {
    if (this.#disposed) throw new DOMException('The pick readback is disposed.', 'InvalidStateError');
    return (
      this.#available.pop() ??
      this.#device.createBuffer({ size: READBACK_BYTES, usage: BUFFER_USAGE.COPY_DST | BUFFER_USAGE.MAP_READ })
    );
  }

  #releaseBuffer(buffer: gpu.SceneGPUBuffer, reusable: boolean): void {
    if (!reusable || this.#disposed || this.#available.length >= READBACK_POOL_CAPACITY) {
      buffer.destroy();
      return;
    }
    this.#available.push(buffer);
  }
}

export function decodePickPixel(bytes: Uint8Array): PickPixel {
  if (bytes.byteLength < PIXEL_ROW_BYTES + 4) return { depth: Number.NaN, id: 0 };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { depth: view.getFloat32(PIXEL_ROW_BYTES, true), id: view.getUint32(0, true) };
}
