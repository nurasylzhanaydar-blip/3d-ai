// Шатырдағы бөлшектер: мансарда терезелері (шатырдың бетінде жатқан немесе шығыңқы) және мұржа.
//
// Бөлшектер (pieces) үйдің өз координатасында беріледі — қабырғаның жергілікті жүйесінде емес:
//   { kind: 'box', material, size: [x, y, z], position: [x, y, z], tilt }
// tilt — X осі бойынша бұрыш (радиан): шатырдың бетінде жататын терезе осылай еңкейеді.
// material — scene.js-тегі материалдың аты: walls, roof, window, chimney.
// Бұл файл 3D кітапханасын қолданбайды: scene.js осы сипаттамадан геометрия жасайды.

import { DEFAULTS, PANEL_DEPTH, PANEL_EMBED, ROOF_THICKNESS, clamp, floor2, round2, toRadians } from './params.js';
import { buildHouse } from './building.js';

export const ATTIC_SILL = 0.6; // терезенің шатырдың шетінен (еңіс бойымен) қашықтығы
export const ATTIC_HEAD = 0.4; // терезенің үстінен жотаға дейінгі ең аз орын (еңіс бойымен)
export const DORMER_CHEEK = 0.15; // шығыңқы терезенің бүйір қабырғасының қалыңдығы
export const DORMER_HEAD = 0.35; // шығыңқының терезеден жоғары және төмен қалатын бөлігі
const DORMER_SLAB = 0.08; // шығыңқының үстіндегі тақтаның қалыңдығы
const DORMER_OVER = 0.1; // сол тақтаның шығыңқыдан асатын бөлігі
const DORMER_SINK = 0.4; // шығыңқының шатырдың ішіне батып тұратын бөлігі
export const CHIMNEY = Object.freeze({ size: 0.5, rise: 0.9, cap: 0.1, capOver: 0.07 });
const GAP = 0.3; // терезелердің арасындағы және қанатқа дейінгі ең аз қашықтық
const EPS = 1e-9;

const box = (material, size, position, tilt = 0) => ({ kind: 'box', material, size, position, tilt });

// Үйдің негізгі блогы (қанаттары жоқ бөлігі).
function mainBlock(house) {
  const block = house.plan.blocks.find((item) => item.role === 'main') ?? house.plan.blocks[0];
  return {
    length: block.x1 - block.x0,
    width: block.z1 - block.z0,
    cx: (block.x0 + block.x1) / 2,
    cz: (block.z0 + block.z1) / 2,
  };
}

// Негізгі блоктың алдыңғы еңісі (мансарда терезесі сонда тұрады).
// Еңіс жазықтығы — шатырдың сыртқы беті: y = eaveY + (zEave − z) · tg(еңіс), z жотаға қарай кемиді.
// Екі еңісті шатыр — қалыңдығы бар тақта, сондықтан беті тақтаның қалыңдығына көтеріледі;
// төрт еңісті шатыр — тұтас көлем, оның беті еңістің өз жазықтығы.
// run      — шеттен жотаға дейінгі көлденең қашықтық;
// halfWidth(t) — шеттен t қашықтықтағы еңістің жарты ені (төрт еңісті шатырда тарылады).
// Жазық шатырда және жотасы көлденең жатқан екі еңісті шатырда алдыңғы еңіс болмайды.
export function frontSlope(params, house) {
  const type = params.roofType ?? 'flat';
  if (type === 'flat') return null;
  if (type === 'gable' && (params.ridge ?? DEFAULTS.ridge) === 'width') return null;

  const { length: L, width: W, cx, cz } = mainBlock(house);
  const o = params.roofOverhang ?? 0;
  const pitch = params.roofPitch ?? DEFAULTS.roofPitch;
  const tan = Math.tan(toRadians(pitch));
  const wallTop = (house.base ?? 0) + house.size.height;
  const thick = type === 'gable' ? ROOF_THICKNESS / Math.cos(toRadians(pitch)) : 0;
  const eaveY = wallTop - o * tan + thick;
  const zEave = cz + W / 2 + o;
  const half = L / 2 + o;
  // Төрт еңісті шатырда алдыңғы еңіс жотаға қарай тарылады; жотасы қысқа жағында болса,
  // алдыңғы еңіс — үшбұрыш, оның ұшы z = cz + (W − L) / 2 нүктесінде.
  const run = type === 'hip' && W > L ? L / 2 + o : W / 2 + o;
  return {
    pitch,
    tan,
    eaveY,
    zEave,
    run,
    length: run / Math.cos(toRadians(pitch)), // еңістің бойымен ұзындығы
    cx,
    y: (z) => eaveY + (zEave - z) * tan,
    halfWidth: (t) => Math.min(L / 2, type === 'hip' ? half - t : half),
  };
}

// Терезелерді еңіс бойымен біркелкі орналастырады.
// Бір-біріне тиіп кететін, қанаттың үстіне түскен және еңістің тарылған жеріне сыймаған
// терезелер салынбайды. width — терезенің сырттан көрінетін ені (шығыңқының қабырғаларымен бірге),
// limit — терезенің ең жоғарғы шетіндегі еңістің жарты ені.
function spread(count, slope, width, limit, house) {
  const wings = house.plan.blocks.filter((block) => block.role !== 'main');
  const span = 2 * slope.halfWidth(0);
  const fit = Math.max(1, Math.floor(span / (width + GAP) - 1)); // аралары GAP-тан кем болмайтын ең көп саны
  const spots = [];
  let skipped = Math.max(0, count - fit);
  count = Math.min(count, fit);
  for (let i = 0; i < count; i += 1) {
    const x = slope.cx + (-(count - 1) / 2 + i) * (span / (count + 1));
    const onWing = wings.some((wing) => x + width / 2 > wing.x0 - GAP && x - width / 2 < wing.x1 + GAP);
    const fits = Math.abs(x - slope.cx) + width / 2 <= limit + EPS;
    if (onWing || !fits) skipped += 1;
    else spots.push(x);
  }
  return { spots, skipped };
}

