// Іске қосу: npm test
// Бұл тесттер 1-кезеңнің негізгі шартын тексереді:
// енгізілген өлшем мен модельдегі өлшем бірдей болуы керек.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHOICES,
  COLOR_PARAMS,
  DEFAULTS,
  DOOR_HEADROOM,
  FLAT_ROOF_THICKNESS,
  LINTEL,
  OPENING_GAP,
  WALLS,
  layoutOpenings,
  wallFrame,
  planOutline,
  facades,
  faceExtent,
  offsetOutline,
  polygonArea,
  planRoofs,
  figureSpotPlan,
  LIMITS,
  PARAM_NAMES,
  ROOF_THICKNESS,
  buildHouse,
  buildRoof,
  dimensionLines,
  dimensionOffset,
  figureSpot,
  gridLines,
  measureParts,
  nextSide,
  normalizeParams,
  parseNumber,
  quantities,
  sizeMatches,
  validateChoice,
  validateColor,
  validateParam,
} from '../public/js/house.js';
import { LANGS, STRINGS, formatNumber, translate } from '../public/js/i18n.js';

test('parseNumber: үтір мен нүктені бірдей түсінеді', () => {
  assert.equal(parseNumber('10,5'), 10.5);
  assert.equal(parseNumber('10.5'), 10.5);
  assert.equal(parseNumber('  8 '), 8);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('он'), null);
  assert.equal(parseNumber('10,'), null);
  assert.equal(parseNumber('1 0'), null);
  assert.equal(parseNumber('-3'), null);
  assert.equal(parseNumber('1e3'), null);
});

test('validateParam: шектен тыс және қате жазылған мәндерді қабылдамайды', () => {
  assert.deepEqual(validateParam('length', '10,25'), { ok: true, value: 10.25 });
  assert.deepEqual(validateParam('length', '3'), { ok: true, value: 3 });
  assert.deepEqual(validateParam('length', String(LIMITS.length.max)), { ok: true, value: LIMITS.length.max });
  assert.deepEqual(validateParam('length', '2,99'), { ok: false, reason: 'range' });
  assert.deepEqual(validateParam('length', `${LIMITS.length.max},01`), { ok: false, reason: 'range' });
  assert.deepEqual(validateParam('length', '10,255'), { ok: false, reason: 'precision' });
  assert.deepEqual(validateParam('length', 'abc'), { ok: false, reason: 'number' });
  assert.deepEqual(validateParam('floors', '2'), { ok: true, value: 2 });
  assert.deepEqual(validateParam('floors', '2,5'), { ok: false, reason: 'integer' });
  assert.deepEqual(validateParam('floors', String(LIMITS.floors.max + 1)), { ok: false, reason: 'range' });
  assert.deepEqual(validateParam('floorHeight', '2,4'), { ok: true, value: 2.4 });
  assert.deepEqual(validateParam('floorHeight', `${LIMITS.floorHeight.max},01`), { ok: false, reason: 'range' });
  assert.throws(() => validateParam('roof', '1'));
});

test('бастапқы мәндер шектің ішінде', () => {
  for (const name of PARAM_NAMES) {
    assert.equal(validateParam(name, String(DEFAULTS[name])).ok, true, name);
  }
});

test('buildHouse: модель өлшемі енгізілген сандармен бірдей', () => {
  const cases = [
    { length: 10, width: 8, floors: 2, floorHeight: 3 },
    { length: 3, width: 3, floors: 1, floorHeight: 2.4 },
    { length: 30, width: 30, floors: 5, floorHeight: 4.5 },
    { length: 12.35, width: 7.05, floors: 3, floorHeight: 2.7 },
    { length: 9.99, width: 16.01, floors: 4, floorHeight: 3.15 },
  ];
  for (const params of cases) {
    const house = buildHouse(params);
    const measured = measureParts(house.parts);
    const expected = {
      length: params.length,
      width: params.width,
      height: Math.round(params.floors * params.floorHeight * 100) / 100,
    };
    assert.equal(house.parts.length, params.floors);
    assert.deepEqual(house.size, expected);
    assert.ok(sizeMatches(measured, expected), JSON.stringify({ params, measured }));
    // Үй жерде тұр және жоспарда ортада.
    assert.ok(Math.abs(measured.min[1]) < 1e-9);
    assert.ok(Math.abs(measured.min[0] + measured.max[0]) < 1e-9);
    assert.ok(Math.abs(measured.min[2] + measured.max[2]) < 1e-9);
  }
});

