// Night-match floodlight 2D stadium renderer: crowd, snow drifts, weather HUD, kits, radar, replays, scoreboard.

import { CANVAS_W, CANVAS_H, PITCH } from './pitch.js';
import { getPlayerById } from './players.js';
import { getRoundBannerLabel } from './tournament.js';
import { getDifficultyConfig } from './ai.js';
import { drawTacticalRadar } from './radar.js';
import { drawSnowDrifts, drawWeatherHUD } from './weather.js';
import { drawReplayOverlay } from './replay.js';

const TAU = Math.PI * 2;
const fnt = (w, s) => `${w} ${s}px system-ui,sans-serif`;
let staticLayer = null;

function getStaticLayer() {
  if (staticLayer) return staticLayer;
  staticLayer = document.createElement('canvas');
  staticLayer.width = CANVAS_W; staticLayer.height = CANVAS_H;
  const sctx = staticLayer.getContext('2d');
  drawStaticStandsBase(sctx); drawPitchSurface(sctx); drawPerimeterBoards(sctx); drawPitchMarkings(sctx);
  return staticLayer;
}

function drawBox(ctx, x, y, w, h, r, fill, stroke, lw = 2) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function drawText(ctx, txt, x, y, font, fill, align = 'center', maxW) {
  ctx.fillStyle = fill; ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'middle';
  maxW ? ctx.fillText(txt, x, y, maxW) : ctx.fillText(txt, x, y);
}

export function renderFrame(ctx, state, nowSec) {
  const isReplay = state.phase === 'replay' && state.replay?.active && state.replay.currentFrame;
  const ball = isReplay ? state.replay.currentFrame.ball : state.ball;
  const players = isReplay ? state.replay.currentFrame.players : state.players;
  const { crowd, activeHumanId, passPreviewTarget, throughPreview, activeThroughLane, input, weather } = state;

  ctx.save();
  const shake = isReplay ? { x: 0, y: 0 } : crowd.getShakeOffset();
  ctx.translate(shake.x, shake.y);
  ctx.drawImage(getStaticLayer(), 0, 0);
  drawSnowDrifts(ctx, weather);
  drawDynamicCrowd(ctx, crowd, nowSec);

  if (state.phase === 'playing') {
    if (activeThroughLane && activeThroughLane.timer > 0) {
      drawThroughLane(ctx, activeThroughLane.fromX, activeThroughLane.fromY, activeThroughLane.toX, activeThroughLane.toY, getPlayerById(players, activeThroughLane.runnerId), 'THROUGH-BALL', Math.min(1, activeThroughLane.timer / 0.55), nowSec, true);
    }
    const owner = getPlayerById(players, ball.ownerId);
    if (owner && owner.id === activeHumanId) {
      if (throughPreview) drawThroughLane(ctx, throughPreview.fromX, throughPreview.fromY, throughPreview.targetX, throughPreview.targetY, throughPreview.teammate, 'THROUGH [L]', 1, nowSec, false);
      if (passPreviewTarget) drawPassLaneGuide(ctx, owner, passPreviewTarget, nowSec);
    }
  }
  if (state.phase === 'setpiece' && state.setPiece) drawSetPieceGuides(ctx, state.setPiece, nowSec);
  if (state.phase === 'penalty' && state.shootout) drawPenaltyPitchGuides(ctx, state.shootout, nowSec);

  drawGroundFX(ctx, crowd);
  for (const p of [...players].sort((a, b) => a.y - b.y)) {
    const isActive = (state.phase === 'playing' && p.id === activeHumanId)
      || (state.phase === 'setpiece' && state.setPiece?.kickerId === p.id)
      || (state.phase === 'penalty' && state.shootout && (p.id === state.shootout.shooterId || p.id === state.shootout.keeperId));
    drawPlayer(ctx, p, state.clubs[p.team], isActive, ball.ownerId === p.id, input, nowSec);
  }
  drawBall(ctx, ball);
  drawGoal(ctx, 'left', crowd.netRipple.left, nowSec);
  drawGoal(ctx, 'right', crowd.netRipple.right, nowSec);
  drawConfetti(ctx, crowd);
  drawNightFloodlights(ctx, nowSec);
  drawWinterSnow(ctx, crowd, weather);
  ctx.restore();

  const inOverlay = ['menu', 'bracket', 'teamselect', 'teamsheet'].includes(state.phase);
  drawScoreboard(ctx, state);
  drawWeatherHUD(ctx, weather, nowSec);
  if (!inOverlay) drawActivePlayerHUD(ctx, state);

  if (state.phase === 'penalty' && state.shootout) drawPenaltyHUD(ctx, state.shootout, nowSec);
  else if (state.phase === 'setpiece' && state.setPiece) drawSetPieceHUD(ctx, state.setPiece, state.clubs);
  else if (state.goldenGoal && !inOverlay) drawGoldenGoalBanner(ctx, nowSec);
  else if (state.scorers.length && ['playing', 'kickoff', 'goal'].includes(state.phase)) drawLiveScorersStrip(ctx, state);

  if (!inOverlay) drawTacticalRadar(ctx, isReplay ? { ...state, ball, players } : state, nowSec);
  drawControlsHint(ctx, state);
  if (isReplay) drawReplayOverlay(ctx, state.replay, nowSec);
  else if (crowd.banner) drawEventBanner(ctx, crowd.banner);
}

