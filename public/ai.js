// Settings → AI (@ai): connect a model, make API tokens for the MCP connector, turn tools on and off, approve
// changes, try tools in the test console, chat with the model, and read the activity log of everything an AI did.
// It talks only to /api/ai/… on the server; the shared tool layer lives in ai/ on the server.
// app.js calls CortexAI.render(host, helpers) when the AI page is shown.
(function () {
  'use strict';
  let H = null; // helpers from app.js: { esc, toast, U, J, ws(), open }
  let D = null; // GET api/ai
  let root = null;
  const st = { newToken: null, replacingKey: false, replacingOpenai: false, appSteps: '', check: null, models: [], tool: '', json: false, out: null, busy: false, chat: [], history: [], provider: '', chatBusy: false, chatDry: false, dry: false, log: [], logSrc: '', logMore: true, openRow: null };
  const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'];
  const OPENAI_MODELS = ['gpt-6.3-astra', 'gpt-6-luna'];
  const PROVIDERS = { anthropic: 'Anthropic', openai: 'OpenAI', ollama: 'Ollama' };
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
  // A saved key shows only its last characters; the key itself never comes back from the server.
  function keyRow(o) {
    return o.set && !o.replacing
      ? `<div class="strow"><div class="stlbl"><b>API key saved <code>${esc(o.hint)}</code></b><small>${o.fromEnv ? `Set on the server with ${o.env}.` : 'Kept on your CortexUI server. It is never shown again or sent to the browser.'}</small></div><button class="stbtn" data-ai="${o.p}-replace">Replace</button>${o.fromEnv ? '' : `<button class="stbtn ghost" data-ai="${o.p}-remove">Remove</button>`}</div>`
      : `<div class="strow aiform"><div class="stlbl"><b>API key</b><small>${o.where} It stays on your server.</small></div><input type="password" class="aiin" data-f="${o.p}" placeholder="${o.ph}" autocomplete="off" spellcheck="false"><button class="stbtn" data-ai="${o.p}-save">Save key</button>${o.replacing ? `<button class="stbtn ghost" data-ai="${o.p}-cancel">Cancel</button>` : ''}</div>`;
  }
  function connHtml() {
    const s = D.settings, pv = s.provider;
    const opt = (v, title, sub) => `<label class="aiopt${pv === v ? ' on' : ''}"><input type="radio" name="aiprov" value="${v}"${pv === v ? ' checked' : ''}><b>${title}</b><small>${sub}</small></label>`;
    const chk = st.check ? `<p class="aicheck ${st.check.ok ? 'ok' : 'bad'}">${esc(st.check.message)}</p>` : '';
    const list = (id, arr) => `<datalist id="${id}">${arr.map(m => `<option value="${esc(m)}">`).join('')}</datalist>`;
    const body = pv === 'anthropic' ? `${keyRow({ p: 'key', set: s.keySet, hint: s.keyHint, fromEnv: s.keyFromEnv, env: 'CORTEXUI_ANTHROPIC_API_KEY', replacing: st.replacingKey, where: 'Make one at console.anthropic.com under API keys.', ph: 'sk-ant-…' })}
    <div class="strow aiform"><div class="stlbl"><b>Model</b><small>Claude Opus 5.5 is the default. Sonnet and Haiku are cheaper and faster.</small></div><input class="aiin" data-f="model" list="aimodels" value="${esc(s.model)}" spellcheck="false">${list('aimodels', MODELS)}<button class="stbtn" data-ai="save-model">Save</button></div>`
      : pv === 'openai' ? `${keyRow({ p: 'okey', set: s.openaiKeySet, hint: s.openaiKeyHint, fromEnv: s.openaiKeyFromEnv, env: 'CORTEXUI_OPENAI_API_KEY', replacing: st.replacingOpenai, where: 'Make one at platform.openai.com under API keys. A ChatGPT Plus or Pro subscription does not include API use; to use your subscription, connect ChatGPT to CortexUI instead (below).', ph: 'sk-…' })}
    <div class="strow aiform"><div class="stlbl"><b>Model</b><small>GPT-6.3 Astra is the default. "Check connection" lists every model your key can use.</small></div><input class="aiin" data-f="openaiModel" list="aoimodels" value="${esc(s.openaiModel)}" spellcheck="false">${list('aoimodels', st.models.length ? st.models : OPENAI_MODELS)}<button class="stbtn" data-ai="save-openai">Save</button></div>
    <details class="airecent"><summary>Other OpenAI-style servers</summary><div class="strow aiform"><div class="stlbl"><b>API address</b><small>Leave as is for OpenAI. LM Studio, vLLM, OpenRouter and others with a Chat Completions API work too.</small></div><input class="aiin" data-f="openaiUrl" value="${esc(s.openaiUrl)}" placeholder="${esc(s.openaiDefaultUrl)}" spellcheck="false"><button class="stbtn" data-ai="save-openai">Save</button></div></details>`
      : `<div class="strow aiform"><div class="stlbl"><b>Ollama address</b><small>Where Ollama runs, as the CortexUI server sees it.</small></div><input class="aiin" data-f="ollamaUrl" value="${esc(s.ollamaUrl)}" placeholder="http://192.168.1.10:11434" spellcheck="false"><button class="stbtn" data-ai="save-ollama">Save</button></div>
    <div class="strow aiform"><div class="stlbl"><b>Model</b><small>A model you pulled in Ollama that can use tools, such as qwen3 or llama3.1.</small></div><input class="aiin" data-f="ollamaModel" list="aiomodels" value="${esc(s.ollamaModel)}" spellcheck="false">${list('aiomodels', st.models)}<button class="stbtn" data-ai="save-ollama">Save</button></div>`;
    return `<h2>Connection</h2>
    <div class="stlbl head"><b>Model provider</b><small>The AI model the chat (and later the chatbot, voice and automations) uses, paid with an API key. Claude and ChatGPT subscriptions connect the other way round: see "Connect Claude or ChatGPT" below.</small></div>
    <div class="aiprov three" role="radiogroup" aria-label="Model provider">
      ${opt('anthropic', 'Anthropic (Claude)', 'Claude models with your API key. Paid per use.')}
      ${opt('openai', 'OpenAI (ChatGPT)', 'GPT models with your API key. Paid per use.')}
      ${opt('ollama', 'Ollama', 'A model running on your own server. Free, private, slower.')}
    </div>
    ${body}
    <p class="aibtns"><button class="stbtn" data-ai="check">Check connection</button></p>${chk}
    <div class="strow aiform"><div class="stlbl"><b>Time zone</b><small>What "today" means for the AI's daily note tools.</small></div><input class="aiin" data-f="timezone" value="${esc(s.timezone)}" spellcheck="false">${browserTz() && browserTz() !== s.timezone ? `<button class="stbtn" data-ai="tz-browser">Use ${esc(browserTz())}</button>` : ''}<button class="stbtn" data-ai="save-tz">Save</button></div>`;
  }

  function mcpUrl() { return D.settings.publicUrl ? D.settings.publicUrl + '/mcp' : new URL('mcp', document.baseURI).href; }
  // Claude and ChatGPT (with a subscription, no API key) add CortexUI as a connector and sign in here with OAuth.
  function appsHtml() {
    const url = mcpUrl(), https = url.startsWith('https://'), wsMany = D.workspaces.length > 1;
    const apps = (D.apps || []).map(g => `<div class="strow"><div class="stlbl"><b>${esc(g.name)} <span class="aibadge ${g.write ? 'w' : ''}">${g.write ? 'Read and write' : 'Read only'}</span></b><small>${esc(g.host)}${wsMany ? ' · ' + esc(g.wsName) : ''} · Connected ${esc(when(g.created))} · Last used ${esc(when(g.used))}</small></div><button class="stbtn" data-ai="app-off" data-id="${esc(g.id)}">Disconnect</button></div>`).join('');
    const tab = (k, label) => `<button class="stbtn${st.appSteps === k ? ' on' : ''}" data-ai="steps" data-k="${k}" aria-pressed="${st.appSteps === k}">${label}</button>`;
    const steps = st.appSteps === 'claude' ? `<ol class="aisteps2">
        <li>In Claude (claude.ai, the desktop app or the phone app), open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>.</li>
        <li>Name it <b>CortexUI</b> and paste the address above as the URL. Leave the advanced settings empty.</li>
        <li>Click <b>Add</b>, then <b>Connect</b>. A CortexUI page opens: sign in if asked, pick the access, and click <b>Allow</b>.</li>
        <li>In a chat, turn CortexUI on from the tools menu and ask, for example, "What's on today's note?".</li></ol>`
      : st.appSteps === 'chatgpt' ? `<ol class="aisteps2">
        <li>In ChatGPT on the web, turn on <b>Developer mode</b> if you haven't (Settings → Apps → Advanced settings). It needs a paid plan, such as Plus or Pro.</li>
        <li>Add a custom MCP server (in the Apps or Plugins page: <b>+</b> → <b>Add custom MCP server</b>). Name it <b>CortexUI</b>, paste the address above, and pick <b>OAuth</b> for authentication.</li>
        <li>Confirm. A CortexUI page opens: sign in if asked, pick the access, and click <b>Allow</b>.</li>
        <li>In a chat, choose CortexUI from the tools (Developer mode) and ask it something.</li></ol>`
      : st.appSteps === 'code' ? `<div class="aicode"><code>${esc(`claude mcp add --transport http cortexui ${url}`)}</code><button class="stbtn" data-ai="copy" data-v="${esc(`claude mcp add --transport http cortexui ${url}`)}">Copy</button></div><p class="aidesc">Then run /mcp in Claude Code and choose to authenticate. A token (below) works too, also on a home network.</p>` : '';
    return `<div class="stlbl head"><b>Connect Claude or ChatGPT</b><small>Use your Claude or ChatGPT subscription: add CortexUI as a connector in the app and sign in with your CortexUI login. No API key or token to paste.</small></div>
    ${https ? '' : '<p class="aicheck bad">Claude and ChatGPT connect from the internet, so CortexUI must be reachable over https at a public address. Open CortexUI at that address, or set it below.</p>'}
    <div class="aicode"><code>${esc(url)}</code><button class="stbtn" data-ai="copy" data-v="${esc(url)}">Copy</button></div>
    <p class="aibtns">${tab('claude', 'Steps for Claude')}${tab('chatgpt', 'Steps for ChatGPT')}${tab('code', 'Claude Code')}</p>${steps}
    <details class="airecent"><summary>Public address</summary><div class="strow aiform"><div class="stlbl"><b>Public address</b><small>The https address the internet uses to reach CortexUI. Leave empty to use the address in your browser.</small></div><input class="aiin" data-f="publicUrl" value="${esc(D.settings.publicUrl)}" placeholder="https://notes.example.com" spellcheck="false"><button class="stbtn" data-ai="save-public">Save</button></div></details>
    <div class="stlbl head"><b>Connected apps</b><small>Apps you allowed. Disconnecting signs them out at once.</small></div>
    <div class="strows">${apps || '<p class="nil">No apps connected yet.</p>'}</div>`;
  }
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
    ${appsHtml()}
    <div class="stlbl head"><b>API tokens</b><small>For scripts and apps that can't sign in, such as a JSON config with mcp-remote. Each token is its own login, so you can see what it did and revoke it on its own.</small></div>
    ${snippet}
    <div class="stlbl head"><b>Your tokens</b><small>Read only tokens can search and read. Read and write tokens can also add to notes and lists and create entries.</small></div>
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
    <div class="stlbl head"><b>Chat test</b><small>Talk to your model with these tools, the way the chatbot will. ${D.settings.provider === 'ollama' ? 'Runs on your Ollama model.' : `Each message uses ${PROVIDERS[D.settings.provider]} API credit.`}</small></div>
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
      else if (a === 'okey-replace') { st.replacingOpenai = true; paint('conn'); root.querySelector('[data-f="okey"]')?.focus(); }
      else if (a === 'okey-cancel') { st.replacingOpenai = false; paint('conn'); }
      else if (a === 'okey-save') { const k = val('okey').trim(); if (!k) return H.toast('Paste the API key first.'); st.replacingOpenai = false; await saveSettings({ openaiKey: k }); }
      else if (a === 'okey-remove') { await saveSettings({ openaiKey: null }); }
      else if (a === 'save-openai') await saveSettings({ openaiModel: val('openaiModel'), ...(root.querySelector('[data-f="openaiUrl"]') ? { openaiUrl: val('openaiUrl') } : {}) });
      else if (a === 'save-public') { await saveSettings({ publicUrl: val('publicUrl') }, ['mcp']); }
      else if (a === 'steps') { st.appSteps = st.appSteps === b.dataset.k ? '' : b.dataset.k; paint('mcp'); }
      else if (a === 'app-off') {
        const g = (D.apps || []).find(x => x.id === b.dataset.id);
        if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Disconnect now'; b.classList.add('danger'); setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.textContent = 'Disconnect'; b.classList.remove('danger'); } }, 4000); return; }
        D.apps = await req('DELETE', 'api/ai/apps?id=' + encodeURIComponent(b.dataset.id)); paint('mcp'); H.toast(`${g ? g.name : 'The app'} is disconnected.`);
      }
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
    if (e.key === 'Enter' && e.target.dataset?.f === 'okey') { e.preventDefault(); root.querySelector('[data-ai="okey-save"]')?.click(); }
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
