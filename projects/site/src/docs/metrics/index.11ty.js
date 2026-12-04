// @ts-check

import { ReleasesService, TestsService, ApiService, AdoptionService } from '@internals/metadata';
import { getTotalTests } from '../../_11ty/utils/metrics.js';

export const data = {
  title: 'Metrics',
  description: 'NVIDIA Elements quality metrics for tests, coverage, bundle size, and API status.',
  layout: 'docs.11ty.js'
};

const releases = await ReleasesService.getData();
const testMetrics = await TestsService.getData();
const apiMetrics = await ApiService.getData();
const adoption = await AdoptionService.getData();

const releasesReportDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'long' }).format(
  new Date(releases.created)
);

const elementTotal = apiMetrics.data.elements.length;

const totalTests = getTotalTests(testMetrics.projects);

const charts = [
  {
    id: 'total-releases',
    title: `${releases.data.length.toLocaleString()} Total Cumulative Releases`,
    description: 'Weekly cumulative automated releases across all packages.'
  },
  {
    id: 'elements-growth',
    title: `${elementTotal.toLocaleString()} Total Cumulative Elements`,
    description: "Total number of elements available over the library's version history."
  },
  {
    id: 'release-type-distribution',
    title: 'Release Distribution',
    description: 'Weekly distribution of semantic release types across all packages.'
  },
  {
    id: 'adoption-downloads',
    title: 'Package Downloads Trend',
    description: 'Stacked daily npm download requests by package over the last month.'
  },
  {
    id: 'component-complexity-score',
    title: 'Component Complexity Score',
    description: 'Bundle size (KB) vs complexity (branches), colored by test coverage.',
    legend: /* html */ `
      <div nve-layout="row gap:xs align:wrap" nve-text="body muted sm">
        <span nve-layout="row gap:xs"><nve-dot style="--background: var(--nve-sys-visualization-categorical-grass)"></nve-dot> ≥95% coverage</span>
        <span nve-layout="row gap:xs"><nve-dot style="--background: var(--nve-sys-visualization-categorical-cyan)"></nve-dot> ≥90% coverage</span>
        <span nve-layout="row gap:xs"><nve-dot style="--background: var(--nve-sys-visualization-categorical-amber)"></nve-dot> ≥85% coverage</span>
        <span nve-layout="row gap:xs"><nve-dot style="--background: var(--nve-sys-visualization-categorical-red)"></nve-dot> &lt;85% coverage</span>
      </div>`
  },
  {
    id: 'test-distribution',
    title: `${totalTests.toLocaleString()} Tests and Type Distribution`,
    description: 'Distribution of test types across all projects.'
  },
  {
    id: 'adoption-release-overlay',
    title: 'Release to Adoption Overlay',
    description: 'npm and CDN activity with npm publish markers in the same window.'
  },
  {
    id: 'adoption-cdn-version',
    title: 'CDN Version Adoption',
    description: 'Latest, leading non-latest, and other jsDelivr request share by package.'
  },
  {
    id: 'adoption-channel-mix',
    title: 'npm vs CDN Channel Mix',
    description: 'Build-time package downloads compared with browser CDN requests.'
  },
  {
    id: 'adoption-github-interest',
    title: 'GitHub Interest Momentum',
    description: 'Public stargazer growth from GitHub API timestamps.',
    emptyMessage: adoption.github.stargazers.length === 0 ? 'GitHub star history is unavailable.' : undefined
  }
];

/** @param {number} value */
function formatNumber(value) {
  return value.toLocaleString();
}

/** @param {string | null} value */
function formatDate(value) {
  return value ? new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(new Date(value)) : 'Unavailable';
}

/** @param {number} value */
function formatPercent(value) {
  return `${value.toFixed(1)}%`;
}

/** @param {string} packageName */
function getPackageLabel(packageName) {
  return packageName.replace('@nvidia-elements/', '');
}

/** @param {import('@internals/metadata').AdoptionPackage} packageData */
function getAdoptionStatus(packageData) {
  if (packageData.status === 'unavailable') {
    return /* html */ `<nve-badge status="warning" container="flat">unavailable</nve-badge>`;
  }

  if (packageData.status === 'partial') {
    return /* html */ `<nve-badge status="warning" container="flat">partial</nve-badge>`;
  }

  return /* html */ `<nve-badge status="success" container="flat">published</nve-badge>`;
}

/** @param {import('@internals/metadata').AdoptionPackage} packageData */
function getTopCdnVersion(packageData) {
  return packageData.cdn.topVersion
    ? `${packageData.cdn.topVersion.version} (${formatPercent(packageData.cdn.topVersion.share)})`
    : 'None';
}

/**
 * @param {number | null} value
 * @param {string} label
 */
function renderOptionalCount(value, label) {
  const formattedValue = value === null ? 'unavailable' : value.toLocaleString();
  return `<span><span nve-text="emphasis">${formattedValue}</span> ${label}</span>`;
}

