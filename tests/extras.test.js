// Цоколь, кіреберіс, терраса және балкон.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BALCONY_TOP,
  DEFAULTS,
  GARAGE_WALL,
  HEADROOM,
  LANDING_DEPTH,
  MIN_GARAGE_WALL,
  OPENING_GAP,
  POST,
  RAILING_HEIGHT,
  ROOF_THICKNESS,
  STEP_TREAD,
  TERRACE_ROOF,
  balconyFloors,
  balconyToValue,
  buildHouse,
  dimensionLines,
  facades,
  figureSpotPlan,
  layoutExtras,
  layoutOpenings,
  measureParts,
  normalizeParams,
  pieceBounds,
  porchCeiling,
  stairs,
} from '../public/js/house.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const withDefaults = (extra = {}) => ({ ...DEFAULTS, ...extra });

function plan(params) {
  const house = buildHouse(params);
  const layout = layoutOpenings(params, house);
  return { house, layout, extras: layoutExtras(params, house, layout) };
}

const itemOf = (extras, id) => extras.items.find((item) => item.id === id);
const boxes = (item, material) => item.pieces.filter((piece) => piece.kind === 'box' && piece.material === material);
const bottomOf = (piece) => piece.center[1] - piece.size[1] / 2;
const topOf = (piece) => piece.center[1] + piece.size[1] / 2;

test('цоколь: үй цокольдің үстінде тұрады, биіктігі жерден есептеледі', () => {
  const params = { length: 10, width: 8, floors: 2, floorHeight: 3, plinthHeight: 0.6 };
  const house = buildHouse(params);
  const measured = measureParts(house.parts);
  assert.equal(house.base, 0.6);
  assert.ok(close(measured.min[1], 0.6) && close(measured.max[1], 6.6));
  assert.deepEqual(house.size, { length: 10, width: 8, height: 6 }); // қабырғалардың өзі өзгермейді
  assert.ok(close(buildHouse({ ...params, roofType: 'flat' }).top, 0.6 + 6 + 0.25));
  // Цоколь берілмесе, бұрынғыдай жерде тұрады.
  assert.equal(buildHouse({ length: 10, width: 8, floors: 2, floorHeight: 3 }).base, 0);
});

test('stairs: сатылар саны мен биіктігі цокольге сай', () => {
  assert.deepEqual(stairs(0), { risers: 0, rise: 0 });
  assert.deepEqual(stairs(0.6), { risers: 4, rise: 0.15 });
  assert.equal(stairs(0.1).risers, 1); // алаңның өзі ғана
  for (const height of [0.3, 0.45, 0.9, 1.2, 1.5]) {
    const { risers, rise } = stairs(height);
    assert.ok(close(risers * rise, height), String(height));
    assert.ok(rise >= 0.12 && rise <= 0.2, `${height}: ${rise}`);
  }
});

test('кіреберіс: есіктің алдындағы алаң, баспалдақ және шатырша', () => {
  const { layout, extras } = plan(withDefaults({ porch: 'canopy', plinthHeight: 0.6 }));
  const porch = itemOf(extras, 'porch');
  const { door } = layout;
  assert.equal(porch.wall, 'front');

  const [landing, ...steps] = boxes(porch, 'plinth');
  assert.ok(close(topOf(landing), 0.6) && close(bottomOf(landing), 0));
  assert.ok(close(landing.center[0], door.u)); // есіктің қарсысында
  assert.ok(close(landing.size[0], door.width + 1)); // есіктен екі жаққа 0,5 м
  assert.ok(close(landing.size[2], LANDING_DEPTH));
  // 4 саты × 0,15 м: алаң — ең жоғарғысы, қалған үшеуі сыртқа қарай түседі.
  assert.equal(steps.length, 3);
  steps.forEach((step, i) => {
    assert.ok(close(topOf(step), 0.6 - (i + 1) * 0.15));
    assert.ok(close(step.center[2], LANDING_DEPTH + (i + 0.5) * STEP_TREAD));
  });
  assert.deepEqual(extras.porch, { type: 'canopy', onTerrace: false, canopy: true, risers: 4, rise: 0.15, width: 2 });

  // Шатырша есіктен жоғары, бірақ қабат төбесінен төмен; тіреулер алаңда тұр.
  const [canopy] = boxes(porch, 'roof');
  assert.ok(bottomOf(canopy) > door.bottom + door.height);
  assert.ok(topOf(canopy) <= porchCeiling(DEFAULTS, buildHouse(DEFAULTS)) + 1e-9);
  for (const post of boxes(porch, 'post')) {
    assert.ok(close(bottomOf(post), 0.6) && close(topOf(post), bottomOf(canopy)));
  }

  // «Баспалдақ» таңдалса шатырша жоқ, «жоқ» таңдалса кіреберіс те жоқ.
  assert.equal(boxes(itemOf(plan(withDefaults({ porch: 'steps' })).extras, 'porch'), 'roof').length, 0);
  assert.equal(itemOf(plan(withDefaults({ porch: 'none' })).extras, 'porch'), undefined);
  // Цоколь жоқ болса, баспалдақ та жоқ, тек шатырша.
  const flat = itemOf(plan(withDefaults({ plinthHeight: 0 })).extras, 'porch');
  assert.equal(boxes(flat, 'plinth').length, 0);
  assert.equal(boxes(flat, 'roof').length, 1);
});

