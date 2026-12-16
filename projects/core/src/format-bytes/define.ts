// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { FormatBytes } from '@nvidia-elements/core/format-bytes';
import { define } from '@nvidia-elements/foundations/internal/define';

define(FormatBytes);

declare global {
  interface HTMLElementTagNameMap {
    'nve-format-bytes': FormatBytes;
  }
}