function fillStandRegions(ctx) {
  const { apronTop: at, apronBottom: ab, apronLeft: al, apronRight: ar } = PITCH;
  ctx.fillRect(0, 0, CANVAS_W, at); ctx.fillRect(0, ab, CANVAS_W, CANVAS_H - ab);
  ctx.fillRect(0, at, al, ab - at); ctx.fillRect(ar, at, CANVAS_W - ar, ab - at);
}

function drawStaticStandsBase(ctx) {
  ctx.fillStyle = '#090f1d'; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = '#121d33'; fillStandRegions(ctx);
  ctx.strokeStyle = 'rgba(4,9,18,.72)'; ctx.lineWidth = 2; ctx.beginPath();
  for (let y = 14; y < PITCH.apronTop; y += 21) { ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y); }
  for (let y = PITCH.apronBottom + 16; y < CANVAS_H; y += 22) { ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y); }
  for (let x = 16; x < PITCH.apronLeft; x += 22) { ctx.moveTo(x, PITCH.apronTop); ctx.lineTo(x, PITCH.apronBottom); }
  for (let x = PITCH.apronRight + 16; x < CANVAS_W; x += 22) { ctx.moveTo(x, PITCH.apronTop); ctx.lineTo(x, PITCH.apronBottom); }
  ctx.stroke();
}

function drawDynamicCrowd(ctx, crowd, nowSec) {
  if (crowd.celebrationTimer > 0) {
    ctx.save(); ctx.globalAlpha = 0.22 + 0.16 * Math.sin(nowSec * 18);
    ctx.fillStyle = crowd.celebrationColor; fillStandRegions(ctx); ctx.restore();
  }
  const amp = 1.2 + crowd.excitement * 5.2 + (crowd.celebrationTimer > 0 ? 3.2 : 0), boost = 1 + crowd.excitement * 1.9;
  for (const fan of crowd.fans) {
    const b = Math.abs(Math.sin(nowSec * fan.speed * boost + fan.phase)) * amp;
    const fx = fan.x + (fan.side === 'left' ? b * 0.45 : fan.side === 'right' ? -b * 0.45 : 0);
    const fy = fan.y - (fan.side === 'top' || fan.side === 'bottom' ? b : b * 0.5);
    ctx.fillStyle = fan.shirt; ctx.beginPath(); ctx.ellipse(fx, fy + 2, 7.2, 4.8, 0, 0, TAU); ctx.fill();
    if (fan.hasScarf && (crowd.excitement > 0.48 || crowd.celebrationTimer > 0)) {
      ctx.strokeStyle = fan.scarfColor; ctx.lineWidth = 2.4; ctx.beginPath();
      ctx.moveTo(fx - 7, fy - 1); ctx.lineTo(fx + 7, fy - 4 - Math.sin(nowSec * 14 + fan.phase) * 3); ctx.stroke();
    }
    ctx.fillStyle = fan.skin; ctx.beginPath(); ctx.arc(fx, fy - 2, 3.6, 0, TAU); ctx.fill();
  }
}

function drawPitchSurface(ctx) {
  const { apronLeft: al, apronRight: ar, apronTop: at, apronBottom: ab } = PITCH;
  ctx.fillStyle = '#15542d'; ctx.fillRect(al, at, ar - al, ab - at);
  const sw = PITCH.width / PITCH.stripes;
  for (let i = 0; i < PITCH.stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1d6f3b' : '#237f45';
    ctx.fillRect(PITCH.left + i * sw, PITCH.top, sw + 0.5, PITCH.height);
  }
  ctx.strokeStyle = 'rgba(186,230,253,.16)'; ctx.lineWidth = 4; ctx.strokeRect(al + 3, at + 3, ar - al - 6, ab - at - 6);
}

function drawPerimeterBoards(ctx) {
  const { apronLeft: al, apronRight: ar, apronTop: at, apronBottom: ab } = PITCH;
  ctx.strokeStyle = '#070d19'; ctx.lineWidth = 6; ctx.strokeRect(al - 2, at - 2, ar - al + 4, ab - at + 4);
  const labels = ['WINTER CUP', 'SNOW -2C', 'PITCH FEVER', '11-MAN SQUADS', 'GOAL REPLAY', '5v5 KNOCKOUT'];
  const segW = (ar - al) / labels.length;
  for (let i = 0; i < labels.length; i++) {
    const bx = al + i * segW, even = i % 2 === 0;
    ctx.fillStyle = even ? '#0c162c' : '#13284a'; ctx.fillRect(bx, at - 14, segW - 2, 14);
    ctx.fillStyle = even ? '#38bdf8' : '#fde047'; ctx.fillRect(bx, at - 2, segW - 2, 2);
    drawText(ctx, labels[i], bx + segW * 0.5, at - 7.5, fnt(800, 9), even ? '#e0f2fe' : '#fde047');
    ctx.fillStyle = even ? '#13284a' : '#0c162c'; ctx.fillRect(bx, ab, segW - 2, 13);
    ctx.fillStyle = even ? '#fde047' : '#38bdf8'; ctx.fillRect(bx, ab, segW - 2, 1.5);
    drawText(ctx, labels[(i + 2) % labels.length], bx + segW * 0.5, ab + 7, fnt(800, 9), even ? '#fde047' : '#e0f2fe');
  }
}

