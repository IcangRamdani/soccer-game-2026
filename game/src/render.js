// Night-match floodlight 2D stadium renderer: frosted snow pitch, crowd, drifts, HUD, kits, radar, replays.

import { CANVAS_W, CANVAS_H, PITCH } from './pitch.js';
import { getPlayerById } from './players.js';
import { getRoundBannerLabel } from './tournament.js';
import { getDifficultyConfig } from './ai.js';
import { drawTacticalRadar } from './radar.js';
import { drawSnowDrifts, drawWeatherHUD } from './weather.js';
import { drawReplayOverlay } from './replay.js';

const TAU = Math.PI * 2, BG = 'rgba(7,13,25,.94)';
const fnt = (w, s) => `${w} ${s}px system-ui,sans-serif`;
let staticLayer = null;

function getStaticLayer() {
  if (staticLayer) return staticLayer;
  staticLayer = document.createElement('canvas');
  staticLayer.width = CANVAS_W; staticLayer.height = CANVAS_H;
  const s = staticLayer.getContext('2d');
  drawStaticStandsBase(s); drawPitchSurface(s); drawPerimeterBoards(s); drawPitchMarkings(s);
  return staticLayer;
}

function drawBox(c, x, y, w, h, r, fill, stroke, lw = 2) {
  c.beginPath(); c.roundRect(x, y, w, h, r);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}

function drawText(c, txt, x, y, font, fill, align = 'center', maxW) {
  c.fillStyle = fill; c.font = font; c.textAlign = align; c.textBaseline = 'middle';
  maxW ? c.fillText(txt, x, y, maxW) : c.fillText(txt, x, y);
}

