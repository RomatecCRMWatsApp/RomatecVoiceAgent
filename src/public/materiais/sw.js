// v3.225.0 — Service worker do Portal de Materiais (app instalável + avisos no celular).
// Não guarda dados em cache: tudo vem do servidor (autorizações precisam estar sempre atualizadas).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* rede direta */ });
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { corpo: e.data ? e.data.text() : '' }; }
  const titulo = d.titulo || 'Romatec · Materiais da Obra';
  e.waitUntil(self.registration.showNotification(titulo, {
    body: d.corpo || 'Você tem uma novidade no portal.', icon: '/materiais/icone-192.png', badge: '/materiais/icone-192.png',
    tag: d.tag || 'materiais', renotify: true, vibrate: [200, 100, 200], data: { url: d.url || '/materiais' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/materiais';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if (c.url.includes('/materiais') && 'focus' in c) { c.postMessage({ tipo: 'push-clique' }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
