// 2D сызба: қасбеттер мен жоспарлар, және олардың SVG-ге айналуы.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULTS, buildHouse } from '../public/js/house.js';
import { facadeSheet, planSheet, sheets } from '../public/js/draw2d.js';
import { PAPER, SCALES, fitScale, renderSheet } from '../public/js/svg.js';
import { layoutOpenings } from '../public/js/openings.js';
import { layoutRooms } from '../public/js/rooms.js';

const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const withDefaults = (extra = {}) => ({ ...DEFAULTS, ...extra });
const styles = (sheet, style) => sheet.items.filter((item) => item.style === style);
const dims = (sheet) => sheet.items.filter((item) => item.kind === 'dim');

function made(extra = {}) {
  const params = withDefaults(extra);
  const house = buildHouse(params);
  const layout = layoutOpenings(params, house);
  return { params, house, layout, rooms: layoutRooms(params, house, layout) };
}

test('парақтар: төрт қасбет, әр қабаттың жоспары және материал есебі', () => {
  const list = sheets(withDefaults({ floors: 2 }));
  assert.deepEqual(
    list.map((sheet) => sheet.id),
    ['facade-front', 'facade-back', 'facade-left', 'facade-right', 'plan-1', 'plan-2', 'estimate'],
  );
  assert.equal(sheets(withDefaults({ floors: 3 })).length, 8);
  for (const sheet of list) {
    assert.ok(sheet.items.length > 5, sheet.id);
    assert.ok(sheet.bounds.x1 > sheet.bounds.x0 && sheet.bounds.y1 > sheet.bounds.y0, sheet.id);
  }
});

test('қасбет: қабырға, цоколь, шатыр, ойықтар және өлшемдер', () => {
  const { params, house, layout } = made();
  const sheet = facadeSheet(params, house, layout, 'front');
  // Қабырға — жерден қабырғаның үстіне дейін, ені 10 м.
  const [wall] = styles(sheet, 'wall');
  const xs = wall.points.map((point) => point[0]);
  const ys = wall.points.map((point) => point[1]);
  assert.ok(close(Math.max(...xs) - Math.min(...xs), 10));
  assert.ok(close(Math.min(...ys), 0) && close(Math.max(...ys), house.base + house.size.height));
  // Шатыр қабырғадан жоғары, ең биік нүктесі үйдің биіктігімен бірдей.
  const roof = styles(sheet, 'roof');
  assert.equal(roof.length, 1);
  assert.ok(close(Math.max(...roof[0].points.map((point) => point[1])), house.top));
  // Алдыңғы қабырғадағы ойықтар ғана.
  const openings = styles(sheet, 'opening');
  assert.equal(openings.length, layout.openings.filter((item) => item.wall === 'front').length);
  // Өлшемдер: ені және биіктік тізбегі (цоколь, қабырға, шатыр).
  const chain = dims(sheet);
  assert.equal(chain.filter((item) => item.axis === 'x').length, 1);
  assert.deepEqual(
    chain.filter((item) => item.axis === 'y').map((item) => Math.round(item.value * 100) / 100),
    [0.6, 6, 2.54],
  );
  assert.ok(close(chain.find((item) => item.axis === 'x').value, 10));
});

test('қасбет: шатырдың сұлбасы жотаның бағытына қарай өзгереді', () => {
  const shape = (extra, side) => {
    const { params, house, layout } = made(extra);
    return styles(facadeSheet(params, house, layout, side), 'roof')[0].points.length;
  };
  // Жота ұзындық бойымен: алдынан — тікбұрыш (4 нүкте), бүйірінен — қалқан (5 нүкте).
  assert.equal(shape({ ridge: 'length' }, 'front'), 4);
  assert.equal(shape({ ridge: 'length' }, 'left'), 5);
  // Жота ен бойымен: керісінше.
  assert.equal(shape({ ridge: 'width' }, 'front'), 5);
  assert.equal(shape({ ridge: 'width' }, 'left'), 4);
  // Төрт еңісті: ұзын жағынан — трапеция (4), қысқа жағынан — үшбұрыш (3).
  assert.equal(shape({ roofType: 'hip' }, 'front'), 4);
  assert.equal(shape({ roofType: 'hip' }, 'left'), 3);
  // Жазық шатыр — тақта.
  assert.equal(shape({ roofType: 'flat' }, 'front'), 4);
  // Г тәрізді үйде қанаттың шатыры да көрінеді.
  const { params, house, layout } = made({ planShape: 'l', length: 14 });
  assert.equal(styles(facadeSheet(params, house, layout, 'front'), 'roof').length, 2);
});