test('кіреберіс: бір қабатты үйде шатырша үйдің шатыры шығыңқысының астында қалады', () => {
  const params = withDefaults({ floors: 1, roofType: 'gable', roofPitch: 45, roofOverhang: 0.5 });
  const { house, extras } = plan(params);
  const [canopy] = boxes(itemOf(extras, 'porch'), 'roof');
  // Шығыңқының астыңғы шеті: қабырғаның үсті − шығыңқы × tg(еңіс).
  const eave = house.base + house.size.height - 0.5 * Math.tan(Math.PI / 4);
  assert.ok(topOf(canopy) < eave);
  // Шатыршаға орын жоқ болса, ол салынбайды және ескерту шығады.
  const tight = plan(withDefaults({ floors: 1, roofType: 'hip', roofPitch: 60, roofOverhang: 1.5 }));
  assert.equal(boxes(itemOf(tight.extras, 'porch'), 'roof').length, 0);
  assert.ok(tight.extras.warnings.some((w) => w.key === 'warnCanopy' && w.topic === 'door'));
});

test('балкон: таңдалған қабатта, еденмен бір деңгейде, қоршауы бар', () => {
  const params = withDefaults({ floors: 3, balconyWall: 'back', balconyFloor: 3, balconyWidth: 4, balconyDepth: 1.5 });
  const { house, layout, extras } = plan(params);
  const balcony = itemOf(extras, 'balcony');
  assert.equal(balcony.wall, 'back');
  const [slab] = boxes(balcony, 'walls');
  const level = house.base + 2 * house.floorHeight;
  assert.ok(close(topOf(slab), level));
  assert.ok(close(slab.size[0], 4) && close(slab.size[2], 1.5));
  // Қоршаудың биіктігі — еденнен 1 м.
  const rails = boxes(balcony, 'rail');
  assert.ok(close(Math.max(...rails.map(topOf)), level + RAILING_HEIGHT));
  assert.equal(boxes(balcony, 'glass').length, 3);

  // Балкон есігі сол қабатта, терезелер онымен қабаттаспайды.
  const door = layout.balcony.door;
  assert.equal(door.kind, 'balconyDoor');
  assert.equal(door.floor, 3);
  assert.ok(close(door.bottom, level));
  for (const opening of layout.openings) {
    if (opening.kind !== 'window' || opening.wall !== 'back' || opening.floor !== 3) continue;
    const gap = Math.abs(opening.u - door.u) - (opening.width + door.width) / 2;
    assert.ok(gap >= OPENING_GAP - 1e-9);
  }
  assert.deepEqual(extras.balcony, { wall: 'back', floor: 3, width: 4, depth: 1.5, count: 1, lastFloor: 3 });
});

