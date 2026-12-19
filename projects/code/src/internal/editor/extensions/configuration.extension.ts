// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { EditorState, type Extension } from '@codemirror/state';
import { bracketMatching, indentUnit } from '@codemirror/language';

interface EditorConfiguration {
  readonly indentStyle: 'spaces' | 'tabs';
  readonly indentSize: number;
  readonly tabSize: number;
  readonly bracketMatching: boolean;
}

function width(value: number): number {
  return Number.isSafeInteger(value) && value >= 1 && value <= 16 ? value : 2;
}

/** Private mapping from constrained Elements options to native editing behavior. */
export function editorConfiguration(options: EditorConfiguration): Extension {
  return [
    EditorState.tabSize.of(width(options.tabSize)),
    indentUnit.of(options.indentStyle === 'tabs' ? '\t' : ' '.repeat(width(options.indentSize))),
    options.bracketMatching ? bracketMatching() : []
  ];
}
