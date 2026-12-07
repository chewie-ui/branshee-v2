/* Service worker minimal : rend l'application installable et affiche une page hors ligne. Aucune donnée mise en cache. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(
    fetch(e.request).catch(
      () => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Hors ligne</title><body style="font-family:system-ui;padding:40px;text-align:center"><h1>Pas de connexion</h1><p>Branshee a besoin d\'internet. Réessayez dès que vous êtes reconnecté.</p></body>', { headers: { "Content-Type": "text/html; charset=utf-8" } }),
    ),
  );
});

/* Notifications (Web Push) : affiche le message reçu et ouvre la bonne page au clic. */
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  e.waitUntil(self.registration.showNotification(d.title || "Skydev", { body: d.body || "", icon: "/skydev-icon-192.png", badge: "/skydev-icon-192.png", tag: d.tag || undefined, renotify: !!d.tag, data: { url: d.url || "/" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c && "navigate" in c) return c.navigate(url).then((w) => (w || c).focus());
      return self.clients.openWindow(url);
    }),
  );
});
