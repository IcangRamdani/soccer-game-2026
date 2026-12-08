// Animated night-match stadium crowd, winter snow flecks, goal confetti bursts, net ripple, shake, and banners.

import { CANVAS_W, CANVAS_H, PITCH } from './pitch.js';

const NEUTRAL_SHIRTS = ['#e2e8f0', '#cbd5e1', '#facc15', '#34d399', '#fb923c', '#f472b6'];
const SKIN_TONES = ['#f5d0b5', '#e6b895', '#d49a6a', '#a66d3e', '#6f4222'];
const CONFETTI_COLORS = ['#ef4444', '#38bdf8', '#facc15', '#22c55e', '#ffffff', '#f97316', '#ec4899'];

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

  setClubColors(redColor, blueColor) {
    this._seedFans(redColor, blueColor);
  }

  _seedFans(redColor, blueColor) {
    this.fans.length = 0;
    const redShirts = [redColor, '#ffffff', '#fca5a5', '#fde047'];
    const blueShirts = [blueColor, '#ffffff', '#93c5fd', '#38bdf8'];

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const pickShirt = (x) => {
      const r = rand();
      if (x < CANVAS_W * 0.45) {
        return r < 0.74
          ? redShirts[Math.floor(rand() * redShirts.length)]
          : NEUTRAL_SHIRTS[Math.floor(rand() * NEUTRAL_SHIRTS.length)];
      }
      if (x > CANVAS_W * 0.55) {
        return r < 0.74
          ? blueShirts[Math.floor(rand() * blueShirts.length)]
          : NEUTRAL_SHIRTS[Math.floor(rand() * NEUTRAL_SHIRTS.length)];
      }
      const pool = r < 0.38 ? redShirts : r < 0.76 ? blueShirts : NEUTRAL_SHIRTS;
      return pool[Math.floor(rand() * pool.length)];
    };

    const addFan = (x, y, side) => {
      this.fans.push({
        x: x + (rand() - 0.5) * 5,
        y: y + (rand() - 0.5) * 4,
        side,
        shirt: pickShirt(x),
        skin: SKIN_TONES[Math.floor(rand() * SKIN_TONES.length)],
        phase: rand() * Math.PI * 2,
        speed: 4.5 + rand() * 3.5,
        hasScarf: rand() < 0.32,
        scarfColor: x < CANVAS_W * 0.5 ? redColor : blueColor,
      });
    };

    for (let row = 0; row < 4; row++) {
      const y = 20 + row * 21;
      for (let x = 24; x <= CANVAS_W - 24; x += 21) {
        addFan(x, y, 'top');
      }
    }
    for (let row = 0; row < 3; row++) {
      const y = PITCH.apronBottom + 22 + row * 22;
      for (let x = 24; x <= CANVAS_W - 24; x += 21) {
        addFan(x, y, 'bottom');
      }
    }
    for (let col = 0; col < 4; col++) {
      const x = 22 + col * 22;
      for (let y = PITCH.apronTop + 14; y <= PITCH.apronBottom - 14; y += 22) {
        addFan(x, y, 'left');
      }
    }
    for (let col = 0; col < 4; col++) {
      const x = PITCH.apronRight + 24 + col * 22;
      for (let y = PITCH.apronTop + 14; y <= PITCH.apronBottom - 14; y += 22) {
        addFan(x, y, 'right');
      }
    }
  }

  _seedSnow() {
    this.snow.length = 0;
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 48; i++) {
      this.snow.push({
        x: rand() * CANVAS_W,
        y: rand() * CANVAS_H,
        r: 1.1 + rand() * 1.7,
        vx: -10 - rand() * 18,
        vy: 16 + rand() * 24,
        alpha: 0.16 + rand() * 0.28,
      });
    }
  }

  triggerGoal(scoringTeam, clubName = null, badgeColor = null) {
    this.celebrationTimer = 2.6;
    this.celebrationTeam = scoringTeam;
    this.celebrationColor = badgeColor || (scoringTeam === 'red' ? '#ef4444' : '#3b82f6');
    this.excitement = 1.0;
    this.triggerShake(0.55, 11);

    const netSide = scoringTeam === 'red' ? 'right' : 'left';
    this.netRipple[netSide] = 1.0;

    const label = clubName || (scoringTeam === 'red' ? 'REDCREST FC' : 'GLACIER UTD');
    this.showBanner('GOAL!', `${label} SCORES!`, this.celebrationColor, 2.4);

    const goalX = scoringTeam === 'red' ? PITCH.right + 12 : PITCH.left - 12;
    for (let i = 0; i < 160; i++) {
      const fromGoal = i < 95;
      const sx = fromGoal ? goalX + (Math.random() - 0.5) * 45 : 120 + Math.random() * (CANVAS_W - 240);
      const sy = fromGoal ? PITCH.cy + (Math.random() - 0.5) * 210 : (i % 2 === 0 ? 96 : PITCH.apronBottom + 12);
      const angle = fromGoal
        ? (scoringTeam === 'red' ? Math.PI : 0) + (Math.random() - 0.5) * 1.55
        : (sy < 200 ? Math.PI * 0.5 : -Math.PI * 0.5) + (Math.random() - 0.5) * 1.2;
      const spd = 130 + Math.random() * 310;
      this.confetti.push({
        x: sx,
        y: sy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 35,
        size: 6 + Math.random() * 6.5,
        rot: Math.random() * Math.PI * 2,
        rotV: (Math.random() - 0.5) * 12,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        life: 1.8 + Math.random() * 1.2,
        maxLife: 2.8,
      });
    }
  }

  triggerShake(duration, intensity) {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  showBanner(title, subtitle, color, duration = 1.4) {
    this.banner = { title, subtitle, color, timer: duration, maxTimer: duration };
  }

  spawnKickBurst(x, y, power = 0.7, color = '#fde047') {
    this.rings.push({
      x,
      y,
      radius: 8,
      maxRadius: 24 + power * 28,
      alpha: 0.8,
      color,
    });
    const count = Math.floor(4 + power * 6);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 45 + Math.random() * 115 * power;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        r: 2 + Math.random() * 2.5,
        color: '#e2e8f0',
        life: 0.25 + Math.random() * 0.2,
        maxLife: 0.45,
      });
    }
  }

  spawnTurfDust(x, y) {
    this.particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 28,
      vy: (Math.random() - 0.5) * 28,
      r: 2.2 + Math.random() * 2.2,
      color: '#bae6fd',
      life: 0.26,
      maxLife: 0.26,
    });
  }

  update(dt, ball, phase) {
    let targetExcitement = 0.18;
    if (phase === 'goal') {
      targetExcitement = 1.0;
    } else if (phase === 'penalty') {
      targetExcitement = 0.72;
    } else if (phase === 'playing' || phase === 'setpiece') {
      const nearLeft = Math.max(0, 1 - Math.hypot(ball.x - PITCH.left, ball.y - PITCH.cy) / 280);
      const nearRight = Math.max(0, 1 - Math.hypot(ball.x - PITCH.right, ball.y - PITCH.cy) / 280);
      const danger = Math.max(nearLeft, nearRight);
      targetExcitement = 0.18 + danger * 0.62 + (ball.isShot ? 0.28 : 0);
    }
    this.excitement += (Math.min(1, targetExcitement) - this.excitement) * Math.min(1, dt * 4.5);

    if (this.celebrationTimer > 0) {
      this.celebrationTimer = Math.max(0, this.celebrationTimer - dt);
    }
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    this.netRipple.left = Math.max(0, this.netRipple.left - dt * 0.75);
    this.netRipple.right = Math.max(0, this.netRipple.right - dt * 0.75);

    if (this.banner) {
      this.banner.timer -= dt;
      if (this.banner.timer <= 0) this.banner = null;
    }

    for (const f of this.snow) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.x < 0) f.x += CANVAS_W;
      if (f.y > CANVAS_H) {
        f.y -= CANVAS_H;
        f.x = (f.x + 173) % CANVAS_W;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vx *= Math.exp(-1.2 * dt);
      c.vy = c.vy * Math.exp(-0.9 * dt) + 52 * dt;
      c.rot += c.rotV * dt;
      c.life -= dt;
      if (c.life <= 0) this.confetti.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.radius += (r.maxRadius - r.radius) * Math.min(1, dt * 11);
      r.alpha -= dt * 2.4;
      if (r.alpha <= 0) this.rings.splice(i, 1);
    }
  }

  getShakeOffset() {
    if (this.shakeTime <= 0 || this.shakeIntensity <= 0) return { x: 0, y: 0 };
    const mag = this.shakeIntensity * Math.min(1, this.shakeTime * 2.5);
    return {
      x: (Math.random() - 0.5) * 2 * mag,
      y: (Math.random() - 0.5) * 2 * mag,
    };
  }
}
