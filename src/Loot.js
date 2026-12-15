// Модели лута из примитивов Three.js. Каждая строится в своих единицах: основание на y = 0, ширина около 1.
// buildLoot масштабирует модель под объём предмета и центрирует по высоте, чтобы её можно было вращать и вставлять в мешок.
// Пропорции здесь, а не в config.js: это арт, не баланс.
import * as THREE from 'three';

const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
// трапеция слитка с фаской по рёбрам, основание на y = 0
const barShape = new THREE.Shape([[-0.5, 0], [0.5, 0], [0.38, 0.3], [-0.38, 0.3]].map(([x, y]) => new THREE.Vector2(x, y)));
const geo = {
  cyl: new THREE.CylinderGeometry(1, 1, 1, 20),
  ball: new THREE.SphereGeometry(1, 12, 8),
  dome: new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  cone: new THREE.ConeGeometry(1, 1, 8),
  band: new THREE.CylinderGeometry(1, 1, 1, 24, 1, true),
  ring: new THREE.TorusGeometry(1, 0.12, 6, 20),
  rim: new THREE.TorusGeometry(1, 0.06, 6, 32).rotateX(Math.PI / 2),
  handle: new THREE.TorusGeometry(1, 0.18, 6, 12, Math.PI),
  // монета: бортик по краю, поле утоплено, бугорок в центре
  coin: lathe([[0, 0], [0.92, 0], [1, 0.03], [1, 0.08], [0.9, 0.1], [0.8, 0.075], [0.35, 0.075], [0.3, 0.095], [0, 0.095]], 24),
  // огранка: площадка, коронка, рундист и павильон
  gem: lathe([[0, 0], [0.5, 0.42], [0.52, 0.47], [0.42, 0.6], [0.27, 0.7], [0, 0.7]], 8),
  bar: new THREE.ExtrudeGeometry(barShape, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 }).translate(0, 0.03, -0.18),
  // острый зубец короны
  spike: lathe([[0, 0], [0.1, 0], [0.08, 0.12], [0.04, 0.26], [0, 0.3]], 6),
  vase: lathe([[0, 0], [0.3, 0], [0.31, 0.04], [0.25, 0.07], [0.34, 0.14], [0.42, 0.35], [0.4, 0.55], [0.26, 0.75], [0.16, 0.88], [0.17, 0.96], [0.25, 1], [0.22, 1.02]], 24),
};
geo.gem.computeVertexNormals();

function part(shape, material, scale, pos = [0, 0, 0], rot = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geo[shape], material);
  mesh.scale.set(...(Array.isArray(scale) ? scale : [scale, scale, scale]));
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  mesh.castShadow = true;
  return mesh;
}

const around = (n, f) => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2, i));

