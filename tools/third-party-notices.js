// Writes THIRD_PARTY_NOTICES.md: the license of every package bundled into public/vendor/editor.js and
// public/vendor/spell-worker.js (read from the esbuild metafiles that `npm run build` in editor/ leaves behind),
// plus the files that are vendored as they are.
'use strict';
const fs = require('fs'), path = require('path');
// The server's own dependencies (installed into the Docker image by npm ci --omit=dev), from package-lock.json.
// Exported so it can also run on its own: node -e "console.log(require('./tools/third-party-notices.js').serverNotices().join('\\n'))"
function serverNotices() {
  const root = path.join(__dirname, '..'), lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const out = ['## Server packages (installed into the Docker image)', ''];
  for (const [k, v] of Object.entries(lock.packages || {}).filter(([k, v]) => k && !v.dev).sort()) {
    const dir = path.join(root, k), lic = fs.existsSync(dir) && fs.readdirSync(dir).find(f => /^(licen[cs]e|copying)(\.|$)/i.test(f));
    out.push(`### ${k.replace(/^.*node_modules\//, '')} ${v.version}`, '', `License: ${v.license || 'see below'}.`, '');
    if (lic) out.push('```', fs.readFileSync(path.join(dir, lic), 'utf8').trim(), '```', '');
  }
  return out;
}
module.exports = { serverNotices };
if (require.main !== module) return;
const ED = path.join(__dirname, '..', 'editor'), NM = path.join(ED, 'node_modules');
const pkgs = new Map(); // name -> [bundle names]
for (const [meta, bundle] of [['.meta-editor.json', 'public/vendor/editor.js'], ['.meta-spell.json', 'public/vendor/spell-worker.js']]) {
  const inputs = Object.keys(JSON.parse(fs.readFileSync(path.join(ED, meta), 'utf8')).inputs);
  for (const i of inputs) {
    const m = i.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//); if (!m) continue;
    if (!pkgs.has(m[1])) pkgs.set(m[1], new Set());
    pkgs.get(m[1]).add(bundle);
  }
}
const out = ['# Third-party notices', '',
  'CortexUI is MIT licensed (see LICENSE). It ships the third-party software below. Each keeps its own license, reproduced here.', '',
  '## Vendored as is', '',
  '- **marked** 15.0.12, `public/vendor/marked.js`. MIT, Copyright (c) 2011-2025, Christopher Jeffrey. The notice is kept at the top of the file. https://github.com/markedjs/marked/blob/master/LICENSE.md',
  '- **DOMPurify** 3.2.6, `public/vendor/purify.js`. (c) Cure53 and other contributors, released under the Apache License 2.0 and the Mozilla Public License 2.0; CortexUI uses it under MPL 2.0 (https://www.mozilla.org/MPL/2.0/), unmodified. Source: https://github.com/cure53/DOMPurify',
  '- **en_US Hunspell dictionary** (SCOWL), `public/vendor/dict/`. License: `public/vendor/dict/LICENSE-en_US.txt`.',
  '- **WordNet 3.1** thesaurus data, `public/vendor/thesaurus.json.gz`. License: `public/vendor/LICENSE-wordnet.txt`.',
  '- **Inter, Literata, JetBrains Mono** fonts, `public/fonts/`. SIL Open Font License 1.1: `public/fonts/OFL-*.txt`.', '',
  '## Bundled into public/vendor/editor.js and public/vendor/spell-worker.js', ''];
for (const name of [...pkgs.keys()].sort()) {
  const dir = path.join(NM, name), pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const lic = fs.readdirSync(dir).find(f => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  out.push(`### ${name} ${pj.version}`, '', `License: ${pj.license || 'see below'}. In ${[...pkgs.get(name)].join(', ')}.`, '');
  if (lic) out.push('```', fs.readFileSync(path.join(dir, lic), 'utf8').trim(), '```', '');
  else { console.error('No license file in ' + name); process.exitCode = 1; }
}
out.push(...serverNotices());
fs.writeFileSync(path.join(__dirname, '..', 'THIRD_PARTY_NOTICES.md'), out.join('\n'));
console.log(`THIRD_PARTY_NOTICES.md: ${pkgs.size} bundled packages`);
