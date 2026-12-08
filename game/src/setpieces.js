// Set pieces: Corner Kicks and Direct Free Kicks with defensive wall, aim arc, and box positioning.

import { PITCH, getGoalCenter, clampPlayerToField } from './pitch.js';
import { launchBall } from './physics.js';
import { getPlayerById } from './players.js';

function placePlayer(p, x, y, lx, ly) {
  Object.assign(p, { x, y, vx: 0, vy: 0, diveTimer: 0, facing: Math.atan2(ly - y, lx - x) });
  clampPlayerToField(p, p.radius);
}

export function createSetPiece(kind, team, spotX, spotY, players, ball) {
  const oppTeam = team === 'red' ? 'blue' : 'red', oppGoal = getGoalCenter(oppTeam), dir = team === 'red' ? 1 : -1;
  const out = players.filter((p) => p.team === team && p.role !== 'GK'), kicker = out.find((p) => p.role === 'MID') || out[0];
  const sx = Math.max(PITCH.left + 8, Math.min(PITCH.right - 8, spotX)), sy = Math.max(PITCH.top + 8, Math.min(PITCH.bottom - 8, spotY));
  const aimTX = kind === 'corner' ? oppGoal.x - dir * 92 : oppGoal.x, aimTY = kind === 'corner' ? PITCH.cy + (sy < PITCH.cy ? 18 : -18) : oppGoal.y;
  const baseAngle = Math.atan2(aimTY - sy, aimTX - sx);
  const sp = { kind, team, spotX: sx, spotY: sy, kickerId: kicker.id, aimAngle: baseAngle, minAngle: baseAngle - 0.72, maxAngle: baseAngle + 0.72, power: 0.74, timer: team === 'red' ? 7.5 : 1.15, wallIds: [], wallCenter: null };
  Object.assign(ball, { x: sx, y: sy, z: 0, vx: 0, vy: 0, vz: 0, ownerId: null, isShot: false, isThroughBall: false, passTargetId: null });
  ball.trail.length = 0;
  placePlayer(kicker, sx - Math.cos(baseAngle) * 24, sy - Math.sin(baseAngle) * 24, sx, sy); kicker.facing = baseAngle;

  const att = players.filter((p) => p.team === team && p.id !== kicker.id && p.role !== 'GK');
  const def = players.filter((p) => p.team === oppTeam && p.role !== 'GK');
  const defGK = players.find((p) => p.team === oppTeam && p.role === 'GK'), attGK = players.find((p) => p.team === team && p.role === 'GK');
  if (defGK) placePlayer(defGK, oppGoal.x - dir * 24, PITCH.cy + (sy < PITCH.cy ? -18 : 18), sx, sy);
  if (attGK) { const og = getGoalCenter(team); placePlayer(attGK, og.x + dir * 36, PITCH.cy, sx, sy); }

  if (kind === 'corner') {
    const bx = oppGoal.x - dir * 94;
    const aS = [[bx - dir * 12, PITCH.cy - 54], [bx + dir * 14, PITCH.cy + 16], [PITCH.cx + dir * 60, PITCH.cy + (sy < PITCH.cy ? 70 : -70)]];
    const dS = [[oppGoal.x - dir * 64, PITCH.cy - 44], [oppGoal.x - dir * 74, PITCH.cy + 26], [oppGoal.x - dir * 122, PITCH.cy - 4], [PITCH.cx - dir * 40, PITCH.cy + (sy < PITCH.cy ? 80 : -80)]];
    att.forEach((p, i) => placePlayer(p, ...aS[i % aS.length], sx, sy));
    def.forEach((p, i) => placePlayer(p, ...dS[i % dS.length], sx, sy));
  } else {
    const gx = oppGoal.x - sx, gy = oppGoal.y - sy, dg = Math.hypot(gx, gy) || 1, ux = gx / dg, uy = gy / dg, px = -uy, py = ux;
    const wd = Math.min(82, dg * 0.45), wx = sx + ux * wd, wy = sy + uy * wd;
    sp.wallCenter = { x: wx, y: wy, ux, uy, px, py };
    if (def.length >= 2) { sp.wallIds = [def[0].id, def[1].id]; placePlayer(def[0], wx + px * 17, wy + py * 17, sx, sy); placePlayer(def[1], wx - px * 17, wy - py * 17, sx, sy); }
    def.slice(2).forEach((p, i) => placePlayer(p, oppGoal.x - dir * (98 + i * 32), PITCH.cy + (i === 0 ? -74 : 74), sx, sy));
    const aS = [[oppGoal.x - dir * 116, PITCH.cy - 86], [oppGoal.x - dir * 116, PITCH.cy + 86], [PITCH.cx - dir * 55, PITCH.cy]];
    att.forEach((p, i) => placePlayer(p, ...aS[i % aS.length], oppGoal.x, oppGoal.y));
  }
  return sp;
}

export function updateSetPiece(sp, dt, players, ball, input, stats, cb) {
  const kicker = getPlayerById(players, sp.kickerId);
  if (!kicker) return true;
  sp.timer -= dt;
  if (sp.team === 'red') {
    const m = input.getMoveVector(), steer = Math.abs(m.y) > 0.08 ? m.y : m.x * 0.6;
    if (Math.abs(steer) > 0.05) sp.aimAngle = Math.max(sp.minAngle, Math.min(sp.maxAngle, sp.aimAngle + steer * 1.45 * dt));
    kicker.facing = sp.aimAngle;
    if (input.shotCharging) sp.power = Math.max(0.4, Math.min(1, input.shotCharge));
    const shotRel = input.consumeShotRelease(), passTrig = input.consumePass() || input.consumeThroughBall();
    if (shotRel !== null) { executeKick(sp, kicker, ball, 'shot', shotRel, stats, cb); return true; }
    if (passTrig || sp.timer <= 0) { executeKick(sp, kicker, ball, sp.kind === 'corner' ? 'cross' : 'pass', 0.72, stats, cb); return true; }
  } else {
    kicker.facing = sp.aimAngle;
    if (sp.timer <= 0) { executeKick(sp, kicker, ball, sp.kind === 'freekick' ? 'shot' : 'cross', 0.76, stats, cb); return true; }
  }
  return false;
}

function executeKick(sp, kicker, ball, mode, power, stats, cb) {
  const speed = mode === 'shot' ? 560 + power * 195 : mode === 'cross' ? 470 : 440, vz = mode === 'shot' ? 168 + power * 92 : mode === 'cross' ? 145 : 55;
  launchBall(ball, Math.cos(sp.aimAngle) * speed, Math.sin(sp.aimAngle) * speed, vz, kicker, { isShot: mode === 'shot', isThroughBall: mode === 'cross' });
  kicker.kickAnim = 0.28; kicker.stealImmunity = 0.25;
  if (mode === 'shot') { stats[kicker.team].shots += 1; cb?.onShot?.(kicker, ball, power); }
  else { stats[kicker.team].passes += 1; cb?.onPass?.(kicker, ball); }
}
