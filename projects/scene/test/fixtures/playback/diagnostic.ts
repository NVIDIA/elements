// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolveWriteSize } from '@internals/vite/webgpu/browser';

export const warmupUpdates = 5;
export const measuredUpdates = 30;
const boxRate = 30;
const boxesPerCloud = 3;
const storageUsage = 0x80;

interface CloudArrays {
  positions: Float32Array;
  colors: Uint8Array;
}

type Submit = (publish: () => void) => Promise<number>;

interface DiagnosticOptions {
  clouds: CloudArrays[];
  changedBoxBytes: number;
  submit: Submit;
  publishCloud: (generation: number) => void;
  publishBoxes: (generation: number) => void;
  refreshHz: number;
}

interface CopyObservation {
  xyz: ArrayBufferLike;
  rgba: ArrayBufferLike;
  calls: number;
  bytes: number;
  ms: number;
  firstStarted?: number;
}

interface FrameObservation {
  started: number;
  uploadMs: number;
  storageWrites: number;
  storageBytes: number;
  encoder?: number;
  uploadBeforeEncoderMs?: number;
  submitting?: number;
  submitted?: number;
  submissions?: number;
}

interface SampleObservation {
  copy?: CopyObservation;
  started: number;
  cloudPublished: number;
  boxesPublished: number;
  frame?: FrameObservation;
}

export async function recordCoincidentUpdates({
  clouds,
  changedBoxBytes,
  submit,
  publishCloud,
  publishBoxes,
  refreshHz
}: DiagnosticOptions) {
  const observation = observeFrame();
  const samples = [];
  try {
    const start = (await new Promise<number>(requestAnimationFrame)) + 250 / refreshHz;
    for (let generation = 1; generation <= warmupUpdates + measuredUpdates; generation += 1) {
      const boxGeneration = generation * boxesPerCloud;
      for (let index = boxGeneration - boxesPerCloud + 1; index < boxGeneration; index += 1) {
        await waitForRelease(start + (index * 1000) / boxRate);
        await submit(() => publishBoxes(index));
      }
      const due = start + (boxGeneration * 1000) / boxRate;
      await waitForRelease(due);
      const cloud = clouds[generation % clouds.length];
      if (!cloud) throw new Error('No resident cloud for diagnostic update.');
      const { started, timing } = await observation.measure(cloud, submit, {
        publishCloud: () => publishCloud(generation),
        publishBoxes: () => publishBoxes(boxGeneration)
      });
      const cloudBytes = cloud.positions.byteLength + cloud.colors.byteLength;
      if (timing.copyCalls !== 2 || timing.copyBytes !== cloudBytes) {
        throw new Error(`Expected two planar snapshot copies totaling ${cloudBytes} bytes for update ${generation}.`);
      }
      if (timing.storageWrites < 2 || timing.storageBytes !== cloudBytes + changedBoxBytes) {
        throw new Error(
          `Unexpected storage uploads for update ${generation}: ${timing.storageWrites} writes totaling ${timing.storageBytes} bytes.`
        );
      }
      if (generation > warmupUpdates) samples.push({ generation, releaseMs: started - due, ...timing });
    }
    return samples;
  } finally {
    observation.restore();
  }
}

async function waitForRelease(timestamp: number): Promise<void> {
  while (performance.now() < timestamp) {
    await new Promise(resolve => setTimeout(resolve, Math.max(1, timestamp - performance.now())));
  }
}

