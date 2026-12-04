// 2D сызба: қасбеттер (фасад) және әр қабаттың жоспары.
//
// Әр парақ (sheet) — метрмен берілген элементтер тізімі. Координата: x оңға, y жоғары.
// Элементтер:
//   { kind: 'poly', points: [[x, y], ...], closed, style }
//   { kind: 'line', from: [x, y], to: [x, y], style }
//   { kind: 'text', at: [x, y], label | text, anchor, size }
//   { kind: 'dim', axis: 'x' | 'y', from, to, at, side, value } — өлшем сызығы
// style: 'wall' (қалың), 'thin' (жұқа), 'roof', 'opening', 'hidden' (нүктелі).
// label — { key, vars } түріндегі аударылатын мәтін; text — дайын мәтін.
//
// Бұл файл 3D кітапханасын да, SVG-ді де білмейді: svg.js осы сипаттамадан сурет жасайды.

import { DEFAULTS, FLAT_ROOF_THICKNESS, ROOF_THICKNESS, round2, toRadians } from './params.js';
import { offsetOutline, outlineBounds } from './plan.js';
import { outlineAt } from './annex.js';
import { PARAPET_HEIGHT, domeParts, hasDome, hasParapet } from './buildings.js';
import { buildHouse } from './building.js';
import { facadesAt, layoutOpenings } from './openings.js';
import { layoutRooms } from './rooms.js';
import { estimate } from './estimate.js';

const WALLS = Object.freeze(['front', 'back', 'left', 'right']);

const poly = (points, style, closed = true) => ({ kind: 'poly', points, style, closed });
const line = (from, to, style = 'thin') => ({ kind: 'line', from, to, style });
const rect = (x0, y0, x1, y1, style) =>
  poly(
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    style,
  );

// Парақтағы бүкіл суреттің шекарасы (өлшем сызықтарынсыз).
function itemBounds(items) {
  const points = items.flatMap((item) => {
    if (item.kind === 'poly') return item.points;
    if (item.kind === 'line') return [item.from, item.to];
    if (item.kind === 'text') return [item.at];
    return [];
  });
  return {
    x0: Math.min(...points.map((point) => point[0])),
    x1: Math.max(...points.map((point) => point[0])),
    y0: Math.min(...points.map((point) => point[1])),
    y1: Math.max(...points.map((point) => point[1])),
  };
}

// Қабырғаның бойындағы координата: нүктенің u бағытындағы орны.
const along = (point, u) => point[0] * u[0] + point[1] * u[1];

// Бір жақтың барлық бөліктерінің қабырға бойындағы шегі.
function sideRange(segments, u) {
  const values = segments.flatMap((segment) => [along(segment.start, u), along(segment.end, u)]);
  return { from: Math.min(...values), to: Math.max(...values) };
}

