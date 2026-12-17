'use strict';
// Sign-in for AI apps (OAuth 2.1, as MCP asks for it). An app such as Claude or ChatGPT is pointed at
// https://your.domain/mcp; CortexUI answers 401 with where to sign in, the app sends the owner to the approve page
// here (after the normal CortexUI sign-in), and gets its own tokens. No API token to copy, and each app can be
// disconnected in Settings → AI.
//
// CortexUI is both the authorization server and the protected resource. What it supports:
// - Protected resource metadata (RFC 9728) and authorization server metadata (RFC 8414)
// - Authorization code with PKCE S256 only, issuer in the redirect (RFC 9207), resource indicators (RFC 8707)
// - Client ID Metadata Documents (an https URL as client_id) and Dynamic Client Registration (RFC 7591)
// - Refresh tokens, rotated on every use
// Scopes: cortexui:read, cortexui:write (write includes read).
const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');

const ACCESS_TTL = 3600 * 1000;           // an access token lasts an hour
const REFRESH_TTL = 90 * 24 * 3600 * 1000; // a refresh token lasts 90 days from its last use
const CODE_TTL = 5 * 60 * 1000;
const ASK_TTL = 15 * 60 * 1000;            // how long the approve page stays valid
const SCOPES = ['cortexui:read', 'cortexui:write'];
const ACCESS_RE = /^cxa_[A-Za-z0-9_-]{43}$/;
const REFRESH_RE = /^cxr_[A-Za-z0-9_-]{43}$/;
const MAX_CLIENTS = 500;

const sha = v => crypto.createHash('sha256').update(v).digest('hex');
const rand = (n = 32) => crypto.randomBytes(n).toString('base64url');
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

// A redirect URI an app may use: https anywhere, or http on this computer (desktop apps such as Claude Code).
function redirectAllowed(u) {
  let x; try { x = new URL(u); } catch { return false; }
  if (x.hash || x.username || x.password) return false;
  if (x.protocol === 'https:') return true;
  return x.protocol === 'http:' && LOOPBACK.has(x.hostname);
}
// Registered vs. sent redirect URI: exact, except a loopback port may differ (RFC 8252 7.3).
function redirectMatches(list, u) {
  if (list.includes(u)) return true;
  let x; try { x = new URL(u); } catch { return false; }
  if (x.protocol !== 'http:' || !LOOPBACK.has(x.hostname)) return false;
  return list.some(r => { try { const y = new URL(r); return y.protocol === 'http:' && LOOPBACK.has(y.hostname) && y.hostname === x.hostname && y.pathname === x.pathname && y.search === x.search; } catch { return false; } });
}
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb') || v.startsWith('ff');
}

