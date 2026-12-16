// Мир: гоблин, враги, лут на полу, бонусы. Arcade physics только у гоблина, враги ходят по клеткам.
import { config as C } from './config.js';
import * as R from './rules.js';
import { parseLevel } from './level.js';
import { world } from './World3D.js';
import { sound } from './Sound.js';
import { session } from './Tutorial.js';
import { touch } from './Touch.js';

const T = C.tile, E = C.enemy, U = C.ui, COL = C.colors;
const center = (col, row) => ({ x: (col + 0.5) * T, y: (row + 0.5) * T });
const cell = p => [Math.floor(p.x / T), Math.floor(p.y / T)];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const distToBox = (p, box) =>
  Math.hypot(Math.max(Math.abs(p.x - box.x) - box.half, 0), Math.max(Math.abs(p.y - box.y) - box.half, 0));

export class GameScene extends Phaser.Scene {
  constructor() { super('game'); }

  create(data) {
    const L = parseLevel();
    Object.assign(this, {
      cols: L.cols, rows: L.rows, grid: L.grid,
      t: 0, lives: C.lives, bag: [], slot: null, done: false, over: false, k: 1,
      strongUntil: 0, fastUntil: 0, invulnUntil: 0, frozenUntil: 0, dash: null, dashReadyAt: 0, facing: 0,
      items: [], puddles: [], gateHit: new Map(), pulse: null,
    });
    this.buildMap();

    const start = center(...L.start);
    this.lastSafe = start;
    const maxHit = Math.max(...C.stages.map(s => s.hitbox));
    this.goblin = this.add.zone(start.x, start.y, maxHit, maxHit);
    this.physics.add.existing(this.goblin);
    this.physics.add.collider(this.goblin, this.layer, (_goblin, tile) => {
      if (C.gates[this.grid[tile.y][tile.x]]) this.gateHit.set(tile, this.t);
    });
    this.tot = R.totals(this.bag);
    this.setStage(R.stage(this.bagVolume()));

    this.lootTotal = L.loot.length;
    L.loot.forEach(({ type, col, row }, id) => {
      const origin = center(col, row);
      this.placeItem({ id, type, def: C.loot[type], origin, freeAt: 0 }, origin.x, origin.y, false);
    });
    this.pickups = L.bonuses.map(({ type, col, row }) => ({ type, ...center(col, row) }));
    this.enemies = L.enemies.map(({ type, route }) => {
      const points = route.map(p => center(...p));
      return {
        type, def: C.enemies[type], ...points[0], route: points, idx: 1 % points.length, facing: 0,
        state: 'patrol', carried: [], ignore: new Set(), loot: new Set(), path: [], pathAt: 0, pathKey: '',
        lastSeen: null, lostT: 0, spinT: 0, strikeAt: null, restUntil: 0, stunUntil: 0, slowUntil: 0,
      };
    });

    world.build(this);
    this.keys = this.input.keyboard.addKeys('W,A,S,D,SPACE,E,R,ONE,TWO,THREE,FOUR');

    // launch перезапускает уже идущую сцену: мешок и HUD обнуляются вместе с уровнем
    this.scene.launch('bag', {});
    this.scene.launch('hud', { note: data?.note });
    if (touch.on) this.scene.launch('touch', {});
    touch.reset();
  }

  // ---------- карта ----------

  // Тайлмап нужен только для коллизий Arcade, рисует мир World3D
  buildMap() {
    const kinds = Object.keys(COL.tiles);
    this.kindIndex = Object.fromEntries(kinds.map((kind, i) => [kind, i]));
    if (!this.textures.exists('tiles')) this.textures.createCanvas('tiles', kinds.length * T, T);
    this.map = this.make.tilemap({
      data: this.grid.map(row => row.map(kind => this.kindIndex[kind])), tileWidth: T, tileHeight: T,
    });
    this.layer = this.map.createLayer(0, this.map.addTilesetImage('tiles', 'tiles', T, T, 0, 0)).setVisible(false);
    this.layer.setCollision(this.kindIndex.wall);
  }

  kindAt(c, r) { return this.grid[r]?.[c] ?? 'wall'; }

