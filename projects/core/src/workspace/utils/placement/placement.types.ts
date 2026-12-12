// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { WorkspaceDropIntent } from '../interaction/drag-preview.utils.js';

export type WorkspacePlacementIntent = Exclude<WorkspaceDropIntent, { kind: 'invalid' }>;