// Бір блоктың шатырының осы жақтан көрінетін сұлбасы.
// Жотасы көлденең тұрса — үшбұрыш (қалқан), бетпе-бет тұрса — тікбұрыш (еңіс).
// Төрт еңісті шатыр: жотаны көретін жақтан — трапеция, екінші жағынан — үшбұрыш.
// u — қасбеттің көлденең бағыты; блоктың шеттері сол бағытқа түсіріледі.
function roofShape(params, house, side, block, u) {
  const o = params.roofOverhang ?? 0;
  const wallTop = (house.base ?? 0) + house.size.height;
  const type = params.roofType ?? 'flat';
  const bl = block.x1 - block.x0; // блоктың ұзындығы (X)
  const bw = block.z1 - block.z0; // блоктың ені (Z)
  const corners = [
    [block.x0, block.z0],
    [block.x1, block.z0],
    [block.x1, block.z1],
    [block.x0, block.z1],
  ].map((point) => along(point, u));
  const from = Math.min(...corners) - o;
  const to = Math.max(...corners) + o;
  const center = (from + to) / 2;
  const sideways = side === 'left' || side === 'right';

  if (type === 'flat') {
    return [rect(from, wallTop, to, wallTop + FLAT_ROOF_THICKNESS, 'roof')];
  }

  const tan = Math.tan(toRadians(params.roofPitch ?? DEFAULTS.roofPitch));
  const eave = wallTop - o * tan;
  // Жотаның бағыты: негізгі блокта пайдаланушы таңдайды, қанаттың жотасы алға қарай (Z) жатады.
  // Төрт еңісті шатырдың жотасы әрдайым ұзын жағы бойымен жатады.
  const alongX = type === 'hip' ? bl >= bw : block.role === 'main' ? (params.ridge ?? DEFAULTS.ridge) !== 'width' : false;
  const span = alongX ? bw : bl; // жотаға перпендикуляр өлшем
  const rise = (span / 2) * tan;
  const faceOn = alongX ? !sideways : sideways; // еңіс бетпе-бет көріне ме

  if (type === 'gable') {
    const thick = ROOF_THICKNESS / Math.cos(toRadians(params.roofPitch ?? DEFAULTS.roofPitch));
    const top = wallTop + rise + thick;
    if (faceOn) {
      return [
        rect(from, eave, to, top, 'roof'),
        line([from, eave + thick], [to, eave + thick], 'thin'), // шығыңқының шеті
      ];
    }
    return [
      poly(
        [
          [from, eave],
          [to, eave],
          [to, eave + thick],
          [center, top],
          [from, eave + thick],
        ],
        'roof',
      ),
    ];
  }

  // Төрт еңісті шатыр.
  const top = wallTop + rise;
  const ridgeHalf = Math.abs(bl - bw) / 2;
  if (faceOn && ridgeHalf > 0.01) {
    return [
      poly(
        [
          [from, eave],
          [to, eave],
          [center + ridgeHalf, top],
          [center - ridgeHalf, top],
        ],
        'roof',
      ),
    ];
  }
  return [
    poly(
      [
        [from, eave],
        [to, eave],
        [center, top],
      ],
      'roof',
    ),
  ];
}

// Нүктелердің дөңес қабығы (сағат тіліне қарсы): шатырдың қасбеттен көрінетін сұлбасы.
function hull(points) {
  const list = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (list.length < 3) return list;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const point of list) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), point) <= 1e-12) lower.pop();
    lower.push(point);
  }
  const upper = [];
  for (const point of [...list].reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), point) <= 1e-12) upper.pop();
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

// Шатыр бөлігінің бұрыштары [x, y, z] (roof.js-тегі сипаттамадан, scene.js сияқты орнына қойылған).
function roofCorners(part) {
  if (part.kind === 'slab') {
    return part.outline.flatMap(([x, z]) => [
      [x, part.bottom, z],
      [x, part.bottom + part.thickness, z],
    ]);
  }
  const { roof, center: [cx, cz] } = part;
  if (roof.positions) {
    const points = [];
    for (let i = 0; i < roof.positions.length; i += 3) points.push([cx + roof.positions[i], roof.positions[i + 1], cz + roof.positions[i + 2]]);
    return points;
  }
  const { slab, axis } = roof;
  return slab.profile.flatMap(([s, y]) =>
    [slab.from, slab.to].map((t) => (axis === 'x' ? [cx + t, y, cz - s] : [cx + s, y, cz + t])),
  );
}

