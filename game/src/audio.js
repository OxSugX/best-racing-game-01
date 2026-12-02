// Velocity Rush — synthesised sound.
//
// No audio files: every sound is built with WebAudio at run time. The engine
// is a sawtooth through a low-pass filter whose pitch follows speed, skids
// are looped noise through a band-pass, and the countdown, lap and finish
// cues are plain oscillator beeps. Audio starts on the first user gesture.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.skidSource = null;
    this.skidGain = null;
    this.muted = false;
    this.enabled = false;
  }

  /** Call from a user gesture (click / keydown). Safe to call repeatedly. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);

      // Engine: sawtooth -> low-pass -> gain. Pitch follows speed.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 420;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc.start();

      // Skid: looped white noise -> band-pass -> gain.
      const len = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.skidSource = this.ctx.createBufferSource();
      this.skidSource.buffer = buffer;
      this.skidSource.loop = true;
      const skidFilter = this.ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 900;
      skidFilter.Q.value = 0.8;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSource.connect(skidFilter);
      skidFilter.connect(this.skidGain);
      this.skidGain.connect(this.master);
      this.skidSource.start();

      this.enabled = true;
    } catch {
      this.enabled = false;
    }
  }

  /** Continuous engine + skid levels, called every frame. */
  update(speedRatio, drifting, racing) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const engineLevel = racing ? 0.05 + speedRatio * 0.075 : 0;
    this.engineGain.gain.setTargetAtTime(this.muted ? 0 : engineLevel, t, 0.08);
    this.engineOsc.frequency.setTargetAtTime(52 + speedRatio * 165, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(380 + speedRatio * 900, t, 0.1);
    const skidLevel = drifting && racing ? 0.06 : 0;
    this.skidGain.gain.setTargetAtTime(this.muted ? 0 : skidLevel, t, 0.06);
  }

  /** A short beep: the countdown lights and the lap chime use it. */
  beep(freq, duration = 0.12, when = 0) {
    if (!this.enabled || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  countdownBeep(final) {
    this.beep(final ? 880 : 440, final ? 0.35 : 0.14);
  }

  lapChime() {
    this.beep(660, 0.1, 0);
    this.beep(880, 0.14, 0.1);
  }

  finishFanfare() {
    this.beep(523, 0.14, 0);
    this.beep(659, 0.14, 0.14);
    this.beep(784, 0.14, 0.28);
    this.beep(1046, 0.4, 0.42);
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
