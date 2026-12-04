// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Semantic presentation requested by a detailset. */
export type DetailsetDetailLevel = 'overview' | 'reduced' | 'full';

/** Private same-family protocol. Symbols keep these operations off the component API. */
export const prepareDetail = Symbol('prepare-detail');
export const refreshDetailset = Symbol('refresh-detailset');

export interface DetailState {
  readonly detailLevel: DetailsetDetailLevel;
  readonly eligible: boolean;
}

export interface DetailReceiver extends Element {
  [prepareDetail](state: DetailState): (() => void) | undefined;
}

export function isDetailReceiver(element: Element): element is DetailReceiver {
  return prepareDetail in element && typeof element[prepareDetail] === 'function';
}

export function requestDetailsetUpdate(parent: Element | null): void {
  if (parent && refreshDetailset in parent && typeof parent[refreshDetailset] === 'function')
    parent[refreshDetailset]();
}
