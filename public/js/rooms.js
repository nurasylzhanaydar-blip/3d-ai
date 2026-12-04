// Қабаттардың ішкі жоспары: бөлмелер, олардың аты мен ауданы, аралық қабырғалар.
//
// Бөлмелер қабырғаның ішкі бетінен есептеледі: сыртқы қабырғаның қалыңдығы WALL_OUT,
// аралық қабырғанікі WALL_IN. Әр қабаттың үстінде қалыңдығы SLAB аражабын (плита) бар.
// Жоспар блоктарға бөлінеді: негізгі блок бөлмелерге бөлінеді, әр қанат — бір бөлме.
// Негізгі блоктың бөлмелері әрдайым ең ұзын жағы бойымен қақ бөлініп шығады.
// Қабаттың жоспары қолмен өзгертілсе (params.plans, floorplan.js), сол қабат өз жоспарымен салынады.
// Үйге бөлік жалғанса (annex.js), әр қабаттың өз бөліктері бар: жалғанған бөлік — бір бөлме, ол мен
// ата-бөліктің арасында аралық қабырға тұрады; бөлмелер жетпей қалған қуыс жер қабырғамен толтырылады.
//
// rect { x0, x1, z0, z1 } — бөлменің таза (қабырғалардың арасындағы) шекарасы.
// Бұл файл 3D кітапханасын қолданбайды: scene.js осы сипаттамадан геометрия жасайды.

import { DEFAULTS, round2 } from './params.js';
import { offsetOutline } from './plan.js';
import { buildHouse } from './building.js';
import { layoutOpenings } from './openings.js';
import { PARTITION, layoutTree, parsePlans, setRoomKey, treesOf } from './floorplan.js';
import { outlineAt, partsAt } from './annex.js';

export const WALL_OUT = 0.3; // сыртқы қабырғаның қалыңдығы
export const WALL_IN = PARTITION; // аралық қабырғаның қалыңдығы
export const FLOOR_SLAB = 0.25; // аражабынның қалыңдығы (қабаттың төбесі)
export const MIN_ROOM = 1.8; // бөлменің ең кіші қабырғасы: одан кіші болса, бөлінбейді

