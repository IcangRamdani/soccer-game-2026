// Night-match floodlight 2D stadium renderer: stands, crowd, snow, floodlights, kits, through-ball lane, set pieces, penalties, HUD.

import { CANVAS_W, CANVAS_H, PITCH } from './pitch.js';
import { getPlayerById } from './players.js';
import { getRoundBannerLabel } from './tournament.js';

let staticLayer = null;

function getStaticLayer() {
  if (staticLayer) return staticLayer;
  staticLayer = document.createElement('canvas');
  staticLayer.width = CANVAS_W;
  staticLayer.height = CANVAS_H;
  const sctx = staticLayer.getContext('2d');
  drawStaticStandsBase(sctx);
  drawPitchSurface(sctx);
  drawPerimeterBoards(sctx);
  drawPitchMarkings(sctx);
  return staticLayer;
}

export function renderFrame(ctx, state, nowSec) {
  const { ball, players, crowd, activeHumanId, passPreviewTarget, throughPreview, activeThroughLane, input } = state;

  ctx.save();
  const shake = crowd.getShakeOffset();
  ctx.translate(shake.x, shake.y);

  ctx.drawImage(getStaticLayer(), 0, 0);
  drawDynamicCrowd(ctx, crowd, nowSec);

  if (state.phase === 'playing') {
    if (activeThroughLane && activeThroughLane.timer > 0) {
      const runner = getPlayerById(players, activeThroughLane.runnerId);
      const fade = Math.min(1, activeThroughLane.timer / 0.55);
      drawThroughLane(ctx, activeThroughLane.fromX, activeThroughLane.fromY, activeThroughLane.toX, activeThroughLane.toY, runner, 'THROUGH-BALL', fade, nowSec, true);
    }
    const owner = getPlayerById(players, ball.ownerId);
    if (owner && owner.id === activeHumanId) {
      if (throughPreview) {
        drawThroughLane(ctx, throughPreview.fromX, throughPreview.fromY, throughPreview.targetX, throughPreview.targetY, throughPreview.teammate, 'THROUGH [C]', 1, nowSec, false);
      }
      if (passPreviewTarget) drawPassLaneGuide(ctx, owner, passPreviewTarget, nowSec);
    }
  }

  if (state.phase === 'setpiece' && state.setPiece) drawSetPieceGuides(ctx, state.setPiece, nowSec);
  if (state.phase === 'penalty' && state.shootout) drawPenaltyPitchGuides(ctx, state.shootout, nowSec);

  drawGroundFX(ctx, crowd);

  const sorted = [...players].sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    const isActive =
      (state.phase === 'playing' && p.id === activeHumanId) ||
      (state.phase === 'setpiece' && state.setPiece && p.id === state.setPiece.kickerId) ||
      (state.phase === 'penalty' && state.shootout && (p.id === state.shootout.shooterId || p.id === state.shootout.keeperId));
    drawPlayer(ctx, p, state.clubs[p.team], isActive, ball.ownerId === p.id, input, nowSec);
  }

  drawBall(ctx, ball);
  drawGoal(ctx, 'left', crowd.netRipple.left, nowSec);
  drawGoal(ctx, 'right', crowd.netRipple.right, nowSec);
  drawConfetti(ctx, crowd);
  drawNightFloodlights(ctx, nowSec);
  drawWinterSnow(ctx, crowd);
  ctx.restore();

  drawScoreboard(ctx, state);
  if (state.phase === 'penalty' && state.shootout) drawPenaltyHUD(ctx, state.shootout, nowSec);
  else if (state.phase === 'setpiece' && state.setPiece) drawSetPieceHUD(ctx, state.setPiece, state.clubs);
  drawControlsHint(ctx, state);
  if (crowd.banner) drawEventBanner(ctx, crowd.banner);
}

function fillStandRegions(ctx) {
  const { apronTop: at, apronBottom: ab, apronLeft: al, apronRight: ar } = PITCH;
  ctx.fillRect(0, 0, CANVAS_W, at);
  ctx.fillRect(0, ab, CANVAS_W, CANVAS_H - ab);
  ctx.fillRect(0, at, al, ab - at);
  ctx.fillRect(ar, at, CANVAS_W - ar, ab - at);
}

function drawStaticStandsBase(ctx) {
  ctx.fillStyle = '#090f1d';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = '#121d33';
  fillStandRegions(ctx);

  ctx.strokeStyle = 'rgba(4, 9, 18, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let y = 14; y < PITCH.apronTop; y += 21) { ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y); }
  for (let y = PITCH.apronBottom + 16; y < CANVAS_H; y += 22) { ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y); }
  for (let x = 16; x < PITCH.apronLeft; x += 22) { ctx.moveTo(x, PITCH.apronTop); ctx.lineTo(x, PITCH.apronBottom); }
  for (let x = PITCH.apronRight + 16; x < CANVAS_W; x += 22) { ctx.moveTo(x, PITCH.apronTop); ctx.lineTo(x, PITCH.apronBottom); }
  ctx.stroke();
}

