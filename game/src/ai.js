// Tactical 5v5 AI with difficulty scaling (Amateur / Pro / World Class): speed, pressing intensity, and diving GKs.

import { PITCH, getGoalCenter } from './pitch.js';
import {
  applyPlayerMotion, findBestPassTarget, findBestThroughBallTarget,
  getPlayerById, performLeadPass, performShot, performThroughBall,
} from './players.js';

export const DIFFICULTIES = Object.freeze({
  amateur:    { label: 'AMATEUR',     speedMult: 0.76, pressDist: 108, pressStam: 55, goalGap: 34, doublePress: false, shotRate: 0.62, passRate: 0.65, diveMult: 0.78, penRead: 0.14 },
  pro:        { label: 'PRO',         speedMult: 0.96, pressDist: 48,  pressStam: 30, goalGap: 10, doublePress: false, shotRate: 1.00, passRate: 1.00, diveMult: 1.00, penRead: 0.28 },
  worldclass: { label: 'WORLD CLASS', speedMult: 1.12, pressDist: 20,  pressStam: 10, goalGap: 4,  doublePress: true,  shotRate: 1.38, passRate: 1.35, diveMult: 1.18, penRead: 0.44 },
});

export function getDifficultyConfig(key) {
  return DIFFICULTIES[key] || DIFFICULTIES.pro;
}

export function updateAIPlayers(players, ball, activeHumanId, dt, stats, callbacks, difficulty = 'pro') {
  const owner = getPlayerById(players, ball.ownerId);
  const blueCfg = getDifficultyConfig(difficulty);
  const redPress = findClosestOutfields(players, 'red', ball.x, ball.y, activeHumanId, 1);
  const bluePress = findClosestOutfields(players, 'blue', ball.x, ball.y, null, blueCfg.doublePress ? 2 : 1);

  for (const p of players) {
    if (p.id === activeHumanId) continue;
    const cfg = p.team === 'blue' ? blueCfg : DIFFICULTIES.pro;

    if (p.role === 'GK') {
      updateGoalkeeperAI(p, players, ball, owner, dt, stats, callbacks, cfg);
      continue;
    }
    if (owner && owner.id === p.id) {
      updateBallCarrierAI(p, players, ball, dt, stats, callbacks, cfg);
    } else if (owner && owner.team === p.team) {
      updateAttackingSupportAI(p, ball, owner, dt, callbacks, cfg);
    } else {
      const pressers = p.team === 'blue' ? bluePress : redPress;
      updateDefendingAI(p, players, ball, owner, pressers.includes(p.id), dt, callbacks, cfg);
    }
  }
}

