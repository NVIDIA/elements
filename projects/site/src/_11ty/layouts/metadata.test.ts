import { readdir, readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, assert, describe, expect, it, vi } from 'vitest';

vi.stubEnv('ELEMENTS_SITE_URL', 'https://nvidia.github.io');
vi.stubEnv('PAGES_BASE_URL', '/elements/');

afterAll(() => {
  vi.unstubAllEnvs();
});

vi.mock('../../index.11tydata.js', () => ({
  siteData: {
    elements: [
      {
        name: 'nve-button',
        version: '1.2.3',
        manifest: {
          tagName: 'nve-button',
          description:
            'A button is a widget that enables users to trigger an action or event, such as submitting a form, opening a dialog, canceling an action, or performing a delete operation.'
        }
      },
      {
        name: 'nve-code-block',
        version: '1.2.3',
        manifest: {
          tagName: 'nve-code-block'
        }
      }
    ]
  }
}));

const {
  AUTHOR_CREDENTIALS,
  AUTHOR_ID,
  AUTHOR_NAME,
  AUTHOR_URL,
  renderJsonLd,
  resolvePageMeta,
  SOFTWARE_ID,
  WEBSITE_ID,
  SOCIAL_IMAGE_URL,
  SOCIAL_IMAGE_ALT
} = await import('./metadata.js');
const { renderBaseHead, renderBasePageHeader, renderDocsNav } = await import('./common.js');
const { render: renderPage } = await import('./page.11ty.js');

const SOFTWARE_DESCRIPTION =
  'NVIDIA Elements is a framework-agnostic Design System and UI Agent Harness for AI/ML Infrastructure, Robotics, and Autonomous Vehicles';
const ORGANIZATION_URL = 'https://www.nvidia.com/';
const MIN_PRIORITY_DESCRIPTION_LENGTH = 150;
const MAX_TITLE_LENGTH = 60;
const MAX_DESCRIPTION_LENGTH = 160;
const PRIORITY_DOC_ROUTES = [
  '/',
  '/docs/elements/',
  '/docs/cli/',
  '/docs/design-md/',
  '/docs/mcp/',
  '/docs/skills/',
  '/docs/integrations/',
  '/docs/foundations/',
  '/docs/patterns/',
  '/docs/markdown/',
  '/docs/monaco/input/'
];
const INDEXED_DESCRIPTION_ROUTES = [
  '/docs/patterns/authentication/',
  '/docs/elements/pagination/',
  '/docs/labs/layout/responsive/',
  '/docs/elements/menu/',
  '/docs/patterns/heatmap/',
  '/docs/elements/preferences-input/',
  '/docs/foundations/themes/layers/',
  '/docs/elements/resize-handle/',
  '/docs/labs/layout/responsive/viewport/',
  '/docs/elements/panel/'
];
const AUTHOR_SCHEMA = {
  '@id': AUTHOR_ID,
  '@type': 'Organization',
  name: AUTHOR_NAME,
  url: AUTHOR_URL,
  description: AUTHOR_CREDENTIALS,
  sameAs: ['https://github.com/NVIDIA/elements'],
  parentOrganization: { '@type': 'Organization', name: 'NVIDIA', url: ORGANIZATION_URL },
  knowsAbout: [
    'Web Components',
    'Design Systems',
    'UI Foundations',
    'UI Component Libraries',
    'AI/ML Interface Tooling'
  ]
};

interface JsonLdListItem {
  '@type': 'ListItem';
  position: number;
  name: string;
  item: string;
}

interface BreadcrumbList extends JsonLdNode {
  '@type': 'BreadcrumbList';
  itemListElement: JsonLdListItem[];
}

type JsonLdNode = Record<string, unknown>;

interface JsonLdGraph {
  '@graph': JsonLdNode[];
}

interface MetadataInput {
  title: string;
  description: string;
  canonicalUrl: string;
  ogImage: string;
  ogImageAlt?: string;
  url: string;
}

interface PageData {
  page: {
    url: string;
    date?: Date;
  };
  collections: {
    all: { url: string }[];
  };
  title?: string;
  description?: string;
  content?: string;
  dateModified?: Date | string;
  datePublished?: Date | string;
  tag?: string;
  tags?: string[];
  updateMonth?: string;
  videoPublishedAt?: string;
  videoDuration?: string;
  videoSummary?: string;
}

function createMeta(url: string, overrides: Partial<MetadataInput> = {}): MetadataInput {
  return {
    title: 'Test Page | NVIDIA Elements',
    description: 'Test description.',
    canonicalUrl: `https://nvidia.github.io/elements${url}`,
    ogImage: SOCIAL_IMAGE_URL,
    ogImageAlt: SOCIAL_IMAGE_ALT,
    url,
    ...overrides
  };
}

