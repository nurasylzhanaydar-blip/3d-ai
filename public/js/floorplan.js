// Әр қабаттың өз жоспары: бөлмелерді қолмен жылжыту, бөлу, біріктіру, атын және өлшемін өзгерту.
//
// Қабаттың әр ішкі тікбұрышы (негізгі блок және әр қанат) бөлмелердің «ағашымен» сипатталады:
//   бөлме           { key }               key — бөлме атының кілті (i18n), мысалы 'roomKitchen'
//   бөлгіш қабырға  { axis, at, a, b }    axis 'x' — қабырға x бойымен бөледі (тік тұрады), 'z' — z бойымен;
//                                         at — қабырғаның орны, тікбұрыш ұзындығының үлесімен (0…1);
//                                         a — кіші жағы (x не z аз), b — үлкен жағы.
// Сондықтан бөлмелер әрдайым тікбұрыш, бір-біріне кірмейді, араларында бос орын қалмайды.
// Түйіннің мекенжайы (path) — түбірден жолы: '' — түбір, 'a', 'ab', 'abb' …
//
// Мәтін түрі (params.plans): «1:x5000(l,z4000(w,b))|k|e1=b;2:x5000(b,b)»
//   «1:» — қабаттың нөмірі, «|» — келесі тікбұрыш (қанат), «;» — келесі қабат;
//   «x5000(…,…)» — x бойымен 0,5000 үлесте бөлінген; әріп — бөлменің түрі (ROOM_CODES);
//   «e1=…» — үйге жалғанған бөліктің (annex.js) бөлмелері, бөліктің атымен.
// Кодта қабаттың жоспары — ағаштардың тізімі (үйдің өз бөліктері ретімен), ал жалғанған
// бөліктердің ағаштары сол тізімнің annex қасиетінде: trees.annex = { e1: … }.
// Жоспары жазылмаған қабат бұрынғыдай автоматты бөлінеді.
//
// Бұл файл ештеңе импорттамайды: params.js те, rooms.js те осыны қолданады.

export const PARTITION = 0.12; // аралық қабырғаның қалыңдығы
export const MIN_SPACE = 0.9; // қолмен өзгерткенде бөлменің ең кіші ені (шкаф, дәретхана)
export const MAX_PLANS_TEXT = 4000; // params.plans мәтінінің ең көп ұзындығы
const SCALE = 10000; // үлестің дәлдігі: 1/10000 (10 метрде 1 мм)
const MAX_DEPTH = 12;
const MAX_ROOMS = 40; // бір тікбұрыштағы бөлмелердің ең көп саны

// Бөлменің түрлері: мәтіндегі әрпі → атының кілті.
export const ROOM_CODES = Object.freeze({
  h: 'roomHall',
  l: 'roomLiving',
  k: 'roomKitchen',
  b: 'roomBedroom',
  r: 'roomRoom',
  w: 'roomBath',
  c: 'roomCorridor',
  o: 'roomOffice',
  s: 'roomStorage',
  a: 'roomClassroom',
  g: 'roomGrand',
});
export const ROOM_KEYS = Object.freeze(Object.values(ROOM_CODES));
const CODE_OF = Object.freeze(Object.fromEntries(Object.entries(ROOM_CODES).map(([code, key]) => [key, code])));

// Бөлмені бөлгенде жаңасы да осы түрде қалады (жатын бөлме → екі жатын бөлме); басқалары — «Бөлме».
const SAME_KIND = new Set(['roomBedroom', 'roomRoom', 'roomOffice', 'roomClassroom', 'roomStorage']);

// ---- Мәтін ↔ ағаш ----

function parseTree(text) {
  let i = 0;
  let rooms = 0;
  function node(depth) {
    if (depth > MAX_DEPTH) throw new Error('deep');
    const char = text[i];
    if (char === 'x' || char === 'z') {
      i += 1;
      const digits = /^\d{1,5}/.exec(text.slice(i));
      if (!digits) throw new Error('at');
      i += digits[0].length;
      const value = Number(digits[0]);
      if (value <= 0 || value >= SCALE) throw new Error('range');
      if (text[i] !== '(') throw new Error('(');
      i += 1;
      const a = node(depth + 1);
      if (text[i] !== ',') throw new Error(',');
      i += 1;
      const b = node(depth + 1);
      if (text[i] !== ')') throw new Error(')');
      i += 1;
      return { axis: char, at: value / SCALE, a, b };
    }
    if (ROOM_CODES[char]) {
      i += 1;
      rooms += 1;
      if (rooms > MAX_ROOMS) throw new Error('rooms');
      return { key: ROOM_CODES[char] };
    }
    throw new Error('char');
  }
  const tree = node(0);
  if (i !== text.length) throw new Error('tail');
  return tree;
}