module.exports = function makeOAuth({ REG, send, readBody, space, firstSpaceId, workspaces, wsNameOf, publicUrl, loginWait, loginMiss }) {
  REG.exec(`
    -- Apps that registered themselves (Dynamic Client Registration). Apps that use a metadata URL are not stored.
    CREATE TABLE IF NOT EXISTS ai_oauth_clients (
      id       TEXT PRIMARY KEY,
      name     TEXT NOT NULL,
      redirects TEXT NOT NULL,
      secret   TEXT,
      created  INTEGER NOT NULL,
      used     INTEGER
    );
    -- One row per app the owner approved: its workspace, its access and its current tokens.
    CREATE TABLE IF NOT EXISTS ai_oauth_grants (
      id          TEXT PRIMARY KEY,
      client      TEXT NOT NULL,
      name        TEXT NOT NULL,
      host        TEXT NOT NULL,
      ws          TEXT NOT NULL,
      scope       TEXT NOT NULL,
      resource    TEXT NOT NULL,
      created     INTEGER NOT NULL,
      used        INTEGER,
      access      TEXT UNIQUE,
      access_exp  INTEGER,
      refresh     TEXT UNIQUE,
      refresh_exp INTEGER
    );
  `);
  const Q = {
    client: REG.prepare('SELECT * FROM ai_oauth_clients WHERE id = ?'),
    addClient: REG.prepare('INSERT INTO ai_oauth_clients (id, name, redirects, secret, created) VALUES (?, ?, ?, ?, ?)'),
    useClient: REG.prepare('UPDATE ai_oauth_clients SET used = ? WHERE id = ?'),
    countClients: REG.prepare('SELECT COUNT(*) AS n FROM ai_oauth_clients'),
    pruneClients: REG.prepare('DELETE FROM ai_oauth_clients WHERE used IS NULL AND created < ? AND id NOT IN (SELECT client FROM ai_oauth_grants)'),
    addGrant: REG.prepare('INSERT INTO ai_oauth_grants (id, client, name, host, ws, scope, resource, created, used, access, access_exp, refresh, refresh_exp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
    byAccess: REG.prepare('SELECT * FROM ai_oauth_grants WHERE access = ?'),
    byRefresh: REG.prepare('SELECT * FROM ai_oauth_grants WHERE refresh = ?'),
    rotate: REG.prepare('UPDATE ai_oauth_grants SET access = ?, access_exp = ?, refresh = ?, refresh_exp = ?, used = ? WHERE id = ? AND refresh = ?'),
    used: REG.prepare('UPDATE ai_oauth_grants SET used = ? WHERE id = ?'),
    grants: REG.prepare('SELECT id, client, name, host, ws, scope, created, used, refresh_exp FROM ai_oauth_grants ORDER BY created DESC'),
    delGrant: REG.prepare('DELETE FROM ai_oauth_grants WHERE id = ?'),
    dropExpired: REG.prepare('DELETE FROM ai_oauth_grants WHERE refresh_exp < ?')
  };
  const codes = new Map(); // sha(code) -> { client, name, host, redirect, challenge, scope, ws, resource, exp }
  const asks = new Map();  // approve-page id -> the checked request, so the form can't be changed on the way back
  const docs = new Map();  // client metadata URL -> { doc, exp }
  const sweep = m => { const t = Date.now(); for (const [k, v] of m) if (v.exp < t) m.delete(k); };

  // ---------- where things are ----------
  // The public address apps use. Set it in Settings → AI when the reverse proxy doesn't pass the original host.
  function origin(req) {
    const set = publicUrl(); if (set) return set;
    const first = v => String(v || '').split(',')[0].trim();
    const proto = first(req.headers['x-forwarded-proto']) || (req.socket.encrypted ? 'https' : 'http');
    const host = first(req.headers['x-forwarded-host']) || req.headers.host || 'localhost';
    return `${proto === 'https' ? 'https' : 'http'}://${host}`.toLowerCase();
  }
  const resourceOf = req => origin(req) + '/mcp';
  const prmUrl = req => origin(req) + '/.well-known/oauth-protected-resource/mcp';
  // The resource an app asks for must be this server's MCP address (or its origin, which some apps send).
  function resourceOk(req, r) {
    if (!r) return true;
    let x; try { x = new URL(r); } catch { return false; }
    const o = new URL(origin(req));
    return x.origin.toLowerCase() === o.origin && ['', '/', '/mcp', '/mcp/'].includes(x.pathname) && !x.search && !x.hash;
  }
  function challenge(req, extra) {
    return `Bearer resource_metadata="${prmUrl(req)}", scope="${SCOPES.join(' ')}"${extra ? ', ' + extra : ''}`;
  }

  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, mcp-protocol-version', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  const json = (res, code, body, h = {}) => send(res, code, body, { ...cors, ...h });
  const oerr = (res, code, error, desc, h) => json(res, code, { error, error_description: desc }, h);

  function resourceMeta(req) {
    return { resource: resourceOf(req), authorization_servers: [origin(req)], scopes_supported: SCOPES, bearer_methods_supported: ['header'], resource_name: 'CortexUI' };
  }
  function serverMeta(req) {
    const o = origin(req);
    return {
      issuer: o,
      authorization_endpoint: o + '/oauth/authorize',
      token_endpoint: o + '/oauth/token',
      registration_endpoint: o + '/oauth/register',
      revocation_endpoint: o + '/oauth/revoke',
      scopes_supported: [...SCOPES, 'offline_access'],
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      revocation_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
      service_documentation: 'https://github.com/jlindfors/cortexui/blob/main/docs/guide.md'
    };
  }

  // ---------- who the app is ----------
  // A client_id that is an https URL is a Client ID Metadata Document: fetch it (public addresses only) and check it.
  async function clientDoc(id) {
    sweep(docs);
    const c = docs.get(id); if (c) return c.doc;
    let u; try { u = new URL(id); } catch { throw new Error('The app sent a client_id that is not a valid address.'); }
    if (u.protocol !== 'https:' || u.hash || u.username || u.pathname === '/') throw new Error('The app sent a client_id address CortexUI cannot use.');
    let addrs; try { addrs = await dns.lookup(u.hostname, { all: true }); } catch { throw new Error(`Could not look up ${u.hostname}.`); }
    if (!addrs.length || addrs.some(a => privateIp(a.address))) throw new Error('The app\'s client_id points at a private address.');
    let r; try { r = await fetch(u, { redirect: 'error', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5000) }); } catch { throw new Error(`Could not read the app's details from ${u.host}.`); }
    if (!r.ok) throw new Error(`The app's details at ${u.host} answered ${r.status}.`);
    const text = await r.text(); if (text.length > 10000) throw new Error('The app\'s details are too large.');
    let doc; try { doc = JSON.parse(text); } catch { throw new Error('The app\'s details are not valid JSON.'); }
    if (!doc || doc.client_id !== id) throw new Error('The app\'s details do not name the same client_id.');
    if (!Array.isArray(doc.redirect_uris) || !doc.redirect_uris.length || !doc.redirect_uris.every(x => typeof x === 'string' && redirectAllowed(x))) throw new Error('The app\'s details list no usable redirect address.');
    const m = doc.token_endpoint_auth_method || 'none';
    if (m !== 'none') throw new Error(`The app wants to sign in with "${m}", which CortexUI does not support.`);
    const out = { id, name: String(doc.client_name || u.host).slice(0, 80), redirects: doc.redirect_uris, secret: null, url: true, host: u.host };
    docs.set(id, { doc: out, exp: Date.now() + 3600 * 1000 });
    return out;
  }
  async function clientOf(id) {
    id = String(id || '');
    if (!id || id.length > 500) throw new Error('The app sent no client_id.');
    if (/^https:\/\//i.test(id)) return clientDoc(id);
    const c = Q.client.get(id);
    if (!c) throw new Error('CortexUI does not know this app. Remove the connector in the app and add it again.');
    return { id: c.id, name: c.name, redirects: JSON.parse(c.redirects), secret: c.secret, url: false };
  }

  // ---------- Dynamic Client Registration ----------
  async function register(req, res) {
    let b; try { b = JSON.parse((await readBody(req, 20000)).toString('utf8')); } catch { return oerr(res, 400, 'invalid_client_metadata', 'Send the registration as JSON.'); }
    const redirects = Array.isArray(b?.redirect_uris) ? b.redirect_uris.filter(x => typeof x === 'string') : [];
    if (!redirects.length || redirects.length > 10 || !redirects.every(redirectAllowed)) return oerr(res, 400, 'invalid_redirect_uri', 'Give one or more redirect_uris: https, or http on localhost.');
    const gt = b.grant_types || ['authorization_code'];
    if (!Array.isArray(gt) || gt.some(g => !['authorization_code', 'refresh_token'].includes(g))) return oerr(res, 400, 'invalid_client_metadata', 'Only authorization_code and refresh_token grants are supported.');
    const method = ['client_secret_post', 'client_secret_basic'].includes(b.token_endpoint_auth_method) ? b.token_endpoint_auth_method : 'none';
    const t = Date.now();
    Q.pruneClients.run(t - 24 * 3600 * 1000);
    if (Q.countClients.get().n >= MAX_CLIENTS) return oerr(res, 400, 'invalid_client_metadata', 'Too many apps are registered. Disconnect some in Settings → AI.');
    const id = 'cxc_' + rand(16), secret = method === 'none' ? null : 'cxs_' + rand(32);
    const name = String(b.client_name || 'An AI app').replace(/\s+/g, ' ').trim().slice(0, 80) || 'An AI app';
    Q.addClient.run(id, name, JSON.stringify(redirects), secret ? sha(secret) : null, t);
    return json(res, 201, {
      client_id: id, client_id_issued_at: Math.floor(t / 1000), client_name: name, redirect_uris: redirects,
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: method,
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {})
    });
  }

  // ---------- the approve page (the owner is signed in to CortexUI by the time it shows) ----------
  function page(res, title, body, code = 200) {
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escH(title)} · CortexUI</title><style>
:root{color-scheme:dark light;--bg:#0b0d12;--card:#141821;--line:#262c39;--tx:#e8ebf2;--mut:#9aa3b5;--acc:#4f8cff}
@media (prefers-color-scheme:light){:root{--bg:#f4f6fa;--card:#fff;--line:#dde2ec;--tx:#141821;--mut:#5b6478}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--tx);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;padding:20px}
.card{width:100%;max-width:440px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:26px}
h1{font-size:20px;margin:0 0 6px}p{margin:8px 0;color:var(--mut)}b{color:var(--tx)}.host{font-family:ui-monospace,monospace;color:var(--tx);overflow-wrap:anywhere}
.warn{border:1px solid #b7791f;background:rgba(183,121,31,.12);border-radius:8px;padding:8px 10px;color:var(--tx);margin:12px 0}
label.opt{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:8px 0;cursor:pointer}label.opt small{display:block;color:var(--mut)}
select{width:100%;padding:8px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--tx);font:inherit}
.btns{display:flex;gap:10px;margin-top:18px}button{flex:1;padding:10px;border-radius:9px;border:1px solid var(--line);background:transparent;color:var(--tx);font:600 15px system-ui,sans-serif;cursor:pointer}
button.go{background:var(--acc);border-color:var(--acc);color:#fff}.lbl{font-weight:600;margin:14px 0 4px}
</style></head><body><main class="card">${body}</main></body></html>`;
    res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" });
    res.end(html);
  }
  const fail = (res, msg) => page(res, 'Cannot connect', `<h1>This app can't connect</h1><p>${escH(msg)}</p><p>Nothing was shared. Close this page and try adding the connector again.</p>`, 400);
  function back(res, redirect, params) {
    const u = new URL(redirect);
    for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
    res.writeHead(302, { location: u.toString(), 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
    res.end();
  }

  async function authorize(req, res, url) {
    sweep(asks); sweep(codes);
    if (req.method === 'POST') return decide(req, res);
    const p = Object.fromEntries(url.searchParams);
    let c; try { c = await clientOf(p.client_id); } catch (e) { return fail(res, e.message); }
    // Until the redirect address checks out, errors stay on this page (never sent to an unknown address).
    const redirect = p.redirect_uri || (c.redirects.length === 1 ? c.redirects[0] : '');
    if (!redirect || !redirectMatches(c.redirects, redirect)) return fail(res, 'The app asked to return to an address it did not register.');
    const iss = origin(req), state = p.state;
    const bad = (error, desc) => back(res, redirect, { error, error_description: desc, state, iss });
    if (p.response_type !== 'code') return bad('unsupported_response_type', 'Only response_type=code is supported.');
    if (!p.code_challenge || p.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(p.code_challenge)) return bad('invalid_request', 'PKCE with S256 is required.');
    if (!resourceOk(req, p.resource)) return bad('invalid_target', 'This server only issues tokens for its own /mcp address.');
    const want = String(p.scope || SCOPES.join(' ')).split(/\s+/).filter(Boolean);
    const known = want.filter(s => SCOPES.includes(s));
    if (want.length && !known.length && !want.every(s => ['offline_access', 'openid', 'profile', 'email'].includes(s))) return bad('invalid_scope', 'Ask for cortexui:read or cortexui:write.');
    const askWrite = !known.length || known.includes('cortexui:write');
    const host = (() => { try { return new URL(redirect).host; } catch { return '?'; } })();
    const loop = (() => { try { return LOOPBACK.has(new URL(redirect).hostname); } catch { return false; } })();
    const id = rand(18);
    asks.set(id, { client: c.id, name: c.name, host: c.url ? c.host : host, redirect, challenge: p.code_challenge, state, resource: resourceOf(req), askWrite, exp: Date.now() + ASK_TTL });
    const wss = workspaces();
    const wsPick = wss.length > 1
      ? `<div class="lbl">Workspace</div><select name="ws">${wss.map(w => `<option value="${escH(w.id)}"${w.id === firstSpaceId() ? ' selected' : ''}>${escH(w.name)}</option>`).join('')}</select>`
      : `<input type="hidden" name="ws" value="${escH(wss[0]?.id || firstSpaceId())}">`;
    return page(res, 'Connect an app', `<h1>Connect ${escH(c.name)} to CortexUI?</h1>
<p><b>${escH(c.name)}</b> wants to use your notes through the CortexUI connector. After you allow it, you'll go back to <span class="host">${escH(host)}</span>.</p>
${c.url ? `<p>The app identifies itself as <span class="host">${escH(c.id)}</span>.</p>` : ''}
${loop ? '<div class="warn">This app returns to a program on your own computer. Only allow it if you just started connecting from that program.</div>' : ''}
<form method="post" action="authorize"><input type="hidden" name="ask" value="${id}">
${wsPick}
<div class="lbl">Access</div>
<label class="opt"><input type="radio" name="access" value="read"${askWrite ? '' : ' checked'}><span><b>Read only</b><small>Search and read entries and daily notes.</small></span></label>
<label class="opt"><input type="radio" name="access" value="write"${askWrite ? ' checked' : ''}><span><b>Read and write</b><small>Also add to daily notes, create entries and add to lists. Your approval rule and tool switches in Settings → AI still apply.</small></span></label>
<p>You can disconnect it at any time in Settings → AI.</p>
<div class="btns"><button type="submit" name="go" value="no">Cancel</button><button class="go" type="submit" name="go" value="yes">Allow</button></div></form>`);
  }
  async function decide(req, res) {
    // Only a form posted by this page: same-origin fetch metadata when the browser sends it.
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin') return fail(res, 'That approval did not come from this page.');
    let f; try { f = new URLSearchParams((await readBody(req, 10000)).toString('utf8')); } catch { return fail(res, 'Could not read the form.'); }
    const a = asks.get(f.get('ask') || '');
    if (!a || a.exp < Date.now()) return fail(res, 'This page expired. Start connecting from the app again.');
    asks.delete(f.get('ask'));
    const iss = origin(req);
    if (f.get('go') !== 'yes') return back(res, a.redirect, { error: 'access_denied', error_description: 'The owner cancelled.', state: a.state, iss });
    const ws = space(f.get('ws') || '') ? f.get('ws') : firstSpaceId();
    const scope = f.get('access') === 'write' ? 'cortexui:read cortexui:write' : 'cortexui:read';
    const code = rand(32);
    codes.set(sha(code), { ...a, ws, scope, exp: Date.now() + CODE_TTL });
    return back(res, a.redirect, { code, state: a.state, iss });
  }

  // ---------- tokens ----------
  async function formOf(req) {
    const raw = (await readBody(req, 20000)).toString('utf8');
    if (/^\s*\{/.test(raw)) { try { return new Map(Object.entries(JSON.parse(raw)).map(([k, v]) => [k, String(v)])); } catch { return new Map(); } }
    return new Map(new URLSearchParams(raw));
  }
  // Client authentication: public apps send only client_id; registered apps with a secret send it (post or basic).
  function clientAuth(req, f) {
    let id = f.get('client_id') || '', secret = f.get('client_secret') || '';
    const h = String(req.headers.authorization || '');
    if (h.startsWith('Basic ')) {
      const raw = Buffer.from(h.slice(6), 'base64').toString('utf8'), i = raw.indexOf(':');
      if (i > 0) { id = decodeURIComponent(raw.slice(0, i)); secret = decodeURIComponent(raw.slice(i + 1)); }
    }
    return { id, secret };
  }
  function issue() {
    const access = 'cxa_' + rand(32), refresh = 'cxr_' + rand(32), t = Date.now();
    return { access, refresh, t, accessExp: t + ACCESS_TTL, refreshExp: t + REFRESH_TTL };
  }
  const tokenBody = (k, scope) => ({ access_token: k.access, token_type: 'Bearer', expires_in: ACCESS_TTL / 1000, refresh_token: k.refresh, scope });

  async function token(req, res) {
    const wait = loginWait(req);
    if (wait) return oerr(res, 429, 'slow_down', `Too many tries. Wait ${wait} seconds.`, { 'retry-after': String(wait) });
    let f; try { f = await formOf(req); } catch { return oerr(res, 400, 'invalid_request', 'Could not read the request.'); }
    const grant = f.get('grant_type'), { id, secret } = clientAuth(req, f);
    let c; try { c = await clientOf(id); } catch (e) { loginMiss(req); return oerr(res, 401, 'invalid_client', e.message); }
    if (c.secret && (!secret || sha(secret) !== c.secret)) { loginMiss(req); return oerr(res, 401, 'invalid_client', 'Wrong client secret.'); }
    if (!c.url) Q.useClient.run(Date.now(), c.id);
    if (grant === 'authorization_code') {
      const key = sha(f.get('code') || ''), a = codes.get(key);
      codes.delete(key);
      if (!a || a.exp < Date.now() || a.client !== c.id) { loginMiss(req); return oerr(res, 400, 'invalid_grant', 'The code is wrong, used or expired.'); }
      if ((f.get('redirect_uri') || a.redirect) !== a.redirect) return oerr(res, 400, 'invalid_grant', 'redirect_uri does not match.');
      const verifier = f.get('code_verifier') || '';
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || crypto.createHash('sha256').update(verifier).digest('base64url') !== a.challenge) { loginMiss(req); return oerr(res, 400, 'invalid_grant', 'PKCE check failed.'); }
      if (!resourceOk(req, f.get('resource'))) return oerr(res, 400, 'invalid_target', 'This server only issues tokens for its own /mcp address.');
      const k = issue(), gid = crypto.randomBytes(6).toString('hex');
      Q.dropExpired.run(Date.now());
      Q.addGrant.run(gid, c.id, a.name, a.host, a.ws, a.scope, a.resource, k.t, k.t, sha(k.access), k.accessExp, sha(k.refresh), k.refreshExp);
      return json(res, 200, tokenBody(k, a.scope));
    }
    if (grant === 'refresh_token') {
      const rt = f.get('refresh_token') || '';
      const g = REFRESH_RE.test(rt) && Q.byRefresh.get(sha(rt));
      if (!g || g.refresh_exp < Date.now() || g.client !== c.id) { loginMiss(req); return oerr(res, 400, 'invalid_grant', 'The refresh token is wrong, expired or was disconnected.'); }
      if (!space(g.ws)) { Q.delGrant.run(g.id); return oerr(res, 400, 'invalid_grant', 'The workspace no longer exists.'); }
      const k = issue();
      const r = Q.rotate.run(sha(k.access), k.accessExp, sha(k.refresh), k.refreshExp, k.t, g.id, g.refresh);
      if (!r.changes) return oerr(res, 400, 'invalid_grant', 'The refresh token was already used.');
      return json(res, 200, tokenBody(k, g.scope));
    }
    return oerr(res, 400, 'unsupported_grant_type', 'Use authorization_code or refresh_token.');
  }
  async function revoke(req, res) {
    let f; try { f = await formOf(req); } catch { return json(res, 200, {}); }
    const t = f.get('token') || '';
    const g = ACCESS_RE.test(t) ? Q.byAccess.get(sha(t)) : REFRESH_RE.test(t) ? Q.byRefresh.get(sha(t)) : null;
    if (g) Q.delGrant.run(g.id);
    return json(res, 200, {});
  }

  // For /mcp: the app behind an OAuth access token, as { name, scope, ws, id } (like an API token), or null.
  function bearer(token) {
    if (!ACCESS_RE.test(token)) return null;
    const g = Q.byAccess.get(sha(token));
    if (!g || g.access_exp < Date.now()) return null;
    if (!g.used || Date.now() - g.used > 60000) Q.used.run(Date.now(), g.id);
    return { id: g.id, name: g.name, ws: g.ws, scope: g.scope.includes('cortexui:write') ? 'write' : 'read', oauth: true };
  }

  // ---------- public routes (before the CortexUI sign-in), and the approve page (after it) ----------
  async function publicRoute(req, res, url) {
    const p = url.pathname;
    const meta = /^\/\.well-known\/(oauth-protected-resource|oauth-authorization-server|openid-configuration)(\/mcp)?$/.exec(p);
    if (!meta && !['/oauth/token', '/oauth/register', '/oauth/revoke'].includes(p)) return false;
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...cors, 'access-control-max-age': '86400' }); res.end(); return true; }
    if (meta) {
      if (req.method !== 'GET' && req.method !== 'HEAD') { json(res, 405, 'Use GET.'); return true; }
      if (meta[1] === 'oauth-protected-resource') json(res, 200, resourceMeta(req), { 'cache-control': 'max-age=300' });
      else if (meta[1] === 'oauth-authorization-server') json(res, 200, serverMeta(req), { 'cache-control': 'max-age=300' });
      else json(res, 404, 'CortexUI is not an OpenID provider; use /.well-known/oauth-authorization-server.');
      return true;
    }
    if (req.method !== 'POST') { json(res, 405, 'Use POST.'); return true; }
    if (p === '/oauth/token') await token(req, res);
    else if (p === '/oauth/register') await register(req, res);
    else await revoke(req, res);
    return true;
  }
  const grantList = () => Q.grants.all().map(g => ({ ...g, wsName: wsNameOf(g.ws), write: g.scope.includes('cortexui:write') }));
  const disconnect = id => { Q.delGrant.run(String(id || '')); return grantList(); };

  return { publicRoute, authorize, bearer, challenge, origin, resourceOf, grantList, disconnect, SCOPES };
};
