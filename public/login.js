'use strict';
// The CortexUI sign-in page. Signing in sets a session cookie; then the page goes back to where you were heading.
(() => {
  const $ = s => document.querySelector(s);
  // Only a path on this server, never another site.
  const nx = new URLSearchParams(location.search).get('next') || '';
  // The part after # (which page to open) never reaches the server, so it is added back here.
  const next = (/^\/(?!\/)[^\\]*$/.test(nx) ? nx : './') + (location.hash || '');
  fetch('api/theme', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(t => {
    if (!t) return;
    if (window.CortexTheme) CortexTheme.apply(t.accent);
    if (t.auth === false) location.replace(next);
  }).catch(() => {});
  try { const u = JSON.parse(localStorage.getItem('cortexui.lastUser') || 'null'); if (typeof u === 'string' && u) { $('#u').value = u; $('#p').focus(); } } catch {}
  $('#show').addEventListener('click', () => {
    const on = $('#p').type === 'password';
    $('#p').type = on ? 'text' : 'password';
    $('#show').setAttribute('aria-pressed', String(on));
    $('#show').setAttribute('aria-label', on ? 'Hide password' : 'Show password');
    $('#show').title = on ? 'Hide password' : 'Show password';
    $('#p').focus();
  });
  const fail = msg => {
    $('#err').textContent = msg; $('#err').hidden = false;
    const c = $('.card'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
  };
  $('#f').addEventListener('submit', async e => {
    e.preventDefault();
    const user = $('#u').value.trim(), password = $('#p').value;
    if (!user) { $('#u').focus(); return fail('Enter your username.'); }
    if (!password) { $('#p').focus(); return fail('Enter your password.'); }
    $('#go').disabled = true; $('#go').textContent = 'Signing in…'; $('#err').hidden = true;
    try {
      const r = await fetch('api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, password, remember: $('#k').checked }) });
      if (r.ok) {
        try { localStorage.setItem('cortexui.lastUser', JSON.stringify(user)); } catch {}
        location.replace(next); return;
      }
      fail((await r.text()) || 'Could not sign in.');
      $('#p').select();
    } catch { fail('Could not reach CortexUI. Check the connection and try again.'); }
    $('#go').disabled = false; $('#go').textContent = 'Sign in';
  });
})();
