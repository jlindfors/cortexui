// CortexUI's spell checker, run in a Web Worker so checking and suggestions never slow down typing.
// Bundled into public/vendor/spell-worker.js (npm run build). Dictionary: Hunspell en_US from SCOWL (public/vendor/dict/).
import nspell from 'nspell';

let sp = null, personal = new Set(), queue = [];
const norm = w => w.replace(/[’‘]/g, "'");

async function init(base) {
  const [aff, dic] = await Promise.all(['en_US.aff', 'en_US.dic'].map(f => fetch(base + f, { credentials: 'same-origin' }).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.text(); })));
  sp = nspell(aff, dic);
  for (const w of personal) sp.add(w);
  postMessage({ t: 'ready' });
  for (const m of queue.splice(0)) handle(m);
}
function ok(w) {
  w = norm(w);
  if (personal.has(w) || personal.has(w.toLowerCase())) return true;
  if (sp.correct(w)) return true;
  // Possessives and contractions the dictionary does not list: "CortexUI's", "teacher's".
  const m = /^(.+)'s?$/i.exec(w); if (m && sp.correct(m[1])) return true;
  return false;
}
function handle(m) {
  if (m.t === 'init') { personal = new Set((m.words || []).map(norm)); init(m.base).catch(e => postMessage({ t: 'error', message: String(e.message || e) })); return; }
  if (m.t === 'words') { // the personal dictionary changed
    const next = new Set((m.words || []).map(norm));
    if (sp) { for (const w of personal) if (!next.has(w)) sp.remove(w); for (const w of next) if (!personal.has(w)) sp.add(w); }
    personal = next; return;
  }
  if (!sp) { queue.push(m); return; }
  if (m.t === 'check') postMessage({ t: 'checked', id: m.id, bad: m.words.filter(w => !ok(w)) });
  else if (m.t === 'suggest') {
    let list = [];
    try { list = sp.suggest(norm(m.word)); } catch {}
    postMessage({ t: 'suggest', id: m.id, list: list.slice(0, 7) });
  }
}
onmessage = e => handle(e.data);
