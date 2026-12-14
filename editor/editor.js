// CortexUI's rich-text editor: you see formatted text, CortexUI stores markdown.
// Built on Tiptap (ProseMirror). Bundle with `npm run build` in this folder; the result is public/vendor/editor.js.
import { Editor, Node, Extension, InputRule, mergeAttributes, parseIndentedBlocks, renderNestedMarkdownContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';
import Highlight from '@tiptap/extension-highlight';
import { Placeholder } from '@tiptap/extensions';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Fragment } from '@tiptap/pm/model';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { createLowlight } from 'lowlight';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import markdown from 'highlight.js/lib/languages/markdown';
import nginx from 'highlight.js/lib/languages/nginx';
import php from 'highlight.js/lib/languages/php';
import plaintext from 'highlight.js/lib/languages/plaintext';
import powershell from 'highlight.js/lib/languages/powershell';
import python from 'highlight.js/lib/languages/python';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import shell from 'highlight.js/lib/languages/shell';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

// Code block languages. Aliases (html, sh, js, yml...) come with each language.
const lowlight = createLowlight({ bash, c, cpp, csharp, css, diff, dockerfile, go, ini, java, javascript, json, kotlin, markdown, nginx, php, plaintext, powershell, python, ruby, rust, shell, sql, swift, typescript, xml, yaml });
export const LANGS = [['', 'Plain text'], ['bash', 'Bash'], ['c', 'C'], ['cpp', 'C++'], ['csharp', 'C#'], ['css', 'CSS'], ['diff', 'Diff'], ['dockerfile', 'Dockerfile'], ['go', 'Go'], ['html', 'HTML'], ['ini', 'INI / TOML'], ['java', 'Java'], ['javascript', 'JavaScript'], ['json', 'JSON'], ['kotlin', 'Kotlin'], ['markdown', 'Markdown'], ['nginx', 'Nginx'], ['php', 'PHP'], ['powershell', 'PowerShell'], ['python', 'Python'], ['ruby', 'Ruby'], ['rust', 'Rust'], ['shell', 'Shell session'], ['sql', 'SQL'], ['swift', 'Swift'], ['typescript', 'TypeScript'], ['xml', 'XML'], ['yaml', 'YAML']];

// Highlighted HTML for a code string, for Read mode. Unknown languages come back escaped and unchanged.
const escH = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function hastHtml(n) {
  if (n.type === 'text') return escH(n.value);
  const kids = (n.children || []).map(hastHtml).join('');
  if (n.type !== 'element') return kids;
  const cls = (n.properties?.className || []).join(' ');
  return `<span${cls ? ` class="${escH(cls)}"` : ''}>${kids}</span>`;
}
export function highlight(code, lang) {
  lang = (lang || '').toLowerCase();
  if (!lang || !lowlight.registered(lang)) return escH(code);
  try { return hastHtml(lowlight.highlight(lang, code)); } catch { return escH(code); }
}

const WL_RE = /^(!?)\[\[([^\[\]\n|#^]+)([#^][^\[\]\n|]*)?(?:\|([^\[\]\n]*))?\]\]/;
const IMG = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
// An embedded picture's size and position live in its alias, Obsidian style: ![[photo.png|center|480]].
// Obsidian reads the number as the width and the rest as alt text, so notes stay readable there too.
const ALIGNS = ['left', 'center', 'right'];
export function imgOpts(alias) {
  let align = '', width = 0; const rest = [];
  for (const x of alias == null ? [] : String(alias).split('|')) {
    const t = x.trim().toLowerCase();
    if (ALIGNS.includes(t)) align = t; else if (/^\d{1,4}(x\d{1,4})?$/.test(t)) width = +t.split('x')[0]; else if (x.trim()) rest.push(x.trim());
  }
  return { align, width, alt: rest.join(' ') };
}
const imgAlias = o => { const p = [o.alt, o.align, o.width ? String(Math.round(o.width)) : ''].filter(Boolean); return p.length ? p.join('|') : null; };
const SIZES = [['S', 240, 'Small'], ['M', 480, 'Medium'], ['L', 720, 'Large'], ['Full', 0, 'Full width']];
const TAG_RE = /(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_\/-]*)/gu;


// ---------- tasks ----------
// A task line is "- [ ] text". Besides [ ] and [x], CortexUI reads [/] as in progress and [-] as cancelled.
// Details ride along in the text, in the same signs other markdown task tools use, so notes stay portable:
//   priority 🔺 urgent, ⏫ high, 🔼 medium, 🔽 low, ⏬ lowest;  📅 due, ⏳ scheduled, 🛫 start, ✅ done, ❌ cancelled, ➕ created (each followed by YYYY-MM-DD).
const STATUS_CHAR = { todo: ' ', done: 'x', doing: '/', cancelled: '-' };
const charStatus = c => (c === 'x' || c === 'X' ? 'done' : c === '/' ? 'doing' : c === '-' ? 'cancelled' : 'todo');
const ITEM_RE = /^(\s*)([-+*])\s+\[([ xX/-])\]\s+(.*)$/;
export const PRIORITIES = [['🔺', 'Urgent'], ['⏫', 'High'], ['🔼', 'Medium'], ['🔽', 'Low'], ['⏬', 'Lowest']];
const META_RE = /(🔺|⏫|🔼|🔽|⏬)|(📅|⏳|🛫|✅|❌|➕)️? ?(\d{4}-\d{2}-\d{2})/gu;
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = k => { const d = new Date(); d.setDate(d.getDate() + k); return ymd(d); };

function taskTokenizer() {
  const item = lexer => ({
    itemPattern: ITEM_RE,
    extractItemData: m => ({ indentLevel: m[1].length, mainContent: m[4], status: charStatus(m[3]) }),
    createToken: (data, nestedTokens) => ({ type: 'taskItem', raw: '', mainContent: data.mainContent, indentLevel: data.indentLevel, checked: data.status === 'done', status: data.status, text: data.mainContent, tokens: lexer.inlineTokens(data.mainContent), nestedTokens })
  });
  return {
    name: 'taskList', level: 'block',
    start(src) { const i = src.match(/^\s*[-+*]\s+\[([ xX/-])\]\s+/)?.index; return i !== undefined ? i : -1; },
    tokenize(src, tokens, lexer) {
      const nested = content => {
        const r = parseIndentedBlocks(content, { ...item(lexer), customNestedParser: nested }, lexer);
        if (!r) return lexer.blockTokens(content);
        const list = { type: 'taskList', raw: r.raw, items: r.items }, rest = content.slice(r.raw.length);
        return rest.trim() ? [list, ...lexer.blockTokens(rest)] : [list];
      };
      const r = parseIndentedBlocks(src, { ...item(lexer), customNestedParser: nested }, lexer);
      return r ? { type: 'taskList', raw: r.raw, items: r.items } : undefined;
    }
  };
}
const CortexTaskList = TaskList.extend({ markdownTokenizer: taskTokenizer() });

// A task item knows its status as well as whether it is ticked. Clicking the box ticks it off (stamping today's date)
// or opens it again; Ctrl/⌘ Enter does the same from the keyboard.
const statusOf = a => (a.checked ? 'done' : a.status === 'done' ? 'todo' : a.status || 'todo');
const CortexTaskItem = TaskItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      status: { default: 'todo', keepOnSplit: false, parseHTML: el => el.getAttribute('data-status') || 'todo', renderHTML: a => ({ 'data-status': statusOf(a) }) }
    };
  },
  parseMarkdown: (token, h) => {
    const content = [];
    if (token.tokens?.length) content.push(h.createNode('paragraph', {}, h.parseInline(token.tokens)));
    else if (token.text) content.push(h.createNode('paragraph', {}, [h.createNode('text', { text: token.text })]));
    else content.push(h.createNode('paragraph', {}, []));
    if (token.nestedTokens?.length) content.push(...h.parseChildren(token.nestedTokens));
    const status = token.status || (token.checked ? 'done' : 'todo');
    return h.createNode('taskItem', { checked: status === 'done', status }, content);
  },
  renderMarkdown: (node, h) => renderNestedMarkdownContent(node, h, `- [${STATUS_CHAR[statusOf(node.attrs)]}] `, undefined, { indentMainContent: true }),
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      'Mod-Enter': () => {
        const pos = taskAt(this.editor.state); if (pos == null) return false;
        const n = this.editor.state.doc.nodeAt(pos);
        return this.editor.commands.command(({ tr }) => setStatus(tr, pos, statusOf(n.attrs) === 'done' ? 'todo' : 'done'));
      }
    };
  },
  addNodeView() {
    const make = this.parent?.();
    return props => {
      const v = make(props), li = v.dom, box = li.querySelector('input[type=checkbox]');
      const paint = n => { li.dataset.status = statusOf(n.attrs); };
      paint(props.node);
      // Runs before Tiptap's own handler and replaces it.
      box.parentElement.addEventListener('change', e => {
        e.stopPropagation();
        const { editor, getPos } = props, pos = typeof getPos === 'function' ? getPos() : null;
        if (!editor.isEditable || typeof pos !== 'number') { box.checked = !box.checked; return; }
        const n = editor.state.doc.nodeAt(pos), was = statusOf(n.attrs);
        editor.chain().focus(undefined, { scrollIntoView: false }).command(({ tr }) => setStatus(tr, pos, was === 'todo' || was === 'doing' ? 'done' : 'todo')).run();
      }, true);
      const up = v.update;
      v.update = n => { const r = up(n); if (r) paint(n); return r; };
      return v;
    };
  }
});


// The position of the task item around the cursor, or null.
function taskAt(state) {
  const $p = state.selection.$from;
  for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.name === 'taskItem') return $p.before(d);
  return null;
}
// Change a task's status. Ticking it off stamps ✅ with today's date; reopening it takes the stamp away.
function setStatus(tr, pos, status) {
  const node = tr.doc.nodeAt(pos); if (!node || node.type.name !== 'taskItem') return false;
  const para = node.firstChild, pStart = pos + 2;
  if (para && para.type.name === 'paragraph') {
    // Remove old ✅ / ❌ stamps, then add the one this status needs.
    const cuts = [];
    para.forEach((child, off) => {
      if (!child.isText) return;
      for (const m of child.text.matchAll(/ ?(✅|❌)️? ?\d{4}-\d{2}-\d{2}/gu)) cuts.push([pStart + off + m.index, pStart + off + m.index + m[0].length]);
    });
    for (const [a, b] of cuts.reverse()) tr.delete(a, b);
    const stamp = status === 'done' ? '✅' : status === 'cancelled' ? '❌' : '';
    if (stamp) {
      const p2 = tr.doc.nodeAt(pos).firstChild, end = pStart + p2.content.size;
      const sp = p2.textContent && !/\s$/.test(p2.textContent) ? ' ' : '';
      tr.insertText(`${sp}${stamp} ${ymd(new Date())}`, end);
    }
  }
  const cur = tr.doc.nodeAt(pos);
  tr.setNodeMarkup(pos, undefined, { ...cur.attrs, checked: status === 'done', status });
  return true;
}

