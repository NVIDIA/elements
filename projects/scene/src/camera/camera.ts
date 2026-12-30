// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';

import {
  cameraPropertyFromAttribute,
  SCENE_CAMERA_PROPERTY_BEHAVIORS
} from '../internal/composition/camera/behavior.js';
import type {
  CameraConfiguration,
  SceneCameraBehavior,
  SceneCameraFollowMode,
  SceneCameraProjectionMode
} from '../internal/composition/camera/configuration.js';
import { cameraInput, registerCameraInput } from '../internal/composition/camera/input.js';
import { DEFAULT_FAR, DEFAULT_NEAR, DEFAULT_ORBIT_CAMERA_STATE } from '../internal/composition/camera/math.js';
import { notifyOwningScene } from '../internal/composition/scene/notifications.js';
import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { trackSceneInputs } from '../internal/dom/track-inputs.js';
import type { Quaternion, Vec3 } from '../internal/math/types.js';

function numberConverter(fallback: number) {
  return (value: string | null) => (value === null ? fallback : Number(value));
}

function cameraBehaviorConverter(value: string | null): SceneCameraBehavior {
  return value === 'orbit' || value === 'follow' || value === 'top' ? value : 'pose';
}

const defaults = DEFAULT_ORBIT_CAMERA_STATE;

/**
 * @element nve-scene-camera
 * @description Configures a pose, orbit, follow, or top camera for the owning scene. Camera rotations use the optical basis, with X pointing right,
 * Y pointing down, and Z pointing forward.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/camera
 * @stable false
 */
export class SceneCamera extends LitElement implements CameraConfiguration {
  static styles = createSceneHostStyles();

  static readonly metadata = {
    tag: 'nve-scene-camera',
    version: '0.0.0'
  };

  static {
    // Track same-value assignments without recording the accessor initializers as authored input.
    trackSceneInputs(this.prototype, Object.keys(SCENE_CAMERA_PROPERTY_BEHAVIORS), {
      record: (camera, name) => (cameraInput(camera).recordAssignment(name) ? 'render' : undefined)
    });
  }

  constructor() {
    super();
    registerCameraInput(this);
  }

  /**
   * Chooses pose (default), orbit, follow, or top. Pose preserves rotation and roll; orbit
   * enables navigation and can compose with follow. Top is orthographic with independent
   * altitude and extent. Explicit ignored inputs warn with camera-property-inactive;
   * invalid active inputs make the camera inert. See the overview for active inputs.
   */
  @property({ converter: cameraBehaviorConverter, noAccessor: true })
  accessor behavior: SceneCameraBehavior = 'pose';

  /** Sets the camera target in x y z order for orbit and top behaviors. */
  @property({ noAccessor: true, type: Array })
  accessor target: Vec3 = [...defaults.target.position];

  /** Sets the target heading in radians for orbit and top behaviors. */
  @property({ converter: numberConverter(defaults.target.heading), noAccessor: true })
  accessor heading: number = defaults.target.heading;

  /** Sets the distance from the target in meters for the orbit behavior. */
  @property({ converter: numberConverter(defaults.offset.distance), noAccessor: true })
  accessor distance: number = defaults.offset.distance;

  /** Sets the polar angle in radians from positive Z for the orbit behavior. */
  @property({ attribute: 'polar-angle', converter: numberConverter(defaults.offset.polarAngle), noAccessor: true })
  accessor polarAngle: number = defaults.offset.polarAngle;

  /** Sets the azimuth in radians relative to target heading for the orbit behavior. */
  @property({ converter: numberConverter(defaults.offset.azimuth), noAccessor: true })
  accessor azimuth: number = defaults.offset.azimuth;

  /**
   * Chooses the projection for `pose` and `orbit` cameras.
   * Use `perspective` (default) to judge depth in a 3D scene. Objects appear smaller
   * as they move away from the camera.
   * Use `orthographic` to compare sizes and clearances on a map or floor plan.
   * Objects stay the same size on screen as they move away from the camera.
   * The `top` behavior always uses orthographic projection.
   */
  @property({
    converter: (value: string | null) => (value === 'orthographic' ? 'orthographic' : 'perspective'),
    noAccessor: true
  })
  accessor projection: SceneCameraProjectionMode = 'perspective';

  /** Sets the perspective vertical field of view in radians for pose and orbit behaviors. */
  @property({ attribute: 'vertical-field-of-view', converter: numberConverter(Math.PI / 4), noAccessor: true })
  accessor verticalFieldOfView: number = Math.PI / 4;

  /** Sets the orthographic extent in meters for pose, orbit, and top behaviors. */
  @property({ attribute: 'frustum-height', converter: numberConverter(40), noAccessor: true })
  accessor frustumHeight: number = 40;

  /** Sets the camera translation in x y z order. Used by the pose behavior. */
  @property({ noAccessor: true, type: Array })
  accessor position: Vec3 = [0, 0, 0];

  /**
   * XYZW world-from-optical-camera quaternion for pose behavior, preserving roll.
   * With frame, rotation is relative to that frame. Finite nonzero values normalize on capture.
   */
  @property({ noAccessor: true, type: Array })
  accessor orientation: Quaternion = [0, 0, 0, 1];

  /** Sets the positive near clipping distance in meters for pose, orbit, and top behaviors. */
  @property({ converter: numberConverter(DEFAULT_NEAR), noAccessor: true })
  accessor near: number = DEFAULT_NEAR;

  /** Sets the far clipping distance in meters for pose, orbit, and top behaviors. */
  @property({ converter: numberConverter(DEFAULT_FAR), noAccessor: true })
  accessor far: number = DEFAULT_FAR;

  /** The smallest permitted orbit distance in meters. Used by the orbit behavior. */
  @property({ attribute: 'min-distance', converter: numberConverter(0.5), noAccessor: true })
  accessor minDistance: number = 0.5;

  /** The largest permitted orbit distance in meters. Used by the orbit behavior. */
  @property({ attribute: 'max-distance', converter: numberConverter(200), noAccessor: true })
  accessor maxDistance: number = 200;

  /**
   * Frame tracked by follow, or parent of a pose camera's local pose. Names search the
   * nearest model scope then outward; arm/tcp addresses a model member. Targets must be
   * unique and in this scene. Missing, duplicate, cyclic, or cross-scene references report
   * frame-unresolved and stay inert until recovery. Hidden or invalid chains suppress it.
   */
  @property({ noAccessor: true, type: String })
  accessor frame: string | null = null;

  /** Chooses whether the follow behavior tracks position only or the frame pose. */
  @property({
    attribute: 'follow-mode',
    converter: (value: string | null) => (value === 'pose' ? 'pose' : 'position'),
    noAccessor: true
  })
  accessor followMode: SceneCameraFollowMode = 'position';

  /** Sets the physical camera distance above the target for the top behavior. */
  @property({ converter: numberConverter(40), noAccessor: true })
  accessor altitude: number = 40;

  /** Disables this declarative camera behavior by attribute presence. */
  @property({ noAccessor: true, reflect: true, type: Boolean })
  accessor disabled: boolean = false;

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    const propertyName = cameraPropertyFromAttribute(name);
    const apply = () => super.attributeChangedCallback(name, oldValue, value);
    if (propertyName) cameraInput(this).applyAttribute(propertyName, value !== null, apply);
    else apply();
  }

  protected override updated(changedProperties: PropertyValues<this>): void {
    // Qualified camera frames can address anonymous models, which resolution reports on.
    if (changedProperties.has('frame')) notifyOwningScene(this, 'composition');
    else if (changedProperties.size > 0) notifyOwningScene(this);
  }
}
