// HUD поверх игрового поля: плашка с жизнями, счётом, весом и рывком, слот бонуса, активные бонусы,
// всплывающие сообщения, подсказки, вступительный экран и экран финиша. Только читает состояние GameScene.
import { config as C } from './config.js';
import * as R from './rules.js';
import { world } from './World3D.js';
import { session, intro, tips } from './Tutorial.js';
import { touch } from './Touch.js';

const U = C.ui, H = U.hud, B = H.bar;
const viewW = C.screen.width - C.screen.panelWidth;
const css = c => '#' + c.toString(16).padStart(6, '0');
export const font = (size, color = H.text, fontStyle = 'bold') => ({ fontFamily: U.family, fontSize: `${size}px`, fontStyle, color: css(color) });

// тёмная плашка с золотой каймой: общий стиль HUD и панели мешка
export function plate(gfx, x, y, w, h, edge = H.edge) {
  gfx.fillStyle(H.fill, H.fillAlpha).fillRoundedRect(x, y, w, h, H.radius);
  gfx.lineStyle(H.line, edge, H.edgeAlpha).strokeRoundedRect(x, y, w, h, H.radius);
}

const Col = Phaser.Display.Color;
function mix(a, b, t) {
  const c = Col.Interpolate.ColorWithColor(Col.ValueToColor(a), Col.ValueToColor(b), 1, Phaser.Math.Clamp(t, 0, 1));
  return Col.GetColor(c.r, c.g, c.b);
}

export class HudScene extends Phaser.Scene {
  constructor() { super('hud'); }

  create(data) {
    const { x, y, w, h, inset } = H, left = x + inset, right = x + w - inset;
    plate(this.add.graphics(), x, y, w, h);

    this.hearts = Array.from({ length: C.lives }, (_, i) =>
      this.add.text(left + H.heart / 2 + i * H.heartGap, y + inset + H.heart / 2, '♥', font(H.heart, H.heartColor)).setOrigin(0.5));
    this.score = this.add.text(right, y + inset - 6, '0', font(H.score, H.gold)).setOrigin(1, 0);
    this.scoreLabel = this.add.text(0, y + inset + 4, 'счёт', font(H.small, H.dim, 'normal')).setOrigin(1, 0);

    const caption = (yy, text) => [
      this.add.text(left, yy - 4, text, font(H.small, H.text, 'normal')).setOrigin(0, 1),
      this.add.text(right, yy - 4, '', font(H.small, H.dim, 'normal')).setOrigin(1, 1),
    ];
    [this.weightText, this.speedText] = caption(y + B.weightY, '');
    [, this.dashState] = caption(y + B.dashY, 'Рывок  [Space]');
    this.bridgeTick = this.add.text(0, y + B.weightY + B.h + 1, 'мост', font(H.small - 3, H.dim, 'normal')).setOrigin(0.5, 0);
    this.bars = this.add.graphics();

    // слот бонуса справа от плашки
    const S = H.slot, sx = x + w + S.gap;
    this.slotBox = this.add.graphics();
    this.slotRect = { x: sx, y, w: S.size, h: S.size };
    this.add.text(sx + 7, y + 5, 'E', font(H.small, H.gold)).setOrigin(0, 0);
    this.slotIcon = this.add.text(sx + S.size / 2, y + S.size / 2 - 4, '', font(S.icon, C.colors.bonus)).setOrigin(0.5);
    this.slotName = this.add.text(sx + S.size / 2, y + S.size - 6, '', font(H.small - 2, H.text, 'normal')).setOrigin(0.5, 1);
    this.slotType = undefined;

    // активные бонусы под плашкой
    this.effects = this.add.graphics();
    this.effectText = ['strength', 'speed'].map(() => this.add.text(0, 0, '', font(H.small, H.text)).setOrigin(0, 0.5));

    this.fps = this.add.text(viewW - U.pad, touch.on ? U.pad + C.touch.restart.r * 2 + U.pad : U.pad, '', { ...U.font, align: 'right', wordWrap: { width: U.fpsWidth } }).setOrigin(1, 0);
    this.fpsAt = 0;
    if (!touch.on) this.add.text(U.pad, C.screen.height - U.pad, 'WASD бег · Space рывок · E бонус · мышью вытащи предмет из мешка · C осмотр (стрелки) · V вид из-за спины · M звук · R заново',
      font(H.small, H.dim, 'normal')).setOrigin(0, 1);

    this.toastBg = this.add.graphics();
    this.toastText = this.add.text(0, 0, '', font(H.toastSize)).setOrigin(0.5);
    this.toastBox = this.add.container(viewW / 2, U.toastY, [this.toastBg, this.toastText]).setAlpha(0);

    // карточка подсказки внизу игрового поля
    const P = H.tip;
    this.tipBg = this.add.graphics();
    this.tipIcon = this.add.text(0, 0, '?', font(P.icon, H.gold)).setOrigin(0.5);
    this.tipText = this.add.text(0, 0, '', { ...font(P.size, H.text, 'normal'), wordWrap: { width: P.wrap } }).setOrigin(0, 0.5);
    this.tipBox = this.add.container(viewW / 2, P.y, [this.tipBg, this.tipIcon, this.tipText]).setAlpha(0);
    this.tipQueue = [];
    this.tipUntil = 0;

    this.shown = { lives: C.lives, score: 0 };
    this.ended = false;
    if (data?.note) this.toast(data.note, H.bad);
    if (!session.started) this.showIntro();
  }

