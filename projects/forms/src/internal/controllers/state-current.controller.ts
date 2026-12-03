// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { attachInternals, toggleState } from '../utils.js';
import type { ReactiveController, ReactiveElement } from './types.js';

type Current = ReactiveElement & {
  current?: string | null;
  readOnly?: boolean;
  _internals?: ElementInternals;
};

export class StateCurrentController<T extends Current> implements ReactiveController {
  constructor(private host: T) {
    this.host.addController(this);
  }

  hostConnected() {
    attachInternals(this.host);
  }

  hostUpdated() {
    const { current, readOnly } = this.host;
    const internals = this.host._internals!;
    const isAnchor = internals.states.has('anchor');
    const isReadOnly = isAnchor ? this.host.hasAttribute('readonly') : readOnly;

    internals.ariaCurrent = isAnchor || isReadOnly ? null : (current ?? null);
    toggleState(internals, 'current', !isReadOnly && Boolean(current));
  }
}
