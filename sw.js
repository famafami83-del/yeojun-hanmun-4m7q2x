// 여준이 한문 1호선 v2 — 오프라인 캐시용 서비스 워커 (GitHub Pages 같은 https 에서만 동작)
// v2: 문서(index.html)는 network-first(새 버전을 빨리 받기), 앱 파일·데이터·아이콘은 cache-first
// build: 2026-12-25 QA-5 (install fetches with cache:'reload' so updated app files land in the v2 cache right away)
const CACHE = 'yeojun-hanmun-v2';
const SHELL = [
  './', './index.html', './app.css', './app.js',
  './hanzi-writer.min.js', './hanzi_data.js', './hanmun_data.js',
  './manifest.json', './icon-180.png', './icon-192.png', './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(SHELL.map((u) =>
        fetch(new Request(u, { cache: 'reload' })).then((res) => {
          if (res && res.ok) return c.put(u, res);
        }).catch(() => {})
      ))
    ).then(() => self.skipWaiting()).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // 폰트 CDN 등은 네트워크 그대로

  // 문서 요청: 네트워크 우선, 실패하면 캐시
  if (req.mode === 'navigate' || req.destination === 'document') {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req).then((c) => c || caches.match('./index.html')))
    );
    return;
  }

  // 앱 파일·데이터·아이콘: 캐시 우선
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
