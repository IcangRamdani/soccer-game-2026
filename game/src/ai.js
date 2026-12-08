// Tactical 5v5 AI with difficulty scaling (Amateur / Pro / World Class): speed, pressing, formations, and diving GKs.

import { PITCH, getGoalCenter } from './pitch.js';
import { applyPlayerMotion, findBestPassTarget, findBestThroughBallTarget, getPlayerById, performLeadPass, performShot, performThroughBall } from './players.js';

export const DIFFICULTIES = Object.freeze({
  amateur:    { label: 'AMATEUR',     speedMult: 0.76, pressDist: 108, pressStam: 55, goalGap: 34, doublePress: false, shotRate: 0.62, passRate: 0.65, diveMult: 0.78, penRead: 0.14 },
  pro:        { label: 'PRO',         speedMult: 0.96, pressDist: 48,  pressStam: 30, goalGap: 10, doublePress: false, shotRate: 1.00, passRate: 1.00, diveMult: 1.00, penRead: 0.28 },
  worldclass: { label: 'WORLD CLASS', speedMult: 1.12, pressDist: 20,  pressStam: 10, goalGap: 4,  doublePress: true,  shotRate: 1.38, passRate: 1.35, diveMult: 1.18, penRead: 0.44 },
});

export const getDifficultyConfig = (k) => DIFFICULTIES[k] || DIFFICULTIES.pro;

export function updateAIPlayers(players, ball, activeHumanId, dt, stats, cb, difficulty = 'pro') {
  const owner = getPlayerById(players, ball.ownerId), blueCfg = getDifficultyConfig(difficulty);
  const redPress = findClosestOutfields(players, 'red', ball.x, ball.y, activeHumanId, 1);
  const bluePress = findClosestOutfields(players, 'blue', ball.x, ball.y, null, blueCfg.doublePress ? 2 : 1);
  for (const p of players) {
    if (p.id === activeHumanId) continue;
    const cfg = p.team === 'blue' ? blueCfg : DIFFICULTIES.pro;
    if (p.role === 'GK') updateGoalkeeperAI(p, players, ball, owner, dt, stats, cb, cfg);
    else if (owner?.id === p.id) updateBallCarrierAI(p, players, ball, dt, stats, cb, cfg);
    else if (owner?.team === p.team) updateAttackingSupportAI(p, ball, owner, dt, cb, cfg);
    else updateDefendingAI(p, players, ball, owner, (p.team === 'blue' ? bluePress : redPress).includes(p.id), dt, cb, cfg);
  }
}

