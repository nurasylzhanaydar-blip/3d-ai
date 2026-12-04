// Үйге жалғанған бөліктер: оң, сол, алды, арты жағынан жаңа бөлме жалғау, тізбектеп.
//
// Әр бөлік — тікбұрыш, ол басқа бөліктің (не үйдің өзінің) бір жағына жабысады:
//   { id, parent, side, offset, width, depth, from, to }
//   id     — 'e1', 'e2' …
//   parent — қай бөлікке жалғанған: 'main' (негізгі блок), 'w0', 'w1' (Г/Т/П қанаттары) не 'e3';
//   side   — сол бөліктің қай жағына: 'left' | 'right' | 'front' | 'back';
//   offset — бөліктің ортасы ата-бөлік жағының ортасынан қаншаға жылжыған (бойымен, метр);
//   width  — қабырға бойымен ені, depth — сыртқа қарай ұзындығы (сыртқы өлшем, метр);
//   from, to — қай қабаттан қай қабатқа дейін тұрады.
// Бөлік ата-бөлігінің жағынан шығып кетпейді: араларындағы қабырға толық ішкі қабырға болады.
// Басқа бөлікке кірсе, ол бөлік салынбайды (жиегімен тиіп тұруы мүмкін).
//
// Мәтін түрі (params.annexes): «e1:main,r,0,4,4,1-2;e2:e1,f,0,3,3.5,1-1»
//
// Бұл файл ештеңе импорттамайды.

export const SHELL = 0.3; // сыртқы қабырғаның қалыңдығы (rooms.js-тегі WALL_OUT)
export const MIN_ANNEX = 1.5; // бөліктің ең кіші ені мен ұзындығы (сыртқы өлшем)
export const MAX_ANNEX = 20;
export const DEFAULT_DEPTH = 4; // «+» басқанда жаңа бөліктің ұзындығы
export const MAX_ANNEXES = 30;
export const MAX_ANNEX_TEXT = 2000;

const SIDES = Object.freeze({ l: 'left', r: 'right', f: 'front', b: 'back' });
const SIDE_CODE = Object.freeze({ left: 'l', right: 'r', front: 'f', back: 'b' });
const EPS = 1e-6;
const round2 = (value) => Math.round(value * 100) / 100;
const number = (text) => (/^-?\d+(?:\.\d+)?$/.test(text) ? Number(text) : NaN);

// ---- Мәтін ↔ тізім ----

// Мәтінді оқиды: бөліктердің тізімі. Бос мәтін — бос тізім. Бүлінген болса, null.
export function parseAnnexes(text) {
  const raw = String(text ?? '').replace(/\s+/g, '');
  if (!raw) return [];
  if (raw.length > MAX_ANNEX_TEXT) return null;
  const list = [];
  const ids = new Set();
  for (const part of raw.split(';')) {
    if (!part) continue;
    const match = /^(e\d{1,3}):(main|w[01]|e\d{1,3}),([lrfb]),(-?[\d.]+),([\d.]+),([\d.]+),(\d{1,2})-(\d{1,2})$/.exec(part);
    if (!match) return null;
    const [, id, parent, side, offset, width, depth, from, to] = match;
    const item = {
      id,
      parent,
      side: SIDES[side],
      offset: number(offset),
      width: number(width),
      depth: number(depth),
      from: Number(from),
      to: Number(to),
    };
    if (ids.has(id) || parent === id) return null;
    if (![item.offset, item.width, item.depth].every(Number.isFinite)) return null;
    if (item.width < MIN_ANNEX || item.width > MAX_ANNEX || item.depth < MIN_ANNEX || item.depth > MAX_ANNEX) return null;
    if (item.from < 1 || item.to < item.from) return null;
    ids.add(id);
    list.push(item);
  }
  return list.length > MAX_ANNEXES ? null : list;
}

export function formatAnnexes(list) {
  return list
    .map((item) => {
      const values = [item.parent, SIDE_CODE[item.side], round2(item.offset), round2(item.width), round2(item.depth)];
      return `${item.id}:${values.join(',')},${item.from}-${item.to}`;
    })
    .join(';');
}

