// Tactical 5v5 AI: balanced pitch-wide spacing, through-ball runs, pressing, marking, and diving GKs.

import { PITCH, getGoalCenter } from './pitch.js';
import {
  applyPlayerMotion,
  findBestPassTarget,
  findBestThroughBallTarget,
  getPlayerById,
  performLeadPass,
  performShot,
  performThroughBall,
} from './players.js';

export function updateAIPlayers(players, ball, activeHumanId, dt, stats, callbacks) {
  const owner = getPlayerById(players, ball.ownerId);

  const presserByTeam = {
    red: findClosestOutfield(players, 'red', ball.x, ball.y, activeHumanId),
    blue: findClosestOutfield(players, 'blue', ball.x, ball.y, null),
  };

  for (const p of players) {
    if (p.id === activeHumanId) continue;

    if (p.role === 'GK') {
      updateGoalkeeperAI(p, players, ball, owner, dt, stats, callbacks);
      continue;
    }

    const hasBall = owner && owner.id === p.id;
    if (hasBall) {
      updateBallCarrierAI(p, players, ball, dt, stats, callbacks);
    } else if (owner && owner.team === p.team) {
      updateAttackingSupportAI(p, players, ball, owner, dt, callbacks);
    } else {
      const isPresser = presserByTeam[p.team] === p.id;
      updateDefendingAI(p, players, ball, owner, isPresser, dt, callbacks);
    }
  }
}

function findClosestOutfield(players, team, x, y, excludeId) {
  let bestId = null;
  let bestDist = Infinity;
  for (const p of players) {
    if (p.team !== team || p.role === 'GK' || p.id === excludeId) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) {
      bestDist = d;
      bestId = p.id;
    }
  }
  return bestId;
}

function updateGoalkeeperAI(gk, players, ball, owner, dt, stats, callbacks) {
  const goal = getGoalCenter(gk.team);
  const outDir = gk.team === 'red' ? 1 : -1;

  if (owner && owner.id === gk.id) {
    applyPlayerMotion(gk, outDir * 0.4, 0, false, true, dt, callbacks?.onSprintDust);
    if (gk.aiPassCooldown <= 0) {
      const target = findBestPassTarget(gk, players, outDir, (Math.random() - 0.5) * 0.8);
      if (target) {
        performLeadPass(gk, target, ball, stats, callbacks);
        gk.aiPassCooldown = 0.7;
      }
    }
    return;
  }

  // Trigger dramatic athletic dive for incoming shots
  const headingToGoal = gk.team === 'red' ? ball.vx < -175 : ball.vx > 175;
  const distToGoalX = Math.abs(ball.x - goal.x);
  if (
    !owner &&
    headingToGoal &&
    distToGoalX < 340 &&
    gk.diveTimer <= 0 &&
    gk.tackleCooldown <= 0
  ) {
    const timeToLine = Math.max(0.05, Math.abs((gk.x - ball.x) / ball.vx));
    const predY = ball.y + ball.vy * timeToLine;
    if (predY > PITCH.goalTop - 32 && predY < PITCH.goalBottom + 32) {
      const dy = predY - gk.y;
      if (Math.abs(dy) > 14 && Math.abs(dy) < 125) {
        const diveSpeed = Math.min(350, Math.max(215, Math.abs(dy) * 3.9));
        gk.diveTimer = 0.42;
        gk.diveVx = outDir * 32;
        gk.diveVy = Math.sign(dy) * diveSpeed;
        gk.facing = Math.atan2(gk.diveVy, outDir * 40);
        applyPlayerMotion(gk, 0, 0, false, false, dt, null);
        return;
      }
    }
  }

  const targetX = goal.x + outDir * Math.min(46, Math.max(22, distToGoalX * 0.14));
  const clampedBallY = Math.max(PITCH.goalTop + 14, Math.min(PITCH.goalBottom - 14, ball.y));
  const targetY = goal.y + (clampedBallY - goal.y) * 0.82;

  const dx = targetX - gk.x;
  const dy = targetY - gk.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 4) {
    applyPlayerMotion(gk, dx / dist, dy / dist, dist > 36, false, dt, null);
  } else {
    applyPlayerMotion(gk, 0, 0, false, false, dt, null);
  }
  gk.facing = Math.atan2(ball.y - gk.y, ball.x - gk.x);
}

