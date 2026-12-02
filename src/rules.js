// Чистые правила игры. Без Phaser, проверяются через node src/rules.check.mjs.
import { config as C } from './config.js';

export const totals = items => items.reduce(
  (t, { def }) => ({ weight: t.weight + def.weight, volume: t.volume + def.volume, value: t.value + def.value }),
  { weight: 0, volume: 0, value: 0 },
);

// strong = действует супер-сила: вес не замедляет
export const speedFactor = (weight, strong = false) =>
  strong ? 1 : Math.max(C.minSpeedFactor, 1 - weight / C.weightCap);

export const speed = (weight, strong = false, fast = false) =>
  C.baseSpeed * speedFactor(weight, strong) * (fast ? C.bonus.speed.factor : 1);

export const dashDist = (weight, strong = false) => C.baseDashDist * speedFactor(weight, strong);

export const stage = volume => C.stages.find(s => volume <= s.maxVolume).id;

export const canPass = (gate, stageId) => C.gates[gate].includes(stageId);

export const bridgeHolds = (weight, strong = false) => strong || weight <= C.bridgeMaxWeight;

export const bridgeState = (weight, strong = false) =>
  !bridgeHolds(weight, strong) ? 'break' : !strong && weight >= C.bridgeWarnWeight ? 'cracked' : 'ok';

// pile: [{ id, y }] из панели мешка. Верхние = с наименьшим y.
export const topItems = (pile, n) => [...pile].sort((a, b) => a.y - b.y).slice(0, n);

export const enemyWants = (enemyType, lootDef) => lootDef.value >= C.enemies[enemyType].minValue;

export const stars = score => C.stars.filter(threshold => score >= threshold).length;

export function inCone(ex, ey, facing, tx, ty) {
  const dx = tx - ex, dy = ty - ey;
  if (Math.hypot(dx, dy) > C.enemy.viewDist) return false;
  const diff = Math.atan2(dy, dx) - facing;
  const wrapped = Math.atan2(Math.sin(diff), Math.cos(diff));
  return Math.abs(wrapped) <= (C.enemy.fovDeg * Math.PI) / 360;
}

// BFS по клеткам. Возвращает клетки от следующей после from до to.
// Если to недостижима, ведёт к ближайшей к ней достижимой клетке.
export function findPath(cols, rows, pass, from, to) {
  const key = (c, r) => r * cols + c;
  const start = key(...from);
  const prev = new Map([[start, start]]);
  const queue = [from];
  let best = from, bestD = Infinity;
  for (let i = 0; i < queue.length; i++) {
    const [c, r] = queue[i];
    const d = (c - to[0]) ** 2 + (r - to[1]) ** 2;
    if (d < bestD) { best = queue[i]; bestD = d; }
    if (d === 0) break;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || prev.has(key(nc, nr)) || !pass(nc, nr)) continue;
      prev.set(key(nc, nr), key(c, r));
      queue.push([nc, nr]);
    }
  }
  const path = [];
  for (let k = key(...best); k !== start; k = prev.get(k)) path.unshift([k % cols, Math.floor(k / cols)]);
  return path;
}
