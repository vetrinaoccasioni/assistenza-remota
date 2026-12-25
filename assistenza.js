// Assistenza Remota Bisesi Gianluca — aiuto a distanza tra browser e programma.
//
// DUE MODI:
// 1) «visione»: due browser, condivisione schermo in sola visione (WebRTC),
//    con puntatore guida, clic «clicca qui», frecce, evidenziazioni e chat.
//    Nessun controllo di mouse/tastiera: dal browser è impossibile.
// 2) «controllo»: il sito parla con il programma agente installato sul PC
//    della persona assistita: il sito riceve il video dello schermo e invia
//    gli eventi mouse/tastiera sul canale dati «controllo».
//
// STRUTTURA FIRESTORE (identica a quella del programma agente, agente.py):
// Progetto «vetrina-occasioni», raccolta «sessioni-assistenza»,
// documento con ID = codice sessione a 6 cifre. Campi:
//   stato        "in-attesa" | "collegamento" | "attiva" | "chiusa"
//   tipo         "visione" | "controllo"
//   creataIl     data/ora ISO (stringa), scritta dal sito
//   scadeIl      data/ora ISO (stringa), scritta dal sito
//   offer        mappa {type, sdp} — nel flusso visione la scrive chi
//                condivide lo schermo; nel flusso controllo la scrive il sito
//   answer       mappa {type, sdp} — la scrive chi risponde (browser
//                assistente nel flusso visione, programma nel controllo)
//   agentePronto booleano, lo imposta il programma (solo controllo)
//   ultimoSegnale data/ora ISO (stringa), segnale di presenza
// Sottoraccolte:
//   candidati-assistente : candidati ICE del lato assistente (sito)
//   candidati-utente     : candidati ICE del lato assistito (browser che
//                          condivide o programma agente)
//   ogni candidato: {candidate, sdpMid, sdpMLineIndex}
// Sottoraccolte aggiuntive usate solo dal sito (flusso visione):
//   messaggi (chat), eventi (ripiego indicazioni), dati/puntatore (ripiego).
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, addDoc, collection,
  onSnapshot, query, orderBy, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ==== FUNZIONI PURE (verificate con Node) ====
function generaCodice() {
  let c = "";
  for (let i = 0; i < 6; i++) c += Math.floor(Math.random() * 10).toString();
  return c;
}
function codiceValido(s) {
  return typeof s === "string" && /^[0-9]{6}$/.test(s);
}
function pulisciCodice(s) {
  return (s || "").replace(/[^0-9]/g, "").slice(0, 6);
}
const DURATA_VISIONE_MS = 30 * 60 * 1000;    // sessioni «visione»: 30 minuti
const DURATA_CONTROLLO_MS = 60 * 60 * 1000;  // sessioni «controllo»: 60 minuti
function scadenzaSessione(adessoMs, durataMs) {
  return adessoMs + (durataMs || DURATA_VISIONE_MS);
}
function sessioneScaduta(scadeMs, adessoMs) {
  return typeof scadeMs === "number" && isFinite(scadeMs) && adessoMs > scadeMs;
}
function isoDaMs(ms) { return new Date(ms).toISOString(); }
function msDaIso(s) {
  const v = Date.parse(s || "");
  return isNaN(v) ? null : v;
}
function limita(v) {
  if (typeof v !== "number" || isNaN(v)) return 0;
  return Math.min(1, Math.max(0, v));
}
function nuovoIdEvento() {
  return "ev" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
}
// Cornice effettiva del video dentro il suo riquadro (object-fit: contain):
// dato il riquadro (larghezza/altezza) e le dimensioni vere del video,
// restituisce spostamento e dimensioni dell'immagine mostrata.
function corniceVideo(largRiquadro, altRiquadro, largVideo, altVideo) {
  if (!largVideo || !altVideo) return { x: 0, y: 0, w: largRiquadro, h: altRiquadro };
  const scala = Math.min(largRiquadro / largVideo, altRiquadro / altVideo);
  const w = largVideo * scala, h = altVideo * scala;
  return { x: (largRiquadro - w) / 2, y: (altRiquadro - h) / 2, w: w, h: h };
}
// Da coordinate del mouse (relative al riquadro) a coordinate 0..1 sul video.
function coordinateRelative(px, py, cornice) {
  if (!cornice.w || !cornice.h) return null;
  const x = (px - cornice.x) / cornice.w;
  const y = (py - cornice.y) / cornice.h;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x: limita(x), y: limita(y) };
}
// Messaggio mouse/tastiera per il canale dati «controllo» (formato agente.py).
function messaggioMouse(tipo, p, extra) {
  const m = { tipo: tipo, x: limita(p.x), y: limita(p.y) };
  if (extra) Object.assign(m, extra);
  return m;
}
// ==== FINE FUNZIONI PURE ====

const SERVER_ICE = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" }
  ]
};
const DURATA_TRATTO_MS = 4500;   // le evidenziazioni temporanee si cancellano da sole
const DURATA_IMPULSO_MS = 1200;  // durata del cerchio pulsante «clicca qui»

function el(id) { return document.getElementById(id); }

const statoGenerale = el("stato-generale");
function messaggio(testo, tipo) {
  if (!statoGenerale) return;
  statoGenerale.textContent = testo;
  statoGenerale.className = "msg " + (tipo || "info");
  statoGenerale.style.display = "block";
}
function nascondiMessaggio() { if (statoGenerale) statoGenerale.style.display = "none"; }

function erroreLeggibile(e) {
  const c = (e && e.code) || "";
  if (c.includes("permission-denied")) return "Accesso negato ai dati della sessione: riprova tra poco; se il problema continua, segnalacelo con i pulsanti in fondo alla pagina.";
  if (c.includes("not-found")) return "Sessione non trovata: controlla il codice e riprova.";
  return "Qualcosa non ha funzionato (" + (c || (e && e.message) || "errore") + "). Riprova tra poco.";
}

