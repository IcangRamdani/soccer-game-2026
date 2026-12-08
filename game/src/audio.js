// Synthesized WebAudio engine: whistles, kicks, post clangs, saves, and crowd atmosphere.

export class SoundEngine {
  constructor() {
    this.ctx = this.master = this.crowdGain = this.crowdFilter = null;
    this.muted = this.initialized = false;
  }
  unlock() {
    if (this.initialized) { if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC(); this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7; this.master.connect(this.ctx.destination);
      this._startCrowdBed(); this.initialized = true;
    } catch { this.initialized = false; }
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime, 0.03);
    return this.muted;
  }
  _startCrowdBed() {
    if (!this.ctx || !this.master) return;
    const len = this.ctx.sampleRate * 2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0, last = 0; i < len; i++) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; d[i] = last * 2.8; }
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 0.7;
    const g = this.ctx.createGain(); g.gain.value = 0.055;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    this.crowdFilter = f; this.crowdGain = g;
  }
  setCrowdExcitement(level) {
    if (!this.ctx || !this.crowdGain || !this.crowdFilter) return;
    const c = Math.max(0, Math.min(1, level)), t = this.ctx.currentTime;
    this.crowdGain.gain.setTargetAtTime(0.05 + c * 0.22, t, 0.14);
    this.crowdFilter.frequency.setTargetAtTime(580 + c * 950, t, 0.14);
  }
  playKick(power = 0.7) {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(145 + power * 70, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(0.32 * (0.55 + power * 0.65), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.13);
    this._noiseBurst(0.045, 1100 + power * 900, 0.16 * power);
  }
  playPass() { this.playKick(0.38); }
  playSave() { if (!this.ctx || !this.master || this.muted) return; this._noiseBurst(0.09, 850, 0.24); this.playKick(0.45); }
  playPostClang() {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    [510, 1280, 1940].forEach((freq, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = i === 0 ? 'triangle' : 'sine'; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18 / (i + 1), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.36);
    });
  }
  playWhistle(kind = 'short') {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    if (kind === 'fulltime') { this._whistleBlast(t, 0.18, 2820); this._whistleBlast(t + 0.25, 0.18, 2860); this._whistleBlast(t + 0.5, 0.62, 2790); }
    else this._whistleBlast(t, kind === 'goal' ? 0.36 : 0.24, kind === 'goal' ? 2900 : 2840);
  }
  _whistleBlast(start, dur, baseFreq) {
    const o = this.ctx.createOscillator(), lfo = this.ctx.createOscillator(), lg = this.ctx.createGain(), g = this.ctx.createGain();
    o.type = lfo.type = 'sine'; o.frequency.setValueAtTime(baseFreq, start); lfo.frequency.setValueAtTime(34, start); lg.gain.setValueAtTime(115, start);
    lfo.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0.001, start); g.gain.linearRampToValueAtTime(0.19, start + 0.025);
    g.gain.setValueAtTime(0.18, start + dur - 0.04); g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    o.connect(g); g.connect(this.master); o.start(start); lfo.start(start); o.stop(start + dur + 0.02); lfo.stop(start + dur + 0.02);
  }
  playGoalCheer() {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime; this.playWhistle('goal');
    for (const freq of [261.6, 329.6, 392.0, 523.2]) {
      const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(freq, t + 0.06); f.type = 'lowpass'; f.frequency.setValueAtTime(1200, t + 0.06);
      g.gain.setValueAtTime(0.001, t + 0.06); g.gain.linearRampToValueAtTime(0.055, t + 0.16); g.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
      o.connect(f); f.connect(g); g.connect(this.master); o.start(t + 0.06); o.stop(t + 1.2);
    }
    this._noiseBurst(1.4, 1050, 0.22);
  }
  _noiseBurst(dur, freq, vol) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime, len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = 0.8;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + dur + 0.02);
  }
}
