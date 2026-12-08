// Tactical corner radar mini-map: all players, ball, dashed through-ball lane, and open-lane ticker.

import { CANVAS_W, CANVAS_H, PITCH } from './pitch.js';

const TAU = Math.PI * 2;
function box(ctx, x, y, w, h, r, fill, stroke, lw = 1.5) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

export function drawTacticalRadar(ctx, state, nowSec) {
  const { players, ball, clubs, activeHumanId, throughPreview, activeThroughLane } = state;
  const x = 16, y = 678, w = 198, h = 112, rx = x + 10, ry = y + 20, rw = w - 20, rh = h - 26;
  const mx = (px) => rx + Math.max(0, Math.min(1, (px - PITCH.left) / PITCH.width)) * rw;
  const my = (py) => ry + Math.max(0, Math.min(1, (py - PITCH.top) / PITCH.height)) * rh;

  ctx.save();
  box(ctx, x, y, w, h, 10, 'rgba(7,13,25,.92)', 'rgba(56,189,248,.72)', 1.8);
  ctx.fillStyle = '#7dd3fc'; ctx.font = '900 9px system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('TACTICAL RADAR', rx, y + 10.5);

  const lane = state.phase === 'playing' ? (throughPreview || (activeThroughLane?.timer > 0 ? activeThroughLane : null)) : null;
  if (lane) { ctx.fillStyle = '#fde047'; ctx.textAlign = 'right'; ctx.fillText('LANE OPEN', rx + rw, y + 10.5); }

  ctx.fillStyle = '#1b6040'; ctx.fillRect(rx, ry, rw, rh);
  ctx.strokeStyle = 'rgba(241,245,249,.55)'; ctx.lineWidth = 1; ctx.strokeRect(rx, ry, rw, rh);
  ctx.beginPath(); ctx.moveTo(rx + rw / 2, ry); ctx.lineTo(rx + rw / 2, ry + rh); ctx.stroke();
  ctx.beginPath(); ctx.arc(rx + rw / 2, ry + rh / 2, 12, 0, TAU); ctx.stroke();
  const pw = (PITCH.penaltyWidth / PITCH.width) * rw, ph = (PITCH.penaltyHeight / PITCH.height) * rh, py = ry + (rh - ph) / 2;
  ctx.strokeRect(rx, py, pw, ph); ctx.strokeRect(rx + rw - pw, py, pw, ph);

  if (lane) {
    const fx = mx(lane.fromX), fy = my(lane.fromY), tx = mx(lane.targetX ?? lane.toX), ty = my(lane.targetY ?? lane.toY);
    ctx.save(); ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2.3; ctx.setLineDash([4, 3]); ctx.lineDashOffset = -nowSec * 22;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = '#fde047'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(tx, ty, 4.5, 0, TAU); ctx.stroke(); ctx.restore();
  }
  for (const p of players) {
    const px = mx(p.x), py2 = my(p.y);
    if (p.id === activeHumanId && state.phase === 'playing') { ctx.strokeStyle = '#facc15'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(px, py2, 6, 0, TAU); ctx.stroke(); }
    ctx.fillStyle = p.team === 'red' ? (clubs.red?.badge || '#ef4444') : (clubs.blue?.badge || '#38bdf8');
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(px, py2, p.role === 'GK' ? 3.5 : 4.2, 0, TAU); ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = '#fde047'; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(mx(ball.x), my(ball.y), 3.4, 0, TAU); ctx.fill(); ctx.stroke();

  if (state.phase === 'playing' && (throughPreview || (activeThroughLane?.timer > 0 && activeThroughLane.team === 'red'))) {
    const tw = 450, th = 26, tx = (CANVAS_W - tw) / 2, ty = CANVAS_H - 64;
    box(ctx, tx, ty, tw, th, 8, 'rgba(7,13,25,.94)', `rgba(250,204,21,${0.72 + 0.28 * Math.sin(nowSec * 9)})`, 1.8);
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(tx + 16, ty + th / 2, 4.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fde047'; ctx.font = '900 12px system-ui,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(state.goldenGoal ? 'GOLDEN GOAL! Through-ball lane open — press L to release!' : 'Through-ball on! Press L to release the runner', tx + tw / 2 + 6, ty + th / 2 + 0.5);
  }
  ctx.restore();
}