test('балкон: «қай қабаттан – қай қабатқа дейін» аралығындағы әр қабатта тұрады', () => {
  const params = withDefaults({
    floors: 5,
    balconyWall: 'front',
    balconyFloor: 2,
    balconyTo: 5,
    balconyWidth: 3,
  });
  const { house, layout, extras } = plan(params);
  // 2-ден 5-ке дейін — төрт балкон.
  assert.equal(layout.balconies.length, 4);
  assert.deepEqual(layout.balconies.map((one) => one.floor), [2, 3, 4, 5]);
  assert.equal(extras.balcony.count, 4);
  assert.equal(extras.balcony.lastFloor, 5);

  // Әр балконның өз есігі бар, әрқайсысы өз қабатында.
  const doors = layout.openings.filter((one) => one.kind === 'balconyDoor');
  assert.deepEqual(doors.map((one) => one.floor), [2, 3, 4, 5]);
  // Балкондар бірінің үстінде бірі тұр: биіктігі қабаттың биіктігіне тең қадаммен өседі.
  const slabs = extras.items
    .filter((item) => item.id === 'balcony')
    .map((item) => item.pieces.find((piece) => piece.material === 'walls').center[1]);
  for (let i = 1; i < slabs.length; i += 1) {
    assert.ok(Math.abs(slabs[i] - slabs[i - 1] - house.floorHeight) < 0.01, 'қадам');
  }

  // Бір ғана балкон (әдепкі) бұрынғыша істейді.
  const one = plan(withDefaults({ floors: 5, balconyWall: 'front', balconyFloor: 2 }));
  assert.equal(one.layout.balconies.length, 1);
  assert.equal(one.extras.balcony.count, 1);

  // Ортасындағы аралық: 3-тен 4-ке дейін.
  const middle = plan(withDefaults({ floors: 9, balconyWall: 'front', balconyFloor: 3, balconyTo: 4 }));
  assert.deepEqual(middle.layout.balconies.map((b) => b.floor), [3, 4]);
  assert.deepEqual([middle.extras.balcony.floor, middle.extras.balcony.lastFloor], [3, 4]);

  // «Қай қабатқа дейін» «қай қабаттан» кем болса — бір ғана балкон, сол «қай қабаттан» жазылғанда.
  const backwards = plan(withDefaults({ floors: 9, balconyWall: 'front', balconyFloor: 6, balconyTo: 3 }));
  assert.deepEqual(backwards.layout.balconies.map((b) => b.floor), [6]);

  // «Ең жоғарғы қабатқа дейін» (BALCONY_TOP): үйдің биіктігіне қарай өзі өзгереді.
  for (const floors of [3, 9, 12]) {
    const top = plan(withDefaults({ floors, balconyWall: 'front', balconyFloor: 2, balconyTo: BALCONY_TOP }));
    assert.equal(top.layout.balconies.length, floors - 1, `${floors} қабат`);
    assert.equal(top.layout.balconies.at(-1).floor, floors);
  }
});

test('балкон: қабат аралығының ережелері (balconyFloors, balconyToValue, ескі жобалар)', () => {
  assert.deepEqual(balconyFloors({ floors: 9, balconyFloor: 2, balconyTo: 5 }), { from: 2, to: 5 });
  assert.deepEqual(balconyFloors({ floors: 9, balconyFloor: 2, balconyTo: BALCONY_TOP }), { from: 2, to: 9 });
  assert.deepEqual(balconyFloors({ floors: 9, balconyFloor: 7, balconyTo: 3 }), { from: 7, to: 7 });
  assert.deepEqual(balconyFloors({ floors: 4, balconyFloor: 6, balconyTo: 8 }), { from: 4, to: 4 });

  // Ең жоғарғы қабатқа жеткен сан «ең жоғарғыға дейін» болып сақталады.
  assert.equal(balconyToValue(9, 9), BALCONY_TOP);
  assert.equal(balconyToValue(12, 9), BALCONY_TOP);
  assert.equal(balconyToValue(5, 9), 5);

  // Бұрын «әр қабатта» деп сақталған жоба ашылғанда да балкондар әр қабатта тұрады.
  assert.equal(normalizeParams({ balconyRows: 'all' }).params.balconyTo, BALCONY_TOP);
  assert.equal(normalizeParams({ balconyRows: 'one' }).params.balconyTo, DEFAULTS.balconyTo);
  assert.equal(normalizeParams({ balconyRows: 'all', balconyTo: 4 }).params.balconyTo, 4);
  assert.equal(normalizeParams({ balconyTo: 40 }).rejected.includes('balconyTo'), true);
});

