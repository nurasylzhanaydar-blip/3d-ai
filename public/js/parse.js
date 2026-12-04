// Үйді сөзбен сипаттау: мәтінді параметрлерге айналдырады.
//
// «Екі қабатты, 12 х 9 м, төрт еңісті шатыры бар, оң жағында гаражы бар үй» деген сөйлемнен
// { floors: 2, length: 12, width: 9, roofType: 'hip', garageSide: 'right' } шығады.
//
// Үш тілде де (қазақша, орысша, ағылшынша) жұмыс істейді. Сөздің жалғауына қарамау үшін
// түбірі ғана ізделеді: «гараж», «гаражы», «гаражымен» — бәрі бір.
// Интернет те, кілт те керек емес: бәрі браузердің өзінде есептеледі.
//
// Нәтиже: { params, found: [{ name, value }], text }
// params — тек түсінікті болған параметрлер (қалғаны өзгермейді).

import { CHOICES, COLOR_PARAMS, LIMITS, clamp, round2, validateColor } from './params.js';

// Сөзбен жазылған сандар.
const WORDS = Object.freeze({
  бір: 1, екі: 2, үш: 3, төрт: 4, бес: 5, алты: 6, жеті: 7, сегіз: 8,
  один: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
});
// «Екіқабатты», «двухэтажный» тәрізді қосылып жазылған сандар.
const PREFIX = Object.freeze({
  одно: 1, двух: 2, трех: 3, трёх: 3, четырех: 4, четырёх: 4, пяти: 5, шести: 6,
});

const NUMBER = '(\\d+(?:[.,]\\d+)?)';

// Сөзбен айтылған сандар. Бірліктер мен ондықтар бөлек тұр: «жиырма бес» = 25.
const UNITS = Object.freeze({
  бір: 1, екі: 2, үш: 3, төрт: 4, бес: 5, алты: 6, жеті: 7, сегіз: 8, тоғыз: 9,
  один: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
});

const TENS = Object.freeze({
  он: 10, жиырма: 20, отыз: 30, қырық: 40, елу: 50, алпыс: 60, жетпіс: 70, сексен: 80, тоқсан: 90,
  двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70,
  восемьдесят: 80, девяносто: 90,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
});

// Бір сөзбен айтылатын сандар (орысша мен ағылшыншада 10–19 бөлек сөз).
const WHOLE = Object.freeze({
  десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14,
  пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
});

const group = (words) => [...words].sort((a, b) => b.length - a.length).join('|');
const EDGE = '(?<![\\p{L}\\d])'; // сөздің басы: басқа сөздің ішінде тұрмауы керек
const AFTER = '(?![\\p{L}\\d])';

// Қазақша өлшем айтылғанда санға жалғау жабысады: «тоғызға жеті», «он төртке он».
const SUFFIX = '(ға|ге|қа|ке)';

// Сөзбен айтылған сандарды цифрға айналдырады.
// «он төрт метр» → «14 метр», «двадцать пять» → «25», «тоғызға жеті» → «9ға 7».
export function spokenNumbers(text) {
  let out = String(text ?? '').replace(/(\p{L})-(\p{L})/gu, '$1 $2');
  const singles = { ...WHOLE, ...TENS, ...UNITS };

  // 1) Жалғауы бар сандар: «он төртке», «тоғызға». Жалғау санға жабысып қалады.
  out = out.replace(
    new RegExp(`${EDGE}(${group(Object.keys(TENS))})\\s+(${group(Object.keys(UNITS))})${SUFFIX}(?=\\s|$)`, 'giu'),
    (whole, ten, unit, suffix) => `${TENS[ten.toLowerCase()] + UNITS[unit.toLowerCase()]}${suffix}`,
  );
  out = out.replace(
    new RegExp(`${EDGE}(${group(Object.keys(singles))})${SUFFIX}(?=\\s|$)`, 'giu'),
    (whole, word, suffix) => `${singles[word.toLowerCase()]}${suffix}`,
  );

  // 2) Ондық + бірлік: «жиырма бес», «twenty five».
  out = out.replace(
    new RegExp(`${EDGE}(${group(Object.keys(TENS))})\\s+(${group(Object.keys(UNITS))})${AFTER}`, 'giu'),
    (whole, ten, unit) => String(TENS[ten.toLowerCase()] + UNITS[unit.toLowerCase()]),
  );

  // 3) Жалғыз тұрған сандар.
  out = out.replace(
    new RegExp(`${EDGE}(${group(Object.keys(singles))})${AFTER}`, 'giu'),
    (word) => String(singles[word.toLowerCase()]),
  );

  return out.replace(/[ \t]+/g, ' ').trim();
}


