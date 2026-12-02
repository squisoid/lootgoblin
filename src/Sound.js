// Звук на Web Audio без файлов: музыка, шаги и эффекты синтезируются на лету.
// Как и World3D, только читает состояние GameScene и ловит события по разнице между кадрами.
import { config as C } from './config.js';

const S = C.sound, M = S.music;
const midi = n => 440 * 2 ** ((n - 69) / 12);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.scene = null;
    // браузер включает звук только после жеста игрока
    const start = () => this.start();
    window.addEventListener('keydown', e => { if (e.code === 'KeyM') this.toggleMute(); start(); });
    window.addEventListener('pointerdown', start);
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const ctx = this.ctx = new AudioContext();
    this.master = this.gain(this.muted ? 0 : S.master, ctx.destination);
    this.sfx = this.gain(S.sfxVol, this.master);
    this.musicOut = this.gain(S.musicVol, this.master);
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.startMusic();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : S.master, this.ctx.currentTime, 0.05);
  }

  // ---------- синтез ----------

  gain(value, dest) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    if (dest) g.connect(dest);
    return g;
  }

  out(node, dest, pan) {
    if (!pan) return node.connect(dest);
    const p = this.ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    node.connect(p).connect(dest);
  }

  envelope(t, vol, attack, dur) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    return g;
  }

  tone({ type = 'sine', freq, to, at = 0, dur, vol, attack = 0.005, dest = this.sfx, pan = 0 }) {
    if (vol <= 0.001) return;
    const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.envelope(t, vol, attack, dur);
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    this.out(o.connect(g), dest, pan);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise({ filter = 'lowpass', freq, to, q = 1, at = 0, dur, vol, attack = 0.002, dest = this.sfx, pan = 0 }) {
    if (vol <= 0.001) return;
    const t = this.ctx.currentTime + at, src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    src.buffer = this.noiseBuf;
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    this.out(src.connect(f).connect(this.envelope(t, vol, attack, dur)), dest, pan);
    src.start(t, Math.random() * 0.8, dur + 0.05);
  }

  // ---------- шаги ----------

  // тяжелее мешок: шаг громче, ниже и глуше, плюс звякает добыча. Реже шаги становятся сами: гоблин медленнее идёт
  goblinStep(g) {
    const heavy = clamp(g.tot.weight / C.weightCap, 0, 1), F = S.step;
    const vol = F.vol * (1 + heavy * F.heavy);
    this.noise({ freq: F.bright - heavy * F.dull, dur: 0.07 + heavy * 0.07, vol, q: 0.7 });
    this.tone({ freq: 120 - heavy * 55, to: 45, dur: 0.08 + heavy * 0.1, vol: vol * heavy * F.thump });
    if (g.bag.length) this.tone({ type: 'triangle', freq: 2200 + Math.random() * 1400, at: 0.03, dur: 0.06, vol: F.jingle * Math.min(1, g.bag.length / 6) });
  }

  enemyStep(e, vol, pan) {
    if (e.type === 'guard') {
      this.noise({ freq: 600, dur: 0.1, vol, q: 0.8, pan });
      this.tone({ type: 'triangle', freq: 1300 + Math.random() * 400, at: 0.01, dur: 0.07, vol: vol * 0.3, pan });   // звякнул доспех
    } else {
      this.noise({ filter: 'bandpass', freq: 2400, dur: 0.04, vol: vol * 0.6, q: 1.5, pan });
    }
  }

  // путь, накопленный с прошлого шага. Скачки (респаун, отбрасывание) шагом не считаются
  walked(key, x, y, stride) {
    const w = this.walk.get(key) ?? { x, y, acc: 0 };
    const d = Math.hypot(x - w.x, y - w.y);
    Object.assign(w, { x, y, acc: d > stride * 2 ? 0 : w.acc + d });
    this.walk.set(key, w);
    if (w.acc < stride) return false;
    w.acc -= stride;
    return true;
  }

  // ---------- эффекты ----------

  pickup(value) {
    const notes = value >= S.richValue ? [76, 81, 88] : value >= 50 ? [76, 83] : [81];
    notes.forEach((n, i) => this.tone({ type: 'triangle', freq: midi(n), at: i * 0.06, dur: 0.25, vol: 0.18 }));
  }
  dash() { this.noise({ filter: 'bandpass', freq: 500, to: 2500, q: 2, dur: 0.22, vol: 0.35, attack: 0.03 }); }
  hit() {
    this.tone({ freq: 160, to: 40, dur: 0.3, vol: 0.6 });
    this.noise({ freq: 1800, to: 300, dur: 0.25, vol: 0.4 });
  }
  fall() {
    this.tone({ type: 'triangle', freq: 900, to: 90, dur: 0.8, vol: 0.25 });
    this.noise({ freq: 400, at: 0.7, dur: 0.3, vol: 0.4 });
  }
  glass() { for (let i = 0; i < 5; i++) this.tone({ type: 'triangle', freq: 2500 + Math.random() * 3000, at: i * 0.03, dur: 0.12, vol: 0.12 }); }
  bonusPick() { [72, 76, 79, 84].forEach((n, i) => this.tone({ type: 'sine', freq: midi(n), at: i * 0.05, dur: 0.2, vol: 0.15 })); }
  bonusUse() {
    this.noise({ filter: 'bandpass', freq: 300, to: 3000, q: 3, dur: 0.4, vol: 0.3, attack: 0.05 });
    [60, 67, 72].forEach(n => this.tone({ type: 'sawtooth', freq: midi(n), dur: 0.5, vol: 0.05, attack: 0.05 }));
  }
  alert(pan) { [79, 86].forEach((n, i) => this.tone({ type: 'square', freq: midi(n), at: i * 0.07, dur: 0.12, vol: 0.06, pan })); }
  windup(vol, pan) { this.noise({ filter: 'bandpass', freq: 800, to: 4000, q: 4, dur: C.enemy.windup, vol: vol * 0.5, attack: 0.1, pan }); }
  splash(vol, pan) { this.noise({ freq: 3000, to: 500, dur: 0.35, vol, pan }); }
  win() { [62, 66, 69, 74, 78, 81].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(n), at: i * 0.1, dur: 0.6, vol: 0.18, dest: this.musicOut })); }

  // ---------- музыка ----------

  // тёмный дрон с медленно дышащим фильтром, редкое арпеджио с эхом; в погоне добавляется сердцебиение
  startMusic() {
    const ctx = this.ctx;
    this.bus = this.gain(1, this.musicOut);
    const delay = ctx.createDelay(1), back = this.gain(M.feedback);
    delay.delayTime.value = M.echo;
    this.bus.connect(delay).connect(back).connect(delay);
    delay.connect(this.musicOut);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = M.droneCutoff;
    lp.connect(this.gain(M.drone, this.musicOut));
    const lfo = ctx.createOscillator();
    lfo.frequency.value = M.breath;
    lfo.connect(this.gain(M.droneCutoff * 0.5, lp.frequency));
    lfo.start();
    for (const [type, mul, detune] of [['sawtooth', 1, -8], ['sawtooth', 1, 8], ['sine', 0.5, 0]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = midi(M.root) * mul;
      o.detune.value = detune;
      o.connect(lp);
      o.start();
    }
    this.nextNote = ctx.currentTime + 0.5;
    this.beat = 0;
  }

  scheduleMusic(tension) {
    const ctx = this.ctx, len = M.beat * (tension ? M.tenseRate : 1);
    while (this.nextNote < ctx.currentTime + 0.3) {
      const at = this.nextNote - ctx.currentTime;
      const chord = M.chords[Math.floor(this.beat / M.beatsPerChord) % M.chords.length];
      if (this.beat % M.beatsPerChord === 0) {
        for (const n of chord) this.tone({ freq: midi(n - 12), at, dur: M.beat * M.beatsPerChord, vol: M.pad, attack: 1.5, dest: this.bus });
      }
      if (Math.random() < M.density) {
        const n = chord[Math.floor(Math.random() * chord.length)] + (Math.random() < 0.3 ? 12 : 0);
        this.tone({ type: 'triangle', freq: midi(n), at, dur: 1.2, vol: M.pluck, dest: this.bus });
      }
      if (tension && this.beat % 2 === 0) {
        this.tone({ freq: 90, to: 40, at, dur: 0.2, vol: M.heart, dest: this.musicOut });
        this.tone({ freq: 80, to: 40, at: at + 0.18, dur: 0.18, vol: M.heart * 0.7, dest: this.musicOut });
      }
      this.nextNote += len;
      this.beat++;
    }
  }

  // ---------- кадр ----------

  snapshot(g) {
    return {
      lives: g.lives, dash: Boolean(g.dash), bag: new Set(g.bag), slot: g.slot, strong: g.strongUntil, fast: g.fastUntil,
      pulse: g.pulse, puddles: g.puddles.length, done: g.done,
      enemies: new Map(g.enemies.map(e => [e, { state: e.state, strike: e.strikeAt, stun: e.stunUntil }])),
    };
  }

  sync(g) {
    if (this.scene !== g || g.t < (this.t ?? 0)) { this.walk = new Map(); this.prev = this.snapshot(g); }   // новый уровень
    this.scene = g;
    this.t = g.t;
    const prev = this.prev;
    this.prev = this.snapshot(g);
    if (!this.ctx || this.ctx.state !== 'running') return;

    const gc = g.goblin.body.center, tension = g.enemies.some(e => e.state === 'chase');
    this.scheduleMusic(tension && !g.done);
    if (g.done) { if (!prev.done) this.win(); return; }

    if (!g.dash && this.walked(g.goblin, gc.x, gc.y, S.stride.goblin)) this.goblinStep(g);
    for (const e of g.enemies) {
      const near = clamp(1 - Math.hypot(e.x - gc.x, e.y - gc.y) / S.hear, 0, 1) ** 2, pan = (e.x - gc.x) / S.panDist;
      const was = prev.enemies.get(e);
      if (g.t >= e.stunUntil && this.walked(e, e.x, e.y, S.stride[e.type])) this.enemyStep(e, S.enemyStep * near, pan);
      if (!was) continue;
      if (e.state === 'chase' && was.state !== 'chase') this.alert(pan);
      if (e.strikeAt !== null && was.strike === null) this.windup(near, pan);
      if (e.stunUntil > was.stun && e.stunUntil > g.t) this.splash(0.4 * near, pan);
    }

    for (const it of g.bag) if (!prev.bag.has(it)) this.pickup(it.def.value);
    for (const it of prev.bag) if (it.def.fragile && !g.bag.includes(it) && !g.items.includes(it)) this.glass();
    if (g.lives < prev.lives) { if (g.frozenUntil > g.t) this.fall(); else this.hit(); }
    if (g.dash && !prev.dash) this.dash();
    if (g.slot && g.slot !== prev.slot) this.bonusPick();
    if (g.strongUntil > prev.strong || g.fastUntil > prev.fast || (g.pulse && g.pulse !== prev.pulse) || g.puddles.length > prev.puddles) this.bonusUse();
  }
}

export const sound = new Sound();
