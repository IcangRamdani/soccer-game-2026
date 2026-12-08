// 5v5 Squad definitions, player kinematics, stamina, dribbling, lead passes, through-balls, shots, and auto-switch.

import { PITCH, clampPlayerToField, getGoalCenter, isInsidePenaltyBox } from './pitch.js';
import { launchBall } from './physics.js';

export const PLAYER_RADIUS = 15;
const BASE_SPEED = 190;
const SPRINT_SPEED = 278;
const GK_SPEED = 210;

const RED_ROSTER = [
  { role: 'GK',  num: 1,  hx: -0.92, hy: 0.00, hair: '#2c1e16', skin: '#f1c29b' },
  { role: 'DEF', num: 4,  hx: -0.58, hy: 0.00, hair: '#1e1b18', skin: '#c68642' },
  { role: 'MID', num: 7,  hx: -0.24, hy: -0.46, hair: '#5a3825', skin: '#f3cfb3' },
  { role: 'MID', num: 10, hx: -0.24, hy: 0.46, hair: '#18181b', skin: '#e0ac69' },
  { role: 'FWD', num: 9,  hx: -0.05, hy: 0.00, hair: '#7c2d12', skin: '#f5d0b5' },
];

const BLUE_ROSTER = [
  { role: 'GK',  num: 1,  hx: 0.92, hy: 0.00, hair: '#3b2416', skin: '#e6b895' },
  { role: 'DEF', num: 3,  hx: 0.58, hy: 0.00, hair: '#1c1917', skin: '#8d5524' },
  { role: 'MID', num: 6,  hx: 0.24, hy: -0.46, hair: '#78350f', skin: '#f1c29b' },
  { role: 'MID', num: 8,  hx: 0.24, hy: 0.46, hair: '#27272a', skin: '#d49a6a' },
  { role: 'FWD', num: 11, hx: 0.14, hy: 0.00, hair: '#1f2937', skin: '#f3cfb3' },
];

export function createTeams() {
  const players = [];
  let id = 1;

  for (const spec of RED_ROSTER) {
    players.push(makePlayer(id++, 'red', spec));
  }
  for (const spec of BLUE_ROSTER) {
    players.push(makePlayer(id++, 'blue', spec));
  }
  resetFormation(players, 'red');
  return players;
}

function makePlayer(id, team, spec) {
  return {
    id,
    team,
    role: spec.role,
    number: spec.num,
    homeNormX: spec.hx,
    homeNormY: spec.hy,
    hair: spec.hair,
    skin: spec.skin,
    x: PITCH.cx,
    y: PITCH.cy,
    vx: 0,
    vy: 0,
    facing: team === 'red' ? 0 : Math.PI,
    radius: PLAYER_RADIUS,
    stamina: 100,
    exhausted: false,
    sprinting: false,
    sprintBoostTimer: 0,
    stridePhase: Math.random() * Math.PI * 2,
    tackleCooldown: 0,
    stealImmunity: 0,
    kickAnim: 0,
    diveTimer: 0,
    diveVx: 0,
    diveVy: 0,
    aiPassCooldown: 0,
  };
}

export function resetFormation(players, kickoffTeam = 'red') {
  const halfW = PITCH.width * 0.5;
  const halfH = PITCH.height * 0.5;

  for (const p of players) {
    let nx = p.homeNormX;
    let ny = p.homeNormY;

    if (p.role === 'FWD') {
      if (p.team === kickoffTeam) {
        nx = p.team === 'red' ? -0.045 : 0.045;
      } else {
        nx = p.team === 'red' ? -0.20 : 0.20;
      }
    }

    p.x = PITCH.cx + nx * halfW;
    p.y = PITCH.cy + ny * halfH;
    p.vx = 0;
    p.vy = 0;
    p.facing = p.team === 'red' ? 0 : Math.PI;
    p.stamina = 100;
    p.exhausted = false;
    p.sprinting = false;
    p.sprintBoostTimer = 0;
    p.tackleCooldown = 0;
    p.stealImmunity = 0;
    p.kickAnim = 0;
    p.diveTimer = 0;
    p.diveVx = 0;
    p.diveVy = 0;
    p.aiPassCooldown = 0;
  }
}

