// Мансарда терезелері (шатырдың бетінде және шығыңқы) және мұржа.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTIC_HEAD,
  ROOF_THICKNESS,
  ATTIC_SILL,
  CHIMNEY,
  DEFAULTS,
  DORMER_CHEEK,
  DORMER_HEAD,
  buildHouse,
  frontSlope,
  layoutAttic,
  sectionPlane,
  toRadians,
} from '../public/js/house.js';

const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const withDefaults = (extra = {}) => ({ ...DEFAULTS, ...extra });

function run(extra) {
  const params = withDefaults(extra);
  const house = buildHouse(params);
  return { params, house, result: layoutAttic(params, house), slope: frontSlope(params, house) };
}

const of = (result, material) => result.items.filter((piece) => piece.material === material);
const topOf = (piece) => piece.position[1] + piece.size[1] / 2;
const keys = (result) => result.warnings.map((warning) => warning.key);

test('frontSlope: алдыңғы еңістің жазықтығы шатырдың пішініне сай', () => {
  // Екі еңісті, жотасы бойлай: шеті z = 4,5 (ен/2 + шығыңқы), одан жотаға дейін 4,5 м.
  const { slope, house } = run({ roofType: 'gable', roofPitch: 30, roofOverhang: 0.5 });
  const tan = Math.tan(toRadians(30));
  const thick = ROOF_THICKNESS / Math.cos(toRadians(30)); // тақтаның тік қалыңдығы
  assert.ok(close(slope.zEave, 4.5) && close(slope.run, 4.5));
  // Жазықтық шатырдың сыртқы беті: жотада үйдің ең биік нүктесімен бірдей.
  assert.ok(close(slope.eaveY, house.base + house.size.height - 0.5 * tan + thick));
  assert.ok(close(slope.y(0), house.top));
  // Төрт еңісті шатыр тұтас көлем: беті еңістің өз жазықтығы.
  const hipSlope = run({ roofType: 'hip', roofPitch: 30, roofOverhang: 0.5 }).slope;
  assert.ok(close(hipSlope.y(0), run({ roofType: 'hip' }).house.top));
  // Жазықтық: шетінде eaveY, жотада шатырдың ең биік нүктесіне жақын.
  assert.ok(close(slope.y(slope.zEave), slope.eaveY));
  assert.ok(close(slope.y(0), slope.eaveY + 4.5 * tan));
  assert.ok(close(slope.length, 4.5 / Math.cos(toRadians(30))));
  // Екі еңісті шатырда еңіс тарылмайды, төрт еңістіде — тарылады.
  assert.ok(close(slope.halfWidth(0), 5) && close(slope.halfWidth(2), 5));
  const hip = run({ roofType: 'hip' }).slope;
  assert.ok(close(hip.halfWidth(0), 5) && close(hip.halfWidth(2), 3.5));
  // Жазық шатырда және жотасы көлденең жатқанда алдыңғы еңіс жоқ.
  assert.equal(run({ roofType: 'flat' }).slope, null);
  assert.equal(run({ roofType: 'gable', ridge: 'width' }).slope, null);
});

test('шатырдың бетіндегі терезе: еңіспен бірге еңкейіп, оның үстінде жатады', () => {
  const { result, slope } = run({ attic: 'window', atticCount: 2, atticWidth: 1, atticHeight: 1.2 });
  const windows = of(result, 'window');
  assert.equal(windows.length, 2);
  assert.deepEqual(result.attic, { kind: 'window', count: 2, width: 1, height: 1.2 });
  for (const piece of windows) {
    assert.ok(close(piece.tilt, toRadians(30))); // еңістің бұрышы
    assert.deepEqual(piece.size, [1, 0.04, 1.2]);
    const [x, y, z] = piece.position;
    // Ортасы еңіс бойымен шетінен ATTIC_SILL + биіктіктің жартысы қашықтықта.
    const s = ATTIC_SILL + 0.6;
    const onPlane = [slope.zEave - s * Math.cos(toRadians(30)), slope.eaveY + s * Math.sin(toRadians(30))];
    const lift = Math.hypot(z - onPlane[0], y - onPlane[1]);
    assert.ok(lift > 0 && lift < 0.1, 'терезе жазықтықтың сәл үстінде'); // шатырмен араласпайды
    assert.ok(Math.abs(x) + 0.5 <= slope.halfWidth(0));
  }
  // Екі терезе қатар емес, қабырғаның бойына біркелкі таралған.
  assert.ok(close(windows[1].position[0] - windows[0].position[0], 10 / 3));
});