// ---------- Stato condiviso ----------
let db = null, auth = null, utente = null;
let ruolo = null;              // "schermo" | "assistente" | "controllo"
let codice = null;
let rifSessione = null;
let pc = null;
let canaleDati = null;         // canale «guida» (visione)
let canaleControllo = null;    // canale «controllo» (programma agente)
let flussoLocale = null;
let scollega = [];
let scadeMs = null;
let chiusaDaMe = false;
let disegnoAttivo = false;

function aggiungiScollegamento(fn) { if (typeof fn === "function") scollega.push(fn); }
function scollegaTutto() { scollega.forEach((f) => { try { f(); } catch (e) {} }); scollega = []; }

function candidatoPerFirestore(cand) {
  const j = cand.toJSON ? cand.toJSON() : cand;
  return {
    candidate: j.candidate || "",
    sdpMid: j.sdpMid || "",
    sdpMLineIndex: typeof j.sdpMLineIndex === "number" ? j.sdpMLineIndex : 0
  };
}

async function creaDocumentoSessione(tipo, durataMs) {
  for (let i = 0; i < 10; i++) {
    const tentativo = generaCodice();
    const rif = doc(db, "sessioni-assistenza", tentativo);
    const snap = await getDoc(rif);
    if (snap.exists()) {
      const d = snap.data();
      if (d.stato !== "chiusa" && !sessioneScaduta(msDaIso(d.scadeIl), Date.now())) continue;
    }
    const adesso = Date.now();
    const scade = scadenzaSessione(adesso, durataMs);
    await setDoc(rif, {
      stato: "in-attesa",
      tipo: tipo,
      creataDa: utente.uid,
      emailCreatore: utente.email || "",
      creataIl: isoDaMs(adesso),
      scadeIl: isoDaMs(scade),
      offer: null,
      answer: null,
      agentePronto: false,
      ultimoSegnale: isoDaMs(adesso)
    });
    return { codice: tentativo, rif: rif, scadeMs: scade };
  }
  throw new Error("codice non disponibile");
}

// ---------- Stato delle indicazioni (puntatore guida, frecce, tratti) ----------
function nuovoStatoIndicazioni() {
  return {
    puntatore: { x: 0, y: 0, visibile: false },
    scia: [], impulsi: [], frecce: [], tratti: [],
    frecciaInCorso: null, trattoInCorso: null
  };
}
const indicazioniLocale = nuovoStatoIndicazioni();   // lato assistente visione
const indicazioniRemoto = nuovoStatoIndicazioni();   // lato schermo visione
const eventiVisti = new Set();

function disegnaIndicazioni(canvas, video, st) {
  const contenitore = canvas.parentElement;
  const larg = contenitore.clientWidth, alt = contenitore.clientHeight;
  if (!larg || !alt) return;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(larg * dpr) || canvas.height !== Math.round(alt * dpr)) {
    canvas.width = Math.round(larg * dpr);
    canvas.height = Math.round(alt * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, larg, alt);
  const cornice = corniceVideo(larg, alt, video.videoWidth, video.videoHeight);
  const X = (v) => cornice.x + v * cornice.w;
  const Y = (v) => cornice.y + v * cornice.h;
  const adesso = performance.now();

  st.tratti = st.tratti.filter((t) => t.scade > adesso);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  function disegnaTratto(punti, alpha) {
    ctx.strokeStyle = "rgba(245, 197, 66, " + alpha + ")";
    ctx.lineWidth = Math.max(8, cornice.h * 0.022);
    ctx.beginPath();
    punti.forEach((p, i) => { if (i === 0) ctx.moveTo(X(p.x), Y(p.y)); else ctx.lineTo(X(p.x), Y(p.y)); });
    ctx.stroke();
  }
  for (const t of st.tratti) {
    disegnaTratto(t.punti, Math.max(0, Math.min(0.55, (t.scade - adesso) / DURATA_TRATTO_MS)).toFixed(3));
  }
  if (st.trattoInCorso && st.trattoInCorso.punti.length > 1) disegnaTratto(st.trattoInCorso.punti, 0.55);

  function disegnaFreccia(f) {
    const x1 = X(f.x1), y1 = Y(f.y1), x2 = X(f.x2), y2 = Y(f.y2);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const testa = Math.max(12, cornice.h * 0.03);
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = Math.max(7, cornice.h * 0.014);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = "#e4572e";
    ctx.lineWidth = Math.max(4, cornice.h * 0.008);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.fillStyle = "#e4572e";
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - testa * Math.cos(ang - 0.42), y2 - testa * Math.sin(ang - 0.42));
    ctx.lineTo(x2 - testa * Math.cos(ang + 0.42), y2 - testa * Math.sin(ang + 0.42));
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(x1, y1, Math.max(4, cornice.h * 0.008), 0, Math.PI * 2); ctx.fill();
  }
  st.frecce.forEach(disegnaFreccia);
  if (st.frecciaInCorso) disegnaFreccia(st.frecciaInCorso);

  st.impulsi = st.impulsi.filter((i) => adesso - i.inizio < DURATA_IMPULSO_MS);
  for (const imp of st.impulsi) {
    const p = (adesso - imp.inizio) / DURATA_IMPULSO_MS;
    const r = 8 + p * Math.max(30, cornice.h * 0.07);
    ctx.strokeStyle = "rgba(228, 87, 46, " + (1 - p).toFixed(3) + ")";
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(X(imp.x), Y(imp.y), r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(228, 87, 46, " + (0.35 * (1 - p)).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(X(imp.x), Y(imp.y), r * 0.55, 0, Math.PI * 2); ctx.fill();
  }

  st.scia = st.scia.filter((p) => adesso - p.t < 420);
  st.scia.forEach((p, i) => {
    const a = (i + 1) / st.scia.length;
    ctx.fillStyle = "rgba(2, 132, 199, " + (a * 0.35).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 3 + a * 4, 0, Math.PI * 2); ctx.fill();
  });

  if (st.puntatore.visibile) {
    const x = X(st.puntatore.x), y = Y(st.puntatore.y);
    const s = Math.max(20, cornice.h * 0.055);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x + s * 0.30, y + s * 0.72);
    ctx.lineTo(x + s * 0.50, y + s * 1.08);
    ctx.lineTo(x + s * 0.68, y + s * 0.98);
    ctx.lineTo(x + s * 0.48, y + s * 0.62);
    ctx.lineTo(x + s * 0.86, y + s * 0.62);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#0a3c5f";
    ctx.lineWidth = 2.5;
    ctx.fill(); ctx.stroke();
    const testo = "Assistente";
    ctx.font = "700 " + Math.max(12, cornice.h * 0.026) + "px Manrope, Arial, sans-serif";
    const largTesto = ctx.measureText(testo).width;
    const ex = x + s * 0.85, ey = y + s * 0.95;
    const pad = 7, altezzaEt = Math.max(20, cornice.h * 0.042);
    ctx.fillStyle = "#0284c7";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(ex, ey, largTesto + pad * 2, altezzaEt, 8); else ctx.rect(ex, ey, largTesto + pad * 2, altezzaEt);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(testo, ex + pad, ey + altezzaEt / 2 + 1);
  }
}

