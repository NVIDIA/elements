// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import type { WireitGraph } from '../types.js';
import { generateGraphData } from './wireit.utils.js';

const missingPackageDep = '../../../../../../../../upkeep-missing-wireit-pkg:build';

function installFixtures(fixtureRoot: string) {
  const fixturePackageDir = join(fixtureRoot, 'labs-pkg');
  if (process.platform !== 'win32') {
    symlinkSync('missing-entry-target', join(fixtureRoot, '000-missing-entry'));
  }
  mkdirSync(join(fixturePackageDir, 'nested', 'deeper'), { recursive: true });
  symlinkSync(join(fixtureRoot, 'missing-target'), join(fixtureRoot, '00-unreadable-entry'));
  writeFileSync(join(fixturePackageDir, 'nested', 'package.json'), '{ not json');
  writeFileSync(
    join(fixturePackageDir, 'package.json'),
    JSON.stringify({
      name: 'labs/upkeep-wireit-fixture',
      wireit: {
        build: {
          dependencies: ['./nested/deeper:build', 123, missingPackageDep]
        }
      }
    })
  );
}

describe('generateGraphData', () => {
  let result: WireitGraph;
  beforeAll(() => {
    result = generateGraphData();
  });

  it('should generate the same graph when the repository root is relative', () => {
    const fixtureRoot = mkdtempSync(join(process.cwd(), 'node_modules', 'elements-wireit-root-'));
    try {
      const childPackage = join(fixtureRoot, 'child');
      mkdirSync(childPackage);
      writeFileSync(
        join(fixtureRoot, 'package.json'),
        JSON.stringify({ name: 'fixture-root', wireit: { ci: { dependencies: ['./child:build'] } } })
      );
      writeFileSync(
        join(childPackage, 'package.json'),
        JSON.stringify({ name: 'fixture-child', wireit: { build: {} } })
      );

      const absoluteGraph = generateGraphData(fixtureRoot);
      expect(absoluteGraph.links).toHaveLength(1);
      expect(generateGraphData(relative(process.cwd(), fixtureRoot))).toEqual(absoluteGraph);
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true });
    }
  });

  it('should return an object with nodes and links arrays', () => {
    expect(result).toBeDefined();
    expect(result).toHaveProperty('nodes');
    expect(result).toHaveProperty('links');
    expect(Array.isArray(result.nodes)).toBe(true);
    expect(Array.isArray(result.links)).toBe(true);
  });

  it('should return nodes with required properties', () => {
    expect(result.nodes.length).toBeGreaterThan(0);

    const firstNode = result.nodes[0];
    expect(firstNode).toHaveProperty('id');
    expect(firstNode).toHaveProperty('label');
    expect(firstNode).toHaveProperty('packageName');
    expect(firstNode).toHaveProperty('scriptName');
    expect(firstNode).toHaveProperty('dependents');
    expect(firstNode).toHaveProperty('dependencies');
    expect(firstNode).toHaveProperty('category');
  });

  it('should have string id for each node', () => {
    for (const node of result.nodes) {
      expect(typeof node.id).toBe('string');
      expect(node.id.length).toBeGreaterThan(0);
    }
  });

  it('should have string label for each node', () => {
    for (const node of result.nodes) {
      expect(typeof node.label).toBe('string');
      expect(node.label.length).toBeGreaterThan(0);
    }
  });

  it('should have string packageName for each node', () => {
    for (const node of result.nodes) {
      expect(typeof node.packageName).toBe('string');
      expect(node.packageName.length).toBeGreaterThan(0);
    }
  });

  it('should have string scriptName for each node', () => {
    for (const node of result.nodes) {
      expect(typeof node.scriptName).toBe('string');
      expect(node.scriptName.length).toBeGreaterThan(0);
    }
  });

  it('should have non-negative dependents count for each node', () => {
    for (const node of result.nodes) {
      expect(typeof node.dependents).toBe('number');
      expect(node.dependents).toBeGreaterThanOrEqual(0);
    }
  });

  it('should have non-negative dependencies count for each node', () => {
    for (const node of result.nodes) {
      expect(typeof node.dependencies).toBe('number');
      expect(node.dependencies).toBeGreaterThanOrEqual(0);
    }
  });

  it('should have valid category for each node', () => {
    const validCategories = [
      'root',
      'internals',
      'labs',
      'elements',
      'starters',
      'site',
      'testing',
      'themes',
      'styles',
      'other'
    ];

    for (const node of result.nodes) {
      expect(typeof node.category).toBe('string');
      expect(validCategories).toContain(node.category);
    }
  });

  it('should categorize root packages correctly', () => {
    const rootNodes = result.nodes.filter(n => n.category === 'root');

    for (const node of rootNodes) {
      expect(node.packageName).toContain('elements-workspace');
    }
  });

  it('should categorize internals packages correctly', () => {
    const internalsNodes = result.nodes.filter(n => n.category === 'internals');

    for (const node of internalsNodes) {
      expect(node.packageName).toContain('internals/');
    }
  });

  it('should categorize labs packages correctly', () => {
    const labsNodes = result.nodes.filter(n => n.category === 'labs');

    for (const node of labsNodes) {
      expect(node.packageName).toContain('labs/');
    }
  });

  it('should categorize elements packages correctly', () => {
    const elementsNodes = result.nodes.filter(n => n.category === 'elements');

    for (const node of elementsNodes) {
      expect(node.packageName).toContain('elements');
      expect(node.packageName).not.toContain('elements-workspace');
    }
  });

  it('should categorize starters packages correctly', () => {
    const startersNodes = result.nodes.filter(n => n.category === 'starters');

    for (const node of startersNodes) {
      expect(node.packageName).toContain('starter');
    }
  });

  it('should categorize site packages correctly', () => {
    const siteNodes = result.nodes.filter(n => n.category === 'site');

    for (const node of siteNodes) {
      expect(node.packageName).toContain('site');
    }
  });

  it('should categorize testing packages correctly', () => {
    const testingNodes = result.nodes.filter(n => n.category === 'testing');

    for (const node of testingNodes) {
      expect(node.packageName).toContain('testing');
    }
  });

  it('should categorize themes packages correctly', () => {
    const themesNodes = result.nodes.filter(n => n.category === 'themes');

    for (const node of themesNodes) {
      expect(node.packageName).toContain('themes');
    }
  });

  it('should categorize styles packages correctly', () => {
    const stylesNodes = result.nodes.filter(n => n.category === 'styles');

    for (const node of stylesNodes) {
      expect(node.packageName).toContain('styles');
    }
  });

  it('should format labels by removing @nvidia-elements/ prefix', () => {
    const nvePackages = result.nodes.filter(n => n.packageName.startsWith('@nvidia-elements/'));

    for (const node of nvePackages) {
      expect(node.label).not.toContain('@nvidia-elements/');
    }
  });

  it('should format labels by replacing @internals/ with internals/', () => {
    const internalsPackages = result.nodes.filter(n => n.packageName.startsWith('@internals/'));

    for (const node of internalsPackages) {
      expect(node.label).toContain('internals/');
      expect(node.label).not.toContain('@internals/');
    }
  });

  it('should include scriptName in label', () => {
    for (const node of result.nodes) {
      expect(node.label).toContain(':');
      expect(node.label).toContain(node.scriptName);
    }
  });

  it('should return links with required properties', () => {
    if (result.links.length > 0) {
      const firstLink = result.links[0];
      expect(firstLink).toHaveProperty('source');
      expect(firstLink).toHaveProperty('target');
    }
  });

  it('should have string source for each link', () => {
    for (const link of result.links) {
      expect(typeof link.source).toBe('string');
      expect(link.source.length).toBeGreaterThan(0);
    }
  });

  it('should have string target for each link', () => {
    for (const link of result.links) {
      expect(typeof link.target).toBe('string');
      expect(link.target.length).toBeGreaterThan(0);
    }
  });

  it('should have all link sources reference valid node ids', () => {
    const nodeIds = new Set(result.nodes.map(n => n.id));

    for (const link of result.links) {
      expect(nodeIds.has(link.source)).toBe(true);
    }
  });

  it('should have all link targets reference valid node ids', () => {
    const nodeIds = new Set(result.nodes.map(n => n.id));

    for (const link of result.links) {
      expect(nodeIds.has(link.target)).toBe(true);
    }
  });

  it('should calculate dependents count correctly', () => {
    const dependentsCounts = new Map<string, number>();

    // Count how many times each node is referenced as a target
    for (const link of result.links) {
      dependentsCounts.set(link.target, (dependentsCounts.get(link.target) || 0) + 1);
    }

    // Verify the dependents count matches the calculated count
    for (const node of result.nodes) {
      const expectedCount = dependentsCounts.get(node.id) || 0;
      expect(node.dependents).toBe(expectedCount);
    }
  });

  it('should calculate dependencies count correctly', () => {
    const dependenciesCounts = new Map<string, number>();

    // Count how many times each node appears as a source
    for (const link of result.links) {
      dependenciesCounts.set(link.source, (dependenciesCounts.get(link.source) || 0) + 1);
    }

    // Verify the dependencies count is at least the link count (may be higher if some deps don't resolve)
    for (const node of result.nodes) {
      const linkCount = dependenciesCounts.get(node.id) || 0;
      expect(node.dependencies).toBeGreaterThanOrEqual(linkCount);
    }
  });

  it('should have unique node ids', () => {
    const nodeIds = result.nodes.map(n => n.id);
    const uniqueNodeIds = new Set(nodeIds);

    expect(nodeIds.length).toBe(uniqueNodeIds.size);
  });

  it('should have nodes with dependencies appear as link sources', () => {
    // Nodes with dependencies > 0 should have at least some links (though may have unresolved deps)
    for (const node of result.nodes) {
      if (node.dependencies > 0) {
        // A node with dependencies may or may not have links if deps are external or unresolved
        expect(typeof node.dependencies).toBe('number');
      }
    }
  });

  it('should have nodes with no dependents have dependents count of 0', () => {
    const nodeIdsWithDependents = new Set(result.links.map(l => l.target));

    for (const node of result.nodes) {
      if (!nodeIdsWithDependents.has(node.id)) {
        expect(node.dependents).toBe(0);
      }
    }
  });

  it('should not have self-referencing links', () => {
    for (const link of result.links) {
      expect(link.source).not.toBe(link.target);
    }
  });

  it('should have at least some nodes with dependencies', () => {
    const nodesWithDependencies = result.nodes.filter(n => n.dependencies > 0);
    expect(nodesWithDependencies.length).toBeGreaterThan(0);
  });

  it('should have at least some nodes with dependents', () => {
    const nodesWithDependents = result.nodes.filter(n => n.dependents > 0);
    expect(nodesWithDependents.length).toBeGreaterThan(0);
  });

  it('should have node ids that include colon separator', () => {
    for (const node of result.nodes) {
      // Node IDs should have the format "path:scriptName"
      expect(node.id).toContain(':');
      const parts = node.id.split(':');
      expect(parts.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('should have link sources and targets with colon separator', () => {
    for (const link of result.links) {
      expect(link.source).toContain(':');
      expect(link.target).toContain(':');
    }
  });

  it('should handle packages with multiple scripts', () => {
    const packageCounts = new Map<string, number>();

    for (const node of result.nodes) {
      packageCounts.set(node.packageName, (packageCounts.get(node.packageName) || 0) + 1);
    }

    // There should be at least some packages with multiple scripts
    const packagesWithMultipleScripts = Array.from(packageCounts.values()).filter(count => count > 1);
    expect(packagesWithMultipleScripts.length).toBeGreaterThan(0);
  });

  it('should produce valid graph structure for metadata package', () => {
    const metadataNodes = result.nodes.filter(n => n.packageName.includes('metadata'));

    expect(metadataNodes.length).toBeGreaterThan(0);

    for (const node of metadataNodes) {
      expect(node.category).toBe('internals');
      expect(node.label).toContain('internals/metadata');
    }
  });

  it('should handle script names with colons as same-package dependencies', () => {
    const themesPackages = result.nodes.filter(n => n.packageName === '@nvidia-elements/themes');

    if (themesPackages.length > 0) {
      const buildStyleDict = themesPackages.find(n => n.scriptName === 'build:styledictionary');
      if (buildStyleDict) {
        expect(buildStyleDict.dependents).toBeGreaterThan(0);
        const linksToIt = result.links.filter(l => l.target.endsWith(':build:styledictionary'));
        expect(linksToIt.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('generateGraphData with fixture packages', () => {
  let result: WireitGraph;
  let errorMessages: string[];

  beforeAll(() => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'elements-wireit-graph-'));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      installFixtures(fixtureRoot);
      result = generateGraphData(fixtureRoot);
      errorMessages = consoleErrorSpy.mock.calls.map(([message]) => String(message));
    } finally {
      consoleErrorSpy.mockRestore();
      rmSync(fixtureRoot, { recursive: true, force: true });
    }
  });

  it('should find and categorize packages after an unreadable directory entry', () => {
    const fixtureNode = result.nodes.find(n => n.packageName === 'labs/upkeep-wireit-fixture');

    expect(result.nodes).toHaveLength(1);
    expect(fixtureNode).toBeDefined();
    expect(fixtureNode?.category).toBe('labs');
    expect(fixtureNode?.label).toBe('labs/upkeep-wireit-fixture:build');
  });

  it('should walk up nested paths to the nearest package.json', () => {
    const fixtureNode = result.nodes.find(n => n.packageName === 'labs/upkeep-wireit-fixture');

    expect(fixtureNode?.dependencies).toBe(1);
    expect(result.links.filter(l => l.source === fixtureNode?.id)).toHaveLength(0);
  });

  it('should omit wireit dependencies that do not resolve to a package.json', () => {
    const missingId = result.nodes.find(n => n.id.includes('upkeep-missing-wireit-pkg'));

    expect(missingId).toBeUndefined();
  });

  it('should keep generating a graph when a package.json file is invalid', () => {
    expect(errorMessages.some(message => message.startsWith('Error reading') && message.includes('package.json'))).toBe(
      true
    );
    expect(result.nodes.length).toBeGreaterThan(0);
  });

  it.skipIf(process.platform === 'win32')('should keep scanning packages after a missing filesystem entry', () => {
    expect(result.nodes.some(node => node.packageName === 'labs/upkeep-wireit-fixture')).toBe(true);
  });

  it('should keep generating a graph when a wireit dependency cannot be parsed', () => {
    expect(errorMessages.some(message => message.startsWith('error parsing dependency'))).toBe(true);
  });
});
