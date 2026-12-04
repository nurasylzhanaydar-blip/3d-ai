// Күннің аспандағы орны: қала, ай және сағат бойынша. Көлеңке осыған қарай түседі.
//
// Есеп NOAA (АҚШ ұлттық метеорология қызметі) формуласымен жүргізіледі.
// Күні — әр айдың 21-і: сәулетте күн мен көлеңкені тексеру осы күндермен жасалады
// (21 наурыз, 21 маусым, 21 қыркүйек, 21 желтоқсан — күн мен түннің теңелуі және тоқырауы).
//
// altitude — күннің көкжиектен биіктігі, градус (теріс болса, күн батқан);
// azimuth  — солтүстіктен сағат тілімен өлшенген бұрыш, градус (90 — шығыс, 180 — оңтүстік).
// Бұл файл 3D кітапханасын қолданбайды: scene.js осы сандардан жарықтың бағытын алады.

import { DEFAULTS, clamp, round2, toRadians } from './params.js';

// Қазақстанның қалалары: ендік, бойлық, уақыт белдеуі (2024 жылдан бері бүкіл ел UTC+5).
export const CITIES = Object.freeze({
  astana: Object.freeze({ lat: 51.13, lon: 71.43, tz: 5 }),
  almaty: Object.freeze({ lat: 43.24, lon: 76.89, tz: 5 }),
  shymkent: Object.freeze({ lat: 42.32, lon: 69.59, tz: 5 }),
  aktobe: Object.freeze({ lat: 50.28, lon: 57.21, tz: 5 }),
  atyrau: Object.freeze({ lat: 47.09, lon: 51.92, tz: 5 }),
  oskemen: Object.freeze({ lat: 49.95, lon: 82.61, tz: 5 }),
});

export const SUN_DAY = 21; // есеп жүргізілетін күн
const MONTH_START = Object.freeze([0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]);
// Үйдің алды қай тарапқа қараған: сол тараптың солтүстіктен есептелген бұрышы.
export const FACING = Object.freeze({ north: 0, east: 90, south: 180, west: 270 });

const degrees = (radians) => (radians * 180) / Math.PI;

// Жылдың қай күні (1-ден бастап): айдың 21-і.
export function dayOfYear(month) {
  return MONTH_START[clamp(Math.round(month), 1, 12) - 1] + SUN_DAY;
}

// Күннің биіктігі мен азимуты. NOAA Solar Calculator формуласы.
export function sunPosition({ lat, lon, tz }, month, hour) {
  const day = dayOfYear(month);
  const gamma = ((2 * Math.PI) / 365) * (day - 1 + (hour - 12) / 24);
  const cos = (n) => Math.cos(n * gamma);
  const sin = (n) => Math.sin(n * gamma);

  // Уақыт теңдеуі (минут) — Жердің орбитасы дөңгелек емес болғандықтан пайда болатын ауытқу.
  const eqTime =
    229.18 * (0.000075 + 0.001868 * cos(1) - 0.032077 * sin(1) - 0.014615 * cos(2) - 0.040849 * sin(2));
  // Күннің еңкею бұрышы (радиан).
  const decl =
    0.006918 -
    0.399912 * cos(1) +
    0.070257 * sin(1) -
    0.006758 * cos(2) +
    0.000907 * sin(2) -
    0.002697 * cos(3) +
    0.00148 * sin(3);

  const trueSolar = hour * 60 + eqTime + 4 * lon - 60 * tz; // шынайы күн уақыты, минут
  const hourAngle = toRadians(trueSolar / 4 - 180); // сағаттық бұрыш
  const phi = toRadians(lat);

  const cosZenith = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(hourAngle);
  const zenith = Math.acos(clamp(cosZenith, -1, 1));
  const altitude = 90 - degrees(zenith);

  const denominator = Math.cos(phi) * Math.sin(zenith);
  const cosAzimuth = Math.abs(denominator) < 1e-9 ? 0 : (Math.sin(phi) * cosZenith - Math.sin(decl)) / denominator;
  let azimuth = 180 - degrees(Math.acos(clamp(cosAzimuth, -1, 1)));
  if (hourAngle > 0) azimuth = 360 - azimuth;

  return { altitude: round2(altitude), azimuth: round2((azimuth + 360) % 360) };
}

// Үйдің координатасындағы күннің бағыты (бірлік вектор).
// Үйдің алды (+Z) facing тарапына қараған, +X одан 90° сағат тіліне қарсы (facing оңтүстік болса — шығыс).
// up — күн көкжиектен жоғары ма.
export function sunDirection(params) {
  const city = CITIES[params.city] ?? CITIES[DEFAULTS.city];
  const month = params.month ?? DEFAULTS.month;
  const hour = params.hour ?? DEFAULTS.hour;
  const { altitude, azimuth } = sunPosition(city, month, hour);
  const turn = toRadians(azimuth - (FACING[params.facing] ?? FACING[DEFAULTS.facing]));
  const level = Math.cos(toRadians(altitude));
  return {
    altitude,
    azimuth,
    up: altitude > 0,
    direction: [-Math.sin(turn) * level, Math.sin(toRadians(altitude)), Math.cos(turn) * level],
  };
}
