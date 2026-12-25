// 第一阶段银幕上的“电影”：夜空、群山、战斗机；加力燃烧时声音很大
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a);

export class Movie {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024; this.canvas.height = 576;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.t = 0;
    this.vol = 0.12;
    this.state = 'quiet';
    this.stateT = 0;
    this.stateDur = rnd(2.5, 4);
    this.mode = 'film'; // film | warning | off
    this.stars = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random() * 0.6, r: rnd(0.5, 1.8), p: Math.random() * 6 }));
    this.layers = [
      { speed: 18, color: '#2b2f5c', base: 0.62, amp: 0.22, pts: this._ridge(14) },
      { speed: 40, color: '#22264d', base: 0.72, amp: 0.2, pts: this._ridge(18) },
      { speed: 80, color: '#191c3a', base: 0.84, amp: 0.14, pts: this._ridge(24) },
    ];
    this.layerOff = [0, 0, 0];
    this.smoke = [];
  }

  _ridge(n) {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(i === n ? pts[0] : rnd(0.2, 1));
    return pts;
  }

  // 返回电影状态，供 HUD 提示
  get phaseLabel() { return this.state; }

  update(dt) {
    this.t += dt;
    if (this.mode === 'film') {
      this.stateT += dt;
      if (this.stateT >= this.stateDur) {
        this.stateT = 0;
        if (this.state === 'quiet') { this.state = 'rising'; this.stateDur = 0.8; }
        else if (this.state === 'rising') { this.state = 'loud'; this.stateDur = rnd(1.8, 3.2); }
        else if (this.state === 'loud') { this.state = 'falling'; this.stateDur = 0.7; }
        else { this.state = 'quiet'; this.stateDur = rnd(3, 6.5); }
      }
      const p = this.stateT / this.stateDur;
      let target;
      if (this.state === 'quiet') target = 0.1 + 0.06 * Math.sin(this.t * 1.7);
      else if (this.state === 'rising') target = 0.16 + p * 0.3 + 0.08 * Math.sin(this.t * 9);
      else if (this.state === 'loud') target = 0.9 + 0.08 * Math.sin(this.t * 7);
      else target = 0.9 - p * 0.65;
      this.vol += (target - this.vol) * Math.min(1, dt * 8);
    } else {
      this.vol += (0 - this.vol) * Math.min(1, dt * 6);
    }
    this.draw(dt);
    this.texture.needsUpdate = true;
  }

  draw(dt) {
    const x = this.ctx, W = this.canvas.width, H = this.canvas.height;
    if (this.mode === 'warning') return this.drawWarning();
    if (this.mode === 'off') { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); return; }
    const loud = Math.max(0, (this.vol - 0.3) / 0.7);
    const shakeX = loud * rnd(-4, 4), shakeY = loud * rnd(-3, 3);
    x.save();
    x.translate(shakeX, shakeY);
    // 天空
    const sky = x.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0d1433'); sky.addColorStop(0.55, '#26407a'); sky.addColorStop(1, '#3a5aa0');
    x.fillStyle = sky; x.fillRect(-10, -10, W + 20, H + 20);
    // 星星
    for (const s of this.stars) {
      const a = 0.5 + 0.5 * Math.sin(this.t * 2 + s.p);
      x.fillStyle = `rgba(255,255,255,${0.3 + a * 0.6})`;
      x.beginPath(); x.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2); x.fill();
    }
    // 月亮
    const mx = W * 0.72, my = H * 0.28;
    const glow = x.createRadialGradient(mx, my, 40, mx, my, 160);
    glow.addColorStop(0, 'rgba(255,250,220,0.55)'); glow.addColorStop(1, 'rgba(255,250,220,0)');
    x.fillStyle = glow; x.beginPath(); x.arc(mx, my, 160, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fffbe0'; x.beginPath(); x.arc(mx, my, 70, 0, Math.PI * 2); x.fill();
    // 群山（视差）
    const speedMul = 1 + loud * 1.8;
    this.layers.forEach((L, li) => {
      this.layerOff[li] = (this.layerOff[li] + L.speed * speedMul * dt) % W;
      x.fillStyle = L.color;
      x.beginPath(); x.moveTo(-10, H + 10);
      const n = L.pts.length - 1, seg = W / n * 1.5;
      for (let k = -1; k <= n * 2; k++) {
        const px = k * seg - this.layerOff[li] * 1.5 % (seg * n);
        const v = L.pts[((k % n) + n) % n];
        const py = H * (L.base - L.amp * v * (k % 2 ? 1 : 0.55));
        x.lineTo(px, py);
      }
      x.lineTo(W + 10, H + 10); x.closePath(); x.fill();
    });
    // 战斗机
    const jx = W * 0.44 + Math.sin(this.t * 0.6) * 20, jy = H * 0.4 + Math.sin(this.t * 1.1) * 10 - loud * 8;
    // 尾焰与烟
    if (Math.random() < loud * 0.9) this.smoke.push({ x: jx - 150 - loud * 120, y: jy + rnd(-8, 8), r: rnd(18, 34), a: 0.8, vx: -rnd(120, 220) });
    for (const s of this.smoke) { s.x += s.vx * dt; s.r += 30 * dt; s.a -= dt * 0.9; }
    this.smoke = this.smoke.filter(s => s.a > 0 && s.x > -80);
    for (const s of this.smoke) {
      x.fillStyle = `rgba(230,225,215,${s.a * 0.6})`;
      x.beginPath(); x.arc(s.x, s.y, s.r, 0, Math.PI * 2); x.fill();
    }
    const flameLen = 18 + loud * 260 + (this.state === 'rising' ? 30 : 0);
    const fg = x.createLinearGradient(jx - 70 - flameLen, 0, jx - 70, 0);
    fg.addColorStop(0, 'rgba(255,120,30,0)');
    fg.addColorStop(0.5, 'rgba(255,140,40,0.9)');
    fg.addColorStop(1, 'rgba(255,240,170,1)');
    x.fillStyle = fg;
    x.beginPath();
    const fh = 6 + loud * 14 + Math.sin(this.t * 60) * 2 * loud;
    x.moveTo(jx - 70, jy - fh); x.lineTo(jx - 70 - flameLen, jy); x.lineTo(jx - 70, jy + fh); x.closePath(); x.fill();
    x.fillStyle = 'rgba(255,250,220,0.95)';
    x.beginPath(); x.arc(jx - 72, jy, 5 + loud * 6, 0, Math.PI * 2); x.fill();
    // 机身
    x.fillStyle = '#121626';
    x.beginPath();
    x.moveTo(jx + 150, jy + 2);
    x.lineTo(jx + 40, jy - 14);
    x.lineTo(jx - 10, jy - 20);
    x.lineTo(jx - 60, jy - 48);   // 垂尾
    x.lineTo(jx - 50, jy - 12);
    x.lineTo(jx - 72, jy - 8);
    x.lineTo(jx - 72, jy + 8);
    x.lineTo(jx - 20, jy + 10);
    x.lineTo(jx - 50, jy + 38);  // 机翼
    x.lineTo(jx + 30, jy + 10);
    x.closePath(); x.fill();
    x.fillStyle = '#9fc4ff';
    x.fillRect(jx + 50, jy - 10, 30, 3);
    // 速度线
    if (loud > 0.3) {
      x.strokeStyle = `rgba(255,255,255,${loud * 0.25})`; x.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const ly = Math.random() * H, lx = Math.random() * W;
        x.beginPath(); x.moveTo(lx, ly); x.lineTo(lx - 120, ly); x.stroke();
      }
    }
    x.restore();
    // 暗角
    const vg = x.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.9);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    x.fillStyle = vg; x.fillRect(0, 0, W, H);
  }

  drawWarning() {
    const x = this.ctx, W = this.canvas.width, H = this.canvas.height;
    x.fillStyle = '#0b0b0d'; x.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H * 0.4, r = 88;
    x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    // 洋芋片袋图标
    x.save(); x.translate(cx, cy); x.rotate(-0.15);
    x.fillStyle = '#f2b51d'; x.fillRect(-30, -42, 60, 84);
    x.fillStyle = '#e0412b'; x.fillRect(-30, 0, 60, 26);
    x.fillStyle = '#c99510';
    for (let i = -30; i < 30; i += 8) { x.beginPath(); x.moveTo(i, -42); x.lineTo(i + 4, -50); x.lineTo(i + 8, -42); x.fill(); }
    x.restore();
    x.strokeStyle = '#d8231f'; x.lineWidth = 18;
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(cx - r * 0.7, cy - r * 0.7); x.lineTo(cx + r * 0.7, cy + r * 0.7); x.stroke();
    x.fillStyle = '#fff';
    x.font = 'bold 64px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('观影时请勿拆洋芋片', cx, H * 0.75);
  }

  reset() {
    this.mode = 'film'; this.state = 'quiet'; this.stateT = 0; this.stateDur = rnd(2.5, 4); this.vol = 0.12; this.smoke = [];
  }
}
