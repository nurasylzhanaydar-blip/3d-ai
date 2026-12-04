// Үйге жапсарлас бөліктер: кіреберіс (алаң, баспалдақ, шатырша), терраса, балкон және гараж.
//
// Әр бөлік өз қабырғасының жергілікті жүйесінде сипатталады (frame):
//   x — қабырға бойымен, сырттан қарағанда оңға (u); x = 0 — қабырға бөлігінің ортасы;
//   z — қабырғадан сыртқа қарай (нормаль бойымен); z = 0 — қабырғаның беті;
//   y — жерден биіктік.
// Бөлшектер (pieces):
//   box   — қорап: size [x, y, z], center [x, y, z];
//   prism — x бойымен from-нан to-ға дейін созылған дене, көлденең қимасы profile [[z, y], ...].
// material — scene.js-тегі материалдың аты: plinth, deck, post, roof, walls, rail, glass, gate.
// Бұл файл 3D кітапханасын қолданбайды: scene.js осы сипаттамадан геометрия жасайды.

import {
  DEFAULTS,
  GARAGE_WALL,
  LIMITS,
  PANEL_DEPTH,
  PANEL_EMBED,
  RAILING_HEIGHT,
  ROOF_THICKNESS,
  SLAB,
  STEP_RISE,
  STEP_TREAD,
  clamp,
  floor2,
  round2,
  toCm,
  toRadians,
} from './params.js';
import { buildHouse } from './building.js';
import { facadesAt, layoutOpenings, longestSegment } from './openings.js';

export const LANDING_DEPTH = 1.2; // кіреберіс алаңының тереңдігі
export const LANDING_SIDE = 0.5; // алаң есіктен екі жаққа қанша шығады
export const CANOPY_THICKNESS = 0.08; // шатыршаның қалыңдығы
const CANOPY_OVER = 0.15; // шатыршаның алаңнан асатын бөлігі
const CANOPY_RAISE = 0.25; // шатырша есіктің үстінен қаншалықты жоғары
export const POST = 0.12; // тіреу бағанының қимасы
export const TERRACE_ROOF = 0.12; // терраса шатырының қалыңдығы
const TERRACE_ROOF_OVER = 0.15; // терраса шатырының еденнен асатын бөлігі
const TERRACE_SLOPE = 8; // терраса шатырының еңісі, градус (су ағуы үшін)
export const HEADROOM = 2; // шатыр астындағы ең аз биіктік: адам еркін өтеді
export const MIN_DECK = 0.05; // цоколь жоқ болса да, терраса едені жерден сәл биік
const MIN_STEP = 0.1; // одан аласа көтерілуге баспалдақ керек емес
const ROOF_GAP = 0.05; // жапсарлас шатыр мен үйдің шатыры арасындағы ең аз саңылау
const UNDER_BALCONY = 0.2; // бірінші қабаттың шатыршасы қабат төбесінен (балконнан) төмен тұрады
const RAIL = 0.05; // қоршау таяқшасының қимасы
const RAIL_GLASS = 0.02; // қоршау әйнегінің қалыңдығы
const POST_SPACING = 3; // терраса тіреулерінің ең үлкен арасы
const ENTRY_WIDTH = 1.6; // есіксіз террасаның баспалдағының ені
export const MIN_GARAGE_WALL = 2.3; // гараж қабырғасының ең аз биіктігі (қақпа сыюы үшін)
const GARAGE_OVER = 0.2; // гараж шатырының қабырғадан асатын бөлігі
const GARAGE_SLOPE = 8; // біржақты гараж шатырының еңісі, градус
const GATE = Object.freeze({ width: 3.2, height: 2.2, side: 0.2 }); // қақпаның ең үлкен өлшемі және шеттегі орын
const EPS = 1e-9;

const box = (material, size, center) => ({ kind: 'box', material, size, center });

// Қабырға бөлігінің жергілікті жүйесі (жоғарыдағы сипаттаманы қараңыз).
function frameOf(segment) {
  return { origin: segment.center, u: segment.u, normal: segment.normal };
}

// Баспалдақ: height биіктікке көтерілетін сатылар саны (risers) және бір сатының биіктігі.
// Ең жоғарғы саты — алаңның (немесе терраса еденінің) өзі.
export function stairs(height) {
  if (height < MIN_STEP) return { risers: 0, rise: 0 };
  const risers = Math.max(1, Math.round(height / STEP_RISE));
  return { risers, rise: height / risers };
}

