// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { LayoutDescriptor } from '@nvidia-elements/scene';
import type { Scene } from '@nvidia-elements/scene/scene';

export const width = 1280;
export const height = 720;

export interface SamplingWindow {
  rate: number;
  scheduled: number;
  refreshHz: number;
}

export function createScene(label: string): Scene {
  const scene = document.createElement('nve-scene');
  scene.style.display = 'block';
  scene.style.width = `${width}px`;
  scene.style.height = `${height}px`;
  scene.style.background = 'rgb(8 12 18)';
  scene.setAttribute('aria-label', label);
  scene.addEventListener('nve-scene-error', ({ detail }) => console.error(`[${detail.code}] ${detail.message}`));
  return scene;
}

export function readCanvas(scene: Scene): HTMLCanvasElement {
  const canvas = scene.shadowRoot?.querySelector('canvas');
  if (!canvas || canvas.width !== width || canvas.height !== height || devicePixelRatio !== 1) {
    throw new Error(`Scene requires a ${width} × ${height} canvas at DPR 1.`);
  }
  return canvas;
}

export function getFieldOffset(layout: LayoutDescriptor, name: string): number {
  const field = layout.fields[name];
  if (!field) throw new Error(`Missing ${name} field in Scene layout ${layout.name}.`);
  return field.offset;
}

export function validateSamplingWindow({ rate, scheduled, refreshHz }: SamplingWindow): void {
  if (!Number.isInteger(scheduled) || scheduled < 1) throw new RangeError('Expected at least one scheduled update.');
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(refreshHz) || refreshHz <= 0) {
    throw new RangeError('Expected positive sample and refresh rates.');
  }
}

export function probeBatchPublication(layer: {
  publish(options: { ranges: { start: number; count: number }[] }): void;
}): boolean {
  try {
    layer.publish({ ranges: [{ start: -1, count: 1 }] });
  } catch (error) {
    if (error instanceof RangeError) return true;
    throw error;
  }
  return false;
}