  walkable(p) { const k = this.kindAt(...cell(p)); return k !== 'wall' && k !== 'pit'; }

  collapseBridge(c, r) {
    if (this.kindAt(c, r) !== 'bridge') return;
    this.grid[r][c] = 'pit';
    this.layer.putTileAt(this.kindIndex.pit, c, r);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.collapseBridge(c + dc, r + dr);
  }

  // ---------- мешок ----------

  // Единственное место, откуда берётся объём. Позже сюда можно подставить высоту кучи из BagScene.
  bagVolume() { return this.tot.volume; }

  setStage(id) {
    this.stage = id;
    this.hit = C.stages.find(s => s.id === id).hitbox;
    this.goblin.body.setSize(this.hit, this.hit);
    for (const kind in C.gates) this.layer.setCollision(this.kindIndex[kind], !R.canPass(kind, id));
  }

  box() { return { x: this.goblin.x, y: this.goblin.y, half: this.hit / 2 }; }

  placeItem(it, x, y, displaced) {
    Object.assign(it, { x, y, displaced });
    this.items.push(it);
  }

  takeFromFloor(it) {
    this.items.splice(this.items.indexOf(it), 1);
  }

  // предмет покидает мешок и падает на пол; если точка в стене или яме, падает под ноги
  dropItem(it, spot) {
    const p = this.walkable(spot) ? spot : this.goblin;
    it.freeAt = this.t + C.pickupCooldown;
    this.placeItem(it, p.x, p.y, true);
  }

  behind() {
    const g = this.goblin;
    const spot = { x: g.x - Math.cos(this.facing) * C.dropDistance, y: g.y - Math.sin(this.facing) * C.dropDistance };
    return this.walkable(spot) ? spot : { x: g.x, y: g.y };
  }

  // вызывает BagScene, когда предмет вытащили мышью за край панели
  throwItem(it) {
    const i = this.bag.indexOf(it);
    if (i < 0 || this.done || this.over) return;
    this.bag.splice(i, 1);
    this.dropItem(it, this.behind());
  }

  collect() {
    const box = this.box();
    for (const it of [...this.items]) {
      if (this.t < it.freeAt || distToBox(it, box) > C.pickupRadius) continue;
      this.takeFromFloor(it);
      this.enemies.forEach(e => { e.ignore.delete(it); e.loot.delete(it); });
      this.bag.push(it);
      this.scene.get('bag').addItem(it);
    }
    if (this.slot) return;
    const p = this.pickups.find(b => distToBox(b, box) <= C.pickupRadius);
    if (!p) return;
    this.slot = p.type;
    this.pickups.splice(this.pickups.indexOf(p), 1);
  }

  // ---------- гоблин ----------

  moveGoblin() {
    // g = центр тела, а не зона: позиция зоны отстаёт от физики на шаг, и рывок выходил длиннее
    const k = this.keys, body = this.goblin.body, g = body.center, fps = this.physics.world.fps;
    let ix = k.D.isDown - k.A.isDown, iy = k.S.isDown - k.W.isDown;
    if (!ix && !iy) { ix = touch.x; iy = touch.y; }   // джойстик, если клавиши не нажаты
    if (world.chase.on && (ix || iy)) {   // вид из-за спины: W вперёд от камеры, A/D вбок
      const a = world.chase.yaw, fw = -iy, rt = ix;
      [ix, iy] = [fw * Math.cos(a) - rt * Math.sin(a), fw * Math.sin(a) + rt * Math.cos(a)];
    }
    if (ix || iy) this.facing = Math.atan2(iy, ix);
    const strong = this.t < this.strongUntil, fast = this.t < this.fastUntil, w = this.tot.weight;
    this.k = R.speedFactor(w, strong);

    const wantDash = Phaser.Input.Keyboard.JustDown(k.SPACE) || touch.take('dash');
    if (this.t < this.frozenUntil) { body.setVelocity(0, 0); return; }
    if (wantDash && !this.dash && (fast || this.t >= this.dashReadyAt)) {
      this.dash = { x: g.x, y: g.y, dir: this.facing, dist: R.dashDist(w, strong), until: this.t + C.dash.duration + 2 / fps };
      this.dashReadyAt = this.t + C.dash.cooldown;
      this.invulnUntil = Math.max(this.invulnUntil, this.t + C.dash.invuln);
    }
    if (this.dash) {
      const d = this.dash, left = d.dist - Math.hypot(g.x - d.x, g.y - d.y);
      if (left > C.dash.epsilon && this.t < d.until) {
        // последний шаг короче, чтобы длина рывка не зависела от кадров
        const v = Math.min(d.dist / C.dash.duration, left * fps);
        body.setVelocity(Math.cos(d.dir) * v, Math.sin(d.dir) * v);
        return;
      }
      this.dash = null;
    }
    const v = ix || iy ? R.speed(w, strong, fast) : 0;
    body.setVelocity(Math.cos(this.facing) * v, Math.sin(this.facing) * v);
  }

