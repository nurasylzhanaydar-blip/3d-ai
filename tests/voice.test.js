// Дауыспен сипаттау: тіл коды, сөзбен айтылған сандар, қателер.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { LANGS } from '../public/js/i18n.js';
import { parseDescription } from '../public/js/parse.js';
import { SPEECH_LANGS, fallbackLang, recognizer, speechLang, spokenNumbers, voiceErrorKey } from '../public/js/voice.js';

test('speechLang: үш тілдің де коды бар', () => {
  for (const lang of LANGS) assert.ok(SPEECH_LANGS[lang], lang);
  assert.equal(speechLang('kk'), 'kk-KZ');
  assert.equal(speechLang('ru'), 'ru-RU');
  assert.equal(speechLang('жоқ'), 'en-US');
  // Қазақшаны танымаса, орысшаға ауысады.
  assert.equal(fallbackLang('kk-KZ'), 'ru-RU');
  assert.equal(fallbackLang('ru-RU'), null);
});

test('recognizer: браузерде бар-жоғын табады', () => {
  assert.equal(recognizer({}), null);
  assert.equal(recognizer(), null);
  const fake = function () {};
  assert.equal(recognizer({ webkitSpeechRecognition: fake }), fake);
  assert.equal(recognizer({ SpeechRecognition: fake }), fake);
});

test('spokenNumbers: қазақша сандар цифрға айналады', () => {
  assert.equal(spokenNumbers('он төрт метр'), '14 метр');
  assert.equal(spokenNumbers('жиырма бес'), '25');
  assert.equal(spokenNumbers('екі қабатты үй'), '2 қабатты үй');
  assert.equal(spokenNumbers('елу'), '50');
  assert.equal(spokenNumbers('тоғыз'), '9');
});

test('spokenNumbers: орысша және ағылшынша', () => {
  assert.equal(spokenNumbers('двадцать пять'), '25');
  assert.equal(spokenNumbers('четырнадцать на десять'), '14 на 10');
  assert.equal(spokenNumbers('two floors'), '2 floors');
  assert.equal(spokenNumbers('twenty-five'), '25');
  assert.equal(spokenNumbers('ninety'), '90');
});

test('spokenNumbers: жалғауы бар сандар («тоғызға жеті»)', () => {
  assert.equal(spokenNumbers('тоғызға жеті'), '9ға 7');
  assert.equal(spokenNumbers('он төртке он'), '14ке 10');
  assert.equal(spokenNumbers('жиырма беске он'), '25ке 10');
  // Өлшем ретінде оқылады.
  const { params } = parseDescription(spokenNumbers('үй тоғызға жеті'));
  assert.equal(params.length, 9);
  assert.equal(params.width, 7);
});

test('spokenNumbers: сөздің ішіндегі әріптер тиісілмейді', () => {
  // «бір» сөзі басқа сөздің ішінде тұрса, өзгермейді.
  assert.equal(spokenNumbers('бірінші'), 'бірінші');
  assert.equal(spokenNumbers('двухэтажный'), 'двухэтажный');
  assert.equal(spokenNumbers('someone'), 'someone');
  assert.equal(spokenNumbers('тонна'), 'тонна');
  assert.equal(spokenNumbers(''), '');
  assert.equal(spokenNumbers(null), '');
});

test('дауыспен айтылған сөйлем модельге айналады', () => {
  const heard = 'екі қабатты үй он төрт метрге он метр төрт еңісті шатыр оң жағында гараж';
  const { params } = parseDescription(spokenNumbers(heard));
  assert.equal(params.floors, 2);
  assert.equal(params.length, 14);
  assert.equal(params.width, 10);
  assert.equal(params.roofType, 'hip');
  assert.equal(params.garageSide, 'right');
});

test('voiceErrorKey: қатенің коды мәтінге айналады', () => {
  assert.equal(voiceErrorKey('not-allowed'), 'voiceDenied');
  assert.equal(voiceErrorKey('no-speech'), 'voiceNoSpeech');
  assert.equal(voiceErrorKey('network'), 'voiceNetwork');
  assert.equal(voiceErrorKey('language-not-supported'), 'voiceLang');
  assert.equal(voiceErrorKey('белгісіз'), 'voiceError');
  assert.equal(voiceErrorKey(undefined), 'voiceError');
});
