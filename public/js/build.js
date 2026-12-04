// Құрылыс анимациясы: ғимарат көз алдында тұрғызылады.
//
// Бұл файл 3D-ні білмейді — тек уақыт кестесін құрады:
//   buildPlan()  — қай бөлік қашан басталып, қанша уақыт тұрғызылатынын есептейді,
//   progress()   — белгілі бір сәтте бөліктің қаншалықты салынғанын береді (0…1),
//   buildTotal() — бүкіл құрылыстың ұзақтығы.
// Scene.js осы сандарға қарап бөліктерді өсіреді.
//
// Рет: цоколь → қабырғалар қабаттап → терезе-есік → шатыр → кіреберіс/балкон/гараж
// → мансарда мен мұржа → телім, қоршау, ағаштар.

// Әр кезеңнің ұзақтығы (миллисекунд).
export const TIMES = Object.freeze({
  plinth: 260,
  floor: 300,
  openings: 240,
  roof: 380,
  extras: 300,
  attic: 240,
  site: 320,
});

// Кезеңдер бір-біріне кіріп тұрады: құрылыс үзік-үзік емес, бірқалыпты көрінеді.
const OVERLAP = 0.45;

export const MAX_SPEED = 4;
export const MIN_SPEED = 0.25;

// Кезеңдердің тізбегі. parts — не бар, не жоқ.
// Нәтиже: [{ key, start, duration }] — уақыты миллисекундпен.
export function buildPlan(parts = {}, { speed = 1 } = {}) {
  const {
    floors = 1,
    plinth = false,
    openings = false,
    roof = false,
    extras = false,
    attic = false,
    site = false,
  } = parts;

  const rate = Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed));
  const steps = [];
  let at = 0;

  // Кезеңді қосады. Алдыңғысымен қабаттасып басталады.
  const push = (key, time) => {
    const duration = time / rate;
    const start = steps.length ? Math.max(0, at - duration * OVERLAP) : 0;
    steps.push({ key, start, duration });
    at = start + duration;
  };

  if (plinth) push('plinth', TIMES.plinth);
  for (let level = 1; level <= Math.max(1, floors); level += 1) push(`floor-${level}`, TIMES.floor);
  if (openings) push('openings', TIMES.openings);
  if (roof) push('roof', TIMES.roof);
  if (extras) push('extras', TIMES.extras);
  if (attic) push('attic', TIMES.attic);
  if (site) push('site', TIMES.site);

  return steps;
}

// Бүкіл құрылыстың ұзақтығы.
export function buildTotal(steps) {
  let end = 0;
  for (const step of steps) end = Math.max(end, step.start + step.duration);
  return end;
}

// Жұмсақ аяқталу: басында жылдам, соңында баяулайды.
const ease = (t) => 1 - (1 - t) ** 3;

// Бөліктің белгілі бір сәттегі күйі: 0 — әлі салынбаған, 1 — дайын.
export function progress(steps, key, time) {
  const step = steps.find((item) => item.key === key);
  if (!step) return 1;
  if (time <= step.start) return 0;
  if (time >= step.start + step.duration) return 1;
  return ease((time - step.start) / step.duration);
}

// Ғимараттың қай бөліктері бар екенін анықтайды (scene.js осыны береді).
export function buildParts({ floors, plinth, openings, roof, extras, attic, site }) {
  return {
    floors: Math.max(1, floors ?? 1),
    plinth: Boolean(plinth),
    openings: Boolean(openings),
    roof: Boolean(roof),
    extras: Boolean(extras),
    attic: Boolean(attic),
    site: Boolean(site),
  };
}
