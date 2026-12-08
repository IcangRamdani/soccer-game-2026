// 5v5 Squad rosters, formations, stamina, dribbling, lead passes, through-balls, shots, and auto-switch.

import { PITCH, clampPlayerToField, getGoalCenter, isInsidePenaltyBox } from './pitch.js';
import { launchBall } from './physics.js';
import { pickStarters } from './names.js';

export const PLAYER_RADIUS = 15;
const BASE_SPEED = 190, SPRINT_SPEED = 278, GK_SPEED = 210;

export function createTeams(redId = 'redcrest', blueId = 'glacier', redForm = '4-4-2', blueForm = '4-4-2') {
  const players = []; let id = 1;
  for (const s of pickStarters(redId, redForm, 'red')) players.push(makePlayer(id++, 'red', s));
  for (const s of pickStarters(blueId, blueForm, 'blue')) players.push(makePlayer(id++, 'blue', s));
  resetFormation(players, 'red');
  return players;
}

function makePlayer(id, team, s) {
  return {
    id, team, role: s.role, number: s.num, name: s.name, homeNormX: s.hx, homeNormY: s.hy,
    hair: s.hair, skin: s.skin, x: PITCH.cx, y: PITCH.cy, vx: 0, vy: 0,
    facing: team === 'red' ? 0 : Math.PI, radius: PLAYER_RADIUS, stamina: 100, exhausted: false,
    sprinting: false, sprintBoostTimer: 0, stridePhase: Math.random() * 6.283,
    tackleCooldown: 0, stealImmunity: 0, kickAnim: 0, diveTimer: 0, diveVx: 0, diveVy: 0, aiPassCooldown: 0,
  };
}

export function resetFormation(players, kickoffTeam = 'red') {
  const hw = PITCH.width * 0.5, hh = PITCH.height * 0.5, kickTaken = { red: false, blue: false };
  for (const p of players) {
    let nx = p.homeNormX, ny = p.homeNormY;
    if (p.role === 'FWD') {
      if (p.team === kickoffTeam && !kickTaken[p.team]) { kickTaken[p.team] = true; nx = p.team === 'red' ? -0.045 : 0.045; ny = 0; }
      else nx = p.team === 'red' ? Math.min(-0.18, p.homeNormX - 0.1) : Math.max(0.18, p.homeNormX + 0.1);
    }
    Object.assign(p, {
      x: PITCH.cx + nx * hw, y: PITCH.cy + ny * hh, vx: 0, vy: 0, facing: p.team === 'red' ? 0 : Math.PI,
      stamina: 100, exhausted: false, sprinting: false, sprintBoostTimer: 0,
      tackleCooldown: 0, stealImmunity: 0, kickAnim: 0, diveTimer: 0, diveVx: 0, diveVy: 0, aiPassCooldown: 0,
    });
  }
}

export function getPlayerById(players, id) {
  if (id === null || id === undefined) return null;
  for (const p of players) if (p.id === id) return p;
  return null;
}

export function selectActiveHumanPlayer(players, ball, currentId) {
  const owner = getPlayerById(players, ball.ownerId);
  if (owner?.team === 'red') return owner.id;
  if (ball.passTargetId !== null) { const rec = getPlayerById(players, ball.passTargetId); if (rec?.team === 'red') return rec.id; }
  let best = null, bestS = Infinity;
  for (const p of players) {
    if (p.team !== 'red' || p.role === 'GK') continue;
    const s = Math.hypot(p.x - ball.x, p.y - ball.y) + (p.id === currentId ? -24 : 0);
    if (s < bestS) { bestS = s; best = p; }
  }
  return best ? best.id : currentId;
}