test('шығыңқы терезе: шатырдан шығып тұрады, үсті жотадан төмен', () => {
  const { result, house, slope } = run({ attic: 'dormer', atticCount: 1, atticWidth: 1, atticHeight: 1.2 });
  assert.deepEqual(result.attic, { kind: 'dormer', count: 1, width: 1, height: 1.2 });
  const [walls] = of(result, 'walls');
  const [roof] = of(result, 'roof');
  const [window] = of(result, 'window');

  assert.ok(close(walls.size[0], 1 + 2 * DORMER_CHEEK)); // терезенің екі жағында қабырға
  assert.ok(topOf(roof) < house.top, 'шығыңқы жотадан аспайды');
  assert.ok(window.position[2] > walls.position[2], 'терезе алдыңғы бетте');
  assert.equal(window.tilt, 0); // тік тұрады
  assert.ok(close(window.size[1], 1.2));

  // Үстіндегі тақтаның артқы шеті дәл шатырдың бетімен түйіседі (саңылау да, қабаттасу да жоқ).
  const back = roof.position[2] - roof.size[2] / 2;
  assert.ok(close(topOf(roof), slope.y(back), 1e-6));
  // Денесі шатырдың ішіне батып тұр: астыңғы шеті еңістің астында.
  const front = walls.position[2] + walls.size[2] / 2;
  assert.ok(walls.position[1] - walls.size[1] / 2 < slope.y(front));
});

test('мансарда терезесі сыймайтын жағдайлар', () => {
  // Жазық шатыр мен көлденең жота: терезе салынбайды.
  for (const extra of [{ roofType: 'flat' }, { ridge: 'width' }]) {
    const { result } = run({ attic: 'window', ...extra });
    assert.equal(result.attic, null);
    assert.deepEqual(keys(result), ['warnAtticRoof']);
  }
  // Қысқа еңісте терезенің биіктігі кішірейеді.
  const short = run({ attic: 'window', width: 4, roofOverhang: 0, roofPitch: 20, atticHeight: 2 });
  assert.ok(short.result.attic.height < 2);
  assert.ok(short.result.attic.height <= short.slope.length - ATTIC_SILL - ATTIC_HEAD + 1e-9);
  assert.ok(keys(short.result).includes('warnAtticHeight'));
  // Тым жатық еңісте шығыңқының орнына шатырдың бетіндегі терезе салынады.
  const flatish = run({ attic: 'dormer', roofPitch: 12 });
  assert.equal(flatish.result.attic.kind, 'window');
  assert.deepEqual(keys(flatish.result), ['warnAtticDormer']);
  assert.equal(of(flatish.result, 'walls').length, 0);
});

test('мансарда терезесі қанаттың үстіне және еңістің тарылған жеріне түспейді', () => {
  // П тәрізді үй: шеттегі екі терезе қанаттың үстіне түсті.
  const wings = run({ attic: 'dormer', planShape: 'u', length: 16, atticCount: 4 });
  assert.equal(wings.result.attic.count, 2);
  assert.ok(wings.result.warnings.some((w) => w.key === 'warnAtticSkipped' && w.vars.count === 2));
  const blocks = wings.house.plan.blocks.filter((block) => block.role !== 'main');
  for (const piece of of(wings.result, 'walls')) {
    for (const wing of blocks) {
      const apart = piece.position[0] > wing.x1 || piece.position[0] < wing.x0;
      assert.ok(apart, 'терезе қанаттың үстінде емес');
    }
  }
  // Төрт еңісті шатырда еңіс тарылады: шеттегі терезелер сыймайды.
  const hip = run({ attic: 'window', roofType: 'hip', atticCount: 6, atticWidth: 2 });
  assert.ok(hip.result.attic.count < 6);
  for (const piece of of(hip.result, 'window')) {
    const reach = (ATTIC_SILL + hip.result.attic.height) * Math.cos(toRadians(30));
    assert.ok(Math.abs(piece.position[0]) + 1 <= hip.slope.halfWidth(reach) + 1e-9);
  }
});

