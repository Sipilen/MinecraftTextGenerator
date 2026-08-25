const CACHE = "sipilen-generator-v6";
const ROOT = new URL("./", self.location.href);
const FILES = ["", "index.html", "styles.css", "glyphs.js", "core.js", "app.js", "manifest.webmanifest", "logo.png", "og.png", "robots.txt", "sitemap.xml"]
  .map((path) => new URL(path, ROOT).href);
const OFFLINE_PAGE = new URL("index.html", ROOT).href;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request).then((response) => {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      return response;
    }).catch(() => caches.match(event.request).then((cached) => cached || (event.request.mode === "navigate" ? caches.match(OFFLINE_PAGE) : Response.error()))),
  );
});