// Сатылар: алаңның сыртқы шетінен (z = from) сыртқа қарай түседі. Ортасы x, ені width.
function stepPieces(x, width, from, top) {
  const { risers, rise } = stairs(top);
  const pieces = [];
  for (let i = 1; i < risers; i += 1) {
    const height = top - i * rise;
    pieces.push(box('plinth', [width, height, STEP_TREAD], [x, height / 2, from + (i - 0.5) * STEP_TREAD]));
  }
  return pieces;
}

// Бірінші қабатқа жапсарлас шатыршаның (кіреберіс, терраса) ең жоғарғы нүктесі, жерден.
// Екінші қабаттың балконынан төмен тұрады. Бір қабатты үйде еңісті шатырдың шығыңқысы
// қабырғаның жоғарғы шетінен төмен түседі, сондықтан шатырша оның астында қалады.
export function porchCeiling(params, house) {
  const base = house.base ?? 0;
  let ceiling = house.floorHeight - UNDER_BALCONY;
  if (house.floors === 1 && (params.roofType ?? 'flat') !== 'flat') {
    const tan = Math.tan(toRadians(params.roofPitch ?? DEFAULTS.roofPitch));
    ceiling = Math.min(ceiling, house.floorHeight - (params.roofOverhang ?? 0) * tan - ROOF_GAP);
  }
  return base + ceiling;
}

// Бөлшектің үй координатасындағы шекарасы: жоспарда x0…x1, z0…z1 және биіктікте y0…y1.
export function pieceBounds(frame, piece) {
  let xs;
  let ys;
  let zs;
  if (piece.kind === 'box') {
    const range = (axis) => [piece.center[axis] - piece.size[axis] / 2, piece.center[axis] + piece.size[axis] / 2];
    [xs, ys, zs] = [range(0), range(1), range(2)];
  } else {
    xs = [piece.from, piece.to];
    ys = [Math.min(...piece.profile.map(([, y]) => y)), Math.max(...piece.profile.map(([, y]) => y))];
    zs = [Math.min(...piece.profile.map(([z]) => z)), Math.max(...piece.profile.map(([z]) => z))];
  }
  const corners = [];
  for (const a of xs) {
    for (const b of zs) {
      corners.push([
        frame.origin[0] + frame.u[0] * a + frame.normal[0] * b,
        frame.origin[1] + frame.u[1] * a + frame.normal[1] * b,
      ]);
    }
  }
  return {
    x0: Math.min(...corners.map(([x]) => x)),
    x1: Math.max(...corners.map(([x]) => x)),
    z0: Math.min(...corners.map(([, z]) => z)),
    z1: Math.max(...corners.map(([, z]) => z)),
    y0: ys[0],
    y1: ys[1],
  };
}

