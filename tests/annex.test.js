// Үйге жалғанған бөліктер: мәтін, орны, бір-біріне кірмеуі, тізбек, қабаттар, сыртқы сызық.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  annexRect,
  baseRects,
  formatAnnexes,
  levelArea,
  nextAnnexId,
  outlineAt,
  parseAnnexes,
  placeAnnexes,
  unionOutline,
  withAnnexes,
} from '../public/js/annex.js';
import { planOutline, polygonArea, rectOutline } from '../public/js/plan.js';

const plan = planOutline({ length: 10, width: 8 }); // x −5…5, z −4…4
const pointsOf = (outline) => outline.map(([x, z]) => `${x},${z}`).sort();

test('мәтін ↔ тізім', () => {
  const text = 'e1:main,r,0,4,4,1-2;e2:e1,f,-0.5,3,3.5,1-1';
  const list = parseAnnexes(text);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], { id: 'e1', parent: 'main', side: 'right', offset: 0, width: 4, depth: 4, from: 1, to: 2 });
  assert.equal(list[1].offset, -0.5);
  assert.equal(formatAnnexes(list), text);
  assert.deepEqual(parseAnnexes(''), []);
  assert.deepEqual(parseAnnexes(null), []);
  for (const bad of ['e1', 'e1:main,x,0,4,4,1-1', 'e1:main,r,0,0.5,4,1-1', 'e1:main,r,0,4,40,1-1', 'e1:main,r,0,4,4,2-1', 'e1:e1,r,0,4,4,1-1', 'e1:main,r,0,4,4,1-1;e1:main,l,0,4,4,1-1', 'e1:main,r,a,4,4,1-1']) {
    assert.equal(parseAnnexes(bad), null, bad);
  }
  assert.equal(nextAnnexId(list), 'e3');
  assert.equal(nextAnnexId([]), 'e1');
});

test('бөліктің орны: ата-бөліктің жағына жабысады', () => {
  const main = { x0: -5, x1: 5, z0: -4, z1: 4 };
  assert.deepEqual(annexRect(main, { side: 'right', offset: 1, width: 4, depth: 3 }), { x0: 5, x1: 8, z0: -1, z1: 3 });
  assert.deepEqual(annexRect(main, { side: 'left', offset: 0, width: 4, depth: 3 }), { x0: -8, x1: -5, z0: -2, z1: 2 });
  assert.deepEqual(annexRect(main, { side: 'front', offset: -2, width: 4, depth: 3 }), { x0: -4, x1: 0, z0: 4, z1: 7 });
  assert.deepEqual(annexRect(main, { side: 'back', offset: 0, width: 10, depth: 2 }), { x0: -5, x1: 5, z0: -6, z1: -4 });
});

test('орналастыру: тізбек, қабаттар, кірмейді, шықпайды', () => {
  const list = parseAnnexes(
    [
      'e1:main,r,0,4,4,1-2', // оң жақта, 1–2 қабат
      'e2:e1,f,0,4,3,1-3', // e1-дің алдында; қабаты e1-ден асып кетпейді → 1–2
      'e3:main,r,0,4,4,1-1', // e1-ге кіреді → салынбайды
      'e4:main,l,3,4,4,1-1', // сол жақтан шығып кетеді (z 1…5, ал үй 4-ке дейін) → салынбайды
      'e5:main,b,0,4,3,2-2', // артта, тек 2-қабатта
      'e6:nothing0,l,0,4,4,1-1',
    ]
      .filter((one) => !one.includes('nothing'))
      .join(';'),
  );
  const placed = placeAnnexes(plan, list, 2);
  assert.deepEqual(
    placed.map((one) => one.id),
    ['e1', 'e2', 'e5'],
  );
  const [e1, e2, e5] = placed;
  assert.deepEqual(e1.rect, { x0: 5, x1: 9, z0: -2, z1: 2 });
  assert.deepEqual(e2.rect, { x0: 5, x1: 9, z0: 2, z1: 5 });
  assert.deepEqual([e2.from, e2.to], [1, 2]);
  assert.deepEqual([e5.from, e5.to], [2, 2]);
  // Үйде бір ғана қабат болса, 2-қабаттағы бөлік салынбайды.
  assert.deepEqual(
    placeAnnexes(plan, list, 1).map((one) => one.id),
    ['e1', 'e2'],
  );
  // Ата-бөлігінен басқа бөлікке жиегімен тиіп тұруы мүмкін (тізбек үйді орап өтеді).
  const touching = parseAnnexes('e1:main,r,-2,4,4,1-1;e2:main,f,4,2,3,1-1;e3:e1,f,0,4,6,1-1');
  assert.deepEqual(
    placeAnnexes(plan, touching, 1).map((one) => one.id),
    ['e1', 'e2', 'e3'],
  );
});

