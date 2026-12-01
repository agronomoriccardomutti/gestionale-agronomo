/* Codici a barre e valutazione alimenti (valori per 100 g / 100 ml). Funzioni pure, testabili con Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Barcode = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  /* EAN-13/EAN-8/UPC-A/UPC-E: solo cifre, lunghezze valide e cifra di controllo (GS1) corretta (UPC-E non verificato) */
  function valido(code) {
    const c = String(code || '').replace(/\s+/g, '');
    if (!/^\d+$/.test(c) || ![8, 12, 13].includes(c.length)) return false;
    const d = c.split('').map(Number), chk = d.pop();
    let s = 0; for (let i = d.length - 1, k = 0; i >= 0; i--, k++) s += d[i] * (k % 2 === 0 ? 3 : 1);
    return (10 - (s % 10)) % 10 === chk;
  }
  const num = (x) => (x === '' || x == null || isNaN(+x) ? null : +x);
  /* Semaforo orientativo (non e' l'indice glicemico): 'v' verde, 'g' giallo, 'r' rosso, 'n' dati mancanti */
  function semaforo(p) {
    const z = num(p.zuccheri), c = num(p.carbo), f = num(p.fibre) || 0;
    if (z == null && c == null) return 'n';
    if ((z != null && z > 10) || (c != null && c > 50 && f < 5)) return 'r';
    if ((z == null || z <= 5) && c != null && c <= 20) return 'v';
    if (z != null && z <= 5 && c == null) return 'v';
    return 'g';
  }
  const SEM = { v: ['🟢', 'Adatto'], g: ['🟡', 'Con moderazione'], r: ['🔴', 'Da limitare'], n: ['⚪', 'Dati nutrizionali mancanti'] };
  /* Risposta di Open Food Facts -> prodotto semplice, oppure null se non trovato */
  function daOFF(j, barcode) {
    if (!j || j.status !== 1 || !j.product) return null;
    const p = j.product, n = p.nutriments || {};
    const r = (v) => (v == null || isNaN(+v) ? '' : Math.round(+v * 10) / 10);
    const nome = (p.product_name_it || p.product_name || '').trim();
    return { barcode, nome: nome || 'Prodotto ' + barcode, marca: (p.brands || '').split(',')[0].trim(), carbo: r(n.carbohydrates_100g), zuccheri: r(n.sugars_100g), fibre: r(n.fiber_100g), nutri: /^[a-e]$/i.test(p.nutriscore_grade || '') ? p.nutriscore_grade.toUpperCase() : '', quantita: p.quantity || '' };
  }
  return { valido, semaforo, SEM, daOFF };
});
