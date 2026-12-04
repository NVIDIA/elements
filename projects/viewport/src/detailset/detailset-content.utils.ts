// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export type DetailSlot = '' | 'reduced' | 'overview';

export function getAvailableSlots(elements: Iterable<Element>): Set<DetailSlot> {
  return new Set(
    Array.from(elements)
      .filter(providesSlotContent)
      .map(element => element.slot)
      .filter(isDetailSlot)
  );
}

export function providesSlotContent(element: Element): boolean {
  return element.namespaceURI !== 'http://www.w3.org/1999/xhtml' || element.localName !== 'template';
}

function isDetailSlot(slot: string): slot is DetailSlot {
  return slot === '' || slot === 'reduced' || slot === 'overview';
}
