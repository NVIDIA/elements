// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/icon/icons/search.js';
import '@nvidia-elements/core/forms/define.js';
import '@nvidia-elements/core/icon-button/define.js';
import { Search } from '@nvidia-elements/core/search';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Search);

declare global {
  interface HTMLElementTagNameMap {
    'nve-search': Search;
  }
}
