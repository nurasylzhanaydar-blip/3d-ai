// Материал текстуралары: сурет файлы жүктелмейді, бәрі браузерде canvas-пен салынады
// (интернет керек емес, файл да керек емес).
//
// Текстуралар сұр түспен салынады: пайдаланушы таңдаған түс оларды бояйды.
// size — бір текстураның нақты өлшемі, метр: scene.js оны әлем координатасына дәл сәйкестендіреді.
// Әр сурет шеттері түйісетіндей (tileable) салынады.

const PIXELS = 256; // текстураның өлшемі, нүкте

// Кездейсоқ, бірақ әр жолы бірдей сандар: сурет парақ жаңартқанда өзгермейді.
function random(seed) {
  let value = seed;
  return () => {
    value = (value * 1103515245 + 12345) % 2147483648;
    return value / 2147483648;
  };
}

const grey = (level) => `rgb(${Math.round(level * 255)},${Math.round(level * 255)},${Math.round(level * 255)})`;

function canvasOf() {
  const canvas = document.createElement('canvas');
  canvas.width = PIXELS;
  canvas.height = PIXELS;
  return canvas;
}

// Қатардағы әр элементтің реңкі. Сурет шеттерінде қайталанатын элементтер бірдей болуы үшін
// реңк баған нөмірінің қалдығы бойынша алынады (әйтпесе түйіскен жерде жік көрінеді).
function shades(next, count, from, span) {
  const list = Array.from({ length: count }, () => from + next() * span);
  return (column) => grey(list[((column % count) + count) % count]);
}

// Бүкіл бетке ұсақ дақ себеді: тегіс беттің «тірі» көрінуі үшін.
function speckle(context, next, amount, alpha = 0.06) {
  for (let i = 0; i < amount; i += 1) {
    const level = 0.5 + next() * 0.5;
    context.fillStyle = `rgba(${Math.round(level * 255)},${Math.round(level * 255)},${Math.round(level * 255)},${alpha})`;
    const size = 1 + next() * 2;
    context.fillRect(next() * PIXELS, next() * PIXELS, size, size);
  }
}

// Шеттен шығып кеткен бөлікті екінші жағынан да салады: сурет түйісіп тұрады.
function wrapped(context, draw) {
  for (const dx of [-PIXELS, 0, PIXELS]) {
    for (const dy of [-PIXELS, 0, PIXELS]) {
      context.save();
      context.translate(dx, dy);
      draw();
      context.restore();
    }
  }
}

// Кірпіш қалау: бір метрде 4 кірпіш (25 см) және 13 қатар (7,7 см).
function brick(context) {
  const next = random(7);
  const columns = 4;
  const rows = 13;
  const width = PIXELS / columns;
  const height = PIXELS / rows;
  const joint = 3;
  context.fillStyle = grey(0.45); // шөп (ерітінді)
  context.fillRect(0, 0, PIXELS, PIXELS);
  for (let row = 0; row < rows; row += 1) {
    const shift = row % 2 ? width / 2 : 0;
    const shade = shades(next, columns, 0.84, 0.16);
    for (let column = -1; column <= columns; column += 1) {
      const x = column * width + shift;
      const y = row * height;
      context.fillStyle = shade(column);
      context.fillRect(x + joint / 2, y + joint / 2, width - joint, height - joint);
    }
  }
  speckle(context, next, 1200, 0.05);
}

// Сылақ: біркелкі бет, үстінде өте ұсақ дақ.
function plaster(context) {
  const next = random(11);
  context.fillStyle = grey(0.95);
  context.fillRect(0, 0, PIXELS, PIXELS);
  speckle(context, next, 4000, 0.05);
}

// Ағаш тақтай: көлденең тақталар (1 метрде 5 тақта) және талшықтары.
function wood(context) {
  const next = random(23);
  const planks = 5;
  const height = PIXELS / planks;
  for (let plank = 0; plank < planks; plank += 1) {
    const y = plank * height;
    context.fillStyle = grey(0.72 + next() * 0.26);
    context.fillRect(0, y, PIXELS, height);
    // Талшықтар
    context.strokeStyle = 'rgba(0,0,0,0.06)';
    context.lineWidth = 1;
    for (let line = 0; line < 7; line += 1) {
      const ly = y + 4 + next() * (height - 8);
      context.beginPath();
      context.moveTo(0, ly);
      context.bezierCurveTo(PIXELS / 3, ly + next() * 4 - 2, (2 * PIXELS) / 3, ly + next() * 4 - 2, PIXELS, ly);
      context.stroke();
    }
    // Тақтаның астыңғы шеті: қалың көлеңке, үстіңгісі — жарық (тақта болып көрінуі үшін).
    context.fillStyle = 'rgba(0,0,0,0.38)';
    context.fillRect(0, y, PIXELS, 3);
    context.fillStyle = 'rgba(255,255,255,0.5)';
    context.fillRect(0, y + 3, PIXELS, 2);
  }
}

