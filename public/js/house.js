// Үй моделінің есебі — барлық бөліктерін бір жерден экспорттайды.
// Бұл файлдар 3D кітапханасын қолданбайды: тек сандармен жұмыс істейді,
// сондықтан оларды браузерсіз де тексеруге болады (tests/house.test.js).
//
// params.js   — параметрлер, шектер, бастапқы мәндер, тексеру
// plan.js     — жоспар: тікбұрыш, Г, Т, П тәрізді үй, қабырғалар
// annex.js    — үйге жалғанған бөліктер: оң, сол, алды, арты жағынан, қабаттарымен
// roof.js     — шатыр
// building.js — үйдің жалпы есебі, аудан мен көлем
// openings.js — терезелер, есік, балконның орны
// extras.js   — кіреберіс, терраса, балкон, гараж
// attic.js    — мансарда терезелері мен мұржа
// rooms.js    — қабаттардың ішкі жоспары: бөлмелер мен аралық қабырғалар
// sun.js      — күннің орны: қала, ай, сағат бойынша (көлеңке үшін)
// site.js     — жер телімі: шекара, қоршау, жол, ағаштар
// estimate.js — материал есебі
// dims.js     — өлшем сызықтары, тор, адам мүсіні

export * from './params.js';
export * from './plan.js';
export * from './annex.js';
export * from './roof.js';
export * from './building.js';
export * from './openings.js';
export * from './extras.js';
export * from './attic.js';
export * from './rooms.js';
export * from './sun.js';
export * from './site.js';
export * from './estimate.js';
export * from './dims.js';
