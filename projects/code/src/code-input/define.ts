// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { define } from '@nvidia-elements/foundations/internal/define';
import { CodeInput } from './code-input.js';
define(CodeInput);
declare global {
  interface HTMLElementTagNameMap {
    'nve-code-input': CodeInput;
  }
}
