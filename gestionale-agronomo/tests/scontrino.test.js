const test = require('node:test'); const assert = require('node:assert');
const S = require('../scontrino.js');
const T = `SUPERMERCATO COOP ALLEANZA
VIA ROMA 12 ALESSANDRIA
05/12/2026   11:42
LATTE INTERO UHT 1L          1,29
PANE INTEGRALE 500G          2,10
ZUCCHINE kg 0,850 x 2,49      2,12
PETTO POLLO 0,420KG          5,04
2 x YOGURT GRECO 0% 170G         0,99
OLIO EVO 1L                  7,90
SUBTOTALE                   19,44
TOTALE EURO                 19,44
CONTANTI                    30,00
RESTO                       10,56`;
test('parse scontrino', () => {
  const r = S.parse(T);
  assert.equal(r.data, '2026-12-05');
  assert.equal(r.totale, 19.44);
  assert.match(r.negozio, /COOP/i);
  assert.equal(r.righe.length, 6);
  assert.deepEqual(r.righe.map((x) => x.prezzo), [1.29, 2.1, 2.12, 5.04, 0.99, 7.9]);
  assert.equal(r.righe[2].nome.toLowerCase().startsWith('zucchine'), true);
  assert.equal(r.righe[4].qta, 2);
  assert.equal(r.righe[3].nome, 'Petto pollo');
  assert.equal(r.righe[2].nome, 'Zucchine');
  assert.ok(!r.righe.some((x) => /total|resto|contant/i.test(x.nome)));
});
test('reparti e abbinamento alla lista', () => {
  assert.equal(S.reparto('PETTO POLLO'), 'Proteine'); assert.equal(S.reparto('YOGURT GRECO'), 'Latticini'); assert.equal(S.reparto('XYZ'), 'Altro');
  const lista = [{ nome: 'Yogurt greco' }, { nome: 'Zucchine' }, { nome: 'Lenticchie' }];
  assert.equal(S.trova('YOGURT GRECO 0% 170G', lista).nome, 'Yogurt greco');
  assert.equal(S.trova('Zucchine kg', lista).nome, 'Zucchine');
  assert.equal(S.trova('Detersivo piatti', lista), null);
});