const area = (rect) => round2((rect.x1 - rect.x0) * (rect.z1 - rect.z0));
const center = (rect) => [(rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2];
// Нүктеден тікбұрышқа дейінгі қашықтық (ішінде болса, 0).
const distance = (rect, [x, z]) =>
  Math.hypot(Math.max(rect.x0 - x, 0, x - rect.x1), Math.max(rect.z0 - z, 0, z - rect.z1));

// Әр қабаттағы бөлмелердің аттары. Тізім бітсе, қалғаны «Бөлме» деп аталады.
const NAMES = Object.freeze({
  ground: Object.freeze(['roomHall', 'roomLiving', 'roomKitchen', 'roomBath']),
  upper: Object.freeze(['roomBath']),
});
// Тізімнен артық қалған бөлмелердің аты: бірінші қабатта жай «Бөлме», жоғарыда «Жатын бөлме».
const REST = Object.freeze({ ground: 'roomRoom', upper: 'roomBedroom' });
// Штампта бөлмелер осы ретпен жазылады.
const ORDER = Object.freeze([
  'roomHall',
  'roomLiving',
  'roomGrand',
  'roomKitchen',
  'roomClassroom',
  'roomOffice',
  'roomBedroom',
  'roomRoom',
  'roomCorridor',
  'roomStorage',
  'roomBath',
]);

// Тікбұрышты count бөлмеге бөледі: әр жолы ең ұзын жағы бойымен қақ бөлінеді.
// Бөлгіш қабырға екі бөлменің арасында тұрады, сондықтан бөлмелер WALL_IN / 2-ге кішірейеді.
// Бөлме тым кішірейіп кетсе, әрі қарай бөлінбейді.
export function splitRect(rect, count, walls = []) {
  const width = rect.x1 - rect.x0;
  const depth = rect.z1 - rect.z0;
  if (count <= 1) return [rect];

  const first = Math.ceil(count / 2); // сол (немесе артқы) жақтағы бөлмелер саны
  const along = width >= depth ? 'x' : 'z';
  const size = along === 'x' ? width : depth;
  const cut = (along === 'x' ? rect.x0 : rect.z0) + (size * first) / count;
  // Екі жаққа да бөлме сыя ма?
  if ((size * Math.min(first, count - first)) / count < MIN_ROOM + WALL_IN) return [rect];

  const half = WALL_IN / 2;
  const [a, b] =
    along === 'x'
      ? [
          { ...rect, x1: cut - half },
          { ...rect, x0: cut + half },
        ]
      : [
          { ...rect, z1: cut - half },
          { ...rect, z0: cut + half },
        ];
  walls.push(along === 'x' ? { ...rect, x0: cut - half, x1: cut + half } : { ...rect, z0: cut - half, z1: cut + half });
  return [...splitRect(a, first, walls), ...splitRect(b, count - first, walls)];
}

// Автоматты бөлудің ағашы (splitRect-пен бірдей бөледі). Қолмен өзгерту осыдан басталады.
// Бөлмелердің аты әзірге жоқ (key: null): оны nameRooms қояды.
export function autoTree(rect, count) {
  if (count <= 1) return { key: null };
  const width = rect.x1 - rect.x0;
  const depth = rect.z1 - rect.z0;
  const first = Math.ceil(count / 2);
  const along = width >= depth ? 'x' : 'z';
  const size = along === 'x' ? width : depth;
  if ((size * Math.min(first, count - first)) / count < MIN_ROOM + WALL_IN) return { key: null };
  const cut = (along === 'x' ? rect.x0 : rect.z0) + (size * first) / count;
  const half = WALL_IN / 2;
  const [a, b] =
    along === 'x'
      ? [
          { ...rect, x1: cut - half },
          { ...rect, x0: cut + half },
        ]
      : [
          { ...rect, z1: cut - half },
          { ...rect, z0: cut + half },
        ];
  return { axis: along, at: first / count, a: autoTree(a, first), b: autoTree(b, count - first) };
}

// Қабаттың ішкі кеңістігі: негізгі блок және әр қанат бөлек тікбұрыш.
// Қанат негізгі блоктың ішкі бетінен аралық қабырғамен бөлінеді.
// key — бөліктің аты (annex.js-тегідей): 'main', 'w0', 'w1'.
export function interiorRects(house) {
  const { blocks } = house.plan;
  const main = blocks.find((block) => block.role === 'main') ?? blocks[0];
  const wings = blocks.filter((block) => block !== main);
  const junction = main.z1 - WALL_OUT; // негізгі блоктың алдыңғы қабырғасының ішкі беті
  const rects = [
    { role: 'main', key: 'main', x0: main.x0 + WALL_OUT, x1: main.x1 - WALL_OUT, z0: main.z0 + WALL_OUT, z1: junction },
  ];
  const walls = [];
  wings.forEach((wing, i) => {
    const rect = {
      role: 'wing',
      key: `w${i}`,
      x0: wing.x0 + WALL_OUT,
      x1: wing.x1 - WALL_OUT,
      z0: junction + WALL_IN,
      z1: wing.z1 - WALL_OUT,
    };
    if (rect.x1 - rect.x0 < MIN_ROOM || rect.z1 - rect.z0 < MIN_ROOM) return; // қанат тым тар
    rects.push(rect);
    walls.push({ x0: rect.x0, x1: rect.x1, z0: junction, z1: junction + WALL_IN });
  });
  return { rects, walls };
}

const EPS = 1e-6;
const MIN_ANNEX_ROOM = 0.6; // жалғанған бөліктің ішкі ені бұдан кіші болса, бөлме болмайды (қабырғамен толады)
const q = (value) => Math.round(value * 10000) / 10000; // 0,1 мм-ге дейін: торда жіңішке саңылау қалмасын

// Бөліктің бір жағы бұрын салынған бөліктерге толық тиіп тұр ма (жағының бүкіл ұзындығы бойымен).
function adjoins(rect, side, others) {
  const sideways = side === 'left' || side === 'right';
  const [lo, hi] = sideways ? [rect.z0, rect.z1] : [rect.x0, rect.x1];
  const line = { left: rect.x0, right: rect.x1, back: rect.z0, front: rect.z1 }[side];
  const facing = { left: 'x1', right: 'x0', back: 'z1', front: 'z0' }[side];
  const spans = others
    .filter((other) => Math.abs(other[facing] - line) < EPS)
    .map((other) => (sideways ? [Math.max(lo, other.z0), Math.min(hi, other.z1)] : [Math.max(lo, other.x0), Math.min(hi, other.x1)]))
    .filter(([a, b]) => b - a > EPS)
    .sort((a, b) => a[0] - b[0]);
  let reach = lo;
  for (const [a, b] of spans) {
    if (a > reach + EPS) return false;
    reach = Math.max(reach, b);
  }
  return reach >= hi - EPS;
}

// Жалғанған бөліктің ішкі кеңістігі. Бұрын салынған бөлікке толық тиіп тұрған жағында бөлме сол
// бөліктің сыртқы қабырғасының орнына дейін кіреді: араларында тек аралық қабырға (WALL_IN) қалады.
function annexInterior(rect, earlier) {
  const inset = (side) => (adjoins(rect, side, earlier) ? WALL_IN - WALL_OUT : WALL_OUT);
  const inner = {
    role: 'annex',
    key: rect.key,
    x0: q(rect.x0 + inset('left')),
    x1: q(rect.x1 - inset('right')),
    z0: q(rect.z0 + inset('back')),
    z1: q(rect.z1 - inset('front')),
  };
  return inner.x1 - inner.x0 >= MIN_ANNEX_ROOM && inner.z1 - inner.z0 >= MIN_ANNEX_ROOM ? inner : null;
}

// Нүкте көпбұрыштың ішінде ме (сәуле әдісі).
function insidePolygon(polygon, x, z) {
  let inside = false;
  polygon.forEach(([x1, z1], i) => {
    const [x2, z2] = polygon[(i + 1) % polygon.length];
    if (z1 > z !== z2 > z && x < x1 + ((z - z1) * (x2 - x1)) / (z2 - z1)) inside = !inside;
  });
  return inside;
}

// Қабырғаның ішкі сызығының ішінде, бірақ ешбір бөлменің бөлігіне кірмейтін жер: қабырғамен толтырылатын
// тікбұрыштар (бөліктердің арасындағы аралық қабырға да осылай шығады).
export function voidRects(inner, rects) {
  const xs = [...new Set([...inner.map(([x]) => q(x)), ...rects.flatMap((rect) => [q(rect.x0), q(rect.x1)])])].sort((a, b) => a - b);
  const zs = [...new Set([...inner.map(([, z]) => q(z)), ...rects.flatMap((rect) => [q(rect.z0), q(rect.z1)])])].sort((a, b) => a - b);
  const empty = (i, j) => {
    const x = (xs[i] + xs[i + 1]) / 2;
    const z = (zs[j] + zs[j + 1]) / 2;
    return insidePolygon(inner, x, z) && !rects.some((rect) => x > rect.x0 && x < rect.x1 && z > rect.z0 && z < rect.z1);
  };
  // Әр жолдағы бос ұяшықтар қатарға бірігеді, бірдей қатарлар жоғары қарай бір тікбұрышқа созылады.
  const result = [];
  let open = new Map(); // 'i0-i1' → тікбұрыш
  for (let j = 0; j < zs.length - 1; j += 1) {
    const runs = [];
    for (let i = 0; i < xs.length - 1; i += 1) {
      if (!empty(i, j)) continue;
      if (runs.length && runs.at(-1)[1] === i) runs.at(-1)[1] = i + 1;
      else runs.push([i, i + 1]);
    }
    const next = new Map();
    for (const [i0, i1] of runs) {
      const key = `${i0}-${i1}`;
      const rect = open.get(key) ?? { x0: xs[i0], x1: xs[i1], z0: zs[j], z1: zs[j + 1] };
      rect.z1 = zs[j + 1];
      next.set(key, rect);
      open.delete(key);
    }
    result.push(...open.values());
    open = next;
  }
  result.push(...open.values());
  return result.filter((rect) => rect.x1 - rect.x0 > EPS && rect.z1 - rect.z0 > EPS);
}

// Бір қабаттың бөліктері (ішкі өлшеммен) және олардың арасын толтыратын қабырғалар.
// Үйге бөлік жалғанбаған болса, interiorRects-пен бірдей.
export function levelInteriors(house, level = 1) {
  const base = interiorRects(house);
  const plan = house.plan;
  if (!plan.levels) return base;
  const parts = partsAt(plan, level);
  const rects = [...base.rects];
  parts.forEach((part, i) => {
    if (part.role !== 'annex') return;
    const inner = annexInterior(part, parts.slice(0, i));
    if (inner) rects.push(inner);
  });
  const walls = voidRects(offsetOutline(outlineAt(plan, level), -WALL_OUT), rects);
  return { rects, walls };
}

// Бөлмелерге ат береді. Бірінші қабатта есікке ең жақын бөлме — кіреберіс,
// қалғандары ауданы бойынша: ең үлкені қонақ бөлме, ең кішісі жуынатын бөлме.
// Жоғарғы қабаттарда ең кішісі — жуынатын бөлме, қалғандары жатын бөлме.
// Бір ат бірнеше рет кездессе, нөмірленеді.
function nameRooms(rooms, floor, door) {
  return numberRooms(pickNames(rooms, floor, door));
}

// Жалғанған бөліктің бөлмесінің аты (өзгертілмеген болса): бірінші қабатта «Бөлме», жоғарыда «Жатын бөлме».
const annexKey = (level) => REST[level === 1 ? 'ground' : 'upper'];

function pickNames(rooms, floor, door) {
  const single = rooms.length === 1;
  const list = floor === 1 ? (single ? ['roomLiving'] : NAMES.ground) : NAMES.upper;
  const left = [...rooms].sort((a, b) => b.area - a.area); // үлкенінен кішісіне қарай
  const taken = new Map();

  if (floor === 1 && door && !single) {
    const at = [...rooms].sort((a, b) => distance(a.rect, door) - distance(b.rect, door))[0];
    taken.set(at, 'roomHall');
    left.splice(left.indexOf(at), 1);
  }
  for (const key of list) {
    if (!left.length) break;
    if (taken.size && key === 'roomHall') continue;
    const room = key === 'roomBath' ? left[left.length - 1] : left[0]; // жуынатын бөлме — ең кішісі
    taken.set(room, key);
    left.splice(left.indexOf(room), 1);
  }
  for (const room of left) taken.set(room, REST[floor === 1 ? 'ground' : 'upper']);
  return rooms.map((room) => ({ ...room, key: taken.get(room) }));
}

// Бөлмелерді аты бойынша реттеп, бірдей аттарды нөмірлейді: «Жатын бөлме 1», «Жатын бөлме 2».
function numberRooms(rooms) {
  const counts = new Map();
  for (const room of rooms) counts.set(room.key, (counts.get(room.key) ?? 0) + 1);
  const seen = new Map();
  return [...rooms]
    .sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key) || b.area - a.area)
    .map((room) => {
      const index = (seen.get(room.key) ?? 0) + 1;
      seen.set(room.key, index);
      return { ...room, index: counts.get(room.key) > 1 ? index : 0 };
    });
}

