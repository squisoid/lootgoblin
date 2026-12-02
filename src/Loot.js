// Модели лута из примитивов Three.js. Каждая строится в своих единицах: основание на y = 0, ширина около 1.
// buildLoot масштабирует модель под объём предмета и центрирует по высоте, чтобы её можно было вращать и вставлять в мешок.
// Пропорции здесь, а не в config.js: это арт, не баланс.
import * as THREE from 'three';

const geo = {
  cyl: new THREE.CylinderGeometry(1, 1, 1, 20),
  ball: new THREE.SphereGeometry(1, 12, 8),
  dome: new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  cone: new THREE.ConeGeometry(1, 1, 8),
  band: new THREE.CylinderGeometry(1, 1, 1, 20, 1, true),
  ring: new THREE.TorusGeometry(1, 0.12, 6, 20),
  // огранка: площадка сверху, коронка и павильон конусом вниз
  gem: new THREE.LatheGeometry([[0, 0], [0.5, 0.45], [0.42, 0.62], [0.26, 0.7], [0, 0.7]].map(([x, y]) => new THREE.Vector2(x, y)), 8),
  // слиток: усечённая пирамида, сужается кверху
  bar: new THREE.CylinderGeometry(Math.SQRT1_2 * 0.75, Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4),
  vase: new THREE.LatheGeometry([[0, 0], [0.24, 0], [0.34, 0.12], [0.42, 0.35], [0.4, 0.55], [0.26, 0.75], [0.16, 0.88], [0.17, 0.96], [0.24, 1]]
    .map(([x, y]) => new THREE.Vector2(x, y)), 20),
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

// m: { main (цвет предмета), gold, gem, gem2, cushion, glaze, bird, beak }
const models = {
  // кучка монет: стопка, пара рассыпанных и одна на ребре
  coins: m => [
    ...[0, 1, 2, 3].map(i => part('cyl', m.main, [0.32, 0.07, 0.32], [0.04 * Math.sin(i * 2), 0.035 + i * 0.075, 0.04 * Math.cos(i * 3)])),
    part('cyl', m.main, [0.3, 0.07, 0.3], [0.42, 0.035, 0.12]),
    part('cyl', m.main, [0.3, 0.07, 0.3], [-0.3, 0.035, -0.35]),
    part('cyl', m.main, [0.3, 0.07, 0.3], [-0.38, 0.28, 0.2], [Math.PI / 2 - 0.3, 0.4, 0]),
  ],
  ruby: m => [part('gem', m.main, [1, 1, 1], [0, 0.08, 0], [0.35, 0, 0.2])],   // наклон: видны грани
  ingot: m => [
    part('bar', m.main, [1.6, 0.36, 0.7], [0, 0.18, 0]),
    part('bar', m.main, [1.1, 0.26, 0.5], [0.05, 0.49, 0], [0, 0.35, 0]),
  ],
  // обруч, зубцы с шариками, камни по ободу и бархатная шапка внутри
  crown: m => [
    part('band', m.main, [0.45, 0.32, 0.45], [0, 0.16, 0]),
    part('dome', m.cushion, [0.42, 0.38, 0.42], [0, 0.2, 0]),
    ...around(6, (a, i) => part('cone', m.main, [0.09, 0.3, 0.09], [Math.cos(a) * 0.43, 0.46, Math.sin(a) * 0.43])),
    ...around(6, a => part('ball', m.main, 0.055, [Math.cos(a) * 0.43, 0.63, Math.sin(a) * 0.43])),
    ...around(3, (a, i) => part('ball', i % 2 ? m.gem2 : m.gem, 0.07, [Math.cos(a + 0.5) * 0.46, 0.16, Math.sin(a + 0.5) * 0.46])),
    part('ball', m.gold, 0.07, [0, 0.6, 0]),
  ],
  vase: m => [
    part('vase', m.main, [1, 1.1, 1], [0, 0, 0]),
    part('band', m.glaze, [0.425, 0.06, 0.425], [0, 0.42, 0]),
    part('band', m.glaze, [0.29, 0.04, 0.29], [0, 0.78, 0]),
  ],
  // клетка с птичкой: днище, прутья, купол и кольцо сверху
  cage: m => [
    part('cyl', m.main, [0.45, 0.06, 0.45], [0, 0.03, 0]),
    part('band', m.main, [0.44, 0.04, 0.44], [0, 0.72, 0]),
    part('dome', m.main, [0.44, 0.25, 0.44], [0, 0.72, 0]),
    part('ring', m.gold, 0.1, [0, 1.06, 0]),
    ...around(10, a => part('cyl', m.main, [0.018, 0.7, 0.018], [Math.cos(a) * 0.43, 0.39, Math.sin(a) * 0.43])),
    part('cyl', m.gold, [0.012, 0.6, 0.012], [0, 0.3, 0], [Math.PI / 2, 0, 0]),   // жёрдочка
    part('ball', m.bird, [0.12, 0.1, 0.1], [0, 0.38, 0]),
    part('ball', m.bird, 0.07, [0.1, 0.48, 0]),
    part('cone', m.beak, [0.025, 0.07, 0.025], [0.18, 0.48, 0], [0, 0, -Math.PI / 2]),
  ],
};

// высота модели в её единицах, для центровки
const heights = { coins: 0.4, ruby: 0.7, ingot: 0.62, crown: 0.7, vase: 1.1, cage: 1.12 };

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
