// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Registration } from '../../structures/registration.js';
import type { CameraElement } from './configuration.js';

/** Origin of a reactive camera-property write. */
type CameraAssignmentOrigin = 'attribute' | 'author' | 'runtime';

/** Tracks author intent independently from the element's public property values. */
export class CameraInputTracking<Property extends string> {
  readonly #explicit = new Set<Property>();
  #origin: CameraAssignmentOrigin = 'author';
  #revision = 0;

  applyAttribute(property: Property, present: boolean, apply: () => void): void {
    this.#withOrigin('attribute', apply);
    if (present) this.#explicit.add(property);
    else this.#explicit.delete(property);
    this.#revision++;
  }

  applyRuntimeWrite(apply: () => void): void {
    this.#withOrigin('runtime', apply);
  }

  isExplicit(property: Property): boolean {
    return this.#explicit.has(property);
  }

  get revision(): number {
    return this.#revision;
  }

  recordAssignment(property: Property): boolean {
    this.#revision++;
    if (this.#origin !== 'author' || this.#explicit.has(property)) return false;
    this.#explicit.add(property);
    return true;
  }

  #withOrigin(origin: CameraAssignmentOrigin, apply: () => void): void {
    const previous = this.#origin;
    this.#origin = origin;
    try {
      apply();
    } finally {
      this.#origin = previous;
    }
  }
}

const cameraInputs = new Registration<object, CameraInputTracking<string>>(
  'Camera input tracking has not been registered.'
);

/** Installs private assignment tracking for one camera element. */
export function registerCameraInput(camera: CameraElement): void {
  cameraInputs.set(camera, new CameraInputTracking());
}

/** Checked access to the assignment history shared by a camera and its controller. */
export function cameraInput(camera: object): CameraInputTracking<string> {
  return cameraInputs.require(camera);
}

/** Identifies camera elements registered by this package. */
export function isCameraElement(element: Element): element is CameraElement {
  return cameraInputs.has(element);
}
