// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Button } from '@nvidia-elements/core/button';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Button);

declare global {
  interface HTMLElementTagNameMap {
    'nve-button': Button;
  }
}
