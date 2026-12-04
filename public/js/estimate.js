// Материал есебі: үйдің өлшемінен шығатын аудан, көлем және материалдың саны.
//
// Есеп құрылыста қабылданған қарапайым нормалармен жүргізіледі:
//   кірпіш — 1 м³ қалауға 394 дана (250 × 120 × 65 мм, жігімен);
//   черепица — 1 м² шатырға 12 дана; битум шинглас пен фальцті металл — м²-мен (қалдығымен);
//   еңісті шатырдың ауданы — жоспардағы ауданын cos(еңіс)-ке бөлу арқылы табылады.
// Бұл сандар нақты сметаны алмастырмайды: материалды шамалап есептеуге арналған.
//
// Нәтиже: { groups: [{ key, rows: [{ key, unit, value, note }] }], totals }
// unit: 'm2', 'm3', 'pcs', 'm'. value — сан.
// note — қосымша мәлімет: { key } (аударылатын ат) немесе { value, unit } (сан).
// Бұл файл 3D кітапханасын қолданбайды.

import { DEFAULTS, FLAT_ROOF_THICKNESS, ROOF_THICKNESS, toRadians } from './params.js';
import { offsetOutline, polygonArea } from './plan.js';
import { outlineAt } from './annex.js';
import { buildHouse } from './building.js';
import { layoutOpenings } from './openings.js';
import { layoutExtras } from './extras.js';
import { WALL_IN, WALL_OUT, FLOOR_SLAB, layoutRooms } from './rooms.js';
import { layoutSite } from './site.js';
import { layoutAttic } from './attic.js';
import { PARAPET_HEIGHT, PARAPET_THICKNESS, domeParts, hasDome, hasParapet } from './buildings.js';

export const BRICKS_PER_M3 = 394; // 250 × 120 × 65 мм кірпіш, жігімен
export const TILES_PER_M2 = 12; // черепица
export const WASTE = 1.1; // қалдыққа 10%

const round2 = (value) => Math.round(value * 100) / 100;
const round = (value) => Math.round(value);

// Көпбұрыштың периметрі.
function perimeter(outline) {
  let sum = 0;
  outline.forEach(([x1, z1], i) => {
    const [x2, z2] = outline[(i + 1) % outline.length];
    sum += Math.hypot(x2 - x1, z2 - z1);
  });
  return sum;
}

const row = (key, unit, value, note) => ({ key, unit, value, note });

