import markdownIt from 'markdown-it';
import { parseFragment } from 'parse5';

import { siteData } from '../../index.11tydata.js';
import markdown from '../libraries/markdown.js';
import { ELEMENTS_REPO_BASE_URL } from '../utils/env.js';
import { getSiteUrl } from '../utils/site-url.js';
import { replaceTextRanges } from '../utils/string.js';

const md = markdownIt();
const { examples } = siteData;
const NVIDIA_URL = 'https://www.nvidia.com/';
const REPOSITORY_URL = ELEMENTS_REPO_BASE_URL.replace(/\/+$/, '');

/**
 * Shortcode for embedding component examples
 * Supports both inline and iframe rendering modes
 * @param {string} ref - The component tag name or example path
 * @param {string} exampleName - The name of the example to display
 * @param {Object|string} userConfig - Configuration options for the example display
 * @returns {Promise<string>} HTML string containing the embedded example
 */
export async function exampleShortcode(
  ref,
  exampleName,
  userConfig = { inline: true, height: '95%', resizable: true, summary: true, align: 'start', layer: 'canvas' }
) {
  const example = findExample(ref, exampleName);

  // Return early if no example is found
  if (!example) {
    return '';
  }

  const defaultConfig = {
    inline: true,
    resizable: true,
    summary: true,
    align: 'start',
    layer: 'canvas',
    editAction: false
  };
  const config =
    typeof userConfig === 'string'
      ? { ...defaultConfig, ...JSON.parse(userConfig) }
      : { ...defaultConfig, ...userConfig };

  const canvasId = `${ref.replaceAll('/', '-').replaceAll('.', '-').replaceAll('@', '')}_${example.id}`;

  const editButton =
    example && config.editAction
      ? `<nve-button container="flat" slot="suffix"><a href="?edit=true&example=${example.id
          .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
          .replace(/\s+/g, '-')
          .toLowerCase()}">Edit Example</a></nve-button>`
      : '';

  const templateContent = example.template;
  const sourceContent = md.utils.escapeHtml(templateContent).replaceAll('\r', '&#13;').replaceAll('\n', '&#10;');
  const inlineContent = prepareInlineExample(templateContent);
  const reload = globalThis.process.env.ELEVENTY_RUN_MODE === 'serve' ? reloadScript(example, canvasId) : '';
  const inlineTemplate = /* html */ `<div id="${canvasId}_content">${inlineContent}</div>${reload}`;
  const iframeTemplate = /* html */ `<iframe loading="lazy" src="/examples/${example?.permalink}index.html" style="height: 100%; width: 100%; border: none;"></iframe>`;
  const template = config.inline ? inlineTemplate : iframeTemplate;
  const summary = example.description || example.summary || '';
  const formattedSummary = config.summary
    ? markdown.render(summary).replace('nve-text', 'class="example-shortcode-summary" nve-text')
    : '';
  const pageUrl = typeof config.pageUrl === 'string' ? config.pageUrl : this?.page?.url;
  const structuredData = getExampleStructuredData(example, templateContent, summary, canvasId, pageUrl);

  // static canvas is used to ensure what is rendered is local sourced and not from the remote esm.sh
  // replace all double newlines with single newlines to prevent markdown from processing HTML content
  // https://github.com/markdown-it/markdown-it/issues/1056
  // https://spec.commonmark.org/0.31.2/#html-blocks
  return example
    ? /* html */ `
<div class="example-shortcode" nve-layout="column gap:sm">
<script type="application/ld+json">${jsonLdEncode(structuredData)}</script>
${formattedSummary}
<nvd-canvas id="${canvasId}" aria-label="example '${md.utils.escapeHtml(example.name)}'" data-pagefind-ignore="all" style="--overflow: ${config.resizable ? 'auto' : 'visible'}; --height: ${config.height};" align="${config.align}" layer="${config.layer}">
  <pre aria-hidden="true"><code>${sourceContent}</code></pre>${template}${editButton}
</nvd-canvas>
</div>`
        .trim()
        .replace(/\n\n/g, '\n')
    : '';
}

// Preserve textarea values while keeping blank lines from ending the surrounding Markdown HTML block.
function prepareInlineExample(content) {
  const replacements = [];

  function visit(node) {
    if (node.tagName === 'textarea') {
      const location = node.sourceCodeLocation;
      if (location?.startTag && location?.endTag) {
        const start = location.startTag.endOffset;
        const end = location.endTag.startOffset;
        // Normalize literal line endings as HTML parsing would before encoding them.
        const value = content.slice(start, end).replace(/\r\n?/g, '\n').replaceAll('\n', '&#10;');
        replacements.push({ start, end, value });
      }
      return;
    }
    for (const child of node.childNodes ?? []) visit(child);
    if (node.tagName === 'template') visit(node.content);
  }

  visit(parseFragment(content, { sourceCodeLocationInfo: true }));

  return replaceTextRanges(content, replacements);
}

