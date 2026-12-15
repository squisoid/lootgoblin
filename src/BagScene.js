// Панель мешка: куча предметов под гравитацией Matter. Работает параллельно с игрой, без паузы.
import { config as C } from './config.js';
import { plate, font } from './HudScene.js';

const B = C.bag, S = C.screen, H = C.ui.hud, K = B.sack;

export class BagScene extends Phaser.Scene {
  constructor() { super({ key: 'bag', physics: { matter: { gravity: { y: B.gravity } } } }); }

  // картинки предметов: assets/loot/*.png, нарезаны из листа Gemini скриптом tools/loot_sprites.py
  preload() {
    for (const type in C.loot) this.load.image(`loot-${type}`, `assets/loot/${type}.png`);
  }

  create() {
    this.items = new Map();   // id предмета -> { item, go, label }
    this.drag = null;
    this.left = S.width - S.panelWidth;
    this.inner = { left: this.left + B.margin, right: S.width - B.margin, bottom: S.height - B.margin };
    this.add.rectangle(this.left + S.panelWidth / 2, S.height / 2, S.panelWidth, S.height, C.colors.panel);
    this.drawSack();

    // стенки мешка толстые и уходят за экран, чтобы куча не выдавливалась наружу
    const still = { isStatic: true };
    this.matter.add.rectangle(this.inner.left - B.wall / 2, S.height / 2, B.wall, S.height * 3, still);
    this.matter.add.rectangle(this.inner.right + B.wall / 2, S.height / 2, B.wall, S.height * 3, still);
    this.matter.add.rectangle(this.left + S.panelWidth / 2, this.inner.bottom + B.wall / 2, S.panelWidth + B.wall * 2, B.wall, still);

    // шапка: стадия, объём и куда с ней пролезешь
    const hx = this.left + C.ui.pad, hw = S.panelWidth - C.ui.pad * 2;
    plate(this.add.graphics(), hx, C.ui.pad, hw, K.headerH);
    this.add.text(hx + 14, C.ui.pad + 10, 'Мешок', font(H.score - 8, H.text));
    this.badge = this.add.graphics();
    this.badgeAt = { x: hx + hw - 14 - K.badge / 2, y: C.ui.pad + K.headerH / 2 };
    this.badgeText = this.add.text(this.badgeAt.x, this.badgeAt.y, '', font(K.badge * 0.55, H.fill)).setOrigin(0.5);
    this.volumeText = this.add.text(hx + 14, C.ui.pad + K.headerH - 10, '', font(H.small, H.dim, 'normal')).setOrigin(0, 1);
    this.outline = this.add.graphics();
    this.stageLabels = C.stages.filter(s => Number.isFinite(s.maxVolume)).map(s =>
      this.add.text(this.inner.right - 6, this.inner.bottom - this.contourHeight(s) - 3, `${s.id} ≤ ${s.maxVolume}`, font(H.small - 2, B.stageColor[s.id], 'normal')).setOrigin(1, 1));

    this.input.on('pointerdown', this.grab, this);
    // при мультитаче отпускать и вести предмет должен тот же палец, что его схватил
    this.input.on('pointerup', p => p === this.dragBy && this.release(p.x < this.left), this);
    this.input.on('pointerupoutside', p => p === this.dragBy && this.release(true), this);
  }

  // мешковина: скруглённое дно, клетка плетения, пунктир шва и верёвка по горловине
  drawSack() {
    const g = this.add.graphics(), x = this.inner.left - K.border, w = this.inner.right - this.inner.left + K.border * 2;
    const top = K.top, h = this.inner.bottom + K.border - top;
    g.fillStyle(K.fill, 1).fillRoundedRect(x, top, w, h, { tl: K.neck, tr: K.neck, bl: K.radius, br: K.radius });
    g.lineStyle(1, K.weave, K.weaveAlpha);
    for (let yy = top + K.weaveStep; yy < top + h; yy += K.weaveStep) g.lineBetween(x + 4, yy, x + w - 4, yy);
    for (let xx = x + K.weaveStep; xx < x + w; xx += K.weaveStep) g.lineBetween(xx, top + 4, xx, top + h - 4);
    g.lineStyle(2, K.stitch, 0.7);
    const i = K.stitchInset, sx = x + i, sw = w - i * 2, sy = top + i, sh = h - i * 2;
    for (let yy = sy; yy < sy + sh - K.radius; yy += K.dash * 2) { g.lineBetween(sx, yy, sx, yy + K.dash); g.lineBetween(sx + sw, yy, sx + sw, yy + K.dash); }
    for (let xx = sx + K.radius; xx < sx + sw - K.radius; xx += K.dash * 2) g.lineBetween(xx, sy + sh, xx + K.dash, sy + sh);
    g.fillStyle(K.rope, 1).fillRoundedRect(x - 4, top - K.ropeH / 2, w + 8, K.ropeH, K.ropeH / 2);
    g.fillStyle(K.rope, 1).fillCircle(x + w / 2, top, K.ropeH);
  }