  // вступительный экран поверх всего, включая мешок. Мир под ним стоит, пока игрок не нажмёт клавишу или не кликнет
  showIntro() {
    const I = H.intro, W = C.screen.width, Hh = C.screen.height;
    const shade = this.add.rectangle(0, 0, W, Hh, 0x000000, I.dim).setOrigin(0);
    const parts = [];
    let y = 0;
    const add = (obj, gap) => { obj.setY(y + obj.height * obj.originY); y += obj.height + gap; parts.push(obj); return obj; };
    add(this.add.text(0, 0, intro.title, font(I.title, H.gold)).setOrigin(0.5, 0), 2);
    add(this.add.text(0, 0, intro.subtitle, font(I.subtitle, H.text, 'normal')).setOrigin(0.5, 0), I.ruleGap * 2);
    const left = -I.wrap / 2;
    for (const [icon, text] of intro.rules) {
      const line = this.add.text(left + I.icon + 10, 0, text, { ...font(I.rule, H.text, 'normal'), wordWrap: { width: I.wrap - I.icon - 10 } }).setOrigin(0, 0);
      add(line, I.ruleGap);
      parts.push(this.add.text(left + I.icon / 2, line.y + I.rule * 0.65, icon, font(I.icon * 0.75, H.gold)).setOrigin(0.5));
    }
    y += I.ruleGap;
    add(this.add.text(0, 0, intro.controls, font(I.controls, H.dim, 'normal')).setOrigin(0.5, 0), I.ruleGap * 2);
    const start = add(this.add.text(0, 0, intro.start, font(I.subtitle, H.gold)).setOrigin(0.5, 0), 0);
    this.tweens.add({ targets: start, alpha: 0.35, duration: H.end.blink, yoyo: true, repeat: -1 });

    const pad = I.ruleGap * 3, h = y + pad * 2, bg = this.add.graphics();
    plate(bg, -I.w / 2, -pad, I.w, h);
    const box = this.add.container(W / 2, (Hh - h) / 2 + pad, [bg, ...parts]);

    const go = () => {
      if (session.started) return;
      session.started = true;
      touch.reset();
      this.scene.get('game').input.keyboard.resetKeys();   // клавиша старта не должна сработать как рывок или бонус
      this.tweens.add({ targets: [box, shade], alpha: 0, duration: I.fade, onComplete: () => { box.destroy(); shade.destroy(); } });
    };
    this.input.keyboard.once('keydown', go);
    this.input.once('pointerdown', go);
  }

  // подсказки: каждая один раз за сессию, по очереди, когда механика впервые становится важна
  updateTips(g) {
    const P = H.tip, now = this.time.now, gc = g.goblin.body.center, T = C.tile;
    const near = (kind, tiles) => {
      const c0 = Math.floor(gc.x / T), r0 = Math.floor(gc.y / T), n = Math.ceil(tiles);
      for (let r = r0 - n; r <= r0 + n; r++) for (let c = c0 - n; c <= c0 + n; c++) {
        if (g.kindAt(c, r) === kind && Math.hypot((c + 0.5) * T - gc.x, (r + 0.5) * T - gc.y) <= tiles * T) return true;
      }
      return false;
    };
    for (const tip of tips) {
      if (session.seen.has(tip.id) || !tip.when(g, near)) continue;
      session.seen.add(tip.id);
      this.tipQueue.push(typeof tip.text === 'function' ? tip.text(g) : tip.text);
    }
    if (now < this.tipUntil || !this.tipQueue.length) return;
    this.showTip(this.tipQueue.shift());
    this.tipUntil = now + (P.time + P.gap) * 1000;
  }

