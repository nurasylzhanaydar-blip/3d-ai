// Әр қабаттың өз жоспары: бөлмелердің ағашы, қабырғаны жылжыту, бөлу, біріктіру, өлшем.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MIN_SPACE,
  PARTITION,
  ROOM_KEYS,
  canResize,
  copyToFloors,
  formatPlans,
  formatTree,
  layoutTree,
  mergeRoom,
  moveWall,
  nodeAt,
  parsePlans,
  rectAt,
  resizeRoom,
  setRoomKey,
  splitRoom,
  swapRooms,
  wallRange,
  withFloor,
} from '../public/js/floorplan.js';
import { DEFAULTS, buildHouse, layoutRooms, normalizeParams } from '../public/js/house.js';
import { floorTrees, interiorRects } from '../public/js/rooms.js';
import { decodeParams, encodeParams } from '../public/js/share.js';

const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const RECT = { x0: 0, x1: 10, z0: 0, z1: 8 };
const size = (rect) => [rect.x1 - rect.x0, rect.z1 - rect.z0];
const areaOf = (rect) => (rect.x1 - rect.x0) * (rect.z1 - rect.z0);

// Бөлмелер тікбұрышты түгел жабады: бөлмелер мен қабырғалардың ауданы тікбұрыштың ауданына тең,
// бөлмелер бір-біріне кірмейді, әрқайсысы MIN_SPACE-тен тар емес.
function assertTiles(out, rect) {
  const total = [...out.rooms.map((room) => room.rect), ...out.walls].reduce((sum, r) => sum + areaOf(r), 0);
  assert.ok(close(total, areaOf(rect), 1e-6), `аудан ${total}`);
  for (const [i, a] of out.rooms.entries()) {
    const [w, d] = size(a.rect);
    assert.ok(w >= MIN_SPACE - 1e-9 && d >= MIN_SPACE - 1e-9, `тар бөлме ${w} × ${d}`);
    for (const b of out.rooms.slice(i + 1)) {
      const overlap =
        Math.min(a.rect.x1, b.rect.x1) - Math.max(a.rect.x0, b.rect.x0) > 1e-9 &&
        Math.min(a.rect.z1, b.rect.z1) - Math.max(a.rect.z0, b.rect.z0) > 1e-9;
      assert.ok(!overlap, `${a.path} мен ${b.path} қабаттасты`);
    }
  }
}

test('мәтін ↔ жоспар: оқу, жазу, бүлінген мәтін', () => {
  const text = '1:x5000(l,z4000(w,b))|k;2:x5000(b,b)';
  const plans = parsePlans(text);
  assert.equal(plans.size, 2);
  assert.equal(plans.get(1).length, 2);
  assert.deepEqual(plans.get(1)[1], { key: 'roomKitchen' });
  assert.equal(plans.get(1)[0].axis, 'x');
  assert.equal(plans.get(1)[0].at, 0.5);
  assert.equal(formatPlans(plans), text);
  // Бос орындар елеусіз, қабаттар ретке келтіріледі.
  assert.equal(formatPlans(parsePlans(' 2:b ; 1:l ')), '1:l;2:b');
  assert.equal(parsePlans('').size, 0);
  assert.equal(parsePlans(null).size, 0);
  // Бүлінген мәтін.
  for (const bad of ['1:', '1:q', '1:x5000(l)', '1:x0(l,b)', '1:x10000(l,b)', '1:x5000(l,b', 'x:l', '0:l', '1:l;1:b', '1:lb']) {
    assert.equal(parsePlans(bad), null, bad);
  }
  // Әр бөлме түрінің әрпі бар.
  for (const key of ROOM_KEYS) assert.equal(parsePlans(`1:${formatTree({ key })}`).get(1)[0].key, key);
});

test('ағаш тікбұрышқа салынады: бөлмелер түгел жабады, қабырға ортасында', () => {
  const tree = parsePlans('1:x5000(l,z4000(w,b))').get(1)[0];
  const out = layoutTree(tree, RECT);
  assert.equal(out.rooms.length, 3);
  assert.equal(out.walls.length, 2);
  assertTiles(out, RECT);
  const [root] = out.walls;
  assert.deepEqual([root.axis, root.path], ['x', '']);
  assert.ok(close(root.cut, 5));
  assert.ok(close(root.x1 - root.x0, PARTITION));
  // Бөлмелердің мекенжайы.
  assert.deepEqual(out.rooms.map((room) => room.path), ['a', 'ba', 'bb']);
  assert.deepEqual(out.rooms.map((room) => room.key), ['roomLiving', 'roomBath', 'roomBedroom']);
  assert.deepEqual(rectAt(tree, RECT, 'ba'), out.rooms[1].rect);
  assert.equal(nodeAt(tree, 'bb').key, 'roomBedroom');
  assert.equal(nodeAt(tree, 'ab'), null);
});

