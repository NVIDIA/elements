// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const DEFAULT_READY_TIMEOUT = 30_000;
export const pageHTML =
  '<!doctype html><html lang="en"><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:0;overflow:hidden}</style><body></body></html>';

async function routeFixture(context, modules) {
  await context.route('**/__fixture.html*', route =>
    route.fulfill({
      contentType: 'text/html',
      body: pageHTML,
      headers: { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Opener-Policy': 'same-origin' }
    })
  );
  if (modules) {
    await context.route(/\/(?:dist|__fixture)\//u, route => {
      const pathname = new URL(route.request().url()).pathname;
      const body = modules.get(pathname);
      return body ? route.fulfill({ contentType: 'text/javascript', body }) : route.abort();
    });
  }
}

export class BrowserTestRunner {
  #browser;
  #projectRoot;
  #server;
  #sessions = new Set();
  #options;

  constructor(options) {
    this.#projectRoot = path.resolve(options.projectRoot ?? process.cwd());
    this.#options = options;
  }

  get projectRoot() {
    return this.#projectRoot;
  }

  async open() {
    if (this.#browser) return;
    this.#server = await createServer({
      appType: 'mpa',
      configFile: false,
      logLevel: 'error',
      mode: 'production',
      root: this.#projectRoot,
      server: {
        forwardConsole: false,
        headers: {
          'Cross-Origin-Embedder-Policy': 'require-corp',
          'Cross-Origin-Opener-Policy': 'same-origin'
        },
        host: '127.0.0.1',
        port: 0,
        strictPort: false
      }
    });
    try {
      await this.#server.listen();
      this.#browser = await chromium.launch(this.#options.launch);
    } catch (error) {
      await this.#server.close();
      this.#server = undefined;
      throw error;
    }
  }

  async close() {
    const sessions = [...this.#sessions];
    const browser = this.#browser;
    const server = this.#server;
    this.#sessions.clear();
    this.#browser = undefined;
    this.#server = undefined;

    const results = await Promise.allSettled(sessions.map(session => session.close()));
    results.push(...(await Promise.allSettled([browser?.close(), server?.close()])));
    const errors = results.filter(result => result.status === 'rejected').map(result => result.reason);

    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, 'Unable to close the browser test runner cleanly.');
  }

  async load(options = {}) {
    if (!this.#browser || !this.#server) throw new Error('Open the browser test runner before loading a workload.');
    const readyTimeout = positiveMilliseconds(options.readyTimeout ?? DEFAULT_READY_TIMEOUT, 'readyTimeout');
    const address = this.#server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('Unable to resolve the browser test server port.');
    const context = await this.#browser.newContext({
      deviceScaleFactor: options.deviceScaleFactor ?? 1,
      viewport: options.viewport ?? { height: 720, width: 1280 }
    });
    let session;
    try {
      const { fixture, modules, initScript, Session = BrowserTestSession, inspect } = this.#options;
      if (options.observeWebGPU && initScript) await context.addInitScript({ content: initScript() });
      if (!fixture) throw new Error('Provide a fixture module to load a browser workload.');
      await routeFixture(context, modules);
      const page = await context.newPage();
      const errors = [];
      const allowedConsoleErrors = options.allowedConsoleErrors ?? [];
      page.on('pageerror', error => errors.push(`Page error: ${error.message}`));
      page.on('console', message => {
        if (message.type() === 'error' && !allowedConsoleErrors.some(prefix => message.text().startsWith(prefix))) {
          errors.push(`Console error: ${message.text()}`);
        }
      });
      session = new Session({
        context,
        errors,
        onClose: () => this.#sessions.delete(session),
        page
      });
      this.#sessions.add(session);
      const url = new URL('/__fixture.html', 'http://127.0.0.1:' + address.port);
      if (options.profile !== undefined) url.searchParams.set('profile', options.profile);
      const initialize = async () => {
        await page.goto(url.href, { waitUntil: 'load', timeout: readyTimeout });
        await session.initialize(fixture);
        if (inspect) await inspect(session);
      };
      await withDeadline(
        initialize(),
        readyTimeout,
        'The workload did not become ready within ' + readyTimeout + ' ms.'
      );
      return session;
    } catch (error) {
      await (session?.close() ?? context.close()).catch(() => undefined);
      throw error;
    }
  }

  async measure({ environment, timeout = 90_000, ...options }, run) {
    positiveMilliseconds(timeout, 'timeout');
    const session = await this.load(options);
    return withCleanup(
      () =>
        withDeadline(
          this.#measureVisible(session, environment, run),
          timeout,
          `The measurement did not finish within ${timeout} ms.`
        ),
      () => session.close()
    );
  }

  async #measureVisible(session, expected, run) {
    const { page } = session;
    await page.bringToFront();
    await page.evaluate(() => {
      const { document } = globalThis;
      if (document.hidden) throw new Error('The measurement page started hidden.');
      globalThis.__performanceVisible = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) globalThis.__performanceVisible = false;
      });
    });
    const { worktree, buildMode: _buildMode, ...settings } = await this.environmentReport(session);
    const result = await run(session);
    if (!(await page.evaluate(() => globalThis.__performanceVisible && !globalThis.document.hidden))) {
      throw new Error('The measurement page was hidden.');
    }
    if (session.errors.length) throw new Error(session.errors.join('\n'));
    const environment = { ...settings, refreshHz: result.refreshHz };
    checkEnvironment(expected, environment);
    return { environment, result, worktree };
  }

  async environmentReport(session) {
    if (!this.#browser) throw new Error('Open the browser test runner before reading its environment.');
    return {
      ...(session.adapter && { adapter: session.adapter }),
      browser: { name: 'Chromium', version: this.#browser.version() },
      buildMode: 'production',
      devicePixelRatio: await session.page.evaluate(() => globalThis.devicePixelRatio),
      host: {
        architecture: os.arch(),
        cpu: os.cpus()[0]?.model ?? 'unavailable',
        operatingSystem: `${os.type()} ${os.release()}`
      },
      powerState: process.env.WEBGPU_TEST_POWER_STATE ?? 'unavailable',
      viewport: session.page.viewportSize(),
      worktree: {
        commit: git(this.#projectRoot, ['rev-parse', 'HEAD']),
        status: git(this.#projectRoot, ['status', '--short']) || 'clean'
      }
    };
  }
}
export class BrowserTestSession {
  #workload;
  #tornDown = false;
  #closed = false;
  #context;
  #onClose;

  constructor(options) {
    this.#context = options.context;
    this.#onClose = options.onClose;
    this.errors = options.errors;
    this.page = options.page;
  }

  async initialize(fixture) {
    // Keep this dynamic import in the page. Vitest rewrites imports in Node callbacks.
    this.#workload = await this.page.evaluateHandle(
      'performance.mark("fixture-start"), import(' +
        JSON.stringify('/' + fixture) +
        ').then(module => module.default ?? module)'
    );
    await this.#workload.evaluate(async workload => {
      if (!workload) throw new Error('The page did not provide a workload.');
      await workload.ready;
    });
  }

  async call(method, ...args) {
    if (method === 'teardown') this.#tornDown = true;
    return this.#workload.evaluate(
      (workload, params) => {
        const operation = Reflect.get(workload, params.method);
        if (typeof operation !== 'function') throw new Error('Unknown fixture operation ' + params.method);
        return Reflect.apply(operation, workload, params.args);
      },
      { args, method }
    );
  }

  createCDPSession() {
    return this.#context.newCDPSession(this.page);
  }

  async close() {
    if (this.#closed) return;
    this.#closed = true;
    this.#onClose?.();
    try {
      if (!this.#tornDown && this.#workload && !this.page.isClosed()) {
        await withDeadline(
          this.#workload.evaluate(workload => workload?.teardown?.()),
          5000,
          'Fixture teardown timed out.'
        );
      }
    } finally {
      await this.#context.close();
    }
  }
}

function checkEnvironment(previous, { refreshHz, ...settings }) {
  if (!Number.isFinite(refreshHz) || refreshHz <= 0) throw new Error('Missing display refresh measurement.');
  if (!previous) return;
  const { refreshHz: initial, ...expected } = previous;
  if (!isDeepStrictEqual(expected, settings)) {
    throw new Error('Browser, device, viewport or power changed. Repeat under stable conditions.');
  }
  if (!Number.isFinite(initial) || initial <= 0 || Math.abs(refreshHz - initial) > initial * 0.05) {
    throw new Error('Display refresh rate changed. Repeat under stable conditions.');
  }
}

export async function withCleanup(run, cleanup) {
  let result;
  try {
    result = await run();
  } catch (primary) {
    try {
      await cleanup();
    } catch (secondary) {
      throw new AggregateError([primary, secondary], String(primary) + ' (cleanup failed: ' + secondary + ')', {
        cause: primary
      });
    }
    throw primary;
  }
  await cleanup();
  return result;
}

export async function withDeadline(promise, milliseconds, message) {
  let timeoutId;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(message)), milliseconds);
      })
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
}

export function positiveMilliseconds(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number.`);
  return value;
}

function git(cwd, args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  } catch {
    return 'unavailable';
  }
}