test('buildHouse: қабаттар бірінің үстіне бірі саңылаусыз қойылған', () => {
  const house = buildHouse({ length: 10, width: 8, floors: 3, floorHeight: 2.7 });
  house.parts.forEach((part, index) => {
    const bottom = part.position[1] - part.size[1] / 2;
    assert.ok(Math.abs(bottom - index * 2.7) < 1e-9);
    assert.equal(part.level, index + 1);
  });
});

test('sizeMatches: бір миллиметрлік айырмашылықты да байқайды', () => {
  const size = { length: 10, width: 8, height: 6 };
  assert.equal(sizeMatches(size, { ...size }), true);
  assert.equal(sizeMatches(size, { ...size, width: 8.001 }), false);
});

test('quantities: аудан мен көлем дәл есептеледі', () => {
  assert.deepEqual(quantities(buildHouse(DEFAULTS)), { footprint: 80, floorArea: 160, volume: 480 });
  // 4,5 × 3,15 = 14,175 → 14,18 (жартысы жоғары қарай дөңгелектенеді).
  assert.equal(quantities(buildHouse({ length: 4.5, width: 3.15, floors: 1, floorHeight: 3 })).footprint, 14.18);
  // 8,1 × 10,3 = 83,43, қалқымалы үтір қатесінсіз.
  const q = quantities(buildHouse({ length: 8.1, width: 10.3, floors: 3, floorHeight: 2.7 }));
  assert.deepEqual(q, { footprint: 83.43, floorArea: 250.29, volume: 675.78 });
});

test('dimensionLines: әр өлшем сызығының ұзындығы үй өлшеміне тең', () => {
  const size = { length: 12.35, width: 7.05, height: 8.1 };
  for (const sideX of [1, -1]) {
    for (const sideZ of [1, -1]) {
      const { segments, labels, offset } = dimensionLines(size, sideX, sideZ);
      assert.equal(segments.length % 6, 0);
      assert.equal(segments.length / 6, 15);
      const seg = (i) => segments.slice(i * 6, i * 6 + 6);
      const len = ([ax, ay, az, bx, by, bz]) => Math.hypot(bx - ax, by - ay, bz - az);

      const lengthLine = seg(0);
      const widthLine = seg(5);
      const heightLine = seg(10);
      assert.ok(Math.abs(len(lengthLine) - size.length) < 1e-9);
      assert.ok(Math.abs(len(widthLine) - size.width) < 1e-9);
      assert.ok(Math.abs(len(heightLine) - size.height) < 1e-9);

      // Сызықтар үйден тыс, сұралған жақта тұр.
      assert.ok(Math.abs(lengthLine[2] - sideZ * (size.width / 2 + offset)) < 1e-9);
      assert.ok(Math.abs(widthLine[0] - sideX * (size.length / 2 + offset)) < 1e-9);
      assert.ok(Math.abs(heightLine[0] + sideX * (size.length / 2 + offset)) < 1e-9);
      assert.equal(heightLine[1], 0);
      assert.equal(heightLine[4], size.height);

      assert.deepEqual(labels.map((label) => label.id), ['length', 'width', 'height']);
      assert.equal(Math.sign(labels[0].position[2]), sideZ);
      assert.equal(Math.sign(labels[1].position[0]), sideX);
      assert.equal(Math.sign(labels[2].position[0]), -sideX);
      assert.equal(labels[2].position[1], size.height / 2);
    }
  }
});

test('dimensionOffset: шағын үйде де, үлкен үйде де орынды қашықтық', () => {
  assert.equal(dimensionOffset({ length: 3, width: 3, height: 2.4 }), 0.9);
  assert.equal(dimensionOffset({ length: 30, width: 30, height: 22.5 }), 2.2);
  assert.ok(Math.abs(dimensionOffset({ length: 20, width: 8, height: 6 }) - 1.6) < 1e-9);
});

