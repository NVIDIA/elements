// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { DropdownGroup } from '@nvidia-elements/core/dropdown-group';
import { define } from '@nvidia-elements/foundations/internal/define';

define(DropdownGroup);
declare global {
  interface HTMLElementTagNameMap {
    'nve-dropdown-group': DropdownGroup;
  }
}
