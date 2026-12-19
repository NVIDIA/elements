// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { getCustomElementRegistry } from '@nvidia-elements/core/internal';

interface AssociationOptions<T extends HTMLElement> {
  readonly id: () => string;
  readonly element: () => HTMLElement | null;
  readonly accepts: (element: HTMLElement) => element is T;
  readonly changed: (target: T | undefined) => void;
  readonly implicit?: boolean;
}

/** Resolves ongoing relationships within the current tree and observes replacement. */
export class AssociationController<T extends HTMLElement> implements ReactiveController {
  #target?: T;
  #observer?: MutationObserver;
  #targetObserver?: MutationObserver;
  #observedCandidate?: HTMLElement;
  #observedRoot?: Document | ShadowRoot;
  #pending = new WeakMap<HTMLElement, CustomElementRegistry>();

  constructor(
    private readonly host: HTMLElement & ReactiveControllerHost,
    private readonly options: AssociationOptions<T>
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.#observer = new MutationObserver(() => this.#refresh());
    this.#observer.observe(this.host.getRootNode(), {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['id']
    });
    this.#refresh();
  }

  hostUpdate(): void {
    this.#refresh();
  }

  hostDisconnected(): void {
    this.#observer?.disconnect();
    this.#targetObserver?.disconnect();
    this.#targetObserver = undefined;
    this.#observedCandidate = undefined;
    this.#observedRoot = undefined;
    this.#setTarget(undefined);
  }

  /** Resolves current attributes and references before asynchronous host updates. */
  get target(): T | undefined {
    const candidate = this.#candidate();
    return this.host.isConnected && candidate?.isConnected && this.options.accepts(candidate) ? candidate : undefined;
  }

  #candidate(): HTMLElement | null {
    const explicit = this.options.element();
    const id = this.options.id();
    return explicit ?? (id ? this.#find(id) : this.#ancestor());
  }

  #refresh(): void {
    if (!this.host.isConnected) return;
    const candidate = this.#candidate();
    this.#observeCandidate(candidate);
    this.#observeUpgrades(candidate);
    this.#setTarget(candidate?.isConnected && this.options.accepts(candidate) ? candidate : undefined);
  }

  #find(id: string): HTMLElement | null {
    const root = this.host.getRootNode();
    if (root instanceof Document || root instanceof ShadowRoot) return root.getElementById(id);
    return null;
  }

  #ancestor(): HTMLElement | null {
    if (!this.options.implicit) return null;
    let current = this.host.parentElement;
    while (current && !this.options.accepts(current)) current = current.parentElement;
    return current;
  }

  #observeUpgrades(candidate: HTMLElement | null): void {
    if (this.options.element() || this.options.id()) {
      if (candidate && !this.options.accepts(candidate)) this.#observeUpgrade(candidate);
      return;
    }
    if (!this.options.implicit) return;
    for (let ancestor = this.host.parentElement; ancestor && ancestor !== candidate; ancestor = ancestor.parentElement)
      this.#observeUpgrade(ancestor);
  }

  #observeUpgrade(candidate: HTMLElement): void {
    if (!candidate.localName.includes('-')) return;
    const registry = getCustomElementRegistry(candidate);
    if (!registry || registry.get(candidate.localName) || this.#pending.get(candidate) === registry) return;
    this.#pending.set(candidate, registry);
    const controller = new WeakRef(this);
    const reference = new WeakRef(candidate);
    void registry.whenDefined(candidate.localName).then(() => {
      const owner = controller.deref();
      const element = reference.deref();
      if (
        owner?.host.isConnected &&
        element &&
        getCustomElementRegistry(element) === registry &&
        owner.#isRelevantCandidate(element)
      ) {
        owner.#refresh();
      }
    });
  }

  #isRelevantCandidate(candidate: HTMLElement): boolean {
    if (this.options.element() || this.options.id()) return this.#candidate() === candidate;
    if (!this.options.implicit) return false;
    for (let ancestor = this.host.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor === candidate) return true;
      if (this.options.accepts(ancestor)) return false;
    }
    return false;
  }

  #observeCandidate(candidate: HTMLElement | null): void {
    const previousRoot = candidate === this.#observedCandidate ? this.#observedRoot : undefined;
    this.#observedCandidate = candidate ?? undefined;
    const root = candidate?.getRootNode();
    // Keep observing the known root while a direct reference is temporarily detached.
    const observedRoot = root instanceof Document || root instanceof ShadowRoot ? root : previousRoot;
    if (observedRoot === this.#observedRoot) return;
    this.#targetObserver?.disconnect();
    this.#targetObserver = undefined;
    this.#observedRoot = observedRoot;
    if (observedRoot && observedRoot !== this.host.getRootNode()) {
      this.#targetObserver = new MutationObserver(() => this.#refresh());
      this.#targetObserver.observe(observedRoot, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['id']
      });
    }
  }

  #setTarget(target: T | undefined): void {
    if (target === this.#target) return;
    this.#target = target;
    this.options.changed(target);
  }
}
