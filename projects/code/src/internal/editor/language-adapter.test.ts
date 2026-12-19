// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { EditorState, Prec } from '@codemirror/state';
import {
  defineLanguageFacet,
  languageDataProp,
  language as languageFacet,
  LRLanguage,
  LanguageSupport,
  sublanguageProp
} from '@codemirror/language';
import { Parser } from '@lezer/common';
import { parser as json } from '@lezer/json';
import { parser as javascript } from '@lezer/javascript';
import { describe, expect, it } from 'vitest';
import { getParser, loadParser, registerLanguageResources } from '../languages/registry.js';
import { adaptEditorLanguage } from './language-adapter.js';
import '../../languages/css.js';
import '../../languages/go.js';
import '../../languages/html.js';
import '../../languages/javascript.js';
import '../../languages/json.js';
import '../../languages/markdown.js';
import '../../languages/python.js';
import '../../languages/tsx.js';
import '../../languages/typescript.js';
import '../../languages/xml.js';
import '../../languages/yaml.js';

async function registerLanguage(id: string, parser: Parser): Promise<void> {
  registerLanguageResources({ id, loadParser: () => parser });
  await loadParser(id);
}

describe('editor language integration', () => {
  it('adapts native language data for the registered css parser', async () => {
    await loadParser('css');
    const entry = adaptEditorLanguage('css');
    if (!entry) throw new Error('Missing editor language: css');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: 'p { color: red; }',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('adapts native language data for the registered go parser', async () => {
    await loadParser('go');
    const entry = adaptEditorLanguage('go');
    if (!entry) throw new Error('Missing editor language: go');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: 'package main',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('adapts native language data for the registered html parser', async () => {
    await loadParser('html');
    const entry = adaptEditorLanguage('html');
    if (!entry) throw new Error('Missing editor language: html');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: '<p>Example</p>',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('adapts native language data for the registered javascript parser', async () => {
    await loadParser('javascript');
    const entry = adaptEditorLanguage('javascript');
    if (!entry) throw new Error('Missing editor language: javascript');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: 'const answer = 42;',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('adapts native language data for the registered json parser', async () => {
    await loadParser('json');
    const entry = adaptEditorLanguage('json');
    if (!entry) throw new Error('Missing editor language: json');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: '{"answer": 42}',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('adapts native language data for the registered markdown parser', async () => {
    await loadParser('markdown');
    const entry = adaptEditorLanguage('markdown');
    if (!entry) throw new Error('Missing editor language: markdown');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: '# Example',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('adapts native language data for the registered python parser', async () => {
    await loadParser('python');
    const entry = adaptEditorLanguage('python');
    if (!entry) throw new Error('Missing editor language: python');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: 'answer = 42',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('adapts native language data for the registered tsx parser', async () => {
    await loadParser('tsx');
    const entry = adaptEditorLanguage('tsx');
    if (!entry) throw new Error('Missing editor language: tsx');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: 'const example = <p>Example</p>;',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('adapts native language data for the registered typescript parser', async () => {
    await loadParser('typescript');
    const entry = adaptEditorLanguage('typescript');
    if (!entry) throw new Error('Missing editor language: typescript');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: 'const answer: number = 42;',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('adapts native language data for the registered xml parser', async () => {
    await loadParser('xml');
    const entry = adaptEditorLanguage('xml');
    if (!entry) throw new Error('Missing editor language: xml');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: '<example>42</example>',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('adapts native language data for the registered yaml parser', async () => {
    await loadParser('yaml');
    const entry = adaptEditorLanguage('yaml');
    if (!entry) throw new Error('Missing editor language: yaml');
    const { language, extension } = entry;
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: 'answer: 42',
      extensions: [extension, language.data.of({ autocomplete, commentTokens: { line: '//' } })]
    });
    expect(language.isActiveAt(state, 0)).toBe(true);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('keeps language identity stable for an immutable parser registration', async () => {
    await registerLanguage('editor-cache-probe', json);
    const original = adaptEditorLanguage('editor-cache-probe');
    expect(original).toBeDefined();
    expect(adaptEditorLanguage('EDITOR-CACHE-PROBE')).toBe(original);
    expect(() => registerLanguageResources({ id: 'editor-cache-probe', loadParser: () => javascript })).not.toThrow();
    expect(adaptEditorLanguage('editor-cache-probe')).toBe(original);
  });

  it('keeps aliases distinct without modifying the parser used by inert code displays', async () => {
    await registerLanguage('editor-alias-one', json);
    await registerLanguage('editor-alias-two', json);
    const first = adaptEditorLanguage('editor-alias-one');
    const second = adaptEditorLanguage('editor-alias-two');
    expect(first).not.toBe(second);
    expect(first?.language.name).toBe('editor-alias-one');
    expect(second?.language.name).toBe('editor-alias-two');
    expect(getParser('editor-alias-one')).toBe(json);
    expect(json.parse('{}').type.prop(languageDataProp)).toBeUndefined();
    expect(first?.language.parser.parse('{}').type.prop(languageDataProp)).toBe(first?.language.data);
  });

  it('lets native language support override the fallback without duplicating language data', async () => {
    await loadParser('json');
    const fallback = adaptEditorLanguage('json');
    if (!fallback) throw new Error('Missing JSON editor language');
    const native = LRLanguage.define({ parser: json, name: 'native-json' });
    const autocomplete = () => ({ from: 0, options: [{ label: 'native-candidate' }] });
    const state = EditorState.create({
      doc: '{}',
      extensions: [
        Prec.lowest(fallback.extension),
        new LanguageSupport(native),
        native.data.of({ autocomplete, commentTokens: { line: '//' } })
      ]
    });
    expect(state.facet(languageFacet)).toBe(native);
    expect(state.languageDataAt('autocomplete', 0)).toEqual([autocomplete]);
    expect(state.languageDataAt('commentTokens', 0)).toEqual([{ line: '//' }]);
  });

  it('preserves native replace sublanguage metadata lookup', async () => {
    const embedded = defineLanguageFacet();
    await registerLanguage(
      'editor-sublanguage-replace',
      json.configure({
        props: [
          sublanguageProp.add({
            JsonText: [{ type: 'replace', facet: embedded, test: () => true }]
          })
        ]
      })
    );
    const entry = adaptEditorLanguage('editor-sublanguage-replace');
    if (!entry) throw new Error('Missing sublanguage editor language');
    const outerCompletion = () => null;
    const innerCompletion = () => null;
    const data = [
      entry.language.data.of({ autocomplete: outerCompletion }),
      embedded.of({ autocomplete: innerCompletion })
    ];
    const native = EditorState.create({ doc: '{}', extensions: [entry.language.extension, data] });
    const adapted = EditorState.create({ doc: '{}', extensions: [entry.extension, data] });
    const expected = [innerCompletion];
    expect(native.languageDataAt('autocomplete', 1)).toEqual(expected);
    expect(adapted.languageDataAt('autocomplete', 1)).toEqual(expected);
  });

  it('preserves native extend sublanguage metadata lookup', async () => {
    const embedded = defineLanguageFacet();
    await registerLanguage(
      'editor-sublanguage-extend',
      json.configure({
        props: [
          sublanguageProp.add({
            JsonText: [{ type: 'extend', facet: embedded, test: () => true }]
          })
        ]
      })
    );
    const entry = adaptEditorLanguage('editor-sublanguage-extend');
    if (!entry) throw new Error('Missing sublanguage editor language');
    const outerCompletion = () => null;
    const innerCompletion = () => null;
    const data = [
      entry.language.data.of({ autocomplete: outerCompletion }),
      embedded.of({ autocomplete: innerCompletion })
    ];
    const native = EditorState.create({ doc: '{}', extensions: [entry.language.extension, data] });
    const adapted = EditorState.create({ doc: '{}', extensions: [entry.extension, data] });
    const expected = [innerCompletion, outerCompletion];
    expect(native.languageDataAt('autocomplete', 1)).toEqual(expected);
    expect(adapted.languageDataAt('autocomplete', 1)).toEqual(expected);
  });

  it('leaves unknown and nonconfigurable parsers without editor language support', async () => {
    class DisplayOnlyParser extends Parser {
      createParse(...args: Parameters<Parser['createParse']>) {
        return json.createParse(...args);
      }
    }
    const parser = new DisplayOnlyParser();
    await registerLanguage('editor-display-only', parser);
    expect(adaptEditorLanguage('editor-unregistered')).toBeUndefined();
    expect(adaptEditorLanguage('editor-display-only')).toBeUndefined();
    expect(getParser('editor-display-only')?.parse('{}').type.name).toBe('JsonText');
  });
});
