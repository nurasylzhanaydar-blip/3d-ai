// Қолмен сызып көрсету: жоспардың сұлбасын қаламмен (не тінтуірмен) сызып, модельге айналдыру.
//
// Планшетте қаламмен сызуға ыңғайлы: адам ғимараттың сұлбасын сызады, сызығы
// кез келген пішінде бола алады — тікбұрыш, Г, Т, П тәрізді.
//
// Жолы: сызық → нүктелері жеңілдетіледі (simplify) → ішкі аумағы торкөзге
// айналады (strokeToCells) → сол дақ нақты жоспар пішіндерімен (plan.js)
// салыстырылып, ең дәл келетіні таңдалады (matchSketch).
// Сондықтан нәтиже әрқашан модель сала алатын пішін болады.
//
// Бұл файл браузерді білмейді: тек сандармен жұмыс істейді.

import { planOutline } from './plan.js';
import { CHOICES, LIMITS, clamp, round2 } from './params.js';

export const GRID = Object.freeze({ cols: 60, rows: 40, cell: 1 }); // бір торкөз — 1 метр

// Боялған торкөздердің шекарасы. Бос болса, null.
export function sketchBounds(cells) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const key of cells) {
    const [x, y] = String(key).split(',').map(Number);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  if (!Number.isFinite(x0)) return null;
  return { x0, y0, x1, y1, cols: x1 - x0 + 1, rows: y1 - y0 + 1 };
}

// Сызықты жеңілдету (Ramer–Douglas–Peucker): қолдың дірілі мен артық нүктелер алынады.
// tolerance — торкөзбен берілген дәлдік.
export function simplify(points, tolerance = 0.6) {
  if (!Array.isArray(points) || points.length < 3) return [...(points ?? [])];
  const keep = (from, to, out) => {
    const [ax, ay] = points[from];
    const [bx, by] = points[to];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy);
    let worst = -1;
    let at = from;
    for (let i = from + 1; i < to; i += 1) {
      const [x, y] = points[i];
      // Басы мен соңы беттесіп тұрса (тұйық сызық), қашықтық бірінші нүктеден саналады.
      const distance =
        length < 1e-9
          ? Math.hypot(x - ax, y - ay)
          : Math.abs(dy * x - dx * y + bx * ay - by * ax) / length;
      if (distance > worst) {
        worst = distance;
        at = i;
      }
    }
    if (worst > tolerance) {
      keep(from, at, out);
      out.push(points[at]);
      keep(at, to, out);
    }
  };
  const out = [points[0]];
  const middle = [];
  keep(0, points.length - 1, middle);
  out.push(...middle, points.at(-1));
  return out;
}

// Екі түзудің қиылысуы. Әрқайсысы нүкте мен бағытпен берілген. Қатар болса, null.
function crossPoint(a, b) {
  const cross = a.dir[0] * b.dir[1] - a.dir[1] * b.dir[0];
  if (Math.abs(cross) < 1e-6) return null;
  const dx = b.point[0] - a.point[0];
  const dy = b.point[1] - a.point[1];
  const t = (dx * b.dir[1] - dy * b.dir[0]) / cross;
  return [a.point[0] + a.dir[0] * t, a.point[1] + a.dir[1] * t];
}

// Бірнеше рет үзіп сызылған сызықтарды бір сұлбаға жалғайды.
//
// Адам тікбұрышты төрт рет сызуы мүмкін — әрі оларды кез келген ретпен, кез келген
// бағытта. Сондықтан әр сызық алдыңғысының ұшына ең жақын шетінен жалғанады
// (керек болса, кері аударылады). Сызылу реті маңызды емес.
export function joinStrokes(strokes) {
  const left = (strokes ?? []).filter((stroke) => Array.isArray(stroke) && stroke.length > 1).map((stroke) => [...stroke]);
  if (!left.length) return [];
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const path = left.shift();
  while (left.length) {
    const tail = path.at(-1);
    let best = { index: 0, flip: false, distance: Infinity };
    left.forEach((stroke, index) => {
      const toStart = gap(tail, stroke[0]);
      const toEnd = gap(tail, stroke.at(-1));
      if (toStart < best.distance) best = { index, flip: false, distance: toStart };
      if (toEnd < best.distance) best = { index, flip: true, distance: toEnd };
    });
    const [stroke] = left.splice(best.index, 1);
    path.push(...(best.flip ? [...stroke].reverse() : stroke));
  }
  return path;
}

