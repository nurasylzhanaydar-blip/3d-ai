// Сервердегі AI бөлігі: кілттің оқылуы, сұраудың саны және сұраудың жіберілуі.
// Нақты интернетке шықпайды: fetch орнына жалған функция беріледі.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { RATE_LIMIT, askAi, createLimiter, keyLooks, loadKey, readEnvFile } from '../ai-server.js';

const KEY = `sk-ant-${'a'.repeat(40)}`;

// Модельдің жауабын қайтаратын жалған fetch.
const fakeFetch = (text, { ok = true, status = 200 } = {}) => {
  const calls = [];
  const impl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok,
      status,
      json: async () => ({ content: [{ type: 'text', text }] }),
      text: async () => text,
    };
  };
  impl.calls = calls;
  return impl;
};

test('readEnvFile: жолдар оқылады, түсініктеме мен тырнақша алынады', () => {
  const values = readEnvFile(`
# түсініктеме
ANTHROPIC_API_KEY=sk-ant-123
QUOTED="hello world"
EMPTY=
WITH_EQUALS=a=b
  SPACED  =  value
bad line
`);
  assert.equal(values.ANTHROPIC_API_KEY, 'sk-ant-123');
  assert.equal(values.QUOTED, 'hello world');
  assert.equal(values.EMPTY, '');
  assert.equal(values.WITH_EQUALS, 'a=b');
  assert.equal(values.SPACED, 'value');
  assert.equal(values['bad line'], undefined);
  assert.deepEqual(readEnvFile(null), {});
});

test('keyLooks: кілт сырттай дұрыс па', () => {
  assert.equal(keyLooks(KEY), true);
  assert.equal(keyLooks('sk-ant-123'), false); // тым қысқа
  assert.equal(keyLooks('кілтім жоқ'), false);
  assert.equal(keyLooks(''), false);
  assert.equal(keyLooks(undefined), false);
});

test('loadKey: алдымен орта, сосын файл', async () => {
  assert.equal(await loadKey({ env: { ANTHROPIC_API_KEY: ` ${KEY} ` } }), KEY);
  assert.equal(await loadKey({ env: {} }), null);

  const dir = await mkdtemp(join(tmpdir(), '3d-ai-'));
  const file = join(dir, '.env');
  await writeFile(file, `ANTHROPIC_API_KEY=${KEY}\n`, 'utf8');
  assert.equal(await loadKey({ env: {}, file }), KEY);
  // Орта айнымалысы басым.
  assert.equal(await loadKey({ env: { ANTHROPIC_API_KEY: 'sk-env' }, file }), 'sk-env');
  // Файл жоқ болса, қате лақтырмайды.
  assert.equal(await loadKey({ env: {}, file: join(dir, 'жоқ.env') }), null);
});

test('createLimiter: минутына белгілі сан ғана', () => {
  const limiter = createLimiter({ limit: 3, windowMs: 1000 });
  assert.equal(limiter.allow(0), true);
  assert.equal(limiter.allow(100), true);
  assert.equal(limiter.allow(200), true);
  assert.equal(limiter.allow(300), false); // шек
  assert.equal(limiter.allow(1300), true); // уақыт өтті
  assert.ok(RATE_LIMIT >= 5);
});

test('askAi: жауап тексеріліп қайтады, кілт тақырыпта жіберіледі', async () => {
  const impl = fakeFetch('{"floors":2,"length":12}');
  const result = await askAi({ text: 'екі қабатты 12 м үй', key: KEY, fetchImpl: impl });
  assert.equal(result.ok, true);
  assert.deepEqual(result.params, { floors: 2, length: 12 });
  assert.equal(result.found.length, 2);

  const { options } = impl.calls[0];
  assert.equal(options.headers['x-api-key'], KEY);
  assert.equal(options.method, 'POST');
  assert.match(JSON.parse(options.body).messages[0].content, /екі қабатты/);
});

test('askAi: қателердің түрлері', async () => {
  // Бос немесе тым ұзын мәтін — сұрау жіберілмейді.
  const impl = fakeFetch('{}');
  assert.deepEqual(await askAi({ text: '  ', key: KEY, fetchImpl: impl }), { ok: false, error: 'text', status: 400 });
  assert.equal((await askAi({ text: 'а'.repeat(500), key: KEY, fetchImpl: impl })).error, 'text');
  assert.equal(impl.calls.length, 0);

  // Кілт жарамсыз болса, API 401 береді: оны 'auth' деп бөлек айтамыз.
  const denied = await askAi({ text: 'үй', key: 'sk-жоқ', fetchImpl: fakeFetch('no', { ok: false, status: 401 }) });
  assert.equal(denied.error, 'auth');
  assert.equal(denied.status, 401);

  // Интернет жоқ.
  const offline = await askAi({
    text: 'үй',
    key: KEY,
    fetchImpl: async () => {
      throw new Error('network down');
    },
  });
  assert.equal(offline.error, 'network');

  // Модель JSON емес мәтін қайтарды.
  assert.equal((await askAi({ text: 'үй', key: KEY, fetchImpl: fakeFetch('түсінбедім') })).error, 'json');
  // JSON бар, бірақ ішінде жарамды параметр жоқ.
  assert.equal((await askAi({ text: 'үй', key: KEY, fetchImpl: fakeFetch('{"hello":1}') })).error, 'nothing');
});
