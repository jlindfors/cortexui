// Lists (shopping lists and other checklists): how a list is stored and every change you can make to one.
// Shared by the server (which applies each change atomically) and the page (which shows it at once).
// A list has headings ("sections", such as one per store) and items. Each item remembers its heading and its
// place, so an item that was checked off and later restored goes back where it was.
(function (root) {
  'use strict';
  const okId = v => typeof v === 'string' && /^[a-z0-9]{4,24}$/.test(v);
  const txt = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const key = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const MAX_ITEMS = 3000, MAX_SECS = 100;

  function clean(d) {
    d = d && typeof d === 'object' ? d : {};
    const sections = [], sids = new Set();
    for (const s of Array.isArray(d.sections) ? d.sections : []) {
      const name = txt(s?.name, 100);
      if (!okId(s?.id) || sids.has(s.id) || !name) continue;
      sids.add(s.id); sections.push({ id: s.id, name });
      if (sections.length >= MAX_SECS) break;
    }
    const items = [], iids = new Set();
    for (const x of Array.isArray(d.items) ? d.items : []) {
      const text = txt(x?.text, 300);
      if (!okId(x?.id) || iids.has(x.id) || !text) continue;
      iids.add(x.id);
      const done = x.done === true;
      items.push({ id: x.id, text, sec: sids.has(x.sec) ? x.sec : '', done, order: fin(x.order) ? x.order : items.length, doneAt: done && fin(x.doneAt) ? x.doneAt : 0, note: txt(x.note, 300), task: task(x.task) });
      if (items.length >= MAX_ITEMS) break;
    }
    return { icon: txt(d.icon, 16), color: /^[a-z]{3,12}$/.test(d.color || '') ? d.color : '', sections, items, notes: typeof d.notes === 'string' ? d.notes.slice(0, 200000) : '' };
  }
  // An item added from a task in a note remembers that task while it is open: { p: note path, k: the item's text key }.
  function task(v) { const p = typeof v?.p === 'string' ? v.p.slice(0, 1000) : '', k = typeof v?.k === 'string' ? v.k.slice(0, 300) : ''; return p && k ? { p, k } : undefined; }
  // Orders become 0, 1, 2… again after a move, so they never drift into tiny fractions.
  function renumber(o) { o.items.sort((a, b) => a.order - b.order).forEach((x, i) => { x.order = i; }); }
  const maxOrder = o => o.items.reduce((m, x) => Math.max(m, x.order), -1);
  const find = (o, id) => o.items.find(x => x.id === id);
  const findText = (o, t) => { const k = key(t); return o.items.find(x => key(x.text) === k); };

  // Applies one change to o (a cleaned list, changed in place) and returns o.
  // add      {iid, text, sec?, task?}  A new item. If an item with that text is already there, it is restored instead,
  //                             under its own heading unless sec is given.
  // link     {iid, task}        Tie an item to the open task it came from (task null: no longer tied).
  // check    {iid, done}        Check off (moves it to Completed) or restore it.
  // edit     {iid, text?, note?}
  // move     {iid, sec, before?} Put it under heading sec ('' = no heading), before item `before` or at the end.
  // del      {iid}
  // reset    {}                 Restore every completed item: ready for the next trip.
  // clear    {}                 Delete every completed item.
  // addSec   {sid, name}        A new heading (at the end).
  // renameSec {sid, name}  delSec {sid} (its items keep going, without a heading)  moveSec {sid, dir: -1|1}
  function apply(o, op, now = Date.now()) {
    if (!op || typeof op !== 'object') return o;
    const it = okId(op.iid) ? find(o, op.iid) : null;
    const secOk = s => s === '' || o.sections.some(x => x.id === s);
    switch (op.op) {
      case 'add': {
        const text = txt(op.text, 300); if (!text) break;
        const same = findText(o, text), sec = typeof op.sec === 'string' && secOk(op.sec) ? op.sec : null;
        if (same) { same.done = false; same.doneAt = 0; if (task(op.task)) same.task = task(op.task); if (sec != null && sec !== same.sec) { same.sec = sec; same.order = maxOrder(o) + 1; } break; }
        if (!okId(op.iid) || o.items.length >= MAX_ITEMS || find(o, op.iid)) break;
        o.items.push({ id: op.iid, text, sec: sec ?? '', done: false, order: maxOrder(o) + 1, doneAt: 0, note: '', task: task(op.task) });
        break;
      }
      case 'check': if (it) { it.done = op.done !== false; it.doneAt = it.done ? now : 0; } break;
      case 'edit':
        if (!it) break;
        if (typeof op.text === 'string' && txt(op.text, 300)) it.text = txt(op.text, 300);
        if (typeof op.note === 'string') it.note = txt(op.note, 300);
        break;
      case 'move': {
        if (!it || typeof op.sec !== 'string' || !secOk(op.sec)) break;
        const before = okId(op.before) && op.before !== it.id ? find(o, op.before) : null;
        it.sec = op.sec; it.order = before ? before.order - 0.5 : maxOrder(o) + 1;
        renumber(o); break;
      }
      case 'link': if (it) it.task = task(op.task); break;
      case 'del': if (it) o.items = o.items.filter(x => x !== it); break;
      case 'reset': for (const x of o.items) if (x.done) { x.done = false; x.doneAt = 0; } break;
      case 'clear': o.items = o.items.filter(x => !x.done); break;
      case 'addSec': {
        const name = txt(op.name, 100);
        if (!okId(op.sid) || !name || o.sections.length >= MAX_SECS || o.sections.some(s => s.id === op.sid || key(s.name) === key(name))) break;
        o.sections.push({ id: op.sid, name }); break;
      }
      case 'renameSec': { const s = o.sections.find(x => x.id === op.sid), name = txt(op.name, 100); if (s && name) s.name = name; break; }
      case 'delSec': if (o.sections.some(x => x.id === op.sid)) { o.sections = o.sections.filter(x => x.id !== op.sid); for (const x of o.items) if (x.sec === op.sid) x.sec = ''; } break;
      case 'moveSec': {
        const i = o.sections.findIndex(x => x.id === op.sid), j = i + (op.dir < 0 ? -1 : 1);
        if (i >= 0 && j >= 0 && j < o.sections.length) [o.sections[i], o.sections[j]] = [o.sections[j], o.sections[i]];
        break;
      }
    }
    return o;
  }
  // Text pasted or typed as lines: "# Walmart" starts a heading, "- milk", "- [ ] milk", "* milk" or "milk" are items.
  function parseLines(s) {
    const out = []; let sec = null;
    for (const raw of String(s || '').split(/\r?\n/)) {
      const l = raw.trim(); if (!l) continue;
      const h = l.match(/^#{1,6}\s+(.+)$/);
      if (h) { sec = txt(h[1], 100); out.push({ heading: sec }); continue; }
      const m = l.match(/^(?:[-*+]|\d+[.)])?\s*(?:\[( |x|X)\]\s*)?(.*)$/), text = txt(m[2], 300);
      if (text) out.push({ text, sec, done: m[1] === 'x' || m[1] === 'X' });
    }
    return out;
  }
  const API = { clean, apply, parseLines, key };
  if (typeof module === 'object' && module.exports) module.exports = API; else root.CortexLists = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
