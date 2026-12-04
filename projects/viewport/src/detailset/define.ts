// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { define } from '@nvidia-elements/foundations/internal/define';
import { ViewportDetailset, ViewportDetail } from '@nvidia-elements/viewport/detailset';
import '../viewport/define.js';

define(ViewportDetailset);
define(ViewportDetail);

declare global {
  interface HTMLElementTagNameMap {
    'nve-viewport-detailset': ViewportDetailset;
    'nve-viewport-detail': ViewportDetail;
  }
}
