'use strict';
// The AI tool layer: every action an AI can take in CortexUI, described once. The MCP connector (/mcp), the test
// console and the chat test in Settings → AI all call these same tools, and so will the chatbot, voice mode and
// automations later. Add a tool here and it shows up everywhere, with its switch, audit log entry and approval rule.
//
// A tool: { name, title, description, write, input (JSON Schema), run(W, args, ctx) }.
//   write: it changes something (read-only tokens can't see it; it can be dry-run and can need approval).
//   run returns plain data; ctx = { dry, tz } (dry: say what would change without saving).
const crypto = require('crypto');

module.exports = function makeTools(S) {
  // S: what server.js shares: { now, broadcast, CLEAN, putCustom, cleanRel, LISTS, OD, objOut, OBJECT_TYPES }
  const fail = (msg, code = 'bad_request') => Object.assign(new Error(msg), { tool: true, code });
  const DAILY = /^Daily\/(\d{4}-\d{2}-\d{2})$/;
  const kindOfNote = p => (DAILY.test(p) ? 'daily' : /^Atomic\//i.test(p) ? 'atomic' : 'page');
  const baseName = p => String(p).split('/').pop();
  const iso = t => (t ? new Date(t).toISOString() : null);
  const lc = s => String(s || '').toLowerCase();
  const BUILTIN = { person: 'People', place: 'Places', link: 'Links', list: 'Lists', recipe: 'Recipes', movie: 'Movies', book: 'Books', tracker: 'Trackers', area: 'Areas' };
  const MAX_TEXT = 100000;

  // ---------- dates in the owner's time zone ----------
  function dayIn(tz, offset = 0) {
    let zone = tz; try { new Intl.DateTimeFormat('en-CA', { timeZone: zone }); } catch { zone = 'UTC'; }
    const d = new Date(Date.now() + offset * 86400000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  }
  function dayArg(v, tz) {
    const s = lc(v).trim();
    if (!s || s === 'today') return dayIn(tz);
    if (s === 'yesterday') return dayIn(tz, -1);
    if (s === 'tomorrow') return dayIn(tz, 1);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00Z'))) return s;
    throw fail('Give the date as YYYY-MM-DD, or today, yesterday or tomorrow.');
  }

  // ---------- custom object types ----------
  function defsOf(W) {
    return W.Q.byType.all('objdef').map(r => { try { return { id: r.id, name: r.name, ...S.OD.cleanDef(JSON.parse(r.data)) }; } catch { return null; } }).filter(Boolean);
  }
  function findDef(W, type) {
    const k = lc(type).trim();
    return defsOf(W).find(d => d.id === type || lc(d.name) === k || lc(d.singular) === k || d.key === S.OD.keyOf(type)) || null;
  }
  // Values keyed by property name (or id), as an AI would give them, become values keyed by property id.
  function valuesByName(def, fields) {
    const v = {}, unknown = [];
    for (const [k, x] of Object.entries(fields || {})) {
      const p = def.props.find(q => q.id === k || lc(q.name) === lc(k));
      if (p) v[p.id] = x; else unknown.push(k);
    }
    if (unknown.length) throw fail(`${def.name} has no ${unknown.map(u => `"${u}"`).join(', ')}. Its properties: ${def.props.map(p => p.name).join(', ') || 'none'}.`);
    return v;
  }
  const namedValues = (def, v) => Object.fromEntries(def.props.filter(p => v?.[p.id] !== undefined && v[p.id] !== '' && v[p.id] !== null).map(p => [p.name, v[p.id]]));

  // ---------- how an entry reads to an AI ----------
  function describeObject(W, r) {
    const o = S.objOut(r), out = { id: o.id, type: o.type, name: o.name, created: iso(o.created), modified: iso(o.mtime) };
    if (o.type === 'custom') {
      const d = defsOf(W).find(x => x.id === o.def);
      return { ...out, type: d ? d.singular || d.name : 'entry', object: d ? d.name : null, fields: d ? namedValues(d, o.v) : o.v, favorite: o.fav === true };
    }
    if (o.type === 'list') {
      const secs = [{ id: '', name: '' }, ...(o.sections || [])];
      return { ...out, sections: secs.map(s => ({ name: s.name || '(no heading)', items: (o.items || []).filter(x => x.sec === s.id).sort((a, b) => a.order - b.order).map(x => ({ text: x.text, done: x.done, ...(x.note ? { note: x.note } : {}) })) })).filter(s => s.items.length || s.name !== '(no heading)'), notes: o.notes || undefined };
    }
    if (o.type === 'tracker') {
      const log = Object.entries(o.log || {}).sort().slice(-30);
      const { memo, log: _l, ...rest } = o;
      return { ...out, ...rest, id: o.id, type: o.type, name: o.name, created: out.created, modified: out.modified, recentLog: Object.fromEntries(log) };
    }
    const { created, mtime, files, ...rest } = o;
    return { ...rest, ...out };
  }
  function describeNote(n) {
    const body = String(n.body || '');
    return { kind: kindOfNote(n.path), path: n.path, title: baseName(n.path), created: iso(n.created), modified: iso(n.mtime), body: body.length > MAX_TEXT ? body.slice(0, MAX_TEXT) + '\n…(cut)' : body };
  }

  function snippet(text, terms) {
    const s = String(text || '').replace(/\s+/g, ' '), l = s.toLowerCase();
    let at = -1; for (const t of terms) { const i = l.indexOf(t); if (i >= 0 && (at < 0 || i < at)) at = i; }
    if (at < 0) return s.slice(0, 160);
    const a = Math.max(0, at - 70);
    return (a ? '…' : '') + s.slice(a, at + 110) + (at + 110 < s.length ? '…' : '');
  }

  // ---------- small argument checks (the schemas are also what AIs see) ----------
  function check(tool, args) {
    if (args == null) args = {};
    if (typeof args !== 'object' || Array.isArray(args)) throw fail('Arguments must be an object.');
    const sc = tool.input, props = sc.properties || {};
    for (const k of Object.keys(args)) if (!props[k]) throw fail(`Unknown argument "${k}". This tool takes: ${Object.keys(props).join(', ') || 'nothing'}.`);
    for (const k of sc.required || []) if (args[k] === undefined || args[k] === null || args[k] === '') throw fail(`"${k}" is required.`);
    for (const [k, p] of Object.entries(props)) {
      const v = args[k]; if (v === undefined || v === null) continue;
      const bad = () => fail(`"${k}" should be ${p.type === 'array' ? 'a list of text' : p.type === 'object' ? 'an object' : 'a ' + p.type}.`);
      if (p.type === 'string' && typeof v !== 'string') throw bad();
      if (p.type === 'integer' && !Number.isInteger(v)) throw bad();
      if (p.type === 'number' && (typeof v !== 'number' || !Number.isFinite(v))) throw bad();
      if (p.type === 'boolean' && typeof v !== 'boolean') throw bad();
      if (p.type === 'object' && (typeof v !== 'object' || Array.isArray(v))) throw bad();
      if (p.type === 'array' && (!Array.isArray(v) || (p.items?.type === 'string' && v.some(x => typeof x !== 'string')))) throw bad();
      if (p.enum && !p.enum.includes(v)) throw fail(`"${k}" must be one of: ${p.enum.join(', ')}.`);
      if (typeof v === 'string' && p.maxLength && v.length > p.maxLength) throw fail(`"${k}" is too long (at most ${p.maxLength} characters).`);
      if (Array.isArray(v) && p.maxItems && v.length > p.maxItems) throw fail(`"${k}" has too many entries (at most ${p.maxItems}).`);
    }
    return args;
  }

  // Every piece of text inside an object (list items, recipe lines, fields), for search snippets.
  function flat(v, out = [], depth = 0) {
    if (depth > 6 || out.length > 400) return out;
    if (typeof v === 'string') { if (v.trim() && !/^[a-z0-9]{6,32}$/.test(v)) out.push(v); }
    else if (Array.isArray(v)) for (const x of v) flat(x, out, depth + 1);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['id', 'sec', 'photo', 'image', 'icon', 'color', 'files', 'areas', 'def', 'log', 'memo'].includes(k)) flat(x, out, depth + 1);
    return out;
  }
  const id8 = () => crypto.randomBytes(5).toString('hex');
  function saveNote(W, path, body) {
    const t = S.now();
    W.Q.putNote.run(path, body, t, t);
    S.broadcast(W, { paths: [path] });
    return t;
  }
  function resolveList(W, ref) {
    const rows = W.Q.byType.all('list');
    const r = rows.find(x => x.id === ref) || rows.find(x => lc(x.name) === lc(ref).trim());
    if (!r) throw fail(`There is no list called "${ref}". Lists: ${rows.map(x => x.name).join(', ') || 'none yet'}.`, 'not_found');
    return W.Q.getObject.get(r.id);
  }
  // Text lines for recipes ("1 cup flour"), which keep their lines as { t }.
  const lines = v => (Array.isArray(v) ? v.map(x => (typeof x === 'string' ? { t: x } : x)) : v);

  const TOOLS = [
    {
      name: 'search', title: 'Search', write: false,
      description: 'Search notes (daily notes and pages) and objects (people, places, links, lists, recipes, movies, books, trackers, areas and custom objects) by words. Every word must appear. Leave query empty to list the most recently changed items, optionally of one type.',
      input: { type: 'object', additionalProperties: false, properties: {
        query: { type: 'string', maxLength: 300, description: 'Words to look for. Empty: most recently changed.' },
        type: { type: 'string', maxLength: 60, description: 'Only this kind: note, daily, page, person, place, link, list, recipe, movie, book, tracker, area, or the name of a custom object (see list_object_types).' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many results (default 20, at most 50).' }
      } },
      run(W, a) {
        const terms = lc(a.query).split(/\s+/).filter(Boolean), limit = Math.min(Math.max(a.limit || 20, 1), 50);
        const type = lc(a.type).trim(), def = type && !['note', 'notes', 'daily', 'page', 'pages', 'atomic'].includes(type) && !BUILTIN[type] ? findDef(W, a.type) : null;
        if (type && !def && !['note', 'notes', 'daily', 'page', 'pages', 'atomic'].includes(type) && !BUILTIN[type]) throw fail(`Unknown type "${a.type}". Use note, daily, page, ${Object.keys(BUILTIN).join(', ')} or a custom object's name.`);
        const has = h => terms.every(t => h.includes(t));
        const hits = [];
        if (!type || ['note', 'notes', 'daily', 'page', 'pages', 'atomic'].includes(type)) {
          for (const n of W.Q.allNotes.all()) {
            const k = kindOfNote(n.path);
            if (type === 'daily' && k !== 'daily') continue;
            if ((type === 'page' || type === 'pages') && k !== 'page') continue;
            if (type === 'atomic' && k !== 'atomic') continue;
            if (!String(n.body).trim() && k === 'daily') continue;
            const h = lc(n.path + '\n' + n.body);
            if (terms.length && !has(h)) continue;
            hits.push({ score: terms.length && terms.every(t => lc(n.path).includes(t)) ? 2 : 1, t: n.mtime, r: { kind: k, path: n.path, title: baseName(n.path), modified: iso(n.mtime), snippet: snippet(n.body, terms) } });
          }
        }
        if (!['note', 'notes', 'daily', 'page', 'pages', 'atomic'].includes(type)) {
          const defs = defsOf(W);
          for (const r of W.Q.allObjects.all()) {
            if (r.type === 'objdef') continue;
            let data = {}; try { data = JSON.parse(r.data); } catch {}
            if (def ? r.type !== 'custom' || data.def !== def.id : type && r.type !== type) continue;
            const h = lc(r.name + '\n' + r.data);
            if (terms.length && !has(h)) continue;
            const d = r.type === 'custom' ? defs.find(x => x.id === data.def) : null;
            hits.push({ score: terms.length && terms.every(t => lc(r.name).includes(t)) ? 3 : 1, t: r.mtime, r: { kind: d ? d.singular || d.name : r.type, id: r.id, name: r.name, modified: iso(r.mtime), snippet: terms.length ? snippet(r.name + ' ' + flat(r.type === 'custom' ? data.v : data).join(' '), terms) : undefined } });
          }
        }
        hits.sort((x, y) => y.score - x.score || y.t - x.t);
        return { count: hits.length, results: hits.slice(0, limit).map(h => h.r) };
      }
    },
    {
      name: 'read_entry', title: 'Read an entry', write: false,
      description: 'Read one note or object in full. Give the path of a note (such as "Projects/Garden plan" or "Daily/2026-12-16"), the id of an object (from search), or a name.',
      input: { type: 'object', additionalProperties: false, properties: {
        path: { type: 'string', maxLength: 1000, description: 'A note path, or a date (YYYY-MM-DD) for that daily note.' },
        id: { type: 'string', maxLength: 40, description: 'An object id from search.' },
        name: { type: 'string', maxLength: 300, description: 'The name of an object or note, when you have no id or path.' }
      } },
      run(W, a) {
        if (a.id) { const r = W.Q.getObject.get(a.id); if (!r || r.type === 'objdef') throw fail('Nothing has that id.', 'not_found'); return describeObject(W, r); }
        if (a.path) {
          const k = S.cleanRel(/^\d{4}-\d{2}-\d{2}$/.test(a.path) ? 'Daily/' + a.path : a.path.replace(/\.md$/i, ''));
          const n = k && W.Q.getNote.get(k); if (!n) throw fail(`There is no note at "${a.path}".`, 'not_found');
          return describeNote(W.Q.allNotes.all().find(x => x.path === n.path) || n);
        }
        if (a.name) {
          const want = lc(a.name).trim();
          const objs = W.Q.allObjects.all().filter(r => r.type !== 'objdef' && lc(r.name) === want);
          if (objs.length === 1) return describeObject(W, objs[0]);
          const notes = W.Q.allNotes.all().filter(n => lc(baseName(n.path)) === want || lc(n.path) === want);
          if (!objs.length && notes.length === 1) return describeNote(notes[0]);
          if (objs.length + notes.length > 1) return { ambiguous: true, message: 'More than one thing has that name. Read one by id or path.', matches: [...objs.map(r => ({ id: r.id, type: r.type, name: r.name })), ...notes.map(n => ({ path: n.path }))] };
          throw fail(`Nothing is called "${a.name}". Try search.`, 'not_found');
        }
        throw fail('Give a path, an id or a name.');
      }
    },
    {
      name: 'get_daily_note', title: "Today's daily note", write: false,
      description: "Read the daily note (journal page) for today, or for another day. Days follow the owner's time zone.",
      input: { type: 'object', additionalProperties: false, properties: {
        date: { type: 'string', maxLength: 10, description: 'YYYY-MM-DD, or today (default), yesterday or tomorrow.' }
      } },
      run(W, a, ctx) {
        const day = dayArg(a.date, ctx.tz), p = 'Daily/' + day, n = W.Q.allNotes.all().find(x => x.path.toLowerCase() === p.toLowerCase());
        return { date: day, path: p, today: day === dayIn(ctx.tz), exists: !!(n && n.body.trim()), body: n ? n.body : '', modified: iso(n?.mtime) };
      }
    },
    {
      name: 'append_to_daily_note', title: 'Add to the daily note', write: true,
      description: 'Add text to the end of the daily note for today (or another day). Markdown works: "- [ ] Call the dentist" adds a task, [[Name]] links a person, page or object.',
      input: { type: 'object', additionalProperties: false, required: ['text'], properties: {
        text: { type: 'string', maxLength: 20000, description: 'The text to add, in Markdown.' },
        date: { type: 'string', maxLength: 10, description: 'YYYY-MM-DD, or today (default), yesterday or tomorrow.' }
      } },
      run(W, a, ctx) {
        const day = dayArg(a.date, ctx.tz), p = 'Daily/' + day;
        const cur = W.Q.getNote.get(p), path = cur ? cur.path : p, body = cur ? cur.body : '';
        const text = String(a.text).replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
        if (!text) throw fail('"text" is empty.');
        const before = body.replace(/\s+$/, ''), last = before.split('\n').pop() || '';
        const item = /^\s*([-*+]|\d+[.)])\s/;
        const sep = !before ? '' : item.test(last) && item.test(text) ? '\n' : '\n\n';
        const next = before + sep + text + '\n';
        if (ctx.dry) return { dryRun: true, date: day, path, wouldAdd: text, newEnding: next.slice(-600) };
        saveNote(W, path, next);
        return { done: true, date: day, path, added: text };
      }
    },
    {
      name: 'list_object_types', title: 'Object types', write: false,
      description: 'List the kinds of things that can be created (built-in objects and custom objects with their properties), and the lists that exist. Call this before create_entry for a custom object.',
      input: { type: 'object', additionalProperties: false, properties: {} },
      run(W) {
        return {
          builtIn: {
            page: 'A page (note). name = path, may include folders ("Projects/Garden plan"). text = the page in Markdown.',
            person: 'fields: nickname, relationship, birthday (YYYY-MM-DD), address, likes (list), dislikes (list), howWeMet, phones/emails ([{label, value}]). text = notes.',
            place: 'fields: category, address, hours, phones/websites ([{label, value}]). text = notes.',
            link: 'fields: url (required), title, description, tags (list). text = notes.',
            list: 'A checklist such as a shopping list. fields: items (list of text). Add to an existing list with add_to_list.',
            recipe: 'fields: description, servings, ingredients (list of lines), steps (list of lines), category, cuisine, tags. text = notes.',
            movie: 'fields: year, description, genres (list), directors (list), cast (list), runtime (minutes), status (want = on the watchlist, or watched), own (want = want to buy it, own = in my collection), formats (list: 4K, Blu-ray, DVD, Digital), rating (0-5 in half steps, like 3.5), watched (list of YYYY-MM-DD days), tags. text = notes.',
            book: 'fields: authors (list), year, pages, publisher, isbn, genres (list), description, status (want = want to read, reading, or read), page (current page while reading), own (want = want to buy it, own = on my shelf), formats (list: Hardcover, Paperback, Ebook, Audiobook), rating (0-5 in half steps, like 3.5), read (list of YYYY-MM-DD days finished), tags. text = notes.',
            area: 'A part of life or work (Health, Home). fields: description.',
            tracker: 'fields: kind (check, count, amount, measure, time, rating), unit, target. text = notes.'
          },
          custom: defsOf(W).filter(d => !d.archived).map(d => ({ name: d.name, singular: d.singular, description: d.description || undefined, titleFromFields: d.title?.mode === 'pattern', properties: d.props.map(p => ({ name: p.name, type: p.type, ...(p.choices ? { choices: p.choices } : {}), ...(p.required ? { required: true } : {}) })) })),
          lists: W.Q.byType.all('list').map(r => r.name)
        };
      }
    },
    {
      name: 'create_entry', title: 'Create an entry', write: true,
      description: 'Create a page or an object of any type: person, place, link, list, recipe, movie, book, area, tracker, or a custom object by its name (see list_object_types). Nothing existing is changed.',
      input: { type: 'object', additionalProperties: false, required: ['type'], properties: {
        type: { type: 'string', maxLength: 60, description: 'page, person, place, link, list, recipe, movie, book, area, tracker, or a custom object name such as "Cases".' },
        name: { type: 'string', maxLength: 300, description: 'Its name or title (a path for a page). Custom objects that build their title from properties can leave it out.' },
        fields: { type: 'object', description: 'Properties by name, as list_object_types describes them.' },
        text: { type: 'string', maxLength: 200000, description: 'Body text in Markdown: the page itself, or the notes of an object.' }
      } },
      run(W, a, ctx) {
        const type = lc(a.type).trim(), name = String(a.name || '').replace(/\s+/g, ' ').trim(), fields = a.fields || {};
        if (type === 'page' || type === 'note') {
          if (!name) throw fail('A page needs a name.');
          const k = S.cleanRel(name.replace(/\.md$/i, ''));
          if (!k || /^Daily\//i.test(k)) throw fail('That is not a usable page name. Use append_to_daily_note for daily notes.');
          if (W.Q.getNote.get(k)) throw fail(`A page called "${k}" already exists.`, 'conflict');
          const body = String(a.text || '');
          if (ctx.dry) return { dryRun: true, wouldCreate: { kind: 'page', path: k, body } };
          saveNote(W, k, body);
          return { done: true, kind: 'page', path: k };
        }
        if (BUILTIN[type]) {
          if (!name) throw fail(`A ${type} needs a name.`);
          if (/[\[\]|#^]/.test(name)) throw fail('Names cannot have [ ] | # or ^ in them.');
          const o = { ...fields, type, name };
          if (a.text) o.notes = a.text;
          if (type === 'recipe') { o.ingredients = lines(o.ingredients); o.steps = lines(o.steps); }
          if (type === 'link' && !fields.url) throw fail('A link needs fields.url.');
          let items = [];
          if (type === 'list') { items = Array.isArray(fields.items) ? fields.items.filter(x => typeof x === 'string' && x.trim()).slice(0, 500) : []; o.items = []; }
          let data = S.CLEAN[type](o);
          if (type === 'list') { for (const text of items) S.LISTS.apply(data, { op: 'add', iid: id8(), text }); data = S.CLEAN.list(data); }
          if (type === 'link' && !data.url) throw fail('fields.url is not a web address (http or https).');
          if (ctx.dry) return { dryRun: true, wouldCreate: { type, name, ...data } };
          const id = crypto.randomBytes(8).toString('hex'), t = S.now();
          W.Q.putObject.run(id, type, name, JSON.stringify(data), t, t);
          S.broadcast(W, { objects: [id] });
          return { done: true, type, id, name };
        }
        const def = findDef(W, a.type);
        if (!def) throw fail(`There is no object type "${a.type}". Use page, ${Object.keys(BUILTIN).join(', ')}, or one of: ${defsOf(W).map(d => d.name).join(', ') || '(no custom objects yet)'}.`, 'not_found');
        const v = valuesByName(def, fields);
        if (a.text) { const p = def.props.find(q => q.type === 'longtext' && v[q.id] === undefined); if (p) v[p.id] = a.text; else throw fail(`${def.name} has no rich text property left for "text". Put it in fields.`); }
        const miss = def.props.filter(p => p.required && (v[p.id] === undefined || v[p.id] === '')).map(p => p.name);
        if (miss.length) throw fail(`${def.name} needs: ${miss.join(', ')}.`);
        if (ctx.dry) { const clean = S.OD.cleanValues(def, v); return { dryRun: true, wouldCreate: { type: def.singular || def.name, object: def.name, name: name || '(from its properties)', fields: namedValues(def, clean) } }; }
        const r = S.putCustom(W, { type: 'custom', def: def.id, v, name, manual: !!name && def.title?.mode === 'pattern' && def.title?.override });
        if (r.status !== 200) throw fail(typeof r.body === 'string' ? r.body : 'Could not save it.');
        S.broadcast(W, { objects: [r.body.id] });
        return { done: true, type: def.singular || def.name, object: def.name, id: r.body.id, name: r.body.name };
      }
    },
    {
      name: 'add_to_list', title: 'Add to a list', write: true,
      description: 'Add items to a list, such as a shopping list, optionally under a heading (such as a store). An item already on the list (checked off or not) is put back instead of added twice.',
      input: { type: 'object', additionalProperties: false, required: ['list', 'items'], properties: {
        list: { type: 'string', maxLength: 200, description: 'The list name (or id).' },
        items: { type: 'array', items: { type: 'string' }, maxItems: 200, description: 'The items to add, one per entry.' },
        section: { type: 'string', maxLength: 100, description: 'A heading in the list to put them under (made if missing).' }
      } },
      run(W, a, ctx) {
        const cur = resolveList(W, a.list), o = S.CLEAN.list(JSON.parse(cur.data));
        const items = a.items.map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
        if (!items.length) throw fail('"items" is empty.');
        let sec = '', madeSec = null;
        if (a.section && a.section.trim()) {
          const s = o.sections.find(x => lc(x.name) === lc(a.section).trim());
          if (s) sec = s.id; else { madeSec = a.section.replace(/\s+/g, ' ').trim(); sec = id8(); S.LISTS.apply(o, { op: 'addSec', sid: sec, name: madeSec }); }
        }
        const restored = [], added = [];
        for (const text of items) {
          const had = o.items.find(x => lc(x.text) === lc(text));
          S.LISTS.apply(o, { op: 'add', iid: id8(), text, ...(sec ? { sec } : {}) });
          (had ? restored : added).push(text);
        }
        const res = { list: cur.name, added, restored, ...(madeSec ? { newHeading: madeSec } : {}) };
        if (ctx.dry) return { dryRun: true, ...res };
        W.Q.putObject.run(cur.id, 'list', cur.name, JSON.stringify(S.CLEAN.list(o)), cur.created, S.now());
        S.broadcast(W, { objects: [cur.id] });
        return { done: true, ...res };
      }
    }
  ];
  const byName = new Map(TOOLS.map(t => [t.name, t]));
  return { TOOLS, byName, check, dayIn, fail };
};
