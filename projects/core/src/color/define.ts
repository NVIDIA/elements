// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/icon/icons/dropper.js';
import '@nvidia-elements/core/forms/define.js';
import '@nvidia-elements/core/icon-button/define.js';
import { Color } from '@nvidia-elements/core/color';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Color);

declare global {
  interface HTMLElementTagNameMap {
    'nve-color': Color;
  }
}
