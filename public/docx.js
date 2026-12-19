'use strict';
// Word export: turns an entry, laid out as a small document model, into a styled .docx file. No dependencies.
//
// The model: { title, kind, icon, meta, accent, footer, props: [{ label, runs | chips | rating+max | check }], blocks }
// Blocks: { h: 1-3, runs } · { p: runs } · { list: [{ runs, lvl, check: null|'todo'|'done'|'doing'|'cancelled' }], ordered }
//   · { code, lang, html (highlight.js spans) } · { callout: tone, title, paras: [runs] } · { quote: [runs] }
//   · { table: { cols, rows: [[runs]] }, align } · { divider } · { section: 'Mentioned in' } · { stats: [[label, value]] }
// Runs: { t, b, i, s, code, mark, href, wiki } or { img: { data: Uint8Array, ext, w, h } }.
// fromHtml() reads rendered note HTML (marked + decorate) into blocks; loadImages() fetches the pictures it names.
(function (root) {
  // ---------- zip, stored (Word reads uncompressed parts fine, and it keeps this small) ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), parts = [], central = []; let off = 0;
    for (const [name, data] of files) {
      const nb = enc.encode(name), d = typeof data === 'string' ? enc.encode(data) : data, crc = crc32(d);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nb.length, true);
      parts.push(new Uint8Array(h.buffer), nb, d);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nb);
      off += 30 + nb.length + d.length;
    }
    const csize = central.reduce((s, p) => s + p.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
    let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  // ---------- helpers ----------
  // XML 1.0 refuses most control characters, so they are dropped.
  const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const hex = h => String(h).replace('#', '').toUpperCase();
  const rgb = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const okHex = c => /^#[0-9a-f]{6}$/i.test(String(c || ''));
  const plain = s => [{ t: String(s ?? '') }];

  // Code colours: the app's light highlight.js theme (app.css .hljs-*), with strings in blue rather than green.
  const HL = { base: '#24292F', bg: '#F6F8FA', border: '#D0D7DE', comment: '#6A737D', keyword: '#B0186B', string: '#0B5CAD', number: '#B45309', title: '#6F42C1', attr: '#005CC5', type: '#0E7490', del: '#B31D28' };
  function hlStyle(cls) {
    const has = (...k) => k.some(x => new RegExp('(^|\\s)hljs-' + x + '(\\s|$)').test(cls));
    if (has('comment', 'quote', 'meta')) return { c: HL.comment, i: 1 };
    if (has('keyword', 'selector-tag', 'doctag', 'section', 'name')) return { c: HL.keyword };
    if (has('string', 'regexp', 'addition', 'template-tag')) return { c: HL.string };
    if (has('number', 'literal', 'symbol', 'bullet')) return { c: HL.number };
    if (has('title', 'selector-id', 'selector-class')) return { c: HL.title };
    if (has('attr', 'attribute', 'property', 'variable', 'template-variable', 'params')) return { c: HL.attr };
    if (has('built_in', 'type', 'tag')) return { c: HL.type };
    if (has('deletion')) return { c: HL.del };
    return { c: HL.base };
  }
  // highlight.js HTML (nested spans) -> [{ t, cls }]: the innermost classes win, outer ones still count.
  function hlRuns(html) {
    const runs = [], stack = [], re = /<span class="([^"]*)">|<\/span>|([^<]+)/g; let m;
    const un = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    while ((m = re.exec(html))) { if (m[1] != null) stack.push(m[1]); else if (m[0] === '</span>') stack.pop(); else if (m[2]) runs.push({ t: un(m[2]), cls: stack.join(' ') }); }
    return runs;
  }
  const LANGS = { js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript', py: 'Python', python: 'Python', sh: 'Shell', bash: 'Bash', shell: 'Shell', zsh: 'Shell',
    ps1: 'PowerShell', powershell: 'PowerShell', json: 'JSON', yaml: 'YAML', yml: 'YAML', html: 'HTML', xml: 'XML', css: 'CSS', scss: 'SCSS', sql: 'SQL', md: 'Markdown', markdown: 'Markdown',
    c: 'C', cpp: 'C++', csharp: 'C#', cs: 'C#', go: 'Go', rust: 'Rust', rs: 'Rust', java: 'Java', kotlin: 'Kotlin', swift: 'Swift', php: 'PHP', ruby: 'Ruby', rb: 'Ruby', lua: 'Lua',
    dockerfile: 'Dockerfile', docker: 'Dockerfile', ini: 'INI', toml: 'TOML', nginx: 'nginx', diff: 'Diff', plaintext: '', text: '', txt: '' };
  const langLabel = l => (l ? (Object.hasOwn(LANGS, l.toLowerCase()) ? LANGS[l.toLowerCase()] : l) : '');

  // ---------- HTML (rendered markdown) -> blocks ----------
  const SKIP = 'button, input:not([type=checkbox]), select, textarea, svg, script, style, .codetools, .codecopy, .codelang, [hidden], [aria-hidden=true]';
  function inlineOf(node, st = {}, out = []) {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { const t = c.data.replace(/\s+/g, ' '); if (t) out.push({ ...st, t }); continue; }
      if (c.nodeType !== 1 || c.matches(SKIP)) continue;
      const tag = c.tagName.toLowerCase();
      if (tag === 'br') { out.push({ ...st, t: '\n' }); continue; }
      if (tag === 'img') { const src = c.getAttribute('src'); if (src) out.push({ imgSrc: c.src || src, alt: c.alt || '', want: +c.getAttribute('width') || parseInt(c.style.width) || 0 }); continue; }
      if (tag === 'input') { out.push({ ...st, t: c.checked ? '☑ ' : '☐ ', sym: 1 }); continue; }
      if (tag === 'ul' || tag === 'ol') continue; // nested lists are blocks of their own
      const s = { ...st };
      if (tag === 'strong' || tag === 'b') s.b = 1;
      if (tag === 'em' || tag === 'i') s.i = 1;
      if (tag === 'del' || tag === 's' || tag === 'strike') s.s = 1;
      if (tag === 'mark') s.mark = 1;
      if (tag === 'code') { out.push({ ...s, code: 1, t: c.textContent }); continue; }
      if (tag === 'a') {
        if (c.classList.contains('wl')) s.wiki = c.dataset.t || c.textContent;
        else if (c.classList.contains('tag')) s.tag = 1;
        else { const h = c.getAttribute('href') || ''; if (/^(https?:|mailto:|tel:)/i.test(h)) s.href = h; else if (h && h !== '#') s.href = c.href; }
      }
      inlineOf(c, s, out);
    }
    return out;
  }
  const trimRuns = rs => {
    while (rs.length && rs[0].t != null && !rs[0].t.trim()) rs.shift();
    while (rs.length && rs[rs.length - 1].t != null && !rs[rs.length - 1].t.trim()) rs.pop();
    if (rs[0]?.t != null && !rs[0].code) rs[0] = { ...rs[0], t: rs[0].t.replace(/^\s+/, '') };
    const l = rs.length - 1; if (rs[l]?.t != null && !rs[l].code) rs[l] = { ...rs[l], t: rs[l].t.replace(/\s+$/, '') };
    return rs;
  };
  function listOf(el, lvl, items) {
    for (const li of el.children) {
      if (li.tagName !== 'LI') continue;
      const box = li.querySelector(':scope > input[type=checkbox], :scope > p > input[type=checkbox]');
      const st = li.dataset.status || (box ? (box.checked ? 'done' : 'todo') : null);
      const runs = [];
      for (const c of li.childNodes) {
        if (c.nodeType === 1 && /^(UL|OL)$/.test(c.tagName)) continue;
        if (c.nodeType === 1 && c.matches('input[type=checkbox]')) continue;
        if (c.nodeType === 1 && c.tagName === 'P') { if (runs.length) runs.push({ t: '\n' }); inlineOf(c, {}, runs); continue; }
        if (c.nodeType === 3) { const t = c.data.replace(/\s+/g, ' '); if (t) runs.push({ t }); } else if (c.nodeType === 1 && !c.matches(SKIP)) inlineOf({ childNodes: [c] }, {}, runs);
      }
      // A <p> inside the item holds the checkbox too: drop it from the text.
      const clean = trimRuns(runs.filter(r => !r.sym));
      items.push({ runs: clean, lvl: Math.min(lvl, 2), check: st });
      for (const c of li.children) if (/^(UL|OL)$/.test(c.tagName)) items.push({ sub: c, lvl: lvl + 1 });
    }
    return items;
  }
  function fromHtml(el, out = []) {
    for (const c of el.childNodes) {
      if (c.nodeType === 3) { if (c.data.trim()) out.push({ p: trimRuns([{ t: c.data.replace(/\s+/g, ' ') }]) }); continue; }
      if (c.nodeType !== 1 || c.matches(SKIP)) continue;
      const tag = c.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) out.push({ h: Math.min(3, +tag[1]), runs: trimRuns(inlineOf(c)) });
      else if (tag === 'p') { const r = trimRuns(inlineOf(c)); if (r.length) out.push({ p: r }); }
      else if (tag === 'ul' || tag === 'ol') {
        const flat = [], walk = (l, lvl, ordered) => { for (const it of listOf(l, lvl, [])) { if (it.sub) walk(it.sub, it.lvl, it.sub.tagName === 'OL'); else flat.push({ ...it, ordered }); } };
        walk(c, 0, tag === 'ol');
        out.push({ list: flat, ordered: tag === 'ol' });
      } else if (tag === 'pre' || c.classList.contains('codewrap')) {
        const pre = tag === 'pre' ? c : c.querySelector('pre'); if (!pre) continue;
        const code = pre.querySelector('code') || pre, lang = (code.className.match(/language-(\S+)/) || [])[1] || '';
        out.push({ code: code.textContent.replace(/\n$/, ''), lang: langLabel(lang), html: code.classList.contains('hljs') ? code.innerHTML : '' });
      } else if (tag === 'table' || c.classList.contains('tablewrap')) {
        const t = tag === 'table' ? c : c.querySelector('table'); if (!t) continue;
        const head = [...t.querySelectorAll('thead th')], rows = [...t.querySelectorAll('tbody tr')];
        const cols = head.length ? head.map(th => th.textContent.trim()) : null, align = (head.length ? head : [...(rows[0]?.children || [])]).map(x => ({ center: 'center', right: 'right' })[(x.getAttribute('align') || x.style.textAlign || '').toLowerCase()] || null);
        out.push({ table: { cols, rows: rows.map(tr => [...tr.children].filter(td => !td.matches(SKIP)).map(td => trimRuns(inlineOf(td)))) }, align });
      } else if (tag === 'blockquote') {
        const inner = fromHtml(c, []); const paras = inner.flatMap(b => (b.p ? [b.p] : b.list ? b.list.map(x => x.runs) : b.h ? [b.runs] : []));
        out.push({ quote: paras });
      } else if (tag === 'hr') out.push({ divider: 1 });
      else if (tag === 'img') out.push({ p: inlineOf({ childNodes: [c] }) });
      else if (c.classList.contains('gfile-wrap') || c.classList.contains('gfile')) { const a = c.querySelector('a[href]'); const name = c.querySelector('.gname, b, strong')?.textContent || a?.textContent || 'File'; out.push({ p: a ? [{ t: '📎 ' + name.trim(), href: a.href }] : plain(name) }); }
      else fromHtml(c, out); // div, section, span wrappers
    }
    return out;
  }

  // ---------- pictures ----------
  // Fetch each picture the blocks name; anything Word cannot show (webp, svg, avif…) is redrawn as PNG.
  async function picture(src) {
    const r = await fetch(src, { credentials: 'same-origin' }); if (!r.ok) throw new Error('picture');
    const blob = await r.blob(), type = blob.type || '';
    const bmp = await createImageBitmap(blob);
    const w = bmp.width, h = bmp.height;
    if (/^image\/(png|jpeg|gif)$/.test(type)) { bmp.close?.(); return { data: new Uint8Array(await blob.arrayBuffer()), ext: type === 'image/jpeg' ? 'jpeg' : type.slice(6), w, h }; }
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bmp, 0, 0); bmp.close?.();
    const png = await new Promise(res => cv.toBlob(res, 'image/png'));
    return { data: new Uint8Array(await png.arrayBuffer()), ext: 'png', w, h };
  }
  async function loadImages(model) {
    const want = [], seen = new Map();
    const scan = rs => { for (const r of rs || []) if (r.imgSrc) want.push(r); };
    const walkB = bs => { for (const b of bs || []) { scan(b.p); scan(b.runs); b.list?.forEach(x => scan(x.runs)); b.quote?.forEach(scan); b.paras?.forEach(scan); b.table?.rows.forEach(r => r.forEach(scan)); } };
    walkB(model.blocks); model.props?.forEach(p => scan(p.runs)); scan(model.photo ? [model.photo] : []);
    for (const r of want) {
      if (!seen.has(r.imgSrc)) seen.set(r.imgSrc, picture(r.imgSrc).catch(() => null));
      r.img = await seen.get(r.imgSrc);
      if (!r.img) { r.t = r.alt ? `[picture: ${r.alt}]` : '[picture]'; r.i = 1; }
    }
  }

  // ---------- the document ----------
  function build(doc) {
    const A = okHex(doc.accent) ? doc.accent : '#6EAAFF';
    const ink = mix(A, '#0B1A33', 0.55);          // the theme colour, deep enough to read on white paper
    const tint = mix(A, '#FFFFFF', 0.86), tint2 = mix(A, '#FFFFFF', 0.93);
    const FONT = 'Calibri', MONO = 'Consolas', SYM = 'Segoe UI Symbol', W = 9360; // text width in twips: Letter, 1" margins
    const rels = [], media = [], nums = []; let relN = 10, picN = 1;
    const link = url => { const id = 'rId' + relN++; rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(url)}" TargetMode="External"/>`); return id; };
    const t = s => `<w:t xml:space="preserve">${esc(s)}</w:t>`;
    const rpr = o => {
      let p = '';
      if (o.style) p += `<w:rStyle w:val="${o.style}"/>`;
      if (o.font) p += `<w:rFonts w:ascii="${o.font}" w:hAnsi="${o.font}" w:cs="${o.font}"/>`;
      if (o.b) p += '<w:b/>'; if (o.i) p += '<w:i/>'; if (o.caps) p += '<w:caps/>'; if (o.s) p += '<w:strike/>';
      if (o.c) p += `<w:color w:val="${hex(o.c)}"/>`; if (o.sp) p += `<w:spacing w:val="${o.sp}"/>`;
      if (o.sz) p += `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>`;
      if (o.shd) p += `<w:shd w:val="clear" w:color="auto" w:fill="${hex(o.shd)}"/>`;
      return p ? `<w:rPr>${p}</w:rPr>` : '';
    };
    // Tabs stay tabs and line breaks stay breaks, so copied text comes out as it went in.
    const run = (text, o = {}) => `<w:r>${rpr(o)}${String(text).split('\n').map(l => l.split('\t').map(t).join('<w:tab/>')).join('<w:br/>')}</w:r>`;
    const pic = (im, maxW = W) => {
      const id = 'rId' + relN++, n = picN++, name = `image${n}.${im.ext}`;
      media.push([name, im.data]); rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`);
      const maxPx = maxW / 15, w = Math.min(im.want || im.w, maxPx, im.w), h = Math.round(im.h * (w / im.w)), cx = Math.round(w * 9525), cy = Math.round(h * 9525);
      return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    };
    const runs = (rs, base = {}, maxW) => (rs || []).map(r => {
      if (r.img) return pic({ ...r.img, want: r.want }, maxW);
      if (r.t == null || r.t === '') return '';
      const o = { ...base, b: base.b || r.b, i: base.i || r.i, s: base.s || r.s, c: base.c };
      if (r.code) return run(r.t, { ...o, font: MONO, sz: 19, c: '#9A2958', shd: '#EFF1F4' });
      if (r.mark) o.shd = '#FFF1A8';
      if (r.tag) o.c = ink;
      if (r.sym) o.font = SYM;
      const href = r.wiki ? (doc.linkFor ? doc.linkFor(r.wiki) : '') : r.href;
      if (href) return `<w:hyperlink r:id="${link(href)}">${run(r.t, r.wiki ? { ...o, c: o.c || ink } : { ...o, style: 'Hyperlink' })}</w:hyperlink>`;
      return run(r.t, o);
    }).join('');
    const para = (inner, ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${inner}</w:p>`;
    const bdr = (sides, c, sz = 4, space = 4) => `<w:pBdr>${sides.map(s => `<w:${s} w:val="single" w:sz="${sz}" w:space="${space}" w:color="${hex(c)}"/>`).join('')}</w:pBdr>`;
    const cell = (inner, w, fill, extra = '') => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(fill)}"/>` : ''}${extra}</w:tcPr>${inner || '<w:p/>'}</w:tc>`;
    const numList = ordered => { nums.push(ordered ? 2 : 1); return nums.length; };
    const sp = (after, before = 0) => `<w:spacing w:before="${before}" w:after="${after}"/>`;

    const body = [];
    // Header: what kind of entry, its title, a line about it, and a rule in the theme colour.
    if (doc.kind) body.push(para(run(`${doc.icon ? doc.icon + '  ' : ''}${doc.kind}`, { b: 1, caps: 1, sp: 30, sz: 18, c: ink }), sp(40)));
    body.push(para(run(doc.title || 'Untitled'), '<w:pStyle w:val="Title"/>'));
    body.push(para(doc.meta ? run(doc.meta, { sz: 18, c: '#6B7280' }) : '', `${bdr(['bottom'], A, 12, 8)}${sp(240)}`));
    if (doc.photo?.img) body.push(para(pic({ ...doc.photo.img, want: doc.photo.want || 220 }), sp(160)));

    // Properties: a two-column card.
    const props = (doc.props || []).filter(p => p && (p.runs?.length || p.chips?.length || p.rating != null || p.check != null));
    if (props.length) {
      const L = 2600, R = W - L, csp = sp(60, 60);
      const rows = props.map(p => {
        let v;
        if (p.chips) v = p.chips.map(c => run(` ${c} `, { shd: tint, c: ink, b: 1, sz: 19 })).join(run('  '));
        else if (p.rating != null) { const full = Math.floor(p.rating), half = p.rating - full >= 0.5; v = run('★'.repeat(full), { c: '#D99A00' }) + (half ? run('½', { c: '#D99A00' }) : '') + run('★'.repeat(Math.max(0, (p.max || 5) - full - (half ? 1 : 0))), { c: '#D1D5DB' }); }
        else if (p.check != null) v = run(p.check ? '☑' : '☐', { font: SYM, c: p.check ? ink : '#6B7280' }) + run(p.check ? ' Yes' : ' No');
        else v = runs(p.runs, {}, R - 280);
        return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell(para(run(p.label, { sz: 18, c: '#6B7280' }), csp), L, '#F6F8FB')}${cell(para(v, csp), R)}</w:tr>`;
      }).join('');
      body.push(`<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="E5E7EB"/><w:left w:val="nil"/><w:bottom w:val="single" w:sz="4" w:color="E5E7EB"/><w:right w:val="nil"/><w:insideH w:val="single" w:sz="4" w:color="E5E7EB"/><w:insideV w:val="nil"/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="140" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${L}"/><w:gridCol w:w="${R}"/></w:tblGrid>${rows}</w:tbl>`);
      body.push(para('', sp(120)));
    }

    const CALL = { info: ['ⓘ', 'Info', A], tip: ['★', 'Tip', '#8B5CF6'], warning: ['⚠', 'Warning', '#D97706'], danger: ['⛔', 'Danger', '#DC2626'] };
    const STAT = { done: ['☑', ink], todo: ['☐', '#6B7280'], doing: ['◐', ink], cancelled: ['☒', '#9CA3AF'] };
    const tableXml = (cols, rows, align, widths) => {
      const n = Math.max(cols?.length || 0, ...rows.map(r => r.length), 1), w = widths || Array.from({ length: n }, () => Math.floor(W / n));
      const csp = sp(50, 50), jc = i => (align?.[i] ? `<w:jc w:val="${align[i]}"/>` : '');
      const hdr = cols ? `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${Array.from({ length: n }, (_, i) => cell(para(run(cols[i] || '', { b: 1, c: ink, sz: 19 }), csp + jc(i)), w[i], tint)).join('')}</w:tr>` : '';
      const body2 = rows.map((r, ri) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${Array.from({ length: n }, (_, i) => cell(para(runs(r[i] || [], {}, w[i] - 240), csp + jc(i)), w[i], ri % 2 ? '#FAFBFC' : null)).join('')}</w:tr>`).join('');
      return `<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="D1D5DB"/><w:left w:val="single" w:sz="4" w:color="D1D5DB"/><w:bottom w:val="single" w:sz="4" w:color="D1D5DB"/><w:right w:val="single" w:sz="4" w:color="D1D5DB"/><w:insideH w:val="single" w:sz="4" w:color="E5E7EB"/><w:insideV w:val="single" w:sz="4" w:color="E5E7EB"/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map(x => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>${hdr}${body2}</w:tbl>`;
    };
    for (const b of doc.blocks || []) {
      if (b.h) body.push(para(runs(b.runs), `<w:pStyle w:val="Heading${b.h}"/>`));
      else if (b.p) body.push(para(runs(b.p)));
      else if (b.list) {
        let id = 0, ordId = 0;
        for (const it of b.list) {
          const lvl = it.lvl || 0, ind = 680 + lvl * 400;
          if (it.check) {
            const [g, c] = STAT[it.check] || STAT.todo, off = it.check === 'done' || it.check === 'cancelled';
            body.push(para(run(g, { font: SYM, c }) + run('\t') + runs(it.runs, off ? { c: '#6B7280', s: it.check === 'cancelled' } : {}), `<w:tabs><w:tab w:val="left" w:pos="${ind}"/></w:tabs>${sp(60)}<w:ind w:left="${ind}" w:hanging="360"/>`));
          } else {
            const ord = it.ordered ?? b.ordered;
            if (ord && !ordId) ordId = numList(true); if (!ord && !id) id = numList(false);
            body.push(para(runs(it.runs), `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${ord ? ordId : id}"/></w:numPr>`));
          }
        }
      } else if (b.code != null) {
        // One paragraph per code block, lines joined by breaks: real text you can select, coloured like the app.
        const hl = b.html ? hlRuns(b.html) : [{ t: b.code, cls: '' }];
        const r = hl.map(x => { const s = hlStyle(x.cls); return run(x.t, { font: MONO, sz: 19, c: s.c, i: s.i }); }).join('') || run(' ', { font: MONO });
        if (b.lang) body.push(para(run(b.lang, { sz: 16, c: '#6B7280', b: 1, caps: 1, sp: 20 }), `<w:keepNext/>${sp(40, 120)}<w:ind w:left="120"/>`));
        body.push(para(r, `<w:pStyle w:val="CodeBlock"/>${bdr(['top', 'left', 'bottom', 'right'], HL.border, 4, 8)}<w:shd w:val="clear" w:color="auto" w:fill="${hex(HL.bg)}"/>`));
      } else if (b.callout) {
        const [g, label, c] = CALL[b.callout] || CALL.info, dk = mix(c, '#000000', 0.25);
        const ppr = `${bdr(['left'], c, 24, 10)}<w:shd w:val="clear" w:color="auto" w:fill="${hex(mix(c, '#FFFFFF', 0.9))}"/>${sp(0)}<w:ind w:left="240" w:right="120"/>`;
        const pad = para(run(' ', { sz: 8 }), ppr.replace('<w:spacing w:before="0" w:after="0"/>', '<w:spacing w:before="0" w:after="0" w:line="200" w:lineRule="exact"/>'));
        body.push(para('', '<w:spacing w:after="0" w:line="120" w:lineRule="exact"/>'), pad);
        body.push(para(run(g, { font: SYM, c: dk, sz: 20 }) + run('  ' + (b.title || label), { b: 1, c: dk, sz: 20 }), '<w:keepNext/>' + ppr));
        for (const l of b.paras?.length ? b.paras : [[]]) body.push(para(runs(l), ppr));
        body.push(pad, para('', sp(80)));
      } else if (b.table) { body.push(tableXml(b.table.cols, b.table.rows, b.align, b.widths)); body.push(para('', sp(120))); }
      else if (b.quote) for (const q of b.quote) body.push(para(runs(q, { i: 1, c: '#4B5563' }), `${bdr(['left'], '#D1D5DB', 18, 10)}<w:ind w:left="240"/>`));
      else if (b.divider) body.push(para('', `${bdr(['bottom'], '#D1D5DB', 6, 1)}${sp(240, 120)}`));
      else if (b.section) body.push(para(run(b.section, { b: 1, caps: 1, sp: 30, sz: 17, c: '#6B7280' }), `<w:keepNext/>${bdr(['bottom'], '#E5E7EB', 4, 4)}${sp(80, 320)}`));
      else if (b.stats?.length) {
        const n = b.stats.length, w = Math.floor(W / n);
        const cells = b.stats.map(([k, v]) => cell(para(run(v, { b: 1, sz: 30, c: ink }), `${sp(0, 80)}<w:jc w:val="center"/>`) + para(run(k, { sz: 16, c: '#6B7280', caps: 1 }), `${sp(80)}<w:jc w:val="center"/>`), w, tint2)).join('');
        body.push(`<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/><w:tblBorders><w:insideV w:val="single" w:sz="18" w:color="FFFFFF"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${b.stats.map(() => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr>${cells}</w:tr></w:tbl>`);
        body.push(para('', sp(120)));
      }
    }

    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    const sect = '<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1296" w:left="1440" w:header="720" w:footer="576" w:gutter="0"/></w:sectPr>';
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body.join('')}${sect}</w:body></w:document>`;
    const fr = '<w:rPr><w:sz w:val="16"/><w:color w:val="9CA3AF"/></w:rPr>';
    const fld = code => `<w:r>${fr}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${fr}<w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r>${fr}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${fr}<w:t>1</w:t></w:r><w:r>${fr}<w:fldChar w:fldCharType="end"/></w:r>`;
    const fs = { sz: 16, c: '#9CA3AF' };
    const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:p><w:pPr>${bdr(['top'], '#E5E7EB', 4, 6)}<w:tabs><w:tab w:val="right" w:pos="${W}"/></w:tabs></w:pPr>${run(doc.footer || '', fs)}${run('\tPage ', fs)}${fld('PAGE')}${run(' of ', fs)}${fld('NUMPAGES')}</w:p></w:ftr>`;
    const hd = (lvl, sz, c, before, after) => `<w:style w:type="paragraph" w:styleId="Heading${lvl}"><w:name w:val="heading ${lvl}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="${after}"/><w:outlineLvl w:val="${lvl - 1}"/></w:pPr><w:rPr><w:b/><w:color w:val="${hex(c)}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}" w:cs="${FONT}"/><w:color w:val="1F2937"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
      + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
      + '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:b/><w:color w:val="111827"/><w:sz w:val="52"/><w:szCs w:val="52"/></w:rPr></w:style>'
      + hd(1, 32, ink, 360, 120) + hd(2, 27, ink, 300, 100) + hd(3, 23, '#374151', 240, 80)
      + '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:contextualSpacing/></w:pPr></w:style>'
      + `<w:style w:type="paragraph" w:customStyle="1" w:styleId="CodeBlock"><w:name w:val="Code Block"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="200" w:line="252" w:lineRule="auto"/><w:ind w:left="160" w:right="160"/></w:pPr><w:rPr><w:rFonts w:ascii="${MONO}" w:hAnsi="${MONO}" w:cs="${MONO}"/><w:noProof/><w:sz w:val="19"/></w:rPr></w:style>`
      + `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="${hex(ink)}"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;
    const lvls = ordered => [0, 1, 2].map(l => `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${ordered ? ['decimal', 'lowerLetter', 'lowerRoman'][l] : 'bullet'}"/><w:lvlText w:val="${ordered ? `%${l + 1}.` : ['•', '◦', '▪'][l]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${680 + l * 400}" w:hanging="360"/></w:pPr><w:rPr><w:color w:val="${hex(ink)}"/>${ordered ? '<w:b/>' : ''}</w:rPr></w:lvl>`).join('');
    const numbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${lvls(false)}</w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>${lvls(true)}</w:abstractNum>${nums.map((a, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${a}"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`;
    const settings = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>';
    const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${rels.join('')}</Relationships>`;
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(doc.title || '')}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
    const types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
    const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>';
    return zip([['[Content_Types].xml', types], ['_rels/.rels', rootRels], ['docProps/core.xml', core], ['word/document.xml', document], ['word/styles.xml', styles], ['word/numbering.xml', numbering], ['word/settings.xml', settings], ['word/footer1.xml', footer], ['word/_rels/document.xml.rels', docRels], ...media.map(([n, d]) => ['word/media/' + n, d])]);
  }

  root.CortexDocx = { build, fromHtml, loadImages, plain, langLabel };
})(typeof window !== 'undefined' ? window : globalThis);
