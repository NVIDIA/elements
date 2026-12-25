// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test } from 'vitest';

import { profileFor } from '../../test/playback/score.js';
import { measureStream } from '../../test/playback/stream.js';

test.each([false, true])(
  'moves the camera, picks, seeks, and scrubs at one million points (prepared %s)',
  async prepared => {
    const { samples } = await measureStream(1_000_000, 'fixed', prepared);
    const expected = profileFor('quick').samples;
    for (const interaction of ['camera', 'pick', 'seek', 'scrub'] as const) {
      expect(samples[0]?.[interaction]).toHaveLength(expected[interaction]);
    }
  }
);
