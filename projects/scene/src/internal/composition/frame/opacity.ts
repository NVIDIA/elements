// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { bindSceneAccessor } from '../../dom/bind-accessor.js';
import { notifyOwningScene } from '../scene/notifications.js';

const values = new WeakMap<HTMLElement, number>();

export const opacityConverter = {
  fromAttribute(value: string | null): number {
    return value?.trim() ? Number(value) : 1;
  }
};

/** Only Scene layers and frames contribute, even through arbitrary DOM wrappers. */
export function getLocalOpacity(element: HTMLElement): number {
  return values.get(element) ?? 1;
}

export function setLocalOpacity(element: HTMLElement, value: number): void {
  const next = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
  if (next === getLocalOpacity(element)) return;
  if (next === 1) values.delete(element);
  else values.set(element, next);
  notifyOwningScene(element);
}

export const sceneOpacity = bindSceneAccessor<'opacity', number>(getLocalOpacity, setLocalOpacity);
