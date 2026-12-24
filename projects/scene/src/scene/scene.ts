// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement, type TemplateResult } from 'lit';

import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import type { SceneBody } from '../body/body.js';
import type { SceneCamera } from '../camera/camera.js';
import type { SceneFrame } from '../frame/frame.js';
import { CameraController } from '../internal/composition/camera/camera.controller.js';
import type { SceneCameraFitOptions } from '../internal/composition/camera/fit.js';
import type { SceneCameraState } from '../internal/composition/camera/math.js';
import { getSceneBounds, type SceneBoundsQueryOptions } from '../internal/composition/scene/bounds.js';
import { SceneContent } from '../internal/composition/scene/content.js';
import { registerSceneRenderNotifications } from '../internal/composition/scene/notifications.js';
import { createSceneSubmission, type SceneSubmission } from '../internal/composition/scene/submission.js';
import { DEVICE_LOST, WEBGPU_UNAVAILABLE, type SceneErrorCode } from '../internal/diagnostics/errors.js';
import { diagnosticReporterService } from '../internal/diagnostics/reporter.service.js';
import { getDevicePixelSize } from '../internal/dom/viewport-size.js';
import { scenePlatform, type SceneGPUDeviceLostInfo } from '../internal/gpu/platform.js';
import {
  sharedDeviceService,
  type SharedDeviceLease,
  type SharedDeviceListener
} from '../internal/gpu/shared-device.service.js';
import { PickController } from '../internal/interaction/picking/pick.controller.js';
import type { ScenePickHit } from '../internal/interaction/picking/routing.js';
import { SceneInteractionSource } from '../internal/interaction/source.js';
import type { SceneBounds } from '../internal/math/bounds.js';
import { invertPreciseMat4, transformPointMat4 } from '../internal/math/mat4.js';
import {
  createProjectionRay,
  isInsideClipVolume,
  ndcToViewport,
  projectPoint,
  viewportToNdc
} from '../internal/math/projection.js';
import { isFiniteVec3 } from '../internal/math/tuples.js';
import type { Vec3 } from '../internal/math/types.js';
import { SceneRenderer } from '../internal/rendering/renderer.js';
import type { SceneJoint } from '../joint/joint.js';
import type { SceneModel } from '../model/model.js';
import styles from './scene.css?inline';

const COMPOSITION_ATTRIBUTES = new Set(['child', 'frame', 'mimic', 'name', 'parent']);

export type { SceneBounds } from '../internal/math/bounds.js';
export type { SceneBoundsQueryOptions } from '../internal/composition/scene/bounds.js';
export type { SceneCameraFitOptions } from '../internal/composition/camera/fit.js';

export type {
  SceneClick,
  ScenePickHit,
  ScenePickTarget,
  ScenePointerEnter,
  ScenePointerLeave
} from '../internal/interaction/picking/routing.js';
export type { SceneErrorCode, SceneErrorDetail } from '../internal/diagnostics/errors.js';
export type {
  SceneCameraProjection,
  SceneCameraState,
  SceneCameraChangeDetail
} from '../internal/composition/camera/math.js';
export type { ScenePose } from '../internal/math/types.js';

type SceneState = 'disconnected' | 'initializing' | 'ready' | 'failed';

export interface SceneClientPoint {
  readonly clientX: number;
  readonly clientY: number;
  readonly depth: number;
  readonly visibility: 'clipped' | 'visible';
}

export interface SceneClientPointOptions {
  /** Interprets the point in this element's submitted coordinate frame. */
  readonly frame: SceneFrame | SceneBody | SceneJoint | SceneModel;
}

export interface SceneRay {
  readonly direction: Readonly<Vec3>;
  readonly origin: Readonly<Vec3>;
}

