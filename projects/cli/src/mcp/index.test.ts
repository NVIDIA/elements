// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { serveStdio } from '@modelcontextprotocol/server/stdio';
import { describe, it, expect, assert, vi, beforeEach, afterEach } from 'vitest';

const {
  mockRegisterTool,
  mockRegisterPrompt,
  mockRegisterResource,
  mockRegisterCapabilities,
  mockServeStdio,
  mockNotify,
  mcpTool,
  cliTool,
  allTool,
  uiTool,
  mockPrompt
} = vi.hoisted(() => {
  const stdioHandle = { close: vi.fn().mockResolvedValue(undefined) };

  const createMockTool = (overrides: Record<string, unknown>) => {
    const fn = vi.fn().mockResolvedValue({ status: 'complete', result: 'test' });
    Object.assign(fn, {
      metadata: {
        support: 3,
        summary: 'Test',
        description: 'Test description',
        title: 'Test',
        toolName: 'test_tool',
        command: 'test.tool',
        inputSchema: { type: 'object', properties: { name: { type: 'string' } } },
        ...overrides
      }
    });
    return fn;
  };

  return {
    mockRegisterTool: vi.fn(),
    mockRegisterPrompt: vi.fn(),
    mockRegisterResource: vi.fn(),
    mockRegisterCapabilities: vi.fn(),
    mockServeStdio: vi.fn<typeof serveStdio>(factory => {
      void factory({ era: 'modern' });
      return stdioHandle;
    }),
    mockNotify: vi.fn().mockResolvedValue(undefined),
    mcpTool: createMockTool({
      support: 1,
      toolName: 'mcp_tool',
      command: 'mcp.tool',
      title: 'MCP Tool',
      summary: 'MCP only',
      inputSchema: undefined
    }),
    cliTool: createMockTool({
      support: 2,
      toolName: 'cli_tool',
      command: 'cli_tool',
      title: 'CLI Tool',
      summary: 'CLI only'
    }),
    allTool: createMockTool({
      support: 3,
      toolName: 'all_tool',
      command: 'all.tool',
      title: 'All Tool',
      summary: 'All support',
      outputSchema: { type: 'string' }
    }),
    uiTool: createMockTool({
      support: 1,
      toolName: 'mcp_ui_tool',
      command: 'mcp.ui.tool',
      title: 'MCP UI Tool',
      summary: 'MCP UI-enabled tool',
      app: { resourceUri: 'ui://elements/example-preview' }
    }),
    mockPrompt: {
      name: 'test-prompt',
      title: 'Test Prompt',
      description: 'A test prompt',
      argsSchema: { type: 'object', properties: {} },
      handler: vi.fn().mockResolvedValue({ messages: [] })
    }
  };
});

vi.mock('@modelcontextprotocol/server', () => ({
  McpServer: vi.fn(function () {
    return {
      registerTool: mockRegisterTool,
      registerPrompt: mockRegisterPrompt,
      registerResource: mockRegisterResource,
      server: { registerCapabilities: mockRegisterCapabilities }
    };
  })
}));

vi.mock('@modelcontextprotocol/server/stdio', () => ({
  serveStdio: mockServeStdio
}));

vi.mock('@internals/tools', async () => {
  const { default: zod } = await import('zod');
  return {
    tools: [mcpTool, cliTool, allTool, uiTool],
    prompts: [mockPrompt],
    jsonSchemaToZod: vi.fn(() => zod.object({})),
    ToolSupport: { None: 0, MCP: 1, CLI: 2, All: 3 }
  };
});

const createRequestContext = () => ({
  mcpReq: {
    _meta: {},
    notify: mockNotify
  }
});

function getRegisteredToolHandler() {
  const [call] = mockRegisterTool.mock.calls;
  assert.exists(call, 'Expected a tool registration');
  return call[2];
}

