// Day-match 2D stadium renderer: stands, crowd, marked pitch, goals, kits, ball arc, HUD, and FX.

import { CANVAS_W, CANVAS_H, PITCH } from './pitch.js';
import { getPlayerById } from './players.js';

const TEAM_COLORS = {
  red: {
    jersey: '#dc2626',
    jerseyShade: '#991b1b',
    trim: '#ffffff',
    gkJersey: '#84cc16',
    gkShade: '#4d7c0f',
    gkTrim: '#14532d',
    badge: '#ef4444',
    name: 'CRIMSON FC',
    short: 'RED',
  },
  blue: {
    jersey: '#2563eb',
    jerseyShade: '#1d4ed8',
    trim: '#ffffff',
    gkJersey: '#f59e0b',
    gkShade: '#b45309',
    gkTrim: '#451a03',
    badge: '#3b82f6',
    name: 'AZURE UTD',
    short: 'BLU',
  },
};

export function renderFrame(ctx, state, nowSec) {
  const { ball, players, crowd, activeHumanId, passPreviewTarget, input } = state;

  ctx.save();
  const shake = crowd.getShakeOffset();
  ctx.translate(shake.x, shake.y);

  // 1. Stadium stands & animated crowd
  drawStadiumStands(ctx, crowd, nowSec);

  // 2. Pitch turf, mowing stripes, markings, and perimeter boards
  drawPitchSurface(ctx);
  drawPerimeterBoards(ctx);
  drawPitchMarkings(ctx);

  // 3. Passing lane indicator (visible when human holds the ball)
  const owner = getPlayerById(players, ball.ownerId);
  if (owner && owner.id === activeHumanId && passPreviewTarget && state.phase === 'playing') {
    drawPassLaneGuide(ctx, owner, passPreviewTarget, nowSec);
  }

  // 4. Turf dust & kick shockwave rings
  drawGroundFX(ctx, crowd);

  // 5. Players (sorted by Y for clean top-down overlap)
  const sorted = [...players].sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    const isActive = p.id === activeHumanId;
    const hasBall = ball.ownerId === p.id;
    drawPlayer(ctx, p, isActive, hasBall, input, nowSec);
  }

  // 6. Ball trail, ground shadow, and 2.5D lofted soccer ball
  drawBall(ctx, ball);

  // 7. Goals drawn over pitch/ball edge so crossbar & top netting frame shots naturally
  drawGoal(ctx, 'left', crowd.netRipple.left, nowSec);
  drawGoal(ctx, 'right', crowd.netRipple.right, nowSec);

  // 8. Confetti & stadium sunlight atmosphere
  drawConfetti(ctx, crowd);
  drawDaylightWash(ctx);

  ctx.restore();

  // 9. Broadcast scoreboard, clock, bottom control strip, and goal/event banners (unshaken)
  drawScoreboard(ctx, state);
  drawControlsHint(ctx, state.muted);
  if (crowd.banner) {
    drawEventBanner(ctx, crowd.banner);
  }
}

