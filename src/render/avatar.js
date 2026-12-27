import * as THREE from 'three';

const SKIN = [0xd8a27a, 0xb97d54, 0x8d5a37, 0xf0c9a5, 0x6f4429, 0xc98d63];
const HAIR = [0x1b1410, 0x2a1d13, 0x3d2a1a, 0x0e0d0c, 0x5b3a1e, 0x120f0d];

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

function hex(c) {
  return '#' + c.toString(16).padStart(6, '0');
}

function jerseyTexture(primary, secondary, num) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = hex(primary);
  g.fillRect(0, 0, 256, 256);
  // shoulder yoke + side panels
  g.fillStyle = hex(secondary);
  g.fillRect(0, 0, 256, 46);
  g.fillRect(0, 0, 24, 256);
  g.fillRect(232, 0, 24, 256);
  // v-neck
  g.fillStyle = hex(secondary);
  g.beginPath();
  g.moveTo(96, 46); g.lineTo(128, 78); g.lineTo(160, 46); g.closePath();
  g.fill();
  // number
  const dark = new THREE.Color(primary).getHSL({ h: 0, s: 0, l: 0 });
  const lum = new THREE.Color(primary).getHSL({ h: 0, s: 0, l: 0 }).l;
  g.fillStyle = lum > 0.55 ? 'rgba(12,14,18,0.92)' : 'rgba(255,255,255,0.96)';
  g.font = 'bold 108px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(num), 128, 158);
  // sponsor bar
  g.fillStyle = hex(secondary);
  g.fillRect(76, 208, 104, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createAvatar(club, number, seed = 0) {
  const group = new THREE.Group();
  const tilt = new THREE.Group();
  group.add(tilt);
  const body = new THREE.Group();
  tilt.add(body);

  const skin = SKIN[seed % SKIN.length];
  const hairCol = HAIR[(seed * 3 + 1) % HAIR.length];
  const skinMat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.82 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairCol, roughness: 0.9 });
  const primaryMat = new THREE.MeshStandardMaterial({ color: club.primary, roughness: 0.75 });
  const secondaryMat = new THREE.MeshStandardMaterial({ color: club.secondary, roughness: 0.75 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: club.accent ?? 0x16181d, roughness: 0.85 });
  const sockMat = new THREE.MeshStandardMaterial({ color: club.secondary, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.55 });

  // ---- torso with number
  const tex = jerseyTexture(club.primary, club.secondary, number);
  const jerseyMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
  const torsoMats = [primaryMat, primaryMat, secondaryMat, primaryMat, jerseyMat, jerseyMat];
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.64, 0.31), torsoMats);
  torso.position.y = 1.28;
  torso.castShadow = true;
  body.add(torso);

  // shoulders
  for (const s of [-1, 1]) {
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), primaryMat);
    sh.position.set(s * 0.27, 1.5, 0);
    sh.castShadow = true;
    body.add(sh);
  }

  // shorts
  const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.28, 0.34), shortsMat);
  shorts.position.y = 0.93;
  shorts.castShadow = true;
  body.add(shorts);

  // head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.09, 8), skinMat);
  neck.position.y = 1.62;
  body.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.148, 16, 12), skinMat);
  head.position.y = 1.76;
  head.scale.set(0.92, 1.05, 0.95);
  head.castShadow = true;
  body.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.152, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hair.position.y = 1.78;
  hair.scale.set(0.96, 1.0, 0.98);
  body.add(hair);

  // ---- arms
  const armGeo = new THREE.CapsuleGeometry(0.072, 0.42, 4, 8);
  const arms = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.3, 1.5, 0);
    const arm = new THREE.Mesh(armGeo, skinMat);
    arm.position.y = -0.26;
    arm.castShadow = true;
    pivot.add(arm);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.14, 4, 8), primaryMat);
    sleeve.position.y = -0.08;
    pivot.add(sleeve);
    body.add(pivot);
    arms.push(pivot);
  }

  // ---- legs
  const legGeo = new THREE.CapsuleGeometry(0.088, 0.46, 4, 8);
  const legs = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.135, 0.9, 0);
    const leg = new THREE.Mesh(legGeo, skinMat);
    leg.position.y = -0.34;
    leg.castShadow = true;
    pivot.add(leg);
    const sock = new THREE.Mesh(new THREE.CapsuleGeometry(0.092, 0.14, 4, 8), sockMat);
    sock.position.y = -0.52;
    pivot.add(sock);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.28), bootMat);
    boot.position.set(0, -0.66, 0.05);
    boot.castShadow = true;
    pivot.add(boot);
    tilt.add(pivot);
    legs.push(pivot);
  }

  // hand anchor for the ball
  const hand = new THREE.Object3D();
  hand.position.set(0.3, 1.02, 0.2);
  body.add(hand);

  group.traverse((o) => { if (o.isMesh) o.matrixAutoUpdate = false; });
  group.traverse((o) => { if (o.isMesh) o.updateMatrix(); });

  return { group, tilt, body, arms, legs, hand, club };
}

const tmpV = new THREE.Vector3();

