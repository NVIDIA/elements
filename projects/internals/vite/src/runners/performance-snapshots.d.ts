// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export type PerformanceFile = readonly [name: string, bytes: Uint8Array];
export type PerformanceFiles = readonly PerformanceFile[];

export interface PerformanceSnapshotIdentity {
  hash: string;
  commit: string;
  status: string;
  dirty: boolean;
  createdAt: string;
}

export interface PerformanceSnapshotStoreOptions {
  /** Directory holding builds and the capture and reference pointers. */
  root: string;
  /** Git worktree used to record the revision and any local changes. */
  projectRoot: string;
  /** Directory holding the current build. */
  sourceDirectory: string;
  /** Artifact path relative to a saved build's content-addressed directory. */
  snapshotDirectory: string;
  /** Read all required artifact files in reproducible order. */
  readFiles(directory: string): Promise<PerformanceFiles>;
}

export interface PerformanceSnapshotStore {
  /** Save the current artifact and record provenance. */
  capture(this: void): Promise<PerformanceSnapshotIdentity>;
  /** Save the current artifact and update the baseline capture pointer. */
  captureBaseline(this: void): Promise<PerformanceSnapshotIdentity>;
  /** Load and verify the saved artifact against its content hash. */
  load(this: void, hash: string): Promise<PerformanceFiles>;
  /** Verify the saved candidate and explicitly update the approved reference pointer. */
  promoteReference(this: void, hash: unknown, verifiedCandidate: unknown): Promise<PerformanceSnapshotIdentity>;
  readPointer(this: void, kind: 'capture' | 'reference'): Promise<PerformanceSnapshotIdentity>;
}

/** Read JavaScript modules in reproducible order, including nested chunks. */
export declare function readPerformanceModules(directory: string): Promise<PerformanceFiles>;

/** Hash path and content in the supplied order. */
export declare function hashPerformanceFiles(files: PerformanceFiles): string;
export declare function isPerformanceDigest(value: unknown): value is string;
export declare function readPerformanceSnapshotIdentity(value: unknown, source: string): PerformanceSnapshotIdentity;
export declare function createPerformanceSnapshotStore(
  options: PerformanceSnapshotStoreOptions
): PerformanceSnapshotStore;

/** Write files into a private working directory that the caller can remove after the run. */
export declare function isolatePerformanceFiles(
  parent: string,
  files: PerformanceFiles
): Promise<{ root: string; cleanup(this: void): Promise<void> }>;

/** Replace the checkpoint only after its complete JSON is ready. */
export declare function writePerformanceCheckpoint(file: string, report: unknown): Promise<void>;
