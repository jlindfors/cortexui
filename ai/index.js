'use strict';
// AI in CortexUI: API tokens, the AI settings (provider, key, tool switches, approval rule, time zone), the audit log,
// approvals, and the routes for Settings → AI. Everything an AI does goes through callTool(), so the MCP connector,
// the test console, the chat test (and later the chatbot, voice mode and automations) share one set of rules.
const crypto = require('crypto');
const makeTools = require('./tools');
const makeMcp = require('./mcp');
const makeChat = require('./chat');
const makeOAuth = require('./oauth');

const SOURCES = { mcp: 'Connector (MCP)', console: 'Test console', chat: 'Chat test' };
const AUDIT_KEEP = 20000;
const PENDING_DAYS = 7;
const TOKEN_RE = /^cxu_[A-Za-z0-9_-]{43}$/;
const MODEL_RE = /^[A-Za-z0-9._:/@-]{1,120}$/;

module.exports = function makeAI(S) {
  // S: server.js internals. { REG, env, version, space(id), spaceFor(url), firstSpaceId(), workspaces(), readJson, send,
  //   loginWait, loginMiss, ipOf, now, broadcast, CLEAN, putCustom, cleanRel, LISTS, OD, objOut }
  const { REG, send, readJson } = S;
  REG.exec(`
    CREATE TABLE IF NOT EXISTS ai_tokens (
      id      TEXT PRIMARY KEY,
      name    TEXT NOT NULL,
      hash    TEXT NOT NULL UNIQUE,
      hint    TEXT NOT NULL,
      scope   TEXT NOT NULL,
      ws      TEXT NOT NULL,
      created INTEGER NOT NULL,
      used    INTEGER
    );
    -- Every tool call by any AI or test, newest last.
    CREATE TABLE IF NOT EXISTS ai_audit (
      id     INTEGER PRIMARY KEY AUTOINCREMENT,
      t      INTEGER NOT NULL,
      source TEXT NOT NULL,
      actor  TEXT NOT NULL,
      ws     TEXT NOT NULL,
      tool   TEXT NOT NULL,
      args   TEXT NOT NULL,
      status TEXT NOT NULL,
      ms     INTEGER NOT NULL,
      result TEXT NOT NULL
    );
    -- Changes waiting for the owner's yes (when "Ask me first" is on).
    CREATE TABLE IF NOT EXISTS ai_pending (
      id      TEXT PRIMARY KEY,
      t       INTEGER NOT NULL,
      source  TEXT NOT NULL,
      actor   TEXT NOT NULL,
      ws      TEXT NOT NULL,
      tool    TEXT NOT NULL,
      args    TEXT NOT NULL,
      status  TEXT NOT NULL,
      decided INTEGER,
      result  TEXT
    );
    CREATE INDEX IF NOT EXISTS ai_pending_status ON ai_pending(status, t);
  `);
  const Q = {
    tokens: REG.prepare('SELECT id, name, hint, scope, ws, created, used FROM ai_tokens ORDER BY created DESC'),
    tokenByHash: REG.prepare('SELECT id, name, scope, ws, used FROM ai_tokens WHERE hash = ?'),
    addToken: REG.prepare('INSERT INTO ai_tokens (id, name, hash, hint, scope, ws, created) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    delToken: REG.prepare('DELETE FROM ai_tokens WHERE id = ?'),
    useToken: REG.prepare('UPDATE ai_tokens SET used = ? WHERE id = ?'),
    audit: REG.prepare('INSERT INTO ai_audit (t, source, actor, ws, tool, args, status, ms, result) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
    auditPage: REG.prepare('SELECT * FROM ai_audit WHERE id < ? AND (? = \'\' OR source = ?) ORDER BY id DESC LIMIT ?'),
    auditTrim: REG.prepare('DELETE FROM ai_audit WHERE id <= (SELECT MAX(id) FROM ai_audit) - ?'),
    addPending: REG.prepare('INSERT INTO ai_pending (id, t, source, actor, ws, tool, args, status) VALUES (?, ?, ?, ?, ?, ?, ?, \'pending\')'),
    getPending: REG.prepare('SELECT * FROM ai_pending WHERE id = ?'),
    openPending: REG.prepare("SELECT * FROM ai_pending WHERE status = 'pending' ORDER BY t"),
    recentDecided: REG.prepare("SELECT * FROM ai_pending WHERE status <> 'pending' ORDER BY decided DESC LIMIT 15"),
    decide: REG.prepare("UPDATE ai_pending SET status = ?, decided = ?, result = ? WHERE id = ? AND status = 'pending'"),
    expire: REG.prepare("UPDATE ai_pending SET status = 'expired', decided = ? WHERE status = 'pending' AND t < ?"),
    dropOldPending: REG.prepare("DELETE FROM ai_pending WHERE status <> 'pending' AND decided < ?")
  };
  const sha = v => crypto.createHash('sha256').update(v).digest('hex');
  const T = makeTools(S);
  // Sign-in for AI apps (Claude, ChatGPT…), so they connect without a pasted token.
  const OA = makeOAuth({ REG, send, readBody: S.readBody, space: S.space, firstSpaceId: S.firstSpaceId, workspaces: S.workspaces, wsNameOf: S.wsNameOf, publicUrl: () => settings().publicUrl, loginWait: S.loginWait, loginMiss: S.loginMiss });

  // ---------- settings (kept app-wide, in the registry database; the key never goes back to the page) ----------
  const envKey = () => S.env('ANTHROPIC_API_KEY') || process.env.ANTHROPIC_API_KEY || '';
  const envOpenai = () => S.env('OPENAI_API_KEY') || process.env.OPENAI_API_KEY || '';
  function settings() {
    let v = {}; try { v = JSON.parse(S.REG_META.get('ai')?.value || '{}') || {}; } catch {}
    return {
      provider: ['ollama', 'openai'].includes(v.provider) ? v.provider : 'anthropic',
      model: typeof v.model === 'string' && v.model ? v.model : '',
      key: typeof v.key === 'string' ? v.key : '',
      ollamaUrl: typeof v.ollamaUrl === 'string' ? v.ollamaUrl : (S.env('OLLAMA_URL') || ''),
      ollamaModel: typeof v.ollamaModel === 'string' ? v.ollamaModel : '',
      openaiKey: typeof v.openaiKey === 'string' ? v.openaiKey : '',
      openaiUrl: typeof v.openaiUrl === 'string' ? v.openaiUrl : '',
      openaiModel: typeof v.openaiModel === 'string' ? v.openaiModel : '',
      publicUrl: typeof v.publicUrl === 'string' ? v.publicUrl : (S.env('PUBLIC_URL') || ''),
      approval: v.approval === 'writes' ? 'writes' : 'none',
      timezone: typeof v.timezone === 'string' && v.timezone ? v.timezone : (process.env.TZ || 'UTC'),
      tools: v.tools && typeof v.tools === 'object' ? v.tools : {}
    };
  }
  const providerCfg = s => ({ ...s, key: s.key || envKey(), model: s.model || chat.DEFAULT_MODEL, openaiKey: s.openaiKey || envOpenai(), openaiModel: s.openaiModel || chat.OPENAI_MODEL });
  function publicSettings() {
    const s = settings(), k = s.key || envKey(), ok = s.openaiKey || envOpenai();
    const { key, openaiKey, ...rest } = s;
    return {
      ...rest, model: s.model || chat.DEFAULT_MODEL, keySet: !!k, keyHint: k ? '…' + k.slice(-4) : '', keyFromEnv: !s.key && !!envKey(),
      openaiModel: s.openaiModel || chat.OPENAI_MODEL, openaiDefaultUrl: chat.OPENAI_URL,
      openaiKeySet: !!ok, openaiKeyHint: ok ? '…' + ok.slice(-4) : '', openaiKeyFromEnv: !s.openaiKey && !!envOpenai()
    };
  }
  const validTz = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };
  function saveSettings(patch) {
    const s = settings(), b = patch && typeof patch === 'object' ? patch : {};
    if (['anthropic', 'ollama', 'openai'].includes(b.provider)) s.provider = b.provider;
    if (typeof b.model === 'string') { const m = b.model.trim(); if (m && !MODEL_RE.test(m)) throw Object.assign(new Error('That model name has characters a model name cannot have.'), { code: 400 }); s.model = m; }
    if (typeof b.key === 'string' && b.key.trim()) { const k = b.key.trim(); if (k.length > 300 || /\s/.test(k)) throw Object.assign(new Error('That does not look like an API key.'), { code: 400 }); s.key = k; }
    if (b.key === null) s.key = '';
    if (typeof b.openaiKey === 'string' && b.openaiKey.trim()) { const k = b.openaiKey.trim(); if (k.length > 400 || /\s/.test(k)) throw Object.assign(new Error('That does not look like an API key.'), { code: 400 }); s.openaiKey = k; }
    if (b.openaiKey === null) s.openaiKey = '';
    if (typeof b.openaiModel === 'string') { const m = b.openaiModel.trim(); if (m && !MODEL_RE.test(m)) throw Object.assign(new Error('That model name has characters a model name cannot have.'), { code: 400 }); s.openaiModel = m; }
    if (typeof b.openaiUrl === 'string') {
      const u = b.openaiUrl.trim().replace(/\/+$/, '');
      if (u) { let x; try { x = new URL(u); } catch {} if (!x || !/^https?:$/.test(x.protocol)) throw Object.assign(new Error('Give the address as https://host/v1.'), { code: 400 }); }
      s.openaiUrl = u === chat.OPENAI_URL ? '' : u;
    }
    if (typeof b.publicUrl === 'string') {
      const u = b.publicUrl.trim().replace(/\/+$/, '');
      if (u) { let x; try { x = new URL(u); } catch {} if (!x || x.protocol !== 'https:' || (x.pathname !== '/' && x.pathname !== '') || x.search || x.hash) throw Object.assign(new Error('Give the public address as https://your.domain (no path).'), { code: 400 }); }
      s.publicUrl = u ? new URL(u).origin : '';
    }
    if (typeof b.ollamaUrl === 'string') {
      const u = b.ollamaUrl.trim().replace(/\/+$/, '');
      if (u) { let x; try { x = new URL(u); } catch {} if (!x || !/^https?:$/.test(x.protocol)) throw Object.assign(new Error('Give the Ollama address as http://host:11434.'), { code: 400 }); }
      s.ollamaUrl = u;
    }
    if (typeof b.ollamaModel === 'string') { const m = b.ollamaModel.trim(); if (m && !MODEL_RE.test(m)) throw Object.assign(new Error('That model name has characters a model name cannot have.'), { code: 400 }); s.ollamaModel = m; }
    if (b.approval === 'none' || b.approval === 'writes') s.approval = b.approval;
    if (typeof b.timezone === 'string' && b.timezone && validTz(b.timezone)) s.timezone = b.timezone;
    if (b.tools && typeof b.tools === 'object') for (const [k, on] of Object.entries(b.tools)) if (T.byName.has(k) && typeof on === 'boolean') { if (on) delete s.tools[k]; else s.tools[k] = false; }
    S.REG_SET.run('ai', JSON.stringify(s));
    return publicSettings();
  }
  const enabled = name => settings().tools[name] !== false;
  const usable = scope => T.TOOLS.filter(t => enabled(t.name) && (scope === 'write' || !t.write));

  // ---------- the one way tools run ----------
  const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
  function audit(e) {
    const r = Q.audit.run(Date.now(), e.source, e.actor, e.ws, e.tool, clip(JSON.stringify(e.args ?? {}), 4000), e.status, e.ms | 0, clip(e.result || '', 4000));
    if (Number(r.lastInsertRowid) % 200 === 0) Q.auditTrim.run(AUDIT_KEEP);
  }
  // call: { name, args, source (mcp|console|chat), actor, W (workspace), scope (read|write), dry, approved }
  // Returns { ok, status: ok|dry|pending|denied|error, data, text, pending? }.
  async function callTool(c) {
    const t0 = Date.now(), tool = T.byName.get(c.name), base = { source: c.source, actor: c.actor, ws: c.W.id, tool: String(c.name || '?').slice(0, 60), args: c.args };
    const out = (ok, status, data, text) => {
      const txt = text ?? (typeof data === 'string' ? data : JSON.stringify(data, null, 2));
      audit({ ...base, status, ms: Date.now() - t0, result: txt });
      return { ok, status, data, text: txt };
    };
    if (!tool) return out(false, 'error', { error: `Unknown tool "${c.name}".` });
    if (!enabled(tool.name)) return out(false, 'denied', { error: `The ${tool.name} tool is turned off in CortexUI (Settings → AI).` });
    if (tool.write && c.scope !== 'write') return out(false, 'denied', { error: 'This token can only read. Make a read and write token in CortexUI to change things.' });
    let args;
    try { args = T.check(tool, c.args); } catch (e) { return out(false, 'error', { error: e.message }); }
    const tz = settings().timezone;
    if (tool.write && !c.dry && !c.approved && c.source !== 'console' && settings().approval === 'writes') {
      // Check it would work before asking: a dry run catches mistakes now, not at approval time.
      try { tool.run(c.W, args, { dry: true, tz }); } catch (e) { return out(false, 'error', { error: e.message }); }
      const id = crypto.randomBytes(6).toString('hex');
      Q.addPending.run(id, Date.now(), c.source, c.actor, c.W.id, tool.name, JSON.stringify(args));
      for (const r of S.sseClients()) r.write(`data: ${JSON.stringify({ aiPending: true })}\n\n`);
      return out(true, 'pending', { pending: true, approvalId: id, message: 'This change is waiting for approval in CortexUI (Settings → AI). It will happen once the owner approves it.' });
    }
    try {
      const data = await tool.run(c.W, args, { dry: !!c.dry, tz });
      return out(true, c.dry && tool.write ? 'dry' : 'ok', data);
    } catch (e) {
      if (!e.tool) console.error(e);
      return out(false, 'error', { error: e.tool ? e.message : 'Something went wrong running that tool.' });
    }
  }

  // ---------- approvals ----------
  function pendingList() {
    const t = Date.now();
    Q.expire.run(t, t - PENDING_DAYS * 86400000);
    Q.dropOldPending.run(t - 90 * 86400000);
    const row = r => ({ id: r.id, t: r.t, source: r.source, actor: r.actor, ws: r.ws, wsName: S.wsNameOf(r.ws), tool: r.tool, args: JSON.parse(r.args), status: r.status, decided: r.decided, result: r.result });
    return { open: Q.openPending.all().map(row), recent: Q.recentDecided.all().map(row) };
  }
  async function decide(id, approve) {
    pendingList();
    const p = Q.getPending.get(String(id || ''));
    if (!p || p.status !== 'pending') throw Object.assign(new Error('That request was already decided or has expired.'), { code: 409 });
    if (!approve) { Q.decide.run('rejected', Date.now(), '', p.id); audit({ source: p.source, actor: p.actor + ' (rejected by you)', ws: p.ws, tool: p.tool, args: JSON.parse(p.args), status: 'rejected', ms: 0, result: '' }); return { status: 'rejected' }; }
    const W = S.space(p.ws);
    if (!W) { Q.decide.run('failed', Date.now(), 'The workspace is gone.', p.id); throw Object.assign(new Error('That workspace no longer exists.'), { code: 410 }); }
    const r = await callTool({ name: p.tool, args: JSON.parse(p.args), source: p.source, actor: p.actor + ' (approved by you)', W, scope: 'write', approved: true });
    Q.decide.run(r.ok ? 'approved' : 'failed', Date.now(), clip(r.text, 4000), p.id);
    return { status: r.ok ? 'approved' : 'failed', result: r.data };
  }

  // ---------- tokens ----------
  function tokenOf(req) {
    const h = String(req.headers.authorization || '');
    const m = /^Bearer\s+(\S+)$/i.exec(h); if (!m) return null;
    if (!TOKEN_RE.test(m[1])) return OA.bearer(m[1]);
    const t = Q.tokenByHash.get(sha(m[1])); if (!t) return null;
    if (!t.used || Date.now() - t.used > 60000) Q.useToken.run(Date.now(), t.id);
    return t;
  }
  function createToken(b) {
    const name = String(b?.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) throw Object.assign(new Error('Give the token a name, such as the app that will use it.'), { code: 400 });
    const scope = b.scope === 'write' ? 'write' : 'read';
    const ws = typeof b.ws === 'string' && S.space(b.ws) ? b.ws : S.firstSpaceId();
    const token = 'cxu_' + crypto.randomBytes(32).toString('base64url'), id = crypto.randomBytes(6).toString('hex');
    Q.addToken.run(id, name, sha(token), token.slice(-4), scope, ws, Date.now());
    return { id, name, scope, ws, token };
  }
  const tokenList = () => Q.tokens.all().map(t => ({ ...t, wsName: S.wsNameOf(t.ws) }));

  // ---------- MCP ----------
  const mcp = makeMcp({ serverInfo: { name: 'cortexui', title: 'CortexUI', version: S.version }, listTools: usable });
  function sameOrigin(req) {
    const o = req.headers.origin; if (!o || o === 'null') return !o;
    let host; try { host = new URL(o).host; } catch { return false; }
    const mine = [req.headers.host, ...String(req.headers['x-forwarded-host'] || '').split(',').map(s => s.trim())].filter(Boolean);
    return mine.includes(host);
  }
  async function handleMcp(req, res) {
    if (!sameOrigin(req)) return send(res, 403, mcp.rpcError(null, -32600, 'Origin not allowed'));
    const wait = S.loginWait(req);
    if (wait) return send(res, 429, `Too many tries. Wait ${wait} seconds.`, { 'retry-after': String(wait) });
    const tok = tokenOf(req);
    if (!tok) {
      if (req.headers.authorization) S.loginMiss(req);
      // The challenge tells apps such as Claude and ChatGPT where to sign in (OAuth); scripts can use an API token.
      const bad = req.headers.authorization ? 'error="invalid_token"' : '';
      return send(res, 401, mcp.rpcError(null, -32000, 'Sign in to CortexUI (the app does this for you), or send an API token: Authorization: Bearer cxu_… (Settings → AI).'), { 'www-authenticate': OA.challenge(req, bad) });
    }
    // Signed-in apps that probe with GET (an event stream) or DELETE are told to use POST.
    if (req.method !== 'POST') return send(res, 405, 'Use POST for MCP.', { allow: 'POST' });
    const W = S.space(tok.ws);
    if (!W) return send(res, 410, mcp.rpcError(null, -32000, "This token's workspace no longer exists."));
    let body;
    try { body = await readJson(req); } catch { return send(res, 400, mcp.rpcError(null, -32700, 'Parse error')); }
    const ctx = { scope: tok.scope, known: n => T.byName.has(n), call: (name, args) => callTool({ name, args, source: 'mcp', actor: tok.name, W, scope: tok.scope }) };
    const r = await mcp.handle(body, req.headers, ctx);
    if (!r.body) { res.writeHead(r.status, { 'cache-control': 'no-store' }); return res.end(); }
    return send(res, r.status, r.body);
  }

  // ---------- chat (test now; chatbot later) ----------
  const chat = makeChat({ tools: () => usable('write') });
  async function chatRun(W, b) {
    const s = providerCfg(settings());
    const message = String(b?.message || '').trim().slice(0, 20000);
    if (!message) throw Object.assign(new Error('Write a message first.'), { code: 400 });
    const history = Array.isArray(b.history) && b.provider === s.provider ? b.history.slice(-200) : [];
    const call = (name, args) => callTool({ name, args, source: 'chat', actor: 'You', W, scope: 'write', dry: b.dry === true });
    const r = await chat.run(s, { history, message, day: T.dayIn(s.timezone), tz: s.timezone, call });
    return { ...r, provider: s.provider };
  }

  // ---------- routes for the signed-in owner (Settings → AI) ----------
  async function api(req, res, url, W) {
    const route = req.method + ' ' + url.pathname;
    if (route === 'GET /api/ai') {
      return send(res, 200, {
        settings: publicSettings(), sources: SOURCES, mcpVersions: mcp.SUPPORTED,
        tools: T.TOOLS.map(t => ({ name: t.name, title: t.title, description: t.description, write: t.write, enabled: enabled(t.name), input: t.input })),
        tokens: tokenList(), workspaces: S.workspaces(), pending: pendingList(), apps: OA.grantList(), mcpUrl: OA.resourceOf(req)
      });
    }
    if (route === 'PUT /api/ai/settings') return send(res, 200, saveSettings(await readJson(req)));
    if (route === 'POST /api/ai/check') return send(res, 200, await chat.check(providerCfg(settings())));
    if (route === 'GET /api/ai/tokens') return send(res, 200, tokenList());
    if (route === 'POST /api/ai/tokens') return send(res, 200, createToken(await readJson(req)));
    if (route === 'DELETE /api/ai/tokens') { Q.delToken.run(String(url.searchParams.get('id') || '')); return send(res, 200, tokenList()); }
    if (route === 'GET /api/ai/audit') {
      const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER, src = url.searchParams.get('source') || '';
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 200);
      return send(res, 200, Q.auditPage.all(before, src, src, limit).map(r => ({ ...r, wsName: S.wsNameOf(r.ws) })));
    }
    if (route === 'GET /api/ai/apps') return send(res, 200, OA.grantList());
    if (route === 'DELETE /api/ai/apps') return send(res, 200, OA.disconnect(url.searchParams.get('id')));
    if (route === 'GET /api/ai/pending') return send(res, 200, pendingList());
    if (route === 'POST /api/ai/pending') { const b = await readJson(req); return send(res, 200, await decide(b?.id, b?.approve === true)); }
    if (route === 'POST /api/ai/run') {
      const b = await readJson(req);
      const r = await callTool({ name: String(b?.tool || ''), args: b?.args ?? {}, source: 'console', actor: 'You', W, scope: 'write', dry: b?.dry === true });
      return send(res, 200, r);
    }
    if (route === 'POST /api/ai/chat') return send(res, 200, await chatRun(W, await readJson(req)));
    return false;
  }

  // OAuth: metadata, token, registration and revocation are public; the approve page needs the CortexUI sign-in.
  const oauthPublic = (req, res, url) => OA.publicRoute(req, res, url);
  const oauthAuthorize = (req, res, url) => OA.authorize(req, res, url);
  return { api, handleMcp, oauthPublic, oauthAuthorize, callTool, usable, settings: publicSettings, tools: T.TOOLS };
};
