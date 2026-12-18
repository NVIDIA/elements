// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

const viewport = document.querySelector('#winter');
const artwork = viewport.querySelector('nve-viewport-detailset');

// Leave room below the artwork for the minimap at full detail.
Object.defineProperty(viewport, 'centeredScale', {
  get: () => viewport.scale,
  set(scale) {
    viewport.reveal({ x: artwork.offsetWidth / 2, y: artwork.offsetHeight * 0.58 }, { scale });
  }
});

const slider = viewport.querySelector('nve-viewport-zoom-range');
const pointer = viewport.querySelector('.cursor');

viewport.addEventListener('viewport-change', async () => {
  await slider.updateComplete;
  pointer.style.setProperty('--progress', slider.style.getPropertyValue('--track-progress'));
});
