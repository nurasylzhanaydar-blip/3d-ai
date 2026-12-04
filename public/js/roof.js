// Шатырдың есебі (3D кітапханасыз). scene.js осы сипаттамадан геометрия жасайды.

import { DEFAULTS, FLAT_ROOF_THICKNESS, ROOF_THICKNESS, toRadians } from './params.js';
import { offsetOutline } from './plan.js';
import { grow, rectsAtLevel, rectsOverlap, regionOutlines } from './annex.js';

const EPS = 1e-6;
const q6 = (value) => Math.round(value * 1e6) / 1e6;

// Тікбұрыштардың бірігуіндегі ең үлкен тікбұрыштар: ешқайсысын ешбір жаққа ұлғайтуға болмайды.
// Бірігудің әр нүктесінде, сол нүктені ортасына алған ең үлкен шаршы осылардың біреуіне сыяды.
export function maximalRects(rects) {
  const xs = [...new Set(rects.flatMap((rect) => [q6(rect.x0), q6(rect.x1)]))].sort((a, b) => a - b);
  const zs = [...new Set(rects.flatMap((rect) => [q6(rect.z0), q6(rect.z1)]))].sort((a, b) => a - b);
  const nx = xs.length - 1;
  const nz = zs.length - 1;
  // Толған ұяшықтардың жиынтық саны: тікбұрыштың толы екенін бірден білу үшін.
  const sum = Array.from({ length: nx + 1 }, () => new Array(nz + 1).fill(0));
  for (let i = 0; i < nx; i += 1) {
    for (let j = 0; j < nz; j += 1) {
      const x = (xs[i] + xs[i + 1]) / 2;
      const z = (zs[j] + zs[j + 1]) / 2;
      const cell = rects.some((rect) => x > rect.x0 && x < rect.x1 && z > rect.z0 && z < rect.z1) ? 1 : 0;
      sum[i + 1][j + 1] = cell + sum[i][j + 1] + sum[i + 1][j] - sum[i][j];
    }
  }
  const full = (i0, i1, j0, j1) =>
    i0 >= 0 && j0 >= 0 && i1 <= nx && j1 <= nz && sum[i1][j1] - sum[i0][j1] - sum[i1][j0] + sum[i0][j0] === (i1 - i0) * (j1 - j0);
  const result = [];
  for (let i0 = 0; i0 < nx; i0 += 1) {
    for (let i1 = i0 + 1; i1 <= nx; i1 += 1) {
      for (let j0 = 0; j0 < nz; j0 += 1) {
        for (let j1 = j0 + 1; j1 <= nz; j1 += 1) {
          if (!full(i0, i1, j0, j1)) break; // жоғары қарай одан әрі де толмайды
          const grows = full(i0 - 1, i1, j0, j1) || full(i0, i1 + 1, j0, j1) || full(i0, i1, j0 - 1, j1) || full(i0, i1, j0, j1 + 1);
          if (!grows) result.push({ x0: xs[i0], x1: xs[i1], z0: zs[j0], z1: zs[j1] });
        }
      }
    }
  }
  return result;
}

