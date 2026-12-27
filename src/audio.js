// Tiny WebAudio synth — no asset downloads, everything generated.
export class SFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.crowdGain = null;
    this.noiseBuffer = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.buildNoise();
    this.startCrowd();
  }

  buildNoise() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    this.noiseBuffer = buf;
  }

  startCrowd() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 0.5;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1600;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0.045;
    src.connect(bp);
    bp.connect(lp);
    lp.connect(this.crowdGain);
    this.crowdGain.connect(this.master);
    src.start();
  }

  roar(amount = 1) {
    if (!this.ctx || this.muted || !this.crowdGain) return;
    const t = this.ctx.currentTime;
    const g = this.crowdGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.045 + 0.2 * amount, t + 0.08);
    g.linearRampToValueAtTime(0.045, t + 1.9);
  }

  env(node, t0, a, d, peak = 1) {
    node.gain.setValueAtTime(0.0001, t0);
    node.gain.exponentialRampToValueAtTime(peak, t0 + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  tone(freq, dur, type = 'sine', vol = 0.2, slide = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    this.env(g, t, 0.008, dur, vol);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.06);
  }

  noise(dur, freq, vol = 0.2, type = 'bandpass') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = 0.9;
    const g = this.ctx.createGain();
    this.env(g, t, 0.005, dur, vol);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  whistle(kind = 'short') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const dur = kind === 'long' ? 0.55 : 0.22;
    for (const f of [2140, 2270]) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * 0.985, t + dur);
      // trill
      const lfo = this.ctx.createOscillator();
      const lg = this.ctx.createGain();
      lfo.frequency.value = 34;
      lg.gain.value = 30;
      lfo.connect(lg);
      lg.connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
      this.env(g, t, 0.01, dur, 0.09);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    this.noise(dur, 3000, 0.04, 'highpass');
  }

  touch() {
    this.tone(150, 0.1, 'sine', 0.16, -70);
    this.noise(0.07, 900, 0.14);
  }

  pass() {
    this.noise(0.18, 1500, 0.09, 'bandpass');
  }

  catch() {
    this.noise(0.05, 2400, 0.07, 'highpass');
    this.tone(320, 0.05, 'triangle', 0.06, -80);
  }

  try() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.34, 'triangle', 0.13), i * 85);
    });
    this.roar(1);
  }

  bad() {
    this.tone(190, 0.18, 'sawtooth', 0.07, -60);
  }

  ui() {
    this.tone(760, 0.05, 'triangle', 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }
}
