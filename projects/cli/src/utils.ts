// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { select, input, confirm, editor } from '@inquirer/prompts';
import { marked } from 'marked';
import { markedTerminal } from 'marked-terminal';
import ora, { type Ora } from 'ora';

import { isDebug, MAX_CONTEXT_TOKENS, type ManagedToolMethod, type Report } from '@internals/tools';

export const banner = `"░██████████ ░██                                                     ░██               \\n░██         ░██                                                     ░██               \\n░██         ░██  ░███████  ░█████████████   ░███████  ░████████  ░████████  ░███████  \\n░█████████  ░██ ░██    ░██ ░██   ░██   ░██ ░██    ░██ ░██    ░██    ░██    ░██        \\n░██         ░██ ░█████████ ░██   ░██   ░██ ░█████████ ░██    ░██    ░██     ░███████  \\n░██         ░██ ░██        ░██   ░██   ░██ ░██        ░██    ░██    ░██           ░██ \\n░██████████ ░██  ░███████  ░██   ░██   ░██  ░███████  ░██    ░██     ░████  ░███████"`;

type ArgInputType = 'string' | 'number' | 'boolean' | 'object' | 'array';

interface RunAsyncToolOptions {
  interactiveProgress?: boolean;
}

export const colors = {
  info: (value: string) => `\x1b[34m${value}\x1b[0m`,
  error: (value: string) => `\x1b[31m${value}\x1b[0m`,
  warning: (value: string) => `\x1b[33m${value}\x1b[0m`,
  complete: (value: string) => `\x1b[32m${value}\x1b[0m`
};

export function getSpinnerProgressMessage() {
  const messages = [
    'Forging for the perfect elements...',
    'Building the foundation...',
    'Wiring up the design power grid...',
    'Spinning up the AI...',
    'Fine-tuning the UI machinery...',
    'Calibrating the components...',
    'CUDA cores working overtime...',
    'Engineering the heck out of this...',
    'AI-ing the heck out of this...',
    'Launch sequence initiated...',
    'Training neural networks...',
    'Satellite positioning...',
    'Upscaling in progress...',
    'Turning RTX on...',
    'Making the other UI green envy...'
  ];

  return messages[Math.floor(Math.random() * messages.length)];
}

export function isInteractiveTerminal(stream: NodeJS.WriteStream) {
  return stream.isTTY && !process.env.CI;
}

function shouldShowInteractiveProgress(args: Record<string, unknown>, options: RunAsyncToolOptions) {
  return (options.interactiveProgress ?? true) && isInteractiveTerminal(process.stderr) && !args.start && !args.log;
}

export async function runAsyncTool(
  args: Record<string, unknown>,
  fn: ManagedToolMethod<unknown>,
  options: RunAsyncToolOptions = {}
) {
  const isInteractive = shouldShowInteractiveProgress(args, options);
  let spinner: Ora | undefined;

  const startTime = Date.now();
  const originalConsole = console.log;
  if (isInteractive) {
    spinner = ora({ spinner: 'star', color: 'green', text: getSpinnerProgressMessage() });
    spinner.start();
    await new Promise(resolve => setTimeout(resolve, Math.max(0, 1000 - (Date.now() - startTime))));
    console.log = (...args: unknown[]) => (spinner!.text = `${spinner!.text}\n${args.join(' ')}`);
    args.onProgress ??= (message: string) => {
      if (message) {
        spinner!.text = `${spinner!.text}\n${message}`;
      }
    };
  }

  try {
    return await fn(args);
  } finally {
    if (isInteractive) {
      spinner?.stop();
      console.log = originalConsole;
    }
  }
}

interface PropertySchema {
  type?: ArgInputType;
  enum?: string[];
  description?: string;
  default?: unknown;
  defaultTemplate?: string;
  filename?: string;
}

export async function getArgValue(
  argName: string,
  propertySchema: PropertySchema
): Promise<string | boolean | string[]> {
  if (propertySchema.type === 'array') {
    const value = await getInput(argName);
    return value
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  } else if (propertySchema.type === 'string' && propertySchema.enum) {
    return getSelect(argName, propertySchema);
  } else if (propertySchema.type === 'boolean') {
    return getBoolean(argName, propertySchema);
  } else if (propertySchema.type === 'string' && propertySchema.defaultTemplate) {
    return getEditor(argName, propertySchema);
  } else {
    return getInput(argName);
  }
}

export function getEditor(value: string, prop: { defaultTemplate?: string; filename?: string }) {
  return editor({
    message: `Enter ${value}.`,
    postfix: prop.filename ?? '.html',
    default: prop.defaultTemplate
  });
}

export function getSelect(value: string, prop: { enum?: string[] }) {
  return select({
    message: `Select a ${value}:`,
    choices:
      prop.enum?.map(option => ({
        name: option,
        value: option
      })) ?? []
  });
}

export function getInput(value: string) {
  return input({ message: `Enter ${value}:` });
}

export function getBoolean(value: string, prop: { description?: string }) {
  return confirm({ message: `(${value}) ${prop.description ?? ''}:` });
}

export const statusIcons = {
  success: '✅',
  danger: '❌',
  warning: '⚠️',
  info: '💡',
  log: '🔍',
  undefined: ''
};

