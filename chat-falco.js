/* Chat Falco — assistente dei siti attività di Gianluca Bisesi.
   File unico e autonomo: stili iniettati da JS, nessuna dipendenza.
   Backend: Firestore REST API del progetto «vetrina-occasioni» (collezione chat-sito). */
(function () {
  "use strict";

  /* Config Firebase — STESSO progetto del sito principale (vetrina-occasioni). */
  var CF_CONFIG = {
    apiKey: "AIzaSyAgtNsTrNMltF3u-H9BL0qVfq-imiVLGQo",
    projectId: "vetrina-occasioni"
  };
  var CF_BASE = "https://firestore.googleapis.com/v1/projects/" + CF_CONFIG.projectId +
    "/databases/(default)/documents";
  var CF_KEY = "?key=" + CF_CONFIG.apiKey;

  var BENVENUTO = "Ciao! Sono Falco, l'assistente di Siti Web & Social Media Manager 👋 Chiedimi pure prezzi, servizi e tempi: le risposte più comuni le ho già pronte. Per il resto ti rispondo io in pochi minuti, oppure ti faccio richiamare da Gianluca.";
  var FALLBACK = "Grazie! Questa te la rispondo io di persona: di solito entro pochi minuti (nelle ore diurne). Resta pure su questa pagina oppure torna più tardi: trovi la mia risposta qui. Se hai urgenza, dal pulsante WhatsApp sul sito ti risponde Gianluca.";

  /* ---------------- Risposte pronte ---------------- */
  function rispostaPronta(testo) {
    var t = " " + String(testo || "").toLowerCase().replace(/\s+/g, " ").trim() + " ";
    var salutoSolo = /^\s*(ciao|buongiorno|buonasera|buon giorno|salve|ehi|hey)[\s!.,]*$/.test(t.trim());
    if (salutoSolo) {
      return "Ciao! 👋 Come posso aiutarti? Puoi chiedermi prezzi, servizi, Vetrina Duo o le app gratuite — oppure scrivimi pure liberamente.";
    }
    if (/robot|umano|sei vero|persona vera|intelligenza artificiale|sei una persona|bot\b/.test(t)) {
      return "Sono Falco, l'assistente digitale del sito: le risposte più comuni le do subito io, le altre le legge Gianluca e ti rispondo io per lui entro pochi minuti. Se preferisci parlare direttamente con lui, lascia il tuo numero e ti richiama.";
    }
    if (/vetrina duo|card sconti|\bduo\b/.test(t)) {
      return "Vetrina Duo è la nostra card sconti: 4,99€ all'anno per i clienti, attiva da febbraio 2027. Per i commercianti l'accredito è GRATUITO: i tuoi clienti usano la card e tu non paghi nulla. Vuoi accreditare la tua attività? Lasciami il nome del negozio e ti ricontattiamo.";
    }
    if (/email marketing|newsletter|invii al mese|mailing/.test(t)) {
      return "Il pacchetto email marketing comprende 5.000 invii al mese e la gestione della newsletter: 30€/mese fino al 31/12/2026, poi «Offerta di benvenuto 2027» a 29,99€/mese. Pensiamo noi a testi e invii.";
    }
    if (/app gratuit|le app|app vetrina|app su misura|applicazione|scaricare l.app/.test(t)) {
      return "Abbiamo app gratuite per fatture, diario di bordo, CV, buste paga, centri sportivi, dieta e altro: le trovi tutte nella pagina «Le mie app gratuite» del sito. E per la tua attività: App Vetrina a 249€ una tantum, App su Misura da 499€, gestione e aggiornamenti 30€/mese.";
    }
    var parlaPrezzi = /prezz|cost|quanto|tariff|spendo|spesa/.test(t);
    if (parlaPrezzi && /social|facebook|instagram|pagina|post\b/.test(t)) {
      return "La gestione social (Facebook e Instagram) costa 99€/mese. Col sito vetrina insieme, il pacchetto completo è 150€/mese IVA inclusa, e il sito da solo costa 99€ una tantum con 3 email incluse.";
    }
    if (parlaPrezzi) {
      return "Il sito vetrina costa 99€ una tantum, con 3 email personalizzate incluse. Se vuoi anche Facebook e Instagram gestiti da noi, il pacchetto completo è 150€/mese IVA inclusa. Vuoi un preventivo gratuito su misura? Lasciami il tuo numero e ti richiama Gianluca.";
    }
    if (/cosa fate|che fate|servizi|di cosa vi occupate|vi occupate/.test(t)) {
      return "Realizziamo siti vetrina per attività locali, gestiamo Facebook e Instagram, creiamo app su misura e curiamo l'email marketing. Il preventivo è gratuito: dimmi pure cosa ti serve e ti dico subito la strada più semplice.";
    }
    if (/quanto tempo|tempi|tempistiche|in quanto|quando (è|e|sarebbe) pronto|pronto in/.test(t)) {
      return "Di solito il sito vetrina è pronto in pochi giorni lavorativi dalla conferma dei materiali. Per i tempi esatti sul tuo caso, il preventivo gratuito di Gianluca ti dice tutto senza impegno.";
    }
    if (/contatt|telefono|whatsapp|vostro numero|chiamarvi|richiam/.test(t)) {
      return "Il modo più veloce è WhatsApp: trovi il pulsante verde qui sul sito e ti risponde Gianluca. Oppure lascia qui in chat il tuo numero e ti richiama lui.";
    }
    if (/dove siete|di dove|zona|sede|ubicati|trovarvi/.test(t)) {
      return "Siamo a Termini Imerese (PA) e lavoriamo online con clienti in tutta Italia: preventivi, consegne e assistenza avvengono a distanza, senza che tu debba spostarti.";
    }
    if (/orari|quando siete aperti|a che ora|aperti la/.test(t)) {
      return "Online siamo sempre aperti: la chat è attiva a qualsiasi ora e le risposte personali arrivano di solito entro pochi minuti nelle ore diurne.";
    }
    if (/recension/.test(t)) {
      return "Le recensioni dei nostri clienti le trovi nella pagina Recensioni del sito — e se lavori con noi, la tua è la benvenuta.";
    }
    if (/pagament|come pago|come si paga|acconto|bonifico|pagare in|a rate/.test(t)) {
      return "Per pagamenti e acconti ti segue Gianluca nel preventivo gratuito: ti indica tutto lui, in chiaro, prima di partire. Nessun costo nascosto.";
    }
    return null;
  }

  /* ---------------- Stili ---------------- */
  var css = [
    ".cf-blocco{text-align:center;margin:26px auto 10px auto;padding:0 12px;box-sizing:border-box;}",
    ".cf-bottone{display:inline-block;background:#1f9d55;color:#ffffff;font-weight:800;font-size:16px;letter-spacing:.2px;padding:13px 26px;border:2px solid #c9a227;border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer;font-family:inherit;}",
    ".cf-bottone:hover{filter:brightness(1.07);}",
    ".cf-nota{font-size:12px;color:#6b7684;text-align:center;margin-top:7px;}",
    ".cf-pannello{position:fixed;left:50%;transform:translateX(-50%);bottom:14px;width:min(400px,calc(100vw - 16px));height:min(560px,calc(100dvh - 28px));background:#ffffff;border:1px solid #d7e0e8;border-radius:18px;box-shadow:0 12px 34px rgba(20,40,70,.28);z-index:99990;display:none;flex-direction:column;overflow:hidden;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#14202e;box-sizing:border-box;}",
    ".cf-pannello.cf-aperto{display:flex;}",
    ".cf-testata{background:#1f4e79;color:#ffffff;padding:10px 12px;display:flex;align-items:center;gap:10px;flex:0 0 auto;}",
    ".cf-avatar{width:34px;height:34px;border-radius:50%;background:#c9a227;color:#1f4e79;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:16px;flex:0 0 auto;}",
    ".cf-titolo{font-size:14px;font-weight:700;line-height:1.2;}",
    ".cf-sotto{font-size:11px;opacity:.92;}",
    ".cf-sotto .cf-pallino{color:#5eead4;}",
    ".cf-chiudi{margin-left:auto;background:transparent;border:0;color:#ffffff;font-size:17px;cursor:pointer;padding:4px 6px;line-height:1;}",
    ".cf-corpo{flex:1 1 auto;overflow-y:auto;padding:12px;background:#f6f8fa;}",
    ".cf-msg{max-width:88%;padding:9px 11px;font-size:13px;line-height:1.45;border-radius:12px;margin:0 0 8px 0;white-space:pre-wrap;word-break:break-word;box-sizing:border-box;}",
    ".cf-msg-sx{background:#ffffff;border:1px solid #e3eaf1;border-top-left-radius:4px;}",
    ".cf-msg-dx{background:#dcf2e3;border:1px solid #bfe6cd;border-top-right-radius:4px;margin-left:auto;}",
    ".cf-form{background:#ffffff;border:1px solid #e3eaf1;border-radius:12px;padding:10px 11px;}",
    ".cf-form-titolo{font-size:11px;font-weight:700;color:#43536a;margin-bottom:6px;}",
    ".cf-input{width:100%;border:1px solid #ccd6e0;border-radius:8px;padding:8px 9px;font-size:13px;margin-bottom:6px;box-sizing:border-box;font-family:inherit;}",
    ".cf-consenso{font-size:11px;color:#43536a;line-height:1.4;display:flex;gap:6px;align-items:flex-start;}",
    ".cf-consenso input{margin-top:1px;}",
    ".cf-inizia{width:100%;background:#1f4e79;color:#ffffff;text-align:center;font-size:13px;font-weight:700;border-radius:8px;padding:9px;margin-top:8px;border:0;cursor:pointer;font-family:inherit;}",
    ".cf-errore{font-size:12px;color:#b3261e;margin-top:6px;min-height:14px;}",
    ".cf-rapidi{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin:4px 0 2px 0;}",
    ".cf-rapido{border:1px solid #1f4e79;color:#1f4e79;background:#ffffff;font-size:12px;font-weight:600;border-radius:999px;padding:5px 10px;cursor:pointer;font-family:inherit;}",
    ".cf-lenta{font-size:11px;color:#8a6d1a;text-align:center;min-height:13px;margin-top:2px;}",
    ".cf-inputriga{display:flex;gap:8px;padding:10px;border-top:1px solid #e3eaf1;background:#ffffff;flex:0 0 auto;box-sizing:border-box;}",
    ".cf-testo{flex:1;border:1px solid #ccd6e0;border-radius:999px;padding:8px 12px;font-size:13px;font-family:inherit;box-sizing:border-box;}",
    ".cf-invia{background:#1f9d55;color:#ffffff;font-weight:700;font-size:13px;border-radius:999px;padding:8px 14px;border:0;cursor:pointer;font-family:inherit;}",
    ".cf-piede{font-size:10.5px;color:#7a8794;text-align:center;padding:6px 10px;background:#ffffff;border-top:1px solid #eef2f6;flex:0 0 auto;}",
    "@media (max-width:480px){.cf-pannello{bottom:0;width:100vw;height:100dvh;border-radius:0;}}"
  ].join("\n");
  var stile = document.createElement("style");
  stile.textContent = css;
  document.head.appendChild(stile);

  function el(tag, cls, testo) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  }
  function idCasuale(n) {
    var c = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789", s = "";
    for (var i = 0; i < n; i++) s += c.charAt(Math.floor(Math.random() * c.length));
    return s;
  }
  function leggiJSON(chiave) {
    try { var v = localStorage.getItem(chiave); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function salvaJSON(chiave, val) {
    try { localStorage.setItem(chiave, JSON.stringify(val)); } catch (e) {}
  }

  /* ---------------- Backend Firestore REST ---------------- */
  function fvStringa(v) { return { stringValue: String(v) }; }
  function fvBool(v) { return { booleanValue: !!v }; }

  function cfFetch(url, opzioni) {
    return fetch(url, opzioni).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.status === 204 ? null : r.json().catch(function () { return null; });
    });
  }
  function creaConversazione(dati) {
    var url = CF_BASE + "/chat-sito" + CF_KEY + "&documentId=" + encodeURIComponent(stato.convId);
    return cfFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: {
        nome: fvStringa(dati.nome),
        email: fvStringa(dati.email),
        consenso: fvBool(true),
        sito: fvStringa(location.hostname),
        pagina: fvStringa(location.pathname),
        creato: fvStringa(new Date().toISOString()),
        ultimoTesto: fvStringa(""),
        daLeggere: fvBool(true)
      } })
    });
  }
  function inviaMessaggio(da, testo) {
    var url = CF_BASE + "/chat-sito/" + encodeURIComponent(stato.convId) + "/messaggi" + CF_KEY;
    return cfFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: {
        da: fvStringa(da),
        testo: fvStringa(testo),
        quando: fvStringa(new Date().toISOString())
      } })
    });
  }
  function aggiornaConversazione(ultimoTesto) {
    var maschera = "updateMask.fieldPaths=ultimoTesto&updateMask.fieldPaths=daLeggere&updateMask.fieldPaths=ultimoQuando";
    var url = CF_BASE + "/chat-sito/" + encodeURIComponent(stato.convId) + CF_KEY + "&" + maschera;
    return cfFetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: {
        ultimoTesto: fvStringa(ultimoTesto),
        daLeggere: fvBool(true),
        ultimoQuando: fvStringa(new Date().toISOString())
      } })
    });
  }
  function leggiMessaggi() {
    var url = CF_BASE + "/chat-sito/" + encodeURIComponent(stato.convId) + "/messaggi" + CF_KEY + "&pageSize=300";
    return cfFetch(url, { method: "GET" }).then(function (data) {
      var docs = (data && data.documents) || [];
      var out = docs.map(function (d) {
        var f = d.fields || {};
        return {
          nome: d.name,
          da: f.da ? f.da.stringValue : "",
          testo: f.testo ? f.testo.stringValue : "",
          quando: f.quando ? f.quando.stringValue : ""
        };
      });
      out.sort(function (a, b) { return a.quando < b.quando ? -1 : (a.quando > b.quando ? 1 : 0); });
      return out;
    });
  }

  /* ---------------- Stato e interfaccia ---------------- */
  var stato = {
    dati: leggiJSON("cf_dati"),
    convId: localStorage.getItem("cf_conv") || null,
    visti: {},
    polling: null,
    booleanoAvviato: false
  };

  var blocco = el("div", "cf-blocco");
  var bottone = el("button", "cf-bottone", "💬 Entra in chat con noi ADESSO");
  bottone.type = "button";
  var nota = el("div", "cf-nota", "Risponde Falco, l'assistente del sito — di solito in pochi minuti.");
  blocco.appendChild(bottone);
  blocco.appendChild(nota);

  var pannello = el("div", "cf-pannello");
  var testata = el("div", "cf-testata");
  testata.appendChild(el("div", "cf-avatar", "F"));
  var titBox = el("div");
  titBox.appendChild(el("div", "cf-titolo", "Chat Falco"));
  var sotto = el("div", "cf-sotto");
  var pallino = el("span", "cf-pallino", "●");
  sotto.appendChild(pallino);
  sotto.appendChild(document.createTextNode(" Assistente del sito · risponde in pochi minuti"));
  titBox.appendChild(sotto);
  testata.appendChild(titBox);
  var chiudi = el("button", "cf-chiudi", "✕");
  chiudi.type = "button";
  testata.appendChild(chiudi);
  pannello.appendChild(testata);

  var corpo = el("div", "cf-corpo");
  pannello.appendChild(corpo);
  var lenta = el("div", "cf-lenta", "");
  pannello.appendChild(lenta);
  var rigaInput = el("div", "cf-inputriga");
  var campoTesto = el("input", "cf-testo");
  campoTesto.type = "text";
  campoTesto.placeholder = "Scrivi un messaggio…";
  campoTesto.setAttribute("aria-label", "Scrivi un messaggio");
  var bottoneInvia = el("button", "cf-invia", "Invia");
  bottoneInvia.type = "button";
  rigaInput.appendChild(campoTesto);
  rigaInput.appendChild(bottoneInvia);
  rigaInput.style.display = "none";
  pannello.appendChild(rigaInput);
  pannello.appendChild(el("div", "cf-piede", "La conversazione resta su questo dispositivo: la leggiamo solo noi per risponderti."));

  function monta() {
    var footer = document.querySelector("footer");
    if (footer && footer.parentNode) footer.parentNode.insertBefore(blocco, footer);
    else document.body.appendChild(blocco);
    document.body.appendChild(pannello);
  }
  if (document.body) monta();
  else document.addEventListener("DOMContentLoaded", monta);

  function segnalaLenta(on) {
    lenta.textContent = on ? "Connessione lenta: riprovo…" : "";
  }
  function aggiungiBolla(da, testo) {
    var b = el("div", "cf-msg " + (da === "visitatore" ? "cf-msg-dx" : "cf-msg-sx"), testo);
    corpo.appendChild(b);
    corpo.scrollTop = corpo.scrollHeight;
    return b;
  }

  function mostraForm() {
    corpo.innerHTML = "";
    var form = el("div", "cf-form");
    form.appendChild(el("div", "cf-form-titolo", "PER INIZIARE, I TUOI DATI"));
    var inNome = el("input", "cf-input");
    inNome.type = "text"; inNome.placeholder = "Nome"; inNome.setAttribute("aria-label", "Nome");
    var inEmail = el("input", "cf-input");
    inEmail.type = "email"; inEmail.placeholder = "Email"; inEmail.setAttribute("aria-label", "Email");
    var lab = el("label", "cf-consenso");
    var chk = document.createElement("input");
    chk.type = "checkbox";
    lab.appendChild(chk);
    lab.appendChild(el("span", null, "Autorizzo l'uso della mia email per essere ricontattato e ricevere offerte e novità."));
    var btn = el("button", "cf-inizia", "Inizia la chat");
    btn.type = "button";
    var err = el("div", "cf-errore", "");
    form.appendChild(inNome);
    form.appendChild(inEmail);
    form.appendChild(lab);
    form.appendChild(btn);
    form.appendChild(err);
    corpo.appendChild(form);
    btn.addEventListener("click", function () {
      var nome = inNome.value.trim();
      var email = inEmail.value.trim();
      if (!nome) { err.textContent = "Scrivi il tuo nome, per favore."; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = "Controlla l'indirizzo email, per favore."; return; }
      if (!chk.checked) { err.textContent = "Per iniziare serve la casella di autorizzazione selezionata."; return; }
      err.textContent = "";
      stato.dati = { nome: nome, email: email, consenso: true };
      salvaJSON("cf_dati", stato.dati);
      avviaChat();
    });
  }

  function mostraRapidi() {
    var box = el("div", "cf-rapidi");
    [["Prezzi", "Quanto costa un sito?"], ["Cosa fate", "Cosa fate?"], ["Vetrina Duo", "Cos'è Vetrina Duo?"], ["App gratuite", "Che app gratuite avete?"]].forEach(function (coppia) {
      var b = el("button", "cf-rapido", coppia[0]);
      b.type = "button";
      b.addEventListener("click", function () { gestisciInvio(coppia[1]); });
      box.appendChild(b);
    });
    corpo.appendChild(box);
    corpo.scrollTop = corpo.scrollHeight;
  }

  function avviaChat() {
    corpo.innerHTML = "";
    rigaInput.style.display = "flex";
    aggiungiBolla("auto", BENVENUTO);
    mostraRapidi();
    if (!stato.convId) {
      stato.convId = idCasuale(20);
      try { localStorage.setItem("cf_conv", stato.convId); } catch (e) {}
      creaConversazione(stato.dati).then(function () {
        return inviaMessaggio("auto", BENVENUTO);
      }).catch(function () { segnalaLenta(true); });
    } else {
      sincronizza();
    }
    avviaPolling();
  }

  function sincronizza() {
    if (!stato.convId) return;
    leggiMessaggi().then(function (msgs) {
      segnalaLenta(false);
      msgs.forEach(function (m) {
        if (!m.nome || stato.visti[m.nome]) return;
        stato.visti[m.nome] = true;
        /* Il benvenuto è già mostrato in locale all'apertura: non duplicarlo. */
        if (m.da === "auto" && m.testo === BENVENUTO && corpo.querySelector(".cf-msg")) {
          var primo = corpo.querySelector(".cf-msg");
          if (primo && primo.textContent === BENVENUTO) return;
        }
        aggiungiBolla(m.da, m.testo);
      });
    }).catch(function () { segnalaLenta(true); });
  }

  function gestisciInvio(testo) {
    testo = String(testo || "").trim();
    if (!testo || !stato.dati) return;
    aggiungiBolla("visitatore", testo);
    campoTesto.value = "";
    var pronta = rispostaPronta(testo);
    var ultimo = pronta ? "(risposta pronta) " + testo : testo;
    inviaMessaggio("visitatore", testo).then(function () {
      return aggiornaConversazione(ultimo);
    }).then(function () {
      if (pronta) {
        aggiungiBolla("auto", pronta);
        return inviaMessaggio("auto", pronta);
      }
      aggiungiBolla("falco", FALLBACK);
      return inviaMessaggio("auto", FALLBACK);
    }).catch(function () { segnalaLenta(true); });
  }

  function avviaPolling() {
    if (stato.polling) return;
    stato.polling = setInterval(function () {
      if (pannello.classList.contains("cf-aperto")) sincronizza();
    }, 8000);
  }

  bottone.addEventListener("click", function () {
    pannello.classList.add("cf-aperto");
    if (stato.dati) { if (!stato.booleanoAvviato) { stato.booleanoAvviato = true; avviaChat(); } else { sincronizza(); avviaPolling(); } }
    else mostraForm();
  });
  chiudi.addEventListener("click", function () { pannello.classList.remove("cf-aperto"); });
  bottoneInvia.addEventListener("click", function () { gestisciInvio(campoTesto.value); });
  campoTesto.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") { ev.preventDefault(); gestisciInvio(campoTesto.value); }
  });
})();