export function findBestPassTarget(passer, players, aimX, aimY) {
  const al = Math.hypot(aimX, aimY), dx0 = al > 0.15 ? aimX / al : Math.cos(passer.facing), dy0 = al > 0.15 ? aimY / al : Math.sin(passer.facing);
  let best = null, bestS = -Infinity;
  for (const m of players) {
    if (m.team !== passer.team || m.id === passer.id) continue;
    const dx = m.x - passer.x, dy = m.y - passer.y, dist = Math.hypot(dx, dy);
    if (dist < 40 || dist > 640) continue;
    const ux = dx / dist, uy = dy / dist, align = ux * dx0 + uy * dy0;
    const fwd = (passer.team === 'red' ? dx > 0 : dx < 0) ? 0.28 : -0.1;
    let blk = 0;
    for (const o of players) {
      if (o.team === passer.team) continue;
      const ox = o.x - passer.x, oy = o.y - passer.y, pr = ox * ux + oy * uy;
      if (pr > 20 && pr < dist - 20 && Math.abs(ox * -uy + oy * ux) < 28) blk += 0.55;
    }
    const sc = align * 2.1 + (1 - Math.abs(dist - 220) / 480) * 0.75 + fwd + (m.role === 'GK' ? -0.65 : 0) - blk;
    if (sc > bestS) { bestS = sc; best = m; }
  }
  return best;
}

export function findBestThroughBallTarget(passer, players, aimX, aimY) {
  const dir = passer.team === 'red' ? 1 : -1, al = Math.hypot(aimX, aimY);
  const dx0 = al > 0.15 ? aimX / al : dir, dy0 = al > 0.15 ? aimY / al : 0;
  let best = null, bestS = -Infinity;
  for (const m of players) {
    if (m.team !== passer.team || m.id === passer.id || m.role === 'GK') continue;
    const lead = m.role === 'FWD' ? 148 : 126;
    const tx = Math.max(PITCH.left + (passer.team === 'red' ? 90 : 72), Math.min(PITCH.right - (passer.team === 'red' ? 72 : 90), m.x + dir * lead + m.vx * 0.22));
    const ty = Math.max(PITCH.top + 46, Math.min(PITCH.bottom - 46, m.y + m.vy * 0.28 + (m.y < PITCH.cy ? 14 : -14)));
    const dx = tx - passer.x, dy = ty - passer.y, dist = Math.hypot(dx, dy);
    if (dist < 85 || dist > 650 || (tx - passer.x) * dir < 35) continue;
    let near = 220;
    for (const o of players) if (o.team !== passer.team) near = Math.min(near, Math.hypot(o.x - tx, o.y - ty));
    const sc = ((dx / dist) * dx0 + (dy / dist) * dy0) * 1.55 + ((tx - passer.x) * dir) / 260 + Math.min(1.1, near / 130) + (m.role === 'FWD' ? 0.55 : m.role === 'MID' ? 0.35 : 0);
    if (sc > bestS) { bestS = sc; best = { teammate: m, fromX: passer.x, fromY: passer.y, targetX: tx, targetY: ty }; }
  }
  return best;
}

export function performThroughBall(passer, pv, ball, stats, cb) {
  if (!pv?.teammate) return false;
  const dx = pv.targetX - ball.x, dy = pv.targetY - ball.y, d = Math.hypot(dx, dy) || 1;
  const spd = Math.min(590, Math.max(410, 320 + d * 0.68));
  launchBall(ball, (dx / d) * spd, (dy / d) * spd, d > 280 ? 78 : 34, passer, { isThroughBall: true, passTargetId: pv.teammate.id, throughBallTarget: { x: pv.targetX, y: pv.targetY } });
  passer.facing = Math.atan2(dy, dx); passer.kickAnim = 0.25; passer.stealImmunity = 0.12;
  pv.teammate.sprintBoostTimer = 1.45; pv.teammate.stamina = Math.max(pv.teammate.stamina, 55); pv.teammate.exhausted = false;
  stats[passer.team].passes += 1; stats[passer.team].throughBalls += 1;
  cb?.onThroughBall?.(passer, pv, ball);
  return true;
}

