// Беттің басқарушысы: панельдегі басқару элементтері, тіл, батырмалар және 3D көрініспен байланыс.

import {
  BALCONY_TOP,
  CHOICES,
  DEFAULTS,
  FIGURE_HEIGHT,
  LIMITS,
  balconyFloors,
  balconyToValue,
  buildHouse,
  floorTrees,
  layoutAttic,
  layoutExtras,
  layoutRooms,
  layoutSite,
  SUN_DAY,
  sunDirection,
  layoutOpenings,
  normalizeParams,
  parseNumber,
  quantities,
  validateColor,
  validateParam,
} from './house.js';
import {
  DEFAULT_DEPTH,
  MAX_ANNEX,
  MAX_ANNEXES,
  MIN_ANNEX,
  annexRect,
  formatAnnexes,
  nextAnnexId,
  parseAnnexes,
  partsAt,
  placeAnnexes,
  sideSpan,
} from './annex.js';
import {
  PARTITION,
  ROOM_KEYS,
  canResize,
  copyToFloors,
  floorOf,
  mergeRoom,
  moveWall,
  rectAt,
  resizeRoom,
  setRoomKey,
  splitRoom,
  swapRooms,
  wallRange,
  withFloor,
  withoutAnnex,
} from './floorplan.js';
import { DEFAULT_LANG, LANGS, formatNumber, translate } from './i18n.js';
import { sheets } from './draw2d.js';
import { deleteProject, listProjects, loadProject, saveProject } from './projects.js';
import { decodeParams, shareUrl } from './share.js';
import { createHistory, historyAction } from './history.js';
import { applyBuilding } from './buildings.js';
import { applyStyle } from './styles.js';
import { GRID, joinStrokes, matchSketch, planCells, straighten, strokeToCells } from './sketch.js';
import { parseDescription } from './parse.js';
import { fallbackLang, recognizer, speechLang, spokenNumbers, voiceErrorKey } from './voice.js';
import { fitScale, renderSheet } from './svg.js';

const STORE_KEY = '3d-ai:v1';
const ERROR_KEYS = {
  number: 'errNumber',
  integer: 'errInteger',
  precision: 'errPrecision',
  range: 'errRange',
};

// Шатыр түрлерінің белгішелері (24×24, сызықпен салынған).
const ROOF_ICONS = {
  flat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h18M5 9v11h14V9"/></svg>',
  gable: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5M5 10v10h14V10"/></svg>',
  hip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 8 5h8l5 6.5M5 10v10h14V10"/></svg>',
};

// Жоспар пішінінің белгішелері (үстінен қарағанда, қанат төменге — алға қарай шығады).
const PLAN_ICONS = {
  rect: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16v10H4z"/></svg>',
  l: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14h-6v-7H4z"/></svg>',
  t: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v7h-5v7H9v-7H4z"/></svg>',
  u: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14h-5v-7H9v7H4z"/></svg>',
};

const WALL_SWATCHES = [
  ['#f2f2ee', 'colorWhite'],
  ['#e3d6c1', 'colorSand'],
  ['#c4c9cc', 'colorGrey'],
  ['#b0603f', 'colorBrick'],
  ['#9c7650', 'colorWood'],
];
const PLINTH_SWATCHES = [
  ['#8d9094', 'colorStone'],
  ['#5c6066', 'colorGraphite'],
  ['#7a5a45', 'colorBrown'],
  ['#d6c7ad', 'colorSand'],
  ['#a9543a', 'colorBrick'],
];
const ROOF_SWATCHES = [
  ['#4b5258', 'colorGraphite'],
  ['#8e3b2f', 'colorTile'],
  ['#6b4a35', 'colorBrown'],
  ['#3f5a4c', 'colorGreen'],
  ['#2f4a6d', 'colorBlue'],
];

const hasDoor = (p) => p.doorWall !== 'none';
const hasBalcony = (p) => p.balconyWall !== 'none';
const hasTerrace = (p) => p.terraceWall !== 'none';
const hasGarage = (p) => p.garageSide !== 'none';
const hasAttic = (p) => p.attic !== 'none';
const hasSection = (p) => p.section !== 'none';
const hasRooms = (p) => p.rooms !== 'none';
const hasSite = (p) => p.site !== 'none';

// Панельдің бөлімдері. Жаңа параметр қосу үшін осы тізімге бір жол қосу жеткілікті.
// half — өріс жарты енді алады (екеуі қатар тұрады).
// when — элемент қашан көрінетінін анықтайды (мысалы, жазық шатырда еңіс бұрышы жоқ).
// warnings — осы бөлімде қандай ескертулер көрсетілетіні (house.js → layoutOpenings).
const SECTIONS = [
  {
    title: 'sectionBuilding',
    note: 'buildingNote',
    items: [
      { kind: 'choice', name: 'building', grid: true },
      { kind: 'choice', name: 'style', grid: true },
    ],
  },
  {
    title: 'panelTitle',
    warnings: 'shape',
    items: [
      { kind: 'number', name: 'length', unit: 'unitM', half: true },
      { kind: 'number', name: 'width', unit: 'unitM', half: true },
      { kind: 'number', name: 'floors', half: true },
      { kind: 'number', name: 'floorHeight', unit: 'unitM', half: true },
      { kind: 'number', name: 'plinthHeight', unit: 'unitM', half: true },
      { kind: 'choice', name: 'planShape', icons: PLAN_ICONS },
      { kind: 'choice', name: 'wingSide', when: (p) => p.planShape === 'l' },
      { kind: 'number', name: 'wingLength', unit: 'unitM', half: true, when: (p) => p.planShape !== 'rect' },
      { kind: 'number', name: 'wingWidth', unit: 'unitM', half: true, when: (p) => p.planShape !== 'rect' },
    ],
  },
  {
    title: 'sectionRoof',
    items: [
      { kind: 'choice', name: 'roofType', icons: ROOF_ICONS },
      { kind: 'choice', name: 'ridge', when: (p) => p.roofType === 'gable' },
      { kind: 'number', name: 'roofPitch', unit: 'unitDeg', half: true, when: (p) => p.roofType !== 'flat' },
      { kind: 'number', name: 'roofOverhang', unit: 'unitM', half: true },
    ],
  },
  {
    title: 'sectionWindows',
    note: 'windowsNote',
    warnings: 'windows',
    items: [
      { kind: 'number', name: 'windowsFront', half: true },
      { kind: 'number', name: 'windowsBack', half: true },
      { kind: 'number', name: 'windowsLeft', half: true },
      { kind: 'number', name: 'windowsRight', half: true },
      { kind: 'number', name: 'windowWidth', unit: 'unitM', half: true },
      { kind: 'number', name: 'windowHeight', unit: 'unitM', half: true },
      { kind: 'number', name: 'windowSill', unit: 'unitM', half: true },
    ],
  },
  {
    title: 'sectionEntrance',
    warnings: 'door',
    items: [
      { kind: 'choice', name: 'doorWall' },
      { kind: 'choice', name: 'doorPosition', when: hasDoor },
      { kind: 'number', name: 'doorWidth', unit: 'unitM', half: true, when: hasDoor },
      { kind: 'number', name: 'doorHeight', unit: 'unitM', half: true, when: hasDoor },
      { kind: 'choice', name: 'porch', when: hasDoor },
    ],
  },
  {
    title: 'sectionExtras',
    warnings: 'extras',
    items: [
      { kind: 'choice', name: 'balconyWall' },
      { kind: 'choice', name: 'balconyPosition', when: hasBalcony },
      { kind: 'number', name: 'balconyWidth', unit: 'unitM', half: true, when: hasBalcony },
      { kind: 'number', name: 'balconyDepth', unit: 'unitM', half: true, when: hasBalcony },
      { kind: 'number', name: 'balconyFloor', half: true, when: hasBalcony },
      { kind: 'number', name: 'balconyTo', half: true, when: (p) => hasBalcony(p) && p.floors > 2 },
      { kind: 'choice', name: 'terraceWall' },
      { kind: 'choice', name: 'terraceCover', when: hasTerrace },
      { kind: 'number', name: 'terraceWidth', unit: 'unitM', half: true, when: hasTerrace },
      { kind: 'number', name: 'terraceDepth', unit: 'unitM', half: true, when: hasTerrace },
    ],
  },
  {
    title: 'sectionAttic',
    warnings: 'attic',
    items: [
      { kind: 'choice', name: 'attic' },
      { kind: 'number', name: 'atticCount', half: true, when: hasAttic },
      { kind: 'number', name: 'atticWidth', unit: 'unitM', half: true, when: hasAttic },
      { kind: 'number', name: 'atticHeight', unit: 'unitM', half: true, when: hasAttic },
      { kind: 'choice', name: 'chimney' },
    ],
  },
  {
    title: 'sectionGarage',
    warnings: 'garage',
    items: [
      { kind: 'choice', name: 'garageSide' },
      { kind: 'choice', name: 'garageRoof', when: hasGarage },
      { kind: 'number', name: 'garageWidth', unit: 'unitM', half: true, when: hasGarage },
      { kind: 'number', name: 'garageDepth', unit: 'unitM', half: true, when: hasGarage },
    ],
  },
  {
    title: 'sectionRooms',
    items: [
      { kind: 'choice', name: 'rooms' },
      { kind: 'number', name: 'roomCount', half: true, when: hasRooms },
      { kind: 'action', name: 'planEdit', run: () => openPlanEdit() },
    ],
    note: 'roomsNote',
  },
  {
    title: 'sectionSite',
    warnings: 'site',
    items: [
      { kind: 'choice', name: 'site' },
      { kind: 'number', name: 'plotLength', unit: 'unitM', half: true, when: hasSite },
      { kind: 'number', name: 'plotWidth', unit: 'unitM', half: true, when: hasSite },
      { kind: 'choice', name: 'fence', when: hasSite },
      { kind: 'number', name: 'trees', half: true, when: hasSite },
    ],
  },
  {
    title: 'sectionSun',
    items: [
      { kind: 'choice', name: 'city' },
      { kind: 'choice', name: 'facing' },
      { kind: 'number', name: 'month', half: true },
      { kind: 'number', name: 'hour', half: true },
    ],
    note: 'sunNote',
  },
  {
    title: 'sectionView',
    items: [
      { kind: 'choice', name: 'section' },
      { kind: 'number', name: 'sectionAt', unit: 'unitPercent', when: hasSection },
      { kind: 'number', name: 'explode', unit: 'unitPercent' },
    ],
    note: 'sectionNote',
  },
  {
    title: 'sectionColors',
    items: [
      { kind: 'choice', name: 'wallTexture' },
      { kind: 'choice', name: 'roofTexture' },
      { kind: 'color', name: 'wallColor', swatches: WALL_SWATCHES },
      { kind: 'color', name: 'roofColor', swatches: ROOF_SWATCHES },
      { kind: 'color', name: 'plinthColor', swatches: PLINTH_SWATCHES },
    ],
  },
];
const ITEMS = SECTIONS.flatMap((section) => section.items);
const NUMBER_ITEMS = ITEMS.filter((item) => item.kind === 'number');

const state = {
  lang: DEFAULT_LANG,
  params: { ...DEFAULTS },
  errors: {},
  rotating: false,
  check: null, // 3D модельден өлшенген нәтиже
  drawing: false, // 2D сызба көрсетіліп тұр ма
  sheet: 'facade-front', // таңдалған парақ
  status: 'loading', // экран ортасындағы хабардың кілті; null болса, хабар жоқ
};
let view = null; // 3D көрініс (scene.js) жүктелгенше null
let history = null; // өзгерістердің тізбегі (Ctrl+Z үшін)

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const t = (key, vars) => translate(state.lang, key, vars);
const fmt = (value, decimals = 2) => formatNumber(value, state.lang, decimals);
const template = (id) => document.getElementById(id).content.firstElementChild.cloneNode(true);
const fieldOf = (name) => $(`.field[data-param="${name}"]`);

// Өрістегі сан: артық нөлсіз және тілге сай бөлгішпен (10,5 немесе 10.5).
function inputText(value) {
  const text = String(Math.round(value * 100) / 100);
  return state.lang === 'en' ? text : text.replace('.', ',');
}

// Өрісте көрінетін мән. «Қай қабатқа дейін» — нақты салынған соңғы балкон:
// ол үйдің қабат санынан аспайды («ең жоғарғыға дейін» болса, ең жоғарғы қабаттың нөмірі көрінеді).
function shownValue(name) {
  return name === 'balconyTo' ? balconyFloors(state.params).to : state.params[name];
}

// Өрістің ең үлкен мәні: балконның қабаттары үйдің қабат санынан аспайды.
function topOf(name) {
  const { min, max } = LIMITS[name];
  const floorOf = name === 'balconyFloor' || name === 'balconyTo';
  return floorOf ? Math.max(min, Math.min(max, state.params.floors)) : max;
}

