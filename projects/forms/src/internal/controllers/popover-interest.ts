// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PopoverTargetAction } from '../types/button.js';

export const popoverInterest = Symbol('popoverInterest');

export interface PopoverInterestTarget extends HTMLElement {
  [popoverInterest]?: {
    link(source: HTMLElement): void;
    unlink(source: HTMLElement): void;
    enter(source: HTMLElement): void;
    leave(source: HTMLElement): void;
    /** Returns true when the target handles a show or toggle action. */
    handleAction(action: PopoverTargetAction, source: Element | null): boolean;
  };
}

export function getPopoverInterest(target: PopoverInterestTarget | null) {
  return target?.[popoverInterest];
}