function circ(c, x, y, r, fill, stroke, lw = 2) {
  c.beginPath(); c.arc(x, y, r, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}

function line(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }

export function renderFrame(ctx, state, nowSec) {
  const isReplay = state.phase === 'replay' && state.replay?.active && state.replay.currentFrame;
  const ball = isReplay ? state.replay.currentFrame.ball : state.ball;
  const players = isReplay ? state.replay.currentFrame.players : state.players;
  const { crowd, activeHumanId, passPreviewTarget, throughPreview, activeThroughLane, input, weather } = state;

  ctx.save();
  const sh = isReplay ? { x: 0, y: 0 } : crowd.getShakeOffset();
  ctx.translate(sh.x, sh.y);
  ctx.drawImage(getStaticLayer(), 0, 0);
  drawSnowDrifts(ctx, weather);
  drawDynamicCrowd(ctx, crowd, nowSec);

  if (state.phase === 'playing') {
    if (activeThroughLane?.timer > 0) drawThroughLane(ctx, activeThroughLane.fromX, activeThroughLane.fromY, activeThroughLane.toX, activeThroughLane.toY, getPlayerById(players, activeThroughLane.runnerId), 'THROUGH-BALL', Math.min(1, activeThroughLane.timer / 0.55), nowSec, true);
    const owner = getPlayerById(players, ball.ownerId);
    if (owner?.id === activeHumanId) {
      if (throughPreview) drawThroughLane(ctx, throughPreview.fromX, throughPreview.fromY, throughPreview.targetX, throughPreview.targetY, throughPreview.teammate, 'THROUGH [L]', 1, nowSec, false);
      if (passPreviewTarget) drawPassLaneGuide(ctx, owner, passPreviewTarget, nowSec);
    }
  }
  if (state.phase === 'setpiece' && state.setPiece) drawSetPieceGuides(ctx, state.setPiece, nowSec);
  if (state.phase === 'penalty' && state.shootout) drawPenaltyPitchGuides(ctx, state.shootout, nowSec);

  drawGroundFX(ctx, crowd);
  for (const p of [...players].sort((a, b) => a.y - b.y)) {
    const isAct = (state.phase === 'playing' && p.id === activeHumanId)
      || (state.phase === 'setpiece' && state.setPiece?.kickerId === p.id)
      || (state.phase === 'penalty' && state.shootout && (p.id === state.shootout.shooterId || p.id === state.shootout.keeperId));
    drawPlayer(ctx, p, state.clubs[p.team], isAct, ball.ownerId === p.id, input, nowSec);
  }
  drawBall(ctx, ball);
  drawGoal(ctx, 'left', crowd.netRipple.left, nowSec);
  drawGoal(ctx, 'right', crowd.netRipple.right, nowSec);
  drawConfetti(ctx, crowd);
  drawNightFloodlights(ctx, nowSec);
  drawWinterSnow(ctx, crowd, weather);
  ctx.restore();

  const inOv = ['menu', 'bracket', 'teamselect', 'teamsheet'].includes(state.phase);
  drawScoreboard(ctx, state);
  drawWeatherHUD(ctx, weather, nowSec);
  if (!inOv) drawActivePlayerHUD(ctx, state);

  if (state.phase === 'penalty' && state.shootout) drawPenaltyHUD(ctx, state.shootout, nowSec);
  else if (state.phase === 'setpiece' && state.setPiece) drawSetPieceHUD(ctx, state.setPiece, state.clubs);
  else if (state.goldenGoal && !inOv) drawGoldenGoalBanner(ctx, nowSec, isReplay || state.phase === 'goal' || state.phase === 'fulltime');
  else if (state.scorers.length && ['playing', 'kickoff', 'goal'].includes(state.phase)) drawLiveScorersStrip(ctx, state);

  if (!inOv) drawTacticalRadar(ctx, isReplay ? { ...state, ball, players } : state, nowSec);
  drawControlsHint(ctx, state);
  if (isReplay) drawReplayOverlay(ctx, state.replay, nowSec);
  else if (crowd.banner) drawEventBanner(ctx, crowd.banner);
}

function fillStandRegions(c) {
  const { apronTop: at, apronBottom: ab, apronLeft: al, apronRight: ar } = PITCH;
  c.fillRect(0, 0, CANVAS_W, at); c.fillRect(0, ab, CANVAS_W, CANVAS_H - ab);
  c.fillRect(0, at, al, ab - at); c.fillRect(ar, at, CANVAS_W - ar, ab - at);
}

function drawStaticStandsBase(c) {
  c.fillStyle = '#090f1d'; c.fillRect(0, 0, CANVAS_W, CANVAS_H);
  c.fillStyle = '#121d33'; fillStandRegions(c);
  c.strokeStyle = 'rgba(4,9,18,.72)'; c.lineWidth = 2; c.beginPath();
  for (let y = 14; y < PITCH.apronTop; y += 21) { c.moveTo(0, y); c.lineTo(CANVAS_W, y); }
  for (let y = PITCH.apronBottom + 16; y < CANVAS_H; y += 22) { c.moveTo(0, y); c.lineTo(CANVAS_W, y); }
  for (let x = 16; x < PITCH.apronLeft; x += 22) { c.moveTo(x, PITCH.apronTop); c.lineTo(x, PITCH.apronBottom); }
  for (let x = PITCH.apronRight + 16; x < CANVAS_W; x += 22) { c.moveTo(x, PITCH.apronTop); c.lineTo(x, PITCH.apronBottom); }
  c.stroke();
}

function drawDynamicCrowd(c, crowd, nowSec) {
  if (crowd.celebrationTimer > 0) {
    c.save(); c.globalAlpha = 0.22 + 0.16 * Math.sin(nowSec * 18); c.fillStyle = crowd.celebrationColor; fillStandRegions(c); c.restore();
  }
  const amp = 1.2 + crowd.excitement * 5.2 + (crowd.celebrationTimer > 0 ? 3.2 : 0), boost = 1 + crowd.excitement * 1.9;
  for (const f of crowd.fans) {
    const b = Math.abs(Math.sin(nowSec * f.speed * boost + f.phase)) * amp;
    const fx = f.x + (f.side === 'left' ? b * 0.45 : f.side === 'right' ? -b * 0.45 : 0);
    const fy = f.y - (f.side === 'top' || f.side === 'bottom' ? b : b * 0.5);
    c.fillStyle = f.shirt; c.beginPath(); c.ellipse(fx, fy + 2, 7.2, 4.8, 0, 0, TAU); c.fill();
    if (f.hasScarf && (crowd.excitement > 0.48 || crowd.celebrationTimer > 0)) {
      c.strokeStyle = f.scarfColor; c.lineWidth = 2.4; line(c, fx - 7, fy - 1, fx + 7, fy - 4 - Math.sin(nowSec * 14 + f.phase) * 3);
    }
    circ(c, fx, fy - 2, 3.6, f.skin);
  }
}

function drawPitchSurface(c) {
  const { apronLeft: al, apronRight: ar, apronTop: at, apronBottom: ab, left: pl, right: pr, top: pt, bottom: pb, width: pw, height: ph } = PITCH;
  c.fillStyle = '#1c5c3c'; c.fillRect(al, at, ar - al, ab - at);
  const sw = pw / PITCH.stripes;
  for (let i = 0; i < PITCH.stripes; i++) {
    c.fillStyle = i % 2 === 0 ? '#27764e' : '#358860'; c.fillRect(pl + i * sw, pt, sw + 0.5, ph);
    c.fillStyle = i % 2 === 0 ? 'rgba(232,246,255,.11)' : 'rgba(241,245,249,.19)'; c.fillRect(pl + i * sw, pt, sw + 0.5, ph);
  }
  const bands = [[0, pt, 0, pt + 62, al, at, ar - al, 62 + pt - at, 0.46], [0, pb, 0, pb - 62, al, pb - 62, ar - al, 62 + ab - pb, 0.46], [pl, 0, pl + 56, 0, al, at, 56 + pl - al, ab - at, 0.36], [pr, 0, pr - 56, 0, pr - 56, at, 56 + ar - pr, ab - at, 0.36]];
  for (const [x1, y1, x2, y2, rx, ry, rw, rh, a] of bands) {
    const g = c.createLinearGradient(x1, y1, x2, y2); g.addColorStop(0, `rgba(241,248,255,${a})`); g.addColorStop(1, 'rgba(241,248,255,0)');
    c.fillStyle = g; c.fillRect(rx, ry, rw, rh);
  }
  let s = 9071; const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 56; i++) {
    const px = pl + 16 + rnd() * (pw - 32), py = pt + 14 + rnd() * (ph - 28), rad = 28 + rnd() * 52;
    const e = Math.max(Math.abs(px - PITCH.cx) / (pw * 0.5), Math.abs(py - PITCH.cy) / (ph * 0.5));
    const g = c.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, `rgba(241,248,255,${(0.11 + e * 0.16).toFixed(2)})`); g.addColorStop(1, 'rgba(241,248,255,0)');
    circ(c, px, py, rad, g);
  }
  for (let i = 0; i < 240; i++) circ(c, al + rnd() * (ar - al), at + rnd() * (ab - at), 0.9 + rnd() * 1.9, `rgba(248,250,252,${(0.18 + rnd() * 0.34).toFixed(2)})`);
  c.strokeStyle = 'rgba(224,242,254,.32)'; c.lineWidth = 4; c.strokeRect(al + 3, at + 3, ar - al - 6, ab - at - 6);
}