export function formatTree(tree) {
  if (!tree.axis) return CODE_OF[tree.key] ?? 'r';
  const at = Math.min(SCALE - 1, Math.max(1, Math.round(tree.at * SCALE)));
  return `${tree.axis}${at}(${formatTree(tree.a)},${formatTree(tree.b)})`;
}

// Мәтінді оқиды: Map(қабат → [ағаш, …]). Бос мәтін — бос Map. Мәтін бүлінген болса, null.
export function parsePlans(text) {
  const plans = new Map();
  const raw = String(text ?? '').replace(/\s+/g, '');
  if (!raw) return plans;
  if (raw.length > MAX_PLANS_TEXT) return null;
  try {
    for (const part of raw.split(';')) {
      if (!part) continue;
      const match = /^(\d{1,2}):(.+)$/.exec(part);
      if (!match) return null;
      const level = Number(match[1]);
      if (level < 1 || plans.has(level)) return null;
      const trees = [];
      trees.annex = {};
      for (const entry of match[2].split('|')) {
        const keyed = /^(e\d{1,3})=(.+)$/.exec(entry);
        if (keyed) trees.annex[keyed[1]] = parseTree(keyed[2]);
        else trees.push(parseTree(entry));
      }
      plans.set(level, trees);
    }
  } catch {
    return null;
  }
  return plans;
}

export function formatPlans(plans) {
  const floor = (trees) => [
    ...trees.map(formatTree),
    ...Object.keys(trees.annex ?? {})
      .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
      .map((key) => `${key}=${formatTree(trees.annex[key])}`),
  ];
  return [...plans.entries()]
    .sort(([a], [b]) => a - b)
    .map(([level, trees]) => `${level}:${floor(trees).join('|')}`)
    .join(';');
}

const isAnnexKey = (key) => /^e\d+$/.test(key ?? '');

// Қабаттың тікбұрыштарының ретімен берілген ағаштарды жазуға дайындайды:
// үйдің өз бөліктері ретімен, жалғанған бөліктер аттарымен (trees.annex).
export function floorOf(rects, trees) {
  const base = [];
  base.annex = {};
  rects.forEach((rect, i) => {
    if (!trees[i]) return;
    if (isAnnexKey(rect.key)) base.annex[rect.key] = trees[i];
    else base.push(trees[i]);
  });
  return base;
}

// Жазылған қабаттан тікбұрыштардың ретімен ағаштар: жазылмағаны — null.
export function treesOf(floor, rects) {
  let next = 0;
  return rects.map((rect) => (isAnnexKey(rect.key) ? floor.annex?.[rect.key] ?? null : floor[next++] ?? null));
}

// Жалғанған бөліктің ағашын барлық қабаттан алып тастайды (бөлік өшірілгенде).
export function withoutAnnex(text, keys) {
  const plans = parsePlans(text) ?? new Map();
  for (const trees of plans.values()) for (const key of keys) delete trees.annex?.[key];
  return formatPlans(plans);
}

// Бір қабаттың жоспарын жазады. trees берілмесе, қабат автоматты бөлуге қайтады.
export function withFloor(text, level, trees) {
  const plans = parsePlans(text) ?? new Map();
  if (trees) plans.set(level, trees);
  else plans.delete(level);
  return formatPlans(plans);
}

// Бір қабаттың жоспарын 1-ден floors-қа дейінгі барлық қабатқа көшіреді.
// Жалғанған бөліктердің ағаштары қосылады: басқа қабаттағы бөліктің өз жоспары сақталады.
export function copyToFloors(text, floors, trees) {
  const plans = parsePlans(text) ?? new Map();
  for (let level = 1; level <= floors; level += 1) {
    const next = [...trees];
    next.annex = { ...(plans.get(level)?.annex ?? {}), ...(trees.annex ?? {}) };
    plans.set(level, next);
  }
  return formatPlans(plans);
}

// ---- Ағашты тікбұрышқа салу ----

const span = (rect, axis) => (axis === 'x' ? [rect.x0, rect.x1] : [rect.z0, rect.z1]);

// Ағаштың бір бағыт бойынша ең аз керек ұзындығы (бөлмелер MIN_SPACE-тен тар болмауы үшін).
export function need(tree, axis) {
  if (!tree.axis) return MIN_SPACE;
  const a = need(tree.a, axis);
  const b = need(tree.b, axis);
  return tree.axis === axis ? a + b + PARTITION : Math.max(a, b);
}

