// Үйдің параметрлері: шектері, бастапқы мәндері, тұрақтылар және тексеру.
// Ұзындық метрмен, бұрыш градуспен берілген.

import { MAX_PLANS_TEXT, formatPlans, parsePlans } from './floorplan.js';
import { MAX_ANNEX_TEXT, formatAnnexes, parseAnnexes } from './annex.js';

// Сандық параметрлердің шегі мен қадамы.
export const LIMITS = Object.freeze({
  length: Object.freeze({ min: 3, max: 90, step: 0.1, integer: false }),
  width: Object.freeze({ min: 3, max: 60, step: 0.1, integer: false }),
  floors: Object.freeze({ min: 1, max: 16, step: 1, integer: true }),
  floorHeight: Object.freeze({ min: 2.2, max: 9, step: 0.1, integer: false }),
  plinthHeight: Object.freeze({ min: 0, max: 1.5, step: 0.1, integer: false }),
  wingLength: Object.freeze({ min: 1.5, max: 40, step: 0.1, integer: false }),
  wingWidth: Object.freeze({ min: 2, max: 40, step: 0.1, integer: false }),
  roofPitch: Object.freeze({ min: 10, max: 60, step: 1, integer: true }),
  roofOverhang: Object.freeze({ min: 0, max: 1.5, step: 0.1, integer: false }),
  windowsFront: Object.freeze({ min: 0, max: 24, step: 1, integer: true }),
  windowsBack: Object.freeze({ min: 0, max: 24, step: 1, integer: true }),
  windowsLeft: Object.freeze({ min: 0, max: 24, step: 1, integer: true }),
  windowsRight: Object.freeze({ min: 0, max: 24, step: 1, integer: true }),
  windowWidth: Object.freeze({ min: 0.4, max: 6, step: 0.1, integer: false }),
  windowHeight: Object.freeze({ min: 0.4, max: 4, step: 0.1, integer: false }),
  windowSill: Object.freeze({ min: 0.2, max: 6, step: 0.1, integer: false }),
  doorWidth: Object.freeze({ min: 0.7, max: 6, step: 0.1, integer: false }),
  doorHeight: Object.freeze({ min: 1.8, max: 6, step: 0.1, integer: false }),
  balconyFloor: Object.freeze({ min: 2, max: 16, step: 1, integer: true }),
  balconyTo: Object.freeze({ min: 2, max: 16, step: 1, integer: true }),
  balconyWidth: Object.freeze({ min: 1, max: 8, step: 0.1, integer: false }),
  balconyDepth: Object.freeze({ min: 0.6, max: 2.5, step: 0.1, integer: false }),
  terraceWidth: Object.freeze({ min: 1.5, max: 40, step: 0.1, integer: false }),
  terraceDepth: Object.freeze({ min: 1, max: 6, step: 0.1, integer: false }),
  garageWidth: Object.freeze({ min: 3, max: 12, step: 0.1, integer: false }),
  garageDepth: Object.freeze({ min: 4, max: 12, step: 0.1, integer: false }),
  atticCount: Object.freeze({ min: 1, max: 6, step: 1, integer: true }),
  atticWidth: Object.freeze({ min: 0.6, max: 2.5, step: 0.1, integer: false }),
  atticHeight: Object.freeze({ min: 0.6, max: 2, step: 0.1, integer: false }),
  sectionAt: Object.freeze({ min: 5, max: 95, step: 5, integer: true }),
  explode: Object.freeze({ min: 0, max: 100, step: 5, integer: true }),
  roomCount: Object.freeze({ min: 1, max: 8, step: 1, integer: true }),
  month: Object.freeze({ min: 1, max: 12, step: 1, integer: true }),
  hour: Object.freeze({ min: 4, max: 22, step: 1, integer: true }),
  plotLength: Object.freeze({ min: 8, max: 160, step: 0.5, integer: false }),
  plotWidth: Object.freeze({ min: 8, max: 160, step: 0.5, integer: false }),
  trees: Object.freeze({ min: 0, max: 30, step: 1, integer: true }),
});