  showTip(text) {
    const P = H.tip;
    this.tipText.setText(text);
    const w = P.icon + this.tipText.width + P.pad * 3, h = Math.max(P.icon, this.tipText.height) + P.pad * 2;
    this.tipIcon.setX(-w / 2 + P.pad + P.icon / 2);
    this.tipText.setX(-w / 2 + P.pad * 2 + P.icon);
    this.tipBg.clear();
    plate(this.tipBg, -w / 2, -h / 2, w, h, H.gold);
    this.tweens.killTweensOf(this.tipBox);
    this.tipBox.setAlpha(0).setY(P.y + H.toastRise);
    this.tweens.add({ targets: this.tipBox, alpha: 1, y: P.y, duration: H.toastIn, ease: 'Back.Out' });
    this.tweens.add({ targets: this.tipBox, alpha: 0, delay: P.time * 1000, duration: H.toastOut });
  }

  toast(text, edge = H.edge) {
    this.toastText.setText(text);
    const w = this.toastText.width + H.toastPad * 2, h = this.toastText.height + H.toastPad;
    this.toastBg.clear();
    plate(this.toastBg, -w / 2, -h / 2, w, h, edge);
    this.tweens.killTweensOf(this.toastBox);
    this.toastHide?.remove();
    this.toastBox.setAlpha(0).setY(U.toastY - H.toastRise);
    this.tweens.add({ targets: this.toastBox, alpha: 1, y: U.toastY, duration: H.toastIn, ease: 'Back.Out' });
    this.toastHide = this.time.delayedCall(U.toastTime * 1000, () =>
      this.tweens.add({ targets: this.toastBox, alpha: 0, duration: H.toastOut }));
  }

  pop(target) {
    this.tweens.killTweensOf(target);
    target.setScale(H.pop);
    this.tweens.add({ targets: target, scale: 1, duration: H.popTime, ease: 'Back.Out' });
  }

  bar(x, y, w, frac, color) {
    this.bars.fillStyle(H.track, 1).fillRoundedRect(x, y, w, B.h, B.h / 2);
    if (frac > 0) this.bars.fillStyle(color, 1).fillRoundedRect(x, y, Math.max(B.h, w * Math.min(1, frac)), B.h, B.h / 2);
  }

  update() {
    if (this.time.now >= this.fpsAt) {
      this.fpsAt = this.time.now + U.fpsEvery * 1000;
      const info = world.renderer.info.render;
      const size = `${world.renderer.domElement.width}×${world.renderer.domElement.height}`;
      this.fps.setText([
        `FPS ${Math.round(this.game.loop.actualFps)} · 3D ${(world.cpuMs ?? 0).toFixed(1)} мс · ${info.calls} draw`,
        `${size} · DPR ${devicePixelRatio} · качество ${world.quality.name}`,
        world.gpu,
      ]);
    }
    const g = this.scene.get('game');
    if (!g.tot) return;
    if (session.started && !g.done) this.updateTips(g);
    const { x, y, w, inset } = H, left = x + inset, barW = w - inset * 2;

    // жизни и счёт
    this.hearts.forEach((heart, i) => heart.setColor(css(i < g.lives ? H.heartColor : H.track)));
    if (g.lives < this.shown.lives) this.pop(this.hearts[g.lives]);
    const value = g.tot.value;
    if (value !== this.shown.score) {
      this.score.setText(String(value));
      if (value > this.shown.score) this.pop(this.score);
    }
    this.scoreLabel.setX(this.score.x - this.score.width - 6);
    this.shown = { lives: g.lives, score: value };

    // вес: цвет полоски от зелёного (полная скорость) к красному (минимальная)
    this.bars.clear();
    const slow = (1 - g.k) / (1 - C.minSpeedFactor);
    this.weightText.setText(`Вес ${g.tot.weight} / ${C.weightCap}`);
    this.speedText.setText(`скорость ${Math.round(g.k * 100)}%`);
    this.bar(left, y + B.weightY, barW, g.tot.weight / C.weightCap, mix(H.good, H.bad, slow));
    const tickX = left + barW * (C.bridgeMaxWeight / C.weightCap);
    this.bars.fillStyle(B.tick, 0.8).fillRect(tickX - 1, y + B.weightY - 2, 2, B.h + 4);
    this.bridgeTick.setX(tickX);

    // рывок
    const fast = g.t < g.fastUntil;
    const ready = fast ? 1 : Phaser.Math.Clamp(1 - (g.dashReadyAt - g.t) / C.dash.cooldown, 0, 1);
    this.dashState.setText(ready >= 1 ? 'готов' : '');
    this.bar(left, y + B.dashY, barW, ready, ready >= 1 ? C.colors.fast : mix(H.track, C.colors.fast, 0.5));

    // слот бонуса
    const r = this.slotRect;
    this.slotBox.clear();
    plate(this.slotBox, r.x, r.y, r.w, r.h, g.slot ? C.colors.bonus : H.edge);
    if (g.slot !== this.slotType) {
      this.slotType = g.slot;
      this.slotIcon.setText(g.slot ? C.bonus[g.slot].label : '·').setColor(css(g.slot ? C.colors.bonus : H.dim));
      this.slotName.setText(g.slot ? C.bonus[g.slot].name : 'пусто');
      if (g.slot) this.pop(this.slotIcon);
    }

    // активные бонусы: полоска тает до конца действия
    this.effects.clear();
    const E = H.effect;
    let ey = y + H.h + E.gap;
    [['strength', g.strongUntil, C.colors.strong], ['speed', g.fastUntil, C.colors.fast]].forEach(([id, until, color], i) => {
      const text = this.effectText[i], rest = until - g.t;
      text.setVisible(rest > 0);
      if (rest <= 0) return;
      this.effects.fillStyle(H.fill, H.fillAlpha).fillRoundedRect(x, ey, E.w, E.h, E.h / 2);
      this.effects.fillStyle(color, 0.85).fillRoundedRect(x, ey, Math.max(E.h, E.w * rest / C.bonus[id].time), E.h, E.h / 2);
      text.setPosition(x + 10, ey + E.h / 2).setText(`${C.bonus[id].name}  ${rest.toFixed(1)} с`);
      ey += E.h + E.gap;
    });

    if (g.done && !this.ended) {
      this.ended = true;
      this.showEnd(g);
    }
  }