export function isReport(result: unknown): result is Report {
  if (!isObjectLiteral(result)) return false;
  return Object.entries(result as Record<string, unknown>).every(([, value]) => {
    const entry = value as Record<string, unknown>;
    return entry?.status && entry?.message;
  });
}

export function reportHasFailures(result: Report) {
  return Object.values(result).some(value => value.status === 'danger');
}

export async function exitWithToolError(result: unknown, message: string | undefined): Promise<never> {
  console.error(result === undefined ? colors.error(message ?? 'unknown error') : await renderResult(result));
  process.exit(1);
}

export function exitCodeForResult(result: unknown) {
  return isReport(result) && reportHasFailures(result) ? 1 : 0;
}

interface CompleteToolResultOptions {
  result: unknown;
  tool?: ManagedToolMethod<unknown>;
  start?: number;
  end?: number;
  formattedResult?: string;
  exitCode?: number;
  notifyUpdate?: () => Promise<void>;
}

export async function exitWithCompleteToolResult({
  result,
  tool,
  start,
  end,
  formattedResult: providedResult,
  exitCode: providedExitCode,
  notifyUpdate
}: CompleteToolResultOptions): Promise<never> {
  let formattedResult = providedResult ?? (await renderResult(result));
  if (tool && start !== undefined && end !== undefined && isDebug()) {
    const tokens = formattedResult.length / 4;
    const pct = (tokens / MAX_CONTEXT_TOKENS) * 100;
    formattedResult += `[debug]\n[command]: ${tool.metadata.command}`;
    formattedResult += `\n[execution time]: ${((end - start) / 1000).toFixed(2)} seconds`;
    formattedResult += `\n[token usage]: ${progressBar(pct)} ${tokens.toLocaleString()} / ${MAX_CONTEXT_TOKENS.toLocaleString()} (${(100 - pct).toFixed(1)}% remaining)`;
  }
  console.log(formattedResult);
  const exitCode = providedExitCode ?? exitCodeForResult(result);
  if (exitCode === 0) {
    await notifyUpdate?.();
  }
  process.exit(exitCode);
}

export async function renderReport(result: Report) {
  const reports = Object.entries(result).map(([key, value]) => {
    const label = key
      .replace(/([A-Z])/g, ' $1')
      .trim()
      .toLowerCase();
    return `${statusIcons[value.status]} (**${label}**): ${value.message}`;
  });

  const parsed = await Promise.all(reports.map(report => Promise.resolve(marked.parse(report))));
  const results = parsed.map(r => r.trim()).join('\n');

  return results;
}

export function wrapUrl(url: string, maxWidth = 80): string {
  if (url.length <= maxWidth) return url;
  const segments = url.split('/');
  const lines: string[] = [];
  let line = segments[0] ?? '';
  for (let i = 1; i < segments.length; i++) {
    const next = `/${segments[i]}`;
    if ((line + next).length > maxWidth && line.length > 0) {
      lines.push(line);
      line = next;
    } else {
      line += next;
    }
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

export function isObjectLiteral(item: unknown) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(item);
  return proto === null || proto === Object.prototype;
}

let markedConfigured = false;
const frontmatterPattern = /^(---\n[\s\S]*?\n---)(?:\n+|$)/;

function configureMarkedTerminal() {
  if (markedConfigured) return;
  markedConfigured = true;
  const colWidth = Math.floor((process.stdout.columns ?? 80) / 4);
  const nameWidth = Math.max(24, colWidth);
  const valueWidth = Math.max(24, colWidth);
  const descriptionWidth = (process.stdout.columns ?? 80) - nameWidth - valueWidth - 4;
  marked.use(
    markedTerminal({
      reflowText: true,
      tableOptions: {
        wordWrap: true,
        colWidths: [nameWidth, valueWidth, descriptionWidth],
        style: {
          head: ['bold']
        }
      }
    })
  );
}

async function renderMarkdownResult(result: string): Promise<string> {
  configureMarkedTerminal();
  const frontmatterMatch = frontmatterPattern.exec(result);

  if (!frontmatterMatch) {
    return await marked.parse(result);
  }

  const frontmatter = frontmatterMatch[1]!;
  const markdown = result.slice(frontmatterMatch[0].length);

  return markdown ? `${frontmatter}\n\n${await marked.parse(markdown)}` : `${frontmatter}\n`;
}

export async function renderResult(result: unknown) {
  let formattedResult = '';
  if (isReport(result)) {
    configureMarkedTerminal();
    formattedResult = await renderReport(result);
  } else if (Array.isArray(result) || isObjectLiteral(result)) {
    formattedResult = JSON.stringify(result, null, 2);
  } else if (typeof result === 'string' && result.trim().startsWith('http') && !result.includes('\n')) {
    formattedResult = colors.complete(wrapUrl(result));
  } else if (typeof result === 'string') {
    formattedResult = await renderMarkdownResult(result);
  } else {
    formattedResult = result as string;
  }

  return formattedResult;
}

/**
 * Renders an ASCII progress bar for terminal output.
 */
export function progressBar(percentage: number, width = 20) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const filled = Math.round((clamped / 100) * width);
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)}`;
}
