// Все числа баланса и вёрстки прототипа. Время в секундах, расстояния в пикселях.
const greedyMinValue = 80;

export const config = {
  screen: { width: 1280, height: 720, panelWidth: 300 },
  tile: 48,
  maxDt: 0.05,
  tileBias: 32,        // допуск Arcade на проникновение в тайл, должен быть больше шага рывка за кадр
  debugKeys: true,     // клавиши 1-4 кладут бонус в слот (на карте бонусов только два)

  // гоблин
  baseSpeed: 240,
  baseDashDist: 160,
  minSpeedFactor: 0.4,
  weightCap: 25,
  dash: { duration: 0.15, cooldown: 1, invuln: 0.2, epsilon: 0.5 },
  lives: 3,
  hitInvuln: 1.5,
  knockback: 40,
  knockbackStep: 8,
  hitStop: 0.12,       // при ударе мир замирает на мгновение, чтобы удар чувствовался
  fallPause: 0.7,      // после падения гоблин стоит: иначе с зажатой клавишей сразу падает снова

  // мешок: стадии объёма по возрастанию
  stages: [
    { id: 'S', maxVolume: 5, hitbox: 24 },
    { id: 'M', maxVolume: 10, hitbox: 32 },
    { id: 'L', maxVolume: Infinity, hitbox: 40 },
  ],
  gates: { hole: ['S'], door: ['S', 'M'] },   // какие стадии проходят
  bridgeMaxWeight: 8,
  bridgeWarnWeight: 6,                          // с этого веса мост показывает трещины

  // лут. shape/color нужны только панели мешка и отрисовке, пропорции в мешке берутся из assets/loot/*.png
  loot: {
    coins: { name: 'Монеты', icon: '¤', weight: 1, volume: 1, value: 10, shape: 'circle', color: 0xc9a227 },
    ruby: { name: 'Рубин', icon: '◆', weight: 1, volume: 1, value: 50, facets: true, color: 0xb03a3a },
    ingot: { name: 'Слиток', icon: '▬', weight: 5, volume: 1, value: 80, color: 0xd9b84a },
    crown: { name: 'Корона', icon: '♛', weight: 2, volume: 4, value: 120, color: 0xe0c060 },
    vase: { name: 'Ваза', icon: '⚱', weight: 2, volume: 3, value: 90, color: 0x5f8fb0, fragile: true },
    cage: { name: 'Клетка', icon: '▦', weight: 3, volume: 3, value: 150, color: 0x8a6fb0, noisy: true },
  },
  pickupCooldown: 1,
  pickupRadius: 10,
  dropDistance: 40,
  scatterRadius: 60,

  // враги
  enemy: {
    fovDeg: 70,
    viewDist: 220,
    loseSightTime: 3,
    searchSpinTime: 2,
    spinSpeed: Math.PI,   // рад/с, за время поиска полный оборот
    attackRadius: 30,     // до хитбокса гоблина: начало замаха
    hitRadius: 40,        // до хитбокса гоблина: удар попадает
    windup: 0.4,
    attackRest: 1,
    size: 28,
    stopDist: 14,         // ближе к хитбоксу гоблина враг не подходит (половина своего размера)
    arriveDist: 4,
    pickupDist: 16,
    repath: 0.25,
    lookahead: 6,
    coneRays: 14,
    rayStep: 12,
  },
  greedyMinValue,
  enemies: {
    guard: { name: 'Страж', speed: 140, minValue: 0, carry: 1, knock: 2, crawls: false, bridges: false, color: 0x8f3030 },
    runner: { name: 'Шустрик', speed: 255, minValue: greedyMinValue, carry: 2, knock: 2, crawls: true, bridges: true, color: 0x7040a0 },
  },
  noiseRadius: 180,

  // бонусы (порядок = клавиши 1-4 в debug)
  bonus: {
    puddle: { name: 'Лужа', label: 'Л', stun: 2, life: 10, radius: 26 },
    slow: { name: 'Замедление', label: 'З', radius: 200, factor: 0.5, time: 5 },
    strength: { name: 'Супер-сила', label: 'С', time: 8 },
    speed: { name: 'Супер-скорость', label: 'Б', time: 5, factor: 1.7 },
  },

  stars: [200, 450, 700],

  // панель мешка (Matter)
  bag: {
    margin: 20,
    wall: 80,
    unitArea: 2400,     // площадь фигуры на единицу объёма
    packing: 0.7,       // плотность кучи, для высоты контуров стадий
    gravity: 1,
    spawnY: 120,
    spawnPad: 70,
    friction: 0.4,
    bounce: 0.1,
    stageColor: { S: 0x6fbf73, M: 0xe0b040, L: 0xd9534f },
    // вид мешковины на панели
    sack: { top: 96, border: 8, neck: 6, radius: 34, fill: 0x3d2e1f, weave: 0x6b5236, weaveAlpha: 0.25, weaveStep: 9,
      stitch: 0xb08a5a, stitchInset: 5, dash: 6, rope: 0x9c7a48, ropeH: 8, headerH: 60, badge: 34 },
  },

  // сенсорное управление: включается на телефонах (pointer: coarse) или с ?touch в адресе
  touch: {
    stick: { x: 130, y: 600, r: 70, knob: 32, dead: 0.25, zone: 0.55 },   // zone: доля ширины поля слева, где палец хватает джойстик
    dash: { x: 895, y: 625, r: 58, icon: '»' },
    bonus: { x: 905, y: 495, r: 42, icon: 'E' },
    restart: { x: 940, y: 40, r: 26, icon: '↻' },
    fill: 0x14100c, fillAlpha: 0.45, pressAlpha: 0.75, line: 3, iconSize: 0.7,
    endDelay: 900,   // мс: тап по экрану финиша перезапускает уровень не раньше, чем доиграет анимация
  },

  ui: {
    pad: 12,
    font: { fontFamily: 'monospace', fontSize: '16px', color: '#eeeeee', backgroundColor: '#000000aa', padding: { x: 8, y: 6 } },
    bigFont: { fontFamily: 'monospace', fontSize: '32px', color: '#ffffff', backgroundColor: '#000000dd', padding: { x: 28, y: 20 }, align: 'center' },
    labelFont: { fontFamily: '"Segoe UI", Tahoma, sans-serif', fontSize: '13px', fontStyle: 'bold', color: '#111111' },
    family: '"Segoe UI", Tahoma, Verdana, sans-serif',
    gateNames: { hole: 'лаз', door: 'дверь' },
    toastTime: 2,
    fpsEvery: 0.25,      // как часто обновлять счётчик FPS, с
    fpsWidth: 380,
    toastY: 110,
    gateFlash: 0.3,
    pulseTime: 0.4,
    blink: 0.1,
    lootSize: 14,
    bonusSize: 13,
    dashes: 36,
    // плашки HUD: координаты от левого верхнего угла, размеры в пикселях, длительности в мс
    hud: {
      x: 12, y: 12, w: 270, h: 146, inset: 14, radius: 10, line: 2,
      fill: 0x14100c, fillAlpha: 0.78, edge: 0xc9a227, edgeAlpha: 0.55, track: 0x3a3128,
      text: 0xe8dcc0, dim: 0x7a7064, gold: 0xf0c860, heartColor: 0xe04848,
      heart: 26, heartGap: 28, score: 30, small: 13,
      bar: { h: 10, weightY: 78, dashY: 126, tick: 0xe8dcc0 },
      slot: { size: 96, gap: 10, icon: 40 },
      effect: { w: 170, h: 24, gap: 6 },
      pop: 1.7, popTime: 350,
      toastSize: 18, toastPad: 16, toastRise: 16, toastIn: 220, toastOut: 300, bad: 0xd9534f, good: 0x6fbf73,
      intro: { w: 720, title: 56, subtitle: 18, rule: 16, ruleGap: 14, icon: 26, wrap: 600, controls: 14, dim: 0.7, fade: 300 },
      tip: { y: 640, wrap: 540, size: 15, pad: 14, icon: 28, time: 7, gap: 0.6 },   // y снизу игрового поля; time и gap в секундах
      end: { w: 460, h: 330, dim: 0.55, title: 42, star: 64, starGap: 96, starDelay: 300, count: 900, line: 17, blink: 600 },
    },
  },

  colors: {
    background: 0x0b0a0d,
    lootParts: { gold: 0xe8c050, gem: 0xd02040, gem2: 0x3060e0, cushion: 0x8a1c2c, glaze: 0xf0ead8, bird: 0xf2d23c, beak: 0xe07020, dark: 0x2a2018 },
    chars: { goblinCloth: 0x7a5230, dark: 0x2e2a26, armor: 0x9aa0a8, skin: 0xd9a58a, wood: 0x6b4a2b, eye: 0xffd040 },
    tiles: { floor: 0x9a9288, wall: 0x857a6a, pit: 0x050505, bridge: 0x9a7a52, hole: 0x7a7a98, door: 0x8a6a4a, exit: 0xa49a8a },
    goblin: 0x4caf50,
    bag: 0x7a5c3a,
    strong: 0xffa000,
    fast: 0x40c4ff,
    stroke: 0x1a1a1a,
    panel: 0x17120e,
    dim: 0x666666,
    blocked: 0xff2020,
    crackWarn: 0xffd040,
    crackBreak: 0xff2020,
    puddle: 0x3f7fd0,
    noise: 0xffffff,
    windup: 0xffffff,
    bonus: 0x30b0b0,
    cone: { patrol: 0xffe066, chase: 0xff4040, search: 0xff9930, fetch: 0x60a0ff, return: 0x60a0ff },
    coneAlpha: 0.22,
  },

  // звук (Web Audio, синтез без файлов). Громкости 0..1, расстояния в пикселях игры, время в секундах
  sound: {
    master: 0.8, sfxVol: 0.8, musicVol: 0.5,
    hear: 520,           // дальше шаги и замахи врагов не слышны
    panDist: 450,        // на таком смещении по x звук целиком в одном канале
    stride: { goblin: 30, guard: 38, runner: 26 },   // путь на один шаг
    step: { vol: 0.12, heavy: 3, bright: 1500, dull: 1100, thump: 1.4, jingle: 0.05 },
    enemyStep: 0.3,
    richValue: 100,      // с такой цены подбор звенит тремя нотами
    music: {
      root: 38, beat: 0.45, beatsPerChord: 16, tenseRate: 0.7,
      chords: [[62, 65, 69], [58, 62, 65], [55, 58, 62], [57, 61, 64]],   // Dm, B♭, Gm, A
      density: 0.55, pluck: 0.07, pad: 0.025, drone: 0.05, droneCutoff: 220, breath: 0.07,
      echo: 0.36, feedback: 0.35, heart: 0.35,
    },
  },

  // 3D-вид 3/4 (Three.js). Расстояния в тайлах, если не сказано иное
  view3d: {
    fov: 40,
    near: 0.1,
    far: 200,
    camOffset: { x: 0, y: 12, z: 8.5 },   // камера над гоблином и южнее него
    // осмотр гоблина клавишей C: расстояние (мин/макс), наклон камеры (рад), высота точки взгляда,
    // скорость поворота (рад/с) и приближения, скорость перехода камеры
    chase: { dist: 2.6, height: 1.9, ahead: 1.5, lookY: 0.4, turn: 2.5, blend: 5 },   // вид из-за спины (V)
    inspect: { dist: 1.8, min: 0.9, max: 6, pitch: 0.3, lookY: 0.45, turn: 2.4, zoom: 1.2, blend: 6 },
    follow: 8,                             // как быстро камера догоняет гоблина, 1/с
    fog: { near: 13, far: 30 },
    exposure: 1.2,
    bloom: { strength: 0.6, radius: 0.5, threshold: 0.85 },

    wallHeight: 1,
    wallJitter: 0.25,     // разброс высоты стен, доля wallHeight
    floorDepth: 0.5,
    pitDepth: 2.5,
    pitGlow: 0x1c3c8c,   // дно пропасти светится холодным синим
    // выход: лестница вверх к стене, сверху падает дневной свет
    exitLight: { color: 0xeaf2ff, intensity: 8, distance: 7, decay: 1.4, height: 3.2, pulse: 0.08, speed: 0.7,
      steps: 6, stone: 0xb0a898, top: 0.95, shaft: 0xfff4dc, shaftAlpha: 0.08, shaftH: 3.5, shaftTilt: 0.35, sky: 0xcfe6ff },
    // бочки и ящики в углах залов: декор без столкновений
    props: { chance: 0.55, inset: 0.28, barrel: 0x6a4428, hoop: 0x3a3a40, crate: 0x8a6a40, barrelR: 0.17, barrelH: 0.42, crate1: 0.34 },
    bridgeThick: 0.15,
    hole: { gap: 0.36, dive: 0.3, smooth: 10, slim: 0.5 },   // лаз: ширина щели; насколько гоблин влезает, когда мешок застрял; сжатие мешка в щели
    doorPost: 0.3,        // толщина косяка узкой двери
    lintel: 0.25,
    checker: 0.05,        // шахматка пола
    ao: { perWall: 0.06, max: 0.35 },   // затемнение пола у стен
    texPx: 256,
    anisotropy: 4,
    brickRows: 4,
    planks: 5,

    goblinHeight: 0.7,
    bag: {
      min: 0.18, perVolume: 0.11,   // радиус мешка = min + perVolume * sqrt(объём)
      knot: 0.22,                   // узел мешка, доля радиуса
      grow: 6, lift: 0.05, behind: 0.7,
      back: 0.5, tilt: -0.3,        // центр мешка на высоте спины; горловина наклонена к плечу гоблина
      maxItems: 8, itemScale: 0.7, sink: 0.8, tilt0: 0.25, tiltStep: 0.17,
    },
    walk: { fullSpeed: 1.5, stride: 9, lean: 0.35, roll: 0.12, bob: 0.06, wobble: 0.08, wobbleFreq: 9, smooth: 12,
      idleBelow: 0.1, heavyAbove: 0.6, clipSpeed: { run: 1.1, heavy: 1 } },   // выбор клипа: стоит, бежит, тащится под грузом
    enemyHeight: { guard: 1.05, runner: 0.8 },   // огр крупнее гоблина, кобольд чуть ниже
    gltfHeight: 0.85,     // рост модели гоблина из файла, как у гоблина из примитивов
    gltfBright: 1.2,      // множитель цвета текстуры гоблина
    clipFade: 0.15,       // с, переход между клипами анимации
    dash: { step: 6, dots: 7, dot: 0.09, ring: 0.25, ok: 0x6fdf73, bad: 0xff4040, opacity: 0.85 },
    bridge: { sag: 0.18, strongSag: 0.3, spread: 2.5, shake: 0.03, spin: 3 },

    lootLift: 0.05,
    lootModel: 1.4,       // размер модели лута: lootSize × объём^lootGrow × lootModel
    lootGrow: 0.35,       // крупные предметы растут медленнее объёма, иначе корона больше гоблина
    lootGlow: 0.15,
    carryLift: 1.2,
    carryGap: 0.4,
    flyTime: 0.35,
    flyHeight: 0.8,
    bonusLift: 0.45,
    bob: 0.08,
    bobSpeed: 3,
    spin: 1.2,            // рад/с
    groundY: 0.02,        // круги и конусы чуть над полом, чтобы не мерцали
    ringWidth: 0.12,
    windupMin: 0.4,
    slowRing: 0.9,
    glow: 0.5,
    puddleOpacity: 0.6,
    pulseOpacity: 0.7,
    noiseOpacity: 0.7,
    statSmooth: 0.1,      // сглаживание времени кадра в счётчике
    labelPx: 64,
    labelSize: 0.4,
    labelLift: 0.35,
    valueScale: 0.7,    // подпись стоимости над лутом, доля от labelSize
    xray: { color: 0x9cff9c, opacity: 0.4 },
    // персонажи: вспышка на замахе, оглушение, светящиеся глаза
    char: { strikeTime: 0.25, flash: 0.9, lieY: 0.15, stars: 3, starsY: 1.1, starsLyingY: 0.45, starRadius: 0.18, starSize: 0.05, starSpin: 4, eyeBoost: 3 },   // силуэт гоблина за стенами

    light: { sky: 0x6a78a8, ground: 0x17120d, hemi: 0.9, sunColor: 0xa8b8ff, sun: 0.8, dir: [-6, 20, 10], shadowMap: 4096 },
    torch: {
      every: 5, offset: 2, lights: 6,           // факел на стене через каждые 5 клеток; живых огней 6
      height: 0.72, out: 0.08, lightOut: 0.35,
      stickLen: 0.25, stickW: 0.06, stick: 0x4a3420,
      flameSize: 0.08, flame: 0xffa040, flameBoost: 4,
      color: 0xff9a40, intensity: 4, distance: 6, decay: 1.5,
      flicker: 0.25, flickFreq: [11, 17],
    },
    lantern: { color: 0xffd9a0, intensity: 1.2, distance: 6, decay: 1.2, height: 2.2, forward: 0.8 },

    // качество 3D. Старт с 0, при программной отрисовке с softwareTier; при низком FPS ступень вниз
    quality: {
      tiers: [
        // maxWidth: окно игры не растягивается шире (CSS px). При программной отрисовке
        // браузер тратит больше времени на вывод большого окна, чем на саму 3D-сцену
        { name: 'высокое', scale: 1, maxDpr: 2, bloom: true, shadows: true, lights: 6, maxWidth: 0 },
        { name: 'среднее', scale: 0.75, maxDpr: 1.5, bloom: false, shadows: true, lights: 4, maxWidth: 0 },
        { name: 'низкое', scale: 0.5, maxDpr: 1, bloom: false, shadows: false, lights: 2, maxWidth: 1280 },
        { name: 'минимум', scale: 0.5, maxDpr: 1, bloom: false, shadows: false, lights: 0, maxWidth: 960 },
      ],
      software: /SwiftShader|Basic Render|llvmpipe|softpipe|Software/i,
      softwareTier: 2,
      window: 2,      // секунд на один замер FPS
      minFps: 45,
    },
    // сочность: тряска камеры, всплывающие надписи, растяжение в рывке. Время в секундах, расстояния в тайлах
    juice: {
      hitShake: 0.25, fallShake: 0.35, shakeDecay: 9, shakeMin: 0.005,
      floatY: 0.2, floatRise: 0.9, floatLife: 1.1, floatPop: 1.8, popTime: 0.2,
      gainColor: 0xffd040, lossColor: 0xff5050, alertColor: 0xff4030, searchColor: 0xffc040, alertY: 1.4, alertSize: 1.6,
      stretch: 0.35, squash: 0.25, landTime: 0.18, bagPop: 0.25,
    },
    fx: {
      max: 400, gravity: 9, floorDamp: 0.5,
      dust: { n: 14, color: 0x9a9080, speed: 1.6, up: 0.8, size: 0.09, life: 0.5, gravity: 1 },
      sparks: { n: 20, color: 0xffd040, speed: 3, up: 3, size: 0.07, life: 0.6 },
      shards: { n: 18, speed: 2.5, up: 3, size: 0.1, life: 0.9 },
      sparkle: { n: 8, speed: 0.6, up: 2.5, size: 0.06, life: 0.5, gravity: 0 },
      splash: { n: 16, speed: 1.5, up: 2.5, size: 0.08, life: 0.6 },
      trail: { n: 2, speed: 0.3, up: 0.4, size: 0.08, life: 0.35, gravity: 0 },
      rubble: { n: 10, color: 0x7a5a3a, speed: 1, up: 1, size: 0.12, life: 1.2, floor: false },
    },
  },
};
