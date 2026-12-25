// 入口脚本：绑定 DOM、键鼠、触控与虚拟摇杆
import { Game } from './game.js';

const $ = (id) => document.getElementById(id);

const dom = {
  glCanvas: $('gl-canvas'),
  fxCanvas: $('fx-canvas'),
  rickVideo: $('rick-video'),
  topBar: $('top-bar'),
  btnMenu: $('btn-menu'),
  bagCount: $('bag-count'),
  btnSound: $('btn-sound'),
  shoutBubble: $('shout-bubble'),

  stealthHud: $('stealth-hud'),
  barMovie: $('bar-movie'),
  barBag: $('bar-bag'),
  barAnger: $('bar-anger'),
  barTear: $('bar-tear'),
  stealthHint: $('stealth-hint'),

  alertModal: $('alert-modal'),
  btnStartFight: $('btn-start-fight'),
  btnAlertResult: $('btn-alert-result'),

  fightHud: $('fight-hud'),
  feverOverlay: $('fever-overlay'),
  waveTimer: $('wave-timer'),
  knockedCount: $('knocked-count'),
  heartsBox: $('hearts-box'),
  feverBar: $('fever-bar'),
  btnSettle: $('btn-settle'),
  btnPov: $('btn-pov'),
  comboBox: $('combo-box'),
  comboNum: $('combo-num'),
  bannerEl: $('banner-el'),
  attackCallout: $('attack-callout'),
  popupLayer: $('popup-layer'),
  sectionLabel: $('section-label'),
  judgeMain: $('judge-main'),
  judgeSub: $('judge-sub'),
  missCounter: $('miss-counter'),
  scoreText: $('score-text'),
  noteTrack: $('note-track'),
  judgeDiamond: $('judge-diamond'),
  joystickZone: $('joystick-zone'),
  joystickKnob: $('joystick-knob'),
  btnSwing: $('btn-swing'),
  btnSwingLabel: $('btn-swing-label'),
  btnSwingRing: $('btn-swing-ring'),

  resultModal: $('result-modal'),
  resTitle: $('res-title'),
  resRank: $('res-rank'),
  resBags: $('res-bags'),
  resKnocked: $('res-knocked'),
  resScore: $('res-score'),
  resMaxCombo: $('res-max-combo'),
  resDetail: $('res-detail'),
  btnReplay: $('btn-replay'),
  btnRefight: $('btn-refight'),

  menuModal: $('menu-modal'),
  offsetSlider: $('offset-slider'),
  offsetVal: $('offset-val'),
  btnMenuResume: $('btn-menu-resume'),
  btnMenuRestart: $('btn-menu-restart'),
  btnMenuSkipFight: $('btn-menu-skip-fight'),
};

const game = new Game(dom);
window.__game = game;

// 初始化节拍延迟校准滑块
const initOffsetMs = Math.round((game.audio.userOffset || 0) * 1000);
dom.offsetSlider.value = String(initOffsetMs);
dom.offsetVal.textContent = `${initOffsetMs > 0 ? '+' : ''}${initOffsetMs} ms`;
dom.offsetSlider.addEventListener('input', () => {
  const ms = Number(dom.offsetSlider.value) || 0;
  dom.offsetVal.textContent = `${ms > 0 ? '+' : ''}${ms} ms`;
  game.audio.setUserOffsetMs(ms);
});

window.addEventListener('resize', () => game.resize());

// 顶部按钮
dom.btnSound.addEventListener('click', (e) => {
  e.stopPropagation();
  game.toggleSound();
});
dom.btnMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  dom.menuModal.classList.toggle('hidden');
});
dom.btnMenuResume.addEventListener('click', () => dom.menuModal.classList.add('hidden'));
dom.btnMenuRestart.addEventListener('click', () => {
  dom.menuModal.classList.add('hidden');
  game.startStealth(false);
});
dom.btnMenuSkipFight.addEventListener('click', () => {
  dom.menuModal.classList.add('hidden');
  game.unlockAudio();
  game.startFight();
});

// 过渡弹窗按钮
dom.btnStartFight.addEventListener('click', (e) => {
  e.stopPropagation();
  game.unlockAudio();
  game.startFight();
});
dom.btnAlertResult.addEventListener('click', (e) => {
  e.stopPropagation();
  game.finishToResult('manual');
});

// 战斗按钮
dom.btnSettle.addEventListener('click', (e) => {
  e.stopPropagation();
  game.finishToResult('manual');
});
dom.btnPov.addEventListener('click', (e) => {
  e.stopPropagation();
  game.togglePov();
});