// Мәтінді біркелкі түрге келтіреді: кіші әріп, бір бос орын, үтірдің орнына нүкте,
// «×» мен кириллицадағы «х» — латынның «x» әрпі.
export function normalize(text) {
  return spokenNumbers(String(text ?? ''))
    .toLowerCase()
    .replace(/[×хx]\s*(?=\d)/g, 'x ')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[ \s]+/g, ' ')
    .trim();
}

// Сан сөздің алдында тұр: «2 қабат», «екі қабатты», «двухэтажный».
function numberBefore(text, pattern) {
  const digits = text.match(new RegExp(`${NUMBER}\\s*(?:-|–)?\\s*(?:${pattern})`, 'i'));
  if (digits) return Number(digits[1]);
  const words = Object.keys(WORDS).join('|');
  const spelled = text.match(new RegExp(`(?:^|[^а-яәөүұқғңһіa-z])(${words})\\s*(?:-|–)?\\s*(?:${pattern})`, 'i'));
  if (spelled) return WORDS[spelled[1]];
  const glued = text.match(new RegExp(`(${Object.keys(PREFIX).join('|')})(?:${pattern})`, 'i'));
  return glued ? PREFIX[glued[1]] : null;
}

// Сан сөздің артында тұр: «ұзындығы 12», «длина 12 м», «цоколь 0.8».
// Араларында үтір болмауы керек: «цоколь 0.8, 5 бөлме» дегенде 5-ті цокольге жазып алмау үшін.
function numberAfter(text, pattern) {
  const match = text.match(new RegExp(`(?:${pattern})[^,;.\\d]{0,12}${NUMBER}`, 'i'));
  return match ? Number(match[1]) : null;
}

// Өлшемдер («ұзындығы 12») сөзден кейін, ал саналатындар («2 қабат») сөздің алдында тұрады.
const measure = (text, pattern) => numberAfter(text, pattern) ?? numberBefore(text, pattern);
const count = (text, pattern) => numberBefore(text, pattern);

// Санды параметрдің шегіне сыйғызады.
function fit(name, value) {
  const limit = LIMITS[name];
  if (!limit || !Number.isFinite(value)) return null;
  const fitted = limit.integer ? Math.round(value) : round2(value);
  return clamp(fitted, limit.min, limit.max);
}

// Сөз тіркесі мәтінде бар ма.
const has = (text, pattern) => new RegExp(pattern, 'i').test(text);

// Бағытты білдіретін сөздер.
const DIRECTIONS = Object.freeze([
  ['front', 'алд|перед|фасад|front'],
  ['back', 'арт|зад|сзади|back'],
  ['left', 'сол жақ|солға|слева|левой|left'],
  ['right', 'оң жақ|оңға|справа|правой|right'],
]);

// Мәтін үтірмен бөлінген сөйлемшелерге бөлінеді. «балкон артта, терраса сол жақта» дегенде
// «артта» балконға, «сол жақта» террасаға тиесілі: әрқайсысы өз сөйлемшесінде ізделеді.
// Нүкте тек сан болмаса бөледі («12.5» бүтін қалады).
function clauseAround(text, at) {
  let start = 0;
  let end = text.length;
  for (const mark of text.matchAll(/[,;]|\.(?!\d)/g)) {
    if (mark.index < at) start = mark.index + 1;
    else {
      end = mark.index;
      break;
    }
  }
  return { clause: text.slice(start, end), at: at - start };
}

