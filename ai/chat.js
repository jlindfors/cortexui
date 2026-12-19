'use strict';
// Talking to a model with CortexUI's tools: one agent loop per message. The model asks for tools, the shared tool layer
// runs them (with the same switches, approval rule and audit log as the MCP connector), and the results go back until
// the model answers. Used by the chat test in Settings → AI now, and by the chatbot, voice mode and automations later.
//
// Providers: Anthropic (Claude, through the official SDK), OpenAI (ChatGPT models, or any server with an OpenAI-style
// Chat Completions API, over HTTP) and Ollama (a local model server, over its HTTP API).
const Anthropic = require('@anthropic-ai/sdk');

const MAX_ROUNDS = 10;
const RESULT_MAX = 60000; // characters of one tool result sent back to the model
// Models that accept the server-side refusal fallback (a declined request is retried on another model).
const FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);
const DEFAULT_MODEL = 'claude-opus-5-5';
const OPENAI_MODEL = 'gpt-6.3-astra';
const OPENAI_URL = 'https://api.openai.com/v1';

function systemPrompt(day, tz) {
  return [
    "You are the assistant inside CortexUI, the user's self-hosted notes app: daily notes (a journal page per day), pages,",
    'and objects such as people, places, links, lists (shopping lists), recipes, movies, books, trackers, areas and custom objects.',
    'Use the tools to look things up and to make changes. Search before you say something is not there.',
    'When you add text to a note, write Markdown: "- [ ] task" for a task and [[Name]] to link a person, page or object.',
    'If a change is waiting for approval, tell the user it will happen once they approve it in CortexUI.',
    'Keep replies short and plain; they may be read aloud.',
    `Today is ${day} (time zone ${tz}).`
  ].join(' ');
}

const clip = s => (s.length > RESULT_MAX ? s.slice(0, RESULT_MAX) + '\n…(cut)' : s);