test('балкон: бір қабатты үйде жоқ, артық қабат пен ұзындық түзетіледі', () => {
  const single = plan(withDefaults({ floors: 1, balconyWall: 'front' }));
  assert.equal(itemOf(single.extras, 'balcony'), undefined);
  assert.deepEqual(single.layout.warnings.map((w) => w.key), ['warnBalconyFloors']);

  const high = plan(withDefaults({ floors: 2, balconyWall: 'front', balconyFloor: 4 }));
  assert.equal(high.layout.balcony.floor, 2);
  assert.ok(high.layout.warnings.some((w) => w.key === 'warnBalconyFloor' && w.vars.floor === 2));

  const wide = plan(withDefaults({ width: 4, balconyWall: 'left', balconyWidth: 8 }));
  assert.equal(wide.layout.balcony.width, 3.4); // 4 − 2 × 0,3
  assert.ok(wide.layout.warnings.some((w) => w.key === 'warnBalconyWidth' && w.topic === 'extras'));
});

test('терраса: еден цокольмен бір деңгейде, есік террасаға шығады', () => {
  const params = withDefaults({ terraceWall: 'front', terraceWidth: 6, terraceDepth: 3, doorPosition: 'right' });
  const { layout, extras } = plan(params);
  const terrace = itemOf(extras, 'terrace');
  const [deck] = boxes(terrace, 'deck');
  assert.ok(close(topOf(deck), 0.6) && close(bottomOf(deck), 0));
  // Терраса есікке қарай жылжиды, бірақ қабырғадан шықпайды: 10 м қабырға, 6 м терраса.
  assert.ok(close(deck.center[0], 2) && close(extras.terrace.x, 2));
  assert.ok(Math.abs(layout.door.u - deck.center[0]) <= deck.size[0] / 2);
  assert.equal(extras.terrace.area, 18);
  // Кіреберістің алаңы мен баспалдағы салынбайды: оның орнына терраса және оның баспалдағы.
  assert.equal(extras.porch.onTerrace, true);
  assert.equal(boxes(itemOf(extras, 'porch') ?? { pieces: [] }, 'plinth').length, 0);
  const steps = boxes(terrace, 'plinth');
  assert.equal(steps.length, 3);
  for (const step of steps) assert.ok(step.center[2] > 3); // террасаның сыртқы шетінен кейін
  assert.ok(close(steps[0].center[0], layout.door.u));
});

test('терраса: шатырдың астында адам еркін жүреді, тіреулер баспалдақты бөгемейді', () => {
  for (const extra of [{}, { floors: 1 }, { floors: 1, roofType: 'flat' }, { floorHeight: 2.4, plinthHeight: 1.5 }]) {
    const params = withDefaults({ terraceWall: 'front', terraceCover: 'covered', terraceWidth: 8, ...extra });
    const { house, extras } = plan(params);
    const terrace = itemOf(extras, 'terrace');
    const roof = terrace.pieces.find((piece) => piece.kind === 'prism');
    if (!extras.terrace.covered) {
      assert.equal(roof, undefined);
      assert.ok(extras.warnings.some((w) => w.key === 'warnTerraceRoof'));
      continue;
    }
    const deck = extras.terrace.deck;
    const lowest = Math.min(...roof.profile.map(([, y]) => y));
    assert.ok(lowest - deck >= HEADROOM - 1e-9, JSON.stringify(extra));
    assert.ok(Math.max(...roof.profile.map(([, y]) => y)) <= porchCeiling(params, house) + 1e-9);
    const steps = boxes(terrace, 'plinth');
    for (const post of boxes(terrace, 'post')) {
      assert.ok(close(bottomOf(post), deck));
      for (const step of steps) {
        const apart = Math.abs(post.center[0] - step.center[0]) - (POST + step.size[0]) / 2;
        assert.ok(apart >= -1e-9, 'тіреу баспалдақтың алдында тұр');
      }
    }
    assert.ok(boxes(terrace, 'post').length >= 2);
  }
  // Еңісі тік және шығыңқысы үлкен бір қабатты үйде терраса шатырына орын жоқ.
  const low = plan(withDefaults({ floors: 1, roofType: 'hip', roofPitch: 60, roofOverhang: 1.5, terraceWall: 'back' }));
  assert.equal(low.extras.terrace.covered, false);
  assert.ok(low.extras.warnings.some((w) => w.key === 'warnTerraceRoof' && w.topic === 'extras'));
});

