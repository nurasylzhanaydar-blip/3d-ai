// Өлшем сызықтары, жердегі тор және адам мүсінінің орны.

import { clamp } from './params.js';
import { faceExtent, facades, outlineBounds, rectOutline } from './plan.js';

const EPS = 1e-9;

// Өлшем сызығы үйден қаншалықты алыс тұратыны. Үй үлкейген сайын сәл алыстайды.
export function dimensionOffset(size) {
  return clamp(0.08 * Math.max(size.length, size.width, size.height ?? 0), 0.9, 2.2);
}

// Қабырға бөліктерінің шеттері бір ось бойынша (сұрыпталған, қайталанбайтын).
function breakpoints(segments, axis) {
  const values = segments.flatMap((segment) => [segment.start[axis], segment.end[axis]]).sort((p, q) => p - q);
  return values.filter((value, i) => i === 0 || value - values[i - 1] > EPS);
}

// Өлшем сызықтарын кесінділер тізімі ретінде қайтарады: ұзындық пен ен тізбегі,
// биіктік тізбегі (цоколь, қабырғалар, шатыр).
// Г, Т, П пішінде ұзындық пен ен бөліктерге бөлінеді (тізбекті өлшем).
// sideX және sideZ (+1 немесе −1) сызықтар үйдің қай жағында тұратынын білдіреді:
// көрініс айналғанда сызықтар әрдайым қараушыға жақын жаққа өтеді.
// overhang — шатыр шығыңқысы: сызықтар одан да алыс тұрады. outline — жоспардың сыртқы сызығы.
// base — цоколь биіктігі; top — жерден шатырдың ең биік нүктесіне дейін.
// clear — жапсарлас бөліктер (кіреберіс, терраса, балкон) әр жаққа қанша шығады: сызықтар олардан да алыс.
// segments — [x1, y1, z1, x2, y2, z2, ...] түріндегі сандар.
// labels — жазулар: id, орны және мәні (метр).
export function dimensionLines(
  size,
  sideX = 1,
  sideZ = 1,
  { overhang = 0, base: plinth = 0, top = plinth + size.height, outline, clear = {} } = {},
) {
  const H = size.height;
  const shape = outline ?? rectOutline(size.length, size.width);
  const bounds = outlineBounds(shape);
  const base = dimensionOffset({ length: bounds.x1 - bounds.x0, width: bounds.z1 - bounds.z0, height: H });
  const away = (side) => base + Math.max(overhang, clear[side] ?? 0);
  const offsetZ = away(sideZ > 0 ? 'front' : 'back'); // ұзындық тізбегі
  const offsetX = away(sideX > 0 ? 'right' : 'left'); // ен тізбегі
  const offsetY = away(sideX > 0 ? 'left' : 'right'); // биіктік тізбегі (қарсы бұрышта)
  const offset = Math.max(offsetZ, offsetX, offsetY);
  const gap = base * 0.18; // қабырға мен шығару сызығының арасы
  const over = base * 0.28; // шығару сызығының өлшем сызығынан асатын бөлігі
  const tick = base * 0.16; // қиғаш белгінің жарты ұзындығы
  const lift = 0.02; // жердегі тормен беттеспеуі үшін сәл көтерілген
  const labelOut = base * 0.62; // жазудың өлшем сызығынан қашықтығы
  const sides = facades(shape);

  const segments = [];
  const labels = [];
  const line = (...points) => segments.push(...points);
  const chainLabels = (prefix, points, place) => {
    const count = points.length - 1;
    for (let i = 0; i < count; i += 1) {
      labels.push({
        id: count === 1 ? prefix : `${prefix}-${i}`,
        value: points[i + 1] - points[i],
        position: place((points[i] + points[i + 1]) / 2),
      });
    }
  };

  // Ұзындық: X осі бойымен, қараушыға жақын жақтағы қабырғалардың алдында.
  const xs = breakpoints(sides[sideZ > 0 ? 'front' : 'back'], 0);
  const zLine = sideZ > 0 ? bounds.z1 + offsetZ : bounds.z0 - offsetZ;
  line(xs[0], lift, zLine, xs.at(-1), lift, zLine);
  for (const x of xs) {
    const face = faceExtent(shape, 'z', x, sideZ);
    line(x, lift, face + sideZ * gap, x, lift, zLine + sideZ * over);
    line(x - tick, lift, zLine - tick, x + tick, lift, zLine + tick);
  }
  chainLabels('length', xs, (mid) => [mid, lift, zLine + sideZ * labelOut]);

  // Ен: Z осі бойымен, қараушыға жақын бүйір қабырғалардың жанында.
  const zs = breakpoints(sides[sideX > 0 ? 'right' : 'left'], 1);
  const xLine = sideX > 0 ? bounds.x1 + offsetX : bounds.x0 - offsetX;
  line(xLine, lift, zs[0], xLine, lift, zs.at(-1));
  for (const z of zs) {
    const face = faceExtent(shape, 'x', z, sideX);
    line(face + sideX * gap, lift, z, xLine + sideX * over, lift, z);
    line(xLine - tick, lift, z - tick, xLine + tick, lift, z + tick);
  }
  chainLabels('width', zs, (mid) => [xLine + sideX * labelOut, lift, mid]);

  // Биіктік: тік сызық, еннің сызығына қарсы бұрышта, алдыңғы қабырға жазықтығында.
  // Тізбек: цоколь (болса), қабырғалар.
  const corner = sideX > 0 ? bounds.x0 : bounds.x1;
  const out = -sideX;
  const xUp = corner + out * offsetY;
  const zUp = faceExtent(shape, 'z', corner, sideZ);
  const wallTop = plinth + H;
  const levels = plinth > 0.005 ? [0, plinth, wallTop] : [0, wallTop];
  const label = (id, from, to) =>
    labels.push({ id, value: to - from, position: [corner + out * (offsetY + labelOut), (from + to) / 2, zUp] });
  line(xUp, 0, zUp, xUp, wallTop, zUp);
  for (const y of levels) {
    const yExt = y === 0 ? lift : y;
    line(corner + out * gap, yExt, zUp, corner + out * (offsetY + over), yExt, zUp);
    line(xUp - tick, y - tick, zUp, xUp + tick, y + tick, zUp);
  }
  if (levels.length === 3) label('plinth', 0, plinth);
  label('height', plinth, wallTop);

  // Шатыр: биіктік сызығы шатырдың ең биік нүктесіне дейін жалғасады.
  if (top - wallTop > 0.005) {
    line(xUp, wallTop, zUp, xUp, top, zUp);
    line(corner + out * gap, top, zUp, corner + out * (offsetY + over), top, zUp);
    line(xUp - tick, top - tick, zUp, xUp + tick, top + tick, zUp);
    label('roof', wallTop, top);
  }

  return { offset, segments, labels };
}

