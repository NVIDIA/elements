// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export type CloudScenario = 'fixed' | 'variable' | 'alternating';

export function cloudSizes(capacity: number, scenario: CloudScenario): number[] {
  switch (scenario) {
    case 'fixed':
      return [capacity, capacity];
    case 'alternating':
      return [capacity, capacity - 1];
    case 'variable':
      return [capacity, (capacity * 80) / 100, (capacity * 95) / 100, (capacity * 90) / 100];
    default:
      throw new Error(`Unknown cloud size scenario ${scenario}.`);
  }
}
