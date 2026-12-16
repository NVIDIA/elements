// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { test } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

import requireComponentMetadata from './require-component-metadata.js';

test('requires metadata for custom elements', () => {
  const tester = new RuleTester({
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        projectService: { allowDefaultProject: ['*.ts'] },
        tsconfigRootDir: import.meta.dirname
      }
    }
  });

  tester.run('require-component-metadata', requireComponentMetadata, {
    valid: [
      {
        filename: 'metadata-controllers.ts',
        code: `
          class DraggableListController {
            hostConnected() {}
          }

          export class DraggableGridColumnController extends DraggableListController {}
          export class GridBehavior extends DraggableListController {}
          export class GridService extends EventTarget {}
        `
      },
      {
        filename: 'metadata-valid-element.ts',
        code: `
          class BaseControl extends HTMLElement {}

          export class Toggle extends BaseControl {
            static readonly metadata = { tag: 'nve-toggle', version: '0.0.0' };
          }
        `
      }
    ],
    invalid: [
      {
        filename: 'metadata-missing.ts',
        code: `
          const LitElementAlias = HTMLElement;
          declare function withFeature<T extends typeof HTMLElement>(base: T): T;

          export class Grid extends LitElementAlias {}
          export class Toggle extends withFeature(LitElementAlias) {}
          export class DragController extends HTMLElement {}
        `,
        errors: [
          { messageId: 'missing-metadata', data: { className: 'Grid' } },
          { messageId: 'missing-metadata', data: { className: 'Toggle' } },
          { messageId: 'missing-metadata', data: { className: 'DragController' } }
        ]
      },
      {
        filename: 'metadata-missing-fields.ts',
        code: 'class Toggle extends HTMLElement { static readonly metadata = {}; }',
        errors: [{ messageId: 'missing-tag' }, { messageId: 'missing-version' }]
      },
      {
        filename: 'metadata-invalid-prefix.ts',
        code: `
          class BaseControl extends HTMLElement {}
          class Toggle extends BaseControl {
            static readonly metadata = { tag: 'invalid-toggle', version: '0.0.0' };
          }
        `,
        errors: [{ messageId: 'invalid-tag-prefix', data: { className: 'Toggle', tag: 'invalid-toggle' } }]
      }
    ]
  });
});