// Empty paragraphs come out of the serializer as "&nbsp;" lines. In a note they are just blank lines.
function clean(md) {
  return md.replace(/^[ \t]*(?:&nbsp;|\u00a0)[ \t]*$/gm, '').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '').replace(/\n*$/, '\n');
}

// ---- Collapsible headings (a setting, off by default) ----
// Each heading gets a chevron in the left margin that folds everything under it, up to the next heading of the
// same or a higher level. Folding is only a view: the markdown is never changed. Which headings are folded is
// remembered per note in this browser (host.foldKey()), by heading text.
let foldOn = false;
const foldEditors = new Set();
export function setFolding(on) {
  on = !!on; if (on === foldOn) return; foldOn = on;
  for (const v of foldEditors) if (!v.isDestroyed) v.dispatch(v.state.tr.setMeta(foldKey, { refresh: true }));
}
const foldKey = new PluginKey('cortexFold');
const FOLD_LS = 'cortexui.folds';
const foldStore = { get(k) { try { return (JSON.parse(localStorage.getItem(FOLD_LS) || '{}'))[k] || []; } catch { return []; } },
  set(k, list) { try { const all = JSON.parse(localStorage.getItem(FOLD_LS) || '{}'); if (list.length) all[k] = list; else delete all[k]; localStorage.setItem(FOLD_LS, JSON.stringify(all)); } catch {} } };
// Top-level headings with the range they fold: [{ pos, end, level, node }] (end = where the section stops).
function foldSections(doc) {
  const hs = [];
  doc.forEach((n, pos) => { if (n.type.name === 'heading') hs.push({ pos, level: n.attrs.level, node: n }); });
  for (let i = 0; i < hs.length; i++) {
    const nx = hs.slice(i + 1).find(h => h.level <= hs[i].level);
    hs[i].end = nx ? nx.pos : doc.content.size;
  }
  return hs;
}
// Names that survive reloads: level + text + which one of that name it is.
function foldNames(doc, folded) {
  const seen = new Map(), out = [];
  for (const h of foldSections(doc)) {
    const id = h.level + '|' + h.node.textContent.trim(), n = seen.get(id) || 0; seen.set(id, n + 1);
    if (folded.includes(h.pos)) out.push(id + '|' + n);
  }
  return out;
}
function foldFromNames(doc, names) {
  const seen = new Map(), out = [];
  for (const h of foldSections(doc)) {
    const id = h.level + '|' + h.node.textContent.trim(), n = seen.get(id) || 0; seen.set(id, n + 1);
    if (names.includes(id + '|' + n)) out.push(h.pos);
  }
  return out;
}
// The folded ranges that hide something: [{ from, to, pos }] (from = just after the heading).
function hiddenRanges(state) {
  const st = foldKey.getState(state); if (!foldOn || !st?.folded.length) return [];
  const out = [];
  for (const h of foldSections(state.doc)) {
    if (!st.folded.includes(h.pos)) continue;
    const from = h.pos + h.node.nodeSize;
    if (h.end > from && !out.some(r => from >= r.from && from < r.to)) out.push({ from, to: h.end, pos: h.pos });
  }
  return out;
}
function foldExtension(host) {
  const keyOf = () => (typeof host.foldKey === 'function' ? host.foldKey() : host.foldKey) || '';
  const save = state => { const k = keyOf(); if (k) foldStore.set(k, foldNames(state.doc, foldKey.getState(state).folded)); };
  const toggle = (view, pos) => view.dispatch(view.state.tr.setMeta(foldKey, { toggle: pos }));
  const ctl = { quiet: false };
  ctl.ext = Extension.create({
    name: 'cortexFold',
    addProseMirrorPlugins: () => [new Plugin({
      key: foldKey,
      state: {
        init: (_, state) => { const k = keyOf(); return { folded: k ? foldFromNames(state.doc, foldStore.get(k)) : [] }; },
        apply(tr, v, old, state) {
          const m = tr.getMeta(foldKey);
          let folded = v.folded;
          if (tr.docChanged) {
            folded = folded.map(p => tr.mapping.mapResult(p, 1)).filter(r => !r.deleted).map(r => r.pos)
              .filter(p => state.doc.nodeAt(p)?.type.name === 'heading' && state.doc.resolve(p).depth === 0);
          }
          if (m?.reload) { const k = keyOf(); folded = k ? foldFromNames(state.doc, foldStore.get(k)) : []; }
          if (m?.toggle != null) folded = folded.includes(m.toggle) ? folded.filter(p => p !== m.toggle) : [...folded, m.toggle];
          if (m?.open) folded = folded.filter(p => !m.open.includes(p));
          return folded.length === v.folded.length && folded.every((p, i) => p === v.folded[i]) ? v : { folded };
        }
      },
      view(view) {
        foldEditors.add(view);
        return {
          update(v, prev) {
            if (ctl.quiet) return;
            const a = foldKey.getState(v.state), b = foldKey.getState(prev);
            if (a !== b || (a.folded.length && v.state.doc !== prev.doc)) save(v.state);
          },
          destroy: () => foldEditors.delete(view)
        };
      },
      // A cursor that would land inside a folded section skips over it: ↓ goes past it, ↑ stops at its heading.
      appendTransaction(trs, old, state) {
        const sel = state.selection; if (!sel.empty || !trs.some(t => t.selectionSet)) return null;
        const r = hiddenRanges(state).find(x => sel.from >= x.from && sel.from < x.to); if (!r) return null;
        if (trs.some(t => t.docChanged)) return state.tr.setMeta(foldKey, { open: [r.pos] });
        const down = sel.from > old.selection.from;
        let target = down && r.to < state.doc.content.size ? TextSelection.findFrom(state.doc.resolve(r.to), 1) : null;
        if (!target) target = TextSelection.create(state.doc, r.from - 1);
        return state.tr.setSelection(target);
      },
      props: {
        decorations(state) {
          if (!foldOn) return null;
          const st = foldKey.getState(state), decos = [];
          for (const h of foldSections(state.doc)) {
            const shut = st.folded.includes(h.pos) && h.end > h.pos + h.node.nodeSize;
            decos.push(Decoration.node(h.pos, h.pos + h.node.nodeSize, { class: 'cxfh' + (shut ? ' cxfolded' : '') }));
            decos.push(Decoration.widget(h.pos + 1, view => {
              const b = document.createElement('span');
              b.className = 'cxfold'; b.contentEditable = 'false'; b.setAttribute('role', 'button');
              b.setAttribute('aria-label', shut ? 'Expand section' : 'Collapse section'); b.title = shut ? 'Expand' : 'Collapse';
              b.setAttribute('aria-expanded', String(!shut));
              b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
              b.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });
              b.addEventListener('click', e => {
                e.preventDefault(); e.stopPropagation();
                const pos = foldSections(view.state.doc).find(x => view.nodeDOM(x.pos)?.contains(b))?.pos;
                if (pos != null) toggle(view, pos);
              });
              return b;
            }, { side: -1, ignoreSelection: true, key: 'fold' + (shut ? 'c' : 'o'), stopEvent: () => true }));
            if (shut) state.doc.nodesBetween(h.pos + h.node.nodeSize, h.end, (n, p) => { decos.push(Decoration.node(p, p + n.nodeSize, { class: 'cxhid' })); return false; });
          }
          return DecorationSet.create(state.doc, decos);
        },
        handleKeyDown(view, e) {
          if (!foldOn || e.ctrlKey || e.metaKey || e.altKey) return false;
          const { state } = view, sel = state.selection; if (!sel.empty) return false;
          const $h = sel.$head, ranges = hiddenRanges(state); if (!ranges.length) return false;
          // Arrow keys step over a folded section: from its heading to the line after it, and back.
          const vert = e.key === 'ArrowDown' || e.key === 'ArrowUp', fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight';
          if (!e.shiftKey && (vert || e.key === 'ArrowLeft' || e.key === 'ArrowRight') && $h.depth >= 1) {
            const top = $h.before(1);
            if (fwd) {
              const r = ranges.find(x => x.pos === top);
              if (r && (vert ? view.endOfTextblock('down') : $h.parentOffset === $h.parent.content.size)) {
                if (r.to >= state.doc.content.size) return true;
                const to = TextSelection.findFrom(state.doc.resolve(r.to), 1); if (!to) return true;
                view.dispatch(state.tr.setSelection(vert ? to : TextSelection.create(state.doc, to.from)).scrollIntoView()); return true;
              }
            } else {
              const r = ranges.find(x => x.to === top), first = TextSelection.findFrom(state.doc.resolve(top), 1);
              if (r && first && first.$from.start() === $h.start() && (vert ? view.endOfTextblock('up') : $h.parentOffset === 0)) {
                view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, r.from - 1)).scrollIntoView()); return true;
              }
            }
          }
          // Enter at the end of a folded heading opens it (the new line belongs to that section).
          // Joining a line with hidden text (Delete at the end of a folded heading, Backspace just after a section)
          // opens the section first, so nothing changes out of sight.
          if ((e.key === 'Delete' || (e.key === 'Enter' && $h.parent.type.name === 'heading')) && $h.depth >= 1 && $h.parentOffset === $h.parent.content.size) {
            const r = ranges.find(x => x.pos === $h.before(1)); if (r) view.dispatch(state.tr.setMeta(foldKey, { open: [r.pos] }));
          }
          if (e.key === 'Backspace' && $h.depth >= 1 && $h.parentOffset === 0) {
            const at = $h.before(1), r = ranges.find(x => x.to === at); if (r) view.dispatch(state.tr.setMeta(foldKey, { open: [r.pos] }));
          }
          return false;
        }
      }
    })]
  });
  return ctl;
}
// Open any folded section that hides pos (before jumping to a task, highlight or heading inside it).
function foldReveal(ed, pos) {
  const open = hiddenRanges(ed.state).filter(r => pos >= r.from && pos < r.to).map(r => r.pos);
  if (open.length) ed.view.dispatch(ed.state.tr.setMeta(foldKey, { open }));
}

