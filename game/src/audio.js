// audio.js — synthesized sound, no files: a puttering engine whose pitch
// follows the throttle, wind rush that grows with speed, and soft chimes
// for rings, the crate and the landing. Starts on the first input, as
// browsers require.

export class CourierAudio {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.muted = false;
  }

  // Create the graph once, from a user gesture.
  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    // Engine: sawtooth through a low-pass, plus a sub-octave thump.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 58;
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.value = 29;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.6;
    this.engineOsc.connect(filter);
    sub.connect(subGain).connect(filter);
    filter.connect(this.engineGain).connect(ctx.destination);
    this.engineOsc.start();
    sub.start();
    this.subOsc = sub;

    // Wind: looped filtered noise.
    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 780;
    band.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(band).connect(this.windGain).connect(ctx.destination);
    noise.start();
  }

  // Called every frame with the flight state.
  update(plane) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 44 + plane.throttle * 88;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.subOsc.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.028 + plane.throttle * 0.075, t, 0.1);
    const rush = Math.max(0, (plane.speed - 30) / 70) * 0.085;
    this.windGain.gain.setTargetAtTime(rush, t, 0.15);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(this.muted ? 0 : 0.05, t, 0.05);
      this.windGain.gain.setTargetAtTime(0, t, 0.05);
    }
    return this.muted;
  }

  // A short two-note chime; centre hits ring higher.
  chime(high = false) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const notes = high ? [880, 1318] : [659, 988];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.16, t + i * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.11 + 0.55);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.11);
      osc.stop(t + i * 0.11 + 0.6);
    });
  }

  // Stall horn: a blunt buzz, impossible to ignore.
  stallHorn() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 392;
    gain.gain.setValueAtTime(0.05, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.42);
  }

  // A soft thud for ground contact.
  thud(hard = false) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hard ? 90 : 120, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.28);
    gain.gain.setValueAtTime(hard ? 0.32 : 0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.36);
  }
}
