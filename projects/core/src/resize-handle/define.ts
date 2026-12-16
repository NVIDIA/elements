// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { ResizeHandle } from '@nvidia-elements/core/resize-handle';
import { define } from '@nvidia-elements/foundations/internal/define';

define(ResizeHandle);

declare global {
  interface HTMLElementTagNameMap {
    'nve-resize-handle': ResizeHandle;
  }
}
