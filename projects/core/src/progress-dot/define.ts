// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { ProgressDot } from '@nvidia-elements/core/progress-dot';
import { define } from '@nvidia-elements/foundations/internal/define';

define(ProgressDot);

declare global {
  interface HTMLElementTagNameMap {
    'nve-progress-dot': ProgressDot;
  }
}