// Жердегі тор. Бір көзі — 1 м. Тор үйдің артқы сол бұрышынан басталады,
// сондықтан қабырға бойымен көздерді санап, өлшемді тексеруге болады.
// Әр бесінші сызық қалыңырақ түспен салынады (major).
// area — үйдің өлшемі { length, width, height } немесе шекаралары { x0, x1, z0, z1 }.
export function gridLines(area, offset) {
  const bounds =
    'x0' in area
      ? area
      : { x0: -area.length / 2, x1: area.length / 2, z0: -area.width / 2, z1: area.width / 2 };
  const reach =
    offset ??
    dimensionOffset({ length: bounds.x1 - bounds.x0, width: bounds.z1 - bounds.z0, height: area.height ?? 0 });
  const pad = Math.ceil(reach * 2 + 3);
  const cellsX = Math.ceil(bounds.x1 - bounds.x0) + pad * 2;
  const cellsZ = Math.ceil(bounds.z1 - bounds.z0) + pad * 2;
  const x0 = bounds.x0 - pad;
  const z0 = bounds.z0 - pad;
  const x1 = x0 + cellsX;
  const z1 = z0 + cellsZ;

  const minor = [];
  const major = [];
  for (let i = 0; i <= cellsX; i += 1) {
    const target = (i - pad) % 5 === 0 ? major : minor;
    target.push(x0 + i, 0, z0, x0 + i, 0, z1);
  }
  for (let i = 0; i <= cellsZ; i += 1) {
    const target = (i - pad) % 5 === 0 ? major : minor;
    target.push(x0, 0, z0 + i, x1, 0, z0 + i);
  }
  return { minor, major, bounds: { x0, x1, z0, z1 } };
}

// Тікбұрышты үйде адам мүсінінің орны: алдыңғы қабырғаның жанында, оң жақ шетке жақын.
export function figureSpot(size) {
  return { x: size.length / 2 - Math.min(1, size.length / 4), z: size.width / 2 + 0.45 };
}

// Кез келген жоспарда: ең ұзын алдыңғы қабырғаның жанында, оның оң жақ шетіне жақын.
// obstacles — жерде тұрған бөліктердің шекаралары { x0, x1, z0, z1 } (кіреберіс, терраса):
// мүсін олардың үстінде тұрып қалмауы үшін алға қарай жылжиды.
export function figureSpotPlan(outline, obstacles = []) {
  const front = facades(outline).front;
  const edge = front.reduce((best, segment) => (segment.length > best.length + EPS ? segment : best));
  const u = edge.length / 2 - Math.min(1, edge.length / 4);
  const spot = {
    x: edge.center[0] + edge.u[0] * u + edge.normal[0] * 0.45,
    z: edge.center[1] + edge.u[1] * u + edge.normal[1] * 0.45,
  };
  const radius = 0.3;
  for (let pass = 0; pass <= obstacles.length; pass += 1) {
    const hit = obstacles.find(
      (b) => spot.x > b.x0 - radius && spot.x < b.x1 + radius && spot.z > b.z0 - radius && spot.z < b.z1 + radius,
    );
    if (!hit) break;
    spot.z = hit.z1 + 0.45;
  }
  return spot;
}

// Үйді «кесіп» ішін көру: қай жазықтықпен кесілетінін қайтарады.
// axis  — кесетін жазықтыққа перпендикуляр ось ('x', 'y' немесе 'z');
// value — сол ось бойындағы орны. Үйдің value-дан кіші бөлігі қалады,
// қалғаны (қараушыға жақын жағы) көрінбейді.
// sectionAt — 5-тен 95-ке дейінгі пайыз: 'plan' үшін биіктіктен, басқасында үйдің габаритінен алынады.
// Кесу жоқ болса, null қайтарады.
export function sectionPlane(params, house) {
  const kind = params.section ?? 'none';
  if (kind === 'none') return null;
  const at = clamp((params.sectionAt ?? 50) / 100, 0, 1);
  const { bounds } = house.plan;
  if (kind === 'plan') return { kind, axis: 'y', value: at * house.top };
  const [from, to] = kind === 'lengthwise' ? [bounds.z0, bounds.z1] : [bounds.x0, bounds.x1];
  return { kind, axis: kind === 'lengthwise' ? 'z' : 'x', value: from + at * (to - from) };
}

// Өлшем сызығы қай жақта тұруы керегін анықтайды.
// Камера ортаға жақын тұрғанда сызық әрлі-берлі секірмеуі үшін шағын «өлі аймақ» бар.
export function nextSide(current, coordinate, deadband = 0) {
  if (coordinate > deadband) return 1;
  if (coordinate < -deadband) return -1;
  return current;
}
