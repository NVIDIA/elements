// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import type { TextSession } from '../internal/resources/text-session.js';
import { CodeDiagnostics } from './diagnostics.js';
import type { CodeResourceProvider, MemoryTextResource, TextLease } from './types.js';

/** Explicit in-memory resources with retained working text and shared history. */
export class MemoryCodeProvider implements CodeResourceProvider {
  readonly diagnostics = new CodeDiagnostics();
  #sessions = new Map<
    string,
    {
      readonly resource: MemoryTextResource;
      session?: TextSession;
      pending?: Promise<TextSession>;
    }
  >();
  #closed = false;
  constructor(resources: Iterable<MemoryTextResource> = []) {
    for (const resource of resources) this.createText(resource);
  }

  resolveUri(input: string, base?: string): string {
    return new URL(input, base).href;
  }

  /** Creates a working resource only if absent; never overwrites retained text. */
  createText(resource: MemoryTextResource): void {
    if (this.#closed) throw new DOMException('Provider is closed.', 'InvalidStateError');
    const uri = this.resolveUri(resource.uri);
    if (this.#sessions.has(uri)) throw new DOMException('Resource already exists.', 'InvalidStateError');
    this.#sessions.set(uri, { resource: { uri, text: resource.text, readonly: resource.readonly } });
  }

  async openText(uri: string, options?: { readonly signal?: AbortSignal }): Promise<TextLease> {
    options?.signal?.throwIfAborted();
    if (this.#closed) throw new DOMException('Provider is closed.', 'InvalidStateError');
    const entry = this.#sessions.get(this.resolveUri(uri));
    if (!entry) throw new DOMException('Create the resource before opening it.', 'NotFoundError');
    // Defining an unused surface or resource authority must not download the native engine.
    const session =
      entry.session ??
      (await (entry.pending ??= import('../internal/resources/text-session.js').then(({ TextSession }) => {
        if (this.#closed) throw new DOMException('Provider is closed.', 'InvalidStateError');
        return (entry.session = new TextSession(entry.resource));
      })));
    options?.signal?.throwIfAborted();
    if (this.#closed) throw new DOMException('Provider is closed.', 'InvalidStateError');
    // This authority retains sessions independently of mounted views.
    return { session, release() {} };
  }

  /** Ends application-owned authority. Controllers never call this method. */
  dispose(): void {
    if (this.#closed) return;
    this.#closed = true;
    const sessions = [...this.#sessions.values()];
    this.#sessions.clear();
    for (const entry of sessions) entry.session?.close();
  }
}
