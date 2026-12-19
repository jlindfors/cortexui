'use strict';
// Movies: look a film up by its name, or read it from a web address, and bring in its details and poster.
//
// Where the details come from:
// - TMDB (themoviedb.org), when a TMDB API key is set (Settings → Objects → Movies, or CORTEXUI_TMDB_API_KEY).
//   Free for personal use; the richest data (posters, cast, trailer, age rating, score).
// - Otherwise Wikipedia and Wikidata, which need no key at all. Film posters on Wikipedia are non-free pictures,
//   which its API leaves out unless asked for (pilicense=any).
// A pasted address works too: Wikipedia, IMDb and TMDB addresses are looked up by their id; any other page
// (Letterboxd, say) is read for its schema.org Movie data, like recipe pages are.

module.exports = function movies(S) {
  const { fetchPublic, keepImage, readMeta, plain, typesOf, minutes, firstText, getMeta, setMeta, env, version, linkUrl } = S;
  const UA = `CortexUI/${version} (self-hosted notes app; https://github.com/jlindfors/cortexui)`;
  const fail = (msg, code = 502) => Object.assign(new Error(msg), { code });

  // ---------- settings ----------
  // The TMDB key is kept apart from the app settings, which the page reads: it never goes back to a browser.
  const own = () => { try { const v = JSON.parse(getMeta.get('movie-lookup')?.value || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  const tmdbKey = () => String(own().tmdbKey || env('TMDB_API_KEY') || '').trim();
  const status = () => ({ source: tmdbKey() ? 'tmdb' : 'wikipedia', tmdb: { set: !!tmdbKey(), fromEnv: !own().tmdbKey && !!env('TMDB_API_KEY') } });
  async function setKey(key) {
    key = String(key || '').trim();
    if (key && !/^[\w.-]{16,600}$/.test(key)) throw fail('That does not look like a TMDB API key.', 400);
    if (key) {
      try { await tmdb('/configuration', {}, key); }
      catch (e) { throw fail(/401|not accepted/.test(e.message) ? 'TMDB did not accept that key. Copy the API key (or the API read access token) from themoviedb.org → Settings → API.' : 'Could not reach TMDB to check the key: ' + e.message, 400); }
    }
    setMeta.run('movie-lookup', JSON.stringify({ ...own(), tmdbKey: key }));
    return status();
  }

  // ---------- fetching ----------
  async function json(href, headers = {}) {
    let r;
    try { r = await fetchPublic(href, { max: 4 * 1024 * 1024, accept: 'application/json', headers: { 'user-agent': UA, ...headers } }); }
    catch (e) { throw fail(/ 401$/.test(e.message) ? 'The TMDB key was not accepted (401)' : e.message); }
    try { return JSON.parse(r.data.toString('utf8')); } catch { throw fail('The answer was not readable'); }
  }
  function tmdb(path, q = {}, key = tmdbKey()) {
    const u = new URL('https://api.themoviedb.org/3' + path);
    for (const [k, v] of Object.entries(q)) if (v != null && v !== '') u.searchParams.set(k, v);
    // A v4 "API read access token" is a long JWT and goes in a header; a v3 "API key" goes in the address.
    const bearer = /^eyJ/.test(key);
    if (!bearer) u.searchParams.set('api_key', key);
    return json(u.href, bearer ? { authorization: 'Bearer ' + key } : {});
  }
  const wiki = (q, lang = 'en') => { const u = new URL(`https://${lang}.wikipedia.org/w/api.php`); for (const [k, v] of Object.entries({ format: 'json', formatversion: 2, ...q })) u.searchParams.set(k, v); return json(u.href); };
  const wd = q => { const u = new URL('https://www.wikidata.org/w/api.php'); for (const [k, v] of Object.entries({ format: 'json', formatversion: 2, ...q })) u.searchParams.set(k, v); return json(u.href); };

  // "Dune (2021)", "Dune 2021" -> { q: 'Dune', year: 2021 }.
  function splitYear(raw) {
    const s = String(raw || '').replace(/\s+/g, ' ').trim();
    const m = s.match(/^(.+?)[\s,]*\(?((?:18|19|20)\d\d)\)?$/);
    return m && m[1].trim().length > 1 ? { q: m[1].trim(), year: +m[2] } : { q: s, year: null };
  }
  const yearOf = s => { const m = String(s || '').match(/\b(18[89]\d|19\d\d|20\d\d)\b/); return m ? +m[1] : null; };
  // "Dune (2021 film)" -> "Dune"
  const bareTitle = t => String(t || '').replace(/\s*\((?:\d{4} )?(?:[\w -]+ )?film\)$/i, '').trim();

  // ---------- search ----------
  async function search(raw) {
    const { q, year } = splitYear(raw);
    if (!q) throw fail('Type a movie name', 400);
    if (tmdbKey()) {
      const j = await tmdb('/search/movie', { query: q, year: year || '', include_adult: 'false', language: 'en-US' });
      let l = j.results || [];
      if (!l.length && year) l = (await tmdb('/search/movie', { query: q, include_adult: 'false', language: 'en-US' })).results || [];
      return { source: 'tmdb', results: l.slice(0, 10).map(x => ({
        ref: 'tmdb:' + x.id, title: x.title || x.original_title || '', year: yearOf(x.release_date),
        poster: x.poster_path ? 'https://image.tmdb.org/t/p/w154' + x.poster_path : '',
        note: x.original_title && x.original_title !== x.title ? x.original_title : '', overview: String(x.overview || '').slice(0, 240)
      })) };
    }
    const j = await wiki({ action: 'query', generator: 'search', gsrsearch: `${q}${year ? ' ' + year : ''} hastemplate:"Infobox film"`, gsrlimit: 10, gsrnamespace: 0, prop: 'pageimages|description|pageprops', ppprop: 'wikibase_item', piprop: 'thumbnail', pithumbsize: 200, pilicense: 'any' });
    const pages = (j.query?.pages || []).sort((a, b) => (a.index || 0) - (b.index || 0));
    let results = pages.map(p => ({
      ref: 'wiki:' + p.title, title: bareTitle(p.title), year: yearOf(p.title.match(/\((\d{4})/)?.[1]) || yearOf(p.description),
      poster: p.thumbnail?.source || '', note: p.description || '', overview: ''
    }));
    if (year) results = [...results.filter(r => r.year === year), ...results.filter(r => r.year !== year)];
    return { source: 'wikipedia', results };
  }

  // ---------- details from TMDB ----------
  async function fromTmdb(W, id) {
    const m = await tmdb(`/movie/${encodeURIComponent(id)}`, { append_to_response: 'credits,release_dates,videos', language: 'en-US' });
    const crew = m.credits?.crew || [];
    const names = (l, n) => [...new Set(l.map(x => x.name).filter(Boolean))].slice(0, n);
    const us = (m.release_dates?.results || []).find(r => r.iso_3166_1 === 'US');
    const rated = (us?.release_dates || []).map(r => r.certification).find(Boolean) || '';
    const vids = (m.videos?.results || []).filter(v => v.site === 'YouTube' && v.key);
    const tr = vids.find(v => v.type === 'Trailer' && v.official) || vids.find(v => v.type === 'Trailer') || vids.find(v => v.type === 'Teaser');
    const out = {
      found: true, source: 'tmdb', name: m.title || m.original_title || '', originalTitle: m.original_title && m.original_title !== m.title ? m.original_title : '',
      year: yearOf(m.release_date), released: /^\d{4}-\d{2}-\d{2}$/.test(m.release_date || '') ? m.release_date : '', runtime: m.runtime || null,
      genres: (m.genres || []).map(g => g.name).filter(Boolean),
      directors: names(crew.filter(c => c.job === 'Director'), 10),
      writers: names(crew.filter(c => /^(Screenplay|Writer|Story|Novel|Author)$/.test(c.job)), 10),
      cast: names((m.credits?.cast || []).slice().sort((a, b) => (a.order ?? 999) - (b.order ?? 999)), 20),
      countries: (m.production_countries || []).map(c => c.name).filter(Boolean).slice(0, 10),
      language: (m.spoken_languages || []).find(l => l.iso_639_1 === m.original_language)?.english_name || '',
      rated, tagline: m.tagline || '', description: m.overview || '',
      score: m.vote_count >= 5 && m.vote_average ? Math.round(m.vote_average * 10) / 10 : null, scoreOf: 'TMDB',
      imdb: /^tt\d+$/.test(m.imdb_id || '') ? m.imdb_id : '', tmdb: String(m.id), wikidata: '', wiki: '',
      url: `https://www.themoviedb.org/movie/${m.id}`, site: 'TMDB', trailer: tr ? `https://www.youtube.com/watch?v=${tr.key}` : ''
    };
    const stem = slug(out.name);
    [out.poster, out.backdrop] = await Promise.all([
      m.poster_path ? keepImage(W, 'https://image.tmdb.org/t/p/w500' + m.poster_path, stem, 8 * 1024 * 1024, 'movies') : '',
      m.backdrop_path ? keepImage(W, 'https://image.tmdb.org/t/p/w1280' + m.backdrop_path, stem + '-wide', 8 * 1024 * 1024, 'movies') : ''
    ]);
    return out;
  }

  // ---------- details from Wikipedia + Wikidata ----------
  const claimsOf = (e, p) => (e?.claims?.[p] || []).filter(c => c.rank !== 'deprecated' && c.mainsnak?.datavalue);
  const preferred = l => (l.some(c => c.rank === 'preferred') ? l.filter(c => c.rank === 'preferred') : l);
  const itemIds = (e, p, n = 30) => [...new Set(claimsOf(e, p).map(c => c.mainsnak.datavalue.value?.id).filter(Boolean))].slice(0, n);
  const strVal = (e, p) => claimsOf(e, p).map(c => c.mainsnak.datavalue.value).find(v => typeof v === 'string') || '';
  async function fromWiki(W, title, lang = 'en') {
    const j = await wiki({ action: 'query', titles: title, redirects: 1, prop: 'pageprops|pageimages|extracts|info', ppprop: 'wikibase_item', piprop: 'thumbnail', pithumbsize: 600, pilicense: 'any', exintro: 1, explaintext: 1, inprop: 'url' }, lang);
    const pg = j.query?.pages?.[0];
    if (!pg || pg.missing) throw fail('Wikipedia has no page called ' + title, 404);
    const lead = String(pg.extract || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
    let description = ''; for (const p of lead) { if (description && description.length + p.length > 1200) break; description += (description ? '\n\n' : '') + p; }
    const out = {
      found: true, source: 'wikipedia', name: bareTitle(pg.title), originalTitle: '', year: yearOf(pg.title.match(/\((\d{4})/)?.[1]) || null, released: '', runtime: null,
      genres: [], directors: [], writers: [], cast: [], countries: [], language: '', rated: '', tagline: '', description,
      score: null, scoreOf: '', imdb: '', tmdb: '', wikidata: pg.pageprops?.wikibase_item || '', wiki: pg.title,
      url: pg.canonicalurl || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(pg.title.replace(/ /g, '_'))}`, site: 'Wikipedia', trailer: ''
    };
    if (out.wikidata) {
      try {
        const e = (await wd({ action: 'wbgetentities', ids: out.wikidata, props: 'claims|labels', languages: 'en' })).entities?.[out.wikidata];
        const dates = preferred(claimsOf(e, 'P577')).map(c => c.mainsnak.datavalue.value).filter(v => v?.time).map(v => ({ d: v.time.replace(/^\+/, '').slice(0, 10), p: v.precision })).sort((a, b) => a.d.localeCompare(b.d));
        if (dates.length) { out.year = +dates[0].d.slice(0, 4) || out.year; const day = dates.find(x => x.p >= 11); if (day) out.released = day.d; }
        const dur = claimsOf(e, 'P2047').map(c => c.mainsnak.datavalue.value)[0];
        if (dur?.amount) { const n = Math.abs(parseFloat(dur.amount)), u = String(dur.unit || ''); out.runtime = Math.round(/Q11574$/.test(u) ? n / 60 : /Q25235$/.test(u) ? n * 60 : n) || null; }
        out.imdb = /^tt\d+$/.test(strVal(e, 'P345')) ? strVal(e, 'P345') : '';
        out.tmdb = /^\d+$/.test(strVal(e, 'P4947')) ? strVal(e, 'P4947') : '';
        const ids = { directors: itemIds(e, 'P57', 10), writers: itemIds(e, 'P58', 10), cast: itemIds(e, 'P161', 20), genres: itemIds(e, 'P136', 8), countries: itemIds(e, 'P495', 6), language: itemIds(e, 'P364', 1), rated: itemIds(e, 'P1657', 1) };
        const all = [...new Set(Object.values(ids).flat())];
        const labels = {};
        for (let i = 0; i < all.length; i += 50) {
          const r = await wd({ action: 'wbgetentities', ids: all.slice(i, i + 50).join('|'), props: 'labels', languages: 'en' });
          for (const [id, x] of Object.entries(r.entities || {})) if (x.labels?.en?.value) labels[id] = x.labels.en.value;
        }
        const L = l => l.map(id => labels[id]).filter(Boolean);
        Object.assign(out, { directors: L(ids.directors), writers: L(ids.writers), cast: L(ids.cast), countries: L(ids.countries), language: L(ids.language)[0] || '', rated: (L(ids.rated)[0] || '').replace(/^MPA rating /i, '') });
        // Wikidata names genres as kinds of film: "science fiction film" -> "Science fiction".
        out.genres = [...new Set(L(ids.genres).map(g => g.replace(/\s+(film|movie|cinema)s?$/i, '').trim()).filter(Boolean).map(g => g[0].toUpperCase() + g.slice(1)))];
      } catch {}
    }
    out.poster = pg.thumbnail?.source ? await keepImage(W, pg.thumbnail.source, slug(out.name), 8 * 1024 * 1024, 'movies', { 'user-agent': UA }) : '';
    out.backdrop = '';
    return out;
  }
  // A film by its IMDb id, through Wikidata (P345), then Wikipedia.
  async function wikiByImdb(W, tt) {
    const j = await wd({ action: 'query', list: 'search', srsearch: `haswbstatement:P345=${tt}`, srlimit: 1 });
    const q = j.query?.search?.[0]?.title;
    if (!q) return null;
    const e = (await wd({ action: 'wbgetentities', ids: q, props: 'sitelinks', sitefilter: 'enwiki' })).entities?.[q];
    const t = e?.sitelinks?.enwiki?.title;
    return t ? fromWiki(W, t) : null;
  }

  // ---------- details from any page (schema.org Movie) ----------
  function findMovie(x, depth = 0) {
    if (!x || typeof x !== 'object' || depth > 6) return null;
    if (Array.isArray(x)) { for (const y of x) { const r = findMovie(y, depth + 1); if (r) return r; } return null; }
    if (typesOf(x).some(t => t === 'Movie' || t === 'Film')) return x;
    for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) { const r = findMovie(x[k], depth + 1); if (r) return r; }
    return null;
  }
  const people = v => [...new Set((Array.isArray(v) ? v : v ? [v] : []).map(x => plain(typeof x === 'string' ? x : x?.name || '')).filter(Boolean))];
  async function fromPage(W, href) {
    let page;
    try { page = await fetchPublic(href, { max: 4 * 1024 * 1024, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', headers: { 'user-agent': UA } }); }
    catch (e) { throw fail(/private/.test(e.message) ? 'That address is on a private network, so CortexUI does not fetch it' : `Could not reach the page (${e.message})`); }
    const cs = page.charset || (page.data.slice(0, 4096).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
    let html; try { html = new TextDecoder(cs.toLowerCase()).decode(page.data); } catch { html = page.data.toString('utf8'); }
    let m = null;
    for (const s of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
      const raw = s[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/^\s*\/\*[\s\S]*?\*\/\s*/, '').replace(/\s*\/\*[\s\S]*?\*\/\s*$/, '');
      let j; try { j = JSON.parse(raw); } catch { try { j = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; } }
      m = findMovie(j); if (m) break;
    }
    const meta = readMeta(html, page.url), final = new URL(page.url), host = final.hostname.replace(/^www\./, '');
    const out = { found: !!m, source: 'page', name: '', originalTitle: '', year: null, released: '', runtime: null, genres: [], directors: [], writers: [], cast: [], countries: [], language: '', rated: '', tagline: '', description: '', score: null, scoreOf: '', imdb: '', tmdb: '', wikidata: '', wiki: '', url: page.url.length <= 2000 ? page.url : href, site: (meta.site || host).slice(0, 200), trailer: '' };
    let img = meta.image;
    if (m) {
      const d = String(m.datePublished || m.dateCreated || '').slice(0, 10);
      const ag = m.aggregateRating, best = +ag?.bestRating || 10, val = +ag?.ratingValue;
      const tr = Array.isArray(m.trailer) ? m.trailer[0] : m.trailer;
      Object.assign(out, {
        name: firstText(m.name), year: yearOf(d), released: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '', runtime: minutes(m.duration),
        genres: (Array.isArray(m.genre) ? m.genre : m.genre ? [m.genre] : []).map(g => plain(g)).filter(Boolean).slice(0, 10),
        directors: people(m.director).slice(0, 10), writers: people(m.author || m.creator).slice(0, 10), cast: people(m.actor || m.actors).slice(0, 20),
        countries: people(m.countryOfOrigin).slice(0, 6), rated: plain(typeof m.contentRating === 'string' ? m.contentRating : m.contentRating?.name || ''),
        description: firstText(m.description), score: val > 0 && best > 0 ? Math.round(val / best * 100) / 10 : null, scoreOf: val > 0 ? (meta.site || host) : '',
        trailer: linkUrl(tr?.embedUrl || tr?.url || '') || ''
      });
      const im = Array.isArray(m.image) ? m.image[0] : m.image; const src = typeof im === 'string' ? im : im?.url || im?.contentUrl || '';
      if (src) img = src;
      for (const s of [].concat(m.sameAs || [])) { const t = String(s).match(/imdb\.com\/title\/(tt\d+)/); if (t) out.imdb = t[1]; }
    }
    const t = String(page.url).match(/imdb\.com\/title\/(tt\d+)/); if (t) out.imdb = t[1];
    if (!out.name) out.name = meta.title || host;
    if (!out.description) out.description = meta.description || '';
    try { img = img ? new URL(img, page.url).href : ''; } catch { img = ''; }
    out.poster = await keepImage(W, img, slug(out.name), 8 * 1024 * 1024, 'movies', { 'user-agent': UA });
    out.backdrop = '';
    return out;
  }

  const slug = s => String(s || 'movie').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 60) || 'movie';

  // ---------- one film, by a search result's ref or by a web address ----------
  async function details(W, { ref, url }) {
    ref = String(ref || '').trim();
    if (ref.startsWith('tmdb:')) { if (!tmdbKey()) throw fail('Looking a film up on TMDB needs a TMDB key', 400); return fromTmdb(W, ref.slice(5)); }
    if (ref.startsWith('wiki:')) return fromWiki(W, ref.slice(5));
    const href = linkUrl(url);
    if (!href) throw fail('That is not a web link', 400);
    const u = new URL(href), host = u.hostname.replace(/^(www|m)\./, '');
    const tt = href.match(/imdb\.com\/(?:[a-z]{2}\/)?title\/(tt\d{5,10})/)?.[1];
    const tm = host === 'themoviedb.org' ? u.pathname.match(/^\/movie\/(\d+)/)?.[1] : null;
    const wk = host.match(/^([a-z]{2,3})\.(?:m\.)?wikipedia\.org$/) && u.pathname.startsWith('/wiki/') ? { lang: host.split('.')[0], title: decodeURIComponent(u.pathname.slice(6)).replace(/_/g, ' ') } : null;
    if (tm && tmdbKey()) return fromTmdb(W, tm);
    if (tt && tmdbKey()) { const f = await tmdb(`/find/${tt}`, { external_source: 'imdb_id' }); const id = f.movie_results?.[0]?.id; if (id) return fromTmdb(W, id); }
    if (tt) { try { const r = await wikiByImdb(W, tt); if (r) return { ...r, imdb: r.imdb || tt }; } catch {} }
    if (wk) return fromWiki(W, wk.title, wk.lang);
    return fromPage(W, href);
  }

  return { status, setKey, search, details };
};