test('жоспар: қабырғалар, бөлмелер, ойықтар және өлшемдер', () => {
  const { params, house, layout, rooms } = made({ roomCount: 4 });
  const sheet = planSheet(params, house, layout, rooms, 1);
  // Сыртқы және ішкі сызық + аралық қабырғалар.
  assert.ok(styles(sheet, 'wall').length >= 2 + rooms.floors[0].walls.length);
  // Әр бөлменің аты мен ауданы.
  const texts = sheet.items.filter((item) => item.kind === 'text');
  assert.equal(texts.length, rooms.floors[0].rooms.length);
  for (const text of texts) {
    assert.ok(text.label.key.startsWith('room'));
    assert.ok(text.area > 0);
  }
  // Осы қабаттағы ойықтар ғана және олар қабырғаның қалыңдығында.
  const openings = sheet.items.filter((item) => item.style === 'opening' || item.style === 'door');
  assert.equal(openings.length, layout.openings.filter((item) => item.floor === 1).length);
  for (const opening of openings) {
    const depth = Math.max(...opening.points.map((p) => Math.hypot(p[0], p[1])));
    assert.ok(depth < 10, 'ойық үйдің ішінде');
  }
  assert.equal(dims(sheet).length, 2);
  // Бөлмелер өшірулі болса, жоспарда тек сыртқы сызық пен ойықтар қалады.
  const bare = planSheet(params, house, layout, null, 1);
  assert.equal(bare.items.filter((item) => item.kind === 'text').length, 0);
});

test('fitScale: сурет параққа сыятын масштабты таңдайды', () => {
  assert.ok(SCALES.includes(fitScale({ x0: 0, x1: 10, y0: 0, y1: 8 })));
  // Кішкентай үйге ұсақ масштаб, үлкен үйге ірі масштаб.
  const small = fitScale({ x0: 0, x1: 4, y0: 0, y1: 3 });
  const big = fitScale({ x0: 0, x1: 60, y0: 0, y1: 40 });
  assert.ok(small < big);
  // Таңдалған масштабта сурет параққа сыяды.
  for (const size of [4, 10, 25, 60]) {
    const bounds = { x0: 0, x1: size, y0: 0, y1: size * 0.7 };
    const scale = fitScale(bounds);
    assert.ok((size * 1000) / scale <= PAPER.width - 2 * PAPER.margin, String(size));
  }
});

test('renderSheet: SVG мәтіні — парақ, сурет және штамп', () => {
  const [sheet] = sheets(withDefaults({}));
  const { svg, scale } = renderSheet(sheet, {
    translate: (label) => label.key,
    format: (value) => value.toFixed(2),
    lines: ['Алдыңғы қасбет', 'М 1:50', '10,00 × 8,00 м'],
  });
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.endsWith('</svg>'));
  assert.ok(svg.includes(`viewBox="0 0 ${PAPER.width} ${PAPER.height}"`));
  assert.ok(svg.includes('Алдыңғы қасбет') && svg.includes('М 1:50'));
  assert.ok(SCALES.includes(scale));
  // Әр элемент түрі салынған.
  assert.ok(svg.includes('<polygon') && svg.includes('<line') && svg.includes('<text'));
  // Мәтін қауіпсіз: арнайы белгілер алмастырылады.
  const escaped = renderSheet(sheet, {
    translate: () => '<b>&',
    format: (value) => String(value),
    lines: ['<script>'],
  }).svg;
  assert.ok(!escaped.includes('<script>'));
  assert.ok(escaped.includes('&lt;script&gt;'));
});
