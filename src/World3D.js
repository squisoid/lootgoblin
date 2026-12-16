// 3D-вид 3/4 на Three.js. Только рисует: состояние читает из GameScene и ничего в нём не меняет.
// Единица мира Three = один тайл. Пиксель игры (x, y) -> точка Three (x/T, высота, y/T).
// Эффекты (пыль, искры, осколки) запускаются по разнице состояния между кадрами, без событий из игры.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { config as C } from './config.js';
import * as R from './rules.js';
import * as Chars from './Characters.js';
import { buildLoot } from './Loot.js';

const T = C.tile, V = C.view3d, FX = V.fx, J = V.juice, Q = V.quality, E = C.enemy, U = C.ui, COL = C.colors;
const viewW = C.screen.width - C.screen.panelWidth;
const u = px => px / T;
const flat = mesh => { mesh.rotation.x = -Math.PI / 2; return mesh; };   // плоская фигура ложится на пол
const hash = (c, r) => (((c * 374761393) ^ (r * 668265263)) >>> 0) / 4294967296;   // стабильный шум по клетке
const solid = kind => kind === 'floor' || kind === 'exit' || kind === 'hole' || kind === 'door';

const box = new THREE.BoxGeometry(1, 1, 1);
const sphere = new THREE.SphereGeometry(1, 20, 14);
const barrelGeo = new THREE.CylinderGeometry(0.92, 0.92, 1, 14);
const disc = new THREE.CircleGeometry(1, 24);
const ring = new THREE.RingGeometry(1 - V.ringWidth, 1, 48);
const gem = new THREE.OctahedronGeometry(1);
const lambert = color => new THREE.MeshLambertMaterial({ color });
const basic = (color, opacity) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
});
const hex = color => `#${new THREE.Color(color).getHexString()}`;

// ---------- процедурные текстуры ----------

function canvasTexture(draw) {
  const px = V.texPx, canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  draw(canvas.getContext('2d'), px);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = V.anisotropy;
  return map;
}

function speckle(ctx, px, alpha) {
  for (let i = 0; i < (px * px) / 16; i++) {
    const v = (Math.random() * 255) | 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    ctx.fillRect(Math.random() * px, Math.random() * px, 2, 2);
  }
}

const stoneMap = canvasTexture((ctx, px) => {
  ctx.fillStyle = '#e6e6e6';
  ctx.fillRect(0, 0, px, px);
  speckle(ctx, px, 0.18);
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = px / 32;
  ctx.strokeRect(0, 0, px, px);
  ctx.lineWidth = px / 64;   // шов между плитами
  ctx.beginPath();
  ctx.moveTo(px * 0.55, 0); ctx.lineTo(px * 0.5, px * 0.6); ctx.lineTo(px, px * 0.55);
  ctx.moveTo(px * 0.5, px * 0.6); ctx.lineTo(0, px * 0.7);
  ctx.stroke();
});

const brickMap = canvasTexture((ctx, px) => {
  const rows = V.brickRows, bh = px / rows, bw = px / 2, gap = px / 64;
  ctx.fillStyle = '#5a5a5a';
  ctx.fillRect(0, 0, px, px);
  for (let r = 0; r < rows; r++) {
    for (let i = -1; i < 3; i++) {
      const l = (175 + Math.random() * 60) | 0;
      ctx.fillStyle = `rgb(${l},${l},${l})`;
      ctx.fillRect(i * bw + ((r % 2) * bw) / 2 + gap, r * bh + gap, bw - gap * 2, bh - gap * 2);
    }
  }
  speckle(ctx, px, 0.12);
});

function plankMap(crack) {
  return canvasTexture((ctx, px) => {
    const n = V.planks, w = px / n, base = new THREE.Color(COL.tiles.bridge);
    ctx.fillStyle = '#1a120a';
    ctx.fillRect(0, 0, px, px);
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = hex(base.clone().multiplyScalar(0.8 + Math.random() * 0.4));
      ctx.fillRect(i * w + 2, 0, w - 4, px);
    }
    speckle(ctx, px, 0.1);
    if (!crack) return;
    ctx.strokeStyle = hex(crack);
    ctx.lineWidth = px / 24;
    ctx.beginPath();
    ctx.moveTo(px * 0.1, px * 0.3); ctx.lineTo(px * 0.5, px * 0.6); ctx.lineTo(px * 0.9, px * 0.2);
    ctx.moveTo(px * 0.5, px * 0.6); ctx.lineTo(px * 0.6, px * 0.95);
    ctx.stroke();
  });
}

// ---------- материалы ----------

const textured = (color, map) => new THREE.MeshLambertMaterial({ color, map });
const propMats = { barrel: textured(V.props.barrel, plankMap()), hoop: lambert(V.props.hoop), crate: textured(V.props.crate, plankMap()) };
const exitMats = {
  stone: textured(V.exitLight.stone, stoneMap),
  sky: new THREE.MeshBasicMaterial({ color: new THREE.Color(V.exitLight.sky).multiplyScalar(2) }),
  shaft: new THREE.MeshBasicMaterial({ color: V.exitLight.shaft, transparent: true, opacity: V.exitLight.shaftAlpha, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
};
const mats = {
  floor: textured(0xffffff, stoneMap),   // цвет плитки задаёт экземпляр
  wall: textured(COL.tiles.wall, brickMap),
  pit: Object.assign(lambert(COL.tiles.pit), { emissive: new THREE.Color(V.pitGlow) }),
  hole: textured(COL.tiles.hole, brickMap),
  door: textured(COL.tiles.door, plankMap()),
  bridge: { ok: textured(0xffffff, plankMap()), cracked: textured(0xffffff, plankMap(COL.crackWarn)), break: textured(0xffffff, plankMap(COL.crackBreak)) },
  blocked: new THREE.LineBasicMaterial({ color: COL.blocked }),
  bag: lambert(COL.bag),
  // аддитивный и непрозрачный: рисуется в общем проходе по renderOrder, после уровня и до гоблина
  xray: new THREE.MeshBasicMaterial({
    color: V.xray.color, opacity: V.xray.opacity, blending: THREE.AdditiveBlending, depthWrite: false, depthFunc: THREE.GreaterDepth,
  }),
  bonus: new THREE.MeshLambertMaterial({ color: COL.bonus, emissive: COL.bonus, emissiveIntensity: V.lootGlow * 2 }),
  puddle: basic(COL.puddle, V.puddleOpacity),
  pulse: basic(COL.fast, V.pulseOpacity),
  windup: basic(COL.windup, V.pulseOpacity),
  slowed: basic(COL.fast, V.pulseOpacity),
  noise: new THREE.LineBasicMaterial({ color: COL.noise, transparent: true, opacity: V.noiseOpacity }),
  stick: lambert(V.torch.stick),
  flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(V.torch.flame).multiplyScalar(V.torch.flameBoost) }),
  dash: basic(V.dash.ok, V.dash.opacity),
  particle: new THREE.MeshBasicMaterial({ color: 0xffffff }),
};
// общие материалы персонажей. Свой материал только у того, что меняет цвет: кожа гоблина, накидка врага
const CH = COL.chars;
const charMats = {
  cloth: lambert(CH.goblinCloth), dark: lambert(CH.dark), armor: lambert(CH.armor), skin: lambert(CH.skin), wood: lambert(CH.wood),
  eye: new THREE.MeshBasicMaterial({ color: new THREE.Color(CH.eye).multiplyScalar(V.char.eyeBoost) }),   // светятся в темноте
  star: new THREE.MeshBasicMaterial({ color: new THREE.Color(CH.eye).multiplyScalar(V.char.eyeBoost) }),
};
const ownMaterial = (ch, material) => ch.root.traverse(o => { if (o.material === material) o.userData.own = true; });