// Сызықты түзейді: қолмен тартылған қисық таза көпбұрышқа айналады.
//
// 1) артық нүктелер алынады (simplify) — бұрыштар қалады;
// 2) әр қабырғаның бағыты ең жақын бұрышқа тартылады (snap — әдепкіде 45°),
//    сондықтан сәл қисайып сызылған қабырға дәл тік болады, ал әдейі қиғаш сызылғаны
//    (45°) қиғаш күйінде қалады;
// 3) көрші қабырғалардың түзулері қиылыстырылып, жаңа бұрыштар табылады.
//
// Нәтиже: тұйық көпбұрыштың төбелері.
export function straighten(points, { snap = 45, tolerance = 1.1 } = {}) {
  const path = [...(points ?? [])];
  while (path.length > 1 && Math.hypot(path.at(-1)[0] - path[0][0], path.at(-1)[1] - path[0][1]) < 0.9) {
    path.pop();
  }
  const corners = simplify(path, tolerance);
  if (corners.length < 3) return corners;

  // Қабырғалар: ұзындығы бойынша сұрыпталады. Бұрылыстағы қысқа «құйрықтар» алынып тасталады,
  // әйтпесе олар жеке қабырға болып, бұрышты бұзады.
  const edges = [];
  for (let i = 0; i < corners.length; i += 1) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    edges.push({ a, b, length: Math.hypot(b[0] - a[0], b[1] - a[1]) });
  }
  const longest = Math.max(...edges.map((edge) => edge.length));
  const least = Math.max(1.5, longest * 0.14);

  // Әр қабырғаның түзуі: ортасынан өтеді, бағыты тартылған.
  const step = (snap * Math.PI) / 180;
  const lines = [];
  for (const edge of edges) {
    if (edge.length < least) continue;
    const { a, b } = edge;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    const dir = [Math.cos(angle), Math.sin(angle)];
    const line = { point: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dir, corner: b };
    // Алдыңғысымен бір бағытта болса, екеуі бір қабырға болып қосылады.
    const last = lines.at(-1);
    if (last && Math.abs(last.dir[0] * dir[1] - last.dir[1] * dir[0]) < 1e-6) {
      last.point = [(last.point[0] + line.point[0]) / 2, (last.point[1] + line.point[1]) / 2];
      last.corner = b;
      continue;
    }
    lines.push(line);
  }
  if (lines.length < 3) return corners;

  // Соңғысы мен біріншісі де бір бағытта болса, қосамыз.
  const first = lines[0];
  const last = lines.at(-1);
  if (lines.length > 3 && Math.abs(last.dir[0] * first.dir[1] - last.dir[1] * first.dir[0]) < 1e-6) lines.pop();

  // Көрші түзулердің қиылысы — жаңа төбе.
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const previous = lines[(i - 1 + lines.length) % lines.length];
    const current = lines[i];
    const meet = crossPoint(previous, current);
    const corner = previous.corner;
    // Қиылыс тым алыс кетсе (қабырғалар қатарға жақын), бұрын табылған бұрыш қалады.
    const good = meet && Math.hypot(meet[0] - corner[0], meet[1] - corner[1]) < 6;
    out.push((good ? meet : corner).map((value) => Math.round(value * 4) / 4));
  }

  // Бір-біріне тым жақын төбелер қосылады, тұйықтаушы төбе алынады.
  const cleaned = [];
  for (const point of out) {
    const last = cleaned.at(-1);
    if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < 1) continue;
    cleaned.push(point);
  }
  while (cleaned.length > 3 && Math.hypot(cleaned[0][0] - cleaned.at(-1)[0], cleaned[0][1] - cleaned.at(-1)[1]) < 1) {
    cleaned.pop();
  }
  return cleaned.length >= 3 ? cleaned : out;
}

