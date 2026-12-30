// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Registration } from '../../structures/registration.js';
import type { CameraElement } from './configuration.js';

/** Tracks author intent independently from the element's public property values. */
export class CameraInputTracking<Property extends string> {
  readonly #explicit = new Set<Property>();
  #recordExplicitWrites = true;
  #revision = 0;

  applyAttribute(property: Property, present: boolean, apply: () => void): void {
    this.applyRuntimeWrite(apply);
    if (present) this.#explicit.add(property);
    else this.#explicit.delete(property);
    this.#revision++;
  }

  applyRuntimeWrite(apply: () => void): void {
    const previous = this.#recordExplicitWrites;
    this.#recordExplicitWrites = false;
    try {
      apply();
    } finally {
      this.#recordExplicitWrites = previous;
    }
  }

  isExplicit(property: Property): boolean {
    return this.#explicit.has(property);
  }

  get revision(): number {
    return this.#revision;
  }

  recordAssignment(property: Property): boolean {
    this.#revision++;
    if (!this.#recordExplicitWrites || this.#explicit.has(property)) return false;
    this.#explicit.add(property);
    return true;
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
