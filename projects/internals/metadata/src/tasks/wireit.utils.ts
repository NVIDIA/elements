// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync, readdirSync, statSync, type Stats } from 'fs';
import { join, relative, resolve, dirname } from 'path';

const repositoryRoot = resolve(import.meta.dirname, '../../../../../');

type WireitScriptConfig = { dependencies?: unknown[] };

type WireitScript = {
  packagePath: string;
  packageName: string;
  scriptName: string;
  config: WireitScriptConfig;
  dependencies: string[];
};

function findPackageJsonFiles(dir: string, results: string[] = []): string[] {
  try {
    const items = readdirSync(dir).sort();

    for (const item of items) {
      if (item === 'node_modules' || item === '.git' || item === 'dist' || item === 'coverage' || item === '.wireit') {
        continue;
      }

      const fullPath = join(dir, item);
      let stat: Stats;
      try {
        stat = statSync(fullPath);
      } catch {
        // Continue when a concurrent build removes an entry.
        continue;
      }

      if (stat.isDirectory()) {
        findPackageJsonFiles(fullPath, results);
      } else if (item === 'package.json') {
        results.push(fullPath);
      }
    }
  } catch {
    // skip directories we can't read
  }

  return results;
}

function parseDependency(dep: string | { script: string; cascade?: boolean }, currentPackagePath: string) {
  let scriptRef: string = typeof dep === 'string' ? dep : dep.script;
  let cascade = true;

  if (typeof dep === 'object' && dep.script) {
    scriptRef = dep.script;
    cascade = dep.cascade !== false;
  }

  // Check if this is a cross-package dependency (e.g., "../other-package:build")
  // vs a same-package script with colon in name (e.g., "build:styledictionary")
  // Cross-package refs will contain path separators before the colon
  const colonIndex = scriptRef.indexOf(':');
  const isCrossPackageRef = colonIndex > 0 && scriptRef.substring(0, colonIndex).includes('/');

  if (isCrossPackageRef) {
    const [path = '', scriptName] = scriptRef.split(':');
    const absolutePath = resolve(dirname(currentPackagePath), path);
    const packagePath = findPackageJsonInDir(absolutePath);
    return { packagePath, scriptName, cascade };
  } else {
    return { packagePath: currentPackagePath, scriptName: scriptRef, cascade };
  }
}

function findPackageJsonInDir(dir: string): string | null {
  let currentDir = resolve(dir);
  const root = resolve('/');

  while (currentDir !== root) {
    const packagePath = join(currentDir, 'package.json');
    try {
      statSync(packagePath);
      return packagePath;
    } catch {
      currentDir = dirname(currentDir);
    }
  }

  return null;
}

function extractWireitScripts(packageJsonPath: string, rootDir: string, wireitScripts: Map<string, WireitScript>) {
  try {
    const content: { name?: string; wireit?: Record<string, WireitScriptConfig> } = JSON.parse(
      readFileSync(packageJsonPath, 'utf-8')
    );
    const wireit = content.wireit ?? {};
    const packageName = content.name || relative(rootDir, dirname(packageJsonPath));

    for (const [scriptName, config] of Object.entries(wireit)) {
      const key = `${packageJsonPath}:${scriptName}`;
      wireitScripts.set(key, {
        packagePath: packageJsonPath,
        packageName,
        scriptName,
        config,
        dependencies: []
      });
    }
  } catch (err) {
    console.error(`Error reading ${packageJsonPath}:`, (err as Error).message);
  }
}

function addDependency(dep: unknown, script: { packagePath: string; dependencies: string[] }, key: string) {
  try {
    const { packagePath, scriptName } = parseDependency(dep as string, script.packagePath);
    if (packagePath) {
      script.dependencies.push(`${packagePath}:${scriptName}`);
    }
  } catch (err) {
    console.error(`error parsing dependency in ${key}:`, (err as Error).message);
  }
}

function buildDependencyGraph(wireitScripts: Map<string, WireitScript>) {
  for (const [key, script] of wireitScripts.entries()) {
    const deps = script.config.dependencies || [];

    for (const dep of deps) {
      addDependency(dep, script, key);
    }
  }
}

function createLabel(packageName: string, scriptName: string) {
  const shortName = packageName
    .replace('@nvidia-elements/', '')
    .replace('@nvidia-elements/', 'labs/')
    .replace('@internals/', 'internals/');
  return `${shortName}:${scriptName}`;
}

export function generateGraphData(rootDir = repositoryRoot) {
  const absoluteRoot = resolve(rootDir);
  const wireitScripts = new Map<string, WireitScript>();
  findPackageJsonFiles(absoluteRoot).forEach(file => extractWireitScripts(file, absoluteRoot, wireitScripts));
  buildDependencyGraph(wireitScripts);

  const nodes = [];
  const links = [];

  const dependencyCounts = new Map<string, number>();
  for (const script of wireitScripts.values()) {
    for (const depKey of script.dependencies) {
      dependencyCounts.set(depKey, (dependencyCounts.get(depKey) || 0) + 1);
    }
  }

  for (const [key, script] of wireitScripts.entries()) {
    const label = createLabel(script.packageName, script.scriptName);
    const dependents = dependencyCounts.get(key) || 0;

    let category = 'other';
    if (script.packageName.includes('elements-workspace')) category = 'root';
    else if (script.packageName.includes('internals/')) category = 'internals';
    else if (script.packageName.includes('labs/')) category = 'labs';
    else if (script.packageName.includes('elements')) category = 'elements';
    else if (script.packageName.includes('starter')) category = 'starters';
    else if (script.packageName.includes('site')) category = 'site';
    else if (script.packageName.includes('testing')) category = 'testing';
    else if (script.packageName.includes('themes')) category = 'themes';
    else if (script.packageName.includes('styles')) category = 'styles';

    nodes.push({
      id: key.replace(absoluteRoot, ''),
      label,
      packageName: script.packageName,
      scriptName: script.scriptName,
      dependents,
      dependencies: script.dependencies.length,
      category
    });
  }

  for (const [key, script] of wireitScripts.entries()) {
    for (const depKey of script.dependencies) {
      if (wireitScripts.has(depKey)) {
        links.push({
          source: key.replace(absoluteRoot, ''),
          target: depKey.replace(absoluteRoot, '')
        });
      }
    }
  }

  return { nodes, links };
}
