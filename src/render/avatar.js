import * as THREE from 'three';
import { numberDecal, wordDecal, blobShadow } from './textures.js';

const SKIN = [0xd8a27a, 0xb97d54, 0x8d5a37, 0xf0c9a5, 0x6f4429, 0xc98d63];
const HAIR = [0x1b1410, 0x2a1d13, 0x3d2a1a, 0x0e0d0c, 0x5b3a1e, 0x120f0d];

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

// A club can carry an uploaded logo (a data URL). Textures swap in once the
// image has decoded; until then the plane simply draws nothing.
function logoTexture(dataUrl) {
  const img = document.createElement('img');
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  img.onload = () => { tex.needsUpdate = true; };
  img.onerror = () => { tex.image = null; };
  img.src = dataUrl;
  return tex;
}

function lum(hex) {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

// Every player shares these shapes, so build them once.
const G = {
  torso: new THREE.CapsuleGeometry(0.2, 0.32, 6, 16),
  yoke: new THREE.CylinderGeometry(0.172, 0.206, 0.14, 18),
  collar: new THREE.TorusGeometry(0.082, 0.021, 6, 16),
  hip: new THREE.CylinderGeometry(0.19, 0.2, 0.24, 16),
  waist: new THREE.CylinderGeometry(0.202, 0.202, 0.045, 16),
  hipStripe: new THREE.BoxGeometry(0.03, 0.2, 0.13),
  shoulder: new THREE.SphereGeometry(0.1, 12, 10),
  neck: new THREE.CylinderGeometry(0.058, 0.066, 0.1, 10),
  skull: new THREE.SphereGeometry(0.145, 20, 16),
  ear: new THREE.SphereGeometry(0.032, 8, 6),
  nose: new THREE.ConeGeometry(0.026, 0.055, 8),
  eye: new THREE.SphereGeometry(0.019, 8, 6),
  brow: new THREE.BoxGeometry(0.052, 0.012, 0.012),
  hairCap: new THREE.SphereGeometry(0.152, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
  hairBack: new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.78),
  band: new THREE.TorusGeometry(0.148, 0.013, 6, 18),
  upperArm: new THREE.CapsuleGeometry(0.07, 0.2, 4, 10),
  cuff: new THREE.TorusGeometry(0.071, 0.014, 6, 12),
  elbow: new THREE.SphereGeometry(0.062, 10, 8),
  foreArm: new THREE.CapsuleGeometry(0.056, 0.17, 4, 10),
  hand: new THREE.SphereGeometry(0.058, 10, 8),
  thigh: new THREE.CapsuleGeometry(0.088, 0.22, 4, 12),
  knee: new THREE.SphereGeometry(0.084, 10, 8),
  shin: new THREE.CapsuleGeometry(0.07, 0.2, 4, 12),
  sock: new THREE.CylinderGeometry(0.079, 0.072, 0.15, 12),
  sockBand: new THREE.CylinderGeometry(0.081, 0.079, 0.035, 12),
  boot: new THREE.BoxGeometry(0.145, 0.085, 0.275),
  stud: new THREE.BoxGeometry(0.03, 0.03, 0.03),
  blob: new THREE.PlaneGeometry(1.4, 1.4),
};

function mesh(geo, mat, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function createAvatar(club, number, seed = 0) {
  const group = new THREE.Group();
  const tilt = new THREE.Group();
  group.add(tilt);
  const body = new THREE.Group();
  tilt.add(body);

  const skin = SKIN[seed % SKIN.length];
  const hairCol = HAIR[(seed * 3 + 1) % HAIR.length];
  const light = lum(club.primary) > 0.42;

  const skinMat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.78, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairCol, roughness: 0.92 });
  const primaryMat = new THREE.MeshStandardMaterial({ color: club.primary, roughness: 0.68 });
  const secondaryMat = new THREE.MeshStandardMaterial({ color: club.secondary, roughness: 0.7 });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: club.accent ?? (light ? 0x1a1d24 : 0xe9eef3),
    roughness: 0.82,
  });
  const sockMat = new THREE.MeshStandardMaterial({ color: club.secondary, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x14161b, roughness: 0.45, metalness: 0.12 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x120f0d, roughness: 0.3 });
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x8d5a52, roughness: 0.8 });

  const casters = [];

  // ---------------------------------------------------------------- torso
  const torso = mesh(G.torso, primaryMat, 0, 1.28, 0, body);
  torso.scale.set(1, 1, 0.74);
  casters.push(torso);

  // shoulder yoke + collar in the change strip colour
  const yoke = mesh(G.yoke, secondaryMat, 0, 1.455, 0, body);
  yoke.scale.set(1, 1, 0.76);
  const collar = mesh(G.collar, secondaryMat, 0, 1.552, 0, body);
  collar.rotation.x = Math.PI / 2;

  // back number + front badge
  const numTex = numberDecal(number, light ? '#0d1520' : '#ffffff', light ? '#ffffff' : '#0d1520');
  const numMat = new THREE.MeshStandardMaterial({
    map: numTex, transparent: true, roughness: 0.8, alphaTest: 0.02,
  });
  const num = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), numMat);
  num.position.set(0, 1.31, -0.166);
  num.rotation.y = Math.PI;
  body.add(num);

  if (club.logo) {
    const logo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.13, 0.13),
      new THREE.MeshStandardMaterial({
        map: logoTexture(club.logo), transparent: true, roughness: 0.75,
        alphaTest: 0.02, side: THREE.DoubleSide,
      }),
    );
    logo.position.set(0.072, 1.38, 0.152);
    body.add(logo);
  } else {
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, 0.062),
      new THREE.MeshStandardMaterial({
        map: wordDecal(club.short ?? 'TOUCH', light ? 'rgba(10,20,30,0.9)' : 'rgba(255,255,255,0.92)', 'bold 72px Arial, Helvetica, sans-serif'),
        transparent: true, roughness: 0.8, alphaTest: 0.02,
      }),
    );
    badge.position.set(0, 1.395, 0.155);
    body.add(badge);
  }

  // shoulder caps
  for (const s of [-1, 1]) {
    const sh = mesh(G.shoulder, secondaryMat, s * 0.235, 1.475, 0, body);
    sh.scale.set(1, 0.85, 0.95);
  }

  // ---------------------------------------------------------------- shorts
  const hip = mesh(G.hip, shortsMat, 0, 0.965, 0, body);
  hip.scale.set(1, 1, 0.84);
  casters.push(hip);
  const waist = mesh(G.waist, secondaryMat, 0, 1.085, 0, body);
  waist.scale.set(1, 1, 0.84);
  for (const s of [-1, 1]) {
    const stripe = mesh(G.hipStripe, secondaryMat, s * 0.163, 0.97, 0.02, body);
    stripe.scale.set(1, 1, 0.9);
  }

  // side panels give the jersey a bit of tailored shape
  for (const s of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.34, 0.2), secondaryMat);
    panel.position.set(s * 0.185, 1.3, 0);
    panel.scale.set(1, 1, 0.72);
    body.add(panel);
  }

  // ---------------------------------------------------------------- head
  const headGroup = new THREE.Group();
  body.add(headGroup);
  mesh(G.neck, skinMat, 0, 1.565, 0, headGroup);

  const skull = mesh(G.skull, skinMat, 0, 1.72, 0, headGroup);
  skull.scale.set(0.94, 1.05, 0.97);
  casters.push(skull);

  const nose = mesh(G.nose, skinMat, 0, 1.708, 0.132, headGroup);
  nose.rotation.x = Math.PI / 2;

  for (const s of [-1, 1]) {
    const ear = mesh(G.ear, skinMat, s * 0.135, 1.715, -0.005, headGroup);
    ear.scale.set(0.6, 1, 0.8);
    const eye = mesh(G.eye, eyeMat, s * 0.052, 1.742, 0.121, headGroup);
    eye.scale.set(1, 1, 0.7);
    mesh(G.brow, hairMat, s * 0.052, 1.772, 0.124, headGroup);
  }
  const mouth = mesh(G.brow, mouthMat, 0, 1.672, 0.118, headGroup);
  mouth.scale.set(1.5, 1, 1);

  // hair styles: cropped, swept, long at the back, or headband
  const style = seed % 4;
  const hair = new THREE.Mesh(G.hairCap, hairMat);
  hair.position.set(0, 1.727, -0.004);
  hair.scale.set(1.0, style === 1 ? 1.12 : 1.0, 1.02);
  headGroup.add(hair);
  if (style === 2) {
    const back = new THREE.Mesh(G.hairBack, hairMat);
    back.position.set(0, 1.722, -0.012);
    back.scale.set(1.02, 1.02, 1.05);
    headGroup.add(back);
  }
  if (style === 3) {
    const band = new THREE.Mesh(G.band, secondaryMat);
    band.position.set(0, 1.762, 0);
    band.rotation.x = Math.PI / 2;
    band.rotation.z = 0;
    headGroup.add(band);
  }

  // ---------------------------------------------------------------- arms
  const arms = [];
  const forearms = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.255, 1.485, 0);
    body.add(pivot);

    const upper = mesh(G.upperArm, primaryMat, 0, -0.15, 0, pivot);
    upper.scale.set(1, 1, 0.95);
    casters.push(upper);
    const cuff = mesh(G.cuff, secondaryMat, 0, -0.278, 0, pivot);
    cuff.rotation.x = Math.PI / 2;
    mesh(G.elbow, skinMat, 0, -0.292, 0, pivot);

    const fore = new THREE.Group();
    fore.position.set(0, -0.292, 0);
    pivot.add(fore);
    const foreArm = mesh(G.foreArm, skinMat, 0, -0.11, 0, fore);
    foreArm.scale.set(1, 1, 0.95);
    casters.push(foreArm);
    const hand = mesh(G.hand, skinMat, 0, -0.235, 0.012, fore);
    hand.scale.set(1, 0.82, 1.14);

    arms.push(pivot);
    forearms.push(fore);
    if (s === 1) pivot.name = 'armR';
  }

  // ball anchor rides on the right hand
  const hand = new THREE.Object3D();
  hand.position.set(0, -0.25, 0.06);
  forearms[1].add(hand);

  // ---------------------------------------------------------------- legs
  const legs = [];
  const knees = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.132, 0.9, 0);
    tilt.add(pivot);

    const thigh = mesh(G.thigh, skinMat, 0, -0.19, 0, pivot);
    thigh.scale.set(1, 1, 0.98);
    casters.push(thigh);

    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.4, 0);
    pivot.add(shinPivot);

    mesh(G.knee, skinMat, 0, 0.02, 0, shinPivot);
    const shin = mesh(G.shin, skinMat, 0, -0.19, 0, shinPivot);
    shin.scale.set(1, 1, 0.96);
    casters.push(shin);
    mesh(G.sock, sockMat, 0, -0.3, 0, shinPivot);
    mesh(G.sockBand, secondaryMat === sockMat ? sockMat : primaryMat, 0, -0.228, 0, shinPivot);

    const boot = mesh(G.boot, bootMat, 0, -0.44, 0.045, shinPivot);
    boot.castShadow = true;
    for (const dx of [-0.04, 0.04]) {
      for (const dz of [-0.07, 0.08]) mesh(G.stud, bootMat, dx, -0.487, dz, shinPivot);
    }

    legs.push(pivot);
    knees.push(shinPivot);
  }

  for (const m of casters) m.castShadow = true;

  // soft contact shadow so the player reads even where dynamic shadows are off
  const blob = new THREE.Mesh(
    G.blob,
    new THREE.MeshBasicMaterial({
      map: blobShadow(), transparent: true, opacity: 0.32, depthWrite: false, color: 0x000000,
    }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.02;
  blob.renderOrder = 1;
  group.add(blob);

  // players are not clones of each other: small build and height differences
  const build = 0.965 + ((seed * 7) % 5) * 0.014;
  group.scale.setScalar(build);

  group.traverse((o) => { if (o.isMesh) o.matrixAutoUpdate = false; });
  group.traverse((o) => { if (o.isMesh) o.updateMatrix(); });

  return { group, tilt, body, headGroup, arms, forearms, legs, knees, hand, club, blob };
}

const tmpV = new THREE.Vector3();

export function getHandPosition(av, out) {
  av.hand.updateWorldMatrix(true, false);
  return out.setFromMatrixPosition(av.hand.matrixWorld);
}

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
  av.legs[0].rotation.z = 0.02;
  av.legs[1].rotation.z = -0.02;

  // knees flex as the thigh goes back, and both bend in the air
  for (let i = 0; i < 2; i++) {
    const behind = Math.max(0, -av.legs[i].rotation.x);
    av.knees[i].rotation.x = behind * 1.15 + 0.06 * amp + diving * 0.5;
  }

  // arms
  const armSwing = Math.sin(phase + Math.PI) * 0.8 * amp;
  av.arms[0].rotation.x = armSwing - 0.12;
  av.arms[0].rotation.z = -0.12;
  av.forearms[0].rotation.x = -0.28 - Math.max(0, armSwing) * 0.5;
  if (carrying) {
    // elbow bent, ball tucked at chest height in front of the right shoulder
    av.arms[1].rotation.x = -0.3 + Math.sin(phase) * 0.1;
    av.arms[1].rotation.z = 0.4;
    av.forearms[1].rotation.x = -1.8;
  } else {
    av.arms[1].rotation.x = -armSwing - 0.12;
    av.arms[1].rotation.z = 0.12;
    av.forearms[1].rotation.x = -0.28 - Math.max(0, -armSwing) * 0.5;
  }

  // body bob + lean
  const bob = Math.abs(Math.sin(phase)) * 0.035 * amp;
  av.body.position.y = bob;
  av.tilt.rotation.x = diving * 0.95 + (sp > 6 ? 0.09 : 0);

  // tired legs: deeper bob, shoulders drop as stamina drains
  const gassed = p.staminaMax ? clamp01(1 - p.stamina / p.staminaMax) : 0;
  if (gassed > 0.55) {
    const q = (gassed - 0.55) / 0.45;
    av.body.position.y = bob - 0.05 * q;
    av.tilt.rotation.x += 0.16 * q;
    av.headGroup.rotation.x = 0.12 * q;
    av.arms[0].rotation.x += 0.12 * q;
    av.arms[1].rotation.x += 0.1 * q;
    av.legs[0].rotation.x *= 1 - 0.25 * q;
    av.legs[1].rotation.x *= 1 - 0.25 * q;
  } else {
    av.headGroup.rotation.x += (0 - av.headGroup.rotation.x) * Math.min(1, dt * 6);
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
    av.knees[0].rotation.x = 1.3 * p.rollAnim;
    av.knees[1].rotation.x = 1.3 * p.rollAnim;
  }
  if (p.passAnim > 0.02 && !carrying) {
    av.arms[0].rotation.x = -1.5 * Math.min(1, p.passAnim * 4);
    av.arms[1].rotation.x = -0.9 * Math.min(1, p.passAnim * 4);
    av.forearms[0].rotation.x = -0.2;
    av.forearms[1].rotation.x = -0.2;
  }

  if (celebrating) {
    const t = time * 9;
    av.arms[0].rotation.x = -2.5 + Math.sin(t) * 0.25;
    av.arms[1].rotation.x = -2.5 + Math.cos(t) * 0.25;
    av.arms[0].rotation.z = -0.5;
    av.arms[1].rotation.z = 0.5;
    av.forearms[0].rotation.x = -0.2;
    av.forearms[1].rotation.x = -0.2;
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

  if (av.blob) av.blob.material.opacity = 0.34 - diving * 0.18;
  return tmpV;
}