// 结算弹窗按钮
dom.btnReplay.addEventListener('click', () => {
  game.unlockAudio();
  game.startStealth(false);
});
dom.btnRefight.addEventListener('click', () => {
  game.unlockAudio();
  game.startFight();
});

// ---------- 甩飞大按钮（多指即时响应 pointerdown） ----------
dom.btnSwing.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  game.unlockAudio();
  dom.btnSwing.classList.add('pressed');
  game.handleSwingInput();
});
const releaseSwing = () => dom.btnSwing.classList.remove('pressed');
dom.btnSwing.addEventListener('pointerup', releaseSwing);
dom.btnSwing.addEventListener('pointercancel', releaseSwing);
dom.btnSwing.addEventListener('pointerleave', releaseSwing);

// ---------- 虚拟摇杆（支持多指独立追踪） ----------
let joyPointerId = null;
const JOY_MAX = 42;
function updateJoy(clientX, clientY) {
  const rect = dom.joystickZone.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let dx = clientX - cx, dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > JOY_MAX) { dx = (dx / dist) * JOY_MAX; dy = (dy / dist) * JOY_MAX; }
  dom.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  game.joy.x = dx / JOY_MAX;
  game.joy.y = dy / JOY_MAX;
}
dom.joystickZone.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  game.unlockAudio();
  joyPointerId = e.pointerId;
  dom.joystickZone.setPointerCapture(e.pointerId);
  updateJoy(e.clientX, e.clientY);
});
dom.joystickZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyPointerId) return;
  updateJoy(e.clientX, e.clientY);
});
function endJoy(e) {
  if (e.pointerId !== joyPointerId) return;
  joyPointerId = null;
  dom.joystickKnob.style.transform = 'translate(0px, 0px)';
  game.joy.x = 0; game.joy.y = 0;
}
dom.joystickZone.addEventListener('pointerup', endJoy);
dom.joystickZone.addEventListener('pointercancel', endJoy);

// ---------- 画布交互：第一阶段撕袋拉扯 / 第二阶段点画面任意处甩飞 ----------
let pullPointerId = null;
let lastMoveT = 0;
dom.glCanvas.addEventListener('pointerdown', (e) => {
  if (!dom.menuModal.classList.contains('hidden')) return;
  game.unlockAudio();
  if (game.phase === 'stealth') {
    game.hasTouched = true;
    game.isPointerPulling = true;
    pullPointerId = e.pointerId;
    game.lastPointerX = e.clientX;
    lastMoveT = performance.now();
    game.pullInput = Math.max(game.pullInput, 0.28);
    dom.glCanvas.setPointerCapture(e.pointerId);
  } else if (game.phase === 'fight') {
    game.handleSwingInput();
  }
});

dom.glCanvas.addEventListener('pointermove', (e) => {
  if (game.phase !== 'stealth' || e.pointerId !== pullPointerId || !game.isPointerPulling) return;
  const now = performance.now();
  const dx = Math.abs(e.clientX - game.lastPointerX);
  const dt = Math.max(8, now - lastMoveT);
  game.lastPointerX = e.clientX;
  lastMoveT = now;
  // 滑动速度映射为拉扯力度：轻拖柔和，猛拽爆音！
  const speed = dx / dt; // px/ms
  const boost = Math.min(1, 0.22 + speed * 0.72);
  game.pullInput = Math.max(game.pullInput * 0.85, boost);
});

function stopPull(e) {
  if (e.pointerId !== pullPointerId) return;
  pullPointerId = null;
  game.isPointerPulling = false;
}
dom.glCanvas.addEventListener('pointerup', stopPull);
dom.glCanvas.addEventListener('pointercancel', stopPull);

// ---------- 键盘交互 ----------
const SWING_KEYS = new Set(['Space', 'KeyJ', 'KeyK', 'KeyZ', 'KeyX', 'Enter']);
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  game.unlockAudio();
  game.keys.add(e.code);
  if (game.phase === 'fight' && SWING_KEYS.has(e.code)) {
    e.preventDefault();
    game.handleSwingInput();
  } else if (game.phase === 'stealth' && e.code === 'Space') {
    e.preventDefault();
    game.hasTouched = true;
    game.pullInput = Math.min(1, game.pullInput + 0.35);
  } else if (game.phase === 'alert' && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault();
    game.startFight();
  }
});

window.addEventListener('keyup', (e) => {
  game.keys.delete(e.code);
});
