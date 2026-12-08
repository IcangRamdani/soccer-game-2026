// Interactive Best-of-5 (+ sudden death) Penalty Shootout mode played live on the stadium pitch.

import { PITCH } from './pitch.js';
import { launchBall, updateBallPhysics } from './physics.js';
import { getPlayerById } from './players.js';

const SPOT_X = PITCH.right - PITCH.penaltySpotOffset;
const SPOT_Y = PITCH.cy;
const GOAL_MIN_Y = PITCH.goalTop + 14;
const GOAL_MAX_Y = PITCH.goalBottom - 14;
const REGULATED_KICKS = 5;

export function createShootout(redClub, blueClub, isCupMatch = false) {
  return {
    active: true,
    isCupMatch,
    redClub,
    blueClub,
    phase: 'aim', // 'aim' | 'runup' | 'flight' | 'outcome' | 'done'
    kickerTeam: 'red',
    kickIndex: 0, // total kicks taken
    round: 1,
    redKicks: [],  // 'goal' | 'miss'
    blueKicks: [],
    redScore: 0,
    blueScore: 0,
    aimY: PITCH.cy - 34,
    aimDir: 1,
    aimSpeed: 175,
    power: 0.72,
    powerCharging: false,
    keeperY: PITCH.cy,
    keeperTargetY: PITCH.cy,
    keeperDived: false,
    aiTimer: 0,
    aiChosenTargetY: PITCH.cy,
    phaseTimer: 0,
    shooterId: null,
    keeperId: null,
    outcomeText: '',
    outcomeColor: '#facc15',
    winner: null,
    ballTouchedNet: false,
    saved: false,
  };
}

export function setupPenaltyKick(shootout, players, ball) {
  const shooterTeam = shootout.kickerTeam;
  const keeperTeam = shooterTeam === 'red' ? 'blue' : 'red';

  // Pick rotating outfield shooter and defending keeper
  const outfield = players.filter((p) => p.team === shooterTeam && p.role !== 'GK');
  const teamKickNum = shooterTeam === 'red' ? shootout.redKicks.length : shootout.blueKicks.length;
  const shooter = outfield[teamKickNum % outfield.length];
  const keeper = players.find((p) => p.team === keeperTeam && p.role === 'GK');

  shootout.shooterId = shooter.id;
  shootout.keeperId = keeper.id;
  shootout.phase = 'aim';
  shootout.phaseTimer = 0;
  shootout.aimY = PITCH.cy + (teamKickNum % 2 === 0 ? -36 : 36);
  shootout.aimDir = teamKickNum % 2 === 0 ? 1 : -1;
  shootout.power = 0.68;
  shootout.powerCharging = false;
  shootout.keeperY = PITCH.cy;
  shootout.keeperTargetY = PITCH.cy;
  shootout.keeperDived = false;
  shootout.aiTimer = 1.25;
  shootout.ballTouchedNet = false;
  shootout.saved = false;
  shootout.outcomeText = '';

  // Pre-choose AI shot corner or AI dive decision
  const cornerRoll = Math.random();
  if (cornerRoll < 0.38) {
    shootout.aiChosenTargetY = PITCH.goalTop + 22 + Math.random() * 18;
  } else if (cornerRoll < 0.76) {
    shootout.aiChosenTargetY = PITCH.goalBottom - 22 - Math.random() * 18;
  } else {
    shootout.aiChosenTargetY = PITCH.cy + (Math.random() - 0.5) * 28;
  }

  // Place ball on right penalty spot
  ball.x = SPOT_X;
  ball.y = SPOT_Y;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.ownerId = null;
  ball.isShot = false;
  ball.passTargetId = null;
  ball.trail.length = 0;

  // Position shooter behind spot and keeper on goal line
  shooter.x = SPOT_X - 42;
  shooter.y = SPOT_Y;
  shooter.vx = 0;
  shooter.vy = 0;
  shooter.facing = 0;
  shooter.diveTimer = 0;
  shooter.kickAnim = 0;

  keeper.x = PITCH.right - 14;
  keeper.y = PITCH.cy;
  keeper.vx = 0;
  keeper.vy = 0;
  keeper.facing = Math.PI;
  keeper.diveTimer = 0;
  keeper.tackleCooldown = 0;

  // Line up all watching players neatly along the halfway line (red upper arc, blue lower arc)
  const redWatchers = players.filter((p) => p.team === 'red' && p.id !== shooter.id && p.id !== keeper.id);
  const blueWatchers = players.filter((p) => p.team === 'blue' && p.id !== shooter.id && p.id !== keeper.id);

  redWatchers.forEach((p, idx) => {
    p.x = PITCH.cx - 28 - (idx % 2) * 14;
    p.y = PITCH.cy - 125 + idx * 46;
    p.vx = 0;
    p.vy = 0;
    p.facing = Math.atan2(SPOT_Y - p.y, SPOT_X - p.x);
    p.diveTimer = 0;
  });

  blueWatchers.forEach((p, idx) => {
    p.x = PITCH.cx - 28 - (idx % 2) * 14;
    p.y = PITCH.cy + 45 + idx * 46;
    p.vx = 0;
    p.vy = 0;
    p.facing = Math.atan2(SPOT_Y - p.y, SPOT_X - p.x);
    p.diveTimer = 0;
  });
}