test('gridLines: тор үй бұрышынан басталады және бір көзі 1 м', () => {
  const size = { length: 9.5, width: 6, height: 3 };
  const { minor, major, bounds } = gridLines(size);
  const xs = new Set();
  for (const list of [minor, major]) {
    for (let i = 0; i < list.length; i += 6) {
      if (list[i] === list[i + 3]) xs.add(list[i]);
    }
  }
  // Сол жақ қабырға (x = −4,75) тор сызығының үстінде, әрі ол — қалың сызық.
  assert.ok(xs.has(-4.75));
  const majorXs = [];
  for (let i = 0; i < major.length; i += 6) {
    if (major[i] === major[i + 3] && major[i + 2] !== major[i + 5]) majorXs.push(major[i]);
  }
  assert.ok(majorXs.includes(-4.75));
  assert.ok(majorXs.includes(0.25));
  // Тор үйді және өлшем сызықтарын толық қамтиды.
  const reach = size.length / 2 + dimensionOffset(size) * 2;
  assert.ok(bounds.x0 <= -reach && bounds.x1 >= reach);
  assert.ok(bounds.z0 <= -(size.width / 2 + dimensionOffset(size) * 2));
  // Көршілес сызықтардың арасы дәл 1 м.
  const sorted = [...xs].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i += 1) {
    assert.ok(Math.abs(sorted[i] - sorted[i - 1] - 1) < 1e-9);
  }
});

test('figureSpot: мүсін үйдің сыртында, өлшем сызығына тимейді', () => {
  for (const size of [
    { length: 3, width: 3, height: 2.4 },
    { length: 10, width: 8, height: 6 },
    { length: 30, width: 30, height: 22.5 },
  ]) {
    const spot = figureSpot(size);
    assert.ok(spot.z - 0.2 > size.width / 2);
    assert.ok(spot.z + 0.2 < size.width / 2 + dimensionOffset(size));
    assert.ok(spot.x + 0.2 < size.length / 2);
    assert.ok(spot.x - 0.2 > -size.length / 2);
  }
});

test('nextSide: өлі аймақта жақ өзгермейді', () => {
  assert.equal(nextSide(1, 5, 0.5), 1);
  assert.equal(nextSide(1, -5, 0.5), -1);
  assert.equal(nextSide(1, -0.2, 0.5), 1);
  assert.equal(nextSide(-1, 0.2, 0.5), -1);
});

test('LIMITS: әр параметрдің шегі дұрыс берілген', () => {
  for (const name of PARAM_NAMES) {
    const { min, max, step } = LIMITS[name];
    assert.ok(min < max && step > 0, name);
  }
});

test('i18n: үш тілде де бірдей кілттер бар және бос мәтін жоқ', () => {
  const keys = Object.keys(STRINGS.kk).sort();
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(STRINGS[lang]).sort(), keys, lang);
    for (const key of keys) assert.ok(STRINGS[lang][key].trim().length > 0, `${lang}.${key}`);
  }
});

test('i18n: translate айнымалыларды орнына қояды', () => {
  assert.equal(translate('kk', 'errRange', { min: '3', max: '30' }), '3–30 аралығындағы санды жазыңыз.');
  assert.equal(translate('en', 'errRange', { min: '3', max: '30' }), 'Enter a number from 3 to 30.');
  assert.equal(translate('xx', 'length'), 'Ұзындығы');
  assert.equal(translate('kk', 'no-such-key'), 'no-such-key');
});

test('i18n: formatNumber тілге сай бөлгіш қояды', () => {
  assert.equal(formatNumber(10, 'kk'), '10,00');
  assert.equal(formatNumber(10, 'ru'), '10,00');
  assert.equal(formatNumber(10, 'en'), '10.00');
  assert.equal(formatNumber(2, 'kk', 0), '2');
  assert.equal(formatNumber(20250, 'kk'), '20 250,00');
  assert.equal(formatNumber(20250, 'en'), '20,250.00');
  assert.equal(formatNumber(83.43, 'ru'), '83,43');
});

// ---- Шатыр, таңдаулар, түстер ----

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const tan = (deg) => Math.tan((deg * Math.PI) / 180);

test('validateChoice және validateColor', () => {
  assert.deepEqual(validateChoice('roofType', 'hip'), { ok: true, value: 'hip' });
  assert.deepEqual(validateChoice('roofType', 'dome'), { ok: false, reason: 'choice' });
  assert.deepEqual(validateChoice('ridge', 'width'), { ok: true, value: 'width' });
  assert.throws(() => validateChoice('nope', 'x'));
  assert.deepEqual(validateColor('#A1B2C3'), { ok: true, value: '#a1b2c3' });
  assert.equal(validateColor('red').ok, false);
  assert.equal(validateColor('#abc').ok, false);
  assert.equal(validateColor('#12345g').ok, false);
});

