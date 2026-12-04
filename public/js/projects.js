// Жобаларды атымен сақтау: браузердің жадында (localStorage) бірнеше үйді сақтап қоюға болады.
//
// Сақталған жоба: { name, params, savedAt }. Бәрі бір кілтте, JSON түрінде тұрады.
// store — localStorage тәрізді нысан ({ getItem, setItem }); тексеруде жалған нысан беріледі.
// Бұл файл 3D кітапханасын да, браузерді де тікелей қолданбайды.

import { normalizeParams } from './params.js';

export const PROJECTS_KEY = '3d-ai:projects';
export const MAX_NAME = 40; // аттың ең көп ұзындығы
export const MAX_PROJECTS = 30; // одан артық сақталмайды

// Атты реттейді: екі жағындағы бос орындар алынады, ішкі бос орындар біреуге айналады.
export function cleanName(name) {
  return String(name ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
}

function read(store) {
  try {
    const raw = store?.getItem(PROJECTS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((item) => item && typeof item.name === 'string') : [];
  } catch {
    return []; // бүлінген мәлімет: бос тізім
  }
}

function write(store, list) {
  try {
    store?.setItem(PROJECTS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false; // жад толы немесе қолжетімсіз
  }
}

// Сақталған жобалар: соңғы сақталғаны бірінші.
export function listProjects(store) {
  return read(store).sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
}

// Жобаны сақтайды. Аты бұрын болса, үстінен жазылады.
// { ok: true, name } немесе { ok: false, reason: 'name' | 'full' | 'storage' } қайтарады.
export function saveProject(store, name, params, now = Date.now()) {
  const clean = cleanName(name);
  if (!clean) return { ok: false, reason: 'name' };
  const list = read(store);
  const index = list.findIndex((item) => item.name.toLowerCase() === clean.toLowerCase());
  if (index < 0 && list.length >= MAX_PROJECTS) return { ok: false, reason: 'full' };

  const saved = { name: clean, params: { ...params }, savedAt: now };
  if (index >= 0) list[index] = saved;
  else list.push(saved);
  return write(store, list) ? { ok: true, name: clean } : { ok: false, reason: 'storage' };
}

// Жобаны атымен ашады: параметрлері тексеріліп қайтарылады (ескі немесе бүлінген мәндер түзетіледі).
// Табылмаса, null.
export function loadProject(store, name) {
  const clean = cleanName(name).toLowerCase();
  const found = read(store).find((item) => item.name.toLowerCase() === clean);
  if (!found) return null;
  const { params, rejected } = normalizeParams(found.params);
  return { name: found.name, params, rejected, savedAt: found.savedAt };
}

// Жобаны өшіреді. Өшірілсе true.
export function deleteProject(store, name) {
  const clean = cleanName(name).toLowerCase();
  const list = read(store);
  const left = list.filter((item) => item.name.toLowerCase() !== clean);
  if (left.length === list.length) return false;
  return write(store, left);
}