  // весь хитбокс стоит на надёжном полу (не яма, не мост, не стена)
  safeBox(x, y) {
    const h = this.hit / 2;
    return [[0, 0], [-h, -h], [h, -h], [-h, h], [h, h]].every(([dx, dy]) => {
      const kind = this.kindAt(...cell({ x: x + dx, y: y + dy }));
      return kind !== 'pit' && kind !== 'bridge' && kind !== 'wall';
    });
  }

  checkGround() {
    if (this.dash) return;   // в рывке гоблин летит над ямами
    const body = this.goblin.body, g = body.center, [c, r] = cell(g);
    let kind = this.kindAt(c, r);
    if (kind === 'exit') {
      this.done = true;
      this.doneAt = this.time.now;
      body.setVelocity(0, 0);
      return;
    }
    if (kind === 'bridge' && !R.bridgeHolds(this.tot.weight, this.t < this.strongUntil)) {
      this.collapseBridge(c, r);
      this.toast('Мост рухнул');
      kind = 'pit';
    }
    if (kind === 'pit') {
      if (!this.loseLife('Упал в яму. Уровень заново')) return;
      body.reset(this.lastSafe.x, this.lastSafe.y);
      this.invulnUntil = this.t + C.hitInvuln;
      this.frozenUntil = this.t + C.fallPause;
    } else if (this.safeBox(g.x, g.y)) {
      this.lastSafe = { x: g.x, y: g.y };
    }
  }

  loseLife(note) {
    if (--this.lives > 0) return true;
    this.over = true;
    this.scene.restart({ note });
    return false;
  }

  hitGoblin(e) {
    const g = this.goblin, bagScene = this.scene.get('bag');
    for (const { id } of R.topItems(bagScene.pile(), e.def.knock)) {
      const it = this.bag.find(i => i.id === id);
      this.bag.splice(this.bag.indexOf(it), 1);
      bagScene.remove(id);
      if (it.def.fragile) { this.toast(`${it.def.name} разбилась`); continue; }
      e.loot.add(it);   // своё выбитое враг уносит, даже не глядя и даже если обычно на такое не зарится
      const a = Math.random() * Math.PI * 2;
      this.dropItem(it, { x: g.x + Math.cos(a) * C.scatterRadius, y: g.y + Math.sin(a) * C.scatterRadius });
    }
    const away = Math.atan2(g.y - e.y, g.x - e.x);
    for (let d = C.knockback; d > 0; d -= C.knockbackStep) {
      const x = g.x + Math.cos(away) * d, y = g.y + Math.sin(away) * d;
      if (this.safeBox(x, y)) { g.body.reset(x, y); break; }
    }
    this.dash = null;
    this.invulnUntil = this.t + C.hitInvuln;
    this.hitStop = C.hitStop;
    this.loseLife(`${e.def.name} отобрал последнюю жизнь. Уровень заново`);
  }

  useBonus() {
    if (!this.slot) return;
    const b = C.bonus[this.slot], g = this.goblin;
    if (this.slot === 'puddle') this.puddles.push({ ...this.behind(), until: this.t + b.life, slipped: new Set() });
    if (this.slot === 'slow') {
      for (const e of this.enemies) if (dist(e, g) <= b.radius) e.slowUntil = this.t + b.time;
      this.pulse = { x: g.x, y: g.y, r: b.radius, until: this.t + U.pulseTime };
    }
    if (this.slot === 'strength') this.strongUntil = this.t + b.time;
    if (this.slot === 'speed') this.fastUntil = this.t + b.time;
    this.toast(b.name);
    this.slot = null;
  }

