// Қабаттардың ішкі жоспары: бөлмелер, аттары, аудандары және аралық қабырғалар.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULTS,
  MIN_ROOM,
  FLOOR_SLAB,
  WALL_IN,
  WALL_OUT,
  buildHouse,
  interiorRects,
  layoutRooms,
  splitRect,
} from '../public/js/house.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const withDefaults = (extra = {}) => ({ ...DEFAULTS, ...extra });
const plan = (extra) => layoutRooms(withDefaults(extra));
const size = (rect) => [rect.x1 - rect.x0, rect.z1 - rect.z0];
const overlap = (a, b) => a.x0 < b.x1 - 1e-9 && b.x0 < a.x1 - 1e-9 && a.z0 < b.z1 - 1e-9 && b.z0 < a.z1 - 1e-9;

test('splitRect: ең ұзын жағы бойымен бөлінеді, қабырғаға орын қалады', () => {
  const rect = { x0: 0, x1: 10, z0: 0, z1: 6 };
  assert.deepEqual(splitRect(rect, 1), [rect]);

  // Екіге: ұзын жағы — X, сондықтан тік қабырға ортасында тұрады.
  const walls = [];
  const two = splitRect(rect, 2, walls);
  assert.equal(two.length, 2);
  assert.ok(close(two[0].x1, 5 - WALL_IN / 2) && close(two[1].x0, 5 + WALL_IN / 2));
  assert.deepEqual(walls, [{ x0: 5 - WALL_IN / 2, x1: 5 + WALL_IN / 2, z0: 0, z1: 6 }]);

  // Төртке: екі рет бөлінеді, бөлмелер бір-біріне кірмейді.
  const four = splitRect(rect, 4, []);
  assert.equal(four.length, 4);
  for (let i = 0; i < four.length; i += 1) {
    for (let j = i + 1; j < four.length; j += 1) assert.equal(overlap(four[i], four[j]), false);
  }
  // Барлық бөлменің ауданы бастапқы ауданнан қабырғалардың орнына ғана кем.
  const total = four.reduce((sum, room) => sum + (room.x1 - room.x0) * (room.z1 - room.z0), 0);
  assert.ok(total < 60 && total > 60 - 3 * 10 * WALL_IN);

  // Тым кішкентай тікбұрыш бөлінбейді.
  const tiny = { x0: 0, x1: 3, z0: 0, z1: 2.5 };
  assert.deepEqual(splitRect(tiny, 4), [tiny]);
  for (const room of splitRect({ x0: 0, x1: 7, z0: 0, z1: 3 }, 8)) {
    assert.ok(Math.min(...size(room)) >= MIN_ROOM - 1e-9);
  }
});

test('interiorRects: ішкі кеңістік сыртқы қабырғаның қалыңдығына кішірейеді', () => {
  const house = buildHouse(withDefaults({ length: 10, width: 8 }));
  const { rects, walls } = interiorRects(house);
  assert.equal(rects.length, 1);
  assert.deepEqual(rects[0], { role: 'main', key: 'main', x0: -4.7, x1: 4.7, z0: -3.7, z1: 3.7 });
  assert.deepEqual(walls, []);

  // Г тәрізді үй: қанат бөлек бөлме, негізгі блоктан аралық қабырғамен бөлінеді.
  const wing = buildHouse(withDefaults({ planShape: 'l', length: 14, wingLength: 4, wingWidth: 4 }));
  const result = interiorRects(wing);
  assert.equal(result.rects.length, 2);
  const [main, side] = result.rects;
  assert.equal(side.role, 'wing');
  assert.equal(side.key, 'w0');
  assert.ok(close(main.z1, 4 - WALL_OUT));
  assert.ok(close(side.z0, main.z1 + WALL_IN) && close(side.z1, 8 - WALL_OUT));
  assert.equal(result.walls.length, 1);
  assert.ok(close(result.walls[0].z0, main.z1) && close(result.walls[0].x0, side.x0));
});