// Таңдау параметрлері және олардың мүмкін мәндері.
export const CHOICES = Object.freeze({
  building: Object.freeze(['house', 'apartment', 'office', 'school', 'mosque', 'warehouse', 'garage', 'bath']),
  style: Object.freeze(['simple', 'modern', 'classic', 'kazakh', 'chalet', 'hitech']),
  planShape: Object.freeze(['rect', 'l', 't', 'u']),
  wingSide: Object.freeze(['left', 'right']),
  roofType: Object.freeze(['flat', 'gable', 'hip']),
  ridge: Object.freeze(['length', 'width']),
  doorWall: Object.freeze(['front', 'back', 'left', 'right', 'none']),
  doorPosition: Object.freeze(['left', 'center', 'right']),
  porch: Object.freeze(['none', 'steps', 'canopy']),
  balconyWall: Object.freeze(['front', 'back', 'left', 'right', 'none']),
  balconyPosition: Object.freeze(['left', 'center', 'right']),
  terraceWall: Object.freeze(['front', 'back', 'left', 'right', 'none']),
  terraceCover: Object.freeze(['open', 'covered']),
  garageSide: Object.freeze(['left', 'right', 'none']),
  garageRoof: Object.freeze(['flat', 'shed']),
  attic: Object.freeze(['none', 'window', 'dormer']),
  chimney: Object.freeze(['none', 'left', 'center', 'right']),
  section: Object.freeze(['none', 'lengthwise', 'crosswise', 'plan']),
  rooms: Object.freeze(['none', 'auto']),
  city: Object.freeze(['astana', 'almaty', 'shymkent', 'aktobe', 'atyrau', 'oskemen']),
  facing: Object.freeze(['north', 'east', 'south', 'west']),
  wallTexture: Object.freeze(['none', 'plaster', 'brick', 'wood', 'stone']),
  roofTexture: Object.freeze(['none', 'tile', 'seam', 'shingle']),
  site: Object.freeze(['none', 'on']),
  fence: Object.freeze(['none', 'picket', 'solid']),
});

// Түс параметрлері (#rrggbb түрінде).
export const COLOR_PARAMS = Object.freeze(['wallColor', 'roofColor', 'plinthColor']);

// Бет ашылғанда көрінетін үй.
export const DEFAULTS = Object.freeze({
  building: 'house',
  style: 'simple',
  length: 10,
  width: 8,
  floors: 2,
  floorHeight: 3,
  plinthHeight: 0.6,
  planShape: 'rect',
  wingSide: 'right',
  wingLength: 4,
  wingWidth: 4,
  roofType: 'gable',
  roofPitch: 30,
  roofOverhang: 0.5,
  ridge: 'length',
  windowsFront: 3,
  windowsBack: 2,
  windowsLeft: 2,
  windowsRight: 2,
  windowWidth: 1.2,
  windowHeight: 1.4,
  windowSill: 0.9,
  doorWall: 'front',
  doorPosition: 'center',
  doorWidth: 1,
  doorHeight: 2.1,
  porch: 'canopy',
  balconyWall: 'none',
  balconyPosition: 'center',
  balconyFloor: 2, // балкондар қай қабаттан
  balconyTo: 2, // қай қабатқа дейін (2 мен 2 — бір ғана балкон)
  balconyWidth: 3,
  balconyDepth: 1.2,
  terraceWall: 'none',
  terraceCover: 'covered',
  terraceWidth: 6,
  terraceDepth: 3,
  garageSide: 'none',
  garageWidth: 3.6,
  garageDepth: 6,
  garageRoof: 'shed',
  attic: 'none',
  atticCount: 2,
  atticWidth: 1,
  atticHeight: 1.2,
  chimney: 'none',
  section: 'none',
  sectionAt: 50,
  explode: 0,
  rooms: 'auto',
  roomCount: 4,
  plans: '', // қолмен өзгертілген қабаттардың жоспары (floorplan.js); бос — бәрі автоматты
  annexes: '', // үйге жалғанған бөліктер (annex.js); бос — жоқ
  city: 'astana',
  facing: 'south',
  month: 6,
  hour: 14,
  site: 'on',
  plotLength: 20,
  plotWidth: 25,
  fence: 'picket',
  trees: 5,
  wallTexture: 'plaster',
  roofTexture: 'tile',
  wallColor: '#f2f2ee',
  roofColor: '#4b5258',
  plinthColor: '#8d9094',
});

