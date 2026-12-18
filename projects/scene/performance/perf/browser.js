// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export const submissionEvent = 'nve-scene-frame-submitted';

export async function readRefreshRate() {
  const intervals = [];
  let previous = await new Promise(requestAnimationFrame);
  // Sample about a second at 120 Hz so startup jitter cannot dominate the median.
  for (let index = 0; index < 121; index += 1) {
    const next = await new Promise(requestAnimationFrame);
    intervals.push(next - previous);
    previous = next;
  }
  intervals.sort((a, b) => a - b);
  return 1000 / intervals[Math.floor(intervals.length / 2)];
}

export function waitUntil(timestamp) {
  return new Promise(resolve => setTimeout(resolve, Math.max(1, timestamp - performance.now())));
}

export function motionOffsetMs(index) {
  // Five evenly spaced phases at both 60 and 120 Hz, centered on the scheduled request.
  return ((index % 5) - 2) * (1000 / (60 * 5));
}

export function seekOffsetMs(index, refreshHz) {
  // Five phases let both alternating snapshots visit every offset in ten requests.
  return ((index % 5) * 1000) / (5 * refreshHz);
}

function distance(left, right) {
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference += left[index] ^ right[index];
  return difference;
}

export function classifyText(masks) {
  const blank = new Uint8Array(masks[0].length);
  const separation = Math.min(
    ...masks.flatMap((mask, index) => [blank, ...masks.slice(0, index)].map(previous => distance(mask, previous)))
  );
  if (separation < 8) throw new Error('The reference text images must be visible and distinct.');
  // A small allowance covers rasterization differences from the full layout's width rounding.
  return mask => masks.findIndex(reference => distance(reference, mask) <= separation / 4);
}

export function associateTextFrames(edits, frames, origin, initialText) {
  let active = 0;
  let visible = initialText;
  for (const [timestamp, textIndex] of frames) {
    const elapsed = timestamp - origin;
    while (edits[active + 1]?.publishMs <= elapsed) active += 1;
    const edit = edits[active];
    if (elapsed >= edit.publishMs && visible !== textIndex && textIndex === edit.textIndex) {
      edit.submittedMs ??= elapsed;
    }
    visible = textIndex;
  }
}