test('layoutRooms: әр қабатта бөлмелер, еден мен төбенің биіктігі', () => {
  const house = buildHouse(withDefaults({ floors: 2, floorHeight: 3, plinthHeight: 0.6 }));
  const result = layoutRooms(withDefaults({ floors: 2, floorHeight: 3, plinthHeight: 0.6 }), house);
  assert.equal(result.floors.length, 2);
  assert.equal(result.thickness, WALL_OUT);
  assert.equal(result.slab, FLOOR_SLAB);
  const [first, second] = result.floors;
  assert.deepEqual([first.level, first.floor, first.ceiling], [1, 0.6, 3.6 - FLOOR_SLAB]);
  assert.deepEqual([second.level, second.floor, second.ceiling], [2, 3.6, 6.6 - FLOOR_SLAB]);
  // Таза аудан — барлық бөлменің ауданының қосындысы, құрылыс ауданынан кіші.
  const sum = result.floors.flatMap((floor) => floor.rooms).reduce((total, room) => total + room.area, 0);
  assert.ok(close(result.netArea, Math.round(sum * 100) / 100, 0.02));
  assert.ok(result.netArea < 80 * 2);

  assert.equal(layoutRooms(withDefaults({ rooms: 'none' })), null);
});

test('бөлмелердің аты: кіреберіс есікке жақын, жоғарғы қабатта жатын бөлме', () => {
  const front = plan({ doorWall: 'front', doorPosition: 'center', roomCount: 4 });
  const [ground, upper] = front.floors;
  const hall = ground.rooms.find((room) => room.key === 'roomHall');
  assert.ok(hall, 'бірінші қабатта кіреберіс бар');
  assert.ok(hall.center[1] > 0, 'кіреберіс алдыңғы жақта (есіктің қасында)');
  assert.deepEqual(
    ground.rooms.map((room) => room.key).sort(),
    ['roomBath', 'roomHall', 'roomKitchen', 'roomLiving'],
  );
  // Жоғарғы қабатта кіреберіс жоқ, жатын бөлмелер нөмірленген.
  assert.ok(!upper.rooms.some((room) => room.key === 'roomHall'));
  const beds = upper.rooms.filter((room) => room.key === 'roomBedroom');
  assert.deepEqual(beds.map((room) => room.index), [1, 2, 3]); // жоғарғы қабатта қалғандары — жатын бөлме
  // Есік артқа ауысса, кіреберіс те артқа ауысады.
  const back = plan({ doorWall: 'back', roomCount: 4 });
  assert.ok(back.floors[0].rooms.find((room) => room.key === 'roomHall').center[1] < 0);
  // Бір ғана бөлме болса, ол қонақ бөлме деп аталады.
  const single = plan({ roomCount: 1, floors: 1 });
  assert.deepEqual(single.floors[0].rooms.map((room) => [room.key, room.index]), [['roomLiving', 0]]);
});

test('бөлмелер мен қабырғалар үйдің ішінде қалады және бір-біріне кірмейді', () => {
  const cases = [
    {},
    { roomCount: 6, floors: 3 },
    { planShape: 'l', length: 14, roomCount: 5 },
    { planShape: 'u', length: 16, roomCount: 3 },
    { planShape: 't', length: 12, wingWidth: 3, roomCount: 2 },
    { length: 5, width: 4, roomCount: 8, floors: 1 },
  ];
  for (const extra of cases) {
    const params = withDefaults(extra);
    const house = buildHouse(params);
    const result = layoutRooms(params, house);
    const { bounds } = house.plan;
    for (const floor of result.floors) {
      for (const room of floor.rooms) {
        const { rect } = room;
        assert.ok(rect.x0 >= bounds.x0 + WALL_OUT - 1e-9, JSON.stringify(extra));
        assert.ok(rect.x1 <= bounds.x1 - WALL_OUT + 1e-9, JSON.stringify(extra));
        assert.ok(rect.z0 >= bounds.z0 + WALL_OUT - 1e-9, JSON.stringify(extra));
        assert.ok(rect.z1 <= bounds.z1 - WALL_OUT + 1e-9, JSON.stringify(extra));
        assert.ok(Math.min(...size(rect)) >= MIN_ROOM - 1e-9, `${JSON.stringify(extra)} ${JSON.stringify(rect)}`);
        assert.ok(room.area > 0);
      }
      for (let i = 0; i < floor.rooms.length; i += 1) {
        for (let j = i + 1; j < floor.rooms.length; j += 1) {
          assert.equal(overlap(floor.rooms[i].rect, floor.rooms[j].rect), false, JSON.stringify(extra));
        }
      }
      // Аралық қабырға бөлменің ішінен өтпейді.
      for (const wall of floor.walls) {
        for (const room of floor.rooms) assert.equal(overlap(wall, room.rect), false, JSON.stringify(extra));
      }
    }
  }
});
