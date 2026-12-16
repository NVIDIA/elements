// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { TreeFragment } from '@lezer/common';
import { describe, expect, it } from 'vitest';

import { syntaxRanges } from '../highlight/syntax.js';
import { parser } from './html-parser.js';
import { parser as javascript } from './javascript-parser.js';
import { parser as markdown } from './markdown-parser.js';

describe('HTML syntax', () => {
  it('parses scripts containing HTML templates with styles', () => {
    const source = '<script>const view = html`<style>p { color: ${tone}; }</style>`;</script>';
    const tokens = syntaxRanges(parser.parse(source)).map(([from, to, category]) => [source.slice(from, to), category]);

    expect(tokens).toContainEqual(['script', 'tag']);
    expect(tokens).toContainEqual(['const', 'keyword']);
    expect(tokens).toContainEqual(['style', 'tag']);
    expect(tokens).toContainEqual(['color', 'property']);
    expect(tokens).toContainEqual(['tone', 'variable']);
  });
});

function highlightedTokens(source: string) {
  return syntaxRanges(parser.parse(source)).map(([from, to, category]) => [source.slice(from, to), category]);
}

describe('HTML script types', () => {
  it('uses JavaScript for absent and empty types', () => {
    const absent = highlightedTokens('<script>const answer = 42;</script>');
    const empty = highlightedTokens('<script type="">const answer = 42;</script>');

    expect(absent).toContainEqual(['const', 'keyword']);
    expect(empty).toContainEqual(['const', 'keyword']);
  });

  it('uses JavaScript for module scripts', () => {
    const highlighted = highlightedTokens('<script type="module">export const answer = 42;</script>');

    expect(highlighted).toContainEqual(['export', 'keyword']);
    expect(highlighted).toContainEqual(['const', 'keyword']);
  });

  it('recognizes JavaScript MIME types with parameters and case differences', () => {
    const highlighted = highlightedTokens(
      '<script TYPE=" Text/JavaScript; charset=utf-8 ">const answer = 42;</script>'
    );
    const legacy = highlightedTokens('<script type="application/x-javascript">const answer = 42;</script>');

    expect(highlighted).toContainEqual(['const', 'keyword']);
    expect(legacy).toContainEqual(['const', 'keyword']);
  });

  it('uses TypeScript for explicitly typed scripts', () => {
    const highlighted = highlightedTokens('<script TYPE=" Text/TypeScript ">const value = make<Result>();</script>');

    expect(highlighted).toContainEqual(['Result', 'type']);
    expect(highlighted).toContainEqual(['const', 'keyword']);
  });

  it('uses JSX for an unquoted JSX type', () => {
    const highlighted = highlightedTokens('<script type=text/jsx>const view = <article>Ready</article>;</script>');

    expect(highlighted).toContainEqual(['article', 'tag']);
    expect(highlighted).toContainEqual(['const', 'keyword']);
  });

  it('uses TypeScript and JSX for TSX scripts', () => {
    const highlighted = highlightedTokens('<script type="text/tsx">const view: Element = <article />;</script>');

    expect(highlighted).toContainEqual(['Element', 'type']);
    expect(highlighted).toContainEqual(['article', 'tag']);
  });

  it('uses JSON for JSON and JSON-LD data blocks', () => {
    const json = highlightedTokens('<script type="application/json">{"answer":42}</script>');
    const linked = highlightedTokens('<script type="application/ld+json">{"answer":42}</script>');

    expect(json).toContainEqual(['"answer"', 'property']);
    expect(json).toContainEqual(['42', 'number']);
    expect(linked).toContainEqual(['"answer"', 'property']);
  });

  it('uses JSON for import maps and speculation rules', () => {
    const imports = highlightedTokens('<script type="importmap">{"imports":{}}</script>');
    const rules = highlightedTokens('<script type="speculationrules">{"prefetch":[]}</script>');

    expect(imports).toContainEqual(['"imports"', 'property']);
    expect(rules).toContainEqual(['"prefetch"', 'property']);
  });

  it('keeps explicit plain text and unknown types unparsed', () => {
    const plain = highlightedTokens('<script type="text/plain">const answer = 42;</script>');
    const unknown = highlightedTokens('<script type="application/custom">const answer = 42;</script>');
    const invalidModule = highlightedTokens('<script type="module; charset=utf-8">const answer = 42;</script>');
    const invalidModuleParameter = highlightedTokens(
      '<script type="module; invalid/value">const answer = 42;</script>'
    );
    const nonAsciiSpace = highlightedTokens('<script type="\u00a0module">const answer = 42;</script>');

    expect(plain).not.toContainEqual(['const', 'keyword']);
    expect(plain).not.toContainEqual(['42', 'number']);
    expect(unknown).not.toContainEqual(['const', 'keyword']);
    expect(invalidModule).not.toContainEqual(['const', 'keyword']);
    expect(invalidModuleParameter).not.toContainEqual(['const', 'keyword']);
    expect(nonAsciiSpace).not.toContainEqual(['const', 'keyword']);
  });

  it('keeps typed scripts configured when they contain HTML and CSS templates', () => {
    const highlighted = highlightedTokens(
      '<script type="text/typescript">const view = html`<style>p { color: red; }</style>`; const value = make<Result>();</script>'
    );

    expect(highlighted).toContainEqual(['style', 'tag']);
    expect(highlighted).toContainEqual(['color', 'property']);
    expect(highlighted).toContainEqual(['Result', 'type']);
  });

  it('selects typed scripts inside Markdown fences', () => {
    const source = '```html\n<script type="text/typescript">const value = make<Result>();</script>\n```';
    const highlighted = syntaxRanges(markdown.parse(source)).map(([from, to, category]) => [
      source.slice(from, to),
      category
    ]);

    expect(highlighted).toContainEqual(['Result', 'type']);
  });

  it('keeps dynamic script types unparsed', () => {
    const source = 'html`<script type=${kind}>const answer = 42;</script>`';
    const highlighted = syntaxRanges(javascript.parse(source)).map(([from, to, category]) => [
      source.slice(from, to),
      category
    ]);

    expect(highlighted).toContainEqual(['kind', 'variable']);
    expect(highlighted).not.toContainEqual(['const', 'keyword']);
    expect(highlighted).not.toContainEqual(['42', 'number']);
  });

  it('updates embedded syntax after incremental script type edits', () => {
    const padding = '<p>Unchanged content</p>'.repeat(20);
    const source = padding + '<script type="text/typescript">const value = make<Result>();</script>' + padding;
    const original = parser.parse(source);
    const from = source.indexOf('text/typescript');
    const plain = source.replace('text/typescript', 'text/plain');
    const fragments = TreeFragment.applyChanges(TreeFragment.addTree(original), [
      { fromA: from, toA: from + 'text/typescript'.length, fromB: from, toB: from + 'text/plain'.length }
    ]);
    const updated = parser.parse(plain, fragments);

    expect(fragments.length).toBeGreaterThan(0);
    expect(syntaxRanges(updated)).toEqual(syntaxRanges(parser.parse(plain)));
    expect(syntaxRanges(updated).some(([, , category]) => category === 'type')).toBe(false);

    const restoredFragments = TreeFragment.applyChanges(TreeFragment.addTree(updated), [
      { fromA: from, toA: from + 'text/plain'.length, fromB: from, toB: from + 'text/typescript'.length }
    ]);
    const restored = parser.parse(source, restoredFragments);

    expect(syntaxRanges(restored)).toEqual(syntaxRanges(parser.parse(source)));
    expect(syntaxRanges(restored).map(([start, end, category]) => [source.slice(start, end), category])).toContainEqual(
      ['Result', 'type']
    );
  });
});