  // высота контура стадии: сколько занимает куча её предельного объёма
  contourHeight(stage) {
    const full = this.inner.bottom - B.spawnY;
    if (!Number.isFinite(stage.maxVolume)) return full;
    return Math.min(full, (stage.maxVolume * B.unitArea) / ((this.inner.right - this.inner.left) * B.packing));
  }

  addItem(item) {
    const d = item.def, area = d.volume * B.unitArea;   // размер фигуры пропорционален объёму
    const x = Phaser.Math.Between(this.inner.left + B.spawnPad, this.inner.right - B.spawnPad);
    const key = `loot-${item.type}`, src = this.textures.get(key).getSourceImage();
    let go;
    if (d.shape === 'circle') {   // тело круг по ширине картинки
      const r = Math.sqrt(area / Math.PI);
      go = this.matter.add.image(x, B.spawnY, key, null, { shape: { type: 'circle', radius: src.width / 2 } }).setScale((2 * r) / src.width);
    } else {   // прямоугольник с пропорциями картинки
      const w = Math.sqrt((area * src.width) / src.height);
      go = this.matter.add.image(x, B.spawnY, key).setDisplaySize(w, area / w);
    }
    go.setFriction(B.friction).setBounce(B.bounce);
    const label = this.add.text(x, B.spawnY, `${d.value}`, C.ui.labelFont).setOrigin(0.5).setDepth(1);
    this.items.set(item.id, { item, go, label });
  }

  remove(id) {
    const e = this.items.get(id);
    if (!e) return;
    if (this.drag === e) this.drag = null;
    e.go.destroy();
    e.label.destroy();
    this.items.delete(id);
  }

  // для выбора верхних предметов при ударе
  pile() { return [...this.items.values()].map(e => ({ id: e.item.id, y: e.go.y })); }

  grab(p) {
    if (p.x < this.left) return;
    const hit = [...this.items.values()].find(e => this.matter.containsPoint(e.go.body, p.x, p.y));
    if (!hit) return;
    // схваченный предмет не толкает кучу и свободно проходит сквозь стенку мешка
    this.drag = hit;
    this.dragBy = p;
    hit.go.setSensor(true).setIgnoreGravity(true).setDepth(2);
    hit.label.setDepth(3);
  }

  release(outside) {
    const e = this.drag;
    if (!e) return;
    this.drag = null;
    if (outside) {
      this.remove(e.item.id);
      this.scene.get('game').throwItem(e.item);
      return;
    }
    const pad = e.go.displayWidth / 2;
    e.go.setPosition(Phaser.Math.Clamp(e.go.x, this.inner.left + pad, this.inner.right - pad), Math.min(e.go.y, this.inner.bottom - pad));
    e.go.setSensor(false).setIgnoreGravity(false).setDepth(0);
    e.label.setDepth(1);
  }

  update() {
    const game = this.scene.get('game');
    if (this.drag) {
      const p = this.dragBy;
      this.drag.go.setPosition(p.x, p.y).setVelocity(0, 0).setAngularVelocity(0);
    }
    for (const e of this.items.values()) e.label.setPosition(e.go.x, e.go.y);

    const { left, right, bottom } = this.inner;
    // границы стадий пунктиром поперёк мешка, текущая ярче
    this.outline.clear();
    C.stages.forEach((s, i) => {
      if (!Number.isFinite(s.maxVolume)) return;
      const next = C.stages[i + 1], y = bottom - this.contourHeight(s), near = s.id === game.stage || next.id === game.stage;
      this.outline.lineStyle(near ? 2 : 1, B.stageColor[next.id], near ? 0.9 : 0.35);
      for (let x = left; x < right; x += K.dash * 2) this.outline.lineBetween(x, y, Math.min(right, x + K.dash), y);
    });

    if (this.shownStage !== game.stage) {
      this.shownStage = game.stage;
      const color = B.stageColor[game.stage];
      this.badge.clear().fillStyle(color, 1).fillCircle(this.badgeAt.x, this.badgeAt.y, K.badge / 2);
      this.badgeText.setText(game.stage);
      this.tweens.add({ targets: this.badgeText, scale: { from: H.pop, to: 1 }, duration: H.popTime, ease: 'Back.Out' });
    }
    const stage = C.stages.find(s => s.id === game.stage), v = game.bagVolume();
    const fits = Object.entries(C.gates).filter(([, ids]) => ids.includes(game.stage)).map(([kind]) => C.ui.gateNames[kind]);
    this.volumeText.setText(`объём ${v}${Number.isFinite(stage.maxVolume) ? ` / ${stage.maxVolume}` : ''} · ${fits.length ? 'пролезет: ' + fits.join(', ') : 'никуда не пролезет'}`);
  }
}
