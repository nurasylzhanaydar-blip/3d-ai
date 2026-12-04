// Құрылыс анимациясының уақыт кестесі.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { MAX_SPEED, buildParts, buildPlan, buildTotal, progress } from '../public/js/build.js';

const full = { floors: 2, plinth: true, openings: true, roof: true, extras: true, attic: true, site: true };

test('buildPlan: кезеңдер дұрыс ретпен тұрады', () => {
  const steps = buildPlan(full);
  const keys = steps.map((step) => step.key);
  assert.deepEqual(keys, ['plinth', 'floor-1', 'floor-2', 'openings', 'roof', 'extras', 'attic', 'site']);
  // Әр кезең алдыңғысынан кейін басталады.
  for (let i = 1; i < steps.length; i += 1) assert.ok(steps[i].start > steps[i - 1].start, keys[i]);
  // Бірінші кезең бірден басталады.
  assert.equal(steps[0].start, 0);
});

test('buildPlan: жоқ бөліктер кестеге кірмейді', () => {
  const steps = buildPlan({ floors: 1 });
  assert.deepEqual(steps.map((step) => step.key), ['floor-1']);
  assert.equal(steps[0].start, 0);
  // Қабат саны кемінде бір.
  assert.equal(buildPlan({ floors: 0 }).length, 1);
  assert.equal(buildPlan().length, 1);
});

test('buildTotal: құрылыс тым ұзаққа созылмайды', () => {
  assert.ok(buildTotal(buildPlan(full)) <= 2200, 'екі қабат');
  // Бес қабатты үй де шамалы ғана ұзақ.
  assert.ok(buildTotal(buildPlan({ ...full, floors: 5 })) <= 3000, 'бес қабат');
  // Жылдамдықты арттырса, қысқарады.
  const fast = buildTotal(buildPlan(full, { speed: 2 }));
  assert.ok(fast < buildTotal(buildPlan(full)) / 1.8, 'жылдам');
  // Шектен тыс жылдамдық шекке келеді.
  assert.equal(
    buildTotal(buildPlan(full, { speed: 100 })),
    buildTotal(buildPlan(full, { speed: MAX_SPEED })),
  );
});

test('progress: бөліктің күйі 0-ден 1-ге дейін өседі', () => {
  const steps = buildPlan(full);
  const roof = steps.find((step) => step.key === 'roof');

  assert.equal(progress(steps, 'roof', 0), 0);
  assert.equal(progress(steps, 'roof', roof.start), 0);
  assert.equal(progress(steps, 'roof', roof.start + roof.duration), 1);
  assert.equal(progress(steps, 'roof', 99999), 1);

  const half = progress(steps, 'roof', roof.start + roof.duration / 2);
  assert.ok(half > 0 && half < 1);
  // Басында жылдам: жартысында жарымнан асып кетеді.
  assert.ok(half > 0.5);

  // Кестеде жоқ бөлік бірден дайын болып саналады.
  assert.equal(progress(steps, 'жоқ', 0), 1);
});

test('progress: қабаттар бірінен соң бірі көтеріледі', () => {
  const steps = buildPlan(full);
  const second = steps.find((step) => step.key === 'floor-2');
  // Екінші қабат басталғанда біріншісі әлдеқашан басталған.
  assert.ok(progress(steps, 'floor-1', second.start) > progress(steps, 'floor-2', second.start));
});

test('buildParts: кіріс мәндері тазаланады', () => {
  assert.deepEqual(buildParts({ floors: 3, plinth: 0.6, openings: [1], roof: null, extras: '', attic: 1, site: true }), {
    floors: 3,
    plinth: true,
    openings: true,
    roof: false,
    extras: false,
    attic: true,
    site: true,
  });
});