  toast(text) { this.scene.get('hud').toast?.(text); }

  // ---------- враги ----------

  enemyPass(e, c, r) {
    const kind = this.kindAt(c, r);
    return kind !== 'wall' && kind !== 'pit' && (kind !== 'hole' || e.def.crawls) && (kind !== 'bridge' || e.def.bridges);
  }

  // отрезок шириной 2*half свободен по правилу pass(col, row)
  lineClear(a, b, half, pass) {
    const d = dist(a, b);
    if (d === 0) return true;
    const n = Math.ceil(d / E.rayStep), nx = (-(b.y - a.y) / d) * half, ny = ((b.x - a.x) / d) * half;
    for (let i = 0; i <= n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n, y = a.y + ((b.y - a.y) * i) / n;
      for (const s of half ? [-1, 0, 1] : [0]) if (!pass(...cell({ x: x + nx * s, y: y + ny * s }))) return false;
    }
    return true;
  }

  sees(e, p) {
    return R.inCone(e.x, e.y, e.facing, p.x, p.y) && this.lineClear(e, p, 0, (c, r) => this.kindAt(c, r) !== 'wall');
  }

  // Шаг к цели. true = пришёл (или подошёл так близко, как пускает карта).
  moveTo(e, target, speed, dt) {
    const pass = (c, r) => this.enemyPass(e, c, r), half = E.size / 2;
    let goal = target, direct = true;
    if (!this.lineClear(e, target, half, pass)) {
      const from = cell(e), to = cell(target), key = to.join();
      if (this.t >= e.pathAt || e.pathKey !== key) {
        e.path = R.findPath(this.cols, this.rows, pass, from, to).map(p => center(...p));
        e.pathAt = this.t + E.repath;
        e.pathKey = key;
      }
      while (e.path.length && dist(e, e.path[0]) <= E.arriveDist) e.path.shift();
      if (e.path.length) {
        // срезаем углы: идём к самой дальней из ближайших точек пути, до которой есть прямой проход
        for (let i = Math.min(e.path.length, E.lookahead) - 1; i > 0; i--) {
          if (this.lineClear(e, e.path[i], half, pass)) { e.path.splice(0, i); break; }
        }
        goal = e.path[0];
        direct = false;
      } else if (from.join() !== key) {
        return true;   // цель недостижима, стоим в ближайшей клетке
      }
    }
    const d = dist(e, goal);
    if (d > 0) {
      const m = Math.min(speed * dt, d);
      e.facing = Math.atan2(goal.y - e.y, goal.x - e.x);
      e.x += ((goal.x - e.x) / d) * m;
      e.y += ((goal.y - e.y) / d) * m;
    }
    return direct && dist(e, target) <= E.arriveDist;
  }

  startSearch(e, p) {
    Object.assign(e, { state: 'search', lastSeen: { x: p.x, y: p.y }, spinT: 0, strikeAt: null });
  }

  startChase(e) {
    Object.assign(e, { state: 'chase', lastSeen: { x: this.goblin.x, y: this.goblin.y }, lostT: 0 });
  }

  attack(e) {
    const d = distToBox(e, this.box());
    if (e.strikeAt === null) {
      if (d <= E.attackRadius && this.t >= e.restUntil) e.strikeAt = this.t + E.windup;
    } else if (this.t >= e.strikeAt) {
      e.strikeAt = null;
      e.restUntil = this.t + E.attackRest;
      if (d <= E.hitRadius && this.t >= this.invulnUntil) this.hitGoblin(e);
    }
  }

