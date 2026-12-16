// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Avatar, AvatarGroup } from '@nvidia-elements/core/avatar';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Avatar);
define(AvatarGroup);

declare global {
  interface HTMLElementTagNameMap {
    'nve-avatar': Avatar;
    'nve-avatar-group': AvatarGroup;
  }
}