test('мұржа: жотаның бойында, шатырдан жоғары шығады', () => {
  for (const [place, sign] of [['left', -1], ['center', 0], ['right', 1]]) {
    const { result, house } = run({ chimney: place });
    const parts = of(result, 'chimney');
    assert.equal(parts.length, 2); // мұржа және оның қалпағы
    const [stack, cap] = parts;
    assert.ok(close(stack.position[0], sign * 2.5) && close(stack.position[2], 0));
    assert.ok(close(stack.size[0], CHIMNEY.size) && close(stack.size[2], CHIMNEY.size));
    assert.ok(close(topOf(stack), house.top + CHIMNEY.rise), 'шатырдан 0,9 м жоғары');
    assert.ok(stack.position[1] - stack.size[1] / 2 < house.base + house.size.height, 'түбі шатырдың астында');
    assert.ok(cap.size[0] > stack.size[0] && close(cap.position[1] - cap.size[1] / 2, topOf(stack)));
    assert.ok(close(result.chimney.top, house.top + CHIMNEY.rise + CHIMNEY.cap, 0.005));
    assert.deepEqual({ ...result.chimney, top: 0 }, { place, size: CHIMNEY.size, top: 0 });
  }
  // Мұржа кез келген шатырға қойылады.
  for (const roofType of ['flat', 'gable', 'hip']) {
    const { result, house } = run({ roofType, chimney: 'right' });
    assert.ok(close(result.chimney.top, house.top + CHIMNEY.rise + CHIMNEY.cap, 0.005));
    assert.deepEqual(keys(result), []);
  }
  assert.equal(run({ chimney: 'none' }).result.chimney, null);
  assert.equal(run({ chimney: 'none' }).result.items.length, 0);
});

test('мансарда терезесі мен шығыңқы үйдің сыртқы өлшемінен аспайды', () => {
  const cases = [
    { attic: 'window', atticCount: 3 },
    { attic: 'dormer', atticCount: 2, atticWidth: 2.5 },
    { attic: 'dormer', roofType: 'hip', atticCount: 2 },
    { attic: 'window', planShape: 'l', length: 14, atticCount: 3 },
    { attic: 'dormer', roofPitch: 55, atticHeight: 1.8, chimney: 'left' },
  ];
  for (const extra of cases) {
    const { result, house, params } = run(extra);
    const o = params.roofOverhang;
    for (const piece of result.items) {
      const [x, y, z] = piece.position;
      const [sx, , sz] = piece.size;
      assert.ok(x - sx / 2 >= house.plan.bounds.x0 - o - 1e-9, JSON.stringify(extra));
      assert.ok(x + sx / 2 <= house.plan.bounds.x1 + o + 1e-9, JSON.stringify(extra));
      assert.ok(z + sz / 2 <= house.plan.bounds.z1 + o + 1e-9, JSON.stringify(extra));
      assert.ok(y > 0, JSON.stringify(extra));
      if (piece.material !== 'chimney') assert.ok(topOf(piece) <= house.top + 1e-9, JSON.stringify(extra));
    }
  }
});

test('sectionPlane: үйді кесетін жазықтық', () => {
  const house = buildHouse(withDefaults({}));
  const at = (extra) => sectionPlane(withDefaults(extra), house);
  assert.equal(at({ section: 'none' }), null);
  // Бойлай кесу: Z осіне перпендикуляр, ортасынан. Үйдің артқы жартысы қалады.
  assert.deepEqual(at({ section: 'lengthwise', sectionAt: 50 }), { kind: 'lengthwise', axis: 'z', value: 0 });
  assert.deepEqual(at({ section: 'lengthwise', sectionAt: 25 }), { kind: 'lengthwise', axis: 'z', value: -2 });
  // Көлденең кесу: X осіне перпендикуляр.
  assert.deepEqual(at({ section: 'crosswise', sectionAt: 25 }), { kind: 'crosswise', axis: 'x', value: -2.5 });
  assert.deepEqual(at({ section: 'crosswise', sectionAt: 95 }), { kind: 'crosswise', axis: 'x', value: 4.5 });
  // Жоспар: көлденең жазықтық, жалпы биіктіктен есептеледі.
  const plan = at({ section: 'plan', sectionAt: 50 });
  assert.equal(plan.axis, 'y');
  assert.ok(close(plan.value, house.top / 2));
  // Жазықтық әрдайым үйдің ішінде қалады.
  for (const kind of ['lengthwise', 'crosswise', 'plan']) {
    for (const sectionAt of [5, 50, 95]) {
      const { axis, value } = at({ section: kind, sectionAt });
      const [from, to] =
        axis === 'y' ? [0, house.top] : axis === 'z' ? [house.plan.bounds.z0, house.plan.bounds.z1] : [house.plan.bounds.x0, house.plan.bounds.x1];
      assert.ok(value > from && value < to, `${kind} ${sectionAt}`);
    }
  }
});