export function getPlayerById(players, id) {
  if (id === null || id === undefined) return null;
  for (const p of players) {
    if (p.id === id) return p;
  }
  return null;
}

export function selectActiveHumanPlayer(players, ball, currentId) {
  const owner = getPlayerById(players, ball.ownerId);
  if (owner && owner.team === 'red') return owner.id;

  if (ball.passTargetId !== null) {
    const receiver = getPlayerById(players, ball.passTargetId);
    if (receiver && receiver.team === 'red') return receiver.id;
  }

  let best = null;
  let bestScore = Infinity;
  for (const p of players) {
    if (p.team !== 'red' || p.role === 'GK') continue;
    const dist = Math.hypot(p.x - ball.x, p.y - ball.y);
    const hysteresis = p.id === currentId ? -24 : 0;
    const score = dist + hysteresis;
    if (score < bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best ? best.id : currentId;
}

export function findBestPassTarget(passer, players, aimX, aimY) {
  const aimLen = Math.hypot(aimX, aimY);
  const dirX = aimLen > 0.15 ? aimX / aimLen : Math.cos(passer.facing);
  const dirY = aimLen > 0.15 ? aimY / aimLen : Math.sin(passer.facing);

  let best = null;
  let bestScore = -Infinity;

  for (const mate of players) {
    if (mate.team !== passer.team || mate.id === passer.id) continue;
    const dx = mate.x - passer.x;
    const dy = mate.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 40 || dist > 640) continue;

    const ux = dx / dist;
    const uy = dy / dist;
    const align = ux * dirX + uy * dirY;

    const forwardBonus = passer.team === 'red' ? (dx > 0 ? 0.28 : -0.1) : (dx < 0 ? 0.28 : -0.1);
    const gkPenalty = mate.role === 'GK' ? -0.65 : 0;
    const distScore = 1 - Math.abs(dist - 220) / 480;

    let blockedPenalty = 0;
    for (const opp of players) {
      if (opp.team === passer.team) continue;
      const ox = opp.x - passer.x;
      const oy = opp.y - passer.y;
      const proj = ox * ux + oy * uy;
      if (proj > 20 && proj < dist - 20) {
        const perp = Math.abs(ox * -uy + oy * ux);
        if (perp < 28) blockedPenalty += 0.55;
      }
    }

    const score = align * 2.1 + distScore * 0.75 + forwardBonus + gkPenalty - blockedPenalty;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

// Through-ball: compute an open-space lead point ahead of the best forward-running teammate
export function findBestThroughBallTarget(passer, players, aimX, aimY) {
  const attackDir = passer.team === 'red' ? 1 : -1;
  const aimLen = Math.hypot(aimX, aimY);
  const dirX = aimLen > 0.15 ? aimX / aimLen : attackDir;
  const dirY = aimLen > 0.15 ? aimY / aimLen : 0;

  let bestPreview = null;
  let bestScore = -Infinity;

  for (const mate of players) {
    if (mate.team !== passer.team || mate.id === passer.id || mate.role === 'GK') continue;

    // Project open space well ahead of the runner toward the attacking channel
    const leadDist = mate.role === 'FWD' ? 148 : 126;
    let targetX = mate.x + attackDir * leadDist + mate.vx * 0.22;
    let targetY = mate.y + mate.vy * 0.28 + (mate.y < PITCH.cy ? 14 : -14);

    // Clamp cleanly into attacking space (outside the 6-yard goal line)
    const minX = passer.team === 'red' ? PITCH.left + 90 : PITCH.left + 72;
    const maxX = passer.team === 'red' ? PITCH.right - 72 : PITCH.right - 90;
    targetX = Math.max(minX, Math.min(maxX, targetX));
    targetY = Math.max(PITCH.top + 46, Math.min(PITCH.bottom - 46, targetY));

    const dx = targetX - passer.x;
    const dy = targetY - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 85 || dist > 650) continue;

    const ux = dx / dist;
    const uy = dy / dist;
    const align = ux * dirX + uy * dirY;
    const forwardGain = (targetX - passer.x) * attackDir;
    if (forwardGain < 35) continue;

    // Reward open space around targetX, targetY (far from defenders)
    let nearestDef = 220;
    for (const opp of players) {
      if (opp.team === passer.team) continue;
      const od = Math.hypot(opp.x - targetX, opp.y - targetY);
      if (od < nearestDef) nearestDef = od;
    }

    const roleBonus = mate.role === 'FWD' ? 0.55 : mate.role === 'MID' ? 0.35 : 0;
    const spaceBonus = Math.min(1.1, nearestDef / 130);
    const score = align * 1.55 + (forwardGain / 260) + spaceBonus + roleBonus;

    if (score > bestScore) {
      bestScore = score;
      bestPreview = {
        teammate: mate,
        fromX: passer.x,
        fromY: passer.y,
        targetX,
        targetY,
      };
    }
  }

  return bestPreview;
}

export function performThroughBall(passer, preview, ball, stats, callbacks) {
  if (!preview || !preview.teammate) return false;
  const dx = preview.targetX - ball.x;
  const dy = preview.targetY - ball.y;
  const dist = Math.hypot(dx, dy) || 1;
  const speed = Math.min(590, Math.max(410, 320 + dist * 0.68));
  const vz = dist > 280 ? 78 : 34;

  launchBall(ball, (dx / dist) * speed, (dy / dist) * speed, vz, passer, {
    isShot: false,
    isThroughBall: true,
    passTargetId: preview.teammate.id,
    throughBallTarget: { x: preview.targetX, y: preview.targetY },
  });

  passer.facing = Math.atan2(dy, dx);
  passer.kickAnim = 0.25;
  passer.stealImmunity = 0.12;

  // Trigger sprinting burst on the receiving teammate to latch onto the through-ball!
  preview.teammate.sprintBoostTimer = 1.45;
  preview.teammate.stamina = Math.max(preview.teammate.stamina, 55);
  preview.teammate.exhausted = false;

  stats[passer.team].passes += 1;
  stats[passer.team].throughBalls += 1;

  if (callbacks?.onThroughBall) {
    callbacks.onThroughBall(passer, preview, ball);
  }
  return true;
}

export function performLeadPass(passer, target, ball, stats, callbacks) {
  if (!target) return false;
  const dist = Math.hypot(target.x - passer.x, target.y - passer.y);
  const speed = Math.min(545, Math.max(385, 295 + dist * 0.62));
  const flightTime = dist / speed;

  let leadX = target.x + target.vx * flightTime * 0.68;
  let leadY = target.y + target.vy * flightTime * 0.68;

  const attackDir = passer.team === 'red' ? 1 : -1;
  if (target.role !== 'GK' && Math.hypot(target.vx, target.vy) < 40) {
    leadX += attackDir * 24;
  }

  leadX = Math.max(PITCH.left + 28, Math.min(PITCH.right - 28, leadX));
  leadY = Math.max(PITCH.top + 24, Math.min(PITCH.bottom - 24, leadY));

  const dx = leadX - ball.x;
  const dy = leadY - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const vz = dist > 260 ? 88 : 42;

  launchBall(ball, (dx / d) * speed, (dy / d) * speed, vz, passer, {
    isShot: false,
    isThroughBall: false,
    passTargetId: target.id,
  });

  passer.facing = Math.atan2(dy, dx);
  passer.kickAnim = 0.22;
  passer.stealImmunity = 0.1;

  stats[passer.team].passes += 1;
  if (callbacks?.onPass) callbacks.onPass(passer, ball);
  return true;
}

export function performShot(shooter, ball, aimX, aimY, chargeRatio, stats, callbacks) {
  const oppTeam = shooter.team === 'red' ? 'blue' : 'red';
  const goal = getGoalCenter(oppTeam);

  let targetY = goal.y;
  if (Math.abs(aimY) > 0.2) {
    targetY = goal.y + aimY * (PITCH.goalHeight * 0.38);
  } else {
    targetY = shooter.y < goal.y ? goal.y + 40 : goal.y - 40;
  }
  const targetX = goal.x + (shooter.team === 'red' ? 12 : -12);

  const dx = targetX - ball.x;
  const dy = targetY - ball.y;
  const dist = Math.hypot(dx, dy) || 1;

  const power = Math.max(0.25, Math.min(1, chargeRatio));
  const speed = 540 + power * 225;
  const vz = 148 + power * 125;

  launchBall(ball, (dx / dSafe(dist)) * speed, (dy / dSafe(dist)) * speed, vz, shooter, {
    isShot: true,
    isThroughBall: false,
    passTargetId: null,
  });

  shooter.facing = Math.atan2(dy, dx);
  shooter.kickAnim = 0.28;
  stats[shooter.team].shots += 1;
  if (callbacks?.onShot) callbacks.onShot(shooter, ball, power);
}

function dSafe(d) {
  return d < 1 ? 1 : d;
}

export function applyPlayerMotion(p, moveX, moveY, wantSprint, hasBall, dt, onSprintDust) {
  if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
  if (p.stealImmunity > 0) p.stealImmunity = Math.max(0, p.stealImmunity - dt);
  if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - dt);
  if (p.aiPassCooldown > 0) p.aiPassCooldown = Math.max(0, p.aiPassCooldown - dt);
  if (p.sprintBoostTimer > 0) p.sprintBoostTimer = Math.max(0, p.sprintBoostTimer - dt);

  if (p.diveTimer > 0) {
    p.diveTimer = Math.max(0, p.diveTimer - dt);
    p.vx = p.diveVx * (0.45 + 0.55 * (p.diveTimer / 0.42));
    p.vy = p.diveVy * (0.45 + 0.55 * (p.diveTimer / 0.42));
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    clampPlayerToField(p, p.radius);
    return;
  }

  const mag = Math.hypot(moveX, moveY);
  const moving = mag > 0.05;
  const nx = moving ? moveX / mag : 0;
  const ny = moving ? moveY / mag : 0;

  if (p.exhausted && p.stamina >= 22) {
    p.exhausted = false;
  }
  const boosted = p.sprintBoostTimer > 0;
  const canSprint = (wantSprint || boosted) && moving && !p.exhausted && p.stamina > 2;
  p.sprinting = canSprint;

  if (canSprint && !boosted) {
    p.stamina = Math.max(0, p.stamina - 34 * dt);
    if (p.stamina <= 0.5) p.exhausted = true;
    if (onSprintDust && Math.random() < dt * 11) {
      onSprintDust(p.x - nx * 10, p.y - ny * 10);
    }
  } else if (canSprint && boosted) {
    if (onSprintDust && Math.random() < dt * 14) {
      onSprintDust(p.x - nx * 10, p.y - ny * 10);
    }
  } else {
    const recoverRate = moving ? 19 : 34;
    p.stamina = Math.min(100, p.stamina + recoverRate * dt);
  }

  let topSpeed = p.role === 'GK' ? GK_SPEED : (canSprint ? SPRINT_SPEED : BASE_SPEED);
  if (boosted) topSpeed *= 1.08;
  if (hasBall) topSpeed *= 0.92;
  if (p.exhausted) topSpeed *= 0.84;

  const targetVx = nx * topSpeed;
  const targetVy = ny * topSpeed;
  const accel = moving ? 13.8 : 10.5;
  const blend = 1 - Math.exp(-accel * dt);

  p.vx += (targetVx - p.vx) * blend;
  p.vy += (targetVy - p.vy) * blend;
  p.x += p.vx * dt;
  p.y += p.vy * dt;

  const speed = Math.hypot(p.vx, p.vy);
  if (speed > 18) {
    const desiredAngle = Math.atan2(p.vy, p.vx);
    let diff = desiredAngle - p.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.facing += diff * Math.min(1, dt * 14);
    p.stridePhase += speed * dt * 0.095;
  }

  clampPlayerToField(p, p.radius);
}

export function resolvePlayerCollisionsAndBallControl(players, ball, stats, callbacks) {
  // 1. Soft player-to-player body separation
  const minDist = PLAYER_RADIUS * 2.02;
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist && dist > 0.001) {
        const push = (minDist - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        clampPlayerToField(a, a.radius);
        clampPlayerToField(b, b.radius);
      }
    }
  }

  // 2. Ball possession, GK saves, tackles, and free-kick fouls
  const owner = getPlayerById(players, ball.ownerId);

  if (owner) {
    const dribbleDist = owner.radius + ball.radius - 1.5;
    ball.x = owner.x + Math.cos(owner.facing) * dribbleDist;
    ball.y = owner.y + Math.sin(owner.facing) * dribbleDist;
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    ball.z = 0;
    ball.lastTouchTeam = owner.team;
    ball.lastTouchPlayerId = owner.id;

    if (owner.stealImmunity <= 0) {
      for (const opp of players) {
        if (opp.team === owner.team || opp.tackleCooldown > 0) continue;
        const dist = Math.hypot(opp.x - ball.x, opp.y - ball.y);
        const reach = opp.role === 'GK' ? 25 : 21;
        if (dist < reach) {
          // Hard high-speed tackle in attacking half outside penalty box can draw a Free Kick!
          const oppSpeed = Math.hypot(opp.vx, opp.vy);
          const inAttackHalf = owner.team === 'red' ? owner.x > PITCH.cx + 20 : owner.x < PITCH.cx - 20;
          const oppTeam = owner.team === 'red' ? 'blue' : 'red';
          const outsideBox = !isInsidePenaltyBox(owner.x, owner.y, oppTeam);
          if (opp.role !== 'GK' && oppSpeed > 225 && inAttackHalf && outsideBox && callbacks?.onFoul) {
            if (callbacks.onFoul({ team: owner.team, x: owner.x, y: owner.y })) {
              return;
            }
          }

          ball.ownerId = opp.id;
          ball.passTargetId = null;
          ball.isShot = false;
          ball.isThroughBall = false;
          ball.throughBallTarget = null;
          opp.stealImmunity = 0.45;
          owner.tackleCooldown = 0.65;
          if (callbacks?.onTackle) callbacks.onTackle(opp, owner);
          break;
        }
      }
    }
    return;
  }

  // Free ball pickup / goalkeeper save
  for (const p of players) {
    if (p.tackleCooldown > 0) continue;
    if (ball.kickLockTimer > 0 && ball.lastTouchPlayerId === p.id) continue;

    const maxReachZ = p.role === 'GK' ? 38 : 22;
    if (ball.z > maxReachZ) continue;

    const dist = Math.hypot(p.x - ball.x, p.y - ball.y);
    const pickupRadius = p.role === 'GK'
      ? (p.diveTimer > 0 ? p.radius + ball.radius + 14 : p.radius + ball.radius + 7)
      : p.radius + ball.radius + 3.5;

    if (dist < pickupRadius) {
      const ballSpeed = Math.hypot(ball.vx, ball.vy);

      if (p.role === 'GK' && ball.isShot && ball.lastTouchTeam !== p.team && ballSpeed > 250) {
        stats[p.team].saves += 1;
        if (ballSpeed > 510) {
          const outDir = p.team === 'red' ? 1 : -1;
          const deflectY = (ball.y < PITCH.cy ? -1 : 1) * (155 + Math.random() * 115);
          // Slight chance of tipping wide past endline -> triggers dramatic Corner Kick!
          const tipWide = Math.random() < 0.35;
          launchBall(
            ball,
            tipWide ? -outDir * 140 : outDir * 290,
            deflectY,
            95,
            p,
            { isShot: false }
          );
          p.tackleCooldown = 0.3;
        } else {
          ball.ownerId = p.id;
          ball.isShot = false;
          ball.isThroughBall = false;
          ball.throughBallTarget = null;
          ball.passTargetId = null;
          ball.z = 0;
          p.stealImmunity = 0.55;
        }
        if (callbacks?.onSave) callbacks.onSave(p, ball);
        return;
      }

      ball.ownerId = p.id;
      ball.isShot = false;
      ball.isThroughBall = false;
      ball.throughBallTarget = null;
      ball.passTargetId = null;
      ball.z = 0;
      p.stealImmunity = 0.32;
      if (callbacks?.onTouch) callbacks.onTouch(p, ball);
      return;
    }
  }
}
