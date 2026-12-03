// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { attachInternals, toggleState } from '../utils.js';
import type { ReactiveController, ReactiveElement } from './types.js';

type Selected = ReactiveElement & {
  readOnly?: boolean;
  selected?: boolean | null;
  _internals?: ElementInternals;
};

export class StateSelectedController<T extends Selected> implements ReactiveController {
  constructor(private host: T) {
    this.host.addController(this);
  }

  hostConnected() {
    attachInternals(this.host);
  }

  hostUpdated() {
    const { selected, readOnly } = this.host;
    const internals = this.host._internals!;
    const isAnchor = internals.states.has('anchor');
    const isReadOnly = isAnchor ? this.host.hasAttribute('readonly') : readOnly;

    internals.ariaSelected = isAnchor || isReadOnly ? null : (selected?.toString() ?? null);
    toggleState(internals, 'selected', !isReadOnly && Boolean(selected));
  }
}
