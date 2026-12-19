// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/code/code-controller/define.js';
import '@nvidia-elements/code/code-editor/define.js';
import '@nvidia-elements/code/languages/typescript.js';

export default { title: 'Code/CodeEditor', component: 'nve-code-editor' };

/**
 * @summary Edits a resource supplied through `nve-code-controller`. Create the resource explicitly and import its language module.
 */
export const Default = {
  render: () => html`
    <nve-code-controller id="editor-default-project">
      <nve-code-editor src="file:///main.ts" language="typescript" label="Source code"></nve-code-editor>
    </nve-code-controller>
    <script type="module">
      import '@nvidia-elements/code/code-controller/define.js';
      import '@nvidia-elements/code/code-editor/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
      import { MemoryCodeProvider } from '@nvidia-elements/code/resources';

      const controller = document.querySelector('#editor-default-project');
      controller.provider = new MemoryCodeProvider([
        {
          uri: 'file:///main.ts',
          text: [
            "const model = { name: 'atlas', version: 3 };",
            "const endpoint = 'https://api.example.com/projects/documentation/models/atlas/versions/3/predictions?include=confidence,explanations';",
            'export function describeModel() {',
            "  return model.name + ' v' + model.version + ': ' + endpoint;",
            '}'
          ].join('\\n')
        }
      ]);
    </script>
  `
};

/**
 * @summary Edit one resource through two views. Changes and undo history stay shared, while each view keeps its own selection and scroll position.
 */
export const ResourceViews = {
  render: () => html`
    <div nve-layout="column gap:md align:horizontal-stretch">
      <p nve-text="body">Edit either view, then choose Undo or Redo. Select and scroll in each view to keep separate positions in the shared source.</p>
      <div nve-layout="row gap:sm" role="group" aria-label="Shared resource history">
        <nve-button id="editor-resource-views-undo" type="button" commandfor="editor-resource-views-source" command="--undo" disabled>Undo</nve-button>
        <nve-button id="editor-resource-views-redo" type="button" commandfor="editor-resource-views-source" command="--redo" disabled>Redo</nve-button>
      </div>
      <nve-code-controller id="editor-resource-views-project">
        <div nve-layout="row gap:md align:wrap">
          <div nve-layout="column gap:xs align:horizontal-stretch" style="flex: 1 1 20rem; min-width: 0">
            <span>main.ts · First view</span>
            <nve-code-editor id="editor-resource-views-source" src="file:///main.ts" language="typescript" label="main.ts first view" style="--height: 14rem"></nve-code-editor>
          </div>
          <div nve-layout="column gap:xs align:horizontal-stretch" style="flex: 1 1 20rem; min-width: 0">
            <span>main.ts · Second view</span>
            <nve-code-editor id="editor-resource-views-second" src="file:///main.ts" language="typescript" label="main.ts second view" style="--height: 14rem"></nve-code-editor>
          </div>
        </div>
      </nve-code-controller>
    </div>
    <script type="module">
      import '@nvidia-elements/core/button/define.js';
      import '@nvidia-elements/code/code-controller/define.js';
      import '@nvidia-elements/code/code-editor/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
      import { MemoryCodeProvider } from '@nvidia-elements/code/resources';

      const controller = document.querySelector('#editor-resource-views-project');
      const source = document.querySelector('#editor-resource-views-source');
      const second = document.querySelector('#editor-resource-views-second');
      const undo = document.querySelector('#editor-resource-views-undo');
      const redo = document.querySelector('#editor-resource-views-redo');
      controller.provider = new MemoryCodeProvider([
        {
          uri: 'file:///main.ts',
          text: [
            "const model = { name: 'atlas', version: 3 };",
            "const endpoint = 'https://api.example.com/projects/documentation/models/atlas/versions/3/predictions?include=confidence,explanations';",
            'export function describeModel() {',
            "  return model.name + ' v' + model.version + ': ' + endpoint;",
            '}',
            '',
            'export const models = [',
            "  { name: 'atlas', version: 3 },",
            "  { name: 'orion', version: 2 },",
            "  { name: 'nova', version: 5 },",
            "  { name: 'lyra', version: 1 }",
            '];',
            '',
            'export function findModel(name: string) {',
            '  return models.find(candidate => candidate.name === name);',
            '}',
            '',
            'export function predictionUrl(name: string) {',
            '  const selected = findModel(name);',
            '  if (!selected) return undefined;',
            "  return endpoint + '&model=' + selected.name;",
            '}'
          ].join('\\n')
        }
      ]);

      const update = () => {
        undo.disabled = !source.isCommandAvailable(undo.command);
        redo.disabled = !source.isCommandAvailable(redo.command);
      };
      source.addEventListener('command-availability-change', update);
      await Promise.all([source.whenReady(), second.whenReady()]);
      update();
    </script>
  `
};