// Сөзге (topic) ең жақын тұрған бағытты табады. Сөйлемшеде болмаса, null.
function direction(text, topic, allowed) {
  const found = text.search(new RegExp(topic, 'i'));
  if (found < 0) return null;
  const { clause, at } = clauseAround(text, found);
  let best = null;
  for (const [name, pattern] of DIRECTIONS) {
    if (!allowed.includes(name)) continue;
    for (const match of clause.matchAll(new RegExp(pattern, 'gi'))) {
      const distance = Math.abs(match.index - at);
      if (!best || distance < best.distance) best = { name, distance };
    }
  }
  return best?.name ?? null;
}

const sideNear = (text, topic) => direction(text, topic, ['left', 'right']);
const wallNear = (text, topic) => direction(text, topic, ['front', 'back', 'left', 'right']);

// ---- Балкондардың қабаттары ----
// «балкон 2-қабаттан 5-қабатқа дейін», «балконы со 2 по 5 этаж», «balconies from floor 2 to 5»,
// «әр қабатта балкон», «балкон 3-қабатта».

const BALCONY = 'балкон|balcon';

// Реттік сан есімдер: «екінші», «второго», «second» → 2.
const ORDINALS = Object.freeze([
  [1, 'бірінші|first|перв\\p{L}*'],
  [2, 'екінші|second|втор\\p{L}*'],
  [3, 'үшінші|third|трет\\p{L}*'],
  [4, 'төртінші|fourth|четв[её]рт\\p{L}*'],
  [5, 'бесінші|fifth|пят(?:ый|ого|ом|ому|ой)'],
  [6, 'алтыншы|sixth|шест(?:ой|ого|ом|ому)'],
  [7, 'жетінші|seventh|седьм\\p{L}*'],
  [8, 'сегізінші|eighth|восьм\\p{L}*'],
  [9, 'тоғызыншы|ninth|девят(?:ый|ого|ом|ому|ой)'],
  [10, 'оныншы|tenth|десят(?:ый|ого|ом|ому|ой)'],
]);

// Қабаттың нөмірі: цифр (реттік жалғауымен: «2-ші», «5-го», «3rd») немесе реттік сөз.
const FLOOR_NO =
  `${EDGE}(\\d+|${ORDINALS.map(([, words]) => words).join('|')})` +
  '(?:\\s*-?\\s*(?:інші|ыншы|нші|ншы|ші|шы)(?![\\p{L}])|\\s*-\\s*(?:его|ого|ой|ый|ий|го|ом|ем|му|й|м)(?![\\p{L}])|(?:st|nd|rd|th)(?![\\p{L}]))?';

// FLOOR_NO тапқан сөзді санға айналдырады.
function floorNumber(word) {
  if (/^\d+$/.test(word)) return Number(word);
  const found = ORDINALS.find(([, words]) => new RegExp(`^(?:${words})$`, 'iu').test(word));
  return found ? found[0] : null;
}

// Қабаттардың аралығы: «қай қабаттан – қай қабатқа дейін». Екі топ: бірінші және соңғы қабат.
const FLOOR_RANGES = Object.freeze([
  // «2-қабаттан 5-қабатқа дейін», «екінші қабаттан бастап бесінші қабатқа дейін», «2-ден 9-ға дейін»
  `${FLOOR_NO}[^\\d,;]{0,20}?(?:тан|тен|дан|ден|нан|нен)(?![\\p{L}])\\s*(?:бастап\\s+)?${FLOOR_NO}[^\\d,;]{0,20}?дейін`,
  // «со 2 по 5 этаж», «с 3-го до 7-го этажа», «от второго до пятого»
  `(?<![\\p{L}])(?:со|с|от)\\s+${FLOOR_NO}[^\\d,;]{0,12}?\\s(?:по|до)\\s+${FLOOR_NO}`,
  // «from floor 2 to 5», «from the 2nd to the 9th floor»
  `(?<![\\p{L}])from\\s+(?:the\\s+)?(?:floor\\s+)?${FLOOR_NO}[^\\d,;]{0,12}?\\s(?:to|through|till|until)\\s+(?:the\\s+)?(?:floor\\s+)?${FLOOR_NO}`,
  // «floors 2-5», «floors 2 to 5»
  `(?<![\\p{L}])floors?\\s+${FLOOR_NO}\\s*(?:-|–|—|to|through)\\s*${FLOOR_NO}`,
  // «2–5 қабаттарда», «на 2-5 этажах»
  `${EDGE}(\\d+)\\s*(?:-|–|—)\\s*(\\d+)\\s*-?\\s*(?:қабат|этаж|floor)`,
]);

