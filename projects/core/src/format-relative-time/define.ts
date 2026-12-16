// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { FormatRelativeTime } from '@nvidia-elements/core/format-relative-time';
import { define } from '@nvidia-elements/foundations/internal/define';

define(FormatRelativeTime);

declare global {
  interface HTMLElementTagNameMap {
    'nve-format-relative-time': FormatRelativeTime;
  }
}
