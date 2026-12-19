'use strict';
// CortexUI: a small self-hosted server for daily notes, linked pages and objects such as People.
// Everything lives in one SQLite database (node:sqlite, built into Node 22): notes, objects, and uploaded files.
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const net = require('net');
const dns = require('dns');
const https = require('https');
const zlib = require('zlib');
process.removeAllListeners('warning'); // node:sqlite prints an "experimental" warning on every start
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const IMPORT = process.env.IMPORT_DIR ? path.resolve(process.env.IMPORT_DIR) : null; // an old folder of .md files to bring in once
// Settings come from CORTEXUI_* variables. The GROVE_* names from before the rename still work.
const env = n => process.env['CORTEXUI_' + n] ?? process.env['GROVE_' + n];
// The default username is admin. It used to be grove, then cortexui: while the username is still the default
// (no CORTEXUI_USER of its own, nothing changed in the app), those old names keep working at sign-in.
const USER = env('USER') || 'admin';
const OLD_DEFAULT_USERS = USER === 'admin' ? ['grove', 'cortexui'] : [];
const PASSWORD = env('PASSWORD') || '';
const SEED = env('SEED') !== 'false';
const PUB = path.join(__dirname, 'public');
const MAX_NOTE = 10 * 1024 * 1024;
// Hosts that contact exports link photos from (Google Contacts). Extend with CORTEXUI_PHOTO_HOSTS=host1,host2.
const PHOTO_HOSTS = ['googleusercontent.com', ...String(env('PHOTO_HOSTS') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)];
const MAX_UPLOAD = Number(env('MAX_UPLOAD_MB') || 100) * 1024 * 1024;
const ATT_DIR = env('ATTACHMENTS') || 'attachments';
// Link previews are fetched by the server. It refuses addresses on your own network unless this is set to true.
const LINK_PRIVATE = env('LINK_PREVIEW_PRIVATE') === 'true';
const OLD_WELCOME = '3f8ebd711cfaee866c56e80453715d3ba44e0640a3519f82a6d2f927b04d752f'; // the welcome note version 0.1 wrote

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp',
  '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.zip': 'application/zip',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};
// Any kind of file can be attached. Files are only shown in the browser when that is safe (pictures, PDFs,
// audio, video and plain text); everything else is always downloaded.
const VIEWABLE = /^(image|audio|video)\/|^application\/pdf$/;
const TEXT_EXT = new Set(['.txt', '.md', '.csv', '.tsv', '.log', '.json', '.xml', '.yml', '.yaml', '.ini', '.conf']);
const OBJECT_TYPES = new Set(['person', 'place', 'link', 'tracker', 'list', 'recipe', 'movie', 'book', 'area', 'objdef', 'custom']);
// Lists share their rules with the page, so a change looks the same before and after the server has it.
const LISTS = require('./public/listops.js');
// Custom objects (types the user designs) share their rules with the page too.
const OD = require('./public/objdefs.js');

// ---------- names ----------
// Notes and files are named by "paths" like Projects/Garden plan. They are only names now, not places on disk.
function cleanRel(rel) {
  if (typeof rel !== 'string' || !rel || rel.length > 1000 || rel.includes('\0')) return null;
  const segs = rel.replace(/\\/g, '/').split('/');
  for (const s of segs) if (!s.trim() || s === '.' || s === '..' || s.startsWith('.')) return null;
  return segs.join('/');
}
const toPosix = p => p.split(path.sep).join('/');