function createData(overrides: Partial<PageData> = {}): PageData {
  return {
    page: { url: '/' },
    collections: { all: [] },
    ...overrides
  };
}

function isBreadcrumbList(value: unknown): value is BreadcrumbList {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Record<string, unknown>;

  return candidate['@type'] === 'BreadcrumbList' && Array.isArray(candidate.itemListElement);
}

function isJsonLdGraph(value: unknown): value is JsonLdGraph {
  if (typeof value !== 'object' || value === null) return false;

  return Array.isArray((value as Record<string, unknown>)['@graph']);
}

function getBreadcrumbJsonLd(html: string): BreadcrumbList {
  const breadcrumb = getGraphJsonLd(html).find(isBreadcrumbList);

  if (breadcrumb) return breadcrumb;

  throw new TypeError('BreadcrumbList JSON-LD was not rendered.');
}

function getGraphJsonLd(html: string): JsonLdNode[] {
  const [script] = [
    ...html.matchAll(/<script type=(?:"application\/ld\+json"|application\/ld\+json)>(.+?)<\/script>/g)
  ];
  const graph = JSON.parse(script?.[1] ?? '{}') as unknown;

  if (isJsonLdGraph(graph)) return graph['@graph'];

  throw new TypeError('JSON-LD graph was not rendered.');
}

function getGraph(data: PageData, meta: MetadataInput): JsonLdNode[] {
  return getGraphJsonLd(renderJsonLd(data, meta));
}

function findNode(graph: JsonLdNode[], type: string): JsonLdNode | undefined {
  return graph.find(node => node['@type'] === type);
}

function isString(value: string | null): value is string {
  return value !== null;
}

function hasFrontMatterField(frontMatter: string, field: string) {
  return new RegExp(`^\\s*${field}\\s*:`, 'm').test(frontMatter);
}

function hasTrueFrontMatterField(frontMatter: string, field: string) {
  return new RegExp(`^\\s*${field}\\s*:\\s*true\\s*(?:#.*)?$`, 'm').test(frontMatter);
}

function getFrontMatter(content: string) {
  return content.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
}

function getDistRouteUrl(route: string) {
  const path = route === '/' ? 'index.html' : `${route.replace(/^\/|\/$/g, '')}/index.html`;

  return new URL(`../../../dist/${path}`, import.meta.url);
}

function getTitle(html: string) {
  return html.match(/<title(?:\s[^>]*)?>([^<]+)<\/title>/)?.[1] ?? '';
}

function getDescription(html: string) {
  return html.match(/<meta\s+name=(?:"description"|description)\s+content="([^"]+)"/)?.[1] ?? '';
}

async function getMarkdownFiles(dir: URL): Promise<URL[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nestedFiles = await Promise.all(
    entries.map(entry => {
      const path = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, dir);
      if (entry.isDirectory()) return getMarkdownFiles(path);
      return entry.name.endsWith('.md') ? [path] : [];
    })
  );

  return nestedFiles.flat();
}

