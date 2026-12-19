// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type {
  CodeDiagnostic,
  CodeDiagnosticBatch,
  CodeDiagnosticLocation,
  CodeDiagnosticPublisher,
  CodeDiagnosticSource
} from './types.js';

/** Owns isolated contributions from independent diagnostic producers. */
export class CodeDiagnostics implements CodeDiagnosticSource {
  #publishers = new Map<object, Map<string, CodeDiagnosticBatch>>();
  #listeners = new Set<() => void>();

  get batches(): readonly CodeDiagnosticBatch[] {
    return Object.freeze([...this.#publishers.values()].flatMap(batches => [...batches.values()]));
  }

  subscribe(listener: () => void): () => void {
    const subscription = () => listener();
    this.#listeners.add(subscription);
    this.#deliver(subscription);
    return () => this.#listeners.delete(subscription);
  }

  createPublisher(producer: string): CodeDiagnosticPublisher {
    const key = {};
    const batches = new Map<string, CodeDiagnosticBatch>();
    this.#publishers.set(key, batches);
    let disposed = false;
    return {
      replace: (uri, revision, diagnostics) => {
        if (disposed) return;
        const previous = batches.get(uri);
        if (
          previous &&
          previous.revision === revision &&
          previous.diagnostics.length === diagnostics.length &&
          diagnostics.every((diagnostic, index) => sameDiagnostic(diagnostic, previous.diagnostics[index]))
        )
          return;
        const values = Object.freeze(diagnostics.map(freezeDiagnostic));
        batches.set(uri, Object.freeze({ source: this, owner: key, producer, uri, revision, diagnostics: values }));
        this.#notify();
      },
      clear: uri => {
        if (disposed) return;
        if (uri === undefined) batches.clear();
        else batches.delete(uri);
        this.#notify();
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        this.#publishers.delete(key);
        this.#notify();
      }
    };
  }

  #notify(): void {
    for (const listener of [...this.#listeners]) if (this.#listeners.has(listener)) this.#deliver(listener);
  }

  #deliver(listener: () => void): void {
    try {
      listener();
    } catch (error) {
      queueMicrotask(() => {
        throw error;
      });
    }
  }
}

function sameDiagnostic(diagnostic: CodeDiagnostic, previous: CodeDiagnostic | undefined): boolean {
  return (
    previous !== undefined &&
    diagnostic.id === previous.id &&
    diagnostic.from === previous.from &&
    diagnostic.to === previous.to &&
    diagnostic.severity === previous.severity &&
    diagnostic.message === previous.message &&
    sameMetadata(diagnostic, previous)
  );
}

function sameMetadata(diagnostic: CodeDiagnostic, previous: CodeDiagnostic): boolean {
  return (
    diagnostic.source === previous.source &&
    diagnostic.code === previous.code &&
    diagnostic.codeDescription?.href === previous.codeDescription?.href &&
    sameLocation(diagnostic.location, previous.location) &&
    sameRelatedInformation(diagnostic, previous)
  );
}

function sameLocation(
  location: CodeDiagnosticLocation | undefined,
  previous: CodeDiagnosticLocation | undefined
): boolean {
  if (!location || !previous) return location === previous;
  return (
    location.line === previous.line &&
    location.column === previous.column &&
    location.endLine === previous.endLine &&
    location.endColumn === previous.endColumn
  );
}

function sameRelatedInformation(diagnostic: CodeDiagnostic, previous: CodeDiagnostic): boolean {
  const related = diagnostic.relatedInformation;
  const before = previous.relatedInformation;
  if (!related || !before) return related === before;
  return (
    related.length === before.length &&
    related.every((value, index) => {
      const other = before[index];
      return (
        !!other &&
        value.uri === other.uri &&
        value.message === other.message &&
        sameLocation(value.location, other.location)
      );
    })
  );
}

function freezeDiagnostic(value: CodeDiagnostic): CodeDiagnostic {
  return Object.freeze({
    ...value,
    location: value.location && Object.freeze({ ...value.location }),
    codeDescription: value.codeDescription && Object.freeze({ ...value.codeDescription }),
    relatedInformation:
      value.relatedInformation &&
      Object.freeze(
        value.relatedInformation.map(related =>
          Object.freeze({
            ...related,
            location: Object.freeze({ ...related.location })
          })
        )
      )
  });
}
