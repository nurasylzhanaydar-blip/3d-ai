// Ғимараттың түрлері: жиынтықтар, күмбез бен мұнараның өлшемі.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { CHOICES, DEFAULTS, LIMITS, normalizeParams, validateChoice, validateParam } from '../public/js/params.js';
import {
  BUILDINGS,
  PARAPET_HEIGHT,
  PRESETS,
  applyBuilding,
  domeParts,
  hasDome,
  hasGate,
  hasParapet,
} from '../public/js/buildings.js';
import { buildHouse } from '../public/js/house.js';

test('түрлердің тізімі params.js-пен бірдей', () => {
  assert.deepEqual([...BUILDINGS], [...CHOICES.building]);
  assert.ok(BUILDINGS.includes(DEFAULTS.building));
  for (const kind of BUILDINGS) assert.ok(PRESETS[kind], kind);
});

test('әр жиынтықтағы мәндер шектің ішінде', () => {
  for (const kind of BUILDINGS) {
    for (const [name, value] of Object.entries(PRESETS[kind])) {
      if (LIMITS[name]) {
        const check = validateParam(name, String(value));
        assert.equal(check.ok, true, `${kind}.${name} = ${value}`);
      } else {
        assert.equal(validateChoice(name, value).ok, true, `${kind}.${name} = ${value}`);
      }
    }
  }
});

test('applyBuilding: түр ауысқанда сандар да ауысады', () => {
  const start = { ...DEFAULTS };
  const flat = applyBuilding(start, 'apartment');
  assert.equal(flat.building, 'apartment');
  assert.equal(flat.floors, PRESETS.apartment.floors);
  assert.equal(flat.roofType, 'flat');
  assert.ok(flat.length > start.length);
  // Бастапқы нысан өзгермейді.
  assert.equal(start.floors, DEFAULTS.floors);

  // Жиынтықта жоқ параметр сол күйінде қалады.
  const withCity = applyBuilding({ ...DEFAULTS, city: 'almaty' }, 'garage');
  assert.equal(withCity.city, 'almaty');

  // Белгісіз түр ештеңе өзгертпейді.
  assert.deepEqual(applyBuilding(start, 'сарай'), { ...start });
});

test('әр түрдің моделі дұрыс құрылады', () => {
  for (const kind of BUILDINGS) {
    const { params, rejected } = normalizeParams(applyBuilding({ ...DEFAULTS }, kind));
    assert.deepEqual(rejected, [], kind);
    const house = buildHouse(params);
    assert.equal(house.size.length, params.length, kind);
    assert.equal(house.size.width, params.width, kind);
    assert.equal(house.parts.length, params.floors, kind);
    assert.ok(house.top > 0, kind);
  }
});

test('түрлердің ерекшеліктері', () => {
  assert.equal(hasDome('mosque'), true);
  assert.equal(hasDome('house'), false);
  assert.equal(hasGate('warehouse'), true);
  assert.equal(hasGate('garage'), true);
  assert.equal(hasGate('house'), false);
  assert.equal(hasParapet('office'), true);
  assert.equal(hasParapet('bath'), false);
  assert.ok(PARAPET_HEIGHT > 0);
});

test('domeParts: күмбез ғимаратқа сыяды, мұнара одан биік', () => {
  const wallTop = 7;
  const { dome, minaret } = domeParts(PRESETS.mosque, wallTop);
  // Күмбездің диаметрі ғимараттың енінен аспайды.
  assert.ok(dome.radius * 2 < PRESETS.mosque.width, 'күмбез сыяды');
  assert.ok(dome.bottom > wallTop, 'күмбез қабырғаның үстінде');
  // Мұнара күмбезден биік.
  assert.ok(minaret.top > dome.bottom + dome.radius, 'мұнара биік');
  assert.ok(minaret.size > 0 && minaret.cap > 0);

  // Кішкентай ғимаратта да өлшемдер оң сан болады.
  const small = domeParts({ length: 6, width: 5 }, 3);
  assert.ok(small.dome.radius >= 2);
  assert.ok(small.minaret.top > 3);
});

test('парапет, күмбез, мұнара сызбада да, есепте де бар', async () => {
  const { sheets } = await import('../public/js/draw2d.js');
  const { estimate } = await import('../public/js/estimate.js');
  const { normalizeParams } = await import('../public/js/params.js');

  const { params } = normalizeParams(applyBuilding({ ...DEFAULTS }, 'mosque'));
  const house = buildHouse(params);

  // Қасбетте күмбез бен мұнара бар: олар қабырғаның үстінен биік тұрады.
  const facade = sheets(params, house).find((sheet) => sheet.id === 'facade-front');
  const wallTop = house.base + house.size.height;
  const above = facade.items.filter(
    (item) => item.kind === 'poly' && item.points.some(([, y]) => y > wallTop + 1),
  );
  assert.ok(above.length >= 2, 'күмбез бен мұнараның сұлбасы');

  // Есепте бөлек топ бар.
  const { groups } = estimate(params, house);
  const crown = groups.find((group) => group.key === 'estGroupCrown');
  assert.ok(crown, 'есепте парапет/күмбез тобы');
  const keys = crown.rows.map((r) => r.key);
  assert.ok(keys.includes('estDome') && keys.includes('estMinaret'));
  for (const r of crown.rows) assert.ok(r.value > 0, r.key);

  // Жеке үйде ол топ болмайды.
  const house2 = normalizeParams(applyBuilding({ ...DEFAULTS }, 'house')).params;
  assert.equal(estimate(house2).groups.find((group) => group.key === 'estGroupCrown'), undefined);

  // Офисте тек парапет болады.
  const office = normalizeParams(applyBuilding({ ...DEFAULTS }, 'office')).params;
  const officeCrown = estimate(office).groups.find((group) => group.key === 'estGroupCrown');
  assert.deepEqual(officeCrown.rows.map((r) => r.key), ['estParapet']);
});