describe('resolvePageMeta', () => {
  it('should use the dedicated social preview image by default', () => {
    const meta = resolvePageMeta({
      page: { url: '/' },
      title: 'NVIDIA Elements Design System for AI UI',
      description: 'Framework-agnostic Web Components for AI infrastructure UI.'
    });

    expect(meta).toMatchObject({
      title: 'NVIDIA Elements Design System for AI UI | NVIDIA Elements',
      canonicalUrl: 'https://nvidia.github.io/elements/',
      ogImage: SOCIAL_IMAGE_URL,
      ogImageAlt: SOCIAL_IMAGE_ALT
    });
  });

  it('should resolve canonical urls through the deployed site url', () => {
    const meta = resolvePageMeta({
      page: { url: '/elements/docs/api-design/composition/' },
      title: 'Composition',
      description: 'Composition guidance for NVIDIA Elements Web Components.'
    });

    expect(meta.canonicalUrl).toBe('https://nvidia.github.io/elements/docs/api-design/composition/');
  });

  it('should expand short routed titles with page context', () => {
    [
      {
        data: { page: { url: '/docs/elements/dot/' }, title: 'Dot' },
        title: 'Dot Web Component API Reference Guide | NVIDIA Elements'
      },
      {
        data: { page: { url: '/docs/elements/' }, title: 'Components' },
        title: 'NVIDIA Elements Components Catalog | NVIDIA Elements'
      },
      {
        data: { page: { url: '/docs/elements/dot/api/' }, title: 'Dot', isApiTab: true },
        title: 'Dot API Reference for Web Components | NVIDIA Elements'
      },
      {
        data: { page: { url: '/docs/elements/dot/examples/' }, title: 'Dot', isExamplesTab: true },
        title: 'Dot Examples and Code Samples | NVIDIA Elements'
      },
      {
        data: { page: { url: '/docs/integrations/go/' }, title: 'Go' },
        title: 'Go Integration Web Component Guide | NVIDIA Elements'
      },
      {
        data: { page: { url: '/docs/api-design/slots/' }, title: 'Slots' },
        title: 'Slots API Guide | NVIDIA Elements'
      },
      {
        data: { page: { url: '/docs/foundations/themes/' }, title: 'Themes' },
        title: 'Theme System Guide for Web Components | NVIDIA Elements'
      },
      {
        data: { page: { url: '/docs/foundations/themes/tokens/' }, title: 'Design Tokens' },
        title: 'Design Tokens for Web Components | NVIDIA Elements'
      },
      {
        data: { page: { url: '/starters/' }, title: 'Starters' },
        title: 'Starter Templates for Web Components | NVIDIA Elements'
      }
    ].forEach(({ data, title }) => {
      const meta = resolvePageMeta(data);

      expect(meta.title).toBe(title);
      expect(meta.title.length).toBeLessThanOrEqual(MAX_TITLE_LENGTH);
    });
  });

  it('should expand short descriptions with route context', () => {
    [
      {
        data: { page: { url: '/docs/elements/card/' }, title: 'Card', tag: 'nve-card' },
        text: 'production UI guidance'
      },
      {
        data: { page: { url: '/docs/api-design/styles/' }, title: 'Styles' },
        text: 'API design guidance'
      },
      {
        data: { page: { url: '/starters/' }, title: 'Starters' },
        text: 'starter templates'
      }
    ].forEach(({ data, text }) => {
      const meta = resolvePageMeta(data);

      expect(meta.description.length).toBeGreaterThanOrEqual(120);
      expect(meta.description.length).toBeLessThanOrEqual(MAX_DESCRIPTION_LENGTH);
      expect(meta.description).toContain(text);
    });
  });

  it('should preserve sufficiently long descriptions within seo range', () => {
    const description =
      'A complete NVIDIA Elements guide for Web Component integration, API design, accessibility, examples, and production interface implementation across apps.';
    const meta = resolvePageMeta({
      page: { url: '/docs/integrations/react/' },
      title: 'React',
      description
    });

    expect(meta.description).toBe(description);
  });

  it('should preserve authored descriptions regardless of length', () => {
    const shortDescription = 'CSS styling rules.';
    expect(
      resolvePageMeta({ page: { url: '/docs/api-design/styles/' }, title: 'Styles', description: shortDescription })
        .description
    ).toBe(shortDescription);

    const description =
      'A complete NVIDIA Elements guide for Web Component integration, API design, accessibility, examples, and production interface implementation across applications.';
    const meta = resolvePageMeta({
      page: { url: '/docs/integrations/react/' },
      title: 'React',
      description
    });

    expect(meta.description).toBe(description);
  });

  it('should shorten generated descriptions only at complete sentence endings', () => {
    const meta = resolvePageMeta({
      page: { url: '/docs/changelog/' },
      title: 'Changelog',
      changelog: { title: 'Test', description: 'Complete sentence. '.repeat(10) }
    });

    expect(meta.description).toBe(`Changelog for Test: ${'Complete sentence. '.repeat(7).trimEnd()}`);
  });

  it('should keep generated text when no complete sentence fits', () => {
    const meta = resolvePageMeta({
      page: { url: '/docs/elements/button/' },
      title: 'Button',
      tag: 'nve-button'
    });

    expect(meta.description).toContain('performing a delete operation.');
    expect(meta.description).not.toContain('performing a.');
  });
});