// Ағаштарды қабаттың тікбұрыштарына салады: бөлмелер (part — қай тікбұрыш, path — ағаштағы орны)
// және бөлгіш қабырғалар.
function planParts(trees, rects) {
  const parts = [];
  const walls = [];
  rects.forEach((rect, part) => {
    const out = layoutTree(trees[part], rect);
    for (const wall of out.walls) walls.push({ ...wall, part });
    for (const room of out.rooms) {
      parts.push({ rect: room.rect, area: area(room.rect), center: center(room.rect), key: room.key, part, path: room.path });
    }
  });
  return { parts, walls };
}

// Қабаттың өз жоспары бар ма: ағаштардың саны тікбұрыштардың санымен бірдей болуы керек
// (жоспардың пішіні өзгерсе, ескі жоспар сыймайды да, қабат автоматты бөлінеді).
function ownTrees(params, level, count) {
  const trees = parsePlans(params.plans ?? '')?.get(level);
  return trees && trees.length === count ? trees : null;
}

// Бөлік жалғанған үйде: үйдің өз бөліктерінің ағаштары ретімен, жалғанған бөліктікі — атымен
// (floorplan.js). Жазылмаған бөліктің ағашы — null (ол автоматты бөлінеді).
function ownLevelTrees(params, level, rects) {
  const floor = parsePlans(params.plans ?? '')?.get(level);
  const count = rects.filter((rect) => rect.role !== 'annex').length;
  return floor && floor.length === count ? treesOf(floor, rects) : null;
}