// Бөлгіш қабырғаның ортасы тұра алатын аралық: [min, max].
function wallLimits(tree, lo, hi) {
  const half = PARTITION / 2;
  const needA = need(tree.a, tree.axis);
  const needB = need(tree.b, tree.axis);
  const min = lo + needA + half;
  const max = hi - needB - half;
  if (min <= max) return [min, max];
  // Орын жетпесе (үй тым кішірейсе), қабырға екі жақтың керегіне қарай үлестіріліп тұрады.
  const at = lo + (needA / (needA + needB)) * (hi - lo);
  return [at, at];
}

// Бөлгіш қабырғаның нақты орны (ортасы).
function cutOf(tree, rect) {
  const [lo, hi] = span(rect, tree.axis);
  const [min, max] = wallLimits(tree, lo, hi);
  return Math.min(max, Math.max(min, lo + tree.at * (hi - lo)));
}

// Тікбұрышты қабырғаның екі жағына бөледі.
function halves(tree, rect, cut) {
  const half = PARTITION / 2;
  return tree.axis === 'x'
    ? [
        { ...rect, x1: cut - half },
        { ...rect, x0: cut + half },
      ]
    : [
        { ...rect, z1: cut - half },
        { ...rect, z0: cut + half },
      ];
}

// Ағашты тікбұрышқа салады.
// rooms — { rect, key, path }; walls — { x0, x1, z0, z1, axis, path, cut } (cut — қабырғаның ортасы).
export function layoutTree(tree, rect, out = { rooms: [], walls: [] }, path = '') {
  if (!tree.axis) {
    out.rooms.push({ rect: { x0: rect.x0, x1: rect.x1, z0: rect.z0, z1: rect.z1 }, key: tree.key, path });
    return out;
  }
  const cut = cutOf(tree, rect);
  const half = PARTITION / 2;
  out.walls.push(
    tree.axis === 'x'
      ? { x0: cut - half, x1: cut + half, z0: rect.z0, z1: rect.z1, axis: 'x', path, cut }
      : { x0: rect.x0, x1: rect.x1, z0: cut - half, z1: cut + half, axis: 'z', path, cut },
  );
  const [a, b] = halves(tree, rect, cut);
  layoutTree(tree.a, a, out, `${path}a`);
  layoutTree(tree.b, b, out, `${path}b`);
  return out;
}

// ---- Ағаштағы түйін ----

export function nodeAt(tree, path) {
  let node = tree;
  for (const step of path) {
    if (!node?.axis) return null;
    node = step === 'a' ? node.a : node.b;
  }
  return node ?? null;
}

// Түйіннің тікбұрышы: бөлменікі немесе бөлгіш қабырға бөлетін бүкіл аймақ.
export function rectAt(tree, rect, path) {
  let node = tree;
  let area = rect;
  for (const step of path) {
    if (!node?.axis) return null;
    const [a, b] = halves(node, area, cutOf(node, area));
    area = step === 'a' ? a : b;
    node = step === 'a' ? node.a : node.b;
  }
  return node ? { x0: area.x0, x1: area.x1, z0: area.z0, z1: area.z1 } : null;
}

// Бір түйінді ауыстырады. Ағаштың өзі өзгермейді: жаңа ағаш қайтады.
function replaceAt(tree, path, fn) {
  if (!path) return fn(tree);
  if (!tree.axis) return tree;
  const rest = path.slice(1);
  return path[0] === 'a' ? { ...tree, a: replaceAt(tree.a, rest, fn) } : { ...tree, b: replaceAt(tree.b, rest, fn) };
}

// ---- Өзгерту ----

// Қабырға жылжи алатын аралық: { axis, min, max, cut } (қабырға ортасының орны, метр).
export function wallRange(tree, path, rect) {
  const node = nodeAt(tree, path);
  const area = rectAt(tree, rect, path);
  if (!node?.axis || !area) return null;
  const [lo, hi] = span(area, node.axis);
  const [min, max] = wallLimits(node, lo, hi);
  return { axis: node.axis, min, max, cut: cutOf(node, area) };
}

