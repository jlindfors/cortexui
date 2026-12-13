// Shown by the service worker when the CortexUI server can't be reached. Reloads by itself once it is back.
const retry = () => fetch('healthz', { cache: 'no-store' }).then(r => { if (r.ok) location.reload(); }).catch(() => {});
document.getElementById('retry').addEventListener('click', () => location.reload());
setInterval(retry, 5000);
window.addEventListener('online', retry);
