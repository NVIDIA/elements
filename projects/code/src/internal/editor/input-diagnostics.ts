// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Diagnostic, Position } from 'vscode-languageserver-protocol';
import type {
  CodeDiagnostic,
  CodeDiagnosticPublisher,
  CodeResourceProvider,
  CodeTextSession,
  TextSnapshot
} from '../resources/types.js';
import type { CodeLanguageService, CodeRegistration } from './types.js';
import { projectDiagnostics } from '../lsp/diagnostics.js';

interface DiagnosticPublishers {
  createPublisher(producer: string): CodeDiagnosticPublisher;
}

interface Producer {
  service: CodeLanguageService;
  readonly publisher: CodeDiagnosticPublisher;
  request?: AbortController;
}

/** Pulls private field diagnostics without making a mounted editor the project analysis authority. */
export class InputDiagnostics {
  readonly #producers = new Set<Producer>();
  #session?: CodeTextSession;
  #provider?: CodeResourceProvider;
  #stop?: () => void;
  #connected = false;

  constructor(
    private readonly diagnostics: DiagnosticPublishers,
    private readonly failed: (error: unknown) => void
  ) {}

  connect(): void {
    this.#connected = true;
    this.#observe();
  }

  disconnect(): void {
    this.#connected = false;
    this.#stop?.();
    this.#stop = undefined;
    for (const producer of this.#producers) {
      producer.request?.abort();
      producer.publisher.clear();
    }
  }

  attach(session: CodeTextSession, provider: CodeResourceProvider): void {
    if (session === this.#session && provider === this.#provider) return;
    this.#stop?.();
    this.#stop = undefined;
    this.#session = session;
    this.#provider = provider;
    this.#observe();
  }

  #observe(): void {
    if (!this.#connected || !this.#session || this.#stop) return;
    this.#stop = this.#session.subscribe(update => {
      if (update.kind === 'closed') this.disconnect();
      else for (const producer of this.#producers) this.#refresh(producer);
    });
  }

  register(service: CodeLanguageService): CodeRegistration<CodeLanguageService> {
    const producer: Producer = { service, publisher: this.diagnostics.createPublisher('field-language-service') };
    this.#producers.add(producer);
    this.#refresh(producer);
    return {
      update: value => {
        if (!this.#producers.has(producer)) return;
        producer.request?.abort();
        producer.publisher.clear();
        producer.service = value;
        this.#refresh(producer);
      },
      dispose: () => {
        if (!this.#producers.delete(producer)) return;
        producer.request?.abort();
        producer.publisher.dispose();
      }
    };
  }

  #refresh(producer: Producer): void {
    producer.request?.abort();
    const session = this.#session,
      provider = this.#provider,
      service = producer.service;
    if (!this.#connected || !session || !provider || !service.documentDiagnostics) return;
    const snapshot = session.snapshot;
    const request = new AbortController();
    producer.request = request;
    const current = () =>
      this.#connected &&
      !request.signal.aborted &&
      this.#session === session &&
      session.snapshot.revision === snapshot.revision &&
      this.#producers.has(producer) &&
      producer.service === service &&
      producer.request === request;
    // Avoid calling application analysis while the document is notifying its subscribers.
    void Promise.resolve()
      .then(async () => {
        if (!current()) return;
        const report = await service.documentDiagnostics!(
          { textDocument: { uri: snapshot.uri } },
          { snapshot, signal: request.signal }
        );
        if (!current()) return;
        if (report.kind !== 'full')
          throw new TypeError('Code Input diagnostic services must return a full document report.');
        producer.publisher.replace(snapshot.uri, snapshot.revision, documentDiagnostics(snapshot, report.items));
      })
      .catch(error => {
        if (current()) {
          producer.publisher.clear();
          this.failed(error);
        }
      });
  }
}

function documentDiagnostics(snapshot: TextSnapshot, items: readonly Diagnostic[]): readonly CodeDiagnostic[] {
  const text = snapshot.text;
  const starts = [0];
  for (let index = text.indexOf('\n'); index !== -1; index = text.indexOf('\n', index + 1)) starts.push(index + 1);
  const offset = (position: Position): number | undefined => {
    const start = starts[position.line];
    if (
      !Number.isInteger(position.line) ||
      !Number.isInteger(position.character) ||
      start === undefined ||
      position.character < 0
    )
      return;
    const end = position.line + 1 < starts.length ? starts[position.line + 1]! - 1 : text.length;
    return start + position.character <= end ? start + position.character : undefined;
  };
  return projectDiagnostics(items, range => {
    const from = offset(range.start),
      to = offset(range.end);
    return from === undefined || to === undefined || to < from ? null : { from, to };
  });
}