test('бастапқы мәндердің бәрі дұрыс', () => {
  for (const name of Object.keys(CHOICES)) assert.equal(validateChoice(name, DEFAULTS[name]).ok, true, name);
  for (const name of COLOR_PARAMS) assert.equal(validateColor(DEFAULTS[name]).ok, true, name);
});

test('normalizeParams: дұрыс мәндерді алады, қатесін бастапқы мәнмен ауыстырады', () => {
  const { params, rejected } = normalizeParams({
    length: 12.5,
    width: '7,2',
    floors: LIMITS.floors.max + 4,
    roofType: 'hip',
    ridge: 'diagonal',
    roofColor: '#AA0000',
    wallColor: 'blue',
    extra: 'ignored',
  });
  assert.equal(params.length, 12.5);
  assert.equal(params.width, 7.2);
  assert.equal(params.floors, DEFAULTS.floors);
  assert.equal(params.roofType, 'hip');
  assert.equal(params.ridge, DEFAULTS.ridge);
  assert.equal(params.roofColor, '#aa0000');
  assert.equal(params.wallColor, DEFAULTS.wallColor);
  assert.equal(params.extra, undefined);
  assert.deepEqual(rejected.sort(), ['floors', 'ridge', 'wallColor']);
  assert.deepEqual(normalizeParams(null).params, { ...DEFAULTS });
});

test('buildRoof: жазық шатыр — қабырғалардың үстіндегі тақта', () => {
  const roof = buildRoof({ length: 10, width: 8, height: 6 }, { type: 'flat', overhang: 0.5 });
  assert.equal(roof.top, 6 + FLAT_ROOF_THICKNESS);
  assert.deepEqual(roof.slab.size, [11, FLAT_ROOF_THICKNESS, 9]);
  assert.ok(close(roof.slab.position[1] - FLAT_ROOF_THICKNESS / 2, 6));
});

test('buildRoof: екі еңісті шатырдың биіктігі мен пішіні', () => {
  const size = { length: 10, width: 8, height: 6 };
  for (const [ridge, span, run, axis] of [['length', 8, 10, 'x'], ['width', 10, 8, 'z']]) {
    const roof = buildRoof(size, { type: 'gable', pitch: 30, overhang: 0.5, ridge });
    const rise = (span / 2) * tan(30);
    const thick = ROOF_THICKNESS / Math.cos(Math.PI / 6);
    assert.equal(roof.axis, axis);
    assert.ok(close(roof.rise, rise));
    assert.ok(close(roof.top, 6 + rise + thick));
    // Тақта шығыңқымен бірге: еңіс бағытында span + 2·0,5, жота бойында run + 2·0,5.
    const s = roof.slab.profile.map(([x]) => x);
    assert.ok(close(Math.max(...s) - Math.min(...s), span + 1));
    assert.ok(close(roof.slab.to - roof.slab.from, run + 1));
    // Шығыңқы шет қабырғадан төмен түседі: 6 − 0,5·tan30°.
    assert.ok(close(roof.slab.profile[0][1], 6 - 0.5 * tan(30)));
    // Тақтаның асты қабырғаның жоғарғы қырына дәл жатады: s = span/2 болғанда y = 6.
    const [[, yEave], , , , , [, yRidge]] = roof.slab.profile;
    const underside = (x) => yRidge - Math.abs(x) * ((yRidge - yEave) / (span / 2 + 0.5));
    assert.ok(close(underside(span / 2), 6));
    // Аттиктің төбесі тақтаның астымен беттеседі, ұзындығы қабырғамен бірдей.
    assert.ok(close(roof.attic.profile[2][1], 6 + rise));
    assert.ok(close(roof.attic.to - roof.attic.from, run));
  }
});