/**
 * @summary Displays line numbers beside the source. Enable `line-numbers` when readers need to refer to specific lines.
 */
export const LineNumbers = {
  render: () => html`
    <nve-code-controller id="editor-line-numbers-project">
      <nve-code-editor src="file:///main.ts" language="typescript" label="Source code" line-numbers></nve-code-editor>
    </nve-code-controller>
    <script type="module">
      import '@nvidia-elements/code/code-controller/define.js';
      import '@nvidia-elements/code/code-editor/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
      import { MemoryCodeProvider } from '@nvidia-elements/code/resources';

      const controller = document.querySelector('#editor-line-numbers-project');
      controller.provider = new MemoryCodeProvider([
        {
          uri: 'file:///main.ts',
          text: [
            "const model = { name: 'atlas', version: 3 };",
            "const endpoint = 'https://api.example.com/projects/documentation/models/atlas/versions/3/predictions?include=confidence,explanations';",
            'export function describeModel() {',
            "  return model.name + ' v' + model.version + ': ' + endpoint;",
            '}'
          ].join('\\n')
        }
      ]);
    </script>
  `
};

/**
 * @summary Wraps long source lines to the available width. Enable `line-wrap` to change presentation without inserting line breaks.
 */
export const Wrapping = {
  render: () => html`
    <nve-code-controller id="editor-wrapping-project">
      <nve-code-editor src="file:///main.ts" language="typescript" label="Source code" line-wrap></nve-code-editor>
    </nve-code-controller>
    <script type="module">
      import '@nvidia-elements/code/code-controller/define.js';
      import '@nvidia-elements/code/code-editor/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
      import { MemoryCodeProvider } from '@nvidia-elements/code/resources';

      const controller = document.querySelector('#editor-wrapping-project');
      controller.provider = new MemoryCodeProvider([
        {
          uri: 'file:///main.ts',
          text: [
            "const model = { name: 'atlas', version: 3 };",
            "const endpoint = 'https://api.example.com/projects/documentation/models/atlas/versions/3/predictions?include=confidence,explanations';",
            'export function describeModel() {',
            "  return model.name + ' v' + model.version + ': ' + endpoint;",
            '}'
          ].join('\\n')
        }
      ]);
    </script>
  `
};

/**
 * @summary Prevents local edits while keeping source selectable. Use `readonly` when this view must still follow edits made elsewhere.
 */
export const ReadOnly = {
  render: () => html`
    <nve-code-controller id="editor-read-only-project">
      <nve-code-editor src="file:///main.ts" language="typescript" label="Source code" readonly line-wrap style="--min-height: 0"></nve-code-editor>
    </nve-code-controller>
    <script type="module">
      import '@nvidia-elements/code/code-controller/define.js';
      import '@nvidia-elements/code/code-editor/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
      import { MemoryCodeProvider } from '@nvidia-elements/code/resources';

      const controller = document.querySelector('#editor-read-only-project');
      controller.provider = new MemoryCodeProvider([
        {
          uri: 'file:///main.ts',
          text: [
            "const model = { name: 'atlas', version: 3 };",
            "const endpoint = 'https://api.example.com/projects/documentation/models/atlas/versions/3/predictions?include=confidence,explanations';",
            'export function describeModel() {',
            "  return model.name + ' v' + model.version + ': ' + endpoint;",
            '}'
          ].join('\\n')
        }
      ]);
    </script>
  `
};