export function updateShootout(shootout, dt, players, ball, input, crowd, audio, stats) {
  const shooter = getPlayerById(players, shootout.shooterId);
  const keeper = getPlayerById(players, shootout.keeperId);
  if (!shooter || !keeper) return;

  const isPlayerShooting = shootout.kickerTeam === 'red';
  const move = input.getMoveVector();

  if (shootout.phase === 'aim') {
    if (isPlayerShooting) {
      // Smoothly oscillate aim target while allowing direct Up/Down steering
      if (Math.abs(move.y) > 0.1) {
        shootout.aimY += move.y * 210 * dt;
      } else {
        shootout.aimY += shootout.aimDir * shootout.aimSpeed * dt;
        if (shootout.aimY <= GOAL_MIN_Y) {
          shootout.aimY = GOAL_MIN_Y;
          shootout.aimDir = 1;
        } else if (shootout.aimY >= GOAL_MAX_Y) {
          shootout.aimY = GOAL_MAX_Y;
          shootout.aimDir = -1;
        }
      }
      shootout.aimY = Math.max(GOAL_MIN_Y, Math.min(GOAL_MAX_Y, shootout.aimY));

      if (input.shotCharging) {
        shootout.power = Math.max(0.35, Math.min(1, input.shotCharge));
      }

      const releasedPower = input.consumeShotRelease();
      const quickKick = input.consumePass() || input.consumeThroughBall();
      if (releasedPower !== null || quickKick) {
        shootout.power = releasedPower !== null ? releasedPower : 0.78;
        shootout.phase = 'runup';
        shootout.phaseTimer = 0.28;
        // AI keeper chooses dive angle (partially reads aim, fair challenge)
        const readChance = Math.random();
        if (readChance < 0.26) {
          shootout.keeperTargetY = shootout.aimY + (Math.random() - 0.5) * 24;
        } else {
          // Dive toward opposite or central side so well-placed corner kicks reward aim
          const oppSide = shootout.aimY < PITCH.cy ? GOAL_MAX_Y - 18 : GOAL_MIN_Y + 18;
          shootout.keeperTargetY = Math.random() < 0.65 ? oppSide : PITCH.cy + (Math.random() - 0.5) * 32;
        }
        shootout.keeperTargetY = Math.max(GOAL_MIN_Y, Math.min(GOAL_MAX_Y, shootout.keeperTargetY));
      }
    } else {
      // Player controls the RED goalkeeper! Choose dive zone with W/S/Up/Down, lock dive with Space/Z
      if (Math.abs(move.y) > 0.1) {
        shootout.keeperTargetY += move.y * 235 * dt;
        shootout.keeperTargetY = Math.max(GOAL_MIN_Y, Math.min(GOAL_MAX_Y, shootout.keeperTargetY));
      }
      keeper.y += (shootout.keeperTargetY - keeper.y) * Math.min(1, dt * 6);

      const lockDive = input.consumePass() || input.consumeThroughBall() || input.consumeShotRelease() !== null;
      shootout.aiTimer -= dt;
      if (lockDive || shootout.aiTimer <= 0) {
        shootout.aimY = shootout.aiChosenTargetY;
        shootout.power = 0.68 + Math.random() * 0.24;
        shootout.phase = 'runup';
        shootout.phaseTimer = 0.28;
      }
    }
    return;
  }

  if (shootout.phase === 'runup') {
    shootout.phaseTimer -= dt;
    const progress = 1 - Math.max(0, shootout.phaseTimer / 0.28);
    shooter.x = SPOT_X - 42 + progress * 34;
    shooter.stridePhase += dt * 22;

    if (shootout.phaseTimer <= 0) {
      // Strike the penalty!
      const dx = (PITCH.right + 16) - ball.x;
      const dy = shootout.aimY - ball.y;
      const d = Math.hypot(dx, dy) || 1;
      const speed = 520 + shootout.power * 210;
      const vz = 108 + shootout.power * 105;

      launchBall(ball, (dx / d) * speed, (dy / d) * speed, vz, shooter, { isShot: true });
      shooter.kickAnim = 0.3;
      stats[shooter.team].shots += 1;
      audio.playKick(shootout.power);
      crowd.spawnKickBurst(ball.x, ball.y, shootout.power, '#fde047');

      // Trigger keeper dive!
      const diveDy = shootout.keeperTargetY - keeper.y;
      keeper.diveTimer = 0.42;
      keeper.diveVx = -28;
      keeper.diveVy = Math.sign(diveDy || 1) * Math.min(340, Math.max(150, Math.abs(diveDy) * 3.6));
      keeper.facing = Math.atan2(keeper.diveVy, -45);
      shootout.keeperDived = true;

      shootout.phase = 'flight';
      shootout.phaseTimer = 1.6;
    }
    return;
  }

  if (shootout.phase === 'flight') {
    shootout.phaseTimer -= dt;

    // Update keeper dive motion
    if (keeper.diveTimer > 0) {
      keeper.diveTimer = Math.max(0, keeper.diveTimer - dt);
      keeper.x += keeper.diveVx * dt * 0.5;
      keeper.y += keeper.diveVy * dt;
      keeper.y = Math.max(PITCH.goalTop + 8, Math.min(PITCH.goalBottom - 8, keeper.y));
    }

    // Check keeper save before goal line
    if (!shootout.saved && ball.x < PITCH.right - 2) {
      const dist = Math.hypot(keeper.x - ball.x, keeper.y - ball.y);
      if (dist < keeper.radius + ball.radius + 13 && ball.z < 38) {
        shootout.saved = true;
        stats[keeper.team].saves += 1;
        audio.playSave();
        crowd.spawnKickBurst(ball.x, ball.y, 0.85, '#38bdf8');
        launchBall(ball, -240, (ball.y < PITCH.cy ? -1 : 1) * 160, 95, keeper, { isShot: false });
        finishPenaltyKick(shootout, false, crowd, audio);
        return;
      }
    }

    const scored = updateBallPhysics(ball, dt, true, {
      onPostHit: (post) => {
        audio.playPostClang();
        crowd.spawnKickBurst(post.x, post.y, 0.9, '#ffffff');
        crowd.triggerShake(0.22, 6);
      },
    });

    if (scored === 'red') {
      // Ball crossed right goal line! (In shootout, both teams shoot into right goal)
      shootout.ballTouchedNet = true;
      crowd.netRipple.right = 1.0;
      finishPenaltyKick(shootout, true, crowd, audio);
      return;
    }

    if (shootout.phaseTimer <= 0 || (Math.hypot(ball.vx, ball.vy) < 35 && ball.z === 0)) {
      finishPenaltyKick(shootout, false, crowd, audio);
    }
    return;
  }

  if (shootout.phase === 'outcome') {
    shootout.phaseTimer -= dt;
    updateBallPhysics(ball, dt, false, null);
    if (shootout.phaseTimer <= 0) {
      const winner = evaluateShootoutWinner(shootout);
      if (winner) {
        shootout.winner = winner;
        shootout.phase = 'done';
      } else {
        shootout.kickerTeam = shootout.kickerTeam === 'red' ? 'blue' : 'red';
        shootout.kickIndex += 1;
        shootout.round = Math.floor(shootout.kickIndex / 2) + 1;
        setupPenaltyKick(shootout, players, ball);
      }
    }
  }
}

