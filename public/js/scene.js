// 3D көрініс. Three.js арқылы үйді, цокольді, шатырды, терезе мен есікті, кіреберісті,
// террасаны, балконды, гаражды, өлшем сызықтарын, жердегі торды және адам мүсінін салады.
// Есептің бәрі house.js ішінде, бұл файл тек сызады.
// Фон мен сызықтардың түсі CSS айнымалыларынан алынады (ашық және қараңғы тақырып),
// қабырға, шатыр және цоколь түсін пайдаланушы таңдайды.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { texture } from './textures.js';
import { buildParts, buildPlan, buildTotal, progress } from './build.js';
import {
  PARAPET_HEIGHT,
  PARAPET_THICKNESS,
  domeParts,
  hasDome,
  hasGate,
  hasParapet,
} from './buildings.js';
import {
  FIGURE_HEIGHT,
  buildHouse,
  dimensionLines,
  dimensionOffset,
  figureSpotPlan,
  gridLines,
  layoutAttic,
  layoutExtras,
  layoutOpenings,
  layoutRooms,
  layoutSite,
  nextSide,
  offsetOutline,
  outlineAt,
  partsAt,
  regionOutlines,
  sunDirection,
  sectionPlane,
  sizeMatches,
} from './house.js';

// Дайын көріністер: азимут (алдыңғы қабырғадан оңға қарай) және камераның көкжиектен биіктігі, градуспен.
const VIEWS = {
  '3d': { azimuth: 36, elevation: 24 },
  front: { azimuth: 0, elevation: 4 },
  side: { azimuth: 90, elevation: 4 },
  top: { azimuth: 0, elevation: 89.5 },
};
const VIEW_DURATION = 700; // көріністер арасындағы ауысу, миллисекунд
// Пернетақтада бір басқанда бұрылатын бұрыш.
const KEY_TURN = THREE.MathUtils.degToRad(15);
const KEY_TILT = THREE.MathUtils.degToRad(6);
// 360° айналу жылдамдығы: 4 болса, бір толық айналым шамамен 15 секунд.
const AUTO_ROTATE_SPEED = 4;
// Модель өлшемі мен енгізілген санның рұқсат етілген айырмасы: жарты миллиметр.
const MATCH_TOLERANCE = 0.0005;

function readColors(element) {
  const style = getComputedStyle(element);
  const color = (name) => new THREE.Color(style.getPropertyValue(name).trim() || '#808080');
  return {
    sheet: color('--sheet'),
    edge: color('--edge'),
    gridMinor: color('--grid-minor'),
    gridMajor: color('--grid-major'),
    dim: color('--accent'),
    figure: color('--figure'),
    shadowOpacity: Number.parseFloat(style.getPropertyValue('--shadow-opacity')) || 0.16,
  };
}

// [x1, y1, z1, x2, y2, z2, ...] тізімінен кесінділер жасайды.
function segments(points, material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, material);
}

// Топтағы геометрияларды жадтан босатып, топты тазалайды.
function clearGroup(group) {
  group.traverse((object) => object.geometry?.dispose());
  group.clear();
}

// Тұтас дене: бет (көлеңке түсіреді) және оның жиек сызықтары. name — 3D файлдағы аты.
// Текстура беттің нақты өлшеміне сай түсуі үшін әр нүктенің UV координатасы әлем өлшемімен
// (метрмен) есептеледі: беттің қай жаққа қарағанына қарай екі осі алынады.
// Осылайша кірпіш қабырғада да, шатырда да бірдей өлшемде болады.
function worldUV(geometry) {
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))];
    const [u, v] = ny >= nx && ny >= nz ? [x, z] : nx >= nz ? [z, y] : [x, y];
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

function solid(geometry, material, edgeMaterial, name) {
  worldUV(geometry);
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh, new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial));
  return group;
}

// Көлденең қимадан (profile) созылған дене. axis = 'x' болса, жота X осі бойымен жатады.
function extruded(profile, from, to, axis) {
  const shape = new THREE.Shape(profile.map(([s, y]) => new THREE.Vector2(s, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false });
  geometry.translate(0, 0, from);
  if (axis === 'x') geometry.rotateY(Math.PI / 2);
  return geometry;
}

// Жоспардың сыртқы сызығынан (outline) тік көтерілген дене: бір қабат немесе жазық шатыр.
// hole берілсе, іші қуыс болады: қабырғаның қалыңдығы ғана қалады (бөлмелер көрінуі үшін).
function prism(outline, bottom, height, hole = null) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  if (hole) shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z)).reverse()));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, bottom, 0);
  return geometry;
}

// Бір блоктың шатыры (блок координат басында).
function blockRoofSolids(roof, materials) {
  if (roof.type === 'flat') {
    const slab = solid(new THREE.BoxGeometry(...roof.slab.size), materials.roof, materials.edge, 'roof');
    slab.position.fromArray(roof.slab.position);
    return [slab];
  }
  if (roof.type === 'gable') {
    const { slab, attic, axis } = roof;
    return [
      solid(extruded(slab.profile, slab.from, slab.to, axis), materials.roof, materials.edge, 'roof'),
      // Шатыр астындағы үшбұрышты қабырға (аттик) қабырға түсімен боялады.
      solid(extruded(attic.profile, attic.from, attic.to, axis), materials.walls, materials.edge, 'attic'),
    ];
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(roof.positions, 3));
  geometry.computeVertexNormals();
  return [solid(geometry, materials.roof, materials.edge, 'roof')];
}

// Бірнеше бөліктің ортақ төрт еңісті шатыры (roof.js mergedHips): блоктар бір денеге біріктіріледі,
// жиек сызықтары тек шатырдың нақты қырларында (блоктардың бір-біріне кірген жерінде сызық жоқ).
function hipsSolid(part, materials) {
  const positions = [];
  for (const { roof, center: [cx, cz] } of part.blocks) {
    for (let i = 0; i < roof.positions.length; i += 3) {
      positions.push(roof.positions[i] + cx, roof.positions[i + 1], roof.positions[i + 2] + cz);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  worldUV(geometry);
  const mesh = new THREE.Mesh(geometry, materials.roof);
  mesh.name = 'roof';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const edges = new THREE.BufferGeometry();
  edges.setAttribute('position', new THREE.Float32BufferAttribute(part.lines.flat(), 3));
  const group = new THREE.Group();
  group.add(mesh, new THREE.LineSegments(edges, materials.edge));
  return group;
}

// Бүкіл үйдің шатыры: жазық тақта немесе әр блоктың шатыры өз орнына жылжытылған.
// Жалғанған аласа бөліктің шатыры өз қабатының үстінде тұрады (userData.level: қабаттарды ажыратқанда).
function roofSolids(roofs, materials) {
  return roofs.parts.flatMap((part) => {
    if (part.kind === 'hips') {
      const merged = hipsSolid(part, materials);
      if (part.level) merged.userData.level = part.level + 1;
      return [merged];
    }
    const solids =
      part.kind === 'slab'
        ? [solid(prism(part.outline, part.bottom, part.thickness), materials.roof, materials.edge, 'roof')]
        : blockRoofSolids(part.roof, materials);
    for (const item of solids) {
      if (part.center) {
        item.position.x += part.center[0];
        item.position.z += part.center[1];
      }
      if (part.level) item.userData.level = part.level + 1;
    }
    return solids;
  });
}

// Жапсарлас бөлік (кіреберіс, терраса, балкон). Бөлшектер қабырғаның жергілікті жүйесінде берілген:
// x — қабырға бойымен, z — қабырғадан сыртқа. Топ қабырға бөлігінің ортасына қойылып, бұрылады.
function extraSolids(item, materials) {
  const group = new THREE.Group();
  group.name = item.id;
  group.position.set(item.frame.origin[0], 0, item.frame.origin[1]);
  group.rotation.y = Math.atan2(item.frame.normal[0], item.frame.normal[1]);
  for (const piece of item.pieces) {
    const geometry =
      piece.kind === 'box'
        ? new THREE.BoxGeometry(...piece.size).translate(...piece.center)
        : extruded(piece.profile.map(([z, y]) => [-z, y]), piece.from, piece.to, 'x');
    const part = solid(geometry, materials.extras[piece.material], materials.edge, `${item.id}-${piece.material}`);
    if (piece.material === 'glass') part.children[0].castShadow = false; // мөлдір әйнек көлеңке түсірмейді
    group.add(part);
  }
  return group;
}

// Шатырдағы бөлшек (мансарда терезесі, мұржа): үйдің координатасында, керек болса X осі бойынша еңкейген.
function atticSolids(items, materials) {
  return items.map((piece) => {
    const part = solid(new THREE.BoxGeometry(...piece.size), materials.attic[piece.material], materials.edge, piece.material);
    part.position.fromArray(piece.position);
    if (piece.tilt) part.rotation.x = piece.tilt;
    return part;
  });
}

// Кесу жазықтығы жоқ кездегі орны: үйден әлдеқайда жоғары, ештеңені кеспейді.
const SECTION_OFF = 1e6;

// Жер телімі: қоршау, жол, ағаштар. Қоршаудың тақтайлары жүздеп болғандықтан, бір материалдың
// бөлшектері бір денеге біріктіріледі (әйтпесе көрініс баяулайды). Қыры сызылмайды.
function siteSolids(items, materials) {
  const group = new THREE.Group();
  group.name = 'site';
  const boxes = new Map(); // материал → геометриялар
  for (const piece of items) {
    if (piece.kind === 'tree') {
      group.add(treeSolid(piece, materials));
      continue;
    }
    const geometry = new THREE.BoxGeometry(...piece.size).translate(...piece.position);
    if (!boxes.has(piece.material)) boxes.set(piece.material, []);
    boxes.get(piece.material).push(geometry);
  }
  for (const [material, list] of boxes) {
    const merged = worldUV(mergeGeometries(list));
    const mesh = new THREE.Mesh(merged, materials.site[material]);
    mesh.name = material;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    for (const geometry of list) geometry.dispose();
  }
  return group;
}

// Ағаш: діңі — конус тәрізді цилиндр, басы — сопақша шар.
function treeSolid(tree, materials) {
  const group = new THREE.Group();
  const [x, , z] = tree.position;
  const trunkHeight = tree.height - tree.crown * 1.1;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(tree.trunk * 0.7, tree.trunk, trunkHeight, 8),
    materials.site.trunk,
  );
  trunk.position.set(x, trunkHeight / 2, z);
  const crown = new THREE.Mesh(new THREE.SphereGeometry(tree.crown, 12, 10), materials.site.crown);
  crown.scale.set(1, 1.25, 1);
  crown.position.set(x, trunkHeight + tree.crown * 0.9, z);
  for (const part of [trunk, crown]) {
    part.castShadow = true;
    part.receiveShadow = true;
    group.add(part);
  }
  return group;
}

// Масштабқа арналған адам мүсіні: дене (капсула) мен бас (шар), жалпы бойы FIGURE_HEIGHT.
function makeFigure(material) {
  const bodyRadius = 0.18;
  const bodyTop = 1.47;
  const headRadius = 0.12;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(bodyRadius, bodyTop - 2 * bodyRadius, 6, 16),
    material,
  );
  body.position.y = bodyTop / 2;
  const head = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 20, 14), material);
  head.position.y = FIGURE_HEIGHT - headRadius;

  const figure = new THREE.Group();
  for (const mesh of [body, head]) {
    mesh.castShadow = true;
    figure.add(mesh);
  }
  return figure;
}

