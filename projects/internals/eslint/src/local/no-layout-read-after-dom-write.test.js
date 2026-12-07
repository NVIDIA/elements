import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from './no-layout-read-after-dom-write.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: {
      projectService: { allowDefaultProject: ['layout-order.ts'] },
      tsconfigRootDir: import.meta.dirname
    }
  }
});

function withElements(name, code) {
  return {
    name,
    filename: 'layout-order.ts',
    code: `declare const element: HTMLElement, other: HTMLElement, flag: boolean;\n${code}`
  };
}

function afterWrite(read, write, writeLine, readLine) {
  return { messageId: 'read-after-write', data: { read, write, line: writeLine }, line: readLine };
}

tester.run(rule.meta.name, rule, {
  valid: [
    withElements(
      'should allow a measurement in the right side of the first assignment',
      `element.style.width = other.offsetWidth + 'px';`
    ),
    withElements(
      'should evaluate call arguments before the first DOM write',
      `element.setAttribute('data-width', String(other.clientWidth));`
    ),
    withElements(
      'should allow mutually exclusive branches and unreachable measurements',
      `
      function measure() {
        if (flag) { element.hidden = true; return; }
        else { return other.clientWidth; }
        other.getBoundingClientRect();
      }
    `
    ),
    withElements(
      'should allow separate measurement and mutation loops',
      `
      const elements = [element, other];
      const widths = elements.map(item => item.offsetWidth);
      elements.forEach((item, i) => item.style.width = widths[i] + 'px');
    `
    ),
    withElements(
      'should scope effects to the function that executes them',
      `
      element.hidden = true;
      requestAnimationFrame(() => other.getBoundingClientRect());
      const elements = [element];
      elements.forEach(async item => { await Promise.resolve(); item.hidden = false; });
      function separate() {
        elements.forEach(async item => { await Promise.resolve(); item.hidden = false; });
        return other.offsetWidth;
      }
    `
    ),
    withElements(
      'should ignore non-DOM property and method names',
      `
      declare const store: { hidden: boolean; getBoundingClientRect(): DOMRect; offsetWidth: number };
      declare const values: { forEach(callback: (item: HTMLElement) => void): void };
      store.hidden = true;
      values.forEach(item => item.hidden = true);
      new FormData().append('name', 'value');
      new URLSearchParams().append('name', 'value');
      document.createElement('link').relList.remove('stylesheet');
      other.getBoundingClientRect();
      element.hidden = true;
      store.getBoundingClientRect();
      store.offsetWidth;
    `
    ),
    withElements(
      'should ignore style-only signals in the initial catalog',
      `
      element.style.color = 'red';
      element.style.setProperty('opacity', '0');
      other.clientWidth;
      element.hidden = false;
      getComputedStyle(other).direction;
    `
    ),
    withElements(
      'should allow a measurement after a loop that always returns before a write',
      `
      function measure(elements: HTMLElement[]) {
        elements.forEach(item => {
          return;
          item.hidden = true;
        });
        return other.clientWidth;
      }
    `
    )
  ],
  invalid: [
    {
      ...withElements(
        'should report the first geometry read after each write',
        `element.classList.add('wide');
element.getBoundingClientRect();
other.clientWidth;
element.style.inlineSize = '10px';
other['offsetWidth'];`
      ),
      errors: [
        afterWrite('getBoundingClientRect', 'classList.add', 2, 3),
        afterWrite('offsetWidth', 'style.inlineSize', 5, 6)
      ],
      output: null
    },
    {
      ...withElements(
        'should report a conditional write followed by a typed Range read',
        `if (flag) element.replaceChildren();
document.createRange().getClientRects();`
      ),
      errors: [afterWrite('getClientRects', 'replaceChildren', 2, 3)]
    },
    {
      ...withElements(
        'should follow loop back-edges',
        `for (let count = 0; count < 2; count++) {
  console.log(element.offsetHeight);
  element.style.height = count + 'px';
}`
      ),
      errors: [afterWrite('offsetHeight', 'style.height', 4, 3)]
    },
    {
      ...withElements(
        'should carry writes out of an inline synchronous callback',
        `const elements = [element];
elements.forEach(item => item.hidden = true);
const { scrollHeight } = other;`
      ),
      errors: [afterWrite('scrollHeight', 'hidden', 3, 4)]
    },
    {
      ...withElements(
        'should carry writes into an inline synchronous callback',
        `const elements: readonly HTMLElement[] = [element];
element.style.setProperty('--layout-width', '10px');
elements.forEach(item => item.clientWidth);`
      ),
      errors: [afterWrite('clientWidth', 'style.setProperty', 3, 4)]
    },
    {
      ...withElements(
        'should account for later iterations after explicit callback returns',
        `declare const elements: HTMLElement[];
elements.forEach(item => {
  console.log(item.getBoundingClientRect());
  if (!flag) return;
  item.hidden = flag;
  return;
});`
      ),
      errors: [afterWrite('getBoundingClientRect', 'hidden', 6, 4)]
    },
    {
      ...withElements(
        'should keep a write across a microtask and measure a destructuring assignment',
        `async function measure() {
  other.style.removeProperty('grid-template-columns');
  await Promise.resolve();
  let width: number;
  let color: string;
  ({ style: { color }, clientWidth: width } = other);
}`
      ),
      errors: [afterWrite('clientWidth', 'style.removeProperty', 3, 7)]
    },
    {
      ...withElements(
        'should record a write before an optional geometry call',
        `declare const target: Element | undefined;
element.textContent = 'new label';
target?.getBoundingClientRect();
other.offsetHeight;`
      ),
      errors: [
        afterWrite('getBoundingClientRect', 'textContent', 3, 4),
        afterWrite('offsetHeight', 'textContent', 3, 5)
      ]
    }
  ]
});