// Қабат саны не «қай қабаттан» өзгерсе, «қай қабатқа дейін» өрісі де жаңарады
// (егер адам дәл қазір соны жазып отырмаса).
function syncBalconyTo(changed) {
  if (changed !== 'floors' && changed !== 'balconyFloor') return;
  const input = document.getElementById('f-balconyTo');
  if (!input) return;
  if (document.activeElement !== input && !state.errors.balconyTo) input.value = inputText(shownValue('balconyTo'));
  renderNumberField('balconyTo');
  renderNumberField('balconyFloor');
}

function sizeText({ length, width, height }) {
  return `${fmt(length)} × ${fmt(width)} × ${fmt(height)} ${t('unitM')}`;
}

function roofText() {
  const { roofType, roofPitch } = state.params;
  const name = t(`roofType_${roofType}`);
  return roofType === 'flat' ? name : `${name}, ${roofPitch}${t('unitDeg')}`;
}

// ---- Сақтау ----

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
    if (!saved) return;
    if (LANGS.includes(saved.lang)) state.lang = saved.lang;
    state.params = normalizeParams(saved.params).params;
  } catch {
    // Сақталған мән жоқ немесе браузер рұқсат бермейді: бастапқы мәндермен ашамыз.
  }
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ lang: state.lang, params: state.params }));
  } catch {
    // Сақтау мүмкін болмаса да, бет жұмыс істей береді.
  }
}

// ---- Панельді құру ----

function buildNumber(item) {
  const field = template('tpl-number');
  const input = $('input', field);
  const id = `f-${item.name}`;
  input.id = id;
  input.name = item.name;
  input.inputMode = LIMITS[item.name].integer ? 'numeric' : 'decimal';
  input.setAttribute('aria-describedby', `r-${item.name} e-${item.name}`);
  const label = $('label', field);
  label.htmlFor = id;
  label.dataset.i18n = item.name;
  $('.range', field).id = `r-${item.name}`;
  $('.error', field).id = `e-${item.name}`;
  if (item.unit) $('.unit', field).dataset.i18n = item.unit;

  input.addEventListener('input', () => applyNumber(item.name, input.value, false));
  input.addEventListener('blur', () => {
    applyNumber(item.name, input.value, true);
    if (!state.errors[item.name]) input.value = inputText(shownValue(item.name));
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    step(item.name, event.key === 'ArrowUp' ? 1 : -1);
  });
  for (const button of $$('.step', field)) {
    button.addEventListener('click', () => step(item.name, Number(button.dataset.dir)));
  }
  return field;
}

function buildChoice(item) {
  const field = template('tpl-choice');
  $('legend', field).dataset.i18n = item.name;
  const group = $('.segmented', field);
  if (item.grid) group.classList.add('grid');
  for (const value of CHOICES[item.name]) {
    const option = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = item.name;
    input.value = value;
    input.addEventListener('change', () => setParam(item.name, value));
    const text = document.createElement('span');
    text.dataset.i18n = `${item.name}_${value}`;
    option.append(input);
    if (item.icons?.[value]) option.insertAdjacentHTML('beforeend', item.icons[value]);
    option.append(text);
    group.append(option);
  }
  return field;
}

function buildColor(item) {
  const field = template('tpl-color');
  $('legend', field).dataset.i18n = item.name;
  const list = $('.swatches', field);
  for (const [hex, key] of item.swatches) {
    const swatch = document.createElement('label');
    swatch.className = 'swatch';
    swatch.style.setProperty('--swatch', hex);
    swatch.dataset.i18nTitle = key;
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = item.name;
    input.value = hex;
    input.dataset.i18nAria = key;
    input.addEventListener('change', () => setParam(item.name, hex));
    swatch.append(input);
    list.append(swatch);
  }

  // Тізімде жоқ түсті таңдау: браузердің түс таңдағышы.
  const custom = document.createElement('label');
  custom.className = 'swatch custom';
  custom.dataset.i18nTitle = 'colorCustom';
  const picker = document.createElement('input');
  picker.type = 'color';
  picker.dataset.i18nAria = 'colorCustom';
  picker.addEventListener('input', () => {
    const result = validateColor(picker.value);
    if (result.ok) setParam(item.name, result.value);
  });
  custom.append(picker);
  list.append(custom);
  return field;
}

// Панельдегі батырма (параметр емес, әрекет): мысалы, «Жоспарды өзгерту».
function buildAction(item) {
  const field = document.createElement('div');
  field.className = 'field';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'panel-action';
  button.id = `a-${item.name}`;
  button.dataset.i18n = item.name;
  button.addEventListener('click', () => item.run());
  field.append(button);
  return field;
}

function buildPanel() {
  const form = $('#controls');
  form.addEventListener('submit', (event) => event.preventDefault());
  for (const section of SECTIONS) {
    const node = template('tpl-section');
    $('h2', node).dataset.i18n = section.title;
    const body = $('.section-body', node);
    if (section.note) {
      const note = document.createElement('p');
      note.className = 'section-note';
      note.dataset.i18n = section.note;
      body.append(note);
    }
    for (const item of section.items) {
      const builders = { number: buildNumber, choice: buildChoice, color: buildColor, action: buildAction };
      const field = builders[item.kind](item);
      field.dataset.param = item.name;
      if (item.half) field.classList.add('half');
      body.append(field);
    }
    if (section.warnings) {
      const list = document.createElement('div');
      list.className = 'warnings';
      list.dataset.topic = section.warnings;
      list.setAttribute('aria-live', 'polite');
      body.append(list);
    }
    form.append(node);
  }
}

// ---- Көрсету ----

function errorText(name, reason) {
  const { min, max } = LIMITS[name];
  const example = reason === 'precision' ? 10.25 : DEFAULTS[name];
  return t(ERROR_KEYS[reason], {
    min: inputText(min),
    max: inputText(max),
    example: inputText(example),
  });
}

function renderNumberField(name) {
  const field = fieldOf(name);
  const { min } = LIMITS[name];
  const max = topOf(name);
  const unitKey = NUMBER_ITEMS.find((item) => item.name === name)?.unit;
  const unit = unitKey === 'unitDeg' ? t(unitKey) : unitKey ? ` ${t(unitKey)}` : '';
  $('.range', field).textContent = `${inputText(min)}–${inputText(max)}${unit}`;
  for (const button of $$('.step', field)) {
    const action = button.dataset.dir === '-1' ? 'stepDown' : 'stepUp';
    button.setAttribute('aria-label', `${t(name)}: ${t(action)}`);
  }

  const reason = state.errors[name];
  const message = $('.error', field);
  field.toggleAttribute('data-invalid', Boolean(reason));
  $('input', field).setAttribute('aria-invalid', String(Boolean(reason)));
  message.hidden = !reason;
  message.textContent = reason ? errorText(name, reason) : '';
}

// Сандық өрістердің мәнін күйге сәйкестендіреді (жоба ашылғанда немесе қалпына келтіргенде).
function renderNumbers() {
  for (const item of NUMBER_ITEMS) {
    const input = $('input', fieldOf(item.name));
    input.value = inputText(shownValue(item.name));
    renderNumberField(item.name);
  }
}

// Таңдау батырмалары мен түстерді күйге сәйкестендіреді, қажет емес элементтерді жасырады.
function renderControls() {
  for (const item of ITEMS) {
    const field = fieldOf(item.name);
    field.hidden = item.when ? !item.when(state.params) : false;
    const value = state.params[item.name];
    if (item.kind === 'choice') {
      for (const input of $$('input', field)) input.checked = input.value === value;
    } else if (item.kind === 'color') {
      let listed = false;
      for (const input of $$('input[type="radio"]', field)) {
        input.checked = input.value === value;
        listed ||= input.checked;
      }
      const custom = $('.swatch.custom', field);
      custom.toggleAttribute('data-active', !listed);
      custom.style.setProperty('--swatch', value);
      $('input[type="color"]', field).value = value;
    }
  }
}

// Сыймай қалған терезе, есік, балкон немесе терраса туралы ескертулер.
function renderWarnings() {
  const house = buildHouse(state.params);
  const layout = layoutOpenings(state.params, house);
  const extras = layoutExtras(state.params, house, layout);
  const warnings = [
    ...house.plan.warnings,
    ...layout.warnings,
    ...extras.warnings,
    ...layoutAttic(state.params, house).warnings,
    ...(layoutSite(state.params, house, layout, extras)?.warnings ?? []),
  ];
  const value = (key, raw) => {
    if (key === 'wall') return t(`wall_${raw}`);
    if (key === 'width' || key === 'height' || key === 'depth') return fmt(raw); // өлшем әрдайым 10,00 түрінде
    return Number.isInteger(raw) ? String(raw) : fmt(raw);
  };
  for (const list of $$('.warnings')) {
    const items = warnings
      .filter((warning) => warning.topic === list.dataset.topic)
      .map((warning) => {
        const vars = Object.fromEntries(Object.entries(warning.vars).map(([key, raw]) => [key, value(key, raw)]));
        const line = document.createElement('p');
        line.textContent = t(warning.key, vars);
        return line;
      });
    list.replaceChildren(...items);
  }
}

function renderStatus() {
  const status = $('#status');
  status.hidden = !state.status;
  status.textContent = state.status ? t(state.status) : '';
  status.dataset.kind = state.status === 'loading' ? 'info' : 'error';
}

// Бөлменің аты: «Жатын бөлме 2» (бірнешеу болса, нөмірленеді).
function roomName(room) {
  return room.index ? `${t(room.key)} ${room.index}` : t(room.key);
}

// 3D көріністегі бөлме жазуы: аты және ауданы (екі жол).
function roomText(room) {
  return `${roomName(room)}\n${fmt(room.area)} ${t('unitM2')}`;
}

// Кіреберістің қысқаша сипаты: сатылар саны мен биіктігі, шатырша.
function porchText(porch) {
  const parts = [];
  if (porch.risers > 0) parts.push(t('porchSteps', { count: porch.risers, rise: fmt(porch.rise) }));
  if (porch.canopy) parts.push(t('porchCanopy'));
  return parts.join(', ') || t('porch_none');
}

// Штамптағы жол: мәні жоқ болса, жол жасырылады.
function stampRow(id, text) {
  const cell = $(`#v-${id}`);
  cell.closest('tr').hidden = !text;
  cell.textContent = text ?? '';
}

