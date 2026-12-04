// Үйдің жалпы есебі: қабаттар, жоспар, шатыр, өлшемдер, аудан мен көлем.

import { DEFAULTS, toCm } from './params.js';
import { planOutline, polygonArea } from './plan.js';
import { buildRoof, planRoofs } from './roof.js';
import { levelArea, parseAnnexes, withAnnexes } from './annex.js';

// Параметрлерден үйді құрады.
// Осьтер: X — ұзындық, Z — ен (алға қарай), Y — биіктік (жерден). Негізгі блок жоспарда ортада.
// base   — цоколь биіктігі: қабырғалар y = base-тен басталады (цоколь жоқ болса, 0).
// size   — негізгі блок: ұзындық, ен, қабырға биіктігі (цокольсіз).
// extent — бүкіл үйдің габариті (қанаттарымен және жалғанған бөліктерімен бірге, биіктігі — қабырғалар).
// plan   — жоспар; бөлік жалғанған болса (params.annexes, annex.js), әр қабаттың өз сызығы бар (plan.levels).
// parts  — негізгі блоктың қабаттары (әр қабат жеке қорап).
// top    — жерден шатырдың ең биік нүктесіне дейін.
export function buildHouse(params) {
  const { length, width, floors, floorHeight } = params;
  const base = params.plinthHeight ?? 0;
  const height = (floors * toCm(floorHeight)) / 100;
  const parts = [];
  for (let level = 0; level < floors; level += 1) {
    parts.push({
      kind: 'floor',
      level: level + 1,
      size: [length, floorHeight, width],
      position: [0, base + (level + 0.5) * floorHeight, 0],
    });
  }

  const shape = planOutline({
    length,
    width,
    planShape: params.planShape ?? 'rect',
    wingLength: params.wingLength ?? DEFAULTS.wingLength,
    wingWidth: params.wingWidth ?? DEFAULTS.wingWidth,
    wingSide: params.wingSide ?? DEFAULTS.wingSide,
  });
  const plan = withAnnexes(shape, parseAnnexes(params.annexes ?? '') ?? [], floors);
  const size = { length, width, height };
  const { bounds } = plan;
  const extent = { length: bounds.x1 - bounds.x0, width: bounds.z1 - bounds.z0, height };

  const roofOptions = {
    type: params.roofType ?? 'flat',
    pitch: params.roofPitch ?? DEFAULTS.roofPitch,
    overhang: params.roofOverhang ?? 0,
    ridge: params.ridge ?? DEFAULTS.ridge,
  };
  const roof = buildRoof({ ...size, height: base + height }, roofOptions); // негізгі блоктың шатыры
  const roofs = planRoofs(plan, base + height, roofOptions, { base, floorHeight, floors }); // бүкіл жоспардың шатыры

  return { size, extent, plan, floors, floorHeight, base, parts, roof, roofs, top: roofs.top };
}

// Бөліктердің шеткі нүктелерінен модельдің нақты өлшемін есептейді.
export function measureParts(parts) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const part of parts) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], part.position[axis] - part.size[axis] / 2);
      max[axis] = Math.max(max[axis], part.position[axis] + part.size[axis] / 2);
    }
  }
  return { length: max[0] - min[0], height: max[1] - min[1], width: max[2] - min[2], min, max };
}

// Аудан мен көлем (қабырғалар бойынша, қанаттарымен). Есеп бүтін сантиметрмен жүреді.
// Бөлік жалғанған болса, әр қабат өз сызығымен есептеледі.
export function quantities(house) {
  if (house.plan?.levels) {
    const levels = house.plan.levels.map(({ level }) => levelArea(house.plan, level));
    const floorArea = levels.reduce((sum, value) => sum + value, 0);
    return {
      footprint: Math.round(polygonArea(house.plan.outline) * 100) / 100,
      floorArea: Math.round(floorArea * 100) / 100,
      volume: Math.round(floorArea * house.floorHeight * 100) / 100,
    };
  }
  const wings = house.plan ? house.plan.blocks.length - 1 : 0;
  const wing = house.plan?.wing;
  const footprintCm2 =
    toCm(house.size.length) * toCm(house.size.width) +
    (wing ? wings * toCm(wing.width) * toCm(wing.length) : 0);
  const heightCm = toCm(house.size.height);
  return {
    footprint: Math.round(footprintCm2 / 100) / 100,
    floorArea: Math.round((footprintCm2 * house.floors) / 100) / 100,
    volume: Math.round((footprintCm2 * heightCm) / 10000) / 100,
  };
}

// Екі өлшемнің бірдей екенін тексереді (жарты миллиметрге дейін).
export function sizeMatches(a, b, tolerance = 0.0005) {
  return ['length', 'width', 'height'].every((key) => Math.abs(a[key] - b[key]) <= tolerance);
}
