// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { buildSides } from '@internals/testing/performance';
import { sizes, type PlaybackRow } from './score.ts';

type Submission = [number, number];
export type SampleRow = Omit<PlaybackRow, 'cloud' | 'boxes'> & { cloud: Submission[]; boxes: Submission[] };

export function createRows(mode = 'verify'): SampleRow[] {
  const quick = mode === 'quick';
  const durationMs = quick ? 8_000 : 30_000;
  const pointsBySize = mode === 'calibrate' ? [1_000_000] : sizes;
  const submissions = (hz: number): Submission[] =>
    Array.from({ length: (durationMs * hz) / 1000 }, (_, index) => [index + 1, ((index + 1) * 1000) / hz + 4]);
  return Array.from({ length: quick ? 1 : 3 }, (_, index) => index + 1).flatMap(round =>
    pointsBySize.flatMap(points =>
      buildSides.map(side => ({
        side,
        round,
        points,
        durationMs,
        refreshHz: 60,
        cloud: submissions(10),
        boxes: submissions(30),
        ...(points === 1_000_000 && {
          camera: Array<number>(quick ? 5 : 300).fill(10),
          pick: Array<number>(quick ? 5 : 300).fill(10),
          seek: Array<number>(quick ? 4 : 200).fill(10),
          scrub: Array<number>(quick ? 2 : 200).fill(10)
        })
      }))
    )
  );
}