describe('MCP server', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.ELEMENTS_ENV;
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should set ELEMENTS_ENV to "mcp"', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    expect(process.env.ELEMENTS_ENV).toBe('mcp');
  });

  it('should only register tools with MCP support', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    expect(mockRegisterTool).toHaveBeenCalledTimes(3);
    expect(mockRegisterTool).toHaveBeenCalledWith('mcp_tool', expect.any(Object), expect.any(Function));
    expect(mockRegisterTool).toHaveBeenCalledWith('all_tool', expect.any(Object), expect.any(Function));
    expect(mockRegisterTool).toHaveBeenCalledWith('mcp_ui_tool', expect.any(Object), expect.any(Function));
  });

  it('should not register CLI-only tools', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const registeredNames = mockRegisterTool.mock.calls.map((call): unknown => call[0]);
    expect(registeredNames).not.toContain('cli_tool');
  });

  it('should register tools with correct config', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const allToolCall = mockRegisterTool.mock.calls.find(call => call[0] === 'all_tool');
    assert.exists(allToolCall, 'Expected all_tool to be registered');
    expect(allToolCall[1]).toEqual(
      expect.objectContaining({
        title: 'All Tool',
        description: 'Test description'
      })
    );
  });

  it('should register tools without inputSchema using an empty Zod object', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    // mcpTool has no inputSchema — should still register without error
    const mcpToolCall = mockRegisterTool.mock.calls.find(call => call[0] === 'mcp_tool');
    assert.exists(mcpToolCall, 'Expected mcp_tool to be registered');
    expect(mcpToolCall[1].inputSchema.shape).toEqual({});
  });

  it('should register prompts', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    expect(mockRegisterPrompt).toHaveBeenCalledTimes(1);
    expect(mockRegisterPrompt).toHaveBeenCalledWith(
      'test-prompt',
      expect.objectContaining({
        title: 'Test Prompt',
        description: 'A test prompt'
      }),
      expect.any(Function)
    );
  });

  it('should invoke prompt handler with params', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const [promptCall] = mockRegisterPrompt.mock.calls;
    assert.exists(promptCall, 'Expected a prompt registration');
    const handler = promptCall[2];
    const result = await handler({ arg: 'value' });
    expect(mockPrompt.handler).toHaveBeenCalledWith({ arg: 'value' });
    expect(result).toEqual({ messages: [] });
  });

  it('should serve an MCP server factory over stdio', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    expect(mockServeStdio).toHaveBeenCalledWith(expect.any(Function), {
      onerror: expect.any(Function)
    });
  });

  it('should return string result as text content', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const handler = getRegisteredToolHandler();
    const result = await handler({}, createRequestContext());
    expect(result).toEqual({
      structuredContent: { status: 'complete', result: 'test' },
      content: [{ type: 'text', text: 'test' }]
    });
  });

  it('should return JSON for error responses', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const handler = getRegisteredToolHandler();
    const errorResult = { status: 'error', message: 'failed' };
    mcpTool.mockResolvedValueOnce(errorResult);
    const result = await handler({}, createRequestContext());
    expect(result.content[0].text).toBe(JSON.stringify(errorResult));
  });

  it('should return JSON for non-string results', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const handler = getRegisteredToolHandler();
    const objResult = { status: 'complete', result: { key: 'value' } };
    mcpTool.mockResolvedValueOnce(objResult);
    const result = await handler({}, createRequestContext());
    expect(result.content[0].text).toBe(JSON.stringify(objResult));
  });

  it('should omit undefined values before returning structured content', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const handler = getRegisteredToolHandler();
    mcpTool.mockResolvedValueOnce({
      status: 'complete',
      result: [{ name: 'nve-button', markdown: undefined, changelog: undefined, manifest: { tagName: 'nve-button' } }]
    });

    const result = await handler({}, createRequestContext());
    const expected = { status: 'complete', result: [{ name: 'nve-button', manifest: { tagName: 'nve-button' } }] };
    expect(result.structuredContent).toEqual(expected);
    expect(result.content[0].text).toBe(JSON.stringify(expected));
  });

  it('should report progress through the v2 request context', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const handler = getRegisteredToolHandler();
    const params: Record<string, unknown> = {};
    await handler(params, {
      mcpReq: {
        _meta: { progressToken: 'progress-token' },
        notify: mockNotify
      }
    });

    if (typeof params.onProgress !== 'function') {
      throw new TypeError('Expected an onProgress callback');
    }
    params.onProgress('Loading metadata');

    expect(mockNotify).toHaveBeenCalledWith({
      method: 'notifications/progress',
      params: {
        progressToken: 'progress-token',
        progress: 1,
        message: 'Loading metadata'
      }
    });
  });

  it('should advertise the io.modelcontextprotocol/ui extension capability', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    expect(mockRegisterCapabilities).toHaveBeenCalledWith({
      extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } }
    });
  });

  it('should register the MCP UI resources', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    [
      {
        name: 'nve-mcp-examples-render',
        uri: 'ui://elements/example-preview',
        title: 'Elements Example Preview'
      },
      {
        name: 'nve-mcp-api-icons-list',
        uri: 'ui://elements/icons-list',
        title: 'Elements Icons List'
      },
      {
        name: 'nve-mcp-api-tokens-list',
        uri: 'ui://elements/tokens-list',
        title: 'Elements Token Explorer'
      }
    ].forEach(({ name, uri, title }) => {
      const resourceCall = mockRegisterResource.mock.calls.find(call => call[0] === name);
      expect(resourceCall).toBeDefined();
      const [, registeredUri, config, handler] = resourceCall!;
      expect(registeredUri).toBe(uri);
      expect(config).toMatchObject({ mimeType: 'text/html;profile=mcp-app' });
      const result = handler();
      expect(result.contents[0]).toMatchObject({
        uri,
        mimeType: 'text/html;profile=mcp-app'
      });
      expect(result.contents[0].text).toContain('<!doctype html>');
      expect(result.contents[0].text).toContain(`<title>${title}</title>`);
    });
  });

  it('should keep the example preview element decoupled from the MCP UI client', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const resourceCall = mockRegisterResource.mock.calls.find(call => call[0] === 'nve-mcp-examples-render');
    const [, , , handler] = resourceCall!;
    const result = handler();
    const html = result.contents[0].text;
    const elementScript = html.slice(
      html.indexOf('class ElementsExamplePreview'),
      html.indexOf("customElements.define('nve-mcp-examples-render'")
    );
    const clientScript = html.slice(html.indexOf('const app = new App'));

    expect(elementScript).not.toContain('callServerTool');
    expect(elementScript).not.toContain('handleToolInput');
    expect(elementScript).not.toContain('handleToolResult');
    expect(elementScript).not.toContain('structuredContent');
    expect(elementScript).not.toMatch(/this\.client\s*=/);
    expect(clientScript).toContain("app.addEventListener('toolinput'");
    expect(clientScript).toContain("app.addEventListener('toolresult'");
    expect(clientScript).toContain("app.addEventListener('hostcontextchanged'");
    expect(clientScript).toContain('await app.connect()');
    expect(clientScript).toContain('applyHostContext(app.getHostContext())');
    expect(clientScript).toContain('app.callServerTool');
    expect(clientScript).toContain("name: 'examples_get'");
    expect(clientScript).toContain('lintMessages');
    expect(clientScript).not.toContain('preview.template = pendingTemplate');
  });

  it('should keep the icons list element decoupled from the MCP UI client', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const resourceCall = mockRegisterResource.mock.calls.find(call => call[0] === 'nve-mcp-api-icons-list');
    const [, , , handler] = resourceCall!;
    const result = handler();
    const html = result.contents[0].text;
    const elementScript = html.slice(
      html.indexOf('class ElementsIconsList'),
      html.indexOf("customElements.define('nve-mcp-api-icons-list'")
    );
    const clientScript = html.slice(html.indexOf('const app = new App'));

    expect(elementScript).toContain("new CustomEvent('icons-request'");
    expect(elementScript).not.toContain('callServerTool');
    expect(elementScript).not.toContain('handleToolResult');
    expect(elementScript).not.toContain('structuredContent');
    expect(elementScript).not.toMatch(/this\.client\s*=/);
    expect(clientScript).toContain("app.addEventListener('toolresult'");
    expect(clientScript).toContain("app.addEventListener('hostcontextchanged'");
    expect(clientScript).toContain('await app.connect()');
    expect(clientScript).toContain('applyHostContext(app.getHostContext())');
    expect(clientScript).toContain('app.callServerTool');
    expect(clientScript).toContain("iconList.addEventListener('icons-request'");
  });

  it('should keep the tokens list element decoupled from the MCP UI client', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const resourceCall = mockRegisterResource.mock.calls.find(call => call[0] === 'nve-mcp-api-tokens-list');
    const [, , , handler] = resourceCall!;
    const result = handler();
    const html = result.contents[0].text;
    const elementScript = html.slice(
      html.indexOf('class ElementsTokensList'),
      html.indexOf("customElements.define('nve-mcp-api-tokens-list'")
    );
    const clientScript = html.slice(html.indexOf('const app = new App'));

    expect(elementScript).toContain("new CustomEvent('tokens-request'");
    expect(elementScript).not.toContain('callServerTool');
    expect(elementScript).not.toContain('handleToolInput');
    expect(elementScript).not.toContain('handleToolResult');
    expect(elementScript).not.toContain('structuredContent');
    expect(elementScript).not.toMatch(/this\.client\s*=/);
    expect(clientScript).toContain("app.addEventListener('toolinput'");
    expect(clientScript).toContain("app.addEventListener('toolresult'");
    expect(clientScript).toContain("app.addEventListener('hostcontextchanged'");
    expect(clientScript).toContain('await app.connect()');
    expect(clientScript).toContain('applyHostContext(app.getHostContext())');
    expect(clientScript).toContain('app.callServerTool');
    expect(clientScript).toContain("tokenList.addEventListener('tokens-request'");
  });

  it('should attach _meta.ui to tools that declare MCP UI metadata', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const uiToolCall = mockRegisterTool.mock.calls.find(call => call[0] === 'mcp_ui_tool');
    expect(uiToolCall![1]._meta).toEqual({ ui: { resourceUri: 'ui://elements/example-preview' } });
  });

  it('should leave _meta undefined for tools without MCP UI metadata', async () => {
    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const mcpToolCall = mockRegisterTool.mock.calls.find(call => call[0] === 'mcp_tool');
    expect(mcpToolCall![1]._meta).toBeUndefined();
  });

  it('should exit on stdio error', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { startMcpServer } = await import('./index.js');
    await startMcpServer();
    const onerror = mockServeStdio.mock.calls[0]?.[1]?.onerror;
    assert.exists(onerror, 'Expected a stdio error handler');
    const error = new Error('Connection failed');
    onerror(error);

    expect(errorSpy).toHaveBeenCalledWith(error);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});
