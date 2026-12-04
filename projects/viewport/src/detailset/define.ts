// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { define } from '@nvidia-elements/foundations/internal/define';
import { ViewportDetail, ViewportDetailSet } from '@nvidia-elements/viewport/detailset';

import '@nvidia-elements/viewport/viewport/define.js';

define(ViewportDetailSet);
define(ViewportDetail);

declare global {
  interface HTMLElementTagNameMap {
    'nve-viewport-detailset': ViewportDetailSet;
    'nve-viewport-detail': ViewportDetail;
  }
}