test('сыртқы сызық: бір тікбұрыш, Г пішіні, жалғанған бөлік', () => {
  // Бір тікбұрыш — тікбұрыштың өз сызығы, сол ретпен.
  assert.deepEqual(unionOutline([{ x0: -5, x1: 5, z0: -4, z1: 4 }]), rectOutline(10, 8));
  // Г пішінінің бөліктерінен — planOutline-дың сызығымен бірдей нүктелер.
  const l = planOutline({ length: 10, width: 8, planShape: 'l', wingLength: 4, wingWidth: 4 });
  assert.deepEqual(pointsOf(unionOutline(baseRects(l))), pointsOf(l.outline));
  // Оң жақта бөлік: 8 бұрыш, ауданы 80 + 16, бағыты бірдей (оң аудан).
  const shape = unionOutline([...baseRects(plan), { x0: 5, x1: 9, z0: -2, z1: 2 }]);
  assert.equal(shape.length, 8);
  assert.ok(Math.abs(polygonArea(shape) - 96) < 1e-9);
  // Бір жиекпен тиіп тұрған екі бөлік бір сызыққа бірігеді (артық нүкте жоқ).
  assert.equal(unionOutline([{ x0: 0, x1: 2, z0: 0, z1: 2 }, { x0: 2, x1: 4, z0: 0, z1: 2 }]).length, 4);
});

test('жоспарға қосу: әр қабаттың өз сызығы', () => {
  const list = parseAnnexes('e1:main,r,0,4,4,1-1;e2:main,b,0,4,3,2-2');
  const next = withAnnexes(plan, list, 2);
  assert.equal(next.annexes.length, 2);
  assert.ok(Math.abs(levelArea(next, 1) - 96) < 1e-9);
  assert.ok(Math.abs(levelArea(next, 2) - 92) < 1e-9);
  assert.deepEqual(next.bounds, { x0: -5, x1: 9, z0: -7, z1: 4 });
  assert.deepEqual(outlineAt(next, 1), next.levels[0].outline);
  assert.deepEqual(next.base.outline, plan.outline);
  // Бөлік жоқ болса, жоспар өзгермейді.
  const same = withAnnexes(plan, [], 2);
  assert.deepEqual(same.outline, plan.outline);
  assert.equal(same.levels, null);
  assert.deepEqual(outlineAt(same, 2), plan.outline);
});

// ---- Үйдің қалған бөліктерімен бірге ----

import {
  DEFAULTS,
  buildHouse,
  layoutOpenings,
  layoutRooms,
  normalizeParams,
  quantities,
  WALL_IN,
  WALL_OUT,
} from '../public/js/house.js';
import { sheets } from '../public/js/draw2d.js';
import { estimate } from '../public/js/estimate.js';
import { floorOf, formatPlans, parsePlans, treesOf, withoutAnnex, copyToFloors } from '../public/js/floorplan.js';

const make = (extra) => normalizeParams({ ...DEFAULTS, length: 10, width: 8, floors: 2, rooms: 'auto', ...extra }).params;
const near = (a, b) => Math.abs(a - b) < 1e-6;

test('параметр: бөліктердің мәтіні тексеріледі', () => {
  assert.equal(normalizeParams({ annexes: 'e1:main,r,0,4,4,1-1' }).params.annexes, 'e1:main,r,0,4,4,1-1');
  const bad = normalizeParams({ annexes: 'e1:main,q,0,4,4,1-1' });
  assert.deepEqual(bad.rejected, ['annexes']);
  assert.equal(bad.params.annexes, '');
});

test('үй: габарит, аудан, аласа бөліктің бір еңісті шатыры', () => {
  const params = make({ roofType: 'gable', annexes: 'e1:main,r,0,4,4,1-1' });
  const house = buildHouse(params);
  assert.deepEqual([house.extent.length, house.extent.width], [14, 8]);
  assert.deepEqual(quantities(house), { footprint: 96, floorArea: 176, volume: 528 });
  const shed = house.roofs.parts.find((part) => part.role === 'annex');
  assert.ok(shed.roof.shed, 'аласа бөлікте бір еңісті шатыр');
  assert.equal(shed.level, 1);
  // Қабырғаға тірелетін жағы аласа: жоғарғы қабаттың терезесінің астында қалады.
  const wallTop = house.base + house.floorHeight;
  assert.ok(shed.roof.top - wallTop <= 0.5 + 0.25);
  assert.ok(shed.roof.top < wallTop + params.windowSill);
});