const findClosestOutfields = (players, team, x, y, exId, count) =>
  players.filter((p) => p.team === team && p.role !== 'GK' && p.id !== exId)
    .map((p) => ({ id: p.id, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d).slice(0, count).map((e) => e.id);

function updateGoalkeeperAI(gk, players, ball, owner, dt, stats, cb, cfg) {
  const goal = getGoalCenter(gk.team), outDir = gk.team === 'red' ? 1 : -1;
  if (owner?.id === gk.id) {
    applyPlayerMotion(gk, outDir * 0.4, 0, false, true, dt, cb?.onSprintDust, cfg.speedMult);
    if (gk.aiPassCooldown <= 0) {
      const t = findBestPassTarget(gk, players, outDir, (Math.random() - 0.5) * 0.8);
      if (t) { performLeadPass(gk, t, ball, stats, cb); gk.aiPassCooldown = 0.7; }
    }
    return;
  }
  const heading = gk.team === 'red' ? ball.vx < -175 : ball.vx > 175, distX = Math.abs(ball.x - goal.x);
  if (!owner && heading && distX < 340 && gk.diveTimer <= 0 && gk.tackleCooldown <= 0) {
    const predY = ball.y + ball.vy * Math.max(0.05, Math.abs((gk.x - ball.x) / ball.vx));
    if (predY > PITCH.goalTop - 32 && predY < PITCH.goalBottom + 32) {
      const dy = predY - gk.y;
      if (Math.abs(dy) > 14 && Math.abs(dy) < 125) {
        gk.diveTimer = 0.42; gk.diveVx = outDir * 32;
        gk.diveVy = Math.sign(dy) * Math.min(370, Math.max(200, Math.abs(dy) * 3.9 * cfg.diveMult));
        gk.facing = Math.atan2(gk.diveVy, outDir * 40);
        applyPlayerMotion(gk, 0, 0, false, false, dt, null, cfg.speedMult); return;
      }
    }
  }
  const tx = goal.x + outDir * Math.min(46, Math.max(22, distX * 0.14));
  const ty = goal.y + (Math.max(PITCH.goalTop + 14, Math.min(PITCH.goalBottom - 14, ball.y)) - goal.y) * 0.82;
  const dx = tx - gk.x, dy = ty - gk.y, d = Math.hypot(dx, dy);
  applyPlayerMotion(gk, d > 4 ? dx / d : 0, d > 4 ? dy / d : 0, d > 36, false, dt, null, cfg.speedMult);
  gk.facing = Math.atan2(ball.y - gk.y, ball.x - gk.x);
}

function updateBallCarrierAI(p, players, ball, dt, stats, cb, cfg) {
  const oppGoal = getGoalCenter(p.team === 'red' ? 'blue' : 'red'), dir = p.team === 'red' ? 1 : -1;
  const distGoal = Math.hypot(oppGoal.x - p.x, oppGoal.y - p.y);
  if (distGoal < 270 && p.aiPassCooldown <= 0 && Math.random() < (distGoal < 185 ? 0.94 : 0.44) * cfg.shotRate * dt * 4.5) {
    performShot(p, ball, dir, p.y < PITCH.cy ? 0.74 : -0.74, 0.48 + Math.random() * 0.44, stats, cb);
    p.aiPassCooldown = 0.65; return;
  }
  let near = Infinity, ex = 0, ey = 0;
  for (const o of players) {
    if (o.team === p.team) continue;
    const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy);
    if (d < near) near = d;
    if (d < 85 && d > 1) { ex += (dx / d) * (85 - d) / 85; ey += (dy / d) * (85 - d) / 85; }
  }
  if (p.aiPassCooldown <= 0 && distGoal > 210 && Math.random() < dt * 0.65 * cfg.passRate) {
    const tb = findBestThroughBallTarget(p, players, dir, 0);
    if (tb) { performThroughBall(p, tb, ball, stats, cb); p.aiPassCooldown = 0.95; return; }
  }
  if (p.aiPassCooldown <= 0 && (near < 68 || Math.random() < dt * 0.9 * cfg.passRate)) {
    const t = findBestPassTarget(p, players, dir, ey * 0.5);
    if (t && (near < 68 || (t.x - p.x) * dir > 75)) { performLeadPass(p, t, ball, stats, cb); p.aiPassCooldown = 0.8; return; }
  }
  applyPlayerMotion(p, (oppGoal.x - p.x) / (distGoal || 1) + ex * 0.75, (oppGoal.y - p.y) / (distGoal || 1) + ey * 0.95, near < 110 && p.stamina > cfg.pressStam, true, dt, cb?.onSprintDust, cfg.speedMult);
}

function updateAttackingSupportAI(p, ball, owner, dt, cb, cfg) {
  const hw = PITCH.width * 0.5, hh = PITCH.height * 0.5, dir = p.team === 'red' ? 1 : -1, prog = (ball.x - PITCH.cx) / hw;
  let tx = PITCH.cx + p.homeNormX * hw + dir * 120 + prog * 95, ty = PITCH.cy + p.homeNormY * hh;
  if (p.role === 'FWD') {
    tx = Math.max(PITCH.left + 120, Math.min(PITCH.right - 120, ball.x + dir * 195));
    ty = Math.abs(p.homeNormY) > 0.1 ? PITCH.cy + p.homeNormY * hh * 0.92 : (ball.y < PITCH.cy ? PITCH.cy + 112 : PITCH.cy - 112);
  } else if (p.role === 'MID') {
    const isC = Math.abs(p.homeNormY) < 0.1, far = (p.homeNormY < 0 && ball.y > PITCH.cy) || (p.homeNormY > 0 && ball.y < PITCH.cy);
    tx = isC && Math.abs(p.homeNormX) > 0.35 ? PITCH.cx - dir * 75 + prog * 90 : ball.x + dir * (far ? 115 : -45);
    ty = isC ? PITCH.cy + (ball.y - PITCH.cy) * 0.35 : (p.homeNormY < 0 ? PITCH.top + 78 : PITCH.bottom - 78);
  } else if (p.role === 'DEF') { tx = PITCH.cx - dir * 115 + prog * 95; ty = PITCH.cy + (ball.y - PITCH.cy) * 0.28; }
  if (Math.hypot(tx - owner.x, ty - owner.y) < 120) tx += dir * 85;
  tx = Math.max(PITCH.left + 58, Math.min(PITCH.right - 58, tx)); ty = Math.max(PITCH.top + 42, Math.min(PITCH.bottom - 42, ty));
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
  if (d > 14) applyPlayerMotion(p, dx / d, dy / d, d > 115 && p.stamina > 42, false, dt, cb?.onSprintDust, cfg.speedMult);
  else { applyPlayerMotion(p, 0, 0, false, false, dt, null, cfg.speedMult); p.facing = Math.atan2(ball.y - p.y, ball.x - p.x); }
}

function updateDefendingAI(p, players, ball, owner, isPresser, dt, cb, cfg) {
  const ownGoal = getGoalCenter(p.team), dir = p.team === 'red' ? 1 : -1, hw = PITCH.width * 0.5, hh = PITCH.height * 0.5;
  if (ball.passTargetId === p.id) {
    const mx = ball.isThroughBall && ball.throughBallTarget ? ball.throughBallTarget.x : ball.x + ball.vx * 0.25;
    const my = ball.isThroughBall && ball.throughBallTarget ? ball.throughBallTarget.y : ball.y + ball.vy * 0.25;
    const dx = mx - p.x, dy = my - p.y, d = Math.hypot(dx, dy);
    if (d > 8) { applyPlayerMotion(p, dx / d, dy / d, true, false, dt, cb?.onSprintDust, cfg.speedMult); return; }
  }
  let tx, ty, sprint = false;
  if (isPresser) {
    const lx = ball.x + ball.vx * 0.14, ly = ball.y + ball.vy * 0.14, gx = ownGoal.x - lx, gy = ownGoal.y - ly, gl = Math.hypot(gx, gy) || 1;
    tx = lx + (gx / gl) * cfg.goalGap; ty = ly + (gy / gl) * cfg.goalGap;
    sprint = Math.hypot(tx - p.x, ty - p.y) > cfg.pressDist && p.stamina > cfg.pressStam;
  } else if (p.role === 'FWD') {
    tx = PITCH.cx + dir * 38 + (ball.x - PITCH.cx) * 0.28;
    ty = Math.abs(p.homeNormY) > 0.1 ? PITCH.cy + p.homeNormY * hh * 0.78 : PITCH.cy + (ball.y < PITCH.cy ? 76 : -76);
    sprint = Math.hypot(tx - p.x, ty - p.y) > 130 && p.stamina > 45;
  } else if (p.role === 'DEF') {
    tx = ownGoal.x * 0.54 + ball.x * 0.46; ty = PITCH.cy + (ball.y - PITCH.cy) * 0.55;
    sprint = Math.hypot(tx - p.x, ty - p.y) > 95 && p.stamina > 35;
  } else {
    const m = findOpponentToMark(p, players, owner);
    tx = m ? m.x * 0.62 + ownGoal.x * 0.23 + ball.x * 0.15 : PITCH.cx + p.homeNormX * hw * 0.78 + (ball.x - PITCH.cx) * 0.22;
    ty = m ? m.y * 0.72 + PITCH.cy * 0.15 + ball.y * 0.13 : PITCH.cy + p.homeNormY * hh * 0.86;
    sprint = Math.hypot(tx - p.x, ty - p.y) > 120 && p.stamina > 45;
  }
  tx = Math.max(PITCH.left + 44, Math.min(PITCH.right - 44, tx)); ty = Math.max(PITCH.top + 36, Math.min(PITCH.bottom - 36, ty));
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
  if (d > 10) applyPlayerMotion(p, dx / d, dy / d, sprint, false, dt, cb?.onSprintDust, cfg.speedMult);
  else { applyPlayerMotion(p, 0, 0, false, false, dt, null, cfg.speedMult); p.facing = Math.atan2(ball.y - p.y, ball.x - p.x); }
}

function findOpponentToMark(def, players, owner) {
  let best = null, bestD = Infinity;
  for (const o of players) {
    if (o.team === def.team || o.role === 'GK' || owner?.id === o.id) continue;
    const d = Math.hypot(o.x - def.x, o.y - def.y);
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}