// Сызықтың ішін толтырады: әр торкөздің ортасы сызықтың ішінде қалса, боялады.
// points — торкөз координатасымен берілген нүктелер (бөлшек сан болуы мүмкін).
// Сызық тұйық болмаса, соңы басымен қосылады.
export function strokeToCells(points, { cols = GRID.cols, rows = GRID.rows } = {}) {
  const cells = new Set();
  const path = [...(points ?? [])];
  // Тұйықтаушы нүкте (басымен беттесетін соңғы нүкте) алынып тасталады.
  while (path.length > 1 && Math.hypot(path.at(-1)[0] - path[0][0], path.at(-1)[1] - path[0][1]) < 1e-6) {
    path.pop();
  }
  const loop = simplify(path, 0.4);
  if (loop.length < 3) return cells;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of loop) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const from = Math.max(0, Math.floor(x0));
  const to = Math.min(cols - 1, Math.ceil(x1));
  const top = Math.max(0, Math.floor(y0));
  const bottom = Math.min(rows - 1, Math.ceil(y1));
  for (let row = top; row <= bottom; row += 1) {
    for (let col = from; col <= to; col += 1) {
      if (inside(loop, col + 0.5, row + 0.5)) cells.add(`${col},${row}`);
    }
  }
  return cells;
}

