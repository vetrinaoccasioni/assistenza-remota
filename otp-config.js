// Configurazione del servizio OTP via email (codice a 6 cifre) — Assistenza Remota Bisesi Gianluca.
//
// STATO: gli indirizzi qui sotto sono VUOTI perché l'invio reale del codice
// NON può avvenire da un sito statico: serve un piccolo componente server.
// Finché gli indirizzi sono vuoti, la pagina account lo dice chiaramente
// all'utente e la verifica dell'email avviene con il link di Firebase
// (già attivo). Nessun codice viene generato o "finto inviato" dal browser.
//
// COSA MANCA per attivare l'invio reale del codice via email:
// 1. Due Cloud Functions sul progetto Firebase «vetrina-occasioni»
//    (piano Blaze) — oppure un equivalente servizio server:
//      - richiediOtp: genera il codice a 6 cifre, lo salva su Firestore
//        (raccolta «otp», documento per uid, SOLO hash del codice,
//        scadenza 10 minuti, massimo 5 tentativi) e lo invia via email.
//      - verificaOtp: confronta il codice inserito con l'hash salvato;
//        se è giusto segna l'utente come verificato (documento
//        «utenti»/<uid> con otpVerificato = true) e cancella il codice.
// 2. Un servizio di invio email collegato alle Functions, per esempio:
//      - l'estensione Firebase «Trigger Email» con un SMTP dedicato, oppure
//      - un account Brevo / Mailjet / SendGrid con chiave API lato server.
//    (Mai SMS: la regola di Gianluca è codice SOLO via email.)
// 3. Pubblicare le due Functions e incollare qui i loro indirizzi HTTPS:
//      richiediUrl: "https://.../richiediOtp"
//      verificaUrl: "https://.../verificaOtp"
// Appena gli indirizzi sono presenti, otp.js attiva da solo il flusso
// completo: richiesta codice → email → inserimento → account attivo.
window.OTP_CONFIG = {
  richiediUrl: "",
  verificaUrl: ""
};
