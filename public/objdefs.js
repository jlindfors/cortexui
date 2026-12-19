'use strict';
// Custom objects: object types the user designs (Cases, Clients, Projects…). Shared by the page and the server, so an
// entry's values and its generated title come out the same before and after the server has it.
//
// A type definition is an object of type 'objdef'; its name is the plural ("Cases"). Each entry is an object of type
// 'custom' with { def: <definition id>, v: { <property id>: value } }. Its name is its title: typed by hand, or built
// from its properties (Case # - Company - Description).
(function (root, make) {
  const m = make();
  if (typeof module === 'object' && module.exports) module.exports = m;
  else root.CortexObjDefs = m;
})(typeof self !== 'undefined' ? self : this, function () {
  // Property types. An item list is a checklist kept in the entry (quotes, steps, parts); a log keeps one number a day
  // (pages read, hours worked, done or not), like a tracker.
  const TYPES = {
    text: 'Text', longtext: 'Rich text', number: 'Number', checkbox: 'Checkbox', select: 'Select', multi: 'Multi-select',
    date: 'Date', rating: 'Rating', url: 'Web address', email: 'Email', phone: 'Phone', image: 'Picture', files: 'Files', relation: 'Relation',
    items: 'Item list', log: 'Log (by day)'
  };
  // Types that hold a lot (or a structure) rather than one short value: not used in titles, cards or table columns.
  const BIG = new Set(['longtext', 'image', 'files', 'items', 'log']);
  // The blocks an entry's page is built from. need: the property types a block shows (none: it needs no property).
  const BLOCKS = {
    props: { label: 'Properties', need: null, about: 'Chosen properties as a list, click one to edit' },
    text: { label: 'Rich text', need: ['longtext'], about: 'A Rich text property, rendered' },
    items: { label: 'Item list', need: ['items'], about: 'Add, tick off and reorder items' },
    log: { label: 'Log & chart', need: ['log'], about: 'Today, total, progress, streak and a chart' },
    gallery: { label: 'Gallery', need: ['image', 'files'], about: 'Pictures and files, large' },
    relation: { label: 'Related items', need: ['relation'], about: 'What a relation points at, as cards' },
    linked: { label: 'Linked from objects', need: null, about: 'Entries of other objects that point here' },
    tasks: { label: 'Open tasks', need: null, about: 'Tasks in notes that link here' },
    backlinks: { label: 'Mentioned in', need: null, about: 'Notes that link here' },
    // Template blocks: what you write here in the designer is where every entry starts, and each entry can change its own copy.
    heading: { label: 'Heading', need: null, tpl: true, about: 'A heading, filled in for every entry' },
    note: { label: 'Text', need: null, tpl: true, about: 'Text to write in, starting with your own words' },
    table: { label: 'Table', need: null, tpl: true, about: 'A table with your columns, and rows to fill in' },
    callout: { label: 'Callout', need: null, tpl: true, about: 'A boxed note: info, tip, warning or danger' },
    divider: { label: 'Divider', need: null, about: 'A line between sections' }
  };
  const TONES = ['info', 'tip', 'warning', 'danger'];
  const LOG_KINDS = ['check', 'count', 'amount', 'rating'];
  // What a relation can point at: built-in objects, files, pages, or another custom object ('x:<definition id>').
  const TARGETS = { person: 'People', place: 'Places', link: 'Links', recipe: 'Recipes', movie: 'Movies', book: 'Books', list: 'Lists', tracker: 'Trackers', area: 'Areas', file: 'Files', page: 'Pages' };
  const COLORS = ['leaf', 'person', 'place', 'link', 'ember', 'rose', 'sky', 'slate'];
  // Names and slash words the built-in objects already use.
  const RESERVED = new Set(['person', 'people', 'place', 'places', 'link', 'links', 'tracker', 'trackers', 'list', 'lists', 'recipe', 'recipes', 'movie', 'movies', 'book', 'books', 'area', 'areas',
    'atomic', 'atomics', 'page', 'pages', 'file', 'files', 'task', 'tasks', 'daily', 'favorite', 'favorites', 'highlight', 'highlights', 'note', 'notes', 'new', 'object', 'objects']);
  const SEPS = [' ', ' - ', ' / ', ' · ', ', ', ' | '];

  const str = (v, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
  const line = (v, max = 300) => str(v, max * 2).replace(/\s+/g, ' ').trim().slice(0, max);
  const num = (v, lo = -1e15, hi = 1e15) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
  const isId = x => typeof x === 'string' && /^[a-z0-9]{4,32}$/.test(x);
  // A real calendar day as YYYY-MM-DD (2026-02-30 is not one).
  const date = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && (d => !isNaN(d) && d.toISOString().slice(0, 10) === v)(new Date(v + 'T00:00:00Z')) ? v : '');
  const keyOf = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 24);
  const newId = () => Math.random().toString(36).slice(2, 10);

  function cleanProp(p, seen) {
    if (!p || typeof p !== 'object') return null;
    const type = TYPES[p.type] ? p.type : 'text';
    let id = isId(p.id) && !seen.has(p.id) ? p.id : newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    const name = line(p.name, 60) || TYPES[type];
    const out = { id, name, type, required: p.required === true, ask: p.ask !== false };
    if (type === 'select' || type === 'multi') out.choices = [...new Set((Array.isArray(p.choices) ? p.choices : []).map(c => line(c, 60)).filter(Boolean))].slice(0, 60);
    if (type === 'relation') {
      const t = typeof p.target === 'string' ? p.target : '';
      out.target = TARGETS[t] || /^x:[a-z0-9]{4,32}$/.test(t) ? t : 'person';
      out.many = p.many === true;
    }
    if (type === 'number') out.unit = line(p.unit, 20);
    if (type === 'rating') out.max = Math.round(num(p.max, 3, 10) ?? 5);
    if (type === 'items') { out.check = p.check !== false; out.numbered = p.numbered === true; }
    if (type === 'log') {
      out.kind = LOG_KINDS.includes(p.kind) ? p.kind : 'amount'; out.unit = line(p.unit, 20); out.step = num(p.step, 0.0001, 1e6) ?? 1;
      out.goal = num(p.goal, 0, 1e12); out.goalProp = isId(p.goalProp) ? p.goalProp : ''; out.daily = p.daily === true;
    }
    return out;
  }
  // A title part: { p: property id } or { t: fixed text }.
  function cleanTitle(t, props) {
    t = t && typeof t === 'object' ? t : {};
    const ids = new Set(props.map(p => p.id));
    const parts = (Array.isArray(t.parts) ? t.parts : []).map(x => (x && ids.has(x.p) ? { p: x.p } : x && typeof x.t === 'string' && x.t.trim() ? { t: line(x.t, 60) } : null)).filter(Boolean).slice(0, 12);
    return {
      mode: t.mode === 'pattern' && parts.length ? 'pattern' : 'typed', parts,
      sep: typeof t.sep === 'string' ? t.sep.replace(/[\[\]|#^\n]/g, '').slice(0, 8) : ' - ',
      override: t.override === true, max: Math.round(num(t.max, 10, 200) ?? 0) || 0
    };
  }
  function cleanDef(d) {
    d = d && typeof d === 'object' ? d : {};
    const seen = new Set(), props = (Array.isArray(d.props) ? d.props : []).map(p => cleanProp(p, seen)).filter(Boolean).slice(0, 60);
    const ids = new Set(props.map(p => p.id)), list = d.list && typeof d.list === 'object' ? d.list : {};
    return {
      singular: line(d.singular, 60), description: str(d.description, 2000).trim(), icon: line(d.icon, 8), color: COLORS.includes(d.color) ? d.color : 'leaf',
      key: keyOf(d.key || d.singular), props, title: cleanTitle(d.title, props), entry: d.entry === 'name' ? 'name' : 'form',
      list: {
        view: ['table', 'board', 'gallery'].includes(list.view) ? list.view : 'cards', group: ids.has(list.group) ? list.group : '',
        fields: [...new Set((Array.isArray(list.fields) ? list.fields : []).filter(x => ids.has(x)))].slice(0, 12),
        sort: list.sort === 'name' || ids.has(list.sort) ? list.sort : 'mtime', desc: list.desc !== false
      },
      page: cleanPage(d.page, props),
      archived: d.archived === true,
      // Tasks (- [ ] lines) written in its entries show on the Tasks page too, unless this is turned off.
      tasks: d.tasks !== false
    };
  }
  // The entry page: blocks in a main column and a side column. Blocks that need a missing property are dropped.
  function cleanPage(pg, props) {
    if (!pg || typeof pg !== 'object' || (!Array.isArray(pg.main) && !Array.isArray(pg.side))) return null;
    const ids = new Map(props.map(p => [p.id, p])), seen = new Set();
    const col = l => (Array.isArray(l) ? l : []).map(b => {
      if (!b || !BLOCKS[b.kind]) return null;
      const need = BLOCKS[b.kind].need, p = b.prop && ids.get(b.prop);
      if (need && (!p || !need.includes(p.type))) return null;
      let id = isId(b.id) && !seen.has(b.id) ? b.id : newId(); while (seen.has(id)) id = newId(); seen.add(id);
      const out = { id, kind: b.kind };
      if (need) out.prop = p.id;
      const title = line(b.title, 60); if (title) out.title = title;
      if (b.kind === 'props') out.props = [...new Set((Array.isArray(b.props) ? b.props : []).filter(x => ids.has(x)))];
      if (b.kind === 'heading') { out.text = line(b.text, 200); out.level = b.level === 3 ? 3 : 2; }
      if (b.kind === 'note') out.md = str(b.md, 20000);
      if (b.kind === 'callout') { out.tone = TONES.includes(b.tone) ? b.tone : 'info'; out.md = str(b.md, 5000); }
      if (b.kind === 'table') Object.assign(out, cleanTable(b, true));
      const w = b.when, wp = w && ids.get(w.p);
      if (wp && (wp.type === 'select' || wp.type === 'checkbox' || wp.type === 'multi')) out.when = { p: wp.id, eq: wp.type === 'checkbox' ? w.eq === true : line(w.eq, 60), not: w.not === true };
      return out;
    }).filter(Boolean).slice(0, 40);
    return { main: col(pg.main), side: col(pg.side) };
  }
  // A table: column names and rows of cells. In the designer it is the starting table; in an entry, that entry's own.
  function cleanTable(t, tpl) {
    const cols = (Array.isArray(t?.cols) ? t.cols : []).slice(0, 12).map(c => line(c, 60));
    if (!cols.length) cols.push('');
    const rows = (Array.isArray(t?.rows) ? t.rows : []).slice(0, tpl ? 50 : 1000).map(r => cols.map((_, i) => str(Array.isArray(r) ? r[i] : '', 2000).replace(/\r/g, '')));
    return { cols, rows };
  }
  // An entry's own copies of its template blocks, by block id. A block it has never changed shows the template.
  function cleanBlockData(bd) {
    const out = {};
    if (!bd || typeof bd !== 'object' || Array.isArray(bd)) return out;
    for (const [k, x] of Object.entries(bd).slice(0, 200)) {
      if (!isId(k)) continue;
      if (typeof x === 'string') out[k] = str(x, 200000);
      else if (x && typeof x === 'object' && Array.isArray(x.rows)) out[k] = cleanTable(x, false);
    }
    return out;
  }
  // The page a type gets until its layout is changed: everything, in a sensible order.
  function defaultPage(def) {
    const P = def.props, main = [], side = [];
    if (P.some(p => !BIG.has(p.type) && p.type !== 'longtext')) main.push({ id: 'b-props', kind: 'props', props: [] });
    for (const p of P) {
      const kind = { longtext: 'text', items: 'items', log: 'log', files: 'gallery' }[p.type];
      if (kind) main.push({ id: 'b-' + p.id, kind, prop: p.id });
    }
    main.push({ id: 'b-linked', kind: 'linked' }, { id: 'b-tasks', kind: 'tasks' }, { id: 'b-back', kind: 'backlinks' });
    return { main, side };
  }
  // Is a block shown for this entry? ("Visible when Status is Reading")
  function shows(b, v) {
    if (!b.when) return true;
    const x = v[b.when.p];
    const hit = typeof b.when.eq === 'boolean' ? (x === true) === b.when.eq : Array.isArray(x) ? x.includes(b.when.eq) : x === b.when.eq;
    return b.when.not ? !hit : hit;
  }
  // One property's value, or undefined when it is empty.
  function cleanValue(p, v) {
    switch (p.type) {
      case 'text': case 'phone': { const s = line(v, 500); return s || undefined; }
      case 'longtext': { const s = str(v, 200000); return s.trim() ? s : undefined; }
      case 'email': { const s = line(v, 300); return s || undefined; }
      case 'url': { const s = line(v, 2000); return s || undefined; }
      case 'number': return num(typeof v === 'string' && v.trim() ? Number(v) : v) ?? undefined;
      case 'checkbox': return v === true ? true : undefined;
      case 'select': { const s = line(v, 60); return s && p.choices.includes(s) ? s : undefined; }
      case 'multi': { const l = [...new Set((Array.isArray(v) ? v : []).map(x => line(x, 60)).filter(x => p.choices.includes(x)))]; return l.length ? l : undefined; }
      case 'date': return date(v) || undefined;
      case 'rating': { const n = num(v, 1, p.max); return n == null ? undefined : Math.round(n); }
      case 'image': { const s = line(v, 1000); return s || undefined; }
      case 'files': { const l = [...new Set((Array.isArray(v) ? v : []).map(x => str(x, 1000).trim()).filter(Boolean))].slice(0, 200); return l.length ? l : undefined; }
      case 'relation': {
        const l = [...new Set((Array.isArray(v) ? v : v ? [v] : []).map(x => str(x, 1000).trim()).filter(Boolean))].slice(0, p.many ? 200 : 1);
        return l.length ? l : undefined;
      }
      case 'items': {
        const seen = new Set();
        const l = (Array.isArray(v) ? v : []).map(x => {
          if (!x || typeof x.t !== 'string' || !x.t.trim()) return null;
          let id = isId(x.id) && !seen.has(x.id) ? x.id : newId(); while (seen.has(id)) id = newId(); seen.add(id);
          return { id, t: str(x.t, 5000).trim(), ...(x.done === true ? { done: true } : {}), ...(typeof x.note === 'string' && x.note.trim() ? { note: line(x.note, 200) } : {}) };
        }).filter(Boolean).slice(0, 2000);
        return l.length ? l : undefined;
      }
      case 'log': {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
        const out = {};
        for (const [k, x] of Object.entries(v).slice(-20000)) { const n = num(x, -1e12, 1e12); if (date(k) && n != null && !(n === 0 && p.kind !== 'amount')) out[k] = n; }
        return Object.keys(out).length ? out : undefined;
      }
    }
    return undefined;
  }
  function cleanValues(def, v) {
    v = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    const out = {};
    for (const p of def.props) { const x = cleanValue(p, v[p.id]); if (x !== undefined) out[p.id] = x; }
    return out;
  }
  // A value as plain text, for titles, cards and search. name(target, ref) gives a related item's name.
  function text(p, v, name) {
    if (v == null || v === '') return '';
    switch (p.type) {
      case 'checkbox': return v ? p.name : '';
      case 'multi': return v.join(', ');
      case 'rating': return '★'.repeat(v);
      case 'number': return String(v) + (p.unit ? ' ' + p.unit : '');
      case 'date': { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: 'numeric' }); }
      case 'relation': return v.map(r => (name ? name(p.target, r) : r) || '').filter(Boolean).join(', ');
      case 'files': return v.map(f => f.split('/').pop()).join(', ');
      case 'image': return '';
      case 'items': return v.length + (v.length === 1 ? ' item' : ' items');
      case 'log': { const s = Object.values(v).reduce((a, b) => a + b, 0); return p.kind === 'check' ? Object.keys(v).length + ' days' : String(Math.round(s * 100) / 100) + (p.unit ? ' ' + p.unit : ''); }
      case 'longtext': return v.replace(/\s+/g, ' ').trim().slice(0, 200);
      default: return String(v);
    }
  }
  // The title built from the pattern. Empty parts are left out with their separator.
  // A [[link]] name cannot hold [ ] | # or ^, so those become spaces.
  function buildTitle(def, v, name) {
    const t = def.title; if (t.mode !== 'pattern') return '';
    const bits = t.parts.map(x => (x.t ? x.t : (p => (p && !BIG.has(p.type) ? text(p, v[p.id], name) : ''))(def.props.find(p => p.id === x.p)))).map(s => String(s).replace(/[\[\]|#^\n]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
    let s = bits.join(t.sep || ' ').trim();
    if (t.max && s.length > t.max) s = s.slice(0, t.max - 1).trimEnd() + '…';
    return s.slice(0, 200);
  }
  // Ready-made objects to start from. Property ids are fixed so their titles and layouts can name them.
  const P = (id, name, type, x = {}) => ({ id, name, type, required: false, ask: true, ...x });
  const TEMPLATES = [
    { name: 'Cases', singular: 'Case', icon: '⚑', color: 'leaf', description: 'Support cases by customer.',
      props: [P('casenum', 'Case #', 'text', { required: true }), P('customer', 'Customer', 'relation', { target: 'person' }), P('company', 'Company', 'relation', { target: 'place' }), P('summary', 'Description', 'text'),
        P('status', 'Status', 'select', { choices: ['Open', 'Waiting', 'Closed'] }), P('opened', 'Opened', 'date'), P('contract', 'Contract', 'relation', { target: 'file', ask: false }), P('notes', 'Notes', 'longtext', { ask: false })],
      title: { mode: 'pattern', parts: [{ p: 'casenum' }, { p: 'company' }, { p: 'summary' }], sep: ' - ' }, list: { view: 'table', fields: ['customer', 'company', 'status', 'opened'], sort: 'mtime', desc: true },
      page: { main: [{ kind: 'callout', tone: 'info', md: 'Check the contract before promising a date.' }, { kind: 'heading', text: 'Timeline', level: 2 }, { kind: 'table', cols: ['Date', 'Who', 'What happened'], rows: [['', '', ''], ['', '', ''], ['', '', '']] },
        { kind: 'heading', text: 'Case notes', level: 2 }, { kind: 'note', md: '**Problem:** \n\n**Steps tried:** \n\n**Next step:** ' }, { kind: 'text', prop: 'notes' }, { kind: 'backlinks' }],
        side: [{ kind: 'props', props: [] }, { kind: 'linked' }, { kind: 'tasks' }] } },
    // Books are built in (with lookup); this template keeps the reading-log idea for courses.
    { name: 'Courses', singular: 'Course', icon: '🎓', color: 'link', description: 'Courses I want to take, am taking, or finished.',
      props: [P('teacher', 'Teacher', 'relation', { target: 'person', many: true }), P('where', 'Where', 'text'), P('status', 'Status', 'select', { choices: ['Want', 'Taking', 'Done'] }),
        P('lessons', 'Lessons', 'number', { unit: 'lessons' }), P('done', 'Lessons done', 'log', { kind: 'amount', unit: 'lessons', goalProp: 'lessons', daily: true, ask: false }),
        P('rating', 'Rating', 'rating', { ask: false }), P('takeaways', 'Takeaways', 'items', { check: false, ask: false }), P('notes', 'Notes', 'longtext', { ask: false })],
      list: { view: 'board', group: 'status', fields: ['teacher', 'where'], sort: 'mtime', desc: true },
      page: { main: [{ kind: 'log', prop: 'done', when: { p: 'status', eq: 'Taking' } }, { kind: 'items', prop: 'takeaways' }, { kind: 'text', prop: 'notes' }, { kind: 'backlinks' }], side: [{ kind: 'props', props: [] }, { kind: 'linked' }, { kind: 'tasks' }] } },
    { name: 'Clients', singular: 'Client', icon: '💼', color: 'person', description: 'People and companies I work for.',
      props: [P('contact', 'Contact', 'relation', { target: 'person' }), P('email', 'Email', 'email'), P('phone', 'Phone', 'phone'), P('site', 'Website', 'url'), P('stage', 'Stage', 'select', { choices: ['Lead', 'Active', 'Paused', 'Past'] }),
        P('rate', 'Rate', 'number', { unit: '$/h' }), P('hours', 'Hours', 'log', { kind: 'amount', unit: 'h', step: 0.5, ask: false }), P('notes', 'Notes', 'longtext', { ask: false })],
      list: { view: 'board', group: 'stage', fields: ['contact', 'rate'], sort: 'name', desc: false } },
    // Movies are built in (with lookup); this template is for series.
    { name: 'TV shows', singular: 'TV show', icon: '📺', color: 'rose', description: 'Series to watch and where I am in them.',
      props: [P('poster', 'Poster', 'image'), P('year', 'Year', 'number'), P('genre', 'Genre', 'multi', { choices: ['Drama', 'Comedy', 'Action', 'Sci-fi', 'Crime', 'Documentary', 'Animation'] }),
        P('status', 'Status', 'select', { choices: ['Want to watch', 'Watching', 'Waiting for next season', 'Finished', 'Dropped'] }), P('season', 'Season', 'number', { ask: false }),
        P('rating', 'Rating', 'rating', { ask: false }), P('notes', 'Notes', 'longtext', { ask: false })],
      list: { view: 'gallery', fields: ['year', 'status'], sort: 'name', desc: false } },
    { name: 'Workouts', singular: 'Workout', icon: '🏋️', color: 'ember', description: 'Routines and how often I do them.',
      props: [P('kind', 'Kind', 'select', { choices: ['Strength', 'Cardio', 'Mobility'] }), P('steps', 'Exercises', 'items', { check: true, numbered: true }), P('done', 'Done', 'log', { kind: 'check', daily: true, ask: false }), P('notes', 'Notes', 'longtext', { ask: false })],
      list: { view: 'cards', fields: ['kind', 'done'], sort: 'name', desc: false } }
  ];
  return { TONES, cleanTable, cleanBlockData, TYPES, TARGETS, COLORS, RESERVED, SEPS, BIG, BLOCKS, LOG_KINDS, TEMPLATES, cleanDef, cleanValues, cleanValue, cleanPage, defaultPage, shows, text, buildTitle, keyOf, newId };
});
