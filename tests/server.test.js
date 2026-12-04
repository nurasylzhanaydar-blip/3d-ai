// Іске қосу: npm test
// Сервер public қалтасынан тыс файлды (мысалы, server.js-тің өзін) бермеуі керек.

import test from 'node:test';
import assert from 'node:assert/strict';
import { join, sep } from 'node:path';

import { resolvePath } from '../resolve-path.js';

const root = join(sep, 'srv', 'site') + sep;

test('resolvePath: public ішіндегі файлды табады', () => {
  assert.equal(resolvePath(root, '/'), join(root, 'index.html'));
  assert.equal(resolvePath(root, '/js/app.js?v=1'), join(root, 'js', 'app.js'));
  assert.equal(resolvePath(root, '/css/'), join(root, 'css', 'index.html'));
  assert.equal(resolvePath(root, '/%D2%9B.txt'), join(root, 'қ.txt'));
});

test('resolvePath: қалтадан тыс және бұзылған жолды бермейді', () => {
  assert.equal(resolvePath(root, '/../server.js'), null);
  assert.equal(resolvePath(root, '/..%2Fserver.js'), null);
  assert.equal(resolvePath(root, '/js/../../package.json'), null);
  assert.equal(resolvePath(root, '/%E0%A4%A'), null);
  assert.equal(resolvePath(root, '/a%00b'), null);
});