// Штамп: қабырғалар, шатыр, жалпы биіктік, жапсарлас бөліктер, аудан, көлем және модель өлшемінің тексерісі.
function renderStamp() {
  $('#stamp-title').textContent = t(`drawingName_${state.params.building ?? 'house'}`);
  const house = buildHouse(state.params);
  const amounts = quantities(house);
  const m = t('unitM');
  $('#v-overall').textContent = sizeText(house.extent);
  $('#v-roof').textContent = roofText();
  $('#v-total').textContent = `${fmt(house.top)} ${m}`;
  $('#v-plinth').textContent = `${fmt(house.base)} ${m}`;
  const layout = layoutOpenings(state.params, house);
  const { windowCount, door } = layout;
  $('#v-windows').textContent = String(windowCount);
  $('#v-door').textContent = door
    ? `${t(`wall_${door.wall}`)}, ${fmt(door.width)} × ${fmt(door.height)} ${m}`
    : t('doorWall_none');
  const extras = layoutExtras(state.params, house, layout);
  const { porch, balcony, terrace, garage } = extras;
  stampRow('porch', porch && porchText(porch));
  stampRow(
    'balcony',
    balcony &&
      `${t(`wall_${balcony.wall}`)}, ${
        balcony.count > 1
          ? t('floorRange', { from: balcony.floor, to: balcony.lastFloor, count: balcony.count })
          : t('floorN', { n: balcony.floor })
      }, ${fmt(balcony.width)} × ${fmt(balcony.depth)} ${m}`,
  );
  stampRow(
    'terrace',
    terrace &&
      `${t(`wall_${terrace.wall}`)}, ${fmt(terrace.width)} × ${fmt(terrace.depth)} ${m} (${fmt(terrace.area)} ${t('unitM2')}), ` +
        t(`terraceCover_${terrace.covered ? 'covered' : 'open'}`).toLowerCase(),
  );
  stampRow(
    'garage',
    garage &&
      `${t(`wall_${garage.side}`)}, ${fmt(garage.width)} × ${fmt(garage.depth)} ${m} (${fmt(garage.area)} ${t('unitM2')}), ` +
        t(`garageRoof_${garage.roof}`).toLowerCase(),
  );
  // Күн: қала, күні, сағаты және күннің биіктігі мен азимуты.
  const sun = sunDirection(state.params);
  const date = `${SUN_DAY}.${String(state.params.month).padStart(2, '0')}`;
  const clock = `${String(state.params.hour).padStart(2, '0')}:00`;
  // Жер телімі: ауданы, қоршауы, ағаштары.
  const site = layoutSite(state.params, house, layout, extras);
  stampRow(
    'site',
    site &&
      `${fmt(site.plot.length)} × ${fmt(site.plot.width)} ${m} (${fmt(site.area)} ${t('unitM2')}), ` +
        `${t(`fence_${site.fence}`).toLowerCase()}, ${t('treesN', { count: site.treeCount })}`,
  );
  $('#v-material').textContent = `${t(`wallTexture_${state.params.wallTexture}`)} / ${t(
    `roofTexture_${state.params.roofTexture}`,
  )}`;
  $('#v-sun').textContent = sun.up
    ? `${t(`city_${state.params.city}`)}, ${date}, ${clock} — ${fmt(sun.altitude)}° / ${fmt(sun.azimuth)}°`
    : `${t(`city_${state.params.city}`)}, ${date}, ${clock} — ${t('sunNight')}`;

  // Бөлмелер: әр қабат жеке жолда, аты мен ауданы.
  const plan = layoutRooms(state.params, house, layout);
  const roomsRow = $('#stamp-rooms');
  roomsRow.hidden = !plan;
  $('#v-net-area').closest('tr').hidden = !plan;
  if (plan) {
    const cell = $('#v-rooms');
    cell.textContent = '';
    for (const floor of plan.floors) {
      const line = document.createElement('div');
      line.textContent = `${t('floorN', { n: floor.level })}: ${floor.rooms
        .map((room) => `${roomName(room)} ${fmt(room.area)}`)
        .join(' · ')} ${t('unitM2')}`;
      cell.append(line);
    }
    $('#v-net-area').textContent = `${fmt(plan.netArea)} ${t('unitM2')}`;
  }

  // Құрылыс ауданы: үй мен жапсарлас гараж жерде алып тұрған аудан.
  const roofItems = layoutAttic(state.params, house);
  stampRow(
    'attic',
    roofItems.attic &&
      `${t(`attic_${roofItems.attic.kind}`)} × ${roofItems.attic.count}, ${fmt(roofItems.attic.width)} × ${fmt(roofItems.attic.height)} ${m}`,
  );
  stampRow('chimney', roofItems.chimney && `${t(`chimney_${roofItems.chimney.place}`)}, ${fmt(roofItems.chimney.top)} ${m}`);
  $('#v-footprint').textContent = `${fmt(amounts.footprint + (garage?.area ?? 0))} ${t('unitM2')}`;
  $('#v-floor-area').textContent = `${fmt(amounts.floorArea)} ${t('unitM2')}`;
  $('#v-volume').textContent = `${fmt(amounts.volume)} ${t('unitM3')}`;
  $('#viewport').setAttribute('aria-label', `${t('viewLabel')}: ${sizeText(house.extent)}`);

  const row = $('#check');
  row.hidden = !state.check;
  if (!state.check) return;
  const { matches, measured } = state.check;
  row.dataset.state = matches ? 'ok' : 'bad';
  $('#check-mark').textContent = matches ? '✓' : '!';
  $('#check-text').textContent = matches
    ? t('checkOk')
    : t('checkBad', { measured: `${sizeText(measured)}, ${fmt(measured.top)} ${t('unitM')}` });
}

function renderTexts() {
  document.documentElement.lang = state.lang;
  for (const element of $$('[data-i18n]')) element.textContent = t(element.dataset.i18n);
  for (const element of $$('[data-i18n-aria]')) {
    element.setAttribute('aria-label', t(element.dataset.i18nAria));
  }
  for (const element of $$('[data-i18n-title]')) element.title = t(element.dataset.i18nTitle);
  for (const element of $$('[data-i18n-placeholder]')) element.placeholder = t(element.dataset.i18nPlaceholder);
  for (const button of $$('.lang button')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === state.lang));
  }

  const touch = window.matchMedia('(pointer: coarse)').matches;
  $('#hint-control').textContent = t(touch ? 'hintTouch' : 'hintMouse');
  $('#hint-keys').hidden = touch;
  $('#hint-figure').textContent = t('hintFigure', { height: fmt(FIGURE_HEIGHT) });
  $('#rotate').textContent = t(state.rotating ? 'rotateStop' : 'rotateStart');

  for (const item of NUMBER_ITEMS) renderNumberField(item.name);
  renderWarnings();
  renderStatus();
  renderStamp();
  if (state.drawing) renderDrawing();
  renderPlanEdit();
}

// Өлшем жазуы: мәні метрмен → «10,00 м» (тілге сай).
const labelFormat = (value) => `${fmt(value)} ${t('unitM')}`;

// ---- Өзгерістер ----

// Модельді қазіргі параметрлермен қайта салып, штампты жаңартады.
function refresh() {
  if (view) state.check = view.update(state.params, labelFormat);
  renderWarnings();
  renderStamp();
  if (state.drawing) renderDrawing();
  renderPlanEdit();
}

function setParam(name, value) {
  if (state.params[name] === value) return;
  // Ғимараттың түрі ауысса, сол түрдің дайын жиынтығы түгел қойылады.
  if (name === 'building' || name === 'style') {
    // Түр ауысса, сол түрдің жиынтығы қойылады да, үстіне таңдалған стиль жағылады.
    state.params =
      name === 'building'
        ? applyStyle(applyBuilding(state.params, value), state.params.style)
        : applyStyle(state.params, value);
    state.errors = {};
    history.push(state.params);
    save();
    refresh();
    renderControls();
    renderNumbers();
    view?.playBuild?.();
    return;
  }
  state.params[name] = value;
  history.push(state.params);
  save();
  refresh();
  renderControls();
  syncBalconyTo(name);
}

// ---- Артқа және алға қайтару ----

// Тізбектегі күйді экранға шығарады.
function applyHistory(params) {
  if (!params) {
    toast(t('historyEmpty'));
    return;
  }
  state.params = params;
  state.errors = {};
  save();
  renderControls();
  renderNumbers();
  refresh();
}

function bindHistory() {
  document.addEventListener('keydown', (event) => {
    const action = historyAction(event);
    if (!action) return;
    // Жобаның аты мен сілтеме жазылатын жолдарда браузердің өз «артқа қайтаруы» қалсын.
    // Үйдің өрістерінде (олар да мәтін өрісі) Ctrl+Z модельді қайтаруы керек, сондықтан
    // браузердің әрекетін тоқтатамыз: әйтпесе өрістегі мәтін ғана өзгеріп, модель адасып қалады.
    if (event.target.closest?.('.project-save, .share-url')) return;
    event.preventDefault();
    applyHistory(action === 'undo' ? history.undo() : history.redo());
  });
}

// Өрістегі мәтінді тексереді. Дұрыс болса, модель бірден жаңарады.
// Қате хабары жазып жатқанда емес, өрістен шыққанда шығады (немесе бұрыннан көрініп тұрса жаңарады).
function applyNumber(name, text, showError) {
  const result = validateParam(name, text);
  if (result.ok) {
    delete state.errors[name];
    // «Қай қабатқа дейін» ең жоғарғы қабатқа жетсе, «ең жоғарғыға дейін» болып сақталады:
    // кейін қабат қосылса, балкондар да бірге қосылады.
    const value = name === 'balconyTo' ? balconyToValue(result.value, state.params.floors) : result.value;
    setParam(name, value);
  } else if (showError || state.errors[name]) {
    state.errors[name] = result.reason;
  }
  renderNumberField(name);
}

function step(name, direction) {
  const { min, step: amount } = LIMITS[name];
  const next = Math.round((shownValue(name) + direction * amount) * 100) / 100;
  const input = $(`#f-${name}`);
  input.value = inputText(Math.min(topOf(name), Math.max(min, next)));
  applyNumber(name, input.value, true);
}

function bindLanguage() {
  for (const button of $$('.lang button')) {
    button.addEventListener('click', () => {
      state.lang = button.dataset.lang;
      save();
      for (const item of NUMBER_ITEMS) {
        if (!state.errors[item.name]) $(`#f-${item.name}`).value = inputText(shownValue(item.name));
      }
      renderTexts();
      view?.setFormat(labelFormat);
      view?.setRoomText(roomText);
    });
  }
}

// ---- Көрініс, айналдыру, жүктеу ----

function setRotating(on) {
  state.rotating = on;
  view?.setRotating(on);
  const rotate = $('#rotate');
  rotate.setAttribute('aria-pressed', String(on));
  rotate.textContent = t(on ? 'rotateStop' : 'rotateStart');
}

// Қай дайын көрініс таңдалғанын белгілейді; null — пайдаланушы көріністі өзі бұрды.
function markView(name) {
  for (const button of $$('.views button')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === name));
  }
}

// ---- Үйді сөзбен сипаттау ----

// Түсінілген параметрді адам оқитын мәтінге айналдырады: «2 қабат», «Шатыр: Төрт еңісті».
function describeParam({ name, value }) {
  if (name in CHOICES) return `${t(name)}: ${t(`${name}_${value}`)}`;
  if (name === 'balconyTo' && value === BALCONY_TOP) return `${t(name)}: ${t('balconyTop')}`;
  const unit = NUMBER_ITEMS.find((item) => item.name === name)?.unit;
  const number = LIMITS[name].integer ? String(value) : fmt(value);
  return `${t(name)}: ${number}${unit ? ` ${t(unit)}` : ''}`;
}

// Түсінілген параметрлерді модельге қолданады да, ғимаратты көз алдында тұрғызады.
function applyDescribed(params) {
  // Ғимараттың түрі айтылса, алдымен сол түрдің жиынтығы қойылады,
  // сосын адам нақты айтқан сандар оның үстіне жазылады.
  let next = { ...state.params };
  if (params.building && params.building !== next.building) next = applyBuilding(next, params.building);
  if (params.style && params.style !== next.style) next = applyStyle(next, params.style);
  // Түсінілгендерін ғана өзгертеміз, қалғаны бұрынғы күйінде қалады.
  state.params = { ...next, ...params };
  // «Балкон 2-қабаттан 9-қабатқа дейін» тоғыз қабатты үйде — «ең жоғарғы қабатқа дейін» дегені.
  if (params.balconyTo !== undefined) {
    state.params.balconyTo = balconyToValue(params.balconyTo, state.params.floors);
  }
  state.errors = {};
  history.push(state.params);
  save();
  renderControls();
  renderNumbers();
  refresh();
  view?.playBuild?.();
}

// AI жауабындағы қатенің мәтіні.
const AI_ERRORS = {
  key: 'describeAiOff',
  auth: 'describeAiKeyBad',
  limit: 'describeAiLimit',
  nothing: 'describeNothing',
  text: 'describeNothing',
};