test('терраса: қабырғадан ұзын болса, қысқартылады', () => {
  const { extras } = plan(withDefaults({ width: 6, terraceWall: 'right', terraceWidth: 12 }));
  assert.equal(extras.terrace.width, 6);
  assert.deepEqual(extras.warnings, [{ topic: 'extras', key: 'warnTerraceWidth', vars: { width: 6 } }]);
});

test('гараж: үйдің бүйіріне жабысады, алды үйдің алдыңғы шетімен бір сызықта', () => {
  for (const side of ['right', 'left']) {
    const params = withDefaults({ garageSide: side, garageWidth: 3.6, garageDepth: 6 });
    const { house, layout, extras } = plan(params);
    const garage = itemOf(extras, 'garage');
    assert.equal(garage.wall, side);
    const sign = side === 'right' ? 1 : -1;
    // Жоспарда: үйдің бүйір қабырғасынан 3,6 м сыртқа, алдыңғы шетінен 6 м артқа.
    assert.deepEqual(layout.garage.rect, {
      x0: side === 'right' ? 5 : -8.6,
      x1: side === 'right' ? 8.6 : -5,
      z0: -2,
      z1: 4,
    });
    const [body] = garage.pieces;
    const b = pieceBounds(garage.frame, body);
    assert.ok(close(side === 'right' ? b.x1 : b.x0, sign * 8.6) && close(side === 'right' ? b.x0 : b.x1, sign * 5));
    assert.ok(close(b.z0, -2) && close(b.z1, 4) && close(b.y0, 0)); // едені жерде, цокольсіз
    // Қақпа алдыңғы бетте (z = 4), гараждың ортасында.
    const gate = garage.pieces.find((piece) => piece.material === 'gate');
    const g = pieceBounds(garage.frame, gate);
    assert.ok(close((g.z0 + g.z1) / 2, 4, 0.03) && close((g.x0 + g.x1) / 2, sign * 6.8));
    assert.ok(close(g.y0, 0) && close(g.y1, 2.2));
    assert.deepEqual(extras.garage, {
      side,
      width: 3.6,
      depth: 6,
      wall: GARAGE_WALL,
      roof: 'shed',
      gate: { width: 3.2, height: 2.2 },
      area: 21.6,
    });
    assert.ok(close(extras.clear[side], 3.8)); // гараж + шатырдың шығыңқысы
  }
  // Қабырғадан ұзын гараж қысқарады.
  const { layout } = plan(withDefaults({ garageSide: 'right', garageDepth: 12 }));
  assert.equal(layout.garage.depth, 8);
  assert.ok(layout.warnings.some((w) => w.key === 'warnGarageDepth' && w.topic === 'garage'));
});

test('гараж: шатыры мен биіктігі үйдің бірінші қабатына сыяды', () => {
  // Биік үйде: біржақты шатырдың ең биік нүктесі де қабат төбесінен төмен.
  const params = withDefaults({ garageSide: 'right', garageRoof: 'shed' });
  const { house, extras } = plan(params);
  const roof = itemOf(extras, 'garage').pieces.find((piece) => piece.material === 'roof');
  const ceiling = porchCeiling(params, buildHouse(params));
  assert.ok(Math.max(...roof.profile.map(([, y]) => y)) <= ceiling + 1e-9);
  assert.equal(extras.garage.wall, GARAGE_WALL);
  // Шатыр үйден сыртқа қарай еңкейеді: үйдің жанында биік, сыртта аласа.
  const near = roof.profile.find(([z]) => z < 0.5);
  const far = roof.profile.reduce((best, p) => (p[0] > best[0] ? p : best));
  assert.ok(near[1] > far[1]);

  // Аласа үйде біржақты шатырдың орнына жазық шатыр салынады.
  const low = plan(withDefaults({ floors: 1, floorHeight: 2.7, plinthHeight: 0, roofType: 'flat', garageSide: 'right' }));
  assert.equal(low.extras.garage.roof, 'flat');
  assert.ok(low.extras.garage.wall >= MIN_GARAGE_WALL);
  assert.ok(low.extras.warnings.some((w) => w.key === 'warnGarageRoof'));
  const flatRoof = itemOf(low.extras, 'garage').pieces.find((piece) => piece.material === 'roof');
  assert.ok(close(topOf(flatRoof), low.extras.garage.wall + ROOF_THICKNESS));

  // Тым аласа болса, гараж мүлде салынбайды.
  const tiny = plan(withDefaults({ floors: 1, floorHeight: 2.4, plinthHeight: 0, roofType: 'hip', roofPitch: 45, roofOverhang: 1.2, garageSide: 'right' }));
  assert.equal(tiny.extras.garage, null);
  assert.equal(itemOf(tiny.extras, 'garage'), undefined);
  assert.ok(tiny.extras.warnings.some((w) => w.key === 'warnGarageHeight'));
});

