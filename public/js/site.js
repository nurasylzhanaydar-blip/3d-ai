// Жер телімі: шекара, қоршау, көлік жолы, шөп және ағаштар.
//
// Телім үйдің жоспарының ортасына қойылады. Жол алдыңғы шекарадан гаражға (гараж жоқ болса,
// есікке) дейін тартылады, қоршауда сол жерде қақпа (ашық орын) қалдырылады.
// Ағаштар кездейсоқ көрінеді, бірақ орындары әр жолы бірдей: үй, жол және бір-бірі бөгет болады.
//
// Бөлшектер (pieces) үйдің координатасында беріледі:
//   { kind: 'box', material, size: [x, y, z], position: [x, y, z] }
//   { kind: 'tree', position: [x, y, z], trunk, crown, height } — scene.js ағашты осыдан жасайды.
// Бұл файл 3D кітапханасын қолданбайды.

import { DEFAULTS, clamp, round2, toCm } from './params.js';
import { buildHouse } from './building.js';
import { layoutOpenings } from './openings.js';
import { layoutExtras } from './extras.js';

export const PLOT_MARGIN = 2; // үйден шекараға дейінгі ең аз қашықтық
export const DRIVE_WIDTH = 3.2; // көлік жолының ені
export const PATH_WIDTH = 1.2; // жаяу жолдың ені
export const FENCE = Object.freeze({
  picket: { height: 1.2, board: 0.09, gap: 0.07, rail: true },
  solid: { height: 1.8, board: 0.18, gap: 0, rail: false },
});
const POST = 0.12; // қоршау бағанының қимасы
const POST_STEP = 2.5; // бағандардың арасы
const TREE_GAP = 2.6; // ағаштардың арасы
const TREE_EDGE = 0.6; // ағаштың басынан қоршауға дейінгі ең аз қашықтық
const HOUSE_GAP = 1; // ағаштан үйге дейін

const box = (material, size, position) => ({ kind: 'box', material, size, position });

// Әр жолы бірдей «кездейсоқ» сандар.
function random(seed) {
  let value = seed;
  return () => {
    value = (value * 1103515245 + 12345) % 2147483648;
    return value / 2147483648;
  };
}

const overlaps = (a, b, gap = 0) =>
  a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.z0 < b.z1 + gap && b.z0 < a.z1 + gap;

// Телімнің шекарасы: үйдің ортасына қойылады, үйден кемінде PLOT_MARGIN қашық болады.
// Сыймаса, телім үлкейтіледі де, ескерту беріледі.
export function plotBounds(params, house, clear = {}, warnings = []) {
  const { bounds } = house.plan;
  const cx = (bounds.x0 + bounds.x1) / 2;
  const cz = (bounds.z0 + bounds.z1) / 2;
  // Үй мен оның жапсарлас бөліктері алып тұрған орын.
  const used = {
    x0: bounds.x0 - (clear.left ?? 0),
    x1: bounds.x1 + (clear.right ?? 0),
    z0: bounds.z0 - (clear.back ?? 0),
    z1: bounds.z1 + (clear.front ?? 0),
  };
  const needX = 2 * Math.max(cx - used.x0, used.x1 - cx) + 2 * PLOT_MARGIN;
  const needZ = 2 * Math.max(cz - used.z0, used.z1 - cz) + 2 * PLOT_MARGIN;

  let length = params.plotLength ?? DEFAULTS.plotLength;
  let width = params.plotWidth ?? DEFAULTS.plotWidth;
  if (length < needX) {
    length = round2(needX);
    warnings.push({ topic: 'site', key: 'warnPlotLength', vars: { length } });
  }
  if (width < needZ) {
    width = round2(needZ);
    warnings.push({ topic: 'site', key: 'warnPlotWidth', vars: { width } });
  }
  return { x0: cx - length / 2, x1: cx + length / 2, z0: cz - width / 2, z1: cz + width / 2, length, width };
}

// Көлік жолы: алдыңғы шекарадан гараждың қақпасына дейін. Гараж жоқ болса,
// есіктің алдындағы жаяу жол. Екеуі де жоқ болса, жол салынбайды.
function driveway(plot, house, layout, extras) {
  const garage = extras.garage && layout.garage;
  if (garage) {
    const { rect } = layout.garage;
    const x = (rect.x0 + rect.x1) / 2;
    const width = Math.min(DRIVE_WIDTH, rect.x1 - rect.x0);
    return { x0: x - width / 2, x1: x + width / 2, z0: rect.z1, z1: plot.z1, kind: 'drive' };
  }
  const door = layout.door;
  if (!door || door.wall !== 'front') return null;
  const x = door.center[0];
  return { x0: x - PATH_WIDTH / 2, x1: x + PATH_WIDTH / 2, z0: house.plan.bounds.z1, z1: plot.z1, kind: 'path' };
}