// Серверге сипаттаманы жібереді. Нәтиже: { params, found } немесе { error }.
async function askServer(text) {
  try {
    const response = await fetch('/api/describe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return { error: payload.error ?? 'api' };
    return { params: payload.params ?? {}, found: payload.found ?? [] };
  } catch {
    return { error: 'network' };
  }
}

// ---- Дауыспен сипаттау ----

// Микрофон. Браузерде дауыс тану болмаса, батырма мүлде көрінбейді.
// Айтылған сөз өріске жазылады да, аяқталған соң модель бірден құрылады.
function bindVoice({ field, show, run }) {
  const button = $('#voice');
  const Recognition = recognizer(window);
  if (!Recognition) return;

  button.hidden = false;
  let listening = null; // жұмыс істеп тұрған тану
  let code = speechLang(state.lang);
  let retried = false;

  const stop = () => {
    // Алдымен белгіні өшіреміз: тоқтату «end» оқиғасын шақырады, ол қайта кірмеуі керек.
    const current = listening;
    listening = null;
    button.setAttribute('aria-pressed', 'false');
    current?.stop();
  };

  const start = () => {
    const speech = new Recognition();
    speech.lang = code;
    speech.continuous = false;
    speech.interimResults = true;
    speech.maxAlternatives = 1;

    speech.addEventListener('result', (event) => {
      let text = '';
      let final = false;
      for (const item of event.results) {
        text += item[0].transcript;
        if (item.isFinal) final = true;
      }
      field.value = spokenNumbers(text);
      if (final) {
        stop();
        run();
      }
    });

    speech.addEventListener('error', (event) => {
      stop();
      // Қазақшаны танымайтын браузерде орысшаға бір рет ауысып көреміз.
      const next = fallbackLang(code);
      if (event.error === 'language-not-supported' && next && !retried) {
        retried = true;
        code = next;
        show(t('voiceLang'), true);
        start();
        return;
      }
      show(t(voiceErrorKey(event.error)), true);
    });

    speech.addEventListener('end', () => {
      if (listening === speech) stop();
    });

    listening = speech;
    button.setAttribute('aria-pressed', 'true');
    show(t('voiceListening'), true);
    speech.start();
  };

  button.addEventListener('click', () => {
    if (listening) {
      stop();
      return;
    }
    // Тіл ауысса, тану тілі де ауысады.
    code = speechLang(state.lang);
    retried = false;
    field.value = '';
    try {
      start();
    } catch {
      show(t('voiceError'), true);
      stop();
    }
  });
}

// ---- Жоспарды қолмен сызу ----

// Қаламмен (немесе тінтуірмен, саусақпен) жоспардың сұлбасын сызатын тақта.
// Қаламды көтеріп, бірнеше рет сызуға болады: бәрі бір сұлба болып қосылады.
// Қолыңды көтергенде сызық түзеліп, тақтада нақты қандай жоспар салынатыны көрсетіледі.
function bindSketch({ show }) {
  const pad = $('#sketch-pad');
  const panel = $('#sketch');
  const hint = $('#sketch-hint');
  const context = pad.getContext('2d');

  const strokes = []; // әр сызық — торкөз координатасындағы нүктелер
  let drawing = null; // қазір сызылып жатқан сызық
  let pointer = null; // бір мезетте бір ғана қалам/саусақ
  let found = null; // танылған жоспар

  // Барлық сызық бір сұлба болып қосылады да, түзетіліп, танылады.
  function recognise() {
    // Үзіліп сызылған сызықтар шеттерінен жалғанады, сосын түзетіліп, танылады.
    const path = joinStrokes(strokes);
    found = path.length > 2 ? matchSketch(strokeToCells(straighten(path), GRID), GRID) : null;
  }

  function draw() {
    const style = getComputedStyle(document.documentElement);
    const unit = pad.width / GRID.cols;
    pad.height = unit * GRID.rows;
    context.clearRect(0, 0, pad.width, pad.height);
    const accent = style.getPropertyValue('--accent').trim() || '#2648d6';
    const soft = style.getPropertyValue('--ink-soft').trim() || '#57615c';

    // Тор: әр 5 метр қоюлау.
    const grid = (stepSize, color) => {
      context.strokeStyle = color;
      context.beginPath();
      for (let col = 0; col <= GRID.cols; col += stepSize) {
        context.moveTo(col * unit + 0.5, 0);
        context.lineTo(col * unit + 0.5, pad.height);
      }
      for (let row = 0; row <= GRID.rows; row += stepSize) {
        context.moveTo(0, row * unit + 0.5);
        context.lineTo(pad.width, row * unit + 0.5);
      }
      context.stroke();
    };
    context.lineWidth = 1;
    grid(1, style.getPropertyValue('--grid-minor').trim() || '#dce1de');
    grid(5, style.getPropertyValue('--grid-major').trim() || '#bdc5c0');

    const path = (points, close) => {
      context.beginPath();
      context.moveTo(points[0][0] * unit, points[0][1] * unit);
      for (const [x, y] of points.slice(1)) context.lineTo(x * unit, y * unit);
      if (close) context.closePath();
    };

    // Адамның сызғаны: жіңішке әрі солғын (өзі не сызғанын көріп отырсын).
    context.lineWidth = Math.max(1.5, unit * 0.1);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.globalAlpha = 0.35;
    context.strokeStyle = soft;
    for (const stroke of strokes) {
      if (stroke.length > 1) {
        path(stroke, false);
        context.stroke();
      }
    }
    context.globalAlpha = 1;
    if (drawing && drawing.length > 1) {
      context.strokeStyle = accent;
      path(drawing, false);
      context.stroke();
    }

    // Танылған жоспар: нақты осы салынады.
    if (!found) return;
    const plan = planCells(found);
    context.fillStyle = accent;
    context.globalAlpha = 0.16;
    path(plan, true);
    context.fill();
    context.globalAlpha = 1;
    context.strokeStyle = accent;
    context.lineWidth = Math.max(2.5, unit * 0.26);
    context.lineJoin = 'miter';
    path(plan, true);
    context.stroke();
  }

  // Экрандағы нүктені торкөз координатасына айналдырады.
  function pointAt(event) {
    const box = pad.getBoundingClientRect();
    const unit = box.width / GRID.cols;
    return [(event.clientX - box.left) / unit, (event.clientY - box.top) / unit];
  }

  function update() {
    recognise();
    draw();
    if (!found) {
      hint.textContent = t('sketchNote');
      return;
    }
    const { planShape, length, width } = found.params;
    hint.textContent = `${t(`planShape_${planShape}`)} · ${fmt(length)} × ${fmt(width)} ${t('unitM')}`;
  }

  pad.addEventListener('pointerdown', (event) => {
    if (pointer !== null) return; // екінші саусақ (не алақан) елеусіз қалады
    pointer = event.pointerId;
    pad.setPointerCapture(event.pointerId);
    drawing = [pointAt(event)];
    draw();
  });

  pad.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer || !drawing) return;
    const point = pointAt(event);
    const last = drawing.at(-1);
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 0.25) return;
    drawing.push(point);
    draw();
  });

  const finish = (event) => {
    if (event.pointerId !== pointer) return;
    pointer = null;
    if (drawing && drawing.length > 1) strokes.push(drawing);
    drawing = null;
    update();
  };
  pad.addEventListener('pointerup', finish);
  pad.addEventListener('pointercancel', finish);

  const open = (on) => {
    panel.hidden = !on;
    if (on) update();
  };

  $('#sketch-open').addEventListener('click', () => open(panel.hidden));
  $('#sketch-close').addEventListener('click', () => open(false));
  $('#sketch-undo').addEventListener('click', () => {
    strokes.pop();
    update();
  });
  $('#sketch-clear').addEventListener('click', () => {
    strokes.length = 0;
    update();
  });

  $('#sketch-apply').addEventListener('click', () => {
    if (!found) {
      show(t('sketchEmpty'), true);
      return;
    }
    applyDescribed(found.params);
    open(false);
    show(
      `${t('sketchDone')} ${t(`planShape_${found.params.planShape}`)} · ${fmt(found.params.length)} × ${fmt(found.params.width)} ${t('unitM')}`,
    );
  });

  window.addEventListener('resize', () => {
    if (!panel.hidden) draw();
  });
}

function bindDescribe() {
  const form = $('#describe');
  const field = $('#describe-text');
  const result = $('#describe-result');
  const aiBox = $('#describe-ai');
  const aiLabel = $('#describe-ai-label');
  let busy = false;

  const show = (text, empty = false) => {
    result.hidden = false;
    result.toggleAttribute('data-empty', empty);
    result.textContent = text;
  };
  const understood = (found) => `${t('describeUnderstood')} ${found.map(describeParam).join(' · ')}`;

  // Кілт бар ма: болса, «AI» қосқышы көрінеді. Болмаса — жергілікті нұсқа ғана істейді.
  fetch('/api/ai')
    .then((response) => response.json())
    .then((payload) => {
      if (!payload?.ready) return;
      aiLabel.hidden = false;
      aiBox.checked = true;
    })
    .catch(() => {});

  // Өрістегі мәтінді модельге айналдырады (батырма да, дауыс та осыны шақырады).
  const run = async () => {
    if (busy) return;
    const text = field.value;
    const local = parseDescription(text);

    // AI өшік болса — бірден жергілікті нұсқа.
    if (!aiBox.checked || !text.trim()) {
      if (!local.found.length) show(t('describeNothing'), true);
      else {
        applyDescribed(local.params);
        show(understood(local.found));
      }
      return;
    }

    busy = true;
    form.toggleAttribute('data-busy', true);
    show(t('describeThinking'), true);
    const answer = await askServer(text);
    busy = false;
    form.toggleAttribute('data-busy', false);

    if (!answer.error) {
      applyDescribed(answer.params);
      show(`${t('describeByAi')} ${answer.found.map(describeParam).join(' · ')}`);
      return;
    }
    // AI істемесе, жергілікті нұсқа құтқарады.
    const reason = t(AI_ERRORS[answer.error] ?? 'describeAiError');
    if (!local.found.length) show(reason, true);
    else {
      applyDescribed(local.params);
      show(`${reason} ${understood(local.found)}`);
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    run();
  });

  // Enter — салу, Shift+Enter — жаңа жол.
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      run();
    }
  });

  bindVoice({ field, show, run });
  bindSketch({ show });

  $('#describe-example').addEventListener('click', () => {
    field.value = t(aiBox.checked && !aiLabel.hidden ? 'describeAiSample' : 'describeSample');
    field.focus();
  });
}

// ---- Жобаларды сақтау ----

// Браузердің жады. Қолжетімсіз болса (жеке режим), null.
const storage = (() => {
  try {
    localStorage.setItem('3d-ai:test', '1');
    localStorage.removeItem('3d-ai:test');
    return localStorage;
  } catch {
    return null;
  }
})();

// Сақталған күні: «27.11.2026».
function savedDate(time) {
  const date = new Date(time);
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

// Сақталған жобалардың тізімін қайта салады.
function renderProjects() {
  const list = $('#project-list');
  const saved = listProjects(storage);
  list.textContent = '';
  $('#project-empty').hidden = saved.length > 0;

  for (const project of saved) {
    const item = document.createElement('li');

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'open';
    open.textContent = project.name;
    const when = document.createElement('small');
    when.textContent = savedDate(project.savedAt);
    open.append(when);
    open.addEventListener('click', () => openProject(project.name));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove';
    remove.textContent = '×';
    remove.title = t('projectDelete');
    remove.setAttribute('aria-label', `${t('projectDelete')}: ${project.name}`);
    remove.addEventListener('click', () => {
      deleteProject(storage, project.name);
      renderProjects();
      toast(t('projectDeleted', { name: project.name }));
    });

    item.append(open, remove);
    list.append(item);
  }
}

// Жобаны ашады: параметрлер ауысып, модель қайта құрылады.
function openProject(name) {
  const project = loadProject(storage, name);
  if (!project) return;
  state.params = project.params;
  state.errors = {};
  history.reset(state.params);
  save();
  renderControls();
  renderNumbers();
  refresh();
  $('#projects-menu').open = false;
  $('#project-name').value = project.name;
  toast(t('projectOpened', { name: project.name }));
}

// Сілтемемен бөлісу: үйдің параметрлері сілтеменің соңына салынады.
async function copyShareLink() {
  const url = shareUrl(location.href, state.params);
  const field = $('#share-url');
  try {
    await navigator.clipboard.writeText(url);
    field.hidden = true;
    toast(t('shareCopied'));
  } catch {
    // Көшіруге рұқсат жоқ: сілтемені көрсетеміз, пайдаланушы өзі көшіреді.
    field.hidden = false;
    field.removeAttribute('aria-hidden');
    field.value = url;
    field.focus();
    field.select();
    toast(t('shareManual'));
  }
}

// Бет ашылғанда сілтемедегі параметрлерді қолданады. Қолданса, true.
function applyShared() {
  const { params, found } = decodeParams(location.hash);
  if (!found) return false;
  state.params = params;
  state.errors = {};
  save();
  return true;
}

function bindProjects() {
  renderProjects();
  $('#share-link').addEventListener('click', copyShareLink);
  $('#project-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('#project-name');
    const result = saveProject(storage, input.value, state.params);
    if (!result.ok) {
      toast(t(result.reason === 'name' ? 'projectNeedName' : result.reason === 'full' ? 'projectsFull' : 'projectFailed'));
      if (result.reason === 'name') input.focus();
      return;
    }
    renderProjects();
    toast(t('projectSaved', { name: result.name }));
  });
}

// ---- 2D сызба ----

// Сызбадағы сандар: «10,00 м», «16,89 м²», «394 дана».
const UNITS = { m: 'unitM', m2: 'unitM2', m3: 'unitM3', pcs: 'unitPcs', area: 'unitM2' };
const sheetNumber = (value, unit = 'm') =>
  unit === 'pcs' ? `${fmt(value, 0)} ${t('unitPcs')}` : `${fmt(value)} ${t(UNITS[unit] ?? 'unitM')}`;
const sheetTitle = (sheet) => {
  if (sheet.id.startsWith('facade')) return t(`facade_${sheet.side}`);
  if (sheet.id === 'estimate') return t('sheetEstimate');
  return t('sheetPlan', { n: sheet.level });
};

// Таңдалған парақты салады. Қайсысы таңдалғаны state.sheet-те сақталады.
function renderDrawing() {
  const house = buildHouse(state.params);
  const list = sheets(state.params, house);
  if (!list.some((sheet) => sheet.id === state.sheet)) state.sheet = list[0].id;

  // Парақтардың батырмалары
  const buttons = $('#sheet-list');
  buttons.textContent = '';
  for (const sheet of list) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = sheetTitle(sheet);
    button.setAttribute('aria-pressed', String(sheet.id === state.sheet));
    button.addEventListener('click', () => {
      state.sheet = sheet.id;
      renderDrawing();
    });
    buttons.append(button);
  }

  const sheet = list.find((item) => item.id === state.sheet);
  const scale = sheet.paperUnits ? null : fitScale(sheet.bounds);
  const { svg } = renderSheet(sheet, {
    translate: (label) => t(label.key, label.vars),
    format: sheetNumber,
    lines: [
      sheetTitle(sheet),
      scale ? `${t('scaleShort')} 1:${scale}` : '',
      `${fmt(state.params.length)} × ${fmt(state.params.width)} ${t('unitM')}`,
    ],
  });
  $('#sheet').innerHTML = svg;
  return svg;
}