// ---------- database ----------
// cortexui.db lists the workspaces. Each workspace is its own database file (workspace-<id>.db) holding
// its notes, objects and files, so a workspace can be backed up, moved or shared on its own.
fs.mkdirSync(DATA, { recursive: true });
// Data folders made before the rename have grove.db: rename it to cortexui.db once. Opening and closing it
// first folds any pending -wal changes into the file, so only the one file has to move.
// If both exist, something unusual happened, so leave the files alone and keep using grove.db as before.
const REG_FILE = (() => {
  const oldF = path.join(DATA, 'grove.db'), newF = path.join(DATA, 'cortexui.db');
  if (!fs.existsSync(oldF)) return newF;
  if (fs.existsSync(newF)) return oldF;
  try {
    const db = new DatabaseSync(oldF); db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close();
    if (fs.existsSync(oldF + '-wal') && fs.statSync(oldF + '-wal').size > 0) throw new Error('grove.db-wal still has changes');
    for (const ext of ['-wal', '-shm']) fs.rmSync(oldF + ext, { force: true });
    fs.renameSync(oldF, newF);
    console.log('Renamed grove.db to cortexui.db.');
    return newF;
  } catch (e) { console.warn('Could not rename grove.db, still using it:', e.message); return fs.existsSync(oldF) ? oldF : newF; }
})();
const REG = new DatabaseSync(REG_FILE);
REG.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS workspaces (
    id      TEXT PRIMARY KEY,
    name    TEXT NOT NULL,
    created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (
    hash    TEXT PRIMARY KEY,
    user    TEXT NOT NULL,
    created INTEGER NOT NULL,
    seen    INTEGER NOT NULL,
    expires INTEGER NOT NULL,
    keep    INTEGER NOT NULL DEFAULT 0
  );
`);
const RQ = {
  list: REG.prepare('SELECT id, name, created FROM workspaces ORDER BY created'),
  get: REG.prepare('SELECT id, name, created FROM workspaces WHERE id = ?'),
  byName: REG.prepare('SELECT id FROM workspaces WHERE name = ? COLLATE NOCASE'),
  add: REG.prepare('INSERT INTO workspaces (id, name, created) VALUES (?, ?, ?)'),
  rename: REG.prepare('UPDATE workspaces SET name = ? WHERE id = ?'),
  getMeta: REG.prepare('SELECT value FROM meta WHERE key = ?'),
  setMeta: REG.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
  getSession: REG.prepare('SELECT hash, user, created, seen, expires, keep FROM sessions WHERE hash = ?'),
  addSession: REG.prepare('INSERT INTO sessions (hash, user, created, seen, expires, keep) VALUES (?, ?, ?, ?, ?, ?)'),
  touchSession: REG.prepare('UPDATE sessions SET seen = ?, expires = ? WHERE hash = ?'),
  delSession: REG.prepare('DELETE FROM sessions WHERE hash = ?'),
  delSessions: REG.prepare('DELETE FROM sessions'),
  dropOld: REG.prepare('DELETE FROM sessions WHERE expires < ?')
};
const WS_SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS notes (
    path    TEXT PRIMARY KEY COLLATE NOCASE,
    body    TEXT NOT NULL,
    created INTEGER NOT NULL,
    mtime   INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS trash (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    kind    TEXT NOT NULL,
    name    TEXT NOT NULL,
    data    TEXT NOT NULL,
    deleted INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS files (
    path    TEXT PRIMARY KEY COLLATE NOCASE,
    mime    TEXT NOT NULL,
    size    INTEGER NOT NULL,
    data    BLOB NOT NULL,
    created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS objects (
    id      TEXT PRIMARY KEY,
    type    TEXT NOT NULL,
    name    TEXT NOT NULL,
    data    TEXT NOT NULL,
    created INTEGER NOT NULL,
    mtime   INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS objects_type ON objects(type, name);
  -- What was worked on when: one row per note, object or file per 10 minutes it was saved in. Daily notes list a day's rows.
  CREATE TABLE IF NOT EXISTS activity (
    kind TEXT NOT NULL,
    ref  TEXT NOT NULL COLLATE NOCASE,
    slot INTEGER NOT NULL,
    PRIMARY KEY (kind, ref, slot)
  );
  CREATE INDEX IF NOT EXISTS activity_slot ON activity(slot);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;
const ACT_SLOT = 10 * 60 * 1000;
const spaces = new Map(); // id -> open workspace {id, file, db, Q, tx}
function space(id) {
  if (spaces.has(id)) return spaces.get(id);
  if (typeof id !== 'string' || !RQ.get.get(id)) return null;
  const file = path.join(DATA, `workspace-${id}.db`), db = new DatabaseSync(file);
  db.exec(WS_SCHEMA);
  const Q = {
    allNotes: db.prepare('SELECT path, body, created, mtime FROM notes'),
    getNote: db.prepare('SELECT path, body, mtime FROM notes WHERE path = ?'),
    putNote: db.prepare(`INSERT INTO notes (path, body, created, mtime) VALUES (?, ?, ?, ?)
      ON CONFLICT(path) DO UPDATE SET path = excluded.path, body = excluded.body, mtime = excluded.mtime`),
    delNote: db.prepare('DELETE FROM notes WHERE path = ?'),
    renameNote: db.prepare('UPDATE notes SET path = ?, mtime = ? WHERE path = ?'),
    toTrash: db.prepare('INSERT INTO trash (kind, name, data, deleted) VALUES (?, ?, ?, ?)'),
    fileList: db.prepare('SELECT path FROM files ORDER BY path'),
    fileMeta: db.prepare('SELECT path, mime, size, created FROM files ORDER BY created DESC'),
    delFile: db.prepare('DELETE FROM files WHERE path = ?'),
    getFile: db.prepare('SELECT mime, size, data FROM files WHERE path = ?'),
    hasFile: db.prepare('SELECT 1 FROM files WHERE path = ?'),
    putFile: db.prepare('INSERT INTO files (path, mime, size, data, created) VALUES (?, ?, ?, ?, ?)'),
    allObjects: db.prepare('SELECT id, type, name, data, created, mtime FROM objects ORDER BY name COLLATE NOCASE'),
    getObject: db.prepare('SELECT id, type, name, data, created, mtime FROM objects WHERE id = ?'),
    putObject: db.prepare(`INSERT INTO objects (id, type, name, data, created, mtime) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data, mtime = excluded.mtime`),
    delObject: db.prepare('DELETE FROM objects WHERE id = ?'),
    byType: db.prepare('SELECT id, name, data FROM objects WHERE type = ?'),
    sameName: db.prepare('SELECT 1 FROM objects WHERE type = ? AND name = ? COLLATE NOCASE AND id <> ?'),
    noteCount: db.prepare('SELECT COUNT(*) AS n FROM notes'),
    getMeta: db.prepare('SELECT value FROM meta WHERE key = ?'),
    setMeta: db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
    logAct: db.prepare('INSERT OR IGNORE INTO activity (kind, ref, slot) VALUES (?, ?, ?)'),
    moveAct: db.prepare("UPDATE OR IGNORE activity SET ref = ? WHERE kind = 'note' AND ref = ?"),
    dropAct: db.prepare('DELETE FROM activity WHERE kind = ? AND ref = ?'),
    actRange: db.prepare('SELECT kind, ref, MIN(slot) AS first, MAX(slot) AS last FROM activity WHERE slot BETWEEN ? AND ? GROUP BY kind, ref')
  };
  // Every save also notes when it happened, so a daily note can show what was worked on that day.
  const logged = (stmt, fn) => { const run = stmt.run.bind(stmt); stmt.run = (...a) => { const r = run(...a); try { fn(...a); } catch {} return r; }; };
  const act = (kind, ref, t) => Q.logAct.run(kind, String(ref), Math.floor((Number(t) || Date.now()) / ACT_SLOT));
  logged(Q.putNote, (p, body, created, t) => act('note', p, t));
  logged(Q.renameNote, (p, t, old) => { Q.moveAct.run(p, old); act('note', p, t); });
  logged(Q.delNote, p => Q.dropAct.run('note', p));
  logged(Q.putObject, (id, type, name, data, created, t) => act('obj', id, t));
  logged(Q.delObject, id => Q.dropAct.run('obj', id));
  logged(Q.putFile, (p, mime, size, data, t) => act('file', p, t));
  logged(Q.delFile, p => Q.dropAct.run('file', p));
  const tx = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const W = { id, file, db, Q, tx };
  spaces.set(id, W);
  return W;
}
function createSpace(name) {
  const id = crypto.randomBytes(6).toString('hex');
  RQ.add.run(id, name, Date.now());
  return space(id);
}
// The workspace a request is for (?ws=<id>), or the first one.
function spaceFor(url) {
  const W = space(url.searchParams.get('ws'));
  if (W) return W;
  const first = RQ.list.all()[0];
  return first ? space(first.id) : createSpace(env('WORKSPACE') || 'Personal');
}
const wsName = v => String(v || '').trim().replace(/\s+/g, ' ').slice(0, 60);

let clock = 0; // edit times only move forward, even within one millisecond
const now = () => (clock = Math.max(Date.now(), clock + 1));
const fileList = W => W.Q.fileList.all().map(r => r.path);
// What the Files page needs about every file: its type, size and when it was attached. Sent with every change.
const fileEv = W => ({ files: fileList(W), fileInfo: W.Q.fileMeta.all() });
const objOut = r => ({ id: r.id, type: r.type, name: r.name, ...JSON.parse(r.data), created: r.created, mtime: r.mtime });
const mimeOf = p => MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
function uniqueFile(W, rel) {
  const ext = path.extname(rel), stem = rel.slice(0, rel.length - ext.length);
  let p = rel, i = 1;
  while (W.Q.hasFile.get(p)) p = `${stem} ${++i}${ext}`;
  return p;
}

// ---------- first start: bring in an old folder of .md files, or add a welcome note ----------
async function walk(dir, out = []) {
  let entries;
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) await walk(abs, out); else if (e.isFile()) out.push(abs);
  }
  return out;
}
async function importFolder(W) {
  if (!IMPORT || RQ.getMeta.get('imported')) return;
  const list = await walk(IMPORT);
  let notes = 0, files = 0;
  const rows = [];
  for (const abs of list) {
    const rel = toPosix(path.relative(IMPORT, abs)), ext = path.extname(abs).toLowerCase();
    const st = await fsp.stat(abs);
    if (ext === '.md') {
      const body = await fsp.readFile(abs, 'utf8');
      // The untouched welcome note from the old version is replaced by the new one.
      if (crypto.createHash('sha256').update(body).digest('hex') === OLD_WELCOME) continue;
      rows.push(['note', rel.replace(/\.md$/i, ''), body, Math.round(st.mtimeMs), Math.round(st.birthtimeMs || st.mtimeMs)]);
    } else if (ext && st.size <= MAX_UPLOAD) {
      rows.push(['file', rel, await fsp.readFile(abs), Math.round(st.mtimeMs)]);
    }
  }
  W.tx(() => {
    for (const r of rows) {
      if (r[0] === 'note') { if (!W.Q.getNote.get(r[1])) { W.Q.putNote.run(r[1], r[2], r[4], r[3]); notes++; } }
      else if (!W.Q.hasFile.get(r[1])) { W.Q.putFile.run(r[1], mimeOf(r[1]), r[2].length, r[2], r[3]); files++; }
    }
  });
  RQ.setMeta.run('imported', JSON.stringify({ from: IMPORT, into: W.id, at: new Date().toISOString(), notes, files }));
  console.log(`Imported ${notes} notes and ${files} files from ${IMPORT}. That folder was left as it was.`);
  // An earlier in-app password change, kept next to the old notes, carries over too.
  if (!creds) {
    try {
      const c = JSON.parse(await fsp.readFile(path.join(IMPORT, '.grove', 'auth.json'), 'utf8'));
      if (c && c.user && c.salt && c.hash) { creds = c; await saveCreds(); console.log('Carried over the sign-in set in the old version.'); }
    } catch {}
  }
}
async function seed(W) {
  if (!SEED || RQ.getMeta.get('seeded')) return;
  try {
    const samples = JSON.parse(await fsp.readFile(path.join(PUB, 'samples.json'), 'utf8'));
    const [name, body] = Object.entries(samples)[0];
    if (!W.Q.getNote.get(name)) { const t = now(); W.Q.putNote.run(name, body, t, t); console.log('Added a welcome note'); }
  } catch (e) { console.warn('Could not add welcome note:', e.message); }
  RQ.setMeta.run('seeded', '1');
}

// ---------- live updates to other open tabs (Server-Sent Events) ----------
// Each open tab hears only about changes in the workspace it is showing.
const clients = new Map(); // response -> workspace id
function broadcast(W, obj) {
  const msg = `data: ${JSON.stringify(obj)}\n\n`;
  for (const [res, id] of clients) if (id === W.id) res.write(msg);
}

// ---------- http helpers ----------
function send(res, code, body, headers = {}) {
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, { 'content-type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) { try { return JSON.parse((await readBody(req, MAX_NOTE)).toString('utf8')); } catch (e) { throw e.code ? e : Object.assign(new Error('Bad JSON'), { code: 400 }); } }

// ---------- sign-in: .env gives the first username/password; changing it in the app stores a hash in auth.json ----------
const AUTH_FILE = path.join(DATA, 'auth.json');
let creds = null;
const okCache = new Map(); // sha256(Authorization header) of recent good sign-ins, so scrypt runs once per browser
async function loadCreds() {
  try { const c = JSON.parse(await fsp.readFile(AUTH_FILE, 'utf8')); if (c && c.user && c.salt && c.hash) creds = c; } catch { creds = null; }
}
async function saveCreds() {
  const tmp = AUTH_FILE + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(creds, null, 2), { mode: 0o600 });
  await fsp.rename(tmp, AUTH_FILE);
}
const scrypt = (pw, salt) => crypto.scryptSync(String(pw), Buffer.from(salt, 'hex'), 32);
const authRequired = () => !!creds || !!PASSWORD;
const currentUser = () => (creds ? creds.user : USER);
function checkCreds(u, pw) {
  if (creds) {
    const want = Buffer.from(creds.hash, 'hex'), got = scrypt(pw, creds.salt);
    return want.length === got.length && crypto.timingSafeEqual(got, want) && u === creds.user;
  }
  if (OLD_DEFAULT_USERS.includes(u)) u = USER;
  const a = crypto.createHash('sha256').update(u + ':' + pw).digest();
  const b = crypto.createHash('sha256').update(USER + ':' + PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}
// Browsers sign in on the sign-in page and get a session cookie. Scripts and tools (anything that is not a browser)
// can still send a Basic Authorization header. Browsers' Basic headers are ignored, so signing out really signs out.
const SID = 'cortexui_sid';
const DAY = 24 * 3600 * 1000;
const KEEP_FOR = 60 * DAY, SHORT_FOR = 1 * DAY; // "Keep me signed in" lasts 60 days from the last visit, otherwise a day
const sha = v => crypto.createHash('sha256').update(v).digest('hex');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isBrowser = req => !!(req.headers['sec-fetch-mode'] || req.headers['sec-fetch-site']);
function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return out;
}
function sessionOf(req) {
  const tok = cookies(req)[SID]; if (!tok || tok.length > 100) return null;
  const s = RQ.getSession.get(sha(tok)), t = Date.now();
  if (!s || s.expires < t) return null;
  if (s.user !== currentUser() && !(OLD_DEFAULT_USERS.includes(s.user) && !creds)) return null; // the username changed since: sign in again
  if (t - s.seen > 10 * 60 * 1000) RQ.touchSession.run(t, t + (s.keep ? KEEP_FOR : SHORT_FOR), s.hash);
  return s;
}
const secure = req => !!req.socket.encrypted || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
function sessionCookie(req, tok, keep) {
  return `${SID}=${tok}; Path=/; HttpOnly; SameSite=Lax${secure(req) ? '; Secure' : ''}${keep ? `; Max-Age=${KEEP_FOR / 1000}` : ''}`;
}
function startSession(req, user, keep) {
  const tok = crypto.randomBytes(32).toString('base64url'), t = Date.now();
  RQ.dropOld.run(t);
  RQ.addSession.run(sha(tok), user, t, t, t + (keep ? KEEP_FOR : SHORT_FOR), keep ? 1 : 0);
  return sessionCookie(req, tok, keep);
}
const endCookie = req => `${SID}=; Path=/; HttpOnly; SameSite=Lax${secure(req) ? '; Secure' : ''}; Max-Age=0`;
function basicOK(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ') || isBrowser(req)) return false;
  const key = sha(h);
  if (okCache.has(key)) return true;
  const raw = Buffer.from(h.slice(6), 'base64').toString('utf8'), i = raw.indexOf(':');
  if (i < 0 || !checkCreds(raw.slice(0, i), raw.slice(i + 1))) return false;
  if (okCache.size > 100) okCache.clear();
  okCache.set(key, 1);
  return true;
}
function authed(req) {
  if (!authRequired()) return true;
  return !!sessionOf(req) || basicOK(req);
}
// Wrong passwords slow down: after 5 misses from one address, each try waits longer (up to 15 minutes).
const misses = new Map(); // ip -> { n, until }
const ipOf = req => req.socket.remoteAddress || '';
function loginWait(req) { const m = misses.get(ipOf(req)); return m && m.until > Date.now() ? Math.ceil((m.until - Date.now()) / 1000) : 0; }
function loginMiss(req) {
  const ip = ipOf(req), m = misses.get(ip) || { n: 0, until: 0 };
  m.n++; if (m.n >= 5) m.until = Date.now() + Math.min(15 * 60, 15 * 2 ** (m.n - 5)) * 1000;
  if (misses.size > 1000) misses.clear();
  misses.set(ip, m);
}
// The sign-in page is served to anyone; it and what it needs hold nothing of yours.
const LOGIN_FILES = /^\/(login|login\.html|login\.css|login\.js|theme\.js|fonts\/[a-z0-9-]+\.(css|woff2))$/;
// App-wide settings (the theme colour). The colour is public so the sign-in page can wear it too.
function appSettings() { try { const v = JSON.parse(RQ.getMeta.get('settings')?.value || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
const HEX = /^#[0-9a-f]{6}$/i;
function cleanSettings(o) {
  const out = {};
  if (o && HEX.test(String(o.accent || ''))) out.accent = String(o.accent).toLowerCase();
  if (o && typeof o.foldHeadings === 'boolean') out.foldHeadings = o.foldHeadings;
  if (o && Array.isArray(o.recent)) out.recent = o.recent.filter(c => HEX.test(String(c))).map(c => c.toLowerCase()).slice(0, 8);
  return out;
}
// A path relative to where the request is, so CortexUI also works under a sub-path behind a proxy.
const upTo = (pathname, target) => '../'.repeat(Math.max(0, pathname.split('/').length - 2)) + target;

const PUBLIC_FILES = /^\/(manifest\.webmanifest|sw\.js|offline\.html|offline\.js|icons\/[a-z0-9-]+\.(png|svg))$/;
const PAGE_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

async function serveStatic(res, abs, extra = {}, req = null) {
  let st;
  try { st = await fsp.stat(abs); if (!st.isFile()) throw 0; } catch { return send(res, 404, 'Not found'); }
  // An ETag lets the browser keep big files (dictionary, thesaurus) and only ask whether they changed.
  const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  if (req && req.headers['if-none-match'] === etag) { res.writeHead(304, { etag, ...extra }); return res.end(); }
  res.writeHead(200, { etag, 'content-type': mimeOf(abs), 'content-length': st.size, 'x-content-type-options': 'nosniff', ...extra });
  fs.createReadStream(abs).pipe(res);
}

// ---------- objects (People, and later other types) ----------
const str = (v, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
const strList = (v, max = 100) => (Array.isArray(v) ? v.map(x => str(x, 300).trim()).filter(Boolean).slice(0, max) : []);
const pairs = (v, a, b) => (Array.isArray(v) ? v.map(x => ({ [a]: str(x?.[a], 100).trim(), [b]: str(x?.[b], 500).trim() })).filter(x => x[b]).slice(0, 50) : []);
const date = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
function cleanPerson(d) {
  return {
    photo: str(d.photo, 1000), nickname: str(d.nickname, 200).trim(), relationship: str(d.relationship, 200).trim(),
    phones: pairs(d.phones, 'label', 'value'), emails: pairs(d.emails, 'label', 'value'), address: str(d.address, 1000),
    birthday: date(d.birthday),
    anniversaries: Array.isArray(d.anniversaries) ? d.anniversaries.map(x => ({ label: str(x?.label, 100).trim(), date: date(x?.date) })).filter(x => x.date).slice(0, 30) : [],
    likes: strList(d.likes), dislikes: strList(d.dislikes), howWeMet: str(d.howWeMet, 20000),
    connections: strList(d.connections, 300), socials: pairs(d.socials, 'network', 'handle'), notes: str(d.notes, 200000)
  };
}

function cleanPlace(d) {
  return {
    photo: str(d.photo, 1000), category: str(d.category, 100).trim(), address: str(d.address, 1000),
    phones: pairs(d.phones, 'label', 'value'), emails: pairs(d.emails, 'label', 'value'), websites: pairs(d.websites, 'label', 'value'),
    hours: str(d.hours, 5000), people: strList(d.people, 300), notes: str(d.notes, 200000)
  };
}
function cleanLink(d) {
  return {
    url: linkUrl(d.url), title: str(d.title, 300).trim(), description: str(d.description, 2000).trim(), site: str(d.site, 200).trim(),
    image: str(d.image, 1000), icon: str(d.icon, 1000), tags: strList(d.tags, 50), notes: str(d.notes, 200000)
  };
}
// A tracker: something counted, checked off or measured over time (habits, water, weight, mood…).
// Its log keeps one number per day, keyed by date. See public/app.js "Trackers" for what each kind means.
const TRACKER_KINDS = ['check', 'count', 'amount', 'measure', 'time', 'rating'];
const TRACKER_PERIODS = ['day', 'week', 'month', 'year', 'all'];
const num = (v, lo = -1e12, hi = 1e12) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
function cleanLog(v) {
  const out = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, x] of Object.entries(v).slice(-40000)) { const n = num(x); if (date(k) && n != null) out[k] = n; }
  return out;
}
function cleanTracker(d) {
  const kind = TRACKER_KINDS.includes(d.kind) ? d.kind : 'check';
  return {
    kind, icon: str(d.icon, 16).trim(), color: /^[a-z]{3,12}$/.test(d.color || '') ? d.color : '',
    unit: str(d.unit, 30).trim(), step: num(d.step, 0.0001, 1e6) ?? 1, scale: Math.round(num(d.scale, 2, 10) ?? 5),
    avoid: d.avoid === true, period: TRACKER_PERIODS.includes(d.period) ? d.period : 'day',
    target: num(d.target), startValue: num(d.startValue),
    days: Array.isArray(d.days) ? [...new Set(d.days.filter(x => Number.isInteger(x) && x >= 0 && x <= 6))].sort() : [],
    start: date(d.start), due: date(d.due), archived: d.archived === true, daily: d.daily !== false,
    notes: str(d.notes, 200000), log: cleanLog(d.log), memo: Object.fromEntries(Object.entries(d.memo && typeof d.memo === 'object' ? d.memo : {}).filter(([k, x]) => date(k) && typeof x === 'string' && x.trim()).slice(-5000).map(([k, x]) => [k, x.slice(0, 500)]))
  };
}
// A recipe. Ingredients and steps are lines in order; a line { h } is a heading ("For the sauce") that starts a section.
// Quantities stay inside the ingredient text ("1 1/2 cups flour"): the page reads them to scale the recipe.
// servings: how many the recipe makes as written. portions: what you split the whole batch into for calories and
// macros (empty: the same as servings). Nutrition is per serving or for the whole recipe (basis).
const RECIPE_NUTRIENTS = ['calories', 'protein', 'carbs', 'fat', 'satFat', 'fiber', 'sugar', 'sodium', 'cholesterol'];
function recipeLines(v, max, len) {
  const out = [];
  for (const x of Array.isArray(v) ? v : []) {
    if (out.length >= max) break;
    if (typeof x?.h === 'string' && x.h.trim()) out.push({ h: x.h.replace(/\s+/g, ' ').trim().slice(0, 200) });
    else if (typeof x?.t === 'string' && x.t.trim()) out.push({ t: x.t.replace(/[ \t]+/g, ' ').trim().slice(0, len) });
  }
  return out;
}
function cleanRecipe(d) {
  const n = d.nutrition && typeof d.nutrition === 'object' ? d.nutrition : {}, nutrition = { basis: n.basis === 'total' ? 'total' : 'serving' };
  for (const k of RECIPE_NUTRIENTS) { const v = num(n[k], 0, 1e7); if (v != null) nutrition[k] = v; }
  return {
    photo: str(d.photo, 1000), url: linkUrl(d.url), site: str(d.site, 200).trim(), author: str(d.author, 200).trim(), description: str(d.description, 5000).trim(),
    servings: num(d.servings, 0.01, 10000), yieldText: str(d.yieldText, 100).trim(), portions: num(d.portions, 0.01, 10000),
    prep: num(d.prep, 0, 1e6), cook: num(d.cook, 0, 1e6), total: num(d.total, 0, 1e6),
    category: str(d.category, 100).trim(), cuisine: str(d.cuisine, 100).trim(), tags: strList(d.tags, 50),
    rating: Math.round((num(d.rating, 0, 5) ?? 0) * 2) / 2, fav: d.fav === true,
    ingredients: recipeLines(d.ingredients, 500, 500), steps: recipeLines(d.steps, 300, 5000), nutrition,
    made: [...new Set(Array.isArray(d.made) ? d.made.filter(date) : [])].sort().slice(-2000), notes: str(d.notes, 200000)
  };
}
// A movie: its details (filled in by a lookup, see movies.js, or by hand) and what you make of it.
// status: 'want' (on the watchlist), 'watched' or ''. watched: the days you saw it. score: the outside score out of 10.
const MOVIE_STATUS = ['want', 'watched'];
// own: your copy of it: 'want' (on the wish list), 'own' (in your collection) or ''. formats: 4K, Blu-ray, DVD, Digital…
const MOVIE_OWN = ['want', 'own'];
function cleanMovie(d) {
  const year = num(d.year, 1870, 2200), runtime = num(d.runtime, 1, 6000), score = num(d.score, 0, 10);
  return {
    poster: str(d.poster, 1000), backdrop: str(d.backdrop, 1000), url: linkUrl(d.url), site: str(d.site, 200).trim(),
    originalTitle: str(d.originalTitle, 300).trim(), year: year == null ? null : Math.round(year), released: date(d.released), runtime: runtime == null ? null : Math.round(runtime),
    genres: strList(d.genres, 20), directors: strList(d.directors, 20), writers: strList(d.writers, 20), cast: strList(d.cast, 100), countries: strList(d.countries, 20),
    language: str(d.language, 100).trim(), rated: str(d.rated, 40).trim(), tagline: str(d.tagline, 500).trim(), description: str(d.description, 5000).trim(),
    score: score == null ? null : Math.round(score * 10) / 10, scoreOf: str(d.scoreOf, 60).trim(),
    imdb: /^tt\d{5,10}$/.test(d.imdb || '') ? d.imdb : '', tmdb: /^\d{1,10}$/.test(String(d.tmdb ?? '')) ? String(d.tmdb) : '', wikidata: /^Q\d{1,12}$/.test(d.wikidata || '') ? d.wikidata : '', wiki: str(d.wiki, 300).trim(),
    trailer: linkUrl(d.trailer), status: MOVIE_STATUS.includes(d.status) ? d.status : '', own: MOVIE_OWN.includes(d.own) ? d.own : '', formats: strList(d.formats, 10),
    rating: Math.round((num(d.rating, 0, 5) ?? 0) * 2) / 2, tags: strList(d.tags, 50),
    watched: [...new Set(Array.isArray(d.watched) ? d.watched.filter(date) : [])].sort().slice(-2000), notes: str(d.notes, 200000)
  };
}
// Every object can carry attached files: a list of file paths, in the order they were attached.
// An area: a part of life or work (Health, Home, Career) that notes, days and other objects are filed under.
function cleanArea(d) {
  return {
    icon: str(d.icon, 16).trim(), color: /^[a-z]{3,12}$/.test(d.color || '') ? d.color : '',
    description: str(d.description, 5000), archived: d.archived === true
  };
}
// The areas an object is filed under, by id. Every object type has them; notes keep theirs in the note-areas setting.
// A book: its details (filled in by a lookup, see books.js, or by hand) and what you make of it.
// status: 'want' (to read), 'reading', 'read' or ''. read: the days you finished it. page: where you are while reading.
// score: the readers' rating out of 5. rating: yours, 0 to 5 in half stars.
const BOOK_STATUS = ['want', 'reading', 'read'];
// own: your copy of it: 'want' (on the wish list), 'own' (on your shelf) or ''. formats: Hardcover, Paperback, Ebook, Audiobook…
const BOOK_OWN = ['want', 'own'];
const isbnOk = v => /^(97[89]\d{10}|\d{9}[\dX])$/.test(String(v || ''));
function cleanBook(d) {
  const year = num(d.year, -3000, 2200), pages = num(d.pages, 1, 100000), page = num(d.page, 0, 100000), score = num(d.score, 0, 5);
  return {
    cover: str(d.cover, 1000), url: linkUrl(d.url), site: str(d.site, 200).trim(), subtitle: str(d.subtitle, 300).trim(),
    authors: strList(d.authors, 20), year: year == null ? null : Math.round(year), published: str(d.published, 40).trim(), pages: pages == null ? null : Math.round(pages),
    publisher: str(d.publisher, 200).trim(), isbn: isbnOk(d.isbn) ? d.isbn : '', isbn10: isbnOk(d.isbn10) && String(d.isbn10).length === 10 ? d.isbn10 : '',
    genres: strList(d.genres, 20), language: str(d.language, 100).trim(), series: str(d.series, 200).trim(), description: str(d.description, 5000).trim(),
    score: score == null ? null : Math.round(score * 10) / 10, scoreOf: str(d.scoreOf, 60).trim(),
    olid: /^OL\d{1,12}W$/.test(d.olid || '') ? d.olid : '', gbid: /^[\w-]{4,40}$/.test(d.gbid || '') ? d.gbid : '',
    status: BOOK_STATUS.includes(d.status) ? d.status : '', own: BOOK_OWN.includes(d.own) ? d.own : '', formats: strList(d.formats, 10),
    page: page == null ? null : Math.round(page), started: date(d.started),
    rating: Math.round((num(d.rating, 0, 5) ?? 0) * 2) / 2, tags: strList(d.tags, 50),
    read: [...new Set(Array.isArray(d.read) ? d.read.filter(date) : [])].sort().slice(-2000), notes: str(d.notes, 200000)
  };
}
const areaIds = v => [...new Set(strList(v, 50).filter(x => /^[a-z0-9]{6,32}$/.test(x)))];
const withFiles = clean => d => ({ ...clean(d), files: strList(d.files, 500).map(f => cleanRel(f)).filter(Boolean), areas: areaIds(d.areas), fav: d.fav === true });
// Custom entries keep their values as cleaned when saved (they need their definition to be cleaned again).
const cleanCustom = d => ({ def: str(d.def, 40), v: d.v && typeof d.v === 'object' && !Array.isArray(d.v) ? d.v : {}, b: OD.cleanBlockData(d.b), manual: d.manual === true });
const CLEAN = { objdef: d => OD.cleanDef(d), custom: withFiles(cleanCustom), person: withFiles(cleanPerson), place: withFiles(cleanPlace), link: withFiles(cleanLink), tracker: withFiles(cleanTracker), list: withFiles(LISTS.clean), recipe: withFiles(cleanRecipe), movie: withFiles(cleanMovie), book: withFiles(cleanBook), area: withFiles(cleanArea) };
// ---------- custom objects ----------
// A type definition ('objdef', named by its plural) and its entries ('custom': { def, v }). See public/objdefs.js.
const entriesOf = (W, defId) => W.Q.byType.all('custom').filter(r => { try { return JSON.parse(r.data).def === defId; } catch { return false; } });
// The name of what a relation points at, for generated titles.
function refName(W, target, ref) {
  if (target === 'file' || target === 'page') return String(ref).split('/').pop().replace(/\.md$/i, '');
  const r = W.Q.getObject.get(String(ref)); return r ? r.name : '';
}
function putCustom(W, o) {
  const type = o.type, t = now();
  const id = typeof o.id === 'string' && /^[a-z0-9]{6,32}$/.test(o.id) ? o.id : crypto.randomBytes(8).toString('hex');
  const cur = W.Q.getObject.get(id);
  if (cur && cur.type !== type) return { status: 400, body: 'Type mismatch' };
  if (cur && typeof o.base === 'number' && cur.mtime > o.base) return { status: 409, body: objOut(cur) };
  let name, data;
  if (type === 'objdef') {
    name = str(o.name, 60).replace(/\s+/g, ' ').trim();
    if (!name || /[\[\]|#^]/.test(name)) return { status: 400, body: 'Give the object a name without [ ] | # or ^.' };
    data = OD.cleanDef(o);
    if (!data.singular) data.singular = name.replace(/s$/i, '') || name;
    if (!data.key) return { status: 400, body: 'Give the object a name with some letters or numbers in it.' };
    // A name a later version made built-in (Movies, Books) stays usable by the object that already had it.
    let had = null; if (cur) try { had = { key: JSON.parse(cur.data).key, name: cur.name }; } catch {}
    const kept = had && had.key === data.key && OD.keyOf(had.name) === OD.keyOf(name);
    if (!kept && (OD.RESERVED.has(data.key) || OD.RESERVED.has(OD.keyOf(name)))) return { status: 400, body: `${name} is already a built-in object. Pick another name.` };
    for (const r of W.Q.byType.all('objdef')) {
      if (r.id === id) continue;
      let k = ''; try { k = JSON.parse(r.data).key; } catch {}
      if (k === data.key || r.name.toLowerCase() === name.toLowerCase()) return { status: 400, body: `There is already an object called ${r.name}.` };
    }
  } else {
    const dr = W.Q.getObject.get(String(o.def || ''));
    if (!dr || dr.type !== 'objdef') return { status: 400, body: 'That kind of object is not here any more.' };
    const def = OD.cleanDef(JSON.parse(dr.data));
    const v = OD.cleanValues(def, o.v), known = new Set(def.props.map(p => p.id));
    // Values of a property that was removed from the type stay hidden in the entry, so adding it back brings them back.
    if (cur) { try { for (const [k, x] of Object.entries(JSON.parse(cur.data).v || {})) if (!known.has(k) && /^[a-z0-9]{4,32}$/.test(k)) v[k] = x; } catch {} }
    const manual = def.title.mode === 'pattern' && def.title.override && o.manual === true;
    name = def.title.mode === 'pattern' && !manual ? OD.buildTitle(def, v, (tg, r) => refName(W, tg, r)) : '';
    name = (name || str(o.name, 200).replace(/\s+/g, ' ').trim()).slice(0, 200);
    if (!name) name = 'New ' + (def.singular || 'entry').toLowerCase();
    if (/[\[\]|#^]/.test(name)) return { status: 400, body: 'Give it a name without [ ] | # or ^.' };
    // Two entries never share a title, so [[links]] always find one.
    if (W.Q.sameName.get('custom', name, id)) { let i = 2; while (W.Q.sameName.get('custom', `${name} (${i})`, id)) i++; name = `${name} (${i})`; }
    // An entry's own copies of its template blocks; a save that does not send them keeps the ones it has.
    let bd = o.b;
    if (bd === undefined && cur) { try { bd = JSON.parse(cur.data).b; } catch {} }
    data = { def: dr.id, v, b: OD.cleanBlockData(bd), manual, files: strList(o.files, 500).map(f => cleanRel(f)).filter(Boolean), areas: areaIds(o.areas), fav: o.fav === true };
  }
  W.Q.putObject.run(id, type, name, JSON.stringify(data), cur ? cur.created : t, t);
  return { status: 200, body: objOut(W.Q.getObject.get(id)) };
}
// Notes (days, pages, atomic notes) are files under a path, so their areas live in one setting: { path: [area ids] }.
const NOTE_AREAS = 'pref:note-areas', NOTE_FAVS = 'pref:note-favs';
const readNoteFavs = W => readNoteAreas(W, NOTE_FAVS);
const readNoteAreas = (W, key = NOTE_AREAS) => { const r = W.Q.getMeta.get(key); try { const v = r ? JSON.parse(r.value) : null; return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };

// ---------- link previews ----------
// The server fetches a saved link's page for its title, description and picture, and keeps its own copy of
// the picture and the site icon. Only public web addresses are fetched: anything that resolves to this machine
// or your own network is refused (set CORTEXUI_LINK_PREVIEW_PRIVATE=true to allow it).
function linkUrl(v) {
  let u; try { u = new URL(String(v || '').trim()); } catch { return ''; }
  return (u.protocol === 'http:' || u.protocol === 'https:') && u.href.length <= 2000 ? u.href : '';
}
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128) || (a === 198 && (b === 18 || b === 19));
  }
  const x = ip.toLowerCase();
  const m = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); if (m) return privateIp(m[1]);
  return x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x) || x.startsWith('64:ff9b:') || x.startsWith('2001:db8');
}
function safeLookup(host, opts, cb) {
  dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    const ok = list.filter(a => LINK_PRIVATE || !privateIp(a.address));
    if (!ok.length) return cb(Object.assign(new Error('That address is on a private network'), { code: 'EPRIVATE' }));
    if (opts && opts.all) cb(null, ok); else cb(null, ok[0].address, ok[0].family);
  });
}
const UA = 'Mozilla/5.0 (compatible; CortexUILinkPreview/1.0)';
// GET a public http(s) address, following up to 5 redirects, reading at most max bytes.
function fetchPublic(href, { max = 1024 * 1024, accept = '*/*', hops = 5, deadline = Date.now() + 12000, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    let u; try { u = new URL(href); } catch { return reject(new Error('Bad link')); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return reject(new Error('Only web links can be previewed'));
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && !LINK_PRIVATE && privateIp(host)) return reject(new Error('That address is on a private network'));
    const left = deadline - Date.now(); if (left <= 0) return reject(new Error('Timed out'));
    const req = (u.protocol === 'https:' ? https : http).get(u, {
      lookup: safeLookup, timeout: left,
      headers: { 'user-agent': UA, accept, 'accept-language': 'en;q=0.9,*;q=0.5', 'accept-encoding': 'gzip, deflate, br', ...headers }
    }, res => {
      const code = res.statusCode;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        if (hops <= 0) return reject(new Error('Too many redirects'));
        let next; try { next = new URL(res.headers.location, u).href; } catch { return reject(new Error('Bad redirect')); }
        return fetchPublic(next, { max, accept, hops: hops - 1, deadline, headers }).then(resolve, reject);
      }
      if (code < 200 || code >= 300) { res.resume(); return reject(new Error(`The site answered ${code}`)); }
      const enc = String(res.headers['content-encoding'] || '').toLowerCase();
      const stream = enc === 'gzip' || enc === 'x-gzip' ? res.pipe(zlib.createGunzip()) : enc === 'deflate' ? res.pipe(zlib.createInflate()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res;
      const parts = []; let n = 0, done = false;
      const finish = () => { if (done) return; done = true; req.destroy(); resolve({ url: u.href, type: String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase(), charset: (String(res.headers['content-type'] || '').match(/charset=["']?([\w-]+)/i) || [])[1], data: Buffer.concat(parts) }); };
      stream.on('data', c => { n += c.length; parts.push(c); if (n >= max) finish(); });
      stream.on('end', finish);
      stream.on('error', e => (n ? finish() : reject(e)));
    });
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
  });
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', middot: '·', copy: '©', reg: '®', trade: '™', bull: '•', laquo: '«', raquo: '»', frac12: '½', frac14: '¼', frac34: '¾', frac13: '⅓', frac23: '⅔', frac18: '⅛', frac38: '⅜', frac58: '⅝', frac78: '⅞', frasl: '⁄', deg: '°', times: '×', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', aacute: 'á', acirc: 'â', ccedil: 'ç', iacute: 'í', ntilde: 'ñ', oacute: 'ó', ocirc: 'ô', uacute: 'ú', uuml: 'ü', ouml: 'ö', auml: 'ä', szlig: 'ß' };
const unent = s => s.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
  if (e[0] === '#') { const c = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(c); } catch { return m; } }
  return ENT[e.toLowerCase()] ?? m;
}).replace(/\s+/g, ' ').trim();
const attrs = tag => { const o = {}; for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) o[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? ''; return o; };
function readMeta(html, base) {
  const hi = html.search(/<\/head>/i), head = hi >= 0 ? html.slice(0, hi) : html.slice(0, 300000);
  const meta = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]), k = (a.property || a.name || a.itemprop || '').toLowerCase();
    if (k && a.content != null && !(k in meta)) meta[k] = unent(a.content);
  }
  const abs = v => { try { const u = new URL(v, base); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
  const icons = [];
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]), rel = (a.rel || '').toLowerCase();
    if (!a.href || !/\bicon\b|apple-touch-icon/.test(rel) || /mask-icon/.test(rel)) continue;
    const size = Math.max(0, ...String(a.sizes || '').split(/\s+/).map(x => parseInt(x, 10) || 0));
    // A crisp icon of about 32 to 64 pixels is best; apple-touch-icons are big but always square and opaque.
    const score = (/svg/.test(a.type || a.href) ? 90 : 0) + (size ? 100 - Math.abs(Math.min(size, 180) - 64) : rel.includes('apple') ? 60 : 50);
    icons.push({ href: abs(unent(a.href)), score });
  }
  icons.sort((x, y) => y.score - x.score);
  const t = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return {
    title: meta['og:title'] || meta['twitter:title'] || (t ? unent(t[1]) : '') || meta['title'] || '',
    description: meta['og:description'] || meta['twitter:description'] || meta['description'] || '',
    site: meta['og:site_name'] || meta['application-name'] || '',
    image: abs(meta['og:image:secure_url'] || meta['og:image'] || meta['og:image:url'] || meta['twitter:image'] || meta['twitter:image:src'] || meta['image'] || ''),
    icons: icons.map(i => i.href).filter(Boolean)
  };
}
const IMG_EXT = { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif', 'image/svg+xml': '.svg', 'image/x-icon': '.ico', 'image/vnd.microsoft.icon': '.ico', 'image/ico': '.ico' };
function sniffImg(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return '.jpg';
  if (b[0] === 0x89 && b[1] === 0x50) return '.png';
  if (b.slice(0, 4).toString() === 'GIF8') return '.gif';
  if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') return '.webp';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return '.ico';
  if (/^\s*(<\?xml[^>]*>\s*)?<svg\b/i.test(b.slice(0, 300).toString())) return '.svg';
  return null;
}
// Downloads a picture into the workspace once; the same picture address is stored under the same name and reused.
async function keepImage(W, src, stem, max, dir = 'links', headers = {}) {
  if (!src) return '';
  const key = crypto.createHash('sha1').update(src).digest('hex').slice(0, 12);
  for (const ext of new Set(Object.values(IMG_EXT))) { const rel = `${ATT_DIR}/${dir}/${stem}-${key}${ext}`; if (W.Q.hasFile.get(rel)) return rel; }
  try {
    const r = await fetchPublic(src, { max: max + 1, accept: 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8', headers });
    if (!r.data.length || r.data.length > max) return '';
    const ext = sniffImg(r.data) || IMG_EXT[r.type];
    if (!ext) return '';
    const rel = cleanRel(`${ATT_DIR}/${dir}/${stem}-${key}${ext}`); if (!rel) return '';
    W.Q.putFile.run(rel, mimeOf(rel), r.data.length, r.data, Date.now());
    return rel;
  } catch { return ''; }
}
async function linkPreview(W, href) {
  const url = linkUrl(href); if (!url) throw Object.assign(new Error('That is not a web link'), { code: 400 });
  let page, info = { title: '', description: '', site: '', image: '', icons: [] };
  try {
    page = await fetchPublic(url, { max: 768 * 1024, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' });
  } catch (e) { throw Object.assign(new Error(e.code === 'EPRIVATE' || /private/.test(e.message) ? 'That address is on a private network, so CortexUI does not fetch it' : `Could not reach the page (${e.message})`), { code: 502 }); }
  const final = new URL(page.url);
  if (/^image\//.test(page.type)) info.image = page.url;
  else if (/html|xml/.test(page.type) || !page.type) {
    let cs = page.charset || (page.data.slice(0, 4096).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
    let html; try { html = new TextDecoder(cs.toLowerCase()).decode(page.data); } catch { html = page.data.toString('utf8'); }
    info = readMeta(html, page.url);
  }
  const host = final.hostname.replace(/^www\./, '');
  const stem = host.replace(/[^a-z0-9.-]/gi, '').slice(0, 60) || 'link';
  const [image, icon] = await Promise.all([
    keepImage(W, info.image, stem, 6 * 1024 * 1024),
    (async () => { for (const s of [...info.icons.slice(0, 3), new URL('/favicon.ico', final).href]) { const r = await keepImage(W, s, 'icon-' + stem, 512 * 1024); if (r) return r; } return ''; })()
  ]);
  if (image || icon) broadcast(W, fileEv(W));
  return { url: page.url.length <= 2000 ? page.url : url, title: info.title.slice(0, 300), description: info.description.slice(0, 2000), site: info.site.slice(0, 200) || host, image, icon };
}

// ---------- recipe import ----------
// Recipe sites describe their recipes for search engines as schema.org Recipe data (JSON-LD). CortexUI reads that:
// name, picture, servings, times, ingredients, steps (with their sections) and nutrition.
const plain = s => String(s ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ').split(/\n+/).map(x => unent(x).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
const typesOf = x => (Array.isArray(x?.['@type']) ? x['@type'] : [x?.['@type']]).map(t => String(t || '').replace(/^.*[/#]/, ''));
function findRecipe(x, depth = 0) {
  if (!x || typeof x !== 'object' || depth > 6) return null;
  if (Array.isArray(x)) { for (const y of x) { const r = findRecipe(y, depth + 1); if (r) return r; } return null; }
  if (typesOf(x).includes('Recipe')) return x;
  for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item', 'hasPart']) { const r = findRecipe(x[k], depth + 1); if (r) return r; }
  return null;
}
function recipeJson(html) {
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; const raw = m[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/^\s*\/\/.*$/gm, '');
    try { j = JSON.parse(raw); } catch { try { j = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; } }
    const r = findRecipe(j); if (r) return r;
  }
  return null;
}
// "PT1H30M" (or "P0DT1H30M", or "90 minutes") in minutes.
function minutes(v) {
  if (typeof v === 'number') return v > 0 ? Math.round(v) : null;
  const s = String(v || '').trim(); if (!s) return null;
  const m = s.match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (m) { const t = (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) + (+m[4] || 0) / 60; return t > 0 ? Math.round(t) : null; }
  const h = s.match(/(\d+(?:\.\d+)?)\s*h/i), mi = s.match(/(\d+)\s*m/i);
  if (h || mi) return Math.round((h ? +h[1] * 60 : 0) + (mi ? +mi[1] : 0)) || null;
  return /^\d+$/.test(s) ? +s || null : null;
}
const firstText = v => { const a = Array.isArray(v) ? v : [v]; for (const x of a) { const t = typeof x === 'string' ? x : x?.name || x?.text || ''; if (String(t).trim()) return plain(t); } return ''; };
function recipeImage(v) {
  const l = (Array.isArray(v) ? v : [v]).map(x => (typeof x === 'string' ? { url: x } : x && typeof x === 'object' ? { url: x.url || x.contentUrl || x['@id'], w: +x.width || 0, h: +x.height || 0 } : null)).filter(x => x && typeof x.url === 'string');
  // The biggest picture that is not taller than it is wide; else the first one.
  const wide = l.filter(x => x.w && x.h && x.w >= x.h).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  return (wide || l[0])?.url || '';
}
function recipeYield(v) {
  const l = (Array.isArray(v) ? v : [v]).map(x => String(x ?? '').trim()).filter(Boolean);
  let servings = null, text = '';
  for (const s of l) {
    const n = s.match(/(\d+(?:\.\d+)?)/); if (n && servings == null) servings = +n[1];
    const rest = s.replace(/(\d+(?:\.\d+)?)(\s*(-|to)\s*\d+)?/, '').replace(/\b(servings?|serves|portions?|people|persons?|makes|yield[s]?|about)\b|[:()]/gi, '').trim();
    if (rest && !text && n) text = s.replace(/^(makes|yields?|serves)\s*:?\s*/i, '').slice(0, 100);
  }
  return { servings: servings > 0 && servings < 10000 ? servings : null, yieldText: text };
}
function recipeSteps(v, out = []) {
  if (out.length > 300 || v == null) return out;
  if (typeof v === 'string') { for (const l of plain(v).split(/\n+/)) { const t = l.replace(/^\s*(\d+[.)]|step\s*\d+[:.]?)\s+/i, '').trim(); if (t) out.push({ t }); } return out; }
  if (Array.isArray(v)) { for (const x of v) recipeSteps(x, out); return out; }
  if (typeof v === 'object') {
    const ty = typesOf(v);
    if (ty.includes('HowToSection') || (Array.isArray(v.itemListElement) && !v.text)) {
      if (v.name) out.push({ h: plain(v.name) });
      return recipeSteps(v.itemListElement, out);
    }
    const t = plain(v.text || v.description || v.name || '').replace(/\n+/g, ' ');
    if (t) out.push({ t });
  }
  return out;
}
const NUT_KEYS = { calories: 'calories', proteinContent: 'protein', carbohydrateContent: 'carbs', fatContent: 'fat', saturatedFatContent: 'satFat', fiberContent: 'fiber', sugarContent: 'sugar', sodiumContent: 'sodium', cholesterolContent: 'cholesterol' };
function recipeNutrition(n) {
  const out = { basis: 'serving' };
  if (!n || typeof n !== 'object') return out;
  for (const [k, to] of Object.entries(NUT_KEYS)) {
    const s = String(n[k] ?? '').replace(',', '.'), m = s.match(/(\d+(?:\.\d+)?)\s*([a-zµμ]*)/i); if (!m) continue;
    let v = +m[1]; const u = m[2].toLowerCase();
    if (to === 'calories') { if (u === 'kj') v /= 4.184; }
    else if (to === 'sodium' || to === 'cholesterol') { if (u === 'g') v *= 1000; else if (u === 'mcg' || u === 'µg' || u === 'μg') v /= 1000; }
    else if (u === 'mg') v /= 1000;
    if (Number.isFinite(v)) out[to] = Math.round(v * 10) / 10;
  }
  return out;
}
async function recipeImport(W, href) {
  const url = linkUrl(href); if (!url) throw Object.assign(new Error('That is not a web link'), { code: 400 });
  let page;
  try { page = await fetchPublic(url, { max: 4 * 1024 * 1024, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' }); }
  catch (e) { throw Object.assign(new Error(/private/.test(e.message) ? 'That address is on a private network, so CortexUI does not fetch it' : `Could not reach the page (${e.message})`), { code: 502 }); }
  const cs = page.charset || (page.data.slice(0, 4096).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
  let html; try { html = new TextDecoder(cs.toLowerCase()).decode(page.data); } catch { html = page.data.toString('utf8'); }
  const meta = readMeta(html, page.url), r = recipeJson(html), final = new URL(page.url);
  const host = final.hostname.replace(/^www\./, ''), stem = host.replace(/[^a-z0-9.-]/gi, '').slice(0, 60) || 'recipe';
  const out = { found: !!r, url: page.url.length <= 2000 ? page.url : url, site: (meta.site || host).slice(0, 200), name: '', description: '', photo: '' };
  let img = meta.image;
  if (r) {
    const y = recipeYield(r.recipeYield ?? r.yield);
    const ings = (Array.isArray(r.recipeIngredient) ? r.recipeIngredient : Array.isArray(r.ingredients) ? r.ingredients : typeof r.recipeIngredient === 'string' ? r.recipeIngredient.split(/\n+/) : [])
      .map(x => plain(typeof x === 'string' ? x : x?.text || x?.name || '').replace(/\n+/g, ' ')).filter(Boolean).slice(0, 500).map(t => ({ t }));
    const kw = Array.isArray(r.keywords) ? r.keywords : String(r.keywords || '').split(',');
    Object.assign(out, {
      name: firstText(r.name), description: firstText(r.description), author: firstText(r.author),
      servings: y.servings, yieldText: y.yieldText, prep: minutes(r.prepTime), cook: minutes(r.cookTime), total: minutes(r.totalTime),
      category: firstText(r.recipeCategory), cuisine: firstText(r.recipeCuisine),
      tags: [...new Set(kw.map(k => plain(k)).filter(k => k && k.length <= 40))].slice(0, 12),
      ingredients: ings, steps: recipeSteps(r.recipeInstructions).slice(0, 300), nutrition: recipeNutrition(r.nutrition)
    });
    img = recipeImage(r.image) || img;
    try { if (img) img = new URL(img, page.url).href; } catch { img = ''; }
  }
  if (!out.name) out.name = meta.title || host;
  if (!out.description) out.description = meta.description || '';
  out.photo = await keepImage(W, img, stem, 8 * 1024 * 1024, 'recipes');
  if (out.photo) broadcast(W, fileEv(W));
  return out;
}

// ---------- movies (lookup by name, or by a web address; see movies.js) ----------
const MOVIES = require('./movies')({ fetchPublic, keepImage, readMeta, plain, typesOf, minutes, firstText, getMeta: RQ.getMeta, setMeta: RQ.setMeta, env, version: require('./package.json').version, linkUrl });

// ---------- books (lookup by title, author or ISBN, or by a web address; see books.js) ----------
const BOOKS = require('./books')({ fetchPublic, keepImage, readMeta, plain, typesOf, firstText, env, version: require('./package.json').version, linkUrl });

// ---------- API ----------
// ---------- AI: API tokens, the MCP connector (/mcp), Settings → AI and the test console (see ai/) ----------
const AI = require('./ai')({
  REG, REG_META: RQ.getMeta, REG_SET: RQ.setMeta, env, version: require('./package.json').version,
  space, firstSpaceId: () => spaceFor(new URL('http://x/')).id, workspaces: () => RQ.list.all(), wsNameOf: id => RQ.get.get(id)?.name || '(deleted workspace)',
  sseClients: () => clients.keys(), readJson, readBody, send, loginWait, loginMiss, ipOf,
  now, broadcast, CLEAN, putCustom, cleanRel, LISTS, OD, objOut
});

async function api(req, res, url) {
  const p = url.searchParams.get('path');
  const route = req.method + ' ' + url.pathname;
  const W = spaceFor(url);
  if (url.pathname === '/api/ai' || url.pathname.startsWith('/api/ai/')) { if ((await AI.api(req, res, url, W)) !== false) return; }

  if (route === 'GET /api/notes') {
    return send(res, 200, { notes: W.Q.allNotes.all(), ...fileEv(W), objects: W.Q.allObjects.all().map(objOut) });
  }
  if (route === 'GET /api/note') {
    const k = cleanRel(p); if (!k) return send(res, 400, 'Bad path');
    const r = W.Q.getNote.get(k); return r ? send(res, 200, r) : send(res, 404, 'Not found');
  }
  if (route === 'PUT /api/note') {
    const k = cleanRel(p); if (!k) return send(res, 400, 'Bad path');
    const { body, base } = await readJson(req);
    if (typeof body !== 'string') return send(res, 400, 'Missing body');
    const cur = W.Q.getNote.get(k);
    // Refuse to overwrite a version the client has not seen (edited in another tab or on another device).
    if (cur && typeof base === 'number' && cur.mtime > base && cur.body !== body) return send(res, 409, cur);
    const t = now();
    W.Q.putNote.run(k, body, t, t);
    broadcast(W, { paths: [k] });
    return send(res, 200, { mtime: t });
  }
  if (route === 'DELETE /api/note') {
    const k = cleanRel(p); if (!k) return send(res, 400, 'Bad path');
    const cur = W.Q.getNote.get(k); if (!cur) return send(res, 404, 'Not found');
    // Deleted notes are kept in the trash table rather than disappearing.
    W.tx(() => { W.Q.toTrash.run('note', cur.path, cur.body, Date.now()); W.Q.delNote.run(k); });
    broadcast(W, { paths: [k] });
    return send(res, 200, { ok: true });
  }
  if (route === 'POST /api/rename') {
    const { from, to } = await readJson(req);
    const a = cleanRel(from), b = cleanRel(to);
    if (!a || !b) return send(res, 400, 'Bad path');
    if (!W.Q.getNote.get(a)) return send(res, 404, 'Not found');
    if (a.toLowerCase() !== b.toLowerCase() && W.Q.getNote.get(b)) return send(res, 409, 'A note with that name already exists');
    const t = now();
    W.Q.renameNote.run(b, t, a);
    // The areas a note is filed under go with it.
    const na = readNoteAreas(W);
    if (na[a]) { na[b] = na[a]; delete na[a]; W.Q.setMeta.run(NOTE_AREAS, JSON.stringify(na)); broadcast(W, { prefs: ['note-areas'] }); }
    const nf = readNoteFavs(W);
    if (nf[a]) { nf[b] = nf[a]; delete nf[a]; W.Q.setMeta.run(NOTE_FAVS, JSON.stringify(nf)); broadcast(W, { prefs: ['note-favs'] }); }
    broadcast(W, { paths: [a, b] });
    return send(res, 200, { mtime: t });
  }
  if (route === 'POST /api/upload') {
    const name = path.basename(String(url.searchParams.get('name') || 'pasted.png')).replace(/[\\/:*?"<>|#^\[\]]/g, '-').replace(/^\.+/, '');
    const ext = /^\.[a-z0-9]{1,10}$/i.test(path.extname(name)) ? path.extname(name).toLowerCase() : '';
    const stem = (ext ? name.slice(0, -ext.length) : name).trim() || 'file';
    const rel = cleanRel(uniqueFile(W, `${ATT_DIR}/${stem}${ext}`)); if (!rel) return send(res, 400, 'Bad name');
    const data = await readBody(req, MAX_UPLOAD), t = Date.now();
    W.Q.putFile.run(rel, mimeOf(rel), data.length, data, t);
    broadcast(W, fileEv(W));
    return send(res, 200, { path: rel, mime: mimeOf(rel), size: data.length, created: t });
  }
  if (route === 'DELETE /api/file') {
    const k = cleanRel(p); if (!k || !W.Q.hasFile.get(k)) return send(res, 404, 'Not found');
    W.Q.delFile.run(k);
    broadcast(W, fileEv(W));
    return send(res, 200, { ok: true });
  }
  if (route === 'POST /api/photo-from-url') {
    // Contact exports link photos instead of including them. CortexUI keeps its own copy, so it never depends on the link.
    // Only hosts that serve contact photos are allowed, so this cannot be used to reach arbitrary addresses.
    const { url: src, name } = await readJson(req);
    let u; try { u = new URL(String(src)); } catch { return send(res, 400, 'Bad link'); }
    if (u.protocol !== 'https:' || !PHOTO_HOSTS.some(h => u.hostname === h || u.hostname.endsWith('.' + h))) return send(res, 400, 'Photos can only be fetched from known contact photo hosts');
    if (/googleusercontent\.com$/.test(u.hostname) && !/=s\d+/.test(u.pathname)) u.pathname += '=s600'; // ask Google for a usable size
    const r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!r || !r.ok) return send(res, 502, 'Could not download the photo');
    const type = (r.headers.get('content-type') || '').split(';')[0];
    const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }[type];
    if (!ext) return send(res, 415, 'That link is not a picture');
    const data = Buffer.from(await r.arrayBuffer());
    if (data.length > MAX_UPLOAD) return send(res, 413, 'Too large');
    const stem = String(name || 'photo').replace(/[\\/:*?"<>|#^\[\]]/g, '').trim().replace(/\s+/g, '-').slice(0, 80) || 'photo';
    const rel = cleanRel(uniqueFile(W, `${ATT_DIR}/${stem}${ext}`)); if (!rel) return send(res, 400, 'Bad name');
    W.Q.putFile.run(rel, mimeOf(rel), data.length, data, Date.now());
    broadcast(W, fileEv(W));
    return send(res, 200, { path: rel });
  }
  if (route === 'POST /api/image-from-url') {
    // A picture in text pasted from a web page: CortexUI keeps its own copy, like a pasted picture file.
    // Public web addresses only (the same rules as link previews); the browser cannot fetch other sites itself.
    const { url: src } = await readJson(req);
    const href = linkUrl(src); if (!href) return send(res, 400, 'That is not a web link');
    let r; try { r = await fetchPublic(href, { max: MAX_UPLOAD + 1, accept: 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8', deadline: Date.now() + 20000 }); }
    catch (e) { return send(res, 502, /private/.test(e.message) ? 'That address is on a private network' : 'Could not download the picture'); }
    if (!r.data.length || r.data.length > MAX_UPLOAD) return send(res, 413, 'Too large');
    const ext = sniffImg(r.data) || IMG_EXT[r.type]; if (!ext) return send(res, 415, 'That link is not a picture');
    const base = decodeURIComponent(new URL(r.url).pathname.split('/').pop() || '').replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[\\/:*?"<>|#^\[\]]/g, '-').trim().slice(0, 80);
    const stem = base && !/^(image|img|file|download)$/i.test(base) ? base : `Pasted image ${new Date().toISOString().slice(0, 10)} ${crypto.randomBytes(3).toString('hex')}`;
    const rel = cleanRel(uniqueFile(W, `${ATT_DIR}/${stem}${ext}`)); if (!rel) return send(res, 400, 'Bad name');
    const t = Date.now();
    W.Q.putFile.run(rel, mimeOf(rel), r.data.length, r.data, t);
    broadcast(W, fileEv(W));
    return send(res, 200, { path: rel, mime: mimeOf(rel), size: r.data.length, created: t });
  }
  if (route === 'POST /api/link-preview') {
    const { url: href } = await readJson(req);
    return send(res, 200, await linkPreview(W, href));
  }
  if (route === 'POST /api/recipe-import') {
    const { url: href } = await readJson(req);
    return send(res, 200, await recipeImport(W, href));
  }
  if (route === 'GET /api/book-lookup') return send(res, 200, BOOKS.status());
  if (route === 'POST /api/book-search') {
    const { q } = await readJson(req);
    return send(res, 200, await BOOKS.search(String(q || '').slice(0, 200)));
  }
  if (route === 'POST /api/book-import') {
    const { ref, url: href } = await readJson(req);
    const out = await BOOKS.details(W, { ref: String(ref || '').slice(0, 400), url: String(href || '').slice(0, 2000) });
    if (out.cover) broadcast(W, fileEv(W));
    return send(res, 200, out);
  }
  if (route === 'GET /api/movie-lookup') return send(res, 200, MOVIES.status());
  if (route === 'PUT /api/movie-lookup') return send(res, 200, await MOVIES.setKey((await readJson(req)).tmdbKey));
  if (route === 'POST /api/movie-search') {
    const { q } = await readJson(req);
    return send(res, 200, await MOVIES.search(String(q || '').slice(0, 200)));
  }
  if (route === 'POST /api/movie-import') {
    const { ref, url: href } = await readJson(req);
    const out = await MOVIES.details(W, { ref: String(ref || '').slice(0, 400), url: String(href || '').slice(0, 2000) });
    if (out.poster || out.backdrop) broadcast(W, fileEv(W));
    return send(res, 200, out);
  }
  if (route === 'PUT /api/object') {
    const o = await readJson(req);
    const type = String(o.type || '');
    if (!OBJECT_TYPES.has(type)) return send(res, 400, 'Unknown object type');
    if (type === 'objdef' || type === 'custom') {
      const r = putCustom(W, o);
      if (r.status !== 200) return send(res, r.status, r.body);
      broadcast(W, { objects: [r.body.id] });
      return send(res, 200, r.body);
    }
    const name = str(o.name, 200).trim();
    if (!name || /[\[\]|#^]/.test(name)) return send(res, 400, 'Give it a name without [ ] | # or ^.');
    const id = typeof o.id === 'string' && /^[a-z0-9]{6,32}$/.test(o.id) ? o.id : crypto.randomBytes(8).toString('hex');
    const cur = W.Q.getObject.get(id);
    if (cur && cur.type !== type) return send(res, 400, 'Type mismatch');
    if (cur && typeof o.base === 'number' && cur.mtime > o.base) return send(res, 409, objOut(cur));
    const t = now();
    W.Q.putObject.run(id, type, name, JSON.stringify(CLEAN[type](o)), cur ? cur.created : t, t);
    const out = objOut(W.Q.getObject.get(id));
    broadcast(W, { objects: [id] });
    return send(res, 200, out);
  }
  // Log one day of a tracker: { id, date, set } replaces that day's number (null clears it), { id, date, add } adds to it.
  // Done here, in one step, so quick taps from two windows never overwrite each other.
  if (route === 'POST /api/tracker-log') {
    const b = await readJson(req), cur = W.Q.getObject.get(String(b.id || ''));
    if (!cur || cur.type !== 'tracker') return send(res, 404, 'Not found');
    const day = date(b.date); if (!day) return send(res, 400, 'Bad date');
    const o = JSON.parse(cur.data), log = o.log || (o.log = {});
    if (b.add !== undefined) { const a = num(b.add); if (a == null) return send(res, 400, 'Bad number'); const v = Math.round(((log[day] || 0) + a) * 1e6) / 1e6; if (v === 0 && o.kind !== 'measure') delete log[day]; else log[day] = v; }
    else if (b.set === null) delete log[day];
    else if (b.set !== undefined) { const v = num(b.set); if (v == null) return send(res, 400, 'Bad number'); log[day] = v; }
    if (typeof b.memo === 'string') { o.memo = o.memo || {}; if (b.memo.trim()) o.memo[day] = b.memo.slice(0, 500); else delete o.memo[day]; }
    W.Q.putObject.run(cur.id, 'tracker', cur.name, JSON.stringify(CLEAN.tracker(o)), cur.created, now());
    broadcast(W, { objects: [cur.id] });
    return send(res, 200, objOut(W.Q.getObject.get(cur.id)));
  }
  // Change a list: { id, ops: [{ op: 'check', iid, done }, …] }, applied in one step on the latest copy,
  // so two phones checking things off in the same store never undo each other.
  if (route === 'POST /api/list-op') {
    const b = await readJson(req), cur = W.Q.getObject.get(String(b.id || ''));
    if (!cur || cur.type !== 'list') return send(res, 404, 'Not found');
    if (!Array.isArray(b.ops) || !b.ops.length || b.ops.length > 500) return send(res, 400, 'Bad change');
    const o = CLEAN.list(JSON.parse(cur.data)), t = Date.now();
    for (const op of b.ops) LISTS.apply(o, op, t);
    W.Q.putObject.run(cur.id, 'list', cur.name, JSON.stringify(CLEAN.list(o)), cur.created, now());
    broadcast(W, { objects: [cur.id] });
    return send(res, 200, objOut(W.Q.getObject.get(cur.id)));
  }
  // File something under areas, or take it out: { id } for an object or { path } for a note, with add and remove lists
  // of area ids. Done here on the latest copy, so it never undoes a change made at the same time elsewhere.
  if (route === 'POST /api/areas') {
    const b = await readJson(req), add = areaIds(b.add), remove = new Set(areaIds(b.remove));
    const merge = l => [...new Set([...(l || []).filter(x => !remove.has(x)), ...add])].slice(0, 50);
    if (typeof b.id === 'string' && b.id) {
      const cur = W.Q.getObject.get(b.id); if (!cur) return send(res, 404, 'Not found');
      const o = JSON.parse(cur.data); o.areas = merge(o.areas);
      W.Q.putObject.run(cur.id, cur.type, cur.name, JSON.stringify(CLEAN[cur.type](o)), cur.created, now());
      broadcast(W, { objects: [cur.id] });
      return send(res, 200, objOut(W.Q.getObject.get(cur.id)));
    }
    const k = cleanRel(b.path); if (!k) return send(res, 400, 'Bad path');
    const na = readNoteAreas(W), l = merge(na[k]);
    if (l.length) na[k] = l; else delete na[k];
    const json = JSON.stringify(na); if (json.length > 2 * 1024 * 1024) return send(res, 413, 'Too large');
    W.Q.setMeta.run(NOTE_AREAS, json);
    broadcast(W, { prefs: ['note-areas'] });
    return send(res, 200, { path: k, areas: l });
  }
  // Mark something a favorite, or not: { id, fav } for an object, { path, fav } for a note (kept in note-favs).
  if (route === 'POST /api/fav') {
    const b = await readJson(req), fav = b.fav === true;
    if (typeof b.id === 'string' && b.id) {
      const cur = W.Q.getObject.get(b.id); if (!cur) return send(res, 404, 'Not found');
      const o = JSON.parse(cur.data); o.fav = fav;
      W.Q.putObject.run(cur.id, cur.type, cur.name, JSON.stringify(CLEAN[cur.type](o)), cur.created, now());
      broadcast(W, { objects: [cur.id] });
      return send(res, 200, objOut(W.Q.getObject.get(cur.id)));
    }
    const k = cleanRel(b.path); if (!k) return send(res, 400, 'Bad path');
    const nf = readNoteFavs(W);
    if (fav) nf[k] = Date.now(); else delete nf[k];
    const json = JSON.stringify(nf); if (json.length > 2 * 1024 * 1024) return send(res, 413, 'Too large');
    W.Q.setMeta.run(NOTE_FAVS, json);
    broadcast(W, { prefs: ['note-favs'] });
    return send(res, 200, { path: k, fav });
  }
  if (route === 'DELETE /api/object') {
    const id = url.searchParams.get('id'), cur = id && W.Q.getObject.get(id);
    if (!cur) return send(res, 404, 'Not found');
    if (cur.type === 'objdef') { const n = entriesOf(W, id).length; if (n) return send(res, 400, `Delete its ${n} entr${n === 1 ? 'y' : 'ies'} first.`); }
    W.tx(() => { W.Q.toTrash.run(cur.type, cur.name, JSON.stringify(objOut(cur)), Date.now()); W.Q.delObject.run(id); });
    broadcast(W, { gone: [id] });
    return send(res, 200, { ok: true });
  }
  if (route === 'GET /api/object') {
    const r = W.Q.getObject.get(url.searchParams.get('id') || '');
    return r ? send(res, 200, objOut(r)) : send(res, 404, 'Not found');
  }
  // Small per-workspace settings, such as saved views on the Tasks page. ?key= names the setting.
  if (route === 'GET /api/prefs' || route === 'PUT /api/prefs') {
    const key = url.searchParams.get('key') || '';
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(key)) return send(res, 400, 'Bad key');
    if (req.method === 'GET') { const r = W.Q.getMeta.get('pref:' + key); return send(res, 200, { value: r ? JSON.parse(r.value) : null }); }
    const v = await readJson(req), json = JSON.stringify(v ?? null);
    if (json.length > 256 * 1024) return send(res, 413, 'Too large');
    W.Q.setMeta.run('pref:' + key, json);
    broadcast(W, { prefs: [key] });
    return send(res, 200, { ok: true });
  }
  if (route === 'GET /api/backup') {
    // A consistent copy of the whole database, made while CortexUI keeps running.
    const tmp = path.join(os.tmpdir(), `cortexui-backup-${crypto.randomBytes(4).toString('hex')}.db`);
    W.db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const st = await fsp.stat(tmp);
    res.writeHead(200, { 'content-type': 'application/vnd.sqlite3', 'content-length': st.size, 'cache-control': 'no-store',
      'content-disposition': `attachment; filename="cortexui-${W.id}-${new Date().toISOString().slice(0, 10)}.db"` });
    const s = fs.createReadStream(tmp); s.pipe(res);
    s.on('close', () => fsp.unlink(tmp).catch(() => {}));
    return;
  }
  if (route === 'GET /api/workspaces') return send(res, 200, { workspaces: RQ.list.all(), current: W.id });
  if (route === 'POST /api/workspaces') {
    const { name } = await readJson(req), n = wsName(name);
    if (!n) return send(res, 400, 'Give the workspace a name.');
    if (RQ.byName.get(n)) return send(res, 409, 'There is already a workspace with that name.');
    const N = createSpace(n);
    return send(res, 200, RQ.get.get(N.id));
  }
  if (route === 'PATCH /api/workspaces') {
    const { id, name } = await readJson(req), n = wsName(name);
    if (!RQ.get.get(String(id))) return send(res, 404, 'Not found');
    if (!n) return send(res, 400, 'Give the workspace a name.');
    const other = RQ.byName.get(n);
    if (other && other.id !== id) return send(res, 409, 'There is already a workspace with that name.');
    RQ.rename.run(n, id);
    return send(res, 200, RQ.get.get(id));
  }
  if (route === 'GET /api/account') return send(res, 200, { user: currentUser(), auth: authRequired(), inApp: !!creds });
  if (route === 'GET /api/settings') return send(res, 200, appSettings());
  if (route === 'PUT /api/settings') {
    const body = await readJson(req), next = { ...appSettings(), ...cleanSettings(body) };
    if (body && body.accent === null) delete next.accent; // back to the default colour
    RQ.setMeta.run('settings', JSON.stringify(next));
    const msg = `data: ${JSON.stringify({ settings: true })}\n\n`;
    for (const r of clients.keys()) r.write(msg);
    return send(res, 200, next);
  }
  if (route === 'GET /api/activity') {
    // Rows saved between from and to (ms), so the page can ask for a day in its own time zone.
    const from = Number(url.searchParams.get('from')), to = Number(url.searchParams.get('to'));
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from || to - from > 3 * DAY) return send(res, 400, 'Give from and to.');
    const rows = W.Q.actRange.all(Math.floor(from / ACT_SLOT), Math.floor(to / ACT_SLOT));
    return send(res, 200, rows.map(r => ({ kind: r.kind, ref: r.ref, first: r.first * ACT_SLOT, last: (r.last + 1) * ACT_SLOT })));
  }
  if (route === 'POST /api/account') {
    const { current, user, password } = await readJson(req);
    if (authRequired() && !checkCreds(currentUser(), String(current || ''))) return send(res, 403, 'Your current password is not right.');
    const u = String(user || '').trim();
    if (!u || u.length > 64 || u.includes(':') || /[\x00-\x1f\x7f]/.test(u)) return send(res, 400, 'Choose a username of up to 64 characters, without a colon.');
    const pw = password ? String(password) : (authRequired() ? String(current || '') : '');
    if (!pw) return send(res, 400, 'Choose a password.');
    if (password && (pw.length < 8 || pw.length > 200)) return send(res, 400, 'Use a password of at least 8 characters.');
    const salt = crypto.randomBytes(16).toString('hex');
    creds = { user: u, salt, hash: scrypt(pw, salt).toString('hex'), changed: new Date().toISOString() };
    await saveCreds(); okCache.clear(); RQ.delSessions.run();
    console.log(`Sign-in details changed in the app (user "${u}")`);
    // Every other browser and device is signed out; this one stays signed in.
    return send(res, 200, { ok: true, user: u }, { 'set-cookie': startSession(req, u, true) });
  }
  if (route === 'GET /api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.write('retry: 3000\n\n');
    clients.set(res, W.id);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(ping); clients.delete(res); });
    return;
  }
  return send(res, 404, 'Unknown API route');
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/healthz') return send(res, 200, 'ok');
    // What a browser needs to install CortexUI as an app is public: browsers fetch the manifest and icons without
    // signing in. These files hold nothing of yours.
    if ((req.method === 'GET' || req.method === 'HEAD') && PUBLIC_FILES.test(url.pathname))
      return serveStatic(res, path.join(PUB, url.pathname.slice(1)), { 'cache-control': 'no-cache', 'content-security-policy': PAGE_CSP, 'referrer-policy': 'no-referrer' });
    // The sign-in page, and signing in and out.
    if ((req.method === 'GET' || req.method === 'HEAD') && LOGIN_FILES.test(url.pathname)) {
      if (/^\/login(\.html)?$/.test(url.pathname) && (!authRequired() || sessionOf(req))) return send(res, 302, '', { location: upTo(url.pathname, './') });
      const f = /^\/login(\.html)?$/.test(url.pathname) ? 'login.html' : url.pathname.slice(1);
      return serveStatic(res, path.join(PUB, f), { 'cache-control': 'no-cache', 'content-security-policy': PAGE_CSP, 'referrer-policy': 'no-referrer' }, req);
    }
    if (req.method === 'GET' && url.pathname === '/api/theme') return send(res, 200, { accent: appSettings().accent || null, auth: authRequired() });
    if (req.method === 'POST' && url.pathname === '/api/login') {
      const wait = loginWait(req);
      if (wait) return send(res, 429, `Too many tries. Wait ${wait > 90 ? Math.ceil(wait / 60) + ' minutes' : wait + ' seconds'} and try again.`, { 'retry-after': String(wait) });
      const { user, password, remember } = await readJson(req);
      if (!authRequired()) return send(res, 200, { ok: true });
      if (!checkCreds(String(user || '').trim(), String(password || ''))) {
        loginMiss(req); await sleep(400 + Math.random() * 300);
        return send(res, 403, 'That username and password do not match.');
      }
      misses.delete(ipOf(req));
      return send(res, 200, { ok: true }, { 'set-cookie': startSession(req, currentUser(), !!remember) });
    }
    if (req.method === 'POST' && url.pathname === '/api/logout') {
      const tok = cookies(req)[SID]; if (tok) RQ.delSession.run(sha(tok));
      return send(res, 200, { ok: true }, { 'set-cookie': endCookie(req) });
    }
    // The MCP connector signs in with its own API tokens (Settings → AI), never with the password or a session.
    if (url.pathname === '/mcp') return await AI.handleMcp(req, res);
    // AI apps sign in with OAuth: discovery, token and registration answer without a CortexUI session.
    if ((url.pathname.startsWith('/.well-known/') || url.pathname.startsWith('/oauth/')) && await AI.oauthPublic(req, res, url)) return;
    if (!authed(req)) {
      // A browser opening a page goes to the sign-in page; it comes back here afterwards.
      const nav = (req.method === 'GET' || req.method === 'HEAD') && !url.pathname.startsWith('/api/') && (req.headers['sec-fetch-mode'] === 'navigate' || /text\/html/.test(req.headers.accept || ''));
      if (nav) return send(res, 302, '', { location: upTo(url.pathname, 'login') + (url.pathname === '/' && !url.search ? '' : '?next=' + encodeURIComponent(url.pathname + url.search)) });
      // Browsers get a plain 401 (no sign-in box); other tools are told they can use Basic sign-in.
      return send(res, 401, 'Sign in required', isBrowser(req) ? {} : { 'www-authenticate': 'Basic realm="CortexUI", charset="UTF-8"' });
    }
    // The page where the owner allows an AI app to connect (signed in, like every page).
    if (url.pathname === '/oauth/authorize' && (req.method === 'GET' || req.method === 'POST')) return await AI.oauthAuthorize(req, res, url);
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    if (url.pathname.startsWith('/files/')) {
      const k = cleanRel(decodeURIComponent(url.pathname.slice(7)));
      const f = k && spaceFor(url).Q.getFile.get(k);
      if (!f) return send(res, 404, 'Not found');
      // Pictures, PDFs, audio, video and text open in the browser; anything else (zip, docx…) is downloaded.
      // ?download always downloads. Text is shown as plain text so a page can never run as part of CortexUI.
      const text = TEXT_EXT.has(path.extname(k).toLowerCase()), pdf = f.mime === 'application/pdf';
      const dl = url.searchParams.has('download') || !(VIEWABLE.test(f.mime) || text);
      const type = !dl && text ? 'text/plain; charset=utf-8' : dl ? 'application/octet-stream' : f.mime;
      const name = `filename*=UTF-8''${encodeURIComponent(path.basename(k))}`;
      res.writeHead(200, { 'content-type': type, 'content-length': f.size, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=300',
        // Browsers will not show a PDF inside a sandbox, so PDFs get a policy without one (it still blocks scripts and other requests).
        'content-security-policy': pdf && !dl ? "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; object-src 'self'" : "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; media-src 'self'; sandbox",
        'content-disposition': (dl ? 'attachment; ' : 'inline; ') + name });
      return res.end(req.method === 'HEAD' ? undefined : Buffer.from(f.data));
    }
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const abs = path.resolve(PUB, rel);
    if (!abs.startsWith(PUB + path.sep)) return send(res, 404, 'Not found');
    return serveStatic(res, abs, { 'cache-control': 'no-cache', 'content-security-policy': PAGE_CSP, 'referrer-policy': 'no-referrer' }, req);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, e.code >= 400 && e.code < 600 ? e.code : 500, e.code ? e.message : 'Server error');
  }
});

(async () => {
  await loadCreds();
  const W = spaceFor(new URL('http://x/'));
  await importFolder(W);
  await seed(W);
  if (creds) console.log(`Using the sign-in set in the app (user "${creds.user}"). Delete ${AUTH_FILE} to go back to CORTEXUI_USER/CORTEXUI_PASSWORD.`);
  server.listen(PORT, HOST, () => {
    const list = RQ.list.all().map(w => `${w.name} (${space(w.id).Q.noteCount.get().n} notes)`).join(', ');
    console.log(`CortexUI is running on http://${HOST}:${PORT}  (data: ${DATA}; workspaces: ${list})`);
    if (!authRequired()) console.log('No CORTEXUI_PASSWORD set: anyone who can reach this port can read and edit your notes.');
  });
})();
