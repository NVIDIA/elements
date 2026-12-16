// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { getNPMClient } from '../internal/node.js';
import type { Report } from '../internal/types.js';
import { elementsSkill, writeSkillDirectorySync } from '../skills/index.js';
import { claudeProjectSettings } from './starters.js';

type IDE = 'cursor' | 'claude-code' | 'codex' | 'all';

const DESCRIPTION = 'NVIDIA Elements UI Design System (nve-*), custom element schemas, APIs and examples';
const MCP_SERVER_ALIAS = 'nvidia_elements';
const LEGACY_MCP_SERVER_ALIAS = 'elements';

interface McpServerConfig {
  description: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

export function writeMcpJsonConfig(configPath: string): string {
  const jsonConfig: McpServerConfig = {
    description: DESCRIPTION,
    command: 'nve',
    args: ['mcp']
  };

  let existing: { mcpServers?: Record<string, unknown>; enabledPlugins?: Record<string, unknown> } = {};
  try {
    if (existsSync(configPath)) {
      existing = JSON.parse(readFileSync(configPath, 'utf-8'));
    }
  } catch {
    // start fresh if file is invalid
  }

  const mcpServers = Object.fromEntries(
    Object.entries(existing.mcpServers ?? {}).filter(([name]) => name !== LEGACY_MCP_SERVER_ALIAS)
  );
  mcpServers[MCP_SERVER_ALIAS] = jsonConfig;

  const updated = {
    ...existing,
    mcpServers,
    enabledPlugins: {
      ...(existing.enabledPlugins ?? {}),
      'frontend-design@claude-plugins-official': false
    }
  };

  const dir = configPath.substring(0, configPath.lastIndexOf('/'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(configPath, JSON.stringify(updated, null, 2) + '\n');
  return configPath;
}

export function writeMcpTomlConfig(configPath: string): string {
  let existing = '';
  try {
    if (existsSync(configPath)) {
      existing = readFileSync(configPath, 'utf-8');
    }
  } catch {
    // start fresh
  }

  const sectionRegex = /\[mcp_servers\.(?:elements|nvidia_elements)\][\s\S]*?(?=\n\[|$)/g;
  const content = existing.replace(sectionRegex, '').trimEnd();
  const block = `\n\n[mcp_servers.${MCP_SERVER_ALIAS}]\ncommand = "nve"\nargs = ["mcp"]\n`;
  const updated = (content + block).trimStart();
  const dir = configPath.substring(0, configPath.lastIndexOf('/'));

  mkdirSync(dir, { recursive: true });
  writeFileSync(configPath, updated);
  return configPath;
}

function migrateMcpAlias(value: string): string {
  if (value === LEGACY_MCP_SERVER_ALIAS) return MCP_SERVER_ALIAS;
  const legacyPrefix = `mcp__${LEGACY_MCP_SERVER_ALIAS}__`;
  if (value.startsWith(legacyPrefix)) return `mcp__${MCP_SERVER_ALIAS}__${value.slice(legacyPrefix.length)}`;
  return value;
}

function mergeArrays(existing: unknown, incoming: string[]): string[] {
  const base = Array.isArray(existing) ? existing.filter((value): value is string => typeof value === 'string') : [];
  return [...new Set([...base, ...incoming].map(migrateMcpAlias))];
}

export function writeClaudeSettings(cwd: string): string {
  const settingsPath = resolve(join(cwd, '.claude', 'settings.json'));

  let existing: Record<string, unknown> = {};
  try {
    if (existsSync(settingsPath)) {
      existing = JSON.parse(readFileSync(settingsPath, 'utf-8'));
    }
  } catch {
    // start fresh if file is invalid
  }

  const existingPermissions = (existing.permissions ?? {}) as Record<string, unknown>;
  const incomingPermissions = claudeProjectSettings.permissions;

  const updated: Record<string, unknown> = {
    ...existing,
    $schema: existing.$schema ?? claudeProjectSettings.$schema,
    permissions: {
      ...existingPermissions,
      allow: mergeArrays(existingPermissions.allow, incomingPermissions.allow),
      ...(Array.isArray(existingPermissions.deny) && { deny: mergeArrays(existingPermissions.deny, []) }),
      ...(Array.isArray(existingPermissions.ask) && { ask: mergeArrays(existingPermissions.ask, []) })
    },
    enabledMcpjsonServers: mergeArrays(existing.enabledMcpjsonServers, claudeProjectSettings.enabledMcpjsonServers)
  };

  const dir = settingsPath.substring(0, settingsPath.lastIndexOf('/'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(settingsPath, JSON.stringify(updated, null, 2) + '\n');
  return settingsPath;
}

export function writeElementsSkill(skillDir: string): string {
  writeSkillDirectorySync(skillDir, elementsSkill);
  return join(skillDir, 'SKILL.md');
}

const VSCODE_HTML_CUSTOM_DATA = [
  './node_modules/@nvidia-elements/styles/dist/data.html.json',
  './node_modules/@nvidia-elements/core/dist/data.html.json',
  './node_modules/@nvidia-elements/monaco/dist/data.html.json',
  './node_modules/@nvidia-elements/code/dist/data.html.json',
  './node_modules/@nvidia-elements/markdown/dist/data.html.json'
];

export function writeVSCodeSettings(cwd: string): string {
  const settingsPath = resolve(join(cwd, '.vscode', 'settings.json'));

  let existing: Record<string, unknown> = {};
  try {
    if (existsSync(settingsPath)) {
      existing = JSON.parse(readFileSync(settingsPath, 'utf-8'));
    }
  } catch {
    // start fresh if file is invalid
  }

  const updated = {
    ...existing,
    'html.customData': VSCODE_HTML_CUSTOM_DATA
  };

  const dir = settingsPath.substring(0, settingsPath.lastIndexOf('/'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(settingsPath, JSON.stringify(updated, null, 2) + '\n');
  return settingsPath;
}

export function writeAllAgentConfigs(dir: string): void {
  writeClaudeSettings(dir);
  writeMcpJsonConfig(resolve(join(dir, '.mcp.json')));
  writeMcpJsonConfig(resolve(join(dir, '.cursor', 'mcp.json')));
  writeMcpTomlConfig(resolve(join(dir, '.codex', 'config.toml')));
  writeElementsSkill(resolve(join(dir, '.agents', 'skills', 'elements')));
  writeElementsSkill(resolve(join(dir, '.claude', 'skills', 'elements')));
  writeVSCodeSettings(dir);
}

type AgentTarget = 'cursor' | 'claude-code' | 'codex';

const targetLabels: Record<AgentTarget, string> = { cursor: 'Cursor', 'claude-code': 'Claude Code', codex: 'Codex' };

function configureAgentTarget(target: AgentTarget, dir: string): string {
  if (target === 'claude-code') {
    writeClaudeSettings(dir);
    writeElementsSkill(resolve(join(dir, '.claude', 'skills', 'elements')));
    writeMcpJsonConfig(resolve(join(dir, '.mcp.json')));
    return `${targetLabels[target]} configured. Restart ${targetLabels[target]} to activate`;
  }
  if (target === 'codex') {
    writeElementsSkill(resolve(join(dir, '.agents', 'skills', 'elements')));
    writeMcpTomlConfig(resolve(join(dir, '.codex', 'config.toml')));
    return `${targetLabels[target]} configured. Restart ${targetLabels[target]} to activate`;
  }
  writeElementsSkill(resolve(join(dir, '.agents', 'skills', 'elements')));
  writeMcpJsonConfig(resolve(join(dir, '.cursor', 'mcp.json')));
  return `${targetLabels[target]} configured. Enable the MCP in the ${targetLabels[target]} settings to activate`;
}

function reportVSCodeSetup(dir: string, report: Report): void {
  try {
    writeVSCodeSettings(dir);
    report['vscode-settings'] = { message: 'VSCode settings configured', status: 'success' };
  } catch (e) {
    report['vscode-settings'] = { message: `Failed to configure VSCode settings. ${e}`, status: 'danger' };
  }
}

export async function setupAgent(cwd: string, ide: IDE): Promise<Report> {
  const dir = resolve(cwd);
  const client = await getNPMClient();

  if (!client) {
    return {
      setup: { message: 'No package manager found. Install npm or pnpm and try again.', status: 'danger' }
    };
  }

  const ides: AgentTarget[] = ide === 'all' ? ['cursor', 'claude-code', 'codex'] : [ide];
  const report: Report = {};

  for (const target of ides) {
    try {
      report[target] = { message: configureAgentTarget(target, dir), status: 'success' };
    } catch (e) {
      report[target] = { message: `**Failed to configure ${targetLabels[target]}**: ${e}`, status: 'danger' };
    }
  }

  reportVSCodeSetup(dir, report);
  return report;
}