test('қабырғаны жылжыту: бөлмелер MIN_SPACE-тен тарылмайды', () => {
  const tree = parsePlans('1:x5000(l,z4000(w,b))').get(1)[0];
  const moved = moveWall(tree, '', RECT, 3.2);
  assert.ok(close(layoutTree(moved, RECT).walls[0].cut, 3.2, 1e-3));
  // Тым алысқа тартса, шекте тоқтайды.
  const far = layoutTree(moveWall(tree, '', RECT, -5), RECT);
  assert.ok(close(far.rooms[0].rect.x1 - far.rooms[0].rect.x0, MIN_SPACE, 1e-3));
  assertTiles(far, RECT);
  const range = wallRange(tree, '', RECT);
  assert.equal(range.axis, 'x');
  assert.ok(close(range.min, MIN_SPACE + PARTITION / 2));
  assert.ok(close(range.max, 10 - MIN_SPACE - PARTITION / 2));
  // Ішкі қабырға (z бойымен) өз аймағында ғана жылжиды.
  const inner = layoutTree(moveWall(tree, 'b', RECT, 6), RECT);
  assert.ok(close(inner.walls[1].cut, 6, 1e-3));
  assertTiles(inner, RECT);
  // Бастапқы ағаш өзгермейді.
  assert.equal(tree.at, 0.5);
});

test('бөлмені бөлу, біріктіру, атын өзгерту', () => {
  const tree = parsePlans('1:x5000(l,b)').get(1)[0];
  // Ұзын жағы бойымен: 4,94 × 8 бөлме z бойымен бөлінеді.
  const split = splitRoom(tree, 'b', RECT);
  assert.equal(nodeAt(split, 'b').axis, 'z');
  assert.deepEqual([nodeAt(split, 'ba').key, nodeAt(split, 'bb').key], ['roomBedroom', 'roomBedroom']);
  assertTiles(layoutTree(split, RECT), RECT);
  // Қонақ бөлмені бөлсе, жаңасы — «Бөлме».
  assert.equal(nodeAt(splitRoom(tree, 'a', RECT, 'x'), 'ab').key, 'roomRoom');
  // Орын жетпесе, бөлінбейді.
  assert.equal(splitRoom(tree, 'a', { x0: 0, x1: 3, z0: 0, z1: 1.5 }, 'z'), null);

  // Біріктіру: көршісі де бір бөлме болса ғана.
  const merged = mergeRoom(split, 'ba');
  assert.deepEqual(nodeAt(merged, 'b'), { key: 'roomBedroom' });
  assert.equal(mergeRoom(split, 'a'), null); // арғы жағында екі бөлме бар
  assert.equal(mergeRoom(tree, ''), null);
  assert.deepEqual(mergeRoom(tree, 'a'), { key: 'roomLiving' });

  // Аты.
  assert.equal(nodeAt(setRoomKey(tree, 'b', 'roomOffice'), 'b').key, 'roomOffice');
  assert.equal(setRoomKey(tree, 'b', 'nonsense'), tree);
  assert.equal(setRoomKey(tree, '', 'roomOffice'), tree); // бөлгішке ат берілмейді
});

test('бөлменің өлшемін санмен беру: жанындағы қабырға жылжиды', () => {
  const tree = parsePlans('1:x5000(l,z4000(w,b))').get(1)[0];
  // Жуынатын бөлменің ені (x) — оң жақта қабырға жоқ, сол жағындағысы жылжиды.
  const wide = resizeRoom(tree, 'ba', RECT, 'x', 3.5);
  const bath = rectAt(wide, RECT, 'ba');
  assert.ok(close(bath.x1 - bath.x0, 3.5, 1e-3), `ені ${bath.x1 - bath.x0}`);
  // Ұзындығы (z) — астындағы қабырға жылжиды.
  const deep = resizeRoom(tree, 'ba', RECT, 'z', 2.4);
  const room = rectAt(deep, RECT, 'ba');
  assert.ok(close(room.z1 - room.z0, 2.4, 1e-3), `ұзындығы ${room.z1 - room.z0}`);
  assertTiles(layoutTree(deep, RECT), RECT);
  // Қонақ бөлменің ұзындығын өзгертетін қабырға жоқ (ол бүкіл тереңдікті алады).
  assert.equal(canResize(tree, 'a', 'z'), false);
  assert.equal(canResize(tree, 'a', 'x'), true);
  assert.equal(resizeRoom(tree, 'a', RECT, 'z', 3), tree);
});

test('қабатқа жазу, автоматқа қайтару, барлық қабатқа көшіру', () => {
  const trees = parsePlans('1:x5000(l,b)').get(1);
  let text = withFloor('', 2, trees);
  assert.equal(text, '2:x5000(l,b)');
  text = withFloor(text, 1, [{ key: 'roomGrand' }]);
  assert.equal(text, '1:g;2:x5000(l,b)');
  assert.equal(withFloor(text, 2, null), '1:g');
  assert.equal(copyToFloors('1:g', 3, trees), '1:x5000(l,b);2:x5000(l,b);3:x5000(l,b)');
});

