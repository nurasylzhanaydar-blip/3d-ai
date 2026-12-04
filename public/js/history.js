// Артқа қайтару (Ctrl+Z) және алға қайтару (Ctrl+Y): өзгерістердің тізбегі.
//
// Тізбек — күйлердің тізімі және соңғы көрсетілген күйдің нөмірі (index).
// push() жаңа күйді қосады; одан кейінгі «алға» тармағы жойылады (әдеттегі редактор сияқты).
// Қатарынан бір параметр өзгере берсе (мысалы, өлшемді теріп жатқанда), жаңа қадам жасалмай,
// соңғы қадам жаңарып отырады: Ctrl+Z бүкіл терілген санды бірден қайтарады.
//
// Бұл файл браузерді қолданбайды.

export const HISTORY_LIMIT = 60; // есте сақталатын қадамның ең көп саны
export const MERGE_MS = 800; // осы уақыт ішінде бір параметр өзгерсе, бір қадам болып саналады

// Екі күйдің айырмасы: қай параметрлер өзгерген.
function changedKeys(before, after) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys].filter((key) => before?.[key] !== after?.[key]);
}

// Жаңа тізбек. initial — бастапқы күй (міндетті).
export function createHistory(initial, { limit = HISTORY_LIMIT, merge = MERGE_MS } = {}) {
  const states = [{ ...initial }];
  let index = 0;
  let lastKey = null; // соңғы өзгерген параметр (біріктіру үшін)
  let lastTime = -Infinity;

  const current = () => ({ ...states[index] });

  return {
    get size() {
      return states.length;
    },
    get index() {
      return index;
    },
    canUndo: () => index > 0,
    canRedo: () => index < states.length - 1,
    current,

    // Жаңа күйді қосады. Күй өзгермесе, ештеңе болмайды.
    // Нәтиже: 'merged' (соңғы қадам жаңарды), 'pushed' (жаңа қадам) немесе 'same'.
    // separate: true — бұл өзгеріс алдыңғысымен біріктірілмей, міндетті түрде жеке қадам болады
    // (мысалы, жоспардағы бөлмені бөлу, біріктіру: олар бір параметрді өзгертсе де, бөлек әрекет).
    push(state, now = Date.now(), { separate = false } = {}) {
      const keys = changedKeys(states[index], state);
      if (!keys.length) return 'same';

      const single = keys.length === 1 ? keys[0] : null;
      const soon = now - lastTime <= merge;
      lastTime = now;

      // Бір ғана параметр қысқа уақыт ішінде қайта өзгерсе, соңғы қадамды жаңартамыз.
      if (!separate && single && single === lastKey && soon && index > 0) {
        states[index] = { ...state };
        return 'merged';
      }

      lastKey = separate ? null : single;
      states.length = index + 1; // «алға» тармағын кесеміз
      states.push({ ...state });
      if (states.length > limit) states.shift();
      index = states.length - 1;
      return 'pushed';
    },

    // Артқа. Қайтатын жер болмаса, null.
    undo() {
      if (index === 0) return null;
      index -= 1;
      lastKey = null;
      lastTime = -Infinity;
      return current();
    },

    // Алға. Болмаса, null.
    redo() {
      if (index >= states.length - 1) return null;
      index += 1;
      lastKey = null;
      lastTime = -Infinity;
      return current();
    },

    // Тізбекті жаңа күйден бастайды (жоба ашылғанда немесе сілтемеден келгенде).
    reset(state) {
      states.length = 0;
      states.push({ ...state });
      index = 0;
      lastKey = null;
      lastTime = -Infinity;
    },
  };
}

// Пернетақтадағы әрекет: 'undo', 'redo' немесе null.
// Ctrl+Z — артқа, Ctrl+Y немесе Ctrl+Shift+Z — алға (Mac-та Cmd).
export function historyAction(event) {
  if (!event || !(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = String(event.key ?? '').toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y') return 'redo';
  return null;
}