// Мансарда терезелері мен мұржа.
// items    — scene.js салатын бөлшектер;
// warnings — сыймай қалған немесе салынбаған бөліктер туралы ескертулер;
// attic, chimney — штампқа арналған қысқаша мәлімет.
export function layoutAttic(params, house = buildHouse(params)) {
  const warnings = [];
  const pieces = [];
  let attic = null;

  const kind = params.attic ?? 'none';
  const slope = frontSlope(params, house);
  if (kind !== 'none' && !slope) {
    warnings.push({ topic: 'attic', key: 'warnAtticRoof', vars: {} });
  } else if (kind !== 'none') {
    const width = params.atticWidth ?? DEFAULTS.atticWidth;
    let height = params.atticHeight ?? DEFAULTS.atticHeight;
    const room = slope.length - ATTIC_SILL - ATTIC_HEAD; // еңісте терезеге қалған орын
    if (height > room) {
      if (room < 0.5) {
        warnings.push({ topic: 'attic', key: 'warnAtticFit', vars: {} });
        height = 0;
      } else {
        height = floor2(room);
        warnings.push({ topic: 'attic', key: 'warnAtticHeight', vars: { height } });
      }
    }

    if (height > 0) {
      // Шығыңқы терезенің тереңдігі: үстіндегі тақтаның шеті дәл шатырдың бетімен түйіседі.
      const cos = Math.cos(toRadians(slope.pitch));
      const front = DORMER_HEAD + height;
      const depth = (front + DORMER_SLAB) / slope.tan;
      let dormer = kind === 'dormer';
      if (dormer && 0.5 + depth > slope.run) {
        dormer = false; // еңіс тым жатық: шығыңқы жотадан асып кетеді
        warnings.push({ topic: 'attic', key: 'warnAtticDormer', vars: {} });
      }

      const count = params.atticCount ?? DEFAULTS.atticCount;
      const reach = dormer ? 0.5 + depth : (ATTIC_SILL + height) * cos; // шеттен терезенің жоғарғы ұшына дейін
      const outer = dormer ? width + 2 * (DORMER_CHEEK + DORMER_OVER) : width;
      const { spots, skipped } = spread(count, slope, outer, slope.halfWidth(reach), house);
      if (skipped > 0) warnings.push({ topic: 'attic', key: 'warnAtticSkipped', vars: { count: skipped } });

      for (const x of spots) {
        if (dormer) {
          const zf = slope.zEave - 0.5; // шығыңқының алдыңғы беті
          const base = slope.y(zf);
          const top = base + front;
          const cz = zf - depth / 2;
          const w = width + 2 * DORMER_CHEEK;
          pieces.push(
            box('walls', [w, front + DORMER_SINK, depth], [x, top - (front + DORMER_SINK) / 2, cz]),
            box(
              'roof',
              [w + 2 * DORMER_OVER, DORMER_SLAB, depth + DORMER_OVER],
              [x, top + DORMER_SLAB / 2, cz + DORMER_OVER / 2],
            ),
            box(
              'window',
              [width, height, PANEL_DEPTH],
              [x, base + DORMER_HEAD / 2 + height / 2, zf + PANEL_DEPTH / 2 - PANEL_EMBED],
            ),
          );
        } else {
          // Шатырдың бетінде жатқан терезе: еңіспен бірге еңкейеді.
          const s = ATTIC_SILL + height / 2; // еңіс бойымен ортасына дейінгі қашықтық
          const sin = Math.sin(toRadians(slope.pitch));
          const z = slope.zEave - s * cos;
          const y = slope.eaveY + s * sin;
          const lift = PANEL_DEPTH / 2 + 0.02;
          pieces.push(
            box(
              'window',
              [width, PANEL_DEPTH, height],
              [x, y + lift * cos, z + lift * sin],
              toRadians(slope.pitch),
            ),
          );
        }
      }
      if (spots.length) attic = { kind: dormer ? 'dormer' : 'window', count: spots.length, width, height };
    }
  }

  // Мұржа: жотаның бойымен солға, ортаға немесе оңға. Қабырғаның үстінен шатырдың
  // ең биік нүктесінен CHIMNEY.rise жоғары шығады.
  let chimney = null;
  const place = params.chimney ?? 'none';
  if (place !== 'none') {
    const { length: L, cx, cz } = mainBlock(house);
    const { size, rise, cap, capOver } = CHIMNEY;
    const shift = { left: -1, center: 0, right: 1 }[place] ?? 0;
    const x = cx + clamp(shift * (L / 4), -(L / 2) + size, L / 2 - size);
    const bottom = (house.base ?? 0) + house.size.height - 0.5; // шатырдың астында көрінбейді
    const top = house.top + rise;
    pieces.push(
      box('chimney', [size, top - bottom, size], [x, (bottom + top) / 2, cz]),
      box('chimney', [size + 2 * capOver, cap, size + 2 * capOver], [x, top + cap / 2, cz]),
    );
    chimney = { place, size, top: round2(top + cap) };
  }

  return { items: pieces, warnings, attic, chimney };
}
