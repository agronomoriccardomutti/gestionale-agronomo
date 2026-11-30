const test = require('node:test'); const assert = require('node:assert'); const G = require('../gcal.js');
const db = { classi: [{ id: 'c1', nome: '3A' }, { id: 'c2', nome: '3AB' }], verifiche: [{ id: 'v1', titolo: 'V01T', classe: 'c1', data: '2026-12-10', updated: '2026-11-30T10:00:00Z' }, { id: 'v2', titolo: 'V02', classe: 'c1', data: '' }], impegni: [{ id: 'i1', titolo: 'Verifica Genio 3A', tipo: 'Verifica', data: '2026-12-12', ora: '09:00' }, { id: 'i2', titolo: 'Collegio', tipo: 'Collegio docenti', data: '2026-12-13' }] };
test('elementi locali: solo verifiche e impegni di tipo Verifica con data', () => { const it = G.localItems(db); assert.deepStrictEqual(it.map((x) => x.key), ['verifiche:v1', 'impegni:i1']); assert.strictEqual(it[0].titolo, 'Verifica V01T – 3A'); });
test('evento: tutto il giorno (fine esclusa) oppure con orario', () => {
  const [a, b] = G.localItems(db); const x = G.eventBody(a), y = G.eventBody(b);
  assert.deepStrictEqual(x.start, { date: '2026-12-10' }); assert.deepStrictEqual(x.end, { date: '2026-12-11' });
  assert.strictEqual(y.start.dateTime, '2026-12-12T09:00:00'); assert.strictEqual(y.end.dateTime, '2026-12-12T10:00:00'); assert.strictEqual(y.extendedProperties.private.gestionale, 'impegni:i1');
});
test('classe nel titolo: vince il nome più lungo', () => { assert.strictEqual(G.matchClasse('Verifica 3AB scritto', db.classi), 'c2'); assert.strictEqual(G.matchClasse('Verifica 3A', db.classi), 'c1'); assert.strictEqual(G.matchClasse('Gita', db.classi), ''); });
test('piano: crea, importa, elimina, aggiorna', () => {
  const items = G.localItems(db);
  let p = G.plan(items, [{ id: 'g9', summary: 'Verifica 3A orale', start: { date: '2026-12-20' }, updated: 'x' }], []);
  assert.strictEqual(p.create.length, 2); assert.strictEqual(p.importNew.length, 1);
  const linked = items.map((i) => Object.assign({}, i, { gcalId: 'g' + i.id, gsync: 'u1', gat: '2026-12-01T00:00:00Z' }));
  const rem = [{ id: 'gv1', summary: 'Verifica V01T – 3A', start: { date: '2026-12-15' }, updated: 'u2', extendedProperties: { private: { gestionale: 'verifiche:v1' } } }, { id: 'gi1', summary: 'Verifica Genio 3A', start: { dateTime: '2026-12-12T09:00:00+01:00' }, updated: 'u1' }];
  p = G.plan(linked, rem, []); assert.strictEqual(p.pull.length, 1); assert.strictEqual(p.link.length, 1);
  p = G.plan(linked.slice(0, 1), [], []); assert.strictEqual(p.delLocal.length, 1);
  const orphan = [{ id: 'gx', summary: 'x', start: { date: '2026-12-01' }, extendedProperties: { private: { gestionale: 'verifiche:zz' } } }];
  assert.strictEqual(G.plan([], orphan, []).delRemote.length, 0);
  assert.strictEqual(G.plan([], orphan, [{ entity: 'verifiche', id: 'zz' }]).delRemote.length, 1);
});
