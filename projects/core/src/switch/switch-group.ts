// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { CSSResult } from 'lit';

import { ControlGroup } from '@nvidia-elements/core/forms';
import { audit } from '@nvidia-elements/core/internal';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import styles from './switch-group.css?inline';

/**
 * @element nve-switch-group
 * @description Arranges related switches as one visual group. Use it for settings that belong together and let users toggle each switch independently.
 * @since 0.3.0
 * @entrypoint \@nvidia-elements/core/switch
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/switch/
 */
@audit()
export class SwitchGroup extends ControlGroup {
  static styles: CSSResult[] = useStyles([...ControlGroup.styles, styles]);

  static readonly metadata = {
    tag: 'nve-switch-group',
    version: '0.0.0',
    children: ['label', 'nve-control-message', 'nve-switch']
  };
}