// Терраса: қабырға бойындағы еден, баспалдақ, керек болса шатыр мен тіреулер.
// Есік осы қабырға бөлігінде болса, терраса есіктің қарсысына жылжиды және баспалдақ есіктің алдында тұрады.
function terraceItem(params, house, sides, door, garage, ceiling, warnings) {
  const wall = params.terraceWall ?? 'none';
  if (wall === 'none' || !sides[wall]?.length) return null;
  const segments = sides[wall];
  const index = longestSegment(segments);
  const segment = segments[index];

  // Гараж осы қабырғаның бір шетін алып тұрса, террасаға қалған бөлігі ғана береді.
  let lo = -segment.length / 2;
  let hi = segment.length / 2;
  if (garage && garage.side === wall && garage.segment === index) {
    if (garage.u0 <= lo + EPS) lo = garage.u1;
    else hi = garage.u0;
  }
  const room = hi - lo;
  if (room < LIMITS.terraceWidth.min) {
    warnings.push({ topic: 'extras', key: 'warnTerraceGarage', vars: {} });
    return null;
  }

  let width = params.terraceWidth ?? DEFAULTS.terraceWidth;
  if (width > room + EPS) {
    width = floor2(room);
    warnings.push({ topic: 'extras', key: 'warnTerraceWidth', vars: { width } });
  }
  const depth = params.terraceDepth ?? DEFAULTS.terraceDepth;
  const withDoor = Boolean(door && door.wall === wall && door.segment === index && !door.intoGarage);
  const x = withDoor ? clamp(door.u, lo + width / 2, hi - width / 2) : (lo + hi) / 2;
  const deck = Math.max(house.base ?? 0, MIN_DECK);
  const pieces = [box('deck', [width, deck, depth], [x, deck / 2, depth / 2])];

  // Баспалдақ тіреулердің арасына сыяды.
  const stepWidth = Math.min(withDoor ? door.width + 2 * LANDING_SIDE : ENTRY_WIDTH, width - 2 * POST - 0.1);
  const stepRoom = width / 2 - POST - stepWidth / 2;
  const stepX = withDoor ? clamp(door.u, x - stepRoom, x + stepRoom) : x;
  pieces.push(...stepPieces(stepX, stepWidth, depth, deck));

  let covered = (params.terraceCover ?? DEFAULTS.terraceCover) === 'covered';
  if (covered) {
    const reach = depth + TERRACE_ROOF_OVER;
    const spare = ceiling - TERRACE_ROOF - deck - HEADROOM; // шатырды еңкейтуге қалған биіктік
    if (spare < 0) {
      covered = false;
      warnings.push({ topic: 'extras', key: 'warnTerraceRoof', vars: {} });
    } else {
      const drop = Math.min(reach * Math.tan(toRadians(TERRACE_SLOPE)), spare);
      pieces.push({
        kind: 'prism',
        material: 'roof',
        from: x - width / 2 - TERRACE_ROOF_OVER,
        to: x + width / 2 + TERRACE_ROOF_OVER,
        profile: [
          [0, ceiling],
          [reach, ceiling - drop],
          [reach, ceiling - drop - TERRACE_ROOF],
          [0, ceiling - TERRACE_ROOF],
        ],
      });
      // Тіреулер террасаның сыртқы шетінде бірдей қашықтықпен тұрады. Баспалдақтың алдындағы
      // тіреудің орнына баспалдақтың екі жағына бір-бірден тіреу қойылады (өтетін жол ашық).
      const count = Math.max(2, Math.ceil(width / POST_SPACING) + 1);
      const z = depth - POST / 2;
      const height = ceiling - TERRACE_ROOF - (drop * z) / reach - deck;
      const edge = width / 2 - POST / 2;
      const xs = [];
      for (let i = 0; i < count; i += 1) {
        const px = x - edge + (i * 2 * edge) / (count - 1);
        if (Math.abs(px - stepX) < (stepWidth + POST) / 2 - 1e-9) {
          xs.push(stepX - (stepWidth + POST) / 2, stepX + (stepWidth + POST) / 2);
        } else {
          xs.push(px);
        }
      }
      const posts = xs
        .filter((px) => Math.abs(px - x) <= edge + 1e-9)
        .sort((p, q) => p - q)
        .filter((px, i, list) => i === 0 || px - list[i - 1] > 1.5 * POST);
      for (const px of posts) pieces.push(box('post', [POST, height, POST], [px, deck + height / 2, z]));
    }
  }

  return {
    item: { id: 'terrace', wall, segment: index, frame: frameOf(segment), pieces },
    info: {
      wall,
      segment: index,
      x,
      width,
      depth,
      deck,
      covered,
      withDoor,
      area: Math.round((toCm(width) * toCm(depth)) / 100) / 100,
    },
  };
}

// Кіреберіс: есіктің алдындағы алаң мен баспалдақ (цокольдің биіктігіне дейін), керек болса шатырша.
// Есік террасаға шықса, алаң мен баспалдақтың орнына терраса тұрады.
function porchItem(params, sides, door, terrace, inGarage, base, ceiling, warnings) {
  const type = params.porch ?? DEFAULTS.porch;
  if (!door || type === 'none' || inGarage) return null;
  const segment = sides[door.wall][door.segment];
  const onTerrace = Boolean(terrace?.withDoor);
  const floor = onTerrace ? terrace.deck : base; // есіктің алдындағы еденнің биіктігі
  const landingWidth = Math.min(round2(door.width + 2 * LANDING_SIDE), segment.length);
  const landingDepth = onTerrace ? Math.min(LANDING_DEPTH, terrace.depth) : LANDING_DEPTH;
  const x = clamp(door.u, -(segment.length - landingWidth) / 2, (segment.length - landingWidth) / 2);
  const pieces = [];

  if (!onTerrace && stairs(base).risers > 0) {
    pieces.push(box('plinth', [landingWidth, base, landingDepth], [x, base / 2, landingDepth / 2]));
    pieces.push(...stepPieces(x, landingWidth, landingDepth, base));
  }

  let canopy = false;
  if (type === 'canopy' && !(onTerrace && terrace.covered)) {
    const doorTop = door.bottom + door.height;
    const bottom = Math.min(doorTop + CANOPY_RAISE, ceiling - CANOPY_THICKNESS);
    if (bottom < doorTop + 0.02) {
      warnings.push({ topic: 'door', key: 'warnCanopy', vars: {} });
    } else {
      canopy = true;
      const width = Math.min(landingWidth + 2 * CANOPY_OVER, segment.length);
      const cx = clamp(door.u, -(segment.length - width) / 2, (segment.length - width) / 2);
      const depth = landingDepth + CANOPY_OVER;
      pieces.push(box('roof', [width, CANOPY_THICKNESS, depth], [cx, bottom + CANOPY_THICKNESS / 2, depth / 2]));
      const height = bottom - floor;
      for (const side of [-1, 1]) {
        const px = x + side * (landingWidth / 2 - POST / 2);
        pieces.push(box('post', [POST, height, POST], [px, floor + height / 2, landingDepth - POST / 2]));
      }
    }
  }

  const { risers, rise } = stairs(floor);
  return {
    item: pieces.length ? { id: 'porch', wall: door.wall, segment: door.segment, frame: frameOf(segment), pieces } : null,
    info: { type, onTerrace, canopy, risers, rise, width: landingWidth },
  };
}

