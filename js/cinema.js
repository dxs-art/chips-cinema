// 影厅场景：墙面、帷幕、座椅、银幕、灯光
import * as THREE from 'three';

export const HALL = {
  xMin: -11.6, xMax: 11.6,
  zMin: -18.5, zMax: 15.2,
  screenZ: -19.8,
  rowZ0: -9.5, rowStep: 1.5, rows: 10,
  aisle: 0.48,     // 中间过道半宽（第一阶段写实，第二阶段可在后场大厅与过道自由走位）
  seatStep: 0.82,
  seatsPerSide: 13,
};

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

export function buildCinema(scene) {
  const g = new THREE.Group();
  scene.add(g);
  const W = HALL.xMax - HALL.xMin + 0.8, D = HALL.zMax - HALL.screenZ + 1, H = 12;
  const cx = 0, cz = (HALL.zMax + HALL.screenZ) / 2;

  // 地毯
  const carpet = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#3a0d12'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      x.fillStyle = `rgba(${90 + Math.random() * 60},${10 + Math.random() * 20},${20 + Math.random() * 20},0.35)`;
      x.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    x.strokeStyle = 'rgba(160,60,50,0.18)'; x.lineWidth = 3;
    for (let i = -w; i < w * 2; i += 64) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke();
      x.beginPath(); x.moveTo(i + h, 0); x.lineTo(i, h); x.stroke();
    }
  }, [W / 3, D / 3]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshLambertMaterial({ map: carpet }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0, cz);
  g.add(floor);

  // 红色帷幕（侧墙）
  const curtain = canvasTex(512, 256, (x, w, h) => {
    const grd = x.createLinearGradient(0, 0, w, 0);
    const folds = 16;
    for (let i = 0; i <= folds; i++) {
      const p = i / folds;
      grd.addColorStop(Math.min(1, p), i % 2 ? '#5a0a10' : '#a3161f');
    }
    x.fillStyle = grd; x.fillRect(0, 0, w, h);
    const v = x.createLinearGradient(0, 0, 0, h);
    v.addColorStop(0, 'rgba(0,0,0,0.55)'); v.addColorStop(0.5, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)');
    x.fillStyle = v; x.fillRect(0, 0, w, h);
  }, [D / 6, 1]);
  const wallMat = new THREE.MeshLambertMaterial({ map: curtain });
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat);
    wall.position.set(side * (W / 2), H / 2, cz);
    wall.rotation.y = -side * Math.PI / 2;
    g.add(wall);
  }
  // 竖向金色灯条
  const stripGeo = new THREE.BoxGeometry(0.06, 7.5, 0.06);
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xffc27a });
  const strips = new THREE.InstancedMesh(stripGeo, stripMat, 64);
  let si = 0; const m4 = new THREE.Matrix4();
  for (const side of [-1, 1]) {
    for (let z = HALL.screenZ + 3; z < HALL.zMax; z += 2.3) {
      m4.makeTranslation(side * (W / 2 - 0.05), 4.6, z);
      strips.setMatrixAt(si++, m4);
    }
  }
  strips.count = si;
  g.add(strips);

  // 前墙 / 后墙 / 天花板
  const dark = new THREE.MeshLambertMaterial({ color: 0x120a0c });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W, H), dark);
  front.position.set(0, H / 2, HALL.screenZ - 0.05); g.add(front);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(W, H), dark);
  back.position.set(0, H / 2, HALL.zMax + 0.6); back.rotation.y = Math.PI; g.add(back);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshLambertMaterial({ color: 0x0c0809 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, H, cz); g.add(ceil);
  // 天花板筒灯
  const dlMat = new THREE.MeshBasicMaterial({ color: 0xffe2b0 });
  const dl = new THREE.InstancedMesh(new THREE.CircleGeometry(0.22, 16), dlMat, 80);
  let di = 0; const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  for (let x = -9; x <= 9; x += 4.5) for (let z = HALL.screenZ + 4; z < HALL.zMax; z += 4) {
    m4.compose(new THREE.Vector3(x, H - 0.02, z), q, new THREE.Vector3(1, 1, 1));
    dl.setMatrixAt(di++, m4);
  }
  dl.count = di; g.add(dl);

  // 银幕（宽大醒目，第二阶段播放 Never Gonna Give You Up 名场面）
  const screenW = 17.6, screenH = 9.9;
  const screenMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), screenMat);
  screen.position.set(0, 6.2, HALL.screenZ + 0.02);
  g.add(screen);
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(screenW + 0.55, screenH + 0.55), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  frame.position.set(0, 6.2, HALL.screenZ + 0.01); g.add(frame);

  // 过道微弱暖光脚灯
  const aisleLightGeo = new THREE.BoxGeometry(0.08, 0.03, 0.14);
  const aisleLightMat = new THREE.MeshBasicMaterial({ color: 0xffb35c });
  const aisleLights = new THREE.InstancedMesh(aisleLightGeo, aisleLightMat, HALL.rows * 2);
  let ali = 0;
  for (let r = 0; r < HALL.rows; r++) {
    const z = HALL.rowZ0 + r * HALL.rowStep;
    for (const side of [-1, 1]) {
      m4.makeTranslation(side * (HALL.aisle - 0.02), 0.02, z);
      aisleLights.setMatrixAt(ali++, m4);
    }
  }
  g.add(aisleLights);

  // 座椅（实例化）
  const seats = [];
  for (let r = 0; r < HALL.rows; r++) {
    const z = HALL.rowZ0 + r * HALL.rowStep;
    for (let s = 0; s < HALL.seatsPerSide; s++) {
      for (const side of [-1, 1]) {
        const x = side * (HALL.aisle + 0.4 + s * HALL.seatStep);
        seats.push({ x, z, row: r });
      }
    }
  }
  const seatRed = new THREE.MeshLambertMaterial({ color: 0x860e18 });
  const seatDark = new THREE.MeshLambertMaterial({ color: 0x1c1012 });
  const backGeo = new THREE.BoxGeometry(0.7, 0.82, 0.14);
  // 椅背圆角感：顶部略收
  const pos = backGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) pos.setX(i, pos.getX(i) * 0.93);
  backGeo.computeVertexNormals();
  const cushGeo = new THREE.BoxGeometry(0.66, 0.16, 0.56);
  const armGeo = new THREE.BoxGeometry(0.08, 0.1, 0.6);
  const legGeo = new THREE.BoxGeometry(0.08, 0.42, 0.5);
  const backs = new THREE.InstancedMesh(backGeo, seatRed, seats.length);
  const cush = new THREE.InstancedMesh(cushGeo, seatRed, seats.length);
  const arms = new THREE.InstancedMesh(armGeo, seatDark, seats.length);
  const legs = new THREE.InstancedMesh(legGeo, seatDark, seats.length);
  const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, 0));
  const one = new THREE.Vector3(1, 1, 1), noRot = new THREE.Quaternion();
  seats.forEach((st, i) => {
    m4.compose(new THREE.Vector3(st.x, 0.88, st.z + 0.32), tilt, one); backs.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(st.x, 0.46, st.z + 0.02), noRot, one); cush.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(st.x + 0.39 * Math.sign(st.x), 0.66, st.z + 0.05), noRot, one); arms.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(st.x + 0.39 * Math.sign(st.x), 0.21, st.z + 0.05), noRot, one); legs.setMatrixAt(i, m4);
  });
  g.add(backs, cush, arms, legs);

  // 灯光
  const hemi = new THREE.HemisphereLight(0x8a6a70, 0x1a0606, 0.9);
  const amb = new THREE.AmbientLight(0x402028, 0.6);
  const screenLight = new THREE.PointLight(0x9fb4ff, 30, 40, 1.4);
  screenLight.position.set(0, 6.5, HALL.screenZ + 3);
  const warm1 = new THREE.PointLight(0xff9a4a, 0, 30, 1.2); warm1.position.set(-6, 8, -6);
  const warm2 = new THREE.PointLight(0xff8a3a, 0, 30, 1.2); warm2.position.set(6, 8, 2);
  const warm3 = new THREE.PointLight(0xffb070, 0, 30, 1.2); warm3.position.set(0, 8, 9);
  scene.add(hemi, amb, screenLight, warm1, warm2, warm3);

  function setMood(mood) {
    if (mood === 'fight') {
      hemi.intensity = 1.5; hemi.color.set(0xffc0a0); amb.intensity = 0.8; amb.color.set(0x6a3020);
      warm1.intensity = warm2.intensity = warm3.intensity = 60;
      screenLight.intensity = 40; screenLight.color.set(0xffffff);
      scene.fog.color.set(0x2a0c08); scene.fog.near = 20; scene.fog.far = 60;
    } else {
      hemi.intensity = 0.9; hemi.color.set(0x8a6a70); amb.intensity = 0.6; amb.color.set(0x402028);
      warm1.intensity = warm2.intensity = warm3.intensity = 0;
      screenLight.intensity = 30; screenLight.color.set(0x9fb4ff);
      scene.fog.color.set(0x050204); scene.fog.near = 25; scene.fog.far = 70;
    }
  }

  const _colA = new THREE.Color(), _colB = new THREE.Color();
  function setBeatPulse(pulse, isChorus = false, isFever = false, isBar = false) {
    const p = Math.max(0, Math.min(1, pulse));
    if (isFever) {
      _colA.setHex(0xff5522); _colB.setHex(0xfff08a);
      stripMat.color.copy(_colA).lerp(_colB, p);
      dlMat.color.setHex(0xffc966).lerp(_colB, p * 0.8);
      warm1.intensity = 65 + p * 45;
      warm2.intensity = 65 + p * 45;
      warm3.intensity = 60 + p * 40;
    } else if (isChorus) {
      _colA.setHex(0xff9e5e); _colB.setHex(0xfff7c2);
      stripMat.color.copy(_colA).lerp(_colB, p);
      dlMat.color.setHex(0xffd78a).lerp(_colB, p * 0.7);
      warm1.intensity = 58 + p * 36;
      warm2.intensity = 58 + p * 36;
      warm3.intensity = 55 + p * 30;
    } else {
      _colA.setHex(0xd99b52); _colB.setHex(0xffe6a8);
      stripMat.color.copy(_colA).lerp(_colB, p * (isBar ? 1 : 0.7));
      dlMat.color.setHex(0xe8c890).lerp(_colB, p * 0.5);
      warm1.intensity = 52 + p * 22;
      warm2.intensity = 52 + p * 22;
      warm3.intensity = 50 + p * 18;
    }
    screenLight.intensity = 34 + p * (isChorus ? 22 : 14);
  }

  function setScreenTexture(tex) {
    screenMat.map = tex; screenMat.needsUpdate = true;
  }

  function isOverSeats(x, z) {
    return Math.abs(x) > HALL.aisle + 0.05 && Math.abs(x) < HALL.aisle + 0.4 + HALL.seatsPerSide * HALL.seatStep &&
      z > HALL.rowZ0 - 0.4 && z < HALL.rowZ0 + HALL.rows * HALL.rowStep;
  }

  return { group: g, screen, screenLight, seats, setMood, setBeatPulse, setScreenTexture, isOverSeats };
}
