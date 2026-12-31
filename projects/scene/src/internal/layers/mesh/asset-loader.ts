// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { reportError } from '../../diagnostics/reporter.service.js';
import type { ScenePropertyHost } from '../../dom/bind-accessor.js';
import { loadGeometry } from '../body/load.js';
import type { SceneBodyGeometry } from '../body/types.js';
import type { SceneMeshGeometry } from './types.js';

type ApplyGeometry = (geometry: SceneMeshGeometry | null, signal?: AbortSignal) => void | Promise<void>;
const NO_PENDING_LOAD = Promise.resolve();

/** Owns bounded file requests and capture independently of the selected geometry format. */
export class MeshAssetLoader {
  readonly #host: ScenePropertyHost;
  readonly #apply: ApplyGeometry;
  #src = '';
  #request?: AssetRequest;

  /** apply installs decoded geometry, or null while a file is pending, failed, or cleared. */
  constructor(host: ScenePropertyHost, apply: ApplyGeometry) {
    this.#host = host;
    this.#apply = apply;
  }

  get src(): string {
    return this.#src;
  }

  set src(value: string | null | undefined) {
    const next = value ?? '';
    if (typeof next !== 'string') throw new TypeError('Mesh src must be a URL string.');
    if (next === this.#src) return;
    this.#changeSource(next);
  }

  #changeSource(next: string, origin: 'src' | 'geometry' = 'src'): void {
    const previous = this.#src;
    this.cancel();
    if (this.#request?.outcome === 'loaded') this.#request.outcome = 'retryable';
    this.#src = next;
    reportError(this.#host, 'mesh-src');
    if (origin === 'src') void this.#apply(null);
    if (next) this.#queue();
    else this.#request = undefined;
    this.#host.requestUpdate('src', previous);
  }

  get loadComplete(): Promise<void> {
    return this.#request?.promise ?? NO_PENDING_LOAD;
  }

  geometryAssigned(): void {
    this.#changeSource('', 'geometry');
  }

  connect(): void {
    if (this.#src && (!this.#request || this.#request.outcome === 'retryable')) this.#queue();
    else this.#start();
  }

  #queue(): void {
    const request: AssetRequest = Promise.withResolvers();
    this.#request = request;
    // Declarative consumers may rely on diagnostics without awaiting the promise.
    void request.promise.catch(() => {});
    this.#start();
  }

  #start(): void {
    const request = this.#request;
    if (!this.#host.isConnected || !request || request.outcome || request.controller) return;
    request.controller = new AbortController();
    void this.#load(request, request.controller.signal);
  }

  async #load(request: AssetRequest, signal: AbortSignal): Promise<void> {
    try {
      const geometry = await loadGeometry(resolveMeshSrc(this.#src, this.#host.baseURI), { signal });
      if (!this.#isCurrent(request)) return;
      await this.#apply(toMeshGeometry(geometry), signal);
      if (!this.#isCurrent(request)) return;
      request.controller = undefined;
      request.outcome = 'loaded';
      request.resolve();
    } catch (error) {
      if (!this.#isCurrent(request)) return;
      request.controller = undefined;
      request.outcome = 'retryable';
      reportError(
        this.#host,
        'mesh-src',
        `Unable to load mesh src "${this.#src}": ${error instanceof Error ? error.message : String(error)}`
      );
      request.reject(error);
    }
  }

  #isCurrent(request: AssetRequest): boolean {
    return this.#request === request && !request.outcome;
  }

  cancel(): void {
    const request = this.#request;
    if (!request || request.outcome) return;
    request.outcome = 'retryable';
    const error = new DOMException('Mesh load cancelled.', 'AbortError');
    request.controller?.abort(error);
    request.reject(error);
    request.controller = undefined;
  }
}

interface AssetRequest extends PromiseWithResolvers<void> {
  controller?: AbortController;
  outcome?: 'loaded' | 'retryable';
}

/** Accepts decoder output that is one triangle set; hierarchies need the body compiler that mesh pages omit. */
function toMeshGeometry(nodes: SceneBodyGeometry): SceneMeshGeometry | null {
  if (nodes.length === 0) return null;
  const [node] = nodes;
  if (nodes.length === 1 && node?.geometry && isUntransformed(node) && node.color === undefined) return node.geometry;
  throw new TypeError(
    'Mesh src must decode to one untransformed triangle mesh; assign loadGeometry() results to body geometry for hierarchies.'
  );
}

function isUntransformed(node: SceneBodyGeometry[number]): boolean {
  return node.position === undefined && node.orientation === undefined && node.scale === undefined;
}

/** Resolves the request URL while retaining the decoder's original sub-asset fragment. */
function resolveMeshSrc(src: string, baseURI: string): string {
  const url = new URL(src, baseURI);
  const hash = src.indexOf('#');
  url.hash = '';
  return url.href + (hash < 0 ? '' : src.slice(hash));
}
