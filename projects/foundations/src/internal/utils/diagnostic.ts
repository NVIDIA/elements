// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getEnv } from '../state/environment.js';

/** Reports development diagnostics without depending on a component library. */
export function diagnostic(value: string, ...args: unknown[]) {
  if (getEnv() !== 'development') return;
  console.warn(`@nve: ${value}`, ...args);
  globalThis.document?.dispatchEvent(new CustomEvent('NVE_ELEMENTS_LOG', { detail: { type: 'warn', value, args } }));
}
