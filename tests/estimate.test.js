// Материал есебі: аудан, көлем және материалдың саны.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BRICKS_PER_M3,
  DEFAULTS,
  TILES_PER_M2,
  WASTE,
  buildHouse,
  estimate,
  layoutOpenings,
  polygonArea,
  offsetOutline,
} from '../public/js/house.js';
import { WALL_OUT } from '../public/js/rooms.js';

const close = (a, b, eps = 0.02) => Math.abs(a - b) <= eps;
const withDefaults = (extra = {}) => ({ ...DEFAULTS, ...extra });
const take = (extra) => estimate(withDefaults(extra));
const group = (result, key) => result.groups.find((item) => item.key === key);
const value = (result, groupKey, rowKey) => group(result, groupKey)?.rows.find((row) => row.key === rowKey)?.value;

test('қабырға: сыртқы беті ойықтарсыз, көлемі қалыңдығына сай', () => {
  const params = withDefaults({ length: 10, width: 8, floors: 2, floorHeight: 3 });
  const house = buildHouse(params);
  const layout = layoutOpenings(params, house);
  const result = estimate(params, house);

  // Сыртқы беті = периметр × биіктік − ойықтар.
  const openings = layout.openings.reduce((sum, item) => sum + item.width * item.height, 0);
  assert.ok(close(value(result, 'estGroupWalls', 'estWallArea'), 36 * 6 - openings));
  // Көлемі = қабырғаның жоспардағы ауданы × биіктік − ойықтар.
  const ring = polygonArea(house.plan.outline) - polygonArea(offsetOutline(house.plan.outline, -WALL_OUT));
  assert.ok(close(value(result, 'estGroupWalls', 'estWallVolume'), ring * 6 - openings * WALL_OUT));
  assert.ok(ring > 10 && ring < 12); // 36 м периметр × 0,3 м
});

test('кірпіш пен черепица: нормамен және қалдығымен есептеледі', () => {
  const brick = take({ wallTexture: 'brick', roofTexture: 'tile' });
  const volume = value(brick, 'estGroupWalls', 'estWallVolume');
  assert.equal(value(brick, 'estGroupWalls', 'estBricks'), Math.round(volume * BRICKS_PER_M3 * WASTE));
  const roofArea = value(brick, 'estGroupRoof', 'estRoofArea');
  assert.equal(value(brick, 'estGroupRoof', 'estTiles'), Math.round(roofArea * TILES_PER_M2 * WASTE));

  // Басқа материал таңдалса, кірпіш саналмайды — ауданы беріледі.
  const plaster = take({ wallTexture: 'plaster', roofTexture: 'seam' });
  assert.equal(value(plaster, 'estGroupWalls', 'estBricks'), undefined);
  assert.ok(value(plaster, 'estGroupWalls', 'estFinish') > 0);
  assert.ok(close(value(plaster, 'estGroupRoof', 'estRoofCover'), value(plaster, 'estGroupRoof', 'estRoofArea') * WASTE));
  // Жазық шатырға черепица саналмайды.
  const flat = take({ roofType: 'flat', roofTexture: 'tile' });
  assert.equal(value(flat, 'estGroupRoof', 'estTiles'), undefined);
});

test('шатырдың ауданы еңіске қарай ұлғаяды', () => {
  const flat = value(take({ roofType: 'flat' }), 'estGroupRoof', 'estRoofArea');
  const gentle = value(take({ roofType: 'gable', roofPitch: 20 }), 'estGroupRoof', 'estRoofArea');
  const steep = value(take({ roofType: 'gable', roofPitch: 50 }), 'estGroupRoof', 'estRoofArea');
  assert.ok(flat < gentle && gentle < steep);
  // 1 / cos(еңіс) заңдылығы.
  assert.ok(close(gentle, flat / Math.cos((20 * Math.PI) / 180), 0.05));
});

test('терезе, есік, бетон және телім жолдары', () => {
  const result = take({ garageSide: 'right', plinthHeight: 0.6, trees: 5 });
  const openings = group(result, 'estGroupOpenings');
  const windows = openings.rows.find((row) => row.key === 'estWindows');
  assert.ok(windows.value > 5 && windows.note.unit === 'm2' && windows.note.value > 0);
  assert.equal(openings.rows.find((row) => row.key === 'estGate').value, 1);

  const concrete = group(result, 'estGroupConcrete');
  assert.ok(concrete.rows.find((row) => row.key === 'estPlinth').value > 0);
  assert.ok(concrete.rows.find((row) => row.key === 'estSlabs').value > 0);

  const site = group(result, 'estGroupSite');
  assert.equal(site.rows.find((row) => row.key === 'estTrees').value, 5);
  assert.ok(site.rows.find((row) => row.key === 'estFenceBoards').value > 50);

  // Телім мен бөлмелер өшірулі болса, ол топтар да жоқ.
  const bare = take({ site: 'none', rooms: 'none', plinthHeight: 0 });
  assert.equal(group(bare, 'estGroupSite'), undefined);
  assert.equal(group(bare, 'estGroupFinish'), undefined);
  assert.equal(group(bare, 'estGroupConcrete'), undefined);
});

test('барлық жолдың өлшем бірлігі мен мәні дұрыс', () => {
  for (const extra of [{}, { planShape: 'u', length: 16, floors: 3 }, { roofType: 'hip', wallTexture: 'brick' }]) {
    const result = take(extra);
    assert.ok(result.groups.length >= 4, JSON.stringify(extra));
    for (const item of result.groups) {
      assert.ok(item.rows.length > 0);
      for (const row of item.rows) {
        assert.ok(['m', 'm2', 'm3', 'pcs'].includes(row.unit), `${row.key}: ${row.unit}`);
        assert.ok(Number.isFinite(row.value) && row.value >= 0, `${row.key}: ${row.value}`);
        if (row.unit === 'pcs') assert.ok(Number.isInteger(row.value), `${row.key}: ${row.value}`);
      }
    }
    // Үлкен үйге материал да көп кетеді.
    assert.ok(result.totals.wallArea > 0 && result.totals.roofArea > 0);
  }
  const small = take({ length: 6, width: 5 });
  const big = take({ length: 20, width: 12 });
  assert.ok(big.totals.wallVolume > small.totals.wallVolume * 2);
});
