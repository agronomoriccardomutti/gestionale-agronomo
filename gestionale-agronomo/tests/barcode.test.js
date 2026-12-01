const test = require('node:test'), assert = require('node:assert');
const B = require('../barcode.js');
test('cifra di controllo', () => {
  assert.equal(B.valido('4006381333931'), true);
  assert.equal(B.valido('4006381333932'), false);
  assert.equal(B.valido('96385074'), true);
  assert.equal(B.valido('12345'), false);
  assert.equal(B.valido('40063813339a1'), false);
});
test('semaforo', () => {
  assert.equal(B.semaforo({ carbo: 4, zuccheri: 3, fibre: 2 }), 'v');       // verdura / yogurt
  assert.equal(B.semaforo({ carbo: 62, zuccheri: 3, fibre: 8 }), 'g');      // pasta integrale
  assert.equal(B.semaforo({ carbo: 72, zuccheri: 3, fibre: 3 }), 'r');      // pasta raffinata
  assert.equal(B.semaforo({ carbo: 11, zuccheri: 10.6, fibre: 0 }), 'r');   // bibita zuccherata
  assert.equal(B.semaforo({ carbo: 0, zuccheri: 0 }), 'v');                 // bevanda senza zuccheri
  assert.equal(B.semaforo({ carbo: '', zuccheri: '' }), 'n');
});
test('risposta Open Food Facts', () => {
  const p = B.daOFF({ status: 1, product: { product_name: 'Prodotto di prova', brands: 'Marca A, Marca B', nutriscore_grade: 'b', nutriments: { carbohydrates_100g: 12.34, sugars_100g: 1.2, fiber_100g: 6 } } }, '123');
  assert.deepEqual([p.nome, p.marca, p.carbo, p.zuccheri, p.fibre, p.nutri], ['Prodotto di prova', 'Marca A', 12.3, 1.2, 6, 'B']);
  assert.equal(B.daOFF({ status: 0 }, '1'), null);
});