test('buildRoof: төрт еңісті шатыр — тұйық, сыртқа қараған көлем', () => {
  for (const size of [
    { length: 12, width: 8, height: 6 },
    { length: 8, width: 12, height: 6 },
    { length: 9, width: 9, height: 3 },
  ]) {
    const roof = buildRoof(size, { type: 'hip', pitch: 35, overhang: 0.6 });
    const shorter = Math.min(size.length, size.width);
    const p = roof.positions;
    assert.equal(p.length % 9, 0);
    // Шаршы үйде жота нүктеге айналады (пирамида): 4 бүйір + 2 астыңғы үшбұрыш.
    assert.equal(p.length / 9, size.length === size.width ? 6 : 8);
    const xs = p.filter((_, i) => i % 3 === 0);
    const ys = p.filter((_, i) => i % 3 === 1);
    const zs = p.filter((_, i) => i % 3 === 2);
    assert.ok(close(Math.max(...xs), size.length / 2 + 0.6));
    assert.ok(close(Math.max(...zs), size.width / 2 + 0.6));
    assert.ok(close(Math.max(...ys), size.height + (shorter / 2) * tan(35)));
    assert.ok(close(roof.top, Math.max(...ys)));
    assert.ok(close(Math.min(...ys), size.height - 0.6 * tan(35)));

    // Әр үшбұрыштың нормалі көлемнің ішкі нүктесінен сыртқа қарауы керек.
    const inside = [0, Math.min(...ys) + 0.01, 0];
    for (let i = 0; i < p.length; i += 9) {
      const a = p.slice(i, i + 3);
      const b = p.slice(i + 3, i + 6);
      const c = p.slice(i + 6, i + 9);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const centroid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
      const out = centroid.map((value, k) => value - inside[k]);
      assert.ok(n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > 0, `triangle ${i / 9}`);
    }
  }
});

test('buildHouse: шатыр параметрлерін қолданады және жалпы биіктікті береді', () => {
  const house = buildHouse({ ...DEFAULTS, roofType: 'gable', roofPitch: 45, roofOverhang: 0, ridge: 'length' });
  const thick = ROOF_THICKNESS / Math.cos(Math.PI / 4);
  // Жалпы биіктік жерден есептеледі: цоколь + қабырғалар + шатыр.
  assert.equal(house.base, DEFAULTS.plinthHeight);
  assert.ok(close(house.top, DEFAULTS.plinthHeight + 6 + 4 * tan(45) + thick));
  assert.equal(house.roof.type, 'gable');
  assert.throws(() => buildRoof({ length: 5, width: 5, height: 3 }, { type: 'dome' }));
});

test('dimensionLines: шатыр болса, биіктік сызығы жотаға дейін жалғасады', () => {
  const size = { length: 10, width: 8, height: 6 };
  const plain = dimensionLines(size, 1, 1);
  const roofed = dimensionLines(size, 1, 1, { overhang: 0.5, top: 8.5 });
  assert.equal(roofed.segments.length / 6, plain.segments.length / 6 + 3);
  assert.deepEqual(roofed.labels.map((label) => label.id), ['length', 'width', 'height', 'roof']);
  assert.ok(close(roofed.offset, plain.offset + 0.5));
  const roofLine = roofed.segments.slice(15 * 6, 16 * 6);
  assert.ok(close(roofLine[1], 6) && close(roofLine[4], 8.5));
  assert.ok(close(roofed.labels[3].position[1], 7.25));
});

test('gridLines: шатыр шығыңқысы үлкен болса, тор да кеңейеді', () => {
  const size = { length: 10, width: 8, height: 6 };
  const narrow = gridLines(size);
  const wide = gridLines(size, dimensionOffset(size) + 1.5);
  assert.ok(wide.bounds.x1 - wide.bounds.x0 > narrow.bounds.x1 - narrow.bounds.x0);
});

// ---- Терезелер мен есік ----

const withDefaults = (extra = {}) => ({ ...DEFAULTS, ...extra });

// Тақтаның қабырға бойымен алатын аралығы [басы, соңы].
const span = (opening) => [opening.u - opening.width / 2, opening.u + opening.width / 2];

test('wallFrame: төрт қабырғаның ұзындығы мен нормалі', () => {
  const size = { length: 10, width: 8, height: 6 };
  assert.equal(wallFrame(size, 'front').length, 10);
  assert.equal(wallFrame(size, 'left').length, 8);
  assert.deepEqual(wallFrame(size, 'right').normal, [1, 0, 0]);
  assert.deepEqual(wallFrame(size, 'back').center, [0, 0, -4]);
  assert.throws(() => wallFrame(size, 'roof'));
});