// Бір қабат: «3-қабатта», «на третьем этаже», «on the 3rd floor».
const FLOOR_PLACES = Object.freeze([
  `${FLOOR_NO}\\s*-?\\s*қабат(?:та|ында|қа|ына)(?![\\p{L}])`,
  `(?<![\\p{L}])на\\s+${FLOOR_NO}\\s+этаж(?:е|у)(?![\\p{L}])`,
  `(?<![\\p{L}])on\\s+(?:the\\s+)?(?:${FLOOR_NO}\\s+floor(?!s)|floor\\s+${FLOOR_NO})`,
]);

// «Әр қабатта», «на каждом этаже», «every floor».
const EVERY_FLOOR = 'әр қабат|әрбір қабат|барлық қабат|қабат сайын|кажд[а-яё]* этаж|всех этаж|все этаж|every floor|each floor|all floors|every storey|all storeys';

// Балкондар қай қабаттан қай қабатқа дейін тұратыны: { from, to } немесе null.
// «Әр қабатта» — 2-қабаттан ең жоғарғысына дейін.
function balconyFloorsIn(text) {
  for (const source of FLOOR_RANGES) {
    const match = text.match(new RegExp(source, 'iu'));
    if (!match) continue;
    const a = floorNumber(match[1]);
    const b = floorNumber(match[2]);
    if (a !== null && b !== null) return { from: Math.min(a, b), to: Math.max(a, b) };
  }
  if (has(text, EVERY_FLOOR)) return { from: LIMITS.balconyFloor.min, to: LIMITS.balconyTo.max };
  // Бір қабат: балкон айтылған сөйлемшеден ізделеді.
  const { clause } = clauseAround(text, text.search(new RegExp(BALCONY, 'i')));
  for (const source of FLOOR_PLACES) {
    const match = clause.match(new RegExp(source, 'iu'));
    if (!match) continue;
    const floor = floorNumber(match[1] ?? match[2]);
    if (floor !== null) return { from: floor, to: floor };
  }
  return null;
}

// «Қай қабатта» деген орын не аралық — қабат саны емес: «балкон 3-қабатта» үйді үш қабатты етпейді.
function withoutFloorPlaces(text) {
  let out = text;
  for (const source of [...FLOOR_RANGES, ...FLOOR_PLACES]) out = out.replace(new RegExp(source, 'giu'), ' ');
  return out;
}

// Ғимараттың түрі: әр түрдің үш тілдегі сөздері.
// Ең нақтысы бірінші тұрады: «көпқабатты үй» жай «үйден» бұрын тексеріледі.
const BUILDING_WORDS = Object.freeze([
  ['mosque', 'мешіт|мечет|mosque|masjid'],
  ['school', 'мектеп|балабақша|бала бақша|школ|детск.{0,3} сад|садик|university|school|kindergarten|колледж|college'],
  ['warehouse', 'қойма|ангар|склад|warehouse|hangar|цех'],
  ['garage', 'жеке гараж|гараж үй|отдельн.{0,3} гараж|garage building'],
  ['bath', 'монша|баня|сауна|bathhouse|banya'],
  ['apartment', 'көпқабат|көп қабат|многоэтаж|многоквартир|тұрғын үй кешені|apartment|тұрғын кешен|жк'],
  ['office', 'дүкен|сауда орталығы|магазин|торгов|офис|кеңсе|office|shop|store|бизнес орталығы'],
  ['house', 'жеке үй|коттедж|тұрғын үй|частн.{0,3} дом|house|cottage'],
]);

// Стильдің үш тілдегі сөздері.
const STYLE_WORDS = Object.freeze([
  ['hitech', 'хай.?тек|hi.?tech|hitech|заманауи металл'],
  ['chalet', 'шале|chalet|скандинав|scandinav|альп'],
  ['kazakh', 'қазақы|қазақ стил|ұлттық|казахск|национальн|kazakh|ethnic'],
  ['classic', 'классик|classic|дәстүрлі'],
  ['modern', 'заманауи|минимал|современ|modern|minimal'],
  ['simple', 'қарапайым|простой|plain|simple'],
]);

