// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement, nothing, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';

import {
  captureFramePose,
  trackPoseInputs,
  getFramePose,
  invalidateFrameTransform,
  notifyFrameStateChange,
  registerFrameState,
  setFrameTransform
} from '../internal/composition/frame/local-state.js';
import { sceneOpacity, opacityConverter } from '../internal/composition/frame/opacity.js';
import { validateFrameName } from '../internal/composition/frame/registry.js';
import { captureJointAxis, composeJointMotion, type SceneJointType } from '../internal/composition/joint/motion.js';
import {
  disconnectJoint,
  getJointMimicValue,
  publishJointValue,
  registerJoint
} from '../internal/composition/joint/state.js';
import { reportError, reportWarning } from '../internal/diagnostics/reporter.service.js';
import { trackSceneInputs } from '../internal/dom/track-inputs.js';
import type { Quaternion, ScenePose, Vec3 } from '../internal/math/types.js';

const JOINT_TYPES: readonly SceneJointType[] = ['revolute', 'continuous', 'prismatic', 'fixed'];
const jointDiagnostics = {
  'frame-transform': 'Joint origin must contain finite values and a nonzero quaternion.',
  'joint-axis': 'Joint axis must contain three finite components and have nonzero length.',
  'joint-limit': 'Joint value is outside its limits, or the limits are reversed.',
  'joint-mimic': 'Mimic must name one non-mimic joint in the same scene and scope.',
  'joint-type': 'Joint type must be revolute, continuous, prismatic, or fixed.',
  'joint-value': 'Joint values, calibration, and limits must be finite numbers.'
};

export type { SceneJointType } from '../internal/composition/joint/motion.js';

/**
 * @element nve-scene-joint
 * @description Connects a named child body to a parent body in the same model. The child pose composes the parent transform, joint origin,
 * and joint motion in that order.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/joint
 * @stable false
 */
export class SceneJoint extends LitElement {
  /**
   * Multiplies source alpha along the resolved frame chain.
   * Finite values clamp to [0, 1]. Invalid values restore 1. Zero disables drawing and picking.
   */
  @property({ converter: opacityConverter })
  @sceneOpacity()
  accessor opacity!: number;

  static readonly metadata = { tag: 'nve-scene-joint', version: '0.0.0' };