test('layoutOpenings: бастапқы үйдегі терезе саны және есікпен қабаттаспауы', () => {
  const layout = layoutOpenings(withDefaults());
  // Алдыңғы: 3 терезе × 2 қабат, бірінші қабаттағы ортаңғысы есікке орын береді → 5.
  // Артқы: 2 × 2 = 4, сол жақ: 4, оң жақ: 4. Барлығы 17.
  assert.equal(layout.windowCount, 17);
  assert.equal(layout.warnings.length, 0);
  assert.equal(layout.door.wall, 'front');
  assert.equal(layout.door.bottom, DEFAULTS.plinthHeight); // есік цокольдің үстінде
  for (const opening of layout.openings) {
    if (opening.kind !== 'window' || opening.wall !== 'front' || opening.floor !== 1) continue;
    const [a, b] = span(opening);
    const [c, d] = span(layout.door);
    assert.ok(b + OPENING_GAP <= c || d + OPENING_GAP <= a, 'терезе есікке тым жақын');
  }
});

test('layoutOpenings: терезелер қабырға мен қабаттың ішінде тұрады', () => {
  const params = withDefaults({ length: 7.3, width: 5.1, floors: 3, floorHeight: 2.7, windowsFront: 4, windowsLeft: 3 });
  const house = buildHouse(params);
  const layout = layoutOpenings(params, house);
  for (const opening of layout.openings) {
    const frame = wallFrame(house.size, opening.wall);
    const [a, b] = span(opening);
    assert.ok(a >= -frame.length / 2 + OPENING_GAP / 2 - 1e-9 && b <= frame.length / 2 - OPENING_GAP / 2 + 1e-9);
    if (opening.kind === 'window') {
      const base = params.plinthHeight + (opening.floor - 1) * params.floorHeight;
      assert.ok(close(opening.bottom, base + params.windowSill));
      assert.ok(opening.bottom + opening.height <= base + params.floorHeight - LINTEL + 1e-9);
    }
    // Тақта қабырғаның сыртында, бетке жабысып тұр.
    const [nx, , nz] = frame.normal;
    const outward = nx * opening.center[0] + nz * opening.center[2];
    const wallPlane = nx * frame.center[0] + nz * frame.center[2];
    assert.ok(outward > wallPlane && outward - wallPlane < 0.05);
  }
});

test('layoutOpenings: сыймайтын терезелер санын азайтып, ескертеді', () => {
  const layout = layoutOpenings(withDefaults({ windowsFront: 12, doorWall: 'none' }));
  const front = layout.openings.filter((o) => o.wall === 'front' && o.floor === 1);
  // 10 м қабырғаға 1,2 м терезе 0,3 м аралықпен: ең көбі 6.
  assert.equal(front.length, 6);
  assert.deepEqual(layout.warnings, [{ topic: 'windows', key: 'warnWindowsFit', vars: { wall: 'front', max: 6 } }]);
  for (let i = 1; i < front.length; i += 1) {
    assert.ok(span(front[i])[0] - span(front[i - 1])[1] >= OPENING_GAP - 1e-9);
  }
});

test('layoutOpenings: биік терезе мен есікті қабатқа сыйғызады', () => {
  const layout = layoutOpenings(
    withDefaults({ floorHeight: 2.4, windowSill: 1.5, windowHeight: 2, doorHeight: 3, doorWidth: 3, width: 3 }),
  );
  const keys = layout.warnings.map((w) => w.key).sort();
  assert.deepEqual(keys, ['warnDoorHeight', 'warnWindowHeight']);
  const window = layout.openings.find((o) => o.kind === 'window');
  assert.ok(close(window.height, 0.75));
  assert.ok(close(layout.door.height, 2.4 - DOOR_HEADROOM));
  assert.equal(layout.warnings.find((w) => w.key === 'warnWindowHeight').vars.max, 2.25);

  const narrow = layoutOpenings(withDefaults({ width: 3, doorWall: 'left', doorWidth: 3 }));
  assert.ok(close(narrow.door.width, 3 - 2 * OPENING_GAP));
  assert.equal(narrow.warnings[0].key, 'warnDoorWidth');
});

test('layoutOpenings: есіктің орны және «жоқ» таңдауы', () => {
  const left = layoutOpenings(withDefaults({ doorPosition: 'left' })).door;
  const right = layoutOpenings(withDefaults({ doorPosition: 'right' })).door;
  assert.ok(close(left.u, -2.5) && close(right.u, 2.5));
  // Алдыңғы қабырғада u оңға қарай x бағытымен бірдей: сол жақтағы есік x < 0.
  assert.ok(left.center[0] < 0);
  const none = layoutOpenings(withDefaults({ doorWall: 'none' }));
  assert.equal(none.door, null);
  assert.equal(none.windowCount, 18);
  for (const wall of WALLS) assert.ok(none.openings.some((o) => o.wall === wall));
});

