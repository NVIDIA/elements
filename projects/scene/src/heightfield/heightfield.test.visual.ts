// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';

import { visualRunner } from '@internals/vite';
import { HEIGHTFIELD_COMPUTE_SHADER } from '../internal/layers/heightfield/gpu.js';

describe('scene heightfield visual runtime', () => {
  test('renders a smooth, colored terrain, updates it without rebuilding topology, and picks its surface', async () => {
    const result = await visualRunner.inspect('scene-heightfield-h2', template(), page =>
      page.evaluate(
        async shaders => {
          await validateShader(shaders.heightfield);
          const { canvas, scene, terrain } = getFixtureElements();

          const waitForFrames = async () => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          };
          const readImage = async () => {
            const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
            if (!blob) throw new Error('Expected a terrain canvas image.');
            const bitmap = await createImageBitmap(blob);
            const probe = document.createElement('canvas');
            probe.width = bitmap.width;
            probe.height = bitmap.height;
            const context = probe.getContext('2d');
            context?.drawImage(bitmap, 0, 0);
            bitmap.close();
            if (!context) throw new Error('Expected a 2D terrain probe context.');
            return {
              data: context.getImageData(0, 0, probe.width, probe.height).data,
              height: probe.height,
              width: probe.width
            };
          };
          const analyze = (image: { data: Uint8ClampedArray; height: number; width: number }) => {
            const { active, blue, green, red } = collectActivePixels(image);
            if (active.length === 0) throw new Error('Expected visible heightfield pixels.');
            const bounds = active.reduce(
              (current, pixel) => ({
                maxX: Math.max(current.maxX, pixel.x),
                maxY: Math.max(current.maxY, pixel.y),
                minX: Math.min(current.minX, pixel.x),
                minY: Math.min(current.minY, pixel.y)
              }),
              { maxX: -Infinity, maxY: -Infinity, minX: Infinity, minY: Infinity }
            );
            const { axialDeltas, diagonalDeltas, luminance } = collectPixelDeltas(active);
            diagonalDeltas.sort((left, right) => left - right);
            axialDeltas.sort((left, right) => left - right);
            const percentile = (values: readonly number[], percent: number) =>
              values[Math.floor(values.length * percent)] ?? 0;
            const centerX = (bounds.minX + bounds.maxX) / 2;
            const centerY = (bounds.minY + bounds.maxY) / 2;
            const pickPixel = findInteriorPixels(active, luminance).sort(
              (left, right) =>
                Math.hypot(left.x - centerX, left.y - centerY) - Math.hypot(right.x - centerX, right.y - centerY)
            )[0];
            if (!pickPixel) throw new Error('Expected an interior terrain pixel for picking.');
            return {
              activeCount: active.length,
              axialP95: percentile(axialDeltas, 0.95),
              blue,
              bounds,
              diagonalP95: percentile(diagonalDeltas, 0.95),
              green,
              pickPixel,
              red
            };
          };

          await (scene as unknown as { ready: Promise<void> }).ready;
          await waitForFrames();
          const before = analyze(await readImage());
          const grid = (
            globalThis as typeof globalThis & { terrainGrid: { heights: Float32Array; colors: Uint8Array } }
          ).terrainGrid;
          updateGrid(grid);
          (terrain as unknown as { grid: unknown }).grid = grid;
          await waitForFrames();
          const after = analyze(await readImage());
          const rect = canvas.getBoundingClientRect();
          const clientX = rect.left + ((after.pickPixel.x + 0.5) / canvas.width) * rect.width;
          const clientY = rect.top + ((after.pickPixel.y + 0.5) / canvas.height) * rect.height;
          const hit = await (
            scene as unknown as {
              pick(
                x: number,
                y: number
              ): Promise<{
                element: HTMLElement;
                layer: HTMLElement;
                target: { kind: 'surface' };
                worldPosition: [number, number, number];
              } | null>;
            }
          ).pick(clientX, clientY);
          const world = hit?.worldPosition;
          const bilinear = world
            ? (terrain as unknown as { heightAt(x: number, y: number): number | undefined }).heightAt(
                world[0],
                world[1]
              )
            : undefined;
          const deviationBound = world ? triangulatedBilinearDeviationBound(grid, world[0], world[1]) : null;
          return {
            after,
            before,
            hit: hit
              ? {
                  layerId: hit.layer.id,
                  marker: hit.element === hit.layer ? null : hit.element.id,
                  targetKind: hit.target.kind,
                  worldPosition: hit.worldPosition
                }
              : null,
            heightDifference: world && bilinear !== undefined ? Math.abs(world[2] - bilinear) : null,
            heightDeviationBound: deviationBound
          };

          function triangulatedBilinearDeviationBound(
            source: { colors: Uint8Array; heights: Float32Array },
            x: number,
            y: number
          ): number {
            const columns = 7;
            const rows = 7;
            const spacing = 1;
            const origin = -3;
            const column = Math.min(columns - 2, Math.max(0, Math.floor((x - origin) / spacing)));
            const row = Math.min(rows - 2, Math.max(0, Math.floor((y - origin) / spacing)));
            const h00 = source.heights[row * columns + column] ?? 0;
            const h10 = source.heights[row * columns + column + 1] ?? 0;
            const h01 = source.heights[(row + 1) * columns + column] ?? 0;
            const h11 = source.heights[(row + 1) * columns + column + 1] ?? 0;
            // The fixed diagonal's linear-vs-bilinear maximum is |twist| / 4.
            return Math.abs(h00 - h10 - h01 + h11) / 4 + 0.015;
          }

          async function validateShader(code: string): Promise<void> {
            const gpu = navigator.gpu;
            if (!('gpu' in navigator)) throw new Error('Expected WebGPU support.');
            const adapter = await gpu.requestAdapter();
            if (!adapter) throw new Error('Expected a WebGPU adapter.');
            const device = await adapter.requestDevice();
            const information = await device.createShaderModule({ code }).getCompilationInfo();
            device.destroy();
            const errors = [...information.messages].filter(message => message.type === 'error');
            if (errors.length > 0) throw new Error(errors.map(message => message.message).join('\n'));
          }

          function getFixtureElements(): {
            readonly canvas: HTMLCanvasElement;
            readonly scene: HTMLElement;
            readonly terrain: HTMLElement;
          } {
            const fixtureScene = document.querySelector('nve-scene');
            const fixtureTerrain = document.querySelector('#terrain');
            const fixtureCanvas = fixtureScene?.shadowRoot?.querySelector('canvas');
            if (
              !(fixtureScene instanceof HTMLElement) ||
              !(fixtureTerrain instanceof HTMLElement) ||
              !(fixtureCanvas instanceof HTMLCanvasElement)
            ) {
              throw new Error('Expected the heightfield scene, terrain, and canvas.');
            }
            return { canvas: fixtureCanvas, scene: fixtureScene, terrain: fixtureTerrain };
          }

          function collectActivePixels(image: { data: Uint8ClampedArray; height: number; width: number }) {
            const active: Array<{ x: number; y: number; luminance: number }> = [];
            const counts = { blue: 0, green: 0, red: 0 };
            for (let y = 0; y < image.height; y += 1) {
              for (let x = 0; x < image.width; x += 1) {
                const offset = (y * image.width + x) * 4;
                const [red, green, blue] = [
                  image.data[offset] ?? 0,
                  image.data[offset + 1] ?? 0,
                  image.data[offset + 2] ?? 0
                ];
                if (red + green + blue < 40) continue;
                active.push({ x, y, luminance: 0.2126 * red + 0.7152 * green + 0.0722 * blue });
                const color = classifyColor(red, green, blue);
                if (color) counts[color] += 1;
              }
            }
            return { active, ...counts };
          }

          function classifyColor(red: number, green: number, blue: number): 'blue' | 'green' | 'red' | undefined {
            if (red > green + 18 && red > blue + 18) return 'red';
            if (green > red + 12 && green > blue + 12) return 'green';
            return blue > red + 12 && blue > green + 12 ? 'blue' : undefined;
          }

          function collectPixelDeltas(active: Array<{ x: number; y: number; luminance: number }>) {
            const luminance = new Map(active.map(pixel => [`${pixel.x},${pixel.y}`, pixel.luminance]));
            const diagonalDeltas: number[] = [];
            const axialDeltas: number[] = [];
            for (const pixel of active) {
              for (const [dx, dy, target] of [
                [1, 0, axialDeltas],
                [0, 1, axialDeltas],
                [1, 1, diagonalDeltas],
                [1, -1, diagonalDeltas]
              ] as const) {
                const neighbor = luminance.get(`${pixel.x + dx},${pixel.y + dy}`);
                if (neighbor !== undefined) target.push(Math.abs(pixel.luminance - neighbor));
              }
            }
            return { axialDeltas, diagonalDeltas, luminance };
          }

          function findInteriorPixels(
            active: Array<{ x: number; y: number; luminance: number }>,
            luminance: ReadonlyMap<string, number>
          ) {
            return active.filter(pixel =>
              [
                `${pixel.x - 1},${pixel.y}`,
                `${pixel.x + 1},${pixel.y}`,
                `${pixel.x},${pixel.y - 1}`,
                `${pixel.x},${pixel.y + 1}`
              ].every(neighbor => luminance.has(neighbor))
            );
          }

          function updateGrid(targetGrid: { heights: Float32Array; colors: Uint8Array }): void {
            for (let index = 0; index < targetGrid.heights.length; index += 1) {
              targetGrid.heights[index] = (targetGrid.heights[index] ?? 0) * -0.65 + 0.5;
              const offset = index * 4;
              targetGrid.colors[offset] = 20;
              targetGrid.colors[offset + 1] = 80 + ((index * 23) % 150);
              targetGrid.colors[offset + 2] = 255 - ((index * 11) % 140);
            }
          }
        },
        { heightfield: HEIGHTFIELD_COMPUTE_SHADER }
      )
    );

    expect(result.before.activeCount).toBeGreaterThan(1_000);
    expect(result.before.bounds.maxX - result.before.bounds.minX).toBeGreaterThan(90);
    expect(result.before.bounds.maxY - result.before.bounds.minY).toBeGreaterThan(55);
    expect(result.before.red).toBeGreaterThan(75);
    expect(result.before.green).toBeGreaterThan(75);
    expect(result.before.blue).toBeGreaterThan(75);
    // Independent image-neighborhood check: a smooth-normal surface has no
    // diagonal-specific luminance jump beyond ordinary local variation.
    expect(result.before.diagonalP95).toBeLessThan(result.before.axialP95 * 1.8 + 8);
    expect(result.after.blue).toBeGreaterThan(result.after.red * 1.5);
    expect(result.after.activeCount).toBeGreaterThan(1_000);
    expect(result.hit).toMatchObject({ layerId: 'terrain', marker: null, targetKind: 'surface' });
    expect(result.heightDifference).not.toBeNull();
    expect(result.heightDeviationBound).not.toBeNull();
    expect(result.heightDifference ?? Infinity).toBeLessThanOrEqual(result.heightDeviationBound ?? -Infinity);
  });
});