/**
 * @element nve-scene
 * @description Provides a block-level host reserved for scene visualization. It renders spatial content with WebGPU.
 * @documentation https://nvidia.github.io/elements/docs/scene/
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/scene
 * @aria https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Roles/region_role
 * @event {SceneClick} nve-scene-click - Dispatched on the owning interactive layer when pointer activation resolves to geometry. Read detail.target for submitted source identity, detail.featureId for application identity, and detail.worldPosition for an immutable world coordinate. Instance records create no DOM targets; Scene stores no selection state.
 * @event {ScenePointerEnter} nve-scene-pointerenter - Dispatched on the owning interactive layer when the pointer enters a resolved target. Read detail.target rather than treating a record as a DOM element.
 * @event {ScenePointerLeave} nve-scene-pointerleave - Dispatched once for the last hovered target when the pointer leaves or cancels over the canvas. Pending hover work cancels; late readback cannot restore it. Transitions to overlays inside the scene do not create false leaves. Down, up, and click work remains ordered independently; reentry starts a fresh hover query.
 * @event {SceneCameraChangeDetail} nve-scene-camera-change - Dispatched after the resolved camera state changes.
 * @event {void} nve-scene-ready - Dispatched after the scene submits the first frame of the current initialization or recovery cycle.
 * @event {SceneErrorDetail} nve-scene-error - Dispatched when the scene reports a rendering or configuration error.
 * @slot - default slot for scene-owned composition and components introduced together.
 * @slot fallback - slot for non-WebGPU content while scene rendering is unavailable.
 * @stable false
 */