  showEnd(g) {
    const E = H.end, value = g.tot.value, n = R.stars(value);
    const shade = this.add.rectangle(0, 0, viewW, C.screen.height, 0x000000).setOrigin(0).setAlpha(0);
    this.tweens.add({ targets: shade, alpha: E.dim, duration: H.toastIn });

    const bg = this.add.graphics();
    plate(bg, -E.w / 2, -E.h / 2, E.w, E.h);
    const top = -E.h / 2;
    const title = this.add.text(0, top + 50, 'Выход!', font(E.title, H.gold)).setOrigin(0.5);
    const stars = C.stars.map((threshold, i) => {
      const sx = (i - (C.stars.length - 1) / 2) * E.starGap;
      const star = this.add.text(sx, top + 130, '★', font(E.star, i < n ? H.gold : H.track)).setOrigin(0.5).setScale(0);
      const need = this.add.text(sx, top + 172, String(threshold), font(H.small, i < n ? H.text : H.dim, 'normal')).setOrigin(0.5, 0);
      this.tweens.add({ targets: star, scale: 1, delay: E.starDelay * (i + 1), duration: H.popTime, ease: 'Back.Out' });
      return [star, need];
    }).flat();
    const score = this.add.text(0, top + 215, 'Счёт 0', font(E.line + 6, H.text)).setOrigin(0.5);
    this.tweens.addCounter({ from: 0, to: value, duration: E.count, onUpdate: tw => score.setText(`Счёт ${Math.round(tw.getValue())}`) });
    const next = n < C.stars.length ? `До ${n + 1}-й звезды не хватило ${C.stars[n] - value}` : 'Все звёзды!';
    const info = this.add.text(0, top + 250, [`Вынесено предметов: ${g.bag.length} из ${g.lootTotal} · вес ${g.tot.weight}`, next],
      { ...font(E.line, H.dim, 'normal'), align: 'center' }).setOrigin(0.5, 0);
    const again = this.add.text(0, E.h / 2 - 22, touch.on ? 'Тапни — заново' : 'R — заново', font(E.line, H.gold)).setOrigin(0.5);
    this.tweens.add({ targets: again, alpha: 0.35, duration: E.blink, yoyo: true, repeat: -1 });

    const box = this.add.container(viewW / 2, C.screen.height / 2, [bg, title, ...stars, score, info, again]).setAlpha(0).setScale(0.9);
    this.tweens.add({ targets: box, alpha: 1, scale: 1, duration: H.toastIn * 1.5, ease: 'Back.Out' });
  }
}
