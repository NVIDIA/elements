// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/code/code-controller/define.js';
import '@nvidia-elements/code/code-editor/define.js';
import '@nvidia-elements/code/languages/typescript.js';

export default { title: 'Code/CodeController', component: 'nve-code-controller' };

/**
 * @summary Coordinates a resource view without controlling its layout. Use `provider` to supply the resources that associated editors display.
 */
export const Default = {
  render: () => html`
    <nve-code-controller id="controller-default-project">
      <nve-code-editor id="controller-default-source" src="file:///main.ts" language="typescript" label="Source code"></nve-code-editor>
    </nve-code-controller>
    <script type="module">
      import '@nvidia-elements/code/code-controller/define.js';
      import '@nvidia-elements/code/code-editor/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
      import { MemoryCodeProvider } from '@nvidia-elements/code/resources';

      const controller = document.querySelector('#controller-default-project');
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
 * @summary Share one toolbar between resource editors. Commands follow the active editor, and moving focus to the toolbar preserves that editing context.
 */
export const Commands = {
  render: () => html`
    <div nve-layout="column gap:md align:horizontal-stretch">
      <p nve-text="body">Edit each resource, then choose Undo or Redo. Focus either editor to choose which resource the toolbar changes.</p>
      <div nve-layout="row gap:md align:space-between align:wrap">
        <div nve-layout="row gap:sm" role="group" aria-label="Active resource history">
          <nve-button id="controller-commands-undo" type="button" commandfor="controller-commands-project" command="--undo" disabled>Undo</nve-button>
          <nve-button id="controller-commands-redo" type="button" commandfor="controller-commands-project" command="--redo" disabled>Redo</nve-button>
        </div>
        <p nve-text="body sm">Active editor: <output id="controller-commands-active">None</output></p>
      </div>
      <nve-code-controller id="controller-commands-project">
        <div nve-layout="row gap:md align:wrap">
          <div nve-layout="column gap:xs align:horizontal-stretch" style="flex: 1 1 20rem; min-width: 0">
            <span>main.ts</span>
            <nve-code-editor id="controller-commands-source" src="file:///main.ts" language="typescript" label="main.ts" style="--height: 10rem"></nve-code-editor>
          </div>
          <div nve-layout="column gap:xs align:horizontal-stretch" style="flex: 1 1 20rem; min-width: 0">
            <span>settings.ts</span>
            <nve-code-editor id="controller-commands-settings" src="file:///settings.ts" language="typescript" label="settings.ts" style="--height: 10rem"></nve-code-editor>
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

      const controller = document.querySelector('#controller-commands-project');
      const source = document.querySelector('#controller-commands-source');
      const settings = document.querySelector('#controller-commands-settings');
      const undo = document.querySelector('#controller-commands-undo');
      const redo = document.querySelector('#controller-commands-redo');
      const active = document.querySelector('#controller-commands-active');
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
        },
        {
          uri: 'file:///settings.ts',
          text: [
            'export const settings = {',
            "  theme: 'dark',",
            '  showConfidence: true,',
            '  maxPredictions: 5',
            '};'
          ].join('\\n')
        }
      ]);

      const update = () => {
        undo.disabled = !controller.isCommandAvailable(undo.command);
        redo.disabled = !controller.isCommandAvailable(redo.command);
        active.textContent = controller.activeEditorElement?.label ?? 'None';
      };
      controller.addEventListener('command-availability-change', event => {
        if (event.target === controller) update();
      });
      controller.addEventListener('active-editor-change', update);
      await Promise.all([source.whenReady(), settings.whenReady()]);
      controller.activeEditorElement = source;
      update();
    </script>
  `
};

/**
 * @summary Connects an editor outside the controller's DOM subtree. Set `commandfor` to a controller ID in the same document or shadow root.
 */
export const ExternalAssociation = {
  render: () => html`
    <div nve-layout="column gap:md align:horizontal-stretch">
      <p nve-text="body">Edit the source, then choose Undo to restore the previous text.</p>
      <nve-code-controller id="controller-external-association-project"></nve-code-controller>
      <nve-code-editor id="controller-external-association-source" commandfor="controller-external-association-project" src="file:///main.ts" language="typescript" label="Source code"></nve-code-editor>
      <div nve-layout="row gap:sm">
        <nve-button id="controller-external-association-undo" type="button" commandfor="controller-external-association-project" command="--undo" disabled>Undo</nve-button>
      </div>
    </div>
    <script type="module">
      import '@nvidia-elements/core/button/define.js';
      import '@nvidia-elements/code/code-controller/define.js';
      import '@nvidia-elements/code/code-editor/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
      import { MemoryCodeProvider } from '@nvidia-elements/code/resources';

      const controller = document.querySelector('#controller-external-association-project');
      const source = document.querySelector('#controller-external-association-source');
      const undo = document.querySelector('#controller-external-association-undo');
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

      const update = () => {
        undo.disabled = !controller.isCommandAvailable(undo.command);
      };
      controller.addEventListener('command-availability-change', update);
      await source.whenReady();
      controller.activeEditorElement = source;
      update();
    </script>
  `
};