const easeInOut = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

// onInteract — пайдаланушы көріністі тышқанмен не саусақпен қозғай бастағанда шақырылады.
export function createScene(container, { onInteract, onRoom, onPlanWall, onPlanPick, onPlanSwap } = {}) {
  // Браузерде WebGL болмаса, осы жол қате береді. app.js оны ұстап, хабар көрсетеді.
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.localClippingEnabled = true; // үйді «кесіп» ішін көру үшін
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.append(renderer.domElement);

  // Өлшем жазулары кәдімгі HTML элементтері: анық көрінеді, қаріпті CSS-тен алады.
  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'labels';
  container.append(labelRenderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 1000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = THREE.MathUtils.degToRad(86); // камера жердің астына түспейді
  controls.autoRotateSpeed = AUTO_ROTATE_SPEED;

  // Қабырға жиегінің сызығы бетпен араласып кетпеуі үшін беттер сәл артқа ығысады (polygonOffset).
  const surface = { roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
  const colors = readColors(container);
  const materials = {
    walls: new THREE.MeshStandardMaterial({ ...surface, color: 0xffffff }),
    roof: new THREE.MeshStandardMaterial({ ...surface, color: 0x555555 }),
    plinth: new THREE.MeshStandardMaterial({ ...surface, color: 0x8d9094 }),
    deck: new THREE.MeshStandardMaterial({ ...surface, color: 0xa47c58 }),
    post: new THREE.MeshStandardMaterial({ ...surface, color: 0x8a6446 }),
    gate: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.5, metalness: 0.35 }),
    chimney: new THREE.MeshStandardMaterial({ ...surface, color: 0x8a5a4a }),
    slab: new THREE.MeshStandardMaterial({ ...surface, color: 0xd9d6cf }),
    lawn: new THREE.MeshStandardMaterial({ color: 0x7c9159, roughness: 1 }),
    drive: new THREE.MeshStandardMaterial({ color: 0x8c8c88, roughness: 0.95 }),
    fence: new THREE.MeshStandardMaterial({ ...surface, color: 0xbba077 }),
    fencePost: new THREE.MeshStandardMaterial({ ...surface, color: 0x8d7450 }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.95 }),
    crown: new THREE.MeshStandardMaterial({ color: 0x5f7f4a, roughness: 0.95 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x2f3337, roughness: 0.45, metalness: 0.4 }),
    railGlass: new THREE.MeshStandardMaterial({
      color: 0xb9d3de,
      roughness: 0.1,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
    glass: new THREE.MeshStandardMaterial({ color: 0x46606f, roughness: 0.25, metalness: 0.1 }),
    door: new THREE.MeshStandardMaterial({ color: 0x5a3d2b, roughness: 0.6 }),
    edge: new THREE.LineBasicMaterial({ color: colors.edge }),
    gridMinor: new THREE.LineBasicMaterial({ color: colors.gridMinor }),
    gridMajor: new THREE.LineBasicMaterial({ color: colors.gridMajor }),
    dim: new THREE.LineBasicMaterial({ color: colors.dim }),
    figure: new THREE.MeshStandardMaterial({ color: colors.figure, roughness: 0.85 }),
    ground: new THREE.ShadowMaterial({ opacity: colors.shadowOpacity }),
  };
  // extras.js-тегі материал аттары → осы материалдар.
  materials.extras = {
    plinth: materials.plinth,
    deck: materials.deck,
    post: materials.post,
    roof: materials.roof,
    walls: materials.walls,
    rail: materials.rail,
    glass: materials.railGlass,
    gate: materials.gate,
  };
  // Үйді кесетін жазықтық. Кесу жоқ кезде ол үйден әлдеқайда жоғары тұрады, яғни ештеңені кеспейді.
  // Жазықтықтың саны өзгермейтіндіктен, материалдарды қайта құрастырудың қажеті жоқ.
  const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), SECTION_OFF);
  // Үйдің материалдары ғана кесіледі: жер, тор, өлшем сызықтары мен адам мүсіні толық қалады.
  const clipped = [
    materials.walls,
    materials.roof,
    materials.plinth,
    materials.deck,
    materials.post,
    materials.gate,
    materials.chimney,
    materials.rail,
    materials.railGlass,
    materials.glass,
    materials.door,
    materials.slab,
    materials.edge,
  ];
  for (const material of clipped) {
    material.clippingPlanes = [clip];
    material.clipShadows = true; // көлеңке де кесілген үйге сай болады
  }
  // Кесілген жерден үйдің іші көрінуі үшін қабырғалардың ішкі беті де салынады.
  const solidSides = clipped.filter((material) => material.isMeshStandardMaterial && !material.transparent);

  // Материал текстурасы: textures.js canvas-пен салады, мұнда ол Three.js текстурасына айналады.
  // Текстураның қадамы метрмен берілген, UV де метрмен есептелген: repeat = 1 / өлшемі.
  const textureCache = new Map();
  function textureOf(kind) {
    if (kind === 'none' || !kind) return null;
    if (!textureCache.has(kind)) {
      const made = texture(kind);
      if (!made) return null;
      const map = new THREE.CanvasTexture(made.canvas);
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(1 / made.size, 1 / made.size);
      map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      map.colorSpace = THREE.SRGBColorSpace;
      textureCache.set(kind, map);
    }
    return textureCache.get(kind);
  }

  // Материалға текстура қояды (немесе алып тастайды). Сол текстура бедер ретінде де қолданылады.
  function applyTexture(material, kind, bump) {
    const map = textureOf(kind);
    if (material.map === map) return;
    material.map = map;
    material.bumpMap = map;
    material.bumpScale = map ? bump : 0;
    material.needsUpdate = true;
  }

  // site.js-тегі материал аттары.
  materials.site = {
    fence: materials.fence,
    post: materials.fencePost,
    drive: materials.drive,
    trunk: materials.trunk,
    crown: materials.crown,
  };

  // attic.js-тегі материал аттары.
  materials.attic = {
    walls: materials.walls,
    roof: materials.roof,
    window: materials.glass,
    chimney: materials.chimney,
  };

  scene.background = colors.sheet.clone();
  scene.fog = new THREE.Fog(colors.sheet.clone(), 40, 160);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa19d, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // Жер: өзі көрінбейді, тек үйдің көлеңкесін көрсетеді.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), materials.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.002;
  ground.receiveShadow = true;

  const gridGroup = new THREE.Group();
  const plinthGroup = new THREE.Group(); // цоколь
  const wallsGroup = new THREE.Group();
  const roofGroup = new THREE.Group();
  const openingsGroup = new THREE.Group(); // терезелер мен есік: өлшем тексерісіне кірмейді
  const extrasGroup = new THREE.Group(); // кіреберіс, терраса, балкон, гараж: өлшем тексерісіне кірмейді
  const atticGroup = new THREE.Group(); // мансарда терезелері мен мұржа
  const crownGroup = new THREE.Group(); // парапет, күмбез, мұнара: өлшем тексерісіне кірмейді
  const siteGroup = new THREE.Group(); // жер телімі: қоршау, жол, ағаштар
  // Шөп: телімнің ауданы. Көлеңке түседі, бірақ өзі көлеңке түсірмейді.
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), materials.lawn);
  lawn.rotation.x = -Math.PI / 2;
  lawn.receiveShadow = true;
  lawn.visible = false;
  const dimGroup = new THREE.Group();
  const figure = makeFigure(materials.figure);
  // Жоспар режимінде таңдалған бөлменің еденіндегі кобальт белгі.
  materials.planMark = new THREE.MeshBasicMaterial({ color: colors.dim, transparent: true, opacity: 0.35, depthWrite: false });
  const planMark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), materials.planMark);
  planMark.rotation.x = -Math.PI / 2;
  planMark.visible = false;
  scene.add(planMark);
  scene.add(ground, lawn, siteGroup, gridGroup, plinthGroup, wallsGroup, roofGroup, openingsGroup, extrasGroup, atticGroup, crownGroup, dimGroup, figure);

  // Өлшем жазулары: қажет болғанда жасалады (Г, Т, П пішінде олар көбірек).
  const labels = new Map(); // id → CSS2DObject
  const values = new Map(); // id → өлшемнің мәні, метр
  const present = new Set(); // осы үйде көрінетін жазулар
  let format = (value) => value.toFixed(2);
  function labelFor(id) {
    if (!labels.has(id)) {
      const element = document.createElement('div');
      element.className = 'dim-label';
      const object = new CSS2DObject(element);
      scene.add(object);
      labels.set(id, object);
    }
    return labels.get(id);
  }

  // Бөлме жазулары (аты және ауданы): тек жоспар кесіндісінде көрінеді.
  const roomLabels = [];
  let roomsPlan = null; // соңғы құрылған ішкі жоспар
  let roomText = () => ''; // бөлменің жазуы: app.js тілге қарай береді

  let size = null; // негізгі блок: ұзындық, ен, қабырға биіктігі
  let extent = null; // бүкіл үйдің габариті
  let outline = null; // жоспардың сыртқы сызығы
  let center = [0, 0]; // жоспардың ортасы [x, z]
  let top = 0; // шатырмен бірге жалпы биіктік
  let base = 0; // цоколь биіктігі
  let levels = 1; // қабат саны
  let levelHeight = 3; // бір қабаттың биіктігі
  let play = null; // құрылыс анимациясы: { steps, items, started, total }
  let doorSpot = [0, 0]; // есіктің жоспардағы орны (ішке кіретін жер)
  let planBounds = null; // жоспардың шекарасы (ішінен жүргенде одан шықпау үшін)
  let overhang = 0;
  let clear = {}; // жапсарлас бөліктер үйдің шекарасынан әр жаққа қанша шығады
  let section = null; // үйді кесу жазықтығы (кесу жоқ болса, null)
  let planMode = null; // жоспар терезесі ашық: { level, selected } — сол қабат үстінен кесіліп көрінеді
  let lastParams = null; // соңғы салынған параметрлер мен үй (жоспар режимі ауысқанда кесуді қайта қою үшін)
  let lastHouse = null;
  let sunAt = { direction: [-0.4, 0.8, 0.45], up: true }; // күннің бағыты (қала, ай, сағат бойынша)
  let sideX = 1;
  let sideZ = 1;
  let framed = false;
  let tween = null; // көріністер арасындағы ауысу
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const reach = () => dimensionOffset(extent) + Math.max(overhang, ...Object.values(clear));
  const target = () => new THREE.Vector3(center[0], planMode ? planCut() : top * 0.4, center[1]);

  function rebuildGrid(bounds) {
    clearGroup(gridGroup);
    const { minor, major, bounds: grid } = gridLines(bounds, reach());
    gridGroup.add(segments(minor, materials.gridMinor), segments(major, materials.gridMajor));
    const span = Math.max(grid.x1 - grid.x0, grid.z1 - grid.z0) * 3;
    ground.scale.set(span, span, 1);
    ground.position.set(center[0], -0.002, center[1]);
  }

  function rebuildDimensions() {
    clearGroup(dimGroup);
    const dims = dimensionLines(size, sideX, sideZ, { overhang, base, top, outline, clear });
    dimGroup.add(segments(dims.segments, materials.dim));
    present.clear();
    for (const label of dims.labels) {
      const object = labelFor(label.id);
      object.position.fromArray(label.position);
      object.element.textContent = format(label.value);
      values.set(label.id, label.value);
      present.add(label.id);
    }
  }

  // Бөлме жазулары: кесу жазықтығы «жоспар» болғанда, сол қабаттың бөлмелерінің ортасында тұрады.
  function rebuildRoomLabels() {
    // Кесу қай қабаттан өтті: еденінің биіктігі кесуден төмен соңғы қабат.
    const floor =
      section?.kind === 'plan' && roomsPlan
        ? roomsPlan.floors.filter((item) => section.value >= item.floor + 0.05).pop()
        : null;
    const rooms = floor?.rooms ?? [];
    while (roomLabels.length < rooms.length) {
      const element = document.createElement('div');
      element.className = 'room-label';
      const object = new CSS2DObject(element);
      scene.add(object);
      roomLabels.push(object);
    }
    roomLabels.forEach((object, i) => {
      const room = rooms[i];
      object.visible = Boolean(room);
      if (!room) return;
      object.position.set(room.center[0], section.value - 0.05, room.center[1]);
      object.element.textContent = roomText(room);
    });
  }

  // Үстінен қарағанда тік өлшем сызықтары нүктеге айналады, сондықтан олардың жазуы жасырылады.
  const look = new THREE.Vector3();
  function updateLabelVisibility() {
    look.subVectors(camera.position, controls.target);
    const steep = look.y / look.length() > Math.cos(THREE.MathUtils.degToRad(20));
    for (const [id, object] of labels) {
      const vertical = id === 'height' || id === 'roof' || id === 'plinth';
      object.visible = present.has(id) && !(vertical && steep);
    }
  }

  // Үй толық көрінетін қашықтық.
  function fit() {
    const margin = reach() * 2;
    const radius = 0.5 * Math.hypot(extent.length + 2 * margin, extent.width + 2 * margin, top);
    const vertical = THREE.MathUtils.degToRad(camera.fov);
    const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * camera.aspect);
    const distance = (radius / Math.sin(Math.min(vertical, horizontal) / 2)) * 0.92;
    return { radius, distance };
  }

  function applyLimits({ radius, distance }) {
    camera.near = Math.max(0.05, distance / 200);
    camera.far = distance * 20;
    camera.updateProjectionMatrix();
    controls.minDistance = radius * 0.5;
    controls.maxDistance = distance * 4;
    scene.fog.near = distance * 1.3;
    scene.fog.far = distance * 4;
  }

  // Дайын көріністің бағыты (үйдің ортасынан камераға қарай, ұзындығы 1).
  function viewDirection(name) {
    const view = VIEWS[name] ?? VIEWS['3d'];
    return new THREE.Vector3().setFromSphericalCoords(
      1,
      THREE.MathUtils.degToRad(90 - view.elevation),
      THREE.MathUtils.degToRad(view.azimuth),
    );
  }

  // Камераны үй толық көрінетін қашықтыққа қояды.
  // direction берілмесе, пайдаланушы таңдаған көру бұрышы сақталады.
  function frame(direction) {
    const limits = fit();
    const dir = direction ?? new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
    controls.target.copy(target());
    camera.position.copy(controls.target).addScaledVector(dir, limits.distance);
    applyLimits(limits);
    controls.update();
  }

  // Дайын көрініске ауысу: «3d», «front», «side», «top». Камера үйді айнала жүзіп барады.
  // distance берілсе, камера сол қашықтыққа барады (жоспар режимі).
  function setView(name, distance = null) {
    if (!size) return;
    controls.autoRotate = false;
    const limits = fit();
    applyLimits(limits);
    const to = new THREE.Spherical().setFromVector3(viewDirection(name).multiplyScalar(distance ?? limits.distance));
    if (reducedMotion.matches) {
      tween = null;
      controls.target.copy(target());
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(to));
      controls.update();
      return;
    }
    const from = new THREE.Spherical().setFromVector3(
      new THREE.Vector3().subVectors(camera.position, controls.target),
    );
    // Ең қысқа жолмен бұрылу: бұрыш айырмасы −180°…180° аралығында.
    const turn = Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta));
    tween = {
      start: performance.now(),
      from,
      to,
      turn,
      fromTarget: controls.target.clone(),
      toTarget: target(),
    };
  }

  function stepTween(now) {
    if (!tween) return;
    const progress = Math.min(1, (now - tween.start) / VIEW_DURATION);
    const k = easeInOut(progress);
    const position = new THREE.Spherical(
      THREE.MathUtils.lerp(tween.from.radius, tween.to.radius, k),
      THREE.MathUtils.lerp(tween.from.phi, tween.to.phi, k),
      tween.from.theta + tween.turn * k,
    );
    controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(position));
    if (progress === 1) tween = null;
  }

  controls.addEventListener('start', () => {
    tween = null;
    onInteract?.();
  });

  // Күн алдыңғы сол жақтан, жоғарыдан түседі. Көлеңке аймағы үйдің өлшеміне сай.
  // Күн: бағыты қала, ай және сағат бойынша есептеледі. Күн батқанда жарық сөнеді де,
  // көлеңке жоғалады. Күн аласа тұрғанда көлеңке ұзарады, сондықтан көлеңке аймағы кеңейеді.
  function placeSun() {
    const span = Math.max(extent.length, extent.width, top) + reach() * 4;
    const [dx, dy, dz] = sunAt.direction;
    sun.position.set(center[0] + dx * span * 2, Math.max(dy, 0.05) * span * 2, center[1] + dz * span * 2);
    sun.target.position.set(center[0], 0, center[1]);
    sun.intensity = sunAt.up ? 2 : 0;
    materials.ground.opacity = sunAt.up ? colors.shadowOpacity : 0;
    const stretch = THREE.MathUtils.clamp(1 / Math.max(dy, 0.08), 1, 3);
    const shadowCamera = sun.shadow.camera;
    shadowCamera.left = -span * stretch;
    shadowCamera.right = span * stretch;
    shadowCamera.top = span * stretch;
    shadowCamera.bottom = -span * stretch;
    shadowCamera.near = 0.1;
    shadowCamera.far = span * 8;
    shadowCamera.updateProjectionMatrix();
  }

  // Өлшем жазуларының пішімі (тіл ауысқанда өзгереді): мәні метрмен → мәтін.
  function setFormat(nextFormat) {
    format = nextFormat;
    for (const id of present) labels.get(id).element.textContent = format(values.get(id));
  }

  // Бөлме жазуының мәтіні (аты мен ауданы): app.js тілге қарай береді.
  function setRoomText(next) {
    roomText = next;
    rebuildRoomLabels();
  }

  // Параметрлерден үйді қайта салады және модельдің нақты өлшемін қайтарады.
  function update(params, nextFormat) {
    stopBuild();
    if (nextFormat) format = nextFormat;
    const house = buildHouse(params);
    size = house.size;
    extent = house.extent;
    top = house.top;
    base = house.base;
    levels = house.floors;
    levelHeight = house.floorHeight;
    lastParams = params;
    lastHouse = house;
    if (planMode) planMode.level = Math.min(planMode.level, house.floors);
    section = planMode ? planSection() : sectionPlane(params, house);
    applySection();
    sunAt = sunDirection(params);
    outline = house.plan.outline;
    const { bounds } = house.plan;
    planBounds = bounds;
    center = [(bounds.x0 + bounds.x1) / 2, (bounds.z0 + bounds.z1) / 2];
    overhang = params.roofOverhang ?? 0;
    materials.walls.color.set(params.wallColor);
    materials.roof.color.set(params.roofColor);
    materials.plinth.color.set(params.plinthColor);
    applyTexture(materials.walls, params.wallTexture, 0.02);
    applyTexture(materials.roof, params.roofTexture, 0.03);
    applyTexture(materials.plinth, params.wallTexture === 'none' ? 'none' : 'stone', 0.02);

    levels = house.floors;
    levelHeight = house.floorHeight;
    const layout = layoutOpenings(params, house);

    // Цоколь: бірінші қабаттың сыртқы сызығы бойымен жерден еденге дейін.
    // Үйге бөлік жалғанса, әр қабаттың өз сызығы бар (жоғарыдағы бөліктің астында цоколь болмайды).
    const outlineOf = (level) => outlineAt(house.plan, level);
    clearGroup(plinthGroup);
    if (base > 0.001) plinthGroup.add(solid(prism(outlineOf(1), 0, base), materials.plinth, materials.edge, 'plinth'));

    // Қабырғалар: әр қабат өз сыртқы сызығынан көтерілген дене (цокольдің үстінде).
    // Бөлмелер қосылса, қабырға қуыс болады, қабаттың үстіне аражабын, ішіне аралық қабырғалар салынады.
    roomsPlan = layoutRooms(params, house, layout);
    clearGroup(wallsGroup);
    for (let level = 0; level < house.floors; level += 1) {
      const name = `floor-${level + 1}`;
      const bottom = base + level * house.floorHeight;
      const shape = outlineOf(level + 1);
      const inner = roomsPlan ? offsetOutline(shape, -roomsPlan.thickness) : null;
      wallsGroup.add(solid(prism(shape, bottom, house.floorHeight, inner), materials.walls, materials.edge, name));
    }
    for (const floor of roomsPlan?.floors ?? []) {
      wallsGroup.add(solid(prism(outlineOf(floor.level), floor.ceiling, roomsPlan.slab), materials.slab, materials.edge, 'slab'));
      // Астында қабат жоқ жерде (асылып тұрған бөлік) еден тақтасы.
      if (house.plan.levels && floor.level > 1) {
        const below = partsAt(house.plan, floor.level - 1);
        for (const shape of regionOutlines(partsAt(house.plan, floor.level), below)) {
          wallsGroup.add(solid(prism(shape, floor.floor - roomsPlan.slab, roomsPlan.slab), materials.slab, materials.edge, 'slab'));
        }
      }
      for (const wall of floor.walls) {
        const box = new THREE.BoxGeometry(wall.x1 - wall.x0, floor.ceiling - floor.floor, wall.z1 - wall.z0);
        const part = solid(box, materials.walls, materials.edge, 'partition');
        part.position.set((wall.x0 + wall.x1) / 2, (floor.floor + floor.ceiling) / 2, (wall.z0 + wall.z1) / 2);
        wallsGroup.add(part);
      }
    }
    clearGroup(roofGroup);
    // Бос тізіммен шақырмаймыз: three.js оны қате деп санайды.
    const roofs = roofSolids(house.roofs, materials);
    if (roofs.length) roofGroup.add(...roofs);

    clearGroup(openingsGroup);
    for (const opening of layout.openings) {
      // Қойма мен гаражда есіктің орнына металл қақпа тұрады.
      const doorMaterial = hasGate(params.building) ? materials.gate : materials.door;
      const material = opening.kind === 'door' ? doorMaterial : materials.glass;
      const names = { door: 'door', balconyDoor: 'balcony-door' };
      const name = names[opening.kind] ?? `window-${opening.wall}-${opening.floor}`;
      const panel = solid(new THREE.BoxGeometry(...opening.size), material, materials.edge, name);
      panel.position.fromArray(opening.center);
      panel.userData.level = opening.floor ?? 1;
      openingsGroup.add(panel);
    }

    doorSpot = layout.door
      ? [layout.door.center[0], layout.door.center[2]]
      : [center[0], house.plan.bounds.z1 - 1];
    const extras = layoutExtras(params, house, layout);
    clear = extras.clear;
    clearGroup(extrasGroup);
    for (const item of extras.items) extrasGroup.add(extraSolids(item, materials));

    clearGroup(atticGroup);
    const atticItems = atticSolids(layoutAttic(params, house).items, materials);
    if (atticItems.length) atticGroup.add(...atticItems);

    // Парапет, күмбез бен мұнара. Бөлек топта: ғимараттың өлшемін тексеруге кірмейді.
    clearGroup(crownGroup);
    if (hasParapet(params.building) && params.roofType === 'flat') {
      const edge = outlineOf(house.floors);
      const ring = prism(edge, top, PARAPET_HEIGHT, offsetOutline(edge, -PARAPET_THICKNESS));
      crownGroup.add(solid(ring, materials.walls, materials.edge, 'parapet'));
    }
    if (hasDome(params.building)) {
      const { dome, minaret } = domeParts(params, top);
      const [cx, cz] = center;

      // Күмбез астындағы цилиндр (барабан).
      const drum = solid(
        new THREE.CylinderGeometry(dome.radius * 1.06, dome.radius * 1.06, dome.drum, 28),
        materials.walls,
        materials.edge,
        'drum',
      );
      drum.position.set(cx, top + dome.drum / 2, cz);

      // Күмбездің өзі: жарты шар.
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(dome.radius, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
        materials.roof,
      );
      cap.castShadow = true;
      cap.receiveShadow = true;
      cap.name = 'dome';
      const domeGroup = new THREE.Group();
      domeGroup.add(cap);
      domeGroup.position.set(cx, dome.bottom, cz);

      // Мұнара: ғимараттың алдыңғы сол бұрышында, ұшында конус.
      const { x0, z1 } = bounds;
      const mx = x0 - minaret.size;
      const mz = z1 + minaret.size;
      const shaft = solid(
        new THREE.BoxGeometry(minaret.size, minaret.top, minaret.size),
        materials.walls,
        materials.edge,
        'minaret',
      );
      shaft.position.set(mx, minaret.top / 2, mz);
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(minaret.size * 0.75, minaret.cap, 16),
        materials.roof,
      );
      spire.castShadow = true;
      spire.name = 'spire';
      const tower = new THREE.Group();
      tower.name = 'minaret';
      tower.add(shaft, spire);
      spire.position.set(mx, minaret.top + minaret.cap / 2, mz);

      crownGroup.add(drum, domeGroup, tower);
    }

    // Жер телімі: шөп, қоршау, жол, ағаштар.
    const site = layoutSite(params, house, layout, extras);
    clearGroup(siteGroup);
    lawn.visible = Boolean(site);
    gridGroup.visible = !site; // шөптің үстінде тор керек емес
    if (site) {
      lawn.scale.set(site.plot.length, site.plot.width, 1);
      lawn.position.set((site.plot.x0 + site.plot.x1) / 2, 0.001, (site.plot.z0 + site.plot.z1) / 2);
      siteGroup.add(siteSolids(site.items, materials));
    }

    // Тексеру: өлшемді салынған геометрияның өзінен аламыз (ажыратудан бұрын).
    wallsGroup.updateMatrixWorld(true);
    roofGroup.updateMatrixWorld(true);
    const walls = new THREE.Box3().setFromObject(wallsGroup);
    const roof = new THREE.Box3().setFromObject(roofGroup);
    const measured = {
      length: walls.max.x - walls.min.x,
      width: walls.max.z - walls.min.z,
      height: walls.max.y - walls.min.y,
      top: roof.max.y,
    };
    const matches = sizeMatches(measured, extent) && Math.abs(measured.top - top) <= MATCH_TOLERANCE;

    // Қабаттарды ажырату (0 болса, ештеңе өзгермейді). Өлшем алынып болған соң ғана.
    lifted = [];
    applyExplode(planMode ? 0 : params.explode ?? 0);

    const spot = figureSpotPlan(outlineOf(1), extras.footprints);
    figure.position.set(spot.x, 0, spot.z);
    rebuildGrid(bounds);
    rebuildDimensions();
    rebuildRoomLabels();
    placePlanMark();
    placeSun();
    // Жоспар режимінде камера орнында қалады: қабырғаны тартқан сайын алыстап кетпесін.
    if (!tween && !walk.on && !planMode) frame(framed ? null : viewDirection('3d'));
    framed = true;

    return { size: extent, top, measured, matches };
  }

  // ---- Ішінен жүру ----
  //
  // Камера үйдің ішіне кіреді: тінтуірмен (не саусақпен) қарайсың, пернелермен жүресің.
  // W/A/S/D немесе көрсеткілер — жүру, Q/E — төмен-жоғары, Shift — жылдамырақ.
  // Қабырғалар кедергі жасамайды: кез келген бөлмеге өте бересің.

  const EYE = 1.6; // көздің еденнен биіктігі
  const WALK_FOV = 75; // ішінде көру бұрышы кең болады (сыртта 32°)
  const WALK_SPEED = 3.2; // метр/секунд
  const walk = { on: false, yaw: 0, pitch: 0, keys: new Set(), time: 0 };
  const outsideFov = camera.fov;

  // Камераны қарап тұрған бағытына қарай бұрады.
  function aimWalk() {
    const direction = new THREE.Vector3(
      Math.sin(walk.yaw) * Math.cos(walk.pitch),
      Math.sin(walk.pitch),
      Math.cos(walk.yaw) * Math.cos(walk.pitch),
    );
    controls.target.copy(camera.position).add(direction);
    camera.lookAt(controls.target);
  }

  // Ішке кіреді немесе шығады.
  function setWalk(on) {
    if (on === walk.on) return walk.on;
    walk.on = Boolean(on);
    if (!walk.on) {
      walk.keys.clear();
      controls.enabled = true;
      camera.near = 0.1;
      camera.fov = outsideFov;
      camera.updateProjectionMatrix();
      dimGroup.visible = explodeAt === 0;
      figure.visible = explodeAt === 0;
      labelRenderer.domElement.style.opacity = explodeAt === 0 ? '' : '0';
      frame(viewDirection('3d'));
      return false;
    }
    tween = null;
    controls.enabled = false;
    controls.autoRotate = false;
    camera.near = 0.05;
    camera.fov = WALK_FOV;
    camera.updateProjectionMatrix();
    // Бірінші қабаттың ең үлкен бөлмесінің ортасынан бастаймыз: алдымыз ашық болады.
    // Бөлмелер салынбаған болса, есіктен сәл ішке кіріп тұрамыз.
    const [dx, dz] = doorSpot;
    const [cx, cz] = center;
    const rooms = roomsPlan?.floors?.[0]?.rooms ?? [];
    const biggest = rooms.length ? rooms.reduce((a, b) => (b.area > a.area ? b : a)) : null;
    if (biggest) {
      const [rx, rz] = biggest.center;
      camera.position.set(rx, base + EYE, rz);
      // Бөлменің ұзын жағына қарай қараймыз.
      const { x0, x1, z0, z1 } = biggest.rect;
      walk.yaw = x1 - x0 >= z1 - z0 ? (rx > cx ? -Math.PI / 2 : Math.PI / 2) : rz > cz ? Math.PI : 0;
    } else {
      const toCentre = Math.hypot(cx - dx, cz - dz) || 1;
      const step = Math.min(2, toCentre * 0.6);
      camera.position.set(dx + ((cx - dx) / toCentre) * step, base + EYE, dz + ((cz - dz) / toCentre) * step);
      walk.yaw = Math.atan2(cx - dx, cz - dz);
    }
    if (planBounds) {
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, planBounds.x0 + 0.5, planBounds.x1 - 0.5);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, planBounds.z0 + 0.5, planBounds.z1 - 0.5);
    }
    walk.pitch = 0;
    aimWalk();
    dimGroup.visible = false;
    figure.visible = false;
    labelRenderer.domElement.style.opacity = '0';
    walk.time = performance.now();
    container.focus?.();
    return true;
  }

  // Бір кадрдағы жүру.
  function stepWalk(now) {
    if (!walk.on) return;
    const delta = Math.min(0.1, (now - walk.time) / 1000);
    walk.time = now;
    if (!walk.keys.size) return;
    const fast = walk.keys.has('shift') ? 2.4 : 1;
    const distance = WALK_SPEED * delta * fast;
    const forward = new THREE.Vector3(Math.sin(walk.yaw), 0, Math.cos(walk.yaw));
    const right = new THREE.Vector3(forward.z, 0, -forward.x);
    const move = new THREE.Vector3();
    if (walk.keys.has('forward')) move.add(forward);
    if (walk.keys.has('back')) move.sub(forward);
    if (walk.keys.has('right')) move.add(right);
    if (walk.keys.has('left')) move.sub(right);
    if (walk.keys.has('up')) move.y += 1;
    if (walk.keys.has('down')) move.y -= 1;
    if (!move.lengthSq()) return;
    camera.position.addScaledVector(move.normalize(), distance);
    // Үйдің сыртына шығып кетпейміз: аралық қабырғалардан өте береміз (есіктер әлі салынбаған),
    // бірақ сыртқы қабырға шек болады.
    if (planBounds) {
      const edge = 0.5;
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, planBounds.x0 + edge, planBounds.x1 - edge);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, planBounds.z0 + edge, planBounds.z1 - edge);
    }
    camera.position.y = THREE.MathUtils.clamp(camera.position.y, base + 0.3, Math.max(base + 0.4, top - 0.4));
    aimWalk();
  }

  // Пернелердің аттары.
  const WALK_KEYS = {
    w: 'forward', W: 'forward', ArrowUp: 'forward',
    s: 'back', S: 'back', ArrowDown: 'back',
    a: 'left', A: 'left', ArrowLeft: 'left',
    d: 'right', D: 'right', ArrowRight: 'right',
    q: 'down', Q: 'down', e: 'up', E: 'up',
    ' ': 'up',
  };

  container.addEventListener('keyup', (event) => {
    if (!walk.on) return;
    const name = WALK_KEYS[event.key];
    if (name) walk.keys.delete(name);
    if (event.key === 'Shift') walk.keys.delete('shift');
  });

  // Қарау: тінтуірмен сүйреу. Сүйремей басса — бөлмеге кіру.
  let looking = null;
  let tap = null;
  renderer.domElement.addEventListener('pointerdown', (event) => {
    tap = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    if (!walk.on) return;
    looking = { id: event.pointerId, x: event.clientX, y: event.clientY };
    renderer.domElement.setPointerCapture(event.pointerId);
  });
  renderer.domElement.addEventListener('pointermove', (event) => {
    if (tap?.id === event.pointerId && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 4) tap.moved = true;
  });
  renderer.domElement.addEventListener('pointerup', (event) => {
    if (tap?.id !== event.pointerId) return;
    const quick = !tap.moved;
    tap = null;
    if (!quick) return;
    // Жоспар режимінде басылған бөлме таңдалады (қабырғаны тартып жатпаса).
    if (planMode) {
      if (planDrag) return;
      const room = roomAt(planPointAt(event));
      if (room) onPlanPick?.(room.part, room.path);
      return;
    }
    const found = pickRoom(event);
    if (found) {
      enterRoom(found.level, found.room);
      onRoom?.(found.room, found.level);
    }
  });
  renderer.domElement.addEventListener('pointermove', (event) => {
    if (!walk.on || looking?.id !== event.pointerId) return;
    const speed = 0.005;
    walk.yaw -= (event.clientX - looking.x) * speed;
    walk.pitch = THREE.MathUtils.clamp(walk.pitch - (event.clientY - looking.y) * speed, -1.2, 1.2);
    looking.x = event.clientX;
    looking.y = event.clientY;
    aimWalk();
  });
  const stopLook = (event) => {
    if (looking?.id === event.pointerId) looking = null;
  };
  renderer.domElement.addEventListener('pointerup', stopLook);
  renderer.domElement.addEventListener('pointercancel', stopLook);

  // ---- Бөлмені басу ----
  //
  // 3D көріністе бөлмені басқанда камера сол бөлменің ішіне кіреді.
  // Қай бөлме екенін табу үшін әр қабаттың еден деңгейіне сәуле түсіріледі.

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floorPlane = new THREE.Plane();
  const hitPoint = new THREE.Vector3();

  // Басылған жердегі бөлме: { level, room } немесе null.
  function pickRoom(event) {
    if (!roomsPlan?.floors?.length) return null;
    const box = renderer.domElement.getBoundingClientRect();
    ndc.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    let best = null;
    for (const floor of roomsPlan.floors) {
      // Ажыратылған болса, қабат көтерілген биіктікте тұр.
      const lift = (explodeAt / 100) * levelHeight * 1.6 * (floor.level - 1);
      floorPlane.set(new THREE.Vector3(0, 1, 0), -(floor.floor + lift));
      if (!ray.ray.intersectPlane(floorPlane, hitPoint)) continue;
      const distance = hitPoint.distanceTo(camera.position);
      for (const room of floor.rooms) {
        const { x0, x1, z0, z1 } = room.rect;
        if (hitPoint.x < x0 || hitPoint.x > x1 || hitPoint.z < z0 || hitPoint.z > z1) continue;
        if (!best || distance < best.distance) best = { level: floor.level, room, distance };
      }
    }
    return best;
  }

  // Бөлменің ішіне кіреді.
  function enterRoom(level, room) {
    if (!walk.on) setWalk(true);
    const [rx, rz] = room.center;
    const lift = (explodeAt / 100) * levelHeight * 1.6 * (level - 1);
    camera.position.set(rx, base + (level - 1) * levelHeight + lift + EYE, rz);
    const { x0, x1, z0, z1 } = room.rect;
    walk.yaw = x1 - x0 >= z1 - z0 ? (rx > center[0] ? -Math.PI / 2 : Math.PI / 2) : rz > center[1] ? Math.PI : 0;
    walk.pitch = 0;
    aimWalk();
  }

  // ---- Жоспар режимі: қабатты үстінен қарап, қабырғаны 3D-де тарту ----
  //
  // Жоспар терезесі ашық тұрғанда үй таңдалған қабаттың терезе тұсынан кесіледі де, камера үстінен
  // қарайды. Бөлмелер арасындағы қабырғаны тінтуірмен, қаламмен не саусақпен тартуға, бөлмені
  // басып таңдауға болады. Не өзгергені app.js-ке хабарланады (onPlanWall, onPlanPick).

  // Үй кесілетін биіктік: таңдалған қабаттың еденінен терезенің тұсына дейін.
  function planCut() {
    return base + (planMode.level - 1) * levelHeight + Math.min(1.2, levelHeight * 0.45);
  }

  function planSection() {
    return { kind: 'plan', axis: 'y', value: planCut() };
  }

  function placePlanMark() {
    // Бөлмені тартып жүргенде белгі апаратын жерде тұрады.
    const rect = planMode ? (roomGrab?.over?.rect ?? planMode.selected) : null;
    planMark.visible = Boolean(rect);
    if (!rect) return;
    planMark.scale.set(rect.x1 - rect.x0, rect.z1 - rect.z0, 1);
    planMark.position.set((rect.x0 + rect.x1) / 2, base + (planMode.level - 1) * levelHeight + 0.03, (rect.z0 + rect.z1) / 2);
  }

  let planDrag = null; // 3D-де тартылып жатқан қабырға: { part, path, axis, id }
  let roomGrab = null; // 3D-де тартылып жатқан бөлме: { part, path, id, x, y, moved, over }
  let planInset = { left: 0, bottom: 0 }; // жоспар терезесі жауып тұрған жер (пиксель)

  // Жоспар терезесі көріністің бір бөлігін жабады: үй қалған бос орынның ортасында көрінуі үшін
  // камераның суреті ығысады (setViewOffset). Сәуле түсіру де осыны ескереді.
  function applyViewOffset() {
    const width = renderer.domElement.clientWidth;
    const height = renderer.domElement.clientHeight;
    if (planMode && width && height && (planInset.left || planInset.bottom)) {
      camera.setViewOffset(width, height, -planInset.left / 2, planInset.bottom / 2, width, height);
    } else {
      camera.clearViewOffset();
    }
  }

  // Жоспар режимінде камераның қашықтығы: қабаттың жоспары бос орынға толық, ірі болып сыюы үшін.
  function planDistance() {
    const width = renderer.domElement.clientWidth || 1;
    const height = renderer.domElement.clientHeight || 1;
    const free = {
      x: Math.max(0.2, (width - planInset.left) / width),
      z: Math.max(0.2, (height - planInset.bottom) / height),
    };
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const tanH = tanV * camera.aspect;
    const spanX = (planBounds.x1 - planBounds.x0) * 1.3;
    const spanZ = (planBounds.z1 - planBounds.z0) * 1.3;
    return Math.max(spanX / (2 * tanH * free.x), spanZ / (2 * tanV * free.z));
  }

  // Жоспар режимін қосады не өшіреді: next = { level, selected, inset } немесе null.
  // inset — жоспар терезесі жауып тұрған жер: { left, bottom } пиксельмен.
  function setPlanEdit(next) {
    const before = planMode;
    planMode = next ? { level: next.level, selected: next.selected ?? null } : null;
    const inset = { left: next?.inset?.left ?? 0, bottom: next?.inset?.bottom ?? 0 };
    const moved = inset.left !== planInset.left || inset.bottom !== planInset.bottom;
    planInset = inset;
    const changed = Boolean(before) !== Boolean(planMode) || (before && planMode && before.level !== planMode.level);
    if ((changed || moved) && lastParams) {
      if (planMode && walk.on) setWalk(false);
      if (planMode) planMode.level = Math.min(planMode.level, levels);
      section = planMode ? planSection() : sectionPlane(lastParams, lastHouse);
      applySection();
      applyExplode(planMode ? 0 : lastParams.explode ?? 0);
      rebuildRoomLabels();
      controls.autoRotate = false;
      applyViewOffset();
      setView(planMode ? 'top' : '3d', planMode ? planDistance() : null);
    }
    placePlanMark();
    if (!planMode) {
      planDrag = null;
      roomGrab = null;
      controls.enabled = !walk.on;
      renderer.domElement.style.cursor = '';
    }
  }

  // Басылған нүктенің жоспардағы орны [x, z]: кесу биіктігіндегі жазықтықта (көзге көрінетін жер).
  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function planPointAt(event) {
    const box = renderer.domElement.getBoundingClientRect();
    ndc.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    cutPlane.constant = -planCut();
    return ray.ray.intersectPlane(cutPlane, hitPoint) ? [hitPoint.x, hitPoint.z] : null;
  }

  const planFloor = () => roomsPlan?.floors?.[planMode.level - 1] ?? null;

  // Нүктеге ең жақын жылжитын қабырға: экранда шамамен 10 пиксельге дейін.
  function wallNear(point) {
    const floor = planFloor();
    if (!floor || !point) return null;
    const distance = camera.position.distanceTo(controls.target);
    const height = renderer.domElement.clientHeight || 1;
    const perPixel = (2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / height;
    const reach = Math.max(0.12, perPixel * 10);
    const [x, z] = point;
    let best = null;
    for (const wall of floor.walls) {
      if (wall.path === undefined) continue; // қанат пен негізгі бөліктің арасындағы қабырға жылжымайды
      const gap = Math.hypot(Math.max(wall.x0 - x, 0, x - wall.x1), Math.max(wall.z0 - z, 0, z - wall.z1));
      if (gap <= reach && (!best || gap < best.gap)) best = { wall, gap };
    }
    return best?.wall ?? null;
  }

  // Нүктедегі бөлме.
  function roomAt(point) {
    const floor = planFloor();
    if (!floor || !point) return null;
    const [x, z] = point;
    return floor.rooms.find(({ rect }) => x >= rect.x0 && x <= rect.x1 && z >= rect.z0 && z <= rect.z1) ?? null;
  }

  // Қабырғаны басқанда камера айналмауы керек: бұл тыңдағыш OrbitControls-тан бұрын іске қосылады.
  renderer.domElement.addEventListener(
    'pointerdown',
    (event) => {
      if (!planMode || event.button > 0) return;
      const point = planPointAt(event);
      const wall = wallNear(point);
      if (wall) {
        controls.enabled = false;
        renderer.domElement.setPointerCapture(event.pointerId);
        planDrag = { part: wall.part, path: wall.path, axis: wall.axis, id: event.pointerId };
        return;
      }
      // Бөлмені басса: тартып басқа бөлменің үстіне апаруға болады (камера бұл кезде айналмайды).
      const room = roomAt(point);
      if (!room) return;
      controls.enabled = false;
      renderer.domElement.setPointerCapture(event.pointerId);
      roomGrab = { part: room.part, path: room.path, id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, over: null };
    },
    true,
  );
  renderer.domElement.addEventListener('pointermove', (event) => {
    if (!planMode) return;
    const point = planPointAt(event);
    if (planDrag?.id === event.pointerId) {
      if (point) onPlanWall?.(planDrag.part, planDrag.path, planDrag.axis === 'x' ? point[0] : point[1], false);
      return;
    }
    if (roomGrab?.id === event.pointerId) {
      if (!roomGrab.moved && Math.hypot(event.clientX - roomGrab.x, event.clientY - roomGrab.y) < 6) return;
      roomGrab.moved = true;
      const over = roomAt(point);
      const same = over && over.part === roomGrab.part && over.path === roomGrab.path;
      roomGrab.over = over && !same ? over : null;
      renderer.domElement.style.cursor = 'grabbing';
      placePlanMark();
      return;
    }
    if (event.buttons) return; // камераны айналдырып жатыр
    const wall = wallNear(point);
    renderer.domElement.style.cursor = wall ? (wall.axis === 'x' ? 'col-resize' : 'row-resize') : '';
  });
  const planRelease = (event) => {
    if (roomGrab?.id === event.pointerId) {
      const { part, path, moved, over } = roomGrab;
      roomGrab = null;
      controls.enabled = !walk.on;
      renderer.domElement.style.cursor = '';
      placePlanMark();
      if (moved && over && event.type === 'pointerup') onPlanSwap?.({ part, path }, { part: over.part, path: over.path });
      return;
    }
    if (planDrag?.id !== event.pointerId) return;
    const { part, path, axis } = planDrag;
    const point = planPointAt(event);
    planDrag = null;
    controls.enabled = !walk.on;
    onPlanWall?.(part, path, point ? (axis === 'x' ? point[0] : point[1]) : null, true);
  };
  renderer.domElement.addEventListener('pointerup', planRelease);
  renderer.domElement.addEventListener('pointercancel', planRelease);

  // ---- Қабаттарды ажырату ----
  //
  // Қабаттар бірінің үстінен бірі көтеріліп, әр қабаттың іші толық көрінеді.
  // Шатыр мен мансарда ең үстіңгі қабатпен бірге көтеріледі, цоколь мен телім орнында қалады.

  let lifted = []; // [{ object, level, baseY }]
  let explodeAt = 0;

  // Қай бөлік қай қабатта: биіктігіне қарай.
  function collectLevels() {
    const items = [];
    const add = (object, level) => items.push({ object, level, baseY: object.position.y });
    for (const child of wallsGroup.children) {
      box.setFromObject(child);
      add(child, levelOf(box.min.y));
    }
    for (const child of openingsGroup.children) add(child, child.userData.level ?? 1);
    for (const child of extrasGroup.children) {
      box.setFromObject(child);
      // Балкон өз қабатымен бірге көтеріледі, кіреберіс пен гараж жерде қалады.
      add(child, box.min.y > base + 0.5 ? levelOf(box.min.y) : 1);
    }
    for (const group of [roofGroup, atticGroup, crownGroup]) {
      for (const child of group.children) add(child, child.userData.level ?? levels + 1);
    }
    return items;
  }

  // Ажыратуды қолданады: value — 0-ден 100-ге дейін.
  function applyExplode(value = explodeAt) {
    explodeAt = Math.max(0, Math.min(100, value ?? 0));
    if (!lifted.length) lifted = collectLevels();
    const gap = (explodeAt / 100) * levelHeight * 1.6;
    for (const item of lifted) item.object.position.y = item.baseY + gap * (item.level - 1);
    // Өлшем сызықтары мен адам мүсіні ажыратылған кезде шатастырмас үшін жасырылады.
    const on = explodeAt > 0;
    dimGroup.visible = !on;
    figure.visible = !on;
    labelRenderer.domElement.style.opacity = on ? '0' : '';
  }

  // ---- Құрылыс анимациясы ----
  //
  // Ғимарат бірден шыға салмай, бөлік-бөлікпен тұрғызылады: цоколь қаланады,
  // қабырғалар қабаттап көтеріледі, терезелер ойылады, шатыр үстінен түседі,
  // сосын кіреберіс, мансарда және телім. Уақыт кестесін build.js есептейді.

  const box = new THREE.Box3();

  // Бөліктің қай қабатқа тиесілі екенін табады (аражабын мен аралық қабырға үшін).
  function levelOf(bottom) {
    const level = Math.floor((bottom - base) / levelHeight + 0.001) + 1;
    return Math.min(levels, Math.max(1, level));
  }

  // Анимацияға қатысатын бөліктерді жинайды.
  function collectBuild() {
    const items = [];
    const add = (object, key, mode) => {
      box.setFromObject(object);
      if (box.isEmpty()) return;
      items.push({
        object,
        key,
        mode,
        bottom: box.min.y,
        fall: Math.max(2, box.max.y - box.min.y),
        baseY: object.position.y,
      });
    };

    for (const child of plinthGroup.children) add(child, 'plinth', 'rise');
    for (const child of wallsGroup.children) {
      box.setFromObject(child);
      add(child, `floor-${levelOf(box.min.y)}`, 'rise');
    }
    for (const child of openingsGroup.children) add(child, 'openings', 'pop');
    for (const child of roofGroup.children) add(child, 'roof', 'drop');
    for (const child of extrasGroup.children) add(child, 'extras', 'rise');
    for (const child of atticGroup.children) add(child, 'attic', 'rise');
    for (const child of crownGroup.children) add(child, 'attic', child.name === 'minaret' ? 'rise' : 'drop');
    for (const child of siteGroup.children) add(child, 'site', 'rise');
    return items;
  }

  // Анимацияны тоқтатып, бөліктерді орнына қояды.
  function stopBuild() {
    if (!play) return;
    for (const item of play.items) {
      item.object.scale.set(1, 1, 1);
      item.object.position.y = item.baseY;
      item.object.visible = true;
    }
    play = null;
    dimGroup.visible = true;
    figure.visible = true;
    labelRenderer.domElement.style.opacity = '';
    if (explodeAt > 0) applyExplode();
  }

  // Бір кадр: әр бөліктің күйін уақытқа қарай орнатады.
  function stepBuild(now) {
    if (!play) return;
    const time = now - play.started;
    for (const item of play.items) {
      const value = progress(play.steps, item.key, time);
      item.object.visible = value > 0;
      if (item.mode === 'rise') {
        item.object.scale.y = Math.max(value, 0.0001);
        item.object.position.y = item.baseY + item.bottom * (1 - value);
      } else if (item.mode === 'drop') {
        item.object.position.y = item.baseY + (1 - value) * item.fall;
      } else {
        item.object.scale.setScalar(Math.max(value, 0.0001));
      }
    }
    if (time >= play.total) stopBuild();
  }

  // Құрылысты бастайды. speed — жылдамдық (1 — қалыпты).
  function playBuild({ speed = 1 } = {}) {
    stopBuild();
    if (!size || explodeAt > 0) return 0; // ажыратылып тұрса, анимация керек емес
    // Ғимараттың өлшемі күрт өзгерген болуы мүмкін: камераны жаңа өлшемге келтіреміз.
    tween = null;
    frame(null);
    const items = collectBuild();
    if (!items.length) return 0;
    const has = (key) => items.some((item) => item.key === key);
    const steps = buildPlan(
      buildParts({
        floors: levels,
        plinth: has('plinth'),
        openings: has('openings'),
        roof: has('roof'),
        extras: has('extras'),
        attic: has('attic'),
        site: has('site'),
      }),
      { speed },
    );
    play = { steps, items, started: performance.now(), total: buildTotal(steps) };
    // Құрылыс кезінде өлшем сызықтары мен жазулар кедергі жасамайды.
    dimGroup.visible = false;
    figure.visible = false;
    labelRenderer.domElement.style.opacity = '0';
    stepBuild(play.started);
    return play.total;
  }

  // Камера айналғанда өлшем сызықтарын қараушыға жақын жаққа ауыстырады.
  function followCamera() {
    if (!size || walk.on) return;
    const deadband = Math.max(extent.length, extent.width) * 0.06;
    const nextX = nextSide(sideX, camera.position.x - controls.target.x, deadband);
    const nextZ = nextSide(sideZ, camera.position.z - controls.target.z, deadband);
    if (nextX === sideX && nextZ === sideZ) return;
    sideX = nextX;
    sideZ = nextZ;
    rebuildDimensions();
  }

  const spherical = new THREE.Spherical();
  function turn(deltaAzimuth, deltaPolar) {
    tween = null;
    const offset = new THREE.Vector3().subVectors(camera.position, controls.target);
    spherical.setFromVector3(offset);
    spherical.theta += deltaAzimuth;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi + deltaPolar, 0.05, controls.maxPolarAngle);
    offset.setFromSpherical(spherical);
    camera.position.copy(controls.target).add(offset);
    controls.update();
    onInteract?.();
  }

  const keyMoves = {
    ArrowLeft: [KEY_TURN, 0],
    ArrowRight: [-KEY_TURN, 0],
    ArrowUp: [0, -KEY_TILT],
    ArrowDown: [0, KEY_TILT],
  };
  container.addEventListener('keydown', (event) => {
    if (walk.on) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setWalk(false);
        onInteract?.();
        return;
      }
      const name = WALK_KEYS[event.key];
      if (event.key === 'Shift') walk.keys.add('shift');
      if (!name) return;
      event.preventDefault();
      walk.keys.add(name);
      return;
    }
    const move = keyMoves[event.key];
    if (!move) return;
    event.preventDefault();
    turn(...move);
  });

  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height);
    labelRenderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    applyViewOffset();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  function applyTheme() {
    const next = readColors(container);
    scene.background.copy(next.sheet);
    scene.fog.color.copy(next.sheet);
    materials.edge.color.copy(next.edge);
    materials.gridMinor.color.copy(next.gridMinor);
    materials.gridMajor.color.copy(next.gridMajor);
    materials.dim.color.copy(next.dim);
    materials.planMark.color.copy(next.dim);
    materials.figure.color.copy(next.figure);
    colors.shadowOpacity = next.shadowOpacity;
    materials.ground.opacity = sunAt.up ? next.shadowOpacity : 0;
  }
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  // Көріністің суреті (PNG). Өлшем жазулары да суретке салынады.
  function snapshot() {
    renderer.render(scene, camera);
    const source = renderer.domElement;
    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    const context = canvas.getContext('2d');
    context.drawImage(source, 0, 0);

    const ratio = source.width / container.clientWidth;
    const style = getComputedStyle(container);
    const sheet = style.getPropertyValue('--sheet').trim();
    const accent = style.getPropertyValue('--accent').trim();
    const sample = labels.values().next().value?.element ?? container;
    context.font = `600 ${13 * ratio}px ${getComputedStyle(sample).fontFamily}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (const label of labels.values()) {
      const text = label.element.textContent;
      if (!label.visible || !text) continue;
      const point = label.getWorldPosition(new THREE.Vector3()).project(camera);
      if (point.z < -1 || point.z > 1) continue;
      const x = ((point.x + 1) / 2) * canvas.width;
      const y = ((1 - point.y) / 2) * canvas.height;
      const width = context.measureText(text).width + 12 * ratio;
      const height = 20 * ratio;
      context.fillStyle = sheet;
      context.beginPath();
      if (context.roundRect) context.roundRect(x - width / 2, y - height / 2, width, height, 4 * ratio);
      else context.rect(x - width / 2, y - height / 2, width, height);
      context.fill();
      context.fillStyle = accent;
      context.fillText(text, x, y);
    }
    return canvas.toDataURL('image/png');
  }

  // Кесу жазықтығын қояды: үйдің value-дан кіші бөлігі ғана көрінеді.
  function applySection() {
    const axis = { x: [-1, 0, 0], y: [0, -1, 0], z: [0, 0, -1] }[section?.axis] ?? [0, -1, 0];
    clip.normal.set(...axis);
    clip.constant = section ? section.value : SECTION_OFF;
    const side = section ? THREE.DoubleSide : THREE.FrontSide;
    for (const material of solidSides) material.side = side;
  }

  // Үйдің 3D файлы (.glb). Тек үйдің өзі: цоколь, қабырғалар, шатыр, терезелер, есік,
  // кіреберіс, терраса, балкон, гараж, мансарда терезелері, мұржа. Өлшем бірлігі — метр.
  async function exportGlb() {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
    const model = new THREE.Group();
    model.name = '3d-ai-house';
    for (const group of [plinthGroup, wallsGroup, roofGroup, openingsGroup, extrasGroup, atticGroup]) {
      group.updateMatrixWorld(true);
      group.traverse((object) => {
        if (!object.isMesh) return;
        const copy = new THREE.Mesh(object.geometry, object.material);
        copy.name = object.name;
        object.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
        model.add(copy);
      });
    }
    return new GLTFExporter().parseAsync(model, { binary: true });
  }

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    stepTween(performance.now());
    stepBuild(performance.now());
    stepWalk(performance.now());
    // Ішінен жүргенде камераны OrbitControls басқармайды: әйтпесе ол камераны
    // өз есебі бойынша сыртқа шығарып жібереді.
    const delta = clock.getDelta();
    if (!walk.on) controls.update(delta);
    followCamera();
    updateLabelVisibility();
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  });

  return {
    update,
    playBuild,
    setWalk,
    get walking() {
      return walk.on;
    },
    setFormat,
    setRoomText,
    setView,
    setPlanEdit,
    snapshot,
    exportGlb,
    setRotating(on) {
      if (on) tween = null;
      controls.autoRotate = Boolean(on);
    },
  };
}
