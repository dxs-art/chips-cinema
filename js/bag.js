// 第一阶段前景：3D 双手 + 可拉伸撕裂的「乐视」薯片袋（简体中文）
import * as THREE from 'three';

const FLAVORS = [
  { name: '原味', cTop: '#ffe35c', cMid: '#f4b817', cBot: '#c78306', sheen: '#fff6b8' },
  { name: '烤肉', cTop: '#ff9d47', cMid: '#e86819', cBot: '#a93a05', sheen: '#ffd2a1' },
  { name: '黄瓜', cTop: '#b4e854', cMid: '#72b626', cBot: '#3f760e', sheen: '#e2ffaa' },
];

export function createBagTexture(flavorIdx = 0) {
  const fl = FLAVORS[flavorIdx % FLAVORS.length];
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const x = c.getContext('2d');

  // 金属铝箔底色渐变
  const bg = x.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, fl.cTop);
  bg.addColorStop(0.45, fl.cMid);
  bg.addColorStop(1, fl.cBot);
  x.fillStyle = bg;
  x.fillRect(0, 0, 512, 512);

  // 顶部金属压纹竖条（封口锯齿纹）
  for (let i = 0; i < 512; i += 8) {
    x.fillStyle = i % 16 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(60,30,0,0.24)';
    x.fillRect(i, 0, 4, 46);
  }
  x.fillStyle = 'rgba(0,0,0,0.22)';
  x.fillRect(0, 44, 512, 5);

  // 铝箔竖向褶皱高光
  for (let i = 0; i < 16; i++) {
    const px = (i + 0.5) * (512 / 16) + Math.sin(i * 2.3) * 8;
    const g = x.createLinearGradient(px - 22, 0, px + 22, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.45, i % 2 ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.12)');
    g.addColorStop(0.55, i % 2 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(px - 22, 46, 44, 466);
  }

  // 经典黄色太阳圆（靠上布局，确保底部进度面板绝不遮挡「乐视」大字）
  const sunG = x.createRadialGradient(256, 178, 20, 256, 190, 132);
  sunG.addColorStop(0, '#fff7b0');
  sunG.addColorStop(0.65, '#ffe052');
  sunG.addColorStop(1, 'rgba(255,210,60,0.0)');
  x.fillStyle = sunG;
  x.beginPath();
  x.arc(256, 192, 132, 0, Math.PI * 2);
  x.fill();

  x.fillStyle = '#ffec7d';
  x.beginPath();
  x.arc(256, 194, 106, 0, Math.PI * 2);
  x.fill();

  // 微弱英文水印 LE SHI
  x.fillStyle = 'rgba(255,255,255,0.52)';
  x.font = 'bold 22px "Arial Rounded MT Bold", Arial, sans-serif';
  x.textAlign = 'center';
  x.fillText('L E   S H I', 256, 142);

  // 红色波浪丝带横幅
  x.save();
  x.shadowColor = 'rgba(80,0,0,0.45)';
  x.shadowBlur = 14;
  x.shadowOffsetY = 6;
  const ribG = x.createLinearGradient(60, 155, 452, 315);
  ribG.addColorStop(0, '#c61c18');
  ribG.addColorStop(0.5, '#e82a20');
  ribG.addColorStop(1, '#b51412');
  x.fillStyle = ribG;
  x.beginPath();
  x.moveTo(50, 194);
  x.bezierCurveTo(160, 152, 340, 206, 462, 152);
  x.lineTo(448, 304);
  x.bezierCurveTo(336, 356, 160, 306, 64, 346);
  x.closePath();
  x.fill();
  x.restore();

  // 丝带顶部高光描边
  x.strokeStyle = 'rgba(255,220,160,0.45)';
  x.lineWidth = 4;
  x.beginPath();
  x.moveTo(54, 198);
  x.bezierCurveTo(162, 157, 338, 211, 458, 158);
  x.stroke();

  // 简体中文大字：乐视
  x.save();
  x.translate(256, 254);
  x.rotate(-0.07);
  x.font = '900 128px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineWidth = 10;
  x.strokeStyle = 'rgba(115, 10, 8, 0.85)';
  x.strokeText('乐视', 0, 5);
  const txtG = x.createLinearGradient(0, -56, 0, 56);
  txtG.addColorStop(0, '#ffffff');
  txtG.addColorStop(0.75, '#f2f2f2');
  txtG.addColorStop(1, '#dcdcdc');
  x.fillStyle = txtG;
  x.fillText('乐视', 0, 0);
  x.restore();

  // 底部口味小标签
  x.fillStyle = 'rgba(255,255,255,0.82)';
  x.font = 'bold 26px "Microsoft YaHei", "PingFang SC", sans-serif';
  x.textAlign = 'center';
  x.fillText(`香脆洋芋片 · ${fl.name}`, 256, 396);

  // 边缘立体阴影
  const edge = x.createLinearGradient(0, 0, 512, 0);
  edge.addColorStop(0, 'rgba(0,0,0,0.34)');
  edge.addColorStop(0.14, 'rgba(0,0,0,0)');
  edge.addColorStop(0.86, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.34)');
  x.fillStyle = edge;
  x.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makePillowBagGeo() {
  const segX = 28, segY = 20;
  const geo = new THREE.PlaneGeometry(0.62, 0.66, segX, segY);
  const pos = geo.attributes.position;
  const base = new Float32Array(pos.array.length);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const nx = x / 0.31; // -1..1
    const ny = y / 0.33; // -1..1
    // 顶部略宽微张、中部鼓胀如充气枕头
    const bulgeX = Math.max(0, Math.cos(nx * Math.PI * 0.48));
    const bulgeY = Math.max(0, Math.sin((ny + 1) * Math.PI * 0.5));
    const sealPinch = ny > 0.8 ? (1 - (ny - 0.8) / 0.2) : 1;
    let z = 0.085 * bulgeX * Math.pow(bulgeY, 0.7) * Math.max(0, sealPinch);
    // 顶部锯齿波浪褶皱
    if (ny > 0.72) {
      const k = (ny - 0.72) / 0.28;
      z += Math.sin(nx * 22) * 0.006 * k;
    }
    // 柔和竖向折痕
    z += Math.sin(nx * 9.5) * 0.008 * (1 - Math.abs(ny) * 0.4);
    const sx = x * (1 + Math.max(0, ny) * 0.09);
    // 顶部锯齿边缘
    let sy = y;
    if (ny > 0.96) {
      sy += (Math.abs(Math.sin(nx * 32)) - 0.5) * 0.012;
    }
    pos.setXYZ(i, sx, sy, z);
  }
  base.set(pos.array);
  geo.userData.base = base;
  geo.computeVertexNormals();
  return geo;
}