/** @this {import('../../_11ty/types.js').TemplateContext} */
export function render() {
  return this.renderTemplate(
    /* html */ `
<style>
  #metrics-dashboard {
    --gap: var(--nve-ref-space-md);
    --height: calc(var(--metrics-rows, 3) * (var(--row-size) + var(--gap)) - var(--gap));
  }

  .metrics-panel-body {
    block-size: 100%;
  }

  .metrics-chart {
    position: relative;
    flex: 1;
    min-block-size: 0;
  }
</style>
<div nve-layout="column gap:md align:stretch" docs-full-width>
  <div nve-layout="column gap:md pad-bottom:sm">
    <h1 nve-text="heading lg">Metrics</h1>
    <p nve-text="body muted">
      Metrics and insights into the usage of the Elements APIs including, top components/projects by template and import references, version adoption, and repository projects.
    </p>
  </div>
  <div nve-layout="column gap:xs">
    <nve-tabs style="height: 32px">
      <nve-tabs-item selected><a href="/docs/metrics/">Metrics</a></nve-tabs-item>
      <nve-tabs-item><a href="/docs/metrics/api-status/">API Status</a></nve-tabs-item>
      <nve-tabs-item><a href="/docs/metrics/testing-and-performance/">Testing &amp; Performance</a></nve-tabs-item>
      <nve-tabs-item><a href="/docs/metrics/wireit/">Wireit Explorer</a></nve-tabs-item>
      <nve-tabs-item><a href="/docs/metrics/bundle-explorer/">Bundle Explorer</a></nve-tabs-item>
      <nve-tabs-item><a href="/docs/metrics/metadata/">Raw Metadata</a></nve-tabs-item>
    </nve-tabs>
    <nve-divider></nve-divider>
    <p nve-text="body muted sm" nve-layout="pad-y:xs">
      Metrics last updated on ${releasesReportDate}.
    </p>
    <div nve-layout="row gap:md align:wrap align:vertical-center" nve-text="body sm">
      <span><span nve-text="emphasis">${formatNumber(adoption.totals.npmDownloads)}</span> npm downloads</span>
      <span><span nve-text="emphasis">${formatNumber(adoption.totals.cdnRequests)}</span> CDN requests</span>
      ${renderOptionalCount(adoption.github.stars, 'stars')}
      ${renderOptionalCount(adoption.github.contributors, 'contributors')}
    </div>
    <nve-dashboard id="metrics-dashboard" tracks="1" rearrangeable fullscreenable autosettle role="region" aria-label="Metrics dashboard">
      ${charts
        .map(
          ({ id, title, description, legend, emptyMessage }) => /* html */ `
            <nve-dashboard-panel id="${id}-panel" min-row-span="2">
              <nve-dashboard-panel-header>
                <h2 nve-text="heading xs emphasis medium">${title}</h2>
              </nve-dashboard-panel-header>
              <nve-dashboard-panel-content>
                <div class="metrics-panel-body" nve-layout="column gap:xs align:horizontal-stretch">
                  <p nve-text="body muted sm">${description}</p>
                  ${legend ?? ''}
                  ${
                    emptyMessage
                      ? `<p nve-text="body muted sm">${emptyMessage}</p>`
                      : `<div class="metrics-chart"><canvas id="${id}-chart" role="img" aria-label="${title}"></canvas></div>`
                  }
                </div>
              </nve-dashboard-panel-content>
            </nve-dashboard-panel>`
        )
        .join('')}
      <nve-dashboard-panel id="package-adoption-panel" min-row-span="2">
        <nve-dashboard-panel-header>
          <h2 nve-text="heading xs emphasis medium">Package Adoption</h2>
        </nve-dashboard-panel-header>
        <nve-grid container="flat" aria-label="Package adoption">
          <nve-grid-header>
            <nve-grid-column width="220px">Package</nve-grid-column>
            <nve-grid-column width="130px">Status</nve-grid-column>
            <nve-grid-column width="150px">Latest npm</nve-grid-column>
            <nve-grid-column width="180px">Published</nve-grid-column>
            <nve-grid-column width="130px">Versions</nve-grid-column>
            <nve-grid-column width="160px">npm downloads</nve-grid-column>
            <nve-grid-column width="160px">CDN requests</nve-grid-column>
            <nve-grid-column width="minmax(160px, 1fr)">Top CDN version</nve-grid-column>
          </nve-grid-header>
          ${adoption.packages
            .map(
              packageData => /* html */ `<nve-grid-row>
                <nve-grid-cell><p nve-text="body truncate">${getPackageLabel(packageData.name)}</p></nve-grid-cell>
                <nve-grid-cell>${getAdoptionStatus(packageData)}</nve-grid-cell>
                <nve-grid-cell>${packageData.latestVersion ?? 'Unavailable'}</nve-grid-cell>
                <nve-grid-cell>${formatDate(packageData.publishedAt)}</nve-grid-cell>
                <nve-grid-cell>${formatNumber(packageData.versionCount)}</nve-grid-cell>
                <nve-grid-cell>${formatNumber(packageData.npm.total)}</nve-grid-cell>
                <nve-grid-cell>${formatNumber(packageData.cdn.total)}</nve-grid-cell>
                <nve-grid-cell>${getTopCdnVersion(packageData)}</nve-grid-cell>
              </nve-grid-row>`
            )
            .join('')}
        </nve-grid>
        <nve-dashboard-panel-footer>
          <p nve-text="body muted sm">${formatNumber(adoption.totals.publishedPackages)} published packages, ${formatNumber(adoption.totals.partialPackages)} partial packages, ${formatNumber(adoption.totals.unavailablePackages)} unavailable packages.</p>
        </nve-dashboard-panel-footer>
      </nve-dashboard-panel>
    </nve-dashboard>
  </div>
</div>
<script type="module" src="/docs/metrics/index.ts"></script>
<script type="module" src="/docs/metrics/adoption.ts"></script>`,
    'html'
  );
}