test('бастапқы терезе мен есік параметрлері дұрыс', () => {
  for (const name of ['doorWall', 'doorPosition']) assert.equal(validateChoice(name, DEFAULTS[name]).ok, true);
  assert.ok(CHOICES.doorWall.includes('none'));
});

// ---- Г, Т, П тәрізді үй ----

const SHAPES = ['rect', 'l', 't', 'u'];
const planOf = (extra) => planOutline({ length: 12, width: 8, wingLength: 4, wingWidth: 4, ...extra });

test('planOutline: ауданы, шекаралары және сағат тіліне қарсы бағыты', () => {
  const expected = { rect: 96, l: 112, t: 112, u: 128 };
  for (const planShape of SHAPES) {
    const plan = planOf({ planShape });
    assert.ok(close(polygonArea(plan.outline), expected[planShape]), planShape);
    assert.ok(polygonArea(plan.outline) > 0, `${planShape}: CCW`);
    assert.equal(plan.bounds.x1 - plan.bounds.x0, 12);
    assert.equal(plan.bounds.z1 - plan.bounds.z0, planShape === 'rect' ? 8 : 12);
    assert.equal(plan.blocks.length, { rect: 1, l: 2, t: 2, u: 3 }[planShape]);
  }
  const left = planOf({ planShape: 'l', wingSide: 'left' });
  assert.ok(left.blocks[1].x0 < 0 && close(left.blocks[1].x0, -6));
  assert.throws(() => planOf({ planShape: 'z' }));
});

test('planOutline: тым кең қанатты тарылтып, ескертеді', () => {
  const u = planOf({ planShape: 'u', wingWidth: 8 });
  assert.equal(u.wing.width, 5.5);
  assert.deepEqual(u.warnings, [{ topic: 'shape', key: 'warnWingWidth', vars: { width: 5.5 } }]);
  assert.equal(planOf({ planShape: 'l', wingWidth: 20 }).wing.width, 11);
  assert.equal(planOf({ planShape: 't', wingWidth: 4 }).warnings.length, 0);
});

test('facades: әр жақтағы қабырғалардың ұзындығы', () => {
  const sum = (segments) => segments.reduce((total, segment) => total + segment.length, 0);
  const l = facades(planOf({ planShape: 'l' }).outline);
  assert.ok(close(sum(l.front), 12)); // қанаттың алды 4 + негізгі блоктың ашық алды 8
  assert.equal(l.front.length, 2);
  assert.ok(close(sum(l.back), 12));
  assert.ok(close(sum(l.right), 12)); // оң жақ тұтас: 8 + 4
  assert.ok(close(sum(l.left), 12)); // сол жақ: 8 + қанаттың ішкі жағы 4
  const u = facades(planOf({ planShape: 'u' }).outline);
  assert.equal(u.front.length, 3);
  assert.equal(u.left.length, 2);
  assert.equal(u.right.length, 2);
  // Нормаль сыртқа қарайды: алдыңғы қабырғалардың нормалі +z.
  for (const segment of u.front) assert.deepEqual(segment.normal.map(Math.round), [0, 1]);
});

test('faceExtent: үйдің шеткі нүктесі', () => {
  const { outline } = planOf({ planShape: 'l' });
  assert.equal(faceExtent(outline, 'z', 6, 1), 8); // қанаттың алды
  assert.equal(faceExtent(outline, 'z', -6, 1), 4); // негізгі блоктың алды
  assert.equal(faceExtent(outline, 'z', 0, -1), -4);
  assert.equal(faceExtent(outline, 'x', 4, 1), 6); // оң жақ қабырға қанатпен тұтас
  assert.equal(faceExtent(outline, 'x', 6, -1), 2); // қанаттың сол жағы
});

