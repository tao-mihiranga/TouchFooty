import * as THREE from 'three';
import { HALF_L, HALF_W, TRY_DEPTH, CLUBS } from '../sim/constants.js';
import {
  pitchTexture, turfBump, concreteTexture, inGoalText, blobShadow,
  cloudTexture, glowTexture, screenTexture, bannerTexture,
} from './textures.js';

const L = HALF_L;
const W = HALF_W;
const D = TRY_DEPTH;

function lineMat(opacity = 0.94) {
  return new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity });
}

function addLine(parent, x1, z1, x2, z2, width = 0.14, dashed = false, mat = lineMat()) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const ang = Math.atan2(x2 - x1, z2 - z1);
  if (!dashed) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, len), mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -ang;
    m.position.set((x1 + x2) / 2, 0.025, (z1 + z2) / 2);
    m.renderOrder = 2;
    parent.add(m);
    return;
  }
  const dash = 1.1, gap = 1.1;
  const n = Math.max(1, Math.floor(len / (dash + gap)));
  const geo = new THREE.PlaneGeometry(width, dash);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -ang;
    m.position.set(x1 + (x2 - x1) * t, 0.025, z1 + (z2 - z1) * t);
    m.renderOrder = 2;
    parent.add(m);
  }
}

function box(w, h, d, mat, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function cyl(rt, rb, h, seg, mat, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------- sky

function skyDome() {
  const geo = new THREE.SphereGeometry(400, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x2f7fc8) },
      mid: { value: new THREE.Color(0x9fd2ee) },
      bottom: { value: new THREE.Color(0xeaf6ff) },
      sunDir: { value: new THREE.Vector3(0.55, 0.42, 0.72).normalize() },
      sunCol: { value: new THREE.Color(0xfff3d0) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 mid; uniform vec3 bottom;
      uniform vec3 sunDir; uniform vec3 sunCol;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.3, 1.0);
        vec3 c = mix(bottom, mid, smoothstep(-0.02, 0.24, h));
        c = mix(c, top, smoothstep(0.24, 0.9, h));
        float sun = pow(max(dot(normalize(vDir), normalize(sunDir)), 0.0), 220.0);
        float halo = pow(max(dot(normalize(vDir), normalize(sunDir)), 0.0), 6.0);
        c += sunCol * sun * 1.5;
        c += sunCol * halo * 0.16;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

function addClouds(scene) {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    map: cloudTexture(0), transparent: true, opacity: 0.72, depthWrite: false, fog: false,
  });
  for (let i = 0; i < 14; i++) {
    const s = 60 + Math.random() * 90;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 0.5), mat);
    const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
    const r = 150 + Math.random() * 120;
    p.position.set(Math.cos(a) * r, 70 + Math.random() * 55, Math.sin(a) * r);
    p.lookAt(0, p.position.y * 0.4, 0);
    group.add(p);
  }
  group.renderOrder = -1;
  scene.add(group);
  return group;
}

// ---------------------------------------------------------------- scene

export function createWorld(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // keep the pixel budget sane on phones now that the scene is heavier
  const touch = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.domElement.id = 'pitch';
  container.appendChild(renderer.domElement);
  return { renderer, ...buildScene() };
}

