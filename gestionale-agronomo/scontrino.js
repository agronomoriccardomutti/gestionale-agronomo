/* Interpreta il testo letto (OCR) da uno scontrino della spesa: righe articolo, totale, data, negozio. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.Scontrino = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  const num = (s) => parseFloat(String(s).replace(/\./g, '').replace(',', '.'));
  const PREZZO = /(-?\d{1,4}[.,]\d{2})\s*(?:[A-Z]{1,2}|€|EUR)?\s*$/;
  // righe da ignorare: totali, pagamenti, intestazioni
  const SKIP = /\b(total[ei]?|subtotal[ei]?|resto|contant[ei]|carta|bancomat|pagament[oi]|iva|imponibile|sconto|buono|punti|saldo|arrotond|scontrino|document[oi]|cassa|cassiere|operatore|codice|tel\b|p\.?\s?iva|fiscale|grazie|arrivederci|importo|prezzo|descrizione|pz\b|nr\b|rt\b)/i;
  const REP = [
    ['Verdura', /zucchin|insalata|pomodor|carot|spinac|cipoll|broccol|cavol|finocch|melanzan|peperon|verdur|cetriol|fagiolin|lattuga|rucola|funghi|zucca|porr|sedano/i],
    ['Frutta', /banan|mela\b|mele\b|pere?\b|arancia|arance|limon|kiwi|fragol|pesca|pesche|albicocc|ciliegi|uva\b|frutta|mandarin|clementin/i],
    ['Legumi', /lenticch|ceci|fagioli|piselli|legum|fave\b|soia/i],
    ['Proteine', /pollo|tacchino|manzo|maiale|vitello|prosciutt|salmone|tonno|merluzz|pesce|uova|uovo|salsicc|bresaola|speck|hamburger|carne|petto|filett|gambero|orata|branzino|sgombro/i],
    ['Latticini', /latte|yogurt|formagg|mozzarell|ricotta|burro|parmigian|grana|panna|mascarpone|feta|stracchino|skyr|kefir/i],
    ['Cereali e pane', /pane|pasta|riso\b|farro|orzo|cracker|fette|biscott|farina|avena|cereal|grissin|piadin|spaghett|penne|fusilli|integral/i],
    ['Frutta secca e semi', /noci|mandorl|nocciol|pistacch|anacard|semi\b|arachid|frutta secca/i],
    ['Condimenti', /olio|aceto|sale\b|pepe\b|sugo|passata|spezie|maionese|senape|salsa|pesto|origano/i],
  ];
  const reparto = (n) => { for (const [r, re] of REP) if (re.test(n)) return r; return 'Altro'; };
  const pulisci = (s) => s.replace(/[|_~*•]+/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s\-.,:;0-9]{0,2}(?=[A-Za-zÀ-ú])/, '').trim();
  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const parole = (s) => norm(s).split(' ').filter((w) => w.length > 2 && !/^(kg|per|uht|bio|gr|ml|con|senza)$/.test(w));

  function parse(testo) {
    const righe = [], out = { negozio: '', data: '', totale: null, righe };
    const ls = String(testo || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const l of ls.slice(0, 6)) { if (!out.negozio && /[A-Za-z]{4,}/.test(l) && !/\d{2}[\/.\-]\d{2}/.test(l) && !PREZZO.test(l)) out.negozio = pulisci(l).slice(0, 40); }
    for (const l of ls) {
      const d = l.match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})\b/);
      if (d && !out.data) { const y = d[3].length === 2 ? '20' + d[3] : d[3]; const dd = y + '-' + d[2].padStart(2, '0') + '-' + d[1].padStart(2, '0'); if (+d[2] >= 1 && +d[2] <= 12 && +d[1] >= 1 && +d[1] <= 31) out.data = dd; }
      if (/^\W*total[ei]?\b(?!.*sub)/i.test(l) || /\btotale\s+(euro|complessivo|da pagare)/i.test(l)) { const m = l.match(PREZZO); if (m) out.totale = num(m[1]); }
    }
    for (const l of ls) {
      if (SKIP.test(l) || /^\W*$/.test(l)) continue;
      const m = l.match(PREZZO); if (!m) continue;
      const prezzo = num(m[1]); if (!(prezzo > 0) || prezzo > 500) continue;
      let nome = l.slice(0, m.index).trim(), qta = 1;
      const q1 = nome.match(/^(\d+)\s*[xX*]\s+/); if (q1) { qta = +q1[1]; nome = nome.slice(q1[0].length); }
      nome = nome.replace(/\s+\d+[.,]\d+\s*(?:kg|g|l|pz)?\s*[xX*]\s*\d+[.,]\d+\s*$/i, '').replace(/\s+\d+[.,]\d{2,3}\s*kg\s*$/i, '').replace(/\s+[xX*]\s*\d+[.,]\d+\s*$/, '');
      nome = nome.replace(/\s+\S{0,3}[.,]\d{2,3}\s*kg\b.*$/i, '').replace(/\s+kg\s*$/i, '');
      nome = pulisci(nome); if (nome.replace(/[^A-Za-zÀ-ú]/g, '').length < 3) continue;
      righe.push({ nome: nome.charAt(0) + nome.slice(1).toLowerCase(), prezzo, qta, reparto: reparto(nome) });
    }
    return out;
  }
  // articolo della lista che corrisponde alla riga dello scontrino (almeno una parola in comune)
  function trova(nome, lista) {
    const pw = parole(nome); if (!pw.length) return null; let best = null, bs = 0;
    for (const x of lista) { const lw = parole(x.nome); const c = lw.filter((w) => pw.some((p) => p === w || (p.length > 4 && (p.startsWith(w) || w.startsWith(p))))).length; if (c > bs) { bs = c; best = x; } }
    return bs ? best : null;
  }
  return { parse, reparto, trova, norm };
});
