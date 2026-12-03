/* Elenco delle automazioni create in Claude (attività pianificate) e calcolo di cosa gira oggi.
   Solo nomi, orari e descrizioni generiche: nessun dato personale, mail, importi o ID. Orari = Europe/Rome. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.AUTOM = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  // cron: min ora giorno-mese mese giorno-settimana (0=dom) · push: invia notifica sul telefono · on: false = in pausa
  const LISTA = [
    { id: 'agenda', nome: 'Agenda del giorno', cron: '40 7 * * *', push: true, on: false, area: 'Organizzazione', cosa: '(Da attivare: non ancora creata) Ogni mattina ti manda una notifica con appuntamenti del calendario, attività di Todoist in scadenza e il link a "Oggi" del gestionale.' },
    { id: 'sc-mat', nome: 'Impegni scuola — controllo mattutino', cron: '0 7 * * 1-5', push: true, on: true, area: 'Scuola', cosa: 'Ti avvisa se oggi o domani hai impegni scolastici che ti riguardano (sede, tutor, neo-immessi).' },
    { id: 'sc-mail', nome: 'Impegni scuola — controllo email', cron: '15 7 * * *', push: true, on: true, area: 'Scuola', cosa: 'Legge le mail inoltrate con etichetta Luparia, aggiunge scadenze al piano attività e al calendario.' },
    { id: 'sc-sett', nome: 'Impegni scuola — riepilogo settimanale', cron: '30 7 * * 1', push: true, on: true, area: 'Scuola', cosa: 'Il lunedì ti manda il riepilogo degli impegni scolastici della settimana.' },
    { id: 'riep', nome: 'Riepilogo giornaliero', cron: '30 7,12,18 * * *', push: false, on: true, area: 'Organizzazione', cosa: 'Crea nel calendario l\'evento "Riepilogo del giorno" con tutti gli appuntamenti.' },
    { id: 'matt', nome: 'Riepilogo mattutino', cron: '0 8 * * 1-5', push: false, on: true, area: 'Organizzazione', cosa: 'Prepara il briefing della mattina (calendario, mail, impegni di lavoro) come pagina.' },
    { id: 'isp-bozze', nome: 'Ispezioni — bozze email di contatto', cron: '0 8 * * *', push: true, on: true, area: 'Ispezioni', cosa: 'Prepara le bozze di mail per le aziende contattate con data proposta e ti elenca chi richiamare.' },
    { id: 'isp-man', nome: 'Ispezioni — manutenzione base dati', cron: '0 8 * * *', push: false, on: true, area: 'Ispezioni', cosa: 'Aggiorna in automatico date contatto/ispezione e nomi aziende nella base ispezioni.' },
    { id: 'seria', nome: 'SERIA — convocazioni giornaliere', cron: '0 8 * * *', push: false, on: true, area: 'Progetti', cosa: 'Legge le mail di convocazione SERIA e crea gli eventi nel calendario e nel registro Notion.' },
    { id: 'agrion', nome: 'Mail Agrion → calendario e Notion', cron: '0 9 * * *', push: false, on: true, area: 'Progetti', cosa: 'Trasforma le mail di coordinamento Agrion in eventi del calendario e righe Notion.' },
    { id: 'pan', nome: 'Risposte corso PAN consulenti', cron: '52 8 * * 1-5', push: true, on: true, area: 'Professione', cosa: 'Controlla le risposte degli enti formativi al corso PAN e ti riepiloga le offerte in tabella.' },
    { id: 'operatori', nome: 'Sincronizza operatori (Ecogruppo)', cron: '0 9 * * *', push: false, on: true, area: 'Ispezioni', cosa: 'Aggiorna dal file Excel l\'elenco operatori per il dashboard (serve il computer acceso).' },
    { id: 'prestiti', nome: 'Reminder prestiti cassa', cron: '0 9 * * *', push: false, on: true, area: 'Spese', cosa: 'Controlla in Notion i prestiti da cassa ancora pendenti e te li ricorda.' },
    { id: 'hap', nome: 'Avviso mail Hazelnut Agronomy Program', cron: '5 8-20 * * *', push: true, on: true, area: 'Professione', cosa: 'Ogni ora controlla se è arrivata una mail del programma e ti manda una notifica.' },
    { id: 'ytm', nome: 'Smista "Mi piace" YouTube Music', cron: '7 10 * * 1-5', push: true, on: true, area: 'Personale', cosa: 'Sposta i brani piaciuti nelle playlist Salsa y Bachata e Rock (serve il computer acceso).' },
    { id: 'stip', nome: 'Stipendio scuola — accredito', cron: '17 11 24,25 * *', push: true, on: true, area: 'Spese', cosa: 'Il 24 e 25 cerca la mail di accredito e ti dà il link per registrare lo stipendio nelle Spese.' },
    { id: 'lavori', nome: 'Sincronizza lavori Montegrande', cron: '32 * * * *', push: false, on: false, area: 'Campagna', cosa: 'Ogni ora porta i lavori in campo verso Airtable, Obsidian e Promemoria (in pausa: computer non raggiungibile).' },
    { id: 'nocc', nome: 'Trattamenti fitosanitari nocciolo', cron: '0 7 * * *', push: false, on: false, area: 'Campagna', cosa: 'Bollettino giornaliero rame/zolfo/microelementi in base a meteo e registro (in pausa fuori stagione).' },
    { id: 'isp-sync', nome: 'Sync orario Airtable Ispezioni', cron: '45 * * * *', push: false, on: false, area: 'Ispezioni', cosa: 'Sincronizza comune/provincia e crea le righe nota spese (in pausa).' },
  ];

  // espande un campo cron in un insieme di numeri; null = qualsiasi valore
  function campo(s, min, max) {
    if (s === '*') return null;
    const out = new Set();
    for (const part of s.split(',')) {
      const [r, st] = part.split('/'); const step = st ? +st : 1;
      let a = min, b = max;
      if (r !== '*') { const [x, y] = r.split('-'); a = +x; b = y === undefined ? (st ? max : +x) : +y; }
      for (let v = a; v <= b; v += step) out.add(v);
    }
    return out;
  }
  // orari (HH:MM) in cui la regola scatta nel giorno indicato (AAAA-MM-GG)
  function orariDelGiorno(cron, ymd) {
    const [mi, ho, dom, mo, dw] = cron.split(/\s+/);
    const d = new Date(ymd + 'T12:00:00Z'), g = d.getUTCDate(), m = d.getUTCMonth() + 1, w = d.getUTCDay();
    const D = campo(dom, 1, 31), M = campo(mo, 1, 12), W = campo(dw, 0, 6);
    if (M && !M.has(m)) return [];
    const okDom = !D || D.has(g), okDw = !W || W.has(w);
    if (D && W ? !(okDom || okDw) : !(okDom && okDw)) return [];
    const H = campo(ho, 0, 23) || [...Array(24).keys()], Mi = campo(mi, 0, 59) || [...Array(60).keys()], out = [];
    for (const h of [...H].sort((a, b) => a - b)) for (const n of [...Mi].sort((a, b) => a - b)) out.push(String(h).padStart(2, '0') + ':' + String(n).padStart(2, '0'));
    return out;
  }
  const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
  // frase leggibile della frequenza
  function quando(cron) {
    const [mi, ho, dom, , dw] = cron.split(/\s+/);
    const t = (h, m) => String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    let ora;
    if (ho.includes('-') && !ho.includes(',')) ora = 'ogni ora dalle ' + t(ho.split('-')[0], 0) + ' alle ' + t(ho.split('-')[1], 0);
    else if (ho === '*') ora = 'ogni ora';
    else ora = 'alle ' + ho.split(',').map((h) => t(h, mi)).join(', ');
    let g = 'ogni giorno';
    if (dom !== '*') g = 'il ' + dom.replace(/,/g, ' e ') + ' del mese';
    else if (dw === '1-5') g = 'lun–ven';
    else if (dw !== '*') g = 'ogni ' + dw.split(',').map((x) => GIORNI[+x % 7]).join(', ');
    return g + ' ' + ora;
  }
  // cosa gira nel giorno indicato: [{a, ore, ora, molte}], ordinato per ora
  function oggi(ymd, lista) {
    const out = [];
    for (const a of lista || LISTA) {
      if (!a.on) continue;
      const o = orariDelGiorno(a.cron, ymd); if (!o.length) continue;
      out.push({ a, ore: o, ora: o[0], molte: o.length > 3 });
    }
    return out.sort((x, y) => x.ora.localeCompare(y.ora) || x.a.nome.localeCompare(y.a.nome));
  }
  return { LISTA, orariDelGiorno, quando, oggi };
});