function observeFrame() {
  const originalMethods: (() => void)[] = [];
  const device = globalThis.GPUDevice.prototype;
  const queue = globalThis.GPUQueue.prototype;
  let currentSample: SampleObservation | undefined;
  let currentFrame: FrameObservation | undefined;

  function replace<Owner extends object, Key extends keyof Owner>(
    owner: Owner,
    name: Key,
    wrap: (method: Owner[Key]) => Owner[Key]
  ): void {
    const descriptor = Object.getOwnPropertyDescriptor(owner, name);
    const method = owner[name];
    // TypedArray methods can come from the shared prototype. Restore original ownership.
    const options = descriptor ?? { configurable: true, writable: true };
    Object.defineProperty(owner, name, { ...options, value: wrap(method) });
    originalMethods.push(() => {
      if (descriptor) Object.defineProperty(owner, name, descriptor);
      else Reflect.deleteProperty(owner, name);
    });
  }

  function restore() {
    while (originalMethods.length) originalMethods.pop()?.();
  }

  try {
    replace(
      globalThis,
      'requestAnimationFrame',
      request =>
        function observeAnimationFrame(this: typeof globalThis, callback) {
          return request.call(this, timestamp => {
            if (!currentSample) return callback(timestamp);
            currentFrame = { started: performance.now(), uploadMs: 0, storageWrites: 0, storageBytes: 0 };
            try {
              return callback(timestamp);
            } finally {
              currentFrame = undefined;
            }
          });
        }
    );
    replace(
      Uint8Array.prototype,
      'set',
      set =>
        function observeSet(this: Uint8Array, source, ...args) {
          const capture = currentSample?.copy;
          if (
            !capture ||
            !ArrayBuffer.isView(source) ||
            (source.buffer !== capture.xyz && source.buffer !== capture.rgba)
          ) {
            return set.call(this, source, ...args);
          }
          const start = performance.now();
          const result = set.call(this, source, ...args);
          capture.ms += performance.now() - start;
          capture.firstStarted ??= start;
          capture.calls += 1;
          capture.bytes += source.byteLength;
          return result;
        }
    );
    replace(
      device,
      'createCommandEncoder',
      create =>
        function observeEncoder(this: GPUDevice, ...args) {
          if (currentFrame && currentFrame.encoder === undefined) {
            currentFrame.encoder = performance.now();
            currentFrame.uploadBeforeEncoderMs = currentFrame.uploadMs;
          }
          return create.apply(this, args);
        }
    );
    replace(
      queue,
      'writeBuffer',
      write =>
        function observeWrite(this: GPUQueue, ...args) {
          if (!currentFrame || currentFrame.submitted !== undefined) return write.apply(this, args);
          const start = performance.now();
          const result = write.apply(this, args);
          currentFrame.uploadMs += performance.now() - start;
          const [buffer, , data, offset = 0, size] = args;
          if (buffer.usage & storageUsage) {
            currentFrame.storageWrites += 1;
            currentFrame.storageBytes += resolveWriteSize(data, offset, size);
          }
          return result;
        }
    );
    replace(
      queue,
      'submit',
      submit =>
        function observeSubmit(this: GPUQueue, ...args) {
          if (!currentFrame) return submit.apply(this, args);
          const start = performance.now();
          const result = submit.apply(this, args);
          currentFrame.submitting = start;
          currentFrame.submitted = performance.now();
          currentFrame.submissions = (currentFrame.submissions ?? 0) + 1;
          if (currentSample) currentSample.frame = currentFrame;
          return result;
        }
    );
  } catch (error) {
    restore();
    throw error;
  }

  return { measure, restore };

  async function measure(
    { positions, colors }: CloudArrays,
    submit: Submit,
    { publishCloud, publishBoxes }: { publishCloud: () => void; publishBoxes: () => void }
  ) {
    const copy: CopyObservation = { xyz: positions.buffer, rgba: colors.buffer, calls: 0, bytes: 0, ms: 0 };
    const sample: SampleObservation = { copy, started: 0, cloudPublished: 0, boxesPublished: 0 };
    currentSample = sample;
    try {
      const event = await submit(() => {
        sample.started = performance.now();
        publishCloud();
        sample.cloudPublished = performance.now();
        sample.copy = undefined;
        publishBoxes();
        sample.boxesPublished = performance.now();
      });
      const frame = sample.frame;
      if (
        frame?.submissions !== 1 ||
        frame.encoder === undefined ||
        frame.uploadBeforeEncoderMs === undefined ||
        frame.submitting === undefined ||
        frame.submitted === undefined ||
        frame.submitted > event
      ) {
        throw new Error('The color submission did not pass through the observed Scene animation frame.');
      }
      const publishMs = sample.cloudPublished - sample.started;
      const beforeCopyMs = (copy.firstStarted ?? sample.cloudPublished) - sample.started;
      return {
        started: sample.started,
        timing: {
          publishMs,
          beforeCopyMs,
          copyMs: copy.ms,
          // The remainder includes work between the two copies and after the final copy.
          afterCopyMs: publishMs - beforeCopyMs - copy.ms,
          boxesMs: sample.boxesPublished - sample.cloudPublished,
          waitMs: frame.started - sample.boxesPublished,
          prepareMs: frame.encoder - frame.started - frame.uploadBeforeEncoderMs,
          uploadMs: frame.uploadMs,
          encodeMs: frame.submitting - frame.encoder - (frame.uploadMs - frame.uploadBeforeEncoderMs),
          submitMs: frame.submitted - frame.submitting,
          afterSubmitMs: event - frame.submitted,
          totalMs: event - sample.started,
          copyCalls: copy.calls,
          copyBytes: copy.bytes,
          storageWrites: frame.storageWrites,
          storageBytes: frame.storageBytes
        }
      };
    } finally {
      currentSample = undefined;
    }
  }
}