export function buildScene() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xc4e0f2, 150, 430);

  const w = (typeof window !== 'undefined' && window.innerWidth) || 1280;
  const h = (typeof window !== 'undefined' && window.innerHeight) || 720;
  const camera = new THREE.PerspectiveCamera(44, w / h, 0.4, 900);
  camera.position.set(0, 17, 34);

  const sky = skyDome();
  sky.renderOrder = -2;
  scene.add(sky);
  addClouds(scene);

  // ---------------- lights
  const hemi = new THREE.HemisphereLight(0xe4f4ff, 0x2a4a26, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2d8, 2.7);
  sun.position.set(46, 58, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -56;
  sun.shadow.camera.right = 56;
  sun.shadow.camera.top = 62;
  sun.shadow.camera.bottom = -62;
  sun.shadow.camera.near = 6;
  sun.shadow.camera.far = 180;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.022;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0xd2e8ff, 0.55);
  fill.position.set(-34, 26, -30);
  scene.add(fill);

  const bounce = new THREE.DirectionalLight(0xbfe6a8, 0.22);
  bounce.position.set(0, -12, 8);
  scene.add(bounce);

  // ---------------- ground
  const far = new THREE.Mesh(
    new THREE.PlaneGeometry(460, 460),
    new THREE.MeshStandardMaterial({ color: 0x1c5129, roughness: 1 }),
  );
  far.rotation.x = -Math.PI / 2;
  far.position.y = -0.14;
  far.receiveShadow = true;
  scene.add(far);

  // concrete apron the ground staff keep swept
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 2 + 26, (L + D) * 2 + 30),
    new THREE.MeshStandardMaterial({ map: concreteTexture(), roughness: 0.92 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  scene.add(apron);

  // the pitch itself
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 2, (L + D) * 2, 1, 1),
    new THREE.MeshStandardMaterial({
      map: pitchTexture(12),
      bumpMap: turfBump(),
      bumpScale: 0.02,
      roughness: 0.96,
      metalness: 0,
    }),
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  scene.add(pitch);

  // a slightly worn, sandy strip along each touchline
  const wearMat = new THREE.MeshStandardMaterial({ color: 0x4a6b3a, roughness: 1, transparent: true, opacity: 0.55 });
  for (const s of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.6, (L + D) * 2), wearMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(s * (W - 0.4), 0.004, 0);
    strip.receiveShadow = true;
    scene.add(strip);
  }

  // ---------------- markings
  const marks = new THREE.Group();
  scene.add(marks);
  const white = lineMat(0.95);
  const dim = lineMat(0.66);

  addLine(marks, -W, -L - D, -W, L + D, 0.16, false, white);
  addLine(marks, W, -L - D, W, L + D, 0.16, false, white);
  addLine(marks, -W, -L, W, -L, 0.16, false, white);
  addLine(marks, -W, L, W, L, 0.16, false, white);
  addLine(marks, -W, -L - D, W, -L - D, 0.16, false, white);
  addLine(marks, -W, L + D, W, L + D, 0.16, false, white);
  addLine(marks, -W, 0, W, 0, 0.18, false, white);

  const centre = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 40), lineMat(0.8));
  centre.rotation.x = -Math.PI / 2;
  centre.position.y = 0.03;
  marks.add(centre);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), lineMat(0.9));
  dot.rotation.x = -Math.PI / 2;
  dot.position.y = 0.03;
  marks.add(dot);

  // 5 m / 10 m guides off each try line, plus 10 m tap marks in from touch
  for (const side of [-1, 1]) {
    addLine(marks, -W, side * (L - 5), W, side * (L - 5), 0.14, true, dim);
    addLine(marks, -W, side * (L - 10), W, side * (L - 10), 0.13, true, dim);
    for (let z = -L + 5; z <= L - 5; z += 10) {
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.12), dim);
      tick.rotation.x = -Math.PI / 2;
      tick.position.set(-W + 0.1, 0.028, z);
      marks.add(tick);
      const tick2 = tick.clone();
      tick2.position.x = W - 0.1;
      marks.add(tick2);
    }
  }
  for (const side of [-1, 1]) {
    addLine(marks, side * (W - 10), -L, side * (W - 10), L, 0.12, true, dim);
  }

  // painted in-goal lettering
  for (const side of [-1, 1]) {
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 7.5),
      new THREE.MeshBasicMaterial({
        map: inGoalText(side < 0 ? 'TOUCH' : 'FOOTY', 'rgba(255,255,255,0.22)'),
        transparent: true, opacity: 0.9, depthWrite: false,
      }),
    );
    decal.rotation.x = -Math.PI / 2;
    if (side > 0) decal.rotation.z = Math.PI;
    decal.position.set(0, 0.028, side * (L + D / 2));
    decal.renderOrder = 2;
    marks.add(decal);
  }

  // ---------------- corner flags
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.5 });
  const flagMats = [
    new THREE.MeshStandardMaterial({ color: CLUBS[0].primary, roughness: 0.85, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: CLUBS[1].primary, roughness: 0.85, side: THREE.DoubleSide }),
  ];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cyl(0.045, 0.055, 1.9, 8, flagPoleMat, sx * (W + 0.4), 0.95, sz * (L + D + 0.4), scene);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), flagMats[sx < 0 ? 0 : 1]);
      flag.position.set(sx * (W + 0.4) + 0.42, 1.65, sz * (L + D + 0.4));
      flag.rotation.y = Math.PI / 2;
      scene.add(flag);
    }
  }

  // ---------------- boundary advertising
  const ads = [
    ['NRL TOUCH', '#0b2545', '#ffffff'],
    ['PLAY ON', '#1f6feb', '#ffffff'],
    ['TOUCH FOOTY 3D', '#c0303c', '#ffffff'],
    ['SIX TOUCHES', '#101418', '#f1c40f'],
    ['AUSTRALIA', '#0f3324', '#ffffff'],
  ];
  const adMat = (i) => new THREE.MeshStandardMaterial({
    map: bannerTexture(ads[i][0], ads[i][1], ads[i][2]), roughness: 0.62, metalness: 0.05,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a323c, roughness: 0.7, metalness: 0.25 });

  // end boards, behind each in-goal
  for (const sz of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = -21 + i * 14;
      const b = box(13.4, 1.5, 0.3, adMat(i % ads.length), x, 0.9, sz * (L + D + 3.2), scene);
      b.castShadow = true;
      box(13.6, 0.14, 0.5, frameMat, x, 1.72, sz * (L + D + 3.2), scene);
      for (const px of [-6, 6]) {
        cyl(0.06, 0.07, 0.85, 6, frameMat, x + px, 0.42, sz * (L + D + 3.2) + 0.12, scene);
      }
    }
  }
  // side boards
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = -28 + i * 14;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.35, 13.4), adMat((i + 2) % ads.length));
      b.position.set(sx * (W + 3.6), 0.82, z);
      b.castShadow = true;
      scene.add(b);
      box(0.5, 0.14, 13.6, frameMat, sx * (W + 3.6), 1.56, z, scene);
    }
  }

  // ---------------- dugouts, benches and kit
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x1d2530, roughness: 0.8 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.5, metalness: 0.1 });
  const kitMat = new THREE.MeshStandardMaterial({ color: 0xd94b3f, roughness: 0.75 });
  const eskyMat = new THREE.MeshStandardMaterial({ color: 0x2f6fd0, roughness: 0.6 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.85 });
  const subSkin = new THREE.MeshStandardMaterial({ color: 0xc98d63, roughness: 0.8 });

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const g = new THREE.Group();
      const x = sx * (W + 7.4);
      const z = sz * 9.5;
      g.position.set(x, 0, z);
      // bench
      box(1.9, 0.12, 5.4, benchMat, 0, 0.48, 0, g);
      box(1.9, 0.5, 0.16, benchMat, 0, 0.24, -2.7, g);
      box(1.9, 0.5, 0.16, benchMat, 0, 0.24, 2.7, g);
      box(0.14, 0.6, 5.4, benchMat, -0.88, 0.9, 0, g);
      // canopy
      const roof = box(2.9, 0.1, 6.2, canopyMat, sx * -0.2, 2.55, 0, g);
      roof.castShadow = true;
      for (const pz of [-2.9, 2.9]) {
        cyl(0.05, 0.05, 2.5, 6, canopyMat, sx * -1.4, 1.28, pz, g);
      }
      // seated subs
      for (let i = 0; i < 4; i++) {
        const pz = -1.8 + i * 1.2;
        const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.26, 4, 8), bodyMat);
        torso.position.set(0.1, 0.9, pz);
        torso.castShadow = true;
        g.add(torso);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), subSkin);
        head.position.set(0.12, 1.28, pz);
        head.castShadow = true;
        g.add(head);
        for (const lz of [-0.1, 0.1]) {
          const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.3, 4, 6), bodyMat);
          leg.position.set(0.34, 0.5, pz + lz);
          leg.rotation.z = -0.5;
          g.add(leg);
        }
      }
      // trainer standing by the bench
      const trainer = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.44, 4, 8), kitMat);
      trainer.position.set(-0.55, 1.15, 3.1);
      trainer.castShadow = true;
      g.add(trainer);
      const tHead = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), subSkin);
      tHead.position.set(-0.55, 1.55, 3.1);
      g.add(tHead);
      // kit bags + esky + bottles
      const bag = box(0.5, 0.34, 0.95, kitMat, -0.6, 0.2, -2.1, g);
      bag.rotation.y = 0.2;
      bag.castShadow = true;
      box(0.52, 0.42, 0.7, eskyMat, -0.6, 0.24, -3.4, g).castShadow = true;
      for (let i = 0; i < 5; i++) {
        cyl(0.03, 0.035, 0.2, 6, new THREE.MeshStandardMaterial({ color: 0x9be564, roughness: 0.4 }),
          0.5 + (i % 2) * 0.08, 0.1, 2.0 + i * 0.16, g);
      }
      scene.add(g);
    }
  }

  // ---------------- grandstands
  const standMat = new THREE.MeshStandardMaterial({ color: 0x25313e, roughness: 0.92 });
  const tierMat = new THREE.MeshStandardMaterial({ color: 0x2c3a4a, roughness: 0.9 });
  const stairMat = new THREE.MeshStandardMaterial({ color: 0x3a4a5c, roughness: 0.85 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xaeb9c6, roughness: 0.45, metalness: 0.5 });

  const seatPts = [];
  const seatCols = [];
  const aisleAt = [-24, -14, -2, 9, 20];
  const isAisle = (z) => aisleAt.some((a) => Math.abs(z - a) < 1.2);

  for (const side of [-1, 1]) {
    const baseX = side * (W + 13.5);
    for (let tier = 0; tier < 5; tier++) {
      const depth = 3.3;
      const h = 1.5;
      const y = 1.0 + tier * 1.55;
      const x = baseX + side * (tier * depth * 0.94);
      const tierMesh = box(depth, h, 68, tierMat, x, y + h / 2 - 0.7, 0, scene);
      tierMesh.receiveShadow = true;
      tierMesh.castShadow = true;

      // front lip of each tier
      box(0.25, 0.22, 68, stairMat, x - side * depth / 2, y + 0.15, 0, scene);

      for (let r = 0; r < 3; r++) {
        for (let z = -32; z <= 32; z += 0.78) {
          const zz = z + (Math.random() - 0.5) * 0.22;
          if (isAisle(zz)) continue;
          if (Math.random() < 0.14) continue;
          const px = x - side * 0.4 + (Math.random() - 0.5) * 0.55;
          seatPts.push({ x: px, y: y + 0.68 + r * 0.3, z: zz, s: 0.9 + Math.random() * 0.25 });
          const rnd = Math.random();
          const c = new THREE.Color();
          if (rnd < 0.16) c.setHex(0xffd166);
          else if (rnd < 0.3) c.setHex(0xef476f);
          else if (rnd < 0.45) c.setHex(0x8ecae6);
          else if (rnd < 0.64) c.setHex(0xdfe6ee);
          else if (rnd < 0.8) c.setHex(0x0b6e4f);
          else if (rnd < 0.92) c.setHex(0x3a506b);
          else c.setHex(0xf47324);
          seatCols.push(c);
        }
      }
    }

    // stair rails in the aisles
    for (const a of aisleAt) {
      box(17 * 0.94 + 2, 0.1, 0.12, railMat, baseX + side * 7, 8.4, a, scene);
    }

    // roof + trusses
    const roof = box(18, 0.5, 72, standMat, baseX + side * 6.2, 10.4, 0, scene);
    roof.castShadow = true;
    for (let z = -30; z <= 30; z += 10) {
      box(18, 0.16, 0.3, railMat, baseX + side * 6.2, 9.9, z, scene);
      cyl(0.16, 0.16, 9.6, 8, standMat, baseX + side * 13.4, 5.4, z, scene);
    }
    // front fascia with a sponsor banner
    const fascia = box(0.4, 1.5, 70, new THREE.MeshStandardMaterial({
      map: bannerTexture(side < 0 ? 'TOUCH FOOTY' : 'PLAY THE BALL', side < 0 ? '#12283f' : '#3a1220', '#ffffff'),
      roughness: 0.7,
    }), baseX - side * 8.6, 9.2, 0, scene);
    fascia.rotation.y = Math.PI / 2;
  }

  // crowd: one instanced mesh of bodies, one of heads
  const n = seatPts.length;
  const crowdBody = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.19, 0.34, 3, 7),
    new THREE.MeshStandardMaterial({ roughness: 0.88 }),
    n,
  );
  const crowdHead = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.14, 8, 6),
    new THREE.MeshStandardMaterial({ roughness: 0.9 }),
    n,
  );
  const dummy = new THREE.Object3D();
  const skin = [0xd8a27a, 0xb97d54, 0x8d5a37, 0xf0c9a5, 0x6f4429];
  for (let i = 0; i < n; i++) {
    const p = seatPts[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    crowdBody.setMatrixAt(i, dummy.matrix);
    crowdBody.setColorAt(i, seatCols[i]);

    dummy.position.set(p.x, p.y + 0.42 * p.s, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    crowdHead.setMatrixAt(i, dummy.matrix);
    crowdHead.setColorAt(i, new THREE.Color(skin[i % skin.length]));
  }
  crowdBody.instanceMatrix.needsUpdate = true;
  crowdHead.instanceMatrix.needsUpdate = true;
  if (crowdBody.instanceColor) crowdBody.instanceColor.needsUpdate = true;
  if (crowdHead.instanceColor) crowdHead.instanceColor.needsUpdate = true;
  scene.add(crowdBody);
  scene.add(crowdHead);

  // a few fans hold banners up
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTexture('GO ON!', '#c0303c', '#ffffff'), roughness: 0.8, side: THREE.DoubleSide,
  });
  for (let i = 0; i < 10; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -28 + (i * 6.4);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.8), bannerMat);
    b.position.set(side * (W + 17), 6.6 + (i % 3) * 0.4, z);
    b.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(b);
  }

  // ---------------- big screen at the northern end
  const screenGroup = new THREE.Group();
  const sg = new THREE.MeshStandardMaterial({ color: 0x141a22, roughness: 0.8 });
  const scr = new THREE.Mesh(
    new THREE.PlaneGeometry(15, 8.4),
    new THREE.MeshBasicMaterial({ map: screenTexture('TOUCH FOOTY 3D', 'SIX TOUCHES · NO TACKLES') }),
  );
  scr.position.set(0, 7.4, -0.35);
  screenGroup.add(scr);
  box(16.4, 9.8, 0.7, sg, 0, 7.4, -0.75, screenGroup);
  for (const x of [-5, 5]) cyl(0.28, 0.34, 4.2, 8, sg, x, 2.1, -0.9, screenGroup);
  screenGroup.position.set(0, 0, -(L + D + 21));
  scene.add(screenGroup);

  // ---------------- floodlights
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x59636f, roughness: 0.72, metalness: 0.35 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffae8 });
  const glowMat = new THREE.SpriteMaterial({
    map: glowTexture(), color: 0xfff3cc, transparent: true, opacity: 0.75,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 44, pz = sz * 42;
      cyl(0.34, 0.56, 34, 10, poleMat, px, 17, pz, scene).castShadow = true;
      // lattice cross bracing
      for (let i = 0; i < 4; i++) {
        const br = box(0.08, 0.08, 5.6, poleMat, px, 6 + i * 7, pz, scene);
        br.rotation.x = 0.5;
        const br2 = br.clone();
        br2.rotation.x = -0.5;
        scene.add(br2);
      }
      const rig = new THREE.Group();
      rig.position.set(px, 34, pz);
      rig.lookAt(0, 0, 0);
      const panel = box(7, 3.6, 0.42, poleMat, 0, 0, 0, rig);
      panel.castShadow = true;
      for (let i = -2; i <= 2; i++) {
        for (let j = -1; j <= 1; j++) {
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), lampMat);
          lamp.position.set(i * 1.25, j * 1.0, 0.3);
          rig.add(lamp);
        }
      }
      const glow = new THREE.Sprite(glowMat);
      glow.scale.set(14, 14, 1);
      glow.position.set(0, 0, 1.2);
      rig.add(glow);
      scene.add(rig);

      // the pool of light the rig throws on the ground
      const pool = new THREE.Mesh(
        new THREE.PlaneGeometry(34, 34),
        new THREE.MeshBasicMaterial({
          map: glowTexture(), transparent: true, opacity: 0.1,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(px * 0.55, 0.02, pz * 0.55);
      scene.add(pool);
    }
  }

  // ---------------- broadcast camera on the halfway line
  const camRig = new THREE.Group();
  cyl(0.16, 0.2, 3.4, 8, poleMat, 0, 1.7, 0, camRig);
  const camBody = box(0.7, 0.5, 1.1, new THREE.MeshStandardMaterial({ color: 0x11161d, roughness: 0.6 }), 0, 3.6, 0, camRig);
  camBody.lookAt(0, 0, 0);
  cyl(0.12, 0.16, 0.5, 10, new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.5 }), 0, 3.6, 0.6, camRig);
  camRig.position.set(W + 11, 0, 0);
  camRig.rotation.y = -Math.PI / 2;
  scene.add(camRig);

  // ---------------- marker overlays owned by the app
  const overlays = new THREE.Group();
  scene.add(overlays);

  // soft blob under the ball so it never gets lost against the turf
  const ballBlob = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, opacity: 0.3, depthWrite: false, color: 0x000000 }),
  );
  ballBlob.rotation.x = -Math.PI / 2;
  ballBlob.position.y = 0.03;
  ballBlob.renderOrder = 1;
  scene.add(ballBlob);

  return { scene, camera, sun, overlays, ballBlob };
}
