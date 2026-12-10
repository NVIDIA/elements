// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { DraggableDropDetail } from '@nvidia-elements/foundations/draggable-list';

export function runGridDropUpdate(
  { sourceContainer, targetContainer }: DraggableDropDetail,
  type: 'nve-grid-row-reorder' | 'nve-grid-column-reorder',
  update: () => void
) {
  // The DOM types currently expose only the document-scoped API.
  const grid: HTMLElement & {
    startViewTransition?: (options: StartViewTransitionOptions) => ViewTransition;
  } = sourceContainer;
  if (
    grid !== targetContainer ||
    typeof grid.startViewTransition !== 'function' ||
    grid.querySelector(':scope > nve-virtual-list') ||
    !grid.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: no-preference)').matches
  ) {
    update();
    return;
  }

  let transition: ViewTransition;
  try {
    transition = grid.startViewTransition({ update, types: [type] });
  } catch {
    update();
    return;
  }
  // A skipped animation rejects ready and still runs the update callback.
  void transition.ready.catch(() => undefined);
}