function drawPerimeterBoards(c) {
  const { apronLeft: al, apronRight: ar, apronTop: at, apronBottom: ab } = PITCH;
  c.strokeStyle = '#070d19'; c.lineWidth = 6; c.strokeRect(al - 2, at - 2, ar - al + 4, ab - at + 4);
  const lbs = ['WINTER CUP', 'SNOW -2C', 'PITCH FEVER', '11-MAN SQUADS', 'GOAL REPLAY', '5v5 KNOCKOUT'], seg = (ar - al) / lbs.length;
  for (let i = 0; i < lbs.length; i++) {
    const bx = al + i * seg, ev = i % 2 === 0;
    c.fillStyle = ev ? '#0c162c' : '#13284a'; c.fillRect(bx, at - 14, seg - 2, 14);
    c.fillStyle = ev ? '#38bdf8' : '#fde047'; c.fillRect(bx, at - 2, seg - 2, 2);
    drawText(c, lbs[i], bx + seg * 0.5, at - 7.5, fnt(800, 9), ev ? '#e0f2fe' : '#fde047');
    c.fillStyle = ev ? '#13284a' : '#0c162c'; c.fillRect(bx, ab, seg - 2, 13);
    c.fillStyle = ev ? '#fde047' : '#38bdf8'; c.fillRect(bx, ab, seg - 2, 1.5);
    drawText(c, lbs[(i + 2) % lbs.length], bx + seg * 0.5, ab + 7, fnt(800, 9), ev ? '#fde047' : '#e0f2fe');
  }
}

function drawPitchMarkings(c) {
  c.save(); c.strokeStyle = c.fillStyle = 'rgba(248,250,252,.94)'; c.lineWidth = 3;
  c.strokeRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);
  line(c, PITCH.cx, PITCH.top, PITCH.cx, PITCH.bottom);
  c.beginPath(); c.arc(PITCH.cx, PITCH.cy, PITCH.centerRadius, 0, TAU); c.stroke();
  const penY = PITCH.cy - PITCH.penaltyHeight / 2, gaY = PITCH.cy - PITCH.goalAreaHeight / 2;
  c.strokeRect(PITCH.left, penY, PITCH.penaltyWidth, PITCH.penaltyHeight);
  c.strokeRect(PITCH.left, gaY, PITCH.goalAreaWidth, PITCH.goalAreaHeight);
  c.strokeRect(PITCH.right - PITCH.penaltyWidth, penY, PITCH.penaltyWidth, PITCH.penaltyHeight);
  c.strokeRect(PITCH.right - PITCH.goalAreaWidth, gaY, PITCH.goalAreaWidth, PITCH.goalAreaHeight);
  const lS = PITCH.left + PITCH.penaltySpotOffset, rS = PITCH.right - PITCH.penaltySpotOffset;
  for (const sx of [PITCH.cx, lS, rS]) circ(c, sx, PITCH.cy, sx === PITCH.cx ? 4.5 : 4, 'rgba(248,250,252,.94)');
  const aa = Math.acos((PITCH.penaltyWidth - PITCH.penaltySpotOffset) / PITCH.penaltyArcRadius);
  c.beginPath(); c.arc(lS, PITCH.cy, PITCH.penaltyArcRadius, -aa, aa); c.stroke();
  c.beginPath(); c.arc(rS, PITCH.cy, PITCH.penaltyArcRadius, Math.PI - aa, Math.PI + aa); c.stroke();
  for (const [cx, cy, a0] of [[PITCH.left, PITCH.top, 0], [PITCH.right, PITCH.top, Math.PI * 0.5], [PITCH.right, PITCH.bottom, Math.PI], [PITCH.left, PITCH.bottom, Math.PI * 1.5]]) {
    c.beginPath(); c.arc(cx, cy, PITCH.cornerRadius, a0, a0 + Math.PI * 0.5); c.stroke();
  }
  c.restore();
}

function drawThroughLane(c, fx, fy, tx, ty, runner, label, alpha, nowSec, active) {
  const pulse = 0.68 + 0.32 * Math.sin(nowSec * (active ? 12 : 9));
  c.save(); c.globalAlpha = alpha;
  c.strokeStyle = `rgba(250,204,21,${(active ? 0.32 : 0.22) * pulse})`; c.lineWidth = active ? 14 : 10; c.lineCap = 'round'; line(c, fx, fy, tx, ty);
  c.strokeStyle = active ? '#fde047' : `rgba(253,224,71,${0.76 + 0.22 * pulse})`; c.lineWidth = 3.6;
  c.setLineDash([13, 7]); c.lineDashOffset = -nowSec * (active ? 64 : 44); line(c, fx, fy, tx, ty); c.setLineDash([]);
  drawArrowHead(c, fx, fy, tx, ty, '#fde047', active ? 11 : 9);
  circ(c, tx, ty, 15 + pulse * 2.5, 'rgba(250,204,21,.18)', '#facc15', 2.6);
  if (runner && Math.hypot(runner.x - tx, runner.y - ty) > 20) {
    c.strokeStyle = 'rgba(254,240,138,.9)'; c.lineWidth = 2.4; c.setLineDash([5, 5]); line(c, runner.x, runner.y, tx, ty); c.setLineDash([]);
    drawArrowHead(c, runner.x, runner.y, tx, ty, '#fde047', 8);
  }
  const lx = active ? (fx + tx) * 0.5 : tx, ly = active ? (fy + ty) * 0.5 - 16 : ty - 26;
  drawBox(c, lx - 48, ly - 9, 96, 18, 6, 'rgba(8,20,42,.92)', '#facc15', 1.5);
  drawText(c, label, lx, ly, fnt(900, 9.5), '#fde047');
  c.restore();
}

