// 5v5 Squad rosters, kinematics, stamina, dribbling, lead passes, through-balls, shots, and auto-switch.

import { PITCH, clampPlayerToField, getGoalCenter, isInsidePenaltyBox } from './pitch.js';
import { launchBall } from './physics.js';

export const PLAYER_RADIUS = 15;
const BASE_SPEED = 190, SPRINT_SPEED = 278, GK_SPEED = 210;

const RED_ROSTER = [
  { role: 'GK',  num: 1,  name: 'V. Frost',  hx: -0.92, hy: 0.00,  hair: '#2c1e16', skin: '#f1c29b' },
  { role: 'DEF', num: 4,  name: 'M. Reid',   hx: -0.58, hy: 0.00,  hair: '#1e1b18', skin: '#c68642' },
  { role: 'MID', num: 7,  name: 'K. Solis',  hx: -0.24, hy: -0.46, hair: '#5a3825', skin: '#f3cfb3' },
  { role: 'MID', num: 10, name: 'L. Vance',  hx: -0.24, hy: 0.46,  hair: '#18181b', skin: '#e0ac69' },
  { role: 'FWD', num: 9,  name: 'R. Calder', hx: -0.05, hy: 0.00,  hair: '#7c2d12', skin: '#f5d0b5' },
];

const BLUE_ROSTER = [
  { role: 'GK',  num: 1,  name: 'T. Lind',   hx: 0.92, hy: 0.00,  hair: '#3b2416', skin: '#e6b895' },
  { role: 'DEF', num: 3,  name: 'D. Novak',  hx: 0.58, hy: 0.00,  hair: '#1c1917', skin: '#8d5524' },
  { role: 'MID', num: 6,  name: 'S. Kova',   hx: 0.24, hy: -0.46, hair: '#78350f', skin: '#f1c29b' },
  { role: 'MID', num: 8,  name: 'J. Hale',   hx: 0.24, hy: 0.46,  hair: '#27272a', skin: '#d49a6a' },
  { role: 'FWD', num: 11, name: 'A. Berg',   hx: 0.14, hy: 0.00,  hair: '#1f2937', skin: '#f3cfb3' },
];

export function createTeams() {
  const players = [];
  let id = 1;
  for (const spec of RED_ROSTER) players.push(makePlayer(id++, 'red', spec));
  for (const spec of BLUE_ROSTER) players.push(makePlayer(id++, 'blue', spec));
  resetFormation(players, 'red');
  return players;
}

function makePlayer(id, team, s) {
  return {
    id, team, role: s.role, number: s.num, name: s.name, homeNormX: s.hx, homeNormY: s.hy,
    hair: s.hair, skin: s.skin, x: PITCH.cx, y: PITCH.cy, vx: 0, vy: 0,
    facing: team === 'red' ? 0 : Math.PI, radius: PLAYER_RADIUS,
    stamina: 100, exhausted: false, sprinting: false, sprintBoostTimer: 0,
    stridePhase: Math.random() * Math.PI * 2, tackleCooldown: 0, stealImmunity: 0,
    kickAnim: 0, diveTimer: 0, diveVx: 0, diveVy: 0, aiPassCooldown: 0,
  };
}

