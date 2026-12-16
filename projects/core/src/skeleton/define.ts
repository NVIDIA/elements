// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Skeleton } from '@nvidia-elements/core/skeleton';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Skeleton);

declare global {
  interface HTMLElementTagNameMap {
    'nve-skeleton': Skeleton;
  }
}
