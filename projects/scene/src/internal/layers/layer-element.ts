// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';

import { sceneOpacity, opacityConverter } from '../composition/frame/opacity.js';
import { sceneFrameReference } from '../composition/frame/state.js';

/** Scene elements with an optional named parent and inherited opacity. */
export abstract class FramedElement extends LitElement {
  /**
   * Multiplies source alpha along the resolved frame chain.
   * By default and for invalid values, the layer adds no attenuation.
   * Finite values clamp to [0, 1]. Zero disables drawing and picking.
   */
  @property({ converter: opacityConverter })
  @sceneOpacity()
  accessor opacity!: number;

  /**
   * Names the owning coordinate frame instead of the nearest DOM ancestor frame.
   * Resolves in the nearest model scope, then outward; qualified paths such as arm/tcp
   * address model members. Omit to use DOM ancestry. Missing, duplicate, cross-scene,
   * or cyclic references report frame-unresolved and suppress this contribution until
   * corrected. Hidden or invalid resolved ancestors also suppress it.
   */
  @property({ type: String })
  @sceneFrameReference()
  accessor frame!: string | null;
}