export function updateAvatar(av, p, dt, time) {
  const g = av.group;
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.facing;

  const sp = Math.hypot(p.vx, p.vz);
  const amp = Math.min(sp / 7.6, 1.15);
  const phase = p.phase;
  const carrying = p.hasBall;
  const diving = p.dive > 0 ? Math.sin(Math.min(1, p.dive) * Math.PI * 0.5) : 0;
  const celebrating = p.celebrate > 0;

  // legs
  const swing = Math.sin(phase) * 0.95 * amp;
  av.legs[0].rotation.x = swing;
  av.legs[1].rotation.x = -swing;
  // subtle knee-in on the upswing
  av.legs[0].rotation.z = 0.02;
  av.legs[1].rotation.z = -0.02;

  // arms
  const armSwing = Math.sin(phase + Math.PI) * 0.8 * amp;
  av.arms[0].rotation.x = armSwing - 0.12;
  av.arms[0].rotation.z = -0.12;
  if (carrying) {
    av.arms[1].rotation.x = -1.25 + Math.sin(phase) * 0.12;
    av.arms[1].rotation.z = 0.55;
  } else {
    av.arms[1].rotation.x = -armSwing - 0.12;
    av.arms[1].rotation.z = 0.12;
  }

  // body bob + lean
  const bob = Math.abs(Math.sin(phase)) * 0.035 * amp;
  av.body.position.y = bob;
  av.tilt.rotation.x = diving * 0.95 + (sp > 6 ? 0.09 : 0);

  // tired legs: deeper bob, shoulders drop as stamina drains
  const gassed = p.staminaMax ? clamp01(1 - p.stamina / p.staminaMax) : 0;
  if (gassed > 0.55) {
    const g = (gassed - 0.55) / 0.45;
    av.body.position.y = bob - 0.05 * g;
    av.tilt.rotation.x += 0.16 * g;
    av.arms[0].rotation.x += 0.12 * g;
    av.arms[1].rotation.x += 0.1 * g;
    av.legs[0].rotation.x *= 1 - 0.25 * g;
    av.legs[1].rotation.x *= 1 - 0.25 * g;
  }

  // ---- sidestep: plant, dip and lean into the new line ----
  if (p.stepAnim > 0.02) {
    const u = Math.sin(Math.min(1, p.stepAnim) * Math.PI);
    const dirSign = p.stepSide >= 0 ? 1 : -1;
    av.tilt.rotation.z = -0.42 * u * dirSign;
    av.tilt.rotation.x += 0.2 * u;
    av.body.position.y = bob - 0.09 * u;
    av.legs[0].rotation.x = -0.5 * u;
    av.legs[1].rotation.x = 0.75 * u;
    av.legs[0].rotation.z = 0.22 * u * dirSign;
    av.arms[0].rotation.z = -0.12 - 0.5 * u * dirSign;
    av.arms[1].rotation.z = 0.12 + 0.35 * u * dirSign;
  } else {
    av.tilt.rotation.z += (0 - av.tilt.rotation.z) * Math.min(1, dt * 8);
  }

  // ---- dummy: sell the pass, then tuck the ball and go ----
  if (p.dummyAnim > 0.02) {
    const u = Math.min(1, p.dummyAnim);
    const sweep = Math.sin(u * Math.PI);
    av.body.rotation.y = -0.55 * sweep;
    av.arms[0].rotation.x = -1.5 * sweep;
    av.arms[0].rotation.z = -0.35 * sweep;
    av.arms[1].rotation.x = -1.1 * sweep;
    av.arms[1].rotation.z = 0.3 * sweep;
    av.tilt.rotation.x += 0.1 * sweep;
  } else {
    av.body.rotation.y += (0 - av.body.rotation.y) * Math.min(1, dt * 9);
  }

  // roll ball / pass flourishes
  if (p.rollAnim > 0.02) {
    av.tilt.rotation.x = 0.85 * p.rollAnim;
    av.body.position.y = -0.16 * p.rollAnim;
    av.arms[0].rotation.x = 0.9 * p.rollAnim;
    av.arms[1].rotation.x = 0.9 * p.rollAnim;
    av.arms[0].rotation.z = -0.1;
    av.arms[1].rotation.z = 0.1;
  }
  if (p.passAnim > 0.02 && !carrying) {
    av.arms[0].rotation.x = -1.5 * Math.min(1, p.passAnim * 4);
    av.arms[1].rotation.x = -0.9 * Math.min(1, p.passAnim * 4);
  }

  if (celebrating) {
    const t = time * 9;
    av.arms[0].rotation.x = -2.5 + Math.sin(t) * 0.25;
    av.arms[1].rotation.x = -2.5 + Math.cos(t) * 0.25;
    av.arms[0].rotation.z = -0.5;
    av.arms[1].rotation.z = 0.5;
    av.tilt.rotation.x = -0.08;
    av.body.position.y = Math.abs(Math.sin(t * 0.7)) * 0.16;
    g.rotation.y = p.facing + Math.sin(t * 0.5) * 0.3;
  }

  if (diving > 0.05) {
    av.body.position.y = -0.22 * diving;
    av.tilt.position.y = 0.02;
    if (carrying) {
      // ball out in front to ground it on the line
      av.arms[1].rotation.x = -2.1 * diving;
      av.arms[1].rotation.z = 0.2;
      av.arms[0].rotation.x = -1.35 * diving;
      av.tilt.rotation.x += 0.25 * diving;
    }
  } else {
    av.tilt.position.y = 0;
  }
}

export function getHandPosition(av, out) {
  av.hand.getWorldPosition(out);
  return out;
}
