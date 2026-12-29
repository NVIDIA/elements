// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveControllerHost } from 'lit';

import type { GestureInput } from '@nvidia-elements/core/internal';

import { isInteractiveLayer } from '../target.js';
import { PickCoordinator } from './coordinator.js';
import {
  copyPickHit,
  requestScenePick,
  type PickScope,
  type SceneClick,
  type ScenePickDriver,
  type ScenePickHit,
  type ScenePickResult
} from './routing.js';
import type { PickCompletion, PickRequest, PickRequestKind } from './types.js';

type PickHost = HTMLElement & ReactiveControllerHost & { readonly ready: Promise<void> };
type UnhandledPointerInput = {
  readonly event: PointerEvent;
  readonly kind: Exclude<PickRequestKind, 'hover'> | 'pointermove' | 'pointercancel' | 'lostpointercapture';
};

const CANVAS_POINTER_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'click'] as const;
const CANVAS_EXIT_EVENTS = ['lostpointercapture', 'pointerleave', 'pointercancel'] as const;

export class PickController implements ReactiveController {
  #canvas?: HTMLCanvasElement;
  #coordinator: PickCoordinator;
  #epoch = 0;
  readonly #driver: ScenePickDriver;
  readonly #hasInteractiveTargets: () => boolean;
  readonly #host: PickHost;
  readonly #gesturePointerDownEvents = new WeakSet<PointerEvent>();
  #hoverHit: ScenePickHit | null = null;
  #invalidation = new DOMException('The scene is unavailable for picking.', 'AbortError');
  readonly #pendingEvents = new Map<PickRequest, PointerEvent>();
  readonly #updateClickSource: (hit: ScenePickHit | null) => HTMLElement;

  constructor(options: {
    readonly driver: ScenePickDriver;
    readonly hasInteractiveTargets: () => boolean;
    readonly host: PickHost;
    readonly updateClickSource: (hit: ScenePickHit | null) => HTMLElement;
  }) {
    this.#driver = options.driver;
    this.#hasInteractiveTargets = options.hasInteractiveTargets;
    this.#host = options.host;
    this.#updateClickSource = options.updateClickSource;
    this.#coordinator = this.#createCoordinator();
    options.host.addController(this);
  }

  hostConnected(): void {
    this.#host.addEventListener('nve-gesture-input', this.#handleGestureInput as EventListener);
  }

  hostDisconnected(): void {
    this.#host.removeEventListener('nve-gesture-input', this.#handleGestureInput as EventListener);
    this.#bindCanvas(undefined);
    this.invalidate(new DOMException('The scene disconnected while picking.', 'AbortError'));
  }

  pick(clientX: number, clientY: number): Promise<ScenePickHit | null> {
    assertFiniteCoordinate(clientX, 'clientX');
    assertFiniteCoordinate(clientY, 'clientY');
    if (!this.#host.isConnected) {
      return Promise.reject(new DOMException('The scene is not connected.', 'InvalidStateError'));
    }
    return this.#createResolver(clientX, clientY, 'all')();
  }

  bindCanvas(canvas: HTMLCanvasElement): void {
    this.#bindCanvas(canvas);
  }