function avviaDisegno() {
  if (disegnoAttivo) return;
  disegnoAttivo = true;
  const ciclo = () => {
    if (!disegnoAttivo) return;
    if (ruolo === "assistente") {
      const c = el("canvas-remoto"), v = el("video-remoto");
      if (c && v) disegnaIndicazioni(c, v, indicazioniLocale);
    } else if (ruolo === "schermo") {
      const c = el("canvas-locale"), v = el("video-locale");
      if (c && v) disegnaIndicazioni(c, v, indicazioniRemoto);
    }
    if (scadeMs && Date.now() > scadeMs && ruolo) {
      messaggio("La sessione ha raggiunto la sua durata massima ed è stata chiusa. Se serve ancora aiuto, createne una nuova.", "info");
      fineSessione(true);
      return;
    }
    requestAnimationFrame(ciclo);
  };
  requestAnimationFrame(ciclo);
}
function fermaDisegno() { disegnoAttivo = false; }

// ---------- Eventi guida (visione): canale dati o ripiego Firestore ----------
function canaleAperto() { return canaleDati && canaleDati.readyState === "open"; }

let ultimoPuntatoreFs = 0;
function inviaEvento(ev) {
  ev.id = ev.id || nuovoIdEvento();
  if (canaleAperto()) {
    try { canaleDati.send(JSON.stringify(ev)); return; } catch (e) { /* ripiego Firestore */ }
  }
  if (!rifSessione) return;
  if (ev.t === "punt" || ev.t === "punt-fuori") {
    const ora = Date.now();
    if (ora - ultimoPuntatoreFs < 120) return;
    ultimoPuntatoreFs = ora;
    setDoc(doc(rifSessione, "dati", "puntatore"), {
      x: ev.t === "punt" ? ev.x : 0, y: ev.t === "punt" ? ev.y : 0,
      visibile: ev.t === "punt", aggiornato: serverTimestamp()
    }).catch(() => {});
  } else {
    addDoc(collection(rifSessione, "eventi"), Object.assign({}, ev, { il: serverTimestamp() })).catch(() => {});
  }
}

function applicaEvento(ev, st) {
  if (!ev || eventiVisti.has(ev.id)) return;
  if (ev.id) eventiVisti.add(ev.id);
  const ora = performance.now();
  if (ev.t === "punt") {
    st.puntatore.x = limita(ev.x); st.puntatore.y = limita(ev.y); st.puntatore.visibile = true;
    st.scia.push({ x: st.puntatore.x, y: st.puntatore.y, t: ora });
    if (st.scia.length > 16) st.scia.splice(0, st.scia.length - 16);
  } else if (ev.t === "punt-fuori") {
    st.puntatore.visibile = false;
  } else if (ev.t === "clic") {
    st.impulsi.push({ x: limita(ev.x), y: limita(ev.y), inizio: ora });
  } else if (ev.t === "freccia") {
    st.frecce.push({ id: ev.fid || ev.id, x1: limita(ev.x1), y1: limita(ev.y1), x2: limita(ev.x2), y2: limita(ev.y2) });
  } else if (ev.t === "tratto" && Array.isArray(ev.punti)) {
    st.tratti.push({ id: ev.fid || ev.id, punti: ev.punti.map((p) => ({ x: limita(p[0]), y: limita(p[1]) })), scade: ora + DURATA_TRATTO_MS });
  } else if (ev.t === "pulisci") {
    st.frecce = [];
    st.tratti = [];
  }
}

function ascoltaEventiFirestore(st) {
  const q = query(collection(rifSessione, "eventi"), orderBy("il"));
  aggiungiScollegamento(onSnapshot(q, (snap) => {
    snap.docChanges().forEach((mod) => {
      if (mod.type === "added") applicaEvento(mod.doc.data(), st);
    });
  }, () => {}));
  aggiungiScollegamento(onSnapshot(doc(rifSessione, "dati", "puntatore"), (snap) => {
    if (canaleAperto() || !snap.exists()) return;
    const d = snap.data();
    if (d.visibile) applicaEvento({ id: "punt-fs-" + (d.aggiornato ? d.aggiornato.toMillis() : Date.now()), t: "punt", x: d.x, y: d.y }, st);
    else st.puntatore.visibile = false;
  }, () => {}));
}