function drawDynamicCrowd(ctx, crowd, nowSec) {
  if (crowd.celebrationTimer > 0) {
    ctx.save();
    ctx.globalAlpha = 0.22 + 0.16 * Math.sin(nowSec * 18);
    ctx.fillStyle = crowd.celebrationColor;
    fillStandRegions(ctx);
    ctx.restore();
  }

  const amp = 1.2 + crowd.excitement * 5.2 + (crowd.celebrationTimer > 0 ? 3.2 : 0);
  const speedBoost = 1 + crowd.excitement * 1.9;
  for (const fan of crowd.fans) {
    const bounce = Math.abs(Math.sin(nowSec * fan.speed * speedBoost + fan.phase)) * amp;
    const fx = fan.x + (fan.side === 'left' ? bounce * 0.45 : fan.side === 'right' ? -bounce * 0.45 : 0);
    const fy = fan.y - (fan.side === 'top' || fan.side === 'bottom' ? bounce : bounce * 0.5);

    ctx.fillStyle = fan.shirt;
    ctx.beginPath();
    ctx.ellipse(fx, fy + 2, 7.2, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();

    if (fan.hasScarf && (crowd.excitement > 0.48 || crowd.celebrationTimer > 0)) {
      ctx.strokeStyle = fan.scarfColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(fx - 7, fy - 1);
      ctx.lineTo(fx + 7, fy - 4 - Math.sin(nowSec * 14 + fan.phase) * 3);
      ctx.stroke();
    }

    ctx.fillStyle = fan.skin;
    ctx.beginPath();
    ctx.arc(fx, fy - 2, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPitchSurface(ctx) {
  const { apronLeft: al, apronRight: ar, apronTop: at, apronBottom: ab } = PITCH;
  ctx.fillStyle = '#15542d';
  ctx.fillRect(al, at, ar - al, ab - at);

  const stripeW = PITCH.width / PITCH.stripes;
  for (let i = 0; i < PITCH.stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1d6f3b' : '#237f45';
    ctx.fillRect(PITCH.left + i * stripeW, PITCH.top, stripeW + 0.5, PITCH.height);
  }

  ctx.strokeStyle = 'rgba(186, 230, 253, 0.16)';
  ctx.lineWidth = 4;
  ctx.strokeRect(al + 3, at + 3, ar - al - 6, ab - at - 6);
}

function drawPerimeterBoards(ctx) {
  const { apronLeft: al, apronRight: ar, apronTop: at, apronBottom: ab } = PITCH;
  ctx.strokeStyle = '#070d19';
  ctx.lineWidth = 6;
  ctx.strokeRect(al - 2, at - 2, ar - al + 4, ab - at + 4);

  const labels = ['WINTER CUP', 'FLOODLIGHT NIGHT', 'PITCH FEVER', 'THROUGH-BALLS', 'PENALTIES', '5v5 KNOCKOUT'];
  const segW = (ar - al) / labels.length;
  ctx.font = '800 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < labels.length; i++) {
    const bx = al + i * segW;
    ctx.fillStyle = i % 2 === 0 ? '#0c162c' : '#13284a';
    ctx.fillRect(bx, at - 14, segW - 2, 14);
    ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#fde047';
    ctx.fillRect(bx, at - 2, segW - 2, 2);
    ctx.fillStyle = i % 2 === 0 ? '#e0f2fe' : '#fde047';
    ctx.fillText(labels[i], bx + segW * 0.5, at - 7.5);

    ctx.fillStyle = i % 2 === 0 ? '#13284a' : '#0c162c';
    ctx.fillRect(bx, ab, segW - 2, 13);
    ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#38bdf8';
    ctx.fillRect(bx, ab, segW - 2, 1.5);
    ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#e0f2fe';
    ctx.fillText(labels[(i + 2) % labels.length], bx + segW * 0.5, ab + 7);
  }
}

function drawPitchMarkings(ctx) {
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.lineWidth = 3;

  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);
  ctx.beginPath();
  ctx.moveTo(PITCH.cx, PITCH.top);
  ctx.lineTo(PITCH.cx, PITCH.bottom);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, PITCH.centerRadius, 0, Math.PI * 2);
  ctx.stroke();

  const penY = PITCH.cy - PITCH.penaltyHeight / 2;
  const gaY = PITCH.cy - PITCH.goalAreaHeight / 2;
  ctx.strokeRect(PITCH.left, penY, PITCH.penaltyWidth, PITCH.penaltyHeight);
  ctx.strokeRect(PITCH.left, gaY, PITCH.goalAreaWidth, PITCH.goalAreaHeight);
  ctx.strokeRect(PITCH.right - PITCH.penaltyWidth, penY, PITCH.penaltyWidth, PITCH.penaltyHeight);
  ctx.strokeRect(PITCH.right - PITCH.goalAreaWidth, gaY, PITCH.goalAreaWidth, PITCH.goalAreaHeight);

  const leftSpotX = PITCH.left + PITCH.penaltySpotOffset;
  const rightSpotX = PITCH.right - PITCH.penaltySpotOffset;
  for (const sx of [PITCH.cx, leftSpotX, rightSpotX]) {
    ctx.beginPath();
    ctx.arc(sx, PITCH.cy, sx === PITCH.cx ? 4.5 : 4, 0, Math.PI * 2);
    ctx.fill();
  }

  const arcAngle = Math.acos((PITCH.penaltyWidth - PITCH.penaltySpotOffset) / PITCH.penaltyArcRadius);
  ctx.beginPath();
  ctx.arc(leftSpotX, PITCH.cy, PITCH.penaltyArcRadius, -arcAngle, arcAngle);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(rightSpotX, PITCH.cy, PITCH.penaltyArcRadius, Math.PI - arcAngle, Math.PI + arcAngle);
  ctx.stroke();

  const cr = PITCH.cornerRadius;
  const corners = [
    [PITCH.left, PITCH.top, 0],
    [PITCH.right, PITCH.top, Math.PI * 0.5],
    [PITCH.right, PITCH.bottom, Math.PI],
    [PITCH.left, PITCH.bottom, Math.PI * 1.5],
  ];
  for (const [cx, cy, a0] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, cr, a0, a0 + Math.PI * 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawThroughLane(ctx, fromX, fromY, toX, toY, runner, label, alpha, nowSec, isActive) {
  const pulse = 0.68 + 0.32 * Math.sin(nowSec * (isActive ? 12 : 9));
  ctx.save();
  ctx.globalAlpha = alpha;

  ctx.strokeStyle = `rgba(56, 189, 248, ${(isActive ? 0.34 : 0.24) * pulse})`;
  ctx.lineWidth = isActive ? 14 : 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.lineTo(toX, toY);
  ctx.stroke();

  ctx.strokeStyle = isActive ? '#7dd3fc' : `rgba(125, 211, 252, ${0.72 + 0.24 * pulse})`;
  ctx.lineWidth = 3.4;
  ctx.setLineDash([13, 7]);
  ctx.lineDashOffset = -nowSec * (isActive ? 64 : 44);
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.lineTo(toX, toY);
  ctx.stroke();
  ctx.setLineDash([]);

  drawArrowHead(ctx, fromX, fromY, toX, toY, '#7dd3fc', isActive ? 11 : 9);

  ctx.strokeStyle = '#38bdf8';
  ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(toX, toY, 15 + pulse * 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (runner && Math.hypot(runner.x - toX, runner.y - toY) > 20) {
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.84)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(runner.x, runner.y);
    ctx.lineTo(toX, toY);
    ctx.stroke();
    ctx.setLineDash([]);
    drawArrowHead(ctx, runner.x, runner.y, toX, toY, '#fde047', 8);
  }

  const lx = isActive ? (fromX + toX) * 0.5 : toX;
  const ly = isActive ? (fromY + toY) * 0.5 - 16 : toY - 26;
  ctx.fillStyle = 'rgba(8, 20, 42, 0.9)';
  roundRect(ctx, lx - 46, ly - 9, 92, 18, 6);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.4;
  roundRect(ctx, lx - 46, ly - 9, 92, 18, 6);
  ctx.stroke();

  ctx.fillStyle = '#bae6fd';
  ctx.font = '900 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx, ly);
  ctx.restore();
}

function drawPassLaneGuide(ctx, owner, target, nowSec) {
  ctx.save();
  const pulse = 0.65 + 0.35 * Math.sin(nowSec * 8);
  ctx.strokeStyle = `rgba(250, 204, 21, ${0.32 * pulse + 0.22})`;
  ctx.lineWidth = 2.4;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(owner.x, owner.y);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = `rgba(250, 204, 21, ${0.52 + 0.3 * pulse})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(target.x, target.y, target.radius + 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawSetPieceGuides(ctx, sp, nowSec) {
  ctx.save();
  const dist = sp.kind === 'corner' ? 210 : 230;
  const ex = sp.spotX + Math.cos(sp.aimAngle) * dist;
  const ey = sp.spotY + Math.sin(sp.aimAngle) * dist;
  const cx = (sp.spotX + ex) * 0.5 + (sp.spotY < PITCH.cy ? 22 : -22);
  const cy = (sp.spotY + ey) * 0.5 - 26;

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.88)';
  ctx.lineWidth = 3.2;
  ctx.setLineDash([10, 7]);
  ctx.lineDashOffset = -nowSec * 45;
  ctx.beginPath();
  ctx.moveTo(sp.spotX, sp.spotY);
  ctx.quadraticCurveTo(cx, cy, ex, ey);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = '#fde047';
  ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(ex, ey, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (sp.kind === 'freekick' && sp.wallCenter) {
    const wc = sp.wallCenter;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(wc.x - wc.px * 36, wc.y - wc.py * 36);
    ctx.lineTo(wc.x + wc.px * 36, wc.y + wc.py * 36);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    roundRect(ctx, wc.x - 24, wc.y - 44, 48, 16, 5);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WALL', wc.x, wc.y - 36);
  }
  ctx.restore();
}

function drawPenaltyPitchGuides(ctx, shootout, nowSec) {
  if (shootout.phase !== 'aim' && shootout.phase !== 'runup') return;
  const spotX = PITCH.right - PITCH.penaltySpotOffset;
  const spotY = PITCH.cy;
  const pulse = 0.72 + 0.28 * Math.sin(nowSec * 11);

  ctx.save();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(PITCH.right - PITCH.penaltyWidth, PITCH.cy - PITCH.penaltyHeight / 2, PITCH.penaltyWidth, PITCH.penaltyHeight);

  if (shootout.kickerTeam === 'red') {
    const rx = PITCH.right - 2;
    const ry = shootout.aimY;
    ctx.strokeStyle = `rgba(250, 204, 21, ${0.72 + 0.25 * pulse})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 7]);
    ctx.lineDashOffset = -nowSec * 48;
    ctx.beginPath();
    ctx.moveTo(spotX, spotY);
    ctx.lineTo(rx, ry);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#fde047';
    ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(rx, ry, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(rx - 20, ry);
    ctx.lineTo(rx + 20, ry);
    ctx.moveTo(rx, ry - 20);
    ctx.lineTo(rx, ry + 20);
    ctx.stroke();

    const barX = spotX - 78;
    const barY = spotY - 38;
    const barH = 76;
    ctx.fillStyle = 'rgba(10, 17, 29, 0.9)';
    roundRect(ctx, barX - 2, barY - 2, 14, barH + 4, 5);
    ctx.fill();
    const fillH = barH * shootout.power;
    const grad = ctx.createLinearGradient(0, barY + barH, 0, barY);
    grad.addColorStop(0, '#22c55e');
    grad.addColorStop(0.55, '#facc15');
    grad.addColorStop(1, '#ef4444');
    ctx.fillStyle = grad;
    ctx.fillRect(barX, barY + barH - fillH, 10, fillH);

    ctx.fillStyle = '#fde047';
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PWR', barX + 5, barY - 10);
  } else {
    const gx = PITCH.right - 14;
    const gy = shootout.keeperTargetY;
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(gx, gy, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(10, 17, 29, 0.88)';
    roundRect(ctx, gx - 48, gy - 34, 68, 16, 5);
    ctx.fill();
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DIVE ZONE', gx - 14, gy - 26);
  }
  ctx.restore();
}

function drawArrowHead(ctx, x1, y1, x2, y2, color, size) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.translate(x2, y2);
  ctx.rotate(Math.atan2(y2 - y1, x2 - x1));
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.55);
  ctx.lineTo(-size, size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGoal(ctx, side, ripple, nowSec) {
  const isLeft = side === 'left';
  const lineX = isLeft ? PITCH.left : PITCH.right;
  const backX = isLeft ? PITCH.left - PITCH.goalDepth : PITCH.right + PITCH.goalDepth;
  const topY = PITCH.goalTop;
  const botY = PITCH.goalBottom;
  const rippleShift = ripple > 0 ? Math.sin(nowSec * 36) * ripple * 8 * (isLeft ? -1 : 1) : 0;

  ctx.save();
  ctx.fillStyle = 'rgba(8, 15, 29, 0.32)';
  ctx.fillRect(Math.min(lineX, backX), topY, PITCH.goalDepth, PITCH.goalHeight);

  ctx.strokeStyle = 'rgba(241, 245, 249, 0.46)';
  ctx.lineWidth = 1.25;
  for (let i = 1; i <= 5; i++) {
    const t = i / 5;
    const x = lineX + (backX - lineX) * t + rippleShift * t;
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.quadraticCurveTo(x + rippleShift * 0.6, PITCH.cy, x, botY);
    ctx.stroke();
  }
  for (let j = 1; j < 12; j++) {
    const y = topY + (PITCH.goalHeight * j) / 12;
    ctx.beginPath();
    ctx.moveTo(lineX, y);
    ctx.lineTo(backX + Math.sin((j / 12) * Math.PI) * rippleShift, y);
    ctx.stroke();
  }

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(lineX, topY);
  ctx.lineTo(backX, topY + 4);
  ctx.lineTo(backX, botY - 4);
  ctx.lineTo(lineX, botY);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(lineX, topY);
  ctx.lineTo(lineX, botY);
  ctx.stroke();

  for (const py of [topY, botY]) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(lineX, py, PITCH.postRadius + 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lineX, py, PITCH.postRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGroundFX(ctx, crowd) {
  for (const r of crowd.rings) {
    ctx.save();
    ctx.strokeStyle = r.color;
    ctx.globalAlpha = Math.max(0, r.alpha);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  for (const p of crowd.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.78;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawPlayer(ctx, p, club, isActive, hasBall, input, nowSec) {
  const isGK = p.role === 'GK';
  const primary = isGK ? club.gkJersey : club.jersey;
  const secondary = isGK ? club.gkTrim : club.jerseySecondary;
  const shade = isGK ? club.gkShade : club.jerseyShade;
  const trim = isGK ? club.gkTrim : club.trim;

  ctx.save();
  ctx.translate(p.x, p.y);

  if (isActive) {
    const pulse = 1 + 0.06 * Math.sin(nowSec * 9);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, (p.radius + 6) * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(Math.cos(p.facing) * (p.radius + 13), Math.sin(p.facing) * (p.radius + 13), 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  if (p.sprintBoostTimer > 0) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 9, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(4, 12, 8, 0.48)';
  ctx.beginPath();
  ctx.ellipse(2, 6, p.diveTimer > 0 ? 22 : 14, p.diveTimer > 0 ? 10 : 9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(p.facing);

  if (isGK && p.diveTimer > 0) {
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.65)';
    ctx.lineWidth = 2.6;
    for (const oy of [-8, 0, 8]) {
      ctx.beginPath();
      ctx.moveTo(-14, oy);
      ctx.lineTo(-28, oy);
      ctx.stroke();
    }
  }

  const speed = Math.hypot(p.vx, p.vy);
  const stride = speed > 15 ? Math.sin(p.stridePhase) * 6.5 : 0;
  const kickExt = p.kickAnim > 0 ? Math.sin((p.kickAnim / 0.28) * Math.PI) * 8 : 0;

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(4 + stride + kickExt, -6, 5.5, 3.2, 0, 0, Math.PI * 2);
  ctx.ellipse(4 - stride, 6, 5.5, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isGK && p.diveTimer > 0) {
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(18, -7, 6.8, 4.2, 0, 0, Math.PI * 2);
    ctx.ellipse(18, 7, 6.8, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const bodyW = p.diveTimer > 0 ? 17 : 12;
  const bodyH = p.diveTimer > 0 ? 11 : 15.5;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, bodyW, bodyH, 0, 0, Math.PI * 2);
  ctx.fillStyle = primary;
  ctx.fill();
  ctx.clip();

  if (!isGK) {
    if (club.pattern === 'stripes') {
      ctx.fillStyle = secondary;
      for (let sy = -14; sy <= 14; sy += 8) ctx.fillRect(-bodyW, sy, bodyW * 2, 3.4);
    } else if (club.pattern === 'hoops') {
      ctx.fillStyle = secondary;
      ctx.fillRect(-10, -bodyH, 4.5, bodyH * 2);
      ctx.fillRect(1, -bodyH, 4.5, bodyH * 2);
    } else if (club.pattern === 'sash') {
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-bodyW, -bodyH);
      ctx.lineTo(bodyW, bodyH);
      ctx.stroke();
    } else if (club.pattern === 'halves') {
      ctx.fillStyle = secondary;
      ctx.fillRect(-bodyW, 0, bodyW * 2, bodyH);
    } else {
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-3, -bodyH + 2);
      ctx.lineTo(4, 0);
      ctx.lineTo(-3, bodyH - 2);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = trim;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-2, -bodyH + 2);
    ctx.lineTo(-2, bodyH - 2);
    ctx.stroke();
  }

  ctx.fillStyle = shade;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.arc(-4, 0, bodyW * 0.78, Math.PI * 0.55, Math.PI * 1.45);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#070d19';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.ellipse(0, 0, bodyW, bodyH, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = p.skin;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(4.5, 0, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = p.hair;
  ctx.beginPath();
  ctx.arc(3.0, 0, 5.8, Math.PI * 0.58, Math.PI * 1.42);
  ctx.fill();
  ctx.restore();

  const numX = -Math.cos(p.facing) * 5.2;
  const numY = -Math.sin(p.facing) * 5.2;
  ctx.fillStyle = 'rgba(9, 15, 29, 0.88)';
  ctx.beginPath();
  ctx.arc(numX, numY, 7.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), numX, numY + 0.5);

  if (isActive && input) {
    const bx = -17;
    const by = p.radius + 11;
    ctx.fillStyle = 'rgba(9, 15, 29, 0.88)';
    ctx.fillRect(bx - 1, by - 1, 36, 6.5);
    const stamFrac = p.stamina / 100;
    ctx.fillStyle = p.exhausted ? '#ef4444' : stamFrac > 0.35 ? '#22c55e' : '#f59e0b';
    ctx.fillRect(bx, by, 34 * stamFrac, 4.5);

    if (hasBall && input.shotCharging) {
      const cy = -p.radius - 13;
      ctx.fillStyle = 'rgba(9, 15, 29, 0.92)';
      ctx.fillRect(bx - 1, cy - 1, 36, 6);
      const grad = ctx.createLinearGradient(bx, 0, bx + 34, 0);
      grad.addColorStop(0, '#facc15');
      grad.addColorStop(1, '#ef4444');
      ctx.fillStyle = grad;
      ctx.fillRect(bx, cy, 34 * input.shotCharge, 4);
    }
  }
  ctx.restore();
}

function drawBall(ctx, ball) {
  for (let i = 0; i < ball.trail.length; i++) {
    const t = ball.trail[i];
    const ratio = (i + 1) / ball.trail.length;
    const r = ball.radius * (0.42 + ratio * 0.72) * (1 + t.z * 0.014);
    ctx.save();
    ctx.globalAlpha = Math.max(0, t.alpha * ratio * 0.68);
    ctx.fillStyle = t.isShot ? '#fde047' : t.isThroughBall ? '#38bdf8' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(t.x, t.y - t.z * 0.72, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const z = Math.max(0, ball.z);
  const heightScale = 1 + z * 0.016;
  const shadowScale = Math.max(0.55, 1 - z * 0.008);
  ctx.save();
  ctx.fillStyle = `rgba(4, 12, 8, ${Math.max(0.22, 0.52 - z * 0.004)})`;
  ctx.beginPath();
  ctx.ellipse(ball.x + 3 + z * 0.25, ball.y + 4 + z * 0.14, ball.radius * 1.16 * shadowScale, ball.radius * 0.8 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const drawR = Math.max(4, ball.radius * heightScale);
  ctx.save();
  ctx.translate(ball.x, ball.y - z * 0.72);

  if (ball.isShot || ball.isThroughBall || ball.z > 6) {
    ctx.strokeStyle = ball.isShot ? 'rgba(254, 240, 138, 0.88)' : 'rgba(125, 211, 252, 0.85)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, drawR + 3.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  const grad = ctx.createRadialGradient(-drawR * 0.3, -drawR * 0.3, drawR * 0.15, 0, 0, drawR);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.72, '#f8fafc');
  grad.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#070d19';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, drawR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.rotate(ball.rotation);
  ctx.fillStyle = '#0f172a';
  drawPentagon(ctx, 0, 0, drawR * 0.38);
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    drawPentagon(ctx, Math.cos(a) * drawR * 0.78, Math.sin(a) * drawR * 0.78, drawR * 0.24);
  }
  ctx.restore();
}

function drawPentagon(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function drawConfetti(ctx, crowd) {
  for (const c of crowd.confetti) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, c.life / 0.8));
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size * 0.5, -c.size * 0.3, c.size, c.size * 0.6);
    ctx.restore();
  }
}

function drawNightFloodlights(ctx, nowSec) {
  ctx.save();
  const flicker = 0.96 + 0.04 * Math.sin(nowSec * 3.1);

  const vig = ctx.createRadialGradient(PITCH.cx, PITCH.cy, 290, PITCH.cx, PITCH.cy, 740);
  vig.addColorStop(0, 'rgba(255, 255, 255, 0)');
  vig.addColorStop(0.75, 'rgba(6, 12, 26, 0.14)');
  vig.addColorStop(1, 'rgba(4, 8, 20, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  const towers = [
    [PITCH.apronLeft - 14, PITCH.apronTop - 16, PITCH.left + 210, PITCH.top + 135],
    [PITCH.apronRight + 14, PITCH.apronTop - 16, PITCH.right - 210, PITCH.top + 135],
    [PITCH.apronLeft - 14, PITCH.apronBottom + 16, PITCH.left + 210, PITCH.bottom - 135],
    [PITCH.apronRight + 14, PITCH.apronBottom + 16, PITCH.right - 210, PITCH.bottom - 135],
  ];

  for (const [x, y, tx, ty] of towers) {
    const dx = tx - x;
    const dy = ty - y;
    const len = Math.hypot(dx, dy) || 1;
    const px = (-dy / len) * 155;
    const py = (dx / len) * 155;
    const coneGrad = ctx.createLinearGradient(x, y, tx + dx * 0.45, ty + dy * 0.45);
    coneGrad.addColorStop(0, `rgba(224, 242, 254, ${0.24 * flicker})`);
    coneGrad.addColorStop(0.55, `rgba(186, 230, 253, ${0.075 * flicker})`);
    coneGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(tx + dx * 0.45 + px, ty + dy * 0.45 + py);
    ctx.lineTo(tx + dx * 0.45 - px, ty + dy * 0.45 - py);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const halo = ctx.createRadialGradient(x, y, 2, x, y, 28);
    halo.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    halo.addColorStop(0.4, 'rgba(186, 230, 253, 0.45)');
    halo.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWinterSnow(ctx, crowd) {
  ctx.save();
  for (const f of crowd.snow) {
    ctx.fillStyle = `rgba(224, 242, 254, ${f.alpha})`;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawClubCrest(ctx, x, y, club) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(8, -6);
  ctx.lineTo(7, 3);
  ctx.lineTo(0, 9);
  ctx.lineTo(-7, 3);
  ctx.lineTo(-8, -6);
  ctx.closePath();
  ctx.fillStyle = club.jersey;
  ctx.fill();
  ctx.strokeStyle = club.trim;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = club.jerseySecondary;
  ctx.fillRect(-2, -6, 4, 12);
  ctx.restore();
}

function drawScoreboard(ctx, state) {
  const redClub = state.clubs.red;
  const blueClub = state.clubs.blue;
  const barW = 588;
  const barH = 54;
  const x = (CANVAS_W - barW) / 2;
  const y = 10;

  ctx.save();
  ctx.fillStyle = 'rgba(7, 13, 25, 0.95)';
  roundRect(ctx, x, y, barW, barH, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, barW, barH, 12);
  ctx.stroke();

  ctx.fillStyle = redClub.jersey;
  roundRect(ctx, x + 6, y + 6, 172, barH - 12, 8);
  ctx.fill();
  drawClubCrest(ctx, x + 22, y + barH / 2, redClub);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(redClub.name, x + 104, y + barH / 2 + 1);

  const leftVal = state.phase === 'penalty' && state.shootout ? state.shootout.redScore : state.score.red;
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(String(leftVal), x + 204, y + barH / 2 + 1);

  ctx.fillStyle = '#13223b';
  roundRect(ctx, x + 230, y + 6, 128, barH - 12, 8);
  ctx.fill();

  const secs = Math.ceil(Math.max(0, state.clockRemaining));
  const mm = String(Math.floor(secs / 60)).padStart(2, '0');
  const ss = String(secs % 60).padStart(2, '0');
  ctx.fillStyle = secs <= 15 && state.phase === 'playing' ? '#f87171' : '#fde047';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText(`${mm}:${ss}`, x + 294, y + 23);

  const subTag = state.phase === 'penalty'
    ? 'PENALTIES • 5'
    : state.tournament
      ? `${getRoundBannerLabel(state.tournament)} • 1ST TO 3`
      : 'WINTER CUP • 1ST TO 3';
  ctx.fillStyle = '#93c5fd';
  ctx.font = '800 8.5px system-ui, sans-serif';
  ctx.fillText(subTag, x + 294, y + 40);

  const rightVal = state.phase === 'penalty' && state.shootout ? state.shootout.blueScore : state.score.blue;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(String(rightVal), x + 384, y + barH / 2 + 1);

  ctx.fillStyle = blueClub.jersey;
  roundRect(ctx, x + barW - 178, y + 6, 172, barH - 12, 8);
  ctx.fill();
  drawClubCrest(ctx, x + barW - 22, y + barH / 2, blueClub);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 14px system-ui, sans-serif';
  ctx.fillText(blueClub.name, x + barW - 104, y + barH / 2 + 1);
  ctx.restore();
}

function drawPenaltyHUD(ctx, shootout, nowSec) {
  const w = 540;
  const h = 48;
  const x = (CANVAS_W - w) / 2;
  const y = 70;

  ctx.save();
  ctx.fillStyle = 'rgba(8, 16, 32, 0.94)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 10);
  ctx.stroke();

  const slots = Math.max(5, shootout.redKicks.length, shootout.blueKicks.length);
  for (let i = 0; i < slots; i++) {
    drawPenaltyPip(ctx, x + 32 + i * 24, y + 24, shootout.redKicks[i], shootout.kickerTeam === 'red' && i === shootout.redKicks.length, nowSec);
    drawPenaltyPip(ctx, x + w - 32 - (slots - 1 - i) * 24, y + 24, shootout.blueKicks[i], shootout.kickerTeam === 'blue' && i === shootout.blueKicks.length, nowSec);
  }

  const roundTxt = shootout.round > 5 ? `SUDDEN DEATH • RD ${shootout.round}` : `PENALTY SHOOTOUT • RD ${shootout.round}/5`;
  const promptTxt = shootout.kickerTeam === 'red'
    ? 'YOUR KICK: W/S AIM • HOLD Z / SPACE TO SHOOT'
    : 'YOUR KEEPER: W/S PICK CORNER • SPACE TO DIVE';

  ctx.fillStyle = '#fde047';
  ctx.font = '900 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roundTxt, CANVAS_W / 2, y + 16);
  ctx.fillStyle = '#e0f2fe';
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.fillText(promptTxt, CANVAS_W / 2, y + 34);
  ctx.restore();
}

function drawPenaltyPip(ctx, cx, cy, status, isCurrent, nowSec) {
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fillStyle = status === 'goal' ? '#22c55e' : status === 'miss' ? '#ef4444' : 'rgba(30, 41, 59, 0.9)';
  ctx.fill();
  ctx.strokeStyle = status === 'goal' ? '#dcfce7' : status === 'miss' ? '#fee2e2' : (isCurrent && Math.sin(nowSec * 10) > 0 ? '#facc15' : '#475569');
  ctx.lineWidth = isCurrent ? 2.5 : 1.5;
  ctx.stroke();
}

function drawSetPieceHUD(ctx, sp, clubs) {
  const club = clubs[sp.team];
  const title = sp.kind === 'corner' ? `CORNER KICK — ${club.name}` : `DIRECT FREE KICK — ${club.name}`;
  const sub = sp.team === 'red'
    ? 'WASD/Arrows: Aim Delivery  •  X/Space: Whipped Cross  •  Z: Curved Shot'
    : `${club.name} lining up set piece...`;
  const w = 470;
  const x = (CANVAS_W - w) / 2;

  ctx.save();
  ctx.fillStyle = 'rgba(8, 16, 32, 0.94)';
  roundRect(ctx, x, 70, w, 42, 10);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  roundRect(ctx, x, 70, w, 42, 10);
  ctx.stroke();

  ctx.fillStyle = '#fde047';
  ctx.font = '900 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, CANVAS_W / 2, 84);
  ctx.fillStyle = '#e0f2fe';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText(sub, CANVAS_W / 2, 100);
  ctx.restore();
}

function drawControlsHint(ctx, state) {
  const text = state.phase === 'penalty'
    ? `W/S or Arrows: Aim / Dive  •  Z / Space: Kick or Dive  •  P: Pause  •  M: ${state.muted ? 'Unmute' : 'Mute'}`
    : `WASD/Arrows: Move  •  Shift: Sprint  •  X/Space: Pass  •  C/E: Through-Ball  •  Z: Shoot (Hold)  •  P: Pause  •  M: ${state.muted ? 'Unmute' : 'Mute'}`;
  ctx.save();
  ctx.fillStyle = 'rgba(7, 13, 25, 0.88)';
  roundRect(ctx, CANVAS_W / 2 - 410, CANVAS_H - 30, 820, 22, 6);
  ctx.fill();
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, CANVAS_W / 2, CANVAS_H - 19);
  ctx.restore();
}

function drawEventBanner(ctx, banner) {
  const progress = 1 - banner.timer / banner.maxTimer;
  const scale = progress < 0.12 ? 0.72 + (progress / 0.12) * 0.34 : 1.0;
  const alpha = banner.timer < 0.3 ? banner.timer / 0.3 : 1;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(CANVAS_W / 2, PITCH.cy - 92);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(7, 13, 25, 0.94)';
  roundRect(ctx, -220, -48, 440, 96, 16);
  ctx.fill();
  ctx.strokeStyle = banner.color;
  ctx.lineWidth = 4;
  roundRect(ctx, -220, -48, 440, 96, 16);
  ctx.stroke();

  ctx.fillStyle = '#fde047';
  ctx.font = '900 42px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(banner.title, 0, -10);
  if (banner.subtitle) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(banner.subtitle, 0, 26);
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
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
}