function drawStadiumStands(ctx, crowd, nowSec) {
  // Concrete tiered bowl background
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Tier steps
  ctx.fillStyle = '#273549';
  ctx.fillRect(0, 0, CANVAS_W, PITCH.apronTop);
  ctx.fillRect(0, PITCH.apronBottom, CANVAS_W, CANVAS_H - PITCH.apronBottom);
  ctx.fillRect(0, PITCH.apronTop, PITCH.apronLeft, PITCH.apronBottom - PITCH.apronTop);
  ctx.fillRect(PITCH.apronRight, PITCH.apronTop, CANVAS_W - PITCH.apronRight, PITCH.apronBottom - PITCH.apronTop);

  // Subtle horizontal/vertical bench lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 2;
  for (let y = 14; y < PITCH.apronTop; y += 21) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(CANVAS_W, y);
    ctx.stroke();
  }
  for (let y = PITCH.apronBottom + 16; y < CANVAS_H; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(CANVAS_W, y);
    ctx.stroke();
  }
  for (let x = 16; x < PITCH.apronLeft; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, PITCH.apronTop);
    ctx.lineTo(x, PITCH.apronBottom);
    ctx.stroke();
  }
  for (let x = PITCH.apronRight + 16; x < CANVAS_W; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, PITCH.apronTop);
    ctx.lineTo(x, PITCH.apronBottom);
    ctx.stroke();
  }

  // Cheer flash halo in the stands during a goal
  if (crowd.celebrationTimer > 0) {
    const pulse = 0.22 + 0.16 * Math.sin(nowSec * 18);
    ctx.fillStyle = crowd.celebrationTeam === 'red'
      ? `rgba(239, 68, 68, ${pulse})`
      : `rgba(59, 130, 246, ${pulse})`;
    ctx.fillRect(0, 0, CANVAS_W, PITCH.apronTop);
    ctx.fillRect(0, PITCH.apronBottom, CANVAS_W, CANVAS_H - PITCH.apronBottom);
    ctx.fillRect(0, PITCH.apronTop, PITCH.apronLeft, PITCH.apronBottom - PITCH.apronTop);
    ctx.fillRect(PITCH.apronRight, PITCH.apronTop, CANVAS_W - PITCH.apronRight, PITCH.apronBottom - PITCH.apronTop);
  }

  // Animated fans
  const amp = 1.1 + crowd.excitement * 5.2 + (crowd.celebrationTimer > 0 ? 3.2 : 0);
  const speedBoost = 1 + crowd.excitement * 1.9;

  for (const fan of crowd.fans) {
    const wave = Math.sin(nowSec * fan.speed * speedBoost + fan.phase);
    const bounce = Math.abs(wave) * amp;
    const fx = fan.x + (fan.side === 'left' ? bounce * 0.45 : fan.side === 'right' ? -bounce * 0.45 : 0);
    const fy = fan.y - (fan.side === 'top' || fan.side === 'bottom' ? bounce : bounce * 0.5);

    // Seat shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.beginPath();
    ctx.ellipse(fan.x, fan.y + 5, 6.5, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shoulders / shirt
    ctx.fillStyle = fan.shirt;
    ctx.beginPath();
    ctx.ellipse(fx, fy + 2, 7.2, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Waving scarf when excited or celebrating
    if (fan.hasScarf && (crowd.excitement > 0.55 || crowd.celebrationTimer > 0)) {
      ctx.strokeStyle = fan.scarfColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(fx - 7, fy - 1);
      ctx.lineTo(fx + 7, fy - 4 - Math.sin(nowSec * 14 + fan.phase) * 3);
      ctx.stroke();
    }

    // Head
    ctx.fillStyle = fan.skin;
    ctx.beginPath();
    ctx.arc(fx, fy - 2, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPitchSurface(ctx) {
  // Outer turf apron
  ctx.fillStyle = '#24753d';
  ctx.fillRect(
    PITCH.apronLeft,
    PITCH.apronTop,
    PITCH.apronRight - PITCH.apronLeft,
    PITCH.apronBottom - PITCH.apronTop
  );

  // Alternating mowed stripes inside the pitch
  const stripeW = PITCH.width / PITCH.stripes;
  for (let i = 0; i < PITCH.stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2e8b47' : '#359c50';
    ctx.fillRect(PITCH.left + i * stripeW, PITCH.top, stripeW + 0.5, PITCH.height);
  }

  // Subtle top/bottom apron mower cut
  ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
  ctx.fillRect(PITCH.apronLeft, PITCH.apronTop, PITCH.apronRight - PITCH.apronLeft, 10);
  ctx.fillRect(PITCH.apronLeft, PITCH.apronBottom - 10, PITCH.apronRight - PITCH.apronLeft, 10);
}

function drawPerimeterBoards(ctx) {
  const { apronLeft: al, apronRight: ar, apronTop: at, apronBottom: ab } = PITCH;

  // Stadium barrier border
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.strokeRect(al - 2, at - 2, ar - al + 4, ab - at + 4);

  // Top advertising boards
  const labels = ['PITCH FEVER', '5v5 CUP', 'MATCHDAY', 'STADIUM LIVE', 'PITCH FEVER', '5v5 CUP'];
  const segW = (ar - al) / labels.length;
  for (let i = 0; i < labels.length; i++) {
    const bx = al + i * segW;
    ctx.fillStyle = i % 2 === 0 ? '#0f172a' : '#1e3a5f';
    ctx.fillRect(bx, at - 14, segW - 2, 14);
    ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#e2e8f0';
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[i], bx + segW * 0.5, at - 7);
  }

  // Bottom advertising boards
  for (let i = 0; i < labels.length; i++) {
    const bx = al + i * segW;
    ctx.fillStyle = i % 2 === 0 ? '#1e3a5f' : '#0f172a';
    ctx.fillRect(bx, ab, segW - 2, 13);
    ctx.fillStyle = i % 2 === 0 ? '#e2e8f0' : '#facc15';
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[(i + 2) % labels.length], bx + segW * 0.5, ab + 6.5);
  }
}

function drawPitchMarkings(ctx) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 3;

  // Outer touchlines & goal lines
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(PITCH.cx, PITCH.top);
  ctx.lineTo(PITCH.cx, PITCH.bottom);
  ctx.stroke();

  // Centre circle & spot
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, PITCH.centerRadius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Left penalty box & 6-yard goal box
  const penY = PITCH.cy - PITCH.penaltyHeight / 2;
  const gaY = PITCH.cy - PITCH.goalAreaHeight / 2;
  ctx.strokeRect(PITCH.left, penY, PITCH.penaltyWidth, PITCH.penaltyHeight);
  ctx.strokeRect(PITCH.left, gaY, PITCH.goalAreaWidth, PITCH.goalAreaHeight);

  // Right penalty box & 6-yard goal box
  ctx.strokeRect(PITCH.right - PITCH.penaltyWidth, penY, PITCH.penaltyWidth, PITCH.penaltyHeight);
  ctx.strokeRect(PITCH.right - PITCH.goalAreaWidth, gaY, PITCH.goalAreaWidth, PITCH.goalAreaHeight);

  // Penalty spots
  const leftSpotX = PITCH.left + PITCH.penaltySpotOffset;
  const rightSpotX = PITCH.right - PITCH.penaltySpotOffset;
  ctx.beginPath();
  ctx.arc(leftSpotX, PITCH.cy, 3.8, 0, Math.PI * 2);
  ctx.arc(rightSpotX, PITCH.cy, 3.8, 0, Math.PI * 2);
  ctx.fill();

  // Penalty arcs (outside the 18-yard box)
  const arcAngle = Math.acos((PITCH.penaltyWidth - PITCH.penaltySpotOffset) / PITCH.penaltyArcRadius);
  ctx.beginPath();
  ctx.arc(leftSpotX, PITCH.cy, PITCH.penaltyArcRadius, -arcAngle, arcAngle);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(rightSpotX, PITCH.cy, PITCH.penaltyArcRadius, Math.PI - arcAngle, Math.PI + arcAngle);
  ctx.stroke();

  // Four corner arcs
  const cr = PITCH.cornerRadius;
  ctx.beginPath();
  ctx.arc(PITCH.left, PITCH.top, cr, 0, Math.PI * 0.5);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(PITCH.right, PITCH.top, cr, Math.PI * 0.5, Math.PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(PITCH.right, PITCH.bottom, cr, Math.PI, Math.PI * 1.5);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(PITCH.left, PITCH.bottom, cr, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();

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

  // Subtle shaded interior inside the goal box
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.fillRect(Math.min(lineX, backX), topY, PITCH.goalDepth, PITCH.goalHeight);

  // Cross-hatched net mesh with ripple wave
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.42)';
  ctx.lineWidth = 1.2;

  const stepsX = 5;
  for (let i = 1; i <= stepsX; i++) {
    const t = i / stepsX;
    const x = lineX + (backX - lineX) * t + rippleShift * t;
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.quadraticCurveTo(x + rippleShift * 0.6, PITCH.cy, x, botY);
    ctx.stroke();
  }

  const stepsY = 12;
  for (let j = 1; j < stepsY; j++) {
    const y = topY + (PITCH.goalHeight * j) / stepsY;
    const wave = Math.sin((j / stepsY) * Math.PI) * rippleShift;
    ctx.beginPath();
    ctx.moveTo(lineX, y);
    ctx.lineTo(backX + wave, y);
    ctx.stroke();
  }

  // Outer back-frame stanchions
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(lineX, topY);
  ctx.lineTo(backX, topY + 4);
  ctx.lineTo(backX, botY - 4);
  ctx.lineTo(lineX, botY);
  ctx.stroke();

  // Bright white goalposts & crossbar line
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(lineX, topY);
  ctx.lineTo(lineX, botY);
  ctx.stroke();

  // Metal post caps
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

function drawPassLaneGuide(ctx, owner, target, nowSec) {
  ctx.save();
  const pulse = 0.65 + 0.35 * Math.sin(nowSec * 8);

  // Dashed tactical passing lane
  ctx.strokeStyle = `rgba(250, 204, 21, ${0.42 * pulse + 0.28})`;
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 7]);
  ctx.beginPath();
  ctx.moveTo(owner.x, owner.y);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Soft target ring under receiver
  ctx.strokeStyle = `rgba(250, 204, 21, ${0.58 + 0.35 * pulse})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(target.x, target.y, target.radius + 7, 0, Math.PI * 2);
  ctx.stroke();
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
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.75;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawPlayer(ctx, p, isActive, hasBall, input, nowSec) {
  const palette = TEAM_COLORS[p.team];
  const isGK = p.role === 'GK';
  const primary = isGK ? palette.gkJersey : palette.jersey;
  const shade = isGK ? palette.gkShade : palette.jerseyShade;
  const trim = isGK ? palette.gkTrim : palette.trim;

  ctx.save();
  ctx.translate(p.x, p.y);

  // Active human player ring + directional arrow
  if (isActive) {
    const pulse = 1 + 0.06 * Math.sin(nowSec * 9);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, (p.radius + 6) * pulse, 0, Math.PI * 2);
    ctx.stroke();

    // Aim pointer chevron
    const ax = Math.cos(p.facing) * (p.radius + 13);
    const ay = Math.sin(p.facing) * (p.radius + 13);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(ax, ay, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ground drop shadow
  ctx.fillStyle = 'rgba(10, 20, 12, 0.38)';
  ctx.beginPath();
  ctx.ellipse(2, 6, p.diveTimer > 0 ? 20 : 14, p.diveTimer > 0 ? 10 : 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rotate body toward facing direction
  ctx.save();
  ctx.rotate(p.facing);

  const speed = Math.hypot(p.vx, p.vy);
  const stride = speed > 15 ? Math.sin(p.stridePhase) * 6.5 : 0;
  const kickExt = p.kickAnim > 0 ? Math.sin((p.kickAnim / 0.28) * Math.PI) * 8 : 0;

  // Cleats / animated feet
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.ellipse(4 + stride + kickExt, -6, 5.5, 3.2, 0, 0, Math.PI * 2);
  ctx.ellipse(4 - stride, 6, 5.5, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Goalkeeper outstretched gloves during dive
  if (isGK && p.diveTimer > 0) {
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(15, -7, 6, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(15, 7, 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Rounded athletic shoulders / torso
  const bodyW = p.diveTimer > 0 ? 15 : 11.5;
  const bodyH = p.diveTimer > 0 ? 11.5 : 15;

  ctx.fillStyle = primary;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, bodyW, bodyH, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Kit trim stripe on shoulders
  ctx.strokeStyle = trim;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-2, -bodyH + 2.5);
  ctx.lineTo(-2, bodyH - 2.5);
  ctx.stroke();

  // Subtle back shadow crescent
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.arc(-3, 0, bodyW * 0.72, Math.PI * 0.55, Math.PI * 1.45);
  ctx.fill();

  // Head (shifted slightly forward in facing direction)
  ctx.fillStyle = p.skin;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(4.5, 0, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair cap
  ctx.fillStyle = p.hair;
  ctx.beginPath();
  ctx.arc(3.0, 0, 5.8, Math.PI * 0.58, Math.PI * 1.42);
  ctx.fill();

  ctx.restore();

  // Crisp upright jersey number badge placed cleanly on the player's back (opposite head)
  const numX = -Math.cos(p.facing) * 5.2;
  const numY = -Math.sin(p.facing) * 5.2;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  ctx.beginPath();
  ctx.arc(numX, numY, 7.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), numX, numY + 0.5);

  // Stamina bar under active human player (and shot charge bar when holding Z)
  if (isActive) {
    const barW = 34;
    const barH = 4.5;
    const bx = -barW / 2;
    const by = p.radius + 11;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);

    const stamFrac = p.stamina / 100;
    ctx.fillStyle = p.exhausted ? '#ef4444' : stamFrac > 0.35 ? '#22c55e' : '#f59e0b';
    ctx.fillRect(bx, by, barW * stamFrac, barH);

    // Shot power charge gauge right above the player when charging a shot
    if (hasBall && input.shotCharging) {
      const cy = -p.radius - 13;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(bx - 1, cy - 1, barW + 2, 6);
      const grad = ctx.createLinearGradient(bx, 0, bx + barW, 0);
      grad.addColorStop(0, '#facc15');
      grad.addColorStop(1, '#ef4444');
      ctx.fillStyle = grad;
      ctx.fillRect(bx, cy, barW * input.shotCharge, 4);
    }
  }

  ctx.restore();
}

function drawBall(ctx, ball) {
  // 1. Velocity trail (bright golden/white streak so fast shots pop visually)
  for (let i = 0; i < ball.trail.length; i++) {
    const t = ball.trail[i];
    const ratio = (i + 1) / ball.trail.length;
    const r = ball.radius * (0.4 + ratio * 0.65) * (1 + t.z * 0.013);
    ctx.save();
    ctx.globalAlpha = Math.max(0, t.alpha * ratio * 0.62);
    ctx.fillStyle = t.isShot ? '#fde047' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(t.x, t.y - t.z * 0.72, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Ground shadow (stays on grass while ball rises vertically)
  const z = Math.max(0, ball.z);
  const heightScale = 1 + z * 0.015;
  const shadowScale = Math.max(0.55, 1 - z * 0.008);
  ctx.save();
  ctx.fillStyle = `rgba(10, 22, 12, ${Math.max(0.18, 0.45 - z * 0.004)})`;
  ctx.beginPath();
  ctx.ellipse(
    ball.x + 3 + z * 0.25,
    ball.y + 4 + z * 0.14,
    ball.radius * 1.12 * shadowScale,
    ball.radius * 0.78 * shadowScale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.restore();

  // 3. Classic high-contrast soccer ball (lifted by z and scaled up for visual arc!)
  const drawX = ball.x;
  const drawY = ball.y - z * 0.72;
  const drawR = Math.max(3, ball.radius * heightScale);

  ctx.save();
  ctx.translate(drawX, drawY);

  // Subtle glow ring on rising shots so the ball is unmistakable mid-flight
  if (ball.isShot || ball.z > 8) {
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.75)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, drawR + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  // White sphere with soft daylight shading
  const grad = ctx.createRadialGradient(-drawR * 0.3, -drawR * 0.3, drawR * 0.15, 0, 0, drawR);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.75, '#f1f5f9');
  grad.addColorStop(1, '#cbd5e1');

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, drawR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rotating black pentagon pattern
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

function drawDaylightWash(ctx) {
  // Subtle warm sunbeam across the pitch from top-left for broadcast richness
  const grad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
  grad.addColorStop(0, 'rgba(255, 250, 220, 0.08)');
  grad.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0.14)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
}

function drawScoreboard(ctx, state) {
  const barW = 540;
  const barH = 54;
  const x = (CANVAS_W - barW) / 2;
  const y = 12;

  ctx.save();

  // Shadowed broadcast pill
  ctx.fillStyle = 'rgba(10, 17, 29, 0.94)';
  roundRect(ctx, x, y, barW, barH, 12);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, barW, barH, 12);
  ctx.stroke();

  // Red team accent wing
  ctx.fillStyle = '#dc2626';
  roundRect(ctx, x + 6, y + 6, 152, barH - 12, 8);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CRIMSON FC', x + 82, y + barH / 2 + 1);

  // Red score
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(String(state.score.red), x + 184, y + barH / 2 + 1);

  // Center clock box
  ctx.fillStyle = '#1e293b';
  roundRect(ctx, x + 210, y + 6, 120, barH - 12, 8);
  ctx.fill();

  const secs = Math.ceil(Math.max(0, state.clockRemaining));
  const mm = String(Math.floor(secs / 60)).padStart(2, '0');
  const ss = String(secs % 60).padStart(2, '0');

  ctx.fillStyle = secs <= 15 && state.phase === 'playing' ? '#f87171' : '#facc15';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText(`${mm}:${ss}`, x + 270, y + 23);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '800 9px system-ui, sans-serif';
  ctx.fillText('FIRST TO 3', x + 270, y + 40);

  // Blue score
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(String(state.score.blue), x + 356, y + barH / 2 + 1);

  // Blue team accent wing
  ctx.fillStyle = '#2563eb';
  roundRect(ctx, x + barW - 158, y + 6, 152, barH - 12, 8);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.fillText('AZURE UTD', x + barW - 82, y + barH / 2 + 1);

  ctx.restore();
}

function drawControlsHint(ctx, muted) {
  const text = `WASD/Arrows: Move  •  Shift: Sprint  •  Space/X: Pass  •  Z: Shoot (Hold)  •  P: Pause  •  M: ${muted ? 'Unmute' : 'Mute'}`;
  ctx.save();
  ctx.fillStyle = 'rgba(10, 17, 29, 0.84)';
  roundRect(ctx, CANVAS_W / 2 - 335, CANVAS_H - 30, 670, 22, 6);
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

  // Banner ribbon
  ctx.fillStyle = 'rgba(10, 17, 29, 0.92)';
  roundRect(ctx, -210, -48, 420, 96, 16);
  ctx.fill();

  ctx.strokeStyle = banner.color;
  ctx.lineWidth = 4;
  roundRect(ctx, -210, -48, 420, 96, 16);
  ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(banner.title, 0, -10);

  if (banner.subtitle) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 16px system-ui, sans-serif';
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
