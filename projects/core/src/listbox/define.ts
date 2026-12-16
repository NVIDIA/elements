// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/forms/define.js';
import { Listbox } from '@nvidia-elements/core/listbox';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Listbox);

declare global {
  interface HTMLElementTagNameMap {
    'nve-listbox': Listbox;
  }
}
