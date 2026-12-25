// 3D 战斗特效：发光挥击刀光弧、地面冲击波、打击火花、薯片碎片飞溅
import * as THREE from 'three';

function makeSlashTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, 'rgba(255,90,0,0)');
  g.addColorStop(0.25, 'rgba(255,130,20,0.65)');
  g.addColorStop(0.75, 'rgba(255,220,90,0.95)');
  g.addColorStop(0.95, 'rgba(255,255,230,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 64);
  // 中心亮芯
  const vg = x.createLinearGradient(0, 0, 0, 64);
  vg.addColorStop(0, 'rgba(0,0,0,1)');
  vg.addColorStop(0.35, 'rgba(0,0,0,0)');
  vg.addColorStop(0.65, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out';
  x.fillStyle = vg;
  x.fillRect(0, 0, 256, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeArcGeo(innerR, outerR, spanRad, segs = 28) {
  const geo = new THREE.BufferGeometry();
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = -spanRad / 2 + u * spanRad;
    const ca = Math.cos(a), sa = Math.sin(a);
    pos.push(sa * innerR, 0, ca * innerR);
    uvs.push(u, 0);
    pos.push(sa * outerR, 0, ca * outerR);
    uvs.push(u, 1);
    if (i < segs) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

export class VFX {
  constructor(scene) {
    this.scene = scene;
    this.slashTex = makeSlashTexture();
    this.arcGeo = makeArcGeo(1.0, 3.0, Math.PI * 1.18, 28);
    this.heavyArcGeo = makeArcGeo(0.8, 4.6, Math.PI * 1.95, 36);
    this.slashes = [];
    this.waves = [];

    // 打击火花/薯片碎片池
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.34);
    this.sparks = [];
    for (let i = 0; i < 90; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xfff2a6 : (i % 3 === 1 ? 0xff8c1a : 0xff4500),
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(sparkGeo, mat);
      m.visible = false;
      scene.add(m);
      this.sparks.push({ m, vx: 0, vy: 0, vz: 0, life: 0, max: 0.35 });
    }
    this.sparkCursor = 0;
  }

  spawnSlash(pos, yaw, type = 'forehand', heavy = false, fever = false) {
    const color = heavy ? 0xffdd55 : (fever ? 0xff5a18 : 0xff9b28);
    const mat = new THREE.MeshBasicMaterial({
      map: this.slashTex,
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const m = new THREE.Mesh(heavy ? this.heavyArcGeo : this.arcGeo, mat);
    m.position.set(pos.x, pos.y + 1.18, pos.z);
    m.rotation.order = 'YXZ';
    m.rotation.y = yaw;
    if (type === 'backhand') {
      m.scale.x = -1;
      m.rotation.z = -0.18;
    } else if (type === 'uppercut') {
      m.rotation.z = 1.18;
      m.rotation.x = -0.35;
    } else if (heavy) {
      m.rotation.z = 0.05;
    } else {
      m.rotation.z = 0.16;
    }
    this.scene.add(m);
    this.slashes.push({ m, life: heavy ? 0.36 : 0.24, max: heavy ? 0.36 : 0.24, spin: type === 'backhand' ? -5.5 : (heavy ? 11 : 5.5) });
  }

  spawnShockwave(pos, maxScale = 4.5, color = 0xffb830) {
    const geo = new THREE.RingGeometry(0.65, 1.0, 40);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(pos.x, 0.15, pos.z);
    this.scene.add(m);
    this.waves.push({ m, life: 0.38, max: 0.38, maxScale });
  }

  spawnSparks(pos, count = 14, speed = 10) {
    for (let i = 0; i < count; i++) {
      const s = this.sparks[this.sparkCursor % this.sparks.length];
      this.sparkCursor++;
      const a = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * Math.PI * 0.6;
      const sp = speed * (0.45 + Math.random() * 0.85);
      s.m.position.set(pos.x, pos.y + 1.05, pos.z);
      s.vx = Math.cos(a) * Math.cos(elev) * sp;
      s.vy = Math.sin(elev) * sp + 3.5;
      s.vz = Math.sin(a) * Math.cos(elev) * sp;
      s.max = 0.22 + Math.random() * 0.24;
      s.life = s.max;
      s.m.visible = true;
      s.m.material.opacity = 1;
      s.m.scale.setScalar(0.7 + Math.random() * 0.9);
    }
  }

  update(dt) {
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.m);
        s.m.material.dispose();
        this.slashes.splice(i, 1);
        continue;
      }
      const p = s.life / s.max;
      s.m.rotation.y += s.spin * dt;
      s.m.material.opacity = p * p;
      const sc = 1 + (1 - p) * 0.25;
      s.m.scale.y = sc;
      s.m.scale.z = sc;
    }

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.life -= dt;
      if (w.life <= 0) {
        this.scene.remove(w.m);
        w.m.geometry.dispose();
        w.m.material.dispose();
        this.waves.splice(i, 1);
        continue;
      }
      const p = 1 - w.life / w.max;
      const ease = 1 - Math.pow(1 - p, 2);
      w.m.scale.setScalar(0.5 + ease * w.maxScale);
      w.m.material.opacity = (1 - p) * 0.85;
    }

    for (const s of this.sparks) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { s.m.visible = false; continue; }
      s.vy -= 18 * dt;
      s.m.position.x += s.vx * dt;
      s.m.position.y += s.vy * dt;
      s.m.position.z += s.vz * dt;
      s.m.lookAt(s.m.position.x + s.vx, s.m.position.y + s.vy, s.m.position.z + s.vz);
      s.m.material.opacity = s.life / s.max;
    }
  }

  clear() {
    for (const s of this.slashes) { this.scene.remove(s.m); s.m.material.dispose(); }
    this.slashes.length = 0;
    for (const w of this.waves) { this.scene.remove(w.m); w.m.geometry.dispose(); w.m.material.dispose(); }
    this.waves.length = 0;
    for (const s of this.sparks) { s.life = 0; s.m.visible = false; }
  }
}
