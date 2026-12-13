// Builds public/vendor/thesaurus.json.gz from the WordNet 3.1 database (npm package wordnet-db).
// Only needed to refresh the data:  npm i --no-save wordnet-db && node tools/build-thesaurus.js node_modules/wordnet-db/dict
// Output: { s: [[pos, "word|word", "short meaning", "related|words"]], i: { word: [synset numbers] } }
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const dir = process.argv[2]; if (!dir) { console.error('usage: node tools/build-thesaurus.js <wordnet dict dir>'); process.exit(1); }
const POS = { noun: 'n', verb: 'v', adj: 'a', adv: 'r' };
const raw = new Map(); // "pos:offset" -> { pos, words, gloss, ptrs }
for (const [file, p] of Object.entries(POS)) {
  for (const line of fs.readFileSync(path.join(dir, 'data.' + file), 'utf8').split('\n')) {
    if (!line || line.startsWith('  ')) continue;
    const [head, gloss = ''] = line.split(' | ');
    const t = head.trim().split(' ');
    const off = t[0], n = parseInt(t[3], 16), words = [];
    for (let k = 0; k < n; k++) words.push(t[4 + 2 * k].replace(/\(.*\)$/, '').replace(/_/g, ' '));
    let j = 4 + 2 * n; const pc = +t[j++], ptrs = [];
    for (let k = 0; k < pc; k++, j += 4) ptrs.push([t[j], (t[j + 2] === 's' ? 'a' : t[j + 2]) + ':' + t[j + 1]]);
    let g = gloss.split(/;\s*"/)[0].replace(/\s+$/, '').trim();
    if (g.length > 90) g = g.slice(0, g.lastIndexOf(' ', 88)) + '…';
    raw.set(p + ':' + off, { pos: p, words: [...new Set(words)], gloss: g, ptrs });
  }
}
const keys = [...raw.keys()], num = new Map(keys.map((k, i) => [k, i]));
const s = [], idx = Object.create(null);
keys.forEach((k, i) => {
  const r = raw.get(k), rel = new Set();
  // Related words: "similar to" (adjectives), "see also", and the broader term when a meaning has few synonyms.
  for (const [sym, tgt] of r.ptrs) {
    const o = raw.get(tgt); if (!o) continue;
    if (sym === '&' || sym === '^' || ((sym === '@' || sym === '@i') && r.words.length < 4)) o.words.slice(0, 4).forEach(w => rel.add(w));
  }
  r.words.forEach(w => rel.delete(w));
  s.push([r.pos, r.words.join('|'), r.gloss, [...rel].slice(0, 10).join('|')]);
});
// Each word's meanings, most common first (WordNet's index files list them in order of use).
for (const [file, p] of Object.entries(POS)) {
  for (const line of fs.readFileSync(path.join(dir, 'index.' + file), 'utf8').split('\n')) {
    if (!line || line.startsWith('  ')) continue;
    const t = line.trim().split(' '), w = t[0].replace(/_/g, ' '), sc = +t[2], pc = +t[3];
    const offs = t.slice(4 + pc + 2, 4 + pc + 2 + sc);
    for (const o of offs) { const n = num.get(p + ':' + o); if (n != null) (idx[w] ||= []).push(n); }
  }
}
const out = JSON.stringify({ v: 1, src: 'WordNet 3.1 (Princeton University)', s, i: idx });
const gz = zlib.gzipSync(out, { level: 9 });
const dest = path.join(__dirname, '..', 'public', 'vendor', 'thesaurus.json.gz');
fs.writeFileSync(dest, gz);
console.log(`${s.length} meanings, ${Object.keys(idx).length} words, ${(out.length / 1e6).toFixed(1)} MB → ${(gz.length / 1e6).toFixed(2)} MB gz`);