  updateEnemy(e, dt) {
    const g = this.goblin, t = this.t;
    for (const p of this.puddles) {
      if (p.slipped.has(e) || dist(p, e) > C.bonus.puddle.radius) continue;
      p.slipped.add(e);   // на одной луже враг падает один раз
      e.stunUntil = t + C.bonus.puddle.stun;
      e.strikeAt = null;
    }
    if (t < e.stunUntil) return;
    const speed = e.def.speed * (t < e.slowUntil ? C.bonus.slow.factor : 1);
    const sees = this.sees(e, g);
    const hears = this.noisy && dist(e, g) <= C.noiseRadius;

    // лут на полу важнее погони
    if (e.state !== 'fetch' && e.carried.length < e.def.carry) {
      const wanted = this.items
        .filter(i => i.displaced && !e.ignore.has(i) && (e.loot.has(i) || (R.enemyWants(e.type, i.def) && this.sees(e, i))))
        .sort((a, b) => dist(a, e) - dist(b, e))[0];
      if (wanted) Object.assign(e, { state: 'fetch', item: wanted, strikeAt: null });
    }

    switch (e.state) {
      case 'patrol':
        if (sees) this.startChase(e);
        else if (hears) this.startSearch(e, g);
        else if (this.moveTo(e, e.route[e.idx], speed, dt)) e.idx = (e.idx + 1) % e.route.length;
        break;

      case 'chase':
        if (sees) { e.lastSeen = { x: g.x, y: g.y }; e.lostT = 0; }
        else if ((e.lostT += dt) >= E.loseSightTime) { this.startSearch(e, e.lastSeen); break; }
        this.attack(e);
        if (this.over) return;
        if (!sees || distToBox(e, this.box()) > E.stopDist) this.moveTo(e, e.lastSeen, speed, dt);
        break;

      case 'search':
        if (sees) { this.startChase(e); break; }
        if (hears) { e.lastSeen = { x: g.x, y: g.y }; e.spinT = 0; }
        if (this.moveTo(e, e.lastSeen, speed, dt)) {
          e.facing += E.spinSpeed * dt;
          if ((e.spinT += dt) >= E.searchSpinTime) e.state = 'patrol';
        }
        break;

      case 'fetch':
        if (!this.items.includes(e.item)) { e.state = e.carried.length ? 'return' : 'patrol'; break; }
        if (!this.moveTo(e, e.item, speed, dt)) break;
        if (dist(e, e.item) <= E.pickupDist) {
          this.takeFromFloor(e.item);
          e.carried.push(e.item);
        } else {
          e.ignore.add(e.item);   // не дотянуться (за ямой или лазом)
        }
        e.state = e.carried.length ? 'return' : 'patrol';
        break;

      case 'return': {
        const it = e.carried[0];
        if (!it) { e.state = 'patrol'; break; }
        if (this.moveTo(e, it.origin, speed, dt)) {
          e.carried.shift();
          it.freeAt = 0;
          this.placeItem(it, e.x, e.y, false);
        }
        break;
      }
    }
  }

  // ---------- кадр ----------

  update(_time, delta) {
    const k = this.keys;
    if (Phaser.Input.Keyboard.JustDown(k.R) || touch.take('restart')) { this.scene.restart({}); return; }
    let dt = Math.min(delta / 1000, C.maxDt);
    if (this.hitStop > 0) { this.hitStop -= dt; dt = 0; }   // стоп-кадр после удара
    if (!this.done && !this.over && session.started && dt > 0) this.step(dt, k);   // до старта мир стоит под вступительным экраном
    if (!this.over) world.sync(this, this.done ? 0 : dt);
    if (!this.over) sound.sync(this);
  }

  step(dt, k) {
    const justDown = Phaser.Input.Keyboard.JustDown;
    this.t += dt;
    this.tot = R.totals(this.bag);
    this.noisy = this.bag.some(i => i.def.noisy);
    const stage = R.stage(this.bagVolume());
    if (stage !== this.stage) this.setStage(stage);

    this.moveGoblin();
    this.checkGround();
    if (this.over || this.done) return;
    this.collect();
    if (C.debugKeys) ['ONE', 'TWO', 'THREE', 'FOUR'].forEach((key, i) => { if (justDown(k[key])) this.slot = Object.keys(C.bonus)[i]; });
    if (justDown(k.E) || touch.take('bonus')) this.useBonus();
    for (const e of this.enemies) { this.updateEnemy(e, dt); if (this.over) return; }
    this.puddles = this.puddles.filter(p => p.until > this.t);
  }
}
