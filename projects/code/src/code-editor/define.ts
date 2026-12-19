// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { define } from '@nvidia-elements/foundations/internal/define';
import { CodeEditor } from './code-editor.js';
define(CodeEditor);
declare global {
  interface HTMLElementTagNameMap {
    'nve-code-editor': CodeEditor;
  }
}