// 3D көрініс пен сызбаның арасында ауысу.
function showDrawing(on) {
  state.drawing = on;
  document.body.classList.toggle('drawing-mode', on);
  $('#drawing').hidden = !on;
  $('#viewport').style.visibility = on ? 'hidden' : '';
  $('#rotate').disabled = on || !view;
  if (on) renderDrawing();
}

// Файлды жүктеу: уақытша сілтеме жасап, оны басамыз. Браузер файлды «Жүктеулер» қалтасына сақтайды.
function download(href, name) {
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
}

function fileName(extension) {
  const { length, width } = state.params;
  return `3d-ai-${length}x${width}.${extension}`;
}

let toastTimer = 0;
function toast(text) {
  const element = $('#toast');
  element.textContent = text;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    element.hidden = true;
  }, 4000);
}

function bindTools() {
  $('#rotate').addEventListener('click', () => {
    setRotating(!state.rotating);
    if (state.rotating) markView(null);
  });

  for (const button of $$('.views button')) {
    button.addEventListener('click', () => {
      setRotating(false);
      const name = button.dataset.view;
      showDrawing(name === 'drawing');
      if (name === 'inside') {
        // Ішінен жүру: камера үйдің ішіне кіреді.
        // Бөлмелер қосылмаған болса, үйдің іші қуыс емес — алдымен соны қосамыз.
        if (!view?.walking && state.params.rooms !== 'auto') setParam('rooms', 'auto');
        const on = view?.setWalk(!view.walking);
        markView(on ? 'inside' : null);
        if (on) toast(t('insideHint'));
        return;
      }
      view?.setWalk(false);
      if (name !== 'drawing') view?.setView(name);
      markView(name);
    });
  }

  const menu = $('#download-menu');
  // Мәзірлер: сыртынан басқанда немесе Esc басқанда жабылады.
  for (const item of [menu, $('#projects-menu')]) {
    document.addEventListener('click', (event) => {
      // Басылған элемент тізім жаңарғанда жойылып кетуі мүмкін (жобаны өшіргенде);
      // ондайда мәзір жабылмауы керек.
      if (!event.target.isConnected) return;
      if (item.open && !item.contains(event.target)) item.open = false;
    });
    item.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !item.open) return;
      item.open = false;
      $('summary', item).focus();
    });
  }

  $('#download-png').addEventListener('click', () => {
    menu.open = false;
    try {
      const name = fileName('png');
      download(view.snapshot(), name);
      toast(t('downloaded', { name }));
    } catch (error) {
      console.error(error);
      toast(t('exportFailed'));
    }
  });

  $('#download-svg').addEventListener('click', () => {
    menu.open = false;
    try {
      const svg = state.drawing ? $('#sheet').innerHTML : renderDrawing();
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      const name = fileName('svg');
      download(url, name);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast(t('downloaded', { name }));
    } catch (error) {
      console.error(error);
      toast(t('exportFailed'));
    }
  });

  // Басып шығару: браузердің терезесінде «PDF етіп сақтау» таңдалады.
  $('#print-sheet').addEventListener('click', () => {
    menu.open = false;
    if (!state.drawing) {
      showDrawing(true);
      markView('drawing');
    }
    setTimeout(() => window.print(), 100);
  });

  $('#download-glb').addEventListener('click', async () => {
    menu.open = false;
    try {
      const buffer = await view.exportGlb();
      const url = URL.createObjectURL(new Blob([buffer], { type: 'model/gltf-binary' }));
      const name = fileName('glb');
      download(url, name);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast(t('downloaded', { name }));
    } catch (error) {
      console.error(error);
      toast(t('exportFailed'));
    }
  });
}

// ---- Қабаттың жоспары: бөлмелерді қолмен өзгерту ----
//
// Жоспар терезесінде қабатты таңдап, бөлмелер арасындағы қабырғаны тартады, бөлмені басып атын
// не өлшемін өзгертеді, бөледі, біріктіреді. Өзгеріс params.plans-ке жазылады (floorplan.js),
// 3D бірден жаңарады. Терезе ашық тұрғанда 3D сол қабатты үстінен көрсетеді, қабырғаны 3D-де де
// тартуға болады (scene.js → setPlanEdit).

const SVG_NS = 'http://www.w3.org/2000/svg';
const planEdit = {
  open: false,
  level: 1,
  selected: null, // таңдалған бөлме: { part, path }
  drag: null, // тартылып жатқан қабырға: { part, path, axis, id }
  hot: null, // 3D-де тартылып жатқан қабырға: { part, path } — жоспарда да белгіленеді
  grab: null, // тартылып жатқан бөлме: { part, path, id, x, y, moved, over, at }
  focus: null, // қайта салғаннан кейін фокус қайтатын элемент: { part, path, kind }
  pull: null, // тартылып жатқан бөлік: «+»-тан жаңасы не бар бөліктің сыртқы қабырғасы
};
let planFrame = 0; // тартып жатқанда 3D-ні кадрына бір рет қана жаңартамыз

// Таңдалған қабаттың қазіргі жоспары: ағаштар (өзгерту үшін), бөлмелер мен қабырғалар (сызу үшін).
function currentPlan() {
  const house = buildHouse(state.params);
  const layout = layoutOpenings(state.params, house);
  const level = Math.max(1, Math.min(planEdit.level, house.floors));
  const { trees, rects, own } = floorTrees(state.params, house, level, layout);
  const rooms = layoutRooms(state.params, house, layout);
  return { house, layout, level, trees, rects, own, rooms, floor: rooms?.floors[level - 1] ?? null };
}

const sameRoom = (a, b) => Boolean(a && b) && a.part === b.part && a.path === b.path;

// Жоспардың жаңа мәтінін қолданады. final — қадам аяқталды: Ctrl+Z тізбегіне түседі және сақталады.
// Тартып жатқанда (final = false) 3D кадрына бір рет жаңарады, жоспар терезесі бірден.
// separate — әр әрекет Ctrl+Z-те бөлек қадам; пернемен қатарынан жылжытқанда ғана біріктіріледі.
function applyPlanText(text, final = true, { separate = true } = {}) {
  const changed = text !== state.params.plans;
  state.params.plans = text;
  if (final) {
    cancelAnimationFrame(planFrame);
    planFrame = 0;
    history.push(state.params, Date.now(), { separate });
    save();
    refresh();
    return;
  }
  if (changed && !planFrame) {
    planFrame = requestAnimationFrame(() => {
      planFrame = 0;
      refresh();
    });
  }
  renderPlanEdit();
}

// Бір қабаттың ағаштарын жазады (trees = null — қабат автоматқа қайтады).
// plan — currentPlan(): қабаттың нөмірі және ағаштардың тікбұрыштары (жалғанған бөліктікі атымен жазылады).
function writePlan(plan, trees, final = true, options = {}) {
  applyPlanText(withFloor(state.params.plans, plan.level, trees && floorOf(plan.rects, trees)), final, options);
}

// Қабырғаны жылжытады: position — қабырға ортасының жаңа орны (метр).
function placeWall(part, path, position, final, options = {}) {
  const plan = currentPlan();
  if (!plan.trees[part]) return;
  const trees = plan.trees.map((tree, i) => (i === part ? moveWall(tree, path, plan.rects[i], position) : tree));
  writePlan(plan, trees, final, options);
}

// Таңдалған бөлмені өзгертеді. fn(tree, path, rect) жаңа ағашты не null қайтарады.
// next — өзгерістен кейін таңдалатын бөлменің мекенжайы (бөлгенде, біріктіргенде өзгереді).
function editRoom(fn, next = (path) => path) {
  const selected = planEdit.selected;
  if (!selected) return false;
  const plan = currentPlan();
  const tree = fn(plan.trees[selected.part], selected.path, plan.rects[selected.part]);
  if (!tree) return false;
  planEdit.selected = { part: selected.part, path: next(selected.path) };
  writePlan(
    plan,
    plan.trees.map((one, i) => (i === selected.part ? tree : one)),
  );
  return true;
}

// Екі бөлменің орнын ауыстырады (аттары алмасады). Тартылған бөлме жаңа орнында таңдалып тұрады.
function swapPlanRooms(from, to) {
  const plan = currentPlan();
  const trees = swapRooms(plan.trees, from, to);
  if (!trees) {
    renderPlanEdit();
    return;
  }
  const name = (item) => plan.floor.rooms.find((room) => sameRoom(room, item));
  const [a, b] = [name(from), name(to)];
  planEdit.selected = { part: to.part, path: to.path };
  writePlan(plan, trees);
  if (a && b) toast(`${roomName(a)} ⇄ ${roomName(b)}`);
}

// ---- Үйге бөлме жалғау ----
//
// Шеттегі бөлмені таңдағанда оның сыртқы жағында «+» шығады: басса, сол жаққа бөлме жалғанады
// (бөлменің тұсына, ата-бөліктің қабырғасынан шықпайтындай). Жаңа бөлік ата-бөлігі басталатын
// қабаттан (әдетте бірінші) осы қабатқа дейін тұрады; қабаттарын, өлшемін, орнын кейін өзгертуге болады.
// Жалғанған бөлікке де жалғауға болады: тізбек жан-жаққа созыла береді.

const ANNEX_WIDTH = 4; // «+» басқанда жаңа бөліктің қабырға бойындағы ені
const SNAP = 0.35; // бөліктің шеті ата-бөліктің бұрышына осыдан жақын болса, бұрышпен тураланады

// Бөліктің қабырға бойындағы ортасы: ата-бөліктің жағынан шықпайды, бұрышқа жақын болса — бұрышпен тура.
function snapCenter(center, width, span) {
  let lo = center - width / 2;
  if (Math.abs(lo - span.lo) < SNAP) lo = span.lo;
  else if (Math.abs(lo + width - span.hi) < SNAP) lo = span.hi - width;
  lo = Math.min(Math.max(lo, span.lo), span.hi - width);
  return lo + width / 2;
}

// Тартқандағы бөліктің жаңа өлшемі мен орны: ата-бөліктің жағынан меңзерге дейін — ұзындығы,
// жағының бойымен — орны (0,1 м-ге дейін дөңгелектенеді).
function pulledAnnex(item, parentRect, [x, z]) {
  const span = sideSpan(parentRect, item.side);
  const out = { right: x - parentRect.x1, left: parentRect.x0 - x, front: z - parentRect.z1, back: parentRect.z0 - z }[item.side];
  const depth = Math.round(Math.min(Math.max(out, MIN_ANNEX), MAX_ANNEX) * 10) / 10;
  const along = item.side === 'left' || item.side === 'right' ? z : x;
  const center = snapCenter(along, item.width, span);
  return { ...item, depth, offset: round2(center - span.middle) };
}
const isAnnexKey = (key) => /^e\d+$/.test(key ?? '');
const annexList = () => parseAnnexes(state.params.annexes) ?? [];
const round2 = (value) => Math.round(value * 100) / 100;

// Бөліктің қабаттары: үйдің өз бөлігі — бәрі; жалғанған бөлік — салынған аралығы.
function partFloors(house, key) {
  if (!isAnnexKey(key)) return { from: 1, to: house.floors };
  const placed = house.plan.annexes.find((one) => one.key === key);
  return placed ? { from: placed.from, to: placed.to } : null;
}

// Таңдалған бөлменің сыртқы жақтарындағы «+»: [{ item, at: [x, z], rect }].
// Бөлік сол жерге сыймаса (басқа бөлікке кірсе), «+» шықпайды.
function annexOffers(plan, room) {
  const inner = room && plan.rects[room.part];
  const part = inner && partsAt(plan.house.plan, plan.level).find((one) => one.key === inner.key);
  const list = annexList();
  const floors = part && partFloors(plan.house, part.key);
  if (!part || !floors || list.length >= MAX_ANNEXES) return [];
  const id = nextAnnexId(list);
  const near = (a, b) => Math.abs(a - b) < 0.01;
  const reach = {
    left: near(room.rect.x0, inner.x0),
    right: near(room.rect.x1, inner.x1),
    back: near(room.rect.z0, inner.z0),
    front: near(room.rect.z1, inner.z1),
  };
  const offers = [];
  for (const side of ['left', 'right', 'back', 'front']) {
    if (!reach[side]) continue;
    const sideways = side === 'left' || side === 'right';
    const span = sideSpan(part, side);
    const width = Math.min(ANNEX_WIDTH, Math.floor((span.hi - span.lo) * 100) / 100);
    if (width < MIN_ANNEX) continue;
    const middle = sideways ? (room.rect.z0 + room.rect.z1) / 2 : (room.rect.x0 + room.rect.x1) / 2;
    const center = snapCenter(middle, width, span);
    const base = { id, parent: part.key, side, offset: round2(center - span.middle), width, depth: DEFAULT_DEPTH };
    // Алдымен төменнен осы қабатқа дейін; астында басқа бөлік тұрса — тек осы қабатта.
    const level = Math.min(Math.max(plan.level, floors.from), floors.to);
    for (const from of [floors.from, level]) {
      const item = { ...base, from, to: level };
      const placed = placeAnnexes(plan.house.plan, [...list, item], plan.house.floors).find((one) => one.id === id);
      if (!placed) continue;
      const out = 0.55;
      const at = { left: [part.x0 - out, center], right: [part.x1 + out, center], back: [center, part.z0 - out], front: [center, part.z1 + out] }[side];
      offers.push({ item, at, rect: placed.rect, parentRect: placed.parentRect });
      break;
    }
  }
  return offers;
}

