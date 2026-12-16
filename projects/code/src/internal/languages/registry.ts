// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Parser } from '@lezer/common';

interface LanguageDefinition {
  readonly id: string;
  readonly aliases?: readonly string[];
  readonly loadParser: () => Parser | Promise<Parser>;
}

interface Entry {
  readonly names: readonly string[];
  readonly load: LanguageDefinition['loadParser'];
  parser?: Parser;
  promise?: Promise<Parser>;
}

const entries = new Map<string, Entry>();
const listeners = new Set<(names: readonly string[]) => void>();
const normalize = (name: string) => name?.toLowerCase() ?? '';

function identifier(name: string): string {
  if (!name || /\s/.test(name)) throw new Error('Language identifiers must be nonempty and contain no whitespace');
  return normalize(name);
}

function notify(names: readonly string[]): void {
  for (const listener of listeners) listener(names);
}

/**
 * Registers language resources without loading them. The first registration wins.
 */
export function registerLanguageResources(definition: LanguageDefinition): void {
  const id = identifier(definition.id);
  if (entries.has(id)) return;

  const names = [id];
  for (const alias of definition.aliases ?? []) {
    const name = identifier(alias);
    if (entries.has(name) || names.includes(name)) continue;
    names.push(name);
  }

  const entry: Entry = { names, load: definition.loadParser };
  for (const name of names) entries.set(name, entry);
  notify(names);
}

export function getParser(name: string): Parser | undefined {
  return entries.get(normalize(name))?.parser;
}

/**
 * Shares pending loads and caches successful parsers. Later calls retry failed loads.
 * Unknown identifiers resolve to undefined.
 */
export function loadParser(name: string): Promise<Parser | undefined> {
  const entry = entries.get(normalize(name));
  if (!entry) return Promise.resolve(undefined);
  return (entry.promise ??= Promise.resolve()
    .then(entry.load)
    .then(parser => {
      if (!parser || typeof parser.parse !== 'function') throw new TypeError('Expected a Lezer parser');
      entry.parser = parser;
      notify(entry.names);
      return parser;
    })
    .catch(error => {
      entry.promise = undefined;
      throw error;
    }));
}

export function subscribeLanguages(listener: (names: readonly string[]) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
