// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/forms/define.js';
import { File } from '@nvidia-elements/core/file';
import { define } from '@nvidia-elements/foundations/internal/define';

define(File);

declare global {
  interface HTMLElementTagNameMap {
    'nve-file': File;
  }
}