export class Scene extends LitElement {
  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-scene',
    version: '0.0.0'
  };

  /** @private */
  declare _internals: ElementInternals;

  #canvas?: HTMLCanvasElement;
  readonly #camera: CameraController;
  #connectionToken = 0;
  readonly #content: SceneContent;
  #hasConnected = false;
  #mutationObserver?: MutationObserver;
  #needsIdentityRefresh = false;
  #needsRender = true;
  readonly #picking: PickController;
  readonly #interactionSource: SceneInteractionSource;
  #readyCycle: SceneSubmission = createSceneSubmission();
  readonly #renderer: SceneRenderer;
  readonly #renderWaits = new Set<SceneSubmission>();
  readonly #preparedWaits = new Set<SceneSubmission>();
  #resizeObserver?: ResizeObserver;
  #state: SceneState = 'disconnected';
  #tickHandle?: number;
  #unsubscribeDevice?: () => void;

  readonly #deviceListener: SharedDeviceListener = {
    deviceLost: info => this.#handleDeviceLost(info),
    deviceRecovered: lease => this.#handleDeviceRecovered(lease),
    recoveryFailed: error => this.#handleRecoveryFailure(error)
  };

  constructor() {
    super();
    this.#renderer = new SceneRenderer(
      () => this.#requestRender(),
      error => this.#failWebGPU(error)
    );
    this.#content = new SceneContent(this);
    this.#interactionSource = new SceneInteractionSource({
      getContainerRect: () => this.#canvas?.getBoundingClientRect() ?? this.getBoundingClientRect(),
      project: worldPosition => this.getClientPoint(worldPosition)
    });
    this.#picking = new PickController({
      host: this,
      driver: this.#renderer.pick.bind(this.#renderer),
      hasInteractiveTargets: () => this.#content.hasInteractiveTargets(),
      updateClickSource: hit => this.#interactionSource.update(hit)
    });
    this.#camera = new CameraController({
      host: this,
      requestRender: () => this.#requestRender()
    });
    registerSceneRenderNotifications(this, (source, kind) => {
      this.#content.resolvePendingLayer(source);
      if (kind === 'composition') this.#content.resolveReferences();
      else if (kind === 'frame-validity') this.#content.invalidateComposition();
      if (kind === 'identity') {
        this.#needsIdentityRefresh = true;
        this.#scheduleTick();
      } else {
        this.#requestRender();
      }
    });
  }

  /** Gets an independent snapshot of the resolved camera state. */
  get cameraState(): SceneCameraState {
    return this.#camera.state;
  }

  /**
   * Returns a frozen world-space axis-aligned box in meters for the selected captured geometry,
   * or null when nothing contributes. Uses current frame transforms and works before GPU
   * initialization. Exclude subtrees with exclude. Foreign selections or exclusions throw TypeError.
   */
  getBounds(options: SceneBoundsQueryOptions): SceneBounds | null {
    return getSceneBounds(this, options);
  }

  /**
   * Fits an enabled, valid pose, orbit, or top camera in this scene once. Returns true when
   * it applies inputs and schedules rendering, or false for null bounds. Preserves projection,
   * orientation, and orbit angles. Invalid bounds, options, or cameras throw before any inputs change.
   */
  fitCamera(camera: SceneCamera, bounds: SceneBounds | null, options?: SceneCameraFitOptions): boolean {
    if (bounds !== null) {
      this.#content.refresh();
      this.#content.resolveFrames();
    }
    return this.#camera.fitCamera(camera, bounds, options);
  }

  /**
   * Resolves after the cycle's first valid geometry submission, before GPU completion;
   * empty scenes resolve and invalid layers stay inert. Later additions initialize lazily
   * without replacing this promise. Disconnect rejects a pending cycle; reconnect and
   * device recovery start new ones. Required failures report nve-scene-error once per
   * episode and leave unavailable content inert.
   */
  get ready(): Promise<void> {
    return this.#readyCycle.promise;
  }

  /**
   * Resolves when the GPU finishes a color frame that includes the current visible
   * geometry and camera updates. Concurrent reads can share a submission. An unchanged
   * scene reuses its last frame. Apply changes before reading and await each capture
   * before starting the next. Later changes can coalesce into the same frame.
   * Pending geometry loads can reject on failure or cancellation. Disconnect and
   * device loss abort outstanding waits. Browser presentation and DOM overlays are separate.
   */
  get renderComplete(): Promise<void> {
    if (!this.isConnected) return Promise.reject(new DOMException('The scene is disconnected.', 'AbortError'));
    const wait = createSceneSubmission();
    this.#renderWaits.add(wait);
    void this.#prepareRenderWait(wait);
    return wait.promise;
  }

  async #prepareRenderWait(wait: SceneSubmission): Promise<void> {
    try {
      // Let Lit and the scene's mutation observer register newly added layers first.
      await Promise.all([this.ready, this.updateComplete]);
      if (wait.settled) return;
      await this.#content.waitForGeometry();
      if (wait.settled) return;
      if (!this.#renderer.active) throw new DOMException('WebGPU is unavailable.', 'NotSupportedError');
      this.#preparedWaits.add(wait);
      this.#scheduleTick();
    } catch (error) {
      this.#renderWaits.delete(wait);
      wait.reject(error);
    }
  }

  #finishRenderWaits(): void {
    if (this.#needsRender || !this.#preparedWaits.size) return;
    const work = this.#renderer.submittedWork();
    if (!work) return;
    for (const wait of this.#preparedWaits) {
      void work.then(
        () => {
          this.#renderWaits.delete(wait);
          wait.resolve();
        },
        error => {
          this.#renderWaits.delete(wait);
          wait.reject(error);
        }
      );
    }
    this.#preparedWaits.clear();
  }

  #abortRenderWaits(error: DOMException): void {
    for (const wait of this.#renderWaits) wait.reject(error);
    this.#renderWaits.clear();
    this.#preparedWaits.clear();
  }

  /**
   * Returns a promise for a hit on submitted geometry at viewport clientX/clientY, or null.
   * Includes all rendered layers and dispatches no interaction events. Hit data snapshots the
   * submission. Narrow target.kind before reading indices. Use featureId for stable application identity.
   */
  pick(clientX: number, clientY: number): Promise<ScenePickHit | null> {
    return this.#picking.pick(clientX, clientY);
  }

  /**
   * Projects a point to viewport coordinates and WebGPU depth. Pass a frame for local coordinates,
   * or omit it for world coordinates. Both transforms come from the same color submission.
   * Returns null for invalid input, an unavailable or hidden frame, an unavailable projection,
   * or a point behind a perspective camera. Assumes an axis-aligned canvas and ignores occlusion.
   */
  getClientPoint(position: Readonly<Vec3>, options?: SceneClientPointOptions): SceneClientPoint | null {
    if (!isFiniteVec3(position)) return null;
    const snapshot = this.#renderer.getSubmittedProjection();
    if (!snapshot) return null;
    const transform = options && snapshot.frameTransforms?.get(options.frame);
    if (options && !transform) return null;
    const worldPoint = transform ? transformPointMat4(transform, position) : position;
    const point = projectPoint(snapshot.projection, worldPoint);
    if (!point) return null;
    const { rect } = snapshot;
    const viewport = ndcToViewport(point, rect);
    const visibility = isInsideClipVolume(point) ? 'visible' : 'clipped';
    return Object.freeze({
      clientX: rect.left + viewport[0],
      clientY: rect.top + viewport[1],
      depth: point[2],
      visibility
    });
  }

  /**
   * Creates a world ray through viewport client coordinates using the most recently submitted
   * frame, without GPU readback. The origin lies on the near plane; direction has unit length.
   * Returns null for invalid or out-of-canvas input or unavailable projection. Does not test
   * occlusion. Supports an axis-aligned canvas; applications map transformed DOM canvases.
   */
  getRay(clientX: number, clientY: number): SceneRay | null {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
    const snapshot = this.#renderer.getSubmittedProjection();
    if (!snapshot) return null;
    const { rect } = snapshot;
    if (!clientPointIsInside(rect, clientX, clientY)) return null;
    const inverse = invertPreciseMat4(snapshot.projection);
    if (!inverse) return null;
    const point = viewportToNdc([clientX - rect.left, clientY - rect.top, 0], rect);
    const ray = createProjectionRay(inverse, [point[0], point[1]]);
    return ray ? Object.freeze({ direction: Object.freeze(ray.direction), origin: Object.freeze(ray.origin) }) : null;
  }

  render(): TemplateResult<1> {
    return html`
      <div internal-host>
        <canvas aria-hidden="true"></canvas>
        <span data-interaction-source aria-hidden="true" hidden></span>
        <slot name="fallback" ?hidden=${this.#state !== 'failed'}></slot>
        <slot hidden></slot>
      </div>
    `;
  }

  protected override updated(): void {
    this.#scheduleTick();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    attachInternals(this);
    this._internals.role = 'region';
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    const resumedLease = this.#prepareConnection();
    void resumedLease?.catch(() => undefined);
    void this.#initialize(resumedLease);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#connectionToken += 1;
    this.#stopObservers();
    this.#camera.unbindCanvas();
    this.#interactionSource.unbind();
    this.#canvas = undefined;
    this.#unsubscribeDevice?.();
    this.#unsubscribeDevice = undefined;
    this.#renderer.disconnect();
    this.#readyCycle.reject(new DOMException('The scene disconnected before it became ready.', 'AbortError'));
    this.#abortRenderWaits(new DOMException('The scene disconnected during rendering.', 'AbortError'));
    this.#state = 'disconnected';
  }

  #prepareConnection(): Promise<SharedDeviceLease> | undefined {
    const resumedLease = this.#hasConnected ? sharedDeviceService.resumeRecoveryAfterReconnect() : undefined;
    if (this.#hasConnected) this.#readyCycle = createSceneSubmission();
    this.#hasConnected = true;
    this.#state = 'initializing';
    this.#requestRender();
    this.#unsubscribeDevice = sharedDeviceService.subscribe(this.#deviceListener);
    this.requestUpdate();
    return resumedLease;
  }

  async #initialize(resumedLease?: Promise<SharedDeviceLease>): Promise<void> {
    const token = ++this.#connectionToken;
    try {
      await this.updateComplete;
      if (!this.#isCurrentConnection(token)) return;
      this.#bindShadowDOM();
      const lease = await (resumedLease ?? sharedDeviceService.acquire());
      if (this.#isCurrentConnection(token)) this.#initializeRenderer(lease);
    } catch (error) {
      if (this.#isCurrentConnection(token)) this.#failWebGPU(error);
    }
  }

  #bindShadowDOM(): void {
    const canvas = this.renderRoot.querySelector('canvas');
    if (canvas instanceof HTMLCanvasElement) this.#bindCanvas(canvas);
    const source = this.renderRoot.querySelector('[data-interaction-source]');
    if (!(source instanceof HTMLElement)) {
      throw new DOMException('The scene interaction source is unavailable.', 'NotSupportedError');
    }
    this.#interactionSource.bind(source);
    this.#content.refresh();
    this.#content.resolveReferences();
    this.#picking.reconcileInteractionAvailability();
    this.#startObservers();
    this.#sampleBackground();
    this.#scheduleTick();
  }

  #bindCanvas(canvas: HTMLCanvasElement): void {
    if (this.#canvas === canvas) return;
    this.#camera.unbindCanvas();
    this.#canvas = canvas;
    this.#picking.bindCanvas(canvas);
    this.#camera.bindCanvas(canvas);
  }

  #initializeRenderer(lease: SharedDeviceLease): void {
    const canvas = this.#canvas ?? this.renderRoot.querySelector('canvas');
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new DOMException('The scene canvas is unavailable.', 'NotSupportedError');
    }
    this.#renderer.initialize(canvas, lease);
    this.#observeResize();
    this.#resizeFromRect();
    this.#sampleBackground();
    this.#trackRuntimeChanges();
    this.#needsRender = true;
    this.#renderIfNeeded();
  }

  #startObservers(): void {
    this.#mutationObserver ??= scenePlatform.createMutationObserver(records => this.#handleMutations(records));
    this.#mutationObserver.observe(this, {
      attributes: true,
      childList: true,
      subtree: true
    });
    this.#resizeObserver ??= scenePlatform.createResizeObserver(entries => this.#handleResize(entries));
    this.#observeResize();
  }

  #observeResize(): void {
    try {
      this.#resizeObserver?.observe(this, { box: 'device-pixel-content-box' });
    } catch {
      this.#resizeObserver?.observe(this);
    }
  }

  #stopObservers(): void {
    this.#mutationObserver?.disconnect();
    this.#mutationObserver = undefined;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = undefined;
    if (this.#tickHandle !== undefined) {
      scenePlatform.cancelAnimationFrame(this.#tickHandle);
      this.#tickHandle = undefined;
    }
  }

  #handleMutations(records: MutationRecord[]): void {
    const owned = records.filter(record => this.#content.ownsNode(record.target));
    if (owned.length === 0) return;
    if (owned.some(record => record.type === 'childList')) {
      this.#syncStructuralMutations();
      return;
    }
    if (owned.every(record => record.type === 'attributes' && record.attributeName === 'feature-id')) return;
    // Elements notify their own composition edits; attributes also cover elements that have not upgraded.
    if (owned.some(record => COMPOSITION_ATTRIBUTES.has(record.attributeName ?? ''))) this.#content.resolveReferences();
    this.#requestRender();
  }

  #syncStructuralMutations(): void {
    this.#content.refresh();
    this.#content.resolveReferences();
    this.#picking.reconcileInteractionAvailability();
    this.#requestRender();
  }

  #handleResize(entries: ResizeObserverEntry[]): void {
    const entry = entries.find(candidate => candidate.target === this);
    if (entry) {
      const size = getDevicePixelSize(entry, scenePlatform.getDevicePixelRatio());
      this.#renderer.resize(size.width, size.height);
      this.#requestRender();
    }
  }

  #resizeFromRect(): void {
    const rect = this.getBoundingClientRect();
    const ratio = scenePlatform.getDevicePixelRatio();
    const changed = this.#renderer.resize(rect.width * ratio, rect.height * ratio);
    this.#needsRender = this.#needsRender || changed;
  }

  #sampleBackground(): void {
    const background = scenePlatform.getComputedStyle(this).backgroundColor;
    const changed = this.#renderer.setBackgroundColor(background);
    this.#needsRender = this.#needsRender || changed;
  }

  #scheduleTick(): void {
    if (this.#tickHandle !== undefined || !this.isConnected) return;
    this.#tickHandle = scenePlatform.requestAnimationFrame(() => this.#tick());
  }

  #requestRender(): void {
    this.#needsRender = true;
    this.#scheduleTick();
  }

  #tick(): void {
    this.#tickHandle = undefined;
    if (!this.isConnected) return;
    this.#sampleBackground();
    this.#trackRuntimeChanges();
    // ResizeObserver runs after animation callbacks. Preserve an already measured device-pixel size.
    if (this.#preparedWaits.size && !this.#renderer.getSubmittedProjection()) this.#resizeFromRect();
    this.#renderIfNeeded();
    this.#refreshIdentityIfNeeded();
    this.#finishRenderWaits();
    if (this.#renderer.active && this.#content.hasStyleSamplers) this.#scheduleTick();
  }

  #trackRuntimeChanges(): void {
    this.#content.sampleStyles();
    const cameraChanged = this.#camera.trackChanges();
    this.#needsRender = this.#needsRender || cameraChanged;
  }

  #renderIfNeeded(): void {
    if (!this.#needsRender || !this.#renderer.active) return;
    // Requests raised during this attempt belong to a later frame.
    this.#needsRender = false;
    try {
      this.#content.resolveFrames();
      this.#camera.resolve();
      const viewProjection = this.#camera.viewProjection();
      const { items, frameTransforms } = this.#content.prepareRenderFrame();
      this.#picking.reconcileInteractionAvailability();
      if (this.#renderer.render(items, viewProjection, frameTransforms)) this.#completeSubmission();
      else this.#needsRender = true;
    } catch (error) {
      this.#failWebGPU(error);
    }
  }

  #completeSubmission(): void {
    this.#needsIdentityRefresh = false;
    this.#interactionSource.refresh();
    this.#completeReadyCycle();
    this.#camera.dispatchPendingChange();
  }

  #refreshIdentityIfNeeded(): void {
    if (!this.#needsIdentityRefresh || this.#needsRender || !this.#renderer.active) return;
    try {
      this.#renderer.updateFeatureIdentity(this.#content.compileRenderItems());
      this.#picking.reconcileInteractionAvailability();
      this.#needsIdentityRefresh = false;
    } catch (error) {
      this.#failWebGPU(error);
    }
  }

  #completeReadyCycle(): void {
    if (this.#readyCycle.settled) return;
    this.#state = 'ready';
    this.#clearError(WEBGPU_UNAVAILABLE);
    this.#clearError(DEVICE_LOST);
    this.#readyCycle.resolve();
    this.dispatchEvent(new CustomEvent('nve-scene-ready', { bubbles: true, composed: true, cancelable: false }));
    this.requestUpdate();
  }

  #handleDeviceLost(info: SceneGPUDeviceLostInfo): void {
    this.#picking.invalidate(new DOMException('The WebGPU device was lost while picking.', 'AbortError'));
    this.#renderer.disconnect();
    const error = new DOMException('The WebGPU device was lost.', 'AbortError');
    this.#abortRenderWaits(error);
    this.#readyCycle.reject(error);
    this.#readyCycle = createSceneSubmission();
    this.#state = 'failed';
    this.#requestRender();
    this.#dispatchError(DEVICE_LOST, info.message ?? 'The WebGPU device was lost.');
    this.requestUpdate();
  }

  #handleDeviceRecovered(lease: SharedDeviceLease): void {
    if (!this.isConnected) return;
    this.#state = 'initializing';
    this.requestUpdate();
    void this.updateComplete
      .then(() => {
        if (this.isConnected) this.#initializeRenderer(lease);
      })
      .catch(error => {
        if (this.isConnected) this.#failWebGPU(error);
      });
  }

  #handleRecoveryFailure(error: unknown): void {
    if (!this.isConnected) return;
    this.#state = 'failed';
    const failure = toNotSupportedError(error);
    this.#abortRenderWaits(failure);
    this.#readyCycle.reject(failure);
    this.requestUpdate();
  }

  #failWebGPU(error: unknown): void {
    this.#renderer.disconnect();
    this.#state = 'failed';
    this.#dispatchError(WEBGPU_UNAVAILABLE, getErrorMessage(error));
    const failure = toNotSupportedError(error);
    this.#abortRenderWaits(failure);
    this.#readyCycle.reject(failure);
    this.requestUpdate();
  }

  #dispatchError(code: SceneErrorCode, message: string): void {
    diagnosticReporterService.update({ active: true, code, element: this, message, severity: 'error' });
  }

  #clearError(code: SceneErrorCode): void {
    diagnosticReporterService.update({ active: false, code, element: this, message: '', severity: 'error' });
  }

  #isCurrentConnection(token: number): boolean {
    return this.isConnected && token === this.#connectionToken;
  }
}

function clientPointIsInside(rect: DOMRect, x: number, y: number): boolean {
  return x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'WebGPU is unavailable.';
}

function toNotSupportedError(error: unknown): DOMException {
  return error instanceof DOMException && error.name === 'NotSupportedError'
    ? error
    : new DOMException(getErrorMessage(error), 'NotSupportedError');
}