function drawPitchMarkings(ctx) {
  ctx.save(); ctx.strokeStyle = ctx.fillStyle = 'rgba(248,250,252,.94)'; ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);
  ctx.beginPath(); ctx.moveTo(PITCH.cx, PITCH.top); ctx.lineTo(PITCH.cx, PITCH.bottom); ctx.stroke();
  ctx.beginPath(); ctx.arc(PITCH.cx, PITCH.cy, PITCH.centerRadius, 0, TAU); ctx.stroke();
  const penY = PITCH.cy - PITCH.penaltyHeight / 2, gaY = PITCH.cy - PITCH.goalAreaHeight / 2;
  ctx.strokeRect(PITCH.left, penY, PITCH.penaltyWidth, PITCH.penaltyHeight);
  ctx.strokeRect(PITCH.left, gaY, PITCH.goalAreaWidth, PITCH.goalAreaHeight);
  ctx.strokeRect(PITCH.right - PITCH.penaltyWidth, penY, PITCH.penaltyWidth, PITCH.penaltyHeight);
  ctx.strokeRect(PITCH.right - PITCH.goalAreaWidth, gaY, PITCH.goalAreaWidth, PITCH.goalAreaHeight);
  const lS = PITCH.left + PITCH.penaltySpotOffset, rS = PITCH.right - PITCH.penaltySpotOffset;
  for (const sx of [PITCH.cx, lS, rS]) { ctx.beginPath(); ctx.arc(sx, PITCH.cy, sx === PITCH.cx ? 4.5 : 4, 0, TAU); ctx.fill(); }
  const aa = Math.acos((PITCH.penaltyWidth - PITCH.penaltySpotOffset) / PITCH.penaltyArcRadius);
  ctx.beginPath(); ctx.arc(lS, PITCH.cy, PITCH.penaltyArcRadius, -aa, aa); ctx.stroke();
  ctx.beginPath(); ctx.arc(rS, PITCH.cy, PITCH.penaltyArcRadius, Math.PI - aa, Math.PI + aa); ctx.stroke();
  for (const [cx, cy, a0] of [[PITCH.left, PITCH.top, 0], [PITCH.right, PITCH.top, Math.PI * 0.5], [PITCH.right, PITCH.bottom, Math.PI], [PITCH.left, PITCH.bottom, Math.PI * 1.5]]) {
    ctx.beginPath(); ctx.arc(cx, cy, PITCH.cornerRadius, a0, a0 + Math.PI * 0.5); ctx.stroke();
  }
  ctx.restore();
}

function drawThroughLane(ctx, fx, fy, tx, ty, runner, label, alpha, nowSec, active) {
  const pulse = 0.68 + 0.32 * Math.sin(nowSec * (active ? 12 : 9));
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.strokeStyle = `rgba(56,189,248,${(active ? 0.34 : 0.24) * pulse})`; ctx.lineWidth = active ? 14 : 10; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, ty); ctx.stroke();
  ctx.strokeStyle = active ? '#7dd3fc' : `rgba(125,211,252,${0.72 + 0.24 * pulse})`; ctx.lineWidth = 3.4;
  ctx.setLineDash([13, 7]); ctx.lineDashOffset = -nowSec * (active ? 64 : 44);
  ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, ty); ctx.stroke(); ctx.setLineDash([]);
  drawArrowHead(ctx, fx, fy, tx, ty, '#7dd3fc', active ? 11 : 9);
  ctx.strokeStyle = '#38bdf8'; ctx.fillStyle = 'rgba(56,189,248,.18)'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(tx, ty, 15 + pulse * 2.5, 0, TAU); ctx.fill(); ctx.stroke();
  if (runner && Math.hypot(runner.x - tx, runner.y - ty) > 20) {
    ctx.strokeStyle = 'rgba(254,240,138,.84)'; ctx.lineWidth = 2.4; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(runner.x, runner.y); ctx.lineTo(tx, ty); ctx.stroke(); ctx.setLineDash([]);
    drawArrowHead(ctx, runner.x, runner.y, tx, ty, '#fde047', 8);
  }
  const lx = active ? (fx + tx) * 0.5 : tx, ly = active ? (fy + ty) * 0.5 - 16 : ty - 26;
  drawBox(ctx, lx - 46, ly - 9, 92, 18, 6, 'rgba(8,20,42,.9)', '#38bdf8', 1.4);
  drawText(ctx, label, lx, ly, fnt(900, 9.5), '#bae6fd');
  ctx.restore();
}

function drawPassLaneGuide(ctx, owner, target, nowSec) {
  const pulse = 0.65 + 0.35 * Math.sin(nowSec * 8);
  ctx.save(); ctx.strokeStyle = `rgba(250,204,21,${0.32 * pulse + 0.22})`; ctx.lineWidth = 2.4; ctx.setLineDash([7, 7]);
  ctx.beginPath(); ctx.moveTo(owner.x, owner.y); ctx.lineTo(target.x, target.y); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = `rgba(250,204,21,${0.52 + 0.3 * pulse})`; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(target.x, target.y, target.radius + 6, 0, TAU); ctx.stroke(); ctx.restore();
}