// Автоматты бөлудің ағашы: негізгі блок бөлмелерге бөлінеді, қанат пен жалғанған бөлік — бір бөлме.
function autoTreeOf(rect, count, level) {
  if (rect.role === 'main') return autoTree(rect, count);
  return { key: rect.role === 'annex' ? annexKey(level) : null };
}

// Бөлік жалғанған үйдің бір қабаты: бөлмелер, аралық қабырғалар, ағаштар.
// Автоматты бөлінсе, үйдің өз бөліктерінің бөлмелері бұрынғыдай аталады (жалғанған бөлік оларға әсер етпейді).
function annexLevel(params, house, level, doorAt) {
  const count = params.roomCount ?? DEFAULTS.roomCount;
  const { rects, walls: fillers } = levelInteriors(house, level);
  const own = ownLevelTrees(params, level, rects);
  let trees = rects.map((rect, i) => own?.[i] ?? autoTreeOf(rect, count, level));
  const { parts, walls } = planParts(trees, rects);
  let rooms;
  if (own) {
    rooms = parts;
  } else {
    const inBase = (room) => rects[room.part].role !== 'annex';
    const named = pickNames(parts.filter(inBase), level, level === 1 ? doorAt : null);
    for (const room of named) {
      trees = trees.map((tree, part) => (part === room.part ? setRoomKey(tree, room.path, room.key) : tree));
    }
    rooms = [...named, ...parts.filter((room) => !inBase(room))];
  }
  return { rects, trees, own: Boolean(own), rooms: numberRooms(rooms), walls: [...fillers, ...walls] };
}

