// Goal replay ring buffer (10 Hz snapshots), playback interpolation, and REPLAY broadcast overlay.

import { CANVAS_W, CANVAS_H } from './pitch.js';

export function createReplayBuffer(capacity = 42, sampleInterval = 0.1) {
  return { capacity, sampleInterval, frames: new Array(capacity), head: 0, count: 0, acc: 0, active: false, clip: [], elapsed: 0, duration: 3, scorer: null, currentFrame: null };
}

export function resetReplayBuffer(b) {
  Object.assign(b, { head: 0, count: 0, acc: 0, active: false, clip: [], elapsed: 0, scorer: null, currentFrame: null });
}

export function recordReplayFrame(b, dt, ball, players) {
  if (!b || b.active) return;
  b.acc += dt;
  if (b.count > 0 && b.acc < b.sampleInterval) return;
  b.acc = b.acc >= b.sampleInterval ? b.acc - b.sampleInterval : 0;
  b.frames[b.head] = {
    bx: ball.x, by: ball.y, bz: ball.z, brot: ball.rotation, bShot: ball.isShot, bTB: ball.isThroughBall,
    players: players.map((p) => ({ id: p.id, team: p.team, role: p.role, number: p.number, name: p.name, x: p.x, y: p.y, vx: p.vx, vy: p.vy, facing: p.facing, radius: p.radius, hair: p.hair, skin: p.skin, stridePhase: p.stridePhase, kickAnim: p.kickAnim, diveTimer: p.diveTimer, stamina: p.stamina, exhausted: p.exhausted, sprintBoostTimer: p.sprintBoostTimer })),
  };
  b.head = (b.head + 1) % b.capacity;
  if (b.count < b.capacity) b.count += 1;
}

export function startReplay(b, scorer, duration = 3) {
  if (!b || b.count < 2) return false;
  const start = b.count < b.capacity ? 0 : b.head;
  b.clip = Array.from({ length: b.count }, (_, i) => b.frames[(start + i) % b.capacity]);
  Object.assign(b, { active: true, elapsed: 0, duration, scorer, currentFrame: sampleClip(b.clip, 0) });
  return true;
}

const lerpA = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= 6.2831853; while (d < -Math.PI) d += 6.2831853; return a + d * t; };

function sampleClip(clip, prog) {
  const f = prog * (clip.length - 1), i0 = Math.min(clip.length - 1, Math.floor(f)), i1 = Math.min(clip.length - 1, i0 + 1), t = f - i0;
  const a = clip[i0], b = clip[i1], trail = [];
  for (let k = Math.max(0, i0 - 4); k <= i0; k++) {
    const fr = clip[k];
    trail.push({ x: fr.bx, y: fr.by, z: fr.bz, alpha: 0.55, isShot: fr.bShot, isThroughBall: fr.bTB });
  }
  return {
    ball: { x: a.bx + (b.bx - a.bx) * t, y: a.by + (b.by - a.by) * t, z: a.bz + (b.bz - a.bz) * t, radius: 9.4, rotation: a.brot + (b.brot - a.brot) * t, ownerId: null, isShot: a.bShot || b.bShot, isThroughBall: a.bTB || b.bTB, trail },
    players: a.players.map((pa, i) => {
      const pb = b.players[i] || pa;
      return { ...pa, x: pa.x + (pb.x - pa.x) * t, y: pa.y + (pb.y - pa.y) * t, facing: lerpA(pa.facing, pb.facing, t), stridePhase: pa.stridePhase + (pb.stridePhase - pa.stridePhase) * t, kickAnim: Math.max(pa.kickAnim, pb.kickAnim), diveTimer: Math.max(pa.diveTimer, pb.diveTimer) };
    }),
  };
}

export function updateReplay(b, dt) {
  if (!b || !b.active) return { done: true, progress: 1 };
  b.elapsed += dt;
  const progress = Math.min(1, b.elapsed / b.duration), frame = sampleClip(b.clip, progress), done = b.elapsed >= b.duration;
  b.currentFrame = frame;
  if (done) b.active = false;
  return { ...frame, progress, done };
}

export const skipReplay = (b) => { if (b) b.active = false; };

export function drawReplayOverlay(ctx, b, nowSec) {
  if (!b || !b.active) return;
  const prog = Math.min(1, b.elapsed / b.duration), s = b.scorer, gg = !!s?.golden;
  ctx.save();
  ctx.strokeStyle = gg ? 'rgba(250,204,21,0.65)' : 'rgba(239,68,68,0.55)'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, CANVAS_W - 6, CANVAS_H - 6);

  ctx.beginPath(); ctx.roundRect(20, 76, 134, 34, 8);
  ctx.fillStyle = 'rgba(7,13,25,0.94)'; ctx.fill(); ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = `rgba(239,68,68,${0.55 + 0.45 * Math.sin(nowSec * 9)})`;
  ctx.beginPath(); ctx.arc(40, 93, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '900 16px system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('REPLAY', 54, 93.5);
  if (gg) {
    ctx.beginPath(); ctx.roundRect(162, 76, 152, 34, 8);
    ctx.fillStyle = 'rgba(30,20,4,0.94)'; ctx.fill(); ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fde047'; ctx.font = '900 14px system-ui,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('GOLDEN GOAL', 238, 93.5);
  }

  const cw = 560, ch = 58, cx = (CANVAS_W - cw) / 2, cy = CANVAS_H - 98;
  ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 12);
  ctx.fillStyle = 'rgba(7,13,25,0.94)'; ctx.fill(); ctx.strokeStyle = gg ? '#facc15' : (s?.badge || '#fde047'); ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#fde047'; ctx.font = '900 17px system-ui,sans-serif'; ctx.textAlign = 'center';
  const lbl = s ? `${gg ? 'GOLDEN GOAL' : 'GOAL'} — ${s.name} (#${s.number}) • ${s.clubName}` : 'GOAL REPLAY';
  ctx.fillText(lbl, CANVAS_W / 2, cy + 20);
  ctx.fillStyle = 'rgba(148,163,184,0.25)'; ctx.fillRect(cx + 24, cy + 36, cw - 48, 6);
  ctx.fillStyle = gg ? '#facc15' : '#ef4444'; ctx.fillRect(cx + 24, cy + 36, (cw - 48) * prog, 6);
  ctx.fillStyle = '#cbd5e1'; ctx.font = '700 10px system-ui,sans-serif';
  ctx.fillText(gg ? 'GOLDEN GOAL REPLAY  •  PRESS ANY KEY OR CLICK TO SKIP' : 'INSTANT REPLAY  •  PRESS ANY KEY OR CLICK TO SKIP', CANVAS_W / 2, cy + 50);
  ctx.restore();
}