test('бөлмелер: қолмен өзгертілген қабат өз жоспарымен, қалғаны автоматты', () => {
  const params = { ...DEFAULTS, floors: 2, rooms: 'auto', roomCount: 4 };
  const house = buildHouse(params);
  const { rects } = interiorRects(house);

  // Автоматты қабаттың ағашы бұрынғы бөлумен дәл бірдей.
  const auto = layoutRooms(params, house);
  const { trees, own } = floorTrees(params, house, 2);
  assert.equal(own, false);
  const again = layoutTree(trees[0], rects[0]).rooms;
  assert.equal(again.length, auto.floors[1].rooms.length);
  for (const room of auto.floors[1].rooms) {
    const same = again.find((one) => close(one.rect.x0, room.rect.x0, 1e-6) && close(one.rect.z0, room.rect.z0, 1e-6));
    assert.ok(same, 'бөлме табылмады');
    assert.equal(same.key, room.key);
  }

  // 2-қабатты қолмен өзгертеміз: үлкен зал және кабинет.
  const mine = [moveWall(splitRoom({ key: 'roomGrand' }, '', rects[0], 'x'), '', rects[0], 3)];
  const edited = { ...params, plans: withFloor('', 2, [setRoomKey(mine[0], 'b', 'roomOffice')]) };
  const plan = layoutRooms(edited, buildHouse(edited));
  assert.equal(plan.floors[0].own, false);
  assert.equal(plan.floors[1].own, true);
  assert.deepEqual(plan.floors[1].rooms.map((room) => room.key).sort(), ['roomGrand', 'roomOffice']);
  assert.deepEqual(plan.floors[0].rooms.map((room) => room.key), auto.floors[0].rooms.map((room) => room.key));
  const wall = plan.floors[1].walls.find((one) => one.path === '');
  assert.ok(close(wall.cut, 3, 1e-3));
  assert.equal(floorTrees(edited, buildHouse(edited), 2).own, true);

  // Жоспардың пішіні өзгерсе (қанат қосылса), ескі жоспар сыймайды — қабат автоматты бөлінеді.
  const shaped = { ...edited, planShape: 'l' };
  assert.equal(layoutRooms(shaped, buildHouse(shaped)).floors[1].own, false);
});

test('жоспар сақталады және сілтемемен бөлісіледі', () => {
  const plans = '2:x5000(l,z4000(w,b))';
  assert.equal(normalizeParams({ plans }).params.plans, plans);
  assert.equal(normalizeParams({ plans: ' 2 : x5000( l , z4000( w , b ) ) ' }).params.plans, plans);
  const bad = normalizeParams({ plans: '2:x5000(l' });
  assert.equal(bad.params.plans, '');
  assert.ok(bad.rejected.includes('plans'));
  assert.ok(normalizeParams({ plans: 42 }).rejected.includes('plans'));
  assert.ok(normalizeParams({ plans: `1:${'x5000(l,'.repeat(600)}` }).rejected.includes('plans'));

  const shared = decodeParams(encodeParams({ ...DEFAULTS, plans }));
  assert.equal(shared.params.plans, plans);
  assert.equal(encodeParams(DEFAULTS), '');
});

test('бөлмелердің орнын ауыстыру: аттары алмасады, қабырғалар орнында қалады', () => {
  const trees = [parsePlans('1:x5000(l,z4000(w,b))').get(1)[0], { key: 'roomKitchen' }];
  // Бір тікбұрыштың ішінде.
  const inside = swapRooms(trees, { part: 0, path: 'a' }, { part: 0, path: 'bb' });
  assert.equal(nodeAt(inside[0], 'a').key, 'roomBedroom');
  assert.equal(nodeAt(inside[0], 'bb').key, 'roomLiving');
  assert.equal(nodeAt(inside[0], '').at, 0.5); // қабырға орнында
  // Негізгі бөлік пен қанат арасында.
  const across = swapRooms(trees, { part: 0, path: 'ba' }, { part: 1, path: '' });
  assert.equal(nodeAt(across[0], 'ba').key, 'roomKitchen');
  assert.equal(across[1].key, 'roomBath');
  // Бөлгішпен, өзімен-өзі не жоқ бөлмемен ауыстыруға болмайды.
  assert.equal(swapRooms(trees, { part: 0, path: '' }, { part: 1, path: '' }), null);
  assert.equal(swapRooms(trees, { part: 0, path: 'a' }, { part: 0, path: 'a' }), null);
  assert.equal(swapRooms(trees, { part: 0, path: 'a' }, { part: 5, path: '' }), null);
  // Бастапқы ағаштар өзгермейді.
  assert.equal(nodeAt(trees[0], 'a').key, 'roomLiving');
});