function makeHand(side) {
  // side: -1 左手, +1 右手
  const root = new THREE.Group();
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x1a3852, roughness: 0.78, metalness: 0.05 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0x0f2234, roughness: 0.8 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xeea87e, roughness: 0.55, metalness: 0.02 });
  const nailMat = new THREE.MeshStandardMaterial({ color: 0xf6c3a1, roughness: 0.42 });

  // 前臂衣袖（斜向伸入屏幕角落）
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.115, 0.58, 16), sleeveMat);
  arm.position.set(side * 0.16, -0.26, 0.04);
  arm.rotation.z = side * 0.48;
  arm.rotation.x = 0.28;
  root.add(arm);

  // 两道深色袖口条纹
  for (let k = 0; k < 2; k++) {
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.091 + k * 0.004, 0.008, 8, 20), cuffMat);
    stripe.position.set(side * (0.055 + k * 0.022), -0.055 - k * 0.032, 0.012 + k * 0.006);
    stripe.rotation.x = Math.PI / 2 + 0.28;
    stripe.rotation.y = -side * 0.48;
    root.add(stripe);
  }

  // 圆润手掌主体
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.102, 16, 14), skinMat);
  palm.scale.set(1.12, 0.95, 0.88);
  palm.position.set(side * 0.025, 0.025, -0.005);
  root.add(palm);

  // 正面捏袋大拇指（醒目的圆润拇指+指甲）
  const thumbGrp = new THREE.Group();
  thumbGrp.position.set(-side * 0.035, 0.02, 0.058);
  thumbGrp.rotation.z = side * 0.52;
  thumbGrp.rotation.y = -side * 0.22;
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.085, 8, 12), skinMat);
  thumb.rotation.z = Math.PI / 2;
  thumbGrp.add(thumb);
  const nail = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), nailMat);
  nail.scale.set(0.95, 0.72, 0.24);
  nail.position.set(-side * 0.044, 0.003, 0.036);
  thumbGrp.add(nail);
  root.add(thumbGrp);

  // 背面抓握的四根手指（隐约露在袋口上方和后方）
  for (let f = 0; f < 3; f++) {
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.075, 6, 10), skinMat);
    finger.position.set(-side * (0.01 + f * 0.012), 0.072 - f * 0.035, -0.055);
    finger.rotation.z = Math.PI / 2 - side * 0.2;
    root.add(finger);
  }

  return root;
}

