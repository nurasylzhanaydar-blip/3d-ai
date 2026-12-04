// Ғимараттың стилі: сырт келбеті.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { CHOICES, COLOR_PARAMS, DEFAULTS, LIMITS, validateChoice, validateColor, validateParam } from '../public/js/params.js';
import { STYLES, STYLE_PRESETS, applyStyle } from '../public/js/styles.js';
import { BUILDINGS, applyBuilding } from '../public/js/buildings.js';
import { buildHouse } from '../public/js/house.js';

test('стильдердің тізімі params.js-пен бірдей', () => {
  assert.deepEqual([...STYLES], [...CHOICES.style]);
  assert.ok(STYLES.includes(DEFAULTS.style));
  for (const style of STYLES) assert.ok(STYLE_PRESETS[style], style);
});

test('әр стильдегі мәндер жарамды', () => {
  for (const style of STYLES) {
    for (const [name, value] of Object.entries(STYLE_PRESETS[style])) {
      if (LIMITS[name]) assert.equal(validateParam(name, String(value)).ok, true, `${style}.${name}`);
      else if (COLOR_PARAMS.includes(name)) assert.equal(validateColor(value).ok, true, `${style}.${name}`);
      else assert.equal(validateChoice(name, value).ok, true, `${style}.${name}`);
    }
  }
});

test('стиль өлшемді де, түрді де өзгертпейді', () => {
  const start = applyBuilding({ ...DEFAULTS }, 'apartment');
  for (const style of STYLES) {
    const next = applyStyle(start, style);
    assert.equal(next.style, style);
    assert.equal(next.length, start.length, style);
    assert.equal(next.width, start.width, style);
    assert.equal(next.floors, start.floors, style);
    assert.equal(next.building, start.building, style);
    // Шатырдың түрі де сақталады: жазық шатыр жазық күйінде қалады.
    assert.equal(next.roofType, start.roofType, style);
  }
});

test('стильдер бір-бірінен көрінісі бойынша ажыратылады', () => {
  const base = { ...DEFAULTS };
  const looks = STYLES.map((style) => {
    const p = applyStyle(base, style);
    return [p.wallTexture, p.roofTexture, p.wallColor, p.roofPitch, p.windowWidth].join('|');
  });
  assert.equal(new Set(looks).size, STYLES.length, 'әр стильдің өз көрінісі болуы керек');
});

test('белгісіз стиль ештеңе өзгертпейді', () => {
  const start = { ...DEFAULTS };
  assert.deepEqual(applyStyle(start, 'готика'), { ...start });
});

test('әр түр мен әр стильдің қосындысы дұрыс модель береді', () => {
  for (const kind of BUILDINGS) {
    for (const style of STYLES) {
      const params = applyStyle(applyBuilding({ ...DEFAULTS }, kind), style);
      const house = buildHouse(params);
      assert.equal(house.size.length, params.length, `${kind}/${style}`);
      assert.ok(house.top > house.size.height - 0.01, `${kind}/${style}`);
    }
  }
});
