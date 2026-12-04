// Күннің орны: биіктігі, азимуты және үйдің координатасындағы бағыты.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { CITIES, DEFAULTS, FACING, SUN_DAY, dayOfYear, sunDirection, sunPosition } from '../public/js/house.js';

const close = (a, b, eps = 0.5) => Math.abs(a - b) <= eps;
const withDefaults = (extra = {}) => ({ ...DEFAULTS, ...extra });

test('dayOfYear: әр айдың 21-і', () => {
  assert.equal(SUN_DAY, 21);
  assert.equal(dayOfYear(1), 21); // 21 қаңтар
  assert.equal(dayOfYear(6), 172); // 21 маусым
  assert.equal(dayOfYear(12), 355); // 21 желтоқсан
  assert.equal(dayOfYear(0), 21); // шектен тыс мән түзетіледі
  assert.equal(dayOfYear(13), 355);
});

test('күннің ең биік нүктесі ендік пен жыл мезгіліне сай', () => {
  // Күн тоқырауындағы ең үлкен биіктік: 90° − ендік ± 23,44°.
  for (const [name, city] of Object.entries(CITIES)) {
    const summer = Math.max(...hours().map((hour) => sunPosition(city, 6, hour).altitude));
    const winter = Math.max(...hours().map((hour) => sunPosition(city, 12, hour).altitude));
    assert.ok(close(summer, 90 - city.lat + 23.44, 0.6), `${name} жаз: ${summer}`);
    assert.ok(close(winter, 90 - city.lat - 23.44, 0.6), `${name} қыс: ${winter}`);
    // Күн мен түннің теңелуінде биіктік 90° − ендікке жақын.
    const spring = Math.max(...hours().map((hour) => sunPosition(city, 3, hour).altitude));
    assert.ok(close(spring, 90 - city.lat, 1.5), `${name} көктем: ${spring}`);
  }
  function hours() {
    return Array.from({ length: 48 }, (_, i) => 6 + i / 4); // 15 минут сайын
  }
});

test('азимут: таңертең шығыста, түсте оңтүстікте, кешке батыста', () => {
  const city = CITIES.astana;
  const morning = sunPosition(city, 6, 7);
  const noon = sunPosition(city, 6, 12.3); // шынайы түс шамасы
  const evening = sunPosition(city, 6, 19);
  assert.ok(morning.azimuth > 45 && morning.azimuth < 110, `таң: ${morning.azimuth}`);
  assert.ok(close(noon.azimuth, 180, 8), `түс: ${noon.azimuth}`);
  assert.ok(evening.azimuth > 250 && evening.azimuth < 330, `кеш: ${evening.azimuth}`);
  // Азимут таңнан кешке дейін өсіп отырады.
  let previous = 0;
  for (let hour = 6; hour <= 20; hour += 1) {
    const { azimuth } = sunPosition(city, 6, hour);
    assert.ok(azimuth > previous, `${hour}:00`);
    previous = azimuth;
  }
});

test('түнде күн көкжиектен төмен', () => {
  const night = sunDirection(withDefaults({ city: 'astana', month: 12, hour: 22 }));
  assert.equal(night.up, false);
  assert.ok(night.altitude < 0);
  // Жазғы түнде де күн ерте батады: 21 маусым, 23:00 (сағат шегінен тыс мән де есептеледі).
  assert.equal(sunPosition(CITIES.astana, 6, 23).altitude < 0, true);
  assert.equal(sunDirection(withDefaults({ hour: 14 })).up, true);
});

test('sunDirection: бағыт үйдің қай тарапқа қарағанына байланысты', () => {
  const noon = withDefaults({ city: 'astana', month: 6, hour: 12 });
  const south = sunDirection(noon); // алды оңтүстікке қараған: күн түсте үйдің алдында
  assert.ok(south.direction[2] > 0.9 * Math.cos((south.altitude * Math.PI) / 180));
  assert.ok(south.direction[1] > 0, 'күн жоғарыда');
  // Үй солтүстікке қараса, түскі күн үйдің артында қалады.
  const north = sunDirection({ ...noon, facing: 'north' });
  assert.ok(north.direction[2] < 0);
  assert.ok(close(north.altitude, south.altitude, 1e-9));
  // Шығысқа қараса, түскі күн үйдің оң жағында (−X) болады.
  const east = sunDirection({ ...noon, facing: 'east' });
  assert.ok(east.direction[0] < 0);
  // Бағыт — бірлік вектор.
  for (const result of [south, north, east]) {
    assert.ok(close(Math.hypot(...result.direction), 1, 1e-9));
  }
  assert.deepEqual(Object.keys(FACING), ['north', 'east', 'south', 'west']);
});
