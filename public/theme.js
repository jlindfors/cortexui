'use strict';
// CortexUI theme colour. One accent colour (chosen in Settings) gives the whole family of shades the app uses:
// links and buttons, the sidebar's dark tint, its text and its hover colours. No colour set = the built-in blue.
// Used by the app and by the sign-in page (global CortexTheme).
(function (root) {
  const DEFAULT = '#6eaaff';
  // A palette that reads well on the near-black page. Name, colour.
  const PALETTE = [
    ['Blue', '#6eaaff'], ['Sky', '#5ccbf2'], ['Cyan', '#45d4e0'], ['Teal', '#4fd1b5'], ['Green', '#5fd08a'],
    ['Lime', '#a6d96a'], ['Gold', '#e8c547'], ['Amber', '#f2b66b'], ['Coral', '#ff8a65'], ['Rose', '#ff7a8a'],
    ['Pink', '#f28ab5'], ['Orchid', '#d08bf0'], ['Violet', '#b18cff'], ['Indigo', '#8b9cff'], ['Slate', '#a9b4c6']
  ];
  const HEX = /^#[0-9a-f]{6}$/i;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function hsl(hex) {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    let h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
    }
    return { h, s: s * 100, l: l * 100 };
  }
  function hex(h, s, l) {
    s /= 100; l /= 100;
    const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
    return '#' + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, '0')).join('');
  }
  // The shades, as CSS variables. Light enough to read on near-black, the sidebar a very dark tint of the same hue.
  function shades(accent) {
    const { h, s, l } = hsl(accent), sa = clamp(s, 0, 100), tint = Math.min(sa, 55);
    const L = clamp(l, 58, 78);
    return {
      '--leaf': hex(h, sa, L),
      '--sprout': hex(h, sa, Math.min(L + 3, 82)),
      '--moss': hex(h, tint, 9),
      '--moss2': hex(h, tint * 0.95, 16),
      '--mossHover': hex(h, tint, 25),
      '--mossInk': hex(h, Math.min(sa, 75), 94),
      '--mossMuted': hex(h, Math.min(sa, 36), 72),
      '--onAccent': hex(h, tint, 9)
    };
  }
  // Put the colour on the page (or take it off for the default) and remember it in this browser, so the next
  // page load shows it straight away instead of flashing the default first.
  function apply(accent) {
    const ok = HEX.test(String(accent || '')) && String(accent).toLowerCase() !== DEFAULT;
    let st = document.getElementById('cortexTheme');
    if (!ok) { st?.remove(); } else {
      if (!st) { st = document.createElement('style'); st.id = 'cortexTheme'; document.head.append(st); }
      const v = shades(accent);
      st.textContent = ':root{' + Object.entries(v).map(([k, c]) => `${k}:${c}`).join(';') + '}';
    }
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = ok ? shades(accent)['--moss'] : '#0b1324';
    try { if (ok) localStorage.setItem('cortexui.accent', accent); else localStorage.removeItem('cortexui.accent'); } catch {}
  }
  const saved = () => { try { return localStorage.getItem('cortexui.accent'); } catch { return null; } };
  root.CortexTheme = { DEFAULT, PALETTE, shades, apply, saved, valid: c => HEX.test(String(c || '')) };
  // Before anything paints: the colour this browser last saw.
  if (typeof document !== 'undefined') { const c = saved(); if (c) apply(c); }
})(typeof window !== 'undefined' ? window : globalThis);
