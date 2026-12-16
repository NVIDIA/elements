// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Meter, MeterGroup } from '@nvidia-elements/core/meter';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Meter);
define(MeterGroup);

declare global {
  interface HTMLElementTagNameMap {
    'nve-meter': Meter;
    'nve-meter-group': MeterGroup;
  }
}
