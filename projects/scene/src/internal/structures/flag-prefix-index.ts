// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

const BLOCK_SIZE = 32;
const WORDS_PER_BLOCK = BLOCK_SIZE / Uint32Array.BYTES_PER_ELEMENT;
const ALL_BYTES = 0x01010101;
const EVEN_BYTES = new Uint32Array(new Uint8Array([1, 0, 1, 0]).buffer)[0] ?? 0;

/**
 * Queries need presence, not counts. Each tree node stores the bitwise union of
 * its four-byte words, keeping even and odd records in separate byte lanes.
 * The final partial block stays in the byte array and needs no padding.
 */
export class FlagPrefixIndex {
  readonly #bitCount: number;
  #flags = new Uint8Array();
  #words = new Uint32Array();
  #tree = new Uint32Array();
  #pending = -1;

  constructor(bitCount: number) {
    if (!Number.isInteger(bitCount) || bitCount < 1 || bitCount > 8) {
      throw new RangeError('Flag prefix indexes support between one and eight flags.');
    }
    this.#bitCount = bitCount;
  }

  clone(): FlagPrefixIndex {
    const clone = new FlagPrefixIndex(this.#bitCount);
    clone.reset(this.#flags.length);
    clone.#flags.set(this.#flags);
    clone.#tree.set(this.#tree);
    clone.#pending = this.#pending;
    return clone;
  }

  reset(recordCount: number): void {
    if (!Number.isInteger(recordCount) || recordCount < 0) {
      throw new RangeError('Flag prefix index length must be a nonnegative integer.');
    }
    this.#pending = -1;
    if (recordCount === this.#flags.length) {
      this.#flags.fill(0);
      this.#tree.fill(0);
      return;
    }
    const blocks = Math.floor(recordCount / BLOCK_SIZE);
    this.#flags = new Uint8Array(recordCount);
    this.#words = new Uint32Array(this.#flags.buffer, 0, blocks * WORDS_PER_BLOCK);
    this.#tree = new Uint32Array(blocks * 2);
  }

  setInitialFlags(index: number, flags: number): void {
    this.#flags[index] = flags;
  }

  finishInitialFlags(uniformFlags?: number): void {
    this.#pending = -1;
    if (uniformFlags !== undefined) {
      const flags = uniformFlags & ((1 << this.#bitCount) - 1);
      this.#flags.fill(flags);
      this.#tree.fill(flags * ALL_BYTES);
      return;
    }
    const blocks = this.#tree.length / 2;
    for (let index = 0; index < blocks; index++) this.#tree[blocks + index] = this.#blockFlags(index);
    for (let node = blocks - 1; node > 0; node--) this.#tree[node] = this.#childFlags(node);
  }

  #blockFlags(block: number): number {
    const start = block * WORDS_PER_BLOCK;
    let flags = 0;
    for (let index = start; index < start + WORDS_PER_BLOCK; index++) flags |= this.#words[index] ?? 0;
    return flags >>> 0;
  }

  #childFlags(node: number): number {
    return ((this.#tree[node * 2] ?? 0) | (this.#tree[node * 2 + 1] ?? 0)) >>> 0;
  }

  updateFlags(index: number, flags: number): boolean {
    if (this.#flags[index] === flags) return false;
    this.#flags[index] = flags;
    const block = Math.floor(index / BLOCK_SIZE);
    if (block !== this.#pending) {
      this.#flush();
      this.#pending = block;
    }
    return true;
  }

  // Adjacent writes rebuild one block, stopping at the first unchanged ancestor.
  #flush(): void {
    const block = this.#pending;
    if (block < 0) return;
    this.#pending = -1;
    const blocks = this.#tree.length / 2;
    if (block === blocks) return;
    let node = blocks + block;
    let flags = this.#blockFlags(block);
    while (this.#tree[node] !== flags) {
      this.#tree[node] = flags;
      if (node === 1) break;
      node >>>= 1;
      flags = this.#childFlags(node);
    }
  }

  has(mask: number, count: number, evenOnly = false): boolean {
    const end = Math.min(count, this.#flags.length);
    if (end <= 0) return false;
    this.#prepareQuery(mask);
    const lanes = mask * (evenOnly ? EVEN_BYTES : ALL_BYTES);
    const last = Math.floor(end / BLOCK_SIZE);
    if (this.#hasBlock(lanes, 0, last)) return true;
    for (let index = last * BLOCK_SIZE; index < end; index += evenOnly ? 2 : 1) {
      if (((this.#flags[index] ?? 0) & mask) !== 0) return true;
    }
    return false;
  }

  hasInRange(mask: number, start: number, count: number): boolean {
    const end = Math.min(start + count, this.#flags.length);
    const index = Math.max(0, start);
    if (end <= index) return false;
    this.#prepareQuery(mask);
    const aligned = Math.ceil(index / BLOCK_SIZE) * BLOCK_SIZE;
    if (this.#scan(mask, index, Math.min(aligned, end))) return true;
    const last = Math.floor(end / BLOCK_SIZE);
    if (this.#hasBlock(mask * ALL_BYTES, aligned / BLOCK_SIZE, last)) return true;
    return this.#scan(mask, Math.max(aligned, last * BLOCK_SIZE), end);
  }

  #scan(mask: number, start: number, end: number): boolean {
    for (let index = start; index < end; index++) {
      if (((this.#flags[index] ?? 0) & mask) !== 0) return true;
    }
    return false;
  }

  #prepareQuery(mask: number): void {
    if (!Number.isInteger(mask) || mask < 1 || (mask & (mask - 1)) !== 0) {
      throw new RangeError('A flag prefix query requires one flag bit.');
    }
    if (31 - Math.clz32(mask) >= this.#bitCount) throw new RangeError('The queried flag is out of range.');
    this.#flush();
  }

  #hasBlock(mask: number, first: number, end: number): boolean {
    const blocks = this.#tree.length / 2;
    if (((this.#tree[1] ?? 0) & mask) === 0) return false;
    if (first === 0 && end === blocks) return true;
    let left = blocks + first;
    let right = blocks + end;
    let flags = 0;
    while (left < right) {
      if (left % 2) flags |= this.#tree[left++] ?? 0;
      if (right % 2) flags |= this.#tree[--right] ?? 0;
      left >>>= 1;
      right >>>= 1;
    }
    return (flags & mask) !== 0;
  }
}
