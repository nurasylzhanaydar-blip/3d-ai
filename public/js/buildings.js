// Ғимараттың түрлері: тұрғын үй ғана емес, кез келген ғимарат.
//
// Әр түр — дайын жиынтық (пресет): өлшем, қабат саны, шатыр, терезе торы, кіреберіс.
// Түрді таңдағанда сол сандар бірден қойылады, сосын кез келгенін қолмен өзгертуге болады.
//
// Бұл файл браузерді де, 3D-ні де білмейді.

import { CHOICES, LIMITS, clamp, round2 } from './params.js';

// Түрлердің тізімі params.js-тегі CHOICES.building-пен бірдей болуы керек.
export const BUILDINGS = Object.freeze([
  'house', // жеке тұрғын үй
  'apartment', // көпқабатты тұрғын үй
  'office', // дүкен, офис
  'school', // мектеп, балабақша
  'mosque', // мешіт
  'warehouse', // қойма, ангар
  'garage', // жеке гараж
  'bath', // монша
]);

// Әр түрдің өз жиынтығы. Мұнда жазылмаған параметр өзгеріссіз қалады.
export const PRESETS = Object.freeze({
  // Жеке тұрғын үй: екі қабат, еңісті шатыр, бөлмелерге бөлінген.
  house: Object.freeze({
    length: 10, width: 8, floors: 2, floorHeight: 3, plinthHeight: 0.6,
    planShape: 'rect', roofType: 'gable', roofPitch: 30, roofOverhang: 0.5,
    windowsFront: 3, windowsBack: 3, windowsLeft: 2, windowsRight: 2,
    windowWidth: 1.2, windowHeight: 1.4, windowSill: 0.9,
    doorWall: 'front', doorWidth: 1, doorHeight: 2.1, porch: 'canopy',
    rooms: 'auto', roomCount: 4, wallTexture: 'plaster', roofTexture: 'tile',
    balconyWall: 'none', terraceWall: 'none', garageSide: 'none', attic: 'none', chimney: 'none',
  }),

  // Көпқабатты тұрғын үй: ұзын корпус, жазық шатыр, балкондар.
  apartment: Object.freeze({
    length: 42, width: 14, floors: 9, floorHeight: 3, plinthHeight: 0.9,
    planShape: 'rect', roofType: 'flat', roofOverhang: 0.3,
    windowsFront: 14, windowsBack: 14, windowsLeft: 3, windowsRight: 3,
    windowWidth: 1.5, windowHeight: 1.5, windowSill: 0.9,
    doorWall: 'front', doorWidth: 2, doorHeight: 2.4, porch: 'canopy',
    rooms: 'none', wallTexture: 'plaster', roofTexture: 'seam',
    balconyWall: 'front', balconyFloor: 2, balconyWidth: 3, balconyDepth: 1.2,
    balconyPosition: 'center', balconyTo: LIMITS.balconyTo.max, // 2-қабаттан ең жоғарғысына дейін
    terraceWall: 'none', garageSide: 'none', attic: 'none', chimney: 'none',
  }),

  // Дүкен немесе офис: жазық шатыр, кең әйнек, биік қабат.
  office: Object.freeze({
    length: 24, width: 16, floors: 3, floorHeight: 3.6, plinthHeight: 0.3,
    planShape: 'rect', roofType: 'flat', roofOverhang: 0.4,
    windowsFront: 7, windowsBack: 7, windowsLeft: 4, windowsRight: 4,
    windowWidth: 2.4, windowHeight: 2.2, windowSill: 0.8,
    doorWall: 'front', doorWidth: 2.4, doorHeight: 2.6, porch: 'canopy',
    rooms: 'none', wallTexture: 'plaster', roofTexture: 'seam',
    balconyWall: 'none', terraceWall: 'none', garageSide: 'none', attic: 'none', chimney: 'none',
  }),

  // Мектеп немесе балабақша: ұзын корпус, көп терезе, кең кіреберіс.
  school: Object.freeze({
    length: 48, width: 18, floors: 3, floorHeight: 3.6, plinthHeight: 0.6,
    planShape: 'u', wingLength: 12, wingWidth: 12,
    roofType: 'flat', roofOverhang: 0.5,
    windowsFront: 16, windowsBack: 16, windowsLeft: 5, windowsRight: 5,
    windowWidth: 1.8, windowHeight: 2, windowSill: 0.9,
    doorWall: 'front', doorWidth: 3, doorHeight: 2.8, porch: 'canopy',
    rooms: 'none', wallTexture: 'brick', roofTexture: 'seam',
    balconyWall: 'none', terraceWall: 'none', garageSide: 'none', attic: 'none', chimney: 'none',
  }),

  // Мешіт: шаршы корпус, биік зал, күмбез бен мұнара (scene.js қосады).
  mosque: Object.freeze({
    length: 20, width: 20, floors: 1, floorHeight: 7, plinthHeight: 0.6,
    planShape: 'rect', roofType: 'flat', roofOverhang: 0.6,
    windowsFront: 3, windowsBack: 3, windowsLeft: 3, windowsRight: 3,
    windowWidth: 1.4, windowHeight: 2.6, windowSill: 1.4,
    doorWall: 'front', doorWidth: 2.4, doorHeight: 3, porch: 'canopy',
    rooms: 'none', wallTexture: 'plaster', roofTexture: 'seam',
    balconyWall: 'none', terraceWall: 'none', garageSide: 'none', attic: 'none', chimney: 'none',
  }),

  // Қойма немесе ангар: биік бір қабат, жалпақ есік, терезесі аз.
  warehouse: Object.freeze({
    length: 36, width: 20, floors: 1, floorHeight: 7.5, plinthHeight: 0.3,
    planShape: 'rect', roofType: 'gable', roofPitch: 14, roofOverhang: 0.6, ridge: 'length',
    windowsFront: 0, windowsBack: 0, windowsLeft: 4, windowsRight: 4,
    windowWidth: 1.6, windowHeight: 1, windowSill: 5,
    doorWall: 'front', doorWidth: 5, doorHeight: 5, porch: 'none',
    rooms: 'none', wallTexture: 'none', roofTexture: 'seam',
    balconyWall: 'none', terraceWall: 'none', garageSide: 'none', attic: 'none', chimney: 'none',
  }),

  // Жеке гараж: шағын, жазық шатыр, жалпақ қақпа.
  garage: Object.freeze({
    length: 7, width: 6, floors: 1, floorHeight: 3, plinthHeight: 0.2,
    planShape: 'rect', roofType: 'flat', roofOverhang: 0.3,
    windowsFront: 0, windowsBack: 0, windowsLeft: 1, windowsRight: 0,
    windowWidth: 0.8, windowHeight: 0.6, windowSill: 2,
    doorWall: 'front', doorWidth: 3, doorHeight: 2.5, porch: 'none',
    rooms: 'none', wallTexture: 'plaster', roofTexture: 'seam',
    balconyWall: 'none', terraceWall: 'none', garageSide: 'none', attic: 'none', chimney: 'none',
  }),

  // Монша: кішкентай ағаш үй, тік шатыр, мұржа, кіреберісі бар.
  bath: Object.freeze({
    length: 6, width: 5, floors: 1, floorHeight: 2.6, plinthHeight: 0.4,
    planShape: 'rect', roofType: 'gable', roofPitch: 38, roofOverhang: 0.6,
    windowsFront: 1, windowsBack: 1, windowsLeft: 1, windowsRight: 1,
    windowWidth: 0.8, windowHeight: 0.8, windowSill: 1.2,
    doorWall: 'front', doorWidth: 0.9, doorHeight: 2, porch: 'steps',
    rooms: 'none', wallTexture: 'wood', roofTexture: 'shingle',
    balconyWall: 'none', terraceWall: 'none', garageSide: 'none', attic: 'none',
    chimney: 'center',
  }),
});