export function performLeadPass(passer, target, ball, stats, cb) {
  if (!target) return false;
  const dist = Math.hypot(target.x - passer.x, target.y - passer.y), spd = Math.min(545, Math.max(385, 295 + dist * 0.62));
  const ft = dist / spd, dir = passer.team === 'red' ? 1 : -1;
  const lx = Math.max(PITCH.left + 28, Math.min(PITCH.right - 28, target.x + target.vx * ft * 0.68 + (target.role !== 'GK' && Math.hypot(target.vx, target.vy) < 40 ? dir * 24 : 0)));
  const ly = Math.max(PITCH.top + 24, Math.min(PITCH.bottom - 24, target.y + target.vy * ft * 0.68));
  const dx = lx - ball.x, dy = ly - ball.y, d = Math.hypot(dx, dy) || 1;
  launchBall(ball, (dx / d) * spd, (dy / d) * spd, dist > 260 ? 88 : 42, passer, { passTargetId: target.id });
  passer.facing = Math.atan2(dy, dx); passer.kickAnim = 0.22; passer.stealImmunity = 0.1;
  stats[passer.team].passes += 1; cb?.onPass?.(passer, ball);
  return true;
}

export function performShot(shooter, ball, aimX, aimY, charge, stats, cb) {
  const goal = getGoalCenter(shooter.team === 'red' ? 'blue' : 'red');
  const ty = Math.abs(aimY) > 0.2 ? goal.y + aimY * (PITCH.goalHeight * 0.38) : (shooter.y < goal.y ? goal.y + 40 : goal.y - 40);
  const dx = goal.x + (shooter.team === 'red' ? 12 : -12) - ball.x, dy = ty - ball.y, d = Math.max(1, Math.hypot(dx, dy));
  const pwr = Math.max(0.25, Math.min(1, charge)), spd = 540 + pwr * 225;
  launchBall(ball, (dx / d) * spd, (dy / d) * spd, 148 + pwr * 125, shooter, { isShot: true });
  shooter.facing = Math.atan2(dy, dx); shooter.kickAnim = 0.28; stats[shooter.team].shots += 1;
  cb?.onShot?.(shooter, ball, pwr);
}

export function applyPlayerMotion(p, mx, my, wantSprint, hasBall, dt, onDust, speedMult = 1) {
  if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
  if (p.stealImmunity > 0) p.stealImmunity = Math.max(0, p.stealImmunity - dt);
  if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - dt);
  if (p.aiPassCooldown > 0) p.aiPassCooldown = Math.max(0, p.aiPassCooldown - dt);
  if (p.sprintBoostTimer > 0) p.sprintBoostTimer = Math.max(0, p.sprintBoostTimer - dt);

  if (p.diveTimer > 0) {
    p.diveTimer = Math.max(0, p.diveTimer - dt);
    const f = 0.45 + 0.55 * (p.diveTimer / 0.42);
    p.vx = p.diveVx * f; p.vy = p.diveVy * f; p.x += p.vx * dt; p.y += p.vy * dt;
    clampPlayerToField(p, p.radius); return;
  }
  const mag = Math.hypot(mx, my), moving = mag > 0.05, nx = moving ? mx / mag : 0, ny = moving ? my / mag : 0;
  if (p.exhausted && p.stamina >= 22) p.exhausted = false;
  const boosted = p.sprintBoostTimer > 0, canSprint = (wantSprint || boosted) && moving && !p.exhausted && p.stamina > 2;
  p.sprinting = canSprint;
  if (canSprint && !boosted) {
    p.stamina = Math.max(0, p.stamina - 34 * dt);
    if (p.stamina <= 0.5) p.exhausted = true;
    if (onDust && Math.random() < dt * 11) onDust(p.x - nx * 10, p.y - ny * 10);
  } else if (canSprint && boosted) {
    if (onDust && Math.random() < dt * 14) onDust(p.x - nx * 10, p.y - ny * 10);
  } else p.stamina = Math.min(100, p.stamina + (moving ? 19 : 34) * dt);

  let top = (p.role === 'GK' ? GK_SPEED : (canSprint ? SPRINT_SPEED : BASE_SPEED)) * speedMult;
  if (boosted) top *= 1.08; if (hasBall) top *= 0.92; if (p.exhausted) top *= 0.84;
  const blend = 1 - Math.exp(-(moving ? 13.8 : 10.5) * dt);
  p.vx += (nx * top - p.vx) * blend; p.vy += (ny * top - p.vy) * blend; p.x += p.vx * dt; p.y += p.vy * dt;

  const spd = Math.hypot(p.vx, p.vy);
  if (spd > 18) {
    let d = Math.atan2(p.vy, p.vx) - p.facing;
    while (d > Math.PI) d -= 6.2831853; while (d < -Math.PI) d += 6.2831853;
    p.facing += d * Math.min(1, dt * 14); p.stridePhase += spd * dt * 0.095;
  }
  clampPlayerToField(p, p.radius);
}

