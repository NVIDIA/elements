// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { define } from '@nvidia-elements/foundations/internal/define';
import { CodeController } from './code-controller.js';

define(CodeController);
declare global {
  interface HTMLElementTagNameMap {
    'nve-code-controller': CodeController;
  }
}
