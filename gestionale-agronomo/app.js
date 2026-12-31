/* Gestionale Agronomo — PWA senza dipendenze. Dati solo nel dispositivo (localStorage). */
(() => {
  'use strict';
  const L = window.Lib;
  const KEY = 'gestionale-agronomo:v1';
  /* ---- Copie automatiche dei dati (IndexedDB, su questo dispositivo): una al giorno (ultimi 30 giorni) + una prima di ogni aggiornamento dell'app ---- */
  const RAW0 = (() => { try { return localStorage.getItem(KEY); } catch (e) { return null; } })();
  const SNAP = (() => {
    const op = () => new Promise((res, rej) => { const q = indexedDB.open('gestionale-backup', 1); q.onupgradeneeded = () => q.result.createObjectStore('s', { keyPath: 'id' }); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const run = async (mode, fn) => { const d = await op(); return new Promise((res, rej) => { const t = d.transaction('s', mode), rq = fn(t.objectStore('s')); t.oncomplete = () => { d.close(); res(rq && rq.result); }; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
    const put = (id, d, extra) => run('readwrite', (st) => st.put(Object.assign({ id, t: new Date().toISOString(), n: d.length, d }, extra || {})));
    const all = () => run('readonly', (st) => st.getAll()).then((a) => (a || []).sort((x, y) => y.t.localeCompare(x.t)));
    const del = (id) => run('readwrite', (st) => st.delete(id));
    const prune = async () => { const a = await all(); const g = a.filter((x) => x.id[0] === 'g'), u = a.filter((x) => x.id[0] === 'u' || x.id[0] === 'p'); for (const x of g.slice(30).concat(u.slice(12))) await del(x.id); };
    let tm; const soon = () => { clearTimeout(tm); tm = setTimeout(() => { try { put('g:' + L.today(), localStorage.getItem(KEY) || '', { k: 'giorno' }).then(prune).catch(() => {}); } catch (e) {} }, 20000); };
    return { put, all, del, soon, prune };
  })();
  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  // Configurazione sincronizzazione (config.js). Le schede in localOnly non lasciano mai il dispositivo.
  const cfg = Object.assign({ supabaseUrl: '', supabaseKey: '', localOnly: [] }, window.GESTIONALE_CONFIG);
  cfg.supabaseUrl = String(cfg.supabaseUrl || '').replace(/\/+$/, '');
  cfg.on = !!(cfg.supabaseUrl && cfg.supabaseKey);
  const synced = (ek) => !cfg.localOnly.includes(ek);
  // dati sensibili: si sincronizzano tra i dispositivi ma non entrano mai nel calendario condiviso (webcal)
  const FEED_NO = ['schedaCampo', 'fatture', 'ricorrenti', 'movimenti', 'pagamenti', 'spesePratica', 'preventivi', 'denunce', 'noteSpese', 'versamenti', 'diario', 'figlie', 'studenti', 'valutazioni', 'verbali', 'contatti', 'oreExtra', 'spesaArt', 'prodotti', 'dispensa', 'vasi', 'mezzi', 'interventi', 'qcAzienda', 'qcAutocert', 'qcCampi', 'qcCampiAnno', 'qcAsporti', 'qcProdotti', 'qcAcquisti', 'qcTrattamenti', 'qcSemine', 'qcOperazioni'];

  /* ---------- DOM helper (nessun innerHTML: i dati utente sono sempre testo) ---------- */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const btn = (label, fn, cls) => h('button', { type: 'button', class: cls || 'sm', onclick: (e) => { e.stopPropagation(); fn(e); } }, label);
  let toastT;
  function toast(msg) {
    const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600);
  }

  /* ---------- Definizione dati ---------- */
  const VERS_CAT = ['EPAP – contributi previdenziali', 'Assicurazione professionale', 'Imposta sostitutiva (acconto / saldo)', 'Ordine / albo', 'Commercialista', 'Formazione e aggiornamento', 'Software e abbonamenti', 'Telefono e internet', 'Attrezzature e cancelleria', 'Auto e carburante', 'Altro'];
  const TIPI_PRATICA = ['PAC / domanda unica', 'Anagrafe Apistica', 'PSR', 'Catasto', 'Estimo', 'Piano fitosanitario (PAN)', 'Progetto verde / giardino', 'Coordinamento sicurezza', 'Formazione', 'Consulenza', 'Altro'];
  /* «Anagrafe apistica» e «Anagrafe Apistica» sono lo stesso tipo: si unifica la grafia (prima voce dell'elenco, altrimenti la più usata) */
  const normTipi = () => {
    const fixA = (a) => Array.isArray(a) ? a.map((t) => String(t).trim().toLowerCase() === 'anagrafe apistica' ? 'Anagrafe Apistica' : t) : a;
    if (db.settings) { if (db.settings.tipiPratica) db.settings.tipiPratica = fixA(db.settings.tipiPratica); if (db.settings.learned && db.settings.learned['pratiche.tipo']) db.settings.learned['pratiche.tipo'] = fixA(db.settings.learned['pratiche.tipo']); }
    const base = (db.settings && Array.isArray(db.settings.tipiPratica) && db.settings.tipiPratica.length ? db.settings.tipiPratica : TIPI_PRATICA).concat(learnedOf('pratiche', 'tipo'));
    const canon = new Map(); base.forEach((t) => { const k = String(t).trim().toLowerCase(); if (k && !canon.has(k)) canon.set(k, String(t).trim()); });
    const cnt = {}; rows('pratiche').forEach((r) => { const t = (r.tipo || '').trim(); if (t) { const k = t.toLowerCase(); (cnt[k] = cnt[k] || {})[t] = ((cnt[k] || {})[t] || 0) + 1; } });
    let ch = false;
    rows('pratiche').forEach((r) => { const t = (r.tipo || '').trim(); if (!t) return; const k = t.toLowerCase(); const c = canon.get(k) || Object.entries(cnt[k]).sort((a, b) => b[1] - a[1])[0][0]; if (r.tipo !== c) { r.tipo = c; r.updated = NOW(); ch = true; } });
    if (ch) save();
  };
  const tipiPratica = () => { return uniqCI(_tipiPratica()); };
  const uniqCI = (a) => { const s = new Set(); return a.filter((x) => { const k = String(x).trim().toLowerCase(); if (!k || s.has(k)) return false; s.add(k); return true; }); };
  const _tipiPratica = () => { const base = db.settings && Array.isArray(db.settings.tipiPratica) && db.settings.tipiPratica.length ? db.settings.tipiPratica : TIPI_PRATICA; return [...new Set([...base, ...learnedOf('pratiche', 'tipo'), ...rows('pratiche').map((r) => (r.tipo || '').trim()).filter(Boolean)])]; };
  /* campi che «imparano»: un valore nuovo scritto a mano viene ricordato e proposto la volta dopo */
  const learnedOf = (ek, k) => { const l = db.settings && db.settings.learned && db.settings.learned[ek + '.' + k]; return Array.isArray(l) ? l : []; };
  const learn = (ek, k, v) => { const f = fieldOf(ENT[ek], k), known = new Set([...(f.list || (f.listFn && f.listFn()) || []), ...learnedOf(ek, k)].map((x) => String(x).toLowerCase())); if (known.has(String(v).toLowerCase())) return; db.settings.learned = db.settings.learned || {}; db.settings.learned[ek + '.' + k] = [...learnedOf(ek, k), v]; };
  /* duplica una pratica (anche chiusa): stessi dati di base, stato «Da avviare», senza scadenza né pagamenti/spese/denunce */
  const duplicaPratica = (p) => {
    const c = Object.assign({}, p, { id: uid(), stato: 'Da avviare', scadenza: '', updated: NOW() });
    delete c.apDenominazione; delete c.apCodice; rows('pratiche').push(c); save(); toast('Pratica duplicata'); location.hash = '#/professione/pratica/' + c.id;
  };
  /* fatture: se non indicata, la scadenza di pagamento è data fattura + 60 giorni (modificabile da Impostazioni → giorniPag) */
  const GG_PAG = () => +(db.settings && db.settings.giorniPag) || 60;
  const scadFatt = (r) => r.scadPag || (r.data ? L.addDays(r.data, GG_PAG()) : '');
  const fattStato = (r) => { if (r.incassata) return null; const sc = scadFatt(r); if (!sc) return null; const d = L.diffDays(L.today(), sc); return { sc, d, late: d < 0 }; };
  /* Fatturazione note spese EcoGruppo (come il foglio «Conteggio Note Spese») */
  const nsCalc = (r) => {
    const rimb = r2((+r.rimborsoKm || 0) + (+r.autostrada || 0)), tot = r2(rimb + (+r.ispezioni || 0));
    const bollo = !(tot > 0) ? 0 : r.bollo === undefined || r.bollo === '' || r.bollo === null ? 2 : +r.bollo || 0, epap = r.noEpap ? 0 : r2((tot + bollo) * 0.04); /* come in fattura: il 4% è sul totale compreso il bollo */
    return { rimb, tot, epap, bollo, totFatt: r2(tot + epap + bollo) };
  };
  const nsStato = (r) => {
    const T = L.today();
    if (r.pagamentoData) return { k: 'ok', t: 'Pagata' };
    if (r.fatturaData) { const d = L.diffDays(r.fatturaData, T); return d > 60 ? { k: 'late', t: 'SOLLECITARE (passati ' + d + ' gg)' } : { k: 'wait', t: d + ' giorni trascorsi · scade tra ' + (60 - d) }; }
    if (r.dataNota) return { k: 'todo', t: 'Da fatturare · ' + L.diffDays(r.dataNota, T) + ' giorni dalla nota' };
    return { k: 'wait', t: '' };
  };
  /* ---- Versamenti (EPAP, assicurazione, imposte…) con archivio PDF sul dispositivo ---- */
  const FILES = (() => {
    const op = () => new Promise((res, rej) => { const q = indexedDB.open('gestionale-files', 1); q.onupgradeneeded = () => q.result.createObjectStore('f'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const run = async (mode, fn) => { const d = await op(); return new Promise((res, rej) => { const t = d.transaction('f', mode), rq = fn(t.objectStore('f')); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
    return { put: (k, b) => run('readwrite', (s) => s.put(b, k)), get: (k) => run('readonly', (s) => s.get(k)), del: (k) => run('readwrite', (s) => s.delete(k)).catch(() => {}) };
  })();
  async function openDoc(key, meta) {
    const w = window.open('', '_blank');
    try {
      const b = await FILES.get(key); if (!b) { if (w) w.close(); return toast('File non trovato su questo dispositivo'); }
      const url = URL.createObjectURL(b);
      if (w) w.location.href = url; else { const a = h('a', { href: url, download: (meta && meta.name) || 'documento' }); document.body.append(a); a.click(); a.remove(); }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { if (w) w.close(); toast('Impossibile aprire il file: ' + e.message); }
  }
  const vsGruppo = (c) => (/epap|inps|contribut|previdenz|cassa/i.test(c || '') ? 'Contributi' : /imposta|irpef|f24|\biva\b|tasse|acconto fiscale|sostitutiva/i.test(c || '') ? 'Imposte' : 'Spese');
  const vsAnno = (r) => String(r.anno || (r.data || '').slice(0, 4) || '');
  const PRAT_FIGLI = ['pagamenti', 'spesePratica', 'preventivi', 'documenti', 'denunce', 'contatti'];
  const pratEco = (p) => {
    const sum = (ek, f) => rows(ek).filter((x) => x.pratica === p.id && (!f || f(x))).reduce((t, x) => t + (+x.importo || 0), 0);
    const den = rows('denunce').filter((x) => x.pratica === p.id), compenso = den.length ? r2(den.reduce((t, x) => t + (+x.importo || 0), 0)) : (+p.compenso || 0), speseR = sum('spesePratica', (x) => x.rimborsabile), speseC = sum('spesePratica', (x) => !x.rimborsabile), incassato = sum('pagamenti');
    const dovuto = r2(compenso + speseR);
    return { compenso, speseR: r2(speseR), speseC: r2(speseC), dovuto, incassato: r2(incassato), residuo: r2(dovuto - incassato) };
  };
  const linkOf = (u) => { u = String(u || '').trim(); return !u ? '' : /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u; };
  const provider = (u) => { u = String(u || '').toLowerCase(); return /drive\.google|docs\.google/.test(u) ? 'Google Drive' : /icloud/.test(u) ? 'iCloud' : /dropbox/.test(u) ? 'Dropbox' : /onedrive|sharepoint|1drv/.test(u) ? 'OneDrive' : /^https?:|^[a-z0-9.-]+\.[a-z]{2,}/.test(u) ? 'Link' : ''; };
  const STATI_PRATICA = ['Da avviare', 'In corso', 'In attesa', 'Consegnata', 'Chiusa'];
  const STATI_CONTATTO = ['Da contattare', 'Contattato', 'In attesa risposta', 'Preventivo inviato', 'Cliente attivo', 'Non interessato'];
  const lab = (ek, id) => { const r = id && rows(ek).find((x) => x.id === id); return r ? ENT[ek].title(r) : ''; };
  const prodottiMagazzino = () => rows('magazzino').map((r) => r.prodotto).filter(Boolean);

  const defParts = () => [{ id: 'p1', name: 'Vero o falso', max: 6 }, { id: 'p2', name: 'Risposta multipla', max: 6 },
    { id: 'p3', name: 'Aperta 1', max: 8 }, { id: 'p4', name: 'Aperta 2', max: 8 }, { id: 'p5', name: 'Aperta 3', max: 8 }];
  const maxTot = (v) => (v.parti || []).reduce((a, p) => a + (+p.max || 0), 0);
  const fmt1 = (n) => new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);

  const gmailSearch = (q) => 'https://mail.google.com/mail/u/0/#search/' + encodeURIComponent(q);
  const gmailCompose = (to, subj) => 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(to) + (subj ? '&su=' + encodeURIComponent(subj) : '');
  const gmailActions = [{ label: '✉️ Scrivi (Gmail)', show: (r) => !!r.email, href: (r) => gmailCompose(r.email) }, { label: '🔍 Mail in Gmail', show: (r) => !!(r.email || r.nome || r.cognome || r.ragione), href: (r) => gmailSearch(r.email ? 'from:' + r.email + ' OR to:' + r.email : '"' + ([r.cognome, r.nome].filter(Boolean).join(' ') || r.ragione) + '"') }];
  const SP_CAT = ['Spesa alimentare','Carburante','Manutenzione veicoli','Assicurazione/Bollo','Casa/Utenze','Telefono/Internet','Farmacia','Salute','Abbigliamento','Bar','Ristoranti/Svago','Regali','Libri/Cultura','Amazon','Figlie','Abbonamenti','Rate/Finanziamenti','Tasse/Imposte','Altro'];
  const SP_ENTR = ['Stipendio', 'Consulenze agronomo', 'Rimborsi', 'Regali ricevuti', 'Altre entrate'];
  /* categorie personalizzate (Impostazioni locali): si aggiungono da «＋ Nuova categoria…» nel modulo Spese */
  const spCustom = (t) => ((db.settings && db.settings['spCat' + t]) || []).filter(Boolean);
  const spCats = (t) => (t === 'Uscita' ? SP_CAT : t === 'Entrata' ? SP_ENTR : []).concat(spCustom(t).filter((c) => !(t === 'Uscita' ? SP_CAT : SP_ENTR).includes(c)));
  const SP_CAT_ALL = SP_CAT.concat(['Stipendio', 'Consulenze agronomo', 'Rimborsi', 'Regali ricevuti', 'Altre entrate', 'Prelievo contanti', 'Riporto contanti']);
  const VASI_P = ['Confettura Extra (tappo argento)', 'Composta (tappo oro)'];
  const SP_VEI = ['Nissan', 'Jeep Compass', 'Africa Twin', 'Trattore Landini'];
  /* Elenchi a tendina del registro trattamenti (avversità e fasi fenologiche, scala BBCH). Voci già usate nei tuoi trattamenti si aggiungono da sole. */
  /* Fitoregolatori ammessi dai Disciplinari Piemonte 2026 (tabella "Fitoregolatori frutticole"): voce -> sostanze attive impiegabili */
  const FITOREG = {
    'Anticascola – pesco (fitoregolatore)': { sa: 'NAA', re: /\bnaa\b|naftilacet/i },
    'Aumento consistenza frutto – ciliegio (fitoregolatore)': { sa: 'Acido gibberellico', re: /gibberell/i },
    'Anticascola – ciliegio (fitoregolatore)': { sa: 'NAD', re: /\bnad\b|naftilacetamm/i },
    'Uve apirene – uva da tavola (fitoregolatore)': { sa: 'Acido gibberellico', re: /gibberell/i },
    'Uniformità pezzatura – uva da tavola (fitoregolatore)': { sa: 'Florclorfenuron', re: /(for|flor)clorfenuron/i },
    'Allegante – vite (fitoregolatore)': { sa: 'NAA + Acido gibberellico', re: /\bnaa\b|naftilacet|gibberell/i },
    'Allungamento rachide – vite (fitoregolatore)': { sa: 'Acido gibberellico', re: /gibberell/i },
  };
  const AVVERSITA = [ /* nomi dei Disciplinari di produzione integrata Piemonte 2026 (schede di difesa) */
    ['Pesco', ['Bolla del pesco', 'Corineo', 'Mal bianco', 'Cancri rameali', 'Monilia', 'Nerume', 'Cancro batterico delle drupacee', 'Afide verde', 'Afide sigaraio', 'Afide farinoso', 'Cocciniglia di San José', 'Cocciniglia bianca', 'Cocciniglia cotonosa', 'Tripidi', 'Anarsia', 'Cidia (Cydia molesta)', 'Litocollete', 'Eulia', 'Miridi', 'Orgia', 'Nottue', 'Cicaline', 'Cimice asiatica', 'Ragnetto rosso', 'Eriofide', 'Mosca della frutta', 'Popillia japonica', 'Forficule', 'Nematodi galligeni']],
    ['Albicocco', ['Monilia', 'Corineo', 'Mal bianco', 'Nerume', 'Apiognomonia', 'Batteriosi', 'Anarsia', 'Cocciniglia di San José', 'Tignola dei fruttiferi', 'Falena brumale', 'Tortrice delle gemme', 'Cidia (Cydia molesta)', 'Cocciniglia cotonosa', 'Cocciniglia del corniolo', 'Eulia', 'Afide farinoso', 'Nottue', 'Forficula', 'Drosophila suzukii', 'Acari', 'Cimice asiatica', 'Popillia japonica', 'Nematodi']],
    ['Nocciolo', ['Gleosporiosi', 'Mal dello stacco e malattie del legno', 'Oidio', 'Nuovo oidio', 'Necrosi grigia', 'Moniliosi', 'Cancro batterico (moria)', 'Necrosi batterica', 'Acaro delle gemme (eriofide)', 'Acari', 'Cocciniglia', 'Balanino', 'Agrilo', 'Cimici', 'Cimice asiatica', 'Ifantria americana', 'Popillia japonica']],
    ['Vite da vino', ['Peronospora', 'Oidio', 'Muffa grigia (botrite)', 'Marciume nero', 'Escoriosi', 'Mal dell’esca e malattie del legno', 'Tignoletta dell’uva', 'Tignola dell’uva', 'Eulia', 'Cicalina verde', 'Cicadella della flavescenza dorata', 'Cocciniglie', 'Drosophila suzukii', 'Nottue', 'Apate o bostrico', 'Tripide', 'Popillia japonica', 'Acariosi', 'Ragnetto giallo', 'Ragnetto rosso', 'Nematodi']],
    ['Fitoregolatori (DPI 2026)', Object.keys(FITOREG)],
    ['Diserbo', ['Infestanti graminacee e dicotiledoni', 'Infestanti dicotiledoni', 'Infestanti graminacee']],
    ['Altro', ['Carenza nutrizionale (trattamento fogliare)', 'Altro (specificare nelle note)']]];
  const FASI_SPECIE = ['Pesco e albicocco', 'Pesco', 'Albicocco', 'Nocciolo', 'Vite', 'Altro'];
  const FASI = [
    ['Fruttiferi (pesco, albicocco)', ['Riposo vegetativo - BBCH 00', 'Rigonfiamento gemme - BBCH 01-03', 'Gemme in schiusura - BBCH 07-09', 'Bottoni rosa - BBCH 55-57', 'Inizio fioritura - BBCH 60-61', 'Piena fioritura - BBCH 65', 'Caduta petali - BBCH 67-69', 'Allegagione - BBCH 71-72', 'Accrescimento frutto - BBCH 71-79', 'Indurimento nocciolo - BBCH 75-77', 'Invaiatura - BBCH 81-83', 'Maturazione - BBCH 85-89', 'Raccolta - BBCH 87-89', 'Post-raccolta - BBCH 91-92', 'Caduta foglie - BBCH 93-95']],
    ['Nocciolo', ['Riposo vegetativo - BBCH 00', 'Fioritura maschile (amenti) - BBCH 61-65', 'Fioritura femminile - BBCH 61-65', 'Sviluppo frutti - BBCH 71-79', 'Maturazione - BBCH 85-89', 'Caduta foglie - BBCH 93-95']],
    ['Vite', ['Germogliamento - BBCH 05-09', 'Foglie distese - BBCH 11-19', 'Grappoli visibili - BBCH 53', 'Fioritura - BBCH 61-69', 'Allegagione - BBCH 71', 'Chiusura grappolo - BBCH 77', 'Invaiatura - BBCH 81-83', 'Maturazione - BBCH 89']],
    ['Altro', ['Non applicabile']]];
  const ENT = {
    parcelle: {
      label: 'Parcelle', one: 'parcella', order: { k: 'nome', dir: 1 },
      fields: [
        { k: 'nome', l: 'Nome parcella', t: 'text', req: 1 },
        { k: 'coltura', l: 'Coltura', t: 'text', list: ['Pesco', 'Albicocco', 'Nocciolo', 'Altro'] },
        { k: 'ettari', l: 'Superficie (ha)', t: 'number', step: '0.01' },
        { k: 'catasto', l: 'Foglio / particella', t: 'text' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => r.nome, cols: ['coltura', 'ettari', 'catasto'],
    },
    trattamenti: {
      label: 'Trattamenti', one: 'trattamento', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', req: 1, def: 'today' },
        { k: 'parcella', l: 'Parcella', t: 'ref', to: 'parcelle' },
        { k: 'avversita', l: 'Avversità / motivo', t: 'text' },
        { k: 'prodotto', l: 'Prodotto', t: 'text', req: 1, listFn: prodottiMagazzino },
        { k: 'dose', l: 'Dose (per hl / per ha)', t: 'text' },
        { k: 'quantita', l: 'Quantità usata', t: 'text' },
        { k: 'carenza', l: 'Tempo di carenza (giorni)', t: 'number', step: '1' },
        { k: 'operatore', l: 'Operatore', t: 'text' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.prodotto || 'Trattamento') + (r.parcella ? ' – ' + lab('parcelle', r.parcella) : ''),
      cols: ['data', 'avversita', 'dose'],
      extra: (r) => (+r.carenza > 0 && r.data ? ['Raccolta consentita dal ' + L.fmtDate(L.addDays(r.data, +r.carenza))] : []),
      events: (r) => (+r.carenza > 0 && r.data ? [{ date: L.addDays(r.data, +r.carenza), info: 1,
        title: 'Fine carenza ' + r.prodotto + (r.parcella ? ' – ' + lab('parcelle', r.parcella) : ''),
        description: 'Trattamento del ' + L.fmtDate(r.data) + ', carenza ' + r.carenza + ' giorni.' }] : []),
    },
    concimazioni: {
      label: 'Concimazioni', one: 'concimazione', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', req: 1, def: 'today' },
        { k: 'parcella', l: 'Parcella', t: 'ref', to: 'parcelle' },
        { k: 'prodotto', l: 'Concime', t: 'text', req: 1, listFn: prodottiMagazzino },
        { k: 'dose', l: 'Dose (kg/ha)', t: 'number', step: 'any' },
        { k: 'quantita', l: 'Quantità totale (kg)', t: 'number', step: 'any' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.prodotto || 'Concimazione') + (r.parcella ? ' – ' + lab('parcelle', r.parcella) : ''),
      cols: ['data', 'dose', 'quantita'],
    },
    raccolte: {
      label: 'Raccolte', one: 'raccolta', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', req: 1, def: 'today' },
        { k: 'parcella', l: 'Parcella', t: 'ref', to: 'parcelle' },
        { k: 'prodotto', l: 'Prodotto', t: 'text', req: 1, list: ['Pesche', 'Albicocche', 'Nocciole'] },
        { k: 'kg', l: 'Quantità (kg)', t: 'number', step: 'any' },
        { k: 'prezzo', l: 'Prezzo (€/kg)', t: 'number', step: '0.01' },
        { k: 'acquirente', l: 'Destinazione / acquirente', t: 'text' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.prodotto || 'Raccolta') + (r.parcella ? ' – ' + lab('parcelle', r.parcella) : ''),
      cols: ['data', 'kg', 'acquirente'],
      extra: (r) => (+r.kg && +r.prezzo ? ['Ricavo ' + L.eur(r.kg * r.prezzo)] : []),
    },
    magazzino: {
      label: 'Magazzino', one: 'prodotto', order: { k: 'prodotto', dir: 1 },
      fields: [
        { k: 'prodotto', l: 'Prodotto', t: 'text', req: 1 },
        { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Fitofarmaco', 'Concime', 'Altro'] },
        { k: 'registrazione', l: 'N. registrazione', t: 'text' },
        { k: 'quantita', l: 'Giacenza', t: 'number', step: 'any' },
        { k: 'unita', l: 'Unità', t: 'select', opts: ['kg', 'l', 'g', 'ml', 'pz'] },
        { k: 'scadenza', l: 'Scadenza prodotto', t: 'date' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => r.prodotto, cols: ['tipo', 'quantita', 'unita', 'scadenza'],
      events: (r) => (r.scadenza ? [{ date: r.scadenza, info: 1, title: 'Scade prodotto: ' + r.prodotto }] : []),
    },
    /* Quaderno di campagna (registri PSR): dati anagrafici, campi, prodotti, acquisti, trattamenti, semine, operazioni */
    schedaCampo: { label: '🗂️ Scheda campo', one: 'scheda campo', order: { k: 'id', dir: 1 }, fields: [], title: () => '', cols: [] },
    qcAzienda: {
      label: '📘 Quaderno', one: 'dati azienda', order: { k: 'ragione', dir: 1 },
      fields: [
        { k: 'ragione', l: 'Ragione sociale', t: 'text', req: 1 },
        { k: 'cuaa', l: 'CUAA', t: 'text' }, { k: 'piva', l: 'Partita IVA', t: 'text' },
        { k: 'indirizzo', l: 'Sede legale – indirizzo e n. civico', t: 'text' }, { k: 'comune', l: 'Sede legale – CAP e comune', t: 'text' }, { k: 'prov', l: 'Provincia', t: 'text' },
        { k: 'ubIndirizzo', l: 'Ubicazione azienda – indirizzo (se diversa)', t: 'text' }, { k: 'ubComune', l: 'Ubicazione – comune', t: 'text' }, { k: 'ubProv', l: 'Ubicazione – provincia', t: 'text' },
        { k: 'titolare', l: 'Titolare (cognome e nome)', t: 'text' }, { k: 'nascita', l: 'Data di nascita', t: 'date' }, { k: 'nascitaComune', l: 'Comune di nascita', t: 'text' },
        { k: 'disciplinare', l: 'Regime / disciplinare', t: 'text', def: 'PSR - Produzione Integrata' }],
      title: (r) => r.ragione || 'Dati azienda', cols: ['cuaa'],
    },
    qcCampiAnno: {
      label: 'Dati annuali del campo', one: 'dati annuali del campo', order: { k: 'anno', dir: -1 },
      fields: [
        { k: 'campo', l: 'ID campo', t: 'text', req: 1, listFn: () => rows('qcCampi').map((x) => x.idc) },
        { k: 'anno', l: 'Anno (campagna)', t: 'number', step: '1', req: 1, def: new Date().getFullYear() },
        { k: 'fascicolo', l: 'Superficie da fascicolo aziendale vidimato - ha', t: 'number', step: 'any' },
        { k: 'prodAttesa', l: 'Produzione attesa dell’anno (q/ha) – per la stima degli asporti', t: 'number', step: 'any' },
        { k: 'fio1', l: 'Inizio fioritura', t: 'date' }, { k: 'fio2', l: 'Fine fioritura', t: 'date' }, { k: 'racc', l: 'Data raccolta', t: 'date' }],
      dlg: { name: () => 'dati annuali del campo', focus: 'fascicolo', rows: [['campo', 'anno'], ['fascicolo', 'prodAttesa'], ['fio1', 'fio2'], ['racc']] },
      title: (r) => (r.campo || '') + ' · ' + (r.anno || ''), cols: ['anno', 'fascicolo'],
    },
    qcAsporti: {
      label: 'Asporti unitari (disciplinare)', one: 'asporto unitario', order: { k: 'anno', dir: -1 },
      fields: [
        { k: 'anno', l: 'Anno (disciplinare)', t: 'number', step: '1', req: 1, def: new Date().getFullYear() },
        { k: 'coltura', l: 'Coltura', t: 'text', req: 1, listFn: () => Object.keys(ASP_REG).map((k) => k.charAt(0).toUpperCase() + k.slice(1)), hint: 'Scegli la coltura: i valori da tabella regionale si compilano da soli (modificabili).', onPick: (v, inp) => { const a = asReg(v); if (!a) return; [['asN', a.asN], ['asP', a.asP], ['asK', a.asK]].forEach(([k, x]) => { if (inp[k]) inp[k].value = x; }); if (inp.note && !inp.note.value) inp.note.value = 'Tabella regionale (Mod. P – Conc. Asporti)'; } },
        { k: 'asN', l: 'Asporto unitario N (kg/q)', t: 'number', step: 'any', req: 1 }, { k: 'asP', l: 'Asporto unitario P2O5 (kg/q)', t: 'number', step: 'any', req: 1 }, { k: 'asK', l: 'Asporto unitario K2O (kg/q)', t: 'number', step: 'any', req: 1 },
        { k: 'note', l: 'Note (es. Tabella 2, Allegato I – Fertilizzazione, DPI Regione Piemonte)', t: 'text' }],
      dlg: { name: () => 'asporto unitario', focus: 'asN', rows: [['anno', 'coltura'], ['asN', 'asP'], ['asK'], ['note']] },
      title: (r) => (r.coltura || '') + ' · ' + (r.anno || ''), cols: ['anno', 'asN'],
    },
    qcAutocert: {
      label: 'Autocertificazione irroratrice', one: 'autocertificazione', order: { k: 'anno', dir: -1 },
      fields: [
        { k: 'anno', l: 'Anno', t: 'number', step: '1', req: 1, def: new Date().getFullYear() },
        { k: 'macchina', l: 'Macchina irroratrice', t: 'text', req: 1, def: 'POMPA SPALLEGGIATA' },
        { k: 'data', l: 'Data autocertificazione', t: 'date', req: 1 }],
      title: (r) => 'Autocertificazione ' + (r.anno || ''), cols: ['macchina', 'data'],
    },
    qcCampi: {
      label: 'Campi', one: 'campo', order: { k: 'idc', dir: 1 },
      fields: [
        { k: 'idc', l: 'ID campo', t: 'text', req: 1 },
        { k: 'tipologia', l: 'Tipologia', t: 'select', opts: ['Fruttifero', 'Seminativo', 'Altro'], req: 1 },
        { k: 'coltura', l: 'Coltura', t: 'text', list: ['Pesco', 'Albicocco', 'Ciliegio', 'Uva da Tavola', 'Nocciolo', 'Prato', 'Seminativo'] },
        { k: 'anno', l: 'Anno di impianto', t: 'number', step: '1' },
        { k: 'particelle', l: 'Particelle (es. SSM 21/185, SSM 21/333)', t: 'text' },
        { k: 'ha', l: 'Superficie - ha', t: 'number', step: 'any' },
        { k: 'eppo', l: 'Codice EPPO coltura', t: 'text', hint: 'Si compila da solo dalla coltura (es. pesco PRNPS). Cambialo solo se serve.' },
        { k: 'nessunaRacc', l: 'Nessuna raccolta (data di raccolta non richiesta)', t: 'checkbox' },
        { k: 'allev', l: 'Ancora in fase di allevamento (fioritura e raccolta non richieste)', t: 'checkbox' },
        { k: 'note', l: 'Note', t: 'textarea' },
        { k: 'verifica', l: 'Da verificare (compare nel quaderno)', t: 'text' }],
      title: (r) => r.idc, cols: ['coltura', 'ha', 'particelle'],
    },
    qcProdotti: {
      label: 'Prodotti', one: 'prodotto', order: { k: 'nome', dir: 1 },
      fields: [
        { k: 'nome', l: 'Formulato commerciale', t: 'text', req: 1 },
        { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Fitosanitario', 'Semente / sovescio', 'Concime'], req: 1 },
        { k: 'categoria', l: 'Tipologia (fungicida, insetticida…)', t: 'text', list: ['Fungicida', 'Insetticida', 'Erbicida', 'Acaricida', 'Altro'] },
        { k: 'sostanza', l: 'Sostanza attiva', t: 'text' },
        { k: 'sds', l: 'Scheda di sicurezza (link al PDF)', t: 'text', hint: 'Cercala dal quaderno (🧪 Schede di sicurezza) e incolla qui il link.' },
        { k: 'registrazione', l: 'N. di registrazione', t: 'text' }, { k: 'regData', l: 'Data di registrazione', t: 'date' },
        { k: 'formulato', l: 'Formulazione', t: 'text' },
        { k: 'unita', l: 'Unità', t: 'select', opts: ['l', 'kg', 'g', 'ml'], req: 1 },
        { k: 'giacIniz', l: 'Giacenza iniziale', t: 'number', step: 'any' },
        { k: 'giacMode', l: 'Gestione giacenza', t: 'select', opts: ['Gestita', 'Non gestita (usato senza carico)'], def: 'Gestita', hint: 'Se scegli «Non gestita», un prodotto usato senza acquisti o giacenza risulta semplicemente utilizzato (finale 0), senza avvisi.' },
        { k: 'doseHaEt', l: 'Dose di etichetta (kg-l/ha)', t: 'number', step: 'any', hint: 'Si propone da sola nei trattamenti (modificabile).' },
        { k: 'doseHlEt', l: 'oppure dose di etichetta (kg-l/hl)', t: 'number', step: 'any', hint: 'Usala se l’etichetta indica la dose per hl: l’app la porta ad ettaro con l’acqua impiegata.' },
        { k: 'carenza', l: 'Carenza (giorni)', t: 'number', step: '1' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => r.nome, cols: ['tipo', 'sostanza', 'registrazione'],
    },
    qcAcquisti: {
      label: 'Acquisti', one: 'acquisto', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data consegna (DDT)', t: 'date', req: 1 },
        { k: 'prodotto', l: 'Prodotto', t: 'text', req: 1, listFn: () => rows('qcProdotti').map((x) => x.nome) },
        { k: 'quantita', l: 'Quantità', t: 'number', step: 'any' },
        { k: 'fattura', l: 'Numero fattura', t: 'text' }, { k: 'dataFattura', l: 'Data fattura', t: 'date' }, { k: 'ddt', l: 'Numero DDT', t: 'text' },
        { k: 'fornitore', l: 'Fornitore', t: 'text' }, { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.prodotto || 'Acquisto') + (r.quantita ? ' – ' + L.num(r.quantita) : ''), cols: ['data', 'fattura', 'fornitore'],
    },
    qcTrattamenti: {
      label: 'Trattamenti QdC', one: 'trattamento (quaderno)', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', req: 1, def: 'today' },
        { k: 'campo', l: 'ID campo', t: 'text', req: 1, listFn: () => rows('qcCampi').map((x) => x.idc) },
        { k: 'ha', l: 'Superficie trattata (ha)', t: 'number', step: 'any', hint: ' ' },
        { k: 'prodotto', l: 'Prodotto', t: 'text', req: 1, listFn: () => rows('qcProdotti').filter((x) => (x.tipo || 'Fitosanitario') === 'Fitosanitario').map((x) => x.nome) },
        { k: 'avversita', l: 'Avversità / patogeno', t: 'select', groupsFn: () => AVVERSITA, hint: ' ' },
        { k: 'fase', l: 'Fase fenologica', t: 'select', groupsFn: () => fasiGroups() },
        { k: 'hlHa', l: 'Acqua impiegata (hl/ha)', t: 'number', step: 'any', hint: ' ' },
        { k: 'doseHa', l: 'Dose (kg-l/ha)', t: 'number', step: 'any', hint: ' ' },
        { k: 'doseHl', l: 'Dose (kg-l/hl) – calcolata', t: 'number', step: 'any' },
        { k: 'volume', l: 'Volume miscela (hl) – calcolato', t: 'number', step: 'any' },
        { k: 'quantita', l: 'Quantità totale (kg-l) – calcolata', t: 'number', step: 'any' },
        { k: 'carenza', l: 'Carenza (giorni)', t: 'number', step: '1' }, { k: 'note', l: 'Note', t: 'textarea' }],
      dlg: { name: () => 'trattamento', focus: 'prodotto', rows: [['data', 'campo'], ['ha', 'hlHa'], ['doseHa', 'doseHl'], ['volume', 'quantita']] },
      live: (I, ev, rec) => trattLive(I, ev, rec),
      title: (r) => (r.prodotto || 'Trattamento') + ' – ' + (r.campo || ''), cols: ['data', 'avversita', 'quantita'],
      extra: (r) => (+r.carenza > 0 && r.data ? ['Raccolta consentita dal ' + L.fmtDate(L.addDays(r.data, +r.carenza))] : []),
    },
    qcFasi: {
      label: 'Fasi fenologiche', one: 'fase fenologica', order: { k: 'fase', dir: 1 },
      fields: [{ k: 'fase', l: 'Fase fenologica', t: 'text', req: 1 }, { k: 'specie', l: 'Specie', t: 'select', opts: FASI_SPECIE, def: 'Pesco e albicocco' }],
      title: (r) => r.fase || 'Fase', cols: ['specie'],
    },
    qcSemine: {
      label: 'Semine / sovesci', one: 'semina', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', req: 1, def: 'today' },
        { k: 'prodotto', l: 'Seme / miscuglio', t: 'text', req: 1, listFn: () => rows('qcProdotti').filter((x) => (x.tipo || '') !== 'Fitosanitario').map((x) => x.nome) },
        { k: 'campi', l: 'ID campi (separati da virgola)', t: 'text', req: 1 },
        { k: 'ha', l: 'Superficie totale (ha)', t: 'number', step: 'any' }, { k: 'quantita', l: 'Quantità (kg)', t: 'number', step: 'any' }, { k: 'doseHa', l: 'Dose (kg/ha)', t: 'number', step: 'any' },
        { k: 'tipo', l: 'Tipo', t: 'text', def: 'Organico' }, { k: 'metodo', l: 'Metodo', t: 'text', def: 'Pieno campo' }, { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.prodotto || 'Semina') + ' – ' + L.fmtDate(r.data), cols: ['quantita', 'ha'],
    },
    qcOperazioni: {
      label: 'Operazioni', one: 'operazione colturale', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', req: 1, def: 'today' },
        { k: 'operazione', l: 'Operazione', t: 'text', req: 1, list: ['Potatura', 'Trinciatura', 'Spollonatura', 'Raccolta', 'Messa a Dimora', 'Erpicatura - Ripper', 'Erpicatura - Disco', 'Semina / sovescio', 'Irrigazione', 'Diradamento', 'Interceppi', 'Innesti', 'Zappatura manuale'] },
        { k: 'campi', l: 'ID campi (separati da virgola)', t: 'text', req: 1 },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.operazione || 'Operazione') + ' – ' + (r.campi || ''), cols: ['data'],
    },
    manutenzioni: {
      label: 'Manutenzioni', one: 'manutenzione', order: { k: 'scadenza', dir: 1 },
      fields: [
        { k: 'titolo', l: 'Cosa', t: 'text', req: 1 },
        { k: 'luogo', l: 'Dove', t: 'select', opts: ['Casa', 'Cascina', 'Magazzino', 'Trattore / macchine', 'Impianti', 'Terreno', 'Altro'] },
        { k: 'scadenza', l: 'Scadenza', t: 'date' },
        { k: 'ricorrenza', l: 'Si ripete', t: 'select', opts: ['Nessuna', 'Mensile', 'Trimestrale', 'Semestrale', 'Annuale'], def: 'Nessuna', req: 1 },
        { k: 'stato', l: 'Stato', t: 'select', opts: ['Da fare', 'In corso', 'Fatto'], def: 'Da fare', req: 1 },
        { k: 'costo', l: 'Costo (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'fornitore', l: 'Fornitore / ditta', t: 'text' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => r.titolo, cols: ['luogo', 'scadenza', 'ricorrenza', 'stato'],
      isDone: (r) => r.stato === 'Fatto',
      events: (r) => (r.scadenza ? [{ date: r.scadenza, title: r.titolo + (r.luogo ? ' (' + r.luogo + ')' : ''), description: r.note }] : []),
      actions: [{
        label: '✓ Fatto', show: (r) => r.stato !== 'Fatto',
        run: (r) => {
          const n = L.nextDate(r.scadenza, r.ricorrenza);
          if (n) { r.scadenza = n; r.stato = 'Da fare'; toast('Prossima scadenza: ' + L.fmtDate(n)); } else r.stato = 'Fatto';
        },
      }],
    },
    aziende: {
      label: 'Aziende', one: 'azienda', order: { k: 'ragione', dir: 1 },
      fields: [
        { k: 'ragione', l: 'Operatore', t: 'text', req: 1 },
        { k: 'codice', l: 'Codice operatore', t: 'text' },
        { k: 'importo', l: 'Importo ispezione (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'email', l: 'Email', t: 'email' },
        { k: 'fisso', l: 'Telefono fisso', t: 'tel' },
        { k: 'telefono', l: 'Cellulare', t: 'tel' },
        { k: 'ubicazione', l: 'Ubicazione', t: 'text' },
        { k: 'comune', l: 'Comune', t: 'text' },
        { k: 'provincia', l: 'Provincia', t: 'text' },
        { k: 'tecnico', l: 'Tecnico', t: 'text' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => r.ragione, cols: ['codice', 'comune', 'telefono'],
      detail: (r) => '#/ispezioni/azienda/' + r.id,
      onDelete: (r) => { dropWhere('piano', (x) => x.azienda === r.id); dropWhere('modello44', (x) => x.azienda === r.id); dropWhere('promemoria', (x) => x.azienda === r.id); },
    },
    modello44: {
      label: 'Modello 44', one: 'Modello 44', order: { k: 'numero', dir: 1 },
      fields: [
        { k: 'azienda', l: 'Azienda', t: 'ref', to: 'aziende', req: 1 },
        { k: 'numero', l: 'Numero', t: 'text' },
        { k: 'ncChiuse', l: 'Le NC precedenti sono state chiuse?', t: 'select', opts: ['Sì', 'No', 'Nessuna NC'] },
        { k: 'esito', l: 'Esito controllo', t: 'text', list: ['Positivo', 'Negativo', 'Con NC'] },
        { k: 'variazione', l: 'Variazione nello status di conversione dell\'azienda?', t: 'select', opts: ['Sì', 'No'] },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => 'Modello 44 ' + (r.numero || '') + (r.azienda ? ' – ' + lab('aziende', r.azienda) : ''), cols: ['ncChiuse', 'esito'],
    },
    periodi: {
      label: 'Periodi', one: 'periodo', order: { k: 'avvio', dir: -1 },
      fields: [
        { k: 'anno', l: 'Anno lavorativo', t: 'number', step: '1', req: 1 },
        { k: 'avvio', l: 'Avvio trimestre', t: 'date', req: 1 },
        { k: 'chiusura', l: 'Chiusura trimestre', t: 'date', req: 1 },
        { k: 'epap', l: 'Applica EPAP 4% sugli importi delle ispezioni', t: 'checkbox' },
        { k: 'notaNum', l: 'N. nota spese dell’anno (progressivo, riparte da 1 ogni anno)', t: 'number', step: '1', hint: 'Serve per il nome del file: Nome_Cognome_Nota_Spese_09_2026.xlsx' }],
      title: (r) => (r.anno || '') + ' · ' + L.fmtDate(r.avvio) + ' – ' + L.fmtDate(r.chiusura), cols: ['anno', 'avvio', 'chiusura'],
      onDelete: (r) => { dropWhere('piano', (x) => x.periodo === r.id); dropWhere('ispezioni', (x) => x.periodo === r.id); },
    },
    versamenti: {
      label: 'Versamenti', one: 'versamento', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data pagamento', t: 'date', req: true, def: 'today' },
        { k: 'categoria', l: 'Categoria', t: 'text', req: true, list: VERS_CAT, learn: 1, hint: 'Scegli o scrivi: se è nuova, la categoria viene ricordata.' },
        { k: 'descrizione', l: 'Descrizione', t: 'text', hint: 'Es. «EPAP 2° acconto», «Polizza RC professionale 2026».' },
        { k: 'importo', l: 'Importo (€)', t: 'number', step: '0.01', req: true, fmt: 'eur' },
        { k: 'anno', l: 'Anno di competenza', t: 'number', step: '1', hint: 'Solo se diverso dall’anno del pagamento (es. saldo pagato a giugno per l’anno prima).' },
        { k: 'pdf', l: 'Ricevuta / PDF', t: 'doc' },
        { k: 'link', l: 'Link al file su cloud', t: 'url', hint: 'Facoltativo: cartella o file su Drive/iCloud/Dropbox.' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      dlg: { name: () => 'versamento', wide: true, focus: 'categoria', rows: [['data', 'importo'], ['categoria', 'descrizione'], ['anno', 'link']], sections: { data: 'Pagamento', pdf: 'Documento', note: 'Note' } },
      title: (r) => (r.categoria || 'Versamento') + (r.descrizione ? ' – ' + r.descrizione : ''), cols: ['data', 'importo'],
      onDelete: (r) => { FILES.del(r.id + ':pdf'); },
    },
    noteSpese: {
      label: 'Fatturazione', one: 'nota spese', order: { k: 'dataNota', dir: 1 },
      fields: [
        { k: 'numero', l: 'N. nota spese', t: 'text' },
        { k: 'dataNota', l: 'Data nota spese', t: 'date', def: 'today' },
        { k: 'rimborsoKm', l: 'Rimborso km (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'autostrada', l: 'Autostrada (€)', t: 'pedaggi', fmt: 'eur' },
        { k: 'ispezioni', l: 'Ispezioni (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'fatturaData', l: 'Fattura emessa il', t: 'date', hint: 'Lasciala vuota finché non emetti la fattura.' },
        { k: 'pagamentoData', l: 'Data pagamento', t: 'date', hint: 'Compila quando vieni pagato.' },
        { k: 'noEpap', l: 'Senza EPAP 4%', t: 'checkbox' },
        { k: 'bollo', l: 'Bollo (€)', t: 'number', step: '0.01', hint: 'Se vuoto: 2,00 €.' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => 'Nota spese ' + (r.numero || ''), cols: ['dataNota'],
      events: (r) => (!r.fatturaData && r.dataNota ? [{ date: r.dataNota, title: '🧾 Crea la fattura su Aruba – nota spese ' + (r.numero || '') + ' (' + L.eur(nsCalc(r).totFatt) + ')' }] : r.fatturaData && !r.pagamentoData ? [{ date: L.addDays(r.fatturaData, 60), title: 'Incasso nota spese ' + (r.numero || '') + ' (' + L.eur(nsCalc(r).totFatt) + ') – da sollecitare' }] : []),
    },
    piano: { label: 'Piano', one: 'voce del piano', order: { k: 'updated', dir: -1 }, fields: [], title: (r) => lab('aziende', r.azienda), cols: [] },
    ispezioni: {
      label: 'Tutte le ispezioni', one: 'ispezione', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data ispezione', t: 'date', hint: 'Lasciala vuota finché non è fissata: l’ispezione resta “da fissare” entro la fine del periodo.' },
        { k: 'ora', l: 'Ora', t: 'time' },
        { k: 'azienda', l: 'Azienda', t: 'ref', to: 'aziende' },
        { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Annuale', 'Supplementare', 'A sorpresa', 'Controllo documentale'] },
        { k: 'norma', l: 'Norma / schema', t: 'select', opts: ['Reg. UE 848/2018', 'SQNPI', 'Altro'] },
        { k: 'stato', l: 'Organizzazione', t: 'select', opts: ['Programmata', 'Svolta', 'Verbale da consegnare', 'Chiusa'], def: 'Programmata', req: 1 },
        { k: 'periodo', l: 'Periodo', t: 'ref', to: 'periodi' },
        { k: 'pagamento', l: 'Pagamento', t: 'select', opts: ['Da registrare', 'Registrato', 'Pagato'], def: 'Da registrare' },
        { k: 'dataCarico', l: 'Data carico gestionale', t: 'date' },
        { k: 'campionamento', l: 'Campionamento', t: 'text' },
        { k: 'scadVerbale', l: 'Scadenza consegna verbale', t: 'date' },
        { k: 'mezzo', l: 'Mezzo', t: 'select', opts: ['Nissan', 'Jeep', 'Honda'] },
        { k: 'kmIni', l: 'Contachilometri partenza', t: 'number', step: '1', hint: 'Facoltativo: con partenza e ritorno i km percorsi si calcolano da soli.' },
        { k: 'kmFin', l: 'Contachilometri ritorno', t: 'number', step: '1' },
        { k: 'km', l: 'Km percorsi (ordinari)', t: 'number', step: '1' },
        { k: 'kmExtra', l: 'Km extra', t: 'number', step: '1' },
        { k: 'altreSpese', l: 'Altre spese (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'complessita', l: 'Complessità controllo', t: 'select', opts: Object.keys(L.TARIFFE) },
        { k: 'destinazione', l: 'Destinazione (nota spese)', t: 'text' },
        { k: 'partenza', l: 'Luogo di partenza (se diverso)', t: 'text' },
        { k: 'compenso', l: 'Compenso (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.azienda ? lab('aziende', r.azienda) : 'Ispezione'),
      cols: ['data', 'stato', 'pagamento'],
      dlg: { name: () => 'ispezione', skip: ['tipo', 'norma'], wide: true, chips: ['stato', 'pagamento'], rows: [['data', 'ora'], ['stato', 'pagamento'], ['periodo', 'dataCarico'], ['scadVerbale', 'campionamento'], ['mezzo', 'kmIni'], ['kmFin', 'km'], ['kmExtra', 'altreSpese'], ['compenso'], ['destinazione', 'partenza']], sections: { data: 'Data e azienda', stato: 'Stato e pagamento', periodo: 'Gestionale e verbale', mezzo: 'Spostamenti e compenso', note: 'Note' } },
      live: (I) => { // km percorsi = contachilometri ritorno − partenza
        const a = I.kmIni.value, b = I.kmFin.value;
        if (a !== '' && b !== '' && +b >= +a) { I.km.value = String(+b - +a); I.km.readOnly = true; I.km.title = 'Calcolato da contachilometri'; } else { I.km.readOnly = false; I.km.title = ''; }
      },
      isDone: (r) => r.stato === 'Chiusa',
      events: (r) => {
        const ao = r.azienda ? rows('aziende').find((x) => x.id === r.azienda) || {} : {};
        const az = r.azienda ? lab('aziende', r.azienda) + (ao.codice ? ' · cod. ' + ao.codice : '') : '';
        const comune = ao.comune || '';
        const out = [];
        if (r.stato === 'Programmata' && r.data && !daFissare(r)) out.push({ date: r.data, time: r.ora, durationMin: 180, title: 'Ispezione ' + az, location: comune, description: [r.tipo, r.norma].filter(Boolean).join(' – ') });
        if (r.stato !== 'Chiusa' && r.scadVerbale) out.push({ date: r.scadVerbale, title: 'Consegna verbale ' + az });
        return out;
      },
      actions: [
        { label: '✓ Eseguita', show: (r) => r.stato === 'Programmata', run: (r) => { r.stato = 'Verbale da consegnare'; } },
        { label: '✓ Chiusa', show: (r) => r.stato !== 'Chiusa' && r.stato !== 'Programmata', run: (r) => { r.stato = 'Chiusa'; } },
      ],
    },
    clienti: {
      label: 'Clienti', one: 'cliente', order: { k: 'nome', dir: 1 },
      fields: [
        { k: 'titolo', l: 'Titolo', t: 'text', learn: 1, list: ['Sig.', 'Sig.ra', 'Dott.', 'Dott.ssa', 'Dott. Agr.', 'Ing.', 'Arch.', 'Geom.', 'Avv.', 'Prof.', 'Prof.ssa', 'Spett.le'] },
        { k: 'cognome', l: 'Cognome', t: 'text' },
        { k: 'nome', l: 'Nome / ragione sociale', t: 'text' },
        { k: 'telefono', l: 'Telefono', t: 'tel' },
        { k: 'email', l: 'Email', t: 'email' },
        { k: 'cfpiva', l: 'C.F. / P.IVA', t: 'text' },
        { k: 'contatto', l: 'Stato contatto', t: 'select', opts: STATI_CONTATTO },
        { k: 'ultimoContatto', l: 'Ultimo contatto', t: 'date' },
        { k: 'prossimoContatto', l: 'Da ricontattare il', t: 'date' },
        { k: 'apistico', l: 'Cliente dell’anagrafe apistica', t: 'checkbox' },
        { k: 'codApistico', l: 'Codice apistico', t: 'text', hint: 'Anagrafe apistica: è del cliente, vale per tutte le sue pratiche.' },
        { k: 'indirizzo', l: 'Indirizzo', t: 'text' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      quickNew: ['cognome', 'nome', 'telefono'],
      events: (r) => (r.prossimoContatto ? [{ date: r.prossimoContatto, title: '📞 Ricontattare ' + [r.cognome, r.nome].filter(Boolean).join(' ') }] : []),
      extra: (r) => (r.apistico || r.codApistico ? ['🐝 Anagrafe apistica' + (r.codApistico ? ' ' + r.codApistico : '')] : []),
      live: (inp, e, r) => { if (!e && inp.apistico && r && r.apistico === undefined && r.codApistico) inp.apistico.checked = true; const w = inp.codApistico && inp.codApistico.closest('.fld'); if (w) w.hidden = !(inp.apistico && inp.apistico.checked); },
      title: (r) => [r.titolo, r.cognome, r.nome].filter(Boolean).join(' '), sortKey: (r) => r.cognome ? r.cognome + ' ' + (r.nome || '') : (r.nome || ''), cols: ['telefono', 'email'], actions: [{ label: '➕ Crea pratica', show: () => true, fn: (r) => openForm('pratiche', null, { cliente: r.id }) }, { label: '📬 Mail', show: (r) => !!r.email, fn: (r) => openMailCliente(r) }].concat(gmailActions),
    },
    pratiche: {
      label: 'Pratiche', one: 'pratica', order: { k: 'scadenza', dir: 1 },
      fields: [
        { k: 'cliente', l: 'Cliente', t: 'ref', to: 'clienti' },
        { k: 'tipo', l: 'Tipo pratica', t: 'text', listFn: () => tipiPratica(), learn: 1 },
        { k: 'descrizione', l: 'Descrizione', t: 'text' },
        { k: 'anno', l: 'Anno di riferimento', t: 'select', opts: ['2024', '2025', '2026', '2027', '2028'], def: String(new Date().getFullYear()) },
        { k: 'scadenza', l: 'Scadenza', t: 'date' },
        { k: 'stato', l: 'Stato', t: 'select', opts: STATI_PRATICA, def: 'Da avviare', req: 1 },
        { k: 'compenso', l: 'Compenso (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.tipo || 'Pratica') + (r.cliente ? ' – ' + lab('clienti', r.cliente) : ''),
      cols: ['anno', 'descrizione', 'scadenza', 'compenso'], statoPill: { k: 'stato', opts: STATI_PRATICA },
      isDone: (r) => r.stato === 'Consegnata' || r.stato === 'Chiusa',
      events: (r) => { if (r.stato === 'Consegnata') { /* consegnata: niente più scadenza operativa, ma sollecito del pagamento se c'è un residuo e nessun ricontatto già fissato */
          if (r.stato !== 'Consegnata' || pratEco(r).residuo <= 0.004 || rows('contatti').some((c) => c.pratica === r.id && c.prossimo && !c.fatto)) return [];
          return [{ date: L.addDays(r.dataConsegna || L.today(), 30), title: '💶 Sollecitare pagamento – ' + (r.tipo || 'pratica') + (r.cliente ? ' – ' + lab('clienti', r.cliente) : ''), description: 'Residuo ' + L.eur(pratEco(r).residuo), done: false }]; }
        return r.scadenza ? [{ date: r.scadenza, title: 'Pratica ' + r.tipo + (r.cliente ? ' – ' + lab('clienti', r.cliente) : ''), description: r.descrizione }] : []; },
      doneLabel: 'Chiuse',
      detail: (r) => '#/professione/pratica/' + r.id,
      extra: (r) => { const e = pratEco(r); return e.dovuto > 0 ? ['Incassato ' + L.eur(e.incassato) + ' su ' + L.eur(e.dovuto)] : []; },
      deleteWarn: 'Eliminare la pratica con pagamenti, spese, preventivi e documenti collegati?',
      onDelete: (r) => { for (const k of PRAT_FIGLI) { rows(k).filter((x) => x.pratica === r.id).forEach((x) => tombstone(k, x.id)); db.data[k] = rows(k).filter((x) => x.pratica !== r.id); } },
      actions: [{ label: '✓ Consegnata', show: (r) => !['Consegnata', 'Chiusa'].includes(r.stato), run: (r) => { r.stato = 'Consegnata'; } }, { label: '↩ Riapri', show: (r) => ['Consegnata', 'Chiusa'].includes(r.stato), run: (r) => { r.stato = 'In corso'; } }, { label: '⧉ Duplica', show: () => true, fn: (r) => duplicaPratica(r) }],
    },
    pagamenti: {
      label: 'Pagamenti pratica', one: 'pagamento', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'pratica', l: 'Pratica', t: 'ref', to: 'pratiche' },
        { k: 'data', l: 'Data', t: 'date', def: 'today' },
        { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Acconto', 'Pagamento parziale', 'Saldo', 'Rimborso spese'], def: 'Acconto' },
        { k: 'importo', l: 'Importo (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'metodo', l: 'Metodo', t: 'select', opts: ['Bonifico', 'Contanti', 'Carta', 'Assegno'] },
        { k: 'nota', l: 'Nota', t: 'text' }],
      title: (r) => (r.tipo || 'Pagamento') + ' – ' + lab('pratiche', r.pratica), cols: ['data', 'importo'],
      dlg: { name: (r) => (r.tipo || 'pagamento').toLowerCase(), hide: ['pratica'], chips: ['tipo', 'metodo'], rows: [['importo', 'data']], focus: 'importo' },
    },
    spesePratica: {
      label: 'Spese pratica', one: 'spesa della pratica', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'pratica', l: 'Pratica', t: 'ref', to: 'pratiche' },
        { k: 'data', l: 'Data', t: 'date', def: 'today' },
        { k: 'descrizione', l: 'Descrizione (es. marche da bollo, visure, trasferta)', t: 'text' },
        { k: 'importo', l: 'Importo (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'rimborsabile', l: 'Da rimborsare dal cliente', t: 'checkbox', def: true },
        { k: 'nota', l: 'Nota', t: 'text' }],
      title: (r) => (r.descrizione || 'Spesa') + ' – ' + lab('pratiche', r.pratica), cols: ['data', 'importo'],
      dlg: { name: () => 'spesa', hide: ['pratica'], rows: [['importo', 'data']], focus: 'descrizione' },
    },
    preventivi: {
      label: 'Preventivi', one: 'preventivo', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'pratica', l: 'Pratica', t: 'ref', to: 'pratiche' },
        { k: 'numero', l: 'Numero / titolo', t: 'text' },
        { k: 'data', l: 'Data', t: 'date', def: 'today' },
        { k: 'importo', l: 'Importo (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'stato', l: 'Stato', t: 'select', opts: ['Bozza', 'Inviato', 'Accettato', 'Rifiutato'], def: 'Bozza' },
        { k: 'url', l: 'Link al file (cloud)', t: 'text' },
        { k: 'nota', l: 'Nota', t: 'textarea' }],
      title: (r) => 'Preventivo ' + (r.numero || '') + ' – ' + lab('pratiche', r.pratica), cols: ['data', 'importo', 'stato'],
      dlg: { name: () => 'preventivo', hide: ['pratica'], chips: ['stato'], rows: [['numero', 'data'], ['importo', 'stato']], focus: 'numero' },
    },
    contatti: {
      label: 'Contatti pratica', one: 'contatto', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'pratica', l: 'Pratica', t: 'ref', to: 'pratiche' },
        { k: 'data', l: 'Contattato in data', t: 'date', def: 'today', req: 1 },
        { k: 'canale', l: 'Come', t: 'select', opts: ['Telefono', 'Email', 'WhatsApp', 'Di persona', 'Altro'], def: 'Telefono' },
        { k: 'nota', l: 'Esito / cosa ci siamo detti', t: 'textarea' },
        { k: 'prossimo', l: 'Da ricontattare il', t: 'date' },
        { k: 'fatto', l: 'Ricontatto già fatto', t: 'checkbox' }],
      title: (r) => 'Contatto ' + (r.data ? L.fmtDate(r.data) : '') + ' – ' + lab('pratiche', r.pratica), cols: ['data', 'canale', 'prossimo'],
      isDone: (r) => { if (r.fatto) return true; const p = rows('pratiche').find((x) => x.id === r.pratica); return !!p && (p.stato === 'Chiusa' || (p.stato === 'Consegnata' && pratEco(p).residuo <= 0.004)); },
      events: (r) => { if (!r.prossimo || r.fatto) return []; const p = rows('pratiche').find((x) => x.id === r.pratica); if (p && ['Consegnata', 'Chiusa'].includes(p.stato)) return p.stato === 'Consegnata' && pratEco(p).residuo > 0.004 ? [{ date: r.prossimo, title: '💶 Sollecitare pagamento – ' + lab('pratiche', r.pratica), description: r.nota }] : []; return [{ date: r.prossimo, title: 'Ricontattare – ' + lab('pratiche', r.pratica), description: r.nota }]; },
      dlg: { name: () => 'contatto', hide: ['pratica'], chips: ['canale'], rows: [['data', 'canale'], ['prossimo', 'fatto']], focus: 'nota' },
    },
    documenti: {
      label: 'Documenti e cartelle', one: 'documento / cartella', order: { k: 'titolo', dir: 1 },
      fields: [
        { k: 'pratica', l: 'Pratica', t: 'ref', to: 'pratiche' },
        { k: 'titolo', l: 'Titolo', t: 'text' },
        { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Cartella cloud', 'Incarico / contratto', 'Documento', 'Fattura', 'Altro'], def: 'Cartella cloud' },
        { k: 'url', l: 'Link (Drive, iCloud, Dropbox, OneDrive…)', t: 'text' },
        { k: 'nota', l: 'Nota', t: 'text' }],
      title: (r) => (r.titolo || 'Documento') + ' – ' + lab('pratiche', r.pratica), cols: ['tipo', 'url'],
      dlg: { name: (r) => (r.tipo === 'Cartella cloud' ? 'cartella cloud' : 'documento'), hide: ['pratica'], chips: ['tipo'], focus: 'titolo' },
    },
    denunce: {
      label: 'Denunce apistiche', one: 'denuncia', order: { k: 'anno', dir: 1 },
      fields: [
        { k: 'pratica', l: 'Pratica', t: 'ref', to: 'pratiche' },
        { k: 'anno', l: 'Anno', t: 'number', step: '1' },
        { k: 'importo', l: 'Importo (€)', t: 'number', step: '0.01', fmt: 'eur', def: 40 },
        { k: 'pagato', l: 'Pagato', t: 'checkbox' },
        { k: 'dataPag', l: 'Data pagamento', t: 'date' },
        { k: 'dataAgg', l: 'Data aggiornamento', t: 'date', hint: 'Facoltativa: puoi inserirla in un secondo momento.' },
        { k: 'nota', l: 'Note pagamento', t: 'text' }],
      title: (r) => 'Denuncia ' + (r.anno || '') + ' – ' + lab('pratiche', r.pratica), cols: ['anno', 'importo'],
      dlg: { name: () => 'denuncia', hide: ['pratica'], rows: [['anno', 'importo'], ['pagato'], ['dataPag', 'dataAgg'], ['nota']], focus: 'anno' },
    },
    fatture: {
      label: 'Fatture', one: 'fattura', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'numero', l: 'Numero', t: 'text', req: 1 },
        { k: 'data', l: 'Data fattura', t: 'date', req: 1, def: 'today' },
        { k: 'cliente', l: 'Cliente', t: 'ref', to: 'clienti' },
        { k: 'importo', l: 'Importo (€)', t: 'number', step: '0.01', req: 1, fmt: 'eur' },
        { k: 'scadPag', l: 'Scadenza pagamento', t: 'date', hint: 'Facoltativa: se vuota, è 60 giorni dopo la data della fattura.' },
        { k: 'incassata', l: 'Incassata', t: 'checkbox' },
        { k: 'dataIncasso', l: 'Data incasso', t: 'date' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => 'Fattura ' + (r.numero || '') + (r.cliente ? ' – ' + lab('clienti', r.cliente) : ''),
      cols: ['data', 'importo', 'incassata'],
      extra: (r) => { const st = fattStato(r); return st ? [(st.late ? '⚠️ scaduta da ' + (-st.d) + (st.d === -1 ? ' giorno' : ' giorni') : st.d === 0 ? '⏰ scade oggi' : 'scade tra ' + st.d + (st.d === 1 ? ' giorno' : ' giorni')) + ' (' + L.fmtDate(st.sc) + ')'] : []; },
      isDone: (r) => !!r.incassata,
      events: (r) => (!r.incassata && scadFatt(r) ? [{ date: scadFatt(r), title: 'Incasso fattura ' + r.numero + ' (' + L.eur(r.importo) + ')' + (r.cliente ? ' – ' + lab('clienti', r.cliente) : '') }] : []),
      actions: [{ label: '€ Incassata', show: (r) => !r.incassata, run: (r) => { r.incassata = true; r.dataIncasso = L.today(); } }],
    },
    classi: {
      label: 'Classi', one: 'classe', order: { k: 'nome', dir: 1 },
      fields: [
        { k: 'nome', l: 'Classe', t: 'text', req: 1 },
        { k: 'scuola', l: 'Scuola', t: 'text' },
        { k: 'materia', l: 'Materie (separate da virgola)', t: 'text', list: ['Genio Rurale', 'Industrie agrarie', 'Educazione Civica', 'Frutticoltura', 'Genio Rurale, Industrie agrarie'] },
        { k: 'ore', l: 'Ore settimanali', t: 'number', step: '1' },
        { k: 'coordinatore', l: 'Sono il coordinatore', t: 'checkbox' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => r.nome + (r.scuola ? ' – ' + r.scuola : ''), cols: ['materia', 'ore', 'coordinatore'],
      extra: (r) => { const n = rows('studenti').filter((x) => x.classe === r.id).length; return n ? [n + ' studenti'] : []; },
      actions: [{ label: '👥 Studenti e voti', show: () => true, go: (r) => '#/scuola/classe/' + r.id }],
      deleteWarn: 'Eliminare la classe, i suoi studenti, le verifiche e tutte le valutazioni?',
      onDelete: (r) => {
        const sids = new Set(rows('studenti').filter((x) => x.classe === r.id).map((x) => x.id));
        const vids = new Set(rows('verifiche').filter((x) => x.classe === r.id).map((x) => x.id));
        dropWhere('valutazioni', (x) => sids.has(x.studente) || vids.has(x.verifica));
        dropWhere('studenti', (x) => x.classe === r.id); dropWhere('verifiche', (x) => x.classe === r.id);
      },
    },
    attivita: {
      label: 'Contatti registrati', one: 'contatto', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'azienda', l: 'Azienda', t: 'ref', to: 'aziende', req: 1 },
        { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Contattata', 'Ispezione fissata', 'Chiamata', 'Email', 'Messaggio', 'Visita', 'Nota'], req: 1 },
        { k: 'data', l: 'Data', t: 'date', def: 'today' },
        { k: 'testo', l: 'Cosa ci siamo detti', t: 'textarea' }],
      title: (r) => (r.tipo || 'Contatto') + ' – ' + lab('aziende', r.azienda), cols: ['azienda', 'tipo', 'data'],
    },
    movimenti: {
      label: 'Movimenti', one: 'movimento', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Uscita', 'Entrata', 'Prelievo'], req: 1 },
        { k: 'data', l: 'Data', t: 'date', req: 1, def: 'today' },
        { k: 'importo', l: 'Importo (€)', t: 'number', step: '0.01', req: 1, fmt: 'eur' },
        { k: 'descrizione', l: 'Descrizione', t: 'text', req: 1 },
        { k: 'categoria', l: 'Categoria', t: 'text', listFn: () => SP_CAT_ALL.concat(spCustom('Uscita'), spCustom('Entrata')) },
        { k: 'metodo', l: 'Pagamento', t: 'select', opts: ['Contanti', 'Carta', 'Bonifico'] },
        { k: 'veicolo', l: 'Veicolo', t: 'select', opts: SP_VEI }],
      title: (r) => (r.tipo === 'Entrata' ? '+' : r.tipo === 'Uscita' ? '−' : '') + L.eur(+r.importo || 0) + ' · ' + (r.descrizione || ''), cols: ['data', 'categoria', 'metodo'],
    },
    ricorrenti: {
      label: 'Spese ricorrenti', one: 'spesa ricorrente', order: { k: 'prossima', dir: 1 },
      fields: [
        { k: 'descrizione', l: 'Descrizione', t: 'text', req: 1 },
        { k: 'importo', l: 'Importo (€)', t: 'number', step: '0.01', req: 1, fmt: 'eur' },
        { k: 'mesi', l: 'Ogni quanti mesi', t: 'select', opts: ['1', '2', '3', '4', '6', '12'], req: 1 },
        { k: 'prossima', l: 'Prossima scadenza', t: 'date', req: 1, def: 'today' },
        { k: 'categoria', l: 'Categoria', t: 'text', listFn: () => SP_CAT.concat(spCustom('Uscita')) },
        { k: 'metodo', l: 'Pagamento', t: 'select', opts: ['Carta', 'Bonifico', 'Contanti'] },
        { k: 'veicolo', l: 'Veicolo', t: 'select', opts: SP_VEI }],
      title: (r) => (r.descrizione || '') + ' – ' + L.eur(+r.importo || 0), cols: ['prossima', 'mesi', 'categoria'],
      events: (r) => (r.prossima ? [{ date: r.prossima, title: 'Scadenza: ' + r.descrizione + ' (' + L.eur(+r.importo || 0) + ')' }] : []),
    },
    docenti: {
      label: 'Docenti', one: 'docente', order: { k: 'nome', dir: 1 },
      fields: [
        { k: 'nome', l: 'Cognome e nome (es. Mutti Riccardo)', t: 'text', req: 1 },
        { k: 'titolo', l: 'Titolo', t: 'select', opts: ['Prof.', 'Prof.ssa', 'Educatore', 'Docente Tutor Orientatore'], req: 1 },
        { k: 'materia', l: 'Materia (anche più di una, separate da virgola)', t: 'text', listFn: () => [...rows('docenti').flatMap((x) => String(x.materia || '').split(',').map((m) => m.trim())), ...rows('cattedre').map((x) => x.materia)].filter(Boolean) },
        { k: 'sdA', l: 'Dipartimento Scienze Agrarie', t: 'checkbox' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => r.nome, cols: ['titolo', 'materia', 'sdA'],
      extra: (r) => { const n = rows('cattedre').filter((x) => x.docente === r.id).length; return n ? [n + (n === 1 ? ' cattedra' : ' cattedre')] : []; },
      numera: true,
      cardCls: (r) => (r.sdA ? 'sda' : ''), filtri: [['', 'Tutti'], ['sda', 'Dipartimento Scienze Agrarie', (r) => !!r.sdA], ['altri', 'Altri docenti', (r) => !r.sdA]],
      deleteWarn: 'Eliminare il docente e le sue cattedre?',
      onDelete: (r) => dropWhere('cattedre', (x) => x.docente === r.id),
    },
    cattedre: {
      label: 'Consigli di classe', one: 'cattedra', order: { k: 'materia', dir: 1 },
      fields: [
        { k: 'classe', l: 'Classe', t: 'ref', to: 'classi', req: 1 },
        { k: 'materia', l: 'Materia', t: 'text', req: 1, listFn: () => [...rows('cattedre').map((x) => x.materia), ...rows('docenti').flatMap((x) => String(x.materia || '').split(',').map((m) => m.trim()))].filter(Boolean) },
        { k: 'docente', l: 'Docente', t: 'ref', to: 'docenti', req: 1 }],
      title: (r) => lab('classi', r.classe) + ' – ' + r.materia + (r.docente ? ' (' + lab('docenti', r.docente) + ')' : ''), cols: ['classe', 'materia', 'docente'],
    },
    verbali: {
      label: 'Verbali', one: 'verbale', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Consiglio di classe', 'Dipartimento Scienze Agrarie'], req: 1 },
        { k: 'classe', l: 'Classe (solo per il consiglio di classe)', t: 'ref', to: 'classi' },
        { k: 'numero', l: 'Verbale n.', t: 'number', step: '1' },
        { k: 'data', l: 'Data', t: 'date', def: 'today' },
        { k: 'ora', l: 'Ora di inizio', t: 'time' },
        { k: 'oraFine', l: 'Ora di chiusura', t: 'time' },
        { k: 'luogo', l: 'Luogo', t: 'text', def: "nell'aula-informatica" },
        { k: 'segretario', l: 'Segretario', t: 'ref', to: 'docenti' },
        { k: 'coordinatore', l: 'Coordinatore', t: 'ref', to: 'docenti' },
        { k: 'presidente', l: 'Presidente (Dirigente o delegato)', t: 'text' },
        { k: 'presEduc', l: 'Presente l\'educatore (compare nell\'elenco e nelle presenze)', t: 'checkbox' },
        { k: 'presTutor', l: 'Presente il docente tutor orientatore', t: 'checkbox' },
        { k: 'intest1', l: 'Intestazione (riga 1)', t: 'text', def: 'ITAS "VINCENZO LUPARIA"' },
        { k: 'intest2', l: 'Intestazione (riga 2)', t: 'text', def: 'Via Luparia, 14 - ROSIGNANO M.TO (AL) - FRAZ. SAN MARTINO' },
        { k: 'istituto', l: 'Istituto (nel testo)', t: 'text', def: 'Istituto Superiore “V. LUPARIA”' },
        { k: 'citta', l: 'Città', t: 'text', def: 'SAN MARTINO DI ROSIGNANO' }],
      title: (r) => (r.tipo === 'Dipartimento Scienze Agrarie' ? 'Dipartimento Sc. Agrarie' : 'CdC ' + (lab('classi', r.classe) || '')) + ' – verbale n. ' + (r.numero || '?'),
      cols: ['tipo', 'data'], detail: (r) => '#/scuola/verbale/' + r.id,
    },
    figlie: {
      label: 'Figlie', one: 'figlia', order: { k: 'nome', dir: 1 },
      fields: [
        { k: 'nome', l: 'Nome', t: 'text', req: 1 },
        { k: 'nascita', l: 'Data di nascita', t: 'date' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => r.nome || 'Figlia', cols: ['nascita'],
      onDelete: (r) => { for (const d of rows('diario')) if (d.figlia === r.id) { d.figlia = ''; d.updated = NOW(); } },
    },
    diario: {
      label: 'Diario', one: 'annotazione', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', def: 'today', req: 1 },
        { k: 'figlia', l: 'Per chi', t: 'ref', to: 'figlie', emptyLabel: 'Entrambe le figlie', hint: 'Scegli una figlia, oppure “Entrambe” per una nota che riguarda tutte e due.' },
        { k: 'categoria', l: 'Categoria', t: 'text', list: ['Salute', 'Scuola', 'Crescita', 'Sport e attività', 'Momenti', 'Documenti', 'Spese', 'Altro'], learn: 1 },
        { k: 'titolo', l: 'Titolo', t: 'text' },
        { k: 'testo', l: 'Annotazione', t: 'textarea' },
        { k: 'spese', l: 'Spese sostenute', t: 'spese' }],
      dlg: { name: () => 'annotazione', wide: true, focus: 'testo', rows: [['data', 'figlia'], ['categoria', 'titolo']], sections: { data: 'Quando e per chi', testo: 'Cosa è successo', spese: 'Spese sostenute' } },
      title: (r) => r.titolo || r.categoria || 'Annotazione', cols: ['data', 'figlia', 'categoria'],
    },
    riunioni: {
      label: 'Dipartimento', one: 'riunione di dipartimento', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', def: 'today', req: 1 },
        { k: 'ora', l: 'Ora', t: 'time' },
        { k: 'luogo', l: 'Luogo', t: 'text', list: ["Aula informatica", "Aula magna", "Online"], learn: 1 },
        { k: 'stato', l: 'Stato', t: 'select', opts: ['Programmata', 'Svolta'], def: 'Programmata' },
        { k: 'odg', l: 'Ordine del giorno', t: 'textarea', hint: 'Un punto per riga.' },
        { k: 'decisioni', l: 'Decisioni / compiti', t: 'textarea' },
        { k: 'link', l: 'Link a documenti (facoltativo)', t: 'url' },
        { k: 'verbale', l: 'Verbale collegato', t: 'ref', to: 'verbali' }],
      dlg: { name: () => 'riunione di dipartimento', wide: true, focus: 'data', skip: ['verbale'], rows: [['data', 'ora'], ['luogo', 'stato']], sections: { data: 'Riunione', odg: 'Contenuto', link: 'Documenti' } },
      title: (r) => 'Dipartimento Sc. Agrarie – ' + (r.data ? L.fmtDate(r.data) : ''), cols: ['data', 'stato', 'luogo'],
    },
    appunti: {
      label: 'Appunti', one: 'pagina di appunti', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'titolo', l: 'Titolo', t: 'text', hint: 'Es. «Appunti 3ª – A1 Gli angoli e la loro misura».' },
        { k: 'link', l: 'Link alla pagina', t: 'url', hint: 'Incolla l’indirizzo del documento (Claude, Drive, Notion…).' },
        { k: 'classe', l: 'Classe', t: 'ref', to: 'classi' },
        { k: 'materia', l: 'Materia', t: 'text', list: ['Genio Rurale', 'Industrie agrarie'], learn: 1 },
        { k: 'argomento', l: 'Unità / argomento', t: 'text', hint: 'Es. «A1 – Gli angoli».' },
        { k: 'tipo', l: 'Tipo', t: 'text', list: ['Appunti', 'Esercizi', 'Verifica', 'Scheda', 'Slide', 'Laboratorio'], learn: 1 },
        { k: 'data', l: 'Data', t: 'date', def: 'today' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      dlg: { name: () => 'pagina di appunti', wide: true, focus: 'titolo', rows: [['classe', 'materia'], ['argomento', 'tipo']], sections: { titolo: 'Pagina', classe: 'Classificazione', note: 'Note' } },
      title: (r) => r.titolo || r.argomento || 'Appunti', cols: ['classe', 'materia', 'tipo', 'data'],
      actions: [{ label: '📖 Apri', show: (r) => !!r.link, fn: (r) => window.open(r.link, '_blank', 'noopener') }],
    },
    studenti: {
      label: 'Studenti', one: 'studente', order: { k: 'nome', dir: 1 },
      fields: [
        { k: 'classe', l: 'Classe', t: 'ref', to: 'classi', req: 1 },
        { k: 'nome', l: 'Cognome e nome', t: 'text', req: 1 },
        { k: 'tag', l: 'H / DSA', t: 'select', opts: ['H', 'DSA'] }],
      title: (r) => r.nome, cols: ['classe', 'tag'],
    },
    docAnnuali: {
      label: 'Documenti annuali', one: 'documento', order: { k: 'scadenza', dir: 1 },
      fields: [
        { k: 'tipo', l: 'Documento', t: 'select', opts: ['PDP', 'Piano di lavoro', 'Relazione finale', 'Documento 15 maggio', 'Altro'], req: 1 },
        { k: 'classe', l: 'Classe', t: 'ref', to: 'classi' },
        { k: 'materia', l: 'Materia', t: 'text', list: ['Genio Rurale', 'Industrie agrarie', 'Educazione Civica', 'Frutticoltura'], learn: 1 },
        { k: 'anno', l: 'Anno scolastico', t: 'text', def: 'annoScol' },
        { k: 'scadenza', l: 'Scadenza', t: 'date' },
        { k: 'stato', l: 'Stato', t: 'select', opts: ['Da fare', 'In corso', 'Consegnato'], def: 'Da fare', req: 1 },
        { k: 'consegnato', l: 'Data consegna', t: 'date' },
        { k: 'link', l: 'Link al file (Drive…)', t: 'text' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.tipo || 'Documento') + (r.classe ? ' – ' + lab('classi', r.classe) : '') + (r.materia ? ' · ' + r.materia : ''),
      cols: ['anno', 'scadenza', 'stato'],
      statoPill: { k: 'stato', opts: ['Da fare', 'In corso', 'Consegnato'] },
      isDone: (r) => r.stato === 'Consegnato', doneLabel: 'Consegnati', openLabel: 'Da completare', evidenzia: 3,
      filtri: [['', 'Tutti'], ['PDP', 'PDP', (r) => r.tipo === 'PDP'], ['Piano di lavoro', 'Piani di lavoro', (r) => r.tipo === 'Piano di lavoro'], ['Relazione finale', 'Relazioni finali', (r) => r.tipo === 'Relazione finale'], ['Documento 15 maggio', 'Doc. 15 maggio', (r) => r.tipo === 'Documento 15 maggio']],
      events: (r) => (r.scadenza && r.stato !== 'Consegnato' ? [{ date: r.scadenza, title: '📄 ' + (r.tipo || 'Documento') + (r.classe ? ' – ' + lab('classi', r.classe) : '') + (r.materia ? ' · ' + r.materia : '') }] : []),
      actions: [{ label: '✓ Consegnato', show: (r) => r.stato !== 'Consegnato', run: (r) => { r.stato = 'Consegnato'; r.consegnato = L.today(); } }, { label: '🔗 Apri file', show: (r) => /^https?:\/\//.test(r.link || ''), href: (r) => r.link }],
    },
    oreExtra: {
      label: '⏱️ Ore extra', one: 'attività oltre orario', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', def: 'today', req: 1 },
        { k: 'dalle', l: 'Dalle ore', t: 'time', req: 1 },
        { k: 'alle', l: 'Alle ore', t: 'time', req: 1 },
        { k: 'attivita', l: 'Attività svolta', t: 'text', req: 1, list: ['Corso di recupero', 'Sportello didattico', 'Accompagnamento uscita didattica', 'Riunione', 'Progetto'], learn: 1 },
        { k: 'progetto', l: 'Incarico per progetto', t: 'text', learn: 1, hint: 'Compare nell\'intestazione del time sheet.' }],
      dlg: { name: () => 'attività oltre orario', focus: 'attivita', rows: [['data'], ['dalle', 'alle']], sections: { data: 'Quando', attivita: 'Cosa' } },
      title: (r) => (r.attivita || 'Attività') + (r.data ? ' – ' + L.fmtDate(r.data) : ''), cols: ['data', 'dalle', 'alle'],
    },
    spesaArt: {
      label: '🛒 Spesa low-GI', one: 'articolo della spesa', order: { k: 'categoria', dir: 1 },
      fields: [
        { k: 'nome', l: 'Articolo', t: 'text', req: 1 },
        { k: 'categoria', l: 'Reparto', t: 'select', opts: ['Verdura', 'Legumi', 'Proteine', 'Latticini', 'Cereali e pane', 'Frutta', 'Frutta secca e semi', 'Condimenti', 'Altro'], def: 'Altro', req: 1 },
        { k: 'quantita', l: 'Quantità', t: 'text' },
        { k: 'preso', l: 'Già preso', t: 'checkbox' },
        { k: 'nota', l: 'Nota', t: 'text' }],
      dlg: { name: () => 'articolo', focus: 'nome', rows: [['categoria', 'quantita']] },
      title: (r) => r.nome || 'Articolo', cols: ['categoria', 'quantita'], isDone: (r) => !!r.preso,
    },
    prodotti: {
      label: '📷 Prodotti', one: 'prodotto', order: { k: 'ultima', dir: -1 },
      fields: [
        { k: 'barcode', l: 'Codice a barre', t: 'text', req: 1 },
        { k: 'nome', l: 'Nome', t: 'text', req: 1 },
        { k: 'marca', l: 'Marca', t: 'text' },
        { k: 'carbo', l: 'Carboidrati (g/100 g)', t: 'number', step: '0.1' },
        { k: 'zuccheri', l: 'di cui zuccheri (g/100 g)', t: 'number', step: '0.1' },
        { k: 'fibre', l: 'Fibre (g/100 g)', t: 'number', step: '0.1' },
        { k: 'nutri', l: 'Nutri-Score', t: 'select', opts: ['', 'A', 'B', 'C', 'D', 'E'] },
        { k: 'ultima', l: 'Ultima scansione', t: 'date' }],
      dlg: { name: () => 'prodotto', focus: 'nome', rows: [['carbo', 'zuccheri'], ['fibre', 'nutri']] },
      title: (r) => (r.nome || 'Prodotto') + (r.marca ? ' – ' + r.marca : ''), cols: ['barcode', 'carbo', 'zuccheri'],
    },
    dispensa: {
      label: '🥫 Dispensa', one: 'articolo in dispensa', order: { k: 'scadenza', dir: 1 },
      fields: [
        { k: 'nome', l: 'Articolo', t: 'text', req: 1 },
        { k: 'luogo', l: 'Dove', t: 'select', opts: ['Dispensa', 'Frigo', 'Freezer'], def: 'Dispensa', req: 1 },
        { k: 'quantita', l: 'Quantità (pezzi/confezioni)', t: 'number', step: '1', def: 1, req: 1 },
        { k: 'scadenza', l: 'Scadenza', t: 'date' },
        { k: 'categoria', l: 'Reparto', t: 'select', opts: ['Verdura', 'Legumi', 'Proteine', 'Latticini', 'Cereali e pane', 'Frutta', 'Frutta secca e semi', 'Condimenti', 'Altro'], def: 'Altro' },
        { k: 'barcode', l: 'Codice a barre', t: 'text' },
        { k: 'nota', l: 'Nota', t: 'text' }],
      dlg: { name: () => 'articolo in dispensa', focus: 'nome', rows: [['luogo', 'quantita'], ['scadenza', 'categoria']] },
      title: (r) => r.nome || 'Articolo', cols: ['luogo', 'quantita', 'scadenza'],
    },
    vasi: {
      label: '🍑 Magazzino vasi', one: 'movimento vasi', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', req: 1, def: 'today' },
        { k: 'prodotto', l: 'Prodotto', t: 'select', opts: VASI_P, def: VASI_P[0], req: 1 },
        { k: 'tipo', l: 'Movimento', t: 'select', opts: ['Carico', 'Etichettatura', 'Scarico'], def: 'Carico', req: 1, hint: 'Carico = vasi nuovi · Etichettatura = vasi etichettati · Scarico = vendita, omaggio o scarto.' },
        { k: 'qta', l: 'Numero di vasi', t: 'number', step: '1', req: 1 },
        { k: 'motivo', l: 'Motivo (solo scarico)', t: 'select', opts: ['Vendita', 'Omaggio', 'Rotto o scartato'] },
        { k: 'prezzo', l: 'Prezzo per vaso € (vendita)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'incassato', l: 'Incassato € (vendita)', t: 'number', step: '0.01', fmt: 'eur', hint: 'Lascia vuoto se incassato per intero; scrivi 0 se non ancora pagato.' },
        { k: 'nota', l: 'Nota (mercatino, cliente…)', t: 'text' }],
      dlg: { name: () => 'movimento vasi', focus: 'qta', rows: [['data', 'prodotto'], ['tipo', 'qta'], ['motivo', 'prezzo'], ['incassato']] },
      title: (r) => (r.tipo || 'Movimento') + ' ' + (r.qta || 0) + ' · ' + (r.prodotto || '').split(' (')[0].replace(' Extra', '') + (r.nota ? ' · ' + r.nota : ''),
      cols: ['data', 'motivo', 'incassato'],
    },
    mezzi: {
      label: '🔧 Mezzi', one: 'mezzo', order: { k: 'nome', dir: 1 },
      fields: [
        { k: 'nome', l: 'Nome del mezzo', t: 'text', req: 1 },
        { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Auto', 'Moto', 'Trattore', 'Macchina agricola', 'Bici', 'Altro'], def: 'Auto', req: 1 },
        { k: 'marca', l: 'Marca e modello', t: 'text' },
        { k: 'targa', l: 'Targa / telaio', t: 'text' },
        { k: 'anno', l: 'Anno', t: 'number', step: '1' },
        { k: 'misura', l: 'Si misura in', t: 'select', opts: ['km', 'ore'], def: 'km', req: 1 },
        { k: 'attuale', l: 'Km / ore attuali', t: 'number', step: '1' },
        { k: 'revisione', l: 'Scadenza revisione', t: 'date' },
        { k: 'assicurazione', l: 'Scadenza assicurazione', t: 'date' },
        { k: 'bollo', l: 'Scadenza bollo', t: 'date' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      dlg: { name: () => 'mezzo', focus: 'nome', rows: [['tipo', 'misura'], ['marca', 'targa'], ['anno', 'attuale'], ['revisione', 'assicurazione']] },
      title: (r) => r.nome || 'Mezzo', cols: ['tipo', 'attuale', 'revisione'],
    },
    interventi: {
      label: '🧰 Registro interventi', one: 'intervento', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'data', l: 'Data', t: 'date', def: 'today', req: 1 },
        { k: 'mezzo', l: 'Mezzo', t: 'ref', to: 'mezzi', req: 1 },
        { k: 'tipo', l: 'Intervento', t: 'select', opts: ['Tagliando', 'Cambio olio', 'Filtri', 'Gomme', 'Freni', 'Catena / trasmissione', 'Batteria', 'Revisione', 'Riparazione', 'Ingrassaggio', 'Controllo', 'Lavaggio', 'Altro'], def: 'Tagliando', req: 1 },
        { k: 'descrizione', l: 'Cosa è stato fatto', t: 'text' },
        { k: 'valore', l: 'Km / ore al momento', t: 'number', step: '1' },
        { k: 'costo', l: 'Costo (€)', t: 'number', step: '0.01', fmt: 'eur' },
        { k: 'officina', l: 'Officina / chi l’ha fatto', t: 'text' },
        { k: 'prossimaData', l: 'Prossimo entro il', t: 'date' },
        { k: 'prossimoValore', l: 'Prossimo a km / ore', t: 'number', step: '1' },
        { k: 'note', l: 'Note', t: 'textarea' }],
      dlg: { name: () => 'intervento', focus: 'tipo', rows: [['data', 'mezzo'], ['tipo', 'costo'], ['valore', 'officina'], ['prossimaData', 'prossimoValore']] },
      title: (r) => (r.tipo || 'Intervento') + ((rows('mezzi').find((m) => m.id === r.mezzo) || {}).nome ? ' – ' + rows('mezzi').find((m) => m.id === r.mezzo).nome : ''), cols: ['data', 'mezzo', 'costo'],
    },
    tabRegCampo: { label: 'Registro campo', one: 'registro campo', order: { k: 'id', dir: 1 }, fields: [], title: () => 'Registro campo', cols: [] },
    tabFito: { label: 'Giacenze fitosanitari', one: 'giacenze', order: { k: 'id', dir: 1 }, fields: [], title: () => 'Giacenze', cols: [] },
    qcVista: { label: 'Quaderno (come la stampa)', one: 'quaderno', order: { k: 'id', dir: 1 }, fields: [], title: () => 'Quaderno', cols: [] },
    qcControlli: { label: 'Controlli e PDF', one: 'controlli', order: { k: 'id', dir: 1 }, fields: [], title: () => 'Controlli', cols: [] },
    calendario: { label: '📆 Calendario', one: 'calendario', order: { k: 'id', dir: 1 }, fields: [], title: () => 'Calendario', cols: [] },
    verifiche: {
      label: 'Verifiche', one: 'verifica', order: { k: 'data', dir: -1 },
      fields: [
        { k: 'classe', l: 'Classe', t: 'ref', to: 'classi', req: 1 },
        { k: 'titolo', l: 'Verifica (es. V01T)', t: 'text', req: 1 },
        { k: 'data', l: 'Data', t: 'date', def: 'today' },
        { k: 'materia', l: 'Materia', t: 'select', opts: ['Genio Rurale', 'Industrie agrarie', 'Educazione Civica', 'Frutticoltura'] },
        { k: 'periodo', l: 'Periodo', t: 'select', opts: ['Trimestre', 'Pentamestre'] },
        { k: 'parti', l: 'Parti e punti massimi', t: 'parts' },
        { k: 'vmin', l: 'Voto minimo (con 0 punti)', t: 'number', step: '0.5', def: 3 },
        { k: 'vmax', l: 'Voto massimo (con tutti i punti)', t: 'number', step: '0.5', def: 9 },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.titolo || 'Verifica') + (r.classe ? ' – ' + lab('classi', r.classe) : '') + ' · ' + matShort(matOf(r)),
      cols: ['data', 'materia', 'periodo'],
      extra: (r) => ['Totale ' + L.num(maxTot(r)) + ' punti · voto ' + fmt1(rng(r).min) + '–' + fmt1(rng(r).max)],
      isDone: (r) => verChiusa(r), doneLabel: 'Corrette', openLabel: 'Da correggere', evidenzia: 3,
      /* compare nel calendario (Oggi, feed Apple); quelle vecchie e non corrette non intasano gli scaduti */
      events: (r) => (r.data ? [{ date: r.data, title: '📝 Verifica ' + (r.titolo || '') + (r.classe ? ' – ' + lab('classi', r.classe) : '') + ' · ' + matShort(matOf(r)), info: r.data < L.addDays(L.today(), -30) ? 1 : undefined }] : []),
      actions: [{ label: '✏️ Correggi', show: () => true, go: (r) => '#/scuola/correggi/' + r.id }, { label: '⧉ Duplica', show: () => true, fn: (r) => duplicaVerifica(r) }],
      onDelete: (r) => dropWhere('valutazioni', (x) => x.verifica === r.id),
    },
    valutazioni: { label: 'Valutazioni', one: 'valutazione', order: { k: 'updated', dir: -1 }, fields: [], title: () => 'Valutazione', cols: [] },
    impegni: {
      label: 'Impegni', one: 'impegno', order: { k: 'data', dir: 1 },
      fields: [
        { k: 'titolo', l: 'Titolo', t: 'text', req: 1 },
        { k: 'tipo', l: 'Tipo', t: 'text', list: ['Consiglio di classe', 'Scrutinio', 'Collegio docenti', 'Programmazione', 'Verifica', 'Lezione', 'Colloqui', 'Uscita didattica', 'Altro'] },
        { k: 'classe', l: 'Classe', t: 'ref', to: 'classi' },
        { k: 'data', l: 'Data', t: 'date', req: 1, def: 'today' },
        { k: 'ora', l: 'Ora', t: 'time' },
        { k: 'luogo', l: 'Luogo', t: 'text' },
        { k: 'stato', l: 'Stato', t: 'select', opts: ['Da fare', 'Fatto'], def: 'Da fare', req: 1 },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => r.titolo, cols: ['tipo', 'classe', 'data', 'ora'],
      isDone: (r) => r.stato === 'Fatto',
      events: (r) => (r.data ? [{ date: r.data, time: r.ora, title: r.titolo + (r.classe ? ' – ' + lab('classi', r.classe) : ''), location: r.luogo, description: r.note }] : []),
      actions: [{ label: '✓ Fatto', show: (r) => r.stato !== 'Fatto', run: (r) => { r.stato = 'Fatto'; } }],
    },
    promemoria: {
      label: 'Promemoria', one: 'promemoria', order: { k: 'data', dir: 1 },
      fields: [
        { k: 'titolo', l: 'Cosa ricordare', t: 'text', req: 1 },
        { k: 'area', l: 'Area', t: 'select', opts: ['Personale', 'Campagna', 'Casa', 'Cascina', 'Casa e cascina', 'Ispezioni', 'Professione', 'Scuola'] },
        { k: 'data', l: 'Data', t: 'date' },
        { k: 'ora', l: 'Ora', t: 'time' },
        { k: 'priorita', l: 'Priorità', t: 'select', opts: ['Normale', 'Alta'], def: 'Normale', req: 1 },
        { k: 'stato', l: 'Stato', t: 'select', opts: ['Da fare', 'Fatto'], def: 'Da fare', req: 1 },
        { k: 'note', l: 'Note', t: 'textarea' }],
      title: (r) => (r.priorita === 'Alta' ? '❗ ' : '') + r.titolo, cols: ['area', 'data', 'ora'],
      isDone: (r) => r.stato === 'Fatto',
      events: (r) => (r.data ? [{ date: r.data, time: r.ora, title: r.titolo, description: r.note }] : []),
      actions: [{ label: '✓ Fatto', show: (r) => r.stato !== 'Fatto', run: (r) => { r.stato = 'Fatto'; } }],
    },
  };

  const MODS = [
    { id: 'oggi', label: 'Oggi', icon: '📅' },
    { id: 'campagna', label: 'Campagna', icon: '🌱', ents: ['schedaCampo', 'qcVista', 'qcControlli', 'tabRegCampo', 'tabFito', 'qcAzienda', 'qcAutocert', 'qcCampi', 'qcAsporti', 'qcProdotti', 'qcAcquisti', 'qcTrattamenti', 'qcFasi', 'qcSemine', 'qcOperazioni', 'trattamenti', 'concimazioni', 'raccolte', 'parcelle', 'magazzino'] },
    { id: 'casa', label: 'Casa', icon: '🏠', ents: ['manutenzioni', 'dispensa', 'spesaArt', 'prodotti'] },
    { id: 'cascina', label: 'Cascina', icon: '🍑', ents: ['vasi', 'mezzi', 'interventi'] },
    { id: 'ispezioni', label: 'Ispezioni', icon: '📋', ents: ['periodi', 'aziende', 'ispezioni', 'noteSpese'] },
    { id: 'professione', label: 'Professione', icon: '💼', ents: ['pratiche', 'clienti', 'fatture', 'versamenti'] },
    { id: 'scuola', label: 'Scuola', icon: '🎓', ents: ['calendario', 'impegni', 'classi', 'appunti', 'riunioni', 'verifiche', 'verbali', 'docAnnuali', 'docenti', 'cattedre', 'oreExtra'] },
    { id: 'figlie', label: 'Figlie', icon: '👧', ents: ['diario', 'figlie'] },
    { id: 'spese', label: 'Spese', icon: '💶', ents: ['movimenti', 'ricorrenti'] },
    { id: 'promemoria', label: 'Promemoria', icon: '🔔', ents: ['promemoria'] },
    { id: 'impostazioni', label: 'Impostazioni', icon: '⚙️' },
  ];

  /* ---------- Stato e persistenza ---------- */
  /* Il database cloud vuole id in formato UUID: gli id fissi del quaderno ("qc-campo-01") vengono convertiti
     in UUID stabili (stesso codice -> stesso UUID su ogni dispositivo, così non nascono duplicati). */
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function toUuid(s) {
    s = String(s); if (UUID_RE.test(s)) return s;
    let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762; const t = 'gestionale-agronomo:' + s;
    for (let i = 0; i < t.length; i++) { const k = t.charCodeAt(i); a = b ^ Math.imul(a ^ k, 597399067); b = c ^ Math.imul(b ^ k, 2869860233); c = d ^ Math.imul(c ^ k, 951274213); d = a ^ Math.imul(d ^ k, 2716044179); }
    a = Math.imul(c ^ (a >>> 18), 597399067); b = Math.imul(d ^ (b >>> 22), 2869860233); c = Math.imul(a ^ (c >>> 17), 951274213); d = Math.imul(b ^ (d >>> 19), 2716044179);
    const hx = [a ^ b ^ c ^ d, b ^ a, c ^ a, d ^ a].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
    return hx.slice(0, 8) + '-' + hx.slice(8, 12) + '-5' + hx.slice(13, 16) + '-' + '89ab'[parseInt(hx[16], 16) & 3] + hx.slice(17, 20) + '-' + hx.slice(20, 32);
  }
  let idMigrati = false;
  function normalize(o) {
    o = o && typeof o === 'object' ? o : {};
    o.version = 1;
    o.settings = Object.assign({ alarmDays: 1, alarmTime: '09:00', durationMin: 60, soglia: 85000, calFeed: false, contantiMese: 500, partenza: 'San Salvatore Monferrato' }, o.settings);
    o.data = o.data && typeof o.data === 'object' ? o.data : {};
    for (const c of (o.data.classi || [])) if (/^3[AB]$/.test(String(c.nome || '').toUpperCase().replace(/[^0-9A-Z]/g, '')) && /^\s*genio rurale\s*$/i.test(c.materia || '')) { c.materia = 'Genio Rurale, Industrie agrarie'; c.updated = new Date().toISOString(); }
    o.meta = Object.assign({ lastPull: '', lastPush: '', lastSync: '', feedHash: '', feedAt: '', deleted: [] }, o.meta);
    if (!Array.isArray(o.meta.deleted)) o.meta.deleted = [];
    const now = new Date().toISOString();
    for (const k of Object.keys(ENT)) {
      o.data[k] = Array.isArray(o.data[k]) ? o.data[k] : [];
      for (const r of o.data[k]) { if (!r.updated) r.updated = now; if (/^qc-/.test(String(r.id || ''))) { r.id = toUuid(r.id); r.updated = now; idMigrati = true; } }
    }
    // spese e ricorrenti ora si sincronizzano: una tantum le segno come "da inviare" (altrimenti restano fuori dal primo invio)
    if (!o.meta.spSync) { o.meta.spSync = 1; for (const k of ['movimenti', 'ricorrenti']) for (const r of o.data[k]) r.updated = now; }
    // studenti e valutazioni ora si sincronizzano: al primo invio li mando tutti (senza toccare le date di modifica)
    if (!o.meta.allMig) { o.meta.allMig = 1; o.meta.force = ['studenti', 'valutazioni', 'fatture', 'verbali', 'pagamenti', 'spesePratica', 'preventivi', 'denunce', 'noteSpese', 'versamenti', 'diario', 'figlie']; }
    // migrazione: trimestre (testo) -> periodo; stato "Eseguita" -> "Svolta"
    const byTri = {};
    for (const ek of ['piano', 'ispezioni']) for (const r of o.data[ek]) {
      if (r.periodo || !r.trimestre) continue;
      let pid = byTri[r.trimestre];
      if (!pid) {
        const q = L.quarterFromText(r.trimestre, 0), av = L.quarterStart(q), ch = L.quarterEnd(q);
        const ex = q && o.data.periodi.find((x) => x.avvio === av && x.chiusura === ch);
        if (ex) pid = ex.id; else { pid = uid(); o.data.periodi.push({ id: pid, anno: q ? q.y : new Date().getFullYear(), avvio: av, chiusura: ch, updated: now }); }
        byTri[r.trimestre] = pid;
      }
      r.periodo = pid; r.updated = now;
    }
    for (const r of o.data.ispezioni) if (r.stato === 'Eseguita') { r.stato = 'Svolta'; r.updated = now; }
    return o;
  }
  let db;
  try { db = normalize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { db = normalize({}); }
  /* più finestre/schede aperte (browser + app installata): ognuna ha i dati in memoria e salvando riscriveva tutto,
     cancellando quanto l'altra aveva appena inserito. Ora prima di scrivere si uniscono le modifiche (vince la più recente). */
  let lastRaw = localStorage.getItem(KEY);
  function mergeExternal(o) {
    const th = normalize(o), ts2 = (x) => Date.parse(x) || 0;
    const mine = new Map(db.meta.deleted.map((d) => [d.id, d]));
    for (const d of th.meta.deleted) { const m = mine.get(d.id); if (!m || ts2(d.updated) > ts2(m.updated)) { if (m) db.meta.deleted.splice(db.meta.deleted.indexOf(m), 1); db.meta.deleted.push(d); mine.set(d.id, d); } }
    for (const ek of Object.keys(ENT)) {
      const list = rows(ek), idx = new Map(list.map((r, i) => [r.id, i]));
      for (const r of th.data[ek] || []) { const t = mine.get(r.id); if (t && ts2(t.updated) >= ts2(r.updated)) continue; const i = idx.get(r.id);
        if (i === undefined) { list.push(r); idx.set(r.id, list.length - 1); } else if (ts2(r.updated) > ts2(list[i].updated)) list[i] = r; }
      db.data[ek] = list.filter((r) => { const t = mine.get(r.id); return !(t && ts2(t.updated) >= ts2(r.updated)); });
    }
    for (const k of Object.keys(th.settings || {})) if (!(k in db.settings)) db.settings[k] = th.settings[k];
  }
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue) return;
    try { mergeExternal(JSON.parse(e.newValue)); lastRaw = e.newValue; const a = document.activeElement; if (!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) route(); } catch (err) {}
  });
  function persist() { try { const cur = localStorage.getItem(KEY); if (cur && cur !== lastRaw) { try { mergeExternal(JSON.parse(cur)); } catch (e) {} } const raw = JSON.stringify(db); localStorage.setItem(KEY, raw); lastRaw = raw; SNAP.soon(); } catch (e) { toast('Salvataggio non riuscito (spazio pieno?). Esporta un backup.'); } }
  /* pratica «Da avviare»: appena si registra un'operazione (pagamento, spesa, denuncia, documento, contatto…) passa da sola a «In corso» */
  function avviaPratiche() {
    const t = Date.now() - 8000, recente = (x) => { const u = Date.parse(x.updated || ''); return u && u >= t; };
    for (const p of rows('pratiche')) { if (p.stato !== 'Da avviare') continue;
      if (PRAT_FIGLI.some((k) => rows(k).some((x) => x.pratica === p.id && recente(x)))) { p.stato = 'In corso'; p.updated = NOW(); } }
  }
  /* pratica con denunce apistiche: se la denuncia dell'anno ha la «Data aggiornamento», la pratica è fatta (Consegnata) */
  const apiFatta = (p) => { if (!p || ['Consegnata', 'Chiusa'].includes(p.stato)) return false; const d = rows('denunce').filter((x) => x.pratica === p.id), a = d.filter((x) => String(x.anno || '') === String(p.anno || '')), l = a.length ? a : d; return l.length > 0 && l.every((x) => x.dataAgg); };
  function chiudiApistiche(tutte) {
    const t = Date.now() - 8000, recente = (x) => { const u = Date.parse(x.updated || ''); return u && u >= t; }; let n = 0;
    for (const p of rows('pratiche')) if (apiFatta(p) && (tutte || rows('denunce').some((d) => d.pratica === p.id && recente(d)))) { p.stato = 'Consegnata'; p.updated = NOW(); n++; }
    return n;
  }
  /* denuncia segnata «Pagato» → registra da solo il pagamento nella pratica (collegato alla denuncia); se torna «No» lo toglie */
  function pagamentiDenunce() {
    const t = Date.now() - 8000, recente = (x) => { const u = Date.parse(x.updated || ''); return u && u >= t; };
    for (const d of rows('denunce')) { if (!d.pratica || !recente(d)) continue;
      const lk = rows('pagamenti').find((x) => x.denuncia === d.id);
      if (d.pagato && (+d.importo || 0) > 0) {
        const data = d.dataPag || L.today();
        if (lk) { lk.importo = +d.importo; lk.data = data; lk.updated = NOW(); }
        else { const n = { id: uid(), pratica: d.pratica, denuncia: d.id, data, tipo: 'Pagamento parziale', importo: +d.importo, nota: 'Denuncia ' + (d.anno || ''), updated: NOW() }; rows('pagamenti').push(n);
          const p = rows('pratiche').find((x) => x.id === d.pratica); if (p && pratEco(p).residuo <= 0.004) n.tipo = 'Saldo'; }
      } else if (!d.pagato && lk) { tombstone('pagamenti', lk.id); db.data.pagamenti = rows('pagamenti').filter((x) => x.id !== lk.id); }
    }
  }
  function datiConsegna() { for (const p of rows('pratiche')) { if (p.stato === 'Consegnata' && !p.dataConsegna) { p.dataConsegna = L.today(); p.updated = NOW(); } } }
  function save() { pagamentiDenunce(); avviaPratiche(); chiudiApistiche(); datiConsegna(); persist(); scheduleSync(); }
  /* registro locale delle cancellazioni (ultime 60): serve a capire chi/che cosa ha eliminato un elemento */
  function logDel(ek, id, origine, rec) { try { const l = db.meta.delLog = db.meta.delLog || []; const r = rec || (db.data[ek] || []).find((x) => x.id === id); let t = ''; try { t = r && ENT[ek] && ENT[ek].title ? ENT[ek].title(r) : ''; } catch (e) {} l.unshift({ t: new Date().toISOString(), ek, id, titolo: String(t || '').slice(0, 60), origine }); if (l.length > 60) l.length = 60; } catch (e) {} }
  function tombstone(ek, id) { logDel(ek, id, 'cancellato qui'); if (synced(ek)) db.meta.deleted.push({ id, entity: ek, updated: new Date().toISOString() }); }
  const rows = (ek) => db.data[ek];
  const byId = (ek, id) => rows(ek).find((r) => r.id === id);
  const sum = (list, k) => list.reduce((a, r) => a + (+r[k] || 0), 0);
  const fieldOf = (ent, k) => ent.fields.find((f) => f.k === k);
  const year = () => String(new Date().getFullYear());

  /* ---------- Eventi (scadenze) ---------- */
  function eventsOf(ek, r) {
    const ent = ENT[ek]; if (!ent.events) return [];
    return ent.events(r).filter((e) => e.date).map((e, i) => Object.assign({}, e, {
      uid: ek + '-' + r.id + '-' + i + '@gestionale-agronomo', entKey: ek, id: r.id, done: e.done !== undefined ? e.done : !!(ent.isDone && ent.isDone(r)),
    }));
  }
  function allEvents() { return Object.keys(ENT).flatMap((ek) => rows(ek).flatMap((r) => eventsOf(ek, r))); }
  const cmpEv = (a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''));
  const icsOpts = () => ({ alarmDays: db.settings.alarmDays, alarmTime: db.settings.alarmTime, durationMin: db.settings.durationMin });

  async function deliver(text, name, mime, direct) {
    const file = new File([text], name, { type: mime });
    if (!direct && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file);
    const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  const exportICS = (events, name) => {
    if (!events.length) return toast('Nessuna scadenza da esportare');
    deliver(L.buildICS(events, icsOpts()), name, 'text/calendar');
  };

  /* ---------- Visualizzazione valori ---------- */
  function disp(f, v) {
    if (v == null || v === '') return '';
    if (f.t === 'date') return L.fmtDate(v);
    if (f.t === 'ref') return lab(f.to, v);
    if (f.t === 'checkbox') return v ? 'Sì' : '';
    if (f.t === 'parts') return Array.isArray(v) ? v.map((p) => p.name + ' ' + p.max).join(', ') : '';
    if (f.t === 'number') return f.fmt === 'eur' ? L.eur(v) : L.num(v);
    return String(v);
  }
  function relBadge(date) {
    const d = L.diffDays(L.today(), date);
    if (d < 0) return h('span', { class: 'badge late' }, 'Scaduto da ' + -d + ' gg');
    if (d === 0) return h('span', { class: 'badge late' }, 'Oggi');
    return h('span', { class: 'badge' }, d === 1 ? 'Domani' : 'Tra ' + d + ' gg');
  }

  /* ---------- Form ---------- */
  /* Calcoli del trattamento (come nel registro ufficiale): volume = acqua/ha x superficie; quantità = dose/ha x superficie; dose/hl = dose/ha ÷ acqua/ha */
  function trattLive(I, ev, rec) {
    const num = (k) => (I[k].value === '' || isNaN(+I[k].value) ? null : +I[k].value);
    const set = (k, v, d) => { const f = Math.pow(10, d || 2); I[k].value = v == null || !isFinite(v) ? '' : String(Math.round(v * f) / f); };
    const hint = (k, t) => { const sm = I[k].closest('.fld') && I[k].closest('.fld').querySelector('small'); if (sm) sm.textContent = t || ''; };
    const nome = ev && ev.target && ev.target.name, prod = rows('qcProdotti').find((p) => p.nome === I.prodotto.value.trim()), campo = rows('qcCampi').find((c) => c.idc === I.campo.value.trim());
    const dpiAgg = () => {
      const fr = FITOREG[I.avversita.value];
      const col = window.DPI && campo ? DPI.colturaDi(campo.coltura) : null;
      if (col && (nome === 'campo' || !ev)) { /* avversità della coltura del campo in cima all'elenco */
        const sel = I.avversita, g = [...sel.querySelectorAll('optgroup')].find((o) => o.label === col);
        if (g) { g.label = '★ ' + col + ' (disciplinare)'; const primo = sel.querySelector('optgroup'); if (primo !== g) sel.insertBefore(g, primo); }
      }
      const dpiTxt = col && !fr ? DPI.aiuto(col, I.avversita.value) : '';
      const dpiSa = col && !fr && prod && prod.sostanza && dpiTxt ? DPI.controlla({ campi: [{ idc: campo.idc, coltura: campo.coltura }], prodotti: [prod], trattamenti: [{ id: 'x', campo: campo.idc, data: I.data.value || L.today(), avversita: I.avversita.value, prodotto: prod.nome, fase: I.fase.value }] }).filter((x) => x.f !== 'avversita' && !/°/.test(x.msg)) : [];
      hint('avversita', dpiTxt ? dpiTxt + (dpiSa.length ? '  ⚠ ' + dpiSa[0].msg.replace(/ \(ammesse:.*$/, '') : '') : (fr ? 'Fitoregolatore: sostanza attiva ammessa dal DPI 2026 → ' + fr.sa + (prod && prod.sostanza && !fr.re.test(prod.sostanza) ? '  ⚠ la sostanza attiva del prodotto (' + prod.sostanza + ') non risulta tra quelle ammesse' : '') : ''));
    };
    ['doseHl', 'volume', 'quantita'].forEach((k) => { I[k].readOnly = true; I[k].classList.add('calc'); });
    if (nome === 'ha' || nome === 'doseHa' || nome === 'hlHa' || nome === 'carenza') I[nome].dataset.toccato = '1';
    if (!ev) { /* apertura: record già esistenti -> ricavo acqua/ha e superficie dai valori salvati */
      if (num('hlHa') == null && num('doseHa') && num('doseHl')) set('hlHa', num('doseHa') / num('doseHl'));
      if (num('ha') == null && num('volume') && num('hlHa')) set('ha', num('volume') / num('hlHa'), 3);
      if (num('ha') == null && campo && !I.doseHa.value) set('ha', campo.ha);
      if (num('hlHa') == null) { const u = rows('qcTrattamenti').filter((t) => +t.hlHa > 0).sort((a, b) => (b.data || '').localeCompare(a.data || ''))[0]; set('hlHa', u ? u.hlHa : 10); }
      ['ha', 'hlHa', 'doseHa', 'carenza'].forEach((k) => { if (I[k].value !== '') I[k].dataset.toccato = '1'; });
      if (rec && rec.updated) { /* record esistente: non ricalcolo nulla finché non modifichi qualcosa */
        const c0 = campo; hint('ha', c0 ? 'Campo ' + c0.idc + ': ' + c0.ha + ' ha' : ''); dpiAgg(); return;
      }
    }
    if (nome === 'campo' && campo && !I.ha.dataset.toccato) set('ha', campo.ha);
    /* dose proposta: etichetta (ad ettaro, oppure per hl x acqua/ha), altrimenti l'ultima usata */
    if ((nome === 'prodotto' || nome === 'hlHa' || !ev) && prod && !I.doseHa.dataset.toccato) {
      const hl = num('hlHa'), ult = rows('qcTrattamenti').filter((t) => t.prodotto === prod.nome && +t.doseHa > 0).sort((a, b) => (b.data || '').localeCompare(a.data || ''))[0];
      if (+prod.doseHaEt > 0) { set('doseHa', +prod.doseHaEt); hint('doseHa', 'Da etichetta: ' + prod.doseHaEt + ' kg-l/ha'); }
      else if (+prod.doseHlEt > 0 && hl) { set('doseHa', +prod.doseHlEt * hl); hint('doseHa', 'Da etichetta: ' + prod.doseHlEt + ' kg-l/hl × ' + hl + ' hl/ha'); }
      else if (ult) { set('doseHa', +ult.doseHa); hint('doseHa', 'Ultima dose usata con questo prodotto (indica la dose di etichetta nel prodotto)'); }
    }
    if (nome === 'prodotto' && prod && +prod.carenza > 0 && !I.carenza.dataset.toccato) set('carenza', +prod.carenza);
    const fr = FITOREG[I.avversita.value];
    dpiAgg();
    const ha = num('ha'), hl = num('hlHa'), dose = num('doseHa');
    hint('ha', campo ? 'Campo ' + campo.idc + ': ' + campo.ha + ' ha' : '');
    hint('hlHa', hl ? 'Volume miscela = ' + hl + ' hl × superficie' : '');
    if (dose != null && hl) set('doseHl', dose / hl); else if (dose == null || !hl) { if (ev) set('doseHl', null); }
    if (ha != null && hl != null) set('volume', ha * hl); else if (ev) set('volume', null);
    if (ha != null && dose != null) set('quantita', dose * ha); else if (ev) set('quantita', null);
  }
  /* schermi larghi: le schede si aprono in un pannello a fianco (la lista resta visibile); su telefono restano finestre a tutto schermo */
  (() => {
    const dlg = document.getElementById('dlg'); if (!dlg || dlg._side) return; dlg._side = 1;
    const modal = dlg.showModal.bind(dlg), larga = () => window.matchMedia('(min-width: 1000px)').matches;
    dlg.showModal = () => {
      if (dlg.open) return;
      if (larga()) { dlg.classList.add('side'); document.body.classList.add('has-side'); dlg.show(); dlg.scrollTop = 0; } else { dlg.classList.remove('side'); modal(); }
    };
    dlg.addEventListener('close', () => { dlg.classList.remove('side'); document.body.classList.remove('has-side'); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dlg.open && dlg.classList.contains('side')) dlg.close(); });
  })();
  function openForm(ek, rec, preset) {
    const ent = ENT[ek]; const isNew = !rec;
    const r = rec ? Object.assign({}, rec) : Object.assign({ id: uid() }, preset);
    if (ek === 'ispezioni' && rec && daFissare(rec)) r.data = ''; // 31/12 = solo termine del periodo, non una data fissata
    if (isNew) for (const f of ent.fields) if (r[f.k] == null && f.def != null) r[f.k] = f.def === 'today' ? L.today() : f.def === 'annoScol' ? annoScol() : f.def;
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const inputs = {}, quickBox = {};
    const D = ent.dlg || null, wrap = {};
    const form = h('form', { class: 'dlg-in' + (D ? ' dlg-c' : ''), method: 'dialog' }, h('h2', {}, D ? (isNew ? 'Nuovo ' : 'Modifica ') + D.name(r) : (isNew ? 'Nuovo: ' : 'Modifica: ') + ent.one),
      D && r.pratica && byId('pratiche', r.pratica) ? h('p', { class: 'dlg-ctx' }, '📁 ' + ENT.pratiche.title(byId('pratiche', r.pratica))) : null,
      ent.fields.some((f) => f.k === 'azienda' && f.to === 'aziende') && r.azienda && byId('aziende', r.azienda) ? (() => { const a = byId('aziende', r.azienda); return h('p', { class: 'dlg-ctx' }, '🏢 ' + ENT.aziende.title(a) + (a.codice ? ' · cod. ' + a.codice : '') + (a.comune ? ' · ' + a.comune : '')); })() : null);
    for (const f of ent.fields) {
      let el;
      const val = r[f.k];
      if (f.t === 'textarea') { el = h('textarea', { name: f.k }); el.value = val || ''; }
      else if (f.t === 'select' && f.groupsFn) {
        const gs = f.groupsFn(), known = new Set(gs.flatMap((g) => g[1])), usati = [...new Set(rows(ek).map((x) => String(x[f.k] || '').trim()).filter(Boolean))].filter((u) => !known.has(u));
        if (val && !known.has(val) && !usati.includes(val)) usati.push(val);
        el = h('select', { name: f.k }, h('option', { value: '' }, '—'), usati.length > 0 && h('optgroup', { label: 'Già usati' }, usati.map((o) => h('option', { value: o }, o))), gs.map(([g, items]) => h('optgroup', { label: g }, items.map((o) => h('option', { value: o }, o)))));
        el.value = val != null ? val : '';
      }
      else if (f.t === 'select') {
        el = h('select', { name: f.k }, !f.req && h('option', { value: '' }, '—'), f.opts.map((o) => h('option', { value: o }, o)));
        el.value = val != null ? val : (f.req ? f.opts[0] : '');
      } else if (f.t === 'ref') {
        const opts = rows(f.to).slice().sort((a, b) => ENT[f.to].title(a).localeCompare(ENT[f.to].title(b), 'it'));
        el = h('select', { name: f.k }, h('option', { value: '' }, opts.length ? (f.emptyLabel || '—') : '(prima crea: ' + ENT[f.to].label.toLowerCase() + ')'),
          opts.map((o) => h('option', { value: o.id }, ENT[f.to].title(o))));
        el.value = val || '';
        const qn = ENT[f.to].quickNew;
        if (qn) {
          const box = h('div', { class: 'quick-new' }), fieldsQ = qn.map((k) => { const ff = ENT[f.to].fields.find((x) => x.k === k); return [k, h('input', { type: ff.t === 'tel' ? 'tel' : 'text', placeholder: ff.l, 'aria-label': ff.l })]; });
          const add = btn('Aggiungi', () => { const rec = { id: uid() }; let any = 0; for (const [k, inp] of fieldsQ) { const v = inp.value.trim(); if (v) { rec[k] = v; any = 1; } } if (!any) { fieldsQ[0][1].focus(); return; } rec.updated = NOW(); rows(f.to).push(rec); save();
            el.append(h('option', { value: rec.id }, ENT[f.to].title(rec))); el.value = rec.id; el.dispatchEvent(new Event('change', { bubbles: true })); box.hidden = true; opener.hidden = false; toast('Aggiunto: ' + ENT[f.to].title(rec)); }, 'pri sm');
          const opener = btn('＋ Nuovo ' + ENT[f.to].one, () => { box.hidden = false; opener.hidden = true; fieldsQ[0][1].focus(); }, 'sm');
          box.hidden = true; box.append(...fieldsQ.map((x) => x[1]), add, btn('Annulla', () => { box.hidden = true; opener.hidden = false; }, 'sm'));
          quickBox[f.k] = h('div', {}, opener, box);
        }
      } else if (f.t === 'parts') {
        const parts = (Array.isArray(val) && val.length ? val : defParts()).map((p) => Object.assign({}, p));
        el = h('div', { class: 'parts' }); el.partsData = parts;
        const draw = () => el.replaceChildren(...parts.map((p, i) => h('div', { class: 'part' },
          h('input', { type: 'text', value: p.name, 'aria-label': 'Nome parte', oninput: (e) => { p.name = e.target.value; } }),
          h('input', { type: 'number', step: '0.25', min: '0', value: p.max, 'aria-label': 'Punti massimi', oninput: (e) => { p.max = parseFloat(e.target.value.replace(',', '.')) || 0; } }),
          btn('✕', () => { if (parts.length > 1) { parts.splice(i, 1); draw(); } }))),
        btn('+ Aggiungi parte', () => { parts.push({ id: uid(), name: 'Parte ' + (parts.length + 1), max: 5 }); draw(); }));
        draw();
      } else if (f.t === 'pedaggi') {
        const voci = vociOf(r, f.k, f.k + 'Voci').map((x) => Object.assign({}, x));
        el = pedaggiBox(voci, () => {}, f.l.replace(/ \(€\)/, ''));
      } else if (f.t === 'spese') {
        el = speseBox((Array.isArray(val) ? val : []).map((x) => Object.assign({}, x)));
      } else if (f.t === 'doc') {
        el = h('div', { class: 'docf' }); const st = el.docState = { meta: val && val.name ? val : '', file: null };
        const inp = h('input', { type: 'file', accept: 'application/pdf,image/*', hidden: true, onchange: () => { const fl = inp.files[0]; if (!fl) return; if (fl.size > 15 * 1024 * 1024) { inp.value = ''; return toast('File troppo grande (max 15 MB)'); } st.file = fl; st.meta = { name: fl.name, size: fl.size, type: fl.type }; drawD(); } });
        const drawD = () => el.replaceChildren(inp, st.meta ? h('div', { class: 'docf-i' }, h('span', { class: 't' }, '📎 ' + st.meta.name, h('small', {}, ' ' + Math.max(1, Math.round((st.meta.size || 0) / 1024)) + ' KB')),
          !st.file ? btn('Apri', () => openDoc(r.id + ':' + f.k, st.meta), '') : null, btn('Sostituisci', () => inp.click(), ''), btn('✕', () => { st.meta = ''; st.file = null; st.del = true; drawD(); }, '')) : h('div', { class: 'docf-i' }, btn('📎 Allega PDF o foto', () => inp.click(), ''), h('small', {}, 'Resta salvato su questo dispositivo')));
        drawD();
      } else if (f.t === 'checkbox') { el = h('input', { type: 'checkbox', name: f.k }); el.checked = !!val; }
      else {
        el = h('input', { type: f.t === 'number' ? 'number' : f.t, name: f.k, step: f.step, inputmode: f.t === 'number' ? 'decimal' : null, autocomplete: 'off' });
        el.value = val != null ? val : '';
        let list = f.list || (f.listFn && f.listFn());
        if (f.learn) list = [...(list || []), ...learnedOf(ek, f.k), ...rows(ek).map((x) => (x[f.k] || '').trim()).filter(Boolean)];
        if (list && list.length) {
          const id = 'dl-' + f.k; el.setAttribute('list', id);
          form.append(h('datalist', { id }, [...new Set(list)].map((o) => h('option', { value: o }))));
        }
      }
      inputs[f.k] = el;
      if (f.onPick) { const go = () => f.onPick(el.value, inputs); el.addEventListener('change', go); el.addEventListener('input', () => { if (el.value && asReg(el.value)) go(); }); }
      if (D && D.skip && D.skip.includes(f.k)) { el.hidden = true; form.append(el); continue; }
      if (D && D.hide && D.hide.includes(f.k) && r[f.k]) { el.hidden = true; form.append(el); continue; }
      let ctl = el;
      if (D && D.chips && D.chips.includes(f.k) && f.t === 'select') {
        el.hidden = true; const box = h('div', { class: 'chips dlg-chips' }), drawC = () => box.replaceChildren(...f.opts.map((o) => h('button', { type: 'button', class: 'chip' + (el.value === o ? ' on' : ''), onclick: () => { el.value = el.value === o && !f.req ? '' : o; drawC(); } }, o)));
        drawC(); ctl = h('div', {}, el, box);
      } else if (f.fmt === 'eur') ctl = h('div', { class: 'money' }, h('span', {}, '€'), el);
      else if (f.t === 'checkbox') ctl = h('label', { class: 'api-sw' }, el, h('span', {}, f.l));
      const fl = h('div', { class: 'fld' + (f.t === 'checkbox' ? ' chk' : '') }, f.t === 'checkbox' ? null : h('label', { for: 'f-' + f.k }, f.l + (f.req ? ' *' : '')), (el.id = 'f-' + f.k, ctl), f.hint ? h('small', {}, f.hint) : null, quickBox[f.k] || null);
      wrap[f.k] = fl; form.append(fl);
    }
    if (ent.live) { const run = (e) => ent.live(inputs, e, r); form.addEventListener('input', run); form.addEventListener('change', run); setTimeout(() => ent.live(inputs, null, r), 0); }
    if (D && D.rows) for (const pair of D.rows) { const ws = pair.map((k) => wrap[k]).filter(Boolean); if (ws.length === 2) { const row = h('div', { class: 'fld-row' }); ws[0].before(row); row.append(...ws); } }
    if (D && D.sections) for (const k of Object.keys(D.sections)) { const w = wrap[k]; if (!w) continue; const t = w.parentElement && w.parentElement.classList.contains('fld-row') ? w.parentElement : w; t.before(h('h4', { class: 'dlg-sec' }, D.sections[k])); }
    dlg.classList.toggle('wide', !!(D && D.wide));
    const close = () => dlg.close();
    form.append(h('div', { class: 'dlg-btns' },
      !isNew && h('button', { type: 'button', class: 'del', onclick: () => {
        if (!confirm(ent.deleteWarn || 'Eliminare questo elemento?')) return;
        if (ent.onDelete) ent.onDelete(r); tombstone(ek, r.id); db.data[ek] = rows(ek).filter((x) => x.id !== r.id); save(); close(); route(); toast('Eliminato'); if (ek === 'verifiche') gAuto();
      } }, 'Elimina'),
      h('button', { type: 'button', onclick: close }, 'Annulla'),
      h('button', { type: 'submit', class: 'pri' }, 'Salva')));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      for (const f of ent.fields) {
        const el = inputs[f.k];
        if (f.t === 'doc') { r[f.k] = el.docState.meta || ''; continue; }
        if (f.t === 'spese') { const vv = el.speseVoci.filter((x) => +x.v || (x.t || '').trim()); r[f.k] = vv; r.speseTot = vv.length ? el.speseTot() : ''; continue; }
        if (f.t === 'pedaggi') { const vv = el.pedVoci.filter((x) => +x.v); r[f.k + 'Voci'] = vv; r[f.k] = vv.length ? el.pedTot() : ''; continue; }
        let v = f.t === 'checkbox' ? el.checked : f.t === 'parts' ? el.partsData.map((p) => ({ id: p.id, name: String(p.name).trim() || 'Parte', max: Number(p.max) || 0 })) : el.value.trim();
        if (f.t === 'number') v = v === '' ? '' : Number(v);
        if (f.req && (v === '' || v == null)) { el.focus(); return toast('Compila: ' + f.l); }
        r[f.k] = v; if (f.learn && v) learn(ek, f.k, v);
      }
      r.updated = new Date().toISOString();
      const altri = r._altri; delete r._altri;
      const i = rows(ek).findIndex((x) => x.id === r.id);
      if (i >= 0) rows(ek)[i] = r; else rows(ek).push(r);
      if (ek === 'qcTrattamenti' && isNew && altri && altri.length) { /* stesso trattamento su più campi: copie con superficie e quantità del singolo campo */
        const rd = (x) => Math.round(x * 1000) / 1000;
        for (const idc of altri) { const c = rows('qcCampi').find((x) => x.idc === idc), ha = c && +c.ha ? +c.ha : r.ha, n = Object.assign({}, r, { id: uid(), campo: idc, ha });
          if (+r.hlHa && ha) n.volume = rd(+r.hlHa * ha); if (+r.doseHa && ha) n.quantita = rd(+r.doseHa * ha); rows(ek).push(n); }
        save(); close(); route(); toast('Trattamento inserito su ' + (altri.length + 1) + ' campi'); return;
      }
      save(); close(); route(); toast('Salvato'); if (ek === 'verifiche') gAuto();
      for (const f of ent.fields) if (f.t === 'doc') {
        const st = inputs[f.k].docState, key = r.id + ':' + f.k;
        if (st.file) { FILES.put(key, st.file).then(() => { try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { /* niente */ } }).catch(() => toast('Non sono riuscito ad archiviare il file su questo dispositivo')); }
        else if (st.del) FILES.del(key);
      }
    });
    dlg.append(form); dlg.showModal();
    if (D && D.focus && inputs[D.focus] && isNew) setTimeout(() => { try { inputs[D.focus].focus(); } catch (e) { /* niente */ } }, 30);
  }

  function showText(title, text, note) {
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const ta = h('textarea', { readonly: true, style: 'min-height:220px' }); ta.value = text;
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, title), ta,
      h('p', { class: 'note' }, note || 'Incolla nell\'app Promemoria: di norma crea una voce per ogni riga.'),
      h('div', { class: 'dlg-btns' },
        h('button', { type: 'button', onclick: () => dlg.close() }, 'Chiudi'),
        h('button', { type: 'button', class: 'pri', onclick: async () => {
          try { await navigator.clipboard.writeText(text); toast('Copiato'); } catch (e) { ta.select(); toast('Seleziona e copia'); }
        } }, 'Copia'))));
    dlg.showModal();
  }

  /* ---------- Ispezioni: Modello 22, periodi e schede azienda ---------- */
  const r2 = (x) => Math.round(x * 100) / 100;
  /* Menu a tendina «Pedaggi»: più voci autostradali (tratta + importo) con somma automatica */
  /* Luoghi di default della nota spese: partenza = Impostazioni (San Salvatore Monferrato), arrivo = sede dell'azienda in archivio */
  const fmt2 = (n) => (n === '' || n == null || isNaN(+n) ? '' : new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(+n));
  const parseIt = (t) => { t = String(t).trim().replace(/\s|€/g, ''); if (t === '') return ''; t = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t; const v = Number(t); return isFinite(v) ? v : ''; };
  /* casella numerica con sempre 2 decimali alla virgola (104,00) */
  const decIn = (get, set, label, cls, noLive) => { const el = h('input', { type: 'text', inputmode: 'decimal', class: cls || 'score', 'aria-label': label, value: fmt2(get()), onfocus: () => el.select(), oninput: () => { if (!noLive) set(parseIt(el.value)); }, onchange: () => { const v = parseIt(el.value); set(v); el.value = fmt2(get()); } }); return el; };
  const PART_DEF = 'San Salvatore Monferrato';
  const partDef = () => db.settings.partenza || PART_DEF;
  const sedeAz = (a) => { if (!a) return ''; const u = (a.ubicazione || '').trim(), c = (a.comune || '').trim(); return u && c && !u.toLowerCase().includes(c.toLowerCase()) ? u + ', ' + c : (u || c); };
  /* Suggerimento km e pedaggio: percorso stradale da OpenStreetMap (OSRM); il pedaggio è una STIMA (km su tratti a pedaggio × tariffa media) */
  const TARIFFA_AUT = 0.085;
  const geoCache = {};
  const geocode = async (q) => {
    if (geoCache[q]) return geoCache[q];
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=it&q=' + encodeURIComponent(q + ', Italia'));
    const j = await r.json(); if (!j.length) throw new Error('Luogo non trovato: ' + q);
    return (geoCache[q] = { lat: j[0].lat, lon: j[0].lon });
  };
  const suggerisciPercorso = async (x, a, dopo) => {
    const da = (x.partenza || partDef()).trim(), verso = (x.destinazione || sedeAz(a)).trim();
    if (!da || !verso) return toast('Indica partenza e arrivo');
    toast('Calcolo il percorso…');
    try {
      const [p, q] = await Promise.all([geocode(da), geocode(verso)]);
      const r = await fetch('https://router.project-osrm.org/route/v1/driving/' + p.lon + ',' + p.lat + ';' + q.lon + ',' + q.lat + '?overview=false&steps=true');
      const j = await r.json(); if (!j.routes || !j.routes[0]) throw new Error('Percorso non trovato');
      let m = 0, mt = 0;
      for (const leg of j.routes[0].legs) for (const st of leg.steps) { const cl = [].concat(...(st.intersections || []).map((i) => i.classes || [])); if (cl.includes('toll')) m += st.distance; if (cl.includes('motorway')) mt += st.distance; }
      const km1 = Math.round(j.routes[0].distance / 1000), aut1 = r2(((m || mt) / 1000) * TARIFFA_AUT);
      const km = km1 * 2, aut = r2(aut1 * 2);
      if (!confirm('Percorso ' + da + ' → ' + verso + '\nAndata ' + km1 + ' km · andata+ritorno ' + km + ' km\nPedaggio stimato andata+ritorno ≈ ' + L.eur(aut) + ' (andata ' + L.eur(aut1) + ')\n\nStima indicativa: controlla con le ricevute.\nInserire km e autostrada (andata+ritorno)?')) return;
      x.partenza = da; x.destinazione = verso; x.km = km; x.altreSpese = aut || ''; x.altreSpeseVoci = aut ? [{ v: aut }] : []; x.updated = NOW(); save(); dopo();
    } catch (e) { toast('Non riesco a calcolare ora: ' + (e.message || 'rete assente')); }
  };
  /* voci pedaggi coerenti con il totale salvato: se il totale è stato cambiato altrove (es. dalla scheda ispezione) riparte da quello */
  const vociOf = (x, k, vk) => { const a = Array.isArray(x[vk]) ? x[vk].filter((i) => i && i.v !== '' && i.v != null) : []; const t = r2(a.reduce((q, i) => q + (+i.v || 0), 0)), cur = r2(+x[k] || 0); return (a.length && t === cur) ? a : (cur > 0 ? [{ v: cur }] : []); };
  /* Elenco spese (descrizione + importo) con totale, sempre aperto */
  const speseBox = (voci) => {
    const tot = () => r2(voci.reduce((q, i) => q + (+i.v || 0), 0));
    const box = h('div', { class: 'spl' }), tt = h('b', { class: 'spl-t' });
    const head = () => { tt.textContent = 'Totale ' + L.eur(tot()); };
    const draw = () => {
      box.replaceChildren(...voci.map((v, i) => h('div', { class: 'spl-r' },
        h('input', { type: 'text', placeholder: 'Spesa (es. visita, farmacia, scuola)', value: v.t || '', 'aria-label': 'Descrizione spesa', oninput: (e) => { v.t = e.target.value; } }),
        h('input', { type: 'text', inputmode: 'decimal', placeholder: '€', value: v.v === '' || v.v == null ? '' : String(v.v).replace('.', ','), 'aria-label': 'Importo', onfocus: (e) => e.target.select(), oninput: (e) => { v.v = parseIt(e.target.value); head(); }, onchange: (e) => { e.target.value = fmt2(v.v); } }),
        h('button', { type: 'button', class: 'ped-x', 'aria-label': 'Togli', onclick: () => { voci.splice(i, 1); draw(); } }, '✕'))),
        h('div', { class: 'spl-f' }, h('button', { type: 'button', class: 'ped-p', onclick: () => { voci.push({ t: '', v: '' }); draw(); setTimeout(() => { const rr = box.querySelectorAll('.spl-r'); if (rr.length) rr[rr.length - 1].querySelector('input').focus(); }, 0); } }, '＋ Spesa'), tt));
      head();
    };
    draw(); box.speseVoci = voci; box.speseTot = tot; return box;
  };
  /* Auto usata + contachilometri partenza/ritorno: i km percorsi = ritorno − partenza (stessi campi del modulo ispezione) */
  const MEZZI = ['Jeep', 'Nissan', 'Honda'];
  const mezzoBox = (x, after) => {
    const det = h('details', { class: 'ped mz' }), sum = h('summary', {}), dif = h('b', { class: 'ped-t' });
    const ok = (v) => v !== '' && v != null;
    const calc = () => (ok(x.kmIni) && ok(x.kmFin) && +x.kmFin >= +x.kmIni ? r2(+x.kmFin - +x.kmIni) : null);
    const head = () => { const d = calc(); sum.textContent = '🚗 ' + (x.mezzo || 'Auto'); dif.textContent = d != null ? 'Km percorsi: ' + fmt2(d) + ' (ritorno − partenza)' : (ok(x.kmIni) && ok(x.kmFin) ? 'Il ritorno è minore della partenza' : 'Inserisci i due contachilometri'); };
    const apply = () => { const d = calc(); x.updated = NOW(); if (d != null) x.km = d; save(); head(); after(); };
    const sel = h('select', { 'aria-label': 'Auto utilizzata', onchange: (e) => { x.mezzo = e.target.value; x.updated = NOW(); save(); head(); } }, h('option', { value: '' }, '— auto —'), MEZZI.map((m) => h('option', { value: m }, m)));
    sel.value = x.mezzo || '';
    det.append(sum, h('div', { class: 'ped-b mz-b' },
      h('label', {}, h('small', {}, 'Auto'), sel),
      h('label', {}, h('small', {}, 'Km andata (contakm partenza)'), decIn(() => x.kmIni, (v) => { x.kmIni = v; apply(); }, 'Contachilometri partenza', '')),
      h('label', {}, h('small', {}, 'Km ritorno (contakm ritorno)'), decIn(() => x.kmFin, (v) => { x.kmFin = v; apply(); }, 'Contachilometri ritorno', '')),
      dif));
    head(); return det;
  };
  const pedaggiBox = (voci, onChange, titolo) => {
    const tot = () => r2(voci.reduce((s, v) => s + (+v.v || 0), 0));
    const det = h('details', { class: 'ped' }), sum = h('summary', {}), body = h('div', { class: 'ped-b' }), tt = h('b', { class: 'ped-t' });
    const head = () => { sum.textContent = '🛣 ' + (titolo || 'Autostrada') + ' ' + L.eur(tot()); tt.textContent = '= ' + L.eur(tot()); };
    const draw = () => {
      body.replaceChildren(...voci.map((v, i) => h('span', { class: 'ped-r' },
        h('input', { type: 'text', inputmode: 'decimal', placeholder: '€', value: v.v === '' || v.v == null ? '' : String(v.v).replace('.', ','), 'aria-label': 'Importo pedaggio', onfocus: (e) => e.target.select(), oninput: (e) => { v.v = parseIt(e.target.value); head(); onChange(tot(), voci); }, onchange: (e) => { e.target.value = fmt2(v.v); } }),
        h('button', { type: 'button', class: 'ped-x', 'aria-label': 'Togli', onclick: () => { voci.splice(i, 1); draw(); head(); onChange(tot(), voci); } }, '✕'))),
        h('button', { type: 'button', class: 'ped-p', onclick: () => { voci.push({ v: '' }); draw(); head(); setTimeout(() => { const ii = body.querySelectorAll('input'); if (ii.length) ii[ii.length - 1].focus(); }, 0); } }, '＋'), tt);
    };
    det.append(sum, body); draw(); head();
    det.pedTot = tot; det.pedVoci = voci;
    return det;
  };
  const azOf = (id) => byId('aziende', id) || {};
  const curQuarter = () => { const d = new Date(); return { n: Math.floor(d.getMonth() / 3) + 1, y: d.getFullYear() }; };
  function importoOf(i) {
    const c = parseFloat(i.compenso); if (isFinite(c)) return c;
    if (L.TARIFFE[i.complessita] != null) return L.TARIFFE[i.complessita];
    const a = parseFloat(azOf(i.azienda).importo); return isFinite(a) ? a : 0;
  }
  function ispCalc(i) {
    const kmT = (+i.km || 0) + (+i.kmExtra || 0), rimb = r2(kmT * L.KM_EURO), aut = +i.altreSpese || 0, somma = r2(rimb + aut), imp = importoOf(i);
    return { kmT, rimb, aut, somma, imp, tot: r2(somma + imp) };
  }
  // un'ispezione Chiusa con data fuori dal periodo non appartiene a quel periodo
  const inPer = (i, p) => i.periodo === p.id && !(i.stato === 'Chiusa' && i.data && p.avvio && p.chiusura && (i.data < p.avvio || i.data > p.chiusura));
  function periodoStats(p) {
    const list = rows('ispezioni').filter((i) => inPer(i, p)); const st = { n: list.length, tot: 0, imp: 0, somma: 0, rimb: 0, aut: 0 };
    for (const i of list) { const c = ispCalc(i); st.tot += c.tot; st.imp += c.imp; st.somma += c.somma; st.rimb += c.rimb; st.aut += c.aut; }
    for (const k of ['tot', 'imp', 'somma', 'rimb', 'aut']) st[k] = r2(st[k]);
    st.p20 = r2(st.tot * 0.2); st.epap = p.epap ? r2(st.imp * 0.04) : 0; st.accant = st.rimb;
    return st;
  }
  const CL = { 'In corso': 'info', 'In attesa': 'warn', Consegnata: 'ok', Programmata: 'info', Svolta: 'ok', 'Verbale da consegnare': 'warn', Chiusa: 'ok', 'Da registrare': 'info', Registrato: 'warn', Pagato: 'ok' };
  const pillSel = (opts, val, onch, label) => {
    const el = h('select', { class: 'pill', 'aria-label': label, onchange: (e) => { el.dataset.c = CL[e.target.value] || ''; onch(e.target.value); } }, opts.map((o) => h('option', { value: o }, o)));
    el.value = val; el.dataset.c = CL[val] || ''; return el;
  };
  const fieldOpts = (ek, k) => fieldOf(ENT[ek], k).opts;

  function openImport22(pid) {
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const status = h('p', { class: 'note' }, 'Scegli uno o più file .xlsx del Modello 22 (anche le integrazioni dello stesso trimestre).');
    const fileIn = h('input', { type: 'file', accept: '.xlsx', multiple: true });
    const prev = h('div'); const btns = h('div', { class: 'dlg-btns' });
    let state = null;
    const close = () => dlg.close();
    const fail = (m) => { status.textContent = m; status.style.color = 'var(--warn, #c0392b)'; };
    const findAz = (o) => rows('aziende').find((a) => (a.codice && a.codice.toUpperCase() === o.codice.toUpperCase()) || L.normName(a.ragione) === L.normName(o.ragione));
    const draw = () => {
      const q = state.q, av = L.quarterStart(q), ch = L.quarterEnd(q);
      const match = rows('periodi').find((x) => x.avvio === av && x.chiusura === ch);
      const per = h('select', { 'aria-label': 'Periodo' }, rows('periodi').slice().sort((a, b) => (b.avvio || '').localeCompare(a.avvio || '')).map((x) => h('option', { value: x.id }, ENT.periodi.title(x))),
        h('option', { value: '__new' }, 'Nuovo periodo: ' + q.n + '° trim. ' + q.y + ' (' + L.fmtDate(av) + ' – ' + L.fmtDate(ch) + ')'));
      per.value = pid || (match ? match.id : '__new');
      const inPeriodo = () => (per.value === '__new' ? null : per.value);
      const checks = [];
      const trs = state.ops.map((o) => {
        const az = findAz(o);
        const dup = az && per.value !== '__new' && (rows('piano').some((i) => i.azienda === az.id && i.periodo === per.value) || rows('ispezioni').some((i) => i.azienda === az.id && i.periodo === per.value));
        const cb = h('input', { type: 'checkbox', 'aria-label': 'Importa ' + o.ragione }); cb.checked = !dup; cb.disabled = !!dup; checks.push([cb, o]);
        return h('tr', {}, h('td', {}, cb), h('td', { class: 'nm' }, o.ragione, h('div', { class: 'note' }, [o.comune, o.codice].filter(Boolean).join(' · '))),
          h('td', {}, L.tipoDaNote(o.note)), h('td', { class: 'note' }, dup ? 'già nel periodo' : az ? 'cliente esistente' : 'NUOVO cliente'));
      });
      const nuovi = state.ops.filter((o) => !findAz(o)).length;
      status.style.color = '';
      status.textContent = state.ops.length + ' operatori da ' + state.nfile + ' file · ' + nuovi + ' nuovi clienti. Togli la spunta a chi non vuoi caricare.';
      per.onchange = draw;
      prev.replaceChildren(h('div', { class: 'fld' }, h('label', {}, 'Periodo'), per),
        h('div', { class: 'scroll', style: 'max-height:40vh' }, h('table', { class: 'g', style: 'min-width:0' }, h('tbody', {}, trs))));
      btns.replaceChildren(h('button', { type: 'button', onclick: close }, 'Annulla'),
        h('button', { type: 'button', class: 'pri', onclick: () => {
          const sel = checks.filter(([cb]) => cb.checked).map(([, o]) => o);
          if (!sel.length) return fail('Nessun operatore selezionato: metti almeno una spunta.');
          const now = NOW(); let pId = inPeriodo();
          if (!pId) { pId = uid(); rows('periodi').push({ id: pId, anno: q.y, avvio: av, chiusura: ch, updated: now }); }
          let na = 0, ni = 0;
          for (const o of sel) {
            let az = findAz(o);
            if (!az) { az = { id: uid(), ragione: o.ragione, comune: o.comune, codice: o.codice, updated: now }; rows('aziende').push(az); na++; }
            else { if (!az.codice) az.codice = o.codice; if (!az.comune && o.comune) az.comune = o.comune; az.updated = now; }
            if (rows('piano').some((i) => i.azienda === az.id && i.periodo === pId)) continue;
            rows('piano').push({ id: uid(), azienda: az.id, periodo: pId, tipo: L.tipoDaNote(o.note), campionamento: o.campionamento, note: o.note, updated: now }); ni++;
          }
          save(); close(); location.hash = '#/ispezioni/periodo/' + pId; route(); toast(ni + ' aziende nel periodo, ' + na + ' nuove');
        } }, 'Carica nel periodo'));
    };
    fileIn.addEventListener('change', async () => {
      try {
        if (typeof DecompressionStream === 'undefined') throw new Error('Browser troppo vecchio: aggiorna iOS/Safari');
        const ms = [];
        for (const f of fileIn.files) ms.push(L.parseModello22(await L.xlsxCells(await f.arrayBuffer())));
        if (!ms.length) return;
        const m = L.mergeModelli(ms);
        state = { ops: m.operatori, q: m.quarter || L.quarterFromText(m.trimestre, 0) || curQuarter(), nfile: ms.length };
        draw();
      } catch (e) { fail('Errore: ' + e.message); prev.replaceChildren(); btns.replaceChildren(h('button', { type: 'button', onclick: close }, 'Chiudi')); }
    });
    btns.append(h('button', { type: 'button', onclick: close }, 'Annulla'));
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, '📥 Importa Modello 22'), fileIn, status, prev, btns));
    dlg.showModal();
  }

  /* ---------- Viste ---------- */
  const ui = { azf: '', com: '', q: '', dst: 'aperte', per: '', mat: '' };
  const tile = (l, v, bad) => h('div', { class: 'tile' + (bad ? ' bad' : '') }, h('b', {}, v), h('span', {}, l));
  const tiles = (arr) => h('div', { class: 'tiles' }, arr.map(([l, v, b]) => tile(l, v, b)));

  const SUMMARY = {
    campagna: () => {
      const y = year(); const inY = (ek) => rows(ek).filter((r) => (r.data || '').startsWith(y));
      return [['Superficie', L.num(rows('qcCampi').length ? sum(rows('qcCampi'), 'ha') : sum(rows('parcelle'), 'ettari')) + ' ha'], ['Trattamenti ' + y, inY('trattamenti').length + inY('qcTrattamenti').length], ['Raccolto ' + y, L.num(sum(inY('raccolte'), 'kg')) + ' kg']];
    },
    ispezioni: () => {
      const y = year(); const l = rows('ispezioni').filter((r) => (r.data || '').startsWith(y));
      return [['Ispezioni ' + y, l.length], ['Km ' + y, L.num(sum(l, 'km'))], ['Compensi ' + y, L.eur(sum(l, 'compenso'))]];
    },
    scuola: () => [['Classi', rows('classi').length], ['Studenti', rows('studenti').length], ['Verifiche', rows('verifiche').length]],
    professione: () => {
      const y = year(); const f = rows('fatture');
      const incPrat = sum(rows('pagamenti').filter((r) => String(r.data || '').startsWith(y)), 'importo'), daIncPrat = r2(rows('pratiche').reduce((t, p) => { const e = pratEco(p); return t + (e.residuo > 0.004 ? e.residuo : 0); }, 0));
      const inc = r2(sum(f.filter((r) => r.incassata && (r.dataIncasso || '').startsWith(y)), 'importo') + incPrat);
      const soglia = +db.settings.soglia || 85000;
      return [['Incassato ' + y, L.eur(inc)], ['Da incassare', L.eur(r2(sum(f.filter((r) => !r.incassata), 'importo') + daIncPrat))], ['Fatture scadute', L.eur(sum(f.filter((r) => { const st = fattStato(r); return st && st.late; }), 'importo')), f.some((r) => { const st = fattStato(r); return st && st.late; })], ['Soglia forfettario', (Math.round(inc / soglia * 1000) / 10).toLocaleString('it-IT') + '%', inc / soglia > 0.9]];
    },
  };

  const open1 = (ek, r) => { if (ENT[ek].detail) location.hash = ENT[ek].detail(r); else openForm(ek, r); };
  /* scadenza oggi o entro N giorni (solo per le entità con evidenzia) → -1 se non urgente, altrimenti i giorni mancanti */
  const urgGg = (ek, r) => { const ent = ENT[ek]; if (!ent.evidenzia || (ent.isDone && ent.isDone(r))) return null; const ev = eventsOf(ek, r).filter((e) => !e.info)[0]; if (!ev) return null; const d = L.diffDays(L.today(), ev.date); return d; };
  function card(ek, r, num) {
    const ent = ENT[ek]; const done = ent.isDone && ent.isDone(r); const ug = urgGg(ek, r);
    const meta = [...ent.cols.map((k) => { const f = fieldOf(ent, k); const v = disp(f, r[k]); return v ? (f.t === 'checkbox' ? f.l : v) : null; }).filter(Boolean), ...(ent.extra ? ent.extra(r) : [])];
    const evs = eventsOf(ek, r);
    const next = !done && evs.filter((e) => !e.info || e.date >= L.today()).sort(cmpEv)[0];
    return h('article', { class: 'card' + (done ? ' done' : '') + (ent.cardCls && ent.cardCls(r) ? ' ' + ent.cardCls(r) : '') + (ug != null ? ' ug ' + (ug < 0 ? 'ug-r' : ug === 0 ? 'ug-g' : 'ug-v') : ''), tabindex: '0', onclick: () => open1(ek, r),
      onkeydown: (e) => { if (e.key === 'Enter') open1(ek, r); } },
    h('div', { class: 'card-t' + (ent.statoPill ? ' card-tp' : '') }, h('span', {}, num ? h('b', { class: 'card-n' }, num + '. ') : null, ent.title(r) || '(senza titolo)'), ent.statoPill && (() => { const sp = ent.statoPill, el = pillSel(sp.opts, r[sp.k] || sp.opts[0], (v) => { r[sp.k] = v; r.updated = NOW(); save(); route(); }, 'Stato'); el.addEventListener('click', (ev) => ev.stopPropagation()); el.addEventListener('keydown', (ev) => ev.stopPropagation()); return el; })()),
    h('div', { class: 'card-m' }, meta.join(' · ')),
    h('div', { class: 'card-a' },
      next && (ug != null ? h('span', { class: 'badge ug-b' }, ug < 0 ? '⚠️ Scaduta da ' + (-ug) + (ug === -1 ? ' giorno' : ' giorni') : ug === 0 ? '⏰ OGGI' : ug === 1 ? '⏰ DOMANI' : 'Tra ' + ug + ' giorni') : relBadge(next.date)),
      ek === 'clienti' && r.email && GM.ok() && (() => { const b = h('span', { class: 'badge mailb', hidden: true }); GM.chain = GM.chain.then(() => GM.unread(r.email)).then((n) => { if (n > 0) { b.textContent = '✉️ ' + (n >= 20 ? '20+' : n) + (n === 1 ? ' nuova' : ' nuove'); b.hidden = false; } }).catch(() => {}); return b; })(),
      (ent.actions || []).filter((a) => a.show(r)).map((a) => btn(a.label, () => {
        if (a.href) { window.open(a.href(r), '_blank', 'noopener'); return; }
        if (a.go) { location.hash = a.go(r); return; }
        if (a.fn) { a.fn(r); return; }
        const i = rows(ek).findIndex((x) => x.id === r.id); const copy = Object.assign({}, rows(ek)[i]);
        a.run(copy); copy.updated = new Date().toISOString(); rows(ek)[i] = copy; save(); route();
      })),
      evs.length > 0 && btn('📅 Calendario', () => exportICS(evs, ek + '-' + (ent.title(r) || 'evento').replace(/[^\w]+/g, '_').slice(0, 30) + '.ics')),
      ek === 'pratiche' && rows('pratiche').some((x) => x.id !== r.id && x.cliente === r.cliente && (x.tipo || '') === (r.tipo || '') && String(x.anno || '') === String(r.anno || '') && (x.descrizione || '') === (r.descrizione || '')) && h('span', { class: 'badge ug-b', title: 'Stesso cliente, tipo, anno e descrizione di un’altra pratica' }, '⚠️ possibile doppia'),
      ['pratiche', 'clienti'].includes(ek) && delBtn(ek, r, ek === 'pratiche' ? 'Eliminare la pratica «' + (ent.title(r) || '') + '»?' + (PRAT_FIGLI.some((k) => rows(k).some((x) => x.pratica === r.id)) ? '\nVerranno eliminati anche pagamenti, spese, preventivi e documenti collegati.' : '') + '\nNon si può annullare.' : 'Eliminare il cliente «' + (ent.title(r) || '') + '»?' + (rows('pratiche').some((p) => p.cliente === r.id) ? '\nHa delle pratiche: restano, ma senza cliente.' : '') + '\nNon si può annullare.')));
  }

  function viewList(ek) {
    const ent = ENT[ek]; const listEl = h('div', { class: 'list' });
    const fill = () => {
      const nz = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const toks = nz(ui.q).split(/\s+/).filter(Boolean);
      let list = rows(ek).filter((r) => !ent.isDone || ui.dst === 'tutte' || (ui.dst === 'chiuse') === !!ent.isDone(r));
      if (ek === 'aziende' && ui.com) list = list.filter((r) => (r.comune || '') === ui.com);
      if (ent.filtri) { const f = ent.filtri.find((x) => x[0] === (ui['flt_' + ek] || '')); if (f && f[2]) list = list.filter(f[2]); }
      if (toks.length) list = list.filter((r) => { const hay = nz(ent.title(r) + ' ' + ent.fields.map((f) => disp(f, r[f.k])).join(' ')); return toks.every((t) => hay.includes(t)); });
      const { k, dir } = ent.order;
      list.sort((a, b) => {
        if (ent.evidenzia) { const ua = urgGg(ek, a), ub = urgGg(ek, b); if ((ua != null) !== (ub != null)) return ua != null ? -1 : 1; if (ua != null && ub != null && ua !== ub) return ua - ub; }
        const av = ent.sortKey ? ent.sortKey(a) : a[k] || '', bv = ent.sortKey ? ent.sortKey(b) : b[k] || '';
        if (!av && bv) return 1; if (av && !bv) return -1;
        return String(av).localeCompare(String(bv), 'it') * dir;
      });
      listEl.replaceChildren(...(list.length ? list.map((r, i) => card(ek, r, ent.numera ? i + 1 : 0)) : [h('div', { class: 'empty' }, rows(ek).length ? 'Nessun risultato.' : 'Ancora nessun dato. Premi “+ Nuovo”.')]));
    };
    const bar = h('div', { class: 'bar' },
      h('input', { type: 'search', placeholder: ek === 'aziende' ? 'Cerca per nome o comune…' : 'Cerca in ' + ent.label.toLowerCase() + '…', 'aria-label': 'Cerca', value: ui.q, oninput: (e) => { ui.q = e.target.value; fill(); } }),
      ek === 'aziende' && (() => { const cs = [...new Set(rows('aziende').map((r) => r.comune).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'it')); if (!cs.length) return null;
        const s = h('select', { 'aria-label': 'Filtra per comune', onchange: (e) => { ui.com = e.target.value; fill(); } }, h('option', { value: '' }, 'Tutti i comuni'), cs.map((c) => h('option', { value: c }, c))); s.value = cs.includes(ui.com) ? ui.com : ''; if (s.value !== ui.com) ui.com = s.value; return s; })(),
      ent.filtri && (() => { const box = h('div', { class: 'chips', style: 'margin:0' });
        const drawF = () => box.replaceChildren(...ent.filtri.map(([k, l, fn]) => h('a', { class: 'chip' + ((ui['flt_' + ek] || '') === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); ui['flt_' + ek] = k; drawF(); fill(); } }, l + (fn ? ' · ' + rows(ek).filter(fn).length : ' · ' + rows(ek).length))));
        drawF(); return box; })(),
      ent.isDone && (() => { const all = rows(ek), nd = all.filter((r) => ent.isDone(r)).length, box = h('div', { class: 'chips', style: 'margin:0' });
        const drawC = () => box.replaceChildren(...[['aperte', ent.openLabel || 'Aperte', all.length - nd], ['chiuse', ent.doneLabel || 'Chiuse', nd], ['tutte', 'Tutte', all.length]].map(([k, l, n]) => h('a', { class: 'chip' + (ui.dst === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); ui.dst = k; drawC(); fill(); } }, l + ' · ' + n)));
        drawC(); return box; })(),
      btn('+ Nuovo', () => openForm(ek), 'pri'));
    fill();
    return h('div', {}, bar, listEl);
  }

  /* Pratiche consegnate ma ancora da pagare: in evidenza in cima a Professione */
  /* ---------- Registro trattamenti elettronico (Reg. UE 2023/564, DM 30/12/2025): controlli ed esportazione strutturata ---------- */
  const EPPO_COLT = [[/pesc|nettarin/, 'PRNPS'], [/albicocc/, 'PRNAR'], [/cilieg/, 'PRNAV'], [/susin/, 'PRNDO'], [/nocciol/, 'CVLAV'], [/uva|vite|vigna/, 'VITVI'], [/\bmel[oi]\b|melo/, 'MABSD'], [/\bper[oi]\b|pero/, 'PYUCO'], [/oliv|ulivo/, 'OLVEU'], [/kiwi|actinid/, 'ACTDE'], [/noce\b|noci\b/, 'JUGRE'], [/castagn/, 'CSTSA'], [/mais/, 'ZEAMX'], [/frument|grano/, 'TRZAX'], [/soia/, 'GLXMA'], [/pomodor/, 'LYPES']];
  const eppoDi = (c) => { if (!c) return ''; if (c.eppo) return String(c.eppo).trim().toUpperCase(); const t = String(c.coltura || '').toLowerCase(); const m = EPPO_COLT.find((x) => x[0].test(t)); return m ? m[1] : ''; };
  function regElRighe(anno) {
    const camp = (id) => rows('qcCampi').find((c) => c.idc === id), prod = (n) => rows('qcProdotti').find((p) => p.nome === n);
    return rows('qcTrattamenti').filter((t) => !anno || String(t.data || '').startsWith(String(anno))).sort((a, b) => String(a.data || '').localeCompare(b.data || '')).map((t) => {
      const c = camp(t.campo) || {}, p = prod(t.prodotto) || {};
      return { data: t.data || '', id_campo: t.campo || '', ubicazione: c.particelle || '', coltura: c.coltura || '', codice_eppo: eppoDi(c), superficie_trattata_ha: t.ha !== undefined && t.ha !== '' ? +t.ha : (c.ha != null && c.ha !== '' ? +c.ha : ''), prodotto: t.prodotto || '', n_autorizzazione: p.registrazione || '', sostanza_attiva: p.sostanza || '', dose_per_ha: t.doseHa !== undefined && t.doseHa !== '' ? +t.doseHa : '', unita: p.unita || '', quantita_totale: t.quantita !== undefined && t.quantita !== '' ? +t.quantita : '', avversita: t.avversita || '', fase_fenologica: t.fase || '', carenza_giorni: t.carenza !== undefined && t.carenza !== '' ? +t.carenza : '', note: t.note || '' };
    });
  }
  function viewRegEl() {
    const anno = +ui.qcAnno || 0, righe = regElRighe(anno), nome = (anno || 'tutti');
    const man = [['n_autorizzazione', 'numero di autorizzazione del prodotto'], ['codice_eppo', 'codice EPPO della coltura'], ['superficie_trattata_ha', 'superficie trattata'], ['dose_per_ha', 'dose per ettaro'], ['avversita', 'avversità'], ['ubicazione', 'ubicazione (particelle del campo)']]
      .map(([k, l]) => ({ k, l, n: righe.filter((r) => r[k] === '' || r[k] == null).length })).filter((x) => x.n);
    const prodSenza = [...new Set(righe.filter((r) => !r.n_autorizzazione && r.prodotto).map((r) => r.prodotto))];
    const csv = () => { const cols = Object.keys(righe[0] || { data: 1 }); const q = (v) => { v = v == null ? '' : String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }; return '\ufeff' + [cols.join(';'), ...righe.map((r) => cols.map((k) => q(r[k])).join(';'))].join('\r\n'); };
    return h('div', { class: 'cl-sec', style: 'margin:10px 0' }, h('div', { class: 'az-h' }, h('h3', {}, '📤 Registro trattamenti elettronico · ' + (anno || 'tutti gli anni'))),
      h('p', { class: 'note' }, righe.length + ' trattamenti. Dal 1° gennaio 2027 il registro deve essere in formato elettronico leggibile da un programma (Reg. UE 2023/564): scarica il file e conservalo almeno 3 anni.'),
      man.length ? h('div', { class: 'ns-alert', role: 'alert' }, h('span', {}, '⚠️ Dati che mancano nel registro: ' + man.map((x) => x.l + ' (' + x.n + ')').join(' · ') + (prodSenza.length ? '. Prodotti senza numero di autorizzazione: ' + prodSenza.join(', ') + ' → inseriscilo in Prodotti, campo «N. di registrazione».' : ''))) : h('p', { class: 'note' }, '✅ Tutti i campi richiesti sono compilati.'),
      h('div', { class: 'bar' }, btn('📥 Scarica CSV', () => deliver(csv(), 'registro-trattamenti-' + nome + '.csv', 'text/csv', true), 'pri'), btn('📥 Scarica JSON', () => deliver(JSON.stringify({ registro: 'trattamenti fitosanitari', azienda: (rows('qcAzienda')[0] || {}).ragione || '', cuaa: (rows('qcAzienda')[0] || {}).cuaa || '', anno: anno || 'tutti', generato: L.today(), trattamenti: righe }, null, 1), 'registro-trattamenti-' + nome + '.json', 'application/json', true), '')));
  }

  /* ---------- Professione: controllo coerenza pratiche e pagamenti ---------- */
  function viewControlloPratiche() {
    const pr = rows('pratiche'), nm = (p) => (lab('clienti', p.cliente) || '?') + ' · ' + (p.tipo || '') + (p.anno ? ' ' + p.anno : ''), eco = new Map(pr.map((p) => [p.id, pratEco(p)]));
    const pagCons = pr.filter((p) => p.stato === 'Consegnata' && eco.get(p.id).dovuto > 0 && eco.get(p.id).residuo <= 0.004);
    const pagNoCons = pr.filter((p) => ['Da avviare', 'In corso', 'In attesa'].includes(p.stato) && eco.get(p.id).dovuto > 0 && eco.get(p.id).residuo <= 0.004);
    const chiuseRes = pr.filter((p) => p.stato === 'Chiusa' && eco.get(p.id).residuo > 0.004);
    const chiave = (p) => [p.cliente, p.tipo, p.anno, p.descrizione].map((x) => String(x || '').trim().toLowerCase()).join('|'), gr = {}; pr.forEach((p) => (gr[chiave(p)] = gr[chiave(p)] || []).push(p));
    const doppie = Object.values(gr).filter((g) => g.length > 1);
    const ids = new Set(pr.map((p) => p.id)), orfani = rows('pagamenti').filter((x) => x.pratica && !ids.has(x.pratica));
    const nl = (l) => l.slice(0, 6).map((p, i) => [i ? ' · ' : '', h('a', { href: '#/professione/pratica/' + p.id }, nm(p))]).flat().concat(l.length > 6 ? [' …'] : []);
    const set = (list, stato) => () => { list.forEach((p) => { p.stato = stato; p.updated = NOW(); }); save(); route(); toast(list.length + ' pratiche aggiornate'); };
    const riga = (ico, txt, nomi, bt) => h('div', { class: 'ns-alert', role: 'alert' }, h('span', {}, ico + ' ' + txt + (nomi ? ': ' : ''), ...(Array.isArray(nomi) ? nomi : nomi ? [nomi] : [])), bt);
    const lst = nl;
    const out = [];
    if (pagCons.length) out.push(riga('✅', pagCons.length + ' pratiche consegnate e già pagate per intero, ancora non chiuse', lst(pagCons), btn('Chiudile', set(pagCons, 'Chiusa'), 'pri')));
    if (pagNoCons.length) out.push(riga('💶', pagNoCons.length + ' pratiche già pagate per intero ma non ancora consegnate', lst(pagNoCons), btn('Segna consegnate', set(pagNoCons, 'Consegnata'), '')));
    if (chiuseRes.length) out.push(riga('⚠️', chiuseRes.length + ' pratiche chiuse con importi ancora da incassare', chiuseRes.slice(0, 6).map((p) => nm(p) + ' (' + L.eur(eco.get(p.id).residuo) + ')').join(' · '), btn('Riportale a «Consegnata»', set(chiuseRes, 'Consegnata'), 'pri')));
    if (doppie.length) out.push(riga('👯', doppie.length + ' pratiche doppie (stesso cliente, tipo, anno e descrizione)', doppie.slice(0, 6).map((g) => nm(g[0]) + ' ×' + g.length + (g.some((p) => rows('pagamenti').some((x) => x.pratica === p.id)) ? ' (una ha pagamenti: tieni quella)' : '')).join(' · '), h('span', { class: 'note' }, 'cancella con 🗑️ nella lista')));
    if (orfani.length) out.push(riga('🧾', orfani.length + ' pagamenti collegati a pratiche che non esistono più', L.eur(r2(orfani.reduce((t, x) => t + (+x.importo || 0), 0))) + ' in totale', btn('Vedi pagamenti', () => { location.hash = '#/professione/pagamenti'; }, '')));
    return out.length ? h('div', { class: 'cl-sec' }, h('h3', {}, '🧹 Controllo pratiche e pagamenti'), ...out) : null;
  }

  /* ---------- Ispezioni: schede azienda (ultima/prossima ispezione, verbali, pagamenti) ---------- */
  function viewAziendeCards() {
    const T = L.today(), az = rows('aziende'); if (!az.length) return null;
    const ins = rows('ispezioni'), q = (ui.azQ || '').toLowerCase(), f = ui.azF || '';
    const info = az.map((a) => {
      const mie = ins.filter((i) => i.azienda === a.id), fatte = mie.filter((i) => i.data && i.data <= T && ['Svolta', 'Verbale da consegnare', 'Chiusa'].includes(i.stato)).sort((x, y) => y.data.localeCompare(x.data));
      const prossime = mie.filter((i) => i.data && i.data >= T && i.stato === 'Programmata').sort((x, y) => x.data.localeCompare(y.data)), daFissare = mie.filter((i) => !i.data && i.stato === 'Programmata');
      const verb = mie.filter((i) => i.stato === 'Verbale da consegnare'), pag = mie.filter((i) => ['Svolta', 'Verbale da consegnare', 'Chiusa'].includes(i.stato) && i.pagamento === 'Da registrare');
      const att = (verb.length ? 3 : 0) + (daFissare.length ? 2 : 0) + (prossime.length ? 1 : 0);
      const k = verb.length ? 'verb' : daFissare.length ? 'fissare' : prossime.length ? 'prog' : mie.length ? 'ok' : 'nessuna';
      return { a, mie, ult: fatte[0], pros: prossime[0], daFissare, verb, pag, att, k };
    });
    const FIL = [['', 'Tutte'], ['verb', 'Verbale da consegnare'], ['fissare', 'Da fissare'], ['prog', 'Programmate'], ['ok', 'Fatte'], ['nessuna', 'Senza ispezioni']];
    const vis = info.filter((x) => (!f || x.k === f) && (!q || [x.a.ragione, x.a.codice, x.a.comune, x.a.provincia].join(' ').toLowerCase().includes(q)))
      .sort((x, y) => y.att - x.att || (x.pros && y.pros ? x.pros.data.localeCompare(y.pros.data) : 0) || String(x.a.ragione || '').localeCompare(String(y.a.ragione || ''), 'it'));
    const hue = (t) => { let n = 0; for (const ch of String(t)) n = (n * 31 + ch.charCodeAt(0)) % 360; return n; };
    const chip = ([k, l]) => h('a', { class: 'chip' + (f === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); ui.azF = k; route(); } }, l + ' · ' + (k ? info.filter((x) => x.k === k).length : info.length));
    const dd = (d) => { const g = L.diffDays(T, d); return L.fmtDate(d) + (g === 0 ? ' (oggi)' : g === 1 ? ' (domani)' : g > 1 && g <= 30 ? ' (tra ' + g + ' gg)' : ''); };
    const card = (x) => { const a = x.a, tel = a.telefono || a.fisso, luogo = [a.ubicazione, a.comune, a.provincia].filter(Boolean).join(', ');
      return h('article', { class: 'cl-card' + (x.k === 'verb' ? ' cl-hot' : ''), style: '--h:' + hue(a.ragione) },
        h('div', { class: 'cl-top' }, h('div', { class: 'cl-av' }, String(a.ragione || '?').replace(/^(az\.?|azienda|soc\.?|societ.|ditta)\s+(agricola\s+)?/i, '').split(/\s+/).slice(0, 2).map((w) => (w[0] || '').toUpperCase()).join('')), h('div', { class: 'cl-n' }, h('b', {}, a.ragione || '(senza nome)'))),
        h('div', { class: 'cl-ct' }, a.codice ? h('span', {}, '🏷️ ' + a.codice) : null, luogo ? h('a', { href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(luogo), target: '_blank', rel: 'noopener' }, '📍 ' + luogo) : null, tel ? h('a', { href: 'tel:' + String(tel).replace(/\s+/g, '') }, '📞 ' + tel) : null, a.email ? h('a', { href: 'mailto:' + a.email }, '✉️ ' + a.email) : null),
        h('div', { class: 'cl-evs' },
          x.pros ? h('span', { class: 'cl-ev', style: 'font-weight:600' }, '📅 prossima ' + dd(x.pros.data) + (x.pros.tipo ? ' · ' + x.pros.tipo : '')) : null,
          x.daFissare.length ? h('span', { class: 'cl-ev cl-late' }, '⏳ da fissare' + (x.daFissare.length > 1 ? ' (' + x.daFissare.length + ')' : '')) : null,
          x.ult ? h('span', { class: 'cl-ev' }, '✔️ ultima ' + L.fmtDate(x.ult.data) + (x.ult.tipo ? ' · ' + x.ult.tipo : '')) : (x.pros || x.daFissare.length ? null : h('span', { class: 'cl-ev cl-no' }, 'nessuna ispezione registrata'))),
        h('div', { class: 'cl-pr' },
          ...x.verb.map((i) => h('span', { class: 'cl-pill ps-2' }, '📄 verbale da consegnare' + (i.scadVerbale ? ' entro ' + L.fmtDate(i.scadVerbale) : ''))),
          x.pag.length ? h('span', { class: 'cl-pill ps-0' }, '💶 ' + x.pag.length + ' da registrare') : null),
        a.importo ? h('div', { class: 'cl-ev', style: 'align-self:flex-start' }, 'Compenso ispezione ' + L.eur(+a.importo)) : null,
        h('div', { class: 'cl-bt' }, btn('＋ Ispezione', () => openForm('ispezioni', null, { azienda: a.id }), 'sm'), btn('Scheda', () => { location.hash = '#/ispezioni/azienda/' + a.id; }, 'sm'), btn('Modifica', () => openForm('aziende', a), 'sm'))); };
    const search = h('input', { type: 'search', placeholder: 'Cerca azienda, codice, comune…', value: ui.azQ || '', 'aria-label': 'Cerca azienda', oninput: (e) => { ui.azQ = e.target.value; clearTimeout(viewAziendeCards.t); viewAziendeCards.t = setTimeout(() => { route(); const i = document.querySelector('.az-sec input[type=search]'); if (i) { i.focus(); i.setSelectionRange(99, 99); } }, 250); } });
    return h('section', { class: 'cl-sec az-sec' }, h('div', { class: 'az-h' }, h('h3', {}, '🌿 Aziende · ' + az.length), search), h('div', { class: 'chips' }, ...FIL.map(chip)),
      h('div', { class: 'cl-grid' }, ...vis.map(card)), vis.length ? null : h('p', { class: 'note' }, 'Nessuna azienda con questo filtro.'));
  }

  /* ---------- Professione: schede cliente (stato contatto, pratiche in corso, da incassare) ---------- */
  function viewClientiCards() {
    const T = L.today(), cl = rows('clienti'); if (!cl.length) return null;
    const nm = (c) => [c.titolo, c.cognome, c.nome].filter(Boolean).join(' ') || '(senza nome)';
    const info = cl.map((c) => {
      const pr = rows('pratiche').filter((p) => p.cliente === c.id), cnt = {}; let inc = 0;
      pr.forEach((p) => { cnt[p.stato] = (cnt[p.stato] || 0) + 1; inc += Math.max(0, pratEco(p).residuo); });
      const att = (c.prossimoContatto && c.prossimoContatto <= T ? 3 : 0) + (c.contatto === 'Da contattare' ? 2 : 0) + (cnt['In corso'] ? 1 : 0);
      return { c, pr, cnt, inc: r2(inc), att };
    });
    const q = (ui.clQ || '').toLowerCase(), f = ui.clF || '';
    const vis = info.filter((x) => (!f || (f === '_nd' ? !x.c.contatto : x.c.contatto === f)) && (!q || (nm(x.c) + ' ' + (x.c.telefono || '') + ' ' + (x.c.email || '')).toLowerCase().includes(q)))
      .sort((a, b) => b.att - a.att || nm(a.c).localeCompare(nm(b.c), 'it'));
    const hue = (t) => { let n = 0; for (const ch of t) n = (n * 31 + ch.charCodeAt(0)) % 360; return n; };
    const touch = (c, fn) => { fn(); c.updated = NOW(); save(); route(); };
    const ev = (c) => { const p = [];
      if (c.ultimoContatto) { const g = L.diffDays(c.ultimoContatto, T); p.push(h('span', { class: 'cl-ev' }, '🕑 contattato ' + (g <= 0 ? 'oggi' : g === 1 ? 'ieri' : g + ' giorni fa'))); } else p.push(h('span', { class: 'cl-ev cl-no' }, '🕑 mai contattato'));
      if (c.prossimoContatto) p.push(h('span', { class: 'cl-ev' + (c.prossimoContatto <= T ? ' cl-late' : '') }, '🔔 ricontattare ' + (c.prossimoContatto <= T ? 'subito (' + L.fmtDate(c.prossimoContatto) + ')' : 'il ' + L.fmtDate(c.prossimoContatto))));
      return p; };
    const chip = (k, l, n) => h('a', { class: 'chip' + (f === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); ui.clF = k; route(); } }, l + (n != null ? ' · ' + n : ''));
    const card = ({ c, cnt, inc, pr }) => h('article', { class: 'cl-card' + (c.contatto === 'Da contattare' ? ' cl-hot' : ''), style: '--h:' + hue(nm(c)) },
      h('div', { class: 'cl-top' }, h('div', { class: 'cl-av' }, nm(c).replace(/^(Sig\.ra|Sig\.|Dott\.ssa|Dott\. Agr\.|Dott\.|Ing\.|Arch\.|Geom\.|Avv\.|Prof\.ssa|Prof\.|Spett\.le)\s*/, '').split(/\s+/).slice(0, 2).map((w) => (w[0] || '').toUpperCase()).join('')),
        h('div', { class: 'cl-n' }, h('b', {}, nm(c)), c.apistico || c.codApistico ? h('span', { class: 'cl-bee' }, '🐝') : null)),
      h('div', { class: 'cl-ct' }, c.telefono ? h('a', { href: 'tel:' + c.telefono.replace(/\s+/g, '') }, '📞 ' + c.telefono) : null, c.email ? h('a', { href: 'mailto:' + c.email }, '✉️ ' + c.email) : null),
      h('select', { class: 'cl-st cl-s' + STATI_CONTATTO.indexOf(c.contatto), 'aria-label': 'Stato contatto', onchange: (e) => touch(c, () => { if (e.target.value) c.contatto = e.target.value; else delete c.contatto; if (/^(Contattato|In attesa risposta|Preventivo inviato)$/.test(e.target.value) && !c.ultimoContatto) c.ultimoContatto = T; }) },
        h('option', { value: '' }, '— stato contatto —'), ...STATI_CONTATTO.map((x) => h('option', { value: x, selected: c.contatto === x }, x))),
      h('div', { class: 'cl-evs' }, ...ev(c)),
      h('div', { class: 'cl-pr' }, ...(pr.length ? pr.slice().sort((a, b) => ['Chiusa', 'Consegnata'].includes(a.stato) - ['Chiusa', 'Consegnata'].includes(b.stato) || String(b.anno || '').localeCompare(String(a.anno || ''))).slice(0, 8).map((p) => h('a', { class: 'cl-pill ps-' + STATI_PRATICA.indexOf(p.stato), href: '#/professione/pratica/' + p.id, title: 'Apri la pratica' }, (p.tipo || 'Pratica') + (p.anno ? ' ' + p.anno : '') + ' · ' + (p.stato || ''))).concat(pr.length > 8 ? [h('a', { class: 'cl-pill', href: '#/professione/pratiche' }, '+' + (pr.length - 8) + ' altre')] : []) : [h('span', { class: 'cl-ev cl-no' }, 'nessuna pratica')])),
      inc > 0 ? h('div', { class: 'cl-inc' }, '💶 da incassare ' + L.eur(inc)) : null,
      h('div', { class: 'cl-bt' }, btn('📞 Contattato oggi', () => touch(c, () => { c.ultimoContatto = T; if (!c.contatto || c.contatto === 'Da contattare') c.contatto = 'Contattato'; }), 'sm'), btn('＋ Pratica', () => openForm('pratiche', null, { cliente: c.id }), 'sm'), btn('Scheda', () => openForm('clienti', c), 'sm')));
    const search = h('input', { type: 'search', placeholder: 'Cerca cliente…', value: ui.clQ || '', 'aria-label': 'Cerca cliente', oninput: (e) => { ui.clQ = e.target.value; clearTimeout(viewClientiCards.t); viewClientiCards.t = setTimeout(() => { route(); const i = document.querySelector('.cl-sec input[type=search]'); if (i) { i.focus(); i.setSelectionRange(99, 99); } }, 250); } });
    const nd = info.filter((x) => !x.c.contatto).length;
    return h('section', { class: 'cl-sec' }, h('div', { class: 'az-h' }, h('h3', {}, '👥 Clienti · ' + cl.length), search),
      h('div', { class: 'chips' }, chip('', 'Tutti', cl.length), ...STATI_CONTATTO.map((k) => chip(k, k, info.filter((x) => x.c.contatto === k).length)), nd ? chip('_nd', 'Senza stato', nd) : null),
      h('div', { class: 'cl-grid' }, ...vis.map(card)), vis.length ? null : h('p', { class: 'note' }, 'Nessun cliente con questo filtro.'));
  }

  function viewConsegnateDaPagare() {
    const l = rows('pratiche').filter((p) => p.stato === 'Consegnata').map((p) => ({ p, e: pratEco(p) })).filter((x) => x.e.residuo > 0.004).sort((a, b) => (a.p.anno || a.p.scadenza || '').localeCompare(b.p.anno || b.p.scadenza || '') || b.e.residuo - a.e.residuo);
    if (!l.length) return null;
    const tot = r2(l.reduce((t, x) => t + x.e.residuo, 0)), cy = String(year());
    return h('section', { class: 'ns-alert cons-da-pagare' }, h('div', { class: 'cdp-h' }, h('b', {}, '⚠️ Pratiche consegnate da pagare (' + l.length + ') · ' + L.eur(tot))),
      h('div', { class: 'cdp-l' }, l.map(({ p, e }) => { const y = String(p.anno || '').trim() || String(p.scadenza || '').slice(0, 4); return h('a', { class: 'row', href: '#/professione/pratica/' + p.id }, h('span', { class: 't' }, (p.tipo || 'Pratica') + ' – ' + (lab('clienti', p.cliente) || '(senza cliente)') + (y ? ' · ' + y : ''), y && y < cy ? h('span', { class: 'note' }, ' (anno precedente)') : null), h('b', {}, L.eur(e.residuo) + ' da incassare' + (e.incassato > 0 ? ' (incassati ' + L.eur(e.incassato) + ')' : ''))); })));
  }

  /* ---------- Fattura elettronica per Aruba (XML FatturaPA) dalle note spese ---------- */
  const feCfg = () => {
    const fe = (db.settings.fe = db.settings.fe || { prefisso: 'FPR' });
    if (!Array.isArray(fe.clienti)) { // dati vecchi: un solo cliente -> elenco
      fe.clienti = fe.cliDen ? [{ id: uid(), den: fe.cliDen, piva: fe.cliPiva, cf: fe.cliCf, ind: fe.cliInd, cap: fe.cliCap, com: fe.cliCom, prov: fe.cliProv, cod: fe.cliCod, pec: fe.cliPec }] : [];
      ['cliDen', 'cliPiva', 'cliCf', 'cliInd', 'cliCap', 'cliCom', 'cliProv', 'cliCod', 'cliPec'].forEach((k) => delete fe[k]);
      if (fe.clienti[0]) fe.cliDef = fe.clienti[0].id;
    }
    return fe;
  };
  const feMancano = (fe, c) => (fe.cf && !/^([A-Z0-9]{16}|\d{11})$/.test(fe.cf) ? ['codice fiscale non valido (16 caratteri)'] : []).concat(fe.piva && !/^\d{11}$/.test(fe.piva) ? ['partita IVA non valida (11 cifre)'] : []).concat([['nome', 'nome'], ['cognome', 'cognome'], ['cf', 'codice fiscale'], ['piva', 'partita IVA'], ['indirizzo', 'indirizzo'], ['cap', 'CAP'], ['comune', 'comune'], ['iban', 'IBAN']].filter(([k]) => !String(fe[k] || '').trim()).map((x) => x[1]))
    .concat(c ? [['den', 'denominazione'], ['piva', 'partita IVA'], ['ind', 'indirizzo'], ['cap', 'CAP'], ['com', 'comune']].filter(([k]) => !String(c[k] || '').trim()).map((x) => 'cliente: ' + x[1]) : ['un cliente da fatturare']);
  const feNumero = (r, fe, yr) => {
    if (r.fatturaNum && String(r.fatturaAnno) === String(yr)) return +r.fatturaNum;
    const usati = rows('noteSpese').filter((x) => x.fatturaNum && String(x.fatturaAnno) === String(yr)).map((x) => +x.fatturaNum), base = String(fe.ultimoAnno) === String(yr) ? +fe.ultimo || 0 : 0;
    r.fatturaNum = Math.max(base, ...usati, 0) + 1; r.fatturaAnno = yr; r.updated = NOW(); return r.fatturaNum;
  };
  /* sceglie a quale cliente intestare le fatture (se ce n'è più d'uno chiede quale; il predefinito è già selezionato) */
  const feScegliCliente = (fe) => new Promise((res) => {
    if (fe.clienti.length <= 1) return res(fe.clienti[0] || null);
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const sel = h('select', {}, fe.clienti.map((c) => h('option', { value: c.id }, c.den || '(senza nome)')));
    sel.value = fe.clienti.some((c) => c.id === fe.cliDef) ? fe.cliDef : fe.clienti[0].id;
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, 'Intestare la fattura a…'), h('div', { class: 'fld' }, h('label', {}, 'Cliente'), sel),
      h('div', { class: 'dlg-btns' }, h('button', { type: 'button', onclick: () => { dlg.close(); res(null); } }, 'Annulla'), h('button', { type: 'button', class: 'pri', onclick: () => { dlg.close(); res(fe.clienti.find((c) => c.id === sel.value)); } }, 'Crea XML'))));
    dlg.showModal();
  });
  /* cartella fatture sul computer (solo Chrome/Edge): scelta una volta, poi i file vanno in <cartella>/<anno>/ */
  const feDirOk = () => typeof window.showDirectoryPicker === 'function';
  async function feSalvaInCartella(files, yr) {
    if (!feDirOk()) return false;
    try {
      const dir = await FILES.get('dirFatture'); if (!dir) return false;
      if ((await dir.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') return false;
      const sub = await dir.getDirectoryHandle(String(yr), { create: true });
      for (const f of files) { const fh = await sub.getFileHandle(f.name, { create: true }), w = await fh.createWritable(); await w.write(f.data); await w.close(); }
      return dir.name + '/' + yr;
    } catch (e) { return false; }
  }
  /* dati della fattura da ricopiare a mano su Aruba (nessun file) */
  function feDati(r) {
    const fe = feCfg(), yr = String(L.today().slice(0, 4)), k = nsCalc(r), n = feNumero({ ...r }, fe, yr);
    const cli = fe.clienti.find((c) => c.id === (r.fatturaCliente || fe.cliDef)) || fe.clienti[0] || {};
    const num = (v) => Number(v).toFixed(2).replace('.', ','), base = r2(k.tot + k.bollo);
    const righe = [['Numero fattura', (fe.prefisso || 'FPR') + ' ' + n + '/' + yr.slice(-2)], ['Data', L.fmtDate(L.today())], ['Cliente', cli.den || ''], ['P.IVA cliente', cli.piva || ''], ['Codice destinatario', cli.cod || ''],
      ['Riga 1 · descrizione', 'Compenso ispezione biologiche'], ['Riga 1 · importo', num(+r.ispezioni || 0)], ['Riga 2 · descrizione', 'Rimborso spese trasferta'], ['Riga 2 · importo', num(k.rimb)],
      ['Bollo virtuale', num(k.bollo)], ['Cassa EPAP 4% · imponibile', num(base)], ['Cassa EPAP 4% · importo', num(k.epap)], ['Totale documento', num(r2(base + k.epap))]];
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, 'Dati per la fattura · nota ' + (r.numero || '')),
      h('p', { class: 'note' }, 'Tocca "Copia" e incolla nel campo di Aruba. Natura IVA delle righe: N2.2.'),
      h('table', { class: 'tbl' }, ...righe.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, h('b', {}, b)), h('td', {}, btn('Copia', async (e) => { try { await navigator.clipboard.writeText(b); e.target.textContent = '✓'; } catch (x) { toast('Copia non riuscita'); } }, 'sm'))))),
      h('div', { class: 'dlg-btns' }, h('button', { type: 'button', class: 'pri', onclick: () => dlg.close() }, 'Chiudi'))));
    dlg.showModal();
  }
  async function feGenera(list) {
    const fe = feCfg();
    if (!list.length) return toast('Nessuna nota spese da fatturare');
    const cli = await feScegliCliente(fe); if (!cli && fe.clienti.length > 1) return;
    const cl = (v) => String(v || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    fe.cf = cl(fe.cf); fe.piva = cl(fe.piva).replace(/^IT(?=\d{11}$)/, ''); if (cli) { cli.piva = cl(cli.piva).replace(/^IT(?=\d{11}$)/, ''); cli.cf = cl(cli.cf); }
    const man = feMancano(fe, cli);
    if (man.length) { toast('Mancano i dati per la fattura elettronica: ' + man.join(', ')); location.hash = '#/impostazioni'; return; }
    const yr = String(L.today().slice(0, 4)), out = [], enc = new TextEncoder();
    for (const r of list.slice().sort((a, b) => String(a.dataNota || '').localeCompare(String(b.dataNota || '')))) {
      const k = nsCalc(r), n = feNumero(r, fe, yr), prog = String(+yr % 100) + String(n).padStart(3, '0');
      r.fatturaCliente = cli.id;
      const xml = L.buildFatturaPA({ prefisso: fe.prefisso || 'FPR', numero: n, anno: yr, data: L.today(), progressivo: prog, compenso: +r.ispezioni || 0, rimborso: k.rimb, bollo: k.bollo, epap: !r.noEpap, aliqCassa: 4,
        fornitore: { nome: fe.nome, cognome: fe.cognome, cf: fe.cf, piva: fe.piva, indirizzo: fe.indirizzo, cap: fe.cap, comune: fe.comune, prov: fe.prov, email: fe.email, regime: fe.regime || 'RF19', iban: fe.iban, banca: fe.banca },
        cliente: { den: cli.den, piva: cli.piva, cf: cli.cf, indirizzo: cli.ind, cap: cli.cap, comune: cli.com, prov: cli.prov, codDest: cli.cod, pec: cli.pec } });
      out.push({ name: 'IT' + String(fe.cf).trim() + '_' + prog + '.xml', data: enc.encode(xml), lab: (fe.prefisso || 'FPR') + ' ' + n + '/' + yr.slice(-2) + ' · nota ' + (r.numero || '?') });
    }
    save();
    const salvato = await feSalvaInCartella(out, yr);
    if (salvato) { /* già scritti nella cartella */ }
    else if (out.length === 1) await deliver(out[0].data, out[0].name, 'application/xml', true);
    else await deliver(L.zipStore(out.map((o) => ({ name: o.name, data: o.data }))), 'Fatture-Aruba-' + L.today() + '.zip', 'application/zip', true);
    route(); toast('Creati ' + out.length + ' file' + (salvato ? ' in ' + salvato : '') + ' per ' + cli.den + ': ' + out.map((o) => o.lab).join(', ') + '. Caricali su Aruba, poi segna «Fattura emessa il».');
  }
  function feSection() {
    const fe = feCfg(), box = h('div', {}), redraw = () => box.replaceWith(feSection());
    const inp = (o, k, lab, ph) => h('div', { class: 'fld' }, h('label', {}, lab), h('input', { type: 'text', value: o[k] || '', placeholder: ph || '', onchange: (e) => { o[k] = e.target.value.trim(); save(); if (k === 'den') { const t = e.target.closest('details'); if (t) t.querySelector('.t').textContent = (o.den || '(nuovo cliente)') + (fe.cliDef === o.id ? ' · predefinito' : ''); } } }));
    const fi = h('input', { type: 'file', accept: '.xml,.p7m,.xml.p7m', hidden: true, onchange: async (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try {
        let t = new TextDecoder('utf-8').decode(await f.arrayBuffer()); const i = t.indexOf('<?xml'), j = t.lastIndexOf('FatturaElettronica>'); if (i < 0 || j < 0) throw new Error('XML non trovato'); t = t.slice(i, j + 19);
        const d = new DOMParser().parseFromString(t, 'application/xml'), q = (ctx, tag) => { const el = ctx && ctx.getElementsByTagNameNS('*', tag)[0]; return el ? el.textContent.trim() : ''; };
        const ce = d.getElementsByTagNameNS('*', 'CedentePrestatore')[0], cc = d.getElementsByTagNameNS('*', 'CessionarioCommittente')[0], dt = d.getElementsByTagNameNS('*', 'DatiTrasmissione')[0], dp = d.getElementsByTagNameNS('*', 'DettaglioPagamento')[0];
        if (!ce || !cc) throw new Error('non è una fattura elettronica');
        Object.assign(fe, { nome: q(ce, 'Nome'), cognome: q(ce, 'Cognome'), cf: q(ce, 'CodiceFiscale'), piva: q(ce, 'IdCodice'), indirizzo: q(ce, 'Indirizzo'), cap: q(ce, 'CAP'), comune: q(ce, 'Comune'), prov: q(ce, 'Provincia'), email: q(ce, 'Email') || fe.email, regime: q(ce, 'RegimeFiscale') || 'RF19', iban: q(dp, 'IBAN') || fe.iban, banca: q(dp, 'IstitutoFinanziario') || fe.banca });
        const c = { den: q(cc, 'Denominazione') || [q(cc, 'Nome'), q(cc, 'Cognome')].join(' ').trim(), piva: q(cc, 'IdCodice'), cf: q(cc, 'CodiceFiscale'), ind: q(cc, 'Indirizzo'), cap: q(cc, 'CAP'), com: q(cc, 'Comune'), prov: q(cc, 'Provincia'), cod: q(dt, 'CodiceDestinatario'), pec: q(dt, 'PECDestinatario') };
        const ex = fe.clienti.find((x) => (c.piva && x.piva === c.piva) || (c.den && String(x.den).toLowerCase() === c.den.toLowerCase()));
        if (ex) Object.assign(ex, c); else { c.id = uid(); fe.clienti.push(c); if (!fe.cliDef) fe.cliDef = c.id; }
        const m = /^(\D*?)\s*(\d+)\s*\/\s*(\d{2,4})$/.exec(q(d, 'Numero')); if (m) { const an = m[3].length === 2 ? '20' + m[3] : m[3]; fe.prefisso = (m[1] || 'FPR').trim(); if (String(fe.ultimoAnno) !== an || +m[2] > (+fe.ultimo || 0)) { fe.ultimo = +m[2]; fe.ultimoAnno = an; } }
        save(); redraw(); toast('Dati compilati dalla fattura' + (m ? ' (ultimo numero: ' + m[2] + ')' : '') + '. Cliente: ' + c.den);
      } catch (err) { toast('Fattura non letta: ' + err.message); }
    } });
    box.append(h('h3', {}, 'Fattura elettronica (file XML per Aruba)'),
      h('p', { class: 'note' }, 'Servono per creare dalle note spese il file XML da caricare su Aruba. Restano nel tuo archivio, non fanno parte del programma. Puoi compilarli caricando l’XML di una tua fattura già emessa: legge i tuoi dati e aggiunge il cliente all’elenco.'),
      h('div', { class: 'bar' }, btn('📥 Compila da una mia fattura XML', () => fi.click(), 'pri'), fi),
      h('div', { class: 'set' }, inp(fe, 'nome', 'Nome'), inp(fe, 'cognome', 'Cognome'), inp(fe, 'cf', 'Codice fiscale'), inp(fe, 'piva', 'Partita IVA (senza IT)'), inp(fe, 'indirizzo', 'Indirizzo'), inp(fe, 'cap', 'CAP'), inp(fe, 'comune', 'Comune'), inp(fe, 'prov', 'Provincia (sigla)'), inp(fe, 'email', 'Email'), inp(fe, 'iban', 'IBAN'), inp(fe, 'banca', 'Banca')),
      h('h4', { class: 'api-h' }, 'Clienti da fatturare (' + fe.clienti.length + ')'),
      ...(fe.clienti.length ? [] : [h('p', { class: 'note' }, 'Nessun cliente: aggiungine uno o carica una tua fattura XML.')]),
      ...fe.clienti.map((c) => h('details', { class: 'inc-c' }, h('summary', {}, h('span', { class: 't' }, (c.den || '(nuovo cliente)') + (fe.cliDef === c.id ? ' · predefinito' : ''))),
        h('div', { class: 'set' }, inp(c, 'den', 'Denominazione'), inp(c, 'piva', 'Partita IVA (senza IT)'), inp(c, 'cf', 'Codice fiscale'), inp(c, 'ind', 'Indirizzo'), inp(c, 'cap', 'CAP'), inp(c, 'com', 'Comune'), inp(c, 'prov', 'Provincia (sigla)'), inp(c, 'cod', 'Codice destinatario (7 caratteri)', '0000000 se usa la PEC'), inp(c, 'pec', 'PEC destinatario (se non c’è il codice)')),
        h('div', { class: 'bar' }, ...(fe.cliDef === c.id ? [] : [btn('Rendi predefinito', () => { fe.cliDef = c.id; save(); redraw(); }, '')]),
          btn('🗑️ Elimina', () => { if (!confirm('Eliminare ' + (c.den || 'questo cliente') + ' dall’elenco?')) return; fe.clienti = fe.clienti.filter((x) => x.id !== c.id); if (fe.cliDef === c.id) fe.cliDef = (fe.clienti[0] || {}).id; save(); redraw(); }, '')))),
      h('div', { class: 'bar' }, btn('＋ Aggiungi cliente', () => { const c = { id: uid(), den: '' }; fe.clienti.push(c); if (!fe.cliDef) fe.cliDef = c.id; save(); redraw(); }, '')),
      h('h4', { class: 'api-h' }, 'Cartella dei file XML'),
      h('p', { class: 'note' }, feDirOk() ? 'Scegli la cartella delle fatture: i file XML vengono salvati da soli nella sottocartella dell’anno (es. …/Fatture/2026), che viene creata se manca. Il browser può chiedere una conferma all’apertura dell’app.' : 'Questo browser non può scrivere in una cartella: i file vanno nei Download. Per il salvataggio automatico usa Chrome o Edge su computer.'),
      h('div', { class: 'bar' }, ...(feDirOk() ? [btn('📁 Scegli cartella fatture', async () => { try { const d = await window.showDirectoryPicker({ mode: 'readwrite' }); await FILES.put('dirFatture', d); toast('Cartella impostata: ' + d.name); redraw(); } catch (e) { /* annullato */ } }, 'pri')] : []), h('span', { class: 'note', id: 'fe-dir' }, '')),
      h('h4', { class: 'api-h' }, 'Numerazione'),
      h('div', { class: 'set' }, inp(fe, 'prefisso', 'Prefisso numero', 'FPR'), inp(fe, 'ultimo', 'Ultimo numero già emesso', 'es. 5'), inp(fe, 'ultimoAnno', 'Nell’anno', String(year()))));
    FILES.get('dirFatture').then((d) => { const e = box.querySelector('#fe-dir'); if (e && d) e.textContent = 'Cartella attuale: ' + d.name; }).catch(() => {});
    return box;
  }

  /* Da incassare, diviso per categoria (tipo pratica) */
  function viewIncassi() {
    const cat = {}, an = {};
    for (const p of rows('pratiche')) {
      const e = pratEco(p); let due = e.residuo;
      if (!(e.dovuto > 0)) due = r2(rows('denunce').filter((x) => x.pratica === p.id && !x.pagato).reduce((t, x) => t + (+x.importo || 0), 0));
      if (!(due > 0.004)) continue;
      const k = (p.tipo || '').trim() || 'Senza categoria';
      (cat[k] = cat[k] || { tot: 0, l: [] }).tot += due; cat[k].l.push({ p, due });
      const ya = String(p.anno || '').trim() || String(p.scadenza || '').slice(0, 4) || 'Senza anno'; (an[ya] = an[ya] || { p: 0, f: 0, lp: [], lf: [] }).p += due; an[ya].lp.push({ p, due });
    }
    const fat = rows('fatture').filter((r) => !r.incassata && (+r.importo || 0) > 0);
    fat.forEach((r) => { const ya = String(r.data || '').slice(0, 4) || 'Senza anno'; (an[ya] = an[ya] || { p: 0, f: 0, lp: [], lf: [] }).f += +r.importo || 0; an[ya].lf.push(r); });
    const list = Object.entries(cat).sort((a, b) => b[1].tot - a[1].tot), anni = Object.entries(an).sort((a, b) => String(b[0]).localeCompare(String(a[0]))), cy = String(year());
    const totP = r2(list.reduce((t, [, c]) => t + c.tot, 0)), totF = r2(fat.reduce((t, r) => t + (+r.importo || 0), 0));
    if (!list.length && !fat.length) return null;
    const det = (title, tot, n, items) => h('details', { class: 'inc-c' }, h('summary', {}, h('span', { class: 't' }, title, h('span', { class: 'az-n' }, n)), h('b', {}, L.eur(r2(tot)))), h('div', { class: 'inc-l' }, items));
    return h('section', { class: 'pr-sec inc' }, h('div', { class: 'az-h' }, h('h3', {}, '💶 Da incassare per categoria')),
      anni.length ? h('div', {}, h('h4', { class: 'api-h' }, 'Da incassare per anno'), anni.map(([y, c]) => det((y < cy ? '⚠️ ' : '') + y + (y < cy ? ' – anni precedenti' : ''), c.p + c.f, c.lp.length + c.lf.length, [...c.lp.sort((a, b) => b.due - a.due).map(({ p, due }) => h('a', { class: 'row', href: '#/professione/pratica/' + p.id }, h('span', { class: 't' }, (p.tipo || 'Pratica') + ' – ' + (lab('clienti', p.cliente) || '(senza cliente)')), h('b', {}, L.eur(due)))), ...c.lf.map((r) => h('div', { class: 'row', tabindex: '0', onclick: () => openForm('fatture', r) }, h('span', { class: 't' }, ENT.fatture.title(r)), h('b', {}, L.eur(+r.importo || 0))))])), h('h4', { class: 'api-h' }, 'Per categoria')) : null,
      list.map(([k, c]) => det(k, c.tot, c.l.length, c.l.sort((a, b) => b.due - a.due).map(({ p, due }) => h('a', { class: 'row', href: '#/professione/pratica/' + p.id }, h('span', { class: 't' }, lab('clienti', p.cliente) || '(senza cliente)', ' ', h('span', { class: 'note' }, p.stato || '')), h('b', {}, L.eur(due)))))),
      fat.length ? det('Fatture emesse non incassate', totF, fat.length, fat.sort((a, b) => scadFatt(a).localeCompare(scadFatt(b))).map((r) => h('div', { class: 'row', tabindex: '0', onclick: () => openForm('fatture', r) }, h('span', { class: 't' }, ENT.fatture.title(r), scadFatt(r) ? h('span', { class: 'note' }, (fattStato(r).late ? ' · ⚠️ scaduta ' : ' · scade ') + L.fmtDate(scadFatt(r))) : null), h('b', {}, L.eur(+r.importo || 0))))) : null,
      h('p', { class: 'note' }, 'Pratiche: ' + L.eur(totP) + ' (compenso + spese rimborsabili − incassi; per l\u2019anagrafe apistica senza compenso, denunce non pagate).' + (fat.length ? ' Le fatture sono elencate a parte: se una fattura copre una pratica già conteggiata, non sommarle.' : '')));
  }

  /* PDF unico per il commercialista: indice dei versamenti + tutte le ricevute allegate in sequenza */
  async function pdfUnico(list, titolo) {
    toast('Preparo il PDF…');
    if (!window.PDFLib) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'vendor/pdf-lib.min.js'; sc.onload = res; sc.onerror = () => rej(new Error('libreria PDF non disponibile')); document.head.append(sc); });
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const items = list.slice().sort((a, b) => (a.data || '').localeCompare(b.data || ''));
    const san = (t) => String(t == null ? '' : t).replace(/[^\x20-\x7e\u00a0-\u00ff\u20ac\u2013\u2014\u2019\u2018\u201c\u201d]/g, '?');
    const out = await PDFDocument.create(), F = await out.embedFont(StandardFonts.Helvetica), FB = await out.embedFont(StandardFonts.HelveticaBold);
    // allegati
    const att = [];
    for (const r of items) {
      const a = { r, pages: [], note: r.pdf ? '' : r.link ? 'solo link cloud' : 'senza allegato' };
      if (r.pdf) {
        try {
          const blob = await FILES.get(r.id + ':pdf'); if (!blob) throw new Error('mancante');
          const bytes = new Uint8Array(await blob.arrayBuffer()), ty = (r.pdf.type || blob.type || '').toLowerCase();
          if (ty.includes('pdf') || /\.pdf$/i.test(r.pdf.name)) { const src = await PDFDocument.load(bytes, { ignoreEncryption: true }); a.pages = await out.copyPages(src, src.getPageIndices()); }
          else { const img = /png/.test(ty) ? await out.embedPng(bytes) : await out.embedJpg(bytes); const sc = Math.min(535 / img.width, 782 / img.height, 1); a.img = { img, w: img.width * sc, hh: img.height * sc }; a.pages = [null]; }
        } catch (e) { a.note = 'allegato non unibile (' + (e.message || e) + ')'; a.pages = []; }
      }
      att.push(a);
    }
    const ROWS = 34, nIdx = Math.max(1, Math.ceil(att.length / ROWS));
    let pageNo = nIdx + 1; att.forEach((a) => { a.start = a.pages.length ? pageNo : 0; pageNo += a.pages.length; });
    const tot = r2(items.reduce((t, r) => t + (+r.importo || 0), 0)), gr = {}; items.forEach((r) => { const g = vsGruppo(r.categoria); gr[g] = (gr[g] || 0) + (+r.importo || 0); });
    const eu = (x) => L.eur(r2(x)).replace(/\s/g, ' ');
    for (let p = 0; p < nIdx; p++) {
      const pg = out.addPage([595, 842]); let y = 800;
      if (p === 0) {
        pg.drawText(san('Versamenti e spese professionali'), { x: 40, y, size: 18, font: FB }); y -= 22; pg.drawText(san(titolo + ' · generato il ' + L.fmtDate(L.today())), { x: 40, y, size: 10, font: F, color: rgb(0.35, 0.35, 0.35) }); y -= 18;
        pg.drawText(san('Totale ' + eu(tot) + '   ·   ' + Object.entries(gr).map(([k, v]) => k + ' ' + eu(v)).join('   ·   ')), { x: 40, y, size: 10, font: FB }); y -= 26;
      } else y -= 10;
      const hdr = [['N.', 40], ['Data', 62], ['Categoria / descrizione', 125], ['Importo', 435], ['Pag.', 505]];
      hdr.forEach(([t, x]) => pg.drawText(t, { x, y, size: 9, font: FB })); y -= 5; pg.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.7, color: rgb(0.2, 0.2, 0.2) }); y -= 14;
      att.slice(p * ROWS, (p + 1) * ROWS).forEach((a, i) => {
        const r = a.r, n = p * ROWS + i + 1, desc = [r.categoria, r.descrizione].filter(Boolean).join(' – ');
        pg.drawText(String(n), { x: 40, y, size: 9, font: F }); pg.drawText(san(r.data ? L.fmtDate(r.data) : ''), { x: 62, y, size: 9, font: F });
        let dd = san(desc); if (F.widthOfTextAtSize(dd, 9) > 300) { while (dd.length > 3 && F.widthOfTextAtSize(dd + '...', 9) > 300) dd = dd.slice(0, -1); dd += '...'; } pg.drawText(dd, { x: 125, y, size: 9, font: F }); pg.drawText(san(eu(+r.importo || 0)), { x: 435, y, size: 9, font: F });
        pg.drawText(san(a.start ? String(a.start) : '—'), { x: 505, y, size: 9, font: F, color: a.start ? rgb(0, 0, 0) : rgb(0.6, 0.3, 0.1) });
        if (a.note) { y -= 11; pg.drawText(san(a.note), { x: 125, y, size: 7.5, font: F, color: rgb(0.6, 0.3, 0.1) }); }
        y -= 17;
      });
    }
    for (const a of att) {
      if (a.img) { const pg = out.addPage([595, 842]); pg.drawImage(a.img.img, { x: (595 - a.img.w) / 2, y: (842 - a.img.hh) / 2, width: a.img.w, height: a.img.hh }); }
      else a.pages.forEach((pp) => out.addPage(pp));
    }
    const bytes = await out.save();
    await deliver(bytes, 'Versamenti-' + String(titolo).replace(/\W+/g, '-').replace(/^-|-$/g, '') + '.pdf', 'application/pdf');
    toast('PDF pronto: ' + out.getPageCount() + ' pagine');
  }

  function viewVersamenti() {
    const all = rows('versamenti'), cur = String(new Date().getFullYear());
    const anni = [...new Set([cur, ...all.map(vsAnno).filter(Boolean)])].sort().reverse();
    if (!ui.vy || (ui.vy !== 'tutti' && !anni.includes(ui.vy))) ui.vy = cur;
    const list = all.filter((r) => ui.vy === 'tutti' || vsAnno(r) === ui.vy).sort((a, b) => (b.data || '').localeCompare(a.data || ''));
    const tot = (g) => r2(list.filter((r) => !g || vsGruppo(r.categoria) === g).reduce((t, r) => t + (+r.importo || 0), 0));
    const byCat = {}; list.forEach((r) => { const k = (r.categoria || 'Senza categoria').trim(); (byCat[k] = byCat[k] || { n: 0, t: 0 }); byCat[k].n++; byCat[k].t += +r.importo || 0; });
    const cats = Object.entries(byCat).sort((a, b) => b[1].t - a[1].t), T = tot();
    const csv = () => { const q = (x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"'; deliver('\ufeffData;Categoria;Gruppo;Descrizione;Importo;Anno competenza;Allegato\n' + list.slice().reverse().map((r) => [r.data, r.categoria, vsGruppo(r.categoria), r.descrizione, String(r.importo || 0).replace('.', ','), vsAnno(r), r.pdf && r.pdf.name].map(q).join(';')).join('\n'), 'versamenti-' + ui.vy + '.csv', 'text/csv'); };
    const fi = h('input', { type: 'file', accept: '.json', hidden: true });
    fi.addEventListener('change', async () => {
      try {
        const j = JSON.parse(await fi.files[0].text()); let add = 0, dup = 0, pdf = 0;
        for (const it of (j.versamenti || [])) {
          const { _file, ...rec } = it;
          if (rows('versamenti').some((x) => x.data === rec.data && x.categoria === rec.categoria && +x.importo === +rec.importo)) { dup++; continue; }
          rec.id = uid(); rec.updated = NOW();
          if (_file && _file.b64) { const bin = atob(_file.b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); await FILES.put(rec.id + ':pdf', new Blob([u], { type: _file.type || 'application/pdf' })); rec.pdf = { name: _file.name, size: u.length, type: _file.type || 'application/pdf' }; pdf++; }
          rows('versamenti').push(rec); add++;
        }
        save(); route(); toast(add + ' versamenti importati (' + pdf + ' PDF)' + (dup ? ', ' + dup + ' già presenti' : ''));
      } catch (e) { toast('Importazione non riuscita: ' + e.message); }
    });
    return h('div', {}, h('div', { class: 'bar' }, btn('+ Nuovo versamento', () => openForm('versamenti', null), 'pri'), btn('📥 Importa da file', () => fi.click(), ''), list.length ? btn('⬇️ Esporta CSV', csv, '') : null, list.length ? btn('🖨️ PDF unico per il commercialista', () => pdfUnico(list, ui.vy === 'tutti' ? 'tutti gli anni' : ui.vy).catch((e) => toast('PDF non riuscito: ' + (e.message || e))), '') : null, fi),
      h('div', { class: 'chips' }, anni.concat(['tutti']).map((a) => h('a', { class: 'chip' + (ui.vy === a ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); ui.vy = a; route(); } }, a === 'tutti' ? 'Tutti gli anni' : a))),
      tiles([['Totale pagato', L.eur(T)], ['Contributi (EPAP…)', L.eur(tot('Contributi'))], ['Imposte', L.eur(tot('Imposte'))], ['Altre spese', L.eur(tot('Spese'))]]),
      !list.length ? h('div', { class: 'empty' }, 'Nessun versamento' + (ui.vy === 'tutti' ? '' : ' nel ' + ui.vy) + '. Registra EPAP, assicurazione professionale, imposte e altre spese con «+ Nuovo versamento», e allega il PDF della ricevuta.') : h('div', {},
        h('h3', {}, 'Per categoria'),
        h('div', { class: 'vs-cat' }, cats.map(([k, v]) => h('div', { class: 'vs-r' }, h('span', { class: 't' }, k, h('span', { class: 'az-n' }, v.n)), h('b', {}, L.eur(r2(v.t))), h('div', { class: 'vs-bar' }, h('i', { style: 'width:' + Math.max(2, Math.round(v.t / T * 100)) + '%' }))))),
        h('h3', {}, 'Elenco'),
        h('div', { class: 'list' }, list.map((r) => h('article', { class: 'card', tabindex: '0', onclick: () => openForm('versamenti', r), onkeydown: (e) => { if (e.key === 'Enter') openForm('versamenti', r); } },
          h('div', { class: 'card-t card-tp' }, h('span', {}, r.categoria || 'Versamento'), h('b', {}, L.eur(+r.importo || 0))),
          h('div', { class: 'card-m' }, [r.data ? L.fmtDate(r.data) : '', r.descrizione, r.anno && String(r.anno) !== (r.data || '').slice(0, 4) ? 'competenza ' + r.anno : ''].filter(Boolean).join(' · ')),
          h('div', { class: 'card-a' }, tag(vsGruppo(r.categoria), vsGruppo(r.categoria) === 'Imposte' ? 'warn' : vsGruppo(r.categoria) === 'Contributi' ? 'info' : ''),
            r.pdf ? h('button', { type: 'button', class: 'vs-pdf', onclick: (e) => { e.stopPropagation(); openDoc(r.id + ':pdf', r.pdf); } }, '📎 Ricevuta') : null,
            r.link ? h('a', { class: 'vs-pdf', href: r.link, target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, '🔗 Cloud') : null))))),
      h('p', { class: 'note' }, 'I PDF restano salvati solo su questo dispositivo (non nel backup né nella sincronizzazione): tieni una copia anche su cloud e, se vuoi, incolla il link nel versamento. Il totale per gruppo (Contributi / Imposte / Altre spese) è dedotto dal nome della categoria.'));
  }

  /* ---------- Calendario scuola + Google Calendar (due vie) ---------- */
  const G_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.calendarlist.readonly', G_NAME = 'Verifiche classi';
  let gTok = null;
  function gToken() {
    const cid = (db.settings.gClientId || '').trim(); if (!cid) return Promise.reject(new Error('manca il Client ID Google'));
    if (gTok && gTok.exp > Date.now() + 30000) return Promise.resolve(gTok.t);
    const load = window.google && google.accounts && google.accounts.oauth2 ? Promise.resolve() : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.onload = res; sc.onerror = () => rej(new Error('Google non raggiungibile (sei online?)')); document.head.append(sc); });
    return load.then(() => new Promise((res, rej) => {
      const tc = google.accounts.oauth2.initTokenClient({ client_id: cid, scope: G_SCOPE, callback: (r) => { if (r.error) return rej(new Error(r.error_description || r.error)); gTok = { t: r.access_token, exp: Date.now() + (+r.expires_in || 3600) * 1000 }; res(gTok.t); }, error_callback: (e) => rej(new Error((e && (e.message || e.type)) || 'accesso annullato')) });
      tc.requestAccessToken({ prompt: db.settings.gOk ? '' : 'consent' });
    }));
  }
  async function gApi(path, method, body) {
    const t = await gToken();
    const r = await fetch('https://www.googleapis.com/calendar/v3' + path, { method: method || 'GET', headers: Object.assign({ Authorization: 'Bearer ' + t }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    if (r.status === 204 || r.status === 410) return {};
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && (j.error.message || j.error.status)) || ('errore ' + r.status)); return j;
  }
  /* appena salvi o elimini una verifica la mando in automatico a Google Calendar (se hai già collegato Google almeno una volta); se Google chiede di nuovo il permesso lo dico */
  let gBusy = 0;
  const gAuto = () => { if (gBusy || !db.settings.gClientId) return; if (!db.settings.gOk) return toast('Per mandare le verifiche su Google tocca una volta “Sincronizza con Google” in Scuola → Calendario');
    gBusy = 1; setTimeout(() => gSync().catch((e) => toast('Verifica salvata, ma non ancora su Google (' + (e.message || e) + '). Tocca “Sincronizza con Google” in Scuola → Calendario.')).finally(() => { gBusy = 0; }), 400); };
  async function gSync() {
    const GC = window.GCal; if (!GC) throw new Error('modulo calendario non caricato');
    await gToken(); db.settings.gOk = 1;
    let calId = db.settings.gCalId;
    if (calId) { try { await gApi('/calendars/' + encodeURIComponent(calId)); } catch (e) { calId = ''; } }
    if (!calId) {
      const l = await gApi('/users/me/calendarList?minAccessRole=owner&maxResults=250');
      const f = (l.items || []).find((c) => c.summary === G_NAME);
      calId = f ? f.id : (await gApi('/calendars', 'POST', { summary: G_NAME, timeZone: GC.TZ, description: 'Verifiche e impegni di classe – sincronizzato con Gestionale Agronomo' })).id;
      db.settings.gCalId = calId;
    }
    const base = '/calendars/' + encodeURIComponent(calId) + '/events', ev = []; let pt = '';
    const t0 = new Date(Date.now() - 150 * 864e5).toISOString(), t1 = new Date(Date.now() + 500 * 864e5).toISOString();
    do { const j = await gApi(base + '?singleEvents=true&showDeleted=true&maxResults=250&timeMin=' + encodeURIComponent(t0) + '&timeMax=' + encodeURIComponent(t1) + (pt ? '&pageToken=' + pt : '')); ev.push(...(j.items || [])); pt = j.nextPageToken || ''; } while (pt);
    const items = GC.localItems({ classi: rows('classi'), verifiche: rows('verifiche'), impegni: rows('impegni') }), ops = GC.plan(items, ev, db.meta.deleted);
    const rec = (it) => byId(it.ek, it.id), mark = (it, e) => { const r = rec(it); if (r) { r.gcalId = e.id; r.gsync = e.updated || ''; r.gat = NOW(); } };
    const c = { su: 0, giu: 0, nuove: 0, tolte: 0 };
    for (const it of ops.create) { const e = await gApi(base, 'POST', GC.eventBody(it)); mark(it, e); c.su++; }
    for (const { it, e } of ops.link) mark(it, e);
    for (const { it, e } of ops.push) { const r = await gApi(base + '/' + encodeURIComponent(e.id), 'PATCH', GC.eventBody(it)); mark(it, r); c.su++; }
    for (const { it, e } of ops.pull) {
      const r = rec(it); if (!r) continue; r.data = e.data; if (it.ek === 'impegni') { r.ora = e.ora; if (e.summary) r.titolo = e.summary; } r.updated = NOW(); r.gcalId = e.id; r.gsync = e.updated; r.gat = r.updated; c.giu++;
    }
    for (const it of ops.delLocal) { const r = rec(it); if (!r) continue; if (it.ek === 'verifiche') { r.data = ''; r.updated = NOW(); delete r.gcalId; delete r.gsync; delete r.gat; } else { tombstone('impegni', r.id); db.data.impegni = rows('impegni').filter((x) => x.id !== r.id); } c.tolte++; }
    for (const e of ops.delRemote) await gApi(base + '/' + encodeURIComponent(e.id), 'DELETE');
    for (const e of ops.importNew) {
      const r = { id: uid(), titolo: e.summary || 'Verifica', tipo: 'Verifica', classe: GC.matchClasse(e.summary, rows('classi')), data: e.data, ora: e.ora, stato: 'Da fare', note: e.description && e.description !== 'Gestionale Agronomo' ? e.description : '', updated: NOW() };
      rows('impegni').push(r);
      const u = await gApi(base + '/' + encodeURIComponent(e.id), 'PATCH', { extendedProperties: { private: { [GC.KEY]: 'impegni:' + r.id } } }); r.gcalId = e.id; r.gsync = u.updated || e.updated; r.gat = NOW(); c.nuove++;
    }
    db.settings.gLast = NOW(); save(); route();
    toast('Google Calendar: ' + c.su + ' inviate · ' + c.giu + ' aggiornate da Google · ' + c.nuove + ' nuove da Google' + (c.tolte ? ' · ' + c.tolte + ' tolte' : ''));
  }
  /* ---------- Ore extra e time sheet (attività oltre orario d'obbligo) ---------- */
  function viewOreExtra() {
    const TS = window.TimeSheet; const all = rows('oreExtra');
    const annoDi = (r) => (TS ? TS.annoScol(r.data) : '');
    const anni = [...new Set(all.map(annoDi).filter(Boolean))].sort().reverse();
    if (!ui.oeAnno || (anni.length && !anni.includes(ui.oeAnno))) ui.oeAnno = anni[0] || (L.today().slice(5, 7) >= '09' ? L.today().slice(0, 4) + '/' + (+L.today().slice(0, 4) + 1) : (+L.today().slice(0, 4) - 1) + '/' + L.today().slice(0, 4));
    const progs = [...new Set(all.filter((r) => annoDi(r) === ui.oeAnno).map((r) => r.progetto || '').filter(Boolean))];
    if (ui.oeProg && !progs.includes(ui.oeProg)) ui.oeProg = '';
    const rr = all.filter((r) => annoDi(r) === ui.oeAnno && (!ui.oeProg || r.progetto === ui.oeProg)).sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.dalle || '').localeCompare(a.dalle || ''));
    const tot = TS ? TS.totMin(rr) : 0, st = db.settings;
    const set = (k) => (ev) => { st[k] = ev.target.value; save(); };
    const inp = (l, k, ph) => h('label', { class: 'nf' }, h('small', {}, l), h('input', { type: 'text', value: st[k] || '', placeholder: ph || '', onchange: set(k) }));
    const pdf = async () => {
      try {
        toast('Preparo il time sheet…');
        const need = (src, test) => test() ? 0 : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error('file ' + src + ' non disponibile')); document.head.append(sc); });
        await need('vendor/pdf-lib.min.js', () => window.PDFLib); await need('timesheet.js', () => window.TimeSheet);
        if (!rr.length) return toast('Nessuna attività da inserire');
        const prog = ui.oeProg || progs[0] || '';
        const bytes = await window.TimeSheet.build({ anno: ui.oeAnno, cognome: st.tsCognome, nome: st.tsNome, progetto: prog, dirigente: st.tsDirigente, righe: rr }, window.PDFLib);
        await deliver(bytes, 'Time-sheet-' + ui.oeAnno.replace('/', '-') + (prog ? '-' + prog.replace(/[^\w]+/g, '_').slice(0, 30) : '') + '.pdf', 'application/pdf');
        toast('Time sheet pronto');
      } catch (e) { toast('PDF non riuscito: ' + (e.message || e)); }
    };
    const chips = (items, cur, fn) => h('div', { class: 'chips' }, items.map(([k, l]) => h('a', { class: 'chip' + (cur === k ? ' on' : ''), href: 'javascript:void(0)', onclick: (ev) => { ev.preventDefault(); fn(k); route(); } }, l)));
    const list = rr.length ? h('div', {}, rr.map((r) => h('div', { class: 'row', tabindex: '0', onclick: () => openForm('oreExtra', r), onkeydown: (ev) => { if (ev.key === 'Enter') openForm('oreExtra', r); } },
      h('span', { class: 'date' }, r.data ? L.fmtDate(r.data) : '—'), h('span', { class: 't' }, r.attivita || 'Attività', h('div', { class: 'note' }, [(r.dalle || '?') + '–' + (r.alle || '?'), r.progetto].filter(Boolean).join(' · '))),
      h('b', {}, TS ? TS.fmtOre(TS.minRiga(r)) : '')))) : h('p', { class: 'note' }, 'Nessuna attività per questo anno scolastico. Registra ogni attività oltre l\'orario d\'obbligo con data e orari.');
    if (!TS) { const sc = document.createElement('script'); sc.src = 'timesheet.js'; sc.onload = () => route(); document.head.append(sc); }
    return h('div', { class: 'pr' },
      anni.length > 1 && chips(anni.map((a) => [a, 'A.S. ' + a]), ui.oeAnno, (k) => { ui.oeAnno = k; ui.oeProg = ''; }),
      progs.length > 1 && chips([['', 'Tutti i progetti'], ...progs.map((x) => [x, x])], ui.oeProg || '', (k) => { ui.oeProg = k; }),
      h('div', { class: 'tiles' }, h('div', { class: 'tile' }, h('b', {}, TS ? TS.fmtOre(tot) : '—'), h('span', {}, 'Totale ore · A.S. ' + ui.oeAnno)), h('div', { class: 'tile' }, h('b', {}, String(rr.length)), h('span', {}, 'Attività'))),
      h('div', { class: 'bar az-act' }, btn('+ Attività', () => openForm('oreExtra', null, ui.oeProg ? { progetto: ui.oeProg } : (progs.length === 1 ? { progetto: progs[0] } : undefined)), 'pri'), btn('📄 Genera time sheet PDF', pdf, '')),
      h('section', { class: 'pr-sec' }, h('div', { class: 'az-h' }, h('h3', {}, 'Attività', h('span', { class: 'az-n' }, rr.length))), list),
      h('section', { class: 'pr-sec' }, h('div', { class: 'az-h' }, h('h3', {}, 'Dati per l\'intestazione')),
        h('div', { class: 'api-top' }, inp('Cognome', 'tsCognome'), inp('Nome', 'tsNome'), inp('Dirigente scolastico', 'tsDirigente', 'Prof.ssa Nome Cognome')),
        h('p', { class: 'note' }, 'Restano solo su questo dispositivo/database. Le firme si mettono a mano sul foglio stampato.')));
  }

  /* ---------- Spesa con alimenti a basso indice glicemico ---------- */
  /* Elenco indicativo di alimenti generalmente adatti a tenere bassa la glicemia (g = molto adatti, m = da usare con porzioni misurate). */
  const SPESA_GLIC = [
    ['Verdura', [['Spinaci', 'g'], ['Zucchine', 'g'], ['Broccoli', 'g'], ['Cavolfiore', 'g'], ['Cavolo / verza', 'g'], ['Insalate e rucola', 'g'], ['Finocchi', 'g'], ['Peperoni', 'g'], ['Melanzane', 'g'], ['Pomodori', 'g'], ['Funghi', 'g'], ['Asparagi', 'g'], ['Carciofi', 'g'], ['Fagiolini', 'g'], ['Cetrioli', 'g'], ['Bietole', 'g']]],
    ['Legumi', [['Lenticchie', 'g'], ['Ceci', 'g'], ['Fagioli', 'g'], ['Piselli', 'g'], ['Edamame / soia', 'g']]],
    ['Proteine', [['Uova', 'g'], ['Pesce azzurro', 'g'], ['Salmone', 'g'], ['Tonno al naturale', 'g'], ['Pollo / tacchino', 'g'], ['Carne magra', 'g'], ['Tofu', 'g']]],
    ['Latticini', [['Yogurt greco bianco', 'g'], ['Ricotta', 'g'], ['Mozzarella', 'g'], ['Parmigiano', 'g'], ['Kefir non zuccherato', 'g']]],
    ['Cereali e pane', [['Farro', 'g'], ['Orzo perlato', 'g'], ['Fiocchi d’avena integrali', 'g'], ['Pasta integrale', 'm'], ['Quinoa', 'm'], ['Riso basmati / integrale', 'm'], ['Pane integrale o di segale', 'm']]],
    ['Frutta', [['Frutti di bosco', 'g'], ['Fragole', 'g'], ['Mele', 'g'], ['Pere', 'g'], ['Agrumi', 'g'], ['Kiwi', 'g'], ['Pesche / albicocche', 'm'], ['Ciliegie', 'm']]],
    ['Frutta secca e semi', [['Noci', 'g'], ['Mandorle', 'g'], ['Nocciole', 'g'], ['Semi di chia', 'g'], ['Semi di lino', 'g'], ['Semi di zucca', 'g']]],
    ['Condimenti', [['Olio extravergine', 'g'], ['Aceto', 'g'], ['Spezie ed erbe', 'g'], ['Cacao amaro', 'g'], ['Cioccolato fondente ≥85%', 'm']]],
  ];
  /* ---------- Scansione codice a barre ---------- */
  function openScan(mode) {
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    let stream = null, stop = false, reader = null;
    const B = () => window.Barcode;
    const need = (src, test) => test() ? 0 : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error('file ' + src + ' non disponibile')); document.head.append(sc); });
    const halt = () => { stop = true; try { if (reader) reader.reset(); } catch (e) { /* già chiuso */ } if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; };
    const out = h('div'), msg = h('p', { class: 'note' }, 'Inquadra il codice a barre.');
    const video = h('video', { class: 'scan-vid', playsinline: true, muted: true, autoplay: true });
    const man = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'oppure scrivi il codice', 'aria-label': 'Codice a barre' });
    const close = () => { halt(); dlg.close(); };
    dlg.addEventListener('close', halt, { once: true });
    const finestra = (p, noto) => {
      const sem = B().semaforo(p), [ic, tx] = B().SEM[sem];
      const val = (l, v) => (v === '' || v == null ? l + ' n.d.' : l + ' ' + v + ' g');
      const inDisp = p.barcode && rows('dispensa').find((x) => x.barcode === p.barcode);
      const scad = h('input', { type: 'date', 'aria-label': 'Scadenza' });
      const addDisp = () => {
        if (inDisp) { inDisp.quantita = (+inDisp.quantita || 0) + 1; if (scad.value) inDisp.scadenza = scad.value; inDisp.updated = NOW(); }
        else rows('dispensa').push({ id: uid(), nome: p.nome + (p.marca ? ' – ' + p.marca : ''), luogo: 'Dispensa', quantita: 1, scadenza: scad.value || '', categoria: 'Altro', barcode: p.barcode, sem, updated: NOW() });
        save(); close(); route(); toast(inDisp ? 'Quantità aumentata' : 'Aggiunto in dispensa');
      };
      const add = (preso) => {
        const nota = [val('Carbo', p.carbo), val('Zuccheri', p.zuccheri)].join(' · ') + ' /100 g';
        rows('spesaArt').push({ id: uid(), nome: p.nome + (p.marca ? ' – ' + p.marca : ''), categoria: 'Altro', barcode: p.barcode, sem, nota, preso, updated: NOW() });
        save(); close(); route(); toast(preso ? 'Segnato come preso' : 'Aggiunto alla lista');
      };
      out.replaceChildren(h('div', { class: 'scan-res scan-' + sem },
        h('div', { class: 'scan-sem' }, ic + ' ' + tx), h('b', {}, p.nome), p.marca && h('div', { class: 'note' }, p.marca),
        h('div', { class: 'note' }, [val('Carboidrati', p.carbo), val('di cui zuccheri', p.zuccheri), val('Fibre', p.fibre), p.nutri && 'Nutri-Score ' + p.nutri].filter(Boolean).join(' · ') + ' (per 100 g/ml)'),
        h('p', { class: 'note' }, 'Indicazione orientativa dall’etichetta, non è l’indice glicemico.' + (noto ? ' Dati salvati sul dispositivo.' : '')),
        mode === 'dispensa' ? h('label', { class: 'nf' }, h('small', {}, 'Scadenza (facoltativa)'), scad) : (inDisp && h('p', { class: 'note' }, '🥫 Ne hai già ' + inDisp.quantita + ' in ' + (inDisp.luogo || 'dispensa').toLowerCase() + '.')),
        h('div', { class: 'dlg-btns' }, mode === 'dispensa' ? btn(inDisp ? '+ 1 in dispensa' : '+ In dispensa', addDisp, 'pri') : [btn('✔ Già preso', () => add(true), 'pri'), btn('+ In lista', () => add(false), '')], btn('Scansiona altro', () => { out.replaceChildren(); msg.textContent = 'Inquadra il codice a barre.'; avvia(); }, ''))));
    };
    const cerca = async (code) => {
      halt(); code = String(code).replace(/\s+/g, '');
      if (!B().valido(code)) { msg.textContent = 'Codice ' + code + ' non valido: riprova.'; return avvia(); }
      msg.textContent = 'Cerco ' + code + '…';
      const loc = rows('prodotti').find((x) => x.barcode === code);
      if (loc) { loc.ultima = L.today(); loc.updated = NOW(); save(); msg.textContent = ''; return finestra(loc, true); }
      let p = null;
      try {
        const rs = await fetch('https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) + '.json?fields=product_name,product_name_it,brands,nutriments,nutriscore_grade,quantity');
        p = B().daOFF(await rs.json(), code);
      } catch (e) { msg.textContent = 'Nessuna connessione: inserisci i dati a mano.'; }
      if (!p) { msg.textContent = 'Prodotto non trovato nel database: inseriscilo una volta a mano.'; halt(); close(); return openForm('prodotti', null, { barcode: code, ultima: L.today() }); }
      p.ultima = L.today(); rows('prodotti').push(Object.assign({ id: uid(), updated: NOW() }, p)); save();
      msg.textContent = ''; finestra(p, false);
    };
    async function avvia() {
      stop = false;
      try {
        await need('barcode.js', () => window.Barcode);
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('fotocamera non disponibile');
        if ('BarcodeDetector' in window) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
          video.srcObject = stream; await video.play();
          const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
          const loop = async () => { if (stop) return; try { const f = await det.detect(video); if (f.length) return cerca(f[0].rawValue); } catch (e) { /* frame non pronto */ } setTimeout(loop, 250); };
          loop();
        } else {
          await need('vendor/zxing.min.js', () => window.ZXing);
          const Z = window.ZXing, hints = new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]]]);
          reader = new Z.BrowserMultiFormatReader(hints);
          reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video, (res) => { if (res && !stop) cerca(res.getText()); });
        }
      } catch (e) { msg.textContent = 'Fotocamera non utilizzabile (' + (e.message || e) + '). Scrivi il codice qui sotto.'; }
    }
    dlg.append(h('form', { class: 'dlg-in', method: 'dialog', onsubmit: (ev) => { ev.preventDefault(); if (man.value.trim()) cerca(man.value); } },
      h('h2', {}, '📷 Scansiona prodotto'), video, msg, h('div', { class: 'scan-man' }, man, btn('Cerca', () => man.value.trim() && cerca(man.value), '')), out,
      h('div', { class: 'dlg-btns' }, btn('Chiudi', close, ''))));
    dlg.showModal(); avvia();
  }

  /* ---------- Dispensa: cosa ho in casa ---------- */
  function viewDispensa() {
    const B = window.Barcode, T = L.today();
    if (!B) { const sc = document.createElement('script'); sc.src = 'barcode.js'; sc.onload = () => route(); document.head.append(sc); }
    const tutti = rows('dispensa').filter((x) => (+x.quantita || 0) > 0 || true);
    const giorni = (r) => (r.scadenza ? Math.round((new Date(r.scadenza + 'T12:00:00') - new Date(T + 'T12:00:00')) / 864e5) : null);
    const scad = tutti.filter((x) => giorni(x) != null && giorni(x) < 0), presto = tutti.filter((x) => giorni(x) != null && giorni(x) >= 0 && giorni(x) <= 7);
    if (ui.dpSem == null) ui.dpSem = '';
    const lista = tutti.filter((x) => !ui.dpSem || x.sem === ui.dpSem).sort((a, b) => (a.scadenza || '9999').localeCompare(b.scadenza || '9999') || (a.nome || '').localeCompare(b.nome || ''));
    const cnt = (k) => tutti.filter((x) => x.sem === k).length;
    const cambia = (r, d) => {
      const q = (+r.quantita || 0) + d;
      if (q > 0) { r.quantita = q; r.updated = NOW(); save(); return route(); }
      if (confirm('“' + r.nome + '” è finito. Lo metto in lista della spesa?')) {
        if (!rows('spesaArt').some((x) => (x.nome || '').toLowerCase() === (r.nome || '').toLowerCase() && !x.preso)) rows('spesaArt').push({ id: uid(), nome: r.nome, categoria: r.categoria || 'Altro', barcode: r.barcode || '', sem: r.sem || '', preso: false, updated: NOW() });
      }
      tombstone('dispensa', r.id); db.data.dispensa = rows('dispensa').filter((x) => x.id !== r.id); save(); route();
    };
    const badge = (r) => { const g = giorni(r); if (g == null) return null; const [cl, tx] = g < 0 ? ['dp-r', 'scaduto da ' + -g + ' g'] : g === 0 ? ['dp-r', 'scade oggi'] : g <= 7 ? ['dp-g', 'scade tra ' + g + ' g'] : ['dp-v', L.fmtDate(r.scadenza)]; return h('span', { class: 'dp-b ' + cl }, tx); };
    const riga = (r) => h('div', { class: 'row dp-row', tabindex: '0', onclick: () => openForm('dispensa', r) },
      h('span', { class: 't' }, (r.sem && B ? B.SEM[r.sem][0] + ' ' : '') + r.nome, h('div', { class: 'note' }, [badge(r), r.nota].filter(Boolean))),
      h('span', { class: 'dp-q', onclick: (ev) => ev.stopPropagation() }, h('button', { class: 'sm', 'aria-label': 'Uno in meno', onclick: () => cambia(r, -1) }, '−'), h('b', {}, String(+r.quantita || 0)), h('button', { class: 'sm', 'aria-label': 'Uno in più', onclick: () => cambia(r, 1) }, '+')));
    const luoghi = ['Frigo', 'Freezer', 'Dispensa'].filter((l) => lista.some((x) => (x.luogo || 'Dispensa') === l));
    const chip = (k, l) => h('a', { class: 'chip' + (ui.dpSem === k ? ' on' : ''), href: 'javascript:void(0)', onclick: (ev) => { ev.preventDefault(); ui.dpSem = k; route(); } }, l);
    return h('div', { class: 'pr' },
      h('div', { class: 'tiles' }, h('div', { class: 'tile' }, h('b', {}, String(tutti.length)), h('span', {}, 'Articoli')), h('div', { class: 'tile' + (scad.length ? ' dp-alert' : '') }, h('b', {}, String(scad.length)), h('span', {}, 'Scaduti')), h('div', { class: 'tile' }, h('b', {}, String(presto.length)), h('span', {}, 'In scadenza (7 gg)'))),
      h('div', { class: 'bar az-act' }, btn('📷 Scansiona e aggiungi', () => openScan('dispensa'), 'pri'), btn('+ A mano', () => openForm('dispensa', null), ''), btn('🛒 Vai alla spesa', () => { location.hash = '#/casa/spesaArt'; }, '')),
      tutti.length > 0 && h('div', { class: 'chips' }, chip('', 'Tutti (' + tutti.length + ')'), chip('v', '🟢 Adatti (' + cnt('v') + ')'), chip('g', '🟡 Moderazione (' + cnt('g') + ')'), chip('r', '🔴 Da limitare (' + cnt('r') + ')')),
      lista.length ? luoghi.map((l) => h('section', { class: 'pr-sec' }, h('div', { class: 'az-h' }, h('h3', {}, l, h('span', { class: 'az-n' }, lista.filter((x) => (x.luogo || 'Dispensa') === l).length))), lista.filter((x) => (x.luogo || 'Dispensa') === l).map(riga)))
        : h('section', { class: 'pr-sec' }, h('p', { class: 'note' }, tutti.length ? 'Nessun articolo con questo filtro.' : 'Dispensa vuota. Scansiona i codici a barre di ciò che hai in casa (con la scadenza, se vuoi) oppure aggiungi gli articoli a mano. Il semaforo ti dice a colpo d’occhio cosa è adatto alla glicemia.')),
      h('p', { class: 'note' }, 'Con − porti la quantità a zero: l’articolo esce dalla dispensa e puoi metterlo in lista della spesa.'));
  }

  /* ---------- Mezzi: scadenze e registro della manutenzione ---------- */
  const MZ_ICO = { Auto: '🚗', Moto: '🏍️', Trattore: '🚜', 'Macchina agricola': '⚙️', Bici: '🚲', Altro: '🔧' };
  function viewMezzi() {
    const T = L.today(), mezzi = rows('mezzi').slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || '')), int = rows('interventi');
    const giorni = (d) => (d ? Math.round((new Date(d + 'T12:00:00') - new Date(T + 'T12:00:00')) / 864e5) : null);
    const attuale = (m) => Math.max(+m.attuale || 0, ...int.filter((i) => i.mezzo === m.id).map((i) => +i.valore || 0));
    /* scadenze di un mezzo: documenti + ultimo intervento per tipo che indica "prossimo entro/a" */
    const scad = (m) => {
      const out = [], cur = attuale(m), u = m.misura === 'ore' ? ' h' : ' km';
      [['Revisione', m.revisione], ['Assicurazione', m.assicurazione], ['Bollo', m.bollo]].forEach(([l, d]) => { if (d) out.push({ l, g: giorni(d), d }); });
      const ultimi = {}; int.filter((i) => i.mezzo === m.id).sort((a, b) => (a.data || '').localeCompare(b.data || '')).forEach((i) => { ultimi[i.tipo] = i; });
      Object.values(ultimi).forEach((i) => {
        if (i.prossimaData) out.push({ l: 'Prossimo ' + i.tipo.toLowerCase(), g: giorni(i.prossimaData), d: i.prossimaData });
        if (i.prossimoValore) { const r = +i.prossimoValore - cur; out.push({ l: 'Prossimo ' + i.tipo.toLowerCase(), g: null, v: r, txt: r <= 0 ? 'scaduto da ' + -r + u : 'tra ' + r + u }); }
      });
      return out;
    };
    const cls = (x) => (x.g != null ? (x.g < 0 ? 'dp-r' : x.g <= 30 ? 'dp-g' : 'dp-v') : x.v <= 0 ? 'dp-r' : x.v <= (x.v < 1000 ? 100 : 500) ? 'dp-g' : 'dp-v');
    const txt = (x) => x.txt || (x.g < 0 ? 'scaduto da ' + -x.g + ' g' : x.g === 0 ? 'oggi' : x.g <= 60 ? 'tra ' + x.g + ' g' : L.fmtDate(x.d));
    const tutte = mezzi.flatMap((m) => scad(m));
    const urg = tutte.filter((x) => cls(x) !== 'dp-v').length;
    const anno = T.slice(0, 4), spesa = int.filter((i) => (i.data || '').startsWith(anno)).reduce((t, i) => t + (+i.costo || 0), 0);
    const aggiorna = (m) => { const v = prompt('Km / ore attuali di “' + m.nome + '”', attuale(m) || ''); if (v == null || v === '' || isNaN(+v)) return; m.attuale = +v; m.updated = NOW(); save(); route(); };
    const carica = () => {
      const tipo = (n) => (/trattore/i.test(n) ? 'Trattore' : /africa|moto/i.test(n) ? 'Moto' : /bici/i.test(n) ? 'Bici' : 'Auto');
      SP_VEI.forEach((n) => { if (!mezzi.some((m) => m.nome === n)) rows('mezzi').push({ id: uid(), nome: n, tipo: tipo(n), misura: tipo(n) === 'Trattore' ? 'ore' : 'km', updated: NOW() }); });
      save(); route();
    };
    const scheda = (m) => {
      const aperto = ui.mzOpen === m.id, mine = int.filter((i) => i.mezzo === m.id).sort((a, b) => (b.data || '').localeCompare(a.data || '')), sc = scad(m);
      const unit = m.misura === 'ore' ? ' h' : ' km', cur = attuale(m);
      return h('section', { class: 'pr-sec mz' },
        h('div', { class: 'az-h' }, h('h3', {}, (MZ_ICO[m.tipo] || '🔧') + ' ' + m.nome, m.targa && h('span', { class: 'az-n' }, m.targa)),
          h('div', { class: 'bar' }, btn('✎', () => openForm('mezzi', m), 'sm'))),
        h('p', { class: 'note' }, [m.marca, m.anno, cur ? cur.toLocaleString('it-IT') + unit : 'km/ore non indicati'].filter(Boolean).join(' · ')),
        sc.length ? h('div', { class: 'mz-sc' }, sc.sort((a, b) => (a.g != null ? a.g : a.v) - (b.g != null ? b.g : b.v)).map((x) => h('span', { class: 'dp-b ' + cls(x) }, x.l + ': ' + txt(x)))) : h('p', { class: 'note' }, 'Nessuna scadenza impostata: aggiungi revisione, assicurazione, bollo o un “prossimo intervento”.'),
        h('div', { class: 'bar az-act' }, btn('+ Intervento', () => openForm('interventi', null, { mezzo: m.id, valore: cur || undefined }), 'pri'), btn('📏 Aggiorna ' + (m.misura === 'ore' ? 'ore' : 'km'), () => aggiorna(m), ''),
          btn(aperto ? 'Nascondi storico' : 'Storico (' + mine.length + ')', () => { ui.mzOpen = aperto ? '' : m.id; route(); }, '')),
        aperto && (mine.length ? h('div', {}, mine.map((i) => h('div', { class: 'row', tabindex: '0', onclick: () => openForm('interventi', i) },
          h('span', { class: 'date' }, L.fmtDate(i.data)), h('span', { class: 't' }, i.tipo + (i.descrizione ? ' – ' + i.descrizione : ''), h('div', { class: 'note' }, [i.valore ? Number(i.valore).toLocaleString('it-IT') + unit : '', i.officina].filter(Boolean).join(' · '))), i.costo ? h('b', {}, L.eur(+i.costo)) : null)),
          h('p', { class: 'note' }, 'Totale speso: ' + L.eur(mine.reduce((t, i) => t + (+i.costo || 0), 0)))) : h('p', { class: 'note' }, 'Ancora nessun intervento registrato.')));
    };
    return h('div', { class: 'pr' },
      h('div', { class: 'tiles' }, h('div', { class: 'tile' }, h('b', {}, String(mezzi.length)), h('span', {}, 'Mezzi')), h('div', { class: 'tile' + (urg ? ' dp-alert' : '') }, h('b', {}, String(urg)), h('span', {}, 'Scadenze vicine')), h('div', { class: 'tile' }, h('b', {}, L.eur(spesa)), h('span', {}, 'Manutenzione ' + anno))),
      h('div', { class: 'bar az-act' }, btn('+ Mezzo', () => openForm('mezzi', null), 'pri'), !mezzi.length && btn('Precarica i miei mezzi', carica, '')),
      mezzi.length ? mezzi.map(scheda) : h('section', { class: 'pr-sec' }, h('p', { class: 'note' }, 'Nessun mezzo. Aggiungi auto, moto, trattori, macchine e bici: per ognuno puoi registrare scadenze (revisione, assicurazione, bollo) e interventi con km/ore e costi.')));
  }

  /* Scheda campo: tutti i dati di un campo per la campagna scelta, da inserire in un'unica pagina */
  function viewSchedaCampo() {
    const campi = rows('qcCampi').slice().sort((a, b) => String(a.idc).localeCompare(String(b.idc), 'it', { numeric: true }));
    const T = L.today(), anni = [...new Set([+T.slice(0, 4), +T.slice(0, 4) + 1, ...rows('qcTrattamenti').map((t) => +String(t.data || '').slice(0, 4)).filter(Boolean)])].sort((a, b) => b - a);
    if (!ui.scAnno) ui.scAnno = String((rows('qcAzienda')[0] || {}).campagna || anni[0]);
    const c = campi.find((x) => x.id === ui.scCampo) || campi[0];
    if (!campi.length) return h('div', { class: 'pr' }, h('section', { class: 'pr-sec' }, h('p', { class: 'note' }, 'Prima inserisci i campi (scheda “Campi”).'), h('div', { class: 'bar az-act' }, btn('+ Campo', () => openForm('qcCampi', null), 'pri'))));
    ui.scCampo = c.id;
    const anno = ui.scAnno, inAnno = (d) => String(d || '').startsWith(anno);
    const sel = (v, opts, fn) => h('select', { onchange: (e) => fn(e.target.value) }, opts.map(([val, l]) => h('option', { value: val, selected: String(val) === String(v) }, l)));
    const vuoto = (v) => v === undefined || v === null || String(v).trim() === '';
    const REQ_C = c.allev ? ['ha', 'fascicolo'] : c.nessunaRacc ? ['ha', 'fascicolo'] : ['ha', 'fascicolo', 'fio1', 'fio2', 'racc'];
    const campo = (k, l, type, extra) => {
      const an = CA_K.includes(k), src = an ? (caDi(c.idc, anno) || {}) : c;
      const inp = h('input', Object.assign({ type, 'data-k': k, value: src[k] == null ? '' : src[k], class: vuoto(src[k]) && REQ_C.includes(k) ? 'sc-req' : '' }, extra || {}));
      inp.addEventListener('change', () => { const nv = type === 'number' ? (inp.value === '' ? '' : +inp.value) : inp.value; let tgt = c;
        if (an) { tgt = caDi(c.idc, anno); if (!tgt) { tgt = { id: uid(), campo: c.idc, anno: +anno }; rows('qcCampiAnno').push(tgt); } }
        tgt[k] = nv; tgt.updated = NOW(); save(); inp.classList.toggle('sc-req', vuoto(tgt[k]) && REQ_C.includes(k)); toast('Salvato'); });
      return h('label', { class: 'sc-f' }, h('span', {}, l), inp);
    };
    const nota = h('textarea', { rows: '2' }); nota.value = c.note || '';
    nota.addEventListener('change', () => { c.note = nota.value; c.updated = NOW(); save(); toast('Salvato'); });
    const tr = rows('qcTrattamenti').filter((t) => t.campo === c.idc && inAnno(t.data)).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
    const op = rows('qcOperazioni').filter((o) => String(o.campi || '').split(',').map((x) => x.trim()).includes(c.idc) && inAnno(o.data)).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
    const se = rows('qcSemine').filter((o) => String(o.campi || '').split(',').map((x) => x.trim()).includes(c.idc) && inAnno(o.data)).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
    const manca = (t) => [!t.avversita && 'avversità', !t.fase && 'fase', !(+t.doseHa > 0) && 'dose', !(+t.quantita > 0) && 'quantità'].filter(Boolean);
    const riga = (ek, r, titolo, sub, warn) => h('div', { class: 'row', tabindex: '0', onclick: () => openForm(ek, r) }, h('span', { class: 'date' }, L.fmtDate(r.data)), h('span', { class: 't' }, titolo, sub && h('div', { class: 'note' }, sub)), warn && warn.length ? h('span', { class: 'dp-b dp-g' }, 'manca: ' + warn.join(', ')) : null);
    const sez = (titolo, lista, ek, preset, render, vuotoTxt) => h('section', { class: 'pr-sec' },
      h('div', { class: 'az-h' }, h('h3', {}, titolo, h('span', { class: 'az-n' }, String(lista.length))), h('div', { class: 'bar' }, btn('+ Aggiungi', () => openForm(ek, null, preset), 'pri'))),
      lista.length ? h('div', {}, lista.map(render)) : h('p', { class: 'note' }, vuotoTxt));
    /* avvisi dei dati mancanti di questo campo (in cima alla pagina) */
    const avvisi = h('div', {}, h('p', { class: 'note' }, 'Controllo dati…')), avvSum = h('summary', {}, '⚠️ Controllo dati…');
    const reg = [...tr.map((r) => ({ k: 't', r })), ...op.map((r) => ({ k: 'o', r })), ...se.map((r) => ({ k: 's', r }))].sort((a, b) => String(b.r.data || '').localeCompare(String(a.r.data || '')));
    const riempi = (Q) => {
      const d = qcData(+anno), ck = Q.checks(d), ids = (cc) => new Set([cc.id, ...rows('qcTrattamenti').filter((t) => t.campo === cc.idc && inAnno(t.data)).map((t) => t.id)]);
      const di = (cc) => { const s = ids(cc); return ck.filter((x) => x.ref && ((x.ref.cid && x.ref.cid === cc.id) || (x.ref.r && s.has(x.ref.r.id)))); };
      const mine = di(c), globali = ck.filter((x) => x.t === 'm' && ['Anagrafica', 'Autocertificazione', 'Magazzino', 'Schede di sicurezza', 'Acquisti'].includes(x.doc));
      const vai = (x) => { const el = (x.ref.e === 'qcCampi' || x.ref.e === 'qcCampiAnno') && x.ref.f && document.querySelector('.sc-grid [data-k="' + x.ref.f + '"]'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } else qcFix(x.ref); };
      const altri = campi.filter((x) => x.id !== c.id).map((x) => [x, di(x).length]).filter(([, n]) => n);
      const corto = (x) => String(x.voce).replace(new RegExp('^' + c.idc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':\\s*'), '').replace(/^./, (m) => m.toUpperCase());
      avvSum.textContent = mine.length ? '⚠️ ' + mine.length + ' dati da completare in ' + c.idc : '✅ ' + c.idc + ': dati completi'; if (mine.length) avvSum.parentNode && (avvSum.parentNode.open = true);
      avvisi.replaceChildren(...[
        mine.length ? h('div', { class: 'sc-chs' }, mine.map((x) => h('button', { type: 'button', class: 'sc-pill warn', title: x.azione, onclick: () => vai(x) }, corto(x) + ' ›'))) : null,
        altri.length ? h('div', { class: 'sc-alt' }, h('span', { class: 'note' }, 'Altri campi da completare'), h('div', { class: 'sc-chs' }, altri.map(([x, n]) => h('button', { type: 'button', class: 'sc-pill', onclick: () => { ui.scCampo = x.id; route(); } }, x.idc, h('b', {}, String(n)))))) : null,
        globali.length ? h('div', { class: 'bar' }, h('a', { class: 'sc-pill link', href: '#/campagna/qcControlli' }, 'Dati azienda, prodotti e acquisti: ' + globali.length + ' da completare ›')) : null].filter(Boolean));
    };
    if (window.Quaderno) riempi(window.Quaderno); else { const sc = document.createElement('script'); sc.src = 'quaderno.js'; sc.onload = () => riempi(window.Quaderno); sc.onerror = () => avvisi.replaceChildren(); document.head.append(sc); }
    const i = campi.indexOf(c), vai = (k) => { ui.scCampo = campi[(i + k + campi.length) % campi.length].id; route(); };
    return h('div', { class: 'pr' },
      h('section', { class: 'pr-sec' },
        h('div', { class: 'sc-top' }, h('label', { class: 'sc-f' }, h('span', {}, 'Campagna'), sel(anno, anni.map((a) => [String(a), String(a)]), (v) => { ui.scAnno = v; route(); })),
          h('label', { class: 'sc-f sc-w' }, h('span', {}, 'Campo / coltura'), sel(c.id, campi.map((x) => [x.id, x.idc + (x.coltura ? ' · ' + x.coltura : '')]), (v) => { ui.scCampo = v; route(); })),
          h('div', { class: 'bar' }, btn('◀', () => vai(-1), 'sm'), btn('▶', () => vai(1), 'sm'), btn('✎ Campo', () => openForm('qcCampi', c), 'sm')))),
      h('section', { class: 'pr-sec sc-azioni' }, h('p', { class: 'note' }, 'Cosa hai fatto oggi in ' + c.idc + '? Tocca un pulsante e compila:'),
        h('div', { class: 'bar' }, btn('💧 Trattamento', () => openForm('qcTrattamenti', null, { campo: c.idc, ha: c.ha, data: anno === T.slice(0, 4) ? T : anno + '-01-01' }), 'pri'),
          btn('🚜 Lavoro (potatura, trinciatura…)', () => openForm('qcOperazioni', null, { campi: c.idc }), ''), btn('🌱 Concimazione / semina', () => openForm('qcSemine', null, { campi: c.idc, ha: c.ha }), ''))),
      h('section', { class: 'pr-sec' }, h('div', { class: 'az-h' }, h('h3', {}, 'Registro ' + c.idc + ' · ' + anno, h('span', { class: 'az-n' }, String(reg.length)))),
        reg.length ? h('div', {}, reg.map((x) => x.k === 't' ? riga('qcTrattamenti', x.r, '💧 ' + (x.r.prodotto || '?') + (x.r.avversita ? ' – ' + x.r.avversita : ''), [x.r.fase, x.r.doseHa ? x.r.doseHa + ' /ha' : '', x.r.quantita ? 'tot. ' + L.num(x.r.quantita) : ''].filter(Boolean).join(' · '), manca(x.r))
          : x.k === 'o' ? riga('qcOperazioni', x.r, '🚜 ' + (x.r.operazione || 'Lavoro'), x.r.note) : riga('qcSemine', x.r, '🌱 ' + (x.r.prodotto || 'Concimazione / semina'), [x.r.quantita ? L.num(x.r.quantita) + ' kg' : '', x.r.doseHa ? x.r.doseHa + ' kg/ha' : ''].filter(Boolean).join(' · '))))
          : h('p', { class: 'note' }, 'Ancora niente in questa campagna.')),
      h('details', { class: 'pr-sec sc-det' }, h('summary', {}, '📝 Dati del campo (superficie, fioritura, raccolta)'), h('div', {}, h('div', { class: 'az-h' }, h('h3', {}, 'Dati del campo')),
        h('label', { class: 'sc-f' }, h('span', {}, 'Coltura'), (() => { const COL = ['Pesco', 'Albicocco', 'Ciliegio', 'Uva da Tavola', 'Nocciolo', 'Prato', 'Seminativo']; const opts = c.coltura && !COL.includes(c.coltura) ? [c.coltura, ...COL] : COL;
          return h('select', { onchange: (e) => { c.coltura = e.target.value; c.updated = NOW(); save(); route(); toast('Salvato'); } }, h('option', { value: '' }, '— scegli —'), opts.map((o) => h('option', { value: o, selected: o === c.coltura }, o))); })()),
        h('label', { class: 'sc-chk' }, h('input', { type: 'checkbox', checked: !!c.allev, onchange: (e) => { c.allev = e.target.checked; c.updated = NOW(); save(); route(); } }), h('span', {}, 'Ancora in fase di allevamento (fioritura e raccolta non richieste)')),
        !c.allev && h('label', { class: 'sc-chk' }, h('input', { type: 'checkbox', checked: !!c.nessunaRacc, onchange: (e) => { c.nessunaRacc = e.target.checked; c.updated = NOW(); save(); route(); } }), h('span', {}, 'Nessuna raccolta (la data di raccolta non è richiesta)')),
        h('div', { class: 'sc-grid' }, campo('ha', 'Superficie - ha', 'number', { step: 'any' }), campo('fascicolo', 'Superficie fascicolo vidimato ' + anno + ' - ha', 'number', { step: 'any' }), campo('anno', 'Anno di impianto', 'number', { step: '1' }),
          ...(c.allev ? [] : [campo('fio1', 'Inizio fioritura ' + anno, 'date'), campo('fio2', 'Fine fioritura ' + anno, 'date'), ...(c.nessunaRacc ? [] : [campo('racc', 'Data raccolta ' + anno, 'date')])]), campo('prodAttesa', 'Produzione attesa (q/ha)', 'number', { step: 'any' })),
        h('label', { class: 'sc-f' }, h('span', {}, 'Nota'), nota), h('p', { class: 'note' }, 'I campi in rosso sono dati obbligatori ancora vuoti. Si salva da solo quando esci dal campo.'))),
      h('details', { class: 'pr-sec sc-det' }, avvSum, avvisi));
  }


  /* ---------- Scontrino: foto -> articoli (OCR nel telefono, funziona anche offline) ---------- */
  const caricaJs = (src, test) => test() ? Promise.resolve() : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error('file ' + src + ' non disponibile')); document.head.append(sc); });
  async function preparaFoto(file) { // riduce e schiarisce la foto: l'OCR è più veloce e preciso
    const bmp = await createImageBitmap(file), k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.35)'; g.drawImage(bmp, 0, 0, c.width, c.height); return c;
  }
  function openScontrino() {
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const msg = h('p', { class: 'note' }, 'Fotografa lo scontrino ben disteso e illuminato: leggo gli articoli e i prezzi.'), area = h('div');
    const close = () => dlg.close();
    const fi = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
    const revisione = (r) => {
      const righe = r.righe.map((x) => ({ ...x, on: true, lista: window.Scontrino.trova(x.nome, rows('spesaArt').filter((a) => !a.preso)) }));
      const data = h('input', { type: 'date', value: r.data || L.today() }), neg = h('input', { type: 'text', value: r.negozio || '', placeholder: 'Negozio' });
      const somma = () => righe.filter((x) => x.on).reduce((t, x) => t + x.prezzo * 1, 0);
      const tot = h('input', { type: 'number', step: '0.01', min: '0', value: String(r.totale != null ? r.totale : Math.round(somma() * 100) / 100) });
      const cDisp = h('input', { type: 'checkbox', checked: true }), cPresi = h('input', { type: 'checkbox', checked: true }), cSpesa = h('input', { type: 'checkbox', checked: true });
      const lista = h('div', { class: 'sc-rows' }, righe.map((x) => {
        const ck = h('input', { type: 'checkbox', checked: true, onchange: () => { x.on = ck.checked; } });
        const nm = h('input', { type: 'text', value: x.nome, onchange: () => { x.nome = nm.value.trim(); x.lista = window.Scontrino.trova(x.nome, rows('spesaArt').filter((a) => !a.preso)); } });
        const qt = h('input', { type: 'number', min: '1', step: '1', value: String(x.qta), style: 'width:52px', onchange: () => { x.qta = Math.max(1, parseInt(qt.value, 10) || 1); } });
        const rp = h('select', { onchange: () => { x.reparto = rp.value; } }, ['Verdura', 'Legumi', 'Proteine', 'Latticini', 'Cereali e pane', 'Frutta', 'Frutta secca e semi', 'Condimenti', 'Altro'].map((o) => h('option', { value: o, selected: o === x.reparto }, o)));
        return h('div', { class: 'sc-r' }, ck, nm, qt, h('span', { class: 'sc-p' }, L.eur(x.prezzo)), rp, x.lista && h('small', { class: 'note' }, '✓ in lista: ' + x.lista.nome));
      }));
      const applica = () => {
        const sel = righe.filter((x) => x.on && x.nome); let nd = 0, np = 0;
        for (const x of sel) {
          if (cDisp.checked) { const ex = rows('dispensa').find((d) => window.Scontrino.norm(d.nome) === window.Scontrino.norm(x.nome)); if (ex) { ex.quantita = (+ex.quantita || 0) + x.qta; ex.updated = NOW(); } else rows('dispensa').push({ id: uid(), nome: x.nome, luogo: 'Dispensa', quantita: x.qta, scadenza: '', categoria: x.reparto, updated: NOW() }); nd++; }
          if (cPresi.checked) { const a = window.Scontrino.trova(x.nome, rows('spesaArt').filter((q) => !q.preso)); if (a) { a.preso = true; a.updated = NOW(); np++; } }
        }
        const t = parseFloat(String(tot.value).replace(',', '.'));
        if (cSpesa.checked && t > 0) rows('movimenti').push({ id: uid(), tipo: 'Uscita', data: data.value || L.today(), importo: t, descrizione: 'Spesa' + (neg.value ? ' ' + neg.value : ''), categoria: 'Spesa alimentare', updated: NOW() });
        save(); close(); route(); toast([nd && nd + ' in dispensa', np && np + ' segnati presi', cSpesa.checked && t > 0 && 'uscita ' + L.eur(t)].filter(Boolean).join(' · ') || 'Fatto');
      };
      area.replaceChildren(h('p', { class: 'note' }, righe.length ? 'Controlla le righe: correggi i nomi, togli la spunta a ciò che non serve.' : 'Non ho riconosciuto righe: riprova con una foto più nitida.'), lista,
        h('div', { class: 'sc-h' }, h('label', { class: 'nf' }, h('small', {}, 'Negozio'), neg), h('label', { class: 'nf' }, h('small', {}, 'Data'), data), h('label', { class: 'nf' }, h('small', {}, 'Totale €'), tot)),
        h('label', { class: 'sc-o' }, cDisp, ' Aggiungi gli articoli alla Dispensa'), h('label', { class: 'sc-o' }, cPresi, ' Segna “Già presi” gli articoli in lista'), h('label', { class: 'sc-o' }, cSpesa, ' Registra l’uscita in Spese (Spesa alimentare)'),
        h('div', { class: 'dlg-btns' }, btn('Conferma', applica, 'pri'), btn('Annulla', close, '')));
    };
    const leggi = async (file) => {
      try {
        msg.textContent = 'Preparo la foto…'; const cv = await preparaFoto(file);
        await caricaJs('scontrino.js', () => window.Scontrino); await caricaJs('vendor/ocr/tesseract.min.js', () => window.Tesseract);
        const base = new URL('vendor/ocr/', location.href).href;
        msg.textContent = 'Leggo lo scontrino… (la prima volta carica il dizionario italiano, può servire un minuto)';
        const w = await window.Tesseract.createWorker('ita', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true, logger: (m) => { if (m.status === 'recognizing text') msg.textContent = 'Leggo lo scontrino… ' + Math.round((m.progress || 0) * 100) + '%'; } });
        const { data } = await w.recognize(cv); await w.terminate();
        msg.textContent = ''; revisione(window.Scontrino.parse(data.text || ''));
      } catch (e) { msg.textContent = 'Lettura non riuscita: ' + (e.message || e) + '. Riprova o inserisci a mano.'; }
    };
    fi.addEventListener('change', () => { if (fi.files[0]) leggi(fi.files[0]); });
    dlg.append(h('h3', {}, '🧾 Scontrino della spesa'), msg, area, fi, h('div', { class: 'dlg-btns' }, btn('📷 Fotografa / scegli foto', () => fi.click(), 'pri'), btn('Chiudi', close, '')));
    dlg.showModal();
  }

  function viewSpesaGlic() {
    const lista = rows('spesaArt'), has = (n) => lista.some((x) => (x.nome || '').toLowerCase() === n.toLowerCase());
    const add = (nome, cat) => { if (has(nome)) return toast(nome + ' è già in lista'); rows('spesaArt').push({ id: uid(), nome, categoria: cat, preso: false, updated: NOW() }); save(); route(); };
    const toggle = (r) => { r.preso = !r.preso; r.updated = NOW(); save(); route(); };
    const daPrendere = lista.filter((x) => !x.preso), presi = lista.filter((x) => x.preso);
    const copia = async () => {
      const t = ['Spesa:', ...daPrendere.map((x) => '- ' + x.nome + (x.quantita ? ' (' + x.quantita + ')' : ''))].join('\n');
      try { await navigator.clipboard.writeText(t); toast('Lista copiata'); } catch (e) { toast('Copia non riuscita'); }
    };
    const togli = () => { if (!presi.length) return toast('Nessun articolo preso'); dropWhere('spesaArt', (x) => x.preso); save(); route(); toast('Tolti ' + presi.length + ' articoli presi'); };
    const riga = (r) => h('div', { class: 'row sp-art' + (r.preso ? ' done' : ''), tabindex: '0', onclick: () => toggle(r), onkeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(r); } } },
      h('span', { class: 'sp-ck' }, r.preso ? '☑' : '☐'), h('span', { class: 't' }, (r.sem && window.Barcode ? window.Barcode.SEM[r.sem][0] + ' ' : '') + r.nome, (r.quantita || r.nota) && h('div', { class: 'note' }, [r.quantita, r.nota].filter(Boolean).join(' · '))),
      h('button', { class: 'sm', title: 'Modifica', onclick: (ev) => { ev.stopPropagation(); openForm('spesaArt', r); } }, '✎'));
    const reparti = [...new Set(daPrendere.map((x) => x.categoria || 'Altro'))];
    const listaEl = lista.length ? h('div', {}, reparti.map((c) => h('div', {}, h('div', { class: 'sp-rep' }, c), daPrendere.filter((x) => (x.categoria || 'Altro') === c).map(riga))),
      presi.length > 0 && h('div', {}, h('div', { class: 'sp-rep' }, 'Già presi'), presi.map(riga))) : h('p', { class: 'note' }, 'Lista vuota: tocca gli alimenti qui sotto per aggiungerli.');
    const cat = h('section', { class: 'pr-sec' }, h('div', { class: 'az-h' }, h('h3', {}, 'Cosa comprare')),
      SPESA_GLIC.map(([c, items], i) => h('details', { open: i < 2 }, h('summary', { class: 'sp-rep' }, c),
        h('div', { class: 'sp-chips' }, items.map(([n, q]) => h('button', { class: 'sp-chip ' + q + (has(n) ? ' on' : ''), title: q === 'm' ? 'Con moderazione: porzioni misurate' : 'Molto adatto', onclick: () => add(n, c) }, (has(n) ? '✓ ' : '') + n + (q === 'm' ? ' •' : ''))))))
      , h('p', { class: 'note' }, '• = con moderazione, porzioni misurate. Se manca un articolo usa “+ Altro articolo”.'));
    const evita = h('section', { class: 'pr-sec' }, h('div', { class: 'az-h' }, h('h3', {}, 'Da evitare o limitare')),
      h('p', { class: 'note' }, 'Zucchero e dolciumi, bibite e succhi (anche “100% frutta”), pane bianco e prodotti da forno raffinati, patate, riso brillato, cereali da colazione, miele e sciroppi, frutta molto matura o sciroppata (uva, cachi, fichi, banane mature, anguria), snack confezionati. Controlla in etichetta gli zuccheri aggiunti.'),
      h('p', { class: 'note' }, 'Indicazioni generali: non sostituiscono il piano alimentare del tuo medico o dietista.'));
    return h('div', { class: 'pr' },
      h('div', { class: 'tiles' }, h('div', { class: 'tile' }, h('b', {}, String(daPrendere.length)), h('span', {}, 'Da prendere')), h('div', { class: 'tile' }, h('b', {}, String(presi.length)), h('span', {}, 'Già presi'))),
      h('div', { class: 'bar az-act' }, btn('📷 Scansiona prodotto', () => openScan(), 'pri'), btn('🧾 Scontrino', () => openScontrino(), 'pri'), btn('+ Altro articolo', () => openForm('spesaArt', null), ''), btn('📋 Copia lista', copia, ''), btn('🧹 Togli i presi', togli, ''),
        btn('💶 Registra la spesa', () => openForm('movimenti', null, { tipo: 'Uscita', data: L.today(), categoria: 'Spesa alimentare', descrizione: 'Spesa alimentare' }), '')),
      h('section', { class: 'pr-sec' }, h('div', { class: 'az-h' }, h('h3', {}, 'Lista della spesa', h('span', { class: 'az-n' }, lista.length))), listaEl),
      cat, evita);
  }

  function viewCalendario() {
    if (!ui.cm) ui.cm = L.today().slice(0, 7);
    const [Y, Mo] = ui.cm.split('-').map(Number), first = new Date(Y, Mo - 1, 1), nDays = new Date(Y, Mo, 0).getDate(), lead = (first.getDay() + 6) % 7;
    const pad2 = (x) => String(x).padStart(2, '0'), key = (d) => ui.cm + '-' + pad2(d);
    const evs = [];
    for (const r of rows('verifiche')) if (r.data) evs.push({ ek: 'verifiche', r, d: r.data, t: (r.titolo || 'Verifica') + (r.classe ? ' ' + lab('classi', r.classe).split(' – ')[0] : ''), v: 1 });
    for (const r of rows('impegni')) if (r.data) evs.push({ ek: 'impegni', r, d: r.data, t: (r.ora ? r.ora + ' ' : '') + r.titolo, v: /verific/i.test(r.tipo || '') });
    const inMonth = evs.filter((e) => e.d.startsWith(ui.cm)).sort((a, b) => a.d.localeCompare(b.d));
    const nav = (n) => { const d = new Date(Y, Mo - 1 + n, 1); ui.cm = d.getFullYear() + '-' + pad2(d.getMonth() + 1); route(); };
    const cells = [...Array.from({ length: lead }, () => h('div', { class: 'cal-d off' }))];
    for (let d = 1; d <= nDays; d++) {
      const day = inMonth.filter((e) => e.d === key(d));
      cells.push(h('div', { class: 'cal-d' + (key(d) === L.today() ? ' today' : ''), onclick: () => { if (!day.length) openForm('verifiche', null, { data: key(d) }); } }, h('b', {}, d),
        day.slice(0, 3).map((e) => h('span', { class: 'cal-e' + (e.v ? ' v' : ''), title: e.t, onclick: (ev) => { ev.stopPropagation(); openForm(e.ek, e.r); } }, e.t)), day.length > 3 ? h('small', {}, '+' + (day.length - 3)) : null));
    }
    const mese = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' }).format(first);
    const cid = h('input', { type: 'text', placeholder: 'xxxxxxxx.apps.googleusercontent.com', value: db.settings.gClientId || '', 'aria-label': 'Client ID Google', onchange: (e) => { db.settings.gClientId = e.target.value.trim(); db.settings.gOk = 0; gTok = null; save(); route(); } });
    const busy = { v: 0 };
    const syncBtn = btn('🔄 Sincronizza con Google', () => { if (busy.v) return; busy.v = 1; toast('Sincronizzo con Google…'); gSync().catch((e) => toast('Google: ' + (e.message || e))).finally(() => { busy.v = 0; }); }, db.settings.gClientId ? 'pri' : '');
    return h('div', {}, h('div', { class: 'bar' }, btn('‹', () => nav(-1), ''), h('b', { class: 'cal-m' }, mese), btn('›', () => nav(1), ''), btn('Oggi', () => { ui.cm = L.today().slice(0, 7); route(); }, ''), btn('+ Verifica', () => openForm('verifiche', null), 'pri'), db.settings.gClientId ? syncBtn : null),
      h('div', { class: 'cal' }, ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((x) => h('div', { class: 'cal-h' }, x)), cells),
      h('p', { class: 'note' }, 'Evidenziate in verde le verifiche (vanno su Google Calendar); in grigio gli altri impegni. Tocca un giorno vuoto per aggiungere una verifica.'),
      inMonth.length ? h('div', { class: 'list' }, inMonth.map((e) => h('article', { class: 'card', tabindex: '0', onclick: () => openForm(e.ek, e.r) }, h('div', { class: 'card-t' }, h('span', {}, e.t)), h('div', { class: 'card-m' }, L.fmtDate(e.d) + (e.ek === 'verifiche' ? ' · verifica' : e.r.tipo ? ' · ' + e.r.tipo : '') + (e.r.gcalId ? ' · 📆 su Google' : '')))))
        : h('div', { class: 'empty' }, 'Nessuna verifica o impegno questo mese.'),
      h('details', { class: 'more', open: !db.settings.gClientId }, h('summary', {}, '📆 Google Calendar' + (db.settings.gLast ? ' – ultima sincronizzazione ' + L.fmtDate(db.settings.gLast.slice(0, 10)) : '')),
        h('p', { class: 'note' }, 'Il gestionale crea in Google il calendario “' + G_NAME + '” e lo tiene allineato in entrambe le direzioni: le verifiche (e gli impegni di tipo Verifica) vanno su Google; gli eventi che aggiungi o sposti in quel calendario (anche da telefono) arrivano qui come impegni. Si aggiorna quando premi “Sincronizza”.'),
        h('ol', { class: 'note' }, h('li', {}, 'console.cloud.google.com › nuovo progetto › “API e servizi” › abilita Google Calendar API.'), h('li', {}, 'Schermata consenso OAuth: tipo Esterno, aggiungi il tuo account Google come utente di test.'), h('li', {}, 'Credenziali › ID client OAuth › Applicazione web › origine JavaScript autorizzata: https://agronomoriccardomutti.github.io'), h('li', {}, 'Incolla qui sotto l\'ID client (finisce con .apps.googleusercontent.com), poi premi Sincronizza.')),
        cid, db.settings.gClientId ? null : syncBtn));
  }

  /* ---------- Quaderno di campagna ---------- */
  /* dati del quaderno per la campagna in corso: registri, trattamenti, semine e acquisti dell'anno; la giacenza iniziale del magazzino
     è quella finale delle campagne precedenti; le date di fioritura/raccolta di altri anni non vengono riportate */
  /* una volta sola: macchina e data autocertificazione, che stavano nell'anagrafica, diventano l'autocertificazione dell'anno */
  /* dati annuali del campo (superficie da fascicolo, fioritura, raccolta): un record per campo e per anno */
  const CA_K = ['fascicolo', 'prodAttesa', 'fio1', 'fio2', 'racc'];
  let caMig = false;
  const caDi = (idc, anno) => { if (!caMig && rows('qcCampi').some((c) => CA_K.some((k) => c[k] !== undefined))) { caMig = true; try { qcMigraCampiAnno(); } finally { caMig = false; } } return caDi0(idc, anno); };
  const FASI_SEED = { 'Fruttiferi (pesco, albicocco)': 'Pesco e albicocco', Nocciolo: 'Nocciolo', Vite: 'Vite', Altro: 'Altro' };
  const qcMigraFasi = () => { if (db.settings.fasiSeed || rows('qcFasi').length) { db.settings.fasiSeed = true; return; } db.settings.fasiSeed = true; for (const [g, lst] of FASI) for (const f of lst) rows('qcFasi').push({ id: uid(), fase: f, specie: FASI_SEED[g] || 'Altro', updated: NOW() }); };
  const fasiGroups = () => { qcMigraFasi(); const mp = new Map(); for (const f of rows('qcFasi')) { const k = f.specie || 'Altro'; if (!mp.has(k)) mp.set(k, []); mp.get(k).push(f.fase); } const out = FASI_SPECIE.filter((k) => mp.has(k)).map((k) => [k, mp.get(k)]); return out.length ? out : FASI; };
  const caDi0 = (idc, anno) => rows('qcCampiAnno').find((x) => x.campo === idc && +x.anno === +anno) || null;
  const caY = () => +ui.qcAnno || +((rows('qcAzienda')[0] || {}).campagna) || new Date().getFullYear();
  const caReq = (c, k) => c.tipologia === 'Fruttifero' && (k === 'fascicolo' || k === 'prodAttesa' || !c.allev) && !((k === 'racc' || k === 'fio1' || k === 'fio2') && c.nessunaRacc);
  const caVuoto = (v) => v === undefined || v === null || v === '';
  /* copia le date di fioritura e raccolta dell'anno precedente (spostate di un anno) nella campagna mostrata; non sovrascrive le date già inserite */
  const caCopiaPrec = () => {
    const y = caY(), pr = y - 1, sposta = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); if (!m) return ''; let dd = +m[3]; if (m[2] === '02' && dd === 29) dd = 28; return y + '-' + m[2] + '-' + String(dd).padStart(2, '0'); };
    const piano = [];
    for (const c of rows('qcCampi')) { const src = caDi(c.idc, pr), dst = caDi(c.idc, y); if (!src) continue;
      for (const k of ['fio1', 'fio2', 'racc']) { if (caVuoto(src[k]) || !caReq(c, k) || !caVuoto(dst && dst[k])) continue; piano.push([c, k, sposta(src[k])]); } }
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const nc = new Set(piano.map((p) => p[0].idc)).size;
    dlg.append(h('h3', {}, '📋 Copia date dal ' + pr + ' al ' + y),
      h('p', {}, piano.length ? 'Verranno compilate ' + piano.length + ' date (fioritura e raccolta) su ' + nc + ' campi, riportando giorno e mese del ' + pr + ' nell\'anno ' + y + '.' : 'Nessuna data da copiare: nel ' + pr + ' non ci sono date oppure nel ' + y + ' sono già tutte inserite.'),
      h('p', { class: 'note' }, 'Le date già inserite nel ' + y + ' non vengono toccate. Dopo la copia correggi quelle che quest\'anno sono diverse.'),
      h('div', { class: 'bar' }, piano.length ? btn('Copia', () => { for (const [c, k, v] of piano) { let t = caDi(c.idc, y); if (!t) { t = { id: uid(), campo: c.idc, anno: y }; rows('qcCampiAnno').push(t); } t[k] = v; t.updated = NOW(); } save(); dlg.close(); route(); toast('Copiate ' + piano.length + ' date'); }, 'pri') : null, btn(piano.length ? 'Annulla' : 'Chiudi', () => dlg.close(), '')));
    dlg.showModal();
  };
  /* valore da mostrare: con un anno scelto solo quell'anno; con "Tutto" l'anno della campagna oppure, se vuoto, l'ultimo anno che ha il dato (mai perdere le date già inserite) */
  const caVal = (c, k) => { const sel = +ui.qcAnno || 0, y0 = caY(), tutti = rows('qcCampiAnno').filter((x) => x.campo === c.idc && !caVuoto(x[k])).sort((a, b) => b.anno - a.anno);
    if (sel) { const r = tutti.find((x) => +x.anno === sel); return { v: r ? r[k] : '', y: sel }; }
    const r = tutti.find((x) => +x.anno === y0) || tutti[0]; return r ? { v: r[k], y: +r.anno } : { v: '', y: y0 }; };
  const caCell = (c, k) => { const { v, y } = caVal(c, k), vuoto = caVuoto(v), ca = caDi(c.idc, y), y0 = caY();
    const txt = vuoto ? '' : (k === 'fascicolo' || k === 'prodAttesa' ? L.num(+v) : L.fmtDate(v)) + (!ui.qcAnno && y !== y0 ? ' (' + y + ')' : ''), ap = (e) => { e.stopPropagation(); openForm('qcCampiAnno', ca, ca ? undefined : { campo: c.idc, anno: y }); setTimeout(() => { const el = document.querySelector('#dlg [name="' + k + '"]'); if (el) el.focus(); }, 80); };
    if (vuoto && !caReq(c, k)) return h('span', { class: 'ca-na', title: 'Non richiesto' }, '–');
    return h('span', { class: 'ca-c' + (vuoto ? ' ca-vuoto' : ''), title: (vuoto ? 'Da inserire per la campagna ' : 'Campagna ') + y + ' – clic per modificare', onclick: ap }, vuoto ? '⚠ da inserire' : txt); };
  const asDi = (coltura, anno) => { const n = (x) => String(x || '').trim().toLowerCase(); return rows('qcAsporti').find((x) => +x.anno === +anno && n(x.coltura) === n(coltura)) || null; };
  // Asporti unitari (kg per quintale di prodotto): Regione Piemonte, Mod. P – Conc. Asporti (registri aziendali SRA ACA1 2024). Sono valori di riferimento: se carichi i tuoi in «Asporti», valgono quelli.
  const ASP_REG = {"actinidia":[0.5,0.2,0.56],"albicocco":[0.6,0.2,0.7],"susino":[0.36,0.16,0.6],"ciliegio":[0.45,0.25,0.7],"melo":[0.17,0.11,0.36],"pero":[0.34,0.12,0.43],"pesco":[0.4,0.22,0.65],"olivo":[3.3,0.83,2.6],"noce":[1.2,1.0,1.3],"nocciolo":[3.2,1.7,3.7],"uva da tavola":[0.5,0.1,0.5],"vite":[0.56,0.4,1.3],"lampone":[0.3,0.3,0.7],"mirtillo":[0.3,0.2,0.5],"ribes":[0.4,0.4,1.0],"uva spina":[0.3,0.3,0.6],"rovo inerme":[0.4,0.4,0.7],"castagno":[0.84,0.33,0.86],"frumento tenero, di forza, f. duro (granella)":[2.4,0.8,0.6],"frumento tenero, di forza, f. duro (p.intera)":[3.0,1.0,2.4],"frumento tenero panificabile, p. superiore (granella)":[2.1,0.8,0.6],"frumento tenero panificabile, p. superiore (p.intera)":[2.6,1.0,2.4],"frumento tenero biscottiero (granella)":[1.8,0.8,0.6],"frumento tenero biscottiero (p.intera)":[2.4,1.0,2.4],"orzo (granella)":[1.8,0.8,0.7],"orzo (p.intera)":[2.3,1.0,2.4],"avena (granella)":[1.8,0.7,0.6],"avena (p.intera)":[2.3,1.0,2.4],"segale (granella)":[1.5,0.6,0.4],"segale (p.intera)":[2.5,1.0,2.5],"triticale (granella)":[1.5,0.6,0.4],"triticale (p.intera)":[2.5,1.0,2.5],"mais da granella (granella)":[1.5,0.6,0.3],"mais da granella (p.intera)":[2.2,0.8,1.8],"mais trinciato":[0.4,0.2,0.4],"sorgo da granella (granella)":[1.4,0.7,0.4],"sorgo da granella (p.intera)":[2.1,0.9,1.6],"riso (granella)":[1.4,0.8,0.6],"riso (p.intera)":[2.0,1.0,2.1],"girasole (granella)":[3.0,1.2,1.1],"girasole (p.intera)":[3.9,1.9,6.2],"colza (granella)":[3.8,1.2,0.9],"colza (p.intera)":[5.7,3.3,6.6],"soia (granella)":[5.3,1.5,2.4],"soia (p.intera)":[6.5,2.0,3.7],"barbabietola da zucchero":[0.3,0.1,0.4],"arachidi":[4.6,1.3,3.6],"canapa da fibra":[0.5,0.2,0.6],"coriandolo":[4.5,1.6,4.0],"lino (granella)":[3.5,1.4,1.3],"lino (p.intera)":[4.3,1.8,3.2],"pisello proteico (granella)":[3.2,0.8,1.3],"pisello proteico (p.intera)":[4.3,1.0,4.4],"sorgo da foraggio":[0.3,0.1,0.3],"favino":[4.3,1.0,4.4],"lupino":[4.3,1.0,4.4],"fagiolo":[7.0,3.1,6.9],"cece":[4.0,1.25,3.5],"erba medica (fieno)":[2.5,0.6,2.4],"trifolium pratense (fieno)":[2.2,0.6,2.4],"loiessa (fieno)":[1.7,0.6,2.3],"prato avv. graminacee (fieno)":[1.9,0.8,2.6],"prato avv. polifita (fieno)":[2.1,0.8,2.6],"prato stabile (fieno)":[2.0,0.7,2.1],"aglio":[1.5,0.58,1.0],"asparago":[2.67,0.67,2.44],"basilico":[0.3,0.17,0.5],"bietola da coste":[0.25,0.3,0.5],"bietola da orto":[0.5,0.3,0.6],"cardo":[0.48,0.2,0.7],"carota":[0.4,0.14,0.6],"cavolfiore":[0.46,0.14,0.54],"cavolo":[0.4,0.2,0.7],"cetriolo (cp)":[0.17,0.09,0.28],"cicoria":[0.57,0.34,1.03],"cipolla":[0.3,0.13,0.4],"cocomero":[0.2,0.13,0.3],"fagiolino":[1.0,0.5,1.5],"fagiolo (ceroso)":[0.91,0.3,1.0],"finocchio":[0.7,0.1,0.9],"fragola":[0.38,0.16,0.6],"indivia, scarola":[0.5,0.3,0.9],"lattuga (cp)":[0.31,0.09,0.5],"lattuga (pc)":[0.32,0.16,0.7],"melanzana (cp)":[0.5,0.2,0.6],"melanzana (pc)":[0.5,0.2,0.6],"melone":[0.4,0.14,0.6],"patata":[0.5,0.2,0.8],"peperone (cp)":[0.6,0.15,0.5],"peperone (pc)":[0.4,0.15,0.5],"pisello":[1.25,0.38,0.81],"pomodoro (cp)":[0.26,0.1,0.4],"pomodoro da industria e da mensa in pieno campo":[0.26,0.1,0.4],"prezzemolo":[0.27,0.2,0.4],"radicchio":[0.5,0.3,0.9],"sedano":[0.45,0.23,0.88],"spinacio":[0.5,0.15,0.7],"zucca":[0.24,0.11,0.66],"zucchino":[0.4,0.15,0.8]};
  const ASP_AL = { albicocche: 'albicocco', albicocca: 'albicocco', pesche: 'pesco', pesca: 'pesco', ciliegie: 'ciliegio', ciliegia: 'ciliegio', nocciole: 'nocciolo', nocciola: 'nocciolo', noci: 'noce', mele: 'melo', mela: 'melo', pere: 'pero', pera: 'pero', susine: 'susino', prugne: 'susino', kiwi: 'actinidia', olive: 'olivo' };
  const asReg = (colt) => { let k = String(colt || '').trim().toLowerCase().replace(/\s+/g, ' '); k = ASP_AL[k] || k; const v = ASP_REG[k]; return v ? { asN: v[0], asP: v[1], asK: v[2], asReg: 1 } : null; };
  const asCampo = (c, anno) => { const a = asDi(c.coltura, anno || +(rows('qcAzienda')[0] || {}).campagna || new Date().getFullYear()); return a ? { asN: +a.asN, asP: +a.asP, asK: +a.asK } : asReg(c.coltura); };
  let asMig = false;
  const qcMigraAsporti = () => { if (asMig) return; asMig = true; try { const az = rows('qcAzienda')[0] || {}, y0 = +az.campagna || new Date().getFullYear(); let mod = 0;
    for (const c of rows('qcCampi')) { if (!['asN', 'asP', 'asK'].some((k) => c[k] !== undefined)) continue;
      if (c.coltura && +c.asN > 0 && +c.asP > 0 && +c.asK > 0 && !asDi(c.coltura, y0)) rows('qcAsporti').push({ id: uid(), anno: y0, coltura: c.coltura, asN: +c.asN, asP: +c.asP, asK: +c.asK, note: 'importato dai campi', updated: NOW() });
      ['asN', 'asP', 'asK'].forEach((k) => delete c[k]); mod = 1; }
    if (mod) save(); } finally { asMig = false; } };
  const qcMigraCampiAnno = () => { const az = rows('qcAzienda')[0] || {}, y0 = +az.campagna || new Date().getFullYear(); let mod = 0;
    for (const c of rows('qcCampi')) { if (!CA_K.some((k) => c[k] !== undefined)) continue;
      c.legacyAnnuali = Object.assign({}, c.legacyAnnuali, CA_K.reduce((o, k) => (c[k] !== undefined && c[k] !== '' ? Object.assign(o, { [k]: c[k] }) : o), {}));
      for (const k of CA_K) { const v = c[k]; if (v !== undefined && v !== '' && v != null) { const y = k === 'fascicolo' || k === 'prodAttesa' ? y0 : +String(v).slice(0, 4) || y0; let r = caDi0(c.idc, y); if (!r) { r = { id: uid(), campo: c.idc, anno: y, updated: new Date().toISOString() }; rows('qcCampiAnno').push(r); } if (r[k] === undefined || r[k] === '') r[k] = v; } delete c[k]; mod = 1; } }
    if (mod) save(); };
  const qcMigraAutocert = () => { const az = rows('qcAzienda')[0]; if (!az || rows('qcAutocert').length || !(az.macchina || az.dataAutocert)) return;
    const y = +az.campagna || +year(); db.data.qcAutocert = [{ id: uid(), anno: y, macchina: az.macchina || '', data: az.dataAutocert || '', updated: NOW() }]; delete az.macchina; delete az.dataAutocert; save(); };
  const qcData = (annoSel) => {
    const az = rows('qcAzienda')[0], anno = +(annoSel || (az && az.campagna) || year()), yr = (d) => +String(d || '').slice(0, 4);
    const prima = (r) => yr(r.data) && yr(r.data) < anno, dentro = (r) => yr(r.data) === anno || !yr(r.data);
    const acq = rows('qcAcquisti'), tr = rows('qcTrattamenti'), se = rows('qcSemine');
    const prodotti = rows('qcProdotti').map((p) => {
      const isF = (p.tipo || 'Fitosanitario') === 'Fitosanitario', usi = isF ? tr : se;
      const pre = acq.filter((a) => a.prodotto === p.nome && prima(a)).reduce((t, a) => t + (+a.quantita || 0), 0) - usi.filter((u) => u.prodotto === p.nome && prima(u)).reduce((t, u) => t + (+u.quantita || 0), 0);
      return pre ? Object.assign({}, p, { giacIniz: Math.round(((+p.giacIniz || 0) + pre) * 1000) / 1000 }) : p;
    });
    qcMigraAutocert(); qcMigraCampiAnno(); qcMigraAsporti();
    const ac = rows('qcAutocert').find((x) => +x.anno === anno) || null;
    return { azienda: az && Object.assign({}, az, { macchina: ac ? ac.macchina : '', dataAutocert: ac ? ac.data : '' }), autocert: ac, anno, prodotti, campi: rows('qcCampi').map((c) => { const ca = caDi(c.idc, anno) || {}; return Object.assign({}, c, { ha: az && +az.haDaAnno && anno >= +az.haDaAnno ? (ca.fascicolo == null ? '' : ca.fascicolo) : c.ha, fascicolo: ca.fascicolo == null ? '' : ca.fascicolo, prodAttesa: ca.prodAttesa == null ? '' : ca.prodAttesa, fio1: ca.fio1 || '', fio2: ca.fio2 || '', racc: ca.racc || '', _ca: ca.id ? ca : null }, ((a) => (a ? { asN: a.asN, asP: a.asP, asK: a.asK, _as: a } : asReg(c.coltura) || {}))(asDi(c.coltura, anno))); }),
      acquisti: acq.filter(dentro), trattamenti: tr.filter(dentro), semine: se.filter(dentro), operazioni: rows('qcOperazioni').filter(dentro) };
  };
  /* nuovo anno di campagna: si parte dal quaderno corrente (azienda, campi, prodotti, giacenze finali -> iniziali) con registri vuoti */
  const qcNuovoAnno = () => {
    const az = rows('qcAzienda')[0]; if (!az) return toast('Compila prima i dati azienda');
    const yy = (x) => +String(x || '').slice(0, 4), cur = +az.campagna || +year();
    const noti = [cur, ...(az.anni || []), ...rows('qcTrattamenti').map((t) => yy(t.data)), ...rows('qcAcquisti').map((t) => yy(t.data)), ...rows('qcCampiAnno').map((t) => +t.anno), ...rows('qcAsporti').map((t) => +t.anno)].filter((a) => a >= 2000 && a <= 2100);
    const nuovo = Math.max(...noti) + 1, dn = qcData(nuovo), conGiac = dn.prodotti.filter((p) => (+p.giacIniz || 0) > 0).length;
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    dlg.append(h('h3', {}, '➕ Nuova campagna ' + nuovo),
      h('p', { class: 'note' }, 'Il quaderno ' + nuovo + ' parte da quello attuale, senza cancellare niente degli anni precedenti.'),
      h('ul', {}, h('li', {}, '✅ Riportati: dati azienda, ' + dn.campi.length + ' campi con particelle, ' + dn.prodotti.length + ' prodotti'),
        h('li', {}, '🆕 Superfici delle colture azzerate: da inserire dal fascicolo aziendale vidimato del ' + nuovo),
        h('li', {}, '✅ Giacenza iniziale: ' + conGiac + ' prodotti partono dalla giacenza finale del ' + (nuovo - 1)),
        h('li', {}, '🆕 Vuoti: trattamenti, acquisti, semine, operazioni, fioritura e raccolta (da compilare con la guida)')),
      h('div', { class: 'bar' }, btn('Crea ' + nuovo, () => { if (!az.haDaAnno) az.haDaAnno = nuovo; az.anni = [...new Set([...(az.anni || []), nuovo])]; az.campagna = nuovo; az.updated = NOW(); save(); dlg.close(); route(); toast('Campagna ' + nuovo + ' creata'); }, 'pri'), btn('Annulla', () => dlg.close(), '')));
    dlg.showModal();
  };
  const qcCambiaAnno = () => {
    const az = rows('qcAzienda')[0]; if (!az) return toast('Compila prima i dati azienda');
    const cur = +az.campagna || +year(), yy = (d) => +String(d || '').slice(0, 4);
    const anni = [...new Set([cur - 1, cur, cur + 1, +year(), +year() + 1, ...rows('qcTrattamenti').map((t) => yy(t.data)), ...rows('qcAcquisti').map((t) => yy(t.data))].filter((a) => a > 2000))].sort((a, b) => b - a);
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const sel = h('select', {}, anni.map((a) => h('option', { value: a, selected: a === cur }, String(a) + (a === cur ? ' (in corso)' : ''))));
    dlg.append(h('h3', {}, '📅 Cambia anno del quaderno'), h('p', { class: 'note' }, 'Il quaderno, i registri e i controlli mostrano solo la campagna scelta. I dati degli altri anni restano salvati. La giacenza iniziale del magazzino è quella finale degli anni precedenti; fioritura e raccolta vanno reinserite per ogni anno.'),
      h('label', { class: 'sc-f' }, h('span', {}, 'Campagna'), sel),
      h('div', { class: 'bar' }, btn('Applica', () => { az.campagna = +sel.value; az.updated = NOW(); save(); dlg.close(); route(); toast('Quaderno ' + sel.value); }, 'pri'), btn('Annulla', () => dlg.close(), '')));
    dlg.showModal();
  };
  /* schede di sicurezza dei prodotti fitosanitari: apri, cerca sul web, incolla il link */
  function qcSds(d) {
    const fito = d.prodotti.filter((p) => (p.tipo || 'Fitosanitario') === 'Fitosanitario').sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
    if (!fito.length) return null;
    const imposta = (p) => { const r = rows('qcProdotti').find((x) => x.id === p.id); if (!r) return; const v = prompt('Link alla scheda di sicurezza di “' + p.nome + '” (https://…)', r.sds || ''); if (v == null) return; const t = v.trim(); if (t && !/^https?:\/\//i.test(t)) return toast('Il link deve iniziare con https://'); r.sds = t; r.updated = NOW(); save(); route(); };
    const cerca = (p) => window.open('https://www.google.com/search?q=' + encodeURIComponent('"' + p.nome + '" ' + (p.sostanza || '') + ' scheda di dati di sicurezza pdf'), '_blank', 'noopener');
    return h('section', { class: 'pr-sec' }, h('div', { class: 'az-h' }, h('h3', {}, '🧪 Schede di sicurezza', h('span', { class: 'az-n' }, fito.filter((p) => p.sds).length + '/' + fito.length))),
      h('div', { class: 'list' }, fito.map((p) => h('article', { class: 'card' }, h('b', {}, (p.sds ? '✅ ' : '⬜ ') + p.nome), h('div', { class: 'note' }, p.sostanza || ''),
        h('div', { class: 'bar' }, p.sds ? btn('📄 Apri', () => window.open(p.sds, '_blank', 'noopener'), 'pri') : btn('🔎 Cerca sul web', () => cerca(p), 'pri'), btn(p.sds ? '✎ Cambia link' : '🔗 Incolla link', () => imposta(p), ''))))));
  }
  /* guida alla compilazione: passi della campagna con stato e link alla correzione */
  function qcGuida(d, ck) {
    const doc = (...n) => ck.filter((c) => n.includes(c.doc)), go = (list, ek, preset) => () => { const r = list.find((c) => c.ref); if (r) qcFix(r.ref); else if (ek) { if (preset) openForm(ek, null, preset); else location.hash = '#/campagna/' + ek; } };
    const sem = (d.semine || []).length + (d.prodotti || []).filter((p) => p.tipo && p.tipo !== 'Fitosanitario').length;
    const passi = [
      ['Dati azienda', doc('Anagrafica'), null, 1, 'qcAzienda'],
      ['Autocertificazione irroratrice ' + d.anno, doc('Autocertificazione'), null, 1, 'qcAutocert'],
      ['Campi: particelle e superficie', doc('Campi'), d.campi.length, 'Nessun campo', 'qcCampi'],
      ['Fioritura e raccolta ' + d.anno, doc('Fenologia'), d.campi.length, 'Nessun campo', 'schedaCampo'],
      ['Prodotti: registrazione e sostanza attiva', doc('Magazzino'), d.prodotti.length, 'Nessun prodotto', 'qcProdotti'],
      ['Schede di sicurezza dei prodotti', doc('Schede di sicurezza'), d.prodotti.length, 'Nessun prodotto', 'qcProdotti'],
      ['Acquisti ' + d.anno + ' (fatture)', doc('Acquisti'), d.acquisti.length, 'Nessun acquisto registrato nel ' + d.anno, 'qcAcquisti', { data: d.anno + '-' + L.today().slice(5) }],
      ['Trattamenti ' + d.anno, doc('Trattamenti'), d.trattamenti.length, 'Nessun trattamento registrato nel ' + d.anno, 'qcTrattamenti'],
      ['Operazioni colturali ' + d.anno, doc('Operazioni'), d.operazioni.length, 'Nessuna operazione (potatura, trinciatura, raccolta…)', 'qcOperazioni'],
      ['Semine, sovesci e fertilizzanti', doc('Semine', 'Fertilizzanti'), sem, 'Nessuna semina o concime registrato', 'qcSemine'],
      ['Verifiche, asporti e disciplinare', doc('Stima asporti', 'Disciplinare'), 1, 1, 'qcCampi'],
    ];
    const stato = passi.map(([t, list, n, vuoto]) => ({ t, list, ok: !list.length && (n === null || n > 0), vuoto: n === 0 ? vuoto : '' }));
    const fatti = stato.filter((x) => x.ok).length;
    return h('section', { class: 'pr-sec' }, h('div', { class: 'az-h' }, h('h3', {}, '🧭 Guida alla compilazione ' + d.anno, h('span', { class: 'az-n' }, fatti + '/' + passi.length))),
      h('div', { class: 'qg-bar' }, h('i', { style: 'width:' + Math.round(fatti / passi.length * 100) + '%' })),
      h('div', { class: 'list' }, passi.map((p, i) => { const x = stato[i];
        return h('article', { class: 'card go', tabindex: '0', role: 'button', onclick: go(x.list, p[4], p[5]), onkeydown: (ev) => { if (ev.key === 'Enter') go(x.list, p[4], p[5])(); } },
          h('b', {}, (x.ok ? '✅ ' : x.list.length ? '⚠️ ' : '⬜ ') + x.t), h('div', { class: 'note' }, x.ok ? 'Completo' : x.list.length ? x.list.length + ' da completare – tocca per correggere il primo: ' + x.list[0].voce : x.vuoto + ' – tocca per aggiungere')); })));
  }
  const QC_KEYS = ['qcFasi', 'qcAzienda', 'qcAutocert', 'qcCampi', 'qcCampiAnno', 'qcAsporti', 'qcProdotti', 'qcAcquisti', 'qcTrattamenti', 'qcSemine', 'qcOperazioni'];
  async function qcPdf() {
    toast('Preparo il quaderno…');
    const need = (src, test) => test() ? 0 : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error('file ' + src + ' non disponibile')); document.head.append(sc); });
    await need('vendor/pdf-lib.min.js', () => window.PDFLib); await need('quaderno.js', () => window.Quaderno);
    const d = qcData(); if (!d.campi.length) return toast('Importa prima i dati del quaderno');
    const bytes = await window.Quaderno.build(d, window.PDFLib);
    await deliver(bytes, 'Quaderno-di-campagna-' + ((d.azienda && d.azienda.campagna) || year()) + '.pdf', 'application/pdf');
    toast('Quaderno pronto');
  }
  /* apre il record da correggere e porta il cursore sul campo segnalato */
  function qcFix(ref) {
    openForm(ref.e, ref.r || null, ref.p);
    if (!ref.f) return;
    setTimeout(() => { const el = document.querySelector('#dlg [name="' + ref.f + '"]'); if (!el) return; el.classList.add('fix'); try { el.scrollIntoView({ block: 'center' }); el.focus(); } catch (e) { /* campo non visibile */ } }, 80);
  }
  function qcImport(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const j = JSON.parse(rd.result); if (j.formato !== 'gestionale-quaderno') throw new Error('non è un file del quaderno');
        if (rows('qcCampi').length && !confirm('Il quaderno contiene già dei dati: l\'importazione sovrascrive i record con lo stesso codice (le tue modifiche a quei record andranno perse). Continuo?')) return;
        const now = new Date().toISOString(); let n = 0;
        for (const ek of QC_KEYS) for (const it of (j[ek] || [])) {
          const rec = Object.assign({}, it, { updated: now, id: toUuid(it.id) }), i = rows(ek).findIndex((x) => x.id === rec.id);
          if (i >= 0) rows(ek)[i] = rec; else rows(ek).push(rec); n++;
        }
        save(); route(); toast(n + ' record importati nel quaderno');
      } catch (e) { toast('Importazione non riuscita: ' + (e.message || e)); }
    };
    rd.readAsText(file);
  }
  function viewQuaderno() {
    const d = qcData(), has = d.campi.length > 0;
    const fi = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => { if (e.target.files[0]) qcImport(e.target.files[0]); e.target.value = ''; } });
    const root = h('div', {}, h('h3', {}, '📘 Quaderno di campagna ' + ((d.azienda && d.azienda.campagna) || year())),
      d.azienda && h('div', { class: 'chips' }, h('span', { class: 'note' }, 'Campagna: '), ...(() => { const yy = (x) => +String(x || '').slice(0, 4), cur = +d.azienda.campagna || year();
        const anni = [...new Set([2026, 2027, 2028, cur, ...(d.azienda.anni || []), ...rows('qcTrattamenti').map((t) => yy(t.data)), ...rows('qcAcquisti').map((t) => yy(t.data))].filter((a) => a >= 2020 && a <= 2040))].sort((a, b) => a - b);
        return anni.map((a) => h('a', { class: 'chip' + (a === cur ? ' on' : ''), href: 'javascript:void 0', onclick: () => { if (a === cur) return; d.azienda.campagna = a; const r = rows('qcAzienda')[0]; if (r) { r.campagna = a; r.updated = NOW(); } save(); route(); toast('Campagna ' + a); } }, String(a))).concat([h('a', { class: 'chip', href: 'javascript:void 0', onclick: qcNuovoAnno }, '➕ Nuovo anno')]); })()),
      h('div', { class: 'bar' }, btn('📄 Genera quaderno PDF', () => qcPdf().catch((e) => toast('PDF non riuscito: ' + (e.message || e))), has ? 'pri' : ''),
        btn('✏️ Dati azienda', () => openForm('qcAzienda', d.azienda || null), d.azienda ? '' : 'pri'), d.azienda && btn('📅 Cambia anno (' + d.anno + ')', qcCambiaAnno, ''), btn('📥 Importa da file', () => fi.click(), has ? '' : 'pri'), fi));
    if (!has) { root.append(h('div', { class: 'empty' }, 'Nessun dato nel quaderno. Importa il file “quaderno-2026.json” (Importa da file) oppure inserisci campi, prodotti e trattamenti dalle schede qui sopra.')); return root; }
    const ck = window.Quaderno ? window.Quaderno.checks(d) : null;
    root.append(tiles([['Campi', d.campi.length], ['Prodotti', d.prodotti.length], ['Trattamenti', d.trattamenti.length], ['Operazioni', d.operazioni.length]]));
    const box = h('div', {}); root.append(box);
    const draw = (ck) => {
      const m = ck.filter((c) => c.t === 'm'), v = ck.filter((c) => c.t === 'v');
      box.replaceChildren(qcGuida(d, ck), qcSds(d), h('h3', {}, '⚠️ Da completare e verificare'), h('p', { class: 'note' }, m.length + ' dati mancanti · ' + v.length + ' da verificare. Nel PDF questi punti sono evidenziati in giallo.'),
        ck.length ? h('div', { class: 'list' }, ck.map((c) => h('article', { class: 'card' + (c.ref ? ' go' : ''), tabindex: c.ref ? '0' : null, role: c.ref ? 'button' : null, onclick: c.ref ? () => qcFix(c.ref) : null, onkeydown: c.ref ? (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); qcFix(c.ref); } } : null }, h('div', { class: 'card-t' }, c.voce), h('div', { class: 'card-m' }, c.doc + ' · ' + c.azione), h('div', { class: 'card-a' }, tag(c.t === 'm' ? 'Mancante' : 'Verificare', c.t === 'm' ? 'warn' : 'info'), c.ref && h('span', { class: 'go-l' }, 'Correggi ›')))))
          : h('div', { class: 'empty' }, 'Nessun dato mancante: il quaderno è completo.'),
        h('p', { class: 'note' }, 'I dati del quaderno sono salvati solo nel tuo gestionale (e sincronizzati con il tuo spazio privato), mai nel codice pubblicato.'));
    };
    if (ck) draw(ck); else { const sc = document.createElement('script'); sc.src = 'quaderno.js'; sc.onload = () => draw(window.Quaderno.checks(qcData())); sc.onerror = () => draw([]); document.head.append(sc); }
    return root;
  }


  /* ---------- Quaderno a video: stesse pagine e stessa struttura della stampa PDF ---------- */
  function viewQuadernoVista() {
    const root = h('div', { class: 'qv' });
    const draw = () => {
      const Q = window.Quaderno, d = qcData(ui.qcAnno ? +ui.qcAnno : undefined), az = d.azienda || {}, anno = az.campagna || d.anno, has = Q.has, n = Q.n, fd = Q.fd, fdn = Q.fdn;
      const testata = (az.ragione ? az.ragione.split(' di ')[0] : 'Azienda agricola') + ' · CUAA ' + (az.cuaa || '—');
      const sec = (titolo, id, ...kids) => h('section', { class: 'qp', id: 'qp-' + id }, h('div', { class: 'qp-h' }, h('b', {}, titolo), h('span', {}, testata)), ...kids);
      const hd = (t) => h('h4', { class: 'qp-hd' }, t);
      const kv = (items, cols) => h('div', { class: 'qp-kv' + (cols ? ' c' + cols : '') }, items.map((it) => h('div', { class: 'qp-k' + (it[2] ? ' miss' : '') + (it[3] ? ' b' : '') }, h('small', {}, it[0]), h('span', {}, has(it[1]) ? it[1] : '—'))));
      const tab = (cols, rws) => h('div', { class: 'qp-tw' }, h('table', { class: 'qp-t' }, h('thead', {}, h('tr', {}, cols.map((c) => h('th', { class: c.al ? 'al-' + c.al : '' }, c.h)))),
        h('tbody', {}, rws.map((row) => { const cells = row.cells || row; return h('tr', { class: (row.total ? 'tot' : '') + (row.go ? ' go' : ''), tabindex: row.go ? '0' : null, title: row.go ? 'Tocca per aprire e modificare' : null, onclick: row.go || null }, cells.map((cell, i) => { const t = cell && typeof cell === 'object' ? cell.t : cell; return h('td', { class: (cols[i].al ? 'al-' + cols[i].al : '') + (cell && cell.miss ? ' miss' : '') + (row.bold ? ' b' : '') }, has(t) ? String(t) : ''); })); }))));
      const vuoto = (t) => h('p', { class: 'qp-nil' }, t);
      const G = (arr, ek, rec) => { arr.go = () => openForm(ek, rows(ek).find((x) => x.id === (rec && rec.id)) || rec); return arr; };
      const firma = () => h('div', { class: 'qp-sig' }, h('span', {}, 'DATA'), h('span', {}, 'FIRMA DEL TITOLARE'));
      const campi = (d.campi || []).slice().sort((a, b) => Q.collator.compare(a.idc, b.idc));
      const out = [], GRP = [['doc', 'Documento'], ['voce', 'Elemento (campo/prodotto)'], ['azione', 'Cosa fare'], ['tutti', 'Nessuno']];
      const CH = Q.checks(d), nM = CH.filter((c) => c.t === 'm').length, nV = CH.filter((c) => c.t === 'v').length;
      /* 1 · dati da completare */
      out.push(sec('Dati da completare e verificare', 'chk', h('h3', {}, '⚠ Dati da completare e verificare – Campagna ' + anno),
        h('p', { class: 'note' }, nM + ' dati mancanti · ' + nV + ' da verificare. Come nella stampa, i punti da completare sono evidenziati in giallo. Tocca una voce per correggerla.'),
        CH.length ? h('div', {}, h('div', { class: 'chips' }, h('small', {}, 'Raggruppa per: '), ...GRP.map(([k, l]) => h('a', { class: 'chip' + ((ui.qcGrp || 'doc') === k ? ' on' : ''), href: 'javascript:void 0', onclick: () => { ui.qcGrp = k; draw(); } }, l))),
          ...(() => { const gk = ui.qcGrp || 'doc', mp = new Map(); for (const c of CH) { const k = gk === 'doc' ? c.doc : gk === 'voce' ? String(c.voce).split(':')[0] : gk === 'azione' ? c.azione : ''; if (!mp.has(k)) mp.set(k, []); mp.get(k).push(c); }
            const tb = (list) => h('div', { class: 'qp-tw' }, h('table', { class: 'qp-t' }, h('thead', {}, h('tr', {}, ['Documento', 'Voce', 'Cosa fare'].map((x) => h('th', {}, x)))),
              h('tbody', {}, list.map((c) => h('tr', { class: c.ref ? 'go' : '', onclick: c.ref ? () => qcFix(c.ref) : null }, h('td', {}, c.doc), h('td', {}, (c.t === 'v' ? '[verificare] ' : '') + c.voce), h('td', {}, c.azione))))));
            if (gk === 'tutti') return [tb(CH)];
            return [...mp.entries()].sort((a, b) => Q.collator.compare(a[0], b[0])).map(([k, list]) => h('details', { class: 'qp-grp', open: true }, h('summary', {}, h('b', {}, k || '—'), h('span', { class: 'az-n' }, list.length)), tb(list))); })())
          : h('p', { class: 'qp-ok' }, 'Nessun dato mancante: il quaderno è completo')));
      /* 2 · anagrafica */
      out.push(sec('Anagrafica', 'ana', h('h3', {}, 'Registri Aziendali delle Operazioni Colturali e di Magazzino'), h('p', { class: 'note' }, (az.disciplinare || 'PSR - Produzione Integrata') + ' · Campagna ' + anno),
        hd('Anagrafica'), kv([['Ragione sociale', az.ragione, !has(az.ragione)], ['CUAA', az.cuaa, !has(az.cuaa)], ['Partita IVA', az.piva, !has(az.piva)]]),
        hd('Domicilio o sede legale'), kv([['Indirizzo e n. civico', az.indirizzo, !has(az.indirizzo)], ['Comune', az.comune, !has(az.comune)], ['Provincia', az.prov, !has(az.prov)]]),
        hd('Ubicazione azienda (se diversa dalla sede legale)'), kv([['Indirizzo', az.ubIndirizzo], ['Comune', az.ubComune], ['Provincia', az.ubProv]]),
        hd('Rappresentante legale / titolare'), kv([['Cognome e nome', az.titolare, !has(az.titolare)], ['Data di nascita', fdn(az.nascita), !has(az.nascita)], ['Comune di nascita', az.nascitaComune, !has(az.nascitaComune)]]),
        h('button', { type: 'button', class: 'qp-ed', onclick: () => openForm('qcAzienda', rows('qcAzienda').find((x) => x.id === az.id) || az) }, '✏️ Modifica anagrafica')));
      /* 3 · autocertificazione */
      const parti = String(az.ragione || '').split(' di '), citta = String(az.comune || '').replace(/^\d+\s*-\s*/, '');
      const nome = String(az.titolare || '').trim().split(/\s+/), nomeEsteso = (nome.length > 1 ? nome.slice(1).join(' ') + ' ' + nome[0] : nome[0] || '').toUpperCase();
      out.push(sec('Autocertificazione macchina irroratrice', 'aut',
        h('div', { class: 'qp-ind' }, [parti[0], parti[1], az.cuaa, az.piva, az.indirizzo, (az.comune || '') + (az.prov ? ' - ' + az.prov : '')].filter(has).map((l, i) => h('div', { class: i < 2 ? 'b' : '' }, l))),
        h('p', { class: 'qp-og' }, 'Oggetto: autocertificazione macchina irroratrice – anno ' + anno),
        h('p', {}, 'Il sottoscritto ' + (parti[1] ? parti[1].toUpperCase() : nomeEsteso) + ', nato ad ' + String(az.nascitaComune || '').toUpperCase() + ' il ' + fdn(az.nascita) + ', residente a ' + citta.toUpperCase() + ' (' + (az.prov || '') + ') ' + (az.indirizzo || '') + ', con la presente dichiara che gli interventi fitosanitari nella propria azienda vengono eseguiti utilizzando la seguente macchina irroratrice:'),
        h('div', { class: 'qp-mac' + (has(az.macchina) ? '' : ' miss') }, String(az.macchina || '—').toUpperCase()),
        h('p', {}, citta + ', lì ' + fd(az.dataAutocert)), h('p', { class: 'qp-dich' }, 'Il dichiarante')));
      /* 4 · una pagina per campo */
      for (const c of campi) out.push(sec('Identificativo Campi – Colture', 'c-' + c.id, h('small', { class: 'qp-lbl' }, 'ID CAMPO'), h('h3', { class: 'qp-big' }, c.idc),
        h('div', { class: 'qp-pills' }, [c.tipologia, c.coltura, 'Campagna ' + anno].filter(has).map((t) => h('span', {}, t))),
        hd('Dati del campo'), kv([['Tipologia', c.tipologia, !has(c.tipologia)], ['Coltura', c.coltura, !has(c.coltura)], ['Comune – foglio – particella/e', Q.catasto(c.particelle), !has(c.particelle)], ['Superficie', has(c.ha) ? n(c.ha, 4) + ' ha' : '', !(+c.ha > 0)]]),
        hd('Fenologia e raccolta – campagna ' + anno),
        kv([['Inizio fioritura', fd(c.fio1), !c.allev && !c.nessunaRacc && !has(c.fio1)], ['Fine fioritura', fd(c.fio2), !c.allev && !c.nessunaRacc && !has(c.fio2)], c.nessunaRacc && !c.allev ? ['Raccolta', 'Nessuna raccolta nella campagna ' + anno] : ['Data raccolta', fd(c.racc), !c.allev && !has(c.racc)]]),
        hd('Note'), h('div', { class: 'qp-note' + (has(c.verifica) ? ' miss' : '') }, c.note || '', has(c.verifica) ? h('b', {}, ' (!) ' + c.verifica) : null),
        h('button', { type: 'button', class: 'qp-ed', onclick: () => openForm('qcCampi', rows('qcCampi').find((x) => x.id === c.id) || c) }, '✏️ Modifica campo')));
      /* 5 · magazzino fitosanitari + registro trattamenti */
      for (const p of Q.fito(d)) {
        const b = Q.bilancio(d, p), u = p.unita || '';
        out.push(sec('Registro Magazzino Fitosanitari', 'f-' + p.id, h('h3', {}, p.nome),
          kv([['Formulato commerciale', p.nome, false, 1], ['Tipologia', p.categoria, !has(p.categoria)], ['Sostanza attiva', p.sostanza, !has(p.sostanza)], ['N. di registrazione', Q.regTxt(p), !has(p.registrazione)], ['Giacenza iniziale', n(b.iniziale) + ' ' + u], ['Giacenza finale', n(b.finale) + ' ' + u, b.finale < -0.005, 1]], 2),
          hd('Acquisti'),
          b.acq.length ? tab([{ h: 'Data consegna (DDT)' }, { h: 'Quantità', al: 'r' }, { h: 'Numero fattura', al: 'c' }, { h: 'Data fattura', al: 'c' }, { h: 'DDT n.', al: 'c' }],
            b.acq.map((a) => G([fd(a.data), n(a.quantita) + ' ' + u, { t: a.fattura, miss: !has(a.fattura) }, fd(a.dataFattura), a.ddt || ''], 'qcAcquisti', a)).concat([{ cells: ['Totale acquistato', n(b.acquistato) + ' ' + u, '', '', ''], bold: 1, total: 1 }])) : vuoto('Nessun acquisto registrato'),
          hd('Registro dei trattamenti'),
          tab([{ h: 'Data' }, { h: 'ID campo' }, { h: 'Dose (kg-l/ha)', al: 'r' }, { h: 'Fase fenologica' }, { h: 'Patogeno' }, { h: 'Dose (kg/hl)', al: 'r' }, { h: 'Volume miscela (hl)', al: 'r' }, { h: 'Quantità tot. (kg-l)', al: 'r' }, { h: 'Note' }],
            b.usi.slice().sort(Q.byDate).map((t) => G([fd(t.data), t.campo, { t: n(t.doseHa), miss: !(+t.doseHa > 0) }, { t: t.fase, miss: !has(t.fase) }, { t: t.avversita, miss: !has(t.avversita) }, n(t.doseHl), n(t.volume), n(t.quantita), t.note || '—'], 'qcTrattamenti', t))
              .concat([{ cells: ['', 'Totale utilizzato', '', '', '', '', '', n(b.utilizzato) + ' ' + u, ''], bold: 1, total: 1 }])),
          firma()));
      }
      /* 6 · registro fertilizzanti */
      for (const p of Q.sem(d)) {
        const b = Q.bilancio(d, p), u = p.unita || 'kg', rr = []; let sHa = 0;
        for (const sm of b.usi.slice().sort(Q.byDate)) for (const idc of Q.campiDi(sm.campi)) { const c = campi.find((x) => x.idc === idc), ha = c ? +c.ha : 0; sHa += ha; rr.push(G([fd(sm.data), idc, n(ha, 4), n(sm.doseHa), n(ha * (+sm.doseHa || 0))], 'qcSemine', sm)); }
        out.push(sec('Registro Fertilizzanti', 'z-' + p.id, h('h3', {}, p.nome + ' – sovescio'),
          kv([['Campagna', String(anno)], ['Formulato', p.formulato || ''], ['Sostanza attiva', p.sostanza, !has(p.sostanza)], ['Unità di misura', u], ['Giacenza iniziale', n(b.iniziale) + ' ' + u], ['Totale utilizzo', n(b.utilizzato) + ' ' + u], ["Acquistato nell'anno", n(b.acquistato) + ' ' + u], ['Giacenza finale', n(b.finale) + ' ' + u, b.finale < -0.005]], 2),
          hd('Acquisti'),
          b.acq.length ? tab([{ h: 'Data' }, { h: 'Quantità', al: 'r' }, { h: 'Unità di misura', al: 'c' }, { h: 'Fattura' }],
            b.acq.map((a) => G([fd(a.data), n(a.quantita), u, { t: (a.fattura || '') + (a.dataFattura ? ' del ' + fd(a.dataFattura) : ''), miss: !has(a.fattura) }], 'qcAcquisti', a)).concat([{ cells: ['Totale', n(b.acquistato), '', ''], bold: 1, total: 1 }])) : vuoto('Nessun acquisto registrato'),
          hd('Registro fertilizzazioni'),
          tab([{ h: 'Data' }, { h: 'ID campo' }, { h: 'Superficie (ha)', al: 'r' }, { h: 'Dose (kg/ha)', al: 'r' }, { h: 'Quantità (kg)', al: 'r' }], rr.concat(rr.length ? [{ cells: ['Totale', '', n(sHa, 4), '', n(b.utilizzato)], bold: 1, total: 1 }] : [])),
          firma()));
      }
      /* 7 · operazioni colturali */
      out.push(sec('Registro Operazioni Colturali', 'op', h('h3', {}, 'Registro Operazioni Colturali – Campagna ' + anno),
        tab([{ h: 'Data' }, { h: 'Operazione' }, { h: 'ID campo' }, { h: 'Note' }], (d.operazioni || []).slice().sort((a, b) => Q.byDate(a, b) || Q.collator.compare(a.operazione, b.operazione)).map((o) => G([fd(o.data), o.operazione, o.campi, o.note || ''], 'qcOperazioni', o))), firma()));
      /* 8 · semine */
      const dSem = (d.semine || []).slice().sort(Q.byDate);
      if (dSem.length) {
        const tot = {}; dSem.forEach((x) => { tot[x.prodotto] = Q.r2((tot[x.prodotto] || 0) + (+x.quantita || 0)); });
        const cs = Object.entries(tot).sort((a, b) => Q.collator.compare(a[0], b[0]));
        out.push(sec('Registro Semine', 'sem', h('h3', {}, 'Registro Semine – Campagna ' + anno),
          kv([['Campagna', String(anno)], ['Data/e di semina', [...new Set(dSem.map((x) => x.data))].map(fd).join(', ')]], 2),
          hd('Identificativo dei campi e delle colture'), tab([{ h: 'ID campo' }, { h: 'Coltura' }], [...new Set(dSem.flatMap((x) => Q.campiDi(x.campi)))].sort(Q.collator.compare).map((i) => G([i, (campi.find((c) => c.idc === i) || {}).coltura || ''], 'qcCampi', campi.find((c) => c.idc === i) || {}))),
          hd('Sementi'), tab([{ h: 'Descrizione' }, { h: 'Quantità (kg)', al: 'r' }], cs.map(([k, q]) => [k, n(q) + ' kg']).concat([{ cells: ['Totale', n(cs.reduce((t, x) => t + x[1], 0)) + ' kg'], bold: 1, total: 1 }])), firma()));
      }
      /* 9 · stima asporti */
      const colt = [...new Set(campi.filter((c) => c.tipologia === 'Fruttifero' && ['asN', 'asP', 'asK'].every((k) => +c[k] > 0)).map((c) => c.coltura))].sort(Q.collator.compare);
      for (const col of colt) {
        const list = campi.filter((c) => c.coltura === col && c.tipologia === 'Fruttifero' && ['asN', 'asP', 'asK'].every((k) => +c[k] > 0)), tt = { ha: 0, N: 0, P: 0, K: 0 };
        const rw = list.map((c) => { const pr = +c.prodAttesa || 0, ha = +c.ha || 0, aN = pr * c.asN, aP = pr * c.asP, aK = pr * c.asK; tt.ha += ha; tt.N += aN * ha; tt.P += aP * ha; tt.K += aK * ha; return G([c.idc, n(ha, 4), { t: n(pr), miss: !(pr > 0) }, n(c.asN), n(c.asP), n(c.asK), n(aN), n(aP), n(aK), n(aN * ha), n(aP * ha), n(aK * ha)], 'qcCampi', c); });
        rw.push({ cells: ['Totale coltura', n(tt.ha, 4), '', '', '', '', '', '', '', n(tt.N), n(tt.P), n(tt.K)], bold: 1, total: 1 });
        out.push(sec('Stima Asporti', 'as-' + col, h('h3', {}, 'Stima asporti – ' + col), kv([['Campagna', String(anno)], ['Tipologia di produzione', col]], 2),
          tab([{ h: 'ID campo' }, { h: 'Superficie (ha)', al: 'r' }, { h: 'Produzione attesa (q/ha)', al: 'r' }, { h: 'N unitario (kg/q)', al: 'r' }, { h: 'P₂O₅ unitario (kg/q)', al: 'r' }, { h: 'K₂O unitario (kg/q)', al: 'r' }, { h: 'N asporto (kg/ha)', al: 'r' }, { h: 'P₂O₅ asporto (kg/ha)', al: 'r' }, { h: 'K₂O asporto (kg/ha)', al: 'r' }, { h: 'N totale (kg)', al: 'r' }, { h: 'P₂O₅ totale (kg)', al: 'r' }, { h: 'K₂O totale (kg)', al: 'r' }], rw),
          h('p', { class: 'note' }, 'Asporto (kg/ha) = produzione attesa (q/ha) × asporto unitario (kg/q); totale (kg) = asporto (kg/ha) × superficie (ha).')));
      }
      const indice = [['chk', '⚠ Da completare'], ['ana', 'Anagrafica'], ['aut', 'Autocertificazione'], ['c-', 'Campi (' + campi.length + ')'], ['f-', 'Fitosanitari'], ['z-', 'Fertilizzanti'], ['op', 'Operazioni'], ['sem', 'Semine'], ['as-', 'Asporti']];
      const vai = (p) => () => { const el = root.querySelector('[id^="qp-' + p + '"]'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      root.replaceChildren(h('div', { class: 'qv-bar' }, h('b', {}, '📖 Quaderno di Campagna ' + anno), btn('📄 Scarica PDF', () => qcPdf().catch((e) => toast('PDF non riuscito: ' + (e.message || e))), 'pri'), btn('🖨️ Stampa', () => window.print(), '')),
        h('div', { class: 'chips qv-ix' }, indice.map(([k, l]) => h('a', { class: 'chip', href: 'javascript:void 0', onclick: vai(k) }, l))),
        d.campi.length ? h('div', { class: 'qv-pages' }, out) : h('div', { class: 'empty' }, 'Nessun dato nel quaderno: importa o inserisci campi, prodotti e trattamenti dalle altre schede.'));
    };
    if (window.Quaderno && window.Quaderno.fito) draw(); else { const sc = document.createElement('script'); sc.src = 'quaderno.js'; sc.onload = draw; sc.onerror = () => root.append(h('div', { class: 'empty' }, 'Quaderno non disponibile ora')); document.head.append(sc); }
    return root;
  }


  /* ---------- Fasi fenologiche: elenco a sinistra, a destra i trattamenti dell'anno collegati ---------- */
  function viewFasi() {
    qcMigraFasi();
    const root = h('div', { class: 'fn' });
    const yr = (x) => +String(x || '').slice(0, 4);
    const draw = () => {
      const az = rows('qcAzienda')[0] || {}, anno = +az.campagna || +year();
      const colt = (t) => { const c = rows('qcCampi').find((x) => x.idc === t.campo); return c ? c.coltura : ''; };
      const spOk = (sp, co) => !co || !sp || sp === 'Altro' || (sp === 'Pesco e albicocco' ? /pesc|albic/i.test(co) : String(co).toLowerCase().startsWith(String(sp).toLowerCase().slice(0, 4)));
      const tAnno = rows('qcTrattamenti').filter((t) => yr(t.data) === anno);
      const link = (f) => tAnno.filter((t) => t.fase === f.fase && spOk(f.specie, colt(t))).sort((a, b) => String(a.data).localeCompare(String(b.data)));
      const lista = rows('qcFasi').slice().sort((a, b) => String(a.fase).localeCompare(String(b.fase), 'it'));
      let sel = lista.find((f) => f.id === ui.fasiSel) || lista[0];
      const nuova = () => { const f = { id: uid(), fase: 'Nuova fase', specie: (sel && sel.specie) || 'Pesco e albicocco', updated: NOW() }; rows('qcFasi').push(f); ui.fasiSel = f.id; save(); draw(); setTimeout(() => { const i = root.querySelector('.fn-nome'); if (i) { i.focus(); i.select(); } }, 60); };
      const sx = h('div', { class: 'fn-l' }, h('table', { class: 'qp-t fn-t' }, h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Fase fenologica'), h('th', {}, 'Specie'), h('th', { class: 'al-r' }, 'Trattamenti ' + anno))),
        h('tbody', {}, ...lista.map((f, i) => { const n = link(f).length; return h('tr', { class: 'go' + (sel && f.id === sel.id ? ' on' : ''), tabindex: '0', onclick: () => { ui.fasiSel = f.id; draw(); } }, h('td', {}, String(i + 1)), h('td', {}, f.fase), h('td', {}, f.specie), h('td', { class: 'al-r' }, n ? h('b', {}, String(n)) : '–')); }))),
        h('button', { type: 'button', class: 'fn-add', onclick: nuova }, '＋ Aggiungi fase'));
      let dx;
      if (!sel) dx = h('div', { class: 'empty' }, 'Nessuna fase: aggiungine una con “＋ Aggiungi fase”.');
      else {
        const f = sel, tl = link(f), vecchie = f.fase;
        const nome = h('input', { type: 'text', class: 'fn-nome', value: f.fase || '', onchange: (e) => { const nv = e.target.value.trim(); if (!nv) { e.target.value = f.fase; return; } const coll = rows('qcTrattamenti').filter((t) => t.fase === vecchie); if (coll.length && confirm('Aggiorno la fase anche in ' + coll.length + ' trattamenti già registrati?')) for (const t of coll) { t.fase = nv; t.updated = NOW(); } f.fase = nv; f.updated = NOW(); save(); draw(); } });
        const spe = h('select', { onchange: (e) => { f.specie = e.target.value; f.updated = NOW(); save(); draw(); } }, ...FASI_SPECIE.map((x) => h('option', { value: x, selected: x === f.specie }, x)));
        const altri = tAnno.filter((t) => t.fase !== f.fase && spOk(f.specie, colt(t)));
        const aggiungi = () => { const dlg = document.getElementById('dlg'); dlg.replaceChildren(h('h3', {}, '🔍 Collega un trattamento ' + anno + ' a “' + f.fase + '”'), h('p', { class: 'note' }, altri.length ? 'Tocca il trattamento da collegare (la sua fase fenologica diventa questa).' : 'Nessun altro trattamento del ' + anno + ' disponibile.'),
          h('div', {}, ...altri.slice().sort((a, b) => String(b.data).localeCompare(String(a.data))).map((t) => h('div', { class: 'row', tabindex: '0', onclick: () => { t.fase = f.fase; t.updated = NOW(); save(); dlg.close(); draw(); } }, h('span', { class: 'date' }, L.fmtDate(t.data)), h('span', { class: 't' }, (t.prodotto || '') + ' – ' + (t.campo || ''), h('div', { class: 'note' }, t.fase ? 'ora: ' + t.fase : 'senza fase'))))), h('div', { class: 'bar' }, btn('Chiudi', () => dlg.close(), ''))); dlg.showModal(); };
        dx = h('div', { class: 'fn-d' }, h('div', { class: 'fn-f' }, h('label', { class: 'nf w2' }, h('small', {}, 'Fase fenologica'), nome), h('label', { class: 'nf' }, h('small', {}, 'Specie'), spe), delBtn('qcFasi', f, 'Eliminare la fase “' + f.fase + '”? I trattamenti già registrati restano com’è.')),
          h('h4', { class: 'qp-hd' }, 'Registro dei trattamenti fitosanitari – campagna ' + anno),
          tl.length ? h('div', { class: 'qp-tw' }, h('table', { class: 'qp-t' }, h('thead', {}, h('tr', {}, ['Data', 'Prodotto', 'ID campo', 'Avversità', 'Dose (kg-l/ha)'].map((x) => h('th', {}, x)))),
            h('tbody', {}, ...tl.map((t) => h('tr', { class: 'go', tabindex: '0', onclick: () => openForm('qcTrattamenti', t) }, h('td', {}, L.fmtDate(t.data)), h('td', {}, t.prodotto || ''), h('td', {}, t.campo || ''), h('td', {}, t.avversita || ''), h('td', {}, t.doseHa != null ? String(t.doseHa) : '')))))) : h('p', { class: 'note' }, 'Nessun trattamento del ' + anno + ' collegato a questa fase.'),
          h('div', { class: 'bar' }, btn('🔍 Collega trattamento esistente', aggiungi, ''), btn('＋ Nuovo trattamento', () => openForm('qcTrattamenti', null, { fase: f.fase }), 'pri')),
          (() => { const orf = tAnno.filter((t) => !t.fase || !rows('qcFasi').some((x) => x.fase === t.fase)).length; return orf ? h('p', { class: 'note' }, '⚠ ' + orf + ' trattamenti del ' + anno + ' senza fase o con una fase non presente nell’elenco.') : null; })());
      }
      root.replaceChildren(h('div', { class: 'qv-bar' }, h('b', {}, '🌸 Fasi fenologiche · campagna ' + anno)), h('div', { class: 'fn-wrap' }, sx, dx));
    };
    draw(); return root;
  }

  /* ---------- Quaderno di campagna: schermata iniziale a riquadri ---------- */
  /* ---------- Quaderno: pagine a tabella (cerca, ordina, stampa, + nuovo) ---------- */
  const GRID = {
    qcAzienda: { t: 'Anagrafica', ek: 'qcAzienda', rows: () => rows('qcAzienda'), cols: [['Ragione sociale', (r) => r.ragione], ['CUAA', (r) => r.cuaa], ['Indirizzo', (r) => r.indirizzo], ['Comune', (r) => r.comune], ['Prov.', (r) => r.prov], ['Campagna', (r) => r.campagna, 1]] },
    qcAsporti: { t: 'Asporti unitari N-P-K – disciplinare Regione Piemonte (da caricare ogni anno)', ek: 'qcAsporti', rows: () => rows('qcAsporti'), cols: [['Anno', (r) => r.anno], ['Coltura', (r) => r.coltura], ['N (kg/q)', (r) => r.asN, 1], ['P2O5 (kg/q)', (r) => r.asP, 1], ['K2O (kg/q)', (r) => r.asK, 1], ['Note', (r) => r.note]], ord: ['Anno', -1] },
    qcAutocert: { t: 'Autocertificazione macchina irroratrice (da compilare ogni anno)', ek: 'qcAutocert', rows: () => rows('qcAutocert'), cols: [['Anno', (r) => r.anno], ['Macchina irroratrice', (r) => r.macchina], ['Data', (r) => r.data, 0, 'd']], ord: ['Anno', -1] },
    qcCampi: { t: 'Identificativo dei campi e delle colture', ek: 'qcCampi', rows: () => rows('qcCampi'), cols: [['ID Campo', (r) => r.idc], ['Tipologia', (r) => r.tipologia], ['Coltura', (r) => r.coltura], ['Particelle', (r) => r.particelle], ['Superficie - ha', (r) => r.ha, 1, 0, (r) => (+r.ha > 0 ? h('span', {}, L.num(+r.ha)) : h('span', { class: 'ca-c ca-vuoto', title: 'Superficie da inserire' }, '⚠ da inserire'))], ['Anno impianto', (r) => r.anno, 1],
      ['Fascicolo - ha', (r) => caVal(r, 'fascicolo').v, 1, 0, (r) => caCell(r, 'fascicolo')], ['Inizio fioritura', (r) => caVal(r, 'fio1').v, 0, 'd', (r) => caCell(r, 'fio1')],
      ['Fine fioritura', (r) => caVal(r, 'fio2').v, 0, 'd', (r) => caCell(r, 'fio2')], ['Raccolta', (r) => caVal(r, 'racc').v, 0, 'd', (r) => caCell(r, 'racc')],
      ['Produzione attesa q/ha', (r) => caVal(r, 'prodAttesa').v, 1, 0, (r) => { if (r.tipologia !== 'Fruttifero') return h('span', { class: 'ca-na' }, '–'); const y = caY(), cur = caDi(r.idc, y), v = cur && !caVuoto(cur.prodAttesa) ? cur.prodAttesa : '';
        const put = (val) => { let t = caDi(r.idc, y); if (!t) { t = { id: uid(), campo: r.idc, anno: y }; rows('qcCampiAnno').push(t); } t.prodAttesa = val === '' ? '' : +val; t.updated = NOW(); save(); };
        const inp = h('input', { type: 'number', step: 'any', inputmode: 'decimal', class: 'prod-in' + (v === '' ? ' sc-req' : ''), value: v, placeholder: 'q/ha ' + y, title: 'Produzione attesa ' + y + ' (q/ha) – si salva mentre scrivi', onclick: (e) => e.stopPropagation(), oninput: () => put(inp.value), onchange: () => { put(inp.value); route(); } });
        return inp; }],
      ['Asporti kg/ha (N · P₂O₅ · K₂O)', (r) => { const a = asCampo(r, caY()), p = +caVal(r, 'prodAttesa').v; return a && p > 0 ? [a.asN, a.asP, a.asK].map((x) => Math.round(x * p)).join(' · ') : ''; }, 0, 0, (r) => { const a = asCampo(r, caY()), p = +caVal(r, 'prodAttesa').v;
        if (r.tipologia !== 'Fruttifero') return h('span', { class: 'ca-na' }, '–'); if (!a) return h('span', { class: 'ca-c ca-vuoto', title: 'Coltura non presente nella tabella regionale: carica i coefficienti in «Asporti»' }, '⚠ coefficienti'); if (!(p > 0)) return h('span', { class: 'ca-c ca-vuoto', title: 'Indica la produzione attesa del campo' }, '⚠ produzione attesa');
        return h('span', { title: 'Coefficiente (kg/q) × produzione attesa ' + L.num(p) + ' q/ha' + (a.asReg ? ' · coefficienti Regione Piemonte' : ' · coefficienti inseriti da te') }, [a.asN, a.asP, a.asK].map((x) => L.num(Math.round(x * p))).join(' · ')); }],
      ['Asporti totali kg (N · P₂O₅ · K₂O)', (r) => { const a = asCampo(r, caY()), p = +caVal(r, 'prodAttesa').v, ha = +r.ha; return a && p > 0 && ha > 0 ? [a.asN, a.asP, a.asK].map((x) => Math.round(x * p * ha)).join(' · ') : ''; }, 0, 0, (r) => { const a = asCampo(r, caY()), p = +caVal(r, 'prodAttesa').v, ha = +r.ha; return r.tipologia === 'Fruttifero' && a && p > 0 && ha > 0 ? h('span', { title: 'Asporto kg/ha × superficie ' + L.num(ha) + ' ha' }, [a.asN, a.asP, a.asK].map((x) => L.num(Math.round(x * p * ha))).join(' · ')) : h('span', { class: 'ca-na' }, '–'); }]] },
    qcTrattamenti: { t: 'Registro dei trattamenti fitosanitari', ek: 'qcTrattamenti', rows: () => rows('qcTrattamenti'), cols: [['Data', (r) => r.data, 0, 'd'], ['ID Campo', (r) => r.campo], ['Prodotto', (r) => r.prodotto], ['Avversità', (r) => r.avversita], ['Fase', (r) => r.fase], ['Dose /ha', (r) => r.doseHa, 1], ['Quantità', (r) => r.quantita, 1]], ord: ['Data', -1] },
    qcSemine: { t: 'Registro fertilizzazioni e semine', ek: 'qcSemine', rows: () => rows('qcSemine'), cols: [['Data', (r) => r.data, 0, 'd'], ['Prodotto', (r) => r.prodotto], ['Campi', (r) => r.campi], ['Ha', (r) => r.ha, 1], ['Quantità (kg)', (r) => r.quantita, 1], ['Dose /ha', (r) => r.doseHa, 1], ['Tipo', (r) => r.tipo]], ord: ['Data', -1] },
    qcOperazioni: { t: 'Registro operazioni colturali', ek: 'qcOperazioni', rows: () => rows('qcOperazioni'), cols: [['Data', (r) => r.data, 0, 'd'], ['Operazione', (r) => r.operazione], ['Campi', (r) => r.campi], ['Note', (r) => r.note]], ord: ['Data', -1] },
    qcProdotti: { t: 'Fertilizzanti e fitosanitari (prodotti)', ek: 'qcProdotti', rows: () => rows('qcProdotti'), cols: [['Formulato', (r) => r.nome], ['Tipo', (r) => r.tipo], ['Sostanza attiva', (r) => r.sostanza], ['Unità', (r) => r.unita], ['Giacenza iniziale', (r) => r.giacIniz, 1], ['N. registrazione', (r) => r.registrazione]] },
    qcAcquisti: { t: 'Acquisti', ek: 'qcAcquisti', rows: () => rows('qcAcquisti'), cols: [['Data', (r) => r.data, 0, 'd'], ['Prodotto', (r) => r.prodotto], ['Quantità', (r) => r.quantita, 1], ['Fattura', (r) => r.fattura], ['Fornitore', (r) => r.fornitore]], ord: ['Data', -1] },
    tabRegCampo: { t: 'Registro campo – STAMPA', rows: () => qcAnni().flatMap((y) => qcData(y).campi.map((c) => ({ ...c, _y: y, _r: c }))), cols: [['Campagna', (r) => r._y], ['ID Campo', (r) => r.idc], ['Superficie (ha)', (r) => r.ha, 1], ['Data fioritura', (r) => r.fio1, 0, 'd'], ['Fine fioritura', (r) => r.fio2, 0, 'd'], ['Data raccolta', (r) => r.racc, 0, 'd']], ord: ['Campagna', 1], open: 'qcCampi' },
    tabFito: { t: 'Fitosanitari – STAMPA (giacenze)', rows: () => (window.Quaderno ? qcAnni().flatMap((y) => { const d = qcData(y); return d.prodotti.filter((p) => (p.tipo || 'Fitosanitario') === 'Fitosanitario').map((p) => { const b = window.Quaderno.bilancio(d, p); return { ...p, _y: y, _i: b.iniziale, _f: b.finale }; }); }) : []),
      cols: [['Campagna', (r) => r._y], ['Formulato commerciale', (r) => r.nome], ['Giacenza iniziale', (r) => r._i, 1], ['Giacenza finale', (r) => r._f, 1]], ord: ['Campagna', 1], open: 'qcProdotti' } };
  const GR_Y = { qcAutocert: (r) => r.anno, qcAsporti: (r) => r.anno, qcTrattamenti: (r) => r.data, qcSemine: (r) => r.data, qcOperazioni: (r) => r.data, qcAcquisti: (r) => r.data, tabRegCampo: (r) => r._y, tabFito: (r) => r._y };
  const GR_C = { qcCampi: (r) => r.coltura, tabRegCampo: (r) => r.coltura, qcTrattamenti: (r) => { const c = rows('qcCampi').find((x) => x.idc === r.campo); return c && c.coltura; } };
  const PLUR = { albicocco: 'Albicocche', ciliegio: 'Ciliegie', nocciolo: 'Nocciole', pesco: 'Pesche', melo: 'Mele', pero: 'Pere', susino: 'Susine', vite: 'Uva', uva: 'Uva', prato: 'Prato', noce: 'Noci', castagno: 'Castagne', kiwi: 'Kiwi', olivo: 'Olive' };
  const qcAnni = () => { const yy = (x) => +String(x || '').slice(0, 4), az = rows('qcAzienda')[0] || {};
    qcMigraCampiAnno();
    return [...new Set([+az.campagna || year(), ...(az.anni || []), ...rows('qcTrattamenti').map((t) => yy(t.data)), ...rows('qcAcquisti').map((t) => yy(t.data)), ...rows('qcCampiAnno').map((t) => +t.anno), ...rows('qcAsporti').map((t) => +t.anno)].filter((a) => a >= 2000 && a <= 2100))].sort((a, b) => a - b); };
  function viewGrid(ek) {
    qcMigraAutocert(); qcMigraCampiAnno(); qcMigraAsporti();
    const G = GRID[ek];
    if (ek === 'qcAzienda' && rows('qcAzienda')[0]) { const a = rows('qcAzienda')[0]; if (!ui.qcRec || ui.qcRec.from !== ek) ui.qcRec = { ek, id: a.id, from: ek, ids: [a.id], prev: [] }; }
    if (ui.qcRec && ui.qcRec.from === ek) return viewRecord();
    if (G.rows.toString().includes('Quaderno') && !window.Quaderno) { const sc = document.createElement('script'); sc.src = 'quaderno.js'; sc.onload = () => route(); document.head.append(sc); }
    const DEL_OK = ['qcAsporti', 'qcAcquisti', 'qcTrattamenti', 'qcSemine', 'qcOperazioni', 'qcAutocert'];
    let ord = G.ord ? [G.cols.findIndex((c) => c[0] === G.ord[0]), G.ord[1]] : [0, 1], q = '';
    const SEL = ek === 'qcCampi', selBar = h('div', { class: 'gr-sel' });
    if (SEL && !(ui.qcSel instanceof Set)) ui.qcSel = new Set();
    const tb = h('tbody'), th = h('thead'), nz = (x) => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const COL_E = { pesc: ['🍑', '#f08a5d'], albic: ['🟠', '#f2a33a'], cilieg: ['🍒', '#d6455d'], noccio: ['🌰', '#a1744a'], uva: ['🍇', '#8e5bd1'], prato: ['🌿', '#5aa469'], semin: ['🌾', '#c9b13f'] };
    const idChip = (r) => { const k = Object.keys(COL_E).find((x) => String(r.coltura || r.idc || '').toLowerCase().includes(x)), [em, co] = k ? COL_E[k] : ['🌱', '#8a8a8a'], m = String(r.idc || '').match(/^(.*?)\s*[-–]\s*(\d{4})$/);
      return h('span', { class: 'id-chip', style: '--c:' + co, title: r.idc }, h('i', {}, em), h('b', {}, m ? m[1] : r.idc), m ? h('em', {}, m[2]) : null); };
    const show = (c, r) => { const v = c[1](r); return v == null || v === '' ? '' : c[3] === 'd' ? L.fmtDate(v) : c[2] ? (typeof v === 'number' ? L.num(v) : v) : String(v); };
    let vis = [];
    const draw = () => {
      let list = G.rows(); if (GR_Y[ek] && ui.qcAnno) list = list.filter((r) => String(GR_Y[ek](r) || '').slice(0, 4) === ui.qcAnno); if (GR_C[ek] && ui.qcColt) list = list.filter((r) => String(GR_C[ek](r) || '').toLowerCase() === ui.qcColt); const toks = nz(q).split(/\s+/).filter(Boolean);
      if (toks.length) list = list.filter((r) => { const hay = nz(G.cols.map((c) => show(c, r)).join(' ')); return toks.every((t) => hay.includes(t)); });
      const c = G.cols[ord[0]]; list = list.slice().sort((a, b) => { const x = c[1](a), y = c[1](b); if ((x == null || x === '') && !(y == null || y === '')) return 1; if (!(x == null || x === '') && (y == null || y === '')) return -1;
        return (c[2] ? (+x || 0) - (+y || 0) : String(x).localeCompare(String(y), 'it', { numeric: true })) * ord[1]; });
      vis = list;
      th.replaceChildren(h('tr', {}, SEL ? h('th', { class: 'gr-n' }, h('input', { type: 'checkbox', title: 'Seleziona tutti i visibili', checked: list.length && list.every((r) => ui.qcSel.has(r.id)), onchange: (e) => { list.forEach((r) => (e.target.checked ? ui.qcSel.add(r.id) : ui.qcSel.delete(r.id))); draw(); } })) : h('th', { class: 'gr-n' }, ''), ...G.cols.map((cc, i) => h('th', { class: cc[2] ? 'gr-r' : '', onclick: () => { ord = [i, ord[0] === i ? -ord[1] : 1]; draw(); } }, cc[0] + (ord[0] === i ? (ord[1] > 0 ? ' ▲' : ' ▼') : ''))), DEL_OK.includes(G.ek) ? h('th', { class: 'gr-n' }, '') : null));
      tb.replaceChildren(...(list.length ? list.map((r, i) => h('tr', { onclick: () => { const t = G.ek || G.open, rid = r._r ? r._r.id : r.id; if (rows(t).some((x) => x.id === rid)) { ui.qcRec = { ek: t, id: rid, from: ek, ids: list.map((x) => (x._r ? x._r.id : x.id)), prev: [] }; route(); } } }, SEL ? h('td', { class: 'gr-n', onclick: (e) => e.stopPropagation() }, h('input', { type: 'checkbox', checked: ui.qcSel.has(r.id), onchange: (e) => { e.target.checked ? ui.qcSel.add(r.id) : ui.qcSel.delete(r.id); draw(); } })) : h('td', { class: 'gr-n' }, String(i + 1)), ...G.cols.map((cc, ci) => h('td', { class: cc[2] ? 'gr-r' : '' }, ek === 'qcCampi' && ci === 0 ? idChip(r) : cc[4] ? cc[4](r) : show(cc, r))), DEL_OK.includes(G.ek) && !r._r ? h('td', { class: 'gr-n', onclick: (e) => e.stopPropagation() }, delBtn(G.ek, r, 'Eliminare questa riga? Non si può annullare.')) : DEL_OK.includes(G.ek) ? h('td', {}) : null))
        : [h('tr', {}, h('td', { colspan: G.cols.length + 2, class: 'note' }, 'Nessun dato.'))]));
      if (SEL) { const tutti = G.rows(), scelti = tutti.filter((r) => ui.qcSel.has(r.id)), ha = scelti.reduce((t, r) => t + (+r.ha || 0), 0), idc = scelti.map((r) => r.idc);
        selBar.replaceChildren(...(scelti.length ? [h('b', {}, scelti.length + ' campi · ' + L.num(Math.round(ha * 10000) / 10000) + ' ha'), h('span', {}, 'Inserisci su questi campi:'),
          btn('💧 Trattamento', () => openForm('qcTrattamenti', null, { campo: idc[0], ha: scelti[0].ha, data: L.today(), _altri: idc.slice(1) }), 'pri'),
          h('select', { class: 'gr-op', title: 'Altra operazione sui campi selezionati', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) openForm('qcOperazioni', null, { campi: idc.join(', '), operazione: v }); } },
            h('option', { value: '' }, '🚜 Altra operazione…'), ...ENT.qcOperazioni.fields.find((f) => f.k === 'operazione').list.map((o) => h('option', { value: o }, o))),
          btn('🌱 Concimazione / semina', () => openForm('qcSemine', null, { campi: idc.join(', '), ha: Math.round(ha * 10000) / 10000 }), ''),
          btn('Deseleziona', () => { ui.qcSel.clear(); draw(); }, '')] : [h('small', {}, '☑ Spunta i campi (o scegli una coltura e la casella in alto) per inserire un trattamento, un lavoro o una concimazione su più campi insieme.')])); }
    };
    draw();
    return h('div', { class: 'gr' }, h('h2', { class: 'gr-t' }, G.t),
      h('div', { class: 'gr-bar' }, h('input', { type: 'search', placeholder: 'Cerca in ' + G.t, 'aria-label': 'Cerca', oninput: (e) => { q = e.target.value; draw(); } }), h('span', { class: 'gr-sp' }),
        SEL ? btn('📋 Copia date', caCopiaPrec, '') : null, btn('🖨️', () => window.print(), ''), G.ek && btn('＋', () => openForm(G.ek, null, G.ek === 'qcTrattamenti' ? { data: L.today() } : undefined), 'pri')),
      SEL ? selBar : null,
      GR_C[ek] ? (() => { const all = G.rows().filter((r) => !(GR_Y[ek] && ui.qcAnno) || String(GR_Y[ek](r) || '').slice(0, 4) === ui.qcAnno).map((r) => String(GR_C[ek](r) || '').trim()).filter(Boolean), cnt = {}; all.forEach((c) => { cnt[c.toLowerCase()] = (cnt[c.toLowerCase()] || 0) + 1; });
        const nomi = {}; all.forEach((c) => { nomi[c.toLowerCase()] = c; });
        rows('qcCampi').forEach((c) => { const n = String(c.coltura || '').trim(); if (n && !(n.toLowerCase() in cnt)) { cnt[n.toLowerCase()] = 0; nomi[n.toLowerCase()] = n; } });
        const chip = (v, l, n) => h('a', { class: 'chip' + ((ui.qcColt || '') === v ? ' on' : ''), href: 'javascript:void 0', onclick: () => { ui.qcColt = v; route(); } }, l + (n != null ? ' · ' + n : ''));
        return h('div', { class: 'chips qc-colt' }, chip('', 'Tutte', all.length), ...Object.keys(cnt).sort().map((k) => chip(k, PLUR[k] || nomi[k], cnt[k]))); })() : null,
      h('div', { class: 'gr-w' }, h('table', { class: 'gr-tab' }, th, tb)));
  }

  /* ---------- Quaderno: scheda record con tabelle collegate (stile Ninox) ---------- */
  const QCL = { qcTrattamenti: { campo: ['qcCampi', 'idc'], prodotto: ['qcProdotti', 'nome'] }, qcAcquisti: { prodotto: ['qcProdotti', 'nome'] }, qcSemine: { prodotto: ['qcProdotti', 'nome'] } };
  const ids = (x) => String(x || '').split(/[,;]/).map((v) => v.trim()).filter(Boolean);
  const qcRels = (ek, r) => {
    const tr = GRID.qcTrattamenti.cols, se = GRID.qcSemine.cols, op = GRID.qcOperazioni.cols, ac = GRID.qcAcquisti.cols, T = L.today();
    const f = (list) => list.filter((x) => !ui.qcAnno || String(x.data || '').slice(0, 4) === ui.qcAnno);
    if (ek === 'qcCampi') { const T3 = (x) => caReq(r, x); const anniC = rows('qcCampiAnno').filter((x) => x.campo === r.idc).sort((a, b) => b.anno - a.anno);
      return [['Registro dei Trattamenti Fitosanitari', f(rows('qcTrattamenti').filter((t) => t.campo === r.idc)), tr.filter((c) => c[0] !== 'ID Campo'), 'qcTrattamenti', { campo: r.idc, ha: r.ha, data: T }, 'quantita'],
        ['Stima asporti', rows('qcAsporti').filter((a) => String(a.coltura || '').toLowerCase() === String(r.coltura || '').toLowerCase()).filter((a) => !ui.qcAnno || +a.anno === +ui.qcAnno).sort((a, b) => b.anno - a.anno),
          [['Anno', (x) => x.anno], ['Superficie - ha', () => r.ha, 1], ['Produzione attesa (q/ha)', (x) => (caDi0(r.idc, x.anno) || {}).prodAttesa, 1], ['Azoto – asporto unitario', (x) => x.asN, 1], ['Fosforo – asporto unitario', (x) => x.asP, 1], ['Potassio – asporto unitario', (x) => x.asK, 1], ['Azoto – asporto totale kg', (x) => { const p = +(caDi0(r.idc, x.anno) || {}).prodAttesa, ha = +r.ha; return p > 0 && ha > 0 && +x.asN >= 0 ? Math.round(x.asN * p * ha) : ''; }, 1], ['Fosforo (P₂O₅) – asporto totale kg', (x) => { const p = +(caDi0(r.idc, x.anno) || {}).prodAttesa, ha = +r.ha; return p > 0 && ha > 0 && +x.asP >= 0 ? Math.round(x.asP * p * ha) : ''; }, 1], ['Potassio (K₂O) – asporto totale kg', (x) => { const p = +(caDi0(r.idc, x.anno) || {}).prodAttesa, ha = +r.ha; return p > 0 && ha > 0 && +x.asK >= 0 ? Math.round(x.asK * p * ha) : ''; }, 1]], 'qcAsporti', { coltura: r.coltura, anno: caY() }],
        ['Registro Campo', anniC, [['Campagna', (x) => x.anno], ['Superficie fascicolo - ha', (x) => x.fascicolo, 1, 0, 0, () => T3('fascicolo')], ['Data fioritura', (x) => x.fio1, 0, 'd', 0, () => T3('fio1')], ['Fine fioritura', (x) => x.fio2, 0, 'd', 0, () => T3('fio2')], ['Data raccolta', (x) => x.racc, 0, 'd', 0, () => T3('racc')], ['Produzione attesa q/ha', (x) => x.prodAttesa, 1]], 'qcCampiAnno',
          { campo: r.idc, anno: (anniC.some((x) => +x.anno === caY()) ? Math.max(...anniC.map((x) => +x.anno)) + 1 : caY()) }, null, true],
        ['Registro Fertilizzazioni', f(rows('qcSemine').filter((o) => ids(o.campi).includes(r.idc))), se, 'qcSemine', { campi: r.idc, ha: r.ha }, 'quantita'],
        ['Operazioni colturali', f(rows('qcOperazioni').filter((o) => ids(o.campi).includes(r.idc))), op, 'qcOperazioni', { campi: r.idc }]]; }
    if (ek === 'qcProdotti') return [['Acquisti', f(rows('qcAcquisti').filter((a) => a.prodotto === r.nome)), ac, 'qcAcquisti', { prodotto: r.nome, data: T }, 'quantita'],
      ['Trattamenti', f(rows('qcTrattamenti').filter((t) => t.prodotto === r.nome)), tr, 'qcTrattamenti', { prodotto: r.nome, data: T }, 'quantita'], ['Semine e concimazioni', f(rows('qcSemine').filter((t) => t.prodotto === r.nome)), se, 'qcSemine', { prodotto: r.nome }, 'quantita']];
    return [];
  };
  function viewRecord() {
    const R = ui.qcRec, rec = rows(R.ek).find((x) => x.id === R.id), ent = ENT[R.ek];
    const chiudi = () => { ui.qcRec = null; route(); }, apri = (ek, id) => { ui.qcRec = { ...R, ek, id, prev: [...R.prev, { ek: R.ek, id: R.id }] }; route(); };
    if (!rec) { ui.qcRec = null; return h('p', { class: 'note' }, 'Scheda non trovata.'); }
    const i = R.ids.indexOf(R.id), vai = (k) => { const n = R.ids[(i + k + R.ids.length) % R.ids.length]; if (n && R.ids.length > 1) { ui.qcRec = { ...R, id: n, prev: R.prev }; route(); } };
    const indietro = () => { if (R.prev.length) { const p = R.prev[R.prev.length - 1]; ui.qcRec = { ...R, ek: p.ek, id: p.id, prev: R.prev.slice(0, -1) }; route(); } else chiudi(); };
    const lk = QCL[R.ek] || {};
    const campi = ent.fields.filter((f) => (R.ek === 'qcCampi' && f.k === 'ha') || (rec[f.k] !== undefined && rec[f.k] !== '' && rec[f.k] !== false)).map((f) => {
      if (R.ek === 'qcCampi' && f.k === 'ha') { const inp = h('input', { type: 'number', step: 'any', value: rec.ha == null ? '' : rec.ha, 'aria-label': 'Superficie - ha', class: caVuoto(rec.ha) || !(+rec.ha > 0) ? 'sc-req' : '' });
        inp.addEventListener('change', () => { rec.ha = inp.value === '' ? '' : +inp.value; rec.updated = NOW(); save(); inp.classList.toggle('sc-req', !(+rec.ha > 0)); toast('Salvato'); });
        return h('div', { class: 'rc-f' }, h('small', {}, 'Superficie - ha'), inp, !(+rec.ha > 0) ? h('small', { class: 'ca-vuoto-t' }, '⚠ da inserire') : null); }
      const v = disp(f, rec[f.k]), L2 = lk[f.k], t2 = L2 && rows(L2[0]).find((x) => x[L2[1]] === rec[f.k]);
      return h('div', { class: 'rc-f' + (f.t === 'textarea' ? ' w ta' : R.ek === 'qcAzienda' && f.k === 'ragione' ? ' w' : '') }, h('small', {}, f.l.replace(/\s*\(.*$/, '')), t2 ? h('a', { class: 'rc-v lk', href: 'javascript:void 0', onclick: () => apri(L2[0], t2.id) }, v) : h('div', { class: 'rc-v', title: String(v) }, v)); });
    const calc = [];
    const caBan = h('div', { class: 'rc-ban' });
    const caAgg = () => { if (R.ek !== 'qcCampi') return; const y = caY(), r0 = caDi(rec.idc, y) || {}, L0 = { fascicolo: 'superficie fascicolo', fio1: 'inizio fioritura', fio2: 'fine fioritura', racc: 'data raccolta' };
      const man = ['fascicolo', 'fio1', 'fio2', 'racc'].filter((k) => caReq(rec, k) && !(rec.allev && k !== 'fascicolo') && caVuoto(r0[k]));
      caBan.replaceChildren(...(man.length ? [btn('⚠ Campagna ' + y + ': mancano ' + man.map((k) => L0[k]).join(', '), () => { const el = document.querySelector('.ca-tab input[aria-label="' + man[0] + ' ' + y + '"]'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } else openForm('qcCampiAnno', null, { campo: rec.idc, anno: y }); }, 'ca-vuoto')] : [])); };
    if (R.ek === 'qcCampi') calc.push(h('section', { class: 'rc-an' }, h('div', { class: 'rc-an-f' },
      h('label', { class: 'sc-chk' }, h('input', { type: 'checkbox', checked: !!rec.allev, onchange: (e) => { rec.allev = e.target.checked; rec.updated = NOW(); save(); route(); } }), h('span', {}, 'Ancora in fase di allevamento (fioritura e raccolta non richieste)')),
      rec.allev ? null : h('label', { class: 'sc-chk' }, h('input', { type: 'checkbox', checked: !!rec.nessunaRacc, onchange: (e) => { rec.nessunaRacc = e.target.checked; rec.updated = NOW(); save(); route(); } }), h('span', {}, 'Nessuna raccolta (data di raccolta non richiesta)'))),
      caBan));
    if (R.ek === 'qcProdotti') { if (!window.Quaderno) { const sc = document.createElement('script'); sc.src = 'quaderno.js'; sc.onload = () => route(); document.head.append(sc); } else {
      const y = +ui.qcAnno || +((rows('qcAzienda')[0] || {}).campagna) || +year(), d = qcData(y), p = d.prodotti.find((x) => x.id === rec.id);
      if (p) { const b = window.Quaderno.bilancio(d, p); calc.push(h('div', { class: 'rc-calc' }, h('small', {}, 'Calcoli ' + y), [['Giacenza iniziale', b.iniziale], ['Acquistato', b.acquistato], ['Utilizzato', b.utilizzato], ['Giacenza finale', b.finale]].map(([l, v]) => h('div', {}, h('small', {}, l), h('b', {}, L.num(v)))))); } } }
    /* Registro Campo: una riga per campagna con le caselle direttamente modificabili (si salva da sola) */
    const caTabella = () => {
      const anniTutti = [...new Set([...rows('qcCampiAnno').filter((x) => x.campo === rec.idc).map((x) => +x.anno), caY()])].sort((x, y) => y - x), anniR = ui.qcAnno ? [+ui.qcAnno] : anniTutti,
        cella = (an, k, type, step) => { const r0 = caDi(rec.idc, an) || {}, req = caReq(rec, k) && !(rec.allev && k !== 'fascicolo');
          if (!req) return h('td', { class: 'ca-na' }, '–');
          const inp = h('input', Object.assign({ type, value: r0[k] == null ? '' : r0[k], 'aria-label': k + ' ' + an, class: caVuoto(r0[k]) ? 'sc-req' : '' }, step ? { step } : {}));
          inp.addEventListener('change', () => { let t = caDi(rec.idc, an); if (!t) { t = { id: uid(), campo: rec.idc, anno: an }; rows('qcCampiAnno').push(t); }
            t[k] = type === 'number' ? (inp.value === '' ? '' : +inp.value) : inp.value; t.updated = NOW(); save(); inp.classList.toggle('sc-req', caVuoto(t[k])); caAgg(); toast('Salvato'); });
          return h('td', {}, inp); };
      return h('section', { class: 'rc-rel' }, h('h3', {}, 'Registro Campo (' + anniR.length + ')'),
        h('div', { class: 'gr-w' }, h('table', { class: 'gr-tab ca-tab' }, h('thead', {}, h('tr', {}, ...['Campagna', 'Superficie fascicolo - ha', 'Inizio fioritura', 'Fine fioritura', 'Data raccolta'].map((t) => h('th', {}, t)))),
          h('tbody', {}, ...anniR.map((an) => h('tr', {}, h('td', {}, h('b', {}, String(an))), cella(an, 'fascicolo', 'number', 'any'), cella(an, 'fio1', 'date'), cella(an, 'fio2', 'date'), cella(an, 'racc', 'date')))))),
        h('div', { class: 'bar' }, btn('＋ Aggiungi campagna ' + (Math.max(...anniTutti) + 1), () => { rows('qcCampiAnno').push({ id: uid(), campo: rec.idc, anno: Math.max(...anniTutti) + 1, updated: NOW() }); save(); route(); }, '')));
    };
    caAgg();
    const RC_DEL = ['qcAsporti', 'qcAcquisti', 'qcTrattamenti', 'qcSemine', 'qcOperazioni'];
    const rel = qcRels(R.ek, rec).map(([nome, list, cols, tek, preset, sk, tutti]) => R.ek === 'qcCampi' && nome === 'Registro Campo' ? caTabella() : h('section', { class: 'rc-rel' }, h('h3', {}, nome + ' (' + list.length + ')'),
      list.length ? h('div', { class: 'gr-w' }, h('table', { class: 'gr-tab' }, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { class: c[2] ? 'gr-r' : '' }, c[0])), RC_DEL.includes(tek) ? h('th', {}, '') : null)),
        h('tbody', {}, ...list.map((x) => h('tr', { onclick: () => apri(tek, x.id) }, ...cols.map((c) => h('td', { class: (c[2] ? 'gr-r' : '') + (c[5] && c[5]() && caVuoto(c[1](x)) ? ' ca-vuoto' : '') }, c[1](x) == null || c[1](x) === '' ? (c[5] && c[5]() ? '⚠ da inserire' : '') : c[3] === 'd' ? L.fmtDate(c[1](x)) : c[2] && typeof c[1](x) === 'number' ? L.num(c[1](x)) : String(c[1](x)))), RC_DEL.includes(tek) ? h('td', { onclick: (e) => e.stopPropagation() }, delBtn(tek, x, 'Eliminare questa riga? Non si può annullare.')) : null)),
          sk ? h('tr', { class: 'rc-sum' }, ...cols.map((c, j) => h('td', { class: c[2] ? 'gr-r' : '' }, j === 0 ? 'Σ' : c[0].toLowerCase().includes('quantit') ? L.num(sum(list, sk)) : ''))) : null))) : h('p', { class: 'note' }, 'Nessun elemento.'),
      h('div', { class: 'bar' }, btn('＋ Crea scheda', () => openForm(tek, null, preset), ''))));
    return h('div', { class: 'rc' },
      h('div', { class: 'gr-bar' }, R.from === 'qcAzienda' && !R.prev.length ? null : btn('‹ ' + (R.prev.length ? 'Indietro' : 'Tabella'), indietro, ''), h('b', { class: 'rc-t' }, R.ek === 'qcAzienda' ? 'Anagrafica' : ent.title(rec)), h('span', { class: 'gr-sp' }),
        R.ids.length > 1 ? btn('◀', () => vai(-1), '') : null, R.ids.length > 1 ? btn('▶', () => vai(1), '') : null, btn('🖨️', () => window.print(), ''), btn('✎ Modifica', () => openForm(R.ek, rec), 'pri')),
      h('div', { class: 'rc-g' + (R.ek === 'qcAzienda' ? ' az' : '') }, ...campi), ...calc, ...rel);
  }
  function qcTabs(ek) {
    if (ek === 'qcAzienda') return null;
    const anni = qcAnni(), t = (v, l) => h('a', { class: 'qc-tab' + ((ui.qcAnno || '') === v ? ' on' : ''), href: 'javascript:void 0', onclick: () => { ui.qcAnno = v; route(); } }, l);
    return h('div', { class: 'qc-tabs' }, t('', 'Tutto'), ...anni.map((a) => t(String(a), String(a))), h('a', { class: 'qc-tab', href: 'javascript:void 0', title: 'Nuovo anno', onclick: qcNuovoAnno }, '＋'));
  }

  function qcMenu() {
    qcMigraAutocert(); qcMigraCampiAnno(); qcMigraAsporti();
    const az = rows('qcAzienda')[0] || {}, anno = az.campagna || year();
    const pdf = () => qcPdf().catch((e) => toast('PDF non riuscito: ' + (e.message || e)));
    const fi = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => { if (e.target.files[0]) qcImport(e.target.files[0]); e.target.value = ''; } });
    const esporta = async () => { const o = { formato: 'gestionale-quaderno', anno }; for (const k of QC_KEYS) o[k] = rows(k);
      await deliver(JSON.stringify(o), 'quaderno-' + anno + '.json', 'application/json'); toast('Dati esportati'); };
    const go = (ek) => () => { ui.qcRec = null; location.hash = '#/campagna/' + ek; route(); }, nuovo = (ek, p) => () => openForm(ek, null, p);
    const finestra = (tit, voci) => () => { const dlg = document.getElementById('dlg'); dlg.replaceChildren();
      dlg.append(h('h3', {}, tit), h('div', { class: 'qc-fin' }, ...voci.map(([n, ic, fn]) => h('a', { class: 'qc-li', href: 'javascript:void 0', onclick: () => { dlg.close(); fn(); } }, h('span', {}, ic), n))), h('div', { class: 'bar' }, btn('Chiudi', () => dlg.close(), ''))); dlg.showModal(); };
    const stampe = finestra('🖨️ Stampe', [['Registro Campo', '🖨️', go('tabRegCampo')], ['Registro Fitosanitari', '🖨️', go('tabFito')], ['Registro Operazioni Colturali', '🖨️', go('qcOperazioni')], ['Registro Fertilizzazioni e Semine', '🖨️', pdf],
      ['Stima Asporti', '🖨️', pdf], ['Autocertificazione Irroratrice', '🖨️', go('qcAutocert')]]);
    const dati = finestra('⇅ Importa / Esporta dati', [['Importa dati', '📥', () => fi.click()], ['Esporta dati', '📤', esporta]]);
    const T = [
      ['Quaderno (come la stampa)', '📖', go('qcVista'), 'qcVista'], ['Anagrafica', '📋', go('qcAzienda'), 'qcAzienda'], ['Campi e colture', '🌳', go('qcCampi'), 'qcCampi'], ['Trattamenti fitosanitari', '💧', go('qcTrattamenti'), 'qcTrattamenti'],
      ['Concimazioni e semine', '🌱', go('qcSemine'), 'qcSemine'], ['Operazioni colturali', '🚜', go('qcOperazioni'), 'qcOperazioni'], ['Prodotti (fitosanitari e fertilizzanti)', '🧴', go('qcProdotti'), 'qcProdotti'],
      ['Acquisti', '🛒', go('qcAcquisti'), 'qcAcquisti'], ['Raccolte', '🧺', go('raccolte'), 'raccolte'], ['Asporti', '⚖️', go('qcAsporti'), 'qcAsporti'], ['Fasi fenologiche', '🌸', go('qcFasi'), 'qcFasi'], ['Fioriture per campo', '🌼', go('schedaCampo'), 'schedaCampo'],
      ['Controlli e PDF quaderno', '📘', go('qcControlli'), 'qcControlli'], ['Stampe', '🖨️', stampe], ['Importa / Esporta', '⇅', dati]];
    return { T, fi, anno, az };
  }
  /* barra laterale sempre presente in tutte le pagine del quaderno (su schermo largo) */
  function qcSide(M, att, filtra) {
    const q = h('input', { type: 'search', placeholder: 'Cercare', 'aria-label': 'Cercare' });
    const lista = M.T.map(([n, ic, fn, ek]) => h('a', { class: 'qc-li' + (ek && ek === att ? ' on' : ''), href: 'javascript:void 0', onclick: fn, 'data-n': n.toLowerCase() }, h('span', {}, ic), n));
    q.addEventListener('input', () => { const v = q.value.trim().toLowerCase(); for (const e of [...lista, ...(filtra || [])]) e.hidden = !!v && !e.dataset.n.includes(v); });
    return h('aside', { class: 'qc-side' }, h('a', { class: 'qc-t', href: '#/campagna' }, '🏠 Quaderno di Campagna ' + M.anno), q, h('a', { class: 'qc-li', href: '#/oggi' }, h('span', {}, '📅'), 'Calendario'), h('hr'), ...lista);
  }
  function viewCampagnaHome(mod) {
    const M = qcMenu(), { az } = M;
    const tiles2 = M.T.map(([n, ic, fn]) => h('a', { class: 'qc-tile', href: 'javascript:void 0', onclick: fn, 'data-n': n.toLowerCase() }, h('span', { class: 'qc-i' }, ic), h('b', {}, n)));
    return h('div', { class: 'qc-wrap' }, qcSide(M, '', tiles2),
      h('div', { class: 'qc-main' }, qcTabs(), h('h2', {}, mod.icon + ' Quaderno di Campagna ' + M.anno), h('div', { class: 'bar' }, btn('Cambia anno', () => (az.id ? location.hash = '#/campagna/qcControlli' : toast('Compila prima i dati azienda')), ''), btn('➕ Nuovo anno', qcNuovoAnno, '')),
        h('div', { class: 'qc-home' }, tiles2), M.fi));
  }

  function viewModule(mod, ek) {
    if (mod.id === 'casa' && ['vasi', 'mezzi', 'interventi'].includes(ek)) { location.replace('#/cascina/' + ek); return h('div'); } // vecchi link
    if (mod.id === 'campagna' && (!ek || ek === 'home')) return viewCampagnaHome(mod);
    ek = mod.ents.includes(ek) ? ek : mod.ents[0];
    const body = ek === 'periodi' ? viewPeriodi() : ek === 'noteSpese' ? viewNoteSpese() : ek === 'versamenti' ? viewVersamenti() : ek === 'appunti' ? viewAppunti() : ek === 'riunioni' ? viewDipartimento() : ek === 'diario' ? viewDiario() : ek === 'qcControlli' ? viewQuaderno() : ek === 'qcVista' ? viewQuadernoVista() : ek === 'qcFasi' ? viewFasi() : mod.id === 'campagna' && GRID[ek] ? viewGrid(ek) : ek === 'calendario' ? viewCalendario() : ek === 'oreExtra' ? viewOreExtra() : ek === 'spesaArt' ? viewSpesaGlic() : ek === 'dispensa' ? viewDispensa() : ek === 'mezzi' ? viewMezzi() : ek === 'schedaCampo' ? viewSchedaCampo() : viewList(ek);
    const extra = mod.id === 'scuola' && ek === 'classi' && CLASSI_STD.some((n) => !rows('classi').some((c) => normCl(c.nome) === normCl(n)))
      ? h('div', { class: 'bar' }, btn('➕ Crea classi 3°A 3°B 4°A 4°B 5°A 5°B', creaClassi, 'pri')) : mod.id === 'scuola' && ek === 'verifiche' ? h('div', { class: 'bar' }, btn('📥 Importa verifica', () => openImportVerifica(), 'pri'))
        : mod.id === 'scuola' && ek === 'docAnnuali' ? h('div', { class: 'bar' }, btn('➕ Crea elenco ' + annoScol(), creaDocAnnuali, 'pri'), h('span', { class: 'note' }, 'PDP, Piani di lavoro, Relazioni finali e Documento 15 maggio (solo 5°) per ogni classe e materia. Le scadenze sono indicative: modificale con quelle della tua scuola.')) : mod.id === 'scuola' && ek === 'verbali' ? h('div', { class: 'bar' }, rows('classi').filter((c) => c.coordinatore).map((c) => btn('+ Verbale CdC ' + c.nome, () => newVerbale('Consiglio di classe', c.id), 'pri')), btn('+ Verbale Dipartimento', () => newVerbale('Dipartimento Scienze Agrarie'), ''), h('span', { class: 'note' }, 'Prima inserisci i docenti e le cattedre (schede “Docenti” e “Consigli di classe”). Spunta “Sono il coordinatore” nella tua classe.')) : null;
    const pagina = h('div', {}, mod.id === 'campagna' ? null : h('h2', {}, mod.icon + ' ' + mod.label),
      mod.id === 'scuola' ? h('p', { class: 'note sc-n' }, rows('classi').length + ' classi · ' + rows('studenti').length + ' studenti') : SUMMARY[mod.id] && mod.id !== 'campagna' && !(mod.id === 'professione' && ek === 'versamenti') && tiles(SUMMARY[mod.id]()),
      mod.id === 'professione' && ek !== 'versamenti' && viewConsegnateDaPagare(),
      mod.id === 'professione' && ek !== 'versamenti' && viewIncassi(),
      mod.id === 'professione' && ek === 'pratiche' && viewControlloPratiche(),
      mod.id === 'professione' && (ek === 'pratiche' || ek === 'clienti') && viewClientiCards(),
      mod.id === 'campagna' && ek === 'qcTrattamenti' && viewRegEl(),
      mod.id === 'ispezioni' && ek === 'aziende' && viewAziendeCards(),
      mod.ents.length > 1 && h('div', { class: 'chips' }, mod.id === 'campagna' && h('a', { class: 'chip', href: '#/campagna' }, '🏠 Quaderno'), mod.ents.map((k) => h('a', { class: 'chip' + (k === ek ? ' on' : ''), href: '#/' + mod.id + '/' + k }, ENT[k].label)), mod.id === 'ispezioni' && h('a', { class: 'chip', href: '#/ispezioni/mappa' }, '🗺️ Mappa')),
      extra, mod.id === 'cascina' && ek === 'vasi' && viewVasiTop(), body);
    return mod.id === 'campagna' ? (() => { const M = qcMenu(); return h('div', { class: 'qc-wrap' }, qcSide(M, ek), h('div', { class: 'qc-main' }, qcTabs(ek), pagina), M.fi); })() : pagina;
  }

  /* ---------- Magazzino vasi (composta e confettura): giacenze, incassi, import ---------- */
  const vasiMov = () => rows('vasi');
  const vasiImp = (m) => (m.tipo === 'Scarico' && m.motivo === 'Vendita') ? (m.prezzo != null && m.prezzo !== '' ? +m.prezzo * (+m.qta || 0) : (+m.qta || 0) * (+db.settings.listinoVasi || 3.5)) : 0;
  const vasiInc = (m) => (m.incassato != null && m.incassato !== '' ? +m.incassato : vasiImp(m));
  function vasiStat(p) {
    const st = { car: 0, eti: 0, usc: 0, ven: 0, inc: 0 };
    for (const m of vasiMov()) { if (m.prodotto !== p) continue; const q = +m.qta || 0;
      if (m.tipo === 'Carico') st.car += q; else if (m.tipo === 'Etichettatura') st.eti += q; else if (m.tipo === 'Scarico') { st.usc += q; st.ven += vasiImp(m); st.inc += (m.motivo === 'Vendita' ? vasiInc(m) : 0); } }
    st.daEt = st.car - st.eti; st.pronti = st.eti - st.usc; return st;
  }
  function viewVasiTop() {
    const lst = +db.settings.listinoVasi || 3.5; let tot = 0, ven = 0, inc = 0;
    const cards = VASI_P.map((p, i) => { const s = vasiStat(p); tot += s.daEt + s.pronti; ven += s.ven; inc += s.inc;
      return h('div', { class: 'vs-card ' + (i ? 'vs-or' : 'vs-ar') }, h('b', {}, p.split(' (')[0]), h('small', {}, p.match(/\((.*)\)/)[1]),
        h('div', { class: 'vs-big' }, String(s.pronti), h('span', {}, ' pronti per la vendita')),
        h('div', { class: 'vs-g' }, h('span', {}, 'Da etichettare ', h('b', {}, String(s.daEt))), h('span', {}, 'Caricati ', h('b', {}, String(s.car))), h('span', {}, 'Usciti ', h('b', {}, String(s.usc))), h('span', {}, 'Venduto ', h('b', {}, L.eur(s.ven)))),
        (s.pronti < 0 || s.daEt < 0) && h('p', { class: 'note', style: 'color:#b3261e' }, '⚠ giacenza negativa: controlla i movimenti')); });
    const teo = tot * lst, im = h('input', { type: 'number', step: '0.01', min: '0', value: String(lst), style: 'width:90px' });
    im.addEventListener('change', () => { const v = parseFloat(String(im.value).replace(',', '.')); if (v >= 0) { db.settings.listinoVasi = v; save(); route(); } });
    const fi = h('input', { type: 'file', accept: '.json', hidden: true });
    fi.addEventListener('change', async () => { try { const arr = JSON.parse(await fi.files[0].text()); let n = 0;
      for (const x of arr) { const id = toUuid('vasi-' + x.id); if (rows('vasi').some((r) => r.id === id)) continue;
        const rec = { id, data: x.data, prodotto: x.prodotto === 'composta' ? VASI_P[1] : VASI_P[0], tipo: { carico: 'Carico', etichettatura: 'Etichettatura', scarico: 'Scarico' }[x.tipo], qta: x.qta, nota: x.nota || '', updated: NOW() };
        if (x.motivo) rec.motivo = x.motivo; if (x.prezzo != null) rec.prezzo = x.prezzo; if (x.incassato != null) rec.incassato = x.incassato; rows('vasi').push(rec); n++; }
      save(); route(); toast(n + ' movimenti importati'); } catch (e) { toast('File non valido'); } });
    return h('div', {}, tiles([['Vasi in magazzino', String(tot)], ['Incassato', L.eur(inc)], ['Da incassare', L.eur(ven - inc), ven - inc > 0.004], ['Incasso teorico', L.eur(teo)]]),
      h('div', { class: 'vs-cards' }, cards),
      h('div', { class: 'bar' }, h('label', { class: 'note' }, 'Listino €/vaso ', im), btn('+ Movimento', () => openForm('vasi'), 'pri'), btn('📥 Importa movimenti (.json)', () => fi.click(), ''), fi));
  }

  /* ---------- Agenda: impegni da Google Calendar e cose da fare da Todoist (letti dal browser, mai salvati nei dati né nel repo) ---------- */
  const AG = { ev: [], at: 0, err: '', busy: false, gtok: null, gexp: 0 };
  try { const j = JSON.parse(sessionStorage.getItem('ag:gtok') || 'null'); if (j && j.exp > Date.now() + 30000) { AG.gtok = j.t; AG.gexp = j.exp; } } catch (e) { /* niente */ }
  const agTodoist = () => { try { return localStorage.getItem('gestionale-ag:todoist') || ''; } catch (e) { return ''; } };
  const agExt = () => AG.ev;
  const agSync = async () => {
    if (AG.busy) return; AG.busy = true; AG.err = ''; const out = [], t = L.today(), fine = L.addDays(t, 60);
    try {
      const tk = agTodoist();
      if (tk) { let cur = '', n = 0;
        do { const r = await fetch('https://api.todoist.com/api/v1/tasks' + (cur ? '?cursor=' + encodeURIComponent(cur) : ''), { headers: { Authorization: 'Bearer ' + tk } });
          if (r.status === 401 || r.status === 403) throw new Error('Todoist: token non valido'); if (!r.ok) throw new Error('Todoist: errore ' + r.status);
          const j = await r.json(), list = Array.isArray(j) ? j : j.results || [];
          for (const x of list) { const d = x.due && x.due.date; if (!d) continue; const dd = String(d).slice(0, 10), hm = String(d).length > 10 ? new Date(d).toTimeString().slice(0, 5) : '';
            if (dd > fine) continue; out.push({ ext: 'todoist', id: 'td-' + x.id, date: dd, time: hm, title: x.content, url: 'https://app.todoist.com/app/task/' + x.id }); }
          cur = Array.isArray(j) ? '' : j.next_cursor || ''; } while (cur && ++n < 10); }
      if (AG.gtok && AG.gexp > Date.now() + 30000) {
        const q = '?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=' + encodeURIComponent(t + 'T00:00:00+01:00') + '&timeMax=' + encodeURIComponent(fine + 'T00:00:00+01:00');
        const r = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events' + q, { headers: { Authorization: 'Bearer ' + AG.gtok } });
        if (r.status === 401) { AG.gtok = null; try { sessionStorage.removeItem('ag:gtok'); } catch (e) { /* niente */ } throw new Error('Google Calendar: sessione scaduta, ricollega'); }
        if (!r.ok) throw new Error('Google Calendar: errore ' + r.status + (r.status === 403 ? ' (abilita Calendar API nel progetto Google)' : ''));
        for (const e of (await r.json()).items || []) { if (e.status === 'cancelled') continue; const s0 = e.start || {}, d = s0.date || (s0.dateTime || '').slice(0, 10); if (!d) continue;
          out.push({ ext: 'gcal', id: 'gc-' + e.id, date: d, time: s0.dateTime ? s0.dateTime.slice(11, 16) : '', end: e.end && e.end.dateTime ? e.end.dateTime.slice(11, 16) : '', title: e.summary || '(senza titolo)', url: e.htmlLink }); } }
      AG.ev = out;
    } catch (e) { AG.err = /Failed to fetch|NetworkError/i.test(e.message) ? 'Connessione non riuscita (offline o accesso bloccato dal servizio)' : e.message; }
    AG.busy = false; AG.at = Date.now();
  };
  const agAuto = () => { if ((agTodoist() || AG.gtok) && !AG.busy && Date.now() - AG.at > 180000) { AG.at = Date.now(); agSync().then(() => { if (location.hash.startsWith('#/oggi') || location.hash === '' || location.hash === '#') route(); }); } };
  const agGoogle = () => { const id = String((db.settings && db.settings.gClientId) || '').trim(); if (!id) return Promise.reject(new Error('Manca il Client ID Google: inseriscilo in Impostazioni (lo stesso usato per Gmail)'));
    return GM.script().then(() => new Promise((ok, ko) => window.google.accounts.oauth2.initTokenClient({ client_id: id, scope: 'https://www.googleapis.com/auth/calendar.readonly',
      callback: (r) => { if (r.error) return ko(new Error(r.error_description || r.error)); AG.gtok = r.access_token; AG.gexp = Date.now() + (+r.expires_in || 3600) * 1000; try { sessionStorage.setItem('ag:gtok', JSON.stringify({ t: AG.gtok, exp: AG.gexp })); } catch (e) { /* niente */ } ok(); },
      error_callback: () => ko(new Error('Accesso Google non riuscito')) }).requestAccessToken({ prompt: '' }))); };
  function agCollega() {
    const tk = h('input', { type: 'password', placeholder: 'Token API Todoist', value: agTodoist(), 'aria-label': 'Token Todoist', autocomplete: 'off' });
    const salva = () => { try { tk.value.trim() ? localStorage.setItem('gestionale-ag:todoist', tk.value.trim()) : localStorage.removeItem('gestionale-ag:todoist'); } catch (e) { /* niente */ } AG.at = 0; agSync().then(() => { route(); toast(AG.err || 'Aggiornato'); }); };
    return h('details', { class: 'ag-link', open: !(agTodoist() || AG.gtok) },
      h('summary', {}, '🔗 Impegni e cose da fare: Google Calendar e Todoist ' + ((agTodoist() || AG.gtok) ? '(collegati)' : '(da collegare)')),
      h('p', { class: 'note' }, 'Vengono letti direttamente dal tuo browser e non vengono salvati nei dati del gestionale. Todoist: Impostazioni → Integrazioni → Sviluppatore → Token API. Il token resta solo su questo dispositivo.'),
      AG.err && h('p', { class: 'note', style: 'color:#b3261e' }, '⚠ ' + AG.err),
      h('div', { class: 'bar' }, tk, btn('Salva e aggiorna Todoist', salva, 'pri')),
      h('div', { class: 'bar' }, btn(AG.gtok ? '📆 Google Calendar collegato · aggiorna' : '📆 Collega Google Calendar', () => agGoogle().then(() => agSync()).then(() => { route(); toast(AG.err || 'Calendario collegato'); }).catch((e) => toast(e.message)), AG.gtok ? '' : 'pri'),
        (agTodoist() || AG.gtok) && btn('Aggiorna ora', () => { AG.at = 0; agSync().then(() => { route(); toast(AG.err || 'Aggiornato'); }); }, '')));
  }

  const TP = { verifica: { k: 'verifica', ico: '📝', l: 'Verifica' }, riunione: { k: 'riunione', ico: '👥', l: 'Riunione' }, lezione: { k: 'lezione', ico: '📖', l: 'Lezione' }, ispezione: { k: 'ispezione', ico: '🔍', l: 'Ispezione' }, uscita: { k: 'uscita', ico: '🚌', l: 'Uscita' } };
  /* le caselle di testo si adattano al contenuto: niente barra di scorrimento interna */
  (() => {
    const fit = (t) => { if (!t.offsetParent && t.getClientRects().length === 0) return; t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; };
    const all = (root) => (root.querySelectorAll ? root.querySelectorAll('textarea') : []);
    document.addEventListener('input', (e) => { if (e.target && e.target.tagName === 'TEXTAREA') fit(e.target); });
    let q = 0; const run = () => { q = 0; all(document).forEach(fit); };
    new MutationObserver(() => { if (!q) q = requestAnimationFrame(run); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
    window.addEventListener('resize', () => { if (!q) q = requestAnimationFrame(run); });
  })();
  function viewOggi() {
    const t = L.today();
    const areaOf = (e) => (MODS.find((m) => (m.ents || []).includes(e.entKey)) || { id: 'altro', label: 'Altro', icon: '•' });
    /* tipo dell'impegno → colore e icona propri (verifica, riunione, lezione, ispezione, uscita) */
    const tpOf = (e) => { const k = e.entKey; if (!k) return null; if (k === 'verifiche') return TP.verifica; if (k === 'ispezioni') return TP.ispezione; if (k === 'riunioni' || k === 'verbali') return TP.riunione;
      if (k === 'impegni') { const r = byId('impegni', e.id) || {}, t = String(r.tipo || '').toLowerCase(); if (/verific/.test(t)) return TP.verifica; if (/lezion/.test(t)) return TP.lezione; if (/consigli|scrutin|collegi|programmaz|colloqu|riunion|dipartim/.test(t)) return TP.riunione; if (/uscit/.test(t)) return TP.uscita; } return null; };
    const tpC = (e) => { const t = tpOf(e); return t ? ' tp-' + t.k : ''; }, tpT = (e) => { const t = tpOf(e); return t && !String(e.title || '').startsWith(t.ico) ? t.ico + ' ' + e.title : e.title; };
    const tutti = allEvents().concat(agExt()).filter((e) => !e.done && (e.date >= t || !e.info)).sort(cmpEv);
    agAuto();
    const presenti = MODS.filter((m) => tutti.some((e) => areaOf(e).id === m.id));
    if (ui.oggiArea && !presenti.some((m) => m.id === ui.oggiArea)) ui.oggiArea = '';
    const open = ui.oggiArea ? tutti.filter((e) => areaOf(e).id === ui.oggiArea) : tutti;
    const dd = (e) => L.diffDays(t, e.date);
    if (!ui.agGiorno || ui.agGiorno < t && ui.agFissa !== true) ui.agGiorno = t;
    const sel = ui.agGiorno, isOggi = sel === t;
    const dt = (d) => new Date(String(d).slice(0, 10) + 'T12:00:00');
    const wd = (d, lungo) => dt(d).toLocaleDateString('it-IT', lungo ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short' }).replace('.', '');
    const vai = (d) => { ui.agGiorno = d; ui.agFissa = d !== t; route(); };
    const evDel = (d) => open.filter((e) => e.date === d || (d === t && e.date < t));
    const blocco = (e) => h('div', { class: 'row ag-ev ar-' + areaOf(e).id + (e.date < t ? ' late' : ''), onclick: () => (e.ext ? e.url && window.open(e.url, '_blank', 'noopener') : openForm(e.entKey, byId(e.entKey, e.id))) },
      h('span', { class: 't' }, e.title), h('span', { class: 'tag' }, (e.date < t ? 'scaduto ' + L.fmtDate(e.date) + ' · ' : '') + (e.ext ? e.ext === 'todoist' ? '✅ Todoist' : '📆 Calendario' : areaOf(e).icon + ' ' + ENT[e.entKey].label)));
    const refresh = () => { AG.at = 0; Promise.resolve(typeof syncNow === 'function' && cfg.on && getSession() ? syncNow(false) : 0).catch(() => 0).then(() => agSync()).then(() => { route(); toast(AG.err || 'Aggiornato'); }); };
    const root = h('div', { class: 'agenda' });
    /* il permesso di Google dura 1 ora e si perde chiudendo il browser: avviso ben visibile con un solo tocco per ricollegarlo */
    { /* verifiche: da correggere e alunni assenti che devono ancora farla */
      const da = L.addDays(t, -90), vv = rows('verifiche').filter((v) => v.data && v.data <= t && v.data >= da).sort((a, b) => String(a.data).localeCompare(b.data)), corr = [], ass = [];
      for (const v of vv) {
        const st = studentsOf(v.classe), nome = (v.titolo || 'Verifica') + ' – ' + lab('classi', v.classe);
        const dc = st.filter((x) => { const va = valOf(v.id, x.id); return !(va && (va.assente || calcVal(v, va).eff !== null)); });
        if (dc.length) corr.push({ v, nome, n: dc.length });
        const as = st.filter((x) => { const va = valOf(v.id, x.id); return va && va.assente; });
        if (as.length) ass.push({ v, nome, as: as.map((x) => x.nome + (valOf(v.id, x.id).rec ? ' (recupero ' + L.fmtDate(valOf(v.id, x.id).rec) + ')' : '')) });
      }
      const vaV = (v) => (e) => { e.preventDefault(); location.hash = '#/scuola/correggi/' + v.id; };
      if (corr.length) root.append(h('div', { class: 'ns-alert', role: 'alert' }, h('span', {}, '📝 Verifiche da correggere: ' + corr.map((c) => c.nome + ' (' + c.n + ')').join(' · ')), ...corr.slice(0, 3).map((c) => h('a', { class: 'btn pri', href: '#/scuola/correggi/' + c.v.id, onclick: vaV(c.v) }, 'Correggi ' + (c.v.titolo || '')))));
      if (ass.length) root.append(h('div', { class: 'ns-alert', role: 'alert' }, h('span', {}, '🙋 Alunni assenti che devono ancora fare la verifica: ' + ass.map((c) => c.nome + ': ' + c.as.join(', ')).join(' · ')), ...ass.slice(0, 3).map((c) => h('a', { class: 'btn', href: '#/scuola/correggi/' + c.v.id, onclick: vaV(c.v) }, 'Apri ' + (c.v.titolo || '')))));
    }
    { /* pratiche apistiche già aggiornate ma ancora aperte */
      const ap = rows('pratiche').filter(apiFatta);
      if (ap.length) root.append(h('div', { class: 'ns-alert', role: 'alert' }, h('span', {}, '🐝 ' + ap.length + (ap.length === 1 ? ' pratica ha' : ' pratiche hanno') + ' già la data di aggiornamento della denuncia ma risultano ancora aperte: ' + ap.slice(0, 6).map((p) => lab('clienti', p.cliente) || p.tipo).join(', ') + (ap.length > 6 ? '…' : '')), btn('✓ Segna consegnate', () => { const n = chiudiApistiche(true); save(); route(); toast(n + ' pratiche segnate come consegnate'); }, 'pri')));
    }
    { /* note spese EcoGruppo: da fatturare / da sollecitare */
      const ns = rows('noteSpese'), daf = ns.filter((r) => !r.fatturaData && (+r.ispezioni || +r.rimborsoKm || +r.autostrada)), sol = ns.filter((r) => r.fatturaData && !r.pagamentoData && nsStato(r).k === 'late'), att = ns.filter((r) => r.fatturaData && !r.pagamentoData && nsStato(r).k !== 'late');
      const vaNs = (e) => { e.preventDefault(); location.hash = '#/ispezioni/noteSpese'; };
      if (daf.length) root.append(h('div', { class: 'ns-alert', role: 'alert' }, h('span', {}, '🧾 ' + (daf.length === 1 ? '1 nota spese' : daf.length + ' note spese') + ' da fatturare su Aruba: ' + L.eur(r2(daf.reduce((t, r) => t + nsCalc(r).totFatt, 0))) + ' (n. ' + daf.map((r) => r.numero || '?').join(', ') + ')'), h('a', { class: 'btn pri', href: '#/ispezioni/noteSpese', onclick: vaNs }, 'Vai alle note spese')));
      if (sol.length) root.append(h('div', { class: 'ns-alert', role: 'alert' }, h('span', {}, '⚠️ ' + (sol.length === 1 ? '1 fattura' : sol.length + ' fatture') + ' non pagat' + (sol.length === 1 ? 'a' : 'e') + ' da oltre 60 giorni: sollecita (n. ' + sol.map((r) => r.numero || '?').join(', ') + ') · ' + L.eur(r2(sol.reduce((t, r) => t + nsCalc(r).totFatt, 0)))), h('a', { class: 'btn pri', href: '#/ispezioni/noteSpese', onclick: vaNs }, 'Vai alle note spese')));
      if (att.length) root.append(h('div', { class: 'note', style: 'margin:6px 0' }, '⏳ ' + att.length + ' fattur' + (att.length === 1 ? 'a' : 'e') + ' in attesa di pagamento: ' + L.eur(r2(att.reduce((t, r) => t + nsCalc(r).totFatt, 0))) + ' · prossima scadenza ' + L.fmtDate(att.map((r) => L.addDays(r.fatturaData, 60)).sort()[0])));
    }
    const gId = String((db.settings && db.settings.gClientId) || '').trim();
    if (gId && !(AG.gtok && AG.gexp > Date.now())) root.append(h('div', { class: 'ag-gban' }, h('span', {}, '📆 Gli impegni di Google Calendar non sono visibili: ' + (AG.gtok ? 'il collegamento è scaduto.' : 'collega il calendario.')),
      btn('Collega Google Calendar', () => agGoogle().then(() => agSync()).then(() => { route(); toast(AG.err || 'Calendario collegato'); }).catch((e) => toast(e.message)), 'pri')));
    const chipsArea = presenti.length > 1 ? (h('div', { class: 'chips ar-leg' }, h('a', { class: 'chip' + (ui.oggiArea ? '' : ' on'), href: 'javascript:void 0', onclick: () => { ui.oggiArea = ''; route(); } }, 'Tutti'),
      ...presenti.map((m) => h('a', { class: 'chip ar-' + m.id + (ui.oggiArea === m.id ? ' on' : ''), href: 'javascript:void 0', onclick: () => { ui.oggiArea = ui.oggiArea === m.id ? '' : m.id; route(); } }, m.icon + ' ' + m.label)))) : null;
    const vista = 'cal';
    if (vista === 'cal') { /* vista tipo Calendario di macOS: Giorno / Settimana / Mese con fasce orarie */
      const modo = ui.calModo || (window.innerWidth < 700 ? 'giorno' : 'sett'), PX = Math.max(34, Math.min(56, Math.floor((window.innerHeight - 330) / 13))), pad2 = (n) => String(n).padStart(2, '0'), iso = (x) => x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
      const mins = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5), apri = (e) => (e.ext ? e.url && window.open(e.url, '_blank', 'noopener') : openForm(e.entKey, byId(e.entKey, e.id)));
      const dow0 = (dt(sel).getDay() + 6) % 7, lun0 = L.addDays(sel, -dow0), maiu = (x) => x.charAt(0).toUpperCase() + x.slice(1);
      const vaiM = (dir) => { const d0 = dt(sel); vai(iso(new Date(d0.getFullYear(), d0.getMonth() + dir, 1))); };
      const tit = modo === 'giorno' ? maiu(dt(sel).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '')) : (() => { const d0 = modo === 'mese' ? dt(sel) : dt(L.addDays(lun0, 3)); return [maiu(d0.toLocaleDateString('it-IT', { month: 'long' })), String(d0.getFullYear())]; })();
      const prev = () => (modo === 'mese' ? vaiM(-1) : vai(L.addDays(sel, modo === 'giorno' ? -1 : -7))), next = () => (modo === 'mese' ? vaiM(1) : vai(L.addDays(sel, modo === 'giorno' ? 1 : 7)));
      const seg = h('div', { class: 'cal-seg' }, ...[['giorno', 'Giorno'], ['sett', 'Settimana'], ['mese', 'Mese']].map(([k, l]) => h('a', { href: 'javascript:void 0', class: modo === k ? 'on' : '', onclick: () => { ui.calModo = k; route(); } }, l)));
      const top = h('div', { class: 'cal-top' }, h('div', { class: 'cal-tit' }, Array.isArray(tit) ? [h('b', {}, tit[0] + ' '), h('span', {}, tit[1])] : h('b', {}, tit)),
        h('div', { class: 'cal-nav' }, btn('‹', prev, ''), btn('Oggi', () => vai(t), ''), btn('›', next, ''), btn('＋', () => openForm('promemoria', null, { data: sel }), 'pri'), btn('🔄', refresh, '')));
      root.append(seg, top, h('div', { class: 'cal-leg' }, ...Object.values(TP).map((t) => h('span', { class: 'tp-' + t.k }, t.ico + ' ' + t.l))));
      const chip = (e) => h('div', { class: 'cal-chip ar-' + areaOf(e).id + tpC(e), title: e.title, onclick: (ev) => { ev.stopPropagation(); apri(e); } }, (e.time ? e.time + ' ' : '') + tpT(e));
      if (modo === 'mese') {
        const d0 = dt(sel), primo = iso(new Date(d0.getFullYear(), d0.getMonth(), 1)), off = (dt(primo).getDay() + 6) % 7, ini = L.addDays(primo, -off), nset = Math.ceil((off + new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getDate()) / 7);
        root.append(h('div', { class: 'cal-mese' }, ...['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((x) => h('div', { class: 'cal-mh' }, x)),
          ...Array.from({ length: nset * 7 }, (_, i) => { const d = L.addDays(ini, i), es = open.filter((e) => e.date === d).sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
            return h('div', { class: 'cal-mc' + (dt(d).getMonth() !== d0.getMonth() ? ' fuori' : '') + (d === t ? ' today' : ''), onclick: () => { ui.calModo = 'giorno'; vai(d); } }, h('i', {}, String(dt(d).getDate())), ...es.slice(0, 3).map(chip), es.length > 3 ? h('small', {}, '+' + (es.length - 3) + ' altri') : null); })));
      } else {
        const giorniV = modo === 'giorno' ? [sel] : Array.from({ length: 7 }, (_, i) => L.addDays(lun0, i)), evs = (d) => open.filter((e) => e.date === d);
        const tuttiT = giorniV.flatMap((d) => evs(d)).filter((e) => e.time), ore = tuttiT.flatMap((e) => [+e.time.slice(0, 2), e.end ? Math.ceil(mins(e.end) / 60) : +e.time.slice(0, 2) + 1]);
        const h0 = Math.min(7, ...ore), h1 = Math.min(24, Math.max(19, ...ore)), nowM = new Date().getHours() * 60 + new Date().getMinutes();
        const col = (d) => { const lst = evs(d).filter((e) => e.time).map((e) => { const s0 = mins(e.time), f0 = Math.max(s0 + 30, e.end && mins(e.end) > s0 ? mins(e.end) : s0 + 60); return { e, s: s0, f: f0 }; }).sort((a, b) => a.s - b.s || b.f - a.f), lanes = [];
          lst.forEach((x) => { let i = lanes.findIndex((f) => f <= x.s); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = x.f; x.l = i; });
          lst.forEach((x) => { x.n = 1 + Math.max(...lst.filter((y) => y.s < x.f && y.f > x.s).map((y) => y.l)); });
          return h('div', { class: 'cal-col' + (d === t ? ' today' : ''), style: 'height:' + (h1 - h0 + 1) * PX + 'px', onclick: () => openForm('promemoria', null, { data: d }) },
            ...lst.map((x) => h('div', { class: 'cal-ev ar-' + areaOf(x.e).id + tpC(x.e), style: 'top:' + ((x.s - h0 * 60) / 60 * PX) + 'px;height:' + Math.max(24, (x.f - x.s) / 60 * PX - 2) + 'px;left:' + (x.l * 100 / x.n) + '%;width:calc(' + (100 / x.n) + '% - 2px)', title: x.e.title, onclick: (ev) => { ev.stopPropagation(); apri(x.e); } }, h('b', {}, tpT(x.e)), h('small', {}, x.e.time + (x.e.end ? '–' + x.e.end : '')))),
            d === t && nowM >= h0 * 60 ? h('div', { class: 'cal-now', style: 'top:' + ((nowM - h0 * 60) / 60 * PX) + 'px' }) : null); };
        const n = giorniV.length, gt = 'min-width:' + (46 + n * (n === 1 ? 200 : 74)) + 'px;grid-template-columns:46px repeat(' + n + ',minmax(' + (n === 1 ? 200 : 74) + 'px,1fr))';
        const body = h('div', { class: 'cal-body', style: gt }, h('div', { class: 'cal-ore' }, ...Array.from({ length: h1 - h0 + 1 }, (_, k) => h('div', { style: 'height:' + PX + 'px' }, h('small', {}, pad2(h0 + k) + ':00')))), ...giorniV.map(col));
        root.append(h('div', { class: 'cal-w' }, h('div', { class: 'cal-grid', style: gt },
          h('div', {}), ...giorniV.map((d) => h('a', { href: 'javascript:void 0', class: 'cal-dh' + (d === t ? ' today' : ''), onclick: () => { ui.calModo = 'giorno'; vai(d); } }, h('small', {}, wd(d, false)), h('b', {}, String(dt(d).getDate())))),
          h('small', { class: 'cal-ad' }, 'tutto il g.'), ...giorniV.map((d) => h('div', { class: 'cal-adc' }, ...evs(d).filter((e) => !e.time).map(chip)))), body));
        setTimeout(() => { body.scrollTop = Math.max(0, ((Math.min(new Date().getHours(), 9) - h0) * PX) - 8); }, 0);
      }
    }
    { /* sotto il calendario: elenco leggibile dei prossimi impegni */
      if (chipsArea) root.append(chipsArea);
      void 0; /* elenco leggibile: un blocco per giorno, righe grandi */
      const giorni = []; const late0 = open.filter((e) => e.date < t);
      if (late0.length) giorni.push([h('span', { class: 'ag-dh' }, '⚠ Scaduti'), late0, 'late']);
      const futuri = [...new Set(open.filter((e) => e.date >= t).map((e) => e.date))].sort(), tut = [...new Set([t, ...futuri.filter((d) => dd({ date: d }) <= (ui.agTutti ? 400 : 21))])].sort();
      for (const d of tut) { const k = dd({ date: d }), nome = k === 0 ? 'Oggi' : k === 1 ? 'Domani' : ''; giorni.push([h('span', { class: 'ag-dh' }, nome ? h('em', { class: 'ag-pill' }, nome) : null, h('span', {}, wd(d, true))), open.filter((e) => e.date === d).sort((a, b) => String(a.time || '').localeCompare(String(b.time || ''))), k === 0 ? 'oggi' : '', d]); }
      const riga = (e) => h('div', { class: 'ag-li ar-' + areaOf(e).id + tpC(e), onclick: () => (e.ext ? e.url && window.open(e.url, '_blank', 'noopener') : openForm(e.entKey, byId(e.entKey, e.id))) },
        h('span', { class: 'ag-ora' }, e.time ? e.time : (e.date < t ? L.fmtDate(e.date) : 'tutto il giorno')),
        h('span', { class: 'ag-tt' }, h('b', {}, e.title), h('small', {}, e.ext ? (e.ext === 'todoist' ? '✅ Todoist' : '📆 Calendario') : areaOf(e).icon + ' ' + ENT[e.entKey].label)));
      root.append(...giorni.map(([tit, lst, cls, d]) => h('section', { class: 'ag-day ' + cls }, h('h3', {}, tit, d ? h('a', { class: 'ag-plus', href: 'javascript:void 0', onclick: () => openForm('promemoria', null, { data: d }) }, '＋') : null),
        lst.length ? h('div', {}, ...lst.map(riga)) : h('p', { class: 'note' }, 'Nessun impegno'))));
      if (!ui.agTutti && futuri.some((d) => dd({ date: d }) > 21)) root.append(btn('Mostra anche gli impegni oltre 3 settimane', () => { ui.agTutti = true; route(); }, ''));
      root.append(h('details', { class: 'ag-altro' }, h('summary', {}, 'Altro'),
        h('div', { class: 'bar' }, btn('📅 Esporta in Calendario', () => exportICS(open.filter((e) => e.date >= t), 'scadenze-gestionale.ics'), ''),
          btn('🔔 Invia a Promemoria', () => { const f = open.filter((e) => e.date >= t); f.length ? showReminders(f) : toast('Nessuna scadenza'); }, '')),
        h('p', { class: 'note' }, 'Da incassare: ' + L.eur(sum(rows('fatture').filter((r) => !r.incassata), 'importo'))), agCollega(), automOggi()));
      return root; }
  }

  /* ---------- Automazioni di Claude + notifiche del giorno ---------- */
  const A = () => window.AUTOM;
  const notifOk = () => 'Notification' in window && Notification.permission === 'granted';
  const digestOggi = () => {
    const t = L.today(), open = allEvents().filter((e) => !e.done && L.diffDays(t, e.date) <= 0).sort(cmpEv);
    const late = open.filter((e) => e.date < t), now = open.filter((e) => e.date === t);
    const parts = [];
    if (now.length) parts.push('Oggi: ' + now.slice(0, 4).map((e) => (e.time ? e.time + ' ' : '') + e.title).join(' · ') + (now.length > 4 ? ' +' + (now.length - 4) : ''));
    if (late.length) parts.push('Scadute: ' + late.length + ' (' + late.slice(0, 2).map((e) => e.title).join(', ') + (late.length > 2 ? '…' : '') + ')');
    const au = A() ? A().oggi(t).filter((x) => x.a.push).length : 0;
    if (au) parts.push(au + ' automazioni Claude ti scrivono oggi');
    return { titolo: 'Gestionale · ' + L.fmtDate(t), testo: parts.join('\n') || 'Nessuna scadenza per oggi.' };
  };
  const mostraNotifica = async (d) => {
    const opt = { body: d.testo, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'oggi-' + L.today(), data: { url: './#/oggi' } };
    try { const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration()); if (reg) return reg.showNotification(d.titolo, opt); } catch (e) { /* ricado sotto */ }
    new Notification(d.titolo, opt);
  };
  // una volta al giorno, dopo l'ora scelta, appena apri o riprendi l'app (senza server non si può svegliare un'app chiusa: per questo c'è anche l'Agenda del giorno di Claude)
  const notificaGiorno = (forza) => {
    const s = db.settings; if (!notifOk() || (!s.notifOn && !forza)) return;
    const hm = new Date().toTimeString().slice(0, 5);
    if (!forza && (s.notifUltima === L.today() || hm < (s.notifOra || '07:45'))) return;
    s.notifUltima = L.today(); save(); mostraNotifica(digestOggi());
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { notificaGiorno(); if (/^#\/oggi/.test(location.hash) || location.hash === '' || location.hash === '#') { AG.at = 0; route(); } } });
  function automOggi() {
    const t = L.today(), r = A() ? A().oggi(t) : [], now = new Date().toTimeString().slice(0, 5);
    const riga = (x) => h('div', { class: 'row', style: 'cursor:default' }, h('span', { class: 'date' }, x.molte ? x.ore[0] + '–' + x.ore[x.ore.length - 1] : x.ora),
      h('span', { class: 't' }, x.a.nome, h('div', { class: 'note' }, x.a.cosa)), h('span', { class: 'tag' }, (x.a.push ? '🔔 ' : '') + x.a.area));
    return h('div', {}, h('h3', {}, '🤖 Automazioni di Claude oggi'),
      h('p', { class: 'note' }, r.length + ' in programma · 🔔 = ti scrive con una notifica sul telefono. Elenco completo e notifiche del gestionale in ', h('a', { href: '#/impostazioni' }, 'Impostazioni'), '.'),
      ...r.filter((x) => x.ore[x.ore.length - 1] >= now).slice(0, 12).map(riga),
      r.some((x) => x.ore[x.ore.length - 1] < now) ? h('details', {}, h('summary', {}, 'Già girate oggi'), ...r.filter((x) => x.ore[x.ore.length - 1] < now).map(riga)) : '');
  }
  function stileSection() {
    const s = db.settings, sel = h('select', { id: 's-stile' }, h('option', { value: 'notion' }, 'Notion (pagine bianche, barra laterale su schermo largo)'), h('option', { value: 'classico' }, 'Classico (verde)'));
    sel.value = s.stile === 'classico' ? 'classico' : 'notion';
    sel.addEventListener('change', () => { s.stile = sel.value; save(); document.body.classList.toggle('nt', s.stile !== 'classico'); toast('Aspetto cambiato'); });
    return h('div', {}, h('h3', {}, '🎨 Aspetto'), h('div', { class: 'set' }, h('div', { class: 'fld' }, h('label', { for: 's-stile' }, 'Stile dell\'app'), sel)));
  }
  function automSection() {
    const s = db.settings, L2 = A() ? A().LISTA : [];
    const stato = () => (!('Notification' in window) ? 'Questo browser non supporta le notifiche.' : Notification.permission === 'granted' ? (s.notifOn ? 'Attive' : 'Permesso dato ma spente') : Notification.permission === 'denied' ? 'Bloccate dal browser: riattivale dalle impostazioni del sito.' : 'Non ancora attivate');
    const st = h('span', { class: 'note' }, stato());
    const ora = h('input', { type: 'time', id: 's-notifOra' }); ora.value = s.notifOra || '07:45';
    ora.addEventListener('change', () => { s.notifOra = ora.value; save(); toast('Ora salvata'); });
    const aree = [...new Set(L2.map((a) => a.area))];
    return h('div', {},
      h('h3', {}, '🔔 Notifiche del gestionale'),
      h('p', { class: 'note' }, 'Ogni giorno, alla prima apertura dopo l\'ora scelta, ricevi una notifica con scadenze di oggi e arretrati. Per una notifica anche ad app chiusa serve l\'automazione "Agenda del giorno" di Claude.'),
      h('div', { class: 'set' }, h('div', { class: 'fld' }, h('label', { for: 's-notifOra' }, 'Dopo che ora'), ora)),
      h('div', { class: 'bar' },
        btn(s.notifOn && notifOk() ? 'Disattiva notifiche' : '🔔 Attiva notifiche', async () => {
          if (s.notifOn && notifOk()) { s.notifOn = false; save(); st.textContent = stato(); return; }
          if (!('Notification' in window)) return toast('Notifiche non supportate');
          const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
          if (p === 'granted') { s.notifOn = true; save(); st.textContent = stato(); notificaGiorno(true); } else st.textContent = stato();
        }, 'pri'),
        btn('Prova ora', () => (notifOk() ? notificaGiorno(true) : toast('Prima attiva le notifiche')), ''), st),
      h('h3', {}, '🤖 Automazioni create in Claude'),
      h('p', { class: 'note' }, 'Girano da sole sui server di Claude agli orari indicati; 🔔 = ti mandano una notifica. Si gestiscono (pausa, orari, testo) dalla sezione Attività pianificate di Claude: qui le vedi tutte in un posto.'),
      ...aree.flatMap((ar) => [h('h4', {}, ar), ...L2.filter((a) => a.area === ar).map((a) => h('div', { class: 'row', style: 'cursor:default' + (a.on ? '' : ';opacity:.55') },
        h('span', { class: 'date' }, a.on ? 'Attiva' : 'In pausa'), h('span', { class: 't' }, a.nome, h('div', { class: 'note' }, A().quando(a.cron) + ' — ' + a.cosa)), h('span', { class: 'tag' }, a.push ? '🔔' : '')))]));
  }

  function seedDemo() {
    const t = L.today(); const d = (n) => L.addDays(t, n);
    const add = (ek, o) => { const r = Object.assign({ id: uid(), updated: new Date().toISOString() }, o); rows(ek).push(r); return r.id; };
    const p1 = add('parcelle', { nome: 'Pescheto (esempio)', coltura: 'Pesco', ettari: 2.5 });
    add('parcelle', { nome: 'Noccioleto (esempio)', coltura: 'Nocciolo', ettari: 4 });
    add('magazzino', { prodotto: 'Prodotto di esempio', tipo: 'Fitofarmaco', quantita: 5, unita: 'l', scadenza: d(60) });
    add('trattamenti', { data: d(-3), parcella: p1, prodotto: 'Prodotto di esempio', avversita: 'Esempio', carenza: 14 });
    add('raccolte', { data: d(-10), parcella: p1, prodotto: 'Pesche', kg: 1200, prezzo: 0.8 });
    add('manutenzioni', { titolo: 'Revisione trattore (esempio)', luogo: 'Trattore / macchine', scadenza: d(12), ricorrenza: 'Annuale', stato: 'Da fare' });
    add('manutenzioni', { titolo: 'Pulizia grondaie (esempio)', luogo: 'Casa', scadenza: d(-2), ricorrenza: 'Semestrale', stato: 'Da fare' });
    const az = add('aziende', { ragione: 'Azienda Agricola Esempio', comune: 'Comune di prova' });
    add('ispezioni', { data: d(5), ora: '09:00', azienda: az, tipo: 'Annuale', norma: 'Reg. UE 848/2018', stato: 'Programmata', scadVerbale: d(20) });
    const cl = add('clienti', { nome: 'Cliente di esempio' });
    add('pratiche', { cliente: cl, tipo: 'PAC / domanda unica', scadenza: d(25), stato: 'In corso', compenso: 300 });
    add('fatture', { numero: '1/' + year(), data: d(-20), cliente: cl, importo: 300, scadPag: d(10), incassata: false });
    const cs = add('classi', { nome: '3A (esempio)', scuola: 'Scuola di prova' });
    add('impegni', { titolo: 'Consiglio di classe', tipo: 'Consiglio di classe', classe: cs, data: d(3), ora: '15:00', stato: 'Da fare' });
    add('promemoria', { titolo: 'Telefonare al commercialista (esempio)', area: 'Professione', data: d(1), ora: '10:00', priorita: 'Alta', stato: 'Da fare' });
    save();
  }

  /* ---------- Mail dei clienti (Gmail, sola lettura, direttamente dal browser) ---------- */
  const GM = { tok: null, exp: 0, cache: {}, chain: Promise.resolve() };
  try { const j = JSON.parse(sessionStorage.getItem('gm:tok') || 'null'); if (j && j.exp > Date.now() + 30000) { GM.tok = j.t; GM.exp = j.exp; } } catch (e) { /* niente */ }
  GM.ok = () => !!GM.tok && GM.exp > Date.now() + 30000;
  GM.id = () => String((db.settings && db.settings.gClientId) || '').trim();
  GM.script = () => new Promise((ok, ko) => { if (window.google && window.google.accounts && window.google.accounts.oauth2) return ok(); const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.onload = ok; sc.onerror = () => ko(new Error('Google non raggiungibile: sei offline?')); document.head.append(sc); });
  GM.connect = () => GM.script().then(() => new Promise((ok, ko) => {
    const c = window.google.accounts.oauth2.initTokenClient({ client_id: GM.id(), scope: 'https://www.googleapis.com/auth/gmail.readonly',
      callback: (r) => { if (r.error) return ko(new Error(r.error_description || r.error)); GM.tok = r.access_token; GM.exp = Date.now() + (+r.expires_in || 3600) * 1000; GM.cache = {}; try { sessionStorage.setItem('gm:tok', JSON.stringify({ t: GM.tok, exp: GM.exp })); } catch (e) { /* niente */ } ok(); },
      error_callback: (e) => ko(new Error(e && e.type === 'popup_closed' ? 'Finestra chiusa prima di autorizzare' : 'Accesso non riuscito')) });
    c.requestAccessToken({ prompt: '' });
  }));
  GM.off = () => { GM.tok = null; GM.exp = 0; GM.cache = {}; try { sessionStorage.removeItem('gm:tok'); } catch (e) { /* niente */ } };
  GM.api = async (path) => {
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, { headers: { Authorization: 'Bearer ' + GM.tok } });
    if (r.status === 401) { GM.off(); throw new Error('Sessione Gmail scaduta: ricollega.'); }
    if (!r.ok) throw new Error('Gmail: errore ' + r.status); return r.json();
  };
  const gmCached = (k, fn) => { const c = GM.cache[k]; if (c && Date.now() - c.t < 180000) return Promise.resolve(c.v); return fn().then((v) => { GM.cache[k] = { t: Date.now(), v }; return v; }); };
  GM.unread = (email) => gmCached('u:' + email, async () => (await GM.api('messages?maxResults=20&q=' + encodeURIComponent('from:' + email + ' is:unread in:inbox'))).messages?.length || 0);
  GM.recent = (email) => gmCached('r:' + email, async () => {
    const j = await GM.api('threads?maxResults=8&q=' + encodeURIComponent('from:' + email + ' OR to:' + email)); const out = [];
    for (const th of j.threads || []) {
      const t = await GM.api('threads/' + th.id + '?format=metadata&metadataHeaders=Subject&metadataHeaders=From'); const ms = t.messages || [], last = ms[ms.length - 1] || {};
      const hd = (n) => ((last.payload && last.payload.headers) || []).find((x) => x.name.toLowerCase() === n)?.value || '';
      out.push({ id: th.id, subject: hd('subject') || '(senza oggetto)', from: hd('from').replace(/<.*>/, '').replace(/"/g, '').trim() || hd('from'), date: +last.internalDate || 0, snippet: last.snippet || '', unread: ms.some((m) => (m.labelIds || []).includes('UNREAD')), n: ms.length });
    }
    return out;
  });
  const gmFmt = (ms) => { const d = new Date(ms), t = new Date(); return d.toDateString() === t.toDateString() ? d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: d.getFullYear() === t.getFullYear() ? undefined : '2-digit' }); };
  function openMailCliente(r) {
    const dlg = document.getElementById('dlg'); dlg.replaceChildren(); const body = h('div', {});
    const nome = ENT.clienti.title(r), draw = async () => {
      if (!GM.id()) { body.replaceChildren(h('p', {}, 'Per vedere le mail qui serve collegare Gmail (una volta sola).'), h('div', { class: 'bar' }, h('button', { type: 'button', class: 'pri', onclick: () => { dlg.close(); location.hash = '#/impostazioni'; } }, 'Vai alle Impostazioni'))); return; }
      if (!GM.ok()) { body.replaceChildren(h('p', {}, 'Collega Gmail per leggere le mail di ' + nome + '. L’accesso è di sola lettura e dura circa un’ora.'), h('div', { class: 'bar' }, h('button', { type: 'button', class: 'pri', onclick: async () => { try { await GM.connect(); draw(); route(); } catch (e) { toast(e.message); } } }, 'Collega Gmail'))); return; }
      body.replaceChildren(h('p', { class: 'note' }, 'Carico le mail…'));
      try {
        const list = await GM.recent(r.email);
        body.replaceChildren(list.length ? h('div', {}, list.map((m) => h('a', { class: 'mail-r' + (m.unread ? ' nuova' : ''), href: 'https://mail.google.com/mail/u/0/#all/' + m.id, target: '_blank', rel: 'noopener' }, h('div', { class: 'mail-t' }, m.unread ? h('i', { class: 'dot' }) : null, h('span', {}, m.subject), h('small', {}, gmFmt(m.date))), h('div', { class: 'note' }, m.from + (m.n > 1 ? ' · ' + m.n + ' messaggi' : '')), h('div', { class: 'note mail-s' }, m.snippet)))) : h('p', { class: 'note' }, 'Nessuna mail con ' + r.email + '.'));
      } catch (e) { body.replaceChildren(h('p', { class: 'neg' }, e.message), h('div', { class: 'bar' }, h('button', { type: 'button', onclick: draw }, 'Riprova'))); }
    };
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, '📬 Mail — ' + nome), h('p', { class: 'note' }, r.email), body, h('div', { class: 'dlg-btns' }, h('a', { class: 'btnlink', href: gmailSearch('from:' + r.email + ' OR to:' + r.email), target: '_blank', rel: 'noopener' }, 'Apri in Gmail'), h('button', { type: 'button', class: 'pri', onclick: () => dlg.close() }, 'Chiudi'))));
    dlg.showModal(); draw();
  }
  function tipiSection() {
    const ta = h('textarea', { rows: 8, spellcheck: 'false' }); ta.value = tipiPratica().join('\n');
    ta.addEventListener('change', () => { db.settings.tipiPratica = ta.value.split('\n').map((x) => x.trim()).filter(Boolean); save(); toast('Elenco salvato'); });
    return h('div', {}, h('h3', {}, 'Tipi di pratica'), h('p', { class: 'note' }, 'Uno per riga: è l’elenco che compare nel campo «Tipo pratica». Nel campo puoi comunque scrivere un tipo nuovo a mano: viene ricordato e proposto la volta dopo.'), ta,
      h('div', { class: 'bar', style: 'margin-top:8px' }, h('button', { type: 'button', onclick: () => { delete db.settings.tipiPratica; save(); route(); toast('Elenco ripristinato'); } }, 'Ripristina predefiniti')));
  }
  function gmailSection() {
    const id = h('input', { type: 'text', placeholder: 'xxxxxxxx.apps.googleusercontent.com', value: (db.settings.gClientId || ''), autocomplete: 'off', spellcheck: 'false' });
    id.addEventListener('change', () => { db.settings.gClientId = id.value.trim(); save(); toast('ID client salvato'); route(); });
    const st = GM.ok() ? '✅ Collegato (la sessione dura circa un’ora)' : GM.id() ? 'Non collegato in questa sessione' : 'Non configurato';
    return h('div', {}, h('h3', {}, 'Mail dei clienti (Gmail)'),
      h('p', { class: 'note' }, 'Sulla scheda di ogni cliente con email compare il pulsante «📬 Mail» (ultime conversazioni) e il numero di mail non lette. Lettura soltanto: le mail restano nel tuo browser e non vengono salvate né sincronizzate.'),
      h('details', {}, h('summary', {}, 'Come configurare (una volta sola)'),
        h('ol', { class: 'note' }, ['Vai su console.cloud.google.com e crea un progetto (es. «Gestionale»).', 'Menu «API e servizi» › «Libreria»: cerca «Gmail API» e premi Abilita.', '«Schermata di consenso OAuth»: tipo Esterno, nome app a piacere, aggiungi la tua email tra gli «Utenti di prova».', '«Credenziali» › «Crea credenziali» › «ID client OAuth» › Applicazione web. In «Origini JavaScript autorizzate» scrivi https://agronomoriccardomutti.github.io', 'Copia l’ID client (finisce con .apps.googleusercontent.com) e incollalo qui sotto.', 'Premi «Collega Gmail»: Google avviserà che l’app non è verificata, è normale (è tua): Avanzate › Vai a… › Consenti.'].map((x) => h('li', {}, x)))),
      h('div', { class: 'fld' }, h('label', {}, 'ID client Google'), id),
      h('div', { class: 'bar' }, h('button', { type: 'button', class: 'pri', onclick: async () => { if (!GM.id()) return toast('Incolla prima l’ID client'); try { await GM.connect(); toast('Gmail collegato'); route(); } catch (e) { toast(e.message); } } }, 'Collega Gmail'), GM.ok() && h('button', { type: 'button', onclick: () => { GM.off(); route(); } }, 'Scollega'), h('span', { class: 'note' }, st)));
  }

    /* elenco delle copie automatiche con scarica / ripristina */
  function snapSection() {
    const box = h('div', { class: 'snap' });
    const fmtT = (t) => { const d = new Date(t); return d.toLocaleDateString('it-IT') + ' ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }); };
    const draw = async () => {
      let a = []; try { a = await SNAP.all(); } catch (e) {}
      box.replaceChildren(
        h('p', { class: 'note' }, '🛟 Copie automatiche: una al giorno (ultimi 30 giorni) e una prima di ogni aggiornamento dell\'app. Restano in questo browser: proteggono da errori e modifiche sbagliate, ma non se cancelli i dati del browser o perdi il dispositivo. Per quello scarica il file o attiva la sincronizzazione.'),
        a.length ? h('div', { class: 'snap-l' }, a.slice(0, 12).map((x) => h('div', { class: 'snap-r' },
          h('span', {}, h('b', {}, fmtT(x.t)), ' · ', x.k || 'copia', ' · ', Math.max(1, Math.round(x.n / 1024)) + ' KB'),
          btn('⬇️', () => deliver(x.d, 'gestionale-copia-' + x.t.slice(0, 10) + '.json', 'application/json'), ''),
          btn('↩️ Ripristina', async () => {
            if (!confirm('Ripristinare la copia del ' + fmtT(x.t) + '? I dati attuali vengono sostituiti (ne tengo una copia di sicurezza).')) return;
            try { const o = JSON.parse(x.d); await SNAP.put('p:' + new Date().toISOString(), localStorage.getItem(KEY) || '', { k: 'prima del ripristino' }); restoreFrom(o); save(); route(); toast('Copia ripristinata'); } catch (e) { toast('Copia non valida'); }
          }, ''),
          btn('➕ Recupera i mancanti', async () => {
            try { const o = JSON.parse(x.d), prima = await SNAP.put('p:' + new Date().toISOString(), localStorage.getItem(KEY) || '', { k: 'prima del recupero' }); const { n, res } = recuperaMancanti(o);
              if (!n) { toast('Nessun elemento mancante rispetto a questa copia'); return; }
              if (!confirm('Dalla copia del ' + fmtT(x.t) + ' recupero ' + n + ' elementi che oggi non ci sono:\n' + Object.entries(res).map(([k, v]) => '• ' + (ENT[k].label || k) + ': ' + v).join('\n') + '\n\nNon tocco quello che c\'è già. Procedo?')) { db = normalize(JSON.parse(localStorage.getItem(KEY))); return; }
              save(); route(); toast('Recuperati ' + n + ' elementi'); } catch (e) { toast('Copia non valida'); }
          }, 'sm')))) : h('p', { class: 'note' }, 'Nessuna copia ancora: la prima viene creata dopo qualche secondo.'),
        (db.meta.delLog || []).length ? h('details', { class: 'inc-c' }, h('summary', {}, h('span', { class: 't' }, '🗑️ Registro cancellazioni (ultime ' + db.meta.delLog.length + ')')), h('div', { class: 'inc-l' }, db.meta.delLog.slice(0, 40).map((x) => h('div', { class: 'row' }, h('span', { class: 't' }, fmtT(x.t) + ' · ' + ((ENT[x.ek] && ENT[x.ek].label) || x.ek) + (x.titolo ? ' · ' + x.titolo : '')), h('span', { class: 'note' }, x.origine))))) : null,
        h('div', { class: 'bar' }, btn('🛟 Crea copia adesso', async () => { try { await SNAP.put('p:' + new Date().toISOString(), localStorage.getItem(KEY) || '', { k: 'manuale' }); await SNAP.prune(); toast('Copia creata'); draw(); } catch (e) { toast('Copia non riuscita'); } }, '')));
    };
    draw(); return box;
  }
  function viewImpostazioni() {
    const s = db.settings;
    const set = (k, label, type, extra) => {
      const el = h('input', Object.assign({ type, id: 's-' + k }, extra)); el.value = s[k];
      el.addEventListener('change', () => { s[k] = type === 'number' ? Number(el.value) : el.value; save(); toast('Impostazione salvata'); });
      return h('div', { class: 'fld' }, h('label', { for: 's-' + k }, label), el);
    };
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none', onchange: async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const o = JSON.parse(await f.text());
        if (!o || typeof o !== 'object' || !o.data || typeof o.data !== 'object') throw new Error('formato');
        if (!confirm('Sostituire TUTTI i dati attuali con quelli del backup?')) return;
        restoreFrom(o); save(); route(); toast('Backup ripristinato');
      } catch (err) { toast('File di backup non valido'); }
      e.target.value = '';
    } });
    return h('div', {}, h('h2', {}, '⚙️ Impostazioni'),
      h('h3', {}, 'Promemoria nel calendario'),
      h('div', { class: 'set' },
        set('alarmDays', 'Avviso: giorni prima', 'number', { min: 0, step: 1 }),
        set('alarmTime', 'Ora dell\'avviso (eventi senza orario)', 'time'),
        set('durationMin', 'Durata predefinita eventi (min)', 'number', { min: 15, step: 15 }),
        set('soglia', 'Soglia ricavi forfettario (€)', 'number', { min: 0, step: 1000 }),
        set('partenza', 'Luogo di partenza (nota spese)', 'text')),
      h('p', { class: 'note' }, 'Gli eventi esportati hanno un identificativo stabile: se li reimporti dopo averli modificati, il Calendario li aggiorna invece di duplicarli.'),
      stileSection(),
      tipiSection(),
      automSection(),
      gmailSection(),
      syncSection(),
      feSection(),
      calendarSection(),
      h('h3', {}, 'Backup dei dati'),
      snapSection(),
      h('p', { class: 'note' }, 'I dati stanno solo in questo dispositivo. Fai un backup ogni tanto, soprattutto prima di cambiare telefono o browser.'),
      h('div', { class: 'bar' },
        btn('⬇️ Esporta backup (.json)', () => deliver(JSON.stringify(db, null, 2), 'gestionale-backup-' + L.today() + '.json', 'application/json'), 'pri'),
        btn('⬆️ Ripristina da backup', () => fileIn.click(), ''), fileIn),
      h('h3', {}, 'Altro'),
      h('div', { class: 'bar' },
        btn('Carica dati di esempio', () => { if (confirm('Aggiungere alcuni dati di esempio ai tuoi?')) { seedDemo(); toast('Dati di esempio aggiunti'); location.hash = '#/oggi'; route(); } }, ''),
        btn('Cancella tutti i dati', () => { if (confirm('Cancellare TUTTI i dati? Operazione irreversibile.') && confirm('Sei sicuro? Hai fatto un backup?')) { clearAll(); save(); route(); toast('Dati cancellati'); } }, 'del sm')),
      h('p', { class: 'note' }, 'Per installare l\'app: da Safari su iPhone “Condividi → Aggiungi a Home”; da Chrome “Installa app”.'));
  }

  /* ---------- Scuola: studenti, verifiche e correzione ---------- */
  const NOW = () => new Date().toISOString();
  const rng = (v) => ({ min: v.vmin === '' || v.vmin == null ? 3 : +v.vmin, max: v.vmax === '' || v.vmax == null ? 9 : +v.vmax });
  const studentsOf = (cid) => rows('studenti').filter((x) => x.classe === cid).sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
  const valOf = (vid, sid) => rows('valutazioni').find((x) => x.verifica === vid && x.studente === sid);
  /* duplica: apre una nuova verifica con struttura (parti, punti, voti min/max, materia, periodo) copiata; scegli classe e data e salva. Niente voti. */
  const duplicaVerifica = (v) => openForm('verifiche', null, { classe: v.classe, titolo: (v.titolo || 'Verifica') + ' (copia)', data: '', materia: v.materia, periodo: v.periodo, vmin: v.vmin, vmax: v.vmax, note: v.note, parti: JSON.parse(JSON.stringify(v.parti || [])) });
  /* verifica chiusa = ogni studente della classe ha un voto (o è assente) */
  const verChiusa = (v) => { const st = rows('studenti').filter((x) => x.classe === v.classe); if (!st.length) return false;
    return st.every((x) => { const va = valOf(v.id, x.id); return !!va && (va.assente || calcVal(v, va).eff !== null); }); };
  function dropWhere(ek, pred) { for (const x of rows(ek).filter(pred)) tombstone(ek, x.id); db.data[ek] = rows(ek).filter((x) => !pred(x)); }
  function calcVal(v, val) {
    const sc = (val && val.scores) || {}; let any = false, tot = 0;
    for (const p of v.parti || []) { const x = sc[p.id]; if (typeof x === 'number' && isFinite(x)) { any = true; tot += Math.min(x, +p.max || 0); } }
    const m = maxTot(v), r = rng(v);
    const hyp = any && m > 0 ? r.min + tot / m * (r.max - r.min) : null;
    const fin = val && typeof val.final === 'number' ? val.final : null;
    return { any, tot, hyp, fin, eff: fin !== null ? fin : hyp };
  }
  /* Documenti annuali: crea l'elenco standard dell'anno scolastico (PDP e Documento 15 maggio per classe; Piano di lavoro e Relazione finale per classe e materia). Scadenze tipiche, da correggere. */
  const annoScolStart = () => { const t = L.today(); return +t.slice(0, 4) - (+t.slice(5, 7) >= 9 ? 0 : 1); };
  const annoScol = () => annoScolStart() + '/' + String(annoScolStart() + 1).slice(2);
  const creaDocAnnuali = () => {
    const y = annoScolStart(), an = annoScol(); let n = 0;
    const add = (tipo, classe, materia, scad) => { if (rows('docAnnuali').some((d) => d.anno === an && d.tipo === tipo && d.classe === classe && (d.materia || '') === (materia || ''))) return; rows('docAnnuali').push({ id: uid(), tipo, classe, materia: materia || '', anno: an, scadenza: scad, stato: 'Da fare', updated: NOW() }); n++; };
    for (const c of rows('classi')) {
      add('PDP', c.id, '', y + '-11-30');
      if (/^5/.test(normCl(c.nome))) add('Documento 15 maggio', c.id, '', (y + 1) + '-05-15');
      for (const m of matsOfClass(c)) { add('Piano di lavoro', c.id, m, y + '-11-30'); add('Relazione finale', c.id, m, (y + 1) + '-06-10'); }
    }
    if (!n) return toast('Elenco già completo (o nessuna classe: creale prima)');
    save(); route(); toast(n + ' documenti aggiunti: controlla le scadenze');
  };
  const MATERIE = ['Genio Rurale', 'Industrie agrarie', 'Educazione Civica', 'Frutticoltura'];
  const matShort = (m) => (m === 'Industrie agrarie' ? 'Industrie' : m === 'Educazione Civica' ? 'Ed. Civica' : m || 'Genio Rurale');
  const matOf = (v) => {
    if (v.materia) return v.materia;
    const cm = String((byId('classi', v.classe) || {}).materia || '').toLowerCase();
    return cm.includes('industri') && !cm.includes('genio') ? 'Industrie agrarie' : 'Genio Rurale';
  };
  const matsOfClass = (c) => { const t = String(c.materia || '').toLowerCase(); const usate = rows('verifiche').filter((v) => v.classe === c.id).map(matOf); const m = MATERIE.filter((x) => t.includes(x.split(' ')[0].toLowerCase()) || usate.includes(x)); return m.length ? m : ['Genio Rurale']; };
  const perOf = (v) => v.periodo || (v.data && +v.data.slice(5, 7) >= 9 ? 'Trimestre' : v.data ? 'Pentamestre' : 'Trimestre');
  const CLASSI_STD = ['3°A', '3°B', '4°A', '4°B', '5°A', '5°B'];
  const normCl = (n) => String(n || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  function creaClassi() {
    const have = new Set(rows('classi').map((c) => normCl(c.nome))); let n = 0;
    for (const nome of CLASSI_STD) if (!have.has(normCl(nome))) { rows('classi').push({ id: uid(), nome, scuola: 'ITAS Leardi', materia: nome[0] === '3' ? 'Genio Rurale, Industrie agrarie' : 'Genio Rurale', updated: NOW() }); n++; }
    save(); route(); toast(n ? n + ' classi create' : 'Le classi ci sono già tutte');
  }
  const classChips = (cur, hrefOf) => h('div', { class: 'chips fill' }, rows('classi').slice().sort((a, b) => a.nome.localeCompare(b.nome, 'it')).map((c) => { const mm = matsOfClass(c).map(matShort).join(' · ');
    return h('a', { class: 'chip' + (c.id === cur ? ' on' : ''), href: hrefOf(c) }, h('b', {}, c.nome), mm && h('span', { class: 'cm' }, mm)); }));
  const corChips = (v) => {
    const cur = matOf(v), tutte = rows('verifiche'), out = [];
    rows('classi').slice().sort((a, b) => a.nome.localeCompare(b.nome, 'it')).forEach((c) => {
      const mm = [...new Set(tutte.filter((x) => x.classe === c.id).map(matOf))].sort((a, b) => a.localeCompare(b, 'it'));
      if (!mm.length) { out.push(h('a', { class: 'chip', href: '#/scuola/classe/' + c.id }, c.nome)); return; }
      mm.forEach((m) => { const f = tutte.filter((x) => x.classe === c.id && matOf(x) === m).sort((a, b) => (b.data || '').localeCompare(a.data || ''))[0];
        out.push(h('a', { class: 'chip' + (c.id === v.classe && m === cur ? ' on' : ''), href: '#/scuola/correggi/' + f.id }, h('b', {}, c.nome), h('span', { class: 'cm' }, matShort(m)))); });
    });
    return h('div', { class: 'chips fill' }, out);
  };
  const firstVer = (cid) => rows('verifiche').filter((v) => v.classe === cid).sort((a, b) => (b.data || '').localeCompare(a.data || ''))[0];
  function gradeLabel(x) {
    let w = Math.floor(x + 1e-9), fr = Math.round((x - w) * 4);
    if (fr >= 4) { w += 1; fr = 0; }
    return fr === 3 ? w + '/' + (w + 1) : w + ['', '+', '½'][fr];
  }
  function gradeSelect(cur, onch, label) {
    const vals = []; for (let x = 2; x <= 10.0001; x += 0.25) vals.push(Math.round(x * 100) / 100);
    if (typeof cur === 'number' && !vals.includes(cur)) { vals.push(cur); vals.sort((a, b) => a - b); }
    const el = h('select', { 'aria-label': label, onchange: (e) => onch(e.target.value === '' ? '' : +e.target.value) }, h('option', { value: '' }, '—'), vals.map((x) => h('option', { value: String(x) }, gradeLabel(x))));
    el.value = typeof cur === 'number' ? String(cur) : ''; return el;
  }
  const fnum = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
  function buildMd(v) {
    const c = byId('classi', v.classe) || {}, cl = String(c.nome || '').replace('°', ''), per = perOf(v), parts = v.parti || [], r = rng(v), tot = maxTot(v), today = L.today();
    const studs = studentsOf(v.classe); const votes = []; let pres = 0; const lines = [];
    for (const st of studs) {
      const val = valOf(v.id, st.id) || {}, cv = calcVal(v, val), sc = val.scores || {}, ass = !!val.assente;
      if (!ass) pres++; if (cv.eff !== null) votes.push(cv.eff);
      lines.push('| [[' + st.nome + ']]' + (st.tag ? ' (' + st.tag + ')' : '') + ' | ' + (ass ? 'A' + (val.rec ? ' (rec. ' + L.fmtDate(val.rec) + ')' : '') : 'P') + ' | ' + parts.map((p) => (typeof sc[p.id] === 'number' ? fnum(sc[p.id]) : '')).join(' | ') + ' | ' + (cv.any ? fnum(cv.tot) : '') + ' | ' + (cv.hyp === null ? '' : fnum(cv.hyp)) + ' | ' + (cv.fin === null ? '' : fnum(cv.fin)) + ' |');
    }
    const avg = votes.length ? votes.reduce((a, x) => a + x, 0) / votes.length : null, suff = votes.filter((x) => x >= 6).length, n = studs.length;
    const titolo = v.titolo || 'Verifica', mat = matOf(v);
    const head = '| Alunno | Presenza | ' + parts.map((p) => p.name + ' /' + fnum(p.max)).join(' | ') + ' | Totale | Voto ipotetico | Voto finale |';
    const sep = '|---|:---:|' + new Array(parts.length + 4).join('---:|');
    return ['---', 'tags: [scuola, verifica, ' + mat.toLowerCase().replace(/\s+/g, '-') + ', ' + cl.toLowerCase() + ', ' + (per === 'Trimestre' ? 'T' : 'P') + ']', 'tipo: verifica',
      'titolo: "' + titolo + ' di ' + mat + '"', 'periodo: ' + per, 'data: ' + (v.data || ''), 'classe: ' + cl, 'punti_max: ' + fnum(tot), 'scala: ' + fnum(r.min) + '-' + fnum(r.max),
      'voto_medio: ' + (avg === null ? '' : fnum(Math.round(avg * 10) / 10)), 'sufficienti: ' + suff, 'corretti: ' + votes.length, 'presenti: ' + pres, 'assenti: ' + (n - pres),
      'data_creazione: ' + today, 'data_aggiornamento: ' + today, '---', '',
      '# ' + titolo + ' di ' + mat + ' (' + cl + ', ' + per + ')', '',
      'Registro della verifica per la classe ' + cl + '. Voto = ' + fnum(r.min) + ' + punti ÷ ' + fnum(tot) + ' × ' + fnum(r.max - r.min) + ', cioè da ' + fnum(r.min) + ' a ' + fnum(r.max) + '.', '',
      '## Punti chiave', '', '- ' + fnum(tot) + ' punti totali: ' + parts.map((p) => p.name + ' ' + fnum(p.max)).join(', ') + '.', '- Presenza: P presente, A assente (con data del recupero se inserita).',
      '- Alunni presenti: ' + pres + ' su ' + n + '; verifiche con voto: ' + votes.length + '.', '', '## Registro', '', head, sep, ...lines, '', '## Articoli correlati', '', '- [[indice_wiki]]', ''].join('\n');
  }
  const obsName = (v) => 'verifica-' + matOf(v).toLowerCase().replace(/\s+/g, '-') + '-' + (v.titolo || 'verifica').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + String((byId('classi', v.classe) || {}).nome || '').replace('°', '').toLowerCase() + '.md';
  function openImportVerifica(presetClasse) {
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const ta = h('textarea', { placeholder: 'Classe: 4°A\nVerifica: V03T\nData: 2026-12-10\nPeriodo: Trimestre\nVoto: 3-9\nVero o falso: 8\nDomanda 2: 8\nDomanda 3: 10', style: 'min-height:200px;font-family:monospace' });
    const status = h('p', { class: 'note' }, 'Incolla il blocco che ti ha preparato Claude.');
    const close = () => dlg.close();
    const fail = (m) => { status.textContent = m; status.style.color = 'var(--warn, #c0392b)'; };
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, '📥 Importa verifica'), ta, status,
      h('div', { class: 'dlg-btns' }, h('button', { type: 'button', onclick: close }, 'Annulla'),
        h('button', { type: 'button', class: 'pri', onclick: () => {
          const p = L.parseVerifica(ta.value); status.style.color = '';
          if (p.errori.length) return fail(p.errori.join(' · '));
          const cl = rows('classi').find((c) => normCl(c.nome) === normCl(p.classe));
          if (!cl) return fail('Classe «' + p.classe + '» non trovata. Crea prima le classi (Scuola → Classi).');
          if (rows('verifiche').some((v) => v.classe === cl.id && (v.titolo || '').toLowerCase() === p.titolo.toLowerCase() && matOf(v) === matOf({ classe: cl.id, materia: p.materia }))) return fail('Esiste già la verifica «' + p.titolo + '» per la ' + cl.nome + ' (' + matShort(matOf({ classe: cl.id, materia: p.materia })) + ').');
          const v = { id: uid(), classe: cl.id, titolo: p.titolo, data: p.data || L.today(), parti: p.parti, vmin: p.vmin, vmax: p.vmax, updated: NOW() };
          if (p.periodo) v.periodo = p.periodo;
          if (p.materia) v.materia = p.materia;
          rows('verifiche').push(v); save(); close(); location.hash = '#/scuola/correggi/' + v.id; route(); toast('Verifica creata: ' + p.titolo + ' (' + cl.nome + ')');
        } }, 'Crea verifica'))));
    dlg.showModal();
  }
  const votoCls = (x) => (x === null ? 'na' : x >= 8 ? 'top' : x >= 6 ? 'ok' : x >= 5 ? 'mid' : 'ko');
  const votoEl = (x) => h('span', { class: 'voto ' + votoCls(x) }, x === null ? '—' : fmt1(x));

  function viewClasse(id) {
    const c = byId('classi', id);
    if (!c) return h('div', { class: 'empty' }, 'Classe non trovata.');
    const studs = studentsOf(id);
    const allVers = rows('verifiche').filter((v) => v.classe === id).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
    const mats = matsOfClass(c);
    if (ui.mat && !mats.includes(ui.mat)) ui.mat = '';
    const vers = allVers.filter((v) => (!ui.per || perOf(v) === ui.per) && (!ui.mat || matOf(v) === ui.mat));
    const matChips = mats.length > 1 ? h('div', { class: 'chips' }, [['', 'Tutte le materie'], ...mats.map((m) => [m, m])].map(([k, l]) => h('a', { class: 'chip' + (ui.mat === k ? ' on' : ''), href: '#/scuola/classe/' + id, onclick: (e) => { e.preventDefault(); ui.mat = k; route(); } }, l))) : null;
    const perChips = h('div', { class: 'chips' }, [['', 'Tutto l\'anno'], ['Trimestre', 'Trimestre'], ['Pentamestre', 'Pentamestre']].map(([k, l]) => h('a', { class: 'chip' + (ui.per === k ? ' on' : ''), href: '#/scuola/classe/' + id, onclick: (e) => { e.preventDefault(); ui.per = k; route(); } }, l)));
    const ta = h('textarea', { id: 'paste', placeholder: 'Rossi Marco\nBianchi Giulia\n…' });
    const addBox = h('div', { class: 'box' }, h('label', { for: 'paste' }, 'Aggiungi studenti: uno per riga (puoi incollare l\'elenco dal registro)'), ta,
      h('div', { class: 'bar' }, btn('Aggiungi alla classe', () => {
        const have = new Set(studs.map((x) => x.nome.toLowerCase())); let n = 0;
        for (const raw of ta.value.split(/\r?\n/)) {
          const nome = raw.trim(); if (!nome || have.has(nome.toLowerCase())) continue;
          have.add(nome.toLowerCase()); rows('studenti').push({ id: uid(), classe: id, nome, tag: '', updated: NOW() }); n++;
        }
        if (!n) return toast('Nessun nuovo nome da aggiungere');
        save(); route(); toast(n + ' studenti aggiunti');
      }, 'pri'), btn('+ Verifica per questa classe', () => openForm('verifiche', null, { classe: id, periodo: ui.per || undefined, materia: ui.mat || (mats.length === 1 ? mats[0] : undefined) }), ''), btn('📥 Importa verifica', () => openImportVerifica(), '')));
    const root = h('div', {}, h('p', {}, h('a', { href: '#/scuola/classi' }, '← Classi')), classChips(id, (x) => '#/scuola/classe/' + x.id), h('h2', {}, '👥 ' + c.nome + ' · ' + (ui.mat || mats.join(' + ')), c.scuola && h('small', { class: 'note' }, ' – ' + c.scuola)), matChips, perChips, addBox);
    if (!studs.length) { root.append(h('div', { class: 'empty' }, 'Nessuno studente. Incolla l\'elenco qui sopra.')); return root; }
    const head = h('tr', {}, h('th', {}, 'Studente'), h('th', {}, 'H / DSA'),
      vers.map((v) => h('th', {}, h('a', { href: '#/scuola/correggi/' + v.id }, v.titolo || 'Verifica'), h('div', { class: 'note' }, L.fmtDate(v.data) + ' · ' + (perOf(v) === 'Trimestre' ? 'T' : 'P') + (mats.length > 1 ? ' · ' + (matOf(v) === 'Industrie agrarie' ? 'IND' : 'GR') : '')))), h('th', {}, 'Media'), h('th', {}));
    const body = studs.map((st) => {
      let sum = 0, n = 0;
      const cells = vers.map((v) => {
        const val = valOf(v.id, st.id), cv = calcVal(v, val);
        if (cv.eff !== null) { sum += cv.eff; n++; return h('td', {}, votoEl(cv.eff)); }
        return h('td', { class: 'note' }, val && val.assente ? 'assente' : '—');
      });
      const sel = h('select', { 'aria-label': 'H o DSA di ' + st.nome, onchange: (e) => { st.tag = e.target.value; st.updated = NOW(); save(); } },
        ['', 'H', 'DSA'].map((o) => h('option', { value: o }, o || '—')));
      sel.value = st.tag || '';
      return h('tr', {}, h('td', { class: 'nm' }, st.nome), h('td', {}, sel), cells, h('td', {}, n ? votoEl(sum / n) : '—'),
        h('td', {}, btn('Elimina', () => {
          if (!confirm('Eliminare ' + st.nome + ' e le sue valutazioni?')) return;
          dropWhere('valutazioni', (x) => x.studente === st.id); dropWhere('studenti', (x) => x.id === st.id); save(); route();
        })));
    });
    root.append(h('div', { class: 'scroll' }, h('table', { class: 'g' }, h('thead', {}, head), h('tbody', {}, body))));
    return root;
  }

  /* ---------- Verbali ---------- */
  const ODG_TPL = {
    'CdC 1 – inizio anno': [['Insediamento componenti e nomina segretario'], ['Analisi della classe e segnalazione casi particolari già accertati o da verificare (H e BES)'], ['Piano di lavoro annuale secondo quanto definito dal documento di programmazione del dipartimento'], ['Avvio programmazione per curricolo digitale di istituto (rif. Dipartimenti disciplinari)'], ['Educazione civica: individuazione docenti (minimo tre) e tematiche da svolgere'], ['Attività di FSL (PCTO) per il triennio (ipotesi di programmazione)'], ['Progetto CLIL (Classi Quinte)'], ['Indicazioni sulle linee guida per l’orientamento e relative azioni (Classi Triennio)'], ['Indicazioni sulla meta delle visite di istruzione di un giorno (una per periodo didattico nel rispetto delle indicazioni della commissione gite)'], ['Comunicazioni del Dirigente Scolastico / Coordinatore di Classe']],
    'CdC 2 – con genitori e alunni': [['Insediamento componenti'], ['Analisi e situazione della classe e andamento didattico disciplinare'], ['Piano didattico personalizzato, certificazioni BES e indicazione per inclusione (DPCM 04/11/2000 e nota M.I. del 05/11/2020)'], ['Linee programmatiche e progettuali e azioni per il curricolo di Istituto'], ['Programmazione attività dei percorsi di orientamento (linee guida orientamento DM 328/2022)'], ['FSL (PCTO): programmazione attività di indirizzo'], ['Conferma CLIL'], ['Comunicazioni varie'], ['Insediamento genitori e studenti', 1], ['Comunicazione ai rappresentanti di classe di genitori ed alunni dell’andamento disciplinare della classe, della programmazione didattica ed educativa in generale e dei criteri di valutazione', 1]],
    'Dipartimento Scienze Agrarie': [['Insediamento componenti e nomina segretario'], ['Programmazione disciplinare e piano di lavoro annuale'], ['Criteri e griglie di valutazione, prove comuni'], ['Progetti, uscite didattiche e attività laboratoriali'], ['Comunicazioni varie']],
  };
  const surname = (d) => String(d.nome || '').trim().split(/\s+/)[0] || '';
  const given = (d) => String(d.nome || '').trim().split(/\s+/).slice(1).join(' ');
  const profFull = (d) => d ? (d.titolo || 'Prof.') + ' ' + L.nomeMaiusc((given(d) + ' ' + surname(d)).trim()) : '';
  const profLow = (d) => { const t = (d.titolo || 'Prof.'); const n = (given(d) + ' ' + surname(d)).trim().replace(/\S+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()); return t + ' ' + n; };
  /* materie del docente: quelle delle sue cattedre + quella scritta nella sua scheda (così compaiono in ogni nuovo verbale) */
  const matsDoc = (d, cl) => { const own = String(d.materia || '').split(',').map((m) => m.trim()).filter(Boolean), cat = rows('cattedre').filter((x) => x.docente === d.id && (!cl || x.classe === cl)).map((x) => x.materia);
    return [...new Set(cl ? (cat.length ? cat : own) : [...cat, ...own])]; };
  /* educatore e docente tutor orientatore compaiono solo se nel verbale è spuntato che sono presenti */
  const docOk = (d, v) => (d.titolo === 'Educatore' ? !!v.presEduc : d.titolo === 'Docente Tutor Orientatore' ? !!v.presTutor : true);
  function verbCouncil(v) {
    if (v.tipo === 'Dipartimento Scienze Agrarie') {
      return rows('docenti').filter((d) => d.sdA && docOk(d, v)).sort((a, b) => a.nome.localeCompare(b.nome, 'it')).map((d) => ({ d, mats: matsDoc(d) }));
    }
    const map = new Map();
    for (const c of rows('cattedre').filter((x) => x.classe === v.classe)) { const d = byId('docenti', c.docente); if (!d || !docOk(d, v)) continue; if (!map.has(d.id)) map.set(d.id, { d, mats: matsDoc(d, v.classe) }); }
    return [...map.values()].sort((a, b) => a.d.nome.localeCompare(b.d.nome, 'it'));
  }
  function verbData(v) {
    const dip = v.tipo === 'Dipartimento Scienze Agrarie', cl = byId('classi', v.classe), dt = L.dataEstesa(v.data);
    const iso = v.data || '', y = +iso.slice(0, 4), mo = +iso.slice(5, 7);
    const anno = y ? (mo >= 9 ? y + '/' + (y + 1) : (y - 1) + '/' + y) : '____/____';
    const council = verbCouncil(v), ass = new Set(v.assenti || []);
    const ngSet = new Set(v.assNG || []), low = (x) => profLow(x.d).replace(/^Prof\.ssa /, 'prof.ssa ').replace(/^Prof\. /, 'prof. ').replace(/^Educatore /, 'educatore ').replace(/^Docente Tutor Orientatore /, 'docente tutor orientatore ');
    const absG = council.filter((x) => ass.has(x.d.id) && !ngSet.has(x.d.id)).map(low), absN = council.filter((x) => ngSet.has(x.d.id)).map(low);
    const frase = (lst, g) => !lst.length ? '' : lst.length === 1 ? (/^prof\.ssa/.test(lst[0]) ? 'Risulta assente ' + (g ? 'giustificata ' : '') + 'la ' : 'Risulta assente ' + (g ? 'giustificato ' : '') + 'il ') + lst[0] + '.' : 'Risultano assenti ' + (g ? 'giustificati ' : '') + 'i proff. ' + L.lstNomi(lst.map((s) => s.replace(/^prof\.(ssa)? /, ''))) + '.';
    const auto = !absG.length && !absN.length ? 'Sono tutti presenti.' : [frase(absG, true), frase(absN, false)].filter(Boolean).join(' ');
    const odg = (v.odg || []);
    const solo = odg.map((p, i) => [p, i]).filter(([p]) => !p.completo), comp = odg.map((p, i) => [p, i]).filter(([p]) => p.completo);
    const odgLines = []; const num = (i) => (i + 1) + ') ' + (odg[i].titolo || '') + ';';
    if (comp.length && solo.length) { odgLines.push({ t: 'Solo docenti:', h: 1 }); solo.forEach(([, i]) => odgLines.push({ t: num(i) })); odgLines.push({ t: dip ? 'Dipartimento allargato:' : 'Consiglio di classe completo (rappresentanti genitori ed alunni):', h: 1 }); comp.forEach(([, i]) => odgLines.push({ t: num(i) })); }
    else odg.forEach((p, i) => odgLines.push({ t: num(i) }));
    const corpo = []; let ammesso = false;
    odg.forEach((p, i) => {
      if (p.completo && !ammesso && solo.length) { corpo.push({ t: 'Vengono ora ammessi i rappresentanti degli studenti e dei genitori (Consiglio di classe completo)', h: 1 }); ammesso = true; }
      corpo.push({ t: (i + 1) + ') ' + (p.titolo || ''), testo: (p.testo && p.testo.trim()) || (i === 0 ? auto : '') });
    });
    const fine = L.oraIt(v.oraFine) || '__.__', sig = (d) => (d ? profFull(d) : 'Prof. ____________________');
    const sec = byId('docenti', v.segretario), coo = byId('docenti', v.coordinatore);
    return {
      intest1: v.intest1, intest2: v.intest2,
      titolo: dip ? 'DIPARTIMENTO DI SCIENZE AGRARIE' : 'CONSIGLIO DI CLASSE ' + (cl ? String(cl.nome).replace('°', '^') : ''),
      anno: 'Anno scolastico ' + anno, dataRiga: 'Data ' + (v.data ? L.fmtDate(v.data) : '__/__/____') + ' (verbale n. ' + (v.numero || '__') + ')',
      meta: [['Segretario (nome e cognome)', sec ? profFull(sec) : ''], [dip ? 'Coordinatore di dipartimento (nome e cognome)' : 'Coordinatori (nome e cognome)', coo ? profFull(coo) : ''], ['Presidente (Dirigente o suo delegato)', v.presidente || '']],
      docTitolo: dip ? 'Elenco docenti del dipartimento' : 'Elenco docenti del consiglio di classe',
      docenti: council.map((x) => [L.nomeMaiusc(x.d.nome), x.mats.join(', ')]),
      intro: 'Il giorno ' + dt.g + ' del mese di ' + dt.mese + " dell'anno " + dt.a + ' alle ore ' + (L.oraIt(v.ora) || '__.__') + ' ' + (v.luogo || '') + " dell'" + (v.istituto || '') + ' di ' + (v.citta || '') + ' si riunisce ' + (dip ? 'il Dipartimento di Scienze Agrarie' : 'il Consiglio di Classe') + ', per trattare il seguente ordine del giorno:',
      odg: odgLines, corpo, chiusura: 'Non essendoci altro ' + (dip ? 'il Dipartimento' : 'il C.d.C.') + ' si chiude alle ore ' + fine + '.',
      luogoData: (v.citta || '') + ', lì ' + (v.data ? L.fmtDate(v.data) : '__/__/____'),
      firme: [['FIRMA PRESIDENTE', v.presidente || 'Prof. ____________________'], ['FIRMA COORDINATORE', sig(coo)], ['FIRMA SEGRETARIO', sig(sec)]],
    };
  }
  function newVerbale(tipo, classe, data, ora, luogo, cb) {
    const prev = rows('verbali').filter((x) => x.tipo === tipo && (tipo !== 'Consiglio di classe' || x.classe === classe)).sort((a, b) => (b.data || '').localeCompare(a.data || ''))[0];
    const base = prev || rows('verbali').slice().sort((a, b) => (b.data || '').localeCompare(a.data || ''))[0] || {};
    const me = rows('docenti').find((d) => /mutti/i.test(d.nome));
    const v = { id: uid(), tipo, classe: tipo === 'Consiglio di classe' ? (classe || '') : '', numero: prev ? (Number(prev.numero) || 0) + 1 : 1, data: data || L.today(), ora: ora || base.ora || '', oraFine: '', luogo: luogo || base.luogo || "nell'aula-informatica",
      segretario: base.segretario || '', coordinatore: base.coordinatore || (me ? me.id : ''), presidente: base.presidente || '', intest1: base.intest1 || 'ITAS "VINCENZO LUPARIA"', intest2: base.intest2 || 'Via Luparia, 14 - ROSIGNANO M.TO (AL) - FRAZ. SAN MARTINO',
      istituto: base.istituto || 'Istituto Superiore “V. LUPARIA”', citta: base.citta || 'SAN MARTINO DI ROSIGNANO', assenti: [], odg: [], updated: NOW() };
    rows('verbali').push(v); if (cb) cb(v); save(); location.hash = '#/scuola/verbale/' + v.id; route();
  }
  function viewVerbale(id) {
    const v = byId('verbali', id);
    if (!v) return h('div', { class: 'empty' }, 'Verbale non trovato.');
    if (!Array.isArray(v.odg)) v.odg = []; if (!Array.isArray(v.assenti)) v.assenti = [];
    const dip = v.tipo === 'Dipartimento Scienze Agrarie', touch = () => { v.updated = NOW(); save(); };
    const council = verbCouncil(v);
    const prevV = rows('verbali').filter((x) => x.id !== v.id && x.tipo === v.tipo && x.classe === v.classe && (x.data || '') < (v.data || '9999')).sort((a, b) => (b.data || '').localeCompare(a.data || ''))[0];
    const speciali = [['presEduc', '👥 Educatore presente', 'Educatore'], ['presTutor', '🧭 Tutor orientatore presente', 'Docente Tutor Orientatore']].filter(([, , t]) => rows('docenti').some((d) => d.titolo === t));
    const flagBox = speciali.length ? h('div', { class: 'chips' }, ...speciali.map(([k, l]) => h('a', { class: 'chip' + (v[k] ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); v[k] = !v[k]; touch(); route(); } }, (v[k] ? '✓ ' : '✗ ') + l))) : null;
    const pres = h('div', { class: 'pr-l' });
    const stato = (id) => (!v.assenti.includes(id) ? 'P' : (v.assNG || []).includes(id) ? 'A' : 'G');
    const metti = (id, st) => { v.assenti = v.assenti.filter((i) => i !== id); v.assNG = (v.assNG || []).filter((i) => i !== id); if (st !== 'P') v.assenti.push(id); if (st === 'A') v.assNG.push(id); touch(); drawPres(); };
    const drawPres = () => pres.replaceChildren(...council.map((x, i) => { const st = stato(x.d.id), b = (k, l) => h('a', { class: 'pr-b pr-' + k + (st === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); metti(x.d.id, k); } }, l);
      return h('div', { class: 'pr-r' }, h('div', { class: 'pr-n' }, h('b', {}, (i + 1) + '. ' + x.d.nome), x.mats.length ? h('small', {}, ' · ' + x.mats.join(', ')) : null), h('div', { class: 'pr-s' }, b('P', '✓ Presente'), b('G', 'Assente giustificato'), b('A', 'Assente'))); }));
    drawPres();
    const list = h('div');
    const drawOdg = () => {
      list.replaceChildren(...v.odg.map((p, i) => {
        const tit = h('input', { type: 'text', value: p.titolo || '', placeholder: 'Punto ' + (i + 1), 'aria-label': 'Titolo punto ' + (i + 1), oninput: (e) => { p.titolo = e.target.value; touch(); } });
        const txt = h('textarea', { placeholder: i === 0 ? 'Vuoto = testo automatico (presenti/assenti)' : 'Testo del verbale per questo punto…', style: 'min-height:90px', oninput: (e) => { p.testo = e.target.value; touch(); } }); txt.value = p.testo || '';
        const cb = h('input', { type: 'checkbox', onchange: (e) => { p.completo = e.target.checked; touch(); } }); cb.checked = !!p.completo;
        return h('div', { class: 'box' }, h('div', { class: 'bar' }, h('b', {}, (i + 1) + ')'), tit),
          h('label', { class: 'note' }, cb, dip ? ' dipartimento allargato' : ' con genitori e alunni (consiglio completo)'), txt,
          h('div', { class: 'bar' }, btn('↑', () => { if (i) { [v.odg[i - 1], v.odg[i]] = [v.odg[i], v.odg[i - 1]]; touch(); drawOdg(); } }), btn('↓', () => { if (i < v.odg.length - 1) { [v.odg[i + 1], v.odg[i]] = [v.odg[i], v.odg[i + 1]]; touch(); drawOdg(); } }),
            btn('Elimina punto', () => { v.odg.splice(i, 1); touch(); drawOdg(); })));
      }));
    };
    drawOdg();
    const newP = (t, c) => ({ id: uid(), titolo: t || '', testo: '', completo: !!c });
    const tplSel = h('select', { 'aria-label': 'Modello ordine del giorno' }, h('option', { value: '' }, 'Carica un modello di ordine del giorno…'), Object.keys(ODG_TPL).map((k) => h('option', { value: k }, k)));
    tplSel.addEventListener('change', () => {
      const k = tplSel.value; tplSel.value = ''; if (!k) return;
      if (v.odg.some((p) => p.titolo || p.testo) && !confirm('Sostituire l\'ordine del giorno attuale con il modello?')) return;
      v.odg = ODG_TPL[k].map((x) => newP(x[0], x[1])); touch(); drawOdg();
    });
    const openImportOdg = () => {
      const dlg = document.getElementById('dlg'); dlg.replaceChildren();
      const ta = h('textarea', { style: 'min-height:200px', placeholder: '1) Insediamento componenti\n2) Analisi della classe…\n\nPer i punti con genitori/alunni scrivi prima la riga: Consiglio di classe completo' });
      dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, 'Importa ordine del giorno'), h('p', { class: 'note' }, 'Incolla il testo della convocazione: un punto per riga. I numeri iniziali sono tolti. Dopo una riga che contiene “completo” (o “genitori”) i punti successivi sono con genitori e alunni.'), ta,
        h('div', { class: 'dlg-btns' }, h('button', { type: 'button', onclick: () => dlg.close() }, 'Annulla'), h('button', { type: 'button', class: 'pri', onclick: () => {
          let comp = false; const out = [];
          for (const raw of ta.value.split(/\r?\n/)) {
            const s = raw.trim(); if (!s) continue;
            if (/^(solo docenti)/i.test(s)) { comp = false; continue; }
            if (/completo|rappresentant/i.test(s) && !/^\d+\s*[).]/.test(s) && s.length < 90) { comp = true; continue; }
            out.push(newP(s.replace(/^\d+\s*[).\-]\s*/, '').replace(/[;.]\s*$/, ''), comp));
          }
          if (!out.length) return toast('Nessun punto trovato');
          v.odg = v.odg.concat(out); touch(); dlg.close(); drawOdg(); toast(out.length + ' punti aggiunti');
        } }, 'Importa'))));
      dlg.showModal();
    };
    const doc = async () => {
      const bytes = L.buildVerbaleDocx(verbData(v));
      const nm = 'Verbale ' + (dip ? 'Dipartimento Agrarie' : 'CdC ' + (lab('classi', v.classe) || '')) + ' n.' + (v.numero || '') + ' ' + (v.data || '') + '.docx';
      await deliver(bytes, nm.replace(/[\/\\:*?"<>|°]/g, ''), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    };
    const asText = () => { const d = verbData(v); return [d.titolo, d.anno, d.dataRiga, '', d.intro, ...d.odg.map((o) => o.t), '', ...d.corpo.flatMap((s) => (s.h ? [s.t] : [s.t, s.testo, ''])), d.chiusura, d.luogoData].join('\n'); };
    const head = h('div', { class: 'vhead' }, h('h2', {}, '📝 ' + ENT.verbali.title(v)), h('div', { class: 'vtags' }, h('span', { class: 'pill' }, v.tipo), v.data && h('span', { class: 'pill' }, L.fmtDate(v.data)), v.ora && h('span', { class: 'pill' }, 'ore ' + L.oraIt(v.ora))));
    const meta = h('p', { class: 'note' }, 'Segretario: ' + (lab('docenti', v.segretario) || '—') + ' · Coordinatore: ' + (lab('docenti', v.coordinatore) || '—') + ' · Presidente: ' + (v.presidente || '—'));
    const campoV = (l, k, t) => h('label', { class: 'nf' }, h('small', {}, l), h('input', { type: t, value: v[k] || '', onchange: (e) => { v[k] = e.target.value; touch(); route(); } }));
    const quando = h('div', { class: 'bar' }, campoV('📅 Data del verbale', 'data', 'date'), campoV('Ora di inizio', 'ora', 'time'), campoV('Ora di chiusura', 'oraFine', 'time'));
    const root = h('div', {}, h('p', {}, h('a', { href: '#/scuola/verbali' }, '← Verbali')), head, quando, meta,
      h('div', { class: 'bar' }, btn('✏️ Dati del verbale', () => openForm('verbali', v), ''), btn('⬇️ Scarica Word (.docx)', doc, 'pri'), btn('📋 Copia testo', () => showText('Verbale – testo', asText(), 'Testo semplice del verbale.'), '')));
    if (flagBox) root.append(flagBox);
    if (!council.length) root.append(h('div', { class: 'empty' }, dip ? 'Nessun docente del Dipartimento: in “Docenti” spunta “Dipartimento Scienze Agrarie”.' : 'Nessun docente per questa classe: aggiungili in “Docenti” e poi in “Consigli di classe” (classe + materia + docente).'));
    else root.append(h('h3', {}, 'Presenze'), h('div', { class: 'bar' }, btn('✓ Tutti presenti', () => { v.assenti = []; v.assNG = []; touch(); drawPres(); }, '')), pres);
    root.append(h('h3', {}, 'Ordine del giorno e testo'), h('div', { class: 'bar' }, tplSel, btn('📥 Importa ordine del giorno', openImportOdg, ''),
      prevV && btn('↩︎ Copia i testi dal verbale n. ' + (prevV.numero || '?'), () => {
        if (!prevV.odg || !prevV.odg.length) return toast('Il verbale precedente non ha punti');
        if (!v.odg.length) v.odg = prevV.odg.map((p) => newP(p.titolo, p.completo));
        let n = 0; v.odg.forEach((p) => { if (p.testo && p.testo.trim()) return; const m = prevV.odg.find((q) => (q.titolo || '').trim().toLowerCase() === (p.titolo || '').trim().toLowerCase()); if (m && m.testo) { p.testo = m.testo; n++; } });
        touch(); drawOdg(); toast(n + ' testi copiati');
      }, '')), list, h('div', { class: 'bar' }, btn('+ Aggiungi punto', () => { v.odg.push(newP('', false)); touch(); drawOdg(); }, 'pri')));
    return root;
  }

  /* ---------- Spese personali (periodo dal 23 al 22) ---------- */
  const SP = { per: '', q: '', ord: 'data', tipo: 'Uscita', conf: null, rconf: null };
  const SP_G = 23, pad2 = (n) => String(n).padStart(2, '0');
  const spIso = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const spPer = (s) => { let [y, m, d] = s.split('-').map(Number); if (d < SP_G) { m -= 1; if (m === 0) { m = 12; y -= 1; } } return y + '-' + pad2(m) + '-' + pad2(SP_G); };
  const spShift = (k, n) => { let [y, m] = k.split('-').map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return y + '-' + pad2(m) + '-' + pad2(SP_G); };
  const spEnd = (k) => { const [y, m] = spShift(k, 1).split('-').map(Number); return y + '-' + pad2(m) + '-' + pad2(SP_G - 1); };
  const spBrev = (s) => { const [, m, d] = s.split('-').map(Number); return d + ' ' + ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'][m - 1]; };
  const spLab = (k) => spBrev(k) + ' – ' + spBrev(spEnd(k)) + ' ' + spEnd(k).slice(0, 4);
  const spDays = (x, y) => Math.round((new Date(y + 'T12:00') - new Date(x + 'T12:00')) / 86400000);
  const spNorm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const SP_KW = {
    Uscita: [
      ['Carburante', /gasolio|benzina|diesel|carburante|metano|\bgpl\b|rifornimento|distributore|self service|\bpieno\b/],
      ['Assicurazione/Bollo', /assicurazione|\brca\b|\bbollo\b|polizza/],
      ['Manutenzione veicoli', /tagliando|gomme|pneumatic|revisione|meccanico|officina|olio motore|autolavaggio|ricambi|freni|batteria auto/],
      ['Spesa alimentare', /\bspesa\b|supermercato|\bcoop\b|conad|esselunga|carrefour|lidl|eurospin|\bpam\b|aldi|panetteria|\bpane\b|macelleria|frutta|verdura|alimentari|\blatte\b/],
      ['Casa/Utenze', /\bluce\b|\bgas\b|bolletta|\benel\b|\bacqua\b|affitto|condominio|\btari\b|\bimu\b|riscaldamento|pellet|legna/],
      ['Telefono/Internet', /telefon|internet|fibra|\btim\b|vodafone|windtre|iliad|ricarica|\bsim\b/],
      ['Farmacia', /farmaci|parafarmacia|medicin/],
      ['Salute', /dentista|medico|visita|analisi|\bticket\b|oculista|fisioterap|ospedale/],
      ['Amazon', /amazon|\bamzn\b|prime video/],
      ['Abbigliamento', /vestit|scarpe|giacca|pantaloni|maglia|abbigliament|calze/],
      ['Bar', /\bbar\b|caffe|cappuccino|colazione|aperitivo|spritz|birra/],
      ['Ristoranti/Svago', /ristorante|pizza|trattoria|osteria|\bcena\b|pranzo|cinema|teatro|concerto|gelato|hotel|vacanza|ingresso/],
      ['Regali', /regalo|fiori|compleanno/],
      ['Libri/Cultura', /\blibro\b|\blibri\b|libreria|giornale|rivista|museo/],
      ['Figlie', /figli|\bscuola\b|mensa|\bgita\b|danza|nuoto|cartoleria|quaderni/],
      ['Abbonamenti', /abbonament|netflix|spotify|youtube|disney|dazn|icloud|google one/],
      ['Rate/Finanziamenti', /\brata\b|finanziament|mutuo|prestito/],
      ['Tasse/Imposte', /irpef|\binps\b|\btasse\b|imposta|\bf24\b|commercialista|\biva\b|enpaia/]],
    Entrata: [
      ['Stipendio', /stipendio|emolument|busta paga/],
      ['Rimborsi', /rimborso|nota spese/],
      ['Consulenze agronomo', /consulenz|parcella|fattura|ispezion|perizia|progetto|pratica|\bpac\b/],
      ['Regali ricevuti', /regalo/]]
  };
  /* categoria (e veicolo) proposti dalla descrizione: prima lo storico dei tuoi movimenti, poi le parole chiave */
  const spSuggest = (tipo, testo, mov) => {
    const q = spNorm(testo); if (!q || tipo === 'Prelievo') return null;
    const conta = {}; let vei = {};
    (mov || []).forEach((m) => { if (m.tipo !== tipo || !m.categoria) return; const d = spNorm(m.descrizione); if (d && (d === q || (q.length >= 3 && d.startsWith(q)))) { conta[m.categoria] = (conta[m.categoria] || 0) + 1; if (m.veicolo) vei[m.categoria + '|' + m.veicolo] = (vei[m.categoria + '|' + m.veicolo] || 0) + 1; } });
    const top = Object.entries(conta).sort((a, b) => b[1] - a[1])[0];
    if (top) { const v = Object.entries(vei).filter(([k]) => k.startsWith(top[0] + '|')).sort((a, b) => b[1] - a[1])[0]; return { cat: top[0], vei: v ? v[0].split('|')[1] : '' }; }
    const k = (SP_KW[tipo] || []).find(([, re]) => re.test(q)); return k ? { cat: k[0], vei: '' } : null;
  };
  /* ---------- Previsioni spese (calcolate sul dispositivo, nessun dato esce) ---------- */
  const SP_FISSE = ['Rate/Finanziamenti', 'Assicurazione/Bollo', 'Tasse/Imposte'];
  const spIsFix = (m) => !!m.ricorrenteId || SP_FISSE.includes(m.categoria);
  function spForecast(key, T) {
    const tot = spDays(key, spShift(key, 1)), el = Math.min(tot, Math.max(1, spDays(key, T) + 1)), rem = Math.max(0, tot - el), end = spEnd(key);
    const usc = rows('movimenti').filter((m) => m.tipo === 'Uscita' && m.data);
    const cur = {}; let fixCur = 0, entr = 0;
    for (const m of usc) if (spPer(m.data) === key) { const v = +m.importo || 0; if (spIsFix(m)) fixCur += v; else cur[m.categoria || 'Altro'] = (cur[m.categoria || 'Altro'] || 0) + v; }
    for (const m of rows('movimenti')) if (m.tipo === 'Entrata' && m.data && spPer(m.data) === key) entr += +m.importo || 0;
    const hist = {}; let nPer = 0, hDays = 0, hVar = 0;
    for (let i = 1; i <= 8 && nPer < 3; i++) {
      const k = spShift(key, -i), mm = usc.filter((m) => spPer(m.data) === k && !spIsFix(m)); if (!mm.length) continue;
      nPer++; hDays += spDays(k, spShift(k, 1)); for (const m of mm) { const v = +m.importo || 0; hist[m.categoria || 'Altro'] = (hist[m.categoria || 'Altro'] || 0) + v; hVar += v; }
    }
    const w = Math.min(1, el / tot), w2 = w * w, cats = [];
    for (const c of new Set([...Object.keys(cur), ...Object.keys(hist)])) {
      const att = cur[c] || 0, media = nPer ? (hist[c] || 0) / nPer : null, ritmo = att / Math.max(el, 10) * tot;
      const stima = media === null ? Math.max(att, ritmo) : Math.max(att, (1 - w2) * media + w2 * ritmo);
      cats.push({ c, att, stima: r2(stima), media: media === null ? null : r2(media) });
    }
    cats.sort((a, b) => b.stima - a.stima);
    const varAtt = Object.values(cur).reduce((a, b) => a + b, 0), varStima = cats.reduce((a, c) => a + c.stima, 0);
    const ric = rows('ricorrenti'), fixUp = ric.filter((r) => r.prossima && r.prossima <= end).reduce((a, r) => a + (+r.importo || 0), 0);
    const ent = entr > 0 ? entr : (spLastStip() || 0), risp = +(db.settings && db.settings.accantonare) || 0;
    const uscite = fixCur + varStima + fixUp, saldo = ent - risp - uscite;
    const nxt = spShift(key, 1), nxtEnd = spEnd(nxt), fixNext = ric.filter((r) => r.prossima && r.prossima > end && r.prossima <= nxtEnd).reduce((a, r) => a + (+r.importo || 0), 0);
    const varTipica = nPer ? hVar / nPer : (varAtt / Math.max(el, 10) * tot);
    const libero = rem > 0 ? (ent - risp - fixCur - fixUp - varAtt) / rem : 0;
    return { el, rem, tot, cats, varAtt, varStima: r2(varStima), fixCur: r2(fixCur), fixUp: r2(fixUp), uscite: r2(uscite), ent: r2(ent), stimaEnt: entr <= 0, risp, saldo: r2(saldo), nPer, prossimo: r2(varTipica + fixNext), fixNext: r2(fixNext), libero: r2(libero), attendibile: nPer >= 1 ? (el >= 7 ? 'buona' : 'media') : el >= 10 ? 'media' : 'bassa' };
  }
  const spPrevCard = (key, T) => {
    const f = spForecast(key, T), ok = f.saldo >= 0;
    const rowsC = f.cats.slice(0, 8).map((c) => {
      const pct = c.media > 0 ? Math.round((c.stima / c.media - 1) * 100) : null, alto = pct !== null && pct > 15 && c.stima - c.media > 10, basso = pct !== null && pct < -15;
      return h('div', { class: 'sp-pv' }, h('span', {}, c.c), h('b', {}, '~' + L.eur(c.stima)), h('small', { class: alto ? 'neg' : basso ? 'pos' : '' }, c.media === null ? 'nessuno storico' : alto ? '↑ +' + pct + '% sulla media (' + L.eur(c.media) + ')' : basso ? '↓ ' + pct + '% sulla media' : '≈ in linea con la media'));
    });
    const fonte = f.nPer ? 'sul ritmo di questo periodo e sulla media degli ultimi ' + f.nPer + ' period' + (f.nPer === 1 ? 'o' : 'i') : 'solo sul ritmo di questo periodo (manca lo storico)';
    const consigli = [];
    if (f.rem > 0) consigli.push(f.libero > 0 ? 'Per chiudere in pari puoi spendere ancora circa ' + L.eur(f.libero) + ' al giorno in spese variabili.' : 'Per chiudere in pari dovresti ridurre le spese variabili: il margine è già esaurito.');
    const sopra = f.cats.find((c) => c.media > 0 && c.stima - c.media > 10 && c.stima / c.media > 1.15); if (sopra) consigli.push('Occhio a «' + sopra.c + '»: va verso ' + L.eur(sopra.stima) + ', di solito ' + L.eur(sopra.media) + '.');
    if (f.fixUp > 0) consigli.push('Ricorrenti ancora in scadenza nel periodo: ' + L.eur(f.fixUp) + '.');
    return h('div', { class: 'sp-prev' }, h('h3', {}, '🔮 Previsione di fine periodo'),
      h('div', { class: 'sp-big' + (ok ? '' : ' neg') }, (ok ? '+' : '−') + L.eur(Math.abs(f.saldo))),
      h('p', { class: 'note' }, (ok ? 'Avanzo previsto' : 'Sforamento previsto') + ' al ' + spBrev(spEnd(key)) + ', dopo il risparmio di ' + L.eur(f.risp) + (f.stimaEnt ? ' (entrate stimate sull’ultimo stipendio)' : '') + '.'),
      h('div', { class: 'kv' }, [['Uscite previste', L.eur(f.uscite)], ['Già speso', L.eur(f.fixCur + f.varAtt)], ['Variabili ancora attese', L.eur(Math.max(0, f.varStima - f.varAtt))], ['Ricorrenti in scadenza', L.eur(f.fixUp)], ['Prossimo periodo (stima)', L.eur(f.prossimo)]].map(([l, v]) => h('div', {}, h('small', {}, l), v))),
      f.cats.length ? h('div', { class: 'sp-pvl' }, rowsC) : null,
      consigli.length ? h('ul', { class: 'sp-tips' }, consigli.map((x) => h('li', {}, x))) : null,
      h('p', { class: 'note' }, 'Attendibilità ' + f.attendibile + ': stima basata ' + fonte + '. Calcolata sul dispositivo dai tuoi movimenti.'));
  };
  const spAddM = (s, n) => { const [y, m, d] = s.split('-').map(Number); const t = new Date(y, m - 1 + n, 1), last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(Math.min(d, last)); };
  function spTot(key) {
    const t = { entrate: 0, uscite: 0, stip: false, cat: {} };
    for (const m of rows('movimenti')) {
      if (!m.data || spPer(m.data) !== key) continue; const v = +m.importo || 0;
      if (m.tipo === 'Entrata') { t.entrate += v; if (m.categoria === 'Stipendio') t.stip = true; } else if (m.tipo === 'Uscita') { t.uscite += v; t.cat[m.categoria || 'Altro'] = (t.cat[m.categoria || 'Altro'] || 0) + v; }
    }
    t.entrate = r2(t.entrate); t.uscite = r2(t.uscite); t.saldo = r2(t.entrate - t.uscite); return t;
  }
  // budget contanti del periodo: prelievo mensile fisso, speso = uscite pagate in contanti, residuo = ancora da spendere (tolto dal budget settimanale)
  const spCashPer = (key) => {
    const B0 = +(db.settings && db.settings.contantiMese) || 0; let prel = 0, spesi = 0, rip = 0;
    for (const m of rows('movimenti')) { if (!m.data || spPer(m.data) !== key) continue; const v = +m.importo || 0; if (m.tipo === 'Prelievo') { if (m.categoria === 'Riporto contanti') rip += v; else prel += v; } else if (m.tipo === 'Uscita' && m.metodo === 'Contanti') spesi += v; }
    const B = B0 > 0 ? r2(B0 + rip) : 0; /* il riporto (contanti avanzati dal periodo prima) si somma al budget */
    return { B, rip: r2(rip), prel: r2(prel), spesi: r2(spesi), res: r2(Math.max(0, B - spesi)) };
  };
  const spCash = () => { let p = 0, s = 0; for (const m of rows('movimenti')) { const v = +m.importo || 0; if (m.tipo === 'Prelievo') { if (m.categoria !== 'Riporto contanti') p += v; } else if (m.tipo === 'Uscita' && m.metodo === 'Contanti') s += v; } return r2(p - s); };
  const spLastStip = () => { const s = rows('movimenti').filter((m) => m.tipo === 'Entrata' && m.categoria === 'Stipendio').sort((x, y) => (y.data || '').localeCompare(x.data || '')); return s.length ? +s[0].importo : null; };
  const spReserve = (key) => { let tot = 0; for (const r of rows('ricorrenti')) { const q = (+r.importo || 0) / (+r.mesi || 1); let pg = 0; for (const m of rows('movimenti')) if (m.ricorrenteId === r.id && m.tipo === 'Uscita' && m.data && spPer(m.data) === key) pg += +m.importo || 0; tot += Math.max(0, q - pg); } return r2(tot); };
  function spPay(r) {
    const now = NOW();
    rows('movimenti').push({ id: uid(), tipo: 'Uscita', data: L.today(), importo: r2(+r.importo || 0), descrizione: r.descrizione, categoria: r.categoria || 'Altro', metodo: r.metodo || 'Carta', veicolo: r.veicolo || '', ricorrenteId: r.id, updated: now });
    r.prossima = spAddM(r.prossima || L.today(), +r.mesi || 1); r.updated = now; save(); route(); toast('Registrata come uscita: ' + r.descrizione);
  }
  function openImportSpese() {
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const file = h('input', { type: 'file', accept: '.json,application/json' });
    const ta = h('textarea', { style: 'min-height:120px', placeholder: 'oppure incolla qui il contenuto del file JSON' });
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, '📥 Importa da “Gestione Spese”'), h('p', { class: 'note' }, 'Carica il file JSON dei movimenti (o incollalo). Quelli già presenti non vengono duplicati.'), file, ta,
      h('div', { class: 'dlg-btns' }, h('button', { type: 'button', onclick: () => dlg.close() }, 'Annulla'), h('button', { type: 'button', class: 'pri', onclick: async () => {
        try {
          const txt = file.files[0] ? await file.files[0].text() : ta.value; const j = JSON.parse(txt);
          const have = new Set(rows('movimenti').map((x) => x.id)), haveR = new Set(rows('ricorrenti').map((x) => x.id)); let n = 0, nr = 0; const now = NOW();
          for (const m of j.movimenti || []) if (m && m.data && m.tipo && !have.has(m.id)) { rows('movimenti').push({ id: m.id || uid(), tipo: m.tipo, data: m.data, importo: +m.importo || 0, descrizione: m.descrizione || '', categoria: m.categoria || '', metodo: m.metodo || '', veicolo: m.veicolo || '', ricorrenteId: m.ricorrenteId || '', updated: now }); n++; }
          for (const r of j.ricorrenti || []) if (r && r.descrizione && !haveR.has(r.id)) { rows('ricorrenti').push({ id: r.id || uid(), descrizione: r.descrizione, importo: +r.importo || 0, mesi: String(r.mesi || 1), prossima: r.prossima || '', categoria: r.categoria || '', metodo: r.metodo || '', veicolo: r.veicolo || '', updated: now }); nr++; }
          if (j.accantonare != null && !db.settings.accantonare) db.settings.accantonare = +j.accantonare || 0;
          save(); dlg.close(); route(); toast(n + ' movimenti e ' + nr + ' ricorrenti importati');
        } catch (e) { toast('File non valido: ' + e.message); }
      } }, 'Importa'))));
    dlg.showModal();
  }

  // stipendio da mail/link: #/spese/stipendio/1729.56_2026-11-24
  const parseImportoMail = (txt) => { const m = /importo di\s*([\d.]+,\d{2}|\d+(?:\.\d{1,2})?)\s*euro/i.exec(txt || '') || /([\d.]*\d,\d{2})\s*(?:euro|€)/i.exec(txt || ''); return m ? +m[1].replace(/\./g, '').replace(',', '.') : null; };
  function openStipendioConferma(imp, data) {
    const per = spPer(data || L.today()), dup = rows('movimenti').find((m) => m.tipo === 'Entrata' && m.categoria === 'Stipendio' && m.data && spPer(m.data) === per);
    if (dup) return toast('Stipendio del periodo già registrato (' + L.eur(+dup.importo) + ')');
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const d = h('input', { type: 'date', value: data || L.today() }), im = h('input', { type: 'number', step: '0.01', inputmode: 'decimal', value: imp || '' });
    const ta = h('textarea', { style: 'min-height:70px', placeholder: 'Incolla qui il testo della mail “accredito emolumenti”: l’importo viene letto da solo' });
    ta.addEventListener('input', () => { const v = parseImportoMail(ta.value); if (v) im.value = v; });
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, '💶 Registra stipendio'), h('p', { class: 'note' }, 'Accredito emolumenti scuola: controlla importo e data.'), h('div', { class: 'fld' }, h('label', {}, 'Data accredito'), d), h('div', { class: 'fld' }, h('label', {}, 'Importo €'), im), imp ? null : ta,
      h('div', { class: 'dlg-btns' }, h('button', { type: 'button', onclick: () => dlg.close() }, 'Annulla'), h('button', { type: 'button', class: 'pri', onclick: () => {
        const v = +String(im.value).replace(',', '.'); if (!d.value || !(v > 0)) return toast('Servono data e importo');
        rows('movimenti').push({ id: uid(), tipo: 'Entrata', data: d.value, importo: r2(v), descrizione: 'Stipendio', categoria: 'Stipendio', metodo: 'Bonifico', veicolo: '', updated: NOW() }); save(); SP.per = spPer(d.value); dlg.close(); route(); toast('Stipendio registrato: ' + L.eur(v));
      } }, 'Registra'))));
    dlg.showModal();
  }
  function viewSpese() {
    const T = L.today(), cur = spPer(T); if (!SP.per) SP.per = cur;
    const key = SP.per, t = spTot(key), isCur = key === cur;
    const mov = rows('movimenti');
    const body = h('div');
    const head = h('div', { class: 'sp-top' }, h('div', { class: 'sp-per' }, btn('‹', () => { SP.per = spShift(key, -1); route(); }, 'sm'), h('div', { class: 'sp-pl' }, h('b', {}, spLab(key)), h('small', {}, isCur ? 'Periodo in corso · ' + Math.max(0, spDays(T, spShift(key, 1))) + ' giorni al prossimo stipendio' : key < cur ? 'Periodo chiuso' : 'Periodo futuro')), key < cur ? btn('›', () => { SP.per = spShift(key, 1); route(); }, 'sm') : h('span', { style: 'width:34px' })),
      h('div', { class: 'bar' }, btn('📥 Importa', openImportSpese, ''), btn('↪ Riporto contanti', () => { const v = +String(prompt('Quanti contanti ti sono avanzati dal periodo precedente? (€)', '') || '').replace(',', '.'); if (!(v > 0)) return; rows('movimenti').push({ id: uid(), tipo: 'Prelievo', data: T >= key && T <= spEnd(key) ? T : key, importo: r2(v), descrizione: 'Contanti avanzati dal periodo precedente', categoria: 'Riporto contanti', metodo: 'Contanti', veicolo: '', updated: NOW() }); save(); route(); toast('Riporto registrato: ' + L.eur(v) + ' in più nel budget contanti'); }, ''), h('a', { class: 'btnlink', href: '#/spese/movimenti' }, 'Tutti i movimenti'), h('a', { class: 'btnlink', href: '#/spese/ricorrenti' }, 'Ricorrenti')));
    const root = h('div', { class: 'sp' }, h('h2', {}, '💶 Spese'), head, body);
    // banner stipendio
    if (isCur && !t.stip) {
      const d = h('input', { type: 'date', value: T >= key && T <= spEnd(key) ? T : key }), im = h('input', { type: 'number', step: '0.01', inputmode: 'decimal', placeholder: 'Importo €', value: spLastStip() || '' });
      body.append(h('div', { class: 'sp-ban' }, h('div', {}, h('b', {}, 'Nuovo periodo. '), 'Inserisci lo stipendio per far partire il conteggio.'), h('div', { class: 'bar' }, d, im, btn('📧 Da mail', () => openStipendioConferma('', ''), ''), btn('Registra stipendio', () => { const v = +String(im.value).replace(',', '.'); if (!d.value || !(v > 0)) return toast('Data e importo'); mov.push({ id: uid(), tipo: 'Entrata', data: d.value, importo: r2(v), descrizione: 'Stipendio', categoria: 'Stipendio', metodo: 'Bonifico', veicolo: '', updated: NOW() }); save(); route(); }, 'pri'))));
    }
    const quota = t.entrate > 0 ? t.uscite / t.entrate : 0, cp = spCashPer(key);
    if (isCur && cp.B > 0 && !cp.prel) {
      body.append(h('div', { class: 'sp-ban' }, h('div', {}, h('b', {}, 'Prelievo contanti del mese. '), 'Registra i ' + L.eur(cp.B) + ' prelevati: li tengo da parte nel budget e ti dico quanti ne restano.'),
        h('div', { class: 'bar' }, btn('Registra prelievo ' + L.eur(cp.B), () => { rows('movimenti').push({ id: uid(), tipo: 'Prelievo', data: L.today(), importo: cp.B, descrizione: 'Prelievo contanti', categoria: 'Prelievo contanti', metodo: 'Contanti', veicolo: '', updated: NOW() }); save(); route(); toast('Prelievo registrato'); }, 'pri'))));
    }
    body.append(tiles([['Entrate', L.eur(t.entrate)], ['Uscite', L.eur(t.uscite) + (t.entrate > 0 ? ' (' + Math.round(quota * 100) + '%)' : ''), quota > 1], ['Disponibile', L.eur(t.saldo), t.saldo < 0], ['Contanti', (cp.B > 0 ? L.eur(cp.res) + ' su ' + L.eur(cp.B) : L.eur(spCash())), cp.B > 0 && cp.spesi > cp.B]]));
    // budget settimanale
    const wk = h('div', { class: 'sp-week' }); const wOut = h('div'); const acc = h('input', { type: 'number', step: '10', min: '0', inputmode: 'decimal', placeholder: '0', value: db.settings.accantonare || '' });
    const drawWeek = () => {
      if (!isCur) { const sett = spDays(key, spShift(key, 1)) / 7; wOut.replaceChildren(h('div', { class: 'sp-big' }, L.eur(t.uscite / sett)), h('p', { class: 'note' }, 'Spesa media a settimana (uscite ÷ ' + fmt1(sett) + ' settimane).')); return; }
      const stim = t.entrate <= 0, ent = stim ? (spLastStip() || 0) : t.entrate, risp = +String(acc.value).replace(',', '.') || 0, riserva = spReserve(key), cashRes = spCashPer(key).res, accT = risp + riserva + cashRes;
      const giorni = Math.max(1, spDays(T, spShift(key, 1))), resto = r2(ent - accT - t.uscite), sett = resto / giorni * 7;
      const d = new Date(), lun = new Date(d); lun.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const ini = spIso(lun) < key ? key : spIso(lun);
      let spSett = 0; for (const m of mov) if (m.tipo === 'Uscita' && m.data >= ini && m.data <= T) spSett += +m.importo || 0; spSett = r2(spSett);
      const prima = r2(t.uscite - spSett), gi = Math.max(1, spDays(ini, spShift(key, 1))), bud = Math.max(0, (ent - accT - prima) / gi * 7), q = bud > 0 ? spSett / bud : spSett > 0 ? 2 : 0;
      wOut.replaceChildren(h('div', { class: 'sp-big' + (resto < 0 ? ' neg' : '') }, L.eur(giorni >= 7 ? sett : resto)),
        h('p', { class: 'note' }, resto < 0 ? 'Hai già superato il limite del periodo di ' + L.eur(-resto) + '.' : giorni >= 7 ? 'Circa ' + L.eur(resto / giorni) + ' al giorno per i prossimi ' + giorni + ' giorni, fino al ' + spBrev(spEnd(key)) + '.' + (stim ? ' Stima sull’ultimo stipendio.' : '') : 'Restano ' + giorni + ' giorni: puoi spendere ancora questa somma fino al ' + spBrev(spEnd(key)) + '.'),
        h('div', { class: 'sp-bar' + (q > 1 ? ' over' : '') }, h('i', { style: 'width:' + Math.min(100, q * 100) + '%' })),
        h('p', { class: 'note' + (q > 1 ? ' neg' : '') }, 'Questa settimana (dal ' + spBrev(ini) + '): spesi ' + L.eur(spSett) + ' su ' + L.eur(bud) + (q > 1 ? ' — sei oltre.' : '.')),
        h('div', { class: 'kv' }, [['Ricorrenti da coprire', L.eur(riserva)], ['Contanti ancora da spendere', L.eur(cashRes)], ['Risparmio', L.eur(risp)], ['Entrate', L.eur(ent) + (stim ? ' (stima)' : '')], ['Già speso', L.eur(t.uscite)], ['Ancora da spendere', L.eur(resto)], ['Giorni al 22', String(giorni)]].map(([l, v]) => h('div', {}, h('small', {}, l), v))));
    };
    const cb = h('input', { type: 'number', step: '10', min: '0', inputmode: 'decimal', placeholder: '0', value: db.settings.contantiMese == null ? 500 : db.settings.contantiMese });
    cb.addEventListener('change', () => { db.settings.contantiMese = +String(cb.value).replace(',', '.') || 0; save(); route(); });
    acc.addEventListener('input', () => { db.settings.accantonare = +String(acc.value).replace(',', '.') || 0; save(); drawWeek(); });
    wk.append(h('h3', {}, isCur ? 'Quanto puoi spendere alla settimana' : 'Quanto hai speso in media a settimana'), wOut, isCur && h('div', { class: 'fld' }, h('label', {}, 'Risparmio da mettere da parte nel periodo €'), acc), isCur && h('div', { class: 'fld' }, h('label', {}, 'Budget contanti del mese € (prelievo fisso, 0 = non usarlo)'), cb));
    drawWeek(); body.append(wk);
    if (isCur) body.append(spPrevCard(key, T));
    // ricorrenti
    const ric = rows('ricorrenti').slice().sort((x, y) => (x.prossima || '9').localeCompare(y.prossima || '9'));
    const mese = ric.reduce((s, r) => s + (+r.importo || 0) / (+r.mesi || 1), 0);
    body.append(h('div', { class: 'az-h' }, h('h3', {}, 'Spese ricorrenti', h('span', { class: 'az-n' }, ric.length)), btn('+ Nuova ricorrente', () => openForm('ricorrenti'), '')),
      ric.length ? h('p', { class: 'note' }, 'Al mese (media): ' + L.eur(mese) + ' · all’anno: ' + L.eur(mese * 12)) : h('p', { class: 'note' }, 'Bollette, assicurazioni, abbonamenti, rate: la loro quota viene tenuta da parte nel budget settimanale.'),
      h('div', {}, ric.map((r) => { const g = r.prossima ? spDays(T, r.prossima) : null; return h('div', { class: 'row' + (g != null && g < 0 ? ' late' : ''), tabindex: '0', onclick: () => openForm('ricorrenti', r) }, h('span', { class: 'date' }, r.prossima ? spBrev(r.prossima) : '—'), h('span', { class: 't' }, r.descrizione, h('div', { class: 'note' }, 'ogni ' + (+r.mesi === 1 ? 'mese' : r.mesi + ' mesi') + (g == null ? '' : g < 0 ? ' · scaduta da ' + (-g) + ' gg' : g === 0 ? ' · oggi' : ' · tra ' + g + ' gg'))), h('b', {}, L.eur(+r.importo || 0)), btn('Pagata', () => spPay(r), 'sm')); })));
    // nuovo movimento
    const f = {}; const mk = (k, el) => (f[k] = el);
    const seg = h('div', { class: 'chips' }, ['Uscita', 'Entrata', 'Prelievo'].map((x) => h('a', { class: 'chip' + (SP.tipo === x ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); SP.tipo = x; route(); } }, x)));
    const catList = spCats(SP.tipo);
    const sel = (k, opts, v) => { const s = h('select', {}, opts.map((o) => h('option', { value: o }, o))); s.value = v; return mk(k, s); };
    const fl = (l, el, cls) => h('div', { class: 'fld' + (cls ? ' ' + cls : '') }, h('label', {}, l), el);
    const catSel = SP.tipo !== 'Prelievo' ? sel('categoria', catList.concat(['＋ Nuova categoria…'], spCustom(SP.tipo).length ? ['🗑️ Elimina una mia categoria…'] : []), catList.includes(SP.cat) ? SP.cat : catList[0]) : null, vei = h('select', {}, h('option', { value: '' }, '—'), SP_VEI.map((o) => h('option', { value: o }, o))); mk('veicolo', vei);
    const veiFld = SP.tipo === 'Uscita' ? fl('Veicolo', vei) : null; if (veiFld) { const upd = () => { veiFld.hidden = !['Carburante', 'Manutenzione veicoli', 'Assicurazione/Bollo'].includes(catSel.value); }; catSel.addEventListener('change', upd); upd(); }
    if (catSel) catSel.addEventListener('change', () => {
      if (catSel.value === '＋ Nuova categoria…') { const n = String(prompt('Nome della nuova categoria (' + SP.tipo.toLowerCase() + ')') || '').trim(); if (n && !spCats(SP.tipo).some((c) => c.toLowerCase() === n.toLowerCase())) { const k = 'spCat' + SP.tipo; db.settings[k] = spCustom(SP.tipo).concat([n]); SP.cat = n; save(); route(); toast('Categoria «' + n + '» aggiunta'); } else { if (n) SP.cat = spCats(SP.tipo).find((c) => c.toLowerCase() === n.toLowerCase()); route(); } }
      else if (catSel.value === '🗑️ Elimina una mia categoria…') { const n = String(prompt('Quale categoria personale elimino?\n' + spCustom(SP.tipo).join(', ')) || '').trim(); const k = 'spCat' + SP.tipo, ok = spCustom(SP.tipo).find((c) => c.toLowerCase() === n.toLowerCase()); if (ok) { db.settings[k] = spCustom(SP.tipo).filter((c) => c !== ok); if (SP.cat === ok) delete SP.cat; save(); route(); toast('Categoria «' + ok + '» eliminata (i movimenti già registrati restano)'); } else { route(); } }
      else SP.cat = catSel.value;
    });
    const dt = mk('data', h('input', { type: 'date', value: T })), im = mk('importo', h('input', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', placeholder: '0,00' })), ds = mk('descrizione', h('input', { type: 'text', list: 'sp-desc', autocomplete: 'off', placeholder: SP.tipo === 'Entrata' ? 'es. Consulenza' : 'es. Gasolio, Spesa' }));
    const met = SP.tipo !== 'Prelievo' ? sel('metodo', ['Contanti', 'Carta', 'Bonifico'], SP.tipo === 'Entrata' ? 'Bonifico' : 'Contanti') : null;
    if (ds && catSel) {
      let manual = false, auto = false; catSel.addEventListener('change', () => { if (!auto) manual = true; });
      ds.addEventListener('input', () => {
        if (!ds.value.trim()) { manual = false; return; }
        if (manual) return;
        const g = spSuggest(SP.tipo, ds.value, mov); if (!g || !catList.includes(g.cat)) return;
        auto = true; catSel.value = g.cat; catSel.dispatchEvent(new Event('change')); auto = false;
        if (vei && !veiFld.hidden) vei.value = g.vei || (g.cat === 'Carburante' && !vei.value ? 'Nissan' : vei.value);
      });
    }
    body.append(h('h3', {}, 'Aggiungi movimento'), h('div', { class: 'sp-card' }, seg, h('div', { class: 'sp-form' }, fl('Data', dt), fl('Importo €', im), fl('Descrizione', ds, 'w2'), catSel && fl('Categoria', catSel), veiFld, met && fl('Pagamento', met)),
      h('div', { class: 'bar' }, btn('Aggiungi', () => {
        const v = +String(im.value).replace(',', '.'); if (!dt.value || !ds.value.trim() || !(v > 0)) return toast('Servono data, descrizione e importo');
        mov.push({ id: uid(), tipo: SP.tipo, data: dt.value, importo: r2(v), descrizione: ds.value.trim(), categoria: SP.tipo === 'Prelievo' ? 'Prelievo contanti' : catSel.value, metodo: SP.tipo === 'Prelievo' ? 'Contanti' : met.value, veicolo: veiFld && !veiFld.hidden ? vei.value : '', updated: NOW() });
        save(); if (spPer(dt.value) !== SP.per) SP.per = spPer(dt.value); route(); toast('Aggiunto'); }, 'pri'))));
    // categorie
    const cats = Object.entries(t.cat).sort((x, y) => y[1] - x[1]), mx = cats.length ? cats[0][1] : 1;
    body.append(h('h3', {}, 'Uscite per categoria'), cats.length ? h('div', { class: 'sp-cats' }, cats.map(([c, v]) => h('div', { class: 'sp-cat' }, h('span', {}, c), h('div', { class: 'sp-tr' }, h('i', { style: 'width:' + (v / mx * 100) + '%' })), h('b', {}, L.eur(v))))) : h('p', { class: 'note' }, 'Nessuna uscita in questo periodo.'));
    // movimenti
    const lst = h('div'); const draw = () => {
      const q = SP.q.trim().toLowerCase();
      const list = mov.filter((m) => m.data && spPer(m.data) === key && (!q || ((m.descrizione || '') + ' ' + (m.categoria || '') + ' ' + (m.veicolo || '')).toLowerCase().includes(q))).sort((x, y) => SP.ord === 'az' ? (x.descrizione || '').localeCompare(y.descrizione || '', 'it', { sensitivity: 'base' }) || (y.data || '').localeCompare(x.data || '') : (y.data || '').localeCompare(x.data || ''));
      lst.replaceChildren(...(list.length ? list.map((m) => h('div', { class: 'row', tabindex: '0', onclick: () => openForm('movimenti', m) }, h('span', { class: 'date' }, spBrev(m.data)), h('span', { class: 't' }, m.descrizione + (m.veicolo ? ' · ' + m.veicolo : ''), h('div', { class: 'note' }, [m.categoria, m.tipo === 'Prelievo' ? 'Prelievo' : m.metodo].filter(Boolean).join(' · '))), h('b', { class: m.tipo === 'Entrata' ? 'pos' : '' }, (m.tipo === 'Entrata' ? '+' : m.tipo === 'Uscita' ? '−' : '') + L.eur(+m.importo || 0)))) : [h('p', { class: 'note' }, 'Nessun movimento.')]));
    };
    body.append(h('div', { class: 'az-h' }, h('h3', {}, 'Movimenti', h('span', { class: 'az-n' }, mov.filter((m) => m.data && spPer(m.data) === key).length)), h('input', { type: 'search', placeholder: 'Cerca…', value: SP.q, oninput: (e) => { SP.q = e.target.value; draw(); } }), h('select', { 'aria-label': 'Ordine', onchange: (e) => { SP.ord = e.target.value; draw(); } }, h('option', { value: 'data' }, 'Per data'), h('option', { value: 'az' }, 'A–Z descrizione'))), lst);
    { const so = body.querySelector('select[aria-label=Ordine]'); if (so) so.value = SP.ord; }
    body.append(h('datalist', { id: 'sp-desc' }, [...new Map(mov.filter((m) => m.descrizione && (!SP.tipo || m.tipo === SP.tipo)).map((m) => [m.descrizione.trim().toLowerCase(), m.descrizione.trim()])).values()].sort((a, b) => a.localeCompare(b, 'it', { sensitivity: 'base' })).map((d) => h('option', { value: d }))));
    draw();
    return root;
  }

  /* ---------- Mappa aziende (Leaflet + OpenStreetMap, posizioni da Nominatim) ---------- */
  const MAP = { f: 'tutte', g: 'comune', q: '', geoBusy: false };
  const loadLeaflet = () => new Promise((ok, ko) => {
    if (window.L && window.L.map) return ok(window.L);
    if (!document.getElementById('leaflet-css')) { const l = document.createElement('link'); l.id = 'leaflet-css'; l.rel = 'stylesheet'; l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.append(l); }
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = () => ok(window.L); s.onerror = () => ko(new Error('Mappa non disponibile: sei offline?')); document.head.append(s);
  });
  const azQuery = (a) => [a.ubicazione, a.comune, a.provincia, 'Italia'].filter(Boolean).join(', ');
  async function geocodeAz(a, onStep) {
    const tries = [azQuery(a), [a.comune, a.provincia, 'Italia'].filter(Boolean).join(', ')].filter((q, i, arr) => q && q !== 'Italia' && arr.indexOf(q) === i);
    for (const q of tries) {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=it&accept-language=it&q=' + encodeURIComponent(q));
      if (!r.ok) throw new Error('Servizio indirizzi non raggiungibile (' + r.status + ')');
      const j = await r.json(); onStep && onStep();
      if (j[0]) { a.lat = +(+j[0].lat).toFixed(6); a.lng = +(+j[0].lon).toFixed(6); a.geoq = q; a.geoApprox = q !== tries[0]; delete a.geoFail; a.updated = NOW(); save(); return true; }
      await new Promise((ok) => setTimeout(ok, 1100));
    }
    a.geoFail = true; a.updated = NOW(); save(); return false;
  }
  function viewMappa() {
    const T = L.today(), all = rows('aziende');
    const prog = new Map(); for (const i of rows('ispezioni')) if (i.azienda && i.stato === 'Programmata' && i.data && i.data >= T && (!prog.has(i.azienda) || i.data < prog.get(i.azienda))) prog.set(i.azienda, i.data);
    const withPos = () => all.filter((a) => a.lat != null && a.lng != null);
    const todo = () => all.filter((a) => (a.lat == null || a.lng == null) && !a.geoFail && (a.ubicazione || a.comune));
    const status = h('p', { class: 'note' }), mapEl = h('div', { id: 'azmap', class: 'azmap' }), listEl = h('div');
    let map = null, layer = null;
    const FL = [['tutte', 'Tutte'], ['prog', 'Con ispezione programmata']];
    const chips = h('div', { class: 'chips' }, FL.map(([k, l]) => h('a', { class: 'chip' + (MAP.f === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); MAP.f = k; route(); } }, l)));
    const gmaps = (a, dir) => 'https://www.google.com/maps/' + (dir ? 'dir/?api=1&destination=' : 'search/?api=1&query=') + a.lat + ',' + a.lng;
    /* elenco organizzato per nome / comune / provincia */
    const nz = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const provOf = (a) => { const v = String(a.provincia || '').trim(); return v ? (v.length <= 2 ? v.toUpperCase() : v.replace(/\b\w/g, (c) => c.toUpperCase())) : 'Senza provincia'; };
    const comOf = (a) => String(a.comune || '').trim() || 'Senza comune';
    const GR = [['nome', 'Nome'], ['comune', 'Comune'], ['provincia', 'Provincia'], ['provcom', 'Provincia › Comune']];
    const groupBy = (arr, fn) => { const m = new Map(); for (const a of arr) { const k = fn(a); if (!m.has(k)) m.set(k, []); m.get(k).push(a); } return [...m.entries()].sort((x, y) => (/^Senza /.test(x[0]) ? 1 : 0) - (/^Senza /.test(y[0]) ? 1 : 0) || x[0].localeCompare(y[0], 'it')); };
    const byName = (x, y) => x.ragione.localeCompare(y.ragione, 'it');
    const rowOf = (a) => { const pos = a.lat != null && a.lng != null; return h('div', { class: 'row', tabindex: '0', onclick: () => { if (pos && map) { map.setView([a.lat, a.lng], 14); window.scrollTo(0, 0); } else location.hash = '#/ispezioni/azienda/' + a.id; } }, h('span', { class: 't' }, a.ragione, h('div', { class: 'note' }, [a.ubicazione, a.comune, a.provincia].filter(Boolean).join(', ') || (pos ? '' : 'senza indirizzo'))), pos ? null : h('span', { class: 'tag' }, 'non sulla mappa'), prog.has(a.id) ? h('span', { class: 'tag' }, '📅 ' + L.fmtDate(prog.get(a.id))) : null, pos ? h('a', { href: gmaps(a, true), target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, '➜') : h('a', { href: '#/ispezioni/azienda/' + a.id, onclick: (e) => e.stopPropagation() }, 'Scheda')); };
    const zoomTo = (arr) => { const b = arr.filter((a) => a.lat != null && a.lng != null).map((a) => [a.lat, a.lng]); if (map && b.length) { map.fitBounds(b, { padding: [30, 30], maxZoom: 14 }); window.scrollTo(0, 0); } };
    const grp = (title, arr, inner, open) => h('details', { class: 'inc-c', open: open ? '' : null }, h('summary', {}, h('span', { class: 't' }, title, h('span', { class: 'az-n' }, arr.length)), arr.some((a) => a.lat != null) ? h('button', { type: 'button', class: 'gz', title: 'Mostra sulla mappa', onclick: (e) => { e.preventDefault(); e.stopPropagation(); zoomTo(arr); } }, '📍') : null), h('div', { class: 'inc-l' }, inner));
    const drawList = () => {
      const q = nz(MAP.q).split(/\s+/).filter(Boolean);
      const items = all.filter((a) => (MAP.f !== 'prog' || prog.has(a.id)) && q.every((t) => nz([a.ragione, a.comune, a.provincia, a.ubicazione, a.codice].join(' ')).includes(t)));
      let out;
      if (MAP.g === 'nome') out = groupBy(items, (a) => (nz(a.ragione).charAt(0) || '#').toUpperCase()).map(([k, arr]) => grp(k, arr, arr.sort(byName).map(rowOf), true));
      else if (MAP.g === 'provincia') out = groupBy(items, provOf).map(([k, arr]) => grp(k, arr, arr.sort(byName).map(rowOf), true));
      else if (MAP.g === 'provcom') out = groupBy(items, provOf).map(([k, arr]) => grp(k, arr, groupBy(arr, comOf).map(([c, sub]) => grp(c, sub, sub.sort(byName).map(rowOf), true)), true));
      else out = groupBy(items, comOf).map(([k, arr]) => grp(k, arr, arr.sort(byName).map(rowOf), true));
      listEl.replaceChildren(h('p', { class: 'note' }, items.length + ' aziende' + (q.length ? ' trovate' : '') + ' · ' + new Set(items.map(comOf)).size + ' comuni · ' + new Set(items.map(provOf)).size + ' province'), ...(out.length ? out : [h('div', { class: 'empty' }, 'Nessuna azienda.')]));
    };
    const draw = () => {
      const pts = withPos().filter((a) => MAP.f !== 'prog' || prog.has(a.id));
      status.textContent = pts.length + ' aziende sulla mappa' + (todo().length ? ' · ' + todo().length + ' da localizzare' : '') + (all.filter((a) => a.geoFail).length ? ' · ' + all.filter((a) => a.geoFail).length + ' senza risultato' : '') + '.';
      if (map && layer) {
        layer.clearLayers(); const bounds = [];
        for (const a of pts) {
          const p = prog.get(a.id), m = window.L.circleMarker([a.lat, a.lng], { radius: 9, weight: 2, color: '#fff', fillColor: p ? '#2f7d4a' : '#2b6cb0', fillOpacity: 0.95 });
          const pop = h('div', { class: 'azpop' }, h('b', {}, a.ragione), h('div', {}, [a.ubicazione, a.comune].filter(Boolean).join(', ')), p ? h('div', {}, '📅 Ispezione ' + L.fmtDate(p)) : null, a.geoApprox ? h('div', { class: 'note' }, 'Posizione approssimata (solo comune)') : null,
            h('div', { class: 'azpop-b' }, h('a', { href: '#/ispezioni/azienda/' + a.id }, 'Scheda'), h('a', { href: gmaps(a), target: '_blank', rel: 'noopener' }, 'Google Maps'), h('a', { href: gmaps(a, true), target: '_blank', rel: 'noopener' }, 'Indicazioni')));
          m.bindPopup(pop); m.bindTooltip(a.ragione); m.addTo(layer); bounds.push([a.lat, a.lng]);
        }
        if (bounds.length) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
      }
      drawList();
    };
    const runGeo = async (force) => {
      if (MAP.geoBusy) return; if (force) for (const a of all) { delete a.lat; delete a.lng; delete a.geoFail; delete a.geoApprox; }
      const list = todo(); if (!list.length) return; MAP.geoBusy = true; let n = 0;
      try {
        for (const a of list) { if (!document.getElementById('azmap')) break; status.textContent = 'Localizzo le aziende… ' + (++n) + ' / ' + list.length + ' (' + a.ragione + ')'; await geocodeAz(a); draw(); await new Promise((ok) => setTimeout(ok, 1100)); }
      } catch (e) { toast(e.message); } finally { MAP.geoBusy = false; if (!mapEl.isConnected && /ispezioni\/mappa/.test(location.hash)) route(); else if (document.getElementById('azmap')) draw(); }
    };
    const root = h('div', {}, h('p', {}, h('a', { href: '#/ispezioni/aziende' }, '← Aziende')), h('h2', {}, '🗺️ Mappa aziende'), chips,
      h('div', { class: 'bar' }, btn('📍 Localizza le aziende mancanti', () => runGeo(false), 'pri'), btn('↻ Ricalcola tutte le posizioni', () => { if (confirm('Cancellare le posizioni salvate e ricalcolarle (richiede circa 1 secondo per azienda)?')) runGeo(true); }, '')), status,
      h('div', { class: 'note' }, '🟢 ispezione programmata · 🔵 altre aziende. Tocca un pin per scheda, Google Maps e indicazioni.'), mapEl, h('h3', {}, 'Elenco'),
      h('div', { class: 'chips' }, h('span', { class: 'note' }, 'Organizza per:'), GR.map(([k, l]) => h('a', { class: 'chip' + (MAP.g === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); MAP.g = k; route(); } }, l))),
      h('input', { type: 'search', class: 'az-q', placeholder: 'Cerca per nome, comune o provincia…', value: MAP.q, 'aria-label': 'Cerca azienda', oninput: (e) => { MAP.q = e.target.value; drawList(); } }), listEl);
    loadLeaflet().then((Lf) => { if (!document.getElementById('azmap')) return; map = Lf.map(mapEl, { zoomControl: true }).setView([44.95, 8.55], 9); Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map); layer = Lf.layerGroup().addTo(map); draw(); if (todo().length) runGeo(false); })
      .catch((e) => { status.textContent = e.message; draw(); });
    draw(); return root;
  }

  function viewCorreggi(vid) {
    const v = byId('verifiche', vid);
    if (!v) return h('div', { class: 'empty' }, 'Verifica non trovata.');
    const studs = studentsOf(v.classe), parts = v.parti || [], r = rng(v), m = maxTot(v);
    const statsBox = h('div'); const refs = new Map();
    const ensure = (sid) => {
      let x = valOf(vid, sid);
      if (!x) { x = { id: uid(), verifica: vid, studente: sid, scores: {}, final: '', assente: false, updated: NOW() }; rows('valutazioni').push(x); }
      if (!x.scores) x.scores = {};
      return x;
    };
    const renderStats = () => {
      const all = studs.map((x) => calcVal(v, valOf(vid, x.id))), done = all.filter((x) => x.eff !== null);
      const avg = done.length ? done.reduce((a, x) => a + x.eff, 0) / done.length : null;
      const bk = [['< 5', 0, 5, 'ko'], ['5–5,9', 5, 6, 'mid'], ['6–6,9', 6, 7, 'ok'], ['7–7,9', 7, 8, 'ok2'], ['8–10', 8, 11, 'top']];
      const ko = done.filter((x) => x.eff < 6).length, cnt = bk.map((x) => done.filter((y) => y.eff >= x[1] && y.eff < x[2]).length);
      statsBox.replaceChildren(
        tiles([['Corrette', done.length + ' / ' + studs.length], ['Media', avg === null ? '—' : fmt1(avg)], ['Insufficienti', ko, ko > 0], ['Voti finali', all.filter((x) => x.fin !== null).length + ' / ' + studs.length]]),
        done.length ? h('div', { class: 'dist' }, h('div', { class: 'dbar' }, bk.map((x, i) => cnt[i] ? h('i', { class: 'd-' + x[3], style: 'flex:' + cnt[i], title: x[0] + ': ' + cnt[i] }, cnt[i]) : null)),
          h('div', { class: 'dleg' }, bk.map((x, i) => h('span', {}, h('b', { class: 'd-' + x[3] }), x[0] + ' · ' + cnt[i])))) : null);
    };
    const updateRow = (st) => {
      const t = refs.get(st.id); let cv = calcVal(v, valOf(vid, st.id));
      { // proposta del voto finale dal voto ipotetico (si aggiorna finché non scegli tu un voto)
        const x = valOf(vid, st.id);
        if (x && !x.assente) {
          const compl = (v.parti || []).length > 0 && (v.parti || []).every((p) => x.scores && typeof x.scores[p.id] === 'number');
          if (compl && cv.hyp !== null && ((typeof x.final !== 'number' && x.finAuto !== false) || x.finAuto === true)) { const f = Math.round(cv.hyp * 4) / 4; if (x.final !== f || x.finAuto !== true) { x.final = f; x.finAuto = true; x.updated = NOW(); save(); cv = calcVal(v, x); } }
          else if (!compl && x.finAuto === true) { delete x.final; delete x.finAuto; x.updated = NOW(); save(); cv = calcVal(v, x); }
        }
        if (t.fin) { const o = [...t.fin.options].some((op) => op.value === String(x && x.final)); if (x && typeof x.final === 'number' && !o) t.fin.append(h('option', { value: String(x.final) }, String(x.final).replace('.', ','))); t.fin.value = x && typeof x.final === 'number' ? String(x.final) : ''; t.fin.classList.toggle('auto', !!(x && x.finAuto === true)); t.fin.title = x && x.finAuto === true ? 'Proposta dal voto: scegli un voto per confermarla' : ''; }
      }
      t.tot.replaceChildren(cv.any ? h('div', { class: 'ptot' }, h('b', {}, fmt1(cv.tot)), h('span', { class: 'pbar' }, h('i', { style: 'width:' + Math.min(100, Math.round(cv.tot / (m || 1) * 100)) + '%' }))) : ''); t.hyp.replaceChildren(...[votoEl(cv.hyp), (cv.hyp !== null && cv.fin === null && !(valOf(vid, st.id) || {}).assente) ? h('button', { type: 'button', class: 'acc', title: 'Usa ' + fmt1(cv.hyp) + ' come voto finale', onclick: () => { const x = ensure(st.id); x.final = Math.round(cv.hyp * 4) / 4; x.updated = NOW(); save(); route(); } }, '→ finale') : null].filter(Boolean));
      if (typeof root !== 'undefined' && root._df) setTimeout(root._df, 0);
      const tr = t.tot.parentElement; // in rosso i campi ancora da compilare (punti e voto finale) per chi è presente
      if (tr) tr.querySelectorAll('input.score, select[aria-label^="Voto finale"]').forEach((el) => el.classList.toggle('vuoto', !tr.classList.contains('abs') && el.value === ''));
    };
    const head = h('tr', {}, h('th', {}, 'Studente'), parts.map((p) => h('th', {}, p.name, h('div', { class: 'note' }, 'max ' + L.num(p.max)))),
      h('th', {}, 'Punti', h('div', { class: 'note' }, '/ ' + L.num(m))), h('th', {}, 'Voto'), h('th', {}, 'Voto finale'));
    const body = studs.map((st) => {
      const val = valOf(vid, st.id) || {}, ass = !!val.assente;
      const tot = h('td', { class: 'tot' }), hyp = h('td', { class: 'hyp' }); refs.set(st.id, { tot, hyp });
      const rec = h('input', { type: 'date', class: 'rec', 'aria-label': 'Data recupero di ' + st.nome, value: val.rec || '',
        onchange: (e) => { const x = ensure(st.id); x.rec = e.target.value; x.updated = NOW(); save(); } });
      const tagBtn = h('button', { type: 'button', class: 'tagc' + (st.tag ? ' on' : ''), title: 'Tocca per cambiare: H → DSA → nessuno (si imposta anche in Classi → Studenti)', onclick: () => { st.tag = st.tag === 'H' ? 'DSA' : st.tag === 'DSA' ? '' : 'H'; st.updated = NOW(); save(); route(); } }, st.tag || '+ H/DSA');
      const presBtn = h('button', { type: 'button', class: 'pres' + (ass ? ' abs' : ''), onclick: () => { const x = ensure(st.id); x.assente = !x.assente; x.updated = NOW(); save(); route(); } }, ass ? 'Assente' : 'Presente');
      const ini = String(st.nome || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
      const nm = h('td', { class: 'nm' }, h('span', { class: 'av' + (ass ? ' abs' : '') }, ini), h('div', { class: 'nmw' }, h('div', { class: 'nmn' }, st.nome, ass && h('span', { class: 'assb' }, '🚫 ASSENTE')), h('div', { class: 'nmc' }, presBtn, st.tag && tagBtn, ass && rec)));
      const pc = parts.map((p) => {
        const inp = h('input', { class: 'score', type: 'number', inputmode: 'decimal', step: '0.25', min: '0', max: String(p.max), 'aria-label': p.name + ' di ' + st.nome });
        if (val.scores && typeof val.scores[p.id] === 'number') inp.value = val.scores[p.id];
        inp.addEventListener('input', () => {
          const raw = inp.value.replace(',', '.'), x = ensure(st.id);
          if (raw === '') delete x.scores[p.id]; else { const n = parseFloat(raw); if (isFinite(n) && n >= 0) x.scores[p.id] = n; }
          inp.classList.toggle('over', typeof x.scores[p.id] === 'number' && x.scores[p.id] > p.max);
          x.updated = NOW(); save(); updateRow(st); renderStats();
        });
        inp.addEventListener('change', () => {
          const x = valOf(vid, st.id);
          if (x && x.scores[p.id] > p.max) { x.scores[p.id] = +p.max; inp.value = p.max; inp.classList.remove('over'); x.updated = NOW(); save(); updateRow(st); renderStats(); }
        });
        return h('td', { 'data-l': p.name + ' (max ' + L.num(p.max) + ')' }, inp);
      });
      const fin = gradeSelect(val.final, (n) => { const x = ensure(st.id); if (n === '') delete x.final; else x.final = n; x.finAuto = false; x.updated = NOW(); save(); updateRow(st); renderStats(); }, 'Voto finale di ' + st.nome);
      refs.get(st.id).fin = fin;
      tot.dataset.l = 'Punti / ' + L.num(m); hyp.dataset.l = 'Voto';
      return h('tr', { class: ass ? 'abs' : '' }, nm, pc, tot, hyp, h('td', { 'data-l': 'Voto finale' }, fin));
    });
    const copy = () => {
      const lines = [['Classe', 'Verifica', 'Studente'].concat(parts.map((p) => p.name), ['Punti', 'Voto ipotetico', 'Voto finale']).join('\t')];
      for (const st of studs) {
        const val = valOf(vid, st.id) || {}, cv = calcVal(v, val), sc = val.scores || {};
        lines.push([lab('classi', v.classe), v.titolo || '', st.nome].concat(parts.map((p) => (typeof sc[p.id] === 'number' ? String(sc[p.id]).replace('.', ',') : '')),
          [cv.any ? String(cv.tot).replace('.', ',') : '', cv.hyp === null ? '' : fmt1(cv.hyp), cv.fin === null ? '' : fmt1(cv.fin)]).join('\t'));
      }
      showText('Risultati della verifica', lines.join('\n'), 'Copia e incolla nel registro o in un foglio di calcolo.');
    };
    const obsUri = () => 'obsidian://new?vault=' + encodeURIComponent('VaultdiRic') + '&file=' + encodeURIComponent('wiki/scuola/' + obsName(v).replace(/\.md$/, '')) + '&overwrite=true&content=' + encodeURIComponent(buildMd(v));
    const filtro = h('div', { class: 'chips cor-f' });
    const root = h('div', { class: 'corp' }, h('p', {}, h('a', { href: '#/scuola/verifiche' }, '← Verifiche')), corChips(v), h('div', { class: 'vhead' }, h('h2', {}, v.titolo || 'Verifica'), h('div', { class: 'vtags' },
        h('span', { class: 'vt' }, matOf(v)), h('span', { class: 'vt' }, perOf(v)), h('span', { class: 'vt' }, '📅 ' + L.fmtDate(v.data)), h('span', { class: 'vt' }, L.num(m) + ' punti')),
        h('p', { class: 'note' }, 'Voto = ' + fmt1(r.min) + ' + punti ÷ ' + L.num(m) + ' × ' + fmt1(r.max - r.min) + ' (da ' + fmt1(r.min) + ' a ' + fmt1(r.max) + '). Si salva da solo.')),
      h('div', { class: 'bar' }, btn('Copia risultati', copy, 'pri'), h('a', { class: 'btn', href: '#/scuola/classe/' + v.classe }, 'Studenti della classe'),
        h('details', { class: 'more' }, h('summary', { class: 'btn' }, '⋯ Altro'), h('div', { class: 'more-l' }, btn('Modifica struttura', () => openForm('verifiche', v), ''), btn('⧉ Duplica verifica', () => duplicaVerifica(v), ''), btn('📝 Scrivi su Obsidian', () => { location.href = obsUri(); }, ''), btn('⬇️ Nota .md', () => deliver(buildMd(v), obsName(v), 'text/markdown'), '')))), statsBox, filtro);

    if (!studs.length) { root.append(h('div', { class: 'empty' }, 'Questa classe non ha ancora studenti: aggiungili da “Studenti della classe”.')); return root; }
    root.append(h('div', { class: 'scroll cor-w' }, h('table', { class: 'g cor' }, h('thead', {}, head), h('tbody', {}, body))));
    const tab = root.querySelector('table.cor');
    const incompleto = (st) => { const val = valOf(vid, st.id) || {}; if (val.assente) return false; const sc = val.scores || {}; return parts.some((p) => typeof sc[p.id] !== 'number') || typeof val.final !== 'number'; };
    const drawFiltro = () => {
      const n = studs.filter(incompleto).length, solo = !!ui.corSolo && n > 0;
      tab.classList.toggle('solo', solo); [...tab.tBodies[0].rows].forEach((tr, i) => { tr.hidden = solo && !incompleto(studs[i]); });
      filtro.replaceChildren(...[h('a', { class: 'chip' + (!solo ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); ui.corSolo = false; drawFiltro(); } }, 'Tutti (' + studs.length + ')'),
        h('a', { class: 'chip' + (solo ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); ui.corSolo = true; drawFiltro(); } }, 'Da completare (' + n + ')'),
        n === 0 && studs.length ? h('span', { class: 'note' }, '✔ Tutto compilato') : null].filter(Boolean));
    };
    root._df = drawFiltro;
    studs.forEach(updateRow); renderStats(); drawFiltro();
    return root;
  }

  /* ---------- Periodi (trimestri), scheda periodo e scheda azienda ---------- */
  const tag = (txt, c) => h('span', { class: 'pill', 'data-c': c || '' }, txt);

  function viewNoteSpese() {
    const list = rows('noteSpese').slice().sort((a, b) => (a.dataNota || '').localeCompare(b.dataNota || '') || String(a.numero || '').localeCompare(String(b.numero || ''), 'it', { numeric: true }));
    const fi = h('input', { type: 'file', accept: '.xlsx', multiple: true, hidden: true });
    const ser = (v) => (typeof v === 'number' && v > 20000 ? L.addDays('1899-12-30', Math.round(v)) : /^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : '');
    fi.addEventListener('change', async () => {
      try {
        if (typeof DecompressionStream === 'undefined') throw new Error('Browser troppo vecchio');
        let add = 0, dup = 0, skip = 0; const files = [...fi.files];
        for (const file of files) {
          const c = await L.xlsxCells(await file.arrayBuffer());
          if (String(c.A3 || '').trim().toLowerCase() === 'n' && /operatore/i.test(c.B3 || '')) {
            // file singolo: nota spese ispettori (modello EcoGruppo) -> una riga del resoconto
            const m = /(\d{1,3})\D+(20\d\d)/.exec(file.name); let numero = m ? m[1].padStart(2, '0') : '', anno = m ? m[2] : '';
            const dts = [], tot = { km: 0, aut: 0, isp: 0 }; let nIsp = 0;
            for (let n = 5; n <= 26; n++) {
              if (c['B' + n] == null && c['D' + n] == null) continue;
              const km = +c['G' + n] || 0, ex = +c['H' + n] || 0, al = +c['K' + n] || 0, mv = c['M' + n];
              const k = L.notaCalc({ km, kmExtra: ex, altre: al, complessita: c['L' + n], importo: typeof mv === 'number' ? mv : undefined });
              tot.km += k.speseKm; tot.aut += al; tot.isp += k.compenso || 0; nIsp++; const d = ser(c['D' + n]); if (d) dts.push(d);
            }
            dts.sort(); if (!nIsp) { skip++; continue; }
            if (!anno) anno = (dts[dts.length - 1] || L.today()).slice(0, 4);
            if (!numero) { numero = String(prompt('Numero progressivo della nota spese del file «' + file.name + '» (anno ' + anno + ')', '') || '').trim().padStart(2, '0'); if (!/^\d+$/.test(numero.replace(/^0+/, '') || '0') || numero === '00') { skip++; continue; } }
            const dn = dts[dts.length - 1] || (anno + '-01-01');
            if (rows('noteSpese').some((x) => parseInt(x.numero, 10) === parseInt(numero, 10) && String(x.dataNota || '').slice(0, 4) === anno)) { dup++; continue; }
            rows('noteSpese').push({ id: uid(), numero, dataNota: dn, rimborsoKm: r2(tot.km), autostrada: r2(tot.aut), ispezioni: r2(tot.isp), note: 'Importata dal file ' + file.name + ' (' + nIsp + ' ispezioni, ' + (c.I2 || '') + '). La data nota è l’ultima ispezione: correggila con la data di invio.', updated: NOW() }); add++;
            continue;
          }
          const col = {};
          Object.keys(c).filter((k) => /^[A-Z]+1$/.test(k)).forEach((k) => { col[String(c[k]).trim().toLowerCase()] = k.replace(/\d/g, ''); });
          const NK = ['nota spese', 'n.', 'n', 'n°', 'numero', 'num.', 'nr.', 'n. nota spese']; const nk = NK.find((k) => col[k]); if (nk) col['nota spese'] = col[nk];
          if (!col['nota spese'] || !col['data nota spese']) throw new Error('Non riconosco il file «' + file.name + '»: non è né il foglio riassuntivo (con «N.» e «Data Nota Spese») né una nota spese ispettori');
          const bk = ['bollo', 'colonna 2'].find((k) => col[k]), ek2 = col['epap'] || col['epap 4%'];
          const nrows = [...new Set(Object.keys(c).map((k) => +k.replace(/\D/g, '')))].filter((n) => n > 1).sort((a, b) => a - b);
          const v = (n, name) => (col[name] ? c[col[name] + n] : undefined), num = (x) => (typeof x === 'number' ? r2(x) : undefined);
          for (const n of nrows) {
            const raw = v(n, 'nota spese'), numero = raw == null ? '' : typeof raw === 'number' ? String(Math.round(raw)).padStart(2, '0') : String(raw).trim(), dn = ser(v(n, 'data nota spese'));
            if (!numero || !dn) continue;
            const yr = dn.slice(0, 4), same = (x) => parseInt(x.numero, 10) === parseInt(numero, 10) && String(x.dataNota || '').slice(0, 4) === yr;
            if (rows('noteSpese').some(same)) { dup++; continue; }
            const rec = { id: uid(), numero, dataNota: dn, rimborsoKm: num(v(n, 'rimborso km')), autostrada: num(v(n, 'autostrada')), ispezioni: num(v(n, 'ispezioni')), fatturaData: ser(v(n, 'fattura emessa')), pagamentoData: ser(v(n, 'data pagamento')), updated: NOW() };
            const bo = bk ? c[col[bk] + n] : undefined, ep = ek2 ? c[ek2 + n] : undefined, tt = nsCalc(rec).tot;
            if (typeof bo === 'number' && bo !== 2 && tt > 0) rec.bollo = r2(bo);
            if (typeof ep === 'number' && ep === 0 && tt > 0) rec.noEpap = true;
            rows('noteSpese').push(rec); add++;
          }
        }
        fi.value = ''; save(); route(); toast(add + ' note importate' + (dup ? ' (' + dup + ' già presenti)' : '') + (skip ? ' · ' + skip + ' file saltati' : ''));
      } catch (e) { toast('Errore: ' + e.message); }
    });
    const root = h('div', {}, h('div', { class: 'bar' }, btn('+ Nuova nota spese', () => openForm('noteSpese', null, { numero: String(list.length + 1).padStart(2, '0') }), 'pri'), btn('📥 Importa dal foglio Excel', () => fi.click(), ''), fi, (list.some((r) => !r.fatturaData) ? btn('🧾 Crea XML per Aruba (' + list.filter((r) => !r.fatturaData).length + ')', () => feGenera(list.filter((r) => !r.fatturaData)), 'pri') : null)));
    if (!list.length) { root.append(h('div', { class: 'empty' }, 'Nessuna nota spese. Aggiungila con «+ Nuova nota spese» oppure importa il tuo foglio «Conteggio Note Spese» (.xlsx).')); return root; }
    const T = { rimb: 0, km: 0, aut: 0, isp: 0, tot: 0, epap: 0, bollo: 0, fatt: 0 }, dafatt = list.filter((r) => !r.fatturaData), attesa = list.filter((r) => r.fatturaData && !r.pagamentoData), soll = attesa.filter((r) => nsStato(r).k === 'late');
    root.append(tiles([['Da fatturare', dafatt.length + ' · ' + L.eur(r2(dafatt.reduce((t, r) => t + nsCalc(r).tot, 0))), dafatt.length > 0], ['In attesa di pagamento', L.eur(r2(attesa.reduce((t, r) => t + nsCalc(r).totFatt, 0)))], ['Da sollecitare', soll.length, soll.length > 0], ['Incassato', L.eur(r2(list.filter((r) => r.pagamentoData).reduce((t, r) => t + nsCalc(r).totFatt, 0)))]]));
    if (dafatt.length) root.append(h('div', { class: 'ns-alert', role: 'alert' }, h('span', {}, '🧾 ' + (dafatt.length === 1 ? '1 nota spese' : dafatt.length + ' note spese') + ' da fatturare su Aruba: ' + L.eur(r2(dafatt.reduce((t, r) => t + nsCalc(r).totFatt, 0))) + ' (n. ' + dafatt.map((r) => r.numero || '?').join(', ') + ')'),
      h('a', { class: 'btn pri', href: 'https://fatturazioneelettronica.aruba.it/', target: '_blank', rel: 'noopener' }, 'Apri Aruba')));
    const HEADS = ['Data nota spese', 'Invio nota spese', 'N.', 'Rimborso km', 'Autostrada', 'Totale rimborso', 'Ispezioni', 'Totale', 'Fattura emessa', '60 gg', 'Data pagamento', 'EPAP 4%', 'Bollo', 'Totale fattura', 'Stato', ''];
    const ch = (r, k) => (v) => { if (v === '' || v == null) delete r[k]; else r[k] = v; r.updated = NOW(); save(); route(); };
    const dIn = (r, k, lab) => { const el = h('input', { type: 'date', 'aria-label': lab, value: r[k] || '', onchange: (e) => ch(r, k)(e.target.value) }); return el; };
    const mIn = (r, k, lab) => decIn(() => r[k], ch(r, k), lab, 'score', true);
    const body = list.map((r) => {
      const k = nsCalc(r), st = nsStato(r); T.km += +r.rimborsoKm || 0; T.aut += +r.autostrada || 0; T.rimb += k.rimb; T.isp += +r.ispezioni || 0; T.tot += k.tot; T.epap += k.epap; T.bollo += k.bollo; T.fatt += k.totFatt;
      const money = (x, b) => h('td', { class: 'r' + (b ? ' tot' : '') }, x ? (b ? h('b', {}, L.eur(+x)) : L.eur(+x)) : '');
      const sol = r.fatturaData && !r.pagamentoData && st.k === 'late';
      const tr = h('tr', { class: 'nsr ns-r-' + st.k },
        h('td', {}, dIn(r, 'dataNota', 'Data nota spese')), h('td', { class: 'inv' }, !r.fatturaData && r.dataNota ? L.diffDays(r.dataNota, L.today()) + ' giorni trascorsi' : ''),
        h('td', { class: 'c' }, h('a', { href: '#', title: 'Apri la scheda completa', onclick: (e) => { e.preventDefault(); openForm('noteSpese', r); } }, r.numero || '—')),
        h('td', {}, mIn(r, 'rimborsoKm', 'Rimborso km')), h('td', {}, mIn(r, 'autostrada', 'Autostrada')), money(k.rimb), h('td', {}, mIn(r, 'ispezioni', 'Ispezioni')), money(k.tot, 1),
        h('td', {}, dIn(r, 'fatturaData', 'Fattura emessa')), h('td', { class: 'gg' }, r.fatturaData && !r.pagamentoData ? h('b', { class: 'ns-' + st.k }, st.t) : ''), h('td', {}, dIn(r, 'pagamentoData', 'Data pagamento'), r.fatturaData && !r.pagamentoData ? h('div', { class: 'ns-' + st.k, style: 'font-size:.8em;margin-top:2px' }, (st.k === 'late' ? '⚠️ scaduta il ' : 'Attesa entro il ') + L.fmtDate(L.addDays(r.fatturaData, 60)) + (st.k === 'late' ? ' · sollecita' : '')) : ''),
        money(k.epap), money(k.bollo), money(k.totFatt, 1), h('td', {}, h('span', { class: 'ns-' + st.k }, st.k === 'ok' ? '✓ Pagata' : st.k === 'todo' ? 'Da fatturare' : st.k === 'late' ? '⚠️ Sollecitare' : r.fatturaData ? 'In attesa' : '')),
        h('td', { class: 'xx' }, !r.fatturaData ? btn('✅ Inviata', () => { r.fatturaData = L.today(); feNumero(r, feCfg(), L.today().slice(0, 4)); r.updated = NOW(); save(); route(); toast('Fattura segnata come inviata: i 60 giorni scadono il ' + L.fmtDate(L.addDays(r.fatturaData, 60))); }, 'sm') : null, btn('Dati', () => feDati(r), 'sm'), btn('XML', () => feGenera([r]), 'sm'), delBtn('noteSpese', r, 'Eliminare la nota spese ' + (r.numero || '') + '? Non si può annullare.')));
      [...tr.children].forEach((td, i) => { td.dataset.l = HEADS[i]; });
      return tr;
    });
    const sg = (x) => h('td', { class: 'r tot' }, h('b', {}, L.eur(r2(x))));
    const foot = h('tr', { class: 'nsf' }, h('td', { class: 'sg' }, 'TOTALI'), h('td'), h('td'), ...[T.km, T.aut, T.rimb, T.isp, T.tot].map(sg), h('td'), h('td'), h('td'), ...[T.epap, T.bollo, T.fatt].map(sg), h('td'), h('td'));
    [...foot.children].forEach((td, i) => { td.dataset.l = HEADS[i]; });
    root.append(h('div', { class: 'scroll' }, h('table', { class: 'g tp ns' },
      h('thead', {}, h('tr', {}, HEADS.map((x) => h('th', {}, x)))), h('tbody', {}, body), h('tfoot', {}, foot))));
    return root;
  }

  function viewDipartimento() {
    const all = rows('riunioni'), oggi = L.today();
    const key = (r) => (r.data || '') + ' ' + (r.ora || '');
    const prox = all.filter((r) => r.stato !== 'Svolta' && (r.data || '9') >= oggi).sort((a, b) => key(a).localeCompare(key(b)));
    const pass = all.filter((r) => !prox.includes(r)).sort((a, b) => key(b).localeCompare(key(a)));
    const verbale = (r) => {
      const v = r.verbale && rows('verbali').find((x) => x.id === r.verbale);
      if (v) { location.hash = '#/scuola/verbale/' + v.id; route(); return; }
      newVerbale('Dipartimento Scienze Agrarie', '', r.data, r.ora, '', (nv) => { r.verbale = nv.id; r.stato = 'Svolta'; r.updated = NOW(); });
    };
    const card = (r) => {
      const v = r.verbale && rows('verbali').find((x) => x.id === r.verbale);
      const pts = (r.odg || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const gg = r.data ? L.diffDays(r.data, oggi) : null;
      return h('div', { class: 'row', tabindex: '0', onclick: () => openForm('riunioni', r) },
        h('span', { class: 't' }, (r.data ? L.fmtDate(r.data) : 'Senza data') + (r.ora ? ' · ' + r.ora : '') + (r.luogo ? ' · ' + r.luogo : ''),
          pts.length ? h('div', { class: 'note' }, pts.length + (pts.length === 1 ? ' punto: ' : ' punti: ') + pts.slice(0, 3).join(' · ') + (pts.length > 3 ? '…' : '')) : null,
          r.decisioni ? h('div', { class: 'note' }, '✔ ' + r.decisioni.split('\n')[0]) : null),
        h('span', { class: 'tag' }, r.stato === 'Svolta' ? 'Svolta' : (gg != null && gg <= 0 ? (gg === 0 ? 'Oggi' : 'tra ' + (-gg) + ' gg') : 'Programmata')),
        r.link ? h('a', { href: r.link, target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, '🔗') : null,
        h('button', { type: 'button', class: 'gz', title: v ? 'Apri verbale' : 'Crea verbale', onclick: (e) => { e.stopPropagation(); verbale(r); } }, v ? '📄 Verbale' : '📝 Verbale'));
    };
    const sec = (t, a, vuoto) => h('div', {}, h('h3', {}, t), h('div', { class: 'inc-l' }, a.length ? a.map(card) : [h('div', { class: 'empty' }, vuoto)]));
    return h('div', {}, h('div', { class: 'bar' }, btn('+ Nuova riunione', () => openForm('riunioni', null), 'pri'), btn('+ Verbale Dipartimento', () => newVerbale('Dipartimento Scienze Agrarie'), '')),
      h('p', { class: 'note' }, 'Dipartimento di Scienze Agrarie: tocca 📝 per creare il verbale della riunione (data, ora e luogo vengono copiati).'),
      sec('Prossime riunioni', prox, 'Nessuna riunione in programma.'), sec('Riunioni passate', pass, 'Nessuna riunione registrata.'));
  }

  // Appunti pubblicati sul sito: pagine statiche in appunti/ elencate in appunti/index.json (sola lettura, valgono su tutti i dispositivi)
  const APPUNTI_SITO = { list: null };
  const VER_K = 'gestionale-verifica-appunti'; // argomenti scelti per la verifica (salvati su questo dispositivo; le pagine di appunti scrivono la stessa chiave)
  const verLoad = () => { try { return JSON.parse(localStorage.getItem(VER_K)) || {}; } catch (e) { return {}; } };
  const verSave = (o) => { try { localStorage.setItem(VER_K, JSON.stringify(o)); } catch (e) { /* storage non disponibile */ } };
  const META_K = 'gestionale-appunti-meta'; // data e nota delle pagine pubblicate (stessa chiave usata dentro le pagine)
  const metaLoad = () => { try { return JSON.parse(localStorage.getItem(META_K)) || {}; } catch (e) { return {}; } };
  const pageKey = (link) => (link || '').split('/').pop().replace(/\.html$/, '');
  function viewDiario() {
    const all = rows('diario').slice().sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.updated || '').localeCompare(a.updated || ''));
    const fig = rows('figlie').slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'it'));
    const nz = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const cats = [...new Set(all.map((r) => (r.categoria || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
    const list = h('div', {});
    const draw = () => {
      const fl = ui.dgf || '', ct = ui.dgc || '', q = nz(ui.dgq);
      const sh = all.filter((r) => (!fl || (fl === '_t' ? !r.figlia : r.figlia === fl)) && (!ct || (r.categoria || '') === ct) && (!q || nz([r.titolo, r.testo, r.categoria].join(' ')).includes(q)));
      const mesi = new Map();
      for (const r of sh) { const k = (r.data || '').slice(0, 7) || 'senza data'; if (!mesi.has(k)) mesi.set(k, []); mesi.get(k).push(r); }
      const nomeMese = (k) => /^\d{4}-\d\d$/.test(k) ? new Date(k + '-15').toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }) : k;
      const i = [...mesi.keys()];
      list.replaceChildren(...(sh.length ? i.map((k, n) => h('details', { class: 'inc-c', open: n < 2 ? '' : null }, h('summary', {}, h('b', {}, nomeMese(k)), h('span', { class: 'note' }, ' · ' + mesi.get(k).length + (mesi.get(k).some((r) => +r.speseTot) ? ' · spese ' + L.eur(sum(mesi.get(k), 'speseTot')) : ''))),
        h('div', { class: 'inc-l' }, mesi.get(k).map((r) => h('div', { class: 'row', tabindex: '0', onclick: () => openForm('diario', r), onkeydown: (e) => { if (e.key === 'Enter') openForm('diario', r); } },
          h('span', { class: 't' }, (r.titolo || r.categoria || 'Annotazione'), h('div', { class: 'note' }, [r.data ? L.fmtDate(r.data) : '', r.categoria && r.titolo ? r.categoria : ''].filter(Boolean).join(' · ')),
            r.testo ? h('div', { class: 'note' }, r.testo.length > 160 ? r.testo.slice(0, 160) + '…' : r.testo) : null,
            Array.isArray(r.spese) && r.spese.length ? h('div', { class: 'note' }, '💶 ' + r.spese.map((x) => (x.t || 'spesa') + ' ' + L.eur(x.v)).join(' · ') + ' = ', h('b', {}, L.eur(r.speseTot))) : null),
          h('span', { class: 'tag' }, r.figlia ? lab('figlie', r.figlia) : 'Entrambe')))))) : [h('div', { class: 'empty' }, all.length ? 'Nessuna annotazione con questi filtri.' : 'Il diario è vuoto: tocca “+ Nuova annotazione”.')]));
    };
    const chip = (k, cur, set, l) => h('a', { class: 'chip' + (cur === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); set(k); route(); } }, l);
    const search = h('input', { type: 'search', class: 'az-q', placeholder: 'Cerca nel diario…', value: ui.dgq || '', oninput: (e) => { ui.dgq = e.target.value; draw(); } });
    const root = h('div', {}, h('div', { class: 'bar' }, btn('+ Nuova annotazione', () => openForm('diario', null, { figlia: fig.some((f) => f.id === ui.dgf) ? ui.dgf : undefined }), 'pri'), !fig.length ? btn('+ Aggiungi figlia', () => openForm('figlie', null), '') : null),
      fig.length ? h('div', { class: 'chips' }, chip('', ui.dgf || '', (v) => { ui.dgf = v; }, 'Tutte le note'), fig.map((f) => chip(f.id, ui.dgf || '', (v) => { ui.dgf = v; }, f.nome)), chip('_t', ui.dgf || '', (v) => { ui.dgf = v; }, 'Entrambe')) : h('p', { class: 'note' }, 'Aggiungi prima le figlie (scheda “Figlie”) per segnare a chi si riferisce ogni annotazione.'),
      cats.length ? h('div', { class: 'chips' }, chip('', ui.dgc || '', (v) => { ui.dgc = v; }, 'Ogni categoria'), cats.map((c) => chip(c, ui.dgc || '', (v) => { ui.dgc = v; }, c))) : null,
      search, list, h('p', { class: 'note' }, synced('diario') ? (getSession() ? '☁️ Il diario si sincronizza con i tuoi altri dispositivi (stesso accesso).' : '☁️ Il diario si sincronizza tra i dispositivi: tocca “Accedi” in alto con lo stesso account su ognuno.') : '🔒 Il diario resta solo su questo dispositivo.'));
    draw(); return root;
  }

  function viewAppunti() {
    if (!APPUNTI_SITO.list && !APPUNTI_SITO.busy) {
      APPUNTI_SITO.busy = true;
      fetch('appunti/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => []).then((j) => { APPUNTI_SITO.list = Array.isArray(j) ? j : []; if (/#\/scuola\/appunti/.test(location.hash)) route(); });
    }
    const classeNome = (c) => rows('classi').find((x) => normCl(x.nome) === normCl(c));
    const meta = metaLoad();
    const sito = (APPUNTI_SITO.list || []).map((p, i) => ({ id: 'sito' + i, titolo: p.titolo, argomento: p.argomento, materia: p.materia, tipo: p.tipo, data: (meta[pageKey(p.link)] || {}).data || p.data, link: p.link, agg: p.aggiornato ? 'v' + (p.rev || 1) + ' · agg. ' + p.aggiornato.slice(8, 10) + '/' + p.aggiornato.slice(5, 7) + ' ' + p.aggiornato.slice(11) : '', nota: (meta[pageKey(p.link)] || {}).nota, note: p.note, classe: (classeNome(p.classe) || {}).id, classeTxt: p.classe, sito: true }));
    const all = rows('appunti').concat(sito).sort((a, b) => (b.data || '').localeCompare(a.data || ''));
    const g = ui.apg || 'classe', nz = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const classeOf = (r) => (r.classe && lab('classi', r.classe)) || r.classeTxt || 'Senza classe', matOf = (r) => (r.materia || '').trim() || 'Senza materia';
    const list = h('div', {});
    const verPanel = () => {
      const pages = (APPUNTI_SITO.list || []).filter((p) => (p.sezioni || []).length), key = (p) => (p.link || '').split('/').pop().replace(/\.html$/, '');
      if (!pages.length) return null;
      const tot = () => Object.values(verLoad()).reduce((n, a) => n + a.length, 0), sum = h('b', {});
      const upd = () => { const t = tot(); sum.textContent = '🎯 Argomenti per la verifica: ' + (t ? t + ' scelti' : 'nessuno scelto'); };
      upd();
      return h('details', { class: 'inc-c', open: tot() ? '' : null }, h('summary', {}, sum),
        h('p', { class: 'note' }, 'Spunta gli argomenti che userai per la verifica (si possono spuntare anche dentro la pagina degli appunti).'),
        ...pages.map((p) => h('div', {}, h('div', { class: 'note' }, p.titolo + (p.classe ? ' · ' + p.classe : '')),
          ...p.sezioni.map((x) => { const c = h('input', { type: 'checkbox' }); c.checked = (verLoad()[key(p)] || []).includes(x.id);
            c.onchange = () => { const st = verLoad(), a = (st[key(p)] || []).filter((i) => i !== x.id); if (c.checked) a.push(x.id); if (a.length) st[key(p)] = a; else delete st[key(p)]; verSave(st); upd(); draw(); };
            return h('label', { class: 'row', style: 'cursor:pointer' }, c, h('span', { class: 't' }, ' ' + x.titolo), h('a', { href: p.link + '#' + x.id, target: '_blank', rel: 'noopener' }, '📖')); }))));
    };
    const verN = (r) => (r.sito && r.link ? (verLoad()[r.link.split('/').pop().replace(/\.html$/, '')] || []).length : 0);
    const editSito = (r) => {
      const dlg = document.getElementById('dlg'); dlg.replaceChildren();
      const k = pageKey(r.link), m = metaLoad()[k] || {}, d = h('input', { type: 'date', name: 'data' }), t = h('textarea', { name: 'nota', rows: '5' });
      d.value = m.data || r.data || ''; t.value = m.nota || '';
      dlg.append(h('form', { class: 'dlg-in', method: 'dialog' }, h('h2', {}, 'Data e nota: ' + (r.titolo || 'Appunti')),
        h('label', {}, 'Data', d), h('label', {}, 'Nota', t),
        h('div', { class: 'bar' }, btn('Salva', () => { const all2 = metaLoad(); all2[k] = { data: d.value, nota: t.value.trim() }; try { localStorage.setItem(META_K, JSON.stringify(all2)); } catch (e) { /* storage non disponibile */ } dlg.close(); route(); }, 'pri'), btn('Annulla', () => dlg.close()))));
      dlg.showModal();
    };
    const open = (r) => { if (r.link) window.open(r.link, '_blank', 'noopener'); else openForm('appunti', r); };
    const rowOf = (r) => h('div', { class: 'row', tabindex: '0', onclick: () => open(r), onkeydown: (e) => { if (e.key === 'Enter') open(r); } },
      h('span', { class: 't' }, r.titolo || r.argomento || 'Appunti', h('div', { class: 'note' }, [r.argomento && r.titolo ? r.argomento : '', g !== 'classe' ? (r.classe || r.classeTxt ? classeOf(r) : '') : '', g !== 'materia' ? r.materia : '', r.tipo, r.data ? L.fmtDate(r.data) : '', r.agg ? '🔄 ' + r.agg : '', verN(r) ? '🎯 ' + verN(r) + ' per la verifica' : ''].filter(Boolean).join(' · ')), r.sito && r.nota ? h('div', { class: 'note' }, '📝 ' + r.nota) : null),
      r.link ? h('a', { href: r.link, target: '_blank', rel: 'noopener', onclick: (e) => e.stopPropagation() }, '📖 Apri') : h('span', { class: 'tag' }, 'senza link'),
      r.sito ? h('button', { type: 'button', class: 'gz', title: 'Data e nota (pagina pubblicata 🌐)', onclick: (e) => { e.stopPropagation(); editSito(r); } }, '✏️') : h('button', { type: 'button', class: 'gz', title: 'Modifica', onclick: (e) => { e.stopPropagation(); openForm('appunti', r); } }, '✏️'));
    const draw = () => {
      const q = nz(ui.apq).split(/\s+/).filter(Boolean), items = all.filter((r) => q.every((t) => nz([r.titolo, r.argomento, r.materia, r.tipo, r.note, r.nota, r.classe || r.classeTxt ? classeOf(r) : ''].join(' ')).includes(t)));
      let out;
      if (g === 'recenti') out = [h('div', { class: 'inc-l' }, items.map(rowOf))];
      else { const m = new Map(); items.forEach((r) => { const k = g === 'materia' ? matOf(r) : classeOf(r); (m.has(k) ? m.get(k) : m.set(k, []).get(k)).push(r); });
        out = [...m.entries()].sort((x, y) => (/^Senza /.test(x[0]) ? 1 : 0) - (/^Senza /.test(y[0]) ? 1 : 0) || x[0].localeCompare(y[0], 'it', { numeric: true })).map(([k, arr]) => h('details', { class: 'inc-c', open: '' }, h('summary', {}, h('span', { class: 't' }, k, h('span', { class: 'az-n' }, arr.length))), h('div', { class: 'inc-l' }, arr.map(rowOf)))); }
      list.replaceChildren(h('p', { class: 'note' }, items.length + ' pagine' + (q.length ? ' trovate' : '')), ...(out.length ? out : [h('div', { class: 'empty' }, 'Nessuna pagina di appunti.')]));
    };
    draw();
    return h('div', {}, h('div', { class: 'bar' }, btn('+ Nuova pagina di appunti', () => openForm('appunti', null), 'pri')),
      h('div', { class: 'chips' }, h('span', { class: 'note' }, 'Raggruppa per:'), [['classe', 'Classe'], ['materia', 'Materia'], ['recenti', 'Più recenti']].map(([k, l]) => h('a', { class: 'chip' + (g === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); ui.apg = k; route(); } }, l))),
      verPanel(),
      h('input', { type: 'search', class: 'az-q', placeholder: 'Cerca negli appunti…', value: ui.apq || '', 'aria-label': 'Cerca appunti', oninput: (e) => { ui.apq = e.target.value; draw(); } }), list);
  }

  const delRec = (ek, r, msg) => { if (!confirm(msg)) return; if (ENT[ek].onDelete) ENT[ek].onDelete(r); tombstone(ek, r.id); db.data[ek] = rows(ek).filter((x) => x.id !== r.id); save(); route(); toast('Eliminato'); };
  const delBtn = (ek, r, msg) => h('button', { type: 'button', class: 'rowdel', title: 'Elimina', 'aria-label': 'Elimina', onclick: (e) => { e.stopPropagation(); delRec(ek, r, msg); } }, '🗑️');
  // nota spese di un periodo -> riga del resoconto (creata o aggiornata al download)
  const notaOf = (p) => { const n = parseInt(p.notaNum, 10), yr = String((p.chiusura || p.avvio || L.today()).slice(0, 4)); return rows('noteSpese').find((x) => x.periodo === p.id) || (n >= 1 ? rows('noteSpese').find((x) => parseInt(x.numero, 10) === n && String(x.dataNota || '').slice(0, 4) === yr) : null) || null; };
  const notaRecord = (p, st) => {
    const n = parseInt(p.notaNum, 10); if (!(n >= 1)) return;
    const yr = String((p.chiusura || p.avvio || L.today()).slice(0, 4));
    let r = rows('noteSpese').find((x) => x.periodo === p.id) || rows('noteSpese').find((x) => parseInt(x.numero, 10) === n && String(x.dataNota || '').slice(0, 4) === yr);
    const vals = { rimborsoKm: st.rimb, autostrada: st.aut, ispezioni: st.imp };
    if (!r) { rows('noteSpese').push({ id: uid(), numero: String(n).padStart(2, '0'), dataNota: L.today(), periodo: p.id, ...vals, updated: NOW() }); return; }
    if (!r.periodo) r.periodo = p.id;
    if (!r.fatturaData) { Object.assign(r, vals); r.updated = NOW(); }
  };

  function viewPeriodi() {
    const list = rows('periodi').slice().sort((a, b) => (a.avvio || '').localeCompare(b.avvio || ''));
    const q = curQuarter();
    const root = h('div', {}, h('div', { class: 'bar' },
      btn('+ Nuovo periodo', () => openForm('periodi', null, { anno: q.y, avvio: L.quarterStart(q), chiusura: L.quarterEnd(q) }), 'pri'),
      btn('📥 Importa Modello 22', () => openImport22(null), '')));
    if (!list.length) { root.append(h('div', { class: 'empty' }, 'Nessun periodo. Carica il Modello 22 del trimestre oppure crea un periodo.')); return root; }
    const T = { tot: 0, imp: 0, somma: 0, p20: 0 };
    const body = list.map((p, i) => {
      const st = periodoStats(p); T.tot += st.tot; T.imp += st.imp; T.somma += st.somma; T.p20 += st.p20;
      return h('tr', { class: 'clk', tabindex: '0', onclick: () => { location.hash = '#/ispezioni/periodo/' + p.id; } },
        h('td', {}, i + 1), h('td', {}, p.anno), h('td', {}, L.fmtDate(p.avvio)), h('td', {}, L.fmtDate(p.chiusura)), h('td', { class: 'r' }, L.eur(st.tot)), h('td', { class: 'r' }, L.eur(st.imp)), h('td', { class: 'r' }, L.eur(st.somma)), h('td', { class: 'r' }, L.eur(st.p20)), h('td', {}, delBtn('periodi', p, 'Eliminare il periodo ' + L.fmtDate(p.avvio) + ' – ' + L.fmtDate(p.chiusura) + ' con le sue ' + st.n + ' ispezioni e il piano? Non si può annullare.')));
    });
    root.append(h('div', { class: 'scroll' }, h('table', { class: 'g' },
      h('thead', {}, h('tr', {}, ['', 'Anno lavorativo', 'Avvio trimestre', 'Chiusura trimestre', 'Totale', 'Totale ispezioni', 'Totale rimborso', '20%', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, body), h('tfoot', {}, h('tr', {}, h('td', { colspan: 4 }, 'Σ'), h('td', { class: 'r' }, L.eur(r2(T.tot))), h('td', { class: 'r' }, L.eur(r2(T.imp))), h('td', { class: 'r' }, L.eur(r2(T.somma))), h('td', { class: 'r' }, L.eur(r2(T.p20))), h('td'))))));
    return root;
  }

  function viewPeriodo(id) {
    const p = byId('periodi', id);
    if (!p) return h('div', { class: 'empty' }, 'Periodo non trovato.');
    const T = ENT.periodi.title(p), qEnd = p.chiusura || L.today();
    const ids = new Set(rows('piano').filter((r) => r.periodo === id).map((r) => r.azienda).concat(rows('ispezioni').filter((r) => inPer(r, p) && r.azienda).map((r) => r.azienda)));
    const list = [...ids].map((a) => byId('aziende', a)).filter(Boolean).sort((a, b) => a.ragione.localeCompare(b.ragione, 'it'));
    const ispOf = (aid) => rows('ispezioni').find((i) => i.azienda === aid && inPer(i, p));
    const pianoOf = (aid) => rows('piano').find((i) => i.azienda === aid && i.periodo === id);
    const setP = (k, v) => { p[k] = v; p.updated = NOW(); save(); };
    const fld = (label, el) => h('div', { class: 'fld' }, h('label', {}, label), el);
    const anno = h('input', { type: 'number', step: '1', value: p.anno || '', onchange: (e) => { setP('anno', +e.target.value || p.anno); } });
    const av = h('input', { type: 'date', value: p.avvio || '', onchange: (e) => { setP('avvio', e.target.value); route(); } });
    const ch = h('input', { type: 'date', value: p.chiusura || '', onchange: (e) => { setP('chiusura', e.target.value); route(); } });
    const lbl = p.avvio && p.chiusura ? L.periodoLabel(p.avvio, p.chiusura) : '';
    const foot = h('tfoot'), boxes = h('div', { class: 'kv' }); const cellsOf = new Map();
    const refresh = () => {
      const st = periodoStats(p);
      foot.replaceChildren(h('tr', {}, h('td', { colspan: 5, class: 'sg' }, 'Σ'), h('td'), h('td', { class: 'r', 'data-l': 'Autostrada €' }, L.eur(st.aut)), h('td', { class: 'r stk', 'data-l': 'Rimborso km · Somma' }, h('div', { class: 'rb' }, L.eur(st.rimb)), h('b', { class: 'sm' }, L.eur(st.somma))), h('td'), h('td', { class: 'r', 'data-l': 'Importo ispezione' }, L.eur(st.imp)), h('td', { class: 'r', 'data-l': 'Totale' }, L.eur(st.tot))));
      const kv = (l, v) => h('div', {}, h('small', {}, l), v);
      const epap = h('input', { type: 'checkbox', 'aria-label': 'Applica EPAP', onchange: (e) => { setP('epap', e.target.checked); refresh(); } }); epap.checked = !!p.epap;
      boxes.replaceChildren(kv('20%', L.eur(st.p20)), kv('EPAP (4%)', h('span', {}, L.eur(st.epap) + ' ', h('label', { class: 'note' }, epap, ' applica'))), kv('Da accantonare', L.eur(st.accant)));
    };
    const upd = (x) => { const c = ispCalc(x), cs = cellsOf.get(x.id); if (!cs) return; cs.rimb.textContent = L.eur(c.rimb); cs.somma.textContent = L.eur(c.somma); cs.imp.value = fmt2(c.imp); cs.tot.textContent = L.eur(c.tot); refresh(); };
    const luogoIn = (x, key, ph) => { const el = h('textarea', { rows: '1', class: 'luogo', 'aria-label': key === 'partenza' ? 'Partenza' : 'Arrivo', placeholder: key === 'partenza' ? 'Partenza' : 'Arrivo',
      onchange: (e) => { x[key] = e.target.value.replace(/\s+/g, ' ').trim(); x.updated = NOW(); save(); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } });
      const fit = () => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; };
      el.value = x[key] || ph; el.addEventListener('input', fit); setTimeout(fit, 0); new ResizeObserver(fit).observe(el); return el; };
    const numIn = (x, key, step) => h('input', { type: 'number', inputmode: 'decimal', step, min: '0', class: 'score', 'aria-label': key, value: x[key] == null || x[key] === '' ? '' : x[key],
      onchange: (e) => { const v = e.target.value.replace(',', '.'); x[key] = v === '' ? '' : Number(v); x.updated = NOW(); save(); upd(x); } });
    const HEADS = ['✓', 'Operatore', 'Organizzazione · Pagamento', 'Data ispezione', 'Partenza → Arrivo', 'Km', 'Autostrada €', 'Rimborso km · Somma', 'Complessità', 'Importo ispezione', 'Totale'];
    const WIDTHS = [3, 10, 12, 12, 14, 10, 8, 8, 8, 8, 7];
    const tbl = h('div', { class: 'scroll tpw' });
    const draw = () => {
      cellsOf.clear();
      /* ordine: per data di ispezione (le più vicine in alto); senza data in fondo; non da ispezionare per ultime */
      const keyD = (a) => { const i = ispOf(a.id); return !i ? '3' : i.data ? '1' + i.data : '2'; };
      const ord = list.slice().sort((a, b) => keyD(a).localeCompare(keyD(b)) || a.ragione.localeCompare(b.ragione, 'it'));
      const trs = ord.map((a) => {
        const x = ispOf(a.id), pr = pianoOf(a.id), note = (pr && pr.note) || (x && x.note) || '', camp = (pr && pr.campionamento) || (x && x.campionamento) || '';
        const cb = h('input', { type: 'checkbox', 'aria-label': 'Da ispezionare: ' + a.ragione }); cb.checked = !!x;
        cb.addEventListener('change', () => {
          const cur = ispOf(a.id);
          if (cb.checked && !cur) {
            const imp = parseFloat(a.importo);
            rows('ispezioni').push(Object.assign({ id: uid(), periodo: id, data: qEnd, azienda: a.id, tipo: (pr && pr.tipo) || L.tipoDaNote(note), norma: 'Reg. UE 848/2018', stato: 'Programmata', pagamento: 'Da registrare', campionamento: camp, note, updated: NOW() }, isFinite(imp) ? { compenso: imp } : {}));
          } else if (!cb.checked && cur) {
            if (cur.stato !== 'Programmata') { cb.checked = true; return toast('Ispezione già svolta: non si toglie dal periodo'); }
            dropWhere('ispezioni', (y) => y.id === cur.id);
          }
          save(); draw(); refresh();
        });
        const name = h('td', { class: 'nm' }, h('a', { href: '#/ispezioni/azienda/' + a.id }, a.ragione), h('div', { class: 'note' }, [a.comune, a.codice].filter(Boolean).join(' · ')));
        if (!x) return h('tr', { class: 'off' }, h('td', {}, cb), name, h('td', { class: 'note', colspan: 10 }, ['Non da ispezionare', pr && pr.tipo && L.tipoDaNote(note) !== 'Annuale' ? pr.tipo : '', note].filter(Boolean).join(' — ')));
        const cs = { rimb: h('div', { class: 'rb' }), somma: h('b', { class: 'sm' }), tot: h('td', { class: 'r tot' }) }; cellsOf.set(x.id, cs);
        const dt = h('input', { type: 'date', value: x.data || '', 'aria-label': 'Data ispezione', onchange: (e) => { x.data = e.target.value || qEnd; x.updated = NOW(); save(); draw(); refresh(); } });
        const comp = h('select', { 'aria-label': 'Complessità', onchange: (e) => { x.complessita = e.target.value; if (L.TARIFFE[x.complessita] != null) x.compenso = L.TARIFFE[x.complessita]; x.updated = NOW(); save(); upd(x); } },
          h('option', { value: '' }, '—'), Object.keys(L.TARIFFE).map((k) => h('option', { value: k }, k))); comp.value = x.complessita || '';
        cs.imp = decIn(() => importoOf(x), (v) => { if (v === '') delete x.compenso; else x.compenso = v; x.updated = NOW(); save(); upd(x); }, 'Importo ispezione', undefined, true);
        const c = ispCalc(x); cs.rimb.textContent = L.eur(c.rimb); cs.somma.textContent = L.eur(c.somma); cs.tot.textContent = L.eur(c.tot);
        return h('tr', {}, h('td', {}, cb), name,
          h('td', { class: 'stk' }, pillSel(fieldOpts('ispezioni', 'stato'), x.stato, (v) => { x.stato = v; x.updated = NOW(); save(); }, 'Organizzazione'), pillSel(fieldOpts('ispezioni', 'pagamento'), x.pagamento || 'Da registrare', (v) => { x.pagamento = v; x.updated = NOW(); save(); }, 'Pagamento')), h('td', {}, dt),
          h('td', { class: 'stk' }, luogoIn(x, 'partenza', partDef()), luogoIn(x, 'destinazione', sedeAz(a))),
          h('td', { class: 'km-c' }, (() => { const kmInp = decIn(() => x.km, (v) => { x.km = v; x.updated = NOW(); save(); upd(x); }, 'Km percorsi'); return [kmInp, mezzoBox(x, () => { kmInp.value = fmt2(x.km); upd(x); }), h('button', { type: 'button', class: 'sug', title: 'Suggerisci km e autostrada dal percorso', 'aria-label': 'Suggerisci km e autostrada', onclick: () => suggerisciPercorso(x, a, () => { draw(); refresh(); }) }, '📍')]; })()), h('td', {}, pedaggiBox((x.altreSpeseVoci = vociOf(x, 'altreSpese', 'altreSpeseVoci')), (t) => { x.altreSpese = t || ''; x.updated = NOW(); save(); upd(x); }, 'Aut.')), h('td', { class: 'r stk' }, cs.rimb, cs.somma), h('td', {}, comp), h('td', {}, cs.imp), cs.tot);
      });
      for (const tr of trs) if (!tr.classList.contains('off')) [...tr.children].forEach((td, k) => { td.dataset.l = HEADS[k]; });
      tbl.replaceChildren(h('table', { class: 'g tp' },
        h('colgroup', {}, WIDTHS.map((w) => h('col', { style: 'width:' + w + '%' }))),
        h('thead', {}, h('tr', {}, HEADS.map((x) => h('th', {}, x)))),
        h('tbody', {}, trs), foot));
    };
    const all = (on) => () => {
      for (const a of list) {
        const x = ispOf(a.id), pr = pianoOf(a.id), imp = parseFloat(a.importo);
        if (on && !x) rows('ispezioni').push(Object.assign({ id: uid(), periodo: id, data: qEnd, azienda: a.id, tipo: (pr && pr.tipo) || 'Annuale', norma: 'Reg. UE 848/2018', stato: 'Programmata', pagamento: 'Da registrare', campionamento: (pr && pr.campionamento) || '', note: (pr && pr.note) || '', updated: NOW() }, isFinite(imp) ? { compenso: imp } : {}));
        if (!on && x && x.stato === 'Programmata') dropWhere('ispezioni', (y) => y.id === x.id);
      }
      save(); draw(); refresh();
    };
    const addAz = () => {
      const dlg = document.getElementById('dlg'); dlg.replaceChildren();
      const cand = rows('aziende').filter((a) => !ids.has(a.id)).sort((a, b) => a.ragione.localeCompare(b.ragione, 'it'));
      const pick = h('select', {}, cand.map((a) => h('option', { value: a.id }, a.ragione + (a.comune ? ' (' + a.comune + ')' : ''))));
      dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, '+ Azienda nel periodo'),
        cand.length ? h('div', { class: 'fld' }, h('label', {}, 'Scegli un’azienda già in archivio'), pick) : h('p', { class: 'note' }, 'Tutte le aziende in archivio sono già nel periodo. Creane una nuova da Aziende.'),
        h('div', { class: 'dlg-btns' }, h('button', { type: 'button', onclick: () => dlg.close() }, 'Chiudi'),
          cand.length && h('button', { type: 'button', class: 'pri', onclick: () => { rows('piano').push({ id: uid(), azienda: pick.value, periodo: id, tipo: 'Annuale', campionamento: '', note: '', updated: NOW() }); save(); dlg.close(); route(); } }, 'Aggiungi'))));
      dlg.showModal();
    };
    const notaRows = () => rows('ispezioni').filter((i) => inPer(i, p) && i.azienda && (i.stato !== 'Programmata' || (+i.km || 0) + (+i.kmExtra || 0) + (+i.altreSpese || 0) > 0)).sort((a, b) => (a.data || '').localeCompare(b.data || '')).map((i) => {
      const a = azOf(i.azienda);
      return { operatore: a.ragione || '', codice: a.codice || '', data: i.data, partenza: i.partenza || partDef(), destinazione: i.destinazione || sedeAz(a), km: i.km, kmExtra: i.kmExtra, altre: i.altreSpese, complessita: i.complessita || '', importo: importoOf(i) };
    });
    const notaFile = (dates) => new Promise((res) => {
      const yr = String((dates[dates.length - 1] || p.chiusura || L.today()).slice(0, 4));
      const nm = (n) => String(n).padStart(2, '0'), clean = (t) => String(t || '').trim().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_-]/gu, '');
      const build = () => (clean(db.settings.nomeIspettore) ? clean(db.settings.nomeIspettore) + '_' : '') + 'Nota_Spese_' + nm(p.notaNum) + '_' + yr + '.xlsx';
      if (p.notaNum && db.settings.nomeIspettore != null) return res(build());
      const usati = rows('periodi').filter((q) => q.id !== p.id && q.notaNum && String((q.chiusura || q.avvio || '').slice(0, 4)) === yr).map((q) => +q.notaNum);
      const dlg = document.getElementById('dlg'); dlg.replaceChildren();
      const nome = h('input', { type: 'text', value: db.settings.nomeIspettore || '', placeholder: 'Nome Cognome' });
      const num = h('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', value: p.notaNum || (usati.length ? Math.max(...usati) + 1 : 1) });
      const ok = () => { const n = parseInt(num.value, 10); if (!(n >= 1)) return toast('Inserisci il numero della nota'); p.notaNum = n; db.settings.nomeIspettore = nome.value.trim(); p.updated = NOW(); save(); dlg.close(); res(build()); };
      dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, 'Nome del file'),
        h('div', { class: 'fld' }, h('label', {}, 'Nome ispettore (per il nome del file)'), nome),
        h('div', { class: 'fld' }, h('label', {}, 'N. nota spese del ' + yr + ' (progressivo, riparte da 1 ogni anno)'), num),
        h('p', { class: 'note' }, 'Si chiederà una volta sola per periodo; poi lo cambi da «Modifica periodo».'),
        h('div', { class: 'dlg-btns' }, h('button', { type: 'button', onclick: () => { dlg.close(); res(null); } }, 'Annulla'), h('button', { type: 'button', class: 'pri', onclick: ok }, 'Scarica'))));
      dlg.showModal(); setTimeout(() => num.select(), 50);
    });
    const download = async () => {
      try {
        const rr = notaRows(); if (!rr.length) return toast('Inserisci i km o segna almeno un\'ispezione come Svolta');
        await loadNotaTemplate();
        const bytes = Uint8Array.from(atob(window.NOTA_TEMPLATE), (c) => c.charCodeAt(0));
        const dates = rr.map((r) => r.data).filter(Boolean).sort();
        const fname = await notaFile(dates); if (!fname) return;
        notaRecord(p, periodoStats(p)); save();
        const out = await L.buildNotaSpese(bytes, { periodo: L.periodoLabel(dates[0], dates[dates.length - 1]), righe: rr });
        const url = URL.createObjectURL(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        const a = h('a', { href: url, download: fname }); document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast(rr.length > 22 ? 'Il modello ha 22 righe: le altre sono escluse' : 'Scaricata: ' + fname);
      } catch (e) { toast('Errore: ' + e.message); }
    };
    const invio = () => { const r = notaOf(p); const inp = h('input', { type: 'date', 'aria-label': 'Nota spese inviata il', value: (r && r.dataNota) || '', onchange: (e) => {
        const rec = notaOf(p) || (notaRecord(p, periodoStats(p)), notaOf(p)); if (!rec) { e.target.value = ''; return toast('Prima scarica la nota spese: così le do il numero progressivo'); }
        if (e.target.value) rec.dataNota = e.target.value; rec.updated = NOW(); save(); route(); toast('Data di invio salvata'); } });
      return h('div', { class: 'ns-invio' }, h('label', {}, '✉️ Nota spese inviata il ', inp), r ? h('span', { class: 'note' }, ' · nota n. ' + (r.numero || '?') + (r.fatturaData ? ' · fatturata' : r.dataNota ? ' · ' + Math.max(0, L.diffDays(r.dataNota, L.today())) + ' giorni trascorsi, da fatturare' : '') + ' ') : h('span', { class: 'note' }, ' · si crea quando scarichi la nota spese '), r ? h('a', { href: '#/ispezioni/noteSpese' }, 'Vai al resoconto →') : null); };
    const root = h('div', {}, h('p', {}, h('a', { href: '#/ispezioni/periodi' }, '← Periodi')), h('h2', {}, '📋 ' + T),
      h('div', { class: 'row3' }, fld('Anno lavorativo', anno), fld('Avvio trimestre', av), fld('Chiusura trimestre', ch)),
      lbl && h('p', { class: 'note' }, 'Ispezioni BIO effettuate nel mese di ' + lbl),
      invio(),
      h('div', { class: 'bar' }, btn('📥 Importa Modello 22', () => openImport22(id), 'pri'), btn('+ Azienda', addAz, ''), btn('Spunta tutte', all(true), ''), btn('Togli tutte', all(false), ''),
        btn('⬇️ Nota spese (Excel)', download, ''), btn('Modifica periodo', () => openForm('periodi', p), '')),
      h('p', { class: 'note' }, 'Il Modello 22 elenca le aziende del trimestre: spunta quelle da ispezionare. Km a ' + L.eur(L.KM_EURO) + '/km; importo dall\'azienda o dalla complessità (Basso 80 · Medio 90 · Alto 110 · Altro combinato 40 · Altro singolo 70). Si salva da solo.'));
    if (!list.length) { root.append(h('div', { class: 'empty' }, 'Nessuna azienda in questo periodo: carica il Modello 22 o aggiungile a mano.')); return root; }
    draw(); refresh();
    root.append(tbl, boxes);
    return root;
  }

  function openAppuntoContatto(a) {
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const oggi = L.today();
    const prox = rows('ispezioni').filter((i) => i.azienda === a.id && i.data && i.data >= oggi).sort((x, y) => x.data.localeCompare(y.data))[0];
    const contatto = [a.telefono && 'cell. ' + a.telefono, a.fisso && 'fisso ' + a.fisso, a.email].filter(Boolean).join(' · ');
    const fld = (l, el) => h('div', { class: 'fld' }, h('label', {}, l), el);
    const cont = h('input', { type: 'text', value: contatto, placeholder: 'telefono, email, referente…' });
    const isp = h('input', { type: 'date', value: prox ? prox.data : '' });
    const quando = h('input', { type: 'date', value: '' });
    const note = h('textarea', { placeholder: 'Note (facoltative)', style: 'min-height:70px' });
    const status = h('p', { class: 'note' }, '');
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, '📞 Appunto: da contattare'), h('p', { class: 'note' }, a.ragione),
      fld('Contatto', cont), fld('Ispezione prevista il', isp), fld('Da contattare entro (facoltativo, crea il promemoria con data)', quando), fld('Note', note), status,
      h('div', { class: 'dlg-btns' }, h('button', { type: 'button', onclick: () => dlg.close() }, 'Annulla'),
        h('button', { type: 'button', class: 'pri', onclick: () => {
          const righe = ['DA CONTATTARE', 'Contatto: ' + (cont.value.trim() || '—'), 'Ispezione prevista il ' + (isp.value ? L.fmtDate(isp.value) : 'xx/xx/xxxx')];
          if (note.value.trim()) righe.push(note.value.trim());
          const rec = { id: uid(), titolo: 'Da contattare: ' + a.ragione + (isp.value ? ' – ispezione prevista ' + L.fmtDate(isp.value) : ''), area: 'Ispezioni', priorita: 'Normale', stato: 'Da fare', azienda: a.id, note: righe.join('\n'), updated: NOW() };
          if (quando.value) rec.data = quando.value;
          rows('promemoria').push(rec); save(); dlg.close(); route(); toast('Appunto creato');
        } }, 'Crea appunto'))));
    dlg.showModal();
  }

  // ispezione Programmata con data = fine periodo: è solo il termine del periodo ispettivo, la data va ancora fissata
  const daFissare = (i) => i.stato === 'Programmata' && (!i.data || (!!i.periodo && (() => { const p = byId('periodi', i.periodo); return !!p && !!p.chiusura && i.data === p.chiusura; })()));
  const entroTxt = (i) => { const p = i.periodo && byId('periodi', i.periodo); return p && p.chiusura ? 'entro ' + L.fmtDate(p.chiusura) : ''; };
  const periodoPerData = (d) => { const ps = rows('periodi').filter((p) => p.avvio && p.chiusura); return (ps.find((p) => d && d >= p.avvio && d <= p.chiusura) || {}).id || ''; };
  async function scaricaNota(rr) {
    try {
      if (!rr.length) return toast('Nessuna ispezione da inserire');
      await loadNotaTemplate();
      const bytes = Uint8Array.from(atob(window.NOTA_TEMPLATE), (c) => c.charCodeAt(0));
      const dates = rr.map((r) => r.data).filter(Boolean).sort();
      const out = await L.buildNotaSpese(bytes, { periodo: L.periodoLabel(dates[0], dates[dates.length - 1]), righe: rr });
      await deliver(out, 'Nota_Spese_' + (dates[0] || '').slice(0, 7) + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      toast(rr.length > 22 ? 'Il modello ha 22 righe: le altre sono escluse' : 'Nota spese pronta');
    } catch (e) { toast('Errore: ' + e.message); }
  }
  // tasti rapidi dell'azienda: "Contattata il…" / "Ispezione fissata il…"
  function openStatoRapido(a, kind) {
    const dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const fissata = kind === 'fissata';
    const prog = rows('ispezioni').filter((i) => i.azienda === a.id && i.stato === 'Programmata').sort((x, y) => (x.data || '').localeCompare(y.data || ''))[0];
    const dt = h('input', { type: 'date', value: fissata ? (prog && prog.data) || '' : L.today() });
    const ora = h('input', { type: 'time', value: (prog && prog.ora) || '' });
    const note = h('textarea', { placeholder: 'Note (facoltative)', style: 'min-height:60px' });
    const fld = (l, el) => h('div', { class: 'fld' }, h('label', {}, l), el);
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, fissata ? '📅 Ispezione fissata' : '✅ Contattata'), h('p', { class: 'note' }, a.ragione),
      fld(fissata ? 'Ispezione fissata il' : 'Contattata il', dt), fissata && fld('Ora (facoltativa)', ora), fld('Note', note),
      h('div', { class: 'dlg-btns' }, h('button', { type: 'button', onclick: () => dlg.close() }, 'Annulla'),
        h('button', { type: 'button', class: 'pri', onclick: () => {
          if (!dt.value) { dt.focus(); return toast('Scegli la data'); }
          const now = NOW();
          if (fissata) {
            const per = rows('periodi').find((p) => p.avvio && p.chiusura && dt.value >= p.avvio && dt.value <= p.chiusura);
            if (prog) { prog.data = dt.value; if (ora.value) prog.ora = ora.value; prog.updated = now; }
            else rows('ispezioni').push({ id: uid(), azienda: a.id, data: dt.value, ora: ora.value || '', tipo: 'Annuale', norma: 'Reg. UE 848/2018', stato: 'Programmata', pagamento: 'Da registrare', periodo: per ? per.id : '', updated: now });
          }
          rows('attivita').push({ id: uid(), azienda: a.id, tipo: fissata ? 'Ispezione fissata' : 'Contattata', data: fissata ? L.today() : dt.value, testo: (fissata ? 'Ispezione fissata per il ' + L.fmtDate(dt.value) + (ora.value ? ' ore ' + ora.value : '') + (note.value.trim() ? ' – ' : '') : '') + note.value.trim(), updated: now });
          for (const p of rows('promemoria')) if (p.azienda === a.id && p.stato !== 'Fatto' && /contattare/i.test(p.titolo || '')) { p.stato = 'Fatto'; p.updated = now; }
          save(); dlg.close(); route(); toast(fissata ? 'Ispezione fissata il ' + L.fmtDate(dt.value) : 'Registrato: contattata il ' + L.fmtDate(dt.value));
        } }, 'Salva'))));
    dlg.showModal();
  }

  /* ---------- Scheda pratica: economia (compenso, acconti, spese, saldo), preventivi, documenti e cartelle cloud ---------- */
  function viewPratica(id) {
    const p = byId('pratiche', id);
    if (!p) return h('div', { class: 'empty' }, 'Pratica non trovata.');
    const T = L.today(), cl = p.cliente && byId('clienti', p.cliente), done = ['Consegnata', 'Chiusa'].includes(p.stato), e = pratEco(p);
    const mine = (ek) => rows(ek).filter((x) => x.pratica === id);
    const PCL = { 'In corso': 'info', 'In attesa': 'warn', Consegnata: 'ok', Chiusa: 'ok' };
    const sec = (title, n, buttons, content) => h('section', { class: 'pr-sec' }, h('div', { class: 'az-h' }, h('h3', {}, title, h('span', { class: 'az-n' }, n)), h('div', { class: 'bar' }, buttons)), content);
    const rowOf = (ek, x, date, main, sub, amount, extra) => h('div', { class: 'row', tabindex: '0', onclick: () => openForm(ek, x), onkeydown: (ev) => { if (ev.key === 'Enter') openForm(ek, x); } },
      h('span', { class: 'date' }, date ? L.fmtDate(date) : '—'), h('span', { class: 't' }, main, sub ? h('div', { class: 'note' }, sub) : null, extra || null), amount != null ? h('b', {}, L.eur(+amount || 0)) : null);
    const byData = (a, b) => (b.data || '').localeCompare(a.data || '');
    const pag = mine('pagamenti').sort(byData), spe = mine('spesePratica').sort(byData), prev = mine('preventivi').sort(byData), doc = mine('documenti');
    const prePag = (tipo, imp) => openForm('pagamenti', null, { pratica: id, tipo, importo: imp > 0 ? imp : undefined });
    const pct = e.dovuto > 0 ? Math.min(100, e.incassato / e.dovuto * 100) : 0;
    const pagList = pag.length ? h('div', {}, pag.map((x) => rowOf('pagamenti', x, x.data, x.tipo || 'Pagamento', [x.metodo, x.nota].filter(Boolean).join(' · '), x.importo))) : h('p', { class: 'note' }, 'Nessun pagamento registrato.');
    const speList = spe.length ? h('div', {}, spe.map((x) => rowOf('spesePratica', x, x.data, x.descrizione || 'Spesa', [x.rimborsabile ? 'da rimborsare dal cliente' : 'a tuo carico', x.nota].filter(Boolean).join(' · '), x.importo))) : h('p', { class: 'note' }, 'Nessuna spesa registrata (bolli, visure, trasferte…).');
    const preList = prev.length ? h('div', {}, prev.map((x) => rowOf('preventivi', x, x.data, (x.numero || 'Preventivo') + '  ', x.nota, x.importo, h('div', { class: 'pr-act' }, tag(x.stato || 'Bozza', { Accettato: 'ok', Inviato: 'info', Rifiutato: 'warn' }[x.stato] || ''),
      x.url && h('a', { class: 'btnlink', href: linkOf(x.url), target: '_blank', rel: 'noopener', onclick: (ev) => ev.stopPropagation() }, '📄 Apri'),
      x.stato === 'Accettato' && +x.importo > 0 && +p.compenso !== +x.importo && btn('Usa come compenso', (ev) => { ev.stopPropagation(); p.compenso = +x.importo; p.updated = NOW(); save(); route(); toast('Compenso aggiornato'); }, 'sm'))))) : h('p', { class: 'note' }, 'Nessun preventivo.');
    const con = mine('contatti').sort(byData), ultimo = con[0];
    const conList = con.length ? h('div', {}, con.map((x) => rowOf('contatti', x, x.data, x.canale || 'Contatto', x.nota, null, x.prossimo ? h('div', { class: 'pr-act' }, tag((x.fatto ? 'ricontatto fatto ' : 'ricontattare il ') + L.fmtDate(x.prossimo), x.fatto ? 'ok' : x.prossimo < T ? 'warn' : 'info'), !x.fatto && btn('✓ Fatto', (ev) => { ev.stopPropagation(); x.fatto = true; x.updated = NOW(); save(); route(); }, 'sm')) : null))) : h('p', { class: 'note' }, 'Nessun contatto registrato. Segna quando hai sentito o scritto al cliente.');
    const docList = doc.length ? h('div', {}, doc.map((x) => h('div', { class: 'row', tabindex: '0', onclick: () => (x.url ? window.open(linkOf(x.url), '_blank', 'noopener') : openForm('documenti', x)) },
      h('span', { class: 'date' }, x.tipo === 'Cartella cloud' ? '📁' : '📄'), h('span', { class: 't' }, x.titolo || x.tipo || 'Documento', h('div', { class: 'note' }, [x.tipo, provider(x.url), x.nota].filter(Boolean).join(' · '))),
      btn('✏️', (ev) => { ev.stopPropagation(); openForm('documenti', x); }, 'sm')))) : h('p', { class: 'note' }, 'Collega la cartella della pratica sul cloud (Drive, iCloud, Dropbox…) e i documenti importanti.');
    const line = (ico, l, v, href) => v ? h('div', { class: 'az-l' }, h('span', { class: 'az-i' }, ico), h('div', {}, h('small', {}, l), href ? h('a', { href: href + v }, v) : h('span', {}, v))) : null;
    const isApi = /apist|apicolt/i.test((p.tipo || '') + ' ' + (p.descrizione || ''));
    const apiSec = () => {
      if (cl && !cl.codApistico && p.apCodice) { cl.codApistico = p.apCodice; cl.updated = NOW(); save(); }
      const den = rows('denunce').filter((x) => x.pratica === id).sort((x, y) => (+x.anno || 0) - (+y.anno || 0)), nonPag = den.filter((x) => !x.pagato);
            const ultimo = den[den.length - 1];
      const tbl = den.length ? h('table', { class: 'g' }, h('thead', {}, h('tr', {}, ['Anno', 'Importo', 'Pagato?', 'Data pagamento', 'Data aggiornamento', 'Note pagamento'].map((c) => h('th', {}, c)))),
        h('tbody', {}, den.map((x) => h('tr', { class: 'clk', tabindex: '0', onclick: () => openForm('denunce', x) },
          h('td', {}, String(x.anno || '')), h('td', {}, L.eur(+x.importo || 0)),
          h('td', {}, h('button', { type: 'button', class: 'apy ' + (x.pagato ? 'si' : 'no'), title: 'Tocca per cambiare', onclick: (ev) => { ev.stopPropagation(); x.pagato = !x.pagato; if (x.pagato && !x.dataPag) x.dataPag = L.today(); x.updated = NOW(); save(); route(); } }, h('i', {}, x.pagato ? '✓' : '✕'), x.pagato ? 'Sì' : 'No')),
          h('td', {}, h('input', { type: 'date', class: 'api-d', value: x.dataPag || '', 'aria-label': 'Data pagamento ' + x.anno, onclick: (ev) => ev.stopPropagation(), onchange: (ev) => { x.dataPag = ev.target.value; x.updated = NOW(); save(); route(); } })),
          h('td', {}, h('div', { class: 'api-dw' }, h('input', { type: 'date', class: 'api-d', value: x.dataAgg || '', 'aria-label': 'Data aggiornamento ' + x.anno, onclick: (ev) => ev.stopPropagation(), onchange: (ev) => { x.dataAgg = ev.target.value; x.updated = NOW(); save(); route(); } }), x.dataAgg ? h('button', { type: 'button', class: 'api-x', title: 'Svuota la data', 'aria-label': 'Svuota la data', onclick: (ev) => { ev.stopPropagation(); x.dataAgg = ''; x.updated = NOW(); save(); route(); } }, '✕') : null)), h('td', {}, x.nota || ''))))) : h('p', { class: 'note' }, 'Nessuna denuncia registrata: usa «+ Nuova denuncia» per aggiungere l’anno.');
      return h('section', { class: 'pr-sec api' }, h('div', { class: 'az-h' }, h('h3', {}, 'Anagrafe apistica', h('span', { class: 'az-n' }, den.length)), h('div', { class: 'bar' }, btn('+ Nuova denuncia', () => openForm('denunce', null, { pratica: id, anno: ultimo ? (+ultimo.anno || new Date().getFullYear()) + 1 : new Date().getFullYear(), importo: ultimo ? ultimo.importo : 40 }), 'pri'))),
        h('div', { class: 'api-top' }, cl ? h('label', { class: 'nf w2' }, h('small', {}, 'Denominazione'), h('input', { type: 'text', value: ENT.clienti.title(cl), readonly: true, tabindex: '-1' })) : null, cl ? h('label', { class: 'nf w2' }, h('small', {}, 'Codice apistico (del cliente)'), h('input', { type: 'text', value: cl.codApistico || '', placeholder: '123AL023', onchange: (ev) => { cl.codApistico = ev.target.value.trim(); if (cl.codApistico) cl.apistico = true; cl.updated = NOW(); save(); route(); } })) : h('p', { class: 'note' }, 'Collega un cliente alla pratica (✏️ Modifica) per indicare il codice apistico.')),
        h('h3', { class: 'api-h' }, 'Archivio denunce'), tbl,
        (() => { const pagD = r2(den.filter((x) => x.pagato).reduce((t, x) => t + (+x.importo || 0), 0)), ec = pratEco(p), mk = r2(pagD - ec.incassato); return mk > 0.004 ? h('p', { class: 'note ns-late' }, 'Denunce pagate ' + L.eur(pagD) + ' ma pagamenti registrati ' + L.eur(ec.incassato) + ' · manca un pagamento di ' + L.eur(mk) + ' ', btn('+ Registra ' + L.eur(mk), () => prePag('Pagamento parziale', mk), 'sm')) : null; })(),
        nonPag.length ? h('p', { class: 'note' }, 'Da incassare: ' + nonPag.length + (nonPag.length === 1 ? ' denuncia' : ' denunce') + ' non pagat' + (nonPag.length === 1 ? 'a' : 'e') + ' (' + nonPag.map((x) => x.anno).join(', ') + ') · ' + L.eur(r2(nonPag.reduce((t, x) => t + (+x.importo || 0), 0)))) : null);
    };
    const side = (title, content) => h('section', { class: 'az-side' }, h('div', { class: 'az-h' }, h('h3', {}, title)), content);
    const cli = cl ? [line('👤', 'Cliente', ENT.clienti.title(cl)), line('✉️', 'Email', cl.email, 'mailto:'), line('📱', 'Telefono', cl.telefono, 'tel:')].filter(Boolean) : [];
    const dati = [line('📞', 'Ultimo contatto', ultimo ? L.fmtDate(ultimo.data) + (ultimo.canale ? ' · ' + ultimo.canale : '') : ''), line('🗓️', 'Anno di riferimento', p.anno), line('📅', 'Scadenza', p.scadenza ? L.fmtDate(p.scadenza) : ''), line('📝', 'Descrizione', p.descrizione), isApi && line('🐝', 'Codice apistico', cl && cl.codApistico), line('📬', 'Cartella cloud', (doc.find((x) => x.tipo === 'Cartella cloud') || {}).titolo)].filter(Boolean);
    return h('div', { class: 'az pr ' + (e.residuo > 0 ? 'res-dev' : e.residuo < 0 ? 'res-ecc' : 'res-ok') }, h('p', {}, h('a', { href: '#/professione/pratiche' }, '← Pratiche')),
      h('div', { class: 'az-top' }, h('div', {}, h('h2', {}, '📁 ' + (p.tipo || 'Pratica')), h('div', { class: 'vtags' }, tag(p.stato || 'Da avviare', PCL[p.stato] || ''), p.anno && h('span', { class: 'pill' }, 'Anno ' + p.anno), cl && h('span', { class: 'pill' }, ENT.clienti.title(cl)), p.scadenza && tag('scade ' + L.fmtDate(p.scadenza), !done && p.scadenza < T ? 'warn' : ''), ultimo && tag('contattato il ' + L.fmtDate(ultimo.data), ''))),
        h('div', { class: 'bar' }, btn('✏️ Modifica', () => openForm('pratiche', p), ''))),
      h('div', { class: 'bar az-act' }, done ? btn('↩ Riapri', () => { p.stato = 'In corso'; p.updated = NOW(); save(); route(); }, '') : btn('✓ Consegnata', () => { p.stato = 'Consegnata'; p.updated = NOW(); save(); route(); }, 'pri'),
        btn('⧉ Duplica', () => duplicaPratica(p), ''),
        btn('🧾 Crea fattura', () => openForm('fatture', null, { cliente: p.cliente || undefined, importo: e.residuo > 0 ? e.residuo : undefined, descrizione: p.tipo }), ''),
        cl && cl.email && h('a', { class: 'btnlink', href: gmailCompose(cl.email, p.tipo || ''), target: '_blank', rel: 'noopener' }, '✉️ Scrivi (Gmail)')),
      tiles([['Compenso', L.eur(e.compenso)], ['Spese da rimborsare', L.eur(e.speseR)], ['Incassato', L.eur(e.incassato)], ['Residuo', L.eur(e.residuo), e.residuo > 0 && done]]),
      e.dovuto > 0 ? h('div', {}, h('div', { class: 'sp-bar' }, h('i', { style: 'width:' + pct + '%' })), h('p', { class: 'note' }, 'Dovuto ' + L.eur(e.dovuto) + ' (compenso + spese da rimborsare) · incassato ' + Math.round(pct) + '%' + (e.speseC ? ' · spese a tuo carico ' + L.eur(e.speseC) : '') + (e.residuo < 0 ? ' · incassato oltre il dovuto di ' + L.eur(-e.residuo) : ''))) : h('p', { class: 'note' }, 'Inserisci il compenso da «Modifica» (o accetta un preventivo) per vedere il residuo.'),
      h('div', { class: 'az-cols' },
        h('div', { class: 'az-main' },
          isApi ? apiSec() : null,
          sec('Pagamenti', pag.length, [btn('+ Acconto', () => prePag('Acconto'), ''), btn('+ Parziale', () => prePag('Pagamento parziale'), ''), btn('+ Saldo', () => prePag('Saldo', e.residuo), 'sm prx')], pagList),
          sec(p.stato === 'Consegnata' && pratEco(p).residuo > 0.004 ? '💶 Solleciti di pagamento · da incassare ' + L.eur(pratEco(p).residuo) : 'Contatti col cliente', con.length, [btn(p.stato === 'Consegnata' ? '📞 Sollecito fatto oggi' : '📞 Contattato oggi', () => openForm('contatti', null, p.stato === 'Consegnata' ? { pratica: id, nota: 'Sollecito pagamento', prossimo: L.addDays(L.today(), 15) } : { pratica: id }), 'sm prx'), btn('+ Altra data', () => openForm('contatti', null, { pratica: id, data: '' }), '')], conList),
          sec('Spese', spe.length, btn('+ Spesa', () => openForm('spesePratica', null, { pratica: id }), ''), speList),
          sec('Preventivi', prev.length, btn('+ Preventivo', () => openForm('preventivi', null, { pratica: id }), ''), preList),
          sec('Documenti e cartelle cloud', doc.length, [btn('📁 Collega cartella', () => openForm('documenti', null, { pratica: id, tipo: 'Cartella cloud' }), 'sm prx'), btn('+ Documento', () => openForm('documenti', null, { pratica: id, tipo: 'Documento' }), '')], docList)),
        h('aside', { class: 'az-aside' }, cli.length ? side('Cliente', h('div', { class: 'az-card' }, cli)) : null, dati.length ? side('Dati pratica', h('div', { class: 'az-card' }, dati)) : null, p.note ? side('Note', h('p', { class: 'az-note' }, p.note)) : null)));
  }

  function viewAzienda(id) {
    const a = byId('aziende', id);
    if (!a) return h('div', { class: 'empty' }, 'Azienda non trovata.');
    const T = L.today();
    const isp = rows('ispezioni').filter((i) => i.azienda === id);
    const appunti = rows('promemoria').filter((p) => p.azienda === id);
    const att = rows('attivita').filter((x) => x.azienda === id);
    const next = isp.filter((i) => (i.data && i.data >= T || daFissare(i)) && i.stato !== 'Svolta').sort((x, y) => x.data.localeCompare(y.data))[0];
    const open = appunti.filter((p) => p.stato !== 'Fatto').sort((x, y) => (x.data || '9').localeCompare(y.data || '9'));
    const lastDone = isp.filter((i) => i.stato === 'Svolta' || (i.data && i.data < T)).sort((x, y) => (y.data || '').localeCompare(x.data || ''))[0];
    const lastContact = att.filter((x) => x.tipo !== 'Nota').sort((x, y) => (y.data || '').localeCompare(x.data || ''))[0];
    const stage = open.length ? ['Da contattare', 'warn'] : next ? ['Ispezione programmata', 'info'] : lastDone ? ['Ispezione svolta', 'ok'] : ['Nessuna attività', ''];
    const tel = a.telefono || a.fisso;
    const line = (ico, l, v, href) => v ? h('div', { class: 'az-l' }, h('span', { class: 'az-i' }, ico), h('div', {}, h('small', {}, l), href ? h('a', { href: href + v }, v) : h('span', {}, v))) : null;
    const place = [a.ubicazione, [a.comune, a.provincia && '(' + a.provincia + ')'].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const contacts = [line('✉️', 'Email', a.email, 'mailto:'), line('📱', 'Cellulare', a.telefono, 'tel:'), line('☎️', 'Telefono fisso', a.fisso, 'tel:')].filter(Boolean);
    const dati = [line('🆔', 'Codice operatore', a.codice), line('💶', 'Importo ispezione', a.importo !== undefined && a.importo !== '' ? L.eur(+a.importo) : ''), line('📍', 'Ubicazione', place), line('🧑‍🔧', 'Tecnico', a.tecnico)].filter(Boolean);
    const card = (title, content, action) => h('section', { class: 'az-side' }, h('div', { class: 'az-h' }, h('h3', {}, title), action || null), content);
    // prossima azione
    const nx = open[0] ? { ico: '🔔', t: open[0].titolo, d: open[0].data, go: () => openForm('promemoria', open[0]) } : next ? { ico: '📋', t: 'Ispezione' + (next.destinazione ? ' – ' + next.destinazione : ''), d: daFissare(next) ? '' : next.data, w: daFissare(next) ? ['da fissare', entroTxt(next)].filter(Boolean).join(' · ') : '', go: () => openForm('ispezioni', next) } : null;
    const banner = nx ? h('div', { class: 'az-next', tabindex: '0', onclick: nx.go }, h('span', { class: 'az-i' }, nx.ico), h('div', {}, h('small', {}, 'Prossima azione'), h('b', {}, nx.t)), h('span', { class: 'az-when' + (nx.d && nx.d < T ? ' late' : '') }, nx.d ? L.fmtDate(nx.d) : (nx.w || 'senza data'))) : null;
    // timeline unificata
    const ICO = { Contattata: '✅', 'Ispezione fissata': '📅', Chiamata: '📞', Email: '✉️', Messaggio: '💬', Visita: '🚗', Nota: '📝' };
    const items = [];
    for (const x of att) items.push({ k: 'c', d: x.data, ico: ICO[x.tipo] || '📝', t: x.tipo, x: x.testo, go: () => openForm('attivita', x) });
    for (const i of isp) items.push({ k: 'i', d: daFissare(i) ? '' : i.data, w: daFissare(i) ? ['da fissare', entroTxt(i)].filter(Boolean).join(' · ') : '', ico: '📋', t: 'Ispezione' + ([i.partenza, i.destinazione].filter(Boolean).length ? ' · ' + [i.partenza, i.destinazione].filter(Boolean).join(' → ') : ''), x: [i.dataCarico ? 'Carico ' + L.fmtDate(i.dataCarico) : '', i.periodo ? lab('periodi', i.periodo) : ''].filter(Boolean).join(' · '), st: i.stato, go: () => openForm('ispezioni', i) });
    for (const p of appunti) items.push({ k: 'a', d: p.data, ico: p.stato === 'Fatto' ? '✅' : '🔔', t: p.titolo, x: (p.note || '').split('\n').slice(1).join(' · '), st: p.stato === 'Fatto' ? 'Fatto' : 'Aperto', go: () => openForm('promemoria', p) });
    items.sort((x, y) => (y.d || '9999').localeCompare(x.d || '9999'));
    const flt = ui.azf || '';
    const FL = [['', 'Tutto'], ['c', 'Contatti'], ['i', 'Ispezioni'], ['a', 'Appunti']];
    const shown = items.filter((x) => !flt || x.k === flt);
    const mkTl = (arr) => arr.length ? h('div', { class: 'tl' }, arr.map((x) => h('div', { class: 'tl-i' + (x.d && x.d > T ? ' fut' : ''), tabindex: '0', onclick: x.go },
      h('span', { class: 'tl-dot' }, x.ico), h('div', { class: 'tl-b' }, h('div', { class: 'tl-t' }, h('b', {}, x.t), x.st && tag(x.st, CL[x.st] || (x.st === 'Aperto' ? 'warn' : ''))), h('small', {}, (x.d ? L.fmtDate(x.d) : (x.w || 'senza data')) + (x.x ? ' · ' : ''), x.x || ''))))) : h('p', { class: 'note' }, 'Nessuna attività registrata.');
    const tl = mkTl(shown);
    // nota spese per ispezione
    const ispAll = isp.slice().sort((x, y) => (y.data || '').localeCompare(x.data || ''));
    const eurTxt = (n) => L.eur(n);
    const notaBox = h('div', {});
    const drawNota = () => {
      const cs = [];
      const cards = ispAll.map((x) => {
        const out = { rimb: h('b', {}), somma: h('b', {}), tot: h('b', { class: 'tot' }), tot2: h('b', { class: 'tot' }) };
        const upd = () => { const c = ispCalc(x); out.tot2.textContent = eurTxt(c.tot); out.rimb.textContent = eurTxt(c.rimb); out.somma.textContent = eurTxt(c.somma); out.tot.textContent = eurTxt(c.tot); imp.value = fmt2(c.imp); totAll(); };
        const touch = () => { if (!x.periodo) { const pid = periodoPerData(x.data); if (pid) { x.periodo = pid; per.value = pid; } } x.updated = NOW(); save(); upd(); };
        const num = (k, l) => h('label', { class: 'nf' }, h('small', {}, l), decIn(() => x[k], (v) => { x[k] = v; touch(); }, l, ''));
        const kmL = num('km', 'Km percorsi');
        const txt = (k, l, ph) => h('label', { class: 'nf w2' }, h('small', {}, l), h('input', { type: 'text', value: x[k] || '', placeholder: ph || '', onchange: (e) => { x[k] = e.target.value.trim(); touch(); } }));
        const per = h('select', { onchange: (e) => { x.periodo = e.target.value; touch(); } }, h('option', { value: '' }, '— nessuno —'), rows('periodi').slice().sort((p, q) => (q.avvio || '').localeCompare(p.avvio || '')).map((p) => h('option', { value: p.id }, lab('periodi', p.id)))); per.value = x.periodo || '';
        const comp = h('select', { onchange: (e) => { x.complessita = e.target.value; if (L.TARIFFE[x.complessita] != null) x.compenso = L.TARIFFE[x.complessita]; touch(); } }, h('option', { value: '' }, '—'), Object.keys(L.TARIFFE).map((k) => h('option', { value: k }, k + ' (' + L.TARIFFE[k] + ' €)'))); comp.value = x.complessita || '';
        const imp = decIn(() => importoOf(x), (v) => { if (v === '') delete x.compenso; else x.compenso = v; touch(); }, 'Importo ispezione', '', true);
        const c0 = ispCalc(x); out.rimb.textContent = eurTxt(c0.rimb); out.somma.textContent = eurTxt(c0.somma); out.tot.textContent = eurTxt(c0.tot); out.tot2.textContent = eurTxt(c0.tot); cs.push(x);
        const aperta = ispAll.length === 1 || x.stato === 'Programmata' || (x.data || '') >= T;
        return h('details', { class: 'ns', open: aperta ? '' : null }, h('summary', { class: 'ns-h' }, h('b', {}, daFissare(x) ? 'Data da fissare' : x.data ? L.fmtDate(x.data) : 'senza data'), daFissare(x) && h('span', { class: 'note' }, entroTxt(x)), tag(x.stato, CL[x.stato]), h('span', { class: 'ns-sum1' }, out.tot2), x.periodo && h('a', { href: '#/ispezioni/periodo/' + x.periodo, class: 'note' }, 'periodo'), h('a', { href: '#', class: 'note', onclick: (e) => { e.preventDefault(); openForm('ispezioni', x); } }, 'modifica')),
          h('div', { class: 'ns-g' }, txt('partenza', 'Partenza', partDef()), txt('destinazione', 'Destinazione', sedeAz(a)), kmL, h('div', { class: 'nf w2' }, mezzoBox(x, () => { kmL.querySelector('input').value = fmt2(x.km); touch(); })), num('kmExtra', 'Km extra'), h('div', { class: 'nf pedw' }, pedaggiBox((x.altreSpeseVoci = vociOf(x, 'altreSpese', 'altreSpeseVoci')), (t) => { x.altreSpese = t || ''; touch(); }, 'Autostrada / altre spese')),
            h('label', { class: 'nf' }, h('small', {}, 'Complessità'), comp), h('label', { class: 'nf' }, h('small', {}, 'Importo ispezione €'), imp), h('label', { class: 'nf w2' }, h('small', {}, 'Periodo ispettivo (la nota spese confluisce qui)'), per)),
          h('div', { class: 'ns-t' }, h('button', { type: 'button', class: 'sug2', onclick: () => suggerisciPercorso(x, a, drawNota) }, '📍 Suggerisci km e autostrada'), h('span', {}, 'Rimborso km ', out.rimb), h('span', {}, 'Somma rimborso ', out.somma), h('span', {}, 'Totale ', out.tot)));
      });
      const tot = h('div', { class: 'ns-sum' });
      const totAll = () => { const t = cs.reduce((s, x) => s + ispCalc(x).tot, 0); tot.textContent = cs.length > 1 ? 'Totale complessivo ' + eurTxt(r2(t)) : ''; };
      totAll();
      notaBox.replaceChildren(...(cards.length ? cards : [h('p', { class: 'note' }, 'Nessuna ispezione: usa “+ Ispezione” per aggiungerla e inserire km e autostrada.')]), tot);
    };
    drawNota();
    const notaRowsAz = () => { const l = ispAll.filter((i) => i.stato !== 'Programmata' || (+i.km || 0) + (+i.kmExtra || 0) + (+i.altreSpese || 0) > 0); return (l.length ? l : ispAll).slice().sort((x, y) => (x.data || '').localeCompare(y.data || '')).map((i) => ({ operatore: a.ragione || '', codice: a.codice || '', data: i.data, partenza: i.partenza || partDef(), destinazione: i.destinazione || sedeAz(a), km: i.km, kmExtra: i.kmExtra, altre: i.altreSpese, complessita: i.complessita || '', importo: importoOf(i) })); };
    const tab = ui.azt || 'riep', TABS = [['riep', 'Riepilogo'], ['nota', 'Nota spese · ' + ispAll.length], ['att', 'Attività · ' + items.length]];
    const tabs = h('div', { class: 'chips az-tabs' }, TABS.map(([k, l]) => h('a', { class: 'chip' + (tab === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); ui.azt = k; route(); } }, l)));
    const notaTab = h('div', {}, h('div', { class: 'az-h' }, h('h3', {}, 'Nota spese'), h('div', { class: 'bar' }, btn('+ Ispezione', () => openForm('ispezioni', null, { azienda: id, periodo: periodoPerData(L.today()) || undefined }), ''), btn('⬇️ Scarica Excel', () => scaricaNota(notaRowsAz()), 'pri'))), notaBox);
    const attTab = h('div', {}, h('div', { class: 'az-h' }, h('h3', {}, 'Attività', h('span', { class: 'az-n' }, items.length)), h('div', { class: 'bar' }, btn('📝 Nota', () => openForm('attivita', null, { azienda: id, tipo: 'Nota' }), ''))),
      h('div', { class: 'chips' }, FL.map(([k, l]) => h('a', { class: 'chip' + (flt === k ? ' on' : ''), href: '#', onclick: (e) => { e.preventDefault(); ui.azf = k; route(); } }, l))), tl);
    const riepTab = h('div', { class: 'az-cols' },
      h('div', { class: 'az-main' }, h('div', { class: 'az-h' }, h('h3', {}, 'Ultime attività'), items.length > 4 ? h('a', { href: '#', class: 'note', onclick: (e) => { e.preventDefault(); ui.azt = 'att'; route(); } }, 'vedi tutte (' + items.length + ')') : null), mkTl(items.slice(0, 4))),
      h('aside', { class: 'az-aside' },
        card('Contatti', contacts.length ? h('div', { class: 'az-card' }, contacts) : h('p', { class: 'note' }, 'Aggiungi email e telefoni da “Modifica”.')),
        card('Dati azienda', dati.length ? h('div', { class: 'az-card' }, dati) : h('p', { class: 'note' }, '—')),
        a.note && card('Note', h('p', { class: 'az-note' }, a.note))));
    return h('div', { class: 'az' }, h('p', {}, h('a', { href: '#/ispezioni/aziende' }, '← Aziende')),
      h('div', { class: 'az-top' }, h('div', {}, h('h2', {}, '🏢 ' + a.ragione), h('div', { class: 'vtags' }, tag(stage[0], stage[1]), a.codice && h('span', { class: 'pill' }, a.codice), a.comune && h('span', { class: 'pill' }, a.comune + (a.provincia ? ' (' + a.provincia + ')' : '')), lastContact && h('span', { class: 'pill' }, 'ultimo contatto ' + L.fmtDate(lastContact.data)))),
        h('div', { class: 'bar' }, btn('✏️ Modifica', () => openForm('aziende', a), ''))),
      h('div', { class: 'bar az-act' }, tel && h('a', { class: 'btnlink pri', href: 'tel:' + tel }, '📞 Chiama'), a.email && h('a', { class: 'btnlink', href: gmailCompose(a.email), target: '_blank', rel: 'noopener' }, '✉️ Scrivi'), h('a', { class: 'btnlink', href: gmailSearch(a.email ? 'from:' + a.email + ' OR to:' + a.email : '"' + a.ragione + '"'), target: '_blank', rel: 'noopener' }, '🔍 Mail'),
        h('span', { class: 'az-sep' }), btn('✅ Contattata il…', () => openStatoRapido(a, 'contattata'), ''), btn('📅 Ispezione fissata il…', () => openStatoRapido(a, 'fissata'), ''), btn('🔔 Da richiamare', () => openAppuntoContatto(a), '')),
      banner, tabs, tab === 'nota' ? notaTab : tab === 'att' ? attTab : riepTab);
  }

  /* ---------- Nota spese ispettori (modello EcoGruppo) ---------- */
  const loadNotaTemplate = () => new Promise((ok, ko) => {
    if (window.NOTA_TEMPLATE) return ok();
    const sc = document.createElement('script'); sc.src = 'nota-template.js'; sc.onload = ok; sc.onerror = () => ko(new Error('Modello non disponibile (sei offline?)'));
    document.head.append(sc);
  });

  /* ---------- Calendario Apple: abbonamento automatico (file .ics su Supabase Storage) ---------- */
  const uidOf = (s) => { try { return JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub || ''; } catch (e) { return ''; } };
  const feedUrl = () => { const s = getSession(), u = s && uidOf(s); return u ? cfg.supabaseUrl + '/storage/v1/object/public/calendario/' + u + '.ics' : ''; };
  const djb = (t) => { let x = 5381; for (let i = 0; i < t.length; i++) x = ((x << 5) + x + t.charCodeAt(i)) | 0; return String(x); };
  function feedICS() {
    const from = L.addDays(L.today(), -14);
    const ev = allEvents().filter((e) => !e.done && synced(e.entKey) && !FEED_NO.includes(e.entKey) && e.date >= from).sort(cmpEv);
    return L.buildICS(ev, Object.assign(icsOpts(), { name: 'Gestionale Agronomo' })).replace('METHOD:PUBLISH', 'METHOD:PUBLISH\r\nX-PUBLISHED-TTL:PT1H\r\nREFRESH-INTERVAL;VALUE=DURATION:PT1H');
  }
  async function putFeed(text, retried) {
    let s = getSession(); if (!s) throw new Error('Non collegato');
    if (s.expires_at - 60 < Date.now() / 1000) { await refresh(); s = getSession(); }
    const res = await fetch(cfg.supabaseUrl + '/storage/v1/object/calendario/' + uidOf(s) + '.ics', { method: 'POST',
      headers: { apikey: cfg.supabaseKey, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'text/calendar', 'x-upsert': 'true', 'cache-control': 'max-age=60' }, body: text });
    if (res.status === 401 && !retried) { await refresh(); return putFeed(text, true); }
    if (!res.ok) throw new Error((await res.text()).slice(0, 160) || 'Errore ' + res.status);
  }
  async function publishFeed(manual) {
    if (!cfg.on || !getSession() || !db.settings.calFeed) return;
    try {
      const ics = feedICS(), hash = djb(ics.replace(/DTSTAMP:\S+/g, ''));
      if (!manual && db.meta.feedHash === hash) return;
      await putFeed(ics); db.meta.feedHash = hash; db.meta.feedAt = new Date().toISOString(); persist();
      if (manual) { toast('Calendario aggiornato'); route(); }
    } catch (e) {
      const m = /bucket|not found|policy|row-level|403|404/i.test(e.message) ? 'manca la configurazione su Supabase (script calendario.sql)' : e.message;
      db.meta.feedAt = ''; db.meta.feedErr = m; if (manual) toast('Calendario non aggiornato: ' + m); }
  }
  function calendarSection() {
    const box = h('div', {}, h('h3', {}, 'Calendario Apple (automatico)'));
    const s = cfg.on && getSession();
    if (!s) { box.append(h('p', { class: 'note' }, 'Accedi alla sincronizzazione (qui sopra) per attivare l\'abbonamento al Calendario.')); return box; }
    const on = !!db.settings.calFeed, url = feedUrl();
    box.append(h('p', { class: 'note' }, 'Le scadenze (ispezioni, trattamenti, manutenzioni, impegni…) compaiono in Calendario e si aggiornano da sole. Le fatture restano escluse.'),
      h('div', { class: 'bar' }, btn(on ? 'Disattiva' : 'Attiva abbonamento', () => { db.settings.calFeed = !on; save(); if (!on) publishFeed(true); route(); }, on ? '' : 'pri')));
    if (on) {
      const inp = h('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Link del calendario' });
      box.append(h('div', { class: 'fld' }, h('label', {}, 'Link del calendario'), inp),
        h('div', { class: 'bar' },
          h('a', { class: 'btn pri', href: url.replace(/^https:/, 'webcal:') }, '📲 Abbonati in Calendario'),
          btn('Copia link', async () => { try { await navigator.clipboard.writeText(url); toast('Link copiato'); } catch (e) { inp.select(); toast('Seleziona e copia'); } }, ''),
          btn('Aggiorna ora', () => publishFeed(true), ''),
          btn('🔍 Verifica link', async () => {
            try {
              const r = await fetch(url + '?t=' + Date.now(), { cache: 'no-store' }), t = await r.text();
              if (r.ok && /^BEGIN:VCALENDAR/.test(t.trim())) toast('Link OK: ' + (t.match(/BEGIN:VEVENT/g) || []).length + ' scadenze pubblicate');
              else if (r.status === 400 || r.status === 404) toast('File non trovato: tocca «Aggiorna ora» e, se resta così, esegui calendario.sql su Supabase');
              else toast('Il link risponde ' + r.status + (r.ok ? ' ma non è un calendario valido' : ''));
            } catch (e) { toast('Link non raggiungibile: ' + e.message); }
          }, '')),
        h('p', { class: 'note' }, db.meta.feedAt ? 'Ultimo aggiornamento: ' + new Date(db.meta.feedAt).toLocaleString('it-IT') + '.' : 'Non ancora pubblicato: se resta così esegui lo script calendario.sql su Supabase (vedi README).'),
        h('p', { class: 'note' }, 'iPhone: tocca "Abbonati". Mac: Calendario → File → Nuovo abbonamento a calendario → incolla il link (se webcal:// dà errore, usa «Copia link» e incolla l\'indirizzo https://). Chi ha il link può leggere le scadenze: non condividerlo. L\'app aggiorna il file a ogni sincronizzazione; Calendario lo rilegge ogni tanto (circa ogni ora).'));
    }
    return box;
  }

  /* ---------- Promemoria Apple ---------- */
  function showReminders(events) {
    const text = L.remindersText(events), dlg = document.getElementById('dlg'); dlg.replaceChildren();
    const ta = h('textarea', { readonly: true, style: 'min-height:200px' }); ta.value = text;
    const sc = 'shortcuts://run-shortcut?name=' + encodeURIComponent('Scadenze in Promemoria') + '&input=text&text=' + encodeURIComponent(text);
    dlg.append(h('div', { class: 'dlg-in' }, h('h2', {}, '🔔 Scadenze per Promemoria'), ta,
      h('div', { class: 'bar' }, h('a', { class: 'btn pri', href: sc }, '▶ Invia a Promemoria'),
        navigator.share && btn('Condividi…', async () => { try { await navigator.share({ text }); } catch (e) { /* annullato */ } }, ''),
        btn('Copia', async () => { try { await navigator.clipboard.writeText(text); toast('Copiato'); } catch (e) { ta.select(); toast('Seleziona e copia'); } }, '')),
      h('details', {}, h('summary', {}, 'Prima volta: crea il Comando Rapido (1 minuto)'),
        h('ol', { class: 'note' },
          h('li', {}, 'App Comandi → + → nome: Scadenze in Promemoria.'),
          h('li', {}, 'Aggiungi "Ricevi Testo da Input rapido".'),
          h('li', {}, 'Aggiungi "Dividi testo" (a capo).'),
          h('li', {}, 'Aggiungi "Ripeti con ciascuno": dentro, "Ricava date dall\'input" e poi "Aggiungi nuovo promemoria" con titolo = Elemento ripetuto e data = Date.'),
          h('li', {}, 'Da ora "Invia a Promemoria" crea un promemoria per ogni riga, con la scadenza.'))),
      h('div', { class: 'dlg-btns' }, h('button', { type: 'button', onclick: () => dlg.close() }, 'Chiudi'))));
    dlg.showModal();
  }

  /* ---------- Ripristino / cancellazione (coerenti con la sincronizzazione) ---------- */
  function restoreFrom(o) {
    const old = db; const now = new Date().toISOString(); const nd = normalize(o); const keep = new Set();
    for (const ek of Object.keys(ENT)) for (const r of nd.data[ek]) { r.updated = now; keep.add(r.id); }
    nd.meta = { lastPull: old.meta.lastPull, lastPush: '', lastSync: old.meta.lastSync, deleted: old.meta.deleted.filter((d) => !keep.has(d.id)) };
    for (const ek of Object.keys(ENT)) if (synced(ek)) for (const r of old.data[ek]) if (!keep.has(r.id)) nd.meta.deleted.push({ id: r.id, entity: ek, updated: now });
    nd.meta.delLog = (old.meta.delLog || []).slice(); db = nd; logDel('', '', 'ripristino completo da copia/backup: tutto ciò che non era nella copia è stato eliminato');
  }
  /* recupera da una copia solo gli elementi che oggi mancano (stesso id): non tocca nulla di quello che c'è già */
  function recuperaMancanti(o) {
    const nd = normalize(o), now = new Date().toISOString(), res = {}; let n = 0;
    for (const ek of Object.keys(ENT)) { const have = new Set(rows(ek).map((r) => r.id)); if (!db.data[ek]) db.data[ek] = [];
      for (const r of nd.data[ek] || []) { if (have.has(r.id)) continue; r.updated = now; db.data[ek].push(r); db.meta.deleted = db.meta.deleted.filter((d) => d.id !== r.id); res[ek] = (res[ek] || 0) + 1; n++; } }
    return { n, res };
  }
  function clearAll() {
    for (const ek of Object.keys(ENT)) for (const r of rows(ek)) tombstone(ek, r.id);
    db = normalize({ meta: db.meta });
  }

  /* ---------- Sincronizzazione (Supabase via REST, nessuna libreria) ---------- */
  const SESS = KEY + ':session';
  const ts = (s) => Date.parse(s) || 0;
  const getSession = () => { try { return JSON.parse(localStorage.getItem(SESS)); } catch (e) { return null; } };
  const setSession = (s) => { if (s) localStorage.setItem(SESS, JSON.stringify(s)); else localStorage.removeItem(SESS); };
  let syncing = false, again = false, syncT;
  const APP_VERSION = 'v265';
  try {
    if (RAW0 && localStorage.getItem('gestionale-ag:lastv') !== APP_VERSION) SNAP.put('u:' + new Date().toISOString(), RAW0, { k: 'prima di ' + APP_VERSION }).then(SNAP.prune).catch(() => {});
    localStorage.setItem('gestionale-ag:lastv', APP_VERSION);
    setTimeout(() => SNAP.soon(), 3000);
  } catch (e) {}
  function showVer() {
    const el = document.getElementById('ver'); if (!el) return;
    const t = db.meta.lastSync ? new Date(db.meta.lastSync) : null, f = (n) => String(n).padStart(2, '0');
    el.replaceChildren(h('b', {}, APP_VERSION), h('span', {}, t ? f(t.getDate()) + '/' + f(t.getMonth() + 1) + ' ' + f(t.getHours()) + ':' + f(t.getMinutes()) : 'mai sincr.'));
    el.title = 'Versione app ' + APP_VERSION + (t ? ' · ultima versione del database sincronizzata il ' + t.toLocaleString('it-IT') : ' · database non ancora sincronizzato');
  }
  function setStatus(txt, title) { const el = document.getElementById('sync'); if (el) { el.textContent = txt; el.title = title || ''; } showVer(); }
  const toSession = (j, email) => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email: email || (j.user && j.user.email) || '' });
  async function authFetch(path, body) {
    const res = await fetch(cfg.supabaseUrl + path, { method: 'POST', headers: { apikey: cfg.supabaseKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(j.error_description || j.msg || j.message || 'Errore ' + res.status), { http: true });
    return j;
  }
  async function login(email, password) { setSession(toSession(await authFetch('/auth/v1/token?grant_type=password', { email, password }), email)); }
  async function refresh() {
    const s = getSession(); if (!s) throw new Error('Non collegato');
    try { setSession(toSession(await authFetch('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh_token }), s.email)); }
    catch (e) { if (e.http) { setSession(null); setStatus('☁️ Accedi', 'Sessione scaduta: accedi di nuovo'); } throw e; }
  }
  async function api(method, path, body, headers, retried) {
    let s = getSession(); if (!s) throw new Error('Non collegato');
    if (s.expires_at - 60 < Date.now() / 1000) { await refresh(); s = getSession(); }
    const res = await fetch(cfg.supabaseUrl + path, { method, headers: Object.assign({ apikey: cfg.supabaseKey, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, headers), body: body ? JSON.stringify(body) : undefined });
    if (res.status === 401 && !retried) { await refresh(); return api(method, path, body, headers, true); }
    if (!res.ok) throw new Error((await res.text()).slice(0, 200) || 'Errore ' + res.status);
    return (res.headers.get('content-type') || '').includes('json') ? res.json() : null;
  }
  function applyRemote(r, pulled) {
    if (!ENT[r.entity] || !synced(r.entity)) return false;
    const list = rows(r.entity); const i = list.findIndex((x) => x.id === r.id); const rt = ts(r.updated);
    if (i >= 0 && ts(list[i].updated) >= rt) return false;
    const ti = db.meta.deleted.findIndex((d) => d.id === r.id);
    if (ti >= 0) { if (ts(db.meta.deleted[ti].updated) >= rt) return false; db.meta.deleted.splice(ti, 1); }
    if (r.deleted) { if (i >= 0) { logDel(r.entity, r.id, 'cancellato da un altro dispositivo (sincronizzazione)', list[i]); list.splice(i, 1); return true; } return false; }
    const rec = Object.assign({}, r.data, { id: r.id, updated: new Date(rt).toISOString() });
    pulled[r.id] = rec.updated;
    if (i >= 0) list[i] = rec; else list.push(rec);
    return true;
  }
  async function syncNow(manual) {
    if (!cfg.on || !getSession()) return;
    if (syncing) { again = true; return; }
    if (navigator.onLine === false) { setStatus('☁️ offline', 'Nessuna rete: sincronizzo appena torna'); return; }
    syncing = true; setStatus('⏳', 'Sincronizzazione in corso…');
    try {
      let since = db.meta.lastPull, max = since, changed = false, nRecv = 0; const pulled = {};
      for (;;) { // 1) scarica le novità (le modifiche più recenti vincono)
        const q = '/rest/v1/records?select=id,entity,data,updated,deleted,synced_at&order=synced_at.asc&limit=1000' + (since ? '&synced_at=gte.' + encodeURIComponent(since) : '');
        const batch = await api('GET', q);
        for (const r of batch) { if (applyRemote(r, pulled)) { changed = true; nRecv++; } if (!max || ts(r.synced_at) > ts(max)) max = r.synced_at; }
        if (batch.length < 1000 || max === since) break;
        since = max;
      }
      db.meta.lastPull = max;
      const t0 = new Date().toISOString(); const lp = ts(db.meta.lastPush); const out = []; // 2) invia le modifiche locali
      for (const ek of Object.keys(ENT)) if (synced(ek)) for (const r of rows(ek)) if ((ts(r.updated) > lp || (db.meta.force || []).includes(ek)) && pulled[r.id] !== r.updated) out.push({ id: r.id, entity: ek, data: r, updated: r.updated, deleted: false });
      const tombs = db.meta.deleted.slice();
      for (const d of tombs) out.push({ id: d.id, entity: d.entity, data: {}, updated: d.updated, deleted: true });
      for (let i = 0; i < out.length; i += 200) await api('POST', '/rest/v1/records?on_conflict=id', out.slice(i, i + 200), { Prefer: 'resolution=merge-duplicates,return=minimal' });
      db.meta.deleted = db.meta.deleted.filter((d) => !tombs.includes(d)); db.meta.force = [];
      db.meta.lastPush = t0; db.meta.lastSync = new Date().toISOString();
      db.meta.feedErr = '';
      await publishFeed(false);
      setStatus('☁️ ✓', 'Sincronizzato alle ' + new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + (db.meta.feedErr ? ' · Calendario non attivo: ' + db.meta.feedErr : ''));
      if (manual) toast('Sincronizzato: ' + out.filter((x) => !x.deleted).length + ' inviati, ' + nRecv + ' ricevuti' + (db.meta.feedErr ? ' (calendario non attivo)' : ''));
      if (changed) route();
    } catch (e) {
      if (getSession()) setStatus('☁️ ⚠️', 'Sincronizzazione non riuscita: ' + e.message);
      if (manual) toast('Sincronizzazione non riuscita: ' + e.message);
    } finally {
      persist(); syncing = false;
      if (again) { again = false; setTimeout(() => syncNow(false), 500); }
    }
  }
  function scheduleSync() { if (!cfg.on || !getSession()) return; clearTimeout(syncT); syncT = setTimeout(() => syncNow(false), 1500); }
  function startSync() {
    const el = document.getElementById('sync');
    if (!cfg.on) { if (el) el.hidden = true; return; }
    const go = () => (getSession() ? syncNow(true) : (location.hash = '#/impostazioni'));
    el.addEventListener('click', go); el.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    window.addEventListener('online', () => syncNow(false));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(false); });
    setInterval(() => { if (document.visibilityState === 'visible') syncNow(false); }, 60000);
    if (getSession()) syncNow(false); else setStatus('☁️ Accedi', 'Tocca per accedere e sincronizzare');
  }
  function syncSection() {
    const box = h('div', {}, h('h3', {}, 'Sincronizzazione tra dispositivi'));
    if (!cfg.on) { box.append(h('p', { class: 'note' }, 'Non attiva: mancano indirizzo e chiave del progetto in config.js (vedi README).')); return box; }
    const s = getSession();
    if (!s) {
      const em = h('input', { type: 'email', id: 'sy-e', autocomplete: 'username' });
      const pw = h('input', { type: 'password', id: 'sy-p', autocomplete: 'current-password' });
      box.append(h('div', { class: 'set' }, h('div', { class: 'fld' }, h('label', { for: 'sy-e' }, 'Email'), em), h('div', { class: 'fld' }, h('label', { for: 'sy-p' }, 'Password'), pw)),
        h('div', { class: 'bar' }, btn('Accedi e sincronizza', async () => {
          try { await login(em.value.trim(), pw.value); toast('Accesso eseguito'); route(); await syncNow(true); } catch (e) { toast('Accesso non riuscito: ' + e.message); }
        }, 'pri')));
    } else {
      box.append(h('p', { class: 'note' }, 'Collegato come ' + s.email + (db.meta.lastSync ? '. Ultima sincronizzazione: ' + new Date(db.meta.lastSync).toLocaleString('it-IT') : '') + '.'),
        h('div', { class: 'bar' }, btn('🔄 Sincronizza ora', () => syncNow(true), 'pri'), btn('Esci', () => { setSession(null); setStatus('☁️ Accedi', 'Tocca per accedere'); route(); }, '')));
    }
    const loc = cfg.localOnly.map((k) => ENT[k] && ENT[k].label).filter(Boolean).join(', ');
    if (loc) box.append(h('p', { class: 'note' }, 'Solo su questo dispositivo, mai sincronizzati: ' + loc + '.'));
    return box;
  }

  /* ---------- Router ---------- */
  function renderNav(cur) {
    document.getElementById('nav').replaceChildren(...MODS.map((m) => h('a', { href: '#/' + m.id, class: m.id === cur ? 'on' : '' }, h('span', { class: 'i' }, m.icon), m.label)));
  }
  let lastMod = '';
  // collegamento automatico: #/scuola/appunti/nuovo?titolo=…&link=…&classe=3ª A&materia=…&argomento=…&tipo=…
  function importaAppunto() {
    const m = /^#\/scuola\/appunti\/nuovo\?(.*)$/.exec(location.hash || ''); if (!m) return;
    const q = new URLSearchParams(m[1]), g = (k) => (q.get(k) || '').trim().slice(0, 300);
    history.replaceState(null, '', '#/scuola/appunti');
    const link = g('link'); if (!/^https:\/\//i.test(link)) { toast('Link non valido: manca l’indirizzo https'); return; }
    const cn = g('classe'), cl = cn && rows('classi').find((c) => normCl(c.nome) === normCl(cn));
    let r = rows('appunti').find((x) => x.link === link); const nuovo = !r;
    if (!r) { r = { id: uid(), data: L.today() }; rows('appunti').push(r); }
    Object.assign(r, { link, titolo: g('titolo') || r.titolo || '', argomento: g('argomento') || r.argomento || '', materia: g('materia') || r.materia || '', tipo: g('tipo') || r.tipo || 'Appunti', updated: NOW() });
    if (cl) r.classe = cl.id;
    save(); toast(nuovo ? 'Appunti aggiunti: ' + (r.titolo || 'nuova pagina') : 'Appunti aggiornati');
  }
  /* all'apertura dell'app (nuova sessione) si parte sempre da «Oggi» */
  try { if (!sessionStorage.getItem('gestionale-ag:avviato')) { sessionStorage.setItem('gestionale-ag:avviato', '1'); if (!/^#\/(oggi)?$/.test(location.hash) && location.hash !== '') history.replaceState(null, '', location.pathname + location.search + '#/oggi'); } } catch (e) { /* ignora */ }
  function route() {
    try { importaAppunto(); } catch (e) { /* non blocca la vista */ }
    try { normTipi(); } catch (e) { /* non blocca la vista */ }
    const [, id = 'oggi', ek, arg] = (location.hash || '#/oggi').split('/');
    const mod = MODS.find((m) => m.id === id) || MODS[0];
    if (lastMod !== mod.id + '/' + (ek || '')) { ui.q = ''; lastMod = mod.id + '/' + (ek || ''); }
    renderNav(mod.id);
    const app = document.getElementById('app');
    app.replaceChildren(mod.id === 'oggi' ? viewOggi() : mod.id === 'impostazioni' ? viewImpostazioni()
      : mod.id === 'scuola' && ek === 'classe' ? viewClasse(arg) : mod.id === 'scuola' && ek === 'correggi' ? viewCorreggi(arg) : mod.id === 'scuola' && ek === 'verbale' ? viewVerbale(arg) : mod.id === 'spese' && ek === 'stipendio' ? ((() => { const [i, d] = String(arg || '').split('_'); history.replaceState(null, '', '#/spese'); setTimeout(() => openStipendioConferma(+i || '', d || ''), 50); })(), viewSpese()) : mod.id === 'spese' && !ek ? viewSpese() : mod.id === 'ispezioni' && ek === 'mappa' ? viewMappa()
      : mod.id === 'ispezioni' && ek === 'periodo' ? viewPeriodo(arg) : mod.id === 'ispezioni' && ek === 'azienda' ? viewAzienda(arg) : mod.id === 'professione' && ek === 'pratica' ? viewPratica(arg) : viewModule(mod, ek));
    fitTables(app);
  }
  // tabelle adattive: a tutta larghezza; su schermi stretti ogni riga diventa una scheda con le etichette delle colonne
  function fitTables(root) {
    for (const t of root.querySelectorAll('table.g:not(.tp):not(.cor)')) {
      const hr = t.querySelector('thead tr:last-child'); if (!hr) continue;
      const labs = [...hr.children].map((x) => x.textContent.trim()); t.classList.add('rs');
      for (const tr of t.querySelectorAll('tbody tr')) [...tr.children].forEach((td, k) => { if (labs[k] && !td.dataset.l) td.dataset.l = labs[k]; });
    }
  }
  document.getElementById('dlg').addEventListener('close', () => document.getElementById('dlg').classList.remove('wide'));
  if (idMigrati) persist();
  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); route(); });
  route();
  startSync();

  document.body.classList.toggle('nt', db.settings.stile !== 'classico');
  setTimeout(() => notificaGiorno(), 2500);
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then((reg) => { document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); }); }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!had || document.getElementById('upd-bar')) return;
      document.body.append(h('div', { id: 'upd-bar', role: 'status' }, h('span', {}, '🔄 Nuova versione disponibile'), h('button', { type: 'button', class: 'pri', onclick: () => location.reload() }, 'Aggiorna'), h('button', { type: 'button', onclick: (e) => e.target.parentNode.remove() }, '✕')));
    });
  }
  window.__gestionale = { publishFeed, feedICS, feedUrl, route, syncNow, login, getSession, get db() { return db; }, seedDemo, ENT };
})();
