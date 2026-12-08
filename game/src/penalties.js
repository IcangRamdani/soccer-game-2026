// Interactive Best-of-5 (+ sudden death) Penalty Shootout mode played live on the stadium pitch.

import { PITCH } from './pitch.js';
import { launchBall, updateBallPhysics } from './physics.js';
import { getPlayerById } from './players.js';
import { getDifficultyConfig } from './ai.js';

const SPOT_X = PITCH.right - PITCH.penaltySpotOffset, SPOT_Y = PITCH.cy;
const GOAL_MIN_Y = PITCH.goalTop + 14, GOAL_MAX_Y = PITCH.goalBottom - 14, REG_KICKS = 5;

export function createShootout(redClub, blueClub, isCupMatch = false, difficulty = 'pro') {
  return {
    active: true, isCupMatch, difficulty, redClub, blueClub, phase: 'aim', kickerTeam: 'red',
    kickIndex: 0, round: 1, redKicks: [], blueKicks: [], redScore: 0, blueScore: 0,
    aimY: PITCH.cy - 34, aimDir: 1, aimSpeed: 175, power: 0.72, powerCharging: false,
    keeperY: PITCH.cy, keeperTargetY: PITCH.cy, keeperDived: false, aiTimer: 0,
    aiChosenTargetY: PITCH.cy, phaseTimer: 0, shooterId: null, keeperId: null,
    outcomeText: '', outcomeColor: '#facc15', winner: null, ballTouchedNet: false, saved: false,
  };
}

export function setupPenaltyKick(s, players, ball) {
  const sTeam = s.kickerTeam, kTeam = sTeam === 'red' ? 'blue' : 'red';
  const outfield = players.filter((p) => p.team === sTeam && p.role !== 'GK');
  const kickNum = sTeam === 'red' ? s.redKicks.length : s.blueKicks.length;
  const shooter = outfield[kickNum % outfield.length];
  const keeper = players.find((p) => p.team === kTeam && p.role === 'GK');

  Object.assign(s, {
    shooterId: shooter.id, keeperId: keeper.id, phase: 'aim', phaseTimer: 0,
    aimY: PITCH.cy + (kickNum % 2 === 0 ? -36 : 36), aimDir: kickNum % 2 === 0 ? 1 : -1,
    power: 0.68, powerCharging: false, keeperY: PITCH.cy, keeperTargetY: PITCH.cy,
    keeperDived: false, aiTimer: 1.25, ballTouchedNet: false, saved: false, outcomeText: '',
  });

  const roll = Math.random();
  s.aiChosenTargetY = roll < 0.38 ? PITCH.goalTop + 22 + Math.random() * 18
    : roll < 0.76 ? PITCH.goalBottom - 22 - Math.random() * 18 : PITCH.cy + (Math.random() - 0.5) * 28;

  Object.assign(ball, { x: SPOT_X, y: SPOT_Y, z: 0, vx: 0, vy: 0, vz: 0, ownerId: null, isShot: false, passTargetId: null });
  ball.trail.length = 0;

  Object.assign(shooter, { x: SPOT_X - 42, y: SPOT_Y, vx: 0, vy: 0, facing: 0, diveTimer: 0, kickAnim: 0 });
  Object.assign(keeper, { x: PITCH.right - 14, y: PITCH.cy, vx: 0, vy: 0, facing: Math.PI, diveTimer: 0, tackleCooldown: 0 });

  const arrange = (team, baseY) => {
    players.filter((p) => p.team === team && p.id !== shooter.id && p.id !== keeper.id).forEach((p, idx) => {
      Object.assign(p, { x: PITCH.cx - 28 - (idx % 2) * 14, y: baseY + idx * 46, vx: 0, vy: 0, diveTimer: 0 });
      p.facing = Math.atan2(SPOT_Y - p.y, SPOT_X - p.x);
    });
  };
  arrange('red', PITCH.cy - 125);
  arrange('blue', PITCH.cy + 45);
}

