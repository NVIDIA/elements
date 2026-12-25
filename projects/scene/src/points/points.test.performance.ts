// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { test } from 'vitest';

import { measureStream } from '../../test/playback/stream.js';

for (const scenario of ['fixed', 'variable', 'alternating'] as const) {
  for (const prepared of [false, true]) {
    test(
      'plays two million points with ' + scenario + ' counts and ' + (prepared ? 'prepared' : 'live') + ' updates',
      async () => {
        await measureStream(2_000_000, scenario, prepared);
      }
    );
  }
}