// ---------- Chat (solo visione) ----------
function mostraMessaggioChat(d) {
  const box = el("elenco-messaggi");
  if (!box) return;
  const div = document.createElement("div");
  div.className = "messaggio " + (utente && d.uid === utente.uid ? "mio" : "altro");
  const chi = document.createElement("span");
  chi.className = "mittente";
  chi.textContent = d.ruolo === "assistente" ? "Assistente" : "Persona assistita";
  const testo = document.createElement("span");
  testo.textContent = d.testo || "";
  div.appendChild(chi);
  div.appendChild(testo);
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function ascoltaChat() {
  const q = query(collection(rifSessione, "messaggi"), orderBy("il"));
  aggiungiScollegamento(onSnapshot(q, (snap) => {
    snap.docChanges().forEach((mod) => {
      if (mod.type === "added") mostraMessaggioChat(mod.doc.data());
    });
  }, () => {}));
}

async function inviaMessaggioChat(testo) {
  if (!rifSessione || !utente) return;
  await addDoc(collection(rifSessione, "messaggi"), {
    testo: testo, ruolo: ruolo, uid: utente.uid, nome: utente.email || "",
    il: serverTimestamp()
  });
}

// ---------- Connessione WebRTC ----------
function creaConnessione() {
  pc = new RTCPeerConnection(SERVER_ICE);
  pc.onconnectionstatechange = () => {
    if (!pc) return;
    if (pc.connectionState === "connected") {
      messaggio("Collegamento riuscito: la sessione è attiva.", "ok");
    } else if (pc.connectionState === "failed") {
      messaggio("La connessione diretta non si è stabilita: può succedere su alcune reti. Provate a ricreare la sessione; se continua a non funzionare, la rete di uno dei due blocca questo tipo di collegamento.", "errore");
    }
  };
  return pc;
}

function collegaCanalDati(canale, st) {
  canaleDati = canale;
  canale.onmessage = (e) => {
    try { applicaEvento(JSON.parse(e.data), st); } catch (err) { /* messaggio non valido: ignorato */ }
  };
}

function ascoltaStatoSessione() {
  aggiungiScollegamento(onSnapshot(rifSessione, (snap) => {
    if (!snap.exists()) return;
    const d = snap.data();
    if (d.stato === "chiusa" && !chiusaDaMe) {
      messaggio("La sessione è stata chiusa dall'altra parte.", "info");
      fineSessione(false);
    }
  }, () => {}));
}

function ascoltaCandidati(sottoraccolta) {
  aggiungiScollegamento(onSnapshot(collection(rifSessione, sottoraccolta), (snap) => {
    snap.docChanges().forEach(async (mod) => {
      if (mod.type === "added" && pc) {
        try { await pc.addIceCandidate(new RTCIceCandidate(mod.doc.data())); } catch (e) {}
      }
    });
  }, () => {}));
}

// ---------- Flusso «visione»: chi chiede aiuto condivide lo schermo ----------
async function creaSessione() {
  if (!utente) { messaggio("Devi accedere con il tuo account per creare una sessione.", "errore"); return; }
  nascondiMessaggio();
  const btn = el("btn-crea-sessione");
  btn.disabled = true;
  try {
    const esito = await creaDocumentoSessione("visione", DURATA_VISIONE_MS);
    codice = esito.codice;
    rifSessione = esito.rif;
    scadeMs = esito.scadeMs;
    ruolo = "schermo";
    el("codice-sessione").textContent = codice;
    el("scadenza-sessione").textContent = "Sessione valida fino alle " +
      new Date(scadeMs).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) +
      " (massimo 30 minuti).";
    el("stato-sessione-schermo").textContent = "Sessione creata. Ora condividi il tuo schermo con il pulsante qui sotto, poi comunica il codice a chi ti assiste.";
    el("sessione-schermo").style.display = "block";
    el("scelta-ruolo").style.display = "none";
    el("sezione-chat").style.display = "block";
    messaggio("Sessione creata: il codice è " + codice + ". Comunica il codice solo a chi deve assisterti.", "ok");
    ascoltaStatoSessione();
    ascoltaChat();
    avviaDisegno();
  } catch (e) {
    messaggio(erroreLeggibile(e), "errore");
  } finally {
    btn.disabled = false;
  }
}

async function condividiSchermo() {
  if (!rifSessione) return;
  const btn = el("btn-condividi");
  try {
    flussoLocale = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  } catch (e) {
    messaggio("Condivisione annullata: senza il tuo permesso lo schermo non viene mostrato a nessuno.", "info");
    return;
  }
  btn.disabled = true;
  const video = el("video-locale");
  video.srcObject = flussoLocale;
  video.play().catch(() => {});
  el("avviso-condivisione").style.display = "block";
  el("btn-interrompi").style.display = "inline-block";
  btn.style.display = "none";
  el("stato-sessione-schermo").textContent = "Stai condividendo il tuo schermo. Quando l'assistente si collega con il codice, vedrà lo schermo e potrà indicarti dove cliccare con il suo puntatore guida: i clic li fai sempre tu.";
  flussoLocale.getVideoTracks().forEach((t) => {
    t.addEventListener("ended", () => {
      messaggio("Hai interrotto la condivisione dello schermo: la sessione è stata chiusa.", "info");
      fineSessione(true);
    });
  });

  creaConnessione();
  collegaCanalDati(pc.createDataChannel("guida"), indicazioniRemoto);
  flussoLocale.getTracks().forEach((t) => pc.addTrack(t, flussoLocale));
  pc.onicecandidate = (e) => {
    if (e.candidate) addDoc(collection(rifSessione, "candidati-utente"), candidatoPerFirestore(e.candidate)).catch(() => {});
  };
  try {
    const offerta = await pc.createOffer();
    await pc.setLocalDescription(offerta);
    await updateDoc(rifSessione, {
      offer: { type: offerta.type, sdp: offerta.sdp },
      stato: "collegamento",
      ultimoSegnale: isoDaMs(Date.now())
    });
  } catch (e) {
    messaggio(erroreLeggibile(e), "errore");
    return;
  }
  let rispostaPresa = false;
  aggiungiScollegamento(onSnapshot(rifSessione, async (snap) => {
    const d = snap.data();
    if (!d || rispostaPresa || !d.answer || !pc) return;
    rispostaPresa = true;
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(d.answer));
      el("stato-sessione-schermo").textContent = "L'assistente è collegato e sta vedendo il tuo schermo. Segui il suo puntatore guida e la chat qui sotto.";
    } catch (e) { /* risposta già applicata */ }
  }, () => {}));
  ascoltaCandidati("candidati-assistente");
  ascoltaEventiFirestore(indicazioniRemoto);
}

