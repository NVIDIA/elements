// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { ProgressBar } from '@nvidia-elements/core/progress-bar';
import { define } from '@nvidia-elements/foundations/internal/define';

define(ProgressBar);

declare global {
  interface HTMLElementTagNameMap {
    'nve-progress-bar': ProgressBar;
  }
}
