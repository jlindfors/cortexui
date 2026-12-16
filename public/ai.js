// Settings → AI (@ai): connect a model, make API tokens for the MCP connector, turn tools on and off, approve
// changes, try tools in the test console, chat with the model, and read the activity log of everything an AI did.
// It talks only to /api/ai/… on the server; the shared tool layer lives in ai/ on the server.
// app.js calls CortexAI.render(host, helpers) when the AI page is shown.
(function () {
  'use strict';
  let H = null; // helpers from app.js: { esc, toast, U, J, ws(), open }
  let D = null; // GET api/ai
  let root = null;
  const st = { newToken: null, replacingKey: false, check: null, models: [], tool: '', json: false, out: null, busy: false, chat: [], history: [], provider: '', chatBusy: false, chatDry: false, dry: false, log: [], logSrc: '', logMore: true, openRow: null };
  const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'];
  const esc = s => H.esc(s == null ? '' : String(s));
  const when = t => (t ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never');
  const pretty = v => (typeof v === 'string' ? v : JSON.stringify(v, null, 2));
  const browserTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

  async function req(method, url, body) {
    const r = await fetch(H.U(url), { method, headers: body === undefined ? {} : H.J, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : await r.text();
    if (!r.ok) throw new Error(typeof data === 'string' ? data || 'Request failed' : data.error || 'Request failed');
    return data;
  }
  async function load() { D = await req('GET', 'api/ai'); }
  async function loadLog(more) {
    const before = more && st.log.length ? st.log[st.log.length - 1].id : '';
    const rows = await req('GET', `api/ai/audit?limit=50${before ? '&before=' + before : ''}${st.logSrc ? '&source=' + encodeURIComponent(st.logSrc) : ''}`);
    st.log = more ? [...st.log, ...rows] : rows; st.logMore = rows.length === 50;
  }

  // ---------- sections ----------
  function connHtml() {
    const s = D.settings, ant = s.provider === 'anthropic';
    const key = s.keySet && !st.replacingKey
      ? `<div class="strow"><div class="stlbl"><b>API key saved <code>${esc(s.keyHint)}</code></b><small>${s.keyFromEnv ? 'Set on the server with CORTEXUI_ANTHROPIC_API_KEY.' : 'Kept on your CortexUI server. It is never shown again or sent to the browser.'}</small></div><button class="stbtn" data-ai="key-replace">Replace</button>${s.keyFromEnv ? '' : '<button class="stbtn ghost" data-ai="key-remove">Remove</button>'}</div>`
      : `<div class="strow aiform"><div class="stlbl"><b>API key</b><small>Make one at console.anthropic.com under API keys. It stays on your server.</small></div><input type="password" class="aiin" data-f="key" placeholder="sk-ant-…" autocomplete="off" spellcheck="false"><button class="stbtn" data-ai="key-save">Save key</button>${st.replacingKey ? '<button class="stbtn ghost" data-ai="key-cancel">Cancel</button>' : ''}</div>`;
    const chk = st.check ? `<p class="aicheck ${st.check.ok ? 'ok' : 'bad'}">${esc(st.check.message)}</p>` : '';
    return `<h2>Connection</h2>
    <div class="stlbl head"><b>Model provider</b><small>The AI model the chat (and later the chatbot, voice and automations) uses. Apps that connect over MCP bring their own model and don't need this.</small></div>
    <div class="aiprov" role="radiogroup" aria-label="Model provider">
      <label class="aiopt${ant ? ' on' : ''}"><input type="radio" name="aiprov" value="anthropic"${ant ? ' checked' : ''}><b>Anthropic (Claude)</b><small>Claude models with your API key. Paid per use.</small></label>
      <label class="aiopt${ant ? '' : ' on'}"><input type="radio" name="aiprov" value="ollama"${ant ? '' : ' checked'}><b>Ollama</b><small>A model running on your own server. Free, private, slower.</small></label>
    </div>
    ${ant ? `${key}
    <div class="strow aiform"><div class="stlbl"><b>Model</b><small>Claude Opus 5.5 is the default. Sonnet and Haiku are cheaper and faster.</small></div><input class="aiin" data-f="model" list="aimodels" value="${esc(s.model)}" spellcheck="false"><datalist id="aimodels">${MODELS.map(m => `<option value="${m}">`).join('')}</datalist><button class="stbtn" data-ai="save-model">Save</button></div>`
    : `<div class="strow aiform"><div class="stlbl"><b>Ollama address</b><small>Where Ollama runs, as the CortexUI server sees it.</small></div><input class="aiin" data-f="ollamaUrl" value="${esc(s.ollamaUrl)}" placeholder="http://192.168.1.10:11434" spellcheck="false"><button class="stbtn" data-ai="save-ollama">Save</button></div>
    <div class="strow aiform"><div class="stlbl"><b>Model</b><small>A model you pulled in Ollama that can use tools, such as qwen3 or llama3.1.</small></div><input class="aiin" data-f="ollamaModel" list="aiomodels" value="${esc(s.ollamaModel)}" spellcheck="false"><datalist id="aiomodels">${st.models.map(m => `<option value="${esc(m)}">`).join('')}</datalist><button class="stbtn" data-ai="save-ollama">Save</button></div>`}
    <p class="aibtns"><button class="stbtn" data-ai="check">Check connection</button></p>${chk}
    <div class="strow aiform"><div class="stlbl"><b>Time zone</b><small>What "today" means for the AI's daily note tools.</small></div><input class="aiin" data-f="timezone" value="${esc(s.timezone)}" spellcheck="false">${browserTz() && browserTz() !== s.timezone ? `<button class="stbtn" data-ai="tz-browser">Use ${esc(browserTz())}</button>` : ''}<button class="stbtn" data-ai="save-tz">Save</button></div>`;
  }

  function mcpUrl() { return new URL('mcp', document.baseURI).href; }
  function mcpHtml() {
    const url = mcpUrl(), wsMany = D.workspaces.length > 1;
    const rows = D.tokens.map(t => `<div class="strow"><div class="stlbl"><b>${esc(t.name)} <span class="aibadge ${t.scope === 'write' ? 'w' : ''}">${t.scope === 'write' ? 'Read and write' : 'Read only'}</span></b><small>${wsMany ? esc(t.wsName) + ' · ' : ''}Made ${esc(when(t.created))} · Last used ${esc(when(t.used))} · ends in ${esc(t.hint)}</small></div><button class="stbtn" data-ai="revoke" data-id="${esc(t.id)}">Revoke</button></div>`).join('');
    const nt = st.newToken;
    const snippet = nt ? `<div class="aitok">
      <b>Your new token for ${esc(nt.name)}</b><small>Copy it now: CortexUI keeps only a fingerprint and can't show it again.</small>
      <div class="aicode"><code>${esc(nt.token)}</code><button class="stbtn" data-ai="copy" data-v="${esc(nt.token)}">Copy</button></div>
      <small>Claude Code:</small>
      <div class="aicode"><code>${esc(`claude mcp add --transport http cortexui ${url} --header "Authorization: Bearer ${nt.token}"`)}</code><button class="stbtn" data-ai="copy" data-v="${esc(`claude mcp add --transport http cortexui ${url} --header "Authorization: Bearer ${nt.token}"`)}">Copy</button></div>
      <small>Apps that take a JSON config (through the mcp-remote bridge):</small>
      <div class="aicode"><pre>${esc(JSON.stringify({ mcpServers: { cortexui: { command: 'npx', args: ['-y', 'mcp-remote', url, '--header', `Authorization: Bearer ${nt.token}`] } } }, null, 2))}</pre><button class="stbtn" data-ai="copy" data-v="${esc(JSON.stringify({ mcpServers: { cortexui: { command: 'npx', args: ['-y', 'mcp-remote', url, '--header', `Authorization: Bearer ${nt.token}`] } } }, null, 2))}">Copy</button></div>
      <p><button class="stbtn" data-ai="tok-done">I've copied it</button></p></div>` : '';
    return `<h2>Connect apps (MCP)</h2>
    <div class="stlbl head"><b>Connector address</b><small>Claude Code, Claude Desktop and other MCP apps can search and add to CortexUI here. Each app signs in with its own token, so you can see what it did and revoke it on its own.</small></div>
    <div class="aicode"><code>${esc(url)}</code><button class="stbtn" data-ai="copy" data-v="${esc(url)}">Copy</button></div>
    ${snippet}
    <div class="stlbl head"><b>Tokens</b><small>Read only tokens can search and read. Read and write tokens can also add to notes and lists and create entries.</small></div>
    <div class="strows">${rows || '<p class="nil">No tokens yet.</p>'}</div>
    <div class="strow aiform aimk"><input class="aiin" data-f="tokName" placeholder="Name, such as Claude Desktop" maxlength="60"><select class="aiin" data-f="tokScope"><option value="read">Read only</option><option value="write">Read and write</option></select>${wsMany ? `<select class="aiin" data-f="tokWs">${D.workspaces.map(w => `<option value="${esc(w.id)}"${w.id === H.ws() ? ' selected' : ''}>${esc(w.name)}</option>`).join('')}</select>` : ''}<button class="primary" data-ai="tok-make"><svg><use href="#i-plus"/></svg>Make token</button></div>`;
  }

  function argsLine(a) { const s = JSON.stringify(a); return s.length > 160 ? s.slice(0, 160) + '…' : s; }
  function toolsHtml() {
    const s = D.settings, P = D.pending || { open: [], recent: [] };
    const wait = P.open.map(p => `<div class="aipend"><div class="stlbl"><b>${esc(toolTitle(p.tool))}</b><small>${esc(D.sources[p.source] || p.source)} · ${esc(p.actor)} · ${esc(when(p.t))}${D.workspaces.length > 1 ? ' · ' + esc(p.wsName) : ''}</small></div><pre>${esc(pretty(p.args))}</pre><p class="aibtns"><button class="primary" data-ai="approve" data-id="${esc(p.id)}">Approve</button><button class="stbtn" data-ai="reject" data-id="${esc(p.id)}">Reject</button></p></div>`).join('');
    const recent = P.recent.slice(0, 5).map(p => `<div class="airow"><span class="aipill ${esc(p.status)}">${esc(p.status)}</span><span>${esc(toolTitle(p.tool))}</span><small>${esc(p.actor)} · ${esc(when(p.decided))}</small></div>`).join('');
    const rows = D.tools.map(t => `<label class="strow stside${t.enabled ? '' : ' off'}"><span class="stlbl"><b>${esc(t.title)} <span class="aibadge ${t.write ? 'w' : ''}">${t.write ? 'Changes things' : 'Reads'}</span> <code>${esc(t.name)}</code></b><small>${esc(t.description)}</small></span><input type="checkbox" class="sttog" data-ai-tool="${esc(t.name)}"${t.enabled ? ' checked' : ''} role="switch" aria-label="${esc(t.title)}"></label>`).join('');
    return `<h2>Tools and safety</h2>
    <div class="stlbl head"><b>Changes</b><small>All of today's tools only add things: nothing is ever deleted or overwritten. The test console always runs right away.</small></div>
    <div class="aiprov" role="radiogroup" aria-label="Approval">
      <label class="aiopt${s.approval === 'none' ? ' on' : ''}"><input type="radio" name="aiappr" value="none"${s.approval === 'none' ? ' checked' : ''}><b>Run changes right away</b><small>Quick adds from your phone or Claude just happen. Every change is in the activity log.</small></label>
      <label class="aiopt${s.approval === 'writes' ? ' on' : ''}"><input type="radio" name="aiappr" value="writes"${s.approval === 'writes' ? ' checked' : ''}><b>Ask me first</b><small>Changes wait here until you approve them (for up to ${7} days).</small></label>
    </div>
    ${P.open.length || s.approval === 'writes' ? `<div class="stlbl head"><b>Waiting for approval <small class="aicount">${P.open.length}</small></b><small>${P.open.length ? 'Approve to make the change now, or reject it.' : 'Nothing is waiting.'}</small></div>${wait}` : ''}
    ${recent ? `<details class="airecent"><summary>Recently decided</summary>${recent}</details>` : ''}
    <div class="stlbl head"><b>Tools</b><small>What an AI may use. A tool that is off is hidden from connected apps and the chat.</small></div>
    <div class="strows">${rows}</div>`;
  }

  const toolTitle = n => D.tools.find(t => t.name === n)?.title || n;
  function fieldHtml(k, p, req) {
    const lbl = `<span>${esc(k)}${req ? ' <em>required</em>' : ''}</span>`, d = p.description ? `<small>${esc(p.description)}</small>` : '';
    if (p.enum) return `<label class="aifld">${lbl}<select class="aiin" data-arg="${esc(k)}" data-t="string"><option value=""></option>${p.enum.map(v => `<option>${esc(v)}</option>`).join('')}</select>${d}</label>`;
    if (p.type === 'boolean') return `<label class="aifld chk"><input type="checkbox" data-arg="${esc(k)}" data-t="boolean">${lbl}${d}</label>`;
    if (p.type === 'integer' || p.type === 'number') return `<label class="aifld">${lbl}<input class="aiin" type="number" data-arg="${esc(k)}" data-t="${p.type}"${p.minimum != null ? ` min="${p.minimum}"` : ''}${p.maximum != null ? ` max="${p.maximum}"` : ''}>${d}</label>`;
    if (p.type === 'array') return `<label class="aifld">${lbl}<textarea class="aiin" rows="3" data-arg="${esc(k)}" data-t="array" placeholder="One per line"></textarea>${d}</label>`;
    if (p.type === 'object') return `<label class="aifld">${lbl}<textarea class="aiin mono" rows="3" data-arg="${esc(k)}" data-t="object" placeholder='{"Author": "Frank Herbert"}'></textarea>${d}</label>`;
    const big = (p.maxLength || 0) > 2000 || k === 'text';
    return `<label class="aifld">${lbl}${big ? `<textarea class="aiin" rows="3" data-arg="${esc(k)}" data-t="string"></textarea>` : `<input class="aiin" data-arg="${esc(k)}" data-t="string" spellcheck="false">`}${d}</label>`;
  }
  function testHtml() {
    const tools = D.tools.filter(t => t.enabled);
    if (!tools.some(t => t.name === st.tool)) st.tool = tools[0]?.name || '';
    const t = D.tools.find(x => x.name === st.tool);
    const props = t ? Object.entries(t.input.properties || {}) : [];
    const form = !t ? '<p class="nil">Turn on a tool first.</p>' : st.json
      ? `<textarea class="aiin mono" rows="6" data-f="argsJson" spellcheck="false">{}</textarea>`
      : props.length ? `<div class="aiflds">${props.map(([k, p]) => fieldHtml(k, p, (t.input.required || []).includes(k))).join('')}</div>` : '<p class="nil">This tool takes no arguments.</p>';
    const o = st.out;
    const out = o ? `<div class="aiout"><p><span class="aipill ${esc(o.status)}">${esc(o.status === 'dry' ? 'dry run: nothing saved' : o.status)}</span><small>${o.ms} ms</small></p><pre>${esc(pretty(o.data))}</pre></div>` : '';
    const chat = st.chat.map(m => m.role === 'user' ? `<div class="aimsg me">${esc(m.text)}</div>`
      : m.role === 'error' ? `<div class="aimsg err">${esc(m.text)}</div>`
      : `<div class="aimsg ai">${m.steps?.length ? `<details class="aisteps"><summary>${m.steps.length} tool call${m.steps.length === 1 ? '' : 's'}</summary>${m.steps.map(s => `<div class="aistep"><span class="aipill ${esc(s.status)}">${esc(s.status)}</span><b>${esc(toolTitle(s.tool))}</b><pre>${esc(pretty(s.args))}</pre><pre class="res">${esc(pretty(s.result))}</pre></div>`).join('')}</details>` : ''}<div class="aitext">${esc(m.text || '(no reply)')}</div>${m.meta ? `<small>${esc(m.meta)}</small>` : ''}</div>`).join('');
    return `<h2>Test console</h2>
    <div class="stlbl head"><b>Run a tool</b><small>Runs exactly what an AI would run, in this workspace, and shows the raw result. Write tools can be dry-run first.</small></div>
    <div class="aitoolpick"><select class="aiin" data-f="tool">${tools.map(x => `<option value="${esc(x.name)}"${x.name === st.tool ? ' selected' : ''}>${esc(x.title)} (${esc(x.name)})</option>`).join('')}</select><label class="aichk"><input type="checkbox" data-f="json"${st.json ? ' checked' : ''}> Edit as JSON</label></div>
    ${t ? `<p class="aidesc">${esc(t.description)}</p>` : ''}
    ${form}
    <p class="aibtns">${t?.write ? `<label class="aichk"><input type="checkbox" data-f="dry"${st.dry ? ' checked' : ''}> Dry run (don't save)</label>` : ''}<button class="primary" data-ai="run"${t && !st.busy ? '' : ' disabled'}>${st.busy ? 'Running…' : 'Run'}</button></p>
    ${out}
    <div class="stlbl head"><b>Chat test</b><small>Talk to your model with these tools, the way the chatbot will. ${D.settings.provider === 'anthropic' ? 'Each message uses Anthropic API credit.' : 'Runs on your Ollama model.'}</small></div>
    <div class="aichat">${chat || '<p class="nil">Try "What\'s on my list for Costco?" or "Add call the dentist to today\'s note".</p>'}${st.chatBusy ? '<div class="aimsg ai busy">Thinking…</div>' : ''}</div>
    <div class="aichatin"><textarea class="aiin" rows="2" data-f="chatMsg" placeholder="Message" aria-label="Message"></textarea><button class="primary" data-ai="send"${st.chatBusy ? ' disabled' : ''}>Send</button></div>
    <p class="aibtns"><label class="aichk"><input type="checkbox" data-f="chatDry"${st.chatDry ? ' checked' : ''}> Dry run (changes are not saved)</label>${st.chat.length ? '<button class="stbtn ghost" data-ai="chat-new">New chat</button>' : ''}</p>`;
  }

  function logHtml() {
    const rows = st.log.map(r => {
      let args = r.args; try { args = JSON.parse(r.args); } catch {}
      const open = st.openRow === r.id;
      return `<button class="airow log${open ? ' open' : ''}" data-ai="row" data-id="${r.id}"><span class="aipill ${esc(r.status)}">${esc(r.status)}</span><span class="ait">${esc(toolTitle(r.tool))}</span><small>${esc(D.sources[r.source] || r.source)} · ${esc(r.actor)}${D.workspaces.length > 1 ? ' · ' + esc(r.wsName) : ''}</small><small class="aiw">${esc(when(r.t))} · ${r.ms} ms</small></button>`
        + (open ? `<div class="airowx"><small>Arguments</small><pre>${esc(pretty(args))}</pre><small>Result</small><pre>${esc(r.result)}</pre></div>` : '');
    }).join('');
    return `<h2>Activity</h2>
    <div class="stlbl head"><b>Everything an AI did</b><small>Every tool call from connected apps, the chat and the test console, newest first.</small></div>
    <p class="aibtns"><select class="aiin" data-f="logSrc"><option value="">All</option>${Object.entries(D.sources).map(([k, v]) => `<option value="${k}"${st.logSrc === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select><button class="stbtn" data-ai="log-refresh">Refresh</button></p>
    <div class="ailog">${rows || '<p class="nil">Nothing yet.</p>'}</div>
    ${st.log.length && st.logMore ? '<p><button class="stbtn" data-ai="log-more">Show older</button></p>' : ''}`;
  }

  // ---------- painting ----------
  const SECS = { conn: connHtml, mcp: mcpHtml, tools: toolsHtml, test: testHtml, log: logHtml };
  function paint(...keys) {
    if (!root || !root.isConnected) return;
    for (const k of keys.length ? keys : Object.keys(SECS)) {
      const el = root.querySelector(`.stsec[data-k="${k}"]`); if (!el) continue;
      // Keep what is being typed in fields that are drawn again.
      const keep = {}; for (const f of el.querySelectorAll('[data-f], [data-arg]')) if (f.type !== 'checkbox' && f.tagName !== 'SELECT') keep[f.dataset.f || 'a:' + f.dataset.arg] = f.value;
      el.innerHTML = SECS[k]();
      for (const f of el.querySelectorAll('[data-f], [data-arg]')) { const v = keep[f.dataset.f || 'a:' + f.dataset.arg]; if (v !== undefined && f.type !== 'checkbox' && f.tagName !== 'SELECT' && !(f.dataset.f === 'key')) f.value = v; }
    }
    const n = D?.pending?.open?.length || 0, b = root.querySelector('[data-go="tools"] .aicount');
    if (b) { b.textContent = n || ''; b.hidden = !n; }
  }
  function shell() {
    return `<div class="stpage aipage">
    <div class="ohead"><span class="sthi"><svg><use href="#i-graph"/></svg></span><div class="otitle"><h1>AI</h1><p class="sub">Connect AI apps and models to CortexUI, and see everything they do.</p></div></div>
    <nav class="stnav" aria-label="AI sections"><button data-go="conn">Connection</button><button data-go="mcp">Connect apps</button><button data-go="tools">Tools and safety <small class="aicount" hidden></small></button><button data-go="test">Test console</button><button data-go="log">Activity</button><button data-go="back" class="aiback">Settings</button></nav>
    ${Object.keys(SECS).map(k => `<section class="stsec" data-k="${k}"></section>`).join('')}
    </div>`;
  }
  const fail = e => H.toast(e.message || 'Something went wrong.');
  const val = f => root.querySelector(`[data-f="${f}"]`)?.value ?? '';

  async function saveSettings(patch, keys = ['conn']) {
    try { D.settings = await req('PUT', 'api/ai/settings', patch); st.check = null; paint(...keys); }
    catch (e) { fail(e); }
  }

  function collectArgs(t) {
    if (st.json) { const s = val('argsJson').trim() || '{}'; try { return JSON.parse(s); } catch { throw new Error('The arguments are not valid JSON.'); } }
    const a = {};
    for (const f of root.querySelectorAll('[data-arg]')) {
      const k = f.dataset.arg, ty = f.dataset.t;
      if (ty === 'boolean') { if (f.checked) a[k] = true; continue; }
      const v = f.value.trim(); if (!v) continue;
      if (ty === 'array') a[k] = v.split('\n').map(x => x.trim()).filter(Boolean);
      else if (ty === 'object') { try { a[k] = JSON.parse(v); } catch { throw new Error(`${k} is not valid JSON.`); } }
      else if (ty === 'integer' || ty === 'number') a[k] = Number(v);
      else a[k] = f.value;
    }
    return a;
  }
  async function run() {
    const t = D.tools.find(x => x.name === st.tool); if (!t || st.busy) return;
    let args; try { args = collectArgs(t); } catch (e) { return fail(e); }
    st.busy = true; paint('test');
    const t0 = performance.now();
    try { const r = await req('POST', 'api/ai/run', { tool: t.name, args, dry: t.write && st.dry }); st.out = { ...r, ms: Math.round(performance.now() - t0) }; }
    catch (e) { st.out = { status: 'error', data: e.message, ms: Math.round(performance.now() - t0) }; }
    st.busy = false; paint('test');
    refreshQuiet();
  }
  async function send() {
    const msg = val('chatMsg').trim(); if (!msg || st.chatBusy) return;
    const box = root.querySelector('[data-f="chatMsg"]'); if (box) box.value = '';
    st.chat.push({ role: 'user', text: msg }); st.chatBusy = true; paint('test');
    try {
      const r = await req('POST', 'api/ai/chat', { message: msg, history: st.history, provider: st.provider, dry: st.chatDry });
      st.history = r.history; st.provider = r.provider;
      st.chat.push({ role: 'ai', text: r.reply, steps: r.steps, meta: [r.model, r.usage ? `${r.usage.input} in, ${r.usage.output} out tokens` : '', r.stop && r.stop !== 'end_turn' && r.stop !== 'stop' ? 'stopped: ' + r.stop : ''].filter(Boolean).join(' · ') });
    } catch (e) { st.chat.push({ role: 'error', text: e.message }); }
    st.chatBusy = false; paint('test');
    root.querySelector('.aichat')?.lastElementChild?.scrollIntoView({ block: 'nearest' });
    refreshQuiet();
  }
  // The approvals and the log change as AIs work: fetch them again now and then while the page is open.
  async function refreshQuiet() {
    if (!root || !root.isConnected) return;
    try {
      const was = JSON.stringify(D.pending);
      D.pending = await req('GET', 'api/ai/pending');
      if (JSON.stringify(D.pending) !== was && !root.querySelector('.stsec[data-k="tools"]').contains(document.activeElement)) paint('tools');
      if (!st.openRow) { await loadLog(); paint('log'); }
    } catch {}
  }

  async function onClick(e) {
    const g = e.target.closest('[data-go]');
    if (g) { e.preventDefault(); if (g.dataset.go === 'back') return H.open('@settings'); return root.querySelector(`.stsec[data-k="${g.dataset.go}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    const b = e.target.closest('[data-ai]'); if (!b) return;
    e.preventDefault();
    const a = b.dataset.ai;
    try {
      if (a === 'key-replace') { st.replacingKey = true; paint('conn'); root.querySelector('[data-f="key"]')?.focus(); }
      else if (a === 'key-cancel') { st.replacingKey = false; paint('conn'); }
      else if (a === 'key-save') { const k = val('key').trim(); if (!k) return H.toast('Paste the API key first.'); st.replacingKey = false; await saveSettings({ key: k }); }
      else if (a === 'key-remove') { await saveSettings({ key: null }); }
      else if (a === 'save-model') await saveSettings({ model: val('model') });
      else if (a === 'save-ollama') await saveSettings({ ollamaUrl: val('ollamaUrl'), ollamaModel: val('ollamaModel') });
      else if (a === 'save-tz') await saveSettings({ timezone: val('timezone').trim() });
      else if (a === 'tz-browser') await saveSettings({ timezone: browserTz() });
      else if (a === 'check') {
        b.disabled = true; b.textContent = 'Checking…';
        st.check = await req('POST', 'api/ai/check', {}); if (st.check.models) st.models = st.check.models;
        paint('conn');
      }
      else if (a === 'copy') { await navigator.clipboard.writeText(b.dataset.v); H.toast('Copied.'); }
      else if (a === 'tok-make') {
        const name = val('tokName').trim(); if (!name) { H.toast('Give the token a name first.'); root.querySelector('[data-f="tokName"]')?.focus(); return; }
        st.newToken = await req('POST', 'api/ai/tokens', { name, scope: val('tokScope'), ws: val('tokWs') || H.ws() });
        const f = root.querySelector('[data-f="tokName"]'); if (f) f.value = '';
        D.tokens = await req('GET', 'api/ai/tokens'); paint('mcp');
      }
      else if (a === 'tok-done') { st.newToken = null; paint('mcp'); }
      else if (a === 'revoke') {
        const t = D.tokens.find(x => x.id === b.dataset.id);
        if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Revoke now'; b.classList.add('danger'); setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.textContent = 'Revoke'; b.classList.remove('danger'); } }, 4000); return; }
        D.tokens = await req('DELETE', 'api/ai/tokens?id=' + encodeURIComponent(b.dataset.id)); paint('mcp'); H.toast(`${t ? t.name : 'The token'} can no longer connect.`);
      }
      else if (a === 'approve' || a === 'reject') {
        b.disabled = true;
        const r = await req('POST', 'api/ai/pending', { id: b.dataset.id, approve: a === 'approve' });
        H.toast(r.status === 'approved' ? 'Approved and done.' : r.status === 'rejected' ? 'Rejected. Nothing was changed.' : 'It could not be done: ' + (r.result?.error || 'see the activity log.'));
        D.pending = await req('GET', 'api/ai/pending'); paint('tools'); await loadLog(); paint('log');
      }
      else if (a === 'run') await run();
      else if (a === 'send') await send();
      else if (a === 'chat-new') { st.chat = []; st.history = []; paint('test'); }
      else if (a === 'row') { const id = Number(b.dataset.id); st.openRow = st.openRow === id ? null : id; paint('log'); }
      else if (a === 'log-refresh') { st.openRow = null; await loadLog(); paint('log'); }
      else if (a === 'log-more') { await loadLog(true); paint('log'); }
    } catch (err) { fail(err); if (a === 'check') paint('conn'); }
  }
  async function onChange(e) {
    const t = e.target;
    if (t.name === 'aiprov') { st.models = []; return saveSettings({ provider: t.value }, ['conn', 'test']); }
    if (t.name === 'aiappr') return saveSettings({ approval: t.value }, ['tools']);
    if (t.dataset.aiTool) { D.settings = await req('PUT', 'api/ai/settings', { tools: { [t.dataset.aiTool]: t.checked } }).catch(fail) || D.settings; await load().catch(() => {}); return paint('tools', 'test'); }
    const f = t.dataset.f;
    if (f === 'tool') { st.tool = t.value; st.out = null; paint('test'); }
    else if (f === 'json') { st.json = t.checked; paint('test'); }
    else if (f === 'dry') st.dry = t.checked;
    else if (f === 'chatDry') st.chatDry = t.checked;
    else if (f === 'logSrc') { st.logSrc = t.value; st.openRow = null; try { await loadLog(); } catch (err) { fail(err); } paint('log'); }
  }
  function onKey(e) {
    if (e.key === 'Enter' && !e.shiftKey && e.target.dataset?.f === 'chatMsg') { e.preventDefault(); send(); }
    if (e.key === 'Enter' && e.target.dataset?.f === 'tokName') { e.preventDefault(); root.querySelector('[data-ai="tok-make"]')?.click(); }
    if (e.key === 'Enter' && e.target.dataset?.f === 'key') { e.preventDefault(); root.querySelector('[data-ai="key-save"]')?.click(); }
  }

  let timer = 0, shownWs = null;
  async function render(host, helpers) {
    H = helpers;
    // Drawn once per visit: the page keeps its own state, so repaints of the app around it leave it alone.
    if (root && root.isConnected && host.contains(root) && shownWs === H.ws()) return;
    host.innerHTML = shell(); root = host.querySelector('.aipage'); shownWs = H.ws();
    st.out = null;
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('keydown', onKey);
    for (const k of Object.keys(SECS)) root.querySelector(`.stsec[data-k="${k}"]`).innerHTML = '<p class="nil">Loading…</p>';
    try { await load(); await loadLog(); } catch (e) { root.querySelector('.stsec').innerHTML = `<p class="nil">Could not load the AI settings: ${esc(e.message)}</p>`; return; }
    paint();
    clearInterval(timer);
    timer = setInterval(() => { if (!root || !root.isConnected) { clearInterval(timer); return; } if (!document.hidden) refreshQuiet(); }, 15000);
  }
  self.CortexAI = { render };
})();