export class ChipBagRig {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.position.set(0, -0.34, -1.06);
    this.camera.add(this.root);

    // 专属柔和前照明，让手与金属铝箔袋在昏暗影厅中依然立体有光泽
    this.keyLight = new THREE.PointLight(0xffe7c6, 2.2, 4.5, 1.5);
    this.keyLight.position.set(0.15, 0.55, 0.65);
    this.root.add(this.keyLight);

    this.flavorTextures = FLAVORS.map((_, i) => createBagTexture(i));
    this.flavorIdx = 0;

    // 袋子容器
    this.bagWrap = new THREE.Group();
    this.root.add(this.bagWrap);

    this.geo = makePillowBagGeo();
    this.mat = new THREE.MeshStandardMaterial({
      map: this.flavorTextures[0],
      roughness: 0.28,
      metalness: 0.34,
      side: THREE.DoubleSide,
    });
    this.bagMesh = new THREE.Mesh(this.geo, this.mat);
    this.bagWrap.add(this.bagMesh);

    // 袋口内部银箔暗衬（撕开时露出）
    this.innerGeo = new THREE.PlaneGeometry(0.54, 0.22, 10, 4);
    this.innerMat = new THREE.MeshStandardMaterial({ color: 0x353942, roughness: 0.35, metalness: 0.7, side: THREE.DoubleSide });
    this.innerMesh = new THREE.Mesh(this.innerGeo, this.innerMat);
    this.innerMesh.position.set(0, 0.21, -0.025);
    this.bagWrap.add(this.innerMesh);

