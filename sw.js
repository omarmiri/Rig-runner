// Bolt Beats service worker: makes the game work offline and installable as a Home Screen app.
// Bump VERSION whenever you publish changes so players' phones pick up the new files.
const VERSION = "bolt-beat-2026-12-18c";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icons/apple-touch-icon.png", "icons/favicon-32.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"];

// The video skies (tools/visko) live in a cache of their own, so a new VERSION doesn't download
// 8 MB again. Bump VIDEO_CACHE when a clip changes; keep this list in step with BG_CLIPS in js/levels.js.
const VIDEO_CACHE = "bolt-beat-video-2026-12-18";
const VIDEOS = [];   // the single file carries its videos inside it

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL))
    // the videos are best effort: without them the game draws its own sky
    .then(() => caches.open(VIDEO_CACHE)).then(c => Promise.all(VIDEOS.map(u => c.match(u).then(hit => hit || c.add(u))))).catch(() => {})
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== VIDEO_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// A <video> asks for its file in byte ranges, and the Cache API can't store those partial (206)
// answers. So a clip is kept whole and each range is cut from the cached copy.
async function videoResponse(req) {
  const cache = await caches.open(VIDEO_CACHE), url = req.url.split(/[?#]/)[0];
  let full = await cache.match(url);
  if (!full) {
    const res = await fetch(url);
    if (res.status !== 200) return res;
    await cache.put(url, res.clone());
    full = res;
  }
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") || "");
  if (!range) return full;
  const buf = await full.arrayBuffer(), size = buf.byteLength;
  let start = range[1] ? +range[1] : size - +range[2], end = range[1] && range[2] ? Math.min(+range[2], size - 1) : size - 1;
  if (start >= size || start < 0) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), { status: 206, headers: {
    "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}` } });
}
// Serve from the cache straight away (fast, works offline), and refresh the cached copy in the
// background so the next launch has any update. Other files (e.g. the web font) are cached as used.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  if (/\/assets\/bg\/[^/]+\.mp4$/.test(e.request.url.split(/[?#]/)[0])) { e.respondWith(videoResponse(e.request)); return; }
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then(res => { if (res && (res.ok || res.type === "opaque")) cache.put(e.request, res.clone()); return res; }).catch(() => hit);
    return hit || fresh;
  }));
});