// Қоршау: төрт қабырға. Жол өтетін жерде қақпа (бос орын) қалады.
// Әр қабырға тақтайлардан және бағандардан тұрады.
function fencePieces(plot, style, gate) {
  const { height, board, gap, rail } = FENCE[style];
  const pieces = [];
  const sides = [
    { axis: 'x', at: plot.z0, from: plot.x0, to: plot.x1 }, // арты
    { axis: 'x', at: plot.z1, from: plot.x0, to: plot.x1 }, // алды
    { axis: 'z', at: plot.x0, from: plot.z0, to: plot.z1 }, // сол жағы
    { axis: 'z', at: plot.x1, from: plot.z0, to: plot.z1 }, // оң жағы
  ];
  for (const side of sides) {
    const onFront = side.axis === 'x' && side.at === plot.z1;
    // Қақпаның орны (тек алдыңғы қабырғада).
    const hole = onFront && gate ? [gate.x0 - 0.1, gate.x1 + 0.1] : null;
    const spans = hole ? [[side.from, hole[0]], [hole[1], side.to]] : [[side.from, side.to]];
    for (const [from, to] of spans) {
      if (to - from < 0.2) continue;
      // Тақтайлар
      const step = board + gap;
      const count = Math.max(1, Math.round((to - from) / step));
      const width = (to - from) / count;
      for (let i = 0; i < count; i += 1) {
        const at = from + (i + 0.5) * width;
        const size = side.axis === 'x' ? [width - gap, height, board] : [board, height, width - gap];
        const position = side.axis === 'x' ? [at, height / 2, side.at] : [side.at, height / 2, at];
        pieces.push(box('fence', size, position));
      }
      // Көлденең белдеу (штакет қоршауда)
      if (rail) {
        for (const y of [height * 0.25, height * 0.8]) {
          const size = side.axis === 'x' ? [to - from, 0.06, 0.03] : [0.03, 0.06, to - from];
          const position =
            side.axis === 'x' ? [(from + to) / 2, y, side.at - 0.05] : [side.at - 0.05, y, (from + to) / 2];
          pieces.push(box('fence', size, position));
        }
      }
      // Бағандар
      const posts = Math.max(2, Math.round((to - from) / POST_STEP) + 1);
      for (let i = 0; i < posts; i += 1) {
        const at = from + (i * (to - from)) / (posts - 1);
        const size = [POST, height + 0.12, POST];
        const position = side.axis === 'x' ? [at, (height + 0.12) / 2, side.at] : [side.at, (height + 0.12) / 2, at];
        pieces.push(box('post', size, position));
      }
    }
  }
  return pieces;
}

// Ағаштар: телімнің бос жеріне қойылады (үйге, жолға және бір-біріне тимейді).
function trees(count, plot, blocked) {
  const next = random(97);
  const spots = [];
  for (let attempt = 0; attempt < count * 80 && spots.length < count; attempt += 1) {
    const crown = 1.1 + next() * 0.7;
    const edge = crown + TREE_EDGE; // ағаштың басы қоршаудан шықпайды
    if (plot.length <= 2 * edge || plot.width <= 2 * edge) break;
    const x = plot.x0 + edge + next() * (plot.length - 2 * edge);
    const z = plot.z0 + edge + next() * (plot.width - 2 * edge);
    const spot = { x0: x - crown, x1: x + crown, z0: z - crown, z1: z + crown };
    if (blocked.some((area) => overlaps(spot, area, HOUSE_GAP))) continue;
    if (spots.some((other) => Math.hypot(other.x - x, other.z - z) < TREE_GAP)) continue;
    spots.push({ x, z, crown, height: 3.4 + next() * 2.6 });
  }
  return spots.map((spot) => ({
    kind: 'tree',
    position: [spot.x, 0, spot.z],
    trunk: round2(0.1 + spot.crown * 0.06),
    crown: round2(spot.crown),
    height: round2(spot.height),
  }));
}

// Бүкіл телім.
// items    — scene.js салатын бөлшектер;
// plot     — шекара (x0, x1, z0, z1, length, width);
// lawn     — шөптің тікбұрышы (шекарамен бірдей);
// drive    — жолдың тікбұрышы немесе null;
// treeCount — салынған ағаш саны (сыймағаны ескертуге шығады).
// site = 'none' болса, null қайтарады.
export function layoutSite(params, house = buildHouse(params), layout = null, extras = null) {
  if ((params.site ?? 'none') === 'none') return null;
  const openings = layout ?? layoutOpenings(params, house);
  const around = extras ?? layoutExtras(params, house, openings);
  const warnings = [];
  const plot = plotBounds(params, house, around.clear, warnings);

  const drive = driveway(plot, house, openings, around);
  const items = [];
  if (drive) {
    items.push(
      box(
        'drive',
        [drive.x1 - drive.x0, 0.04, drive.z1 - drive.z0],
        [(drive.x0 + drive.x1) / 2, 0.02, (drive.z0 + drive.z1) / 2],
      ),
    );
  }

  const style = params.fence ?? DEFAULTS.fence;
  if (style !== 'none') items.push(...fencePieces(plot, style, drive));

  // Ағаштарға бөгет: үйдің габариті, жапсарлас бөліктер және жол.
  const { bounds } = house.plan;
  const blocked = [
    {
      x0: bounds.x0 - (around.clear.left ?? 0),
      x1: bounds.x1 + (around.clear.right ?? 0),
      z0: bounds.z0 - (around.clear.back ?? 0),
      z1: bounds.z1 + (around.clear.front ?? 0),
    },
  ];
  if (drive) blocked.push(drive);
  const count = params.trees ?? DEFAULTS.trees;
  const planted = trees(count, plot, blocked);
  items.push(...planted);
  if (planted.length < count) {
    warnings.push({ topic: 'site', key: 'warnTrees', vars: { count: count - planted.length } });
  }

  return {
    items,
    warnings,
    plot,
    drive,
    fence: style,
    treeCount: planted.length,
    area: Math.round(toCm(plot.length) * toCm(plot.width)) / 10000,
  };
}
