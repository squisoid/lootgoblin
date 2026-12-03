// Сенсорное управление: плавающий джойстик слева, кнопки рывка, бонуса и рестарта справа.
// Сцена ничего не меняет в игре сама: кладёт направление и нажатия в объект touch, GameScene их читает.
import { config as C } from './config.js';

const T = C.touch, H = C.ui.hud, viewW = C.screen.width - C.screen.panelWidth;

export const touch = {
  on: matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch'),
  x: 0, y: 0,                                  // направление бега, 0 в мёртвой зоне
  dash: false, bonus: false, restart: false,   // нажатия, GameScene снимает их через take
  take(name) { const v = this[name]; this[name] = false; return v; },
  reset() { this.x = this.y = 0; this.dash = this.bonus = this.restart = false; },
};

const buttons = ['dash', 'bonus', 'restart'];

export class TouchScene extends Phaser.Scene {
  constructor() { super('touch'); }

  create() {
    this.stick = null;          // { id, x, y } палец на джойстике
    this.pressed = new Map();   // id пальца -> кнопка
    this.gfx = this.add.graphics();
    this.icons = Object.fromEntries(buttons.map(b =>
      [b, this.add.text(T[b].x, T[b].y, T[b].icon, { fontFamily: C.ui.family, fontSize: `${T[b].r * T.iconSize}px`, fontStyle: 'bold', color: '#f0c860' }).setOrigin(0.5)]));

    this.input.on('pointerdown', this.down, this);
    this.input.on('pointermove', this.move, this);
    this.input.on('pointerup', this.up, this);
    this.input.on('pointerupoutside', this.up, this);
    this.scale.on('resize', () => touch.reset());
  }

  down(p) {
    const game = this.scene.get('game');
    if (game.done && this.time.now - game.doneAt >= T.endDelay) { touch.restart = true; return; }
    if (p.x >= viewW) return;   // панель мешка: там палец таскает лут
    const b = buttons.find(n => Math.hypot(p.x - T[n].x, p.y - T[n].y) <= T[n].r * 1.2);
    if (b) { touch[b] = true; this.pressed.set(p.id, b); return; }
    // палец джойстика, чей pointerup потерялся, не должен держать джойстик навсегда
    if (this.stick && !this.input.manager.pointers.some(q => q.id === this.stick.id && q.isDown)) this.stick = null;
    if (!this.stick && p.x < viewW * T.stick.zone) { this.stick = { id: p.id, x: p.x, y: p.y }; this.move(p); }
  }

  move(p) {
    const s = this.stick;
    if (!s || s.id !== p.id) return;
    const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy), m = Math.min(1, d / T.stick.r);
    touch.x = m > T.stick.dead ? dx / d : 0;
    touch.y = m > T.stick.dead ? dy / d : 0;
    s.kx = s.x + (d ? dx / d : 0) * m * T.stick.r;
    s.ky = s.y + (d ? dy / d : 0) * m * T.stick.r;
  }

  up(p) {
    this.pressed.delete(p.id);
    if (this.stick?.id === p.id) { this.stick = null; touch.x = touch.y = 0; }
  }

  update() {
    const g = this.gfx, s = this.stick, S = T.stick, game = this.scene.get('game');
    g.clear();
    const hide = game.done || !game.t;   // до старта под вступительным экраном и на финише кнопок нет
    for (const b of buttons) this.icons[b].setVisible(!hide && (b !== 'bonus' || Boolean(game.slot)));
    if (hide) return;
    // джойстик: призрак на месте по умолчанию, под пальцем там, где коснулись
    const bx = s ? s.x : S.x, by = s ? s.y : S.y;
    g.fillStyle(T.fill, T.fillAlpha).fillCircle(bx, by, S.r).lineStyle(T.line, H.edge, s ? 0.8 : 0.35).strokeCircle(bx, by, S.r);
    g.fillStyle(H.gold, s ? 0.85 : 0.4).fillCircle(s?.kx ?? bx, s?.ky ?? by, S.knob);
    const held = new Set(this.pressed.values());
    for (const b of buttons) {
      if (b === 'bonus' && !game.slot) continue;
      const B = T[b], on = held.has(b);
      g.fillStyle(T.fill, on ? T.pressAlpha : T.fillAlpha).fillCircle(B.x, B.y, B.r).lineStyle(T.line, H.edge, on ? 1 : 0.6).strokeCircle(B.x, B.y, B.r);
    }
    // перезарядка рывка: дуга по краю кнопки
    const ready = Math.min(1, 1 - (game.dashReadyAt - game.t) / C.dash.cooldown);
    if (ready < 1) g.lineStyle(T.line + 2, H.gold, 0.9).beginPath().arc(T.dash.x, T.dash.y, T.dash.r - T.line, -Math.PI / 2, -Math.PI / 2 + ready * Math.PI * 2).strokePath();
  }
}

// ни зума пальцами, ни выделения; на первом касании просим полный экран и альбомную ориентацию
if (touch.on) {
  document.body.classList.add('touch');
  addEventListener('pointerdown', () => {
    document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  }, { once: true });
}