test('гараж: ішінде қалған терезелер салынбайды, есік гаражға шықса, баспалдақ керек емес', () => {
  const inside = plan(withDefaults({ garageSide: 'right', garageDepth: 8 }));
  const plainCount = plan(withDefaults({})).layout.windowCount;
  // Оң жақтағы бірінші қабаттың терезелері гараждың ішінде қалды.
  for (const opening of inside.layout.openings) {
    assert.ok(!(opening.kind === 'window' && opening.wall === 'right' && opening.floor === 1));
  }
  assert.ok(inside.layout.windowCount < plainCount);

  // Есік гараждың ішіне шықса: алаң мен баспалдақ салынбайды.
  const door = plan(withDefaults({ doorWall: 'right', garageSide: 'right', garageDepth: 8 }));
  assert.equal(door.layout.door.intoGarage, true);
  assert.equal(door.extras.porch, null);
  assert.equal(itemOf(door.extras, 'porch'), undefined);
  // Гараж салынбаса, кіреберіс бұрынғыша салынады.
  const noGarage = plan(withDefaults({ doorWall: 'right', garageSide: 'none' }));
  assert.equal(noGarage.extras.porch.risers, 4);
});

test('гараж бен терраса бір қабырғада: террасаға қалған орын беріледі', () => {
  // 8 м қабырғаның 6 м-ін гараж алды, террасаға 2 м қалды.
  const shared = plan(withDefaults({ garageSide: 'left', terraceWall: 'left', terraceWidth: 4 }));
  assert.equal(shared.extras.terrace.width, 2);
  assert.ok(shared.extras.warnings.some((w) => w.key === 'warnTerraceWidth'));
  const terrace = itemOf(shared.extras, 'terrace');
  const deck = boxes(terrace, 'deck')[0];
  const garageBody = itemOf(shared.extras, 'garage').pieces[0];
  const a = pieceBounds(terrace.frame, deck);
  const b = pieceBounds(shared.extras.items.find((i) => i.id === 'garage').frame, garageBody);
  assert.ok(a.z1 <= b.z0 + 1e-9 || a.z0 >= b.z1 - 1e-9, 'терраса мен гараж қабаттаспайды');

  // Гараж қабырғаның бәрін алса, терраса салынбайды.
  const full = plan(withDefaults({ garageSide: 'left', garageDepth: 8, terraceWall: 'left' }));
  assert.equal(full.extras.terrace, null);
  assert.ok(full.extras.warnings.some((w) => w.key === 'warnTerraceGarage'));
});