// Күмбез бен мұнарасы бар ма (мешіт).
export const hasDome = (kind) => kind === 'mosque';
// Жалпақ қақпасы бар ма (қойма, гараж): есік қақпа болып салынады.
export const hasGate = (kind) => kind === 'warehouse' || kind === 'garage';
// Жазық шатырдың жиегінде парапет бар ма.
export const hasParapet = (kind) => ['apartment', 'office', 'school', 'mosque'].includes(kind);

export const PARAPET_HEIGHT = 0.6; // парапеттің биіктігі
export const PARAPET_THICKNESS = 0.25;

// Мешіттің күмбезі мен мұнарасының өлшемі. Ғимараттың өлшеміне қарай есептеледі.
export function domeParts({ length, width }, wallTop) {
  const span = Math.min(length, width);
  const radius = round2(Math.max(2, span * 0.3));
  const drum = round2(Math.max(0.8, radius * 0.5)); // күмбез астындағы цилиндр
  const tower = round2(Math.max(1.2, span * 0.1)); // мұнараның жуандығы
  const towerTop = round2(wallTop + Math.max(6, span * 0.7));
  return {
    dome: { radius, bottom: round2(wallTop + drum), drum, center: [0, 0] },
    minaret: {
      size: tower,
      bottom: 0,
      top: towerTop,
      cap: round2(tower * 1.4), // ұшындағы конус биіктігі
    },
  };
}

// Бір параметрді шекке сыйғызады.
function fit(name, value) {
  const limit = LIMITS[name];
  if (limit) {
    if (!Number.isFinite(value)) return null;
    const fitted = limit.integer ? Math.round(value) : round2(value);
    return clamp(fitted, limit.min, limit.max);
  }
  if (CHOICES[name]) return CHOICES[name].includes(value) ? value : null;
  return null;
}

// Ғимараттың түрін қолданады: жиынтықтағы сандар қойылады, қалғаны өзгермейді.
export function applyBuilding(params, kind) {
  if (!BUILDINGS.includes(kind)) return { ...params };
  const next = { ...params, building: kind };
  for (const [name, value] of Object.entries(PRESETS[kind])) {
    const fitted = fit(name, value);
    if (fitted !== null) next[name] = fitted;
  }
  return next;
}