// Нүкте көпбұрыштың ішінде ме (сәуле әдісі).
function inside(outline, x, z) {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
    const [xi, zi] = outline[i];
    const [xj, zj] = outline[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

// Пішінді торкөзге «басады»: пішін дәл сол шекараға созылып, қай торкөзді басатыны есептеледі.
// Осылайша өлшемі емес, пішіннің өзі салыстырылады.
function stamp(params, box) {
  const { outline, bounds } = planOutline(params);
  const width = bounds.x1 - bounds.x0;
  const depth = bounds.z1 - bounds.z0;
  const marks = new Set();
  for (let row = 0; row < box.rows; row += 1) {
    for (let col = 0; col < box.cols; col += 1) {
      const x = bounds.x0 + ((col + 0.5) / box.cols) * width;
      const z = bounds.z0 + ((row + 0.5) / box.rows) * depth;
      if (inside(outline, x, z)) marks.add(`${col},${row}`);
    }
  }
  return marks;
}

// Дақтың төрт күйі: сол күйінде, солдан оңға аударылған, алдыңнан артқа аударылған, екеуі де.
// Адам жоспарды қалай бұрып салса да, пішіні танылады: ғимараттың қай жағы «алды» екенін
// есік пен бағыт шешеді, сондықтан аударылған күй де дұрыс жауап.
function variants(mask, box) {
  const flipX = new Set();
  const flipZ = new Set();
  const both = new Set();
  for (const key of mask) {
    const [x, y] = key.split(',').map(Number);
    const mx = box.cols - 1 - x;
    const my = box.rows - 1 - y;
    flipX.add(`${mx},${y}`);
    flipZ.add(`${x},${my}`);
    both.add(`${mx},${my}`);
  }
  return [mask, flipX, flipZ, both];
}

// Екі дақтың ұқсастығы: 0 — мүлде ұқсамайды, 1 — дәл келеді.
function overlap(a, b) {
  let both = 0;
  for (const key of a) if (b.has(key)) both += 1;
  const union = a.size + b.size - both;
  return union ? both / union : 0;
}

// Санды параметрдің шегіне сыйғызады.
function fit(name, value) {
  const limit = LIMITS[name];
  const fitted = limit.integer ? Math.round(value) : round2(value);
  return clamp(fitted, limit.min, limit.max);
}

// Қанаттың өлшемі ғимараттың өлшемінен үлеспен алынады.
function withWings(shape, length, width) {
  if (shape.planShape === 'rect') return { planShape: 'rect' };
  const wing = {
    planShape: shape.planShape,
    wingLength: fit('wingLength', width * shape.along),
    wingWidth: fit('wingWidth', length * shape.across),
  };
  if (shape.planShape === 'l') wing.wingSide = shape.wingSide;
  return wing;
}

// Пішіннің жалпы орны (қанатымен бірге) қанша метр алады.
function footprint(params) {
  const { bounds } = planOutline(params);
  return { width: bounds.x1 - bounds.x0, depth: bounds.z1 - bounds.z0 };
}

// Ұзындығы мен енін сызылған дақтың өлшеміне келтіреді.
// Қанат негізгі блоктан асып тұратындықтан, бірнеше рет жақындатамыз.
function sized(shape, targetWidth, targetDepth) {
  let length = fit('length', targetWidth);
  let width = fit('width', targetDepth);
  for (let step = 0; step < 5; step += 1) {
    const params = { length, width, ...withWings(shape, length, width) };
    const spot = footprint(params);
    if (!spot.width || !spot.depth) break;
    const nextLength = fit('length', length * (targetWidth / spot.width));
    const nextWidth = fit('width', width * (targetDepth / spot.depth));
    if (nextLength === length && nextWidth === width) break;
    length = nextLength;
    width = nextWidth;
  }
  return { length, width, ...withWings(shape, length, width) };
}

// Сыналатын пішіндер: тікбұрыш және қанаттың түрлі үлестері.
function candidates() {
  const list = [{ planShape: 'rect' }];
  const parts = [0.3, 0.4, 0.5, 0.6, 0.75];
  for (const along of parts) {
    for (const across of parts) {
      for (const planShape of ['l', 't', 'u']) {
        if (planShape === 'l') {
          for (const wingSide of CHOICES.wingSide) list.push({ planShape, wingSide, along, across });
        } else {
          list.push({ planShape, along, across });
        }
      }
    }
  }
  return list;
}

// Боялған торкөздерден ғимараттың параметрлерін табады.
// Нәтиже: { params: { length, width, planShape, … }, score } немесе null.
export function matchSketch(cells, { cell = GRID.cell } = {}) {
  const box = sketchBounds(cells);
  if (!box || cells.size < 2) return null;

  const targetWidth = box.cols * cell;
  const targetDepth = box.rows * cell;

  // Салынған дақты шекараға қарай жылжытамыз.
  const drawn = new Set();
  for (const key of cells) {
    const [x, y] = String(key).split(',').map(Number);
    drawn.add(`${x - box.x0},${y - box.y0}`);
  }

  const views = variants(drawn, box);
  let best = null;
  for (const shape of candidates()) {
    const params = sized(shape, targetWidth, targetDepth);
    const marks = stamp(params, box);
    let score = 0;
    let view = 0;
    views.forEach((mask, index) => {
      const value = overlap(mask, marks);
      if (value > score) {
        score = value;
        view = index;
      }
    });
    if (!best || score > best.score + 1e-9) {
      best = { params, score, box, flip: { x: view === 1 || view === 3, z: view === 2 || view === 3 } };
    }
  }
  return best;
}

// Танылған жоспардың сұлбасын сызылған аумақтың үстіне салады (торкөз координатасымен).
// matchSketch қайтарған нәтижені беру керек. Адам нені салатынын дәл сол күйінде көреді.
export function planCells({ params, box, flip }) {
  const { outline, bounds } = planOutline(params);
  const width = bounds.x1 - bounds.x0 || 1;
  const depth = bounds.z1 - bounds.z0 || 1;
  return outline.map(([x, z]) => {
    let col = ((x - bounds.x0) / width) * box.cols;
    let row = ((z - bounds.z0) / depth) * box.rows;
    if (flip?.x) col = box.cols - col;
    if (flip?.z) row = box.rows - row;
    return [box.x0 + col, box.y0 + row];
  });
}
