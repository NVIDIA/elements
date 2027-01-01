// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Problem } from '../types/index.js';

export function equalsProblem(a: Problem, b: Problem): boolean {
  return (
    a.owner === b.owner &&
    a.resource === b.resource &&
    a.severity === b.severity &&
    a.message === b.message &&
    a.source === b.source &&
    a.code === b.code &&
    a.startLineNumber === b.startLineNumber &&
    a.startColumn === b.startColumn &&
    a.endLineNumber === b.endLineNumber &&
    a.endColumn === b.endColumn
  );
}

export function equalsProblems(a: Problem[], b: Problem[]): boolean {
  return (
    a.length === b.length &&
    a.every((problem, index) => {
      const other = b[index];
      return other !== undefined && equalsProblem(problem, other);
    })
  );
}