// ---------- Flusso «visione»: chi assiste guarda e guida ----------
let strumento = "puntatore";
async function collegatiSessione() {
  if (!utente) { messaggio("Devi accedere con il tuo account per collegarti a una sessione.", "errore"); return; }
  const valore = pulisciCodice(el("input-codice").value);
  if (!codiceValido(valore)) {
    messaggio("Inserisci il codice sessione a 6 cifre che ti ha comunicato chi chiede aiuto.", "errore");
    return;
  }
  const btn = el("btn-collegati");
  btn.disabled = true;
  try {
    const rif = doc(db, "sessioni-assistenza", valore);
    const snap = await getDoc(rif);
    if (!snap.exists()) { messaggio("Sessione non trovata: controlla il codice e riprova.", "errore"); return; }
    const d = snap.data();
    if (d.tipo === "controllo") {
      messaggio("Questo codice è di una sessione di CONTROLLO COMPLETO con il programma: si gestisce dalla sezione «Controllo completo» qui sotto, non da qui.", "errore");
      return;
    }
    if (d.stato === "chiusa") { messaggio("Questa sessione è già chiusa.", "errore"); return; }
    scadeMs = msDaIso(d.scadeIl);
    if (scadeMs && sessioneScaduta(scadeMs, Date.now())) {
      messaggio("Questa sessione è scaduta (durata massima 30 minuti): chiedi a chi assisti di crearne una nuova.", "errore");
      return;
    }
    codice = valore;
    rifSessione = rif;
    ruolo = "assistente";
    el("sessione-assistente").style.display = "block";
    el("scelta-ruolo").style.display = "none";
    el("sezione-chat").style.display = "block";
    el("stato-sessione-assistente").textContent = "Collegamento in corso… Se chi chiede aiuto non ha ancora condiviso lo schermo, questa pagina attende e si collega appena la condivisione parte.";
    messaggio("Ti stai collegando alla sessione " + codice + "…", "info");
    ascoltaStatoSessione();
    ascoltaChat();
    avviaDisegno();

    creaConnessione();
    pc.ontrack = (e) => {
      const video = el("video-remoto");
      if (e.streams && e.streams[0]) video.srcObject = e.streams[0];
      video.play().catch(() => {});
      el("stato-sessione-assistente").textContent = "Stai vedendo lo schermo condiviso. Muovi il mouse sull'immagine per guidare con il puntatore: è come avere un dito che indica dove cliccare, e i clic li fa sempre la persona davanti al suo computer.";
    };
    pc.ondatachannel = (e) => collegaCanalDati(e.channel, indicazioniLocale);
    pc.onicecandidate = (e) => {
      if (e.candidate) addDoc(collection(rifSessione, "candidati-assistente"), candidatoPerFirestore(e.candidate)).catch(() => {});
    };
    ascoltaCandidati("candidati-utente");
    let rispostaData = false;
    aggiungiScollegamento(onSnapshot(rifSessione, async (snap2) => {
      const dd = snap2.data();
      if (!dd || rispostaData || !dd.offer || !pc) return;
      rispostaData = true;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(dd.offer));
        const risposta = await pc.createAnswer();
        await pc.setLocalDescription(risposta);
        await updateDoc(rifSessione, {
          answer: { type: risposta.type, sdp: risposta.sdp },
          stato: "attiva",
          ultimoSegnale: isoDaMs(Date.now())
        });
      } catch (e) {
        messaggio(erroreLeggibile(e), "errore");
      }
    }, () => {}));
  } catch (e) {
    messaggio(erroreLeggibile(e), "errore");
  } finally {
    btn.disabled = false;
  }
}

// ---------- Strumenti dell'assistente visione ----------
function coordinateDaEvento(e, contenitore, video) {
  const r = contenitore.getBoundingClientRect();
  const cornice = corniceVideo(r.width, r.height, video.videoWidth, video.videoHeight);
  return coordinateRelative(e.clientX - r.left, e.clientY - r.top, cornice);
}

