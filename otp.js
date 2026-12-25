// Verifica dell'email con codice OTP a 6 cifre via email — Assistenza Remota Bisesi Gianluca.
// Flusso voluto da Gianluca: registrazione → codice a 6 cifre via email →
// inserimento del codice → account attivo. Mai SMS.
//
// Come funziona qui:
// - Il codice viene generato e inviato SOLO dal componente server
//   (Cloud Functions + servizio email): gli indirizzi stanno in otp-config.js.
// - Se gli indirizzi non sono ancora configurati, questa pagina lo dice in
//   chiaro e NON finge invii: nel frattempo la verifica avviene con il link
//   email di Firebase (gestito da auth.js).
// - Quando il server conferma il codice, scrive su Firestore
//   «utenti»/<uid> { otpVerificato: true }: il blocco del servizio
//   (gate.js) accetta sia emailVerified di Firebase sia questo segno OTP.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const cfg = window.FIREBASE_CONFIG || {};
const otpCfg = window.OTP_CONFIG || {};
const sezione = document.getElementById("sezione-otp");

if (sezione && cfg.apiKey && cfg.apiKey !== "DA_INSERIRE") {
  const app = initializeApp(cfg, "otp");
  const auth = getAuth(app);
  const db = getFirestore(app);

  const msg = document.getElementById("otp-msg");
  const avviso = document.getElementById("otp-avviso-config");
  const btnInvia = document.getElementById("btn-otp-invia");
  const btnVerifica = document.getElementById("btn-otp-verifica");
  const inputCodice = document.getElementById("otp-codice");
  const configurato = Boolean(otpCfg.richiediUrl && otpCfg.verificaUrl);

  function mostraMsg(testo, ok) {
    if (!msg) return;
    msg.textContent = testo;
    msg.className = "auth-msg " + (ok ? "ok" : "errore");
    msg.style.display = "block";
  }

  async function otpGiaVerificato(u) {
    try {
      const snap = await getDoc(doc(db, "utenti", u.uid));
      return snap.exists() && snap.data().otpVerificato === true;
    } catch (e) { return false; }
  }

  onAuthStateChanged(auth, async (u) => {
    if (!u) { sezione.style.display = "none"; return; }
    if (u.emailVerified || (await otpGiaVerificato(u))) {
      sezione.style.display = "none";
      return;
    }
    sezione.style.display = "block";
    if (!configurato && avviso) {
      // Trasparenza: niente invii simulati. Il codice via email richiede
      // il componente server (vedi otp-config.js); per ora vale il link.
      avviso.style.display = "block";
      if (btnInvia) btnInvia.disabled = true;
      if (btnVerifica) btnVerifica.disabled = true;
      if (inputCodice) inputCodice.disabled = true;
    }
  });

  if (btnInvia) btnInvia.addEventListener("click", async () => {
    if (!configurato) {
      mostraMsg("L'invio del codice via email è in fase di attivazione: per ora completa la verifica con il link che ti abbiamo inviato via email.", false);
      return;
    }
    const u = auth.currentUser;
    if (!u) { mostraMsg("Devi prima accedere con il tuo account.", false); return; }
    btnInvia.disabled = true;
    try {
      const token = await u.getIdToken();
      const r = await fetch(otpCfg.richiediUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
        body: JSON.stringify({ email: u.email })
      });
      if (!r.ok) throw new Error("richiesta non riuscita");
      mostraMsg("Codice inviato! Controlla la tua casella email (anche lo spam) e inserisci qui il codice a 6 cifre: vale 10 minuti.", true);
    } catch (e) {
      mostraMsg("Non sono riuscito a inviare il codice: riprova tra poco.", false);
    } finally { btnInvia.disabled = false; }
  });

  if (btnVerifica) btnVerifica.addEventListener("click", async () => {
    if (!configurato) {
      mostraMsg("L'invio del codice via email è in fase di attivazione: per ora completa la verifica con il link che ti abbiamo inviato via email.", false);
      return;
    }
    const u = auth.currentUser;
    if (!u) { mostraMsg("Devi prima accedere con il tuo account.", false); return; }
    const codice = (inputCodice && inputCodice.value || "").trim();
    if (!/^\d{6}$/.test(codice)) {
      mostraMsg("Inserisci il codice a 6 cifre che hai ricevuto via email.", false);
      return;
    }
    btnVerifica.disabled = true;
    try {
      const token = await u.getIdToken();
      const r = await fetch(otpCfg.verificaUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
        body: JSON.stringify({ codice: codice })
      });
      const dati = await r.json().catch(() => ({}));
      if (r.ok && dati.verificato) {
        mostraMsg("Codice corretto: il tuo account è attivo! Ora puoi usare l'assistenza remota.", true);
        sezione.style.display = "none";
        document.dispatchEvent(new CustomEvent("auth-pronto", { detail: { user: u, otp: true } }));
      } else {
        mostraMsg("Codice non corretto o scaduto: controlla l'email e riprova, oppure richiedi un nuovo codice.", false);
      }
    } catch (e) {
      mostraMsg("Non sono riuscito a controllare il codice: riprova tra poco.", false);
    } finally { btnVerifica.disabled = false; }
  });
}
