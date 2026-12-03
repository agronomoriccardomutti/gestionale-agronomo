const test = require('node:test'); const assert = require('node:assert');
const A = require('../automazioni.js');
test('orari: lun-ven, liste, mese', () => {
  assert.deepEqual(A.orariDelGiorno('0 7 * * 1-5', '2026-12-04'), ['07:00']); // venerdì
  assert.deepEqual(A.orariDelGiorno('0 7 * * 1-5', '2026-12-05'), []); // sabato
  assert.deepEqual(A.orariDelGiorno('30 7,12,18 * * *', '2026-12-03'), ['07:30', '12:30', '18:30']);
  assert.deepEqual(A.orariDelGiorno('17 11 24,25 * *', '2026-12-24'), ['11:17']);
  assert.deepEqual(A.orariDelGiorno('17 11 24,25 * *', '2026-12-23'), []);
  assert.equal(A.orariDelGiorno('5 8-20 * * *', '2026-12-03').length, 13);
});
test('frasi leggibili', () => {
  assert.equal(A.quando('0 7 * * 1-5'), 'lun–ven alle 07:00');
  assert.equal(A.quando('30 7 * * 1'), 'ogni lun alle 07:30');
  assert.equal(A.quando('17 11 24,25 * *'), 'il 24 e 25 del mese alle 11:17');
  assert.equal(A.quando('5 8-20 * * *'), 'ogni giorno ogni ora dalle 08:00 alle 20:00');
});
test('oggi: salta le automazioni in pausa e ordina per ora', () => {
  const r = A.oggi('2026-12-03');
  assert.ok(r.length > 8);
  assert.ok(!r.some((x) => !x.a.on));
  assert.ok(r.every((x, i) => !i || r[i - 1].ora <= x.ora));
  assert.ok(r.find((x) => x.a.id === 'hap').molte);
  assert.ok(!A.oggi('2026-12-05').some((x) => x.a.id === 'sc-mat')); // sabato
});
test('nessun dato personale nell\'elenco', () => {
  const s = JSON.stringify(A.LISTA);
  assert.ok(!/@|\bIT\d{2}\b|\d{4}\s?€|trig_/.test(s));
});