// Бір жақтың қасбеті.
// Жазық шатырдың парапеті, мешіттің күмбезі мен мұнарасы — қасбеттен қарағандағы сұлбасы.
// Үйге бөлік жалғанса, әр қабаттың қабырғасы өз сызығымен, аласа бөліктің шатыры өз биіктігінде салынады.
// Күмбез доға болғандықтан, сынық сызықпен (16 нүкте) салынады.
function crownShape(params, house, side, from, to, wallTop) {
  const items = [];
  const kind = params.building;

  if (hasParapet(kind) && params.roofType === 'flat') {
    items.push(rect(from, house.top, to, house.top + PARAPET_HEIGHT, 'wall'));
  }
  if (!hasDome(kind)) return items;

  const { dome, minaret } = domeParts(params, wallTop);
  const middle = (from + to) / 2;

  // Барабан мен күмбез ғимараттың ортасында тұр.
  items.push(rect(middle - dome.radius * 1.06, wallTop, middle + dome.radius * 1.06, dome.bottom, 'wall'));
  const arc = [];
  for (let i = 0; i <= 16; i += 1) {
    const angle = Math.PI - (i / 16) * Math.PI;
    arc.push([middle + Math.cos(angle) * dome.radius, dome.bottom + Math.sin(angle) * dome.radius]);
  }
  items.push(poly(arc, 'roof', false));
  items.push(line([arc[0][0], dome.bottom], [arc.at(-1)[0], dome.bottom], 'thin'));

  // Мұнара: сол жақ шетте (жоспарда ғимараттың алдыңғы сол бұрышында тұр).
  // Алдыңғы және артқы қасбетте ол сол жақта, бүйірден қарағанда — алдыңғы шетте көрінеді.
  const at = side === 'right' ? to - minaret.size : from + minaret.size;
  const half = minaret.size / 2;
  items.push(rect(at - half, 0, at + half, minaret.top, 'wall'));
  items.push(
    poly(
      [
        [at - half * 1.5, minaret.top],
        [at, minaret.top + minaret.cap],
        [at + half * 1.5, minaret.top],
      ],
      'roof',
    ),
  );
  return items;
}

export function facadeSheet(params, house, layout, side) {
  const annexed = Boolean(house.plan.levels);
  const levelSides = [];
  for (let level = 1; level <= house.floors; level += 1) levelSides.push(facadesAt(house, level)[side]);
  const segments = levelSides.flat();
  if (!segments.length) return null;
  const u = segments[0].u;
  const { from, to } = sideRange(segments, u);
  const base = house.base ?? 0;
  const wallTop = base + house.size.height;
  const items = [];

  // Қабырғалар: әр бөлік жеке тікбұрыш (Г, Т, П пішінде олар бірнешеу).
  // Бөлік жалғанса: әр қабаттың бөлігі, бір-бірінің үстіндегі бірдей бөліктер бір тікбұрышқа біріктіріледі.
  const spans = [];
  levelSides.forEach((list, i) => {
    for (const segment of annexed || i === 0 ? list : []) {
      const a = Math.min(along(segment.start, u), along(segment.end, u));
      const b = Math.max(along(segment.start, u), along(segment.end, u));
      const y0 = annexed ? base + i * house.floorHeight : 0;
      const y1 = annexed ? base + (i + 1) * house.floorHeight : wallTop;
      const below = spans.find((one) => Math.abs(one.a - a) < 1e-6 && Math.abs(one.b - b) < 1e-6 && Math.abs(one.y1 - y0) < 1e-6);
      if (below) below.y1 = y1;
      else spans.push({ a, b, y0: annexed && i === 0 ? 0 : y0, y1 });
    }
  });
  for (const { a, b, y0, y1 } of spans) items.push(rect(a, y0, b, y1, 'wall'));
  // Цоколь және қабаттардың сызығы.
  if (base > 0.005) items.push(line([from, base], [to, base], 'thin'));
  for (let level = 1; level < house.floors; level += 1) {
    items.push(line([from, base + level * house.floorHeight], [to, base + level * house.floorHeight], 'hidden'));
  }
  // Шатыр: әр блоктың шатыры жеке салынады (Г, Т, П пішінде қанаттың шатыры да көрінеді).
  // Жалғанған бөліктің шатыры (не жазық тақталар) — 3D-дегі пішінінің қасбеттен көрінетін сұлбасы.
  // Бөлік жалғанған үйде жазық және төрт еңісті шатыр толығымен roofs.parts-тан салынады.
  const ownRoof = !annexed || (params.roofType ?? 'flat') === 'gable';
  if (ownRoof) for (const block of house.plan.blocks) items.push(...roofShape(params, house, side, block, u));
  for (const part of house.roofs.parts) {
    if (!annexed) continue;
    // Ортақ төрт еңісті шатыр: әр блоктың сұлбасы (біріктірілгенде бүкіл шатырдың сұлбасы шығады).
    const pieces = part.kind === 'hips' ? part.blocks.map((block) => ({ ...block, kind: 'roof' })) : [part];
    if (part.kind !== 'hips' && part.kind !== 'slab' && part.role !== 'annex') continue;
    for (const piece of pieces) items.push(poly(hull(roofCorners(piece).map(([x, y, z]) => [along([x, z], u), y])), 'roof'));
  }

  // Терезе мен есік: осы жақтағы ойықтар.
  for (const opening of layout.openings) {
    if (opening.wall !== side) continue;
    const segment = levelSides[(opening.floor ?? 1) - 1][opening.segment];
    const at = along(segment.center, u) + opening.u;
    items.push(rect(at - opening.width / 2, opening.bottom, at + opening.width / 2, opening.bottom + opening.height, 'opening'));
  }

  // Парапет, күмбез бен мұнара: қасбетте де көрінуі керек.
  items.push(...crownShape(params, house, side, from, to, wallTop));

  // Өлшемдер: ені (астында), биіктік тізбегі (сол жақта).
  items.push({ kind: 'dim', axis: 'x', from, to, at: 0, side: -1, value: round2(to - from) });
  const levels = base > 0.005 ? [0, base, wallTop, house.top] : [0, wallTop, house.top];
  for (let i = 0; i < levels.length - 1; i += 1) {
    items.push({ kind: 'dim', axis: 'y', from: levels[i], to: levels[i + 1], at: from, side: -1, value: round2(levels[i + 1] - levels[i]) });
  }

  return {
    id: `facade-${side}`,
    label: { key: 'sheetFacade', vars: {} },
    side,
    bounds: itemBounds(items),
    items,
  };
}