export function updateShootout(s, dt, players, ball, input, crowd, audio, stats) {
  const shooter = getPlayerById(players, s.shooterId);
  const keeper = getPlayerById(players, s.keeperId);
  if (!shooter || !keeper) return;
  const move = input.getMoveVector();

  if (s.phase === 'aim') {
    if (s.kickerTeam === 'red') {
      if (Math.abs(move.y) > 0.1) s.aimY += move.y * 210 * dt;
      else {
        s.aimY += s.aimDir * s.aimSpeed * dt;
        if (s.aimY <= GOAL_MIN_Y) { s.aimY = GOAL_MIN_Y; s.aimDir = 1; }
        else if (s.aimY >= GOAL_MAX_Y) { s.aimY = GOAL_MAX_Y; s.aimDir = -1; }
      }
      s.aimY = Math.max(GOAL_MIN_Y, Math.min(GOAL_MAX_Y, s.aimY));
      if (input.shotCharging) s.power = Math.max(0.35, Math.min(1, input.shotCharge));
      const rel = input.consumeShotRelease();
      if (rel !== null || input.consumePass() || input.consumeThroughBall()) {
        s.power = rel !== null ? rel : 0.78;
        s.phase = 'runup';
        s.phaseTimer = 0.28;
        const readProb = getDifficultyConfig(s.difficulty).penRead;
        if (Math.random() < readProb) s.keeperTargetY = s.aimY + (Math.random() - 0.5) * 24;
        else {
          const opp = s.aimY < PITCH.cy ? GOAL_MAX_Y - 18 : GOAL_MIN_Y + 18;
          s.keeperTargetY = Math.random() < 0.65 ? opp : PITCH.cy + (Math.random() - 0.5) * 32;
        }
        s.keeperTargetY = Math.max(GOAL_MIN_Y, Math.min(GOAL_MAX_Y, s.keeperTargetY));
      }
    } else {
      if (Math.abs(move.y) > 0.1) s.keeperTargetY = Math.max(GOAL_MIN_Y, Math.min(GOAL_MAX_Y, s.keeperTargetY + move.y * 235 * dt));
      keeper.y += (s.keeperTargetY - keeper.y) * Math.min(1, dt * 6);
      const lock = input.consumePass() || input.consumeThroughBall() || input.consumeShotRelease() !== null;
      if (lock || (s.aiTimer -= dt) <= 0) {
        s.aimY = s.aiChosenTargetY;
        s.power = 0.68 + Math.random() * 0.24;
        s.phase = 'runup';
        s.phaseTimer = 0.28;
      }
    }
    return;
  }

  if (s.phase === 'runup') {
    s.phaseTimer -= dt;
    shooter.x = SPOT_X - 42 + (1 - Math.max(0, s.phaseTimer / 0.28)) * 34;
    shooter.stridePhase += dt * 22;
    if (s.phaseTimer <= 0) {
      const dx = PITCH.right + 16 - ball.x, dy = s.aimY - ball.y, d = Math.hypot(dx, dy) || 1;
      const spd = 520 + s.power * 210;
      launchBall(ball, (dx / d) * spd, (dy / d) * spd, 108 + s.power * 105, shooter, { isShot: true });
      shooter.kickAnim = 0.3;
      stats[shooter.team].shots += 1;
      audio.playKick(s.power);
      crowd.spawnKickBurst(ball.x, ball.y, s.power, '#fde047');

      const diveDy = s.keeperTargetY - keeper.y;
      keeper.diveTimer = 0.42;
      keeper.diveVx = -28;
      keeper.diveVy = Math.sign(diveDy || 1) * Math.min(340, Math.max(150, Math.abs(diveDy) * 3.6));
      keeper.facing = Math.atan2(keeper.diveVy, -45);
      s.keeperDived = true;
      s.phase = 'flight';
      s.phaseTimer = 1.6;
    }
    return;
  }

  if (s.phase === 'flight') {
    s.phaseTimer -= dt;
    if (keeper.diveTimer > 0) {
      keeper.diveTimer = Math.max(0, keeper.diveTimer - dt);
      keeper.x += keeper.diveVx * dt * 0.5;
      keeper.y = Math.max(PITCH.goalTop + 8, Math.min(PITCH.goalBottom - 8, keeper.y + keeper.diveVy * dt));
    }
    if (!s.saved && ball.x < PITCH.right - 2 && Math.hypot(keeper.x - ball.x, keeper.y - ball.y) < keeper.radius + ball.radius + 13 && ball.z < 38) {
      s.saved = true;
      stats[keeper.team].saves += 1;
      audio.playSave();
      crowd.spawnKickBurst(ball.x, ball.y, 0.85, '#38bdf8');
      launchBall(ball, -240, (ball.y < PITCH.cy ? -1 : 1) * 160, 95, keeper, { isShot: false });
      finishKick(s, false, crowd, audio);
      return;
    }
    const scored = updateBallPhysics(ball, dt, true, {
      onPostHit: (post) => { audio.playPostClang(); crowd.spawnKickBurst(post.x, post.y, 0.9, '#ffffff'); crowd.triggerShake(0.22, 6); },
    });
    if (scored === 'red') {
      s.ballTouchedNet = true;
      crowd.netRipple.right = 1.0;
      finishKick(s, true, crowd, audio);
      return;
    }
    if (s.phaseTimer <= 0 || (Math.hypot(ball.vx, ball.vy) < 35 && ball.z === 0)) finishKick(s, false, crowd, audio);
    return;
  }

  if (s.phase === 'outcome') {
    s.phaseTimer -= dt;
    updateBallPhysics(ball, dt, false, null);
    if (s.phaseTimer <= 0) {
      const winner = evaluateWinner(s);
      if (winner) { s.winner = winner; s.phase = 'done'; }
      else {
        s.kickerTeam = s.kickerTeam === 'red' ? 'blue' : 'red';
        s.kickIndex += 1;
        s.round = Math.floor(s.kickIndex / 2) + 1;
        setupPenaltyKick(s, players, ball);
      }
    }
  }
}

function finishKick(s, isGoal, crowd, audio) {
  const club = s.kickerTeam === 'red' ? s.redClub : s.blueClub;
  if (s.kickerTeam === 'red') { s.redKicks.push(isGoal ? 'goal' : 'miss'); if (isGoal) s.redScore += 1; }
  else { s.blueKicks.push(isGoal ? 'goal' : 'miss'); if (isGoal) s.blueScore += 1; }
  s.phase = 'outcome';
  s.phaseTimer = 1.35;
  if (isGoal) {
    s.outcomeText = 'PENALTY GOAL!'; s.outcomeColor = club.badge;
    crowd.triggerGoal(s.kickerTeam, club.name); audio.playGoalCheer();
  } else {
    s.outcomeText = s.saved ? 'SAVED!' : 'MISSED!'; s.outcomeColor = '#38bdf8';
    crowd.showBanner(s.outcomeText, `${club.name} DENIED!`, '#38bdf8', 1.25); audio.playWhistle('short');
  }
}

function evaluateWinner(s) {
  const rT = s.redKicks.length, bT = s.blueKicks.length;
  if (rT <= REG_KICKS && bT <= REG_KICKS) {
    if (s.redScore > s.blueScore + (REG_KICKS - bT)) return 'red';
    if (s.blueScore > s.redScore + (REG_KICKS - rT)) return 'blue';
    return null;
  }
  return rT === bT && s.redScore !== s.blueScore ? (s.redScore > s.blueScore ? 'red' : 'blue') : null;
}