  handleUnhandledPointer(input: UnhandledPointerInput): void {
    if (input.kind === 'lostpointercapture' || input.kind === 'pointercancel') {
      this.#handlePointerExit(input.event);
      return;
    }
    if (!this.#hasInteractiveTargets()) {
      this.#resetAutomaticInteraction();
      return;
    }
    const { event, kind } = input;
    if (kind !== 'pointermove') event.stopImmediatePropagation();
    const resolve = this.#createResolver(event.clientX, event.clientY, 'interactive');
    const handle = this.#coordinator.request(kind === 'pointermove' ? 'hover' : kind, resolve);
    this.#pendingEvents.set(handle.request, event);
    void handle.result.catch(() => this.#pendingEvents.delete(handle.request));
  }

  /** Cancels stale hover readback and leaves the current hit when the pointer exits the canvas. */
  readonly #handlePointerExit = (event: PointerEvent): void => {
    if (isInsideScene(this.#host, event.relatedTarget)) return;
    this.#coordinator.cancelHover();
    const previous = this.#hoverHit;
    this.#hoverHit = null;
    if (previous) this.#dispatchHoverEvent('leave', previous);
  };

  reconcileInteractionAvailability(): void {
    if (!this.#hasInteractiveTargets()) this.#resetAutomaticInteraction();
  }

  invalidate(reason: DOMException): void {
    this.#epoch += 1;
    this.#invalidation = reason;
    this.#clearAutomaticInteraction();
  }

  readonly #handleCanvasPointer = (event: PointerEvent): void => {
    if (this.#gesturePointerDownEvents.has(event)) return;
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- This is the DOM getter for the stop-propagation flag.
    if (event.cancelBubble) return;
    switch (event.type) {
      case 'pointerdown':
      case 'pointermove':
      case 'pointerup':
      case 'click':
        this.handleUnhandledPointer({ event, kind: event.type });
        break;
    }
  };

  readonly #handleGestureInput = (event: CustomEvent<GestureInput>): void => {
    const input = event.detail;
    if (input.kind === 'wheel') return;
    if (input.kind === 'pointerdown') {
      if (input.event.button === 2) return;
      this.#gesturePointerDownEvents.add(input.event);
      this.handleUnhandledPointer({ event: input.event, kind: 'pointerdown' });
    } else if (input.reason === 'up') {
      if (input.event.button !== 2) this.handleUnhandledPointer({ event: input.event, kind: 'pointerup' });
    } else if (input.reason === 'buttons-released') {
      this.handleUnhandledPointer({ event: input.event, kind: 'pointermove' });
    } else {
      this.#handlePointerExit(input.event);
    }
  };

  #bindCanvas(canvas: HTMLCanvasElement | undefined): void {
    if (canvas === this.#canvas) return;
    for (const type of CANVAS_POINTER_EVENTS) this.#canvas?.removeEventListener(type, this.#handleCanvasPointer);
    for (const type of CANVAS_EXIT_EVENTS) this.#canvas?.removeEventListener(type, this.#handlePointerExit);
    this.#canvas = canvas;
    if (!canvas) return;
    for (const type of CANVAS_POINTER_EVENTS) canvas.addEventListener(type, this.#handleCanvasPointer);
    for (const type of CANVAS_EXIT_EVENTS) canvas.addEventListener(type, this.#handlePointerExit);
  }

  #createResolver(clientX: number, clientY: number, scope: PickScope): () => Promise<ScenePickHit | null> {
    const epoch = this.#epoch;
    const ready = this.#host.ready;
    return () =>
      ready.then(() => {
        this.#assertEpoch(epoch);
        const canvas = this.#canvas;
        if (!canvas) throw new DOMException('The scene canvas is unavailable.', 'InvalidStateError');
        return requestScenePick({ canvas, clientX, clientY, driver: this.#driver, scope }).then(
          result => {
            this.#assertEpoch(epoch);
            if (result && scope === 'interactive' && !this.#isCurrentInteractiveResult(result)) return null;
            return result ? copyPickHit(result) : null;
          },
          (error: unknown) => {
            if (epoch !== this.#epoch) throw this.#invalidation;
            throw error;
          }
        );
      });
  }

  #assertEpoch(epoch: number): void {
    if (epoch !== this.#epoch) throw this.#invalidation;
    if (!this.#host.isConnected) throw new DOMException('The scene is not connected.', 'InvalidStateError');
  }

  #isCurrentInteractiveResult(result: ScenePickResult): boolean {
    const { layer } = result;
    return isInteractiveLayer(layer) && layer.closest('nve-scene') === this.#host && layer.closest('[hidden]') === null;
  }

  #createCoordinator(): PickCoordinator {
    return new PickCoordinator({
      onComplete: completion => this.#handleCompletion(completion),
      onStaleHover: request => this.#pendingEvents.delete(request)
    });
  }

  #resetAutomaticInteraction(): void {
    if (this.#pendingEvents.size === 0 && this.#hoverHit === null) return;
    this.#clearAutomaticInteraction();
  }

  #clearAutomaticInteraction(): void {
    this.#pendingEvents.clear();
    this.#hoverHit = null;
    this.#coordinator = this.#createCoordinator();
  }

  #handleCompletion(completion: PickCompletion): void {
    const event = this.#pendingEvents.get(completion.request);
    this.#pendingEvents.delete(completion.request);
    if (!event || !this.#host.isConnected) return;
    if (completion.request.kind === 'hover') this.#updateHover(completion.hit);
    else this.#dispatchResolvedPointer(event, completion.hit);
  }

  #updateHover(next: ScenePickHit | null): void {
    const previous = this.#hoverHit;
    if (isSameHoverTarget(previous, next)) {
      this.#hoverHit = next;
      return;
    }
    if (previous) this.#dispatchHoverEvent('leave', previous);
    this.#hoverHit = next;
    if (next) this.#dispatchHoverEvent('enter', next);
  }

  #dispatchResolvedPointer(event: PointerEvent, hit: ScenePickHit | null): void {
    const target = hit?.element ?? this.#host;
    const source = event.type === 'click' ? this.#updateClickSource(hit) : undefined;
    const synthetic = createSyntheticPointerEvent(event.type, event);
    target.dispatchEvent(synthetic);
    if (event.type === 'click' && hit && source) {
      const detail: SceneClick = Object.freeze({ ...hit, source });
      hit.element.dispatchEvent(createSceneInteractionEvent('nve-scene-click', detail));
    }
  }

  #dispatchHoverEvent(kind: 'enter' | 'leave', hit: ScenePickHit): void {
    hit.element.dispatchEvent(createSceneInteractionEvent(`nve-scene-pointer${kind}`, hit));
  }
}

function isInsideScene(host: HTMLElement, target: EventTarget | null): boolean {
  return (
    target instanceof Node && (target === host || host.contains(target) || host.shadowRoot?.contains(target) === true)
  );
}

function assertFiniteCoordinate(value: number, name: string): void {
  if (typeof value !== 'number') throw new TypeError(`${name} must be a number.`);
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite.`);
}

function isSameHoverTarget(previous: ScenePickHit | null, next: ScenePickHit | null): boolean {
  if (!previous || !next || previous.layer !== next.layer) return false;
  if (previous.featureId !== undefined || next.featureId !== undefined) return previous.featureId === next.featureId;
  return isSamePickTarget(previous.target, next.target);
}

function isSamePickTarget(previous: ScenePickHit['target'], next: ScenePickHit['target']): boolean {
  if (previous.kind === 'surface' || next.kind === 'surface') return previous.kind === next.kind;
  return (
    previous.kind === next.kind &&
    (previous.index === next.index || (Number.isNaN(previous.index) && Number.isNaN(next.index)))
  );
}

function createSyntheticPointerEvent(type: string, source: PointerEvent): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    altKey: source.altKey,
    button: source.button,
    buttons: source.buttons,
    clientX: source.clientX,
    clientY: source.clientY,
    ctrlKey: source.ctrlKey,
    metaKey: source.metaKey,
    pointerId: source.pointerId,
    pointerType: source.pointerType,
    pressure: source.pressure,
    screenX: source.screenX,
    screenY: source.screenY,
    shiftKey: source.shiftKey
  });
}

function createSceneInteractionEvent<Detail extends ScenePickHit>(
  type: 'nve-scene-click' | 'nve-scene-pointerenter' | 'nve-scene-pointerleave',
  detail: Detail
): CustomEvent<Detail> {
  return new CustomEvent(type, {
    bubbles: true,
    cancelable: false,
    composed: true,
    detail
  });
}
