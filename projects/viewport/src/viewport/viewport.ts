// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';
import { query } from 'lit/decorators/query.js';
import { styleMap } from 'lit/directives/style-map.js';
import { audit, finiteOr, nonnegativeFiniteOr, positiveFiniteOr } from '@nvidia-elements/core/internal';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { ViewportTarget } from '../internal/viewport.types.js';
import styles from './viewport.css?inline';
import { ViewportAnimationController } from './viewport-animation.controller.js';
import { ViewportAutoFitController } from './viewport-autofit.controller.js';
import {
  contentBoundsFromClientRects,
  revealTarget,
  type ViewportClientRect,
  type ViewportFitOptions
} from './viewport-fitting.utils.js';
import { ViewportGestureNavigationController } from './viewport-gesture-navigation.controller.js';
import { ViewportNavigationController } from './viewport-navigation.controller.js';
import type { ViewportZoomAction } from './viewport-navigation.types.js';
import type {
  ViewportAnimationOptions,
  ViewportPanBehavior,
  ViewportPoint,
  ViewportRect,
  ViewportRevealOptions,
  ViewportTransform
} from './viewport.types.js';
import { centeredScaleTransform, contentPointFromViewport } from './viewport-projection.utils.js';

const DEFAULT_MIN_SCALE = 0.05;
const DEFAULT_MAX_SCALE = 20;
const DEFAULT_DRAG_THRESHOLD = 5;
const ZOOM_SCALE_STEPS = [0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8, 16, 20] as const;
const BEHAVIOR_PAN_CONVERTER = {
  fromAttribute(value: string | null): ViewportPanBehavior {
    if (value === null) return false;
    return value === 'space' ? 'space' : true;
  },
  toAttribute(value: ViewportPanBehavior): string | null {
    if (!value) return null;
    return value === 'space' ? 'space' : '';
  }
};

/**
 * @element nve-viewport
 * @description Provides a spatial surface for content with optional pan and zoom. Use the background and overlay slots for content outside the transformed plane.
 * @documentation https://nvidia.github.io/elements/docs/viewport/
 * @since 1.0.0
 * @entrypoint \@nvidia-elements/viewport/viewport
 * @slot - Content positioned in the viewport's infinite content space.
 * @slot background - Custom content rendered behind viewport content and excluded from content fitting
 * @slot overlay - Interactive content fixed above the transformed plane and excluded from content fitting
 * @event viewport-ready - Dispatched when a rendered viewport connects or completes its first render while connected. Use this event to initialize content or controls that depend on the viewport.
 * @event viewport-change - Dispatched once after a render that commits one or more viewport transform changes. Read event.detail for the committed x, y, and scale values.
 * @event capabilities-change - Dispatched after pan or zoom availability or scale limits change. Read pannable, zoomable, minScale, and maxScale to update navigation controls.
 * @cssprop --background - Background color of the fixed viewport area.
 * @cssprop --min-height
 * @cssprop --pan-cursor - Cursor shown over a background eligible for primary-pointer panning.
 * @cssprop --panning-cursor - Cursor shown while a pointer pan is active.
 * @command --pan-left - With behavior-pan enabled, pans left by one discrete step.
 * @command --pan-right - With behavior-pan enabled, pans right by one discrete step.
 * @command --pan-up - With behavior-pan enabled, pans up by one discrete step.
 * @command --pan-down - With behavior-pan enabled, pans down by one discrete step.
 * @command --zoom-in - With behavior-zoom enabled, animates to the next permitted scale step.
 * @command --zoom-out - With behavior-zoom enabled, animates to the previous permitted scale step.
 * @command --zoom-reset - With behavior-zoom enabled, animates to 100% scale.
 * @command --pan-to - With behavior-pan enabled, moves to the source x and y content coordinates.
 * @command --zoom-to - With behavior-zoom enabled, sets the centered scale from the source's numeric scale property.
 * @command --zoom-to-fit - With behavior-zoom enabled, animates to fit direct default-slot element boxes.
 * @stable false
 */