function takePossession(p, ball, immunity) {
  Object.assign(ball, { ownerId: p.id, passTargetId: null, isShot: false, isThroughBall: false, throughBallTarget: null, z: 0 });
  p.stealImmunity = immunity;
}

export function resolvePlayerCollisionsAndBallControl(players, ball, stats, cb) {
  const minD = PLAYER_RADIUS * 2.02;
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i], b = players[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d < minD && d > 0.001) {
        const push = (minD - d) * 0.5, nx = dx / d, ny = dy / d;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        clampPlayerToField(a, a.radius); clampPlayerToField(b, b.radius);
      }
    }
  }
  const owner = getPlayerById(players, ball.ownerId);
  if (owner) {
    const dd = owner.radius + ball.radius - 1.5;
    ball.x = owner.x + Math.cos(owner.facing) * dd; ball.y = owner.y + Math.sin(owner.facing) * dd;
    ball.vx = owner.vx; ball.vy = owner.vy; ball.z = 0; ball.lastTouchTeam = owner.team; ball.lastTouchPlayerId = owner.id;
    if (owner.stealImmunity <= 0) {
      for (const o of players) {
        if (o.team === owner.team || o.tackleCooldown > 0) continue;
        if (Math.hypot(o.x - ball.x, o.y - ball.y) < (o.role === 'GK' ? 25 : 21)) {
          const inAtt = owner.team === 'red' ? owner.x > PITCH.cx + 20 : owner.x < PITCH.cx - 20;
          const outBox = !isInsidePenaltyBox(owner.x, owner.y, owner.team === 'red' ? 'blue' : 'red');
          if (o.role !== 'GK' && Math.hypot(o.vx, o.vy) > 225 && inAtt && outBox && cb?.onFoul?.({ team: owner.team, x: owner.x, y: owner.y })) return;
          takePossession(o, ball, 0.45); owner.tackleCooldown = 0.65; cb?.onTackle?.(o, owner); break;
        }
      }
    }
    return;
  }
  for (const p of players) {
    if (p.tackleCooldown > 0 || (ball.kickLockTimer > 0 && ball.lastTouchPlayerId === p.id) || ball.z > (p.role === 'GK' ? 38 : 22)) continue;
    const rad = p.role === 'GK' ? p.radius + ball.radius + (p.diveTimer > 0 ? 14 : 7) : p.radius + ball.radius + 3.5;
    if (Math.hypot(p.x - ball.x, p.y - ball.y) < rad) {
      const spd = Math.hypot(ball.vx, ball.vy);
      if (p.role === 'GK' && ball.isShot && ball.lastTouchTeam !== p.team && spd > 250) {
        stats[p.team].saves += 1;
        if (spd > 510) {
          const dir = p.team === 'red' ? 1 : -1, dy = (ball.y < PITCH.cy ? -1 : 1) * (155 + Math.random() * 115);
          launchBall(ball, Math.random() < 0.35 ? -dir * 140 : dir * 290, dy, 95, p, { isShot: false }); p.tackleCooldown = 0.3;
        } else takePossession(p, ball, 0.55);
        cb?.onSave?.(p, ball); return;
      }
      takePossession(p, ball, 0.32); cb?.onTouch?.(p, ball); return;
    }
  }
}
