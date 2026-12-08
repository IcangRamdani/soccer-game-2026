// Set pieces: Corner Kicks and Direct Free Kicks with defensive wall, aim arc, and box positioning.

import { PITCH, getGoalCenter, clampPlayerToField } from './pitch.js';
import { launchBall } from './physics.js';
import { getPlayerById } from './players.js';

export function createSetPiece(kind, team, spotX, spotY, players, ball) {
  const oppTeam = team === 'red' ? 'blue' : 'red';
  const oppGoal = getGoalCenter(oppTeam);
  const attackDir = team === 'red' ? 1 : -1;

  // Pick kicker (best outfield midfielder/forward on attacking team)
  const outfield = players.filter((p) => p.team === team && p.role !== 'GK');
  const kicker = outfield.find((p) => p.role === 'MID') || outfield[0];

  // Clamp spot cleanly inside pitch
  const clampedX = Math.max(PITCH.left + 8, Math.min(PITCH.right - 8, spotX));
  const clampedY = Math.max(PITCH.top + 8, Math.min(PITCH.bottom - 8, spotY));

  // Initial aim angle points toward goal mouth or penalty spot
  let aimTargetX = oppGoal.x;
  let aimTargetY = oppGoal.y;
  if (kind === 'corner') {
    aimTargetX = oppGoal.x - attackDir * 92;
    aimTargetY = PITCH.cy + (clampedY < PITCH.cy ? 18 : -18);
  }
  const baseAngle = Math.atan2(aimTargetY - clampedY, aimTargetX - clampedX);

  const sp = {
    kind, // 'corner' | 'freekick'
    team,
    spotX: clampedX,
    spotY: clampedY,
    kickerId: kicker.id,
    aimAngle: baseAngle,
    minAngle: baseAngle - 0.72,
    maxAngle: baseAngle + 0.72,
    power: 0.74,
    timer: team === 'red' ? 7.5 : 1.15,
    wallIds: [],
    wallCenter: null,
  };

  // Position ball at set-piece spot
  ball.x = clampedX;
  ball.y = clampedY;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.ownerId = null;
  ball.isShot = false;
  ball.isThroughBall = false;
  ball.passTargetId = null;
  ball.trail.length = 0;

  // Place kicker slightly behind ball along aim vector
  kicker.x = clampedX - Math.cos(baseAngle) * 24;
  kicker.y = clampedY - Math.sin(baseAngle) * 24;
  kicker.vx = 0;
  kicker.vy = 0;
  kicker.facing = baseAngle;
  kicker.diveTimer = 0;
  clampPlayerToField(kicker, kicker.radius);

  // Arrange teammates & defenders authentically
  const attackers = players.filter((p) => p.team === team && p.id !== kicker.id && p.role !== 'GK');
  const defenders = players.filter((p) => p.team === oppTeam && p.role !== 'GK');
  const defGK = players.find((p) => p.team === oppTeam && p.role === 'GK');
  const attGK = players.find((p) => p.team === team && p.role === 'GK');

  if (defGK) {
    defGK.x = oppGoal.x - attackDir * 24;
    defGK.y = PITCH.cy + (clampedY < PITCH.cy ? -18 : 18);
    defGK.vx = 0;
    defGK.vy = 0;
    defGK.facing = Math.atan2(clampedY - defGK.y, clampedX - defGK.x);
  }
  if (attGK) {
    const ownGoal = getGoalCenter(team);
    attGK.x = ownGoal.x + attackDir * 36;
    attGK.y = PITCH.cy;
    attGK.vx = 0;
    attGK.vy = 0;
  }

  if (kind === 'corner') {
    const boxX = oppGoal.x - attackDir * 94;
    const attSlots = [
      { x: boxX - attackDir * 12, y: PITCH.cy - 54 },
      { x: boxX + attackDir * 14, y: PITCH.cy + 16 },
      { x: PITCH.cx + attackDir * 60, y: PITCH.cy + (clampedY < PITCH.cy ? 70 : -70) },
    ];
    attackers.forEach((p, i) => {
      const s = attSlots[i % attSlots.length];
      p.x = s.x;
      p.y = s.y;
      p.vx = 0;
      p.vy = 0;
      p.facing = Math.atan2(clampedY - p.y, clampedX - p.x);
      clampPlayerToField(p, p.radius);
    });

    const defSlots = [
      { x: oppGoal.x - attackDir * 64, y: PITCH.cy - 44 },
      { x: oppGoal.x - attackDir * 74, y: PITCH.cy + 26 },
      { x: oppGoal.x - attackDir * 122, y: PITCH.cy - 4 },
      { x: PITCH.cx - attackDir * 40, y: PITCH.cy + (clampedY < PITCH.cy ? 80 : -80) },
    ];
    defenders.forEach((p, i) => {
      const s = defSlots[i % defSlots.length];
      p.x = s.x;
      p.y = s.y;
      p.vx = 0;
      p.vy = 0;
      p.facing = Math.atan2(clampedY - p.y, clampedX - p.x);
      clampPlayerToField(p, p.radius);
    });
  } else {
    // Direct Free Kick: place a 2-player defensive wall 76px between ball and goal!
    const toGoalX = oppGoal.x - clampedX;
    const toGoalY = oppGoal.y - clampedY;
    const distGoal = Math.hypot(toGoalX, toGoalY) || 1;
    const ux = toGoalX / distGoal;
    const uy = toGoalY / distGoal;
    const px = -uy;
    const py = ux;

    const wallDist = Math.min(82, distGoal * 0.45);
    const wx = clampedX + ux * wallDist;
    const wy = clampedY + uy * wallDist;
    sp.wallCenter = { x: wx, y: wy, ux, uy, px, py };

    if (defenders.length >= 2) {
      const wallA = defenders[0];
      const wallB = defenders[1];
      sp.wallIds = [wallA.id, wallB.id];

      wallA.x = wx + px * 17;
      wallA.y = wy + py * 17;
      wallA.vx = 0;
      wallA.vy = 0;
      wallA.facing = Math.atan2(clampedY - wallA.y, clampedX - wallA.x);

      wallB.x = wx - px * 17;
      wallB.y = wy - py * 17;
      wallB.vx = 0;
      wallB.vy = 0;
      wallB.facing = Math.atan2(clampedY - wallB.y, clampedX - wallB.x);
    }

    // Remaining defenders mark the penalty box
    defenders.slice(2).forEach((p, i) => {
      p.x = oppGoal.x - attackDir * (98 + i * 32);
      p.y = PITCH.cy + (i === 0 ? -74 : 74);
      p.vx = 0;
      p.vy = 0;
      p.facing = Math.atan2(clampedY - p.y, clampedX - p.x);
      clampPlayerToField(p, p.radius);
    });

    // Attacking teammates flank the penalty box for a layoff or header
    const attSlots = [
      { x: oppGoal.x - attackDir * 116, y: PITCH.cy - 86 },
      { x: oppGoal.x - attackDir * 116, y: PITCH.cy + 86 },
      { x: PITCH.cx - attackDir * 55, y: PITCH.cy },
    ];
    attackers.forEach((p, i) => {
      const s = attSlots[i % attSlots.length];
      p.x = s.x;
      p.y = s.y;
      p.vx = 0;
      p.vy = 0;
      p.facing = Math.atan2(oppGoal.y - p.y, oppGoal.x - p.x);
      clampPlayerToField(p, p.radius);
    });
  }

  return sp;
}

