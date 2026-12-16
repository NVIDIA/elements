import { execFileSync } from 'node:child_process';

import commitlintConfig from '../../../commitlint.config.js';

const nonLibraryScopes = new Set(['ci', 'deps', 'docs', 'internals', 'pages', 'playground', 'starters']);
const libraryScopes = new Set(commitlintConfig.rules['scope-enum'][2].filter(scope => !nonLibraryScopes.has(scope)));
const commitTypes = new Set(commitlintConfig.rules['type-enum'][2]);
const librarySourceDirectories = new Set(['src', 'build']);
const cliInstallers = new Set(['projects/cli/install.ps1', 'projects/cli/install.sh']);
const supportingFiles = new Set([
  'AGENTS.md',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'DEVELOPMENT.md',
  'LICENSE',
  'LICENSE.md',
  'NOTICE',
  'NOTICE.md',
  'README.md',
  'go.mod',
  'go.sum',
  'package-lock.json',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'pyproject.toml',
  'uv.lock',
  'yarn.lock'
]);

// Disabling rename detection reports both the removed and added paths of a move.
const diffOptions = ['--name-only', '-z', '--no-renames', '--no-relative'];

function git(args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

function getPackageScope(file) {
  const parts = file.split('/');
  const [root, scope, directory] = parts;
  if (root !== 'projects' || supportingFiles.has(parts.at(-1))) {
    return;
  }
  if (scope === 'starters' || (libraryScopes.has(scope) && librarySourceDirectories.has(directory))) {
    return scope;
  }
  if (scope === 'scene' && directory === 'performance') {
    return scope;
  }
  return cliInstallers.has(file) ? scope : undefined;
}

function getSubjectIssue(subject, scope) {
  const [, type, actual, suffix] = /^([a-z]+)\(([^()]+)\)(!?: \s*\S.*)/s.exec(subject) ?? [];
  if (commitTypes.has(type)) {
    if (actual === scope) {
      return;
    }
    const correctedSubject = `${type}(${scope})${suffix}`;
    return `Reword this commit to ${JSON.stringify(correctedSubject)}.`;
  }
  if (/^(?:amend|fixup|squash)! /.test(subject)) {
    return `Squash this commit into its target and use scope "${scope}" in the final subject.`;
  }
  return `Reword this commit using <type>(${scope}): <subject>. Supported types are ${[...commitTypes].join(', ')}.`;
}

function getScopeIssue(paths, subject) {
  const filesByScope = Map.groupBy(paths.split('\0').filter(Boolean), getPackageScope);
  filesByScope.delete(undefined);
  if (filesByScope.size === 0) {
    return;
  }

  const [scope] = filesByScope.keys();
  const action =
    filesByScope.size > 1
      ? 'Split the changes into one commit per package scope on this branch.'
      : getSubjectIssue(subject, scope);
  if (!action) {
    return;
  }

  const groups = [...filesByScope].flatMap(([scope, files]) => [
    `  <type>(${scope}): <subject>`,
    ...files.map(file => `    ${JSON.stringify(file)}`)
  ]);
  return [action, 'Changed files by required subject format', ...groups].join('\n');
}

function resolveCommit(ref, label) {
  try {
    return git(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).trim();
  } catch (error) {
    throw new Error(
      `Could not resolve the ${label} commit ${JSON.stringify(ref)}. Use a ref available in this checkout.\n${error.message}`
    );
  }
}

function checkRange(baseRef, headRef) {
  const base = resolveCommit(baseRef, 'base');
  const head = resolveCommit(headRef, 'head');
  const commits = git(['rev-list', '--reverse', '--topo-order', '--no-merges', `${base}..${head}`, '--']);
  const issues = [];
  for (const commit of commits.trim().split('\n').filter(Boolean)) {
    const paths = git(['diff-tree', '--root', '--no-commit-id', '-r', ...diffOptions, commit, '--']);
    const message = git(['show', '--no-patch', '--format=%B', commit, '--']);
    const subject = message.trimStart().split(/\r?\n/, 1)[0];
    const issue = getScopeIssue(paths, subject);
    if (issue) {
      issues.push(`Commit ${commit}\nSubject ${JSON.stringify(subject)}\n${issue}`);
    }
  }
  return issues;
}

try {
  const args = process.argv.slice(2);
  if (args.length !== 2) {
    throw new Error('Usage: node commit-scope.js <base> <head>');
  }
  const issues = checkRange(...args);
  if (issues.length) {
    console.error(issues.join('\n\n'));
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`Commit scope check failed. ${error.message}`);
  process.exitCode = 1;
}
