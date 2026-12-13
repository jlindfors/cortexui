// Reading contact exports (Google Contacts CSV, Outlook-style CSV, vCard .vcf) into CortexUI people.
// Runs in the browser (window.CortexContacts) and in Node (require), so it can be tested on its own.
(function (root) {
  'use strict';

  // ---------- CSV ----------
  function parseCSV(text) {
    const rows = []; let row = [], f = '', q = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    const head = (rows.shift() || []).map(h => h.trim());
    return rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
  }

  const multi = s => String(s || '').split(':::').map(x => x.trim()).filter(Boolean);
  const label = s => String(s || '').replace(/^\*\s*/, '').trim();
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();

  // One Google or Outlook CSV row -> a contact.
  function fromCSVRow(r) {
    const g = k => r[k] || '';
    const parts = [g('Name Prefix'), g('First Name'), g('Middle Name'), g('Last Name'), g('Name Suffix')].map(clean).filter(Boolean);
    let name = clean(parts.join(' ')) || clean(g('Name')) || clean(g('Display Name')) || clean(g('File As'));
    const org = clean(g('Organization Name') || g('Organization 1 - Name') || g('Company'));
    const title = clean(g('Organization Title') || g('Organization 1 - Title') || g('Job Title'));
    const c = { name, nickname: clean(g('Nickname')), org, title, phones: [], emails: [], address: '', birthday: '', notes: clean(g('Notes')) ? g('Notes').trim() : '', photoUrl: '', websites: [], groups: [] };
    for (let i = 1; i <= 9; i++) {
      for (const v of multi(g(`Phone ${i} - Value`))) c.phones.push({ label: label(g(`Phone ${i} - Label`)), value: v });
      for (const v of multi(g(`E-mail ${i} - Value`))) c.emails.push({ label: label(g(`E-mail ${i} - Label`)), value: v });
      for (const v of multi(g(`Website ${i} - Value`))) c.websites.push({ label: label(g(`Website ${i} - Label`)), value: v });
      if (!c.address) c.address = (multi(g(`Address ${i} - Formatted`))[0] || '').replace(/\r/g, '').trim();
    }
    for (const k of ['Mobile Phone', 'Home Phone', 'Business Phone', 'Primary Phone']) for (const v of multi(g(k))) c.phones.push({ label: k.replace(' Phone', ''), value: v });
    for (const k of ['E-mail Address', 'E-mail 2 Address', 'E-mail 3 Address']) for (const v of multi(g(k))) c.emails.push({ label: '', value: v });
    c.birthday = normDate(g('Birthday'));
    c.photoUrl = /^https:\/\//.test(g('Photo')) ? g('Photo') : '';
    c.groups = multi(g('Labels') || g('Group Membership') || g('Categories')).map(label).filter(x => !/^(myContacts|starred|My Contacts)$/i.test(x));
    c.starred = /starred/i.test(g('Labels') || g('Group Membership'));
    if (!c.name && org) c.name = org;
    return c;
  }

  // ---------- vCard ----------
  function parseVCF(text) {
    const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n'); // unfold
    const out = []; let cur = null;
    for (const line of lines) {
      if (/^BEGIN:VCARD/i.test(line)) { cur = { name: '', nickname: '', org: '', title: '', phones: [], emails: [], address: '', birthday: '', notes: '', photoUrl: '', photoData: '', websites: [], groups: [] }; continue; }
      if (/^END:VCARD/i.test(line)) { if (cur) out.push(cur); cur = null; continue; }
      if (!cur) continue;
      const i = line.indexOf(':'); if (i < 0) continue;
      const [prop, ...params] = line.slice(0, i).split(';'), key = prop.replace(/^item\d+\./i, '').toUpperCase();
      const P = params.join(';').toUpperCase(), raw = line.slice(i + 1), val = unescapeV(raw);
      const typ = (P.match(/TYPE=([^;:]+)/g) || []).map(t => t.slice(5)).join(',').split(',').filter(t => !/^(PREF|INTERNET|VOICE)$/.test(t))[0] || '';
      const lab = typ ? typ[0] + typ.slice(1).toLowerCase() : '';
      if (key === 'FN') cur.name = clean(val);
      else if (key === 'N' && !cur.name) { const [last, first, mid, pre, suf] = raw.split(';').map(unescapeV); cur.name = clean([pre, first, mid, last, suf].filter(Boolean).join(' ')); }
      else if (key === 'NICKNAME') cur.nickname = clean(val);
      else if (key === 'ORG') cur.org = clean(raw.split(';').map(unescapeV).filter(Boolean).join(', '));
      else if (key === 'TITLE') cur.title = clean(val);
      else if (key === 'TEL') cur.phones.push({ label: lab, value: val.replace(/^tel:/i, '') });
      else if (key === 'EMAIL') cur.emails.push({ label: lab, value: val });
      else if (key === 'ADR' && !cur.address) cur.address = raw.split(';').map(unescapeV).filter(Boolean).join('\n');
      else if (key === 'BDAY') cur.birthday = normDate(val);
      else if (key === 'NOTE') cur.notes = val;
      else if (key === 'URL') cur.websites.push({ label: lab, value: val });
      else if (key === 'CATEGORIES') cur.groups = val.split(',').map(clean).filter(Boolean);
      else if (key === 'PHOTO') {
        if (/^https:\/\//i.test(raw)) cur.photoUrl = raw;
        else if (/^data:image\//i.test(raw)) cur.photoData = raw;
        else if (/ENCODING=(B|BASE64)/.test(P)) cur.photoData = `data:image/${/PNG/.test(P) ? 'png' : 'jpeg'};base64,${raw}`;
      }
    }
    for (const c of out) if (!c.name && c.org) c.name = c.org;
    return out;
  }
  const unescapeV = s => String(s).replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();

  // Birthdays come as 1990-05-17, 19900517, --05-17 (no year) or 5/17/1990. CortexUI stores YYYY-MM-DD.
  function normDate(s) {
    s = String(s || '').trim(); let m;
    if ((m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    return ''; // no year: leave it out rather than invent one
  }

  // ---------- telling people from businesses ----------
  const BIZ = /\b(inc|llc|ltd|corp|co\.?|company|pizza|energy|dentist(ry)?|dental|elementary|middle|high school|school|chiropractic|clinic|hospital|pharmacy|warranty|apartments?|auto|motors|tires?|vision|health|insurance|bank|center|centre|care|services?|support|helpdesk|attendance|updates|mail|weather|systems|marketing|restaurant|cafe|bar|grill|market|store|shop|salon|spa|gym|church|repair|plumbing|electric|realty|office|imei|benefits|client|gastro|primary|pet|vet(erinary)?)\b/i;
  function looksLikeBusiness(c) {
    const n = c.name || '';
    if (!n) return true;
    if (c.org && c.org.toLowerCase() === n.toLowerCase()) return true; // the contact *is* the organisation
    if (BIZ.test(n)) return true;
    if (!c.emails.length && c.phones.length && c.phones.every(p => /^main$/i.test(p.label)) && !/^(dr|mr|mrs|ms)\.?\s/i.test(n)) return true; // a 'Main' line is how Google marks a business number
    return false;
  }

  // ---------- merging duplicates ----------
  const digits = s => String(s).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  const nameKey = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  // Similar enough to be the same name typed twice: "Karen D" / "Karen D.", "Jeremiah" / "Jerimiah", "Phil" / "Phillip".
  function sameName(a, b) {
    const A = nameKey(a), B = nameKey(b);
    if (A === B) return true;
    const wa = a.toLowerCase().split(/\s+/), wb = b.toLowerCase().split(/\s+/);
    if (wa.length < 2 || wb.length < 2 || wa[wa.length - 1].replace(/\W/g, '') !== wb[wb.length - 1].replace(/\W/g, '')) return false;
    const fa = wa[0].replace(/\W/g, ''), fb = wb[0].replace(/\W/g, '');
    return fa.length >= 3 && fb.length >= 3 && (fa.startsWith(fb) || fb.startsWith(fa) || edits(fa, fb) <= 1);
  }
  function edits(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function mergeInto(a, b) {
    if (b.name.length > a.name.length && (sameName(a.name, b.name) || b.name.toLowerCase().startsWith(a.name.toLowerCase() + ' '))) a.name = b.name;
    for (const k of ['nickname', 'org', 'title', 'address', 'birthday', 'photoUrl', 'photoData']) if (!a[k] && b[k]) a[k] = b[k];
    if (b.notes && !a.notes.includes(b.notes)) a.notes = [a.notes, b.notes].filter(Boolean).join('\n\n');
    for (const k of ['phones', 'emails', 'websites']) for (const x of b[k]) {
      const key = k === 'phones' ? digits(x.value) : x.value.toLowerCase();
      if (!a[k].some(y => (k === 'phones' ? digits(y.value) : y.value.toLowerCase()) === key)) a[k].push(x);
    }
    a.groups = [...new Set([...a.groups, ...b.groups])];
    a.starred = a.starred || b.starred;
    a.merged = (a.merged || 1) + (b.merged || 1);
  }
  // Same name (or the same name with a typo) -> one person. Different people who share a phone are left apart.
  function dedupe(list) {
    const out = [];
    for (const c of list) {
      const hit = out.find(o => sameName(o.name, c.name) || (o.name.split(' ')[0].toLowerCase() === c.name.toLowerCase() && o.phones.some(p => c.phones.some(q => digits(p.value) && digits(p.value) === digits(q.value)))) || (c.name.split(' ')[0].toLowerCase() === o.name.toLowerCase() && o.phones.some(p => c.phones.some(q => digits(p.value) && digits(p.value) === digits(q.value)))));
      if (hit) mergeInto(hit, c); else out.push({ ...c, phones: [...c.phones], emails: [...c.emails], websites: [...c.websites], groups: [...c.groups] });
    }
    return out;
  }

  // ---------- into CortexUI's person shape ----------
  const SOC = [[/instagram\.com\/([^/?#]+)/i, 'Instagram'], [/(?:twitter|x)\.com\/([^/?#]+)/i, 'X'], [/facebook\.com\/([^?#]+)/i, 'Facebook'], [/linkedin\.com\/in\/([^/?#]+)/i, 'LinkedIn'], [/tiktok\.com\/@([^/?#]+)/i, 'TikTok'], [/github\.com\/([^/?#]+)/i, 'GitHub'], [/youtube\.com\/@([^/?#]+)/i, 'YouTube']];
  function toPerson(c) {
    const socials = [];
    for (const w of c.websites) {
      if (/google\.com\/profiles\//i.test(w.value)) continue; // old Google profile links lead nowhere now
      const s = SOC.find(([re]) => re.test(w.value));
      socials.push(s ? { network: s[1], handle: w.value.match(s[0])[1] } : { network: 'Website', handle: w.value });
    }
    const extra = [];
    if (c.org || c.title) extra.push(`Work: ${[c.title, c.org].filter(Boolean).join(', ')}`);
    const groups = c.groups.filter(g => !/^family$/i.test(g));
    if (groups.length) extra.push(`Groups: ${groups.join(', ')}`);
    return {
      type: 'person', name: c.name.replace(/[\[\]|#^]/g, ' ').replace(/\s+/g, ' ').trim(), nickname: c.nickname,
      relationship: c.groups.some(g => /^family$/i.test(g)) ? 'Family' : '',
      phones: c.phones.map(p => ({ label: p.label, value: p.value })), emails: c.emails.map(e => ({ label: e.label, value: e.value })),
      address: c.address, birthday: c.birthday, anniversaries: [], likes: [], dislikes: [], howWeMet: '', connections: [], socials,
      notes: [c.notes, ...extra].filter(Boolean).join('\n\n')
    };
  }

  // ---------- into CortexUI's place shape ----------
  // Phone menus, helplines and test entries are businesses, but not places anyone goes to.
  const NOT_PLACE = /\b(voice ?mail|customer (care|service)|test|helpdesk|help desk|attendance|updates|weather|imei|benefits|warranty|support|hotline)\b/i;
  function looksLikePlace(c) {
    if (!c.business || !c.name) return false;
    if (NOT_PLACE.test(c.name)) return false;
    if (c.phones.length && c.phones.every(p => digits(p.value).length < 7) && !c.address) return false; // short codes like 611 or *228
    return true;
  }
  const CATS = [
    [/\b(pet|vet(erinary)?|animal)\b/i, 'Vet'],
    [/\b(pizza|restaurant|cafe|café|grill|diner|bistro|kitchen|bakery|bar|pub|tavern|steakhouse|sushi|taco|burger|coffee)\b/i, 'Restaurant'],
    [/\b(dentist(ry)?|dental|orthodont\w*)\b/i, 'Dentist'],
    [/\b(chiropractic|clinic|hospital|gastro\w*|primary|medical|health|pharmacy|doctors?|urgent|vision|optometr\w*|eye|pediatric\w*|dermatolog\w*|care)\b/i, 'Health'],
    [/\b(elementary|middle|high school|school|academy|college|university|preschool|daycare)\b/i, 'School'],
    [/\b(auto|motors|tires?|car|garage|collision|mechanic|meineke|jiffy)\b/i, 'Auto'],
    [/\b(energy|electric|water|gas|utilit(y|ies)|power|internet|cable)\b/i, 'Utility'],
    [/\b(apartments?|condos?|homes?|residences?|hoa)\b/i, 'Home'],
    [/\b(bank|credit union)\b/i, 'Bank'],
    [/\b(church|temple|mosque|synagogue)\b/i, 'Worship'],
    [/\b(gym|fitness|yoga|salon|spa|barber)\b/i, 'Wellness'],
    [/\b(store|shop|market|mart|outlet|mall)\b/i, 'Shopping']
  ];
  const guessCategory = name => (CATS.find(([re]) => re.test(name || '')) || [, ''])[1];
  function toPlace(c) {
    const name = (c.org && c.business ? (c.name || c.org) : c.name || c.org).replace(/[\[\]|#^]/g, ' ').replace(/\s+/g, ' ').trim();
    const extra = [];
    if (c.org && c.org.toLowerCase() !== name.toLowerCase()) extra.push(`Organization: ${c.org}`);
    const groups = c.groups.filter(g => !/^family$/i.test(g));
    if (groups.length) extra.push(`Groups: ${groups.join(', ')}`);
    return {
      type: 'place', name, category: guessCategory(name + ' ' + (c.org || '')),
      phones: c.phones.map(p => ({ label: p.label, value: p.value })), emails: c.emails.map(e => ({ label: e.label, value: e.value })),
      websites: c.websites.filter(w => !/google\.com\/profiles\//i.test(w.value)).map(w => ({ label: w.label, value: w.value })),
      address: c.address, hours: '', people: [], notes: [c.notes, ...extra].filter(Boolean).join('\n\n')
    };
  }

  function read(text, filename = '') {
    const list = /\.vcf$/i.test(filename) || /^\s*BEGIN:VCARD/i.test(text) ? parseVCF(text) : parseCSV(text).map(fromCSVRow);
    return dedupe(list.filter(c => c.name || c.phones.length || c.emails.length)).map(c => ({ ...c, business: looksLikeBusiness(c) }));
  }

  const api = { read, parseCSV, parseVCF, fromCSVRow, dedupe, sameName, looksLikeBusiness, looksLikePlace, guessCategory, toPerson, toPlace, normDate };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.CortexContacts = api;
})(typeof window !== 'undefined' ? window : globalThis);
