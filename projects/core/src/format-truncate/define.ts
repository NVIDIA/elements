// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { FormatTruncate } from '@nvidia-elements/core/format-truncate';
import { define } from '@nvidia-elements/foundations/internal/define';

define(FormatTruncate);

declare global {
  interface HTMLElementTagNameMap {
    'nve-format-truncate': FormatTruncate;
  }
}
