// 第二阶段玩家角色：亮黄上衣 + 手持巨型「乐视」洋芋片袋武器 + 脚下攻击光环 + 3种挥击与重击动画
import * as THREE from 'three';
import { createBagTexture } from './bag.js';
import { HALL } from './cinema.js';
import { lerpAngle } from './people.js';

export const SWING_TYPES = [
  { id: 'forehand', label: '正手横甩' },
  { id: 'backhand', label: '反手回抽' },
  { id: 'uppercut', label: '上勾甩' },
];

export class Player {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.visible = false;
    scene.add(this.root);

    this.pos = new THREE.Vector3(0, 0, 8.8);
    this.yaw = Math.PI; // 默认朝向 -Z（面对银幕上的 Rick Astley！）
    this.targetYaw = Math.PI;
    this.walkPhase = 0;
    this.walkSpeed = 0;

    // 脚下范围光环（贴地）
    const ringGeo = new THREE.RingGeometry(1.18, 1.32, 48);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xe6bf6e,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ring = new THREE.Mesh(ringGeo, this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.04;
    this.root.add(this.ring);

    // 身体组（用于挥击扭腰 & 第一人称隐藏）
    this.body = new THREE.Group();
    this.root.add(this.body);

    const shirtMat = new THREE.MeshLambertMaterial({ color: 0xf4be26 });
    const pantsMat = new THREE.MeshLambertMaterial({ color: 0x283c63 });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xf1c59e });
    const hairMat = new THREE.MeshLambertMaterial({ color: 0x4b321d });

    // 腿
    const legGeo = new THREE.CapsuleGeometry(0.095, 0.44, 4, 8);
    this.legL = new THREE.Mesh(legGeo, pantsMat);
    this.legR = new THREE.Mesh(legGeo, pantsMat);
    this.legL.position.set(0.13, 0.42, 0);
    this.legR.position.set(-0.13, 0.42, 0);
    this.body.add(this.legL, this.legR);

    // 躯干枢轴（绕腰旋转）
    this.upper = new THREE.Group();
    this.upper.position.y = 0.84;
    this.body.add(this.upper);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.44, 6, 12), shirtMat);
    torso.scale.set(1.14, 1, 0.84);
    torso.position.y = 0.36;
    this.upper.add(torso);

    // 头 + 头发
    this.headGroup = new THREE.Group();
    this.headGroup.position.y = 0.94;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), skinMat);
    head.scale.set(1, 1.06, 1);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
    hair.position.set(0, 0.03, -0.01);
    hair.rotation.x = -0.15;
    this.headGroup.add(head, hair);
    this.upper.add(this.headGroup);

    // 左臂（平衡臂）
    this.armLPivot = new THREE.Group();
    this.armLPivot.position.set(0.32, 0.68, 0);
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.38, 4, 8), shirtMat);
    armL.position.y = -0.22;
    const handL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), skinMat);
    handL.position.y = -0.44;
    this.armLPivot.add(armL, handL);
    this.upper.add(this.armLPivot);

    // 右臂（持巨型洋芋片袋武器！）
    this.armRPivot = new THREE.Group();
    this.armRPivot.position.set(-0.32, 0.68, 0);
    const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.38, 4, 8), shirtMat);
    armR.position.y = -0.22;
    const handR = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), skinMat);
    handR.position.y = -0.44;
    this.armRPivot.add(armR, handR);

    // 武器：立体充气洋芋片袋（放大一点更具喜剧打击感）
    const wGeo = new THREE.BoxGeometry(0.52, 0.66, 0.19);
    this.weaponTextures = [0, 1, 2].map(i => createBagTexture(i));
    this.weaponMat = new THREE.MeshStandardMaterial({
      map: this.weaponTextures[0],
      roughness: 0.3,
      metalness: 0.3,
      emissive: new THREE.Color(0x000000),
    });
    this.weapon = new THREE.Mesh(wGeo, this.weaponMat);
    this.weapon.position.set(0, -0.78, 0.14);
    this.weapon.rotation.x = 0.25;
    this.armRPivot.add(this.weapon);

    // 武器发光球（狂热/重击蓄满时亮起）
    this.weaponGlow = new THREE.PointLight(0xffaa30, 0, 5, 1.5);
    this.weaponGlow.position.set(0, -0.85, 0.2);
    this.armRPivot.add(this.weaponGlow);

    this.upper.add(this.armRPivot);

    // 挥击动画状态
    this.swing = { active: false, t: 0, dur: 0.28, type: 'forehand', heavy: false };
    this.swingIdx = 0;
    this.firstPerson = false;
  }

  setFlavor(idx) {
    this.weaponMat.map = this.weaponTextures[((idx % 3) + 3) % 3];
    this.weaponMat.needsUpdate = true;
  }

  reset(x = 0, z = 8.4) {
    this.pos.set(x, 0, z);
    this.yaw = Math.PI;
    this.targetYaw = Math.PI;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.root.visible = true;
    this.swing.active = false;
    this.swingIdx = 0;
  }

  setVisible(v) {
    this.root.visible = v;
  }

  setFirstPerson(fp) {
    this.firstPerson = fp;
    this.headGroup.visible = !fp;
    this.legL.visible = !fp;
    this.legR.visible = !fp;
  }

  triggerSwing(heavy = false, aimYaw = null) {
    const sw = SWING_TYPES[this.swingIdx % SWING_TYPES.length];
    this.swingIdx++;
    this.swing = {
      active: true,
      t: 0,
      dur: heavy ? 0.38 : 0.25,
      type: heavy ? 'heavy' : sw.id,
      heavy,
    };
    if (aimYaw !== null) this.targetYaw = aimYaw;
    return sw;
  }

  /**
   * 移动玩家（输入向量 inX, inZ 已经是世界方向或相对镜头方向）
   */
  move(dt, moveX, moveZ, speed = 6.2) {
    const mag = Math.hypot(moveX, moveZ);
    if (mag > 0.05) {
      const nx = moveX / Math.max(1, mag);
      const nz = moveZ / Math.max(1, mag);
      this.pos.x += nx * speed * dt;
      this.pos.z += nz * speed * dt;
      // 限制在影厅内部（后区开阔，也可冲入过道和座椅间）
      this.pos.x = THREE.MathUtils.clamp(this.pos.x, HALL.xMin + 0.7, HALL.xMax - 0.7);
      this.pos.z = THREE.MathUtils.clamp(this.pos.z, HALL.zMin + 1.4, HALL.zMax - 0.8);
      if (!this.swing.active) {
        this.targetYaw = Math.atan2(nx, nz);
      }
      this.walkSpeed = Math.min(1, mag);
      this.walkPhase += dt * (8.5 + mag * 4);
    } else {
      this.walkSpeed *= Math.max(0, 1 - dt * 10);
    }
  }

  update(dt, fever = false, heavyReady = false, beatPulse = 0) {
    this.yaw = lerpAngle(this.yaw, this.targetYaw, Math.min(1, dt * 14));
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;

    // 脚下光环律动
    const ringScale = 1 + beatPulse * 0.08 + (heavyReady ? 0.14 : 0) + (fever ? 0.12 : 0);
    this.ring.scale.setScalar(ringScale);
    if (fever) {
      this.ringMat.color.setHex(0xff5a20);
      this.ringMat.opacity = 0.85;
    } else if (heavyReady) {
      this.ringMat.color.setHex(0xffd23f);
      this.ringMat.opacity = 0.9;
    } else {
      this.ringMat.color.setHex(0xdcb86c);
      this.ringMat.opacity = 0.65;
    }

    // 武器微光
    if (fever) {
      this.weaponMat.emissive.setHex(0x662200);
      this.weaponGlow.intensity = 6;
      this.weaponGlow.color.setHex(0xff6a1a);
    } else if (heavyReady) {
      this.weaponMat.emissive.setHex(0x4a3200);
      this.weaponGlow.intensity = 4;
      this.weaponGlow.color.setHex(0xffcc33);
    } else {
      this.weaponMat.emissive.setHex(0x000000);
      this.weaponGlow.intensity = this.swing.active ? 5 : 0;
    }

    // 行走动画
    const legSw = Math.sin(this.walkPhase) * 0.65 * this.walkSpeed;
    this.legL.rotation.x = legSw;
    this.legR.rotation.x = -legSw;
    this.upper.position.y = 0.84 + Math.abs(Math.sin(this.walkPhase)) * 0.05 * this.walkSpeed;

    // 挥击姿势
    if (this.swing.active) {
      this.swing.t += dt;
      const p = Math.min(1, this.swing.t / this.swing.dur);
      // 先快后缓的打击曲线
      const s = 1 - Math.pow(1 - p, 3);
      if (this.swing.type === 'forehand') {
        this.upper.rotation.y = THREE.MathUtils.lerp(-0.95, 1.15, s);
        this.upper.rotation.x = 0.18 * Math.sin(p * Math.PI);
        this.armRPivot.rotation.set(-1.35, 0, THREE.MathUtils.lerp(-1.2, 1.35, s));
        this.armLPivot.rotation.set(-0.6, 0, 0.7);
      } else if (this.swing.type === 'backhand') {
        this.upper.rotation.y = THREE.MathUtils.lerp(1.1, -1.05, s);
        this.upper.rotation.x = 0.14 * Math.sin(p * Math.PI);
        this.armRPivot.rotation.set(-1.35, 0, THREE.MathUtils.lerp(1.3, -1.25, s));
        this.armLPivot.rotation.set(-0.7, 0, 0.5);
      } else if (this.swing.type === 'uppercut') {
        this.upper.rotation.y = THREE.MathUtils.lerp(-0.4, 0.65, s);
        this.upper.rotation.x = THREE.MathUtils.lerp(0.32, -0.22, s);
        this.armRPivot.rotation.set(THREE.MathUtils.lerp(0.5, -2.6, s), 0, -0.35);
        this.armLPivot.rotation.set(-0.5, 0, 0.8);
      } else {
        // heavy 360° 旋风重拍爆击！
        this.upper.rotation.y = s * Math.PI * 2;
        this.upper.rotation.x = 0.2 * Math.sin(p * Math.PI);
        this.armRPivot.rotation.set(-1.45, 0, -1.1);
        this.armLPivot.rotation.set(-1.1, 0, 1.2);
      }
      this.weapon.scale.setScalar(this.swing.heavy ? 1.48 : 1.18);
      if (p >= 1) {
        this.swing.active = false;
        this.weapon.scale.setScalar(1);
      }
    } else {
      // 待机 / 持袋战斗架势
      this.upper.rotation.y *= Math.max(0, 1 - dt * 12);
      this.upper.rotation.x *= Math.max(0, 1 - dt * 12);
      this.armRPivot.rotation.x = THREE.MathUtils.lerp(this.armRPivot.rotation.x, -0.85 + Math.sin(this.walkPhase) * 0.15, Math.min(1, dt * 10));
      this.armRPivot.rotation.z = THREE.MathUtils.lerp(this.armRPivot.rotation.z, -0.35, Math.min(1, dt * 10));
      this.armLPivot.rotation.x = THREE.MathUtils.lerp(this.armLPivot.rotation.x, -0.45 - legSw * 0.7, Math.min(1, dt * 10));
      this.armLPivot.rotation.z = THREE.MathUtils.lerp(this.armLPivot.rotation.z, 0.3, Math.min(1, dt * 10));
      this.weapon.scale.setScalar(1);
    }
  }
}
