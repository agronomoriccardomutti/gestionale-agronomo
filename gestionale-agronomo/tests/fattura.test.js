const test = require('node:test'); const assert = require('node:assert');
const L = require('../lib.js');
const base = { prefisso: 'FPR', numero: 6, anno: 2026, data: '2026-12-21', progressivo: '26006', compenso: 880, rimborso: 407.2, bollo: 2,
  fornitore: { nome: 'Mario', cognome: 'Rossi', cf: 'RSSMRA80A01H501Z', piva: '12345678903', indirizzo: 'Via Prova 1', cap: '15046', comune: 'Test', prov: 'AL', iban: 'IT00X0000000000000000000000', banca: 'Banca' },
  cliente: { den: 'Cliente & Figli SRL', piva: '01234567897', indirizzo: 'Via X', cap: '95037', comune: 'Y', prov: 'CT', codDest: 'ABC1234' } };
test('fattura elettronica: totali con EPAP 4% sul bollo incluso', () => {
  const t = L.fpaTotali(base);
  assert.equal(t.base, 1289.2); assert.equal(t.cassa, 51.57); assert.equal(t.totale, 1340.77);
});
test('fattura elettronica: XML con bollo virtuale, cassa TC18, nature N2.1/N2.2 e caratteri escapati', () => {
  const x = L.buildFatturaPA(base);
  assert.match(x, /<Numero>FPR 6\/26<\/Numero>/); assert.match(x, /<BolloVirtuale>SI<\/BolloVirtuale>/); assert.match(x, /<TipoCassa>TC18<\/TipoCassa>/);
  assert.match(x, /<ImportoTotaleDocumento>1340\.77<\/ImportoTotaleDocumento>/); assert.match(x, /Cliente &amp; Figli SRL/); assert.equal((x.match(/<DettaglioLinee>/g) || []).length, 3);
});
test('fattura elettronica: senza EPAP e senza bollo niente cassa né bollo', () => {
  const x = L.buildFatturaPA({ ...base, epap: false, bollo: 0, rimborso: 0 });
  assert.doesNotMatch(x, /DatiCassaPrevidenziale/); assert.doesNotMatch(x, /DatiBollo/); assert.match(x, /<ImportoTotaleDocumento>880\.00<\/ImportoTotaleDocumento>/);
});
