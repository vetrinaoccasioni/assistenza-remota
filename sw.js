// Assistenza Remota Bisesi Gianluca — Service Worker
// Conserva i file del sito per un'apertura rapida (cache "assistenza-remota-v1").
// Le chiamate a Firebase e i collegamenti WebRTC NON passano da qui:
// le sessioni funzionano solo online e in diretta.
const CACHE = "assistenza-remota-v1";
const FILE_DA_CONSERVARE = [
  "./",
  "./index.html",
  "./account.html",
  "./privacy.html",
  "./style.css",
  "./firebase-config.js",
  "./auth.js",
  "./gate.js",
  "./otp.js",
  "./otp-config.js",
  "./assistenza.js",
  "./installa-app.js",
  "./manifest.webmanifest",
  "./logo.webp",
  "./icon-192.png",
  "./icon-512.png",
  "./favicon.ico"
];

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILE_DA_CONSERVARE))
      .then(() => self.skipWaiting())
      .catch(() => {})
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomi) => Promise.all(nomi.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evento) => {
  const richiesta = evento.request;
  if (richiesta.method !== "GET") return;
  const url = new URL(richiesta.url);
  // Solo i file di questo sito: tutto il resto (Firebase, Google Fonts, WebRTC)
  // va sempre in rete senza passare dalla cache.
  if (url.origin !== self.location.origin) return;
  evento.respondWith(
    caches.match(richiesta).then((inCache) => {
      const dallaRete = fetch(richiesta).then((risposta) => {
        if (risposta && risposta.status === 200) {
          const copia = risposta.clone();
          caches.open(CACHE).then((cache) => cache.put(richiesta, copia)).catch(() => {});
        }
        return risposta;
      }).catch(() => inCache);
      // Per le pagine HTML preferiamo la rete (contenuti aggiornati);
      // per il resto rispondiamo subito dalla cache e aggiorniamo dietro le quinte.
      if (richiesta.mode === "navigate") return dallaRete;
      return inCache || dallaRete;
    })
  );
});
