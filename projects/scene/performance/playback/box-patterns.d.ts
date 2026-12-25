// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export declare const boxCount: number;
export declare function seededRandom(seed: number): () => number;
export declare function selectChangedBoxes(
  distribution: 'contiguous' | 'evenly spaced' | 'random',
  changes: number
): number[];
