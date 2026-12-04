// Жер телімі: шекара, қоршау, жол және ағаштар.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULTS,
  DRIVE_WIDTH,
  FENCE,
  PATH_WIDTH,
  PLOT_MARGIN,
  buildHouse,
  layoutExtras,
  layoutOpenings,
  layoutSite,
  plotBounds,
} from '../public/js/house.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const withDefaults = (extra = {}) => ({ ...DEFAULTS, ...extra });
const site = (extra) => layoutSite(withDefaults(extra));
const boxes = (result, material) => result.items.filter((piece) => piece.material === material);
const treesOf = (result) => result.items.filter((piece) => piece.kind === 'tree');

test('телімнің шекарасы: үйдің ортасында, үйден кемінде 2 метр', () => {
  const house = buildHouse(withDefaults({ length: 10, width: 8 }));
  const warnings = [];
  const plot = plotBounds(withDefaults({ plotLength: 20, plotWidth: 25 }), house, {}, warnings);
  assert.deepEqual([plot.length, plot.width], [20, 25]);
  assert.deepEqual([plot.x0, plot.x1, plot.z0, plot.z1], [-10, 10, -12.5, 12.5]);
  assert.deepEqual(warnings, []);

  // Телім үйден кіші болса, ұлғайтылады.
  const small = [];
  const grown = plotBounds(withDefaults({ plotLength: 8, plotWidth: 8 }), house, {}, small);
  assert.ok(close(grown.length, 10 + 2 * PLOT_MARGIN) && close(grown.width, 8 + 2 * PLOT_MARGIN));
  assert.deepEqual(small.map((warning) => warning.key), ['warnPlotLength', 'warnPlotWidth']);

  // Жапсарлас бөліктер (гараж, терраса) де есепке алынады.
  const wide = plotBounds(withDefaults({ plotLength: 14, plotWidth: 25 }), house, { right: 4 }, []);
  assert.ok(wide.x1 - 4 >= 5 + PLOT_MARGIN - 1e-9);
});

test('жол: гараж болса — гаражға, болмаса — есікке', () => {
  // Гараж бар: кең жол гараждың қақпасына барады.
  const garage = site({ garageSide: 'right', plotWidth: 30 });
  assert.equal(garage.drive.kind, 'drive');
  assert.ok(close(garage.drive.x1 - garage.drive.x0, DRIVE_WIDTH));
  assert.ok(close(garage.drive.z1, garage.plot.z1));
  assert.ok(garage.drive.z0 > 0, 'жол гараждың алдынан басталады');

  // Гараж жоқ: есікке дейінгі жаяу жол.
  const path = site({ garageSide: 'none', doorWall: 'front' });
  assert.equal(path.drive.kind, 'path');
  assert.ok(close(path.drive.x1 - path.drive.x0, PATH_WIDTH));
  // Есік артта болса, жол салынбайды.
  assert.equal(site({ doorWall: 'back' }).drive, null);
  assert.equal(site({ doorWall: 'none' }).drive, null);
});

test('қоршау: төрт жағында да бар, жолдың тұсында қақпа қалады', () => {
  const result = site({ fence: 'picket', doorWall: 'front' });
  const boards = boxes(result, 'fence');
  const posts = boxes(result, 'post');
  assert.ok(boards.length > 50 && posts.length > 10);
  const { height } = FENCE.picket;
  for (const board of boards) assert.ok(board.position[1] > 0 && board.position[1] <= height);
  for (const post of posts) assert.ok(close(post.size[1], height + 0.12));

  // Қақпаның орны бос: жолдың үстінде тақтай жоқ.
  const gate = result.drive;
  const blocking = boards.filter(
    (board) =>
      close(board.position[2], result.plot.z1, 0.2) &&
      board.position[0] > gate.x0 &&
      board.position[0] < gate.x1,
  );
  assert.deepEqual(blocking, []);
  // Тұтас қоршау биігірек, штакеттен аз тақтайлы (тақтайлары кең).
  const solid = site({ fence: 'solid' });
  assert.ok(boxes(solid, 'fence').length < boards.length);
  assert.equal(site({ fence: 'none' }).items.every((piece) => piece.material !== 'fence'), true);
});

test('ағаштар: үйге, жолға және бір-біріне тимейді', () => {
  for (const extra of [{}, { trees: 12, plotLength: 34, plotWidth: 34 }, { garageSide: 'left', trees: 8 }]) {
    const params = withDefaults(extra);
    const house = buildHouse(params);
    const layout = layoutOpenings(params, house);
    const extras = layoutExtras(params, house, layout);
    const result = layoutSite(params, house, layout, extras);
    const trees = treesOf(result);
    const { bounds } = house.plan;
    for (const tree of trees) {
      const [x, , z] = tree.position;
      // Телімнің ішінде
      assert.ok(x - tree.crown > result.plot.x0 && x + tree.crown < result.plot.x1, JSON.stringify(extra));
      assert.ok(z - tree.crown > result.plot.z0 && z + tree.crown < result.plot.z1, JSON.stringify(extra));
      // Үйдің үстінде емес
      const nearHouse =
        x + tree.crown > bounds.x0 - 1 && x - tree.crown < bounds.x1 + 1 && z + tree.crown > bounds.z0 - 1 && z - tree.crown < bounds.z1 + 1;
      assert.equal(nearHouse, false, JSON.stringify(extra));
      // Жолдың үстінде емес
      if (result.drive) {
        const onDrive =
          x + tree.crown > result.drive.x0 - 1 &&
          x - tree.crown < result.drive.x1 + 1 &&
          z + tree.crown > result.drive.z0 - 1 &&
          z - tree.crown < result.drive.z1 + 1;
        assert.equal(onDrive, false, JSON.stringify(extra));
      }
      assert.ok(tree.height > tree.crown && tree.trunk > 0);
    }
    // Ағаштар бір-бірінен алыс
    for (let i = 0; i < trees.length; i += 1) {
      for (let j = i + 1; j < trees.length; j += 1) {
        const [ax, , az] = trees[i].position;
        const [bx, , bz] = trees[j].position;
        assert.ok(Math.hypot(ax - bx, az - bz) >= 2.5, JSON.stringify(extra));
      }
    }
  }
  // Орын жетпесе, ескерту беріледі.
  const tight = site({ trees: 15, plotLength: 12, plotWidth: 12 });
  assert.ok(tight.treeCount < 15);
  assert.ok(tight.warnings.some((warning) => warning.key === 'warnTrees'));
  assert.equal(site({ trees: 0 }).treeCount, 0);
});

test('телім өшірулі болса, ештеңе салынбайды', () => {
  assert.equal(layoutSite(withDefaults({ site: 'none' })), null);
  // Ағаштардың орны әр есептегенде бірдей (кездейсоқ көрінгенмен, тұрақты).
  const first = treesOf(site({})).map((tree) => tree.position.join());
  const second = treesOf(site({})).map((tree) => tree.position.join());
  assert.deepEqual(first, second);
  assert.equal(site({}).area, 500); // 20 × 25 м
});