// гоблин из Meshy со скелетом Mixamo, клипы idle/run/heavy/hit добавлены в Blender (tools/goblin_meshy.py).
// Файла нет или не загрузился: остаётся гоблин из примитивов
// страж-огр оттуда же (Meshy, клип attack для замаха и удара)
const loadModel = async path => {
  const gltf = await new GLTFLoader().loadAsync(path).catch(() => null);
  if (!gltf) return null;
  let map = null;
  gltf.scene.traverse(o => { if (o.isMesh) map ??= o.material.map; });
  return { gltf, map, height: new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3()).y };
};
const [goblinGltf, guardGltf, runnerGltf] = await Promise.all(['goblin', 'guard', 'runner'].map(n => loadModel(`assets/${n}.glb`)));
const enemyGltf = { guard: guardGltf, runner: runnerGltf };
// мешок из Meshy, ужатый tools/sack.py: вписан в шар радиуса 1, как прежний шар мешка. Нет файла: остаётся шар
const sackGltf = await loadModel('assets/sack.glb');
let sackGeo = sphere, sackMat = null;
sackGltf?.gltf.scene.traverse(o => { if (o.isMesh) sackGeo = o.geometry.clone().rotateY(-Math.PI / 2); });   // заплатками назад, от гоблина
if (sackGltf) sackMat = new THREE.MeshLambertMaterial({ map: sackGltf.map, color: new THREE.Color().setScalar(V.gltfBright) });   // шустрик: кобольд, скелет поставлен в Blender (tools/rig_kobold.py)
// материал с текстурой модели; свой у каждого персонажа: кожа светится под бонусами, страж вспыхивает на замахе
const gltfSkin = (model = goblinGltf) => new THREE.MeshLambertMaterial({ map: model.map, color: new THREE.Color().setScalar(V.gltfBright) });
// material: один материал на всё (рентген), иначе skin
function goblinFromGltf(skin, material, model = goblinGltf, height = V.gltfHeight) {
  const inner = cloneSkinned(model.gltf.scene), root = new THREE.Group();
  inner.rotation.y = Math.PI / 2;   // в Blender смотрит вперёд по -Y, в glTF это +z, в игре вперёд +x
  inner.scale.setScalar(height / model.height);
  inner.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.frustumCulled = false;   // рамка скелета не пересчитывается по анимации, а гоблин всегда в кадре
    o.material = material ?? skin;
  });
  root.add(inner);
  const mixer = new THREE.AnimationMixer(inner);
  const actions = Object.fromEntries(model.gltf.animations.map(c => [c.name, mixer.clipAction(c)]));
  actions.hit.setLoop(THREE.LoopOnce).clampWhenFinished = false;
  return { root, mixer, actions, clip: null };
}
// плавный переход на клип name; hit играет поверх и сам уходит обратно
function playClip(ch, name, speed = 1) {
  const a = ch.actions[name];
  a.timeScale = speed;
  if (ch.clip === name) return;
  const prev = ch.actions[ch.clip];
  a.reset().play();
  if (prev) a.crossFadeFrom(prev, V.clipFade, false);
  ch.clip = name;
}

const gateEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, V.wallHeight, 1));

// материалы предметов общие. Phong даёт блик от факелов и фонаря, лёгкое свечение ловит bloom
const shiny = (color, extra = {}) => new THREE.MeshPhongMaterial({ color, emissive: color, emissiveIntensity: V.lootGlow, shininess: 80, ...extra });
const LP = COL.lootParts;
const lootParts = {
  gold: shiny(LP.gold), gem: shiny(LP.gem, { emissiveIntensity: V.lootGlow * 3 }), gem2: shiny(LP.gem2, { emissiveIntensity: V.lootGlow * 3 }),
  cushion: lambert(LP.cushion), glaze: shiny(LP.glaze), bird: lambert(LP.bird), beak: lambert(LP.beak), dark: lambert(LP.dark),
};
const lootMats = Object.fromEntries(Object.entries(C.loot).map(([type, d]) => [type, {
  ...lootParts, main: shiny(d.color, d.facets ? { flatShading: true, emissiveIntensity: V.lootGlow * 3 } : {}),
}]));
const lootSize = def => u(U.lootSize) * def.volume ** V.lootGrow * V.lootModel;

