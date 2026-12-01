const test = require('node:test'), assert = require('node:assert');
const TS = require('../timesheet.js');
test('minuti e totale', () => {
  assert.equal(TS.minRiga({ dalle: '14:00', alle: '15:30' }), 90);
  assert.equal(TS.minRiga({ dalle: '15:00', alle: '14:00' }), 0);
  assert.equal(TS.minRiga({ dalle: '14:00' }), 0);
  assert.equal(TS.totMin([{ dalle: '14:00', alle: '16:00' }, { dalle: '09:00', alle: '09:45' }]), 165);
});
test('formato ore', () => { assert.equal(TS.fmtOre(120), '2h'); assert.equal(TS.fmtOre(165), "2h 45'"); assert.equal(TS.fmtOre(0), '0h'); });
test('anno scolastico', () => { assert.equal(TS.annoScol('2026-09-01'), '2026/2027'); assert.equal(TS.annoScol('2027-03-10'), '2026/2027'); assert.equal(TS.annoScol(''), ''); });
test('PDF generato (dati inventati)', async () => {
  const PDFLib = require('../vendor/pdf-lib.min.js');
  const righe = Array.from({ length: 13 }, (_, i) => ({ attivita: 'Attivita di prova ' + (i + 1), data: '2026-10-' + String(i + 1).padStart(2, '0'), dalle: '14:00', alle: '15:00' }));
  const b = await TS.build({ anno: '2026/2027', cognome: 'Rossi', nome: 'Mario', progetto: 'Progetto di prova', righe }, PDFLib);
  const doc = await PDFLib.PDFDocument.load(b);
  assert.equal(doc.getPageCount(), 2);
});
