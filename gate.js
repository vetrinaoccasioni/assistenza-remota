// Blocco dell'assistenza remota per chi non è registrato con email verificata.
// Regola ferrea di Gianluca: l'Assistenza Remota è GRATUITA, ma si usa solo
// dopo la registrazione gratuita con email verificata (link di Firebase
// oppure codice OTP via email: il segno OTP sta su Firestore «utenti»/<uid>).
// Nota tecnica: questo file usa l'app Firebase predefinita, la stessa di
// auth.js, così lo stato di accesso è condiviso con la pagina account.
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const area = document.getElementById("area-assistenza");
const blocco = document.getElementById("blocco-registrazione");
const bloccoExtra = document.getElementById("blocco-extra");

// Il servizio è abilitato SOLO se: utente loggato E email verificata
// (verifica via link Firebase oppure verifica OTP registrata dal server).
async function utenteAbilitato(user, db) {
  if (!user) return false;
  if (user.emailVerified) return true;
  if (db) {
    try {
      const snap = await getDoc(doc(db, "utenti", user.uid));
      if (snap.exists() && snap.data().otpVerificato === true) return true;
    } catch (e) { /* Firestore non raggiungibile: resta solo la verifica via link */ }
  }
  return false;
}

function mostraBlocco(extra) {
  if (area) area.style.display = "none";
  if (blocco) blocco.style.display = "block";
  if (bloccoExtra) {
    bloccoExtra.textContent = extra || "";
    bloccoExtra.style.display = extra ? "block" : "none";
  }
  window.ASSISTENZA_ABILITATA = false;
}

function mostraServizio() {
  if (blocco) blocco.style.display = "none";
  if (area) area.style.display = "block";
  window.ASSISTENZA_ABILITATA = true;
  document.dispatchEvent(new CustomEvent("assistenza-abilitata"));
}

const cfg = window.FIREBASE_CONFIG || {};
if (!cfg.apiKey || cfg.apiKey === "DA_INSERIRE") {
  mostraBlocco("La registrazione è in fase di attivazione: riprova più tardi, oppure contattaci via email.");
} else {
  const app = getApps().length ? getApp() : initializeApp(cfg);
  const auth = getAuth(app);
  const db = getFirestore(app);
  // Finché Firebase non risponde, il servizio resta nascosto e bloccato.
  mostraBlocco("");
  onAuthStateChanged(auth, async (user) => {
    if (await utenteAbilitato(user, db)) {
      mostraServizio();
    } else if (user) {
      mostraBlocco("Hai già un account, ma la tua email non è ancora verificata: apri «Il mio account» e completa la verifica (link via email o codice OTP) per avviare la tua sessione di assistenza.");
    } else {
      mostraBlocco("");
    }
  });
}
