// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export function createProbeScene(source) {
  const probeScene = document.createElement('nve-scene');
  probeScene.style.cssText = 'position:fixed;width:96px;height:96px;left:-200px;top:0';
  const probeCamera = document.createElement('nve-scene-camera');
  probeCamera.setAttribute('behavior', 'orbit');
  probeCamera.setAttribute('distance', '10');
  const probePoints = document.createElement('nve-scene-points');
  probePoints.source = source;
  probeScene.append(probeCamera, probePoints);
  return { camera: probeCamera, points: probePoints, scene: probeScene };
}

export async function pickTarget(targetScene, worldPosition) {
  return (await pickAtPosition(targetScene, worldPosition))?.target ?? null;
}

export async function pickAtPosition(targetScene, worldPosition) {
  const projection = targetScene.getClientPoint(worldPosition);
  if (!projection) throw new Error('The workload position could not be projected.');
  return targetScene.pick(projection.clientX, projection.clientY);
}

export function requireObserver() {
  if (!globalThis.__webgpuTestObserver) throw new Error('The external WebGPU observer is not installed.');
  return globalThis.__webgpuTestObserver;
}