test('үй: биіктігіне жеткен бөлік үйдің шатырымен жабылады, жазық шатыр әр қабатта', () => {
  const tall = buildHouse(make({ roofType: 'gable', annexes: 'e1:main,r,0,4,4,1-2' }));
  const part = tall.roofs.parts.find((one) => one.role === 'annex');
  assert.ok(!part.roof.shed);
  assert.equal(part.roof.axis, 'x', 'жотасы сыртқа қарай');
  assert.ok(near(part.center[0], 4.5), 'блок ата-бөліктің ортасына дейін созылады');

  const flat = buildHouse(make({ roofType: 'flat', roofOverhang: 0, annexes: 'e1:main,r,0,4,4,1-1' }));
  const slabs = flat.roofs.parts.filter((one) => one.kind === 'slab');
  assert.equal(slabs.length, 2);
  const low = slabs.find((one) => one.level === 1);
  assert.ok(near(low.bottom, flat.base + flat.floorHeight));
  assert.deepEqual(pointsOf(low.outline), pointsOf(rectOutline(4, 4).map(([x, z]) => [x + 7, z])));
});

test('бөлмелер: жалғанған бөлік — бөлек бөлме, араларында аралық қабырға', () => {
  const params = make({ annexes: 'e1:main,r,0,4,4,1-1' });
  const house = buildHouse(params);
  const rooms = layoutRooms(params, house);
  const [first, second] = rooms.floors;
  const annexRoom = first.rooms.find((room) => room.rect.x0 > 4.7);
  assert.ok(annexRoom, 'бірінші қабатта жалғанған бөлменің бөлмесі бар');
  assert.equal(annexRoom.key, 'roomRoom');
  // Бөлме ата-бөліктің сыртқы қабырғасының орнына кіреді: араларында тек аралық қабырға.
  assert.ok(near(annexRoom.rect.x0, 5 - WALL_OUT + WALL_IN));
  assert.ok(near(annexRoom.rect.x1, 9 - WALL_OUT));
  const junction = first.walls.find((wall) => near(wall.x0, 5 - WALL_OUT) && near(wall.x1, 5 - WALL_OUT + WALL_IN));
  assert.ok(junction && near(junction.z0, -2 + WALL_OUT) && near(junction.z1, 2 - WALL_OUT));
  // Үйдің өз бөлмелерінің аттары бөлік жалғанғанға дейінгідей.
  const plain = layoutRooms(make({}), buildHouse(make({})));
  assert.deepEqual(
    first.rooms.filter((room) => room !== annexRoom).map((room) => room.key),
    plain.floors[0].rooms.map((room) => room.key),
  );
  // Екінші қабатта бөлік жоқ.
  assert.equal(second.rooms.length, plain.floors[1].rooms.length);
  assert.deepEqual(second.outline, house.plan.base.outline);
});

test('ойықтар: терезе әр қабаттың өз қабырғасында, есік орнынан көшпейді', () => {
  const plain = make({ doorWall: 'front', windowsRight: 2 });
  const params = make({ doorWall: 'front', windowsRight: 2, annexes: 'e1:main,r,0,4,4,1-1;e2:main,f,3,3,3,1-1' });
  const before = layoutOpenings(plain, buildHouse(plain)).door;
  const after = layoutOpenings(params, buildHouse(params));
  assert.ok(near(before.center[0], after.door.center[0]) && near(before.center[2], after.door.center[2]));
  // Оң жақтағы терезелер: бірінші қабатта бөлік жапқан қабырғада терезе жоқ, бөліктің сыртқы қабырғасында бар;
  // екінші қабатта бөлік жоқ, терезелер үйдің өз қабырғасында.
  const right = (floor) => after.openings.filter((one) => one.kind === 'window' && one.wall === 'right' && one.floor === floor);
  const onMain = (one) => Math.abs(one.center[0] - 5) < 0.05;
  assert.ok(right(1).some((one) => Math.abs(one.center[0] - 9) < 0.05));
  assert.ok(right(1).every((one) => !(onMain(one) && Math.abs(one.center[2]) < 2)));
  assert.ok(right(2).length === 2 && right(2).every(onMain));
});

test('сызба мен есеп бөлікті ескереді', () => {
  const params = make({ annexes: 'e1:main,b,0,4,3,2-2' });
  const house = buildHouse(params);
  const list = sheets(params, house);
  const plan1 = list.find((sheet) => sheet.id === 'plan-1');
  const plan2 = list.find((sheet) => sheet.id === 'plan-2');
  const close = (a, b) => Math.abs(a - b) < 0.05; // сызбадағы ойықтар қабырғадан сәл шығады
  assert.ok(close(plan1.bounds.y0, -4) && close(plan2.bounds.y0, -7), 'екінші қабаттың жоспары артқа қарай ұзынырақ');
  const plain = estimate(make({}), buildHouse(make({})));
  const more = estimate(params, house);
  assert.ok(more.totals.wallVolume > plain.totals.wallVolume);
});