// Барлық материалдың есебі.
export function estimate(params, house = buildHouse(params)) {
  const layout = layoutOpenings(params, house);
  const extras = layoutExtras(params, house, layout);
  const rooms = layoutRooms(params, house, layout);
  const site = layoutSite(params, house, layout, extras);
  const attic = layoutAttic(params, house);
  const { outline } = house.plan;
  const base = house.base ?? 0;
  const wallHeight = house.size.height;
  const groups = [];

  // ---- Қабырғалар ----
  // Үйге бөлік жалғанса, әр қабат өз сыртқы сызығымен есептеледі.
  const ring = (shape) => polygonArea(shape) - polygonArea(offsetOutline(shape, -WALL_OUT));
  const levels = house.plan.levels ? house.plan.levels.map(({ level }) => outlineAt(house.plan, level)) : null;
  const ground = levels ? levels[0] : outline; // бірінші қабаттың сызығы (цоколь)
  const outerArea = polygonArea(outline);
  const wallPlan = ring(ground); // қабырғаның жоспардағы ауданы (бірінші қабатта)
  const openingArea = layout.openings.reduce((sum, opening) => sum + opening.width * opening.height, 0);
  const wallBody = levels
    ? levels.reduce((sum, shape) => sum + ring(shape) * house.floorHeight, 0)
    : wallPlan * wallHeight;
  const wallFace = levels
    ? levels.reduce((sum, shape) => sum + perimeter(shape) * house.floorHeight, 0)
    : perimeter(outline) * wallHeight;
  const faceArea = wallFace - openingArea; // сыртқы беті (сылақ, бояу үшін)
  // Көлем мен аудан алдымен дөңгелектенеді: қағазда жазылған сан мен материалдың саны бір-біріне сай.
  const wallVolume = round2(wallBody - openingArea * WALL_OUT);
  const walls = [row('estWallArea', 'm2', round2(faceArea)), row('estWallVolume', 'm3', wallVolume)];
  if ((params.wallTexture ?? 'none') === 'brick') {
    walls.push(row('estBricks', 'pcs', round(wallVolume * BRICKS_PER_M3 * WASTE)));
  } else {
    walls.push(row('estFinish', 'm2', round2(faceArea), { key: `wallTexture_${params.wallTexture ?? 'none'}` }));
  }
  // Аралық қабырғалар
  const partitions = (rooms?.floors ?? []).reduce(
    (sum, floor) =>
      sum +
      floor.walls.reduce(
        (total, wall) => total + (wall.x1 - wall.x0) * (wall.z1 - wall.z0) * (floor.ceiling - floor.floor),
        0,
      ),
    0,
  );
  if (partitions > 0) walls.push(row('estPartitions', 'm3', round2(partitions), { value: WALL_IN, unit: 'm' }));
  groups.push({ key: 'estGroupWalls', rows: walls });

  // ---- Шатыр ----
  const overhang = params.roofOverhang ?? 0;
  const roofPlan = polygonArea(offsetOutline(outline, overhang));
  const type = params.roofType ?? 'flat';
  const slope = type === 'flat' ? 1 : 1 / Math.cos(toRadians(params.roofPitch ?? DEFAULTS.roofPitch));
  const roofArea = round2(roofPlan * slope);
  const roofRows = [row('estRoofArea', 'm2', roofArea, { key: `roofType_${type}` })];
  const cover = params.roofTexture ?? 'none';
  // Черепица тек еңісті шатырға саналады; жазық шатырда жабын ауданымен беріледі.
  if (cover === 'tile' && type !== 'flat') roofRows.push(row('estTiles', 'pcs', round(roofArea * TILES_PER_M2 * WASTE)));
  else if (cover !== 'none') {
    roofRows.push(row('estRoofCover', 'm2', round2(roofArea * WASTE), { key: `roofTexture_${cover}` }));
  }
  roofRows.push(
    row('estRoofVolume', 'm3', round2(roofArea * (type === 'flat' ? FLAT_ROOF_THICKNESS : ROOF_THICKNESS))),
  );
  if (attic.chimney) roofRows.push(row('estChimney', 'pcs', 1));
  groups.push({ key: 'estGroupRoof', rows: roofRows });

  // ---- Парапет, күмбез, мұнара ----
  // Жазық шатырдың жиегіндегі қабырға, мешіттің күмбезі мен мұнарасы бөлек есептеледі.
  const crown = [];
  if (hasParapet(params.building) && params.roofType === 'flat') {
    const edge = outlineAt(house.plan, house.floors); // парапет ең жоғарғы қабаттың шатырында
    const parapet = perimeter(edge) * PARAPET_THICKNESS * PARAPET_HEIGHT;
    crown.push(row('estParapet', 'm3', round2(parapet), { value: round2(perimeter(edge)), unit: 'm' }));
  }
  if (hasDome(params.building)) {
    const { dome, minaret } = domeParts(params, house.base + house.size.height);
    const wall = 0.4; // барабан мен мұнараның қабырғасының қалыңдығы (іші қуыс)
    // Жарты шардың беті: 2πr².
    crown.push(row('estDome', 'm2', round2(2 * Math.PI * dome.radius ** 2), { value: round2(dome.radius * 2), unit: 'm' }));
    const outer = dome.radius * 1.06;
    const ring = Math.PI * (outer ** 2 - Math.max(0, outer - wall) ** 2);
    crown.push(row('estDrum', 'm3', round2(ring * dome.drum)));
    const shaft = minaret.size ** 2 - Math.max(0, minaret.size - 2 * wall) ** 2;
    crown.push(row('estMinaret', 'm3', round2(shaft * minaret.top), { value: round2(minaret.top + minaret.cap), unit: 'm' }));
  }
  if (crown.length) groups.push({ key: 'estGroupCrown', rows: crown });

  // ---- Бетон жұмыстары ----
  const concrete = [];
  // Цоколь — периметр бойындағы қабырға (ішкі жағы топырақпен толтырылады), сондықтан
  // бетонның көлемі қабырғаның жоспардағы ауданы × биіктігі.
  if (base > 0.005) concrete.push(row('estPlinth', 'm3', round2(wallPlan * base)));
  const slabArea = levels ? levels.reduce((sum, shape) => sum + polygonArea(shape), 0) : outerArea * house.floors;
  if (rooms) concrete.push(row('estSlabs', 'm3', round2(slabArea * FLOOR_SLAB)));
  if (extras.terrace) concrete.push(row('estTerrace', 'm2', round2(extras.terrace.area)));
  if (extras.garage) concrete.push(row('estGarageFloor', 'm2', round2(extras.garage.area)));
  if (concrete.length) groups.push({ key: 'estGroupConcrete', rows: concrete });

  // ---- Терезе, есік ----
  const windows = layout.openings.filter((opening) => opening.kind === 'window');
  const doors = layout.openings.filter((opening) => opening.kind !== 'window');
  const area = (list) => ({ value: round2(list.reduce((sum, item) => sum + item.width * item.height, 0)), unit: 'm2' });
  const openings = [
    row('estWindows', 'pcs', windows.length, area(windows)),
    row('estDoors', 'pcs', doors.length, area(doors)),
  ];
  if (attic.attic) openings.push(row('estAtticWindows', 'pcs', attic.attic.count, { key: `attic_${attic.attic.kind}` }));
  if (extras.garage) openings.push(row('estGate', 'pcs', 1, area([extras.garage.gate])));
  groups.push({ key: 'estGroupOpenings', rows: openings });

  // ---- Әрлеу ----
  if (rooms) {
    const net = rooms.netArea;
    groups.push({
      key: 'estGroupFinish',
      rows: [row('estFloorArea', 'm2', net), row('estCeilingArea', 'm2', net)],
    });
  }

  // ---- Телім ----
  if (site) {
    const fence = site.items.filter((piece) => piece.material === 'fence').length;
    const posts = site.items.filter((piece) => piece.material === 'post').length;
    const rows = [row('estPlot', 'm2', round2(site.area))];
    if (site.fence !== 'none') {
      rows.push(row('estFenceBoards', 'pcs', fence, { key: `fence_${site.fence}` }), row('estFencePosts', 'pcs', posts));
    }
    if (site.drive) {
      rows.push(row('estDrive', 'm2', round2((site.drive.x1 - site.drive.x0) * (site.drive.z1 - site.drive.z0))));
    }
    if (site.treeCount) rows.push(row('estTrees', 'pcs', site.treeCount));
    groups.push({ key: 'estGroupSite', rows });
  }

  return {
    groups,
    totals: {
      wallArea: round2(faceArea),
      wallVolume: round2(wallVolume),
      roofArea: round2(roofArea),
      netArea: rooms?.netArea ?? 0,
    },
  };
}