function collegaStrumentiAssistente() {
  const contenitore = el("contenitore-remoto");
  const video = el("video-remoto");
  if (!contenitore || !video) return;
  let disegnando = false;
  let ultimoInvioPunt = 0;

  contenitore.addEventListener("pointermove", (e) => {
    if (ruolo !== "assistente") return;
    const p = coordinateDaEvento(e, contenitore, video);
    if (!p) { indicazioniLocale.puntatore.visibile = false; return; }
    indicazioniLocale.puntatore.x = p.x;
    indicazioniLocale.puntatore.y = p.y;
    indicazioniLocale.puntatore.visibile = true;
    indicazioniLocale.scia.push({ x: p.x, y: p.y, t: performance.now() });
    if (indicazioniLocale.scia.length > 16) indicazioniLocale.scia.splice(0, indicazioniLocale.scia.length - 16);
    const ora = Date.now();
    if (ora - ultimoInvioPunt > 40) {
      ultimoInvioPunt = ora;
      inviaEvento({ t: "punt", x: p.x, y: p.y });
    }
    if (disegnando && strumento === "freccia" && indicazioniLocale.frecciaInCorso) {
      indicazioniLocale.frecciaInCorso.x2 = p.x;
      indicazioniLocale.frecciaInCorso.y2 = p.y;
    }
    if (disegnando && strumento === "evidenzia" && indicazioniLocale.trattoInCorso) {
      const punti = indicazioniLocale.trattoInCorso.punti;
      const ultimo = punti[punti.length - 1];
      if (!ultimo || Math.abs(ultimo.x - p.x) > 0.004 || Math.abs(ultimo.y - p.y) > 0.004) punti.push({ x: p.x, y: p.y });
    }
  });

  contenitore.addEventListener("pointerdown", (e) => {
    if (ruolo !== "assistente") return;
    const p = coordinateDaEvento(e, contenitore, video);
    if (!p) return;
    if (contenitore.setPointerCapture && e.pointerId !== undefined) {
      try { contenitore.setPointerCapture(e.pointerId); } catch (err) {}
    }
    if (strumento === "puntatore") {
      indicazioniLocale.impulsi.push({ x: p.x, y: p.y, inizio: performance.now() });
      inviaEvento({ t: "clic", x: p.x, y: p.y });
    } else if (strumento === "freccia") {
      disegnando = true;
      indicazioniLocale.frecciaInCorso = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    } else if (strumento === "evidenzia") {
      disegnando = true;
      indicazioniLocale.trattoInCorso = { punti: [{ x: p.x, y: p.y }] };
    }
  });

  function chiudiDisegno(e) {
    if (!disegnando) return;
    disegnando = false;
    const p = coordinateDaEvento(e, contenitore, video);
    if (strumento === "freccia" && indicazioniLocale.frecciaInCorso) {
      const f = indicazioniLocale.frecciaInCorso;
      indicazioniLocale.frecciaInCorso = null;
      if (p) { f.x2 = p.x; f.y2 = p.y; }
      if (Math.hypot(f.x2 - f.x1, f.y2 - f.y1) > 0.02) {
        const fid = nuovoIdEvento();
        indicazioniLocale.frecce.push({ id: fid, x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2 });
        inviaEvento({ t: "freccia", fid: fid, x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2 });
      }
    }
    if (strumento === "evidenzia" && indicazioniLocale.trattoInCorso) {
      const punti = indicazioniLocale.trattoInCorso.punti;
      indicazioniLocale.trattoInCorso = null;
      if (punti.length > 1) {
        const fid = nuovoIdEvento();
        indicazioniLocale.tratti.push({ id: fid, punti: punti, scade: performance.now() + DURATA_TRATTO_MS });
        inviaEvento({ t: "tratto", fid: fid, punti: punti.map((q) => [q.x, q.y]) });
      }
    }
  }
  contenitore.addEventListener("pointerup", chiudiDisegno);
  contenitore.addEventListener("pointercancel", chiudiDisegno);
  contenitore.addEventListener("pointerleave", () => {
    if (ruolo !== "assistente") return;
    indicazioniLocale.puntatore.visibile = false;
    inviaEvento({ t: "punt-fuori" });
  });

  document.querySelectorAll(".btn-strumento").forEach((b) => {
    b.addEventListener("click", () => {
      strumento = b.getAttribute("data-strumento") || "puntatore";
      document.querySelectorAll(".btn-strumento").forEach((x) => x.classList.toggle("attivo", x === b));
    });
  });

  const btnCanc = el("btn-cancella-indicazioni");
  if (btnCanc) btnCanc.addEventListener("click", () => {
    indicazioniLocale.frecce = [];
    indicazioniLocale.tratti = [];
    inviaEvento({ t: "pulisci" });
  });
}

// ---------- Flusso «controllo»: il sito comanda il programma agente ----------
let rifControllo = null;
let codiceControllo = null;
let pcControllo = null;
let scadeControlloMs = null;
let scollegaControllo = [];
let agenteProntoVisto = false;
let rispostaControlloPresa = false;
let tastieraAttiva = false;
let ultimoMovimento = 0;

function statoControllo(testo) {
  const s = el("stato-controllo");
  if (s) s.textContent = testo;
}
function scollegaTuttoControllo() {
  scollegaControllo.forEach((f) => { try { f(); } catch (e) {} });
  scollegaControllo = [];
}
function canaleControlloAperto() { return canaleControllo && canaleControllo.readyState === "open"; }
function inviaControllo(obj) {
  if (!canaleControlloAperto()) return;
  try { canaleControllo.send(JSON.stringify(obj)); } catch (e) {}
}

async function creaSessioneControllo() {
  if (!utente) {
    statoControllo("Per creare una sessione di controllo devi prima accedere con il tuo account gratuito (pulsante «Accedi» in alto).");
    return;
  }
  const btn = el("btn-crea-controllo");
  btn.disabled = true;
  try {
    const esito = await creaDocumentoSessione("controllo", DURATA_CONTROLLO_MS);
    codiceControllo = esito.codice;
    rifControllo = esito.rif;
    scadeControlloMs = esito.scadeMs;
    agenteProntoVisto = false;
    rispostaControlloPresa = false;
    el("codice-controllo").textContent = codiceControllo;
    el("pannello-controllo").style.display = "block";
    el("btn-avvia-controllo").disabled = true;
    statoControllo("Sessione di controllo creata (valida fino alle " +
      new Date(scadeControlloMs).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) +
      "). Ora la persona da assistere deve aprire il programma sul suo computer e inserire questo codice: quando il programma è pronto, qui si accende il pulsante «Avvia collegamento».");
    scollegaControllo.push(onSnapshot(rifControllo, (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      if (d.stato === "chiusa" && !chiusaDaMe) {
        statoControllo("La sessione è stata chiusa dal programma sull'altro computer.");
        chiudiSessioneControllo(false);
        return;
      }
      if (d.agentePronto === true && !agenteProntoVisto) {
        agenteProntoVisto = true;
        el("btn-avvia-controllo").disabled = false;
        statoControllo("Il programma è collegato e in attesa. Premi «Avvia collegamento» entro pochi minuti per vedere lo schermo e iniziare il controllo.");
      }
      if (d.answer && pcControllo && !rispostaControlloPresa) {
        rispostaControlloPresa = true;
        pcControllo.setRemoteDescription(new RTCSessionDescription(d.answer)).catch(() => {});
      }
    }, () => {}));
  } catch (e) {
    statoControllo(erroreLeggibile(e));
  } finally {
    btn.disabled = false;
  }
}

