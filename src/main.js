import { config as C } from './config.js';
import { GameScene } from './GameScene.js';
import { BagScene } from './BagScene.js';
import { HudScene } from './HudScene.js';
import { TouchScene } from './Touch.js';

// window.game: чтобы щупать состояние из консоли браузера
window.game = new Phaser.Game({
  type: Phaser.AUTO,
  width: C.screen.width,
  height: C.screen.height,
  transparent: true,   // под canvas Phaser виден 3D-мир из World3D
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: 'arcade', arcade: { tileBias: C.tileBias } },
  input: { activePointers: 3 },   // джойстик, кнопка и палец в мешке одновременно
  scene: [GameScene, BagScene, HudScene, TouchScene],   // GameScene сам запускает остальные две поверх себя
});
