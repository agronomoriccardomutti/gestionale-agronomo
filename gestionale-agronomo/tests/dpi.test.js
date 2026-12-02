const test = require('node:test'); const assert = require('node:assert');
const D = require('../dpi.js'); const Q = require('../quaderno.js');
const campi = [{ idc: 'C1', coltura: 'Pesco', ha: 1, particelle: 'X 1/2', tipologia: 'Fruttifero' }, { idc: 'C2', coltura: 'Nocciolo', ha: 1 }];
const prodotti = [{ nome: 'Fungo A', sostanza: 'Tebuconazolo', unita: 'l' }, { nome: 'Fungo B', sostanza: 'Difenoconazolo', unita: 'l' }, { nome: 'Insetto', sostanza: 'Acetamiprid', unita: 'l' }, { nome: 'Rame X', sostanza: 'Ossicloruro di rame', unita: 'kg' }, { nome: 'Gli', sostanza: 'Glifosate', unita: 'l' }, { nome: 'Pendi', sostanza: 'Pendimetalin', unita: 'l' }, { nome: 'Oxi', sostanza: 'Oxifluorfen', unita: 'l' }, { nome: 'Isox', sostanza: 'Isoxaben', unita: 'l' }];
const T = (id, campo, data, avv, prodotto, extra) => Object.assign({ id, campo, data, avversita: avv, prodotto, fase: 'Piena fioritura' }, extra);
test('colture riconosciute', () => { assert.equal(D.colturaDi('Pesco nettarina'), 'Pesco'); assert.equal(D.colturaDi('Albicocco'), 'Albicocco'); assert.equal(D.colturaDi('Prato'), null); });
test('riconoscimento sostanze', () => { assert.deepEqual(D.saDi('Tebuconazolo + zolfo'), ['zolfo', 'tebuco']); assert.ok(D.saDi('Ossicloruro di rame').includes('rame')); assert.ok(!D.saDi('Polisolfuro di calcio').includes('zolfo')); });
test('IBE max 2 e sostanza non ammessa', () => {
  const tr = [T('1', 'C1', '2026-04-01', 'Monilia', 'Fungo A'), T('2', 'C1', '2026-04-10', 'Monilia', 'Fungo B'), T('3', 'C1', '2026-04-20', 'Monilia', 'Fungo A'), T('4', 'C1', '2026-05-01', 'Afide verde', 'Fungo A')];
  const r = D.controlla({ campi, prodotti, trattamenti: tr });
  assert.ok(r.some((x) => x.t.id === '3' && /IBE/.test(x.msg)));
  assert.ok(r.some((x) => x.t.id === '4' && /non ammessa/.test(x.msg)));
  assert.ok(!r.some((x) => x.t.id === '1' || x.t.id === '2'));
});
test('limite sostanza e avversità, anno separato', () => {
  const tr = [T('1', 'C1', '2026-05-01', 'Afide verde', 'Insetto'), T('2', 'C1', '2026-06-01', 'Afide verde', 'Insetto'), T('3', 'C1', '2026-07-01', 'Afide verde', 'Insetto'), T('4', 'C1', '2027-05-01', 'Afide verde', 'Insetto')];
  const r = D.controlla({ campi, prodotti, trattamenti: tr });
  assert.deepEqual(r.map((x) => x.t.id), ['3']);
});
test('rame solo in vegetazione', () => {
  const tr = [1, 2, 3, 4, 5].map((i) => T('r' + i, 'C1', '2026-0' + (i + 3) + '-01', 'Corineo', 'Rame X', { fase: 'Accrescimento frutto - BBCH 71-79' })).concat([T('w', 'C1', '2026-11-20', 'Corineo', 'Rame X', { fase: 'Caduta foglie - BBCH 93-95' })]);
  const r = D.controlla({ campi, prodotti, trattamenti: tr });
  assert.deepEqual(r.map((x) => x.t.id), ['r5']);
});
test('diserbo: glifosate, candidate, non ammesse sul nocciolo', () => {
  const dis = 'Infestanti graminacee e dicotiledoni';
  const r = D.controlla({ campi, prodotti, trattamenti: [T('g1', 'C1', '2026-03-01', dis, 'Gli', { doseHa: 6 }), T('g2', 'C1', '2026-06-01', dis, 'Gli', { doseHa: 4 }), T('p', 'C2', '2026-03-01', dis, 'Pendi'), T('o', 'C2', '2026-04-01', dis, 'Oxi'), T('i', 'C2', '2026-04-02', dis, 'Isox')] });
  assert.ok(r.some((x) => x.t.id === 'g2' && /Glifosate/.test(x.msg)));
  assert.ok(r.some((x) => x.t.id === 'o' && /candidate/.test(x.msg)));
  assert.ok(r.some((x) => x.t.id === 'i' && /non ammesso/.test(x.msg)));
  assert.ok(!r.some((x) => x.t.id === 'p'));
});
test('quaderno.checks include il disciplinare con riferimento al campo da correggere', () => {
  const d = { azienda: {}, campi, prodotti, acquisti: [], semine: [], trattamenti: [T('4', 'C1', '2026-05-01', 'Afide verde', 'Fungo A')] };
  const c = Q.checks(d).filter((x) => x.doc === 'Disciplinare');
  assert.equal(c.length, 1); assert.equal(c[0].ref.f, 'prodotto'); assert.equal(c[0].ref.e, 'qcTrattamenti');
});
test('aiuto per avversità', () => { assert.match(D.aiuto('Nocciolo', 'Balanino'), /etofenprox/); assert.equal(D.aiuto('Pesco', 'Inesistente'), ''); });
