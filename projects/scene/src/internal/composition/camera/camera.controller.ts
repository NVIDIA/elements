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
import {
  getCameraContribution,
  reportCameraError,
  setCameraRuntimeProperties,
  type CameraBehaviorContribution
} from './behavior.js';
import type { CameraConfiguration, CameraElement } from './configuration.js';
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
  resolveCameraState,
  type SceneCameraChangeSource,
  type SceneCameraState,
  type OrbitCameraState,
  type SceneCameraChangeDetail
} from './math.js';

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

type CameraControllerOptions = { readonly host: CameraHost; readonly requestRender: () => void };

export class CameraController implements ReactiveController {
  #behaviors: readonly ResolvedCameraBehavior[] = [];
  #behaviorSnapshot?: readonly CameraBehaviorSnapshot[];
  #canvas?: HTMLCanvasElement;
  readonly #options: CameraControllerOptions;
  #pendingChange?: SceneCameraChangeDetail;
  #orbitState = DEFAULT_ORBIT_CAMERA_STATE;
  #state = DEFAULT_CAMERA_STATE;
  readonly #gestureController: GestureController<number>;

  constructor(options: CameraControllerOptions) {
    this.#options = options;
    new KeyNavigationSpatialController(options.host);
    this.#gestureController = new GestureController(options.host, {
      beginPinch: () => {
        this.resolve();
        return this.#getBehavior('orbit') ? { context: this.#orbitState.offset.distance } : undefined;
      },
      shouldPreventContextMenu: () => {
        this.resolve();
        return this.#getNavigationBehavior() !== undefined;
      },
      suppressNativeDrag: true,
      touchAction: 'none'
    });
    options.host.addController(this);
  }

  hostConnected(): void {
    this.#options.host.addEventListener('nve-gesture', this.#handleGestureEvent as EventListener);
    this.#options.host.addEventListener('nve-gesture-input', this.#handleGestureInput as EventListener);
    this.#options.host.addEventListener('nve-key', this.#handleSpatialKeyEvent as EventListener);
  }

  hostDisconnected(): void {
    this.#options.host.removeEventListener('nve-gesture', this.#handleGestureEvent as EventListener);
    this.#options.host.removeEventListener('nve-gesture-input', this.#handleGestureInput as EventListener);
    this.#options.host.removeEventListener('nve-key', this.#handleSpatialKeyEvent as EventListener);
  }

  get state(): SceneCameraState {
    return copyCameraState(this.#state);
  }

  fitCamera(camera: CameraElement, bounds: SceneBounds | null, options: SceneCameraFitOptions = {}): boolean {
    if (bounds === null) return false;
    const entry = this.#getFitBehavior(camera);
    const rect = this.#options.host.getBoundingClientRect();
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
    this.#options.requestRender();
    return true;
  }

  #getFitBehavior(camera: CameraElement): ResolvedCameraBehavior {
    if (
      !(camera instanceof Element) ||
      !isCameraElement(camera) ||
      camera.closest('nve-scene') !== this.#options.host
    ) {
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

  #applyFit({ behavior, contribution }: ResolvedCameraBehavior, fit: ReturnType<typeof fitCameraToBounds>): void {
    const properties: Partial<CameraConfiguration> = {};
    if (contribution.kind === 'pose') {
      properties.position = this.#fitPosePosition(contribution.frame, fit.state.pose.position, behavior);
    } else if (contribution.kind === 'orbit') {
      properties.maxDistance = Math.max(contribution.maxDistance, fit.distance);
      properties.distance = fit.distance;
      if (!this.#hasTargetOwner()) properties.target = fit.target;
    } else if (contribution.kind === 'top') {
      properties.altitude = fit.distance;
      properties.target = fit.target;
    }
    const { near, far } = fit.state.projection;
    properties.near = near;
    properties.far = far;
    if (fit.state.projection.mode === 'orthographic') properties.frustumHeight = fit.state.projection.frustumHeight;
    setCameraRuntimeProperties(behavior, properties);
  }

  #fitPosePosition(frameName: string, position: Readonly<Vec3>, context: CameraElement): Vec3 {
    if (!frameName) return [...position];
    const matrix = this.#requireFrameMatrix(frameName, context);
    const local = transformPointByInverseRigidMatrix(matrix, position);
    if (!local.every(Number.isFinite)) throw new RangeError('Fitted local camera position must remain finite.');
    return local;
  }

  bindCanvas(canvas: HTMLCanvasElement | undefined): void {
    if (!canvas) this.#gestureController.target = undefined;
    this.#canvas = canvas;
  }

  trackChanges(): boolean {
    const previous = this.#behaviorSnapshot;
    this.#behaviorSnapshot = this.#captureBehaviorSnapshot();
    return this.#behaviorSnapshot !== previous;
  }

  resolve(): void {
    const snapshot = this.#captureBehaviorSnapshot();
    const contributions = this.#resolveBehaviorContributions(snapshot);
    this.#behaviors = contributions;
    const navigation = this.#getNavigationBehavior();
    this.#orbitState = resolveCameraState(this.#orbitState, navigation?.contribution, this.#getFollowTarget());
    const pose = this.#getBehavior('pose');
    if (pose) {
      this.#state = this.#resolvePoseCameraState(pose.contribution, pose.behavior);
    } else if (
      contributions.length ||
      !snapshot.some(({ behavior }) => behavior.behavior === 'pose' && !behavior.disabled)
    ) {
      this.#state = orbitCameraStateToCameraState(this.#orbitState);
    }
    this.#gestureController.target = navigation ? this.#canvas : undefined;
  }

  viewProjection(): Float64Array {
    const rect = this.#options.host.getBoundingClientRect();
    return createCameraViewProjection(this.#state, Math.max(rect.width, 1) / Math.max(rect.height, 1));
  }

  dispatchPendingChange(): void {
    const pending = this.#pendingChange;
    this.#pendingChange = undefined;
    if (!pending) return;
    this.#options.host.dispatchEvent(
      new CustomEvent<SceneCameraChangeDetail>('nve-scene-camera-change', {
        bubbles: true,
        cancelable: false,
        composed: true,
        detail: { cameraState: copyCameraState(pending.cameraState), source: pending.source }
      })
    );
  }

  #resolveBehaviorContributions(snapshot: readonly CameraBehaviorSnapshot[]): ResolvedCameraBehavior[] {
    const resolved = snapshot.filter(entry => this.#resolveBehaviorFrame(entry));
    const enabled = resolved.filter(({ behavior }) => !behavior.disabled);
    const conflicts = enabled.length > 1 ? getConflictedCameraBehaviors(enabled) : undefined;
    const active = conflicts ? enabled.filter(entry => !conflicts.has(entry.behavior)) : enabled;
    for (const { behavior } of snapshot) reportCameraError(behavior, 'conflict', conflicts?.has(behavior) ?? false);
    return active;
  }

  #captureBehaviorSnapshot(): readonly CameraBehaviorSnapshot[] {
    const previous = this.#behaviorSnapshot;
    if (previous && this.#isBehaviorSnapshotCurrent(previous)) return previous;
    const snapshot = this.#readBehaviorSnapshot();
    return this.#isBehaviorSnapshotCurrent(snapshot) ? snapshot : this.#readBehaviorSnapshot();
  }

  #readBehaviorSnapshot(): readonly CameraBehaviorSnapshot[] {
    return getSceneCameras(this.#options.host).map(behavior => ({
      behavior,
      contribution: getCameraContribution(behavior),
      revision: cameraInput(behavior).revision
    }));
  }

  #isBehaviorSnapshotCurrent(snapshot: readonly CameraBehaviorSnapshot[]): boolean {
    let index = 0;
    for (const element of this.#options.host.querySelectorAll(':scope nve-scene-camera')) {
      if (!isCameraElement(element) || element.closest('nve-scene') !== this.#options.host) continue;
      const entry = snapshot[index];
      if (!entry || !cameraSnapshotEntryMatchesCurrent(entry, element)) return false;
      index += 1;
    }
    return index === snapshot.length;
  }

  #getFollowTarget(): Parameters<typeof resolveCameraState>[2] {
    const entry = this.#getBehavior('follow');
    if (!entry) return undefined;
    const {
      behavior,
      contribution: { followMode: mode, frame }
    } = entry;
    const target = getNamedSceneFrame(this.#options.host, frame, behavior);
    if (!target) return { mode };
    const matrix = getFrameWorldMatrixPrecise(target);
    return {
      mode,
      position: [matrix[12], matrix[13], matrix[14]],
      heading: mode === 'pose' ? Math.atan2(matrix[1], matrix[0]) : undefined
    };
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

  #resolveBehaviorFrame(entry: CameraBehaviorSnapshot): entry is CameraBehaviorSnapshot & ResolvedCameraBehavior {
    const { behavior, contribution } = entry;
    if (!contribution) return false;
    const frame = 'frame' in contribution ? contribution.frame : '';
    const resolved = !frame || getNamedSceneFrame(this.#options.host, frame, behavior) !== undefined;
    reportCameraError(behavior, 'frame', !resolved);
    return resolved;
  }

  #requireFrameMatrix(name: string, context: CameraElement): ReturnType<typeof getFrameWorldMatrixPrecise> {
    const frame = getNamedSceneFrame(this.#options.host, name, context);
    if (!frame) throw new DOMException('The camera frame is unresolved.', 'InvalidStateError');
    return getFrameWorldMatrixPrecise(frame);
  }

  #getBehavior<Kind extends CameraBehaviorContribution['kind']>(kind: Kind): ResolvedBehaviorOf<Kind> | undefined {
    return this.#behaviors.find((entry): entry is ResolvedBehaviorOf<Kind> => entry.contribution.kind === kind);
  }

  #getNavigationBehavior() {
    return this.#getBehavior('orbit') ?? this.#getBehavior('top');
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
    const navigation = this.#getNavigationBehavior()?.contribution;
    if (!navigation) return;
    const next =
      command.kind === 'direction'
        ? this.#getDirectionalKeyState(command, navigation)
        : navigation.kind === 'orbit'
          ? applyOrbitKey(this.#orbitState, command.key, navigation)
          : null;
    if (!next) return;
    this.#setUserState(next, 'keyboard');
    command.event.preventDefault();
  };

  #getDirectionalKeyState(
    command: Extract<SpatialKeyCommand, { kind: 'direction' }>,
    navigation: Contribution<'top' | 'orbit'>
  ): OrbitCameraState | null {
    const top = navigation.kind === 'top' ? navigation : undefined;
    if (command.shiftKey && this.#hasTargetOwner()) return null;
    if (command.ctrlKey && command.shiftKey && command.vertical !== 0) {
      return this.#moveVerticallyByPixels(command.vertical * 20, top);
    }
    if (command.shiftKey || navigation.kind === 'top') {
      const vertical = command.shiftKey ? -command.vertical : command.vertical;
      return this.#panByPixels(command.horizontal * 20, vertical * 20, top);
    }
    return applyOrbitKey(this.#orbitState, command.key, navigation);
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
    this.#state = orbitCameraStateToCameraState(state);
    this.#orbitState = state;
    this.#pendingChange = { source, cameraState: this.#state };
    this.#options.requestRender();
  }

  #syncUserStateToBehaviors(state: OrbitCameraState): void {
    const navigation = this.#getNavigationBehavior();
    if (!navigation) return;
    const { behavior, contribution } = navigation;
    const orbit = contribution.kind === 'orbit';
    const followMode = orbit ? this.#getBehavior('follow')?.contribution.followMode : undefined;
    const { projection, target } = state;
    const properties = orbit
      ? orbitRuntimeProperties(state)
      : { frustumHeight: projection.mode === 'orthographic' ? projection.frustumHeight : behavior.frustumHeight };
    if (!followMode) properties.target = [...target.position];
    if (followMode !== 'pose') properties.heading = target.heading;
    setCameraRuntimeProperties(behavior, properties);
  }
}

function orbitRuntimeProperties({ offset, projection }: OrbitCameraState): Partial<CameraConfiguration> {
  const fields = { ...offset, projection: projection.mode };
  return projection.mode === 'perspective'
    ? { ...fields, verticalFieldOfView: projection.verticalFieldOfView }
    : { ...fields, frustumHeight: projection.frustumHeight };
}

function frameOrientation(matrix: Mat4Components) {
  return quaternionFromBasis(
    [matrix[0], matrix[1], matrix[2]],
    [matrix[4], matrix[5], matrix[6]],
    [matrix[8], matrix[9], matrix[10]]
  );
}

function getConflictedCameraBehaviors(entries: readonly ResolvedCameraBehavior[]): Set<CameraElement> {
  // Pose and top own the whole camera. Only one orbit and one follow can share it.
  const counts = { orbit: 0, follow: 0, top: 0, pose: 0 };
  for (const { contribution } of entries) counts[contribution.kind]++;
  const conflicts = new Set<CameraElement>();
  for (const { behavior, contribution } of entries) {
    if (counts.pose || counts.top || counts[contribution.kind] > 1) conflicts.add(behavior);
  }
  return conflicts;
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
