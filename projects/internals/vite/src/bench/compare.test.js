// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { compareReports, formatComparison } from './compare.js';

function task(name, mean = 2) {
  return {
    name,
    latency: { mean, samplesCount: 100, rme: 2, p50: mean, p99: mean * 2 },
    throughput: { mean: 1000 / mean, samplesCount: 100, rme: 1 }
  };
}

function report(...tasks) {
  return {
    success: true,
    testResults: [
      {
        name: '/checkout/projects/core/src/grid/grid.test.bench.ts',
        status: 'passed',
        assertionResults: [
          {
            status: 'passed',
            ancestorTitles: ['grid', '500 cells'],
            title: 'update',
            benchmarks: [{ name: 'grid > 500 cells > update', tasks }]
          }
        ]
      }
    ]
  };
}

test('matches every task across checkouts and reordered groups without using rank or array position', () => {
  const before = report(task('edit'), task('lookup'));
  const after = report(task('lookup'), task('edit', 1));
  after.testResults[0].name = 'C:\\other\\projects\\core\\src\\grid\\grid.test.bench.ts';
  for (const data of [before, after]) {
    const groups = data.testResults[0].assertionResults[0].benchmarks;
    groups.push({ name: 'other batch', tasks: [task('edit')] });
  }
  after.testResults[0].assertionResults[0].benchmarks.reverse();
  const rows = compareReports(before, after);
  assert.equal(rows.length, 3);
  const output = formatComparison(rows);
  assert.match(output, /-50\.00%/u);
  assert.match(output, /\+100\.00%/u);
  assert.match(output, /Faster in this pair/u);
  assert.match(output, /other batch/u);
  assert.doesNotMatch(output, /checkout|other\\projects/u);
});

test('keeps project, file, suite boundaries, test, group, and task identity distinct', () => {
  for (const change of [
    file => {
      file.name = file.name.replace('/core/', '/viewport/');
    },
    file => {
      file.name = file.name.replace('grid.test', 'cells.test');
    },
    (_, assertion) => {
      assertion.ancestorTitles = ['grid > 500 cells'];
    },
    (_, assertion) => {
      assertion.title = 'remove';
    },
    (_, assertion) => {
      assertion.benchmarks[0].name = 'other';
    },
    (_, assertion) => {
      assertion.benchmarks[0].tasks[0].name = 'other';
    }
  ]) {
    const after = report(task('edit'));
    const file = after.testResults[0];
    change(file, file.assertionResults[0]);
    assert.deepEqual(
      compareReports(report(task('edit')), after)
        .map(row => row.status)
        .sort(),
      ['Added', 'Missing']
    );
  }
});

test('reports duplicates and invalid metrics without calculating misleading deltas', () => {
  const before = report(task('edit'), task('edit'), task('lookup'), task('invalid'));
  const after = report(task('edit'), task('lookup'), task('lookup'), task('invalid', 0));
  const output = formatComparison(compareReports(before, after));
  assert.match(output, /Duplicate.*baseline/iu);
  assert.match(output, /Duplicate.*candidate/iu);
  assert.match(output, /Incompatible/u);
  assert.doesNotMatch(output, /Infinity|NaN|[+-]\d+\.\d+%/u);
});

test('preserves exact sample counts, distinguishes missing values from zero and includes tail latency', () => {
  const before = task('lookup');
  const after = task('lookup');
  for (const metric of [before.latency, before.throughput]) metric.samplesCount = 1_677_612;
  for (const metric of [after.latency, after.throughput]) delete metric.samplesCount;
  before.latency.p99 = 0;
  delete after.latency.p99;
  const output = formatComparison(compareReports(report(before), report(after)));
  assert.match(output, /1,677,612 → —/u);
  assert.match(output, /\| 0 → — \|/u);
});

test('declines stored tasks, inconsistent counts and unusable measurements', () => {
  for (const change of [
    t => {
      t.fromStore = true;
    },
    t => {
      t.throughput.samplesCount++;
    },
    t => {
      t.latency.rme = -1;
    },
    t => {
      t.throughput.mean = null;
    },
    t => {
      t.latency.p99 = '4';
    },
    t => {
      delete t.throughput;
    }
  ]) {
    const candidate = task('edit');
    change(candidate);
    const [row] = compareReports(report(task('edit')), report(candidate));
    assert.match(row.status, /Incompatible candidate/u);
  }
});

test('flags overlapping margins, missing estimates, timer resolution and conflicting directions', () => {
  for (const [change, reason] of [
    [
      t => {
        t.latency.rme = 110;
      },
      /overlap/iu
    ],
    [
      t => {
        delete t.throughput.rme;
      },
      /RME/u
    ],
    [
      t => {
        delete t.latency.samplesCount;
        delete t.throughput.samplesCount;
      },
      /sample/iu
    ],
    [
      t => {
        t.latency.p50 = 0;
      },
      /zero median/iu
    ],
    [
      t => {
        t.throughput.mean = 300;
      },
      /disagree/iu
    ]
  ]) {
    const candidate = task('edit', 1);
    change(candidate);
    const [row] = compareReports(report(task('edit')), report(candidate));
    assert.match(row.status, /Inconclusive/u);
    assert.match(row.status, reason);
    assert.doesNotMatch(formatComparison([row]), /undefined|NaN/u);
  }
});

test('rejects unsuccessful, empty, and unidentifiable Vitest input', () => {
  const good = report(task('edit'));
  for (const bad of [
    null,
    {},
    { success: false, testResults: good.testResults },
    report(),
    { success: true, testResults: [] }
  ]) {
    assert.throws(() => compareReports(good, bad), /candidate/iu);
  }
  const unknown = report(task('edit'));
  unknown.testResults[0].name = 'src/grid.test.bench.ts';
  assert.throws(() => compareReports(unknown, good), /baseline.*project/iu);
});

test('the CLI preserves raw reports, escapes Markdown, and exits successfully for slower results', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'bench-compare-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const paths = ['before.json', 'after.json'].map(name => join(dir, name));
  const raw = [1, 2].map(mean => JSON.stringify(report(task('a|b\n<test>', mean))));
  await Promise.all(paths.map((file, i) => writeFile(file, raw[i])));
  const run = (...args) =>
    spawnSync(process.execPath, [join(import.meta.dirname, 'compare.js'), ...args], { encoding: 'utf8' });
  const result = run('--', ...paths);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Slower in this pair/u);
  assert.match(result.stdout, /a\\\|b &lt;test&gt;/u);
  assert.deepEqual(await Promise.all(paths.map(file => readFile(file, 'utf8'))), raw);
  assert.equal(run(paths[0]).status, 1);
  await writeFile(paths[1], '{');
  const invalid = run(...paths);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /after\.json/u);
});
