// Үйді сөзбен сипаттау: мәтінді параметрлерге айналдыру.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { LIMITS, CHOICES } from '../public/js/params.js';
import { normalize, parseDescription } from '../public/js/parse.js';

const parse = (text) => parseDescription(text).params;

test('normalize: мәтін біркелкі түрге келеді', () => {
  // Сөзбен жазылған сан бірден цифрға айналады.
  assert.equal(normalize('  ЕКІ   Қабатты  '), '2 қабатты');
  assert.equal(normalize('он төрт метр'), '14 метр');
  assert.equal(normalize('12 Х 9'), '12 x 9');
  assert.equal(normalize('11х8'), '11x 8');
  assert.equal(normalize('12,5 м'), '12.5 м');
  // Үтірден кейін бос орын болса, бөлек сан болып қалады.
  assert.equal(normalize('цоколь 0,8, 5 бөлме'), 'цоколь 0.8, 5 бөлме');
  assert.equal(normalize(null), '');
});

test('қазақша сөйлем: өлшем, қабат, шатыр, гараж', () => {
  const params = parse('Екі қабатты, 12 х 9 м, төрт еңісті шатыры бар, оң жағында гаражы бар үй');
  assert.deepEqual(params, { length: 12, width: 9, floors: 2, roofType: 'hip', garageSide: 'right' });
  // «Төрт еңісті» деген сөз еңістің бұрышы болып кетпеуі керек.
  assert.equal(params.roofPitch, undefined);
});

test('орысша және ағылшынша сөйлем', () => {
  assert.deepEqual(
    parse('Двухэтажный кирпичный дом 14 на 10, двускатная крыша 35 градусов, балкон спереди, терраса'),
    {
      length: 14,
      width: 10,
      floors: 2,
      roofPitch: 35,
      roofType: 'gable',
      balconyWall: 'front',
      terraceWall: 'front',
      wallTexture: 'brick',
    },
  );
  assert.deepEqual(parse('one floor house 8x6 with flat roof and garage on the left'), {
    building: 'house',
    length: 8,
    width: 6,
    floors: 1,
    roofType: 'flat',
    garageSide: 'left',
  });
  assert.equal(parse('дом 11х8, четырёхскатная крыша, 3 комнаты, черепица').roofType, 'hip');
});

test('сөзден кейін тұрған сандар: ұзындығы, ені, цоколь', () => {
  const params = parse('ағаштан салынған үй, ұзындығы 9, ені 7, цоколь 0.8');
  assert.equal(params.length, 9);
  assert.equal(params.width, 7);
  assert.equal(params.plinthHeight, 0.8);
  assert.equal(params.wallTexture, 'wood');
  // Үтірден кейінгі сан басқа параметрге кетпейді.
  const rooms = parse('цоколь 0.8, 5 бөлме');
  assert.equal(rooms.plinthHeight, 0.8);
  assert.equal(rooms.roomCount, 5);
});

test('телімнің өлшемі үйдің өлшемі болып кетпейді', () => {
  const params = parse('ұзындығы 9, ені 7, телім 25 на 30, қоршау тұтас, 8 ағаш');
  assert.equal(params.length, 9);
  assert.equal(params.width, 7);
  assert.equal(params.plotLength, 25);
  assert.equal(params.plotWidth, 30);
  assert.equal(params.site, 'on');
  assert.equal(params.fence, 'solid');
  assert.equal(params.trees, 8);
  // Телім туралы сөз болмаса, жұп үйдің өлшемі болады.
  assert.equal(parse('үй 16 на 11').length, 16);
});

test('жоспардың пішіні, мансарда, мұржа, материал', () => {
  const params = parse('Г тәрізді бір қабатты үй, 5 бөлме, шығыңқы терезе, мұржа, тастан, фальцті металл');
  assert.equal(params.planShape, 'l');
  assert.equal(params.floors, 1);
  assert.equal(params.roomCount, 5);
  assert.equal(params.attic, 'dormer');
  assert.equal(params.chimney, 'center');
  assert.equal(params.wallTexture, 'stone');
  assert.equal(params.roofTexture, 'seam');
  assert.equal(parse('П тәрізді үй').planShape, 'u');
  assert.equal(parse('T-shaped house').planShape, 't');
});

test('ғимараттың түрі танылады', () => {
  assert.equal(parse('тоғыз қабатты көпқабатты үй 42 х 14').building, 'apartment');
  assert.equal(parse('тоғыз қабатты көпқабатты үй 42 х 14').floors, 9);
  assert.equal(parse('мешіт салайық, 20 х 20').building, 'mosque');
  assert.equal(parse('жаңа мектеп, үш қабат').building, 'school');
  assert.equal(parse('қойма 36 на 20').building, 'warehouse');
  assert.equal(parse('монша, ағаштан').building, 'bath');
  assert.equal(parse('магазин 24 на 16').building, 'office');
  assert.equal(parse('detskiy sad').building, undefined);
  assert.equal(parse('kindergarten 30 x 12').building, 'school');
  // Түрі айтылмаса, өзгермейді.
  assert.equal(parse('12 х 9, екі қабат').building, undefined);
});