// Қабырғаны жылжытады: position — қабырға ортасының жаңа орны (x не z, метр).
// Бөлмелер MIN_SPACE-тен тарылмайды: қабырға сол шекте тоқтайды.
export function moveWall(tree, path, rect, position) {
  const node = nodeAt(tree, path);
  const area = rectAt(tree, rect, path);
  if (!node?.axis || !area || !Number.isFinite(position)) return tree;
  const [lo, hi] = span(area, node.axis);
  const [min, max] = wallLimits(node, lo, hi);
  const cut = Math.min(max, Math.max(min, position));
  const at = Math.min(SCALE - 1, Math.max(1, Math.round(((cut - lo) / (hi - lo)) * SCALE))) / SCALE;
  return replaceAt(tree, path, (old) => ({ ...old, at }));
}

// Бөлменің түрін (атын) өзгертеді.
export function setRoomKey(tree, path, key) {
  const node = nodeAt(tree, path);
  if (!node || node.axis || !ROOM_KEYS.includes(key)) return tree;
  return replaceAt(tree, path, () => ({ key }));
}

// Бөлмені екіге бөледі: axis 'x' — тік қабырғамен, 'z' — көлденең. Берілмесе, ұзын жағы бойымен.
// Екі жаққа да бөлме сыймаса, null.
export function splitRoom(tree, path, rect, axis = null) {
  const node = nodeAt(tree, path);
  const area = rectAt(tree, rect, path);
  if (!node || node.axis || !area) return null;
  const width = area.x1 - area.x0;
  const depth = area.z1 - area.z0;
  const along = axis ?? (width >= depth ? 'x' : 'z');
  const size = along === 'x' ? width : depth;
  if (size < 2 * MIN_SPACE + PARTITION) return null;
  const twin = SAME_KIND.has(node.key) ? node.key : 'roomRoom';
  return replaceAt(tree, path, () => ({ axis: along, at: 0.5, a: { key: node.key }, b: { key: twin } }));
}

// Бөлмені қабырғаның арғы жағындағы көршісімен біріктіреді (көршісі де бір ғана бөлме болса).
// Біріккен бөлме басылған бөлменің атын алады. Біріктіруге болмаса, null.
export function mergeRoom(tree, path) {
  if (!path) return null;
  const parentPath = path.slice(0, -1);
  const parent = nodeAt(tree, parentPath);
  const node = nodeAt(tree, path);
  if (!parent?.axis || !node || node.axis || parent.a.axis || parent.b.axis) return null;
  return replaceAt(tree, parentPath, () => ({ key: node.key }));
}

// Екі бөлменің орнын ауыстырады: олардың түрлері (аттары) алмасады, қабырғалар орнында қалады.
// trees — қабаттың ағаштары; a, b — { part, path }. Ауыстыруға болмаса, null.
export function swapRooms(trees, a, b) {
  const first = nodeAt(trees[a.part] ?? null, a.path);
  const second = nodeAt(trees[b.part] ?? null, b.path);
  if (!first || !second || first.axis || second.axis) return null;
  if (a.part === b.part && a.path === b.path) return null;
  return trees.map((tree, part) => {
    let next = tree;
    if (part === a.part) next = setRoomKey(next, a.path, second.key);
    if (part === b.part) next = setRoomKey(next, b.path, first.key);
    return next;
  });
}

// Бөлменің x бойындағы (axis 'x') не z бойындағы (axis 'z') өлшемін өзгертеді: жанындағы қабырға жылжиды.
// Алдымен «үлкен» жағындағы қабырға қозғалады, ол жоқ болса — «кіші» жағындағысы.
export function resizeRoom(tree, path, rect, axis, size) {
  const area = rectAt(tree, rect, path);
  if (!area || !Number.isFinite(size)) return tree;
  const [lo, hi] = span(area, axis);
  const half = PARTITION / 2;
  let high = null;
  let low = null;
  // Бөлмеден түбірге қарай жүріп, осы бағыттағы ең жақын бөлгіштерді табамыз.
  for (let i = path.length; i > 0; i -= 1) {
    const parentPath = path.slice(0, i - 1);
    if (nodeAt(tree, parentPath).axis !== axis) continue;
    if (path[i - 1] === 'a' && high === null) high = parentPath;
    if (path[i - 1] === 'b' && low === null) low = parentPath;
  }
  if (high !== null) return moveWall(tree, high, rect, lo + size + half);
  if (low !== null) return moveWall(tree, low, rect, hi - size - half);
  return tree;
}

// Бөлменің өлшемін өзгертуге бола ма (axis бойында қабырға бар ма).
export function canResize(tree, path, axis) {
  for (let i = path.length; i > 0; i -= 1) {
    if (nodeAt(tree, path.slice(0, i - 1)).axis === axis) return true;
  }
  return false;
}
