// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveControllerHost } from 'lit';

import {
  GestureController,
  KeyNavigationSpatialController,
  type Gesture,
  type GestureInput,
  type PointerDownInput,
  type SpatialKeyCommand
} from '@nvidia-elements/core/internal';

import type { SceneBounds } from '../../math/bounds.js';
import { transformPointMat4 } from '../../math/mat4.js';
import { multiplyQuaternions } from '../../math/quaternion.js';
import type { Mat4Components, Quaternion, Vec3 } from '../../math/types.js';
import { transformPointByInverseRigidMatrix } from '../frame/points.js';
import { getFrameWorldMatrixPrecise, getNamedSceneFrame } from '../frame/state.js';
import { sceneCameraController, setCameraRuntimeProperty, type CameraBehaviorContribution } from './behavior.js';
import type { CameraElement, SceneCameraFollowMode } from './configuration.js';
import { fitCameraToBounds, type SceneCameraFitOptions } from './fit.js';
import { cameraInput, isCameraElement } from './input.js';
import {
  applyOrbitDrag,
  applyOrbitKey,
  applyOrbitWheel,
  applyOrbitZoom,
  copyCameraState,
  copyOrbitCameraState,
  createCameraViewProjection,
  DEFAULT_CAMERA_STATE,
  DEFAULT_ORBIT_CAMERA_STATE,
  orbitCameraStateToCameraState,
  pinchDistance,
  quaternionFromBasis,
  type SceneCameraChangeSource,
  type SceneCameraState,
  type OrbitCameraState,
  type SceneCameraChangeDetail
} from './math.js';
import { resolveCameraState, type CameraStatePatch, type CameraField } from './state.js';

type Contribution<Kind extends CameraBehaviorContribution['kind']> = Extract<
  CameraBehaviorContribution,
  { kind: Kind }
>;

interface CameraEntry<Value> {
  readonly behavior: CameraElement;
  readonly contribution: Value;
}

type ResolvedCameraBehavior = CameraEntry<CameraBehaviorContribution>;
type ResolvedBehaviorOf<Kind extends CameraBehaviorContribution['kind']> = CameraEntry<Contribution<Kind>>;
type CameraBehaviorSnapshot = CameraEntry<CameraBehaviorContribution | null> & { readonly revision: number };

type CameraHost = HTMLElement & ReactiveControllerHost;

export class CameraController implements ReactiveController {
  #behaviors: readonly ResolvedCameraBehavior[] = [];
  #behaviorSnapshot?: readonly CameraBehaviorSnapshot[];
  #canvas?: HTMLCanvasElement;
  readonly #host: CameraHost;
  #pendingChange?: SceneCameraChangeDetail;
  readonly #requestRender: () => void;
  #orbitState = copyOrbitCameraState(DEFAULT_ORBIT_CAMERA_STATE);
  #state = copyCameraState(DEFAULT_CAMERA_STATE);
  readonly #gestureController: GestureController<number>;

