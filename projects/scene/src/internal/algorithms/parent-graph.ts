// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/**
 * Finds disjoint cycles in a single-parent graph without changing its edges.
 * Null and parents outside the map end a path. Nodes use Map identity.
 * Visits each node once, using O(n) time and space without recursion.
 */
export function findParentCycles<Node extends object | string | number | bigint | boolean | symbol>(
  parents: ReadonlyMap<Node, Node | null>
): Node[][] {
  const positions = new Map<Node, number>();
  const path: Node[] = [];
  const cycles: Node[][] = [];
  for (const node of parents.keys()) {
    if (positions.has(node)) continue;
    // Only a back edge into the current path closes a new cycle.
    const start = path.length;
    let current: Node | null = node;
    while (current !== null && parents.has(current) && !positions.has(current)) {
      positions.set(current, path.length);
      path.push(current);
      current = parents.get(current) ?? null;
    }
    const cycle = current === null ? undefined : positions.get(current);
    if (cycle !== undefined && cycle >= start) cycles.push(path.slice(cycle));
  }
  return cycles;
}
