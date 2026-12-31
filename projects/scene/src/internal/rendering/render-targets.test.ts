// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { required } from '@internals/testing';
import { getMock } from '../../../test/mocks.js';
import { createGpu } from '../../../test/rendering.js';
import type {
  SceneGPUBindGroup,
  SceneGPUCommandEncoder,
  SceneGPUDevice,
  SceneGPUDeviceLostInfo,
  SceneGPURenderPass,
  SceneGPURenderPipeline,
  SceneGPUTexture,
  SceneGPUTextureView
} from '../gpu/platform.js';
import { RenderTargets, type ColorFrame, type OitResources } from './render-targets.js';

describe(RenderTargets.name, () => {
  it('keeps multisample color and transparency separate from pick depth across resizes', () => {
    const { device, textures, pass } = createGpu();
    const canvas = document.createElement('canvas');
    const targets = new RenderTargets(4);
    targets.initialize(canvas, device, 'bgra8unorm-srgb');
    const allocations = getMock(device, 'createTexture').mock.calls;
    expect(allocations).toHaveLength(0);
    const color = required(targets.getMultisampleTargets(), 'Expected multisampled color.');
    expect(targets.getMultisampleTargets()).toBe(color);
    expect(allocations).toHaveLength(2);
    const frame = createColorFrame(color.depthView, pass);
    targets.encodeFrame({ ...frame, clearColor: { r: 0, g: 0, b: 0, a: 0 } }, { drawItems: vi.fn() });
    const oit = required(targets.getOitResources(), 'Expected transparency.');
    expect(targets.getOitResources()).toBe(oit);
    targets.encodeTransparency(frame, { drawItems: vi.fn() }, oit);
    const passes = getMock(frame.encoder, 'beginRenderPass').mock.calls.map(([descriptor]) => descriptor);
    expect(passes[0]?.depthStencilAttachment?.view).toBe(color.depthView);
    expect(passes[1]?.depthStencilAttachment).toBeUndefined();
    expect(passes[2]?.depthStencilAttachment?.view).toBe(color.depthView);
    expect(passes[3]?.depthStencilAttachment).toBeUndefined();
    expect(targets.getDepthView()).not.toBe(color.depthView);
    expect(allocations.map(([texture]) => [texture.format, texture.sampleCount ?? 1])).toEqual([
      ['bgra8unorm-srgb', 4],
      ['depth24plus', 4],
      ['rgba16float', 4],
      ['r8unorm', 4],
      ['depth24plus', 1]
    ]);

    canvas.width = 640;
    expect(targets.getMultisampleTargets()).not.toBe(color);
    expect(allocations.at(-1)?.[0].size).toEqual([640, canvas.height]);
    for (const texture of textures.slice(0, 5)) expect(texture.destroy).toHaveBeenCalledOnce();
    targets.disconnect();
    for (const texture of textures) expect(texture.destroy).toHaveBeenCalledOnce();
  });

  it('returns no resources before initialization and ignores unsupported draw passes', () => {
    const targets = new RenderTargets();

    expect(targets.getDepthView()).toBeNull();
    expect(targets.getOitResources()).toBeUndefined();
    const frame = createColorFrame(null);
    expect(() => targets.encodeTransparency(frame, { drawItems: vi.fn() }, createOitResources())).not.toThrow();
  });

  it('creates, reuses, invalidates, and draws with initialized resources', () => {
    const pipeline: SceneGPURenderPipeline = { getBindGroupLayout: () => ({}) };
    const bindGroup: SceneGPUBindGroup = {};
    const textures: SceneGPUTexture[] = [];
    const createTexture = vi.fn(() => {
      const texture: SceneGPUTexture = { createView: () => ({}), destroy: vi.fn() };
      textures.push(texture);
      return texture;
    });
    const device: SceneGPUDevice = {
      createBindGroup: () => bindGroup,
      createCommandEncoder: () => ({ beginRenderPass: () => ({ end: () => undefined }), finish: () => ({}) }),
      createRenderPipeline: () => pipeline,
      createShaderModule: () => ({}),
      createTexture,
      destroy: () => undefined,
      lost: new Promise<SceneGPUDeviceLostInfo>(() => undefined),
      queue: { submit: () => undefined }
    };
    const canvas = document.createElement('canvas');
    canvas.width = 20;
    canvas.height = 10;
    const targets = new RenderTargets();
    targets.initialize(canvas, device, 'bgra8unorm');

    const depthView = targets.getDepthView();
    const oit = targets.getOitResources();
    expect(depthView).not.toBeNull();
    expect(oit).toMatchObject({ bindGroup });
    expect(targets.getDepthView()).not.toBeNull();
    expect(targets.getOitResources()).toEqual(oit);
    expect(createTexture).toHaveBeenCalledTimes(3);

    const pass: SceneGPURenderPass = {
      draw: vi.fn(),
      end: () => undefined,
      setBindGroup: vi.fn(),
      setPipeline: vi.fn()
    };
    const frame = createColorFrame(depthView, pass);
    const geometry = { drawItems: vi.fn() };
    targets.encodeTransparency(frame, geometry, required(oit, 'Expected oit.'));
    expect(geometry.drawItems).toHaveBeenCalledExactlyOnceWith(pass, frame.items, true);
    expect(getMock(pass, 'setPipeline')).toHaveBeenCalledWith(pipeline);
    expect(getMock(pass, 'setBindGroup')).toHaveBeenCalledWith(0, bindGroup);
    expect(getMock(pass, 'draw')).toHaveBeenCalledWith(3);

    targets.invalidateSize();
    for (const texture of textures) expect(getMock(texture, 'destroy')).toHaveBeenCalledTimes(1);
    expect(targets.getDepthView()).not.toBeNull();
    expect(targets.getOitResources()).toBeDefined();
    expect(createTexture).toHaveBeenCalledTimes(6);

    targets.disconnect();
    expect(targets.getDepthView()).toBeNull();
    expect(targets.getOitResources()).toBeUndefined();
  });

  it('clears accumulation and revealage before compositing color with no depth view', () => {
    const frame = createColorFrame(null);
    const oit = createOitResources();
    new RenderTargets().encodeTransparency(frame, { drawItems: vi.fn() }, oit);

    const passes = getMock(frame.encoder, 'beginRenderPass').mock.calls.map(([descriptor]) => descriptor);
    expect(passes).toHaveLength(2);
    expect(passes[0]?.colorAttachments).toEqual([
      { view: oit.attachments[0]?.view, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } },
      { view: oit.attachments[1]?.view, loadOp: 'clear', storeOp: 'store', clearValue: { r: 1, g: 0, b: 0, a: 0 } }
    ]);
    expect(passes[1]?.colorAttachments).toEqual([{ view: frame.colorView, loadOp: 'load', storeOp: 'store' }]);
    for (const pass of passes) expect(pass).not.toHaveProperty('depthStencilAttachment');
  });

  it('loads and retains the depth view in both transparency passes when available', () => {
    const depthView = {};
    const frame = createColorFrame(depthView);
    new RenderTargets().encodeTransparency(frame, { drawItems: vi.fn() }, createOitResources());

    const descriptors = getMock(frame.encoder, 'beginRenderPass').mock.calls.map(([descriptor]) => descriptor);
    expect(descriptors).toHaveLength(2);
    for (const descriptor of descriptors)
      expect(descriptor.depthStencilAttachment).toEqual({
        view: depthView,
        depthLoadOp: 'load',
        depthStoreOp: 'store'
      });
  });
});

function createColorFrame(
  depthView: SceneGPUTextureView | null,
  pass: SceneGPURenderPass = { end: () => undefined }
): ColorFrame {
  return {
    colorView: {},
    depthView,
    encoder: { beginRenderPass: vi.fn<SceneGPUCommandEncoder['beginRenderPass']>(() => pass), finish: () => ({}) },
    items: []
  };
}

function createOitResources(): OitResources {
  const texture: SceneGPUTexture = { createView: () => ({}) };
  return {
    textures: [texture, texture],
    bindGroup: {},
    attachments: [
      { view: {}, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } },
      { view: {}, loadOp: 'clear', storeOp: 'store', clearValue: { r: 1, g: 0, b: 0, a: 0 } }
    ]
  };
}
