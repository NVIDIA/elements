// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { LitElement, ReactiveController } from 'lit';
import type { ViewportTarget } from '../internal/viewport.types.js';

/** Owns native intersection and camera facts without measuring layout or scheduling rendering. */
export class DetailsetGeometryController implements ReactiveController {
  #viewport?: ViewportTarget;
  #observer?: IntersectionObserver;
  #intersecting = false;
  #scale = 1;

  constructor(
    readonly host: LitElement,
    readonly changed: () => void
  ) {
    host.addController(this);
  }

  connect(viewport: ViewportTarget): void {
    this.disconnect();
    this.#viewport = viewport;
    this.#scale = viewport.getTransform().scale;
    viewport.addEventListener('viewportchange', this.#cameraChanged);
    this.host.ownerDocument.addEventListener('visibilitychange', this.changed);
    const observer = new IntersectionObserver(entries => {
      if (observer !== this.#observer || !this.host.isConnected) return;
      const entry = entries.at(-1);
      if (!entry || entry.isIntersecting === this.#intersecting) return;
      this.#intersecting = entry.isIntersecting;
      this.changed();
    });
    this.#observer = observer;
    observer.observe(this.host);
    this.changed();
  }

  hostDisconnected(): void {
    this.disconnect();
  }

  disconnect(): void {
    this.#observer?.disconnect();
    this.#observer = undefined;
    this.#viewport?.removeEventListener('viewportchange', this.#cameraChanged);
    this.host.ownerDocument.removeEventListener('visibilitychange', this.changed);
    this.#viewport = undefined;
    this.#intersecting = false;
  }

  get scale(): number {
    return this.#scale;
  }

  relevant(): boolean {
    return Boolean(this.#viewport && this.host.isConnected && !this.host.ownerDocument.hidden && this.#intersecting);
  }

  #cameraChanged = (event: Event): void => {
    const viewport = this.#viewport;
    if (!viewport || event.target !== viewport) return;
    const detail: unknown = event instanceof CustomEvent ? event.detail : undefined;
    const scale =
      typeof detail === 'object' && detail !== null && 'scale' in detail && typeof detail.scale === 'number'
        ? detail.scale
        : viewport.getTransform().scale;
    if (scale === this.#scale) return;
    this.#scale = scale;
    this.changed();
  };
}