function updateBallCarrierAI(p, players, ball, dt, stats, callbacks) {
  const oppTeam = p.team === 'red' ? 'blue' : 'red';
  const oppGoal = getGoalCenter(oppTeam);
  const attackDir = p.team === 'red' ? 1 : -1;

  const distToGoal = Math.hypot(oppGoal.x - p.x, oppGoal.y - p.y);

  // Shoot when in dangerous range
  if (distToGoal < 270 && p.aiPassCooldown <= 0) {
    const shotChance = distToGoal < 185 ? 0.94 : 0.44;
    if (Math.random() < shotChance * dt * 4.5) {
      const aimY = p.y < PITCH.cy ? 0.74 : -0.74;
      const charge = 0.48 + Math.random() * 0.44;
      performShot(p, ball, attackDir, aimY, charge, stats, callbacks);
      p.aiPassCooldown = 0.65;
      return;
    }
  }

  let nearestOppDist = Infinity;
  let evadeX = 0;
  let evadeY = 0;
  for (const opp of players) {
    if (opp.team === p.team) continue;
    const dx = p.x - opp.x;
    const dy = p.y - opp.y;
    const d = Math.hypot(dx, dy);
    if (d < nearestOppDist) nearestOppDist = d;
    if (d < 85 && d > 1) {
      evadeX += (dx / d) * (85 - d) / 85;
      evadeY += (dy / d) * (85 - d) / 85;
    }
  }

  // Look for a slicing through-ball first when advancing from midfield
  if (p.aiPassCooldown <= 0 && distToGoal > 210 && Math.random() < dt * 0.65) {
    const tb = findBestThroughBallTarget(p, players, attackDir, 0);
    if (tb) {
      performThroughBall(p, tb, ball, stats, callbacks);
      p.aiPassCooldown = 0.95;
      return;
    }
  }

  // Standard lead pass under pressure or to advance play
  if (p.aiPassCooldown <= 0 && (nearestOppDist < 68 || Math.random() < dt * 0.9)) {
    const target = findBestPassTarget(p, players, attackDir, evadeY * 0.5);
    if (target) {
      const targetProgress = (target.x - p.x) * attackDir;
      if (nearestOppDist < 68 || targetProgress > 75) {
        performLeadPass(p, target, ball, stats, callbacks);
        p.aiPassCooldown = 0.8;
        return;
      }
    }
  }

  const gx = (oppGoal.x - p.x) / (distToGoal || 1);
  const gy = (oppGoal.y - p.y) / (distToGoal || 1);
  const moveX = gx + evadeX * 0.75;
  const moveY = gy + evadeY * 0.95;
  const wantSprint = nearestOppDist < 110 && p.stamina > 35;

  applyPlayerMotion(p, moveX, moveY, wantSprint, true, dt, callbacks?.onSprintDust);
}

function updateAttackingSupportAI(p, players, ball, owner, dt, callbacks) {
  const halfW = PITCH.width * 0.5;
  const halfH = PITCH.height * 0.5;
  const attackDir = p.team === 'red' ? 1 : -1;
  const ballProgress = (ball.x - PITCH.cx) / halfW;

  let targetX = PITCH.cx + p.homeNormX * halfW + attackDir * 120 + ballProgress * 95;
  let targetY = PITCH.cy + p.homeNormY * halfH;

  if (p.role === 'FWD') {
    // Stretch the defense with diagonal forward runs into open through-ball channels
    targetX = Math.max(PITCH.left + 120, Math.min(PITCH.right - 120, ball.x + attackDir * 195));
    targetY = ball.y < PITCH.cy ? PITCH.cy + 112 : PITCH.cy - 112;
  } else if (p.role === 'MID') {
    // Hold wide flanks & stagger depth so the pitch stays populated across all thirds
    const isFarFlank = (p.homeNormY < 0 && ball.y > PITCH.cy) || (p.homeNormY > 0 && ball.y < PITCH.cy);
    targetX = ball.x + attackDir * (isFarFlank ? 115 : -45);
    targetY = p.homeNormY < 0 ? PITCH.top + 78 : PITCH.bottom - 78;
  } else if (p.role === 'DEF') {
    // Anchor midfield / own half so back third never empties out
    targetX = PITCH.cx - attackDir * 115 + ballProgress * 95;
    targetY = PITCH.cy + (ball.y - PITCH.cy) * 0.28;
  }

  const dxOwner = targetX - owner.x;
  const dyOwner = targetY - owner.y;
  if (Math.hypot(dxOwner, dyOwner) < 120) {
    targetX += attackDir * 85;
  }

  targetX = Math.max(PITCH.left + 58, Math.min(PITCH.right - 58, targetX));
  targetY = Math.max(PITCH.top + 42, Math.min(PITCH.bottom - 42, targetY));

  const dx = targetX - p.x;
  const dy = targetY - p.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 14) {
    const sprint = dist > 115 && p.stamina > 42;
    applyPlayerMotion(p, dx / dist, dy / dist, sprint, false, dt, callbacks?.onSprintDust);
  } else {
    applyPlayerMotion(p, 0, 0, false, false, dt, null);
    p.facing = Math.atan2(ball.y - p.y, ball.x - p.x);
  }
}

