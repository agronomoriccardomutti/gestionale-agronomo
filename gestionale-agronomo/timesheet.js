/* Time sheet "Attivita' oltre orario d'obbligo": calcolo ore e PDF sul modello della scuola. Funzioni pure, testabili con Node.
   build(d, PDFLib): d = { anno, cognome, nome, progetto, dirigente, righe:[{attivita,data,dalle,alle}] } */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TimeSheet = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const fdn = (s) => { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-'); return d + '/' + m + '/' + y; };
  const mins = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  /* minuti di una riga (0 se mancano gli orari o la fine precede l'inizio) */
  const minRiga = (r) => { const a = mins(r.dalle), b = mins(r.alle); return a != null && b != null && b > a ? b - a : 0; };
  const totMin = (rr) => rr.reduce((t, r) => t + minRiga(r), 0);
  /* 90 min -> "1h 30'" ; 120 -> "2h" ; 0 -> "0h" */
  const fmtOre = (m) => { const h = Math.floor(m / 60), mm = m % 60; return h + 'h' + (mm ? ' ' + String(mm).padStart(2, '0') + "'" : ''); };
  /* anno scolastico di una data: da settembre in poi = anno/anno+1 */
  const annoScol = (s) => { const y = +String(s || '').slice(0, 4), m = +String(s || '').slice(5, 7); if (!y) return ''; return m >= 9 ? y + '/' + (y + 1) : (y - 1) + '/' + y; };
  const PER_PAG = 10;

  async function build(d, PDFLib) {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const pdf = await PDFDocument.create();
    const F = await pdf.embedFont(StandardFonts.Helvetica), FB = await pdf.embedFont(StandardFonts.HelveticaBold);
    const INK = rgb(0.1, 0.1, 0.1), LINE = rgb(0.25, 0.25, 0.25);
    const san = (t) => String(t == null ? '' : t).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[^\x20-\x7e -ÿ€–—]/g, '?');
    const righe = (d.righe || []).slice().sort((a, b) => (a.data || '').localeCompare(b.data || '') || (a.dalle || '').localeCompare(b.dalle || ''));
    const pagine = Math.max(1, Math.ceil(righe.length / PER_PAG));
    const anno = d.anno || '';
    for (let p = 0; p < pagine; p++) {
      const pg = pdf.addPage([595.28, 841.89]); const W = 595.28, H = 841.89, L = 40, R = W - 40;
      const T = (s, x, y, z = 10, f = F) => pg.drawText(san(s), { x, y, size: z, font: f, color: INK });
      const TC = (s, xc, y, z = 10, f = F) => T(s, xc - f.widthOfTextAtSize(san(s), z) / 2, y, z, f);
      const box = (x, y, w, h) => pg.drawRectangle({ x, y, width: w, height: h, borderColor: LINE, borderWidth: 0.8 });
      const fit = (s, f, z, w) => { let t = san(s); while (t.length > 1 && f.widthOfTextAtSize(t, z) > w) t = t.slice(0, -1); return t; };
      TC('TIME SHEET', W / 2, H - 70, 11, FB);
      // intestazione
      box(L, H - 150, R - L, 62); pg.drawLine({ start: { x: L, y: H - 110 }, end: { x: R, y: H - 110 }, thickness: 0.8, color: LINE });
      TC("ATTIVITA' OLTRE ORARIO D'OBBLIGO A.S. " + anno, W / 2, H - 104, 11, FB);
      T('COGNOME: ' + (d.cognome || ''), L + 6, H - 124, 10, FB); T('NOME: ' + (d.nome || ''), L + (R - L) * 0.55, H - 124, 10, FB);
      pg.drawLine({ start: { x: L + (R - L) * 0.55 - 6, y: H - 110 }, end: { x: L + (R - L) * 0.55 - 6, y: H - 130 }, thickness: 0.8, color: LINE });
      pg.drawLine({ start: { x: L, y: H - 130 }, end: { x: R, y: H - 130 }, thickness: 0.8, color: LINE });
      T('INCARICO per progetto : ' + (d.progetto || ''), L + 6, H - 145, 10, FB);
      // tabella
      const cols = [{ l: 'Attività svolta', w: 175 }, { l: 'Data', w: 62 }, { l: 'dalle ore', w: 62 }, { l: 'alle ore', w: 62 }, { l: 'firma', w: R - L - 361 }];
      const top = H - 185, hh = 28, rh = 29; let x = L;
      pg.drawRectangle({ x: L, y: top - hh, width: R - L, height: hh, borderColor: LINE, borderWidth: 0.8 });
      for (const c of cols) { TC(c.l, x + c.w / 2, top - 18, 10, FB); x += c.w; if (x < R - 1) pg.drawLine({ start: { x, y: top }, end: { x, y: top - hh - rh * PER_PAG }, thickness: 0.8, color: LINE }); }
      const part = righe.slice(p * PER_PAG, (p + 1) * PER_PAG);
      for (let i = 0; i < PER_PAG; i++) {
        const yy = top - hh - rh * (i + 1); pg.drawRectangle({ x: L, y: yy, width: R - L, height: rh, borderColor: LINE, borderWidth: 0.8 });
        const r = part[i]; if (!r) continue; let cx = L;
        const cell = [r.attivita, fdn(r.data), r.dalle, r.alle, ''];
        cols.forEach((c, k) => { if (cell[k]) { if (k === 0) T(fit(cell[k], F, 9, c.w - 8), cx + 4, yy + 10, 9); else TC(cell[k], cx + c.w / 2, yy + 10, 9); } cx += c.w; });
      }
      // totale
      const ty = top - hh - rh * PER_PAG - 40, tot = p === pagine - 1 ? totMin(righe) : totMin(part);
      box(L, ty - 24, 345, 28); pg.drawLine({ start: { x: L + 255, y: ty + 4 }, end: { x: L + 255, y: ty - 24 }, thickness: 0.8, color: LINE });
      T('Totale ore oltre orario d\'obbligo:', L + 18, ty - 14, 10, FB);
      TC(fmtOre(tot), L + 300, ty - 14, 10, FB);
      if (pagine > 1) T('Pagina ' + (p + 1) + ' di ' + pagine + (p < pagine - 1 ? ' (totale parziale)' : ' (totale complessivo)'), R - 190, ty - 14, 8);
      T('Visto:', L, ty - 60, 10, FB);
      T('Il Dirigente Scolastico', L, ty - 90, 10, FB); if (d.dirigente) T('(' + d.dirigente + ')', L, ty - 104, 10, FB);
    }
    return pdf.save();
  }
  return { build, minRiga, totMin, fmtOre, annoScol, mins, PER_PAG };
});
