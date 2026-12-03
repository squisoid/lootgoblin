// Самопроверка правил и уровня: node src/rules.check.mjs
import assert from 'node:assert/strict';
import { config as C } from './config.js';
import * as R from './rules.js';
import { parseLevel } from './level.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

// скорость и рывок от веса
near(R.speedFactor(0), 1);
near(R.speed(0), 240);
near(R.speedFactor(14), 0.44);
near(R.speed(14), 240 * 0.44);
near(R.speedFactor(25), 0.4);
near(R.speedFactor(100), 0.4);
near(R.dashDist(0), 160);
near(R.dashDist(15), 64);
near(R.speedFactor(100, true), 1);                       // супер-сила
near(R.speed(0, false, true), 240 * C.bonus.speed.factor);

// стадия от объёма и проходимость
assert.deepEqual([0, 5, 6, 10, 11, 28].map(R.stage), ['S', 'S', 'M', 'M', 'L', 'L']);
assert.deepEqual(['S', 'M', 'L'].map(s => R.canPass('hole', s)), [true, false, false]);
assert.deepEqual(['S', 'M', 'L'].map(s => R.canPass('door', s)), [true, true, false]);

// мост
assert.equal(R.bridgeHolds(8), true);
assert.equal(R.bridgeHolds(9), false);
assert.equal(R.bridgeHolds(30, true), true);
assert.deepEqual([0, 6, 8, 9].map(w => R.bridgeState(w)), ['ok', 'cracked', 'cracked', 'break']);

// при ударе вылетают верхние предметы кучи (наименьший y)
const pile = [{ id: 'bottom', y: 600 }, { id: 'top', y: 120 }, { id: 'mid', y: 300 }];
assert.deepEqual(R.topItems(pile, 2).map(p => p.id), ['top', 'mid']);
assert.deepEqual(R.topItems(pile, 1).map(p => p.id), ['top']);
assert.equal(R.topItems([], 2).length, 0);

// что подбирают враги, звёзды, конус
assert.equal(R.enemyWants('guard', C.loot.coins), true);
assert.equal(R.enemyWants('runner', C.loot.coins), false);
assert.equal(R.enemyWants('runner', C.loot.ingot), true);
assert.deepEqual([0, 200, 449, 450, 700, 860].map(R.stars), [0, 1, 1, 2, 3, 3]);
assert.equal(R.inCone(0, 0, 0, 100, 0), true);
assert.equal(R.inCone(0, 0, 0, 100, 100), false);        // 45° при полуугле 35°
assert.equal(R.inCone(0, 0, 0, -100, 0), false);
assert.equal(R.inCone(0, 0, 0, 300, 0), false);          // дальше 220

// поиск пути: обход стены и ближайшая точка, если цель недостижима
const open = ['.....', '.###.', '.....'];
const pass = (c, r) => open[r][c] === '.';
assert.equal(R.findPath(5, 3, pass, [2, 0], [2, 2]).length, 6);
assert.deepEqual(R.findPath(3, 1, (c) => c !== 1, [0, 0], [2, 0]), []);

// уровень: состав по спеке
const L = parseLevel();
const count = type => L.loot.filter(l => l.type === type).length;
assert.deepEqual(
  ['coins', 'ruby', 'ingot', 'crown', 'vase', 'cage'].map(count),
  [10, 3, 2, 1, 2, 1],
);
assert.deepEqual(R.totals(L.loot.map(l => ({ def: C.loot[l.type] }))), { weight: 32, volume: 28, value: 860 });
assert.equal(L.bonuses.length, 2);
assert.equal(L.enemies.filter(e => e.type === 'guard').length, 3);
assert.equal(L.enemies.filter(e => e.type === 'runner').length, 2);
const kinds = new Set(L.grid.flat());
for (const k of ['hole', 'door', 'bridge', 'pit', 'exit']) assert.ok(kinds.has(k), `нет тайла ${k}`);
assert.ok(L.start, 'нет старта');

// маршруты стоят на полу, выход достижим в обход (без моста, лазов, дверей и рывка)
const at = (c, r) => L.grid[r]?.[c];
for (const e of L.enemies) for (const [c, r] of e.route) assert.equal(at(c, r), 'floor', `маршрут ${e.type} в ${c},${r}`);
const walk = (c, r) => ['floor', 'exit'].includes(at(c, r));
const exit = L.grid.flatMap((row, r) => row.map((k, c) => [k, c, r])).find(([k]) => k === 'exit').slice(1);
assert.deepEqual(R.findPath(L.cols, L.rows, walk, L.start, exit).at(-1), exit);

// яма для рывка: самая узкая полоса ям перелетается налегке и не перелетается с весом 15
const pitRuns = L.grid.flatMap(row => row.join(',').match(/pit(,pit)*/g) ?? []).map(run => run.split(',').length);
const pitWidth = Math.min(...pitRuns) * C.tile;
assert.ok(R.dashDist(0) > pitWidth && R.dashDist(15) < pitWidth, `яма ${pitWidth}px`);

console.log('rules.check: ok');
