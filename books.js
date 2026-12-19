'use strict';
// Books: look a book up by its title, author or ISBN, or read it from a web address, and bring in its details and cover.
//
// Where the details come from:
// - Open Library (openlibrary.org), which needs no account: the work (title, authors, summary, subjects), one of its
//   editions (publisher, pages, ISBN, cover) and its readers' rating.
// - Google Books fills in what Open Library leaves out (a summary, pages, a cover), found by ISBN, and answers the
//   search when Open Library cannot be reached. It works without a key; a free key (CORTEXUI_GOOGLE_BOOKS_API_KEY)
//   only raises how many lookups a day it allows.
// A pasted address works too: Open Library and Google Books addresses are looked up by their id, an address with an
// ISBN in it by that ISBN, and any other page (Goodreads, say) is read for its schema.org Book data.

module.exports = function books(S) {
  const { fetchPublic, keepImage, readMeta, plain, typesOf, firstText, env, version, linkUrl } = S;
  const UA = `CortexUI/${version} (self-hosted notes app; https://github.com/jlindfors/cortexui)`;
  const fail = (msg, code = 502) => Object.assign(new Error(msg), { code });
  const gbKey = () => String(env('GOOGLE_BOOKS_API_KEY') || '').trim();
  const status = () => ({ source: 'openlibrary', google: { key: !!gbKey() } });

  // ---------- fetching ----------
  async function json(href) {
    let r;
    try { r = await fetchPublic(href, { max: 4 * 1024 * 1024, accept: 'application/json', headers: { 'user-agent': UA } }); }
    catch (e) { throw fail(e.message); }
    try { return JSON.parse(r.data.toString('utf8')); } catch { throw fail('The answer was not readable'); }
  }
  const ol = (path, q = {}) => { const u = new URL('https://openlibrary.org' + path); for (const [k, v] of Object.entries(q)) if (v != null && v !== '') u.searchParams.set(k, v); return json(u.href); };
  const gb = (path, q = {}) => {
    const u = new URL('https://www.googleapis.com/books/v1' + path);
    for (const [k, v] of Object.entries(q)) if (v != null && v !== '') u.searchParams.set(k, v);
    if (gbKey()) u.searchParams.set('key', gbKey());
    return json(u.href);
  };

  // ---------- ISBNs ----------
  const digits = s => String(s || '').toUpperCase().replace(/[\s-]/g, '');
  function isIsbn(s) {
    const d = digits(s);
    if (/^\d{13}$/.test(d)) { let t = 0; for (let i = 0; i < 13; i++) t += +d[i] * (i % 2 ? 3 : 1); return t % 10 === 0; }
    if (/^\d{9}[\dX]$/.test(d)) { let t = 0; for (let i = 0; i < 10; i++) t += (d[i] === 'X' ? 10 : +d[i]) * (10 - i); return t % 11 === 0; }
    return false;
  }
  // ISBN-10 -> ISBN-13 (978 prefix).
  function to13(s) {
    const d = digits(s); if (d.length === 13) return d;
    const b = '978' + d.slice(0, 9); let t = 0; for (let i = 0; i < 12; i++) t += +b[i] * (i % 2 ? 3 : 1);
    return b + ((10 - (t % 10)) % 10);
  }
  const yearOf = s => { const m = String(s || '').match(/\b(1[0-9]\d\d|20\d\d)\b/); return m ? +m[1] : null; };
  const isoDay = s => { const t = String(s || '').trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t; const d = new Date(t + (/^\d{4}$/.test(t) ? '' : ' 12:00')); return /\d{4}/.test(t) && /[a-z]/i.test(t) && !isNaN(d) ? d.toISOString().slice(0, 10) : ''; };
  const textOf = v => (typeof v === 'string' ? v : v?.value || '');
  // Open Library summaries often end with source notes and Markdown links: keep the prose.
  const cleanDesc = s => String(s || '').replace(/\r/g, '').split(/\n-{3,}\s*\n|\n\s*\*{0,2}(?:Contains|Source|See also)\b/)[0]
    .replace(/\[([^\]]+)\]\[\d+\]/g, '$1').replace(/\[([^\]]+)\]\((?:https?:)?[^)]*\)/g, '$1').replace(/^\s*\[\d+\]:.*$/gm, '').replace(/\(\[source\]\)/gi, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 5000);
  const LANGS = { eng: 'English', fre: 'French', fra: 'French', ger: 'German', deu: 'German', spa: 'Spanish', ita: 'Italian', por: 'Portuguese', dut: 'Dutch', nld: 'Dutch', swe: 'Swedish', fin: 'Finnish', nor: 'Norwegian', dan: 'Danish', rus: 'Russian', jpn: 'Japanese', chi: 'Chinese', zho: 'Chinese', kor: 'Korean', pol: 'Polish', ara: 'Arabic', heb: 'Hebrew', tur: 'Turkish', gre: 'Greek', ell: 'Greek', lat: 'Latin', cze: 'Czech', ces: 'Czech', hun: 'Hungarian', hin: 'Hindi', en: 'English', fr: 'French', de: 'German', es: 'Spanish', it: 'Italian', pt: 'Portuguese', nl: 'Dutch', sv: 'Swedish', fi: 'Finnish', no: 'Norwegian', nb: 'Norwegian', da: 'Danish', ru: 'Russian', ja: 'Japanese', zh: 'Chinese', ko: 'Korean', pl: 'Polish' };
  // Subjects make the genres: Open Library's are many and messy ("Fiction, science fiction, general", "nyt:…").
  const JUNK = /^(accessible book|protected daisy|in library|lending library|internet archive|large type|open library|staff picks|overdrive|long now|reading level|nyt:|award:|series:|place:|person:|time:|textbooks?|english language|american literature|english literature|literature|fiction|novel|novels|general|translations? into|juvenile works|ebooks?|book club)/i;
  function genres(list) {
    const out = [];
    for (let s of list || []) {
      s = String(s || '').replace(/\s+/g, ' ').trim();
      if (!s || s.length > 40 || JUNK.test(s) || /\d{3}|\(|=|_/.test(s)) continue;
      // "Fiction, science fiction, general" -> "Science fiction"; "Science Fiction" -> "Science fiction"
      const parts = s.split(/\s*[,/]\s*|\s+--\s+/).map(x => x.trim()).filter(x => x && !/^(fiction|general|juvenile fiction|juvenile literature)$/i.test(x));
      for (let p of parts.length ? [parts[0]] : []) {
        p = p.replace(/^fiction\s+/i, '').replace(/\s+fiction$/i, m => (/^(science|historical|literary|crime|speculative|detective|romantic|young adult|fantasy) fiction$/i.test(p) ? m : ''));
        if (!p || JUNK.test(p)) continue;
        p = p[0].toUpperCase() + p.slice(1).toLowerCase();
        if (!out.some(x => x.toLowerCase() === p.toLowerCase())) out.push(p);
      }
      if (out.length >= 6) break;
    }
    return out;
  }

  // "Dune by Frank Herbert", "Dune - Herbert" -> { title, author }.
  function splitQuery(raw) {
    const s = String(raw || '').replace(/\s+/g, ' ').trim();
    const m = s.match(/^(.+?)\s+(?:by|-|–|—)\s+(.+)$/i);
    return m && m[1].length > 1 && m[2].length > 1 ? { q: s, title: m[1].trim(), author: m[2].trim() } : { q: s, title: '', author: '' };
  }

  // ---------- search ----------
  async function search(raw) {
    const s = String(raw || '').trim();
    if (!s) throw fail('Type a book title, an author or an ISBN', 400);
    if (isIsbn(s)) {
      const isbn = to13(s);
      try { const r = await olIsbnResult(isbn); if (r) return { source: 'openlibrary', results: [r] }; } catch {}
      try { const j = await gb('/volumes', { q: 'isbn:' + isbn, maxResults: 5 }); return { source: 'google', results: (j.items || []).map(gbResult) }; }
      catch (e) { throw fail('Could not look that ISBN up: ' + e.message); }
    }
    const { title, author } = splitQuery(s);
    let olErr = null;
    try {
      const fields = 'key,title,subtitle,author_name,first_publish_year,cover_i,edition_count,ratings_average';
      let j = await ol('/search.json', title ? { title, author, fields, limit: 10 } : { q: s, fields, limit: 10 });
      if (title && !(j.docs || []).length) j = await ol('/search.json', { q: s, fields, limit: 10 });
      const results = (j.docs || []).filter(d => /^\/works\/OL\d+W$/.test(d.key || '')).map(d => ({
        ref: 'ol:' + d.key.slice(7), title: d.title || '', year: d.first_publish_year || null,
        cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '',
        note: [(d.author_name || []).slice(0, 3).join(', '), d.subtitle].filter(Boolean).join(' · '), overview: d.edition_count > 1 ? `${d.edition_count} editions` : ''
      }));
      if (results.length) return { source: 'openlibrary', results };
    } catch (e) { olErr = e; }
    try {
      const q = title ? `intitle:${title} inauthor:${author}` : s;
      const j = await gb('/volumes', { q, maxResults: 10, printType: 'books', orderBy: 'relevance' });
      return { source: 'google', results: (j.items || []).map(gbResult) };
    } catch (e) {
      if (olErr) throw fail('Could not reach Open Library or Google Books: ' + olErr.message);
      return { source: 'openlibrary', results: [] };
    }
  }
  async function olIsbnResult(isbn) {
    const ed = await ol(`/isbn/${isbn}.json`);
    const w = ed.works?.[0]?.key; if (!/^\/works\/OL\d+W$/.test(w || '')) return null;
    return { ref: 'isbn:' + isbn, title: ed.title || '', year: yearOf(ed.publish_date), cover: ed.covers?.[0] > 0 ? `https://covers.openlibrary.org/b/id/${ed.covers[0]}-M.jpg` : '', note: (ed.publishers || [])[0] || '', overview: 'ISBN ' + isbn };
  }
  const gbCover = (im, big) => { const u = big ? im?.extraLarge || im?.large || im?.medium || im?.small || im?.thumbnail : im?.thumbnail || im?.smallThumbnail; return u ? u.replace(/^http:/, 'https:').replace(/&edge=curl/, '') : ''; };
  const gbResult = x => { const v = x.volumeInfo || {}; return { ref: 'gb:' + x.id, title: [v.title, v.subtitle].filter(Boolean).join(': '), year: yearOf(v.publishedDate), cover: gbCover(v.imageLinks), note: (v.authors || []).slice(0, 3).join(', '), overview: plain(v.description || '').slice(0, 240) }; };

  const blank = () => ({ found: true, source: '', name: '', subtitle: '', authors: [], year: null, published: '', pages: null, publisher: '', isbn: '', isbn10: '', genres: [], language: '', series: '', description: '', score: null, scoreOf: '', olid: '', gbid: '', url: '', site: '', cover: '' });
  const slug = s => String(s || 'book').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 60) || 'book';
  const fill = (out, more) => { for (const [k, v] of Object.entries(more || {})) if (v != null && v !== '' && !(Array.isArray(v) && !v.length) && (out[k] == null || out[k] === '' || (Array.isArray(out[k]) && !out[k].length))) out[k] = v; return out; };

  // ---------- details from Open Library ----------
  // One work, with the edition to describe: the one an ISBN named, else the best English one with an ISBN and pages.
  async function fromOl(W, workId, edition = null) {
    const [work, eds, rating] = await Promise.all([
      ol(`/works/${workId}.json`),
      edition ? Promise.resolve(null) : ol(`/works/${workId}/editions.json`, { limit: 60 }).catch(() => null),
      ol(`/works/${workId}/ratings.json`).catch(() => null)
    ]);
    const authorKeys = [...new Set((work.authors || []).map(a => a.author?.key || a.key).filter(k => /^\/authors\/OL\d+A$/.test(k || '')))].slice(0, 6);
    const authors = (await Promise.all(authorKeys.map(k => ol(k + '.json').then(a => a.personal_name && a.name && a.name.length < a.personal_name.length ? a.name : a.name || a.personal_name || '').catch(() => '')))).filter(Boolean);
    let ed = edition;
    if (!ed) {
      const list = eds?.entries || [];
      const sc = e => ((e.languages || []).some(l => /\/eng$/.test(l.key || '')) ? 8 : (e.languages || []).length ? 0 : 3) + (e.isbn_13?.length || e.isbn_10?.length ? 4 : 0) + (e.number_of_pages ? 3 : 0) + (e.covers?.[0] > 0 ? 3 : 0) + (e.publishers?.length ? 1 : 0) + (e.title === work.title ? 1 : 0);
      ed = list.slice().sort((a, b) => sc(b) - sc(a))[0] || {};
    }
    const years = [yearOf(work.first_publish_date), ...(eds?.entries || []).map(e => yearOf(e.publish_date))].filter(Boolean);
    const i13 = (ed.isbn_13 || []).map(digits).find(isIsbn) || '', i10 = (ed.isbn_10 || []).map(digits).find(isIsbn) || '';
    const lang = (ed.languages || [])[0]?.key?.split('/').pop() || '';
    const avg = rating?.summary?.average, cnt = rating?.summary?.count || 0;
    const out = {
      ...blank(), source: 'openlibrary', name: work.title || ed.title || '', subtitle: work.subtitle || ed.subtitle || '', authors,
      year: years.length ? Math.min(...years) : yearOf(ed.publish_date), published: String(ed.publish_date || '').slice(0, 40), pages: ed.number_of_pages || null,
      publisher: (ed.publishers || [])[0] || '', isbn: i13 || (i10 ? to13(i10) : ''), isbn10: i10, genres: genres(work.subjects), language: LANGS[lang] || '',
      series: String((ed.series || [])[0] || '').replace(/\s*[;,(].*$/, '').slice(0, 200), description: cleanDesc(textOf(work.description) || textOf(ed.description)),
      score: cnt >= 5 && avg ? Math.round(avg * 10) / 10 : null, scoreOf: cnt >= 5 && avg ? 'Open Library' : '', olid: workId,
      url: `https://openlibrary.org/works/${workId}`, site: 'Open Library'
    };
    const coverId = [...(ed.covers || []), ...(work.covers || [])].find(c => c > 0);
    // Google Books fills the gaps, found by the ISBN.
    if (out.isbn && (!out.description || !out.pages || !coverId || !out.genres.length)) {
      try { const j = await gb('/volumes', { q: 'isbn:' + out.isbn, maxResults: 1 }); const v = j.items?.[0]; if (v) { const g = gbFields(v); fill(out, { description: g.description, pages: g.pages, genres: g.genres, publisher: g.publisher, language: g.language, gbid: g.gbid }); if (!coverId) out._gbCover = gbCover(v.volumeInfo?.imageLinks, true); } } catch {}
    }
    const stem = slug(out.name);
    out.cover = coverId ? await keepImage(W, `https://covers.openlibrary.org/b/id/${coverId}-L.jpg?default=false`, stem, 8 * 1024 * 1024, 'books', { 'user-agent': UA }) : '';
    if (!out.cover && out._gbCover) out.cover = await keepImage(W, out._gbCover, stem, 8 * 1024 * 1024, 'books');
    delete out._gbCover;
    return out;
  }
  async function fromOlEdition(W, editionId) {
    const ed = await ol(`/books/${editionId}.json`);
    const w = ed.works?.[0]?.key?.slice(7);
    if (!/^OL\d+W$/.test(w || '')) throw fail('Open Library has no book for that edition', 404);
    return fromOl(W, w, ed);
  }
  async function byIsbn(W, isbn) {
    isbn = to13(isbn);
    try {
      const ed = await ol(`/isbn/${isbn}.json`);
      const w = ed.works?.[0]?.key?.slice(7);
      if (/^OL\d+W$/.test(w || '')) { const r = await fromOl(W, w, ed); if (!r.isbn) r.isbn = isbn; return r; }
    } catch {}
    const j = await gb('/volumes', { q: 'isbn:' + isbn, maxResults: 1 });
    if (!j.items?.[0]) throw fail('No book with ISBN ' + isbn + ' was found', 404);
    return fromGb(W, j.items[0].id, j.items[0]);
  }

  // ---------- details from Google Books ----------
  function gbFields(x) {
    const v = x.volumeInfo || {}, ids = v.industryIdentifiers || [];
    const i13 = ids.find(i => i.type === 'ISBN_13')?.identifier || '', i10 = ids.find(i => i.type === 'ISBN_10')?.identifier || '';
    return {
      name: v.title || '', subtitle: v.subtitle || '', authors: (v.authors || []).slice(0, 10), year: yearOf(v.publishedDate), published: String(v.publishedDate || '').slice(0, 40),
      pages: v.pageCount || v.printedPageCount || null, publisher: v.publisher || '', isbn: isIsbn(i13) ? digits(i13) : isIsbn(i10) ? to13(i10) : '', isbn10: isIsbn(i10) ? digits(i10) : '',
      genres: genres((v.categories || []).flatMap(c => String(c).split(/\s*\/\s*/).filter(x => !/^general$/i.test(x)).slice(-1))), language: LANGS[v.language] || '',
      description: plain(v.description || '').split('\n').join('\n\n').slice(0, 5000), score: v.ratingsCount >= 5 && v.averageRating ? v.averageRating : null, scoreOf: v.ratingsCount >= 5 && v.averageRating ? 'Google Books' : '',
      gbid: x.id || '', url: v.canonicalVolumeLink || v.infoLink || (x.id ? `https://books.google.com/books?id=${x.id}` : ''), site: 'Google Books'
    };
  }
  async function fromGb(W, id, hit = null) {
    let x = hit;
    try { x = await gb(`/volumes/${encodeURIComponent(id)}`); } catch (e) { if (!x) throw e; }
    const out = { ...blank(), ...gbFields(x), source: 'google' };
    out.url = linkUrl(out.url) || `https://books.google.com/books?id=${id}`;
    out.cover = await keepImage(W, gbCover(x.volumeInfo?.imageLinks, true), slug(out.name), 8 * 1024 * 1024, 'books');
    return out;
  }

  // ---------- details from any page (schema.org Book) ----------
  function findBook(x, depth = 0) {
    if (!x || typeof x !== 'object' || depth > 6) return null;
    if (Array.isArray(x)) { for (const y of x) { const r = findBook(y, depth + 1); if (r) return r; } return null; }
    if (typesOf(x).some(t => t === 'Book' || t === 'Audiobook')) return x;
    for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item', 'workExample']) { const r = findBook(x[k], depth + 1); if (r) return r; }
    return null;
  }
  const people = v => [...new Set((Array.isArray(v) ? v : v ? [v] : []).map(x => plain(typeof x === 'string' ? x : x?.name || '')).filter(Boolean))];
  async function fromPage(W, href) {
    let page;
    try { page = await fetchPublic(href, { max: 4 * 1024 * 1024, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', headers: { 'user-agent': UA } }); }
    catch (e) { throw fail(/private/.test(e.message) ? 'That address is on a private network, so CortexUI does not fetch it' : `Could not reach the page (${e.message})`); }
    const cs = page.charset || (page.data.slice(0, 4096).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
    let html; try { html = new TextDecoder(cs.toLowerCase()).decode(page.data); } catch { html = page.data.toString('utf8'); }
    let b = null;
    for (const s of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
      const raw = s[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/^\s*\/\*[\s\S]*?\*\/\s*/, '').replace(/\s*\/\*[\s\S]*?\*\/\s*$/, '');
      let j; try { j = JSON.parse(raw); } catch { try { j = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; } }
      b = findBook(j); if (b) break;
    }
    const meta = readMeta(html, page.url), host = new URL(page.url).hostname.replace(/^www\./, '');
    const url = page.url.length <= 2000 ? page.url : href, site = (meta.site || host).slice(0, 200);
    // A page that names an ISBN is looked up by it, keeping the page as the source.
    const isbn = [b?.isbn, ...[].concat(b?.workExample || []).map(e => e?.isbn), (html.match(/<meta[^>]+(?:property|name)=["']books?:isbn["'][^>]*content=["']([\dXx-]{10,17})/i) || [])[1]].map(digits).find(isIsbn);
    if (isbn) { try { const r = await byIsbn(W, isbn); return { ...r, url, site }; } catch {} }
    const out = { ...blank(), found: !!b, source: 'page', url, site };
    let img = meta.image;
    if (b) {
      const ag = b.aggregateRating, best = +ag?.bestRating || 5, val = +ag?.ratingValue, d = String(b.datePublished || '').slice(0, 40);
      Object.assign(out, {
        name: firstText(b.name), authors: people(b.author).slice(0, 10), year: yearOf(d), published: d, pages: parseInt(b.numberOfPages, 10) || null,
        publisher: people(b.publisher)[0] || '', genres: genres([].concat(b.genre || [])), language: plain(typeof b.inLanguage === 'string' ? b.inLanguage : b.inLanguage?.name || ''),
        description: firstText(b.description), score: val > 0 && best > 0 ? Math.round(val / best * 50) / 10 : null, scoreOf: val > 0 ? site : ''
      });
      out.language = LANGS[out.language.toLowerCase()] || out.language;
      const im = Array.isArray(b.image) ? b.image[0] : b.image; const src = typeof im === 'string' ? im : im?.url || im?.contentUrl || '';
      if (src) img = src;
    }
    if (!out.name) out.name = meta.title || host;
    if (!out.description) out.description = meta.description || '';
    try { img = img ? new URL(img, page.url).href : ''; } catch { img = ''; }
    out.cover = await keepImage(W, img, slug(out.name), 8 * 1024 * 1024, 'books', { 'user-agent': UA });
    return out;
  }

  // ---------- one book, by a search result's ref or by a web address ----------
  async function details(W, { ref, url }) {
    ref = String(ref || '').trim();
    if (/^ol:OL\d+W$/.test(ref)) return fromOl(W, ref.slice(3));
    if (ref.startsWith('isbn:') && isIsbn(ref.slice(5))) return byIsbn(W, ref.slice(5));
    if (/^gb:[\w-]{4,40}$/.test(ref)) return fromGb(W, ref.slice(3));
    if (ref) throw fail('That is not a book this server can look up', 400);
    const href = linkUrl(url);
    if (!href) throw fail('That is not a web link', 400);
    const u = new URL(href), host = u.hostname.replace(/^(www|m)\./, '');
    if (host === 'openlibrary.org') {
      const w = u.pathname.match(/^\/works\/(OL\d+W)/)?.[1], e = u.pathname.match(/^\/books\/(OL\d+M)/)?.[1], i = u.pathname.match(/^\/isbn\/([\dXx-]{10,17})/)?.[1];
      if (w) return fromOl(W, w);
      if (e) return fromOlEdition(W, e);
      if (i && isIsbn(i)) return byIsbn(W, i);
    }
    if (/^books\.google\./.test(host) || (host === 'google.com' && u.pathname.startsWith('/books'))) {
      const id = u.searchParams.get('id') || u.pathname.match(/\/books\/edition\/[^/]*\/([\w-]{6,40})/)?.[1];
      if (id) return fromGb(W, id);
    }
    // An ISBN in the address (Amazon's /dp/0441172717, a bookshop's /9780441172719).
    const inUrl = [u.searchParams.get('isbn'), ...(u.pathname.match(/(?<![\d])(97[89]\d{10}|\d{9}[\dX])(?![\d])/gi) || [])].find(x => x && isIsbn(x));
    if (inUrl) { try { const r = await byIsbn(W, inUrl); return { ...r, url: href, site: host }; } catch {} }
    return fromPage(W, href);
  }

  return { status, search, details, isIsbn, to13 };
};