// Бір қабаттың жоспары. Қабырғалар, аралық қабырғалар, ойықтар, бөлме аттары мен аудандары.
// Жоспарда y осі — үйдің Z осі (алды жоғарыда).
export function planSheet(params, house, layout, rooms, level) {
  const outline = outlineAt(house.plan, level);
  const bounds = house.plan.levels ? outlineBounds(outline) : house.plan.bounds;
  const items = [];
  const flip = (point) => [point[0], point[1]]; // жоспарда z осі жоғары қарай бағытталған

  items.push(poly(outline.map(flip), 'wall'));
  const floor = rooms?.floors.find((item) => item.level === level);
  if (rooms) {
    // Қабырғаның ішкі сызығы және аралық қабырғалар.
    items.push(poly(offsetOutline(outline, -rooms.thickness).map(flip), 'wall'));
    for (const wall of floor?.walls ?? []) items.push(rect(wall.x0, wall.z0, wall.x1, wall.z1, 'wall'));
    for (const room of floor?.rooms ?? []) {
      items.push({
        kind: 'text',
        at: room.center,
        label: { key: room.key, vars: {} },
        index: room.index,
        area: room.area,
        anchor: 'middle',
        size: 'room',
      });
    }
  }

  // Ойықтар: қабырғаның бойындағы ақ үзік.
  const sides = facadesAt(house, level);
  for (const opening of layout.openings) {
    if (opening.floor !== level) continue;
    const segment = sides[opening.wall][opening.segment];
    const [cx, cz] = segment.center;
    const [ux, uz] = segment.u;
    const [nx, nz] = segment.normal;
    const x = cx + ux * opening.u;
    const z = cz + uz * opening.u;
    const half = opening.width / 2;
    // Ойық қабырғаның қалыңдығы бойынша: ішкі бетінен сыртқы бетіне дейін.
    const inner = -(rooms?.thickness ?? 0.3);
    const outer = 0.02;
    items.push(
      poly(
        [
          [x + ux * half + nx * inner, z + uz * half + nz * inner],
          [x - ux * half + nx * inner, z - uz * half + nz * inner],
          [x - ux * half + nx * outer, z - uz * half + nz * outer],
          [x + ux * half + nx * outer, z + uz * half + nz * outer],
        ],
        opening.kind === 'window' ? 'opening' : 'door',
      ),
    );
  }

  // Өлшемдер: ұзындығы (астында) және ені (сол жақта).
  items.push({ kind: 'dim', axis: 'x', from: bounds.x0, to: bounds.x1, at: bounds.z0, side: -1, value: round2(bounds.x1 - bounds.x0) });
  items.push({ kind: 'dim', axis: 'y', from: bounds.z0, to: bounds.z1, at: bounds.x0, side: -1, value: round2(bounds.z1 - bounds.z0) });

  return {
    id: `plan-${level}`,
    label: { key: 'sheetPlan', vars: { n: level } },
    level,
    bounds: itemBounds(items),
    items,
  };
}