export function resetFormation(players, kickoffTeam = 'red') {
  const halfW = PITCH.width * 0.5, halfH = PITCH.height * 0.5;
  for (const p of players) {
    let nx = p.homeNormX;
    if (p.role === 'FWD') {
      nx = p.team === kickoffTeam ? (p.team === 'red' ? -0.045 : 0.045) : (p.team === 'red' ? -0.20 : 0.20);
    }
    Object.assign(p, {
      x: PITCH.cx + nx * halfW, y: PITCH.cy + p.homeNormY * halfH, vx: 0, vy: 0,
      facing: p.team === 'red' ? 0 : Math.PI, stamina: 100, exhausted: false, sprinting: false,
      sprintBoostTimer: 0, tackleCooldown: 0, stealImmunity: 0, kickAnim: 0,
      diveTimer: 0, diveVx: 0, diveVy: 0, aiPassCooldown: 0,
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
  if (owner && owner.team === 'red') return owner.id;
  if (ball.passTargetId !== null) {
    const rec = getPlayerById(players, ball.passTargetId);
    if (rec && rec.team === 'red') return rec.id;
  }
  let best = null, bestScore = Infinity;
  for (const p of players) {
    if (p.team !== 'red' || p.role === 'GK') continue;
    const score = Math.hypot(p.x - ball.x, p.y - ball.y) + (p.id === currentId ? -24 : 0);
    if (score < bestScore) { bestScore = score; best = p; }
  }
  return best ? best.id : currentId;
}

export function findBestPassTarget(passer, players, aimX, aimY) {
  const aimLen = Math.hypot(aimX, aimY);
  const dirX = aimLen > 0.15 ? aimX / aimLen : Math.cos(passer.facing);
  const dirY = aimLen > 0.15 ? aimY / aimLen : Math.sin(passer.facing);
  let best = null, bestScore = -Infinity;

  for (const mate of players) {
    if (mate.team !== passer.team || mate.id === passer.id) continue;
    const dx = mate.x - passer.x, dy = mate.y - passer.y, dist = Math.hypot(dx, dy);
    if (dist < 40 || dist > 640) continue;
    const ux = dx / dist, uy = dy / dist;
    const align = ux * dirX + uy * dirY;
    const fwd = (passer.team === 'red' ? dx > 0 : dx < 0) ? 0.28 : -0.1;
    let blocked = 0;
    for (const opp of players) {
      if (opp.team === passer.team) continue;
      const ox = opp.x - passer.x, oy = opp.y - passer.y, proj = ox * ux + oy * uy;
      if (proj > 20 && proj < dist - 20 && Math.abs(ox * -uy + oy * ux) < 28) blocked += 0.55;
    }
    const score = align * 2.1 + (1 - Math.abs(dist - 220) / 480) * 0.75 + fwd + (mate.role === 'GK' ? -0.65 : 0) - blocked;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

export function findBestThroughBallTarget(passer, players, aimX, aimY) {
  const dir = passer.team === 'red' ? 1 : -1;
  const aimLen = Math.hypot(aimX, aimY);
  const dirX = aimLen > 0.15 ? aimX / aimLen : dir;
  const dirY = aimLen > 0.15 ? aimY / aimLen : 0;
  let best = null, bestScore = -Infinity;

  for (const mate of players) {
    if (mate.team !== passer.team || mate.id === passer.id || mate.role === 'GK') continue;
    const lead = mate.role === 'FWD' ? 148 : 126;
    const minX = passer.team === 'red' ? PITCH.left + 90 : PITCH.left + 72;
    const maxX = passer.team === 'red' ? PITCH.right - 72 : PITCH.right - 90;
    const targetX = Math.max(minX, Math.min(maxX, mate.x + dir * lead + mate.vx * 0.22));
    const targetY = Math.max(PITCH.top + 46, Math.min(PITCH.bottom - 46, mate.y + mate.vy * 0.28 + (mate.y < PITCH.cy ? 14 : -14)));
    const dx = targetX - passer.x, dy = targetY - passer.y, dist = Math.hypot(dx, dy);
    if (dist < 85 || dist > 650) continue;
    const fwdGain = (targetX - passer.x) * dir;
    if (fwdGain < 35) continue;

    let nearestDef = 220;
    for (const opp of players) {
      if (opp.team === passer.team) continue;
      const od = Math.hypot(opp.x - targetX, opp.y - targetY);
      if (od < nearestDef) nearestDef = od;
    }
    const align = (dx / dist) * dirX + (dy / dist) * dirY;
    const roleBonus = mate.role === 'FWD' ? 0.55 : mate.role === 'MID' ? 0.35 : 0;
    const score = align * 1.55 + fwdGain / 260 + Math.min(1.1, nearestDef / 130) + roleBonus;
    if (score > bestScore) {
      bestScore = score;
      best = { teammate: mate, fromX: passer.x, fromY: passer.y, targetX, targetY };
    }
  }
  return best;
}

export function performThroughBall(passer, preview, ball, stats, cb) {
  if (!preview?.teammate) return false;
  const dx = preview.targetX - ball.x, dy = preview.targetY - ball.y, dist = Math.hypot(dx, dy) || 1;
  const speed = Math.min(590, Math.max(410, 320 + dist * 0.68));
  launchBall(ball, (dx / dist) * speed, (dy / dist) * speed, dist > 280 ? 78 : 34, passer, {
    isThroughBall: true, passTargetId: preview.teammate.id,
    throughBallTarget: { x: preview.targetX, y: preview.targetY },
  });
  passer.facing = Math.atan2(dy, dx);
  passer.kickAnim = 0.25;
  passer.stealImmunity = 0.12;
  preview.teammate.sprintBoostTimer = 1.45;
  preview.teammate.stamina = Math.max(preview.teammate.stamina, 55);
  preview.teammate.exhausted = false;
  stats[passer.team].passes += 1;
  stats[passer.team].throughBalls += 1;
  cb?.onThroughBall?.(passer, preview, ball);
  return true;
}

export function performLeadPass(passer, target, ball, stats, cb) {
  if (!target) return false;
  const dist = Math.hypot(target.x - passer.x, target.y - passer.y);
  const speed = Math.min(545, Math.max(385, 295 + dist * 0.62));
  const ft = dist / speed;
  const dir = passer.team === 'red' ? 1 : -1;
  let lx = target.x + target.vx * ft * 0.68 + (target.role !== 'GK' && Math.hypot(target.vx, target.vy) < 40 ? dir * 24 : 0);
  let ly = target.y + target.vy * ft * 0.68;
  lx = Math.max(PITCH.left + 28, Math.min(PITCH.right - 28, lx));
  ly = Math.max(PITCH.top + 24, Math.min(PITCH.bottom - 24, ly));
  const dx = lx - ball.x, dy = ly - ball.y, d = Math.hypot(dx, dy) || 1;
  launchBall(ball, (dx / d) * speed, (dy / d) * speed, dist > 260 ? 88 : 42, passer, { passTargetId: target.id });
  passer.facing = Math.atan2(dy, dx);
  passer.kickAnim = 0.22;
  passer.stealImmunity = 0.1;
  stats[passer.team].passes += 1;
  cb?.onPass?.(passer, ball);
  return true;
}

export function performShot(shooter, ball, aimX, aimY, chargeRatio, stats, cb) {
  const goal = getGoalCenter(shooter.team === 'red' ? 'blue' : 'red');
  const ty = Math.abs(aimY) > 0.2 ? goal.y + aimY * (PITCH.goalHeight * 0.38) : (shooter.y < goal.y ? goal.y + 40 : goal.y - 40);
  const tx = goal.x + (shooter.team === 'red' ? 12 : -12);
  const dx = tx - ball.x, dy = ty - ball.y, d = Math.max(1, Math.hypot(dx, dy));
  const power = Math.max(0.25, Math.min(1, chargeRatio));
  const speed = 540 + power * 225;
  launchBall(ball, (dx / d) * speed, (dy / d) * speed, 148 + power * 125, shooter, { isShot: true });
  shooter.facing = Math.atan2(dy, dx);
  shooter.kickAnim = 0.28;
  stats[shooter.team].shots += 1;
  cb?.onShot?.(shooter, ball, power);
}

export function applyPlayerMotion(p, moveX, moveY, wantSprint, hasBall, dt, onSprintDust, speedMult = 1) {
  if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
  if (p.stealImmunity > 0) p.stealImmunity = Math.max(0, p.stealImmunity - dt);
  if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - dt);
  if (p.aiPassCooldown > 0) p.aiPassCooldown = Math.max(0, p.aiPassCooldown - dt);
  if (p.sprintBoostTimer > 0) p.sprintBoostTimer = Math.max(0, p.sprintBoostTimer - dt);

  if (p.diveTimer > 0) {
    p.diveTimer = Math.max(0, p.diveTimer - dt);
    const f = 0.45 + 0.55 * (p.diveTimer / 0.42);
    p.vx = p.diveVx * f; p.vy = p.diveVy * f;
    p.x += p.vx * dt; p.y += p.vy * dt;
    clampPlayerToField(p, p.radius);
    return;
  }

  const mag = Math.hypot(moveX, moveY), moving = mag > 0.05;
  const nx = moving ? moveX / mag : 0, ny = moving ? moveY / mag : 0;
  if (p.exhausted && p.stamina >= 22) p.exhausted = false;
  const boosted = p.sprintBoostTimer > 0;
  const canSprint = (wantSprint || boosted) && moving && !p.exhausted && p.stamina > 2;
  p.sprinting = canSprint;

  if (canSprint && !boosted) {
    p.stamina = Math.max(0, p.stamina - 34 * dt);
    if (p.stamina <= 0.5) p.exhausted = true;
    if (onSprintDust && Math.random() < dt * 11) onSprintDust(p.x - nx * 10, p.y - ny * 10);
  } else if (canSprint && boosted) {
    if (onSprintDust && Math.random() < dt * 14) onSprintDust(p.x - nx * 10, p.y - ny * 10);
  } else {
    p.stamina = Math.min(100, p.stamina + (moving ? 19 : 34) * dt);
  }

  let top = (p.role === 'GK' ? GK_SPEED : (canSprint ? SPRINT_SPEED : BASE_SPEED)) * speedMult;
  if (boosted) top *= 1.08;
  if (hasBall) top *= 0.92;
  if (p.exhausted) top *= 0.84;

  const blend = 1 - Math.exp(-(moving ? 13.8 : 10.5) * dt);
  p.vx += (nx * top - p.vx) * blend;
  p.vy += (ny * top - p.vy) * blend;
  p.x += p.vx * dt;
  p.y += p.vy * dt;

  const speed = Math.hypot(p.vx, p.vy);
  if (speed > 18) {
    let diff = Math.atan2(p.vy, p.vx) - p.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.facing += diff * Math.min(1, dt * 14);
    p.stridePhase += speed * dt * 0.095;
  }
  clampPlayerToField(p, p.radius);
}

function takePossession(p, ball, immunity) {
  Object.assign(ball, { ownerId: p.id, passTargetId: null, isShot: false, isThroughBall: false, throughBallTarget: null, z: 0 });
  p.stealImmunity = immunity;
}

export function resolvePlayerCollisionsAndBallControl(players, ball, stats, cb) {
  const minDist = PLAYER_RADIUS * 2.02;
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i], b = players[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d < minDist && d > 0.001) {
        const push = (minDist - d) * 0.5, nx = dx / d, ny = dy / d;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        clampPlayerToField(a, a.radius); clampPlayerToField(b, b.radius);
      }
    }
  }

  const owner = getPlayerById(players, ball.ownerId);
  if (owner) {
    const dd = owner.radius + ball.radius - 1.5;
    ball.x = owner.x + Math.cos(owner.facing) * dd;
    ball.y = owner.y + Math.sin(owner.facing) * dd;
    ball.vx = owner.vx; ball.vy = owner.vy; ball.z = 0;
    ball.lastTouchTeam = owner.team; ball.lastTouchPlayerId = owner.id;

    if (owner.stealImmunity <= 0) {
      for (const opp of players) {
        if (opp.team === owner.team || opp.tackleCooldown > 0) continue;
        if (Math.hypot(opp.x - ball.x, opp.y - ball.y) < (opp.role === 'GK' ? 25 : 21)) {
          const inAtt = owner.team === 'red' ? owner.x > PITCH.cx + 20 : owner.x < PITCH.cx - 20;
          const outBox = !isInsidePenaltyBox(owner.x, owner.y, owner.team === 'red' ? 'blue' : 'red');
          if (opp.role !== 'GK' && Math.hypot(opp.vx, opp.vy) > 225 && inAtt && outBox && cb?.onFoul?.({ team: owner.team, x: owner.x, y: owner.y })) return;
          takePossession(opp, ball, 0.45);
          owner.tackleCooldown = 0.65;
          cb?.onTackle?.(opp, owner);
          break;
        }
      }
    }
    return;
  }

  for (const p of players) {
    if (p.tackleCooldown > 0 || (ball.kickLockTimer > 0 && ball.lastTouchPlayerId === p.id)) continue;
    if (ball.z > (p.role === 'GK' ? 38 : 22)) continue;
    const rad = p.role === 'GK' ? p.radius + ball.radius + (p.diveTimer > 0 ? 14 : 7) : p.radius + ball.radius + 3.5;
    if (Math.hypot(p.x - ball.x, p.y - ball.y) < rad) {
      const spd = Math.hypot(ball.vx, ball.vy);
      if (p.role === 'GK' && ball.isShot && ball.lastTouchTeam !== p.team && spd > 250) {
        stats[p.team].saves += 1;
        if (spd > 510) {
          const dir = p.team === 'red' ? 1 : -1;
          const defY = (ball.y < PITCH.cy ? -1 : 1) * (155 + Math.random() * 115);
          launchBall(ball, Math.random() < 0.35 ? -dir * 140 : dir * 290, defY, 95, p, { isShot: false });
          p.tackleCooldown = 0.3;
        } else takePossession(p, ball, 0.55);
        cb?.onSave?.(p, ball);
        return;
      }
      takePossession(p, ball, 0.32);
      cb?.onTouch?.(p, ball);
      return;
    }
  }
}
