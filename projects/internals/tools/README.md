# Tools

The **@internals/tools** project is a shared utility library that provides standardized tools, utilities, and services for the Elements Design System ecosystem. It serves as the infrastructure layer that enables automation, documentation generation, and programmatic access to Elements metadata.

## Purpose

This package provides:

- **Unified services** for exposing component APIs and documentation
- **Project management** tools for scaffolding and health checks
- **Example template** management and search
- **Agent skill** installation and distribution
- **Changelog and version** information services
- **Design token** access and formatting

The package is **private** (not published to npm) and serves as shared infrastructure for `@nvidia-elements/cli`, the documentation site (`projects/site`), and starter templates.

## Architecture

The project uses a **decorator-based service architecture** that enables dynamic tool discovery and registration.

### Service Modules

Main service modules organized by functionality:

```
projects/internals/tools/src/
├── api/              # Component API documentation service
├── examples/         # Example templates and patterns service
├── skills/           # Agent skill registry, installation, and distribution
├── project/          # Project creation, update, and health checks
├── changelogs/       # Release notes and changelog service
├── tokens/           # Design tokens/CSS custom properties service
├── internal/         # Core infrastructure and utilities
└── index.ts          # Main entry point exporting all tools
```

### Core Services

#### **ApiService** (`/api/service.ts`)
- `list()` - Get all available component APIs and attributes
- `search()` - Search for specific APIs by query
- `version()` - Get latest published versions of all Elements packages
- Returns markdown or JSON format

#### **ExamplesService** (`/examples/service.ts`)
- `list()` - Get list of available example templates/patterns
- `search()` - Search example templates by name or description
- Pulls from `@internals/metadata`

#### **SkillsService** (`/skills/service.ts`)
- `install()` - Install the complete Elements skill directory in a project or for the current user
- Available as a CLI command; the MCP server does not expose skill management tools
- Uses `.agents/skills/elements/` as the source for `SKILL.md` and all reference files

#### **ProjectService** (`/project/service.ts`)
- `create()` - Generate new starter projects (React, Angular, Vue, Lit, etc.)
- `update()` - Update project dependencies to latest @nvidia-elements versions
- `health()` - Audit project for best practices and configuration issues

#### **ChangelogsService** (`/changelogs/service.ts`)
- `list()` - Get changelogs for all @nvidia-elements packages
- `search()` - Find changelogs for specific packages using fuzzy matching

#### **TokensService** (`/tokens/service.ts`)
- `list()` - Get available semantic CSS custom properties and design tokens
- Returns tokens in markdown or JSON format

### Tool System Architecture

The package implements a **decorator-based tool system**:

#### **@service() Decorator**
Marks a class as a service and auto-generates its name:
```typescript
@service()
export class ApiService { ... }
```

#### **@tool() Decorator**
Marks methods as tools with JSON Schema validation:
```typescript
@tool({
  description: 'Get list of all available APIs',
  inputSchema: { type: 'object', properties: { ... } },
  outputSchema: { type: 'object', properties: { ... } }
})
static async list(options): Promise<ToolOutput<T>> { ... }
```

#### **loadTools() Function**
Dynamically loads decorated methods and wraps them to provide:
- Consistent error handling
- Metadata generation
- Tool naming conventions (snake_case with service prefix)
- Automatic tool discovery

All tools return a standardized output:
```typescript
interface ToolOutput<T> {
  status: 'complete' | 'error';
  message?: string;
  result: T;
}
```

## Internal Utilities

The `/internal` directory provides core infrastructure:

- **`tools.ts`** - Decorator implementations and tool loading logic
- **`types.ts`** - TypeScript interfaces for ToolMetadata, Schema, and ToolOutput
- **`utils.ts`** - Utility functions (element imports and text wrapping)
- **`search.ts`** - Fuzzy matching and search algorithms
- **`prompts.ts`** - MCP prompt registration helpers

## Package Exports

The package provides modular entry points for tree-shaking:

```json
{
  ".": "./dist/index.js",                    // All tools
  "./api": "./dist/api/index.js",           // API service only
  "./examples": "./dist/examples/index.js", // Examples service only
  "./skills": "./dist/skills/index.js",
  "./project": "./dist/project/index.js",
  "./changelogs": "./dist/changelogs/index.js",
  "./tokens": "./dist/tokens/index.js"
}
```

Users can import specific services:
```typescript
import { ApiService } from '@internals/tools/api';
```

## Relationship to Other Projects

### **@internals/metadata**
Tools depends on metadata services to access:
- Component API information (ApiService)
- Published package information (ProjectsService)
- Example templates (ExamplesService)
- Design token definitions

Tools enhance this metadata by:
- Formatting for different output types (markdown, JSON)
- Searching and filtering data
- Validating user input against available options

### **@nvidia-elements/cli**
The CLI dynamically imports all tools from this package:
- Registers tools as CLI commands using Yargs
- Uses decorator metadata to generate argument parsers
- Exposes tools via Model Context Protocol (MCP) for AI assistants
- Converts JSON Schemas to Zod for runtime validation

### **projects/site**
The documentation site uses tools during build:
- **Build-time** imports `ExamplesService`, `ApiService` for static generation
- **Canvas editable** uses `PackagesService.versions()` to select preview bundles
- **Version rendering** uses `ApiService.version()` for latest package versions

### **Starter Projects**
Starter templates use tools for:
- `ExamplesService.getAll()` to populate example galleries
- `archiveStarter()` to package project templates

## Data Flow

```
@internals/metadata (raw data)
    ↓
@internals/tools (services + utilities)
    ↓
    ├─→ @nvidia-elements/cli (commands + MCP tools)
    ├─→ projects/site (11ty shortcodes + build)
    └─→ projects/starters (example galleries)
```