function finishPenaltyKick(shootout, isGoal, crowd, audio) {
  const team = shootout.kickerTeam;
  const club = team === 'red' ? shootout.redClub : shootout.blueClub;

  if (team === 'red') {
    shootout.redKicks.push(isGoal ? 'goal' : 'miss');
    if (isGoal) shootout.redScore += 1;
  } else {
    shootout.blueKicks.push(isGoal ? 'goal' : 'miss');
    if (isGoal) shootout.blueScore += 1;
  }

  shootout.phase = 'outcome';
  shootout.phaseTimer = 1.35;

  if (isGoal) {
    shootout.outcomeText = 'PENALTY GOAL!';
    shootout.outcomeColor = club.badge;
    crowd.triggerGoal(team, club.name);
    audio.playGoalCheer();
  } else {
    shootout.outcomeText = shootout.saved ? 'SAVED!' : 'MISSED!';
    shootout.outcomeColor = '#38bdf8';
    crowd.showBanner(shootout.outcomeText, `${club.name} DENIED!`, '#38bdf8', 1.25);
    audio.playWhistle('short');
  }
}

function evaluateShootoutWinner(shootout) {
  const rTaken = shootout.redKicks.length;
  const bTaken = shootout.blueKicks.length;

  // Regulation 5 kicks per side with mathematical clinch detection
  if (rTaken <= REGULATED_KICKS && bTaken <= REGULATED_KICKS) {
    const rRem = REGULATED_KICKS - rTaken;
    const bRem = REGULATED_KICKS - bTaken;
    if (shootout.redScore > shootout.blueScore + bRem) return 'red';
    if (shootout.blueScore > shootout.redScore + rRem) return 'blue';
    return null;
  }

  // Sudden death: evaluate after both teams have taken equal kicks
  if (rTaken === bTaken && shootout.redScore !== shootout.blueScore) {
    return shootout.redScore > shootout.blueScore ? 'red' : 'blue';
  }
  return null;
}
