/**
 * Cross-Origin Isolation Service Worker Fallback
 * Aktiviert COOP/COEP-Header für SharedArrayBuffer (LibreOffice-WASM / ZetaJS),
 * falls der Webserver diese Header nicht direkt sendet.
 */
if (typeof window === 'undefined') {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

  self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;

    event.respondWith(
      fetch(req).then((response) => {
        if (response.status === 0) return response;
        const headers = new Headers(response.headers);
        headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
        headers.set('Cross-Origin-Opener-Policy', 'same-origin');
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      })
    );
  });
} else {
  // Im Browser nur registrieren, wenn nicht bereits isoliert und nicht in einem un-isolierten Iframe
  const isTopLevel = window.self === window.top;
  if (!window.crossOriginIsolated && isTopLevel && 'serviceWorker' in navigator && !window.navigator.serviceWorker.controller) {
    navigator.serviceWorker.register('/coi-serviceworker.js').catch(() => {
      // Fallback stillschweigend ignorieren, wenn Haupt-PWA-SW aktiv ist
    });
  }
}
