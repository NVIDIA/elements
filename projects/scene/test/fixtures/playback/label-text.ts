// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export interface TextEdit {
  index: number;
  textIndex: number;
  publishMs: number;
  submittedMs: number | null;
}

type TextFrame = [timestamp: number, textIndex: number];

function distance(left: Uint8Array, right: Uint8Array): number {
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference += (left[index] ?? 0) ^ (right[index] ?? 0);
  return difference;
}

export function classifyText(masks: Uint8Array[]): (mask: Uint8Array) => number {
  const [first] = masks;
  if (!first) throw new Error('A label workload needs reference text images.');
  const blank = new Uint8Array(first.length);
  const separation = Math.min(
    ...masks.flatMap((mask, index) => [blank, ...masks.slice(0, index)].map(previous => distance(mask, previous)))
  );
  if (separation < 8) throw new Error('The reference text images must be visible and distinct.');
  // A small allowance covers rasterization differences from the full layout's width rounding.
  return mask => masks.findIndex(reference => distance(reference, mask) <= separation / 4);
}

export function associateTextFrames(
  edits: TextEdit[],
  frames: TextFrame[],
  { origin, initialText }: { origin: number; initialText: number }
): void {
  let active = 0;
  let visible = initialText;
  for (const [timestamp, textIndex] of frames) {
    const elapsed = timestamp - origin;
    while ((edits[active + 1]?.publishMs ?? Infinity) <= elapsed) active += 1;
    const edit = edits[active];
    if (edit && elapsed >= edit.publishMs && visible !== textIndex && textIndex === edit.textIndex) {
      edit.submittedMs ??= elapsed;
    }
    visible = textIndex;
  }
}
