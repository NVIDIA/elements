// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Returns bytes for a source range. Typed array offsets and sizes count elements. */
export declare function resolveWriteSize(
  data: ArrayBufferLike | ArrayBufferView,
  dataOffset?: number,
  size?: number
): number;

/** Estimates display cadence in Hz from the median of 121 animation frame intervals. */
export declare function readRefreshRate(): Promise<number>;
