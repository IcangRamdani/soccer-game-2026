// Synthesized WebAudio engine: whistles, kicks, post clangs, saves, and crowd atmosphere.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.crowdFilter = null;
    this.muted = false;
    this.initialized = false;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      this.master.connect(this.ctx.destination);
      this._startCrowdBed();
      this.initialized = true;
    } catch {
      this.initialized = false;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime, 0.03);
    return this.muted;
  }

  _startCrowdBed() {
    if (!this.ctx || !this.master) return;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
      data[i] = last * 2.8;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.7;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.055;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    this.crowdFilter = filter;
    this.crowdGain = gain;
  }

  setCrowdExcitement(level) {
    if (!this.ctx || !this.crowdGain || !this.crowdFilter) return;
    const c = Math.max(0, Math.min(1, level));
    const t = this.ctx.currentTime;
    this.crowdGain.gain.setTargetAtTime(0.05 + c * 0.22, t, 0.14);
    this.crowdFilter.frequency.setTargetAtTime(580 + c * 950, t, 0.14);
  }

  playKick(power = 0.7) {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 + power * 70, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    gain.gain.setValueAtTime(0.32 * (0.55 + power * 0.65), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.13);
    this._noiseBurst(0.045, 1100 + power * 900, 0.16 * power);
  }

  playPass() { this.playKick(0.38); }

  playSave() {
    if (!this.ctx || !this.master || this.muted) return;
    this._noiseBurst(0.09, 850, 0.24);
    this.playKick(0.45);
  }

  playPostClang() {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    [510, 1280, 1940].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18 / (i + 1), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  playWhistle(kind = 'short') {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    if (kind === 'fulltime') {
      this._whistleBlast(t, 0.18, 2820);
      this._whistleBlast(t + 0.25, 0.18, 2860);
      this._whistleBlast(t + 0.50, 0.62, 2790);
    } else {
      this._whistleBlast(t, kind === 'goal' ? 0.36 : 0.24, kind === 'goal' ? 2900 : 2840);
    }
  }

  _whistleBlast(start, dur, baseFreq) {
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoG = this.ctx.createGain();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, start);
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(34, start);
    lfoG.gain.setValueAtTime(115, start);
    lfo.connect(lfoG);
    lfoG.connect(osc.frequency);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.19, start + 0.025);
    gain.gain.setValueAtTime(0.18, start + dur - 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    lfo.start(start);
    osc.stop(start + dur + 0.02);
    lfo.stop(start + dur + 0.02);
  }

  playGoalCheer() {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    this.playWhistle('goal');
    for (const freq of [261.6, 329.6, 392.0, 523.2]) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t + 0.06);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1200, t + 0.06);
      gain.gain.setValueAtTime(0.001, t + 0.06);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start(t + 0.06);
      osc.stop(t + 1.2);
    }
    this._noiseBurst(1.4, 1050, 0.22);
  }

  _noiseBurst(dur, freq, vol) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = 0.8;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }
}