// Жаңа бөліктің id-і: бұрынғылардан үлкен сан.
export function nextAnnexId(list) {
  const top = list.reduce((best, item) => Math.max(best, Number(item.id.slice(1))), 0);
  return `e${top + 1}`;
}

// ---- Орналастыру ----

const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
const area = (rect) => (rect.x1 - rect.x0) * (rect.z1 - rect.z0);

// Екі тікбұрыштың ортақ ауданы бар ма (тек жиектері тиіп тұрса, жоқ).
export function rectsOverlap(a, b) {
  return overlap(a.x0, a.x1, b.x0, b.x1) > EPS && overlap(a.z0, a.z1, b.z0, b.z1) > EPS;
}

// Екі тікбұрыш бір-біріне жиегімен тиіп тұр ма (ортақ жиегінің ұзындығы оң).
export function rectsTouch(a, b) {
  const alongX = overlap(a.x0, a.x1, b.x0, b.x1);
  const alongZ = overlap(a.z0, a.z1, b.z0, b.z1);
  const sideBySide = (Math.abs(a.x1 - b.x0) < EPS || Math.abs(b.x1 - a.x0) < EPS) && alongZ > EPS;
  const frontBack = (Math.abs(a.z1 - b.z0) < EPS || Math.abs(b.z1 - a.z0) < EPS) && alongX > EPS;
  return sideBySide || frontBack;
}

// Ата-бөліктің бір жағының ұзындығы мен ортасы.
export function sideSpan(rect, side) {
  return side === 'left' || side === 'right'
    ? { lo: rect.z0, hi: rect.z1, middle: (rect.z0 + rect.z1) / 2 }
    : { lo: rect.x0, hi: rect.x1, middle: (rect.x0 + rect.x1) / 2 };
}

// Бөліктің тікбұрышы (сыртқы өлшеммен): ата-бөліктің жағына жабысады.
export function annexRect(parent, { side, offset, width, depth }) {
  const span = sideSpan(parent, side);
  const lo = round2(span.middle + offset - width / 2);
  const hi = round2(lo + width);
  if (side === 'right') return { x0: parent.x1, x1: round2(parent.x1 + depth), z0: lo, z1: hi };
  if (side === 'left') return { x0: round2(parent.x0 - depth), x1: parent.x0, z0: lo, z1: hi };
  if (side === 'front') return { x0: lo, x1: hi, z0: parent.z1, z1: round2(parent.z1 + depth) };
  return { x0: lo, x1: hi, z0: round2(parent.z0 - depth), z1: parent.z0 };
}

// Үйдің өз бөліктері (сыртқы өлшеммен): негізгі блок және Г/Т/П қанаттары.
// Қанаттың шатыр блогы негізгі блоктың ортасына дейін созылады; мұнда — тек өзі алатын жер.
export function baseRects(plan) {
  const main = plan.blocks.find((block) => block.role === 'main') ?? plan.blocks[0];
  const wings = plan.blocks.filter((block) => block !== main);
  return [
    { key: 'main', x0: main.x0, x1: main.x1, z0: main.z0, z1: main.z1 },
    ...wings.map((wing, i) => ({ key: `w${i}`, x0: wing.x0, x1: wing.x1, z0: main.z1, z1: wing.z1 })),
  ];
}

// Бөліктерді орналастырады. Нәтиже: [{ ...бөлік, key, rect, from, to, parentRect }].
// Салуға болмайтын бөлік (ата-бөлігі жоқ, жағынан шығып кетеді, басқа бөлікке кіреді) өткізіледі.
// floors — үйдің қабат саны: бөліктің қабаттары соған қарай қысқарады.
export function placeAnnexes(plan, list, floors) {
  const base = baseRects(plan).map((rect) => ({ ...rect, rect, from: 1, to: floors }));
  const placed = [];
  const all = [...base];
  for (const item of list) {
    const parent = all.find((one) => one.key === item.parent);
    if (!parent) continue;
    const from = Math.max(item.from, parent.from);
    const to = Math.min(item.to, parent.to, floors);
    if (from > to) continue;
    const rect = annexRect(parent.rect, item);
    // Бөлік ата-бөлігінің жағынан шықпауы керек.
    const span = sideSpan(parent.rect, item.side);
    const [lo, hi] = item.side === 'left' || item.side === 'right' ? [rect.z0, rect.z1] : [rect.x0, rect.x1];
    if (lo < span.lo - EPS || hi > span.hi + EPS) continue;
    // Ортақ қабаттарда басқа бөлікке кірмеуі керек.
    const shares = (one) => one.from <= to && from <= one.to;
    if (all.some((one) => shares(one) && rectsOverlap(one.rect, rect))) continue;
    const entry = { ...item, key: item.id, rect, from, to, parentRect: parent.rect };
    placed.push(entry);
    all.push(entry);
  }
  return placed;
}

