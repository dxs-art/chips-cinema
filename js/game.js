// 核心游戏逻辑控制器：第一阶段偷撕洋芋片 -> 众怒过渡 -> 第二阶段音游无双「起身甩洋芋片」 -> 结算
import * as THREE from 'three';
import { buildCinema, HALL } from './cinema.js';
import { Crowd } from './people.js';
import { Movie } from './movie.js';
import { ChipBagRig } from './bag.js';
import { Player } from './player.js';
import { VFX } from './vfx.js';
import { AudioSys } from './audio.js';
import { buildBeatmap } from './beatmap.js';

const MAX_MISS = 15;
const LOOKAHEAD = 2.0;    // 音符轨道提前可见秒数
const HIT_PERFECT = 0.068;
const HIT_GREAT = 0.130;
const HIT_GOOD = 0.195;
const FEVER_DURATION = 10.0;

const rnd = (a, b) => a + Math.random() * (b - a);
const fmtTime = (sec) => {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class Game {
  constructor(dom) {
    this.dom = dom;
    this.phase = 'stealth'; // stealth | alert | fight | result
    this.audio = new AudioSys();

    // Three.js 场景与渲染器
    this.renderer = new THREE.WebGLRenderer({ canvas: dom.glCanvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060305);
    this.scene.fog = new THREE.Fog(0x050204, 25, 70);

    this.camera = new THREE.PerspectiveCamera(54, 1, 0.08, 120);
    this.scene.add(this.camera);

    // 2D 叠加特效画布（目标锁定准星、冲击放射线）
    this.fxCanvas = dom.fxCanvas;
    this.fxCtx = this.fxCanvas.getContext('2d');

    // 3D 子系统
    this.cinema = buildCinema(this.scene);
    this.crowd = new Crowd(this.scene, 420);
    this.movie = new Movie();
    this.bagRig = new ChipBagRig(this.camera);
    this.player = new Player(this.scene);
    this.vfx = new VFX(this.scene);

    // Rick Astley MV 视频贴图（开打后播放）
    this.rickVideo = dom.rickVideo;
    this.rickTex = new THREE.VideoTexture(this.rickVideo);
    this.rickTex.colorSpace = THREE.SRGBColorSpace;
    this.rickTex.minFilter = THREE.LinearFilter;
    this.rickTex.magFilter = THREE.LinearFilter;

    // 音频/谱面预加载状态
    this.beatmap = null;
    this.musicRawBuf = null;
    this.musicReady = false;
    this.musicLoading = false;
    this.preloadAssets();

    // 第一阶段状态
    this.bagsOpened = 0;
    this.tearProgress = 0;
    this.bagVol = 0;
    this.anger = 0;
    this.pullInput = 0;        // 0..1 拉扯强度
    this.isPointerPulling = false;
    this.lastPointerX = 0;
    this.popHoldTimer = 0;
    this.tskCooldown = 0;
    this.crinkleTimer = 0;
    this.hasTouched = false;
    this.frontWatchers = [];   // 前排回头瞪你的观众引用

    // 过渡状态
    this.alertTimer = 0;
    this.alertStep = 0;

    // 第二阶段状态
    this.notes = [];
    this.noteCursor = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.missCount = 0;
    this.knockedTotal = 0;
    this.heavyCharge = 0;      // 0..4，连中 4 个解锁重击
    this.feverGauge = 0;       // 0..100
    this.feverTimer = 0;
    this.wave = 1;
    this.nextWaveKnocks = 65;
    this.spawnTimer = 0;
    this.firstPerson = false;
    this.shake = 0;
    this.hitStop = 0;
    this.lastOffbeatAt = 0;
    this.chainWindowTimer = 0;
    this.chainCount = 0;
    this.stats = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.lockedTarget = null;
    this.keys = new Set();
    this.joy = { x: 0, y: 0 }; // 虚拟摇杆 (-1..1)
    this.noteEls = new Map();  // note index -> DOM element
    this.beatEls = new Map();  // beat index -> DOM vertical tick element
    this.beatCursor = 0;
    this.lastBeatIdx = -1;
    this.lastSectionLabel = '';

    // 连锁撞飞回调
    this.crowd.onKnock = (npc) => {
      if (this.phase !== 'fight') return;
      this.knockedTotal++;
      this.chainCount++;
      this.chainWindowTimer = 0.75;
      const mul = (this.feverTimer > 0 ? 2 : 1);
      const pts = 60 * mul;
      this.score += pts;
      this.audio.bump();
      this.vfx.spawnSparks(npc.pos, 6, 7);
      if (this.chainCount <= 3 || this.chainCount % 2 === 0 || this.chainCount > 10) {
        const label = this.chainCount === 1 ? '撞飞！' : `撞飞 ×${this.chainCount}`;
        this.spawnWorldPopup(npc.pos, label, 'knock', 1.4);
      }
      this.checkWaveAdvance();
    };

    // 初始化心跳图标
    this.buildHeartsUI();
    this.resize();
    this.startStealth(true);

    // 主循环
    this.lastTime = performance.now();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  // ---------- 预加载谱面和音乐 ----------
  async preloadAssets() {
    try {
      const bmRes = await fetch('media/beatmap.json');
      if (bmRes.ok) this.beatmap = await bmRes.json();
    } catch (e) { /* 降级用实时分析 */ }
    try {
      const aRes = await fetch('media/rick.m4a');
      if (aRes.ok) this.musicRawBuf = await aRes.arrayBuffer();
    } catch (e) { console.warn('音乐预取失败', e); }
    this.rickVideo.preload = 'auto';
    this.rickVideo.load();
  }

  async ensureMusicReady() {
    this.audio.init();
    this.audio.resume();
    if (this.musicReady) return true;
    if (this.musicLoading) {
      while (this.musicLoading) await new Promise(r => setTimeout(r, 40));
      return this.musicReady;
    }
    this.musicLoading = true;
    try {
      let ab = this.musicRawBuf;
      if (!ab) {
        const res = await fetch('media/rick.m4a');
        ab = await res.arrayBuffer();
      }
      const copy = ab.slice(0);
      this.audio.musicBuffer = await this.audio.ctx.decodeAudioData(copy);
      if (!this.beatmap) {
        const ch = this.audio.musicBuffer.getChannelData(0);
        this.beatmap = buildBeatmap(ch, this.audio.musicBuffer.sampleRate, { leadIn: 1.5 });
      }
      this.musicReady = true;
    } catch (e) {
      console.error('解码音乐失败', e);
    } finally {
      this.musicLoading = false;
    }
    return this.musicReady;
  }

  unlockAudio() {
    this.audio.init();
    this.audio.resume();
    if (this.phase === 'stealth') this.audio.startMovie();
    if (!this.musicReady && !this.musicLoading && this.musicRawBuf) {
      this.ensureMusicReady();
    }
  }

  // ---------- 视口适配 ----------
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.fxCanvas.width = Math.round(w * dpr);
    this.fxCanvas.height = Math.round(h * dpr);
    this.fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.camera.aspect = w / h;
    this.updateCameraFov();
  }

  updateCameraFov() {
    const aspect = this.width / Math.max(1, this.height);
    if (this.phase === 'fight') {
      this.camera.fov = this.firstPerson ? (aspect < 0.8 ? 74 : 66) : (aspect < 0.8 ? 68 : 58);
    } else {
      this.camera.fov = aspect < 0.8 ? 58 : 50;
    }
    this.camera.updateProjectionMatrix();
  }

  // ---------- 第一阶段：潜行撕洋芋片 ----------
  startStealth(keepBags = false) {
    this.phase = 'stealth';
    this.audio.stopMusic();
    this.rickVideo.pause();
    this.rickVideo.currentTime = 0;

    if (!keepBags) this.bagsOpened = 0;
    this.tearProgress = 0;
    this.bagVol = 0;
    this.anger = 0;
    this.pullInput = 0;
    this.popHoldTimer = 0;
    this.tskCooldown = 0;
    this.vfx.clear();

    this.cinema.setMood('movie');
    this.movie.reset();
    this.cinema.setScreenTexture(this.movie.texture);
    this.player.setVisible(false);
    this.bagRig.reset(this.bagsOpened);

    // 坐在第 7 排过道居中偏后，前 6 排坐满观众，画面和原视频一模一样
    this.camSeatZ = HALL.rowZ0 + 6.35 * HALL.rowStep;
    this.camera.position.set(0, 1.56, this.camSeatZ);
    this.camera.lookAt(0, 3.2, HALL.screenZ);
    this.updateCameraFov();

    // 生成全厅坐着的观众
    this.crowd.clear();
    this.frontWatchers = [];
    for (const st of this.cinema.seats) {
      // 跳过玩家正后方太近以及过远盲区以省面数，保留前 9 排高密度入座
      if (st.z > this.camSeatZ - 0.5) continue;
      if (Math.random() < 0.1) continue; // 零星空位更自然
      const npc = this.crowd.spawn({ x: st.x, z: st.z + 0.05, yaw: Math.PI, state: 'seated', stand: 0 });
      if (npc) {
        npc.seat = st;
        // 挑选离玩家最近的前排几位作为「回头瞪你」观察者
        if (st.z > this.camSeatZ - 4.0 && Math.abs(st.x) < 3.4) {
          this.frontWatchers.push(npc);
        }
      }
    }

    if (this.audio.ctx) this.audio.startMovie();

    // 切换 UI
    this.dom.stealthHud.classList.remove('hidden');
    this.dom.alertModal.classList.add('hidden');
    this.dom.fightHud.classList.add('hidden');
    this.dom.resultModal.classList.add('hidden');
    this.dom.topBar.classList.remove('hidden');
    this.dom.bagCount.textContent = `${this.bagsOpened} 包`;
    this.clearFightPopups();
  }

  // ---------- 触发众怒（怒气满 100%） ----------
  triggerAlert() {
    if (this.phase !== 'stealth') return;
    this.phase = 'alert';
    this.alertTimer = 0;
    this.alertStep = 0;
    this.pullInput = 0;
    this.isPointerPulling = false;

    this.bagRig.lowerDown();
    this.audio.stopMovie(0.12);
    this.audio.alarm();
    this.movie.mode = 'warning';
    this.movie.update(0.016);

    // 隐藏底部的音量条，准备弹「整厅的人都来了！」
    this.dom.stealthHud.classList.add('hidden');
    this.showShout('「同学，你在拆地板喔？」', 2.4);

    // 全体坐着的观众按距离由近到远依次起身转身，怒视玩家！
    const seated = this.crowd.list.filter(n => n.active && n.state === 'seated');
    seated.sort((a, b) => b.pos.z - a.pos.z);
    seated.forEach((n, idx) => {
      n._standDelay = Math.min(1.5, idx * 0.011);
      n._rushDelay = 2.0 + Math.min(2.4, idx * 0.025);
    });
    this._alertCrowd = seated;

    // 悄悄提前解码好 Rick Astley 音乐
    this.ensureMusicReady();
  }

  // ---------- 第二阶段：起身甩洋芋片（音游无双） ----------
  async startFight() {
    this.dom.btnStartFight.disabled = true;
    this.dom.btnStartFight.textContent = '准备音乐中...';
    const ok = await this.ensureMusicReady();
    this.dom.btnStartFight.disabled = false;
    this.dom.btnStartFight.textContent = '起身甩洋芋片';
    if (!ok) {
      this.showShout('音乐加载失败，请刷新重试', 3);
      return;
    }

    this.phase = 'fight';
    this.bagRig.setVisible(false);
    this.cinema.setMood('fight');

    // 切银幕为 Never Gonna Give You Up 名场面视频！
    this.rickVideo.muted = true;
    this.rickVideo.currentTime = 0;
    this.rickVideo.play().catch(() => {});
    this.cinema.setScreenTexture(this.rickTex);

    // 初始化战斗数据
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.missCount = 0;
    this.knockedTotal = 0;
    this.heavyCharge = 0;
    this.feverGauge = 0;
    this.feverTimer = 0;
    this.wave = 1;
    this.nextWaveKnocks = 65;
    this.spawnTimer = 0;
    this.firstPerson = false;
    this.shake = 0;
    this.chainCount = 0;
    this.chainWindowTimer = 0;
    this.stats = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.vfx.clear();

    // 拷贝谱面音符与精确拍点网格
    this.notes = this.beatmap.notes.map((n, idx) => ({
      idx,
      t: n.t,
      gold: !!n.gold,
      kind: n.kind || 'beat',
      hit: false,
      missed: false,
    }));
    this.beats = this.beatmap.beats || [];
    this.noteCursor = 0;
    this.beatCursor = 0;
    this.lastBeatIdx = -1;
    this.lastSectionLabel = '';
    this.clearNoteTrack();

    // 玩家站在影厅后部开阔红毯区，正面朝向银幕上的 Rick Astley！
    this.player.reset(0, 8.6);
    this.player.setFlavor(this.bagsOpened);
    this.player.setFirstPerson(false);
    this.updateCameraFov();

    // 生成第一波气势汹汹围攻上来的观众群
    this.crowd.clear();
    this.spawnWaveMob(68, true);

    // 播放 Never Gonna Give You Up！
    this.audio.playMusic(0);

    // 切换 UI
    this.dom.topBar.classList.add('hidden');
    this.dom.stealthHud.classList.add('hidden');
    this.dom.alertModal.classList.add('hidden');
    this.dom.resultModal.classList.add('hidden');
    this.dom.fightHud.classList.remove('hidden');
    this.dom.btnPov.textContent = '第一人称';
    this.updateFightHud();
    this.updateHeartsUI();
    this.updateActionBtn();
    this.clearFightPopups();
  }

  spawnWaveMob(count, surround = false) {
    const px = this.player.pos.x, pz = this.player.pos.z;
    for (let i = 0; i < count; i++) {
      let x, z;
      if (surround) {
        const ang = rnd(0, Math.PI * 2);
        const rad = rnd(2.4, 8.5);
        x = THREE.MathUtils.clamp(px + Math.cos(ang) * rad, HALL.xMin + 0.8, HALL.xMax - 0.8);
        z = THREE.MathUtils.clamp(pz + Math.sin(ang) * rad - 1.2, HALL.zMin + 2.5, HALL.zMax - 0.8);
      } else {
        // 从影厅前排座位间、两侧过道和四面涌入
        const side = Math.random();
        if (side < 0.55) {
          x = rnd(HALL.xMin + 1.0, HALL.xMax - 1.0);
          z = rnd(-8, 4.5);
        } else if (side < 0.78) {
          x = HALL.xMin + rnd(0.8, 2.2);
          z = rnd(2, 12.2);
        } else {
          x = HALL.xMax - rnd(0.8, 2.2);
          z = rnd(2, 12.2);
        }
      }
      const yaw = Math.atan2(px - x, pz - z);
      const n = this.crowd.spawn({ x, z, yaw, state: 'approach', stand: 1 });
      if (n) {
        n.speed = rnd(2.2, 3.4) + Math.min(1.4, (this.wave - 1) * 0.22);
        n.stopDist = rnd(0.85, 1.55);
      }
    }
  }

  checkWaveAdvance() {
    if (this.knockedTotal >= this.nextWaveKnocks) {
      this.wave++;
      this.nextWaveKnocks += 75 + this.wave * 15;
      this.audio.banner();
      this.showBanner(`第 ${this.wave} 波！`, 'wave');
      this.spawnWaveMob(58, false);
    }
  }

  // ---------- 第二阶段：按下「甩飞 / 重击」 ----------
  handleSwingInput() {
    if (this.phase !== 'fight') return;
    const songT = this.audio.musicTime();

    // 寻找最近未判定的音符
    let best = null, bestAbs = Infinity, bestDiff = 0;
    for (let i = Math.max(0, this.noteCursor - 2); i < Math.min(this.notes.length, this.noteCursor + 8); i++) {
      const n = this.notes[i];
      if (n.hit || n.missed) continue;
      const diff = songT - n.t; // <0 快，>0 慢
      const ad = Math.abs(diff);
      if (ad < bestAbs) { bestAbs = ad; bestDiff = diff; best = n; }
    }

    // 判定
    if (best && bestAbs <= HIT_GOOD) {
      best.hit = true;
      this.removeNoteEl(best.idx);
      let grade = 'GOOD', basePts = 120, feverAdd = 5;
      if (bestAbs <= HIT_PERFECT) { grade = 'PERFECT'; basePts = 300; feverAdd = 8.5; this.stats.perfect++; }
      else if (bestAbs <= HIT_GREAT) { grade = 'GREAT'; basePts = 200; feverAdd = 6.5; this.stats.great++; }
      else { this.stats.good++; }

      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      // 是否触发重击（连中四个蓄满后的下一次有效击打）
      const isHeavy = this.heavyCharge >= 4;
      if (isHeavy) {
        this.heavyCharge = 0;
      } else {
        this.heavyCharge = Math.min(4, this.heavyCharge + 1);
      }

      // 火力条与狂热时间
      if (this.feverTimer <= 0) {
        this.feverGauge = Math.min(100, this.feverGauge + feverAdd);
        if (this.feverGauge >= 100) {
          this.feverTimer = FEVER_DURATION;
          this.feverGauge = 100;
          this.audio.banner();
          this.showBanner('狂热时间！分数×2', 'fever');
          this.vfx.spawnShockwave(this.player.pos, 7.5, 0xff5500);
        }
      }

      // 连拍里程碑提示
      if (this.combo > 0 && this.combo % 10 === 0) {
        this.audio.banner();
        this.showBanner(`${this.combo} 连拍！`, 'combo');
      }

      const ms = Math.round(Math.abs(bestDiff) * 1000);
      const timingTxt = ms < 12 ? '准点！' : (bestDiff < 0 ? `快 ${ms} ms` : `慢 ${ms} ms`);
      this.showJudgment(grade, timingTxt, best.gold);
      this.pulseJudgmentLine(best.gold || isHeavy);

      // 执行挥击物理击飞！
      this.performCombatSwing({
        heavy: isHeavy,
        gold: best.gold,
        grade,
        basePts,
      });
    } else {
      // 多按（空拍）：不扣心，轻挥防呆
      const now = performance.now();
      if (now - this.lastOffbeatAt < 130) return;
      this.lastOffbeatAt = now;
      this.showJudgment('EXTRA', '空拍', false);
      this.audio.swing(0.5);
      const aim = this.findNearestEnemy(4.5);
      const aimYaw = aim ? Math.atan2(aim.pos.x - this.player.pos.x, aim.pos.z - this.player.pos.z) : null;
      const sw = this.player.triggerSwing(false, aimYaw);
      this.vfx.spawnSlash(this.player.pos, aimYaw ?? this.player.yaw, sw.id, false, false);
      // 极轻推开贴脸敌人，保持手感流畅
      this.nudgeClosest(2.2);
    }

    this.updateActionBtn();
    this.updateFightHud();
  }

  performCombatSwing({ heavy, gold, grade, basePts }) {
    const px = this.player.pos.x, pz = this.player.pos.z;
    const target = this.findNearestEnemy(8.0);
    const aimYaw = target ? Math.atan2(target.pos.x - px, target.pos.z - pz) : this.player.yaw;
    const sw = this.player.triggerSwing(heavy, aimYaw);

    const isFever = this.feverTimer > 0;
    this.audio.swing(heavy ? 1.5 : 1.0);
    this.vfx.spawnSlash(this.player.pos, aimYaw, heavy ? 'heavy' : sw.id, heavy, isFever);

    const range = heavy ? 5.6 : (isFever ? 4.4 : 3.7);
    const forwardX = Math.sin(aimYaw), forwardZ = Math.cos(aimYaw);

    const standing = this.crowd.standingList();
    let hitList = [];
    for (const n of standing) {
      const dx = n.pos.x - px, dz = n.pos.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist > range) continue;
      if (!heavy && dist > 1.7) {
        const dot = (dx * forwardX + dz * forwardZ) / (dist || 1);
        if (dot < -0.25) continue;
      }
      hitList.push({ n, dx, dz, dist });
    }
    // 按距离排序，重击全扫，普通挥击最多直击 7 人（再靠连锁撞飞炸翻全场！）
    hitList.sort((a, b) => a.dist - b.dist);
    const maxDirect = heavy ? 24 : (isFever ? 9 : 6);
    if (hitList.length > maxDirect) hitList = hitList.slice(0, maxDirect);

    let hits = 0;
    for (const { n, dx, dz, dist } of hitList) {
      const nx = dist > 0.05 ? dx / dist : forwardX;
      const nz = dist > 0.05 ? dz / dist : forwardZ;
      const power = heavy ? rnd(17, 24) : (isFever ? rnd(14, 19) : rnd(11, 16));
      const up = heavy ? rnd(10, 15) : (sw.id === 'uppercut' ? rnd(11, 16) : rnd(6.5, 11));
      // 偏向把人甩向前方座椅与银幕方向，视觉最炸裂
      const vx = nx * power + rnd(-2, 2);
      const vz = nz * power + rnd(-2, 2);
      this.crowd.launch(n, vx, up, vz, heavy ? 16 : 11, heavy ? 3 : 2);
      this.knockedTotal++;
      hits++;
      if (hits <= 4) this.vfx.spawnSparks(n.pos, heavy ? 14 : 9, heavy ? 14 : 10);
    }

    // 计分
    const mult = (gold ? 2 : 1) * (isFever ? 2 : 1);
    const comboBonus = Math.min(400, this.combo * 12);
    const gained = Math.round((basePts + comboBonus + hits * 95) * mult);
    this.score += gained;

    if (hits > 0 || heavy) {
      this.audio.hit(heavy, grade, gold);
      this.shake = Math.min(1.0, this.shake + (heavy ? 0.85 : 0.32));
      if (heavy) {
        this.hitStop = 0.045;
        this.vfx.spawnShockwave(this.player.pos, 6.2, 0xffd23f);
      } else if (gold || isFever) {
        this.vfx.spawnShockwave(this.player.pos, 3.6, 0xff9b28);
      }
    }

    // 招式大字与得分飘字
    const multTag = mult > 1 ? `×${mult}` : '';
    const moveText = heavy
      ? (hits > 1 ? `重拍爆击！×${hits}` : '重拍爆击！')
      : `${sw.label}${multTag}`;
    this.showAttackCallout(moveText, heavy);

    if (hits > 0) {
      const popupPos = hitList[0].n.pos;
      this.spawnWorldPopup(popupPos, `+${gained.toLocaleString()}`, heavy || gold ? 'score-big' : 'score', 2.0);
    } else {
      this.spawnWorldPopup(this.player.pos, `+${gained.toLocaleString()}`, 'score', 2.4);
    }

    this.checkWaveAdvance();
  }

  nudgeClosest(range) {
    const px = this.player.pos.x, pz = this.player.pos.z;
    for (const n of this.crowd.standingList()) {
      const dx = n.pos.x - px, dz = n.pos.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < range && d > 0.01) {
        n.pos.x += (dx / d) * 0.45;
        n.pos.z += (dz / d) * 0.45;
      }
    }
  }

  findNearestEnemy(maxDist = 10) {
    const px = this.player.pos.x, pz = this.player.pos.z;
    let best = null, bestD2 = maxDist * maxDist;
    for (const n of this.crowd.standingList()) {
      const dx = n.pos.x - px, dz = n.pos.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; best = n; }
    }
    return best;
  }

  // ---------- 结算 ----------
  finishToResult(reason = 'manual') {
    this.phase = 'result';
    this.audio.stopMusic();
    this.audio.stopMovie(0.1);
    this.rickVideo.pause();

    this.dom.stealthHud.classList.add('hidden');
    this.dom.alertModal.classList.add('hidden');
    this.dom.fightHud.classList.add('hidden');
    this.dom.topBar.classList.remove('hidden');
    this.dom.resultModal.classList.remove('hidden');

    const titleMap = {
      miss: '被整厅观众抬出去了！',
      clear: '全场清场！你是影院传说！',
      manual: '影院大乱斗结算',
    };
    this.dom.resTitle.textContent = titleMap[reason] || '影院大乱斗结算';
    this.dom.resBags.textContent = `${this.bagsOpened} 包`;
    this.dom.resKnocked.textContent = `${this.knockedTotal} 人`;
    this.dom.resScore.textContent = this.score.toLocaleString();
    this.dom.resMaxCombo.textContent = `${this.maxCombo} 连拍`;
    this.dom.resDetail.textContent = `PERFECT ${this.stats.perfect} · GREAT ${this.stats.great} · GOOD ${this.stats.good} · MISS ${this.stats.miss}`;

    let rank = '礼貌观影人';
    if (this.knockedTotal >= 400) rank = '影院战神 · 乐视大魔王';
    else if (this.knockedTotal >= 200) rank = '狂暴拆袋宗师';
    else if (this.knockedTotal >= 80) rank = '整厅公敌';
    else if (this.bagsOpened >= 5) rank = '潜行偷吃大师';
    this.dom.resRank.textContent = rank;
  }

  // ---------- 帧循环 ----------
  _loop(now) {
    requestAnimationFrame(this._loop);
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    dt = Math.min(dt, 0.05);

    if (this.hitStop > 0) {
      this.hitStop -= dt;
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.phase === 'stealth') this.updateStealth(dt);
    else if (this.phase === 'alert') this.updateAlert(dt);
    else if (this.phase === 'fight') this.updateFight(dt);
    else {
      this.crowd.update(dt, { isOverSeats: this.cinema.isOverSeats });
      this.vfx.update(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.drawFxOverlay();
  }

  // ---------- 第一阶段更新 ----------
  updateStealth(dt) {
    this.movie.update(dt);
    this.audio.setMovieVolume(this.movie.vol);
    this.cinema.screenLight.intensity = 22 + this.movie.vol * 34;

    // 键盘拉扯支持：按住空格/J/K/左右方向键即可拉扯，快速连按力度更大
    const keyPull = this.keys.has('Space') || this.keys.has('KeyJ') || this.keys.has('KeyK') || this.keys.has('ArrowLeft') || this.keys.has('ArrowRight');
    if (keyPull && !this.isPointerPulling) {
      this.hasTouched = true;
      this.pullInput = Math.min(1, this.pullInput + dt * 2.8);
    } else if (this.isPointerPulling) {
      // 按住鼠标/手指时至少保持温柔拉扯力度，拖动越快力度越高
      this.pullInput = Math.max(this.pullInput * Math.pow(0.08, dt), 0.24);
    } else {
      this.pullInput *= Math.pow(0.004, dt);
      if (this.pullInput < 0.01) this.pullInput = 0;
    }

    if (this.popHoldTimer > 0) {
      this.popHoldTimer -= dt;
      this.bagVol *= Math.pow(0.02, dt);
    } else {
      // 撕袋音量 & 袋口进度
      const targetVol = this.pullInput;
      this.bagVol += (targetVol - this.bagVol) * Math.min(1, dt * 12);

      if (this.pullInput > 0.05) {
        // 撕开速度与拉扯力度成正比：大声时猛撕约 0.8s 一包，安静时轻撕约 3.5s 一包
        const speed = 0.22 + this.pullInput * 1.18;
        this.tearProgress = Math.min(1, this.tearProgress + speed * dt);

        // 塑料袋沙沙声
        this.crinkleTimer -= dt;
        if (this.crinkleTimer <= 0) {
          this.audio.crinkle(this.bagVol);
          this.crinkleTimer = Math.max(0.045, 0.14 - this.bagVol * 0.09);
        }

        // 是否被观众听到
        const excess = this.bagVol - (this.movie.vol + 0.08);
        if (excess > 0) {
          this.anger = Math.min(1, this.anger + excess * 1.15 * dt);
          this.tskCooldown -= dt;
          if (this.tskCooldown <= 0 && excess > 0.08) {
            this.tskCooldown = 1.6;
            this.audio.tsk();
            this.showShout('「啧！」', 1.1);
            // 前排观众回头怒瞪
            for (const w of this.frontWatchers) {
              if (Math.random() < 0.7) w.lookTarget = Math.PI * (Math.random() < 0.5 ? 0.92 : -0.92);
            }
          }
        }
      } else {
        // 完全静止时极缓慢消气，维持紧张感
        this.anger = Math.max(0, this.anger - 0.018 * dt);
        for (const w of this.frontWatchers) w.lookTarget *= Math.pow(0.35, dt);
      }

      // 拆开一包！
      if (this.tearProgress >= 1) {
        this.bagsOpened++;
        this.tearProgress = 0;
        this.popHoldTimer = 0.82;
        this.pullInput = 0;
        this.audio.bagPop();
        this.bagRig.triggerPop(this.bagsOpened);
        this.dom.bagCount.textContent = `${this.bagsOpened} 包`;
      }

      // 怒气满格 -> 整厅暴走！
      if (this.anger >= 1) {
        this.triggerAlert();
        return;
      }
    }

    // 相机微动（安静呼吸感）
    const t = performance.now() * 0.001;
    this.camera.position.set(Math.sin(t * 0.7) * 0.015, 1.56 + Math.cos(t * 1.1) * 0.01, this.camSeatZ);
    this.camera.lookAt(0, 3.15, HALL.screenZ);

    this.bagRig.update(dt, this.bagVol, this.tearProgress, this.width / Math.max(1, this.height));
    this.crowd.update(dt, { isOverSeats: this.cinema.isOverSeats });

    // 更新第一阶段 HUD 四个进度条
    this.updateStealthHud();
  }

  updateStealthHud() {
    const mv = Math.round(this.movie.vol * 100);
    const bv = Math.round(this.bagVol * 100);
    const ag = Math.round(this.anger * 100);
    const tp = Math.round(this.tearProgress * 100);

    const d = this.dom;
    d.barMovie.style.width = `${mv}%`;
    d.barMovie.style.background = this.movie.vol > 0.55 ? '#ead462' : '#73bdf5';

    d.barBag.style.width = `${bv}%`;
    const noisy = this.bagVol > this.movie.vol + 0.08;
    d.barBag.style.background = noisy ? '#f0643b' : '#5ad8b8';

    d.barAnger.style.width = `${ag}%`;
    d.barAnger.style.background = this.anger > 0.75 ? '#ef4444' : (this.anger > 0.45 ? '#f5b041' : '#5cd6c4');

    d.barTear.style.width = `${tp}%`;

    if (this.popHoldTimer > 0) {
      d.stealthHint.textContent = '拆开了！下一包';
      d.stealthHint.style.color = '#fde047';
    } else if (!this.hasTouched) {
      d.stealthHint.textContent = '按住画面左右拖动撕袋（或按住空格键）';
      d.stealthHint.style.color = '#e2e8f0';
    } else if (this.movie.state === 'loud') {
      d.stealthHint.textContent = '电影很大声，快撕！';
      d.stealthHint.style.color = '#fde047';
    } else if (this.movie.state === 'rising' || this.movie.state === 'falling') {
      d.stealthHint.textContent = '声音在变，抓准时机';
      d.stealthHint.style.color = '#93c5fd';
    } else {
      d.stealthHint.textContent = '现在很安静，轻轻撕';
      d.stealthHint.style.color = '#cbd5e1';
    }
  }

  // ---------- 众怒过渡更新 ----------
  updateAlert(dt) {
    this.alertTimer += dt;
    this.bagRig.update(dt, 0, 0, this.width / Math.max(1, this.height));

    const camPos = this.camera.position;
    for (const n of this._alertCrowd || []) {
      if (n.state === 'seated' && this.alertTimer >= n._standDelay) {
        n.state = 'stand';
        n.targetYaw = Math.atan2(camPos.x - n.pos.x, camPos.z - n.pos.z);
      }
      if (n.state === 'stand' && this.alertTimer >= n._rushDelay) {
        n.state = 'approach';
        n.stopDist = rnd(1.35, 3.0);
        n.speed = rnd(2.0, 3.1);
      }
    }

    if (this.alertStep === 0 && this.alertTimer >= 1.25) {
      this.alertStep = 1;
      this.dom.alertModal.classList.remove('hidden');
    }
    if (this.alertStep === 1 && this.alertTimer >= 2.2) {
      this.alertStep = 2;
      this.showShout('「后面那个！对，就你！」', 3.5);
    }

    this.crowd.update(dt, {
      player: new THREE.Vector3(camPos.x, 0, camPos.z - 0.55),
      playerSolid: true,
      isOverSeats: this.cinema.isOverSeats,
    });
  }

  // ---------- 第二阶段：音游无双更新 ----------
  updateFight(dt) {
    const songT = this.audio.musicTime();
    const duration = this.beatmap ? this.beatmap.duration : 213;

    // 精准同步 Rick Astley 银幕视频与 WebAudio 音乐时钟（±75ms 内严丝合缝）
    if (this.rickVideo.readyState >= 2 && songT >= 0 && songT < duration - 0.5) {
      if (this.rickVideo.paused) {
        this.rickVideo.currentTime = songT;
        this.rickVideo.play().catch(() => {});
      } else if (Math.abs(this.rickVideo.currentTime - songT) > 0.085) {
        this.rickVideo.currentTime = songT;
      }
    }

    // 歌曲播完 -> 胜利结算！
    if (songT >= duration - 0.25 && this.audio.musicPlaying === false && songT > 5) {
      this.finishToResult('clear');
      return;
    }

    // 狂热倒计时
    if (this.feverTimer > 0) {
      this.feverTimer = Math.max(0, this.feverTimer - dt);
      this.feverGauge = (this.feverTimer / FEVER_DURATION) * 100;
    }
    this.dom.feverOverlay.classList.toggle('active', this.feverTimer > 0);

    // 连锁撞飞计时窗口
    if (this.chainWindowTimer > 0) {
      this.chainWindowTimer -= dt;
      if (this.chainWindowTimer <= 0) this.chainCount = 0;
    }

    // 基于精确拍点表（含每小节零相位校准）计算实时节拍脉冲
    let beatPulse = 0;
    let isBarBeat = false;
    let isChorus = false;
    if (this.beats.length) {
      while (this.lastBeatIdx + 1 < this.beats.length && this.beats[this.lastBeatIdx + 1].t <= songT) {
        this.lastBeatIdx++;
      }
      const curB = this.beats[Math.max(0, this.lastBeatIdx)];
      const nxtB = this.beats[Math.min(this.beats.length - 1, this.lastBeatIdx + 1)];
      if (curB && songT >= curB.t) {
        const span = Math.max(0.2, (nxtB && nxtB !== curB) ? (nxtB.t - curB.t) : (this.beatmap.beatPeriod || 0.528));
        const frac = Math.min(1, Math.max(0, (songT - curB.t) / span));
        beatPulse = Math.pow(1 - frac, 2.8);
        isBarBeat = !!curB.bar;
        isChorus = !!curB.chorus;
      }
    } else {
      const period = this.beatmap ? this.beatmap.beatPeriod : 0.528;
      const firstB = this.beatmap ? this.beatmap.firstBeat : 0.351;
      const beatFrac = (((songT - firstB) / period) % 1 + 1) % 1;
      beatPulse = Math.pow(1 - beatFrac, 2.8);
    }

    // 影厅灯光 + 判定线 + 甩飞按钮 全部随音乐鼓点律动！
    this.cinema.setBeatPulse(beatPulse, isChorus, this.feverTimer > 0, isBarBeat);
    this.dom.noteTrack.style.setProperty('--beat', beatPulse.toFixed(3));
    if (!this.dom.btnSwing.classList.contains('pressed') && this.heavyCharge < 4) {
      this.dom.btnSwing.style.transform = `scale(${(1 + beatPulse * 0.045).toFixed(3)})`;
    } else {
      this.dom.btnSwing.style.transform = '';
    }

    // 玩家移动输入（摇杆 + 键盘 WASD / 方向键）
    let ix = this.joy.x, iz = this.joy.y;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz += 1;
    // 第一人称下按视角朝向移动；第三人称下屏幕上方永远是 -Z（朝向银幕），左右是 ±X，超级直觉！
    if (this.firstPerson) {
      const sy = Math.sin(this.player.yaw), cy = Math.cos(this.player.yaw);
      const fwd = -iz, right = ix;
      this.player.move(dt, sy * fwd - cy * right, cy * fwd + sy * right, 6.2);
    } else {
      this.player.move(dt, ix, iz, 6.6);
    }

    this.player.update(dt, this.feverTimer > 0, this.heavyCharge >= 4, beatPulse);

    // 镜头跟随（第三人称高角度既看清全场围殴，又让银幕上的 Rick Astley 全程抢镜！）
    this.shake = Math.max(0, this.shake - dt * 3.8);
    const shX = (Math.random() - 0.5) * this.shake * 0.42;
    const shY = (Math.random() - 0.5) * this.shake * 0.34;
    const p = this.player.pos;
    if (this.firstPerson) {
      const lookX = p.x + Math.sin(this.player.yaw) * 10;
      const lookZ = p.z + Math.cos(this.player.yaw) * 10;
      this.camera.position.set(p.x + shX * 0.5, 1.72 + shY * 0.5, p.z);
      this.camera.lookAt(lookX, 2.2, lookZ);
    } else {
      const desiredX = p.x * 0.78 + shX;
      const desiredZ = Math.min(HALL.zMax - 0.15, p.z + 6.9);
      const desiredY = 5.35 + shY;
      this.camera.position.x += (desiredX - this.camera.position.x) * Math.min(1, dt * 8);
      this.camera.position.y += (desiredY - this.camera.position.y) * Math.min(1, dt * 8);
      this.camera.position.z += (desiredZ - this.camera.position.z) * Math.min(1, dt * 8);
      this.camera.lookAt(p.x * 0.65, 1.15, p.z - 4.2);
    }

    // 刷新群众与补充兵力
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 1.6;
      const standingCount = this.crowd.standingList().length;
      const targetPop = Math.min(130, 58 + this.wave * 10);
      if (standingCount < targetPop) {
        this.spawnWaveMob(Math.min(24, targetPop - standingCount), false);
      }
    }

    this.crowd.update(dt, {
      player: this.player.pos,
      playerSolid: true,
      isOverSeats: this.cinema.isOverSeats,
      beatPulse,
    });
    this.vfx.update(dt);

    // 锁定最近的敌人（用于绘制酷炫目标圆环）
    this.lockedTarget = this.findNearestEnemy(7.5);

    // 更新音符轨道 & 检查 MISS
    this.updateNoteTrack(songT);
    this.updateFightHud(songT);
  }

  // ---------- 音符轨道渲染与 MISS 判定 ----------
  updateNoteTrack(songT) {
    const track = this.dom.noteTrack;
    const hitPct = 18; // 判定白线位于轨道左起 18%
    while (this.noteCursor < this.notes.length) {
      const n = this.notes[this.noteCursor];
      if (n.hit || n.missed) { this.noteCursor++; continue; }
      if (songT - n.t > HIT_GOOD) {
        n.missed = true;
        this.removeNoteEl(n.idx);
        this.noteCursor++;
        this.onMiss();
        if (this.phase !== 'fight') return;
      } else {
        break;
      }
    }

    // 滚动小节线与拍点刻度线，让眼睛一眼锁定 113.6 BPM 节奏网格！
    while (this.beatCursor < this.beats.length && songT - this.beats[this.beatCursor].t > 0.25) {
      const old = this.beatEls.get(this.beatCursor);
      if (old) { old.remove(); this.beatEls.delete(this.beatCursor); }
      this.beatCursor++;
    }
    for (let i = this.beatCursor; i < this.beats.length; i++) {
      const b = this.beats[i];
      const dtB = b.t - songT;
      if (dtB > LOOKAHEAD) break;
      let el = this.beatEls.get(i);
      if (!el) {
        el = document.createElement('div');
        el.className = b.bar ? 'beat-tick bar' : 'beat-tick';
        track.insertBefore(el, track.firstChild);
        this.beatEls.set(i, el);
      }
      const xPct = hitPct + (dtB / LOOKAHEAD) * (100 - hitPct);
      el.style.left = `${xPct}%`;
    }

    // 显示未来 LOOKAHEAD 秒内的音符
    for (let i = this.noteCursor; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.hit || n.missed) continue;
      const dtNote = n.t - songT;
      if (dtNote > LOOKAHEAD) break;
      if (dtNote < -HIT_GOOD - 0.05) { this.removeNoteEl(n.idx); continue; }
      let el = this.noteEls.get(n.idx);
      if (!el) {
        el = document.createElement('div');
        el.className = n.gold ? 'note-diamond gold' : (n.kind === 'eighth' || n.kind === 'fill' ? 'note-diamond eighth' : 'note-diamond');
        track.appendChild(el);
        this.noteEls.set(n.idx, el);
      }
      const xPct = hitPct + (dtNote / LOOKAHEAD) * (100 - hitPct);
      el.style.left = `${xPct}%`;
    }
  }

  removeNoteEl(idx) {
    const el = this.noteEls.get(idx);
    if (el) { el.remove(); this.noteEls.delete(idx); }
  }

  clearNoteTrack() {
    for (const el of this.noteEls.values()) el.remove();
    this.noteEls.clear();
    for (const el of this.beatEls.values()) el.remove();
    this.beatEls.clear();
  }

  onMiss() {
    this.missCount++;
    this.stats.miss++;
    this.combo = 0;
    this.heavyCharge = 0;
    this.audio.miss();
    this.showJudgment('MISS', '漏拍', false);
    this.updateHeartsUI();
    this.updateActionBtn();
    this.updateFightHud();
    if (this.missCount >= MAX_MISS) {
      this.finishToResult('miss');
    }
  }

  // ---------- 2D 叠加层：目标准星（投影到屏幕） ----------
  drawFxOverlay() {
    const ctx = this.fxCtx;
    ctx.clearRect(0, 0, this.width, this.height);
    if (this.phase !== 'fight' || !this.lockedTarget) return;

    const p = this.lockedTarget.pos.clone();
    p.y += 1.05;
    p.project(this.camera);
    if (p.z > 1) return;

    const sx = (p.x * 0.5 + 0.5) * this.width;
    const sy = (-p.y * 0.5 + 0.5) * this.height;
    const t = performance.now() * 0.004;
    const isHeavy = this.heavyCharge >= 4;
    const r = (isHeavy ? 46 : 36) + Math.sin(t * 2.5) * 3;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.strokeStyle = isHeavy ? 'rgba(255,212,72,0.88)' : 'rgba(130,235,245,0.78)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = isHeavy ? 'rgba(255,150,40,0.45)' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, t, t + Math.PI * 1.45);
    ctx.stroke();

    // 中心小白点
    ctx.fillStyle = isHeavy ? '#ffe066' : '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ---------- UI 更新工具 ----------
  buildHeartsUI() {
    const box = this.dom.heartsBox;
    box.innerHTML = '';
    this.heartEls = [];
    for (let i = 0; i < MAX_MISS; i++) {
      const s = document.createElement('span');
      s.className = 'heart';
      s.textContent = '♥';
      box.appendChild(s);
      this.heartEls.push(s);
    }
  }

  updateHeartsUI() {
    const left = Math.max(0, MAX_MISS - this.missCount);
    for (let i = 0; i < this.heartEls.length; i++) {
      this.heartEls[i].classList.toggle('lost', i >= left);
    }
  }

  updateActionBtn() {
    const heavy = this.heavyCharge >= 4;
    this.dom.btnSwing.classList.toggle('heavy', heavy);
    this.dom.btnSwingLabel.textContent = heavy ? '重击' : '甩飞';
    // 圆环蓄力进度（SVG stroke-dashoffset）
    const circ = 2 * Math.PI * 46;
    const ratio = heavy ? 1 : this.heavyCharge / 4;
    this.dom.btnSwingRing.style.strokeDasharray = `${circ}`;
    this.dom.btnSwingRing.style.strokeDashoffset = `${circ * (1 - ratio)}`;
  }

  updateFightHud(songT = this.audio.musicTime()) {
    const d = this.dom;
    const dur = this.beatmap ? this.beatmap.duration : 213;
    const remain = Math.max(0, dur - Math.max(0, songT));
    d.waveTimer.textContent = `第 ${this.wave} 波  ${fmtTime(remain)}`;
    d.knockedCount.textContent = `已甩飞 ${this.knockedTotal} 人`;
    d.feverBar.style.width = `${Math.min(100, this.feverGauge)}%`;
    d.feverBar.classList.toggle('fever', this.feverTimer > 0);
    d.missCounter.textContent = `MISS ${this.missCount} / ${MAX_MISS}`;
    d.scoreText.textContent = this.score.toLocaleString();

    // 段落名（前奏 / 主歌 / 导歌 / 副歌 / 间奏 / 尾声）
    if (this.beatmap && this.beatmap.sections) {
      let sec = this.beatmap.sections[0]?.label || '前奏';
      for (const s of this.beatmap.sections) {
        if (songT >= s.t) sec = s.label; else break;
      }
      if (sec !== this.lastSectionLabel) {
        if (this.lastSectionLabel && sec === '副歌') {
          this.showBanner('副歌高能！', 'fever');
        }
        this.lastSectionLabel = sec;
      }
      d.sectionLabel.textContent = sec;
      d.sectionLabel.classList.toggle('chorus', sec === '副歌');
    }

    // 左侧大号连拍数字
    if (this.combo > 0) {
      d.comboBox.classList.remove('hidden');
      d.comboNum.textContent = String(this.combo);
    } else {
      d.comboBox.classList.add('hidden');
    }
  }

  showShout(text, dur = 1.6) {
    const el = this.dom.shoutBubble;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this._shoutTid);
    this._shoutTid = setTimeout(() => el.classList.remove('show'), dur * 1000);
  }

  showBanner(text, kind = 'wave') {
    const el = this.dom.bannerEl;
    el.textContent = text;
    el.className = `banner show ${kind}`;
    void el.offsetWidth;
    clearTimeout(this._bannerTid);
    this._bannerTid = setTimeout(() => el.classList.remove('show'), 1450);
  }

  showAttackCallout(text, heavy = false) {
    const el = this.dom.attackCallout;
    el.textContent = text;
    el.className = heavy ? 'attack-callout heavy pop' : 'attack-callout pop';
    void el.offsetWidth;
    clearTimeout(this._atkTid);
    this._atkTid = setTimeout(() => el.classList.remove('pop'), 520);
  }

  showJudgment(grade, subText, gold) {
    const j = this.dom.judgeMain;
    const s = this.dom.judgeSub;
    const labelMap = { PERFECT: 'PERFECT', GREAT: 'GREAT', GOOD: 'GOOD', MISS: 'MISS', EXTRA: '多按' };
    j.textContent = labelMap[grade] || grade;
    j.className = `judge-main g-${grade.toLowerCase()}${gold ? ' gold' : ''} pop`;
    void j.offsetWidth;
    s.textContent = subText || '';
    clearTimeout(this._judgeTid);
    this._judgeTid = setTimeout(() => {
      j.classList.remove('pop');
      j.textContent = '';
      s.textContent = '';
    }, 520);
  }

  pulseJudgmentLine(gold) {
    const el = this.dom.judgeDiamond;
    el.classList.remove('hit', 'hit-gold');
    void el.offsetWidth;
    el.classList.add(gold ? 'hit-gold' : 'hit');
  }

  spawnWorldPopup(worldPos, text, kind = 'knock', yOff = 1.6) {
    const v = worldPos.clone();
    v.y += yOff;
    v.project(this.camera);
    if (v.z > 1) return;
    const x = THREE.MathUtils.clamp((v.x * 0.5 + 0.5) * this.width + rnd(-26, 26), 44, this.width - 44);
    const y = THREE.MathUtils.clamp((-v.y * 0.5 + 0.5) * this.height + rnd(-16, 16), 80, this.height - 180);
    const el = document.createElement('div');
    el.className = `float-pop ${kind}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.dom.popupLayer.appendChild(el);
    setTimeout(() => el.remove(), 750);
  }

  clearFightPopups() {
    this.dom.popupLayer.innerHTML = '';
    this.dom.judgeMain.textContent = '';
    this.dom.judgeSub.textContent = '';
    this.dom.attackCallout.className = 'attack-callout';
    this.dom.bannerEl.className = 'banner';
  }

  togglePov() {
    this.firstPerson = !this.firstPerson;
    this.player.setFirstPerson(this.firstPerson);
    this.dom.btnPov.textContent = this.firstPerson ? '第三人称' : '第一人称';
    this.updateCameraFov();
  }

  toggleSound() {
    this.audio.init();
    this.audio.resume();
    this.audio.setEnabled(!this.audio.enabled);
    this.dom.btnSound.textContent = this.audio.enabled ? '声音 开' : '声音 关';
  }
}