function drawSetPieceGuides(ctx, sp, nowSec) {
  const dist = sp.kind === 'corner' ? 210 : 230;
  const ex = sp.spotX + Math.cos(sp.aimAngle) * dist, ey = sp.spotY + Math.sin(sp.aimAngle) * dist;
  const cx = (sp.spotX + ex) * 0.5 + (sp.spotY < PITCH.cy ? 22 : -22), cy = (sp.spotY + ey) * 0.5 - 26;
  ctx.save(); ctx.strokeStyle = 'rgba(250,204,21,.88)'; ctx.lineWidth = 3.2; ctx.setLineDash([10, 7]); ctx.lineDashOffset = -nowSec * 45;
  ctx.beginPath(); ctx.moveTo(sp.spotX, sp.spotY); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = '#fde047'; ctx.fillStyle = 'rgba(250,204,21,.16)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(ex, ey, 16, 0, TAU); ctx.fill(); ctx.stroke();
  if (sp.kind === 'freekick' && sp.wallCenter) {
    const wc = sp.wallCenter;
    ctx.strokeStyle = 'rgba(248,250,252,.85)'; ctx.lineWidth = 3; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(wc.x - wc.px * 36, wc.y - wc.py * 36); ctx.lineTo(wc.x + wc.px * 36, wc.y + wc.py * 36); ctx.stroke(); ctx.setLineDash([]);
    drawBox(ctx, wc.x - 24, wc.y - 44, 48, 16, 5, 'rgba(15,23,42,.88)');
    drawText(ctx, 'WALL', wc.x, wc.y - 36, fnt(900, 9), '#f8fafc');
  }
  ctx.restore();
}

function drawPenaltyPitchGuides(ctx, s, nowSec) {
  if (s.phase !== 'aim' && s.phase !== 'runup') return;
  const sx = PITCH.right - PITCH.penaltySpotOffset, sy = PITCH.cy, pulse = 0.72 + 0.28 * Math.sin(nowSec * 11);
  ctx.save(); ctx.strokeStyle = 'rgba(250,204,21,.45)'; ctx.lineWidth = 2.5;
  ctx.strokeRect(PITCH.right - PITCH.penaltyWidth, PITCH.cy - PITCH.penaltyHeight / 2, PITCH.penaltyWidth, PITCH.penaltyHeight);
  if (s.kickerTeam === 'red') {
    const rx = PITCH.right - 2, ry = s.aimY;
    ctx.strokeStyle = `rgba(250,204,21,${0.72 + 0.25 * pulse})`; ctx.lineWidth = 3; ctx.setLineDash([9, 7]); ctx.lineDashOffset = -nowSec * 48;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(rx, ry); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = '#fde047'; ctx.fillStyle = 'rgba(250,204,21,.22)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(rx, ry, 15, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(rx - 20, ry); ctx.lineTo(rx + 20, ry); ctx.moveTo(rx, ry - 20); ctx.lineTo(rx, ry + 20); ctx.stroke();
    const bx = sx - 78, by = sy - 38, bh = 76;
    drawBox(ctx, bx - 2, by - 2, 14, bh + 4, 5, 'rgba(10,17,29,.9)');
    const g = ctx.createLinearGradient(0, by + bh, 0, by); g.addColorStop(0, '#22c55e'); g.addColorStop(0.55, '#facc15'); g.addColorStop(1, '#ef4444');
    ctx.fillStyle = g; ctx.fillRect(bx, by + bh - bh * s.power, 10, bh * s.power);
    drawText(ctx, 'PWR', bx + 5, by - 10, fnt(800, 9), '#fde047');
  } else {
    const gx = PITCH.right - 14, gy = s.keeperTargetY;
    ctx.strokeStyle = '#38bdf8'; ctx.fillStyle = 'rgba(56,189,248,.25)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(gx, gy, 18, 0, TAU); ctx.fill(); ctx.stroke();
    drawBox(ctx, gx - 48, gy - 34, 68, 16, 5, 'rgba(10,17,29,.88)');
    drawText(ctx, 'DIVE ZONE', gx - 14, gy - 26, fnt(800, 9), '#7dd3fc');
  }
  ctx.restore();
}

function drawArrowHead(ctx, x1, y1, x2, y2, color, sz) {
  ctx.save(); ctx.fillStyle = color; ctx.translate(x2, y2); ctx.rotate(Math.atan2(y2 - y1, x2 - x1));
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-sz, -sz * 0.55); ctx.lineTo(-sz, sz * 0.55); ctx.closePath(); ctx.fill(); ctx.restore();
}