  static {
    trackPoseInputs(this.prototype, joint => joint.#applyInput());
    trackSceneInputs(
      this.prototype,
      [
        'type',
        'value',
        'lower',
        'upper',
        'offset',
        'scale',
        'mimic',
        'mimicMultiplier',
        'mimicOffset'
      ] satisfies readonly (keyof SceneJoint)[],
      {
        enumerable: true,
        record(joint, name) {
          joint.#applyInput();
          return name === 'mimic' ? 'composition' : undefined;
        }
      }
    );
  }

  /** Joint identifier in this model's joint namespace. */
  @property({ type: String }) name: string | null = null;

  /** Required parent body name in this model scope. */
  @property({ type: String }) parent: string | null = null;

  /** Child body name in this model scope. Each child accepts exactly one incoming joint. */
  @property({ type: String }) child: string | null = null;

  /** Current parent-to-child pose, including origin and motion. */
  get pose(): ScenePose {
    return getFramePose(this);
  }

  render() {
    return nothing;
  }

  protected override updated(changes: PropertyValues<this>): void {
    if (changes.has('name')) validateFrameName(this);
    if (changes.has('name') || changes.has('parent') || changes.has('child')) notifyFrameStateChange(this);
  }

  #axis: Vec3 = [1, 0, 0];
  #limitEpisode = '';
  #inputRevision = 0;

  constructor() {
    super();
    registerFrameState(this);
    registerJoint(
      this,
      () => this.applyDeclarativeTransform(),
      () => this.mimic
    );
  }

  /** Joint origin translation in parent-body coordinates, in meters. Applies synchronously. */
  @property({ type: Array, noAccessor: true })
  accessor position: Vec3 | null = null;

  /** Joint origin orientation as an XYZW quaternion in parent-body coordinates. Applies synchronously. */
  @property({ type: Array, noAccessor: true })
  accessor orientation: Quaternion | null = null;

  /**
   * Selects motion, defaulting to revolute. Revolute and continuous rotate about axis
   * in radians; continuous allows rotations past ±π and ignores limits. Prismatic
   * translates along axis in meters. Fixed contributes identity motion and ignores axis.
   * Unknown types report joint-type and invalidate this transform until corrected.
   */
  @property({ type: String, noAccessor: true })
  accessor type: SceneJointType = 'revolute';

  /**
   * Joint-local axis, defaulting to [1, 0, 0], normalized on capture.
   * Zero or non-finite axes report joint-axis and invalidate the transform until corrected.
   * Ignored for fixed joints.
   */
  @property({ type: Array })
  get axis(): Vec3 {
    return [...this.#axis];
  }
  set axis(value: Vec3) {
    const previous = this.#axis;
    this.#axis = value;
    this.#applyInput();
    this.requestUpdate('axis', previous);
  }

  /**
   * Reflected input in radians for rotation or meters for translation; defaults to zero.
   * Applies synchronously with effective value `scale * value + offset`, unless mimic
   * supplies the effective value. Non-finite numeric inputs report joint-value and invalidate
   * the transform until corrected. The application owns the current value.
   */
  @property({ type: Number, reflect: true, noAccessor: true })
  accessor value: number = 0;

  /**
   * Optional lower limit on the effective value. A crossing reports joint-limit once
   * per episode while applying the value and keeping the chain valid; never clamps.
   * Lower greater than upper reports joint-limit and disables checking. Continuous joints
   * ignore limits. A non-finite limit reports joint-value and invalidates the transform.
   */
  @property({ type: Number, noAccessor: true })
  accessor lower: number | null = null;

  /**
   * Optional upper limit on the effective value. Crossings report joint-limit without
   * clamping or invalidating the chain. Reversed limits disable checking; continuous
   * joints ignore limits. A non-finite limit reports joint-value and invalidates the transform.
   */
  @property({ type: Number, noAccessor: true })
  accessor upper: number | null = null;

  /** Calibration offset in joint units, default zero: effective = scale * value + offset. Non-finite input reports joint-value. */
  @property({ type: Number, noAccessor: true })
  accessor offset: number = 0;

  /** Calibration multiplier, default one, to reconcile recorded and model zeros or directions. Non-finite input reports joint-value. */
  @property({ type: Number, noAccessor: true })
  accessor scale: number = 1;

  /**
   * Joint name resolved in the nearest model scope, then outward. Target must be one
   * non-mimic joint in this scene; otherwise joint-mimic invalidates this transform.
   * Effective value is `mimicMultiplier * target.effectiveValue + mimicOffset`; own value,
   * scale, and offset do not drive motion. Dependents update synchronously. One level only.
   */
  @property({ type: String, noAccessor: true })
  accessor mimic: string | null = null;

  /** Multiplies the target joint's effective value. */
  @property({ type: Number, attribute: 'mimic-multiplier', noAccessor: true })
  accessor mimicMultiplier: number = 1;

  /** Offset added after multiplying the target joint's effective value. */
  @property({ type: Number, attribute: 'mimic-offset', noAccessor: true })
  accessor mimicOffset: number = 0;

  override connectedCallback(): void {
    super.connectedCallback();
    this.applyDeclarativeTransform();
  }

  override disconnectedCallback(): void {
    disconnectJoint(this);
    super.disconnectedCallback();
  }

  protected captureDeclarativePose(): ScenePose | false {
    const revision = this.#inputRevision;
    const origin = captureFramePose(this.position, this.orientation);
    if (!origin) throw new TypeError('Invalid joint origin.');
    const effective = this.#captureValue();
    const axis: Vec3 | null = this.type === 'fixed' ? [1, 0, 0] : captureJointAxis(this.#axis);
    this.#diagnostic('joint-axis', axis === null);
    if (revision !== this.#inputRevision) return false;
    publishJointValue(this, effective);
    if (effective === null || !axis) return false;
    this.#checkLimits(effective);
    return composeJointMotion(origin, { type: this.type, axis, value: effective });
  }

  protected applyDeclarativeTransform(): void {
    const revision = this.#inputRevision;
    try {
      const pose = this.captureDeclarativePose();
      if (revision !== this.#inputRevision) return;
      if (pose === false) invalidateFrameTransform(this);
      else setFrameTransform(this, pose);
      this.#diagnostic('frame-transform', false);
    } catch {
      this.#diagnostic('frame-transform', true);
    }
  }

  #applyInput(): void {
    this.#inputRevision += 1;
    this.applyDeclarativeTransform();
  }

  #captureValue(): number | null {
    const validType = this.#diagnostic('joint-type', !JOINT_TYPES.includes(this.type));
    const numeric = [
      this.value,
      this.offset,
      this.scale,
      this.mimicMultiplier,
      this.mimicOffset,
      this.lower ?? 0,
      this.upper ?? 0
    ];
    const validNumbers = this.#diagnostic('joint-value', !numeric.every(Number.isFinite));
    const effective = this.#captureMimicValue();
    const finite = effective !== null && Number.isFinite(effective);
    if (validNumbers && effective !== null && !finite)
      this.#diagnostic('joint-value', true, 'The effective joint value must be finite.');
    return validType && validNumbers && finite ? effective : null;
  }

  #captureMimicValue(): number | null {
    const target = getJointMimicValue(this);
    const mimics = Boolean(this.mimic?.trim());
    const valid = this.#diagnostic('joint-mimic', mimics && target === null);
    if (!valid) return null;
    return mimics ? this.mimicMultiplier * (target ?? 0) + this.mimicOffset : this.scale * this.value + this.offset;
  }

  #checkLimits(value: number): void {
    const episode =
      this.type === 'continuous'
        ? ''
        : this.lower !== null && this.upper !== null && this.lower > this.upper
          ? 'reversed'
          : this.lower !== null && value < this.lower
            ? 'lower'
            : this.upper !== null && value > this.upper
              ? 'upper'
              : '';
    if (episode !== this.#limitEpisode) this.#diagnostic('joint-limit', false);
    this.#limitEpisode = episode;
    this.#diagnostic('joint-limit', episode !== '');
  }

  #diagnostic(code: keyof typeof jointDiagnostics, active: boolean, message = jointDiagnostics[code]): boolean {
    if (active && code !== 'joint-limit') invalidateFrameTransform(this);
    const report = code === 'joint-limit' ? reportWarning : reportError;
    report(this, code, active && message);
    return !active;
  }
}