function drawPassLaneGuide(c, owner, target, nowSec) {
  const p = 0.65 + 0.35 * Math.sin(nowSec * 8);
  c.save(); c.strokeStyle = `rgba(250,204,21,${0.32 * p + 0.22})`; c.lineWidth = 2.4; c.setLineDash([7, 7]);
  line(c, owner.x, owner.y, target.x, target.y); c.setLineDash([]);
  circ(c, target.x, target.y, target.radius + 6, null, `rgba(250,204,21,${0.52 + 0.3 * p})`, 2.5); c.restore();
}

function drawSetPieceGuides(c, sp, nowSec) {
  const d = sp.kind === 'corner' ? 210 : 230, ex = sp.spotX + Math.cos(sp.aimAngle) * d, ey = sp.spotY + Math.sin(sp.aimAngle) * d;
  const cx = (sp.spotX + ex) * 0.5 + (sp.spotY < PITCH.cy ? 22 : -22), cy = (sp.spotY + ey) * 0.5 - 26;
  c.save(); c.strokeStyle = 'rgba(250,204,21,.88)'; c.lineWidth = 3.2; c.setLineDash([10, 7]); c.lineDashOffset = -nowSec * 45;
  c.beginPath(); c.moveTo(sp.spotX, sp.spotY); c.quadraticCurveTo(cx, cy, ex, ey); c.stroke(); c.setLineDash([]);
  circ(c, ex, ey, 16, 'rgba(250,204,21,.16)', '#fde047', 2.5);
  if (sp.kind === 'freekick' && sp.wallCenter) {
    const wc = sp.wallCenter;
    c.strokeStyle = 'rgba(248,250,252,.85)'; c.lineWidth = 3; c.setLineDash([6, 4]);
    line(c, wc.x - wc.px * 36, wc.y - wc.py * 36, wc.x + wc.px * 36, wc.y + wc.py * 36); c.setLineDash([]);
    drawBox(c, wc.x - 24, wc.y - 44, 48, 16, 5, 'rgba(15,23,42,.88)');
    drawText(c, 'WALL', wc.x, wc.y - 36, fnt(900, 9), '#f8fafc');
  }
  c.restore();
}

function drawPenaltyPitchGuides(c, s, nowSec) {
  if (s.phase !== 'aim' && s.phase !== 'runup') return;
  const sx = PITCH.right - PITCH.penaltySpotOffset, sy = PITCH.cy, p = 0.72 + 0.28 * Math.sin(nowSec * 11);
  c.save(); c.strokeStyle = 'rgba(250,204,21,.45)'; c.lineWidth = 2.5;
  c.strokeRect(PITCH.right - PITCH.penaltyWidth, PITCH.cy - PITCH.penaltyHeight / 2, PITCH.penaltyWidth, PITCH.penaltyHeight);
  if (s.kickerTeam === 'red') {
    const rx = PITCH.right - 2, ry = s.aimY;
    c.strokeStyle = `rgba(250,204,21,${0.72 + 0.25 * p})`; c.lineWidth = 3; c.setLineDash([9, 7]); c.lineDashOffset = -nowSec * 48;
    line(c, sx, sy, rx, ry); c.setLineDash([]);
    circ(c, rx, ry, 15, 'rgba(250,204,21,.22)', '#fde047', 3);
    c.beginPath(); c.moveTo(rx - 20, ry); c.lineTo(rx + 20, ry); c.moveTo(rx, ry - 20); c.lineTo(rx, ry + 20); c.stroke();
    const bx = sx - 78, by = sy - 38, bh = 76;
    drawBox(c, bx - 2, by - 2, 14, bh + 4, 5, 'rgba(10,17,29,.9)');
    const g = c.createLinearGradient(0, by + bh, 0, by); g.addColorStop(0, '#22c55e'); g.addColorStop(0.55, '#facc15'); g.addColorStop(1, '#ef4444');
    c.fillStyle = g; c.fillRect(bx, by + bh - bh * s.power, 10, bh * s.power);
    drawText(c, 'PWR', bx + 5, by - 10, fnt(800, 9), '#fde047');
  } else {
    const gx = PITCH.right - 14, gy = s.keeperTargetY;
    circ(c, gx, gy, 18, 'rgba(56,189,248,.25)', '#38bdf8', 3);
    drawBox(c, gx - 48, gy - 34, 68, 16, 5, 'rgba(10,17,29,.88)');
    drawText(c, 'DIVE ZONE', gx - 14, gy - 26, fnt(800, 9), '#7dd3fc');
  }
  c.restore();
}

function drawArrowHead(c, x1, y1, x2, y2, col, sz) {
  c.save(); c.fillStyle = col; c.translate(x2, y2); c.rotate(Math.atan2(y2 - y1, x2 - x1));
  c.beginPath(); c.moveTo(0, 0); c.lineTo(-sz, -sz * 0.55); c.lineTo(-sz, sz * 0.55); c.closePath(); c.fill(); c.restore();
}

function drawGoal(c, side, ripple, nowSec) {
  const isL = side === 'left', lx = isL ? PITCH.left : PITCH.right, bx = isL ? PITCH.left - PITCH.goalDepth : PITCH.right + PITCH.goalDepth;
  const tY = PITCH.goalTop, bY = PITCH.goalBottom, sh = ripple > 0 ? Math.sin(nowSec * 36) * ripple * 8 * (isL ? -1 : 1) : 0;
  c.save(); c.fillStyle = 'rgba(8,15,29,.32)'; c.fillRect(Math.min(lx, bx), tY, PITCH.goalDepth, PITCH.goalHeight);
  c.strokeStyle = 'rgba(241,245,249,.46)'; c.lineWidth = 1.25;
  for (let i = 1; i <= 5; i++) { const t = i / 5, x = lx + (bx - lx) * t + sh * t; c.beginPath(); c.moveTo(x, tY); c.quadraticCurveTo(x + sh * 0.6, PITCH.cy, x, bY); c.stroke(); }
  for (let j = 1; j < 12; j++) { const y = tY + (PITCH.goalHeight * j) / 12; line(c, lx, y, bx + Math.sin((j / 12) * Math.PI) * sh, y); }
  c.strokeStyle = '#cbd5e1'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(lx, tY); c.lineTo(bx, tY + 4); c.lineTo(bx, bY - 4); c.lineTo(lx, bY); c.stroke();
  c.strokeStyle = '#fff'; c.lineWidth = 5; line(c, lx, tY, lx, bY);
  for (const py of [tY, bY]) { circ(c, lx, py, PITCH.postRadius + 1.5, '#0f172a'); circ(c, lx, py, PITCH.postRadius, '#fff'); }
  c.restore();
}

