// 여준이 한문 1호선 v4 — 오프라인 캐시용 서비스 워커 (GitHub Pages 같은 https 에서만 동작)
// v4: 쓰기 선택화 + 🔍 단어 탐정 유추(derived_words.js) + 📒 여준이 단어 노트
// build: 2026-12-25 v4 필수 따라쓰기 제거(✍️ 한 번 써 보기 선택) · 파생단어 유추 · 내 예문 +50 XP 팡팡
// build: 2026-12-25 v4.1 만남 카드 상단 듣기/천천히 + 한자 바로 아래 큰 훈·음
// build: 2026-12-25 v4.2 슬림 듣기/천천히 버튼 + 예문 한 문장 필수 게이트(하루 1~2장)
const CACHE = 'yeojun-hanmun-v4.2';
const SHELL = [
  './', './index.html', './app.css', './derived_words.js', './app.js',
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
