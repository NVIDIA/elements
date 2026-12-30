// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as decoders from './decoders.js';
import { getGeometryDecoder, inferGeometryFormat } from './decoders.js';
import { MAX_GEOMETRY_BYTES } from './limits.js';
import type { SceneBodyGeometry } from './types.js';

/** File decoding options shared by loading helpers. */
export interface DecodeGeometryOptions {
  readonly format: decoders.SceneGeometryFormat;
  readonly signal?: AbortSignal;
  /** Sub-asset fragment passed unchanged to the decoder. */
  readonly fragment?: string;
}

/** Geometry file loading options. An omitted format uses the URL extension. */
export interface LoadGeometryOptions {
  readonly format?: decoders.SceneGeometryFormat;
  readonly signal?: AbortSignal;
}

/**
 * Decodes body geometry without an element, registration, or WebGPU. Uses the shared lazy
 * decoder registry and requires an explicit format. Captures an ArrayBuffer or the selected
 * byte range of an array view before asynchronous decoding; preserves coordinates and units.
 * The optional signal cancels work. Fragment passes unchanged to the decoder, including #
 * when supplied. STL ignores fragments. File input has a 256 MiB limit.
 */
export async function decodeGeometry(
  bytes: ArrayBuffer | ArrayBufferView,
  options: DecodeGeometryOptions
): Promise<SceneBodyGeometry> {
  options.signal?.throwIfAborted();
  const loader = getGeometryDecoder(options.format);
  const captured = captureGeometryBytes(bytes, options.signal);
  return decodeOwnedGeometry(loader, captured, {
    fragment: options.fragment ?? '',
    signal: options.signal
  });
}

/**
 * Fetches and decodes body nodes independently of any scene element or WebGPU device.
 * Omitted format uses the case-insensitive URL path extension, ignoring query and fragment;
 * unsupported or missing extensions reject before fetching. An explicit format overrides
 * dispatch. The original fragment, including # and percent escapes, passes to the decoder
 * for sub-asset selection. Accepts an abort signal and enforces a 256 MiB file limit on
 * response headers and streamed bytes. Does not change file coordinates or units.
 */
export async function loadGeometry(url: string | URL, options: LoadGeometryOptions = {}): Promise<SceneBodyGeometry> {
  options.signal?.throwIfAborted();
  const format = options.format ?? inferGeometryFormat(url);
  const loader = getGeometryDecoder(format);
  const text = String(url);
  const hash = text.indexOf('#');
  const fragment = hash < 0 ? '' : text.slice(hash);
  const bytes = await fetchGeometryBytes(url, options.signal);
  return decodeOwnedGeometry(loader, bytes, { fragment, signal: options.signal });
}

async function decodeOwnedGeometry(
  loader: decoders.GeometryDecoderLoader,
  bytes: Uint8Array<ArrayBuffer>,
  options: decoders.GeometryDecoderOptions
): Promise<SceneBodyGeometry> {
  options.signal?.throwIfAborted();
  const decoder = await loader();
  options.signal?.throwIfAborted();
  const geometry = await decoder.decode.call(undefined, bytes, options);
  options.signal?.throwIfAborted();
  return geometry;
}

/** Captures only the selected byte range before asynchronous decoding. */
export function captureGeometryBytes(
  bytes: ArrayBuffer | ArrayBufferView,
  signal?: AbortSignal
): Uint8Array<ArrayBuffer> {
  signal?.throwIfAborted();
  if (!(bytes instanceof ArrayBuffer) && !ArrayBuffer.isView(bytes))
    throw new TypeError('body bytes must be an ArrayBuffer or a byte view.');
  if (bytes.byteLength > MAX_GEOMETRY_BYTES) throw new RangeError('body file exceeds the byte limit.');
  return bytes instanceof ArrayBuffer
    ? new Uint8Array(bytes).slice()
    : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice();
}

/** Fetches one bounded file without selecting or importing a decoder. */
export async function fetchGeometryBytes(url: string | URL, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  signal?.throwIfAborted();
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`body request failed: ${response.status}.`);
  const body = response.body;
  if (Number(response.headers.get('content-length')) > MAX_GEOMETRY_BYTES) {
    await body?.cancel();
    throw new RangeError('body file exceeds the byte limit.');
  }
  if (!body) throw new Error('body response has no body.');
  const reader = body.getReader();
  try {
    return await readGeometryStream(reader, signal);
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

async function readGeometryStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal?: AbortSignal
): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    signal?.throwIfAborted();
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_GEOMETRY_BYTES) throw new RangeError('body file exceeds the byte limit.');
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