// Сандық параметрлердің аттары.
export const PARAM_NAMES = Object.freeze(Object.keys(LIMITS));

// Масштаб үшін үй жанына қойылатын адам мүсінінің бойы.
export const FIGURE_HEIGHT = 1.75;

// Жазық шатыр тақтасының қалыңдығы және еңісті шатыр тақтасының қалыңдығы.
export const FLAT_ROOF_THICKNESS = 0.25;
export const ROOF_THICKNESS = 0.2;

// Терезе мен есік.
export const WALLS = Object.freeze(['front', 'back', 'left', 'right']);
export const OPENING_GAP = 0.3; // терезелердің арасы және терезе мен есіктің арасы, ең аз
export const LINTEL = 0.15; // терезенің үстінен қабат төбесіне дейін, ең аз
export const DOOR_HEADROOM = 0.1; // есіктің үстінен қабат төбесіне дейін, ең аз
export const PANEL_DEPTH = 0.04; // терезе мен есік тақтасының қалыңдығы
export const PANEL_EMBED = 0.01; // тақтаның қабырға ішіне кіретін бөлігі (бетпен араласпас үшін)

// Балкон, терраса, кіреберіс. Цоколь — үйдің жерден көтерілген табаны: бірінші қабаттың едені сонда.
export const SLAB = 0.15; // балкон тақтасының қалыңдығы
export const RAILING_HEIGHT = 1; // балкон қоршауының биіктігі
export const STEP_RISE = 0.16; // баспалдақтың бір сатысының биіктігі (шамамен, нақтысы цокольге қарай)
export const STEP_TREAD = 0.3; // сатының тереңдігі
export const BALCONY_DOOR = Object.freeze({ width: 0.9, height: 2.1 });

// Балкондар «қай қабаттан» (balconyFloor) «қай қабатқа дейін» (balconyTo) тұрады.
// balconyTo-ның ең үлкен мәні «ең жоғарғы қабатқа дейін» дегенді білдіреді:
// сонда үйге қабат қосылса, балкондар да жоғары қарай бірге қосылады.
export const BALCONY_TOP = LIMITS.balconyTo.max;

// Балкондар нақты тұратын қабаттар: { from, to }. Екеуі де үйдің қабат санынан аспайды,
// ал соңғысы біріншісінен кем болса, балкон біреу ғана (from-да).
export function balconyFloors(params) {
  const floors = params.floors ?? DEFAULTS.floors;
  const from = Math.min(params.balconyFloor ?? DEFAULTS.balconyFloor, floors);
  const to = Math.min(Math.max(params.balconyTo ?? DEFAULTS.balconyTo, from), floors);
  return { from, to };
}

// Адам «қай қабатқа дейін» деп ең жоғарғы қабатты (не одан да жоғарыны) жазса,
// «ең жоғарғы қабатқа дейін» болып сақталады.
export function balconyToValue(value, floors) {
  return value >= floors ? BALCONY_TOP : value;
}

// Жапсарлас гараж: үйдің бүйір қабырғасына жабысады, едені жерде (цокольсіз).
export const GARAGE_WALL = 2.6; // гараж қабырғасының биіктігі (сыртқы жағында)

// Өлшемнің ең көп дәлдігі: үтірден кейін екі таңба, яғни 1 см.
const MAX_DECIMALS = 2;

export const round2 = (value) => Math.round(value * 100) / 100;
// Сантиметрге дейін кемітіп дөңгелектейді: нәтиже бастапқы мәннен ешқашан үлкен болмайды
// (сыймай қалған өлшемді кішірейткенде керек).
export const floor2 = (value) => Math.floor(value * 100 + 1e-6) / 100;
export const toCm = (metres) => Math.round(metres * 100);
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const toRadians = (degrees) => (degrees * Math.PI) / 180;