test('жоспар мәтіні: жалғанған бөліктің ағашы атымен сақталады', () => {
  const plans = parsePlans('1:x5000(l,k)|e2=b|e1=z5000(w,s);2:b');
  const first = plans.get(1);
  assert.equal(first.length, 1);
  assert.deepEqual(Object.keys(first.annex).sort(), ['e1', 'e2']);
  assert.equal(formatPlans(plans), '1:x5000(l,k)|e1=z5000(w,s)|e2=b;2:b');
  const rects = [{ key: 'main' }, { key: 'e1' }, { key: 'e3' }];
  const trees = treesOf(first, rects);
  assert.equal(trees[2], null, 'жазылмаған бөлік автоматты бөлінеді');
  assert.deepEqual(floorOf(rects, trees).annex, { e1: first.annex.e1 });
  assert.equal(withoutAnnex('1:x5000(l,k)|e2=b|e1=z5000(w,s)', ['e1']), '1:x5000(l,k)|e2=b');
  // Барлық қабатқа көшіргенде басқа қабаттағы бөліктің өз жоспары сақталады.
  const copied = parsePlans(copyToFloors('2:b|e5=k', 2, parsePlans('1:l|e1=w').get(1)));
  assert.deepEqual(Object.keys(copied.get(2).annex).sort(), ['e1', 'e5']);
});

// ---- Ортақ төрт еңісті шатыр ----

import { maximalRects, mergedHips } from '../public/js/roof.js';

test('ең үлкен тікбұрыштар: тікбұрышқа біріккен бөліктер — бір тікбұрыш, Г — екі', () => {
  const box = [
    { x0: -4.5, x1: 4.5, z0: -4, z1: 4 },
    { x0: 4.5, x1: 8.5, z0: -4, z1: 0 },
    { x0: 4.5, x1: 8.5, z0: 0, z1: 4 },
  ];
  assert.deepEqual(maximalRects(box), [{ x0: -4.5, x1: 8.5, z0: -4, z1: 4 }]);
  const l = [
    { x0: 0, x1: 10, z0: 0, z1: 4 },
    { x0: 6, x1: 10, z0: 4, z1: 12 },
  ];
  const found = maximalRects(l).map((rect) => `${rect.x0},${rect.x1},${rect.z0},${rect.z1}`).sort();
  assert.deepEqual(found, ['0,10,0,4', '6,10,0,12']);
});

test('ортақ шатыр: бөліктер бір шатырға бірігеді, артық сызық жоқ, ішкі бұрышта ендова бар', () => {
  // Nurasyl-дың үйі: 9 × 8 және оң жағында бірінің алдында бірі тұрған екі бөлік → 13 × 8 тікбұрыш.
  const params = make({ length: 9, width: 8, floors: 1, roofType: 'hip', roofPitch: 17, roofOverhang: 0.5, annexes: 'e1:main,r,-2,4,4,1-1;e2:e1,f,0,4,4,1-1' });
  const house = buildHouse(params);
  assert.deepEqual(house.roofs.parts.map((part) => part.kind), ['hips']);
  const [roof] = house.roofs.parts;
  assert.equal(roof.blocks.length, 1, 'бір тұтас шатыр');
  // Тікбұрыштың төрт еңісті шатыры: жота, төрт қабырға және шеті (төрт жақ) — басқа сызық жоқ.
  assert.equal(roof.lines.length, 9);

  // Г пішінді жоспар: ішкі бұрыштан 45°-пен ендова шығады, ол екі еңістің түйіскен жері.
  const l = mergedHips(
    [
      { x0: 0, x1: 10, z0: 0, z1: 4 },
      { x0: 6, x1: 10, z0: 4, z1: 12 },
    ],
    3,
    { pitch: 30, overhang: 0 },
  );
  const fromCorner = ([x0, y0, z0, x1, y1, z1]) =>
    Math.abs(y1 - y0) > 1e-6 && ((near(x0, 6) && near(z0, 4)) || (near(x1, 6) && near(z1, 4)));
  const valley = l.lines.find(fromCorner);
  assert.ok(valley, 'ішкі бұрыштан ендова');
  const [x0, ya, z0, x1, yb, z1] = valley;
  assert.ok(Math.abs(ya - yb) > 0.5, 'ендова ішке қарай көтеріледі');
  assert.ok(near(Math.abs(x1 - x0), Math.abs(z1 - z0)), 'ендова 45°-пен жүреді');
  // Шатырдың ең биік жері — 4 м-лік бөліктің ортасы: 2 м × tan 30°.
  assert.ok(near(l.top, 3 + 2 * Math.tan(Math.PI / 6)));
});