// Жалғанған бөліктің бөлмесін таңдайды (қазіргі қабатта бар болса).
function selectAnnex(id, path = null) {
  const plan = currentPlan();
  const part = plan.rects.findIndex((rect) => rect.key === id);
  const rooms = plan.floor?.rooms.filter((one) => one.part === part) ?? [];
  const room = rooms.find((one) => one.path === path) ?? rooms[0];
  planEdit.selected = room ? { part, path: room.path } : null;
  planEdit.focus = null;
}

// Бөліктердің жаңа тізімін қолданады: Ctrl+Z тізбегіне түседі, сақталады, 3D жаңарады.
// pick — өзгерістен кейін қай бөліктің бөлмесі таңдалады.
function applyAnnexes(list, { plans = state.params.plans, pick = null } = {}) {
  state.params.annexes = formatAnnexes(list);
  state.params.plans = plans;
  if (pick) selectAnnex(pick.id, pick.path);
  history.push(state.params, Date.now(), { separate: true });
  save();
  refresh();
}

// «+» басылды: сол жаққа бөлме жалғанады және таңдалады.
function addAnnex(side) {
  const plan = currentPlan();
  const room = plan.floor?.rooms.find((one) => sameRoom(one, planEdit.selected));
  const offer = annexOffers(plan, room).find((one) => one.item.side === side);
  if (!offer) return;
  applyAnnexes([...annexList(), offer.item], { pick: { id: offer.item.id } });
  toast(t('planAdded', { from: offer.item.from, to: offer.item.to }));
}

// Бөліктің қабаттары ата-бөлігінің аралығынан шықпайды (ұрпақтарына да осылай): ата-бөлік
// қысқарса, оған жалғанған бөліктер де бірге қысқарады.
function fitFloors(list) {
  const range = new Map();
  return list.map((one) => {
    const parent = isAnnexKey(one.parent) ? range.get(one.parent) : null;
    const lo = parent?.from ?? 1;
    const hi = parent?.to ?? Infinity;
    const from = Math.max(lo, Math.min(one.from, hi));
    const to = Math.max(from, Math.min(hi, Math.max(one.to, lo)));
    range.set(one.id, { from, to });
    return from === one.from && to === one.to ? one : { ...one, from, to };
  });
}

// Бөліктің бір мәнін өзгертеді. Сыймаса (басқа бөлікке кірсе), өзгермейді де, хабар шығады.
// Қабаттары өзгеріп, бөлік осы қабатта жоқ болып қалса, жоспар бөлік бар қабатқа ауысады.
function editAnnex(id, change) {
  const plan = currentPlan();
  const next = fitFloors(annexList().map((one) => (one.id === id ? { ...one, ...change } : one)));
  // Ештеңе өзгермесе, қайта салмаймыз: өрістен фокус кеткенде (мысалы, «+» басқанда) шыққан қайталама
  // хабар сызбаны жаңартып жіберіп, басуды жоғалтпасын.
  if (formatAnnexes(next) === state.params.annexes) return;
  const placed = placeAnnexes(plan.house.plan, next, plan.house.floors).find((one) => one.id === id);
  if (!placed) {
    toast(t('planAnnexNoFit'));
    renderPlanEdit();
    return;
  }
  if (plan.level < placed.from || plan.level > placed.to) planEdit.level = Math.min(Math.max(plan.level, placed.from), placed.to);
  const path = plan.floor?.rooms.find((one) => sameRoom(one, planEdit.selected))?.path ?? null;
  applyAnnexes(next, { pick: { id, path } });
}

// Бөлікті және оған жалғанған бөліктерді өшіреді (олардың бөлмелерінің жоспарымен бірге).
function deleteAnnex(id) {
  const list = annexList();
  const gone = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const one of list) {
      if (!gone.has(one.id) && gone.has(one.parent)) {
        gone.add(one.id);
        grew = true;
      }
    }
  }
  planEdit.selected = null;
  planEdit.focus = null;
  applyAnnexes(
    list.filter((one) => !gone.has(one.id)),
    { plans: withoutAnnex(state.params.plans, [...gone]) },
  );
  toast(t('planAnnexDeleted'));
}

// Таңдалған бөлме жалғанған бөлікте тұр ма: { item, placed } немесе null.
function selectedAnnex(plan) {
  const key = planEdit.selected && plan.rects[planEdit.selected.part]?.key;
  if (!isAnnexKey(key)) return null;
  const item = annexList().find((one) => one.id === key);
  const placed = plan.house.plan.annexes.find((one) => one.key === key);
  return item && placed ? { item, placed } : null;
}

// Тартып жатқанда: бөліктің жаңа түрі және сыя ма. pull.add — жаңа бөлік (қай жақтан), pull.annex — бар бөлік.
function pullPreview(pull, point) {
  const plan = currentPlan();
  const list = annexList();
  let item;
  let parentRect;
  let next;
  if (pull.add) {
    const room = plan.floor?.rooms.find((one) => sameRoom(one, planEdit.selected));
    const offer = annexOffers(plan, room).find((one) => one.item.side === pull.add);
    if (!offer) return null;
    ({ parentRect } = offer);
    item = pulledAnnex(offer.item, parentRect, point);
    next = [...list, item];
  } else {
    const found = list.find((one) => one.id === pull.annex);
    parentRect = plan.house.plan.annexes.find((one) => one.key === pull.annex)?.parentRect;
    if (!found || !parentRect) return null;
    item = pulledAnnex(found, parentRect, point);
    next = fitFloors(list.map((one) => (one.id === item.id ? item : one)));
  }
  const ok = placeAnnexes(plan.house.plan, next, plan.house.floors).some((one) => one.id === item.id);
  return { item, next, ok, rect: annexRect(parentRect, item) };
}

// Тартып болды: сыйса, бөлік қосылады не өзгереді; сыймаса, хабар шығады.
function finishPull(pull) {
  const preview = pull.preview;
  if (!preview) return renderPlanEdit();
  if (!preview.ok) {
    toast(t('planAnnexNoFit'));
    return renderPlanEdit();
  }
  if (pull.add) {
    applyAnnexes(preview.next, { pick: { id: preview.item.id } });
    toast(t('planAdded', { from: preview.item.from, to: preview.item.to }));
  } else {
    editAnnex(preview.item.id, { depth: preview.item.depth, offset: preview.item.offset });
  }
}

const insideRect = (rect, [x, z]) => x >= rect.x0 && x <= rect.x1 && z >= rect.z0 && z <= rect.z1;

// SVG элементінің жаңасы.
function svgNode(tag, attrs, parent) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  parent.append(node);
  return node;
}

// Басылған нүктенің жоспардағы орны [x, z].
function planPoint(svg, event) {
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  const local = point.matrixTransform(svg.getScreenCTM().inverse());
  return [local.x, local.y];
}

function renderPlanFloors(plan) {
  const box = $('#plan-floors');
  box.textContent = '';
  for (const floor of plan.rooms.floors) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = t('floorN', { n: floor.level });
    button.setAttribute('aria-pressed', String(floor.level === plan.level));
    if (floor.own) {
      button.dataset.own = '';
      button.title = t('planOwn');
    }
    button.addEventListener('click', () => {
      planEdit.level = floor.level;
      planEdit.selected = null;
      renderPlanEdit();
    });
    box.append(button);
  }
}

