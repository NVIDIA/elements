// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/icon/icons/drag.js';
import '@nvidia-elements/core/icon/define.js';
import { DragHandle } from '@nvidia-elements/core/drag-handle';
import { define } from '@nvidia-elements/foundations/internal/define';

define(DragHandle);

declare global {
  interface HTMLElementTagNameMap {
    'nve-drag-handle': DragHandle;
  }
}
