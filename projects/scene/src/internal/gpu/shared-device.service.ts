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
  #lastLoss?: number;
  #recoveryBlocked = false;
  #generation = 0;

  acquire(): Promise<SharedDeviceLease> {
    if (this.#lease?.format) return Promise.resolve({ ...this.#lease });
    this.#request ??= this.#requestDevice();
    return this.#request;
  }

  subscribe(listener: SharedDeviceListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async resumeRecoveryAfterReconnect(): Promise<SharedDeviceLease> {
    const recoveryListeners = this.#recoveryBlocked ? [...this.#listeners] : [];
    this.#recoveryBlocked = false;
    this.#lastLoss = undefined;
    try {
      const lease = await this.acquire();
      this.#notify(recoveryListeners, listener => listener.deviceRecovered(lease));
      return lease;
    } catch (error) {
      this.#notify(recoveryListeners, listener => listener.recoveryFailed(error));
      throw error;
    }
  }

  reset(): void {
    this.#generation += 1;
    this.#lease?.device.destroy();
    this.#lease = undefined;
    this.#request = undefined;
    this.#lastLoss = undefined;
    this.#recoveryBlocked = false;
    this.#listeners.clear();
  }

  async #requestDevice(): Promise<SharedDeviceLease> {
    const generation = this.#generation;
    try {
      const adapter = await scenePlatform.requestAdapter();
      if (!adapter) {
        throw new DOMException('WebGPU is unavailable.', 'NotSupportedError');
      }

      const device = await adapter.requestDevice();
      const format = scenePlatform.getPreferredCanvasFormat();
      const lease = { device, format };
      this.#storeLease(generation, lease);
      return { ...lease };
    } catch (error) {
      if (generation === this.#generation) {
        this.#request = undefined;
      }
      throw error;
    }
  }

  #storeLease(generation: number, lease: SharedDeviceLease): void {
    const { device } = lease;
    if (generation !== this.#generation) {
      device.destroy();
      throw new DOMException('The WebGPU request was superseded.', 'AbortError');
    }
    this.#lease = lease;
    void device.lost.then(info => this.#handleLoss(device, info));
  }

  #handleLoss(device: SceneGPUDevice, info: SceneGPUDeviceLostInfo): void {
    if (device !== this.#lease?.device) {
      return;
    }

    this.#lease = undefined;
    this.#request = undefined;
    for (const listener of this.#listeners) {
      listener.deviceLost(info);
    }

    const now = scenePlatform.now();
    if (this.#lastLoss !== undefined && now - this.#lastLoss <= RAPID_LOSS_WINDOW_MS) {
      this.#recoveryBlocked = true;
      return;
    }
    this.#lastLoss = now;
    void this.#recover();
  }

  async #recover(): Promise<void> {
    if (this.#recoveryBlocked) {
      return;
    }
    try {
      const lease = await this.acquire();
      this.#notify(this.#listeners, listener => listener.deviceRecovered(lease));
    } catch (error) {
      this.#notify(this.#listeners, listener => listener.recoveryFailed(error));
    }
  }

  #notify(listeners: Iterable<SharedDeviceListener>, notify: (listener: SharedDeviceListener) => void): void {
    for (const listener of listeners) {
      if (this.#listeners.has(listener)) notify(listener);
    }
  }
}

export const sharedDeviceService = new SharedDeviceService();