test('жапсарлас бөліктер үйдің ішіне кірмейді', () => {
  const cases = [
    withDefaults({ balconyWall: 'front', terraceWall: 'front', terraceCover: 'covered' }),
    withDefaults({ doorWall: 'left', doorPosition: 'right', balconyWall: 'right', terraceWall: 'back' }),
    withDefaults({ planShape: 'l', length: 12, doorWall: 'front', terraceWall: 'front', balconyWall: 'left' }),
    withDefaults({ planShape: 'u', length: 14, floors: 3, balconyWall: 'front', balconyFloor: 3, terraceWall: 'right' }),
    withDefaults({ planShape: 't', length: 12, wingWidth: 4, doorWall: 'back', terraceWall: 'left', terraceCover: 'open' }),
    withDefaults({ garageSide: 'right', balconyWall: 'front', terraceWall: 'front' }),
    withDefaults({ planShape: 'l', length: 12, garageSide: 'right', garageRoof: 'flat', terraceWall: 'left' }),
    withDefaults({ planShape: 'u', length: 14, garageSide: 'left', doorWall: 'left' }),
  ];
  // Жапсарлас шатырлар қабырғаға 2 см кіріп тұрады (арасында саңылау қалмауы үшін).
  const tuck = 0.03;
  for (const params of cases) {
    const { house, extras } = plan(params);
    const sides = facades(house.plan.outline);
    for (const item of extras.items) {
      const segment = sides[item.wall][item.segment];
      for (const piece of item.pieces) {
        // Жергілікті жүйеде бөлшек қабырғаның сыртында (z ≥ 0) және қабырға бөлігінің бойында.
        const near = piece.kind === 'box' ? piece.center[2] - piece.size[2] / 2 : Math.min(...piece.profile.map(([z]) => z));
        assert.ok(near >= -tuck, `${item.id} ${piece.material}`);
        const b = pieceBounds(item.frame, piece);
        // Нормаль бойымен қабырғадан сыртқа қарай.
        const [nx, nz] = segment.normal;
        const wallLine = nx * segment.center[0] + nz * segment.center[1];
        const nearest = Math.min(nx * b.x0 + nz * b.z0, nx * b.x1 + nz * b.z1);
        assert.ok(nearest >= wallLine - tuck, `${item.id} ${piece.material}`);
      }
    }
  }
});

test('clear: бөліктер үйдің шекарасынан қанша шығады', () => {
  const { extras } = plan(withDefaults({ terraceWall: 'front', terraceDepth: 3, porch: 'none' }));
  // Терраса 3 м + үш саты × 0,3 м.
  assert.ok(close(extras.clear.front, 3 + 3 * STEP_TREAD));
  assert.equal(extras.clear.back, 0);
  const { extras: none } = plan(withDefaults({ porch: 'none' }));
  assert.deepEqual(none.clear, { front: 0, back: 0, left: 0, right: 0 });
  assert.equal(none.items.length, 0);
});

test('dimensionLines: цоколь биіктік тізбегінде бөлек көрсетіледі', () => {
  const size = { length: 10, width: 8, height: 6 };
  const dims = dimensionLines(size, 1, 1, { base: 0.6, top: 9.4, overhang: 0.5 });
  const values = Object.fromEntries(dims.labels.map((label) => [label.id, label.value]));
  assert.deepEqual(dims.labels.map((label) => label.id), ['length', 'width', 'plinth', 'height', 'roof']);
  assert.ok(close(values.plinth, 0.6) && close(values.height, 6) && close(values.roof, 2.8));
  // Жапсарлас бөлік алға 4 м шықса, ұзындық сызығы одан да алыс тұрады.
  const plain = dimensionLines(size, 1, 1, { overhang: 0.5 });
  const pushed = dimensionLines(size, 1, 1, { overhang: 0.5, clear: { front: 4 } });
  const zOf = (dims) => dims.labels.find((label) => label.id === 'length').position[2];
  assert.ok(close(zOf(pushed) - zOf(plain), 3.5));
  assert.ok(close(pushed.offset, plain.offset + 3.5));
});

test('figureSpotPlan: адам мүсіні террасаның үстінде тұрмайды', () => {
  const params = withDefaults({ terraceWall: 'front', terraceWidth: 10 });
  const { house, extras } = plan(params);
  const spot = figureSpotPlan(house.plan.outline, extras.footprints);
  for (const b of extras.footprints) {
    const inside = spot.x > b.x0 && spot.x < b.x1 && spot.z > b.z0 && spot.z < b.z1;
    assert.equal(inside, false);
  }
  assert.ok(spot.z > house.plan.bounds.z1 + params.terraceDepth); // террасаның алдында
  // Бөгет жоқ болса, мүсін бұрынғы орнында.
  assert.deepEqual(figureSpotPlan(house.plan.outline, []), figureSpotPlan(house.plan.outline));
});
