'use strict';
{
// ---------- small helpers ----------
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
// Signed out (the sign-in ran out, or someone signed out elsewhere): any request to the server answers 401. Before the
// app has started that means the sign-in page; afterwards a small sign-in box, so nothing typed is lost.
let onSignedOut = null;
{
  const rawFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const r = await rawFetch(input, init);
    if (r.status === 401) {
      let same = true; try { same = new URL(typeof input === 'string' ? input : input.url, location.href).origin === location.origin; } catch {}
      if (same) { if (onSignedOut) onSignedOut(); else location.replace('login?next=' + encodeURIComponent(location.pathname + location.search + location.hash)); }
    }
    return r;
  };
}
// Settings kept in this browser were named grove.* before the app was renamed CortexUI. Carry them over once.
try {
  const old = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('grove.')) old.push(k); }
  for (const k of old) { const n = 'cortexui.' + k.slice(6); if (localStorage.getItem(n) == null) localStorage.setItem(n, localStorage.getItem(k)); localStorage.removeItem(k); }
} catch {}
const pad = n => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nameOf = p => p.slice(p.lastIndexOf('/') + 1);
const dirOf = p => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const cmp = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cleanPath = p => String(p).replace(/\\/g, '/').replace(/\.md$/i, '').split('/')
  .map(s => s.replace(/[\[\]#|^:*?"<>]/g, '').replace(/^@+/, '').trim()).filter(s => s && s !== '.' && s !== '..' && !s.startsWith('.')).join('/');
// Daily notes are named Daily/YYYY-MM-DD.
const DAILY = /^Daily\/(\d{4})-(\d{2})-(\d{2})$/;
const isDaily = p => DAILY.test(p || '');
const dailyPath = d => 'Daily/' + (typeof d === 'string' ? d : localDate(d));
const dayOf = p => { const m = (p || '').match(DAILY); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const longDate = d => d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
// A day's default title, e.g. "Sat 12/12/2026" (numeric part follows the browser's locale).
const dayName = d => d.toLocaleDateString(undefined, { weekday: 'short' }) + ' ' + d.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: 'numeric' });
const shortDate = d => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
// Tabs can also hold object pages: @people (everyone) and @person/<id> (one person).
const isObj = p => typeof p === 'string' && p[0] === '@';
const personPath = id => '@person/' + id;
const personId = p => (typeof p === 'string' && p.startsWith('@person/') ? p.slice(8) : null);
// Places work the same way: @places (all of them) and @place/<id>.
const placePath = id => '@place/' + id;
const placeId = p => (typeof p === 'string' && p.startsWith('@place/') ? p.slice(7) : null);
// Pages are every note that is not a day: projects, lists, anything with a name of its own. @pages lists them all.
const isPage = p => typeof p === 'string' && !!p && p[0] !== '@' && !isDaily(p) && !p.startsWith('Atomic/');
// Links (saved web pages) too: @links and @link/<id>.
const linkPath = id => '@link/' + id;
const linkId = p => (typeof p === 'string' && p.startsWith('@link/') ? p.slice(6) : null);
// Trackers (habits, amounts, measurements over time): @trackers and @tracker/<id>.
const trackerPath = id => '@tracker/' + id;
const trackerId = p => (typeof p === 'string' && p.startsWith('@tracker/') ? p.slice(9) : null);
// Lists (shopping lists and other checklists): @lists and @list/<id>. Their items never show on the Tasks page.
const listPath = id => '@list/' + id;
const listId = p => (typeof p === 'string' && p.startsWith('@list/') ? p.slice(6) : null);
// Recipes: @recipes and @recipe/<id>.
const recipePath = id => '@recipe/' + id;
const recipeId = p => (typeof p === 'string' && p.startsWith('@recipe/') ? p.slice(8) : null);
// Movies: @movies and @movie/<id>.
const moviePath = id => '@movie/' + id;
const movieId = p => (typeof p === 'string' && p.startsWith('@movie/') ? p.slice(7) : null);
// Books: @books and @book/<id>.
const bookPath = id => '@book/' + id;
const bookId = p => (typeof p === 'string' && p.startsWith('@book/') ? p.slice(6) : null);
// Areas (parts of life or work that anything can be filed under): @areas and @area/<id>.
const areaPath = id => '@area/' + id;
const areaId = p => (typeof p === 'string' && p.startsWith('@area/') ? p.slice(6) : null);
// Atomic notes are small notes of one idea each, kept in the Atomic folder. @atomics lists them.
const ATOMIC = 'Atomic';
const isAtomic = p => typeof p === 'string' && p.startsWith(ATOMIC + '/');
// Custom objects: @c/<type id> lists a type's entries, @x/<id> is one entry, @objdef/new or @objdef/<type id> designs a type.
const cxListPath = id => '@c/' + id;
const cxListId = p => (typeof p === 'string' && p.startsWith('@c/') ? p.slice(3) : null);
const customPath = id => '@x/' + id;
const customId = p => (typeof p === 'string' && p.startsWith('@x/') ? p.slice(3) : null);
const defEditId = p => (typeof p === 'string' && p.startsWith('@objdef/') ? p.slice(8) : null);
const isNewObj = p => p === '@person/new' || p === '@place/new' || p === '@link/new' || p === '@recipe/new' || p === '@movie/new' || p === '@book/new' || p === '@objdef/new';
// ---------- Custom objects ----------
// Object types the user designs with the + next to Objects: a name, typed properties, a title typed by hand or built
// from the properties, and whether adding one asks for its details in a form. A type is an 'objdef' object (defs);
// each entry is a 'custom' object (customs) with { def, v: { property id: value } }. Rules shared with the server
// are in public/objdefs.js (CortexObjDefs). Paths: @objdef/new and @objdef/<id> (designing a type), @c/<id> (a type's
// list page), @x/<id> (one entry).
const OD = typeof CortexObjDefs !== 'undefined' ? CortexObjDefs : null;
const cxDef = id => { const d = defs.get(id); return d && OD ? { ...d, ...OD.cleanDef(d), id: d.id, name: d.name } : null; };
const cxDefs = () => [...defs.values()].sort((a, b) => a.created - b.created).map(d => cxDef(d.id)).filter(Boolean);
const cxKeys = () => cxDefs().filter(d => !d.archived).map(d => 'c:' + d.id);
const cxOf = o => (o ? cxDef(o.def) : null);
const cxIcon = (d, cls = '') => tIcon({ icon: d?.icon || '', name: d?.name || '?', color: d?.color || 'leaf' }, cls);
const cxSingular = d => d.singular || d.name;
const cxLower = d => cxSingular(d).toLowerCase();
// The name of what a relation points at, and the page it opens.
function cxRefName(target, ref) {
  if (target === 'file' || target === 'page') return nameOf(String(ref));
  if (target.startsWith('x:')) return customs.get(ref)?.name || '';
  return objMap(target)?.get(ref)?.name || '';
}
function cxRefPath(target, ref) {
  if (target === 'page') return ref;
  if (target === 'file') return null;
  if (target.startsWith('x:')) return customPath(ref);
  return { person: personPath, place: placePath, link: linkPath, recipe: recipePath, movie: moviePath, book: bookPath, list: listPath, tracker: trackerPath, area: areaPath }[target]?.(ref) || null;
}
const cxTargetLabel = t => (t.startsWith('x:') ? defs.get(t.slice(2))?.name || 'Deleted object' : OD.TARGETS[t] || t);
// Everything a relation to target could point at: [{ ref, label }].
function cxCandidates(target) {
  if (target === 'file') return files.filter(f => !isLinkAsset(f)).map(f => ({ ref: f, label: baseName(f) }));
  if (target === 'page') return pagePaths().map(p => ({ ref: p, label: nameOf(p) }));
  if (target.startsWith('x:')) { const id = target.slice(2); return [...customs.values()].filter(o => o.def === id).map(o => ({ ref: o.id, label: o.name })); }
  return [...(objMap(target)?.values() || [])].map(o => ({ ref: o.id, label: o.name }));
}
const cxText = (p, v) => { try { return OD.text(p, v, cxRefName); } catch { return typeof v === 'string' ? v : ''; } };
const cxTitle = (d, v) => OD.buildTitle(d, OD.cleanValues(d, v), cxRefName);

// The sidebar button of a custom object, beside the built-in ones (drag to reorder works the same).
function cxSideBtn(k) {
  const d = cxDef(k.slice(2)); if (!d) return '';
  const on = cxListId(cur) === d.id || customs.get(customId(cur))?.def === d.id || defEditId(cur) === d.id;
  const n = [...customs.values()].filter(o => o.def === d.id).length;
  return `<button class="file obj cxobj${on ? ' on' : ''}" data-p="${esc(cxListPath(d.id))}" data-k="${esc(k)}" draggable="true" title="Drag to reorder">${cxIcon(d, 'xs')}<span>${esc(d.name)}</span><small>${n || ''}</small></button>`;
}
// Each custom object gets /name in the / menu, "New name" in [[ suggestions, and [[its entries]].
function cxSyncQuick() {
  for (let i = QUICK_TYPES.length - 1; i >= 0; i--) if (QUICK_TYPES[i].cx) QUICK_TYPES.splice(i, 1);
  for (const d of cxDefs()) {
    if (d.archived) continue;
    QUICK_TYPES.push({ type: 'x-' + d.id, cx: d.id, label: cxLower(d), plural: d.name, icon: 'i-page', keys: [d.key, d.name, cxSingular(d)].join(' ').toLowerCase(),
      map: () => new Map([...customs].filter(([, o]) => o.def === d.id)), match: p => customs.get(customId(p))?.def === d.id, create: n => cxQuickCreate(d.id, n) });
  }
}
// From a note (/case or [[ → New case): ask for the details when the type wants that, else save it by name.
async function cxQuickCreate(defId, typed) {
  const d = cxDef(defId); if (!d) return;
  const from = P && !isObj(P.active) && notes.has(P.active) ? P.active : null;
  const relink = saved => {
    if (!from || !saved || saved.name === typed) return;
    const n = notes.get(from), a = `[[${typed}]]`; if (!n || !n.body.includes(a)) return;
    n.body = n.body.replace(a, `[[${saved.name}]]`); touch(from); invalidate(); repaintNote(from, null);
  };
  if (d.entry === 'name') {
    const pre = cxPrefill(d, typed);
    const saved = await cxSave(d, null, { name: typed, v: pre });
    if (saved) { relink(saved); toast(`Added ${saved.name} to ${d.name}.`, 'Add details', () => open(customPath(saved.id))); }
    return;
  }
  // Opened a moment later, so the [[link]] is in the note before the form takes the focus.
  setTimeout(() => cxForm(d, null, { typed, fromNote: !!from, onSaved: (saved, go) => { relink(saved); if (go) open(customPath(saved.id)); else toast(`Added ${saved.name} to ${d.name}.`, 'Open it', () => open(customPath(saved.id))); } }));
}
// What you typed after /case goes into the first text box the form asks for (or the title, when it is typed by hand).
function cxPrefill(d, typed) {
  if (!typed || d.title.mode !== 'pattern') return {};
  const p = d.props.find(x => x.type === 'text' && x.ask) || d.props.find(x => x.type === 'text');
  return p ? { [p.id]: typed } : {};
}
async function cxSave(d, old, { name, v, manual, extra = {} }) {
  const o = { ...(old || {}), ...extra, type: 'custom', def: d.id, id: old?.id, base: old?.mtime, v, manual: manual === true };
  let nm = (name || '').trim();
  if (d.title.mode === 'pattern' && !(d.title.override && manual)) nm = cxTitle(d, v) || nm;
  o.name = nm || old?.name || 'New ' + cxLower(d);
  if (/[\[\]|#^]/.test(o.name)) { toast('A title cannot contain [ ] | # or ^.'); return null; }
  const I = getIdx();
  let saved;
  try { saved = await api.saveObject(o); }
  catch (e) {
    if (e.message === 'conflict' && e.remote) { customs.set(e.remote.id, e.remote); refreshOpen(); toast(`${o.name} was changed somewhere else, so that version is shown. Make your change again.`); return null; }
    toast('Could not save: ' + e.message); return null;
  }
  customs.set(saved.id, saved);
  let count = 0;
  if (old && old.name !== saved.name) count = rewriteLinksTo(I, customPath(saved.id), saved.name);
  invalidate();
  for (const R of panes) { renderTabs(R); if (isObj(R.active) && !R.edit) paintPane(R); else R.rich?.refreshLinks(); }
  renderSide();
  if (count) toast(`Saved, and updated links in ${plural(count, 'note')}.`);
  return saved;
}

// ----- the entry form (adding and editing) -----
function cxField(d, p, v, st) {
  const id = `cxf-${p.id}`, req = p.required ? '<b class="cxreq" title="Required">*</b>' : '';
  const lab = `<label class="cxk" for="${id}">${esc(p.name)}${req}</label>`;
  const x = v[p.id];
  let inner;
  switch (p.type) {
    case 'longtext': inner = `<div class="cxlive cxflive" id="${id}" data-fp="${p.id}"></div>`; break;
    case 'number': inner = `<span class="cxnum"><input id="${id}" data-p="${p.id}" type="number" step="any" value="${x ?? ''}">${p.unit ? `<small>${esc(p.unit)}</small>` : ''}</span>`; break;
    case 'checkbox': inner = `<label class="cxcheck"><input id="${id}" data-p="${p.id}" type="checkbox"${x ? ' checked' : ''}> Yes</label>`; break;
    case 'date': inner = `<input id="${id}" data-p="${p.id}" type="date" value="${esc(x || '')}">`; break;
    case 'select': inner = `<div class="cxchoices" role="radiogroup">${p.choices.map(c => `<button type="button" class="cxch${x === c ? ' on' : ''}" data-p="${p.id}" data-c="${esc(c)}" aria-pressed="${x === c}">${esc(c)}</button>`).join('') || '<small class="muted">No choices yet: add them when you edit the object.</small>'}</div>`; break;
    case 'multi': inner = `<div class="cxchoices">${p.choices.map(c => { const on = (x || []).includes(c); return `<button type="button" class="cxch${on ? ' on' : ''}" data-p="${p.id}" data-c="${esc(c)}" data-multi="1" aria-pressed="${on}">${esc(c)}</button>`; }).join('') || '<small class="muted">No choices yet.</small>'}</div>`; break;
    case 'rating': inner = `<div class="cxstars">${Array.from({ length: p.max }, (_, i) => `<button type="button" class="cxstar${(x || 0) > i ? ' on' : ''}" data-p="${p.id}" data-n="${i + 1}" aria-label="${i + 1} of ${p.max}">★</button>`).join('')}</div>`; break;
    case 'image': inner = `<div class="cximg">${x ? `<img src="${esc(api.fileUrl(x))}" alt=""><button type="button" class="cximgrm" data-p="${p.id}">Remove</button>` : ''}<button type="button" class="cximgadd" data-p="${p.id}">${x ? 'Change picture' : 'Add a picture'}</button></div>`; break;
    case 'files': inner = `<div class="cxfiles">${(x || []).map((f, i) => `<span class="chip">${esc(baseName(f))}<button type="button" class="cxdel" data-p="${p.id}" data-i="${i}" aria-label="Remove">×</button></span>`).join('')}<button type="button" class="cxfileadd" data-p="${p.id}">+ Attach</button></div>`; break;
    case 'relation': {
      const l = x || [];
      inner = `<div class="cxrel${st.focus === p.id ? ' foc' : ''}" data-p="${p.id}">${l.map((r, i) => `<span class="chip cxrc">${esc(cxRefName(p.target, r) || '(gone)')}<button type="button" class="cxdel" data-p="${p.id}" data-i="${i}" aria-label="Remove">×</button></span>`).join('')}`
        + (p.many || !l.length ? `<input id="${id}" class="cxrq" data-p="${p.id}" placeholder="${p.target === 'file' ? 'Find a file' : 'Find or add'} in ${esc(cxTargetLabel(p.target))}" autocomplete="off">` : '')
        + `${p.target === 'file' && (p.many || !l.length) ? `<button type="button" class="cxfileadd" data-p="${p.id}" data-rel="1">Upload</button>` : ''}<div class="cxsug" hidden></div></div>`;
      break;
    }
    default: inner = `<input id="${id}" data-p="${p.id}" type="${p.type === 'email' ? 'email' : p.type === 'url' ? 'url' : p.type === 'phone' ? 'tel' : 'text'}" value="${esc(x ?? '')}" autocomplete="off">`;
  }
  return `<div class="cxrow${st.bad?.has(p.id) ? ' bad' : ''}" data-row="${p.id}">${lab}<div class="cxv">${inner}</div></div>`;
}
// ---------- modals: a stray click outside, or one Esc, never throws away typed work (v18.7) ----------
// guardModal(m, close, dirty, wire) wires the backdrop of modal m and returns { reset, esc, dirty }.
// While nothing has changed, a click outside and Esc close it as before. Once something has changed,
// a click outside keeps it open (the box gives a small shake and a note says how to discard), and
// Esc asks first: a second Esc within 3 seconds closes it. Cancel/Close buttons still close at once.
// dirty: optional function telling whether there are changes; without it, the modal's fields are
// compared with how they were when the modal opened (or when reset() was last called).
// wire = false: the caller attaches its own backdrop handler and calls g.outside() (for modals whose
// handlers are replaced on every open).
function modalSnap(m) {
  return [...m.querySelectorAll('input, textarea, select, [contenteditable="true"], [contenteditable=""]')]
    .filter(el => !['search', 'hidden', 'file', 'submit', 'button'].includes(el.type) && !el.closest('[data-noguard]'))
    .map(el => el.isContentEditable ? el.innerHTML : el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? '1' : '0') : el.value).join('\u0001');
}
function guardModal(m, close, dirty = null, wire = true) {
  let base = '', armed = 0;
  const isDirty = () => { try { return dirty ? !!dirty() : modalSnap(m) !== base; } catch { return true; } };
  const nudge = msg => {
    const b = m.querySelector('.box') || m;
    b.classList.remove('mshake'); void b.offsetWidth; b.classList.add('mshake');
    toast(msg);
  };
  const g = {
    dirty: isDirty,
    reset() { base = dirty ? '' : modalSnap(m); armed = 0; },
    outside(e) { e?.preventDefault?.(); if (!m.contains(document.activeElement)) m.querySelector('input:not([type=hidden]), textarea, select, button')?.focus(); if (isDirty()) nudge('You have unsaved changes, so this stays open. Use Cancel, or press Esc twice, to discard them.'); else close(); },
    esc(e) {
      e?.preventDefault?.();
      if (!isDirty() || Date.now() - armed < 3000) { armed = 0; $('#toast').hidden = true; return close(); }
      armed = Date.now(); nudge('Press Esc again to discard your changes.');
    },
  };
  if (wire) {
    m.addEventListener('mousedown', e => { if (e.target === m) g.outside(e); });
    m.addEventListener('animationend', e => e.target.classList.remove('mshake'));
  }
  g.reset();
  return g;
}
let cxSt = null;
let cxGuard = null;
function cxForm(d, old, { typed = '', fromNote = false, onSaved, focus } = {}) {
  let m = $('#cxm');
  if (!m) { m = document.createElement('div'); m.id = 'cxm'; m.className = 'modal'; m.hidden = true; document.body.append(m); cxWireForm(m); cxGuard = guardModal(m, cxClose, () => cxSt && cxDirty(cxSt)); }
  const v = old ? structuredClone(old.v || {}) : { ...cxPrefill(d, typed) };
  cxSt = { d, old, v, name: old ? old.name : d.title.mode === 'pattern' ? '' : typed, manual: !!old?.manual, fromNote, onSaved, bad: new Set(), busy: false };
  cxSt.init = cxSnap(cxSt); cxGuard.reset();
  cxPaintForm();
  m.hidden = false;
  const f = focus ? m.querySelector(`[data-row="${focus}"] input, [data-row="${focus}"] .ProseMirror, [data-row="${focus}"] button`) : m.querySelector('.cxname:not([readonly]), .cxv input:not([type=checkbox]), .cxv .ProseMirror, .cxv button');
  f?.focus();
}
function cxFormProps() {
  const { d, old } = cxSt;
  return d.props.filter(p => old || p.ask || p.required);
}
function cxPaintForm() {
  const m = $('#cxm'), { d, old, v } = cxSt, pat = d.title.mode === 'pattern';
  const gen = pat ? cxTitle(d, v) : '';
  const hand = !pat || (d.title.override && cxSt.manual);
  const title = pat && !hand
    ? `<div class="cxtitle"><small>Title (built from properties)</small><b class="cxgen">${esc(gen || 'Fill in the fields below')}</b>${d.title.override ? '<button type="button" class="cxhand">Type it by hand</button>' : ''}</div>`
    : `<div class="cxtitle"><label for="cxname"><small>${pat ? 'Title (typed by hand)' : 'Name'}</small></label><input id="cxname" class="cxname" value="${esc(cxSt.name || '')}" placeholder="${esc(cxSingular(d))} name" maxlength="200" autocomplete="off">${pat ? '<button type="button" class="cxauto">Build it from properties</button>' : ''}</div>`;
  const props = cxFormProps();
  m.innerHTML = `<div class="box cxbox" role="dialog" aria-modal="true" aria-label="${old ? 'Edit' : 'New'} ${esc(cxLower(d))}">
    <div class="cxhead">${cxIcon(d, 'sm')}<h2>${old ? 'Edit ' + esc(old.name) : 'New ' + esc(cxLower(d))}</h2><span class="hint">Esc to cancel</span></div>
    ${title}
    <div class="cxfields">${props.map(p => cxField(d, p, v, cxSt)).join('') || '<p class="hint">This object has no properties to fill in yet.</p>'}</div>
    <p class="err" hidden></p>
    <div class="row">${old ? '<button type="button" class="cxdelete">Delete</button><span class="sp"></span>' : `<span class="hint cxkeys">Enter saves${props.some(p => p.type === 'longtext') ? ' (Ctrl+Enter in text)' : ''}</span>`}
      <button type="button" class="cxcancel">Cancel</button>
      ${!old && cxSt.fromNote ? '<button type="button" class="cxgo">Create &amp; open</button>' : ''}
      <button type="button" class="primary cxok">${old ? 'Save' : cxSt.fromNote ? 'Create' : 'Create'}</button></div>
  </div>`;
  cxFormLive(m);
}
// Long text in the form is the same live editor as a note (the form is redrawn often: each redraw makes them anew from cxSt.v).
function cxFormLive(m) {
  const st = cxSt; cxFormLiveDrop();
  st.eds = [...m.querySelectorAll('.cxflive[data-fp]')].map(slot => {
    const pid = slot.dataset.fp;
    const box = liveBox({ Q: P, markdown: st.v[pid] || '', placeholder: 'Write here. Type / for blocks, [[ to link.', onChange(md) { if (cxSt !== st) return; if (md.trim()) st.v[pid] = md.replace(/\n+$/, ''); else delete st.v[pid]; slot.closest('.cxrow')?.classList.remove('bad'); cxPreview(); } });
    slot.append(box.el); return box;
  });
}
function cxFormLiveDrop() { for (const b of cxSt?.eds || []) b.inst.destroy(); if (cxSt) cxSt.eds = []; }
const cxPreview = () => { const g = $('#cxm .cxgen'); if (g) g.textContent = cxTitle(cxSt.d, cxSt.v) || 'Fill in the fields below'; };
function cxSnap(st) { return JSON.stringify([st.name || '', st.manual, st.v, st.b || null]); }
function cxDirty(st) { return cxSnap(st) !== st.init; }
function cxClose() { const m = $('#cxm'); if (m) m.hidden = true; cxFormLiveDrop(); cxSt = null; }
async function cxSubmit(go) {
  const st = cxSt; if (!st || st.busy) return;
  const { d, old, v } = st;
  st.bad = new Set(cxFormProps().filter(p => p.required && OD.cleanValue(p, v[p.id]) === undefined).map(p => p.id));
  const err = $('#cxm .err');
  if (st.bad.size) { const n = [...st.bad].map(id => d.props.find(p => p.id === id).name); cxPaintForm(); const e2 = $('#cxm .err'); e2.textContent = `Fill in ${n.join(', ')}.`; e2.hidden = false; $(`#cxm [data-row="${[...st.bad][0]}"] input, #cxm [data-row="${[...st.bad][0]}"] textarea, #cxm [data-row="${[...st.bad][0]}"] button`)?.focus(); return; }
  const hand = d.title.mode !== 'pattern' || (d.title.override && st.manual);
  if (hand && !st.name.trim() && !old) { err.textContent = 'Give it a name.'; err.hidden = false; $('#cxname')?.focus(); return; }
  if (d.title.mode === 'pattern' && !hand && !cxTitle(d, v) && !old) { err.textContent = 'Fill in at least one of the fields the title is built from.'; err.hidden = false; return; }
  st.busy = true;
  const saved = await cxSave(d, old, { name: st.name, v, manual: st.manual });
  st.busy = false;
  if (!saved) return;
  cxClose();
  if (st.onSaved) st.onSaved(saved, go);
  else if (!old) open(customPath(saved.id));
}
async function cxUpload(accept) {
  if (!api.upload) { toast('Files can be added when CortexUI runs on your server.'); return []; }
  const i = document.createElement('input'); i.type = 'file'; i.multiple = !accept; if (accept) i.accept = accept;
  const list = await new Promise(r => { i.onchange = () => r([...i.files]); i.click(); });
  const out = [];
  for (const f of list) { try { const p = await api.upload(f, f.name || 'file'); if (!files.includes(p)) files.push(p); out.push(p); } catch (e) { toast(`Could not add ${f.name}: ${e.message}`); } }
  if (out.length) repaintFiles();
  return out;
}
// Suggestions under a relation box: matching items, then "Add <name> to People" for types that can be made by name.
function cxSuggest(box, q) {
  const st = cxSt, p = st.d.props.find(x => x.id === box.dataset.p), sug = box.querySelector('.cxsug');
  const have = new Set(st.v[p.id] || []), name = q.trim();
  const l = cxCandidates(p.target).filter(c => !have.has(c.ref)).map(c => ({ ...c, s: score(name, c.label) })).filter(c => c.s > 0).sort((a, b) => b.s - a.s || cmp(a.label, b.label)).slice(0, 8);
  const exact = l.some(c => c.label.toLowerCase() === name.toLowerCase());
  const canMake = name && !exact && okName(name) && (p.target.startsWith('x:') || quickType(p.target));
  const items = l.map(c => `<button type="button" class="cxs" data-ref="${esc(c.ref)}">${esc(c.label)}</button>`).join('') + (canMake ? `<button type="button" class="cxs make" data-make="${esc(name)}">+ Add “${esc(name)}” to ${esc(cxTargetLabel(p.target))}</button>` : '');
  sug.innerHTML = items || `<p class="hint">${name ? 'Nothing matches.' : 'Nothing here yet.'}</p>`;
  sug.hidden = false; box._sel = 0; sug.querySelector('.cxs')?.classList.add('on');
}
async function cxPick(box, btn) {
  const st = cxSt, p = st.d.props.find(x => x.id === box.dataset.p);
  let ref = btn.dataset.ref;
  if (btn.dataset.make) {
    const name = btn.dataset.make;
    if (p.target.startsWith('x:')) { const td = cxDef(p.target.slice(2)); const s = td && await cxSave(td, null, { name, v: cxPrefill(td, name) }); ref = s?.id; }
    else if (p.target === 'page') { quickPage(name); ref = [...notes.keys()].find(k => nameOf(k).toLowerCase() === name.toLowerCase()); }
    else { await quickCreate(p.target, name); ref = [...(objMap(p.target)?.values() || [])].find(o => o.name.toLowerCase() === name.toLowerCase())?.id; }
    if (!ref) return;
  }
  st.v[p.id] = p.many ? [...(st.v[p.id] || []), ref] : [ref];
  st.focus = p.many ? p.id : null;
  cxPaintForm(); cxPreview();
  (p.many ? $(`#cxm .cxrel[data-p="${p.id}"] .cxrq`) : $(`#cxm [data-row="${p.id}"]`)?.nextElementSibling?.querySelector('input, textarea, button'))?.focus();
}
function cxWireForm(m) {
  m.addEventListener('input', e => {
    const t = e.target, st = cxSt; if (!st) return;
    if (t.id === 'cxname') { st.name = t.value; return; }
    if (t.classList.contains('cxrq')) return cxSuggest(t.closest('.cxrel'), t.value);
    const p = t.dataset.p && st.d.props.find(x => x.id === t.dataset.p); if (!p) return;
    st.v[p.id] = p.type === 'checkbox' ? t.checked : p.type === 'number' ? (t.value === '' ? undefined : Number(t.value)) : t.value;
    t.closest('.cxrow')?.classList.remove('bad');
    cxPreview();
  });
  m.addEventListener('change', e => { const t = e.target; if (t.type === 'checkbox' && t.dataset.p && cxSt) { cxSt.v[t.dataset.p] = t.checked; cxPreview(); } });
  m.addEventListener('focusin', e => { if (e.target.classList?.contains('cxrq')) cxSuggest(e.target.closest('.cxrel'), e.target.value); });
  m.addEventListener('focusout', e => { const r = e.target.closest?.('.cxrel'); if (r) setTimeout(() => { if (!r.contains(document.activeElement)) { const s = r.querySelector('.cxsug'); if (s) s.hidden = true; } }, 150); });
  m.addEventListener('click', async e => {
    const b = e.target.closest('button'), st = cxSt; if (!b || !st) return;
    const p = b.dataset.p && st.d.props.find(x => x.id === b.dataset.p);
    if (b.classList.contains('cxcancel')) return cxClose();
    if (b.classList.contains('cxok')) return cxSubmit(false);
    if (b.classList.contains('cxgo')) return cxSubmit(true);
    if (b.classList.contains('cxhand')) { st.manual = true; st.name = st.name || cxTitle(st.d, st.v); cxPaintForm(); return $('#cxname')?.focus(); }
    if (b.classList.contains('cxauto')) { st.manual = false; return cxPaintForm(); }
    if (b.classList.contains('cxdelete')) { const o = st.old; cxClose(); return cxDelete(o); }
    if (b.classList.contains('cxs')) return cxPick(b.closest('.cxrel'), b);
    if (!p) return;
    if (b.classList.contains('cxch')) {
      if (b.dataset.multi) { const l = new Set(st.v[p.id] || []); l.has(b.dataset.c) ? l.delete(b.dataset.c) : l.add(b.dataset.c); st.v[p.id] = [...l]; }
      else st.v[p.id] = st.v[p.id] === b.dataset.c ? undefined : b.dataset.c;
    } else if (b.classList.contains('cxstar')) st.v[p.id] = st.v[p.id] === +b.dataset.n ? undefined : +b.dataset.n;
    else if (b.classList.contains('cxdel')) { const l = [...(st.v[p.id] || [])]; l.splice(+b.dataset.i, 1); st.v[p.id] = l; }
    else if (b.classList.contains('cximgrm')) st.v[p.id] = undefined;
    else if (b.classList.contains('cximgadd')) { const l = await cxUpload('image/*'); if (!l.length || cxSt !== st) return; st.v[p.id] = l[0]; }
    else if (b.classList.contains('cxfileadd')) { const l = await cxUpload(); if (!l.length || cxSt !== st) return; st.v[p.id] = p.type === 'relation' && !p.many ? [l[0]] : [...new Set([...(st.v[p.id] || []), ...l])]; }
    else return;
    st.bad.delete(p.id); cxPaintForm(); cxPreview();
    $(`#cxm [data-row="${p.id}"] button, #cxm [data-row="${p.id}"] input`)?.focus();
  });
  m.addEventListener('keydown', e => {
    if (!cxSt) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.closest?.('.rich-doc')) { e.preventDefault(); return cxSubmit(!cxSt.old && cxSt.fromNote); }
    if (e.defaultPrevented) return; // a live editor's own menu took the key
    if (e.key === 'Escape') { const s = e.target.closest?.('.cxrel')?.querySelector('.cxsug:not([hidden])'); if (s) { s.hidden = true; e.stopPropagation(); return; } return cxGuard.esc(e); }
    const rel = e.target.classList?.contains('cxrq') && e.target.closest('.cxrel');
    if (rel) {
      const opts = [...rel.querySelectorAll('.cxs')], s = rel.querySelector('.cxsug');
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && opts.length && !s.hidden) { e.preventDefault(); rel._sel = ((rel._sel || 0) + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length; opts.forEach((o, i) => o.classList.toggle('on', i === rel._sel)); return; }
      if (e.key === 'Enter' && e.target.value.trim() && opts.length && !s.hidden) { e.preventDefault(); return cxPick(rel, opts[rel._sel || 0]); }
      if (e.key === 'Backspace' && !e.target.value && (cxSt.v[rel.dataset.p] || []).length) { const l = [...cxSt.v[rel.dataset.p]]; l.pop(); cxSt.v[rel.dataset.p] = l; cxSt.focus = rel.dataset.p; cxPaintForm(); cxPreview(); $(`#cxm .cxrel[data-p="${rel.dataset.p}"] .cxrq`)?.focus(); return; }
    }
    if (e.key === 'Enter' && (e.target.tagName === 'INPUT' || ((e.ctrlKey || e.metaKey) && (e.target.tagName === 'TEXTAREA' || e.target.closest?.('.rich-doc'))))) { e.preventDefault(); cxSubmit(e.ctrlKey || e.metaKey ? !cxSt.old && cxSt.fromNote : false); }
  });
}
async function cxDelete(o) {
  if (!o) return;
  if (!confirm(`Delete ${o.name}? Notes that mention it keep the text, but the link will point nowhere.`)) return;
  try { await api.removeObject(o.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  customs.delete(o.id); invalidate();
  for (const R of [...panes]) closeTab(R, customPath(o.id));
  if (!P.active) open(cxListPath(o.def));
  for (const R of panes) if (isObj(R.active) && !R.edit) paintPane(R);
  renderSide(); toast(`Deleted ${o.name}.`);
}

// ----- pages -----
function cxRender(Q) {
  if (defEditId(Q.active)) { renderDefEditor(Q); return true; }
  if (cxListId(Q.active)) { renderCxList(Q); return true; }
  if (customId(Q.active)) { renderCustom(Q); return true; }
  return false;
}
// A value as it shows on an entry's page.
function cxShow(p, x) {
  if (x == null || x === '' || (Array.isArray(x) && !x.length)) return '';
  try {
    switch (p.type) {
      case 'url': { const u = webUrl(x); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(webLabel(x))}</a>` : esc(x); }
      case 'email': return `<a href="mailto:${esc(x)}">${esc(x)}</a>`;
      case 'phone': return `<a href="tel:${esc(String(x).replace(/[^\d+*#]/g, ''))}">${esc(x)}</a>`;
      case 'select': return `<span class="chip">${esc(x)}</span>`;
      case 'multi': return x.map(c => `<span class="chip">${esc(c)}</span>`).join(' ');
      case 'rating': return `<span class="cxrate">${'★'.repeat(x)}<i>${'★'.repeat(Math.max(0, p.max - x))}</i></span>`;
      case 'checkbox': return x ? 'Yes' : '';
      case 'relation': return x.map(r => { const path = cxRefPath(p.target, r), n = cxRefName(p.target, r) || '(gone)'; return p.target === 'file' ? `<a class="chip" href="${esc(api.fileUrl(r))}" target="_blank" rel="noopener">${esc(n)}</a>` : path && exists(path) ? `<button class="chip cxrc" data-p="${esc(path)}">${esc(n)}</button>` : `<span class="chip">${esc(n)}</span>`; }).join(' ');
      case 'files': return x.map(f => `<a class="chip" href="${esc(api.fileUrl(f))}" target="_blank" rel="noopener">${esc(baseName(f))}</a>`).join(' ');
      default: return esc(cxText(p, x));
    }
  } catch { return esc(String(x)); }
}
// The blocks an entry's page is made of (Edit object → Page layout), in a main column and an optional side column.
const cxPage = d => d.page || OD.defaultPage(d);
// ----- tasks written in entries (- [ ] lines in Text blocks, Callouts and Rich text properties) -----
function cxTextSources(o, d) {
  const out = [], v = o.v || {};
  for (const p of d.props) if (p.type === 'longtext' && typeof v[p.id] === 'string') out.push({ key: 'p:' + p.id, text: v[p.id], label: p.name });
  const pg = cxPage(d);
  for (const b of [...pg.main, ...pg.side]) if (b.kind === 'note' || b.kind === 'callout') { const x = cxBval(o, b); if (typeof x === 'string') out.push({ key: b.id, text: x, label: b.title || '' }); }
  return out;
}
const cxTaskCache = new Map(); // entry id -> { stamp, list }
// Tasks of every entry whose object lets them through to the Tasks page. Each carries cx: { id, key } to find its text again.
function cxTasks() {
  const out = [];
  for (const o of customs.values()) {
    const d = cxOf(o); if (!d || d.tasks === false) continue;
    const stamp = o.mtime + ':' + d.mtime;
    let c = cxTaskCache.get(o.id);
    if (!c || c.stamp !== stamp) {
      const list = [];
      for (const src of cxTextSources(o, d)) {
        if (!src.text.includes('[')) continue;
        for (const t of parseTasks(customPath(o.id), src.text)) { t.cx = { id: o.id, key: src.key }; t.id = t.path + '\u0001' + src.key + '\u0001' + t.ord; if (!t.section) t.section = src.label; list.push(t); }
      }
      c = { stamp, list }; cxTaskCache.set(o.id, c);
    }
    out.push(...c.list);
  }
  for (const id of cxTaskCache.keys()) if (!customs.has(id)) cxTaskCache.delete(id);
  return out;
}
const cxTaskStamp = () => { let m = 0; for (const o of customs.values()) m = Math.max(m, o.mtime || 0); for (const d of defs.values()) m = Math.max(m, d.mtime || 0); return customs.size + ':' + defs.size + ':' + m; };
// The text a task lives in, and how to put it back.
function cxSrcText(o, d, key, v, bd) {
  if (key.startsWith('p:')) return String(v[key.slice(2)] || '');
  return Object.hasOwn(bd, key) ? String(bd[key]) : String(cxBval(o, cxEdBlock(d, key) || {}) || '');
}
// Change tasks in entries (from the Tasks page or a box ticked on the entry): fn(line, task) -> line.
async function cxEditTasks(list, fn) {
  const byEntry = new Map();
  for (const t of list) { if (!byEntry.has(t.cx.id)) byEntry.set(t.cx.id, []); byEntry.get(t.cx.id).push(t); }
  let missed = 0;
  for (const [id, ts] of byEntry) {
    const o0 = customs.get(id); if (!o0) { missed += ts.length; continue; }
    let miss = 0; // counted again if the save has to be retried
    await cxPatch(id, (v, d, bd) => {
      const o = customs.get(id), texts = new Map(); miss = 0;
      for (const t of ts) {
        if (!texts.has(t.cx.key)) texts.set(t.cx.key, cxSrcText(o, d, t.cx.key, v, bd).split('\n'));
        const lines = texts.get(t.cx.key);
        const ln = lines[t.line] === t.raw ? t.line : lines.indexOf(t.raw);
        if (ln < 0) { miss++; continue; }
        lines[ln] = fn(lines[ln], t);
      }
      for (const [key, lines] of texts) { const txt = lines.join('\n'); if (key.startsWith('p:')) v[key.slice(2)] = txt; else bd[key] = txt; }
    });
    missed += miss;
  }
  repaintTasks(); renderSide(); renderStat();
  if (missed) toast(`${missed === 1 ? 'A task' : missed + ' tasks'} changed in the meantime, so ${missed === 1 ? 'it was' : 'they were'} left alone.`);
}
// ----- template blocks (heading, text, table, callout) and text you edit in place -----
// An entry keeps its own copy of a template block once it is changed (o.b[blockId]); until then it shows the template.
const cxBval = (o, b) => (o.b && Object.hasOwn(o.b, b.id) ? o.b[b.id] : b.kind === 'table' ? { cols: b.cols || [], rows: b.rows || [] } : b.kind === 'heading' ? b.text || '' : b.md || '');
let cxDraft = null; // the text being edited in place: { id: entry id, key, val }
const cxDraftOf = (o, key) => cxDraft && cxDraft.id === o.id && cxDraft.key === key;
// Rendered markdown with a Copy button on each code block (for HTML that is not passed through decorate()).
const CODE_TOOLS = '<div class="codetools"><button type="button" class="codecopy" title="Copy the code" aria-label="Copy the code">Copy</button></div>';
const withCodeCopy = h => h.replace(/<pre>/g, '<div class="codewrap">' + CODE_TOOLS + '<pre>').replace(/<\/pre>/g, '</pre></div>');
function cxEdHtml(o, key, val, kind, empty = 'Nothing written yet. Click to write.') {
  // Text and callout blocks (and long text properties) are the same live editor as a daily note: markdown turns into
  // formatting as you type, links are clickable, / and [[ work. cxLiveMount() puts the editor in this slot.
  if (kind === 'md') return `<div class="cxlive" data-ed="${esc(key)}" data-ph="${esc(empty === 'Click to write' ? 'Write here' : 'Start writing. Type / for blocks, [[ to link.')}"></div>`;
  if (cxDraftOf(o, key)) return kind === 'line'
    ? `<input class="cxedbox cxedline" data-ed="${esc(key)}" value="${esc(cxDraft.val)}" maxlength="200" aria-label="Heading">`
    : `<textarea class="cxedbox" data-ed="${esc(key)}" aria-label="Text" spellcheck="true">${esc(cxDraft.val)}</textarea><p class="hint cxedhint">Markdown and [[links]] work. Ctrl+Enter or click away to save, Esc to cancel.</p>`;
  return `<div class="md cxed" data-ed="${esc(key)}" title="Click to edit">${String(val || '').trim() ? withCodeCopy(renderMd(val)) : `<p class="cxnone">${esc(empty)}</p>`}</div>`;
}
function cxEdBlock(d, key) { for (const b of [...cxPage(d).main, ...cxPage(d).side]) if (b.id === key) return b; return null; }
function cxEdOpen(Q, key) {
  const o = customs.get(customId(Q.active)), d = cxOf(o); if (!o || !d) return;
  const b = key.startsWith('p:') ? null : cxEdBlock(d, key);
  cxDraft = { id: o.id, key, val: key.startsWith('p:') ? String(o.v?.[key.slice(2)] || '') : b ? String(cxBval(o, b) || '') : '' };
  paintPane(Q);
  const el = Q.obj.querySelector('.cxedbox'); if (!el) return;
  el.focus(); el.setSelectionRange(el.value.length, el.value.length); cxGrow(el);
}
const cxGrow = el => { if (el.tagName === 'TEXTAREA') { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 4, 900) + 'px'; } };
async function cxEdClose(Q, save) {
  if (!cxDraft) return;
  const { id, key } = cxDraft, el = Q.obj.querySelector('.cxedbox'), val = el ? el.value : cxDraft.val;
  cxDraft = null;
  const o = customs.get(id), d = cxOf(o);
  const old = !o || !d ? val : key.startsWith('p:') ? String(o.v?.[key.slice(2)] || '') : String(cxBval(o, cxEdBlock(d, key) || {}) || '');
  if (!save || val === old) return paintPane(Q);
  await cxPatch(id, (v, d2, bd) => { if (key.startsWith('p:')) { if (val.trim()) v[key.slice(2)] = val; else delete v[key.slice(2)]; } else bd[key] = val; });
}
// ----- live editors in an entry's text blocks (v18.10) -----
// One editor per text block, kept across redraws (the page is redrawn after every save): a redraw moves the
// editor into its new slot instead of making a new one, so the cursor, undo history and focus stay.
// Typing is saved 0.8 s after you stop, and at once when you leave the block or the page.
const cxSame = (a, b) => String(a || '').trim() === String(b || '').trim();
function cxKeyVal(o, d, key) {
  if (key.startsWith('p:')) return String(o.v?.[key.slice(2)] || '');
  const b = cxEdBlock(d, key); return b ? String(cxBval(o, b) || '') : '';
}
async function uploadAll(list) {
  if (!api.upload) { toast('Files can be added when CortexUI runs on your server.'); return []; }
  const paths = [];
  if (list.some(f => f.size > 2 * 1048576)) toast(`Uploading ${list.length === 1 ? list[0].name : list.length + ' files'}…`);
  for (const f of list) {
    const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
    const name = f.name && f.name !== 'image.png' ? f.name : `Pasted image ${localDate()} ${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.${ext}`;
    try { const p = await api.upload(f, name); if (!files.includes(p)) files.push(p); paths.push(p); }
    catch (e) { toast(`Could not add ${name}: ${e.message}`); }
  }
  return paths;
}
// Text copied from a web page or another app brings its pictures along as links to that site. CortexUI keeps its
// own copy of each (the server downloads public ones; data: pictures are decoded here) and swaps it for an
// attached picture, so it gets the picture toolbar and stays when the site goes away.
// A picture behind another site's sign-in cannot be downloaded: it keeps showing from that site, and a note says so.
const dataFile = u => { const m = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(u); if (!m) return null; const b = atob(m[2]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new File([a], 'image.' + (m[1].split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg'), { type: m[1] }); };
async function keepPictures(srcs) {
  const out = new Map(); let failed = 0;
  for (const src of srcs) {
    try {
      if (/^data:/i.test(src)) { const f = dataFile(src); const [p] = f ? await uploadAll([f]) : []; if (p) out.set(src, p); else failed++; }
      else if (api.imageFromUrl) out.set(src, await api.imageFromUrl(src));
      else failed++;
    } catch { failed++; }
  }
  if (failed) toast(`${failed === 1 ? 'A picture' : failed + ' pictures'} could not be copied in (the site ${failed === 1 ? 'it comes' : 'they come'} from needs a sign-in or refused). ${failed === 1 ? 'It shows' : 'They show'} from that site for now; to keep a copy, copy the picture itself and paste it.`);
  return out;
}
// Each pasted picture that is still a web link becomes an attached picture in place.
// pre: pictures already uploaded for this paste (src -> path), from the files that came with it.
async function adoptImages(inst, datas = [], pre = new Map()) {
  if (!inst || !api.upload) return;
  const ed = inst.editor, web = s => /^https?:/i.test(s || '');
  const srcs = []; ed.state.doc.descendants(n => { if (n.type.name === 'image' && web(n.attrs.src) && !pre.has(n.attrs.src) && !srcs.includes(n.attrs.src)) srcs.push(n.attrs.src); });
  if (!srcs.length && !datas.length && !pre.size) return;
  const kept = await keepPictures([...srcs, ...datas.filter(d => !pre.has(d))]); if (ed.isDestroyed) return;
  for (const [k, p] of pre) kept.set(k, p);
  const wl = ed.schema.nodes.wikiLink, tr = ed.state.tr, hits = [];
  ed.state.doc.descendants((n, pos) => { if (n.type.name === 'image' && kept.has(n.attrs.src)) hits.push([pos, n.nodeSize, kept.get(n.attrs.src)]); });
  for (const [pos, size, p] of hits.reverse()) tr.replaceWith(pos, pos + size, wl.create({ target: nameOf(p), heading: '', alias: null, embed: true }));
  if (hits.length) ed.view.dispatch(tr);
  // data: pictures are dropped by the editor when pasted, so they go in at the cursor.
  for (const d of datas) if (kept.has(d)) inst.insertEmbed(nameOf(kept.get(d)));
}
// Text and pictures copied together (from Word, Outlook, a chat app…) come as the formatted text plus the picture
// files. The editor would take only the files; instead the text is pasted as it is and each picture in it is
// swapped for its file, in order. Runs before the editor sees the paste.
let pasteMixed = false;
const watchPaste = (el, get) => el.addEventListener('paste', e => {
  const cd = e.clipboardData, html = cd?.getData('text/html') || ''; if (!/<img/i.test(html) && !(cd?.files?.length && html)) return;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const imgs = [...doc.querySelectorAll('img[src]')].map(i => i.getAttribute('src'));
  const datas = imgs.filter(u => /^data:image\//.test(u));
  const fl = [...(cd.files || [])].filter(f => /^image\//.test(f.type));
  const mixed = fl.length && (doc.body.textContent || '').trim().length > 0;
  if (cd.files?.length && !mixed) return; // only pictures: the usual pasted-file path
  if (mixed) pasteMixed = true;
  setTimeout(async () => {
    pasteMixed = false;
    const pre = new Map();
    if (mixed) {
      const paths = await uploadAll(fl);
      // Match files to the pictures in the text: all of them when the counts agree, else the ones the browser cannot load.
      const slots = imgs.length === paths.length ? imgs : imgs.filter(u => !/^(https?:|data:)/i.test(u));
      slots.forEach((u, i) => { if (paths[i] && !pre.has(u)) pre.set(u, paths[i]); });
      const left = paths.filter(p => ![...pre.values()].includes(p)), inst = get();
      if (inst && !inst.editor.isDestroyed) for (const p of left) inst.insertEmbed(nameOf(p));
    }
    adoptImages(get(), datas, pre);
  }, 0);
}, true);

// A live editor outside a note (entry text blocks, long text in the entry form). It works like the daily note's:
// same links, suggestions, / menu, spelling, pasted pictures and right-click menu. opt: { markdown, placeholder, onChange, Q }
function liveBox(opt) {
  const el = document.createElement('div'); el.className = 'cxlivebox';
  const Q = opt.Q, box = { el, inst: null };
  // The right-click menu works on "the pane's editor": give it this one.
  const MQ = Q ? Object.create(Q, { rich: { get: () => box.inst } }) : null;
  const attach = async list => {
    const paths = await uploadAll([...list]);
    if (box.inst && !box.inst.editor.isDestroyed) for (const p of paths) box.inst.insertEmbed(nameOf(p));
  };
  box.inst = CortexEditor.create(el, {
    markdown: opt.markdown || '',
    placeholder: opt.placeholder || 'Start writing. Type / for blocks, [[ to link.',
    onChange: md => opt.onChange(md),
    onFocus() { if (Q) focusPane(Q); },
    resolve(t, embed) {
      if (embed) return { cls: findFile(t) ? '' : 'new' };
      const r = getIdx().res(t);
      return { cls: r ? objCls(r) : 'new', title: r ? labelOf(r, true) : 'Not written yet. Click to create it.', name: wlName(r, t.trim()) };
    },
    fileUrl: t => api.fileUrl(findFile(t) || t),
    fileInfo: t => fileMeta(t),
    fileCard: (t, alt) => fileCard(t, alt),
    onCrop: t => cropFile(t),
    onOpen: (t, h, newTab) => openLink(t, h, newTab ? { newTab: true } : {}),
    onTag(tag) { $('#q').value = '#' + tag; renderSide(); document.body.classList.add('s-open'); },
    onSuggest(st) {
      if (!st) { if (acRich?.box === box) hideAc(); return; }
      if (!fillAc(st.query)) { hideAc(); return; }
      acRich = { Q: Q || P, box, choose: st.choose }; placeAc({ x: st.x, y: st.y });
    },
    suggestKey: e => acKey(e),
    slashItems: () => slashTypes().map(T => ({ k: 'new create add ' + T.keys, t: 'New ' + T.label, d: 'Name it now, add details later', start() { acMake = T.type; } })),
    onFiles(list) { if (pasteMixed) return false; attach(list); return true; },
    pickFiles() { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.onchange = () => i.files.length && attach(i.files); i.click(); },
    onContextMenu: MQ ? info => onTextMenu(MQ, info) : undefined,
    foldKey: opt.foldKey,
    spell: SP
  });
  watchPaste(el, () => box.inst);
  // The editor keeps a spare empty line at the end (after a list, heading or picture) for the cursor. It is hidden
  // unless the cursor is on it, so clicking into a block never makes it grow.
  const ed = box.inst.editor, tail = () => {
    const { doc, selection } = ed.state, last = doc.lastChild;
    const on = !!last && doc.childCount > 1 && last.type.name === 'paragraph' && !last.content.size && selection.$from.pos >= doc.content.size - last.nodeSize;
    ed.view.dom.classList.toggle('cxtail', on);
  };
  ed.on('selectionUpdate', tail); ed.on('update', tail); tail();
  // ↓ on the last line and a click below the text still reach the spare line, as in a note.
  const tailPos = () => { const { doc } = ed.state, last = doc.lastChild; return last && doc.childCount > 1 && last.type.name === 'paragraph' && !last.content.size ? doc.content.size - last.nodeSize : -1; };
  ed.view.dom.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    const tp = tailPos(), $f = ed.state.selection.$from; if (tp < 0 || $f.pos >= tp) return;
    let lastStart = -1; ed.state.doc.nodesBetween(0, tp, (n, pos) => { if (n.isTextblock) lastStart = pos + 1; });
    if ($f.start() === lastStart && ed.view.endOfTextblock('down')) { e.preventDefault(); ed.commands.setTextSelection(tp + 1); }
  }, true);
  el.addEventListener('mousedown', e => {
    if (e.target !== el && e.target !== ed.view.dom) return;
    const tp = tailPos(), r = ed.view.dom.getBoundingClientRect(); if (tp < 0 || e.clientY < r.bottom - 4) return;
    e.preventDefault(); ed.commands.focus(); ed.commands.setTextSelection(tp + 1);
  });
  // Clicks inside the editor are the editor's: the page's own click handlers (open a link, edit a field…) stay out.
  el.addEventListener('click', e => e.stopPropagation());
  return box;
}
// Move every editor out of the page before it is redrawn; returns which one had the cursor.
function cxLiveDetach(Q) {
  const L = Q.cxLive; if (!L) return null;
  let had = null;
  for (const [key, E] of L.eds) { if (E.box.el.contains(document.activeElement)) had = key; }
  Q.cxLiveBusy = true;
  try { for (const E of L.eds.values()) E.box.el.remove(); } finally { Q.cxLiveBusy = false; }
  return had;
}
function cxLiveMount(Q, o, d, had) {
  if (Q.cxLive && Q.cxLive.id !== o.id) cxLiveDrop(Q);
  const L = Q.cxLive ||= { id: o.id, eds: new Map() }, seen = new Set();
  for (const slot of Q.obj.querySelectorAll('.cxlive[data-ed]')) {
    const key = slot.dataset.ed, val = cxKeyVal(o, d, key); seen.add(key);
    let E = L.eds.get(key);
    if (!E) {
      E = { id: o.id, key, base: val, md: val, timer: 0, chain: Promise.resolve(), busy: 0 };
      E.box = liveBox({ Q, markdown: val, placeholder: slot.dataset.ph, foldKey: 'e:' + o.id + ':' + key, onChange: md => { E.md = md; clearTimeout(E.timer); E.timer = setTimeout(() => cxLiveSave(E), 800); } });
      E.box.el.addEventListener('focusout', e => {
        if (Q.cxLiveBusy || (e.relatedTarget && E.box.el.contains(e.relatedTarget))) return;
        // Leaving the block: drop the empty task or line you were about to type, so no blank rows stay behind.
        const t = cxTidy(E.md), doc = E.box.inst.editor.state.doc;
        let blank = 0; for (let i = doc.childCount - 1; i >= 0 && doc.child(i).type.name === 'paragraph' && !doc.child(i).content.size; i--) blank++;
        if (t.replace(/\n+$/, '') !== String(E.md || '').replace(/\n+$/, '') || blank > 1) { E.box.inst.setMarkdown(t); E.md = t; }
        cxLiveSave(E);
      });
      L.eds.set(key, E);
    } else if (!cxSame(val, E.base) && !E.timer && !E.busy) {
      // Changed somewhere else (a task ticked on the Tasks page, another window): show it.
      E.base = val; if (!cxSame(val, E.box.inst.getMarkdown())) { E.box.inst.setMarkdown(val); E.md = val; }
    } else E.box.inst.refreshLinks();
    slot.append(E.box.el);
  }
  for (const [key, E] of L.eds) if (!seen.has(key)) { cxLiveSave(E); E.box.inst.destroy(); L.eds.delete(key); }
  if (had && L.eds.has(had)) L.eds.get(had).box.inst.editor.view.focus();
}
// Left over from typing, not content: list items and task rows with nothing in them, empty headings, empty lines
// at the end of a quote, empty code blocks and trailing blank lines.
const SP_ = '(?:[ \\t]|&nbsp;|\\u00a0)*';
const cxTidy = md => String(md || '')
  .replace(new RegExp(`^[ \\t]*(?:[-*+]|\\d+[.)])(?:[ \\t]+\\[[ xX/-]?\\])?${SP_}$\\n?`, 'gm'), '')
  .replace(new RegExp(`^#{1,6}${SP_}$\\n?`, 'gm'), '')
  .replace(/(?:\n>[ \t]*)+(?=\n(?!>)|$)/g, '')
  .replace(/^(`{3,})[\w-]*\n(?:[ \t]*\n)*\1[ \t]*$\n?/gm, '')
  .replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '') + '\n';
function cxLiveSave(E) {
  clearTimeout(E.timer); E.timer = 0;
  E.chain = E.chain.then(async () => {
    const md = E.md; if (cxSame(md, E.base)) return;
    E.busy++; E.base = md;
    try {
      const key = E.key;
      const ok = await cxPatch(E.id, (v, d2, bd) => { if (key.startsWith('p:')) { if (md.trim()) v[key.slice(2)] = md.replace(/\n+$/, ''); else delete v[key.slice(2)]; } else bd[key] = md.replace(/\n+$/, ''); });
      if (!ok) E.base = null; // not saved: try again with the next change
    } finally { E.busy--; }
  });
  return E.chain;
}
// Leaving the entry (another page in this pane, or the pane closing): save what is pending and let the editors go.
function cxLiveDrop(Q) {
  const L = Q.cxLive; if (!L) return; Q.cxLive = null;
  for (const E of L.eds.values()) { cxLiveSave(E).finally(() => E.box.inst.destroy()); E.box.el.remove(); }
}
// An entry's table under the template's column names (columns are matched by name if the template changed).
function cxTableData(o, b) {
  const x = cxBval(o, b), cols = b.cols?.length ? b.cols : x.cols || [''], map = cols.map((c, i) => { const j = (x.cols || []).indexOf(c); return j >= 0 ? j : x.cols === b.cols ? i : -1; });
  return { cols, rows: (x.rows || []).map(r => map.map(j => (j >= 0 ? r[j] || '' : ''))) };
}
// A table's rows as they stand in the page (each entry saves its own copy, with the template's column names).
function cxTableRead(tb) {
  return [...tb.querySelectorAll('tbody tr')].map(tr => [...tr.querySelectorAll('td[data-c]')].map(td => td.innerText.replace(/\n$/, '')));
}
async function cxTableSave(Q, tbId, rows, focus) {
  const o = customs.get(customId(Q.active)), d = cxOf(o); if (!o || !d) return;
  const b = cxEdBlock(d, tbId); if (!b) return;
  const cols = b.cols?.length ? b.cols : cxBval(o, b).cols || [];
  Q.cxTbBusy = true;
  try { await cxPatch(o.id, (v, d2, bd) => { bd[tbId] = { cols, rows }; }); } finally { Q.cxTbBusy = false; }
  if (focus) { const td = Q.obj.querySelector(`.cxtab[data-tb="${focus.tb}"] tr[data-r="${focus.r}"] td[data-c="${focus.c}"]`); if (td) { td.focus(); const s = getSelection(); s.selectAllChildren(td); s.collapseToEnd(); } }
}
const cxBlockTitle = (b, d) => b.title || (b.prop ? d.props.find(p => p.id === b.prop)?.name : '') || OD.BLOCKS[b.kind].label;
function cxBlockHtml(b, o, d, side) {
  const v = o.v || {}, p = b.prop ? d.props.find(x => x.id === b.prop) : null, me = customPath(o.id), t = esc(cxBlockTitle(b, d));
  const sec = (inner, cls = '') => `<section class="psec cxb cxb-${b.kind} ${cls}" data-b="${esc(b.id)}"><h3>${t}</h3>${inner}</section>`;
  switch (b.kind) {
    case 'props': {
      const l = (b.props?.length ? b.props.map(id => d.props.find(x => x.id === id)) : d.props.filter(x => !OD.BIG.has(x.type))).filter(Boolean);
      if (!l.length) return '';
      return sec(`<div class="cxkvs">${l.map(x => { const h = cxShow(x, v[x.id]); return `<div class="cxkv" data-edit="${x.id}"><small>${esc(x.name)}</small><div>${h || '<span class="cxnone">—</span>'}</div></div>`; }).join('')}</div>`, 'cxprops');
    }
    // Long text sits in the page like a note's text, not in a card.
    case 'text': return side ? sec(cxEdHtml(o, 'p:' + p.id, v[p.id] || '', 'md')) : `<section class="cxb cxflow cxb-text" data-b="${esc(b.id)}"><h3 class="cxflowt">${t}</h3>${cxEdHtml(o, 'p:' + p.id, v[p.id] || '', 'md')}</section>`;
    case 'heading': { const key = b.id, x = cxBval(o, b), H = b.level === 3 ? 'h3' : 'h2'; return `<section class="cxb cxflow cxb-heading" data-b="${esc(b.id)}">${cxDraftOf(o, key) ? cxEdHtml(o, key, x, 'line') : `<${H} class="cxhd cxed" data-ed="${esc(key)}" title="Click to change">${x ? esc(x) : '<span class="cxnone">Heading</span>'}</${H}>`}</section>`; }
    case 'note': return `<section class="cxb cxflow cxb-note" data-b="${esc(b.id)}">${b.title ? `<h3>${t}</h3>` : ''}${cxEdHtml(o, b.id, cxBval(o, b), 'md')}</section>`;
    case 'callout': return `<section class="cxb cxcallout tone-${esc(b.tone || 'info')}" data-b="${esc(b.id)}"><span class="cxcalli" aria-hidden="true">${{ info: 'ℹ', tip: '✦', warning: '⚠', danger: '⛔' }[b.tone] || 'ℹ'}</span><div>${b.title ? `<b class="cxcallt">${t}</b>` : ''}${cxEdHtml(o, b.id, cxBval(o, b), 'md', 'Click to write')}</div></section>`;
    case 'divider': return `<hr class="cxb cxdivider" data-b="${esc(b.id)}">`;
    case 'table': {
      const { cols, rows } = cxTableData(o, b);
      return `<section class="cxb cxb-table" data-b="${esc(b.id)}">${b.title ? `<h3>${t}</h3>` : ''}<div class="cxtwrap"><table class="cxtab" data-tb="${esc(b.id)}"><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}<th class="cxtrx"></th></tr></thead><tbody>${rows.map((r, i) => `<tr data-r="${i}">${r.map((c, j) => `<td contenteditable="plaintext-only" data-c="${j}" spellcheck="true">${esc(c)}</td>`).join('')}<td class="cxtrx"><button class="cxtrm" data-tb="${esc(b.id)}" data-r="${i}" aria-label="Remove row" title="Remove row">×</button></td></tr>`).join('')}</tbody></table></div><button class="cxtadd" data-tb="${esc(b.id)}">+ Row</button></section>`;
    }
    case 'items': {
      const l = Array.isArray(v[p.id]) ? v[p.id] : [], open = l.filter(x => !x.done).length;
      const row = (x, i) => `<li class="cxit${x.done ? ' done' : ''}" data-iid="${esc(x.id)}" draggable="true">${p.check ? `<input type="checkbox" class="cxitc"${x.done ? ' checked' : ''} aria-label="Done">` : ''}${p.numbered ? `<span class="cxitn">${i + 1}.</span>` : ''}<span class="cxitt" title="Double-click to edit">${esc(x.t)}</span><button class="cxitx" aria-label="Remove" title="Remove">×</button></li>`;
      return `<section class="psec cxb cxb-items" data-b="${esc(b.id)}" data-prop="${esc(p.id)}"><h3>${t} <small>${p.check && l.length ? `${l.length - open}/${l.length}` : l.length || ''}</small></h3>`
        + `<ul class="cxitems">${l.map(row).join('')}</ul><input class="cxitadd" data-prop="${esc(p.id)}" placeholder="Add ${esc(p.name.toLowerCase().replace(/s$/, ''))}, then Enter" maxlength="5000" autocomplete="off"></section>`;
    }
    case 'log': return `<section class="psec cxb cxb-log" data-b="${esc(b.id)}" data-prop="${esc(p.id)}"><h3>${t}</h3>${cxLogHtml(o, d, p, localDate(), side)}</section>`;
    case 'gallery': {
      const x = v[p.id]; if (!x || (Array.isArray(x) && !x.length)) return sec(`<p class="cxnone" data-edit="${p.id}">No ${p.type === 'image' ? 'picture' : 'files'} yet.</p>`);
      const l = Array.isArray(x) ? x : [x];
      return sec(`<div class="cxgal">${l.map(f => IMG.test(f) ? `<a class="cxgimg" href="${esc(api.fileUrl(f))}" target="_blank" rel="noopener"><img src="${esc(api.fileUrl(f))}" alt="${esc(baseName(f))}"></a>` : `<span class="gfile-wrap">${fileCard(f)}</span>`).join('')}</div>`);
    }
    case 'relation': {
      const l = Array.isArray(v[p.id]) ? v[p.id] : []; if (!l.length) return sec(`<p class="cxnone" data-edit="${p.id}">None yet.</p>`);
      if (p.target === 'file') return sec(`<div class="cxgal">${l.map(f => IMG.test(f) ? `<a class="cxgimg" href="${esc(api.fileUrl(f))}" target="_blank" rel="noopener"><img src="${esc(api.fileUrl(f))}" alt=""></a>` : `<span class="gfile-wrap">${fileCard(f)}</span>`).join('')}</div>`);
      return sec(`<div class="aritems">${l.map(r => { const path = cxRefPath(p.target, r), n = cxRefName(p.target, r) || '(gone)'; return path && exists(path) ? `<button class="arit" data-p="${esc(path)}">${cxRefIcon(p.target, r)}<span>${esc(n)}</span></button>` : `<span class="arit">${esc(n)}</span>`; }).join('')}</div>`);
    }
    case 'linked': { const h = cxReverseItems(me); return h ? h.map(g => `<section class="psec cxb cxrev" data-b="${esc(b.id)}"><h3>${b.title ? t + ' · ' : ''}${esc(g.d.name)} <small>${g.l.length}</small></h3>${g.html}</section>`).join('') : ''; }
    case 'tasks': return placeTasks(o, me);
    case 'backlinks': {
      const I = getIdx();
      const back = [...(I.back.get(me) || [])].sort((a, c) => (isDaily(c) - isDaily(a)) || (isDaily(a) ? c.localeCompare(a) : cmp(labelOf(a), labelOf(c))));
      const refs = back.map(q => { const sn = lineSnips(notes.get(q).body, l => [...l.matchAll(WL)].some(m => I.res(m[2].trim()) === me), 3); return `<button class="ref" data-p="${esc(q)}"><b>${esc(labelOf(q, true))}</b>${sn.map(s => `<small>${snipHtml(s)}</small>`).join('')}</button>`; }).join('');
      return `<section class="mentions cxb" data-b="${esc(b.id)}"><h2>${t} <span>${back.length || ''}</span></h2>${refs || `<p class="none">No notes link to ${esc(o.name)} yet. Type <code>[[${esc(o.name)}]]</code> in any note, today's for example.</p>`}</section>`;
    }
  }
  return '';
}
function cxRefIcon(target, r) {
  if (target === 'person') { const o = people.get(r); return o ? avatar(o, 'xs') : ''; }
  if (target.startsWith('x:')) return cxIcon(cxDef(target.slice(2)), 'sm');
  if (target === 'tracker') { const o = trackers.get(r); return o ? tIcon(o, 'sm') : ''; }
  if (target === 'area') { const o = areas.get(r); return o ? areaIcon(o, 'sm') : ''; }
  const ic = { place: 'i-place', link: 'i-link', recipe: 'i-recipe', movie: 'i-movie', book: 'i-book', list: 'i-list', page: 'i-page' }[target];
  return ic ? `<svg><use href="#${ic}"/></svg>` : '';
}
// The whole entry page, also used for the preview in the object designer (with the draft type).
function cxPageHtml(o, d) {
  const v = o.v || {}, img = d.props.find(p => p.type === 'image' && v[p.id]);
  const pg = cxPage(d), col = (l, side) => l.filter(b => OD.shows(b, v)).map(b => cxBlockHtml(b, o, d, side)).join('');
  const main = col(pg.main, false), side = col(pg.side, true);
  return `<article class="pview cxview" style="--tc:${tColor({ color: d.color })}">
    <div class="phead">${img ? `<span class="cxhero"><img src="${esc(api.fileUrl(v[img.id]))}" alt=""></span>` : cxIcon(d, 'big')}<div class="pname"><p class="cxcrumb"><button class="cxback" data-p="${esc(cxListPath(d.id))}">${esc(d.name)}</button></p><h1>${esc(o.name)}</h1></div><button class="cxedit">Edit</button></div>
    <div class="cxlay${side ? ' two' : ''}"><div class="cxmain">${main}</div>${side ? `<aside class="cxside">${side}</aside>` : ''}</div>
  </article>`;
}
function renderCustom(Q) {
  const o = customs.get(customId(Q.active)), d = cxOf(o);
  if (!o || !d) { Q.obj.innerHTML = '<div class="oempty"><p>This is not here any more. It may have been deleted in another window.</p></div>'; return; }
  const keep = keepTyping(Q), ae = document.activeElement, td = Q.obj.contains(ae) && ae.closest?.('.cxtab td[data-c]');
  // Typing in a table cell is saved when you leave the table: a redraw meanwhile keeps what you typed.
  const kt = td && { tb: td.closest('.cxtab').dataset.tb, rows: cxTableRead(td.closest('.cxtab')), r: td.parentElement.dataset.r, c: td.dataset.c };
  const had = cxLiveDetach(Q);
  Q.obj.innerHTML = cxPageHtml(o, d);
  cxLiveMount(Q, o, d, had);
  if (kt) {
    const tb = Q.obj.querySelector(`.cxtab[data-tb="${kt.tb}"]`), trs = tb ? tb.querySelectorAll('tbody tr') : [];
    if (trs.length >= kt.rows.length) kt.rows.forEach((r, i) => r.forEach((x, j) => { const c = trs[i].querySelector(`td[data-c="${j}"]`); if (c && c.innerText !== x) c.textContent = x; }));
    const f = tb?.querySelector(`tr[data-r="${kt.r}"] td[data-c="${kt.c}"]`);
    if (f) { Q.cxTbBusy = true; f.focus(); const sl = getSelection(); sl.selectAllChildren(f); sl.collapseToEnd(); Q.cxTbBusy = false; }
  }
  Q.obj.querySelectorAll('.md').forEach(decorate);
  restoreTyping(Q, keep);
  const eb = Q.obj.querySelector('.cxedbox');
  if (eb) { cxGrow(eb); if (document.activeElement !== eb) { eb.focus(); eb.setSelectionRange(eb.value.length, eb.value.length); } }
}
// ----- logs (a number a day, like a tracker, kept in the entry) -----
const cxGoal = (o, p) => (p.goalProp ? (n => (typeof n === 'number' ? n : null))(o.v?.[p.goalProp]) : p.goal);
function cxStreak(log, day) {
  let n = 0, d = new Date(day + 'T12:00:00');
  if (log[day] == null) d.setDate(d.getDate() - 1); // today not logged yet does not break it
  while (log[localDate(d)] != null && log[localDate(d)] !== 0) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function cxLogControl(o, p, day) {
  const x = (o.v?.[p.id] || {})[day], a = `data-o="${esc(o.id)}" data-prop="${esc(p.id)}" data-day="${day}"`;
  if (p.kind === 'check') return `<button class="cxlg cxlgchk${x ? ' on' : ''}" ${a} data-set="${x ? '' : 1}" aria-pressed="${!!x}">${x ? '✓ Done' : 'Mark done'}</button>`;
  if (p.kind === 'count') return `<span class="cxlgcnt"><button class="cxlg" ${a} data-add="-${p.step}" aria-label="Less">−</button><b>${fmtN(x || 0)}</b><button class="cxlg" ${a} data-add="${p.step}" aria-label="More">+</button></span>`;
  if (p.kind === 'rating') return `<span class="cxstars">${[1, 2, 3, 4, 5].map(n => `<button class="cxlg cxstar${(x || 0) >= n ? ' on' : ''}" ${a} data-set="${x === n ? '' : n}" aria-label="${n}">★</button>`).join('')}</span>`;
  return `<span class="cxlgamt"><b>${x != null ? fmtN(x) : '—'}</b>${p.unit ? `<small>${esc(p.unit)}</small>` : ''}<input type="number" step="any" class="cxlgin" ${a} placeholder="+ ${esc(p.unit || 'amount')}" aria-label="Add an amount"></span>`;
}
function cxLogHtml(o, d, p, day, small) {
  const log = o.v?.[p.id] || {}, vals = Object.values(log), goal = cxGoal(o, p);
  const total = p.kind === 'check' ? Object.keys(log).length : vals.reduce((a, b) => a + b, 0);
  const streak = cxStreak(log, day), today = localDate();
  const days = Array.from({ length: small ? 14 : 30 }, (_, i) => { const x = new Date(today + 'T12:00:00'); x.setDate(x.getDate() - (small ? 13 : 29) + i); return localDate(x); });
  const max = Math.max(1, ...days.map(k => log[k] || 0));
  const bars = `<div class="cxbars" aria-hidden="true">${days.map(k => `<i title="${esc(k)}: ${log[k] != null ? fmtN(log[k]) : '—'}" style="height:${log[k] ? Math.max(8, Math.round((log[k] / max) * 100)) : 4}%"${log[k] ? ' class="on"' : ''}></i>`).join('')}</div>`;
  const pct = goal ? Math.min(100, Math.round((total / goal) * 100)) : null;
  const stat = p.kind === 'rating' ? `${vals.length ? fmtN(vals.reduce((a, b) => a + b, 0) / vals.length) : '—'} average` : p.kind === 'check' ? plural(total, 'day') : `${fmtN(total)}${p.unit ? ' ' + esc(p.unit) : ''} in total`;
  return `<div class="cxlog"><div class="cxlogtop"><div><small>Today</small>${cxLogControl(o, p, today)}</div><div class="cxlogst"><b>${stat}</b>${goal && p.kind !== 'rating' ? ` <small>of ${fmtN(goal)}${p.unit ? ' ' + esc(p.unit) : ''}</small>` : ''}${streak ? `<small class="cxstreak">${streak}-day streak</small>` : ''}</div></div>`
    + (pct != null && p.kind !== 'rating' ? `<div class="tkbar cxgoal"><i style="width:${pct}%"></i></div>` : '') + bars + '</div>';
}
async function cxPatch(id, fn) {
  for (let tries = 0; tries < 3; tries++) {
    const o = customs.get(id), d = cxOf(o); if (!o || !d) return null;
    const v = structuredClone(o.v || {}), bd = structuredClone(o.b || {}); fn(v, d, bd);
    try {
      const saved = await api.saveObject({ ...o, type: 'custom', base: o.mtime, v, b: bd, manual: o.manual, name: d.title.mode === 'pattern' && !o.manual ? cxTitle(d, v) || o.name : o.name });
      const old = o.name; customs.set(saved.id, saved);
      if (old !== saved.name) { rewriteLinksTo(getIdx(), customPath(saved.id), saved.name); invalidate(); }
      for (const R of panes) if (isObj(R.active) && !R.edit) paintPane(R);
      renderMargin(); renderObjList();
      return saved;
    } catch (e) {
      if (e.message === 'conflict' && e.remote) { customs.set(e.remote.id, e.remote); continue; }
      toast('Could not save: ' + e.message); return null;
    }
  }
  return null;
}
function cxLogSet(el) {
  const { o: id, prop, day } = el.dataset;
  const add = el.dataset.add != null ? Number(el.dataset.add) : el.classList.contains('cxlgin') ? Number(el.value) : null;
  const set = el.dataset.set != null ? (el.dataset.set === '' ? null : Number(el.dataset.set)) : undefined;
  if (add != null && !Number.isFinite(add)) return;
  return cxPatch(id, v => {
    const log = v[prop] && typeof v[prop] === 'object' ? v[prop] : (v[prop] = {});
    if (set !== undefined) { if (set == null) delete log[day]; else log[day] = set; }
    else if (add != null) { const n = Math.round(((log[day] || 0) + add) * 1e6) / 1e6; if (n <= 0) delete log[day]; else log[day] = n; }
  });
}
// The daily note's side panel: logs marked "log from the daily note" (Pages read, Workout done…), like trackers.
function renderCxLogPanel() {
  const sec = $('#cxLogSec'), box = $('#cxLog'); if (!sec || typing(box)) return;
  const day = isDaily(cur) && view === 'note' ? cur.slice(6) : null, rows = [];
  if (day && OD) for (const d of cxDefs()) {
    if (d.archived) continue;
    const pg = cxPage(d), blocks = [...pg.main, ...pg.side];
    for (const p of d.props.filter(x => x.type === 'log' && x.daily)) {
      const when = blocks.find(b => b.kind === 'log' && b.prop === p.id);
      for (const o of customs.values()) if (o.def === d.id && (!when || OD.shows(when, o.v || {}))) rows.push({ o, d, p });
    }
  }
  sec.hidden = !rows.length;
  if (!rows.length) { box.innerHTML = ''; return; }
  const done = rows.filter(r => (r.o.v?.[r.p.id] || {})[day] != null).length;
  $('#cxlc').textContent = `${done}/${rows.length}`;
  box.innerHTML = rows.slice(0, 40).map(({ o, d, p }) => `<div class="cxlgrow"><button class="cxlgname" data-p="${esc(customPath(o.id))}">${cxIcon(d, 'sm')}<span>${esc(o.name)}<small>${esc(p.name)}</small></span></button>${cxLogControl(o, p, day)}</div>`).join('');
}
// "Cases" on a person's page: entries whose relation properties point at the page open in Q (any object, built-in or custom).
function cxReverseItems(p) {
  const r = objRef(p); if (!r?.o) return null;
  const target = r.type === 'custom' ? 'x:' + r.o.def : r.type, groups = [];
  for (const d of cxDefs()) {
    const rels = d.props.filter(x => x.type === 'relation' && x.target === target); if (!rels.length) continue;
    const l = [...customs.values()].filter(o => o.def === d.id && rels.some(x => (o.v?.[x.id] || []).includes(r.id))).sort((a, b) => cmp(a.name, b.name));
    if (l.length) groups.push({ d, l, html: `<div class="aritems">${l.map(o => `<button class="arit" data-p="${esc(customPath(o.id))}">${cxIcon(d, 'sm')}<span>${esc(o.name)}</span></button>`).join('')}</div>` });
  }
  return groups.length ? groups : null;
}
function cxReverse(p) {
  const g = cxReverseItems(p); if (!g) return '';
  return `<div class="psecs cxrevs">${g.map(x => `<section class="psec wide cxrev"><h3>${esc(x.d.name)} <small>${x.l.length}</small></h3>${x.html}</section>`).join('')}</div>`;
}
function addCxReverse(Q) {
  if (Q.edit || !objRef(Q.active)?.o || customId(Q.active) || !defs.size) return;
  const html = cxReverse(Q.active); if (!html) return;
  const at = Q.obj.querySelector('section.mentions');
  if (at) at.insertAdjacentHTML('beforebegin', html); else Q.obj.querySelector('article')?.insertAdjacentHTML('beforeend', html);
}
// Kanban: cards in columns by a Select or Checkbox property. Status (or Stage/State) is the default; each object keeps its own choice.
const cxGroupable = d => d.props.filter(p => p.type === 'select' || p.type === 'checkbox');
const cxDefaultGroup = d => { const g = cxGroupable(d); return g.find(p => p.type === 'select' && /^(status|stage|state)$/i.test((p.name || '').trim())) || g.find(p => p.type === 'select' && /status|stage|state/i.test(p.name || '')) || g.find(p => p.type === 'select') || g[0] || null; };
const cxGroupOf = d => cxGroupable(d).find(p => p.id === d.list.group) || cxDefaultGroup(d);
// Save a list setting of an object straight from its list page (Kanban columns).
async function cxSetList(d, patch) {
  const o = { ...OD.cleanDef({ ...d, list: { ...d.list, ...patch } }), type: 'objdef', id: d.id, base: d.mtime, name: d.name };
  let saved;
  try { saved = await api.saveObject(o); }
  catch (e) { if (e.message === 'conflict' && e.remote) { defs.set(e.remote.id, e.remote); refreshOpen(); return toast('This object was changed somewhere else, so that version is shown. Pick again.'); } return toast('Could not save: ' + e.message); }
  defs.set(saved.id, saved);
  for (const R of panes) if (cxListId(R.active) === saved.id && !R.edit) paintPane(R);
}
function renderCxList(Q) {
  const d = cxDef(cxListId(Q.active));
  if (!d) { Q.obj.innerHTML = '<div class="oempty"><p>This object is not here any more.</p></div>'; return; }
  const group = cxGroupOf(d);
  const views = ['cards', 'table', ...(group ? ['board'] : []), ...(d.props.some(p => p.type === 'image') ? ['gallery'] : [])];
  let view = Q.cxView || d.list.view; if (!views.includes(view)) view = views.includes(d.list.view) ? d.list.view : 'cards';
  const fields = (d.list.fields.length ? d.list.fields : d.props.filter(p => !OD.BIG.has(p.type)).slice(0, 3).map(p => p.id)).map(id => d.props.find(p => p.id === id)).filter(Boolean);
  const img = d.props.find(p => p.type === 'image');
  const so = Q.cxSort?.def === d.id ? Q.cxSort : { k: d.list.sort, desc: d.list.desc }, sk = so.k, sp = d.props.find(p => p.id === sk);
  const key = o => (sk === 'name' ? o.name : sk === 'mtime' || !sp ? o.mtime : o.v?.[sp.id] ?? null);
  const list = [...customs.values()].filter(o => o.def === d.id).sort((a, b) => {
    const x = key(a), y = key(b);
    if (x == null || y == null) return (x == null) - (y == null) || cmp(a.name, b.name);
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : cmp(cxText(sp || { type: 'text' }, x) || String(x), cxText(sp || { type: 'text' }, y) || String(y));
    return (so.desc ? -c : c) || cmp(a.name, b.name);
  });
  const hay = o => [o.name, ...d.props.map(p => cxText(p, o.v?.[p.id]))].join(' ').toLowerCase();
  const pic = (o, cls) => (img && o.v?.[img.id] ? `<span class="av cimg sq ${cls}"><img src="${esc(api.fileUrl(o.v[img.id]))}" alt="" loading="lazy"></span>` : cxIcon(d, 'cxci ' + cls));
  const lines = o => fields.map(p => { const t = cxText(p, o.v?.[p.id]); return t ? `<small><i>${esc(p.name)}</i> ${esc(t)}</small>` : ''; }).join('');
  const card = (o, cls = '') => `<button class="card cxcard ${cls}" data-p="${esc(customPath(o.id))}" data-s="${esc(hay(o))}"${view === 'board' ? ` draggable="true" data-oid="${esc(o.id)}"` : ''}>${view === 'board' ? '' : pic(o, '')}<span class="cbody"><b>${esc(o.name)}</b>${lines(o)}</span></button>`;
  let body = '';
  if (view === 'table') body = `<div class="ltable-wrap"><table class="ltable cxtable"><thead><tr>${[['name', d.title.mode === 'pattern' ? 'Title' : 'Name'], ...fields.map(p => [p.id, p.name]), ['mtime', 'Changed']].map(([k, lab]) => `<th><button class="lsort cxsortb${sk === k ? ' on' : ''}" data-k="${esc(k)}">${esc(lab)}${sk === k ? (so.desc ? ' ↓' : ' ↑') : ''}</button></th>`).join('')}</tr></thead><tbody>${list.map(o => `<tr class="lrow" data-p="${esc(customPath(o.id))}" data-s="${esc(hay(o))}"><td><b>${esc(o.name)}</b></td>${fields.map(p => `<td>${esc(cxText(p, o.v?.[p.id]))}</td>`).join('')}<td class="muted">${esc(ago(o.mtime))}</td></tr>`).join('')}</tbody></table></div>`;
  else if (view === 'board') {
    const cols = group.type === 'checkbox' ? [[true, group.name], [null, 'Not ' + group.name.toLowerCase()]] : [...group.choices.map(c => [c, c]), [null, 'No ' + group.name.toLowerCase()]];
    const valOf = o => (group.type === 'checkbox' ? (o.v?.[group.id] ? true : null) : o.v?.[group.id] ?? null);
    body = `<div class="cxboard" data-g="${esc(group.id)}">${cols.map(([val, label]) => { const l = list.filter(o => valOf(o) === val); return (val === null && !l.length) ? '' : `<div class="cxcol" data-val="${esc(val === null ? '' : String(val))}"><h4>${esc(label)} <small>${l.length}</small></h4><div class="cxcolb">${l.map(o => card(o)).join('')}</div></div>`; }).join('')}</div>`;
  } else body = `<div class="cards cxcards${view === 'gallery' ? ' cxgallery' : ''}">${list.map(o => card(o)).join('')}</div>`;
  Q.obj.innerHTML = `<div class="ohead cxhead2">${cxIcon(d, 'big cxbig')}<div class="otitle"><h1>${esc(d.name)}</h1><p class="sub">${list.length ? plural(list.length, cxLower(d), d.name.toLowerCase()) : 'None yet'}${d.description ? ' · ' + esc(d.description) : ''}</p></div>`
    + (list.length ? `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" placeholder="Search ${esc(d.name.toLowerCase())}" value="${esc(Q.pq || '')}" aria-label="Search"></label>${views.length > 1 ? `<span class="cxviews" role="group" aria-label="View">${views.map(x => `<button class="cxvw${view === x ? ' on' : ''}" data-v="${x}">${CX_VIEWS[x]}</button>`).join('')}</span>` : ''}${view === 'board' ? `<label class="cxgby">Group by<select class="cxgbys" aria-label="Group the Kanban by">${cxGroupable(d).map(p => `<option value="${esc(p.id)}"${p.id === group.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}` : '')
    + `<button class="primary cxnew"><svg><use href="#i-plus"/></svg>New ${esc(cxLower(d))}</button></div>`
    + (list.length ? body + `<p class="none nomatch" hidden>Nothing matches that.</p>`
      : `<div class="oempty">${cxIcon(d, 'big')}<p>${d.description ? esc(d.description) + '<br>' : ''}Add the first one here, or from any note with <code>/${esc(OD.keyOf(cxSingular(d)))}</code> or <code>[[</code>.</p><button class="primary cxnew">Add the first ${esc(cxLower(d))}</button></div>`);
  Q.pq ??= '';
  filterCards(Q);
}
// ----- designing a type -----
const cxBlankDef = () => ({ name: '', singular: '', description: '', icon: '', color: 'leaf', props: [], title: { mode: 'typed', parts: [], sep: ' - ', override: false, max: 0 }, entry: 'form', list: { view: 'cards', group: '', fields: [], sort: 'mtime', desc: true }, page: null });
const CX_VIEWS = { cards: 'Cards', table: 'Table', board: 'Kanban', gallery: 'Gallery' };
const CX_ICONS = ['📁', '📖', '⚑', '💼', '🎬', '🎵', '🏋️', '✈️', '🧾', '🛠️', '🎮', '🌱', '🍷', '🚗', '🏠', '⭐'];
// A draft from a template, a copy of another type, or an imported file: a full set of fields, no id.
function cxDraftFrom(src) {
  const c = OD.cleanDef(src);
  return { ...cxBlankDef(), ...c, name: String(src.name || ''), page: src.page ? c.page : null };
}
const cxPropLabel = p => p.name || OD.TYPES[p.type];
function cxLayoutRows(Q, d, colName) {
  const pg = d.page || OD.defaultPage(d), l = pg[colName];
  const whenOpts = b => {
    const ps = d.props.filter(p => p.type === 'select' || p.type === 'checkbox' || p.type === 'multi');
    if (!ps.length) return '';
    const cur = b.when ? `${b.when.p}\u0001${b.when.not ? '!' : ''}${b.when.eq}` : '';
    const opts = ps.flatMap(p => (p.type === 'checkbox' ? [[true, p.name], [false, 'not ' + p.name]].map(([eq, lab]) => [`${p.id}\u0001${eq}`, `when ${lab}`]) : (p.choices || []).map(c => [`${p.id}\u0001${c}`, `when ${cxPropLabel(p)} is ${c}`])));
    return `<select class="cxlw" data-col="${colName}" data-id="${esc(b.id)}" aria-label="When to show"><option value="">Always</option>${opts.map(([k, lab]) => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
  };
  const propsPick = b => (b.kind !== 'props' ? '' : `<div class="cxlpp">${d.props.filter(p => !OD.BIG.has(p.type)).map(p => `<label><input type="checkbox" class="cxlpc" data-col="${colName}" data-id="${esc(b.id)}" data-p="${esc(p.id)}"${!b.props?.length || b.props.includes(p.id) ? ' checked' : ''}> ${esc(cxPropLabel(p))}</label>`).join('')}</div>`);
  // What every new entry starts with, for the template blocks.
  const tplEdit = b => {
    const at = `data-col="${colName}" data-id="${esc(b.id)}"`;
    if (b.kind === 'heading') return `<div class="cxltpl"><input class="cxltp" ${at} data-f="text" value="${esc(b.text || '')}" placeholder="Heading text" maxlength="200" aria-label="Heading text"><select class="cxltp" ${at} data-f="level" aria-label="Size"><option value="2"${b.level !== 3 ? ' selected' : ''}>Large</option><option value="3"${b.level === 3 ? ' selected' : ''}>Small</option></select></div>`;
    if (b.kind === 'note') return `<div class="cxltpl"><textarea class="cxltp" ${at} data-f="md" rows="3" placeholder="Starting text for every entry (optional). Markdown works: **bold**, - lists, [[links]]" aria-label="Starting text">${esc(b.md || '')}</textarea></div>`;
    if (b.kind === 'callout') return `<div class="cxltpl"><select class="cxltp" ${at} data-f="tone" aria-label="Kind">${OD.TONES.map(x => `<option value="${x}"${(b.tone || 'info') === x ? ' selected' : ''}>${x[0].toUpperCase() + x.slice(1)}</option>`).join('')}</select><textarea class="cxltp" ${at} data-f="md" rows="2" placeholder="What the callout says" aria-label="Callout text">${esc(b.md || '')}</textarea></div>`;
    if (b.kind === 'table') {
      const cols = b.cols?.length ? b.cols : [''], rows = b.rows || [];
      return `<div class="cxltpl"><div class="cxtwrap"><table class="cxltab"><thead><tr>${cols.map((c, j) => `<th><input class="cxltc" ${at} data-r="-1" data-c="${j}" value="${esc(c)}" placeholder="Column ${j + 1}" maxlength="60" aria-label="Column name"><button class="cxltdc" ${at} data-c="${j}" aria-label="Remove column" title="Remove column"${cols.length > 1 ? '' : ' disabled'}>×</button></th>`).join('')}<th></th></tr></thead>`
        + `<tbody>${rows.map((r, i) => `<tr>${cols.map((_, j) => `<td><input class="cxltc" ${at} data-r="${i}" data-c="${j}" value="${esc(r[j] || '')}" placeholder="—" aria-label="Cell"></td>`).join('')}<td><button class="cxltdr" ${at} data-r="${i}" aria-label="Remove row" title="Remove row">×</button></td></tr>`).join('')}</tbody></table></div>`
        + `<p class="cxltb"><button class="cxltcol" ${at}${cols.length < 12 ? '' : ' disabled'}>+ Column</button><button class="cxltrow" ${at}>+ Row</button><small class="muted">Type column names; leave rows blank to fill in on each entry, or prefill them.</small></p></div>`;
    }
    return '';
  };
  return l.map((b, i) => `<li class="cxlb" draggable="true" data-col="${colName}" data-i="${i}" data-id="${esc(b.id)}"><span class="cxgrip" aria-hidden="true">⋮⋮</span><div class="cxlbm"><b>${esc(OD.BLOCKS[b.kind].label)}${b.prop ? ` · ${esc(cxPropLabel(d.props.find(p => p.id === b.prop) || {}))}` : ''}</b>
    <div class="cxlbo">${['heading', 'divider'].includes(b.kind) ? '' : `<input class="cxlt" data-col="${colName}" data-id="${esc(b.id)}" value="${esc(b.title || '')}" placeholder="Section title (optional)" maxlength="60" aria-label="Section title">`}${whenOpts(b)}</div>${propsPick(b)}${tplEdit(b)}</div>
    <span class="cxlbb"><button class="cxlup" data-col="${colName}" data-i="${i}" aria-label="Move up"${i ? '' : ' disabled'}>↑</button><button class="cxldn" data-col="${colName}" data-i="${i}" aria-label="Move down"${i < l.length - 1 ? '' : ' disabled'}>↓</button><button class="cxlmv" data-col="${colName}" data-i="${i}" title="Move to the ${colName === 'main' ? 'side' : 'main'} column">${colName === 'main' ? '→' : '←'}</button><button class="cxlrm" data-col="${colName}" data-i="${i}" aria-label="Remove block" title="Remove">×</button></span></li>`).join('');
}
function cxAddBlockOpts(d) {
  const out = [];
  for (const [k, B] of Object.entries(OD.BLOCKS)) {
    if (!B.need) out.push([k, B.label]);
    else for (const p of d.props.filter(p => B.need.includes(p.type))) out.push([`${k}\u0001${p.id}`, `${B.label} · ${cxPropLabel(p)}`]);
  }
  return out.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
}
function renderDefEditor(Q) {
  const id = defEditId(Q.active), old = id === 'new' ? null : cxDef(id);
  if (id !== 'new' && !old) { Q.obj.innerHTML = '<div class="oempty"><p>This object is not here any more.</p></div>'; return; }
  if (!Q.cxd || Q.cxdFor !== Q.active) { Q.cxd = structuredClone(old ? { ...old } : cxBlankDef()); Q.cxdFor = Q.active; }
  const d = Q.cxd, n = old ? [...customs.values()].filter(o => o.def === old.id).length : 0;
  d.list.group ??= '';
  const keep = keepTyping(Q), scroll = Q.obj.scrollTop;
  const typeOpts = cur => Object.entries(OD.TYPES).map(([k, l]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${l}</option>`).join('');
  const targetOpts = cur => [...Object.entries(OD.TARGETS), ...cxDefs().filter(x => x.id !== old?.id).map(x => ['x:' + x.id, x.name]), ...(old ? [['x:' + old.id, (d.name || old.name) + ' (this object)']] : [])]
    .map(([k, l]) => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const nums = d.props.filter(p => p.type === 'number');
  const opts = (p, i) => p.type === 'select' || p.type === 'multi' ? `<input class="cxdo" data-i="${i}" data-o="choices" value="${esc((p.choices || []).join(', '))}" placeholder="Choices, separated by commas">`
    : p.type === 'relation' ? `<span class="cxdrel"><select class="cxdo" data-i="${i}" data-o="target" aria-label="Points at">${targetOpts(p.target || 'person')}</select><label><input type="checkbox" class="cxdo" data-i="${i}" data-o="many"${p.many ? ' checked' : ''}> many</label></span>`
    : p.type === 'number' ? `<input class="cxdo" data-i="${i}" data-o="unit" value="${esc(p.unit || '')}" placeholder="Unit (optional)">`
    : p.type === 'rating' ? `<label class="cxdmax">Out of <input class="cxdo" type="number" min="3" max="10" data-i="${i}" data-o="max" value="${p.max || 5}"></label>`
    : p.type === 'items' ? `<span class="cxdrel"><label><input type="checkbox" class="cxdo" data-i="${i}" data-o="check"${p.check !== false ? ' checked' : ''}> tick off</label><label><input type="checkbox" class="cxdo" data-i="${i}" data-o="numbered"${p.numbered ? ' checked' : ''}> numbered</label></span>`
    : p.type === 'log' ? `<span class="cxdlog"><select class="cxdo" data-i="${i}" data-o="kind" aria-label="Kind of log">${[['check', 'Done or not'], ['count', 'Count (+/−)'], ['amount', 'Amount'], ['rating', 'Rating 1–5']].map(([k, l]) => `<option value="${k}"${(p.kind || 'amount') === k ? ' selected' : ''}>${l}</option>`).join('')}</select>`
      + (p.kind === 'check' || p.kind === 'rating' ? '' : `<input class="cxdo cxsm" data-i="${i}" data-o="unit" value="${esc(p.unit || '')}" placeholder="unit"><input class="cxdo cxsm" type="number" step="any" data-i="${i}" data-o="step" value="${p.step ?? 1}" title="Step for + and −" aria-label="Step">`)
      + (p.kind === 'rating' ? '' : `<select class="cxdo" data-i="${i}" data-o="goalsrc" aria-label="Goal"><option value="">No goal</option><option value="fixed"${!p.goalProp && p.goal != null ? ' selected' : ''}>Goal: a number</option>${nums.map(x => `<option value="p:${esc(x.id)}"${p.goalProp === x.id ? ' selected' : ''}>Goal: ${esc(cxPropLabel(x))}</option>`).join('')}</select>${!p.goalProp && p.goal != null ? `<input class="cxdo cxsm" type="number" step="any" data-i="${i}" data-o="goal" value="${p.goal}" aria-label="Goal">` : ''}`)
      + `<label title="Log it from the side panel of a daily note"><input type="checkbox" class="cxdo" data-i="${i}" data-o="daily"${p.daily ? ' checked' : ''}> in daily notes</label></span>`
    : '<span class="muted small">—</span>';
  const rows = d.props.map((p, i) => `<tr data-i="${i}"><td class="cxmv"><button class="cxup" data-i="${i}" aria-label="Move up"${i ? '' : ' disabled'}>↑</button><button class="cxdn" data-i="${i}" aria-label="Move down"${i < d.props.length - 1 ? '' : ' disabled'}>↓</button></td>
    <td><input class="cxdo cxpn" data-i="${i}" data-o="name" value="${esc(p.name || '')}" placeholder="Property name" aria-label="Property name"></td>
    <td><select class="cxdo" data-i="${i}" data-o="type" aria-label="Type">${typeOpts(p.type)}</select></td><td class="cxopts">${opts(p, i)}</td>
    <td class="c"><input type="checkbox" class="cxdo" data-i="${i}" data-o="required"${p.required ? ' checked' : ''} aria-label="Required"></td>
    <td class="c"><input type="checkbox" class="cxdo" data-i="${i}" data-o="ask"${p.ask !== false ? ' checked' : ''} aria-label="Ask when adding"></td>
    <td><button class="cxprm" data-i="${i}" aria-label="Remove property" title="Remove">×</button></td></tr>`).join('');
  const t = d.title, sample = Object.fromEntries(d.props.map(p => [p.id, cxPropLabel(p)]));
  const preview = t.parts.length ? t.parts.map(x => x.t || sample[x.p] || '').filter(Boolean).join(t.sep) : '';
  const firstEntry = old && [...customs.values()].find(o => o.def === old.id);
  const draftDef = () => ({ ...OD.cleanDef({ ...d, page: d.page }), id: old?.id || 'new', name: d.name || 'New object' });
  const real = firstEntry && t.mode === 'pattern' ? OD.buildTitle(OD.cleanDef(d), firstEntry.v || {}, cxRefName) : '';
  const small = d.props.filter(p => !OD.BIG.has(p.type));
  const titleBox = `<div class="cxseg" role="radiogroup"><button class="cxtm${t.mode !== 'pattern' ? ' on' : ''}" data-m="typed">Typed by hand</button><button class="cxtm${t.mode === 'pattern' ? ' on' : ''}" data-m="pattern">Built from properties</button></div>`
    + (t.mode === 'pattern' ? `<p class="hint">Click properties to add them, in order. Empty ones are left out with their separator.</p>
      <div class="cxtok">${t.parts.map((x, i) => `<span class="cxtk${x.t ? ' txt' : ''}">${i ? '<button class="cxtl" data-i="' + i + '" aria-label="Move left">‹</button>' : ''}${esc(x.t ? '“' + x.t + '”' : sample[x.p] || '?')}<button class="cxtx" data-i="${i}" aria-label="Remove">×</button></span>`).join(`<span class="cxsep">${esc(t.sep.trim() || '␣')}</span>`) || '<span class="hint">No parts yet</span>'}</div>
      <div class="cxadd">${small.map(p => `<button class="cxta" data-p="${esc(p.id)}">+ ${esc(cxPropLabel(p))}</button>`).join('')}<span class="cxtt"><input class="cxttin" placeholder="Fixed text" maxlength="60"><button class="cxttadd">+ Text</button></span></div>
      <div class="cxseps"><span>Separator</span>${OD.SEPS.map(s => `<button class="cxsp${t.sep === s ? ' on' : ''}" data-s="${esc(s)}">${s === ' ' ? 'space' : esc(s.trim())}</button>`).join('')}<input class="cxspin" value="${esc(OD.SEPS.includes(t.sep) ? '' : t.sep)}" placeholder="custom" maxlength="8" aria-label="Custom separator"></div>
      <div class="cxprev"><small>Preview</small><b>${esc(preview || '—')}</b>${real ? `<small>First ${esc(cxLower(d) || 'entry')}: ${esc(real)}</small>` : ''}</div>
      <label class="cxopt"><input type="checkbox" class="cxto" data-o="override"${t.override ? ' checked' : ''}> Allow typing a title by hand instead</label>
      <label class="cxopt">Shorten to <input type="number" class="cxto cxmax" data-o="max" min="10" max="200" value="${t.max || ''}" placeholder="—"> characters</label>` : '<p class="hint">Each entry gets the name you type when you add it.</p>');
  const groupable = d.props.filter(p => p.type === 'select' || p.type === 'checkbox');
  const hasImg = d.props.some(p => p.type === 'image');
  const pg = d.page || OD.defaultPage(d);
  const placed = new Set([...pg.main, ...pg.side].map(b => b.prop).filter(Boolean));
  const unplaced = d.props.filter(p => ['longtext', 'items', 'log', 'files'].includes(p.type) && !placed.has(p.id));
  const start = old ? '' : `<section class="psec wide cxstart"><h3>Start from</h3><div class="cxtpls"><button class="cxtpl${!Q.cxFrom ? ' on' : ''}" data-t="">Blank</button>${OD.TEMPLATES.map((x, i) => `<button class="cxtpl${Q.cxFrom === 't' + i ? ' on' : ''}" data-t="t${i}">${esc(x.icon)} ${esc(x.name)}</button>`).join('')}${cxDefs().map(x => `<button class="cxtpl${Q.cxFrom === 'c' + x.id ? ' on' : ''}" data-t="c${esc(x.id)}">Copy of ${esc(x.name)}</button>`).join('')}<button class="cximp">Import a file…</button></div>${cxDefs().some(x => x.archived) ? `<p class="hint cxhidden">Hidden from the sidebar: ${cxDefs().filter(x => x.archived).map(x => `<button class="chip" data-p="@objdef/${esc(x.id)}">${esc(x.name)}</button>`).join(' ')}</p>` : ''}</section>`;
  Q.obj.innerHTML = `<div class="cxed">
    <div class="ohead"><span class="cxedi">${cxIcon({ ...d, name: d.name || '?' }, 'big')}</span><div class="otitle"><p class="cxcrumb"><button class="crumbln" data-p="@settings">Settings</button> › Objects › ${old ? 'Edit object' : 'New object'}</p><h1>${esc(d.name || 'New object')}</h1></div>
      ${old ? `<button class="cxexp" title="Download this object's set-up (not its entries) to use in another workspace">Export</button><button class="cxarch">${d.archived ? 'Show in sidebar' : 'Hide from sidebar'}</button><button class="cxdeldef">Delete object</button>` : ''}<button class="pcancel cxdcancel">Cancel</button><button class="primary cxdsave">${old ? 'Save' : 'Create object'}</button></div>
    <div class="cxgrid">${start}
      <section class="psec"><h3>Basics</h3>
        <label class="cxl">Name (plural)<input class="cxdb" data-b="name" value="${esc(d.name)}" placeholder="Cases" maxlength="60"></label>
        <label class="cxl">One of them is called a<input class="cxdb" data-b="singular" value="${esc(d.singular)}" placeholder="${esc((d.name || 'Cases').replace(/s$/i, ''))}" maxlength="60"></label>
        <label class="cxl">Description<textarea class="cxdb" data-b="description" rows="2" placeholder="What these are for (optional)">${esc(d.description)}</textarea></label>
        <div class="cxl">Icon<div class="cxicons">${CX_ICONS.map(ic => `<button class="cxic${d.icon === ic ? ' on' : ''}" data-ic="${ic}">${ic}</button>`).join('')}<input class="cxdb cxicin" data-b="icon" value="${esc(CX_ICONS.includes(d.icon) ? '' : d.icon)}" placeholder="or type one" maxlength="4" aria-label="Icon"></div></div>
        <div class="cxl">Color<div class="cxswatches">${OD.COLORS.map(c => `<button class="cxswatch${d.color === c ? ' on' : ''}" data-c="${c}" style="--tc:var(--t-${c})" aria-label="${c}"></button>`).join('')}</div></div>
      </section>
      <section class="psec"><h3>When adding a new ${esc((d.singular || d.name.replace(/s$/i, '') || 'one').toLowerCase())}</h3>
        <label class="cxradio"><input type="radio" name="cxentry-${esc(Q.active)}" class="cxent" value="form"${d.entry !== 'name' ? ' checked' : ''}><span><b>Show the entry form</b><small>Asks for the properties ticked under “Ask”. Used by /${esc(OD.keyOf(d.singular || d.name) || 'name')} in notes, [[ → New, and the New button.</small></span></label>
        <label class="cxradio"><input type="radio" name="cxentry-${esc(Q.active)}" class="cxent" value="name"${d.entry === 'name' ? ' checked' : ''}><span><b>Create by name only</b><small>From a note, it is saved straight away; fill in the rest on its page.</small></span></label>
        <h3 class="cxh3b">List page</h3>
        <div class="cxseg">${['cards', 'table', 'board', 'gallery'].map(x => `<button class="cxlv${d.list.view === x ? ' on' : ''}" data-v="${x}"${(x === 'board' && !groupable.length) || (x === 'gallery' && !hasImg) ? ' disabled title="' + (x === 'board' ? 'Needs a Select or Checkbox property' : 'Needs a Picture property') + '"' : ''}>${CX_VIEWS[x]}</button>`).join('')}</div>
        ${groupable.length ? `<label class="cxl">Kanban columns<select class="cxgroup"><option value="">Automatic${cxDefaultGroup(d) ? ` (${esc(cxPropLabel(cxDefaultGroup(d)))})` : ''}</option>${groupable.map(p => `<option value="${esc(p.id)}"${d.list.group === p.id ? ' selected' : ''}>${esc(cxPropLabel(p))}</option>`).join('')}</select></label>` : ''}
        <div class="cxlf">${small.length ? `<small>Show on cards and in the table</small>${small.map(p => `<label><input type="checkbox" class="cxlfc" data-p="${esc(p.id)}"${d.list.fields.includes(p.id) ? ' checked' : ''}> ${esc(cxPropLabel(p))}</label>`).join('')}` : ''}</div>
        <label class="cxl">Sort by<select class="cxsort"><option value="mtime"${d.list.sort === 'mtime' ? ' selected' : ''}>Last changed</option><option value="name"${d.list.sort === 'name' ? ' selected' : ''}>Name</option>${small.map(p => `<option value="${esc(p.id)}"${d.list.sort === p.id ? ' selected' : ''}>${esc(cxPropLabel(p))}</option>`).join('')}</select></label>
        <label class="cxopt"><input type="checkbox" class="cxdesc"${d.list.desc !== false ? ' checked' : ''}> Newest / highest first</label>
        <h3 class="cxh3b">Tasks</h3>
        <label class="cxopt"><input type="checkbox" class="cxtasks"${d.tasks !== false ? ' checked' : ''}> Show tasks written in its entries on the Tasks page</label>
        <small class="muted cxtaskhint">Any <code>- [ ]</code> line in a Text block, Callout or Rich text property. Tick them off from either place.</small>
      </section>
      <section class="psec wide"><h3>Properties</h3>
        ${d.props.length ? `<div class="ltable-wrap"><table class="ltable cxptable"><thead><tr><th></th><th>Property</th><th>Type</th><th>Options</th><th class="c">Required</th><th class="c" title="Ask for it in the entry form">Ask</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="hint">No properties yet. A Case might have Case #, Customer (a relation to People), Status and Notes.</p>'}
        <p><button class="cxpadd"><svg><use href="#i-plus"/></svg>Add property</button>${n ? `<small class="muted cxwarn"> You have ${plural(n, cxLower(old))} already. Removing a property hides its values; changing a type keeps only values that fit.</small>` : ''}</p>
      </section>
      <section class="psec wide"><h3>Title</h3>${titleBox}</section>
      <section class="psec wide cxlayout"><h3>Page layout ${d.page ? '<button class="cxlreset">Reset to default</button>' : '<small>default</small>'}</h3>
        <p class="hint">Drag blocks to arrange the page. Put some in the side column to get two columns (phones show one).</p>
        <div class="cxlcols">${['main', 'side'].map(c => `<div class="cxlcol" data-col="${c}"><h4>${c === 'main' ? 'Main column' : 'Side column'}</h4><ul class="cxlist" data-col="${c}">${cxLayoutRows(Q, d, c)}</ul>${pg[c].length ? '' : '<p class="hint cxlempty">Drop blocks here</p>'}<select class="cxladd" data-col="${c}" aria-label="Add a block"><option value="">+ Add a block…</option>${cxAddBlockOpts(d)}</select></div>`).join('')}</div>
        ${unplaced.length ? `<p class="hint">Not on the page: ${unplaced.map(p => esc(cxPropLabel(p))).join(', ')}. Add them with “Add a block”.</p>` : ''}
        ${firstEntry ? `<h4 class="cxprevh">Preview with ${esc(firstEntry.name)}</h4><div class="cxpreview" inert>${cxPageHtml(firstEntry, draftDef())}</div>` : ''}
      </section>
    </div></div>`;
  restoreTyping(Q, keep);
  Q.obj.scrollTop = scroll;
}
function cxDraftFromDom(Q) { return Q.cxd; }
async function saveDef(Q) {
  const d = Q.cxd, id = defEditId(Q.active), old = id === 'new' ? null : defs.get(id);
  const name = (d.name || '').replace(/\s+/g, ' ').trim();
  if (!name) { toast('Give the object a name, like Cases or Books.'); return Q.obj.querySelector('[data-b=name]')?.focus(); }
  if (/[\[\]|#^]/.test(name)) { toast('A name cannot contain [ ] | # or ^.'); return Q.obj.querySelector('[data-b=name]')?.focus(); }
  const key = OD.keyOf(d.singular || name.replace(/s$/i, '') || name);
  if (!key) { toast('Give the object a name with some letters or numbers in it.'); return; }
  if (!(old && old.key === key && OD.keyOf(old.name) === OD.keyOf(name)) && (OD.RESERVED.has(key) || OD.RESERVED.has(OD.keyOf(name)))) { toast(`${name} is already a built-in object. Pick another name.`); return; }
  if (cxDefs().some(x => x.id !== old?.id && (x.key === key || x.name.toLowerCase() === name.toLowerCase()))) { toast(`There is already an object called ${name}.`); return; }
  const blank = d.props.findIndex(p => !(p.name || '').trim());
  if (blank >= 0) { toast('Give every property a name.'); return Q.obj.querySelector(`.cxpn[data-i="${blank}"]`)?.focus(); }
  if (d.title.mode === 'pattern' && !d.title.parts.length) d.title.mode = 'typed';
  if (d.list.view === 'board' && !cxGroupOf(d)) d.list.view = 'cards';
  const o = { ...OD.cleanDef({ ...d, key, singular: (d.singular || '').trim() || name.replace(/s$/i, '') || name }), type: 'objdef', id: old?.id, base: old?.mtime, name };
  let saved;
  try { saved = await api.saveObject(o); }
  catch (e) { if (e.message === 'conflict' && e.remote) { defs.set(e.remote.id, e.remote); Q.cxd = null; paintPane(Q); return toast('This object was changed somewhere else, so that version is shown. Make your change again.'); } return toast('Could not save: ' + e.message); }
  defs.set(saved.id, saved); cxSyncQuick();
  const np = cxListPath(saved.id);
  Q.cxd = null; Q.cxFrom = null;
  Q.tabs = Q.tabs.map(x => (x === Q.active ? np : x)); Q.active = np; Q.edit = false;
  invalidate();
  for (const R of panes) { renderTabs(R); if (isObj(R.active) && !R.edit) paintPane(R); }
  focusPane(Q, true); renderSide();
  toast(old ? 'Saved.' : `Added ${saved.name}. Use + New, or /${OD.keyOf(saved.singular)} in any note.`);
}
async function deleteDef(Q) {
  const d = cxDef(defEditId(Q.active)); if (!d) return;
  const n = [...customs.values()].filter(o => o.def === d.id).length;
  if (n) return toast(`Delete its ${plural(n, cxLower(d), d.name.toLowerCase())} first, or use Hide from sidebar.`);
  if (!confirm(`Delete the ${d.name} object?`)) return;
  try { await api.removeObject(d.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  defs.delete(d.id); cxSyncQuick(); Q.cxd = null;
  const here = Q.active;
  for (const R of [...panes]) { closeTab(R, here); closeTab(R, cxListPath(d.id)); }
  if (!P.active) open('@daily');
  for (const R of panes) paintPane(R);
  renderSide(); toast(`Deleted ${d.name}.`);
}
function cxExport(d) {
  const { id, key, created, mtime, type, ...rest } = d;
  const blob = new Blob([JSON.stringify({ cortexuiObject: 1, ...rest }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${d.name}.cortexui-object.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function cxImport(Q) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
  const f = await new Promise(r => { i.onchange = () => r(i.files[0]); i.click(); }); if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!j || typeof j !== 'object' || !Array.isArray(j.props)) throw new Error('not an object file');
    // Relations to custom objects that are not in this workspace point at People instead.
    for (const p of j.props) if (p?.type === 'relation' && String(p.target || '').startsWith('x:') && !defs.has(p.target.slice(2))) p.target = 'person';
    Q.cxd = cxDraftFrom(j); cxFreeName(Q.cxd); Q.cxFrom = 'file'; paintPane(Q); toast(`Read ${j.name || 'the object'}. Check it over, then Create object.`);
  } catch (e) { toast('That file is not a CortexUI object: ' + e.message); }
}
// A template's or file's name may already be taken (a second Books): number it, for you to change.
function cxFreeName(d) {
  const taken = n => cxDefs().some(x => x.name.toLowerCase() === n.toLowerCase());
  if (!d.name || !taken(d.name)) return;
  let k = 2; while (taken(`${d.name} ${k}`)) k++;
  d.name += ' ' + k; d.singular = d.singular ? d.singular + ' ' + k : '';
}
const cxTplDefaults = kind => (kind === 'heading' ? { text: 'Heading', level: 2 } : kind === 'note' ? { md: '' } : kind === 'callout' ? { tone: 'info', md: '' } : kind === 'table' ? { cols: ['Date', 'Notes'], rows: [['', ''], ['', ''], ['', '']] } : {});
// Moves for the page layout: the draft's page, made real the first time it is changed.
function cxLayoutEdit(Q, fn) { const d = Q.cxd; d.page = structuredClone(d.page || OD.defaultPage(d)); fn(d.page); }
function wireCustom(Q) {
  const on = () => defEditId(Q.active) || cxListId(Q.active) || customId(Q.active);
  Q.obj.addEventListener('click', e => {
    if (!on()) return;
    const b = e.target.closest('button'), ed = defEditId(Q.active) && Q.cxd;
    if (customId(Q.active)) {
      const o = customs.get(customId(Q.active)), d = cxOf(o);
      if (b?.classList.contains('cxedit')) { e.stopImmediatePropagation(); return cxForm(d, o); }
      if (b?.classList.contains('cxlg')) { e.stopImmediatePropagation(); return cxLogSet(b); }
      if (b?.classList.contains('cxitx')) { e.stopImmediatePropagation(); const sec = b.closest('[data-prop]'), iid = b.closest('.cxit').dataset.iid; return cxPatch(o.id, v => { v[sec.dataset.prop] = (v[sec.dataset.prop] || []).filter(x => x.id !== iid); }); }
      if (e.target.classList.contains('cxitc')) { e.stopImmediatePropagation(); const sec = e.target.closest('[data-prop]'), iid = e.target.closest('.cxit').dataset.iid, done = e.target.checked; return cxPatch(o.id, v => { const x = (v[sec.dataset.prop] || []).find(y => y.id === iid); if (x) { if (done) x.done = true; else delete x.done; } }); }
      const box = e.target.matches?.('.cxed input[type=checkbox][data-i]') && e.target;
      if (box && o && d) {
        e.stopImmediatePropagation(); e.preventDefault();
        const key = box.closest('.cxed').dataset.ed, text = cxSrcText(o, d, key, o.v || {}, o.b || {}), t = parseTasks(customPath(o.id), text).find(x => x.ord === +box.dataset.i);
        if (t) { t.cx = { id: o.id, key }; cxEditTasks([t], l => lineWithStatus(l, isOpenT(t) ? 'done' : 'todo')); }
        return;
      }
      const ed = !e.target.closest('a, button, [data-p], input, textarea') && e.target.closest('.cxed');
      if (ed && o && d) { e.stopImmediatePropagation(); if (getSelection()?.toString()) return; return cxEdOpen(Q, ed.dataset.ed); }
      if (b?.classList.contains('cxtadd') || b?.classList.contains('cxtrm')) {
        e.stopImmediatePropagation();
        const tb = Q.obj.querySelector(`.cxtab[data-tb="${b.dataset.tb}"]`), rows = cxTableRead(tb), n = tb.querySelectorAll('thead th').length - 1;
        if (b.classList.contains('cxtrm')) { rows.splice(+b.dataset.r, 1); return cxTableSave(Q, b.dataset.tb, rows); }
        rows.push(Array(n).fill('')); return cxTableSave(Q, b.dataset.tb, rows, { tb: b.dataset.tb, r: rows.length - 1, c: 0 });
      }
      const f = !e.target.closest('a, button, input, .cxitems, .cxlog') && e.target.closest('[data-edit]');
      if (f && o && d) { e.stopImmediatePropagation(); return cxForm(d, o, { focus: f.dataset.edit }); }
    }
    if (!b) return;
    if (cxListId(Q.active)) {
      const d = cxDef(cxListId(Q.active));
      if (b.classList.contains('cxnew')) { e.stopImmediatePropagation(); return cxForm(d, null); }
      if (b.classList.contains('cxsetup')) { e.stopImmediatePropagation(); return open('@objdef/' + d.id); }
      if (b.classList.contains('cxsortb')) { e.stopImmediatePropagation(); const k = b.dataset.k, cur = Q.cxSort?.def === d.id ? Q.cxSort : { k: d.list.sort, desc: d.list.desc }; Q.cxSort = { def: d.id, k, desc: cur.k === k ? !cur.desc : k === 'mtime' }; return paintPane(Q); }
      if (b.classList.contains('cxvw')) { e.stopImmediatePropagation(); Q.cxView = b.dataset.v; return paintPane(Q); }
    }
    if (!ed) return;
    const d = Q.cxd, i = +b.dataset.i;
    const redraw = () => { e.stopImmediatePropagation(); paintPane(Q); };
    if (b.classList.contains('cxdsave')) { e.stopImmediatePropagation(); return saveDef(Q); }
    if (b.classList.contains('cxdcancel')) { e.stopImmediatePropagation(); Q.cxd = null; Q.cxFrom = null; const id = defEditId(Q.active); if (id !== 'new') return setActive(Q, cxListPath(id)); return closeTab(Q, Q.active); }
    if (b.classList.contains('cxdeldef')) { e.stopImmediatePropagation(); return deleteDef(Q); }
    if (b.classList.contains('cxexp')) { e.stopImmediatePropagation(); return cxExport({ ...cxDef(defEditId(Q.active)) }); }
    if (b.classList.contains('cxarch')) { d.archived = !d.archived; return redraw(); }
    if (b.classList.contains('cximp')) { e.stopImmediatePropagation(); return cxImport(Q); }
    if (b.classList.contains('cxtpl')) {
      const t = b.dataset.t; Q.cxFrom = t || null;
      Q.cxd = !t ? cxBlankDef() : t[0] === 't' ? cxDraftFrom(structuredClone(OD.TEMPLATES[+t.slice(1)])) : (x => { const c = cxDraftFrom(structuredClone(x)); c.name = x.name + ' copy'; c.singular = ''; return c; })(cxDef(t.slice(1)));
      cxFreeName(Q.cxd);
      return redraw();
    }
    if (b.classList.contains('cxpadd')) { d.props.push({ id: OD.newId(), name: '', type: 'text', required: false, ask: true }); redraw(); return Q.obj.querySelector('tbody tr:last-child .cxpn')?.focus(); }
    if (b.classList.contains('cxprm')) {
      const p = d.props.splice(i, 1)[0]; d.title.parts = d.title.parts.filter(x => x.p !== p.id); d.list.fields = d.list.fields.filter(x => x !== p.id);
      if (d.page) d.page = OD.cleanPage(d.page, d.props);
      return redraw();
    }
    if (b.classList.contains('cxup') || b.classList.contains('cxdn')) { const j = i + (b.classList.contains('cxup') ? -1 : 1); [d.props[i], d.props[j]] = [d.props[j], d.props[i]]; return redraw(); }
    if (b.classList.contains('cxic')) { d.icon = d.icon === b.dataset.ic ? '' : b.dataset.ic; return redraw(); }
    if (b.classList.contains('cxswatch')) { d.color = b.dataset.c; return redraw(); }
    if (b.classList.contains('cxtm')) { d.title.mode = b.dataset.m; if (d.title.mode === 'pattern' && !d.title.parts.length) d.title.parts = d.props.filter(p => p.required && !OD.BIG.has(p.type)).map(p => ({ p: p.id })); return redraw(); }
    if (b.classList.contains('cxta')) { d.title.parts.push({ p: b.dataset.p }); return redraw(); }
    if (b.classList.contains('cxttadd')) { const v2 = Q.obj.querySelector('.cxttin').value.trim(); if (v2) d.title.parts.push({ t: v2 }); return redraw(); }
    if (b.classList.contains('cxtx')) { d.title.parts.splice(i, 1); return redraw(); }
    if (b.classList.contains('cxtl')) { [d.title.parts[i - 1], d.title.parts[i]] = [d.title.parts[i], d.title.parts[i - 1]]; return redraw(); }
    if (b.classList.contains('cxsp')) { d.title.sep = b.dataset.s; return redraw(); }
    if (b.classList.contains('cxlv')) { d.list.view = b.dataset.v; return redraw(); }
    if (b.classList.contains('cxlreset')) { d.page = null; return redraw(); }
    const col = b.dataset.col;
    if (col && ['cxltcol', 'cxltrow', 'cxltdc', 'cxltdr'].some(c => b.classList.contains(c))) {
      cxLayoutEdit(Q, pg => {
        const x = pg[col].find(y => y.id === b.dataset.id); if (!x) return;
        x.cols ||= ['']; x.rows ||= [];
        if (b.classList.contains('cxltcol') && x.cols.length < 12) { x.cols.push(''); x.rows.forEach(r => r.push('')); }
        if (b.classList.contains('cxltrow')) x.rows.push(x.cols.map(() => ''));
        if (b.classList.contains('cxltdc') && x.cols.length > 1) { const c = +b.dataset.c; x.cols.splice(c, 1); x.rows.forEach(r => r.splice(c, 1)); }
        if (b.classList.contains('cxltdr')) x.rows.splice(+b.dataset.r, 1);
      });
      return redraw();
    }
    if (col && b.classList.contains('cxlrm')) { cxLayoutEdit(Q, pg => pg[col].splice(i, 1)); return redraw(); }
    if (col && (b.classList.contains('cxlup') || b.classList.contains('cxldn'))) { const j = i + (b.classList.contains('cxlup') ? -1 : 1); cxLayoutEdit(Q, pg => { [pg[col][i], pg[col][j]] = [pg[col][j], pg[col][i]]; }); return redraw(); }
    if (col && b.classList.contains('cxlmv')) { cxLayoutEdit(Q, pg => { const x = pg[col].splice(i, 1)[0]; pg[col === 'main' ? 'side' : 'main'].push(x); }); return redraw(); }
  }, true);
  // Items: type and press Enter to add; double-click one to change it.
  Q.obj.addEventListener('keydown', e => {
    if (customId(Q.active) && e.target.classList?.contains('cxedbox')) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return cxEdClose(Q, false); }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.target.tagName === 'INPUT')) { e.preventDefault(); e.stopPropagation(); return cxEdClose(Q, true); }
      e.stopPropagation(); return;
    }
    const td = customId(Q.active) && e.target.closest?.('.cxtab td[data-c]');
    if (td) {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const tr = td.parentElement, next = tr.nextElementSibling, c = td.dataset.c, tb = td.closest('.cxtab');
        if (next) { const n = next.querySelector(`td[data-c="${c}"]`); n.focus(); getSelection().selectAllChildren(n); getSelection().collapseToEnd(); return; }
        const rows = cxTableRead(tb); rows.push(rows[0] ? rows[0].map(() => '') : ['']);
        return cxTableSave(Q, tb.dataset.tb, rows, { tb: tb.dataset.tb, r: rows.length - 1, c });
      }
      return;
    }
    const t = e.target;
    if (customId(Q.active) && t.classList.contains('cxitadd') && e.key === 'Enter' && t.value.trim()) {
      e.preventDefault(); e.stopPropagation();
      const lines = t.value.split('\n').map(s => s.trim()).filter(Boolean), prop = t.dataset.prop; t.value = '';
      Q.cxFocus = `.cxitadd[data-prop="${prop}"]`;
      return cxPatch(customId(Q.active), v => { v[prop] = [...(v[prop] || []), ...lines.map(x => ({ id: OD.newId(), t: x }))]; }).then(() => Q.obj.querySelector(Q.cxFocus)?.focus());
    }
    if (customId(Q.active) && t.classList.contains('cxitedit') && (e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') return paintPane(Q);
      const sec = t.closest('[data-prop]'), iid = t.closest('.cxit').dataset.iid, val = t.value.trim();
      return cxPatch(customId(Q.active), v => { const l = v[sec.dataset.prop] || []; const x = l.find(y => y.id === iid); if (!x) return; if (val) x.t = val; else v[sec.dataset.prop] = l.filter(y => y !== x); });
    }
    if (customId(Q.active) && t.classList.contains('cxlgin') && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (t.value !== '') cxLogSet(t); return; }
    if (!defEditId(Q.active) || !Q.cxd) return;
    if (e.key === 'Enter' && t.classList.contains('cxttin')) { e.preventDefault(); Q.obj.querySelector('.cxttadd')?.click(); }
    else if (e.key === 'Enter' && t.classList.contains('cxpn')) { e.preventDefault(); Q.obj.querySelector('.cxpadd')?.click(); }
  }, true);
  Q.obj.addEventListener('dblclick', e => {
    const s = customId(Q.active) && e.target.closest('.cxitt'); if (!s) return;
    const li = s.closest('.cxit'); s.outerHTML = `<input class="cxitedit" value="${esc(s.textContent)}" maxlength="5000" aria-label="Change item">`;
    const i = li.querySelector('.cxitedit'); i.focus(); i.select();
    i.addEventListener('blur', () => { if (i.isConnected) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  });
  // Drag: items within a list, cards between board columns, blocks in the page layout.
  let drag = null;
  Q.obj.addEventListener('dragstart', e => {
    const it = e.target.closest?.('.cxit'), card = e.target.closest?.('.cxboard .cxcard'), blk = e.target.closest?.('.cxlb');
    drag = it ? { k: 'item', id: it.dataset.iid, prop: it.closest('[data-prop]').dataset.prop } : card ? { k: 'card', id: card.dataset.oid } : blk && defEditId(Q.active) ? { k: 'block', col: blk.dataset.col, i: +blk.dataset.i } : null;
    if (!drag) return;
    e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', drag.id || 'block');
    (it || card || blk).classList.add('dragging');
  });
  Q.obj.addEventListener('dragend', () => { drag = null; Q.obj.querySelectorAll('.dragging,.dropb,.dropa,.dropin').forEach(x => x.classList.remove('dragging', 'dropb', 'dropa', 'dropin')); });
  const target = e => (drag?.k === 'item' ? e.target.closest('.cxit') : drag?.k === 'card' ? e.target.closest('.cxcol') : drag?.k === 'block' ? e.target.closest('.cxlb') || e.target.closest('.cxlcol') : null);
  Q.obj.addEventListener('dragover', e => {
    const t = target(e); if (!t) return; e.preventDefault();
    Q.obj.querySelectorAll('.dropb,.dropa,.dropin').forEach(x => x.classList.remove('dropb', 'dropa', 'dropin'));
    if (t.classList.contains('cxcol') || t.classList.contains('cxlcol')) t.classList.add('dropin');
    else { const r = t.getBoundingClientRect(); t.classList.add(e.clientY < r.top + r.height / 2 ? 'dropb' : 'dropa'); }
  });
  Q.obj.addEventListener('drop', e => {
    const t = target(e), dr = drag; if (!t || !dr) return; e.preventDefault();
    const before = t.classList.contains('dropb');
    Q.obj.querySelectorAll('.dropb,.dropa,.dropin').forEach(x => x.classList.remove('dropb', 'dropa', 'dropin'));
    if (dr.k === 'item') {
      const to = t.dataset.iid; if (to === dr.id) return;
      return cxPatch(customId(Q.active), v => { const l = v[dr.prop] || [], a = l.findIndex(x => x.id === dr.id); if (a < 0) return; const [x] = l.splice(a, 1); let j = l.findIndex(y => y.id === to); if (!before) j++; l.splice(j, 0, x); });
    }
    if (dr.k === 'card') {
      const g = Q.obj.querySelector('.cxboard').dataset.g, val = t.dataset.val;
      return cxPatch(dr.id, (v, d) => { const p = d.props.find(x => x.id === g); if (!p) return; if (!val) delete v[g]; else v[g] = p.type === 'checkbox' ? true : val; });
    }
    if (dr.k === 'block') {
      const col = t.dataset.col, at = t.classList.contains('cxlb') ? +t.dataset.i + (before ? 0 : 1) : null;
      cxLayoutEdit(Q, pg => { const [x] = pg[dr.col].splice(dr.i, 1); let j = at ?? pg[col].length; if (col === dr.col && at != null && dr.i < at) j--; pg[col].splice(j, 0, x); });
      paintPane(Q);
    }
  });
  Q.obj.addEventListener('focusout', e => {
    if (!customId(Q.active)) return;
    if (e.target.classList?.contains('cxedbox')) { const key = e.target.dataset.ed; setTimeout(() => { if (cxDraft?.key === key && !Q.obj.contains(document.activeElement) || (cxDraft?.key === key && !document.activeElement?.classList.contains('cxedbox'))) cxEdClose(Q, true); }, 0); return; }
    const tb = e.target.closest?.('.cxtab'); if (!tb || !tb.isConnected || Q.cxTbBusy) return; // a redraw took it away: the save that redrew has the rows
    if (e.relatedTarget && tb.contains(e.relatedTarget)) return; // still in the table: save when you leave it
    const o = customs.get(customId(Q.active)), d = cxOf(o), b = d && cxEdBlock(d, tb.dataset.tb); if (!b) return;
    const rows = cxTableRead(tb);
    if (JSON.stringify(rows) !== JSON.stringify(cxTableData(o, b).rows)) cxTableSave(Q, tb.dataset.tb, rows);
  });
  Q.obj.addEventListener('input', e => {
    if (e.target.classList?.contains('cxedbox') && cxDraft) { cxDraft.val = e.target.value; cxGrow(e.target); return; }
    const d = defEditId(Q.active) && Q.cxd, t = e.target; if (!d) return;
    if (t.classList.contains('cxdb')) { d[t.dataset.b] = t.value; if (t.dataset.b === 'name') { const h = Q.obj.querySelector('.otitle h1'); if (h) h.textContent = t.value || 'New object'; } if (t.dataset.b === 'icon') { d.icon = t.value.trim(); } return; }
    if (t.classList.contains('cxlt')) { cxLayoutEdit(Q, pg => { const b = pg[t.dataset.col].find(x => x.id === t.dataset.id); if (b) b.title = t.value; }); return; }
    if (t.classList.contains('cxltp') && t.tagName !== 'SELECT') { cxLayoutEdit(Q, pg => { const b = pg[t.dataset.col].find(x => x.id === t.dataset.id); if (b) b[t.dataset.f] = t.value; }); return; }
    if (t.classList.contains('cxltc')) {
      cxLayoutEdit(Q, pg => {
        const b = pg[t.dataset.col].find(x => x.id === t.dataset.id); if (!b) return;
        const r = +t.dataset.r, c = +t.dataset.c; b.cols ||= ['']; b.rows ||= [];
        if (r < 0) b.cols[c] = t.value; else { b.rows[r] ||= b.cols.map(() => ''); b.rows[r][c] = t.value; }
      });
      return;
    }
    if (t.classList.contains('cxdo') && t.type !== 'checkbox' && t.tagName !== 'SELECT') {
      const p = d.props[+t.dataset.i]; if (!p) return;
      if (t.dataset.o === 'choices') p.choices = t.value.split(',').map(s => s.trim()).filter(Boolean);
      else if (t.dataset.o === 'max') p.max = +t.value || 5;
      else if (t.dataset.o === 'step' || t.dataset.o === 'goal') p[t.dataset.o] = t.value === '' ? null : Number(t.value);
      else p[t.dataset.o] = t.value;
      return;
    }
    if (t.classList.contains('cxspin')) { if (t.value) { d.title.sep = t.value; Q.obj.querySelectorAll('.cxsp').forEach(x => x.classList.remove('on')); } return; }
    if (t.classList.contains('cxmax')) { d.title.max = +t.value || 0; }
  });
  Q.obj.addEventListener('change', e => {
    if (cxListId(Q.active) && e.target.classList.contains('cxgbys')) { const d0 = cxDef(cxListId(Q.active)); if (d0) cxSetList(d0, { group: e.target.value }); return; }
    const d = defEditId(Q.active) && Q.cxd, t = e.target; if (!d) return;
    // A change can fire while the page is being redrawn (the box loses focus), so redraw a moment later.
    const redraw = () => setTimeout(() => { if (Q.cxd === d) paintPane(Q); });
    if (t.classList.contains('cxdo') && (t.type === 'checkbox' || t.tagName === 'SELECT')) {
      const p = d.props[+t.dataset.i]; if (!p) return;
      if (t.dataset.o === 'goalsrc') { if (t.value.startsWith('p:')) { p.goalProp = t.value.slice(2); p.goal = null; } else { p.goalProp = ''; p.goal = t.value === 'fixed' ? p.goal ?? 100 : null; } return redraw(); }
      if (t.type === 'checkbox') p[t.dataset.o] = t.checked; else p[t.dataset.o] = t.value;
      if (t.dataset.o === 'type') {
        if (p.type === 'relation') p.target ||= 'person';
        if (p.type === 'log') { p.kind ||= 'amount'; p.step ??= 1; }
        if (OD.BIG.has(p.type)) { d.title.parts = d.title.parts.filter(x => x.p !== p.id); d.list.fields = d.list.fields.filter(x => x !== p.id); }
        if (d.page) { d.page = OD.cleanPage(d.page, d.props); const k = { longtext: 'text', items: 'items', log: 'log', files: 'gallery' }[p.type]; if (k) d.page.main.unshift({ id: OD.newId(), kind: k, prop: p.id }); }
      }
      return redraw();
    }
    if (t.classList.contains('cxladd')) {
      if (!t.value) return; const [kind, prop] = t.value.split('\u0001');
      cxLayoutEdit(Q, pg => pg[t.dataset.col].push({ id: OD.newId(), kind, ...(prop ? { prop } : {}), ...(kind === 'props' ? { props: [] } : {}), ...cxTplDefaults(kind) }));
      return redraw();
    }
    if (t.classList.contains('cxltp') && t.tagName === 'SELECT') { cxLayoutEdit(Q, pg => { const b = pg[t.dataset.col].find(x => x.id === t.dataset.id); if (b) b[t.dataset.f] = t.dataset.f === 'level' ? +t.value : t.value; }); return redraw(); }
    if (t.classList.contains('cxlw')) {
      const [p, raw] = t.value ? t.value.split('\u0001') : [];
      cxLayoutEdit(Q, pg => { const b = pg[t.dataset.col].find(x => x.id === t.dataset.id); if (!b) return; if (!p) delete b.when; else { const pp = d.props.find(x => x.id === p); b.when = { p, eq: pp?.type === 'checkbox' ? raw === 'true' : raw }; } });
      return redraw();
    }
    if (t.classList.contains('cxlpc')) {
      cxLayoutEdit(Q, pg => { const b = pg[t.dataset.col].find(x => x.id === t.dataset.id); if (!b) return; const all = d.props.filter(p => !OD.BIG.has(p.type)).map(p => p.id); const l = new Set(b.props?.length ? b.props : all); t.checked ? l.add(t.dataset.p) : l.delete(t.dataset.p); b.props = all.filter(x => l.has(x)); if (b.props.length === all.length) b.props = []; });
      return;
    }
    if (t.classList.contains('cxdo') || t.classList.contains('cxspin') || t.classList.contains('cxdb') || t.classList.contains('cxlt')) { if (t.classList.contains('cxdb') && t.dataset.b === 'icon') return redraw(); if (t.classList.contains('cxpn') || t.classList.contains('cxspin') || t.classList.contains('cxlt')) return redraw(); return; }
    if (t.classList.contains('cxto')) { if (t.type === 'checkbox') d.title[t.dataset.o] = t.checked; return; }
    if (t.classList.contains('cxent')) { d.entry = t.value; return; }
    if (t.classList.contains('cxlfc')) { const l = new Set(d.list.fields); t.checked ? l.add(t.dataset.p) : l.delete(t.dataset.p); d.list.fields = d.props.map(p => p.id).filter(x => l.has(x)); return; }
    if (t.classList.contains('cxsort')) { d.list.sort = t.value; return; }
    if (t.classList.contains('cxdesc')) { d.list.desc = t.checked; return; }
    if (t.classList.contains('cxtasks')) { d.tasks = t.checked; return; }
    if (t.classList.contains('cxgroup')) { d.list.group = t.value; return; }
  });
}
// The Logs section of a daily note's side panel.
{
  const box = $('#cxLog');
  box?.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('cxlg')) return cxLogSet(b);
    if (b.dataset.p) return open(b.dataset.p, e.ctrlKey || e.metaKey ? { newTab: true } : {});
  });
  box?.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('cxlgin') && e.target.value !== '') { e.preventDefault(); cxLogSet(e.target); } });
}
// The CSS class a link to p gets, so links to people and places stand out from links to notes.
const objCls = p => (personId(p) ? 'person' : placeId(p) ? 'place' : linkId(p) ? 'link' : trackerId(p) ? 'tracker' : listId(p) ? 'list' : recipeId(p) ? 'recipe' : movieId(p) ? 'movie' : bookId(p) ? 'book' : areaId(p) ? 'area' : customId(p) ? 'custom' : '');
// What a [[link]] shows: an explicit |alias wins, then a person's nickname, then the name as written.
const wlName = (r, t) => (personId(r) && (people.get(personId(r))?.nickname || '').trim()) || t;
const wlText = (r, t, alias, sub) => alias || (sub ? `${wlName(r, t)} › ${sub}` : wlName(r, t));
const reRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ago = t => { if (!t) return ''; const s = (Date.now() - t) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return new Date(t).toLocaleDateString(); };
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

const WL = /(!?)\[\[([^\[\]\n|#^]+)([#^][^\[\]\n|]*)?(?:\|([^\[\]\n]*))?\]\]/g;
const MDLINK = /\]\(([^)\s]+\.md)\)/gi;
const TAG = /(^|\s)#([\p{L}\p{N}_\/-]*[\p{L}_\/-][\p{L}\p{N}_\/-]*)/gu;
const IMG = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
const isFile = t => /\.[a-z0-9]{2,5}$/i.test(t) && !/\.md$/i.test(t);
const stripCode = s => s.replace(/```[\s\S]*?(```|$)/g, '').replace(/`[^`\n]*`/g, '');

// ---------- state ----------
let notes = new Map();   // path -> {path, body, mtime, base}
let files = [];          // attachment paths (server mode)
let fileInfo = new Map(); // path -> {path, mime, size, created}: what the Files page and attachment cards show
const setFileInfo = l => { if (Array.isArray(l)) fileInfo = new Map(l.map(f => [f.path, f])); };
let people = new Map();  // id -> person object
let places = new Map();  // id -> place object
let links = new Map();   // id -> link object
let trackers = new Map(); // id -> tracker object
let lists = new Map();    // id -> list object
let recipes = new Map();  // id -> recipe object
let movies = new Map();   // id -> movie object
let books = new Map();    // id -> book object
let areas = new Map();    // id -> area object
let defs = new Map();     // id -> custom object type the user designed ('objdef')
let customs = new Map();  // id -> entry of a custom object type ('custom')
// The areas each note (day, page, atomic note) is filed under: { path: [area ids] }. Objects keep theirs in o.areas.
let noteAreas = {};
// Notes marked as favorites: { path: time marked }. Objects keep theirs in o.fav.
let noteFavs = {};
// Optional titles for daily notes, by date ("2026-12-12": "Moving day"). Kept per workspace as the daily-titles setting.
let dayTitles = {};
const dayTitle = p => (isDaily(p) && typeof dayTitles[p.slice(6)] === 'string' ? dayTitles[p.slice(6)] : '');
const objMap = type => (type === 'person' ? people : type === 'place' ? places : type === 'link' ? links : type === 'tracker' ? trackers : type === 'list' ? lists : type === 'recipe' ? recipes : type === 'movie' ? movies : type === 'book' ? books : type === 'area' ? areas : type === 'objdef' ? defs : type === 'custom' ? customs : null);
// The workspace this page works in; every request names it, and per-workspace settings are kept apart.
let WS = new URLSearchParams(location.search).get('ws') || LS.get('cortexui.ws', '');
const K = k => k + '.' + WS;
// What a tab path points at, and what to call it.
function exists(p) {
  if (p === '@settings' || p === '@ai') return true;
  if (p === '@people' || p === '@places' || p === '@links' || p === '@pages' || p === '@files' || p === '@daily' || isNewObj(p) || p === '@tasks' || p === '@trackers' || p === '@lists' || p === '@recipes' || p === '@movies' || p === '@books' || p === '@areas' || p === '@atomics' || p === '@highlights' || p === '@favorites') return true;
  if (areaId(p)) return areas.has(areaId(p));
  if (customId(p)) return customs.has(customId(p));
  if (cxListId(p)) return defs.has(cxListId(p));
  if (defEditId(p)) return defs.has(defEditId(p));
  if (listId(p)) return lists.has(listId(p));
  if (recipeId(p)) return recipes.has(recipeId(p));
  if (movieId(p)) return movies.has(movieId(p));
  if (bookId(p)) return books.has(bookId(p));
  if (linkId(p)) return links.has(linkId(p));
  if (trackerId(p)) return trackers.has(trackerId(p));
  if (personId(p)) return people.has(personId(p));
  if (placeId(p)) return places.has(placeId(p));
  return notes.has(p) || isDaily(p);
}
function labelOf(p, long) {
  if (p === '@settings') return 'Settings';
  if (p === '@ai') return 'AI';
  if (p === '@people') return 'People';
  if (p === '@tasks') return 'Tasks';
  if (p === '@places') return 'Places';
  if (p === '@pages') return 'Pages';
  if (p === '@links') return 'Links';
  if (p === '@files') return 'Files';
  if (p === '@daily') return 'Daily notes';
  if (p === '@trackers') return 'Trackers';
  if (p === '@lists') return 'Lists';
  if (p === '@recipes') return 'Recipes';
  if (p === '@movies') return 'Movies';
  if (p === '@books') return 'Books';
  if (p === '@areas') return 'Areas';
  if (p === '@favorites') return 'Favorites';
  if (p === '@atomics') return 'Atomic notes';
  if (areaId(p)) return areas.get(areaId(p))?.name || 'Area';
  if (customId(p)) return customs.get(customId(p))?.name || 'Entry';
  if (cxListId(p)) return defs.get(cxListId(p))?.name || 'Object';
  if (p === '@objdef/new') return 'New object';
  if (defEditId(p)) return 'Edit ' + (defs.get(defEditId(p))?.name || 'object');
  if (p === '@highlights') return 'Highlights';
  if (p === '@recipe/new') return 'New recipe';
  if (recipeId(p)) return recipes.get(recipeId(p))?.name || 'Recipe';
  if (p === '@movie/new') return 'New movie';
  if (movieId(p)) return movies.get(movieId(p))?.name || 'Movie';
  if (p === '@book/new') return 'New book';
  if (bookId(p)) return books.get(bookId(p))?.name || 'Book';
  if (listId(p)) return lists.get(listId(p))?.name || 'List';
  if (trackerId(p)) return trackers.get(trackerId(p))?.name || 'Tracker';
  if (p === '@link/new') return 'New link';
  if (linkId(p)) return links.get(linkId(p))?.name || 'Link';
  if (p === '@person/new') return 'New person';
  if (p === '@place/new') return 'New place';
  if (personId(p)) return people.get(personId(p))?.name || 'Person';
  if (placeId(p)) return places.get(placeId(p))?.name || 'Place';
  if (isDaily(p)) { const d = dayOf(p), t = dayTitle(p); return long ? dayName(d) : t ? `${t} · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : shortDate(d); }
  return nameOf(p);
}
const mtimeOf = p => notes.get(p)?.mtime || people.get(personId(p))?.mtime || places.get(placeId(p))?.mtime || links.get(linkId(p))?.mtime || trackers.get(trackerId(p))?.mtime || lists.get(listId(p))?.mtime || recipes.get(recipeId(p))?.mtime || movies.get(movieId(p))?.mtime || books.get(bookId(p))?.mtime || areas.get(areaId(p))?.mtime || 0;
// An empty day that was never written is kept in memory only, so browsing the calendar leaves no empty notes behind.
const isBlank = n => !n.mtime && !n.body.trim();
function ensureDaily(p) { if (isDaily(p) && !notes.has(p)) notes.set(p, { path: p, body: '', mtime: 0, base: 0 }); }
let cur = null, view = 'note', idx = null, api = null, lastLoad = 0;
const MODES = ['live', 'edit', 'split', 'read'];
let mode = LS.get('cortexui.mode2', 'live'); if (!MODES.includes(mode)) mode = 'live';
// Phones have no view switch: always Live there, without changing the saved desktop choice.
const PHONE = matchMedia('(max-width:780px)');
if (PHONE.matches) mode = 'live';
const folds = LS.get('cortexui.folds', {});
const titleEl = $('#title');
// Panes: up to 4, each with tabs. P is the pane in focus; cur is its open note.
// ed is the text box being typed in (a pane's source editor, or the live block being edited); viewEl is P's preview.
let panes = [], P = null, ed = null, viewEl = null, paneSeq = 0, persistLayout = true;

// ---------- storage: the server, or this browser as a fallback ----------
const J = { 'content-type': 'application/json' };
const enc = p => encodeURIComponent(p);
async function fail(r) { const t = await r.text().catch(() => ''); return new Error(t || ('Error ' + r.status)); }
const U = u => u + (u.includes('?') ? '&' : '?') + 'ws=' + enc(WS); // adds the workspace to a URL
const serverApi = {
  kind: 'server',
  async load() { const r = await fetch(U('api/notes'), { cache: 'no-store' }); if (!r.ok) throw await fail(r); const j = await r.json(); if (!Array.isArray(j.notes)) throw new Error('No API'); return j; },
  async get(p) { const r = await fetch(U('api/note?path=' + enc(p)), { cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw await fail(r); return r.json(); },
  async save(p, body, base) {
    const r = await fetch(U('api/note?path=' + enc(p)), { method: 'PUT', headers: J, body: JSON.stringify({ body, base }) });
    if (r.status === 409) { const e = new Error('conflict'); e.remote = await r.json(); throw e; }
    if (!r.ok) throw await fail(r); return (await r.json()).mtime;
  },
  async remove(p) { const r = await fetch(U('api/note?path=' + enc(p)), { method: 'DELETE' }); if (!r.ok && r.status !== 404) throw await fail(r); },
  async rename(from, to) { const r = await fetch(U('api/rename'), { method: 'POST', headers: J, body: JSON.stringify({ from, to }) }); if (!r.ok) throw await fail(r); return (await r.json()).mtime; },
  async upload(file, name) { const r = await fetch(U('api/upload?name=' + enc(name)), { method: 'POST', body: file }); if (!r.ok) throw await fail(r); const j = await r.json(); if (j.created) fileInfo.set(j.path, j); return j.path; },
  async getObject(id) { const r = await fetch(U('api/object?id=' + enc(id)), { cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw await fail(r); return r.json(); },
  async saveObject(o) {
    const r = await fetch(U('api/object'), { method: 'PUT', headers: J, body: JSON.stringify(o) });
    if (r.status === 409) { const e = new Error('conflict'); e.remote = await r.json(); throw e; }
    if (!r.ok) throw await fail(r); return r.json();
  },
  async removeObject(id) { const r = await fetch(U('api/object?id=' + enc(id)), { method: 'DELETE' }); if (!r.ok && r.status !== 404) throw await fail(r); },
  async logTracker(b) { const r = await fetch(U('api/tracker-log'), { method: 'POST', headers: J, body: JSON.stringify(b) }); if (!r.ok) throw await fail(r); return r.json(); },
  async listOp(b) { const r = await fetch(U('api/list-op'), { method: 'POST', headers: J, body: JSON.stringify(b) }); if (!r.ok) throw await fail(r); return r.json(); },
  async setFav(b) { const r = await fetch(U('api/fav'), { method: 'POST', headers: J, body: JSON.stringify(b) }); if (!r.ok) throw await fail(r); return r.json(); },
  async setAreas(b) { const r = await fetch(U('api/areas'), { method: 'POST', headers: J, body: JSON.stringify(b) }); if (!r.ok) throw await fail(r); return r.json(); },
  async bookSearch(q) { const r = await fetch(U('api/book-search'), { method: 'POST', headers: J, body: JSON.stringify({ q }) }); if (!r.ok) throw await fail(r); return r.json(); },
  async bookImport(b) { const r = await fetch(U('api/book-import'), { method: 'POST', headers: J, body: JSON.stringify(b) }); if (!r.ok) throw await fail(r); return r.json(); },
  async movieSearch(q) { const r = await fetch(U('api/movie-search'), { method: 'POST', headers: J, body: JSON.stringify({ q }) }); if (!r.ok) throw await fail(r); return r.json(); },
  async movieImport(b) { const r = await fetch(U('api/movie-import'), { method: 'POST', headers: J, body: JSON.stringify(b) }); if (!r.ok) throw await fail(r); return r.json(); },
  async movieLookup(key) { const r = await fetch(U('api/movie-lookup'), key === undefined ? { cache: 'no-store' } : { method: 'PUT', headers: J, body: JSON.stringify({ tmdbKey: key }) }); if (!r.ok) throw await fail(r); return r.json(); },
  async recipeImport(url) { const r = await fetch(U('api/recipe-import'), { method: 'POST', headers: J, body: JSON.stringify({ url }) }); if (!r.ok) throw await fail(r); return r.json(); },
  async imageFromUrl(url) { const r = await fetch(U('api/image-from-url'), { method: 'POST', headers: J, body: JSON.stringify({ url }) }); if (!r.ok) throw await fail(r); const x = await r.json(); if (!files.includes(x.path)) files.push(x.path); return x.path; },
  async linkPreview(url) { const r = await fetch(U('api/link-preview'), { method: 'POST', headers: J, body: JSON.stringify({ url }) }); if (!r.ok) throw await fail(r); return r.json(); },
  fileUrl: p => U('files/' + p.split('/').map(enc).join('/')),
  watch(cb) {
    if (!window.EventSource) return;
    const es = new EventSource(U('api/events'));
    es.onmessage = e => { try { cb(JSON.parse(e.data)); } catch {} };
    es.onopen = () => { if (!failing) setWhere('ok'); };
    es.onerror = () => {
      setWhere('err', 'Lost connection to the server, retrying');
      // A closed stream (the server said no, e.g. signed out) is not retried by the browser: check, then start again.
      if (es.readyState === 2) setTimeout(() => fetch('api/account', { cache: 'no-store' }).then(r => { if (r.ok) serverApi.watch(cb); }, () => setTimeout(() => serverApi.watch(cb), 5000)), 3000);
    };
  }
};
const localApi = {
  kind: 'local', data: null,
  read() { return (this.data ??= LS.get('cortexui.vault', null)); },
  write() { LS.set('cortexui.vault', this.data); },
  async load() {
    let d = this.read();
    if (!d) {
      d = this.data = {};
      try { const s = await (await fetch('samples.json')).json(); for (const [p, b] of Object.entries(s)) d[p] = { body: b, mtime: Date.now() }; } catch {}
      this.write();
    }
    return { notes: Object.entries(d).map(([path, v]) => ({ path, body: v.body, mtime: v.mtime })), files: [], objects: Object.values(LS.get('cortexui.objects', {})) };
  },
  async getObject(id) { return LS.get('cortexui.objects', {})[id] || null; },
  async saveObject(o) {
    const all = LS.get('cortexui.objects', {}), id = o.id || Math.random().toString(36).slice(2, 12), t = Date.now();
    const { base, ...rest } = o;
    all[id] = { ...rest, id, created: all[id]?.created || t, mtime: t }; LS.set('cortexui.objects', all); return all[id];
  },
  async removeObject(id) { const all = LS.get('cortexui.objects', {}); delete all[id]; LS.set('cortexui.objects', all); },
  async logTracker({ id, date, set, add, memo }) {
    const o = LS.get('cortexui.objects', {})[id]; if (!o) throw new Error('Not found');
    const log = { ...(o.log || {}) }, m = { ...(o.memo || {}) };
    if (add !== undefined) { const v = Math.round(((log[date] || 0) + add) * 1e6) / 1e6; if (v === 0 && o.kind !== 'measure') delete log[date]; else log[date] = v; }
    else if (set === null) delete log[date]; else if (set !== undefined) log[date] = set;
    if (typeof memo === 'string') { if (memo.trim()) m[date] = memo; else delete m[date]; }
    return this.saveObject({ ...o, log, memo: m });
  },
  async listOp({ id, ops }) {
    const o = LS.get('cortexui.objects', {})[id]; if (!o) throw new Error('Not found');
    const l = CortexLists.clean(o), t = Date.now(); for (const op of ops) CortexLists.apply(l, op, t);
    return this.saveObject({ ...o, ...l });
  },
  // In this browser the note areas are kept by the page itself (cortexui.noteareas); objects carry theirs.
  async setFav({ id, path, fav }) {
    if (!id) return { path, fav };
    const o = LS.get('cortexui.objects', {})[id]; if (!o) throw new Error('Not found');
    return this.saveObject({ ...o, fav: fav === true });
  },
  async setAreas({ id, path, add = [], remove = [] }) {
    if (!id) return { path, areas: (noteAreas[path] || []).slice() };
    const o = LS.get('cortexui.objects', {})[id]; if (!o) throw new Error('Not found');
    return this.saveObject({ ...o, areas: [...new Set([...(o.areas || []).filter(x => !remove.includes(x)), ...add])] });
  },
  async get(p) { const v = this.read()[p]; return v ? { path: p, ...v } : null; },
  async save(p, body) { const m = Date.now(); this.read()[p] = { body, mtime: m }; this.write(); return m; },
  async remove(p) { delete this.read()[p]; this.write(); },
  async rename(a, b) { const d = this.read(); if (d[b] && a.toLowerCase() !== b.toLowerCase()) throw new Error('A note with that name already exists'); d[b] = d[a] || { body: '', mtime: Date.now() }; delete d[a]; this.write(); return d[b].mtime; },
  upload: null, fileUrl: () => '', watch() {}
};

// ---------- save queue: one write at a time, a moment after typing stops ----------
const timers = new Map(), queue = new Set();
let working = false, writing = null, failing = false;
const busy = p => timers.has(p) || queue.has(p) || writing === p;
function schedule(p, delay = 600) {
  clearTimeout(timers.get(p));
  timers.set(p, setTimeout(() => { timers.delete(p); queue.add(p); work(); }, delay));
  setWhere('busy');
}
// Notes waiting to try saving again (after an error, or while signed out).
const pendingRetry = new Set();
async function work() {
  if (working) return;
  working = true;
  while (queue.size) {
    const p = queue.values().next().value; queue.delete(p);
    const n = notes.get(p); if (!n) continue;
    writing = p;
    try {
      const wasBlank = isBlank(n);
      n.mtime = n.base = await api.save(p, n.body, n.base);
      failing = false;
      // An empty note made by name only (a quick page or atomic note) is linkable once saved: light up its [[links]].
      if (wasBlank) {
        invalidate(); for (const R of panes) R.rich?.refreshLinks(); renderSide();
        // ...and it now counts on the pages that list notes (an atomic note made from an area page's capture box, say).
        for (const R of panes) if (!R.edit && (R.active === '@atomics' || R.active === '@areas' || R.active === '@pages' || R.active === '@favorites' || areaId(R.active))) paintPane(R);
      }
    } catch (e) {
      if (e.message === 'conflict' && e.remote) {
        // Someone changed this file elsewhere. Keep both: theirs becomes a conflict copy, ours stays.
        const cp = uniquePath(`${p} (conflict ${localDate()})`);
        notes.set(cp, { path: cp, body: e.remote.body, mtime: 0, base: 0 });
        n.base = e.remote.mtime; queue.add(cp); queue.add(p);
        invalidate(); renderSide();
        toast(`“${nameOf(p)}” was also changed somewhere else. That version is kept as “${nameOf(cp)}”.`, 'Open it', () => open(cp));
      } else {
        failing = true;
        setWhere('err', 'Not saved: ' + e.message.slice(0, 80) + '. Retrying');
        pendingRetry.add(p);
        setTimeout(() => { if (pendingRetry.delete(p)) { queue.add(p); work(); } }, 5000);
      }
    }
    writing = null;
  }
  working = false;
  if (!failing && !timers.size) setWhere('ok');
  renderStat();
}
async function flushAll() {
  for (const [p, t] of timers) { clearTimeout(t); queue.add(p); }
  timers.clear(); work();
  for (let i = 0; i < 200 && (working || queue.size); i++) await sleep(50);
}
function touch(p) { const n = notes.get(p); if (!n) return; n.edited = Date.now(); schedule(p); if (lists.size) queueListSync(); }

// ---------- index of links, backlinks and tags ----------
function invalidate() { idx = null; }
function getIdx() {
  if (idx) return idx;
  const byPath = new Map(), byName = new Map(), byPerson = new Map();
  for (const p of [...notes.keys()].sort(cmp)) {
    if (isBlank(notes.get(p))) continue;
    byPath.set(p.toLowerCase(), p);
    const t = nameOf(p).toLowerCase();
    if (!byName.has(t)) byName.set(t, p);
  }
  // [[Name]] finds a person first, then a place, then a note by full path, then a note by its name.
  for (const [id, o] of people) { const k = o.name.toLowerCase(); if (!byPerson.has(k)) byPerson.set(k, personPath(id)); }
  for (const [id, o] of places) { const k = o.name.toLowerCase(); if (!byPerson.has(k)) byPerson.set(k, placePath(id)); }
  for (const [id, o] of links) { const k = o.name.toLowerCase(); if (!byPerson.has(k)) byPerson.set(k, linkPath(id)); }
  for (const [id, o] of trackers) { const k = o.name.toLowerCase(); if (!byPerson.has(k)) byPerson.set(k, trackerPath(id)); }
  for (const [id, o] of lists) { const k = o.name.toLowerCase(); if (!byPerson.has(k)) byPerson.set(k, listPath(id)); }
  for (const [id, o] of recipes) { const k = o.name.toLowerCase(); if (!byPerson.has(k)) byPerson.set(k, recipePath(id)); }
  for (const [id, o] of movies) { const k = o.name.toLowerCase(); if (!byPerson.has(k)) byPerson.set(k, moviePath(id)); }
  for (const [id, o] of books) { const k = o.name.toLowerCase(); if (!byPerson.has(k)) byPerson.set(k, bookPath(id)); }
  for (const [id, o] of areas) { const k = o.name.toLowerCase(); if (!byPerson.has(k)) byPerson.set(k, areaPath(id)); }
  for (const [id, o] of customs) { const k = o.name.toLowerCase(); if (!byPerson.has(k)) byPerson.set(k, customPath(id)); }
  const res = t => { const k = t.trim().replace(/\.md$/i, '').replace(/^\.?\//, '').toLowerCase(); return byPerson.get(k) ?? byPath.get(k) ?? byName.get(k) ?? null; };
  const out = new Map(), back = new Map(), tags = new Map();
  for (const [p, n] of notes) {
    if (isBlank(n)) continue;
    const plain = stripCode(n.body), ls = [];
    const add = t => { const r = res(t); ls.push({ t, r }); if (r) { if (!back.has(r)) back.set(r, new Set()); back.get(r).add(p); } };
    for (const m of plain.matchAll(WL)) if (!isFile(m[2].trim())) add(m[2].trim());
    for (const m of plain.matchAll(MDLINK)) if (!/^[a-z]+:/i.test(m[1])) { try { add(decodeURI(m[1])); } catch { add(m[1]); } }
    out.set(p, ls);
    for (const m of plain.matchAll(TAG)) { const tg = m[2].toLowerCase().replace(/\/+$/, ''); if (!tg) continue; if (!tags.has(tg)) tags.set(tg, new Set()); tags.get(tg).add(p); }
  }
  const nameCount = new Map();
  for (const p of notes.keys()) { const k = nameOf(p).toLowerCase(); nameCount.set(k, (nameCount.get(k) || 0) + 1); }
  const linkName = p => (objCls(p) ? labelOf(p) : nameCount.get(nameOf(p).toLowerCase()) > 1 ? p : nameOf(p));
  return (idx = { res, out, back, tags, linkName });
}
const findFile = t => { const k = t.toLowerCase(); return files.find(f => f.toLowerCase() === k) || files.find(f => nameOf(f).toLowerCase() === nameOf(k)) || null; };
const taken = p => { const k = p.toLowerCase(); for (const q of notes.keys()) if (q.toLowerCase() === k) return true; return false; };
const uniquePath = p => { if (!taken(p)) return p; let i = 2; while (taken(`${p} ${i}`)) i++; return `${p} ${i}`; };

// ---------- markdown rendering ----------
if (window.marked) marked.use({ gfm: true, breaks: false });
function renderMd(body) {
  const I = getIdx();
  const parts = body.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g);
  const src = parts.map((x, i) => i % 2 ? x : x.replace(HL_RE, '<mark class="hl">$1</mark>').replace(WL, (m, bang, t, h, alias) => {
    t = t.trim();
    if (isFile(t)) {
      const f = findFile(t), label = esc(alias || t);
      if (!f) return `<span class="missing">${esc(t)} (file not found)</span>`;
      if (bang && IMG.test(f)) return imageHtml(f, alias);
      if (bang) return `<span class="gfile-wrap">${fileCard(f, imgOpts(alias).alt)}</span>`;
      return `<a href="${esc(canView(f) ? api.fileUrl(f) : dlUrl(f))}"${canView(f) ? ' target="_blank" rel="noopener"' : ' download'}>${label}</a>`;
    }
    const r = I.res(t), sub = h ? h.slice(1) : '';
    return `<a href="#" class="wl${r ? '' : ' new'}${objCls(r) ? ' ' + objCls(r) : ''}" data-t="${esc(t)}"${sub ? ` data-h="${esc(sub)}"` : ''}>${esc(wlText(r, t, alias, sub))}</a>`;
  }).replace(TAG, (m, sp, tg) => `${sp}<a href="#" class="tag" data-tag="${esc(tg)}">#${esc(tg)}</a>`)).join('');
  const html = window.marked ? marked.parse(src) : `<pre>${esc(body)}</pre>`;
  return window.DOMPurify ? DOMPurify.sanitize(html, { ADD_ATTR: ['target', 'download'] }) : esc(body);
}
const slug = s => s.toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
function renderView(Q = P) {
  const n = notes.get(Q?.active); if (!n) return;
  Q.view.innerHTML = renderMd(n.body);
  decorate(Q.view);
  if (Q.act && isDaily(Q.active)) dayActPlace(Q);
}
// Copy buttons on code blocks outside the Live editor (read view, entry pages, previews).
document.addEventListener('click', e => {
  const b = e.target.closest?.('.codecopy'); if (!b || b.closest('.ProseMirror')) return;
  e.preventDefault(); e.stopPropagation();
  const code = b.closest('.codewrap')?.querySelector('pre'); if (!code) return;
  const say = t => { b.textContent = t; clearTimeout(b._t); b._t = setTimeout(() => { b.textContent = 'Copy'; }, 1600); };
  const sel = () => { const r = document.createRange(); r.selectNodeContents(code); const s = getSelection(); s.removeAllRanges(); s.addRange(r); say('Press Ctrl+C'); };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(code.innerText.replace(/\n$/, '')).then(() => say('Copied'), sel); else sel();
}, true);
function decorate(el) {
  const I = getIdx();
  el.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(h => { h.id = 'h-' + slug(h.textContent); });
  el.querySelectorAll('table').forEach(t => { const w = document.createElement('div'); w.className = 'tablewrap'; t.replaceWith(w); w.append(t); });
  // Code blocks get the same highlighting as in Live mode.
  if (typeof CortexEditor !== 'undefined') el.querySelectorAll('pre>code[class*="language-"]').forEach(c => { const l = (c.className.match(/language-(\S+)/) || [])[1]; c.innerHTML = CortexEditor.highlight(c.textContent, l); c.classList.add('hljs'); });
  // v18.7: every code block gets a Copy button in its corner (the Live editor adds its own).
  el.querySelectorAll('pre').forEach(pre => {
    if (pre.closest('.codewrap, .ProseMirror')) return;
    const w = document.createElement('div'); w.className = 'codewrap'; pre.replaceWith(w);
    w.innerHTML = CODE_TOOLS; w.append(pre);
  });
  el.querySelectorAll('a[href]').forEach(a => {
    const href = a.getAttribute('href');
    if (a.classList.contains('wl') || a.classList.contains('tag') || href.startsWith('files/')) return;
    if (/^https?:/i.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; return; }
    if (/\.md(#.*)?$/i.test(href) && !/^[a-z]+:/i.test(href)) {
      let t = href.replace(/#.*$/, ''); try { t = decodeURI(t); } catch {}
      a.classList.add('wl'); if (!I.res(t)) a.classList.add('new'); a.dataset.t = t.replace(/\.md$/i, ''); a.setAttribute('href', '#');
    }
  });
  el.querySelectorAll('img[src]').forEach(img => {
    const s = img.getAttribute('src');
    if (/^(https?:|data:|blob:|files\/)/i.test(s)) return;
    let t = s; try { t = decodeURI(s); } catch {}
    const f = findFile(t.replace(/^\.?\//, '')); if (f) img.src = api.fileUrl(f);
  });
  // [/] in progress and [-] cancelled tasks get a box too, and task details show as chips.
  el.querySelectorAll('li').forEach(li => {
    const host = li.firstChild?.nodeName === 'P' ? li.firstChild : li, f = host.firstChild;
    if (f?.nodeType === 3 && /^\[[\/-]\]\s/.test(f.data)) {
      const st = f.data[1] === '/' ? 'doing' : 'cancelled', c = document.createElement('input');
      c.type = 'checkbox'; f.data = f.data.slice(4); host.prepend(c); li.dataset.status = st; li.classList.add('task-list-item');
    } else { const c = host.querySelector(':scope > input[type=checkbox]'); if (c) li.dataset.status = c.checked ? 'done' : 'todo'; }
    if (!li.dataset.status) return;
    const tw = document.createTreeWalker(li, NodeFilter.SHOW_TEXT), hits = [];
    for (let n; (n = tw.nextNode());) { T_META.lastIndex = 0; if (n.parentElement.closest('li') === li && !n.parentElement.closest('code') && T_META.test(n.data)) hits.push(n); }
    T_META.lastIndex = 0;
    const today = localDate(), open = li.dataset.status === 'todo' || li.dataset.status === 'doing';
    for (const n of hits) {
      const span = document.createElement('span');
      span.innerHTML = esc(n.data).replace(T_META, (m, pe, sg, d) => pe ? `<span class="tkm tkp tkp${PRI.filter(p => p.e).findIndex(p => p.e === pe)}" title="${priOf(pe).t} priority">${pe}</span>` : `<span class="tkm tkd${open && (sg === '📅' || sg === '⏳') ? (d < today ? ' late' : d === today ? ' now' : '') : ''}">${sg} ${d}</span>`);
      n.replaceWith(...span.childNodes);
    }
  });
  el.querySelectorAll('input[type=checkbox]').forEach((c, i) => { c.disabled = false; c.dataset.i = i; });
}
// Tick the i-th task between offsets s and e of note p (a live block passes its own range).
function toggleTask(i, p, s = 0, e) {
  const n = notes.get(p); if (!n) return;
  const b = n.body; e ??= b.length;
  const lines = b.slice(s, e).split('\n'); let k = 0, fence = false;
  for (let j = 0; j < lines.length; j++) {
    if (/^\s*```/.test(lines[j])) { fence = !fence; continue; }
    if (fence) continue;
    const m = lines[j].match(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX/-])(\])/);
    if (m && k++ === i) {
      const open = m[2] === ' ' || m[2] === '/';
      lines[j] = TASK_LINE.test(lines[j]) ? lineWithStatus(lines[j], open ? 'done' : 'todo') : m[1] + (open ? 'x' : ' ') + lines[j].slice(m[1].length + 1);
      break;
    }
  }
  n.body = b.slice(0, s) + lines.join('\n') + b.slice(e);
  touch(p); invalidate(); repaintNote(p, null); renderMargin(); renderSide(); renderStat(); repaintTasks();
}

// ---------- live preview editor ----------
// The note is cut into blocks (paragraphs, lists, headings, code blocks). Each shows styled;
// the one you click turns into a text box with its markdown, and goes back to styled when you leave it.
function blocksOf(body) {
  const out = []; let blk = null, fence = null, off = 0;
  for (const line of body.split('\n')) {
    const ls = off, le = off + line.length; off = le + 1;
    const t = line.trim();
    if (fence) { blk.e = le; if (t.startsWith(fence) && /^[`~]+$/.test(t)) { out.push(blk); blk = null; fence = null; } continue; }
    const fm = line.match(/^\s*(`{3,}|~{3,})/);
    if (fm) { if (blk) out.push(blk); blk = { s: ls, e: le }; fence = fm[1]; continue; }
    if (!t) { if (blk) { out.push(blk); blk = null; } continue; }
    if (/^#{1,6}\s/.test(t) || (!blk && /^([-*_])(\s*\1){2,}$/.test(t))) { if (blk) out.push(blk); out.push({ s: ls, e: le }); blk = null; continue; }
    if (blk) blk.e = le; else blk = { s: ls, e: le };
  }
  if (blk) out.push(blk);
  return out;
}
function fit(ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }
function ltaClass(ta) {
  const v = ta.value, h = !v.includes('\n') && v.match(/^(#{1,6})\s/);
  ta.className = 'lta' + (h ? ' h' + h[1].length : /^\s*(```|~~~)/.test(v) ? ' code' : '');
  syncMirror(ta);
}
function renderLive(Q) {
  const n = notes.get(Q.active); if (!n) return;
  const body = n.body, L = Q.lv, box = Q.live;
  let placed = false, ta = null;
  const put = () => { placed = true; ta = liveTa(Q); ta.value = body.slice(L.s, L.e); ltaClass(ta); return ta.box; };
  box.textContent = '';
  for (const b of blocksOf(body)) {
    if (L && !placed && b.e > L.s && b.s < L.e) { box.append(put()); continue; }
    if (L && b.e > L.s && b.s < L.e) continue;
    if (L && !placed && L.s === L.e && b.s >= L.s) box.append(put());
    const d = document.createElement('div');
    d.className = 'blk'; d.dataset.s = b.s; d.dataset.e = b.e;
    d.innerHTML = renderMd(body.slice(b.s, b.e)); decorate(d);
    box.append(d);
  }
  if (L && !placed) box.append(put());
  if (!box.children.length) { const d = document.createElement('div'); d.className = 'blk ph'; d.textContent = 'Start writing. Markdown turns into formatting as soon as you click away from a line.'; box.append(d); }
  if (ta) {
    L.ta = ta; fit(ta); syncMirror(ta);
    if (L.caret != null) { const c = Math.min(L.caret, ta.value.length); L.caret = null; ta.focus({ preventScroll: true }); ta.setSelectionRange(c, c); ta.scrollIntoView({ block: 'nearest' }); }
  }
}
// The block being edited is a textarea, which can only show plain text. A "mirror" laid exactly over it draws the same
// characters with [[links]] coloured, so links still look like links while you type, and a click on one opens it.
function syncMirror(ta) {
  const m = ta.mirror; if (!m) return;
  m.className = 'ltam' + ta.className.slice(3);
  Object.assign(m.style, { top: ta.offsetTop + 'px', left: ta.offsetLeft + 'px', width: ta.offsetWidth + 'px' });
  const v = ta.value, I = v.includes('[[') ? getIdx() : null;
  let h = '', at = 0;
  if (I && !/^\s*(```|~~~)/.test(v)) for (const x of v.matchAll(WL)) {
    if (x[1]) continue; // embeds stay plain
    const r = I.res(x[2].trim()), cls = 'mwl' + (r ? (objCls(r) ? ' ' + objCls(r) : '') : ' new');
    const inner = x[0].slice(2, -2);
    h += esc(v.slice(at, x.index)) + `<span class="${cls}" data-s="${x.index}" data-e="${x.index + x[0].length}"><span class="mbr">[[</span>${esc(inner)}<span class="mbr">]]</span></span>`;
    at = x.index + x[0].length;
  }
  m.innerHTML = h + esc(v.slice(at)) + (v.endsWith('\n') || !v ? '​' : '');
}
// Which [[link]] in the mirror, if any, is under the pointer.
function mirrorLinkAt(ta, x, y) {
  for (const sp of ta.mirror?.querySelectorAll('.mwl') || []) for (const r of sp.getClientRects()) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return { s: +sp.dataset.s, e: +sp.dataset.e };
  return null;
}
function liveTa(Q) {
  const ta = document.createElement('textarea');
  ta.spellcheck = true; ta.rows = 1; ta.setAttribute('aria-label', 'Markdown of this block');
  const wrap = document.createElement('div'), mirror = document.createElement('div');
  wrap.className = 'ltaw'; mirror.setAttribute('aria-hidden', 'true');
  wrap.append(ta, mirror); ta.box = wrap; ta.mirror = mirror; // not ta.wrap: textareas already have a "wrap" attribute
  wireEditor(ta, () => liveInput(Q, ta), Q, true);
  // A click on a link opens it, unless the cursor is already inside that link (then you are editing its text).
  ta.addEventListener('mousedown', e => {
    if (e.button !== 0 || e.shiftKey) return;
    const hit = mirrorLinkAt(ta, e.clientX, e.clientY); if (!hit) return;
    const c = ta.selectionStart, inside = document.activeElement === ta && c > hit.s && c < hit.e && ta.selectionEnd === c;
    if (inside && !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const x = [...ta.value.slice(hit.s, hit.e).matchAll(WL)][0]; if (!x) return;
    hideAc(); openLink(x[2].trim(), x[3] ? x[3].slice(1) : '', {});
  });
  new ResizeObserver(() => syncMirror(ta)).observe(ta);
  ta.addEventListener('mousemove', e => { ta.style.cursor = mirrorLinkAt(ta, e.clientX, e.clientY) ? 'pointer' : ''; });
  ta.addEventListener('blur', e => setTimeout(() => {
    if (Q.lv?.ta !== ta || document.activeElement === ta || !document.hasFocus()) return;
    Q.lv = null; hideAc();
    // If a link or checkbox in this note took the focus, let its click land before redrawing.
    const rt = e.relatedTarget;
    if (rt && Q.live.contains(rt)) setTimeout(() => { if (!Q.lv && Q.active && mode === 'live') renderLive(Q); }, 300);
    else if (Q.active && mode === 'live') renderLive(Q);
  }, 0));
  return ta;
}
function liveInput(Q, ta) {
  const n = notes.get(Q.active), L = Q.lv; if (!n || !L || L.ta !== ta) return;
  const v = ta.value, oldE = L.e, delta = v.length - (L.e - L.s);
  n.body = n.body.slice(0, L.s) + v + n.body.slice(L.e);
  L.e = L.s + v.length; Q.shown = n.body;
  for (const b of Q.live.querySelectorAll('.blk[data-s]')) if (+b.dataset.s >= oldE) { b.dataset.s = +b.dataset.s + delta; b.dataset.e = +b.dataset.e + delta; }
  fit(ta); ltaClass(ta);
  touch(Q.active); afterEdit(false, Q);
}
function liveCommit(Q) {
  const n = notes.get(Q.active); Q.shown = n.body;
  touch(Q.active); invalidate(); repaintNote(Q.active, null); marginLater(); renderStat();
}
function liveFocusEnd(Q) {
  const n = notes.get(Q.active); if (!n) return;
  if (richOK) { if (!Q.rich) renderRich(Q); Q.rich?.focus('end'); return; }
  const bl = blocksOf(n.body), last = bl[bl.length - 1];
  Q.lv = last ? { s: last.s, e: last.e, caret: last.e - last.s } : { s: n.body.length, e: n.body.length, caret: 0 };
  renderLive(Q);
}
function liveSplit(Q, before, after) {
  const n = notes.get(Q.active), L = Q.lv, b = n.body;
  after = after.replace(/^\n+/, '');
  let rest = b.slice(L.e);
  if (!after) rest = rest.replace(/^\n+/, '');
  const mid = before + '\n\n', tail = after ? after + rest : (rest ? '\n\n' + rest : '');
  n.body = b.slice(0, L.s) + mid + tail;
  const ns = L.s + mid.length;
  Q.lv = { s: ns, e: ns + after.length, caret: 0 };
  liveCommit(Q);
}
function liveKey(e, Q, ta) {
  const v = ta.value, s = ta.selectionStart, coll = s === ta.selectionEnd, n = notes.get(Q.active), L = Q.lv;
  if (!n || !L) return false;
  if (e.key === 'Escape') { ta.blur(); return true; }
  if (!coll || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false;
  const bl = blocksOf(n.body);
  const prev = bl.filter(b => b.e <= L.s && !(b.s === L.s && b.e === L.e)).pop();
  const next = bl.find(b => b.s >= L.e && !(b.s === L.s && b.e === L.e));
  if (e.key === 'ArrowUp' && !v.slice(0, s).includes('\n') && prev) { Q.lv = { s: prev.s, e: prev.e, caret: prev.e - prev.s }; renderLive(Q); return true; }
  if (e.key === 'ArrowDown' && !v.slice(s).includes('\n') && next) { Q.lv = { s: next.s, e: next.e, caret: 0 }; renderLive(Q); return true; }
  if (e.key === 'Backspace' && s === 0 && prev) {
    const pt = n.body.slice(prev.s, prev.e), j = v ? '\n' : '';
    n.body = n.body.slice(0, prev.s) + pt + j + v + n.body.slice(L.e);
    Q.lv = { s: prev.s, e: prev.s + pt.length + j.length + v.length, caret: pt.length + j.length };
    liveCommit(Q); return true;
  }
  if (e.key === 'Enter' && !/^\s*(```|~~~)/.test(v)) {
    if (!v) return true;
    const ls = v.lastIndexOf('\n', s - 1) + 1, le0 = v.indexOf('\n', s), le = le0 < 0 ? v.length : le0;
    if (/^#{1,6}\s/.test(v) && !v.includes('\n')) { liveSplit(Q, v.slice(0, s), v.slice(s)); return true; }
    if (!v.slice(ls, le).trim() && ls > 0) { liveSplit(Q, v.slice(0, ls - 1), v.slice(le + 1)); return true; }
    // A paragraph renders as soon as you press Enter at its end (or anywhere in a one-line paragraph), and you carry on in a new one.
    // Shift+Enter still adds a line break inside the paragraph. Tables keep Enter for their next row.
    if (s > 0 && !/^\s*\|/.test(v) && (s === v.length || !v.includes('\n'))) { liveSplit(Q, v.slice(0, s).replace(/[ \t]+$/, ''), v.slice(s).replace(/^[ \t]+/, '')); return true; }
  }
  return false;
}
// Where in a block's markdown does a click on its styled text land?
function caretFromPoint(blk, raw, x, y) {
  let node = null, off = 0;
  if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); node = p?.offsetNode; off = p?.offset ?? 0; }
  else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); node = r?.startContainer; off = r?.startOffset ?? 0; }
  if (!node || !blk.contains(node)) return raw.length;
  let prefix = '';
  try { const r = document.createRange(); r.setStart(blk, 0); r.setEnd(node, off); prefix = r.toString(); } catch { return raw.length; }
  const full = blk.textContent, est = full.length ? Math.round(prefix.length / full.length * raw.length) : raw.length;
  if (!prefix.trim()) { const head = full.trim().slice(0, 8), i = head ? raw.indexOf(head) : -1; return i >= 0 ? i : 0; }
  for (let k = Math.min(16, prefix.length); k >= 3 || k === prefix.length; k--) {
    const tail = prefix.slice(-k); let best = -1, bd = Infinity, i = raw.indexOf(tail);
    while (i >= 0) { const d = Math.abs(i + k - est); if (d < bd) { bd = d; best = i + k; } i = raw.indexOf(tail, i + 1); }
    if (best >= 0) return best;
    if (k <= 1) break;
  }
  return Math.min(est, raw.length);
}
function liveMouseDown(e, Q) {
  // Links and tags are followed on mousedown: a block being edited re-renders when it loses focus, which would swallow the click.
  const a = e.target.closest('a.wl, a.tag');
  if (a && e.button === 0 && !a.closest('.lta')) { e.preventDefault(); previewClick(e); return; }
  if (e.button !== 0 || e.target.closest('a,input,button,.lta,.ltaw')) return;
  const n = notes.get(Q.active); if (!n) return;
  e.preventDefault();
  focusPane(Q);
  const blk = e.target.closest('.blk[data-s]');
  if (!blk) return liveFocusEnd(Q);
  const s = +blk.dataset.s, en = +blk.dataset.e;
  Q.lv = { s, e: en, caret: caretFromPoint(blk, n.body.slice(s, en), e.clientX, e.clientY) };
  renderLive(Q);
}

// ---------- sidebar: tree, search results, tags ----------
// Pages are every note except the daily ones, which live in the Journal calendar.
const pagePaths = () => [...notes.keys()].filter(p => !isDaily(p) && !isAtomic(p) && !isBlank(notes.get(p)));
function renderTree() {
  const root = { d: {}, f: [] };
  const list = pagePaths().sort(cmp);
  for (const p of list) {
    const segs = p.split('/'); let t = root, acc = '';
    for (const s of segs.slice(0, -1)) { acc += (acc ? '/' : '') + s; t = t.d[s] ??= { d: {}, f: [], p: acc }; }
    t.f.push(p);
  }
  const chev = '<svg><use href="#i-chev"/></svg>';
  const rec = (t, d) => Object.keys(t.d).sort(cmp).map(k => {
    const f = t.d[k], openF = folds[f.p] !== false;
    return `<li><button class="fold${openF ? ' open' : ''}" data-f="${esc(f.p)}" style="--d:${d}" aria-expanded="${openF}">${chev}<span>${esc(k)}</span></button>${openF ? `<ul>${rec(f, d + 1)}</ul>` : ''}</li>`;
  }).join('') + t.f.map(p => `<li><button class="file${p === cur ? ' on' : ''}" data-p="${esc(p)}" style="--d:${d}" title="${esc(p)}"><span>${esc(nameOf(p))}</span></button></li>`).join('');
  $('#tree').innerHTML = list.length ? `<ul>${rec(root, 0)}</ul>` : '<p class="none">Pages you make with New appear here.</p>';
}
// ---------- sidebar: journal calendar ----------
let calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
function renderCal() {
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  $('#calTitle').textContent = calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay()), todayS = localDate();
  const curDay = isDaily(cur) ? cur.slice(6) : null;
  const wk = [...Array(7)].map((_, i) => new Date(2024, 8, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' })); // Sep 1 2024 is a Sunday
  let h = wk.map(w => `<span class="wd">${esc(w)}</span>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), s = localDate(d), n = notes.get(dailyPath(s));
    if (i === 35 && d.getMonth() !== m) break;
    const tt = dayTitles[s] || '';
    const cls = ['day', d.getMonth() !== m && 'out', s === todayS && 'today', n && !isBlank(n) && 'has', tt && 'titled', s === curDay && 'on'].filter(Boolean).join(' ');
    h += `<button class="${cls}" data-p="${dailyPath(s)}" title="${esc(longDate(d) + (tt ? ' · ' + tt : ''))}">${d.getDate()}</button>`;
  }
  $('#cal').innerHTML = h;
}
function shiftMonth(k) { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + k, 1); renderCal(); }
// ---------- sidebar: objects ----------
// The objects in the sidebar, in the order the user dragged them into (kept per workspace).
const OBJ_KEYS = ['daily', 'favorites', 'areas', 'pages', 'atomics', 'people', 'places', 'links', 'files', 'tasks', 'trackers', 'lists', 'recipes', 'movies', 'books', 'highlights'];
let objOrder = LS.get(K('cortexui.objorder'), null) || OBJ_KEYS.slice();
// An object added in a later version (one the saved order does not know yet) goes in at its default place, not at the end.
// Custom objects (c:<type id>) go after the built-in ones until dragged elsewhere.
const orderedObjs = () => { const all = [...OBJ_KEYS, ...cxKeys()], o = [...new Set(objOrder.filter(k => all.includes(k)))]; all.forEach((k, i) => { if (!o.includes(k)) o.splice(Math.min(i, o.length), 0, k); }); return o; };
// Objects the user hid from the sidebar (Settings → Objects → Sidebar menu). Their pages and [[links]] keep working.
// Daily notes and Areas always stay. Custom objects hide with their own "Hide from sidebar" (d.archived) instead.
const OBJ_LOCKED = ['daily', 'areas'];
let objHidden = LS.get(K('cortexui.objhidden'), null) || [];
const sideObjs = () => orderedObjs().filter(k => OBJ_LOCKED.includes(k) || !objHidden.includes(k));
async function loadObjHidden() {
  if (api?.kind !== 'server') return;
  try { const r = await fetch(U('api/prefs?key=object-hidden'), { cache: 'no-store' }); if (!r.ok) return; const v = (await r.json()).value; if (Array.isArray(v)) { objHidden = v; LS.set(K('cortexui.objhidden'), v); renderObjList(); } } catch {}
}
async function saveObjHidden(list) {
  objHidden = [...new Set(list)].filter(k => !OBJ_LOCKED.includes(k)); LS.set(K('cortexui.objhidden'), objHidden); renderObjList();
  if (api?.kind === 'server') try { await fetch(U('api/prefs?key=object-hidden'), { method: 'PUT', headers: J, body: JSON.stringify(objHidden) }); } catch {}
}
async function loadObjOrder() {
  if (api?.kind !== 'server') return;
  try { const r = await fetch(U('api/prefs?key=object-order'), { cache: 'no-store' }); if (!r.ok) return; const v = (await r.json()).value; if (Array.isArray(v)) { objOrder = v; LS.set(K('cortexui.objorder'), v); renderObjList(); } } catch {}
}
async function saveObjOrder(order) {
  objOrder = order; LS.set(K('cortexui.objorder'), order); renderObjList();
  if (api?.kind === 'server') try { await fetch(U('api/prefs?key=object-order'), { method: 'PUT', headers: J, body: JSON.stringify(order) }); } catch {}
}
function renderObjList() {
  const btn = (k, p, on, icon, label, extra) => `<button class="file obj${on ? ' on' : ''}" data-p="${p}" data-k="${k}" draggable="true" title="Drag to reorder"><svg><use href="#${icon}"/></svg><span>${label}</span>${extra}</button>`;
  const make = {
    daily: () => btn('daily', '@daily', cur === '@daily', 'i-cal', 'Daily notes', `<small>${dailyPaths().length || ''}</small>`),
    people: () => btn('people', '@people', cur === '@people' || personId(cur) || cur === '@person/new', 'i-person', 'People', `<small>${people.size || ''}</small>`),
    places: () => btn('places', '@places', cur === '@places' || placeId(cur) || cur === '@place/new', 'i-place', 'Places', `<small>${places.size || ''}</small>`),
    links: () => btn('links', '@links', cur === '@links' || linkId(cur) || cur === '@link/new', 'i-link', 'Links', `<small>${links.size || ''}</small>`),
    trackers: () => { const left = trackersLeft(); return btn('trackers', '@trackers', cur === '@trackers' || !!trackerId(cur), 'i-track', 'Trackers', `${left ? `<small class="tleft" title="${left} still to log today">${left}</small>` : ''}<small>${activeTrackers().length || ''}</small>`); },
    lists: () => { const left = [...lists.values()].reduce((n, o) => n + o.items.filter(x => !x.done).length, 0); return btn('lists', '@lists', cur === '@lists' || !!listId(cur), 'i-list', 'Lists', `<small title="${left} item${left === 1 ? '' : 's'} still to get">${lists.size ? left : ''}</small>`); },
    highlights: () => btn('highlights', '@highlights', cur === '@highlights', 'i-hl', 'Highlights', `<small>${allHighlights().length || ''}</small>`),
    recipes: () => btn('recipes', '@recipes', cur === '@recipes' || !!recipeId(cur), 'i-recipe', 'Recipes', `<small>${recipes.size || ''}</small>`),
    books: () => btn('books', '@books', cur === '@books' || !!bookId(cur), 'i-book', 'Books', `<small>${books.size || ''}</small>`),
    movies: () => btn('movies', '@movies', cur === '@movies' || !!movieId(cur), 'i-movie', 'Movies', `<small>${movies.size || ''}</small>`),
    favorites: () => btn('favorites', '@favorites', cur === '@favorites', 'i-star', 'Favorites', `<small>${favPaths().length || ''}</small>`),
    areas: () => btn('areas', '@areas', cur === '@areas' || !!areaId(cur), 'i-area', 'Areas', `<small>${activeAreas().length || ''}</small>`),
    atomics: () => btn('atomics', '@atomics', cur === '@atomics' || isAtomic(cur), 'i-atom', 'Atomic notes', `<small>${atomicPaths().length || ''}</small>`),
    files: () => btn('files', '@files', cur === '@files', 'i-clip', 'Files', `<small>${files.filter(f => !isLinkAsset(f)).length || ''}</small>`),
    pages: () => btn('pages', '@pages', cur === '@pages' || isPage(cur), 'i-page', 'Pages', `<small>${pagePaths().length || ''}</small>`),
    tasks: () => { const c = typeof openTaskCount === 'function' ? openTaskCount() : { n: 0, late: 0 }; return btn('tasks', '@tasks', cur === '@tasks', 'i-check', 'Tasks', `${c.late ? `<small class="late" title="${c.late} overdue">${c.late}</small>` : ''}<small title="Open tasks">${c.n || ''}</small>`); }
  };
  cxSyncQuick();
  $('#objList').innerHTML = sideObjs().map(k => (make[k] ? make[k]() : cxSideBtn(k))).join('');
  $('#peopleNames').innerHTML = [...people.values()].map(o => `<option value="${esc(o.name)}">`).join('');
}
// Drag an object up or down the sidebar list to reorder it. Alt+Up/Down does the same from the keyboard.
{
  const L = $('#objList'); let dragK = null;
  const clear = () => L.querySelectorAll('.dropb,.dropa').forEach(x => x.classList.remove('dropb', 'dropa'));
  const before = (b, e) => { const r = b.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; };
  L.addEventListener('dragstart', e => { const b = e.target.closest('button[data-k]'); if (!b) return; dragK = b.dataset.k; b.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-cortexui-object', dragK); });
  L.addEventListener('dragend', () => { dragK = null; clear(); L.querySelector('.dragging')?.classList.remove('dragging'); });
  L.addEventListener('dragover', e => {
    if (!dragK) return; const b = e.target.closest('button[data-k]'); e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    clear(); if (b && b.dataset.k !== dragK) b.classList.add(before(b, e) ? 'dropb' : 'dropa');
  });
  L.addEventListener('dragleave', e => { if (!L.contains(e.relatedTarget)) clear(); });
  L.addEventListener('drop', e => {
    if (!dragK) return; e.preventDefault();
    const b = e.target.closest('button[data-k]'), k = dragK; clear(); dragK = null;
    if (!b || b.dataset.k === k) return;
    const o = orderedObjs().filter(x => x !== k); let i = o.indexOf(b.dataset.k); if (!before(b, e)) i++;
    o.splice(i, 0, k); saveObjOrder(o);
  });
  L.addEventListener('keydown', e => {
    const b = e.target.closest('button[data-k]'); if (!b || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault(); const o = orderedObjs(), v = sideObjs(), vi = v.indexOf(b.dataset.k), vj = vi + (e.key === 'ArrowUp' ? -1 : 1);
    if (vi < 0 || vj < 0 || vj >= v.length) return; const i = o.indexOf(v[vi]), j = o.indexOf(v[vj]); [o[i], o[j]] = [o[j], o[i]]; saveObjOrder(o).then(() => L.querySelector(`[data-k="${b.dataset.k}"]`)?.focus());
  });
}
function search(q) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const tagT = terms.filter(t => t.startsWith('#') && t.length > 1).map(t => t.slice(1)), words = terms.filter(t => !t.startsWith('#'));
  const I = getIdx(), out = [];
  for (const [p, n] of notes) {
    if (isBlank(n)) continue;
    if (tagT.some(t => ![...I.tags.keys()].some(k => (k === t || k.startsWith(t + '/')) && I.tags.get(k).has(p)))) continue;
    const hay = (p + '\n' + dayTitle(p) + '\n' + n.body).toLowerCase();
    if (!words.every(w => hay.includes(w))) continue;
    const inName = words.length && words.every(w => (nameOf(p) + ' ' + dayTitle(p)).toLowerCase().includes(w));
    out.push({ p, score: (inName ? 100 : 0) - (n.body.length / 1e6) });
  }
  return out.sort((a, b) => b.score - a.score || cmp(a.p, b.p)).slice(0, 150).map(({ p }) => {
    const body = notes.get(p).body, w = words[0] || tagT[0] || '';
    const i = w ? body.toLowerCase().indexOf(w) : -1;
    let snip = i >= 0 ? body.slice(Math.max(0, i - 40), i + 90) : body.slice(0, 110);
    snip = esc(snip.replace(/\s+/g, ' '));
    for (const t of [...words, ...tagT]) snip = snip.replace(new RegExp(reRegex(esc(t)), 'gi'), m => `<mark>${m}</mark>`);
    return { p, snip };
  });
}
function renderSide() {
  const q = $('#q').value.trim();
  if (q) {
    const hits = search(q);
    const pq = q.toLowerCase(), ph = q.startsWith('#') ? [] : [...people.values()].filter(o => o.name.toLowerCase().includes(pq) || (o.nickname || '').toLowerCase().includes(pq));
    const pl = q.startsWith('#') ? [] : [...places.values()].filter(o => o.name.toLowerCase().includes(pq) || (o.category || '').toLowerCase().includes(pq));
    const tk = q.startsWith('#') ? [] : [...trackers.values()].filter(o => o.name.toLowerCase().includes(pq));
    const ls = q.startsWith('#') ? [] : listHits(pq);
    const rc = q.startsWith('#') ? [] : [...recipes.values()].map(o => ({ o, ings: o.ingredients.filter(x => x.t && x.t.toLowerCase().includes(pq)).slice(0, 3) })).filter(h => [h.o.name, h.o.category, h.o.cuisine, ...(h.o.tags || [])].join(' ').toLowerCase().includes(pq) || h.ings.length).slice(0, 30);
    const mv = mvHits(q, pq, cur) + bkHits(q, pq, cur);
    const lk = q.startsWith('#') ? [] : [...links.values()].filter(o => [o.name, o.url, o.site, ...(o.tags || [])].join(' ').toLowerCase().includes(pq)).slice(0, 30);
    $('#tree').innerHTML = ph.map(o => `<button class="file hit${personPath(o.id) === cur ? ' on' : ''}" data-p="${esc(personPath(o.id))}"><b>${esc(o.name)}</b><small>Person${o.relationship ? ' · ' + esc(o.relationship) : ''}</small></button>`).join('')
      + pl.map(o => `<button class="file hit place${placePath(o.id) === cur ? ' on' : ''}" data-p="${esc(placePath(o.id))}"><b>${esc(o.name)}</b><small>Place${o.category ? ' · ' + esc(o.category) : ''}</small></button>`).join('')
      + lk.map(o => `<button class="file hit link${linkPath(o.id) === cur ? ' on' : ''}" data-p="${esc(linkPath(o.id))}"><b>${esc(o.name)}</b><small>Link${o.url ? ' · ' + esc(webLabel(o.url)) : ''}</small></button>`).join('')
      + tk.map(o => `<button class="file hit tracker${trackerPath(o.id) === cur ? ' on' : ''}" data-p="${esc(trackerPath(o.id))}"><b>${esc(o.name)}</b><small>Tracker · ${esc(TK[o.kind]?.label || '')}</small></button>`).join('')
      + ls.map(h => `<button class="file hit list${listPath(h.o.id) === cur ? ' on' : ''}" data-p="${esc(listPath(h.o.id))}"><b>${esc(h.o.name)}</b><small>List${h.items.length ? ' · ' + esc(h.items.map(x => x.text + (x.done ? ' (done)' : '')).join(', ')) : ''}</small></button>`).join('')
      + mv
      + rc.map(h => `<button class="file hit recipe${recipePath(h.o.id) === cur ? ' on' : ''}" data-p="${esc(recipePath(h.o.id))}"><b>${esc(h.o.name)}</b><small>Recipe${h.ings.length ? ' · ' + esc(h.ings.map(x => x.t).join(', ')) : h.o.category ? ' · ' + esc(h.o.category) : ''}</small></button>`).join('')
      + (hits.length ? hits.map(h => `<button class="file hit${h.p === cur ? ' on' : ''}" data-p="${esc(h.p)}"><b>${esc(labelOf(h.p))}</b><small>${isDaily(h.p) ? 'Journal · ' : dirOf(h.p) ? esc(dirOf(h.p)) + ' · ' : ''}${h.snip}</small></button>`).join('') : ph.length || pl.length || lk.length || tk.length || ls.length || rc.length || mv ? '' : `<p class="none">Nothing matches “${esc(q)}”.</p>`);
  } else $('#tree').innerHTML = '';
  document.body.classList.toggle('searching', !!q);
  // Pages have their own entry under Objects now; this box only holds search results.
  $('#pagesBox').hidden = !q;
  $('#pagesHead').firstChild.textContent = 'Results ';
  renderCal(); renderObjList();
  const I = getIdx(), qt = q.toLowerCase();
  const tags = [...I.tags].sort((a, b) => b[1].size - a[1].size || cmp(a[0], b[0])).slice(0, 40);
  $('#tags').innerHTML = tags.length ? tags.map(([t, s]) => `<button data-tag="${esc(t)}" class="${qt === '#' + t ? 'on' : ''}">#${esc(t)}<small>${s.size}</small></button>`).join('') : '<p class="none" style="padding:0 4px;margin:0;font-size:12.5px;color:var(--mossMuted)">Tags you write appear here.</p>';
  $('#count').textContent = '';
}

// ---------- the open note ----------
function markModes() {
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.m === mode || (mode === 'split' && innerWidth <= 780 && b.dataset.m === 'edit')));
}
function setMode(m) {
  mode = MODES.includes(m) ? m : 'live'; LS.set('cortexui.mode2', mode);
  markModes(); hideAc();
  for (const Q of panes) { Q.lv = null; paintPane(Q); }
}
function showView(v) {
  view = v === 'graph' ? 'graph' : 'note';
  $('#panes').hidden = view !== 'note'; $('#graph').hidden = view !== 'graph';
  if (view === 'graph') { titleEl.disabled = true; titleEl.value = 'Graph'; paintCrumb(); buildGraph(); }
  else showHeader();
  $('#graphBtn').classList.toggle('on', view === 'graph');
}
// ---------- where a page sits: the breadcrumb over the title, and the Back to … link on built-in entries ----------
const LIST_OF = { person: '@people' };
// A built-in entry (@recipe/…, @movie/…, @book/…) belongs to its list page (@recipes, …): found from the path alone,
// so a new built-in object gets its Back link as soon as its list page exists.
function listPageOf(p) {
  const m = typeof p === 'string' && /^@([a-z]+)\/./.exec(p);
  if (!m || m[1] === 'x' || m[1] === 'c' || m[1] === 'objdef') return null;
  const l = LIST_OF[m[1]] || '@' + m[1] + 's';
  return l !== p && exists(l) ? l : null;
}
// The pages above p, nearest last: [{ p, label, dir?, sec? }]. The page itself is the title under it.
function crumbsOf(p) {
  if (!p) return [];
  if (p === '@ai') return [{ p: '@settings' }];
  if (defEditId(p) || p === '@objdef/new') return [{ p: '@settings' }, { p: '@settings', label: 'Objects', sec: 'obj' }];
  if (customId(p)) { const o = customs.get(customId(p)); return o && defs.has(o.def) ? [{ p: cxListPath(o.def) }] : []; }
  if (isDaily(p)) return [{ p: '@daily' }];
  if (isAtomic(p)) return [{ p: '@atomics' }];
  const l = listPageOf(p); if (l) return [{ p: l }];
  if (isObj(p)) return [];
  const parts = dirOf(p).split('/').filter(Boolean);
  return [{ p: '@pages' }, ...parts.map((x, i) => ({ p: '@pages', label: x, dir: parts.slice(0, i + 1).join('/') }))];
}
function paintCrumb() {
  const c = $('#crumb');
  if (!cur || view !== 'note') { c.textContent = ''; return; }
  const l = crumbsOf(cur);
  // Top-level pages have nothing above them; they keep the quiet label they always had.
  if (!l.length) { c.textContent = cur === '@settings' ? 'CortexUI' : isObj(cur) ? 'Objects' : ''; return; }
  c.innerHTML = `<nav aria-label="Breadcrumb">${l.map(x => `<button class="crumbb" data-p="${esc(x.p)}"${x.dir ? ` data-dir="${esc(x.dir)}"` : ''}${x.sec ? ` data-sec="${esc(x.sec)}"` : ''}>${esc(x.label || labelOf(x.p))}</button>`).join('<span class="crumbsep" aria-hidden="true">›</span>')}</nav>`;
}
// Follow a breadcrumb or Back link: a folder opens Pages filtered to it, Objects opens that part of Settings.
function followCrumb(b, e) {
  const p = b.dataset.p, dir = b.dataset.dir, sec = b.dataset.sec;
  if (e && (e.ctrlKey || e.metaKey)) return open(p, { newTab: true });
  if (p === '@pages') P.pcat = dir || '';
  open(p);
  if (p === '@pages' && P.active === '@pages') { P.pcat = dir || ''; paintPane(P); }
  if (sec) setTimeout(() => P.obj.querySelector(`.stsec[data-k="${sec}"]`)?.scrollIntoView({ block: 'start' }), 30);
}
function addBackTo(Q) {
  const l = listPageOf(Q.active); if (!l || Q.obj.querySelector('.backto') || Q.obj.querySelector('.oempty [data-p]')) return;
  const host = Q.obj.querySelector('.pview, form, article') || Q.obj;
  host.insertAdjacentHTML('afterbegin', `<p class="backto"><button data-p="${esc(l)}"><svg><use href="#i-chev"/></svg>Back to ${esc(labelOf(l))}</button></p>`);
}
$('#crumb').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (b) followCrumb(b, e); });
function showHeader() {
  if (view !== 'note') return;
  // Only ordinary pages can be renamed from the title; days and objects are named for you.
  const page = cur && !isObj(cur) && !isDaily(cur);
  titleEl.disabled = !page;
  if (document.activeElement !== titleEl) titleEl.value = cur ? labelOf(cur, true) : '';
  paintCrumb();
  $('#setBtn')?.classList.toggle('on', cur === '@settings' || cur === '@ai');
  $('#modes').style.visibility = cur && !isObj(cur) ? '' : 'hidden';
  document.title = cur ? labelOf(cur) + ' · CortexUI' : 'CortexUI';
}

// ---------- panes and tabs ----------
function setVal(ta, v) {
  if (ta.value === v) return;
  const f = document.activeElement === ta, s = ta.selectionStart, e = ta.selectionEnd;
  ta.value = v;
  if (f) ta.setSelectionRange(Math.min(s, v.length), Math.min(e, v.length));
}
function makePane(state = {}) {
  const el = $('#paneTpl').content.firstElementChild.cloneNode(true);
  const Q = { id: ++paneSeq, el, tabs: [...new Set((state.tabs || []).filter(p => exists(p) && !isNewObj(p)))], active: null, lv: null, shown: null, edit: false, draft: null, pq: '',
    ed: el.querySelector('.ed'), view: el.querySelector('.view'), live: el.querySelector('.livebox'), richEl: el.querySelector('.rich'), rich: null, obj: el.querySelector('.objbox'), day: el.querySelector('.dayhead') };
  Q.active = Q.tabs.includes(state.active) ? state.active : Q.tabs[0] ?? null;
  wireEditor(Q.ed, () => { const n = notes.get(Q.active); if (!n) return; n.body = Q.ed.value; Q.shown = n.body; touch(Q.active); afterEdit(false, Q); }, Q, false);
  el.addEventListener('pointerdown', () => focusPane(Q), true);
  el.addEventListener('focusin', () => focusPane(Q));
  const tabs = el.querySelector('.tabs');
  tabs.addEventListener('click', e => {
    if (e.target.closest('.pclose')) return closePane(Q);
    const t = e.target.closest('.tab'); if (!t) return;
    if (e.target.closest('.x')) return closeTab(Q, t.dataset.p);
    setActive(Q, t.dataset.p);
  });
  tabs.addEventListener('auxclick', e => { const t = e.target.closest('.tab'); if (t && e.button === 1) { e.preventDefault(); closeTab(Q, t.dataset.p); } });
  tabs.addEventListener('contextmenu', e => { const t = e.target.closest('.tab'); if (t) { e.preventDefault(); showCtx(t.dataset.p, e.clientX, e.clientY); } });
  for (const box of [Q.view, Q.live]) {
    // In Live mode links already opened on mousedown (see liveMouseDown); here the click only stops the browser following href.
    box.addEventListener('click', e => (box === Q.live ? e.target.closest('a.wl, a.tag, a[href="#"]') && e.preventDefault() : previewClick(e)));
    box.addEventListener('change', e => {
      const c = e.target; if (!c.matches('input[type=checkbox][data-i]')) return;
      const b = c.closest('.blk[data-s]');
      toggleTask(+c.dataset.i, Q.active, b ? +b.dataset.s : 0, b ? +b.dataset.e : undefined);
    });
  }
  Q.view.addEventListener('dblclick', e => { if (mode === 'read' && !e.target.closest('a,input')) setMode('live'); });
  Q.live.addEventListener('mousedown', e => liveMouseDown(e, Q));
  Q.live.addEventListener('auxclick', e => { const a = e.target.closest('a.wl'); if (a && e.button === 1) { e.preventDefault(); openLink(a.dataset.t, a.dataset.h, { newTab: true }); } });
  Q.live.addEventListener('scroll', () => { if (!ac.hidden) hideAc(); });
  Q.richEl.addEventListener('scroll', () => { if (!ac.hidden) hideAc(); });
  // Clicking the empty space around the text puts the cursor at the end, as in a page.
  Q.richEl.addEventListener('mousedown', e => { if (e.target === Q.richEl && Q.rich) { e.preventDefault(); Q.rich.focus('end'); } });
  el.querySelector('.pnew').addEventListener('click', newNote);
  wireCustom(Q); wireRecipes(Q); wireMovies(Q); wireBooks(Q); wireObjects(Q); wireDayhead(Q); wireTasks(Q); wireTrackers(Q); wireLists(Q); wireHighlights(Q); wireAreas(Q);
  panes.push(Q); $('#panes').append(el);
  return Q;
}
function renderTabs(Q) {
  Q.el.querySelector('.tabs').innerHTML = Q.tabs.map(p => `<div class="tab${p === Q.active ? ' on' : ''}" data-p="${esc(p)}" title="${esc(p)}" role="tab" aria-selected="${p === Q.active}"><span>${esc(labelOf(p))}</span><button class="x" aria-label="Close ${esc(labelOf(p))}" title="Close tab">×</button></div>`).join('')
    + (panes.length > 1 ? '<button class="pclose" title="Close this pane">Close pane</button>' : '');
}
function paintPane(Q, keep) {
  if (isDaily(Q.active)) ensureDaily(Q.active);
  const n = notes.get(Q.active), o = isObj(Q.active);
  Q.el.querySelector('.pbody').className = 'pbody ' + (o ? 'obj' : mode);
  Q.el.classList.toggle('blank', !n && !o);
  if (!isDaily(Q.active)) Q.act?.remove();
  if (Q.cxLive && customId(Q.active) !== Q.cxLive.id) cxLiveDrop(Q);
  renderDayhead(Q); renderAreaBar(Q);
  if (o) { Q.shown = null; Q.lv = null; renderObject(Q); return; }
  if (!n) { Q.shown = null; Q.lv = null; return; }
  Q.shown = n.body;
  if (!(keep && document.activeElement === Q.ed)) setVal(Q.ed, n.body);
  if (mode === 'split' || mode === 'read') renderView(Q);
  if (mode === 'live') { if (richOK) renderRich(Q); else if (!(keep && Q.lv)) renderLive(Q); }
  dayActPlace(Q);
}
// Repaint every pane showing note p; the pane being typed in (except) keeps its text box as it is.
function repaintNote(p, except) { for (const Q of panes) if (Q.active === p) paintPane(Q, Q === except); }
function layoutPanes() {
  $('#panes').className = 'n' + panes.length;
  for (const Q of panes) { Q.el.classList.toggle('focus', Q === P && panes.length > 1); renderTabs(Q); }
}
function saveLayout() {
  if (persistLayout) LS.set(K('cortexui.layout'), { panes: panes.map(Q => ({ tabs: Q.tabs.filter(p => !isNewObj(p)), active: isNewObj(Q.active) ? null : Q.active })), focus: panes.indexOf(P) });
}
function focusPane(Q, force) {
  if (!Q || (P === Q && !force)) return;
  P = Q; cur = Q.active; viewEl = Q.view;
  ed = Q.lv?.ta && document.activeElement === Q.lv.ta ? Q.lv.ta : Q.ed;
  for (const x of panes) { x.el.classList.toggle('focus', x === Q && panes.length > 1); x.el.classList.toggle('cur', x === Q); }
  if (cur) LS.set(K('cortexui.cur'), cur);
  if (isDaily(cur)) { const d = dayOf(cur); if (d.getMonth() !== calMonth.getMonth() || d.getFullYear() !== calMonth.getFullYear()) calMonth = new Date(d.getFullYear(), d.getMonth(), 1); }
  showHeader(); renderSide(); renderMargin(); renderStat(); saveLayout();
}
function setActive(Q, p, opts = {}) {
  if (!Q.tabs.includes(p)) {
    const i = Q.tabs.indexOf(Q.active);
    if (opts.newTab || i < 0) Q.tabs.splice(i < 0 ? Q.tabs.length : i + 1, 0, p); else Q.tabs[i] = p;
  }
  const same = Q.active === p;
  if (!same) { Q.edit = isNewObj(p); Q.draft = null; }
  Q.active = p; Q.lv = null;
  renderTabs(Q); paintPane(Q);
  if (!same) { Q.ed.scrollTop = Q.view.scrollTop = Q.live.scrollTop = Q.obj.scrollTop = 0; }
  focusPane(Q, true);
}
function splitPane() {
  if (panes.length >= 4) { toast('You can have up to 4 panes, so it opened in a new tab instead.'); return null; }
  const Q = makePane({}); layoutPanes(); paintPane(Q);
  return Q;
}
function closeTab(Q, p) {
  const i = Q.tabs.indexOf(p); if (i < 0) return;
  Q.tabs.splice(i, 1);
  if (Q.active === p) { Q.active = Q.tabs[Math.min(i, Q.tabs.length - 1)] ?? null; Q.lv = null; }
  if (!Q.tabs.length && panes.length > 1) return closePane(Q);
  renderTabs(Q); paintPane(Q);
  if (Q === P) focusPane(Q, true); else saveLayout();
}
function closePane(Q) {
  if (panes.length < 2) return;
  const i = panes.indexOf(Q); panes.splice(i, 1); Q.rich?.destroy(); Q.rich = null; cxLiveDrop(Q); Q.el.remove();
  if (P === Q) P = null;
  layoutPanes();
  focusPane(P || panes[Math.min(i, panes.length - 1)], true);
}
function open(p, opts = {}) {
  if (!exists(p)) return;
  ensureDaily(p);
  if (view !== 'note') showView('note');
  let Q = P;
  if (opts.split) { const S = splitPane(); if (S) Q = S; else opts = { ...opts, newTab: true }; }
  setActive(Q, p, opts);
  if (opts.heading) setTimeout(() => jumpHeading(opts.heading), 30);
  if (opts.focusTitle) { titleEl.focus(); titleEl.select(); }
  else if (opts.focusEd) {
    if (isObj(p)) {}
    else if (mode === 'live') liveFocusEnd(Q);
    else if (mode !== 'read') { Q.ed.focus(); Q.ed.setSelectionRange(Q.ed.value.length, Q.ed.value.length); }
  }
  document.body.classList.remove('s-open', 'm-open');
}
function previewClick(e) {
  const a = e.target.closest('a');
  if (a?.classList.contains('wl')) { e.preventDefault(); openLink(a.dataset.t, a.dataset.h, e.ctrlKey || e.metaKey ? { newTab: true } : {}); return; }
  if (a?.classList.contains('tag')) { e.preventDefault(); $('#q').value = '#' + a.dataset.tag; renderSide(); document.body.classList.add('s-open'); return; }
  if (a && a.getAttribute('href') === '#') e.preventDefault();
}

// ---------- right-click menu on a note ----------
let ctxPath = null;
function showCtx(p, x, y) {
  ctxPath = p; toggleMenu(false);
  const m = $('#ctx'), sp = m.querySelector('[data-c=split]');
  sp.disabled = panes.length >= 4;
  sp.textContent = panes.length >= 4 ? 'Open in split view (4 panes is the most)' : 'Open in split view';
  m.hidden = false;
  m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8)) + 'px';
  m.querySelector('button').focus({ preventScroll: true });
}
function hideCtx() { $('#ctx').hidden = true; }
$('#ctx').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const c = b.dataset.c, p = ctxPath; hideCtx(); if (!p || !exists(p)) return;
  if (c === 'open') open(p);
  if (c === 'tab') open(p, { newTab: true });
  if (c === 'split') open(p, { split: true });
  if (c === 'window') window.open(location.pathname + '#open=' + encodeURIComponent(p), '_blank', 'noopener');
});
$('#ctx').addEventListener('keydown', e => {
  const bs = [...$('#ctx').querySelectorAll('button:not(:disabled)')], i = bs.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]?.focus(); }
  if (e.key === 'Escape') hideCtx();
});
function openLink(t, h, extra = {}) {
  const r = getIdx().res(t);
  if (r) return open(r, { heading: h, ...extra });
  createNote(cleanPath(t), `# ${nameOf(cleanPath(t))}\n\n`, { focusEd: true, ...extra });
}
function createNote(p, body = '', opts = { focusTitle: true }) {
  p = uniquePath(cleanPath(p) || 'Untitled');
  notes.set(p, { path: p, body, mtime: 0, base: 0 });
  invalidate(); schedule(p, 0); open(p, opts);
  return p;
}
function newNote() { const d = cur && !isObj(cur) && !isDaily(cur) ? dirOf(cur) : ''; createNote((d ? d + '/' : '') + 'Untitled', '', { focusTitle: true }); }
// The journal: today's note, and stepping a day at a time. A day is only saved once something is written in it.
function today(opts = { focusEd: true }) { open(dailyPath(localDate()), opts); }
function openDay(k, Q = P) {
  const d = dayOf(Q?.active) || new Date();
  open(dailyPath(new Date(d.getFullYear(), d.getMonth(), d.getDate() + k)));
}
function jumpHeading(h) {
  const target = slug(h), Q = P; if (!Q) return;
  if (mode === 'live' && richOK) { Q.rich?.jumpTo(target); return; }
  if (mode === 'live') { const el = Q.live.querySelector('#h-' + CSS.escape(target)); if (el) el.scrollIntoView({ block: 'start' }); return; }
  if (mode !== 'edit') { const el = Q.view.querySelector('#h-' + CSS.escape(target)); if (el) el.scrollIntoView({ block: 'start' }); }
  if (mode !== 'read') {
    const E = Q.ed, lines = E.value.split('\n'); let pos = 0;
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^#{1,6}\s+(.*)$/);
      if (m && slug(m[1]) === target) {
        const lh = parseFloat(getComputedStyle(E).lineHeight) || 25;
        E.scrollTop = Math.max(0, i * lh - 40);
        if (mode === 'edit') { E.focus({ preventScroll: true }); E.setSelectionRange(pos, pos); }
        break;
      }
      pos += lines[i].length + 1;
    }
  }
}
const renderLater = debounce((p, src) => repaintNote(p, src), 120);
const marginLater = debounce(() => { renderMargin(); renderSide(); }, 500);
function afterEdit(now, src = P) { invalidate(); repaintHl(); repaintDayAct(); if (panes.some(Q => Q.active === '@tasks')) repaintTasks(); if (panes.some(Q => Q.active === '@daily')) repaintDaily(); if (now) { repaintNote(cur, null); renderMargin(); renderSide(); } else { renderLater(src?.active ?? cur, src); marginLater(); } renderStat(); }

async function renameCurrent(input) {
  const from = cur; if (!from) return;
  let raw = input.trim();
  const to = cleanPath(raw.includes('/') ? raw : (dirOf(from) ? dirOf(from) + '/' : '') + raw);
  if (!to || to === from) { titleEl.value = nameOf(from); return; }
  if (notes.has(to) && to.toLowerCase() !== from.toLowerCase()) { toast(`There is already a note called “${to}”.`); titleEl.value = nameOf(from); return; }
  await flushAll();
  const I = getIdx();
  try {
    const n = notes.get(from), m = notes.get(from).mtime ? await api.rename(from, to) : 0;
    notes.delete(from); n.path = to; if (m) n.mtime = n.base = m; notes.set(to, n);
    if (!m) schedule(to, 0);
  } catch (e) { toast('Could not rename: ' + e.message); titleEl.value = nameOf(from); return; }
  cur = to; LS.set(K('cortexui.cur'), to); invalidate();
  for (const Q of panes) {
    Q.tabs = [...new Set(Q.tabs.map(x => (x === from ? to : x)))];
    if (Q.active === from) Q.active = to;
  }
  const target = getIdx().linkName(to);
  let count = 0;
  for (const [p, o] of notes) {
    const nb = o.body.replace(WL, (m, bang, t, h, alias) => I.res(t.trim()) === from ? `${bang}[[${target}${h || ''}${alias != null ? '|' + alias : ''}]]` : m);
    if (nb !== o.body) { o.body = nb; touch(p); if (p !== to) count++; }
  }
  invalidate();
  for (const Q of panes) { renderTabs(Q); if (Q !== P) paintPane(Q); }
  open(to);
  if (count) toast(`Renamed, and updated links in ${count} other note${count > 1 ? 's' : ''}.`);
}
async function deleteCurrent() {
  const p = cur; if (!p) return;
  await flushAll();
  const n = notes.get(p);
  try { if (n.mtime) await api.remove(p); } catch (e) { return toast('Could not delete: ' + e.message); }
  notes.delete(p); invalidate();
  for (const Q of [...panes]) closeTab(Q, p);
  if (!P.active) today({}); else focusPane(P, true);
  toast(`Deleted “${labelOf(p)}”.`, 'Undo', () => {
    if (notes.has(p)) return;
    notes.set(p, { path: p, body: n.body, mtime: 0, base: 0 }); invalidate(); schedule(p, 0); open(p);
  });
}

// ---------- margin: backlinks, mentions, links out, outline ----------
function lineSnips(body, test, max = 2) {
  const out = [];
  for (const line of body.split('\n')) { if (test(line)) { out.push(line.trim().replace(/^[-*+>#\s]+/, '').slice(0, 160)); if (out.length >= max) break; } }
  return out;
}
// A line of a note shown as a snippet: no markdown symbols, links highlighted by name.
function snipHtml(s) {
  s = s.replace(/^\s*(#{1,6}\s+|>\s*|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)/, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(^|[^\w*])[*_]([^*_\s][^*_]*?)[*_](?!\w)/g, '$1$2').replace(/~~(.+?)~~/g, '$1').replace(/`([^`]+)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(HL_RE, '$1');
  return esc(s).replace(/!?\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|([^\]]+))?\]\]/g, (m, t, h, al) => `<mark>${al || t}</mark>`);
}
// The blocks of a note that hold a line passing test: a paragraph, or a list item with the items under it,
// or a heading with the paragraph after it. Up to max blocks, each cut near limit characters, as lines of text.
function linkBlocks(body, test, max = 2, limit = 320) {
  const lines = stripCode(body).split('\n'), out = [], used = new Set();
  const ind = l => l.match(/^\s*/)[0].replace(/\t/g, '    ').length;
  const isItem = l => /^\s*([-*+]|\d+[.)])\s/.test(l), isHead = l => /^\s*#{1,6}\s/.test(l), blank = l => !l.trim();
  const isRule = l => /^\s*(---|\*\*\*|___)\s*$/.test(l);
  for (let i = 0; i < lines.length && out.length < max; i++) {
    if (used.has(i) || !test(lines[i])) continue;
    let a = i, b = i;
    if (isItem(lines[i])) {
      const d = ind(lines[i]);
      while (b + 1 < lines.length && !blank(lines[b + 1]) && ind(lines[b + 1]) > d) b++;
    } else if (isHead(lines[i])) {
      let j = i + 1; while (j < lines.length && blank(lines[j])) j++;
      if (j < lines.length && !isHead(lines[j]) && !isRule(lines[j])) { b = j; while (b + 1 < lines.length && !blank(lines[b + 1]) && !isHead(lines[b + 1]) && (isItem(lines[j]) || !isItem(lines[b + 1]))) b++; }
    } else {
      while (a > 0 && !blank(lines[a - 1]) && !isHead(lines[a - 1]) && !isItem(lines[a - 1]) && !isRule(lines[a - 1])) a--;
      while (b + 1 < lines.length && !blank(lines[b + 1]) && !isHead(lines[b + 1]) && !isItem(lines[b + 1]) && !isRule(lines[b + 1])) b++;
    }
    const blk = []; let n = 0;
    for (let k = a; k <= b; k++) {
      used.add(k);
      const t = lines[k].trim(); if (!t || isRule(lines[k])) continue;
      if (n >= limit) { blk[blk.length - 1].t += ' …'; break; }
      let piece = t;
      if (n + t.length > limit) { piece = t.slice(0, Math.max(40, limit - n)); const sp = piece.lastIndexOf(' '); if (sp > 30) piece = piece.slice(0, sp); piece += ' …'; }
      blk.push({ t: piece, sub: k > a && isItem(lines[k]) && ind(lines[k]) > ind(lines[a]) }); n += piece.length;
      if (piece.endsWith(' …')) break;
    }
    if (blk.length) out.push(blk);
  }
  return out;
}
// A note that links to something, as a card: its title, then the blocks that hold the link.
function linkRefCard(p, me, { title, icon = '' } = {}) {
  const I = getIdx(), n = notes.get(p);
  const blocks = n ? linkBlocks(n.body, l => [...l.matchAll(WL)].some(m => I.res(m[2].trim()) === me)) : [];
  const html = blocks.map(b => `<span class="lrblk">${b.map(x => `<span class="lrln${x.sub ? ' sub' : ''}">${snipHtml(x.t)}</span>`).join('')}</span>`).join('');
  return `<button class="lref" data-p="${esc(p)}"><b>${icon}${title ?? esc(labelOf(p, true))}</b>${html}</button>`;
}
function renderMargin() {
  renderTrackerPanel(); renderCxLogPanel(); renderHlMargin(); renderPropPanel();
  const n = notes.get(cur);
  if (!n || view !== 'note') { for (const id of ['#back', '#ment', '#out', '#outline']) $(id).innerHTML = cur === '@settings' ? '<p class="nil">Settings apply to the whole app; objects belong to this workspace.</p>' : cur === '@ai' ? '<p class="nil">AI settings apply to the whole app. The test console works in this workspace.</p>' : cur === '@tasks' ? '<p class="nil">Tasks are gathered from every note in this workspace.</p>' : cur === '@pages' ? '<p class="nil">Open a page to see its connections.</p>' : cur === '@daily' ? '<p class="nil">Open a day to see its connections.</p>' : cur === '@trackers' || trackerId(cur) ? '<p class="nil">Open a daily note to log trackers from this panel.</p>' : cur === '@lists' || listId(cur) ? '<p class="nil">Notes that mention a list are on its page.</p>' : defEditId(cur) || cur === '@objdef/new' ? '<p class="nil">Set up how this object works on the left.</p>' : customId(cur) || cxListId(cur) ? '<p class="nil">Notes that mention an entry are on its page, under Mentioned in.</p>' : isObj(cur) ? '<p class="nil">For people, places, links, recipes, movies and books, the notes that mention them are on their page.</p>' : '<p class="nil">Open a note to see its connections.</p>'; $('#bc').textContent = $('#mc').textContent = ''; $('#blc').textContent = '0'; return; }
  const I = getIdx();
  const back = [...(I.back.get(cur) || [])].filter(p => p !== cur).sort(cmp);
  $('#bc').textContent = back.length || ''; $('#blc').textContent = back.length;
  const hl = snipHtml;
  $('#back').innerHTML = back.length ? back.map(p => {
    const sn = lineSnips(notes.get(p).body, l => [...l.matchAll(WL)].some(m => I.res(m[2].trim()) === cur) || [...l.matchAll(MDLINK)].some(m => I.res(m[1]) === cur));
    return `<button class="ref" data-p="${esc(p)}"><b>${esc(labelOf(p, true))}</b>${sn.map(s => `<small>${hl(s)}</small>`).join('')}</button>`;
  }).join('') : '<p class="nil">No other note links here yet.</p>';

  const t = isDaily(cur) ? '' : nameOf(cur), ments = [];
  if (t.length >= 3) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${reRegex(t)}(?![\\p{L}\\p{N}])`, 'iu');
    for (const [p, o] of notes) {
      if (p === cur || back.includes(p)) continue;
      const plain = stripCode(o.body).replace(WL, ' ');
      if (re.test(plain)) ments.push({ p, sn: lineSnips(plain, l => re.test(l), 1) });
      if (ments.length >= 30) break;
    }
  }
  $('#mc').textContent = ments.length || '';
  $('#ment').innerHTML = ments.length ? ments.map(m => `<div class="ment"><button class="ref" data-p="${esc(m.p)}"><b>${esc(labelOf(m.p, true))}</b>${m.sn.map(s => `<small>${esc(s)}</small>`).join('')}</button><button class="mini" data-link="${esc(m.p)}" title="Turn the first mention into a link">Link</button></div>`).join('') : '<p class="nil">None found.</p>';

  const seen = new Set(), outs = (I.out.get(cur) || []).filter(l => { const k = (l.r || l.t).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  $('#out').innerHTML = outs.length ? outs.map(l => `<button class="chip${l.r ? '' : ' new'}" data-t="${esc(l.t)}" title="${l.r ? esc(l.r) : 'Not written yet: click to create'}">${esc(l.r ? labelOf(l.r) : l.t)}</button>`).join('') : '<p class="nil">This note links nowhere yet.</p>';

  const heads = [...stripCode(n.body).matchAll(/^(#{1,6})\s+(.+)$/gm)];
  $('#outline').innerHTML = heads.length ? heads.map(h => (t => `<button class="outl" style="--l:${h[1].length - 1}" data-h="${esc(t)}">${esc(t)}</button>`)(h[2].replace(HL_RE, '$1').trim())).join('') : '<p class="nil">Headings you write appear here.</p>';
}
function linkMention(p) {
  const o = notes.get(p), t = nameOf(cur), target = getIdx().linkName(cur);
  const re = new RegExp(`${WL.source}|\`[^\`\\n]*\`|(?<![\\p{L}\\p{N}])${reRegex(t)}(?![\\p{L}\\p{N}])`, 'giu');
  let done = false;
  o.body = o.body.replace(re, m => {
    if (done || m.startsWith('[[') || m.startsWith('![[') || m.startsWith('`')) return m;
    done = true; return m === target ? `[[${target}]]` : `[[${target}|${m}]]`;
  });
  if (done) { touch(p); invalidate(); repaintNote(p, null); renderMargin(); toast(`Linked the mention in “${nameOf(p)}”.`); }
}

function renderStat() {
  const n = notes.get(cur);
  if (!n || view !== 'note') { $('#stat').textContent = ''; return; }
  const words = (n.body.match(/[\p{L}\p{N}’']+/gu) || []).length;
  const links = (getIdx().out.get(cur) || []).length;
  const state = busy(cur) ? 'Saving…' : n.mtime ? 'Saved ' + ago(n.mtime) : 'Not saved yet';
  $('#stat').innerHTML = `<span>${words.toLocaleString()} word${words === 1 ? '' : 's'}</span><span>${n.body.length.toLocaleString()} characters</span><span>${links} link${links === 1 ? '' : 's'}</span><span>${esc(state)}</span>`;
}
function setWhere(k, text) {
  const w = $('#where'); w.dataset.k = k;
  const base = api?.kind === 'local' ? 'Saved in this browser only' : 'Saved';
  $('#whereText').textContent = text || (k === 'busy' ? 'Saving…' : k === 'ok' ? base : base);
}

// ---------- editor helpers: [[ autocomplete, lists, tab, paste images ----------
const ac = $('#ac'); let acItems = [], acSel = 0, acQ = null, acRich = null, acMake = null; // acMake: the object type a / command asked for

// ---------- Quick create: add a person, place or other object by name without leaving the note ----------
// Each object type you can create from a note. A new type only needs a line here to show up in [[ and the / menu.
const QUICK_TYPES = [
  { type: 'person', label: 'person', plural: 'People', icon: 'i-person', keys: 'person people contact someone friend', map: () => people, path: id => personPath(id), blank: () => blankPerson() },
  { type: 'place', label: 'place', plural: 'Places', icon: 'i-place', keys: 'place location business shop restaurant venue', map: () => places, path: id => placePath(id), blank: () => blankPlace() },
  // A link can be made from a name or from a pasted web address; the address's page fills in the rest.
  { type: 'link', label: 'link', plural: 'Links', icon: 'i-link', keys: 'link url bookmark website web save read later', hint: 'Paste a web address or type a name, then press Enter', map: () => links, path: id => linkPath(id), name: n => (isWebAddr(n) ? linkName(webLabel(n.trim())) : n), create: n => quickLink(n) },
  // A tracker needs a few choices (what kind, a target), so a new one opens its set-up box with the name filled in.
  { type: 'tracker', label: 'tracker', plural: 'Trackers', icon: 'i-track', keys: 'tracker habit track goal streak log measure count', map: () => trackers, path: id => trackerPath(id), create: n => openTrackerModal(null, n) },
  // A list (groceries, packing) opens straight away so items can go in.
  { type: 'list', label: 'list', plural: 'Lists', icon: 'i-list', keys: 'list shopping grocery groceries checklist packing store', map: () => lists, path: id => listPath(id), blank: () => blankList() },
  // A recipe can be made from a name, or from a pasted web address: the page's recipe is read in.
  { type: 'recipe', label: 'recipe', plural: 'Recipes', icon: 'i-recipe', keys: 'recipe cook cooking dish meal food bake', hint: 'Paste a recipe’s web address or type a name, then press Enter', map: () => recipes, path: id => recipePath(id), name: n => (isWebAddr(n) ? linkName(webLabel(n.trim())) : n), create: n => quickRecipe(n) },
  // A movie from its name: CortexUI looks it up and fills in the details and poster. A pasted address works too.
  { type: 'movie', label: 'movie', plural: 'Movies', icon: 'i-movie', keys: 'movie film cinema watch watchlist', hint: 'Type a movie name (add the year if there are several), then press Enter', map: () => movies, path: id => moviePath(id), name: n => (isWebAddr(n) ? linkName(webLabel(n.trim())) : n), create: n => quickMovie(n) },
  // A book from its title, author or ISBN: CortexUI looks it up and fills in the details and cover.
  { type: 'book', label: 'book', plural: 'Books', icon: 'i-book', keys: 'book books read reading novel isbn author', hint: 'Type a book title (add “by” and the author if there are several) or an ISBN, then press Enter', map: () => books, path: id => bookPath(id), name: n => (isWebAddr(n) ? linkName(webLabel(n.trim())) : n), create: n => quickBook(n) },
  // An area: a part of life or work (Health, Home, a project) that days, notes and objects are filed under.
  { type: 'area', label: 'area', plural: 'Areas', icon: 'i-area', keys: 'area areas domain life focus responsibility', map: () => areas, path: id => areaPath(id), blank: () => blankArea(), fromText: (name, md) => createArea(name, { description: md }).then(o => o?.name) },
  // An atomic note is a note of one idea, kept in the Atomic folder; like pages it brings its own match and create.
  { type: 'atomic', label: 'atomic note', plural: 'Atomic notes', icon: 'i-atom', keys: 'atomic idea thought insight zettel concept', match: p => isAtomic(p), name: n => atomicName(n), create: n => createAtomic('', { name: n }),
    fromText: (name, md) => createAtomic(md, { name, quiet: true }).then(p => getIdx().linkName(p)) },
  // Pages are notes, not objects, so they bring their own match and create.
  { type: 'page', label: 'page', plural: 'Pages', icon: 'i-page', keys: 'page note doc document project', match: p => isPage(p), name: n => cleanPath(n), create: n => quickPage(n) }
];
const isWebAddr = n => /^(https?:\/\/|www\.)\S+$/i.test(n.trim());
const isType = (T, p) => (T.match ? T.match(p) : objCls(p) === T.type);
// The name a new object's [[link]] gets: pages drop the few characters a page name cannot hold.
const quickName = (type, n) => quickType(type)?.name?.(n) || n;
// A new, empty page, saved now so it is listed under Pages and its [[link]] works.
function quickPage(name) {
  const p = uniquePath(cleanPath(name) || 'Untitled');
  notes.set(p, { path: p, body: '', mtime: 0, base: 0 }); invalidate(); schedule(p, 0);
  for (const R of panes) { R.rich?.refreshLinks(); if (R.active === '@pages') paintPane(R); }
  renderSide();
  toast(`Added ${nameOf(p)} to Pages.`, 'Open it', () => open(p));
}
const quickType = t => QUICK_TYPES.find(x => x.type === t);
// The / menu lists New book before New link, so /book finds the book first (links answer to "bookmark").
const slashTypes = () => { const l = QUICK_TYPES.filter(T => T.type !== 'book'), i = l.findIndex(T => T.type === 'link'), bk = quickType('book'); if (bk) l.splice(i < 0 ? l.length : i, 0, bk); return l; };
const okName = n => !!n && n.length <= 200 && !/[\[\]|#^]/.test(n);
// Saves a new object with only its name. The [[link]] is already in the note; it lights up once this is saved.
async function quickCreate(type, name) {
  const T = quickType(type); name = name.trim();
  if (!T || !okName(quickName(type, name))) return toast('A name cannot contain [ ] | # or ^.');
  if (T.create) { if (!getIdx().res(quickName(type, name))) T.create(name); return; }
  const same = [...T.map().values()].find(x => x.name.toLowerCase() === name.toLowerCase());
  if (same) return;
  let saved;
  try { saved = await api.saveObject({ ...T.blank(), type, name }); }
  catch (e) { return toast(`Could not add ${name}: ${e.message}`); }
  T.map().set(saved.id, saved); invalidate();
  for (const R of panes) { R.rich?.refreshLinks(); if (isObj(R.active) && !R.edit) paintPane(R); }
  renderSide();
  toast(`Added ${saved.name} to ${T.plural}.`, 'Add details', () => open(T.path(saved.id)));
}
const richOK = typeof CortexEditor !== 'undefined'; // the Live mode editor (public/vendor/editor.js)
function score(q, s) {
  q = q.toLowerCase(); s = s.toLowerCase(); if (!q) return 1;
  const i = s.indexOf(q); if (i >= 0) return 1000 - i * 2 - s.length / 50;
  let j = 0, sc = 0, last = -2;
  for (let k = 0; k < s.length && j < q.length; k++) if (s[k] === q[j]) { sc += k === last + 1 ? 3 : 1; last = k; j++; }
  return j === q.length ? sc : 0;
}
function rank(q, limit = 12) {
  const all = [...[...notes.keys()].filter(p => !isBlank(notes.get(p))), ...[...people.keys()].map(personPath), ...[...places.keys()].map(placePath), ...[...links.keys()].map(linkPath), ...[...trackers.keys()].map(trackerPath), ...[...lists.keys()].map(listPath), ...[...recipes.keys()].map(recipePath), ...[...movies.keys()].map(moviePath), ...[...books.keys()].map(bookPath), ...[...areas.keys()].map(areaPath), ...[...customs.keys()].map(customPath)];
  return all.map(p => ({ p, s: objCls(p) ? (k => k && k + 2)(score(q, labelOf(p))) : Math.max(score(q, nameOf(p)), score(q, p) - 5) })).filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s || mtimeOf(b.p) - mtimeOf(a.p)).slice(0, limit).map(x => x.p);
}
function caretXY() {
  const s = getComputedStyle(ed), m = document.createElement('div');
  for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'letterSpacing', 'tabSize', 'boxSizing']) m.style[k] = s[k];
  Object.assign(m.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', width: ed.clientWidth + 'px', top: '0', left: '0' });
  m.textContent = ed.value.slice(0, ed.selectionStart);
  const sp = document.createElement('span'); sp.textContent = '​'; m.append(sp); document.body.append(m);
  const r = ed.getBoundingClientRect(), x = r.left + sp.offsetLeft - ed.scrollLeft, y = r.top + sp.offsetTop + sp.offsetHeight - ed.scrollTop;
  m.remove(); return { x, y };
}
function updateAc() {
  if (document.activeElement !== ed) return hideAc();
  const m = ed.value.slice(0, ed.selectionStart).match(/\[\[([^\[\]\n|#]*)$/);
  if (!m) return hideAc();
  if (!fillAc(m[1])) return hideAc();
  placeAc(caretXY());
}
// The [[ suggestions for a query: notes and people, plus "link to a new note". Returns false when there is nothing to offer.
// Items are paths, or '\0name' (new note), '\x01type\0name' (new object), '\x02' (a hint, not a choice).
function fillAc(q) {
  acQ = q; acSel = 0;
  const name = acQ.trim(), exact = name && getIdx().res(name), T = acMake && quickType(acMake);
  if (T) {
    // Came from a / command such as /person: only that type is offered, and creating it comes first.
    acItems = rank(acQ, 40).filter(p => isType(T, p)).slice(0, 7);
    if (name && !exact && okName(quickName(T.type, name))) acItems.unshift('\x01' + T.type + '\0' + name);
    if (!name) acItems.unshift('\x02');
  } else {
    acItems = rank(acQ, 8);
    if (name && !exact && isWebAddr(name)) acItems.unshift('\x01link\0' + name); // a pasted address can only be a link
    else if (name && !exact) {
      // "New page" makes the page now; a name a page cannot hold only gets the plain link.
      if (okName(name) && cleanPath(name)) for (const Q of QUICK_TYPES) acItems.push('\x01' + Q.type + '\0' + name);
      else acItems.push('\0' + name);
    }
  }
  if (!acItems.length) return false;
  if (acItems[acSel] === '\x02') acSel = acItems.length > 1 ? 1 : 0;
  ac.innerHTML = acItems.map((p, i) => p[0] === '\x02'
    ? `<div class="opt hint">${esc(T.hint || `Type the ${T.label}’s name, then press Enter`)}</div>`
    : p[0] === '\x01'
    ? (([t, n]) => `<button class="opt make is${t}${i === acSel ? ' on' : ''}" data-i="${i}">New ${esc(quickType(t).label)} “${esc(quickName(t, n))}”<small>Add to ${esc(quickType(t).plural)}</small></button>`)(p.slice(1).split('\0'))
    : p[0] === '\0'
    ? `<button class="opt make${i === acSel ? ' on' : ''}" data-i="${i}">Link to new note “${esc(p.slice(1))}”</button>`
    : `<button class="opt${i === acSel ? ' on' : ''}${objCls(p) ? ' is' + objCls(p) : ''}" data-i="${i}">${esc(objCls(p) ? labelOf(p) : nameOf(p))}${personId(p) ? '<small>Person</small>' : placeId(p) ? '<small>Place</small>' : linkId(p) ? '<small>Link</small>' : listId(p) ? '<small>List</small>' : recipeId(p) ? '<small>Recipe</small>' : movieId(p) ? '<small>Movie</small>' : bookId(p) ? '<small>Book</small>' : areaId(p) ? '<small>Area</small>' : isAtomic(p) ? '<small>Atomic note</small>' : trackerId(p) ? '<small>Tracker</small>' : dirOf(p) ? `<small>${esc(dirOf(p))}</small>` : ''}</button>`).join('');
  return true;
}
// Arrow keys, Enter, Tab and Escape while the suggestions are open (used by the rich editor).
function acKey(e) {
  if (ac.hidden || !acItems.length) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); acMove(e.key === 'ArrowDown' ? 1 : -1); return true; }
  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickAc(acSel); return true; }
  if (e.key === 'Escape') { e.preventDefault(); hideAc(); return true; }
  return false;
}
function acMove(d) {
  const n = acItems.length; acSel = (acSel + d + n) % n;
  if (acItems[acSel] === '\x02' && n > 1) acSel = (acSel + d + n) % n;
  ac.querySelectorAll('.opt').forEach((o, i) => o.classList.toggle('on', i === acSel)); ac.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}

// ---------- Live mode: a rich-text editor, so no markdown shows while you write ----------
// The note is still stored as markdown. Source mode shows that markdown for anyone who wants it.
function renderRich(Q) {
  const n = notes.get(Q.active); if (!n) return;
  if (!Q.rich) {
    Q.richPath = Q.active; Q.richBody = n.body;
    Q.rich = CortexEditor.create(Q.richEl, {
      markdown: n.body,
      placeholder: 'Start writing. Type [[ to link a note or a person.',
      onChange(md) {
        const m = notes.get(Q.active); if (!m || Q.richPath !== Q.active || md === m.body) return;
        m.body = md; Q.shown = md; Q.richBody = md; touch(Q.active); afterEdit(false, Q);
      },
      onFocus() { focusPane(Q); ed = Q.ed; },
      resolve(t, embed) {
        if (embed) return { cls: findFile(t) ? '' : 'new' };
        const r = getIdx().res(t);
        return { cls: r ? objCls(r) : 'new', title: r ? labelOf(r, true) : 'Not written yet. Click to create it.', name: wlName(r, t.trim()) };
      },
      fileUrl: t => api.fileUrl(findFile(t) || t),
      fileInfo: t => fileMeta(t),
      fileCard: (t, alt) => fileCard(t, alt),
      onCrop: t => cropFile(t),
      onOpen: (t, h, newTab) => openLink(t, h, newTab ? { newTab: true } : {}),
      onTag(tag) { $('#q').value = '#' + tag; renderSide(); document.body.classList.add('s-open'); },
      onSuggest(st) {
        if (!st) { if (acRich?.Q === Q) hideAc(); return; }
        if (!fillAc(st.query)) { hideAc(); return; }
        acRich = { Q, choose: st.choose }; placeAc({ x: st.x, y: st.y });
      },
      suggestKey: e => acKey(e),
      // / menu entries such as "New person": they start a [[ link that offers to create one.
      slashItems: () => slashTypes().map(T => ({ k: 'new create add ' + T.keys, t: 'New ' + T.label, d: 'Name it now, add details later', start() { acMake = T.type; } })),
      onFiles(list) { if (pasteMixed) return false; focusPane(Q); addFiles(list, Q); return true; },
      pickFiles() { pickAndAdd(Q); },
      onContextMenu: info => onTextMenu(Q, info),
      foldKey: () => 'n:' + Q.richPath,
      spell: SP
    });
    watchPaste(Q.richEl, () => Q.rich);
    if (Q.act) dayActPlace(Q);
    return;
  }
  if (Q.richPath !== Q.active || Q.richBody !== n.body) { Q.richPath = Q.active; Q.richBody = n.body; Q.rich.setMarkdown(n.body); }
  else Q.rich.refreshLinks();
}
function placeAc({ x, y }) {
  ac.hidden = false;
  const h = ac.offsetHeight;
  ac.style.left = Math.max(8, Math.min(x, innerWidth - ac.offsetWidth - 8)) + 'px';
  ac.style.top = (y + h + 8 > innerHeight ? y - h - 28 : y + 4) + 'px';
}
function hideAc() { ac.hidden = true; acItems = []; acQ = null; acRich = null; acMake = null; }
function pickAc(i) {
  const p = acItems[i]; if (p == null || p === '\x02') return;
  const make = p[0] === '\x01' ? p.slice(1).split('\0') : null;
  const name = make ? quickName(make[0], make[1]) : p[0] === '\0' ? p.slice(1) : getIdx().linkName(p);
  if (make) quickCreate(make[0], make[1]);
  if (acRich) { const choose = acRich.choose; hideAc(); choose(name); return; }
  const s = ed.selectionStart, start = s - acQ.length;
  const closes = ed.value.slice(s, s + 2) === ']]';
  ed.setSelectionRange(start, closes ? s + 2 : s);
  insertText(name + ']]'); hideAc();
}
function insertText(str) {
  ed.focus();
  if (!document.execCommand(str ? 'insertText' : 'delete', false, str)) { ed.setRangeText(str, ed.selectionStart, ed.selectionEnd, 'end'); ed.dispatchEvent(new Event('input')); }
}
// Every text box you can type a note into (source editors and live blocks) gets the same helpers.
function wireEditor(ta, onInput, Q, live) {
  ta.addEventListener('focus', () => { focusPane(Q); ed = ta; });
  ta.addEventListener('input', () => { onInput(); updateAc(); });
  ta.addEventListener('keydown', e => editorKey(e, ta, Q, live));
  ta.addEventListener('click', e => {
    // Ctrl+click (⌘+click on a Mac) on a [[link]] you are typing in opens it, as it would once rendered.
    if ((e.ctrlKey || e.metaKey) && !ta.mirror) {
      const at = ta.selectionStart;
      for (const m of ta.value.matchAll(WL)) if (at >= m.index && at <= m.index + m[0].length) { e.preventDefault(); hideAc(); return openLink(m[2].trim(), m[3] ? m[3].slice(1) : '', {}); }
    }
    updateAc();
  });
  ta.title = /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘+click a [[link]] to open it' : 'Ctrl+click a [[link]] to open it';
  ta.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ta) hideAc(); }, 150));
  ta.addEventListener('scroll', () => { if (!ac.hidden) hideAc(); });
  ta.addEventListener('paste', e => {
    const fl = [...(e.clipboardData?.files || [])];
    if (fl.length) { e.preventDefault(); addFiles(fl, Q); }
  });
}
function editorKey(e, ta, Q, live) {
  ed = ta;
  if (!ac.hidden && acItems.length) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); acMove(e.key === 'ArrowDown' ? 1 : -1); return; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickAc(acSel); return; }
    if (e.key === 'Escape') { e.preventDefault(); hideAc(); return; }
  }
  if (live && e.key !== 'Enter' && liveKey(e, Q, ta)) { e.preventDefault(); return; }
  if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    const v = ed.value, s = ed.selectionStart, ls = v.lastIndexOf('\n', s - 1) + 1;
    if (e.shiftKey) { if (v.startsWith('  ', ls)) { ed.setSelectionRange(ls, ls + 2); insertText(''); } else if (v[ls] === '\t') { ed.setSelectionRange(ls, ls + 1); insertText(''); } }
    else if (/^\s*([-*+]|\d+[.)])\s/.test(v.slice(ls)) && ed.selectionStart === ed.selectionEnd) { const keep = s - ls; ed.setSelectionRange(ls, ls); insertText('  '); ed.setSelectionRange(ls + keep + 2, ls + keep + 2); }
    else insertText('  ');
    return;
  }
  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && ed.selectionStart === ed.selectionEnd) {
    const v = ed.value, s = ed.selectionStart, ls = v.lastIndexOf('\n', s - 1) + 1, line = v.slice(ls, s);
    const m = line.match(/^(\s*)(?:([-*+])|(\d+)([.)]))(\s+)(\[[ xX]\]\s+)?/);
    if (m) {
      e.preventDefault();
      if (line.trim() === m[0].trim()) {
        // Enter on an empty list item ends the list. In Live mode the list renders and you continue in a new paragraph.
        const le0 = v.indexOf('\n', s), le = le0 < 0 ? v.length : le0;
        if (live && Q.lv && ls > 0) { liveSplit(Q, v.slice(0, ls - 1), v.slice(le + 1)); return; }
        ed.setSelectionRange(ls, s); insertText(''); return;
      }
      insertText('\n' + m[1] + (m[3] ? (+m[3] + 1) + m[4] : m[2]) + m[5] + (m[6] ? '[ ] ' : ''));
      return;
    }
  }
  if (live && e.key === 'Enter' && liveKey(e, Q, ta)) e.preventDefault();
}
ac.addEventListener('mousedown', e => { const b = e.target.closest('.opt'); if (b) { e.preventDefault(); pickAc(+b.dataset.i); } });
// ---------- files: everything pasted, dropped or attached. @files lists them all ----------
// Paste or drop files into a note and they are attached where the cursor is; on a person, place or link page
// they are attached to that object. Every file is also listed on the Files page.
const baseName = p => p.slice(p.lastIndexOf('/') + 1);
const extOf = p => (p.match(/\.([a-z0-9]{1,10})$/i)?.[1] || '').toLowerCase();
// Matches what the server shows in the browser (pictures, PDFs, audio, video, plain text). Everything else downloads.
const canView = p => /^(png|jpe?g|gif|webp|avif|bmp|svg|ico|pdf|mp3|wav|ogg|m4a|mp4|webm|mov|txt|md|csv|tsv|log|json|xml|ya?ml|ini|conf)$/.test(extOf(p));
function fileKind(p) {
  const e = extOf(p);
  if (IMG.test(p) || e === 'ico') return 'image';
  if (e === 'pdf') return 'pdf';
  if (/^(mp4|webm|mov|mkv|avi|m4v)$/.test(e)) return 'video';
  if (/^(mp3|wav|ogg|m4a|flac|aac)$/.test(e)) return 'audio';
  if (/^(zip|rar|7z|tar|gz|tgz|bz2|xz)$/.test(e)) return 'archive';
  if (/^(xls|xlsx|ods|csv|tsv|numbers)$/.test(e)) return 'sheet';
  if (/^(ppt|pptx|odp|key)$/.test(e)) return 'slides';
  if (/^(doc|docx|odt|rtf|txt|md|pages)$/.test(e)) return 'doc';
  return 'other';
}
const KIND_LABEL = { image: 'Picture', pdf: 'PDF', video: 'Video', audio: 'Audio', archive: 'Archive', sheet: 'Spreadsheet', slides: 'Slides', doc: 'Document', other: 'File' };
const FILE_GROUPS = [['image', 'Pictures'], ['pdf', 'PDFs'], ['doc', 'Documents'], ['media', 'Audio & video'], ['archive', 'Archives'], ['other', 'Other']];
const kindGroup = k => (k === 'video' || k === 'audio' ? 'media' : k === 'sheet' || k === 'slides' ? 'doc' : k);
const fmtSize = n => (n == null ? '' : n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB' : (n / 1073741824).toFixed(1) + ' GB');
const fmtDay = t => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const dlUrl = p => api.fileUrl(p) + (api.fileUrl(p).includes('?') ? '&' : '?') + 'download=1';
// Link previews keep their pictures and site icons here. They are files too, but hidden on the Files page unless asked for.
const isLinkAsset = p => /(^|\/)links\//.test(p);
// The same reading of ![[photo.png|center|480]] as the editor's: alignment, width and alt text.
function imgOpts(alias) {
  let align = '', width = 0; const rest = [];
  for (const x of alias == null ? [] : String(alias).split('|')) {
    const t = x.trim().toLowerCase();
    if (['left', 'center', 'right'].includes(t)) align = t; else if (/^\d{1,4}(x\d{1,4})?$/.test(t)) width = +t.split('x')[0]; else if (x.trim()) rest.push(x.trim());
  }
  return { align, width, alt: rest.join(' ') };
}
function fileThumb(p, cls = 'fthumb') {
  const k = fileKind(p), u = esc(api.fileUrl(p));
  if (k === 'image') return `<span class="${cls}"><img src="${u}" alt="" loading="lazy"></span>`;
  if (k === 'video') return `<span class="${cls}"><video src="${u}#t=0.1" preload="metadata" muted playsinline></video><b class="fplay">▶</b></span>`;
  return `<span class="${cls} fk-${k}"><b>${esc(extOf(p).toUpperCase().slice(0, 4) || 'FILE')}</b></span>`;
}
// The card a file gets in a note, on an object page and in Read mode. Clicking opens or downloads it.
function fileCard(t, alt) {
  const f = findFile(t); if (!f) return `<span class="missing">${esc(t)} (file not found)</span>`;
  const i = fileInfo.get(f) || {}, k = fileKind(f), view = canView(f);
  const meta = [KIND_LABEL[k], fmtSize(i.size), i.created ? 'Attached ' + fmtDay(i.created) : ''].filter(Boolean).join(' · ');
  return `<a class="gfile fk-${k}" href="${esc(view ? api.fileUrl(f) : dlUrl(f))}"${view ? ' target="_blank" rel="noopener"' : ` download="${esc(baseName(f))}"`} title="${view ? 'Open in a new tab' : 'Download'} ${esc(baseName(f))}">`
    + `${fileThumb(f)}<span class="gfile-b"><b>${esc(alt || baseName(f))}</b><small>${esc(meta)}</small></span><span class="gfile-go">${view ? 'Open ↗' : 'Download ↓'}</span></a>`
    + (k === 'audio' ? `<audio controls preload="none" src="${esc(api.fileUrl(f))}"></audio>` : '');
}
// A picture in Read mode and on object pages: sized and aligned as in the editor; clicking opens it in a new tab.
function imageHtml(f, alias) {
  const o = imgOpts(alias), u = esc(api.fileUrl(f));
  return `<span class="gimg" data-align="${o.align}"><a href="${u}" target="_blank" rel="noopener"><img class="wl-embed" src="${u}" alt="${esc(o.alt || baseName(f))}"${o.width ? ` style="width:${o.width}px"` : ''}></a></span>`;
}
function fileMeta(t) {
  const f = findFile(t); if (!f) return {};
  const i = fileInfo.get(f) || {};
  return { path: f, url: api.fileUrl(f), dlUrl: dlUrl(f), created: i.created, size: i.size, mime: i.mime };
}

// Upload, then attach: into the note open in pane Q, onto the object open there, or only to Files.
async function addFiles(list, Q = P) {
  if (!api.upload) return toast('Files can be added when CortexUI runs on your server.');
  list = [...list];
  const mds = list.filter(f => /\.(md|markdown)$/i.test(f.name || ''));
  if (mds.length) importFiles(mds); // dropped .md files become notes, as before
  list = list.filter(f => !mds.includes(f)); if (!list.length) return;
  const paths = await uploadAll(list);
  if (!paths.length) return;
  const at = Q?.active;
  if (at && !isObj(at) && notes.has(at)) {
    if (Q !== P) focusPane(Q);
    for (const p of paths) {
      if (mode === 'read') setMode('live');
      if (mode === 'live' && richOK) { if (!P.rich) renderRich(P); P.rich.insertEmbed(nameOf(p)); continue; }
      if (mode === 'live' && !(P.lv?.ta && ed === P.lv.ta)) liveFocusEnd(P);
      else if (mode !== 'live' && ed !== P.ed) ed = P.ed;
      insertText(`![[${nameOf(p)}]]\n`);
    }
  } else if (at && (personId(at) || placeId(at) || linkId(at) || (recipeId(at) && at !== '@recipe/new') || (movieId(at) && at !== '@movie/new') || (bookId(at) && at !== '@book/new'))) await attachToObject(Q, paths);
  else toast(paths.length === 1 ? `Added ${baseName(paths[0])} to Files.` : `Added ${paths.length} files to Files.`, at === '@files' ? '' : 'Open Files', () => open('@files'));
  repaintFiles();
}
const objOf = p => { const type = personId(p) ? 'person' : placeId(p) ? 'place' : linkId(p) ? 'link' : recipeId(p) ? 'recipe' : movieId(p) ? 'movie' : bookId(p) ? 'book' : null; return type ? { type, o: objMap(type).get(personId(p) || placeId(p) || linkId(p) || recipeId(p) || movieId(p) || bookId(p)) } : {}; };
async function changeObjFiles(Q, fn) {
  const { type, o } = objOf(Q.active); if (!o) return;
  if (Q.edit && Q.draft) { Q.draft.files = fn(Q.draft.files || []); return reform(Q); }
  let base = o;
  for (let tries = 0; tries < 2; tries++) {
    try {
      const saved = await api.saveObject({ ...base, type, base: base.mtime, files: fn(base.files || []) });
      objMap(type).set(saved.id, saved); paintPane(Q); repaintFiles(); return saved;
    } catch (e) { if (e.message === 'conflict' && e.remote) { base = e.remote; objMap(type).set(base.id, base); continue; } toast('Could not change the files: ' + e.message); return; }
  }
}
async function attachToObject(Q, paths) {
  const saved = await changeObjFiles(Q, l => [...new Set([...l, ...paths])]);
  if (saved) toast(paths.length === 1 ? `Attached ${baseName(paths[0])} to ${saved.name}.` : `Attached ${paths.length} files to ${saved.name}.`);
}
function pickAndAdd(Q) { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.onchange = () => i.files.length && addFiles([...i.files], Q); i.click(); }
// The Files section on a person, place or link page.
function objFiles(o) {
  const l = (o.files || []).filter(f => files.includes(f));
  const item = f => `<span class="gfile-wrap">${fileCard(f)}<button type="button" class="ofrm" data-f="${esc(f)}" title="Remove from ${esc(o.name)} (the file stays in Files)" aria-label="Remove">✕</button></span>`;
  return `<section class="pfiles"><h2>Files <span>${l.length || ''}</span></h2>${l.length ? `<div class="gfiles">${l.map(item).join('')}</div>` : ''}`
    + `<p class="fattach"><button class="oattach"><svg><use href="#i-clip"/></svg>Attach a file</button><small>or drop or paste files anywhere on this page</small></p></section>`;
}
// Where each file is used: notes that embed or link it, and objects it is attached to (or is the photo of).
function fileUses() {
  const m = new Map(), add = (f, p) => { if (!f) return; if (!m.has(f)) m.set(f, new Set()); m.get(f).add(p); };
  for (const [p, n] of notes) {
    if (!n.body.includes('[[') && !n.body.includes('](')) continue;
    const b = stripCode(n.body);
    for (const x of b.matchAll(WL)) { const t = x[2].trim(); if (isFile(t)) add(findFile(t), p); }
    for (const x of b.matchAll(/\]\(([^)\s]+)\)/g)) { let t = x[1]; if (/^[a-z]+:/i.test(t) || /\.md$/i.test(t)) continue; try { t = decodeURI(t); } catch {} add(findFile(t.replace(/^\.?\//, '')), p); }
  }
  for (const [map, path] of [[people, personPath], [places, placePath], [links, linkPath], [recipes, recipePath], [movies, moviePath], [books, bookPath]]) for (const o of map.values()) {
    for (const f of o.files || []) add(f, path(o.id));
    for (const k of ['photo', 'image', 'icon', 'poster', 'backdrop', 'cover']) if (o[k] && files.includes(o[k])) add(o[k], path(o.id));
  }
  return m;
}
const usesHtml = (s, max = 2) => { const l = [...(s || [])]; return l.length ? l.slice(0, max).map(p => `<button class="chip fuse" data-p="${esc(p)}">${esc(labelOf(p))}</button>`).join('') + (l.length > max ? `<small>+${l.length - max}</small>` : '') : ''; };
let filesView = LS.get(K('cortexui.filesview'), 'cards'), filesSort = LS.get(K('cortexui.filessort'), { k: 'added', dir: -1 });
async function loadFilesView() {
  if (api?.kind !== 'server') return;
  try { const r = await fetch(U('api/prefs?key=files-view'), { cache: 'no-store' }); if (!r.ok) return; const v = (await r.json()).value; if (v?.view) { filesView = v.view; filesSort = v.sort || filesSort; repaintFiles(); } } catch {}
}
function saveFilesView() {
  LS.set(K('cortexui.filesview'), filesView); LS.set(K('cortexui.filessort'), filesSort);
  if (api?.kind === 'server') fetch(U('api/prefs?key=files-view'), { method: 'PUT', headers: J, body: JSON.stringify({ view: filesView, sort: filesSort }) }).catch(() => {});
  repaintFiles();
}
function repaintFiles() { for (const Q of panes) if (Q.active === '@files') paintPane(Q); renderObjList(); }
const FILE_COLS = [['name', 'Name'], ['kind', 'Type'], ['size', 'Size'], ['added', 'Attached'], ['uses', 'Used in']];
function renderFiles(Q) {
  const uses = fileUses(), all = files.slice(), assets = all.filter(isLinkAsset).length;
  Q.fassets ??= false; Q.pcat ??= '';
  const list = all.filter(f => Q.fassets || !isLinkAsset(f));
  const info = f => fileInfo.get(f) || {};
  const val = { name: f => baseName(f).toLowerCase(), kind: f => KIND_LABEL[fileKind(f)], size: f => info(f).size || 0, added: f => info(f).created || 0, uses: f => uses.get(f)?.size || 0 };
  const { k, dir } = FILE_COLS.some(c => c[0] === filesSort.k) ? filesSort : { k: 'added', dir: -1 }, sortF = val[k];
  list.sort((a, b) => { const x = sortF(a), y = sortF(b); return (typeof x === 'number' ? x - y : cmp(String(x), String(y))) * dir || cmp(baseName(a), baseName(b)); });
  const count = new Map(); for (const f of list) { const g = kindGroup(fileKind(f)); count.set(g, (count.get(g) || 0) + 1); }
  if (Q.pcat && !count.has(Q.pcat)) Q.pcat = '';
  const total = list.reduce((n, f) => n + (info(f).size || 0), 0);
  const hay = f => [baseName(f), f, KIND_LABEL[fileKind(f)], ...[...(uses.get(f) || [])].map(p => labelOf(p))].join(' ').toLowerCase();
  const openA = (f, inner, cls) => `<a class="${cls}" href="${esc(canView(f) ? api.fileUrl(f) : dlUrl(f))}"${canView(f) ? ' target="_blank" rel="noopener"' : ` download="${esc(baseName(f))}"`} title="${canView(f) ? 'Open in a new tab' : 'Download'}">${inner}</a>`;
  const acts = f => `<span class="facts">${canView(f) ? `<a href="${esc(dlUrl(f))}" download="${esc(baseName(f))}" title="Download" aria-label="Download">↓</a>` : ''}<button class="fcopy" data-f="${esc(f)}" title="Copy as ![[…]] to paste into a note" aria-label="Copy embed">⧉</button><button class="fdel" data-f="${esc(f)}" title="Delete this file" aria-label="Delete">✕</button></span>`;
  const card = f => { const i = info(f), u = uses.get(f); return `<div class="card filec" data-f="${esc(f)}" data-s="${esc(hay(f))}" data-c="${kindGroup(fileKind(f))}">${openA(f, fileThumb(f, 'fthumb big') + `<span class="cbody"><b title="${esc(f)}">${esc(baseName(f))}</b><small>${esc([KIND_LABEL[fileKind(f)], fmtSize(i.size)].filter(Boolean).join(' · '))}</small><small>${i.created ? 'Attached ' + esc(fmtDay(i.created)) : ''}</small></span>`, 'fopen')}${u?.size ? `<span class="fuses">${usesHtml(u)}</span>` : ''}${acts(f)}</div>`; };
  const table = () => {
    const head = FILE_COLS.map(([c, t]) => `<th class="c-${c}"><button class="fsort${c === k ? ' on' : ''}" data-sort="${c}" aria-label="Sort by ${t}">${t}${c === k ? (dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('') + '<th class="c-go"></th>';
    const row = f => { const i = info(f); return `<tr class="lrow filerow" data-f="${esc(f)}" data-s="${esc(hay(f))}" data-c="${kindGroup(fileKind(f))}"><td class="c-name">${openA(f, fileThumb(f, 'fthumb sm') + `<span><b>${esc(baseName(f))}</b></span>`, 'fopen')}</td><td class="c-kind">${esc(KIND_LABEL[fileKind(f)])}</td><td class="c-size">${esc(fmtSize(i.size))}</td><td class="c-added">${esc(fmtDay(i.created))}</td><td class="c-uses">${usesHtml(uses.get(f), 3)}</td><td class="c-go">${acts(f)}</td></tr>`; };
    return `<div class="ltable-wrap"><table class="ltable ftable"><thead><tr>${head}</tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`;
  };
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Files</h1><p class="sub">${list.length ? `${list.length} ${list.length === 1 ? 'file' : 'files'} · ${fmtSize(total)}` : 'No files yet'}</p></div>`
    + `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" placeholder="Search files" value="${esc(Q.pq)}" aria-label="Search files"></label>`
    + `<span class="lview" role="group" aria-label="Show files as"><button class="fviewb${filesView !== 'table' ? ' on' : ''}" data-view="cards" aria-pressed="${filesView !== 'table'}">Cards</button><button class="fviewb${filesView === 'table' ? ' on' : ''}" data-view="table" aria-pressed="${filesView === 'table'}">Table</button></span>`
    + `<button class="primary fupload"><svg><use href="#i-plus"/></svg>Upload</button></div>`
    + (count.size > 1 ? `<div class="catbar" role="group" aria-label="Filter by type"><button class="catf${Q.pcat ? '' : ' on'}" data-cat="">All</button>${FILE_GROUPS.filter(([g]) => count.has(g)).map(([g, t]) => `<button class="catf${Q.pcat === g ? ' on' : ''}" data-cat="${g}">${t} <small>${count.get(g)}</small></button>`).join('')}</div>` : '')
    + (assets ? `<label class="fassets"><input type="checkbox" class="fassetsb"${Q.fassets ? ' checked' : ''}> Show link preview pictures and site icons (${assets})</label>` : '')
    + (list.length ? (filesView === 'table' ? table() : `<div class="cards filecards">${list.map(card).join('')}</div>`) + '<p class="none nomatch" hidden>No file matches that.</p>'
      : `<div class="oempty"><svg class="big"><use href="#i-clip"/></svg><p>Every file you add to CortexUI is kept here: pictures, PDFs, documents, zips. Drop or paste a file into any note, or onto a person, place or link, and it is attached there and listed here. You can also drop files on this page or use Upload.</p></div>`);
  filterCards(Q);
}
async function deleteFile(f) {
  const r = await fetch(U('api/file?path=' + enc(f)), { method: 'DELETE' }).catch(() => null);
  if (!r || !r.ok) return toast('Could not delete ' + baseName(f) + '.');
  files = files.filter(x => x !== f); fileInfo.delete(f); repaintFiles();
  toast(`Deleted ${baseName(f)}.`);
}
// Crop a picture: drag the box or its corners. The result is saved as a new file next to the original.
function cropRect(src) {
  return new Promise(resolve => {
    const m = document.createElement('div'); m.className = 'modal gcrop';
    m.innerHTML = `<div class="box" role="dialog" aria-label="Crop the picture"><h2>Crop</h2><div class="gc-stage"><img alt=""><div class="gc-sel"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>`
      + `<p class="gc-hint">Drag the box or its corners. The original stays in Files.</p><div class="gc-row"><button class="gc-cancel">Cancel</button><button class="primary gc-ok">Crop</button></div></div>`;
    document.body.append(m);
    const img = m.querySelector('img'), sel = m.querySelector('.gc-sel'), stage = m.querySelector('.gc-stage');
    let r = { x: .1, y: .1, w: .8, h: .8 };
    const draw = () => Object.assign(sel.style, { left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%' });
    const done = v => { m.remove(); removeEventListener('keydown', key, true); resolve(v); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); guard.esc(e); } };
    addEventListener('keydown', key, true);
    img.onload = draw; img.onerror = () => { toast('Could not load the picture to crop.'); done(null); };
    img.src = src;
    sel.addEventListener('pointerdown', e => {
      e.preventDefault(); sel.setPointerCapture(e.pointerId);
      const h = e.target.dataset.h || '', b = stage.getBoundingClientRect(), r0 = { ...r }, x0 = e.clientX, y0 = e.clientY, min = .04;
      const move = ev => {
        const dx = (ev.clientX - x0) / b.width, dy = (ev.clientY - y0) / b.height;
        if (!h) { r.x = Math.min(1 - r0.w, Math.max(0, r0.x + dx)); r.y = Math.min(1 - r0.h, Math.max(0, r0.y + dy)); }
        else {
          if (h.includes('w')) { const x = Math.min(r0.x + r0.w - min, Math.max(0, r0.x + dx)); r.w = r0.w + r0.x - x; r.x = x; }
          if (h.includes('e')) r.w = Math.min(1 - r0.x, Math.max(min, r0.w + dx));
          if (h.includes('n')) { const y = Math.min(r0.y + r0.h - min, Math.max(0, r0.y + dy)); r.h = r0.h + r0.y - y; r.y = y; }
          if (h.includes('s')) r.h = Math.min(1 - r0.y, Math.max(min, r0.h + dy));
        }
        draw();
      };
      const up = () => { sel.removeEventListener('pointermove', move); sel.removeEventListener('pointerup', up); };
      sel.addEventListener('pointermove', move); sel.addEventListener('pointerup', up);
    });
    m.querySelector('.gc-cancel').onclick = () => done(null);
    const r00 = JSON.stringify(r), guard = guardModal(m, () => done(null), () => JSON.stringify(r) !== r00);
    m.querySelector('.gc-ok').onclick = () => {
      const W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(r.w * W)); c.height = Math.max(1, Math.round(r.h * H));
      c.getContext('2d').drawImage(img, r.x * W, r.y * H, r.w * W, r.h * H, 0, 0, c.width, c.height);
      const type = /\.jpe?g/i.test(src.split('?')[0]) ? 'image/jpeg' : 'image/png';
      c.toBlob(bl => done(bl), type, .92);
    };
  });
}
async function cropFile(t) {
  const f = findFile(t); if (!f || !api.upload) return null;
  const blob = await cropRect(api.fileUrl(f)); if (!blob) return null;
  const stem = baseName(f).replace(/\.[^.]+$/, '').replace(/ \(cropped\)( \d+)?$/, '');
  try { const p = await api.upload(blob, `${stem} (cropped).${blob.type === 'image/jpeg' ? 'jpg' : 'png'}`); if (!files.includes(p)) files.push(p); repaintFiles(); return nameOf(p); }
  catch (e) { toast('Could not save the cropped picture: ' + e.message); return null; }
}

// ---------- importing .md files ----------
async function importFiles(list) {
  let made = 0, last = null;
  for (const f of list) {
    if (!/\.(md|markdown|txt)$/i.test(f.name)) continue;
    const text = await f.text();
    const p = uniquePath(cleanPath((f.webkitRelativePath || f.name).replace(/\.(md|markdown|txt)$/i, '')) || 'Imported');
    notes.set(p, { path: p, body: text, mtime: 0, base: 0 }); schedule(p, 50 + made * 20); made++; last = p;
  }
  invalidate();
  if (last) open(last);
  toast(made ? `Imported ${made} note${made > 1 ? 's' : ''}.` : 'No .md files found in that selection.');
}
$('#impBtn').addEventListener('click', () => $('#imp').click());
$('#imp').addEventListener('change', e => { importFiles([...e.target.files]); e.target.value = ''; });
let dragDepth = 0;
addEventListener('dragenter', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { dragDepth++; $('#drop').hidden = false; } });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
// Files dropped anywhere are attached to what that pane shows: the note (at the end, or where they were dropped
// in the editor), the person, place or link, or only to Files. .md files are imported as notes.
const paneAt = el => panes.find(R => R.el.contains(el)) || P;
addEventListener('drop', e => {
  if (!e.dataTransfer?.files?.length) return;
  dragDepth = 0; $('#drop').hidden = true;
  if (e.defaultPrevented) return; // the editor already took them, at the spot they were dropped
  e.preventDefault();
  addFiles([...e.dataTransfer.files], paneAt(e.target));
});
// Pasting files outside a text box (on an object page or the Files page) works the same way.
document.addEventListener('paste', e => {
  const fl = [...(e.clipboardData?.files || [])];
  if (!fl.length || e.defaultPrevented || e.target.closest?.('.rich-doc, textarea, input, [contenteditable="true"]')) return;
  e.preventDefault(); addFiles(fl, paneAt(e.target));
});

// ---------- quick switcher ----------
let swItems = [], swSel = 0;
function openSw() { $('#sw').hidden = false; $('#swq').value = ''; renderSw(); $('#swq').focus(); }
function closeSw() { $('#sw').hidden = true; }
function renderSw() {
  const q = $('#swq').value.trim();
  swItems = q ? rank(q, 12) : [...notes.values()].filter(n => !isBlank(n)).sort((a, b) => (b.mtime || 0) - (a.mtime || 0)).slice(0, 10).map(n => n.path);
  if (q && !getIdx().res(cleanPath(q))) swItems.push('\0' + q);
  swSel = 0; drawSw();
}
function drawSw() {
  $('#swl').innerHTML = swItems.length ? swItems.map((p, i) => p[0] === '\0'
    ? `<button class="opt make${i === swSel ? ' on' : ''}" data-i="${i}">Create “${esc(cleanPath(p.slice(1)) || p.slice(1))}”</button>`
    : `<button class="opt${i === swSel ? ' on' : ''}" data-i="${i}">${esc(labelOf(p))}<small>${esc(personId(p) ? 'Person' : placeId(p) ? 'Place' : linkId(p) ? 'Link' : trackerId(p) ? 'Tracker' : listId(p) ? 'List' : recipeId(p) ? 'Recipe' : movieId(p) ? 'Movie' : bookId(p) ? 'Book' : areaId(p) ? 'Area' : isAtomic(p) ? 'Atomic note' : isDaily(p) ? 'Journal' : ['Page', ...dirOf(p).split('/').filter(Boolean)].join(' · '))} · edited ${esc(ago(mtimeOf(p)) || 'now')}</small></button>`).join('')
    : '<p class="nil" style="padding:10px">Type a name to create your first note.</p>';
}
function pickSw(i) {
  const p = swItems[i]; if (p == null) return; closeSw();
  if (p[0] === '\0') { const np = cleanPath(p.slice(1)); if (np) createNote(np, `# ${nameOf(np)}\n\n`, { focusEd: true }); }
  else open(p, { focusEd: true });
}
$('#swq').addEventListener('input', renderSw);
$('#swq').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!swItems.length) return; swSel = (swSel + (e.key === 'ArrowDown' ? 1 : swItems.length - 1)) % swItems.length; drawSw(); $('#swl .on')?.scrollIntoView({ block: 'nearest' }); }
  if (e.key === 'Enter') { e.preventDefault(); pickSw(swSel); }
  if (e.key === 'Escape') closeSw();
});
$('#swl').addEventListener('click', e => { const b = e.target.closest('.opt'); if (b) pickSw(+b.dataset.i); });
$('#sw').addEventListener('mousedown', e => { if (e.target.id === 'sw') closeSw(); });

// ---------- toast and menu ----------
let toastTimer;
function toast(msg, act, fn) {
  $('#toastText').textContent = msg;
  const b = $('#toastAct'); b.hidden = !act; b.textContent = act || '';
  b.onclick = () => { $('#toast').hidden = true; fn && fn(); };
  $('#toast').hidden = false; clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, act ? 8000 : 4000);
}
function toggleMenu(show) {
  const m = $('#menuPop'); m.hidden = !show; if (!show) return;
  const r = $('#moreBtn').getBoundingClientRect();
  m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px';
  m.querySelector('[data-a=move]').hidden = !cur;
  const ep = P?.active || cur; m.querySelector('[data-a=docx]').hidden = !ep || !((notes.has(ep) && !ep.startsWith('@')) || objRef(ep)?.o);
}
$('#moreBtn').addEventListener('click', e => { e.stopPropagation(); toggleMenu($('#menuPop').hidden); });
document.addEventListener('click', e => { if (!e.target.closest('#menuPop')) toggleMenu(false); if (!e.target.closest('#ctx')) hideCtx(); if (!e.target.closest('#wsPop')) $('#wsPop').hidden = true; });
document.addEventListener('contextmenu', e => { if (!e.target.closest('button[data-p], .tab')) hideCtx(); });
$('#menuPop').addEventListener('click', async e => {
  const a = e.target.closest('button')?.dataset.a; if (!a) return; toggleMenu(false);
  if (a === 'settings') return open('@settings');
  if (a === 'account') return openAcct();
  if (a === 'spelling') return openSpelling();
  if (a === 'install') return openInstall();
  if (a === 'layout') return blStart(P);
  if (a === 'docx') return exportDocx(P?.active || cur);
  if (a === 'backup') { if (api.kind !== 'server') return toast('Backups are made by the CortexUI server.'); await flushAll(); location.href = U('api/backup'); return; }
  const n = notes.get(cur); if (!n || view !== 'note') return toast('Open a note first.');
  if (a === 'copy') { try { await navigator.clipboard.writeText(n.body); toast('Copied the markdown.'); } catch { toast('Copying is blocked here. Select the text and copy it instead.'); } }
  if (a === 'download') { const u = URL.createObjectURL(new Blob([n.body], { type: 'text/markdown' })); const l = document.createElement('a'); l.href = u; l.download = nameOf(cur) + '.md'; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
  if (a === 'move') { titleEl.value = cur; titleEl.focus(); titleEl.setSelectionRange(0, dirOf(cur).length); toast('Edit the folder part, then press Enter. Use / between folders.'); }
  if (a === 'delete') deleteCurrent();
});

// ---------- Export as Word (.docx) ----------
// Every entry (notes, daily notes, people, places, links, recipes, trackers, lists, areas and custom objects) can be
// saved as a styled Word file. It follows the entry's page: its properties as a card, then its sections in order.
// Code stays real text, coloured like the app; [[links]] open the entry in CortexUI. Built in the browser (public/docx.js).
const dxUrl = p => location.origin + location.pathname + location.search + '#open=' + encodeURIComponent(p);
const dxAbs = u => new URL(u, location.href).href;
const dxDay = ms => (ms ? new Date(ms).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : '');
const dxDate = v => (v ? new Date(v + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : '');
const dxMins = m => (m == null ? '' : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + Math.round(m % 60) + ' min' : ''}` : Math.round(m) + ' min');
const dxR = s => [{ t: String(s ?? '') }];
const dxLink = (p, label) => [{ t: label, wiki: p }];
const dxJoin = (parts, sep = ', ') => parts.flatMap((r, i) => (i ? [{ t: sep }, ...r] : r));
function dxMd(body) {
  if (!String(body || '').trim()) return [];
  const el = document.createElement('div'); el.innerHTML = renderMd(body); decorate(el);
  return CortexDocx.fromHtml(el);
}
// One line of markdown as runs (a task, an item).
const dxLine = s => { const b = dxMd(s); return b[0]?.p || b[0]?.list?.[0]?.runs || dxR(s); };
// Blocks squeezed into a callout: paragraphs and list lines.
const dxParas = blocks => blocks.flatMap(b => b.p ? [b.p] : b.h ? [b.runs.map(r => ({ ...r, b: 1 }))] : b.list ? b.list.map(x => [{ t: x.check ? (x.check === 'done' ? '☑ ' : '☐ ') : '•  ', sym: 1 }, ...x.runs]) : b.code != null ? [[{ t: b.code, code: 1 }]] : b.quote ? b.quote : []);
const dxPairs = l => (l || []).filter(x => x.value).map(x => ({ x, label: x.label || x.network || '' }));
function dxProp(label, runs) { return runs && runs.length && runs.some(r => r.t || r.imgSrc) ? { label, runs } : null; }
function dxAreas(p) { const l = areasOf(p).map(id => areas.get(id)).filter(Boolean); return l.length ? { label: 'Areas', runs: dxJoin(l.map(a => dxLink(areaPath(a.id), a.name))) } : null; }
function dxMentions(me) {
  const I = getIdx(), back = [...(I.back.get(me) || [])].sort((a, c) => (isDaily(c) - isDaily(a)) || (isDaily(a) ? c.localeCompare(a) : cmp(labelOf(a), labelOf(c))));
  return back.length ? [{ section: 'Mentioned in' }, { list: back.map(q => ({ runs: dxLink(q, labelOf(q, true)) })) }] : [];
}
function dxTasks(pick) {
  const ts = sortTasks(allTasks().filter(t => isOpenT(t) && pick(t)), { sort: 'smart' });
  if (!ts.length) return [];
  return [{ section: 'Open tasks' }, { list: ts.map(t => { const m = t.raw.match(TASK_LINE); return { check: t.status, runs: [...dxLine(m ? m[4] : t.raw), { t: '   ' }, ...dxLink(t.path, labelOf(t.path, true)).map(r => ({ ...r, i: 1 }))] }; }) }];
}
const dxPhoto = f => (f ? { imgSrc: dxAbs(api.fileUrl(f)), want: 200 } : null);
const dxH = (t, h = 2) => ({ h, runs: dxR(t) });

// A custom entry: its layout's blocks, main column then side column.
function dxCustomValue(p, x) {
  if (x == null || x === '' || (Array.isArray(x) && !x.length)) return null;
  switch (p.type) {
    case 'select': return { chips: [x] };
    case 'multi': return { chips: x };
    case 'rating': return { rating: x, max: p.max || 5 };
    case 'checkbox': return { check: !!x };
    case 'url': { const u = webUrl(x); return { runs: u ? [{ t: webLabel(x), href: u }] : dxR(x) }; }
    case 'email': return { runs: [{ t: x, href: 'mailto:' + x }] };
    case 'phone': return { runs: [{ t: x, href: 'tel:' + String(x).replace(/[^\d+*#]/g, '') }] };
    case 'relation': return { runs: dxJoin(x.map(r => { const path = cxRefPath(p.target, r), n = cxRefName(p.target, r) || '(gone)'; return p.target === 'file' ? [{ t: n, href: dxAbs(api.fileUrl(r)) }] : path && exists(path) ? dxLink(path, n) : dxR(n); })) };
    case 'files': return { runs: dxJoin(x.map(f => [{ t: baseName(f), href: dxAbs(api.fileUrl(f)) }])) };
    case 'date': return { runs: dxR(dxDate(x)) };
    case 'image': case 'items': case 'log': case 'longtext': return null;
    default: return { runs: dxR(cxText(p, x)) };
  }
}
function dxCustom(o, d, path) {
  const v = o.v || {}, pg = cxPage(d), shown = l => l.filter(b => OD.shows(b, v)), all = [...shown(pg.main), ...shown(pg.side)];
  const hero = d.props.find(p => p.type === 'image' && v[p.id]);
  const propIds = [...new Set(all.filter(b => b.kind === 'props').flatMap(b => (b.props?.length ? b.props : d.props.filter(x => !OD.BIG.has(x.type)).map(x => x.id))))];
  const props = propIds.map(id => d.props.find(x => x.id === id)).filter(Boolean).map(p => { const x = dxCustomValue(p, v[p.id]); return x && { label: p.name, ...x }; }).filter(Boolean);
  const blocks = [];
  for (const b of all) {
    const p = b.prop ? d.props.find(x => x.id === b.prop) : null, title = cxBlockTitle(b, d);
    switch (b.kind) {
      case 'text': { const md = dxMd(v[p.id]); if (md.length) blocks.push(dxH(title, 3), ...md); break; }
      case 'heading': { const x = cxBval(o, b); if (String(x).trim()) blocks.push(dxH(x, b.level === 3 ? 3 : 2)); break; }
      case 'note': { const md = dxMd(cxBval(o, b)); if (md.length) blocks.push(...(b.title ? [dxH(title, 3)] : []), ...md); break; }
      case 'callout': { const x = dxParas(dxMd(cxBval(o, b))); if (x.length) blocks.push({ callout: b.tone || 'info', title: b.title || '', paras: x }); break; }
      case 'divider': blocks.push({ divider: 1 }); break;
      case 'table': {
        const { cols, rows } = cxTableData(o, b), full = rows.filter(r => r.some(c => String(c).trim()));
        blocks.push(...(b.title ? [dxH(title, 3)] : []), { table: { cols: cols.some(c => c) ? cols : null, rows: (full.length ? full : [cols.map(() => '')]).map(r => r.map(c => dxR(c))) } });
        break;
      }
      case 'items': {
        const l = Array.isArray(v[p.id]) ? v[p.id] : []; if (!l.length) break;
        blocks.push(dxH(title, 3), { list: l.map(x => ({ runs: dxLine(x.t), check: p.check ? (x.done ? 'done' : 'todo') : null })), ordered: !p.check && p.numbered });
        break;
      }
      case 'log': {
        const log = v[p.id] && typeof v[p.id] === 'object' ? v[p.id] : {}, days = Object.keys(log).sort().reverse(), goal = cxGoal(o, p), unit = p.unit ? ' ' + p.unit : '';
        const fmt = n => (p.kind === 'check' ? (n ? 'Done' : '—') : Math.round(n * 100) / 100 + unit);
        const total = Object.values(log).reduce((a, n) => a + n, 0);
        blocks.push(dxH(title, 3), { stats: [['Total', p.kind === 'check' ? days.length + ' days' : fmt(total)], ['Days logged', String(days.length)], ['Streak', cxStreak(log, localDate()) + ' days'], ...(goal != null ? [['Goal', fmt(goal) + (goal ? ` · ${Math.min(100, Math.round(total / goal * 100))}%` : '')]] : [])] });
        if (days.length) blocks.push({ table: { cols: ['Day', p.name], rows: days.slice(0, 14).map(k => [dxR(dxDate(k)), dxR(fmt(log[k]))]) } });
        break;
      }
      case 'gallery': {
        const x = v[p.id], l = (Array.isArray(x) ? x : x ? [x] : []).filter(f => !(hero && hero.id === p.id && f === v[hero.id] && p.type === 'image'));
        if (!l.length) break;
        blocks.push(dxH(title, 3), ...l.map(f => ({ p: IMG.test(f) ? [{ imgSrc: dxAbs(api.fileUrl(f)), alt: baseName(f) }] : [{ t: '📎 ' + baseName(f), href: dxAbs(api.fileUrl(f)) }] })));
        break;
      }
      case 'relation': {
        const l = Array.isArray(v[p.id]) ? v[p.id] : []; if (!l.length) break;
        blocks.push(dxH(title, 3), p.target === 'file'
          ? { list: l.map(f => ({ runs: [{ t: baseName(f), href: dxAbs(api.fileUrl(f)) }] })) }
          : { list: l.map(r => { const path2 = cxRefPath(p.target, r), n = cxRefName(p.target, r) || '(gone)'; return { runs: path2 && exists(path2) ? dxLink(path2, n) : dxR(n) }; }) });
        break;
      }
      case 'linked': for (const g of cxReverseItems(path) || []) blocks.push({ section: g.d.name }, { list: g.l.map(e => ({ runs: dxLink(customPath(e.id), e.name) })) }); break;
      case 'tasks': blocks.push(...dxTasks(t => t.links.includes(path))); break;
      case 'backlinks': blocks.push(...dxMentions(path)); break;
    }
  }
  return { kind: d.singular || d.name, icon: d.icon, photo: hero ? dxPhoto(v[hero.id]) : null, props: [...props, dxAreas(path)], blocks, footer: d.name };
}

function dxPerson(o, path) {
  const pairs = (l, pre) => dxPairs(l).map(({ x, label }) => dxProp(label || pre, pre === 'Phone' ? [{ t: x.value, href: 'tel:' + x.value.replace(/[^\d+*#]/g, '') }] : pre === 'Email' ? [{ t: x.value, href: 'mailto:' + x.value }] : dxR(x.handle || x.value)));
  return {
    kind: 'Person', icon: '👤', photo: dxPhoto(o.photo), footer: 'People',
    props: [dxProp('Nickname', o.nickname && dxR(o.nickname)), o.relationship && { label: 'Relationship', chips: [o.relationship] }, dxProp('Birthday', o.birthday && dxR(dxDate(o.birthday))),
      ...(o.anniversaries || []).map(a => dxProp(a.label || 'Anniversary', dxR(dxDate(a.date)))), ...pairs(o.phones, 'Phone'), ...pairs(o.emails, 'Email'),
      dxProp('Address', o.address && dxR(o.address)), ...(o.socials || []).filter(s => s.handle).map(s => dxProp(s.network || 'Social', dxR(s.handle))),
      o.likes?.length && { label: 'Likes', chips: o.likes }, o.dislikes?.length && { label: 'Dislikes', chips: o.dislikes },
      dxProp('Connections', o.connections?.length && dxJoin(o.connections.map(c => { const r = getIdx().res(c); return r ? dxLink(r, labelOf(r)) : dxR(c); }))), dxAreas(path)],
    blocks: [...(o.howWeMet?.trim() ? [dxH('How we met'), ...dxMd(o.howWeMet)] : []), ...(o.notes?.trim() ? [dxH('Notes'), ...dxMd(o.notes)] : []), ...dxTasks(t => t.people.includes(o.id)), ...dxMentions(path)]
  };
}
function dxPlace(o, path) {
  const pairs = (l, pre, href) => dxPairs(l).map(({ x, label }) => dxProp(label || pre, href ? [{ t: pre === 'Website' ? webLabel(x.value) : x.value, href: href(x.value) }] : dxR(x.value)));
  return {
    kind: 'Place', icon: '📍', photo: dxPhoto(o.photo), footer: 'Places',
    props: [o.category && { label: 'Category', chips: [o.category] }, dxProp('Address', o.address && dxR(o.address)), ...pairs(o.phones, 'Phone', v => 'tel:' + v.replace(/[^\d+*#]/g, '')),
      ...pairs(o.emails, 'Email', v => 'mailto:' + v), ...pairs(o.websites, 'Website', v => webUrl(v) || v), dxProp('Hours', o.hours && dxR(o.hours)),
      dxProp('People', o.people?.length && dxJoin(o.people.map(c => { const r = getIdx().res(c); return r ? dxLink(r, labelOf(r)) : dxR(c); }))), dxAreas(path)],
    blocks: [...(o.notes?.trim() ? [dxH('Notes'), ...dxMd(o.notes)] : []), ...dxTasks(t => t.links.includes(path)), ...dxMentions(path)]
  };
}
function dxLinkObj(o, path) {
  const img = o.image && /^files\//.test(o.image) ? dxPhoto(o.image) : null;
  return {
    kind: 'Link', icon: '🔗', photo: img, footer: 'Links',
    props: [dxProp('Address', o.url && [{ t: webLabel(o.url), href: o.url }]), dxProp('Site', o.site && dxR(o.site)), o.tags?.length && { label: 'Tags', chips: o.tags }, dxAreas(path)],
    blocks: [...(o.description ? [{ p: dxR(o.description) }] : []), ...(o.notes?.trim() ? [dxH('Notes'), ...dxMd(o.notes)] : []), ...dxTasks(t => t.links.includes(path)), ...dxMentions(path)]
  };
}
function dxMovie(o, path) {
  const w = o.watched || [];
  return {
    kind: 'Movie', icon: '🎬', photo: dxPhoto(o.poster), footer: 'Movies',
    props: [dxProp('Year', o.year && dxR(o.year)), dxProp('Status', MV_STATUS[o.status] && dxR(MV_STATUS[o.status])), dxProp('Collection', MV_OWN[o.own] && dxR(MV_OWN[o.own] + (o.own === 'own' && o.formats?.length ? ' (' + o.formats.join(', ') + ')' : ''))), dxProp('Runtime', o.runtime && dxR(dxMins(o.runtime))), dxProp('Rated', o.rated && dxR(o.rated)),
      o.genres?.length && { label: 'Genres', chips: o.genres }, dxProp('Directed by', o.directors?.length && dxR(o.directors.join(', '))), dxProp('Written by', o.writers?.length && dxR(o.writers.join(', '))),
      dxProp('Released', o.released && dxR(dxDate(o.released))), o.rating ? { label: 'My rating', rating: o.rating, max: 5 } : null, dxProp(o.scoreOf ? o.scoreOf + ' score' : 'Score', o.score != null && dxR(o.score + ' / 10')),
      dxProp('Watched', w.length && dxR(`${w.length === 1 ? 'Once' : w.length + ' times'}, last on ${dxDate(w[w.length - 1])}`)), dxProp('Source', o.url && [{ t: o.site || webLabel(o.url), href: o.url }]),
      o.tags?.length && { label: 'Tags', chips: o.tags }, dxAreas(path)],
    blocks: [...(o.tagline ? [{ p: [{ t: o.tagline, i: 1 }] }] : []), ...(o.description ? [{ p: dxR(o.description) }] : []), ...(o.cast?.length ? [dxH('Cast'), { p: dxR(o.cast.join(', ')) }] : []),
      ...(o.notes?.trim() ? [dxH('Notes'), ...dxMd(o.notes)] : []), ...dxTasks(t => t.links.includes(path)), ...dxMentions(path)]
  };
}
function dxBook(o, path) {
  const r = o.read || [];
  return {
    kind: 'Book', icon: '📚', photo: dxPhoto(o.cover), footer: 'Books',
    props: [dxProp('By', o.authors?.length && dxR(o.authors.join(', '))), dxProp('First published', o.year && dxR(o.year)), dxProp('Status', BK_STATUS[o.status] && dxR(BK_STATUS[o.status] + (o.status === 'reading' && o.page ? `, on page ${o.page}${o.pages ? ' of ' + o.pages : ''}` : ''))),
      dxProp('Your copy', BK_OWN[o.own] && dxR(BK_OWN[o.own] + (o.own === 'own' && o.formats?.length ? ' (' + o.formats.join(', ') + ')' : ''))), dxProp('Pages', o.pages && dxR(o.pages)),
      dxProp('Publisher', o.publisher && dxR(o.publisher + (o.published ? ', ' + o.published : ''))), dxProp('ISBN', o.isbn && dxR(o.isbn)), dxProp('Series', o.series && dxR(o.series)),
      o.genres?.length && { label: 'Genres', chips: o.genres }, o.rating ? { label: 'My rating', rating: o.rating, max: 5 } : null, dxProp(o.scoreOf ? o.scoreOf + ' rating' : "Readers' rating", o.score != null && dxR(o.score + ' / 5')),
      dxProp('Finished', r.length && dxR(`${r.length === 1 ? 'Once' : r.length + ' times'}, last on ${dxDate(r[r.length - 1])}`)), dxProp('Source', o.url && [{ t: o.site || webLabel(o.url), href: o.url }]),
      o.tags?.length && { label: 'Tags', chips: o.tags }, dxAreas(path)],
    blocks: [...(o.subtitle ? [{ p: [{ t: o.subtitle, i: 1 }] }] : []), ...String(o.description || '').split(/\n{2,}/).filter(Boolean).map(t => ({ p: dxR(t) })),
      ...(o.notes?.trim() ? [dxH('Notes'), ...dxMd(o.notes)] : []), ...dxTasks(t => t.links.includes(path)), ...dxMentions(path)]
  };
}
function dxRecipe(o, path) {
  const ing = [], steps = [];
  const lines = (l, ordered, out) => { let cur = null; for (const x of l || []) { if (x.h) { out.push(dxH(x.h, 3)); cur = null; continue; } if (!cur) { cur = { list: [], ordered }; out.push(cur); } cur.list.push({ runs: dxLine(x.t), check: ordered ? null : 'todo' }); } };
  lines(o.ingredients, false, ing); lines(o.steps, true, steps);
  const n = o.nutrition || {}, N = [['calories', 'Calories', 'kcal'], ['protein', 'Protein', 'g'], ['carbs', 'Carbs', 'g'], ['fat', 'Fat', 'g'], ['satFat', 'Saturated fat', 'g'], ['fiber', 'Fiber', 'g'], ['sugar', 'Sugar', 'g'], ['sodium', 'Sodium', 'mg'], ['cholesterol', 'Cholesterol', 'mg']].filter(([k]) => typeof n[k] === 'number');
  const made = o.made || [];
  return {
    kind: 'Recipe', icon: '🍳', photo: dxPhoto(o.photo), footer: 'Recipes',
    props: [dxProp('Servings', o.servings && dxR(o.servings + (o.yieldText ? ` (${o.yieldText})` : ''))), dxProp('Time', [o.prep != null && 'Prep ' + dxMins(o.prep), o.cook != null && 'Cook ' + dxMins(o.cook), (o.total ?? (o.prep != null || o.cook != null ? (o.prep || 0) + (o.cook || 0) : null)) != null && 'Total ' + dxMins(o.total ?? (o.prep || 0) + (o.cook || 0))].filter(Boolean).join('  ·  ') && dxR([o.prep != null && 'Prep ' + dxMins(o.prep), o.cook != null && 'Cook ' + dxMins(o.cook), 'Total ' + dxMins(o.total ?? (o.prep || 0) + (o.cook || 0))].filter(Boolean).join('  ·  '))),
      dxProp('Category', o.category && dxR(o.category)), dxProp('Cuisine', o.cuisine && dxR(o.cuisine)), o.tags?.length && { label: 'Tags', chips: o.tags },
      o.rating ? { label: 'Rating', rating: o.rating, max: 5 } : null, dxProp('Source', o.url && [{ t: o.site || webLabel(o.url), href: o.url }]), dxProp('By', o.author && dxR(o.author)),
      dxProp('Made', made.length && dxR(`${made.length === 1 ? 'Once' : made.length + ' times'}, last on ${dxDate(made[made.length - 1])}`)), dxAreas(path)],
    blocks: [...(o.description ? [{ p: dxR(o.description) }] : []), ...(ing.length ? [dxH('Ingredients'), ...ing] : []), ...(steps.length ? [dxH('Steps'), ...steps] : []),
      ...(N.length ? [dxH('Calories and macros'), { p: [{ t: n.basis === 'total' ? 'For the whole recipe' : 'Per serving', i: 1, c: '#6B7280' }] }, { table: { cols: N.map(x => x[1]), rows: [N.map(([k, , u]) => dxR(`${Math.round(n[k] * 10) / 10} ${u}`))] }, align: N.map(() => 'center') }] : []),
      ...(o.notes?.trim() ? [dxH('Notes'), ...dxMd(o.notes)] : []), ...dxMentions(path)]
  };
}
function dxTracker(o, path) {
  const log = o.log || {}, days = Object.keys(log).sort().reverse(), unit = o.unit ? ' ' + o.unit : '';
  const fmt = v => (o.kind === 'check' ? (v ? 'Done' : '—') : o.kind === 'rating' ? '★'.repeat(Math.round(v)) : Math.round(v * 100) / 100 + unit);
  const KIND = { check: 'Habit (done or not)', count: 'Count', amount: 'Amount', measure: 'Measurement', time: 'Time', rating: 'Rating' };
  const total = Object.values(log).reduce((a, n) => a + n, 0);
  return {
    kind: 'Tracker', icon: o.icon || '📈', footer: 'Trackers',
    props: [{ label: 'Kind', chips: [KIND[o.kind] || o.kind] }, dxProp('Target', o.target != null && dxR(fmt(o.target) + (o.period && o.period !== 'all' ? ' a ' + o.period : ''))), dxProp('Started', o.start && dxR(dxDate(o.start))), dxProp('Due', o.due && dxR(dxDate(o.due))), dxAreas(path)],
    blocks: [{ stats: [['Days logged', String(days.length)], ...(o.kind === 'check' || o.kind === 'rating' || o.kind === 'measure' ? [] : [['Total', fmt(total)]]), ['Streak', cxStreak(log, localDate()) + ' days'], ...(days.length ? [['Last', fmt(log[days[0]])]] : [])] },
      ...(days.length ? [dxH('Log'), { table: { cols: ['Day', 'Value', 'Note'], rows: days.slice(0, 60).map(k => [dxR(dxDate(k)), dxR(fmt(log[k])), dxR(o.memo?.[k] || '')]) }, widths: [2800, 2000, 4560] }] : []),
      ...(o.notes?.trim() ? [dxH('Notes'), ...dxMd(o.notes)] : []), ...dxMentions(path)]
  };
}
function dxList(o, path) {
  const items = [...(o.items || [])].sort((a, b) => a.order - b.order), blocks = [];
  const row = x => ({ check: x.done ? 'done' : 'todo', runs: [...dxR(x.text), ...(x.note ? [{ t: '  ' + x.note, i: 1, c: '#6B7280' }] : [])] });
  for (const s of [{ id: '', name: '' }, ...(o.sections || [])]) {
    const l = items.filter(x => !x.done && (x.sec || '') === s.id); if (!l.length) continue;
    if (s.name) blocks.push(dxH(s.name)); blocks.push({ list: l.map(row) });
  }
  const done = items.filter(x => x.done); if (done.length) blocks.push(dxH('Completed'), { list: done.map(row) });
  return { kind: 'List', icon: o.icon || '🛒', footer: 'Lists', props: [dxProp('Items', dxR(`${items.length - done.length} to get, ${done.length} done`)), dxAreas(path)], blocks: [...blocks, ...(o.notes?.trim() ? [dxH('Notes'), ...dxMd(o.notes)] : []), ...dxMentions(path)] };
}
function dxArea(o, path) {
  const { g } = areaGroups(o.id), blocks = [];
  const add = (label, l) => { if (l.length) blocks.push(dxH(label), { list: l.map(x => ({ runs: dxLink(x.p, labelOf(x.p, true)) })) }); };
  add('Days', g.day); add('Pages', g.page); add('Atomic notes', g.atomic); for (const [k, label] of AREA_KINDS) add(label, g[k] || []);
  for (const k of Object.keys(g)) if (!['day', 'page', 'atomic', ...AREA_KINDS.map(x => x[0])].includes(k)) add(k === 'custom' ? 'Entries' : k, g[k]);
  return { kind: 'Area', icon: o.icon || '◎', footer: 'Areas', props: o.archived ? [{ label: 'Status', chips: ['Archived'] }] : [], blocks: [...(o.description?.trim() ? dxMd(o.description) : []), ...blocks] };
}
function dxNote(p) {
  const n = notes.get(p); if (!n) return null;
  let blocks = dxMd(n.body), title = isDaily(p) ? dayOf(p).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : labelOf(p);
  // The note's own # Title would say the name twice.
  const first = blocks[0]; if (first?.h === 1 && first.runs.map(r => r.t || '').join('').trim().toLowerCase() === title.toLowerCase()) blocks = blocks.slice(1);
  const dt = isDaily(p) ? dayTitle(p) : '', dir = !isDaily(p) && !isAtomic(p) ? dirOf(p) : '';
  return {
    kind: isDaily(p) ? 'Daily note' : isAtomic(p) ? 'Atomic note' : 'Page', icon: isDaily(p) ? '📅' : isAtomic(p) ? '✦' : '📄', title,
    meta: [dt, dir && 'In ' + dir.replace(/\/$/, ''), n.mtime && 'Last edited ' + dxDay(n.mtime)].filter(Boolean).join('  ·  '),
    props: [dxAreas(p)], blocks: [...blocks, ...(isDaily(p) ? [] : dxMentions(p))], footer: (isDaily(p) ? 'Daily notes' : isAtomic(p) ? 'Atomic notes' : 'Pages')
  };
}
// The model for whatever is open, or null when it is a list or a settings page rather than one entry.
function dxModel(p) {
  if (!p) return null;
  if (notes.has(p) && !p.startsWith('@')) return dxNote(p);
  const r = objRef(p); if (!r?.o) return null;
  const o = r.o, m = r.type === 'custom' ? (cxOf(o) ? dxCustom(o, cxOf(o), p) : null) : { person: dxPerson, place: dxPlace, link: dxLinkObj, recipe: dxRecipe, movie: dxMovie, book: dxBook, tracker: dxTracker, list: dxList, area: dxArea }[r.type]?.(o, p);
  if (!m) return null;
  return { ...m, title: o.name, meta: m.meta ?? [o.created && 'Created ' + dxDay(o.created), o.mtime && o.mtime !== o.created && 'last edited ' + dxDay(o.mtime)].filter(Boolean).join('  ·  ') };
}
async function exportDocx(p) {
  if (typeof CortexDocx === 'undefined') return toast('The Word export did not load. Reload the page and try again.');
  await flushAll();
  const m = dxModel(p); if (!m) return toast('Open a note or an entry to export it.');
  m.props = (m.props || []).filter(Boolean);
  m.accent = (typeof CortexTheme !== 'undefined' && CortexTheme.saved()) || '#6eaaff';
  m.linkFor = t => { const q = notes.has(t) || objRef(t) ? t : getIdx().res(t); return q ? dxUrl(q) : ''; };
  toast('Making the Word file…');
  try {
    await CortexDocx.loadImages(m);
    const bytes = CortexDocx.build(m);
    const name = (m.title || 'Export').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Export';
    const u = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const l = document.createElement('a'); l.href = u; l.download = name + '.docx'; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
    toast('Saved ' + name + '.docx');
  } catch (e) { console.error(e); toast('Could not make the Word file: ' + (e.message || e)); }
}

// ---------- username and password ----------
async function openAcct() {
  if (api.kind !== 'server') return toast('Sign-in details apply when CortexUI runs on your server.');
  let info = {};
  try { const r = await fetch('api/account', { cache: 'no-store' }); if (r.ok) info = await r.json(); } catch {}
  $('#acUser').value = info.user || '';
  for (const id of ['#acCur', '#acPw', '#acPw2']) $(id).value = '';
  $('#acCurRow').hidden = !info.auth;
  $('#acctHint').textContent = info.auth
    ? 'Change how you sign in to CortexUI. Other browsers and devices will be signed out; this one stays signed in.'
    : 'CortexUI has no password yet. Set one so signing in is required.';
  $('#acErr').hidden = true; acGuard.reset(); $('#acct').hidden = false;
  (info.auth ? $('#acCur') : $('#acUser')).focus();
}
const acErr = msg => { $('#acErr').textContent = msg; $('#acErr').hidden = false; };
$('#acCancel').addEventListener('click', () => { $('#acct').hidden = true; });
const acGuard = guardModal($('#acct'), () => { $('#acct').hidden = true; });
$('#acct').addEventListener('keydown', e => { if (e.key === 'Escape') acGuard.esc(e); });
$('#acctForm').addEventListener('submit', async e => {
  e.preventDefault();
  const user = $('#acUser').value.trim(), pw = $('#acPw').value, pw2 = $('#acPw2').value;
  if (!user) return acErr('Choose a username.');
  if (pw !== pw2) return acErr('The two new passwords are not the same.');
  if (pw && pw.length < 8) return acErr('Use a password of at least 8 characters.');
  try {
    const r = await fetch('api/account', { method: 'POST', headers: J, body: JSON.stringify({ current: $('#acCur').value, user, password: pw }) });
    if (!r.ok) return acErr(await r.text() || 'Could not save that.');
  } catch { return acErr('Could not reach CortexUI. Check the connection.'); }
  $('#acct').hidden = true;
  await flushAll();
  toast('Saved. Use your new username and password next time you sign in.');
  acctInfo = null; loadAccount();
});

// ---------- workspaces ----------
// Each workspace is a separate set of notes, people and files (its own database on the server).
let workspaces = [];
function renderWs() {
  const w = workspaces.find(x => x.id === WS);
  $('#wsName').textContent = w ? w.name : 'This browser';
  $('#wsBtn').disabled = api?.kind !== 'server';
}
async function switchWs(id) {
  await flushAll();
  LS.set('cortexui.ws', id);
  location.href = location.pathname; // a fresh start in the other workspace
}
$('#wsBtn').addEventListener('click', e => {
  e.stopPropagation();
  const m = $('#wsPop'); if (!m.hidden) { m.hidden = true; return; }
  m.innerHTML = workspaces.map(w => `<button data-ws="${esc(w.id)}" role="menuitem" class="${w.id === WS ? 'on' : ''}">${esc(w.name)}</button>`).join('')
    + '<hr><button data-wa="new" role="menuitem">New workspace…</button><button data-wa="rename" role="menuitem">Rename this workspace…</button>';
  const r = $('#wsBtn').getBoundingClientRect();
  m.hidden = false; m.style.left = r.left + 'px'; m.style.top = r.bottom + 6 + 'px';
});
$('#wsPop').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  $('#wsPop').hidden = true;
  if (b.dataset.ws) { if (b.dataset.ws !== WS) switchWs(b.dataset.ws); return; }
  const renaming = b.dataset.wa === 'rename', curW = workspaces.find(x => x.id === WS);
  const name = prompt(renaming ? 'New name for this workspace:' : 'Name for the new workspace (for example Work, or Family):', renaming ? curW?.name || '' : '');
  if (!name || !name.trim()) return;
  const r = await fetch('api/workspaces', { method: renaming ? 'PATCH' : 'POST', headers: J, body: JSON.stringify(renaming ? { id: WS, name } : { name }) });
  if (!r.ok) return toast(await r.text() || 'Could not save that.');
  const w = await r.json();
  if (renaming) { workspaces = workspaces.map(x => (x.id === w.id ? w : x)); renderWs(); toast('Renamed the workspace.'); }
  else switchWs(w.id);
});

// ---------- the daily note's header: the date, stepping between days, and whose day it is ----------
function renderDayhead(Q) {
  const d = dayOf(Q.active);
  Q.day.hidden = !d; if (!d) return;
  // Leave the header alone while its title box is being typed in, so a repaint does not eat the text.
  const ti = Q.day.querySelector('.dtitle');
  if (ti && document.activeElement === ti && Q.day.dataset.p === Q.active) return;
  Q.day.dataset.p = Q.active;
  const md = Q.active.slice(-5), events = [];
  for (const o of people.values()) {
    if (o.birthday && o.birthday.slice(5) === md) { const age = d.getFullYear() - +o.birthday.slice(0, 4); events.push({ o, text: `${o.name}'s birthday${age > 0 && age < 130 ? ` (${age})` : ''}` }); }
    for (const a of o.anniversaries || []) if (a.date.slice(5) === md) { const y = d.getFullYear() - +a.date.slice(0, 4); events.push({ o, text: `${o.name}: ${a.label || 'Anniversary'}${y > 0 ? ` (${y} year${y > 1 ? 's' : ''})` : ''}` }); }
  }
  const isToday = localDate(d) === localDate();
  Q.day.innerHTML = `<button class="dnav" data-k="-1" aria-label="Previous day" title="Previous day">‹</button>`
    + `<div class="dt"><b title="${esc(longDate(d))}">${esc(dayName(d))}</b>${isToday ? '<span class="tbadge">Today</span>' : ''}</div>`
    + `<button class="dnav" data-k="1" aria-label="Next day" title="Next day">›</button>`
    + (isToday ? '' : '<button class="dtoday">Go to today</button>')
    + `<input class="dtitle" type="text" maxlength="120" value="${esc(dayTitle(Q.active))}" placeholder="Add a title for this day (optional)" aria-label="Title for this day" title="A title makes this day stand out in lists and on the Daily notes page">`
    + (events.length ? `<div class="devents">${events.map(e => `<button class="dev" data-p="${esc(personPath(e.o.id))}">${avatar(e.o, 'xs')}<span>${esc(e.text)}</span></button>`).join('')}</div>` : '');
}
function wireDayhead(Q) {
  Q.day.addEventListener('keydown', e => {
    const ti = e.target.closest('.dtitle'); if (!ti) return;
    if (e.key === 'Enter') { e.preventDefault(); ti.blur(); }
    if (e.key === 'Escape') { ti.value = dayTitle(Q.active); ti.blur(); }
  });
  Q.day.addEventListener('focusout', e => { const ti = e.target.closest('.dtitle'); if (ti && isDaily(Q.active)) setDayTitle(Q.active, ti.value); });
  Q.day.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    focusPane(Q);
    if (b.dataset.k) openDay(+b.dataset.k, Q);
    else if (b.classList.contains('dtoday')) today({});
    else if (b.dataset.p) open(b.dataset.p, e.ctrlKey || e.metaKey ? { newTab: true } : {});
  });
}

// ---------- People ----------
const initials = s => s.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const hueOf = s => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) % 360; return h; };
function avatar(o, size = '') {
  if (o.photo) return `<span class="av ${size}"><img src="${esc(api.fileUrl(o.photo))}" alt=""></span>`;
  const n = o.name || '?';
  return `<span class="av ${size}" style="--h:${hueOf(n)}" aria-hidden="true">${esc(initials(n) || '?')}</span>`;
}
// When a yearly date (birthday, anniversary) next comes round, and how many years it will be.
function nextYearly(ds) {
  if (!ds) return null;
  const [y, m, d] = ds.split('-').map(Number), t = new Date(), t0 = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  let n = new Date(t0.getFullYear(), m - 1, d); if (n < t0) n = new Date(t0.getFullYear() + 1, m - 1, d);
  return { days: Math.round((n - t0) / 864e5), next: n, years: n.getFullYear() - y };
}
const inDays = k => (k === 0 ? 'today' : k === 1 ? 'tomorrow' : `in ${k} days`);
const monthDay = d => d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
const fullDate = ds => { const [y, m, d] = ds.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }); };
const SOCIAL = {
  Instagram: 'https://instagram.com/', X: 'https://x.com/', Facebook: 'https://facebook.com/', LinkedIn: 'https://www.linkedin.com/in/',
  TikTok: 'https://www.tiktok.com/@', Threads: 'https://www.threads.net/@', Bluesky: 'https://bsky.app/profile/', Mastodon: '',
  YouTube: 'https://www.youtube.com/@', GitHub: 'https://github.com/', Snapchat: 'https://www.snapchat.com/add/', Website: '', Other: ''
};
function socialUrl(s) {
  const h = s.handle.trim();
  if (/^https?:\/\//i.test(h)) return h;
  const base = SOCIAL[s.network];
  if (base) return base + h.replace(/^@/, '');
  if (s.network === 'Website' && /^[\w.-]+\.[a-z]{2,}(\/.*)?$/i.test(h)) return 'https://' + h;
  return null;
}
const blankPerson = () => ({ name: '', nickname: '', relationship: '', photo: '', phones: [], emails: [], address: '', birthday: '', anniversaries: [], likes: [], dislikes: [], howWeMet: '', connections: [], socials: [], notes: '' });
// Days coming up in the next month: birthdays and anniversaries across everyone.
function comingUp(limit = 8) {
  const out = [];
  for (const o of people.values()) {
    const b = nextYearly(o.birthday); if (b && b.days <= 31) out.push({ o, days: b.days, text: `${o.name}'s birthday${b.years > 0 && b.years < 130 ? `, turns ${b.years}` : ''}` });
    for (const a of o.anniversaries || []) { const n = nextYearly(a.date); if (n && n.days <= 31) out.push({ o, days: n.days, text: `${o.name}: ${a.label || 'anniversary'}${n.years > 0 ? `, ${n.years} year${n.years > 1 ? 's' : ''}` : ''}` }); }
  }
  return out.sort((a, b) => a.days - b.days).slice(0, limit);
}

function renderObject(Q) { if (Q.active === '@highlights') renderHighlights(Q); else renderObject0(Q); addCxReverse(Q); addObjHighlights(Q); injectAreaBar(Q); addCardStars(Q); blApply(Q); afInject(Q); addBackTo(Q); }
function renderObject0(Q) { if (Q.active === '@settings') return renderSettings(Q); if (Q.active === '@ai') return renderAI(Q); if (cxRender(Q)) return; if (Q.active === '@favorites') renderFavorites(Q); else if (Q.active === '@areas') renderAreas(Q); else if (areaId(Q.active)) renderArea(Q); else if (Q.active === '@atomics') renderAtomics(Q); else if (Q.active === '@tasks') renderTasks(Q); else if (Q.active === '@people') renderPeople(Q); else if (Q.active === '@places') renderPlaces(Q); else if (Q.active === '@pages') renderPages(Q); else if (Q.active === '@daily') renderDaily(Q); else if (Q.active === '@links') renderLinks(Q); else if (Q.active === '@files') renderFiles(Q); else if (Q.active === '@trackers') renderTrackers(Q); else if (Q.active === '@lists') renderLists(Q); else if (listId(Q.active)) renderList(Q); else if (Q.active === '@recipes') renderRecipes(Q); else if (recipeId(Q.active)) renderRecipe(Q); else if (Q.active === '@movies') renderMovies(Q); else if (movieId(Q.active)) renderMovie(Q); else if (Q.active === '@books') renderBooks(Q); else if (bookId(Q.active)) renderBook(Q); else if (trackerId(Q.active)) renderTracker(Q); else if (linkId(Q.active) || Q.active === '@link/new') renderLink(Q); else if (placeId(Q.active) || Q.active === '@place/new') renderPlace(Q); else renderPerson(Q); }
function renderPeople(Q) {
  const list = [...people.values()].sort((a, b) => cmp(a.name, b.name)), soon = comingUp();
  const card = o => {
    const b = nextYearly(o.birthday);
    const bd = b ? `<small class="bd">Birthday ${esc(monthDay(b.next))}${b.days <= 30 ? ', ' + inDays(b.days) : ''}</small>` : '';
    const hay = [o.name, o.nickname, o.relationship, ...(o.likes || [])].join(' ').toLowerCase();
    return `<button class="card" data-p="${esc(personPath(o.id))}" data-s="${esc(hay)}">${avatar(o, 'cimg')}<span class="cbody"><b>${esc(o.name)}</b>${o.relationship ? `<small>${esc(o.relationship)}</small>` : ''}${bd}</span></button>`;
  };
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>People</h1><p class="sub">${list.length ? list.length + (list.length === 1 ? ' person' : ' people') : 'Nobody here yet'}</p></div>`
    + `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" placeholder="Search people" value="${esc(Q.pq)}" aria-label="Search people"></label>`
    + `<button class="pimport" title="Import from a Google Contacts CSV or a vCard (.vcf) file">Import</button><input type="file" class="impfile" accept=".csv,.vcf,text/csv,text/vcard" hidden>`
    + `<button class="primary newp"><svg><use href="#i-plus"/></svg>New person</button></div>`
    + (soon.length ? `<div class="soon"><h3>Coming up</h3>${soon.map(s => `<button class="dev" data-p="${esc(personPath(s.o.id))}">${avatar(s.o, 'xs')}<span>${esc(s.text)}, <b>${inDays(s.days)}</b></span></button>`).join('')}</div>` : '')
    + (list.length ? `<div class="cards">${list.map(card).join('')}</div><p class="none nomatch" hidden>Nobody matches that.</p>`
      : `<div class="oempty"><svg class="big"><use href="#i-person"/></svg><p>Keep track of the people in your life: how you met, birthdays, what they like. Mention someone in any note with <code>[[their name]]</code>, and that note shows up on their page.</p><button class="primary newp">Add the first person</button></div>`);
  filterCards(Q);
}
function filterCards(Q) {
  const q = Q.pq.trim().toLowerCase(); let shown = 0;
  for (const c of Q.obj.querySelectorAll('.card, .lrow')) { const ok = (!q || c.dataset.s.includes(q)) && (!Q.pcat || (c.dataset.t !== undefined ? c.dataset.t.split('\n').includes(Q.pcat) : c.dataset.c === undefined || c.dataset.c === Q.pcat || (Q.active === '@pages' && c.dataset.c.startsWith(Q.pcat + '/')))); c.hidden = !ok; shown += ok; }
  const nm = Q.obj.querySelector('.nomatch'); if (nm) nm.hidden = shown > 0;
  afRun(Q);
}
function renderPerson(Q) {
  const o = people.get(personId(Q.active));
  if (!o && Q.active !== '@person/new') { Q.obj.innerHTML = '<div class="oempty"><p>This person is not here any more. They may have been deleted in another window.</p><button class="primary" data-p="@people">Back to People</button></div>'; return; }
  if (Q.edit || !o) return renderPersonForm(Q, o);
  const I = getIdx(), me = personPath(o.id);
  const sec = (title, inner, cls = '') => (inner ? `<section class="psec ${cls}"><h3>${title}</h3>${inner}</section>` : '');
  const chips = l => (l?.length ? `<div class="pchips">${l.map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div>` : '');
  const contact = [
    ...(o.phones || []).map(p => `<div class="kv"><a href="tel:${esc(p.value.replace(/[^\d+]/g, ''))}">${esc(p.value)}</a>${p.label ? `<small>${esc(p.label)}</small>` : ''}</div>`),
    ...(o.emails || []).map(p => `<div class="kv"><a href="mailto:${esc(p.value)}">${esc(p.value)}</a>${p.label ? `<small>${esc(p.label)}</small>` : ''}</div>`),
    o.address ? `<div class="kv addr">${esc(o.address)}</div>` : ''
  ].join('');
  const b = nextYearly(o.birthday);
  const dates = [
    b ? `<div class="kv"><span>${esc(fullDate(o.birthday))}</span><small>Birthday${b.years > 0 && b.years < 130 ? `, turns ${b.years} ${inDays(b.days)}` : `, ${inDays(b.days)}`}</small></div>` : '',
    ...(o.anniversaries || []).map(a => { const n = nextYearly(a.date); return `<div class="kv"><span>${esc(fullDate(a.date))}</span><small>${esc(a.label || 'Anniversary')}${n ? `, ${n.years > 0 ? n.years + ' year' + (n.years > 1 ? 's' : '') + ' ' : ''}${inDays(n.days)}` : ''}</small></div>`; })
  ].join('');
  const conIds = new Set([...(o.connections || []), ...[...people.values()].filter(x => (x.connections || []).includes(o.id)).map(x => x.id)]);
  conIds.delete(o.id);
  const cons = [...conIds].map(id => people.get(id)).filter(Boolean).sort((a, c) => cmp(a.name, c.name));
  const socials = (o.socials || []).map(s => { const u = socialUrl(s); return `<div class="kv">${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(s.handle)}</a>` : `<span>${esc(s.handle)}</span>`}<small>${esc(s.network || 'Other')}</small></div>`; }).join('');
  const md = s => (s.trim() ? `<div class="md">${renderMd(s)}</div>` : '');
  // Notes that link to this person, newest days first, then pages; and notes that only name them.
  const back = [...(I.back.get(me) || [])].sort((a, c) => (isDaily(c) - isDaily(a)) || (isDaily(a) ? c.localeCompare(a) : cmp(labelOf(a), labelOf(c))));
  const hl = snipHtml;
  const refs = back.map(p => {
    const sn = lineSnips(notes.get(p).body, l => [...l.matchAll(WL)].some(m => I.res(m[2].trim()) === me), 3);
    return `<button class="ref" data-p="${esc(p)}"><b>${esc(labelOf(p, true))}</b>${sn.map(s => `<small>${hl(s)}</small>`).join('')}</button>`;
  }).join('');
  const nameRe = o.name.length >= 3 ? new RegExp(`(?<![\\p{L}\\p{N}])${reRegex(o.name)}(?![\\p{L}\\p{N}])`, 'iu') : null;
  const ments = nameRe ? [...notes.keys()].filter(p => !back.includes(p) && !isBlank(notes.get(p)) && nameRe.test(stripCode(notes.get(p).body).replace(WL, ' '))).slice(0, 30) : [];
  const sub = [o.nickname && `“${esc(o.nickname)}”`, o.relationship && esc(o.relationship)].filter(Boolean).join(' · ');
  Q.obj.innerHTML = `<article class="pview">
    <div class="phead">${avatar(o, 'big')}<div class="pname"><h1>${esc(o.name)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div><button class="pedit">Edit</button></div>
    <div class="pgrid">
      ${sec('Contact', contact)}${sec('Dates', dates)}${sec('Likes', chips(o.likes))}${sec('Dislikes', chips(o.dislikes))}
      ${sec('Socials', socials)}${sec('Shared connections', cons.length ? `<div class="pchips">${cons.map(c => `<button class="chip pc" data-p="${esc(personPath(c.id))}">${avatar(c, 'xs')}${esc(c.name)}</button>`).join('')}</div>` : '')}
      ${(() => { const pl = [...places.values()].filter(x => (x.people || []).includes(o.id)).sort((a, c) => cmp(a.name, c.name)); return sec('Places', pl.length ? `<div class="pchips">${pl.map(x => `<button class="chip pc plc" data-p="${esc(placePath(x.id))}">${avatar(x, 'xs')}${esc(x.name)}</button>`).join('')}</div>` : ''); })()}
      ${sec('How we met', md(o.howWeMet || ''), 'wide')}${sec('Notes', md(o.notes || ''), 'wide')}
    </div>
    ${contact || dates || o.likes?.length || o.howWeMet || o.notes ? '' : '<p class="none">Nothing filled in yet. Use Edit to add contact details, birthdays, likes and more.</p>'}
    ${personTasks(o)}
    ${objFiles(o)}
    <section class="mentions"><h2>Mentioned in <span>${back.length || ''}</span></h2>${refs || `<p class="none">No notes link to ${esc(o.name)} yet. Type <code>[[${esc(o.name)}]]</code> in any note, today's for example.</p>`}
      ${ments.length ? `<h3>Named without a link</h3>${ments.map(p => `<button class="ref" data-p="${esc(p)}"><b>${esc(labelOf(p, true))}</b></button>`).join('')}` : ''}
    </section></article>`;
  Q.obj.querySelectorAll('.md').forEach(decorate);
}
function renderPersonForm(Q, o) {
  const d = (Q.draft ??= { ...blankPerson(), ...structuredClone(o || {}) });
  const v = k => esc(d[k] || '');
  const rows = (list, a, b, pa, pb, typeB = 'text') => d[list].map((r, i) => `<div class="rowf" data-list="${list}" data-i="${i}">`
    + (a === 'network' ? `<select data-f="network" aria-label="Network">${Object.keys(SOCIAL).map(n => `<option${n === r.network ? ' selected' : ''}>${n}</option>`).join('')}</select>` : `<input data-f="${a}" placeholder="${pa}" value="${esc(r[a] || '')}" aria-label="${pa}">`)
    + `<input data-f="${b}" type="${typeB}" placeholder="${pb}" value="${esc(r[b] || '')}" aria-label="${pb}"><button type="button" class="delrow" aria-label="Remove" title="Remove">×</button></div>`).join('');
  const chipBox = (k, ph, list) => `<div class="chips" data-chips="${k}">${d[k].map((x, i) => `<span class="chip">${esc(k === 'connections' ? people.get(x)?.name || '?' : x)}<button type="button" class="delchip" data-i="${i}" aria-label="Remove">×</button></span>`).join('')}<input class="chipin" placeholder="${ph}"${list ? ` list="${list}"` : ''} aria-label="${ph}"></div>`;
  Q.formBusy = true; // replacing the form blurs its inputs, and their change events must not re-enter
  setTimeout(() => { Q.formBusy = false; });
  Q.obj.innerHTML = `<form class="pform" novalidate>
    <div class="ohead"><div class="otitle"><h1>${o ? 'Edit ' + esc(o.name) : 'New person'}</h1></div><button type="button" class="pcancel">Cancel</button><button type="submit" class="primary">Save</button></div>
    <div class="frow photo">${avatar(d, 'big')}<div class="pbtns"><button type="button" class="pphoto">${d.photo ? 'Change photo' : 'Add a photo'}</button>${d.photo ? '<button type="button" class="pnophoto">Remove photo</button>' : ''}<input type="file" accept="image/*" class="pfile" hidden></div></div>
    <div class="fgrid">
      <label>Name<input data-k="name" value="${v('name')}" autocomplete="off" required></label>
      <label>Nickname<input data-k="nickname" value="${v('nickname')}" autocomplete="off"></label>
      <label>Relationship<input data-k="relationship" value="${v('relationship')}" list="relKinds" autocomplete="off" placeholder="Friend, family, work…"></label>
      <label>Birthday<input data-k="birthday" type="date" value="${v('birthday')}"></label>
    </div>
    <fieldset><legend>Phone numbers</legend>${rows('phones', 'label', 'value', 'Label, like Mobile', 'Number', 'tel')}<button type="button" class="addrow" data-list="phones">Add a phone number</button></fieldset>
    <fieldset><legend>Email addresses</legend>${rows('emails', 'label', 'value', 'Label, like Personal', 'Email', 'email')}<button type="button" class="addrow" data-list="emails">Add an email</button></fieldset>
    <label class="full">Address<textarea data-k="address" rows="2">${v('address')}</textarea></label>
    <fieldset><legend>Anniversaries and other dates</legend>${rows('anniversaries', 'label', 'date', 'What, like Wedding', 'Date', 'date')}<button type="button" class="addrow" data-list="anniversaries">Add a date</button></fieldset>
    <fieldset><legend>Likes</legend>${chipBox('likes', 'Type something and press Enter')}</fieldset>
    <fieldset><legend>Dislikes</legend>${chipBox('dislikes', 'Type something and press Enter')}</fieldset>
    <label class="full">How we met<textarea data-k="howWeMet" rows="3" placeholder="Markdown and [[links]] work here">${v('howWeMet')}</textarea></label>
    <fieldset><legend>Shared connections</legend>${chipBox('connections', people.size > (o ? 1 : 0) ? 'Type a name and press Enter' : 'Add more people first', 'peopleNames')}</fieldset>
    <fieldset><legend>Socials</legend>${rows('socials', 'network', 'handle', 'Network', 'Handle or link')}<button type="button" class="addrow" data-list="socials">Add a social account</button></fieldset>
    <label class="full">Notes<textarea data-k="notes" rows="4" placeholder="Anything else worth remembering">${v('notes')}</textarea></label>
    ${o ? '<div class="dzone"><button type="button" class="pdelete">Delete this person</button></div>' : ''}
  </form>`;
}
// Let the user drag and zoom a photo inside a circle before it is uploaded. Resolves to a square JPEG, or null if cancelled.
function cropPhoto(file) {
  return new Promise(resolve => {
    const box = $('#crop'), view = $('#cropView'), img = $('#cropImg'), zoomEl = $('#cropZoom');
    const url = URL.createObjectURL(file);
    let V = 0, s0 = 1, z = 1, x = 0, y = 0, drag = null, p0 = null;
    const guard = guardModal(box, () => done(null), () => p0 !== null && [x, y, z].join() !== p0, false);
    const W = () => img.naturalWidth, H = () => img.naturalHeight, sc = () => s0 * z;
    const clamp = () => { x = Math.min(0, Math.max(V - W() * sc(), x)); y = Math.min(0, Math.max(V - H() * sc(), y)); };
    const draw = () => { clamp(); img.style.transform = `translate(${x}px,${y}px) scale(${sc()})`; };
    const zoomTo = (nz, cx = V / 2, cy = V / 2) => {
      nz = Math.min(4, Math.max(1, nz));
      const k = nz / z; x = cx - (cx - x) * k; y = cy - (cy - y) * k; z = nz; zoomEl.value = z; draw();
    };
    const done = blob => {
      box.hidden = true; URL.revokeObjectURL(url); img.removeAttribute('src');
      view.onpointerdown = view.onpointermove = view.onpointerup = view.onpointercancel = view.onwheel = null;
      zoomEl.oninput = $('#cropOk').onclick = $('#cropCancel').onclick = box.onkeydown = box.onmousedown = img.onload = img.onerror = null;
      resolve(blob);
    };
    img.onerror = () => { done(null); toast('That file could not be opened as a picture. Try a JPEG or PNG.'); };
    img.onload = () => {
      box.hidden = false;
      V = view.clientWidth; s0 = V / Math.min(W(), H()); z = 1; zoomEl.value = 1;
      x = (V - W() * s0) / 2; y = (V - H() * s0) / 2; draw(); p0 = [x, y, z].join();
      $('#cropOk').focus();
    };
    img.src = url;
    view.onpointerdown = e => { drag = { px: e.clientX, py: e.clientY, x, y }; view.setPointerCapture(e.pointerId); };
    view.onpointermove = e => { if (!drag) return; x = drag.x + e.clientX - drag.px; y = drag.y + e.clientY - drag.py; draw(); };
    view.onpointerup = view.onpointercancel = () => { drag = null; };
    view.onwheel = e => { e.preventDefault(); const r = view.getBoundingClientRect(); zoomTo(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top); };
    zoomEl.oninput = () => zoomTo(+zoomEl.value);
    $('#cropCancel').onclick = () => done(null);
    box.onmousedown = e => { if (e.target === box) guard.outside(e); };
    box.onkeydown = e => {
      if (e.key === 'Escape') guard.esc(e);
      else if (e.key.startsWith('Arrow') && e.target !== zoomEl) { e.preventDefault(); const d = 10; if (e.key === 'ArrowLeft') x += d; if (e.key === 'ArrowRight') x -= d; if (e.key === 'ArrowUp') y += d; if (e.key === 'ArrowDown') y -= d; draw(); }
    };
    $('#cropOk').onclick = () => {
      const out = 600, c = document.createElement('canvas'); c.width = c.height = out;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.drawImage(img, -x / sc(), -y / sc(), V / sc(), V / sc(), 0, 0, out, out);
      c.toBlob(b => done(b), 'image/jpeg', 0.9);
    };
  });
}
// ---------- importing contacts (Google Contacts CSV, vCard) ----------
async function importContacts(file, kind = 'person') {
  if (kind === 'place') return importPlaces(file);
  if (api.kind !== 'server') return toast('Contacts can be imported when CortexUI runs on its server.');
  let list;
  try { list = CortexContacts.read(await file.text(), file.name); } catch (e) { return toast('Could not read that file: ' + e.message); }
  if (!list.length) return toast('No contacts found in that file. Use a Google Contacts CSV export or a .vcf file.');
  const existing = [...people.values()];
  for (const c of list) {
    c.person = CortexContacts.toPerson(c);
    c.match = existing.find(o => CortexContacts.sameName(o.name, c.person.name)) || null;
    c.on = !c.business && !!c.person.name;
  }
  const box = $('#cimp'), listEl = $('#impList'), q = $('#impQ');
  const summary = c => [c.phones[0]?.value, c.emails[0]?.value, c.org].filter(Boolean).join(' · ') || 'No details';
  const row = (c, i) => `<label class="improw" data-i="${i}"><input type="checkbox"${c.on ? ' checked' : ''}><span class="who"><b>${esc(c.person.name || '(no name)')}</b><small>${esc(summary(c))}</small></span>`
    + (c.match ? '<span class="itag dup">Updates existing</span>' : '') + (c.merged > 1 ? `<span class="itag dup">${c.merged} entries merged</span>` : '')
    + (c.photoUrl || c.photoData ? '<span class="itag">Photo</span>' : '') + (c.business ? `<span class="itag biz">${c.person.name ? 'Business?' : 'No name'}</span>` : '') + '</label>';
  const ppl = list.map((c, i) => [c, i]).filter(([c]) => !c.business), biz = list.map((c, i) => [c, i]).filter(([c]) => c.business);
  listEl.innerHTML = `<div class="impsec">People (${ppl.length})</div>` + ppl.map(([c, i]) => row(c, i)).join('')
    + (biz.length ? `<div class="impsec">Probably businesses or services, left out unless you tick them (${biz.length})</div>` + biz.map(([c, i]) => row(c, i)).join('') : '');
  const merged = list.filter(c => c.merged > 1).length;
  $('#impHint').textContent = `${list.length} contacts in ${file.name}.${merged ? ` ${merged} that appeared more than once were merged.` : ''} People who are already in CortexUI get any missing details filled in, and nothing is overwritten.`;
  const count = () => { $('#impCount').textContent = `${list.filter(c => c.on).length} selected`; };
  const shown = () => [...listEl.querySelectorAll('.improw')].filter(r => !r.hidden);
  listEl.onchange = e => { const r = e.target.closest('.improw'); if (r) { list[+r.dataset.i].on = e.target.checked; count(); } };
  q.value = ''; q.oninput = () => { const s = q.value.trim().toLowerCase(); for (const r of listEl.querySelectorAll('.improw')) r.hidden = !!s && !r.textContent.toLowerCase().includes(s); };
  const setShown = v => { for (const r of shown()) { r.querySelector('input').checked = v; list[+r.dataset.i].on = v; } count(); };
  $('#impAll').onclick = () => setShown(true); $('#impNone').onclick = () => setShown(false);
  const close = () => { box.hidden = true; };
  $('#impCancel').onclick = close;
  const guard = guardModal(box, close, null, false);
  box.onmousedown = e => { if (e.target === box) guard.outside(e); };
  box.onkeydown = e => { if (e.key === 'Escape') guard.esc(e); };
  count(); box.hidden = false; q.focus();
  $('#impGo').onclick = async () => {
    const todo = list.filter(c => c.on && c.person.name);
    if (!todo.length) return toast('Tick at least one contact.');
    $('#impGo').disabled = true;
    let added = 0, updated = 0, photos = 0; const failed = [];
    for (const [k, c] of todo.entries()) {
      $('#impCount').textContent = `Importing ${k + 1} of ${todo.length}…`;
      try {
        let photo = '';
        if (!c.match?.photo) {
          if (c.photoUrl) photo = await fetch(U('api/photo-from-url'), { method: 'POST', headers: J, body: JSON.stringify({ url: c.photoUrl, name: c.person.name }) }).then(r => (r.ok ? r.json() : null)).then(j => j?.path || '').catch(() => '');
          else if (c.photoData) { const [h, b64] = c.photoData.split(','), bin = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0)); photo = await api.upload(new Blob([bin], { type: h.slice(5, h.indexOf(';')) }), c.person.name.replace(/\s+/g, '-') + (h.includes('png') ? '.png' : '.jpg')).catch(() => ''); }
          if (photo) { files.push(photo); photos++; }
        }
        let o;
        if (c.match) {
          const m = people.get(c.match.id) || c.match, p = c.person;
          o = { ...m, base: m.mtime, photo: m.photo || photo };
          for (const f of ['nickname', 'relationship', 'address', 'birthday']) if (!o[f] && p[f]) o[f] = p[f];
          const same = (f, x, y) => (f === 'phones' ? x.value.replace(/\D/g, '') === y.value.replace(/\D/g, '') : x.value.toLowerCase() === y.value.toLowerCase());
          for (const f of ['phones', 'emails']) o[f] = [...(m[f] || []), ...p[f].filter(x => !(m[f] || []).some(y => same(f, x, y)))];
          o.socials = [...(m.socials || []), ...p.socials.filter(x => !(m.socials || []).some(y => y.handle === x.handle))];
          if (p.notes && !(m.notes || '').includes(p.notes)) o.notes = [m.notes, p.notes].filter(Boolean).join('\n\n');
        } else o = { ...c.person, photo };
        const saved = await api.saveObject(o);
        people.set(saved.id, saved);
        if (c.match) updated++; else added++;
      } catch (e) { failed.push(c.person.name); }
    }
    $('#impGo').disabled = false; close();
    invalidate(); renderSide();
    for (const R of panes) if (isObj(R.active) && !R.edit) paintPane(R);
    toast(`Imported ${added} ${added === 1 ? 'person' : 'people'}${updated ? `, updated ${updated}` : ''}${photos ? `, with ${photos} photos` : ''}.${failed.length ? ` Could not import: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? '…' : ''}` : ''}`);
  };
}
function newRow(list) { return list === 'socials' ? { network: 'Instagram', handle: '' } : list === 'anniversaries' ? { label: '', date: '' } : { label: '', value: '' }; }
function addChip(Q, k, input) {
  const raw = input.value.replace(/,\s*$/, '').trim(); if (!raw) return;
  input.value = ''; // so the change event that follows the re-render does not add it twice
  const d = Q.draft;
  if (k === 'connections' || k === 'people') {
    const hit = [...people.values()].find(x => x.name.toLowerCase() === raw.toLowerCase());
    if (!hit) return toast(`There is nobody called “${raw}” yet. Add them first, then connect them here.`);
    if (hit.id === personId(Q.active)) return;
    if (!d[k].includes(hit.id)) d[k].push(hit.id);
  } else if (!d[k].some(x => x.toLowerCase() === raw.toLowerCase())) d[k].push(raw);
  reform(Q);
  Q.obj.querySelector(`[data-chips="${k}"] .chipin`)?.focus();
}
async function savePerson(Q) {
  const d = Q.draft, name = (d.name || '').trim(), old = people.get(personId(Q.active));
  const focusName = () => Q.obj.querySelector('[data-k=name]')?.focus();
  if (!name) { toast('Give this person a name.'); return focusName(); }
  if (/[\[\]|#^]/.test(name)) { toast('A name cannot contain [ ] | # or ^.'); return focusName(); }
  if ([...people.values()].some(x => x.id !== old?.id && x.name.toLowerCase() === name.toLowerCase())) { toast(`There is already someone called ${name}. Add a last name or initial to tell them apart.`); return focusName(); }
  for (const k of ['likes', 'dislikes', 'connections']) { const inp = Q.obj.querySelector(`[data-chips="${k}"] .chipin`); if (inp?.value.trim() && k !== 'connections') d[k].push(inp.value.trim()); }
  const I = getIdx();
  let saved;
  try { saved = await api.saveObject({ ...d, type: 'person', id: old?.id, base: old?.mtime, name }); }
  catch (e) {
    if (e.message === 'conflict' && e.remote) { people.set(e.remote.id, e.remote); Q.edit = false; Q.draft = null; paintPane(Q); return toast(`${name} was changed somewhere else, so that version is shown. Make your change again.`); }
    return toast('Could not save: ' + e.message);
  }
  people.set(saved.id, saved);
  const np = personPath(saved.id);
  // Renaming someone updates every [[link]] to them.
  let count = 0;
  if (old && old.name !== saved.name) {
    for (const [p, n] of notes) {
      const nb = n.body.replace(WL, (m, bang, t, h, alias) => (I.res(t.trim()) === np ? `${bang}[[${saved.name}${h || ''}${alias != null ? '|' + alias : ''}]]` : m));
      if (nb !== n.body) { n.body = nb; touch(p); count++; }
    }
  }
  if (Q.active === '@person/new') { Q.tabs = Q.tabs.map(x => (x === '@person/new' ? np : x)); Q.active = np; }
  Q.edit = false; Q.draft = null;
  invalidate();
  for (const R of panes) { renderTabs(R); R.rich?.refreshLinks(); if (R === Q || !R.edit) paintPane(R); }
  focusPane(Q, true);
  toast(old ? (count ? `Saved, and updated links in ${count} note${count > 1 ? 's' : ''}.` : 'Saved.') : `Added ${saved.name}.`);
}
async function deletePerson(Q) {
  const o = people.get(personId(Q.active)); if (!o) return;
  if (!confirm(`Delete ${o.name}? Notes that mention them keep the text, but the link will point nowhere.`)) return;
  try { await api.removeObject(o.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  people.delete(o.id); invalidate();
  Q.edit = false; Q.draft = null;
  for (const R of [...panes]) closeTab(R, personPath(o.id));
  if (!P.active) open('@people');
  for (const R of panes) if (isObj(R.active) && !R.edit) paintPane(R);
  renderSide();
  toast(`Deleted ${o.name}.`);
}
// ---------- Pages ----------
// Pages are the notes that are not days. They are listed as cards, newest first, with their folder (if any) as a filter.
function pageSnip(body) {
  for (const line of stripCode(body).split('\n')) {
    const t = line.trim(); if (!t || /^#{1,6}\s/.test(t) || /^(---|\*\*\*|___)$/.test(t)) continue;
    return t.replace(WL, (m, bang, x, h, al) => al || wlName(getIdx().res(x.trim()), x.trim())).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*([-*+>]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '').replace(/[*_~`]/g, '').slice(0, 140);
  }
  return '';
}
function renderPages(Q) {
  const list = pagePaths().sort((a, b) => mtimeOf(b) - mtimeOf(a) || cmp(a, b)), I = getIdx();
  const dirs = [...new Set(list.map(dirOf).filter(Boolean))].sort(cmp);
  if (Q.pcat && !dirs.some(d => d === Q.pcat || d.startsWith(Q.pcat + '/'))) Q.pcat = ''; // a breadcrumb folder also shows its subfolders
  const card = p => {
    const n = notes.get(p), sn = pageSnip(n.body), links = [...(I.back.get(p) || [])].filter(x => x !== p).length;
    const meta = [dirOf(p), 'edited ' + (ago(n.mtime) || 'now'), links ? links + (links === 1 ? ' link' : ' links') : ''].filter(Boolean).join(' · ');
    return `<button class="card pagec" data-p="${esc(p)}" data-s="${esc((p + ' ' + n.body.slice(0, 2000)).toLowerCase())}" data-c="${esc(dirOf(p))}"><span class="cbody"><b><svg><use href="#i-page"/></svg>${esc(nameOf(p))}</b>${sn ? `<span class="psnip">${esc(sn)}</span>` : ''}<small>${esc(meta)}</small></span></button>`;
  };
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Pages</h1><p class="sub">${list.length ? list.length + (list.length === 1 ? ' page' : ' pages') : 'No pages yet'}</p></div>`
    + `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" placeholder="Search pages" value="${esc(Q.pq)}" aria-label="Search pages"></label>`
    + `<button class="primary newpg"><svg><use href="#i-plus"/></svg>New page</button></div>`
    + (dirs.length ? `<div class="catbar"><button class="catf${!Q.pcat ? ' on' : ''}" data-cat="">All</button>${dirs.map(d => `<button class="catf${Q.pcat === d ? ' on' : ''}" data-cat="${esc(d)}">${esc(d)}</button>`).join('')}</div>` : '')
    + (list.length ? `<div class="cards pages">${list.map(card).join('')}</div><p class="none nomatch" hidden>No page matches that.</p>`
      : `<div class="oempty"><svg class="big"><use href="#i-page"/></svg><p>Pages are for things that do not belong to one day: a project, a list, a recipe, a plan. Link to one from any note with <code>[[its name]]</code>, or type <code>/page</code> to make one without leaving the note you are in.</p><button class="primary newpg">Make the first page</button></div>`);
  filterCards(Q);
}

// ---------- Daily notes: the dashboard of every day written, and the optional title a day can carry ----------
const dailyPaths = () => [...notes.keys()].filter(p => isDaily(p) && !isBlank(notes.get(p))).sort().reverse();
function dayTitlesChanged() {
  LS.set(K('cortexui.daytitles'), dayTitles);
  for (const Q of panes) { renderTabs(Q); if (isDaily(Q.active)) renderDayhead(Q); else if (Q.active === '@daily' || Q.active === '@tasks') paintPane(Q); }
  showHeader(); renderSide();
}
async function loadDayTitles() {
  if (api?.kind !== 'server') return;
  try { const r = await fetch(U('api/prefs?key=daily-titles'), { cache: 'no-store' }); if (!r.ok) return; const v = (await r.json()).value; if (v && typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v) !== JSON.stringify(dayTitles)) { dayTitles = v; dayTitlesChanged(); } } catch {}
}
async function setDayTitle(p, raw) {
  const d = p.slice(6), t = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if ((dayTitles[d] || '') === t) return;
  // Read the saved titles first, so a title set in another window is not lost.
  if (api?.kind === 'server') try { const r = await fetch(U('api/prefs?key=daily-titles'), { cache: 'no-store' }); if (r.ok) { const v = (await r.json()).value; if (v && typeof v === 'object' && !Array.isArray(v)) dayTitles = v; } } catch {}
  dayTitles = { ...dayTitles }; if (t) dayTitles[d] = t; else delete dayTitles[d];
  dayTitlesChanged();
  if (api?.kind === 'server') try { const r = await fetch(U('api/prefs?key=daily-titles'), { method: 'PUT', headers: J, body: JSON.stringify(dayTitles) }); if (!r.ok) throw await fail(r); } catch (e) { toast('Could not save the title: ' + e.message); }
}
// Words in a note, not counting markdown signs, link brackets or code.
const wordCache = new Map();
function wordsIn(p) {
  const b = notes.get(p)?.body || '', c = wordCache.get(p);
  if (c && c.b === b) return c.n;
  const plain = stripCode(b).replace(WL, (m, bang, x, h, al) => (bang ? '' : al || x)).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, '');
  const n = (plain.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).filter(w => !/^\d+$/.test(w) || w.length > 1).length;
  wordCache.set(p, { b, n }); return n;
}
const dayNum = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
const numDay = n => { const d = new Date(n * 864e5); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const plural = (n, w, ws = w + 's') => `${n.toLocaleString()} ${n === 1 ? w : ws}`;
const repaintDaily = debounce(() => { for (const Q of panes) if (Q.active === '@daily') renderDaily(Q); }, 400);
function dailyStats() {
  const list = dailyPaths(), dates = list.map(p => p.slice(6)), have = new Set(dates.map(dayNum));
  const todayN = dayNum(localDate());
  let streak = 0; for (let n = have.has(todayN) ? todayN : todayN - 1; have.has(n); n--) streak++;
  let best = 0, run = 0, prev = null, bestEnd = null;
  for (const n of [...have].sort((a, b) => a - b)) { run = prev === n - 1 ? run + 1 : 1; prev = n; if (run > best) { best = run; bestEnd = n; } }
  const words = new Map(list.map(p => [p, wordsIn(p)])), total = [...words.values()].reduce((a, b) => a + b, 0);
  const longest = list.reduce((a, p) => (!a || words.get(p) > words.get(a) ? p : a), null);
  const wk = [0, 0, 0, 0, 0, 0, 0]; for (const p of list) wk[dayOf(p).getDay()]++;
  const now = new Date(), ym = localDate().slice(0, 7), month = dates.filter(d => d.startsWith(ym)).length;
  let done = 0, todo = 0;
  for (const p of list) for (const m of stripCode(notes.get(p).body).matchAll(/^\s*[-*+]\s+\[([ xX])\]/gm)) m[1] === ' ' ? todo++ : done++;
  return { list, have, todayN, cur: streak, best, bestEnd, words, total, longest, wk, month, monthDays: now.getDate(), done, open: todo, first: dates[dates.length - 1] || null, wroteToday: have.has(todayN) };
}
// "Recently linked" / "Recently tagged" on the Daily notes page count the past two weeks of days; See more switches a section to all time.
const RECENT_DAYS = 14, dailyMore = { links: false, tags: false };
function renderDaily(Q) {
  const S = dailyStats(), I = getIdx(), set = new Set(S.list);
  const head = `<div class="ohead"><div class="otitle"><h1>Daily notes</h1><p class="sub">${S.list.length ? `${plural(S.list.length, 'day')} written since ${esc(longDate(dayOf(dailyPath(S.first))))}` : 'No days written yet'}</p></div>`
    + `<button class="primary dgo"><svg><use href="#i-cal"/></svg>${S.wroteToday ? 'Open today' : 'Write today'}</button></div>`;
  if (!S.list.length) {
    Q.obj.innerHTML = head + `<div class="oempty"><svg class="big"><use href="#i-cal"/></svg><p>Each day gets its own note. Write what happened, what you are thinking about, who you met. This page gathers them all: your streak, the people and pages you mention, the tags you use, and a year of writing at a glance.</p><button class="primary dgo">Start today's note</button></div>`;
    return;
  }
  const tile = (v, l, s = '') => `<div class="dstat"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
  const avg = Math.round(S.total / S.list.length);
  const tiles = `<div class="dstats">`
    + tile(plural(S.cur, 'day'), 'Current streak', S.cur ? (S.wroteToday ? 'Including today' : 'Write today to keep it going') : 'Write today to start one')
    + tile(plural(S.best, 'day'), 'Longest streak', S.bestEnd != null && S.best > 1 ? 'Ended ' + esc(shortDate(dayOf(dailyPath(numDay(S.bestEnd))))) : '')
    + tile(S.list.length.toLocaleString(), 'Days written', `${S.month} of ${S.monthDays} this month`)
    + tile(S.total.toLocaleString(), 'Words written', `About ${plural(avg, 'word')} a day`)
    + `</div>`;
  // A year of writing: one square per day, darker for more words. Levels follow this workspace's own spread of word counts.
  const counts = [...S.words.values()].filter(Boolean).sort((a, b) => a - b), q = f => counts[Math.floor((counts.length - 1) * f)] || 1;
  const cuts = [q(.25), q(.5), q(.75)], lvl = w => (!w ? 1 : w <= cuts[0] ? 1 : w <= cuts[1] ? 2 : w <= cuts[2] ? 3 : 4);
  const end = S.todayN + (6 - new Date().getDay()), start = end - 53 * 7 + 1;
  let cells = '', months = '', lastM = -1;
  for (let n = start; n <= end; n++) {
    const s = numDay(n), p = dailyPath(s), col = Math.floor((n - start) / 7);
    if ((n - start) % 7 === 0) { const m = +s.slice(5, 7); if (m !== lastM) { if (lastM !== -1 || +s.slice(8) <= 7) months += `<span style="grid-column:${col + 1}">${esc(new Date(+s.slice(0, 4), m - 1, 1).toLocaleDateString(undefined, { month: 'short' }))}</span>`; lastM = m; } }
    if (n > S.todayN) { cells += '<i class="hc future"></i>'; continue; }
    const has = S.have.has(n), w = has ? S.words.get(p) : 0, t = dayTitles[s];
    const tip = `${longDate(dayOf(p))}${t ? ' · ' + t : ''} · ${has ? plural(w, 'word') : 'nothing written'}`;
    cells += `<button class="hc l${has ? lvl(w) : 0}${n === S.todayN ? ' now' : ''}${t ? ' tt' : ''}" data-p="${p}" title="${esc(tip)}" aria-label="${esc(tip)}"></button>`;
  }
  const yearN = S.list.filter(p => dayNum(p.slice(6)) >= start).length;
  const heat = `<section class="psec wide dheat"><h3>The last year <small>${plural(yearN, 'day')} written</small></h3><div class="hwrap"><div class="hmon">${months}</div><div class="hgrid">${cells}</div></div>`
    + `<div class="hleg"><span>Fewer words</span><i class="hc l0"></i><i class="hc l1"></i><i class="hc l2"></i><i class="hc l3"></i><i class="hc l4"></i><span>More</span></div></section>`;
  // Recent days, and the days given a title.
  const dayRow = p => { const t = dayTitle(p), sn = pageSnip(notes.get(p).body), d = dayOf(p), wdy = d.getFullYear() === new Date().getFullYear() ? d.toLocaleDateString(undefined, { weekday: 'long' }) : d.toLocaleDateString(undefined, { weekday: 'long' }) + ', ' + d.getFullYear();
    return `<button class="drow${t ? ' titled' : ''}" data-p="${p}"><span class="dd"><b>${d.getDate()}</b><small>${esc(d.toLocaleDateString(undefined, { month: 'short' }))}</small></span><span class="dtx"><b>${esc(t || wdy)}</b>${t ? `<small class="dwd">${esc(wdy)}</small>` : ''}${sn ? `<span class="psnip">${esc(sn)}</span>` : ''}</span><small class="dw">${plural(S.words.get(p), 'word')}</small></button>`; };
  const recent = `<section class="psec"><h3>Recent days</h3><div class="dlist">${S.list.slice(0, 10).map(dayRow).join('')}</div></section>`;
  const titled = S.list.filter(dayTitle);
  const high = `<section class="psec"><h3>Days with a title</h3>${titled.length ? `<div class="dlist">${titled.slice(0, 10).map(dayRow).join('')}</div>${titled.length > 10 ? `<p class="none">and ${titled.length - 10} more. Search finds a day by its title.</p>` : ''}` : '<p class="none">Give a day a title (the box under its date) to make it stand out here, in the calendar and in search.</p>'}</section>`;
  // On this day: the same date in earlier years.
  const md = localDate().slice(4), past = S.list.filter(p => p.slice(10) === md && p.slice(6) !== localDate());
  const otd = past.length ? `<section class="psec wide"><h3>On this day</h3><div class="dlist">${past.map(dayRow).join('')}</div></section>` : '';
  // What daily notes link to, grouped by kind, and the tags they use: the past two weeks, or all time after See more.
  const recentDays = S.list.filter(p => { const n = dayNum(p.slice(6)); return n <= S.todayN && n > S.todayN - RECENT_DAYS; }), recentSet = new Set(recentDays);
  const linksOf = days => { const m = new Map(); for (const p of days) { const seen = new Set(); for (const l of I.out.get(p) || []) { const k = l.r || '?' + l.t.toLowerCase(); if (seen.has(k) || l.r === p) continue; seen.add(k); const e = m.get(k) || { r: l.r, t: l.t, n: 0, last: p }; e.n++; m.set(k, e); } } return m; };
  const linked = linksOf(S.list), shownLinks = dailyMore.links ? linked : linksOf(recentDays);
  const moreBtn = (which, all, has) => (all ? `<button class="tmorebtn dmore" data-dmore="${which}">Show the past 2 weeks only</button>` : has ? `<button class="tmorebtn dmore" data-dmore="${which}">See more (all time)</button>` : '');
  const rangeNote = all => `<small>${all ? 'All time' : 'Past 2 weeks'}</small>`;
  const kinds = [['person', 'People', 'i-person'], ['place', 'Places', 'i-place'], ['link', 'Links', 'i-link'], ['tracker', 'Trackers', 'i-track'], ['list', 'Lists', 'i-list'], ['recipe', 'Recipes', 'i-recipe'], ['movie', 'Movies', 'i-movie'], ['book', 'Books', 'i-book'], ['area', 'Areas', 'i-area'], ['day', 'Days', 'i-cal'], ['atomic', 'Atomic notes', 'i-atom'], ['page', 'Pages', 'i-page'], ['new', 'Not written yet', 'i-plus']];
  const kindOf = e => (!e.r ? 'new' : personId(e.r) ? 'person' : placeId(e.r) ? 'place' : linkId(e.r) ? 'link' : trackerId(e.r) ? 'tracker' : listId(e.r) ? 'list' : recipeId(e.r) ? 'recipe' : movieId(e.r) ? 'movie' : bookId(e.r) ? 'book' : areaId(e.r) ? 'area' : isDaily(e.r) ? 'day' : isAtomic(e.r) ? 'atomic' : 'page');
  const chip = e => { const k = kindOf(e), lab = e.r ? labelOf(e.r) : e.t, tip = `Mentioned on ${plural(e.n, 'day')}, last ${shortDate(dayOf(e.last))}`;
    const inner = `${k === 'person' ? avatar(people.get(personId(e.r)), 'xs') : ''}<span>${esc(lab)}</span><small>${e.n}</small>`;
    return e.r ? `<button class="dchip ${k}" data-p="${esc(e.r)}" title="${esc(tip)}">${inner}</button>` : `<a href="#" class="dchip wl new" data-t="${esc(e.t)}" title="${esc(tip)}. Click to write it.">${inner}</a>`; };
  const groups = kinds.map(([k, name, icon]) => { const l = [...shownLinks.values()].filter(e => kindOf(e) === k).sort((a, b) => b.n - a.n || cmp(a.r ? labelOf(a.r) : a.t, b.r ? labelOf(b.r) : b.t)); return l.length ? `<div class="dgrp"><h4><svg><use href="#${icon}"/></svg>${name} <small>${l.length}</small></h4><div class="dchips">${l.slice(0, 24).map(chip).join('')}${l.length > 24 ? `<span class="none">+${l.length - 24} more</span>` : ''}</div></div>` : ''; }).join('');
  const lempty = !linked.size ? '<p class="none">Type <code>[[</code> in a day to link a person, place or page. They gather here.</p>' : '<p class="none">Nothing linked from your days in the past 2 weeks.</p>';
  const lsec = `<section class="psec wide"><h3>Recently linked ${rangeNote(dailyMore.links)}</h3>${groups || lempty}${moreBtn('links', dailyMore.links, linked.size > shownLinks.size || [...linked.values()].some(e => e.n !== shownLinks.get(e.r || '?' + e.t.toLowerCase())?.n))}</section>`;
  const tagsOf = days => [...I.tags].map(([t, s]) => [t, [...s].filter(p => days.has(p)).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]));
  const allTags = tagsOf(set), tags = dailyMore.tags ? allTags : tagsOf(recentSet);
  const tempty = !allTags.length ? '<p class="none">Write <code>#tag</code> in a day to group days by mood, project or anything else.</p>' : '<p class="none">No tags in your days from the past 2 weeks.</p>';
  const tsec = `<section class="psec wide"><h3>Recently tagged ${rangeNote(dailyMore.tags)}</h3>${tags.length ? `<div class="dchips">${tags.slice(0, 60).map(([t, n]) => `<a href="#" class="dchip tag" data-tag="${esc(t)}" title="Used on ${esc(plural(n, 'day'))}. Click to list them.">#${esc(t)}<small>${n}</small></a>`).join('')}</div>` : tempty}${moreBtn('tags', dailyMore.tags, allTags.length > tags.length || allTags.some(([t, n]) => n !== (tags.find(x => x[0] === t) || [])[1]))}</section>`;
  // Fun facts: the busiest weekday, the longest day, the most mentioned person, tasks.
  const wmax = Math.max(...S.wk, 1), wd = [...Array(7)].map((_, i) => new Date(2024, 8, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }));
  const bars = `<div class="wbars" role="img" aria-label="${esc(S.wk.map((n, i) => `${wd[i]}: ${n}`).join(', '))}">${S.wk.map((n, i) => `<div class="wbar" title="${esc(wd[i])}: ${plural(n, 'day')}"><span class="wv">${n || ''}</span><i style="height:${Math.max(2, Math.round(n / wmax * 100))}px"></i><small>${esc(wd[i])}</small></div>`).join('')}</div>`;
  const busiest = S.wk.indexOf(wmax), topP = [...linked.values()].filter(e => kindOf(e) === 'person').sort((a, b) => b.n - a.n)[0];
  const facts = [
    `<li>You write most on <b>${esc(new Date(2024, 8, 1 + busiest).toLocaleDateString(undefined, { weekday: 'long' }))}s</b>.</li>`,
    S.longest && S.words.get(S.longest) ? `<li>Your longest day is <button class="lnk" data-p="${S.longest}">${esc(labelOf(S.longest))}</button>, at ${plural(S.words.get(S.longest), 'word')}.</li>` : '',
    topP ? `<li>The person you mention most is <button class="lnk" data-p="${esc(topP.r)}">${esc(labelOf(topP.r))}</button>, on ${plural(topP.n, 'day')}.</li>` : '',
    S.done + S.open ? `<li>Your days hold ${plural(S.done + S.open, 'task')}: ${S.done.toLocaleString()} done, ${S.open.toLocaleString()} still open.</li>` : '',
    S.total >= 1000 ? `<li>That is about ${plural(Math.max(1, Math.round(S.total / 250)), 'page')} of a printed book.</li>` : ''
  ].join('');
  const fun = `<section class="psec"><h3>Which days you write</h3>${bars}</section><section class="psec"><h3>Fun facts</h3><ul class="dfacts">${facts}</ul></section>`;
  // Today's tasks, then priority tasks. Today = open tasks anywhere that are due or scheduled today (or late),
  // in progress, or written in today's note. Priority = other open tasks in a day that carry a priority. Each highest first.
  const todayS = localDate(), todayP = dailyPath(todayS);
  const forToday = t => t.path === todayP || matchWhen(t, 'today');
  const openT = allTasks().filter(isOpenT);
  const tts = sortTasks(openT.filter(forToday), { sort: 'priority' });
  const pts = sortTasks(openT.filter(t => isDaily(t.path) && t.pri !== 2 && !forToday(t)), { sort: 'priority' });
  const TS = tasksState(); TS.byId = TS.byId || new Map(); for (const t of [...tts, ...pts]) TS.byId.set(t.id, t);
  const nAll = tts.length + pts.length, ttShow = tts.slice(0, 12), ptShow = pts.slice(0, Math.max(0, 12 - ttShow.length));
  const tgrp = (name, all, shown) => (shown.length ? `${tts.length && pts.length ? `<h4 class="dtgrp">${name} <small>${all.length}</small></h4>` : ''}<div class="tlist">${shown.map(t => taskRow(t, { sel: new Set() })).join('')}</div>` : '');
  const prio = `<section class="psec wide ptasks dprio"><h3>${tts.length && !pts.length ? 'Today' : 'Today and priority'} ${nAll ? `<small>${nAll}</small>` : ''}</h3>`
    + (nAll ? tgrp('Today', tts, ttShow) + tgrp('Priority', pts, ptShow) + `<button class="tmorebtn" data-dprio="${tts.length ? 'today' : 'pri'}">${nAll > 12 ? `See all ${nAll} on the Tasks page` : 'Open in Tasks'}</button>`
      : '<p class="none">Tasks due today, late, in progress or written in today\'s note show here, then open tasks in your days that have a priority. Add a due date with <b>/due</b>, or a priority with <b>/priority</b> or by typing <b>!high</b> after a task.</p>') + '</section>';
  Q.obj.innerHTML = head + tiles + `<div class="pgrid dgrid">${prio}${heat}${otd}${recent}${high}${lsec}${tsec}${fun}</div>`;
}

// ---------- Lists ----------
// A list is a checklist that lives on its own page, made for lists you use again and again, like shopping by store.
// Items sit under headings (one per store, say). Checking one off strikes it through, then moves it to Completed;
// restoring it puts it back under its heading, in its old spot. Completed items are your "usual items": type one
// again, or tap it, and it comes back. Uncheck all gets the whole list ready for the next trip.
// List items are not tasks: they never show on the Tasks page. See public/listops.js for the stored shape.
const blankList = () => ({ icon: '', color: '', sections: [], items: [], notes: '' });
const lrid = () => (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 10);
const listLeft = o => (o.items || []).filter(x => !x.done).length;
const lkey = s => CortexLists.key(s);
const listPending = new Map(); // list id -> changes on their way, so server echoes don't undo quick taps
const checking = new Map();    // item id -> timer: struck through for a moment before it moves to Completed
const CHECK_DELAY = 900;
// Lists, and items in them, that match a search.
function listHits(q) {
  const out = [];
  for (const o of lists.values()) {
    const items = (o.items || []).filter(x => x.text.toLowerCase().includes(q)).slice(0, 4);
    if (o.name.toLowerCase().includes(q) || items.length) out.push({ o, items });
  }
  return out.slice(0, 20);
}
async function listOp(id, ops) {
  const o = lists.get(id); if (!o || !ops.length) return;
  // Shown at once; the server's answer replaces it when the last change is back.
  const l = CortexLists.clean(o), t = Date.now();
  for (const op of ops) CortexLists.apply(l, op, t);
  lists.set(id, { ...o, ...l }); repaintLists();
  listPending.set(id, (listPending.get(id) || 0) + 1);
  try {
    const saved = await api.listOp({ id, ops });
    listPending.set(id, listPending.get(id) - 1);
    if (!listPending.get(id)) { lists.set(id, saved); repaintLists(); if (saved.items?.some(x => x.task)) queueListSync(300); }
  } catch (e) {
    listPending.set(id, listPending.get(id) - 1);
    try { const r = await api.getObject(id); if (r) lists.set(id, r); } catch {}
    repaintLists(); toast('Could not save that change: ' + e.message);
  }
}
function repaintLists() {
  renderObjList();
  for (const Q of panes) if (Q.active === '@lists' || listId(Q.active)) paintPane(Q);
}
const listOf = Q => lists.get(listId(Q.active));
const secName = (o, sid) => o.sections.find(s => s.id === sid)?.name || '';
const byOrder = (a, b) => a.order - b.order;
function listIcon(o, cls = '') { return tIcon({ ...o, color: o.color || 'link', icon: o.icon || '🛒' }, cls); }

// ----- the Lists page -----
function renderLists(Q) {
  const all = [...lists.values()].sort((a, b) => listLeft(b) - listLeft(a) || cmp(a.name, b.name));
  const newBox = `<form class="glnew"><input class="glnewin" placeholder="New list, like Groceries or Packing" maxlength="120" autocomplete="off" aria-label="Name of the new list"><button class="primary"><svg><use href="#i-plus"/></svg>New list</button></form>`;
  const card = o => {
    const left = listLeft(o), done = o.items.length - left;
    const secs = [['', 'No heading'], ...o.sections.map(s => [s.id, s.name])].map(([sid, n]) => [n, o.items.filter(x => !x.done && x.sec === sid).length]).filter(x => x[1]);
    const peek = o.items.filter(x => !x.done).sort(byOrder).slice(0, 6).map(x => esc(x.text)).join(', ');
    return `<button class="card glcard" data-p="${esc(listPath(o.id))}" data-s="${esc((o.name + ' ' + o.items.map(x => x.text).join(' ')).toLowerCase())}">${listIcon(o)}<span class="cbody"><b>${esc(o.name)}</b>`
      + `<small>${left ? plural(left, 'item') + ' to get' : o.items.length ? 'All done' : 'Empty'}${done ? ` · ${done} completed` : ''}</small>`
      + (secs.length ? `<span class="glchips">${secs.map(([n, c]) => `<span class="chip">${esc(n)} <b>${c}</b></span>`).join('')}</span>` : '')
      + (peek ? `<small class="glpeek">${peek}${left > 6 ? '…' : ''}</small>` : '') + `</span></button>`;
  };
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Lists</h1><p class="sub">${all.length ? plural(all.length, 'list') : 'No lists yet'}</p></div>${newBox}</div>`
    + (all.length ? `<div class="cards gllists">${all.map(card).join('')}</div>`
      : `<div class="oempty"><svg class="big"><use href="#i-list"/></svg><p>Keep shopping lists and other lists you use again and again. Group items under headings, one per store. Checked-off items move to Completed and remember their store, so next time you only tap them to bring them back. List items never show up on the Tasks page.</p></div>`);
}
async function createList(name) {
  name = (name || '').trim();
  if (!name) return toast('Give the list a name.');
  if (!okName(name)) return toast('A name cannot contain [ ] | # or ^.');
  const same = [...lists.values()].find(o => o.name.toLowerCase() === name.toLowerCase());
  if (same) return open(listPath(same.id));
  let saved;
  try { saved = await api.saveObject({ ...blankList(), type: 'list', name }); } catch (e) { return toast('Could not add the list: ' + e.message); }
  lists.set(saved.id, saved); invalidate(); renderSide();
  for (const R of panes) R.rich?.refreshLinks();
  open(listPath(saved.id));
  setTimeout(() => P?.obj.querySelector('.glin')?.focus(), 0);
}

// ----- one list's page -----
function renderList(Q) {
  const o = listOf(Q);
  if (!o) { Q.obj.innerHTML = '<div class="oempty"><p>This list is not here any more. It may have been deleted in another window.</p><button class="primary" data-p="@lists">Back to Lists</button></div>'; return; }
  // A repaint (a change from another phone, say) keeps what is being typed in the add box.
  const a = document.activeElement, hadFocus = !!a && Q.obj.contains(a) && a.classList.contains('glin'), ss = hadFocus ? a.selectionStart : 0;
  Q.lst = Q.lst && Q.lst.id === o.id ? Q.lst : { id: o.id, text: '', sec: LS.get(K('cortexui.listsec.' + o.id), '') };
  if (Q.lst.sec && !o.sections.some(s => s.id === Q.lst.sec)) Q.lst.sec = '';
  const I = getIdx(), me = listPath(o.id);
  const open = o.items.filter(x => !x.done || checking.has(x.id)).sort(byOrder);
  const done = o.items.filter(x => x.done && !checking.has(x.id)).sort((x, y) => y.doneAt - x.doneAt || byOrder(x, y));
  const left = o.items.filter(x => !x.done).length - [...checking.keys()].filter(k => o.items.some(x => x.id === k && !x.done)).length;
  const row = x => {
    const struck = x.done || checking.has(x.id), sn = x.done && x.sec ? secName(o, x.sec) : '';
    return `<div class="glrow${struck ? ' struck' : ''}" data-iid="${esc(x.id)}"${x.done ? '' : ' draggable="true"'}>`
      + `<button class="glchk" aria-pressed="${struck}" title="${x.done ? 'Put it back on the list' : struck ? 'Undo' : 'Check off'}" aria-label="${x.done ? 'Restore' : 'Check off'} ${esc(x.text)}"><svg><use href="#i-tick"/></svg></button>`
      + `<span class="gltext">${esc(x.text)}${x.note ? `<small>${esc(x.note)}</small>` : ''}</span>${sn ? `<small class="glsec">${esc(sn)}</small>` : ''}`
      + (x.task && !x.done ? `<button class="gltask" data-p="${esc(x.task.p)}" title="Also a task in ${esc(labelOf(x.task.p))}. Checking it off here ticks the task there." aria-label="Open the note with this task"><svg><use href="#i-check"/></svg></button>` : '')
      + `<button class="glmore" title="More" aria-label="More for ${esc(x.text)}"><svg><use href="#i-more"/></svg></button></div>`;
  };
  const group = (sid, name) => {
    const its = open.filter(x => x.sec === sid), n = its.filter(x => !checking.has(x.id)).length;
    if (!sid && !its.length && o.sections.length) return '';
    const head = sid ? `<div class="glhead"><h3>${esc(name)}</h3><small>${n || ''}</small><button class="gladdto" title="Add to ${esc(name)}" aria-label="Add to ${esc(name)}"><svg><use href="#i-plus"/></svg></button><button class="glsmore" title="Heading options" aria-label="Options for ${esc(name)}"><svg><use href="#i-more"/></svg></button></div>`
      : o.sections.length ? `<div class="glhead"><h3>No heading</h3><small>${n || ''}</small></div>` : '';
    return `<section class="glgroup${sid ? '' : ' nosec'}" data-sid="${esc(sid)}">${head}<div class="glitems">${its.map(row).join('') || (sid ? '<p class="glempty">Nothing to get here</p>' : '')}</div></section>`;
  };
  const sel = `<select class="glsel" aria-label="Heading for new items"><option value="">No heading</option>${o.sections.map(s => `<option value="${esc(s.id)}"${s.id === Q.lst.sec ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="+">New heading…</option></select>`;
  const add = `<div class="gladd"><div class="glbar"><input class="glin" value="${esc(Q.lst.text)}" placeholder="Add an item" title="Type an item and press Enter. Type # and a name (like # Walmart) to start a heading. Paste several lines to add them all." maxlength="300" autocomplete="off" enterkeyhint="done" aria-label="Add an item">${sel}<button class="primary gladdb" aria-label="Add"><svg><use href="#i-plus"/></svg></button></div><div class="glsug" hidden></div></div>`;
  const doneS = done.length ? `<section class="glgroup gldone${Q.ldoneHide ? ' shut' : ''}"><div class="glhead"><button class="gldtog" aria-expanded="${!Q.ldoneHide}"><svg><use href="#i-chev"/></svg><h3>Completed</h3><small>${done.length}</small></button><button class="glreset" title="Put every completed item back on the list">Uncheck all</button></div>${Q.ldoneHide ? '' : `<div class="glitems">${done.map(row).join('')}</div>`}</section>` : '';
  const empty = !o.items.length ? `<div class="glhint"><p>Add what you need. Type <code># Walmart</code> to start a heading for a store, then add items under it. You can also paste a whole list, one item per line, with <code># Store</code> lines for headings.</p></div>` : '';
  const back = [...(I.back.get(me) || [])].sort((x, y) => (isDaily(y) - isDaily(x)) || (isDaily(x) ? y.localeCompare(x) : cmp(labelOf(x), labelOf(y))));
  const refs = back.map(p2 => { const sn = lineSnips(notes.get(p2).body, l => [...l.matchAll(WL)].some(m => I.res(m[2].trim()) === me), 3); return `<button class="ref" data-p="${esc(p2)}"><b>${esc(labelOf(p2, true))}</b>${sn.map(s => `<small>${snipHtml(s)}</small>`).join('')}</button>`; }).join('');
  Q.obj.innerHTML = `<article class="pview glist">
    <div class="phead">${listIcon(o, 'big')}<div class="pname"><h1>${esc(o.name)}</h1><p class="sub">${left ? plural(left, 'item') + ' to get' : o.items.length ? 'All done' : 'Nothing on it yet'}${done.length ? ` · ${done.length} completed` : ''}</p></div><button class="gllmore" title="List options" aria-label="List options"><svg><use href="#i-more"/></svg></button></div>
    ${add}${empty}<div class="glgroups">${group('', '')}${o.sections.map(s => group(s.id, s.name)).join('')}${doneS}</div>
    ${o.notes?.trim() ? `<section class="psec wide"><h3>Notes</h3><div class="md">${renderMd(o.notes)}</div></section>` : ''}
    ${back.length ? `<section class="mentions"><h2>Mentioned in <span>${back.length}</span></h2>${refs}</section>` : ''}</article>`;
  Q.obj.querySelectorAll('.md').forEach(decorate);
  if (hadFocus) { const i = Q.obj.querySelector('.glin'); i.focus({ preventScroll: true }); i.setSelectionRange(ss, ss); showListSug(Q); }
}
// What you type is matched against everything the list has had, so the usual items come back in a tap.
function showListSug(Q) {
  const o = listOf(Q), box = Q.obj.querySelector('.glsug'); if (!o || !box) return;
  const q = lkey(Q.lst.text); Q.lsugSel = -1;
  if (!q || q.startsWith('#')) { box.hidden = true; box.innerHTML = ''; return; }
  const hits = o.items.filter(x => lkey(x.text).includes(q)).sort((x, y) => (lkey(y.text).startsWith(q) - lkey(x.text).startsWith(q)) || (x.done - y.done) * -1 || cmp(x.text, y.text)).slice(0, 6);
  box.hidden = !hits.length;
  box.innerHTML = hits.map(x => `<button class="glsg" data-iid="${esc(x.id)}"><span>${esc(x.text)}</span><small>${esc([x.sec ? secName(o, x.sec) : '', x.done ? 'tap to put back' : 'already on the list'].filter(Boolean).join(' · '))}</small></button>`).join('');
}
// Adds what was typed or pasted. "# Name" lines are headings; lines after one go under it.
function listAdd(Q, raw) {
  const o = listOf(Q); if (!o) return;
  const lines = CortexLists.parseLines(raw); if (!lines.length) return;
  const ops = [], secBy = new Map(o.sections.map(s => [lkey(s.name), s.id])), sel = Q.lst.sec || '';
  let under = null, newSec = null, back = [], dup = [], added = 0;
  for (const l of lines) {
    if (l.heading) {
      let sid = secBy.get(lkey(l.heading));
      if (!sid) { sid = lrid(); ops.push({ op: 'addSec', sid, name: l.heading }); secBy.set(lkey(l.heading), sid); }
      under = newSec = sid; continue;
    }
    const same = o.items.find(x => lkey(x.text) === lkey(l.text));
    // A known item comes back under its own heading, unless the pasted text put it under another one.
    const sec = under ?? (same ? undefined : sel);
    ops.push({ op: 'add', iid: lrid(), text: l.text, ...(sec !== undefined ? { sec } : {}) });
    if (same && !same.done && (sec === undefined || sec === same.sec)) dup.push(same.text); else if (same) back.push(same); else added++;
  }
  if (newSec && lines.length === 1) { Q.lst.sec = newSec; LS.set(K('cortexui.listsec.' + o.id), newSec); }
  Q.lst.text = '';
  listOp(o.id, ops);
  if (lines.length === 1 && lines[0].heading) toast(`New items now go under ${lines[0].heading}.`);
  else if (back.length === 1 && !added) toast(`${back[0].text} is back${back[0].sec ? ' under ' + secName(o, back[0].sec) : ''}.`);
  else if (dup.length === 1 && !added && !back.length) toast(`${dup[0]} is already on the list.`);
  else if (lines.length > 1) toast(`Added ${plural(added, 'item')}${back.length ? `, put back ${back.length}` : ''}${dup.length ? `, ${dup.length} already there` : ''}.`);
}
// Plain text of the list, for pasting into a message.
function listText(o) {
  const open = o.items.filter(x => !x.done).sort(byOrder), part = sid => open.filter(x => x.sec === sid).map(x => '- ' + x.text + (x.note ? ` (${x.note})` : ''));
  return [part('').join('\n'), ...o.sections.map(s => { const l = part(s.id); return l.length ? `# ${s.name}\n${l.join('\n')}` : ''; })].filter(Boolean).join('\n\n');
}
async function renameList(o) {
  const name = prompt('Rename this list', o.name)?.trim(); if (!name || name === o.name) return;
  if (!okName(name)) return toast('A name cannot contain [ ] | # or ^.');
  if ([...lists.values()].some(x => x.id !== o.id && x.name.toLowerCase() === name.toLowerCase())) return toast(`There is already a list called ${name}.`);
  const I = getIdx(); let saved;
  try { saved = await api.saveObject({ ...o, name, base: o.mtime }); }
  catch (e) { if (e.message === 'conflict' && e.remote) { lists.set(e.remote.id, e.remote); repaintLists(); return toast('The list changed somewhere else just now. Try the rename again.'); } return toast('Could not rename: ' + e.message); }
  // A rename updates the [[links]] that point at it.
  const np = listPath(saved.id); let count = 0;
  for (const [p, nt] of notes) { const nb = nt.body.replace(WL, (m, bang, t, h, alias) => (I.res(t.trim()) === np ? `${bang}[[${saved.name}${h || ''}${alias != null ? '|' + alias : ''}]]` : m)); if (nb !== nt.body) { nt.body = nb; touch(p); count++; } }
  lists.set(saved.id, saved); invalidate(); for (const R of panes) { R.rich?.refreshLinks(); renderTabs(R); }
  repaintLists(); showHeader(); renderSide();
  toast(count ? `Renamed, and updated links in ${plural(count, 'note')}.` : 'Renamed.');
}
async function deleteList(o) {
  if (!confirm(`Delete the list ${o.name} and its ${plural(o.items.length, 'item')}?`)) return;
  try { await api.removeObject(o.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  lists.delete(o.id); invalidate();
  for (const R of [...panes]) closeTab(R, listPath(o.id));
  if (!P.active) open('@lists');
  repaintLists(); renderSide(); toast(`Deleted ${o.name}.`);
}
// A small menu next to a button: [{ t: label, fn, cls, head }].
function listMenu(btn, entries) {
  let m = $('#glPop');
  if (!m) { m = document.createElement('div'); m.id = 'glPop'; m.setAttribute('role', 'menu'); document.body.append(m); m.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (!b) return; e.stopPropagation(); m.hidden = true; m._e[+b.dataset.i]?.fn(); }); }
  m._e = entries;
  m.innerHTML = entries.map((x, i) => (x.head ? `<p>${esc(x.head)}</p>` : x.hr ? '<hr>' : `<button role="menuitem" data-i="${i}" class="${x.cls || ''}"${x.off ? ' disabled' : ''}>${esc(x.t)}</button>`)).join('');
  m.hidden = false;
  const r = btn.getBoundingClientRect(), h = m.offsetHeight, w = m.offsetWidth;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
}
document.addEventListener('click', e => { const m = $('#glPop'); if (m && !m.hidden && !e.target.closest('#glPop')) m.hidden = true; });
function checkItem(o, x) {
  if (x.done) return listOp(o.id, [{ op: 'check', iid: x.id, done: false }]);
  // Struck through for a moment, so a slip can be undone with a second tap; then it moves to Completed.
  if (checking.has(x.id)) { clearTimeout(checking.get(x.id)); checking.delete(x.id); return repaintLists(); }
  checking.set(x.id, setTimeout(() => { checking.delete(x.id); if (lists.get(o.id)?.items.some(y => y.id === x.id && !y.done)) listOp(o.id, [{ op: 'check', iid: x.id, done: true }]); else repaintLists(); }, CHECK_DELAY));
  repaintLists();
}
function itemMenu(Q, o, x, btn) {
  const sibs = o.items.filter(y => !y.done && y.sec === x.sec).sort(byOrder), i = sibs.findIndex(y => y.id === x.id);
  const move = sec => listOp(o.id, [{ op: 'move', iid: x.id, sec }]);
  const others = [['', 'No heading'], ...o.sections.map(s => [s.id, s.name])].filter(([sid]) => sid !== x.sec);
  listMenu(btn, [
    { t: 'Rename…', fn: () => { const t = prompt('Rename', x.text)?.trim(); if (t && t !== x.text) listOp(o.id, [{ op: 'edit', iid: x.id, text: t }]); } },
    { t: x.note ? 'Edit note…' : 'Add a note (size, brand)…', fn: () => { const t = prompt('Note', x.note || ''); if (t != null) listOp(o.id, [{ op: 'edit', iid: x.id, note: t }]); } },
    ...(x.done ? [] : [{ t: 'Move up', off: i <= 0, fn: () => listOp(o.id, [{ op: 'move', iid: x.id, sec: x.sec, before: sibs[i - 1].id }]) },
      { t: 'Move down', off: i < 0 || i >= sibs.length - 1, fn: () => listOp(o.id, [{ op: 'move', iid: x.id, sec: x.sec, before: sibs[i + 2]?.id || null }]) }]),
    ...(others.length ? [{ hr: 1 }, { head: x.done ? 'Put back under' : 'Move to' }, ...others.map(([sid, n]) => ({ t: n, fn: () => x.done ? listOp(o.id, [{ op: 'move', iid: x.id, sec: sid }, { op: 'check', iid: x.id, done: false }]) : move(sid) }))] : []),
    { hr: 1 },
    ...(x.task && !x.done ? [{ t: 'Open the note with its task', fn: () => open(x.task.p) }] : []),
    { t: 'Delete', cls: 'danger', fn: () => { if (x.task && !x.done) untieTask(o, x); listOp(o.id, [{ op: 'del', iid: x.id }]); const nid = lrid(); toast(`Deleted ${x.text}.`, 'Undo', () => listOp(o.id, [{ op: 'add', iid: nid, text: x.text, sec: x.sec }, ...(x.done ? [{ op: 'check', iid: nid, done: true }] : [])])); } }
  ]);
}
function secMenu(o, sid, btn) {
  const s = o.sections.find(y => y.id === sid), i = o.sections.indexOf(s); if (!s) return;
  const n = o.items.filter(x => x.sec === sid).length;
  listMenu(btn, [
    { t: 'Rename heading…', fn: () => { const t = prompt('Rename heading', s.name)?.trim(); if (!t || t === s.name) return; if (o.sections.some(y => y !== s && lkey(y.name) === lkey(t))) return toast(`There is already a heading called ${t}.`); listOp(o.id, [{ op: 'renameSec', sid, name: t }]); } },
    { t: 'Move up', off: i <= 0, fn: () => listOp(o.id, [{ op: 'moveSec', sid, dir: -1 }]) },
    { t: 'Move down', off: i >= o.sections.length - 1, fn: () => listOp(o.id, [{ op: 'moveSec', sid, dir: 1 }]) },
    { hr: 1 },
    { t: 'Delete heading', cls: 'danger', fn: () => { if (n && !confirm(`Delete the heading ${s.name}? Its ${plural(n, 'item')} stay on the list, without a heading.`)) return; listOp(o.id, [{ op: 'delSec', sid }]); } }
  ]);
}
function listPageMenu(o, btn) {
  const done = o.items.filter(x => x.done).length, left = o.items.length - done;
  listMenu(btn, [
    { t: 'Uncheck all', off: !done, fn: () => listOp(o.id, [{ op: 'reset' }]) },
    { t: 'Copy as text', off: !left, fn: () => { const s = listText(o); navigator.clipboard?.writeText(s).then(() => toast('Copied what is left to get.'), () => toast(s)); } },
    { t: 'Rename list…', fn: () => renameList(o) },
    { hr: 1 },
    { t: `Delete completed items (${done})`, cls: 'danger', off: !done, fn: () => { if (confirm(`Delete ${plural(done, 'completed item')}? They will no longer come up as suggestions.`)) listOp(o.id, [{ op: 'clear' }]); } },
    { t: 'Delete list', cls: 'danger', fn: () => deleteList(o) }
  ]);
}
// ----- tasks in notes that add to a list -----
// A task with a link to a list, like "- [ ] Milk [[Groceries]]" or "- [ ] Milk [[Groceries#Walmart]]" (under that
// heading), puts Milk on the list too. It stays a task, on the Tasks page. While the task is open the two are tied:
// checking it off in the list ticks the task in its note, and ticking the task checks it off in the list.
// Once done, the tie ends, so a list made ready for the next trip leaves old tasks alone.
const LSYNC_QUIET = 2500;
let lsyncT = null;
function queueListSync(ms = LSYNC_QUIET) { clearTimeout(lsyncT); lsyncT = setTimeout(syncListTasks, ms); }
// The item's name: the task's words without the link to the list; other links keep their words.
function taskItemText(text, lid, I) {
  return text.replace(WL, (m, bang, t, h, alias) => (listId(I.res(t.trim())) === lid ? '' : alias || t.trim())).replace(/\s{2,}/g, ' ').trim();
}
// The open tasks (and recently done ones) that link to each list: list id -> [{ t, text, k, head, open }]
function listTasks() {
  const I = getIdx(), out = new Map();
  if (!lists.size) return out;
  for (const t of allTasks()) {
    if (!t.raw.includes('[[')) continue;
    for (const m of stripCode(t.text).matchAll(WL)) {
      const lid = listId(I.res(m[2].trim())); if (!lid) continue;
      const text = taskItemText(t.text, lid, I).slice(0, 300); if (!text) break;
      const head = m[3]?.[0] === '#' ? m[3].slice(1).trim() : '';
      if (!out.has(lid)) out.set(lid, []);
      out.get(lid).push({ t, text, k: lkey(text), head, open: isOpenT(t) });
      break; // a task goes on one list: the first it links to
    }
  }
  return out;
}
function syncListTasks() {
  if (!lists.size || !api) return;
  const now = Date.now();
  // Wait while a note is being typed in, so half-typed words don't land on the list.
  if ([...notes.values()].some(n => n.edited && now - n.edited < LSYNC_QUIET)) return queueListSync();
  if ([...listPending.values()].some(Boolean) || checking.size) return queueListSync(1000);
  const want = listTasks(), tick = [];
  for (const o of lists.values()) {
    const ws = want.get(o.id) || [], linked = o.items.filter(x => x.task), used = new Set(), pairs = [], ops = [];
    // The same task as before: same note, same words.
    for (const w of ws) { const x = linked.find(y => !used.has(y.id) && y.task.p === w.t.path && y.task.k === w.k); if (x) { used.add(x.id); pairs.push([w, x]); w.m = 1; } }
    // A task whose words were changed: the next tied item from the same note.
    for (const w of ws) { if (w.m || !w.open) continue; const x = linked.find(y => !used.has(y.id) && y.task.p === w.t.path); if (x) { used.add(x.id); pairs.push([w, x]); w.m = 1; } }
    // Tied items whose task is gone, or no longer links here, stay on the list on their own.
    for (const x of linked) if (!used.has(x.id)) ops.push({ op: 'link', iid: x.id, task: null });
    const secs = new Map(o.sections.map(s => [lkey(s.name), s.id]));
    const secFor = head => { if (!head) return undefined; let sid = secs.get(lkey(head)); if (!sid) { sid = lrid(); ops.push({ op: 'addSec', sid, name: head.slice(0, 100) }); secs.set(lkey(head), sid); } return sid; };
    for (const [w, x] of pairs) {
      if (!w.open) { if (!x.done) ops.push({ op: 'check', iid: x.id, done: true }); ops.push({ op: 'link', iid: x.id, task: null }); continue; }
      if (x.done) { tick.push(w.t); ops.push({ op: 'link', iid: x.id, task: null }); continue; }
      if (x.task.k !== w.k) ops.push({ op: 'edit', iid: x.id, text: w.text }, { op: 'link', iid: x.id, task: { p: w.t.path, k: w.k } });
      const sid = secFor(w.head); if (sid !== undefined && sid !== x.sec) ops.push({ op: 'move', iid: x.id, sec: sid });
    }
    for (const w of ws) {
      if (w.m || !w.open) continue;
      const sid = secFor(w.head);
      ops.push({ op: 'add', iid: lrid(), text: w.text, ...(sid !== undefined ? { sec: sid } : {}), task: { p: w.t.path, k: w.k } });
    }
    if (ops.length) listOp(o.id, ops);
  }
  if (tick.length) setTaskStatus(tick, 'done');
}
// The open task an item is tied to, if it is still there.
function itemTask(o, x) {
  if (!x.task) return null;
  return (listTasks().get(o.id) || []).find(w => w.open && w.t.path === x.task.p && w.k === x.task.k)?.t || null;
}
// Deleting a tied item takes the list's link off its task (the task itself stays), so it does not come back.
function untieTask(o, x) {
  const t = itemTask(o, x); if (!t) return;
  const I = getIdx();
  editTasks([t], l => l.replace(WL, (m, bang, tt) => (listId(I.res(tt.trim())) === o.id ? '' : m)).replace(/[ \t]{2,}/g, ' ').replace(/\s+$/, ''));
}
function wireLists(Q) {
  const box = Q.obj, isL = () => !!listId(Q.active), isLs = () => Q.active === '@lists';
  box.addEventListener('submit', e => {
    if (!isLs() || !e.target.closest('.glnew')) return;
    e.preventDefault(); const i = e.target.querySelector('.glnewin'); createList(i.value);
  });
  box.addEventListener('click', e => {
    if (!isL()) return;
    const o = listOf(Q); if (!o) return;
    const b = e.target.closest('button'), r = e.target.closest('.glrow'), x = r && o.items.find(y => y.id === r.dataset.iid);
    if (b?.classList.contains('glmore') && x) { e.stopPropagation(); return itemMenu(Q, o, x, b); }
    // The whole row is a big target for a thumb in the store: tapping anywhere on it checks it off.
    if (x && (!b || b.classList.contains('glchk'))) return checkItem(o, x);
    if (!b) return;
    if (b.classList.contains('glsg')) {
      const y = o.items.find(z => z.id === b.dataset.iid); Q.lst.text = '';
      if (y?.done) { listOp(o.id, [{ op: 'check', iid: y.id, done: false }]); toast(`${y.text} is back${y.sec ? ' under ' + secName(o, y.sec) : ''}.`); }
      else { if (y) toast(`${y.text} is already on the list.`); paintPane(Q); }
      box.querySelector('.glin')?.focus(); return;
    }
    if (b.classList.contains('gladdb')) { const i = box.querySelector('.glin'); listAdd(Q, i.value); box.querySelector('.glin')?.focus(); return; }
    if (b.classList.contains('gladdto')) { const sid = b.closest('.glgroup').dataset.sid; Q.lst.sec = sid; LS.set(K('cortexui.listsec.' + o.id), sid); paintPane(Q); const i = box.querySelector('.glin'); i.focus(); i.scrollIntoView({ block: 'nearest' }); return; }
    if (b.classList.contains('glsmore')) { e.stopPropagation(); return secMenu(o, b.closest('.glgroup').dataset.sid, b); }
    if (b.classList.contains('gllmore')) { e.stopPropagation(); return listPageMenu(o, b); }
    if (b.classList.contains('glreset')) return listOp(o.id, [{ op: 'reset' }]);
    if (b.classList.contains('gldtog')) { Q.ldoneHide = !Q.ldoneHide; return paintPane(Q); }
  });
  box.addEventListener('input', e => {
    if (!isL() || !e.target.classList.contains('glin')) return;
    Q.lst.text = e.target.value; showListSug(Q);
  });
  box.addEventListener('keydown', e => {
    if (!isL() || !e.target.classList.contains('glin')) return;
    const sg = [...box.querySelectorAll('.glsug:not([hidden]) .glsg')];
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && sg.length) {
      e.preventDefault(); const n = sg.length, c = Q.lsugSel ?? -1;
      Q.lsugSel = e.key === 'ArrowDown' ? (c + 1 >= n ? -1 : c + 1) : (c - 1 < -1 ? n - 1 : c - 1);
      sg.forEach((x, i) => x.classList.toggle('on', i === Q.lsugSel)); return;
    }
    if (e.key === 'Escape') { Q.lst.text = e.target.value = ''; showListSug(Q); return; }
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    if (Q.lsugSel >= 0 && sg[Q.lsugSel]) return sg[Q.lsugSel].click();
    listAdd(Q, e.target.value);
  });
  // A pasted list with several lines adds every line at once.
  box.addEventListener('paste', e => {
    if (!isL() || !e.target.classList.contains('glin')) return;
    const t = e.clipboardData?.getData('text/plain') || '';
    if (!/\n/.test(t.trim())) return;
    e.preventDefault(); listAdd(Q, t);
  });
  box.addEventListener('change', e => {
    if (!isL() || !e.target.classList.contains('glsel')) return;
    const o = listOf(Q); if (!o) return;
    let v = e.target.value;
    if (v === '+') {
      const n = prompt('New heading, like a store name')?.trim();
      if (!n) { e.target.value = Q.lst.sec || ''; return; }
      const same = o.sections.find(s => lkey(s.name) === lkey(n));
      v = same ? same.id : lrid(); if (!same) listOp(o.id, [{ op: 'addSec', sid: v, name: n }]);
    }
    Q.lst.sec = v; LS.set(K('cortexui.listsec.' + o.id), v); paintPane(Q); box.querySelector('.glin')?.focus();
  });
  // Drag items to reorder them or move them under another heading (mouse; on a phone use the ⋯ menu).
  let dragI = null;
  const clear = () => box.querySelectorAll('.dropb,.dropa,.dropin').forEach(x => x.classList.remove('dropb', 'dropa', 'dropin'));
  const above = (el, e) => { const r = el.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; };
  box.addEventListener('dragstart', e => { if (!isL()) return; const r = e.target.closest?.('.glrow[draggable]'); if (!r) return; dragI = r.dataset.iid; r.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-cortexui-item', dragI); });
  box.addEventListener('dragend', () => { dragI = null; clear(); box.querySelector('.glrow.dragging')?.classList.remove('dragging'); });
  box.addEventListener('dragover', e => {
    if (!dragI) return; const g = e.target.closest('.glgroup:not(.gldone)'); if (!g) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move'; clear();
    const r = e.target.closest('.glrow'); if (r && r.dataset.iid !== dragI) r.classList.add(above(r, e) ? 'dropb' : 'dropa'); else if (!r) g.classList.add('dropin');
  });
  box.addEventListener('drop', e => {
    if (!dragI) return; const g = e.target.closest('.glgroup:not(.gldone)'), o = listOf(Q), iid = dragI; clear(); dragI = null;
    if (!g || !o) return; e.preventDefault();
    const sid = g.dataset.sid, r = e.target.closest('.glrow');
    let before = null;
    if (r) { if (r.dataset.iid === iid) return; before = above(r, e) ? r.dataset.iid : r.nextElementSibling?.dataset?.iid || null; }
    listOp(o.id, [{ op: 'move', iid, sec: sid, before }]);
  });
}

// ---------- Trackers ----------
// A tracker follows one thing over time: a habit to check off, a count, an amount that adds up (cups of water),
// time spent, a measurement (weight, credit score) or a rating (mood). Its log holds one number per day.
// Optional: a target per day, week, month, year or in total, a finish-by date, days of the week it is due,
// and "avoid" for habits to do less of, where the target is a limit. Trackers are logged from the side panel
// of a daily note, from the Trackers page, or from the tracker's own page.
const TK = {
  check: { label: 'Check off', hint: 'Done or not, once a day: meditate, brush teeth, vitamins.', avoidHint: 'Tick the days it happened: smoked, skipped the gym.' },
  count: { label: 'Count', hint: 'How many times: push-ups sets, coffees, calls made.', avoidHint: 'How many times it happened: snacks, cigarettes.' },
  amount: { label: 'Amount', hint: 'A number that adds up through the day: cups of water, pages, miles.', avoidHint: 'An amount to keep down: drinks, sugar in grams, money spent.' },
  time: { label: 'Time', hint: 'Minutes spent: reading, practice, walking.', avoidHint: 'Time to cut down: screen time, social media.' },
  measure: { label: 'Measurement', hint: 'A reading that goes up or down: weight, credit score, resting heart rate.' },
  rating: { label: 'Rating', hint: 'A score for the day: mood, sleep, energy.' }
};
const TCOLORS = ['leaf', 'place', 'person', 'link', 'ember', 'rose', 'sky', 'slate'];
const TICONS = ['💧', '🧘', '🏃', '📖', '💪', '🦷', '💊', '⚖️', '😴', '🙂', '🍎', '🚭', '☕', '💰', '✍️', '🎸'];
const PER = { day: 'a day', week: 'a week', month: 'a month', year: 'a year', all: 'in total' };
const THIS = { day: 'today', week: 'this week', month: 'this month', year: 'this year', all: 'so far' };
const UNITW = { day: ['day', 'days'], week: ['week', 'weeks'], month: ['month', 'months'], year: ['year', 'years'] };
const blankTracker = () => ({ name: '', kind: 'check', icon: '', color: 'leaf', unit: '', step: 1, scale: 5, avoid: false, period: 'day', target: null, startValue: null, days: [], start: localDate(), due: '', archived: false, daily: true, notes: '', log: {}, memo: {} });
const adds = t => t.kind === 'check' || t.kind === 'count' || t.kind === 'amount' || t.kind === 'time';
const canAvoid = t => adds(t);
const tColor = t => `var(--t-${TCOLORS.includes(t.color) ? t.color : 'leaf'})`;
const tIcon = (t, cls = '') => `<span class="ticon ${cls}" style="--tc:${tColor(t)}" aria-hidden="true">${t.icon ? esc(t.icon) : esc((t.name || '?').trim()[0]?.toUpperCase() || '?')}</span>`;
const fmtN = n => (Math.round(n * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 });
const weekday = s => new Date(dayNum(s) * 864e5).getUTCDay();
// What a check-off tracker aims for when nothing is filled in: once a day (or, to avoid, never).
const effTarget = t => (t.kind === 'check' && t.period === 'day' ? (t.avoid ? 0 : 1) : t.target ?? null);
function fmtV(t, v, unit = true) {
  if (v == null || Number.isNaN(v)) return '–';
  if (t.kind === 'time') { const m = Math.round(v), h = Math.floor(Math.abs(m) / 60), r = Math.abs(m) % 60; return (m < 0 ? '−' : '') + (h ? `${h}h${r ? ' ' + r + 'm' : ''}` : r + 'm'); }
  if (t.kind === 'check') return unit ? plural(v, 'day') : fmtN(v);
  if (t.kind === 'rating') return fmtN(v) + (unit ? '/' + t.scale : '');
  if (t.kind === 'count' && !t.unit) return unit ? plural(Math.round(v * 100) / 100, 'time') : fmtN(v);
  return fmtN(v) + (unit && t.unit ? ' ' + t.unit : '');
}
function parseV(t, s) {
  s = String(s ?? '').trim().replace(',', '.'); if (!s) return null;
  if (t.kind === 'time') {
    let m = s.match(/^(\d+):(\d{1,2})$/); if (m) return +m[1] * 60 + +m[2];
    m = s.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:utes?|s)?)?)?$/i); if (m && (m[1] || m[2])) return Math.round(+(m[1] || 0) * 60 + +(m[2] || 0));
  }
  const n = parseFloat(s); return Number.isFinite(n) ? n : null;
}
// ----- periods: a day, a week (from Sunday, like the calendar), a month, a year, or all time -----
function pStart(s, per) {
  if (per === 'day') return s;
  if (per === 'week') return numDay(dayNum(s) - weekday(s));
  if (per === 'month') return s.slice(0, 8) + '01';
  if (per === 'year') return s.slice(0, 5) + '01-01';
  return '0000-01-01';
}
function pStep(s, per, k = 1) {
  if (per === 'day') return numDay(dayNum(s) + k);
  if (per === 'week') return numDay(dayNum(s) + 7 * k);
  if (per === 'month') { const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1 + k, 1)); return numDay(Math.round(d / 864e5)); }
  if (per === 'year') return `${+s.slice(0, 4) + k}-01-01`;
  return '9999-12-31';
}
const pEnd = (s, per) => (per === 'all' ? '9999-12-31' : numDay(dayNum(pStep(pStart(s, per), per)) - 1));
function pName(s, per) {
  const d = new Date(dayNum(s) * 864e5), o = { timeZone: 'UTC' };
  if (per === 'day') return d.toLocaleDateString(undefined, { ...o, weekday: 'short', month: 'short', day: 'numeric' });
  if (per === 'week') return 'Week of ' + d.toLocaleDateString(undefined, { ...o, month: 'short', day: 'numeric' });
  if (per === 'month') return d.toLocaleDateString(undefined, { ...o, month: 'long', year: 'numeric' });
  if (per === 'year') return s.slice(0, 4);
  return 'All time';
}
// The log summed into periods: start of period -> { tot, n, last }. Kept until the tracker changes.
const bucketCache = new WeakMap();
function buckets(t, per) {
  let c = bucketCache.get(t); if (!c) bucketCache.set(t, (c = {}));
  if (c[per]) return c[per];
  const m = new Map();
  for (const d of Object.keys(t.log || {}).sort()) { const k = pStart(d, per), b = m.get(k) || { tot: 0, n: 0, last: null }; b.tot += t.log[d]; b.n++; b.last = t.log[d]; m.set(k, b); }
  return (c[per] = m);
}
// The one number a period comes to: a rating's average, a measurement's last reading, otherwise the sum.
const bval = (t, b) => (!b ? (adds(t) ? 0 : null) : t.kind === 'rating' ? b.tot / b.n : t.kind === 'measure' ? b.last : b.tot);
const pval = (t, s, per = t.period) => bval(t, buckets(t, per).get(pStart(s, per)));
function metV(t, v, per = t.period) {
  const tg = per === t.period ? effTarget(t) : null;
  if (t.kind === 'measure') return v != null;
  if (t.kind === 'rating') return v != null && (tg == null || v >= tg);
  v = v || 0;
  if (t.avoid) return v <= (tg ?? 0);
  return tg == null ? v > 0 : v >= tg;
}
const logDays = t => Object.keys(t.log || {}).sort();
// The latest reading before a day, shown faintly in an empty measurement box.
const lastBefore = (t, day) => { const d = logDays(t).filter(x => x < day).at(-1); return d ? t.log[d] : null; };
const tStart = t => { const f = logDays(t)[0], c = t.created ? localDate(new Date(t.created)) : localDate(); return [t.start || c, f].filter(Boolean).sort()[0]; };
const tEnded = (t, today = localDate()) => !!t.due && today > t.due;
const dueOn = (t, s) => !(t.days?.length && t.days.length < 7 && t.period === 'day' && !t.days.includes(weekday(s)));
// Streaks count periods in a row that met the target (or, with no target, had anything logged; to avoid: stayed under the limit).
// The current period only breaks a streak when it can no longer be met: a habit not done yet today keeps yesterday's streak.
function streaks(t, today = localDate()) {
  // Measurements have no streak, and neither does a running total (read 24 books this year): its pace says more.
  if (t.kind === 'measure' || (t.period === 'all' && !t.avoid)) return null;
  const per = t.period === 'all' ? 'day' : t.period, B = buckets(t, per);
  const last = t.due && t.due < today ? t.due : today, end = pStart(last, per);
  let s = pStart(tStart(t), per), run = 0, best = 0, bestEnd = null, met = 0, total = 0, n = 0, curOk = false;
  while (s <= end && n++ < 20000) {
    if (per === 'day' && !dueOn(t, s)) { s = pStep(s, per); continue; }
    const ok = metV(t, bval(t, B.get(s)), per), isCur = s === end && !tEnded(t, today);
    if (isCur) curOk = ok;
    if (ok) { run++; met++; total++; if (run >= best) { best = run; bestEnd = s; } }
    else if (!(isCur && !t.avoid)) { run = 0; total++; }
    s = pStep(s, per);
  }
  return { cur: run, best, bestEnd, met, total, per, curOk, rate: total ? met / total : null };
}
// The headline: where this period stands against the target, and for totals and measurements with a finish date, the pace.
function tProgress(t, today = localDate()) {
  const tg = effTarget(t), at = t.due && t.due < today ? t.due : today;
  if (t.kind === 'measure') {
    const ds = logDays(t), latest = ds.length ? t.log[ds.at(-1)] : null, start = t.startValue ?? (ds.length ? t.log[ds[0]] : null);
    const r = { v: latest, start, text: latest == null ? 'Nothing logged yet' : `${fmtV(t, latest)} on ${shortDate(dayOf(dailyPath(ds.at(-1))))}` };
    if (tg == null || latest == null) return r;
    const span = start - tg; r.frac = span === 0 ? 1 : Math.max(0, Math.min(1, (start - latest) / span)); r.togo = Math.abs(latest - tg);
    r.text = r.frac >= 1 || (span >= 0 ? latest <= tg : latest >= tg) ? `Reached ${fmtV(t, tg)}` : `${fmtV(t, r.togo)} to go to ${fmtV(t, tg)}`;
    if (t.due && r.frac < 1) {
      const a = dayNum(tStart(t)), b = dayNum(t.due), want = Math.max(0, Math.min(1, (dayNum(at) - a) / Math.max(1, b - a)));
      r.pace = r.frac >= want ? 'ahead' : 'behind';
    }
    return r;
  }
  const v = pval(t, at), lab = THIS[t.period];
  if (t.kind === 'rating') return { v, frac: tg != null && v != null ? Math.min(1, v / tg) : null, text: v == null ? `Not rated ${lab}` : `Average ${fmtV(t, v)} ${lab}` };
  if (tg == null) return { v, text: `${fmtV(t, v)} ${lab}` };
  if (t.avoid) return { v, frac: tg ? Math.min(1, v / tg) : v ? 1 : 0, over: v > tg, text: tg ? `${fmtV(t, v, false)} of max ${fmtV(t, tg)} ${lab}` : v ? `${fmtV(t, v)} ${lab}` : `None ${lab}` };
  const r = { v, frac: tg ? Math.min(1, v / tg) : 1, text: `${fmtV(t, v, false)} of ${fmtV(t, tg)} ${lab}` };
  if (t.kind === 'check' && t.period === 'day') r.text = v ? 'Done today' : 'Not done today';
  if (t.period === 'all' && t.due && v < tg) {
    const a = dayNum(tStart(t)), b = dayNum(t.due), want = tg * Math.max(0, Math.min(1, (dayNum(at) - a + 1) / Math.max(1, b - a + 1)));
    r.pace = v >= want ? 'ahead' : 'behind'; r.paceBy = t.kind === 'count' || t.kind === 'check' ? Math.ceil(Math.abs(v - want)) : Math.abs(v - want);
  }
  return r;
}
function goalText(t) {
  const tg = effTarget(t), per = PER[t.period];
  const days = t.days?.length && t.days.length < 7 && t.period === 'day' ? ' on ' + t.days.map(i => new Date(2024, 8, 1 + i).toLocaleDateString(undefined, { weekday: 'short' })).join(', ') : '';
  let g = '';
  if (t.kind === 'measure') g = tg != null ? `Reach ${fmtV(t, tg)}` : '';
  else if (t.kind === 'rating') g = tg != null ? `Average ${fmtN(tg)}/${t.scale} or better ${per}` : '';
  else if (t.kind === 'check' && t.period === 'day') g = (t.avoid ? 'Avoid it every day' : 'Every day') + days;
  else if (tg != null) g = `${t.avoid ? 'At most ' : ''}${fmtV(t, tg)} ${per}${days}`;
  else if (t.avoid) g = 'As little as possible';
  return [g, t.due ? `${tEnded(t) ? 'ended' : 'until'} ${shortDate(dayOf(dailyPath(t.due)))}` : ''].filter(Boolean).join(', ');
}
const kindLine = t => [t.avoid ? 'Avoid' : '', TK[t.kind].label + (t.unit && t.kind !== 'time' && t.kind !== 'check' ? ` (${t.unit})` : '')].filter(Boolean).join(' · ');
const sortedTrackers = () => [...trackers.values()].sort((a, b) => (a.archived - b.archived) || (tEnded(a) - tEnded(b)) || (a.created || 0) - (b.created || 0));
const activeTrackers = () => sortedTrackers().filter(t => !t.archived && !tEnded(t));
// How many daily trackers still want logging today, for the sidebar.
const trackersLeft = () => activeTrackers().filter(t => t.daily !== false && !t.avoid && t.period === 'day' && dueOn(t, localDate()) && !metV(t, pval(t, localDate()))).length;

// ----- logging -----
const trkPending = new Map(); // tracker id -> writes on their way, so echoes from the server don't undo quick taps
async function logTracker(id, day, change) {
  const t = trackers.get(id); if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
  // Shown at once; the server's answer replaces it when the last write is back.
  const log = { ...(t.log || {}) }, memo = { ...(t.memo || {}) };
  if (change.add !== undefined) { const v = Math.round(((log[day] || 0) + change.add) * 1e6) / 1e6; if (v === 0 && t.kind !== 'measure') delete log[day]; else log[day] = v; }
  else if (change.set === null) delete log[day]; else if (change.set !== undefined) log[day] = change.set;
  if (typeof change.memo === 'string') { if (change.memo.trim()) memo[day] = change.memo; else delete memo[day]; }
  trackers.set(id, { ...t, log, memo });
  repaintTrackers();
  trkPending.set(id, (trkPending.get(id) || 0) + 1);
  try {
    const saved = await api.logTracker({ id, date: day, ...change });
    trkPending.set(id, trkPending.get(id) - 1);
    if (!trkPending.get(id)) { trackers.set(id, saved); repaintTrackers(); }
  } catch (e) {
    trkPending.set(id, trkPending.get(id) - 1);
    try { const o = await api.getObject(id); if (o) trackers.set(id, o); } catch {}
    repaintTrackers(); toast('Could not log that: ' + e.message);
  }
}
const typing = el => { const a = document.activeElement; return !!a && el.contains(a) && a.matches('input:not([type=checkbox]), textarea, select'); };
// Everything that shows trackers: the side panel, the Trackers page and each tracker's page. A number being typed is left alone.
function repaintTrackers() {
  renderMargin(); renderObjList();
  for (const Q of panes) if ((Q.active === '@trackers' || trackerId(Q.active)) && !typing(Q.obj)) paintPane(Q);
}
// One row to log a tracker for one day: a tick, a − number + stepper, a number box or rating dots.
function logRow(t, day, opts = {}) {
  const v = t.log?.[day], st = adds(t) || t.kind === 'rating' ? streaks(t) : null, due = dueOn(t, day);
  const sub = [opts.sub !== false ? (t.kind === 'measure' ? (v == null ? goalText(t) || kindLine(t) : '') : t.period === 'day' && !(t.kind === 'check') ? (effTarget(t) != null ? `${t.avoid ? 'at most ' : 'of '}${fmtV(t, effTarget(t))}` : '') : t.period !== 'day' ? tProgress(t, day).text : '') : '',
    !due ? 'not due this day' : '', st?.cur > 1 && opts.streak !== false ? `<span class="tstreak" title="${esc(plural(st.cur, UNITW[st.per][0], UNITW[st.per][1]))} in a row">🔥 ${st.cur}</span>` : ''].filter(Boolean).join(' · ');
  let ctl;
  const num = `<input class="tnum" inputmode="decimal" value="${v == null ? '' : esc(t.kind === 'time' ? fmtV(t, v) : String(v))}" placeholder="${t.kind === 'time' ? '0m' : t.kind === 'measure' ? esc(lastBefore(t, day) ?? '') : '0'}" aria-label="${esc(t.name)}${t.unit ? ' in ' + esc(t.unit) : ''}">`;
  if (t.kind === 'check') ctl = `<button class="tchk${v ? ' on' : ''}${t.avoid ? ' avoid' : ''}" data-act="toggle" aria-pressed="${!!v}" title="${t.avoid ? (v ? 'It happened this day. Click to undo.' : 'Mark that it happened') : v ? 'Done. Click to undo.' : 'Mark as done'}"><svg><use href="#${t.avoid ? 'i-x' : 'i-tick'}"/></svg></button>`;
  else if (t.kind === 'rating') ctl = `<span class="trate" role="group" aria-label="Rate ${esc(t.name)}">${[...Array(t.scale || 5)].map((_, i) => `<button data-act="rate" data-v="${i + 1}" class="${v != null && i + 1 <= v ? 'on' : ''}" title="${i + 1} of ${t.scale}" aria-pressed="${v === i + 1}">${i + 1}</button>`).join('')}</span>`;
  else if (t.kind === 'measure') ctl = `<span class="tval">${num}${t.unit ? `<small>${esc(t.unit)}</small>` : ''}</span>`;
  else ctl = `<span class="tstep"><button data-act="dec" aria-label="Less" title="−${esc(fmtV(t, t.step || 1, false))}">−</button>${num}<button data-act="inc" aria-label="More" title="+${esc(fmtV(t, t.step || 1, false))}">+</button>${t.unit && t.kind !== 'time' ? `<small>${esc(t.unit)}</small>` : ''}</span>`;
  const done = t.kind === 'check' ? !!v && !t.avoid : adds(t) && t.period === 'day' && !t.avoid && metV(t, v);
  return `<div class="tkr k-${t.kind}${done ? ' done' : ''}${!due ? ' off' : ''}" data-tid="${esc(t.id)}" data-day="${day}" style="--tc:${tColor(t)}">${tIcon(t)}<span class="tname"><button class="tlink" data-p="${esc(trackerPath(t.id))}">${esc(t.name)}</button>${sub ? `<small>${sub}</small>` : ''}</span>${ctl}</div>`;
}
// Rows on any page react the same way.
document.addEventListener('click', e => {
  const b = e.target.closest('.tkr [data-act]'); if (!b) return;
  const r = b.closest('.tkr'), t = trackers.get(r.dataset.tid), day = r.dataset.day; if (!t) return;
  e.preventDefault(); e.stopPropagation();
  const a = b.dataset.act, v = t.log?.[day];
  if (a === 'toggle') logTracker(t.id, day, { set: v ? null : 1 });
  else if (a === 'inc' || a === 'dec') { if (a === 'dec' && !v) return; logTracker(t.id, day, { add: (a === 'inc' ? 1 : -1) * Math.min(t.step || 1, a === 'dec' ? v : Infinity) }); }
  else if (a === 'rate') logTracker(t.id, day, { set: +b.dataset.v === v ? null : +b.dataset.v });
}, true);
document.addEventListener('change', e => {
  const i = e.target.closest('.tkr .tnum'); if (!i) return;
  const r = i.closest('.tkr'), t = trackers.get(r.dataset.tid); if (!t) return;
  const raw = i.value.trim(), v = parseV(t, raw);
  if (raw && v == null) { toast(t.kind === 'time' ? 'Type minutes, like 45, 1:30 or 1h 30m.' : 'Type a number.'); i.value = t.log?.[r.dataset.day] ?? ''; return; }
  if ((v ?? null) === (t.log?.[r.dataset.day] ?? null)) return;
  i.blur(); logTracker(t.id, r.dataset.day, { set: v == null || (v === 0 && t.kind !== 'measure') ? null : v });
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest?.('.tkr .tnum')) { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); } });

// ----- the daily note's side panel -----
function renderTrackerPanel() {
  const sec = $('#trkSec'), box = $('#trk');
  if (typing(box)) return;
  const day = isDaily(cur) && view === 'note' ? cur.slice(6) : null;
  const list = day ? sortedTrackers().filter(t => !t.archived && t.daily !== false && !(t.due && day > t.due)) : [];
  sec.hidden = !list.length;
  if (!list.length) { box.innerHTML = ''; return; }
  const done = list.filter(t => !t.avoid && t.log?.[day] != null).length, want = list.filter(t => !t.avoid && dueOn(t, day)).length;
  $('#tkc').textContent = want ? `${done}/${want}` : '';
  box.innerHTML = list.sort((a, b) => dueOn(b, day) - dueOn(a, day)).map(t => logRow(t, day, { streak: day === localDate() })).join('');
}

// ----- the Trackers page -----
function dayPicker(Q) {
  const d = Q.tday || localDate(), t = localDate();
  return `<span class="tday"><button class="tdprev" title="Day before" aria-label="Day before">‹</button><input type="date" class="tdate" value="${d}" max="${t}" aria-label="Day to log"><button class="tdnext" title="Day after" aria-label="Day after"${d >= t ? ' disabled' : ''}>›</button>${d !== t ? '<button class="tdtoday">Today</button>' : ''}</span>`;
}
// The last 30 days, one row per tracker: a quick look at what has been kept up.
function consistency(list, n = 30) {
  const today = localDate(), days = [...Array(n)].map((_, i) => numDay(dayNum(today) - (n - 1 - i)));
  const head = `<div class="tgrid-h"><span></span>${days.map((d, i) => `<small>${i % 7 === (n - 1) % 7 ? new Date(dayNum(d) * 864e5).getUTCDate() : ''}</small>`).join('')}</div>`;
  return head + list.map(t => `<div class="tgrid-r" style="--tc:${tColor(t)}"><button class="tgname" data-p="${esc(trackerPath(t.id))}">${t.icon ? esc(t.icon) + ' ' : ''}${esc(t.name)}</button>${days.map(d => {
    const v = t.log?.[d];
    const cls = v == null ? (dueOn(t, d) ? '' : 'off') : t.avoid ? 'bad' : adds(t) && t.period === 'day' && effTarget(t) != null && !metV(t, v) ? 'part' : 'on';
    return `<i class="tc ${cls}" title="${esc(shortDate(dayOf(dailyPath(d))) + ': ' + (v == null ? 'nothing logged' : fmtV(t, v)))}"></i>`;
  }).join('')}</div>`).join('');
}
function trackerCard(t) {
  const p = tProgress(t), st = streaks(t), ended = tEnded(t);
  const bar = p.frac != null ? `<div class="tkbar${p.over ? ' over' : ''}"><i style="width:${Math.round(p.frac * 100)}%"></i></div>` : '';
  const facts = [st ? (st.cur ? `🔥 ${plural(st.cur, UNITW[st.per][0], UNITW[st.per][1])}` : 'No streak yet') : '',
    st?.best > 1 ? `best ${st.best}` : '', st?.rate != null && st.total > 1 ? `${Math.round(st.rate * 100)}% kept` : '',
    t.kind === 'measure' && p.start != null && p.v != null && p.v !== p.start ? `${p.v > p.start ? '+' : '−'}${fmtV(t, Math.abs(p.v - p.start))} since start` : '',
    p.pace ? `<span class="pace ${p.pace}">${p.pace === 'ahead' ? 'On pace' : 'Behind pace'}</span>` : ''].filter(Boolean).join(' · ');
  return `<section class="psec tcard${ended ? ' ended' : ''}" style="--tc:${tColor(t)}"><button class="tchead" data-p="${esc(trackerPath(t.id))}">${tIcon(t)}<span><b>${esc(t.name)}</b><small>${esc([kindLine(t), goalText(t)].filter(Boolean).join(' · '))}</small></span></button>`
    + `<p class="tnow">${esc(p.text)}</p>${bar}${facts ? `<p class="tfacts">${facts}</p>` : ''}${t.kind === 'measure' ? lineChart(t, 90, true) : miniWeeks(t)}</section>`;
}
// Twelve weeks of squares, for a card.
function miniWeeks(t, weeks = 26) {
  const today = localDate(), end = dayNum(today) + (6 - weekday(today)), start = end - weeks * 7 + 1; let h = '';
  for (let n = start; n <= end; n++) { const s = numDay(n); h += n > dayNum(today) ? '<i class="hc future"></i>' : `<i class="hc l${heatLvl(t, t.log?.[s])}" title="${esc(shortDate(dayOf(dailyPath(s))) + ': ' + (t.log?.[s] == null ? 'nothing' : fmtV(t, t.log[s])))}"></i>`; }
  return `<div class="tmini" style="--w:${weeks}">${h}</div>`;
}
function heatLvl(t, v) {
  if (v == null || (adds(t) && !v)) return 0;
  if (t.kind === 'check' || t.kind === 'measure') return 4;
  if (t.kind === 'rating') return Math.max(1, Math.min(4, Math.ceil(v / t.scale * 4)));
  const tg = t.period === 'day' ? effTarget(t) : null;
  if (tg) return t.avoid ? 4 : Math.max(1, Math.min(4, Math.ceil(v / tg * 4)));
  const vals = Object.values(t.log).filter(x => x > 0).sort((a, b) => a - b);
  if (vals[0] === vals.at(-1)) return 4;
  const q = f => vals[Math.floor((vals.length - 1) * f)] || 1;
  return v <= q(.25) ? 1 : v <= q(.5) ? 2 : v <= q(.75) ? 3 : 4;
}
function renderTrackers(Q) {
  const all = sortedTrackers(), act = all.filter(t => !t.archived && !tEnded(t)), rest = all.filter(t => t.archived || tEnded(t));
  const head = `<div class="ohead"><div class="otitle"><h1>Trackers</h1><p class="sub">${act.length ? plural(act.length, 'tracker') + ' going' : all.length ? 'Nothing being tracked right now' : 'Nothing tracked yet'}</p></div><button class="primary newtk"><svg><use href="#i-plus"/></svg>New tracker</button></div>`;
  if (!all.length) {
    Q.obj.innerHTML = head + `<div class="oempty"><svg class="big"><use href="#i-track"/></svg><p>Track habits and numbers over time: tick off meditation, count glasses of water, log your weight, rate your sleep. Give each one a target and a finish date to see your progress and streaks. Log them here or from the side panel of any daily note.</p><button class="primary newtk">Add the first tracker</button></div>`;
    return;
  }
  const today = localDate(), day = Q.tday || today;
  const due = act.filter(t => !t.avoid && dueOn(t, today)), doneT = due.filter(t => t.log?.[today] != null);
  const sts = act.map(t => [t, streaks(t)]).filter(x => x[1]?.cur).sort((a, b) => b[1].cur - a[1].cur), top = sts[0];
  const tgt = act.filter(t => effTarget(t) != null && t.kind !== 'measure'), onT = tgt.filter(t => metV(t, pval(t, today)));
  const wk0 = pStart(today, 'week'), entries = all.reduce((n, t) => n + Object.keys(t.log || {}).length, 0), wkN = all.reduce((n, t) => n + Object.keys(t.log || {}).filter(d => d >= wk0).length, 0);
  const tile = (v, l, s = '') => `<div class="dstat"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
  const tiles = `<div class="dstats">`
    + tile(due.length ? `${doneT.length} of ${due.length}` : '–', 'Logged today', due.length ? (doneT.length === due.length ? 'All done. Nice.' : `${due.length - doneT.length} to go`) : 'Nothing due today')
    + tile(top ? plural(top[1].cur, UNITW[top[1].per][0], UNITW[top[1].per][1]) : '–', 'Best streak going', top ? esc((top[0].icon ? top[0].icon + ' ' : '') + top[0].name) : 'Keep one up to start a streak')
    + tile(tgt.length ? `${onT.length} of ${tgt.length}` : '–', 'On target', tgt.length ? 'For the current day, week or month' : 'Give a tracker a target to see it here')
    + tile(entries.toLocaleString(), 'Entries logged', `${wkN.toLocaleString()} this week`)
    + `</div>`;
  const logS = act.length ? `<section class="psec wide tlogsec"><h3>Log <small>${day === today ? 'today' : esc(longDate(dayOf(dailyPath(day))))}</small>${dayPicker(Q)}</h3><div class="tlog">${act.map(t => logRow(t, day, { streak: day === today })).join('')}</div></section>` : '';
  const grid = act.length ? `<section class="psec wide"><h3>The last 30 days</h3><div class="tgrid">${consistency(act)}</div></section>` : '';
  const cards = act.map(trackerCard).join('');
  const old = rest.length ? `<section class="psec wide"><h3>Finished and archived <small>${rest.length}</small></h3><div class="dlist">${rest.map(t => { const st = streaks(t); return `<button class="drow" data-p="${esc(trackerPath(t.id))}">${tIcon(t)}<span class="dtx"><b>${esc(t.name)}</b><small class="dwd">${esc([t.archived ? 'Archived' : 'Ended ' + shortDate(dayOf(dailyPath(t.due))), kindLine(t), st?.best ? 'best streak ' + st.best : ''].filter(Boolean).join(' · '))}</small></span><small class="dw">${plural(Object.keys(t.log || {}).length, 'entry', 'entries')}</small></button>`; }).join('')}</div></section>` : '';
  Q.obj.innerHTML = head + tiles + `<div class="pgrid dgrid">${logS}${cards}${grid}${old}</div>`;
}
// ----- one tracker's page -----
function lineChart(t, days = 0, small = false) {
  let ds = logDays(t); if (days) { const from = numDay(dayNum(localDate()) - days); ds = ds.filter(d => d >= from); }
  if (ds.length < 2) return small ? '' : '<p class="none">Log two or more readings to see a chart.</p>';
  const W = 600, H = small ? 70 : 200, pl = small ? 4 : 44, pr = 10, pt = 10, pb = small ? 4 : 24;
  const vals = ds.map(d => t.log[d]), tg = t.target, lo0 = Math.min(...vals, tg ?? Infinity), hi0 = Math.max(...vals, tg ?? -Infinity), padY = (hi0 - lo0) * .08 || 1, lo = lo0 - padY, hi = hi0 + padY;
  const x0 = dayNum(ds[0]), x1 = Math.max(dayNum(ds.at(-1)), x0 + 1), X = d => pl + (dayNum(d) - x0) / (x1 - x0) * (W - pl - pr), Y = v => pt + (hi - v) / (hi - lo) * (H - pt - pb);
  const pts = ds.map(d => `${X(d).toFixed(1)},${Y(t.log[d]).toFixed(1)}`).join(' ');
  const dots = small ? '' : ds.map(d => `<circle cx="${X(d).toFixed(1)}" cy="${Y(t.log[d]).toFixed(1)}" r="3"><title>${esc(shortDate(dayOf(dailyPath(d))) + ': ' + fmtV(t, t.log[d]))}</title></circle>`).join('');
  const tl = tg != null ? `<line class="ttarget" x1="${pl}" x2="${W - pr}" y1="${Y(tg).toFixed(1)}" y2="${Y(tg).toFixed(1)}"/>${small ? '' : `<text x="${W - pr}" y="${(Y(tg) - 5).toFixed(1)}" text-anchor="end">Target ${esc(fmtV(t, tg))}</text>`}` : '';
  const axis = small ? '' : `<text x="${pl - 6}" y="${pt + 4}" text-anchor="end">${esc(fmtN(hi0))}</text><text x="${pl - 6}" y="${H - pb}" text-anchor="end">${esc(fmtN(lo0))}</text>`
    + `<text x="${pl}" y="${H - 6}">${esc(shortDate(dayOf(dailyPath(ds[0]))))}</text><text x="${W - pr}" y="${H - 6}" text-anchor="end">${esc(shortDate(dayOf(dailyPath(ds.at(-1)))))}</text>`;
  return `<svg class="tline${small ? ' small' : ''}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(t.name)} over time">${tl}<polyline points="${pts}"/>${dots}${axis}</svg>`;
}
// The last few periods as bars, with the target as a line.
function periodBars(t, n = 12) {
  const per = t.period === 'all' ? 'month' : t.period === 'day' ? 'week' : t.period, today = localDate();
  const tg = per === t.period ? effTarget(t) : null, B = buckets(t, per);
  const list = [...Array(n)].map((_, i) => pStep(pStart(today, per), per, -(n - 1 - i))).map(s => ({ s, v: bval(t, B.get(s)) }));
  const max = Math.max(...list.map(x => x.v || 0), tg || 0, 1e-9);
  const lab = s => per === 'week' ? new Date(dayNum(s) * 864e5).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'numeric', day: 'numeric' }) : per === 'month' ? new Date(dayNum(s) * 864e5).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short' }) : s.slice(0, 4);
  return `<div class="wbars tbars" style="--n:${n}">${tg ? `<b class="tbline" style="bottom:${Math.round(tg / max * 100) + 22}px" title="Target ${esc(fmtV(t, tg))}"></b>` : ''}${list.map(x => `<div class="wbar${tg != null && x.v != null && !metV(t, x.v, per) && (t.avoid || x.s !== pStart(today, per)) ? ' miss' : ''}" title="${esc(pName(x.s, per) + ': ' + fmtV(t, x.v))}"><span class="wv">${x.v ? esc(fmtV(t, x.v, false)) : ''}</span><i style="height:${Math.max(2, Math.round((x.v || 0) / max * 100))}px"></i><small>${esc(lab(x.s))}</small></div>`).join('')}</div>`;
}
function yearHeat(t) {
  const today = localDate(), tn = dayNum(today), end = tn + (6 - weekday(today)), start = end - 53 * 7 + 1;
  let cells = '', months = '', lastM = -1;
  for (let n = start; n <= end; n++) {
    const s = numDay(n), col = Math.floor((n - start) / 7);
    if ((n - start) % 7 === 0) { const m = +s.slice(5, 7); if (m !== lastM) { if (lastM !== -1 || +s.slice(8) <= 7) months += `<span style="grid-column:${col + 1}">${esc(new Date(+s.slice(0, 4), m - 1, 1).toLocaleDateString(undefined, { month: 'short' }))}</span>`; lastM = m; } }
    if (n > tn) { cells += '<i class="hc future"></i>'; continue; }
    const v = t.log?.[s], tip = `${longDate(dayOf(dailyPath(s)))} · ${v == null ? 'nothing logged' : fmtV(t, v)}`;
    cells += `<button class="hc l${heatLvl(t, v)}${n === tn ? ' now' : ''}" data-p="${dailyPath(s)}" title="${esc(tip)}" aria-label="${esc(tip)}"></button>`;
  }
  return `<div class="hwrap"><div class="hmon">${months}</div><div class="hgrid">${cells}</div></div>`;
}
function renderTracker(Q) {
  const t = trackers.get(trackerId(Q.active));
  if (!t) { Q.obj.innerHTML = '<div class="oempty"><p>This tracker is not here any more. It may have been deleted in another window.</p><button class="primary" data-p="@trackers">Back to Trackers</button></div>'; return; }
  const I = getIdx(), me = trackerPath(t.id), today = localDate(), day = Q.tday || today, p = tProgress(t), st = streaks(t), ds = logDays(t), vals = ds.map(d => t.log[d]);
  const tile = (v, l, s = '') => `<div class="dstat"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
  const per = THIS[t.period], tg = effTarget(t);
  let tiles = '';
  if (t.kind === 'measure') {
    tiles = tile(esc(fmtV(t, p.v)), 'Latest', ds.length ? esc(shortDate(dayOf(dailyPath(ds.at(-1))))) : 'Nothing logged yet')
      + tile(p.start != null && p.v != null ? (p.v - p.start > 0 ? '+' : p.v - p.start < 0 ? '−' : '') + esc(fmtV(t, Math.abs(p.v - p.start))) : '–', 'Change', p.start != null ? 'Since ' + esc(fmtV(t, p.start)) : '')
      + tile(tg != null ? Math.round((p.frac || 0) * 100) + '%' : '–', 'To target', tg != null ? esc(p.text) + (p.pace ? ` · <span class="pace ${p.pace}">${p.pace === 'ahead' ? 'on pace' : 'behind pace'}</span>` : '') : 'Edit to set a target')
      + tile(vals.length ? `${esc(fmtN(Math.min(...vals)))}–${esc(fmtN(Math.max(...vals)))}` : '–', 'Range', plural(vals.length, 'reading'));
  } else {
    const tot = adds(t) ? vals.reduce((a, b) => a + b, 0) : null, avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    const dayCheck = t.kind === 'check' && t.period === 'day', pv = pval(t, today);
    tiles = tile((dayCheck ? (pv ? (t.avoid ? 'Slipped' : 'Done') : t.avoid ? 'Clean' : 'Not yet') : esc(t.kind === 'rating' ? fmtV(t, pv) : fmtV(t, pv, t.kind !== 'check'))) + (tg != null && t.kind !== 'rating' && !dayCheck ? `<small class="of"> / ${esc(fmtV(t, tg, false))}</small>` : ''), t.period === 'all' ? 'So far' : per[0].toUpperCase() + per.slice(1), (dayCheck ? '' : esc(p.text)) + (p.pace ? ` · <span class="pace ${p.pace}">${p.pace === 'ahead' ? 'on pace' : 'behind by ' + esc(fmtV(t, p.paceBy))}</span>` : ''))
      + (!st ? (tg != null && p.v >= tg ? tile('Reached', 'Target', `${esc(fmtV(t, p.v))} of ${esc(fmtV(t, tg))}`) : p.pace ? tile(p.pace === 'ahead' ? 'On pace' : 'Behind', 'Pace', p.pace === 'behind' ? `${esc(fmtV(t, p.paceBy))} behind an even pace to ${esc(shortDate(dayOf(dailyPath(t.due))))}` : `Ahead of an even pace to ${esc(shortDate(dayOf(dailyPath(t.due))))}`) : tile(tg != null ? Math.round(p.v / tg * 100) + '%' : '–', 'Of target', tg != null ? (t.due ? '' : 'Set a finish date to see your pace') : 'Edit to set a target')) + tile(String(ds.length), 'Days logged', ds.length ? 'Since ' + esc(shortDate(dayOf(dailyPath(ds[0])))) : '') : '')
      + (!st ? '' : tile(plural(st.cur, UNITW[st.per][0], UNITW[st.per][1]), 'Current streak', st.cur ? (st.curOk ? 'Including ' + THIS[st.per] : `Log ${THIS[st.per]} to keep it`) : t.avoid ? 'Starts with a clean ' + UNITW[st.per][0] : 'Starts when you log')
      + tile(plural(st.best, UNITW[st.per][0], UNITW[st.per][1]), 'Longest streak', st.rate != null && st.total > 1 ? `${Math.round(st.rate * 100)}% of ${plural(st.total, UNITW[st.per][0], UNITW[st.per][1])} kept` : ''))
      + (t.kind === 'rating' ? tile(esc(fmtV(t, avg)), 'Average', plural(vals.length, 'day') + ' rated') : t.kind === 'check' ? tile(plural(vals.length, 'day'), t.avoid ? 'Days it happened' : 'Days done', ds.length ? 'Since ' + esc(shortDate(dayOf(dailyPath(ds[0])))) : '') : tile(esc(fmtV(t, tot)), 'Total', t.kind === 'count' ? 'Over ' + plural(ds.length, 'day') : `About ${esc(fmtV(t, avg))} on days logged`));
  }
  const bar = p.frac != null ? `<div class="tkbar big${p.over ? ' over' : ''}"><i style="width:${Math.round(p.frac * 100)}%"></i></div>` : '';
  const left = t.due && !tEnded(t) ? dayNum(t.due) - dayNum(today) : null;
  const memo = t.memo?.[day] || '';
  const logS = `<section class="psec wide tlogsec"><h3>Log <small>${day === today ? 'today' : esc(longDate(dayOf(dailyPath(day))))}</small>${dayPicker(Q)}</h3><div class="tlog">${logRow(t, day, { sub: false })}</div><input class="tmemo" data-day="${day}" value="${esc(memo)}" placeholder="A note for this day (optional)" maxlength="500" aria-label="Note for this day"></section>`;
  const chart = t.kind === 'measure' ? `<section class="psec wide"><h3>Over time</h3>${lineChart(t)}</section>`
    : `<section class="psec wide dheat"><h3>The last year <small>${plural(ds.filter(d => d >= numDay(dayNum(today) - 365)).length, 'day')} logged</small></h3>${yearHeat(t)}</section><section class="psec wide"><h3>By ${t.period === 'day' ? 'week' : t.period === 'all' ? 'month' : t.period}</h3>${periodBars(t)}</section>`;
  const hist = ds.length ? `<section class="psec wide"><h3>History <small>${plural(ds.length, 'entry', 'entries')}</small></h3><div class="thist">${ds.slice(-60).reverse().map(d => `<div class="threc"><button class="lnk" data-p="${dailyPath(d)}">${esc(shortDate(dayOf(dailyPath(d))))}${dayTitles[d] ? ' · ' + esc(dayTitles[d]) : ''}</button><b>${esc(fmtV(t, t.log[d]))}</b><span>${esc(t.memo?.[d] || '')}</span><button class="mini tdel" data-day="${d}" title="Remove this entry">✕</button></div>`).join('')}</div>${ds.length > 60 ? `<p class="none">Showing the latest 60.</p>` : ''}</section>` : '';
  const back = [...(I.back.get(me) || [])].sort((a, c) => (isDaily(c) - isDaily(a)) || (isDaily(a) ? c.localeCompare(a) : cmp(labelOf(a), labelOf(c))));
  const refs = back.map(p2 => { const sn = lineSnips(notes.get(p2).body, l => [...l.matchAll(WL)].some(m => I.res(m[2].trim()) === me), 3); return `<button class="ref" data-p="${esc(p2)}"><b>${esc(labelOf(p2, true))}</b>${sn.map(s => `<small>${snipHtml(s)}</small>`).join('')}</button>`; }).join('');
  Q.obj.innerHTML = `<article class="pview tracker" style="--tc:${tColor(t)}">
    <div class="phead">${tIcon(t, 'big')}<div class="pname"><h1>${esc(t.name)}</h1><p class="sub">${esc([kindLine(t), goalText(t)].filter(Boolean).join(' · '))}${left != null ? ` · <b>${left === 0 ? 'last day' : plural(left, 'day') + ' left'}</b>` : ''}${t.archived ? ' · Archived' : ''}</p></div><button class="tkarch">${t.archived ? 'Unarchive' : 'Archive'}</button><button class="tkedit">Edit</button></div>
    <div class="dstats">${tiles}</div>${bar}
    <div class="pgrid dgrid">${t.archived || tEnded(t) ? '' : logS}${chart}${hist}${t.notes?.trim() ? `<section class="psec wide"><h3>Notes</h3><div class="md">${renderMd(t.notes)}</div></section>` : ''}</div>
    <section class="mentions"><h2>Mentioned in <span>${back.length || ''}</span></h2>${refs || `<p class="none">Type <code>[[${esc(t.name)}]]</code> in any note to link it here.</p>`}</section></article>`;
  Q.obj.querySelectorAll('.md').forEach(decorate);
}
function wireTrackers(Q) {
  const box = Q.obj;
  const setDay = d => { const t = localDate(); Q.tday = !d || d > t ? t : d; paintPane(Q); };
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !(Q.active === '@trackers' || trackerId(Q.active))) return;
    if (b.classList.contains('newtk')) return openTrackerModal(null);
    if (b.classList.contains('tkedit')) return openTrackerModal(trackers.get(trackerId(Q.active)));
    if (b.classList.contains('tkarch')) { const t = trackers.get(trackerId(Q.active)); if (t) saveTracker({ ...t, archived: !t.archived }, t).then(s => s && toast(s.archived ? `Archived ${s.name}. It stays on the Trackers page, out of your daily notes.` : `${s.name} is back.`)); return; }
    if (b.classList.contains('tdel')) { const id = trackerId(Q.active); if (id) logTracker(id, b.dataset.day, { set: null, memo: '' }); return; }
    if (b.classList.contains('tdprev')) return setDay(numDay(dayNum(Q.tday || localDate()) - 1));
    if (b.classList.contains('tdnext')) return setDay(numDay(dayNum(Q.tday || localDate()) + 1));
    if (b.classList.contains('tdtoday')) return setDay(localDate());
  });
  box.addEventListener('change', e => {
    if (e.target.classList.contains('tdate')) return setDay(e.target.value);
    if (e.target.classList.contains('tmemo')) { const id = trackerId(Q.active); if (id) logTracker(id, e.target.dataset.day, { memo: e.target.value.trim() }); }
  });
}

// ----- the set-up box: new tracker or edit -----
let tkDraft = null, tkOld = null;
let tkGuard = null, tkInit = '';
function openTrackerModal(old, name = '') {
  tkOld = old || null;
  tkDraft = { ...blankTracker(), ...structuredClone(old || {}), ...(old ? {} : { name }) };
  tkInit = JSON.stringify(tkDraft); tkGuard?.reset();
  drawTrackerModal(); $('#trkm').hidden = false;
  setTimeout(() => $('#trkm [data-k=name]')?.focus(), 0);
}
function closeTrackerModal() { $('#trkm').hidden = true; tkDraft = tkOld = null; }
function drawTrackerModal() {
  const d = tkDraft, v = k => esc(d[k] ?? '');
  const unitPh = { count: 'times, sets, calls', amount: 'cups, pages, miles', measure: 'lbs, kg, points, bpm' }[d.kind] || '';
  const showTarget = !(d.kind === 'check' && d.period === 'day');
  const tgLabel = d.kind === 'measure' ? 'Target value' : d.kind === 'rating' ? 'Average at least' : d.avoid ? 'At most' : d.kind === 'check' ? 'Days' : 'Target';
  const periodSel = adds(d) || d.kind === 'rating' ? `<label>${d.kind === 'check' ? 'How often' : 'Per'}<select data-k="period">${Object.entries(d.kind === 'check' ? { day: 'Every day', week: 'Days a week', month: 'Days a month', year: 'Days a year', all: 'Days in total' } : { day: 'Day', week: 'Week', month: 'Month', year: 'Year', all: 'In total (keeps adding up)' }).map(([k, l]) => `<option value="${k}"${d.period === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : '';
  const wd = [...Array(7)].map((_, i) => new Date(2024, 8, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }));
  $('#trkBox').innerHTML = `<h2>${tkOld ? 'Edit ' + esc(tkOld.name) : 'New tracker'}</h2>
    <div class="tkrow"><label class="tkic">Icon<input data-k="icon" value="${v('icon')}" maxlength="4" placeholder="🙂" autocomplete="off"></label><label class="grow">Name<input data-k="name" value="${v('name')}" placeholder="Drink water, Meditate, Weight…" autocomplete="off" maxlength="120"></label></div>
    <div class="tkicons" role="group" aria-label="Pick an icon">${TICONS.map(i => `<button type="button" data-icon="${i}" class="${d.icon === i ? 'on' : ''}">${i}</button>`).join('')}</div>
    <div class="tkcolors" role="group" aria-label="Colour">${TCOLORS.map(c => `<button type="button" data-color="${c}" class="${d.color === c ? 'on' : ''}" style="--tc:var(--t-${c})" aria-label="${c}" aria-pressed="${d.color === c}"></button>`).join('')}</div>
    <fieldset class="tkkinds"><legend>What do you track?</legend>${Object.entries(TK).map(([k, x]) => `<button type="button" data-kind="${k}" class="${d.kind === k ? 'on' : ''}" aria-pressed="${d.kind === k}"><b>${x.label}</b><small>${esc(d.avoid && x.avoidHint ? x.avoidHint : x.hint)}</small></button>`).join('')}</fieldset>
    ${canAvoid(d) ? `<div class="tkseg" role="group" aria-label="Direction"><button type="button" data-avoid="0" class="${d.avoid ? '' : 'on'}">Build it up<small>More is better</small></button><button type="button" data-avoid="1" class="${d.avoid ? 'on' : ''}">Cut it down<small>A habit to avoid; the target is a limit</small></button></div>` : ''}
    <div class="tkrow">${periodSel}${showTarget ? `<label>${tgLabel}<input data-k="target" inputmode="decimal" value="${d.target ?? ''}" placeholder="${d.kind === 'time' ? 'Minutes, like 30' : 'Optional'}"></label>` : ''}${d.kind === 'count' || d.kind === 'amount' || d.kind === 'measure' ? `<label>Unit<input data-k="unit" value="${v('unit')}" placeholder="${unitPh}" maxlength="30"></label>` : ''}${d.kind === 'count' || d.kind === 'amount' || d.kind === 'time' ? `<label>Each + adds<input data-k="step" inputmode="decimal" value="${d.step ?? 1}"></label>` : ''}${d.kind === 'rating' ? `<label>Scale<select data-k="scale">${[3, 4, 5, 7, 10].map(n => `<option value="${n}"${+d.scale === n ? ' selected' : ''}>1 to ${n}</option>`).join('')}</select></label>` : ''}${d.kind === 'measure' ? `<label>Starting value<input data-k="startValue" inputmode="decimal" value="${d.startValue ?? ''}" placeholder="First reading"></label>` : ''}</div>
    ${d.period === 'day' && d.kind !== 'measure' ? `<div class="tkdays" role="group" aria-label="Days it is due"><span>Due on</span>${wd.map((w, i) => `<button type="button" data-day="${i}" class="${!d.days.length || d.days.includes(i) ? 'on' : ''}">${esc(w)}</button>`).join('')}</div>` : ''}
    <div class="tkrow"><label>Starts<input type="date" data-k="start" value="${v('start')}"></label><label>Finish by<input type="date" data-k="due" value="${v('due')}" min="${v('start')}"></label></div>
    <label class="tkchk"><input type="checkbox" data-k="daily"${d.daily !== false ? ' checked' : ''}> Show in the side panel of daily notes, to log it each day</label>
    <label>Notes<textarea data-k="notes" rows="2" placeholder="Why it matters, the plan… Markdown and [[links]] work here">${v('notes')}</textarea></label>
        <div class="row">${tkOld ? '<button type="button" class="tkdelete danger">Delete</button><span class="grow"></span>' : ''}<button type="button" class="tkcancel">Cancel</button><button type="button" class="primary tksave">${tkOld ? 'Save' : 'Add tracker'}</button></div>`;
}
{
  const m = $('#trkm'), box = $('#trkBox');
  const redraw = () => { const f = document.activeElement?.dataset?.k; drawTrackerModal(); if (f) box.querySelector(`[data-k="${f}"]`)?.focus(); };
  box.addEventListener('input', e => { const k = e.target.dataset.k; if (!k || !tkDraft) return; tkDraft[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; });
  box.addEventListener('change', e => { const k = e.target.dataset.k; if (k === 'period' || k === 'scale' || k === 'start') { tkDraft[k] = e.target.value; redraw(); } });
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !tkDraft) return;
    if (b.dataset.icon) { tkDraft.icon = tkDraft.icon === b.dataset.icon ? '' : b.dataset.icon; return redraw(); }
    if (b.dataset.color) { tkDraft.color = b.dataset.color; return redraw(); }
    if (b.dataset.kind) { tkDraft.kind = b.dataset.kind; if (!canAvoid(tkDraft)) tkDraft.avoid = false; if (b.dataset.kind === 'measure') tkDraft.period = 'day'; if (b.dataset.kind === 'time' && !tkOld) tkDraft.step = 15; if (b.dataset.kind !== 'time' && +tkDraft.step === 15 && !tkOld) tkDraft.step = 1; return redraw(); }
    if (b.dataset.avoid) { tkDraft.avoid = b.dataset.avoid === '1'; return redraw(); }
    if (b.dataset.day) { const i = +b.dataset.day; let s = tkDraft.days.length ? [...tkDraft.days] : [0, 1, 2, 3, 4, 5, 6]; s = s.includes(i) ? s.filter(x => x !== i) : [...s, i].sort(); tkDraft.days = s.length === 7 || !s.length ? [] : s; return redraw(); }
    if (b.classList.contains('tkcancel')) return closeTrackerModal();
    if (b.classList.contains('tksave')) return submitTracker();
    if (b.classList.contains('tkdelete')) return deleteTracker();
  });
  tkGuard = guardModal(m, closeTrackerModal, () => tkDraft && JSON.stringify(tkDraft) !== tkInit);
  m.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); tkGuard.esc(e); } if (e.key === 'Enter' && e.target.matches('input:not([type=checkbox])')) { e.preventDefault(); submitTracker(); } });
}
async function saveTracker(d, old) {
  let saved;
  try { saved = await api.saveObject({ ...d, type: 'tracker', id: old?.id, base: old?.mtime }); }
  catch (e) {
    if (e.message === 'conflict' && e.remote) { trackers.set(e.remote.id, e.remote); repaintTrackers(); toast(`${d.name} was changed somewhere else (maybe logged from another window). Open it again and make your change.`); return null; }
    toast('Could not save: ' + e.message); return null;
  }
  trackers.set(saved.id, saved); invalidate(); repaintTrackers(); renderSide();
  return saved;
}
async function submitTracker() {
  const d = tkDraft, old = tkOld, name = (d.name || '').trim(), focus = k => $(`#trkBox [data-k=${k}]`)?.focus();
  if (!name) { toast('Give this tracker a name.'); return focus('name'); }
  if (/[\[\]|#^]/.test(name)) { toast('A name cannot contain [ ] | # or ^.'); return focus('name'); }
  if ([...trackers.values()].some(x => x.id !== old?.id && x.name.toLowerCase() === name.toLowerCase())) { toast(`There is already a tracker called ${name}.`); return focus('name'); }
  const n = k => { const x = parseV(d, d[k]); return d[k] === '' || d[k] == null ? null : x; };
  for (const k of ['target', 'startValue', 'step']) if (d[k] !== '' && d[k] != null && parseV(d, d[k]) == null) { toast('That needs a number.'); return focus(k); }
  if (d.due && d.start && d.due < d.start) { toast('The finish date is before the start.'); return focus('due'); }
  const out = { ...d, name, target: n('target'), startValue: d.kind === 'measure' ? n('startValue') : null, step: Math.abs(n('step') || 1), scale: +d.scale || 5, icon: (d.icon || '').trim() };
  if (out.kind === 'check' && out.period === 'day') out.target = null;
  const I = getIdx(), saved = await saveTracker(out, old); if (!saved) return;
  // A rename updates the [[links]] that point at it.
  let count = 0;
  if (old && old.name !== saved.name) {
    const np = trackerPath(saved.id);
    for (const [p, nt] of notes) { const nb = nt.body.replace(WL, (m, bang, t, h, alias) => (I.res(t.trim()) === np ? `${bang}[[${saved.name}${h || ''}${alias != null ? '|' + alias : ''}]]` : m)); if (nb !== nt.body) { nt.body = nb; touch(p); count++; } }
    invalidate(); for (const R of panes) { R.rich?.refreshLinks(); renderTabs(R); }
  }
  closeTrackerModal();
  if (!old) { for (const R of panes) R.rich?.refreshLinks(); toast(`Added ${saved.name}. Log it from today's note or the Trackers page.`, 'Open it', () => open(trackerPath(saved.id))); }
  else toast(count ? `Saved, and updated links in ${plural(count, 'note')}.` : 'Saved.');
}
async function deleteTracker() {
  const o = tkOld; if (!o) return;
  const n = Object.keys(o.log || {}).length;
  if (!confirm(`Delete ${o.name}${n ? ` and its ${plural(n, 'entry', 'entries')}` : ''}? To keep the history but stop tracking, use Archive instead.`)) return;
  try { await api.removeObject(o.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  trackers.delete(o.id); invalidate(); closeTrackerModal();
  for (const R of [...panes]) closeTab(R, trackerPath(o.id));
  if (!P.active) open('@trackers');
  repaintTrackers(); renderSide();
  toast(`Deleted ${o.name}.`);
}

// ---------- Places ----------
// Places mirror People: a card grid, a page per place with its details and the notes that mention it,
// and [[Place name]] links from any note.
const blankPlace = () => ({ name: '', category: '', photo: '', address: '', phones: [], emails: [], websites: [], hours: '', people: [], notes: '' });
const PLACE_KINDS = ['Restaurant', 'Health', 'Dentist', 'Vet', 'School', 'Auto', 'Utility', 'Home', 'Shopping', 'Bank', 'Work', 'Wellness', 'Worship', 'Service', 'Travel', 'Other'];
const mapUrl = a => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(a.replace(/\s*\n\s*/g, ', '));
const webUrl = v => (/^https?:\/\//i.test(v) ? v : /^[\w.-]+\.[a-z]{2,}(\/.*)?$/i.test(v) ? 'https://' + v : null);
const webLabel = v => v.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/$/, '');
function renderPlaces(Q) {
  const list = [...places.values()].sort((a, b) => cmp(a.name, b.name));
  const cats = [...new Set(list.map(o => o.category).filter(Boolean))].sort(cmp);
  Q.pcat ??= '';
  if (Q.pcat && !cats.includes(Q.pcat)) Q.pcat = '';
  const card = o => {
    const line = (o.address || '').split('\n')[0];
    const hay = [o.name, o.category, o.address, o.notes].join(' ').toLowerCase();
    return `<button class="card place" data-p="${esc(placePath(o.id))}" data-s="${esc(hay)}" data-c="${esc(o.category || '')}">${avatar(o, 'cimg sq')}<span class="cbody"><b>${esc(o.name)}</b>${o.category ? `<small class="cat">${esc(o.category)}</small>` : ''}${line ? `<small>${esc(line)}</small>` : ''}</span></button>`;
  };
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Places</h1><p class="sub">${list.length ? list.length + (list.length === 1 ? ' place' : ' places') : 'No places yet'}</p></div>`
    + `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" placeholder="Search places" value="${esc(Q.pq)}" aria-label="Search places"></label>`
    + `<button class="pimport" title="Import businesses from a Google Contacts CSV or a vCard (.vcf) file">Import</button><input type="file" class="impfile" accept=".csv,.vcf,text/csv,text/vcard" hidden>`
    + `<button class="primary newpl"><svg><use href="#i-plus"/></svg>New place</button></div>`
    + (cats.length > 1 ? `<div class="catbar" role="group" aria-label="Filter by kind"><button class="catf${Q.pcat ? '' : ' on'}" data-cat="">All</button>${cats.map(c => `<button class="catf${Q.pcat === c ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)} <small>${list.filter(o => o.category === c).length}</small></button>`).join('')}</div>` : '')
    + (list.length ? `<div class="cards">${list.map(card).join('')}</div><p class="none nomatch" hidden>No place matches that.</p>`
      : `<div class="oempty"><svg class="big"><use href="#i-place"/></svg><p>Keep the places in your life in one spot: the dentist, the kids' school, the garage, a favourite restaurant. Mention one in any note with <code>[[its name]]</code>, and that note shows up on its page.</p><button class="primary newpl">Add the first place</button></div>`);
  filterCards(Q);
}
function renderPlace(Q) {
  const o = places.get(placeId(Q.active));
  if (!o && Q.active !== '@place/new') { Q.obj.innerHTML = '<div class="oempty"><p>This place is not here any more. It may have been deleted in another window.</p><button class="primary" data-p="@places">Back to Places</button></div>'; return; }
  if (Q.edit || !o) return renderPlaceForm(Q, o);
  const I = getIdx(), me = placePath(o.id);
  const sec = (title, inner, cls = '') => (inner ? `<section class="psec ${cls}"><h3>${title}</h3>${inner}</section>` : '');
  const md = s => (s.trim() ? `<div class="md">${renderMd(s)}</div>` : '');
  const contact = [
    ...(o.phones || []).map(p => `<div class="kv"><a href="tel:${esc(p.value.replace(/[^\d+*#]/g, ''))}">${esc(p.value)}</a>${p.label ? `<small>${esc(p.label)}</small>` : ''}</div>`),
    ...(o.emails || []).map(p => `<div class="kv"><a href="mailto:${esc(p.value)}">${esc(p.value)}</a>${p.label ? `<small>${esc(p.label)}</small>` : ''}</div>`),
    ...(o.websites || []).map(w => { const u = webUrl(w.value); return `<div class="kv">${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(webLabel(w.value))}</a>` : `<span>${esc(w.value)}</span>`}<small>${esc(w.label || 'Website')}</small></div>`; })
  ].join('');
  const addr = o.address ? `<div class="kv addr">${esc(o.address)}</div><a class="maplink" href="${esc(mapUrl(o.address))}" target="_blank" rel="noopener noreferrer">Open in maps</a>` : '';
  const ppl = (o.people || []).map(id => people.get(id)).filter(Boolean).sort((a, c) => cmp(a.name, c.name));
  const back = [...(I.back.get(me) || [])].sort((a, c) => (isDaily(c) - isDaily(a)) || (isDaily(a) ? c.localeCompare(a) : cmp(labelOf(a), labelOf(c))));
  const refs = back.map(p => {
    const sn = lineSnips(notes.get(p).body, l => [...l.matchAll(WL)].some(m => I.res(m[2].trim()) === me), 3);
    return `<button class="ref" data-p="${esc(p)}"><b>${esc(labelOf(p, true))}</b>${sn.map(s => `<small>${snipHtml(s)}</small>`).join('')}</button>`;
  }).join('');
  const nameRe = o.name.length >= 3 ? new RegExp(`(?<![\\p{L}\\p{N}])${reRegex(o.name)}(?![\\p{L}\\p{N}])`, 'iu') : null;
  const ments = nameRe ? [...notes.keys()].filter(p => !back.includes(p) && !isBlank(notes.get(p)) && nameRe.test(stripCode(notes.get(p).body).replace(WL, ' '))).slice(0, 30) : [];
  Q.obj.innerHTML = `<article class="pview place">
    <div class="phead">${avatar(o, 'big sq')}<div class="pname"><h1>${esc(o.name)}</h1>${o.category ? `<p class="sub">${esc(o.category)}</p>` : ''}</div><button class="pedit">Edit</button></div>
    <div class="pgrid">
      ${sec('Contact', contact)}${sec('Address', addr)}${sec('Hours', md(o.hours || ''))}
      ${sec('People here', ppl.length ? `<div class="pchips">${ppl.map(c => `<button class="chip pc" data-p="${esc(personPath(c.id))}">${avatar(c, 'xs')}${esc(c.name)}</button>`).join('')}</div>` : '')}
      ${sec('Notes', md(o.notes || ''), 'wide')}
    </div>
    ${contact || addr || o.hours || o.notes || ppl.length ? '' : '<p class="none">Nothing filled in yet. Use Edit to add the address, phone, website, hours and more.</p>'}
    ${placeTasks(o)}
    ${objFiles(o)}
    <section class="mentions"><h2>Mentioned in <span>${back.length || ''}</span></h2>${refs || `<p class="none">No notes link to ${esc(o.name)} yet. Type <code>[[${esc(o.name)}]]</code> in any note, today's for example.</p>`}
      ${ments.length ? `<h3>Named without a link</h3>${ments.map(p => `<button class="ref" data-p="${esc(p)}"><b>${esc(labelOf(p, true))}</b></button>`).join('')}` : ''}
    </section></article>`;
  Q.obj.querySelectorAll('.md').forEach(decorate);
}
function renderPlaceForm(Q, o) {
  const d = (Q.draft ??= { ...blankPlace(), ...structuredClone(o || {}) });
  const v = k => esc(d[k] || '');
  const rows = (list, pa, pb, typeB = 'text') => d[list].map((r, i) => `<div class="rowf" data-list="${list}" data-i="${i}"><input data-f="label" placeholder="${pa}" value="${esc(r.label || '')}" aria-label="${pa}"><input data-f="value" type="${typeB}" placeholder="${pb}" value="${esc(r.value || '')}" aria-label="${pb}"><button type="button" class="delrow" aria-label="Remove" title="Remove">×</button></div>`).join('');
  const chipBox = (k, ph, list) => `<div class="chips" data-chips="${k}">${d[k].map((x, i) => `<span class="chip">${esc(people.get(x)?.name || '?')}<button type="button" class="delchip" data-i="${i}" aria-label="Remove">×</button></span>`).join('')}<input class="chipin" placeholder="${ph}"${list ? ` list="${list}"` : ''} aria-label="${ph}"></div>`;
  Q.formBusy = true;
  setTimeout(() => { Q.formBusy = false; });
  Q.obj.innerHTML = `<form class="pform" novalidate>
    <div class="ohead"><div class="otitle"><h1>${o ? 'Edit ' + esc(o.name) : 'New place'}</h1></div><button type="button" class="pcancel">Cancel</button><button type="submit" class="primary">Save</button></div>
    <div class="frow photo">${avatar(d, 'big sq')}<div class="pbtns"><button type="button" class="pphoto">${d.photo ? 'Change photo' : 'Add a photo'}</button>${d.photo ? '<button type="button" class="pnophoto">Remove photo</button>' : ''}<input type="file" accept="image/*" class="pfile" hidden></div></div>
    <div class="fgrid">
      <label>Name<input data-k="name" value="${v('name')}" autocomplete="off" required></label>
      <label>Kind<input data-k="category" value="${v('category')}" list="placeKinds" autocomplete="off" placeholder="Restaurant, school, doctor…"></label>
    </div>
    <label class="full">Address<textarea data-k="address" rows="2">${v('address')}</textarea></label>
    <fieldset><legend>Phone numbers</legend>${rows('phones', 'Label, like Main', 'Number', 'tel')}<button type="button" class="addrow" data-list="phones">Add a phone number</button></fieldset>
    <fieldset><legend>Email addresses</legend>${rows('emails', 'Label, like Front desk', 'Email', 'email')}<button type="button" class="addrow" data-list="emails">Add an email</button></fieldset>
    <fieldset><legend>Websites</legend>${rows('websites', 'Label, like Booking', 'Link', 'url')}<button type="button" class="addrow" data-list="websites">Add a website</button></fieldset>
    <label class="full">Hours<textarea data-k="hours" rows="3" placeholder="Mon–Fri 8–5, Sat 9–12">${v('hours')}</textarea></label>
    <fieldset><legend>People here</legend>${chipBox('people', people.size ? 'Type a name and press Enter' : 'Add people first', 'peopleNames')}</fieldset>
    <label class="full">Notes<textarea data-k="notes" rows="4" placeholder="Parking, who to ask for, account numbers… Markdown and [[links]] work here">${v('notes')}</textarea></label>
    ${o ? '<div class="dzone"><button type="button" class="pdelete">Delete this place</button></div>' : ''}
  </form>`;
}
async function savePlace(Q) {
  const d = Q.draft, name = (d.name || '').trim(), old = places.get(placeId(Q.active));
  const focusName = () => Q.obj.querySelector('[data-k=name]')?.focus();
  if (!name) { toast('Give this place a name.'); return focusName(); }
  if (/[\[\]|#^]/.test(name)) { toast('A name cannot contain [ ] | # or ^.'); return focusName(); }
  if ([...places.values()].some(x => x.id !== old?.id && x.name.toLowerCase() === name.toLowerCase())) { toast(`There is already a place called ${name}. Add the area or street to tell them apart.`); return focusName(); }
  if ([...people.values()].some(x => x.name.toLowerCase() === name.toLowerCase())) toast(`Note: someone in People is also called ${name}, so [[${name}]] opens them. Rename one to link both.`);
  const I = getIdx();
  let saved;
  try { saved = await api.saveObject({ ...d, type: 'place', id: old?.id, base: old?.mtime, name }); }
  catch (e) {
    if (e.message === 'conflict' && e.remote) { places.set(e.remote.id, e.remote); Q.edit = false; Q.draft = null; paintPane(Q); return toast(`${name} was changed somewhere else, so that version is shown. Make your change again.`); }
    return toast('Could not save: ' + e.message);
  }
  places.set(saved.id, saved);
  const np = placePath(saved.id);
  let count = 0;
  if (old && old.name !== saved.name) {
    for (const [p, n] of notes) {
      const nb = n.body.replace(WL, (m, bang, t, h, alias) => (I.res(t.trim()) === np ? `${bang}[[${saved.name}${h || ''}${alias != null ? '|' + alias : ''}]]` : m));
      if (nb !== n.body) { n.body = nb; touch(p); count++; }
    }
  }
  if (Q.active === '@place/new') { Q.tabs = Q.tabs.map(x => (x === '@place/new' ? np : x)); Q.active = np; }
  Q.edit = false; Q.draft = null;
  invalidate();
  for (const R of panes) { renderTabs(R); if (R === Q || !R.edit) paintPane(R); }
  focusPane(Q, true); renderSide();
  toast(old ? (count ? `Saved, and updated links in ${count} note${count > 1 ? 's' : ''}.` : 'Saved.') : `Added ${saved.name}.`);
}
async function deletePlace(Q) {
  const o = places.get(placeId(Q.active)); if (!o) return;
  if (!confirm(`Delete ${o.name}? Notes that mention it keep the text, but the link will point nowhere.`)) return;
  try { await api.removeObject(o.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  places.delete(o.id); invalidate();
  Q.edit = false; Q.draft = null;
  for (const R of [...panes]) closeTab(R, placePath(o.id));
  if (!P.active) open('@places');
  for (const R of panes) if (isObj(R.active) && !R.edit) paintPane(R);
  renderSide();
  toast(`Deleted ${o.name}.`);
}
// Import businesses from a contacts export as places. Businesses that look like places are ticked;
// helplines and people are listed too, but left out unless ticked.
async function importPlaces(file) {
  if (api.kind !== 'server') return toast('Contacts can be imported when CortexUI runs on its server.');
  let list;
  try { list = CortexContacts.read(await file.text(), file.name); } catch (e) { return toast('Could not read that file: ' + e.message); }
  if (!list.length) return toast('No contacts found in that file. Use a Google Contacts CSV export or a .vcf file.');
  const existing = [...places.values()];
  for (const c of list) {
    c.place = CortexContacts.toPlace(c);
    c.match = existing.find(o => o.name.toLowerCase() === c.place.name.toLowerCase()) || null;
    c.kind = CortexContacts.looksLikePlace(c) ? 'place' : c.business ? 'service' : 'person';
    c.on = c.kind === 'place' && !!c.place.name;
  }
  const box = $('#cimp'), listEl = $('#impList'), q = $('#impQ');
  const summary = c => [c.place.category, c.phones[0]?.value, (c.address || '').split('\n')[0]].filter(Boolean).join(' · ') || 'No details';
  const row = (c, i) => `<label class="improw" data-i="${i}"><input type="checkbox"${c.on ? ' checked' : ''}><span class="who"><b>${esc(c.place.name || '(no name)')}</b><small>${esc(summary(c))}</small></span>`
    + (c.match ? '<span class="itag dup">Updates existing</span>' : '') + (c.merged > 1 ? `<span class="itag dup">${c.merged} entries merged</span>` : '') + '</label>';
  const part = k => list.map((c, i) => [c, i]).filter(([c]) => c.kind === k);
  const pl = part('place'), sv = part('service'), ppl = part('person');
  listEl.innerHTML = `<div class="impsec">Places (${pl.length})</div>` + pl.map(([c, i]) => row(c, i)).join('')
    + (sv.length ? `<div class="impsec">Phone lines and services, left out unless you tick them (${sv.length})</div>` + sv.map(([c, i]) => row(c, i)).join('') : '')
    + (ppl.length ? `<div class="impsec">Probably people, left out unless you tick them (${ppl.length})</div>` + ppl.map(([c, i]) => row(c, i)).join('') : '');
  $('#impHint').textContent = `${list.length} contacts in ${file.name}. Places already in CortexUI get any missing details filled in, and nothing is overwritten.`;
  const count = () => { $('#impCount').textContent = `${list.filter(c => c.on).length} selected`; };
  const shown = () => [...listEl.querySelectorAll('.improw')].filter(r => !r.hidden);
  listEl.onchange = e => { const r = e.target.closest('.improw'); if (r) { list[+r.dataset.i].on = e.target.checked; count(); } };
  q.value = ''; q.oninput = () => { const s = q.value.trim().toLowerCase(); for (const r of listEl.querySelectorAll('.improw')) r.hidden = !!s && !r.textContent.toLowerCase().includes(s); };
  const setShown = v => { for (const r of shown()) { r.querySelector('input').checked = v; list[+r.dataset.i].on = v; } count(); };
  $('#impAll').onclick = () => setShown(true); $('#impNone').onclick = () => setShown(false);
  const close = () => { box.hidden = true; };
  $('#impCancel').onclick = close;
  const guard = guardModal(box, close, null, false);
  box.onmousedown = e => { if (e.target === box) guard.outside(e); };
  box.onkeydown = e => { if (e.key === 'Escape') guard.esc(e); };
  count(); box.hidden = false; q.focus();
  $('#impGo').onclick = async () => {
    const todo = list.filter(c => c.on && c.place.name);
    if (!todo.length) return toast('Tick at least one contact.');
    $('#impGo').disabled = true;
    let added = 0, updated = 0; const failed = [];
    for (const [k, c] of todo.entries()) {
      $('#impCount').textContent = `Importing ${k + 1} of ${todo.length}…`;
      try {
        let o;
        const p = c.place;
        if (c.match) {
          const m = places.get(c.match.id) || c.match;
          o = { ...m, base: m.mtime };
          for (const f of ['category', 'address']) if (!o[f] && p[f]) o[f] = p[f];
          const same = (f, x, y) => (f === 'phones' ? x.value.replace(/\D/g, '') === y.value.replace(/\D/g, '') : x.value.toLowerCase() === y.value.toLowerCase());
          for (const f of ['phones', 'emails', 'websites']) o[f] = [...(m[f] || []), ...p[f].filter(x => !(m[f] || []).some(y => same(f, x, y)))];
          if (p.notes && !(m.notes || '').includes(p.notes)) o.notes = [m.notes, p.notes].filter(Boolean).join('\n\n');
        } else o = { ...p };
        const saved = await api.saveObject(o);
        places.set(saved.id, saved);
        if (c.match) updated++; else added++;
      } catch (e) { failed.push(c.place.name); }
    }
    $('#impGo').disabled = false; close();
    invalidate(); renderSide();
    for (const R of panes) if (isObj(R.active) && !R.edit) paintPane(R);
    toast(`Imported ${added} ${added === 1 ? 'place' : 'places'}${updated ? `, updated ${updated}` : ''}.${failed.length ? ` Could not import: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? '…' : ''}` : ''}`);
  };
}
// ---------- Links ----------
// Links are saved web pages: the address, and the title, description, picture and site icon that the server
// reads from the page (and keeps its own copy of). They work like the other objects: a card grid, a page each
// with the notes that mention it, [[Link name]] from any note, and quick create from [[ or /link.
const blankLink = () => ({ name: '', url: '', title: '', description: '', site: '', image: '', icon: '', tags: [], notes: '' });
// A page title made into a name a [[link]] can hold.
const linkName = t => String(t || '').replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s*\|\s*/g, ' - ').replace(/[#^]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120).trim();
// Two addresses for the same page compare equal: no www., no trailing slash, no #part, http or https.
function linkKey(url) {
  try { const u = new URL(url); return u.hostname.toLowerCase().replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + u.search; } catch { return String(url || '').toLowerCase(); }
}
const linkByUrl = (url, notId) => { const k = linkKey(url); return [...links.values()].find(o => o.id !== notId && o.url && linkKey(o.url) === k) || null; };
const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
// A name nothing else in the workspace answers to, so [[name]] opens this link.
function uniqueLinkName(n, id, taken) {
  const busy = x => (taken ? taken.has(x.toLowerCase()) : (r => !!r && r !== (id && linkPath(id)))(getIdx().res(x)));
  let name = n || 'Link', i = 1;
  while (busy(name)) name = `${n} ${++i}`;
  return name;
}
const linkIcon = (o, cls = 'lfav') => (o.icon ? `<img class="${cls}" src="${esc(api.fileUrl(o.icon))}" alt="" loading="lazy">` : `<svg class="${cls}"><use href="#i-link"/></svg>`);
// After a link is added or changed: [[links]] in open notes light up, and object pages and the sidebar catch up.
function linksChanged() {
  invalidate();
  for (const R of panes) { R.rich?.refreshLinks(); if (isObj(R.active) && !R.edit) paintPane(R); }
  renderSide();
}
// Puts what the page says about itself into a link. force: also replace what is already filled in.
function applyPreview(d, pv, force) {
  d.title = pv.title || d.title; d.site = pv.site || d.site; d.icon = pv.icon || d.icon;
  if (force || !d.description) d.description = pv.description || d.description;
  if (force || !d.image) d.image = pv.image || d.image;
}
// Fetches a saved link's page in the background and stores what it found.
async function fillPreview(id, { quiet = false } = {}) {
  const o = links.get(id); if (!o?.url || !api.linkPreview) return false;
  let pv; try { pv = await api.linkPreview(o.url); } catch (e) { if (!quiet) toast(`Saved, but could not read the page: ${e.message}`); return false; }
  const cur = links.get(id); if (!cur) return false;
  const d = structuredClone(cur); applyPreview(d, pv);
  let saved; try { saved = await api.saveObject({ ...d, type: 'link', base: cur.mtime }); } catch { return false; }
  links.set(saved.id, saved); linksChanged();
  // A link made from a bare address is named after it; offer the page's own title instead.
  const better = pv.title && uniqueLinkName(linkName(pv.title), id);
  if (!quiet && better && saved.name === linkName(webLabel(saved.url)) && better !== saved.name)
    toast(`Saved ${saved.name}. Its page is called “${better}”.`, 'Use that name', () => renameLink(id, better));
  return true;
}
// Renames a link and updates every [[link]] to it.
async function renameLink(id, name) {
  const o = links.get(id); if (!o) return;
  const I = getIdx(), me = linkPath(id);
  let saved; try { saved = await api.saveObject({ ...o, type: 'link', base: o.mtime, name }); } catch (e) { return toast('Could not rename: ' + e.message); }
  links.set(id, saved);
  const count = rewriteLinksTo(I, me, saved.name);
  linksChanged(); for (const R of panes) renderTabs(R);
  toast(count ? `Renamed, and updated links in ${count} note${count > 1 ? 's' : ''}.` : 'Renamed.');
}
function rewriteLinksTo(I, me, name) {
  let count = 0;
  for (const [p, n] of notes) {
    const nb = n.body.replace(WL, (m, bang, t, h, alias) => (I.res(t.trim()) === me ? `${bang}[[${name}${h || ''}${alias != null ? '|' + alias : ''}]]` : m));
    if (nb !== n.body) { n.body = nb; touch(p); count++; }
  }
  return count;
}
// /link and [[ → New link: the [[name]] is already in the note. A web address becomes the link's address.
async function quickLink(raw) {
  raw = raw.trim();
  const url = isWebAddr(raw) ? webUrl(raw.replace(/^www\./i, 'https://www.')) || '' : '', name = quickName('link', raw);
  if (getIdx().res(name)) return;
  const dup = url && linkByUrl(url);
  if (dup) return toast(`That address is already saved as ${dup.name}.`, 'Open it', () => open(linkPath(dup.id)));
  let saved;
  try { saved = await api.saveObject({ ...blankLink(), type: 'link', name, url }); } catch (e) { return toast(`Could not add ${name}: ${e.message}`); }
  links.set(saved.id, saved); linksChanged();
  if (url && api.linkPreview) { toast(`Added ${saved.name} to Links. Reading the page…`); fillPreview(saved.id); }
  else toast(`Added ${saved.name} to Links.`, 'Add the address', () => { open(linkPath(saved.id)); const Q = panes.find(R => R.active === linkPath(saved.id)); if (Q) { Q.edit = true; Q.draft = null; paintPane(Q); } });
}
// Links can be shown as cards or as a table. The choice is kept per workspace; the table sorts by any column.
let linksView = LS.get(K('cortexui.linksview'), 'cards'), linksSort = LS.get(K('cortexui.linkssort'), { k: 'added', dir: -1 });
async function loadLinksView() {
  if (api?.kind !== 'server') return;
  try { const r = await fetch(U('api/prefs?key=links-view'), { cache: 'no-store' }); if (!r.ok) return; const v = (await r.json()).value; if (v?.view) { linksView = v.view; linksSort = v.sort || linksSort; for (const Q of panes) if (Q.active === '@links') paintPane(Q); } } catch {}
}
function saveLinksView() {
  LS.set(K('cortexui.linksview'), linksView); LS.set(K('cortexui.linkssort'), linksSort);
  if (api?.kind === 'server') fetch(U('api/prefs?key=links-view'), { method: 'PUT', headers: J, body: JSON.stringify({ view: linksView, sort: linksSort }) }).catch(() => {});
  for (const Q of panes) if (Q.active === '@links') paintPane(Q);
}
const LINK_COLS = [['name', 'Name'], ['site', 'Site'], ['tags', 'Tags'], ['refs', 'Notes'], ['added', 'Added']];
function linksTable(list) {
  const I = getIdx(), refs = o => [...(I.back.get(linkPath(o.id)) || [])].length;
  const val = { name: o => o.name.toLowerCase(), site: o => hostOf(o.url) || '~', tags: o => (o.tags || []).join(', ').toLowerCase() || '~', refs, added: o => o.created || 0 };
  const { k, dir } = LINK_COLS.some(c => c[0] === linksSort.k) ? linksSort : { k: 'added', dir: -1 }, f = val[k];
  const rows = list.slice().sort((a, b) => { const x = f(a), y = f(b); return (typeof x === 'number' ? x - y : cmp(String(x), String(y))) * dir || cmp(a.name, b.name); });
  const head = LINK_COLS.map(([c, t]) => `<th class="c-${c}"><button class="lsort${c === k ? ' on' : ''}" data-sort="${c}" aria-label="Sort by ${t}">${t}${c === k ? (dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('') + '<th class="c-go"></th>';
  const row = o => {
    const host = hostOf(o.url), n = refs(o), hay = [o.name, o.title, o.description, o.url, o.site, ...(o.tags || []), o.notes].join(' ').toLowerCase();
    return `<tr class="lrow" data-p="${esc(linkPath(o.id))}" data-s="${esc(hay)}" data-t="${esc((o.tags || []).join('\n'))}">`
      + `<td class="c-name"><button data-p="${esc(linkPath(o.id))}">${linkIcon(o, 'lfav')}<span><b>${esc(o.name)}</b>${o.description ? `<small>${esc(o.description)}</small>` : ''}</span></button></td>`
      + `<td class="c-site">${esc(host || '—')}</td>`
      + `<td class="c-tags">${(o.tags || []).length ? `<span class="ltags">${o.tags.map(t => `<span>${esc(t)}</span>`).join('')}</span>` : ''}</td>`
      + `<td class="c-refs">${n || ''}</td>`
      + `<td class="c-added">${o.created ? esc(new Date(o.created).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })) : ''}</td>`
      + `<td class="c-go">${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer" title="Open ${esc(host)}" aria-label="Open ${esc(host)}">↗</a>` : ''}</td></tr>`;
  };
  return `<div class="ltable-wrap"><table class="ltable"><thead><tr>${head}</tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>`;
}
function renderLinks(Q) {
  const list = [...links.values()].sort((a, b) => (b.created || 0) - (a.created || 0) || cmp(a.name, b.name));
  const count = new Map(); for (const o of list) for (const t of o.tags || []) count.set(t, (count.get(t) || 0) + 1);
  const tags = [...count].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])).slice(0, 40).map(x => x[0]);
  Q.pcat ??= '';
  if (Q.pcat && !count.has(Q.pcat)) Q.pcat = '';
  const missing = api.linkPreview ? list.filter(o => o.url && !o.title && !o.image && !o.icon).length : 0;
  const card = o => {
    const host = hostOf(o.url), hay = [o.name, o.title, o.description, o.url, o.site, ...(o.tags || []), o.notes].join(' ').toLowerCase();
    const thumb = o.image ? `<span class="lthumb"><img src="${esc(api.fileUrl(o.image))}" alt="" loading="lazy"></span>` : `<span class="lthumb none">${linkIcon(o, 'lbig')}</span>`;
    const meta = [o.site && o.site.toLowerCase() !== host ? o.site : '', host].filter(Boolean).join(' · ');
    return `<button class="card linkc" data-p="${esc(linkPath(o.id))}" data-s="${esc(hay)}" data-t="${esc((o.tags || []).join('\n'))}">${thumb}<span class="cbody"><b>${esc(o.name)}</b>${o.description ? `<span class="psnip">${esc(o.description)}</span>` : ''}<small class="lsite">${o.icon ? linkIcon(o, 'lfav') : ''}<span>${esc(meta || 'No address yet')}</span></small>${o.tags?.length ? `<small class="ltags">${o.tags.slice(0, 4).map(t => `<span>${esc(t)}</span>`).join('')}</small>` : ''}</span></button>`;
  };
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Links</h1><p class="sub">${list.length ? list.length + (list.length === 1 ? ' link' : ' links') : 'No links yet'}</p></div>`
    + `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" placeholder="Search links" value="${esc(Q.pq)}" aria-label="Search links"></label>`
    + `<button class="pimport" title="Import bookmarks exported from Chrome, Edge, Firefox or Safari (.html), or a text file with one address per line">Import</button><input type="file" class="impfile" accept=".html,.htm,.txt,text/html,text/plain" hidden>`
    + `<span class="lview" role="group" aria-label="Show links as"><button class="lviewb${linksView !== 'table' ? ' on' : ''}" data-view="cards" aria-pressed="${linksView !== 'table'}">Cards</button><button class="lviewb${linksView === 'table' ? ' on' : ''}" data-view="table" aria-pressed="${linksView === 'table'}">Table</button></span>`
    + `<button class="primary newlk"><svg><use href="#i-plus"/></svg>New link</button></div>`
    + `<form class="ladd" novalidate><svg><use href="#i-link"/></svg><input class="laddq" type="url" inputmode="url" placeholder="Paste a web address and press Enter to save it" aria-label="Web address to save" autocomplete="off"><button class="primary" type="submit">Save</button></form>`
    + (missing ? `<p class="lmissing">${missing} ${missing === 1 ? 'link has' : 'links have'} no preview yet. <button class="lprevs">Get previews</button></p>` : '')
    + (tags.length ? `<div class="catbar" role="group" aria-label="Filter by tag"><button class="catf${Q.pcat ? '' : ' on'}" data-cat="">All</button>${tags.map(t => `<button class="catf${Q.pcat === t ? ' on' : ''}" data-cat="${esc(t)}">${esc(t)} <small>${count.get(t)}</small></button>`).join('')}</div>` : '')
    + (list.length ? (linksView === 'table' ? linksTable(list) : `<div class="cards links">${list.map(card).join('')}</div>`) + '<p class="none nomatch" hidden>No link matches that.</p>'
      : `<div class="oempty"><svg class="big"><use href="#i-link"/></svg><p>Save the web pages worth coming back to: articles, recipes, tools, videos. Paste an address above and CortexUI fetches its title and picture. Mention one in any note with <code>[[its name]]</code>, or type <code>/link</code> and paste an address without leaving the note you are in.</p></div>`);
  filterCards(Q);
}
function linkMentions(o, me) {
  const I = getIdx();
  const back = [...(I.back.get(me) || [])].sort((a, c) => (isDaily(c) - isDaily(a)) || (isDaily(a) ? c.localeCompare(a) : cmp(labelOf(a), labelOf(c))));
  const refs = back.map(p => {
    const sn = lineSnips(notes.get(p).body, l => [...l.matchAll(WL)].some(m => I.res(m[2].trim()) === me), 3);
    return `<button class="ref" data-p="${esc(p)}"><b>${esc(labelOf(p, true))}</b>${sn.map(s => `<small>${snipHtml(s)}</small>`).join('')}</button>`;
  }).join('');
  return `<section class="mentions"><h2>Mentioned in <span>${back.length || ''}</span></h2>${refs || `<p class="none">No notes link to ${esc(o.name)} yet. Type <code>[[${esc(o.name)}]]</code> in any note, today's for example.</p>`}</section>`;
}
function renderLink(Q) {
  const o = links.get(linkId(Q.active));
  if (!o && Q.active !== '@link/new') { Q.obj.innerHTML = '<div class="oempty"><p>This link is not here any more. It may have been deleted in another window.</p><button class="primary" data-p="@links">Back to Links</button></div>'; return; }
  if (Q.edit || !o) return renderLinkForm(Q, o);
  const me = linkPath(o.id), host = hostOf(o.url);
  const sec = (title, inner, cls = '') => (inner ? `<section class="psec ${cls}"><h3>${title}</h3>${inner}</section>` : '');
  const go = o.url ? ` href="${esc(o.url)}" target="_blank" rel="noopener noreferrer"` : '';
  Q.obj.innerHTML = `<article class="pview link">
    ${o.image ? `<a class="lhero"${go}><img src="${esc(api.fileUrl(o.image))}" alt=""></a>` : ''}
    <div class="phead"><span class="lfavbox">${linkIcon(o, 'lbig')}</span><div class="pname"><h1>${esc(o.name)}</h1><p class="sub">${o.url ? `<a${go}>${esc(webLabel(o.url))}</a>` : 'No web address yet'}${o.site && o.site.toLowerCase() !== host ? ` · ${esc(o.site)}` : ''}</p></div>
      ${o.url ? `<a class="lopen primary"${go}>Open</a><button class="lcopy" title="Copy the address">Copy</button>` : ''}<button class="pedit">Edit</button></div>
    <div class="pgrid">
      ${sec('About', o.description ? `<p class="ldesc">${esc(o.description)}</p>` : '')}
      ${sec(o.title && o.title !== o.name ? 'Page title' : '', o.title && o.title !== o.name ? `<p class="ldesc">${esc(o.title)}</p>` : '')}
      ${sec('Tags', o.tags?.length ? `<div class="pchips">${o.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : '')}
      ${sec('Notes', o.notes?.trim() ? `<div class="md">${renderMd(o.notes)}</div>` : '', 'wide')}
    </div>
    ${o.url || o.description || o.notes || o.tags?.length ? '' : '<p class="none">Nothing filled in yet. Use Edit to add the web address.</p>'}
    ${placeTasks(o, me)}
    ${objFiles(o)}
    ${linkMentions(o, me)}</article>`;
  Q.obj.querySelectorAll('.md').forEach(decorate);
}
function renderLinkForm(Q, o) {
  const d = (Q.draft ??= { ...blankLink(), ...structuredClone(o || {}) });
  const v = k => esc(d[k] || '');
  Q.formBusy = true;
  setTimeout(() => { Q.formBusy = false; });
  Q.obj.innerHTML = `<form class="pform" novalidate>
    <div class="ohead"><div class="otitle"><h1>${o ? 'Edit ' + esc(o.name) : 'New link'}</h1></div><button type="button" class="pcancel">Cancel</button><button type="submit" class="primary">Save</button></div>
    <label class="full">Web address<span class="lurl"><input data-k="url" type="url" inputmode="url" value="${v('url')}" autocomplete="off" placeholder="https://…">${api.linkPreview ? `<button type="button" class="lrefresh"${Q.lbusy ? ' disabled' : ''}>${Q.lbusy ? 'Reading the page…' : d.title || d.image ? 'Refresh preview' : 'Get preview'}</button>` : ''}</span></label>
    <div class="fgrid">
      <label>Name<input data-k="name" value="${v('name')}" autocomplete="off" required placeholder="Filled in from the page"></label>
      <label>Site<input data-k="site" value="${v('site')}" autocomplete="off"></label>
    </div>
    <label class="full">Description<textarea data-k="description" rows="3">${v('description')}</textarea></label>
    ${d.image ? `<div class="frow lpic"><img src="${esc(api.fileUrl(d.image))}" alt=""><button type="button" class="lnoimg">Remove picture</button></div>` : ''}
    <fieldset><legend>Tags</legend><div class="chips" data-chips="tags">${d.tags.map((x, i) => `<span class="chip">${esc(x)}<button type="button" class="delchip" data-i="${i}" aria-label="Remove">×</button></span>`).join('')}<input class="chipin" placeholder="Type a tag and press Enter" aria-label="Add a tag"></div></fieldset>
    <label class="full">Notes<textarea data-k="notes" rows="4" placeholder="Why you saved it, what to try… Markdown and [[links]] work here">${v('notes')}</textarea></label>
    ${o ? '<div class="dzone"><button type="button" class="pdelete">Delete this link</button></div>' : ''}
  </form>`;
  if (!o && !d.url) setTimeout(() => Q.obj.querySelector('[data-k=url]')?.focus());
}
// Reads the page for the form. force: replace what is filled in (the Refresh button); otherwise only fill gaps.
async function previewForm(Q, force) {
  const d = Q.draft, url = webUrl((d?.url || '').trim());
  if (!d || !url || !api.linkPreview || Q.lbusy) return;
  d.url = url; Q.lbusy = true; Q.lpv = url; reform(Q);
  let pv; try { pv = await api.linkPreview(url); } catch (e) { toast('Could not read the page: ' + e.message); }
  Q.lbusy = false;
  if (Q.draft !== d) return;
  if (pv) { applyPreview(d, pv, force); if (!d.name.trim() && pv.title) d.name = uniqueLinkName(linkName(pv.title), linkId(Q.active)); }
  if (!d.name.trim()) d.name = uniqueLinkName(linkName(webLabel(url)), linkId(Q.active));
  reform(Q);
}
const refreshLinkForm = Q => previewForm(Q, true);
const autoPreview = Q => { const u = webUrl((Q.draft?.url || '').trim()); if (u && u !== Q.lpv && !(Q.draft.title && links.get(linkId(Q.active))?.url === u)) previewForm(Q, false); };
async function saveLink(Q) {
  const d = Q.draft, old = links.get(linkId(Q.active));
  const focus = k => Q.obj.querySelector(`[data-k=${k}]`)?.focus();
  const raw = (d.url || '').trim(), url = raw ? webUrl(raw) : '';
  if (raw && !url) { toast('That web address does not look right. It should start with https://'); return focus('url'); }
  d.url = url;
  if (!(d.name || '').trim() && url) d.name = uniqueLinkName(linkName(d.title || webLabel(url)), old?.id);
  const name = (d.name || '').trim();
  if (!name) { toast('Give this link a name, or paste its web address.'); return focus('name'); }
  if (/[\[\]|#^]/.test(name)) { toast('A name cannot contain [ ] | # or ^.'); return focus('name'); }
  if ([...links.values()].some(x => x.id !== old?.id && x.name.toLowerCase() === name.toLowerCase())) { toast(`There is already a link called ${name}. Give this one a different name.`); return focus('name'); }
  const dup = url && linkByUrl(url, old?.id);
  if (dup) { toast(`That address is already saved as ${dup.name}.`, 'Open it', () => open(linkPath(dup.id))); return focus('url'); }
  const r = getIdx().res(name);
  if (r && r !== (old && linkPath(old.id)) && !linkId(r)) toast(`Note: ${labelOf(r)} is also called ${name}, so [[${name}]] opens that. Rename one to link both.`);
  const I = getIdx();
  let saved;
  try { saved = await api.saveObject({ ...d, type: 'link', id: old?.id, base: old?.mtime, name }); }
  catch (e) {
    if (e.message === 'conflict' && e.remote) { links.set(e.remote.id, e.remote); Q.edit = false; Q.draft = null; paintPane(Q); return toast(`${name} was changed somewhere else, so that version is shown. Make your change again.`); }
    return toast('Could not save: ' + e.message);
  }
  links.set(saved.id, saved);
  const np = linkPath(saved.id);
  const count = old && old.name !== saved.name ? rewriteLinksTo(I, np, saved.name) : 0;
  if (Q.active === '@link/new') { Q.tabs = Q.tabs.map(x => (x === '@link/new' ? np : x)); Q.active = np; }
  Q.edit = false; Q.draft = null; Q.lpv = null;
  invalidate();
  for (const R of panes) { renderTabs(R); R.rich?.refreshLinks(); if (R === Q || !R.edit) paintPane(R); }
  focusPane(Q, true); renderSide();
  toast(old ? (count ? `Saved, and updated links in ${count} note${count > 1 ? 's' : ''}.` : 'Saved.') : `Added ${saved.name}.`);
  if (saved.url && !saved.title && !saved.image && !saved.icon) fillPreview(saved.id, { quiet: true });
}
async function deleteLink(Q) {
  const o = links.get(linkId(Q.active)); if (!o) return;
  if (!confirm(`Delete ${o.name}? Notes that mention it keep the text, but the link will point nowhere.`)) return;
  try { await api.removeObject(o.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  links.delete(o.id); invalidate();
  Q.edit = false; Q.draft = null;
  for (const R of [...panes]) closeTab(R, linkPath(o.id));
  if (!P.active) open('@links');
  for (const R of panes) if (isObj(R.active) && !R.edit) paintPane(R);
  renderSide();
  toast(`Deleted ${o.name}.`);
}
// The box at the top of Links: paste an address, press Enter, and it is saved with its preview.
async function addLinkFromBar(Q, input) {
  const raw = input.value.trim(); if (!raw) return input.focus();
  const url = webUrl(raw);
  if (!url) return toast('That web address does not look right. It should start with https://');
  const dup = linkByUrl(url);
  if (dup) { input.value = ''; return toast(`That address is already saved as ${dup.name}.`, 'Open it', () => open(linkPath(dup.id))); }
  input.disabled = true; const btn = input.form?.querySelector('button'); if (btn) btn.textContent = 'Saving…';
  const d = { ...blankLink(), url };
  if (api.linkPreview) try { applyPreview(d, await api.linkPreview(url), true); } catch (e) { toast('Saved without a preview: ' + e.message); }
  d.name = uniqueLinkName(linkName(d.title || webLabel(url)));
  let saved;
  try { saved = await api.saveObject({ ...d, type: 'link' }); }
  catch (e) { input.disabled = false; if (btn) btn.textContent = 'Save'; return toast('Could not save: ' + e.message); }
  links.set(saved.id, saved); linksChanged();
  if (Q.active === '@links') Q.obj.querySelector('.laddq')?.focus();
  toast(`Saved ${saved.name}.`, 'Open it', () => open(linkPath(saved.id)));
}
// Fetches previews for links that have none, a few at a time (after an import, for example).
let previewRun = null;
async function fetchMissingPreviews(ids) {
  if (!api.linkPreview) return;
  if (previewRun) return toast('Already getting previews.');
  // Imported links already carry a title, so for them only a missing picture and icon count.
  const todo = (ids || [...links.keys()]).filter(id => { const o = links.get(id); return o?.url && !o.image && !o.icon && (ids || !o.title); });
  if (!todo.length) return;
  let ok = 0, done = 0;
  previewRun = true;
  toast(`Getting previews for ${todo.length} ${todo.length === 1 ? 'link' : 'links'}…`);
  const worker = async () => { while (todo.length) { const id = todo.shift(); if (await fillPreview(id, { quiet: true })) ok++; done++; } };
  try { await Promise.all([worker(), worker(), worker()]); } finally { previewRun = null; }
  toast(`Got previews for ${ok} of ${done} ${done === 1 ? 'link' : 'links'}.${ok < done ? ' Some sites do not let CortexUI read them.' : ''}`);
}
// Bookmarks exported from a browser (the usual bookmarks .html file), or any text with web addresses in it.
// Folders become tags. Addresses already saved are skipped.
const ROOT_FOLDERS = new Set(['bookmarks', 'bookmarks bar', 'bookmarks toolbar', 'bookmarks menu', 'other bookmarks', 'mobile bookmarks', 'favorites', 'favorites bar', 'favourites', 'favourites bar', 'imported', 'imported from firefox', 'imported from chrome', 'imported from edge']);
async function importBookmarks(file) {
  let text; try { text = await file.text(); } catch (e) { return toast('Could not read that file: ' + e.message); }
  const found = [];
  if (/<a\s[^>]*href/i.test(text)) {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href').trim(); if (!/^https?:\/\//i.test(href)) continue;
      const tags = [];
      for (let el = a.parentElement; el; el = el.parentElement) if (el.tagName === 'DL') { const h = el.previousElementSibling; if (h?.tagName === 'H3') { const t = h.textContent.replace(/\s+/g, ' ').trim(); if (t && !ROOT_FOLDERS.has(t.toLowerCase())) tags.unshift(t.slice(0, 60)); } }
      found.push({ url: href, title: a.textContent.replace(/\s+/g, ' ').trim(), tags });
    }
  } else for (const m of text.matchAll(/https?:\/\/[^\s"'<>()\[\]]+/gi)) found.push({ url: m[0].replace(/[.,;:!?]+$/, ''), title: '', tags: [] });
  const seen = new Set([...links.values()].filter(o => o.url).map(o => linkKey(o.url))), list = [];
  let skipped = 0;
  for (const f of found) { const url = webUrl(f.url); if (!url) continue; const k = linkKey(url); if (seen.has(k)) { skipped++; continue; } seen.add(k); list.push({ ...f, url }); }
  if (!list.length) return toast(found.length ? 'Every address in that file is already saved.' : 'No web addresses found in that file. Export your bookmarks from the browser as an .html file.');
  if (!confirm(`Import ${list.length} ${list.length === 1 ? 'link' : 'links'} from ${file.name}?${skipped ? ` ${skipped} already saved will be skipped.` : ''} Bookmark folders become tags.${api.linkPreview ? ' CortexUI then reads each page for its picture and description in the background.' : ''}`)) return;
  const taken = new Set([...[...people.values(), ...places.values(), ...links.values()].map(o => o.name.toLowerCase()), ...[...notes.keys()].map(p => nameOf(p).toLowerCase())]);
  const added = []; let failed = 0;
  for (let i = 0; i < list.length; i++) {
    const f = list[i], name = uniqueLinkName(linkName(f.title || webLabel(f.url)) || 'Link', null, taken);
    taken.add(name.toLowerCase());
    try { const saved = await api.saveObject({ ...blankLink(), type: 'link', name, url: f.url, title: f.title, tags: [...new Set(f.tags)] }); links.set(saved.id, saved); added.push(saved.id); }
    catch { failed++; }
    if (i % 25 === 24) { toast(`Imported ${i + 1} of ${list.length}…`); linksChanged(); }
  }
  linksChanged();
  toast(`Imported ${added.length} ${added.length === 1 ? 'link' : 'links'}.${failed ? ` ${failed} could not be saved.` : ''}`);
  // Bookmarks bring a title already; previews add the picture, icon and description.
  if (api.linkPreview && added.length) fetchMissingPreviews(added);
}
// The form, save and delete for whichever kind of object the pane shows.
const isPlaceQ = Q => Q.active === '@places' || Q.active === '@place/new' || !!placeId(Q.active);
const isLinkQ = Q => Q.active === '@links' || Q.active === '@link/new' || !!linkId(Q.active);
const reform = Q => (isBookQ(Q) ? renderBookForm(Q, books.get(bookId(Q.active))) : isMovieQ(Q) ? renderMovieForm(Q, movies.get(movieId(Q.active))) : isRecipeQ(Q) ? renderRecipeForm(Q, recipes.get(recipeId(Q.active))) : isLinkQ(Q) ? renderLinkForm(Q, links.get(linkId(Q.active))) : isPlaceQ(Q) ? renderPlaceForm(Q, places.get(placeId(Q.active))) : renderPersonForm(Q, people.get(personId(Q.active))));
const saveObj = Q => (isBookQ(Q) ? saveBook(Q) : isMovieQ(Q) ? saveMovie(Q) : isRecipeQ(Q) ? saveRecipe(Q) : isLinkQ(Q) ? saveLink(Q) : isPlaceQ(Q) ? savePlace(Q) : savePerson(Q));
function wireObjects(Q) {
  const box = Q.obj;
  box.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('a.wl, a.tag')) return previewClick(e);
    const b = t.closest('button');
    if (!b) { if (t.closest('tr.filerow')) { if (!t.closest('a')) t.closest('tr.filerow').querySelector('a.fopen')?.click(); return; } const tr = !t.closest('a') && t.closest('tr.lrow'); if (tr) open(tr.dataset.p, e.ctrlKey || e.metaKey ? { newTab: true } : {}); return; }
    if (b.classList.contains('newp')) return open('@person/new');
    if (b.classList.contains('newpl')) return open('@place/new');
    if (b.classList.contains('newpg')) return newNote();
    if (b.classList.contains('dgo')) return today({});
    if (b.dataset.dmore) { dailyMore[b.dataset.dmore] = !dailyMore[b.dataset.dmore]; return renderDaily(Q); }
    if (b.classList.contains('newlk')) return open('@link/new');
    if (b.classList.contains('fupload') || b.classList.contains('oattach')) return pickAndAdd(Q);
    if (b.classList.contains('ofrm')) { const f = b.dataset.f; return changeObjFiles(Q, l => l.filter(x => x !== f)); }
    if (b.classList.contains('fviewb')) { filesView = b.dataset.view; return saveFilesView(); }
    if (b.classList.contains('fsort')) { const k = b.dataset.sort; filesSort = { k, dir: filesSort.k === k ? -filesSort.dir : k === 'added' || k === 'size' || k === 'uses' ? -1 : 1 }; return saveFilesView(); }
    if (b.classList.contains('fcopy')) { const s = `![[${nameOf(b.dataset.f)}]]`; navigator.clipboard?.writeText(s).then(() => toast(`Copied ${s}. Paste it into any note.`), () => toast(s)); return; }
    if (b.classList.contains('fdel')) {
      // Two clicks: the first asks, the second deletes. Notes that show the file will show it as missing.
      if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Delete?'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = '✕'; } }, 4000); return; }
      return deleteFile(b.dataset.f);
    }
    if (b.classList.contains('lviewb')) { linksView = b.dataset.view; return saveLinksView(); }
    if (b.classList.contains('lsort')) { const k = b.dataset.sort; linksSort = { k, dir: linksSort.k === k ? -linksSort.dir : k === 'added' || k === 'refs' ? -1 : 1 }; return saveLinksView(); }
    if (b.classList.contains('lrefresh')) return refreshLinkForm(Q);
    if (b.classList.contains('lnoimg')) { Q.draft.image = ''; return reform(Q); }
    if (b.classList.contains('lprevs')) return fetchMissingPreviews();
    if (b.classList.contains('lcopy')) { const o = links.get(linkId(Q.active)); if (o?.url) navigator.clipboard?.writeText(o.url).then(() => toast('Copied the address.'), () => toast(o.url)); return; }
    if (b.classList.contains('catf')) { Q.pcat = b.dataset.cat; box.querySelectorAll('.catf').forEach(x => x.classList.toggle('on', x === b)); return filterCards(Q); }
    if (b.classList.contains('pimport')) return box.querySelector('.impfile').click();
    if (b.classList.contains('pedit')) { Q.edit = true; Q.draft = null; return paintPane(Q); }
    if (b.classList.contains('pcancel')) {
      Q.draft = null;
      if (isNewObj(Q.active)) return closeTab(Q, Q.active);
      Q.edit = false; return paintPane(Q);
    }
    if (b.classList.contains('pdelete')) return isBookQ(Q) ? deleteBook(Q) : isMovieQ(Q) ? deleteMovie(Q) : isRecipeQ(Q) ? deleteRecipe(Q) : isLinkQ(Q) ? deleteLink(Q) : isPlaceQ(Q) ? deletePlace(Q) : deletePerson(Q);
    if (b.classList.contains('pphoto')) return box.querySelector('.pfile').click();
    if (b.classList.contains('pnophoto')) { Q.draft.photo = ''; return reform(Q); }
    if (b.classList.contains('addrow')) {
      const l = b.dataset.list; Q.draft[l].push(newRow(l)); reform(Q);
      box.querySelector(`.rowf[data-list="${l}"][data-i="${Q.draft[l].length - 1}"] input`)?.focus(); return;
    }
    if (b.classList.contains('delrow')) { const r = b.closest('.rowf'); Q.draft[r.dataset.list].splice(+r.dataset.i, 1); return reform(Q); }
    if (b.classList.contains('delchip')) { const k = b.closest('[data-chips]').dataset.chips; Q.draft[k].splice(+b.dataset.i, 1); return reform(Q); }
    if (b.dataset.p) return open(b.dataset.p, e.ctrlKey || e.metaKey ? { newTab: true } : {});
  });
  box.addEventListener('auxclick', e => { const b = e.target.closest('button[data-p]'); if (b && e.button === 1) { e.preventDefault(); open(b.dataset.p, { newTab: true }); } });
  box.addEventListener('contextmenu', e => { const b = e.target.closest('button[data-p]'); if (b) { e.preventDefault(); showCtx(b.dataset.p, e.clientX, e.clientY); } });
  box.addEventListener('input', e => {
    const t = e.target;
    if (t.closest('.osearch')) { Q.pq = t.value; return filterCards(Q); }
    if (!Q.draft) return;
    if (t.dataset.k) Q.draft[t.dataset.k] = t.value;
    const r = t.closest('.rowf'); if (r && t.dataset.f) Q.draft[r.dataset.list][+r.dataset.i][t.dataset.f] = t.value;
  });
  box.addEventListener('keydown', e => {
    const t = e.target;
    if (t.classList.contains('chipin')) {
      const k = t.closest('[data-chips]').dataset.chips;
      if (e.key === 'Enter' || (e.key === ',' && k !== 'connections' && k !== 'people')) { e.preventDefault(); addChip(Q, k, t); }
      else if (e.key === 'Backspace' && !t.value && Q.draft[k].length) { Q.draft[k].pop(); reform(Q); Q.obj.querySelector(`[data-chips="${k}"] .chipin`)?.focus(); }
      return;
    }
    if (e.key === 'Enter' && t.classList.contains('laddq')) { e.preventDefault(); return addLinkFromBar(Q, t); }
    if (e.key === 'Enter' && t.matches('input:not([type=search])') && Q.draft) { e.preventDefault(); saveObj(Q); }
    if (e.key === 'Escape' && Q.draft) { e.preventDefault(); box.querySelector('.pcancel')?.click(); }
  });
  box.addEventListener('change', async e => {
    const t = e.target;
    if (t.classList.contains('chipin') && t.list && t.value && !Q.formBusy) { const k = t.closest('[data-chips]').dataset.chips; if ((k === 'connections' || k === 'people') && [...people.values()].some(x => x.name === t.value)) addChip(Q, k, t); }
    if (t.classList.contains('fassetsb')) { Q.fassets = t.checked; return paintPane(Q); }
    if (t.classList.contains('impfile') && t.files?.[0]) { const f = t.files[0]; t.value = ''; return isLinkQ(Q) ? importBookmarks(f) : importContacts(f, isPlaceQ(Q) ? 'place' : 'person'); }
    if (t.dataset.k === 'url' && Q.draft && isLinkQ(Q)) autoPreview(Q);
    if (!t.classList.contains('pfile') || !t.files?.[0]) return;
    if (!api.upload) return toast('Photos can be added when CortexUI runs on its server.');
    const f = t.files[0]; t.value = '';
    const blob = await cropPhoto(f); if (!blob) return;
    const stem = (Q.draft.name || '').trim().replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/\s+/g, '-') || 'photo';
    try { const p = await api.upload(blob, stem + '.jpg'); files.push(p); Q.draft.photo = p; reform(Q); }
    catch (err) { toast('Could not add the photo: ' + err.message); }
  });
  box.addEventListener('submit', e => { e.preventDefault(); if (e.target.classList.contains('ladd')) return addLinkFromBar(Q, e.target.querySelector('.laddq')); if (Q.draft) saveObj(Q); });
  box.addEventListener('paste', e => { const t = e.target; if (t.dataset?.k === 'url' && Q.draft && isLinkQ(Q)) setTimeout(() => autoPreview(Q), 0); });
}

// ---------- Recipes ----------
// A recipe keeps its ingredients and steps as lines; { h } lines are section headings ("For the sauce").
// Quantities stay in the ingredient text and are read here, so the page can scale them.
// servings = what the recipe makes as written; the servings box on its page scales the ingredients (and the totals).
// portions = what you split the whole batch into for calories and macros. Empty: the same as servings.
const blankRecipe = () => ({ name: '', photo: '', url: '', site: '', author: '', description: '', servings: null, yieldText: '', portions: null, prep: null, cook: null, total: null, category: '', cuisine: '', tags: [], rating: 0, fav: false, ingredients: [], steps: [], nutrition: { basis: 'serving' }, made: [], notes: '' });
const NUTS = [['calories', 'Calories', 'kcal'], ['protein', 'Protein', 'g'], ['carbs', 'Carbs', 'g'], ['fat', 'Fat', 'g'], ['satFat', 'Saturated fat', 'g'], ['fiber', 'Fiber', 'g'], ['sugar', 'Sugar', 'g'], ['sodium', 'Sodium', 'mg'], ['cholesterol', 'Cholesterol', 'mg']];
const rcPending = new Map(); // recipe id -> saves on their way, so server echoes don't undo quick taps
const isRecipeQ = Q => Q.active === '@recipes' || Q.active === '@recipe/new' || !!recipeId(Q.active);

// ----- quantities -----
const UFRAC = { '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅕': 1 / 5, '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6, '⅚': 5 / 6, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 };
const UF = Object.keys(UFRAC).join('');
const QNUM = `(?:\\d+\\s+\\d+\\s*[/⁄]\\s*\\d+|\\d+\\s*[/⁄]\\s*\\d+|\\d+(?:\\.\\d+)?(?:\\s*[${UF}])?|\\.\\d+|[${UF}])`;
const QTY = new RegExp(`^\\s*(${QNUM})(?:\\s*(?:-|–|—|to|or)\\s*(${QNUM}))?(?![\\d/])`, 'i');
function qVal(s) {
  s = s.replace(/⁄/g, '/').trim();
  let m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/); if (m) return +m[1] + (+m[3] ? +m[2] / +m[3] : 0);
  m = s.match(/^(\d+)\s*\/\s*(\d+)$/); if (m) return +m[2] ? +m[1] / +m[2] : 0;
  m = s.match(new RegExp(`^(\\d+(?:\\.\\d+)?)?\\s*([${UF}])?$`)); if (m) return (m[1] ? +m[1] : 0) + (m[2] ? UFRAC[m[2]] : 0);
  return +s || 0;
}
// "1 1/2 cups flour" -> { q: 1.5, q2: null, rest: " cups flour" }. No quantity: q is null.
function parseIng(t) {
  const m = t.match(QTY);
  if (!m || /^\s*\d+\s*(%|°|x\b)/i.test(t)) return { q: null, q2: null, rest: t };
  return { q: qVal(m[1]), q2: m[2] ? qVal(m[2]) : null, rest: t.slice(m[0].length) };
}
const METRIC = /^\s*(g|gr|grams?|kg|kilos?|kilograms?|ml|mls|millilit(?:er|re)s?|l|lit(?:er|re)s?|cl|dl|mg|%)\b/i;
const NICE = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']];
// A scaled quantity as a cook would write it: 1½, ⅓, 375 (grams stay decimal).
function fmtQ(v, metric) {
  if (!(v > 0)) return '0';
  if (metric || v >= 20) { const r = v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v * 2) / 2 : Math.round(v * 10) / 10; return r.toLocaleString(undefined, { maximumFractionDigits: 1 }); }
  let w = Math.floor(v), f = v - w, best = NICE[0], d = 1;
  for (const n of NICE) if (Math.abs(f - n[0]) < d) { d = Math.abs(f - n[0]); best = n; }
  if (d > 0.04) return (Math.round(v * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (best[0] === 1) { w++; best = NICE[0]; }
  return w ? w + best[1] : best[1] || '0';
}
// The ingredient line with its quantity multiplied by f; the quantity is wrapped in <b>.
function ingHtml(t, f) {
  const p = parseIng(t);
  if (p.q == null) return inlineMd(t);
  const metric = METRIC.test(p.rest), q = fmtQ(p.q * f, metric) + (p.q2 != null ? '–' + fmtQ(p.q2 * f, metric) : '');
  return `<b class="rcq">${esc(q)}</b>${inlineMd(p.rest)}`;
}
const ingText = (t, f) => { const p = parseIng(t); if (p.q == null || f === 1) return t; const metric = METRIC.test(p.rest); return fmtQ(p.q * f, metric) + (p.q2 != null ? '–' + fmtQ(p.q2 * f, metric) : '') + p.rest; };
// What to put on a shopping list for an ingredient: "2 cans (14 oz) diced tomatoes, drained" -> "Diced tomatoes".
const UNIT = /^(?:fl\.?\s*oz|cups?|c\.|tablespoons?|tbsps?|tbs|tbl|tb|teaspoons?|tsps?|ounces?|oz|pounds?|lbs?|grams?|g|gr|kilograms?|kgs?|kg|millilit(?:er|re)s?|ml|lit(?:er|re)s?|l|quarts?|qts?|pints?|pts?|gallons?|gal|pinch(?:es)?|dash(?:es)?|cloves?|cans?|tins?|jars?|packages?|pkgs?|packets?|sticks?|slices?|pieces?|bunch(?:es)?|sprigs?|heads?|stalks?|handfuls?|sheets?|bags?|box(?:es)?|bottles?|containers?|envelopes?|drops?|scoops?|cubes?|fillets?|strips?|knobs?|large|medium|small|heaping|level|whole|of)\b\.?\s*/i;
function ingName(t) {
  let s = parseIng(t.replace(WL, (m, b, n, h, a) => a || n)).rest.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i++) { const n = s.replace(UNIT, ''); if (n === s) break; s = n; }
  s = s.split(/,|;|\s[-–—]\s|\s+for\s+(?:the\s+)?(?:serving|garnish|topping|dusting)|\s+to\s+taste\b|\s+\bor\s+more\b|\(|\boptional\b|\bplus\s+more\b|\bdivided\b/i)[0].replace(/[*:.]+$/, '').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

// ----- times, numbers, nutrition -----
// "1h 20m", "1:20", "80", "1 hour" -> minutes.
function parseMin(s) {
  s = String(s ?? '').trim().toLowerCase(); if (!s) return null;
  let m = s.match(/^(\d+):(\d{1,2})$/); if (m) return +m[1] * 60 + +m[2];
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(+s);
  const d = s.match(/(\d+(?:\.\d+)?)\s*d/), h = s.match(/(\d+(?:\.\d+)?)\s*h/), mi = s.match(/(\d+)\s*m(?!o)/);
  if (!d && !h && !mi) return NaN;
  return Math.round((d ? +d[1] * 1440 : 0) + (h ? +h[1] * 60 : 0) + (mi ? +mi[1] : 0));
}
const fmtMin = m => (m == null ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`);
const editMin = m => (m == null ? '' : m < 60 ? String(m) : `${Math.floor(m / 60)}h${m % 60 ? ' ' + (m % 60) + 'm' : ''}`);
const numIn = s => { s = String(s ?? '').trim().replace(',', '.'); if (!s) return null; const v = /^\d+\s+\d+\/\d+$|^\d+\/\d+$/.test(s) ? qVal(s) : +s; return Number.isFinite(v) && v >= 0 ? v : NaN; };
const fmtNum = (v, dp = 1) => (Math.round(v * 10 ** dp) / 10 ** dp).toLocaleString(undefined, { maximumFractionDigits: dp });
const recipeTime = o => o.total ?? (o.prep != null || o.cook != null ? (o.prep || 0) + (o.cook || 0) : null);
const baseServ = o => o.servings || 1;
// The numbers for one recipe at `serv` servings, split into `por` portions.
function nutri(o, serv, por) {
  const n = o.nutrition || {}, f = serv / baseServ(o), out = {};
  for (const [k] of NUTS) if (n[k] != null) { const total = (n.basis === 'total' ? n[k] : n[k] * baseServ(o)) * f; out[k] = { total, portion: total / por, serving: total / serv }; }
  return out;
}
const hasNutri = o => NUTS.some(([k]) => o.nutrition?.[k] != null);
// Calories in one portion as the recipe is saved (for cards and the dashboard).
const kcalPortion = o => { if (o.nutrition?.calories == null) return null; const s = baseServ(o); return nutri(o, s, o.portions || s).calories.portion; };
const lineText = l => (l || []).map(x => (x.h != null ? '# ' + x.h : x.t)).join('\n');
// Text from the editor back into lines. "# Heading", "Heading:" on its own (short, no quantity) or "**Heading**" start a section.
function textLines(s, steps) {
  const out = [];
  for (const raw of String(s || '').split(/\r?\n/)) {
    const l = raw.trim(); if (!l) continue;
    const h = l.match(/^#{1,6}\s*(.+)$/) || l.match(/^\*\*(.+?)\*\*:?$/) || (l.length <= 60 && parseIng(l).q == null && /^[^.!?]+:$/.test(l) ? [l, l.slice(0, -1)] : null);
    if (h) { out.push({ h: h[1].trim() }); continue; }
    let t = l.replace(/^(?:[-*•▢□☐]\s*|\[ ?\]\s*)/, '');
    if (steps) t = t.replace(/^(?:\d+[.)]|step\s*\d+[:.]?)\s+/i, '');
    if (t.trim()) out.push({ t: t.trim() });
  }
  return out;
}

// ----- saving small changes (rating, portions, made it) -----
async function patchRecipe(id, change, quiet) {
  const o = recipes.get(id); if (!o) return;
  const next = { ...o, ...(typeof change === 'function' ? change(o) : change) };
  recipes.set(id, next); repaintRecipes();
  rcPending.set(id, (rcPending.get(id) || 0) + 1);
  let base = o, saved = null;
  for (let tries = 0; tries < 2 && !saved; tries++) {
    try { saved = await api.saveObject({ ...base, ...(typeof change === 'function' ? change(base) : change), type: 'recipe', base: base.mtime }); }
    catch (e) { if (e.message === 'conflict' && e.remote) { base = e.remote; continue; } if (!quiet) toast('Could not save: ' + e.message); break; }
  }
  rcPending.set(id, rcPending.get(id) - 1);
  if (!rcPending.get(id)) { if (saved) recipes.set(id, saved); else try { const r = await api.getObject(id); if (r) recipes.set(id, r); } catch {} repaintRecipes(); }
  return saved;
}
const rcSaveSoon = new Map();
function patchSoon(id, change) {
  const o = recipes.get(id); if (!o) return;
  recipes.set(id, { ...o, ...change }); repaintRecipes();
  const prev = rcSaveSoon.get(id); clearTimeout(prev?.t);
  const all = { ...(prev?.c || {}), ...change };
  rcPending.set(id, (rcPending.get(id) || 0) + (prev ? 0 : 1));
  rcSaveSoon.set(id, { c: all, t: setTimeout(() => { rcSaveSoon.delete(id); rcPending.set(id, rcPending.get(id) - 1); patchRecipe(id, all, true); }, 700) });
}
function repaintRecipes() {
  renderObjList();
  for (const Q of panes) if ((Q.active === '@recipes' || recipeId(Q.active)) && !Q.edit && !typing(Q.obj)) paintPane(Q);
}
function recipesChanged() {
  invalidate();
  for (const R of panes) { R.rich?.refreshLinks(); if (isObj(R.active) && !R.edit) paintPane(R); }
  renderSide();
}
// A name nothing else in the workspace answers to, so [[name]] opens this recipe.
function uniqueRecipeName(n, id) {
  const busy = x => (r => !!r && r !== (id && recipePath(id)))(getIdx().res(x));
  n = linkName(n) || 'Recipe';
  let name = n, i = 1;
  while (busy(name)) name = `${n} ${++i}`;
  return name;
}
const recipeByUrl = (url, notId) => { const k = linkKey(url); return [...recipes.values()].find(o => o.id !== notId && o.url && linkKey(o.url) === k) || null; };

// ----- import from a web address -----
// The page's schema.org Recipe data, read by the server. Returns the recipe fields, or throws.
async function readRecipe(url) {
  if (!api.recipeImport) throw new Error('Importing works when CortexUI runs on its server');
  return api.recipeImport(url);
}
function applyImport(d, r, force) {
  for (const k of ['url', 'site', 'author', 'description', 'yieldText', 'category', 'cuisine', 'photo']) if (r[k] && (force || !d[k])) d[k] = r[k];
  for (const k of ['servings', 'prep', 'cook', 'total']) if (r[k] != null && (force || d[k] == null || d[k] === '')) d[k] = r[k];
  if (r.ingredients?.length && (force || !d.ingredients?.length)) d.ingredients = r.ingredients;
  if (r.steps?.length && (force || !d.steps?.length)) d.steps = r.steps;
  if (r.tags?.length) d.tags = [...new Set([...(d.tags || []), ...r.tags])].slice(0, 50);
  if (r.nutrition && NUTS.some(([k]) => r.nutrition[k] != null) && (force || !hasNutri(d))) d.nutrition = r.nutrition;
}
// Paste an address: CortexUI reads the recipe, saves it and opens it.
async function importRecipe(raw, { openIt = true, input } = {}) {
  const url = webUrl((raw || '').trim());
  if (!url) return toast('That web address does not look right. It should start with https://');
  const dup = recipeByUrl(url);
  if (dup) { if (input) input.value = ''; return toast(`That recipe is already saved as ${dup.name}.`, 'Open it', () => open(recipePath(dup.id))); }
  const btn = input?.form?.querySelector('button');
  if (input) { input.disabled = true; if (btn) btn.textContent = 'Reading…'; }
  const done = () => { if (input) { input.disabled = false; if (btn) btn.textContent = 'Import'; } };
  let r;
  try { r = await readRecipe(url); } catch (e) { done(); return toast('Could not read that recipe: ' + e.message); }
  const d = { ...blankRecipe() }; applyImport(d, r, true);
  d.name = uniqueRecipeName(r.name || webLabel(url));
  let saved;
  try { saved = await api.saveObject({ ...d, type: 'recipe' }); } catch (e) { done(); return toast('Could not save: ' + e.message); }
  done(); if (input) input.value = '';
  recipes.set(saved.id, saved); recipesChanged();
  if (openIt) open(recipePath(saved.id));
  toast(r.found ? `Imported ${saved.name}: ${plural(saved.ingredients.length, 'ingredient')}, ${plural(saved.steps.filter(x => x.t).length, 'step')}.` : `Saved ${saved.name}, but the page has no recipe data CortexUI can read. Add the ingredients and steps with Edit.`, openIt ? '' : 'Open it', () => open(recipePath(saved.id)));
  return saved;
}
// From the / menu or [[ in a note: a name makes an empty recipe; a pasted address imports it.
async function quickRecipe(raw) {
  raw = raw.trim();
  if (isWebAddr(raw)) return importRecipe(raw, { openIt: false });
  let saved; try { saved = await api.saveObject({ ...blankRecipe(), type: 'recipe', name: raw }); } catch (e) { return toast(`Could not add ${raw}: ${e.message}`); }
  recipes.set(saved.id, saved); recipesChanged();
  toast(`Added ${saved.name} to Recipes.`, 'Add details', () => open(recipePath(saved.id)));
}

// ----- the Recipes page -----
// Ratings are 0 to 5 in half steps (3.5 = three and a half stars).
const fmtRate = v => String(Math.floor(v) || (v % 1 ? '' : '0')) + (v % 1 ? '½' : '');
const starRow = v => [1, 2, 3, 4, 5].map(i => `<span class="st${v >= i ? ' f' : v >= i - 0.5 ? ' h' : ''}">★</span>`).join('');
const stars = (n, cls = '') => (n ? `<span class="rcstars ${cls}" title="${fmtRate(n)} of 5">${starRow(n)}</span>` : '');
// Stars to tap: the left half of a star gives a half star. Tapping the rating it already has clears it.
const rateBtns = (v, cls) => `<span class="rate5" role="group" aria-label="Your rating" data-v="${v || 0}" title="${v ? fmtRate(v) + ' of 5. Tap the left half of a star for a half star' : 'Tap the left half of a star for a half star'}">${[1, 2, 3, 4, 5].map(n => `<button class="rcstar ${cls}${v >= n ? ' f' : v >= n - 0.5 ? ' h' : ''}" data-n="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</span>`;
const rateFrom = (e, b) => { const n = +b.dataset.n; if (!e.clientX && !e.clientY) return n; const r = b.getBoundingClientRect(); return e.clientX < r.left + r.width / 2 ? n - 0.5 : n; };
const paintRate = (g, v) => g.querySelectorAll('.rcstar').forEach(b => { const n = +b.dataset.n; b.classList.toggle('f', v >= n); b.classList.toggle('h', v < n && v >= n - 0.5); });
document.addEventListener('mousemove', e => { const b = e.target.closest?.('.rate5 .rcstar'); if (b) paintRate(b.parentNode, rateFrom(e, b)); });
document.addEventListener('mouseout', e => { const g = e.target.closest?.('.rate5'); if (g && !g.contains(e.relatedTarget)) paintRate(g, +g.dataset.v || 0); });
function recipeMeta(o) {
  const t = recipeTime(o), k = kcalPortion(o);
  return [t != null ? fmtMin(t) : '', o.servings ? plural(o.servings, 'serving') : '', k != null ? `${fmtNum(k, 0)} kcal${o.portions && o.portions !== o.servings ? ' a portion' : ''}` : ''].filter(Boolean).join(' · ');
}
function renderRecipes(Q) {
  const list = [...recipes.values()].sort((a, b) => (b.fav - a.fav) || (b.created || 0) - (a.created || 0) || cmp(a.name, b.name));
  const count = new Map(); for (const o of list) for (const t of new Set([o.category, o.cuisine, ...(o.tags || [])].filter(Boolean))) count.set(t, (count.get(t) || 0) + 1);
  const tags = [...count].filter(x => x[1] > 0).sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])).slice(0, 30).map(x => x[0]);
  Q.pcat ??= ''; if (Q.pcat && Q.pcat !== '★' && !count.has(Q.pcat)) Q.pcat = '';
  const favs = list.filter(o => o.fav).length;
  const card = o => {
    const hay = [o.name, o.description, o.category, o.cuisine, o.site, o.author, ...(o.tags || []), ...o.ingredients.map(x => x.t || x.h)].join(' ').toLowerCase();
    const t = [o.category, o.cuisine, ...(o.tags || [])].filter(Boolean); if (o.fav) t.push('★');
    const thumb = o.photo ? `<span class="rcthumb"><img src="${esc(api.fileUrl(o.photo))}" alt="" loading="lazy"></span>` : `<span class="rcthumb none"><svg><use href="#i-recipe"/></svg></span>`;
    const meta = recipeMeta(o);
    return `<button class="card rcard" data-p="${esc(recipePath(o.id))}" data-s="${esc(hay)}" data-t="${esc(t.join('\n'))}">${thumb}${o.fav ? '<span class="rcfavb" title="Favorite">★</span>' : ''}<span class="cbody"><b>${esc(o.name)}</b>${meta ? `<small>${esc(meta)}</small>` : ''}${o.rating ? stars(o.rating) : ''}${o.site || o.category ? `<small class="rcsite">${esc([o.category, o.site].filter(Boolean).join(' · '))}</small>` : ''}</span></button>`;
  };
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Recipes</h1><p class="sub">${list.length ? plural(list.length, 'recipe') : 'No recipes yet'}</p></div>`
    + (list.length ? `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" placeholder="Search recipes and ingredients" value="${esc(Q.pq)}" aria-label="Search recipes"></label>` : '')
    + `<button class="primary newrc"><svg><use href="#i-plus"/></svg>New recipe</button></div>`
    + (api.recipeImport ? `<form class="ladd rcadd" novalidate><svg><use href="#i-link"/></svg><input class="rcaddq" type="url" inputmode="url" placeholder="Paste a recipe's web address to import it" aria-label="Recipe web address to import" autocomplete="off"><button class="primary" type="submit">Import</button></form>` : '')
    + (tags.length || favs ? `<div class="catbar" role="group" aria-label="Filter recipes"><button class="catf${Q.pcat ? '' : ' on'}" data-cat="">All</button>${favs ? `<button class="catf${Q.pcat === '★' ? ' on' : ''}" data-cat="★">★ Favorites <small>${favs}</small></button>` : ''}${tags.map(t => `<button class="catf${Q.pcat === t ? ' on' : ''}" data-cat="${esc(t)}">${esc(t)} <small>${count.get(t)}</small></button>`).join('')}</div>` : '')
    + (list.length ? `<div class="cards recipes">${list.map(card).join('')}</div><p class="none nomatch" hidden>No recipe matches that.</p>`
      : `<div class="oempty"><svg class="big"><use href="#i-recipe"/></svg><p>Keep the recipes you cook. Paste a recipe's web address above and CortexUI brings in its picture, ingredients, steps and nutrition. Scale servings up or down, split the batch into portions for calories and macros, and send the ingredients to a shopping list. Mention one in any note with <code>[[its name]]</code>.</p><button class="primary newrc">Write a recipe</button></div>`);
  filterCards(Q);
}

// ----- one recipe's page -----
function rcState(Q, o) {
  if (!Q.rc || Q.rc.id !== o.id) Q.rc = { id: o.id, serv: baseServ(o), base: baseServ(o), got: new Set(), did: new Set(), cook: false };
  // The recipe's own servings changed (edited, or in another window): start again from them.
  if (Q.rc.base !== baseServ(o)) { Q.rc.serv = baseServ(o); Q.rc.base = baseServ(o); }
  return Q.rc;
}
function renderRecipe(Q) {
  const o = recipes.get(recipeId(Q.active));
  if (!o && Q.active !== '@recipe/new') { Q.obj.innerHTML = '<div class="oempty"><p>This recipe is not here any more. It may have been deleted in another window.</p><button class="primary" data-p="@recipes">Back to Recipes</button></div>'; return; }
  if (Q.edit || !o) return renderRecipeForm(Q, o);
  const S = rcState(Q, o), me = recipePath(o.id), f = S.serv / baseServ(o), scaled = Math.abs(f - 1) > 1e-9;
  const por = o.portions || S.serv, ownPor = !!o.portions;
  const go = o.url ? ` href="${esc(o.url)}" target="_blank" rel="noopener noreferrer"` : '';
  const times = [['Prep', o.prep], ['Cook', o.cook], ['Total', recipeTime(o)]].filter(x => x[1] != null);
  const facts = [...times.map(([k, v]) => `<div><small>${k}</small><b>${esc(fmtMin(v))}</b></div>`),
    o.servings ? `<div><small>Makes</small><b>${esc(plural(o.servings, 'serving'))}</b>${o.yieldText ? `<small>${esc(o.yieldText)}</small>` : ''}</div>` : o.yieldText ? `<div><small>Makes</small><b>${esc(o.yieldText)}</b></div>` : '',
    o.category ? `<div><small>Course</small><b>${esc(o.category)}</b></div>` : '', o.cuisine ? `<div><small>Cuisine</small><b>${esc(o.cuisine)}</b></div>` : ''].filter(Boolean).join('');
  // Ingredients: servings box on top; sections as small headings; tap a line to tick it off while cooking.
  let ii = 0;
  const ingRows = o.ingredients.map(x => (x.h != null ? `<h4 class="rcsec">${esc(x.h)}</h4>` : (i => `<li class="rcing${S.got.has(i) ? ' got' : ''}" data-i="${i}"><span class="rcbox" aria-hidden="true"></span><span>${ingHtml(x.t, f)}</span></li>`)(ii++))).join('');
  const stepper = (cls, v, label, min = 1) => `<span class="rcstep ${cls}" role="group" aria-label="${label}"><button class="rcminus" aria-label="Fewer"${v <= min ? ' disabled' : ''}>−</button><input class="rcnum" inputmode="decimal" value="${esc(fmtNum(v, 2))}" aria-label="${label}"><button class="rcplus" aria-label="More">+</button></span>`;
  const servBox = `<div class="rcserv"><label>Servings</label>${stepper('serv', S.serv, 'Servings')}<span class="rcx">${[0.5, 1, 2, 3].map(k => `<button class="rcmul${Math.abs(f - k) < 1e-9 ? ' on' : ''}" data-k="${k}">${k === 0.5 ? '½' : k}×</button>`).join('')}</span></div>`
    + (scaled ? `<p class="rcscaled">Scaled from ${esc(plural(baseServ(o), 'serving'))}. <button class="rcreset">Back to ${esc(fmtNum(baseServ(o), 2))}</button></p>` : '');
  const ingS = `<section class="rcpanel rcings"><div class="rchead"><h2>Ingredients</h2>${o.ingredients.some(x => x.t) && lists && api.listOp ? `<button class="rctolist" title="Put these ingredients on a shopping list"><svg><use href="#i-list"/></svg>Add to list</button>` : ''}</div>${servBox}`
    + (o.ingredients.length ? `<ul class="rclines">${ingRows}</ul>` : '<p class="none">No ingredients yet. Add them with Edit, one per line.</p>') + '</section>';
  let si = 0;
  const stepRows = o.steps.map(x => (x.h != null ? `<h4 class="rcsec">${esc(x.h)}</h4>` : (i => `<li class="rcstepl${S.did.has(i) ? ' did' : ''}" data-i="${i}"><span class="rcn">${i + 1}</span><div>${inlineMd(x.t)}</div></li>`)(si++))).join('');
  const stepS = `<section class="rcpanel rcsteps"><div class="rchead"><h2>Steps</h2>${o.steps.length ? `<button class="rccook${S.cook ? ' on' : ''}" aria-pressed="${S.cook}" title="Bigger text, and the screen stays on while you cook">${S.cook ? 'Cooking' : 'Cook mode'}</button>` : ''}</div>`
    + (o.steps.length ? `<ol class="rclines">${stepRows}</ol><p class="rchint">Tap a step to mark it done.</p>` : '<p class="none">No steps yet. Add them with Edit.</p>') + '</section>';
  // Calories and macros for one portion; the batch can be split into any number of portions.
  const N = nutri(o, S.serv, por), kc = N.calories?.portion;
  const mac = [['protein', 4, 'Protein'], ['carbs', 4, 'Carbs'], ['fat', 9, 'Fat']].filter(([k]) => N[k]);
  const macK = mac.reduce((s, [k, m]) => s + N[k].portion * m, 0);
  const bar = macK > 0 ? `<div class="rcbar" role="img" aria-label="${mac.map(([k, m, l]) => `${l} ${Math.round(N[k].portion * m / macK * 100)}%`).join(', ')}">${mac.map(([k, m]) => `<span class="m-${k}" style="flex:${N[k].portion * m}"></span>`).join('')}</div>` : '';
  const big = mac.map(([k, m, l]) => `<div class="rcmac m-${k}"><b>${fmtNum(N[k].portion)} g</b><small>${l}</small>${macK > 0 ? `<small>${Math.round(N[k].portion * m / macK * 100)}% of kcal</small>` : ''}</div>`).join('');
  const rest = NUTS.slice(4).filter(([k]) => N[k]).map(([k, l, u]) => `<tr><td>${l}</td><td>${fmtNum(N[k].portion, u === 'mg' ? 0 : 1)} ${u}</td></tr>`).join('');
  const porBox = `<div class="rcserv rcpor"><label title="How many portions you split the whole batch into. Changes calories and macros, not the ingredients.">Portions</label>${stepper('por', por, 'Portions')}${ownPor ? `<button class="rcporreset" title="Make portions follow servings again">Same as servings</button>` : `<small class="rcmuted">same as servings</small>`}</div>`;
  const nutS = `<section class="rcpanel rcnut"><div class="rchead"><h2>Calories and macros</h2><small class="rcmuted">per portion</small></div>${porBox}`
    + (hasNutri(o) ? `${kc != null ? `<div class="rckcal"><b>${fmtNum(kc, 0)}</b><span>kcal a portion</span></div>` : ''}${bar}${big ? `<div class="rcmacs">${big}</div>` : ''}${rest ? `<table class="rcmore">${rest}</table>` : ''}`
      + `<p class="rcmuted rctot">${N.calories ? `Whole batch ${fmtNum(N.calories.total, 0)} kcal · ` : ''}1 of ${esc(fmtNum(por, 2))} portion${por === 1 ? '' : 's'}${por !== S.serv && N.calories ? ` · a serving (1 of ${esc(fmtNum(S.serv, 2))}) is ${fmtNum(N.calories.serving, 0)} kcal` : ''}</p>`
      : `<p class="none">No calories or macros yet. Add them with Edit, per serving or for the whole recipe, and CortexUI works them out per portion.</p>`) + '</section>';
  const made = o.made || [], todayS = localDate(), madeToday = made.includes(todayS);
  const madeTxt = made.length ? `Made ${made.length === 1 ? 'once' : made.length === 2 ? 'twice' : made.length + ' times'}, last ${esc(made.at(-1) === todayS ? 'today' : new Date(made.at(-1) + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: made.at(-1).slice(0, 4) === todayS.slice(0, 4) ? undefined : 'numeric' }))}` : '';
  Q.obj.innerHTML = `<article class="pview recipe${S.cook ? ' cooking' : ''}">
    ${o.photo ? `<div class="rchero"><img src="${esc(api.fileUrl(o.photo))}" alt=""></div>` : ''}
    <div class="phead"><div class="pname"><h1>${esc(o.name)}</h1><p class="sub">${o.url ? `<a${go}>${esc(o.site || webLabel(o.url))}</a>` : ''}${o.author ? `${o.url ? ' · ' : ''}by ${esc(o.author)}` : ''}${!o.url && !o.author ? 'Recipe' : ''}</p>
      <div class="rcrate">${rateBtns(o.rating, 'rcrstar')}${madeTxt ? `<small class="rcmuted">${madeTxt}</small>` : ''}</div></div>
      <button class="rcfav${o.fav ? ' on' : ''}" aria-pressed="${o.fav}" title="${o.fav ? 'Remove from favorites' : 'Add to favorites'}">${o.fav ? '★' : '☆'}</button>
      <button class="rcmade${madeToday ? ' on' : ''}" title="${madeToday ? 'Take back today' : 'Log that you made this today'}">${madeToday ? 'Made today ✓' : 'I made this'}</button>
      ${o.url ? `<a class="lopen rcsrc"${go}>Source</a>` : ''}<button class="pedit">Edit</button></div>
    ${o.description ? `<p class="rcdesc">${esc(o.description)}</p>` : ''}
    ${facts ? `<div class="rcfacts">${facts}</div>` : ''}
    <div class="rcbody">${ingS}${stepS}${nutS}</div>
    ${o.tags?.length ? `<div class="pchips rctags">${o.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
    ${o.notes?.trim() ? `<section class="psec wide rcnotes"><h3>Notes</h3><div class="md">${renderMd(o.notes)}</div></section>` : ''}
    ${placeTasks(o, me)}
    ${objFiles(o)}
    ${linkMentions(o, me)}</article>`;
  Q.obj.querySelectorAll('.md').forEach(decorate);
}

// ----- the recipe form -----
function renderRecipeForm(Q, o) {
  const d = (Q.draft ??= (x => ({ ...x, ingText: lineText(x.ingredients), stepText: lineText(x.steps), servings: x.servings ?? '', portions: x.portions ?? '', prep: editMin(x.prep), cook: editMin(x.cook), total: editMin(x.total), basis: x.nutrition?.basis || 'serving', ...Object.fromEntries(NUTS.map(([k]) => ['n_' + k, x.nutrition?.[k] ?? ''])) }))({ ...blankRecipe(), ...structuredClone(o || {}) }));
  const v = k => esc(d[k] ?? '');
  Q.formBusy = true; setTimeout(() => { Q.formBusy = false; });
  const nut = NUTS.map(([k, l, u]) => `<label>${l} <small>${u}</small><input data-k="n_${k}" inputmode="decimal" value="${v('n_' + k)}" autocomplete="off"></label>`).join('');
  Q.obj.innerHTML = `<form class="pform rcform" novalidate>
    <div class="ohead"><div class="otitle"><h1>${o ? 'Edit ' + esc(o.name) : 'New recipe'}</h1></div><button type="button" class="pcancel">Cancel</button><button type="submit" class="primary">Save</button></div>
    <label class="full">Web address <small>where the recipe is from (optional)</small><span class="lurl"><input data-k="url" type="url" inputmode="url" value="${v('url')}" autocomplete="off" placeholder="https://…">${api.recipeImport ? `<button type="button" class="rcimp"${Q.rcbusy ? ' disabled' : ''}>${Q.rcbusy ? 'Reading the page…' : 'Import from this page'}</button>` : ''}</span></label>
    <div class="frow rcpic">${d.photo ? `<img src="${esc(api.fileUrl(d.photo))}" alt="">` : '<span class="rcthumb none"><svg><use href="#i-recipe"/></svg></span>'}<div class="pbtns"><button type="button" class="rcphoto">${d.photo ? 'Change picture' : 'Add a picture'}</button>${d.photo ? '<button type="button" class="rcnophoto pnophoto">Remove picture</button>' : ''}</div><input type="file" class="rcfile" accept="image/*" hidden></div>
    <div class="fgrid">
      <label>Name<input data-k="name" value="${v('name')}" autocomplete="off" required placeholder="Lemon pasta"></label>
      <label>Servings <small>as written</small><input data-k="servings" inputmode="decimal" value="${v('servings')}" placeholder="4" autocomplete="off"></label>
      <label>Makes <small>optional, like “1 loaf”</small><input data-k="yieldText" value="${v('yieldText')}" autocomplete="off"></label>
      <label>Prep time<input data-k="prep" value="${v('prep')}" placeholder="15 or 1h 20m" autocomplete="off"></label>
      <label>Cook time<input data-k="cook" value="${v('cook')}" placeholder="30" autocomplete="off"></label>
      <label>Total time <small>if not prep + cook</small><input data-k="total" value="${v('total')}" autocomplete="off"></label>
      <label>Course<input data-k="category" value="${v('category')}" placeholder="Dinner, Dessert…" autocomplete="off" list="rcCats"></label>
      <label>Cuisine<input data-k="cuisine" value="${v('cuisine')}" placeholder="Italian…" autocomplete="off" list="rcCuis"></label>
      <label>Source name<input data-k="site" value="${v('site')}" autocomplete="off"></label>
      <label>Author<input data-k="author" value="${v('author')}" autocomplete="off"></label>
    </div>
    <datalist id="rcCats">${[...new Set([...recipes.values()].map(x => x.category).filter(Boolean))].map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="rcCuis">${[...new Set([...recipes.values()].map(x => x.cuisine).filter(Boolean))].map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <label class="full">Description<textarea data-k="description" rows="2">${v('description')}</textarea></label>
    <div class="rctwo">
      <label class="full">Ingredients <small>one per line. A line like <code># For the sauce</code> starts a section.</small><textarea data-k="ingText" class="rcta" rows="12" placeholder="# For the dough\n2 cups flour\n1 tsp salt\n\n# For the filling\n…">${v('ingText')}</textarea></label>
      <label class="full">Steps <small>one per line, or paste them. <code># Heading</code> starts a section.</small><textarea data-k="stepText" class="rcta" rows="12" placeholder="Heat the oven to 200°C.\nMix the flour and salt.">${v('stepText')}</textarea></label>
    </div>
    <fieldset><legend>Calories and macros</legend>
      <div class="rcbasis"><label class="rcradio"><input type="radio" name="rcbasis" value="serving"${d.basis !== 'total' ? ' checked' : ''}> Per serving</label><label class="rcradio"><input type="radio" name="rcbasis" value="total"${d.basis === 'total' ? ' checked' : ''}> For the whole recipe</label>
      <label class="rcporin">Portions <small>split the batch into (empty: same as servings)</small><input data-k="portions" inputmode="decimal" value="${v('portions')}" autocomplete="off"></label></div>
      <div class="fgrid rcnutf">${nut}</div>
    </fieldset>
    <fieldset><legend>Tags</legend><div class="chips" data-chips="tags">${d.tags.map((x, i) => `<span class="chip">${esc(x)}<button type="button" class="delchip" data-i="${i}" aria-label="Remove">×</button></span>`).join('')}<input class="chipin" placeholder="Type a tag and press Enter" aria-label="Add a tag"></div></fieldset>
    <label class="full">Notes<textarea data-k="notes" rows="4" placeholder="Swaps, what worked, what to try next… Markdown and [[links]] work here">${v('notes')}</textarea></label>
    ${o ? '<div class="dzone"><button type="button" class="pdelete">Delete this recipe</button></div>' : ''}
  </form>`;
  if (!o && !d.name) setTimeout(() => Q.obj.querySelector(api.recipeImport ? '[data-k=url]' : '[data-k=name]')?.focus());
}
// Reads the web address in the form and fills in what is empty (or, after asking, replaces what is there).
async function importIntoForm(Q) {
  const d = Q.draft, url = webUrl((d?.url || '').trim());
  if (!d || Q.rcbusy) return;
  if (!url) { toast('Paste the recipe’s web address first.'); return Q.obj.querySelector('[data-k=url]')?.focus(); }
  syncDraft(d);
  const force = (d.ingredients.length || d.steps.length) ? confirm('Replace the ingredients, steps and details already here with the ones from that page?') : true;
  d.url = url; Q.rcbusy = true; reform(Q);
  let r; try { r = await readRecipe(url); } catch (e) { toast('Could not read that recipe: ' + e.message); }
  Q.rcbusy = false;
  if (Q.draft !== d) return;
  if (r) {
    applyImport(d, r, force);
    if (!d.name.trim() || force) d.name = uniqueRecipeName(r.name || webLabel(url), recipeId(Q.active));
    Object.assign(d, { ingText: lineText(d.ingredients), stepText: lineText(d.steps), servings: d.servings ?? '', prep: editMin(d.prep), cook: editMin(d.cook), total: editMin(d.total), basis: d.nutrition?.basis || 'serving', ...Object.fromEntries(NUTS.map(([k]) => ['n_' + k, d.nutrition?.[k] ?? ''])) });
    if (!r.found) toast('That page has no recipe data CortexUI can read. The name and picture are filled in; add the rest by hand.');
  }
  reform(Q);
}
// The form's text boxes back into the recipe's own fields. Returns an error message, or ''.
function syncDraft(d) {
  d.ingredients = textLines(d.ingText, false); d.steps = textLines(d.stepText, true);
  const bad = [];
  const n = k => { const x = numIn(d[k]); if (Number.isNaN(x)) bad.push(k); return Number.isNaN(x) ? null : x; };
  const m = k => { if (typeof d[k] === 'number') return d[k]; const x = parseMin(d[k]); if (Number.isNaN(x)) bad.push(k); return Number.isNaN(x) ? null : x; };
  const out = { servings: n('servings'), portions: n('portions'), prep: m('prep'), cook: m('cook'), total: m('total'), nutrition: { basis: d.basis === 'total' ? 'total' : 'serving' } };
  for (const [k] of NUTS) { const x = n('n_' + k); if (x != null) out.nutrition[k] = x; }
  if (out.servings === 0) out.servings = null;
  if (out.portions === 0) out.portions = null;
  Object.assign(d, out);
  // Times go back to how they were typed, so the form shows them the same way after a re-render.
  for (const k of ['servings', 'portions']) if (d[k] == null) d[k] = '';
  return bad;
}
async function saveRecipe(Q) {
  const d = Q.draft, old = recipes.get(recipeId(Q.active));
  const focus = k => Q.obj.querySelector(`[data-k=${k}]`)?.focus();
  const raw = (d.url || '').trim(), url = raw ? webUrl(raw) : '';
  if (raw && !url) { toast('That web address does not look right. It should start with https://'); return focus('url'); }
  d.url = url;
  const text = { ingText: d.ingText, stepText: d.stepText, prep: d.prep, cook: d.cook, total: d.total };
  const bad = syncDraft(d);
  const restore = () => Object.assign(d, text);
  if (bad.length) { restore(); toast(bad[0].startsWith('n_') || bad[0] === 'servings' || bad[0] === 'portions' ? 'That should be a number.' : 'Write times like 20, 1h 20m or 1:20.'); return focus(bad[0]); }
  if (!(d.name || '').trim() && url) d.name = uniqueRecipeName(webLabel(url), old?.id);
  const name = (d.name || '').trim();
  if (!name) { restore(); toast('Give the recipe a name.'); return focus('name'); }
  if (/[\[\]|#^]/.test(name)) { restore(); toast('A name cannot contain [ ] | # or ^.'); return focus('name'); }
  if ([...recipes.values()].some(x => x.id !== old?.id && x.name.toLowerCase() === name.toLowerCase())) { restore(); toast(`There is already a recipe called ${name}.`); return focus('name'); }
  const dup = url && recipeByUrl(url, old?.id);
  if (dup) { restore(); toast(`That address is already saved as ${dup.name}.`, 'Open it', () => open(recipePath(dup.id))); return focus('url'); }
  const r = getIdx().res(name);
  if (r && r !== (old && recipePath(old.id)) && !recipeId(r)) toast(`Note: ${labelOf(r)} is also called ${name}, so [[${name}]] opens that. Rename one to link both.`);
  const I = getIdx();
  const { ingText, stepText, basis, ...rest } = d;
  for (const [k] of NUTS) delete rest['n_' + k];
  let saved;
  try { saved = await api.saveObject({ ...rest, type: 'recipe', id: old?.id, base: old?.mtime, name }); }
  catch (e) {
    restore();
    if (e.message === 'conflict' && e.remote) { recipes.set(e.remote.id, e.remote); Q.edit = false; Q.draft = null; paintPane(Q); return toast(`${name} was changed somewhere else, so that version is shown. Make your change again.`); }
    return toast('Could not save: ' + e.message);
  }
  recipes.set(saved.id, saved);
  const np = recipePath(saved.id);
  const count = old && old.name !== saved.name ? rewriteLinksTo(I, np, saved.name) : 0;
  if (Q.active === '@recipe/new') { Q.tabs = Q.tabs.map(x => (x === '@recipe/new' ? np : x)); Q.active = np; }
  Q.edit = false; Q.draft = null;
  invalidate();
  for (const R of panes) { renderTabs(R); R.rich?.refreshLinks(); if (R === Q || !R.edit) paintPane(R); }
  focusPane(Q, true); renderSide();
  toast(old ? (count ? `Saved, and updated links in ${plural(count, 'note')}.` : 'Saved.') : `Added ${saved.name}.`);
}
async function deleteRecipe(Q) {
  const o = recipes.get(recipeId(Q.active)); if (!o) return;
  if (!confirm(`Delete ${o.name}? Notes that mention it keep the text, but the link will point nowhere.`)) return;
  try { await api.removeObject(o.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  recipes.delete(o.id); invalidate();
  Q.edit = false; Q.draft = null;
  for (const R of [...panes]) closeTab(R, recipePath(o.id));
  if (!P.active) open('@recipes');
  for (const R of panes) if (isObj(R.active) && !R.edit) paintPane(R);
  renderSide(); toast(`Deleted ${o.name}.`);
}
// A recipe picture: any shape, made smaller if it is huge, saved as a file of the recipe.
async function recipePhoto(Q, file) {
  if (!api.upload) return toast('Pictures can be added when CortexUI runs on its server.');
  let blob = file, ext = (file.name.match(/\.[a-z0-9]+$/i) || ['.jpg'])[0].toLowerCase();
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    if (k < 1 || file.size > 1.5 * 1048576) {
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86)); ext = '.jpg';
    }
  } catch {}
  const stem = (Q.draft?.name || 'recipe').trim().replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/\s+/g, '-') || 'recipe';
  try { const p = await api.upload(blob, stem + ext); if (!files.includes(p)) files.push(p); if (Q.draft) { Q.draft.photo = p; reform(Q); } }
  catch (e) { toast('Could not add the picture: ' + e.message); }
}

// ----- ingredients to a shopping list -----
let rcLast = LS.get('cortexui.rclist', null); // { list: id, sec: id } chosen last time
function shopDialog(o, f) {
  const box = document.createElement('div'); box.className = 'modal'; box.id = 'rcshop';
  const all = [...lists.values()].sort((a, b) => cmp(a.name, b.name));
  const guess = (rcLast && lists.get(rcLast.list)) || all.find(l => /grocer|shopping/i.test(l.name)) || all[0] || null;
  const st = { list: guess ? guess.id : '+', sec: guess && rcLast?.list === guess.id ? rcLast.sec : '', newList: guess ? '' : 'Groceries' };
  let n = 0;
  const rows = o.ingredients.map(x => (x.h != null ? `<p class="rcshh">${esc(x.h)}</p>` : (() => { const name = ingName(x.t), i = n++; return `<label class="rcshr"><input type="checkbox" data-i="${i}"${name ? ' checked' : ''}><span><input class="rcshn" data-i="${i}" value="${esc(name)}" aria-label="Item name"><small>${esc(ingText(x.t, f))}</small></span></label>`; })())).join('');
  const lines = o.ingredients.filter(x => x.t);
  const secOpts = () => { const l = lists.get(st.list); return `<option value="">No heading</option>${(l?.sections || []).map(s => `<option value="${esc(s.id)}"${s.id === st.sec ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="+">New heading…</option>`; };
  box.innerHTML = `<div class="box rcshbox" role="dialog" aria-label="Add ingredients to a list"><h2>Add to a list</h2>
    <p class="hint">From ${esc(o.name)}${Math.abs(f - 1) > 1e-9 ? `, scaled to ${esc(fmtNum(f * baseServ(o), 2))} servings` : ''}. Items already on the list come back instead of being added twice.</p>
    <div class="rcshpick"><label>List<select class="rcshl">${all.map(l => `<option value="${esc(l.id)}"${l.id === st.list ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}<option value="+"${st.list === '+' ? ' selected' : ''}>New list…</option></select></label>
    <label class="rcshnl"${st.list === '+' ? '' : ' hidden'}>Name of the new list<input class="rcshnli" value="${esc(st.newList)}" maxlength="120"></label>
    <label class="rcshsl"${st.list === '+' ? ' hidden' : ''}>Under heading<select class="rcshs">${secOpts()}</select></label></div>
    <div class="rcshbar"><button type="button" class="rcshall">Tick all</button><button type="button" class="rcshnone">Untick all</button></div>
    <div class="rcshlist">${rows}</div>
    <div class="row"><button type="button" class="rcshx">Cancel</button><button type="button" class="primary rcshgo">Add</button></div></div>`;
  document.body.append(box);
  const count = () => { const k = box.querySelectorAll('.rcshr input[type=checkbox]:checked').length; box.querySelector('.rcshgo').textContent = k ? `Add ${plural(k, 'item')}` : 'Add'; box.querySelector('.rcshgo').disabled = !k; };
  count();
  const close = () => { box.remove(); document.removeEventListener('keydown', key, true); };
  const guard = guardModal(box, close);
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); guard.esc(e); } };
  document.addEventListener('keydown', key, true);
  box.addEventListener('change', e => {
    const t = e.target;
    if (t.classList.contains('rcshl')) { st.list = t.value; st.sec = ''; box.querySelector('.rcshnl').hidden = st.list !== '+'; box.querySelector('.rcshsl').hidden = st.list === '+'; box.querySelector('.rcshs').innerHTML = secOpts(); }
    if (t.classList.contains('rcshs')) {
      if (t.value === '+') { const nm = prompt('Name of the new heading (a store, say)')?.trim(); if (nm) st.sec = '+' + nm.slice(0, 100); else st.sec = ''; t.innerHTML = secOpts() + (st.sec.startsWith('+') ? `<option value="${esc(st.sec)}" selected>${esc(st.sec.slice(1))}</option>` : ''); if (!st.sec) t.value = ''; }
      else st.sec = t.value;
    }
    count();
  });
  box.addEventListener('input', e => { if (e.target.classList.contains('rcshn')) { const c = box.querySelector(`.rcshr input[type=checkbox][data-i="${e.target.dataset.i}"]`); if (c) c.checked = !!e.target.value.trim(); count(); } });
  box.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('rcshx')) return close();
    if (b.classList.contains('rcshall') || b.classList.contains('rcshnone')) { box.querySelectorAll('.rcshr input[type=checkbox]').forEach(c => { c.checked = b.classList.contains('rcshall'); }); return count(); }
    if (!b.classList.contains('rcshgo')) return;
    const picks = [...box.querySelectorAll('.rcshr input[type=checkbox]:checked')].map(c => ({ name: box.querySelector(`.rcshn[data-i="${c.dataset.i}"]`).value.trim(), line: lines[+c.dataset.i] })).filter(x => x.name && x.line);
    if (!picks.length) return;
    b.disabled = true;
    let l = lists.get(st.list);
    if (st.list === '+') {
      const nm = box.querySelector('.rcshnli').value.trim();
      if (!okName(nm)) { b.disabled = false; return toast('Give the new list a name without [ ] | # or ^.'); }
      l = [...lists.values()].find(x => x.name.toLowerCase() === nm.toLowerCase());
      if (!l) { try { l = await api.saveObject({ ...blankList(), type: 'list', name: nm }); lists.set(l.id, l); invalidate(); } catch (err) { b.disabled = false; return toast('Could not add the list: ' + err.message); } }
    }
    const ops = []; let sec = st.sec;
    if (sec.startsWith('+')) { const nm = sec.slice(1), have = l.sections.find(s => lkey(s.name) === lkey(nm)); if (have) sec = have.id; else { sec = lrid(); ops.push({ op: 'addSec', sid: sec, name: nm }); } }
    let back = 0;
    for (const p of picks) {
      const same = l.items.find(x => lkey(x.text) === lkey(p.name)), iid = same ? same.id : lrid();
      if (same) back++;
      ops.push({ op: 'add', iid, text: p.name, sec }, { op: 'edit', iid, note: `${ingText(p.line.t, f)} · ${o.name}`.slice(0, 300) });
    }
    rcLast = { list: l.id, sec: sec || '' }; LS.set('cortexui.rclist', rcLast);
    close();
    await listOp(l.id, ops);
    renderSide();
    toast(`Added ${plural(picks.length - back, 'item')} to ${l.name}${back ? `, put back ${back} already there` : ''}.`, 'Open the list', () => open(listPath(l.id)));
  });
}

// ----- wiring -----
let wakeLock = null;
async function setCook(Q, on) {
  Q.rc.cook = on;
  try { if (on && navigator.wakeLock && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; } } catch {}
  paintPane(Q);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !wakeLock && panes.some(Q => Q.rc?.cook && recipeId(Q.active))) navigator.wakeLock?.request('screen').then(w => { wakeLock = w; w.addEventListener('release', () => { wakeLock = null; }); }).catch(() => {}); });
function wireRecipes(Q) {
  const box = Q.obj, on = () => isRecipeQ(Q);
  const setServ = (o, v) => { if (!(v > 0)) return; Q.rc.serv = Math.min(10000, Math.round(v * 100) / 100); paintPane(Q); };
  const setPor = (o, v) => { if (!(v > 0)) return; v = Math.min(10000, Math.round(v * 100) / 100); patchSoon(o.id, { portions: Math.abs(v - Q.rc.serv) < 1e-9 && !o.portions ? null : v }); };
  box.addEventListener('click', e => {
    if (!on()) return;
    const b = e.target.closest('button'), o = recipes.get(recipeId(Q.active));
    if (b?.classList.contains('newrc')) return open('@recipe/new');
    if (Q.edit && Q.draft) {
      if (b?.classList.contains('rcimp')) return importIntoForm(Q);
      if (b?.classList.contains('rcphoto')) return box.querySelector('.rcfile').click();
      if (b?.classList.contains('rcnophoto')) { Q.draft.photo = ''; return reform(Q); }
      return;
    }
    if (!o) return;
    const li = !b && !e.target.closest('a') && e.target.closest('.rcing, .rcstepl');
    if (li) { const set = li.classList.contains('rcing') ? Q.rc.got : Q.rc.did, i = +li.dataset.i; set.has(i) ? set.delete(i) : set.add(i); li.classList.toggle(li.classList.contains('rcing') ? 'got' : 'did', set.has(i)); return; }
    if (!b) return;
    const step = b.closest('.rcstep');
    if (step && (b.classList.contains('rcminus') || b.classList.contains('rcplus'))) {
      const d = b.classList.contains('rcplus') ? 1 : -1;
      const cur = step.classList.contains('serv') ? Q.rc.serv : o.portions || Q.rc.serv;
      const next = d > 0 ? Math.floor(cur + 1e-9) + 1 : Math.ceil(cur - 1e-9) - 1;
      if (next < 1) return;
      return step.classList.contains('serv') ? setServ(o, next) : setPor(o, next);
    }
    if (b.classList.contains('rcmul')) return setServ(o, baseServ(o) * +b.dataset.k);
    if (b.classList.contains('rcreset')) return setServ(o, baseServ(o));
    if (b.classList.contains('rcporreset')) return patchSoon(o.id, { portions: null });
    if (b.classList.contains('rcstar')) { const n = rateFrom(e, b); return patchRecipe(o.id, { rating: o.rating === n ? 0 : n }); }
    if (b.classList.contains('rcfav')) return patchRecipe(o.id, { fav: !o.fav });
    if (b.classList.contains('rcmade')) { const t = localDate(); return patchRecipe(o.id, x => ({ made: (x.made || []).includes(t) ? x.made.filter(d => d !== t) : [...(x.made || []), t] })).then(s => s && s.made.includes(t) && toast(`Logged ${s.name} for today.`)); }
    if (b.classList.contains('rccook')) return setCook(Q, !Q.rc.cook);
    if (b.classList.contains('rctolist')) return shopDialog(o, Q.rc.serv / baseServ(o));
  });
  box.addEventListener('change', e => {
    if (!on()) return;
    const t = e.target, o = recipes.get(recipeId(Q.active));
    if (t.classList.contains('rcfile') && t.files?.[0]) { const f = t.files[0]; t.value = ''; return recipePhoto(Q, f); }
    if (t.name === 'rcbasis' && Q.draft) { Q.draft.basis = t.value; return; }
    if (t.dataset.k === 'url' && Q.draft && !Q.draft.ingText?.trim() && !Q.draft.stepText?.trim() && webUrl(t.value.trim()) && api.recipeImport) return importIntoForm(Q);
    if (t.classList.contains('rcnum') && o) { const v = numIn(t.value); if (!(v > 0)) return paintPane(Q); return t.closest('.rcstep').classList.contains('serv') ? setServ(o, v) : setPor(o, v); }
  });
  box.addEventListener('keydown', e => {
    if (!on()) return;
    const t = e.target;
    if (e.key === 'Enter' && t.classList.contains('rcnum')) { e.preventDefault(); t.blur(); }
    if (e.key === 'Enter' && t.classList.contains('rcaddq')) { e.preventDefault(); e.stopPropagation(); importRecipe(t.value, { input: t }); }
  }, true);
  box.addEventListener('submit', e => { if (on() && e.target.classList.contains('rcadd')) { e.preventDefault(); e.stopImmediatePropagation(); importRecipe(e.target.querySelector('.rcaddq').value, { input: e.target.querySelector('.rcaddq') }); } }, true);
  box.addEventListener('paste', e => { const t = e.target; if (on() && t.classList?.contains('rcaddq')) setTimeout(() => { if (webUrl(t.value.trim())) importRecipe(t.value, { input: t }); }, 0); });
}

// ---------- Movies ----------
// A movie is made from its name: the server looks it up (TMDB with a key, else Wikipedia and Wikidata; see movies.js)
// and brings in the year, poster, genres, director, cast, runtime and a summary. A pasted address (IMDb, TMDB,
// Wikipedia, Letterboxd…) works too. What is yours: status (watchlist or watched), the days you watched it,
// your stars, tags and notes.
const blankMovie = () => ({ name: '', poster: '', backdrop: '', url: '', site: '', originalTitle: '', year: null, released: '', runtime: null, genres: [], directors: [], writers: [], cast: [], countries: [], language: '', rated: '', tagline: '', description: '', score: null, scoreOf: '', imdb: '', tmdb: '', wikidata: '', wiki: '', trailer: '', status: '', own: '', formats: [], rating: 0, fav: false, watched: [], tags: [], notes: '' });
const MV_STATUS = { want: 'Want to watch', watched: 'Watched' };
// Your copy of it, apart from watching: on your wish list, or in your collection (and in which formats).
const MV_OWN = { want: 'Want it', own: 'Own it' };
const MV_FORMATS = ['4K', 'Blu-ray', 'DVD', 'Digital'];
// The fields a lookup fills in. The rest (status, watched, stars, tags, notes, files) are yours and never replaced.
const MV_LOOKED = ['poster', 'backdrop', 'url', 'site', 'originalTitle', 'year', 'released', 'runtime', 'genres', 'directors', 'writers', 'cast', 'countries', 'language', 'rated', 'tagline', 'description', 'score', 'scoreOf', 'imdb', 'tmdb', 'wikidata', 'wiki', 'trailer'];
let mvFind = null; // the open movie finder
let mvSrc = null;  // where details come from: { source, tmdb: { set, fromEnv } }
const mvPending = new Map(); // movie id -> saves on their way, so server echoes don't undo quick taps
const isMovieQ = Q => Q.active === '@movies' || Q.active === '@movie/new' || !!movieId(Q.active);
const mvTitle = o => o.name + (o.year && !String(o.name).includes(`(${o.year})`) ? ` (${o.year})` : '');
const mvLooked = o => !!(o.year || o.description || o.poster || o.directors?.length);
const mvCanLook = () => !!api.movieSearch;
// The same film already saved: matched by its TMDB, IMDb or Wikidata id, or its web address.
function movieSame(r, notId) {
  const k = r.url ? linkKey(r.url) : '';
  return [...movies.values()].find(o => o.id !== notId && ((r.tmdb && o.tmdb === r.tmdb) || (r.imdb && o.imdb === r.imdb) || (r.wikidata && o.wikidata === r.wikidata) || (k && o.url && linkKey(o.url) === k))) || null;
}
// A name nothing else in the workspace answers to, so [[name]] opens this movie. Remakes get their year: "Dune (2021)".
function uniqueMovieName(n, year, id) {
  const busy = x => (r => !!r && r !== (id && moviePath(id)))(getIdx().res(x));
  n = linkName(n) || 'Movie';
  if (!busy(n)) return n;
  if (year && !busy(`${n} (${year})`)) return `${n} (${year})`;
  let i = 1; while (busy(`${n} ${++i}`));
  return `${n} ${i}`;
}

// ----- saving small changes (status, stars, watched) -----
async function patchMovie(id, change) {
  const o = movies.get(id); if (!o) return;
  const next = { ...o, ...(typeof change === 'function' ? change(o) : change) };
  movies.set(id, next); repaintMovies();
  mvPending.set(id, (mvPending.get(id) || 0) + 1);
  let base = o, saved = null;
  for (let tries = 0; tries < 2 && !saved; tries++) {
    try { saved = await api.saveObject({ ...base, ...(typeof change === 'function' ? change(base) : change), type: 'movie', base: base.mtime }); }
    catch (e) { if (e.message === 'conflict' && e.remote) { base = e.remote; continue; } toast('Could not save: ' + e.message); break; }
  }
  mvPending.set(id, mvPending.get(id) - 1);
  if (!mvPending.get(id)) { if (saved) movies.set(id, saved); else try { const r = await api.getObject(id); if (r) movies.set(id, r); } catch {} repaintMovies(); }
  return saved;
}
function repaintMovies() {
  renderObjList();
  for (const Q of panes) if ((Q.active === '@movies' || movieId(Q.active)) && !Q.edit && !typing(Q.obj)) paintPane(Q);
}
function moviesChanged() {
  invalidate();
  for (const R of panes) { R.rich?.refreshLinks(); if (isObj(R.active) && !R.edit) paintPane(R); }
  renderSide();
}

// ----- looking a movie up -----
// The details of one search result ({ ref }) or of a web address ({ url }), with the poster already saved.
async function readMovie(b) {
  if (!mvCanLook()) throw new Error('Looking movies up works when CortexUI runs on its server');
  return api.movieImport(b);
}
function applyMovie(d, r) {
  for (const k of MV_LOOKED) { const v = r[k]; if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) d[k] = Array.isArray(v) ? v.slice() : v; }
}
// The best result for what was typed: the same title (and year, if one was typed), else the first.
function bestMovie(results, typed) {
  const m = String(typed).trim().match(/^(.+?)[\s,]*\(?((?:18|19|20)\d\d)\)?$/), q = (m ? m[1] : typed).trim().toLowerCase(), y = m ? +m[2] : null;
  const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return results.find(x => norm(x.title) === norm(q) && (!y || x.year === y)) || (y && results.find(x => x.year === y)) || results.find(x => norm(x.title) === norm(q)) || results[0] || null;
}
// Saves a movie from a lookup result and opens it (or not). raw: what was typed or pasted; name: keep this name.
async function addMovie(look, { name, openIt = true, status = '' } = {}) {
  let r; try { r = await readMovie(look); } catch (e) { toast('Could not look that movie up: ' + e.message); return null; }
  const dup = movieSame(r);
  if (dup && !name) { toast(`${mvTitle(dup)} is already in Movies.`, 'Open it', () => open(moviePath(dup.id))); if (openIt) open(moviePath(dup.id)); return dup; }
  const d = blankMovie(); applyMovie(d, r); d.status = status;
  d.name = name || uniqueMovieName(r.name || 'Movie', r.year);
  let saved; try { saved = await api.saveObject({ ...d, type: 'movie' }); } catch (e) { toast('Could not save: ' + e.message); return null; }
  movies.set(saved.id, saved); moviesChanged();
  if (openIt) open(moviePath(saved.id));
  toast(r.found === false ? `Saved ${saved.name}, but that page has no movie details CortexUI can read. Add them with Edit.` : `Added ${mvTitle(saved)}${saved.directors?.length ? ' by ' + saved.directors[0] : ''}.`, openIt ? '' : 'Open it', () => open(moviePath(saved.id)));
  return saved;
}
// From the / menu or [[ in a note: the movie keeps the name typed (the link says it), and gets the best match's details.
async function quickMovie(raw) {
  raw = raw.trim();
  if (isWebAddr(raw)) return addMovie({ url: webUrl(raw) }, { openIt: false });
  const plain = async why => {
    let saved; try { saved = await api.saveObject({ ...blankMovie(), type: 'movie', name: raw }); } catch (e) { return toast(`Could not add ${raw}: ${e.message}`); }
    movies.set(saved.id, saved); moviesChanged();
    toast(`Added ${saved.name} to Movies${why ? ` (${why})` : ''}.`, 'Add details', () => open(moviePath(saved.id)));
  };
  if (!mvCanLook()) return plain('');
  let res; try { res = await api.movieSearch(raw); } catch (e) { return plain('could not look it up: ' + e.message); }
  const best = bestMovie(res.results || [], raw);
  if (!best) return plain('no movie of that name was found');
  return addMovie({ ref: best.ref }, { name: raw, openIt: false });
}

// ----- the movie finder: type a name, pick the right film -----
// onPick(result) gets the chosen search result; onPlain(name), if given, saves the name without details.
function movieFinder(q, { title = 'Add a movie', onPick, onPlain } = {}) {
  mvFind?.close();
  const box = document.createElement('div'); box.className = 'modal'; box.id = 'mvfind';
  box.innerHTML = `<div class="box mvfbox" role="dialog" aria-label="${esc(title)}"><h2>${esc(title)}</h2>
    <form class="mvfq" novalidate><input type="search" class="mvfin" value="${esc(q || '')}" placeholder="Movie name, like Dune or Dune 2021" aria-label="Movie name" autocomplete="off"><button class="primary" type="submit">Search</button></form>
    <div class="mvfres" aria-live="polite"></div>
    <div class="row">${onPlain ? '<button type="button" class="mvfplain">Save the name without details</button>' : ''}<button type="button" class="mvfx">Cancel</button></div></div>`;
  document.body.append(box);
  const st = { seq: 0, results: [] }, res = box.querySelector('.mvfres'), input = box.querySelector('.mvfin');
  const close = () => { box.remove(); document.removeEventListener('keydown', key, true); if (mvFind === F) mvFind = null; };
  const guard = guardModal(box, close, () => false);
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); guard.esc(e); } };
  document.addEventListener('keydown', key, true);
  const go = async () => {
    const v = input.value.trim(); if (!v) return input.focus();
    const n = ++st.seq; res.innerHTML = '<p class="mvfmsg">Looking…</p>';
    let r; try { r = await api.movieSearch(v); } catch (e) { if (n === st.seq) res.innerHTML = `<p class="mvfmsg bad">Could not look it up: ${esc(e.message)}</p>`; return; }
    if (n !== st.seq) return;
    st.results = r.results || [];
    res.innerHTML = st.results.length ? `<ul class="mvflist">${st.results.map((x, i) => `<li><button type="button" class="mvfpick" data-i="${i}">${x.poster ? `<img src="${esc(x.poster)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="mvfnone"><svg><use href="#i-movie"/></svg></span>'}<span><b>${esc(x.title)}${x.year ? ` <small>${x.year}</small>` : ''}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}${x.overview ? `<small class="mvfov">${esc(x.overview)}</small>` : ''}</span></button></li>`).join('')}</ul>`
      + `<p class="mvfsrc">From ${r.source === 'tmdb' ? 'TMDB' : 'Wikipedia'}</p>`
      : `<p class="mvfmsg">No movie called “${esc(v)}” was found. Check the spelling, or try its original title.</p>`;
  };
  box.addEventListener('submit', e => { e.preventDefault(); go(); });
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('mvfx')) return close();
    if (b.classList.contains('mvfplain')) { const v = input.value.trim(); if (!v) return input.focus(); close(); return onPlain(v); }
    if (b.classList.contains('mvfpick')) { const x = st.results[+b.dataset.i]; if (!x) return; close(); onPick(x, input.value.trim()); }
  });
  const F = { close };
  mvFind = F;
  setTimeout(() => { input.focus(); input.select(); });
  if (q) go();
  return F;
}
// The Movies page's add box: an address imports at once; a name opens the finder.
function addMovieFrom(raw, input) {
  raw = String(raw || '').trim(); if (!raw) return input?.focus();
  if (isWebAddr(raw)) { if (input) input.value = ''; toast('Reading that page…'); return addMovie({ url: webUrl(raw) }); }
  if (!mvCanLook()) return movieByName(raw).then(() => { if (input) input.value = ''; });
  movieFinder(raw, {
    onPick: x => { if (input) input.value = ''; toast(`Getting the details of ${x.title}…`); addMovie({ ref: x.ref }); },
    onPlain: v => { if (input) input.value = ''; movieByName(v, true); }
  });
}
async function movieByName(name, openIt = true) {
  if (!okName(name)) return toast('A name cannot contain [ ] | # or ^.');
  let saved; try { saved = await api.saveObject({ ...blankMovie(), type: 'movie', name: uniqueMovieName(name) }); } catch (e) { return toast('Could not save: ' + e.message); }
  movies.set(saved.id, saved); moviesChanged();
  if (openIt) open(moviePath(saved.id));
}
// Look a saved movie up again (or for the first time): the picked film's details replace the looked-up ones.
function relookMovie(Q, o) {
  movieFinder(o.name.replace(/\s*\((\d{4})\)$/, ' $1'), {
    title: mvLooked(o) ? 'Find the right movie' : 'Find this movie’s details',
    onPick: async x => {
      toast(`Getting the details of ${x.title}…`);
      let r; try { r = await readMovie({ ref: x.ref }); } catch (e) { return toast('Could not look that movie up: ' + e.message); }
      const dup = movieSame(r, o.id);
      if (dup) return toast(`That film is already saved as ${mvTitle(dup)}.`, 'Open it', () => open(moviePath(dup.id)));
      const keep = MV_LOOKED.reduce((a, k) => (a[k] = blankMovie()[k], a), {});
      await patchMovie(o.id, x2 => { const d = { ...x2, ...keep }; applyMovie(d, r); return d; });
      toast(`Filled in ${mvTitle(movies.get(o.id) || o)}.`);
    }
  });
}

// ----- the Movies page -----
function mvMeta(o) { return [o.year, o.runtime ? fmtMin(o.runtime) : '', o.genres?.slice(0, 2).join(', ')].filter(Boolean).join(' · '); }
function mvHits(q, pq, cur) {
  if (q.startsWith('#')) return '';
  return [...movies.values()].filter(o => [o.name, o.originalTitle, o.year, ...(o.directors || []), ...(o.cast || []), ...(o.genres || []), ...(o.tags || [])].join(' ').toLowerCase().includes(pq)).slice(0, 30)
    .map(o => `<button class="file hit movie${moviePath(o.id) === cur ? ' on' : ''}" data-p="${esc(moviePath(o.id))}"><b>${esc(o.name)}</b><small>Movie${o.year ? ' · ' + o.year : ''}${o.directors?.length ? ' · ' + esc(o.directors[0]) : ''}</small></button>`).join('');
}
function renderMovies(Q) {
  const order = { want: 0, '': 1, watched: 2 };
  const list = [...movies.values()].sort((a, b) => (b.fav - a.fav) || (order[a.status] - order[b.status]) || (b.created || 0) - (a.created || 0) || cmp(a.name, b.name));
  const count = new Map(); for (const o of list) for (const t of new Set([MV_STATUS[o.status], MV_OWN[o.own], ...(o.genres || []), ...(o.tags || [])].filter(Boolean))) count.set(t, (count.get(t) || 0) + 1);
  const st = [...Object.values(MV_STATUS), ...Object.values(MV_OWN)].filter(t => count.has(t));
  const tags = [...count].filter(x => !st.includes(x[0])).sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])).slice(0, 24).map(x => x[0]);
  Q.pcat ??= ''; if (Q.pcat && Q.pcat !== '★' && !count.has(Q.pcat)) Q.pcat = '';
  const favs = list.filter(o => o.fav).length;
  const card = o => {
    const hay = [o.name, o.originalTitle, o.year, o.description, MV_OWN[o.own], ...(o.formats || []), ...(o.genres || []), ...(o.directors || []), ...(o.cast || []), ...(o.tags || [])].join(' ').toLowerCase();
    const t = [MV_STATUS[o.status], MV_OWN[o.own], ...(o.genres || []), ...(o.tags || [])].filter(Boolean); if (o.fav) t.push('★');
    const thumb = o.poster ? `<span class="mvthumb"><img src="${esc(api.fileUrl(o.poster))}" alt="" loading="lazy"></span>` : `<span class="mvthumb none"><svg><use href="#i-movie"/></svg><b>${esc(o.name)}</b></span>`;
    const badge = o.status === 'watched' ? '<span class="mvbadge watched" title="Watched">✓</span>' : o.status === 'want' ? '<span class="mvbadge want" title="On your watchlist">Watchlist</span>' : '';
    return `<button class="card mvcard" data-p="${esc(moviePath(o.id))}" data-s="${esc(hay)}" data-t="${esc(t.join('\n'))}">${thumb}${badge}${o.fav ? '<span class="rcfavb" title="Favorite">★</span>' : ''}<span class="cbody"><b>${esc(o.name)}</b>${o.own ? `<small class="mvownc ${o.own}">${o.own === 'own' ? 'Owned' + (o.formats?.length ? ' · ' + esc(o.formats.join(', ')) : '') : 'Want it'}</small>` : ''}${mvMeta(o) ? `<small>${esc(mvMeta(o))}</small>` : ''}${o.rating ? stars(o.rating) : ''}</span></button>`;
  };
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Movies</h1><p class="sub">${list.length ? `${plural(list.length, 'movie')}${count.get(MV_STATUS.want) ? ` · ${count.get(MV_STATUS.want)} on your watchlist` : ''}` : 'No movies yet'}</p></div>`
    + (list.length ? `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" placeholder="Search titles, people and genres" value="${esc(Q.pq)}" aria-label="Search movies"></label>` : '')
    + (mvCanLook() ? `<button class="mvsrcb" title="Where movie details come from">Details: ${mvSrc?.source === 'tmdb' ? 'TMDB' : 'Wikipedia'}</button>` : '')
    + `<button class="primary newmv"><svg><use href="#i-plus"/></svg>New movie</button></div>`
    + `<form class="ladd mvadd" novalidate><svg><use href="#i-movie"/></svg><input class="mvaddq" type="text" placeholder="${mvCanLook() ? 'Type a movie name to look it up, or paste an IMDb, Letterboxd or Wikipedia address' : 'Type a movie name'}" aria-label="Movie name to add" autocomplete="off"><button class="primary" type="submit">${mvCanLook() ? 'Find' : 'Add'}</button></form>`
    + (tags.length || favs || st.length ? `<div class="catbar" role="group" aria-label="Filter movies"><button class="catf${Q.pcat ? '' : ' on'}" data-cat="">All</button>${st.map(t => `<button class="catf${Q.pcat === t ? ' on' : ''}" data-cat="${esc(t)}">${esc(t)} <small>${count.get(t)}</small></button>`).join('')}${favs ? `<button class="catf${Q.pcat === '★' ? ' on' : ''}" data-cat="★">★ Favorites <small>${favs}</small></button>` : ''}${tags.map(t => `<button class="catf${Q.pcat === t ? ' on' : ''}" data-cat="${esc(t)}">${esc(t)} <small>${count.get(t)}</small></button>`).join('')}</div>` : '')
    + (list.length ? `<div class="cards movies">${list.map(card).join('')}</div><p class="none nomatch" hidden>No movie matches that.</p>`
      : `<div class="oempty"><svg class="big"><use href="#i-movie"/></svg><p>Keep the movies you want to see and the ones you have seen. Type a name above and CortexUI brings in the poster, year, director, cast, runtime and a summary. Mark what is on your watchlist, log when you watched it, and rate it. Type <code>/movie</code> in any note to add one without leaving it, and mention one with <code>[[its name]]</code>.</p></div>`);
  filterCards(Q);
  if (mvCanLook() && !mvSrc) api.movieLookup().then(r => { mvSrc = r; if (Q.active === '@movies' && !Q.edit) Q.obj.querySelector('.mvsrcb')?.replaceChildren(`Details: ${r.source === 'tmdb' ? 'TMDB' : 'Wikipedia'}`); }).catch(() => {});
}
// Settings for the lookup: Wikipedia needs nothing; a free TMDB key gives better posters, cast and scores.
async function movieSourceDialog() {
  try { mvSrc = await api.movieLookup(); } catch (e) { return toast('Could not read the setting: ' + e.message); }
  const box = document.createElement('div'); box.className = 'modal'; box.id = 'mvsrc';
  box.innerHTML = `<div class="box mvsbox" role="dialog" aria-label="Movie details"><h2>Where movie details come from</h2>
    <p class="hint">${mvSrc.source === 'tmdb' ? 'Movies are looked up on <b>TMDB</b> (The Movie Database).' : 'Movies are looked up on <b>Wikipedia</b> and Wikidata. That needs no account.'}</p>
    <p class="hint">For sharper posters, the full cast, age ratings, trailers and scores, add a free TMDB API key: sign up at themoviedb.org, then go to Settings → API and copy the API key (or the API read access token).</p>
    ${mvSrc.tmdb.fromEnv ? '<p class="hint">A TMDB key is set on the server (CORTEXUI_TMDB_API_KEY). A key saved here is used instead.</p>' : ''}
    <label class="mvskey">TMDB API key<input type="password" class="mvskin" placeholder="${mvSrc.tmdb.set ? 'A key is saved. Paste a new one to replace it' : 'Paste the key here'}" autocomplete="off" spellcheck="false"></label>
    <p class="hint small">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    <div class="row">${mvSrc.tmdb.set && !mvSrc.tmdb.fromEnv ? '<button type="button" class="mvsclear">Use Wikipedia instead</button>' : ''}<button type="button" class="mvsx">Cancel</button><button type="button" class="primary mvsgo">Save</button></div></div>`;
  document.body.append(box);
  const close = () => { box.remove(); document.removeEventListener('keydown', key, true); };
  const guard = guardModal(box, close);
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); guard.esc(e); } };
  document.addEventListener('keydown', key, true);
  const save = async (k, b) => {
    b.disabled = true;
    try { mvSrc = await api.movieLookup(k); } catch (e) { b.disabled = false; return toast(e.message); }
    close(); for (const Q of panes) if (Q.active === '@movies' && !Q.edit) paintPane(Q);
    toast(mvSrc.source === 'tmdb' ? 'Movies are looked up on TMDB now.' : 'Movies are looked up on Wikipedia now.');
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('mvsx')) return close();
    if (b.classList.contains('mvsclear')) return save('', b);
    if (b.classList.contains('mvsgo')) { const k = box.querySelector('.mvskin').value.trim(); if (!k) return close(); b.textContent = 'Checking the key…'; return save(k, b); }
  });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('mvskin')) { e.preventDefault(); box.querySelector('.mvsgo').click(); } });
  setTimeout(() => box.querySelector('.mvskin').focus());
}

// ----- one movie's page -----
// A name in the credits opens that person when they are in People.
function mvPeople(l) {
  return (l || []).map(n => { const r = getIdx().res(n); return r && personId(r) ? `<button class="mvp linked" data-p="${esc(r)}">${esc(n)}</button>` : `<span class="mvp">${esc(n)}</span>`; }).join('');
}
function renderMovie(Q) {
  const o = movies.get(movieId(Q.active));
  if (!o && Q.active !== '@movie/new') { Q.obj.innerHTML = '<div class="oempty"><p>This movie is not here any more. It may have been deleted in another window.</p><button class="primary" data-p="@movies">Back to Movies</button></div>'; return; }
  if (Q.edit || !o) return renderMovieForm(Q, o);
  const me = moviePath(o.id), w = o.watched || [], todayS = localDate(), today_ = w.includes(todayS);
  const day = d => (d === todayS ? 'today' : new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.slice(0, 4) === todayS.slice(0, 4) ? undefined : 'numeric' }));
  const sub = [o.originalTitle, o.rated, o.runtime ? fmtMin(o.runtime) : '', (o.genres || []).join(', ')].filter(Boolean);
  const ext = [o.imdb && ['IMDb', `https://www.imdb.com/title/${o.imdb}/`], o.tmdb && ['TMDB', `https://www.themoviedb.org/movie/${o.tmdb}`], o.wiki && ['Wikipedia', o.url && /wikipedia\.org/.test(o.url) ? o.url : `https://en.wikipedia.org/wiki/${encodeURIComponent(o.wiki.replace(/ /g, '_'))}`],
    o.url && !/imdb\.com|themoviedb\.org|wikipedia\.org/.test(o.url) && [o.site || webLabel(o.url), o.url]].filter(Boolean);
  const facts = [['Directed by', mvPeople(o.directors)], ['Written by', mvPeople(o.writers)], ['Released', o.released ? esc(new Date(o.released + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })) : ''],
    ['Country', esc((o.countries || []).join(', '))], ['Language', esc(o.language || '')]].filter(x => x[1]);
  Q.obj.innerHTML = `<article class="pview movie">
    ${o.backdrop ? `<div class="mvhero"><img src="${esc(api.fileUrl(o.backdrop))}" alt=""></div>` : ''}
    <div class="mvtop${o.backdrop ? ' onhero' : ''}">
      <div class="mvposter">${o.poster ? `<img src="${esc(api.fileUrl(o.poster))}" alt="Poster of ${esc(o.name)}">` : `<span class="mvthumb none"><svg><use href="#i-movie"/></svg></span>`}</div>
      <div class="mvmain">
        <div class="phead"><div class="pname"><h1>${esc(o.name)}${o.year && !o.name.includes(`(${o.year})`) ? ` <span class="mvyear">${o.year}</span>` : ''}</h1>${sub.length ? `<p class="sub">${sub.map(esc).join(' · ')}</p>` : ''}</div>
          <button class="rcfav mvfav${o.fav ? ' on' : ''}" aria-pressed="${o.fav}" title="${o.fav ? 'Remove from favorites' : 'Add to favorites'}">${o.fav ? '★' : '☆'}</button><button class="pedit">Edit</button></div>
        ${o.tagline ? `<p class="mvtag">${esc(o.tagline)}</p>` : ''}
        <div class="mvacts"><span class="mvst" role="group" aria-label="Status">${Object.entries(MV_STATUS).map(([k, l]) => `<button class="mvstb${o.status === k ? ' on' : ''}" data-st="${k}" aria-pressed="${o.status === k}">${k === 'want' ? '＋ ' : '✓ '}${l}</button>`).join('')}</span>
          <button class="mvlog${today_ ? ' on' : ''}" title="${today_ ? 'Take back today' : 'Log that you watched it today'}">${today_ ? 'Watched today ✓' : 'I watched it today'}</button>
          <span class="mvst mvowng" role="group" aria-label="Collection">${Object.entries(MV_OWN).map(([k, l]) => `<button class="mvownb${o.own === k ? ' on' : ''}" data-own="${k}" aria-pressed="${o.own === k}">${k === 'want' ? '♡ ' : '▣ '}${l}</button>`).join('')}</span>
          ${o.trailer ? `<a class="mvtrailer" href="${esc(o.trailer)}" target="_blank" rel="noopener noreferrer">▶ Trailer</a>` : ''}</div>
        ${o.own === 'own' ? `<div class="mvfmts" role="group" aria-label="Formats you own"><small>Formats</small>${[...new Set([...MV_FORMATS, ...(o.formats || [])])].map(f => `<button class="mvfmt${(o.formats || []).includes(f) ? ' on' : ''}" data-f="${esc(f)}" aria-pressed="${(o.formats || []).includes(f)}">${esc(f)}</button>`).join('')}</div>` : ''}
        <div class="rcrate">${rateBtns(o.rating, 'mvstar')}
          ${o.score != null ? `<span class="mvscore" title="Score on ${esc(o.scoreOf || 'the source')}"><b>${esc(fmtNum(o.score, 1))}</b>/10 <small>${esc(o.scoreOf || '')}</small></span>` : ''}
          ${w.length ? `<small class="rcmuted">Watched ${w.length === 1 ? 'once' : w.length === 2 ? 'twice' : w.length + ' times'}, last ${esc(day(w.at(-1)))}</small>` : ''}</div>
        ${o.description ? `<p class="rcdesc mvdesc">${esc(o.description)}</p>` : ''}
        ${facts.length ? `<dl class="mvfacts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : ''}
        ${ext.length ? `<p class="mvext">${ext.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(l)} ↗</a>`).join('')}</p>` : ''}
        ${!mvLooked(o) && mvCanLook() ? `<div class="mvnone"><p>No details yet.</p><button class="primary mvrelook">Find this movie’s details</button></div>` : ''}
      </div>
    </div>
    ${o.cast?.length ? `<section class="psec wide mvcast"><h3>Cast</h3><div class="mvpeople">${mvPeople(o.cast)}</div></section>` : ''}
    ${o.tags?.length ? `<div class="pchips rctags">${o.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
    ${o.notes?.trim() ? `<section class="psec wide rcnotes"><h3>Notes</h3><div class="md">${renderMd(o.notes)}</div></section>` : ''}
    ${w.length > 1 ? `<section class="psec wide mvdays"><h3>Watched on</h3><p>${w.slice().reverse().map(d => `<button class="chip mvday" data-p="${esc(dailyPath(d))}">${esc(day(d))}</button>`).join('')}</p></section>` : ''}
    ${placeTasks(o, me)}
    ${objFiles(o)}
    ${linkMentions(o, me)}</article>`;
  Q.obj.querySelectorAll('.md').forEach(decorate);
}

// ----- the movie form -----
function renderMovieForm(Q, o) {
  const d = (Q.draft ??= (x => ({ ...x, castText: (x.cast || []).join('\n'), year: x.year ?? '', runtime: x.runtime ?? '', score: x.score ?? '' }))({ ...blankMovie(), ...structuredClone(o || {}) }));
  const v = k => esc(d[k] ?? '');
  Q.formBusy = true; setTimeout(() => { Q.formBusy = false; });
  const chips = (k, ph) => `<div class="chips" data-chips="${k}">${(d[k] || []).map((x, i) => `<span class="chip">${esc(x)}<button type="button" class="delchip" data-i="${i}" aria-label="Remove">×</button></span>`).join('')}<input class="chipin" placeholder="${ph}" aria-label="${ph}"></div>`;
  Q.obj.innerHTML = `<form class="pform mvform" novalidate>
    <div class="ohead"><div class="otitle"><h1>${o ? 'Edit ' + esc(o.name) : 'New movie'}</h1></div>${mvCanLook() ? `<button type="button" class="mvflook"${Q.mvbusy ? ' disabled' : ''}>${Q.mvbusy ? 'Getting details…' : 'Look up details'}</button>` : ''}<button type="button" class="pcancel">Cancel</button><button type="submit" class="primary">Save</button></div>
    <div class="frow mvpic">${d.poster ? `<img src="${esc(api.fileUrl(d.poster))}" alt="">` : '<span class="mvthumb none"><svg><use href="#i-movie"/></svg></span>'}<div class="pbtns"><button type="button" class="mvphoto">${d.poster ? 'Change poster' : 'Add a poster'}</button>${d.poster ? '<button type="button" class="mvnophoto pnophoto">Remove poster</button>' : ''}</div><input type="file" class="mvfile" accept="image/*" hidden></div>
    <div class="fgrid">
      <label>Title<input data-k="name" value="${v('name')}" autocomplete="off" required placeholder="Arrival"></label>
      <label>Year<input data-k="year" inputmode="numeric" value="${v('year')}" placeholder="2016" autocomplete="off"></label>
      <label>Status<select data-k="status"><option value="">Not set</option>${Object.entries(MV_STATUS).map(([k, l]) => `<option value="${k}"${d.status === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Collection<select data-k="own"><option value="">Not set</option>${Object.entries(MV_OWN).map(([k, l]) => `<option value="${k}"${d.own === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Runtime <small>minutes</small><input data-k="runtime" inputmode="numeric" value="${v('runtime')}" placeholder="116" autocomplete="off"></label>
      <label>Released<input data-k="released" type="date" value="${v('released')}"></label>
      <label>Rated<input data-k="rated" value="${v('rated')}" placeholder="PG-13" autocomplete="off"></label>
      <label>Original title<input data-k="originalTitle" value="${v('originalTitle')}" autocomplete="off"></label>
      <label>Language<input data-k="language" value="${v('language')}" autocomplete="off"></label>
      <label>Score <small>out of 10</small><input data-k="score" inputmode="decimal" value="${v('score')}" autocomplete="off"></label>
      <label>Score from<input data-k="scoreOf" value="${v('scoreOf')}" placeholder="TMDB, IMDb…" autocomplete="off"></label>
    </div>
    <fieldset><legend>Genres</legend>${chips('genres', 'Type a genre and press Enter')}</fieldset>
    <fieldset><legend>Directed by</legend>${chips('directors', 'Type a name and press Enter')}</fieldset>
    <fieldset><legend>Written by</legend>${chips('writers', 'Type a name and press Enter')}</fieldset>
    <label class="full">Tagline<input data-k="tagline" value="${v('tagline')}" autocomplete="off"></label>
    <label class="full">Summary<textarea data-k="description" rows="4">${v('description')}</textarea></label>
    <label class="full">Cast <small>one per line, top billing first</small><textarea data-k="castText" rows="6">${v('castText')}</textarea></label>
    <div class="fgrid">
      <label>Web address <small>where the details are from</small><input data-k="url" type="url" inputmode="url" value="${v('url')}" autocomplete="off" placeholder="https://…"></label>
      <label>Trailer<input data-k="trailer" type="url" inputmode="url" value="${v('trailer')}" autocomplete="off" placeholder="https://www.youtube.com/…"></label>
      <label>IMDb id<input data-k="imdb" value="${v('imdb')}" autocomplete="off" placeholder="tt1234567"></label>
    </div>
    <fieldset><legend>Formats you own</legend>${chips('formats', '4K, Blu-ray, DVD, Digital… press Enter')}</fieldset>
    <fieldset><legend>Tags</legend>${chips('tags', 'Type a tag and press Enter')}</fieldset>
    <label class="full">Notes<textarea data-k="notes" rows="4" placeholder="What you thought, who you saw it with… Markdown and [[links]] work here">${v('notes')}</textarea></label>
    ${o ? '<div class="dzone"><button type="button" class="pdelete">Delete this movie</button></div>' : ''}
  </form>`;
  if (!o && !d.name) setTimeout(() => Q.obj.querySelector('[data-k=name]')?.focus());
}
// Look up the title in the form and fill in its details; status, stars, tags and notes stay as they are.
function lookIntoForm(Q) {
  const d = Q.draft; if (!d || Q.mvbusy) return;
  const q = [String(d.name || '').trim(), String(d.year || '').trim()].filter(Boolean).join(' ');
  movieFinder(q, {
    title: 'Find the movie', onPick: async x => {
      Q.mvbusy = true; reform(Q);
      let r; try { r = await readMovie({ ref: x.ref }); } catch (e) { toast('Could not look that movie up: ' + e.message); }
      Q.mvbusy = false;
      if (Q.draft !== d) return;
      if (r) {
        const dup = movieSame(r, movieId(Q.active));
        if (dup) toast(`Note: that film is already saved as ${mvTitle(dup)}.`, 'Open it', () => open(moviePath(dup.id)));
        for (const k of MV_LOOKED) d[k] = blankMovie()[k];
        applyMovie(d, r);
        if (!String(d.name || '').trim()) d.name = uniqueMovieName(r.name, r.year, movieId(Q.active));
        Object.assign(d, { castText: d.cast.join('\n'), year: d.year ?? '', runtime: d.runtime ?? '', score: d.score ?? '' });
      }
      reform(Q);
    }
  });
}
async function saveMovie(Q) {
  const d = Q.draft, old = movies.get(movieId(Q.active));
  const focus = k => Q.obj.querySelector(`[data-k=${k}]`)?.focus();
  const name = String(d.name || '').trim();
  if (!name) { toast('Give the movie a title.'); return focus('name'); }
  if (/[\[\]|#^]/.test(name)) { toast('A title cannot contain [ ] | # or ^.'); return focus('name'); }
  if ([...movies.values()].some(x => x.id !== old?.id && x.name.toLowerCase() === name.toLowerCase())) { toast(`There is already a movie called ${name}. Add its year, like ${name} (${d.year || 2001}).`); return focus('name'); }
  const n = (k, lo, hi) => { const s = String(d[k] ?? '').trim().replace(',', '.'); if (!s) return null; const x = +s; return Number.isFinite(x) && x >= lo && x <= hi ? x : NaN; };
  const year = n('year', 1870, 2200), runtime = n('runtime', 1, 6000), score = n('score', 0, 10);
  if (Number.isNaN(year)) { toast('The year should be like 1999.'); return focus('year'); }
  if (Number.isNaN(runtime)) { toast('Runtime is in minutes, like 118.'); return focus('runtime'); }
  if (Number.isNaN(score)) { toast('The score is a number from 0 to 10.'); return focus('score'); }
  const rawUrl = String(d.url || '').trim(), url = rawUrl ? webUrl(rawUrl) : '';
  if (rawUrl && !url) { toast('That web address does not look right. It should start with https://'); return focus('url'); }
  const rawTr = String(d.trailer || '').trim(), trailer = rawTr ? webUrl(rawTr) : '';
  if (rawTr && !trailer) { toast('That trailer address does not look right.'); return focus('trailer'); }
  const imdb = (String(d.imdb || '').match(/tt\d{5,10}/) || [''])[0];
  const r = getIdx().res(name);
  if (r && r !== (old && moviePath(old.id)) && !movieId(r)) toast(`Note: ${labelOf(r)} is also called ${name}, so [[${name}]] opens that. Rename one to link both.`);
  const I = getIdx();
  const { castText, ...rest } = d;
  const cast = String(castText || '').split(/\r?\n|,(?=\s*\S)/).map(s => s.trim()).filter(Boolean);
  let saved;
  try { saved = await api.saveObject({ ...rest, cast, year, runtime, score, url, trailer, imdb, type: 'movie', id: old?.id, base: old?.mtime, name }); }
  catch (e) {
    if (e.message === 'conflict' && e.remote) { movies.set(e.remote.id, e.remote); Q.edit = false; Q.draft = null; paintPane(Q); return toast(`${name} was changed somewhere else, so that version is shown. Make your change again.`); }
    return toast('Could not save: ' + e.message);
  }
  movies.set(saved.id, saved);
  const np = moviePath(saved.id);
  const count = old && old.name !== saved.name ? rewriteLinksTo(I, np, saved.name) : 0;
  if (Q.active === '@movie/new') { Q.tabs = Q.tabs.map(x => (x === '@movie/new' ? np : x)); Q.active = np; }
  Q.edit = false; Q.draft = null;
  invalidate();
  for (const R of panes) { renderTabs(R); R.rich?.refreshLinks(); if (R === Q || !R.edit) paintPane(R); }
  focusPane(Q, true); renderSide();
  toast(old ? (count ? `Saved, and updated links in ${plural(count, 'note')}.` : 'Saved.') : `Added ${saved.name}.`);
}
async function deleteMovie(Q) {
  const o = movies.get(movieId(Q.active)); if (!o) return;
  if (!confirm(`Delete ${o.name}? Notes that mention it keep the text, but the link will point nowhere.`)) return;
  try { await api.removeObject(o.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  movies.delete(o.id); invalidate();
  Q.edit = false; Q.draft = null;
  for (const R of [...panes]) closeTab(R, moviePath(o.id));
  if (!P.active) open('@movies');
  for (const R of panes) if (isObj(R.active) && !R.edit) paintPane(R);
  renderSide(); toast(`Deleted ${o.name}.`);
}
async function moviePoster(Q, file) {
  if (!api.upload) return toast('Pictures can be added when CortexUI runs on its server.');
  let blob = file, ext = (file.name.match(/\.[a-z0-9]+$/i) || ['.jpg'])[0].toLowerCase();
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
    if (k < 1 || file.size > 1.5 * 1048576) {
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86)); ext = '.jpg';
    }
  } catch {}
  const stem = (Q.draft?.name || 'movie').trim().replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/\s+/g, '-') || 'movie';
  try { const p = await api.upload(blob, stem + '-poster' + ext); if (!files.includes(p)) files.push(p); if (Q.draft) { Q.draft.poster = p; reform(Q); } }
  catch (e) { toast('Could not add the poster: ' + e.message); }
}

// ----- wiring -----
function wireMovies(Q) {
  const box = Q.obj, on = () => isMovieQ(Q);
  box.addEventListener('click', e => {
    if (!on()) return;
    const b = e.target.closest('button'), o = movies.get(movieId(Q.active));
    if (b?.classList.contains('newmv')) return open('@movie/new');
    if (b?.classList.contains('mvsrcb')) return movieSourceDialog();
    if (Q.edit && Q.draft) {
      if (b?.classList.contains('mvflook')) return lookIntoForm(Q);
      if (b?.classList.contains('mvphoto')) return box.querySelector('.mvfile').click();
      if (b?.classList.contains('mvnophoto')) { Q.draft.poster = ''; Q.draft.backdrop = ''; return reform(Q); }
      return;
    }
    if (!o || !b) return;
    if (b.classList.contains('mvstar')) { const n = rateFrom(e, b); return patchMovie(o.id, { rating: o.rating === n ? 0 : n }); }
    if (b.classList.contains('mvfav')) return patchMovie(o.id, { fav: !o.fav });
    if (b.classList.contains('mvstb')) { const s = b.dataset.st; return patchMovie(o.id, { status: o.status === s ? '' : s }); }
    if (b.classList.contains('mvownb')) { const s = b.dataset.own; return patchMovie(o.id, { own: o.own === s ? '' : s }); }
    if (b.classList.contains('mvfmt')) { const f = b.dataset.f; return patchMovie(o.id, x => ({ formats: (x.formats || []).includes(f) ? x.formats.filter(y => y !== f) : [...(x.formats || []), f] })); }
    if (b.classList.contains('mvlog')) {
      const t = localDate();
      return patchMovie(o.id, x => { const had = (x.watched || []).includes(t); return { watched: had ? x.watched.filter(d => d !== t) : [...(x.watched || []), t], status: had ? x.status : 'watched' }; })
        .then(s => s && s.watched.includes(t) && toast(`Logged ${s.name} for today.`));
    }
    if (b.classList.contains('mvrelook')) return relookMovie(Q, o);
  });
  box.addEventListener('change', e => {
    if (!on()) return;
    const t = e.target;
    if (t.classList.contains('mvfile') && t.files?.[0]) { const f = t.files[0]; t.value = ''; return moviePoster(Q, f); }
    if (t.tagName === 'SELECT' && t.dataset.k && Q.draft) Q.draft[t.dataset.k] = t.value;
  });
  box.addEventListener('keydown', e => {
    if (!on()) return;
    if (e.key === 'Enter' && e.target.classList.contains('mvaddq')) { e.preventDefault(); e.stopPropagation(); addMovieFrom(e.target.value, e.target); }
  }, true);
  box.addEventListener('submit', e => { if (on() && e.target.classList.contains('mvadd')) { e.preventDefault(); e.stopImmediatePropagation(); const i = e.target.querySelector('.mvaddq'); addMovieFrom(i.value, i); } }, true);
  box.addEventListener('paste', e => { const t = e.target; if (on() && t.classList?.contains('mvaddq')) setTimeout(() => { if (isWebAddr(t.value.trim())) addMovieFrom(t.value, t); }, 0); });
}

// ---------- Books ----------
// A book is made from its title, author or ISBN: the server looks it up (Open Library, with Google Books filling the
// gaps; see books.js) and brings in the cover, authors, year, pages, publisher, ISBN, genres and a summary. A pasted
// address (Open Library, Google Books, Goodreads, a bookshop page with an ISBN…) works too. What is yours: status
// (want to read, reading, read), the page you are on, the days you finished it, your copy and its formats, your
// stars (in halves), tags and notes.
const blankBook = () => ({ name: '', cover: '', url: '', site: '', subtitle: '', authors: [], year: null, published: '', pages: null, publisher: '', isbn: '', isbn10: '', genres: [], language: '', series: '', description: '', score: null, scoreOf: '', olid: '', gbid: '', status: '', page: null, started: '', own: '', formats: [], rating: 0, fav: false, read: [], tags: [], notes: '' });
const BK_STATUS = { want: 'Want to read', reading: 'Reading', read: 'Read' };
// Your copy of it, apart from reading it: on your wish list, or on your shelf (and in which formats).
const BK_OWN = { want: 'Want it', own: 'Own it' };
const BK_FORMATS = ['Hardcover', 'Paperback', 'Ebook', 'Audiobook'];
// The fields a lookup fills in. The rest (status, page, read, stars, tags, notes, files) are yours and never replaced.
const BK_LOOKED = ['cover', 'url', 'site', 'subtitle', 'authors', 'year', 'published', 'pages', 'publisher', 'isbn', 'isbn10', 'genres', 'language', 'series', 'description', 'score', 'scoreOf', 'olid', 'gbid'];
let bkFind = null; // the open book finder
const bkPending = new Map(); // book id -> saves on their way, so server echoes don't undo quick taps
const isBookQ = Q => Q.active === '@books' || Q.active === '@book/new' || !!bookId(Q.active);
const bkTitle = o => o.name + (o.authors?.length && !String(o.name).includes(o.authors[0]) ? ` by ${o.authors[0]}` : '');
const bkLooked = o => !!(o.year || o.description || o.cover || o.authors?.length || o.isbn);
const bkCanLook = () => !!api.bookSearch;
const bkPct = o => (o.pages && o.page ? Math.max(0, Math.min(100, Math.round(o.page / o.pages * 100))) : null);
// The same book already saved: matched by its ISBN, Open Library or Google Books id, or its web address.
function bookSame(r, notId) {
  const k = r.url ? linkKey(r.url) : '';
  return [...books.values()].find(o => o.id !== notId && ((r.isbn && o.isbn === r.isbn) || (r.olid && o.olid === r.olid) || (r.gbid && o.gbid === r.gbid) || (k && o.url && linkKey(o.url) === k))) || null;
}
// A name nothing else in the workspace answers to, so [[name]] opens this book. "Dune" taken by the movie: "Dune (book)".
function uniqueBookName(n, year, id) {
  const busy = x => (r => !!r && r !== (id && bookPath(id)))(getIdx().res(x));
  n = linkName(n) || 'Book';
  if (!busy(n)) return n;
  if (!busy(`${n} (book)`)) return `${n} (book)`;
  if (year && !busy(`${n} (${year})`)) return `${n} (${year})`;
  let i = 1; while (busy(`${n} ${++i}`));
  return `${n} ${i}`;
}

// ----- saving small changes (status, page, stars, read) -----
async function patchBook(id, change) {
  const o = books.get(id); if (!o) return;
  const next = { ...o, ...(typeof change === 'function' ? change(o) : change) };
  books.set(id, next); repaintBooks();
  bkPending.set(id, (bkPending.get(id) || 0) + 1);
  let base = o, saved = null;
  for (let tries = 0; tries < 2 && !saved; tries++) {
    try { saved = await api.saveObject({ ...base, ...(typeof change === 'function' ? change(base) : change), type: 'book', base: base.mtime }); }
    catch (e) { if (e.message === 'conflict' && e.remote) { base = e.remote; continue; } toast('Could not save: ' + e.message); break; }
  }
  bkPending.set(id, bkPending.get(id) - 1);
  if (!bkPending.get(id)) { if (saved) books.set(id, saved); else try { const r = await api.getObject(id); if (r) books.set(id, r); } catch {} repaintBooks(); }
  return saved;
}
function repaintBooks() {
  renderObjList();
  for (const Q of panes) if ((Q.active === '@books' || bookId(Q.active)) && !Q.edit && !typing(Q.obj)) paintPane(Q);
}
function booksChanged() {
  invalidate();
  for (const R of panes) { R.rich?.refreshLinks(); if (isObj(R.active) && !R.edit) paintPane(R); }
  renderSide();
}
// Status changes that bring others along: starting to read notes the day; reading on from Read keeps the days.
function bkStatus(x, s) {
  if (x.status === s) return { status: '' };
  return { status: s, ...(s === 'reading' && !x.started ? { started: localDate() } : {}) };
}

// ----- looking a book up -----
async function readBook(b) {
  if (!bkCanLook()) throw new Error('Looking books up works when CortexUI runs on its server');
  return api.bookImport(b);
}
function applyBook(d, r) {
  for (const k of BK_LOOKED) { const v = r[k]; if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) d[k] = Array.isArray(v) ? v.slice() : v; }
}
// The best result for what was typed: the same title (and author, if "by" was typed), else the first.
function bestBook(results, typed) {
  const m = String(typed).trim().match(/^(.+?)\s+(?:by|-|–|—)\s+(.+)$/i), q = (m ? m[1] : typed).trim(), a = m ? m[2].trim().toLowerCase() : '';
  const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const same = x => norm(x.title).split(':')[0] === norm(q) || norm(x.title) === norm(q);
  return results.find(x => same(x) && (!a || norm(x.note).includes(norm(a)))) || results.find(same) || results[0] || null;
}
async function addBook(look, { name, openIt = true, status = '' } = {}) {
  let r; try { r = await readBook(look); } catch (e) { toast('Could not look that book up: ' + e.message); return null; }
  const dup = bookSame(r);
  if (dup && !name) { toast(`${dup.name} is already in Books.`, 'Open it', () => open(bookPath(dup.id))); if (openIt) open(bookPath(dup.id)); return dup; }
  const d = blankBook(); applyBook(d, r); d.status = status;
  d.name = name || uniqueBookName(r.name || 'Book', r.year);
  let saved; try { saved = await api.saveObject({ ...d, type: 'book' }); } catch (e) { toast('Could not save: ' + e.message); return null; }
  books.set(saved.id, saved); booksChanged();
  if (openIt) open(bookPath(saved.id));
  toast(r.found === false ? `Saved ${saved.name}, but that page has no book details CortexUI can read. Add them with Edit.` : `Added ${bkTitle(saved)}.`, openIt ? '' : 'Open it', () => open(bookPath(saved.id)));
  return saved;
}
// From the / menu or [[ in a note: the book keeps the name typed (the link says it), and gets the best match's details.
async function quickBook(raw) {
  raw = raw.trim();
  if (isWebAddr(raw)) return addBook({ url: webUrl(raw) }, { openIt: false });
  const plain = async why => {
    let saved; try { saved = await api.saveObject({ ...blankBook(), type: 'book', name: raw }); } catch (e) { return toast(`Could not add ${raw}: ${e.message}`); }
    books.set(saved.id, saved); booksChanged();
    toast(`Added ${saved.name} to Books${why ? ` (${why})` : ''}.`, 'Add details', () => open(bookPath(saved.id)));
  };
  if (!bkCanLook()) return plain('');
  let res; try { res = await api.bookSearch(raw); } catch (e) { return plain('could not look it up: ' + e.message); }
  const best = bestBook(res.results || [], raw);
  if (!best) return plain('no book of that name was found');
  return addBook({ ref: best.ref }, { name: raw, openIt: false });
}

// ----- the book finder: type a title, author or ISBN, pick the right book -----
function bookFinder(q, { title = 'Add a book', onPick, onPlain } = {}) {
  bkFind?.close();
  const box = document.createElement('div'); box.className = 'modal'; box.id = 'bkfind';
  box.innerHTML = `<div class="box mvfbox bkfbox" role="dialog" aria-label="${esc(title)}"><h2>${esc(title)}</h2>
    <form class="mvfq" novalidate><input type="search" class="mvfin" value="${esc(q || '')}" placeholder="Title, “title by author”, or an ISBN" aria-label="Book title, author or ISBN" autocomplete="off"><button class="primary" type="submit">Search</button></form>
    <div class="mvfres" aria-live="polite"></div>
    <div class="row">${onPlain ? '<button type="button" class="mvfplain">Save the title without details</button>' : ''}<button type="button" class="mvfx">Cancel</button></div></div>`;
  document.body.append(box);
  const st = { seq: 0, results: [] }, res = box.querySelector('.mvfres'), input = box.querySelector('.mvfin');
  const close = () => { box.remove(); document.removeEventListener('keydown', key, true); if (bkFind === F) bkFind = null; };
  const guard = guardModal(box, close, () => false);
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); guard.esc(e); } };
  document.addEventListener('keydown', key, true);
  const go = async () => {
    const v = input.value.trim(); if (!v) return input.focus();
    const n = ++st.seq; res.innerHTML = '<p class="mvfmsg">Looking…</p>';
    let r; try { r = await api.bookSearch(v); } catch (e) { if (n === st.seq) res.innerHTML = `<p class="mvfmsg bad">Could not look it up: ${esc(e.message)}</p>`; return; }
    if (n !== st.seq) return;
    st.results = r.results || [];
    res.innerHTML = st.results.length ? `<ul class="mvflist">${st.results.map((x, i) => `<li><button type="button" class="mvfpick" data-i="${i}">${x.cover ? `<img src="${esc(x.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="mvfnone bk"><svg><use href="#i-book"/></svg></span>'}<span><b>${esc(x.title)}${x.year ? ` <small>${x.year}</small>` : ''}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}${x.overview ? `<small class="mvfov">${esc(x.overview)}</small>` : ''}</span></button></li>`).join('')}</ul>`
      + `<p class="mvfsrc">From ${r.source === 'google' ? 'Google Books' : 'Open Library'}</p>`
      : `<p class="mvfmsg">No book matching “${esc(v)}” was found. Check the spelling, try “title by author”, or type its ISBN.</p>`;
  };
  box.addEventListener('submit', e => { e.preventDefault(); go(); });
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('mvfx')) return close();
    if (b.classList.contains('mvfplain')) { const v = input.value.trim(); if (!v) return input.focus(); close(); return onPlain(v); }
    if (b.classList.contains('mvfpick')) { const x = st.results[+b.dataset.i]; if (!x) return; close(); onPick(x, input.value.trim()); }
  });
  const F = { close };
  bkFind = F;
  setTimeout(() => { input.focus(); input.select(); });
  if (q) go();
  return F;
}
// The Books page's add box: an address imports at once; a title or ISBN opens the finder.
function addBookFrom(raw, input) {
  raw = String(raw || '').trim(); if (!raw) return input?.focus();
  if (isWebAddr(raw)) { if (input) input.value = ''; toast('Reading that page…'); return addBook({ url: webUrl(raw) }); }
  if (!bkCanLook()) return bookByName(raw).then(() => { if (input) input.value = ''; });
  bookFinder(raw, {
    onPick: x => { if (input) input.value = ''; toast(`Getting the details of ${x.title}…`); addBook({ ref: x.ref }); },
    onPlain: v => { if (input) input.value = ''; bookByName(v, true); }
  });
}
async function bookByName(name, openIt = true) {
  if (!okName(name)) return toast('A title cannot contain [ ] | # or ^.');
  let saved; try { saved = await api.saveObject({ ...blankBook(), type: 'book', name: uniqueBookName(name) }); } catch (e) { return toast('Could not save: ' + e.message); }
  books.set(saved.id, saved); booksChanged();
  if (openIt) open(bookPath(saved.id));
}
// Look a saved book up again (or for the first time): the picked book's details replace the looked-up ones.
function relookBook(Q, o) {
  bookFinder([o.name.replace(/\s*\((?:book|\d{4})\)$/, ''), o.authors?.[0] ? 'by ' + o.authors[0] : ''].filter(Boolean).join(' '), {
    title: bkLooked(o) ? 'Find the right book' : 'Find this book’s details',
    onPick: async x => {
      toast(`Getting the details of ${x.title}…`);
      let r; try { r = await readBook({ ref: x.ref }); } catch (e) { return toast('Could not look that book up: ' + e.message); }
      const dup = bookSame(r, o.id);
      if (dup) return toast(`That book is already saved as ${dup.name}.`, 'Open it', () => open(bookPath(dup.id)));
      const keep = BK_LOOKED.reduce((a, k) => (a[k] = blankBook()[k], a), {});
      await patchBook(o.id, x2 => { const d = { ...x2, ...keep }; applyBook(d, r); return d; });
      toast(`Filled in ${bkTitle(books.get(o.id) || o)}.`);
    }
  });
}

// ----- the Books page -----
function bkMeta(o) { return [(o.authors || []).slice(0, 2).join(', '), o.year].filter(Boolean).join(' · '); }
function bkHits(q, pq, cur) {
  if (q.startsWith('#')) return '';
  return [...books.values()].filter(o => [o.name, o.subtitle, o.year, o.isbn, o.series, ...(o.authors || []), ...(o.genres || []), ...(o.tags || [])].join(' ').toLowerCase().includes(pq)).slice(0, 30)
    .map(o => `<button class="file hit book${bookPath(o.id) === cur ? ' on' : ''}" data-p="${esc(bookPath(o.id))}"><b>${esc(o.name)}</b><small>Book${o.authors?.length ? ' · ' + esc(o.authors[0]) : ''}${o.year ? ' · ' + o.year : ''}</small></button>`).join('');
}
function renderBooks(Q) {
  const order = { reading: 0, want: 1, '': 2, read: 3 };
  const list = [...books.values()].sort((a, b) => (b.fav - a.fav) || (order[a.status] - order[b.status]) || (b.created || 0) - (a.created || 0) || cmp(a.name, b.name));
  const count = new Map(); for (const o of list) for (const t of new Set([BK_STATUS[o.status], BK_OWN[o.own], ...(o.genres || []), ...(o.tags || [])].filter(Boolean))) count.set(t, (count.get(t) || 0) + 1);
  const st = [...Object.values(BK_STATUS), ...Object.values(BK_OWN)].filter(t => count.has(t));
  const tags = [...count].filter(x => !st.includes(x[0])).sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])).slice(0, 24).map(x => x[0]);
  Q.pcat ??= ''; if (Q.pcat && Q.pcat !== '★' && !count.has(Q.pcat)) Q.pcat = '';
  const favs = list.filter(o => o.fav).length;
  const card = o => {
    const hay = [o.name, o.subtitle, o.year, o.isbn, o.series, o.publisher, o.description, BK_OWN[o.own], ...(o.formats || []), ...(o.genres || []), ...(o.authors || []), ...(o.tags || [])].join(' ').toLowerCase();
    const t = [BK_STATUS[o.status], BK_OWN[o.own], ...(o.genres || []), ...(o.tags || [])].filter(Boolean); if (o.fav) t.push('★');
    const thumb = o.cover ? `<span class="mvthumb"><img src="${esc(api.fileUrl(o.cover))}" alt="" loading="lazy"></span>` : `<span class="mvthumb none bk"><svg><use href="#i-book"/></svg><b>${esc(o.name)}</b></span>`;
    const pct = bkPct(o);
    const badge = o.status === 'read' ? '<span class="mvbadge watched" title="Read">✓</span>' : o.status === 'reading' ? `<span class="mvbadge reading" title="Reading">Reading${pct != null ? ` · ${pct}%` : ''}</span>` : o.status === 'want' ? '<span class="mvbadge want bk" title="Want to read">To read</span>' : '';
    return `<button class="card mvcard bkcard" data-p="${esc(bookPath(o.id))}" data-s="${esc(hay)}" data-t="${esc(t.join('\n'))}">${thumb}${badge}${o.fav ? '<span class="rcfavb" title="Favorite">★</span>' : ''}${o.status === 'reading' && pct != null ? `<span class="bkbar"><i style="width:${pct}%"></i></span>` : ''}<span class="cbody"><b>${esc(o.name)}</b>${bkMeta(o) ? `<small>${esc(bkMeta(o))}</small>` : ''}${o.own ? `<small class="mvownc ${o.own}">${o.own === 'own' ? 'Owned' + (o.formats?.length ? ' · ' + esc(o.formats.join(', ')) : '') : 'Want it'}</small>` : ''}${o.rating ? stars(o.rating) : ''}</span></button>`;
  };
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Books</h1><p class="sub">${list.length ? `${plural(list.length, 'book')}${count.get(BK_STATUS.reading) ? ` · ${count.get(BK_STATUS.reading)} reading now` : ''}${count.get(BK_STATUS.want) ? ` · ${count.get(BK_STATUS.want)} to read` : ''}` : 'No books yet'}</p></div>`
    + (list.length ? `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" placeholder="Search titles, authors and genres" value="${esc(Q.pq)}" aria-label="Search books"></label>` : '')
    + `<button class="primary newbk"><svg><use href="#i-plus"/></svg>New book</button></div>`
    + `<form class="ladd mvadd bkadd" novalidate><svg><use href="#i-book"/></svg><input class="bkaddq" type="text" placeholder="${bkCanLook() ? 'Type a title, “title by author” or an ISBN to look it up, or paste a Goodreads or Open Library address' : 'Type a book title'}" aria-label="Book to add" autocomplete="off"><button class="primary" type="submit">${bkCanLook() ? 'Find' : 'Add'}</button></form>`
    + (tags.length || favs || st.length ? `<div class="catbar" role="group" aria-label="Filter books"><button class="catf${Q.pcat ? '' : ' on'}" data-cat="">All</button>${st.map(t => `<button class="catf${Q.pcat === t ? ' on' : ''}" data-cat="${esc(t)}">${esc(t)} <small>${count.get(t)}</small></button>`).join('')}${favs ? `<button class="catf${Q.pcat === '★' ? ' on' : ''}" data-cat="★">★ Favorites <small>${favs}</small></button>` : ''}${tags.map(t => `<button class="catf${Q.pcat === t ? ' on' : ''}" data-cat="${esc(t)}">${esc(t)} <small>${count.get(t)}</small></button>`).join('')}</div>` : '')
    + (list.length ? `<div class="cards movies books">${list.map(card).join('')}</div><p class="none nomatch" hidden>No book matches that.</p>`
      : `<div class="oempty"><svg class="big"><use href="#i-book"/></svg><p>Keep the books you want to read, the one you are reading and the ones you have finished. Type a title, an author or an ISBN above and CortexUI brings in the cover, authors, year, pages, publisher and a summary from Open Library. Track the page you are on, log when you finished it, and rate it. Type <code>/book</code> in any note to add one without leaving it, and mention one with <code>[[its title]]</code>.</p></div>`);
  filterCards(Q);
}

// ----- one book's page -----
function renderBook(Q) {
  const o = books.get(bookId(Q.active));
  if (!o && Q.active !== '@book/new') { Q.obj.innerHTML = '<div class="oempty"><p>This book is not here any more. It may have been deleted in another window.</p><button class="primary" data-p="@books">Back to Books</button></div>'; return; }
  if (Q.edit || !o) return renderBookForm(Q, o);
  const me = bookPath(o.id), r = o.read || [], todayS = localDate(), today_ = r.includes(todayS), pct = bkPct(o);
  const day = d => (d === todayS ? 'today' : new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.slice(0, 4) === todayS.slice(0, 4) ? undefined : 'numeric' }));
  const sub = [o.subtitle, o.series, (o.genres || []).join(', ')].filter(Boolean);
  const ext = [o.olid && ['Open Library', `https://openlibrary.org/works/${o.olid}`], o.gbid && ['Google Books', `https://books.google.com/books?id=${encodeURIComponent(o.gbid)}`],
    o.url && !/openlibrary\.org|books\.google\./.test(o.url) && [o.site || webLabel(o.url), o.url]].filter(Boolean);
  const facts = [['Published', esc([o.published && o.published !== String(o.year) ? o.published : '', o.year && o.published && !String(o.published).includes(o.year) ? `(first ${o.year})` : !o.published && o.year ? o.year : ''].filter(Boolean).join(' '))],
    ['Publisher', esc(o.publisher || '')], ['Pages', o.pages ? esc(o.pages.toLocaleString()) : ''], ['ISBN', esc(o.isbn || '')], ['Language', esc(o.language || '')]].filter(x => x[1]);
  Q.obj.innerHTML = `<article class="pview movie book">
    <div class="mvtop">
      <div class="mvposter bkcover">${o.cover ? `<img src="${esc(api.fileUrl(o.cover))}" alt="Cover of ${esc(o.name)}">` : `<span class="mvthumb none bk"><svg><use href="#i-book"/></svg></span>`}</div>
      <div class="mvmain">
        <div class="phead"><div class="pname"><h1>${esc(o.name)}${o.year && !o.name.includes(`(${o.year})`) ? ` <span class="mvyear">${o.year}</span>` : ''}</h1>${o.authors?.length ? `<p class="bkby">by ${mvPeople(o.authors)}</p>` : ''}${sub.length ? `<p class="sub">${sub.map(esc).join(' · ')}</p>` : ''}</div>
          <button class="rcfav mvfav bkfav${o.fav ? ' on' : ''}" aria-pressed="${o.fav}" title="${o.fav ? 'Remove from favorites' : 'Add to favorites'}">${o.fav ? '★' : '☆'}</button><button class="pedit">Edit</button></div>
        <div class="mvacts"><span class="mvst" role="group" aria-label="Status">${Object.entries(BK_STATUS).map(([k, l]) => `<button class="mvstb bkstb${o.status === k ? ' on' : ''}" data-st="${k}" aria-pressed="${o.status === k}">${k === 'want' ? '＋ ' : k === 'reading' ? '▸ ' : '✓ '}${l}</button>`).join('')}</span>
          <button class="mvlog bklog${today_ ? ' on' : ''}" title="${today_ ? 'Take back today' : 'Log that you finished it today'}">${today_ ? 'Finished today ✓' : 'I finished it today'}</button>
          <span class="mvst mvowng" role="group" aria-label="Your copy">${Object.entries(BK_OWN).map(([k, l]) => `<button class="mvownb bkownb${o.own === k ? ' on' : ''}" data-own="${k}" aria-pressed="${o.own === k}">${k === 'want' ? '♡ ' : '▣ '}${l}</button>`).join('')}</span></div>
        ${o.own === 'own' ? `<div class="mvfmts" role="group" aria-label="Formats you own"><small>Formats</small>${[...new Set([...BK_FORMATS, ...(o.formats || [])])].map(f => `<button class="mvfmt bkfmt${(o.formats || []).includes(f) ? ' on' : ''}" data-f="${esc(f)}" aria-pressed="${(o.formats || []).includes(f)}">${esc(f)}</button>`).join('')}</div>` : ''}
        ${o.status === 'reading' ? `<div class="bkprog"><label>On page <input class="bkpage" type="number" inputmode="numeric" min="0" ${o.pages ? `max="${o.pages}"` : ''} value="${o.page ?? ''}" aria-label="The page you are on"></label>${o.pages ? `<span>of ${esc(o.pages.toLocaleString())}</span><span class="bkbar big"><i style="width:${pct || 0}%"></i></span><b>${pct || 0}%</b>` : ''}${o.started ? `<small class="rcmuted">Started ${esc(day(o.started))}</small>` : ''}</div>` : ''}
        <div class="rcrate">${rateBtns(o.rating, 'bkstar')}
          ${o.score != null ? `<span class="mvscore" title="Readers' rating on ${esc(o.scoreOf || 'the source')}"><b>${esc(fmtNum(o.score, 1))}</b>/5 <small>${esc(o.scoreOf || '')}</small></span>` : ''}
          ${r.length ? `<small class="rcmuted">Read ${r.length === 1 ? 'once' : r.length === 2 ? 'twice' : r.length + ' times'}, last finished ${esc(day(r.at(-1)))}</small>` : ''}</div>
        ${o.description ? `<div class="rcdesc mvdesc bkdesc">${o.description.split(/\n{2,}/).map(p => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
        ${facts.length ? `<dl class="mvfacts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : ''}
        ${ext.length ? `<p class="mvext">${ext.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(l)} ↗</a>`).join('')}</p>` : ''}
        ${!bkLooked(o) && bkCanLook() ? `<div class="mvnone"><p>No details yet.</p><button class="primary bkrelook">Find this book’s details</button></div>` : ''}
      </div>
    </div>
    ${o.tags?.length ? `<div class="pchips rctags">${o.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
    ${o.notes?.trim() ? `<section class="psec wide rcnotes"><h3>Notes</h3><div class="md">${renderMd(o.notes)}</div></section>` : ''}
    ${r.length > 1 ? `<section class="psec wide mvdays"><h3>Finished on</h3><p>${r.slice().reverse().map(d => `<button class="chip mvday" data-p="${esc(dailyPath(d))}">${esc(day(d))}</button>`).join('')}</p></section>` : ''}
    ${placeTasks(o, me)}
    ${objFiles(o)}
    ${linkMentions(o, me)}</article>`;
  Q.obj.querySelectorAll('.md').forEach(decorate);
}

// ----- the book form -----
function renderBookForm(Q, o) {
  const d = (Q.draft ??= (x => ({ ...x, year: x.year ?? '', pages: x.pages ?? '', page: x.page ?? '', score: x.score ?? '' }))({ ...blankBook(), ...structuredClone(o || {}) }));
  const v = k => esc(d[k] ?? '');
  Q.formBusy = true; setTimeout(() => { Q.formBusy = false; });
  const chips = (k, ph) => `<div class="chips" data-chips="${k}">${(d[k] || []).map((x, i) => `<span class="chip">${esc(x)}<button type="button" class="delchip" data-i="${i}" aria-label="Remove">×</button></span>`).join('')}<input class="chipin" placeholder="${ph}" aria-label="${ph}"></div>`;
  Q.obj.innerHTML = `<form class="pform mvform bkform" novalidate>
    <div class="ohead"><div class="otitle"><h1>${o ? 'Edit ' + esc(o.name) : 'New book'}</h1></div>${bkCanLook() ? `<button type="button" class="mvflook bkflook"${Q.bkbusy ? ' disabled' : ''}>${Q.bkbusy ? 'Getting details…' : 'Look up details'}</button>` : ''}<button type="button" class="pcancel">Cancel</button><button type="submit" class="primary">Save</button></div>
    <div class="frow mvpic">${d.cover ? `<img src="${esc(api.fileUrl(d.cover))}" alt="">` : '<span class="mvthumb none bk"><svg><use href="#i-book"/></svg></span>'}<div class="pbtns"><button type="button" class="bkphoto">${d.cover ? 'Change cover' : 'Add a cover'}</button>${d.cover ? '<button type="button" class="bknophoto pnophoto">Remove cover</button>' : ''}</div><input type="file" class="bkfile" accept="image/*" hidden></div>
    <div class="fgrid">
      <label>Title<input data-k="name" value="${v('name')}" autocomplete="off" required placeholder="The Hobbit"></label>
      <label>Subtitle<input data-k="subtitle" value="${v('subtitle')}" autocomplete="off"></label>
      <label>Status<select data-k="status"><option value="">Not set</option>${Object.entries(BK_STATUS).map(([k, l]) => `<option value="${k}"${d.status === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Your copy<select data-k="own"><option value="">Not set</option>${Object.entries(BK_OWN).map(([k, l]) => `<option value="${k}"${d.own === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>First published <small>year</small><input data-k="year" inputmode="numeric" value="${v('year')}" placeholder="1937" autocomplete="off"></label>
      <label>This edition published<input data-k="published" value="${v('published')}" placeholder="September 2012" autocomplete="off"></label>
      <label>Pages<input data-k="pages" inputmode="numeric" value="${v('pages')}" placeholder="310" autocomplete="off"></label>
      <label>On page<input data-k="page" inputmode="numeric" value="${v('page')}" autocomplete="off"></label>
      <label>Publisher<input data-k="publisher" value="${v('publisher')}" autocomplete="off"></label>
      <label>ISBN<input data-k="isbn" value="${v('isbn')}" inputmode="numeric" placeholder="978…" autocomplete="off"></label>
      <label>Series<input data-k="series" value="${v('series')}" autocomplete="off"></label>
      <label>Language<input data-k="language" value="${v('language')}" autocomplete="off"></label>
      <label>Started reading<input data-k="started" type="date" value="${v('started')}"></label>
      <label>Readers' rating <small>out of 5</small><input data-k="score" inputmode="decimal" value="${v('score')}" autocomplete="off"></label>
    </div>
    <fieldset><legend>Authors</legend>${chips('authors', 'Type a name and press Enter')}</fieldset>
    <fieldset><legend>Genres</legend>${chips('genres', 'Type a genre and press Enter')}</fieldset>
    <label class="full">Summary<textarea data-k="description" rows="5">${v('description')}</textarea></label>
    <label class="full">Web address <small>where the details are from</small><input data-k="url" type="url" inputmode="url" value="${v('url')}" autocomplete="off" placeholder="https://…"></label>
    <fieldset><legend>Formats you own</legend>${chips('formats', 'Hardcover, Paperback, Ebook, Audiobook… press Enter')}</fieldset>
    <fieldset><legend>Tags</legend>${chips('tags', 'Type a tag and press Enter')}</fieldset>
    <label class="full">Notes<textarea data-k="notes" rows="4" placeholder="What you thought, favorite quotes, who recommended it… Markdown and [[links]] work here">${v('notes')}</textarea></label>
    ${o ? '<div class="dzone"><button type="button" class="pdelete">Delete this book</button></div>' : ''}
  </form>`;
  if (!o && !d.name) setTimeout(() => Q.obj.querySelector('[data-k=name]')?.focus());
}
// Look up the title (or ISBN) in the form and fill in its details; status, page, stars, tags and notes stay as they are.
function lookBookIntoForm(Q) {
  const d = Q.draft; if (!d || Q.bkbusy) return;
  const isbn = String(d.isbn || '').replace(/[\s-]/g, '');
  const q = /^(\d{13}|\d{9}[\dXx])$/.test(isbn) && !String(d.name || '').trim() ? isbn : [String(d.name || '').trim(), d.authors?.[0] ? 'by ' + d.authors[0] : ''].filter(Boolean).join(' ');
  bookFinder(q, {
    title: 'Find the book', onPick: async x => {
      Q.bkbusy = true; reform(Q);
      let r; try { r = await readBook({ ref: x.ref }); } catch (e) { toast('Could not look that book up: ' + e.message); }
      Q.bkbusy = false;
      if (Q.draft !== d) return;
      if (r) {
        const dup = bookSame(r, bookId(Q.active));
        if (dup) toast(`Note: that book is already saved as ${dup.name}.`, 'Open it', () => open(bookPath(dup.id)));
        for (const k of BK_LOOKED) d[k] = blankBook()[k];
        applyBook(d, r);
        if (!String(d.name || '').trim()) d.name = uniqueBookName(r.name, r.year, bookId(Q.active));
        Object.assign(d, { year: d.year ?? '', pages: d.pages ?? '', score: d.score ?? '' });
      }
      reform(Q);
    }
  });
}
async function saveBook(Q) {
  const d = Q.draft, old = books.get(bookId(Q.active));
  const focus = k => Q.obj.querySelector(`[data-k=${k}]`)?.focus();
  const name = String(d.name || '').trim();
  if (!name) { toast('Give the book a title.'); return focus('name'); }
  if (/[\[\]|#^]/.test(name)) { toast('A title cannot contain [ ] | # or ^.'); return focus('name'); }
  if ([...books.values()].some(x => x.id !== old?.id && x.name.toLowerCase() === name.toLowerCase())) { toast(`There is already a book called ${name}. Add the author or year, like ${name} (${d.year || 2001}).`); return focus('name'); }
  const n = (k, lo, hi) => { const s = String(d[k] ?? '').trim().replace(',', '.'); if (!s) return null; const x = +s; return Number.isFinite(x) && x >= lo && x <= hi ? x : NaN; };
  const year = n('year', -3000, 2200), pages = n('pages', 1, 100000), page = n('page', 0, 100000), score = n('score', 0, 5);
  if (Number.isNaN(year)) { toast('The year should be like 1999.'); return focus('year'); }
  if (Number.isNaN(pages)) { toast('Pages is a number, like 310.'); return focus('pages'); }
  if (Number.isNaN(page)) { toast('The page you are on is a number, like 42.'); return focus('page'); }
  if (Number.isNaN(score)) { toast('The readers’ rating is a number from 0 to 5.'); return focus('score'); }
  const rawIsbn = String(d.isbn || '').replace(/[\s-]/g, '').toUpperCase();
  if (rawIsbn && !/^(97[89]\d{10}|\d{9}[\dX])$/.test(rawIsbn)) { toast('An ISBN has 10 or 13 digits, like 9780261102217.'); return focus('isbn'); }
  const rawUrl = String(d.url || '').trim(), url = rawUrl ? webUrl(rawUrl) : '';
  if (rawUrl && !url) { toast('That web address does not look right. It should start with https://'); return focus('url'); }
  const r = getIdx().res(name);
  if (r && r !== (old && bookPath(old.id)) && !bookId(r)) toast(`Note: ${labelOf(r)} is also called ${name}, so [[${name}]] opens that. Rename one to link both.`);
  const I = getIdx();
  let saved;
  try { saved = await api.saveObject({ ...d, year, pages, page, score, url, isbn: rawIsbn, type: 'book', id: old?.id, base: old?.mtime, name }); }
  catch (e) {
    if (e.message === 'conflict' && e.remote) { books.set(e.remote.id, e.remote); Q.edit = false; Q.draft = null; paintPane(Q); return toast(`${name} was changed somewhere else, so that version is shown. Make your change again.`); }
    return toast('Could not save: ' + e.message);
  }
  books.set(saved.id, saved);
  const np = bookPath(saved.id);
  const count = old && old.name !== saved.name ? rewriteLinksTo(I, np, saved.name) : 0;
  if (Q.active === '@book/new') { Q.tabs = Q.tabs.map(x => (x === '@book/new' ? np : x)); Q.active = np; }
  Q.edit = false; Q.draft = null;
  invalidate();
  for (const R of panes) { renderTabs(R); R.rich?.refreshLinks(); if (R === Q || !R.edit) paintPane(R); }
  focusPane(Q, true); renderSide();
  toast(old ? (count ? `Saved, and updated links in ${plural(count, 'note')}.` : 'Saved.') : `Added ${saved.name}.`);
}
async function deleteBook(Q) {
  const o = books.get(bookId(Q.active)); if (!o) return;
  if (!confirm(`Delete ${o.name}? Notes that mention it keep the text, but the link will point nowhere.`)) return;
  try { await api.removeObject(o.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  books.delete(o.id); invalidate();
  Q.edit = false; Q.draft = null;
  for (const R of [...panes]) closeTab(R, bookPath(o.id));
  if (!P.active) open('@books');
  for (const R of panes) if (isObj(R.active) && !R.edit) paintPane(R);
  renderSide(); toast(`Deleted ${o.name}.`);
}
async function bookCover(Q, file) {
  if (!api.upload) return toast('Pictures can be added when CortexUI runs on its server.');
  let blob = file, ext = (file.name.match(/\.[a-z0-9]+$/i) || ['.jpg'])[0].toLowerCase();
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
    if (k < 1 || file.size > 1.5 * 1048576) {
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86)); ext = '.jpg';
    }
  } catch {}
  const stem = (Q.draft?.name || 'book').trim().replace(/[^\p{L}\p{N} _-]+/gu, '').replace(/\s+/g, '-') || 'book';
  try { const p = await api.upload(blob, stem + '-cover' + ext); if (!files.includes(p)) files.push(p); if (Q.draft) { Q.draft.cover = p; reform(Q); } }
  catch (e) { toast('Could not add the cover: ' + e.message); }
}

// ----- wiring -----
function wireBooks(Q) {
  const box = Q.obj, on = () => isBookQ(Q);
  box.addEventListener('click', e => {
    if (!on()) return;
    const b = e.target.closest('button'), o = books.get(bookId(Q.active));
    if (b?.classList.contains('newbk')) return open('@book/new');
    if (Q.edit && Q.draft) {
      if (b?.classList.contains('bkflook')) return lookBookIntoForm(Q);
      if (b?.classList.contains('bkphoto')) return box.querySelector('.bkfile').click();
      if (b?.classList.contains('bknophoto')) { Q.draft.cover = ''; return reform(Q); }
      return;
    }
    if (!o || !b) return;
    if (b.classList.contains('bkstar')) { const n = rateFrom(e, b); return patchBook(o.id, { rating: o.rating === n ? 0 : n }); }
    if (b.classList.contains('bkfav')) return patchBook(o.id, { fav: !o.fav });
    if (b.classList.contains('bkstb')) return patchBook(o.id, x => bkStatus(x, b.dataset.st));
    if (b.classList.contains('bkownb')) { const s = b.dataset.own; return patchBook(o.id, { own: o.own === s ? '' : s }); }
    if (b.classList.contains('bkfmt')) { const f = b.dataset.f; return patchBook(o.id, x => ({ formats: (x.formats || []).includes(f) ? x.formats.filter(y => y !== f) : [...(x.formats || []), f] })); }
    if (b.classList.contains('bklog')) {
      const t = localDate();
      return patchBook(o.id, x => { const had = (x.read || []).includes(t); return had ? { read: x.read.filter(d => d !== t) } : { read: [...(x.read || []), t], status: 'read', page: x.pages || x.page }; })
        .then(s => s && s.read.includes(t) && toast(`Logged ${s.name} as finished today.`));
    }
    if (b.classList.contains('bkrelook')) return relookBook(Q, o);
  });
  box.addEventListener('change', e => {
    if (!on()) return;
    const t = e.target;
    if (t.classList.contains('bkfile') && t.files?.[0]) { const f = t.files[0]; t.value = ''; return bookCover(Q, f); }
    if (t.classList.contains('bkpage')) {
      const o = books.get(bookId(Q.active)); if (!o) return;
      const v = t.value.trim() === '' ? null : Math.max(0, Math.round(+t.value));
      if (v != null && !Number.isFinite(v)) return;
      return patchBook(o.id, { page: o.pages && v > o.pages ? o.pages : v }).then(s => { if (s?.pages && s.page >= s.pages && s.status === 'reading') toast('That is the last page.', 'I finished it today', () => Q.obj.querySelector('.bklog:not(.on)')?.click()); });
    }
    if (t.tagName === 'SELECT' && t.dataset.k && Q.draft) Q.draft[t.dataset.k] = t.value;
  });
  box.addEventListener('keydown', e => {
    if (!on()) return;
    if (e.key === 'Enter' && e.target.classList.contains('bkaddq')) { e.preventDefault(); e.stopPropagation(); addBookFrom(e.target.value, e.target); }
    if (e.key === 'Enter' && e.target.classList.contains('bkpage')) { e.preventDefault(); e.target.blur(); }
  }, true);
  box.addEventListener('submit', e => { if (on() && e.target.classList.contains('bkadd')) { e.preventDefault(); e.stopImmediatePropagation(); const i = e.target.querySelector('.bkaddq'); addBookFrom(i.value, i); } }, true);
  box.addEventListener('paste', e => { const t = e.target; if (on() && t.classList?.contains('bkaddq')) setTimeout(() => { if (isWebAddr(t.value.trim())) addBookFrom(t.value, t); }, 0); });
}

// ---------- graph ----------
const gc = $('#gc'), gctx = gc.getContext('2d');
let G = null, cam = { x: 0, y: 0, k: 1 }, alpha = 0, raf = 0, hover = null, dragN = null, panning = null, moved = false;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
function colors() {
  const pick = v => { const s = document.createElement('span'); s.className = 'probe'; s.style.color = `var(${v})`; document.body.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  return { leaf: pick('--leaf'), ember: pick('--ember'), ink: pick('--ink'), muted: pick('--muted'), line: pick('--line'), bg: pick('--bg'), person: pick('--person'), place: pick('--place'), link: pick('--link') };
}
function buildGraph() {
  const I = getIdx(), ghosts = $('#ghosts').checked, near = $('#localG').checked && cur;
  const map = new Map(), nodes = [], edges = [], keys = new Set();
  const add = (id, label, ghost) => {
    if (!map.has(id)) { const o = G?.map.get(id), a = Math.random() * 6.283, r = 60 + Math.random() * 200; const nd = { id, label, ghost, x: o?.x ?? Math.cos(a) * r, y: o?.y ?? Math.sin(a) * r, vx: 0, vy: 0, deg: 0, nb: new Set() }; map.set(id, nd); nodes.push(nd); }
    return map.get(id);
  };
  for (const p of notes.keys()) if (!isBlank(notes.get(p))) add(p, labelOf(p), false);
  for (const id of people.keys()) add(personPath(id), labelOf(personPath(id)), false).person = true;
  for (const id of places.keys()) add(placePath(id), labelOf(placePath(id)), false).place = true;
  for (const id of links.keys()) add(linkPath(id), labelOf(linkPath(id)), false).link = true;
  for (const [p, ls] of I.out) for (const l of ls) {
    if (!l.r && !ghosts) continue;
    if (l.r === p) continue;
    const a = map.get(p), b = l.r ? map.get(l.r) : add('?' + l.t.toLowerCase(), l.t, true);
    const k = a.id < b.id ? a.id + '\n' + b.id : b.id + '\n' + a.id;
    if (keys.has(k)) continue; keys.add(k);
    edges.push([a, b]); a.deg++; b.deg++; a.nb.add(b); b.nb.add(a);
  }
  let N = nodes, E = edges;
  if (near && map.get(cur)) {
    const c = map.get(cur), keep = new Set([c, ...c.nb]);
    for (const x of c.nb) for (const y of x.nb) if (keep.size < 150) keep.add(y);
    N = nodes.filter(x => keep.has(x)); E = edges.filter(([a, b]) => keep.has(a) && keep.has(b));
  }
  G = { nodes: N, edges: E, map, col: colors() };
  alpha = 1;
  if (reduce) { for (let i = 0; i < 400; i++) tick(); alpha = 0; fitGraph(); draw(); }
  else { for (let i = 0; i < 60; i++) tick(); fitGraph(); loop(); }
}
function tick() {
  const N = G.nodes, n = N.length;
  for (let i = 0; i < n; i++) {
    const a = N[i];
    for (let j = i + 1; j < n; j++) {
      const b = N[j]; let dx = a.x - b.x, dy = a.y - b.y; const d2 = dx * dx + dy * dy + 0.01;
      if (d2 > 160000) continue;
      const f = 80 / d2; dx *= f; dy *= f; a.vx += dx; a.vy += dy; b.vx -= dx; b.vy -= dy;
    }
  }
  for (const [a, b] of G.edges) { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 70) * 0.03 / d; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f; }
  for (const p of N) { p.vx -= p.x * 0.006; p.vy -= p.y * 0.006; if (p === dragN) { p.vx = p.vy = 0; continue; } p.x += Math.max(-30, Math.min(30, p.vx * alpha)); p.y += Math.max(-30, Math.min(30, p.vy * alpha)); p.vx *= 0.55; p.vy *= 0.55; }
  alpha *= 0.985;
}
function fitGraph() {
  if (!G.nodes.length) return;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of G.nodes) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const W = gc.clientWidth || 600, H = gc.clientHeight || 400;
  cam.k = Math.max(0.2, Math.min(2.2, Math.min((W - 80) / (x1 - x0 || 1), (H - 80) / (y1 - y0 || 1))));
  cam.x = -((x0 + x1) / 2) * cam.k; cam.y = -((y0 + y1) / 2) * cam.k;
}
function loop() { cancelAnimationFrame(raf); const step = () => { if (view !== 'graph') return; if (alpha > 0.03 || dragN) { tick(); draw(); raf = requestAnimationFrame(step); } else draw(); }; raf = requestAnimationFrame(step); }
const toScreen = p => [p.x * cam.k + gc.clientWidth / 2 + cam.x, p.y * cam.k + gc.clientHeight / 2 + cam.y];
const radius = p => 3.5 + Math.sqrt(p.deg) * 1.9;
function draw() {
  if (!G) return;
  const W = gc.clientWidth, H = gc.clientHeight, dpr = devicePixelRatio || 1;
  if (gc.width !== Math.round(W * dpr) || gc.height !== Math.round(H * dpr)) { gc.width = Math.round(W * dpr); gc.height = Math.round(H * dpr); }
  const c = gctx, C = G.col, focus = hover || (cur && G.map.get(cur));
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  c.lineWidth = 1;
  for (const [a, b] of G.edges) {
    const lit = focus && (a === focus || b === focus);
    c.strokeStyle = lit ? C.leaf : C.muted; c.globalAlpha = lit ? 0.9 : hover ? 0.12 : 0.35;
    const [ax, ay] = toScreen(a), [bx, by] = toScreen(b); c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
  }
  const many = G.nodes.length > 60;
  for (const p of G.nodes) {
    const [x, y] = toScreen(p), r = radius(p) * Math.max(0.7, Math.min(1.4, cam.k));
    const near = !hover || p === hover || hover.nb.has(p);
    c.globalAlpha = near ? 1 : 0.25;
    c.beginPath(); c.arc(x, y, r, 0, 6.283);
    if (p.ghost) { c.fillStyle = C.bg; c.fill(); c.strokeStyle = C.ember; c.lineWidth = 1.5; c.stroke(); c.lineWidth = 1; }
    else { c.fillStyle = p.id === cur ? C.ember : p.person ? C.person : p.place ? C.place : p.link ? C.link : C.leaf; c.fill(); }
    if (!many || p.deg >= 3 || cam.k > 1.3 || p === hover || (hover && hover.nb.has(p)) || p.id === cur) {
      c.font = `${p === hover || p.id === cur ? 600 : 400} 12.5px Inter, system-ui, sans-serif`; c.textAlign = 'center';
      c.lineWidth = 4; c.strokeStyle = C.bg; c.strokeText(p.label, x, y + r + 14); c.lineWidth = 1;
      c.fillStyle = p.ghost ? C.ember : C.ink; c.fillText(p.label, x, y + r + 14);
    }
  }
  c.globalAlpha = 1;
  if (!G.nodes.length) { c.fillStyle = C.muted; c.font = '15px Inter, sans-serif'; c.textAlign = 'center'; c.fillText('No notes to show yet', W / 2, H / 2); }
}
function nodeAt(mx, my) { let best = null, bd = 14 * 14; for (const p of G?.nodes || []) { const [x, y] = toScreen(p), d = (x - mx) ** 2 + (y - my) ** 2; if (d < Math.max(bd, radius(p) ** 2 + 30)) { bd = d; best = p; } } return best; }
const pos = e => { const r = gc.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
gc.addEventListener('pointerdown', e => {
  const [mx, my] = pos(e); moved = false; gc.setPointerCapture(e.pointerId);
  dragN = nodeAt(mx, my); if (dragN) { alpha = Math.max(alpha, 0.3); loop(); } else panning = { mx, my, x: cam.x, y: cam.y };
});
gc.addEventListener('pointermove', e => {
  const [mx, my] = pos(e);
  if (dragN) { moved = true; dragN.x = (mx - gc.clientWidth / 2 - cam.x) / cam.k; dragN.y = (my - gc.clientHeight / 2 - cam.y) / cam.k; alpha = Math.max(alpha, 0.2); return; }
  if (panning) { if (Math.abs(mx - panning.mx) + Math.abs(my - panning.my) > 3) moved = true; cam.x = panning.x + mx - panning.mx; cam.y = panning.y + my - panning.my; draw(); return; }
  const h = nodeAt(mx, my); if (h !== hover) { hover = h; gc.style.cursor = h ? 'pointer' : 'grab'; draw(); }
});
gc.addEventListener('pointerup', () => {
  const n = dragN; dragN = null; panning = null;
  if (n && !moved) { if (n.ghost) openLink(n.label); else open(n.id); }
});
gc.addEventListener('pointerleave', () => { if (hover) { hover = null; draw(); } });
gc.addEventListener('wheel', e => {
  e.preventDefault(); const [mx, my] = pos(e), k0 = cam.k, k1 = Math.max(0.15, Math.min(4, k0 * Math.exp(-e.deltaY * 0.0015)));
  const cx = mx - gc.clientWidth / 2, cy = my - gc.clientHeight / 2;
  cam.x = cx - (cx - cam.x) * (k1 / k0); cam.y = cy - (cy - cam.y) * (k1 / k0); cam.k = k1; draw();
}, { passive: false });
const graphRO = new ResizeObserver(() => { if (view === 'graph') draw(); }); graphRO.observe(gc);
$('#ghosts').addEventListener('change', buildGraph);
$('#localG').addEventListener('change', buildGraph);

// ---------- wiring ----------
// The sidebar's calendar days, objects and pages all open with a click, and offer tabs and split view on right-click.
const side = $('#sideScroll');
side.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.f != null) { folds[b.dataset.f] = !(folds[b.dataset.f] !== false); LS.set('cortexui.folds', folds); renderTree(); return; }
  if (b.dataset.p) open(b.dataset.p, e.ctrlKey || e.metaKey ? { newTab: true } : {});
});
side.addEventListener('auxclick', e => { const b = e.target.closest('button[data-p]'); if (b && e.button === 1) { e.preventDefault(); open(b.dataset.p, { newTab: true }); } });
side.addEventListener('contextmenu', e => { const b = e.target.closest('button[data-p]'); if (!b) return; e.preventDefault(); showCtx(b.dataset.p, e.clientX, e.clientY); });
side.addEventListener('scroll', hideCtx);
$('#calPrev').addEventListener('click', () => shiftMonth(-1));
$('#calNext').addEventListener('click', () => shiftMonth(1));
$('#calTitle').addEventListener('click', () => { calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1); renderCal(); });
$('#tags').addEventListener('click', e => { const b = e.target.closest('[data-tag]'); if (!b) return; const q = '#' + b.dataset.tag; $('#q').value = $('#q').value.trim().toLowerCase() === q ? '' : q; renderSide(); });
$('#q').addEventListener('input', debounce(renderSide, 120));
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $('#tree .file'); if (b) open(b.dataset.p); } if (e.key === 'Escape') { $('#q').value = ''; renderSide(); } });
$('#margin').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.link) return linkMention(b.dataset.link);
  if (b.dataset.p) return open(b.dataset.p);
  if (b.dataset.t) return openLink(b.dataset.t);
  if (b.dataset.h) { document.body.classList.remove('m-open'); return jumpHeading(b.dataset.h); }
});
$('#modes').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m); });
titleEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); titleEl.blur(); } if (e.key === 'Escape') { titleEl.value = nameOf(cur || ''); titleEl.blur(); } });
titleEl.addEventListener('change', () => { if (view === 'note') renameCurrent(titleEl.value); });
titleEl.addEventListener('blur', () => { if (view === 'note' && cur && titleEl.value === cur) titleEl.value = nameOf(cur); });
$('#newBtn').addEventListener('click', newNote);
$('#todayBtn').addEventListener('click', () => today());
$('#homeBtn').addEventListener('click', e => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); open('@daily'); });
$('#jumpBtn').addEventListener('click', openSw);
$('#graphBtn').addEventListener('click', () => { document.body.classList.remove('s-open'); if (view === 'graph' && cur) open(cur); else { showView('graph'); renderMargin(); renderStat(); } });
$('#menuBtn').addEventListener('click', () => document.body.classList.toggle('s-open'));
$('#linksBtn').addEventListener('click', () => document.body.classList.toggle('m-open'));
$('#scrim').addEventListener('click', () => document.body.classList.remove('s-open', 'm-open'));
addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && (k === 'o' || k === 'k' || k === 'p') && !e.shiftKey) { e.preventDefault(); $('#sw').hidden ? openSw() : closeSw(); }
  else if (mod && k === 'e') { e.preventDefault(); if (view === 'note' && !PHONE.matches) { setMode(mode === 'read' ? 'live' : 'read'); if (mode === 'live') liveFocusEnd(P); } }
  else if (mod && k === 's') { e.preventDefault(); flushAll().then(() => toast(failing ? 'Could not save. Check the connection.' : 'Saved.')); }
  else if (e.altKey && k === 'n') { e.preventDefault(); newNote(); }
  else if (e.altKey && k === 'd') { e.preventDefault(); today(); }
  else if (e.altKey && k === 't') { e.preventDefault(); open('@tasks'); }
  else if (e.key === 'Escape') { document.body.classList.remove('s-open', 'm-open'); toggleMenu(false); hideCtx(); }
});
addEventListener('resize', debounce(markModes, 200));
PHONE.addEventListener('change', () => { if (PHONE.matches && mode !== 'live') { mode = 'live'; markModes(); hideAc(); for (const Q of panes) { Q.lv = null; paintPane(Q); } } });
// Phone flyout for the side panel: badge shows trackers done/due today, else links in.
function syncPanelBtn() {
  const open = document.body.classList.contains('m-open'), trk = !$('#trkSec').hidden && $('#tkc').textContent;
  const b = $('#pbc'), blc = +$('#blc').textContent || 0;
  b.textContent = trk || (blc ? String(blc) : '');
  b.classList.toggle('todo', !!trk && trk.split('/')[0] !== trk.split('/')[1]);
  $('#panelBtn').setAttribute('aria-expanded', open);
}
new MutationObserver(syncPanelBtn).observe($('#trkSec'), { attributes: true, attributeFilter: ['hidden'] });
for (const id of ['#tkc', '#blc']) new MutationObserver(syncPanelBtn).observe($(id), { childList: true, characterData: true, subtree: true });
new MutationObserver(syncPanelBtn).observe(document.body, { attributes: true, attributeFilter: ['class'] });
$('#panelBtn').addEventListener('click', () => document.body.classList.toggle('m-open'));
$('#mClose').addEventListener('click', () => document.body.classList.remove('m-open'));
syncPanelBtn();
addEventListener('beforeunload', e => { if (timers.size || queue.size || writing) { flushAll(); e.preventDefault(); e.returnValue = ''; } });
setInterval(renderStat, 30000);

// ---------- Tasks ----------
// The Tasks object. Every "- [ ] task" in every note of the workspace, in one place.
//
// A task is a markdown line: "- [ ] Call [[Ana]] about the trip #family 🔼 📅 2026-12-20"
//   [ ] to do, [/] in progress, [x] done, [-] cancelled
//   🔺 urgent, ⏫ high, 🔼 medium, 🔽 low, ⏬ lowest
//   📅 due, ⏳ scheduled, 🛫 starts, ✅ done on, ❌ cancelled on, ➕ created on (each followed by YYYY-MM-DD)
// These are the same signs other markdown task tools use, so tasks keep working outside CortexUI.

const TASK_LINE = /^(\s*)([-*+])\s+\[([ xX/-])\]\s+(.*)$/;
const T_META = /(🔺|⏫|🔼|🔽|⏬)|(📅|⏳|🛫|✅|❌|➕)️? ?(\d{4}-\d{2}-\d{2})/gu;
const PRI = [
  { e: '🔺', k: 'urgent', t: 'Urgent', w: 5 },
  { e: '⏫', k: 'high', t: 'High', w: 4 },
  { e: '🔼', k: 'medium', t: 'Medium', w: 3 },
  { e: '', k: 'none', t: 'No priority', w: 2 },
  { e: '🔽', k: 'low', t: 'Low', w: 1 },
  { e: '⏬', k: 'lowest', t: 'Lowest', w: 0 }
];
const priOf = e => PRI.find(p => p.e === e) || PRI[3];
const priByW = w => PRI.find(p => p.w === w) || PRI[3];
const STATUS = { todo: { c: ' ', t: 'To do' }, doing: { c: '/', t: 'In progress' }, done: { c: 'x', t: 'Done' }, cancelled: { c: '-', t: 'Cancelled' } };
const statusFromChar = c => (c === 'x' || c === 'X' ? 'done' : c === '/' ? 'doing' : c === '-' ? 'cancelled' : 'todo');
const isOpenT = t => t.status === 'todo' || t.status === 'doing';
const SIGN = { due: '📅', sched: '⏳', start: '🛫', doneOn: '✅', cancelledOn: '❌', created: '➕' };
const SIGN_KEY = Object.fromEntries(Object.entries(SIGN).map(([k, v]) => [v, k]));

// ---------- dates ----------
const ymdAdd = k => { const d = new Date(); d.setDate(d.getDate() + k); return localDate(d); };
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dayDiff = s => Math.round((parseYmd(s) - parseYmd(localDate())) / 864e5);
function dueLabel(s) {
  const k = dayDiff(s);
  if (k === 0) return 'Today';
  if (k === 1) return 'Tomorrow';
  if (k === -1) return 'Yesterday';
  const d = parseYmd(s);
  if (k > 1 && k < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, d.getFullYear() === new Date().getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}
const nextMonday = () => ymdAdd((8 - new Date().getDay()) % 7 || 7);
// Month/day dates: "12/20", "12/20/26", "12-20-2026", "dec20", "dec-20", "20dec", "december 20" written as "december20".
// A date with no year means its next coming occurrence.
const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
function monthDayDate(w, fmt) {
  const mk = (mo, d, y) => {
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
    const now = new Date(), today = fmt(now), yr = y == null ? now.getFullYear() : y < 100 ? 2000 + y : y;
    let dt = new Date(yr, mo - 1, d); if (dt.getMonth() !== mo - 1) return null;
    if (y == null && fmt(dt) < today) dt = new Date(yr + 1, mo - 1, d);
    return fmt(dt);
  };
  const mon = s => (s.length < 3 ? 0 : MONTH_NAMES.findIndex(n => n.startsWith(s)) + 1);
  let m = w.match(/^(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2}|\d{4}))?$/);
  if (m) return mk(+m[1], +m[2], m[3] ? +m[3] : null);
  m = w.match(/^([a-z]{3,9})\.?[-\/]?(\d{1,2})(?:[-\/,](\d{2}|\d{4}))?$/);
  if (m && mon(m[1])) return mk(mon(m[1]), +m[2], m[3] ? +m[3] : null);
  m = w.match(/^(\d{1,2})[-\/]?([a-z]{3,9})\.?(?:[-\/,](\d{2}|\d{4}))?$/);
  if (m && mon(m[2])) return mk(mon(m[2]), +m[1], m[3] ? +m[3] : null);
  return null;
}
// "today", "tomorrow", "fri", "+3d", "2w", "2026-12-20", "12/20", "dec20" -> YYYY-MM-DD
function parseWhen(w) {
  w = (w || '').toLowerCase().trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return w;
  if (w === 'today' || w === 'tod') return ymdAdd(0);
  if (w === 'tomorrow' || w === 'tom' || w === 'tmr') return ymdAdd(1);
  if (w === 'nextweek' || w === 'next-week') return nextMonday();
  let m = w.match(/^\+?(\d+)([dwm])$/);
  if (m) { const n = +m[1]; if (m[2] === 'd') return ymdAdd(n); if (m[2] === 'w') return ymdAdd(n * 7); const d = new Date(); d.setMonth(d.getMonth() + n); return localDate(d); }
  const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const i = days.findIndex(d => w.startsWith(d) && w.length >= 3);
  if (i >= 0) { const k = (i - new Date().getDay() + 7) % 7 || 7; return ymdAdd(k); }
  return monthDayDate(w, localDate);
}

// ---------- reading tasks out of notes ----------
const taskCache = new Map(); // path -> { body, list }
function parseTasks(p, body) {
  const out = [], lines = body.split('\n'), stack = [];
  let fence = null, section = '', ord = 0;
  for (let ln = 0; ln < lines.length; ln++) {
    const line = lines[ln], f = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) { if (f && line.trim().startsWith(fence)) fence = null; continue; }
    if (f) { fence = f[1]; continue; }
    const h = line.match(/^#{1,6}\s+(.*)$/);
    if (h) { section = h[1].trim(); stack.length = 0; continue; }
    const m = line.match(TASK_LINE);
    if (!m) { if (line.trim() && !/^\s/.test(line)) stack.length = 0; continue; }
    const indent = m[1].replace(/\t/g, '    ').length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const raw = m[4], t = { path: p, ord: ord++, line: ln, raw: line, indent, status: statusFromChar(m[3]), section, parent: stack[stack.length - 1] || null, sub: 0, subDone: 0 };
    t.id = p + '\u0001' + t.ord;
    let pe = '';
    for (const x of raw.matchAll(T_META)) { if (x[1]) pe = pe || x[1]; else { const k = SIGN_KEY[x[2]]; if (k && !t[k]) t[k] = x[3]; } }
    // Typed shorthand that was not turned into chips (Source mode, other apps): "!high", "due:2026-12-20".
    let txt = raw.replace(T_META, '');
    txt = txt.replace(/(^|\s)!(urgent|high|medium|med|lowest|low)(?=\s|$)/gi, (x, sp, w) => { pe = pe || ({ urgent: '🔺', high: '⏫', med: '🔼', medium: '🔼', low: '🔽', lowest: '⏬' })[w.toLowerCase()]; return sp; })
      .replace(/(^|\s)(due|sched|scheduled|start):(\d{4}-\d{2}-\d{2})(?=\s|$)/gi, (x, sp, k, d) => { k = k.toLowerCase(); const key = k === 'due' ? 'due' : k === 'start' ? 'start' : 'sched'; if (!t[key]) t[key] = d; return sp; });
    t.pri = priOf(pe).w;
    t.text = txt.replace(/\s{2,}/g, ' ').trim();
    if (!t.created && isDaily(p)) t.created = p.slice(6);
    if (t.parent) { t.parent.sub++; if (!isOpenT(t)) t.parent.subDone++; }
    stack.push(t);
    out.push(t);
  }
  return out;
}
// Links and tags are worked out on each read, since people and notes can be renamed.
function linkTask(t, I) {
  const ppl = new Set(), links = new Set(), tags = new Set();
  for (const m of stripCode(t.text).matchAll(WL)) { const r = I.res(m[2].trim()); if (personId(r)) ppl.add(personId(r)); else if (r) links.add(r); }
  for (const m of stripCode(t.text).matchAll(TAG)) tags.add(m[2].toLowerCase().replace(/\/+$/, ''));
  t.people = [...ppl]; t.links = [...links]; t.tags = [...tags];
  return t;
}
let allTasksMemo = null;
function allTasks() {
  const cxs = cxTaskStamp();
  if (allTasksMemo && allTasksMemo.idx === getIdx() && allTasksMemo.cx === cxs) return allTasksMemo.list;
  const I = getIdx(), list = [];
  for (const [p, n] of notes) {
    if (isBlank(n)) { taskCache.delete(p); continue; }
    let c = taskCache.get(p);
    if (!c || c.body !== n.body) { c = { body: n.body, list: n.body.includes('[') ? parseTasks(p, n.body) : [] }; taskCache.set(p, c); }
    for (const t of c.list) list.push(linkTask(t, I));
  }
  for (const p of taskCache.keys()) if (!notes.has(p)) taskCache.delete(p);
  for (const t of cxTasks()) list.push(linkTask(t, I));
  allTasksMemo = { idx: I, list, cx: cxs };
  return list;
}
function openTaskCount() { let n = 0, late = 0; const today = localDate(); for (const t of allTasks()) if (isOpenT(t)) { n++; if (t.due && t.due < today) late++; } return { n, late }; }

// ---------- changing a task in its note ----------
// Status: swap the box and stamp the date it was done or cancelled.
function lineWithStatus(line, st) {
  const m = line.match(TASK_LINE); if (!m) return line;
  let rest = m[4].replace(/ ?(✅|❌)️? ?\d{4}-\d{2}-\d{2}/gu, '').replace(/\s+$/, '');
  if (st === 'done') rest += ' ✅ ' + localDate();
  if (st === 'cancelled') rest += ' ❌ ' + localDate();
  return `${m[1]}${m[2]} [${STATUS[st].c}] ${rest}`;
}
// Details: kind is 'pri' or a date key (due, sched, start). An empty value removes it.
function lineWithMeta(line, kind, value) {
  const m = line.match(TASK_LINE); if (!m) return line;
  const sign = kind === 'pri' ? null : SIGN[kind];
  let rest = m[4].replace(T_META, (x, pe, s) => ((kind === 'pri' ? pe : s === sign) ? '\u0000' : x)).replace(/ ?\u0000/g, '').replace(/\s+$/, '');
  if (value) {
    const add = kind === 'pri' ? value : `${sign} ${value}`;
    const stamp = rest.match(/ ?(✅|❌)️? ?\d{4}-\d{2}-\d{2}/u);
    rest = stamp ? rest.slice(0, stamp.index) + ' ' + add + rest.slice(stamp.index) : rest + ' ' + add;
  }
  return `${m[1]}${m[2]} [${m[3]}] ${rest.trim()}`;
}
// Apply fn(line) -> line to each task (found again by position and text, in case the note changed meanwhile).
function editTasks(list, fn) {
  // Tasks written in custom object entries are changed in their entry.
  const cx = list.filter(t => t.cx); if (cx.length) { cxEditTasks(cx, fn); list = list.filter(t => !t.cx); if (!list.length) return; }
  const byNote = new Map();
  for (const t of list) { if (!byNote.has(t.path)) byNote.set(t.path, []); byNote.get(t.path).push(t); }
  let missed = 0;
  for (const [p, ts] of byNote) {
    const n = notes.get(p); if (!n) { missed += ts.length; continue; }
    const lines = n.body.split('\n');
    for (const t of ts) {
      let ln = lines[t.line] === t.raw ? t.line : lines.indexOf(t.raw);
      if (ln < 0) { missed++; continue; }
      lines[ln] = fn(lines[ln], t);
    }
    const body = lines.join('\n');
    if (body !== n.body) { n.body = body; touch(p); repaintNote(p, null); }
  }
  invalidate(); renderSide(); renderMargin(); renderStat(); repaintTasks();
  if (missed) toast(`${missed === 1 ? 'A task' : missed + ' tasks'} changed in the meantime, so ${missed === 1 ? 'it was' : 'they were'} left alone.`);
}
const setTaskStatus = (list, st) => editTasks(list, l => lineWithStatus(l, st));
const setTaskMeta = (list, kind, v) => editTasks(list, l => lineWithMeta(l, kind, v));
// Ticking the box: open tasks get done, done and cancelled ones open again.
const toggleDone = list => { const open = list.some(isOpenT); setTaskStatus(list, open ? 'done' : 'todo'); };

// Add a task to today's note. "!high", "due:fri" and "@tomorrow" are understood in the text.
function addTask(text, extra = {}) {
  let pri = extra.pri || '', due = extra.due || '';
  text = text.replace(/(^|\s)!(urgent|high|med(?:ium)?|low|lowest|!!!|!!|!)(?=\s|$)/gi, (x, sp, w) => {
    w = w.toLowerCase(); pri = ({ urgent: '🔺', '!!!': '🔺', high: '⏫', '!!': '⏫', med: '🔼', medium: '🔼', '!': '🔼', low: '🔽', lowest: '⏬' })[w] || pri; return sp;
  }).replace(/(^|\s)(?:due:|@)(\S+)(?=\s|$)/gi, (x, sp, w) => { const d = parseWhen(w); if (d) { due = d; return sp; } return x; }).replace(/\s{2,}/g, ' ').trim();
  if (!text) return false;
  for (const add of extra.append || []) if (!text.toLowerCase().includes(add.toLowerCase())) text += ' ' + add;
  const p = dailyPath(localDate()); ensureDaily(p);
  const n = notes.get(p), body = n.body.replace(/\s+$/, '');
  const last = body.split('\n').pop() || '';
  const line = `- [ ] ${text}${pri ? ' ' + pri : ''}${due ? ' 📅 ' + due : ''}`;
  n.body = (body ? body + (/^\s*[-*+]\s/.test(last) ? '\n' : '\n\n') : '') + line + '\n';
  touch(p); invalidate(); repaintNote(p, null); renderSide(); renderCal?.(); repaintTasks();
  return true;
}

// Open the note a task lives in and put the cursor on it.
function openTask(t, opts = {}) {
  open(t.path, opts);
  const Q = P;
  setTimeout(() => {
    if (t.cx) { const box = Q.obj.querySelector(`.cxlive[data-ed="${CSS.escape(t.cx.key)}"]`), el = box?.querySelectorAll('ul[data-type=taskList] > li')[t.ord]; (el || box)?.scrollIntoView({ block: 'center' }); return; }
    if (Q.rich && mode === 'live') Q.rich.jumpToTask(t.ord);
    else { const el = (mode === 'read' || mode === 'split' ? Q.view : null)?.querySelectorAll('input[type=checkbox]')[t.ord]; el?.closest('li')?.scrollIntoView({ block: 'center' }); }
  }, 60);
}

// ---------- the view: filters, grouping, sorting ----------
const VIEWS = [
  { id: 'active', t: 'Active', d: 'Everything not done yet', cfg: { status: ['todo', 'doing'], group: 'due', sort: 'smart' } },
  { id: 'today', t: 'Today', d: 'Late, due today, or started', cfg: { status: ['todo', 'doing'], when: 'today', group: 'priority', sort: 'smart' } },
  { id: 'upcoming', t: 'Upcoming', d: 'Due in the next 14 days', cfg: { status: ['todo', 'doing'], when: 'next14', group: 'day', sort: 'due' } },
  { id: 'nodate', t: 'No date', d: 'Open tasks with no due date', cfg: { status: ['todo', 'doing'], when: 'none', group: 'note', sort: 'priority' } },
  { id: 'done', t: 'Completed', d: 'Done and cancelled', cfg: { status: ['done', 'cancelled'], group: 'doneOn', sort: 'doneOn' } },
  { id: 'all', t: 'All', d: 'Every task', cfg: { status: [], group: 'status', sort: 'smart' } }
];
const BLANK_CFG = { status: ['todo', 'doing'], pri: [], when: '', people: [], tags: [], notes: '', q: '', group: 'due', sort: 'smart', desc: false, subtasks: true };
const GROUPS = [['none', 'No grouping'], ['due', 'Due date'], ['day', 'Day'], ['priority', 'Priority'], ['status', 'Status'], ['note', 'Note'], ['person', 'Person'], ['tag', 'Tag'], ['doneOn', 'Completed']];
const SORTS = [['smart', 'Smart'], ['due', 'Due date'], ['priority', 'Priority'], ['created', 'Created'], ['doneOn', 'Completed'], ['note', 'Note'], ['text', 'A to Z']];
const WHENS = [['', 'Any date'], ['late', 'Overdue'], ['today', 'Today and late'], ['next7', 'Next 7 days'], ['next14', 'Next 14 days'], ['dated', 'Has a date'], ['none', 'No date']];
let TV = null; // { view, cfg, saved: [{ id, t, cfg }], collapsed: {}, sel: Set }
function tasksState() {
  if (TV && TV.ws === WS) return TV;
  const s = LS.get(K('cortexui.tasks'), null) || {};
  TV = { ws: WS, view: s.view || 'active', cfg: { ...BLANK_CFG, ...(s.cfg || VIEWS[0].cfg) }, saved: [], collapsed: s.collapsed || {}, sel: new Set(), more: {}, focus: null, filters: !!s.filters };
  loadSavedViews();
  return TV;
}
function saveTasksState() { LS.set(K('cortexui.tasks'), { view: TV.view, cfg: TV.cfg, collapsed: TV.collapsed, filters: TV.filters }); }
async function loadSavedViews() {
  try {
    let v;
    if (api?.kind === 'server') { const r = await fetch(U('api/prefs?key=task-views'), { cache: 'no-store' }); if (r.ok) v = (await r.json()).value; }
    else v = LS.get(K('cortexui.taskViews'), null);
    if (Array.isArray(v)) { TV.saved = v; repaintTasks(); }
  } catch {}
}
async function storeSavedViews() {
  try {
    if (api?.kind === 'server') { const r = await fetch(U('api/prefs?key=task-views'), { method: 'PUT', headers: J, body: JSON.stringify(TV.saved) }); if (!r.ok) throw await fail(r); }
    else LS.set(K('cortexui.taskViews'), TV.saved);
  } catch (e) { toast('Could not save the view: ' + e.message); }
}

function matchWhen(t, w) {
  if (!w) return true;
  const today = localDate(), d = t.due || t.sched;
  if (w === 'none') return !t.due && !t.sched;
  if (w === 'dated') return !!d;
  if (w === 'late') return !!t.due && t.due < today && isOpenT(t);
  if (w === 'today') return (!!d && d <= today) || t.status === 'doing';
  if (w === 'next7') return !!d && d <= ymdAdd(7);
  if (w === 'next14') return !!d && d <= ymdAdd(14);
  return true;
}
function noteLabel(p) { return isDaily(p) || customId(p) ? labelOf(p) : nameOf(p); }
function filterTasks(cfg) {
  const words = cfg.q.toLowerCase().split(/\s+/).filter(Boolean);
  const tagQ = words.filter(w => w.startsWith('#') && w.length > 1).map(w => w.slice(1)), textQ = words.filter(w => !w.startsWith('#'));
  return allTasks().filter(t => {
    if (cfg.status.length && !cfg.status.includes(t.status)) return false;
    if (cfg.pri.length && !cfg.pri.includes(priByW(t.pri).k)) return false;
    if (!matchWhen(t, cfg.when)) return false;
    if (cfg.people.length && !cfg.people.some(id => t.people.includes(id))) return false;
    if (cfg.tags.length && !cfg.tags.some(g => t.tags.some(x => x === g || x.startsWith(g + '/')))) return false;
    if (cfg.notes && t.path !== cfg.notes) return false;
    if (!cfg.subtasks && t.parent) return false;
    if (tagQ.length && !tagQ.every(g => t.tags.some(x => x.startsWith(g)))) return false;
    if (textQ.length) {
      const hay = (t.text + ' ' + noteLabel(t.path) + ' ' + t.section + ' ' + t.people.map(id => people.get(id)?.name || '').join(' ')).toLowerCase();
      if (!textQ.every(w => hay.includes(w))) return false;
    }
    return true;
  });
}
const FAR = '9999-99-99';
function sortTasks(list, cfg) {
  const by = {
    smart: (a, b) => (b.status === 'doing') - (a.status === 'doing') || (isOpenT(b) - isOpenT(a)) || ((a.due || FAR) < localDate() ? 0 : 1) - ((b.due || FAR) < localDate() ? 0 : 1) || b.pri - a.pri || (a.due || a.sched || FAR).localeCompare(b.due || b.sched || FAR) || (a.created || FAR).localeCompare(b.created || FAR) || a.ord - b.ord,
    due: (a, b) => (a.due || a.sched || FAR).localeCompare(b.due || b.sched || FAR) || b.pri - a.pri,
    priority: (a, b) => b.pri - a.pri || (a.due || FAR).localeCompare(b.due || FAR),
    created: (a, b) => (a.created || FAR).localeCompare(b.created || FAR) || cmp(a.path, b.path) || a.ord - b.ord,
    doneOn: (a, b) => (b.doneOn || b.cancelledOn || '').localeCompare(a.doneOn || a.cancelledOn || '') || b.pri - a.pri,
    note: (a, b) => (isDaily(b.path) - isDaily(a.path)) || (isDaily(a.path) ? cmp(b.path, a.path) : cmp(a.path, b.path)) || a.ord - b.ord,
    text: (a, b) => cmp(a.text.replace(/\[\[|\]\]/g, ''), b.text.replace(/\[\[|\]\]/g, ''))
  }[cfg.sort] || (() => 0);
  const s = list.slice().sort(by);
  return cfg.desc ? s.reverse() : s;
}
function dueBucket(t) {
  const d = t.due || t.sched; if (!d) return ['6', 'No date'];
  const k = dayDiff(d);
  if (k < 0) return isOpenT(t) ? ['0', 'Overdue'] : ['1', 'Earlier'];
  if (k === 0) return ['2', 'Today'];
  if (k === 1) return ['3', 'Tomorrow'];
  if (k < 7) return ['4', 'Next 7 days'];
  return ['5', 'Later'];
}
function doneBucket(t) {
  const d = t.doneOn || t.cancelledOn; if (!d) return ['~', 'No completion date'];
  const k = -dayDiff(d);
  if (k <= 0) return ['0', 'Today'];
  if (k === 1) return ['1', 'Yesterday'];
  if (k < 7) return ['2', 'Last 7 days'];
  const dt = parseYmd(d);
  return ['3' + (9999 - dt.getFullYear()) + String(12 - dt.getMonth()).padStart(2, '0'), dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })];
}
// Returns [[key, label, tasks]] in display order.
function groupTasks(list, g) {
  if (g === 'none') return [['', '', list]];
  const map = new Map(), put = (k, label, t) => { if (!map.has(k)) map.set(k, [k, label, []]); map.get(k)[2].push(t); };
  for (const t of list) {
    if (g === 'due') { const [k, l] = dueBucket(t); put(k, l, t); }
    else if (g === 'day') { const d = t.due || t.sched; d ? put(d < localDate() && isOpenT(t) ? '0' : 'd' + d, d < localDate() && isOpenT(t) ? 'Overdue' : dueLabel(d) + (Math.abs(dayDiff(d)) > 1 ? ` · ${parseYmd(d).toLocaleDateString(undefined, { weekday: 'short' })}` : ''), t) : put('~', 'No date', t); }
    else if (g === 'priority') { const p = priByW(t.pri); put(String(9 - p.w), p.t, t); }
    else if (g === 'status') { const o = ['doing', 'todo', 'done', 'cancelled'].indexOf(t.status); put(String(o), STATUS[t.status].t, t); }
    else if (g === 'note') put((isDaily(t.path) ? '0' + (99999999 - +t.path.slice(6).replace(/-/g, '')) : '1' + t.path.toLowerCase()), isDaily(t.path) ? longDate(dayOf(t.path)) : t.path, t);
    else if (g === 'person') { if (!t.people.length) put('~', 'No one', t); for (const id of t.people) put('p' + (people.get(id)?.name || id).toLowerCase(), people.get(id)?.name || 'Someone', t); }
    else if (g === 'tag') { if (!t.tags.length) put('~', 'No tag', t); for (const x of t.tags) put('t' + x, '#' + x, t); }
    else if (g === 'doneOn') { const [k, l] = isOpenT(t) ? ['!', 'Not done yet'] : doneBucket(t); put(k, l, t); }
  }
  return [...map.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

// ---------- drawing ----------
function inlineMd(src) {
  const I = getIdx();
  const html = src.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    .replace(WL, (m, bang, t, h, alias) => { t = t.trim(); const r = I.res(t); return `<a href="#" class="wl${r ? '' : ' new'}${objCls(r) ? ' ' + objCls(r) : ''}" data-t="${esc(t)}">${esc(wlText(r, t, alias))}</a>`; })
    .replace(TAG, (m, sp, tg) => `${sp}<a href="#" class="tag" data-tag="${esc(tg)}">#${esc(tg)}</a>`);
  const out = window.marked ? marked.parseInline(html) : html;
  return window.DOMPurify ? DOMPurify.sanitize(out) : out;
}
function dueChip(t) {
  const d = t.due || t.sched; if (!d) return `<button class="tchip tdue empty" data-act="due" title="Set a due date">📅</button>`;
  const k = dayDiff(d), cls = isOpenT(t) ? (k < 0 ? ' late' : k === 0 ? ' now' : k <= 2 ? ' tsoon' : '') : '';
  return `<button class="tchip tdue${cls}" data-act="due" title="${t.due ? 'Due' : 'Scheduled'} ${esc(d)}">${t.due ? '' : '⏳ '}${esc(dueLabel(d))}${isOpenT(t) && k < -1 ? ` <small>${-k}d late</small>` : ''}</button>`;
}
function taskRow(t, TVs) {
  const p = priByW(t.pri), sel = TVs.sel.has(t.id);
  const ppl = t.people.map(id => people.get(id)).filter(Boolean);
  const done = t.doneOn || t.cancelledOn;
  return `<div class="trow s-${t.status}${sel ? ' sel' : ''}${t.parent ? ' tsubrow' : ''}" data-id="${esc(t.id)}" role="row" tabindex="-1">`
    + `<button class="tbox" data-act="toggle" role="checkbox" aria-checked="${t.status === 'done'}" title="${t.status === 'done' ? 'Open again' : 'Mark done'} (Space)"></button>`
    + `<button class="tpri p${p.w}" data-act="pri" title="${esc(p.t)}">${p.w === 2 ? '' : p.e}</button>`
    + `<div class="ttext md">${inlineMd(t.text)}${t.sub ? ` <span class="tsubc" title="Subtasks done">${t.subDone}/${t.sub}</span>` : ''}${t.parent ? `<span class="tparent">↳ ${esc(t.parent.text.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').slice(0, 60))}</span>` : ''}</div>`
    + `<div class="tmeta">`
    + (ppl.length ? `<span class="tppl">${ppl.slice(0, 3).map(o => `<button class="tav" data-person="${esc(o.id)}" title="${esc(o.name)}">${avatar(o, 'xs')}</button>`).join('')}</span>` : '')
    + (done && !isOpenT(t) ? `<span class="tchip tdone" title="${t.status === 'done' ? 'Done' : 'Cancelled'} ${esc(done)}">${t.status === 'done' ? '✓' : '✕'} ${esc(dueLabel(done))}</span>` : dueChip(t))
    + `<button class="tsrc" data-act="open" title="Open ${esc(t.path)}${t.section ? ' › ' + esc(t.section) : ''}">${isDaily(t.path) ? '<svg><use href="#i-cal"/></svg>' : t.cx ? cxIcon(cxOf(customs.get(t.cx.id)), 'xs') : '<svg><use href="#i-page"/></svg>'}<span>${esc(noteLabel(t.path))}</span></button>`
    + `<button class="tmore" data-act="more" title="More" aria-label="More actions"><svg><use href="#i-more"/></svg></button>`
    + `</div></div>`;
}
const LIMIT = 150;
function renderTasks(Q) {
  const S = tasksState(), c = S.cfg;
  let root = Q.obj.querySelector(':scope > .tasks');
  if (!root) {
    Q.obj.innerHTML = `<div class="tasks">
      <div class="ohead"><div class="otitle"><h1>Tasks</h1><p class="sub tsum"></p></div></div>
      <div class="tstats"></div>
      <nav class="tviews" aria-label="Views"></nav>
      <div class="tbar">
        <label class="tsearch"><svg><use href="#i-find"/></svg><input type="search" class="tq" placeholder="Search tasks, notes, people, #tags" aria-label="Search tasks"></label>
        <button class="tbtn tfilt" data-act="filters"></button>
        <label class="tsel">Group <select class="tgroup">${GROUPS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
        <label class="tsel">Sort <select class="tsort">${SORTS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
        <button class="tbtn tdir" data-act="dir" title="Reverse order"></button>
        <button class="tbtn tsave" data-act="save" title="Save these filters as a view">Save view</button>
      </div>
      <div class="tfilters"></div>
      <form class="tadd"><span class="tbox ghost"></span><input class="taddq" placeholder="Add a task to today's note. Try: Call the plumber !high due:fri" aria-label="New task"><button class="primary" type="submit">Add</button></form>
      <div class="tbulk" hidden></div>
      <div class="tlist" role="grid" aria-label="Tasks"></div>
    </div>`;
    root = Q.obj.querySelector('.tasks');
  }
  const q = root.querySelector('.tq'); if (document.activeElement !== q && q.value !== c.q) q.value = c.q;
  root.querySelector('.tgroup').value = c.group; root.querySelector('.tsort').value = c.sort;
  root.querySelector('.tdir').textContent = c.desc ? '↑' : '↓';
  const nf = c.pri.length + (c.when ? 1 : 0) + c.people.length + c.tags.length + (c.notes ? 1 : 0) + (!c.subtasks ? 1 : 0);
  const sf = VIEWS.find(v => v.id === S.view)?.cfg.status;
  root.querySelector('.tfilt').innerHTML = `Filters${nf ? ` <b>${nf}</b>` : ''}`;
  root.querySelector('.tfilt').classList.toggle('on', S.filters);

  // Summary counts; each one is a shortcut to that list.
  const all = allTasks(), today = localDate();
  let open = 0, late = 0, due0 = 0, doing = 0, doneWk = 0;
  for (const t of all) {
    if (isOpenT(t)) { open++; if (t.due && t.due < today) late++; if ((t.due || t.sched) === today) due0++; if (t.status === 'doing') doing++; }
    else if (t.status === 'done' && t.doneOn && dayDiff(t.doneOn) > -7) doneWk++;
  }
  root.querySelector('.tsum').textContent = all.length ? `${open} open of ${all.length} in this workspace` : 'No tasks yet';
  root.querySelector('.tstats').innerHTML = [['late', late, 'Overdue', 'late'], ['due0', due0, 'Due today', 'now'], ['doing', doing, 'In progress', 'doing'], ['open', open, 'Open', ''], ['doneWk', doneWk, 'Done this week', 'ok']]
    .map(([k, n, l, cl]) => `<button class="tstat ${cl}" data-stat="${k}"><b>${n}</b><span>${l}</span></button>`).join('');

  root.querySelector('.tviews').innerHTML = VIEWS.map(v => `<button class="tview${S.view === v.id ? ' on' : ''}" data-view="${v.id}" title="${esc(v.d)}">${esc(v.t)}</button>`).join('')
    + S.saved.map(v => `<button class="tview saved${S.view === v.id ? ' on' : ''}" data-view="${esc(v.id)}" title="Saved view. Right-click to rename or delete.">${esc(v.t)}</button>`).join('')
    + (S.view === 'custom' ? '<button class="tview on" data-view="custom">Custom</button>' : '');

  const fl = root.querySelector('.tfilters'); fl.hidden = !S.filters;
  if (S.filters) {
    const tagCounts = new Map(), pplCounts = new Map(), noteCounts = new Map();
    for (const t of all) { for (const g of t.tags) tagCounts.set(g, (tagCounts.get(g) || 0) + 1); for (const id of t.people) pplCounts.set(id, (pplCounts.get(id) || 0) + 1); noteCounts.set(t.path, (noteCounts.get(t.path) || 0) + 1); }
    const chip = (grp, v, label, on) => `<button class="fchip${on ? ' on' : ''}" data-f="${grp}" data-v="${esc(v)}">${label}</button>`;
    fl.innerHTML = `<div class="frow"><span>Status</span>${Object.entries(STATUS).map(([k, s]) => chip('status', k, s.t, c.status.includes(k))).join('')}</div>`
      + `<div class="frow"><span>Priority</span>${PRI.map(p => chip('pri', p.k, (p.e ? p.e + ' ' : '') + p.t, c.pri.includes(p.k))).join('')}</div>`
      + `<div class="frow"><span>When</span>${WHENS.map(([k, t]) => chip('when', k, t, c.when === k)).join('')}</div>`
      + `<div class="frow"><span>People</span>${[...pplCounts].filter(([id]) => people.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([id, n]) => chip('people', id, `${esc(people.get(id).name)} <small>${n}</small>`, c.people.includes(id))).join('') || '<em>Link someone in a task with [[their name]].</em>'}</div>`
      + `<div class="frow"><span>Tags</span>${[...tagCounts].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([g, n]) => chip('tags', g, `#${esc(g)} <small>${n}</small>`, c.tags.includes(g))).join('') || '<em>Add #tags to tasks to filter by them.</em>'}</div>`
      + `<div class="frow"><span>Note</span><select class="fnote"><option value="">Any note</option>${[...noteCounts].sort((a, b) => (isDaily(b[0]) - isDaily(a[0])) || (isDaily(a[0]) ? cmp(b[0], a[0]) : cmp(a[0], b[0]))).map(([p, n]) => `<option value="${esc(p)}"${c.notes === p ? ' selected' : ''}>${esc(isDaily(p) ? longDate(dayOf(p)) : p)} (${n})</option>`).join('')}</select>`
      + `<label class="fsub"><input type="checkbox" class="fsubt"${c.subtasks ? ' checked' : ''}> Show subtasks</label><button class="tbtn freset" data-act="reset">Clear filters</button></div>`;
  }

  const list = sortTasks(filterTasks(c), c), groups = groupTasks(list, c.group);
  // Forget selected tasks that are no longer shown.
  const shown = new Set(list.map(t => t.id)); for (const id of [...S.sel]) if (!shown.has(id)) S.sel.delete(id);
  S.shown = list; S.byId = new Map(all.map(t => [t.id, t]));
  const L = root.querySelector('.tlist'), top = Q.obj.scrollTop;
  if (!list.length) {
    const any = all.length;
    L.innerHTML = `<div class="oempty tnone"><svg class="big"><use href="#i-check"/></svg><p>${any ? (c.q || nf ? 'No tasks match these filters.' : S.view === 'done' ? 'Nothing completed yet.' : 'Nothing here. Nice.') : 'Tasks you write in any note show up here. Type <b>[ ]</b> at the start of a line, or <b>/task</b>, and add details with <b>/due</b> or <b>/priority</b>.'}</p>${c.q || nf ? '<button class="primary" data-act="reset">Clear search and filters</button>' : ''}</div>`;
  } else {
    L.innerHTML = groups.map(([k, label, ts]) => {
      const gk = c.group + ':' + k, closed = c.group !== 'none' && S.collapsed[gk], lim = S.more[gk] || LIMIT;
      const rows = closed ? '' : ts.slice(0, lim).map(t => taskRow(t, S)).join('') + (ts.length > lim ? `<button class="tmorebtn" data-more="${esc(gk)}">Show ${Math.min(ts.length - lim, 500)} more of ${ts.length - lim}</button>` : '');
      return (c.group === 'none' ? '' : `<div class="tgh${closed ? ' closed' : ''}${k === '0' && (c.group === 'due' || c.group === 'day') ? ' late' : ''}" data-g="${esc(gk)}"><button class="tgt"><svg><use href="#i-chev"/></svg>${esc(label)}</button><small>${ts.length}</small></div>`) + `<div class="tg">${rows}</div>`;
    }).join('') + `<p class="tfoot">${list.length} ${list.length === 1 ? 'task' : 'tasks'}${S.view === 'active' && !c.q && !nf ? '. Completed tasks are under Completed, and search works there too.' : ''}</p>`;
  }
  Q.obj.scrollTop = top;
  paintBulk(Q);
  if (S.focus) Q.obj.querySelector(`.trow[data-id="${CSS.escape(S.focus)}"]`)?.classList.add('kfocus');
}
function paintBulk(Q) {
  const S = TV, b = Q.obj.querySelector('.tbulk'); if (!b) return;
  b.hidden = !S.sel.size;
  if (!S.sel.size) return;
  b.innerHTML = `<b>${S.sel.size} selected</b><button data-bulk="done">Done</button><button data-bulk="doing">In progress</button><button data-bulk="todo">Reopen</button><button data-bulk="cancelled">Cancel</button><button data-bulk="pri">Priority…</button><button data-bulk="due">Due…</button><button data-bulk="all">Select all ${S.shown?.length || ''}</button><button data-bulk="none">Clear</button>`;
}
const repaintTasks = debounce(() => { for (const Q of panes) { if (Q.active === '@tasks') renderTasks(Q); else if (Q.active === '@daily') renderDaily(Q); else if ((personId(Q.active) || placeId(Q.active) || linkId(Q.active)) && !Q.edit && Q.obj.querySelector('.ptasks')) paintPane(Q); } renderObjList(); }, 80);

// ---------- popups ----------
let tpop = null;
function closeTpop() { tpop?.remove(); tpop = null; }
function showTpop(anchor, items, done) {
  closeTpop();
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor;
  const el = document.createElement('div'); el.className = 'slashmenu tkpop'; el.setAttribute('role', 'menu');
  el.innerHTML = items.map(it => (it === '-' ? '<hr>' : `<button type="button" class="sopt" data-v="${esc(it[0])}" role="menuitem"><b>${esc(it[1])}</b>${it[2] ? `<small>${esc(it[2])}</small>` : ''}</button>`)).join('');
  document.body.append(el); tpop = el;
  el.style.left = Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8)) + 'px';
  el.style.top = (r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 4) : r.bottom + 4) + 'px';
  el.addEventListener('mousedown', e => e.preventDefault());
  el.addEventListener('click', e => { const b = e.target.closest('.sopt'); if (!b) return; closeTpop(); done(b.dataset.v, r); });
  el.querySelector('.sopt')?.focus({ preventScroll: true });
  el.addEventListener('keydown', e => {
    const bs = [...el.querySelectorAll('.sopt')], i = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]?.focus(); }
    if (e.key === 'Escape') { e.stopPropagation(); closeTpop(); }
  });
}
document.addEventListener('mousedown', e => { if (tpop && !tpop.contains(e.target)) closeTpop(); }, true);
function pickDate(r, cur, done) {
  const wd = k => new Date(Date.now() + k * 864e5).toLocaleDateString(undefined, { weekday: 'short' });
  showTpop(r, [['0', 'Today', wd(0)], ['1', 'Tomorrow', wd(1)], ['nw', 'Next week', 'Monday'], ['7', 'In a week', wd(7)], ['pick', 'Pick a date…', cur || ''], '-', ['', 'No date', '']], v => {
    if (v === 'nw') return done(nextMonday());
    if (v !== 'pick') return done(v === '' ? '' : ymdAdd(+v));
    const i = document.createElement('input'); i.type = 'date'; i.value = cur || localDate();
    i.style.cssText = `position:fixed;left:${r.left}px;top:${r.bottom}px;width:1px;height:1px;opacity:0;border:0;padding:0`;
    document.body.append(i);
    i.addEventListener('change', () => { if (i.value) done(i.value); i.remove(); });
    i.addEventListener('blur', () => setTimeout(() => i.remove(), 300));
    i.focus(); try { i.showPicker(); } catch { i.style.cssText += ';width:auto;height:auto;opacity:1;z-index:99'; }
  });
}
const pickPri = (r, done) => showTpop(r, PRI.map(p => [p.e || 'none', (p.e ? p.e + ' ' : '') + p.t, '']), v => done(v === 'none' ? '' : v));

// ---------- events ----------
function selectedOr(t) { return TV.sel.size && TV.sel.has(t.id) ? [...TV.sel].map(id => TV.byId.get(id)).filter(Boolean) : [t]; }
function taskMenu(t, r) {
  const items = [['open', 'Open in its note', noteLabel(t.path)], ['tab', 'Open in a new tab', ''], ['split', 'Open in split view', ''], '-'];
  if (t.status !== 'doing') items.push(['doing', 'Mark in progress', '']);
  if (t.status !== 'done') items.push(['done', 'Mark done', 'Space']);
  if (!isOpenT(t)) items.push(['todo', 'Open again', '']);
  if (t.status !== 'cancelled') items.push(['cancelled', 'Cancel', 'Keeps it, crossed out']);
  items.push('-', ['pri', 'Priority…', priByW(t.pri).t], ['due', 'Due date…', t.due || ''], ['sched', 'Scheduled for…', t.sched || '']);
  showTpop(r, items, v => {
    const ts = selectedOr(t);
    if (v === 'open') return openTask(t);
    if (v === 'tab') return openTask(t, { newTab: true });
    if (v === 'split') return openTask(t, { split: true });
    if (STATUS[v]) return setTaskStatus(ts, v);
    if (v === 'pri') return pickPri(r, e => setTaskMeta(ts, 'pri', e));
    if (v === 'due' || v === 'sched') return pickDate(r, t[v], d => setTaskMeta(ts, v, d));
  });
}
function applyView(id) {
  const S = TV, v = VIEWS.find(x => x.id === id) || S.saved.find(x => x.id === id);
  if (!v) return;
  S.view = id; S.cfg = { ...BLANK_CFG, ...JSON.parse(JSON.stringify(v.cfg)) }; S.sel.clear(); S.more = {};
  saveTasksState(); repaintTasks();
}
function cfgChanged() { const S = TV; if (!S.saved.some(v => v.id === S.view)) S.view = VIEWS.some(v => v.id === S.view && JSON.stringify({ ...BLANK_CFG, ...v.cfg }) === JSON.stringify(S.cfg)) ? S.view : 'custom'; S.more = {}; saveTasksState(); repaintTasks(); }
function wireTasks(Q) {
  const box = Q.obj, onT = () => Q.active === '@tasks', on = () => Q.active === '@tasks' || Q.active === '@daily' || ((personId(Q.active) || placeId(Q.active) || linkId(Q.active)) && !Q.edit);
  let lastClick = null;
  box.addEventListener('click', e => {
    if (!on()) return;
    const S = tasksState(), t0 = e.target;
    if (t0.closest('a.wl, a.tag')) return; // links: handled by the object page click handler
    const plt = t0.closest('[data-pltasks]'); if (plt) { open('@tasks'); applyView('active'); S.cfg.q = (plt.dataset.pltasks[0] === '@' ? labelOf(plt.dataset.pltasks) : places.get(plt.dataset.pltasks)?.name) || ''; S.cfg.group = 'due'; return cfgChanged(); }
    const dp = t0.closest('[data-dprio]'); if (dp && dp.dataset.dprio === 'today') { open('@tasks'); applyView('today'); return cfgChanged(); }
    if (dp) { open('@tasks'); applyView('active'); S.cfg.pri = PRI.filter(p => p.w !== 2).map(p => p.k); S.cfg.group = 'priority'; return cfgChanged(); }
    const pt = t0.closest('[data-ptasks]'); if (pt) { open('@tasks'); applyView('active'); S.cfg.people = [pt.dataset.ptasks]; S.cfg.group = 'due'; return cfgChanged(); }
    if (Q.active !== '@tasks' && !t0.closest('.ptasks')) return;
    const av = t0.closest('[data-person]'); if (av) return open(personPath(av.dataset.person), e.ctrlKey || e.metaKey ? { newTab: true } : {});
    const st = t0.closest('[data-stat]');
    if (st) {
      const k = st.dataset.stat;
      if (k === 'doneWk') applyView('done');
      else { applyView(k === 'late' || k === 'due0' ? 'today' : 'active'); if (k === 'late') S.cfg.when = 'late'; if (k === 'doing') S.cfg.status = ['doing']; if (k !== 'open' && k !== 'due0') cfgChanged(); }
      return;
    }
    const v = t0.closest('[data-view]'); if (v) return v.dataset.view === 'custom' ? null : applyView(v.dataset.view);
    const f = t0.closest('[data-f]');
    if (f) {
      const g = f.dataset.f, val = f.dataset.v, c = S.cfg;
      if (g === 'when') c.when = c.when === val ? '' : val;
      else { const a = c[g]; const i = a.indexOf(val); if (i >= 0) a.splice(i, 1); else a.push(val); }
      return cfgChanged();
    }
    const gh = t0.closest('.tgh'); if (gh) { S.collapsed[gh.dataset.g] = !S.collapsed[gh.dataset.g]; saveTasksState(); return repaintTasks(); }
    const mb = t0.closest('[data-more]'); if (mb) { S.more[mb.dataset.more] = (S.more[mb.dataset.more] || LIMIT) + 500; return repaintTasks(); }
    const bb = t0.closest('[data-bulk]');
    if (bb) {
      const k = bb.dataset.bulk, ts = [...S.sel].map(id => S.byId.get(id)).filter(Boolean);
      if (k === 'none') { S.sel.clear(); return repaintTasks(); }
      if (k === 'all') { for (const t of S.shown) S.sel.add(t.id); return repaintTasks(); }
      if (STATUS[k]) { setTaskStatus(ts, k); S.sel.clear(); return; }
      if (k === 'pri') return pickPri(bb, p => setTaskMeta(ts, 'pri', p));
      if (k === 'due') return pickDate(bb, '', d => setTaskMeta(ts, 'due', d));
      return;
    }
    const act = t0.closest('[data-act]')?.dataset.act;
    if (act === 'filters') { S.filters = !S.filters; saveTasksState(); return repaintTasks(); }
    if (act === 'dir') { S.cfg.desc = !S.cfg.desc; return cfgChanged(); }
    if (act === 'reset') { const keep = { group: S.cfg.group, sort: S.cfg.sort, desc: S.cfg.desc }; S.cfg = { ...BLANK_CFG, ...(VIEWS.find(x => x.id === S.view)?.cfg || {}), ...keep, q: '', pri: [], people: [], tags: [], notes: '', subtasks: true }; if (!VIEWS.some(x => x.id === S.view)) S.cfg.status = ['todo', 'doing']; return cfgChanged(); }
    if (act === 'save') return saveViewAs();
    const row = t0.closest('.trow'); if (!row) return;
    const t = S.byId.get(row.dataset.id); if (!t) return;
    S.focus = t.id;
    if (act === 'toggle') return toggleDone(selectedOr(t));
    if (act === 'open') return openTask(t, e.ctrlKey || e.metaKey ? { newTab: true } : {});
    if (act === 'pri') return pickPri(t0.closest('button'), p => setTaskMeta(selectedOr(t), 'pri', p));
    if (act === 'due') return pickDate(t0.closest('button'), t.due, d => setTaskMeta(selectedOr(t), t.due || !t.sched ? 'due' : 'sched', d));
    if (act === 'more') return taskMenu(t, t0.closest('button'));
    // A click on the row selects it: Ctrl/⌘ adds to the selection, Shift selects a range.
    if (e.shiftKey && lastClick) {
      const ids = S.shown.map(x => x.id), a = ids.indexOf(lastClick), b = ids.indexOf(t.id);
      if (a >= 0 && b >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) S.sel.add(ids[i]);
    } else if (e.ctrlKey || e.metaKey) { S.sel.has(t.id) ? S.sel.delete(t.id) : S.sel.add(t.id); }
    else { const only = S.sel.size === 1 && S.sel.has(t.id); S.sel.clear(); if (!only) S.sel.add(t.id); }
    lastClick = t.id;
    box.querySelectorAll('.trow').forEach(r => { r.classList.toggle('sel', S.sel.has(r.dataset.id)); r.classList.toggle('kfocus', r.dataset.id === S.focus); });
    paintBulk(Q);
  });
  box.addEventListener('dblclick', e => { if (!onT()) return; const row = e.target.closest('.trow'); if (row && !e.target.closest('button,a')) { const t = TV.byId.get(row.dataset.id); if (t) openTask(t); } });
  box.addEventListener('contextmenu', e => {
    if (!on()) return;
    const sv = e.target.closest('.tview.saved');
    if (sv) { e.preventDefault(); return savedViewMenu(sv); }
    const row = e.target.closest('.trow'); if (!row || e.target.closest('a')) return;
    e.preventDefault(); const t = TV.byId.get(row.dataset.id); if (t) taskMenu(t, { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY });
  });
  box.addEventListener('input', e => {
    if (!onT()) return;
    if (e.target.classList.contains('tq')) { TV.cfg.q = e.target.value; searchLater(); }
  });
  const searchLater = debounce(() => cfgChanged(), 150);
  box.addEventListener('change', e => {
    if (!onT()) return;
    const t = e.target, c = TV.cfg;
    if (t.classList.contains('tgroup')) { c.group = t.value; cfgChanged(); }
    if (t.classList.contains('tsort')) { c.sort = t.value; cfgChanged(); }
    if (t.classList.contains('fnote')) { c.notes = t.value; cfgChanged(); }
    if (t.classList.contains('fsubt')) { c.subtasks = t.checked; cfgChanged(); }
  });
  box.addEventListener('submit', e => {
    if (!onT() || !e.target.classList.contains('tadd')) return;
    e.preventDefault(); e.stopPropagation();
    const i = e.target.querySelector('.taddq'), c = TV.cfg;
    // In a list filtered to a person or tag, the new task gets that person or tag too.
    const append = [...c.people.map(id => people.get(id) && `[[${people.get(id).name}]]`).filter(Boolean), ...c.tags.map(g => '#' + g)];
    if (addTask(i.value, { append })) { i.value = ''; toast("Added to today's note."); }
  }, true);
  box.addEventListener('keydown', e => {
    if (!onT()) return;
    const t = e.target;
    if (t.classList.contains('tq') && e.key === 'Escape') { t.value = ''; TV.cfg.q = ''; cfgChanged(); return; }
    if (t.closest('input, select, textarea')) return;
    const S = TV, ids = (S.shown || []).map(x => x.id); if (!ids.length) return;
    let i = ids.indexOf(S.focus);
    const mv = k => { i = Math.max(0, Math.min(ids.length - 1, (i < 0 ? -1 : i) + k)); S.focus = ids[i]; box.querySelectorAll('.trow.kfocus').forEach(r => r.classList.remove('kfocus')); const r = box.querySelector(`.trow[data-id="${CSS.escape(S.focus)}"]`); r?.classList.add('kfocus'); r?.scrollIntoView({ block: 'nearest' }); r?.focus({ preventScroll: true }); };
    const cur = S.byId.get(S.focus);
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); mv(1); }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); mv(-1); }
    else if (cur && (e.key === ' ' || e.key === 'x')) { e.preventDefault(); toggleDone(selectedOr(cur)); }
    else if (cur && e.key === 'Enter') { e.preventDefault(); openTask(cur); }
    else if (cur && e.key === 's') { e.preventDefault(); setTaskStatus(selectedOr(cur), cur.status === 'doing' ? 'todo' : 'doing'); }
    else if (cur && /^[1-5]$/.test(e.key)) { e.preventDefault(); setTaskMeta(selectedOr(cur), 'pri', ['🔺', '⏫', '🔼', '🔽', '⏬'][+e.key - 1]); }
    else if (cur && e.key === '0') { e.preventDefault(); setTaskMeta(selectedOr(cur), 'pri', ''); }
    else if (e.key === 'Escape' && S.sel.size) { S.sel.clear(); repaintTasks(); }
    else if (e.key === '/' ) { e.preventDefault(); box.querySelector('.tq')?.focus(); }
  });
}
// On a person's page: their open tasks, and a way to see all of them on the Tasks page.
// On a place's page: the open tasks that link to it.
function placeTasks(o, me = placePath(o.id)) {
  const ts = sortTasks(allTasks().filter(t => isOpenT(t) && t.links.includes(me)), { sort: 'smart' });
  if (!ts.length) return '';
  const S = tasksState(); S.byId = S.byId || new Map(); for (const t of ts) S.byId.set(t.id, t);
  return `<section class="ptasks"><h2>Open tasks <span>${ts.length}</span></h2><div class="tlist">${ts.slice(0, 8).map(t => taskRow(t, { sel: new Set() })).join('')}</div><button class="tmorebtn" data-pltasks="${esc(me === placePath(o.id) ? o.id : me)}">${ts.length > 8 ? `See all ${ts.length} on the Tasks page` : 'Open in Tasks'}</button></section>`;
}
function personTasks(o) {
  const ts = sortTasks(allTasks().filter(t => isOpenT(t) && t.people.includes(o.id)), { sort: 'smart' });
  if (!ts.length) return '';
  const S = tasksState(); S.byId = S.byId || new Map(); for (const t of ts) S.byId.set(t.id, t);
  return `<section class="ptasks"><h2>Open tasks <span>${ts.length}</span></h2><div class="tlist">${ts.slice(0, 8).map(t => taskRow(t, { sel: new Set() })).join('')}</div>${ts.length > 8 ? `<button class="tmorebtn" data-ptasks="${esc(o.id)}">See all ${ts.length} on the Tasks page</button>` : `<button class="tmorebtn" data-ptasks="${esc(o.id)}">Open in Tasks</button>`}</section>`;
}
function saveViewAs() {
  const S = TV, cur = S.saved.find(v => v.id === S.view);
  const name = prompt(cur ? `Update “${cur.t}”, or type a new name to save a copy:` : 'Name this view:', cur ? cur.t : '');
  if (!name || !name.trim()) return;
  const same = S.saved.find(v => v.t.toLowerCase() === name.trim().toLowerCase());
  const cfg = JSON.parse(JSON.stringify({ ...S.cfg, q: S.cfg.q }));
  if (same) same.cfg = cfg; else S.saved.push({ id: 'v' + Date.now().toString(36), t: name.trim().slice(0, 40), cfg });
  S.view = (same || S.saved[S.saved.length - 1]).id;
  saveTasksState(); storeSavedViews(); repaintTasks();
}
function savedViewMenu(el) {
  const S = TV, v = S.saved.find(x => x.id === el.dataset.view); if (!v) return;
  showTpop(el, [['open', 'Open', ''], ['update', 'Save current filters here', ''], ['rename', 'Rename…', ''], ['left', 'Move left', ''], '-', ['delete', 'Delete view', '']], k => {
    const i = S.saved.indexOf(v);
    if (k === 'open') return applyView(v.id);
    if (k === 'update') v.cfg = JSON.parse(JSON.stringify(S.cfg));
    if (k === 'rename') { const n = prompt('Rename view:', v.t); if (!n || !n.trim()) return; v.t = n.trim().slice(0, 40); }
    if (k === 'left' && i > 0) S.saved.splice(i - 1, 0, ...S.saved.splice(i, 1));
    if (k === 'delete') { S.saved.splice(i, 1); if (S.view === v.id) S.view = 'custom'; }
    storeSavedViews(); repaintTasks();
  });
}

// ---------- changes from elsewhere (another tab, Obsidian, sync tools) ----------
function applyRemote(r) {
  const n = notes.get(r.path);
  if (n && n.body === r.body) { n.mtime = n.base = r.mtime; if (r.created) n.created = r.created; return false; }
  notes.set(r.path, { path: r.path, body: r.body, mtime: r.mtime, base: r.mtime, created: r.created || n?.created });
  return true;
}
function refreshOpen() {
  invalidate();
  if (lists.size) queueListSync(1000);
  if (cur && !exists(cur)) toast(`“${labelOf(cur)}” was deleted somewhere else.`);
  for (const Q of [...panes]) for (const p of [...Q.tabs]) if (!exists(p)) closeTab(Q, p);
  for (const Q of panes) {
    const n = notes.get(Q.active);
    if (n && Q.shown !== n.body) { if (Q.lv?.ta !== document.activeElement) Q.lv = null; if (!Q.lv) paintPane(Q); }
    // Object pages show backlinks, so they follow note changes too; a form being filled in is left alone.
    if (isObj(Q.active) && !Q.edit) paintPane(Q);
  }
  if (view === 'graph') buildGraph();
  for (const Q of panes) renderTabs(Q);
  focusPane(P, true);
}
// ---------- Areas and Atomic notes ----------
// An area is a part of life or work (Health, Home, Career, a long project). Anything can be filed under areas:
// days, pages and atomic notes keep theirs in noteAreas (the note-areas setting), objects in o.areas.
// An area's page gathers everything filed under it, and everything that links to it with [[its name]].
// Atomic notes are notes of one idea each, kept in the Atomic folder: the editor, links, backlinks and tasks all work
// in them as in any note.
//
// Helpers other features use (Convert to, menus):
//   createAtomic(text, { name, areas, source, open }) -> path of the new atomic note
//   createArea(name, extra) -> the saved area (or the one already called that)
//   setAreas(path, { add, remove }), areasOf(path) -> [area ids]   (path: any note path or object path like @person/<id>)
//   pickArea(anchorEl, { exclude, onPick(id) }) -> the find-or-create area box
function blankArea() { return { icon: '', color: 'leaf', description: '', archived: false }; }
function activeAreas() { return [...areas.values()].filter(o => !o.archived).sort((a, b) => cmp(a.name, b.name)); }
function sortedAreas() { return [...areas.values()].sort((a, b) => (a.archived - b.archived) || cmp(a.name, b.name)); }
function atomicPaths() { return [...notes.keys()].filter(p => isAtomic(p) && !isBlank(notes.get(p))); }
function areaIcon(o, cls = '') { return tIcon({ ...o, color: o.color || 'leaf' }, cls); }
// The object a path points at: { type, id, o }, or null for notes and lists of objects.
function objRef(p) {
  const pairs = [['person', personId], ['place', placeId], ['link', linkId], ['tracker', trackerId], ['list', listId], ['recipe', recipeId], ['movie', movieId], ['book', bookId], ['area', areaId], ['custom', customId]];
  for (const [type, get] of pairs) { const id = get(p); if (id && id !== 'new') return { type, id, o: objMap(type).get(id) }; }
  return null;
}
function areasOf(p) {
  const r = objRef(p);
  return ((r ? r.o?.areas : noteAreas[p]) || []).filter(id => areas.has(id));
}
// The name an atomic note gets: one line, without the characters a note name cannot hold. "/" would make a folder.
function atomicName(n) { return cleanPath(String(n || '').replace(/[\/\\]/g, '-').replace(/\s+/g, ' ')).slice(0, 120).trim(); }
// A title from the idea itself: its first line, or its first words when that line is long.
function atomicTitle(text) {
  const first = pageSnip(String(text || '').split('\n').find(l => l.trim()) || '').replace(/\s+/g, ' ').trim();
  if (first.length <= 80) return first;
  const cut = first.slice(0, 80), stop = cut.search(/[.!?;:](\s|$)/);
  return (stop > 20 ? cut.slice(0, stop) : cut.replace(/\s+\S*$/, '')) + (stop > 20 ? '' : '…');
}
async function createAtomic(text, { name, areas: ids = [], source, open: go = false, quiet = false } = {}) {
  text = String(text || '').replace(/\r\n?/g, '\n').trim();
  let title = atomicName(name || atomicTitle(text)) || 'Idea', body = text;
  // When the title is the idea's whole first line, the note keeps only what follows it.
  if (!name && text) { const lines = text.split('\n'), first = lines[0].trim(); if (atomicName(pageSnip(first)) === title) body = lines.slice(1).join('\n').trim(); }
  if (source && exists(source) && source !== ATOMIC + '/' + title) body += (body ? '\n\n' : '') + `From [[${getIdx().linkName(source)}]]`;
  const p = uniquePath(ATOMIC + '/' + title);
  notes.set(p, { path: p, body, mtime: 0, base: 0 }); invalidate(); schedule(p, 0);
  const add = (ids || []).filter(id => areas.has(id));
  if (add.length) await setAreas(p, { add });
  for (const R of panes) { R.rich?.refreshLinks(); if (R.active === '@atomics' || areaId(R.active)) paintPane(R); }
  renderSide();
  if (go) open(p);
  else if (!quiet) toast(`Added ${nameOf(p)} to Atomic notes.`, 'Open it', () => open(p));
  return p;
}
async function createArea(name, extra = {}) {
  name = String(name || '').trim();
  if (!name) { toast('Give the area a name.'); return null; }
  if (!okName(name)) { toast('A name cannot contain [ ] | # or ^.'); return null; }
  const same = [...areas.values()].find(o => o.name.toLowerCase() === name.toLowerCase());
  if (same) return same;
  let saved;
  try { saved = await api.saveObject({ ...blankArea(), ...extra, type: 'area', name }); } catch (e) { toast('Could not add the area: ' + e.message); return null; }
  areas.set(saved.id, saved); invalidate();
  for (const R of panes) R.rich?.refreshLinks();
  areasChanged(); return saved;
}
// File a note or object under areas, or take it out. Shown at once; the server's answer follows.
async function setAreas(p, { add = [], remove = [] } = {}) {
  const r = objRef(p), merge = l => [...new Set([...(l || []).filter(x => !remove.includes(x)), ...add])];
  if (r) { if (!r.o) return; r.o.areas = merge(r.o.areas); }
  else { noteAreas = { ...noteAreas }; const l = merge(noteAreas[p]); if (l.length) noteAreas[p] = l; else delete noteAreas[p]; LS.set(K('cortexui.noteareas'), noteAreas); }
  areasChanged();
  try {
    const res = await api.setAreas(r ? { id: r.id, add, remove } : { path: p, add, remove });
    // Only the areas (and the time of the change) are taken from the answer, so a quick edit elsewhere on the page stays.
    if (r && res?.id) { const o = objMap(r.type).get(r.id); if (o) { o.areas = res.areas || []; o.mtime = res.mtime; } }
  } catch (e) { toast('Could not change the areas: ' + e.message); if (!r) loadNoteAreas(); }
  areasChanged();
}
async function loadNoteAreas() {
  if (api?.kind !== 'server') return areasChanged();
  try {
    const r = await fetch(U('api/prefs?key=note-areas'), { cache: 'no-store' }); if (!r.ok) return;
    const v = (await r.json()).value || {};
    if (typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v) !== JSON.stringify(noteAreas)) { noteAreas = v; LS.set(K('cortexui.noteareas'), v); areasChanged(); }
  } catch {}
}
// Repaint what shows areas: the Areas row of each pane, area pages and the Atomic notes page.
function areasChanged() {
  for (const Q of panes) {
    if (Q.active === '@areas' || Q.active === '@atomics' || Q.active === '@favorites' || areaId(Q.active)) { if (!Q.edit) paintPane(Q); }
    else if ((recipeId(Q.active) || movieId(Q.active) || bookId(Q.active)) && !Q.edit) paintPane(Q);
    else if (isObj(Q.active) && !objRef(Q.active) && !Q.edit && !isNewObj(Q.active)) paintPane(Q);
    else if (objRef(Q.active)) { Q.obj.querySelector('.areabar.inobj')?.remove(); injectAreaBar(Q); }
    else renderAreaBar(Q);
  }
  renderPropPanel(); renderSide();
}

// ---------- the Areas row: on every day, page, atomic note and object page ----------
function areaBarHtml(p) {
  const ids = areasOf(p);
  const chips = ids.map(id => { const a = areas.get(id); return `<span class="achip" style="--tc:${tColor({ color: a.color || 'leaf' })}"><button class="abopen" data-ap="${esc(areaPath(id))}" title="Open ${esc(a.name)}">${a.icon ? `<i>${esc(a.icon)}</i>` : ''}${esc(a.name)}</button><button class="abrm" data-aid="${esc(id)}" aria-label="Take out of ${esc(a.name)}" title="Take out of ${esc(a.name)}">×</button></span>`; }).join('');
  return (isAtomic(p) ? '<span class="abkind"><svg><use href="#i-atom"/></svg>Atomic note</span>' : '')
    + (ids.length ? `<span class="ablabel"><svg><use href="#i-area"/></svg>Areas</span>${chips}<button class="abadd" title="File this under another area">+</button>`
      : `<button class="abadd empty" title="File this under an area, like Health or Home"><svg><use href="#i-area"/></svg>Add area</button>`);
}
function renderAreaBar(Q) {
  const bar = Q.el.querySelector('.areabar.innote'); if (!bar) return;
  const p = Q.active, on = !!p && !isObj(p) && (notes.has(p) || isDaily(p));
  bar.hidden = !on; bar.dataset.p = on ? p : '';
  if (on) bar.innerHTML = areaBarHtml(p);
}
function injectAreaBar(Q) {
  const r = objRef(Q.active); if (!r || !r.o || r.type === 'area' || Q.edit) return;
  const h = Q.obj.querySelector('.pview .phead'); if (!h || Q.obj.querySelector('.areabar.inobj')) return;
  h.insertAdjacentHTML('afterend', `<div class="areabar inobj" data-p="${esc(Q.active)}">${areaBarHtml(Q.active)}</div>`);
}

// ---------- the find-or-create area box ----------
let apState = null;
function pickArea(anchor, { exclude = [], onPick } = {}) {
  let m = $('#areaPop');
  if (!m) {
    m = document.createElement('div'); m.id = 'areaPop'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Choose an area');
    m.innerHTML = '<input class="apq" placeholder="Find or make an area" autocomplete="off" aria-label="Area name"><div class="aplist" role="listbox"></div>';
    document.body.append(m);
    const q = m.querySelector('.apq');
    q.addEventListener('input', () => { apState.sel = 0; fillAreaPop(); });
    q.addEventListener('keydown', e => {
      const n = apState.items.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) { apState.sel = (apState.sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; fillAreaPop(); } }
      else if (e.key === 'Enter') { e.preventDefault(); chooseArea(apState.sel); }
      else if (e.key === 'Escape') { e.preventDefault(); closeAreaPop(); }
    });
    m.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
    m.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) { e.stopPropagation(); chooseArea(+b.dataset.i); } });
  }
  apState = { exclude, onPick, items: [], sel: 0, anchor };
  const q = m.querySelector('.apq'); q.value = '';
  m.hidden = false; fillAreaPop();
  const r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  m.style.top = (r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  q.focus();
}
function fillAreaPop() {
  const m = $('#areaPop'), q = m.querySelector('.apq').value.trim(), ql = q.toLowerCase();
  const list = sortedAreas().filter(o => !apState.exclude.includes(o.id) && (!ql ? !o.archived : o.name.toLowerCase().includes(ql)))
    .sort((a, b) => (ql ? (b.name.toLowerCase().startsWith(ql) - a.name.toLowerCase().startsWith(ql)) : 0) || (a.archived - b.archived) || cmp(a.name, b.name)).slice(0, 12);
  apState.items = list.map(o => ({ id: o.id }));
  if (q && okName(q) && ![...areas.values()].some(o => o.name.toLowerCase() === ql)) apState.items.push({ make: q });
  if (apState.sel >= apState.items.length) apState.sel = 0;
  m.querySelector('.aplist').innerHTML = apState.items.map((x, i) => {
    const on = i === apState.sel ? ' on' : '';
    if (x.make) return `<button class="apopt make${on}" data-i="${i}" role="option"><svg><use href="#i-plus"/></svg>New area “${esc(x.make)}”</button>`;
    const o = areas.get(x.id); return `<button class="apopt${on}" data-i="${i}" role="option">${areaIcon(o, 'sm')}<span class="apn">${esc(o.name)}</span>${o.archived ? '<small>Archived</small>' : ''}</button>`;
  }).join('') || `<p class="aphint">${areas.size ? 'No other area matches. Type a new name to make one.' : 'No areas yet. Type a name, like Health or Home, to make the first one.'}</p>`;
}
async function chooseArea(i) {
  const x = apState?.items[i]; if (!x) return;
  const fn = apState.onPick; closeAreaPop();
  const id = x.make ? (await createArea(x.make))?.id : x.id;
  if (id) fn?.(id);
}
function closeAreaPop() { const m = $('#areaPop'); if (m) m.hidden = true; apState?.anchor?.isConnected && apState.anchor.focus?.(); apState = null; }
document.addEventListener('mousedown', e => { const m = $('#areaPop'); if (m && !m.hidden && !e.target.closest('#areaPop')) { m.hidden = true; apState = null; } });

// ---------- what is filed under an area ----------
const AREA_KINDS = [['person', 'People', 'i-person', personPath], ['place', 'Places', 'i-place', placePath], ['link', 'Links', 'i-link', linkPath], ['tracker', 'Trackers', 'i-track', trackerPath], ['list', 'Lists', 'i-list', listPath], ['recipe', 'Recipes', 'i-recipe', recipePath], ['movie', 'Movies', 'i-movie', moviePath], ['book', 'Books', 'i-book', bookPath]];
// path -> 'set' (filed under it) or 'link' (only links to it with [[name]]).
function areaMembers(id) {
  const out = new Map();
  for (const [p, l] of Object.entries(noteAreas)) if (Array.isArray(l) && l.includes(id) && ((notes.has(p) && !isBlank(notes.get(p))) || isDaily(p))) out.set(p, 'set');
  for (const [type, , , path] of AREA_KINDS) for (const o of objMap(type).values()) if ((o.areas || []).includes(id)) out.set(path(o.id), 'set');
  for (const p of getIdx().back.get(areaPath(id)) || []) if (!out.has(p)) out.set(p, 'link');
  return out;
}
function areaGroups(id) {
  const m = areaMembers(id), g = { atomic: [], day: [], page: [] };
  for (const [k] of AREA_KINDS) g[k] = [];
  for (const [p, via] of m) { const r = objRef(p), k = r ? r.type : isDaily(p) ? 'day' : isAtomic(p) ? 'atomic' : 'page'; g[k]?.push({ p, via }); }
  g.day.sort((a, b) => (a.p < b.p ? 1 : -1));
  for (const k of ['atomic', 'page']) g[k].sort((a, b) => mtimeOf(b.p) - mtimeOf(a.p));
  for (const [k] of AREA_KINDS) g[k].sort((a, b) => cmp(labelOf(a.p), labelOf(b.p)));
  return { g, n: m.size };
}
function areaCount(g) {
  const parts = [[g.atomic.length, 'atomic note'], [g.day.length, 'day'], [g.page.length, 'page'], [AREA_KINDS.reduce((n, [k]) => n + g[k].length, 0), 'other', 'others']].filter(x => x[0]);
  return parts.map(([n, w, ws]) => plural(n, w, ws)).join(' · ');
}
// Keep what is being typed in a box when the page is drawn again (a remote change can repaint it).
function keepTyping(Q) {
  const a = document.activeElement; if (!a || !Q.obj.contains(a) || !a.matches('input, textarea')) return null;
  return { cls: [...a.classList].find(c => /^(at|ar)/.test(c)), v: a.value, s: a.selectionStart, e: a.selectionEnd };
}
function restoreTyping(Q, k) {
  if (!k?.cls) return; const a = Q.obj.querySelector('.' + k.cls); if (!a) return;
  a.value = k.v; a.focus(); try { a.setSelectionRange(k.s, k.e); } catch {}
}
function atomicCard(p, { area, link } = {}) {
  const n = notes.get(p), ids = areasOf(p), I = link ? getIdx() : null;
  // On an area page, an atomic note that links to the area shows the block with the link instead of its first line.
  const blk = link ? linkBlocks(n.body, l => [...l.matchAll(WL)].some(m => I.res(m[2].trim()) === link), 1, 240)[0] : null;
  const sn = blk ? '' : pageSnip(n.body.replace(/(^|\n)From \[\[[^\]]+\]\]\s*$/, ''));
  const chips = ids.filter(x => x !== area).map(x => { const a = areas.get(x); return `<span class="chip" style="--tc:${tColor({ color: a.color || 'leaf' })}">${a.icon ? esc(a.icon) + ' ' : ''}${esc(a.name)}</span>`; }).join('');
  return `<button class="card atcard" data-p="${esc(p)}" data-s="${esc((nameOf(p) + ' ' + n.body.slice(0, 2000) + ' ' + ids.map(x => areas.get(x).name).join(' ')).toLowerCase())}" data-t="${esc(ids.join('\n') || '-')}">`
    + `<span class="cbody"><b>${esc(nameOf(p))}</b>${sn ? `<span class="psnip">${esc(sn)}</span>` : ''}${blk ? `<span class="lrblk">${blk.map(x => `<span class="lrln${x.sub ? ' sub' : ''}">${snipHtml(x.t)}</span>`).join('')}</span>` : ''}${chips ? `<span class="atchips">${chips}</span>` : ''}<small>${esc(n.mtime ? 'edited ' + ago(n.mtime) : 'just now')}</small></span></button>`;
}
const areaSelect = (sel, cls) => `<select class="${cls}" aria-label="Area"><option value="">No area</option>${activeAreas().map(o => `<option value="${esc(o.id)}"${o.id === sel ? ' selected' : ''}>${esc((o.icon ? o.icon + ' ' : '') + o.name)}</option>`).join('')}</select>`;

// ---------- @areas: every area ----------
function renderAreas(Q) {
  const keep = keepTyping(Q), all = sortedAreas(), live = all.filter(o => !o.archived), old = all.filter(o => o.archived);
  const card = o => {
    const { g } = areaGroups(o.id), cnt = areaCount(g);
    return `<button class="card arcard" data-p="${esc(areaPath(o.id))}" data-s="${esc((o.name + ' ' + (o.description || '')).toLowerCase())}" style="--tc:${tColor({ color: o.color || 'leaf' })}">${areaIcon(o)}<span class="cbody"><b>${esc(o.name)}</b>`
      + `${o.description ? `<span class="psnip">${esc(o.description.split('\n')[0].slice(0, 140))}</span>` : ''}<small>${esc(cnt || 'Nothing filed here yet')}</small></span></button>`;
  };
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Areas</h1><p class="sub">${live.length ? plural(live.length, 'area') : 'No areas yet'}</p></div>`
    + `<form class="arnew"><input class="arnewin" placeholder="New area, like Health or Home" maxlength="120" autocomplete="off" aria-label="Name of the new area"><button class="primary"><svg><use href="#i-plus"/></svg>New area</button></form></div>`
    + (live.length ? `<div class="cards arcards">${live.map(card).join('')}</div>`
      : `<div class="oempty"><svg class="big"><use href="#i-area"/></svg><p>Areas are the parts of your life you look after: Health, Home, Family, Work, Money. File days, pages, atomic notes, people, lists and anything else under them with the Areas row at the top of each one. An area's page then gathers it all in one place.</p></div>`)
    + (old.length ? `<details class="arold"><summary>Archived <small>${old.length}</small></summary><div class="cards arcards">${old.map(card).join('')}</div></details>` : '');
  restoreTyping(Q, keep);
}

// ---------- @area/<id>: one area and everything in it ----------
function renderArea(Q) {
  const o = areas.get(areaId(Q.active));
  if (!o) { Q.obj.innerHTML = '<div class="oempty"><p>This area is not here any more. It may have been deleted in another window.</p><button class="primary" data-p="@areas">Back to Areas</button></div>'; return; }
  const keep = keepTyping(Q), { g, n } = areaGroups(o.id);
  const rm = x => (x.via === 'set' ? `<button class="arrm" data-rp="${esc(x.p)}" title="Take out of ${esc(o.name)}" aria-label="Take ${esc(labelOf(x.p))} out of ${esc(o.name)}">×</button>` : '');
  const via = x => (x.via === 'link' ? ' title="Links to this area"' : '');
  const item = (x, icon, inner) => `<span class="aritw${x.via === 'link' ? ' vlink' : ''}"><button class="arit" data-p="${esc(x.p)}"${via(x)}>${icon}${inner}</button>${rm(x)}</span>`;
  const sec = (title, n2, inner, cls = '') => (n2 ? `<section class="psec wide ${cls}"><h3>${title} <small>${n2}</small></h3>${inner}</section>` : '');
  const objIcon = (k, p, ic) => (k === 'person' ? avatar(people.get(personId(p)), 'xs') : k === 'tracker' ? tIcon(trackers.get(trackerId(p)), 'sm') : k === 'list' ? listIcon(lists.get(listId(p)), 'sm') : `<svg><use href="#${ic}"/></svg>`);
  // Notes that link to the area show the blocks around the link under their title; notes only filed here stay chips.
  const me = areaPath(o.id), linking = getIdx().back.get(me) || new Set(), links = x => linking.has(x.p) && notes.has(x.p);
  const ref = (x, title, icon) => `<span class="atwrap lrwrap${x.via === 'link' ? ' vlink' : ''}">${linkRefCard(x.p, me, { title, icon })}${rm(x)}</span>`;
  const dayLabel = x => { const t = dayTitle(x.p); return `${esc(dayName(dayOf(x.p)))}${t ? ` · ${esc(t)}` : ''}`; };
  const both = (list, chip, card) => { const l = list.filter(links), c = list.filter(x => !links(x)); return (c.length ? `<div class="aritems">${c.map(chip).join('')}</div>` : '') + (l.length ? `<div class="lrefs">${l.map(card).join('')}</div>` : ''); };
  const days = both(g.day, x => { const d = dayOf(x.p), t = dayTitle(x.p); return item(x, '<svg><use href="#i-cal"/></svg>', `<span>${esc(dayName(d))}${t ? ` · <b>${esc(t)}</b>` : ''}</span>`); },
    x => ref(x, dayLabel(x), '<svg><use href="#i-cal"/></svg>'));
  const pages = both(g.page, x => item(x, '<svg><use href="#i-page"/></svg>', `<span>${esc(nameOf(x.p))}</span>`), x => ref(x, esc(nameOf(x.p)), '<svg><use href="#i-page"/></svg>'));
  const atoms = g.atomic.map(x => `<span class="atwrap">${atomicCard(x.p, { area: o.id, link: links(x) ? me : '' })}${rm(x)}</span>`).join('');
  Q.obj.innerHTML = `<article class="pview area" style="--tc:${tColor({ color: o.color || 'leaf' })}">
    <div class="phead">${areaIcon(o, 'big')}<div class="pname"><h1>${esc(o.name)}</h1><p class="sub">${esc(areaCount(g) || 'Nothing filed here yet')}${o.archived ? ' · Archived' : ''}</p></div><button class="armore" title="Area options" aria-label="Area options">⋯</button></div>
    <textarea class="ardesc" rows="2" maxlength="5000" placeholder="What this area covers, what you want from it (optional)" aria-label="About this area">${esc(o.description || '')}</textarea>
    <form class="arcap"><input class="arcapin" placeholder="Capture an idea for ${esc(o.name)}" maxlength="5000" autocomplete="off" aria-label="New atomic note in this area"><button class="primary"><svg><use href="#i-plus"/></svg>Atomic note</button></form>
    <div class="psecs">
    ${sec('Atomic notes', g.atomic.length, `<div class="cards atcards">${atoms}</div>`)}
    ${sec('Daily notes', g.day.length, `<div class="arboth days">${days}</div>`)}
    ${sec('Pages', g.page.length, `<div class="arboth">${pages}</div>`)}
    ${AREA_KINDS.map(([k, title, ic]) => sec(title, g[k].length, `<div class="aritems">${g[k].map(x => item(x, objIcon(k, x.p, ic), `<span>${esc(labelOf(x.p))}</span>`)).join('')}</div>`)).join('')}
    ${n ? '' : `<section class="psec wide"><p class="none">Nothing is filed under ${esc(o.name)} yet. Use the Areas row at the top of a day, page, atomic note, person, list or any other object to add it here, or link to <code>[[${esc(o.name)}]]</code> from a note.</p></section>`}
    </div>
  </article>`;
  restoreTyping(Q, keep);
}
async function patchArea(id, change) {
  const o = areas.get(id); if (!o) return null;
  let saved;
  try { saved = await api.saveObject({ ...o, ...change, type: 'area', base: o.mtime }); }
  catch (e) {
    if (e.message === 'conflict' && e.remote) { areas.set(e.remote.id, e.remote); areasChanged(); toast('This area changed somewhere else just now, so that version is shown. Try again.'); return null; }
    toast('Could not save the area: ' + e.message); return null;
  }
  areas.set(saved.id, saved); invalidate(); areasChanged();
  for (const R of panes) renderTabs(R);
  showHeader(); return saved;
}
async function renameArea(o) {
  const name = prompt('Rename this area', o.name)?.trim(); if (!name || name === o.name) return;
  if (!okName(name)) return toast('A name cannot contain [ ] | # or ^.');
  if ([...areas.values()].some(x => x.id !== o.id && x.name.toLowerCase() === name.toLowerCase())) return toast(`There is already an area called ${name}.`);
  const I = getIdx(), saved = await patchArea(o.id, { name }); if (!saved) return;
  // A rename updates the [[links]] that point at it.
  const np = areaPath(saved.id); let count = 0;
  for (const [p, nt] of notes) { const nb = nt.body.replace(WL, (m, bang, t, h, alias) => (I.res(t.trim()) === np ? `${bang}[[${saved.name}${h || ''}${alias != null ? '|' + alias : ''}]]` : m)); if (nb !== nt.body) { nt.body = nb; touch(p); count++; } }
  invalidate(); for (const R of panes) { R.rich?.refreshLinks(); if (!isObj(R.active)) paintPane(R); }
  toast(count ? `Renamed, and updated links in ${plural(count, 'note')}.` : 'Renamed.');
}
async function deleteArea(o) {
  const { n } = areaGroups(o.id);
  if (!confirm(`Delete the area ${o.name}?${n ? ` The ${plural(n, 'thing')} filed under it stay, just without this area.` : ''}`)) return;
  try { await api.removeObject(o.id); } catch (e) { return toast('Could not delete: ' + e.message); }
  areas.delete(o.id); invalidate();
  for (const R of [...panes]) closeTab(R, areaPath(o.id));
  if (!P.active) open('@areas');
  for (const R of panes) R.rich?.refreshLinks();
  areasChanged(); toast(`Deleted ${o.name}.`);
}
function areaMenu(o, btn) {
  listMenu(btn, [
    { t: 'Rename…', fn: () => renameArea(o) },
    { t: 'Change icon…', fn: () => { const v = prompt('An emoji or a letter for this area (leave empty for its first letter)', o.icon || ''); if (v != null) patchArea(o.id, { icon: v.trim().slice(0, 8) }); } },
    { hr: 1 }, { head: 'Colour' },
    ...TCOLORS.map(c => ({ t: c[0].toUpperCase() + c.slice(1) + ((o.color || 'leaf') === c ? ' ✓' : ''), fn: () => patchArea(o.id, { color: c }) })),
    { hr: 1 },
    { t: 'New atomic note here…', fn: () => { const t = prompt(`New atomic note in ${o.name}`); if (t?.trim()) createAtomic(t, { areas: [o.id] }); } },
    { t: o.archived ? 'Bring back from the archive' : 'Archive', fn: () => patchArea(o.id, { archived: !o.archived }).then(s => s && toast(s.archived ? `${s.name} is archived. It stays on the Areas page under Archived.` : `${s.name} is back.`)) },
    { t: 'Delete…', cls: 'danger', fn: () => deleteArea(o) }
  ]);
}

// ---------- @atomics: every atomic note ----------
function renderAtomics(Q) {
  const keep = keepTyping(Q), list = atomicPaths().sort((a, b) => mtimeOf(b) - mtimeOf(a) || cmp(a, b));
  const used = activeAreas().filter(o => list.some(p => areasOf(p).includes(o.id))), none = list.some(p => !areasOf(p).length);
  if (Q.pcat && Q.pcat !== '-' && !used.some(o => o.id === Q.pcat)) Q.pcat = '';
  if (Q.pcat === '-' && !none) Q.pcat = '';
  const capArea = Q.atArea ?? (Q.pcat && Q.pcat !== '-' ? Q.pcat : '');
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Atomic notes</h1><p class="sub">${list.length ? plural(list.length, 'atomic note') : 'No atomic notes yet'}</p></div>`
    + `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" placeholder="Search atomic notes" value="${esc(Q.pq)}" aria-label="Search atomic notes"></label></div>`
    + `<form class="atnew"><textarea class="atin" rows="2" maxlength="20000" placeholder="Capture one idea. The first line becomes its title. Enter adds it, Shift+Enter starts a new line." aria-label="New atomic note">${esc(Q.atText || '')}</textarea>`
    + `<div class="atrow">${areaSelect(capArea, 'atarea')}<button class="primary"><svg><use href="#i-plus"/></svg>Add</button></div></form>`
    + (used.length || (none && list.length) ? `<div class="catbar"><button class="catf${!Q.pcat ? ' on' : ''}" data-cat="">All</button>${used.map(o => `<button class="catf${Q.pcat === o.id ? ' on' : ''}" data-cat="${esc(o.id)}">${o.icon ? esc(o.icon) + ' ' : ''}${esc(o.name)}</button>`).join('')}${none && used.length ? `<button class="catf${Q.pcat === '-' ? ' on' : ''}" data-cat="-">No area</button>` : ''}</div>` : '')
    + (list.length ? `<div class="cards atcards">${list.map(p => atomicCard(p)).join('')}</div><p class="none nomatch" hidden>No atomic note matches that.</p>`
      : `<div class="oempty"><svg class="big"><use href="#i-atom"/></svg><p>Atomic notes hold one idea each: a thought, a lesson, a quote worth keeping. File them under areas and link them to people, places and anything else with <code>[[ ]]</code>. Type <code>/atomic</code> in any note to make one without leaving it.</p></div>`);
  filterCards(Q); restoreTyping(Q, keep);
}
async function addAtomicFromBox(Q, input, ids) {
  const text = input.value.trim(); if (!text) return input.focus();
  input.value = ''; Q.atText = '';
  await createAtomic(text, { areas: ids.filter(Boolean) });
  Q.obj.querySelector('.' + input.classList[0])?.focus();
}

// ---------- Favorites: a star on every day, page, atomic note and object; @favorites gathers them by kind ----------
function isFav(p) { const r = objRef(p); return r ? !!r.o?.fav : !!noteFavs[p]; }
async function setFav(p, on) {
  const r = objRef(p);
  if (r) { if (!r.o) return; r.o.fav = on; }
  else { noteFavs = { ...noteFavs }; if (on) noteFavs[p] = Date.now(); else delete noteFavs[p]; LS.set(K('cortexui.notefavs'), noteFavs); }
  areasChanged();
  try {
    const res = await api.setFav(r ? { id: r.id, fav: on } : { path: p, fav: on });
    if (r && res?.id) { const o = objMap(r.type).get(r.id); if (o) { o.fav = !!res.fav; o.mtime = res.mtime; } }
  } catch (e) { toast('Could not change the favorite: ' + e.message); if (!r) loadNoteFavs(); }
  areasChanged();
}
async function loadNoteFavs() {
  if (api?.kind !== 'server') return areasChanged();
  try {
    const r = await fetch(U('api/prefs?key=note-favs'), { cache: 'no-store' }); if (!r.ok) return;
    const v = (await r.json()).value || {};
    if (typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v) !== JSON.stringify(noteFavs)) { noteFavs = v; LS.set(K('cortexui.notefavs'), v); areasChanged(); }
  } catch {}
}
const FAV_KINDS = [['day', 'Daily notes', 'i-cal'], ['page', 'Pages', 'i-page'], ['atomic', 'Atomic notes', 'i-atom'], ['area', 'Areas', 'i-area'], ['person', 'People', 'i-person'], ['place', 'Places', 'i-place'], ['link', 'Links', 'i-link'], ['tracker', 'Trackers', 'i-track'], ['list', 'Lists', 'i-list'], ['recipe', 'Recipes', 'i-recipe'], ['movie', 'Movies', 'i-movie'], ['book', 'Books', 'i-book']];
const favKind = p => objRef(p)?.type || (isDaily(p) ? 'day' : isAtomic(p) ? 'atomic' : 'page');
function favPaths() {
  const out = Object.keys(noteFavs).filter(p => (notes.has(p) && !isBlank(notes.get(p))) || isDaily(p));
  for (const [type, path] of [['person', personPath], ['place', placePath], ['link', linkPath], ['tracker', trackerPath], ['list', listPath], ['recipe', recipePath], ['movie', moviePath], ['book', bookPath], ['area', areaPath], ['custom', customPath]])
    for (const o of objMap(type).values()) if (o.fav) out.push(path(o.id));
  return out;
}
// A star on each card of the list pages (Pages, People, Lists…): tap it to add or remove a favorite without opening it.
function addCardStars(Q) {
  for (const c of Q.obj.querySelectorAll('.card[data-p]')) {
    const p = c.dataset.p; if (!(objRef(p)?.o || (notes.has(p) && !isBlank(notes.get(p))) || isDaily(p))) continue;
    const on = isFav(p); c.classList.add('hasfav'); c.classList.toggle('isfav', on);
    c.insertAdjacentHTML('beforeend', `<span class="cfav${on ? ' on' : ''}" role="button" tabindex="0" data-fp="${esc(p)}" aria-pressed="${on}" title="${on ? 'Remove from Favorites' : 'Add to Favorites'}">${on ? '★' : '☆'}</span>`);
  }
}
// The Properties section at the top of the side panel: Favorite and Areas for the open day, page, note or object.
function propTarget() { const p = cur; if (!p || view !== 'note') return null; if (objRef(p)) return objRef(p).o ? p : null; return !isObj(p) && (notes.has(p) || isDaily(p)) ? p : null; }
function renderPropPanel() {
  const sec = $('#propSec'); if (!sec) return;
  const p = propTarget(); sec.hidden = !p; if (!p) return;
  const fav = isFav(p), ids = areaId(p) ? [] : areasOf(p);
  $('#props').innerHTML = `<label class="pfav${fav ? ' on' : ''}"><input type="checkbox" class="pfavcb"${fav ? ' checked' : ''}><span class="pstar">${fav ? '★' : '☆'}</span>Favorite</label>`
    + (areaId(p) ? '' : `<div class="parea"><small>Areas</small><div class="pareas">${ids.map(id => { const a = areas.get(id); return `<span class="achip" style="--tc:${tColor({ color: a.color || 'leaf' })}"><button class="abopen" data-ap="${esc(areaPath(id))}">${a.icon ? `<i>${esc(a.icon)}</i>` : ''}${esc(a.name)}</button><button class="abrm" data-aid="${esc(id)}" aria-label="Take out of ${esc(a.name)}" title="Take out of ${esc(a.name)}">×</button></span>`; }).join('')}<button class="abadd${ids.length ? '' : ' empty'}" title="File this under an area">${ids.length ? '+' : '<svg><use href="#i-area"/></svg>Add area'}</button></div></div>`)
    + cxPropPanel(p);
  $('#props').dataset.p = p;
}
// v18.7: a custom entry's properties sit here, under Favorite and Areas, instead of in a card on the page.
// The properties shown are the ones the page layout's Properties blocks pick (all small ones when a block
// picks none). Click one to edit it. On narrow screens, where this panel is a drawer, the page keeps its card.
function cxPanelProps(o, d) {
  const v = o.v || {}, pg = cxPage(d), ids = [];
  for (const b of [...(pg.main || []), ...(pg.side || [])]) {
    if (b.kind !== 'props' || !OD.shows(b, v)) continue;
    const l = b.props?.length ? b.props : d.props.filter(x => !OD.BIG.has(x.type)).map(x => x.id);
    for (const id of l) if (!ids.includes(id)) ids.push(id);
  }
  return ids.map(id => d.props.find(x => x.id === id)).filter(Boolean);
}
function cxPropPanel(p) {
  const o = customId(p) && customs.get(customId(p)), d = cxOf(o); if (!o || !d) return '';
  const l = cxPanelProps(o, d); if (!l.length) return '';
  const v = o.v || {};
  return `<div class="pcx">${l.map(x => { const h = cxShow(x, v[x.id]); return `<div class="pcxkv" role="button" tabindex="0" data-edit="${esc(x.id)}" title="Click to edit ${esc(x.name)}"><small>${esc(x.name)}</small><div>${h || '<span class="cxnone">—</span>'}</div></div>`; }).join('')}</div>`;
}
{
  const box = $('#props');
  box?.addEventListener('change', e => { if (e.target.classList.contains('pfavcb')) setFav(box.dataset.p, e.target.checked); });
  const cxEditProp = e => {
    const k = e.target.closest('.pcxkv'), p = box.dataset.p; if (!k || !p || e.target.closest('a, button')) return false;
    const o = customs.get(customId(p)), d = cxOf(o); if (o && d) cxForm(d, o, { focus: k.dataset.edit });
    return true;
  };
  box?.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('pcxkv')) { e.preventDefault(); cxEditProp(e); } });
  box?.addEventListener('click', e => {
    if (cxEditProp(e)) return;
    const b = e.target.closest('button'), p = box.dataset.p; if (!b || !p) return;
    if (b.classList.contains('cxrc')) return open(b.dataset.p, e.ctrlKey || e.metaKey ? { newTab: true } : {});
    if (b.dataset.ap) return open(b.dataset.ap, e.ctrlKey || e.metaKey ? { newTab: true } : {});
    if (b.classList.contains('abrm')) return setAreas(p, { remove: [b.dataset.aid] });
    if (b.classList.contains('abadd')) return pickArea(b, { exclude: areasOf(p), onPick: id => setAreas(p, { add: [id] }) });
  });
}
function renderFavorites(Q) {
  const all = favPaths(), g = new Map(FAV_KINDS.map(([k]) => [k, []]));
  for (const p of all) g.get(favKind(p))?.push(p);
  g.get('day').sort((a, b) => (a < b ? 1 : -1));
  for (const [k, l] of g) if (k !== 'day') l.sort((a, b) => cmp(labelOf(a), labelOf(b)));
  const icon = (k, p, ic) => (k === 'person' ? avatar(people.get(personId(p)), 'xs') : k === 'tracker' ? tIcon(trackers.get(trackerId(p)), 'sm') : k === 'list' ? listIcon(lists.get(listId(p)), 'sm') : k === 'area' ? areaIcon(areas.get(areaId(p)), 'sm') : `<svg><use href="#${ic}"/></svg>`);
  const name = (k, p) => (k === 'day' ? `${esc(dayName(dayOf(p)))}${dayTitle(p) ? ` · <b>${esc(dayTitle(p))}</b>` : ''}` : esc(k === 'page' || k === 'atomic' ? nameOf(p) : labelOf(p)));
  const item = (k, p, ic) => `<span class="aritw" data-s="${esc(labelOf(p).toLowerCase())}"><button class="arit" data-p="${esc(p)}">${icon(k, p, ic)}<span>${name(k, p)}</span></button><button class="favrm" data-fp="${esc(p)}" title="Remove from Favorites" aria-label="Remove ${esc(labelOf(p))} from Favorites">★</button></span>`;
  const secs = FAV_KINDS.map(([k, title, ic]) => { const l = g.get(k); return l.length ? `<section class="psec wide"><h3>${title} <small>${l.length}</small></h3><div class="aritems">${l.map(p => item(k, p, ic)).join('')}</div></section>` : ''; }).join('');
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Favorites</h1><p class="sub">${all.length ? plural(all.length, 'favorite') : 'No favorites yet'}</p></div></div>`
    + (all.length ? `<div class="psecs">${secs}</div>`
      : `<div class="oempty"><svg class="big fav"><use href="#i-star"/></svg><p>Tick Favorite under Properties in the side panel of any day, page, atomic note, area, person, place, link, tracker, list, recipe, movie or book, or tap the ☆ on its card. Everything you star gathers here, grouped by kind.</p></div>`);
}
function wireAreas(Q) {
  // The Areas row, on notes (above the text) and on object pages (under the header).
  Q.el.addEventListener('click', e => {
    const bar = e.target.closest('.areabar'); if (!bar) return;
    const b = e.target.closest('button'), p = bar.dataset.p; if (!b || !p) return;
    e.stopPropagation(); focusPane(Q);
    if (b.dataset.ap) return open(b.dataset.ap, e.ctrlKey || e.metaKey ? { newTab: true } : {});
    if (b.classList.contains('abrm')) return setAreas(p, { remove: [b.dataset.aid] });
    if (b.classList.contains('abfav')) return setFav(p, !isFav(p));
    if (b.classList.contains('abadd')) return pickArea(b, { exclude: areasOf(p), onPick: id => setAreas(p, { add: [id] }) });
  });
  // Card stars: handled before the card's own click (which opens it).
  const star = e => { const s = e.target.closest?.('.cfav'); if (!s) return false; e.preventDefault(); e.stopPropagation(); return s; };
  Q.obj.addEventListener('click', e => { const s = star(e); if (s) setFav(s.dataset.fp, !isFav(s.dataset.fp)); }, true);
  Q.obj.addEventListener('mousedown', e => { star(e); }, true);
  Q.obj.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('cfav')) { e.preventDefault(); e.stopPropagation(); setFav(e.target.dataset.fp, !isFav(e.target.dataset.fp)); } }, true);
  const box = Q.obj, on = () => Q.active === '@areas' || Q.active === '@atomics' || Q.active === '@favorites' || !!areaId(Q.active);
  // Forms here are handled before the object pages' own submit (which saves an edit form).
  box.addEventListener('submit', e => {
    if (!on()) return;
    const f = e.target; if (!f.matches('.arnew, .arcap, .atnew')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (f.matches('.arnew')) { const i = f.querySelector('.arnewin'); createArea(i.value).then(s => { if (s) { i.value = ''; open(areaPath(s.id)); } }); }
    else if (f.matches('.arcap')) addAtomicFromBox(Q, f.querySelector('.arcapin'), [areaId(Q.active)]);
    else addAtomicFromBox(Q, f.querySelector('.atin'), [f.querySelector('.atarea').value]);
  }, true);
  box.addEventListener('click', e => {
    if (!on()) return;
    const b = e.target.closest('button'); if (!b) return;
    const o = areas.get(areaId(Q.active));
    if (b.classList.contains('armore') && o) { e.stopPropagation(); return areaMenu(o, b); }
    if (b.classList.contains('favrm')) { e.stopPropagation(); return setFav(b.dataset.fp, false); }
    if (b.classList.contains('arrm') && o) { e.stopPropagation(); return setAreas(b.dataset.rp, { remove: [o.id] }); }
  }, true);
  box.addEventListener('keydown', e => {
    if (!on() || !e.target.classList.contains('atin') || e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault(); e.target.closest('form').requestSubmit();
  });
  box.addEventListener('input', e => { if (on() && e.target.classList.contains('atin')) Q.atText = e.target.value; });
  box.addEventListener('change', e => {
    if (!on()) return;
    const t = e.target;
    if (t.classList.contains('atarea')) Q.atArea = t.value;
    if (t.classList.contains('ardesc')) { const o = areas.get(areaId(Q.active)); if (o && t.value !== (o.description || '')) patchArea(o.id, { description: t.value }); }
  });
}

async function onRemote(ev) {
  if (ev.settings) loadSettings();
  if (ev.prefs && typeof TV !== 'undefined' && TV) loadSavedViews();
  if (ev.prefs?.includes('object-order')) loadObjOrder();
  if (ev.prefs?.includes('object-hidden')) loadObjHidden();
  if (ev.prefs?.includes('daily-titles')) loadDayTitles();
  if (ev.prefs?.includes('note-areas')) loadNoteAreas();
  if (ev.prefs?.includes('note-favs')) loadNoteFavs();
  if (ev.prefs?.includes('spell-dict')) loadSpellDict();
  if (ev.prefs?.includes('links-view')) loadLinksView();
  if (ev.prefs?.includes('page-layouts')) loadBl();
  if (ev.prefs?.includes('list-filters')) loadAf();
  if (ev.files) files = ev.files;
  if (ev.fileInfo) setFileInfo(ev.fileInfo);
  if (ev.prefs?.includes('files-view')) loadFilesView();
  if (ev.all) return reloadAll();
  let changed = !!ev.files;
  for (const id of ev.gone || []) if (people.delete(id) | places.delete(id) | links.delete(id) | trackers.delete(id) | lists.delete(id) | recipes.delete(id) | movies.delete(id) | books.delete(id) | areas.delete(id) | defs.delete(id) | customs.delete(id)) changed = true;
  for (const id of ev.objects || []) {
    if (trkPending.get(id) || listPending.get(id) || rcPending.get(id)) continue; // a log write of ours is on its way; its answer brings the latest
    try { const o = await api.getObject(id); if (trkPending.get(id) || listPending.get(id) || rcPending.get(id) || mvPending.get(id) || bkPending.get(id)) continue; people.delete(id); places.delete(id); links.delete(id); trackers.delete(id); lists.delete(id); recipes.delete(id); movies.delete(id); books.delete(id); areas.delete(id); defs.delete(id); customs.delete(id); if (o) objMap(o.type)?.set(id, o); changed = true; } catch {}
  }
  for (const p of ev.paths || []) {
    if (busy(p)) continue;
    try {
      const r = await api.get(p);
      if (busy(p)) continue;
      if (!r) { if (notes.has(p) && notes.get(p).mtime) { notes.delete(p); changed = true; } }
      else if (applyRemote(r)) changed = true;
    } catch {}
  }
  if (changed) refreshOpen();
}
async function reloadAll() {
  try {
    const j = await api.load(); lastLoad = Date.now(); files = j.files || []; setFileInfo(j.fileInfo);
    const seen = new Set(); let changed = false;
    for (const r of j.notes) { seen.add(r.path); if (!busy(r.path) && applyRemote(r)) changed = true; }
    for (const [p, n] of notes) if (!seen.has(p) && !busy(p) && n.mtime) { notes.delete(p); changed = true; }
    const ppl = new Map((j.objects || []).filter(o => o.type === 'person').map(o => [o.id, o]));
    if (JSON.stringify([...ppl]) !== JSON.stringify([...people])) { people = ppl; changed = true; }
    const pls = new Map((j.objects || []).filter(o => o.type === 'place').map(o => [o.id, o]));
    if (JSON.stringify([...pls]) !== JSON.stringify([...places])) { places = pls; changed = true; }
    const lks = new Map((j.objects || []).filter(o => o.type === 'link').map(o => [o.id, o]));
    if (JSON.stringify([...lks]) !== JSON.stringify([...links])) { links = lks; changed = true; }
    const tks = new Map((j.objects || []).filter(o => o.type === 'tracker').map(o => [o.id, trkPending.get(o.id) ? trackers.get(o.id) || o : o]));
    if (JSON.stringify([...tks]) !== JSON.stringify([...trackers])) { trackers = tks; changed = true; }
    const lss = new Map((j.objects || []).filter(o => o.type === 'list').map(o => [o.id, listPending.get(o.id) ? lists.get(o.id) || o : o]));
    if (JSON.stringify([...lss]) !== JSON.stringify([...lists])) { lists = lss; changed = true; }
    const rcs = new Map((j.objects || []).filter(o => o.type === 'recipe').map(o => [o.id, rcPending.get(o.id) ? recipes.get(o.id) || o : o]));
    if (JSON.stringify([...rcs]) !== JSON.stringify([...recipes])) { recipes = rcs; changed = true; }
    const mvs = new Map((j.objects || []).filter(o => o.type === 'movie').map(o => [o.id, mvPending.get(o.id) ? movies.get(o.id) || o : o]));
    if (JSON.stringify([...mvs]) !== JSON.stringify([...movies])) { movies = mvs; changed = true; }
    const bks = new Map((j.objects || []).filter(o => o.type === 'book').map(o => [o.id, bkPending.get(o.id) ? books.get(o.id) || o : o]));
    if (JSON.stringify([...bks]) !== JSON.stringify([...books])) { books = bks; changed = true; }
    const ars = new Map((j.objects || []).filter(o => o.type === 'area').map(o => [o.id, o]));
    if (JSON.stringify([...ars]) !== JSON.stringify([...areas])) { areas = ars; changed = true; }
    for (const [type, get, set] of [['objdef', () => defs, m => { defs = m; }], ['custom', () => customs, m => { customs = m; }]]) {
      const m = new Map((j.objects || []).filter(o => o.type === type).map(o => [o.id, o]));
      if (JSON.stringify([...m]) !== JSON.stringify([...get()])) { set(m); changed = true; }
    }
    if (changed) refreshOpen();
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && api?.kind === 'server' && Date.now() - lastLoad > 30000) reloadAll(); });

// ---------- Highlights and the right-click menu in Live mode ----------
// A highlight is ==text== in the note (the same mark Obsidian uses), so it stays with the note and in plain markdown.
// Right-click text (or a line, with nothing selected) for Highlight and Convert to: a new page or object, an item on a list,
// or other formatting. The text that becomes a page or object leaves a [[link]] behind.
const HL_RE = /==(?!\s)([^=\n]*?[^=\s])==/g;
const blankCode = s => s.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, m => m.replace(/[^\n]/g, ' '));
let hlCache = null;
// Every highlight: { p, i (its place in the note, from 0), md, line (the line it sits in) }.
function allHighlights() {
  const I = getIdx();
  if (hlCache && hlCache.I === I) return hlCache.list;
  const list = [];
  for (const [p, n] of notes) {
    if (!n.body.includes('==') || isBlank(n)) continue;
    const src = blankCode(n.body); let i = 0;
    for (const m of src.matchAll(HL_RE)) {
      const a = n.body.lastIndexOf('\n', m.index) + 1, b = n.body.indexOf('\n', m.index);
      list.push({ p, i: i++, md: n.body.slice(m.index + 2, m.index + m[0].length - 2), line: n.body.slice(a, b < 0 ? undefined : b) });
    }
  }
  hlCache = { I, list };
  return list;
}
const noteHighlights = p => allHighlights().filter(h => h.p === p);
// Highlights that belong to an object: the highlight, or the line it is in, links to it.
function objHighlights(me) {
  const I = getIdx();
  return allHighlights().filter(h => h.p !== me && [...h.line.matchAll(WL)].some(m => I.res(m[2].trim()) === me));
}
const hlPlain = md => md.replace(/!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, '').replace(/(\*\*|__|~~|`)/g, '').replace(/\s+/g, '');
function hlItem(h, withSrc) {
  return `<button class="ref hlref" data-hp="${esc(h.p)}" data-hi="${h.i}" title="Open where it was highlighted">${withSrc ? `<b>${esc(labelOf(h.p, true))}</b>` : ''}<span class="hltext">${snipHtml(h.md)}</span></button>`;
}
function openHighlight(p, i, opts = {}) {
  const h = noteHighlights(p)[i];
  open(p, opts);
  const Q = P;
  setTimeout(() => {
    if (Q.rich && mode === 'live') Q.rich.jumpToHighlight(i, h ? hlPlain(h.md) : '');
    else (mode === 'read' || mode === 'split' ? Q.view : null)?.querySelectorAll('mark.hl')[i]?.scrollIntoView({ block: 'center' });
  }, 80);
}
// The side panel: this note's highlights, or for an object page the highlights that link to it.
function renderHlMargin() {
  const sec = $('#hlSec'); if (!sec) return;
  const isNote = notes.has(cur) && view === 'note', list = isNote ? noteHighlights(cur) : objCls(cur) ? objHighlights(cur) : [];
  $('#hlc').textContent = list.length || '';
  $('#hls').innerHTML = (list.length ? list.slice(0, 50).map(h => hlItem(h, !isNote)).join('') : `<p class="nil">${isNote ? 'Right-click text and pick Highlight.' : objCls(cur) ? 'Highlights that link here show up here.' : 'Open a note to see its highlights.'}</p>`)
    + (allHighlights().length ? '<button class="mini hlall">See all highlights</button>' : '');
}
$('#margin').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('hlref')) { e.stopImmediatePropagation(); document.body.classList.remove('m-open'); return openHighlight(b.dataset.hp, +b.dataset.hi, e.ctrlKey || e.metaKey ? { newTab: true } : {}); }
  if (b.classList.contains('hlall')) { e.stopImmediatePropagation(); document.body.classList.remove('m-open'); return open('@highlights'); }
}, true);

// ----- the Highlights page: every highlight in the workspace, newest note first -----
function renderHighlights(Q) {
  const all = allHighlights();
  Q.hk ??= ''; Q.hq ??= '';
  const nD = all.filter(h => isDaily(h.p)).length;
  Q.obj.innerHTML = `<div class="ohead"><div class="otitle"><h1>Highlights</h1><p class="sub">${all.length ? plural(all.length, 'highlight') + ' in ' + plural(new Set(all.map(h => h.p)).size, 'note') : 'Nothing highlighted yet'}</p></div>`
    + `<label class="osearch"><svg><use href="#i-find"/></svg><input type="search" class="hlq" placeholder="Search highlights" value="${esc(Q.hq)}" aria-label="Search highlights"></label></div>`
    + (all.length ? `<div class="catbar" role="group" aria-label="Show"><button class="catf hlk${Q.hk ? '' : ' on'}" data-k="">All <small>${all.length}</small></button>${nD ? `<button class="catf hlk${Q.hk === 'daily' ? ' on' : ''}" data-k="daily">Daily notes <small>${nD}</small></button>` : ''}${all.length - nD ? `<button class="catf hlk${Q.hk === 'pages' ? ' on' : ''}" data-k="pages">Pages <small>${all.length - nD}</small></button>` : ''}</div><div class="hllist"></div>`
      : `<div class="oempty"><svg class="big"><use href="#i-hl"/></svg><p>Select words in any note, or right-click a line, and pick <b>Highlight</b>. Everything you highlight gathers here, and on the side panel of the note it is in. In the note it is saved as <code>==text==</code>.</p></div>`);
  paintHlList(Q);
}
function paintHlList(Q) {
  const box = Q.obj.querySelector('.hllist'); if (!box) return;
  const q = Q.hq.trim().toLowerCase();
  const list = allHighlights().filter(h => (!Q.hk || (Q.hk === 'daily') === isDaily(h.p)) && (!q || h.md.toLowerCase().includes(q) || labelOf(h.p, true).toLowerCase().includes(q)));
  const groups = new Map();
  for (const h of list) { if (!groups.has(h.p)) groups.set(h.p, []); groups.get(h.p).push(h); }
  const order = [...groups.keys()].sort((a, b) => (isDaily(a) && isDaily(b) ? b.localeCompare(a) : mtimeOf(b) - mtimeOf(a)) || cmp(a, b));
  box.innerHTML = order.length ? order.map(p => `<section class="hlgrp"><button class="hlsrc" data-p="${esc(p)}"><svg><use href="#${isDaily(p) ? 'i-cal' : 'i-page'}"/></svg>${esc(labelOf(p, true))}<small>${plural(groups.get(p).length, 'highlight')}</small></button>${groups.get(p).map(h => hlItem(h, false)).join('')}</section>`).join('')
    : '<p class="none">No highlight matches that.</p>';
}
function wireHighlights(Q) {
  Q.obj.addEventListener('click', e => {
    if (Q.active !== '@highlights' && !e.target.closest('.hlsec')) return;
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('hlref')) { e.stopImmediatePropagation(); return openHighlight(b.dataset.hp, +b.dataset.hi, e.ctrlKey || e.metaKey ? { newTab: true } : {}); }
    if (b.classList.contains('hlk')) { Q.hk = b.dataset.k; Q.obj.querySelectorAll('.hlk').forEach(x => x.classList.toggle('on', x === b)); return paintHlList(Q); }
  }, true);
  Q.obj.addEventListener('input', e => { if (Q.active === '@highlights' && e.target.classList.contains('hlq')) { Q.hq = e.target.value; paintHlList(Q); } });
}
const repaintHl = debounce(() => { for (const Q of panes) if (Q.active === '@highlights' && !typing(Q.obj)) paintHlList(Q); renderObjList(); }, 500);
// On a person's, place's or other object's page: the highlights that link to it, above "Mentioned in".
function addObjHighlights(Q) {
  if (!objCls(Q.active) || Q.edit) return;
  const list = objHighlights(Q.active); if (!list.length) return;
  const at = Q.obj.querySelector('section.mentions');
  const html = `<section class="mentions hlsec"><h2>Highlights <span>${list.length}</span></h2>${list.slice(0, 60).map(h => hlItem(h, true)).join('')}</section>`;
  if (at) at.insertAdjacentHTML('beforebegin', html); else Q.obj.querySelector('article')?.insertAdjacentHTML('beforeend', html);
}

// ----- the right-click menu -----
// ----- Spelling and thesaurus -----
// CortexUI checks spelling itself (Hunspell en_US in a Web Worker, vendor/spell-worker.js), so every underlined word
// gets suggestions in the right-click menu. Words you add go into this workspace's dictionary (pref 'spell-dict').
// The thesaurus is WordNet 3.1 (vendor/thesaurus.json.gz), loaded the first time you ask for synonyms.
const SP = (() => {
  let worker = null, failed = false, seq = 0, timer = 0, words = [], wordSet = new Set();
  const known = new Map(), ignored = new Set(), batches = new Map(), asks = new Map(), subs = new Set(), pend = new Set();
  let names = null, namesFor = null;
  const vurl = f => new URL('vendor/' + f, document.baseURI).href;
  const norm = w => w.replace(/[’‘]/g, "'");
  const notify = () => { for (const f of subs) try { f(); } catch {} };
  function start() {
    if (worker || failed) return !failed;
    if (!window.Worker) { failed = true; return false; }
    try { worker = new Worker(vurl('spell-worker.js')); } catch { failed = true; return false; }
    worker.onmessage = e => {
      const m = e.data;
      if (m.t === 'checked') { const all = batches.get(m.id) || [], bad = new Set(m.bad); batches.delete(m.id); for (const w of all) known.set(w, !bad.has(w)); if (m.bad.length) notify(); }
      else if (m.t === 'suggest') { asks.get(m.id)?.(m.list); asks.delete(m.id); }
      else if (m.t === 'error') { console.warn('Spell checker:', m.message); failed = true; }
    };
    worker.onerror = e => { console.warn('Spell checker failed to start', e.message || e); failed = true; };
    worker.postMessage({ t: 'init', base: vurl('dict/'), words });
    return true;
  }
  // Names in this workspace (people, places, pages…) are never flagged.
  function nameWords() {
    const ix = getIdx(); if (names && namesFor === ix) return names;
    names = new Set(); namesFor = ix;
    const add = t => { for (const w of String(t || '').toLowerCase().split(/[^a-zÀ-ɏ'’]+/)) if (w) names.add(norm(w)); };
    for (const p of notes.keys()) add(nameOf(p));
    for (const T of [people, places, links, trackers, lists, recipes, movies, books, areas]) for (const o of T.values()) { add(o.name); if (o.nickname) add(o.nickname); }
    return names;
  }
  function flush() {
    timer = 0; if (!pend.size || !start()) return;
    const id = ++seq, list = [...pend]; pend.clear(); batches.set(id, list);
    worker.postMessage({ t: 'check', id, words: list });
  }
  return {
    on: () => LS.get('cortexui.spell', true) !== false && !failed,
    enabled: () => LS.get('cortexui.spell', true) !== false,
    setOn(v) { LS.set('cortexui.spell', !!v); notify(); },
    // true = fine, false = misspelled, undefined = not known yet (the answer comes through subscribe).
    check(w) {
      w = norm(w); const lw = w.toLowerCase();
      if (wordSet.has(w) || wordSet.has(lw) || ignored.has(lw) || nameWords().has(lw)) return true;
      const k = known.get(w); if (k !== undefined) return k;
      if (!pend.has(w) && ![...batches.values()].some(b => b.includes(w))) { pend.add(w); if (!timer) timer = setTimeout(flush, 40); }
      return undefined;
    },
    suggest(w) { if (!start()) return Promise.resolve([]); return new Promise(res => { const id = ++seq; asks.set(id, res); worker.postMessage({ t: 'suggest', id, word: norm(w) }); setTimeout(() => { if (asks.has(id)) { asks.delete(id); res([]); } }, 8000); }); },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    ignore(w) { ignored.add(norm(w).toLowerCase()); notify(); },
    words: () => words.slice(),
    setWords(list, local = false) {
      words = [...new Set(list.map(x => norm(String(x).trim())).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
      wordSet = new Set(words);
      if (worker) worker.postMessage({ t: 'words', words });
      known.clear(); notify();
      if (local) saveSpellDict();
    },
    refresh: notify
  };
})();
async function loadSpellDict() {
  SP.setWords(LS.get(K('cortexui.spelldict'), []) || []);
  if (api?.kind !== 'server') return;
  try {
    const r = await fetch(U('api/prefs?key=spell-dict'), { cache: 'no-store' }); if (!r.ok) return;
    const v = (await r.json()).value;
    if (Array.isArray(v) && JSON.stringify(v) !== JSON.stringify(SP.words())) { SP.setWords(v); LS.set(K('cortexui.spelldict'), SP.words()); }
  } catch {}
}
async function saveSpellDict() {
  LS.set(K('cortexui.spelldict'), SP.words());
  if (api?.kind === 'server') try { const r = await fetch(U('api/prefs?key=spell-dict'), { method: 'PUT', headers: J, body: JSON.stringify(SP.words()) }); if (!r.ok) throw await fail(r); } catch (e) { toast('Could not save the dictionary: ' + e.message); }
}
function addToDictionary(w) {
  SP.setWords([...SP.words(), w], true);
  toast(`Added “${w}” to the dictionary.`, 'Undo', () => SP.setWords(SP.words().filter(x => x !== w), true));
}
// Keep a replacement's capitals the way the original word had them.
function likeCase(orig, w) {
  if (orig.length > 1 && orig === orig.toUpperCase()) return w.toUpperCase();
  if (orig[0] && orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase()) return w[0].toUpperCase() + w.slice(1);
  return w;
}
let thesP = null;
function loadThesaurus() {
  return thesP ||= (async () => {
    const r = await fetch(new URL('vendor/thesaurus.json.gz', document.baseURI).href);
    if (!r.ok) throw new Error('the thesaurus could not be loaded (' + r.status + ')');
    const raw = new Uint8Array(await r.arrayBuffer());
    // Gzipped on disk; a proxy may already have unpacked it.
    const text = raw[0] === 0x1f && raw[1] === 0x8b ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : new TextDecoder().decode(raw);
    return JSON.parse(text);
  })().catch(e => { thesP = null; throw e; });
}
// The dictionary form to look up: "running" → "run", "cities" → "city", "happier" → "happy".
function thesForms(w) {
  w = w.toLowerCase().replace(/[’']s$/, ''); const out = [w];
  const add = x => { if (x && x.length > 1 && !out.includes(x)) out.push(x); };
  const dbl = x => (/([bdgklmnprt])\1$/.test(x) ? x.slice(0, -1) : null);
  if (w.endsWith('ies')) add(w.slice(0, -3) + 'y');
  if (w.endsWith('es')) add(w.slice(0, -2));
  if (w.endsWith('s')) add(w.slice(0, -1));
  if (w.endsWith('ied')) add(w.slice(0, -3) + 'y');
  if (w.endsWith('ed')) { const b = w.slice(0, -2); add(b); add(b + 'e'); add(dbl(b)); }
  if (w.endsWith('ing')) { const b = w.slice(0, -3); add(b); add(b + 'e'); add(dbl(b)); }
  if (w.endsWith('ier')) add(w.slice(0, -3) + 'y');
  if (w.endsWith('iest')) add(w.slice(0, -4) + 'y');
  if (w.endsWith('er')) { const b = w.slice(0, -2); add(b); add(b + 'e'); add(dbl(b)); }
  if (w.endsWith('est')) { const b = w.slice(0, -3); add(b); add(b + 'e'); add(dbl(b)); }
  if (w.endsWith('ly')) add(w.slice(0, -2));
  return out;
}
// Meanings of a word with their synonyms: { base, senses: [{ pos, gloss, words, related }] }.
async function synonymsOf(word) {
  const T = await loadThesaurus();
  for (const f of thesForms(word)) {
    const ids = T.i[f]; if (!ids?.length) continue;
    const seen = new Set([f]), senses = [];
    for (const id of ids) {
      const [pos, ws, gloss, rel] = T.s[id];
      const words = ws.split('|').filter(x => !seen.has(x.toLowerCase()));
      words.forEach(x => seen.add(x.toLowerCase()));
      const related = (rel ? rel.split('|') : []).filter(x => !seen.has(x.toLowerCase()));
      related.forEach(x => seen.add(x.toLowerCase()));
      if (words.length || related.length) senses.push({ pos, gloss, words, related });
    }
    return { base: f, senses };
  }
  return { base: word.toLowerCase(), senses: [] };
}
const POS_NAME = { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb' };
// Spelling settings: turn the checker on or off (this device) and edit this workspace's dictionary.
function openSpelling() {
  document.getElementById('spdlg')?.remove();
  const box = document.createElement('div'); box.className = 'modal'; box.id = 'spdlg';
  box.innerHTML = `<form class="box" role="dialog" aria-label="Spelling and dictionary"><h2>Spelling and dictionary</h2>
    <label class="chk"><input type="checkbox" class="spon"${SP.enabled() ? ' checked' : ''}> Check spelling as I type (on this device)</label>
    <p class="hint">Right-click an underlined word for suggestions, or any word for synonyms. Words you add are kept for this workspace on every device. Names of people, places and pages are never flagged.</p>
    <div class="spadd"><input class="spnew" placeholder="Add a word…" aria-label="Add a word" spellcheck="false" maxlength="60"><button type="submit">Add</button></div>
    <input type="search" class="spq" placeholder="Search your words" aria-label="Search your words">
    <ul class="splist"></ul>
    <div class="row"><button type="button" class="primary spx">Done</button></div></form>`;
  document.body.append(box);
  const list = box.querySelector('.splist'), q = box.querySelector('.spq');
  const paint = () => {
    const f = q.value.trim().toLowerCase(), ws = SP.words().filter(w => !f || w.toLowerCase().includes(f));
    q.hidden = SP.words().length < 8;
    list.innerHTML = ws.length ? ws.map(w => `<li><span>${esc(w)}</span><button type="button" class="icon" data-w="${esc(w)}" aria-label="Remove ${esc(w)}" title="Remove">✕</button></li>`).join('')
      : `<li class="none">${SP.words().length ? 'No word like that.' : 'No words added yet.'}</li>`;
  };
  paint();
  const close = () => { box.remove(); document.removeEventListener('keydown', key, true); };
  const guard = guardModal(box, close);
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); guard.esc(e); } };
  document.addEventListener('keydown', key, true);
  box.querySelector('.spx').addEventListener('click', close);
  box.querySelector('.spon').addEventListener('change', e => SP.setOn(e.target.checked));
  q.addEventListener('input', paint);
  list.addEventListener('click', e => { const b = e.target.closest('button[data-w]'); if (!b) return; SP.setWords(SP.words().filter(w => w !== b.dataset.w), true); paint(); });
  box.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const inp = box.querySelector('.spnew'), w = inp.value.trim();
    if (!w) return;
    if (/\s/.test(w)) return toast('Add one word at a time.');
    SP.setWords([...SP.words(), w], true); inp.value = ''; paint();
  });
}
const tm = document.createElement('div'); tm.id = 'tmenu'; tm.setAttribute('role', 'menu'); tm.hidden = true; document.body.append(tm);
let tctx = null; // { Q, from, to, text, md, blocks, whole, highlighted, x, y }
const TM_FORMATS = [
  ['text', 'Text', 'Plain paragraph', '¶'], ['h1', 'Heading 1', 'Big section title', 'H1'], ['h2', 'Heading 2', 'Medium section title', 'H2'], ['h3', 'Heading 3', 'Small section title', 'H3'],
  ['bullet', 'Bulleted list', 'One item per line', '•'], ['ordered', 'Numbered list', '1, 2, 3…', '1.'], ['task', 'Task list', 'Things to tick off', '☐'],
  ['quote', 'Quote', 'Set it apart', '❝'], ['code', 'Code block…', 'Pick a language', '{ }']
];
const TM_STYLES = [['bold', 'Bold', 'Ctrl+B', 'B'], ['italic', 'Italic', 'Ctrl+I', 'I'], ['strike', 'Strikethrough', '', 'S'], ['icode', 'Inline code', '', '`'], ['clear', 'Clear styling', 'Bold, italic, highlight…', '⌫']];
const tmBtn = (a, v, t, d, ic, cls = '') => `<button type="button" class="topt${cls}" role="menuitem" data-a="${a}" data-v="${esc(v)}" data-s="${esc((t + ' ' + d).toLowerCase())}"><i>${ic}</i><span><b>${esc(t)}</b>${d ? `<small>${esc(d)}</small>` : ''}</span></button>`;
function tmMain() {
  const c = tctx, many = c.blocks > 1 ? ` (${c.blocks} blocks)` : '', w = c.word;
  const bad = w?.bad && w.from === c.from && w.to === c.to;
  tm.innerHTML = (bad
      ? `<p class="tmwhat">“${esc(w.text)}” is not in the dictionary</p><div class="tmsugs"><p class="tmtip">Looking for suggestions…</p></div>`
        + tmBtn('spadd', w.text, 'Add to dictionary', 'Never flag it again in this workspace', '+') + tmBtn('spign', w.text, 'Ignore', 'Until CortexUI is reloaded', '–') + '<hr>'
      : `<p class="tmwhat">${esc(c.text.replace(/\s+/g, ' ').slice(0, 60))}${c.text.length > 60 ? '…' : ''}</p>`)
    + tmBtn('hl', c.highlighted ? 'off' : 'on', c.highlighted ? 'Remove highlight' : 'Highlight', c.block ? 'This whole line' + many : 'The selected text', '<span class="tmhl">ab</span>')
    + tmBtn('convert', '', 'Convert to…', 'Page, person, list item, heading, code…', '⇄', ' more')
    + (w && !w.bad ? tmBtn('syn', w.text, 'Synonyms…', `Other words for “${w.text}”`, '≈', ' more') : '')
    + '<hr>' + tmBtn('copy', '', 'Copy', '', '⧉') + tmBtn('cut', '', 'Cut', '', '✂')
    + '<hr>' + tmBtn('all', '', 'See all highlights', allHighlights().length ? plural(allHighlights().length, 'highlight') : '', '☰')
    + '<p class="tmtip">Shift + right-click for the browser’s menu</p>';
  if (bad) SP.suggest(w.text).then(list => {
    const box = tctx === c && tm.querySelector('.tmsugs'); if (!box) return;
    box.innerHTML = list.length ? '<h4>Suggestions</h4>' + list.map((x, i) => tmBtn('sp', likeCase(w.text, x), likeCase(w.text, x), i ? '' : 'Replace “' + w.text + '”', '→', ' tmsug')).join('') : '<p class="tmtip">No suggestions.</p>';
    tmPlace();
  });
}
function tmSyn() {
  const c = tctx, w = c.word;
  tm.innerHTML = `<div class="tmhead"><button type="button" class="tmback" data-a="back" aria-label="Back">‹</button><input class="tmq" placeholder="Synonyms of ${esc(w.text)}…" aria-label="Filter synonyms"></div><div class="tmscroll tmsyn"><p class="tmtip">Opening the thesaurus…</p></div>`;
  setTimeout(() => tm.querySelector('.tmq')?.focus({ preventScroll: true }), 0);
  synonymsOf(w.text).then(({ base, senses }) => {
    const box = tctx === c && tm.querySelector('.tmsyn'); if (!box) return;
    const note = base !== w.text.toLowerCase() ? `<p class="tmtip">Words for “${esc(base)}”</p>` : '';
    box.innerHTML = senses.length ? note + senses.slice(0, 14).map(S => `<h4 class="tmsense" title="${esc(S.gloss)}">${POS_NAME[S.pos]} · <span>${esc(S.gloss)}</span></h4>`
        + S.words.map(x => tmBtn('syr', likeCase(w.text, x), likeCase(w.text, x), '', '≈')).join('')
        + S.related.slice(0, 6).map(x => tmBtn('syr', likeCase(w.text, x), likeCase(w.text, x), S.pos === 'a' ? '' : 'broader', '~')).join('')).join('')
        + '<p class="none tmnone" hidden>No synonym like that.</p>'
      : `<p class="tmtip">No synonyms for “${esc(w.text)}”.</p>`;
    tmPlace();
  }, e => { const box = tctx === c && tm.querySelector('.tmsyn'); if (box) box.innerHTML = `<p class="tmtip">Sorry, ${esc(e.message)}.</p>`; });
}
function tmConvert() {
  const objs = [...QUICK_TYPES].sort((a, b) => (b.type === 'page') - (a.type === 'page')).map(T => tmBtn('obj', T.type, T.type === 'page' ? 'Page' : T.label[0].toUpperCase() + T.label.slice(1), 'New ' + T.label + ', a link stays here', `<svg><use href="#${T.icon}"/></svg>`, ' is' + T.type));
  tm.innerHTML = `<div class="tmhead"><button type="button" class="tmback" data-a="back" aria-label="Back">‹</button><input class="tmq" placeholder="Convert to…" aria-label="Convert to"></div><div class="tmscroll">`
    + `<h4>Object</h4>${objs.join('')}${tmBtn('listitem', '', 'Item on a list…', 'Pick the list and heading', '<svg><use href="#i-list"/></svg>', ' islist')}`
    + `<h4>Format</h4>${TM_FORMATS.map(f => tmBtn('fmt', f[0], f[1], f[2], f[3])).join('')}`
    + `<h4>Style</h4>${TM_STYLES.map(f => tmBtn('fmt', f[0], f[1], f[2], `<span class="tms-${f[0]}">${f[3]}</span>`)).join('')}`
    + `<p class="none tmnone" hidden>Nothing by that name.</p></div>`;
  setTimeout(() => tm.querySelector('.tmq')?.focus({ preventScroll: true }), 0);
}
function tmLangs() {
  const L = (window.CortexEditor && CortexEditor.LANGS) || [['', 'Plain text']];
  const last = LS.get('cortexui.codelang', '');
  const list = [...L].sort((a, b) => (b[0] === last) - (a[0] === last));
  tm.innerHTML = `<div class="tmhead"><button type="button" class="tmback" data-a="convert" aria-label="Back">‹</button><input class="tmq" placeholder="Language…" aria-label="Code language"></div><div class="tmscroll">`
    + list.map(([k, t]) => tmBtn('lang', k, t, k === last ? 'Used last' : '', '{ }')).join('') + `<p class="none tmnone" hidden>No such language.</p></div>`;
  setTimeout(() => tm.querySelector('.tmq')?.focus({ preventScroll: true }), 0);
}
function tmPlace() {
  const { x, y } = tctx, w = tm.offsetWidth, h = tm.offsetHeight;
  tm.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
  tm.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  tmMark(tm.querySelector('.topt:not([hidden])'));
}
function tmMark(b) { tm.querySelectorAll('.topt.on').forEach(x => x.classList.remove('on')); if (b) { b.classList.add('on'); b.scrollIntoView({ block: 'nearest' }); } }
function showTextMenu(Q, info) {
  hideCtx(); hideAc();
  tctx = { Q, ...info };
  tmMain(); tm.hidden = false; tmPlace();
}
function hideTextMenu() { tm.hidden = true; tctx = null; }
document.addEventListener('mousedown', e => { if (!tm.hidden && !tm.contains(e.target)) hideTextMenu(); }, true);
addEventListener('resize', () => hideTextMenu());
document.addEventListener('scroll', e => { if (!tm.hidden && !tm.contains(e.target)) hideTextMenu(); }, true);
// Buttons keep the note's selection (and focus) instead of taking it.
tm.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
tm.addEventListener('mousemove', e => { const b = e.target.closest('.topt'); if (b && !b.classList.contains('on')) tmMark(b); });
tm.addEventListener('input', e => {
  if (!e.target.classList.contains('tmq')) return;
  const q = e.target.value.trim().toLowerCase();
  let n = 0;
  tm.querySelectorAll('.topt').forEach(b => { const ok = !q || b.dataset.s.split(/\s+/).some(w => w.startsWith(q)) || b.dataset.s.includes(q); b.hidden = !ok; if (ok) n++; });
  tm.querySelectorAll('h4').forEach(h => { let x = h.nextElementSibling, any = false; while (x && x.tagName !== 'H4') { if (x.classList.contains('topt') && !x.hidden) any = true; x = x.nextElementSibling; } h.hidden = !any; });
  tm.querySelector('.tmnone').hidden = !!n;
  tmMark(tm.querySelector('.topt:not([hidden])'));
});
tm.addEventListener('keydown', e => {
  const bs = [...tm.querySelectorAll('.topt:not([hidden])')], i = bs.indexOf(tm.querySelector('.topt.on'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); tmMark(bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]); }
  else if (e.key === 'Enter') { e.preventDefault(); tm.querySelector('.topt.on')?.click(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const b = tm.querySelector('.tmback'); if (b && !e.target.value) b.click(); else if (b) { e.target.value = ''; e.target.dispatchEvent(new Event('input', { bubbles: true })); } else { const Q = tctx?.Q; hideTextMenu(); Q?.rich?.editor.commands.focus(); } }
  else if (e.key === 'ArrowLeft' && !e.target.value && tm.querySelector('.tmback')) { e.preventDefault(); tm.querySelector('.tmback').click(); }
});
// Keys while the menu is open but the note still has focus (the first screen has no search box).
document.addEventListener('keydown', e => {
  if (tm.hidden || tm.contains(e.target)) return;
  if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'ArrowRight'].includes(e.key)) {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'ArrowRight') { if (['convert', 'syn'].includes(tm.querySelector('.topt.on')?.dataset.a)) tm.querySelector('.topt.on').click(); return; }
    tm.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true }));
  } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) hideTextMenu();
}, true);
tm.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !tctx) return;
  const c = tctx, R = c.Q.rich, a = b.dataset.a, v = b.dataset.v;
  if (a === 'back') { tmMain(); return tmPlace(); }
  if (a === 'convert') { tmConvert(); return tmPlace(); }
  if (a === 'fmt' && v === 'code') { tmLangs(); return tmPlace(); }
  if (a === 'syn') { tmSyn(); return tmPlace(); }
  hideTextMenu();
  if (a === 'spadd') { addToDictionary(v); R?.editor.commands.focus(); return; }
  if (a === 'spign') { SP.ignore(v); R?.editor.commands.focus(); return; }
  if (a === 'sp' || a === 'syr') {
    const w = c.word;
    if (!R || c.Q.rich !== R || R.editor.state.doc.textBetween(w.from, w.to) !== w.text) return toast('The note changed in the meantime. Try again.');
    return R.replaceText(w.from, w.to, v);
  }
  if (a === 'all') return open('@highlights');
  if (!R || c.Q.rich !== R || !stillThere(c)) return toast('The note changed in the meantime. Try again.');
  if (a === 'hl') { R.setHighlight(c.from, c.to, v === 'on'); return; }
  if (a === 'copy' || a === 'cut') {
    R.editor.commands.focus();
    let ok = false; try { ok = document.execCommand(a); } catch {}
    if (!ok) { navigator.clipboard?.writeText(c.text).then(() => { if (a === 'cut') R.removeRange(c.from, c.to); }, () => toast('Copying needs Ctrl+C here.')); }
    return;
  }
  if (a === 'fmt') return R.format(c.from, c.to, v);
  if (a === 'lang') { LS.set('cortexui.codelang', v); return R.format(c.from, c.to, 'code', v); }
  if (a === 'obj') return convertToObject(c, quickType(v));
  if (a === 'listitem') return convertToList(c);
});
// The range still holds the same text (nothing else changed the note while the menu was open).
function stillThere(c) { try { return c.Q.rich.rangeInfo(c.from, c.to).text === c.text; } catch { return false; } }
function onTextMenu(Q, info) { if (!info.text.trim()) return; showTextMenu(Q, info); }

// ----- Convert to an object -----
// A name from the text: its first line, cut at the end of the first sentence and to about 60 characters.
const nameFromText = t => {
  let l = (t.split('\n').map(s => s.trim()).find(Boolean) || '').replace(/[\[\]|#^]/g, '').replace(/\s+/g, ' ').trim();
  const dot = l.search(/[.!?](\s|$)/); if (dot > 0 && dot < l.length - 1) l = l.slice(0, dot);
  if (l.length > 60) { const cut = l.lastIndexOf(' ', 60); l = l.slice(0, cut > 20 ? cut : 60) + '…'; }
  return l.replace(/[.…]+$/, '').trim();
};
const takesBody = T => T.type === 'page' || !!T.fromText || (!!T.blank && 'notes' in T.blank());
async function convertToObject(c, T) {
  if (!T) return;
  const t = c.text.trim(), name = nameFromText(t);
  // A web address alone becomes a link (or recipe) the usual way: its page fills in the details.
  if ((T.type === 'link' || T.type === 'recipe') && isWebAddr(t)) return finishConvert(c, T, t, '', true);
  // A short single line becomes the name straight away; anything longer asks for a name first.
  const simple = t === name && t.length <= 60 && okName(quickName(T.type, name)) && !!cleanPath(name);
  if (simple) return finishConvert(c, T, name, '', true);
  convertDialog(c, T, name);
}
function convertDialog(c, T, name) {
  const box = document.createElement('div'); box.className = 'modal'; box.id = 'cvdlg';
  const body = takesBody(T), label = T.type === 'page' ? 'page' : T.label;
  box.innerHTML = `<form class="box" role="dialog" aria-label="Convert to ${esc(label)}"><h2>Convert to ${esc(label)}</h2>
    <label>Name<input class="cvname" value="${esc(name)}" maxlength="200" required></label>
    ${body ? `<label class="chk"><input type="checkbox" class="cvbody" checked> Move the text into the new ${esc(label)}${T.type === 'page' ? '' : '’s notes'}</label>` : `<p class="hint">Only the name is used; the rest of the text stays in this note.</p>`}
    <label class="chk"><input type="checkbox" class="cvlink" checked> Leave a [[link]] here${body ? ' in its place' : ''}</label>
    <div class="row"><button type="button" class="cvx">Cancel</button><button class="primary">Convert</button></div></form>`;
  document.body.append(box);
  const inp = box.querySelector('.cvname'); inp.focus(); inp.select();
  const close = () => { box.remove(); document.removeEventListener('keydown', key, true); };
  const guard = guardModal(box, close);
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); guard.esc(e); } };
  document.addEventListener('keydown', key, true);
  box.querySelector('.cvx').addEventListener('click', close);
  box.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const nm = inp.value.trim();
    if (!okName(quickName(T.type, nm)) || !cleanPath(nm)) return toast('A name cannot be empty or contain [ ] | # or ^.');
    const withBody = body && box.querySelector('.cvbody').checked, link = box.querySelector('.cvlink').checked;
    close();
    if (!stillThere(c)) return toast('The note changed in the meantime. Try again.');
    finishConvert(c, T, nm, withBody ? c.md : '', link, withBody);
  });
}
// Make the page or object, then put a link (or nothing) where the text was.
async function finishConvert(c, T, name, md, link = true, moved = false) {
  const R = c.Q.rich, target = await makeFromText(T, name, md);
  if (!target) return;
  if (!R || !stillThere(c)) return;
  if (link && (moved || c.text.trim() === name || isWebAddr(c.text.trim()))) R.replaceWithLink(c.from, c.to, target);
  else if (link) { const end = c.to; R.editor.chain().focus().insertContentAt(end, [{ type: 'text', text: ' ' }, { type: 'wikiLink', attrs: { target, heading: '', alias: null, embed: false } }]).run(); }
  else if (moved) R.removeRange(c.from, c.to);
}
// Returns the name the [[link]] should carry, or null when nothing was made.
async function makeFromText(T, name, md) {
  if (T.type === 'page') {
    const ex = getIdx().res(name);
    if (ex && isPage(ex) && !md) return getIdx().linkName(ex);
    const p = uniquePath(cleanPath(name) || 'Untitled');
    notes.set(p, { path: p, body: md ? md + '\n' : '', mtime: 0, base: 0 }); invalidate(); schedule(p, 0);
    for (const R of panes) { R.rich?.refreshLinks(); if (R.active === '@pages') paintPane(R); }
    renderSide();
    toast(`Made the page ${nameOf(p)}.`, 'Open it', () => open(p));
    return getIdx().linkName(p);
  }
  if (T.fromText) return T.fromText(name, md);
  if (T.create) { await quickCreate(T.type, name); return quickName(T.type, name); }
  const same = [...T.map().values()].find(x => x.name.toLowerCase() === name.toLowerCase());
  if (same) {
    if (md && 'notes' in T.blank()) {
      try { const saved = await api.saveObject({ ...same, notes: [same.notes, md].filter(Boolean).join('\n\n') }); T.map().set(saved.id, saved); invalidate(); }
      catch (e) { toast(`Could not add the text to ${same.name}: ${e.message}`); }
    }
    toast(`${same.name} is already in ${T.plural}; linked to it.`, 'Open', () => open(T.path(same.id)));
    return same.name;
  }
  let saved;
  try { saved = await api.saveObject({ ...T.blank(), type: T.type, name, ...(md && 'notes' in T.blank() ? { notes: md } : {}) }); }
  catch (e) { toast(`Could not add ${name}: ${e.message}`); return null; }
  T.map().set(saved.id, saved); invalidate();
  for (const R of panes) { R.rich?.refreshLinks(); if (isObj(R.active) && !R.edit) paintPane(R); }
  renderSide(); renderObjList();
  toast(`Added ${saved.name} to ${T.plural}.`, 'Add details', () => open(T.path(saved.id)));
  return saved.name;
}

// ----- Convert to items on a list -----
const itemLines = t => t.split('\n').map(s => s.replace(/^\s*(?:[-*+]\s+)?(?:\[[ xX/-]\]\s+)?(?:\d+[.)]\s+)?/, '').replace(/(🔺|⏫|🔼|🔽|⏬)|(📅|⏳|🛫|✅|❌|➕)️? ?\d{4}-\d{2}-\d{2}/gu, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
function convertToList(c) {
  const all = [...lists.values()].sort((a, b) => cmp(a.name, b.name));
  const guess = (rcLast && lists.get(rcLast.list)) || all.find(l => /grocer|shopping/i.test(l.name)) || all[0] || null;
  const st = { list: guess ? guess.id : '+', sec: guess && rcLast?.list === guess.id ? rcLast.sec : '' };
  const box = document.createElement('div'); box.className = 'modal'; box.id = 'cvlist';
  const secOpts = () => { const l = lists.get(st.list); return `<option value="">No heading</option>${(l?.sections || []).map(s => `<option value="${esc(s.id)}"${s.id === st.sec ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="+">New heading…</option>`; };
  const lines = itemLines(c.text);
  box.innerHTML = `<form class="box" role="dialog" aria-label="Convert to list items"><h2>Add to a list</h2>
    <p class="hint">Each line becomes one item. Items already on the list come back instead of being added twice.</p>
    <label>List<select class="cvl">${all.map(l => `<option value="${esc(l.id)}"${l.id === st.list ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}<option value="+"${st.list === '+' ? ' selected' : ''}>New list…</option></select></label>
    <label class="cvnl"${st.list === '+' ? '' : ' hidden'}>Name of the new list<input class="cvnli" value="${all.length ? '' : 'Groceries'}" maxlength="120"></label>
    <label class="cvsl"${st.list === '+' ? ' hidden' : ''}>Under heading<select class="cvs">${secOpts()}</select></label>
    <label>Items<textarea class="cvitems" rows="${Math.min(8, Math.max(2, lines.length))}">${esc(lines.join('\n'))}</textarea></label>
    <label class="chk"><input type="checkbox" class="cvrm" checked> Take the text out of this note</label>
    <div class="row"><button type="button" class="cvx">Cancel</button><button class="primary">Add</button></div></form>`;
  document.body.append(box);
  box.querySelector('.cvl').focus();
  const close = () => { box.remove(); document.removeEventListener('keydown', key, true); };
  const guard = guardModal(box, close);
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); guard.esc(e); } };
  document.addEventListener('keydown', key, true);
  box.querySelector('.cvx').addEventListener('click', close);
  box.addEventListener('change', e => {
    const t = e.target;
    if (t.classList.contains('cvl')) { st.list = t.value; st.sec = ''; box.querySelector('.cvnl').hidden = st.list !== '+'; box.querySelector('.cvsl').hidden = st.list === '+'; box.querySelector('.cvs').innerHTML = secOpts(); if (st.list === '+') box.querySelector('.cvnli').focus(); }
    if (t.classList.contains('cvs')) {
      if (t.value === '+') { const nm = prompt('Name of the new heading (a store, say)')?.trim(); st.sec = nm ? '+' + nm.slice(0, 100) : ''; t.innerHTML = secOpts() + (st.sec ? `<option value="${esc(st.sec)}" selected>${esc(st.sec.slice(1))}</option>` : ''); if (!st.sec) t.value = ''; }
      else st.sec = t.value;
    }
  });
  box.querySelector('form').addEventListener('submit', async e => {
    e.preventDefault();
    const items = itemLines(box.querySelector('.cvitems').value).map(s => s.slice(0, 300));
    if (!items.length) return toast('Nothing to add.');
    const b = box.querySelector('.primary'); b.disabled = true;
    let l = lists.get(st.list);
    if (st.list === '+') {
      const nm = box.querySelector('.cvnli').value.trim();
      if (!okName(nm)) { b.disabled = false; return toast('Give the new list a name without [ ] | # or ^.'); }
      l = [...lists.values()].find(x => x.name.toLowerCase() === nm.toLowerCase());
      if (!l) { try { l = await api.saveObject({ ...blankList(), type: 'list', name: nm }); lists.set(l.id, l); invalidate(); } catch (err) { b.disabled = false; return toast('Could not add the list: ' + err.message); } }
    }
    const remove = box.querySelector('.cvrm').checked;
    const ops = []; let sec = st.sec;
    if (sec.startsWith('+')) { const nm = sec.slice(1), have = l.sections.find(s => lkey(s.name) === lkey(nm)); if (have) sec = have.id; else { sec = lrid(); ops.push({ op: 'addSec', sid: sec, name: nm }); } }
    let back = 0;
    for (const it of items) { const same = l.items.find(x => lkey(x.text) === lkey(it)); if (same) back++; ops.push({ op: 'add', iid: same ? same.id : lrid(), text: it, sec }); }
    rcLast = { list: l.id, sec: sec || '' }; LS.set('cortexui.rclist', rcLast);
    close();
    if (remove && stillThere(c)) c.Q.rich.removeRange(c.from, c.to);
    await listOp(l.id, ops);
    renderSide();
    const where = sec ? ` · ${secName(lists.get(l.id) || l, sec) || st.sec.slice(1)}` : '';
    toast(`Added ${plural(items.length - back, 'item')} to ${l.name}${where}${back ? `, put back ${back} already there` : ''}.`, 'Open the list', () => open(listPath(l.id)));
  });
}

// ---------- start ----------
(async () => {
  let data;
  try {
    // Which workspace: the one asked for, or the last one used, or the first. The server says which it picked.
    const r = await fetch(U('api/workspaces'), { cache: 'no-store' });
    if (!r.ok) throw new Error('No API');
    const w = await r.json();
    workspaces = w.workspaces; WS = w.current; LS.set('cortexui.ws', WS);
    data = await serverApi.load(); api = serverApi;
  } catch {
    api = localApi; data = await localApi.load(); workspaces = [];
    const b = $('#banner'); b.hidden = false;
    b.textContent = 'Preview: what you write here is kept in this browser only. Run the CortexUI server to keep it in its database.';
  }
  renderWs();
  lastLoad = Date.now(); files = data.files || []; setFileInfo(data.fileInfo);
  for (const r of data.notes) notes.set(r.path, { path: r.path, body: r.body, mtime: r.mtime, base: r.mtime, created: r.created });
  for (const o of data.objects || []) objMap(o.type)?.set(o.id, o);
  objOrder = LS.get(K('cortexui.objorder'), null) || objOrder; loadObjOrder();
  objHidden = LS.get(K('cortexui.objhidden'), null) || []; loadObjHidden();
  dayTitles = LS.get(K('cortexui.daytitles'), {}) || {}; loadDayTitles();
  noteAreas = LS.get(K('cortexui.noteareas'), {}) || {}; loadNoteAreas();
  noteFavs = LS.get(K('cortexui.notefavs'), {}) || {}; loadNoteFavs();
  blPrefs = LS.get(K('cortexui.pagelayouts'), {}) || {}; loadBl();
  afPrefs = LS.get(K('cortexui.listfilters'), {}) || {}; loadAf();
  loadSpellDict();
  linksView = LS.get(K('cortexui.linksview'), linksView); linksSort = LS.get(K('cortexui.linkssort'), linksSort); loadLinksView();
  filesView = LS.get(K('cortexui.filesview'), filesView); filesSort = LS.get(K('cortexui.filessort'), filesSort); loadFilesView();
  setWhere('ok'); api.watch(onRemote);
  document.body.classList.remove('loading');
  // Restore the panes and tabs from last time, or open one page when this browser tab was opened as #open=<page>.
  let hashP = null;
  const hm = location.hash.match(/^#open=(.+)$/);
  if (hm) { try { hashP = decodeURIComponent(hm[1]); } catch {} }
  const L = hashP ? null : LS.get(K('cortexui.layout'), null);
  persistLayout = !hashP;
  if (hashP && exists(hashP)) { ensureDaily(hashP); makePane({ tabs: [hashP], active: hashP }); }
  else if (Array.isArray(L?.panes)) for (const s of L.panes.slice(0, 4)) if ((s.tabs || []).some(exists)) makePane(s);
  if (!panes.length) makePane({});
  P = panes[L?.focus] || panes[0];
  layoutPanes(); markModes();
  for (const Q of panes) paintPane(Q);
  focusPane(P, true); showView('note');
  if (lists.size) queueListSync(1500);
  // The Daily notes dashboard is home: every visit starts there, in a tab of its own beside what was open before.
  if (!hashP) setActive(P, '@daily', { newTab: !P.tabs.includes('@daily') && !!P.active });
})();
// ---------- install as an app (PWA) ----------
// Browsers install CortexUI as a desktop or phone app from its manifest. They only do that on a secure address:
// https, or http://localhost on the computer that runs CortexUI.
let installEvt = null;
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
if (new URLSearchParams(location.search).has('signin')) history.replaceState(null, '', location.pathname + location.hash);
if ('serviceWorker' in navigator && isSecureContext) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
addEventListener('appinstalled', () => { installEvt = null; $('#instm').hidden = true; toast('CortexUI is installed. Find it in your Start menu, dock or app list.'); });
const esc1 = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function openInstall() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const safari = /Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua), firefox = /Firefox\//.test(ua);
  const here = location.origin, port = location.port ? ':' + location.port : '';
  let html;
  $('#instGo').hidden = true;
  if (installed()) html = '<p>You are already using CortexUI as an installed app.</p>';
  else if (!isSecureContext) html =
    `<p>Browsers only install apps from a secure address, and <code>${esc1(here)}</code> is plain http.</p>` +
    `<p><b>On the computer that runs CortexUI</b>, open <code>http://localhost${esc1(port)}</code> instead and choose Install CortexUI again.</p>` +
    '<p><b>On your other devices</b>, reach CortexUI over https, for example with Tailscale, Caddy or another reverse proxy. The CortexUI README shows how.</p>';
  else if (installEvt) { html = '<p>CortexUI opens in its own window, with its own icon in your Start menu, dock or app list. Your notes stay on your CortexUI server.</p>'; $('#instGo').hidden = false; }
  else if (ios) html = '<ol><li>Tap the Share button in Safari.</li><li>Choose <b>Add to Home Screen</b>.</li></ol>';
  else if (safari) html = '<p>In Safari, open the <b>File</b> menu and choose <b>Add to Dock</b>.</p>';
  else if (firefox) html = '<p>Firefox on computers can\'t install sites as apps. Open CortexUI in Chrome, Edge or Safari to install it.</p>';
  else html = '<p>Use the install icon at the right end of the address bar, or open the browser menu and choose <b>Install CortexUI</b> (in Edge: <b>Apps</b>, then <b>Install this site as an app</b>).</p>';
  $('#instHint').innerHTML = html;
  $('#instm').hidden = false;
  ($('#instGo').hidden ? $('#instClose') : $('#instGo')).focus();
}
$('#instGo').addEventListener('click', async () => {
  if (!installEvt) return;
  const e = installEvt; installEvt = null;
  e.prompt();
  try { await e.userChoice; } catch {}
  $('#instm').hidden = true;
});
$('#instClose').addEventListener('click', () => { $('#instm').hidden = true; });
$('#instm').addEventListener('mousedown', e => { if (e.target.id === 'instm') $('#instm').hidden = true; });
$('#instm').addEventListener('keydown', e => { if (e.key === 'Escape') $('#instm').hidden = true; });
// Built-in lists that cover every kind of object learn about custom entries too.
AREA_KINDS.push(['custom', 'Custom objects', 'i-page', customPath]);
FAV_KINDS.push(['custom', 'Custom objects', 'i-page']);


// ---------- page layout for the built-in objects ----------
// Every person page (and place, link, ...) is built by its own code; this rearranges the finished page:
// its sections can be moved up or down or hidden, for all pages of that kind at once. Kept in the
// ---------- Advanced filters on object list pages (v18.8) ----------
// Every object list page (People, Places, Links, Recipes, Lists, Areas, Trackers, Pages, Atomic notes, Files,
// Favorites and every custom object) gets a filter bar under its heading: rules on the page's properties, all
// of which (or any of which) must match, plus saved, named views. Kept per page in the workspace pref
// 'list-filters' as { pageKey: { m: 'all'|'any', r: [{ f, op, v }], v: active view id, views: [{ id, n, m, r }] } }.
// Rules hide cards and rows after the page draws them (class .afout), so search and category chips keep working.
let afPrefs = {};
const AF_OPS = {
  text: [['has', 'contains'], ['nhas', 'does not contain'], ['is', 'is'], ['isnt', 'is not'], ['set', 'is not empty'], ['empty', 'is empty']],
  choice: [['in', 'is any of'], ['nin', 'is none of'], ['set', 'is not empty'], ['empty', 'is empty']],
  multi: [['any', 'has any of'], ['all', 'has all of'], ['none', 'has none of'], ['set', 'is not empty'], ['empty', 'is empty']],
  num: [['ge', 'is at least'], ['le', 'is at most'], ['gt', 'is more than'], ['lt', 'is less than'], ['eq', 'is'], ['ne', 'is not'], ['set', 'is not empty'], ['empty', 'is empty']],
  date: [['next', 'is in the next'], ['last', 'is in the last'], ['today', 'is today'], ['before', 'is before'], ['after', 'is after'], ['on', 'is on'], ['past', 'is in the past'], ['future', 'is in the future'], ['set', 'is not empty'], ['empty', 'is empty']],
  bool: [['yes', 'is yes'], ['no', 'is no']]
};
const AF_NOVAL = new Set(['set', 'empty', 'today', 'past', 'future', 'yes', 'no']);
const afDay = v => (v == null || v === '' ? '' : typeof v === 'number' ? (v ? localDate(new Date(v)) : '') : v instanceof Date ? localDate(v) : String(v).slice(0, 10));
const afUniq = vals => [...new Set(vals.flat().filter(x => x != null && x !== ''))].sort((a, b) => cmp(String(a), String(b))).map(x => ({ v: String(x), l: String(x) }));
// Fields every object has: favorite, areas, created, changed.
function afCommon(get) {
  return [
    { id: 'fav', l: 'Favorite', k: 'bool', get: p => isFav(p) },
    { id: 'areas', l: 'Areas', k: 'multi', get: p => areasOf(p), opts: () => [...areas.values()].sort((a, b) => cmp(a.name, b.name)).map(o => ({ v: o.id, l: (o.icon ? o.icon + ' ' : '') + o.name })) },
    { id: 'created', l: 'Created', k: 'date', get: p => afDay(get(p)?.created) },
    { id: 'mtime', l: 'Changed', k: 'date', get: p => afDay(get(p)?.mtime) }
  ];
}
// The fields one list page can filter on, or null when the page has no filters.
function afFields(key) {
  if (!key) return null;
  const O = p => objRef(p)?.o, N = p => notes.get(p), name = { id: 'name', l: 'Name', k: 'text', get: p => O(p)?.name || '' };
  const t = (id, l, get = p => O(p)?.[id]) => ({ id, l, k: 'text', get });
  const ch = (id, l, get = p => O(p)?.[id], all) => ({ id, l, k: 'choice', get, opts: () => afUniq(all()) });
  const mu = (id, l, get, all) => ({ id, l, k: 'multi', get, opts: () => afUniq(all()) });
  const nu = (id, l, get) => ({ id, l, k: 'num', get });
  const dt = (id, l, get) => ({ id, l, k: 'date', get });
  const bo = (id, l, get) => ({ id, l, k: 'bool', get });
  const vals = m => [...m.values()];
  switch (key) {
    case '@people': return [name, t('nickname', 'Nickname'), ch('relationship', 'Relationship', undefined, () => vals(people).map(o => o.relationship)),
      dt('birthday', 'Birthday', p => O(p)?.birthday || ''), dt('nextbd', 'Next birthday', p => afDay(nextYearly(O(p)?.birthday)?.next)),
      mu('likes', 'Likes', p => O(p)?.likes || [], () => vals(people).map(o => o.likes || [])), t('address', 'Address'),
      t('notes', 'Notes'), bo('photo', 'Has a photo', p => !!O(p)?.photo), ...afCommon(O)];
    case '@places': return [name, ch('category', 'Category', undefined, () => vals(places).map(o => o.category)), t('address', 'Address'), t('hours', 'Hours'), t('notes', 'Notes'), ...afCommon(O)];
    case '@links': return [{ ...name, l: 'Title' }, t('url', 'Address'), ch('site', 'Site', undefined, () => vals(links).map(o => o.site)),
      mu('tags', 'Tags', p => O(p)?.tags || [], () => vals(links).map(o => o.tags || [])), t('description', 'Description'), t('notes', 'Notes'), ...afCommon(O)];
    case '@recipes': return [name, ch('category', 'Category', undefined, () => vals(recipes).map(o => o.category)), ch('cuisine', 'Cuisine', undefined, () => vals(recipes).map(o => o.cuisine)),
      mu('tags', 'Tags', p => O(p)?.tags || [], () => vals(recipes).map(o => o.tags || [])), nu('rating', 'Rating', p => O(p)?.rating || null),
      nu('total', 'Total time (min)', p => O(p)?.total ?? ((O(p)?.prep || 0) + (O(p)?.cook || 0) || null)), nu('servings', 'Servings', p => O(p)?.servings ?? null),
      nu('calories', 'Calories', p => O(p)?.nutrition?.calories ?? null), dt('made', 'Last made', p => (O(p)?.made || []).at(-1) || ''), t('author', 'Author'),
      t('ingredients', 'Ingredients', p => (O(p)?.ingredients || []).map(x => x.t || '').join('\n')), ...afCommon(O)];
    case '@movies': return [{ ...name, l: 'Title' }, ch('status', 'Status', p => MV_STATUS[O(p)?.status] || 'Not set', () => vals(movies).map(o => MV_STATUS[o.status] || 'Not set')), nu('year', 'Year', p => O(p)?.year ?? null),
      ch('own', 'Collection', p => MV_OWN[O(p)?.own] || 'Not set', () => vals(movies).map(o => MV_OWN[o.own] || 'Not set')), mu('formats', 'Formats', p => O(p)?.formats || [], () => vals(movies).map(o => o.formats || [])),
      mu('genres', 'Genres', p => O(p)?.genres || [], () => vals(movies).map(o => o.genres || [])), mu('directors', 'Director', p => O(p)?.directors || [], () => vals(movies).map(o => o.directors || [])),
      t('cast', 'Cast', p => (O(p)?.cast || []).join('\n')), nu('rating', 'My rating', p => O(p)?.rating || null), nu('score', 'Score (of 10)', p => O(p)?.score ?? null),
      nu('runtime', 'Runtime (min)', p => O(p)?.runtime ?? null), dt('watched', 'Last watched', p => (O(p)?.watched || []).at(-1) || ''),
      mu('tags', 'Tags', p => O(p)?.tags || [], () => vals(movies).map(o => o.tags || [])), t('description', 'Description'), t('notes', 'Notes'), ...afCommon(O)];
    case '@books': return [{ ...name, l: 'Title' }, ch('status', 'Status', p => BK_STATUS[O(p)?.status] || 'Not set', () => vals(books).map(o => BK_STATUS[o.status] || 'Not set')),
      mu('authors', 'Author', p => O(p)?.authors || [], () => vals(books).map(o => o.authors || [])), nu('year', 'First published', p => O(p)?.year ?? null), nu('pages', 'Pages', p => O(p)?.pages ?? null),
      ch('own', 'Your copy', p => BK_OWN[O(p)?.own] || 'Not set', () => vals(books).map(o => BK_OWN[o.own] || 'Not set')), mu('formats', 'Formats', p => O(p)?.formats || [], () => vals(books).map(o => o.formats || [])),
      mu('genres', 'Genres', p => O(p)?.genres || [], () => vals(books).map(o => o.genres || [])), ch('publisher', 'Publisher', undefined, () => vals(books).map(o => o.publisher)), t('series', 'Series'),
      nu('rating', 'My rating', p => O(p)?.rating || null), nu('score', "Readers' rating (of 5)", p => O(p)?.score ?? null), dt('read', 'Last finished', p => (O(p)?.read || []).at(-1) || ''), dt('started', 'Started reading', p => O(p)?.started || ''),
      t('isbn', 'ISBN'), mu('tags', 'Tags', p => O(p)?.tags || [], () => vals(books).map(o => o.tags || [])), t('description', 'Description'), t('notes', 'Notes'), ...afCommon(O)];
    case '@lists': return [name, nu('left', 'Items still to get', p => O(p)?.items.filter(x => !x.done).length ?? 0), nu('count', 'Items', p => O(p)?.items.length ?? 0),
      t('items', 'Item', p => (O(p)?.items || []).filter(x => !x.done).map(x => x.text).join('\n')),
      mu('sections', 'Sections', p => (O(p)?.sections || []).map(s => s.name), () => vals(lists).map(o => (o.sections || []).map(s => s.name))), ...afCommon(O)];
    case '@areas': return [name, t('description', 'Description'), bo('archived', 'Archived', p => !!O(p)?.archived), ...afCommon(O)];
    case '@trackers': return [name, ch('kind', 'Kind', undefined, () => vals(trackers).map(o => o.kind)), ch('period', 'Period', undefined, () => vals(trackers).map(o => o.period)),
      bo('today', 'Logged today', p => O(p)?.log?.[localDate()] != null), dt('last', 'Last logged', p => Object.keys(O(p)?.log || {}).sort().at(-1) || ''),
      dt('due', 'Due', p => O(p)?.due || ''), dt('start', 'Starts', p => O(p)?.start || ''), t('unit', 'Unit'), bo('archived', 'Archived', p => !!O(p)?.archived), ...afCommon(O)];
    case '@pages': case '@atomics': {
      const I = () => getIdx();
      return [{ id: 'name', l: 'Name', k: 'text', get: p => nameOf(p) }, ...(key === '@pages' ? [ch('folder', 'Folder', p => dirOf(p), () => pagePaths().map(dirOf))] : []),
        t('body', 'Text', p => N(p)?.body || ''), nu('links', 'Linked from (notes)', p => [...(I().back.get(p) || [])].filter(x => x !== p).length),
        nu('words', 'Words', p => (N(p)?.body.match(/\S+/g) || []).length),
        bo('fav', 'Favorite', p => isFav(p)), { ...afCommon(N)[1] }, dt('created', 'Created', p => afDay(N(p)?.created)), dt('mtime', 'Changed', p => afDay(N(p)?.mtime))];
    }
    case '@files': {
      const info = f => fileInfo.get(f) || {};
      return [{ id: 'name', l: 'Name', k: 'text', get: f => baseName(f) }, { id: 'kind', l: 'Kind', k: 'choice', get: f => KIND_LABEL[fileKind(f)], opts: () => Object.values(KIND_LABEL).map(x => ({ v: x, l: x })) },
        nu('size', 'Size (MB)', f => (info(f).size || 0) / 1048576), dt('added', 'Added', f => afDay(info(f).created)),
        nu('uses', 'Used in (count)', f => fileUses().get(f)?.size || 0), t('usedin', 'Used in', f => [...(fileUses().get(f) || [])].map(p => labelOf(p)).join('\n'))];
    }
    case '@favorites': return [{ id: 'name', l: 'Name', k: 'text', get: p => labelOf(p) },
      { id: 'type', l: 'Kind', k: 'choice', get: p => afKind(p), opts: () => afUniq(favPaths().map(afKind)) },
      { ...afCommon(O)[1] }, dt('mtime', 'Changed', p => afDay(mtimeOf(p) || O(p)?.mtime))];
  }
  const d = cxListId(key) && cxDef(cxListId(key));
  if (!d) return null;
  const V = (p, id) => O(p)?.v?.[id], entries = () => [...customs.values()].filter(o => o.def === d.id);
  const out = [{ ...name, l: d.title?.mode === 'pattern' ? 'Title' : 'Name' }];
  for (const pr of d.props) {
    const l = cxPropLabel(pr), id = 'p:' + pr.id;
    if (['text', 'url', 'email', 'phone', 'longtext'].includes(pr.type)) out.push(t(id, l, p => V(p, pr.id) || ''));
    else if (pr.type === 'relation') out.push(t(id, l, p => cxText(pr, V(p, pr.id))));
    else if (pr.type === 'number' || pr.type === 'rating') out.push(nu(id, l, p => (typeof V(p, pr.id) === 'number' ? V(p, pr.id) : null)));
    else if (pr.type === 'checkbox') out.push(bo(id, l, p => !!V(p, pr.id)));
    else if (pr.type === 'date') out.push(dt(id, l, p => V(p, pr.id) || ''));
    else if (pr.type === 'select') out.push({ id, l, k: 'choice', get: p => V(p, pr.id) ?? '', opts: () => afUniq([...(pr.choices || []), ...entries().map(o => o.v?.[pr.id])]) });
    else if (pr.type === 'multi') out.push({ id, l, k: 'multi', get: p => V(p, pr.id) || [], opts: () => afUniq([...(pr.choices || []), ...entries().map(o => o.v?.[pr.id] || [])]) });
    else if (pr.type === 'image' || pr.type === 'files') out.push(bo(id, 'Has ' + l.toLowerCase(), p => { const v = V(p, pr.id); return Array.isArray(v) ? v.length > 0 : !!v; }));
    else if (pr.type === 'items') out.push(nu(id, l + ' (open)', p => (V(p, pr.id) || []).filter(x => !x?.done).length));
  }
  return [...out, ...afCommon(O)];
}
function afKind(p) {
  const r = objRef(p);
  if (r) return r.type === 'custom' ? (cxDef(r.o?.def)?.name || 'Object') : ({ person: 'People', place: 'Places', link: 'Links', tracker: 'Trackers', list: 'Lists', recipe: 'Recipes', movie: 'Movies', book: 'Books', area: 'Areas' })[r.type];
  return isDaily(p) ? 'Daily notes' : isAtomic(p) ? 'Atomic notes' : 'Pages';
}
const afSt = key => (afPrefs[key] ||= { m: 'all', r: [], v: '', views: [] });
const afSame = (a, b) => JSON.stringify([a.m, a.r]) === JSON.stringify([b.m, b.r]);
// Does one rule pass for the item at path p?
function afTest(F, rule, p) {
  const f = F.find(x => x.id === rule.f); if (!f) return true;
  let v; try { v = f.get(p); } catch { v = null; }
  const op = rule.op, want = rule.v;
  const empty = v == null || v === '' || (Array.isArray(v) && !v.length);
  if (op === 'empty') return f.k === 'bool' ? !v : empty;
  if (op === 'set') return f.k === 'bool' ? !!v : !empty;
  switch (f.k) {
    case 'bool': return op === 'yes' ? !!v : !v;
    case 'text': {
      const s = String(v ?? '').toLowerCase(), w = String(want ?? '').toLowerCase().trim();
      if (!w) return true;
      return op === 'has' ? s.includes(w) : op === 'nhas' ? !s.includes(w) : op === 'is' ? s.trim() === w : op === 'isnt' ? s.trim() !== w : true;
    }
    case 'choice': {
      const ws = Array.isArray(want) ? want : []; if (!ws.length) return true;
      const on = ws.includes(String(v ?? ''));
      return op === 'nin' ? !on : on;
    }
    case 'multi': {
      const ws = Array.isArray(want) ? want : []; if (!ws.length) return true;
      const have = new Set((Array.isArray(v) ? v : []).map(String));
      return op === 'all' ? ws.every(x => have.has(x)) : op === 'none' ? !ws.some(x => have.has(x)) : ws.some(x => have.has(x));
    }
    case 'num': {
      const w = Number(want); if (want === '' || want == null || !Number.isFinite(w)) return true;
      if (empty || !Number.isFinite(Number(v))) return op === 'ne';
      const n = Number(v);
      return op === 'eq' ? n === w : op === 'ne' ? n !== w : op === 'gt' ? n > w : op === 'lt' ? n < w : op === 'ge' ? n >= w : n <= w;
    }
    case 'date': {
      const today = localDate();
      if (empty) return false;
      const d = afDay(v);
      if (op === 'today') return d === today;
      if (op === 'past') return d < today;
      if (op === 'future') return d > today;
      if (op === 'next' || op === 'last') {
        const n = Math.max(0, Math.round(Number(want))); if (!Number.isFinite(n)) return true;
        return op === 'next' ? d >= today && d <= ymdAdd(n) : d <= today && d >= ymdAdd(-n);
      }
      if (!want) return true;
      return op === 'on' ? d === want : op === 'before' ? d < want : d > want;
    }
  }
  return true;
}
function afMatch(F, st, p) {
  const rs = st.r.filter(r => F.some(f => f.id === r.f));
  if (!rs.length) return true;
  return st.m === 'any' ? rs.some(r => afTest(F, r, p)) : rs.every(r => afTest(F, r, p));
}
const AF_ITEMS = '.card[data-p], .lrow[data-p], .drow[data-p], .arit[data-p], .card[data-f], .lrow[data-f], .tkr[data-tid], .tgname[data-p]';
const afPath = el => el.dataset.p || el.dataset.f || (el.dataset.tid ? trackerPath(el.dataset.tid) : '');
const afBox = el => el.closest('.aritw, .tgrid-r') || el;
// Hide what the rules leave out; called after the page draws and after every search keystroke (filterCards).
function afRun(Q) {
  const F = afFields(Q.active), st = F && afPrefs[Q.active], on = !!st?.r?.length;
  let total = 0, shown = 0;
  for (const el of Q.obj.querySelectorAll(AF_ITEMS)) {
    if (el.closest('.afbar, .soon')) continue;
    const ok = !on || afMatch(F, st, afPath(el)), box = afBox(el);
    box.classList.toggle('afout', !ok);
    total++; if (ok && !el.hidden && !box.hidden) shown++;
  }
  // Group headings (Favorites, Trackers) with nothing left under them go too.
  for (const g of Q.obj.querySelectorAll('.psecs > .psec, .psec.wide')) { const it = g.querySelectorAll(AF_ITEMS); if (it.length) g.classList.toggle('afout', on && [...it].every(x => afBox(x).classList.contains('afout'))); }
  for (const col of Q.obj.querySelectorAll('.cxcol')) { const n = col.querySelectorAll('.card:not(.afout)').length, s = col.querySelector('h4 small'); if (s) s.textContent = n; }
  const cnt = Q.obj.querySelector('.afcount'); if (cnt) cnt.textContent = on ? `${shown} of ${total}` : '';
  let none = Q.obj.querySelector('.afnone');
  if (on && total && !shown && !Q.obj.querySelector('.nomatch:not([hidden])')) {
    if (!none) { Q.obj.querySelector('.afbar')?.insertAdjacentHTML('afterend', '<p class="none afnone">Nothing matches these filters. <button class="afclr">Clear filters</button></p>'); }
  } else none?.remove();
}
function afLabel(F, r) {
  const f = F.find(x => x.id === r.f); if (!f) return 'Removed property';
  const op = (AF_OPS[f.k].find(o => o[0] === r.op) || [, ''])[1];
  if (AF_NOVAL.has(r.op)) return `${f.l} ${op}`;
  let v = r.v;
  if (Array.isArray(v)) { const o = f.opts ? f.opts() : []; v = v.map(x => o.find(y => y.v === x)?.l || x); v = v.length > 2 ? `${v.slice(0, 2).join(', ')} +${v.length - 2}` : v.join(', '); }
  else if (f.k === 'date' && (r.op === 'next' || r.op === 'last')) v = plural(Number(v) || 0, 'day');
  else if (f.k === 'date' && v) { const [y, m, d] = String(v).split('-').map(Number); v = new Date(y, m - 1, d).toLocaleDateString(); }
  return `${f.l} ${op} ${v === '' || v == null ? '…' : v}`;
}
// The editor for one rule: which property, how, and the value. Its state lives on the pane (Q.afEd) so a repaint keeps it.
function afEditor(Q, F) {
  const e = Q.afEd, f = F.find(x => x.id === e.f) || F[0]; e.f = f.id;
  const ops = AF_OPS[f.k]; if (!ops.some(o => o[0] === e.op)) { e.op = ops[0][0]; e.v = f.k === 'choice' || f.k === 'multi' ? [] : f.k === 'date' ? (e.op === 'next' ? '7' : '') : ''; }
  let val = '';
  if (!AF_NOVAL.has(e.op)) {
    if (f.k === 'choice' || f.k === 'multi') {
      const o = f.opts ? f.opts() : [], sel = new Set(Array.isArray(e.v) ? e.v : []);
      val = o.length ? `<div class="afopts" role="group" aria-label="Values">${o.map(x => `<label><input type="checkbox" class="afck" value="${esc(x.v)}"${sel.has(x.v) ? ' checked' : ''}> ${esc(x.l)}</label>`).join('')}</div>` : '<p class="muted afnov">No values to pick from yet.</p>';
    } else if (f.k === 'date' && (e.op === 'next' || e.op === 'last')) val = `<label class="afdays"><input type="number" class="afv" data-af="v" min="0" max="3650" value="${esc(e.v ?? '')}" aria-label="Days"> days</label>`;
    else if (f.k === 'date') val = `<input type="date" class="afv" data-af="v" value="${esc(e.v ?? '')}" aria-label="Date">`;
    else if (f.k === 'num') val = `<input type="number" class="afv" data-af="v" step="any" value="${esc(e.v ?? '')}" aria-label="Number">`;
    else val = `<input type="text" class="afv" data-af="v" value="${esc(e.v ?? '')}" placeholder="Text" maxlength="200" aria-label="Text">`;
  }
  return `<div class="afpop" role="dialog" aria-label="${e.i < 0 ? 'Add a filter' : 'Edit filter'}"><div class="afrow">`
    + `<select class="aff" data-af="f" aria-label="Property">${F.map(x => `<option value="${esc(x.id)}"${x.id === f.id ? ' selected' : ''}>${esc(x.l)}</option>`).join('')}</select>`
    + `<select class="afop" data-af="op" aria-label="Condition">${ops.map(([k, l]) => `<option value="${k}"${k === e.op ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`
    + `${f.k === 'choice' || f.k === 'multi' ? '' : val}</div>${f.k === 'choice' || f.k === 'multi' ? val : ''}`
    + `<div class="afbtns">${e.i >= 0 ? '<button class="afdel">Remove filter</button>' : ''}<button class="afcancel">Cancel</button><button class="primary afok">${e.i < 0 ? 'Add filter' : 'Apply'}</button></div></div>`;
}
// The bar under the page heading.
function afInject(Q) {
  Q.obj.querySelector('.afbar')?.remove(); Q.obj.querySelector('.afnone')?.remove();
  const F = afFields(Q.active), head = Q.obj.querySelector(':scope > .ohead');
  if (!F || !head || Q.edit) { if (!F) Q.afEd = null; return; }
  if (!afPrefs[Q.active]?.r?.length && !afPrefs[Q.active]?.views?.length && !Q.obj.querySelector(AF_ITEMS)) return; // nothing to filter yet
  if (Q.afEd && Q.afEd.key !== Q.active) Q.afEd = null;
  if (Q.afSave && Q.afSave.key !== Q.active) Q.afSave = null;
  const st = afSt(Q.active), view = st.views.find(x => x.id === st.v), changed = view && !afSame(st, view);
  const tabs = st.views.length ? `<div class="afviews" role="tablist" aria-label="Saved views"><button class="afvw${!view ? ' on' : ''}" data-v="" role="tab" aria-selected="${!view}">All</button>${st.views.map(x => `<button class="afvw${x.id === st.v ? ' on' : ''}" data-v="${esc(x.id)}" role="tab" aria-selected="${x.id === st.v}">${esc(x.n)}${x.id === st.v && changed ? ' •' : ''}</button>`).join('')}</div>` : '';
  const chips = st.r.map((r, i) => `<span class="afchip${Q.afEd?.i === i ? ' on' : ''}"><button class="afc" data-i="${i}" title="Change this filter">${esc(afLabel(F, r))}</button><button class="afx" data-i="${i}" aria-label="Remove filter" title="Remove filter">×</button></span>`).join('');
  const match = st.r.length > 1 ? `<select class="afm" aria-label="How filters combine"><option value="all"${st.m !== 'any' ? ' selected' : ''}>Match all</option><option value="any"${st.m === 'any' ? ' selected' : ''}>Match any</option></select>` : '';
  const save = Q.afSave ? `<form class="afsave"><input class="afname" data-af="name" maxlength="40" placeholder="Name this view" value="${esc(Q.afSave.n || '')}" aria-label="View name" required><button class="primary">Save view</button><button type="button" class="afsvx">Cancel</button></form>`
    : (st.r.length && (!view || changed) ? `${changed ? `<button class="afupd">Save to “${esc(view.n)}”</button>` : ''}<button class="afsv">${changed ? 'Save as new view' : 'Save as view'}</button>` : '')
      + (view && !changed ? `<button class="afvdel" title="Delete the view “${esc(view.n)}” (its filters stay on until you clear them)">Delete view</button>` : '');
  head.insertAdjacentHTML('afterend', `<div class="afbar">${tabs}<div class="afline"><svg class="afico" aria-hidden="true"><use href="#i-filter"/></svg>${chips}${match}<button class="afadd"${Q.afEd?.i === -1 ? ' aria-expanded="true"' : ''}>+ Filter</button>${st.r.length ? '<button class="afclr">Clear</button>' : ''}<span class="afsp"></span>${save}<small class="afcount" aria-live="polite"></small></div>${Q.afEd ? afEditor(Q, F) : ''}</div>`);
  afRun(Q);
  const fk = Q.afFocus; Q.afFocus = null;
  const want = fk && Q.obj.querySelector(`.afbar [data-af="${fk}"]`);
  if (want) { want.focus(); if (want.select && fk !== 'f' && fk !== 'op') try { want.setSelectionRange(want.value.length, want.value.length); } catch {} }
}
let afSaveT = 0;
function saveAf() {
  LS.set(K('cortexui.listfilters'), afPrefs);
  clearTimeout(afSaveT);
  afSaveT = setTimeout(async () => {
    if (api?.kind !== 'server') return;
    try { const r = await fetch(U('api/prefs?key=list-filters'), { method: 'PUT', headers: J, body: JSON.stringify(afPrefs) }); if (!r.ok) throw await fail(r); } catch (e) { toast('Could not save the filters: ' + e.message); }
  }, 400);
}
async function loadAf() {
  if (api?.kind !== 'server') return;
  try {
    const r = await fetch(U('api/prefs?key=list-filters'), { cache: 'no-store' }); if (!r.ok) return;
    const v = (await r.json()).value;
    if (v && typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v) !== JSON.stringify(afPrefs)) { afPrefs = v; LS.set(K('cortexui.listfilters'), v); for (const Q of panes) if (afFields(Q.active) && !typing(Q.obj)) paintPane(Q); }
  } catch {}
}
function afChanged(Q) { saveAf(); for (const R of panes) if (R.active === Q.active) { if (R === Q || !typing(R.obj)) afInject(R); } }
const afPane = el => panes.find(Q => Q.obj.contains(el));
document.addEventListener('click', e => {
  const t = e.target, bar = t.closest?.('.afbar, .afnone'); if (!bar) return;
  const Q = afPane(bar); if (!Q) return;
  const b = t.closest('button'); if (!b) return;
  const F = afFields(Q.active); if (!F) return;
  const st = afSt(Q.active);
  if (b.matches('.afsave button.primary')) return; // the form's submit handles it
  e.preventDefault(); e.stopPropagation();
  const c = b.classList;
  if (c.contains('afvw')) { const v = st.views.find(x => x.id === b.dataset.v); st.v = v ? v.id : ''; st.r = v ? structuredClone(v.r) : []; st.m = v ? v.m : 'all'; Q.afEd = null; return afChanged(Q); }
  if (c.contains('afadd')) { Q.afEd = Q.afEd?.i === -1 ? null : { key: Q.active, i: -1, f: F[0].id, op: '', v: '' }; Q.afFocus = 'f'; return afInject(Q); }
  if (c.contains('afc')) { const i = +b.dataset.i, r = st.r[i]; if (!r) return; Q.afEd = Q.afEd?.i === i ? null : { key: Q.active, i, f: r.f, op: r.op, v: structuredClone(r.v) }; return afInject(Q); }
  if (c.contains('afx')) { st.r.splice(+b.dataset.i, 1); if (Q.afEd?.i >= 0) Q.afEd = null; return afChanged(Q); }
  if (c.contains('afclr')) { st.r = []; st.m = 'all'; st.v = ''; Q.afEd = null; return afChanged(Q); }
  if (c.contains('afcancel')) { Q.afEd = null; return afInject(Q); }
  if (c.contains('afdel')) { st.r.splice(Q.afEd.i, 1); Q.afEd = null; return afChanged(Q); }
  if (c.contains('afok')) {
    const e2 = Q.afEd, f = F.find(x => x.id === e2.f);
    if (!f) return;
    if (!AF_NOVAL.has(e2.op) && (Array.isArray(e2.v) ? !e2.v.length : String(e2.v ?? '').trim() === '')) { toast(f.k === 'choice' || f.k === 'multi' ? 'Pick at least one value.' : 'Fill in a value first.'); return; }
    const r = { f: e2.f, op: e2.op, v: AF_NOVAL.has(e2.op) ? '' : Array.isArray(e2.v) ? [...e2.v] : String(e2.v).trim() };
    if (e2.i < 0) st.r.push(r); else st.r[e2.i] = r;
    Q.afEd = null; return afChanged(Q);
  }
  if (c.contains('afsv')) { Q.afSave = { key: Q.active, n: '' }; Q.afFocus = 'name'; return afInject(Q); }
  if (c.contains('afsvx')) { Q.afSave = null; return afInject(Q); }
  if (c.contains('afupd')) { const v = st.views.find(x => x.id === st.v); if (v) { v.r = structuredClone(st.r); v.m = st.m; toast(`Saved “${v.n}”.`); } return afChanged(Q); }
  if (c.contains('afvdel')) { const v = st.views.find(x => x.id === st.v); st.views = st.views.filter(x => x !== v); st.v = ''; if (v) toast(`Deleted the view “${v.n}”.`); return afChanged(Q); }
}, true);
document.addEventListener('submit', e => {
  const f = e.target.closest?.('.afsave'); if (!f) return;
  e.preventDefault(); e.stopPropagation();
  const Q = afPane(f); if (!Q) return;
  const st = afSt(Q.active), n = f.querySelector('.afname').value.replace(/\s+/g, ' ').trim().slice(0, 40); if (!n) return;
  const old = st.views.find(x => x.n.toLowerCase() === n.toLowerCase());
  const v = old || { id: Math.random().toString(36).slice(2, 10), n };
  v.m = st.m; v.r = structuredClone(st.r);
  if (!old) st.views.push(v);
  st.v = v.id; Q.afSave = null; toast(old ? `Updated “${n}”.` : `Saved the view “${n}”.`); afChanged(Q);
}, true);
// Typing and picking in the editor keep its state on the pane; nothing is applied until Add filter / Apply.
function afInput(e) {
  const t = e.target, bar = t.closest?.('.afbar'); if (!bar) return;
  e.stopPropagation();
  const Q = afPane(bar); if (!Q) return;
  if (t.classList.contains('afm')) { const st = afSt(Q.active); st.m = t.value === 'any' ? 'any' : 'all'; return afChanged(Q); }
  if (t.classList.contains('afname')) { if (Q.afSave) Q.afSave.n = t.value; return; }
  const ed = Q.afEd; if (!ed) return;
  if (t.classList.contains('aff')) { if (e.type !== 'change') return; ed.f = t.value; ed.op = ''; Q.afFocus = 'f'; return afInject(Q); }
  if (t.classList.contains('afop')) { if (e.type !== 'change') return; const F = afFields(Q.active), f = F.find(x => x.id === ed.f); ed.op = t.value; if (f?.k === 'date') ed.v = ed.op === 'next' || ed.op === 'last' ? (/^\d+$/.test(ed.v) ? ed.v : '7') : /^\d{4}-/.test(ed.v) ? ed.v : ''; Q.afFocus = AF_NOVAL.has(ed.op) ? 'op' : 'v'; return afInject(Q); }
  if (t.classList.contains('afck')) { const s = new Set(Array.isArray(ed.v) ? ed.v : []); t.checked ? s.add(t.value) : s.delete(t.value); ed.v = [...s]; return; }
  if (t.classList.contains('afv')) ed.v = t.value;
}
document.addEventListener('input', afInput, true);
document.addEventListener('change', afInput, true);
document.addEventListener('keydown', e => {
  const t = e.target, pop = t.closest?.('.afpop'); if (!pop) return;
  if (e.key === 'Enter' && t.matches('input:not([type=checkbox])')) { e.preventDefault(); e.stopPropagation(); pop.querySelector('.afok')?.click(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); pop.querySelector('.afcancel')?.click(); }
}, true);
// workspace pref 'page-layouts' as {type: {order: [section keys], hide: [section keys]}}.
const BL_TYPES = [['person', personId, 'person'], ['place', placeId, 'place'], ['link', linkId, 'link'], ['tracker', trackerId, 'tracker'], ['recipe', recipeId, 'recipe'], ['movie', movieId, 'movie'], ['book', bookId, 'book'], ['area', areaId, 'area']];
const blType = p => (p && BL_TYPES.find(([, f]) => f(p))?.[0]) || null;
let blPrefs = {}, blEditing = null;
async function loadBl() {
  if (api?.kind !== 'server') return;
  try {
    const r = await fetch(U('api/prefs?key=page-layouts'), { cache: 'no-store' }); if (!r.ok) return;
    const v = (await r.json()).value;
    if (v && typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v) !== JSON.stringify(blPrefs)) { blPrefs = v; LS.set(K('cortexui.pagelayouts'), v); for (const Q of panes) if (blType(Q.active)) paintPane(Q); }
  } catch {}
}
async function saveBl() {
  LS.set(K('cortexui.pagelayouts'), blPrefs);
  if (api?.kind === 'server') try { const r = await fetch(U('api/prefs?key=page-layouts'), { method: 'PUT', headers: J, body: JSON.stringify(blPrefs) }); if (!r.ok) throw await fail(r); } catch (e) { toast('Could not save the layout: ' + e.message); }
}
// A section's key is its heading without counts ("Mentioned in", "Cases"), so it survives re-renders.
function blKey(s) {
  const h = s.querySelector(':scope > h2, :scope > h3, :scope > header h2, :scope > header h3, :scope > div > h3');
  const t = h ? ([...h.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() || h.textContent) : '';
  return t.replace(/\d+/g, '').replace(/\s+/g, ' ').trim().toLowerCase() || [...s.classList].filter(c => !['psec', 'wide', 'blhid'].includes(c)).join('.') || '';
}
function blUnits(art) {
  const seen = {}, out = [];
  for (const s of art.querySelectorAll('section')) {
    if (art.contains(s.parentElement.closest('section')) || s.closest('.phead, .areabar, form, .modal') || (s.hidden && !s.dataset.blh)) continue;
    let k = blKey(s); if (!k) continue;
    seen[k] = (seen[k] || 0) + 1; if (seen[k] > 1) k += ' #' + seen[k];
    s.dataset.blk = k; out.push(s);
  }
  return out;
}
function blApply(Q) {
  const t = blType(Q.active), art = t && Q.obj.querySelector('article.pview');
  if (!art || Q.edit) { if (blEditing === Q && !art) blEditing = null; return; }
  const pr = blPrefs[t] || {}, order = Array.isArray(pr.order) ? pr.order : [], hide = new Set(Array.isArray(pr.hide) ? pr.hide : []), edit = blEditing === Q;
  const units = blUnits(art);
  if (order.length) {
    const groups = new Map(); for (const s of units) groups.set(s.parentElement, [...(groups.get(s.parentElement) || []), s]);
    for (const l of groups.values()) {
      const at = s => { const i = order.indexOf(s.dataset.blk); return i < 0 ? 1e6 + l.indexOf(s) : i; };
      const sorted = [...l].sort((a, b) => at(a) - at(b)); if (sorted.every((s, i) => s === l[i])) continue;
      const marks = l.map(s => { const c = document.createComment(''); s.before(c); return c; });
      sorted.forEach((s, i) => marks[i].replaceWith(s));
    }
  }
  for (const s of units) {
    const h = hide.has(s.dataset.blk);
    if (h && !edit) { s.hidden = true; s.dataset.blh = '1'; }
    s.classList.toggle('blhid', h && edit);
  }
  if (!edit) return;
  const shown = blUnits(art);
  for (const s of shown) {
    const sib = shown.filter(x => x.parentElement === s.parentElement), i = sib.indexOf(s), h = hide.has(s.dataset.blk);
    s.insertAdjacentHTML('afterbegin', `<div class="bltools"><span>${h ? 'Hidden' : 'Shown'}</span><button data-bl="up" data-k="${esc(s.dataset.blk)}"${i ? '' : ' disabled'} aria-label="Move up">↑</button><button data-bl="dn" data-k="${esc(s.dataset.blk)}"${i < sib.length - 1 ? '' : ' disabled'} aria-label="Move down">↓</button><button data-bl="hide" data-k="${esc(s.dataset.blk)}">${h ? 'Show' : 'Hide'}</button></div>`);
  }
  art.insertAdjacentHTML('afterbegin', `<div class="blbar"><p>${shown.length ? `<b>Arranging every ${esc(t)} page.</b> Move or hide sections; the details at the top always stay.` : `A ${esc(t)} page has no sections to arrange.`}</p>${blPrefs[t] ? '<button data-bl="reset">Reset</button>' : ''}<button class="primary" data-bl="done">Done</button></div>`);
}
function blStart(Q) {
  if (customId(Q?.active) || cxListId(Q?.active)) { const id = customId(Q.active) ? customs.get(customId(Q.active))?.def : cxListId(Q.active); if (id) open('@objdef/' + id); return; }
  if (!blType(Q?.active)) return toast('Open a person, place, link, tracker, recipe, movie, book or area first.');
  if (Q.edit) return toast('Finish editing first.');
  blEditing = Q; paintPane(Q);
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-bl]'); if (!b || !blEditing) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const Q = blEditing, t = blType(Q.active); if (!t) { blEditing = null; return; }
  const a = b.dataset.bl, k = b.dataset.k;
  if (a === 'done') { blEditing = null; return paintPane(Q); }
  if (a === 'reset') { delete blPrefs[t]; saveBl(); return paintPane(Q); }
  const art = Q.obj.querySelector('article.pview'), units = blUnits(art), pr = blPrefs[t] ||= { order: [], hide: [] };
  pr.hide ||= []; pr.order = units.map(s => s.dataset.blk);
  if (a === 'hide') pr.hide = pr.hide.includes(k) ? pr.hide.filter(x => x !== k) : [...pr.hide, k];
  if (a === 'up' || a === 'dn') {
    const s = units.find(x => x.dataset.blk === k), sib = units.filter(x => x.parentElement === s.parentElement), j = sib.indexOf(s) + (a === 'up' ? -1 : 1), o = sib[j];
    if (o) { const ia = pr.order.indexOf(k), ib = pr.order.indexOf(o.dataset.blk); [pr.order[ia], pr.order[ib]] = [pr.order[ib], pr.order[ia]]; }
  }
  saveBl(); paintPane(Q);
}, true);

// ---------- signing in and out ----------
// The server signs browsers in with a session cookie from the sign-in page (login.html). Sign out sits at the
// bottom of the sidebar. If the sign-in runs out while CortexUI is open, a small box asks for the password again;
// edits wait meanwhile and are saved once signed back in.
let acctInfo = null;
async function loadAccount() {
  if (api?.kind !== 'server') { acctInfo = { auth: false }; } else {
    try { const r = await fetch('api/account', { cache: 'no-store' }); if (r.ok) acctInfo = await r.json(); } catch {}
  }
  $('#outBtn').hidden = !acctInfo?.auth;
  $('#outBtn').title = acctInfo?.user ? `Signed in as ${acctInfo.user}` : 'Sign out';
  for (const Q of panes) if (Q.active === '@settings') paintPane(Q);
}
async function signOut() {
  if (api?.kind !== 'server') return;
  await flushAll();
  try { await fetch('api/logout', { method: 'POST' }); } catch {}
  location.replace('login');
}
$('#outBtn').addEventListener('click', signOut);
$('#setBtn').addEventListener('click', () => { open('@settings'); document.body.classList.remove('s-open'); });
let reloginShown = false;
onSignedOut = () => {
  if (reloginShown || api?.kind !== 'server') return;
  reloginShown = true;
  $('#rlUser').value = acctInfo?.user || LS.get('cortexui.lastUser', '') || '';
  $('#rlPw').value = ''; $('#rlErr').hidden = true; $('#relog').hidden = false;
  setWhere('err', 'Signed out: sign in to keep saving');
  ($('#rlUser').value ? $('#rlPw') : $('#rlUser')).focus();
};
$('#rlPage').addEventListener('click', () => location.replace('login?next=' + enc(location.pathname + location.search + location.hash)));
$('#relogForm').addEventListener('submit', async e => {
  e.preventDefault();
  const user = $('#rlUser').value.trim(), password = $('#rlPw').value;
  const err = m => { $('#rlErr').textContent = m; $('#rlErr').hidden = false; };
  if (!user || !password) return err('Enter your username and password.');
  try {
    const r = await fetch('api/login', { method: 'POST', headers: J, body: JSON.stringify({ user, password, remember: true }) });
    if (!r.ok) { $('#rlPw').select(); return err((await r.text()) || 'Could not sign in.'); }
  } catch { return err('Could not reach CortexUI. Check the connection.'); }
  $('#relog').hidden = true; reloginShown = false;
  LS.set('cortexui.lastUser', user);
  for (const p of pendingRetry) queue.add(p);
  pendingRetry.clear(); setWhere('ok'); await flushAll(); reloadAll();
  toast('Signed in again. Your changes are saved.');
});

// ---------- Settings ----------
// One page (@settings, from the sidebar's foot or the ⋯ menu) for customizing CortexUI. The theme colour applies to
// the whole app and the sign-in page; it is kept on the server so every browser and device gets it. Designing
// objects lives here too, rather than on the object pages, so day-to-day pages stay free of setup buttons.
let appSet = {};
async function loadSettings() {
  if (api?.kind === 'server') {
    try { const r = await fetch('api/settings', { cache: 'no-store' }); if (r.ok) appSet = await r.json(); } catch {}
  } else appSet = LS.get('cortexui.settings', {}) || {};
  CortexTheme.apply(appSet.accent || null); applyFolding();
  // Leave the page alone while its colour picker is open.
  if (document.activeElement?.closest?.('.stpage')) return;
  for (const Q of panes) if (Q.active === '@settings') paintPane(Q);
}
async function saveSettings(patch) {
  appSet = { ...appSet, ...patch }; if (patch.accent === null) delete appSet.accent;
  CortexTheme.apply(appSet.accent || null); applyFolding();
  for (const Q of panes) if (Q.active === '@settings') paintPane(Q);
  if (api?.kind !== 'server') { LS.set('cortexui.settings', appSet); return; }
  try {
    const r = await fetch('api/settings', { method: 'PUT', headers: J, body: JSON.stringify(patch) });
    if (r.ok) appSet = await r.json(); else toast('Could not save that setting.');
  } catch { toast('Could not reach CortexUI. Check the connection.'); }
}
// Collapsible headings: a chevron beside each heading in the live editor folds its section (a view only).
function applyFolding() { if (typeof CortexEditor !== 'undefined') CortexEditor.setFolding(!!appSet.foldHeadings); }
function pickAccent(c) {
  c = String(c || '').toLowerCase();
  if (!CortexTheme.valid(c)) return;
  const known = CortexTheme.PALETTE.some(([, v]) => v === c);
  const recent = known ? appSet.recent || [] : [c, ...(appSet.recent || []).filter(x => x !== c)].slice(0, 8);
  saveSettings(c === CortexTheme.DEFAULT ? { accent: null, recent } : { accent: c, recent });
}
// The sidebar menu rows in Settings: every object, in sidebar order, with a Show switch.
const ST_SIDE = { daily: ['Daily notes', 'i-cal'], favorites: ['Favorites', 'i-star'], areas: ['Areas', 'i-area'], pages: ['Pages', 'i-page'], atomics: ['Atomic notes', 'i-atom'], people: ['People', 'i-person'], places: ['Places', 'i-place'], links: ['Links', 'i-link'], files: ['Files', 'i-clip'], tasks: ['Tasks', 'i-check'], trackers: ['Trackers', 'i-track'], lists: ['Lists', 'i-list'], recipes: ['Recipes', 'i-recipe'], movies: ['Movies', 'i-movie'], books: ['Books', 'i-book'], highlights: ['Highlights', 'i-hl'] };
function stSideRows() {
  const keys = [...orderedObjs(), ...cxDefs().filter(d => d.archived).map(d => 'c:' + d.id)];
  return keys.map(k => {
    const d = k.startsWith('c:') ? cxDef(k.slice(2)) : null; if (k.startsWith('c:') && !d) return '';
    const m = ST_SIDE[k]; if (!d && !m) return '';
    const locked = OBJ_LOCKED.includes(k), on = d ? !d.archived : locked || !objHidden.includes(k);
    const icon = d ? cxIcon(d, 'sm') : `<svg><use href="#${m[1]}"/></svg>`, name = d ? d.name : m[0];
    const note = locked ? 'Always shown' : on ? 'Shown in the sidebar' : 'Hidden. Its pages and links still work.';
    return `<label class="strow obj stside${on ? '' : ' off'}"><span class="stoi">${icon}</span><span class="stlbl"><b>${esc(name)}</b><small>${note}</small></span><input type="checkbox" class="sttog" data-k="${esc(k)}"${on ? ' checked' : ''}${locked ? ' disabled' : ''} role="switch" aria-label="Show ${esc(name)} in the sidebar"></label>`;
  }).join('');
}
// Show or hide a custom object in the sidebar (the same switch as "Hide from sidebar" in its designer).
async function cxSetHidden(d, hide) {
  const o = { ...OD.cleanDef({ ...d, archived: hide }), type: 'objdef', id: d.id, base: d.mtime, name: d.name };
  let saved;
  try { saved = await api.saveObject(o); }
  catch (e) { if (e.message === 'conflict' && e.remote) { defs.set(e.remote.id, e.remote); refreshOpen(); return toast('This object was changed somewhere else, so that version is shown. Try again.'); } return toast('Could not save: ' + e.message); }
  defs.set(saved.id, saved); renderObjList(); refreshOpen();
}
// The built-in objects whose pages can be rearranged, with where to find one to arrange.
const ST_ARRANGE = [['person', 'People', 'i-person', () => people, personPath], ['place', 'Places', 'i-place', () => places, placePath], ['link', 'Links', 'i-link', () => links, linkPath], ['tracker', 'Trackers', 'i-track', () => trackers, trackerPath], ['recipe', 'Recipes', 'i-recipe', () => recipes, recipePath], ['movie', 'Movies', 'i-movie', () => movies, moviePath], ['book', 'Books', 'i-book', () => books, bookPath], ['area', 'Areas', 'i-area', () => areas, areaPath]];
// Settings → AI lives in public/ai.js (CortexAI): connection, API tokens for the MCP connector, tools and approvals,
// the test console and the activity log. It draws itself once and keeps its own state while open.
function renderAI(Q) {
  if (api?.kind !== 'server' || typeof CortexAI === 'undefined') { Q.obj.innerHTML = '<div class="stpage"><p class="nil">AI works when CortexUI runs on your server.</p></div>'; return; }
  CortexAI.render(Q.obj, { esc, toast, U, J, ws: () => WS, open });
}
function renderSettings(Q) {
  const accent = (appSet.accent || CortexTheme.DEFAULT).toLowerCase();
  const sw = (name, c) => `<button class="stsw${c === accent ? ' on' : ''}" data-st="accent" data-c="${c}" style="--sc:${c}" title="${esc(name)}" aria-label="${esc(name)}" aria-pressed="${c === accent}"></button>`;
  const recent = (appSet.recent || []).filter(c => !CortexTheme.PALETTE.some(([, v]) => v === c));
  const defsAll = cxDefs();
  const count = d => [...customs.values()].filter(o => o.def === d.id).length;
  const objRows = defsAll.map(d => `<div class="strow obj"><span class="stoi">${cxIcon(d, 'sm')}</span><div class="stlbl"><b>${esc(d.name)}</b><small>${plural(count(d), cxLower(d), d.name.toLowerCase())}${d.archived ? ' · hidden from the sidebar' : ''}${d.description ? ' · ' + esc(d.description) : ''}</small></div><button class="stbtn" data-st="open" data-p="${esc(cxListPath(d.id))}">Open</button><button class="stbtn" data-st="edit" data-id="${esc(d.id)}">Edit</button></div>`).join('');
  const builtRows = ST_ARRANGE.map(([t, name, ic, m]) => { const n = m().size; return `<div class="strow obj"><span class="stoi"><svg><use href="#${ic}"/></svg></span><div class="stlbl"><b>${name}</b><small>${blPrefs[t] ? 'Arranged your way' : 'Standard layout'}</small></div>${blPrefs[t] ? `<button class="stbtn" data-st="blreset" data-t="${t}">Reset</button>` : ''}<button class="stbtn" data-st="arrange" data-t="${t}"${n ? '' : ` disabled title="Add one first"`}>Arrange page</button></div>`; }).join('');
  const a = acctInfo || {};
  const server = api?.kind === 'server';
  Q.obj.innerHTML = `<div class="stpage">
  <div class="ohead"><span class="sthi"><svg><use href="#i-gear"/></svg></span><div class="otitle"><h1>Settings</h1><p class="sub">Customize how CortexUI looks and works.</p></div></div>
  <nav class="stnav" aria-label="Settings sections"><button data-st="go" data-k="look">Appearance</button><button data-st="go" data-k="obj">Objects</button><button data-st="go" data-k="ai">AI</button><button data-st="go" data-k="acct">Account</button><button data-st="go" data-k="app">Workspace and app</button></nav>
  <section class="stsec" data-k="look"><h2>Appearance</h2>
    <div class="stlbl head"><b>Theme color</b><small>Links, buttons, the calendar and the tint of the sidebar all follow it. It applies on every device you sign in from.</small></div>
    <div class="stpal" role="group" aria-label="Theme colors">${CortexTheme.PALETTE.map(([n, c]) => sw(n, c)).join('')}</div>
    <div class="stcustom">
      <label class="stwheel${CortexTheme.PALETTE.some(([, v]) => v === accent) ? '' : ' on'}" title="Pick any color"><span class="stwh" style="--sc:${accent}"></span><input type="color" class="stcol" value="${accent}" aria-label="Pick any color"><span>Custom color…</span></label>
      <input class="sthex" value="${accent}" maxlength="7" spellcheck="false" aria-label="Color code (#rrggbb)">
      ${recent.length ? `<span class="strec"><small>Recent</small>${recent.map(c => sw(c, c)).join('')}</span>` : ''}
      ${appSet.accent ? '<button class="stbtn ghost" data-st="reset">Back to the default blue</button>' : ''}
    </div>
    <div class="stprev" aria-hidden="true">
      <div class="stpside"><span class="stplogo"><svg><use href="#i-logo"/></svg>CortexUI</span><span class="stpitem on"><svg><use href="#i-cal"/></svg>Daily notes</span><span class="stpitem"><svg><use href="#i-person"/></svg>People</span><span class="stpitem"><svg><use href="#i-page"/></svg>Pages</span></div>
      <div class="stpmain"><b>Preview</b><p>Met <a class="wl">Sam Rivera</a> about the <a class="wl">Garden plan</a>. <span class="tag">#ideas</span></p><p><button class="primary" tabindex="-1">New page</button></p></div>
    </div>
    <div class="stlbl head"><b>Writing</b><small>How notes and text blocks behave while you write.</small></div>
    <div class="strows"><label class="strow stside"><span class="stlbl"><b>Collapsible headings</b><small>A chevron beside each heading folds everything under it, up to the next heading of the same or a higher level. Folding only hides text on screen; your notes are not changed.</small></span><input type="checkbox" class="sttog" data-set="foldHeadings"${appSet.foldHeadings ? ' checked' : ''} role="switch" aria-label="Collapsible headings"></label></div>
  </section>
  <section class="stsec" data-k="obj"><h2>Objects</h2>
    <div class="stlbl head"><b>Sidebar menu</b><small>Turn off the objects you don't use to keep the sidebar short. Nothing is deleted: hidden objects still open from links and search, and you can turn them back on any time. Daily notes and Areas always stay.</small></div>
    <div class="strows stsides">${stSideRows()}</div>
    <div class="stlbl head"><b>Your objects</b><small>Kinds of objects you designed: their properties, title, page layout and how a new one is added. Changes apply to every entry.</small></div>
    <div class="strows">${objRows || '<p class="nil">None yet. Make one for anything you keep track of: books, cases, contracts, gear…</p>'}</div>
    <p><button class="primary" data-st="new"><svg><use href="#i-plus"/></svg>New object</button></p>
    <div class="stlbl head"><b>Built-in objects</b><small>Move or hide the sections on these pages. It changes every page of that kind.</small></div>
    <div class="strows">${builtRows}</div>
  </section>
  ${server ? `<section class="stsec" data-k="ai"><h2>AI</h2>
    <div class="strow"><div class="stlbl"><b>AI and connected apps</b><small>Connect Claude or a model on your own server, make tokens for apps such as Claude Desktop and Claude Code, choose what AI may change, try it in the test console and see everything it did.</small></div><button class="stbtn" data-st="ai">Open</button></div>
  </section>` : ''}
  <section class="stsec" data-k="acct"><h2>Account</h2>
    ${!server ? '<p class="nil">Signing in applies when CortexUI runs on your server.</p>'
      : a.auth ? `<div class="strow"><div class="stlbl"><b>Signed in as ${esc(a.user || '')}</b><small>Change your username or password. Other browsers and devices are signed out when you do.</small></div><button class="stbtn" data-st="acct">Change…</button></div>
    <div class="strow"><div class="stlbl"><b>Sign out</b><small>Signs this browser out. You can also sign out from the bottom of the sidebar.</small></div><button class="stbtn" data-st="out">Sign out</button></div>`
      : `<div class="strow"><div class="stlbl"><b>No password yet</b><small>Anyone who can reach CortexUI can open it. Set a username and password so signing in is required.</small></div><button class="stbtn" data-st="acct">Set a password…</button></div>`}
  </section>
  <section class="stsec" data-k="app"><h2>Workspace and app</h2>
    <div class="strow"><div class="stlbl"><b>Spelling and dictionary</b><small>Words you added to this workspace's dictionary.</small></div><button class="stbtn" data-st="spell">Open…</button></div>
    ${server ? '<div class="strow"><div class="stlbl"><b>Backup</b><small>Download everything in this workspace: notes, objects and files.</small></div><button class="stbtn" data-st="backup">Download backup</button></div>' : ''}
    <div class="strow"><div class="stlbl"><b>Import notes</b><small>Bring in .md or .txt files as pages.</small></div><button class="stbtn" data-st="import">Import .md files…</button></div>
    ${installed() ? '' : '<div class="strow"><div class="stlbl"><b>Install as an app</b><small>Open CortexUI in its own window, from the taskbar, dock or home screen.</small></div><button class="stbtn" data-st="install">Install…</button></div>'}
  </section>
</div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('.stpage [data-st]'); if (!b) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const a = b.dataset.st;
  if (a === 'accent') return pickAccent(b.dataset.c);
  if (a === 'reset') return saveSettings({ accent: null });
  if (a === 'go') return b.closest('.stpage').querySelector(`.stsec[data-k="${b.dataset.k}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (a === 'new') return open('@objdef/new');
  if (a === 'edit') return open('@objdef/' + b.dataset.id);
  if (a === 'open') return open(b.dataset.p);
  if (a === 'arrange') {
    const r = ST_ARRANGE.find(x => x[0] === b.dataset.t), first = r && [...r[3]().values()].sort((x, y) => cmp(x.name || '', y.name || ''))[0];
    if (!first) return;
    open(r[4](first.id)); blStart(P); return;
  }
  if (a === 'blreset') { delete blPrefs[b.dataset.t]; saveBl(); return paintPane(P); }
  if (a === 'ai') return open('@ai');
  if (a === 'acct') return openAcct();
  if (a === 'out') return signOut();
  if (a === 'spell') return openSpelling();
  if (a === 'install') return openInstall();
  if (a === 'import') return $('#imp').click();
  if (a === 'backup') { flushAll().then(() => { location.href = U('api/backup'); }); }
}, true);
document.addEventListener('input', e => {
  const t = e.target;
  if (t.classList?.contains('stcol')) { CortexTheme.apply(t.value); const h = t.closest('.stpage')?.querySelector('.sthex'); if (h) h.value = t.value; t.previousElementSibling?.style.setProperty('--sc', t.value); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.classList?.contains('sttog') && t.dataset.set) return saveSettings({ [t.dataset.set]: t.checked });
  if (t.classList?.contains('sttog')) {
    const k = t.dataset.k, show = t.checked;
    if (OBJ_LOCKED.includes(k)) { t.checked = true; return; }
    if (k.startsWith('c:')) { const d = cxDef(k.slice(2)); if (d) cxSetHidden(d, !show).then(() => { for (const Q of panes) if (Q.active === '@settings') paintPane(Q); }); return; }
    saveObjHidden(show ? objHidden.filter(x => x !== k) : [...objHidden, k]);
    for (const Q of panes) if (Q.active === '@settings') paintPane(Q);
    return;
  }
  if (t.classList?.contains('stcol')) { t.blur(); pickAccent(t.value); }
  if (t.classList?.contains('sthex')) {
    let v = t.value.trim().toLowerCase(); if (/^[0-9a-f]{6}$/.test(v)) v = '#' + v;
    if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + [...v.slice(1)].map(c => c + c).join('');
    if (CortexTheme.valid(v)) pickAccent(v); else { toast('Use a color code like #6eaaff.'); t.value = (appSet.accent || CortexTheme.DEFAULT); }
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList?.contains('sthex')) e.target.blur(); });

// ---------- what was worked on, at the foot of a daily note ----------
// Everything created or changed on that day: pages and other days, people, places, links, recipes, lists,
// trackers, areas, your own objects, files, and tasks ticked off. Times come from each item's created and
// changed dates, plus the server's activity log (every save, in 10-minute steps), so an item edited again
// later still shows on each day it was worked on.
const actCache = new Map(); // day -> { t, rows }
function dayRange(p) { const d = dayOf(p); return [d.getTime(), new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1]; }
function actRows(p) {
  if (api?.kind !== 'server') return [];
  const day = p.slice(6), c = actCache.get(day), fresh = c && Date.now() - c.t < (day === localDate() ? 20000 : 300000);
  if (!fresh && !(c && c.busy)) {
    const [from, to] = dayRange(p), entry = { t: Date.now(), rows: c?.rows || [], busy: true };
    actCache.set(day, entry);
    fetch(U(`api/activity?from=${from}&to=${to}`), { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(rows => {
      entry.busy = false; entry.t = Date.now();
      if (!Array.isArray(rows)) return;
      const was = JSON.stringify(entry.rows); entry.rows = rows;
      if (JSON.stringify(rows) !== was) for (const Q of panes) if (Q.active === p && Q.act) dayActRender(Q);
    }, () => { entry.busy = false; });
  }
  return c?.rows || [];
}
const ACT_GROUPS = [
  ['days', 'Other days', 'i-cal'], ['pages', 'Pages', 'i-page'], ['atomic', 'Atomic notes', 'i-atom'], ['person', 'People', 'i-person'],
  ['place', 'Places', 'i-place'], ['link', 'Links', 'i-link'], ['recipe', 'Recipes', 'i-recipe'], ['movie', 'Movies', 'i-movie'], ['book', 'Books', 'i-book'], ['list', 'Lists', 'i-list'],
  ['tracker', 'Trackers', 'i-track'], ['area', 'Areas', 'i-area'], ['custom', '', ''], ['objdef', 'Object types', 'i-gear'], ['file', 'Files', 'i-clip'], ['task', 'Tasks done', 'i-check']
];
const OBJ_PATH = { person: personPath, place: placePath, link: linkPath, recipe: recipePath, movie: moviePath, book: bookPath, list: listPath, tracker: trackerPath, area: areaPath, custom: customPath, objdef: cxListPath };
function dayActItems(p) {
  const [from, to] = dayRange(p), inDay = t => t >= from && t <= to;
  const items = new Map(); // key -> { g, p, name, icon, isNew, t }
  const add = (key, g, x, t, isNew) => {
    const it = items.get(key) || { g, ...x, isNew: false, t: Infinity };
    if (isNew) it.isNew = true;
    if (t && t < it.t) it.t = t;
    items.set(key, it);
  };
  const noteItem = q => (isDaily(q) ? { g: 'days', name: labelOf(q) } : isAtomic(q) ? { g: 'atomic', name: nameOf(q) } : { g: 'pages', name: nameOf(q), dir: dirOf(q) });
  const objItem = o => {
    const mk = OBJ_PATH[o.type]; if (!mk) return null;
    if (o.type === 'custom') { const d = cxOf(o); if (!d) return null; return { g: 'custom:' + d.id, gname: d.name, gicon: cxIcon(d, 'xs'), p: customPath(o.id), name: o.name || 'Untitled' }; }
    return { g: o.type, p: mk(o.id), name: o.name || labelOf(mk(o.id)), o };
  };
  for (const [q, n] of notes) {
    if (q === p || isBlank(n)) continue;
    const c = inDay(n.created || 0), m = inDay(n.mtime || 0);
    if (c || m) { const x = noteItem(q); add('n:' + q, x.g, { ...x, p: q }, c ? n.created : n.mtime, c); }
  }
  for (const type of Object.keys(OBJ_PATH)) for (const o of objMap(type).values()) {
    const c = inDay(o.created || 0), m = inDay(o.mtime || 0); if (!c && !m) continue;
    const x = objItem(o); if (x) add('o:' + o.id, x.g, x, c ? o.created : o.mtime, c);
  }
  for (const [f, i] of fileInfo) if (inDay(i.created || 0) && !isLinkAsset(f)) add('f:' + f, 'file', { f, name: baseName(f) }, i.created, true);
  for (const r of actRows(p)) {
    if (r.kind === 'note') { const n = notes.get(r.ref) || [...notes.values()].find(x => x.path.toLowerCase() === String(r.ref).toLowerCase()); if (!n || n.path === p || isBlank(n)) continue; const x = noteItem(n.path); add('n:' + n.path, x.g, { ...x, p: n.path }, r.first, false); }
    else if (r.kind === 'obj') { const o = [...Object.keys(OBJ_PATH)].map(t => objMap(t).get(r.ref)).find(Boolean); const x = o && objItem(o); if (x) add('o:' + o.id, x.g, x, r.first, false); }
    else if (r.kind === 'file') { const f = findFile(r.ref); if (f && !isLinkAsset(f)) add('f:' + f, 'file', { f, name: baseName(f) }, r.first, false); }
  }
  const day = p.slice(6);
  for (const t of allTasks()) if (t.doneOn === day && t.status === 'done') add('t:' + t.id, 'task', { p: t.path, name: t.text || 'Task', src: labelOf(t.path) }, 0, false);
  return [...items.values()];
}
const actTime = t => (Number.isFinite(t) && t ? new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '');
function dayActHtml(Q) {
  const p = Q.active, d = dayOf(p);
  if (d > new Date()) return '';
  const all = dayActItems(p), open = LS.get('cortexui.dayact', true);
  const groups = new Map();
  for (const it of all) { if (!groups.has(it.g)) groups.set(it.g, []); groups.get(it.g).push(it); }
  const rank = g => ACT_GROUPS.findIndex(x => x[0] === (g.startsWith('custom:') ? 'custom' : g));
  const order = [...groups.keys()].sort((a, b) => rank(a) - rank(b));
  const icon = it => {
    if (it.g === 'person') return avatar(it.o, 'xs');
    if (it.g === 'tracker') return tIcon(it.o, 'xs');
    if (it.g === 'list') return listIcon(it.o, 'xs');
    if (it.g === 'area') return areaIcon(it.o, 'xs');
    if (it.g.startsWith('custom:')) return groups.get(it.g)[0].gicon;
    return `<svg><use href="#${ACT_GROUPS.find(g => g[0] === it.g)?.[2] || 'i-page'}"/></svg>`;
  };
  const tip = it => esc([it.isNew ? 'Created' : 'Changed', actTime(it.t)].filter(Boolean).join(' ') + (it.src ? ' · in ' + it.src : '') + (it.dir ? ' · ' + it.dir : ''));
  const chip = it => it.g === 'file'
    ? `<a class="dafile" href="${esc(canView(it.f) ? api.fileUrl(it.f) : dlUrl(it.f))}"${canView(it.f) ? ' target="_blank" rel="noopener"' : ` download="${esc(it.name)}"`} title="${tip(it)}">${fileThumb(it.f, 'dathumb')}<span>${esc(it.name)}</span></a>`
    : `<button class="dachip${it.g === 'task' ? ' task' : ''}" data-p="${esc(it.p)}" title="${tip(it)}">${it.g === 'task' ? '<svg class="dadone"><use href="#i-tick"/></svg>' : icon(it)}<span>${esc(it.name)}</span>${it.isNew ? '<em>new</em>' : ''}</button>`;
  const secs = order.map(g => {
    const l = groups.get(g).sort((a, b) => a.t - b.t || cmp(a.name, b.name)), meta = ACT_GROUPS.find(x => x[0] === g);
    const name = g.startsWith('custom:') ? l[0].gname : meta[1];
    return `<div class="dagrp${g === 'file' ? ' files' : ''}"><h4>${esc(name)} <small>${l.length}</small></h4><div class="daitems">${l.map(chip).join('')}</div></div>`;
  }).join('');
  const made = all.filter(x => x.isNew).length, isToday = localDate(d) === localDate();
  const sum = all.length ? `${plural(all.length, 'thing')}${made ? ` · ${made} new` : ''}` : '';
  return `<details class="dabox"${open ? ' open' : ''}><summary><svg class="dachev"><use href="#i-chev"/></svg><b>${isToday ? 'Worked on today' : 'Worked on this day'}</b><small>${sum}</small></summary>`
    + (all.length ? `<div class="dagrps">${secs}</div>` : `<p class="nil">${isToday ? 'Nothing else added or changed yet today. Pages, people, files and anything else you work on today will gather here.' : 'Nothing else was added or changed on this day.'}</p>`)
    + '</details>';
}
function dayActRender(Q) {
  if (!Q.act || !isDaily(Q.active)) return;
  const h = dayActHtml(Q);
  if (Q.act.dataset.h === h) return;
  Q.act.dataset.h = h; Q.act.innerHTML = h; Q.act.hidden = !h;
}
function dayActPlace(Q) {
  if (!isDaily(Q.active)) { Q.act?.remove(); return; }
  const host = mode === 'live' ? (richOK ? Q.richEl : Q.live) : mode === 'edit' ? null : Q.view;
  if (!host) { Q.act?.remove(); return; }
  if (!Q.act) {
    Q.act = document.createElement('section'); Q.act.className = 'dayact'; Q.act.setAttribute('aria-label', 'Worked on this day'); Q.act.contentEditable = 'false';
    Q.act.addEventListener('click', e => {
      e.stopPropagation();
      const b = e.target.closest('button[data-p]');
      if (b) { e.preventDefault(); focusPane(Q); open(b.dataset.p, e.ctrlKey || e.metaKey ? { newTab: true } : {}); }
    });
    Q.act.addEventListener('auxclick', e => { const b = e.target.closest('button[data-p]'); if (b && e.button === 1) { e.preventDefault(); open(b.dataset.p, { newTab: true }); } });
    Q.act.addEventListener('contextmenu', e => { const b = e.target.closest('button[data-p]'); if (b) { e.preventDefault(); e.stopPropagation(); showCtx(b.dataset.p, e.clientX, e.clientY); } });
    Q.act.addEventListener('toggle', e => { if (e.target.matches('details.dabox')) { LS.set('cortexui.dayact', e.target.open); Q.act.dataset.h = ''; } }, true);
  }
  if (Q.act.parentElement !== host || host.lastElementChild !== Q.act) host.append(Q.act);
  dayActRender(Q);
}
// Keep the list current while working: anything saved repaints the open days' lists (cheaply; unchanged lists are left alone).
const repaintDayAct = debounce(() => { for (const Q of panes) if (Q.act && isDaily(Q.active)) dayActRender(Q); }, 1500);
setInterval(repaintDayAct, 30000);

// Start-up: the account (for Sign out) and the app-wide settings (theme colour).
(async () => { for (let i = 0; i < 200 && !api; i++) await sleep(50); loadAccount(); loadSettings(); })();
}
