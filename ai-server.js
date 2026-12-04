// AI сұрауын серверде орындау. API кілті осы жерде ғана қолданылады: браузерге жіберілмейді.
//
// Кілтті қайдан алады:
//   1) ортаның айнымалысы:  ANTHROPIC_API_KEY=sk-ant-...  npm start
//   2) жоба ішіндегі .env файлы:  ANTHROPIC_API_KEY=sk-ant-...
// .env файлы .gitignore-да: ол басқа ешкімге көрінбейді.
//
// Бұл файл браузерді қолданбайды. Интернетке шығатын жері — askAi (fetch).

import { readFile } from 'node:fs/promises';

import { AI_MODEL, AI_URL, AI_VERSION, MAX_TEXT, aiRequest, readReply } from './public/js/ai.js';

export const TIMEOUT_MS = 40000; // модельді күтудің ең көп уақыты
export const RATE_LIMIT = 20; // бір минутта жіберілетін сұраудың ең көп саны
export const RATE_WINDOW_MS = 60000;

// .env файлының мәтінін оқу: «АТЫ=мәні» жолдары. # белгісінен кейінгісі — түсініктеме.
export function readEnvFile(text) {
  const values = {};
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const at = trimmed.indexOf('=');
    if (at <= 0) continue;
    const name = trimmed.slice(0, at).trim();
    let value = trimmed.slice(at + 1).trim();
    if (value.length > 1 && /^(".*"|'.*')$/s.test(value)) value = value.slice(1, -1);
    if (name) values[name] = value;
  }
  return values;
}

// Кілт сырттай дұрыс көрінеді ме (бос емес, кездейсоқ мәтін емес).
export const keyLooks = (key) => typeof key === 'string' && /^sk-[\w-]{20,}$/.test(key.trim());

// Кілтті табады: алдымен орта, сосын .env файлы. Болмаса — null.
export async function loadKey({ env = process.env, file = null } = {}) {
  const direct = env.ANTHROPIC_API_KEY?.trim();
  if (direct) return direct;
  if (!file) return null;
  try {
    const values = readEnvFile(await readFile(file, 'utf8'));
    return values.ANTHROPIC_API_KEY?.trim() || null;
  } catch {
    return null;
  }
}

// Минутына түсетін сұрауды санайтын қарапайым есептегіш (кілтті жұмсап қоймау үшін).
export function createLimiter({ limit = RATE_LIMIT, windowMs = RATE_WINDOW_MS } = {}) {
  let times = [];
  return {
    allow(now = Date.now()) {
      times = times.filter((time) => now - time < windowMs);
      if (times.length >= limit) return false;
      times.push(now);
      return true;
    },
    get used() {
      return times.length;
    },
  };
}

// Модельге сұрау жіберіп, тексерілген параметрлерді қайтарады.
// Нәтиже: { ok: true, params, found } немесе { ok: false, error, status }.
// error: 'text' | 'api' | 'network' | 'json' | 'nothing'
export async function askAi({ text, key, model = AI_MODEL, fetchImpl = fetch, timeout = TIMEOUT_MS }) {
  const body = aiRequest(text, { model });
  if (!body) return { ok: false, error: 'text', status: 400 };
  if (String(text).length > MAX_TEXT) return { ok: false, error: 'text', status: 400 };

  let response;
  try {
    response = await fetchImpl(AI_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': AI_VERSION,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    return { ok: false, error: 'network', status: 504, detail: error?.message };
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    // 401/403 — кілт жарамсыз немесе тыйым салынған: оны пайдаланушыға бөлек айтамыз.
    const denied = response.status === 401 || response.status === 403;
    return {
      ok: false,
      error: denied ? 'auth' : 'api',
      status: denied ? 401 : 502,
      detail: detail.slice(0, 300),
    };
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, error: 'json', status: 502 };
  }

  const { params, found, error } = readReply(payload);
  if (error) return { ok: false, error, status: 422 };
  return { ok: true, params, found };
}