// Қабаттың қазіргі жоспары ағаш түрінде: қолмен өзгерткен болса — сол, болмаса — автоматты бөлудің ағашы
// (бөлмелердің аттарымен). Жоспар терезесі өзгертуді осыдан бастайды.
// Нәтиже: { trees, rects, own } — own: қабаттың өз жоспары бар ма.
export function floorTrees(params, house = buildHouse(params), level = 1, layout = null) {
  if (house.plan.levels) {
    const door = level === 1 ? (layout ?? layoutOpenings(params, house)).door : null;
    const { trees, rects, own } = annexLevel(params, house, level, door ? [door.center[0], door.center[2]] : null);
    return { trees, rects, own };
  }
  const { rects } = interiorRects(house);
  const own = ownTrees(params, level, rects.length);
  if (own) return { trees: own, rects, own: true };
  const count = params.roomCount ?? DEFAULTS.roomCount;
  const door = level === 1 ? (layout ?? layoutOpenings(params, house)).door : null;
  let trees = rects.map((rect) => (rect.role === 'main' ? autoTree(rect, count) : { key: null }));
  const { parts } = planParts(trees, rects);
  const named = nameRooms(parts, level, door ? [door.center[0], door.center[2]] : null);
  for (const room of named) {
    trees = trees.map((tree, part) => (part === room.part ? setRoomKey(tree, room.path, room.key) : tree));
  }
  return { trees, rects, own: false };
}

// Барлық қабаттардың ішкі жоспары.
// floors — әр қабат: level (1-ден бастап), floor (еденнің биіктігі), ceiling (төбесі),
//          rooms (аты, ауданы, ортасы), walls (аралық қабырғалар);
// inner  — сыртқы қабырғаның ішкі сызығы (қуыс қабырға салу үшін керек);
// netArea — барлық бөлмелердің таза ауданы.
// rooms = 'none' болса, null қайтарады: үй бұрынғыдай тұтас дене болып салынады.
export function layoutRooms(params, house = buildHouse(params), layout = null) {
  if ((params.rooms ?? 'none') === 'none') return null;
  const count = params.roomCount ?? DEFAULTS.roomCount;
  const base = house.base ?? 0;
  const { rects, walls: junctions } = interiorRects(house);
  const door = (layout ?? layoutOpenings(params, house)).door;
  const doorAt = door ? [door.center[0], door.center[2]] : null;

  // Автоматты бөлу әр қабатта бірдей: бір рет есептейміз.
  const auto = planParts(
    rects.map((rect) => (rect.role === 'main' ? autoTree(rect, count) : { key: null })),
    rects,
  );

  const floors = [];
  if (house.plan.levels) {
    for (let level = 1; level <= house.floors; level += 1) {
      const { rooms, walls, own } = annexLevel(params, house, level, doorAt);
      floors.push({
        level,
        floor: base + (level - 1) * house.floorHeight,
        ceiling: base + level * house.floorHeight - FLOOR_SLAB,
        rooms,
        walls,
        own,
        outline: outlineAt(house.plan, level),
      });
    }
    return {
      floors,
      slab: FLOOR_SLAB,
      thickness: WALL_OUT,
      netArea: round2(floors.reduce((sum, floor) => sum + floor.rooms.reduce((a, room) => a + room.area, 0), 0)),
    };
  }
  for (let level = 1; level <= house.floors; level += 1) {
    const trees = ownTrees(params, level, rects.length);
    const { parts, walls } = trees ? planParts(trees, rects) : auto;
    floors.push({
      level,
      floor: base + (level - 1) * house.floorHeight,
      ceiling: base + level * house.floorHeight - FLOOR_SLAB,
      rooms: trees ? numberRooms(parts) : nameRooms(parts, level, level === 1 ? doorAt : null),
      walls: [...junctions, ...walls],
      own: Boolean(trees), // қабаттың өз жоспары бар ма (қолмен өзгертілген бе)
      outline: house.plan.outline, // қабаттың сыртқы сызығы
    });
  }

  return {
    floors,
    slab: FLOOR_SLAB,
    thickness: WALL_OUT,
    netArea: round2(floors.reduce((sum, floor) => sum + floor.rooms.reduce((a, room) => a + room.area, 0), 0)),
  };
}