function updateDefendingAI(p, players, ball, owner, isPresser, dt, callbacks) {
  const ownGoal = getGoalCenter(p.team);
  const attackDir = p.team === 'red' ? 1 : -1;
  const halfW = PITCH.width * 0.5;
  const halfH = PITCH.height * 0.5;

  // Sprint onto incoming pass or through-ball target space!
  if (ball.passTargetId === p.id) {
    const meetX = ball.isThroughBall && ball.throughBallTarget
      ? ball.throughBallTarget.x
      : ball.x + ball.vx * 0.25;
    const meetY = ball.isThroughBall && ball.throughBallTarget
      ? ball.throughBallTarget.y
      : ball.y + ball.vy * 0.25;
    const dx = meetX - p.x;
    const dy = meetY - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 8) {
      applyPlayerMotion(p, dx / d, dy / d, true, false, dt, callbacks?.onSprintDust);
      return;
    }
  }

  let targetX;
  let targetY;
  let wantSprint = false;

  if (isPresser) {
    const leadX = ball.x + ball.vx * 0.14;
    const leadY = ball.y + ball.vy * 0.14;
    const toGoalX = ownGoal.x - leadX;
    const toGoalY = ownGoal.y - leadY;
    const gLen = Math.hypot(toGoalX, toGoalY) || 1;
    targetX = leadX + (toGoalX / gLen) * 10;
    targetY = leadY + (toGoalY / gLen) * 10;
    wantSprint = Math.hypot(targetX - p.x, targetY - p.y) > 48 && p.stamina > 30;
  } else if (p.role === 'FWD') {
    // Stay poised near the halfway line as a counter-attack outlet!
    targetX = PITCH.cx + attackDir * 38 + (ball.x - PITCH.cx) * 0.28;
    targetY = PITCH.cy + (ball.y < PITCH.cy ? 76 : -76);
    wantSprint = Math.hypot(targetX - p.x, targetY - p.y) > 130 && p.stamina > 45;
  } else if (p.role === 'DEF') {
    targetX = ownGoal.x * 0.54 + ball.x * 0.46;
    targetY = PITCH.cy + (ball.y - PITCH.cy) * 0.55;
    wantSprint = Math.hypot(targetX - p.x, targetY - p.y) > 95 && p.stamina > 35;
  } else {
    const mark = findOpponentToMark(p, players, owner);
    if (mark) {
      targetX = mark.x * 0.62 + ownGoal.x * 0.23 + ball.x * 0.15;
      targetY = mark.y * 0.72 + PITCH.cy * 0.15 + ball.y * 0.13;
    } else {
      targetX = PITCH.cx + p.homeNormX * halfW * 0.78 + (ball.x - PITCH.cx) * 0.22;
      targetY = PITCH.cy + p.homeNormY * halfH * 0.86;
    }
    wantSprint = Math.hypot(targetX - p.x, targetY - p.y) > 120 && p.stamina > 45;
  }

  targetX = Math.max(PITCH.left + 44, Math.min(PITCH.right - 44, targetX));
  targetY = Math.max(PITCH.top + 36, Math.min(PITCH.bottom - 36, targetY));

  const dx = targetX - p.x;
  const dy = targetY - p.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 10) {
    applyPlayerMotion(p, dx / dist, dy / dist, wantSprint, false, dt, callbacks?.onSprintDust);
  } else {
    applyPlayerMotion(p, 0, 0, false, false, dt, null);
    p.facing = Math.atan2(ball.y - p.y, ball.x - p.x);
  }
}

function findOpponentToMark(defender, players, owner) {
  let best = null;
  let bestDist = Infinity;
  for (const opp of players) {
    if (opp.team === defender.team || opp.role === 'GK') continue;
    if (owner && opp.id === owner.id) continue;
    const d = Math.hypot(opp.x - defender.x, opp.y - defender.y);
    if (d < bestDist) {
      bestDist = d;
      best = opp;
    }
  }
  return best;
}