// Қабатта тұратын бөліктер (үйдің өз бөліктері әр қабатта бар): { key, role, x0, x1, z0, z1 }.
// role: 'main' | 'wing' | 'annex'. Тізімнің реті — бөліктердің салыну реті.
export function rectsAtLevel(plan, placed, level) {
  return [
    ...baseRects(plan).map((rect) => ({ ...rect, role: rect.key === 'main' ? 'main' : 'wing' })),
    ...placed
      .filter((one) => one.from <= level && level <= one.to)
      .map((one) => ({ key: one.key, role: 'annex', ...one.rect })),
  ];
}

// Қабаттағы бөліктер (жоспарда бөлік жоқ болса — тек үйдің өз бөліктері).
export const partsAt = (plan, level) => rectsAtLevel(plan, plan.annexes ?? [], level);

// ---- Бірнеше тікбұрыштың сыртқы сызығы ----

const inside = (rect, x, z) => x > rect.x0 && x < rect.x1 && z > rect.z0 && z < rect.z1;

// Тікбұрыштардан құралған аймақтың сыртқы сызықтары: include-тің бірігуінен exclude алынған.
// Әр сызық — сағат тіліне қарсы көпбұрыш [[x, z], …] (plan.js-тегі сызықтармен бір бағытта),
// ең сол жақ артқы нүктеден басталады. Үлкенінен кішісіне қарай. Ішкі тесік ескерілмейді.
export function regionOutlines(include, exclude = []) {
  const all = [...include, ...exclude];
  const xs = [...new Set(all.flatMap((rect) => [rect.x0, rect.x1]))].sort((a, b) => a - b);
  const zs = [...new Set(all.flatMap((rect) => [rect.z0, rect.z1]))].sort((a, b) => a - b);
  const filled = (i, j) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= zs.length - 1) return false;
    const cx = (xs[i] + xs[i + 1]) / 2;
    const cz = (zs[j] + zs[j + 1]) / 2;
    return include.some((rect) => inside(rect, cx, cz)) && !exclude.some((rect) => inside(rect, cx, cz));
  };
  // Шекара жиектері: тікбұрыштың өз сызығындай бағытта (артқы жиек солдан оңға, оң жиек алға қарай …).
  const edges = new Map();
  const add = (from, to) => {
    const key = `${from[0]},${from[1]}`;
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push({ from, to });
  };
  for (let i = 0; i < xs.length - 1; i += 1) {
    for (let j = 0; j < zs.length - 1; j += 1) {
      if (!filled(i, j)) continue;
      const [x0, x1, z0, z1] = [xs[i], xs[i + 1], zs[j], zs[j + 1]];
      if (!filled(i, j - 1)) add([x0, z0], [x1, z0]);
      if (!filled(i + 1, j)) add([x1, z0], [x1, z1]);
      if (!filled(i, j + 1)) add([x1, z1], [x0, z1]);
      if (!filled(i - 1, j)) add([x0, z1], [x0, z0]);
    }
  }
  // Жиектерді тізбекке жалғаймыз. Екі бөлік бір бұрышпен ғана тиіп тұрса, нүктеден екі жиек шығады:
  // солға бұрылатынын аламыз — сонда әр бөліктің сызығы өз алдына тұйықталады.
  const turn = (a, b) => (a.to[0] - a.from[0]) * (b.to[1] - b.from[1]) - (a.to[1] - a.from[1]) * (b.to[0] - b.from[0]);
  const loops = [];
  for (const list of edges.values()) {
    while (list.length) {
      const first = list.pop();
      const loop = [first.from];
      let edge = first;
      while (`${edge.to[0]},${edge.to[1]}` !== `${first.from[0]},${first.from[1]}`) {
        loop.push(edge.to);
        const out = edges.get(`${edge.to[0]},${edge.to[1]}`);
        if (!out?.length) break;
        let pick = 0;
        out.forEach((one, i) => {
          if (turn(edge, one) > turn(edge, out[pick])) pick = i;
        });
        edge = out.splice(pick, 1)[0];
      }
      loops.push(loop);
    }
  }
  // Бір түзудің бойындағы артық нүктелер алынады; ең үлкен сызық — сыртқы шекара.
  const clean = (loop) =>
    loop.filter((point, i) => {
      const before = loop[(i - 1 + loop.length) % loop.length];
      const after = loop[(i + 1) % loop.length];
      const cross = (point[0] - before[0]) * (after[1] - point[1]) - (point[1] - before[1]) * (after[0] - point[0]);
      return Math.abs(cross) > EPS;
    });
  const signed = (loop) =>
    loop.reduce((sum, [x1, z1], i) => {
      const [x2, z2] = loop[(i + 1) % loop.length];
      return sum + x1 * z2 - x2 * z1;
    }, 0) / 2;
  // Сызық ең сол жақ артқы нүктеден басталады (тікбұрыштың сызығындай).
  const fromCorner = (loop) => {
    const start = loop.reduce((at, point, i) => {
      const [x, z] = loop[at];
      return point[1] < z - EPS || (Math.abs(point[1] - z) <= EPS && point[0] < x - EPS) ? i : at;
    }, 0);
    return [...loop.slice(start), ...loop.slice(0, start)];
  };
  return loops
    .map(clean)
    .filter((loop) => loop.length >= 4 && signed(loop) > EPS)
    .sort((a, b) => signed(b) - signed(a))
    .map(fromCorner);
}