// m: { main (цвет предмета), gold, gem, gem2, cushion, glaze, bird, beak, dark }
const models = {
  // стопка монет со сдвигом, рассыпанные рядом и одна на ребре
  coins: m => [
    ...[0, 1, 2, 3, 4].map(i => part('coin', m.main, [0.3, 0.75, 0.3], [0.03 * Math.sin(i * 2.3), i * 0.072, 0.03 * Math.cos(i * 3.1)], [0, i, 0])),
    part('coin', m.main, [0.28, 0.75, 0.28], [0.4, 0, 0.15], [0.08, 0, 0.05]),
    part('coin', m.main, [0.28, 0.75, 0.28], [-0.32, 0, -0.33]),
    part('coin', m.main, [0.28, 0.75, 0.28], [-0.05, 0, 0.42], [0, 0, 0.1]),
    part('coin', m.main, [0.28, 0.75, 0.28], [-0.4, 0.28, 0.16], [Math.PI / 2 - 0.3, 0.4, 0]),
  ],
  // крупный камень и два мелких осколка рядом
  ruby: m => [
    part('gem', m.main, [1, 1, 1], [0, 0.1, 0], [0.35, 0, 0.2]),
    part('gem', m.main, 0.3, [0.42, 0.02, 0.25], [0.6, 1, 0.9]),
    part('gem', m.main, 0.22, [-0.38, 0.02, 0.3], [1.2, 0.3, -0.5]),
  ],
  // два слитка внизу, третий поперёк сверху, на каждом клеймо
  ingot: m => [
    part('bar', m.main, [1, 1, 1], [0, 0, -0.22]),
    part('bar', m.main, [1, 1, 1], [0, 0, 0.22]),
    part('bar', m.main, [0.95, 1, 1], [0, 0.36, 0], [0, Math.PI / 2, 0]),
    part('cyl', m.dark, [0.08, 0.02, 0.08], [0, 0.69, 0]),
  ],
  // обруч с ободками, острые зубцы с шариками, камни по кругу и бархат внутри
  crown: m => [
    part('band', m.main, [0.45, 0.3, 0.45], [0, 0.17, 0]),
    part('rim', m.gold, [0.46, 1, 0.46], [0, 0.03, 0]),
    part('rim', m.gold, [0.46, 1, 0.46], [0, 0.32, 0]),
    part('dome', m.cushion, [0.42, 0.42, 0.42], [0, 0.22, 0]),
    ...around(8, a => part('spike', m.main, [1, 1, 1], [Math.cos(a) * 0.43, 0.32, Math.sin(a) * 0.43])),
    ...around(8, a => part('ball', m.gold, 0.045, [Math.cos(a) * 0.43, 0.63, Math.sin(a) * 0.43])),
    ...around(6, (a, i) => part('gem', i % 2 ? m.gem2 : m.gem, 0.2, [Math.cos(a) * 0.47, 0.12, Math.sin(a) * 0.47], [0, -a, Math.PI / 2])),
    part('ball', m.gold, 0.06, [0, 0.66, 0]),
    part('cone', m.gold, [0.025, 0.1, 0.025], [0, 0.74, 0]),
  ],
  // амфора на ножке, с ручками и поясками глазури
  vase: m => [
    part('vase', m.main, [1, 1.1, 1]),
    part('band', m.glaze, [0.425, 0.06, 0.425], [0, 0.42, 0]),
    part('band', m.glaze, [0.42, 0.025, 0.42], [0, 0.5, 0]),
    part('band', m.glaze, [0.29, 0.04, 0.29], [0, 0.78, 0]),
    part('handle', m.main, [0.17, 0.2, 0.2], [0.3, 0.76, 0], [0, 0, -Math.PI / 2]),
    part('handle', m.main, [0.17, 0.2, 0.2], [-0.3, 0.76, 0], [0, 0, Math.PI / 2]),
  ],
  // клетка: днище, прутья, обручи, купол с кольцом, птичка с крыльями и хвостом
  cage: m => [
    part('cyl', m.dark, [0.48, 0.07, 0.48], [0, 0.035, 0]),
    part('rim', m.gold, [0.45, 1, 0.45], [0, 0.08, 0]),
    part('rim', m.gold, [0.44, 1, 0.44], [0, 0.4, 0]),
    part('rim', m.gold, [0.44, 1, 0.44], [0, 0.72, 0]),
    part('dome', m.main, [0.44, 0.25, 0.44], [0, 0.72, 0]),
    part('ball', m.gold, 0.05, [0, 0.98, 0]),
    part('ring', m.gold, 0.1, [0, 1.08, 0]),
    ...around(12, a => part('cyl', m.main, [0.016, 0.68, 0.016], [Math.cos(a) * 0.43, 0.4, Math.sin(a) * 0.43])),
    part('cyl', m.gold, [0.012, 0.6, 0.012], [0, 0.3, 0], [Math.PI / 2, 0, 0]),   // жёрдочка
    part('ball', m.bird, [0.12, 0.1, 0.1], [0, 0.38, 0]),
    part('ball', m.bird, [0.1, 0.05, 0.05], [-0.02, 0.4, 0.08], [0, 0, 0.3]),   // крылья
    part('ball', m.bird, [0.1, 0.05, 0.05], [-0.02, 0.4, -0.08], [0, 0, 0.3]),
    part('cone', m.bird, [0.05, 0.14, 0.03], [-0.15, 0.36, 0], [0, 0, Math.PI / 2 + 0.5]),   // хвост
    part('ball', m.bird, 0.07, [0.1, 0.48, 0]),
    part('ball', m.dark, 0.015, [0.15, 0.5, 0.04]),
    part('ball', m.dark, 0.015, [0.15, 0.5, -0.04]),
    part('cone', m.beak, [0.025, 0.07, 0.025], [0.18, 0.48, 0], [0, 0, -Math.PI / 2]),
  ],
};

// высота модели в её единицах, для центровки
const heights = { coins: 0.4, ruby: 0.75, ingot: 0.7, crown: 0.8, vase: 1.13, cage: 1.2 };

export function buildLoot(type, mats, size) {
  const inner = new THREE.Group();
  inner.add(...models[type](mats));
  inner.position.y = -heights[type] / 2;
  const group = new THREE.Group();
  group.add(inner);
  group.scale.setScalar(size);
  group.userData.h = heights[type] * size;
  return group;
}