describe('renderBaseHead', () => {
  it('should use the monthly poster and video schema on release pages', () => {
    const data = createData({
      page: { url: '/docs/whats-new/08-2026/' },
      title: 'What’s new in NVIDIA Elements: August 2026',
      description: 'August release highlights.',
      tags: ['whats-new', 'updates'],
      updateMonth: '2026-08-01',
      videoPublishedAt: '2026-09-28',
      videoDuration: 'PT28S',
      videoSummary:
        'See the standard icon set, operational data formatting, media controls, and stronger template validation.'
    });
    const html = renderBaseHead(data);
    const graph = getGraphJsonLd(html);
    const article = findNode(graph, 'BlogPosting');
    const video = findNode(graph, 'VideoObject');

    expect(html).toContain(
      '<meta property="og:image" content="https://nvidia.github.io/elements/static/video/releases/08-2026.webp">'
    );
    expect(html).toContain(
      '<meta name="twitter:image" content="https://nvidia.github.io/elements/static/video/releases/08-2026.webp">'
    );
    expect(html).toContain('<meta property="og:image:width" content="1920">');
    expect(html).toContain('<meta property="og:image:type" content="image/webp">');
    expect(video).toMatchObject({
      '@id': 'https://nvidia.github.io/elements/docs/whats-new/08-2026/#video',
      name: 'August 2026 NVIDIA Elements release highlights',
      description:
        'See the standard icon set, operational data formatting, media controls, and stronger template validation.',
      thumbnailUrl: 'https://nvidia.github.io/elements/static/video/releases/08-2026.webp',
      uploadDate: '2026-09-28T00:00:00.000Z',
      duration: 'PT28S',
      contentUrl: 'https://nvidia.github.io/elements/static/video/releases/08-2026.webm'
    });
    assert.isDefined(article);
    assert.isDefined(video);
    expect(article.video).toEqual({ '@id': video['@id'] });
  });

  it('should emit Open Graph and Twitter card metadata', () => {
    const data = {
      page: { url: '/' },
      collections: { all: [] },
      title: 'Test Page',
      description: 'Test description.'
    };
    const description = resolvePageMeta(data).description;
    const html = renderBaseHead(data);

    expect(html).toContain(`<meta property="og:image" content="${SOCIAL_IMAGE_URL}">`);
    expect(html).toContain(`<meta property="og:image:alt" content="${SOCIAL_IMAGE_ALT}">`);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).toContain('<meta name="twitter:title" content="Test Page | NVIDIA Elements">');
    expect(html).toContain(`<meta name="twitter:description" content="${description}">`);
    expect(html).toContain(`<meta name="twitter:image" content="${SOCIAL_IMAGE_URL}">`);
    expect(html).toContain(`<meta name="twitter:image:alt" content="${SOCIAL_IMAGE_ALT}">`);
    expect(html).toContain(`<meta name="author" content="${AUTHOR_NAME}">`);
  });

  it('should expose agent context files for html discovery', () => {
    const html = renderBaseHead({
      page: { url: '/' },
      collections: { all: [] },
      title: 'Test Page',
      description: 'Test description.'
    });

    expect(html).toContain(
      '<link rel="alternate" type="text/plain" title="llms.txt" href="https://nvidia.github.io/elements/llms.txt">'
    );
  });

  it('should expose a page-specific Markdown alternate', () => {
    const html = renderBaseHead({
      page: { url: '/docs/design-md/' },
      collections: { all: [] },
      title: 'NVIDIA DESIGN.md for AI Agents',
      description: 'Official design system file.',
      alternateMarkdown: '/DESIGN.md'
    });

    expect(html).toContain(
      '<link rel="alternate" type="text/markdown" title="Markdown version" href="https://nvidia.github.io/elements/DESIGN.md">'
    );
  });

  it('should expose RSS and Atom update feeds for html discovery', () => {
    const html = renderBaseHead({
      page: { url: '/' },
      collections: { all: [] },
      title: 'Test Page',
      description: 'Test description.'
    });

    expect(html).toContain(
      '<link rel="alternate" type="application/rss+xml" title="NVIDIA Elements Updates (RSS)" href="https://nvidia.github.io/elements/feed.xml">'
    );
    expect(html).toContain(
      '<link rel="alternate" type="application/atom+xml" title="NVIDIA Elements Updates (Atom)" href="https://nvidia.github.io/elements/atom.xml">'
    );
  });
});

describe('renderBasePageHeader', () => {
  it('should link the basic page header to the catalog and retain the home link', () => {
    const html = renderPage(createData({ page: { url: '/docs/metrics/bundle-explorer-report/' }, content: '' }));

    expect(html).toContain('<nve-button container="flat"><a href="/docs/elements/">Catalog</a></nve-button>');
    expect(html).toContain('<a slot="prefix" href="/">NVIDIA Elements</a>');
  });

  it.each([
    { url: '/', catalog: false, starters: false },
    { url: '/docs/elements/', catalog: true, starters: false },
    { url: '/docs/elements/button/', catalog: true, starters: false },
    { url: '/docs/elements/button/api/', catalog: true, starters: false },
    { url: '/docs/elements/button/examples/', catalog: true, starters: false },
    { url: '/docs/code/codeblock/', catalog: true, starters: false },
    { url: '/docs/markdown/', catalog: true, starters: false },
    { url: '/docs/media/controller/api/', catalog: true, starters: false },
    { url: '/docs/monaco/input/examples/', catalog: true, starters: false },
    { url: '/docs/viewport/', catalog: true, starters: false },
    { url: '/docs/integrations/', catalog: false, starters: true },
    { url: '/docs/integrations/react/', catalog: false, starters: true },
    { url: '/docs/cli/', catalog: false, starters: false },
    { url: '/docs/foundations/', catalog: false, starters: false },
    { url: '/docs/about/support/', catalog: false, starters: false }
  ])('should link to the catalog and select the current header section on $url', ({ url, catalog, starters }) => {
    const html = renderBasePageHeader({ page: { url } });
    const elementsButton = html.match(/<nve-button([^>]*)><a href="([^"]+)">Elements<\/a>/);
    const integrationsButton = html.match(/<nve-button([^>]*)><a href="([^"]+)">Integrations<\/a>/);

    expect(elementsButton?.[2]).toBe('/docs/elements/');
    expect(elementsButton?.[1].includes('selected')).toBe(catalog);
    expect(integrationsButton?.[2]).toBe('/docs/integrations/');
    expect(integrationsButton?.[1].includes('selected')).toBe(starters);
    expect(html).toContain('<a slot="prefix" href="/">NVIDIA Elements</a>');
  });
});