  constructor(options: { readonly host: CameraHost; readonly requestRender: () => void }) {
    this.#host = options.host;
    this.#requestRender = options.requestRender;
    new KeyNavigationSpatialController(options.host);
    this.#gestureController = new GestureController(options.host, {
      beginPinch: () => {
        this.resolve();
        return this.#getBehavior('orbit')?.contribution ? { context: this.#orbitState.offset.distance } : undefined;
      },
      shouldPreventContextMenu: () => {
        this.resolve();
        return Boolean(this.#getBehavior('orbit') || this.#getBehavior('top'));
      },
      suppressNativeDrag: true,
      touchAction: 'none'
    });
    options.host.addController(this);
  }

  hostConnected(): void {
    this.#host.addEventListener('nve-gesture', this.#handleGestureEvent as EventListener);
    this.#host.addEventListener('nve-gesture-input', this.#handleGestureInput as EventListener);
    this.#host.addEventListener('nve-key', this.#handleSpatialKeyEvent as EventListener);
  }

  hostDisconnected(): void {
    this.#host.removeEventListener('nve-gesture', this.#handleGestureEvent as EventListener);
    this.#host.removeEventListener('nve-gesture-input', this.#handleGestureInput as EventListener);
    this.#host.removeEventListener('nve-key', this.#handleSpatialKeyEvent as EventListener);
  }

  get state(): SceneCameraState {
    return copyCameraState(this.#state);
  }

  fitCamera(camera: CameraElement, bounds: SceneBounds | null, options: SceneCameraFitOptions = {}): boolean {
    if (bounds === null) return false;
    const entry = this.#getFitBehavior(camera);
    const rect = this.#host.getBoundingClientRect();
    const fit = fitCameraToBounds({
      bounds,
      state: this.#state,
      aspect: options.aspect ?? rect.width / rect.height,
      padding: options.padding,
      minimumDistance: entry.contribution.kind === 'orbit' ? entry.contribution.minDistance : 0,
      target:
        entry.contribution.kind === 'orbit' && this.#hasTargetOwner() ? this.#orbitState.target.position : undefined
    });
    this.#applyFit(entry, fit);
    this.resolve();
    this.#requestRender();
    return true;
  }

  #getFitBehavior(camera: CameraElement): ResolvedCameraBehavior {
    if (!(camera instanceof Element) || !isCameraElement(camera) || camera.closest('nve-scene') !== this.#host) {
      throw new TypeError('The fitted camera must belong to this scene.');
    }
    this.resolve();
    const entry = this.#behaviors.find(candidate => candidate.behavior === camera);
    if (!entry || entry.contribution.kind === 'follow') {
      throw new DOMException(
        'Fit requires an enabled, valid, unconflicted pose, orbit, or top camera.',
        'InvalidStateError'
      );
    }
    return entry;
  }

  #applyFit(entry: ResolvedCameraBehavior, fit: ReturnType<typeof fitCameraToBounds>): void {
    const { behavior, contribution } = entry;
    if (contribution.kind === 'pose') {
      setCameraRuntimeProperty(
        behavior,
        'position',
        this.#fitPosePosition(contribution.frame, fit.state.pose.position, behavior)
      );
    } else if (contribution.kind === 'orbit') {
      setCameraRuntimeProperty(behavior, 'maxDistance', Math.max(contribution.maxDistance, fit.distance));
      setCameraRuntimeProperty(behavior, 'distance', fit.distance);
      if (!this.#hasTargetOwner()) setCameraRuntimeProperty(behavior, 'target', fit.target);
    } else if (contribution.kind === 'top') {
      setCameraRuntimeProperty(behavior, 'altitude', fit.distance);
      setCameraRuntimeProperty(behavior, 'target', fit.target);
    }
    setCameraRuntimeProperty(behavior, 'near', fit.state.projection.near);
    setCameraRuntimeProperty(behavior, 'far', fit.state.projection.far);
    if (fit.state.projection.mode === 'orthographic') {
      setCameraRuntimeProperty(behavior, 'frustumHeight', fit.state.projection.frustumHeight);
    }
  }

  #fitPosePosition(frameName: string, position: Readonly<Vec3>, context: CameraElement): Vec3 {
    if (!frameName) return [...position];
    const matrix = this.#requireFrameMatrix(frameName, context);
    const local = transformPointByInverseRigidMatrix(matrix, position);
    if (!local.every(Number.isFinite)) throw new RangeError('Fitted local camera position must remain finite.');
    return local;
  }

  bindCanvas(canvas: HTMLCanvasElement): void {
    this.#canvas = canvas;
  }

  unbindCanvas(): void {
    this.#gestureController.target = undefined;
    this.#canvas = undefined;
  }

  trackChanges(): boolean {
    const previous = this.#behaviorSnapshot;
    const snapshot = this.#captureBehaviorSnapshot();
    const changed = snapshot !== previous;
    this.#behaviorSnapshot = snapshot;
    return changed;
  }

  resolve(): void {
    const snapshot = this.#captureBehaviorSnapshot();
    const contributions = this.#resolveBehaviorContributions(snapshot);
    this.#behaviors = contributions;
    const followMode = this.#getBehavior('follow')?.contribution.followMode;
    this.#orbitState = resolveCameraState({
      prior: this.#orbitState,
      patches: contributions.map(entry => this.#toCameraPatch(entry, followMode))
    });
    const pose = this.#getBehavior('pose');
    if (pose) {
      this.#state = this.#resolvePoseCameraState(pose.contribution, pose.behavior);
    } else if (contributions.length > 0 || !this.#hasEnabledPoseBehavior()) {
      this.#state = orbitCameraStateToCameraState(this.#orbitState);
    }
    this.#gestureController.target = this.#getBehavior('orbit') || this.#getBehavior('top') ? this.#canvas : undefined;
  }

  viewProjection(): Float64Array {
    const rect = this.#host.getBoundingClientRect();
    return createCameraViewProjection(this.#state, Math.max(rect.width, 1) / Math.max(rect.height, 1));
  }

  dispatchPendingChange(): void {
    const pending = this.#pendingChange;
    this.#pendingChange = undefined;
    if (!pending) return;
    this.#host.dispatchEvent(
      new CustomEvent<SceneCameraChangeDetail>('nve-scene-camera-change', {
        bubbles: true,
        cancelable: false,
        composed: true,
        detail: { cameraState: copyCameraState(pending.cameraState), source: pending.source }
      })
    );
  }

  #resolveBehaviorContributions(snapshot: readonly CameraBehaviorSnapshot[]): ResolvedCameraBehavior[] {
    const resolved: ResolvedCameraBehavior[] = [];
    for (const { behavior, contribution } of snapshot) {
      if (!contribution) continue;
      const frameResolved = this.#isCameraFrameResolved(contribution, behavior);
      sceneCameraController.reportFrameResolution(behavior, frameResolved);
      if (frameResolved) resolved.push({ behavior, contribution });
    }
    const resolvable = resolved.filter(({ behavior }) => !behavior.disabled);
    const conflicted = getConflictedCameraBehaviors(resolvable);
    const active = resolvable.filter(entry => !conflicted.has(entry.behavior));
    for (const { behavior } of snapshot) sceneCameraController.reportConflict(behavior, conflicted.has(behavior));
    return active;
  }

  #captureBehaviorSnapshot(): readonly CameraBehaviorSnapshot[] {
    const previous = this.#behaviorSnapshot;
    if (previous && this.#isBehaviorSnapshotCurrent(previous)) return previous;
    const snapshot = this.#readBehaviorSnapshot();
    return this.#isBehaviorSnapshotCurrent(snapshot) ? snapshot : this.#readBehaviorSnapshot();
  }

  #readBehaviorSnapshot(): readonly CameraBehaviorSnapshot[] {
    return getSceneCameras(this.#host).map(behavior => ({
      behavior,
      contribution: sceneCameraController.getContribution(behavior),
      revision: cameraInput(behavior).revision
    }));
  }

  #isBehaviorSnapshotCurrent(snapshot: readonly CameraBehaviorSnapshot[]): boolean {
    let index = 0;
    for (const element of this.#host.querySelectorAll(':scope nve-scene-camera')) {
      if (!isCameraElement(element) || element.closest('nve-scene') !== this.#host) continue;
      const entry = snapshot[index];
      if (!entry || !cameraSnapshotEntryMatchesCurrent(entry, element)) return false;
      index += 1;
    }
    return index === snapshot.length;
  }

  #toCameraPatch(
    entry: ResolvedCameraBehavior,
    followMode: SceneCameraFollowMode | undefined
  ): CameraStatePatch | undefined {
    const { behavior, contribution } = entry;
    switch (contribution.kind) {
      case 'orbit':
        return {
          offset: contribution.offset,
          projection: contribution.projection,
          target: {
            position: followMode ? undefined : contribution.target.position,
            heading: followMode === 'pose' ? undefined : contribution.target.heading
          }
        };
      case 'top':
        return contribution;
      case 'follow': {
        const frame = getNamedSceneFrame(this.#host, contribution.frame, behavior);
        if (!frame) return undefined;
        const matrix = getFrameWorldMatrixPrecise(frame);
        return {
          target: {
            position: [matrix[12], matrix[13], matrix[14]],
            heading: contribution.followMode === 'pose' ? Math.atan2(matrix[1], matrix[0]) : undefined
          }
        };
      }
      case 'pose':
        return undefined;
    }
  }

  #resolvePoseCameraState({ frame, pose, projection }: Contribution<'pose'>, context: CameraElement): SceneCameraState {
    if (!frame) return { pose, projection: { ...projection } };
    const matrix = this.#requireFrameMatrix(frame, context);
    return {
      pose: {
        position: transformPointMat4(matrix, pose.position),
        orientation: multiplyQuaternions(frameOrientation(matrix), pose.orientation)
      },
      projection: { ...projection }
    };
  }

  #isCameraFrameResolved(contribution: CameraBehaviorContribution, context: CameraElement): boolean {
    if (contribution.kind === 'follow' || (contribution.kind === 'pose' && contribution.frame)) {
      return getNamedSceneFrame(this.#host, contribution.frame, context) !== undefined;
    }
    return true;
  }

  #requireFrameMatrix(name: string, context: CameraElement): ReturnType<typeof getFrameWorldMatrixPrecise> {
    const frame = getNamedSceneFrame(this.#host, name, context);
    if (!frame) throw new DOMException('The camera frame is unresolved.', 'InvalidStateError');
    return getFrameWorldMatrixPrecise(frame);
  }

  #hasEnabledPoseBehavior(): boolean {
    return getSceneCameras(this.#host).some(camera => camera.behavior === 'pose' && !camera.disabled);
  }

  #getBehavior<Kind extends CameraBehaviorContribution['kind']>(kind: Kind): ResolvedBehaviorOf<Kind> | undefined {
    return this.#behaviors.find((entry): entry is ResolvedBehaviorOf<Kind> => entry.contribution.kind === kind);
  }

  #hasTargetOwner(): boolean {
    return this.#getBehavior('follow') !== undefined;
  }

  readonly #handleGestureInput = (event: CustomEvent<GestureInput>): void => {
    const input = event.detail;
    if (input.kind === 'pointerend') {
      if (input.event.button === 2) input.event.preventDefault();
      return;
    }
    this.resolve();
    const orbit = this.#getBehavior('orbit')?.contribution;
    if (input.kind === 'wheel') {
      if (orbit && input.claim()) this.#setUserState(applyOrbitWheel(this.#orbitState, input.deltaY, orbit), 'wheel');
    } else this.#handlePointerDownInput(input, orbit);
  };

  #handlePointerDownInput(input: PointerDownInput, orbit: Contribution<'orbit'> | undefined): void {
    const interactive = Boolean(orbit || this.#getBehavior('top'));
    const pointer = input.event;
    if (pointer.button === 2 && interactive) {
      if (input.claim({ kind: 'pan' })) pointer.preventDefault();
    } else if (orbit && (pointer.button === 0 || pointer.pointerType === 'touch')) {
      input.claim({ kind: 'drag', pinchCandidate: pointer.pointerType === 'touch' });
    }
  }

  readonly #handleGestureEvent = (event: CustomEvent<Gesture<number>>): void => {
    const gesture = event.detail;
    const orbit = this.#getBehavior('orbit')?.contribution;
    switch (gesture.kind) {
      case 'drag':
        if (orbit)
          this.#setUserState(applyOrbitDrag(this.#orbitState, gesture, orbit), pointerCameraSource(gesture.event));
        return;
      case 'pan':
        return this.#handlePan(gesture);
      case 'pinch':
        if (orbit)
          this.#setUserState(
            applyOrbitZoom(this.#orbitState, pinchDistance(gesture.context, gesture.scale), orbit),
            'touch'
          );
        return;
      default: {
        const exhaustive: never = gesture;
        throw new Error(`Unhandled camera gesture: ${String(exhaustive)}`);
      }
    }
  };

  #handlePan(gesture: Extract<Gesture<number>, { kind: 'pan' }>): void {
    const top = this.#getBehavior('top')?.contribution;
    if (!top && this.#hasTargetOwner()) return;
    const direction = top ? 1 : -1;
    const next = gesture.event.shiftKey
      ? this.#moveVerticallyByPixels(gesture.movementY, top)
      : this.#panByPixels(gesture.movementX * direction, gesture.movementY * direction, top);
    this.#setUserState(next, pointerCameraSource(gesture.event));
  }

  readonly #handleSpatialKeyEvent = (event: CustomEvent<SpatialKeyCommand>): void => {
    const command = event.detail;
    this.resolve();
    const top = this.#getBehavior('top')?.contribution;
    const orbit = this.#getBehavior('orbit')?.contribution;
    if (!top && !orbit) return;
    const next =
      command.kind === 'direction'
        ? this.#getDirectionalKeyState(command, top, orbit)
        : orbit
          ? applyOrbitKey(this.#orbitState, command.key, orbit)
          : null;
    if (!next) return;
    this.#setUserState(next, 'keyboard');
    command.event.preventDefault();
  };

  #getDirectionalKeyState(
    command: Extract<SpatialKeyCommand, { kind: 'direction' }>,
    top: Contribution<'top'> | undefined,
    orbit: Contribution<'orbit'> | undefined
  ): OrbitCameraState | null {
    if (command.ctrlKey && command.shiftKey && command.vertical !== 0) {
      return this.#hasTargetOwner() ? null : this.#moveVerticallyByPixels(command.vertical * 20, top);
    }
    if (command.shiftKey) {
      return this.#hasTargetOwner() ? null : this.#panByPixels(command.horizontal * 20, -command.vertical * 20, top);
    }
    if (top) return this.#panByPixels(command.horizontal * 20, command.vertical * 20, top);
    return orbit ? applyOrbitKey(this.#orbitState, command.key, orbit) : null;
  }

  #panByPixels(rightPixels: number, forwardPixels: number, top: Contribution<'top'> | undefined): OrbitCameraState {
    const next = copyOrbitCameraState(this.#orbitState);
    const scale = this.#worldUnitsPerPixel(next, top);
    const azimuth = next.target.heading + next.offset.azimuth;
    const sine = Math.sin(azimuth);
    const cosine = Math.cos(azimuth);
    next.target.position[0] += (-sine * rightPixels + cosine * forwardPixels) * scale;
    next.target.position[1] += (cosine * rightPixels + sine * forwardPixels) * scale;
    return next;
  }

  #moveVerticallyByPixels(upPixels: number, top: Contribution<'top'> | undefined): OrbitCameraState {
    const next = copyOrbitCameraState(this.#orbitState);
    next.target.position[2] += upPixels * this.#worldUnitsPerPixel(next, top);
    return next;
  }

  #worldUnitsPerPixel(state: OrbitCameraState, top: Contribution<'top'> | undefined): number {
    const height = Math.max(this.#canvas?.getBoundingClientRect().height ?? 0, 1);
    return top
      ? (state.projection.mode === 'orthographic' ? state.projection.frustumHeight : top.offset.distance) / height
      : (2 *
          state.offset.distance *
          Math.tan(state.projection.mode === 'perspective' ? state.projection.verticalFieldOfView / 2 : 0.5)) /
          height;
  }

  #setUserState(state: OrbitCameraState, source: SceneCameraChangeSource): void {
    this.#syncUserStateToBehaviors(state);
    this.#orbitState = copyOrbitCameraState(state);
    this.#state = orbitCameraStateToCameraState(state);
    this.#pendingChange = { source, cameraState: this.#state };
    this.#requestRender();
  }

  #syncUserStateToBehaviors(state: OrbitCameraState): void {
    const followMode = this.#getBehavior('follow')?.contribution.followMode;
    for (const { behavior, contribution } of this.#behaviors) {
      if (contribution.kind === 'orbit') {
        setCameraRuntimeProperty(behavior, 'distance', state.offset.distance);
        setCameraRuntimeProperty(behavior, 'polarAngle', state.offset.polarAngle);
        setCameraRuntimeProperty(behavior, 'azimuth', state.offset.azimuth);
        setCameraRuntimeProperty(behavior, 'projection', state.projection.mode);
        if (state.projection.mode === 'perspective')
          setCameraRuntimeProperty(behavior, 'verticalFieldOfView', state.projection.verticalFieldOfView);
        else setCameraRuntimeProperty(behavior, 'frustumHeight', state.projection.frustumHeight);
      } else if (contribution.kind === 'top') {
        setCameraRuntimeProperty(
          behavior,
          'frustumHeight',
          state.projection.mode === 'orthographic' ? state.projection.frustumHeight : behavior.frustumHeight
        );
      } else continue;
      const targetOwner = contribution.kind === 'top' ? undefined : followMode;
      if (!targetOwner) setCameraRuntimeProperty(behavior, 'target', [...state.target.position]);
      if (targetOwner !== 'pose') setCameraRuntimeProperty(behavior, 'heading', state.target.heading);
    }
  }
}

