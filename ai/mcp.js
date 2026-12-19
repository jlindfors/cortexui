'use strict';
// CortexUI as an MCP server (Model Context Protocol), at /mcp over Streamable HTTP. It speaks both eras of the protocol:
//   modern (2026-07-28): stateless; every request carries its version in params._meta, mirrored in the MCP-Protocol-Version,
//     Mcp-Method and Mcp-Name headers; server/discover describes the server.
//   legacy (2024-11-05 … 2025-11-25): an initialize handshake first. No sessions are kept (none are needed).
// Every answer is a single JSON object (no SSE stream): CortexUI's tools are quick. Sign-in is an API token
// (Authorization: Bearer …), checked by the caller before this runs.
const MODERN = ['2026-07-28'];
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SUPPORTED = [...MODERN, ...LEGACY];
const VKEY = 'io.modelcontextprotocol/protocolVersion';
const INSTRUCTIONS = "CortexUI is the user's notes app: daily notes (a journal page per day), pages, and objects such as people, places, links, lists, recipes, movies, books, trackers, areas and custom objects. Search before saying something is missing. Write Markdown when adding text: \"- [ ] task\" makes a task and [[Name]] links a person, page or object. Call list_object_types before creating a custom object.";

const rpcError = (id, code, message, data) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });
const unb64 = v => { const m = /^=\?base64\?(.*)\?=$/.exec(v || ''); return m ? Buffer.from(m[1], 'base64').toString('utf8') : v; };

module.exports = function makeMcp({ serverInfo, listTools }) {
  // listTools(scope) -> tools a token of that scope may use. Each request's ctx: { scope, known(name), call(name, args) -> { ok, text } }
  // (call refuses tools that are turned off or need a read and write token, with a message saying so).
  const toolDefs = scope => listTools(scope).map(t => ({
    name: t.name, title: t.title, description: t.description, inputSchema: t.input,
    annotations: { title: t.title, readOnlyHint: !t.write, destructiveHint: false, idempotentHint: !t.write, openWorldHint: false }
  }));
  const toolResult = r => ({ content: [{ type: 'text', text: r.text }], isError: !r.ok });

  // One JSON-RPC message. Returns { status, body } (body null: 202 Accepted, nothing to say).
  async function one(msg, headers, ctx) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return { status: 400, body: rpcError(msg?.id, -32600, 'Invalid request') };
    const { id, method } = msg, params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    const isNote = id === undefined;
    const metaV = params._meta?.[VKEY];
    const modern = typeof metaV === 'string' || method === 'server/discover';

    if (modern) {
      const v = typeof metaV === 'string' ? metaV : headers['mcp-protocol-version'];
      const hv = headers['mcp-protocol-version'];
      if (!hv || (typeof metaV === 'string' && hv !== metaV)) return { status: 400, body: rpcError(id, -32020, `Header mismatch: MCP-Protocol-Version ${hv ? `'${hv}' does not match the body's '${metaV}'` : 'is missing'}`) };
      if (!SUPPORTED.includes(v) || LEGACY.includes(v)) return { status: 400, body: rpcError(id, -32022, 'Unsupported protocol version', { supported: SUPPORTED, requested: v }) };
      const hm = headers['mcp-method'];
      if (hm !== method) return { status: 400, body: rpcError(id, -32020, `Header mismatch: Mcp-Method ${hm ? `'${hm}' does not match the body's '${method}'` : 'is missing'}`) };
      if (method === 'tools/call') {
        const hn = unb64(headers['mcp-name']);
        if (hn !== params.name) return { status: 400, body: rpcError(id, -32020, `Header mismatch: Mcp-Name ${hn ? `'${hn}' does not match the body's '${params.name}'` : 'is missing'}`) };
      }
      if (isNote) return { status: 202, body: null };
      const done = result => ({ status: 200, body: { jsonrpc: '2.0', id, result: { resultType: 'complete', ...result, _meta: { 'io.modelcontextprotocol/serverInfo': serverInfo } } } });
      if (method === 'server/discover') return done({ supportedVersions: SUPPORTED, capabilities: { tools: {} }, instructions: INSTRUCTIONS, ttlMs: 3600000, cacheScope: 'private' });
      if (method === 'tools/list') return done({ tools: toolDefs(ctx.scope), ttlMs: 60000, cacheScope: 'private' });
      if (method === 'tools/call') {
        if (!ctx.known(params.name)) return { status: 200, body: rpcError(id, -32602, `Unknown tool: ${params.name}`) };
        return done(toolResult(await ctx.call(params.name, params.arguments || {})));
      }
      return { status: 404, body: rpcError(id, -32601, 'Method not found') };
    }

    // Legacy clients (initialize first).
    if (isNote) return { status: 202, body: null };
    const ok = result => ({ status: 200, body: { jsonrpc: '2.0', id, result } });
    if (method === 'initialize') {
      const want = params.protocolVersion;
      return ok({ protocolVersion: LEGACY.includes(want) ? want : LEGACY[0], capabilities: { tools: { listChanged: false } }, serverInfo, instructions: INSTRUCTIONS });
    }
    if (method === 'ping') return ok({});
    if (method === 'tools/list') return ok({ tools: toolDefs(ctx.scope) });
    if (method === 'tools/call') {
      if (!ctx.known(params.name)) return { status: 200, body: rpcError(id, -32602, `Unknown tool: ${params.name}`) };
      return ok(toolResult(await ctx.call(params.name, params.arguments || {})));
    }
    if (method === 'resources/list') return ok({ resources: [] });
    if (method === 'prompts/list') return ok({ prompts: [] });
    return { status: 200, body: rpcError(id, -32601, 'Method not found') };
  }

  // body: the parsed POST body (one message, or a batch from a 2025-03-26 client).
  async function handle(body, headers, ctx) {
    if (Array.isArray(body)) {
      if (!body.length) return { status: 400, body: rpcError(null, -32600, 'Empty batch') };
      const out = [];
      for (const m of body) { const r = await one(m, headers, ctx); if (r.body) out.push(r.body); }
      return out.length ? { status: 200, body: out } : { status: 202, body: null };
    }
    return one(body, headers, ctx);
  }
  return { handle, SUPPORTED, rpcError };
};
