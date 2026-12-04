// AI сұрауы мен жауабы: нұсқаулықтың құрылуы және жауаптың тексерілуі.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { LIMITS } from '../public/js/params.js';
import { AI_MODEL, MAX_TEXT, aiRequest, extractJson, readReply, replyText, schemaText, systemPrompt } from '../public/js/ai.js';

// Модельдің жауабын көрсететін көмекші.
const reply = (text) => ({ content: [{ type: 'text', text }] });

test('schemaText: параметрлердің шегі params.js-тен алынады', () => {
  const schema = schemaText();
  assert.match(schema, new RegExp(`length: сан, ${LIMITS.length.min}…${LIMITS.length.max}`));
  assert.match(schema, new RegExp(`floors: бүтін сан, ${LIMITS.floors.min}…${LIMITS.floors.max}`));
  assert.match(schema, /roofType: flat \| gable \| hip/);
  assert.match(schema, /wallColor: .*түс/);
  // Нұсқаулықтың ішінде тізім тұруы керек.
  assert.ok(systemPrompt().includes(schema));
});

test('aiRequest: сұраудың денесі', () => {
  const body = aiRequest('екі қабатты үй');
  assert.equal(body.model, AI_MODEL);
  assert.equal(body.temperature, 0);
  assert.deepEqual(body.messages, [{ role: 'user', content: 'екі қабатты үй' }]);
  // Бос мәтінге сұрау жасалмайды.
  assert.equal(aiRequest('   '), null);
  assert.equal(aiRequest(null), null);
  // Ұзын мәтін қысқартылады.
  assert.equal(aiRequest('а'.repeat(1000)).messages[0].content.length, MAX_TEXT);
  // Модельді ауыстыруға болады.
  assert.equal(aiRequest('үй', { model: 'claude-opus-5' }).model, 'claude-opus-5');
});

test('extractJson: мәтіннің ішіндегі JSON табылады', () => {
  assert.deepEqual(extractJson('{"floors":2}'), { floors: 2 });
  assert.deepEqual(extractJson('```json\n{"floors":2}\n```'), { floors: 2 });
  assert.deepEqual(extractJson('Міне нәтиже: {"floors":2} — дайын.'), { floors: 2 });
  assert.equal(extractJson('ештеңе жоқ'), null);
  assert.equal(extractJson('{бұзылған'), null);
  assert.equal(extractJson('[1,2]'), null);
  assert.equal(extractJson(null), null);
});

test('replyText: тек мәтін бөліктері алынады', () => {
  assert.equal(replyText({ content: [{ type: 'text', text: 'а' }, { type: 'other' }, { type: 'text', text: 'б' }] }), 'а\nб');
  assert.equal(replyText({}), '');
  assert.equal(replyText(null), '');
});

test('readReply: жауап тексеріледі, жарамсызы тасталады', () => {
  const good = readReply(reply('{"floors":3,"length":14,"roofType":"hip"}'));
  assert.equal(good.error, null);
  assert.deepEqual(good.params, { floors: 3, length: 14, roofType: 'hip' });

  // Белгісіз ат, жарамсыз таңдау, шектен тыс сан — елеусіз қалады немесе шекке келеді.
  const mixed = readReply(reply('{"floors":99,"roofType":"round","hello":"world","wallColor":"#aabbcc"}'));
  assert.equal(mixed.params.floors, LIMITS.floors.max);
  assert.equal(mixed.params.roofType, undefined);
  assert.equal(mixed.params.hello, undefined);
  assert.equal(mixed.params.wallColor, '#aabbcc');

  assert.equal(readReply(reply('түсінбедім')).error, 'json');
  assert.equal(readReply(reply('{"hello":"world"}')).error, 'nothing');
  assert.equal(readReply(null).error, 'json');
});