// Жапсарлас гараж: үйдің бүйіріне жабысқан, едені жерде тұрған қорап.
// Шатыры жазық немесе біржақты (үйден сыртқа қарай еңіс); ең биік нүктесі үйдің бірінші
// қабатының төбесінен (немесе шатыр шығыңқысынан) төмен болуы керек, әйтпесе гараж салынбайды.
// Қақпа алдыңғы жағына, яғни қабырға бөлігінің үйдің алдына қараған шетіне қойылады.
function garageItem(params, sides, garage, ceiling, warnings) {
  if (!garage) return null;
  const { side, u0, u1, uFront, width, depth } = garage;
  const tan = Math.tan(toRadians(GARAGE_SLOPE));

  const flatWall = Math.min(GARAGE_WALL, ceiling - ROOF_THICKNESS);
  if (flatWall < MIN_GARAGE_WALL) {
    warnings.push({ topic: 'garage', key: 'warnGarageHeight', vars: {} });
    return null;
  }
  let shed = (params.garageRoof ?? DEFAULTS.garageRoof) === 'shed';
  let wall = flatWall;
  if (shed) {
    const sloped = Math.min(GARAGE_WALL, ceiling - ROOF_THICKNESS - width * tan);
    if (sloped < MIN_GARAGE_WALL) {
      shed = false;
      warnings.push({ topic: 'garage', key: 'warnGarageRoof', vars: {} });
    } else {
      wall = sloped;
    }
  }
  wall = floor2(wall);

  const center = (u0 + u1) / 2;
  const pieces = [];
  if (shed) {
    // Денесі: сыртқы жағы wall, үйдің жанында шатырдың еңісіне сай биігірек.
    pieces.push({
      kind: 'prism',
      material: 'walls',
      from: u0,
      to: u1,
      profile: [
        [0, 0],
        [width, 0],
        [width, wall],
        [0, wall + width * tan],
      ],
    });
    const yUnder = (z) => wall + (width - z) * tan; // шатырдың астыңғы жазықтығы
    const [zA, zB] = [-0.02, width + GARAGE_OVER];
    pieces.push({
      kind: 'prism',
      material: 'roof',
      from: u0 - GARAGE_OVER,
      to: u1 + GARAGE_OVER,
      profile: [
        [zA, yUnder(zA) + ROOF_THICKNESS],
        [zB, yUnder(zB) + ROOF_THICKNESS],
        [zB, yUnder(zB)],
        [zA, yUnder(zA)],
      ],
    });
  } else {
    pieces.push(box('walls', [depth, wall, width], [center, wall / 2, width / 2]));
    const over = width + GARAGE_OVER + 0.02;
    pieces.push(
      box('roof', [depth + 2 * GARAGE_OVER, ROOF_THICKNESS, over], [center, wall + ROOF_THICKNESS / 2, over / 2 - 0.02]),
    );
  }

  // Қақпа: алдыңғы беттің ортасында.
  const gateWidth = Math.min(GATE.width, floor2(width - 2 * GATE.side));
  const gateHeight = Math.min(GATE.height, floor2(wall - 0.25));
  const out = uFront > center ? 1 : -1;
  pieces.push(
    box(
      'gate',
      [PANEL_DEPTH, gateHeight, gateWidth],
      [uFront + out * (PANEL_DEPTH / 2 - PANEL_EMBED), gateHeight / 2, width / 2],
    ),
  );

  return {
    item: { id: 'garage', wall: side, segment: garage.segment, frame: frameOf(sides[side][garage.segment]), pieces },
    info: {
      side,
      width,
      depth,
      wall,
      roof: shed ? 'shed' : 'flat',
      gate: { width: gateWidth, height: gateHeight },
      area: Math.round((toCm(width) * toCm(depth)) / 100) / 100,
    },
  };
}

