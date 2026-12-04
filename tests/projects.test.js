// Жобаларды атымен сақтау: сақтау, ашу, өшіру.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULTS } from '../public/js/params.js';
import {
  MAX_NAME,
  MAX_PROJECTS,
  PROJECTS_KEY,
  cleanName,
  deleteProject,
  listProjects,
  loadProject,
  saveProject,
} from '../public/js/projects.js';

// Браузердің жадының орнына қарапайым нысан.
function fakeStore(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = String(value);
    },
  };
}

const params = (extra = {}) => ({ ...DEFAULTS, ...extra });

test('cleanName: артық бос орындар алынады, ұзыны қысқарады', () => {
  assert.equal(cleanName('  Менің   үйім  '), 'Менің үйім');
  assert.equal(cleanName(''), '');
  assert.equal(cleanName('   '), '');
  assert.equal(cleanName('ә'.repeat(60)).length, MAX_NAME);
  assert.equal(cleanName(null), '');
});

test('сақтау және ашу: параметрлер сол күйінде қайтады', () => {
  const store = fakeStore();
  const result = saveProject(store, ' Жазғы үй ', params({ length: 12, roofType: 'hip' }), 1000);
  assert.deepEqual(result, { ok: true, name: 'Жазғы үй' });

  const opened = loadProject(store, 'жазғы үй'); // әріптің үлкен-кішісі маңызды емес
  assert.equal(opened.name, 'Жазғы үй');
  assert.equal(opened.params.length, 12);
  assert.equal(opened.params.roofType, 'hip');
  assert.equal(opened.savedAt, 1000);
  assert.deepEqual(opened.rejected, []);
  assert.equal(loadProject(store, 'басқа'), null);
});

test('ат қайталанса, үстінен жазылады; тізім соңғы сақталғаннан басталады', () => {
  const store = fakeStore();
  saveProject(store, 'Үй', params({ length: 10 }), 1000);
  saveProject(store, 'Саяжай', params({ length: 8 }), 2000);
  saveProject(store, 'үй', params({ length: 20 }), 3000); // сол ат, басқа өлшем

  const list = listProjects(store);
  assert.equal(list.length, 2);
  // Жаңа ат (жазылуы басқа болса да) сақталады, тізім соңғы сақталғаннан басталады.
  assert.deepEqual(list.map((item) => item.name), ['үй', 'Саяжай']); // 3000 > 2000
  assert.equal(loadProject(store, 'Үй').params.length, 20);
});

test('бос ат сақталмайды, саны шектеулі', () => {
  const store = fakeStore();
  assert.deepEqual(saveProject(store, '   ', params()), { ok: false, reason: 'name' });
  assert.equal(listProjects(store).length, 0);

  for (let i = 0; i < MAX_PROJECTS; i += 1) saveProject(store, `Жоба ${i}`, params(), 1000 + i);
  assert.equal(listProjects(store).length, MAX_PROJECTS);
  assert.deepEqual(saveProject(store, 'Артық', params()), { ok: false, reason: 'full' });
  // Бар жобаның үстінен жазуға болады.
  assert.equal(saveProject(store, 'Жоба 0', params({ length: 25 }), 9999).ok, true);
  assert.equal(loadProject(store, 'Жоба 0').params.length, 25);
});

test('өшіру және бүлінген мәлімет', () => {
  const store = fakeStore();
  saveProject(store, 'Үй', params(), 1000);
  assert.equal(deleteProject(store, 'үй'), true);
  assert.equal(listProjects(store).length, 0);
  assert.equal(deleteProject(store, 'жоқ'), false);

  // Жарамсыз JSON немесе бөтен мәлімет бағдарламаны құлатпайды.
  const broken = fakeStore({ [PROJECTS_KEY]: '{not json' });
  assert.deepEqual(listProjects(broken), []);
  const wrong = fakeStore({ [PROJECTS_KEY]: '[1, null, {"name": "Жарайды"}]' });
  assert.deepEqual(listProjects(wrong).map((item) => item.name), ['Жарайды']);
  assert.equal(listProjects(null).length, 0);
});

test('ескі немесе бұрыс параметрлер ашқанда түзетіледі', () => {
  const store = fakeStore();
  saveProject(store, 'Ескі', { length: 10, width: 8, roofType: 'сәулет', unknown: 5 }, 1000);
  const opened = loadProject(store, 'Ескі');
  assert.equal(opened.params.length, 10);
  assert.equal(opened.params.roofType, DEFAULTS.roofType); // жарамсыз мән түзетілді
  assert.ok(opened.rejected.includes('roofType'));
  assert.equal(opened.params.unknown, undefined);
  // Жетпей тұрған параметрлер бастапқы мәнмен толтырылады.
  assert.equal(opened.params.floors, DEFAULTS.floors);
});

test('жады қолжетімсіз болса, қате қайтарылады', () => {
  const broken = {
    getItem: () => null,
    setItem: () => {
      throw new Error('жад толы');
    },
  };
  assert.deepEqual(saveProject(broken, 'Үй', params()), { ok: false, reason: 'storage' });
});
