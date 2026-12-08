const CACHE = "aira-shell-v2";
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.add("/").catch(() => null)));
  self.skipWaiting();
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("aira-shell-") && key !== CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(response => {
      if (response.ok && url.pathname === "/") caches.open(CACHE).then(cache => cache.put("/", response.clone()));
      return response;
    }).catch(async () => {
      if (url.pathname === "/") return (await caches.match("/")) || new Response("AIRA is offline. Reconnect to use your workspace.", {status: 503, headers: {"Content-Type":"text/plain; charset=utf-8"}});
      return new Response("This page needs an internet connection.", {status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
    }));
    return;
  }
  if (url.pathname.startsWith("/static/") && /\\.(js|css|svg|webmanifest|png|ico)$/i.test(url.pathname)) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) caches.open(CACHE).then(cache => cache.put(request, response.clone()));
      return response;
    })));
  }
});