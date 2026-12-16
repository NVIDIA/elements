// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { FormatDatetime } from '@nvidia-elements/core/format-datetime';
import { define } from '@nvidia-elements/foundations/internal/define';

define(FormatDatetime);

declare global {
  interface HTMLElementTagNameMap {
    'nve-format-datetime': FormatDatetime;
  }
}