// Әр ереже: мәтіннен бір параметрді табады.
const RULES = [
  // Стилі.
  (text, set) => {
    for (const [style, pattern] of STYLE_WORDS) {
      if (has(text, pattern)) {
        set('style', style);
        return;
      }
    }
  },
  // Ғимараттың түрі.
  (text, set) => {
    for (const [kind, pattern] of BUILDING_WORDS) {
      if (has(text, pattern)) {
        set('building', kind);
        return;
      }
    }
  },
  // Өлшемі: «12 x 9», «12 на 9», «12ге 9», «12 метрге 9» (дауыспен айтқанда осылай шығады).
  (text, set) => {
    // Телімнің өлшемі («телім 25 x 30») үйдің өлшемі болып саналмауы керек.
    const pairs = new RegExp(
      `${NUMBER}\\s*(?:(?:x|на)|(?:м|метр)?(?:ге|ке|ға|қа))\\s*${NUMBER}`,
      'gi',
    );
    const all = [...text.matchAll(pairs)];
    const pair = all.find((item) => !has(text.slice(Math.max(0, item.index - 16), item.index), 'телім|участок|plot|site'));
    if (!pair) return;
    set('length', Number(pair[1]));
    set('width', Number(pair[2]));
  },
  (text, set) => set('length', measure(text, 'ұзынд|длин|length')),
  (text, set) => set('width', measure(text, 'ен[іг] |ширин|width')),
  (text, set) => set('floors', count(withoutFloorPlaces(text), 'қабат|этаж|floor|storey|stor')),
  (text, set) => set('floorHeight', measure(text, 'қабат(?:тың)? биікт|высот[аы] этаж|floor height')),
  (text, set) => set('plinthHeight', measure(text, 'цоколь|плинтус|plinth')),
  (text, set) => set('roomCount', count(text, 'бөлме|комнат|room|bedroom')),
  // Еңістің бұрышы тек цифрмен жазылады: «төрт еңісті» деген сөз сан болып саналмауы керек.
  (text, set) => {
    const digits =
      text.match(new RegExp(`${NUMBER}\\s*(?:градус|°|degree)`, 'i')) ??
      text.match(new RegExp(`(?:еңіс\\w*|уклон\\w*|наклон\\w*|pitch)[^,;.\\d]{0,10}${NUMBER}`, 'i'));
    if (digits) set('roofPitch', Number(digits[1]));
  },

  // Шатырдың түрі.
  (text, set) => {
    if (has(text, 'жазық шатыр|жазық төбе|плоск.{0,3} крыш|flat roof')) set('roofType', 'flat');
    else if (has(text, '(?:төрт|4) еңіс|четыр.{0,4}скат|вальм|hip roof|hipped')) set('roofType', 'hip');
    else if (has(text, '(?:екі|2) еңіс|двускат|двухскат|gable|седловид')) set('roofType', 'gable');
  },
  // Жоспардың пішіні.
  (text, set) => {
    if (has(text, 'г[ -]?тәрізді|г[ -]?образн|l[ -]?shape|l[ -]?тәрізді')) set('planShape', 'l');
    else if (has(text, 'т[ -]?тәрізді|т[ -]?образн|t[ -]?shape')) set('planShape', 't');
    else if (has(text, 'п[ -]?тәрізді|п[ -]?образн|u[ -]?shape')) set('planShape', 'u');
  },

  // Гараж.
  (text, set) => {
    if (!has(text, 'гараж|garage')) return;
    set('garageSide', sideNear(text, 'гараж|garage') ?? 'right');
  },
  // Балкон: қай жақта және қай қабаттан қай қабатқа дейін.
  (text, set) => {
    if (!has(text, BALCONY)) return;
    set('balconyWall', wallNear(text, BALCONY) ?? 'front');
    const floors = balconyFloorsIn(text);
    if (!floors) return;
    set('balconyFloor', floors.from);
    set('balconyTo', floors.to);
  },
  // Терраса немесе веранда.
  (text, set) => {
    if (!has(text, 'террас|веранд|terrace')) return;
    set('terraceWall', wallNear(text, 'террас|веранд|terrace') ?? 'front');
  },
  // Мансарда терезесі.
  (text, set) => {
    if (has(text, 'шығыңқы терезе|слухов|dormer')) set('attic', 'dormer');
    else if (has(text, 'мансард|attic window|мансардн')) set('attic', 'window');
  },
  // Мұржа.
  (text, set) => {
    if (has(text, 'мұржа|дымоход|труба|chimney')) set('chimney', 'center');
  },
  // Қабырғаның материалы.
  (text, set) => {
    if (has(text, 'кірпіш|кирпич|brick')) set('wallTexture', 'brick');
    else if (has(text, 'ағаш үй|ағаштан|деревян|дерева|wood')) set('wallTexture', 'wood');
    else if (has(text, 'тастан|камен|stone')) set('wallTexture', 'stone');
    else if (has(text, 'сылақ|штукатур|plaster')) set('wallTexture', 'plaster');
  },
  // Шатырдың материалы.
  (text, set) => {
    if (has(text, 'черепиц|tile')) set('roofTexture', 'tile');
    else if (has(text, 'фальц|металл|metal|seam')) set('roofTexture', 'seam');
    else if (has(text, 'битум|шингл|shingle')) set('roofTexture', 'shingle');
  },
  // Телім, қоршау, ағаштар.
  (text, set) => {
    const plot = text.match(new RegExp(`(?:телім|участок|plot|site)\\D{0,12}${NUMBER}\\s*(?:x|на)\\s*${NUMBER}`, 'i'));
    if (plot) {
      set('site', 'on');
      set('plotLength', Number(plot[1]));
      set('plotWidth', Number(plot[2]));
    } else if (has(text, 'телім|участок|plot|двор|site')) {
      set('site', 'on');
    }
    if (has(text, 'қоршау|забор|fence')) {
      set('site', 'on');
      set('fence', has(text, 'тұтас|сплошн|глух|solid') ? 'solid' : 'picket');
    }
    const trees = count(text, 'ағаш|дерев|tree');
    if (trees !== null) {
      set('site', 'on');
      set('trees', trees);
    }
  },
  // Терезе мен есік.
  (text, set) => {
    const windows = count(text, 'терезе|окон|окна|window');
    if (windows === null) return;
    for (const name of ['windowsFront', 'windowsBack', 'windowsLeft', 'windowsRight']) set(name, windows);
  },
];

