// Tactical corner radar mini-map: all players, ball, dashed through-ball lane, and open-lane ticker.

import { CANVAS_W, CANVAS_H, PITCH } from './pitch.js';

function drawRoundBox(ctx, x, y, w, h, r, fill, stroke, lw = 1.5) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

export function drawTacticalRadar(ctx, state, nowSec) {
  const { players, ball, clubs, activeHumanId, throughPreview, activeThroughLane } = state;
  const x = 16, y = 678, w = 198, h = 112;
  const rx = x + 10, ry = y + 20, rw = w - 20, rh = h - 26;
  const mapX = (px) => rx + Math.max(0, Math.min(1, (px - PITCH.left) / PITCH.width)) * rw;
  const mapY = (py) => ry + Math.max(0, Math.min(1, (py - PITCH.top) / PITCH.height)) * rh;

  ctx.save();
  drawRoundBox(ctx, x, y, w, h, 10, 'rgba(7, 13, 25, 0.92)', 'rgba(56, 189, 248, 0.72)', 1.8);

  // Header label
  ctx.fillStyle = '#7dd3fc';
  ctx.font = '900 9px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('TACTICAL RADAR', rx, y + 10.5);

  const lane = state.phase === 'playing'
    ? (throughPreview || (activeThroughLane && activeThroughLane.timer > 0 ? activeThroughLane : null))
    : null;
  if (lane) {
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'right';
    ctx.fillText('LANE OPEN', rx + rw, y + 10.5);
  }

  // Mini pitch turf & markings
  ctx.fillStyle = '#14532d';
  ctx.fillRect(rx, ry, rw, rh);
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(rx, ry, rw, rh);
  ctx.beginPath();
  ctx.moveTo(rx + rw / 2, ry);
  ctx.lineTo(rx + rw / 2, ry + rh);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(rx + rw / 2, ry + rh / 2, 12, 0, Math.PI * 2);
  ctx.stroke();

  const penW = (PITCH.penaltyWidth / PITCH.width) * rw;
  const penH = (PITCH.penaltyHeight / PITCH.height) * rh;
  const penY = ry + (rh - penH) / 2;
  ctx.strokeRect(rx, penY, penW, penH);
  ctx.strokeRect(rx + rw - penW, penY, penW, penH);

  // Dashed through-ball lane on the radar
  if (lane) {
    const fx = mapX(lane.fromX), fy = mapY(lane.fromY);
    const tx = mapX(lane.targetX ?? lane.toX), ty = mapY(lane.targetY ?? lane.toY);
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 3]);
    ctx.lineDashOffset = -nowSec * 22;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(tx, ty, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Player dots (distinct club colours)
  for (const p of players) {
    const px = mapX(p.x), py = mapY(p.y);
    if (p.id === activeHumanId && state.phase === 'playing') {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = p.team === 'red' ? (clubs.red?.badge || '#ef4444') : (clubs.blue?.badge || '#38bdf8');
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(px, py, p.role === 'GK' ? 3.5 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Ball dot
  const bx = mapX(ball.x), by = mapY(ball.y);
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(bx, by, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Open through-ball ticker strip above controls bar
  const showTicker = state.phase === 'playing' && (throughPreview || (activeThroughLane && activeThroughLane.timer > 0 && activeThroughLane.team === 'red'));
  if (showTicker) {
    const tw = 400, th = 26, tx = (CANVAS_W - tw) / 2, ty = CANVAS_H - 64;
    const pulse = 0.72 + 0.28 * Math.sin(nowSec * 9);
    drawRoundBox(ctx, tx, ty, tw, th, 8, 'rgba(7, 13, 25, 0.94)', `rgba(56, 189, 248, ${pulse})`, 1.8);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(tx + 16, ty + th / 2, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.font = '900 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Through-ball on! Press L to release the runner', tx + tw / 2 + 6, ty + th / 2 + 0.5);
  }
  ctx.restore();
}
