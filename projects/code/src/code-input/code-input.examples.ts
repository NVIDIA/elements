// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import '@nvidia-elements/code/code-input/define.js';
import '@nvidia-elements/code/languages/typescript.js';
import '@nvidia-elements/core/button/define.js';

export default { title: 'Code/CodeInput', component: 'nve-code-input' };

/**
 * @summary Edits a private code value with syntax highlighting. Import a language module and select it with `language`.
 */
export const Default = {
  render: () => html`
    <nve-code-input language="typescript" label="Source code" value="const model = { name: 'atlas', version: 3 };
const endpoint = 'https://api.example.com/projects/documentation/models/atlas/versions/3/predictions?include=confidence,explanations';
export function describeModel() {
  return model.name + ' v' + model.version + ': ' + endpoint;
}"></nve-code-input>
    <script type="module">
      import '@nvidia-elements/code/code-input/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
    </script>
  `
};

/**
 * @summary Displays line numbers beside the source. Enable `line-numbers` when readers need to refer to specific lines.
 */
export const LineNumbers = {
  render: () => html`
    <nve-code-input language="typescript" label="Source code" value="const model = { name: 'atlas', version: 3 };
const endpoint = 'https://api.example.com/projects/documentation/models/atlas/versions/3/predictions?include=confidence,explanations';
export function describeModel() {
  return model.name + ' v' + model.version + ': ' + endpoint;
}" line-numbers></nve-code-input>
    <script type="module">
      import '@nvidia-elements/code/code-input/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
    </script>
  `
};

/**
 * @summary Wraps long source lines to the available width. Enable `line-wrap` to change presentation without inserting line breaks.
 */
export const Wrapping = {
  render: () => html`
    <nve-code-input language="typescript" label="Source code" value="const model = { name: 'atlas', version: 3 };
const endpoint = 'https://api.example.com/projects/documentation/models/atlas/versions/3/predictions?include=confidence,explanations';
export function describeModel() {
  return model.name + ' v' + model.version + ': ' + endpoint;
}" line-wrap></nve-code-input>
    <script type="module">
      import '@nvidia-elements/code/code-input/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
    </script>
  `
};

/**
 * @summary Prevents edits while keeping source selectable. Use `readonly` when readers still need keyboard focus and copying.
 */
export const ReadOnly = {
  render: () => html`
    <nve-code-input language="typescript" label="Source code" value="const model = {
  name: 'atlas',
  version: 3
};" readonly style="--min-height: 0"></nve-code-input>
    <script type="module">
      import '@nvidia-elements/code/code-input/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
    </script>
  `
};

/**
 * @summary Disables interaction while keeping the source visible. The `disabled` state also excludes the value from form submission.
 */
export const Disabled = {
  render: () => html`
    <nve-code-input language="typescript" label="Source code" value="const model = {
  name: 'atlas',
  version: 3
};" disabled style="--min-height: 0"></nve-code-input>
    <script type="module">
      import '@nvidia-elements/code/code-input/define.js';
      import '@nvidia-elements/code/languages/typescript.js';
    </script>
  `
};

/**
 * @summary Submits a private code value and restores its default on reset. Use `name` for submission and `required` to reject an empty value.
 */
export const Form = {
  render: () => html`
    <form id="input-source-form" nve-layout="column gap:md align:horizontal-stretch">
      <label for="input-form-source">Source code</label>
      <nve-code-input id="input-form-source" name="source" language="typescript" value="const model = { name: 'atlas', version: 3 };
const endpoint = 'https://api.example.com/projects/documentation/models/atlas/versions/3/predictions?include=confidence,explanations';
export function describeModel() {
  return model.name + ' v' + model.version + ': ' + endpoint;
}" required></nve-code-input>
      <div nve-layout="row gap:sm">
        <nve-button type="submit">Submit</nve-button>
        <nve-button type="reset">Reset</nve-button>
      </div>
      <output id="input-source-result" aria-live="polite" style="min-block-size: 1lh"></output>
    </form>
    <script type="module">
      import '@nvidia-elements/core/button/define.js';
      import '@nvidia-elements/code/code-input/define.js';
      import '@nvidia-elements/code/languages/typescript.js';

      const form = document.querySelector('#input-source-form');
      const result = document.querySelector('#input-source-result');
      form.addEventListener('submit', event => {
        event.preventDefault();
        const source = new FormData(form).get('source');
        result.textContent = 'Submitted ' + source.length + ' characters.';
      });
      form.addEventListener('reset', () => {
        result.textContent = '';
      });
    </script>
  `
};