function template(): string {
  return /* html */ `
    <nve-scene aria-label="Heightfield visual test" style="width: 512px; height: 512px; background: rgb(0 0 0)">
      <nve-scene-camera behavior="orbit" target="[0,0,0]" heading="0" distance="10" polar-angle="0.8" azimuth="0.65" projection="perspective" vertical-field-of-view="${Math.PI / 4}"></nve-scene-camera>
      <nve-scene-heightfield id="terrain" color="#ffffff"></nve-scene-heightfield>
    </nve-scene>
    <script type="module">
      import { define } from '@nvidia-elements/foundations/internal/define';
      import { Scene } from '../../src/scene/scene.ts';
      import { SceneCamera } from '../../src/camera/camera.ts';
      import { SceneHeightfield } from '../../src/heightfield/heightfield.ts';
      define(Scene);
      define(SceneCamera);
      define(SceneHeightfield);
      const rows = 7;
      const columns = 7;
      const heights = new Float32Array(rows * columns);
      const colors = new Uint8Array(rows * columns * 4);
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const index = row * columns + column;
          heights[index] = Math.sin(column * 0.9) * Math.cos(row * 0.72) * 0.8 + column * 0.06 - row * 0.035;
          const offset = index * 4;
          colors[offset] = Math.round((column / (columns - 1)) * 255);
          colors[offset + 1] = Math.round((row / (rows - 1)) * 255);
          colors[offset + 2] = Math.round((1 - column / (columns - 1)) * 255);
          colors[offset + 3] = 255;
        }
      }
      globalThis.terrainGrid = { origin: [-3, -3], spacing: 1, columns, rows, heights, colors };
      document.querySelector('#terrain').grid = globalThis.terrainGrid;
    </script>
  `;
}
