// Registrazione e accesso utenti (Firebase Authentication).
// Gestisce: link "Accedi/Il mio account" nel menu, moduli di accesso e registrazione
// nella pagina account.html, accesso con Google ed uscita.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, signOut,
  sendEmailVerification
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const cfg = window.FIREBASE_CONFIG || {};
export const configurato = cfg.apiKey && cfg.apiKey !== "DA_INSERIRE";

let auth = null;
if (configurato) {
  const app = initializeApp(cfg);
  auth = getAuth(app);
}
export { auth };

function messaggio(testo, ok) {
  const el = document.getElementById("auth-msg");
  if (!el) return;
  el.textContent = testo;
  el.className = "auth-msg " + (ok ? "ok" : "errore");
  el.style.display = "block";
}

function erroreLeggibile(e) {
  const c = (e && e.code) || "";
  if (c.includes("email-already-in-use")) return "Questa email risulta già registrata: prova ad accedere.";
  if (c.includes("invalid-email")) return "L'indirizzo email non è scritto correttamente.";
  if (c.includes("weak-password")) return "La password è troppo debole: usa almeno 6 caratteri.";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found"))
    return "Email o password non corretti.";
  if (c.includes("popup-closed")) return "La finestra di accesso Google è stata chiusa: riprova.";
  if (c.includes("unauthorized-domain")) return "Dominio non ancora autorizzato: la registrazione sarà attiva a breve.";
  return "Qualcosa non ha funzionato (" + (c || "errore") + "). Riprova tra poco.";
}

// Aggiorna il link nel menu in base allo stato di accesso.
const link = document.getElementById("auth-link");
if (auth && link) {
  onAuthStateChanged(auth, (u) => {
    link.textContent = u ? "Il mio account" : "Accedi";
  });
}

// Logica della pagina account (presente solo in account.html).
const boxFuori = document.getElementById("box-non-autenticato");
if (boxFuori) {
  if (!configurato) {
    messaggio("La registrazione è in fase di attivazione: riprova più tardi, oppure contattaci via email.", false);
  } else {
    const boxDentro = document.getElementById("box-autenticato");
    onAuthStateChanged(auth, (u) => {
      if (u) {
        boxFuori.style.display = "none";
        if (boxDentro) {
          boxDentro.style.display = "block";
          const em = document.getElementById("auth-email");
          if (em) em.textContent = u.email;
          // Avviso verifica email: senza verifica non si può usare l'assistenza remota.
          let avv = document.getElementById("avviso-verifica");
          if (!u.emailVerified) {
            if (!avv) {
              avv = document.createElement("div");
              avv.id = "avviso-verifica";
              avv.className = "auth-box";
              avv.innerHTML = "<p><strong>Email da verificare.</strong> Ti abbiamo inviato un'email con un link di verifica: cliccalo per attivare l'account. Senza la verifica non puoi usare l'assistenza remota.</p>" +
                '<p><button type="button" id="btn-reinvia-verifica" class="pulsante">Reinvia email di verifica</button></p>';
              boxDentro.insertBefore(avv, boxDentro.firstChild);
              document.getElementById("btn-reinvia-verifica").addEventListener("click", async () => {
                try {
                  await sendEmailVerification(auth.currentUser);
                  messaggio("Email di verifica inviata di nuovo: controlla la tua casella (anche lo spam).", true);
                } catch (e) { messaggio(erroreLeggibile(e), false); }
              });
            }
          } else if (avv) { avv.remove(); }
        }
        document.dispatchEvent(new CustomEvent("auth-pronto", { detail: { user: u } }));
      } else {
        boxFuori.style.display = "block";
        if (boxDentro) boxDentro.style.display = "none";
      }
    });

    const fReg = document.getElementById("form-registrazione");
    if (fReg) fReg.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      try {
        const cred = await createUserWithEmailAndPassword(auth,
          document.getElementById("reg-email").value.trim(),
          document.getElementById("reg-password").value);
        try { await sendEmailVerification(cred.user); } catch (e) {}
        messaggio("Registrazione completata! Ti abbiamo inviato un'email di verifica: clicca il link nell'email per attivare l'account. Senza la verifica non potrai usare l'assistenza remota.", true);
      } catch (e) { messaggio(erroreLeggibile(e), false); }
    });

    const fLog = document.getElementById("form-accesso");
    if (fLog) fLog.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      try {
        await signInWithEmailAndPassword(auth,
          document.getElementById("log-email").value.trim(),
          document.getElementById("log-password").value);
        messaggio("Accesso effettuato: bentornato!", true);
      } catch (e) { messaggio(erroreLeggibile(e), false); }
    });

    const bGoogle = document.getElementById("btn-google");
    if (bGoogle) bGoogle.addEventListener("click", async () => {
      try {
        await signInWithPopup(auth, new GoogleAuthProvider());
        messaggio("Accesso con Google effettuato!", true);
      } catch (e) { messaggio(erroreLeggibile(e), false); }
    });

    const bEsci = document.getElementById("btn-esci");
    if (bEsci) bEsci.addEventListener("click", async () => { await signOut(auth); });
  }
}