// Бірнеше бөліктің ортақ төрт еңісті шатыры. Жоспар қандай болса да (Г, Т, П, жалғанған бөліктер),
// шатыр сыртқы сызықтан бірдей еңіспен көтеріледі: әр нүктенің биіктігі — шетке дейінгі қашықтыққа сай.
// Мұндай шатыр ең үлкен тікбұрыштардың әрқайсысының төрт еңісті шатырынан құралады: әр жерде ең биігі
// көрінеді, сондықтан ішкі бұрыштарда дұрыс «ендова» шығады, бөлек шатырлар бір-біріне кіріп кетпейді.
// lines — шатырдың нақты қырлары (жота, қабырға, ендова, шеті): тек сол жерде сызық сызылады.
export function mergedHips(rects, height, { pitch = DEFAULTS.roofPitch, overhang = 0 } = {}) {
  const tan = Math.tan(toRadians(pitch));
  const eave = height - overhang * tan;
  const blocks = maximalRects(rects).map((rect) => ({
    rect,
    grown: grow(rect, overhang),
    center: [(rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2],
    roof: buildRoof({ length: rect.x1 - rect.x0, width: rect.z1 - rect.z0, height }, { type: 'hip', pitch, overhang }),
  }));
  // Шатырдың беті нүктеде (жоспардан тыс болса, null).
  const surface = (x, z) => {
    let best = null;
    for (const { grown: g } of blocks) {
      if (x < g.x0 - EPS || x > g.x1 + EPS || z < g.z0 - EPS || z > g.z1 + EPS) continue;
      const value = eave + tan * Math.max(0, Math.min(x - g.x0, g.x1 - x, z - g.z0, g.z1 - z));
      if (best === null || value > best) best = value;
    }
    return best;
  };
  // Кесіндінің шатырдағы қыр болып тұрған бөліктері: беттің үстінде жатыр және екі жағында еңіс өзгереді.
  const STEP = 0.05;
  const DELTA = 0.02;
  const lines = [];
  const keep = ([ax, az], [bx, bz], lift = null) => {
    const length = Math.hypot(bx - ax, bz - az);
    if (length < EPS) return;
    const count = Math.max(2, Math.ceil(length / STEP));
    const [nx, nz] = [-(bz - az) / length, (bx - ax) / length];
    let start = null;
    const flush = (end) => {
      if (start === null) return;
      const at = (t) => [ax + (bx - ax) * t, az + (bz - az) * t];
      const [x0, z0] = at(start);
      const [x1, z1] = at(end);
      const y0 = lift ?? surface(x0, z0);
      const y1 = lift ?? surface(x1, z1);
      if (y0 !== null && y1 !== null && end - start > EPS) lines.push([x0, y0, z0, x1, y1, z1]);
      start = null;
    };
    // Сызық түзу болуы керек: кесіндінің бойында биіктіктің өсуі өзгерсе (мысалы, ендова жотаға жетіп,
    // одан әрі қабырға болып түссе), сол жерден жаңа кесінді басталады.
    let last = null;
    let rise = null;
    for (let k = 0; k < count; k += 1) {
      const t = (k + 0.5) / count;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      let crease;
      const here = lift ?? surface(x, z);
      if (lift !== null) {
        crease = !blocks.some(({ grown: g }) => x > g.x0 + EPS && x < g.x1 - EPS && z > g.z0 + EPS && z < g.z1 - EPS);
      } else {
        const plus = surface(x + nx * DELTA, z + nz * DELTA);
        const minus = surface(x - nx * DELTA, z - nz * DELTA);
        crease = here !== null && (plus === null || minus === null || Math.abs(plus + minus - 2 * here) > 1e-5);
      }
      if (!crease) {
        flush(k / count);
        last = null;
        rise = null;
        continue;
      }
      if (start === null) start = k / count;
      else if (last !== null) {
        const step = here - last;
        if (rise !== null && Math.abs(step - rise) > 1e-6) {
          flush(k / count);
          start = k / count;
          rise = null;
        } else rise = step;
      }
      last = here;
    }
    flush(1);
  };
  for (const { grown: g } of blocks) {
    const half = Math.min(g.x1 - g.x0, g.z1 - g.z0) / 2;
    const alongX = g.x1 - g.x0 >= g.z1 - g.z0;
    const [cx, cz] = [(g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2];
    const ends = alongX
      ? [
          [g.x0 + half, cz],
          [g.x1 - half, cz],
        ]
      : [
          [cx, g.z0 + half],
          [cx, g.z1 - half],
        ];
    keep(ends[0], ends[1]); // жота
    const corners = [
      [g.x0, g.z0],
      [g.x1, g.z0],
      [g.x1, g.z1],
      [g.x0, g.z1],
    ];
    for (const corner of corners) {
      const near = alongX ? (corner[0] < cx ? ends[0] : ends[1]) : corner[1] < cz ? ends[0] : ends[1];
      keep(corner, near); // қабырға (бұрыштан жотаға)
    }
    corners.forEach((corner, i) => keep(corner, corners[(i + 1) % 4], eave)); // шеті
  }
  // Ендова: ішкі бұрыштан 45°-пен ішке қарай (оны бір блоктың қыры көрсетпейді).
  const span = Math.max(...blocks.map(({ grown: g }) => Math.max(g.x1 - g.x0, g.z1 - g.z0)));
  for (const outline of regionOutlines(blocks.map(({ grown }) => grown))) {
    outline.forEach((point, i) => {
      const before = outline[(i - 1 + outline.length) % outline.length];
      const after = outline[(i + 1) % outline.length];
      const turn = (point[0] - before[0]) * (after[1] - point[1]) - (point[1] - before[1]) * (after[0] - point[0]);
      if (turn >= -EPS) return; // дөңес бұрыш
      for (const [dx, dz] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        if (surface(point[0] + dx * 0.01, point[1] + dz * 0.01) === null) continue;
        if (surface(point[0] - dx * 0.01, point[1] - dz * 0.01) !== null) continue;
        keep(point, [point[0] + dx * span, point[1] + dz * span]);
      }
    });
  }
  return {
    kind: 'hips',
    blocks: blocks.map(({ roof, center, rect }) => ({ roof, center, rect })),
    lines,
    top: Math.max(...blocks.map(({ roof }) => roof.top)),
  };
}

export const SHED_RISE = 0.5; // жапсаржай шатырдың (бір еңісті) қабырғаға тірелетін жағының ең көп биіктігі

function triangleArea([a, b, c]) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return Math.hypot(...cross) / 2;
}

// Бір тікбұрышты блоктың шатыры. Блок координат басында (ортасында) тұр деп есептеледі.
// - flat:  қабырғалардың үстіндегі тақта.
// - gable: екі еңісті тақта (profile) және оның астындағы қабырға түсті үшбұрышты аттик.
//          profile — көлденең қима [s, y], мұндағы s жотаға перпендикуляр бағыт;
//          қима from-нан to-ға дейін жота осі (axis) бойымен созылады.
// - hip:   төрт еңісті тұтас көлем, positions — үшбұрыштар тізімі [x, y, z, ...].
// top — шатырдың ең биік нүктесі (жерден).
export function buildRoof(size, options = {}) {
  const { length: L, width: W, height: H } = size;
  const type = options.type ?? 'flat';
  const o = options.overhang ?? 0;

  if (type === 'flat') {
    const t = FLAT_ROOF_THICKNESS;
    return {
      type,
      rise: t,
      top: H + t,
      slab: { size: [L + 2 * o, t, W + 2 * o], position: [0, H + t / 2, 0] },
    };
  }

  const pitch = options.pitch ?? DEFAULTS.roofPitch;
  const tan = Math.tan(toRadians(pitch));
  const eaveY = H - o * tan; // шығыңқы шеттің астыңғы биіктігі

  if (type === 'gable') {
    const alongLength = options.ridge !== 'width';
    const span = alongLength ? W : L; // еңіс бағытындағы өлшем
    const run = alongLength ? L : W; // жота бойындағы өлшем
    const rise = (span / 2) * tan;
    const thick = ROOF_THICKNESS / Math.cos(toRadians(pitch)); // тақтаның тік қалыңдығы
    const edge = span / 2 + o;
    return {
      type,
      axis: alongLength ? 'x' : 'z',
      rise,
      top: H + rise + thick,
      slab: {
        profile: [
          [-edge, eaveY],
          [-edge, eaveY + thick],
          [0, H + rise + thick],
          [edge, eaveY + thick],
          [edge, eaveY],
          [0, H + rise],
        ],
        from: -(run / 2 + o),
        to: run / 2 + o,
      },
      attic: {
        profile: [
          [-span / 2, H],
          [span / 2, H],
          [0, H + rise],
        ],
        from: -run / 2,
        to: run / 2,
      },
    };
  }

  if (type === 'hip') {
    // Жота ұзын қабырға бойымен жатады. Төрт еңістің бәрі бірдей бұрышпен түседі.
    const alongX = L >= W;
    const long = alongX ? L : W;
    const short = alongX ? W : L;
    const rise = (short / 2) * tan;
    const a = long / 2 + o;
    const b = short / 2 + o;
    const r = (long - short) / 2; // жотаның жарты ұзындығы (шаршы үйде 0 — пирамида)
    const ridgeY = H + rise;

    // Жергілікті координатада жота X осі бойымен жатады.
    const e1 = [-a, eaveY, -b];
    const e2 = [a, eaveY, -b];
    const e3 = [a, eaveY, b];
    const e4 = [-a, eaveY, b];
    const r1 = [-r, ridgeY, 0];
    const r2 = [r, ridgeY, 0];
    const triangles = [
      [e4, e3, r2], [e4, r2, r1], // алдыңғы еңіс
      [e2, e1, r1], [e2, r1, r2], // артқы еңіс
      [e3, e2, r2], // оң жақ еңіс
      [e1, e4, r1], // сол жақ еңіс
      [e1, e2, e3], [e1, e3, e4], // асты
    ].filter((triangle) => triangleArea(triangle) > 1e-9);

    // Ені ұзындығынан үлкен болса, көлемді 90° бұрамыз: жота Z осі бойымен жатады.
    const place = alongX ? (point) => point : ([x, y, z]) => [z, y, -x];
    const positions = triangles.flatMap((triangle) => triangle.flatMap((point) => place(point)));
    return { type, rise, top: ridgeY, positions };
  }

  throw new Error(`Unknown roof type: ${type}`);
}

// Жалғанған бөліктің бір еңісті шатыры (жапсаржай): ата-бөліктің қабырғасына тіреліп, сыртқа қарай еңіс.
// Қимасы gable шатырдікіндей сипатталады (профиль мен аттик), сондықтан scene.js оны солай салады.
// Еңіс аласа: қабырғаға тірелетін жағы SHED_RISE-тен аспайды (жоғарғы қабаттың терезесін жаппайды).
export function shedRoof(annex, height, { pitch = DEFAULTS.roofPitch, overhang: o = 0 } = {}) {
  const { rect, side } = annex;
  const sideways = side === 'left' || side === 'right';
  const depth = sideways ? rect.x1 - rect.x0 : rect.z1 - rect.z0; // сыртқа қарай
  const run = sideways ? rect.z1 - rect.z0 : rect.x1 - rect.x0; // қабырға бойымен
  const rise = Math.min(depth * Math.tan(toRadians(pitch)), SHED_RISE);
  const tan = rise / depth;
  const thick = ROOF_THICKNESS / Math.cos(Math.atan(tan));
  // Профильдің s осі: axis = 'z' болса, s — әлемдегі x; axis = 'x' болса, s — әлемдегі −z (scene.js extruded).
  // dir — сыртқа қарай бағыт s бойымен.
  const dir = { right: 1, left: -1, front: -1, back: 1 }[side];
  const at = (s, y) => [dir * s, y];
  const wall = -depth / 2;
  const eave = depth / 2 + o;
  return {
    type: 'gable',
    shed: true,
    axis: sideways ? 'z' : 'x',
    rise,
    top: height + rise + thick,
    slab: {
      profile: [at(wall, height + rise), at(wall, height + rise + thick), at(eave, height - o * tan + thick), at(eave, height - o * tan)],
      from: -(run / 2 + o),
      to: run / 2 + o,
    },
    attic: {
      profile: [at(wall, height), at(depth / 2, height), at(wall, height + rise)],
      from: -run / 2,
      to: run / 2,
    },
  };
}

// Жалғанған бөліктердің шатыры. stack — { base, floorHeight, floors }: бөліктің төбесі қай биіктікте.
// Жазық шатыр: әр қабаттың төбесі — сол қабатта бітетін бөліктердің (шығыңқысымен) аймағы,
//   оның үстінде келесі қабат тұрған жері алынып тасталады.
// Еңісті шатыр: үйдің биіктігіне жететін бөлік — үйдің шатырымен бірдей (қанаттікіндей, ата-бөлігінің
//   ортасына дейін созылып, ішкі бұрыш жасайды); аласа бөлік — жапсаржай (бір еңісті) шатыр.
//   Аласа бөліктің үстінде басқа бөлік тұрса не ата-бөлігі одан биік болмаса — жазық тақта.
function annexRoofs(plan, options, stack) {
  const { type = 'flat', pitch, overhang = 0, ridge = 'length' } = options;
  const { base, floorHeight, floors } = stack;
  const thickness = FLAT_ROOF_THICKNESS;
  const topOf = (level) => base + level * floorHeight;
  const above = (level) => (level < floors ? rectsAtLevel(plan, plan.annexes, level + 1) : []);
  const slabs = (rects, level) =>
    regionOutlines(
      rects.map((rect) => grow(rect, overhang)),
      above(level),
    ).map((outline) => ({ kind: 'slab', outline, bottom: topOf(level), thickness, level }));

  if (type === 'flat') {
    const parts = [];
    for (let level = 1; level <= floors; level += 1) {
      const ending = rectsAtLevel(plan, plan.annexes, level).filter((rect) =>
        rect.role === 'annex' ? plan.annexes.find((one) => one.key === rect.key).to === level : level === floors,
      );
      if (ending.length) parts.push(...slabs(ending, level));
    }
    return parts;
  }

  const parts = [];
  const flat = new Map(); // қабат → жазық тақтамен жабылатын аласа бөліктер
  // Төрт еңісті шатыр: үйдің биіктігіне жететін бөліктердің бәрі бір ортақ шатырмен жабылады.
  if (type === 'hip') parts.push({ ...mergedHips(rectsAtLevel(plan, plan.annexes, floors), topOf(floors), { pitch, overhang }), level: floors });
  for (const annex of plan.annexes) {
    const { rect, side, parentRect } = annex;
    const center = (box) => [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
    if (annex.to === floors && type === 'hip') continue; // ортақ шатырда
    if (annex.to === floors) {
      // Блок ата-бөлігінің ортасына дейін созылады: шатыр ата-бөліктің шатырына кіріп, ішкі бұрыш жасайды.
      const [px, pz] = center(parentRect);
      const block = {
        right: { ...rect, x0: px },
        left: { ...rect, x1: px },
        front: { ...rect, z0: pz },
        back: { ...rect, z1: pz },
      }[side];
      const size = { length: block.x1 - block.x0, width: block.z1 - block.z0, height: topOf(floors) };
      const outward = side === 'left' || side === 'right' ? 'length' : 'width';
      const roof = buildRoof(size, { type, pitch, overhang, ridge: type === 'gable' ? outward : ridge });
      parts.push({ kind: 'roof', role: 'annex', key: annex.key, roof, center: center(block), level: floors });
      continue;
    }
    const upper = rectsAtLevel(plan, plan.annexes, annex.to + 1);
    const leans = upper.some((one) => one.key === annex.parent);
    const covered = upper.some((one) => rectsOverlap(one, rect));
    if (leans && !covered) {
      const roof = shedRoof(annex, topOf(annex.to), { pitch, overhang });
      parts.push({ kind: 'roof', role: 'annex', key: annex.key, roof, center: center(rect), level: annex.to });
    } else {
      flat.set(annex.to, [...(flat.get(annex.to) ?? []), rect]);
    }
  }
  for (const [level, rects] of flat) parts.push(...slabs(rects, level));
  return parts;
}

// Бүкіл жоспардың шатыры.
// Жазық шатыр — жоспардың сыртқы сызығы бойынша бір тақта (шығыңқысымен).
// Еңісті шатыр — әр блокқа бөлек: негізгі блоктың жотасы пайдаланушы таңдаған бағытта,
// қанаттың жотасы қанат бойымен (алға қарай). Шатырлар бір-біріне кіріп, ішкі бұрыш жасайды.
// center — блоктың ортасы [x, z]: scene.js шатырды сол нүктеге жылжытады.
// Үйге бөлік жалғанған болса (annex.js), stack — { base, floorHeight, floors }: әр бөліктің шатыры
// өз биіктігінде салынады (level — шатыр қай қабаттың үстінде).
export function planRoofs(plan, height, { type = 'flat', pitch, overhang = 0, ridge = 'length' } = {}, stack = null) {
  if (plan.annexes?.length && stack) {
    const extra = annexRoofs(plan, { type, pitch, overhang, ridge }, stack);
    const own = type === 'gable' ? planRoofs(plan, height, { type, pitch, overhang, ridge }).parts : [];
    const parts = [...own, ...extra];
    const tops = parts.map((part) => (part.kind === 'slab' ? part.bottom + part.thickness : part.top ?? part.roof.top));
    return { top: Math.max(...tops), parts };
  }
  if (type === 'flat') {
    const thickness = FLAT_ROOF_THICKNESS;
    return {
      top: height + thickness,
      parts: [{ kind: 'slab', outline: offsetOutline(plan.outline, overhang), bottom: height, thickness }],
    };
  }
  const parts = plan.blocks.map((block) => {
    const size = { length: block.x1 - block.x0, width: block.z1 - block.z0, height };
    const roof = buildRoof(size, { type, pitch, overhang, ridge: block.role === 'main' ? ridge : 'width' });
    return {
      kind: 'roof',
      role: block.role,
      roof,
      center: [(block.x0 + block.x1) / 2, (block.z0 + block.z1) / 2],
    };
  });
  return { top: Math.max(...parts.map((part) => part.roof.top)), parts };
}
