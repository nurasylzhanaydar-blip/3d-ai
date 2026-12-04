// Артқа және алға қайтару: өзгерістердің тізбегі.
// Іске қосу: npm test

import test from 'node:test';
import assert from 'node:assert/strict';

import { HISTORY_LIMIT, MERGE_MS, createHistory, historyAction } from '../public/js/history.js';

test('артқа және алға: күйлер ретімен ауысады', () => {
  const history = createHistory({ length: 10, floors: 2 });
  assert.equal(history.canUndo(), false);
  assert.equal(history.canRedo(), false);

  assert.equal(history.push({ length: 12, floors: 2 }, 1000), 'pushed');
  assert.equal(history.push({ length: 12, floors: 3 }, 5000), 'pushed');
  assert.equal(history.canUndo(), true);

  assert.deepEqual(history.undo(), { length: 12, floors: 2 });
  assert.deepEqual(history.undo(), { length: 10, floors: 2 });
  assert.equal(history.undo(), null); // басына жеттік
  assert.equal(history.canUndo(), false);

  assert.deepEqual(history.redo(), { length: 12, floors: 2 });
  assert.deepEqual(history.redo(), { length: 12, floors: 3 });
  assert.equal(history.redo(), null);
});

test('өзгермеген күй қадам жасамайды', () => {
  const history = createHistory({ length: 10 });
  assert.equal(history.push({ length: 10 }, 1000), 'same');
  assert.equal(history.size, 1);
  assert.equal(history.canUndo(), false);
});

test('бір параметр қатарынан өзгерсе, бір қадам болады', () => {
  const history = createHistory({ length: 10 });
  history.push({ length: 11 }, 1000); // жаңа қадам
  assert.equal(history.push({ length: 12 }, 1200), 'merged'); // тез терілді
  assert.equal(history.push({ length: 13 }, 1500), 'merged');
  assert.equal(history.size, 2);
  assert.deepEqual(history.undo(), { length: 10 }); // бүкіл терілген сан бірден қайтады

  // Уақыт өтіп кетсе, жаңа қадам болады.
  const slow = createHistory({ length: 10 });
  slow.push({ length: 11 }, 1000);
  assert.equal(slow.push({ length: 12 }, 1000 + MERGE_MS + 1), 'pushed');
  assert.equal(slow.size, 3);
  // Басқа параметр өзгерсе де, жаңа қадам.
  const other = createHistory({ length: 10, floors: 2 });
  other.push({ length: 11, floors: 2 }, 1000);
  assert.equal(other.push({ length: 11, floors: 3 }, 1100), 'pushed');
});

test('артқа қайтқаннан кейінгі өзгеріс «алға» тармағын жояды', () => {
  const history = createHistory({ n: 0 });
  history.push({ n: 1 }, 1000);
  history.push({ n: 2 }, 5000);
  history.undo(); // n = 1
  assert.equal(history.canRedo(), true);
  history.push({ n: 9 }, 9000);
  assert.equal(history.canRedo(), false);
  assert.deepEqual(history.undo(), { n: 1 });
});

test('тізбектің ұзындығы шектеулі', () => {
  const history = createHistory({ n: 0 }, { limit: 5 });
  for (let i = 1; i <= 20; i += 1) history.push({ n: i }, i * 10000);
  assert.equal(history.size, 5);
  // Ең ескі күйлер ұмытылады, соңғысы орнында.
  assert.deepEqual(history.current(), { n: 20 });
  for (let i = 0; i < 10; i += 1) history.undo();
  assert.deepEqual(history.current(), { n: 16 });
  assert.ok(HISTORY_LIMIT > 10);
});

test('reset: жоба ашылғанда тізбек жаңадан басталады', () => {
  const history = createHistory({ n: 0 });
  history.push({ n: 1 }, 1000);
  history.reset({ n: 100 });
  assert.equal(history.size, 1);
  assert.equal(history.canUndo(), false);
  assert.deepEqual(history.current(), { n: 100 });
});

test('historyAction: пернелерді таниды', () => {
  assert.equal(historyAction({ ctrlKey: true, key: 'z' }), 'undo');
  assert.equal(historyAction({ metaKey: true, key: 'Z' }), 'undo');
  assert.equal(historyAction({ ctrlKey: true, shiftKey: true, key: 'z' }), 'redo');
  assert.equal(historyAction({ ctrlKey: true, key: 'y' }), 'redo');
  assert.equal(historyAction({ key: 'z' }), null);
  assert.equal(historyAction({ ctrlKey: true, key: 'a' }), null);
  assert.equal(historyAction({ ctrlKey: true, altKey: true, key: 'z' }), null);
  assert.equal(historyAction(null), null);
});

test('күйлер көшіріліп сақталады: сырттан өзгертуге болмайды', () => {
  const start = { length: 10 };
  const history = createHistory(start);
  start.length = 99; // сырттағы нысан өзгерді
  assert.deepEqual(history.current(), { length: 10 });

  const next = { length: 12 };
  history.push(next, 1000);
  next.length = 50;
  assert.deepEqual(history.current(), { length: 12 });
});

test('separate: бір параметрдің өзгерісі де бөлек қадам болады', () => {
  const history = createHistory({ plans: '' });
  history.push({ plans: '1:l' }, 1000, { separate: true });
  history.push({ plans: '1:x5000(l,b)' }, 1100, { separate: true });
  // Келесі қалыпты өзгеріс жеке қадамға біріктірілмейді, бірақ өзара біріге алады.
  history.push({ plans: '1:x6000(l,b)' }, 1200);
  history.push({ plans: '1:x6500(l,b)' }, 1300);
  assert.equal(history.size, 4);
  assert.deepEqual(history.undo(), { plans: '1:x5000(l,b)' });
  assert.deepEqual(history.undo(), { plans: '1:l' });
  assert.deepEqual(history.undo(), { plans: '' });
});
