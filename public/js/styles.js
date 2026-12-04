// Ғимараттың стилі: сырт келбеті.
//
// Стиль ғимараттың өлшемін де, түрін де өзгертпейді — тек көрінісін:
// материал, түс, шатырдың еңісі мен шығыңқысы, терезенің пропорциясы, кіреберіс.
// Сондықтан бір ғимаратты бірнеше стильде көруге болады.
//
// Бұл файл браузерді де, 3D-ні де білмейді.

import { CHOICES, COLOR_PARAMS, LIMITS, clamp, round2, validateColor } from './params.js';

// Стильдердің тізімі params.js-тегі CHOICES.style-мен бірдей болуы керек.
export const STYLES = Object.freeze([
  'simple', // қарапайым: әдепкі көрініс
  'modern', // заманауи минимал
  'classic', // классика
  'kazakh', // қазақ ұлттық
  'chalet', // шале, скандинав
  'hitech', // хай-тек
]);

export const STYLE_PRESETS = Object.freeze({
  // Қарапайым: сылақ қабырға, черепица шатыр — ештеңесі асып кетпейді.
  simple: Object.freeze({
    wallTexture: 'plaster', roofTexture: 'tile',
    wallColor: '#e8e6e1', roofColor: '#6b4f3a', plinthColor: '#8b8b86',
    roofPitch: 30, roofOverhang: 0.5,
    windowWidth: 1.2, windowHeight: 1.4, windowSill: 0.9,
    porch: 'canopy',
  }),

  // Заманауи минимал: ақ қабырға, қара шатыр, кең терезе, қысқа шығыңқы.
  modern: Object.freeze({
    wallTexture: 'plaster', roofTexture: 'seam',
    wallColor: '#f2f3f1', roofColor: '#2f3337', plinthColor: '#5c5f60',
    roofPitch: 15, roofOverhang: 0.25,
    windowWidth: 2.2, windowHeight: 2.2, windowSill: 0.6,
    porch: 'canopy',
  }),

  // Классика: биік шатыр, сылақ, қызыл черепица, тар әрі биік терезе.
  classic: Object.freeze({
    wallTexture: 'plaster', roofTexture: 'tile',
    wallColor: '#ece2cd', roofColor: '#7d3328', plinthColor: '#7a7066',
    roofPitch: 40, roofOverhang: 0.65,
    windowWidth: 1.1, windowHeight: 1.7, windowSill: 0.9,
    porch: 'canopy',
  }),

  // Қазақ ұлттық: жылы тас пен кірпіш, жайпақ шатыр, кең шығыңқы, кең кіреберіс.
  kazakh: Object.freeze({
    wallTexture: 'stone', roofTexture: 'seam',
    wallColor: '#d8c3a0', roofColor: '#2e5d63', plinthColor: '#8d7a60',
    roofPitch: 22, roofOverhang: 0.9,
    windowWidth: 1.4, windowHeight: 1.6, windowSill: 0.9,
    porch: 'canopy',
  }),

  // Шале, скандинав: ағаш қабырға, тік шатыр, үлкен шығыңқы, терраса.
  chalet: Object.freeze({
    wallTexture: 'wood', roofTexture: 'shingle',
    wallColor: '#8a6240', roofColor: '#3b3a36', plinthColor: '#6e6256',
    roofPitch: 45, roofOverhang: 1,
    windowWidth: 1.6, windowHeight: 1.8, windowSill: 0.8,
    porch: 'steps',
  }),

  // Хай-тек: металл мен әйнек, жайпақ шатыр, өте кең терезе.
  hitech: Object.freeze({
    wallTexture: 'none', roofTexture: 'seam',
    wallColor: '#9aa3a8', roofColor: '#33383b', plinthColor: '#4b5053',
    roofPitch: 12, roofOverhang: 0.2,
    windowWidth: 3, windowHeight: 2.6, windowSill: 0.5,
    porch: 'canopy',
  }),
});

// Бір мәнді шекке сыйғызады.
function fit(name, value) {
  const limit = LIMITS[name];
  if (limit) {
    if (!Number.isFinite(value)) return null;
    const fitted = limit.integer ? Math.round(value) : round2(value);
    return clamp(fitted, limit.min, limit.max);
  }
  if (CHOICES[name]) return CHOICES[name].includes(value) ? value : null;
  if (COLOR_PARAMS.includes(name)) {
    const color = validateColor(value);
    return color.ok ? color.value : null;
  }
  return null;
}

// Стильді қолданады. Өлшем, қабат саны, шатырдың түрі өзгермейді.
export function applyStyle(params, style) {
  if (!STYLES.includes(style)) return { ...params };
  const next = { ...params, style };
  for (const [name, value] of Object.entries(STYLE_PRESETS[style])) {
    const fitted = fit(name, value);
    if (fitted !== null) next[name] = fitted;
  }
  return next;
}
