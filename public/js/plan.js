// Үйдің жоспары (үстінен қарағанда): тікбұрыш немесе Г, Т, П тәрізді.
// Координаталар: x — оңға, z — алға (адам мүсіні тұрған жаққа).
// Негізгі блок ортада тұрады, қанаттар (wing) алдыңғы қабырғадан алға шығып тұрады.
// Жоспардың сыртқы сызығы (outline) — сағат тіліне қарсы жүретін көпбұрыш [[x, z], ...].

import { round2 } from './params.js';

const EPS = 1e-9;

export function rectOutline(length, width) {
  const a = length / 2;
  const b = width / 2;
  return [
    [-a, -b],
    [a, -b],
    [a, b],
    [-a, b],
  ];
}

export function outlineBounds(outline) {
  const xs = outline.map(([x]) => x);
  const zs = outline.map(([, z]) => z);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

// Көпбұрыштың ауданы (сағат тіліне қарсы болса, оң сан).
export function polygonArea(outline) {
  let sum = 0;
  outline.forEach(([x1, z1], i) => {
    const [x2, z2] = outline[(i + 1) % outline.length];
    sum += x1 * z2 - x2 * z1;
  });
  return sum / 2;
}

// Жоспар: сыртқы сызық, блоктар (шатыр әр блокқа бөлек салынады), шекаралар.
// Қанаттың блогы негізгі блоктың ортасына дейін созылады: шатырлар бір-біріне кіріп,
// қиылысқан жерінде дұрыс «ендова» (ішкі бұрыш) пайда болады.
export function planOutline({
  length: L,
  width: W,
  planShape = 'rect',
  wingLength = 4,
  wingWidth = 4,
  wingSide = 'right',
}) {
  const a = L / 2;
  const b = W / 2;
  const main = { role: 'main', x0: -a, x1: a, z0: -b, z1: b };
  const warnings = [];

  if (planShape === 'rect') {
    return {
      shape: 'rect',
      outline: rectOutline(L, W),
      blocks: [main],
      bounds: { x0: -a, x1: a, z0: -b, z1: b },
      wing: null,
      warnings,
    };
  }

  // Қанат негізгі блоктан тар болуы керек: П пішінде екі қанаттың арасы кемінде 1 м.
  const maxWidth = round2(planShape === 'u' ? (L - 1) / 2 : L - 1);
  let ww = wingWidth;
  if (ww > maxWidth) {
    ww = maxWidth;
    warnings.push({ topic: 'shape', key: 'warnWingWidth', vars: { width: ww } });
  }
  const front = b + wingLength;
  const wing = (x0, x1) => ({ role: 'wing', x0, x1, z0: 0, z1: front });

  let outline;
  let wings;
  if (planShape === 'l' && wingSide === 'left') {
    outline = [[-a, -b], [a, -b], [a, b], [-a + ww, b], [-a + ww, front], [-a, front]];
    wings = [wing(-a, -a + ww)];
  } else if (planShape === 'l') {
    outline = [[-a, -b], [a, -b], [a, front], [a - ww, front], [a - ww, b], [-a, b]];
    wings = [wing(a - ww, a)];
  } else if (planShape === 't') {
    const h = ww / 2;
    outline = [[-a, -b], [a, -b], [a, b], [h, b], [h, front], [-h, front], [-h, b], [-a, b]];
    wings = [wing(-h, h)];
  } else if (planShape === 'u') {
    outline = [
      [-a, -b], [a, -b], [a, front], [a - ww, front],
      [a - ww, b], [-a + ww, b], [-a + ww, front], [-a, front],
    ];
    wings = [wing(-a, -a + ww), wing(a - ww, a)];
  } else {
    throw new Error(`Unknown plan shape: ${planShape}`);
  }

  return {
    shape: planShape,
    outline,
    blocks: [main, ...wings],
    bounds: { x0: -a, x1: a, z0: -b, z1: front },
    wing: { width: ww, length: wingLength },
    warnings,
  };
}

// Сыртқы қабырғалар жақтары бойынша: front (+z), back (−z), left (−x), right (+x).
// Әр қабырға бөлігінде: ортасы, ұзындығы, сыртқы нормалі және u — сырттан қарағанда оңға қарай бағыт.
export function facades(outline) {
  const sides = { front: [], back: [], left: [], right: [] };
  outline.forEach((start, i) => {
    const end = outline[(i + 1) % outline.length];
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const length = Math.hypot(dx, dz);
    if (length < EPS) return;
    const normal = [dz / length, -dx / length];
    let side = 'left';
    if (normal[1] > 0.5) side = 'front';
    else if (normal[1] < -0.5) side = 'back';
    else if (normal[0] > 0.5) side = 'right';
    sides[side].push({
      side,
      start,
      end,
      length,
      normal,
      center: [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2],
      u: [-dx / length, -dz / length],
    });
  });
  return sides;
}

// Үйдің берілген сызықтағы шеткі нүктесі.
// axis = 'z': x = value тік сызығындағы ең алдыңғы (direction > 0) не ең артқы z.
// axis = 'x': z = value сызығындағы ең оң (direction > 0) не ең сол x.
export function faceExtent(outline, axis, value, direction) {
  const found = [];
  outline.forEach((start, i) => {
    const end = outline[(i + 1) % outline.length];
    if (axis === 'z' && Math.abs(end[1] - start[1]) < EPS) {
      const [lo, hi] = [Math.min(start[0], end[0]), Math.max(start[0], end[0])];
      if (value >= lo - EPS && value <= hi + EPS) found.push(start[1]);
    }
    if (axis === 'x' && Math.abs(end[0] - start[0]) < EPS) {
      const [lo, hi] = [Math.min(start[1], end[1]), Math.max(start[1], end[1])];
      if (value >= lo - EPS && value <= hi + EPS) found.push(start[0]);
    }
  });
  if (!found.length) return 0;
  return direction > 0 ? Math.max(...found) : Math.min(...found);
}

// Тік бұрышты көпбұрышты сыртқа қарай distance-ке кеңейтеді (жазық шатырдың шығыңқысы үшін).
export function offsetOutline(outline, distance) {
  const n = outline.length;
  const normalOf = (start, end) => {
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const length = Math.hypot(dx, dz);
    return [dz / length, -dx / length];
  };
  return outline.map((point, i) => {
    const before = normalOf(outline[(i - 1 + n) % n], point);
    const after = normalOf(point, outline[(i + 1) % n]);
    return [point[0] + distance * (before[0] + after[0]), point[1] + distance * (before[1] + after[1])];
  });
}
