// Keep recovery available even if the catalog bundle cannot be downloaded.
const startup = document.querySelector('#startup');
function retry(message) {
  if (!startup?.isConnected) return;
  startup.querySelector('p').textContent = message;
  startup.querySelector('button').hidden = false;
}
startup?.querySelector('button').addEventListener('click', () => location.reload());
const slow = setTimeout(() => { if (startup?.querySelector('p')?.textContent === 'Opening…') retry('Still opening…'); }, 8000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
const moduleURL = new URL('./app.js', import.meta.url);
moduleURL.searchParams.set('v', __APP_VERSION__);
import(moduleURL.href).then(() => clearTimeout(slow)).catch(error => {
  clearTimeout(slow);
  console.error('Coniugo startup failed:', error);
  retry('Couldn’t open Coniugo. Try again.');
});