// Материал есебінің парағы. Мұндағы координаталар бірден парақтың миллиметрімен беріледі
// (масштабталмайды): paperUnits: true деген белгі соны білдіреді.
export function estimateSheet(params, house = buildHouse(params)) {
  const { groups } = estimate(params, house);
  const items = [];
  const top = 26; // бірінші жолдың биіктігі
  const bottom = 176; // штампқа дейін
  const columns = [
    { x: 16, width: 128 },
    { x: 152, width: 128 },
  ];
  const step = 6;
  let column = 0;
  let y = top;

  const place = (height) => {
    if (y + height > bottom && column + 1 < columns.length) {
      column += 1;
      y = top;
    }
    const at = { ...columns[column], y };
    y += height;
    return at;
  };

  items.push({ kind: 'text', at: [columns[0].x, 18], label: { key: 'sheetEstimate', vars: {} }, anchor: 'start', size: 'title' });

  for (const group of groups) {
    const head = place(step + 2);
    items.push({ kind: 'text', at: [head.x, head.y], label: { key: group.key, vars: {} }, anchor: 'start', size: 'group' });
    items.push({ kind: 'line', from: [head.x, head.y + 1.6], to: [head.x + head.width, head.y + 1.6], style: 'thin' });
    for (const row of group.rows) {
      const at = place(step);
      items.push({ kind: 'text', at: [at.x, at.y], label: { key: row.key, vars: {} }, anchor: 'start', size: 'row' });
      if (row.note) {
        items.push({
          kind: 'text',
          at: [at.x + at.width - 34, at.y],
          label: row.note.key ? { key: row.note.key, vars: {} } : undefined,
          value: row.note.key ? undefined : row.note.value,
          unit: row.note.unit,
          anchor: 'end',
          size: 'note',
        });
      }
      items.push({
        kind: 'text',
        at: [at.x + at.width, at.y],
        value: row.value,
        unit: row.unit,
        anchor: 'end',
        size: 'row',
      });
    }
  }

  // Есептің негізі парақтың астында жазылады.
  items.push({
    kind: 'text',
    at: [columns[0].x, bottom + 4],
    label: { key: 'estimateNote', vars: {} },
    anchor: 'start',
    size: 'note',
  });

  return {
    id: 'estimate',
    label: { key: 'sheetEstimate', vars: {} },
    paperUnits: true,
    bounds: { x0: 0, x1: 297, y0: 0, y1: 210 },
    items,
  };
}

// Барлық парақтар: төрт қасбет, әр қабаттың жоспары және материал есебі.
export function sheets(params, house = buildHouse(params)) {
  const layout = layoutOpenings(params, house);
  const rooms = layoutRooms(params, house, layout);
  const list = [];
  for (const side of WALLS) {
    const sheet = facadeSheet(params, house, layout, side);
    if (sheet) list.push(sheet);
  }
  for (let level = 1; level <= house.floors; level += 1) list.push(planSheet(params, house, layout, rooms, level));
  list.push(estimateSheet(params, house));
  return list;
}
