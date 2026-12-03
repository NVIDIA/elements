// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { attachInternals, toggleState } from '../utils.js';
import type { ReactiveController, ReactiveElement } from './types.js';

type Expanded = ReactiveElement & { expanded?: boolean | null; _internals?: ElementInternals };

export class StateExpandedController<T extends Expanded> implements ReactiveController {
  constructor(private host: T) {
    this.host.addController(this);
  }

  hostConnected() {
    attachInternals(this.host);
  }

  hostUpdated() {
    const internals = this.host._internals!;
    const { expanded } = this.host;
    internals.ariaExpanded = internals.role === 'none' || typeof expanded !== 'boolean' ? null : `${expanded}`;

    toggleState(internals, 'expanded', Boolean(expanded));
  }
}