// Жоспардың сызбасы: қабырғалар қою, бөлмелер ашық, аты мен ауданы ортасында.
// Жылжитын әр қабырғаның үстінде көрінбейтін кең «ұстағыш» бар: оны тартып жылжытады.
function renderPlanSvg(plan) {
  const svg = $('#plan-svg');
  const { bounds } = plan.house.plan; // бүкіл үйдің шекарасы: қабат ауысқанда масштаб өзгермейді
  const outline = plan.floor.outline ?? plan.house.plan.outline; // осы қабаттың сыртқы сызығы
  // Таңдалған бөлменің «+»-тары мен таңдалған жалғанған бөлік үшін сызбада бос орын қалдырамыз:
  // жаңа бөлмені тартып шығарғанда ол көрініп тұрсын.
  const chosen = plan.floor.rooms.find((one) => sameRoom(one, planEdit.selected));
  const offers = annexOffers(plan, chosen);
  const annexNow = selectedAnnex(plan);
  const room = { ...bounds };
  const include = (rect) => {
    room.x0 = Math.min(room.x0, rect.x0);
    room.x1 = Math.max(room.x1, rect.x1);
    room.z0 = Math.min(room.z0, rect.z0);
    room.z1 = Math.max(room.z1, rect.z1);
  };
  for (const offer of offers) include(offer.rect);
  if (annexNow) {
    const r = annexNow.placed.rect;
    const reach = 2.5;
    include({ right: { ...r, x1: r.x1 + reach }, left: { ...r, x0: r.x0 - reach }, front: { ...r, z1: r.z1 + reach }, back: { ...r, z0: r.z0 - reach } }[annexNow.item.side]);
  }
  const margin = 1.1;
  const view = {
    x: room.x0 - margin,
    y: room.z0 - margin * 0.6,
    w: room.x1 - room.x0 + 2 * margin,
    h: room.z1 - room.z0 + margin * 1.7,
  };
  svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  const box = svg.getBoundingClientRect();
  const scale = Math.min(box.width / view.w, box.height / view.h) || 40; // пиксель бір метрде
  const px = (value) => value / scale; // экрандағы пиксель → метр
  svg.textContent = '';

  // Сыртқы қабырғалар: бүкіл жоспар қою түспен, бөлмелер оның үстінде ашық түспен салынады.
  svgNode('polygon', { class: 'plan-outline', points: outline.map(([x, z]) => `${x},${z}`).join(' ') }, svg);

  const grab = planEdit.grab?.moved ? planEdit.grab : null;
  for (const room of plan.floor.rooms) {
    const { x0, x1, z0, z1 } = room.rect;
    const selected = sameRoom(room, planEdit.selected);
    const lifted = sameRoom(room, grab);
    const target = sameRoom(room, grab?.over);
    const annex = plan.rects[room.part]?.role === 'annex';
    svgNode(
      'rect',
      {
        class: `plan-space${annex ? ' is-annex' : ''}${selected ? ' is-selected' : ''}${lifted ? ' is-lifted' : ''}${target ? ' is-target' : ''}`,
        x: x0,
        y: z0,
        width: x1 - x0,
        height: z1 - z0,
        'stroke-width': px(2),
        tabindex: 0,
        role: 'button',
        'aria-pressed': String(selected),
        'aria-label': `${roomName(room)}, ${fmt(room.area)} ${t('unitM2')}`,
        'data-part': room.part,
        'data-path': room.path,
      },
      svg,
    );
    // Жазу бөлмеге сыйса ғана: алдымен аты мен ауданы, тар болса — тек ауданы.
    const width = (x1 - x0) * scale;
    const height = (z1 - z0) * scale;
    const name = roomName(room);
    const area = `${fmt(room.area)} ${t('unitM2')}`;
    const showName = name.length * 13 * 0.64 < width - 12 && height > 36;
    const showArea = area.length * 11.5 * 0.64 < width - 8 && height > 16;
    if (!showName && !showArea) continue;
    const cx = (x0 + x1) / 2;
    const text = svgNode('text', { class: 'plan-label', x: cx, y: (z0 + z1) / 2, 'font-size': px(13) }, svg);
    if (showName) svgNode('tspan', { x: cx, dy: px(showArea ? -2 : 4) }, text).textContent = name;
    if (showArea) {
      svgNode('tspan', { class: 'plan-area', x: cx, dy: px(showName ? 15 : 4), 'font-size': px(11.5) }, text).textContent = area;
    }
  }

  // Кіреберіс есігі (бірінші қабатта): сыртқы қабырғадағы ойық.
  const door = plan.level === 1 ? plan.layout.door : null;
  if (door) {
    const [dx, , dz] = door.center;
    const along = door.wall === 'front' || door.wall === 'back';
    const deep = 0.36; // сыртқы қабырғаның қалыңдығынан сәл артық
    const inward = { front: -1, back: 1, left: 1, right: -1 }[door.wall];
    const rect = along
      ? { x: dx - door.width / 2, width: door.width, y: inward < 0 ? dz - deep : dz, height: deep }
      : { y: dz - door.width / 2, height: door.width, x: inward < 0 ? dx - deep : dx, width: deep };
    svgNode('rect', { class: 'plan-door', ...rect, fill: 'var(--field)', 'stroke-width': px(2) }, svg);
  }

  svgNode(
    'text',
    { class: 'plan-front', x: (bounds.x0 + bounds.x1) / 2, y: bounds.z1 + margin * 0.85, 'font-size': px(12) },
    svg,
  ).textContent = t('planFront');

  // Жылжитын қабырғалар. Қанат пен негізгі бөліктің арасындағы қабырға жылжымайды (path жоқ).
  const pad = Math.max(0.16, px(9));
  for (const wall of plan.floor.walls) {
    if (wall.path === undefined) continue;
    const active = sameRoom(wall, planEdit.drag ?? planEdit.hot);
    const area =
      wall.axis === 'x'
        ? { x: wall.x0 - pad, width: wall.x1 - wall.x0 + 2 * pad, y: wall.z0, height: wall.z1 - wall.z0 }
        : { x: wall.x0, width: wall.x1 - wall.x0, y: wall.z0 - pad, height: wall.z1 - wall.z0 + 2 * pad };
    svgNode(
      'rect',
      {
        class: `plan-wall is-${wall.axis}${active ? ' is-active' : ''}`,
        ...area,
        tabindex: 0,
        role: 'slider',
        'aria-label': t('planWall'),
        'aria-orientation': wall.axis === 'x' ? 'horizontal' : 'vertical',
        'aria-valuenow': Math.round(wall.cut * 100) / 100,
        'data-part': wall.part,
        'data-path': wall.path,
        'data-axis': wall.axis,
      },
      svg,
    );
  }

  // Тартып жатқанда (не пернемен жылжытқанда): қабырғаның екі жағындағы бөліктің өлшемі.
  const moving = planEdit.drag ?? planEdit.hot ?? (planEdit.focus?.kind === 'wall' ? planEdit.focus : null);
  if (moving) {
    const tree = plan.trees[moving.part];
    const range = tree && wallRange(tree, moving.path, plan.rects[moving.part]);
    const region = range && rectAt(tree, plan.rects[moving.part], moving.path);
    if (range && region) {
      const half = PARTITION / 2;
      const [lo, hi] = range.axis === 'x' ? [region.x0, region.x1] : [region.z0, region.z1];
      const sides = [
        [lo, range.cut - half],
        [range.cut + half, hi],
      ];
      for (const [from, to] of sides) {
        const middle = (from + to) / 2;
        const spot = range.axis === 'x' ? { x: middle, y: region.z0 + px(18) } : { x: region.x0 + px(34), y: middle + px(4) };
        svgNode('text', { class: 'plan-dim', ...spot, 'font-size': px(12), 'stroke-width': px(3) }, svg).textContent = fmt(
          to - from,
        );
      }
    }
  }

  // Тартып жатқан бөліктің болашақ орны мен өлшемі (сыймаса — қызыл).
  const pulled = planEdit.pull?.preview;
  if (pulled) {
    const { rect, ok, item } = pulled;
    svgNode('rect', { class: `plan-pulled${ok ? '' : ' is-bad'}`, x: rect.x0, y: rect.z0, width: rect.x1 - rect.x0, height: rect.z1 - rect.z0, 'stroke-width': px(2) }, svg);
    const [w, d] = [item.width, item.depth];
    const label = `${fmt(w)} × ${fmt(d)} ${t('unitM')}`;
    svgNode('text', { class: 'plan-dim', x: (rect.x0 + rect.x1) / 2, y: (rect.z0 + rect.z1) / 2 + px(4), 'font-size': px(12.5), 'stroke-width': px(3) }, svg).textContent = label;
  }

  // Таңдалған жалғанған бөліктің сыртқы қабырғасы: оны тартып ұзындығын да, орнын да өзгертуге болады.
  const own = !grab && !planEdit.drag && !planEdit.pull ? annexNow : null;
  if (own) {
    const r = own.placed.rect;
    const pad = Math.max(0.18, px(10));
    const edge = {
      right: { x: r.x1 - pad, y: r.z0, width: 2 * pad, height: r.z1 - r.z0 },
      left: { x: r.x0 - pad, y: r.z0, width: 2 * pad, height: r.z1 - r.z0 },
      front: { x: r.x0, y: r.z1 - pad, width: r.x1 - r.x0, height: 2 * pad },
      back: { x: r.x0, y: r.z0 - pad, width: r.x1 - r.x0, height: 2 * pad },
    }[own.item.side];
    svgNode('rect', { class: 'plan-pull', ...edge, 'data-annex': own.item.id, 'aria-hidden': 'true' }, svg);
  }

  // «+»: таңдалған бөлменің сыртқы жағына бөлме жалғау. Үстіне апарғанда болашақ бөліктің орны көрінеді.
  // Басса — 4 × 4 м бөлме; басып тұрып сыртқа тартса — бөлме меңзермен бірге созылып, қабырға бойымен жылжиды.
  if (!grab && !planEdit.drag && !planEdit.pull) {
    for (const { item, at, rect } of offers) {
      // «+» қабырғадан кемінде 26 пиксель қашық тұрады: сыртқы қабырғаны тартатын жермен қабаттаспасын.
      const extra = Math.max(0, px(26) - 0.55);
      const normal = { right: [1, 0], left: [-1, 0], front: [0, 1], back: [0, -1] }[item.side];
      const [x, z] = [at[0] + normal[0] * extra, at[1] + normal[1] * extra];
      const add = svgNode(
        'g',
        { class: 'plan-add', tabindex: 0, role: 'button', 'aria-label': t('planAdd'), 'data-add': item.side },
        svg,
      );
      svgNode('title', {}, add).textContent = t('planAdd');
      svgNode('rect', { class: 'plan-offer', x: rect.x0, y: rect.z0, width: rect.x1 - rect.x0, height: rect.z1 - rect.z0, 'stroke-width': px(1.5) }, add);
      svgNode('circle', { cx: x, cy: z, r: px(12), 'stroke-width': px(2) }, add);
      const arm = px(5.5);
      svgNode('path', { d: `M${x - arm} ${z}H${x + arm}M${x} ${z - arm}V${z + arm}`, 'stroke-width': px(2.2) }, add);
    }
  }

  // Тартылып жүрген бөлменің аты меңзердің жанында.
  if (grab?.at) {
    const room = plan.floor.rooms.find((one) => sameRoom(one, grab));
    if (room) {
      const label = roomName(room);
      const [x, z] = grab.at;
      const width = px(label.length * 7.6 + 20);
      const ghost = svgNode('g', { class: 'plan-ghost' }, svg);
      svgNode('rect', { x: x - width / 2, y: z - px(30), width, height: px(24), rx: px(5) }, ghost);
      svgNode('text', { x, y: z - px(13.5), 'font-size': px(12.5) }, ghost).textContent = label;
    }
  }
  svg.classList.toggle('is-grabbing', Boolean(grab));

  // Қайта салғанда фокус жоғалмасын (пернетақтамен жылжытып отырғанда).
  if (planEdit.focus) {
    const { part, path, kind } = planEdit.focus;
    const selector = `${kind === 'wall' ? '.plan-wall' : '.plan-space'}[data-part="${part}"][data-path="${path}"]`;
    svg.querySelector(selector)?.focus({ preventScroll: true });
  }
}

// Жалғанған бөліктің құралдары: қай қабаттан қай қабатқа дейін, ені, ұзындығы, орны, өшіру.
function renderPlanAnnex(plan) {
  const box = $('#plan-annex');
  const found = selectedAnnex(plan);
  box.hidden = !found;
  if (!found) return;
  const { item, placed } = found;
  const parent = partFloors(plan.house, placed.parent) ?? { from: 1, to: plan.house.floors };
  const fill = (select, from, to, value) => {
    const key = `${state.lang}:${from}-${to}`;
    if (select.dataset.range !== key) {
      select.textContent = '';
      for (let n = from; n <= to; n += 1) {
        const option = document.createElement('option');
        option.value = String(n);
        option.textContent = t('floorN', { n });
        select.append(option);
      }
      select.dataset.range = key;
    }
    select.value = String(value);
  };
  fill($('#plan-annex-from'), parent.from, placed.to, placed.from);
  fill($('#plan-annex-to'), placed.from, Math.min(parent.to, plan.house.floors), placed.to);
  const values = { width: item.width, depth: item.depth, shift: item.offset };
  for (const [name, value] of Object.entries(values)) {
    const input = $(`#plan-annex-${name}`);
    if (document.activeElement !== input) input.value = inputText(value);
  }
}

// Таңдалған бөлменің құралдары: аты, өлшемі, бөлу, біріктіру.
function renderPlanRoom(plan) {
  const box = $('#plan-room');
  const selected = planEdit.selected;
  const room = selected && plan.floor.rooms.find((one) => sameRoom(one, selected));
  box.hidden = !room;
  // Бөлме таңдалғанда көмек мәтінінің орнына оның құралдары тұрады (аласа экранға сыю үшін).
  $('#plan-edit .plan-hint').hidden = Boolean(room);
  if (!room) return;
  const tree = plan.trees[selected.part];
  const rect = plan.rects[selected.part];

  const select = $('#plan-room-key');
  if (select.dataset.lang !== state.lang) {
    select.textContent = '';
    for (const key of ROOM_KEYS) {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = t(key);
      select.append(option);
    }
    select.dataset.lang = state.lang;
  }
  select.value = room.key;

  const sizes = { x: room.rect.x1 - room.rect.x0, z: room.rect.z1 - room.rect.z0 };
  for (const axis of ['x', 'z']) {
    const input = $(`#plan-room-${axis}`);
    if (document.activeElement !== input) input.value = inputText(sizes[axis]);
    input.disabled = !canResize(tree, selected.path, axis);
  }
  $('#plan-split-x').disabled = !splitRoom(tree, selected.path, rect, 'x');
  $('#plan-split-z').disabled = !splitRoom(tree, selected.path, rect, 'z');
  const merge = $('#plan-merge');
  merge.disabled = !mergeRoom(tree, selected.path);
  merge.title = merge.disabled ? t('planMergeNo') : '';
  renderPlanAnnex(plan);
}

let planRendering = false; // сызба салынып жатқанда қайта шақырылса, елемейміз

function renderPlanEdit() {
  if (!planEdit.open || planRendering) return;
  planRendering = true;
  try {
    drawPlanEdit();
  } finally {
    planRendering = false;
  }
}

function drawPlanEdit() {
  const plan = currentPlan();
  if (!plan.floor) return; // бөлмелер өшірулі
  planEdit.level = plan.level;
  // Таңдалған бөлме жоғалған болса (Ctrl+Z, басқа қабат), таңдау алынады.
  if (planEdit.selected && !plan.floor.rooms.some((room) => sameRoom(room, planEdit.selected))) {
    planEdit.selected = null;
  }
  renderPlanFloors(plan);
  renderPlanSvg(plan);
  renderPlanRoom(plan);
  const badge = $('#plan-state');
  badge.textContent = t(plan.own ? 'planOwn' : 'planAuto');
  badge.toggleAttribute('data-own', plan.own);
  $('#plan-reset').disabled = !plan.own;
  const room = planEdit.selected && plan.floor.rooms.find((one) => sameRoom(one, planEdit.selected));
  view?.setPlanEdit?.({ level: plan.level, selected: room?.rect ?? null, inset: planInset() });
}

// Жоспар терезесі 3D-нің қай жерін жауып тұр: кең экранда сол жағын, тар экранда астыңғы жағын.
function planInset() {
  const box = $('#plan-edit').getBoundingClientRect();
  const viewport = $('#viewport').getBoundingClientRect();
  if (!box.width || !viewport.width) return { left: 0, bottom: 0 };
  return window.matchMedia('(min-width: 900px)').matches
    ? { left: Math.round(Math.max(0, box.right - viewport.left)), bottom: 0 }
    : { left: 0, bottom: Math.round(Math.max(0, viewport.bottom - box.top)) };
}

function openPlanEdit() {
  // Бөлмелер өшірулі болса, алдымен қосамыз.
  if (state.params.rooms === 'none') setParam('rooms', 'auto');
  if (!$('#panel').hidden) $('#tools-close').click();
  if (!$('#sketch').hidden) $('#sketch-close').click();
  if (view?.walking) view.setWalk(false);
  setRotating(false);
  markView(null);
  Object.assign(planEdit, { open: true, selected: null, drag: null, hot: null, grab: null, focus: null });
  $('#plan-edit').hidden = false;
  renderPlanEdit();
  markView('top');
  $('#plan-floors button[aria-pressed="true"]')?.focus();
}

function closePlanEdit() {
  if (!planEdit.open) return;
  Object.assign(planEdit, { open: false, selected: null, drag: null, hot: null, grab: null, focus: null });
  $('#plan-edit').hidden = true;
  view?.setPlanEdit?.(null);
  markView('3d');
  $('#tools-open').focus();
}

