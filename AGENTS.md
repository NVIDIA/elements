# AGENTS.md

This file provides guidance to AI Agents when working with code in this repository.

## Instruction Precedence for Agents

When instructions conflict, follow this order (highest to lowest):

1. Runtime or platform constraints from the agent host
2. Repository agent rules in `AGENTS.md`
3. Task-specific skill instructions in `.claude/skills/*/SKILL.md`
4. Documents explicitly required by a selected skill (for example, docs in `projects/site/src/docs/internal/guidelines/`)
5. General project documentation such as `README.md`

Notes:

- `README.md` is primarily for orientation and setup; it does not override agent policy.
- If a skill names a guideline to read before a task, treat that guideline as required for that task.
- If two same-level sources conflict, prefer the more specific and recently maintained source, and note the assumption in your response.

## Repository Overview

Elements is a design language for AI/ML factories built as a monorepo containing framework agnostic Web Components (Lit), themes, styles, testing utilities, and starter templates. The repository uses pnpm workspaces with Wireit for build orchestration and Semantic Release for automated versioning/publishing.

## Environment Requirements

- **mise**: Toolchain manager for local development and CI (`mise.toml`)
- **Node.js**: Version managed via mise and validated against `.nvmrc` and `package.json` engines
- **pnpm**: Version managed via mise and validated against `package.json`
- **Go**: Version managed via mise for the Go starter
- **Git LFS**: Required for visual test screenshots and videos (`.gitattributes` defines tracked files)
- **Playwright**: Browser-based testing uses Chromium (installed via prepare script)
- **Vale**: Prose linter for documentation and JSDoc (managed via mise)

## Common Commands

### Repository Setup

```shell
# Install required tools and run CI
curl https://mise.run | sh
# If mise is not on PATH yet, use ~/.local/bin/mise for the setup commands.
mise trust
mise run setup
```

### Building and Testing

```shell
# Run full CI pipeline locally (lint, build, test)
mise exec -- pnpm run ci

# Run CI, then validate the Wireit cache
mise exec -- pnpm run ci:all

# Run all lighthouse tests
mise exec -- pnpm run lighthouse

# Clean ignored files and reinstall dependencies (does not build or test; run ci afterward)
mise run reset

# Format code
mise exec -- pnpm run format
mise exec -- pnpm run format:fix

# Prose lint (documentation and JSDoc)
mise exec -- pnpm run lint:vale
```

### Individual Project Commands

Each project has a `DEVELOPMENT.md` file with the authoritative list of available pnpm scripts for that project. Consult `projects/<name>/DEVELOPMENT.md` before running commands. The common commands below are a quick reference. Run them from within the specific project directory (for example, `cd projects/core`):

```shell
# Development watch mode
mise exec -- pnpm run dev

# Build project
mise exec -- pnpm run build

# Run unit tests
mise exec -- pnpm run test

# Run single test suite
mise exec -- pnpm run test -- src/badge/badge.test.ts

# Run accessibility tests
mise exec -- pnpm run test:axe

# Run lighthouse performance tests
mise exec -- pnpm run test:lighthouse

# Run visual regression tests
mise exec -- pnpm run test:visual

# Run SSR tests
mise exec -- pnpm run test:ssr

# Lint project
mise exec -- pnpm run lint
mise exec -- pnpm run lint:fix
```

## Architecture

### Monorepo Structure

The repository contains a top-level workspace with individual project directories:

- `/projects/core` - Core Elements Web Components library (Lit-based)
- `/projects/forms` - Form control utilities, mixins, and schema validation
- `/projects/themes` - Theme tokens and CSS custom properties
- `/projects/styles` - CSS utilities for layout and typography
- `/projects/starters` - Starter templates for supported frameworks, including React, Angular, Vue, and Svelte
- `/projects/cli` - Command-line tooling for Elements development and project scaffolding
- `/projects/create` - `npm create @nvidia-elements` wrapper around CLI project creation
- `/projects/code` - Code authoring components, including syntax-highlighted code blocks
- `/projects/markdown` - Markdown components and utilities
- `/projects/media` - Media playback UI components
- `/projects/lint` - Elements lint configurations and custom rules
- `/projects/monaco` - Monaco editor integration
- `/projects/pages` - GitHub Pages deployment project
- `/projects/pi` - Native Pi extension and Elements agent tools
- `/projects/foundations` - Shared foundational components and utilities for NVIDIA UI libraries and custom component development
- `/projects/viewport` - Viewport for spatial content with pan and zoom navigation
- `/projects/plot` - Plot components (private, unreleased)
- `/projects/scene` - Scene components (private, unreleased)
- `/projects/site` - Documentation site (11ty)
- `/projects/internals` - Internal tooling (vite configs, eslint, patterns, metadata)

### Build System

- **pnpm** - Package manager with workspaces
- **Wireit** - Build orchestration with caching and dependency management
- **Vite** - Build tool for compiling TypeScript and bundling
- **Semantic Release** - Automated versioning and publishing based on conventional commits

Wireit configurations in each `package.json` define dependencies between projects. The build system intelligently rebuilds only what changed.

