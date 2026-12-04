// Терезелер, есік және балконның орны: сыртқы қабырғаларға орналастыру.

import {
  BALCONY_DOOR,
  DEFAULTS,
  DOOR_HEADROOM,
  LINTEL,
  OPENING_GAP,
  PANEL_DEPTH,
  PANEL_EMBED,
  WALLS,
  balconyFloors,
  clamp,
  floor2,
  round2,
} from './params.js';
import { facades } from './plan.js';
import { buildHouse } from './building.js';
import { outlineAt } from './annex.js';

// Қабаттың сыртқы қабырғалары жақтары бойынша. Үйге бөлік жалғанса, әр қабаттың өз сызығы бар;
// жалғанбаса, бәрі бірдей. Ойықтың segment нөмірі өз қабатының (opening.floor) тізіміндегі нөмір.
export const facadesAt = (house, level = 1) => facades(outlineAt(house.plan, level));

// Бір қабаттың қабырға бөлігіндегі нүкте басқа қабаттың қай бөлігіне түседі: сол жақта, сол сызықта,
// ені width-тің бәрі сыятын бөлік. Нәтиже: { index, u } немесе null.
function sameWall(segment, u, width, segments) {
  const x = segment.center[0] + segment.u[0] * u;
  const z = segment.center[1] + segment.u[1] * u;
  for (let index = 0; index < segments.length; index += 1) {
    const other = segments[index];
    const off = (x - other.center[0]) * other.normal[0] + (z - other.center[1]) * other.normal[1];
    const at = (x - other.center[0]) * other.u[0] + (z - other.center[1]) * other.u[1];
    if (Math.abs(off) < 1e-6 && Math.abs(at) + width / 2 <= other.length / 2 + 1e-6) return { index, u: at };
  }
  return null;
}

const WINDOW_PARAMS = Object.freeze({
  front: 'windowsFront',
  back: 'windowsBack',
  left: 'windowsLeft',
  right: 'windowsRight',
});

// Тікбұрышты үйдің бір қабырғасы: ортасы, ұзындығы, u — сырттан қарағанда оңға қарай бағыт, сыртқы нормаль.
// «Алдыңғы» қабырға (front) — z осінің оң жағы, адам мүсіні тұрған жақ.
export function wallFrame(size, wall) {
  const { length: L, width: W } = size;
  switch (wall) {
    case 'front':
      return { length: L, center: [0, 0, W / 2], u: [1, 0, 0], normal: [0, 0, 1] };
    case 'back':
      return { length: L, center: [0, 0, -W / 2], u: [-1, 0, 0], normal: [0, 0, -1] };
    case 'right':
      return { length: W, center: [L / 2, 0, 0], u: [0, 0, -1], normal: [1, 0, 0] };
    case 'left':
      return { length: W, center: [-L / 2, 0, 0], u: [0, 0, 1], normal: [-1, 0, 0] };
    default:
      throw new Error(`Unknown wall: ${wall}`);
  }
}

// Қабырға бөлігіне жабысқан жұқа тақта (терезе немесе есік).
// u — бөліктің ортасынан ығысу, bottom — жерден биіктігі.
function panel(kind, wall, segment, index, floor, u, bottom, width, height) {
  const [cx, cz] = segment.center;
  const [ux, uz] = segment.u;
  const [nx, nz] = segment.normal;
  const out = PANEL_DEPTH / 2 - PANEL_EMBED;
  const sideways = Math.abs(nx) > 0.5;
  return {
    kind,
    wall,
    segment: index,
    floor,
    u,
    bottom,
    width,
    height,
    center: [cx + ux * u + nx * out, bottom + height / 2, cz + uz * u + nz * out],
    size: sideways ? [PANEL_DEPTH, height, width] : [width, height, PANEL_DEPTH],
  };
}

// Жақтағы ең ұзын қабырға бөлігінің нөмірі.
export function longestSegment(segments) {
  return segments.reduce((best, segment, i) => (segment.length > segments[best].length + 1e-9 ? i : best), 0);
}