function drawGoal(ctx, side, ripple, nowSec) {
  const isL = side === 'left', lx = isL ? PITCH.left : PITCH.right, bx = isL ? PITCH.left - PITCH.goalDepth : PITCH.right + PITCH.goalDepth;
  const topY = PITCH.goalTop, botY = PITCH.goalBottom, sh = ripple > 0 ? Math.sin(nowSec * 36) * ripple * 8 * (isL ? -1 : 1) : 0;
  ctx.save(); ctx.fillStyle = 'rgba(8,15,29,.32)'; ctx.fillRect(Math.min(lx, bx), topY, PITCH.goalDepth, PITCH.goalHeight);
  ctx.strokeStyle = 'rgba(241,245,249,.46)'; ctx.lineWidth = 1.25;
  for (let i = 1; i <= 5; i++) { const t = i / 5, x = lx + (bx - lx) * t + sh * t; ctx.beginPath(); ctx.moveTo(x, topY); ctx.quadraticCurveTo(x + sh * 0.6, PITCH.cy, x, botY); ctx.stroke(); }
  for (let j = 1; j < 12; j++) { const y = topY + (PITCH.goalHeight * j) / 12; ctx.beginPath(); ctx.moveTo(lx, y); ctx.lineTo(bx + Math.sin((j / 12) * Math.PI) * sh, y); ctx.stroke(); }
  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(lx, topY); ctx.lineTo(bx, topY + 4); ctx.lineTo(bx, botY - 4); ctx.lineTo(lx, botY); ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(lx, topY); ctx.lineTo(lx, botY); ctx.stroke();
  for (const py of [topY, botY]) {
    ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(lx, py, PITCH.postRadius + 1.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(lx, py, PITCH.postRadius, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawGroundFX(ctx, crowd) {
  for (const r of crowd.rings) { ctx.save(); ctx.strokeStyle = r.color; ctx.globalAlpha = Math.max(0, r.alpha); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(r.x, r.y, r.radius, 0, TAU); ctx.stroke(); ctx.restore(); }
  for (const p of crowd.particles) { ctx.save(); ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.78; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); ctx.restore(); }
}

function drawPlayer(ctx, p, club, isActive, hasBall, input, nowSec) {
  const isGK = p.role === 'GK', pri = isGK ? club.gkJersey : club.jersey, sec = isGK ? club.gkTrim : club.jerseySecondary, sh = isGK ? club.gkShade : club.jerseyShade;
  ctx.save(); ctx.translate(p.x, p.y);
  if (isActive) {
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, (p.radius + 6) * (1 + 0.06 * Math.sin(nowSec * 9)), 0, TAU); ctx.stroke();
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(Math.cos(p.facing) * (p.radius + 13), Math.sin(p.facing) * (p.radius + 13), 3.6, 0, TAU); ctx.fill();
  }
  if (p.sprintBoostTimer > 0) { ctx.strokeStyle = 'rgba(56,189,248,.85)'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(0, 0, p.radius + 9, 0, TAU); ctx.stroke(); }
  ctx.fillStyle = 'rgba(4,12,8,.48)'; ctx.beginPath(); ctx.ellipse(2, 6, p.diveTimer > 0 ? 22 : 14, p.diveTimer > 0 ? 10 : 9, 0, 0, TAU); ctx.fill();

  ctx.save(); ctx.rotate(p.facing);
  if (isGK && p.diveTimer > 0) {
    ctx.strokeStyle = 'rgba(254,240,138,.65)'; ctx.lineWidth = 2.6;
    for (const oy of [-8, 0, 8]) { ctx.beginPath(); ctx.moveTo(-14, oy); ctx.lineTo(-28, oy); ctx.stroke(); }
  }
  const spd = Math.hypot(p.vx, p.vy), stride = spd > 15 ? Math.sin(p.stridePhase) * 6.5 : 0, kick = p.kickAnim > 0 ? Math.sin((p.kickAnim / 0.28) * Math.PI) * 8 : 0;
  ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.ellipse(4 + stride + kick, -6, 5.5, 3.2, 0, 0, TAU); ctx.ellipse(4 - stride, 6, 5.5, 3.2, 0, 0, TAU); ctx.fill();
  if (isGK && p.diveTimer > 0) {
    ctx.fillStyle = '#fef08a'; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(18, -7, 6.8, 4.2, 0, 0, TAU); ctx.ellipse(18, 7, 6.8, 4.2, 0, 0, TAU); ctx.fill(); ctx.stroke();
  }
  const bw = p.diveTimer > 0 ? 17 : 12, bh = p.diveTimer > 0 ? 11 : 15.5;
  ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, bw, bh, 0, 0, TAU); ctx.fillStyle = pri; ctx.fill(); ctx.clip();
  if (!isGK) {
    if (club.pattern === 'stripes') { ctx.fillStyle = sec; for (let sy = -14; sy <= 14; sy += 8) ctx.fillRect(-bw, sy, bw * 2, 3.4); }
    else if (club.pattern === 'hoops') { ctx.fillStyle = sec; ctx.fillRect(-10, -bh, 4.5, bh * 2); ctx.fillRect(1, -bh, 4.5, bh * 2); }
    else if (club.pattern === 'sash') { ctx.strokeStyle = sec; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-bw, -bh); ctx.lineTo(bw, bh); ctx.stroke(); }
    else if (club.pattern === 'halves') { ctx.fillStyle = sec; ctx.fillRect(-bw, 0, bw * 2, bh); }
    else { ctx.strokeStyle = sec; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(-3, -bh + 2); ctx.lineTo(4, 0); ctx.lineTo(-3, bh - 2); ctx.stroke(); }
  } else { ctx.strokeStyle = club.gkTrim; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-2, -bh + 2); ctx.lineTo(-2, bh - 2); ctx.stroke(); }
  ctx.fillStyle = sh; ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(-4, 0, bw * 0.78, Math.PI * 0.55, Math.PI * 1.45); ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#070d19'; ctx.lineWidth = 2.1; ctx.beginPath(); ctx.ellipse(0, 0, bw, bh, 0, 0, TAU); ctx.stroke();
  ctx.fillStyle = p.skin; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(4.5, 0, 6.2, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = p.hair; ctx.beginPath(); ctx.arc(3, 0, 5.8, Math.PI * 0.58, Math.PI * 1.42); ctx.fill();
  ctx.restore();

  const nx = -Math.cos(p.facing) * 5.2, ny = -Math.sin(p.facing) * 5.2;
  ctx.fillStyle = 'rgba(9,15,29,.88)'; ctx.beginPath(); ctx.arc(nx, ny, 7.6, 0, TAU); ctx.fill();
  drawText(ctx, String(p.number), nx, ny + 0.5, fnt(900, 10), '#fff');

  if (isActive && input) {
    const bx = -17, by = p.radius + 11, sf = p.stamina / 100;
    ctx.fillStyle = 'rgba(9,15,29,.88)'; ctx.fillRect(bx - 1, by - 1, 36, 6.5);
    ctx.fillStyle = p.exhausted ? '#ef4444' : sf > 0.35 ? '#22c55e' : '#f59e0b'; ctx.fillRect(bx, by, 34 * sf, 4.5);
    if (hasBall && input.shotCharging) {
      const cy = -p.radius - 13, g = ctx.createLinearGradient(bx, 0, bx + 34, 0);
      g.addColorStop(0, '#facc15'); g.addColorStop(1, '#ef4444');
      ctx.fillStyle = 'rgba(9,15,29,.92)'; ctx.fillRect(bx - 1, cy - 1, 36, 6);
      ctx.fillStyle = g; ctx.fillRect(bx, cy, 34 * input.shotCharge, 4);
    }
  }
  ctx.restore();
}