export function create(el, host) {
  // host: { markdown, placeholder, onChange(md), onFocus(), resolve(target) -> { cls, title }, fileUrl(path) -> url,
  //         onOpen(target, heading, newTab), onTag(tag), onSuggest(state|null), suggestKey(event) -> bool, onFiles(files) -> bool }
  const linkViews = new Set();
  const fold = foldExtension(host);

  // [[target#heading|alias]] and ![[file]] become one unbreakable chip; the markdown is written back exactly.
  const WikiLink = Node.create({
    name: 'wikiLink', group: 'inline', inline: true, atom: true, selectable: true,
    addAttributes: () => ({ target: { default: '' }, heading: { default: '' }, alias: { default: null }, embed: { default: false } }),
    parseHTML: () => [{ tag: 'span[data-wl]', getAttrs: d => ({ target: d.dataset.t, heading: d.dataset.h || '', alias: d.dataset.a ?? null, embed: d.dataset.e === '1' }) }],
    renderHTML: ({ node }) => ['span', { 'data-wl': '', 'data-t': node.attrs.target, 'data-h': node.attrs.heading, 'data-e': node.attrs.embed ? '1' : '0' }, label(node.attrs)],
    markdownTokenizer: {
      name: 'wikiLink', level: 'inline',
      start(src) { const i = src.indexOf('[['); return i > 0 && src[i - 1] === '!' ? i - 1 : i; },
      tokenize(src) {
        const m = WL_RE.exec(src); if (!m) return undefined;
        return { type: 'wikiLink', raw: m[0], embed: !!m[1], target: m[2].trim(), heading: m[3] ? m[3].slice(1) : '', hmark: m[3] ? m[3][0] : '#', alias: m[4] ?? null };
      }
    },
    parseMarkdown: (token, helpers) => helpers.createNode('wikiLink', { target: token.target, heading: token.hmark === '^' ? '^' + token.heading : token.heading, alias: token.alias, embed: token.embed }),
    renderMarkdown: node => {
      const a = node.attrs, h = a.heading ? (a.heading[0] === '^' ? a.heading : '#' + a.heading) : '';
      return `${a.embed ? '!' : ''}[[${a.target}${h}${a.alias != null ? '|' + a.alias : ''}]]`;
    },
    addNodeView: () => ({ node, getPos, editor }) => {
      const a = node.attrs;
      // A missing file shows as a link you can see is broken, instead of a broken picture.
      const found = a.embed && (host.resolve(a.target, true) || {}).cls !== 'new';
      if (found && IMG.test(a.target)) return imageView(node, getPos, editor);
      if (found && host.fileCard) return fileView(node, getPos, editor);
      const dom = document.createElement('a');
      dom.href = '#'; dom.dataset.t = a.target; dom.dataset.h = a.heading;
      dom.textContent = label(a);
      const paint = () => { const r = host.resolve(a.target, a.embed) || {}; dom.className = 'wl ' + (r.cls || ''); dom.title = r.title || ''; dom.textContent = label(a, r.name); };
      paint(); const v = { dom, paint, destroy: () => linkViews.delete(v) }; linkViews.add(v);
      return v;
    },
    addInputRules() {
      // Typing the closing ]] turns [[Name]] into a link.
      return [new InputRule({
        find: /(!?)\[\[([^\[\]\n|#^]+)([#^][^\[\]\n|]*)?(?:\|([^\[\]\n]*))?\]\]$/,
        handler: ({ state, range, match }) => {
          const [, bang, t, h, alias] = match;
          state.tr.replaceWith(range.from, range.to, this.type.create({ target: t.trim(), heading: h ? (h[0] === '^' ? h : h.slice(1)) : '', alias: alias ?? null, embed: !!bang }));
        }
      })];
    }
  });
  // Pictures in a note: a toolbar (size, alignment, crop, open, download, remove) shows when you click or point at one,
  // and the corner handle resizes it. The choices are written into the ![[link]] so they are kept with the note.
  const btn = (act, val, text, title, on) => `<button type="button" data-act="${act}" data-v="${val}" title="${escH(title)}" aria-label="${escH(title)}"${on ? ' class="on"' : ''}>${text}</button>`;
  const fmtDay = t => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
  function nodeEdit(getPos, editor) {
    const at = () => { const pos = getPos(); return typeof pos === 'number' ? { pos, n: editor.state.doc.nodeAt(pos) } : null; };
    return {
      set(patch) {
        const x = at(); if (!x) return;
        const o = { ...imgOpts(x.n.attrs.alias), ...patch };
        editor.view.dispatch(editor.state.tr.setNodeMarkup(x.pos, undefined, { ...x.n.attrs, target: patch.target || x.n.attrs.target, alias: imgAlias(o) }));
      },
      remove() { const x = at(); if (x) editor.view.dispatch(editor.state.tr.delete(x.pos, x.pos + x.n.nodeSize)); editor.commands.focus(); }
    };
  }
  function imageView(node, getPos, editor) {
    const a = node.attrs, o = imgOpts(a.alias), E = nodeEdit(getPos, editor), info = () => (host.fileInfo && host.fileInfo(a.target)) || {};
    const dom = document.createElement('span'); dom.className = 'gimg'; dom.contentEditable = 'false'; dom.dataset.align = o.align;
    const img = document.createElement('img');
    img.src = host.fileUrl(a.target); img.alt = o.alt || a.target; img.className = 'wl-embed'; img.dataset.t = a.target; img.draggable = false;
    if (o.width) img.style.width = o.width + 'px';
    const grip = document.createElement('span'); grip.className = 'gimg-grip'; grip.title = 'Drag to resize';
    const bar = document.createElement('span'); bar.className = 'gimg-bar';
    const cap = document.createElement('span'); cap.className = 'gimg-cap';
    const paint = () => {
      const f = info();
      bar.innerHTML = SIZES.map(([t, w, title]) => btn('size', w, t, title, w === o.width || (!w && !o.width))).join('') + '<i></i>'
        + btn('align', 'left', '<svg viewBox="0 0 16 16"><path d="M2 3h12M2 6.5h7M2 10h12M2 13.5h7"/></svg>', 'Align left', o.align === 'left')
        + btn('align', 'center', '<svg viewBox="0 0 16 16"><path d="M2 3h12M4.5 6.5h7M2 10h12M4.5 13.5h7"/></svg>', 'Center', o.align === 'center')
        + btn('align', 'right', '<svg viewBox="0 0 16 16"><path d="M2 3h12M7 6.5h7M2 10h12M7 13.5h7"/></svg>', 'Align right', o.align === 'right') + '<i></i>'
        + (host.onCrop ? btn('crop', '', 'Crop', 'Crop this picture (the original stays in Files)') : '')
        + (f.url ? `<a href="${escH(f.url)}" target="_blank" rel="noopener" title="Open in a new tab">Open ↗</a><a href="${escH(f.dlUrl)}" title="Download">Download</a>` : '')
        + btn('remove', '', '✕', 'Remove from this note (the file stays in Files)');
      cap.textContent = [a.target.split('/').pop(), f.created ? 'Attached ' + fmtDay(f.created) : ''].filter(Boolean).join(' · ');
    };
    paint();
    bar.addEventListener('mousedown', e => e.preventDefault());
    bar.addEventListener('click', e => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      e.preventDefault(); const v = b.dataset.v;
      if (b.dataset.act === 'size') E.set({ width: +v });
      else if (b.dataset.act === 'align') E.set({ align: o.align === v ? '' : v });
      else if (b.dataset.act === 'remove') E.remove();
      else if (b.dataset.act === 'crop') Promise.resolve(host.onCrop(a.target)).then(t => t && E.set({ target: t }));
    });
    grip.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); grip.setPointerCapture(e.pointerId);
      const x0 = e.clientX, w0 = img.getBoundingClientRect().width, max = (dom.closest('.rich-doc') || dom.parentElement).clientWidth;
      const right = o.align === 'center' ? 2 : 1; let w = w0;
      const move = ev => { w = Math.max(48, Math.min(max, w0 + (ev.clientX - x0) * right)); img.style.width = w + 'px'; };
      const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); if (Math.abs(w - w0) > 2) E.set({ width: w >= max - 2 ? 0 : w }); };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    });
    dom.append(img, grip, bar, cap);
    const v = { dom, paint, destroy: () => linkViews.delete(v), stopEvent: e => bar.contains(e.target) || e.target === grip, ignoreMutation: () => true,
      selectNode() { dom.classList.add('sel'); }, deselectNode() { dom.classList.remove('sel'); } };
    linkViews.add(v);
    return v;
  }
  // Any other attached file is a card: a preview, its name, size and the day it was attached. Clicking it opens
  // the file in a new tab when the browser can show it (PDF, video, text…) and downloads it otherwise.
  function fileView(node, getPos, editor) {
    const a = node.attrs, E = nodeEdit(getPos, editor);
    const dom = document.createElement('span'); dom.className = 'gfile-wrap'; dom.contentEditable = 'false';
    const paint = () => {
      dom.innerHTML = host.fileCard(a.target, imgOpts(a.alias).alt) + btn('remove', '', '✕', 'Remove from this note (the file stays in Files)');
    };
    paint();
    dom.addEventListener('click', e => { const b = e.target.closest('button[data-act="remove"]'); if (b) { e.preventDefault(); E.remove(); } });
    const v = { dom, paint, destroy: () => linkViews.delete(v), stopEvent: e => !!e.target.closest?.('a,button,audio,video'), ignoreMutation: () => true,
      selectNode() { dom.classList.add('sel'); }, deselectNode() { dom.classList.remove('sel'); } };
    linkViews.add(v);
    return v;
  }
  // name: what the link target is shown as (a person's nickname), when the host knows one.
  function label(a, name) {
    if (a.embed && a.alias != null) { const o = imgOpts(a.alias); return o.alt || a.target; }
    if (a.alias) return a.alias;
    const n = (!a.embed && name) || a.target;
    return a.heading ? `${n} › ${a.heading.replace(/^\^/, '')}` : n;
  }

  // Code blocks are highlighted, with a Copy button and a language picker in the corner. The language is saved as ```sql etc.
  const CortexCode = CodeBlockLowlight.extend({
    addNodeView: () => ({ node, getPos, editor }) => {
      const dom = document.createElement('div'); dom.className = 'codewrap';
      const pick = document.createElement('select'); pick.className = 'codelang'; pick.contentEditable = 'false'; pick.title = 'Language';
      const cur = (node.attrs.language || '').toLowerCase();
      const opts = LANGS.some(([k]) => k === cur) ? LANGS : [...LANGS, [cur, cur]];
      pick.innerHTML = opts.map(([k, t]) => `<option value="${escH(k)}">${escH(t)}</option>`).join('');
      pick.value = cur;
      pick.addEventListener('mousedown', e => e.stopPropagation());
      pick.addEventListener('change', () => {
        const pos = getPos(); if (typeof pos !== 'number') return;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, language: pick.value || null }));
      });
      const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'codecopy'; copy.contentEditable = 'false';
      copy.textContent = 'Copy'; copy.title = 'Copy the code'; copy.setAttribute('aria-label', 'Copy the code');
      copy.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });
      copy.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); copyCode(copy, node.textContent, code); });
      const tools = document.createElement('div'); tools.className = 'codetools'; tools.contentEditable = 'false'; tools.append(copy, pick);
      const pre = document.createElement('pre'), code = document.createElement('code');
      code.spellcheck = false; pre.append(code); dom.append(tools, pre);
      return {
        dom, contentDOM: code,
        update(n) { if (n.type.name !== 'codeBlock') return false; node = n; const l = (n.attrs.language || '').toLowerCase(); if (pick.value !== l) { if (![...pick.options].some(o => o.value === l)) pick.add(new Option(l, l)); pick.value = l; } return true; },
        stopEvent: e => tools.contains(e.target),
        ignoreMutation: m => tools.contains(m.target)
      };
    }
  }).configure({ lowlight, defaultLanguage: null });
  // Copy a code block's text. Says "Copied" for a moment; where the clipboard is blocked, selects the code instead.
  function copyCode(btn, text, codeEl) {
    const say = t => { btn.textContent = t; clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = 'Copy'; }, 1600); };
    const fallback = () => { if (codeEl) { const r = document.createRange(); r.selectNodeContents(codeEl); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } say('Press Ctrl+C'); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => say('Copied'), fallback); else fallback();
  }

  // Images written as ![alt](attachments/x.png) show through CortexUI's file server, and are saved back unchanged.
  const CortexImage = Image.extend({
    addNodeView: () => ({ node }) => {
      const img = document.createElement('img');
      const s = node.attrs.src || '';
      img.src = /^(https?:|data:|blob:)/i.test(s) ? s : host.fileUrl(decodeURIComponent(s));
      img.alt = node.attrs.alt || ''; if (node.attrs.title) img.title = node.attrs.title;
      return { dom: img };
    }
  }).configure({ inline: true, allowBase64: false });

  // #tags are coloured and clickable. They stay plain text in the note.
  const Tags = Extension.create({
    name: 'cortexTags',
    addProseMirrorPlugins: () => [new Plugin({
      key: new PluginKey('cortexTags'),
      props: {
        decorations(state) {
          const decos = [];
          state.doc.descendants((node, pos, parent) => {
            if (!node.isText || parent?.type.spec.code || node.marks.some(m => m.type.spec.code || m.type.name === 'link')) return;
            for (const m of node.text.matchAll(TAG_RE)) {
              const from = pos + m.index + m[1].length, to = from + 1 + m[2].length;
              decos.push(Decoration.inline(from, to, { class: 'tag', 'data-tag': m[2] }));
            }
          });
          return DecorationSet.create(state.doc, decos);
        }
      }
    })]
  });

  // ---- Spelling: CortexUI's own checker underlines words it does not know (host.spell decides; the browser's is off). ----
  // A block's text with code, links and inline objects blanked out, so positions still line up with the document.
  function blockText(block) {
    let t = '';
    block.forEach(n => {
      if (n.isText && !n.marks.some(m => m.type.spec.code || m.type.name === 'link')) t += n.text;
      else t += ' '.repeat(n.nodeSize);
    });
    return t;
  }
  const SKIP_TOKEN = /[0-9@\/\\_=#<>{}\[\]~|^*$%&+]|https?:|www\.|\w:\w|\.\w/i;
  const WORD_RE = /[A-Za-z\u00C0-\u024F]+(?:['’][A-Za-z\u00C0-\u024F]+)*/g;
  // Words worth checking in a block's text: [{ from, to, word }] with offsets into the text.
  function wordsIn(text) {
    const out = [];
    for (const tk of text.matchAll(/\S+/g)) {
      if (SKIP_TOKEN.test(tk[0])) continue;
      for (const m of tk[0].matchAll(WORD_RE)) {
        const w = m[0].replace(/['’]$/, '');
        if (w.length < 2 || w === w.toUpperCase() || /[A-Z]/.test(w.slice(1))) continue; // ABC, iPhone, McDonald stay unchecked
        out.push({ from: tk.index + m.index, to: tk.index + m.index + w.length, word: w });
      }
    }
    return out;
  }
  const spellKey = new PluginKey('cortexSpell');
  const Spell = Extension.create({
    name: 'cortexSpell',
    addProseMirrorPlugins: () => [new Plugin({
      key: spellKey,
      view(view) {
        const off = host.spell?.subscribe?.(() => { if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(spellKey, 1)); });
        return { destroy: () => off && off() };
      },
      props: {
        decorations(state) {
          const sp = host.spell; if (!sp || !sp.on()) return null;
          const decos = [], sel = state.selection, typing = sel.empty && el.contains(document.activeElement) ? sel.head : -1;
          state.doc.descendants((node, pos) => {
            if (!node.isTextblock) return true;
            if (node.type.spec.code) return false;
            const start = pos + 1;
            for (const w of wordsIn(blockText(node))) {
              const from = start + w.from, to = start + w.to;
              if (typing >= from && typing <= to) continue; // the word being typed is checked once you move on
              if (sp.check(w.word) === false) decos.push(Decoration.inline(from, to, { class: 'sperr' }));
            }
            return false;
          });
          return DecorationSet.create(state.doc, decos);
        }
      }
    })]
  });
  // The word at a document position: { from, to, text, bad } or null.
  function wordAt(state, pos) {
    const $p = state.doc.resolve(pos);
    let d = $p.depth; while (d > 0 && !$p.node(d).isTextblock) d--;
    if (d === 0 || $p.node(d).type.spec.code) return null;
    const start = $p.start(d), off = pos - start;
    const w = wordsIn(blockText($p.node(d))).find(x => off >= x.from && off <= x.to);
    if (!w) return null;
    return { from: start + w.from, to: start + w.to, text: w.word, bad: host.spell?.on() ? host.spell.check(w.word) === false : false };
  }

  // While you type [[..., CortexUI offers notes and people to link to.
  const Suggest = Extension.create({
    name: 'cortexSuggest',
    addProseMirrorPlugins: () => [new Plugin({
      key: new PluginKey('cortexSuggest'),
      view: () => ({
        update(view) {
          const { state } = view, sel = state.selection;
          if (!sel.empty || !view.hasFocus()) return host.onSuggest(null);
          const $p = sel.$from;
          if ($p.parent.type.spec.code) return host.onSuggest(null);
          const before = $p.parent.textBetween(Math.max(0, $p.parentOffset - 120), $p.parentOffset, '\n', '￼');
          const m = before.match(/(!?)\[\[([^\[\]\n|#￼]*)$/);
          if (!m) return host.onSuggest(null);
          const from = sel.from - m[0].length, to = sel.from;
          const c = view.coordsAtPos(to);
          host.onSuggest({
            query: m[2], x: c.left, y: c.bottom,
            choose(target) {
              const after = state.doc.textBetween(to, Math.min(to + 2, $p.end()), '');
              const end = after === ']]' ? to + 2 : to;
              ed.chain().focus().insertContentAt({ from, to: end }, [{ type: 'wikiLink', attrs: { target, heading: '', alias: null, embed: !!m[1] } }, { type: 'text', text: ' ' }]).run();
            }
          });
        },
        destroy: () => host.onSuggest(null)
      }),
      props: { handleKeyDown: (view, e) => host.suggestKey(e) }
    })]
  });

  // Quick details while typing a task, the same as in the Tasks page box: "!high", "!!", "due:fri", "@tomorrow",
  // "sched:mon", "start:+3d". Typing the space after one turns it into its chip.
  const PRI_WORDS = { urgent: '🔺', '!!!': '🔺', high: '⏫', '!!': '⏫', med: '🔼', medium: '🔼', low: '🔽', lowest: '⏬' };

  // Month/day dates: "12/20", "12/20/26", "12-20-2026", "dec20", "dec-20", "20dec", "december 20" written as "december20".
  // A date with no year means its next coming occurrence.
  const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  function monthDayDate(w, fmt) {
    const mk = (mo, d, y) => {
      if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
      const now = new Date(), today = fmt(now), yr = y == null ? now.getFullYear() : y < 100 ? 2000 + y : y;
      let dt = new Date(yr, mo - 1, d); if (dt.getMonth() !== mo - 1) return null;
      if (y == null && fmt(dt) < today) dt = new Date(yr + 1, mo - 1, d);
      return fmt(dt);
    };
    const mon = s => (s.length < 3 ? 0 : MONTH_NAMES.findIndex(n => n.startsWith(s)) + 1);
    let m = w.match(/^(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2}|\d{4}))?$/);
    if (m) return mk(+m[1], +m[2], m[3] ? +m[3] : null);
    m = w.match(/^([a-z]{3,9})\.?[-\/]?(\d{1,2})(?:[-\/,](\d{2}|\d{4}))?$/);
    if (m && mon(m[1])) return mk(mon(m[1]), +m[2], m[3] ? +m[3] : null);
    m = w.match(/^(\d{1,2})[-\/]?([a-z]{3,9})\.?(?:[-\/,](\d{2}|\d{4}))?$/);
    if (m && mon(m[2])) return mk(mon(m[2]), +m[1], m[3] ? +m[3] : null);
    return null;
  }
  function parseWhen(w) {
    w = (w || '').toLowerCase().trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return w;
    if (w === 'today' || w === 'tod') return addDays(0);
    if (w === 'tomorrow' || w === 'tom' || w === 'tmr') return addDays(1);
    if (w === 'nextweek' || w === 'next-week') return addDays((8 - new Date().getDay()) % 7 || 7);
    const m = w.match(/^\+?(\d+)([dwm])$/);
    if (m) { if (m[2] === 'd') return addDays(+m[1]); if (m[2] === 'w') return addDays(7 * m[1]); const d = new Date(); d.setMonth(d.getMonth() + +m[1]); return ymd(d); }
    const i = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].findIndex(d => w.length >= 3 && w.startsWith(d) && 'sunday monday tuesday wednesday thursday friday saturday'.includes(w));
    if (i >= 0) return addDays((i - new Date().getDay() + 7) % 7 || 7);
    return monthDayDate(w, ymd);
  }
  // Shorthand left in a task line (typed without a space after it, or pasted) is turned into chips once the cursor leaves that task.
  const SHORT_RE = /(^|\s)(!(?:urgent|high|medium|med|lowest|low)|!!!?|(?:due|sched|scheduled|start|starts):[^\s]+|@[a-z0-9+\/-]+)(?=\s|$)/gi;
  function shortToMeta(tok) {
    const low = tok.toLowerCase();
    if (tok[0] === '!') { const v = PRI_WORDS[low.replace(/^!(?=[a-z])/, '')]; return v ? ['p', v] : null; }
    const [k, w] = tok[0] === '@' ? ['due', tok.slice(1)] : [low.slice(0, low.indexOf(':')), tok.slice(tok.indexOf(':') + 1)];
    const v = parseWhen(w); if (!v) return null;
    return [k === 'due' ? '📅' : k.startsWith('sched') ? '⏳' : '🛫', v];
  }
  function convertTask(tr, pos) {
    const node = tr.doc.nodeAt(pos); if (!node || node.type.name !== 'taskItem') return false;
    const para = node.firstChild; if (!para || para.type.name !== 'paragraph') return false;
    const base = pos + 2, edits = [];
    para.forEach((child, off) => {
      if (!child.isText || child.marks.some(m => m.type.spec.code || m.type.name === 'link')) return;
      for (const m of child.text.matchAll(SHORT_RE)) { const r = shortToMeta(m[2]); if (r) edits.push([base + off + m.index + m[1].length, m[2].length, r]); }
    });
    if (!edits.length) return false;
    const kinds = new Set(edits.map(e => e[2][0]));
    // Older chips of the same kind give way to the new shorthand; of several, the last one wins.
    const cuts = [];
    para.forEach((child, off) => {
      if (!child.isText) return;
      for (const m of child.text.matchAll(META_RE)) { const k = m[1] ? 'p' : m[2]; if (kinds.has(k)) cuts.push([base + off + m.index, m[0].length]); }
    });
    const seen = new Set(), ops = [];
    for (const e of [...edits].reverse()) { const k = e[2][0]; ops.push(seen.has(k) ? [e[0], e[1], ''] : [e[0], e[1], k === 'p' ? e[2][1] : `${k} ${e[2][1]}`]); seen.add(k); }
    for (const c of cuts) ops.push([c[0], c[1], '']);
    ops.sort((a, b) => b[0] - a[0]);
    for (const [at, len, text] of ops) {
      if (text) tr.insertText(text, at, at + len);
      else { const sp = tr.doc.textBetween(Math.max(base, at - 1), at, '', '￼') === ' ' ? 1 : 0; tr.delete(at - sp, at + len); }
    }
    return true;
  }
  // Typing keeps your line at eye level (about the middle of the screen) instead of pinning it to the bottom edge.
  // A line already above eye level stays where you scrolled it; a line you clicked lower down doesn't creep further down.
  const scrollerOf = el => {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const o = getComputedStyle(n).overflowY;
      if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
    }
    return null;
  };
  const Typewriter = Extension.create({
    name: 'cortexTypewriter',
    addProseMirrorPlugins: () => {
      let last = null; // { sc, y }: the caret's bottom in the scroller's content, as of the last typing or click
      const mark = view => {
        const sc = scrollerOf(view.dom); if (!sc || !view.state.selection.empty) { last = null; return; }
        try { last = { sc, y: view.coordsAtPos(view.state.selection.head).bottom - sc.getBoundingClientRect().top + sc.scrollTop }; } catch { last = null; }
      };
      return [new Plugin({
        key: new PluginKey('cortexTypewriter'),
        props: {
          // A click puts the caret somewhere new: start from there, so typing on a line low on the screen doesn't jump it up.
          handleDOMEvents: { mouseup(view) { requestAnimationFrame(() => mark(view)); return false; } },
          handleScrollToSelection(view) {
            const sel = view.state.selection;
            if (!sel.empty || !view.hasFocus()) return false;
            const sc = scrollerOf(view.dom); if (!sc) return false;
            let c; try { c = view.coordsAtPos(sel.head); } catch { return false; }
            const r = sc.getBoundingClientRect(), vv = window.visualViewport;
            const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, vv ? vv.offsetTop + vv.height : innerHeight), h = bottom - top;
            if (h < 160 || c.top < top) { last = null; return false; } // tiny view, or the line is above the view: the usual scrolling
            const eye = top + h * 0.5;
            // Where the caret was a moment ago, on screen now (counts any scrolling you did since).
            // A caret that was off screen (you scrolled up to read) comes back at eye level, not at the bottom edge.
            let was = last && last.sc === sc ? last.y - sc.scrollTop + r.top : -1;
            if (was > bottom - 24) was = -1;
            const keep = Math.max(eye, was);
            if (c.bottom > keep) sc.scrollTop += c.bottom - keep;
            mark(view);
            return true;
          }
        }
      })];
    }
  });

  const QuickMetaLeave = Extension.create({
    name: 'cortexQuickMetaLeave',
    addProseMirrorPlugins: () => [new Plugin({
      key: new PluginKey('cortexQuickMetaLeave'),
      appendTransaction(trs, oldState, newState) {
        if (!trs.some(t => t.selectionSet || t.docChanged) || trs.some(t => t.getMeta('preventUpdate') || t.getMeta('cortexQuickMeta'))) return null;
        const old = taskAt(oldState); if (old == null) return null;
        let p = old; for (const t of trs) p = t.mapping.map(p);
        if (taskAt(newState) === p) return null;
        const tr = newState.tr;
        if (!convertTask(tr, p)) return null;
        return tr.setMeta('cortexQuickMeta', true);
      }
    })]
  });

  const QuickMeta = Extension.create({
    name: 'cortexQuickMeta',
    addInputRules() {
      return [new InputRule({
        find: /(?:^|\s)(!(?:urgent|high|medium|med|lowest|low)|!!!?|(?:due|sched|scheduled|start|starts):[^\s]+|@[a-z0-9+\/-]+)[ \u00a0]$/i,
        handler: ({ state, range, match, chain }) => {
          if (taskAt(state) == null) return null;
          const tok = match[1], low = tok.toLowerCase();
          let kind, value;
          if (tok[0] === '!') { kind = 'p'; value = PRI_WORDS[low.replace(/^!(?=[a-z])/, '')]; }
          else {
            const [k, w] = tok[0] === '@' ? ['due', tok.slice(1)] : [low.slice(0, low.indexOf(':')), tok.slice(tok.indexOf(':') + 1)];
            kind = k === 'due' ? '📅' : k.startsWith('sched') ? '⏳' : '🛫';
            value = parseWhen(w);
          }
          if (!value) return null;
          // Replace the word where it was typed (keeping the space you just typed), and drop any older detail of the same kind.
          // The typed space may or may not be in the document yet, depending on how the text arrived.
          const to = state.selection.from, sp = /\s/.test(state.doc.textBetween(Math.max(0, to - 1), to, '', '￼')) && state.doc.textBetween(to - 1 - tok.length, to - 1, '', '￼') === tok ? 1 : 0;
          const from = to - sp - tok.length;
          const rep = kind === 'p' ? value : `${kind} ${value}`;
          chain().command(({ tr }) => {
            const pos = taskAt(state), base = pos + 2, para = state.doc.nodeAt(pos).firstChild, cuts = [];
            para.forEach((child, off) => {
              if (!child.isText) return;
              for (const m of child.text.matchAll(META_RE)) if (kind === 'p' ? m[1] : m[2] === kind) cuts.push([base + off + m.index - (child.text[m.index - 1] === ' ' ? 1 : 0), base + off + m.index + m[0].length]);
            });
            tr.insertText(rep + ' ', from, to);
            for (const [a, b] of cuts.reverse()) tr.delete(tr.mapping.map(a), tr.mapping.map(b));
            return true;
          }).run();
        }
      })];
    }
  });

  // Typing [ ] or [x] (with or without "- " first) at the start of a line makes a task.
  // Tiptap's own rule only works in a plain paragraph; this one also turns a bullet item into a task.
  const TaskShortcut = Extension.create({
    name: 'cortexTaskShortcut', priority: 1000,
    addInputRules() {
      return [new InputRule({
        find: /^\s*(?:[-*+]\s+)?\[([ xX/-]?)\]\s$/,
        handler: ({ state, range, match, commands }) => {
          const $f = state.doc.resolve(range.from);
          if ($f.parent.type.name !== 'paragraph') return null;
          const status = charStatus(match[1] || ' '), checked = status === 'done', d = $f.depth;
          commands.deleteRange(range);
          if (d >= 2 && $f.node(d - 1).type.name === 'taskItem') { commands.updateAttributes('taskItem', { checked, status }); return; }
          const inBullet = d >= 2 && $f.node(d - 1).type.name === 'listItem';
          // Built by hand: Tiptap's list commands would merge this one item into the list around it.
          commands.command(({ tr }) => {
            const S = tr.doc.type.schema, at = range.from;
            let $a = tr.doc.resolve(at), start, end, content;
            if (inBullet) {
              // Split the bullet list around this item, so only it becomes a task.
              const idx = $a.index(d - 2), count = $a.node(d - 2).childCount;
              if (idx < count - 1) tr.split($a.after(d - 1), 1);
              if (idx > 0) tr.split($a.before(d - 1), 1);
              $a = tr.doc.resolve(tr.mapping.map(at));
              start = $a.before(d - 2); end = $a.after(d - 2); content = $a.node(d - 1).content;
            } else { start = $a.before(d); end = $a.after(d); content = $a.parent; }
            tr.replaceWith(start, end, S.nodes.taskList.create(null, S.nodes.taskItem.create({ checked, status }, content)));
            tr.setSelection(TextSelection.near(tr.doc.resolve(start + 3)));
            // Join with a task list right before or after, so tasks typed one after another stay one list.
            const after = tr.doc.resolve(start).nodeAfter, endPos = start + after.nodeSize;
            if (tr.doc.resolve(endPos).nodeAfter?.type.name === 'taskList') tr.join(endPos);
            if (tr.doc.resolve(start).nodeBefore?.type.name === 'taskList') tr.join(start);
            return true;
          });
        }      })];
    }
  });


  // Task details (priority, due and other dates) show as small chips. Click a date to change it, or a priority to pick another.
  const TaskMeta = Extension.create({
    name: 'cortexTaskMeta',
    addProseMirrorPlugins: () => [new Plugin({
      key: new PluginKey('cortexTaskMeta'),
      props: {
        decorations(state) {
          const decos = [], today = ymd(new Date());
          state.doc.descendants((node, pos) => {
            if (node.type.name !== 'taskItem') return;
            const para = node.firstChild, open = !['done', 'cancelled'].includes(statusOf(node.attrs));
            if (!para || para.type.name !== 'paragraph') return;
            para.forEach((child, off) => {
              if (!child.isText || child.marks.some(m => m.type.spec.code)) return;
              for (const m of child.text.matchAll(META_RE)) {
                const from = pos + 2 + off + m.index, to = from + m[0].length;
                if (m[1]) { decos.push(Decoration.inline(from, to, { class: 'tkm tkp tkp' + PRIORITIES.findIndex(p => p[0] === m[1]), title: PRIORITIES.find(p => p[0] === m[1])[1] + ' priority' })); continue; }
                const when = open && (m[2] === '📅' || m[2] === '⏳') ? (m[3] < today ? ' late' : m[3] === today ? ' now' : '') : '';
                decos.push(Decoration.inline(from, to, { class: 'tkm tkd' + when, 'data-sign': m[2], title: ({ '📅': 'Due', '⏳': 'Scheduled', '🛫': 'Starts', '✅': 'Done', '❌': 'Cancelled', '➕': 'Created' })[m[2]] + ' ' + m[3] }));
              }
            });
          });
          return DecorationSet.create(state.doc, decos);
        }
      }
    })]
  });
  // A little list that pops up under a chip.
  const pop = document.createElement('div'); pop.className = 'slashmenu tkpop'; pop.hidden = true; document.body.append(pop);
  let popDone = null;
  function closePop() { pop.hidden = true; popDone = null; }
  pop.addEventListener('mousedown', e => { const b = e.target.closest('.sopt'); if (!b) return; e.preventDefault(); const f = popDone; closePop(); f && f(b.dataset.v); });
  document.addEventListener('mousedown', e => { if (!pop.hidden && !pop.contains(e.target)) closePop(); }, true);
  function showPop(rect, items, done) {
    pop.innerHTML = items.map(([v, t, d]) => `<button type="button" class="sopt" data-v="${escH(v)}"><b>${escH(t)}</b>${d ? `<small>${escH(d)}</small>` : ''}</button>`).join('');
    pop.hidden = false; popDone = done;
    pop.style.left = Math.max(8, Math.min(rect.left, innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = (rect.bottom + pop.offsetHeight + 8 > innerHeight ? rect.top - pop.offsetHeight - 6 : rect.bottom + 4) + 'px';
  }
  // Replace the text between from and to (a chip) with text, or remove it (and the space before it) when text is empty.
  function replaceChip(from, to, text) {
    const { state } = ed, before = state.doc.textBetween(Math.max(0, from - 1), from, '', '');
    if (!text) from -= before === ' ' ? 1 : 0;
    ed.chain().focus(undefined, { scrollIntoView: false }).command(({ tr }) => { text ? tr.insertText(text, from, to) : tr.delete(from, to); return true; }).run();
  }
  function dateMenu(rect, current, done) {
    const day = k => addDays(k), wd = k => new Date(Date.now() + k * 864e5).toLocaleDateString(undefined, { weekday: 'short' });
    const nextMon = (8 - new Date().getDay()) % 7 || 7;
    showPop(rect, [['0', 'Today', wd(0)], ['1', 'Tomorrow', wd(1)], [String(nextMon), 'Next week', 'Monday'], ['pick', 'Pick a date…', current || ''], ['', 'No date', '']], v => {
      if (v !== 'pick') return done(v === '' ? '' : day(+v));
      const i = document.createElement('input'); i.type = 'date'; i.value = current || ymd(new Date()); i.className = 'tkpick';
      i.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.bottom}px;width:1px;height:1px;opacity:0;border:0;padding:0`;
      document.body.append(i);
      const fin = () => { i.remove(); };
      i.addEventListener('change', () => { if (i.value) done(i.value); fin(); });
      i.addEventListener('blur', () => setTimeout(fin, 300));
      i.focus(); try { i.showPicker(); } catch { i.style.cssText += ';width:auto;height:auto;opacity:1;z-index:99'; }
    });
  }
  function chipClick(view, el) {
    const from = view.posAtDOM(el, 0), to = from + el.textContent.length, r = el.getBoundingClientRect();
    if (el.classList.contains('tkp')) {
      showPop(r, [...PRIORITIES.map(([e, t]) => [e, e + ' ' + t, '']), ['', 'No priority', '']], v => replaceChip(from, to, v));
      return true;
    }
    const sign = el.dataset.sign, cur = (el.textContent.match(/\d{4}-\d{2}-\d{2}/) || [])[0];
    dateMenu(r, cur, v => replaceChip(from, to, v ? `${sign} ${v}` : ''));
    return true;
  }
  // Add or replace a detail on the task around the cursor. kind: 'p' for priority, or a date sign such as 📅.
  function setMeta(tr, kind, value) {
    const pos = taskAt(tr); if (pos == null) return false;
    const para = tr.doc.nodeAt(pos).firstChild, base = pos + 2, cuts = [];
    para.forEach((child, off) => {
      if (!child.isText) return;
      for (const m of child.text.matchAll(META_RE)) if (kind === 'p' ? m[1] : m[2] === kind) cuts.push([base + off + m.index - (child.text[m.index - 1] === ' ' ? 1 : 0), base + off + m.index + m[0].length]);
    });
    for (const [a, b] of cuts.reverse()) tr.delete(a, b);
    if (!value) return true;
    const p2 = tr.doc.nodeAt(pos).firstChild, end = base + p2.content.size;
    let at = end; // dates go after the text; ✅ stays last
    p2.forEach((child, off) => { if (child.isText) { const m = child.text.match(/ ?(✅|❌)️? ?\d{4}-\d{2}-\d{2}/u); if (m && at === end) at = base + off + m.index; } });
    // Exactly one space before the new detail.
    let sp = at;
    while (sp > base && /\s/.test(tr.doc.textBetween(sp - 1, sp, '', '￼'))) sp--;
    if (sp < at) { tr.delete(sp, at); at = sp; }
    tr.insertText(`${at > base ? ' ' : ''}${kind === 'p' ? value : kind + ' ' + value}`, at);
    return true;
  }
  const metaCmd = (kind, value) => c => c.command(({ tr }) => setMeta(tr, kind, value));
  const statusCmd = st => c => c.command(({ tr }) => { const pos = taskAt(tr); return pos != null && setStatus(tr, pos, st); });

  // Code blocks: "```sql" then Enter starts a SQL block (Tiptap only reacts to a space), and typing a
  // language name alone on the first line of a plain block, then Enter, sets the language instead.
  const CodeEnter = Extension.create({
    name: 'cortexCodeEnter', priority: 1001,
    addKeyboardShortcuts() {
      return {
        Enter: ({ editor }) => {
          const { state } = editor, { $from, empty } = state.selection;
          if (!empty) return false;
          const node = $from.parent, text = node.textContent;
          if (node.type.name === 'paragraph') {
            const m = text.match(/^(```|~~~)([\w+#-]*)\s*$/);
            if (!m || $from.parentOffset !== node.content.size) return false;
            const lang = m[2].toLowerCase();
            return editor.chain().command(({ tr }) => {
              const pos = $from.before();
              tr.replaceWith(pos, pos + node.nodeSize, state.schema.nodes.codeBlock.create({ language: lang && lowlight.registered(lang) ? lang : (lang || null) }));
              tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
              return true;
            }).run();
          }
          if (node.type.name === 'codeBlock' && !node.attrs.language) {
            const lang = text.trim().toLowerCase();
            if (!lang || text.includes('\n') || !lowlight.registered(lang)) return false;
            return editor.chain().command(({ tr }) => {
              const pos = $from.before();
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, language: lang });
              tr.delete(pos + 1, pos + 1 + node.content.size);
              return true;
            }).run();
          }
          return false;
        }
      };
    }
  });

  // Type / for a menu of things to insert: headings, lists, tasks, quotes, code, tables...
  const SLASH = [
    { k: 'text', t: 'Text', d: 'Plain paragraph', run: c => c.setParagraph() },
    { k: 'h1', t: 'Heading 1', d: 'Big section title', run: c => c.setHeading({ level: 1 }) },
    { k: 'h2', t: 'Heading 2', d: 'Medium section title', run: c => c.setHeading({ level: 2 }) },
    { k: 'h3', t: 'Heading 3', d: 'Small section title', run: c => c.setHeading({ level: 3 }) },
    { k: 'bullet list', t: 'Bulleted list', d: 'A simple list', run: c => c.toggleBulletList() },
    { k: 'numbered list ordered', t: 'Numbered list', d: 'A list with numbers', run: c => c.toggleOrderedList() },
    { k: 'task todo checkbox', t: 'Task list', d: 'Things to tick off', run: c => c.toggleTaskList() },
    { k: 'quote', t: 'Quote', d: 'Set text apart', run: c => c.toggleBlockquote() },
    { k: 'highlight mark', t: 'Highlight', d: 'Type ==text== or right-click text', run: c => c.toggleHighlight() },
    { k: 'code', t: 'Code block', d: 'Monospaced text', run: c => c.toggleCodeBlock() },
    { k: 'table', t: 'Table', d: '3 × 3 table', run: c => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) },
    { k: 'divider line hr', t: 'Divider', d: 'A line across', run: c => c.setHorizontalRule() },
    { k: 'link note person wikilink', t: 'Link to a note or person', d: 'Same as typing [[', run: c => c.insertContent('[[') },
    { k: 'image picture photo file', t: 'Image or file', d: 'Upload from your device', run: c => (host.pickFiles && host.pickFiles(), c) },
    { task: 1, k: 'due date today', t: 'Due today', d: '📅 ' + addDays(0), run: c => metaCmd('📅', addDays(0))(c) },
    { task: 1, k: 'due date tomorrow', t: 'Due tomorrow', d: '📅 ' + addDays(1), run: c => metaCmd('📅', addDays(1))(c) },
    { task: 1, k: 'due date next week', t: 'Due next week', d: 'Monday', run: c => metaCmd('📅', addDays((8 - new Date().getDay()) % 7 || 7))(c) },
    { task: 1, k: 'due date pick calendar', t: 'Due date…', d: 'Pick from a calendar', run: c => (setTimeout(() => { const r = ed.view.coordsAtPos(ed.state.selection.from); dateMenuAt(r); }, 0), c) },
    { task: 1, k: 'scheduled date start', t: 'Scheduled for…', d: 'When you plan to do it', run: c => (setTimeout(() => { const r = ed.view.coordsAtPos(ed.state.selection.from); dateMenuAt(r, '⏳'); }, 0), c) },
    ...PRIORITIES.map(([e, t], i) => ({ task: 1, k: 'priority important ' + t.toLowerCase() + (i < 2 ? ' urgent high' : ''), t: `Priority: ${t}`, d: e, run: c => metaCmd('p', e)(c) })),
    { task: 1, k: 'status in progress doing started active', t: 'Mark in progress', d: 'Shows as started', run: c => statusCmd('doing')(c) },
    { task: 1, k: 'status cancel cancelled drop', t: 'Cancel task', d: 'Keeps it, crossed out', run: c => statusCmd('cancelled')(c) },
    { task: 1, k: 'status open reopen todo', t: 'Reopen task', d: 'Back to not done', run: c => statusCmd('todo')(c) },
    { k: 'date today', t: "Today's date", d: 'Links to today', run: c => c.insertContent([{ type: 'wikiLink', attrs: { target: localDate(), heading: '', alias: null, embed: false } }, { type: 'text', text: ' ' }]) }
  ];
  // Extra entries from CortexUI, such as "New person". Picking one starts a [[ link and tells CortexUI what kind of thing to create.
  const extras = (host.slashItems ? host.slashItems() : []).map(x => ({ k: x.k, t: x.t, d: x.d, run: c => { x.start && x.start(); return c.insertContent('[['); } }));
  SLASH.splice(SLASH.findIndex(x => x.k.startsWith('link note')), 0, ...extras);
  function dateMenuAt(r, sign = '📅') {
    const rect = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    dateMenu(rect, '', v => ed.chain().focus().command(({ tr }) => setMeta(tr, sign, v)).run());
  }
  function localDate() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  const menu = document.createElement('div'); menu.className = 'slashmenu'; menu.hidden = true; menu.setAttribute('role', 'listbox');
  document.body.append(menu);
  let sl = null, slGone = -1; // the open menu { from, to, items, sel }; where Escape closed it
  function closeSlash() { sl = null; menu.hidden = true; }
  function pickSlash(i) {
    const it = sl?.items[i]; if (!it) return;
    const { from, to } = sl; closeSlash();
    it.run(ed.chain().focus().deleteRange({ from, to })).run();
  }
  function paintSlash() {
    menu.innerHTML = sl.items.map((it, i) => `<button type="button" class="sopt${i === sl.sel ? ' on' : ''}" data-i="${i}"><b>${it.t}</b><small>${it.d}</small></button>`).join('');
    menu.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }
  menu.addEventListener('mousedown', e => { const b = e.target.closest('.sopt'); if (b) { e.preventDefault(); pickSlash(+b.dataset.i); } });
  const Slash = Extension.create({
    name: 'cortexSlash',
    addProseMirrorPlugins: () => [new Plugin({
      key: new PluginKey('cortexSlash'),
      view: () => ({
        update(view) {
          const { state } = view, sel = state.selection;
          if (!sel.empty || !view.hasFocus() || sel.$from.parent.type.spec.code) return closeSlash();
          const $p = sel.$from, before = $p.parent.textBetween(Math.max(0, $p.parentOffset - 40), $p.parentOffset, '\n', '￼');
          const m = before.match(/(?:^|\s)\/([a-z0-9 ]{0,20})$/i);
          if (!m || /\s{2}|^\s/.test(m[1])) return closeSlash();
          const q = m[1].toLowerCase().trim();
          const inTask = taskAt(state) != null;
          const items = SLASH.filter(it => (!it.task || inTask) && (!q || (it.t + ' ' + it.k).toLowerCase().split(/\s+/).some(w => w.startsWith(q)) || it.t.toLowerCase().includes(q)));
          if (!items.length) return closeSlash();
          const from = sel.from - m[1].length - 1;
          if (from === slGone) return closeSlash();
          const keep = sl && sl.from === from ? Math.min(sl.sel, items.length - 1) : 0;
          sl = { from, to: sel.from, items, sel: keep };
          paintSlash(); menu.hidden = false;
          const c = view.coordsAtPos(sel.from), h = menu.offsetHeight, w = menu.offsetWidth;
          menu.style.left = Math.max(8, Math.min(c.left, innerWidth - w - 8)) + 'px';
          menu.style.top = (c.bottom + h + 8 > innerHeight ? c.top - h - 6 : c.bottom + 6) + 'px';
        },
        destroy: () => { closeSlash(); menu.remove(); }
      }),
      props: {
        handleKeyDown(view, e) {
          if (!sl) return false;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { sl.sel = (sl.sel + (e.key === 'ArrowDown' ? 1 : sl.items.length - 1)) % sl.items.length; paintSlash(); return true; }
          if (e.key === 'Enter' || e.key === 'Tab') { pickSlash(sl.sel); return true; }
          if (e.key === 'Escape') { slGone = sl.from; closeSlash(); return true; }
          return false;
        },
        handleDOMEvents: { blur() { closeSlash(); return false; } }
      }
    })]
  });

  // ---------- right-click: what the menu acts on ----------
  // The selection when the click lands inside it; otherwise the whole block (paragraph, heading, list item line) clicked on.
  function ctxRange(view, e) {
    const { state } = view, sel = state.selection;
    const at = view.posAtCoords({ left: e.clientX, top: e.clientY });
    if (!sel.empty && sel instanceof TextSelection && (!at || (at.pos >= sel.from - 1 && at.pos <= sel.to + 1))) return { from: sel.from, to: sel.to, block: false };
    if (!at) return null;
    const $p = state.doc.resolve(at.pos);
    let d = $p.depth; while (d > 0 && !$p.node(d).isTextblock) d--;
    if (d === 0 || $p.node(d).type.spec.code) return null;
    const from = $p.start(d), to = $p.end(d);
    if (from === to) return null;
    return { from, to, block: true };
  }
  const HL = () => ed.schema.marks.highlight;
  function rangeInfo(from, to) {
    const { doc } = ed.state;
    const text = doc.textBetween(from, to, '\n', n => (n.type.name === 'wikiLink' ? (n.attrs.alias || n.attrs.target) : ''));
    let blocks = 0, all = true, any = false;
    doc.nodesBetween(from, to, (n, pos) => {
      if (n.isTextblock) blocks++;
      if (n.isInline && (n.isText || n.type.name === 'wikiLink')) { const on = HL().isInSet(n.marks); if (on) any = true; else if (n.isText && n.text.trim()) all = false; }
    });
    const $f = doc.resolve(from), $t = doc.resolve(to);
    const whole = $f.parentOffset === 0 && $t.parentOffset === $t.parent.content.size;
    return { text, blocks, whole, highlighted: any && all, md: mdOf(from, to) };
  }
  // The markdown of part of the note, for moving it into a new page or object.
  function mdOf(from, to) {
    try {
      const slice = ed.state.doc.slice(from, to);
      let content = slice.content;
      // Loose inline content (part of one paragraph) needs a paragraph around it to be written out.
      if (content.firstChild?.isInline) content = Fragment.from(ed.schema.nodes.paragraph.create(null, content));
      const doc = ed.schema.topNodeType.createAndFill(null, content) || ed.schema.topNodeType.create(null, content);
      return clean(ed.markdown.serialize(doc.toJSON())).trim();
    } catch { return ed.state.doc.textBetween(from, to, '\n\n', '').trim(); }
  }
  // Every textblock the range touches, as one NodeRange at the level that holds them all.
  function blockRange(from, to) {
    const { doc } = ed.state, $f = doc.resolve(from), $t = doc.resolve(to);
    return $f.blockRange($t);
  }
  // Every block the range touches becomes one code block, its lines kept.
  function toCode(from, to, language) {
    ed.chain().focus().command(({ tr }) => {
      const r = blockRange(from, to); if (!r) return false;
      const lines = [];
      tr.doc.nodesBetween(r.start, r.end, n => { if (n.isTextblock) { lines.push(n.textContent); return false; } });
      const txt = lines.join('\n');
      tr.replaceRangeWith(r.start, r.end, ed.schema.nodes.codeBlock.create({ language: language || null }, txt ? ed.schema.text(txt) : null));
      return true;
    }).run();
  }
  // Ways a range can be turned into other formatting. Block kinds act on every block the range touches.
  function format(from, to, kind, opt) {
    const c = () => ed.chain().focus().setTextSelection({ from, to });
    const inList = () => { const $f = ed.state.doc.resolve(from); for (let d = $f.depth; d > 0; d--) { const n = $f.node(d).type.name; if (n === 'bulletList' || n === 'orderedList' || n === 'taskList') return n; } return ''; };
    const list = name => { const cur = inList(); if (cur === name) return; const ch = c(); if (cur) ch.clearNodes(); ch[{ bulletList: 'toggleBulletList', orderedList: 'toggleOrderedList', taskList: 'toggleTaskList' }[name]]().run(); };
    switch (kind) {
      case 'text': return c().clearNodes().setParagraph().run();
      case 'h1': case 'h2': case 'h3': case 'h4': return c().clearNodes().setHeading({ level: +kind[1] }).run();
      case 'bullet': return list('bulletList');
      case 'ordered': return list('orderedList');
      case 'task': return list('taskList');
      case 'quote': return c().clearNodes().setBlockquote().run();
      case 'code': return toCode(from, to, opt);
      case 'bold': return c().toggleBold().run();
      case 'italic': return c().toggleItalic().run();
      case 'strike': return c().toggleStrike().run();
      case 'icode': return c().toggleCode().run();
      case 'highlight': return c().toggleHighlight().run();
      case 'clear': return c().unsetAllMarks().run();
    }
  }

  const ed = new Editor({
    element: el,
    extensions: [
      StarterKit.configure({ codeBlock: false, link: { openOnClick: false, autolink: true, linkOnPaste: true, HTMLAttributes: { rel: 'noopener noreferrer', target: null } } }),
      Markdown.configure({ markedOptions: { gfm: true, breaks: false } }),
      CortexTaskList, CortexTaskItem.configure({ nested: true }), TaskMeta,
      TableKit.configure({ table: { resizable: false } }),
      CortexCode, CodeEnter, CortexImage, WikiLink, Tags, Spell, Suggest, TaskShortcut, QuickMeta, QuickMetaLeave, Slash, Highlight, fold.ext, Typewriter,
      Placeholder.configure({ placeholder: host.placeholder || 'Start writing…' })
    ],
    content: host.markdown || '', contentType: 'markdown',
    editorProps: {
      attributes: { class: 'md rich-doc', spellcheck: host.spell ? 'false' : 'true' },
      handleClickOn(view, pos, node, nodePos, e, direct) {
        if (node.type.name === 'wikiLink' && direct && !node.attrs.embed) { e.preventDefault(); host.onOpen(node.attrs.target, node.attrs.heading, e.ctrlKey || e.metaKey); return true; }
        return false;
      },
      handleClick(view, pos, e) {
        const k = e.target.closest?.('.tkm');
        if (k) return chipClick(view, k);
        const t = e.target.closest?.('.tag');
        if (t) { host.onTag(t.dataset.tag); return true; }
        const a = e.target.closest?.('a[href]:not(.wl)');
        if (a && /^https?:|^mailto:|^tel:/i.test(a.getAttribute('href'))) { window.open(a.href, '_blank', 'noopener'); return true; }
        return false;
      },
      handleDOMEvents: {
        // Right-click: CortexUI's own menu (highlight, convert to…) for the selection, or for the block under the pointer.
        // Shift + right-click still gives the browser's menu (spelling suggestions and the like).
        contextmenu(view, e) {
          if (!host.onContextMenu || e.shiftKey || !view.editable) return false;
          if (e.target.closest?.('.gimg,.gfile-wrap,.codelang,table')) return false;
          let r = ctxRange(view, e); if (!r) return false;
          // The word under the pointer, for spelling suggestions and synonyms. A misspelled word becomes the range itself.
          const at = view.posAtCoords({ left: e.clientX, top: e.clientY });
          let word = at ? wordAt(view.state, at.pos) : null;
          if (!r.block) { const sw = wordAt(view.state, r.from); word = sw && sw.from === r.from && sw.to === r.to ? sw : null; }
          else if (word?.bad) r = { from: word.from, to: word.to, block: false };
          e.preventDefault();
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, r.from, r.to)));
          view.focus();
          host.onContextMenu({ x: e.clientX, y: e.clientY, ...r, ...rangeInfo(r.from, r.to), word });
          return true;
        },
        auxclick(view, e) { const a = e.target.closest?.('a.wl'); if (a && e.button === 1) { e.preventDefault(); host.onOpen(a.dataset.t, a.dataset.h, true); return true; } return false; }
      },
      // Pasted files are uploaded by CortexUI and attached at the cursor.
      handlePaste(view, e) { const f = [...(e.clipboardData?.files || [])]; return f.length ? host.onFiles(f) : false; },
      // Dropped files are attached where they are dropped.
      handleDrop(view, e) {
        const f = [...(e.dataTransfer?.files || [])]; if (!f.length) return false;
        const at = view.posAtCoords({ left: e.clientX, top: e.clientY });
        if (at) try { view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos)))); } catch {}
        return host.onFiles(f) !== false;
      }
    },
    onUpdate: () => host.onChange(clean(ed.getMarkdown())),
    onFocus: () => host.onFocus && host.onFocus()
  });

  return {
    editor: ed,
    getMarkdown: () => clean(ed.getMarkdown()),
    // Replace the whole document without counting it as an edit. Keeps the cursor where it was when it can.
    setMarkdown(md) {
      const { from, to } = ed.state.selection, had = ed.isFocused;
      fold.quiet = true;
      try {
        ed.commands.setContent(md, { contentType: 'markdown', emitUpdate: false });
        ed.view.dispatch(ed.state.tr.setMeta(foldKey, { reload: true }));
      } finally { fold.quiet = false; }
      if (had) { const max = ed.state.doc.content.size; try { ed.commands.setTextSelection({ from: Math.min(from, max), to: Math.min(to, max) }); } catch {} }
    },
    focus: (where = 'end') => ed.commands.focus(where),
    insertEmbed(target) { ed.chain().focus().insertContent([{ type: 'wikiLink', attrs: { target, heading: '', alias: null, embed: true } }, { type: 'hardBreak' }]).run(); },
    refreshLinks() { for (const v of linkViews) v.paint(); },
    // ---- for CortexUI's right-click menu ----
    rangeInfo,
    format,
    setHighlight(from, to, on) { const ch = ed.chain().focus().setTextSelection({ from, to }); (on ? ch.setHighlight() : ch.unsetHighlight()).run(); },
    // Put a [[link]] where the range was (the text moved into a new page or object).
    replaceWithLink(from, to, target) {
      const { doc } = ed.state, $f = doc.resolve(from), $t = doc.resolve(to);
      const link = { type: 'wikiLink', attrs: { target, heading: '', alias: null, embed: false } };
      if ($f.sameParent($t)) return ed.chain().focus().insertContentAt({ from, to }, [link]).run();
      // Several blocks: they collapse into one line holding the link.
      ed.chain().focus().command(({ tr }) => { tr.delete(from, to); return true; }).insertContentAt(from, [link]).run();
    },
    // Swap a word for another (spelling suggestion or synonym), keeping its styling.
    replaceText(from, to, text) { ed.chain().focus().command(({ tr }) => { tr.insertText(text, from, to); return true; }).run(); },
    // Redraw the spelling underlines (after the dictionary or the on/off setting changed).
    refreshSpell() { if (!ed.isDestroyed) ed.view.dispatch(ed.state.tr.setMeta(spellKey, 1)); },
    wordAt: pos => wordAt(ed.state, pos),
    removeRange(from, to) {
      const { doc } = ed.state, $f = doc.resolve(from), $t = doc.resolve(to);
      // A whole block goes away entirely, not leaving an empty line behind.
      if ($f.parentOffset === 0 && $t.parentOffset === $t.parent.content.size && $f.sameParent($t)) {
        let d = $f.depth; if (d > 1 && ['listItem', 'taskItem'].includes($f.node(d - 1).type.name) && $f.node(d - 1).childCount === 1) d--;
        return ed.chain().focus().command(({ tr }) => { tr.delete($f.before(d), $f.after(d)); return true; }).run();
      }
      ed.chain().focus().deleteRange({ from, to }).run();
    },
    // Scroll to the n-th highlight of the note (counting from 0) and flash it.
    jumpToHighlight(n, text) {
      const runs = []; let last = null;
      ed.state.doc.descendants((node, pos, parent) => {
        if (!node.isInline) return;
        const on = HL().isInSet(node.marks);
        if (on && last && last.parent === parent && last.to === pos) { last.to = pos + node.nodeSize; last.text += node.textContent || ''; return; }
        if (on) { last = { parent, from: pos, to: pos + node.nodeSize, text: node.textContent || '' }; runs.push(last); } else last = null;
      });
      let r = runs[n];
      if (text && (!r || r.text.trim() !== text.trim())) r = runs.find(x => x.text.trim() === text.trim()) || r;
      if (!r) return false;
      foldReveal(ed, r.from);
      ed.chain().focus(undefined, { scrollIntoView: false }).setTextSelection(r.to).run();
      const dom = ed.view.domAtPos(r.from).node, el = dom.nodeType === 1 ? dom : dom.parentElement;
      el?.scrollIntoView?.({ block: 'center' });
      setTimeout(() => {
        const a = ed.view.coordsAtPos(r.from), b = ed.view.coordsAtPos(r.to), f = document.createElement('div');
        const top = Math.min(a.top, b.top), bottom = Math.max(a.bottom, b.bottom), left = a.top === b.top ? a.left : ed.view.dom.getBoundingClientRect().left;
        const right = a.top === b.top ? b.right : ed.view.dom.getBoundingClientRect().right;
        f.className = 'tkflash'; f.style.cssText = `position:fixed;left:${left - 4}px;top:${top - 2}px;width:${right - left + 8}px;height:${bottom - top + 4}px`;
        document.body.append(f); setTimeout(() => f.remove(), 1600);
      }, 60);
      return true;
    },

    // Put the cursor on the n-th task of the note (counting from 0, in document order) and scroll to it.
    jumpToTask(n) {
      let at = null, i = 0;
      ed.state.doc.descendants((node, pos) => { if (at != null) return false; if (node.type.name === 'taskItem') { if (i++ === n) { at = pos; return false; } } });
      if (at == null) return false;
      foldReveal(ed, at);
      const para = ed.state.doc.nodeAt(at).firstChild;
      ed.chain().focus(undefined, { scrollIntoView: false }).setTextSelection(at + 2 + (para ? para.content.size : 0)).run();
      const dom = ed.view.nodeDOM(at);
      if (dom) {
        dom.scrollIntoView({ block: 'center' });
        // A short highlight drawn over the task (outside the editor, so the editor does not redraw it away).
        const r = dom.getBoundingClientRect(), f = document.createElement('div');
        f.className = 'tkflash'; f.style.cssText = `position:fixed;left:${r.left - 4}px;top:${r.top - 2}px;width:${r.width + 8}px;height:${Math.min(r.height, 40) + 4}px`;
        document.body.append(f); setTimeout(() => f.remove(), 1600);
      }
      return true;
    },
    // Scroll to a heading by its text.
    jumpTo(text) {
      let at = null;
      ed.state.doc.descendants((n, pos) => { if (at == null && n.type.name === 'heading' && n.textContent.trim().toLowerCase() === text.trim().toLowerCase()) at = pos; });
      if (at == null) return false;
      foldReveal(ed, at);
      ed.commands.setTextSelection(at + 1);
      const dom = ed.view.nodeDOM(at); dom?.scrollIntoView?.({ block: 'start' });
      return true;
    },
    destroy: () => { closePop(); pop.remove(); ed.destroy(); }
  };
}