function drawGroundFX(c, crowd) {
  for (const r of crowd.rings) { c.save(); c.globalAlpha = Math.max(0, r.alpha); circ(c, r.x, r.y, r.radius, null, r.color, 3); c.restore(); }
  for (const p of crowd.particles) { c.save(); c.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.78; circ(c, p.x, p.y, p.r, p.color); c.restore(); }
}

function drawPlayer(c, p, club, isAct, hasBall, input, nowSec) {
  const isGK = p.role === 'GK', pri = isGK ? club.gkJersey : club.jersey, sec = isGK ? club.gkTrim : club.jerseySecondary, sh = isGK ? club.gkShade : club.jerseyShade;
  c.save(); c.translate(p.x, p.y);
  if (isAct) {
    circ(c, 0, 0, (p.radius + 6) * (1 + 0.06 * Math.sin(nowSec * 9)), null, '#facc15', 3);
    circ(c, Math.cos(p.facing) * (p.radius + 13), Math.sin(p.facing) * (p.radius + 13), 3.6, '#facc15');
  }
  if (p.sprintBoostTimer > 0) circ(c, 0, 0, p.radius + 9, null, 'rgba(56,189,248,.85)', 2.6);
  c.fillStyle = 'rgba(4,12,8,.48)'; c.beginPath(); c.ellipse(2, 6, p.diveTimer > 0 ? 22 : 14, p.diveTimer > 0 ? 10 : 9, 0, 0, TAU); c.fill();

  c.save(); c.rotate(p.facing);
  if (isGK && p.diveTimer > 0) { c.strokeStyle = 'rgba(254,240,138,.65)'; c.lineWidth = 2.6; for (const oy of [-8, 0, 8]) line(c, -14, oy, -28, oy); }
  const spd = Math.hypot(p.vx, p.vy), stride = spd > 15 ? Math.sin(p.stridePhase) * 6.5 : 0, kick = p.kickAnim > 0 ? Math.sin((p.kickAnim / 0.28) * Math.PI) * 8 : 0;
  c.fillStyle = '#0f172a'; c.beginPath(); c.ellipse(4 + stride + kick, -6, 5.5, 3.2, 0, 0, TAU); c.ellipse(4 - stride, 6, 5.5, 3.2, 0, 0, TAU); c.fill();
  if (isGK && p.diveTimer > 0) {
    c.fillStyle = '#fef08a'; c.strokeStyle = '#0f172a'; c.lineWidth = 1.6;
    c.beginPath(); c.ellipse(18, -7, 6.8, 4.2, 0, 0, TAU); c.ellipse(18, 7, 6.8, 4.2, 0, 0, TAU); c.fill(); c.stroke();
  }
  const bw = p.diveTimer > 0 ? 17 : 12, bh = p.diveTimer > 0 ? 11 : 15.5;
  c.save(); c.beginPath(); c.ellipse(0, 0, bw, bh, 0, 0, TAU); c.fillStyle = pri; c.fill(); c.clip();
  if (!isGK) {
    if (club.pattern === 'stripes') { c.fillStyle = sec; for (let sy = -14; sy <= 14; sy += 8) c.fillRect(-bw, sy, bw * 2, 3.4); }
    else if (club.pattern === 'hoops') { c.fillStyle = sec; c.fillRect(-10, -bh, 4.5, bh * 2); c.fillRect(1, -bh, 4.5, bh * 2); }
    else if (club.pattern === 'sash') { c.strokeStyle = sec; c.lineWidth = 5; line(c, -bw, -bh, bw, bh); }
    else if (club.pattern === 'halves') { c.fillStyle = sec; c.fillRect(-bw, 0, bw * 2, bh); }
    else { c.strokeStyle = sec; c.lineWidth = 3.2; c.beginPath(); c.moveTo(-3, -bh + 2); c.lineTo(4, 0); c.lineTo(-3, bh - 2); c.stroke(); }
  } else { c.strokeStyle = club.gkTrim; c.lineWidth = 2.6; line(c, -2, -bh + 2, -2, bh - 2); }
  c.fillStyle = sh; c.globalAlpha = 0.35; c.beginPath(); c.arc(-4, 0, bw * 0.78, Math.PI * 0.55, Math.PI * 1.45); c.fill();
  c.restore();

  c.strokeStyle = '#070d19'; c.lineWidth = 2.1; c.beginPath(); c.ellipse(0, 0, bw, bh, 0, 0, TAU); c.stroke();
  circ(c, 4.5, 0, 6.2, p.skin, '#0f172a', 1.6);
  c.fillStyle = p.hair; c.beginPath(); c.arc(3, 0, 5.8, Math.PI * 0.58, Math.PI * 1.42); c.fill();
  c.restore();

  const nx = -Math.cos(p.facing) * 5.2, ny = -Math.sin(p.facing) * 5.2;
  circ(c, nx, ny, 7.6, 'rgba(9,15,29,.88)');
  drawText(c, String(p.number), nx, ny + 0.5, fnt(900, 10), '#fff');

  if (isAct && input) {
    const bx = -17, by = p.radius + 11, sf = p.stamina / 100;
    c.fillStyle = 'rgba(9,15,29,.88)'; c.fillRect(bx - 1, by - 1, 36, 6.5);
    c.fillStyle = p.exhausted ? '#ef4444' : sf > 0.35 ? '#22c55e' : '#f59e0b'; c.fillRect(bx, by, 34 * sf, 4.5);
    if (hasBall && input.shotCharging) {
      const cy = -p.radius - 13, g = c.createLinearGradient(bx, 0, bx + 34, 0);
      g.addColorStop(0, '#facc15'); g.addColorStop(1, '#ef4444');
      c.fillStyle = 'rgba(9,15,29,.92)'; c.fillRect(bx - 1, cy - 1, 36, 6);
      c.fillStyle = g; c.fillRect(bx, cy, 34 * input.shotCharge, 4);
    }
  }
  c.restore();
}

