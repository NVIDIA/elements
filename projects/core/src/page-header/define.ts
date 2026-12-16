// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { PageHeader } from '@nvidia-elements/core/page-header';
import { define } from '@nvidia-elements/foundations/internal/define';

define(PageHeader);

declare global {
  interface HTMLElementTagNameMap {
    'nve-page-header': PageHeader;
  }
}