module.exports = function makeChat({ tools }) {
  // tools(): the tools a chat may use. Each run gets call(name, args), which runs one through the shared layer and
  // returns { ok, status, text, data }.

  async function anthropic(cfg, history, message, opts) {
    const { call } = opts;
    if (!cfg.key) throw Object.assign(new Error('Add an Anthropic API key first (Connection).'), { code: 400 });
    const client = new Anthropic({ apiKey: cfg.key, timeout: 120000, maxRetries: 2 });
    const model = cfg.model || DEFAULT_MODEL;
    const defs = tools().map(t => ({ name: t.name, description: t.description, input_schema: t.input }));
    const messages = [...history, { role: 'user', content: message }];
    const steps = [], usage = { input: 0, output: 0 };
    let reply = '', stop = '';
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const params = { model, max_tokens: 16000, system: opts.system, tools: defs, messages };
      // A declined request is retried on a fallback model in the same call, where the model supports it.
      if (FALLBACK_MODELS.has(model)) { params.betas = ['server-side-fallback-2026-07-01']; params.fallbacks = 'default'; }
      let res;
      try { res = await client.beta.messages.create(params); }
      catch (e) {
        if (e instanceof Anthropic.AuthenticationError) throw Object.assign(new Error('Anthropic did not accept the API key.'), { code: 502 });
        if (e instanceof Anthropic.NotFoundError) throw Object.assign(new Error(`Anthropic does not know the model "${model}".`), { code: 502 });
        if (e instanceof Anthropic.RateLimitError) throw Object.assign(new Error('Anthropic says to slow down (rate limit). Try again in a minute.'), { code: 502 });
        if (e instanceof Anthropic.BadRequestError) throw Object.assign(new Error('Anthropic refused the request: ' + (e.message || 'bad request')), { code: 502 });
        if (e instanceof Anthropic.APIError) throw Object.assign(new Error(`Anthropic error${e.status ? ' ' + e.status : ''}: ${e.message}`), { code: 502 });
        throw e;
      }
      usage.input += res.usage?.input_tokens || 0; usage.output += res.usage?.output_tokens || 0;
      messages.push({ role: 'assistant', content: res.content });
      stop = res.stop_reason;
      const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
      if (text) reply = text;
      if (stop === 'pause_turn') continue;
      if (stop === 'refusal') { reply = reply || 'The model declined to help with that.'; break; }
      if (stop !== 'tool_use') break;
      const results = [];
      for (const b of res.content.filter(x => x.type === 'tool_use')) {
        const r = await call(b.name, b.input);
        steps.push({ tool: b.name, args: b.input, ok: r.ok, status: r.status, result: r.data ?? r.text });
        results.push({ type: 'tool_result', tool_use_id: b.id, content: clip(r.text), ...(r.ok ? {} : { is_error: true }) });
      }
      messages.push({ role: 'user', content: results });
      if (round === MAX_ROUNDS - 1) reply = (reply ? reply + '\n\n' : '') + '(Stopped after too many tool calls.)';
    }
    return { reply, steps, history: messages, stop, usage, model };
  }

  // OpenAI's Chat Completions API. It also fits other OpenAI-style servers (LM Studio, vLLM, OpenRouter…) through the
  // address setting. History stays on our side, so nothing is stored at OpenAI between messages.
  async function openai(cfg, history, message, opts) {
    const { call } = opts;
    if (!cfg.openaiKey) throw Object.assign(new Error('Add an OpenAI API key first (Connection).'), { code: 400 });
    const base = String(cfg.openaiUrl || OPENAI_URL).replace(/\/+$/, ''), model = cfg.openaiModel || OPENAI_MODEL;
    const defs = tools().map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input } }));
    const messages = [...(history.length ? history : [{ role: 'system', content: opts.system }]), { role: 'user', content: message }];
    const steps = [], usage = { input: 0, output: 0 };
    let reply = '', stop = '';
    for (let round = 0; round < MAX_ROUNDS; round++) {
      let r;
      try { r = await fetch(base + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.openaiKey }, body: JSON.stringify({ model, messages, tools: defs, max_completion_tokens: 16000 }), signal: AbortSignal.timeout(300000) }); }
      catch { throw Object.assign(new Error(`Could not reach OpenAI at ${base}.`), { code: 502 }); }
      if (!r.ok) throw Object.assign(new Error(await openaiError(r, model)), { code: 502 });
      const res = await r.json(), ch = (res.choices || [])[0] || {}, m = ch.message || {};
      usage.input += res.usage?.prompt_tokens || 0; usage.output += res.usage?.completion_tokens || 0;
      const calls = Array.isArray(m.tool_calls) ? m.tool_calls.filter(c => c.type === 'function' || c.function) : [];
      messages.push({ role: 'assistant', content: m.content || null, ...(calls.length ? { tool_calls: calls } : {}) });
      if (typeof m.content === 'string' && m.content.trim()) reply = m.content.trim();
      if (m.refusal) reply = m.refusal;
      stop = ch.finish_reason || 'stop';
      if (!calls.length) break;
      for (const c of calls) {
        const name = c.function?.name; let args = {};
        try { args = JSON.parse(c.function?.arguments || '{}') || {}; } catch { args = null; }
        const x = args === null ? { ok: false, status: 'error', text: JSON.stringify({ error: 'The tool arguments were not valid JSON.' }) } : await call(name, args);
        steps.push({ tool: name, args, ok: x.ok, status: x.status, result: x.data ?? x.text });
        messages.push({ role: 'tool', tool_call_id: c.id, content: clip(x.text) });
      }
      if (round === MAX_ROUNDS - 1) reply = (reply ? reply + '\n\n' : '') + '(Stopped after too many tool calls.)';
    }
    return { reply, steps, history: messages, stop, usage, model };
  }
  async function openaiError(r, model) {
    let msg = ''; try { const j = await r.json(); msg = j?.error?.message || ''; } catch {}
    if (r.status === 401) return 'OpenAI did not accept the API key.';
    if (r.status === 404) return `OpenAI does not know the model "${model}"${msg ? ': ' + msg : ''}.`;
    if (r.status === 429) return 'OpenAI says to slow down or add credit (' + (msg || 'rate limit') + ').';
    return `OpenAI error ${r.status}${msg ? ': ' + msg : ''}`;
  }

  async function ollama(cfg, history, message, opts) {
    const { call } = opts;
    const base = String(cfg.ollamaUrl || '').replace(/\/+$/, '');
    if (!base) throw Object.assign(new Error('Set the Ollama address first (Connection).'), { code: 400 });
    if (!cfg.ollamaModel) throw Object.assign(new Error('Choose an Ollama model first (Connection).'), { code: 400 });
    const defs = tools().map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input } }));
    const messages = [...(history.length ? history : [{ role: 'system', content: opts.system }]), { role: 'user', content: message }];
    const steps = [], usage = { input: 0, output: 0 };
    let reply = '', stop = '';
    for (let round = 0; round < MAX_ROUNDS; round++) {
      let r;
      try { r = await fetch(base + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: cfg.ollamaModel, messages, tools: defs, stream: false }), signal: AbortSignal.timeout(300000) }); }
      catch { throw Object.assign(new Error(`Could not reach Ollama at ${base}.`), { code: 502 }); }
      if (!r.ok) throw Object.assign(new Error(`Ollama answered ${r.status}: ${(await r.text()).slice(0, 300)}`), { code: 502 });
      const res = await r.json(), m = res.message || {};
      usage.input += res.prompt_eval_count || 0; usage.output += res.eval_count || 0;
      messages.push({ role: 'assistant', content: m.content || '', ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}) });
      if (m.content && m.content.trim()) reply = m.content.trim();
      stop = res.done_reason || 'stop';
      if (!m.tool_calls || !m.tool_calls.length) break;
      for (const c of m.tool_calls) {
        const name = c.function?.name; let args = c.function?.arguments || {};
        if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
        const x = await call(name, args);
        steps.push({ tool: name, args, ok: x.ok, status: x.status, result: x.data ?? x.text });
        messages.push({ role: 'tool', tool_name: name, content: clip(x.text) });
      }
      if (round === MAX_ROUNDS - 1) reply = (reply ? reply + '\n\n' : '') + '(Stopped after too many tool calls.)';
    }
    return { reply, steps, history: messages, stop, usage, model: cfg.ollamaModel };
  }

  // Checks that the provider answers and knows the model, without spending tokens.
  async function check(cfg) {
    if (cfg.provider === 'ollama') {
      const base = String(cfg.ollamaUrl || '').replace(/\/+$/, '');
      if (!base) return { ok: false, message: 'Set the Ollama address first.' };
      let r; try { r = await fetch(base + '/api/tags', { signal: AbortSignal.timeout(10000) }); } catch { return { ok: false, message: `Could not reach Ollama at ${base}.` }; }
      if (!r.ok) return { ok: false, message: `Ollama answered ${r.status}.` };
      const names = ((await r.json()).models || []).map(m => m.name);
      if (cfg.ollamaModel && !names.some(n => n === cfg.ollamaModel || n === cfg.ollamaModel + ':latest')) return { ok: false, message: `Ollama is running but has no model "${cfg.ollamaModel}".`, models: names };
      return { ok: true, message: `Ollama is running${cfg.ollamaModel ? ` and has ${cfg.ollamaModel}` : ''}.`, models: names };
    }
    if (cfg.provider === 'openai') {
      if (!cfg.openaiKey) return { ok: false, message: 'Add an OpenAI API key first.' };
      const base = String(cfg.openaiUrl || OPENAI_URL).replace(/\/+$/, ''), model = cfg.openaiModel || OPENAI_MODEL;
      let r; try { r = await fetch(base + '/models', { headers: { authorization: 'Bearer ' + cfg.openaiKey }, signal: AbortSignal.timeout(15000) }); } catch { return { ok: false, message: `Could not reach OpenAI at ${base}.` }; }
      if (!r.ok) return { ok: false, message: await openaiError(r, model) };
      const ids = ((await r.json()).data || []).map(m => m.id).filter(Boolean).sort();
      if (!ids.includes(model)) return { ok: false, message: `The key works, but this account has no model "${model}".`, models: ids };
      return { ok: true, message: `Connected. ${model} is ready.`, models: ids };
    }
    if (!cfg.key) return { ok: false, message: 'Add an Anthropic API key first.' };
    const client = new Anthropic({ apiKey: cfg.key, timeout: 15000, maxRetries: 1 });
    const model = cfg.model || DEFAULT_MODEL;
    try { const m = await client.models.retrieve(model); return { ok: true, message: `Connected. ${m.display_name || model} is ready.` }; }
    catch (e) {
      if (e instanceof Anthropic.AuthenticationError) return { ok: false, message: 'Anthropic did not accept the API key.' };
      if (e instanceof Anthropic.NotFoundError) return { ok: false, message: `The key works, but Anthropic does not know the model "${model}".` };
      if (e instanceof Anthropic.APIError) return { ok: false, message: `Anthropic error${e.status ? ' ' + e.status : ''}: ${e.message}` };
      return { ok: false, message: 'Could not reach Anthropic.' };
    }
  }

  async function run(cfg, { history = [], message, day, tz, call }) {
    const opts = { system: systemPrompt(day, tz), call };
    if (cfg.provider === 'ollama') return ollama(cfg, history, message, opts);
    if (cfg.provider === 'openai') return openai(cfg, history, message, opts);
    return anthropic(cfg, history, message, opts);
  }
  return { run, check, DEFAULT_MODEL, OPENAI_MODEL, OPENAI_URL };
};