function drawBall(ctx, ball) {
  for (let i = 0; i < ball.trail.length; i++) {
    const t = ball.trail[i], r = (i + 1) / ball.trail.length;
    ctx.save(); ctx.globalAlpha = Math.max(0, t.alpha * r * 0.68);
    ctx.fillStyle = t.isShot ? '#fde047' : t.isThroughBall ? '#38bdf8' : '#e2e8f0';
    ctx.beginPath(); ctx.arc(t.x, t.y - t.z * 0.72, ball.radius * (0.42 + r * 0.72) * (1 + t.z * 0.014), 0, TAU); ctx.fill(); ctx.restore();
  }
  const z = Math.max(0, ball.z), ss = Math.max(0.55, 1 - z * 0.008), dr = Math.max(4, ball.radius * (1 + z * 0.016));
  ctx.save(); ctx.fillStyle = `rgba(4,12,8,${Math.max(0.22, 0.52 - z * 0.004)})`;
  ctx.beginPath(); ctx.ellipse(ball.x + 3 + z * 0.25, ball.y + 4 + z * 0.14, ball.radius * 1.16 * ss, ball.radius * 0.8 * ss, 0, 0, TAU); ctx.fill(); ctx.restore();

  ctx.save(); ctx.translate(ball.x, ball.y - z * 0.72);
  if (ball.isShot || ball.isThroughBall || ball.z > 6) {
    ctx.strokeStyle = ball.isShot ? 'rgba(254,240,138,.88)' : 'rgba(125,211,252,.85)'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(0, 0, dr + 3.5, 0, TAU); ctx.stroke();
  }
  const g = ctx.createRadialGradient(-dr * 0.3, -dr * 0.3, dr * 0.15, 0, 0, dr);
  g.addColorStop(0, '#fff'); g.addColorStop(0.72, '#f8fafc'); g.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = g; ctx.strokeStyle = '#070d19'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, dr, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.rotate(ball.rotation); ctx.fillStyle = '#0f172a';
  drawPentagon(ctx, 0, 0, dr * 0.38);
  for (let i = 0; i < 5; i++) { const a = (i * TAU) / 5; drawPentagon(ctx, Math.cos(a) * dr * 0.78, Math.sin(a) * dr * 0.78, dr * 0.24); }
  ctx.restore();
}

function drawPentagon(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * TAU) / 5; i === 0 ? ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  ctx.closePath(); ctx.fill();
}

function drawConfetti(ctx, crowd) {
  for (const c of crowd.confetti) {
    ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, c.life / 0.8)); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
    ctx.fillStyle = c.color; ctx.fillRect(-c.size * 0.5, -c.size * 0.3, c.size, c.size * 0.6); ctx.restore();
  }
}