describe('renderDocsNav', () => {
  it.each([
    { url: '/examples/', internal: true, allExamples: true, button: false },
    { url: '/examples/button/', internal: false, allExamples: false, button: false },
    { url: '/docs/elements/button/examples/', internal: false, allExamples: false, button: true },
    { url: '/docs/api-design/', internal: true, allExamples: false, button: false },
    { url: '/docs/internal/guidelines/testing/', internal: true, allExamples: false, button: false },
    { url: '/', internal: false, allExamples: false, button: false }
  ])('should expand and select the current navigation section on $url', ({ url, internal, allExamples, button }) => {
    const html = renderDocsNav({ page: { url } });
    const internalNode = html.match(/<nve-tree-node([^>]*)>\s*<a href="\/docs\/api-design\/">Internal<\/a>/);
    const allExamplesNode = html.match(/<nve-tree-node([^>]*)><a href="\/examples\/">All Examples<\/a>/);
    const buttonNode = html.match(/<nve-tree-node([^>]*)><a href="\/docs\/elements\/button\/">Button<\/a>/);

    expect(internalNode?.[1].includes('expanded')).toBe(internal);
    expect(allExamplesNode?.[1].includes('highlighted')).toBe(false);
    expect(allExamplesNode?.[1].includes('selected')).toBe(allExamples);
    expect(buttonNode?.[1].includes('selected')).toBe(button);
  });

  it.each(
    [
      '/docs/viewport/',
      '/docs/viewport/detailset/',
      '/docs/viewport/gridlines/',
      '/docs/viewport/minimap/',
      '/docs/viewport/zoom-range/'
    ].flatMap(component => ['', 'api/', 'examples/'].map(tab => `${component}${tab}`))
  )('should keep the elements and viewport groups expanded on %s', url => {
    const html = renderDocsNav({ page: { url } });

    expect(html).toMatch(/<nve-tree-node expanded\s*>\s*<a href="\/docs\/elements\/">Elements<\/a>/);
    expect(html).toMatch(/<nve-tree-node expanded\s*>\s*<a href="\/docs\/viewport\/">Viewport<\/a>/);
  });

  it('should select zoom range navigation on its overview, API, and examples tabs', () => {
    for (const tab of ['', 'api/', 'examples/']) {
      const html = renderDocsNav({ page: { url: `/docs/viewport/zoom-range/${tab}` } });

      expect(html).toContain(
        '<nve-tree-node selected><a href="/docs/viewport/zoom-range/">Zoom Range</a></nve-tree-node>'
      );
    }
  });

  it('should group detail under detailset navigation on each component tab', () => {
    for (const tab of ['', 'api/', 'examples/']) {
      const html = renderDocsNav({ page: { url: `/docs/viewport/detailset/${tab}` } });
      expect(html).toContain(
        '<nve-tree-node selected><a href="/docs/viewport/detailset/">Detailset</a></nve-tree-node>'
      );
      expect(html).not.toContain('href="/docs/viewport/detail/"');
    }
  });

  it('should expose DESIGN.md in foundations navigation', () => {
    const html = renderDocsNav({ page: { url: '/docs/design-md/' } });

    expect(html).toContain('<nve-tree-node selected><a href="/docs/design-md/">DESIGN.md</a></nve-tree-node>');
  });

  it('should link the elements section label to the component catalog', () => {
    const html = renderDocsNav({ page: { url: '/docs/elements/' } });

    expect(html).toMatch(/<nve-tree-node expanded\s*>\s*<a href="\/docs\/elements\/">Elements<\/a>/);
    expect(html).toContain('<nve-tree-node selected><a href="/docs/elements/">Overview</a></nve-tree-node>');
    expect(html).not.toContain('<a href="/docs/elements/accordion/">Elements</a>');
  });
});