// Жинақтаушы: тек жарамды параметрлерді жинайды.
// Бұл — сөзден де (parseDescription), AI-дан да (ai.js) келген мәндердің жалғыз тексеру нүктесі:
// белгісіз ат, шектен тыс сан, жарамсыз таңдау немесе түс — бәрі елеусіз қалады.
function collector() {
  const params = {};
  const found = [];

  const set = (name, value) => {
    if (value === null || value === undefined) return;
    if (name in LIMITS) {
      const fitted = fit(name, Number(value));
      if (fitted === null) return;
      params[name] = fitted;
    } else if (name in CHOICES) {
      if (!CHOICES[name].includes(value)) return;
      params[name] = value;
    } else if (COLOR_PARAMS.includes(name)) {
      const color = validateColor(value);
      if (!color.ok) return;
      params[name] = color.value;
    } else {
      return;
    }
    // Бір параметр екі рет табылса (мысалы, «телім» мен «қоршау» екеуі де site-ты қосады),
    // тізімде бір рет қана тұрсын.
    const already = found.findIndex((item) => item.name === name);
    if (already >= 0) found.splice(already, 1);
    found.push({ name, value: params[name] });
  };

  return { params, found, set };
}

// Нысандағы мәндерді тексереді: { length: '12', roofType: 'hip', foo: 9 } → { length: 12, roofType: 'hip' }.
export function pickParams(input) {
  const { params, found, set } = collector();
  if (input && typeof input === 'object') for (const [name, value] of Object.entries(input)) set(name, value);
  return { params, found };
}

// Мәтінді параметрлерге айналдырады.
export function parseDescription(text) {
  const clean = normalize(text);
  const { params, found, set } = collector();
  if (clean) for (const rule of RULES) rule(clean, set);
  return { params, found, text: clean };
}
