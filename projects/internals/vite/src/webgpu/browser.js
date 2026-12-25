// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Return the requested byte count for a GPUQueue.writeBuffer source range. */
export function resolveWriteSize(data, dataOffset = 0, size) {
  const bytesPerElement = ArrayBuffer.isView(data) ? (data.BYTES_PER_ELEMENT ?? 1) : 1;
  if (size !== undefined) return size * bytesPerElement;
  return Math.max(0, data.byteLength - dataOffset * bytesPerElement);
}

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