async function avviaCollegamentoControllo() {
  if (!rifControllo || !agenteProntoVisto) return;
  const btn = el("btn-avvia-controllo");
  btn.disabled = true;
  try {
    pcControllo = new RTCPeerConnection(SERVER_ICE);
    // Il video arriva dal programma: nel nostro invito deve esserci la riga video.
    pcControllo.addTransceiver("video", { direction: "recvonly" });
    canaleControllo = pcControllo.createDataChannel("controllo");
    canaleControllo.onopen = () => {
      statoControllo("Canale di controllo aperto: mouse e tastiera che usi sopra il video agiscono sul computer assistito. Ricorda: dall'altra parte il controllo si può fermare in qualsiasi momento con ESC.");
    };
    pcControllo.ontrack = (e) => {
      const video = el("video-controllo");
      if (e.streams && e.streams[0]) video.srcObject = e.streams[0];
      video.play().catch(() => {});
      el("contenitore-controllo").style.display = "block";
      statoControllo("Collegamento attivo: stai vedendo lo schermo dell'altro computer. Muovi il mouse sul video per comandare, attiva la tastiera con il pulsante dedicato.");
    };
    pcControllo.onicecandidate = (e) => {
      if (e.candidate) addDoc(collection(rifControllo, "candidati-assistente"), candidatoPerFirestore(e.candidate)).catch(() => {});
    };
    pcControllo.onconnectionstatechange = () => {
      if (!pcControllo) return;
      if (pcControllo.connectionState === "failed") {
        statoControllo("La connessione diretta non si è stabilita: può succedere su alcune reti. Chiudi la sessione e riprova; se continua, la rete di uno dei due blocca questo tipo di collegamento.");
      } else if (pcControllo.connectionState === "closed" || pcControllo.connectionState === "disconnected") {
        statoControllo("Collegamento interrotto.");
      }
    };
    scollegaControllo.push(onSnapshot(collection(rifControllo, "candidati-utente"), (snap) => {
      snap.docChanges().forEach(async (mod) => {
        if (mod.type === "added" && pcControllo) {
          try { await pcControllo.addIceCandidate(new RTCIceCandidate(mod.doc.data())); } catch (e) {}
        }
      });
    }, () => {}));
    const offerta = await pcControllo.createOffer();
    await pcControllo.setLocalDescription(offerta);
    await updateDoc(rifControllo, {
      offer: { type: offerta.type, sdp: offerta.sdp },
      stato: "collegamento",
      ultimoSegnale: isoDaMs(Date.now())
    });
    statoControllo("Invito inviato al programma: attendi che accetti il collegamento…");
  } catch (e) {
    statoControllo(erroreLeggibile(e));
    btn.disabled = false;
  }
}

async function chiudiSessioneControllo(segnaChiusa) {
  if (segnaChiusa && rifControllo) {
    chiusaDaMe = true;
    try { await updateDoc(rifControllo, { stato: "chiusa", ultimoSegnale: isoDaMs(Date.now()) }); } catch (e) {}
  }
  scollegaTuttoControllo();
  if (canaleControllo) { try { canaleControllo.close(); } catch (e) {} canaleControllo = null; }
  if (pcControllo) { try { pcControllo.close(); } catch (e) {} pcControllo = null; }
  const v = el("video-controllo");
  if (v) v.srcObject = null;
  el("contenitore-controllo").style.display = "none";
  el("pannello-controllo").style.display = "none";
  tastieraAttiva = false;
  const bt = el("btn-tastiera");
  if (bt) bt.classList.remove("attivo");
  rifControllo = null; codiceControllo = null; scadeControlloMs = null;
  agenteProntoVisto = false; rispostaControlloPresa = false;
  setTimeout(() => { chiusaDaMe = false; }, 500);
}

