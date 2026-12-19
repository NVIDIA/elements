// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { EditorState, type Extension } from '@codemirror/state';
import {
  Language,
  defineLanguageFacet,
  foldInside,
  foldNodeProp,
  language as languageFacet,
  languageDataProp
} from '@codemirror/language';
import type { NodePropSource, Parser } from '@lezer/common';
import { getParser } from '../languages/registry.js';

interface ConfigurableParser extends Parser {
  configure(options: { readonly props: readonly NodePropSource[] }): Parser;
}

interface EditorLanguage {
  readonly language: Language;
  readonly extension: Extension;
}

const languages = new WeakMap<Parser, Map<string, EditorLanguage>>();

function canConfigure(parser: Parser): parser is ConfigurableParser {
  return 'configure' in parser && typeof parser.configure === 'function';
}

/**
 * Adapts parsers supporting Lezer's configure({props}) convention without importing grammars.
 * Parsers without that capability remain available to code displays without editor language support.
 */
export function adaptEditorLanguage(name: string): EditorLanguage | undefined {
  const normalized = name?.toLowerCase() ?? '';
  const parser = getParser(normalized);
  if (!parser || !canConfigure(parser)) return;
  let entries = languages.get(parser);
  if (!entries) languages.set(parser, (entries = new Map()));
  let language = entries.get(normalized);
  if (!language) {
    language = createEditorLanguage(parser, normalized);
    entries.set(normalized, language);
  }
  return language;
}

function createEditorLanguage(parser: ConfigurableParser, name: string): EditorLanguage {
  const data = defineLanguageFacet();
  const configured = parser.configure({
    props: [
      languageDataProp.add(type => (type.isTop ? data : undefined)),
      ...(['javascript', 'typescript', 'tsx', 'json'].includes(name)
        ? [
            foldNodeProp.add({
              Block: foldInside,
              ObjectExpression: foldInside,
              ArrayExpression: foldInside,
              Object: foldInside,
              Array: foldInside
            })
          ]
        : [])
    ]
  });
  const language = new Language(data, configured, [], name);
  const providers = EditorState.create({ extensions: language }).facet(EditorState.languageData);
  return {
    language,
    extension: [
      languageFacet.of(language),
      // Delegate nested-language lookup to CodeMirror. A native override supplies its own
      // provider, so the fallback must stop contributing when another language takes over.
      EditorState.languageData.of((state, position, side) =>
        state.facet(languageFacet) === language ? providers.flatMap(provider => provider(state, position, side)) : []
      )
    ]
  };
}
