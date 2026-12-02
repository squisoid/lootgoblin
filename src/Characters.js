// Персонажи из примитивов Three.js и их процедурная анимация.
// Вперёд смотрит +x, вверх +y, единица = тайл. Пропорции моделей здесь, а не в config.js: это арт, не баланс.
// Части с суставами (ноги, руки) висят на группах-шарнирах, pose() поворачивает шарниры.
import * as THREE from 'three';

const geo = {
  box: new THREE.BoxGeometry(1, 1, 1),
  ball: new THREE.SphereGeometry(1, 14, 10),
  cone: new THREE.ConeGeometry(1, 1, 10),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
};

const HALF_PI = Math.PI / 2;

function part(shape, material, scale, pos = [0, 0, 0], rot = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geo[shape], material);
  mesh.scale.set(...scale);
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  mesh.castShadow = true;
  return mesh;
}

function joint(pos, ...children) {
  const group = new THREE.Group();
  group.position.set(...pos);
  group.add(...children);
  return group;
}

function assemble({ legs, arms, body, spear = null }) {
  const root = new THREE.Group();
  root.add(...legs, body);
  return { root, legs, arms, body, spear };
}

// m: { skin, cloth, dark, eye }
export function buildGoblin(m) {
  const leg = z => joint([0, 0.22, z], part('box', m.dark, [0.1, 0.22, 0.1], [0, -0.11, 0]));
  const arm = z => joint([0, 0.45, z], part('box', m.skin, [0.07, 0.22, 0.07], [0, -0.1, 0]));
  const earTilt = HALF_PI - 0.35;
  const head = joint([0.02, 0.6, 0],
    part('ball', m.skin, [0.15, 0.14, 0.15]),
    part('cone', m.skin, [0.035, 0.14, 0.035], [0.17, -0.01, 0], [0, 0, -HALF_PI]),          // нос
    part('cone', m.skin, [0.05, 0.24, 0.025], [-0.02, 0.04, 0.2], [earTilt, 0, 0]),           // уши
    part('cone', m.skin, [0.05, 0.24, 0.025], [-0.02, 0.04, -0.2], [-earTilt, 0, 0]),
    part('ball', m.eye, [0.025, 0.025, 0.025], [0.13, 0.03, 0.06]),
    part('ball', m.eye, [0.025, 0.025, 0.025], [0.13, 0.03, -0.06]),
  );
  const arms = [arm(0.19), arm(-0.19)];
  const body = joint([0, 0, 0],
    part('box', m.cloth, [0.22, 0.27, 0.3], [0, 0.35, 0]),
    part('box', m.dark, [0.23, 0.04, 0.31], [0, 0.25, 0]),                                    // пояс
    head, ...arms);
  return assemble({ legs: [leg(0.08), leg(-0.08)], arms, body });
}
export const goblinBack = 0.11;   // половина толщины туловища: мешок висит за ней

// m: { main (цвет врага), armor, dark, skin, wood, eye }
export function buildGuard(m) {
  const leg = z => joint([0, 0.3, z], part('box', m.dark, [0.12, 0.3, 0.12], [0, -0.15, 0]));
  const spear = joint([0, -0.24, 0],
    part('cyl', m.wood, [0.02, 1.1, 0.02], [0, 0.3, 0]),
    part('cone', m.armor, [0.045, 0.14, 0.045], [0, 0.9, 0]),
  );
  const armL = joint([0, 0.58, 0.23],
    part('box', m.armor, [0.09, 0.26, 0.09], [0, -0.12, 0]),
    part('box', m.armor, [0.05, 0.32, 0.26], [0.04, -0.2, 0.06]),                              // щит
  );
  const armR = joint([0, 0.58, -0.23], part('box', m.armor, [0.09, 0.26, 0.09], [0, -0.12, 0]), spear);
  const body = joint([0, 0, 0],
    part('box', m.armor, [0.26, 0.32, 0.38], [0, 0.46, 0]),
    part('box', m.main, [0.28, 0.3, 0.2], [0, 0.42, 0]),                                       // накидка
    part('ball', m.skin, [0.12, 0.12, 0.12], [0.01, 0.74, 0]),
    part('cyl', m.armor, [0.135, 0.1, 0.135], [0, 0.79, 0]),                                   // шлем
    part('cone', m.armor, [0.14, 0.14, 0.14], [0, 0.91, 0]),
    part('box', m.eye, [0.01, 0.02, 0.12], [0.13, 0.76, 0]),                                   // прорезь
    armL, armR);
  return assemble({ legs: [leg(0.09), leg(-0.09)], arms: [armL, armR], body, spear });
}

// m: { main (цвет врага), dark, armor, eye }
export function buildRunner(m) {
  const leg = z => joint([0, 0.28, z], part('box', m.dark, [0.08, 0.28, 0.08], [0, -0.14, 0]));
  const arm = (z, ...extra) => joint([0, 0.52, z], part('box', m.main, [0.07, 0.24, 0.07], [0, -0.11, 0]), ...extra);
  const dagger = part('box', m.armor, [0.16, 0.025, 0.035], [0.08, -0.23, 0]);
  const arms = [arm(0.17), arm(-0.17, dagger)];
  const body = joint([0, 0, 0],
    part('box', m.main, [0.2, 0.28, 0.26], [0, 0.42, 0]),
    part('box', m.main, [0.03, 0.38, 0.28], [-0.12, 0.4, 0]),                                  // плащ
    part('cone', m.main, [0.15, 0.32, 0.15], [0, 0.7, 0]),                                     // капюшон
    part('ball', m.dark, [0.09, 0.09, 0.09], [0.06, 0.64, 0]),
    part('ball', m.eye, [0.02, 0.02, 0.02], [0.13, 0.65, 0.035]),
    part('ball', m.eye, [0.02, 0.02, 0.02], [0.13, 0.65, -0.035]),
    ...arms);
  return assemble({ legs: [leg(0.07), leg(-0.07)], arms, body });
}

// Тоже процедурно: амплитуды в радианах и тайлах
const LEG_SWING = 0.7, ARM_SWING = 0.5, BOB = 0.04, PULL = 0.9, THRUST = 1.4;

// phase: фаза шага, move: 0..1 насколько идёт, windup и strike: 0..1 замах и удар оружейной рукой (arms[1])
export function pose(ch, { phase = 0, move = 0, windup = 0, strike = 0 }) {
  const swing = Math.sin(phase) * move;
  ch.legs[0].rotation.z = swing * LEG_SWING;
  ch.legs[1].rotation.z = -swing * LEG_SWING;
  ch.arms[0].rotation.z = -swing * ARM_SWING;
  const attack = Math.max(windup, strike);
  // замах уводит руку назад, удар выбрасывает вперёд; копьё на ударе ложится горизонтально вперёд
  ch.arms[1].rotation.z = swing * ARM_SWING * (1 - attack) - windup * PULL + strike * THRUST;
  if (ch.spear) ch.spear.rotation.z = attack * (-HALF_PI - ch.arms[1].rotation.z);
  ch.body.position.y = Math.abs(Math.cos(phase)) * move * BOB;
}

// одна и та же модель с одним материалом на все части: для «рентгена» за стенами
export function withMaterial(build, material) {
  return build(new Proxy({}, { get: () => material }));
}

export function setRenderOrder(ch, order) {
  ch.root.traverse(o => { o.renderOrder = order; });
}
