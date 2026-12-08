// Animated night-match stadium crowd, winter snow flecks, goal confetti, net ripple, shake, and banners.

import { CANVAS_W, CANVAS_H, PITCH } from './pitch.js';

const NEUTRAL = ['#e2e8f0', '#cbd5e1', '#facc15', '#34d399', '#fb923c', '#f472b6'];
const SKINS = ['#f5d0b5', '#e6b895', '#d49a6a', '#a66d3e', '#6f4222'];
const CONFETTI = ['#ef4444', '#38bdf8', '#facc15', '#22c55e', '#ffffff', '#f97316', '#ec4899'];

function makeRng(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class CrowdAndFX {
  constructor() {
    this.fans = [];
    this.snow = [];
    this.particles = [];
    this.confetti = [];
    this.rings = [];
    this.excitement = 0.18;
    this.celebrationTimer = 0;
    this.celebrationTeam = null;
    this.celebrationColor = '#ef4444';
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.netRipple = { left: 0, right: 0 };
    this.banner = null;
    this._seedFans('#dc2626', '#2563eb');
    this._seedSnow();
  }

  setClubColors(redColor, blueColor) { this._seedFans(redColor, blueColor); }

  _seedFans(redColor, blueColor) {
    this.fans.length = 0;
    const redS = [redColor, '#ffffff', '#fca5a5', '#fde047'];
    const blueS = [blueColor, '#ffffff', '#93c5fd', '#38bdf8'];
    const rand = makeRng(1337);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const pickShirt = (x) => {
      const r = rand();
      if (x < CANVAS_W * 0.45) return pick(r < 0.74 ? redS : NEUTRAL);
      if (x > CANVAS_W * 0.55) return pick(r < 0.74 ? blueS : NEUTRAL);
      return pick(r < 0.38 ? redS : r < 0.76 ? blueS : NEUTRAL);
    };
    const addFan = (x, y, side) => {
      this.fans.push({
        x: x + (rand() - 0.5) * 5, y: y + (rand() - 0.5) * 4, side,
        shirt: pickShirt(x), skin: pick(SKINS), phase: rand() * Math.PI * 2,
        speed: 4.5 + rand() * 3.5, hasScarf: rand() < 0.32,
        scarfColor: x < CANVAS_W * 0.5 ? redColor : blueColor,
      });
    };
    for (let r = 0; r < 4; r++) for (let x = 24; x <= CANVAS_W - 24; x += 21) addFan(x, 20 + r * 21, 'top');
    for (let r = 0; r < 3; r++) for (let x = 24; x <= CANVAS_W - 24; x += 21) addFan(x, PITCH.apronBottom + 22 + r * 22, 'bottom');
    for (let c = 0; c < 4; c++) for (let y = PITCH.apronTop + 14; y <= PITCH.apronBottom - 14; y += 22) addFan(22 + c * 22, y, 'left');
    for (let c = 0; c < 4; c++) for (let y = PITCH.apronTop + 14; y <= PITCH.apronBottom - 14; y += 22) addFan(PITCH.apronRight + 24 + c * 22, y, 'right');
  }

  _seedSnow() {
    this.snow.length = 0;
    const rand = makeRng(4242);
    for (let i = 0; i < 48; i++) {
      this.snow.push({ x: rand() * CANVAS_W, y: rand() * CANVAS_H, r: 1.1 + rand() * 1.7, vx: -10 - rand() * 18, vy: 16 + rand() * 24, alpha: 0.16 + rand() * 0.28 });
    }
  }

  triggerGoal(team, clubName = null, badgeColor = null, bannerTitle = 'GOAL!') {
    this.celebrationTimer = 2.6;
    this.celebrationTeam = team;
    this.celebrationColor = badgeColor || (team === 'red' ? '#ef4444' : '#3b82f6');
    this.excitement = 1.0;
    this.triggerShake(0.55, 11);
    this.netRipple[team === 'red' ? 'right' : 'left'] = 1.0;
    const label = clubName || (team === 'red' ? 'REDCREST FC' : 'GLACIER UTD');
    this.showBanner(bannerTitle, `${label} SCORES!`, this.celebrationColor, 2.4);

    const goalX = team === 'red' ? PITCH.right + 12 : PITCH.left - 12;
    for (let i = 0; i < 160; i++) {
      const fromGoal = i < 95;
      const sx = fromGoal ? goalX + (Math.random() - 0.5) * 45 : 120 + Math.random() * (CANVAS_W - 240);
      const sy = fromGoal ? PITCH.cy + (Math.random() - 0.5) * 210 : (i % 2 === 0 ? 96 : PITCH.apronBottom + 12);
      const angle = fromGoal
        ? (team === 'red' ? Math.PI : 0) + (Math.random() - 0.5) * 1.55
        : (sy < 200 ? Math.PI * 0.5 : -Math.PI * 0.5) + (Math.random() - 0.5) * 1.2;
      const spd = 130 + Math.random() * 310;
      this.confetti.push({
        x: sx, y: sy, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd - 35,
        size: 6 + Math.random() * 6.5, rot: Math.random() * Math.PI * 2, rotV: (Math.random() - 0.5) * 12,
        color: CONFETTI[i % CONFETTI.length], life: 1.8 + Math.random() * 1.2, maxLife: 2.8,
      });
    }
  }

  triggerShake(dur, intensity) {
    this.shakeTime = Math.max(this.shakeTime, dur);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  showBanner(title, subtitle, color, dur = 1.4) {
    this.banner = { title, subtitle, color, timer: dur, maxTimer: dur };
  }

  spawnKickBurst(x, y, power = 0.7, color = '#fde047') {
    this.rings.push({ x, y, radius: 8, maxRadius: 24 + power * 28, alpha: 0.8, color });
    const count = Math.floor(4 + power * 6);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 45 + Math.random() * 115 * power;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 2 + Math.random() * 2.5, color: '#e2e8f0', life: 0.25 + Math.random() * 0.2, maxLife: 0.45 });
    }
  }

  spawnTurfDust(x, y) {
    this.particles.push({ x, y, vx: (Math.random() - 0.5) * 28, vy: (Math.random() - 0.5) * 28, r: 2.2 + Math.random() * 2.2, color: '#bae6fd', life: 0.26, maxLife: 0.26 });
  }

  update(dt, ball, phase) {
    let target = 0.18;
    if (phase === 'goal') target = 1.0;
    else if (phase === 'penalty') target = 0.72;
    else if (phase === 'playing' || phase === 'setpiece') {
      const nearL = Math.max(0, 1 - Math.hypot(ball.x - PITCH.left, ball.y - PITCH.cy) / 280);
      const nearR = Math.max(0, 1 - Math.hypot(ball.x - PITCH.right, ball.y - PITCH.cy) / 280);
      target = 0.18 + Math.max(nearL, nearR) * 0.62 + (ball.isShot ? 0.28 : 0);
    }
    this.excitement += (Math.min(1, target) - this.excitement) * Math.min(1, dt * 4.5);
    if (this.celebrationTimer > 0) this.celebrationTimer = Math.max(0, this.celebrationTimer - dt);
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }
    this.netRipple.left = Math.max(0, this.netRipple.left - dt * 0.75);
    this.netRipple.right = Math.max(0, this.netRipple.right - dt * 0.75);
    if (this.banner && (this.banner.timer -= dt) <= 0) this.banner = null;

    for (const f of this.snow) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.x < 0) f.x += CANVAS_W;
      if (f.y > CANVAS_H) { f.y -= CANVAS_H; f.x = (f.x + 173) % CANVAS_W; }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92;
      if ((p.life -= dt) <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.x += c.vx * dt; c.y += c.vy * dt;
      c.vx *= Math.exp(-1.2 * dt); c.vy = c.vy * Math.exp(-0.9 * dt) + 52 * dt;
      c.rot += c.rotV * dt;
      if ((c.life -= dt) <= 0) this.confetti.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.radius += (r.maxRadius - r.radius) * Math.min(1, dt * 11);
      if ((r.alpha -= dt * 2.4) <= 0) this.rings.splice(i, 1);
    }
  }

  getShakeOffset() {
    if (this.shakeTime <= 0 || this.shakeIntensity <= 0) return { x: 0, y: 0 };
    const m = this.shakeIntensity * Math.min(1, this.shakeTime * 2.5);
    return { x: (Math.random() - 0.5) * 2 * m, y: (Math.random() - 0.5) * 2 * m };
  }
}
