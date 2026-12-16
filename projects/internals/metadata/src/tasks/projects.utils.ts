// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync, existsSync } from 'node:fs';

import type { Package, Project } from '../types.js';

function getPackageFile(basePath: string): Package {
  return JSON.parse(readFileSync(new URL(basePath + '/package.json', import.meta.url), 'utf8'));
}

function getChangelog(basePath: string): string {
  const changelog = existsSync(new URL(basePath + '/CHANGELOG.md', import.meta.url))
    ? readFileSync(new URL(basePath + '/CHANGELOG.md', import.meta.url), 'utf8')
    : '';
  return changelog.includes('@maglev') ? (changelog.split('@maglev')[0] ?? '') : changelog;
}

function getReadMe(basePath: string): string {
  return readFileSync(new URL(basePath + '/README.md', import.meta.url), 'utf8');
}

function getProjectMetadata(basePath: string): Project {
  const packageFile = getPackageFile(basePath);
  const changelog = getChangelog(basePath);
  const readme = getReadMe(basePath);

  return {
    name: packageFile.name,
    version: packageFile.version,
    description: packageFile.description,
    readme,
    changelog,
    private: packageFile.private === true
  };
}

export function getProjects(): { created: string; data: Project[] } {
  const projects = [
    '../../../../create',
    '../../../../core',
    '../../../../styles',
    '../../../../themes',
    '../../../../cli',
    '../../../../code',
    '../../../../lint',
    '../../../../forms',
    '../../../../foundations',
    '../../../../markdown',
    '../../../../media',
    '../../../../monaco',
    '../../../../pi',
    '../../../../viewport',
    '../../../../internals/metadata',
    '../../../../internals/patterns'
  ];

  return {
    created: new Date().toISOString(),
    data: projects.map(project => getProjectMetadata(project))
  };
}