@audit()
export class Viewport extends LitElement implements ViewportTarget {
  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-viewport',
    version: '0.0.0'
  };

  /** @private */
  declare _internals: ElementInternals;

  @query('[internal-host]') private internalHost: HTMLElement | null;
  readonly #navigationController: ViewportNavigationController;
  readonly #gestureNavigationController: ViewportGestureNavigationController;
  readonly #animationController: ViewportAnimationController;
  readonly #autoFitController = new ViewportAutoFitController(this, clientRects =>
    this.#applyInitialAutoFit(clientRects)
  );
  #x = 0;
  #y = 0;
  #scale = 1;
  #minScale = DEFAULT_MIN_SCALE;
  #maxScale = DEFAULT_MAX_SCALE;
  #dragThreshold = DEFAULT_DRAG_THRESHOLD;
  #fitInset = 0;
  #behaviorPan: ViewportPanBehavior = false;
  #behaviorZoom = false;
  constructor() {
    super();
    this.#animationController = new ViewportAnimationController(this, {
      commitTransform: next => {
        this.#applyAnimationTransform(next);
      },
      clampScale: value => this.#clampScale(value),
      getTransform: () => this.getTransform(),
      getViewportSize: () => ({ height: this.clientHeight, width: this.clientWidth })
    });
    this.#navigationController = new ViewportNavigationController(this, {
      applyPan: next => this.#applyUserTransform(next),
      applyZoom: (next, options) => this.#applyUserTransform(next, options),
      getCenteredZoomTarget: scale => this.#getCenteredScaleTransform(this.#clampScale(scale)),
      getTransform: () => this.getTransform(),
      getZoomTarget: action => this.#getZoomTarget(action, this.#animationController.destinationScale ?? this.#scale)
    });
    this.#gestureNavigationController = new ViewportGestureNavigationController(this, {
      clampScale: value => this.#clampScale(value),
      clientToViewport: (clientX, clientY) => this.#clientToViewport(clientX, clientY),
      getTransform: () => this.getTransform(),
      applyPan: next => this.#applyUserTransform(next),
      applyZoom: next => this.#applyUserTransform(next)
    });
  }

  /** Horizontal content-space coordinate at the viewport origin. */
  @property({ type: Number })
  get x(): number {
    return this.#x;
  }

  set x(value: number) {
    this.#applyExternalTransform({ ...this.getTransform(), x: finiteOr(value, 0) });
  }

  /** Vertical content-space coordinate at the viewport origin. */
  @property({ type: Number })
  get y(): number {
    return this.#y;
  }

  set y(value: number) {
    this.#applyExternalTransform({ ...this.getTransform(), y: finiteOr(value, 0) });
  }

  /** Content-to-viewport CSS-pixel scale. */
  @property({ type: Number })
  get scale(): number {
    return this.#scale;
  }

  set scale(value: number) {
    this.#applyExternalTransform({ ...this.getTransform(), scale: value });
  }

  /** Inclusive lower scale limit. */
  @property({ attribute: 'min-scale', type: Number, reflect: true })
  get minScale(): number {
    return this.#minScale;
  }

  set minScale(value: number) {
    const next = Math.min(positiveFiniteOr(value, DEFAULT_MIN_SCALE), this.#maxScale);
    if (next === this.#minScale) return;
    const previous = this.#minScale;
    this.#animationController.cancel();
    this.#minScale = next;
    this.requestUpdate('minScale', previous);
    this.#commitExternalTransform({ ...this.getTransform(), scale: this.#scale });
    this.#notifyCapabilitiesChange();
  }

  /** Inclusive upper scale limit. */
  @property({ attribute: 'max-scale', type: Number, reflect: true })
  get maxScale(): number {
    return this.#maxScale;
  }

  set maxScale(value: number) {
    const next = Math.max(positiveFiniteOr(value, DEFAULT_MAX_SCALE), this.#minScale);
    if (next === this.#maxScale) return;
    const previous = this.#maxScale;
    this.#animationController.cancel();
    this.#maxScale = next;
    this.requestUpdate('maxScale', previous);
    this.#commitExternalTransform({ ...this.getTransform(), scale: this.#scale });
    this.#notifyCapabilitiesChange();
  }

  /**
   * Scale stops for keyboard and command zoom, clamped to the scale bounds.
   * Defaults to built-in stops; an empty array uses only the bounds.
   */
  // eslint-disable-next-line local/primitive-property
  @property({ attribute: 'zoom-stops', type: Array }) zoomStops?: readonly number[];

  /** Enables panning by pointer, focused wheel, focused keyboard, and Invoker commands; requires Space for primary-pointer dragging when set to space. */
  @property({ attribute: 'behavior-pan', converter: BEHAVIOR_PAN_CONVERTER, reflect: true })
  get behaviorPan(): ViewportPanBehavior {
    return this.#behaviorPan;
  }

  set behaviorPan(value: ViewportPanBehavior | null | undefined) {
    const next = value === 'space' ? 'space' : Boolean(value);
    if (next === this.#behaviorPan) return;
    const previous = this.#behaviorPan;
    this.#behaviorPan = next;
    this.requestUpdate('behaviorPan', previous);
    if (Boolean(previous) !== this.pannable) this.#notifyCapabilitiesChange();
  }

  /** Enables zooming by pinch, focused modified wheel, focused keyboard, and Invoker commands. */
  @property({ type: Boolean, attribute: 'behavior-zoom', reflect: true })
  get behaviorZoom(): boolean {
    return this.#behaviorZoom;
  }

  set behaviorZoom(value: boolean | null | undefined) {
    const next = Boolean(value);
    if (next === this.#behaviorZoom) return;
    const previous = this.#behaviorZoom;
    this.#behaviorZoom = next;
    this.requestUpdate('behaviorZoom', previous);
    this.#notifyCapabilitiesChange();
  }

  /** Whether the viewport may admit new user-input panning. */
  get pannable(): boolean {
    return Boolean(this.behaviorPan);
  }

  /** Whether the viewport may admit new user-input zooming. */
  get zoomable(): boolean {
    return this.behaviorZoom;
  }

  /** Fits measurable direct default-slot content once after initial layout. */
  @property({ type: Boolean, reflect: true }) autoFit = false;
  /** Default uniform CSS-pixel inset reserved around bounds when fitting content. */
  @property({ attribute: 'fit-inset', type: Number, reflect: true })
  get fitInset(): number {
    return this.#fitInset;
  }

  set fitInset(value: number) {
    const next = nonnegativeFiniteOr(value, 0);
    if (next === this.#fitInset) return;
    const previous = this.#fitInset;
    this.#fitInset = next;
    this.requestUpdate('fitInset', previous);
  }

  /** CSS-pixel pointer movement required before a pointer pan begins. */
  @property({ attribute: 'drag-threshold', type: Number, reflect: true })
  get dragThreshold(): number {
    return this.#dragThreshold;
  }

  set dragThreshold(value: number) {
    const next = nonnegativeFiniteOr(value, DEFAULT_DRAG_THRESHOLD);
    if (next === this.#dragThreshold) return;
    const previous = this.#dragThreshold;
    this.#dragThreshold = next;
    this.requestUpdate('dragThreshold', previous);
  }

  connectedCallback(): void {
    super.connectedCallback();
    attachInternals(this);
    if (this.hasUpdated) this.#notifyReady();
  }

  protected firstUpdated(changed: PropertyValues<this>): void {
    super.firstUpdated(changed);
    this.#notifyReady();
  }

  #notifyReady(): void {
    if (!this.isConnected) return;
    this.dispatchEvent(new Event('viewport-ready', { bubbles: true, composed: true }));
  }

  protected update(changed: PropertyValues<this>): void {
    super.update(changed);
    // Lit sets hasUpdated after update(), before firstUpdated() and updated().
    if (this.isConnected && this.hasUpdated && (changed.has('x') || changed.has('y') || changed.has('scale'))) {
      this.dispatchEvent(
        new CustomEvent<ViewportTransform>('viewport-change', {
          bubbles: true,
          composed: true,
          detail: this.getTransform()
        })
      );
    }
  }

  #notifyCapabilitiesChange(): void {
    this.dispatchEvent(new Event('capabilities-change', { bubbles: true, composed: true }));
  }

  render() {
    return html`
      <div internal-host focusable>
        <div
          class="plane"
          style=${styleMap({ transform: `scale(${this.#scale}) translate(${-this.#x}px, ${-this.#y}px)` })}
        >
          <slot name="background"></slot>
          <slot @slotchange=${this.#autoFitController.contentChanged}></slot>
        </div>
        <div class="overlay">
          <slot name="overlay"></slot>
        </div>
      </div>
    `;
  }

  /** Converts a content-space point to viewport CSS pixels. */
  toViewportCoords(contentX: number, contentY: number): ViewportPoint {
    return {
      x: (contentX - this.#x) * this.#scale,
      y: (contentY - this.#y) * this.#scale
    };
  }

  /** Converts a viewport CSS-pixel point to content space. */
  toContentCoords(viewportX: number, viewportY: number): ViewportPoint {
    return contentPointFromViewport(viewportX, viewportY, this.getTransform());
  }

  /** Returns the current content-space origin and CSS-pixel scale. */
  getTransform(): ViewportTransform {
    return { scale: this.#scale, x: this.#x, y: this.#y };
  }

  /** Returns the visible content-space rectangle. */
  getVisibleRect(): ViewportRect {
    return {
      x: this.#x,
      y: this.#y,
      width: this.clientWidth / this.#scale,
      height: this.clientHeight / this.#scale
    };
  }

  #applyUserTransform(next: ViewportTransform, options: { readonly animated?: boolean } = {}): void {
    const current = this.getTransform();
    const unchanged = next.x === current.x && next.y === current.y && next.scale === current.scale;
    if (unchanged && (!options.animated || this.#animationController.destinationScale === undefined)) return;
    this.#animationController.cancel();
    this.#autoFitController.consume();
    if (options.animated) this.animateTo(next);
    else if (this.#commitTransform(next)) this.#gestureNavigationController.rebasePointerSessions();
  }

  /** Animates the viewport to the requested partial transform. */
  animateTo(target: Partial<ViewportTransform>, options: ViewportAnimationOptions = {}): void {
    this.#animationController.animateTo(target, options);
  }

  /** Centers or fits a content-space region within the viewport. */
  reveal(region: { x: number; y: number; width?: number; height?: number }, options: ViewportRevealOptions = {}): void {
    this.#applyRevealTarget(this.#getRevealTarget(region, this.#revealFitOptions(options)), options);
  }

  /** Fits the union of direct default-slot element boxes within the viewport. */
  fitContents(options: ViewportRevealOptions = {}): void {
    const target = this.#getFitContentsTargetFromClientRects(
      this.#clientRectsFromChildren(Array.from(this.children).filter(child => !child.slot)),
      this.#resolveFitOptions(options)
    );
    if (target) this.#applyRevealTarget(target, options);
  }

  #getFitContentsTargetFromClientRects(
    clientRects: Iterable<ViewportClientRect>,
    options: ViewportFitOptions
  ): ViewportTransform | undefined {
    if (!this.internalHost) return undefined;
    const transform = this.getTransform();
    const viewportFrame = this.#viewportFrame();
    const region = contentBoundsFromClientRects(clientRects, viewportFrame, transform);
    return region ? this.#getRevealTarget(region, options, transform) : undefined;
  }

  #applyInitialAutoFit(clientRects: readonly ViewportClientRect[]): void {
    const target = this.#getFitContentsTargetFromClientRects(clientRects, this.#resolveFitOptions({}));
    if (!target) return;
    this.#animationController.cancel();
    if (this.#commitTransform(target)) {
      this.#gestureNavigationController.rebasePointerSessions();
    }
  }

  #applyRevealTarget(target: ViewportTransform, options: ViewportRevealOptions): void {
    if (options.animated) {
      if (options.duration === undefined) this.animateTo(target);
      else this.animateTo(target, { duration: options.duration });
    } else {
      this.#applyExternalTransform(target);
    }
  }

  #getRevealTarget(
    region: { x: number; y: number; width?: number; height?: number },
    options: ViewportFitOptions,
    transform = this.getTransform()
  ): ViewportTransform {
    return revealTarget(region, {
      options,
      scaleRange: this.#getScaleRange(),
      transform,
      viewport: { height: this.clientHeight, width: this.clientWidth }
    });
  }

  #getZoomTarget(action: ViewportZoomAction, stepScale: number): ViewportTransform | undefined {
    if (action === 'in') return this.#getZoomStepTarget(1, stepScale);
    if (action === 'out') return this.#getZoomStepTarget(-1, stepScale);
    if (action === 'reset') return this.#getCenteredScaleTransform(this.#clampScale(1));
    return this.#getFitContentsTargetFromClientRects(
      this.#clientRectsFromChildren(Array.from(this.children).filter(child => !child.slot)),
      this.#resolveFitOptions({})
    );
  }

  #getZoomStepTarget(direction: -1 | 1, currentScale: number): ViewportTransform {
    const stops = Array.isArray(this.zoomStops) ? this.zoomStops : ZOOM_SCALE_STEPS;
    const scaleRange = { ...this.#getScaleRange(), stops };
    const scale = nextScaleStep(direction, currentScale, scaleRange);
    return this.#getCenteredScaleTransform(scale);
  }

  #clientRectsFromChildren(children: Iterable<Element>): Iterable<ViewportClientRect> {
    return (function* (): Generator<ViewportClientRect> {
      for (const child of children) yield child.getBoundingClientRect();
    })();
  }

  #revealFitOptions(options: ViewportRevealOptions): ViewportFitOptions {
    return { inset: options.inset, scale: options.scale };
  }

  #resolveFitOptions(options: ViewportRevealOptions): ViewportFitOptions {
    return { inset: options.inset ?? this.#fitInset, scale: options.scale };
  }
  #getScaleRange(): { min: number; max: number } {
    return { min: this.#minScale, max: this.#maxScale };
  }
  #getCenteredScaleTransform(scale: number): ViewportTransform {
    return centeredScaleTransform(scale, this.getTransform(), { height: this.clientHeight, width: this.clientWidth });
  }

  #viewportFrame(): DOMRect {
    return this.internalHost?.getBoundingClientRect() ?? DOMRect.fromRect();
  }
  #clientToViewport(clientX: number, clientY: number, frame = this.#viewportFrame()): ViewportPoint {
    return { x: clientX - frame.left, y: clientY - frame.top };
  }

  #commitTransform(next: ViewportTransform): boolean {
    const x = finiteOr(next.x, this.#x);
    const y = finiteOr(next.y, this.#y);
    const scale = this.#clampScale(next.scale);
    if (x === this.#x && y === this.#y && scale === this.#scale) return false;
    this.#updateTransformFields({ scale, x, y });
    return true;
  }

  #applyExternalTransform(next: ViewportTransform): void {
    this.#animationController.cancel();
    this.#commitExternalTransform(next);
  }

  #commitExternalTransform(next: ViewportTransform): void {
    if (!this.#commitTransform(next)) return;
    if (this.isConnected) this.#autoFitController.consume();
    this.#gestureNavigationController.rebasePointerSessions();
  }

  #applyAnimationTransform(next: ViewportTransform): void {
    const committed = this.#commitTransform(next);
    if (!committed) return;
    if (this.isConnected) this.#autoFitController.consume();
    this.#gestureNavigationController.rebasePointerSessions();
  }

  #updateTransformFields(next: ViewportTransform): void {
    const previousX = this.#x;
    const previousY = this.#y;
    const previousScale = this.#scale;
    this.#x = next.x;
    this.#y = next.y;
    this.#scale = next.scale;
    if (next.x !== previousX) this.requestUpdate('x', previousX);
    if (next.y !== previousY) this.requestUpdate('y', previousY);
    if (next.scale !== previousScale) this.requestUpdate('scale', previousScale);
  }
  #clampScale(value: number): number {
    const finite = Number.isFinite(value) && value > 0 ? value : this.#minScale;
    return Math.min(this.#maxScale, Math.max(this.#minScale, finite));
  }
}

function nextScaleStep(
  direction: -1 | 1,
  current: number,
  scaleRange: { min: number; max: number; stops: readonly number[] }
): number {
  const steps = [...scaleRange.stops, scaleRange.min, scaleRange.max]
    .filter(scale => Number.isFinite(scale) && scale > 0)
    .map(scale => Math.min(scaleRange.max, Math.max(scaleRange.min, scale)))
    .sort((first, second) => first - second)
    .filter((scale, index, all) => index === 0 || scale !== all[index - 1]);
  if (direction > 0) return steps.find(scale => scale > current) ?? scaleRange.max;
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const scale = steps[index];
    if (scale !== undefined && scale < current) return scale;
  }
  return scaleRange.min;
}