### Release Process

Releases are fully automated:

1. Commits follow conventional commit format: `type(scope): message`
2. Types: `fix` (patch), `feat` (minor), `chore` (no release)
3. Scopes map to project names: `core`, `themes`, `forms`, `cli`, `code`, etc.
4. Semantic Release analyzes commits and publishes packages
5. Changelogs are auto-generated from commit messages
6. More than one package can release in a single merge with dependency ordering

Releases happen automatically after CI passes on merge to `main`. No manual version bumping.

## Development Guidelines

### Branch Naming

Branches should use `topic/` prefix for merge requests unless instructed otherwise:

```shell
git checkout -b topic/fix-button-accessibility
```

### Commit Messages

Follow conventional commit format with **lowercase subjects** (enforced by commitlint):

```shell
git commit -s -m "fix(core): resolve keyboard navigation in dropdown"
git commit -s -m "feat(themes): add dark mode color tokens"
git commit -s -m "chore(docs): update component examples"
```

Every commit needs a `Signed-off-by:` trailer. Pass `-s` to add it. The `commit-msg` hook checks the trailer before Commitlint runs. The `pre-push` hook checks outgoing commits. If you skipped hook installation during setup, run `mise exec -- node .husky/install.mjs` from the repository root.

**Important:** the subject line (first line after `type(scope):`) must be entirely lowercase. Avoid starting with proper nouns or using uppercase letters. For example, use "add feature," not "Add feature," and "update api," not "Update API."

**Commit types:**

- `fix` - Bug fixes, performance fixes (triggers patch release)
- `feat` - New features, components, APIs (triggers minor release)
- `chore` - Non-production code modifications, build tooling, documentation (no release)

**Common scopes** (`commitlint.config.js` holds the complete list):

- `docs` - 11ty docs site and landing page (`/projects/site`)
- `core` - Core Elements library (`/projects/core`)
- `themes` - Theme tokens (`/projects/themes`)
- `styles` - CSS utilities (`/projects/styles`)
- `starters` - Starter templates (`/projects/starters`)
- `cli` - Command-line tooling (`/projects/cli`)
- `code` - Code authoring components (`/projects/code`)
- `create` - `npm create @nvidia-elements` wrapper (`/projects/create`)
- `forms` - Form control utilities (`/projects/forms`)
- `lint` - Lint configurations and custom rules (`/projects/lint`)
- `markdown` - Markdown components and utilities (`/projects/markdown`)
- `media` - Media playback UI components (`/projects/media`)
- `monaco` - Monaco editor integration (`/projects/monaco`)
- `pages` - GitHub Pages deployment project (`/projects/pages`)
- `pi` - Native Pi extension (`/projects/pi`)
- `foundations` - Shared foundational components and utilities (`/projects/foundations`)
- `viewport` - Pan and zoom viewport (`/projects/viewport`)
- `plot` - Plot components (`/projects/plot`)
- `scene` - Scene components (`/projects/scene`)
- `ci` - Build/CI tooling (`/projects/internals`)

### Prose Linting (Vale)

Vale enforces consistent technical writing across documentation (`*.md`) and JSDoc comments (`*.ts`). It uses the Google developer documentation style guide and write-good rules with project-specific customizations.

Key files:

- `.vale.ini`: Root configuration defining style guides, disabled rules, and file-type settings
- `config/vale/styles/Elements/`: Custom rules (branding, terminology)
- `config/vale/styles/config/vocabularies/Elements/accept.txt`: Accepted vocabulary (project terms, component names, tech jargon)
- `mise.toml`: Toolchain versions for Vale, Node.js, pnpm, Go, and Git LFS

When adding new technical terms, component names, or abbreviations that Vale flags as misspelled, add them to `accept.txt`. Run `pnpm run lint:vale` to verify changes pass. Vale also runs as a pre-commit hook on markdown files via lint-staged.

## Documentation References

Skills name the guidelines they require, such as testing, TypeScript, examples, and API design. Read those before the task. These apply outside any one skill:

- `projects/*/DEVELOPMENT.md` - When working within a specific project; lists all available pnpm scripts for that project
- `/projects/internals/BUILD.md` - When modifying build configuration, Wireit scripts, or CI/CD pipeline
- `/projects/internals/RELEASE.md` - When creating new projects or modifying release process; covers semantic release setup, CI artifacts, commit scopes, initial tags

## Cloud Agent Specific Instructions

These notes are for cloud agents running in the prebuilt VM (dependencies already installed by the startup update script). They capture non-obvious caveats, not full setup steps.

### Toolchain access

- **mise** manages the toolchain, and the VM image already includes it. `~/.local/bin` sits on `PATH` and `mise activate` runs from `~/.bashrc`, so `node`, `pnpm`, `go`, `vale`, and `git-lfs` resolve directly. If a fresh shell ever lacks them, prefix commands with `mise exec --` (for example, `mise exec -- pnpm ...`) or run `mise run <task>`.
- Run all repo commands through mise to guarantee the pinned versions, exactly as the Individual Project Commands examples show.
