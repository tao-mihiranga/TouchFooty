import * as THREE from 'three';
import { HALF_L, HALF_W, TRY_DEPTH } from '../sim/constants.js';

const TURF_A = '#2f8a45';
const TURF_B = '#2b7f3f';

function grassTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = TURF_A;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 ? TURF_B : TURF_A;
    g.fillRect(0, i * 64, 256, 64);
  }
  // speckle
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 256, y = Math.random() * 256;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
    g.fillRect(x, y, 1.6, 1.6);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function boardTexture(text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 96);
  g.fillStyle = 'rgba(255,255,255,0.14)';
  g.fillRect(0, 0, 512, 6);
  g.fillStyle = fg;
  g.font = 'bold 52px Inter, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function addLine(parent, x1, z1, x2, z2, width = 0.14, dashed = false) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
  const len = Math.hypot(x2 - x1, z2 - z1);
  const ang = Math.atan2(x2 - x1, z2 - z1);
  if (!dashed) {
    const geo = new THREE.PlaneGeometry(width, len);
    const m = new THREE.Mesh(geo, mat);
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

export function createWorld(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.domElement.id = 'pitch';
  container.appendChild(renderer.domElement);
  return { renderer, ...buildScene() };
}

export function buildScene() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xbfe0f0, 120, 330);

  const w = (typeof window !== 'undefined' && window.innerWidth) || 1280;
  const h = (typeof window !== 'undefined' && window.innerHeight) || 720;
  const camera = new THREE.PerspectiveCamera(44, w / h, 0.5, 600);
  camera.position.set(0, 17, 34);

  // ---------------- sky
  const skyGeo = new THREE.SphereGeometry(320, 32, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x3f8fd6) },
      mid: { value: new THREE.Color(0xa8d8f0) },
      bottom: { value: new THREE.Color(0xf4fbff) },
    },
    vertexShader: `varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying float vY;
      void main(){
        float h = clamp(vY, -0.2, 1.0);
        vec3 c = mix(bottom, mid, smoothstep(0.0, 0.22, h));
        c = mix(c, top, smoothstep(0.22, 0.85, h));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // ---------------- lights
  const hemi = new THREE.HemisphereLight(0xdff1ff, 0x2b4a24, 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff3dd, 2.5);
  sun.position.set(38, 52, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -58;
  sun.shadow.camera.right = 58;
  sun.shadow.camera.top = 62;
  sun.shadow.camera.bottom = -62;
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 160;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0xcfe4ff, 0.5);
  fill.position.set(-30, 24, -28);
  scene.add(fill);

  // ---------------- ground
  const turf = grassTexture();
  turf.repeat.set(1, 4);
  const surround = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 340),
    new THREE.MeshStandardMaterial({ color: 0x1f5a30, roughness: 1 }),
  );
  surround.rotation.x = -Math.PI / 2;
  surround.position.y = -0.06;
  surround.receiveShadow = true;
  scene.add(surround);

  const fieldLen = (HALF_L + TRY_DEPTH) * 2;
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(HALF_W * 2, fieldLen),
    new THREE.MeshStandardMaterial({ map: turf, roughness: 0.95, metalness: 0 }),
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.y = 0;
  pitch.receiveShadow = true;
  scene.add(pitch);

  // run-off strip around the pitch
  const runoff = new THREE.Mesh(
    new THREE.PlaneGeometry(HALF_W * 2 + 10, fieldLen + 10),
    new THREE.MeshStandardMaterial({ color: 0x266c39, roughness: 1 }),
  );
  runoff.rotation.x = -Math.PI / 2;
  runoff.position.y = -0.03;
  runoff.receiveShadow = true;
  scene.add(runoff);

  // ---------------- markings
  const marks = new THREE.Group();
  scene.add(marks);
  const L = HALF_L, W = HALF_W, D = TRY_DEPTH;
  // touchlines
  addLine(marks, -W, -L - D, -W, L + D);
  addLine(marks, W, -L - D, W, L + D);
  // try lines
  addLine(marks, -W, -L, W, -L);
  addLine(marks, -W, L, W, L);
  // dead ball lines
  addLine(marks, -W, -L - D, W, -L - D);
  addLine(marks, -W, L + D, W, L + D);
  // halfway
  addLine(marks, -W, 0, W, 0, 0.18);
  // centre mark
  const centre = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.62, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }),
  );
  centre.rotation.x = -Math.PI / 2;
  centre.position.y = 0.03;
  marks.add(centre);

  // 5m / 10m dashes off each try line
  for (const side of [-1, 1]) {
    addLine(marks, -W, side * (L - 5), W, side * (L - 5), 0.13, true);
    addLine(marks, -W, side * (L - 10), W, side * (L - 10), 0.13, true);
  }
  // 10m dashes in from each touchline (tap restarts)
  for (const side of [-1, 1]) {
    addLine(marks, side * (W - 10), -L, side * (W - 10), L, 0.12, true);
  }

  // ---------------- advertising boards
  const boardDefs = [
    ['NRL TOUCH', '#0b2545', '#ffffff'],
    ['PLAY ON', '#1f6feb', '#ffffff'],
    ['TOUCH FOOTY 3D', '#e63946', '#ffffff'],
    ['SIX TOUCHES', '#111111', '#f1c40f'],
  ];
  for (let i = 0; i < 4; i++) {
    const [text, bg, fg] = boardDefs[i];
    const tex = boardTexture(text, bg, fg);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
    const geo = new THREE.BoxGeometry(12, 1.5, 0.25);
    for (const side of [-1, 1]) {
      const b = new THREE.Mesh(geo, mat);
      b.position.set(-18 + i * 12, 0.75, side * (L + D + 2.5));
      if (side < 0) b.rotation.y = Math.PI;
      b.castShadow = true;
      scene.add(b);
    }
  }
  // sideline boards
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const tex = boardTexture(['AUSTRALIA', 'TOUCH', 'PLAY ON', 'NRL'][i], ['#123', '#20334d', '#7a1f2b', '#0f3324'][i], '#ffffff');
      const b = new THREE.Mesh(
        new THREE.BoxGeometry(0.25, 1.2, 13),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }),
      );
      b.position.set(side * (W + 3.2), 0.6, -24 + i * 16);
      scene.add(b);
    }
  }

  // ---------------- grandstands
  const standMat = new THREE.MeshStandardMaterial({ color: 0x22303f, roughness: 0.9 });
  const standTop = new THREE.MeshStandardMaterial({ color: 0x2d3f52, roughness: 0.85 });
  const roofs = new THREE.Group();
  const crowdGeos = [];
  const crowdColors = [];

  for (const side of [-1, 1]) {
    const baseX = side * (W + 9);
    for (let tier = 0; tier < 4; tier++) {
      const h = 1.35;
      const depth = 3.2;
      const y = 1.15 + tier * 1.5;
      const x = baseX + side * (tier * depth * 0.92);
      const tierMesh = new THREE.Mesh(new THREE.BoxGeometry(depth, h, 66), tier === 3 ? standTop : standMat);
      tierMesh.position.set(x, y + h / 2 - 0.6, 0);
      tierMesh.receiveShadow = true;
      tierMesh.castShadow = true;
      scene.add(tierMesh);
      // crowd rows
      const rows = 2;
      for (let r = 0; r < rows; r++) {
        for (let z = -31; z <= 31; z += 0.85) {
          for (let k = 0; k < 2; k++) {
            if (Math.random() < 0.22) continue;
            crowdGeos.push({
              x: x - side * 0.5 + (Math.random() - 0.5) * 0.5,
              y: y + 0.75 + r * 0.32 + Math.random() * 0.1,
              z: z + (Math.random() - 0.5) * 0.25,
            });
            const rnd = Math.random();
            const c = new THREE.Color();
            if (rnd < 0.18) c.setHex(0xffd166);
            else if (rnd < 0.34) c.setHex(0xef476f);
            else if (rnd < 0.5) c.setHex(0x8ecae6);
            else if (rnd < 0.7) c.setHex(0xdddddd);
            else if (rnd < 0.85) c.setHex(0x0b6e4f);
            else c.setHex(0x3a506b);
            crowdColors.push(c);
          }
        }
      }
    }
    // roof
    const roof = new THREE.Mesh(new THREE.BoxGeometry(16, 0.6, 68), standTop);
    roof.position.set(baseX + side * 5.6, 9.4, 0);
    roof.castShadow = false;
    roofs.add(roof);
    // supports
    for (const z of [-30, -10, 10, 30]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 9.4, 8), standMat);
      p.position.set(baseX + side * 13, 4.7, z);
      roofs.add(p);
    }
  }
  scene.add(roofs);

  const crowdGeo = new THREE.BoxGeometry(0.4, 0.62, 0.4);
  const crowd = new THREE.InstancedMesh(
    crowdGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.85 }),
    crowdGeos.length,
  );
  const dummy = new THREE.Object3D();
  crowdGeos.forEach((g, i) => {
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.y = 0;
    dummy.updateMatrix();
    crowd.setMatrixAt(i, dummy.matrix);
    crowd.setColorAt(i, crowdColors[i]);
  });
  crowd.instanceMatrix.needsUpdate = true;
  if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  crowd.castShadow = false;
  scene.add(crowd);

  // ---------------- floodlights
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.5, 30, 8),
        new THREE.MeshStandardMaterial({ color: 0x55606b, roughness: 0.8 }),
      );
      pole.position.set(sx * 42, 15, sz * 40);
      pole.castShadow = true;
      scene.add(pole);
      const rig = new THREE.Group();
      rig.position.set(sx * 42, 30, sz * 40);
      rig.lookAt(0, 0, 0);
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(6, 3.2, 0.4),
        new THREE.MeshStandardMaterial({ color: 0xdfe8ef, emissive: 0x8899aa, emissiveIntensity: 0.3, roughness: 0.4 }),
      );
      rig.add(panel);
      for (let i = -2; i <= 2; i++) {
        const lamp = new THREE.Mesh(
          new THREE.SphereGeometry(0.42, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0xfff8e0 }),
        );
        lamp.position.set(i * 1.1, 0, 0.3);
        rig.add(lamp);
      }
      scene.add(rig);
    }
  }

  // ---------------- markers group (rings & pass line added by main)
  const overlays = new THREE.Group();
  scene.add(overlays);

  return { scene, camera, sun, overlays };
}
