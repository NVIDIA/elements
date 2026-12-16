// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Joystick } from '@nvidia-elements/core/joystick';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Joystick);

declare global {
  interface HTMLElementTagNameMap {
    'nve-joystick': Joystick;
  }
}