// Қабырға бөлігіндегі орын: сол жақта, ортада, оң жақта (бөліктің ширегіне ығысады).
// Ені width элемент бөліктің шетінен кемінде OPENING_GAP қашық тұрады.
function shiftOf(position, segment, width) {
  const shift = { left: -segment.length / 4, center: 0, right: segment.length / 4 }[position] ?? 0;
  const limit = Math.max(0, segment.length / 2 - OPENING_GAP - width / 2);
  return clamp(shift, -limit, limit);
}

// Бір жақтағы терезелерді қабырға бөліктеріне ұзындығына қарай бөледі (ең үлкен қалдық әдісі).
function allocate(requested, segments, width) {
  const fits = segments.map((segment) => Math.floor((segment.length + 1e-9) / (width + OPENING_GAP)));
  const total = segments.reduce((sum, segment) => sum + segment.length, 0);
  const share = segments.map((segment) => (requested * segment.length) / total);
  const counts = share.map((value, i) => Math.min(fits[i], Math.floor(value + 1e-9)));
  let left = requested - counts.reduce((sum, count) => sum + count, 0);
  while (left > 0) {
    let best = -1;
    let bestScore = -Infinity;
    counts.forEach((count, i) => {
      if (count >= fits[i]) return;
      const score = share[i] - count;
      if (score > bestScore + 1e-9) {
        best = i;
        bestScore = score;
      }
    });
    if (best < 0) break;
    counts[best] += 1;
    left -= 1;
  }
  return { counts, fit: fits.reduce((sum, fit) => sum + fit, 0) };
}

// Балконның орны: қай қабырғада, қай қабатта, ені мен тереңдігі. Балкон жоқ болса, null.
// Сыймайтын мәндерді түзетеді және ескерту қосады (warnings тізіміне).
// sidesAt(level) — қабаттың сыртқы қабырғалары (facadesAt).
function placeBalcony(params, house, sidesAt, warnings) {
  const wall = params.balconyWall ?? 'none';
  if (wall === 'none' || !sidesAt(1)[wall]?.length) return null;
  if (house.floors < 2) {
    warnings.push({ topic: 'extras', key: 'warnBalconyFloors', vars: {} });
    return null;
  }
  let floor = params.balconyFloor ?? DEFAULTS.balconyFloor;
  if (floor > house.floors) {
    floor = house.floors;
    warnings.push({ topic: 'extras', key: 'warnBalconyFloor', vars: { floor } });
  }
  const segments = sidesAt(floor)[wall];
  if (!segments.length) return null;
  const index = longestSegment(segments);
  const segment = segments[index];
  let width = params.balconyWidth ?? DEFAULTS.balconyWidth;
  const maxWidth = floor2(segment.length - 2 * OPENING_GAP);
  if (width > maxWidth) {
    width = maxWidth;
    warnings.push({ topic: 'extras', key: 'warnBalconyWidth', vars: { width } });
  }
  return {
    wall,
    segment: index,
    floor,
    u: shiftOf(params.balconyPosition, segment, width),
    width,
    depth: params.balconyDepth ?? DEFAULTS.balconyDepth,
    level: house.base + (floor - 1) * house.floorHeight, // балкон еденінің биіктігі (жерден)
  };
}

