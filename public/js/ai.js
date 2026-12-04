// AI арқылы сипаттау: ерікті сөйлемді Claude моделіне жіберіп, параметрлерге айналдыру.
//
// Бұл файл интернетке өзі шықпайды және браузерді қолданбайды: ол тек
//   1) модельге жіберілетін сұрауды құрады (aiRequest),
//   2) модельдің жауабын оқып, тексереді (readReply).
// Сұрауды сервер жібереді (server.js), себебі API кілті сыртқа шықпауы керек.
//
// parse.js — кілт керек етпейтін жергілікті нұсқа. Бұл файл — кілт болғанда
// қосымша мүмкіндік: «ата-анама арналған жайлы үй» тәрізді ерікті сөйлемді де түсінеді.

import { BALCONY_TOP, CHOICES, COLOR_PARAMS, DEFAULTS, LIMITS } from './params.js';
import { pickParams } from './parse.js';

export const AI_MODEL = 'claude-haiku-5-5'; // жылдам және арзан модель
export const AI_URL = 'https://api.anthropic.com/v1/messages';
export const AI_VERSION = '2023-06-01';
export const MAX_TEXT = 400; // сипаттаманың ең көп ұзындығы (таңба)
export const MAX_TOKENS = 1024;

// Модельге параметрлердің тізімін көрсету. Шектер params.js-тен алынады, сондықтан
// бір жерде өзгерсе, нұсқаулық та өзімен бірге өзгереді.
export function schemaText() {
  const lines = [];
  for (const [name, limit] of Object.entries(LIMITS)) {
    const kind = limit.integer ? 'бүтін сан' : 'сан';
    lines.push(`${name}: ${kind}, ${limit.min}…${limit.max}`);
  }
  for (const [name, values] of Object.entries(CHOICES)) {
    lines.push(`${name}: ${values.join(' | ')}`);
  }
  for (const name of COLOR_PARAMS) {
    lines.push(`${name}: "#rrggbb" түріндегі түс`);
  }
  return lines.join('\n');
}

// Модельге берілетін нұсқаулық.
export function systemPrompt() {
  return [
    'Сен — сәулетшінің көмекшісісің. Пайдаланушы үйді сөзбен сипаттайды,',
    'сен оны 3D модельдің параметрлеріне айналдырасың.',
    '',
    'Тек JSON нысанын қайтар, басқа ештеңе жазба (түсініктеме де, ```белгісі де керек емес).',
    'Пайдаланушы айтқан немесе айтқанынан анық шығатын параметрлерді ғана қос.',
    'Айтылмағанын тастап кет — ол өзгеріссіз қалады.',
    'Сан метрмен (ұзындық) және градуспен (еңіс) беріледі.',
    '',
    'Мүмкін параметрлер (аты: түрі немесе мүмкін мәндері):',
    schemaText(),
    '',
    'Ескертпелер:',
    '- building — ғимараттың түрі (үй, көпқабатты үй, дүкен, мектеп, мешіт, қойма, гараж, монша).',
    '  Түрі айтылса, міндетті түрде қой: оның әдепкі өлшемдері автоматты қойылады.',
    '- style — сырт келбеті (заманауи, классика, қазақы, шале, хай-тек). Айтылса, қой.',
    '- front — үйдің алдыңғы (есік тұрған) жағы, back — арты, left/right — бүйірі.',
    '- Бөлме көрсетілсе, rooms: "auto" қой.',
    '- Телім, қоршау немесе ағаш айтылса, site: "on" қой.',
    '- Балкон болса, үй кемінде екі қабатты болуы керек (floors ≥ 2).',
    `- balconyFloor — балкондар қай қабаттан, balconyTo — қай қабатқа дейін. «Әр қабатта» десе,`,
    `  balconyFloor: 2, balconyTo: ${BALCONY_TOP} (${BALCONY_TOP} — ең жоғарғы қабатқа дейін).`,
    '- Мансарда терезесі (attic) тек еңісті шатырмен болады (roofType: "gable" немесе "hip").',
    `- Әдепкі үй: ${DEFAULTS.length} x ${DEFAULTS.width} м, ${DEFAULTS.floors} қабат.`,
    '',
    'Мысал. «Ата-анама арналған бір қабатты жайлы үй, үлкен терраса, гараж»',
    '{"building":"house","floors":1,"length":13,"width":10,"roofType":"hip","terraceWall":"front",'
      + '"terraceWidth":6,"terraceDepth":3,"terraceCover":"covered","garageSide":"right",'
      + '"rooms":"auto","roomCount":4}',
    'Мысал. «Ауылға заманауи мешіт керек, 300 адамға»',
    '{"building":"mosque","style":"modern","length":22,"width":22,"floors":1,"floorHeight":7.5}',
  ].join('\n');
}

// Модельге жіберілетін сұраудың денесі.
export function aiRequest(text, { model = AI_MODEL, maxTokens = MAX_TOKENS } = {}) {
  const clean = String(text ?? '').trim().slice(0, MAX_TEXT);
  if (!clean) return null;
  return {
    model,
    max_tokens: maxTokens,
    temperature: 0,
    system: systemPrompt(),
    messages: [{ role: 'user', content: clean }],
  };
}

// Жауаптың ішінен JSON нысанын табады: модель кейде мәтін немесе ``` қосып жібереді.
export function extractJson(text) {
  const source = String(text ?? '');
  const fenced = source.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : source;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(body.slice(start, end + 1));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

// Модельдің жауабындағы мәтінді жинайды (Anthropic API-дің пішімі).
export function replyText(payload) {
  const parts = payload?.content;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((part) => part?.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n');
}

// Жауапты оқып, тексерілген параметрлерді қайтарады.
// Нәтиже: { params, found, error } — error: null | 'json' | 'nothing'.
export function readReply(payload) {
  const object = extractJson(replyText(payload));
  if (!object) return { params: {}, found: [], error: 'json' };
  const { params, found } = pickParams(object);
  return { params, found, error: found.length ? null : 'nothing' };
}
