// Қолмен сызып көрсету: торкөздегі дақтан жоспардың пішінін табу.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GRID,
  joinStrokes,
  matchSketch,
  planCells,
  simplify,
  sketchBounds,
  straighten,
  strokeToCells,
} from '../public/js/sketch.js';
import { LIMITS } from '../public/js/params.js';

// Тікбұрыш бояйды: (x0,y0)-ден (x1,y1)-ге дейін.
function paint(x0, y0, x1, y1, cells = new Set()) {
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) cells.add(`${x},${y}`);
  return cells;
}

test('sketchBounds: боялған аймақтың шекарасы', () => {
  const cells = paint(3, 2, 7, 5);
  assert.deepEqual(sketchBounds(cells), { x0: 3, y0: 2, x1: 7, y1: 5, cols: 5, rows: 4 });
  assert.equal(sketchBounds(new Set()), null);
  // Бүлінген кілттер елеусіз қалады.
  assert.equal(sketchBounds(new Set(['abc'])), null);
});

test('тікбұрыш салсаң, тікбұрыш шығады', () => {
  const cells = paint(2, 2, 7, 5); // 6 × 4 торкөз
  const { params, score } = matchSketch(cells);
  assert.equal(params.planShape, 'rect');
  assert.equal(params.length, 6 * GRID.cell);
  assert.equal(params.width, 4 * GRID.cell);
  assert.equal(GRID.cell, 1);
  assert.ok(score > 0.95, `дәлдігі ${score}`);
});

test('Г тәрізді дақтан Г пішіні табылады', () => {
  // Сол жақ жоғарғы бұрышы кесілген: үлкен тікбұрыштан бір бөлігі алынып тасталған.
  const cells = paint(0, 0, 9, 7);
  for (let y = 0; y <= 3; y += 1) for (let x = 0; x <= 3; x += 1) cells.delete(`${x},${y}`);
  const { params, score } = matchSketch(cells);
  assert.equal(params.planShape, 'l');
  assert.ok(score > 0.8, `дәлдігі ${score}`);
});

test('П тәрізді дақтан П пішіні табылады', () => {
  // Ортасынан ойық: екі аяғы бар.
  const cells = paint(0, 0, 11, 7);
  for (let y = 0; y <= 4; y += 1) for (let x = 4; x <= 7; x += 1) cells.delete(`${x},${y}`);
  const { params } = matchSketch(cells);
  assert.ok(['u', 't'].includes(params.planShape), `пішіні ${params.planShape}`);
});

test('өлшем шектен аспайды', () => {
  // Бүкіл торкөзді бояса да, шекке келтіріледі.
  const cells = paint(0, 0, GRID.cols - 1, GRID.rows - 1);
  const { params } = matchSketch(cells);
  assert.ok(params.length <= LIMITS.length.max);
  assert.ok(params.width <= LIMITS.width.max);
  assert.ok(params.length >= LIMITS.length.min);
});

test('бос немесе тым кішкентай дақтан ештеңе шықпайды', () => {
  assert.equal(matchSketch(new Set()), null);
  assert.equal(matchSketch(new Set(['1,1'])), null);
});

test('нәтиже әрқашан модель сала алатын пішін', () => {
  const shapes = ['rect', 'l', 't', 'u'];
  const cells = paint(1, 1, 10, 6);
  for (let y = 1; y <= 3; y += 1) cells.delete(`10,${y}`);
  const { params } = matchSketch(cells);
  assert.ok(shapes.includes(params.planShape));
  if (params.planShape !== 'rect') {
    assert.ok(params.wingLength >= LIMITS.wingLength.min);
    assert.ok(params.wingWidth >= LIMITS.wingWidth.min);
  }
});

