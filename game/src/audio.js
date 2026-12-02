// audio.js — all sound is synthesised live with WebAudio: no audio files,
// no network, nothing to load. Engine hum follows speed, skids hiss,
// the countdown beeps, and the finish plays a short fanfare.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidSource = null;
    this.skidGain = null;
    this.enabled = true;
    this.lastBeep = 0;
  }

  // Must be called from a user gesture at least once.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      // Engine: two detuned saws through a lowpass, pitch follows speed.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const sub = this.ctx.createOscillator();
      sub.type = 'square';
      sub.frequency.value = 28;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.5;
      this.engineOsc.connect(filter);
      sub.connect(subGain);
      subGain.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
      sub.start();
      this.engineSub = sub;
      // Skid: looped white noise through a bandpass.
      const len = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.skidSource = this.ctx.createBufferSource();
      this.skidSource.buffer = buffer;
      this.skidSource.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1100;
      band.Q.value = 0.8;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSource.connect(band);
      band.connect(this.skidGain);
      this.skidGain.connect(this.ctx.destination);
      this.skidSource.start();
    } catch (e) {
      this.ctx = null;
    }
  }

  // Called every frame while racing.
  update(speedNorm, skidding, scraping, racing) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const target = racing ? 0.05 + speedNorm * 0.075 : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    const freq = 52 + speedNorm * 165;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.06);
    this.skidGain.gain.setTargetAtTime(skidding ? 0.06 : scraping ? 0.035 : 0, t, 0.05);
  }

  beep(freq, duration, when = 0) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  countdownBeep(light) {
    this.beep(light === 0 ? 880 : 440, 0.16);
  }

  finishFanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.22, i * 0.13));
  }
}