// Тас қалау: әркелкі тастар (1,5 метрлік бетте шамамен 20 тас).
function stone(context) {
  const next = random(31);
  context.fillStyle = grey(0.4);
  context.fillRect(0, 0, PIXELS, PIXELS);
  const rows = 5;
  const height = PIXELS / rows;
  for (let row = 0; row < rows; row += 1) {
    let x = -next() * 40;
    while (x < PIXELS) {
      const width = 30 + next() * 35;
      const y = row * height + 2;
      const fill = grey(0.72 + next() * 0.24);
      const round = 4 + next() * 4;
      wrapped(context, () => {
        context.fillStyle = fill;
        context.beginPath();
        context.roundRect(x + 2, y, width - 4, height - 4, round);
        context.fill();
      });
      x += width;
    }
  }
  speckle(context, next, 1500, 0.06);
}

// Черепица: жарты метрде бір қатар, қатарлары жылжып отырады.
function tile(context) {
  const next = random(41);
  const rows = 4;
  const columns = 3;
  const height = PIXELS / rows;
  const width = PIXELS / columns;
  context.fillStyle = grey(0.38);
  context.fillRect(0, 0, PIXELS, PIXELS);
  for (let row = rows - 1; row >= 0; row -= 1) {
    const shift = row % 2 ? width / 2 : 0;
    const shade = shades(next, columns, 0.8, 0.2);
    for (let column = -1; column <= columns; column += 1) {
      const x = column * width + shift;
      const y = row * height;
      context.fillStyle = shade(column);
      context.beginPath();
      context.roundRect(x + 2, y, width - 4, height * 1.35, [3, 3, width / 2, width / 2]);
      context.fill();
      context.strokeStyle = 'rgba(0,0,0,0.3)';
      context.lineWidth = 2;
      context.stroke();
    }
  }
}

// Фальцті металл шатыр: тік жолақтар (жарты метрде екі жік).
function seam(context) {
  const next = random(53);
  context.fillStyle = grey(0.88);
  context.fillRect(0, 0, PIXELS, PIXELS);
  for (const x of [PIXELS / 4, PIXELS / 2, (3 * PIXELS) / 4, PIXELS]) {
    context.fillStyle = grey(0.42);
    context.fillRect(x - 4, 0, 4, PIXELS);
    context.fillStyle = grey(1);
    context.fillRect(x - 7, 0, 3, PIXELS);
  }
  speckle(context, next, 800, 0.04);
}

// Битум шинглас: қатар-қатар тіктөртбұрыштар, арасы қара.
function shingle(context) {
  const next = random(67);
  const rows = 6;
  const columns = 3;
  const height = PIXELS / rows;
  const width = PIXELS / columns;
  context.fillStyle = grey(0.32);
  context.fillRect(0, 0, PIXELS, PIXELS);
  for (let row = 0; row < rows; row += 1) {
    const shift = row % 2 ? width / 2 : 0;
    const shade = shades(next, columns, 0.72, 0.28);
    for (let column = -1; column <= columns; column += 1) {
      context.fillStyle = shade(column);
      context.fillRect(column * width + shift + 1, row * height + 2, width - 2, height - 3);
    }
  }
  speckle(context, next, 2500, 0.07);
}

// Текстуралар: сурет салатын функция және оның нақты өлшемі (метр).
const TEXTURES = Object.freeze({
  plaster: { draw: plaster, size: 1 },
  brick: { draw: brick, size: 1 },
  wood: { draw: wood, size: 1 },
  stone: { draw: stone, size: 1.5 },
  tile: { draw: tile, size: 1 },
  seam: { draw: seam, size: 2 },
  shingle: { draw: shingle, size: 1 },
});

const cache = new Map();

// Текстураның суретін береді: { canvas, size }. Белгісіз ат болса, null.
// Бір текстура бір рет қана салынады.
export function texture(kind) {
  if (!TEXTURES[kind]) return null;
  if (!cache.has(kind)) {
    const canvas = canvasOf();
    const context = canvas.getContext('2d');
    TEXTURES[kind].draw(context);
    cache.set(kind, { canvas, size: TEXTURES[kind].size });
  }
  return cache.get(kind);
}