function getExampleStructuredData(example, templateContent, summary, canvasId, pageUrl) {
  const siteUrl = getSiteUrl('/');
  const canonicalPageUrl = pageUrl ? getSiteUrl(pageUrl) : null;
  const canonicalExampleUrl = canonicalPageUrl ? `${canonicalPageUrl}#${canvasId}` : null;
  const subjectName = example.example || example.element || 'NVIDIA Elements';
  const keywords = [...new Set([subjectName, ...(example.tags ?? [])].filter(Boolean))];

  return {
    '@context': 'https://schema.org',
    ...(canonicalExampleUrl ? { '@id': canonicalExampleUrl } : {}),
    '@type': 'SoftwareSourceCode',
    identifier: example.id,
    name: `NVIDIA Elements | ${subjectName} | ${example.name}`,
    ...(summary ? { description: summary } : {}),
    ...(canonicalExampleUrl
      ? {
          url: canonicalExampleUrl,
          isPartOf: { '@id': canonicalPageUrl }
        }
      : {}),
    about: {
      '@type': 'Thing',
      name: subjectName
    },
    author: {
      '@id': `${siteUrl}#author`,
      '@type': 'Organization',
      name: 'NVIDIA Elements Team',
      url: siteUrl
    },
    publisher: {
      '@type': 'Organization',
      name: 'NVIDIA',
      url: NVIDIA_URL
    },
    codeRepository: REPOSITORY_URL,
    license: `${REPOSITORY_URL}/blob/main/LICENSE`,
    programmingLanguage: {
      '@type': 'ComputerLanguage',
      name: 'HTML',
      url: 'https://html.spec.whatwg.org/'
    },
    runtimePlatform: 'Web browser',
    codeSampleType: example.tags?.includes('template') ? 'template' : 'code snippet',
    encodingFormat: 'text/html',
    keywords,
    targetProduct: {
      '@id': `${siteUrl}#software`,
      '@type': 'SoftwareApplication',
      name: 'NVIDIA Elements',
      url: siteUrl
    },
    ...(example.deprecated ? { creativeWorkStatus: 'Deprecated' } : {}),
    text: templateContent
  };
}

function jsonLdEncode(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

export async function exampleTagsShortcode(ref, exampleName) {
  const example = findExample(ref, exampleName);
  const tagStatus = {
    pattern: 'blue-cobalt',
    performance: 'gree-grass',
    'test-case': 'yellow-amber',
    deprecated: 'yellow-amber',
    'anti-pattern': 'red-cardinal'
  };

  if (!example) {
    throw new Error(`Example not found: ${ref} ${exampleName}`);
  }

  return /* html */ `<div nve-layout="row gap:xs align:wrap">${example.tags.map(tag => /* html */ `<nve-tag readonly color="${tagStatus[tag]}">${tag}</nve-tag>`).join('')}</div>`;
}

/**
 * This function creates a development reload script for example shortcodes.
 * 11ty will not incrementally rebuild the pages when in dev mode.
 *
 * To bypass rebuilding the entire site with any example change we create a
 * dependency on the *.examples.json file of the given example so vite will rebuild
 * the JS and reload the page when in dev mode.
 *
 * Since 11ty will not rebuild the page static content we take the example content
 * and replace it with the new content from the newly built files from vite.
 */
function reloadScript(example, canvasId) {
  return /* html */ `
<script type="module">
  import examples from '${example.entrypoint}' with { type: 'json' };
  const rawTemplate = examples?.items?.find(s => s.id === '${example.id}')?.template ?? '';
  const container = document.querySelector('#${canvasId}_content:not(:has(iframe))');
  if (container) {
    /* Parse once, then recreate scripts separately so they execute. */
    ${rewriteDevImports.toString()}
    const parser = new DOMParser();
    const doc = parser.parseFromString('<body>' + rawTemplate + '</body>', 'text/html');
    const scripts = doc.querySelectorAll('script');
    scripts.forEach(script => script.remove());
    container.replaceChildren(...doc.body.childNodes);
    const canvas = container.closest('nvd-canvas');
    if (canvas) canvas.source = rawTemplate;
    scripts.forEach(oldScript => {
      const newScript = document.createElement('script');
      [...oldScript.attributes].forEach(attr => newScript.setAttribute(attr.name, attr.value));
      newScript.textContent = rewriteDevImports(oldScript);
      container.appendChild(newScript);
    });
  }
</script>`.replace(/\n\n/g, '\n');
}

export function rewriteDevImports(script) {
  if (script.type.toLowerCase() !== 'module') return script.textContent;

  return script.textContent.replace(
    /(\bfrom\s+|\bimport\s+)(['"])((?![./]|[a-zA-Z][a-zA-Z\d+.-]*:)[^'"]+)\2/g,
    (_match, prefix, quote, specifier) => `${prefix}${quote}/@id/${specifier}${quote}`
  );
}

function findExample(ref, exampleName) {
  const example = ref.includes('.examples.json')
    ? examples.find(s => s.entrypoint?.includes(ref) && s.name === exampleName)
    : examples.find(s => s.element === ref && s.name === exampleName);

  if (!example) {
    throw new Error(`Example not found: ${ref} ${exampleName}`);
  }

  return example;
}