// Mouse, rotella e tastiera dell'assistente sopra il video del controllo.
function collegaInputControllo() {
  const contenitore = el("contenitore-controllo");
  const video = el("video-controllo");
  if (!contenitore || !video) return;

  contenitore.addEventListener("pointermove", (e) => {
    if (!canaleControlloAperto()) return;
    const ora = Date.now();
    if (ora - ultimoMovimento < 40) return;
    const p = coordinateDaEvento(e, contenitore, video);
    if (!p) return;
    ultimoMovimento = ora;
    inviaControllo(messaggioMouse("mouse_move", p));
  });
  contenitore.addEventListener("pointerdown", (e) => {
    if (!canaleControlloAperto()) return;
    const p = coordinateDaEvento(e, contenitore, video);
    if (!p) return;
    inviaControllo(messaggioMouse("mouse_down", p, { pulsante: e.button === 2 ? "right" : "left" }));
  });
  contenitore.addEventListener("pointerup", (e) => {
    if (!canaleControlloAperto()) return;
    inviaControllo({ tipo: "mouse_up", pulsante: e.button === 2 ? "right" : "left" });
  });
  contenitore.addEventListener("dblclick", (e) => {
    if (!canaleControlloAperto()) return;
    const p = coordinateDaEvento(e, contenitore, video);
    if (!p) return;
    inviaControllo(messaggioMouse("mouse_click", p, { pulsante: "left", doppio: true }));
  });
  contenitore.addEventListener("contextmenu", (e) => { e.preventDefault(); });
  contenitore.addEventListener("wheel", (e) => {
    if (!canaleControlloAperto()) return;
    e.preventDefault();
    inviaControllo({ tipo: "scroll", dy: e.deltaY > 0 ? -3 : 3 });
  }, { passive: false });

  const btnTast = el("btn-tastiera");
  if (btnTast) btnTast.addEventListener("click", () => {
    tastieraAttiva = !tastieraAttiva;
    btnTast.classList.toggle("attivo", tastieraAttiva);
    btnTast.textContent = tastieraAttiva ? "⌨️ Tastiera attiva (tocca per spegnerla)" : "⌨️ Attiva la tastiera";
  });

  window.addEventListener("keydown", (e) => {
    if (!tastieraAttiva || !canaleControlloAperto()) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const modificatori = [];
    if (e.ctrlKey) modificatori.push("ctrl");
    if (e.altKey) modificatori.push("alt");
    if (e.shiftKey) modificatori.push("shift");
    if (e.metaKey) modificatori.push("meta");
    const tastoSingolo = ["Control", "Shift", "Alt", "Meta"].includes(e.key);
    if (tastoSingolo) return;
    if (modificatori.length) {
      const nome = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      inviaControllo({ tipo: "combinazione", tasti: modificatori.concat([nome]) });
    } else {
      // Nota: "Escape" viene ignorato dal programma di proposito (è il tasto
      // di emergenza della persona assistita), qui lo lasciamo passare.
      inviaControllo({ tipo: "tasto", tasto: e.key });
    }
    if (e.key === "Tab" || e.key === " " || e.key.startsWith("Arrow")) e.preventDefault();
  });

  const btnTesto = el("btn-invia-testo");
  if (btnTesto) btnTesto.addEventListener("click", () => {
    const input = el("input-testo-controllo");
    const testo = (input.value || "").slice(0, 500);
    if (!testo) return;
    inviaControllo({ tipo: "testo", testo: testo });
    input.value = "";
  });
}

// ---------- Chiusura sessione visione ----------
async function fineSessione(segnaChiusa) {
  fermaDisegno();
  if (segnaChiusa && rifSessione && !chiusaDaMe) {
    chiusaDaMe = true;
    try { await updateDoc(rifSessione, { stato: "chiusa", ultimoSegnale: isoDaMs(Date.now()) }); } catch (e) {}
  }
  scollegaTutto();
  if (canaleDati) { try { canaleDati.close(); } catch (e) {} canaleDati = null; }
  if (pc) { try { pc.close(); } catch (e) {} pc = null; }
  if (flussoLocale) { flussoLocale.getTracks().forEach((t) => t.stop()); flussoLocale = null; }
  const vl = el("video-locale"); if (vl) vl.srcObject = null;
  const vr = el("video-remoto"); if (vr) vr.srcObject = null;
  el("avviso-condivisione").style.display = "none";
  el("sessione-schermo").style.display = "none";
  el("sessione-assistente").style.display = "none";
  el("sezione-chat").style.display = "none";
  el("scelta-ruolo").style.display = "grid";
  const btnCond = el("btn-condividi");
  if (btnCond) { btnCond.disabled = false; btnCond.style.display = "inline-block"; }
  el("btn-interrompi").style.display = "none";
  const box = el("elenco-messaggi"); if (box) box.innerHTML = "";
  ruolo = null; codice = null; rifSessione = null; scadeMs = null;
  setTimeout(() => { chiusaDaMe = false; }, 500);
  eventiVisti.clear();
  [indicazioniLocale, indicazioniRemoto].forEach((st) => {
    st.frecce = []; st.tratti = []; st.impulsi = []; st.scia = [];
    st.puntatore.visibile = false;
  });
}

// ---------- Avvio ----------
const cfg = window.FIREBASE_CONFIG || {};
if (cfg.apiKey && cfg.apiKey !== "DA_INSERIRE") {
  const app = getApps().length ? getApp() : initializeApp(cfg);
  auth = getAuth(app);
  db = getFirestore(app);
  onAuthStateChanged(auth, (u) => { utente = u; });
} else {
  messaggio("Il servizio è in fase di attivazione: riprova più tardi, oppure contattaci via email.", "errore");
}

const btnCrea = el("btn-crea-sessione");
if (btnCrea) btnCrea.addEventListener("click", creaSessione);
const btnCond = el("btn-condividi");
if (btnCond) btnCond.addEventListener("click", condividiSchermo);
const btnInt = el("btn-interrompi");
if (btnInt) btnInt.addEventListener("click", () => {
  messaggio("Hai interrotto la condivisione: la sessione è stata chiusa.", "info");
  fineSessione(true);
});
const btnColl = el("btn-collegati");
if (btnColl) btnColl.addEventListener("click", collegatiSessione);
const btnChiudi = el("btn-chiudi-sessione");
if (btnChiudi) btnChiudi.addEventListener("click", () => {
  messaggio("Hai chiuso la sessione di assistenza.", "info");
  fineSessione(true);
});
const formMsg = el("form-messaggio");
if (formMsg) formMsg.addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = el("input-messaggio");
  const testo = (input.value || "").trim();
  if (!testo) return;
  input.value = "";
  try { await inviaMessaggioChat(testo); }
  catch (err) { messaggio(erroreLeggibile(err), "errore"); }
});
const btnCreaCtrl = el("btn-crea-controllo");
if (btnCreaCtrl) btnCreaCtrl.addEventListener("click", creaSessioneControllo);
const btnAvviaCtrl = el("btn-avvia-controllo");
if (btnAvviaCtrl) btnAvviaCtrl.addEventListener("click", avviaCollegamentoControllo);
const btnChiudiCtrl = el("btn-chiudi-controllo");
if (btnChiudiCtrl) btnChiudiCtrl.addEventListener("click", () => {
  statoControllo("Sessione di controllo chiusa da te.");
  chiudiSessioneControllo(true);
});
collegaStrumentiAssistente();
collegaInputControllo();