    // 爆袋时飞出的洋芋片粒子
    this.chips = [];
    const chipGeo = new THREE.CircleGeometry(0.032, 7);
    const chipMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.6, side: THREE.DoubleSide });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(chipGeo, chipMat);
      m.visible = false;
      this.root.add(m);
      this.chips.push({ m, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, life: 0 });
    }

    // 双手
    this.handL = makeHand(-1);
    this.handR = makeHand(1);
    this.handL.position.set(-0.32, 0.22, 0.03);
    this.handR.position.set(0.32, 0.22, 0.03);
    this.root.add(this.handL, this.handR);

    this.time = 0;
    this.dropT = 0;        // >0 正在下降隐藏（爆袋换下一包或被抓包）
    this.riseT = 0;        // >0 新袋上升动画
    this.hidden = false;
    this.popState = 'idle'; // idle | popping | rising | lowered
  }

  setFlavor(idx) {
    this.flavorIdx = ((idx % FLAVORS.length) + FLAVORS.length) % FLAVORS.length;
    this.mat.map = this.flavorTextures[this.flavorIdx];
    this.mat.needsUpdate = true;
  }

  setVisible(v) {
    this.root.visible = v;
  }

  triggerPop(nextFlavorIdx) {
    this.popState = 'popping';
    this.dropT = 0;
    this._nextFlavor = nextFlavorIdx;
    // 迸发金黄洋芋片
    for (const c of this.chips) {
      c.m.visible = true;
      c.m.position.set((Math.random() - 0.5) * 0.22, 0.3, 0.02);
      c.vx = (Math.random() - 0.5) * 1.1;
      c.vy = 0.7 + Math.random() * 0.9;
      c.vz = 0.25 + Math.random() * 0.5;
      c.rx = (Math.random() - 0.5) * 12;
      c.ry = (Math.random() - 0.5) * 12;
      c.life = 0.65 + Math.random() * 0.3;
    }
  }

  lowerDown() {
    this.popState = 'lowered';
    this.dropT = 0;
  }

  reset(flavorIdx = 0) {
    this.popState = 'rising';
    this.riseT = 0;
    this.setFlavor(flavorIdx);
    this.root.visible = true;
    this.root.position.set(0, -0.34, -1.06);
    for (const c of this.chips) c.m.visible = false;
  }

  /**
   * @param {number} dt
   * @param {number} pullIntensity 0..1 当前拉扯力度
   * @param {number} tearProgress 0..1 袋口撕开进度
   * @param {number} aspect 当前视口宽高比，用于自适应宽屏/竖屏缩放
   */
  update(dt, pullIntensity = 0, tearProgress = 0, aspect = 1) {
    this.time += dt;
    // 适配不同纵横比：留出中景座椅与观众头顶，同时让「乐视」大字清楚露在进度面板上方
    const scale = aspect < 0.75 ? 0.78 : aspect > 1.3 ? 0.88 : 0.84;
    this.root.scale.setScalar(scale);

    // 处理弹飞薯片粒子
    for (const c of this.chips) {
      if (c.life <= 0) continue;
      c.life -= dt;
      c.vy -= 3.2 * dt;
      c.m.position.x += c.vx * dt;
      c.m.position.y += c.vy * dt;
      c.m.position.z += c.vz * dt;
      c.m.rotation.x += c.rx * dt;
      c.m.rotation.y += c.ry * dt;
      if (c.life <= 0) c.m.visible = false;
    }

    // 整体升降动画
    let yOffset = 0;
    if (this.popState === 'popping') {
      this.dropT += dt;
      const p = Math.min(1, this.dropT / 0.42);
      yOffset = -p * p * 0.95;
      if (p >= 1) {
        this.setFlavor(this._nextFlavor);
        this.popState = 'rising';
        this.riseT = 0;
      }
    } else if (this.popState === 'rising') {
      this.riseT += dt;
      const p = Math.min(1, this.riseT / 0.35);
      const ease = 1 - Math.pow(1 - p, 3);
      yOffset = -(1 - ease) * 0.85;
      if (p >= 1) this.popState = 'idle';
    } else if (this.popState === 'lowered') {
      this.dropT += dt;
      const p = Math.min(1, this.dropT / 0.55);
      yOffset = -p * p * 1.1;
    }

    const breathe = Math.sin(this.time * 2.4) * 0.006;
    const baseY = aspect < 0.8 ? -0.32 : -0.27;
    this.root.position.set(0, baseY + breathe + yOffset, -1.24);

    // 实时顶点变形：拉扯拉伸 + 高频皱褶颤动 + 顶部 V 形撕口
    const pos = this.geo.attributes.position;
    const base = this.geo.userData.base;
    const stretch = pullIntensity * 0.14 + tearProgress * 0.06;
    const jitter = pullIntensity * 0.009;
    const t = this.time * 42;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
      const nx = bx / 0.34;
      const ny = by / 0.33;
      const topFactor = Math.max(0, (ny + 0.3) / 1.3);
      let x = bx * (1 + stretch * topFactor);
      let y = by;
      let z = bz;
      // 撕开进度：中间上方裂开并稍微前翻
      if (tearProgress > 0.04 && ny > 0.35) {
        const centerWeight = Math.max(0, 1 - Math.abs(nx) * 1.85);
        const topW = (ny - 0.35) / 0.65;
        const rip = tearProgress * centerWeight * topW;
        y -= rip * 0.11;
        z += rip * 0.055;
        x += Math.sign(nx || 0.01) * rip * 0.045;
      }
      // 拉扯皱褶震动
      if (jitter > 0.0005) {
        const w = Math.sin(t + nx * 16 + ny * 9) * jitter * (0.4 + topFactor * 0.8);
        z += w;
        y += Math.cos(t * 1.3 + nx * 12) * jitter * 0.35;
      }
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();

    // 同步双手的拉扯位置与颤抖
    const pullX = pullIntensity * 0.055 + tearProgress * 0.025;
    const shakeX = Math.sin(this.time * 48) * pullIntensity * 0.007;
    const shakeY = Math.cos(this.time * 53) * pullIntensity * 0.005;
    this.handL.position.set(-0.315 - pullX + shakeX, 0.215 + shakeY, 0.035);
    this.handR.position.set(0.315 + pullX - shakeX, 0.215 - shakeY, 0.035);
    this.handL.rotation.z = pullIntensity * 0.14;
    this.handR.rotation.z = -pullIntensity * 0.14;
  }
}