// Гараждың орны: үйдің бүйіріндегі ең шеткі қабырғаға жабысады, алдыңғы беті сол қабырғаның
// алдыңғы шетімен бір сызықта (гараж қақпасы алға қарайды). Гараж жоқ болса, null.
// u0…u1 — гараж жабатын аралық қабырға бөлігінің бойымен; rect — жоспардағы тікбұрыш.
function placeGarage(params, sides, warnings) {
  const side = params.garageSide ?? 'none';
  if (side === 'none' || !sides[side]?.length) return null;
  const segments = sides[side];
  const outer = (segment) => (side === 'right' ? segment.center[0] : -segment.center[0]);
  const index = segments.reduce((best, segment, i) => {
    const gain = outer(segment) - outer(segments[best]);
    return gain > 1e-9 || (Math.abs(gain) <= 1e-9 && segment.length > segments[best].length + 1e-9) ? i : best;
  }, 0);
  const segment = segments[index];
  let depth = params.garageDepth ?? DEFAULTS.garageDepth;
  if (depth > segment.length + 1e-9) {
    depth = floor2(segment.length);
    warnings.push({ topic: 'garage', key: 'warnGarageDepth', vars: { depth } });
  }
  const width = params.garageWidth ?? DEFAULTS.garageWidth;
  const [cx, cz] = segment.center;
  const z1 = Math.max(segment.start[1], segment.end[1]);
  const z0 = z1 - depth;
  const uz = segment.u[1]; // бүйір қабырғада u бойымен жүргенде z осылай өзгереді (±1)
  const ends = [(z0 - cz) * uz, (z1 - cz) * uz];
  return {
    side,
    segment: index,
    width,
    depth,
    u0: Math.min(...ends),
    u1: Math.max(...ends),
    uFront: (z1 - cz) * uz, // қақпа тұратын шет (үйдің алдыңғы жағына қарай)
    rect: side === 'right' ? { x0: cx, x1: cx + width, z0, z1 } : { x0: cx - width, x1: cx, z0, z1 },
  };
}