// Балкон: еден тақтасы (бөлме еденімен бір деңгейде), бұрыштағы тіректер, таяқшалар және әйнек қоршау.
function balconyItem(balcony, sides) {
  if (!balcony) return null;
  const segment = sides[balcony.wall][balcony.segment];
  const { u: x, width: w, depth: d, level } = balcony;
  const top = level + RAILING_HEIGHT;
  const post = RAILING_HEIGHT - RAIL;
  const glass = RAILING_HEIGHT - 2 * RAIL;
  const pieces = [box('walls', [w, SLAB, d], [x, level - SLAB / 2, d / 2])];
  for (const side of [-1, 1]) {
    const px = x + side * (w / 2 - RAIL / 2);
    pieces.push(
      box('rail', [RAIL, post, RAIL], [px, level + post / 2, d - RAIL / 2]),
      box('rail', [RAIL, RAIL, d - RAIL], [px, top - RAIL / 2, (d - RAIL) / 2]),
      box('glass', [RAIL_GLASS, glass, d - RAIL], [px, level + RAILING_HEIGHT / 2, (d - RAIL) / 2]),
    );
  }
  pieces.push(
    box('rail', [w, RAIL, RAIL], [x, top - RAIL / 2, d - RAIL / 2]),
    box('glass', [w - 2 * RAIL, glass, RAIL_GLASS], [x, level + RAILING_HEIGHT / 2, d - RAIL / 2]),
  );
  return {
    id: 'balcony',
    wall: balcony.wall,
    segment: balcony.segment,
    frame: frameOf(segment),
    pieces,
  };
}

// Барлық жапсарлас бөліктер.
// items     — scene.js салатын бөліктер (әрқайсысында frame мен pieces);
// warnings  — сыймай қалған немесе салынбаған бөліктер туралы ескертулер;
// clear     — бөліктер үйдің шекарасынан әр жаққа қанша шығады (өлшем сызықтары солардан да алыс тұрады);
// footprints — жерде тұрған бөлшектердің шекаралары (адам мүсіні олардың үстінде тұрмайды);
// porch, terrace, balcony — штампқа арналған қысқаша мәлімет.
export function layoutExtras(params, house = buildHouse(params), layout = layoutOpenings(params, house)) {
  const sides = facadesAt(house, 1); // гараж, терраса, кіреберіс — жердегі (бірінші) қабатта
  const base = house.base ?? 0;
  const ceiling = porchCeiling(params, house);
  const warnings = [];
  const items = [];

  const garage = garageItem(params, sides, layout.garage, ceiling, warnings);
  const terrace = terraceItem(params, house, sides, layout.door, garage && layout.garage, ceiling, warnings);
  const inGarage = Boolean(garage && layout.door?.intoGarage);
  const porch = porchItem(params, sides, layout.door, terrace?.info, inGarage, base, ceiling, warnings);
  const balconies = (layout.balconies ?? (layout.balcony ? [layout.balcony] : [])).map((one) =>
    balconyItem(one, facadesAt(house, one.floor)),
  );
  for (const item of [garage?.item, terrace?.item, porch?.item, ...balconies]) if (item) items.push(item);

  const { bounds } = house.plan;
  const clear = { front: 0, back: 0, left: 0, right: 0 };
  const footprints = [];
  for (const item of items) {
    for (const piece of item.pieces) {
      const b = pieceBounds(item.frame, piece);
      clear.front = Math.max(clear.front, b.z1 - bounds.z1);
      clear.back = Math.max(clear.back, bounds.z0 - b.z0);
      clear.right = Math.max(clear.right, b.x1 - bounds.x1);
      clear.left = Math.max(clear.left, bounds.x0 - b.x0);
      if (b.y0 < 0.01) footprints.push(b);
    }
  }

  return {
    items,
    warnings,
    clear,
    footprints,
    porch: porch?.info ?? null,
    terrace: terrace?.info ?? null,
    garage: garage?.info ?? null,
    balcony: layout.balcony
      ? {
          wall: layout.balcony.wall,
          floor: layout.balcony.floor,
          width: layout.balcony.width,
          depth: layout.balcony.depth,
          count: balconies.length,
          lastFloor: (layout.balconies ?? [layout.balcony]).at(-1).floor,
        }
      : null,
  };
}