describe('renderJsonLd', () => {
  it('should emit APIReference for component pages', () => {
    const graph = getGraph(createData({ tag: 'nve-button' }), createMeta('/docs/elements/button/'));
    const article = findNode(graph, 'APIReference');

    expect(article).toMatchObject({
      headline: 'Test Page | NVIDIA Elements',
      description: 'Test description.',
      url: 'https://nvidia.github.io/elements/docs/elements/button/',
      mainEntityOfPage: 'https://nvidia.github.io/elements/docs/elements/button/',
      inLanguage: 'en',
      image: SOCIAL_IMAGE_URL,
      programmingModel: 'Web Components',
      targetPlatform: 'Web',
      publisher: { '@type': 'Organization', name: 'NVIDIA', url: ORGANIZATION_URL },
      author: AUTHOR_SCHEMA,
      about: { '@id': SOFTWARE_ID }
    });
  });

  it('should include one site-level SoftwareApplication on the root page', () => {
    const graph = getGraph(
      createData(),
      createMeta('/', {
        description: 'Get started with NVIDIA Elements.'
      })
    );
    const softwareNodes = graph.filter(node => node['@type'] === 'SoftwareApplication');

    expect(softwareNodes).toHaveLength(1);
    expect(softwareNodes[0]).toEqual({
      '@id': SOFTWARE_ID,
      '@type': 'SoftwareApplication',
      name: 'NVIDIA Elements',
      description: SOFTWARE_DESCRIPTION,
      url: 'https://nvidia.github.io/elements/',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Any',
      runtimePlatform: 'Web',
      softwareHelp: 'https://nvidia.github.io/elements/'
    });
  });

  it('should include one site-level WebSite on the root page', () => {
    const graph = getGraph(
      createData(),
      createMeta('/', {
        description: 'Get started with NVIDIA Elements.'
      })
    );
    const websiteNodes = graph.filter(node => node['@type'] === 'WebSite');

    expect(websiteNodes).toHaveLength(1);
    expect(websiteNodes[0]).toEqual({
      '@id': WEBSITE_ID,
      '@type': 'WebSite',
      url: 'https://nvidia.github.io/elements/',
      name: 'NVIDIA Elements',
      description: 'Get started with NVIDIA Elements.',
      publisher: { '@type': 'Organization', name: 'NVIDIA', url: ORGANIZATION_URL },
      inLanguage: 'en'
    });
  });

  it('should emit SoftwareSourceCode for code example pages', () => {
    const graph = getGraph(
      createData({
        tag: 'nve-code-block',
        content: '<nve-code-block language="typescript"><template>const value = true;</template></nve-code-block>'
      }),
      createMeta('/docs/code/codeblock/')
    );
    const sourceCode = findNode(graph, 'SoftwareSourceCode');

    expect(sourceCode).toMatchObject({
      '@id': 'https://nvidia.github.io/elements/docs/code/codeblock/#source-code',
      name: 'Test Page | NVIDIA Elements',
      description: 'Test description.',
      url: 'https://nvidia.github.io/elements/docs/code/codeblock/',
      codeSampleType: 'code snippet',
      programmingLanguage: 'TypeScript',
      runtimePlatform: 'Web',
      targetProduct: {
        '@id': SOFTWARE_ID,
        '@type': 'SoftwareApplication',
        name: 'NVIDIA Elements',
        description: SOFTWARE_DESCRIPTION,
        url: 'https://nvidia.github.io/elements/',
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Any',
        runtimePlatform: 'Web',
        softwareHelp: 'https://nvidia.github.io/elements/'
      }
    });
    expect(findNode(graph, 'APIReference')?.hasPart).toEqual({
      '@id': 'https://nvidia.github.io/elements/docs/code/codeblock/#source-code'
    });
  });

  it('should emit complete target product metadata on code docs pages', () => {
    const graph = getGraph(createData({ content: '```shell\nnve project.setup\n```' }), createMeta('/docs/mcp/'));
    const sourceCode = findNode(graph, 'SoftwareSourceCode');

    expect(sourceCode?.['targetProduct']).toMatchObject({
      '@id': SOFTWARE_ID,
      '@type': 'SoftwareApplication',
      name: 'NVIDIA Elements',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Any'
    });
  });

  it('should not emit SoftwareSourceCode for prose-only docs pages', () => {
    const graph = getGraph(
      createData({ content: '<p>Accessibility documentation.</p>' }),
      createMeta('/docs/about/accessibility/')
    );

    expect(findNode(graph, 'SoftwareSourceCode')).toBeUndefined();
  });

  it('should emit CollectionPage for the component catalog', () => {
    const graph = getGraph(createData(), createMeta('/docs/elements/'));
    const article = findNode(graph, 'CollectionPage');

    expect(article).toMatchObject({
      headline: 'Test Page | NVIDIA Elements',
      url: 'https://nvidia.github.io/elements/docs/elements/',
      mainEntityOfPage: 'https://nvidia.github.io/elements/docs/elements/',
      about: { '@id': SOFTWARE_ID }
    });
    expect(findNode(graph, 'APIReference')).toBeUndefined();
  });

  it('should emit valid JSON-LD', () => {
    const graph = getGraph(createData({ content: '```shell\nnve project.setup\n```' }), createMeta('/docs/cli/'));

    expect(graph).toEqual(expect.any(Array));
  });

  it('should emit native binary runtime platform for cli and mcp pages', () => {
    ['/docs/cli/', '/docs/mcp/'].forEach(url => {
      const graph = getGraph(createData({ content: '```shell\nnve project.setup\n```' }), createMeta(url));
      const sourceCode = findNode(graph, 'SoftwareSourceCode');

      expect(sourceCode).toMatchObject({
        runtimePlatform: 'Native binary'
      });
    });
  });

  it('should not emit component metadata for non-component API reference pages', () => {
    const graph = getGraph(createData({ content: '```shell\nnve project.setup\n```' }), createMeta('/docs/cli/'));
    const article = findNode(graph, 'APIReference');

    expect(article).not.toHaveProperty('programmingModel');
    expect(article).not.toHaveProperty('assemblyVersion');
  });

  it('should not emit dates from page build timestamps', () => {
    const graph = getGraph(
      createData({
        page: {
          date: new Date('2026-05-19T00:00:00.000Z'),
          url: '/docs/about/support/'
        }
      }),
      createMeta('/docs/about/support/')
    );
    const article = findNode(graph, 'TechArticle');

    expect(article).not.toHaveProperty('datePublished');
    expect(article).not.toHaveProperty('dateModified');
  });

  it('should emit update posts as dated BlogPosting schema', () => {
    const graph = getGraph(
      createData({
        dateModified: '2026-07-24',
        datePublished: '2026-07-22',
        tags: ['whats-new', 'updates']
      }),
      createMeta('/docs/whats-new/06-2026/')
    );
    const article = findNode(graph, 'BlogPosting');

    expect(article).toMatchObject({
      dateModified: '2026-07-24T00:00:00.000Z',
      datePublished: '2026-07-22T00:00:00.000Z',
      headline: 'Test Page | NVIDIA Elements',
      mainEntityOfPage: 'https://nvidia.github.io/elements/docs/whats-new/06-2026/'
    });
    expect(findNode(graph, 'TechArticle')).toBeUndefined();
  });

  it('should omit non-generated breadcrumb pages from structured data', () => {
    const html = renderJsonLd(
      {
        page: { url: '/docs/api-design/composition/', date: new Date('2026-05-17T00:00:00.000Z') },
        collections: {
          all: [{ url: '/' }, { url: '/docs/api-design/' }, { url: '/docs/api-design/composition/' }]
        }
      },
      {
        title: 'Composition | NVIDIA Elements',
        description: 'Composition guidelines for NVIDIA Elements.',
        canonicalUrl: 'https://nvidia.github.io/elements/docs/api-design/composition/',
        ogImage: 'https://nvidia.github.io/elements/favicon.svg',
        url: '/docs/api-design/composition/'
      }
    );

    const breadcrumb = getBreadcrumbJsonLd(html);

    expect(breadcrumb.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://nvidia.github.io/elements/' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'API Design',
        item: 'https://nvidia.github.io/elements/docs/api-design/'
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: 'Composition',
        item: 'https://nvidia.github.io/elements/docs/api-design/composition/'
      }
    ]);
  });

  it('should include generated breadcrumb section pages', () => {
    const html = renderJsonLd(
      {
        page: { url: '/docs/api-design/composition/', date: new Date('2026-05-17T00:00:00.000Z') },
        collections: {
          all: [{ url: '/' }, { url: '/docs/' }, { url: '/docs/api-design/' }, { url: '/docs/api-design/composition/' }]
        }
      },
      {
        title: 'Composition | NVIDIA Elements',
        description: 'Composition guidelines for NVIDIA Elements.',
        canonicalUrl: 'https://nvidia.github.io/elements/docs/api-design/composition/',
        ogImage: 'https://nvidia.github.io/elements/favicon.svg',
        url: '/docs/api-design/composition/'
      }
    );

    const breadcrumb = getBreadcrumbJsonLd(html);

    expect(breadcrumb.itemListElement.map(item => item.name)).toEqual(['Home', 'Docs', 'API Design', 'Composition']);
    expect(breadcrumb.itemListElement.map(item => item.position)).toEqual([1, 2, 3, 4]);
    expect(breadcrumb.itemListElement.every(item => item.item)).toBe(true);
  });

  it('should resolve breadcrumb urls through the deployed site url', () => {
    const meta = resolvePageMeta({
      page: { url: '/elements/docs/api-design/composition/' },
      title: 'Composition',
      description: 'Composition guidance for NVIDIA Elements Web Components.'
    });
    const html = renderJsonLd(
      {
        page: { url: meta.url },
        collections: {
          all: [{ url: '/' }, { url: '/elements/docs/api-design/' }, { url: meta.url }]
        }
      },
      meta
    );

    const breadcrumb = getBreadcrumbJsonLd(html);

    expect(breadcrumb.itemListElement.map(item => item.item)).toEqual([
      'https://nvidia.github.io/elements/',
      'https://nvidia.github.io/elements/docs/api-design/',
      meta.canonicalUrl
    ]);
  });
});