// Терезелер мен есікті сыртқы қабырғаларға орналастырады.
// Сыймайтын мәндерді сыятындай етіп кішірейтеді және ол туралы ескерту (warnings) қайтарады.
// Терезелер қабырға бойымен бірдей қашықтықпен, әр қабатта бірдей тұрады;
// есікпен немесе балкон есігімен қабаттасатын терезе салынбайды.
// Есік пен балкон өз жағындағы ең ұзын қабырға бөлігіне қойылады.
// Барлық биіктік жерден есептеледі: бірінші қабаттың едені цокольдің үстінде (house.base).
export function layoutOpenings(params, house = buildHouse(params)) {
  const { floors, floorHeight } = house;
  const base = house.base ?? 0;
  const known = new Map();
  const sidesAt = (level) => {
    if (!known.has(level)) known.set(level, facadesAt(house, level));
    return known.get(level);
  };
  const sides = sidesAt(1); // кіреберіс пен гараж — бірінші қабатта
  const openings = [];
  const warnings = [];

  let door = null;
  const doorWall = params.doorWall ?? 'none';
  if (doorWall !== 'none' && sides[doorWall].length) {
    const segments = sides[doorWall];
    const index = longestSegment(segments);
    const segment = segments[index];
    let width = params.doorWidth ?? DEFAULTS.doorWidth;
    let height = params.doorHeight ?? DEFAULTS.doorHeight;
    const maxWidth = floor2(segment.length - 2 * OPENING_GAP);
    if (width > maxWidth) {
      width = maxWidth;
      warnings.push({ topic: 'door', key: 'warnDoorWidth', vars: { width } });
    }
    const maxHeight = floor2(floorHeight - DOOR_HEADROOM);
    if (height > maxHeight) {
      height = maxHeight;
      warnings.push({ topic: 'door', key: 'warnDoorHeight', vars: { height } });
    }
    let at = { index, segment, u: shiftOf(params.doorPosition, segment, width) };
    // Үйге бөлік жалғанса, есік үйдің өз қабырғасында қалады (бөлік оны жауып тұрмаса): жаңа бөлме
    // жалғағанда кіреберіс орнынан көшпейді.
    if (house.plan.levels) {
      const own = facades(house.plan.base.outline)[doorWall];
      const main = own[longestSegment(own)];
      const width0 = Math.min(width, floor2(main.length - 2 * OPENING_GAP));
      const found = sameWall(main, shiftOf(params.doorPosition, main, width0), width, segments);
      if (found) at = { index: found.index, segment: segments[found.index], u: found.u };
    }
    door = panel('door', doorWall, at.segment, at.index, 1, at.u, base, width, height);
    openings.push(door);
  }

  // Гараж: оның ішінде қалатын бірінші қабаттың терезелері салынбайды; есік гаражға шығуы мүмкін.
  const garage = placeGarage(params, sides, warnings);
  const underGarage = (wall, index, floor, u, width) =>
    Boolean(garage) &&
    wall === garage.side &&
    index === garage.segment &&
    floor === 1 &&
    u + width / 2 > garage.u0 - OPENING_GAP &&
    u - width / 2 < garage.u1 + OPENING_GAP;
  if (door && underGarage(door.wall, door.segment, 1, door.u, door.width)) door.intoGarage = true;

  // Балкон және оған шығатын әйнекті есік (балконның ортасында).
  // Балкондар «қай қабаттан» «қай қабатқа дейін» аралығындағы әр қабатта бірінің үстінде бірі тұрады
  // (көпқабатты үйдің қасбеті осылай көрінеді).
  // Үйге бөлік жалғанса, жоғарғы қабаттың қабырғасы басқаша болуы мүмкін: балкон қабырғасы сол
  // орында тұрған қабаттарда ғана салынады.
  const balcony = placeBalcony(params, house, sidesAt, warnings);
  const balconies = [];
  if (balcony) {
    const first = sidesAt(balcony.floor)[balcony.wall][balcony.segment];
    const width = Math.min(BALCONY_DOOR.width, round2(balcony.width - 0.2));
    const height = Math.min(BALCONY_DOOR.height, floor2(floorHeight - DOOR_HEADROOM));
    const last = balconyFloors({ ...params, floors }).to;
    for (let floor = balcony.floor; floor <= last; floor += 1) {
      const level = round2(base + (floor - 1) * floorHeight);
      const found = floor === balcony.floor ? { index: balcony.segment, u: balcony.u } : sameWall(first, balcony.u, balcony.width, sidesAt(floor)[balcony.wall]);
      if (!found) continue;
      const item = floor === balcony.floor ? balcony : { ...balcony, floor, level, segment: found.index, u: found.u };
      const segment = sidesAt(floor)[item.wall][item.segment];
      item.door = panel('balconyDoor', item.wall, segment, item.segment, floor, item.u, level, width, height);
      openings.push(item.door);
      balconies.push(item);
    }
  }
  const doors = [door, ...balconies.map((item) => item.door)].filter(Boolean);

  const width = params.windowWidth ?? DEFAULTS.windowWidth;
  const sill = params.windowSill ?? DEFAULTS.windowSill;
  let height = params.windowHeight ?? DEFAULTS.windowHeight;
  const maxHeight = floor2(floorHeight - LINTEL - sill);
  if (height > maxHeight) {
    height = maxHeight;
    warnings.push({
      topic: 'windows',
      key: 'warnWindowHeight',
      vars: { max: round2(floorHeight - LINTEL), height },
    });
  }

  // Терезелер әр қабаттың өз қабырғаларына бөлінеді (бөлік жалғанбаса, бәрі бірдей).
  for (const wall of WALLS) {
    const requested = params[WINDOW_PARAMS[wall]] ?? 0;
    if (!requested) continue;
    let short = null; // ең аз сыйған қабаттағы терезе саны
    for (let floor = 1; floor <= floors; floor += 1) {
      const segments = sidesAt(floor)[wall];
      if (!segments.length) continue;
      const { counts, fit } = allocate(requested, segments, width);
      if (counts.reduce((sum, count) => sum + count, 0) < requested) short = Math.min(short ?? fit, fit);
      segments.forEach((segment, index) => {
        const count = counts[index];
        for (let i = 0; i < count; i += 1) {
          const u = -segment.length / 2 + ((i + 0.5) * segment.length) / count;
          const blocked = doors.some(
            (d) =>
              d.wall === wall &&
              d.segment === index &&
              d.floor === floor &&
              Math.abs(u - d.u) < (width + d.width) / 2 + OPENING_GAP,
          );
          if (blocked || underGarage(wall, index, floor, u, width)) continue;
          openings.push(panel('window', wall, segment, index, floor, u, base + (floor - 1) * floorHeight + sill, width, height));
        }
      });
    }
    if (short !== null) warnings.push({ topic: 'windows', key: 'warnWindowsFit', vars: { wall, max: short } });
  }

  return {
    openings,
    warnings,
    door,
    balcony,
    balconies,
    garage,
    windowCount: openings.filter((opening) => opening.kind === 'window').length,
  };
}
