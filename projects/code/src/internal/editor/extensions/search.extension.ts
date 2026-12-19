// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  SearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  replaceAll,
  replaceNext,
  search as nativeSearch,
  searchKeymap,
  searchPanelOpen,
  selectMatches,
  setSearchQuery
} from '@codemirror/search';
import { EditorView, keymap, type Command, type ViewUpdate } from '@codemirror/view';
import { Facet, type Extension } from '@codemirror/state';
import type { CodeSearchQuery, CodeSearchQuerySpec } from '../types.js';

function searchCommand(command: Command | undefined) {
  if (command === openSearchPanel) return (view: EditorView) => executeSearch(view, '--find');
  if (command === findNext) return (view: EditorView) => executeSearch(view, '--find-next');
  if (command === findPrevious) return (view: EditorView) => executeSearch(view, '--find-previous');
  return command;
}

const findRequest = Facet.define<(view: EditorView) => void, ((view: EditorView) => void) | undefined>({
  combine: requests => requests[0]
});

function requestFind(view: EditorView): void {
  view.state.facet(findRequest)?.(view);
}

const extensions: Extension = [
  nativeSearch({
    // Native search highlighting follows the native panel lifecycle. The controls
    // live in an independently composed companion; this panel occupies no space.
    createPanel: view => {
      const dom = view.dom.ownerDocument.createElement('div');
      dom.hidden = true;
      dom.className = 'nve-code-search-marker';
      return { dom };
    }
  }),
  keymap.of(
    searchKeymap.map(binding => ({ ...binding, run: searchCommand(binding.run), shift: searchCommand(binding.shift) }))
  ),
  EditorView.theme({
    '.cm-panels:has(> .nve-code-search-marker):not(:has(> :not(.nve-code-search-marker)))': { display: 'none' },
    '.cm-searchMatch': {
      backgroundColor: 'color-mix(in srgb, var(--nve-sys-accent-secondary-background) 20%, transparent)'
    },
    '.cm-searchMatch-selected': {
      backgroundColor: 'color-mix(in srgb, var(--nve-sys-accent-secondary-background) 35%, transparent)',
      outline: 'var(--nve-ref-border-width-sm) solid var(--nve-sys-accent-secondary-background)'
    }
  })
];

/** Native view-local search state, highlighting, and keyboard bindings loaded on demand. */
export function searchExtensions(request?: (view: EditorView) => void): Extension {
  return request ? [extensions, findRequest.of(request)] : extensions;
}

/** Identifies native query or highlighting changes for the editor's batched notifications. */
export function searchChanged(update: ViewUpdate): boolean {
  return (
    !getSearchQuery(update.startState).eq(getSearchQuery(update.state)) ||
    searchPanelOpen(update.startState) !== searchPanelOpen(update.state)
  );
}

/** Reads native state without exposing CodeMirror types to companion components. */
export function readSearchQuery(view: EditorView): CodeSearchQuery {
  const { search, replace, caseSensitive, regexp, wholeWord, valid } = getSearchQuery(view.state);
  return { search, replace, caseSensitive, regexp, wholeWord, valid };
}

/** Updates native state and activates native highlighting without requesting a container. */
export function updateSearchQuery(view: EditorView, patch: Partial<CodeSearchQuerySpec>): void {
  const current = getSearchQuery(view.state);
  const query = new SearchQuery({
    search: current.search,
    replace: current.replace,
    caseSensitive: current.caseSensitive,
    regexp: current.regexp,
    wholeWord: current.wholeWord,
    literal: current.literal,
    test: current.test,
    ...patch
  });
  if (!searchPanelOpen(view.state)) openSearchPanel(view);
  if (!query.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(query) });
}

/** Bridges invoker commands to native operations and consumer-owned Find presentation. */
export function executeSearch(view: EditorView, command: string): boolean {
  if (command === '--find') {
    // Reopening lets CodeMirror seed the query from the current selection using
    // its own defaults, even though our panel has no embedded main-field input.
    closeSearchPanel(view);
    openSearchPanel(view);
    requestFind(view);
    return true;
  }
  if (command === '--close-search') return closeSearchPanel(view);
  const valid = getSearchQuery(view.state).valid;
  let result: boolean;
  switch (command) {
    case '--find-next':
      result = findNext(view);
      break;
    case '--find-previous':
      result = findPrevious(view);
      break;
    case '--replace-next':
      result = replaceNext(view);
      break;
    case '--replace-all':
      result = replaceAll(view);
      break;
    case '--select-matches':
      result = selectMatches(view);
      break;
    default:
      return false;
  }
  // Native commands open search when a query needs correction. Let the consumer
  // reveal its external controls rather than falling back to embedded controls.
  if (!valid && searchPanelOpen(view.state)) requestFind(view);
  return result;
}
