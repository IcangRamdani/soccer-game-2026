// Pitch Fever main orchestrator: match state machine, clock, rules, UI bindings, and game loop.

import { CANVAS_W, CANVAS_H } from './pitch.js';
import { createBall, resetBall, updateBallPhysics } from './physics.js';
import {
  applyPlayerMotion,
  createTeams,
  findBestPassTarget,
  getPlayerById,
  performLeadPass,
  performShot,
  resetFormation,
  resolvePlayerCollisionsAndBallControl,
  selectActiveHumanPlayer,
} from './players.js';
import { updateAIPlayers } from './ai.js';
import { CrowdAndFX } from './crowd.js';
import { InputManager } from './input.js';
import { SoundEngine } from './audio.js';
import { renderFrame } from './render.js';

const MATCH_DURATION_SEC = 120;
const GOALS_TO_WIN = 3;
const FIXED_DT = 1 / 60;

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const menuOverlay = document.getElementById('menu-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const resultOverlay = document.getElementById('result-overlay');

const btnStart = document.getElementById('btn-start');
const btnResume = document.getElementById('btn-resume');
const btnPauseRestart = document.getElementById('btn-pause-restart');
const btnRestart = document.getElementById('btn-restart');

const resultTag = document.getElementById('result-tag');
const resultHeadline = document.getElementById('result-headline');
const finalScoreRed = document.getElementById('final-score-red');
const finalScoreBlue = document.getElementById('final-score-blue');
const statShotsRed = document.getElementById('stat-shots-red');
const statShotsBlue = document.getElementById('stat-shots-blue');
const statPassesRed = document.getElementById('stat-passes-red');
const statPassesBlue = document.getElementById('stat-passes-blue');
const statPossRed = document.getElementById('stat-poss-red');
const statPossBlue = document.getElementById('stat-poss-blue');
const statSavesRed = document.getElementById('stat-saves-red');
const statSavesBlue = document.getElementById('stat-saves-blue');
const resultClockNote = document.getElementById('result-clock-note');

const audio = new SoundEngine();
const crowd = new CrowdAndFX();

const state = {
  phase: 'menu', // 'menu' | 'kickoff' | 'playing' | 'goal' | 'paused' | 'fulltime'
  prevPhaseBeforePause: 'playing',
  score: { red: 0, blue: 0 },
  clockRemaining: MATCH_DURATION_SEC,
  phaseTimer: 0,
  kickoffTeam: 'red',
  ball: createBall(),
  players: createTeams(),
  activeHumanId: 5, // Red #9 forward at kickoff
  passPreviewTarget: null,
  muted: false,
  crowd,
  stats: createEmptyStats(),
  input: null,
};

const input = new InputManager({
  onAnyGesture: () => audio.unlock(),
  onTogglePause: () => togglePause(),
  onToggleMute: () => {
    state.muted = audio.toggleMute();
  },
});
state.input = input;

function createEmptyStats() {
  return {
    red: { shots: 0, passes: 0, saves: 0, possessionTime: 0 },
    blue: { shots: 0, passes: 0, saves: 0, possessionTime: 0 },
  };
}

function setupCanvasResolution() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(CANVAS_W * dpr);
  canvas.height = Math.round(CANVAS_H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

setupCanvasResolution();
window.addEventListener('resize', setupCanvasResolution);

function startNewMatch() {
  audio.unlock();
  state.score.red = 0;
  state.score.blue = 0;
  state.clockRemaining = MATCH_DURATION_SEC;
  state.kickoffTeam = 'red';
  state.stats = createEmptyStats();
  crowd.confetti.length = 0;
  crowd.particles.length = 0;
  crowd.rings.length = 0;
  crowd.celebrationTimer = 0;

  menuOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  resultOverlay.classList.add('hidden');

  beginKickoff('red');
}

function beginKickoff(team) {
  state.kickoffTeam = team;
  resetBall(state.ball);
  resetFormation(state.players, team);
  input.resetActionQueues();
  state.activeHumanId = selectActiveHumanPlayer(state.players, state.ball, 5);
  state.phase = 'kickoff';
  state.phaseTimer = 0.85;
  crowd.showBanner('KICK OFF!', team === 'red' ? 'CRIMSON FC TO START' : 'AZURE UTD TO START', '#22c55e', 0.85);
}

function togglePause() {
  if (state.phase === 'playing' || state.phase === 'kickoff') {
    state.prevPhaseBeforePause = state.phase;
    state.phase = 'paused';
    pauseOverlay.classList.remove('hidden');
  } else if (state.phase === 'paused') {
    state.phase = state.prevPhaseBeforePause;
    pauseOverlay.classList.add('hidden');
  }
}

function finishMatch(reasonText) {
  state.phase = 'fulltime';
  input.resetActionQueues();
  audio.playWhistle('fulltime');

  const r = state.score.red;
  const b = state.score.blue;
  resultTag.textContent = r >= GOALS_TO_WIN || b >= GOALS_TO_WIN ? 'GOLDEN FINISH • 3 GOALS' : 'FULL TIME';

  if (r > b) {
    resultHeadline.textContent = 'CRIMSON FC WINS!';
    resultHeadline.style.color = '#fca5a5';
  } else if (b > r) {
    resultHeadline.textContent = 'AZURE UTD WINS!';
    resultHeadline.style.color = '#93c5fd';
  } else {
    resultHeadline.textContent = 'MATCH DRAW!';
    resultHeadline.style.color = '#fde047';
  }

  finalScoreRed.textContent = String(r);
  finalScoreBlue.textContent = String(b);

  statShotsRed.textContent = String(state.stats.red.shots);
  statShotsBlue.textContent = String(state.stats.blue.shots);
  statPassesRed.textContent = String(state.stats.red.passes);
  statPassesBlue.textContent = String(state.stats.blue.passes);
  statSavesRed.textContent = String(state.stats.red.saves);
  statSavesBlue.textContent = String(state.stats.blue.saves);

  const totalPoss = state.stats.red.possessionTime + state.stats.blue.possessionTime;
  const redPct = totalPoss > 0.1 ? Math.round((state.stats.red.possessionTime / totalPoss) * 100) : 50;
  statPossRed.textContent = `${redPct}%`;
  statPossBlue.textContent = `${100 - redPct}%`;

  resultClockNote.textContent = reasonText;
  resultOverlay.classList.remove('hidden');
}

const simCallbacks = {
  onPass: (passer, ball) => {
    audio.playPass();
    crowd.spawnKickBurst(ball.x, ball.y, 0.35, '#e2e8f0');
  },
  onShot: (shooter, ball, power) => {
    audio.playKick(power);
    crowd.spawnKickBurst(ball.x, ball.y, power, '#fde047');
    if (power > 0.72) crowd.triggerShake(0.14, 3.5);
  },
  onPostHit: (post) => {
    audio.playPostClang();
    crowd.spawnKickBurst(post.x, post.y, 0.9, '#ffffff');
    crowd.triggerShake(0.24, 6);
    crowd.showBanner('OFF THE POST!', 'SO CLOSE!', '#facc15', 1.1);
  },
  onSave: (gk, ball) => {
    audio.playSave();
    crowd.spawnKickBurst(ball.x, ball.y, 0.65, '#38bdf8');
    crowd.showBanner('WHAT A SAVE!', gk.team === 'red' ? 'CRIMSON KEEPER DENIES IT!' : 'AZURE KEEPER DENIES IT!', '#38bdf8', 1.1);
  },
  onTackle: (winner) => {
    audio.playKick(0.28);
    crowd.spawnTurfDust(winner.x, winner.y);
  },
  onTouch: () => {},
  onSprintDust: (x, y) => crowd.spawnTurfDust(x, y),
};

function updateHumanControl(dt) {
  state.activeHumanId = selectActiveHumanPlayer(state.players, state.ball, state.activeHumanId);
  const human = getPlayerById(state.players, state.activeHumanId);
  if (!human) return;

  const move = input.getMoveVector();
  const hasBall = state.ball.ownerId === human.id;

  // Compute live passing lane preview whenever human holds possession
  state.passPreviewTarget = hasBall
    ? findBestPassTarget(human, state.players, move.x, move.y)
    : null;

  applyPlayerMotion(
    human,
    move.x,
    move.y,
    input.isSprinting(),
    hasBall,
    dt,
    simCallbacks.onSprintDust
  );

  // Space / X -> Lead Pass (with ball) or quick standing tackle lunge (without ball)
  if (input.consumePass()) {
    if (hasBall) {
      const target = findBestPassTarget(human, state.players, move.x, move.y);
      if (target) {
        performLeadPass(human, target, state.ball, state.stats, simCallbacks);
        state.activeHumanId = target.id;
      }
    } else if (human.tackleCooldown <= 0) {
      // Quick defensive lunge toward the ball
      const dx = state.ball.x - human.x;
      const dy = state.ball.y - human.y;
      const dist = Math.hypot(dx, dy) || 1;
      human.vx += (dx / dist) * 145;
      human.vy += (dy / dist) * 145;
      human.kickAnim = 0.2;
      human.tackleCooldown = 0.42;
      crowd.spawnTurfDust(human.x, human.y);
    }
  }

  // Z release -> Rising shot toward opponent goal
  const shotPower = input.consumeShotRelease();
  if (shotPower !== null) {
    if (hasBall) {
      performShot(human, state.ball, move.x, move.y, shotPower, state.stats, simCallbacks);
    } else if (state.ball.ownerId === null) {
      // First-time volley / clearance if ball is right at human's feet!
      const d = Math.hypot(state.ball.x - human.x, state.ball.y - human.y);
      if (d < human.radius + state.ball.radius + 16 && state.ball.z < 26) {
        performShot(human, state.ball, move.x, move.y, shotPower, state.stats, simCallbacks);
      }
    }
  }
}

function stepSimulation(dt) {
  input.update(dt);

  if (state.phase === 'paused' || state.phase === 'menu' || state.phase === 'fulltime') {
    crowd.update(dt, state.ball, state.phase);
    return;
  }

  if (state.phase === 'kickoff') {
    state.phaseTimer -= dt;
    crowd.update(dt, state.ball, state.phase);
    if (state.phaseTimer <= 0) {
      state.phase = 'playing';
      audio.playWhistle('short');
    }
    return;
  }

  if (state.phase === 'goal') {
    state.phaseTimer -= dt;
    updateBallPhysics(state.ball, dt, false, simCallbacks);
    // Let players slow down gently in celebration
    for (const p of state.players) {
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    crowd.update(dt, state.ball, state.phase);
    audio.setCrowdExcitement(crowd.excitement);

    if (state.phaseTimer <= 0) {
      if (state.score.red >= GOALS_TO_WIN || state.score.blue >= GOALS_TO_WIN) {
        const secsUsed = Math.round(MATCH_DURATION_SEC - state.clockRemaining);
        finishMatch(`First to ${GOALS_TO_WIN} goals reached in ${secsUsed}s!`);
      } else if (state.clockRemaining <= 0) {
        finishMatch('Full 2:00 match completed.');
      } else {
        const concededTeam = crowd.celebrationTeam === 'red' ? 'blue' : 'red';
        beginKickoff(concededTeam);
      }
    }
    return;
  }

  // Playing phase
  state.clockRemaining = Math.max(0, state.clockRemaining - dt);

  // Track team possession
  const owner = getPlayerById(state.players, state.ball.ownerId);
  if (owner) {
    state.stats[owner.team].possessionTime += dt;
  }

  updateHumanControl(dt);
  updateAIPlayers(state.players, state.ball, state.activeHumanId, dt, state.stats, simCallbacks);
  resolvePlayerCollisionsAndBallControl(state.players, state.ball, state.stats, simCallbacks);

  const scoredTeam = updateBallPhysics(state.ball, dt, true, simCallbacks);
  if (scoredTeam) {
    state.score[scoredTeam] += 1;
    state.phase = 'goal';
    state.phaseTimer = 2.4;
    input.resetActionQueues();
    crowd.triggerGoal(scoredTeam);
    audio.playGoalCheer();
  } else if (state.clockRemaining <= 0) {
    finishMatch('Full 2:00 match completed.');
  }

  crowd.update(dt, state.ball, state.phase);
  audio.setCrowdExcitement(crowd.excitement);
}

// UI button bindings
btnStart.addEventListener('click', startNewMatch);
btnResume.addEventListener('click', togglePause);
btnPauseRestart.addEventListener('click', startNewMatch);
btnRestart.addEventListener('click', startNewMatch);

// Main animation loop with fixed-step accumulator
let lastTime = performance.now();
let accumulator = 0;

function frame(now) {
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  accumulator += rawDt;

  while (accumulator >= FIXED_DT) {
    stepSimulation(FIXED_DT);
    accumulator -= FIXED_DT;
  }

  renderFrame(ctx, state, now / 1000);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
