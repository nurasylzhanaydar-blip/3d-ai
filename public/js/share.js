// Сілтемемен бөлісу: үйдің параметрлері сілтеменің соңына (хэшке) салынады.
//
// Сілтеме қысқа болу үшін бастапқы мәннен өзгеше параметрлер ғана жазылады:
//   #length=12&roofType=hip&wallColor=c8c0b0
// Түстің алдындағы # белгісі хэшпен шатаспауы үшін алынып тасталады.
// Жаңа параметр қосылса да, ескі сілтемелер жұмыс істей береді: жетпегені бастапқы мәнмен толады.
//
// Бұл файл браузерді қолданбайды: тек мәтінмен жұмыс істейді.

import { COLOR_PARAMS, DEFAULTS, normalizeParams } from './params.js';

// Параметрлерді сілтеменің мәтініне айналдырады. Бәрі бастапқыдай болса, бос мәтін.
export function encodeParams(params = {}) {
  const parts = [];
  for (const [name, fallback] of Object.entries(DEFAULTS)) {
    const value = params[name];
    if (value === undefined || value === fallback) continue;
    const text = COLOR_PARAMS.includes(name) ? String(value).replace('#', '') : String(value);
    parts.push(`${encodeURIComponent(name)}=${encodeURIComponent(text)}`);
  }
  return parts.join('&');
}

// Сілтемедегі мәтінді параметрлерге айналдырады.
// found — мәтінде бірде-бір параметр табылды ма; rejected — жарамсыз болып түзетілгендері.
export function decodeParams(text) {
  const raw = String(text ?? '').replace(/^[#?]/, '');
  const source = {};
  let found = false;
  for (const part of raw.split('&')) {
    if (!part) continue;
    const index = part.indexOf('=');
    if (index < 0) continue;
    let name;
    let value;
    try {
      name = decodeURIComponent(part.slice(0, index));
      value = decodeURIComponent(part.slice(index + 1));
    } catch {
      continue; // бүлінген бөлік
    }
    if (!(name in DEFAULTS)) continue;
    found = true;
    source[name] = COLOR_PARAMS.includes(name) && !value.startsWith('#') ? `#${value}` : value;
  }
  const { params, rejected } = normalizeParams(source);
  return { params, rejected, found };
}

// Толық сілтеме: беттің мекенжайы + параметрлер.
export function shareUrl(href, params) {
  const base = String(href).split('#')[0];
  const query = encodeParams(params);
  return query ? `${base}#${query}` : base;
}
