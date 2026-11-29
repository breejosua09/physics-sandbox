// Sound, synthesised live with WebAudio — no audio files, no network. A thud is a short
// filtered noise burst plus a low sine drop; a pop is a quick sine blip; a boom is a longer
// noise burst with a deep sweep. The context is created on the first user gesture, so the
// game never tries to play sound before the player has touched it.
export function createAudio() {
  let context = null;
  let master = null;
  let enabled = true;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.35;
      master.connect(context.destination);
    } catch {
      return false;
    }
    return true;
  }

  function resume() {
    if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
  }

  function noiseBuffer(duration) {
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * duration), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function thud(strength) {
    if (!enabled || !ensure() || context.state !== 'running') return;
    const t = context.currentTime;
    const volume = Math.min(1, 0.15 + strength / 900);
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer(0.12);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320 + strength * 0.4;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    noise.connect(filter).connect(gain).connect(master);
    noise.start(t);
    noise.stop(t + 0.13);
    const sine = context.createOscillator();
    sine.type = 'sine';
    sine.frequency.setValueAtTime(140, t);
    sine.frequency.exponentialRampToValueAtTime(55, t + 0.1);
    const sineGain = context.createGain();
    sineGain.gain.setValueAtTime(volume * 0.7, t);
    sineGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    sine.connect(sineGain).connect(master);
    sine.start(t);
    sine.stop(t + 0.12);
  }

  function pop() {
    if (!enabled || !ensure() || context.state !== 'running') return;
    const t = context.currentTime;
    const sine = context.createOscillator();
    sine.type = 'sine';
    sine.frequency.setValueAtTime(520, t);
    sine.frequency.exponentialRampToValueAtTime(880, t + 0.07);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    sine.connect(gain).connect(master);
    sine.start(t);
    sine.stop(t + 0.1);
  }

  function boom() {
    if (!enabled || !ensure() || context.state !== 'running') return;
    const t = context.currentTime;
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer(0.6);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(90, t + 0.55);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.9, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    noise.connect(filter).connect(gain).connect(master);
    noise.start(t);
    noise.stop(t + 0.62);
    const sine = context.createOscillator();
    sine.type = 'sine';
    sine.frequency.setValueAtTime(110, t);
    sine.frequency.exponentialRampToValueAtTime(32, t + 0.5);
    const sineGain = context.createGain();
    sineGain.gain.setValueAtTime(0.8, t);
    sineGain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    sine.connect(sineGain).connect(master);
    sine.start(t);
    sine.stop(t + 0.56);
  }

  function chime() {
    if (!enabled || !ensure() || context.state !== 'running') return;
    const t = context.currentTime;
    [660, 880, 1320].forEach((freq, i) => {
      const sine = context.createOscillator();
      sine.type = 'sine';
      sine.frequency.value = freq;
      const gain = context.createGain();
      const start = t + i * 0.09;
      gain.gain.setValueAtTime(0.22, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      sine.connect(gain).connect(master);
      sine.start(start);
      sine.stop(start + 0.32);
    });
  }

  function setEnabled(value) {
    enabled = value;
  }

  return { resume, thud, pop, boom, chime, setEnabled, get enabled() { return enabled; } };
}
