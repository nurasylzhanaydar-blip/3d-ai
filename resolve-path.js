// Сұралған мекенжайды public қалтасының ішіндегі файл жолына айналдырады.
// Қалтадан тыс жолға (мысалы, /../server.js) немесе бұзылған мекенжайға null қайтарады.

import { join, normalize } from 'node:path';

export function resolvePath(root, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(String(url).split('?')[0].split('#')[0]);
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = normalize(join(root, pathname));
  return file.startsWith(root) ? file : null;
}
