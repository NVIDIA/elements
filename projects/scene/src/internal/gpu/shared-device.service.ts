// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { scenePlatform, type SceneGPUDevice, type SceneGPUDeviceLostInfo } from './platform.js';

export interface SharedDeviceLease {
  readonly device: SceneGPUDevice;
  readonly format: string;
}

export interface SharedDeviceListener {
  deviceLost(info: SceneGPUDeviceLostInfo): void;
  deviceRecovered(lease: SharedDeviceLease): void;
  recoveryFailed(error: unknown): void;
}

const RAPID_LOSS_WINDOW_MS = 10_000;

class SharedDeviceService {
  #lease?: SharedDeviceLease;
  #request?: Promise<SharedDeviceLease>;
  readonly #listeners = new Set<SharedDeviceListener>();
  #lastLoss?: number | 'blocked';
  #generation = 0;

  acquire(): Promise<SharedDeviceLease> {
    if (this.#lease?.format) return Promise.resolve({ ...this.#lease });
    return (this.#request ??= this.#requestDevice());
  }

  subscribe(listener: SharedDeviceListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  resumeRecoveryAfterReconnect(): Promise<SharedDeviceLease> {
    const recoveryListeners = this.#lastLoss === 'blocked' ? [...this.#listeners] : [];
    this.#lastLoss = undefined;
    return this.#recover(recoveryListeners);
  }

  reset(): void {
    this.#generation += 1;
    this.#lease?.device.destroy();
    this.#lease = undefined;
    this.#request = undefined;
    this.#lastLoss = undefined;
    this.#listeners.clear();
  }

  async #requestDevice(): Promise<SharedDeviceLease> {
    const generation = this.#generation;
    try {
      const adapter = await scenePlatform.requestAdapter();
      if (!adapter) throw new DOMException('WebGPU is unavailable.', 'NotSupportedError');
      const device = await adapter.requestDevice();
      const format = scenePlatform.getPreferredCanvasFormat();
      if (generation !== this.#generation) {
        device.destroy();
        throw new DOMException('The WebGPU request was superseded.', 'AbortError');
      }
      this.#lease = { device, format };
      void device.lost.then(info => this.#handleLoss(device, info));
      return { device, format };
    } catch (error) {
      if (generation === this.#generation) this.#request = undefined;
      throw error;
    }
  }

  #handleLoss(device: SceneGPUDevice, info: SceneGPUDeviceLostInfo): void {
    if (device !== this.#lease?.device) return;
    this.#lease = undefined;
    this.#request = undefined;
    for (const listener of this.#listeners) {
      listener.deviceLost(info);
    }

    const now = scenePlatform.now();
    if (this.#lastLoss === 'blocked') return;
    if (this.#lastLoss !== undefined && now - this.#lastLoss <= RAPID_LOSS_WINDOW_MS) {
      this.#lastLoss = 'blocked';
      return;
    }
    this.#lastLoss = now;
    void this.#recover(this.#listeners).catch(() => undefined);
  }

  async #recover(listeners: Iterable<SharedDeviceListener>): Promise<SharedDeviceLease> {
    try {
      const lease = await this.acquire();
      this.#notify(listeners, listener => listener.deviceRecovered(lease));
      return lease;
    } catch (error) {
      this.#notify(listeners, listener => listener.recoveryFailed(error));
      throw error;
    }
  }

  #notify(listeners: Iterable<SharedDeviceListener>, notify: (listener: SharedDeviceListener) => void): void {
    for (const listener of listeners) {
      if (this.#listeners.has(listener)) notify(listener);
    }
  }
}

export const sharedDeviceService = new SharedDeviceService();
