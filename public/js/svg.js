// 2D сызбаны SVG суретіне айналдырады. Парақ — А4 (297 × 210 мм), масштаб автоматты таңдалады.
//
// draw2d.js элементтерді метрмен береді, мұнда олар миллиметрге (параққа) ауысады.
// Бұл файл браузерді де, DOM-ды да қолданбайды: нәтижесі — жай ғана мәтін (SVG).

export const PAPER = Object.freeze({ width: 297, height: 210, margin: 12 }); // А4, көлденең, мм
export const SCALES = Object.freeze([20, 25, 50, 75, 100, 150, 200, 250, 500]);
const DIM_GAP = 9; // өлшем сызығының суреттен қашықтығы, мм
const TITLE = Object.freeze({ width: 78, height: 20 }); // штамп (парақтың оң жақ астында), мм

// Сызықтардың қалыңдығы мен түрі (мм).
const STYLES = Object.freeze({
  wall: { width: 0.6, fill: 'none' },
  roof: { width: 0.35, fill: 'none' },
  opening: { width: 0.25, fill: '#ffffff' },
  door: { width: 0.25, fill: '#ffffff' },
  thin: { width: 0.18, fill: 'none' },
  hidden: { width: 0.18, fill: 'none', dash: '3 1.6' },
  frame: { width: 0.5, fill: 'none' },
  dim: { width: 0.18, fill: 'none' },
});
const TEXT = Object.freeze({ room: 2.4, dim: 2.4, title: 4.2, small: 2.6, group: 3.4, row: 3, note: 2.5 });

const round = (value) => Math.round(value * 100) / 100;
const escape = (text) =>
  String(text).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

// Сурет параққа сыятын ең ұсақ масштаб (1:20, 1:50, 1:100 ...).
export function fitScale(bounds, paper = PAPER) {
  const width = bounds.x1 - bounds.x0;
  const height = bounds.y1 - bounds.y0;
  const room = {
    width: paper.width - 2 * paper.margin - 2 * DIM_GAP - 8,
    height: paper.height - 2 * paper.margin - 2 * DIM_GAP - TITLE.height - 6,
  };
  return SCALES.find((scale) => (width * 1000) / scale <= room.width && (height * 1000) / scale <= room.height) ?? SCALES.at(-1);
}

function attributes(style) {
  const { width, fill, dash } = STYLES[style] ?? STYLES.thin;
  return `fill="${fill}" stroke="currentColor" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}`;
}

// Парақтың штампы: сызбаның аты, масштабы және үйдің өлшемі.
function titleBlock(paper, lines) {
  const x = paper.width - paper.margin - TITLE.width;
  const y = paper.height - paper.margin - TITLE.height;
  const parts = [
    `<rect x="${x}" y="${y}" width="${TITLE.width}" height="${TITLE.height}" ${attributes('frame')} />`,
    `<text x="${x + 4}" y="${y + 8}" font-size="${TEXT.title}" font-weight="600">${escape(lines[0])}</text>`,
  ];
  lines.slice(1).forEach((text, i) => {
    parts.push(`<text x="${x + 4}" y="${y + 13.5 + i * 4.5}" font-size="${TEXT.small}">${escape(text)}</text>`);
  });
  return parts.join('\n');
}

// Өлшем сызығы: шығару сызықтары, 45° белгілер және мәні.
function dimension(item, toPaper, format) {
  const horizontal = item.axis === 'x';
  const a = toPaper(horizontal ? [item.from, item.at] : [item.at, item.from]);
  const b = toPaper(horizontal ? [item.to, item.at] : [item.at, item.to]);
  // Өлшем сызығы суреттен DIM_GAP қашықтықта тұрады (side: -1 — төменде/солда).
  const shift = item.side < 0 ? DIM_GAP : -DIM_GAP;
  const line = horizontal
    ? [
        [a[0], a[1] + shift],
        [b[0], b[1] + shift],
      ]
    : [
        [a[0] - shift, a[1]],
        [b[0] - shift, b[1]],
      ];
  const tick = 1.2;
  const parts = [
    `<line x1="${round(line[0][0])}" y1="${round(line[0][1])}" x2="${round(line[1][0])}" y2="${round(line[1][1])}" ${attributes('dim')} />`,
  ];
  for (const [index, point] of [a, b].entries()) {
    const end = line[index];
    parts.push(
      `<line x1="${round(point[0])}" y1="${round(point[1])}" x2="${round(end[0] + (horizontal ? 0 : -2))}" y2="${round(end[1] + (horizontal ? 2 : 0))}" ${attributes('dim')} />`,
      `<line x1="${round(end[0] - tick)}" y1="${round(end[1] + tick)}" x2="${round(end[0] + tick)}" y2="${round(end[1] - tick)}" ${attributes('dim')} />`,
    );
  }
  const middle = [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2];
  const text = format(item.value);
  parts.push(
    horizontal
      ? `<text x="${round(middle[0])}" y="${round(middle[1] - 1.5)}" font-size="${TEXT.dim}" text-anchor="middle">${escape(text)}</text>`
      : `<text x="${round(middle[0] - 1.5)}" y="${round(middle[1])}" font-size="${TEXT.dim}" text-anchor="middle" transform="rotate(-90 ${round(middle[0] - 1.5)} ${round(middle[1])})">${escape(text)}</text>`,
  );
  return parts.join('\n');
}