describe('docs metadata policy', () => {
  it('should read descriptions from minified meta tags', () => {
    const description = 'A minified description.';

    expect(getDescription(`<meta name=description content="${description}">`)).toBe(description);
  });

  it('should emit unique titles for priority docs routes', async () => {
    const titles = await Promise.all(
      PRIORITY_DOC_ROUTES.map(async route => {
        const html = await readFile(getDistRouteUrl(route), 'utf8');

        return [route, getTitle(html)] as const;
      })
    );
    const duplicates = titles.filter(([, title], index) => titles.findIndex(([, value]) => value === title) !== index);

    expect(titles.every(([, title]) => title.endsWith(' | NVIDIA Elements'))).toBe(true);
    expect(duplicates).toEqual([]);
  });

  it('should emit descriptions for priority docs routes', async () => {
    const shortDescriptions = (
      await Promise.all(
        PRIORITY_DOC_ROUTES.map(async route => {
          const html = await readFile(getDistRouteUrl(route), 'utf8');
          const description = getDescription(html);

          if (description.length > 0) return null;

          return `${route}: ${description.length}`;
        })
      )
    ).filter(isString);

    expect(shortDescriptions).toEqual([]);
  });

  it('should emit complete homepage and Button descriptions in HTML, Open Graph, and JSON-LD', async () => {
    const homeDescription =
      'NVIDIA Elements Design System: framework-agnostic Web Components, design tokens, CLI, MCP, skills, and lint tooling for AI infrastructure, robotics, and autonomous vehicle UI.';
    const buttonDescription =
      'A button is a widget that enables users to trigger an action or event, such as submitting a form, opening a dialog, canceling an action, or performing a delete operation.';
    const pages = [
      { route: '/', description: homeDescription },
      { route: '/docs/elements/button/', description: buttonDescription },
      { route: '/docs/elements/button/api/', description: buttonDescription },
      { route: '/docs/elements/button/examples/', description: buttonDescription }
    ];

    for (const { route, description } of pages) {
      const html = await readFile(getDistRouteUrl(route), 'utf8');

      expect(getDescription(html)).toBe(description);
      expect(html).toContain(`property=og:description content="${description}"`);
      expect(getGraphJsonLd(html)[0]?.description).toBe(description);
      if (route === '/') expect(findNode(getGraphJsonLd(html), 'WebSite')?.description).toBe(description);
    }
  });

  it('should emit search descriptions in range for indexed docs routes', async () => {
    const invalidDescriptions = (
      await Promise.all(
        INDEXED_DESCRIPTION_ROUTES.map(async route => {
          const html = await readFile(getDistRouteUrl(route), 'utf8');
          const description = getDescription(html);

          if (description.length >= MIN_PRIORITY_DESCRIPTION_LENGTH && description.length <= MAX_DESCRIPTION_LENGTH) {
            return null;
          }

          return `${route}: ${description.length}`;
        })
      )
    ).filter(isString);

    expect(invalidDescriptions).toEqual([]);
  });

  it('should require explicit descriptions on published non-component docs pages', async () => {
    const docsDirectory = new URL('../../docs/', import.meta.url);
    const files = await getMarkdownFiles(docsDirectory);
    const missingDescriptions = (
      await Promise.all(
        files.map(async file => {
          const content = await readFile(file, 'utf8');
          const frontMatter = getFrontMatter(content);
          const isComponentPage = hasFrontMatterField(frontMatter, 'tag');
          const isNoindex = hasTrueFrontMatterField(frontMatter, 'noindex');
          const hasDescription = hasFrontMatterField(frontMatter, 'description');

          if (isComponentPage || isNoindex || hasDescription) return null;

          return relative(process.cwd(), fileURLToPath(file));
        })
      )
    ).filter(isString);

    expect(missingDescriptions).toEqual([]);
  });

  it('should require descriptions when noindex is false', () => {
    const frontMatter = ['title: Visible Page', 'noindex: false'].join('\n');
    const isComponentPage = hasFrontMatterField(frontMatter, 'tag');
    const isNoindex = hasTrueFrontMatterField(frontMatter, 'noindex');
    const hasDescription = hasFrontMatterField(frontMatter, 'description');

    expect(isComponentPage || isNoindex || hasDescription).toBe(false);
  });
});
