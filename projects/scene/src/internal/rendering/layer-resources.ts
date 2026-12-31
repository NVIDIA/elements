// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Retires resources before removing their layer entries. */
export function pruneLayerResources<Resource>(
  resources: Map<HTMLElement, Resource>,
  retire: (resource: Resource) => void,
  liveLayers?: ReadonlySet<HTMLElement>
): void {
  for (const [layer, resource] of resources) {
    if (liveLayers?.has(layer)) continue;
    retire(resource);
    resources.delete(layer);
  }
}
