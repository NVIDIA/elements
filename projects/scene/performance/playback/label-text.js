// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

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