function frameOrientation(matrix: Mat4Components) {
  return quaternionFromBasis(
    [matrix[0], matrix[1], matrix[2]],
    [matrix[4], matrix[5], matrix[6]],
    [matrix[8], matrix[9], matrix[10]]
  );
}

function getConflictedCameraBehaviors(
  entries: readonly { behavior: CameraElement; contribution: CameraBehaviorContribution }[]
): Set<CameraElement> {
  if (entries.length < 2) return new Set();
  if (entries.some(({ contribution }) => contribution.kind === 'pose')) {
    return new Set(entries.map(({ behavior }) => behavior));
  }
  const owners = new Map<CameraField, CameraElement>();
  const conflicted = new Set<CameraElement>();
  for (const { behavior, contribution } of entries) {
    for (const field of contribution.fields) {
      const previous = owners.get(field);
      if (previous) {
        conflicted.add(previous);
        conflicted.add(behavior);
      } else owners.set(field, behavior);
    }
  }
  return conflicted;
}

function cameraSnapshotEntryMatchesCurrent(entry: CameraBehaviorSnapshot, camera: CameraElement): boolean {
  if (entry.behavior !== camera || entry.revision !== cameraInput(camera).revision) return false;
  const contribution = entry.contribution;
  if (!contribution) return camera.disabled;
  if (camera.disabled) return false;
  if (contribution.kind === 'orbit' || contribution.kind === 'top') {
    return sameTuple(contribution.target.position, camera.target);
  }
  return (
    contribution.kind !== 'pose' ||
    (sameTuple(contribution.pose.position, camera.position) &&
      sameNormalizedQuaternion(contribution.pose.orientation, camera.orientation))
  );
}

function sameTuple(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((value, index) => Object.is(value, right[index] ?? Number.NaN));
}

function sameNormalizedQuaternion(left: Readonly<Quaternion>, right: Readonly<Quaternion>): boolean {
  const magnitude = Math.hypot(right[0], right[1], right[2], right[3]);
  return (
    magnitude > 0 &&
    Object.is(left[0], right[0] / magnitude) &&
    Object.is(left[1], right[1] / magnitude) &&
    Object.is(left[2], right[2] / magnitude) &&
    Object.is(left[3], right[3] / magnitude)
  );
}

function getSceneCameras(scene: HTMLElement): CameraElement[] {
  return [...scene.querySelectorAll(':scope nve-scene-camera')].filter(
    (element): element is CameraElement => isCameraElement(element) && element.closest('nve-scene') === scene
  );
}

function pointerCameraSource(event: PointerEvent): Extract<SceneCameraChangeSource, 'pointer' | 'touch'> {
  return event.pointerType === 'touch' ? 'touch' : 'pointer';
}