test('simplify: артық нүктелер алынады, пішін сақталады', () => {
  // Түзу сызықтағы аралық нүктелер керек емес.
  assert.deepEqual(simplify([[0, 0], [1, 0], [2, 0], [3, 0]], 0.1), [[0, 0], [3, 0]]);
  // Бұрыш сақталады.
  const corner = simplify([[0, 0], [2, 0], [4, 0], [4, 2], [4, 4]], 0.1);
  assert.deepEqual(corner, [[0, 0], [4, 0], [4, 4]]);
  // Тұйық сызық та жеңілдетіледі (басы мен соңы беттесіп тұрса да).
  assert.ok(simplify([[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], 0.1).length >= 4);
  assert.deepEqual(simplify([[1, 1]], 0.1), [[1, 1]]);
  assert.deepEqual(simplify(null), []);
});

test('strokeToCells: сызықтың іші толтырылады', () => {
  // 10 × 6 тікбұрыш.
  const cells = strokeToCells([[2, 2], [12, 2], [12, 8], [2, 8], [2, 2]]);
  assert.equal(cells.size, 10 * 6);
  assert.ok(cells.has('2,2') && cells.has('11,7'));
  assert.ok(!cells.has('12,8'), 'сыртында қалған торкөз');
  // Тұйықталмаған сызық та жабылады.
  assert.equal(strokeToCells([[2, 2], [12, 2], [12, 8], [2, 8]]).size, 10 * 6);
  // Сызық болмаса, бос.
  assert.equal(strokeToCells([[1, 1], [2, 2]]).size, 0);
  assert.equal(strokeToCells(null).size, 0);
});

test('қаламмен сызылған сұлбадан пішін табылады', () => {
  const cases = {
    rect: [[3, 3], [23, 3], [23, 13], [3, 13], [3, 3]],
    l: [[2, 2], [14, 2], [14, 16], [8, 16], [8, 9], [2, 9], [2, 2]],
    u: [[2, 2], [20, 2], [20, 14], [15, 14], [15, 7], [8, 7], [8, 14], [2, 14], [2, 2]],
  };
  for (const [shape, points] of Object.entries(cases)) {
    const found = matchSketch(strokeToCells(points), GRID);
    assert.equal(found.params.planShape, shape, shape);
    assert.ok(found.score > 0.75, `${shape}: ${found.score}`);
  }
});

test('дірілдеген қол да дұрыс оқылады', () => {
  // Тікбұрыштың қабырғаларын дірілдетіп саламыз.
  const points = [];
  const wobble = (i) => (i % 2 ? 0.3 : -0.3);
  for (let x = 4; x <= 24; x += 1) points.push([x, 4 + wobble(x)]);
  for (let y = 4; y <= 14; y += 1) points.push([24 + wobble(y), y]);
  for (let x = 24; x >= 4; x -= 1) points.push([x, 14 + wobble(x)]);
  for (let y = 14; y >= 4; y -= 1) points.push([4 + wobble(y), y]);
  const found = matchSketch(strokeToCells(points), GRID);
  assert.equal(found.params.planShape, 'rect');
  assert.ok(Math.abs(found.params.length - 20) <= 2, `ұзындығы ${found.params.length}`);
  assert.ok(Math.abs(found.params.width - 10) <= 2, `ені ${found.params.width}`);
});

test('straighten: қисық сызық таза көпбұрышқа айналады', () => {
  const wobble = (i) => (i % 2 ? 0.35 : -0.35);
  // Дірілдеп сызылған тікбұрыш.
  const points = [];
  const path = [[4, 4], [24, 4], [24, 14], [4, 14], [4, 4]];
  for (let i = 1; i < path.length; i += 1) {
    const [x0, y0] = path[i - 1];
    const [x1, y1] = path[i];
    for (let s = 0; s <= 12; s += 1) {
      points.push([x0 + ((x1 - x0) * s) / 12 + wobble(s), y0 + ((y1 - y0) * s) / 12 + wobble(s + 1)]);
    }
  }
  const clean = straighten(points);
  // Дәл төрт төбе қалады.
  assert.equal(clean.length, 4, JSON.stringify(clean));
  // Әр қабырға тіп-тік: не көлденең, не тік.
  for (let i = 0; i < clean.length; i += 1) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    const flat = Math.abs(a[1] - b[1]) < 0.01;
    const upright = Math.abs(a[0] - b[0]) < 0.01;
    assert.ok(flat || upright, `қабырға ${i}: ${JSON.stringify([a, b])}`);
  }
  assert.equal(matchSketch(strokeToCells(clean)).params.planShape, 'rect');
});

test('straighten: доғал бұрыш доғал күйінде қалады', () => {
  const slant = [[4, 14], [14, 4], [24, 4], [24, 14], [4, 14]];
  const clean = straighten(slant);
  assert.equal(clean.length, 4);
  // Бірінші қабырға 45° бұрышпен қалады (тікке тартылып кетпейді).
  const [a, b] = clean;
  const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  assert.ok(Math.abs(Math.abs(angle) - 45) < 1, `бұрышы ${angle}`);
});

test('straighten: сызық болмаса, бұзылмайды', () => {
  assert.deepEqual(straighten([]), []);
  assert.deepEqual(straighten(null), []);
  assert.equal(straighten([[1, 1], [2, 2]]).length, 2);
});

test('joinStrokes: үзіп сызылған сызықтар бір сұлбаға жалғанады', () => {
  // Тікбұрышты төрт рет сызамыз — реті де, бағыты да шатасқан күйде.
  const top = [[0, 0], [10, 0]];
  const left = [[0, 0], [0, 6]];
  const right = [[10, 0], [10, 6]];
  const bottom = [[0, 6], [10, 6]];
  const path = joinStrokes([top, left, right, bottom]);
  // Барлық нүкте бір тізбекке түседі.
  assert.equal(path.length, 8);
  // Тізбек үзілмейді: көрші нүктелердің арасы алшақ емес.
  for (let i = 1; i < path.length; i += 1) {
    assert.ok(Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]) <= 10.1, `үзік ${i}`);
  }
  // Нәтижесі — тікбұрыш.
  assert.equal(matchSketch(strokeToCells(straighten(path))).params.planShape, 'rect');

  assert.deepEqual(joinStrokes([]), []);
  assert.deepEqual(joinStrokes(null), []);
  assert.deepEqual(joinStrokes([[[1, 1]]]), []); // бір нүктелі сызық есепке алынбайды
});

test('planCells: танылған жоспар сызылған аумақтың үстіне түседі', () => {
  const drawn = [[8, 6], [34, 6], [34, 26], [22, 26], [22, 15], [8, 15]];
  const found = matchSketch(strokeToCells(drawn));
  const plan = planCells(found);
  // Жоспардың шекарасы сызылған аумақпен бірдей.
  const xs = plan.map(([x]) => x);
  const ys = plan.map(([, y]) => y);
  assert.ok(Math.abs(Math.min(...xs) - 8) < 1.5, `сол жақ ${Math.min(...xs)}`);
  assert.ok(Math.abs(Math.max(...xs) - 35) < 1.5, `оң жақ ${Math.max(...xs)}`);
  assert.ok(Math.abs(Math.min(...ys) - 6) < 1.5, `үсті ${Math.min(...ys)}`);
  assert.ok(Math.abs(Math.max(...ys) - 27) < 1.5, `асты ${Math.max(...ys)}`);
});
