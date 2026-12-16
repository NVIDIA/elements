import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

import rule from './no-layout-read-in-render.js';

RuleTester.describe = describe;
RuleTester.it = it;

const coreRoot = resolve(import.meta.dirname, '../../../../core');
const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: {
      projectService: { allowDefaultProject: ['layout-render.ts'], defaultProject: 'tsconfig.json' },
      tsconfigRootDir: coreRoot
    }
  }
});

function withLit(name, code) {
  return {
    name,
    filename: resolve(coreRoot, 'layout-render.ts'),
    code: `import { LitElement as Base, html } from 'lit';\n${code}`
  };
}

function inRender(name, line) {
  return { messageId: 'read-in-render', data: { name }, line };
}

tester.run(rule.meta.name, rule, {
  valid: [
    withLit(
      'should allow rendering from cached state and measurements in lifecycle callbacks',
      `
      class Component extends Base {
        width = 0;
        firstUpdated() { this.width = this.clientWidth; }
        render() { return html\`<span>\${this.width}</span>\`; }
      }
    `
    ),
    withLit(
      'should ignore geometry in a deferred callback declared in render()',
      `
      class Component extends Base {
        render() {
          const elements = [this];
          const model = { map(callback: () => number) { return callback; } };
          model.map(() => this.clientWidth);
          elements.map(element => ({ clientWidth }: HTMLElement = element) => clientWidth);
          return elements.map(element => html\`<button @click=\${() => element.offsetWidth}>Measure</button>\`);
        }
      }
    `
    ),
    withLit(
      'should ignore render methods outside Lit, including local namesakes',
      `
      class LitElement extends HTMLElement {}
      class Renderer extends LitElement {
        render() { return this.getBoundingClientRect(); }
      }
    `
    ),
    withLit(
      'should ignore ordinary values with layout property names inside Lit render()',
      `
      class Component extends Base {
        render() {
          const model = { offsetWidth: 40 };
          return [model].map(({ offsetWidth }) => offsetWidth + model.offsetWidth);
        }
      }
    `
    )
  ],
  invalid: [
    {
      ...withLit(
        'should flag a DOM method in a Lit template expression',
        `class Component extends Base {
  render() { return html\`<span>\${this.getBoundingClientRect().width}</span>\`; }
}`
      ),
      errors: [inRender('getBoundingClientRect', 3)],
      output: null
    },
    {
      ...withLit(
        'should flag typed geometry properties in Lit subclasses',
        `class Parent extends Base {}
class Child extends Parent {
  render() {
    const { style: { color }, offsetWidth } = this;
    return html\`<span>\${offsetWidth + this['clientWidth']}</span>\`;
  }
}`
      ),
      errors: [inRender('offsetWidth', 5), inRender('clientWidth', 6)]
    },
    {
      ...withLit(
        'should flag geometry in nested synchronous array callbacks',
        `class Component extends Base {
  render() {
    const elements: readonly HTMLElement[] = [this];
    return elements.map(element => [element].filter(item => item.clientWidth > 0));
  }
}`
      ),
      errors: [inRender('clientWidth', 5)]
    },
    {
      ...withLit(
        'should flag DOM reads in synchronous callback parameters and for-of bindings',
        `class Component extends Base {
  render() {
    const elements: readonly HTMLElement[] = [this];
    for (const { offsetWidth } of new Set(elements)) console.log(offsetWidth);
    return elements.map(function ({ clientWidth = 0 } = document.body) { return clientWidth; });
  }
}`
      ),
      errors: [inRender('offsetWidth', 5), inRender('clientWidth', 6)]
    }
  ]
});