// Бір парақты SVG мәтініне айналдырады.
// translate(label) — { key, vars } мәтінін аударады; format(value) — метрді мәтінге айналдырады.
// lines — штамптағы жолдар (бірінші жол — сызбаның аты).
export function renderSheet(sheet, { translate, format, lines = [], paper = PAPER, scale = null } = {}) {
  // Материал есебінің парағы миллиметрмен беріледі: масштабталмайды.
  const fixed = sheet.paperUnits === true;
  const used = fixed ? 1 : scale ?? fitScale(sheet.bounds, paper);
  const factor = fixed ? 1 : 1000 / used; // метр → мм
  const width = (sheet.bounds.x1 - sheet.bounds.x0) * factor;
  const height = (sheet.bounds.y1 - sheet.bounds.y0) * factor;
  // Сурет парақтың ортасында (штампқа орын қалдырып) тұрады.
  const area = { x: paper.margin, y: paper.margin, width: paper.width - 2 * paper.margin, height: paper.height - 2 * paper.margin - TITLE.height };
  const left = area.x + (area.width - width) / 2;
  const topEdge = area.y + (area.height - height) / 2;
  const toPaper = fixed
    ? ([x, y]) => [x, y] // парақтың өз координатасы (мм), y төменге қарай
    : ([x, y]) => [left + (x - sheet.bounds.x0) * factor, topEdge + (sheet.bounds.y1 - y) * factor];

  const parts = [];
  for (const item of sheet.items) {
    if (item.kind === 'poly') {
      const points = item.points.map(toPaper).map(([x, y]) => `${round(x)},${round(y)}`).join(' ');
      const tag = item.closed ? 'polygon' : 'polyline';
      parts.push(`<${tag} points="${points}" ${attributes(item.style)} />`);
    } else if (item.kind === 'line') {
      const [x1, y1] = toPaper(item.from);
      const [x2, y2] = toPaper(item.to);
      parts.push(`<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" ${attributes(item.style)} />`);
    } else if (item.kind === 'text') {
      const [x, y] = toPaper(item.at);
      const size = TEXT[item.size] ?? TEXT.small;
      const name = item.label ? translate(item.label) : item.text;
      // Мәні берілсе, сан жазылады (материал есебінің бағандары), әйтпесе аты.
      const shown = item.value !== undefined ? format(item.value, item.unit) : (item.index ? `${name} ${item.index}` : name);
      const weight = item.size === 'group' || item.size === 'title' ? ' font-weight="600"' : '';
      parts.push(
        `<text x="${round(x)}" y="${round(y)}" font-size="${size}"${weight} text-anchor="${item.anchor ?? 'middle'}">${escape(shown)}</text>`,
      );
      if (item.area !== undefined) {
        parts.push(
          `<text x="${round(x)}" y="${round(y + size * 1.2)}" font-size="${size * 0.9}" text-anchor="${item.anchor ?? 'middle'}">${escape(format(item.area, 'area'))}</text>`,
        );
      }
    } else if (item.kind === 'dim') {
      parts.push(dimension(item, toPaper, format));
    }
  }

  const body = [
    `<rect x="${paper.margin / 2}" y="${paper.margin / 2}" width="${paper.width - paper.margin}" height="${paper.height - paper.margin}" ${attributes('frame')} />`,
    ...parts,
    titleBlock(paper, lines),
  ].join('\n');

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${paper.width} ${paper.height}" width="${paper.width}mm" height="${paper.height}mm" font-family="system-ui, sans-serif" stroke-linejoin="round" stroke-linecap="round">`,
    `<rect width="${paper.width}" height="${paper.height}" fill="#ffffff" />`,
    `<g color="#1a1a1a">`,
    body,
    `</g>`,
    `</svg>`,
  ].join('\n');

  return { svg, scale: used, paper };
}
