// Winter weather: SNOW -2C, wind indicator, periodic gusts pushing the ball, and pitch-edge snow drifts.

import { CANVAS_W, PITCH } from './pitch.js';

const GUST_DUR = 4.2, DIRS = [0.55, -0.55, 2.55, -2.55, 1.15, -1.15];
const rng = (w) => ((w.seed = (w.seed * 16807) % 2147483647) - 1) / 2147483646;

function buildDrifts() {
  const m = [];
  for (let i = 0; i < 16; i++) {
    const t = (i + 0.5) / 16, rx = 34 + (i % 4) * 14, ry = 7 + (i % 3) * 3.5;
    m.push({ x: PITCH.left + t * PITCH.width, y: PITCH.top - 1, rx, ry, dy: -2 });
    m.push({ x: PITCH.right - t * PITCH.width, y: PITCH.bottom + 1, rx: rx * 0.95, ry, dy: 2 });
  }
  for (const [x, y] of [[PITCH.left, PITCH.top], [PITCH.right, PITCH.top], [PITCH.left, PITCH.bottom], [PITCH.right, PITCH.bottom]]) {
    m.push({ x, y, rx: 32, ry: 22, dy: 0 });
  }
  return m;
}

const syncVec = (w) => { const s = w.gustActive ? 7.8 : 2.3; w.vx = Math.cos(w.angle) * w.speedKmh * s; w.vy = Math.sin(w.angle) * w.speedKmh * s; };

export function createWeather(seed = 2026) {
  const w = { seed, tempC: -2, condition: 'SNOW', baseSpeedKmh: 12, speedKmh: 12, angle: 0.45, vx: 0, vy: 0, gustActive: false, gustTimer: 0, nextGustIn: 8.5, driftProgress: 0.18, drifts: buildDrifts() };
  syncVec(w);
  return w;
}

export function triggerWindGust(w) {
  w.gustActive = true; w.gustTimer = GUST_DUR;
  w.angle = DIRS[Math.floor(rng(w) * DIRS.length)];
  w.speedKmh = Math.round(30 + rng(w) * 7);
  syncVec(w);
}

export function updateWeather(w, dt, elapsed = 0) {
  if (!w) return;
  w.driftProgress = Math.min(1, 0.18 + (elapsed / 115) * 0.82);
  if (w.gustActive) {
    if ((w.gustTimer = Math.max(0, w.gustTimer - dt)) <= 0) { w.gustActive = false; w.nextGustIn = 20 + rng(w) * 6; w.speedKmh = w.baseSpeedKmh; }
  } else {
    w.speedKmh = w.baseSpeedKmh + Math.sin(elapsed * 0.7) * 1.4;
    if ((w.nextGustIn -= dt) <= 0) triggerWindGust(w);
  }
  syncVec(w);
}

export function getBallWindAccel(w, ball) {
  if (!w || !ball || ball.ownerId !== null) return { ax: 0, ay: 0 };
  const f = (w.gustActive ? 36 : 7.5) * (ball.z > 1 ? 3.8 : 1);
  return { ax: Math.cos(w.angle) * f, ay: Math.sin(w.angle) * f };
}

export function drawSnowDrifts(ctx, w) {
  if (!w || w.driftProgress <= 0) return;
  const s = 0.72 + w.driftProgress * 0.58;
  ctx.save();
  for (const m of w.drifts) {
    const rx = m.rx * s, ry = m.ry * s;
    ctx.save(); ctx.translate(m.x, m.y); ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
    g.addColorStop(0, `rgba(248,250,252,${0.48 + w.driftProgress * 0.3})`);
    g.addColorStop(0.55, `rgba(224,242,254,${0.26 + w.driftProgress * 0.22})`);
    g.addColorStop(1, 'rgba(224,242,254,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function drawWeatherHUD(ctx, w, nowSec) {
  if (!w) return;
  const bx = CANVAS_W - 224, by = 10, bw = 212, bh = 54, spd = Math.round(w.speedKmh);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 10);
  ctx.fillStyle = 'rgba(7,13,25,0.94)'; ctx.fill();
  ctx.strokeStyle = w.gustActive ? `rgba(56,189,248,${0.72 + 0.28 * Math.sin(nowSec * 14)})` : 'rgba(125,211,252,0.42)';
  ctx.lineWidth = w.gustActive ? 2.2 : 1.6; ctx.stroke();

  ctx.fillStyle = '#bae6fd'; ctx.font = '900 10.5px system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(`WEATHER: ${w.condition} ${w.tempC}C`, bx + 12, by + 17);

  ctx.save(); ctx.translate(bx + 22, by + 38); ctx.rotate(w.angle);
  ctx.strokeStyle = w.gustActive ? '#fde047' : '#38bdf8'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(7, 0); ctx.lineTo(2, -4.5); ctx.moveTo(7, 0); ctx.lineTo(2, 4.5); ctx.stroke();
  ctx.restore();

  ctx.fillStyle = w.gustActive ? '#fde047' : '#e0f2fe'; ctx.font = '900 11.5px system-ui,sans-serif';
  ctx.fillText(`WIND ${spd} km/h`, bx + 38, by + 38);

  if (w.gustActive) {
    const ty = by + bh + 6;
    ctx.beginPath(); ctx.roundRect(bx + 18, ty, bw - 18, 24, 7);
    ctx.fillStyle = 'rgba(12,34,62,0.95)'; ctx.fill(); ctx.strokeStyle = '#fde047'; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = '#fde047'; ctx.font = '900 11px system-ui,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`WIND GUST! ${spd} km/h`, bx + 18 + (bw - 18) / 2, ty + 12.5);
  }
  ctx.restore();
}
