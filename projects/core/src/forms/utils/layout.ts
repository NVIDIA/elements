// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ControlLayout } from '@nvidia-elements/core/internal';

import type { ControlGroup } from '../control-group/control-group.js';
import type { Control } from '../control/control.js';

export const breakpoints = {
  vertical: 300,
  verticalInline: 400,
  horizontal: 500,
  horizontalInline: 600
};

export function setupControlLayoutStates(control: Control | ControlGroup, syncLayout: (width: number) => void) {
  const observer = new ResizeObserver(entries => syncLayout(entries[0]!.contentRect.width));
  observer.observe(control);
  return observer;
}

export function getControlLayout(width: number, preferredLayout: ControlLayout) {
  let layout: ControlLayout = preferredLayout;
  if (width < breakpoints.vertical) {
    layout = 'vertical';
  } else if (width < breakpoints.verticalInline) {
    layout = 'vertical-inline';
  } else if (width < breakpoints.horizontal) {
    layout = 'horizontal';
  } else if (width < breakpoints.horizontalInline) {
    layout = 'horizontal-inline';
  }

  const layouts: ControlLayout[] = ['vertical', 'vertical-inline', 'horizontal', 'horizontal-inline'];
  if (layouts.indexOf(preferredLayout) < layouts.indexOf(layout)) {
    layout = preferredLayout;
  }

  return layout;
}
