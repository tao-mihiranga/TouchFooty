// Procedural canvas textures — the whole game ships as one file, so every
// surface is painted in code rather than loaded from an image.
import * as THREE from 'three';

const cache = new Map();

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finish(c, { repeat = null, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

function memo(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

function speckle(g, w, h, count, light = 0.05, dark = 0.055, size = 1.7) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    g.fillStyle = Math.random() < 0.5
      ? `rgba(255,255,255,${light})`
      : `rgba(0,0,0,${dark})`;
    g.fillRect(x, y, size, size);
  }
}

// ---------------------------------------------------------------- turf

// One canvas across the whole pitch: mowing bands, blade grain, wear along
// the touchlines and a little scuffing around the middle.
export function pitchTexture(bands = 12) {
  return memo(`pitch:${bands}`, () => {
    const S = 1024;
    const c = canvas(S, S);
    const g = c.getContext('2d');

    g.fillStyle = '#2c8244';
    g.fillRect(0, 0, S, S);

    // mowing bands run across the field (v axis = down the pitch)
    const bandH = S / bands;
    for (let i = 0; i < bands; i++) {
      g.fillStyle = i % 2 ? '#2a7d41' : '#33904b';
      g.fillRect(0, i * bandH, S, bandH);
      // soft edge inside each band so the stripes are not razor sharp
      const grd = g.createLinearGradient(0, i * bandH, 0, i * bandH + bandH);
      grd.addColorStop(0, 'rgba(255,255,255,0.035)');
      grd.addColorStop(0.5, 'rgba(0,0,0,0)');
      grd.addColorStop(1, 'rgba(0,0,0,0.05)');
      g.fillStyle = grd;
      g.fillRect(0, i * bandH, S, bandH);
    }

    // broad tonal variation
    for (let i = 0; i < 40; i++) {
      const r = 60 + Math.random() * 190;
      const x = Math.random() * S;
      const y = Math.random() * S;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      const light = Math.random() < 0.5;
      grd.addColorStop(0, light ? 'rgba(120,190,120,0.07)' : 'rgba(10,60,25,0.08)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // fine blade grain
    for (let i = 0; i < 26000; i++) {
      const x = Math.random() * S;
      const y = Math.random() * S;
      const bright = Math.random();
      g.fillStyle = bright < 0.5
        ? `rgba(160,220,150,${0.03 + bright * 0.05})`
        : `rgba(6,38,18,${0.03 + (1 - bright) * 0.05})`;
      g.fillRect(x, y, 1, 2 + Math.random() * 2);
    }

    // wear in the middle third and along the touchlines
    const wear = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.42);
    wear.addColorStop(0, 'rgba(150,140,90,0.10)');
    wear.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = wear;
    g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(20,45,25,0.16)';
    g.fillRect(0, 0, 10, S);
    g.fillRect(S - 10, 0, 10, S);

    return finish(c, { aniso: 8 });
  });
}

// Grayscale noise used as a bump map so the turf catches the light.
export function turfBump(size = 256, repeat = 14) {
  return memo(`bump:${size}:${repeat}`, () => {
    const c = canvas(size, size);
    const g = c.getContext('2d');
    g.fillStyle = '#808080';
    g.fillRect(0, 0, size, size);
    for (let i = 0; i < 9000; i++) {
      const v = 100 + Math.floor(Math.random() * 90);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(Math.random() * size, Math.random() * size, 2, 2);
    }
    return finish(c, { srgb: false, repeat: [repeat, repeat], aniso: 2 });
  });
}

export function concreteTexture() {
  return memo('concrete', () => {
    const S = 512;
    const c = canvas(S, S);
    const g = c.getContext('2d');
    g.fillStyle = '#8d9299';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 120; i++) {
      const r = 20 + Math.random() * 80;
      const x = Math.random() * S;
      const y = Math.random() * S;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    speckle(g, S, S, 5000, 0.06, 0.06, 1.4);
    // expansion joints
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    g.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      g.beginPath();
      g.moveTo(0, (S / 4) * i);
      g.lineTo(S, (S / 4) * i);
      g.stroke();
    }
    return finish(c, { repeat: [10, 10], aniso: 4 });
  });
}

// ---------------------------------------------------------------- decals

export function inGoalText(text, color = 'rgba(255,255,255,0.30)') {
  return memo(`inGoal:${text}:${color}`, () => {
    const c = canvas(1024, 256);
    const g = c.getContext('2d');
    g.clearRect(0, 0, 1024, 256);
    g.fillStyle = color;
    g.font = 'bold 128px Arial, Helvetica, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 512, 118);
    g.font = 'bold 40px Arial, Helvetica, sans-serif';
    g.fillText('TOUCH FOOTY 3D', 512, 208);
    return finish(c);
  });
}

export function numberDecal(num, fill, outline) {
  return memo(`num:${num}:${fill}:${outline}`, () => {
    const c = canvas(256, 256);
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    g.font = 'bold 190px Arial, Helvetica, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 14;
    g.strokeStyle = outline;
    g.strokeText(String(num), 128, 140);
    g.fillStyle = fill;
    g.fillText(String(num), 128, 140);
    return finish(c);
  });
}

export function wordDecal(text, fill = 'rgba(255,255,255,0.95)', font = 'bold 96px Arial, Helvetica, sans-serif') {
  return memo(`word:${text}:${fill}:${font}`, () => {
    const c = canvas(512, 160);
    const g = c.getContext('2d');
    g.clearRect(0, 0, 512, 160);
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = fill;
    g.fillText(text, 256, 84);
    return finish(c);
  });
}

// ---------------------------------------------------------------- props

export function blobShadow() {
  return memo('blob', () => {
    const S = 128;
    const c = canvas(S, S);
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)');
    grd.addColorStop(0.55, 'rgba(0,0,0,0.24)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    return finish(c, { srgb: false });
  });
}

export function ballTexture() {
  return memo('ball', () => {
    const c = canvas(512, 256);
    const g = c.getContext('2d');
    g.fillStyle = '#f6f1e2';
    g.fillRect(0, 0, 512, 256);
    // leather grain
    speckle(g, 512, 256, 3000, 0.05, 0.035, 1.2);
    // end panels + seam stitching
    g.strokeStyle = '#8a2f28';
    g.lineWidth = 6;
    for (const cx of [128, 384]) {
      g.beginPath();
      g.ellipse(cx, 128, 74, 96, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.strokeStyle = 'rgba(60,40,30,0.55)';
    g.lineWidth = 3;
    for (const cx of [128, 384]) {
      for (let i = -4; i <= 4; i++) {
        const y = 128 + i * 18;
        g.beginPath();
        g.moveTo(cx - 62, y);
        g.lineTo(cx + 62, y);
        g.stroke();
      }
    }
    // brand stripe
    g.fillStyle = '#c8473c';
    g.fillRect(0, 118, 512, 20);
    return finish(c, { aniso: 8 });
  });
}

export function cloudTexture(seed = 0) {
  return memo(`cloud:${seed}`, () => {
    const W = 256, H = 128;
    const c = canvas(W, H);
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) {
      const x = 40 + Math.random() * (W - 80);
      const y = 52 + Math.random() * 40;
      const r = 20 + Math.random() * 34;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.85)');
      grd.addColorStop(0.6, 'rgba(255,255,255,0.35)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return finish(c);
  });
}

export function glowTexture() {
  return memo('glow', () => {
    const S = 128;
    const c = canvas(S, S);
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,250,225,1)');
    grd.addColorStop(0.25, 'rgba(255,240,190,0.75)');
    grd.addColorStop(1, 'rgba(255,235,170,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    return finish(c, { srgb: false });
  });
}

export function screenTexture(title, sub) {
  return memo(`screen:${title}:${sub}`, () => {
    const W = 512, H = 288;
    const c = canvas(W, H);
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#0b1a2a');
    grd.addColorStop(1, '#050b12');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 4) {
      g.fillStyle = 'rgba(255,255,255,0.025)';
      g.fillRect(0, y, W, 1);
    }
    g.fillStyle = '#55ec97';
    g.font = 'bold 58px Arial, Helvetica, sans-serif';
    g.textAlign = 'center';
    g.fillText(title, W / 2, 120);
    g.fillStyle = '#ffffff';
    g.font = 'bold 30px Arial, Helvetica, sans-serif';
    g.fillText(sub, W / 2, 176);
    g.fillStyle = 'rgba(85,236,151,0.85)';
    g.fillRect(70, 210, W - 140, 6);
    return finish(c);
  });
}

export function bannerTexture(text, bg, fg) {
  return memo(`banner:${text}:${bg}:${fg}`, () => {
    const W = 512, H = 128;
    const c = canvas(W, H);
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(0, 0, W, 8);
    g.fillStyle = fg;
    g.font = 'bold 62px Arial, Helvetica, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, W / 2, H / 2 + 4);
    return finish(c);
  });
}