function drawBall(c, b) {
  for (let i = 0; i < b.trail.length; i++) {
    const t = b.trail[i], r = (i + 1) / b.trail.length;
    c.save(); c.globalAlpha = Math.max(0, t.alpha * r * 0.68);
    circ(c, t.x, t.y - t.z * 0.72, b.radius * (0.42 + r * 0.72) * (1 + t.z * 0.014), t.isShot ? '#fde047' : t.isThroughBall ? '#38bdf8' : '#e2e8f0');
    c.restore();
  }
  const z = Math.max(0, b.z), ss = Math.max(0.55, 1 - z * 0.008), dr = Math.max(4, b.radius * (1 + z * 0.016));
  c.save(); c.fillStyle = `rgba(4,12,8,${Math.max(0.22, 0.52 - z * 0.004)})`;
  c.beginPath(); c.ellipse(b.x + 3 + z * 0.25, b.y + 4 + z * 0.14, b.radius * 1.16 * ss, b.radius * 0.8 * ss, 0, 0, TAU); c.fill(); c.restore();

  c.save(); c.translate(b.x, b.y - z * 0.72);
  if (b.isShot || b.isThroughBall || b.z > 6) circ(c, 0, 0, dr + 3.5, null, b.isShot ? 'rgba(254,240,138,.88)' : 'rgba(125,211,252,.85)', 2.6);
  const g = c.createRadialGradient(-dr * 0.3, -dr * 0.3, dr * 0.15, 0, 0, dr);
  g.addColorStop(0, '#fff'); g.addColorStop(0.72, '#f8fafc'); g.addColorStop(1, '#cbd5e1');
  circ(c, 0, 0, dr, g, '#070d19', 2);
  c.rotate(b.rotation); c.fillStyle = '#0f172a';
  drawPentagon(c, 0, 0, dr * 0.38);
  for (let i = 0; i < 5; i++) { const a = (i * TAU) / 5; drawPentagon(c, Math.cos(a) * dr * 0.78, Math.sin(a) * dr * 0.78, dr * 0.24); }
  c.restore();
}

function drawPentagon(c, cx, cy, r) {
  c.beginPath();
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * TAU) / 5; i === 0 ? c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  c.closePath(); c.fill();
}

function drawConfetti(c, crowd) {
  for (const k of crowd.confetti) {
    c.save(); c.globalAlpha = Math.max(0, Math.min(1, k.life / 0.8)); c.translate(k.x, k.y); c.rotate(k.rot);
    c.fillStyle = k.color; c.fillRect(-k.size * 0.5, -k.size * 0.3, k.size, k.size * 0.6); c.restore();
  }
}

function drawNightFloodlights(c, nowSec) {
  c.save();
  const fl = 0.96 + 0.04 * Math.sin(nowSec * 3.1), vig = c.createRadialGradient(PITCH.cx, PITCH.cy, 290, PITCH.cx, PITCH.cy, 740);
  vig.addColorStop(0, 'rgba(255,255,255,0)'); vig.addColorStop(0.75, 'rgba(6,12,26,.14)'); vig.addColorStop(1, 'rgba(4,8,20,.42)');
  c.fillStyle = vig; c.fillRect(0, 0, CANVAS_W, CANVAS_H);
  const tw = [[PITCH.apronLeft - 14, PITCH.apronTop - 16, PITCH.left + 210, PITCH.top + 135], [PITCH.apronRight + 14, PITCH.apronTop - 16, PITCH.right - 210, PITCH.top + 135], [PITCH.apronLeft - 14, PITCH.apronBottom + 16, PITCH.left + 210, PITCH.bottom - 135], [PITCH.apronRight + 14, PITCH.apronBottom + 16, PITCH.right - 210, PITCH.bottom - 135]];
  for (const [x, y, tx, ty] of tw) {
    const dx = tx - x, dy = ty - y, len = Math.hypot(dx, dy) || 1, px = (-dy / len) * 155, py = (dx / len) * 155;
    const cg = c.createLinearGradient(x, y, tx + dx * 0.45, ty + dy * 0.45);
    cg.addColorStop(0, `rgba(224,242,254,${0.24 * fl})`); cg.addColorStop(0.55, `rgba(186,230,253,${0.075 * fl})`); cg.addColorStop(1, 'rgba(186,230,253,0)');
    c.fillStyle = cg; c.beginPath(); c.moveTo(x, y); c.lineTo(tx + dx * 0.45 + px, ty + dy * 0.45 + py); c.lineTo(tx + dx * 0.45 - px, ty + dy * 0.45 - py); c.closePath(); c.fill();
    circ(c, x, y, 11, '#0f172a', '#38bdf8', 1.6);
    const h = c.createRadialGradient(x, y, 2, x, y, 28); h.addColorStop(0, 'rgba(255,255,255,.95)'); h.addColorStop(0.4, 'rgba(186,230,253,.45)'); h.addColorStop(1, 'rgba(186,230,253,0)');
    circ(c, x, y, 28, h); circ(c, x, y, 5, '#fff');
  }
  c.restore();
}