// Мәтінді санға айналдырады. Үтір де, нүкте де қабылданады: "10,5" және "10.5".
// Сан болмаса null қайтарады.
export function parseNumber(text) {
  const raw = String(text ?? '').trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(raw)) return null;
  return Number(raw.replace(',', '.'));
}

// Бір сандық параметрді тексереді.
// Дұрыс болса { ok: true, value }, қате болса { ok: false, reason } қайтарады.
// reason мәндері: 'number', 'integer', 'precision', 'range'.
export function validateParam(name, text) {
  const limit = LIMITS[name];
  if (!limit) throw new Error(`Unknown parameter: ${name}`);

  const raw = String(text ?? '').trim();
  const value = parseNumber(raw);
  if (value === null) return { ok: false, reason: 'number' };

  const decimals = (raw.split(/[.,]/)[1] || '').length;
  if (limit.integer && decimals > 0) return { ok: false, reason: 'integer' };
  if (decimals > MAX_DECIMALS) return { ok: false, reason: 'precision' };
  if (value < limit.min || value > limit.max) return { ok: false, reason: 'range' };

  return { ok: true, value };
}

// Таңдау параметрін тексереді: мән тізімде болуы керек.
export function validateChoice(name, value) {
  const options = CHOICES[name];
  if (!options) throw new Error(`Unknown choice: ${name}`);
  return options.includes(value) ? { ok: true, value } : { ok: false, reason: 'choice' };
}

// Түсті тексереді: #rrggbb түрінде болуы керек.
export function validateColor(value) {
  const text = String(value ?? '').trim();
  return /^#[0-9a-f]{6}$/i.test(text)
    ? { ok: true, value: text.toLowerCase() }
    : { ok: false, reason: 'color' };
}

// Сырттан келген параметрлерді (сақталған жоба, сілтеме, кейін ИИ жауабы) тексеріп, толық жинақ қайтарады.
// Қате немесе жоқ мәндердің орнына бастапқы мән қойылады; қатесі бар аттар rejected тізімінде.
export function normalizeParams(input = {}) {
  const params = { ...DEFAULTS };
  const rejected = [];
  const source = input && typeof input === 'object' ? input : {};

  for (const name of PARAM_NAMES) {
    if (source[name] === undefined) continue;
    const result = validateParam(name, String(source[name]));
    if (result.ok) params[name] = result.value;
    else rejected.push(name);
  }
  for (const name of Object.keys(CHOICES)) {
    if (source[name] === undefined) continue;
    const result = validateChoice(name, source[name]);
    if (result.ok) params[name] = result.value;
    else rejected.push(name);
  }
  for (const name of COLOR_PARAMS) {
    if (source[name] === undefined) continue;
    const result = validateColor(source[name]);
    if (result.ok) params[name] = result.value;
    else rejected.push(name);
  }
  // Қабаттардың жоспары: мәтіні оқылса, біркелкі түрде сақталады; бүлінген болса, қабылданбайды.
  if (source.plans !== undefined) {
    const text = typeof source.plans === 'string' && source.plans.length <= MAX_PLANS_TEXT ? source.plans : null;
    const plans = text === null ? null : parsePlans(text);
    if (plans) params.plans = formatPlans(plans);
    else rejected.push('plans');
  }
  // Жалғанған бөліктер: дәл сол сияқты.
  if (source.annexes !== undefined) {
    const text = typeof source.annexes === 'string' && source.annexes.length <= MAX_ANNEX_TEXT ? source.annexes : null;
    const list = text === null ? null : parseAnnexes(text);
    if (list) params.annexes = formatAnnexes(list);
    else rejected.push('annexes');
  }
  // Бұрын сақталған жобалар мен сілтемелер: «balconyRows: 'all'» — «әр қабатта» деген таңдау еді.
  if (source.balconyTo === undefined && source.balconyRows === 'all') params.balconyTo = BALCONY_TOP;
  return { params, rejected };
}
