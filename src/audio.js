// Tiny synthesized sound effects (WebAudio). No audio files.

const SMASH_SCALE = [0, 2, 4, 7, 9, 12, 14, 16];

export class Sfx {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.lastThud = 0;
    this.lastSmash = 0;
    this.streak = 0;
  }

  // Browsers only allow audio after a user gesture; call this from one.
  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  ready() {
    return this.enabled && this.ctx && this.ctx.state === 'running';
  }

  tone({ freq, to = freq, dur = 0.12, type = 'sine', gain = 0.2, delay = 0 }) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noiseBuffer() {
    if (!this.noise) {
      const length = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  // A band of noise that sweeps from one pitch to another.
  hiss({ from, to, dur, gain, q = 1.2, delay = 0, type = 'bandpass' }) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.01, dur * 0.2));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(amp).connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.03);
  }

  // The ball lets go of the hook.
  drop() {
    this.hiss({ from: 1800, to: 500, dur: 0.35, gain: 0.1, q: 0.7 });
    this.tone({ freq: 520, to: 260, dur: 0.18, type: 'triangle', gain: 0.08 });
  }

  // Something heavy lands; strength is the speed change of the ball.
  thud(strength = 6) {
    if (!this.ready() || this.ctx.currentTime - this.lastThud < 0.08) return;
    this.lastThud = this.ctx.currentTime;
    const k = Math.min(1, strength / 14);
    this.tone({ freq: 140, to: 55, dur: 0.22, type: 'sine', gain: 0.18 + k * 0.2 });
    this.hiss({ from: 700, to: 180, dur: 0.16, gain: 0.08 + k * 0.12, q: 0.8, type: 'lowpass' });
  }

  // A vase or a jar shatters. Breaks in quick succession climb a scale.
  smash(glass = false) {
    if (!this.ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSmash < 0.03) return;
    this.streak = now - this.lastSmash < 1.2 ? this.streak + 1 : 0;
    this.lastSmash = now;
    this.hiss({ from: glass ? 6000 : 3800, to: glass ? 2500 : 1200, dur: 0.28, gain: 0.26, q: 0.6, type: 'highpass' });
    this.hiss({ from: 900, to: 300, dur: 0.12, gain: 0.14, q: 1 });
    const base = (glass ? 1568 : 1046.5) * 2 ** (SMASH_SCALE[Math.min(this.streak, SMASH_SCALE.length - 1)] / 12);
    for (let i = 0; i < 4; i++) {
      const f = base * (1 + Math.random() * 0.6);
      this.tone({ freq: f, to: f * 0.97, dur: 0.07 + Math.random() * 0.08, type: 'sine', gain: 0.06, delay: 0.02 + i * 0.035 + Math.random() * 0.02 });
    }
  }

  // A new ball is hooked on.
  reload() {
    [0, 0.06, 0.12].forEach((delay, i) => this.tone({ freq: 380 + i * 70, dur: 0.035, type: 'square', gain: 0.035, delay }));
    this.tone({ freq: 660, to: 990, dur: 0.1, type: 'triangle', gain: 0.1, delay: 0.2 });
  }

  // Only one ball is left.
  warn() {
    this.tone({ freq: 880, to: 660, dur: 0.14, type: 'triangle', gain: 0.16 });
  }

  click() {
    this.tone({ freq: 660, to: 880, dur: 0.07, type: 'triangle', gain: 0.18 });
  }

  win() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
      this.tone({ freq, dur: 0.28, type: 'triangle', gain: 0.24, delay: i * 0.09 });
    });
  }

  lose() {
    [392, 330, 262, 196].forEach((freq, i) => {
      this.tone({ freq, to: freq * 0.94, dur: 0.3, type: 'sine', gain: 0.24, delay: i * 0.14 });
    });
  }
}
