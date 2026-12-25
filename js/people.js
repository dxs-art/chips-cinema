// 观众人群：实例化低多边形小人 + 简易物理（被甩飞、连锁撞飞、倒地）
import * as THREE from 'three';
import { HALL } from './cinema.js';

const SHIRTS = [0x2b3a55, 0xe8e4da, 0xc9b38f, 0x5b6b3a, 0x7a2e2e, 0x8a8f99, 0x2f7a78, 0x6b4a33, 0x8fb3d9,
  0x3d3d44, 0xb85c38, 0x4a5d8c, 0xd9c8a0, 0x556b2f, 0xf0f0f0, 0x9b3b5a, 0x35506b];
const PANTS = [0x1f2a44, 0x111111, 0xa89a7a, 0x555a60, 0x2b2b2b, 0x3a3f55, 0x6b5a45];
const SKIN = [0xf1c9a5, 0xe0ac80, 0xc68b5e, 0x9c6b43, 0x6e4a2f, 0xf5d6bd, 0xd9a37a];
const HAIR = [0x1a1410, 0x3b2a1e, 0x6b4a2b, 0xc9a86a, 0x8a8a8a, 0x2a2a2a, 0x2d4e8a, 0xb03030, 0xeeeeee, 0x1a1410];

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

const _m = new THREE.Matrix4(), _root = new THREE.Matrix4(), _out = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _s = new THREE.Vector3();
const _c = new THREE.Color();
const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);

const PARTS = ['torso', 'head', 'hair', 'armL', 'armR', 'legL', 'legR'];

function makeFaceTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, 256, 128);
  // Three.js SphereGeometry 正面 (+Z) 位于 u = 0.25 (x = 64)
  const cx = 64, cy = 66;
  // 眼白 + 黑瞳孔
  for (const s of [-1, 1]) {
    x.fillStyle = '#ffffff';
    x.beginPath(); x.ellipse(cx + s * 11, cy - 3, 5.2, 4.4, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#1b1410';
    x.beginPath(); x.arc(cx + s * 11, cy - 3, 2.7, 0, Math.PI * 2); x.fill();
    // 怒眉
    x.strokeStyle = '#1e140e';
    x.lineWidth = 3.2;
    x.lineCap = 'round';
    x.beginPath();
    x.moveTo(cx + s * 17, cy - 11);
    x.lineTo(cx + s * 5, cy - 7.5);
    x.stroke();
  }
  // 生气撇嘴
  x.strokeStyle = '#3a1b14';
  x.lineWidth = 2.8;
  x.beginPath();
  x.arc(cx, cy + 14, 7, Math.PI * 1.15, Math.PI * 1.85);
  x.stroke();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Crowd {
  constructor(scene, max = 420) {
    this.max = max;
    this.time = 0;
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const headMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: makeFaceTexture() });
    const geos = {
      torso: new THREE.CapsuleGeometry(0.21, 0.42, 4, 10),
      head: new THREE.SphereGeometry(0.17, 14, 10),
      hair: new THREE.SphereGeometry(0.183, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      arm: new THREE.CapsuleGeometry(0.068, 0.34, 3, 6),
      leg: new THREE.CapsuleGeometry(0.088, 0.4, 3, 6),
    };
    const geoFor = { torso: geos.torso, head: geos.head, hair: geos.hair, armL: geos.arm, armR: geos.arm, legL: geos.leg, legR: geos.leg };
    this.meshes = {};
    for (const p of PARTS) {
      const m = new THREE.InstancedMesh(geoFor[p], p === 'head' ? headMat : mat, max);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      for (let i = 0; i < max; i++) { m.setMatrixAt(i, ZERO_M); m.setColorAt(i, _c.set(0xffffff)); }
      scene.add(m);
      this.meshes[p] = m;
    }
    this.list = [];
    for (let i = 0; i < max; i++) {
      this.list.push({
        i, active: false, state: 'off',
        pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), angVel: new THREE.Vector3(),
        yaw: 0, targetYaw: 0, speed: 1.8, phase: Math.random() * 10, stand: 1, armRaise: 0, lookYaw: 0, lookTarget: 0,
        walk: 0, scale: 1, downAt: 0, stopDist: 1, chain: 0, flyAge: 0, target: null, seat: null, bounce: 0,
      });
    }
    this.grid = new Map();
    this.onKnock = null;   // 连锁撞飞回调 (npc, parent)
    this.onLand = null;
  }

  // ---------- 生成与回收 ----------
  alloc() {
    let n = this.list.find(o => !o.active);
    if (!n) {
      // 回收最早倒地的
      let oldest = null;
      for (const o of this.list) if (o.state === 'down' && (!oldest || o.downAt < oldest.downAt)) oldest = o;
      n = oldest;
    }
    return n || null;
  }

  spawn({ x, z, yaw = 0, state = 'idle', stand = 1 }) {
    const n = this.alloc();
    if (!n) return null;
    n.active = true; n.state = state;
    n.pos.set(x, 0, z); n.vel.set(0, 0, 0); n.angVel.set(0, 0, 0);
    n.yaw = n.targetYaw = yaw; n.quat.setFromAxisAngle(Y, yaw);
    n.stand = stand; n.armRaise = 0; n.lookYaw = n.lookTarget = 0; n.walk = 0;
    n.scale = rnd(0.92, 1.08); n.speed = rnd(1.6, 2.6); n.stopDist = rnd(0.9, 2.2);
    n.chain = 0; n.flyAge = 0; n.target = null; n.seat = null; n.bounce = 0;
    const shirt = pick(SHIRTS), pants = pick(PANTS), skin = pick(SKIN), hair = pick(HAIR);
    const M = this.meshes, i = n.i;
    M.torso.setColorAt(i, _c.set(shirt)); M.armL.setColorAt(i, _c); M.armR.setColorAt(i, _c);
    M.head.setColorAt(i, _c.set(skin));
    M.hair.setColorAt(i, _c.set(hair));
    M.legL.setColorAt(i, _c.set(pants)); M.legR.setColorAt(i, _c);
    for (const p of PARTS) M[p].instanceColor.needsUpdate = true;
    return n;
  }

  clear() {
    for (const n of this.list) { n.active = false; n.state = 'off'; }
  }

  countState(s) { let c = 0; for (const n of this.list) if (n.active && n.state === s) c++; return c; }

  standingList() { return this.list.filter(n => n.active && (n.state === 'approach' || n.state === 'crowd' || n.state === 'idle' || n.state === 'stand')); }

  // ---------- 甩飞 ----------
  launch(n, vx, vy, vz, spin = 10, chain = 2) {
    n.state = 'flying';
    n.vel.set(vx, vy, vz);
    n.angVel.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(spin * rnd(0.6, 1.2));
    n.quat.setFromAxisAngle(Y, n.yaw);
    n.flyAge = 0; n.chain = chain; n.stand = 1;
  }

  // ---------- 每帧 ----------
  update(dt, ctx = {}) {
    this.time += dt;
    this.beatPulse = ctx.beatPulse || 0;
    const t = this.time;
    const player = ctx.player || null;    // Vector3
    const isOverSeats = ctx.isOverSeats || (() => false);

    // 构建空间网格（站立者）
    const grid = this.grid; grid.clear();
    const key = (x, z) => ((Math.floor(x / 0.8) + 100) * 1000 + (Math.floor(z / 0.8) + 100));
    for (const n of this.list) {
      if (!n.active) continue;
      if (n.state === 'approach' || n.state === 'crowd' || n.state === 'idle' || n.state === 'stand') {
        const k = key(n.pos.x, n.pos.z);
        let a = grid.get(k); if (!a) { a = []; grid.set(k, a); } a.push(n);
      }
    }
    const neighbors = (x, z, cb) => {
      const cx = Math.floor(x / 0.8), cz = Math.floor(z / 0.8);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const a = grid.get((cx + dx + 100) * 1000 + (cz + dz + 100));
        if (a) for (const o of a) cb(o);
      }
    };

    for (const n of this.list) {
      if (!n.active) continue;
      switch (n.state) {
        case 'seated': {
          n.stand += (0 - n.stand) * Math.min(1, dt * 6);
          n.walk *= 0.9;
          n.lookYaw += (n.lookTarget - n.lookYaw) * Math.min(1, dt * 5);
          break;
        }
        case 'stand': { // 起立并转身
          n.stand += (1 - n.stand) * Math.min(1, dt * 4);
          n.yaw = lerpAngle(n.yaw, n.targetYaw, Math.min(1, dt * 4));
          n.lookYaw *= 0.9;
          n.armRaise += (0.3 - n.armRaise) * dt * 2;
          break;
        }
        case 'idle': {
          n.stand += (1 - n.stand) * Math.min(1, dt * 4);
          n.walk *= 0.85;
          n.yaw = lerpAngle(n.yaw, n.targetYaw, Math.min(1, dt * 3));
          break;
        }
        case 'approach':
        case 'crowd': {
          n.stand += (1 - n.stand) * Math.min(1, dt * 4);
          const tgt = n.target || player;
          if (tgt) {
            const dx = tgt.x - n.pos.x, dz = tgt.z - n.pos.z;
            const d = Math.hypot(dx, dz) || 1e-6;
            n.targetYaw = Math.atan2(dx, dz);
            if (d > n.stopDist) {
              n.state = 'approach';
              const sp = n.speed * Math.min(1, (d - n.stopDist) * 1.5 + 0.3);
              n.pos.x += dx / d * sp * dt; n.pos.z += dz / d * sp * dt;
              n.walk = Math.min(1, n.walk + dt * 4);
              n.phase += dt * sp * 4.2;
            } else {
              n.state = 'crowd';
              n.walk *= 0.85;
              n.phase += dt * 3;
            }
            n.armRaise += ((n.state === 'crowd' ? 1 : 0.5) - n.armRaise) * dt * 3;
          }
          n.yaw = lerpAngle(n.yaw, n.targetYaw, Math.min(1, dt * 6));
          // 互相推挤
          neighbors(n.pos.x, n.pos.z, (o) => {
            if (o === n) return;
            const dx = n.pos.x - o.pos.x, dz = n.pos.z - o.pos.z;
            const d2 = dx * dx + dz * dz;
            if (d2 < 0.36 && d2 > 1e-6) {
              const d = Math.sqrt(d2), push = (0.6 - d) * 0.5;
              n.pos.x += dx / d * push; n.pos.z += dz / d * push;
            }
          });
          if (player && ctx.playerSolid) {
            const dx = n.pos.x - player.x, dz = n.pos.z - player.z, d = Math.hypot(dx, dz);
            if (d < 0.75 && d > 1e-6) { n.pos.x += dx / d * (0.75 - d); n.pos.z += dz / d * (0.75 - d); }
          }
          n.pos.x = THREE.MathUtils.clamp(n.pos.x, HALL.xMin, HALL.xMax);
          n.pos.z = THREE.MathUtils.clamp(n.pos.z, HALL.zMin, HALL.zMax);
          break;
        }
        case 'flying': {
          n.flyAge += dt;
          n.vel.y -= 22 * dt;
          n.vel.x *= (1 - 0.15 * dt); n.vel.z *= (1 - 0.15 * dt);
          n.pos.addScaledVector(n.vel, dt);
          // 旋转
          const w = n.angVel.length();
          if (w > 1e-4) { _q.setFromAxisAngle(_v.copy(n.angVel).divideScalar(w), w * dt); n.quat.premultiply(_q); }
          // 墙壁
          if (n.pos.x < HALL.xMin - 0.3) { n.pos.x = HALL.xMin - 0.3; n.vel.x = Math.abs(n.vel.x) * 0.35; }
          if (n.pos.x > HALL.xMax + 0.3) { n.pos.x = HALL.xMax + 0.3; n.vel.x = -Math.abs(n.vel.x) * 0.35; }
          if (n.pos.z < HALL.zMin - 0.4) { n.pos.z = HALL.zMin - 0.4; n.vel.z = Math.abs(n.vel.z) * 0.35; }
          if (n.pos.z > HALL.zMax + 0.4) { n.pos.z = HALL.zMax + 0.4; n.vel.z = -Math.abs(n.vel.z) * 0.35; }
          if (n.pos.y > 10.5) { n.pos.y = 10.5; n.vel.y = -Math.abs(n.vel.y) * 0.3; }
          // 连锁撞飞
          const hs = Math.hypot(n.vel.x, n.vel.z);
          if (n.chain > 0 && hs > 4.5 && n.pos.y < 2.2 && n.flyAge > 0.04) {
            neighbors(n.pos.x, n.pos.z, (o) => {
              if (o.state === 'flying' || o.state === 'down' || !o.active) return;
              const dx = o.pos.x - n.pos.x, dz = o.pos.z - n.pos.z;
              if (dx * dx + dz * dz < 0.55) {
                const k = rnd(0.55, 0.8);
                this.launch(o, n.vel.x * k + dx * 2, rnd(4, 8), n.vel.z * k + dz * 2, rnd(7, 13), n.chain - 1);
                n.vel.x *= 0.82; n.vel.z *= 0.82;
                if (this.onKnock) this.onKnock(o, n);
              }
            });
          }
          // 着地
          const floorY = isOverSeats(n.pos.x, n.pos.z) ? 0.5 : 0.0;
          if (n.pos.y <= floorY && n.vel.y < 0) {
            if (n.bounce < 1 && Math.abs(n.vel.y) > 6) {
              n.bounce++;
              n.pos.y = floorY; n.vel.y = Math.abs(n.vel.y) * 0.25;
              n.vel.x *= 0.5; n.vel.z *= 0.5; n.angVel.multiplyScalar(0.5);
              if (this.onLand) this.onLand(n);
            } else {
              n.state = 'down';
              n.downAt = t;
              _v.set(0, 0, 1).applyQuaternion(n.quat);
              n.yaw = Math.atan2(_v.x, _v.z);
              const faceDown = Math.random() < 0.4;
              n.quat.setFromAxisAngle(Y, n.yaw).multiply(_q2.setFromAxisAngle(X, faceDown ? Math.PI / 2 : -Math.PI / 2));
              n.pos.y = floorY + 0.2;
              n.vel.set(0, 0, 0);
            }
          }
          break;
        }
        case 'down':
        default: break;
      }
    }
    this.writeMatrices(t);
  }

  writeMatrices(t) {
    const M = this.meshes;
    for (const n of this.list) {
      const i = n.i;
      if (!n.active) {
        for (const p of PARTS) M[p].setMatrixAt(i, ZERO_M);
        continue;
      }
      if (n.state !== 'flying' && n.state !== 'down') n.quat.setFromAxisAngle(Y, n.yaw);
      _root.compose(n.pos, n.quat, _s.set(n.scale, n.scale, n.scale));
      const st = n.stand; // 0 坐 1 站
      const bounceY = (n.state === 'approach' || n.state === 'crowd') ? (this.beatPulse || 0) * 0.085 : 0;
      const hipY = 0.46 + 0.42 * st + bounceY;
      const flying = n.state === 'flying', down = n.state === 'down';
      const wsw = Math.sin(n.phase) * 0.7 * n.walk;
      const shake = Math.sin(t * 13 + n.phase * 3) * 0.25;

      // 躯干
      const lean = flying ? 0 : (-(1 - st) * 0.15 + n.walk * 0.08);
      this._part(M.torso, i, 0, hipY + 0.36, 0, lean, 0, 0, 1.12, 1, 0.82, 0, 0, 0);
      // 头
      const headY = hipY + 0.93;
      const look = n.lookYaw;
      this._part(M.head, i, 0, headY, 0, 0, look, 0, 1, 1.05, 1, 0, 0, 0);
      this._part(M.hair, i, 0, headY + 0.025, -0.012, -0.15, look, 0, 1.04, 0.95, 1.06, 0, 0, 0);

      // 手臂
      let axL, azL, axR, azR;
      if (flying) {
        const f = Math.sin(t * 22 + n.phase) * 0.4;
        axL = -0.6 + f; axR = -0.6 - f; azL = 1.5; azR = -1.5;
      } else if (down) {
        axL = 0; axR = 0; azL = 1.35; azR = -1.35;
      } else {
        const r = n.armRaise;
        axL = wsw * 0.9 - r * 1.25 + r * shake;
        axR = -wsw * 0.9 - r * 1.25 - r * shake;
        azL = 0.08 + r * 0.25; azR = -0.08 - r * 0.25;
        if (st < 0.5) { axL = -0.7; axR = -0.7; azL = 0.05; azR = -0.05; }
      }
      this._part(M.armL, i, 0.29, hipY + 0.68, 0, axL, 0, azL, 1, 1, 1, 0, -0.19, 0);
      this._part(M.armR, i, -0.29, hipY + 0.68, 0, axR, 0, azR, 1, 1, 1, 0, -0.19, 0);

      // 腿
      let lxL, lxR, lzL = 0, lzR = 0;
      if (flying) { const f = Math.sin(t * 18 + n.phase) * 0.5; lxL = f; lxR = -f; lzL = 0.3; lzR = -0.3; }
      else if (down) { lxL = 0.05; lxR = -0.05; lzL = 0.18; lzR = -0.18; }
      else { lxL = wsw - (1 - st) * 1.5; lxR = -wsw - (1 - st) * 1.5; }
      this._part(M.legL, i, 0.11, hipY, 0, lxL, 0, lzL, 1, 1, 1, 0, -0.24, 0);
      this._part(M.legR, i, -0.11, hipY, 0, lxR, 0, lzR, 1, 1, 1, 0, -0.24, 0);
    }
    for (const p of PARTS) M[p].instanceMatrix.needsUpdate = true;
  }

  // 局部：T(pivot) * R(euler) * T(offset) * S
  _part(mesh, i, px, py, pz, rx, ry, rz, sx, sy, sz, ox, oy, oz) {
    _e.set(rx, ry, rz, 'YXZ');
    _q.setFromEuler(_e);
    _v.set(ox, oy, oz).applyQuaternion(_q);
    _v.x += px; _v.y += py; _v.z += pz;
    _m.compose(_v, _q, _v2.set(sx, sy, sz));
    _out.multiplyMatrices(_root, _m);
    mesh.setMatrixAt(i, _out);
  }
}

export function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