function drawWinterSnow(c, crowd, weather) {
  const g = weather?.gustActive; c.save();
  for (const f of crowd.snow) {
    if (g) { c.strokeStyle = `rgba(224,242,254,${Math.min(0.88, f.alpha + 0.3)})`; c.lineWidth = f.r * 0.9; line(c, f.x, f.y, f.x - weather.vx * 0.055, f.y - (f.vy + weather.vy * 0.55) * 0.055); }
    else circ(c, f.x, f.y, f.r, `rgba(224,242,254,${f.alpha})`);
  }
  c.restore();
}

function drawActivePlayerHUD(c, state) {
  const p = getPlayerById(state.players, state.activeHumanId);
  if (!p) return;
  const club = state.clubs.red, sf = Math.max(0, Math.min(1, p.stamina / 100));
  const pwr = state.input?.shotCharging ? state.input.shotCharge : (state.ball.isShot ? 0.85 : 0);
  c.save();
  drawBox(c, 12, 8, 252, 60, 10, BG, club.badge, 1.8);
  c.fillStyle = club.jersey; c.fillRect(18, 15, 5, 46);
  drawText(c, `${club.short} • ${state.formation} • ${p.role}`, 31, 20, fnt(800, 9.5), '#93c5fd', 'left');
  drawText(c, `YOU: ${p.name} #${p.number}`, 31, 36, fnt(900, 13.5), '#fde047', 'left');
  drawText(c, 'STA', 31, 54, fnt(800, 8.5), '#cbd5e1', 'left');
  c.fillStyle = 'rgba(30,41,59,.95)'; c.fillRect(54, 50.5, 86, 6.5);
  c.fillStyle = p.exhausted ? '#ef4444' : sf > 0.35 ? '#22c55e' : '#f59e0b'; c.fillRect(54, 50.5, 86 * sf, 6.5);
  drawText(c, 'PWR', 150, 54, fnt(800, 8.5), '#fde047', 'left');
  c.fillStyle = 'rgba(30,41,59,.95)'; c.fillRect(176, 50.5, 76, 6.5);
  if (pwr > 0) { const g = c.createLinearGradient(176, 0, 252, 0); g.addColorStop(0, '#facc15'); g.addColorStop(1, '#ef4444'); c.fillStyle = g; c.fillRect(176, 50.5, 76 * pwr, 6.5); }
  c.restore();
}

function drawClubCrest(c, x, y, club) {
  c.save(); c.translate(x, y);
  c.beginPath(); c.moveTo(0, -9); c.lineTo(8, -6); c.lineTo(7, 3); c.lineTo(0, 9); c.lineTo(-7, 3); c.lineTo(-8, -6); c.closePath();
  c.fillStyle = club.jersey; c.fill(); c.strokeStyle = club.trim; c.lineWidth = 1.5; c.stroke();
  c.fillStyle = club.jerseySecondary; c.fillRect(-2, -6, 4, 12); c.restore();
}

function drawScoreboard(c, state) {
  const rc = state.clubs.red, bc = state.clubs.blue, bw = 588, bh = 54, x = (CANVAS_W - bw) / 2, y = 10;
  c.save();
  drawBox(c, x, y, bw, bh, 12, 'rgba(7,13,25,.95)', state.goldenGoal ? '#facc15' : 'rgba(125,211,252,.35)', 2);
  drawBox(c, x + 6, y + 6, 172, 42, 8, rc.jersey); drawClubCrest(c, x + 22, y + 27, rc);
  drawText(c, rc.name, x + 104, y + 28, fnt(900, 14), '#fff');
  drawText(c, String(state.phase === 'penalty' && state.shootout ? state.shootout.redScore : state.score.red), x + 204, y + 28, fnt(900, 30), '#fff');
  drawBox(c, x + 230, y + 6, 128, 42, 8, '#13223b');
  const secs = Math.ceil(Math.max(0, state.clockRemaining));
  const clk = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
  drawText(c, clk, x + 294, y + 23, fnt(900, 22), !state.goldenGoal && secs <= 15 && state.phase === 'playing' ? '#f87171' : '#fde047');
  const sub = state.phase === 'penalty' ? 'PENALTIES • 5' : state.goldenGoal ? 'GOLDEN GOAL • SD' : state.tournament ? `${getRoundBannerLabel(state.tournament)} • 1ST TO 3` : 'WINTER CUP • 1ST TO 3';
  drawText(c, sub, x + 294, y + 40, fnt(800, 8.5), state.goldenGoal ? '#fde047' : '#93c5fd');
  drawText(c, String(state.phase === 'penalty' && state.shootout ? state.shootout.blueScore : state.score.blue), x + 384, y + 28, fnt(900, 30), '#fff');
  drawBox(c, x + bw - 178, y + 6, 172, 42, 8, bc.jersey); drawClubCrest(c, x + bw - 22, y + 27, bc);
  drawText(c, bc.name, x + bw - 104, y + 28, fnt(900, 14), '#fff');
  const diff = getDifficultyConfig(state.difficulty), dc = state.difficulty === 'amateur' ? '#4ade80' : state.difficulty === 'worldclass' ? '#f87171' : '#fde047', dx = x + bw + 8, dy = y + 6;
  drawBox(c, dx, dy, 104, 42, 10, BG, 'rgba(125,211,252,.35)', 1.6);
  drawText(c, 'DIFFICULTY', dx + 52, dy + 13, fnt(800, 8), '#93c5fd');
  drawText(c, diff.label, dx + 52, dy + 29, fnt(900, 10.5), dc);
  c.restore();
}

