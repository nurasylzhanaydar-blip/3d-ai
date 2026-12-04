// Сілтемемен бөлісу: параметрлерді сілтемеге салу және қайтару.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULTS } from '../public/js/params.js';
import { decodeParams, encodeParams, shareUrl } from '../public/js/share.js';

const withDefaults = (extra = {}) => ({ ...DEFAULTS, ...extra });

test('бастапқы мәндер сілтемеге жазылмайды', () => {
  assert.equal(encodeParams(withDefaults()), '');
  assert.equal(encodeParams({}), '');
  assert.equal(shareUrl('http://localhost:3000/', withDefaults()), 'http://localhost:3000/');
});

test('өзгертілген мәндер ғана жазылады', () => {
  const text = encodeParams(withDefaults({ length: 12.5, roofType: 'hip' }));
  assert.equal(text, 'length=12.5&roofType=hip');
  // Түстің алдындағы # алынады (хэшпен шатаспау үшін).
  assert.equal(encodeParams(withDefaults({ wallColor: '#c8c0b0' })), 'wallColor=c8c0b0');
});

test('сілтемедегі мән қайта оқылады (толық айналым)', () => {
  const params = withDefaults({
    length: 14,
    width: 9.5,
    floors: 3,
    planShape: 'u',
    roofType: 'hip',
    city: 'almaty',
    wallColor: '#101010',
    trees: 9,
  });
  const url = shareUrl('http://localhost:3000/index.html', params);
  const back = decodeParams(url.split('#')[1]);
  assert.equal(back.found, true);
  assert.deepEqual(back.rejected, []);
  assert.deepEqual(back.params, params);
  // Ескі хэш алмастырылады, қайталанбайды.
  assert.equal(shareUrl('http://localhost:3000/#length=99', withDefaults({ length: 11 })), 'http://localhost:3000/#length=11');
});

test('жазылмаған параметрлер бастапқы мәнмен толады', () => {
  const back = decodeParams('length=20');
  assert.equal(back.params.length, 20);
  assert.equal(back.params.width, DEFAULTS.width);
  assert.equal(back.params.roofType, DEFAULTS.roofType);
});

test('бөтен немесе жарамсыз мән бағдарламаны бұзбайды', () => {
  assert.equal(decodeParams('').found, false);
  assert.equal(decodeParams(null).found, false);
  assert.equal(decodeParams('#').found, false);
  // Белгісіз ат еленбейді.
  assert.equal(decodeParams('hello=world').found, false);
  // Жарамсыз мән түзетіледі және rejected тізіміне түседі.
  const bad = decodeParams('length=999&roofType=сәулет');
  assert.equal(bad.found, true);
  assert.equal(bad.params.length, DEFAULTS.length);
  assert.deepEqual(bad.rejected.sort(), ['length', 'roofType']);
  // Бүлінген пайыздық белгілер мен теңдігі жоқ бөліктер өткізіліп жіберіледі.
  const broken = decodeParams('%E0%A4%A&floors=3&justtext');
  assert.equal(broken.params.floors, 3);
  assert.equal(broken.found, true);
});

test('хэштің алдындағы белгі маңызды емес', () => {
  for (const text of ['#floors=4', '?floors=4', 'floors=4']) {
    assert.equal(decodeParams(text).params.floors, 4, text);
  }
});