function findClosestOutfields(players, team, x, y, excludeId, count) {
  return players
    .filter((p) => p.team === team && p.role !== 'GK' && p.id !== excludeId)
    .map((p) => ({ id: p.id, d: Math.hypot(p.x - x, p.y - y) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, count)
    .map((e) => e.id);
}

function updateGoalkeeperAI(gk, players, ball, owner, dt, stats, cb, cfg) {
  const goal = getGoalCenter(gk.team);
  const outDir = gk.team === 'red' ? 1 : -1;

  if (owner && owner.id === gk.id) {
    applyPlayerMotion(gk, outDir * 0.4, 0, false, true, dt, cb?.onSprintDust, cfg.speedMult);
    if (gk.aiPassCooldown <= 0) {
      const target = findBestPassTarget(gk, players, outDir, (Math.random() - 0.5) * 0.8);
      if (target) { performLeadPass(gk, target, ball, stats, cb); gk.aiPassCooldown = 0.7; }
    }
    return;
  }

  const headingToGoal = gk.team === 'red' ? ball.vx < -175 : ball.vx > 175;
  const distToGoalX = Math.abs(ball.x - goal.x);
  if (!owner && headingToGoal && distToGoalX < 340 && gk.diveTimer <= 0 && gk.tackleCooldown <= 0) {
    const tLine = Math.max(0.05, Math.abs((gk.x - ball.x) / ball.vx));
    const predY = ball.y + ball.vy * tLine;
    if (predY > PITCH.goalTop - 32 && predY < PITCH.goalBottom + 32) {
      const dy = predY - gk.y;
      if (Math.abs(dy) > 14 && Math.abs(dy) < 125) {
        gk.diveTimer = 0.42;
        gk.diveVx = outDir * 32;
        gk.diveVy = Math.sign(dy) * Math.min(370, Math.max(200, Math.abs(dy) * 3.9 * cfg.diveMult));
        gk.facing = Math.atan2(gk.diveVy, outDir * 40);
        applyPlayerMotion(gk, 0, 0, false, false, dt, null, cfg.speedMult);
        return;
      }
    }
  }

  const tx = goal.x + outDir * Math.min(46, Math.max(22, distToGoalX * 0.14));
  const ty = goal.y + (Math.max(PITCH.goalTop + 14, Math.min(PITCH.goalBottom - 14, ball.y)) - goal.y) * 0.82;
  const dx = tx - gk.x, dy = ty - gk.y, dist = Math.hypot(dx, dy);
  applyPlayerMotion(gk, dist > 4 ? dx / dist : 0, dist > 4 ? dy / dist : 0, dist > 36, false, dt, null, cfg.speedMult);
  gk.facing = Math.atan2(ball.y - gk.y, ball.x - gk.x);
}

function updateBallCarrierAI(p, players, ball, dt, stats, cb, cfg) {
  const oppGoal = getGoalCenter(p.team === 'red' ? 'blue' : 'red');
  const dir = p.team === 'red' ? 1 : -1;
  const distGoal = Math.hypot(oppGoal.x - p.x, oppGoal.y - p.y);

  if (distGoal < 270 && p.aiPassCooldown <= 0) {
    const chance = (distGoal < 185 ? 0.94 : 0.44) * cfg.shotRate;
    if (Math.random() < chance * dt * 4.5) {
      performShot(p, ball, dir, p.y < PITCH.cy ? 0.74 : -0.74, 0.48 + Math.random() * 0.44, stats, cb);
      p.aiPassCooldown = 0.65;
      return;
    }
  }

  let nearestOpp = Infinity, evadeX = 0, evadeY = 0;
  for (const opp of players) {
    if (opp.team === p.team) continue;
    const dx = p.x - opp.x, dy = p.y - opp.y, d = Math.hypot(dx, dy);
    if (d < nearestOpp) nearestOpp = d;
    if (d < 85 && d > 1) { evadeX += (dx / d) * (85 - d) / 85; evadeY += (dy / d) * (85 - d) / 85; }
  }

  if (p.aiPassCooldown <= 0 && distGoal > 210 && Math.random() < dt * 0.65 * cfg.passRate) {
    const tb = findBestThroughBallTarget(p, players, dir, 0);
    if (tb) { performThroughBall(p, tb, ball, stats, cb); p.aiPassCooldown = 0.95; return; }
  }
  if (p.aiPassCooldown <= 0 && (nearestOpp < 68 || Math.random() < dt * 0.9 * cfg.passRate)) {
    const target = findBestPassTarget(p, players, dir, evadeY * 0.5);
    if (target && (nearestOpp < 68 || (target.x - p.x) * dir > 75)) {
      performLeadPass(p, target, ball, stats, cb);
      p.aiPassCooldown = 0.8;
      return;
    }
  }

  const gx = (oppGoal.x - p.x) / (distGoal || 1), gy = (oppGoal.y - p.y) / (distGoal || 1);
  applyPlayerMotion(p, gx + evadeX * 0.75, gy + evadeY * 0.95, nearestOpp < 110 && p.stamina > cfg.pressStam, true, dt, cb?.onSprintDust, cfg.speedMult);
}

function updateAttackingSupportAI(p, ball, owner, dt, cb, cfg) {
  const halfW = PITCH.width * 0.5, halfH = PITCH.height * 0.5;
  const dir = p.team === 'red' ? 1 : -1;
  const prog = (ball.x - PITCH.cx) / halfW;
  let tx = PITCH.cx + p.homeNormX * halfW + dir * 120 + prog * 95;
  let ty = PITCH.cy + p.homeNormY * halfH;

  if (p.role === 'FWD') {
    tx = Math.max(PITCH.left + 120, Math.min(PITCH.right - 120, ball.x + dir * 195));
    ty = ball.y < PITCH.cy ? PITCH.cy + 112 : PITCH.cy - 112;
  } else if (p.role === 'MID') {
    const far = (p.homeNormY < 0 && ball.y > PITCH.cy) || (p.homeNormY > 0 && ball.y < PITCH.cy);
    tx = ball.x + dir * (far ? 115 : -45);
    ty = p.homeNormY < 0 ? PITCH.top + 78 : PITCH.bottom - 78;
  } else if (p.role === 'DEF') {
    tx = PITCH.cx - dir * 115 + prog * 95;
    ty = PITCH.cy + (ball.y - PITCH.cy) * 0.28;
  }

  if (Math.hypot(tx - owner.x, ty - owner.y) < 120) tx += dir * 85;
  tx = Math.max(PITCH.left + 58, Math.min(PITCH.right - 58, tx));
  ty = Math.max(PITCH.top + 42, Math.min(PITCH.bottom - 42, ty));
  const dx = tx - p.x, dy = ty - p.y, dist = Math.hypot(dx, dy);
  if (dist > 14) applyPlayerMotion(p, dx / dist, dy / dist, dist > 115 && p.stamina > 42, false, dt, cb?.onSprintDust, cfg.speedMult);
  else { applyPlayerMotion(p, 0, 0, false, false, dt, null, cfg.speedMult); p.facing = Math.atan2(ball.y - p.y, ball.x - p.x); }
}

function updateDefendingAI(p, players, ball, owner, isPresser, dt, cb, cfg) {
  const ownGoal = getGoalCenter(p.team);
  const dir = p.team === 'red' ? 1 : -1;
  const halfW = PITCH.width * 0.5, halfH = PITCH.height * 0.5;

  if (ball.passTargetId === p.id) {
    const mx = ball.isThroughBall && ball.throughBallTarget ? ball.throughBallTarget.x : ball.x + ball.vx * 0.25;
    const my = ball.isThroughBall && ball.throughBallTarget ? ball.throughBallTarget.y : ball.y + ball.vy * 0.25;
    const dx = mx - p.x, dy = my - p.y, d = Math.hypot(dx, dy);
    if (d > 8) { applyPlayerMotion(p, dx / d, dy / d, true, false, dt, cb?.onSprintDust, cfg.speedMult); return; }
  }

  let tx, ty, sprint = false;
  if (isPresser) {
    const lx = ball.x + ball.vx * 0.14, ly = ball.y + ball.vy * 0.14;
    const gx = ownGoal.x - lx, gy = ownGoal.y - ly, gl = Math.hypot(gx, gy) || 1;
    tx = lx + (gx / gl) * cfg.goalGap;
    ty = ly + (gy / gl) * cfg.goalGap;
    sprint = Math.hypot(tx - p.x, ty - p.y) > cfg.pressDist && p.stamina > cfg.pressStam;
  } else if (p.role === 'FWD') {
    tx = PITCH.cx + dir * 38 + (ball.x - PITCH.cx) * 0.28;
    ty = PITCH.cy + (ball.y < PITCH.cy ? 76 : -76);
    sprint = Math.hypot(tx - p.x, ty - p.y) > 130 && p.stamina > 45;
  } else if (p.role === 'DEF') {
    tx = ownGoal.x * 0.54 + ball.x * 0.46;
    ty = PITCH.cy + (ball.y - PITCH.cy) * 0.55;
    sprint = Math.hypot(tx - p.x, ty - p.y) > 95 && p.stamina > 35;
  } else {
    const mark = findOpponentToMark(p, players, owner);
    tx = mark ? mark.x * 0.62 + ownGoal.x * 0.23 + ball.x * 0.15 : PITCH.cx + p.homeNormX * halfW * 0.78 + (ball.x - PITCH.cx) * 0.22;
    ty = mark ? mark.y * 0.72 + PITCH.cy * 0.15 + ball.y * 0.13 : PITCH.cy + p.homeNormY * halfH * 0.86;
    sprint = Math.hypot(tx - p.x, ty - p.y) > 120 && p.stamina > 45;
  }

  tx = Math.max(PITCH.left + 44, Math.min(PITCH.right - 44, tx));
  ty = Math.max(PITCH.top + 36, Math.min(PITCH.bottom - 36, ty));
  const dx = tx - p.x, dy = ty - p.y, dist = Math.hypot(dx, dy);
  if (dist > 10) applyPlayerMotion(p, dx / dist, dy / dist, sprint, false, dt, cb?.onSprintDust, cfg.speedMult);
  else { applyPlayerMotion(p, 0, 0, false, false, dt, null, cfg.speedMult); p.facing = Math.atan2(ball.y - p.y, ball.x - p.x); }
}

function findOpponentToMark(def, players, owner) {
  let best = null, bestD = Infinity;
  for (const opp of players) {
    if (opp.team === def.team || opp.role === 'GK' || (owner && opp.id === owner.id)) continue;
    const d = Math.hypot(opp.x - def.x, opp.y - def.y);
    if (d < bestD) { bestD = d; best = opp; }
  }
  return best;
}