test('балкондардың қабаттары: «қай қабаттан – қай қабатқа дейін»', () => {
  const kk = parse('9 қабатты үй, балкон 2-қабаттан 5-қабатқа дейін');
  assert.deepEqual([kk.floors, kk.balconyWall, kk.balconyFloor, kk.balconyTo], [9, 'front', 2, 5]);

  // Қабат саны балконның қабатымен шатаспайды (сөйлемнің ретіне қарамай).
  const reversed = parse('балкон 3-қабаттан 7-қабатқа дейін, 9 қабатты үй');
  assert.deepEqual([reversed.floors, reversed.balconyFloor, reversed.balconyTo], [9, 3, 7]);
  // Тек аралық айтылса, қабат саны өзгермейді.
  assert.equal(parse('балкон 2-қабаттан 5-қабатқа дейін').floors, undefined);

  // Дауыспен айтқандай: реттік сан есім, сөзбен айтылған сан, «-тен … -ге дейін».
  const spoken = parse('балкон екінші қабаттан бастап бесінші қабатқа дейін');
  assert.deepEqual([spoken.balconyFloor, spoken.balconyTo], [2, 5]);
  const words = parse('балкон екі қабаттан алты қабатқа дейін');
  assert.deepEqual([words.balconyFloor, words.balconyTo], [2, 6]);
  const short = parse('балкондар 3-тен 8-ге дейін');
  assert.deepEqual([short.balconyFloor, short.balconyTo], [3, 8]);
  // Кері айтылса да (жоғарыдан төмен), аралық дұрыс шығады.
  const down = parse('балкон 6-қабаттан 3-қабатқа дейін');
  assert.deepEqual([down.balconyFloor, down.balconyTo], [3, 6]);

  // Орысша және ағылшынша.
  const ru = parse('дом 9 этажей, балконы со второго по шестой этаж');
  assert.deepEqual([ru.floors, ru.balconyFloor, ru.balconyTo], [9, 2, 6]);
  const ruDigits = parse('балконы с 3-го до 7-го этажа');
  assert.deepEqual([ruDigits.balconyFloor, ruDigits.balconyTo], [3, 7]);
  const en = parse('balconies from floor 3 to 6');
  assert.deepEqual([en.balconyWall, en.balconyFloor, en.balconyTo], ['front', 3, 6]);
  const enShort = parse('9 floors, balconies on floors 2-4');
  assert.deepEqual([enShort.floors, enShort.balconyFloor, enShort.balconyTo], [9, 2, 4]);
});

test('балкон «әр қабатта» және бір ғана қабатта', () => {
  const every = parse('әр қабатта балкон');
  assert.deepEqual([every.balconyFloor, every.balconyTo], [LIMITS.balconyFloor.min, LIMITS.balconyTo.max]);
  assert.equal(parse('балконы на каждом этаже').balconyTo, LIMITS.balconyTo.max);
  assert.equal(parse('balcony on every floor').balconyTo, LIMITS.balconyTo.max);

  const one = parse('5 қабатты үй, балкон 3-қабатта артында');
  assert.deepEqual([one.floors, one.balconyWall, one.balconyFloor, one.balconyTo], [5, 'back', 3, 3]);
  const ru = parse('балкон на третьем этаже');
  assert.deepEqual([ru.balconyFloor, ru.balconyTo], [3, 3]);
  const en = parse('balcony on the 4th floor');
  assert.deepEqual([en.balconyFloor, en.balconyTo], [4, 4]);

  // Қабаты айтылмаса, балконның тек жағы қойылады.
  const plain = parse('балкон алдында');
  assert.deepEqual([plain.balconyWall, plain.balconyFloor, plain.balconyTo], ['front', undefined, undefined]);
  // «Екі қабаттан тұратын үй» — қабат саны, аралық емес.
  assert.equal(parse('екі қабаттан тұратын үй').floors, 2);
});

test('шектен тыс сандар шекке келтіріледі', () => {
  assert.equal(parse('үй 100 на 200').length, LIMITS.length.max);
  assert.equal(parse('үй 100 на 200').width, LIMITS.width.max);
  assert.equal(parse('1 х 1 үй').length, LIMITS.length.min);
  assert.equal(parse('50 қабатты үй').floors, LIMITS.floors.max);
  assert.equal(parse('еңісі 80 градус').roofPitch, LIMITS.roofPitch.max);
});

test('түсініксіз мәтін ештеңе өзгертпейді', () => {
  for (const text of ['', 'үй', 'сәлем, қалайсың', null, 'asdfgh']) {
    const result = parseDescription(text);
    assert.deepEqual(result.params, {}, String(text));
    assert.deepEqual(result.found, []);
  }
});

test('нәтиже тек жарамды параметрлерден тұрады', () => {
  const { params, found } = parseDescription(
    'екі қабатты 12 х 9 үй, төрт еңісті шатыр, балкон артта, терраса сол жақта, 4 бөлме, кірпіш',
  );
  for (const { name, value } of found) {
    assert.ok(name in LIMITS || name in CHOICES, name);
    if (name in CHOICES) assert.ok(CHOICES[name].includes(value), `${name}=${value}`);
    else assert.ok(value >= LIMITS[name].min && value <= LIMITS[name].max, `${name}=${value}`);
    assert.equal(params[name], value);
  }
  assert.equal(params.balconyWall, 'back');
  assert.equal(params.terraceWall, 'left');
});