function drawNightFloodlights(ctx, nowSec) {
  ctx.save();
  const fl = 0.96 + 0.04 * Math.sin(nowSec * 3.1);
  const vig = ctx.createRadialGradient(PITCH.cx, PITCH.cy, 290, PITCH.cx, PITCH.cy, 740);
  vig.addColorStop(0, 'rgba(255,255,255,0)'); vig.addColorStop(0.75, 'rgba(6,12,26,.14)'); vig.addColorStop(1, 'rgba(4,8,20,.42)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  const towers = [[PITCH.apronLeft - 14, PITCH.apronTop - 16, PITCH.left + 210, PITCH.top + 135], [PITCH.apronRight + 14, PITCH.apronTop - 16, PITCH.right - 210, PITCH.top + 135], [PITCH.apronLeft - 14, PITCH.apronBottom + 16, PITCH.left + 210, PITCH.bottom - 135], [PITCH.apronRight + 14, PITCH.apronBottom + 16, PITCH.right - 210, PITCH.bottom - 135]];
  for (const [x, y, tx, ty] of towers) {
    const dx = tx - x, dy = ty - y, len = Math.hypot(dx, dy) || 1, px = (-dy / len) * 155, py = (dx / len) * 155;
    const cg = ctx.createLinearGradient(x, y, tx + dx * 0.45, ty + dy * 0.45);
    cg.addColorStop(0, `rgba(224,242,254,${0.24 * fl})`); cg.addColorStop(0.55, `rgba(186,230,253,${0.075 * fl})`); cg.addColorStop(1, 'rgba(186,230,253,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx + dx * 0.45 + px, ty + dy * 0.45 + py); ctx.lineTo(tx + dx * 0.45 - px, ty + dy * 0.45 - py); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(x, y, 11, 0, TAU); ctx.fill(); ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.6; ctx.stroke();
    const h = ctx.createRadialGradient(x, y, 2, x, y, 28); h.addColorStop(0, 'rgba(255,255,255,.95)'); h.addColorStop(0.4, 'rgba(186,230,253,.45)'); h.addColorStop(1, 'rgba(186,230,253,0)');
    ctx.fillStyle = h; ctx.beginPath(); ctx.arc(x, y, 28, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawWinterSnow(ctx, crowd, weather) {
  const gust = weather?.gustActive;
  ctx.save();
  for (const f of crowd.snow) {
    if (gust) {
      ctx.strokeStyle = `rgba(224,242,254,${Math.min(0.85, f.alpha + 0.3)})`; ctx.lineWidth = f.r * 0.9;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x - weather.vx * 0.055, f.y - (f.vy + weather.vy * 0.55) * 0.055); ctx.stroke();
    } else { ctx.fillStyle = `rgba(224,242,254,${f.alpha})`; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}

function drawActivePlayerHUD(ctx, state) {
  const p = getPlayerById(state.players, state.activeHumanId);
  if (!p) return;
  const club = state.clubs.red;
  ctx.save();
  drawBox(ctx, 12, 10, 236, 54, 10, 'rgba(7,13,25,.94)', club.badge, 1.8);
  ctx.fillStyle = club.jersey; ctx.fillRect(18, 18, 5, 38);
  drawText(ctx, `${club.short} • ${state.formation} • ${p.role}`, 32, 27, fnt(800, 9.5), '#93c5fd', 'left');
  drawText(ctx, `YOU: ${p.name} #${p.number}`, 32, 47, fnt(900, 14), '#fde047', 'left');
  ctx.restore();
}

function drawClubCrest(ctx, x, y, club) {
  ctx.save(); ctx.translate(x, y);
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(8, -6); ctx.lineTo(7, 3); ctx.lineTo(0, 9); ctx.lineTo(-7, 3); ctx.lineTo(-8, -6); ctx.closePath();
  ctx.fillStyle = club.jersey; ctx.fill(); ctx.strokeStyle = club.trim; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = club.jerseySecondary; ctx.fillRect(-2, -6, 4, 12); ctx.restore();
}

function drawScoreboard(ctx, state) {
  const rc = state.clubs.red, bc = state.clubs.blue, bw = 588, bh = 54, x = (CANVAS_W - bw) / 2, y = 10;
  ctx.save();
  drawBox(ctx, x, y, bw, bh, 12, 'rgba(7,13,25,.95)', state.goldenGoal ? '#facc15' : 'rgba(125,211,252,.35)', 2);
  drawBox(ctx, x + 6, y + 6, 172, 42, 8, rc.jersey); drawClubCrest(ctx, x + 22, y + 27, rc);
  drawText(ctx, rc.name, x + 104, y + 28, fnt(900, 14), '#fff');
  drawText(ctx, String(state.phase === 'penalty' && state.shootout ? state.shootout.redScore : state.score.red), x + 204, y + 28, fnt(900, 30), '#fff');

  drawBox(ctx, x + 230, y + 6, 128, 42, 8, '#13223b');
  const secs = Math.ceil(Math.max(0, state.clockRemaining));
  const clk = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
  drawText(ctx, clk, x + 294, y + 23, fnt(900, 22), !state.goldenGoal && secs <= 15 && state.phase === 'playing' ? '#f87171' : '#fde047');
  const sub = state.phase === 'penalty' ? 'PENALTIES • 5' : state.goldenGoal ? 'GOLDEN GOAL • SD' : state.tournament ? `${getRoundBannerLabel(state.tournament)} • 1ST TO 3` : 'WINTER CUP • 1ST TO 3';
  drawText(ctx, sub, x + 294, y + 40, fnt(800, 8.5), state.goldenGoal ? '#fde047' : '#93c5fd');

  drawText(ctx, String(state.phase === 'penalty' && state.shootout ? state.shootout.blueScore : state.score.blue), x + 384, y + 28, fnt(900, 30), '#fff');
  drawBox(ctx, x + bw - 178, y + 6, 172, 42, 8, bc.jersey); drawClubCrest(ctx, x + bw - 22, y + 27, bc);
  drawText(ctx, bc.name, x + bw - 104, y + 28, fnt(900, 14), '#fff');

  const diff = getDifficultyConfig(state.difficulty), dc = state.difficulty === 'amateur' ? '#4ade80' : state.difficulty === 'worldclass' ? '#f87171' : '#fde047';
  const dx = x + bw + 8, dy = y + 6;
  drawBox(ctx, dx, dy, 104, 42, 10, 'rgba(7,13,25,.94)', 'rgba(125,211,252,.35)', 1.6);
  drawText(ctx, 'DIFFICULTY', dx + 52, dy + 13, fnt(800, 8), '#93c5fd');
  drawText(ctx, diff.label, dx + 52, dy + 29, fnt(900, 10.5), dc);
  ctx.restore();
}

function drawLiveScorersStrip(ctx, state) {
  const txt = state.scorers.slice(-3).map((g) => `${g.name} #${g.number} ${g.minute}'`).join('  •  ');
  const w = Math.min(540, Math.max(210, txt.length * 7.2 + 34));
  ctx.save(); drawBox(ctx, (CANVAS_W - w) / 2, 68, w, 22, 7, 'rgba(7,13,25,.9)', 'rgba(250,204,21,.45)', 1.2);
  drawText(ctx, txt, CANVAS_W / 2, 79.5, fnt(800, 10.5), '#fde047'); ctx.restore();
}

function drawGoldenGoalBanner(ctx, nowSec) {
  ctx.save(); drawBox(ctx, (CANVAS_W - 360) / 2, 69, 360, 26, 9, 'rgba(30,20,4,.94)', `rgba(250,204,21,${0.72 + 0.28 * Math.sin(nowSec * 8)})`, 2);
  drawText(ctx, 'GOLDEN GOAL — NEXT GOAL WINS', CANVAS_W / 2, 82.5, fnt(900, 12), '#fde047'); ctx.restore();
}

function drawPenaltyHUD(ctx, s, nowSec) {
  const w = 540, x = (CANVAS_W - w) / 2, y = 70, slots = Math.max(5, s.redKicks.length, s.blueKicks.length);
  ctx.save(); drawBox(ctx, x, y, w, 48, 10, 'rgba(8,16,32,.94)', '#facc15', 2);
  for (let i = 0; i < slots; i++) {
    drawPenaltyPip(ctx, x + 32 + i * 24, y + 24, s.redKicks[i], s.kickerTeam === 'red' && i === s.redKicks.length, nowSec);
    drawPenaltyPip(ctx, x + w - 32 - (slots - 1 - i) * 24, y + 24, s.blueKicks[i], s.kickerTeam === 'blue' && i === s.blueKicks.length, nowSec);
  }
  drawText(ctx, s.round > 5 ? `SUDDEN DEATH • RD ${s.round}` : `PENALTY SHOOTOUT • RD ${s.round}/5`, CANVAS_W / 2, y + 16, fnt(900, 11), '#fde047');
  drawText(ctx, s.kickerTeam === 'red' ? 'YOUR KICK: W/S AIM • HOLD Z / SPACE TO SHOOT' : 'YOUR KEEPER: W/S PICK CORNER • SPACE TO DIVE', CANVAS_W / 2, y + 34, fnt(800, 10), '#e0f2fe');
  ctx.restore();
}

function drawPenaltyPip(ctx, cx, cy, status, isCur, nowSec) {
  ctx.beginPath(); ctx.arc(cx, cy, 8, 0, TAU);
  ctx.fillStyle = status === 'goal' ? '#22c55e' : status === 'miss' ? '#ef4444' : 'rgba(30,41,59,.9)'; ctx.fill();
  ctx.strokeStyle = status === 'goal' ? '#dcfce7' : status === 'miss' ? '#fee2e2' : (isCur && Math.sin(nowSec * 10) > 0 ? '#facc15' : '#475569');
  ctx.lineWidth = isCur ? 2.5 : 1.5; ctx.stroke();
}

function drawSetPieceHUD(ctx, sp, clubs) {
  const club = clubs[sp.team];
  ctx.save(); drawBox(ctx, (CANVAS_W - 470) / 2, 70, 470, 42, 10, 'rgba(8,16,32,.94)', '#38bdf8', 2);
  drawText(ctx, sp.kind === 'corner' ? `CORNER KICK — ${club.name}` : `DIRECT FREE KICK — ${club.name}`, CANVAS_W / 2, 84, fnt(900, 12), '#fde047');
  drawText(ctx, sp.team === 'red' ? 'WASD/Arrows: Aim Delivery  •  X/Space: Whipped Cross  •  Z: Curved Shot' : `${club.name} lining up set piece...`, CANVAS_W / 2, 100, fnt(700, 10), '#e0f2fe');
  ctx.restore();
}

function drawControlsHint(ctx, state) {
  const txt = state.phase === 'penalty' ? `W/S or Arrows: Aim / Dive  •  Z / Space: Kick or Dive  •  P: Pause  •  M: ${state.muted ? 'Unmute' : 'Mute'}`
    : `WASD/Arrows: Move  •  Shift: Sprint  •  X/Space: Pass  •  L/C: Through-Ball  •  Z: Shoot  •  P: Pause  •  M: ${state.muted ? 'Unmute' : 'Mute'}`;
  ctx.save(); drawBox(ctx, CANVAS_W / 2 - 400, CANVAS_H - 30, 800, 22, 6, 'rgba(7,13,25,.88)');
  drawText(ctx, txt, CANVAS_W / 2, CANVAS_H - 19, fnt(700, 11), '#cbd5e1'); ctx.restore();
}

function drawEventBanner(ctx, banner) {
  const prog = 1 - banner.timer / banner.maxTimer, sc = prog < 0.12 ? 0.72 + (prog / 0.12) * 0.34 : 1;
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, banner.timer < 0.3 ? banner.timer / 0.3 : 1));
  ctx.translate(CANVAS_W / 2, PITCH.cy - 92); ctx.scale(sc, sc);
  const w = Math.max(460, Math.min(620, banner.title.length * 22 + 90));
  drawBox(ctx, -w / 2, -48, w, 96, 16, 'rgba(7,13,25,.94)', banner.color, 4);
  drawText(ctx, banner.title, 0, -10, fnt(900, banner.title.length > 14 ? 28 : 40), '#fde047', 'center', w - 36);
  if (banner.subtitle) drawText(ctx, banner.subtitle, 0, 26, fnt(800, 15), '#fff');
  ctx.restore();
}