// Тікбұрыштардың бірігуінің сыртқы сызығы (ең үлкен бөлігі).
export const unionOutline = (rects) => regionOutlines(rects)[0] ?? [];

// Тікбұрышты жан-жағынан distance-ке үлкейтеді.
export const grow = (rect, distance) => ({
  x0: rect.x0 - distance,
  x1: rect.x1 + distance,
  z0: rect.z0 - distance,
  z1: rect.z1 + distance,
});

// Жоспарға бөліктерді қосады: әр қабаттың өз сыртқы сызығы, бүкіл үйдің сыртқы сызығы мен шекарасы.
// Бөлік жоқ болса, жоспар өзгермейді.
export function withAnnexes(plan, list, floors) {
  const placed = placeAnnexes(plan, list, floors);
  if (!placed.length) return { ...plan, annexes: [], levels: null };
  const levels = [];
  for (let level = 1; level <= floors; level += 1) {
    const rects = rectsAtLevel(plan, placed, level);
    const own = placed.some((one) => one.from <= level && level <= one.to);
    levels.push({ level, rects, outline: own ? unionOutline(rects) : plan.outline });
  }
  const outline = unionOutline([...baseRects(plan), ...placed.map((one) => one.rect)]);
  const xs = outline.map(([x]) => x);
  const zs = outline.map(([, z]) => z);
  return {
    ...plan,
    base: { outline: plan.outline, bounds: plan.bounds },
    outline,
    bounds: { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) },
    annexes: placed,
    levels,
  };
}

// Қабаттың сыртқы сызығы (бөліктері бар болса, сол қабаттікі).
export const outlineAt = (plan, level) => plan.levels?.[level - 1]?.outline ?? plan.base?.outline ?? plan.outline;

// Барлық қабаттың ауданы (сыртқы өлшеммен): әр қабат өз сызығымен.
export function levelArea(plan, level) {
  const outline = outlineAt(plan, level);
  return Math.abs(
    outline.reduce((sum, [x1, z1], i) => {
      const [x2, z2] = outline[(i + 1) % outline.length];
      return sum + x1 * z2 - x2 * z1;
    }, 0) / 2,
  );
}

export { area as rectArea };