function drawLiveScorersStrip(c, state) {
  const txt = state.scorers.slice(-3).map((g) => `${g.name} #${g.number} ${g.minute}'`).join('  •  '), w = Math.min(540, Math.max(210, txt.length * 7.2 + 34));
  c.save(); drawBox(c, (CANVAS_W - w) / 2, 68, w, 22, 7, 'rgba(7,13,25,.9)', 'rgba(250,204,21,.45)', 1.2);
  drawText(c, txt, CANVAS_W / 2, 79.5, fnt(800, 10.5), '#fde047'); c.restore();
}

function drawGoldenGoalBanner(c, nowSec, won = false) {
  c.save(); drawBox(c, (CANVAS_W - 360) / 2, 69, 360, 26, 9, 'rgba(30,20,4,.94)', `rgba(250,204,21,${0.72 + 0.28 * Math.sin(nowSec * 8)})`, 2);
  drawText(c, won ? 'GOLDEN GOAL WINNER!' : 'GOLDEN GOAL — NEXT GOAL WINS', CANVAS_W / 2, 82.5, fnt(900, 12), '#fde047'); c.restore();
}

function drawPenaltyHUD(c, s, nowSec) {
  const w = 540, x = (CANVAS_W - w) / 2, y = 70, slots = Math.max(5, s.redKicks.length, s.blueKicks.length);
  c.save(); drawBox(c, x, y, w, 48, 10, 'rgba(8,16,32,.94)', '#facc15', 2);
  for (let i = 0; i < slots; i++) {
    drawPenaltyPip(c, x + 32 + i * 24, y + 24, s.redKicks[i], s.kickerTeam === 'red' && i === s.redKicks.length, nowSec);
    drawPenaltyPip(c, x + w - 32 - (slots - 1 - i) * 24, y + 24, s.blueKicks[i], s.kickerTeam === 'blue' && i === s.blueKicks.length, nowSec);
  }
  drawText(c, s.round > 5 ? `SUDDEN DEATH • RD ${s.round}` : `PENALTY SHOOTOUT • RD ${s.round}/5`, CANVAS_W / 2, y + 16, fnt(900, 11), '#fde047');
  drawText(c, s.kickerTeam === 'red' ? 'YOUR KICK: W/S AIM • HOLD Z / SPACE TO SHOOT' : 'YOUR KEEPER: W/S PICK CORNER • SPACE TO DIVE', CANVAS_W / 2, y + 34, fnt(800, 10), '#e0f2fe');
  c.restore();
}

function drawPenaltyPip(c, cx, cy, st, isCur, nowSec) {
  circ(c, cx, cy, 8, st === 'goal' ? '#22c55e' : st === 'miss' ? '#ef4444' : 'rgba(30,41,59,.9)',
    st === 'goal' ? '#dcfce7' : st === 'miss' ? '#fee2e2' : (isCur && Math.sin(nowSec * 10) > 0 ? '#facc15' : '#475569'), isCur ? 2.5 : 1.5);
}

function drawSetPieceHUD(c, sp, clubs) {
  const cl = clubs[sp.team];
  c.save(); drawBox(c, (CANVAS_W - 470) / 2, 70, 470, 42, 10, 'rgba(8,16,32,.94)', '#38bdf8', 2);
  drawText(c, sp.kind === 'corner' ? `CORNER KICK — ${cl.name}` : `DIRECT FREE KICK — ${cl.name}`, CANVAS_W / 2, 84, fnt(900, 12), '#fde047');
  drawText(c, sp.team === 'red' ? 'WASD/Arrows: Aim Delivery  •  X/Space: Whipped Cross  •  Z: Curved Shot' : `${cl.name} lining up set piece...`, CANVAS_W / 2, 100, fnt(700, 10), '#e0f2fe');
  c.restore();
}

function drawControlsHint(c, state) {
  const txt = state.phase === 'penalty' ? `W/S or Arrows: Aim / Dive  •  Z / Space: Kick or Dive  •  P: Pause  •  M: ${state.muted ? 'Unmute' : 'Mute'}`
    : `WASD/Arrows: Move  •  Shift: Sprint  •  X/Space: Pass  •  L/C: Through-Ball  •  Z: Shoot  •  P: Pause  •  M: ${state.muted ? 'Unmute' : 'Mute'}`;
  c.save(); drawBox(c, CANVAS_W / 2 - 400, CANVAS_H - 30, 800, 22, 6, 'rgba(7,13,25,.88)');
  drawText(c, txt, CANVAS_W / 2, CANVAS_H - 19, fnt(700, 11), '#cbd5e1'); c.restore();
}

function drawEventBanner(c, b) {
  const prog = 1 - b.timer / b.maxTimer, sc = prog < 0.12 ? 0.72 + (prog / 0.12) * 0.34 : 1;
  c.save(); c.globalAlpha = Math.max(0, Math.min(1, b.timer < 0.3 ? b.timer / 0.3 : 1));
  c.translate(CANVAS_W / 2, PITCH.cy - 92); c.scale(sc, sc);
  const w = Math.max(460, Math.min(620, b.title.length * 22 + 90));
  drawBox(c, -w / 2, -48, w, 96, 16, BG, b.color, 4);
  drawText(c, b.title, 0, -10, fnt(900, b.title.length > 14 ? 28 : 40), '#fde047', 'center', w - 36);
  if (b.subtitle) drawText(c, b.subtitle, 0, 26, fnt(800, 15), '#fff');
  c.restore();
}
