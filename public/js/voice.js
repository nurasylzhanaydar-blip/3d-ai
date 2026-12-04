// Дауыспен сипаттау: браузердің дауыс тану мүмкіндігіне қажет есептер.
//
// Бұл файл браузерді өзі шақырмайды — тек таза есептер:
//   speechLang()    — тіл кодын береді,
//   voiceErrorKey() — қатенің кодын мәтіннің кілтіне айналдырады.
// Сөзбен айтылған сандарды цифрға айналдыру parse.js-те: жазғанда да сол ереже істейді.
// Микрофонның өзін app.js қосады.
//
// Дауыс тану Chrome мен Edge-те істейді, оған интернет керек (дыбыс серверде танылады).

// Браузердің тану тіліне сәйкес кодтар.
export const SPEECH_LANGS = Object.freeze({ kk: 'kk-KZ', ru: 'ru-RU', en: 'en-US' });

// Қазақ тілін танымайтын браузерде орысшаға ауысамыз: сандар мен «гараж», «балкон»
// тәрізді сөздер орысша танылса да, мәтінді өңдегіш оларды түсінеді.
export const FALLBACK_LANGS = Object.freeze({ 'kk-KZ': 'ru-RU' });

export const speechLang = (lang) => SPEECH_LANGS[lang] ?? SPEECH_LANGS.en;
export const fallbackLang = (code) => FALLBACK_LANGS[code] ?? null;

// Сөзбен айтылған сандарды цифрға айналдыру parse.js-те тұр: екеуіне де керек.
export { spokenNumbers } from './parse.js';

// Браузерде дауыс тану бар ма: бар болса, сыныбын береді.
export function recognizer(win = globalThis) {
  return win?.SpeechRecognition ?? win?.webkitSpeechRecognition ?? null;
}

// Тану қатесінің коды → мәтіннің кілті.
const ERRORS = Object.freeze({
  'not-allowed': 'voiceDenied',
  'service-not-allowed': 'voiceDenied',
  'no-speech': 'voiceNoSpeech',
  'audio-capture': 'voiceNoMic',
  network: 'voiceNetwork',
  'language-not-supported': 'voiceLang',
});

export const voiceErrorKey = (code) => ERRORS[code] ?? 'voiceError';
