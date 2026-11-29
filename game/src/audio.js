// audio.js — every sound in TumbleYard is synthesised live with WebAudio:
// no audio files, nothing to load. Thuds for impacts, a pop for placing a
// part, a boom for the bomb, a little chime when a challenge lands.
//
// Browsers refuse to start an AudioContext before a user gesture, so the
// context is created lazily on the first pointer press (see unlock()).

export class SoundBox {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.lastThud = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  // A short filtered noise burst: the workhorse for thuds and booms.
  noiseBurst(duration, freq, gain, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const len = Math.max(1, (duration * this.ctx.sampleRate) | 0);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
  }

  tone(freqA, freqB, duration, gain, type = 'sine', when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqA, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqB), t + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  // Impact thud, scaled by how hard the hit was. Rate-limited: a collapse
  // makes dozens of contacts a frame and should rumble, not machine-gun.
  thud(speed) {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this.lastThud < 45) return;
    this.lastThud = now;
    const s = Math.min(1, speed / 700);
    this.noiseBurst(0.09 + s * 0.08, 300 + s * 500, 0.12 + s * 0.3);
    this.tone(120 - s * 40, 55, 0.1, 0.1 + s * 0.16, 'triangle');
  }

  pop() {
    this.tone(420, 760, 0.07, 0.12, 'square');
  }

  click() {
    this.tone(660, 660, 0.03, 0.06, 'square');
  }

  boom() {
    this.noiseBurst(0.55, 220, 0.7);
    this.tone(90, 32, 0.5, 0.5, 'sine');
    this.noiseBurst(0.2, 900, 0.2, 0.02);
  }

  chime() {
    this.tone(660, 660, 0.12, 0.14, 'sine');
    this.tone(880, 880, 0.14, 0.14, 'sine', 0.09);
    this.tone(1320, 1320, 0.22, 0.12, 'sine', 0.18);
  }

  denied() {
    this.tone(160, 110, 0.12, 0.1, 'sawtooth');
  }
}
