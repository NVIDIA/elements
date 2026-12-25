// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export interface UpdateMeasurement {
  readonly publicationToSubmitMs: number;
  readonly publicationToCompletionMs: number;
  readonly uploadedBytes: number;
  readonly allocatedBytes: number;
}

export type Backend = 'cpu' | 'gpu';
export type Topology = 'indexed' | 'nonindexed';

export function* preparationSchedule(): Generator<{ run: number; backend: Backend }> {
  for (let run = 0; run < 3; run++) {
    const order: Backend[] = run % 2 === 0 ? ['cpu', 'gpu'] : ['gpu', 'cpu'];
    for (const backend of order) yield { run, backend };
  }
}
