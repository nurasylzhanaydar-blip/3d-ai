// Жергілікті сервер: public қалтасындағы бетті http://localhost:3000 мекенжайында ашады.
// Іске қосу: npm start. Тоқтату: терминалда Ctrl + C.
// Браузер JavaScript модульдерін тек сервер арқылы жүктейді, сондықтан index.html-ды тікелей ашуға болмайды.

import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePath } from './resolve-path.js';
import { askAi, createLimiter, keyLooks, loadKey } from './ai-server.js';
import { AI_MODEL } from './public/js/ai.js';

const ROOT = fileURLToPath(new URL('./public/', import.meta.url));
const ENV_FILE = fileURLToPath(new URL('./.env', import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const MODEL = process.env.AI_MODEL?.trim() || AI_MODEL;
const MAX_BODY = 4096; // сұраудың денесінің ең көп өлшемі (байт)

// API кілті: бір рет оқылады. Болмаса — AI бөлігі өшіп тұрады, қалған бәрі істейді.
const KEY = await loadKey({ file: ENV_FILE });
const limiter = createLimiter();

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

// JSON жауабы.
function sendJson(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

// Сұраудың денесін оқу (шамадан асса — үзіледі).
function readBody(request) {
  return new Promise((resolve, reject) => {
    let text = '';
    request.on('data', (chunk) => {
      text += chunk;
      if (text.length > MAX_BODY) {
        reject(new Error('too-big'));
        request.destroy();
      }
    });
    request.on('end', () => resolve(text));
    request.on('error', reject);
  });
}

// AI мекенжайлары: /api/ai — кілт бар ма, /api/describe — сипаттаманы параметрге айналдыру.
async function handleApi(request, response, path) {
  if (path === '/api/ai' && request.method === 'GET') {
    sendJson(response, 200, { ready: keyLooks(KEY), model: MODEL });
    return true;
  }

  if (path !== '/api/describe') return false;

  if (request.method !== 'POST') {
    response.writeHead(405, { Allow: 'POST' }).end();
    return true;
  }
  if (!keyLooks(KEY)) {
    sendJson(response, 503, { error: 'key' });
    return true;
  }
  if (!limiter.allow()) {
    sendJson(response, 429, { error: 'limit' });
    return true;
  }

  let text = '';
  try {
    const body = await readBody(request);
    text = JSON.parse(body || '{}').text ?? '';
  } catch {
    sendJson(response, 400, { error: 'text' });
    return true;
  }

  const result = await askAi({ text, key: KEY, model: MODEL });
  if (!result.ok) {
    if (result.detail) console.error('AI:', result.error, result.detail);
    sendJson(response, result.status, { error: result.error });
    return true;
  }
  sendJson(response, 200, { params: result.params, found: result.found });
  return true;
}

async function handle(request, response) {
  const path = (request.url ?? '/').split('?')[0];
  if (path.startsWith('/api/') && (await handleApi(request, response, path))) return;

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  const file = resolvePath(ROOT, request.url ?? '/');
  if (!file) {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Мекенжай дұрыс емес');
    return;
  }

  try {
    const body = await readFile(file);
    response.writeHead(200, {
      'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    const missing = error.code === 'ENOENT' || error.code === 'EISDIR';
    if (!missing) console.error(error);
    response
      .writeHead(missing ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' })
      .end(missing ? 'Файл табылмады' : 'Сервер қатесі');
  }
}

const server = createServer(handle);

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`${PORT} порты бос емес. Басқа терминалда сервер ашық тұрған болуы мүмкін: оны Ctrl + C арқылы тоқтатыңыз.`);
  } else {
    console.error(error);
  }
  process.exit(1);
});

// Осы компьютердің жергілікті желідегі мекенжайлары: планшеттен не телефоннан ашу үшін.
function localAddresses() {
  const list = [];
  for (const parts of Object.values(networkInterfaces())) {
    for (const part of parts ?? []) {
      if (part.family === 'IPv4' && !part.internal) list.push(part.address);
    }
  }
  return list;
}

server.listen(PORT, () => {
  console.log(`3D AI ашық: http://localhost:${PORT}`);
  for (const address of localAddresses()) {
    console.log(`Планшет/телефоннан (бір Wi-Fi): http://${address}:${PORT}`);
  }
  console.log('Тоқтату үшін Ctrl + C басыңыз.');
});
