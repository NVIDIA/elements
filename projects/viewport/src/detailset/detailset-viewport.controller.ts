// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveControllerHost } from 'lit';

import type { ViewportTarget, ViewportTransform } from '../internal/viewport.types.js';

type DetailSetViewportHost = HTMLElement & ReactiveControllerHost;

interface DetailSetViewportDelegate {
  readonly viewportChanged: () => void;
}

/** Associates a detailset with its viewport and tracks intersection, camera scale, and document visibility. */
export class DetailSetViewportController implements ReactiveController {
  readonly #host: DetailSetViewportHost;
  readonly #delegate: DetailSetViewportDelegate;
  #candidate: HTMLElement | null = null;
  #slotRoot: ShadowRoot | null = null;
  #viewport?: ViewportTarget;
  #document?: Document;
  #observer?: IntersectionObserver;
  #intersecting = false;
  #scale = 1;

  constructor(host: DetailSetViewportHost, delegate: DetailSetViewportDelegate) {
    this.#host = host;
    this.#delegate = delegate;
    host.addController(this);
  }

  hostConnected(): void {
    this.#syncAssociation();
  }

  hostDisconnected(): void {
    this.#setViewportListeners(null);
    this.#unbind();
  }

  get scale(): number {
    return this.#scale;
  }

  isAssociated(): boolean {
    return this.#viewport !== undefined;
  }

  isEligible(): boolean {
    return Boolean(this.#viewport && this.#host.isConnected && !this.#host.ownerDocument.hidden && this.#intersecting);
  }

  #syncAssociation = (): void => {
    const { viewport, slot } = findViewportAssociation(this.#host);
    this.#setViewportListeners(viewport);
    const source = isReadyViewport(viewport) && slot?.name === '' ? viewport : undefined;
    if (source === this.#viewport) return;

    this.#unbind();
    if (source) {
      this.#bind(source);
    } else {
      this.#delegate.viewportChanged();
    }
  };

  #setViewportListeners(candidate: HTMLElement | null): void {
    if (candidate !== this.#candidate) {
      this.#candidate?.removeEventListener('viewport-ready', this.#syncAssociation);
      this.#candidate = candidate;
      candidate?.addEventListener('viewport-ready', this.#syncAssociation);
    }
    const slotRoot = candidate?.shadowRoot ?? null;
    if (slotRoot !== this.#slotRoot) {
      this.#slotRoot?.removeEventListener('slotchange', this.#syncAssociation);
      this.#slotRoot = slotRoot;
      slotRoot?.addEventListener('slotchange', this.#syncAssociation);
    }
  }

  #bind(viewport: ViewportTarget): void {
    this.#viewport = viewport;
    this.#scale = viewport.getTransform().scale;

    viewport.addEventListener('viewport-change', this.#cameraChanged as EventListener);
    this.#document = this.#host.ownerDocument;
    this.#document.addEventListener('visibilitychange', this.#delegate.viewportChanged);

    const observer = new IntersectionObserver(entries => {
      if (observer !== this.#observer || !this.#host.isConnected) return;

      const entry = entries.at(-1);
      if (!entry || entry.isIntersecting === this.#intersecting) return;

      this.#intersecting = entry.isIntersecting;
      this.#delegate.viewportChanged();
    });

    this.#observer = observer;
    observer.observe(this.#host);
    this.#delegate.viewportChanged();
  }

  #unbind(): void {
    this.#observer?.disconnect();
    this.#observer = undefined;

    this.#viewport?.removeEventListener('viewport-change', this.#cameraChanged as EventListener);
    this.#document?.removeEventListener('visibilitychange', this.#delegate.viewportChanged);
    this.#document = undefined;

    this.#viewport = undefined;
    this.#intersecting = false;
  }

  #cameraChanged = (event: CustomEvent<ViewportTransform>): void => {
    const viewport = this.#viewport;
    if (!viewport || event.target !== viewport) return;

    const { scale } = event.detail;
    if (scale === this.#scale) return;

    this.#scale = scale;
    if (this.isEligible()) {
      this.#delegate.viewportChanged();
    }
  };
}

function isReadyViewport(element: HTMLElement | null): element is ViewportTarget {
  return (
    element?.localName === 'nve-viewport' &&
    'getTransform' in element &&
    typeof element.getTransform === 'function' &&
    'hasUpdated' in element &&
    element.hasUpdated === true
  );
}

function findViewportAssociation(element: Element): { viewport: HTMLElement | null; slot: HTMLSlotElement | null } {
  let child = element;
  let parent = child.parentElement;
  while (parent && parent.localName !== 'nve-viewport') {
    child = parent;
    parent = parent.parentElement;
  }

  // Read assignedSlot only to track canvas/overlay changes; discovery follows parentElement.
  return { viewport: parent, slot: parent ? child.assignedSlot : null };
}
