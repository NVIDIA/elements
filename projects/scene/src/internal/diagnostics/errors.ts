// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as codes from './codes.js';
export * from './codes.js';

/** 'body-dual-source' stays reserved. Assigned geometry takes precedence without a warning. */
export type SceneErrorCode = (typeof codes)[keyof typeof codes] | 'body-dual-source';

export interface SceneErrorDetail {
  readonly code: SceneErrorCode;
  readonly element: Element;
  readonly message: string;
  readonly severity: 'error' | 'warning';
}