export function updateSetPiece(sp, dt, players, ball, input, stats, callbacks) {
  const kicker = getPlayerById(players, sp.kickerId);
  if (!kicker) return true;

  sp.timer -= dt;
  const isHuman = sp.team === 'red';

  if (isHuman) {
    const move = input.getMoveVector();
    const steer = Math.abs(move.y) > 0.08 ? move.y : move.x * 0.6;
    if (Math.abs(steer) > 0.05) {
      sp.aimAngle += steer * 1.45 * dt;
      sp.aimAngle = Math.max(sp.minAngle, Math.min(sp.maxAngle, sp.aimAngle));
    }
    kicker.facing = sp.aimAngle;

    if (input.shotCharging) {
      sp.power = Math.max(0.4, Math.min(1, input.shotCharge));
    }

    const shotRel = input.consumeShotRelease();
    const passTrig = input.consumePass() || input.consumeThroughBall();

    if (shotRel !== null) {
      executeSetPieceKick(sp, kicker, ball, 'shot', shotRel, stats, callbacks);
      return true;
    }
    if (passTrig || sp.timer <= 0) {
      executeSetPieceKick(sp, kicker, ball, sp.kind === 'corner' ? 'cross' : 'pass', 0.72, stats, callbacks);
      return true;
    }
  } else {
    // AI smoothly aligns and takes the set piece
    kicker.facing = sp.aimAngle;
    if (sp.timer <= 0) {
      const mode = sp.kind === 'freekick' ? 'shot' : 'cross';
      executeSetPieceKick(sp, kicker, ball, mode, 0.76, stats, callbacks);
      return true;
    }
  }

  return false;
}

function executeSetPieceKick(sp, kicker, ball, mode, power, stats, callbacks) {
  const speed = mode === 'shot' ? 560 + power * 195 : mode === 'cross' ? 470 : 440;
  const vz = mode === 'shot' ? 168 + power * 92 : mode === 'cross' ? 145 : 55;
  const vx = Math.cos(sp.aimAngle) * speed;
  const vy = Math.sin(sp.aimAngle) * speed;

  launchBall(ball, vx, vy, vz, kicker, {
    isShot: mode === 'shot',
    isThroughBall: mode === 'cross',
    passTargetId: null,
  });

  kicker.kickAnim = 0.28;
  kicker.stealImmunity = 0.25;

  if (mode === 'shot') {
    stats[kicker.team].shots += 1;
    if (callbacks?.onShot) callbacks.onShot(kicker, ball, power);
  } else {
    stats[kicker.team].passes += 1;
    if (callbacks?.onPass) callbacks.onPass(kicker, ball);
  }
}