// 3D-де қабырға тартылды (scene.js хабарлайды). position = null — тек аяқталды.
function planWallFrom3d(part, path, position, final) {
  if (!planEdit.open) return;
  planEdit.hot = final ? null : { part, path };
  if (position === null) applyPlanText(state.params.plans, true);
  else placeWall(part, path, position, final);
}

// 3D-де бөлме тартылып, басқа бөлменің үстіне апарылды: орындары ауысады.
function planSwapFrom3d(from, to) {
  if (planEdit.open) swapPlanRooms(from, to);
}

// 3D-де бөлме басылды: жоспар терезесінде таңдалады.
function planPickFrom3d(part, path) {
  if (!planEdit.open) return;
  planEdit.selected = { part, path };
  planEdit.focus = null;
  renderPlanEdit();
}

function bindPlanEdit() {
  const svg = $('#plan-svg');

  svg.addEventListener('pointerdown', (event) => {
    // «+» не жалғанған бөліктің сыртқы қабырғасы: тартып бөлме қосу, ұзындығы мен орнын өзгерту.
    const add = event.target.closest?.('[data-add]');
    const edge = event.target.closest?.('[data-annex]');
    if (add || edge) {
      event.preventDefault();
      svg.setPointerCapture(event.pointerId);
      planEdit.pull = { add: add?.dataset.add ?? null, annex: edge?.dataset.annex ?? null, id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, preview: null };
      return;
    }
    const target = event.target.closest?.('[data-path]');
    if (!target) return;
    const item = { part: Number(target.dataset.part), path: target.dataset.path };
    if (target.classList.contains('plan-wall')) {
      event.preventDefault();
      svg.setPointerCapture(event.pointerId);
      planEdit.drag = { ...item, axis: target.dataset.axis, id: event.pointerId };
      planEdit.focus = null;
    } else {
      planEdit.selected = item;
      planEdit.focus = { ...item, kind: 'room' };
      // Бөлмені тартып басқа бөлменің үстіне апарса, орындары ауысады.
      planEdit.grab = { ...item, id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, over: null, at: null };
      svg.setPointerCapture(event.pointerId);
    }
    renderPlanEdit();
  });
  svg.addEventListener('pointermove', (event) => {
    const pull = planEdit.pull;
    if (pull?.id === event.pointerId) {
      if (!pull.moved && Math.hypot(event.clientX - pull.x, event.clientY - pull.y) < 6) return;
      pull.moved = true;
      pull.preview = pullPreview(pull, planPoint(svg, event));
      renderPlanEdit();
      return;
    }
    const grab = planEdit.grab;
    if (grab?.id === event.pointerId) {
      if (!grab.moved && Math.hypot(event.clientX - grab.x, event.clientY - grab.y) < 6) return;
      grab.moved = true;
      grab.at = planPoint(svg, event);
      const over = currentPlan().floor?.rooms.find((room) => insideRect(room.rect, grab.at));
      grab.over = over && !sameRoom(over, grab) ? { part: over.part, path: over.path } : null;
      renderPlanEdit();
      return;
    }
    const drag = planEdit.drag;
    if (drag?.id !== event.pointerId) return;
    const [x, z] = planPoint(svg, event);
    placeWall(drag.part, drag.path, drag.axis === 'x' ? x : z, false);
  });
  const release = (event) => {
    const pull = planEdit.pull;
    if (pull?.id === event.pointerId) {
      planEdit.pull = null;
      if (event.type !== 'pointerup') return renderPlanEdit();
      if (!pull.moved) return pull.add ? addAnnex(pull.add) : renderPlanEdit(); // жай басу
      return finishPull(pull);
    }
    const grab = planEdit.grab;
    if (grab?.id === event.pointerId) {
      planEdit.grab = null;
      if (grab.moved && grab.over && event.type === 'pointerup') swapPlanRooms(grab, grab.over);
      else renderPlanEdit();
      return;
    }
    if (planEdit.drag?.id !== event.pointerId) return;
    planEdit.drag = null;
    applyPlanText(state.params.plans, true);
  };
  svg.addEventListener('pointerup', release);
  svg.addEventListener('pointercancel', release);

  // Пернетақта: қабырға көрсеткілермен жылжиды (Shift — 0,5 м), бөлме Enter-мен таңдалады.
  svg.addEventListener('keydown', (event) => {
    const target = event.target.closest?.('[data-path]');
    if (!target) return;
    const item = { part: Number(target.dataset.part), path: target.dataset.path };
    if (target.classList.contains('plan-wall')) {
      const keys = target.dataset.axis === 'x' ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };
      const direction = keys[event.key];
      if (!direction) return;
      event.preventDefault();
      const plan = currentPlan();
      const range = wallRange(plan.trees[item.part], item.path, plan.rects[item.part]);
      if (!range) return;
      planEdit.focus = { ...item, kind: 'wall' };
      placeWall(item.part, item.path, range.cut + direction * (event.shiftKey ? 0.5 : 0.05), true, { separate: false });
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      planEdit.selected = item;
      planEdit.focus = { ...item, kind: 'room' };
      renderPlanEdit();
    }
  });
  // Фокус жоспардан шықса, қабырғаның өлшем жазуы жасырылады. Сызба қайта салынғанда да
  // ескі элементтен фокус кетеді (ол жаңасына қайтады), сондықтан сәл кейін тексереміз.
  svg.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!planEdit.open || svg.contains(document.activeElement) || planEdit.focus?.kind !== 'wall') return;
      planEdit.focus = null;
      renderPlanEdit();
    }, 0);
  });

  $('#plan-room-key').addEventListener('change', (event) => {
    editRoom((tree, path) => setRoomKey(tree, path, event.target.value));
  });
  for (const axis of ['x', 'z']) {
    const input = $(`#plan-room-${axis}`);
    input.addEventListener('change', () => {
      const value = parseNumber(input.value);
      if (value !== null) editRoom((tree, path, rect) => resizeRoom(tree, path, rect, axis, value));
      // Нақты шыққан өлшем (шектен асса, қабырға шекте тоқтайды).
      const plan = currentPlan();
      const room = plan.floor?.rooms.find((one) => sameRoom(one, planEdit.selected));
      if (room) input.value = inputText(axis === 'x' ? room.rect.x1 - room.rect.x0 : room.rect.z1 - room.rect.z0);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        input.dispatchEvent(new Event('change'));
      }
    });
  }
  for (const axis of ['x', 'z']) {
    $(`#plan-split-${axis}`).addEventListener('click', () => {
      const done = editRoom((tree, path, rect) => splitRoom(tree, path, rect, axis), (path) => `${path}a`);
      if (!done) toast(t('planSplitNo'));
    });
  }
  $('#plan-merge').addEventListener('click', () => {
    const done = editRoom((tree, path) => mergeRoom(tree, path), (path) => path.slice(0, -1));
    if (!done) toast(t('planMergeNo'));
  });
  $('#plan-copy').addEventListener('click', () => {
    const plan = currentPlan();
    applyPlanText(copyToFloors(state.params.plans, plan.house.floors, floorOf(plan.rects, plan.trees)));
    toast(t('planCopied'));
  });
  $('#plan-reset').addEventListener('click', () => {
    planEdit.selected = null;
    writePlan({ level: planEdit.level }, null);
  });

  // «+»: сол жаққа бөлме жалғау (тінтуірмен не пернетақтамен).
  svg.addEventListener('keydown', (event) => {
    const add = event.target.closest?.('[data-add]');
    if (!add || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    addAnnex(add.dataset.add);
  });

  // Жалғанған бөліктің құралдары.
  const annexNow = () => selectedAnnex(currentPlan());
  for (const end of ['from', 'to']) {
    $(`#plan-annex-${end}`).addEventListener('change', (event) => {
      const found = annexNow();
      if (found) editAnnex(found.item.id, { [end]: Number(event.target.value) });
    });
  }
  // Ені мен орны ата-бөліктің қабырғасынан шықпайтындай шектеледі.
  const annexInput = (name, change) => {
    const input = $(`#plan-annex-${name}`);
    input.addEventListener('change', () => {
      const found = annexNow();
      const value = parseNumber(input.value);
      if (!found || value === null) {
        renderPlanEdit();
        return;
      }
      const span = sideSpan(found.placed.parentRect, found.item.side);
      editAnnex(found.item.id, change(value, found.item, span.hi - span.lo));
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        input.dispatchEvent(new Event('change'));
      }
    });
  };
  const limit = (value, lo, hi) => Math.min(Math.max(value, lo), hi);
  annexInput('width', (value, item, room) => {
    const width = round2(limit(value, MIN_ANNEX, Math.min(MAX_ANNEX, room)));
    const free = Math.max(0, (room - width) / 2);
    return { width, offset: round2(limit(item.offset, -free, free)) };
  });
  annexInput('depth', (value) => ({ depth: round2(limit(value, MIN_ANNEX, MAX_ANNEX)) }));
  annexInput('shift', (value, item, room) => {
    const free = Math.max(0, (room - item.width) / 2);
    return { offset: round2(limit(value, -free, free)) };
  });
  $('#plan-annex-delete').addEventListener('click', () => {
    const found = annexNow();
    if (found) deleteAnnex(found.item.id);
  });
  $('#plan-done').addEventListener('click', closePlanEdit);
  $('#plan-edit-close').addEventListener('click', closePlanEdit);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && planEdit.open && !planEdit.drag) closePlanEdit();
  });
  // Терезенің өлшемі өзгерсе, жазулардың өлшемі де сай болсын.
  new ResizeObserver(() => renderPlanEdit()).observe(svg);
}

// ---- Құралдар панелі ----

// Оң жақтан шығатын панель. Esc басқанда немесе 3D көрініске басқанда жабылады.
function bindPanel() {
  const panel = $('#panel');
  const open = $('#tools-open');
  const close = $('#tools-close');

  const show = (on) => {
    panel.hidden = !on;
    open.setAttribute('aria-expanded', String(on));
    (on ? close : open).focus();
  };

  open.addEventListener('click', () => show(true));
  close.addEventListener('click', () => show(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) show(false);
  });
}

// Штампты жию және ашу. Кіші экранда штамп модельді жаппас үшін әдепкіде жиылып тұрады;
// пайдаланушы таңдауы браузерде сақталады.
const STAMP_KEY = '3d-ai:stamp';
function bindStamp() {
  const stamp = $('.stamp');
  const toggle = $('#stamp-toggle');
  let collapsed = null;
  try {
    const saved = localStorage.getItem(STAMP_KEY);
    if (saved) collapsed = saved === 'collapsed';
  } catch {
    // Сақталған таңдау жоқ.
  }
  if (collapsed === null) {
    // Штамп модельді жаппасын: тек кең әрі биік экранда ашық тұрады.
    collapsed = !window.matchMedia('(min-width: 1200px)').matches || window.innerHeight < 800;
  }
  const apply = () => {
    stamp.toggleAttribute('data-collapsed', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
  };
  apply();
  toggle.addEventListener('click', () => {
    collapsed = !collapsed;
    apply();
    try {
      localStorage.setItem(STAMP_KEY, collapsed ? 'collapsed' : 'open');
    } catch {
      // Сақтау мүмкін болмаса да, батырма жұмыс істейді.
    }
  });
}

// 3D көріністі бөлек жүктейміз: Three.js жүктелмесе де, панель мен штамп жұмыс істей береді.
async function startScene() {
  let createScene;
  try {
    ({ createScene } = await import('./scene.js'));
  } catch (error) {
    console.error(error);
    state.status = 'noLibrary';
    renderStatus();
    return;
  }
  try {
    view = createScene($('#viewport'), {
      onInteract: () => markView(null),
      // Бөлмені басқанда камера соның ішіне кіреді.
      onRoom: (room, level) => {
        markView('inside');
        toast(`${t(room.key)} · ${t('floorN', { n: level })}`);
      },
      // Жоспар терезесі ашық тұрғанда: 3D-де қабырғаны тарту, бөлмені таңдау.
      onPlanWall: planWallFrom3d,
      onPlanPick: planPickFrom3d,
      onPlanSwap: planSwapFrom3d,
    });
    view.setRoomText(roomText);
  } catch (error) {
    console.error(error);
    state.status = 'noWebgl';
    renderStatus();
    return;
  }
  state.status = null;
  renderStatus();
  for (const button of $$('.tools button, .views button')) button.disabled = false;
  refresh();
  // Бет ашылғанда ғимарат көз алдында тұрғызылады.
  view.playBuild();
}

load();
// Сілтемеде үйдің параметрлері болса, олар сақталған жобаның орнына қолданылады.
const shared = applyShared();
history = createHistory(state.params);
buildPanel();
for (const item of NUMBER_ITEMS) $(`#f-${item.name}`).value = inputText(shownValue(item.name));
bindLanguage();
bindTools();
bindProjects();
bindDescribe();
bindHistory();
bindPlanEdit();
bindStamp();
bindPanel();
renderControls();
renderTexts();
if (shared) toast(t('shareOpened'));
startScene();