test('offsetOutline: жазық шатырдың шығыңқысы', () => {
  // Тік бұрышты көпбұрышта: жаңа аудан = аудан + периметр·d + 4·d².
  for (const planShape of SHAPES) {
    const { outline } = planOf({ planShape });
    const perimeter = outline.reduce((total, point, i) => {
      const next = outline[(i + 1) % outline.length];
      return total + Math.hypot(next[0] - point[0], next[1] - point[1]);
    }, 0);
    const grown = offsetOutline(outline, 0.5);
    assert.ok(close(polygonArea(grown), polygonArea(outline) + perimeter * 0.5 + 1), planShape);
  }
});

test('buildHouse: Г пішінді үйдің габариті, ауданы және шатырлары', () => {
  const params = { ...DEFAULTS, length: 12, width: 8, planShape: 'l', wingLength: 4, wingWidth: 4 };
  const house = buildHouse(params);
  assert.deepEqual(house.extent, { length: 12, width: 12, height: 6 });
  assert.deepEqual(quantities(house), { footprint: 112, floorArea: 224, volume: 672 });
  assert.equal(house.roofs.parts.length, 2);
  // Қанат тар (4 м < 8 м), сондықтан оның жотасы негізгі жотадан төмен.
  const [main, wing] = house.roofs.parts;
  assert.ok(wing.roof.top < main.roof.top);
  assert.equal(wing.roof.axis, 'z');
  assert.deepEqual(wing.center, [4, 4]);
  assert.equal(house.top, main.roof.top);
  const flat = planRoofs(house.plan, 6, { type: 'flat', overhang: 0.5 });
  assert.equal(flat.parts.length, 1);
  assert.equal(flat.parts[0].outline.length, 6);
  // Тікбұрышты үйдің ауданы өзгермеген.
  assert.deepEqual(quantities(buildHouse(DEFAULTS)), { footprint: 80, floorArea: 160, volume: 480 });
});

test('layoutOpenings: Г, Т, П пішінде терезелер тек сыртқы қабырғаларда тұрады', () => {
  for (const planShape of ['l', 't', 'u']) {
    const params = { ...DEFAULTS, length: 14, width: 8, planShape, wingLength: 5, wingWidth: 4, windowsFront: 6 };
    const house = buildHouse(params);
    const sides = facades(house.plan.outline);
    const layout = layoutOpenings(params, house);
    assert.ok(layout.windowCount > 0);
    for (const opening of layout.openings) {
      const segment = sides[opening.wall][opening.segment];
      assert.ok(Math.abs(opening.u) + opening.width / 2 <= segment.length / 2 - OPENING_GAP / 2 + 1e-9, planShape);
    }
    // Есік алдыңғы жақтағы ең ұзын бөлікте.
    const longest = Math.max(...sides.front.map((segment) => segment.length));
    assert.ok(close(sides.front[layout.door.segment].length, longest), planShape);
  }
});

test('dimensionLines: Г пішінде ұзындық пен ен бөліктерге бөлінеді', () => {
  const { outline } = planOf({ planShape: 'l' });
  const size = { length: 12, width: 8, height: 6 };
  const front = dimensionLines(size, -1, 1, { outline });
  const values = Object.fromEntries(front.labels.map((label) => [label.id, label.value]));
  assert.ok(close(values['length-0'], 8) && close(values['length-1'], 4));
  assert.ok(close(values['width-0'], 8) && close(values['width-1'], 4)); // сол жақта қанаттың ішкі қабырғасы бар
  const right = dimensionLines(size, 1, -1, { outline });
  const ids = right.labels.map((label) => label.id);
  assert.ok(ids.includes('length') && ids.includes('width')); // артқы және оң жақ тұтас
  assert.ok(close(right.labels.find((label) => label.id === 'width').value, 12));
});

test('figureSpotPlan: мүсін ең ұзын алдыңғы қабырғаның жанында тұрады', () => {
  const rect = figureSpotPlan(planOf({ planShape: 'rect' }).outline);
  assert.ok(close(rect.x, 5) && close(rect.z, 4.45));
  const l = figureSpotPlan(planOf({ planShape: 'l' }).outline);
  assert.ok(l.x < 2 && close(l.z, 4.45)); // негізгі блоктың ашық алдыңғы қабырғасы: x ∈ [−6, 2]
});

test('normalizeParams: жоспар пішінінің параметрлері', () => {
  const { params, rejected } = normalizeParams({ planShape: 'u', wingSide: 'up', wingLength: '5,5' });
  assert.equal(params.planShape, 'u');
  assert.equal(params.wingLength, 5.5);
  assert.deepEqual(rejected, ['wingSide']);
});