const labels = new Map();
function label(text, color = '#fff') {
  const key = `${text}|${color}`;
  if (!labels.has(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = V.labelPx * text.length;
    canvas.height = V.labelPx;
    const ctx = canvas.getContext('2d');
    ctx.font = `bold ${V.labelPx * 0.8}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = V.labelPx / 8;
    ctx.strokeStyle = '#000';
    ctx.fillStyle = color;
    ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    labels.set(key, new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthWrite: false, toneMapped: false }));   // цвет надписи как задан, без тонмаппинга
  }
  const sprite = new THREE.Sprite(labels.get(key));
  sprite.scale.set(V.labelSize * text.length, V.labelSize, 1);
  return sprite;
}

// пунктирный круг единичного радиуса: каждый второй отрезок из U.dashes
const noiseGeo = new THREE.BufferGeometry().setFromPoints(
  Array.from({ length: U.dashes }, (_, i) => i).filter(i => i % 2 === 0).flatMap(i => [i, i + 1].map(j => {
    const a = (j / U.dashes) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
  })),
);

const tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), p: new THREE.Vector3(), c: new THREE.Color(), look: new THREE.Vector3(), e: new THREE.Euler() };
const flatQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

export class World3D {
  constructor() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true });
    r.shadowMap.enabled = true;
    r.info.autoReset = false;   // считаем draw calls за весь кадр, а не за последний проход composer
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = V.exposure;
    r.domElement.id = 'world';
    // для счётчика FPS: какой GPU реально рисует (SwiftShader = Chrome без аппаратного ускорения)
    const gl = r.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    document.body.prepend(r.domElement);
    this.rect = '';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(COL.background);
    this.scene.fog = new THREE.Fog(COL.background, V.fog.near, V.fog.far);
    this.camera = new THREE.PerspectiveCamera(V.fov, viewW / C.screen.height, V.near, V.far);
    this.inspect = { on: false, blend: 0, yaw: 0, dist: V.inspect.dist, held: new Set() };
    this.chase = { on: false, blend: 0, yaw: 0 };   // вид из-за спины гоблина, клавиша V
    const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    window.addEventListener('keydown', e => {
      if (e.code === 'KeyC' && !e.repeat) this.toggleInspect();
      if (e.code === 'KeyV' && !e.repeat) this.toggleChase();
      if (ARROWS.includes(e.code)) { this.inspect.held.add(e.code); e.preventDefault(); }
    });
    window.addEventListener('keyup', e => this.inspect.held.delete(e.code));
    window.addEventListener('blur', () => this.inspect.held.clear());
    this.scene.add(new THREE.HemisphereLight(V.light.sky, V.light.ground, V.light.hemi));
    this.sun = new THREE.DirectionalLight(V.light.sunColor, V.light.sun);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(V.light.shadowMap, V.light.shadowMap / 4);
    this.scene.add(this.sun, this.sun.target);

    // фиксированный набор огней для факелов: число источников не меняется, шейдеры не пересобираются
    this.torchLights = Array.from({ length: V.torch.lights }, () => {
      const light = new THREE.PointLight(V.torch.color, 0, V.torch.distance, V.torch.decay);
      this.scene.add(light);
      return light;
    });

    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(viewW, C.screen.height), V.bloom.strength, V.bloom.radius, V.bloom.threshold));
    this.composer.addPass(new OutputPass());

    // программная отрисовка (Chrome без ускорения, слабые ноутбуки) сразу стартует с низкого качества
    this.setQuality(Q.software.test(this.gpu) ? Q.softwareTier : 0);
    // шейдеры моделей со скелетом собрать сразу, иначе первый кадр долгий и качество зря падает
    this.renderer.compile(this.scene, this.camera);
  }

  // уровень качества: разрешение, bloom, тени, число живых огней факелов
  setQuality(tier) {
    const q = this.quality = Q.tiers[tier];
    this.tier = tier;
    this.composer.passes[1].enabled = q.bloom;
    this.sun.castShadow = q.shadows;   // смена теней сама пересобирает шейдеры
    this.torchLights.forEach((light, i) => { light.visible = i < q.lights; });
    this.rect = '';                    // пересчитать размер canvas под новое разрешение
    this.capWindow();
    this.perf = null;
    this.skipWindows = 1;              // первое окно после смены занято пересборкой шейдеров
  }

  // ограничение размера окна игры. Phaser подгоняет свой canvas, а render() повторяет его размер
  capWindow() {
    const scale = this.phaser?.scale, w = this.quality.maxWidth;
    if (!scale) return;
    scale.displaySize.setMax(w || Number.MAX_VALUE, w ? (w * C.screen.height) / C.screen.width : Number.MAX_VALUE);
    scale.refresh();
  }

  // раз в Q.window секунд меряем реальный FPS; ниже Q.minFps опускаем качество на ступень
  adaptQuality() {
    if (document.hidden) { this.perf = null; return; }   // фоновая вкладка: rAF замедлен, мерить нечего
    const now = performance.now(), p = this.perf ??= { start: now, frames: 0 };
    p.frames++;
    const elapsed = (now - p.start) / 1000;
    if (elapsed < Q.window) return;
    this.perf = null;
    if (this.skipWindows > 0) { this.skipWindows--; return; }
    this.measuredFps = p.frames / elapsed;
    if (this.measuredFps < Q.minFps && this.tier < Q.tiers.length - 1) this.setQuality(this.tier + 1);
  }

  // вызывается из GameScene.create: на рестарте мир строится заново
  build(g) {
    if (!this.phaser) { this.phaser = g.game; this.capWindow(); }
    for (const group of [this.level, this.dyn]) {
      if (!group) continue;
      this.scene.remove(group);
      group.traverse(o => {
        if (o.isInstancedMesh) o.dispose();
        if (o.userData.own) o.material.dispose();
        if (o.userData.ownGeo) o.geometry.dispose();
      });
    }
    this.level = new THREE.Group();
    this.dyn = new THREE.Group();
    this.scene.add(this.level, this.dyn);
    Object.assign(this, { items: new Map(), pickups: new Map(), puddles: new Map(), bridges: [], gates: new Map(), torches: [], exitLights: [] });
    this.time = 0;
    this.prev = { lives: g.lives, dash: false, bag: new Set(), stun: new Map(), state: new Map() };
    for (const f of this.floaters ?? []) f.sprite.material.dispose();
    this.floaters = [];
    this.shakeAmp = 0;
    this.buildLevel(g);

    // луна светит на всю карту сразу: тени не надо двигать за гоблином
    const w = g.cols, h = g.rows, s = this.sun.shadow.camera;
    this.sun.target.position.set(w / 2, 0, h / 2);
    this.sun.position.set(w / 2 + V.light.dir[0], V.light.dir[1], h / 2 + V.light.dir[2]);
    Object.assign(s, { left: -w / 2 - 2, right: w / 2 + 2, top: h, bottom: -h, near: 0.1, far: V.far });
    s.updateProjectionMatrix();

    this.goblin = this.buildGoblin();
    this.enemies = g.enemies.map(e => this.buildEnemy(e));
    this.noise = new THREE.LineSegments(noiseGeo, mats.noise);
    this.pulse = flat(new THREE.Mesh(ring, mats.pulse));
    this.dashDots = new THREE.InstancedMesh(disc, mats.dash, V.dash.dots);
    this.dashRing = flat(new THREE.Mesh(ring, mats.dash));
    this.dashDots.frustumCulled = false;
    this.particles = new THREE.InstancedMesh(box, mats.particle, FX.max);
    this.particles.frustumCulled = false;
    this.parts = Array.from({ length: FX.max }, (_, i) => {
      this.particles.setColorAt(i, tmp.c.set(0xffffff));
      return { life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() };
    });
    this.partNext = 0;
    this.dyn.add(this.noise, this.pulse, this.dashDots, this.dashRing, this.particles);
    this.camFocus = null;
  }

  buildLevel(g) {
    const cells = { floor: [], wall: [], pit: [] };
    g.grid.forEach((row, r) => row.forEach((kind, c) => {
      if (kind === 'wall') cells.wall.push([c, r]);
      else if (kind === 'pit' || kind === 'bridge') cells.pit.push([c, r]);
      else cells.floor.push([c, r, kind]);
    }));
    const instanced = (list, material, place) => {
      const mesh = new THREE.InstancedMesh(box, material, list.length);
      list.forEach((cellInfo, i) => place(mesh, i, ...cellInfo));
      mesh.castShadow = mesh.receiveShadow = true;
      this.level.add(mesh);
    };
    const setAt = (mesh, i, x, y, z, sy) => mesh.setMatrixAt(i, tmp.m.compose(tmp.p.set(x, y, z), tmp.q.identity(), tmp.s.set(1, sy, 1)));
    const H = V.wallHeight, D = V.floorDepth;

    // пол: шахматка и затемнение у стен вместо дорогого AO
    instanced(cells.floor, mats.floor, (mesh, i, c, r, kind) => {
      setAt(mesh, i, c + 0.5, -D / 2, r + 0.5, D);
      let walls = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) walls += g.kindAt(c + dc, r + dr) === 'wall';
      const shade = (1 - V.checker * ((c + r) % 2)) * (1 - Math.min(V.ao.max, walls * V.ao.perWall));
      mesh.setColorAt(i, tmp.c.set(COL.tiles[kind]).multiplyScalar(shade));
    });
    // стены чуть разной высоты, чтобы не выглядели одним кубом
    instanced(cells.wall, mats.wall, (mesh, i, c, r) => {
      const top = H * (1 + V.wallJitter * (hash(c, r) - 0.5));
      setAt(mesh, i, c + 0.5, (top - D) / 2, r + 0.5, top + D);
    });
    instanced(cells.pit, mats.pit, (mesh, i, c, r) => setAt(mesh, i, c + 0.5, -V.pitDepth, r + 0.5, D));

    // декор: в углу зала (стены с двух сторон) по хешу клетки бочка или ящик, прижатые к стенам
    const P = V.props, props = { barrel: [], crate: [] };
    for (const [c, r, kind] of cells.floor) {
      if (kind !== 'floor' || hash(c * 7 + 3, r * 13 + 5) > P.chance) continue;
      const sx = g.kindAt(c - 1, r) === 'wall' ? -1 : g.kindAt(c + 1, r) === 'wall' ? 1 : 0;
      const sz = g.kindAt(c, r - 1) === 'wall' ? -1 : g.kindAt(c, r + 1) === 'wall' ? 1 : 0;
      if (sx && sz) props[hash(r, c) < 0.5 ? 'barrel' : 'crate'].push([c + 0.5 + sx * P.inset, r + 0.5 + sz * P.inset, hash(c + 9, r)]);
    }
    const propMesh = (geo, material, list, place) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geo, material, list.length);
      list.forEach(([x, z, h], i) => mesh.setMatrixAt(i, place(x, z, h)));
      mesh.castShadow = mesh.receiveShadow = true;
      this.level.add(mesh);
    };
    propMesh(barrelGeo, propMats.barrel, props.barrel, (x, z, h) =>
      tmp.m.compose(tmp.p.set(x, P.barrelH / 2, z), tmp.q.setFromEuler(tmp.e.set(0, h * 6, 0)), tmp.s.set(P.barrelR, P.barrelH, P.barrelR)));
    propMesh(barrelGeo, propMats.hoop, props.barrel.flatMap(b => [[b[0], b[1], 0.22], [b[0], b[1], 0.78]]), (x, z, k) =>
      tmp.m.compose(tmp.p.set(x, P.barrelH * k, z), tmp.q.identity(), tmp.s.set(P.barrelR * 1.06, 0.03, P.barrelR * 1.06)));
    propMesh(box, propMats.crate, props.crate, (x, z, h) =>
      tmp.m.compose(tmp.p.set(x, P.crate1 * (0.4 + h * 0.2), z), tmp.q.setFromEuler(tmp.e.set(0, (h - 0.5) * 0.6, 0)), tmp.s.setScalar(P.crate1 * (0.8 + h * 0.4))));

    const add = (mesh, x, y, z, sx, sy, sz) => {
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = mesh.receiveShadow = true;
      this.level.add(mesh);
      return mesh;
    };
    g.grid.forEach((row, r) => row.forEach((kind, c) => {
      const x = c + 0.5, z = r + 0.5;
      // факел на стене, которую видит камера (южная грань), через каждые V.torch.every клеток
      if (kind === 'wall' && g.kindAt(c, r + 1) === 'floor' && c % V.torch.every === V.torch.offset) {
        const tz = r + 1 + V.torch.out;
        add(new THREE.Mesh(box, mats.stick), x, V.torch.height - V.torch.stickLen / 2, tz, V.torch.stickW, V.torch.stickLen, V.torch.stickW);
        const flame = add(new THREE.Mesh(gem, mats.flame), x, V.torch.height + V.torch.flameSize, tz, 1, 1, 1);
        flame.castShadow = false;
        this.torches.push({ x, y: V.torch.height + V.torch.flameSize * 2, z: tz + V.torch.lightOut, flame, seed: hash(c, r) * 100 });
      }
      if (kind === 'exit') {   // выход: лестница наверх, оттуда дневной свет
        // ступени поднимаются к соседней стене, проём сверху светится небом, вниз падает столб света
        const L = V.exitLight, [dx, dz] = [[1, 0], [-1, 0], [0, -1], [0, 1]].find(([a, b]) => g.kindAt(c + a, r + b) === 'wall') ?? [0, -1];
        for (let i = 0; i < L.steps; i++) {
          const k = (i + 0.5) / L.steps - 0.5, h = H * L.top * (i + 1) / L.steps, d = 1 / L.steps;
          add(new THREE.Mesh(box, exitMats.stone), x + dx * k, h / 2, z + dz * k, dx ? d : 1, h, dz ? d : 1);
        }
        add(new THREE.Mesh(box, exitMats.sky), x + dx * 0.5, H * 1.02, z + dz * 0.5, dx ? 0.12 : 1, 0.04, dz ? 0.12 : 1).castShadow = false;
        const shaft = new THREE.Mesh(box, exitMats.shaft);
        shaft.position.set(x + dx * 0.1, L.shaftH / 2, z + dz * 0.1);
        shaft.scale.set(0.9, L.shaftH, 0.9);
        shaft.rotation.set(dz * L.shaftTilt, 0, -dx * L.shaftTilt);
        this.level.add(shaft);
        const light = new THREE.PointLight(L.color, L.intensity, L.distance, L.decay);
        light.position.set(x + dx * 0.3, L.height, z + dz * 0.3);
        this.level.add(light);
        this.exitLights.push(light);
      }
      if (kind === 'bridge') this.bridges.push({ c, r, mesh: add(new THREE.Mesh(box, mats.bridge.ok), x, -V.bridgeThick / 2, z, 1, V.bridgeThick, 1) });
      if (!C.gates[kind]) return;
      // лаз: низкая балка над проходом, узкая дверь: два косяка и перемычка
      const alongX = g.kindAt(c, r - 1) === 'wall';   // стены сверху и снизу: проход идёт по x
      if (kind === 'hole') {   // узкая щель между двумя столбами во всю высоту
        const w = (1 - V.hole.gap) / 2, off = 0.5 - w / 2;
        for (const s of [-1, 1]) add(new THREE.Mesh(box, mats.hole), x + (alongX ? 0 : s * off), H / 2, z + (alongX ? s * off : 0), alongX ? 1 : w, H, alongX ? w : 1);
      }
      if (kind === 'door') {
        const p = V.doorPost, off = 0.5 - p / 2;
        for (const s of [-1, 1]) add(new THREE.Mesh(box, mats.door), x + (alongX ? 0 : s * off), H / 2, z + (alongX ? s * off : 0), alongX ? 1 : p, H, alongX ? p : 1);
        add(new THREE.Mesh(box, mats.door), x, H - V.lintel / 2, z, 1, V.lintel, 1);
      }
      const tag = label(C.gates[kind].join(''));
      tag.position.set(x, H + V.labelLift, z);
      const edges = new THREE.LineSegments(gateEdges, mats.blocked);
      edges.position.set(x, H / 2, z);
      edges.visible = false;
      this.gates.set(`${c},${r}`, edges);
      this.level.add(tag, edges);
    }));
  }

  buildGoblin() {
    // group: позиция и поворот, rig: наклон и покачивание под весом
    const group = new THREE.Group(), rig = new THREE.Group(), stuck = new THREE.Group();
    const skin = goblinGltf ? gltfSkin() : lambert(COL.goblin);   // своя: светится под бонусами
    const model = goblinGltf ? goblinFromGltf(skin) : Chars.buildGoblin({ ...charMats, skin });
    ownMaterial(model, skin);
    const bag = new THREE.Mesh(sackGeo, sackMat ?? mats.bag);
    bag.castShadow = true;
    if (!sackMat) {   // у шара свой узел, у модели мешка верёвка уже есть
      const knot = new THREE.Mesh(gem, mats.bag);
      knot.position.y = 1;   // узел мешка, растёт вместе с ним
      knot.scale.set(V.bag.knot, V.bag.knot * 1.6, V.bag.knot);
      knot.castShadow = true;
      bag.add(knot);
    }
    // «рентген»: силуэт виден только там, где гоблина закрывает стена.
    // Порядок: уровень (0), силуэт (1), сам гоблин (2), иначе силуэт просвечивает сквозь собственный мешок
    // renderOrder у группы задаёт порядок всем мешам внутри (groupOrder в Three), поэтому две группы:
    // силуэт (1) целиком раньше гоблина с мешком и добычей (2)
    const ghost = goblinGltf ? goblinFromGltf(null, mats.xray) : Chars.withMaterial(Chars.buildGoblin, mats.xray), xBag = new THREE.Mesh(sackGeo, mats.xray);
    const front = new THREE.Group(), back = new THREE.Group();
    Chars.setRenderOrder(ghost, 1);
    Chars.setRenderOrder(model, 2);
    back.renderOrder = 1;
    front.renderOrder = stuck.renderOrder = 2;
    back.add(ghost.root, xBag);
    front.add(model.root, bag, stuck);
    const lantern = new THREE.PointLight(V.lantern.color, V.lantern.intensity, V.lantern.distance, V.lantern.decay);
    lantern.position.set(V.lantern.forward, V.lantern.height, 0);
    rig.add(back, front);
    group.add(rig, lantern);
    this.dyn.add(group);
    return { group, rig, model, ghost, bag, xBag, skin, stuck, stuckMap: new Map(), bagR: V.bag.min, phase: 0, pop: 0, land: 0, push: 0, slim: 0, edge: null };
  }

  buildEnemy(e) {
    const group = new THREE.Group(), rig = new THREE.Group();
    const gltf = enemyGltf[e.type];
    const main = gltf ? gltfSkin(gltf) : lambert(e.def.color);   // своя: вспыхивает на замахе
    const model = gltf ? goblinFromGltf(main, null, gltf, V.enemyHeight[e.type])
      : (e.type === 'guard' ? Chars.buildGuard : Chars.buildRunner)({ ...charMats, main });
    ownMaterial(model, main);
    rig.add(model.root);
    // звёздочки над головой оглушённого
    const stars = new THREE.Group();
    for (let i = 0; i < V.char.stars; i++) {
      const a = (i / V.char.stars) * Math.PI * 2, star = new THREE.Mesh(gem, charMats.star);
      star.position.set(Math.cos(a) * V.char.starRadius, 0, Math.sin(a) * V.char.starRadius);
      star.scale.setScalar(V.char.starSize);
      stars.add(star);
    }
    stars.position.y = V.char.starsY;
    const coneGeo = new THREE.BufferGeometry();
    coneGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((E.coneRays + 2) * 3), 3));
    coneGeo.setIndex(Array.from({ length: E.coneRays }, (_, i) => [0, i + 1, i + 2]).flat());
    const cone = new THREE.Mesh(coneGeo, basic(COL.cone.patrol, COL.coneAlpha));
    cone.userData.own = cone.userData.ownGeo = true;
    cone.frustumCulled = false;
    const windup = flat(new THREE.Mesh(ring, mats.windup)), slowed = flat(new THREE.Mesh(ring, mats.slowed));
    group.add(rig, windup, slowed, stars);
    this.dyn.add(group, cone);
    return { e, group, rig, model, main, cone, windup, slowed, stars, phase: 0, px: e.x, py: e.y };
  }

  // список объектов игры -> меши: новые создать, пропавшие убрать
  syncSet(map, list, create, update, parent = this.dyn) {
    for (const [key, obj] of map) if (!list.includes(key)) { parent.remove(obj); map.delete(key); }
    for (const key of list) {
      let obj = map.get(key);
      if (!obj) { map.set(key, obj = create(key)); parent.add(obj); }
      update(key, obj);
    }
  }

  lootMesh(it, scale = 1) {
    return buildLoot(it.type, lootMats[it.type], lootSize(it.def) * scale);
  }

  // ---------- частицы ----------

  spawn(x, y, z, preset, color = preset.color) {
    for (let k = 0; k < preset.n; k++) {
      const i = this.partNext = (this.partNext + 1) % FX.max, p = this.parts[i];
      const a = Math.random() * Math.PI * 2, s = preset.speed * (0.4 + Math.random() * 0.6);
      p.pos.set(x, y, z);
      p.vel.set(Math.cos(a) * s, preset.up * (0.5 + Math.random() * 0.5), Math.sin(a) * s);
      Object.assign(p, { life: preset.life, max: preset.life, size: preset.size, gravity: preset.gravity ?? FX.gravity, floor: preset.floor ?? true });
      this.particles.setColorAt(i, tmp.c.set(color));
    }
    this.particles.instanceColor.needsUpdate = true;
  }

  stepParticles(dt) {
    this.parts.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= dt;
        p.vel.y -= p.gravity * dt;
        p.pos.addScaledVector(p.vel, dt);
        if (p.floor && p.pos.y < 0) {   // падают на пол и гаснут
          p.pos.y = 0;
          p.vel.multiplyScalar(FX.floorDamp);
        }
      }
      const s = p.life > 0 ? p.size * (p.life / p.max) : 0;
      this.particles.setMatrixAt(i, tmp.m.compose(p.pos, tmp.q.identity(), tmp.s.setScalar(s)));
    });
    this.particles.instanceMatrix.needsUpdate = true;
  }

  shake(amp) { this.shakeAmp = Math.max(this.shakeAmp, amp); }

  // всплывающая надпись: выскакивает крупной, всплывает и гаснет
  floater(text, color, x, y, z, size = 1) {
    const sprite = label(text, hex(color));
    sprite.material = sprite.material.clone();   // своя прозрачность у каждой надписи
    sprite.position.set(x, y, z);
    sprite.renderOrder = 3;
    this.dyn.add(sprite);
    this.floaters.push({ sprite, age: 0, y, base: sprite.scale.clone().multiplyScalar(size) });
  }

  stepFloaters(dt) {
    this.floaters = this.floaters.filter(f => {
      f.age += dt;
      const k = f.age / J.floatLife;
      if (k >= 1) { this.dyn.remove(f.sprite); f.sprite.material.dispose(); return false; }
      f.sprite.position.y = f.y + J.floatRise * (1 - (1 - k) ** 2);
      f.sprite.scale.copy(f.base).multiplyScalar(1 + (J.floatPop - 1) * Math.max(0, 1 - f.age / J.popTime));
      f.sprite.material.opacity = Math.min(1, (1 - k) * 2);
      return true;
    });
  }

  // события: что изменилось с прошлого кадра
  detectEvents(g, gx, gz) {
    const prev = this.prev;
    if (g.lives < prev.lives) {
      this.spawn(gx, V.goblinHeight / 2, gz, FX.sparks);
      this.shake(g.frozenUntil > g.t ? J.fallShake : J.hitShake);
      this.goblin.hit = true;
      const lost = [...prev.bag].filter(it => !g.bag.includes(it)).reduce((sum, it) => sum + it.def.value, 0);
      if (lost) this.floater(`−${lost}`, J.lossColor, gx, V.goblinHeight + J.floatY, gz);
    }
    if (prev.dash && !g.dash) this.goblin.land = 1;
    if (g.dash && !prev.dash) this.spawn(gx, V.groundY, gz, FX.dust);
    for (const it of g.bag) {
      if (prev.bag.has(it)) continue;
      this.spawn(gx, V.goblinHeight, gz, FX.sparkle, it.def.color);
      this.floater(`+${it.def.value}`, J.gainColor, gx, V.goblinHeight + J.floatY, gz);
      this.goblin.pop = 1;
    }
    for (const it of prev.bag) {
      if (it.def.fragile && !g.bag.includes(it) && !g.items.includes(it)) this.spawn(gx, V.goblinHeight, gz, FX.shards, it.def.color);
    }
    for (const e of g.enemies) {
      if (e.stunUntil > (prev.stun.get(e) ?? 0) && e.stunUntil > g.t) this.spawn(u(e.x), V.groundY, u(e.y), FX.splash, COL.puddle);
      prev.stun.set(e, e.stunUntil);
      // «!» — заметил, «?» — потерял и ищет
      const was = prev.state.get(e);
      if (was && was !== e.state && (e.state === 'chase' || e.state === 'search')) {
        this.floater(e.state === 'chase' ? '!' : '?', e.state === 'chase' ? J.alertColor : J.searchColor, u(e.x), J.alertY, u(e.y), J.alertSize);
      }
      prev.state.set(e, e.state);
    }
    Object.assign(prev, { lives: g.lives, dash: Boolean(g.dash), bag: new Set(g.bag) });
  }

  // ---------- кадр ----------

  // вызывается каждый кадр из GameScene.update
  sync(g, dt) {
    const started = performance.now();
    this.renderer.info.reset();
    this.time += dt;
    const t = g.t, gc = g.goblin.body.center, gx = u(gc.x), gz = u(gc.y), Y = V.groundY;
    const strong = t < g.strongUntil;

    this.detectEvents(g, gx, gz);
    this.syncBridges(g, gx, gz, dt, strong);
    for (const edges of this.gates.values()) edges.visible = false;
    for (const [tile, at] of g.gateHit) if (t - at <= U.gateFlash) this.gates.get(`${tile.x},${tile.y}`).visible = true;

    this.syncGoblin(g, gx, gz, dt);
    this.syncDashPreview(g, gc);

    this.noise.visible = g.noisy;
    this.noise.position.set(gx, Y, gz);
    this.noise.scale.setScalar(u(C.noiseRadius));
    this.pulse.visible = Boolean(g.pulse && t < g.pulse.until);
    if (this.pulse.visible) { this.pulse.position.set(u(g.pulse.x), Y, u(g.pulse.y)); this.pulse.scale.setScalar(u(g.pulse.r)); }

    for (const v of this.enemies) this.syncEnemy(g, v, dt);

    // лут на полу и в руках у врагов. Выброшенный или выбитый предмет летит дугой от гоблина
    const carrier = new Map(g.enemies.flatMap(e => e.carried.map((it, i) => [it, [e, i]])));
    this.syncSet(this.items, [...g.items, ...carrier.keys()], it => {
      const group = new THREE.Group(), mesh = this.lootMesh(it), tag = label(String(it.def.value));
      tag.scale.multiplyScalar(V.valueScale);
      tag.position.y = mesh.userData.h / 2 + V.labelLift;
      group.add(mesh, tag);
      group.userData.mesh = mesh;
      if (it.displaced && !carrier.has(it)) group.userData.fly = { x: gx, z: gz, t0: this.time };
      return group;
    }, (it, group) => {
      const held = carrier.get(it), fly = group.userData.fly, mesh = group.userData.mesh;
      const rest = mesh.userData.h / 2 + V.lootLift;
      if (held) {
        const [e, i] = held;
        group.position.set(u(e.x) + (i - 0.5) * V.carryGap, V.carryLift, u(e.y));
      } else if (fly && this.time - fly.t0 < V.flyTime) {
        const s = (this.time - fly.t0) / V.flyTime;
        group.position.set(fly.x + (u(it.x) - fly.x) * s, rest + Math.sin(Math.PI * s) * V.flyHeight, fly.z + (u(it.y) - fly.z) * s);
      } else {
        group.position.set(u(it.x), rest, u(it.y));
      }
      mesh.rotation.y += V.spin * dt;
    });

    this.syncSet(this.pickups, g.pickups, p => {
      const group = new THREE.Group(), mesh = new THREE.Mesh(gem, mats.bonus), tag = label(C.bonus[p.type].label);
      mesh.scale.setScalar(u(U.bonusSize));
      mesh.castShadow = true;
      tag.position.y = V.labelLift + u(U.bonusSize);
      group.add(mesh, tag);
      group.userData.mesh = mesh;
      return group;
    }, (p, group) => {
      group.position.set(u(p.x), V.bonusLift + Math.sin(this.time * V.bobSpeed) * V.bob, u(p.y));
      group.userData.mesh.rotation.y += V.spin * dt;
    });

    this.syncSet(this.puddles, g.puddles, () => flat(new THREE.Mesh(disc, mats.puddle)), (p, mesh) => {
      mesh.position.set(u(p.x), Y, u(p.y));
      mesh.scale.setScalar(u(C.bonus.puddle.radius));
    });

    this.stepParticles(dt);
    this.stepFloaters(dt);
    if (g.dash) this.spawn(gx, V.goblinHeight / 2, gz, FX.trail, COL.goblin);
    this.follow(gx, gz, dt, g);
    this.syncTorches();
    this.syncExit();
    this.adaptQuality();
    this.render();
    // время кадра 3D на CPU, сглаженное. GPU работает асинхронно и сюда не попадает
    this.cpuMs = (this.cpuMs ?? 0) + (performance.now() - started - (this.cpuMs ?? 0)) * V.statSmooth;
  }

  syncGoblin(g, gx, gz, dt) {
    const t = g.t, gob = this.goblin, rig = gob.rig, vel = g.goblin.body.velocity;
    // burden: 0 налегке, 1 при максимальном замедлении. Супер-сила снимает груз (g.k = 1)
    const burden = Math.min(1, (1 - g.k) / (1 - C.minSpeedFactor));
    const speed = u(vel.length()), W = V.walk;
    gob.phase += speed * W.stride * dt;
    const roll = speed ? Math.sin(gob.phase) * W.roll * (0.4 + burden) : 0;
    const wobble = burden >= 1 ? Math.sin(this.time * W.wobbleFreq) * W.wobble : 0;   // перегруз: шатается даже стоя
    const ease = Math.min(1, dt * W.smooth);
    rig.rotation.x += (roll + wobble - rig.rotation.x) * ease;
    rig.rotation.z += (-burden * W.lean - rig.rotation.z) * ease;
    rig.position.y = speed ? Math.abs(Math.sin(gob.phase)) * W.bob * (1 - burden / 2) : 0;

    gob.group.position.set(gx, 0, gz);
    gob.group.rotation.y = -g.facing;
    gob.land = Math.max(0, gob.land - dt / J.landTime);
    gob.pop = Math.max(0, gob.pop - dt / J.popTime);
    const st = g.dash ? J.stretch : -J.squash * gob.land;   // вперёд вытягивается, по высоте сжимается
    rig.scale.set(1 + st, 1 - st * 0.7, 1 - st * 0.4);
    gob.group.visible = !(t < g.invulnUntil && Math.floor(t / U.blink) % 2);
    const move = Math.min(1, speed / W.fullSpeed);
    for (const ch of [gob.model, gob.ghost]) {
      if (!ch.mixer) { Chars.pose(ch, { phase: gob.phase, move }); continue; }
      const hurt = ch.clip === 'hit' && ch.actions.hit.isRunning();
      if (gob.hit) playClip(ch, 'hit');
      else if (!hurt) {
        if (move < W.idleBelow) playClip(ch, 'idle');
        else if (burden > W.heavyAbove) playClip(ch, 'heavy', move * W.clipSpeed.heavy);
        else playClip(ch, 'run', move * W.clipSpeed.run);
      }
      ch.mixer.update(dt);
    }
    gob.hit = false;
    gob.skin.emissive.set(t < g.strongUntil ? COL.strong : t < g.fastUntil ? COL.fast : 0).multiplyScalar(V.glow);

    // мешок растёт плавно по объёму, хитбокс при этом меняется ступенькой по стадии
    const B = V.bag, target = B.min + B.perVolume * Math.sqrt(g.tot.volume);
    gob.bagR += (target - gob.bagR) * Math.min(1, dt * B.grow);
    // мешок висит на спине: центр на высоте лопаток, большой поднимается, чтобы не тащился по полу
    const br = gob.bagR * (1 + J.bagPop * gob.pop), cy = Math.max(B.back, br * 0.9 + B.lift);
    let cx = -Chars.goblinBack - br * B.behind;

    // лаз. Мешок не проходит: гоблин влезает в щель, мешок упирается в столбы и сплющивается о них.
    // Проходит: внутри щели мешок сжимается до её ширины
    const HL = V.hole, f = g.facing, fx = Math.cos(f), fz = Math.sin(f);
    let edge = null;
    for (const [tile, at] of g.gateHit) {
      if (t - at > U.gateFlash || g.kindAt(tile.x, tile.y) !== 'hole') continue;
      const ahead = (tile.x + 0.5 - gx) * fx + (tile.y + 0.5 - gz) * fz - 0.5;   // от гоблина до края клетки лаза по взгляду
      if (ahead > -0.1 && ahead < 0.6) edge = Math.max(0, ahead);
    }
    const inSlot = g.kindAt(Math.floor(gx), Math.floor(gz)) === 'hole';
    const k = Math.min(1, dt * HL.smooth);
    gob.push += ((edge !== null) - gob.push) * k;
    gob.slim += (+inSlot - gob.slim) * k;
    if (edge !== null) gob.edge = edge;
    const dive = gob.push * ((gob.edge ?? 0) + HL.dive);
    for (const ch of [gob.model, gob.ghost]) ch.root.position.x = dive;
    // передний край мешка встаёт на край клетки: дальше столбы
    cx += gob.push * Math.max(0, (gob.edge ?? 0) - cx - br * (1 - HL.slim / 2));
    const squash = 1 - HL.slim * gob.push / 2, thin = Math.min(1, HL.gap / 2 / br);
    const sz = br * (1 + (1 - squash)) * (1 - gob.slim * (1 - thin)), sx = br * squash * (1 + gob.slim * (1 - thin));
    for (const m of [gob.bag, gob.xBag]) { m.scale.set(sx, br, sz); m.position.set(cx, cy, 0); m.rotation.z = B.tilt; }

    // из мешка торчат последние крупные предметы: видно, что внутри
    const shown = g.bag.filter(it => it.def.shape !== 'circle').slice(-B.maxItems);
    this.syncSet(gob.stuckMap, shown, it => this.lootMesh(it, B.itemScale), (it, mesh) => {
      const i = shown.indexOf(it), theta = B.tilt0 + i * B.tiltStep, phi = i * 2.39996;   // золотой угол
      const dx = Math.sin(theta) * Math.cos(phi), dy = Math.cos(theta), dz = Math.sin(theta) * Math.sin(phi);
      mesh.position.set(cx + dx * br * B.sink, cy + dy * br * B.sink, dz * br * B.sink);
      mesh.rotation.set(dz, phi, -dx);
    }, gob.stuck);
  }

  // пунктир рывка над ямой: зелёный, если долетишь, красный, если упадёшь
  syncDashPreview(g, gc) {
    const t = g.t, D = V.dash, ready = !g.dash && (t < g.fastUntil || t >= g.dashReadyAt);
    let end = 0, overPit = false, lands = true;
    if (ready) {
      const dist = R.dashDist(g.tot.weight, t < g.strongUntil), cos = Math.cos(g.facing), sin = Math.sin(g.facing);
      const kind = d => g.kindAt(Math.floor((gc.x + cos * d) / T), Math.floor((gc.y + sin * d) / T));
      for (let i = 1; i <= Math.ceil(dist / D.step); i++) {
        const d = Math.min(i * D.step, dist), k = kind(d);
        if (k === 'wall') break;   // рывок упрётся в стену
        if (k === 'pit') overPit = true;
        end = d;
      }
      lands = kind(end) !== 'pit';
    }
    const show = ready && overPit;
    this.dashDots.visible = this.dashRing.visible = show;
    if (!show) return;
    mats.dash.color.set(lands ? D.ok : D.bad);
    const cos = Math.cos(g.facing), sin = Math.sin(g.facing);
    for (let i = 0; i < D.dots; i++) {
      const d = (end * (i + 1)) / (D.dots + 1);
      tmp.p.set(u(gc.x + cos * d), V.groundY, u(gc.y + sin * d));
      this.dashDots.setMatrixAt(i, tmp.m.compose(tmp.p, flatQ, tmp.s.setScalar(D.dot)));
    }
    this.dashDots.instanceMatrix.needsUpdate = true;
    this.dashRing.position.set(u(gc.x + cos * end), V.groundY, u(gc.y + sin * end));
    this.dashRing.scale.setScalar(D.ring);
  }

  // мост прогибается под гоблином, трещит у порога и падает досками в пропасть
  syncBridges(g, gx, gz, dt, strong) {
    const Bv = V.bridge, state = R.bridgeState(g.tot.weight, strong), material = mats.bridge[state];
    const onBridge = g.kindAt(Math.floor(gx), Math.floor(gz)) === 'bridge';
    const sag = onBridge ? Bv.sag * Math.min(1, g.tot.weight / C.bridgeMaxWeight) * (strong ? Bv.strongSag : 1) : 0;
    for (const b of this.bridges) {
      const m = b.mesh;
      if (g.grid[b.r][b.c] !== 'bridge') {
        if (!b.fall) {
          b.fall = { v: 0, spin: (Math.random() - 0.5) * Bv.spin };
          this.spawn(b.c + 0.5, 0, b.r + 0.5, FX.rubble);
        }
        b.fall.v += FX.gravity * dt;
        m.position.y -= b.fall.v * dt;
        m.rotation.x += b.fall.spin * dt;
        m.rotation.z += b.fall.spin * dt * 0.5;
        m.visible = m.position.y > -V.pitDepth;
        continue;
      }
      const near = Math.max(0, 1 - Math.hypot(b.c + 0.5 - gx, b.r + 0.5 - gz) / Bv.spread);
      const shake = onBridge && state === 'cracked' ? (Math.random() - 0.5) * Bv.shake : 0;
      m.position.y = -V.bridgeThick / 2 - sag * near + shake;
      m.material = material;
    }
  }

  // ближайшие к камере факелы получают настоящие огни, остальные только светятся
  // выход дышит дневным светом
  syncExit() {
    const t = this.time;
    const L = V.exitLight;
    for (const light of this.exitLights) light.intensity = L.intensity * (1 + L.pulse * Math.sin(t * L.speed));
  }

  syncTorches() {
    const f = this.camFocus, L = V.torch;
    const near = [...this.torches].sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z));
    for (const torch of this.torches) {
      const flick = 1 + L.flicker * (Math.sin(this.time * L.flickFreq[0] + torch.seed) + Math.sin(this.time * L.flickFreq[1] + torch.seed * 1.7)) / 2;
      torch.flame.scale.set(L.flameSize, L.flameSize * 1.6 * flick, L.flameSize);
      torch.flick = flick;
    }
    this.torchLights.forEach((light, i) => {
      const torch = near[i];
      light.intensity = torch ? L.intensity * torch.flick : 0;
      if (torch) light.position.set(torch.x, torch.y, torch.z);
    });
  }

  syncEnemy(g, v, dt) {
    const { e } = v, t = g.t, x = u(e.x), z = u(e.y), s = u(E.size), Y = V.groundY, K = V.char;
    const stunned = t < e.stunUntil, winding = e.strikeAt !== null;
    v.group.position.set(x, 0, z);
    v.group.rotation.y = -e.facing;

    // шаг по реальному смещению, замах до удара, выпад сразу после него
    const speed = dt ? u(Math.hypot(e.x - v.px, e.y - v.py)) / dt : 0;
    v.px = e.x;
    v.py = e.y;
    v.phase += speed * V.walk.stride * dt;
    const windup = winding ? 1 - (e.strikeAt - t) / E.windup : 0;
    const since = E.attackRest - (e.restUntil - t);
    const strike = since >= 0 && since < K.strikeTime ? 1 - since / K.strikeTime : 0;
    const move = stunned ? 0 : Math.min(1, speed / V.walk.fullSpeed), ch = v.model;
    if (!ch.mixer) Chars.pose(ch, { phase: v.phase, move, windup, strike });
    else {
      // замах и удар: клип attack стоит на паузе, время берётся из хода замаха (0..0.7) и удара (0.7..1)
      if (windup || strike) {
        playClip(ch, 'attack', 0);
        ch.actions.attack.time = ch.actions.attack.getClip().duration * (windup ? 0.7 * windup : 1 - 0.3 * strike);
      } else if (move < V.walk.idleBelow) playClip(ch, 'idle');
      else playClip(ch, 'run', move * V.walk.clipSpeed.run);
      ch.mixer.update(dt);
    }
    v.main.emissive.set(COL.windup).multiplyScalar(windup * K.flash);
    // оглушённый враг лежит на боку, над ним кружат звёздочки
    v.rig.rotation.x = stunned ? Math.PI / 2 : 0;
    v.rig.position.y = stunned ? K.lieY : 0;
    v.stars.visible = stunned;
    v.stars.rotation.y = this.time * K.starSpin;
    v.stars.position.y = stunned ? K.starsLyingY : K.starsY;

    v.windup.visible = winding && !stunned;
    if (v.windup.visible) {
      const left = (e.strikeAt - t) / E.windup;   // кольцо сжимается к моменту удара
      v.windup.scale.setScalar(u(E.size / 2 + E.hitRadius * (V.windupMin + (1 - V.windupMin) * left)));
      v.windup.position.y = Y;
    }
    v.slowed.visible = t < e.slowUntil;
    v.slowed.scale.setScalar(s * V.slowRing);
    v.slowed.position.y = Y;

    // конус обзора: лучи упираются в стены, как проверка видимости в GameScene
    v.cone.visible = !stunned;
    if (stunned) return;
    v.cone.material.color.set(COL.cone[e.state]);
    const pos = v.cone.geometry.attributes.position, fov = (E.fovDeg * Math.PI) / 180;
    pos.setXYZ(0, x, Y, z);
    for (let i = 0; i <= E.coneRays; i++) {
      const a = e.facing - fov / 2 + (fov * i) / E.coneRays, cos = Math.cos(a), sin = Math.sin(a);
      let d = 0;
      while (d < E.viewDist && g.kindAt(Math.floor((e.x + cos * (d + E.rayStep)) / T), Math.floor((e.y + sin * (d + E.rayStep)) / T)) !== 'wall') d += E.rayStep;
      d = Math.min(d, E.viewDist);
      pos.setXYZ(i + 1, u(e.x + cos * d), Y, u(e.y + sin * d));
    }
    pos.needsUpdate = true;
  }

  // камера начинает осмотр спереди гоблина: он смотрит вдоль (cos f, sin f), group.rotation.y = -f
  toggleInspect() {
    const ins = this.inspect;
    ins.on = !ins.on;
    if (ins.on && this.goblin) {
      const f = -this.goblin.group.rotation.y;
      ins.yaw = Math.atan2(Math.cos(f), Math.sin(f));
      ins.dist = V.inspect.dist;
    }
  }

  // вид из-за спины: камера начинает ровно за гоблином
  toggleChase() {
    const ch = this.chase;
    ch.on = !ch.on;
    ch.snap = ch.on;
  }

  follow(x, z, dt, g) {
    const f = this.camFocus ??= new THREE.Vector3(x, 0, z);
    const ease = rate => (dt ? 1 - Math.exp(-rate * dt) : 1);
    f.lerp(tmp.p.set(x, 0, z), ease(V.follow));
    this.camera.position.set(f.x + V.camOffset.x, V.camOffset.y, f.z + V.camOffset.z);
    const look = tmp.look.copy(f);
    // вид из-за спины: камера низко сзади и не спеша заходит за спину, пока гоблин бежит
    const Ch = V.chase, ch = this.chase;
    ch.blend += ((ch.on ? 1 : 0) - ch.blend) * ease(Ch.blend);
    if (ch.snap && g) { ch.yaw = g.facing; ch.snap = false; }
    if (ch.on && g?.goblin.body.velocity.lengthSq() > 1) {
      const d = Math.atan2(Math.sin(g.facing - ch.yaw), Math.cos(g.facing - ch.yaw));
      ch.yaw += d * ease(Ch.turn);
    }
    if (ch.blend > 0.001) {
      const cx = Math.cos(ch.yaw), cz = Math.sin(ch.yaw);
      this.camera.position.lerp(tmp.p.set(f.x - cx * Ch.dist, Ch.height, f.z - cz * Ch.dist), ch.blend);
      look.lerp(tmp.p.set(f.x + cx * Ch.ahead, Ch.lookY, f.z + cz * Ch.ahead), ch.blend);
    }
    // осмотр гоблина: C включает, стрелки крутят камеру вокруг него и приближают
    const I = V.inspect, ins = this.inspect, held = ins.held;
    ins.blend += ((ins.on ? 1 : 0) - ins.blend) * (dt ? 1 - Math.exp(-I.blend * dt) : 1);
    if (ins.on) {
      ins.yaw += ((held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0)) * I.turn * dt;
      ins.dist = Math.min(I.max, Math.max(I.min, ins.dist * Math.exp(((held.has('ArrowDown') ? 1 : 0) - (held.has('ArrowUp') ? 1 : 0)) * I.zoom * dt)));
    }
    if (ins.blend > 0.001) {
      const c = Math.cos(I.pitch) * ins.dist;
      tmp.p.set(x + Math.sin(ins.yaw) * c, I.lookY + Math.sin(I.pitch) * ins.dist, z + Math.cos(ins.yaw) * c);
      this.camera.position.lerp(tmp.p, ins.blend);
      look.lerp(tmp.p.set(x, I.lookY, z), ins.blend);
    }
    this.camera.lookAt(look);
    // тряска: случайный сдвиг после того, как камера навелась, гаснет по экспоненте
    if (this.shakeAmp > J.shakeMin) {
      this.camera.position.x += (Math.random() * 2 - 1) * this.shakeAmp;
      this.camera.position.z += (Math.random() * 2 - 1) * this.shakeAmp;
      this.shakeAmp *= Math.exp(-J.shakeDecay * dt);
    }
  }

  // canvas Three лежит под прозрачным canvas Phaser и повторяет его размер слева от панели мешка
  render() {
    const area = document.querySelector('canvas:not(#world)')?.getBoundingClientRect();
    if (!area) return;
    const key = `${area.left},${area.top},${area.width},${area.height},${devicePixelRatio}`;
    if (key !== this.rect) {
      this.rect = key;
      const w = (area.width * viewW) / C.screen.width;
      const ratio = Math.min(devicePixelRatio, this.quality.maxDpr) * this.quality.scale;
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w, area.height, false);
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(w, area.height);
      Object.assign(this.renderer.domElement.style, { left: `${area.left}px`, top: `${area.top}px`, width: `${w}px`, height: `${area.height}px` });
    }
    this.composer.render();
  }
}

export const world = new World3D();
