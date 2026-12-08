// Pitch Fever: Winter Cup main orchestrator — match loop, tournament bracket, penalties, set pieces, through-balls.

import { CANVAS_W, CANVAS_H } from './pitch.js';
import { createBall, resetBall, updateBallPhysics } from './physics.js';
import {
  applyPlayerMotion,
  createTeams,
  findBestPassTarget,
  findBestThroughBallTarget,
  getPlayerById,
  performLeadPass,
  performShot,
  performThroughBall,
  resetFormation,
  resolvePlayerCollisionsAndBallControl,
  selectActiveHumanPlayer,
} from './players.js';
import { updateAIPlayers } from './ai.js';
import { CrowdAndFX } from './crowd.js';
import { InputManager } from './input.js';
import { SoundEngine } from './audio.js';
import { renderFrame } from './render.js';
import {
  createTournament,
  getClubById,
  getPlayerCurrentMatch,
  getPlayerOpponentClub,
  recordPlayerMatchResult,
} from './tournament.js';
import { createShootout, setupPenaltyKick, updateShootout } from './penalties.js';
import { createSetPiece, updateSetPiece } from './setpieces.js';

const MATCH_DURATION_SEC = 120;
const GOALS_TO_WIN = 3;
const FIXED_DT = 1 / 60;

const $ = (id) => document.getElementById(id);
const canvas = $('game-canvas');
const ctx = canvas.getContext('2d');

const menuOverlay = $('menu-overlay');
const bracketOverlay = $('bracket-overlay');
const pauseOverlay = $('pause-overlay');
const resultOverlay = $('result-overlay');

const btnStart = $('btn-start');
const btnCup = $('btn-cup');
const btnPenalties = $('btn-penalties');
const btnCupPlay = $('btn-cup-play');
const btnCupMenu = $('btn-cup-menu');
const btnResume = $('btn-resume');
const btnPauseRestart = $('btn-pause-restart');
const btnPauseMenu = $('btn-pause-menu');
const btnRestart = $('btn-restart');
const btnResultBracket = $('btn-result-bracket');
const btnResultMenu = $('btn-result-menu');

const bracketTag = $('bracket-tag');
const bracketTitle = $('bracket-title');
const bracketStatus = $('bracket-status');
const bracketGrid = $('bracket-grid');

const resultTag = $('result-tag');
const resultHeadline = $('result-headline');
const finalNameRed = $('final-name-red');
const finalNameBlue = $('final-name-blue');
const finalScoreRed = $('final-score-red');
const finalScoreBlue = $('final-score-blue');
const statShotsRed = $('stat-shots-red');
const statShotsBlue = $('stat-shots-blue');
const statPassesRed = $('stat-passes-red');
const statPassesBlue = $('stat-passes-blue');
const statThroughRed = $('stat-through-red');
const statThroughBlue = $('stat-through-blue');
const statPossRed = $('stat-poss-red');
const statPossBlue = $('stat-poss-blue');
const statSavesRed = $('stat-saves-red');
const statSavesBlue = $('stat-saves-blue');
const resultClockNote = $('result-clock-note');

const audio = new SoundEngine();
const crowd = new CrowdAndFX();

const state = {
  mode: 'quick', // 'quick' | 'cup' | 'penalty'
  phase: 'menu', // 'menu' | 'bracket' | 'kickoff' | 'playing' | 'setpiece' | 'goal' | 'penalty' | 'paused' | 'fulltime'
  prevPhaseBeforePause: 'playing',
  clubs: {
    red: getClubById('redcrest'),
    blue: getClubById('glacier'),
  },
  score: { red: 0, blue: 0 },
  clockRemaining: MATCH_DURATION_SEC,
  phaseTimer: 0,
  foulCooldown: 8,
  kickoffTeam: 'red',
  ball: createBall(),
  players: createTeams(),
  activeHumanId: 5,
  passPreviewTarget: null,
  throughPreview: null,
  activeThroughLane: null,
  setPiece: null,
  shootout: null,
  tournament: null,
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
    red: { shots: 0, passes: 0, throughBalls: 0, saves: 0, possessionTime: 0 },
    blue: { shots: 0, passes: 0, throughBalls: 0, saves: 0, possessionTime: 0 },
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

function hideAllOverlays() {
  menuOverlay.classList.add('hidden');
  bracketOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  resultOverlay.classList.add('hidden');
}

function returnToMenu() {
  state.phase = 'menu';
  state.shootout = null;
  state.setPiece = null;
  state.activeThroughLane = null;
  input.resetActionQueues();
  hideAllOverlays();
  menuOverlay.classList.remove('hidden');
}

function applyMatchClubs(redClub, blueClub) {
  state.clubs.red = redClub;
  state.clubs.blue = blueClub;
  crowd.setClubColors(redClub.jersey, blueClub.jersey);
}

function startQuickMatch() {
  audio.unlock();
  state.mode = 'quick';
  state.tournament = null;
  applyMatchClubs(getClubById('redcrest'), getClubById('glacier'));
  launchStandardMatch();
}

function openWinterCup() {
  audio.unlock();
  state.mode = 'cup';
  state.tournament = createTournament('redcrest');
  applyMatchClubs(getClubById('redcrest'), getPlayerOpponentClub(state.tournament));
  showBracketScreen();
}

function startStandalonePenalties() {
  audio.unlock();
  state.mode = 'penalty';
  state.tournament = null;
  applyMatchClubs(getClubById('redcrest'), getClubById('glacier'));
  state.score.red = 0;
  state.score.blue = 0;
  state.clockRemaining = 0;
  state.stats = createEmptyStats();
  beginPenaltyShootout(false);
}

function launchStandardMatch() {
  state.score.red = 0;
  state.score.blue = 0;
  state.clockRemaining = MATCH_DURATION_SEC;
  state.kickoffTeam = 'red';
  state.foulCooldown = 9;
  state.stats = createEmptyStats();
  state.setPiece = null;
  state.shootout = null;
  state.activeThroughLane = null;
  crowd.confetti.length = 0;
  crowd.particles.length = 0;
  crowd.rings.length = 0;
  crowd.celebrationTimer = 0;

  hideAllOverlays();
  beginKickoff('red');
}

function beginKickoff(team) {
  state.kickoffTeam = team;
  state.setPiece = null;
  state.activeThroughLane = null;
  resetBall(state.ball);
  resetFormation(state.players, team);
  input.resetActionQueues();
  state.activeHumanId = selectActiveHumanPlayer(state.players, state.ball, 5);
  state.phase = 'kickoff';
  state.phaseTimer = 0.85;
  const starter = state.clubs[team].name;
  crowd.showBanner('KICK OFF!', `${starter} TO START`, '#22c55e', 0.85);
}

function beginPenaltyShootout(isCupMatch) {
  hideAllOverlays();
  state.setPiece = null;
  state.activeThroughLane = null;
  state.shootout = createShootout(state.clubs.red, state.clubs.blue, isCupMatch);
  setupPenaltyKick(state.shootout, state.players, state.ball);
  input.resetActionQueues();
  state.phase = 'penalty';
  audio.playWhistle('short');
  crowd.showBanner('PENALTY SHOOTOUT', 'BEST OF 5 • AIM & STRIKE!', '#fde047', 1.35);
}

function showBracketScreen() {
  state.phase = 'bracket';
  hideAllOverlays();
  renderBracketUI(state.tournament);
  bracketOverlay.classList.remove('hidden');
}

function renderBracketUI(tourney) {
  bracketGrid.replaceChildren();
  const activeMatch = getPlayerCurrentMatch(tourney);

  if (tourney.championId) {
    const champ = getClubById(tourney.championId);
    const wonCup = tourney.championId === tourney.playerClubId;
    bracketTag.textContent = wonCup ? 'CHAMPIONS CROWNED' : 'TOURNAMENT COMPLETE';
    bracketTitle.textContent = wonCup ? `${champ.name} WIN THE WINTER CUP!` : 'WINTER CUP FINAL BRACKET';
    bracketStatus.textContent = wonCup ? 'TROPHY LIFTED!' : `WINNER: ${champ.name}`;
    btnCupPlay.textContent = 'NEW WINTER CUP';
  } else {
    const rName = tourney.roundNames[tourney.roundIndex] || 'WINTER CUP';
    bracketTag.textContent = '8-TEAM KNOCKOUT';
    bracketTitle.textContent = 'WINTER CUP BRACKET';
    bracketStatus.textContent = `${rName} NEXT`;
    btnCupPlay.textContent =
      tourney.roundIndex === 0
        ? 'PLAY QUARTER-FINAL'
        : tourney.roundIndex === 1
          ? 'PLAY SEMI-FINAL'
          : 'PLAY CUP FINAL';
  }

  tourney.rounds.forEach((roundFixtures, rIdx) => {
    const col = document.createElement('div');
    col.className = 'bracket-col';

    const title = document.createElement('div');
    title.className = 'bracket-col-title';
    title.textContent = tourney.roundNames[rIdx];
    col.appendChild(title);

    roundFixtures.forEach((fx) => {
      const card = document.createElement('div');
      const isActive = activeMatch && activeMatch.id === fx.id;
      card.className = 'fx-card' + (isActive ? ' fx-active' : '') + (rIdx === 2 ? ' fx-final' : '');

      const homeClub = fx.homeId ? getClubById(fx.homeId) : null;
      const awayClub = fx.awayId ? getClubById(fx.awayId) : null;

      card.appendChild(
        buildFixtureRow(
          homeClub,
          fx.played ? fx.homeScore : null,
          fx.played && fx.penHome !== null ? fx.penHome : null,
          fx.winnerId && fx.winnerId === fx.homeId,
          fx.homeId === tourney.playerClubId
        )
      );
      card.appendChild(
        buildFixtureRow(
          awayClub,
          fx.played ? fx.awayScore : null,
          fx.played && fx.penAway !== null ? fx.penAway : null,
          fx.winnerId && fx.winnerId === fx.awayId,
          fx.awayId === tourney.playerClubId
        )
      );
      col.appendChild(card);
    });

    if (rIdx === 2) {
      const champBox = document.createElement('div');
      champBox.className = 'champion-box';
      const lbl = document.createElement('div');
      lbl.className = 'champion-label';
      lbl.textContent = 'WINTER CUP TROPHY';
      const nm = document.createElement('div');
      nm.className = 'champion-name';
      nm.textContent = tourney.championId ? getClubById(tourney.championId).name : 'TBD — WINNER TAKES ALL';
      champBox.appendChild(lbl);
      champBox.appendChild(nm);
      col.appendChild(champBox);
    }

    bracketGrid.appendChild(col);
  });
}

function buildFixtureRow(club, score, penScore, isWinner, isPlayer) {
  const row = document.createElement('div');
  row.className = 'fx-row' + (isWinner ? ' fx-winner' : '') + (isPlayer ? ' fx-player' : '');

  const clubWrap = document.createElement('div');
  clubWrap.className = 'fx-club';

  const swatch = document.createElement('span');
  swatch.className = 'fx-swatch';
  swatch.style.background = club ? club.jersey : '#334155';
  clubWrap.appendChild(swatch);

  const nameSpan = document.createElement('span');
  nameSpan.textContent = club ? club.name : 'TBD';
  clubWrap.appendChild(nameSpan);

  const scoreSpan = document.createElement('span');
  scoreSpan.className = 'fx-score';
  if (score !== null) {
    scoreSpan.textContent = penScore !== null ? `${score} (${penScore}P)` : String(score);
  } else {
    scoreSpan.textContent = '–';
  }

  row.appendChild(clubWrap);
  row.appendChild(scoreSpan);
  return row;
}

function togglePause() {
  if (
    state.phase === 'playing' ||
    state.phase === 'kickoff' ||
    state.phase === 'setpiece' ||
    state.phase === 'penalty'
  ) {
    state.prevPhaseBeforePause = state.phase;
    state.phase = 'paused';
    pauseOverlay.classList.remove('hidden');
  } else if (state.phase === 'paused') {
    state.phase = state.prevPhaseBeforePause;
    pauseOverlay.classList.add('hidden');
  }
}

function finishMatch(reasonText, penRed = null, penBlue = null) {
  state.phase = 'fulltime';
  input.resetActionQueues();
  audio.playWhistle('fulltime');

  const r = state.mode === 'penalty' && penRed !== null ? penRed : state.score.red;
  const b = state.mode === 'penalty' && penBlue !== null ? penBlue : state.score.blue;
  const redClub = state.clubs.red;
  const blueClub = state.clubs.blue;

  const redWon =
    r > b || (r === b && penRed !== null && penBlue !== null && penRed > penBlue);
  const blueWon =
    b > r || (r === b && penRed !== null && penBlue !== null && penBlue > penRed);

  if (state.mode === 'cup' && state.tournament) {
    recordPlayerMatchResult(state.tournament, state.score.red, state.score.blue, penRed, penBlue);
  }

  if (state.mode === 'penalty') {
    resultTag.textContent = 'PENALTY SHOOTOUT FINAL';
  } else if (penRed !== null && penBlue !== null) {
    resultTag.textContent = `DECIDED ON PENALTIES (${penRed}–${penBlue})`;
  } else if (r >= GOALS_TO_WIN || b >= GOALS_TO_WIN) {
    resultTag.textContent = 'WINTER CUP • FIRST TO 3 GOALS';
  } else {
    resultTag.textContent = 'FULL TIME';
  }

  if (redWon) {
    resultHeadline.textContent = `${redClub.name} WINS!`;
    resultHeadline.style.color = '#fca5a5';
  } else if (blueWon) {
    resultHeadline.textContent = `${blueClub.name} WINS!`;
    resultHeadline.style.color = '#7dd3fc';
  } else {
    resultHeadline.textContent = 'MATCH DRAW!';
    resultHeadline.style.color = '#fde047';
  }

  finalNameRed.textContent = redClub.name;
  finalNameBlue.textContent = blueClub.name;
  finalScoreRed.textContent = String(r);
  finalScoreBlue.textContent = String(b);

  statShotsRed.textContent = String(state.stats.red.shots);
  statShotsBlue.textContent = String(state.stats.blue.shots);
  statPassesRed.textContent = String(state.stats.red.passes);
  statPassesBlue.textContent = String(state.stats.blue.passes);
  statThroughRed.textContent = String(state.stats.red.throughBalls);
  statThroughBlue.textContent = String(state.stats.blue.throughBalls);
  statSavesRed.textContent = String(state.stats.red.saves);
  statSavesBlue.textContent = String(state.stats.blue.saves);

  const totalPoss = state.stats.red.possessionTime + state.stats.blue.possessionTime;
  const redPct = totalPoss > 0.1 ? Math.round((state.stats.red.possessionTime / totalPoss) * 100) : 50;
  statPossRed.textContent = `${redPct}%`;
  statPossBlue.textContent = `${100 - redPct}%`;

  resultClockNote.textContent = reasonText;

  if (state.mode === 'cup' && state.tournament) {
    btnResultBracket.classList.remove('hidden');
    btnRestart.textContent = 'REMATCH';
  } else {
    btnResultBracket.classList.add('hidden');
    btnRestart.textContent = state.mode === 'penalty' ? 'REPLAY SHOOTOUT' : 'PLAY AGAIN';
  }

  resultOverlay.classList.remove('hidden');
}

const simCallbacks = {
  onPass: (passer, ball) => {
    audio.playPass();
    crowd.spawnKickBurst(ball.x, ball.y, 0.35, '#e2e8f0');
  },
  onThroughBall: (passer, preview, ball) => {
    audio.playPass();
    crowd.spawnKickBurst(ball.x, ball.y, 0.55, '#38bdf8');
    state.activeThroughLane = {
      fromX: preview.fromX,
      fromY: preview.fromY,
      toX: preview.targetX,
      toY: preview.targetY,
      runnerId: preview.teammate.id,
      timer: 4.2,
      maxTimer: 4.2,
    };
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
    const club = state.clubs[gk.team];
    crowd.showBanner('WHAT A SAVE!', `${club.name} KEEPER DENIES IT!`, '#38bdf8', 1.1);
  },
  onTackle: (winner) => {
    audio.playKick(0.28);
    crowd.spawnTurfDust(winner.x, winner.y);
  },
  onCorner: ({ team, x, y }) => {
    if (state.phase !== 'playing') return;
    state.setPiece = createSetPiece('corner', team, x, y, state.players, state.ball);
    state.phase = 'setpiece';
    state.activeThroughLane = null;
    input.resetActionQueues();
    audio.playWhistle('short');
    crowd.showBanner('CORNER KICK!', `${state.clubs[team].name} DELIVERY`, '#38bdf8', 1.15);
  },
  onFoul: ({ team, x, y }) => {
    if (state.phase !== 'playing' || state.foulCooldown > 0) return false;
    state.foulCooldown = 16;
    state.setPiece = createSetPiece('freekick', team, x, y, state.players, state.ball);
    state.phase = 'setpiece';
    state.activeThroughLane = null;
    input.resetActionQueues();
    audio.playWhistle('short');
    crowd.showBanner('FREE KICK!', `${state.clubs[team].name} SET PIECE`, '#fde047', 1.15);
    return true;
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

  state.passPreviewTarget = hasBall
    ? findBestPassTarget(human, state.players, move.x, move.y)
    : null;
  state.throughPreview = hasBall
    ? findBestThroughBallTarget(human, state.players, move.x, move.y)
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

  // C / E -> Through-Ball into open space with visible tactical lane
  if (input.consumeThroughBall()) {
    if (hasBall) {
      const preview = findBestThroughBallTarget(human, state.players, move.x, move.y);
      if (preview) {
        performThroughBall(human, preview, state.ball, state.stats, simCallbacks);
        state.activeHumanId = preview.teammate.id;
      }
    }
  }

  // Space / X -> Lead Pass (with ball) or defensive tackle lunge (without ball)
  if (input.consumePass()) {
    if (hasBall) {
      const target = findBestPassTarget(human, state.players, move.x, move.y);
      if (target) {
        performLeadPass(human, target, state.ball, state.stats, simCallbacks);
        state.activeHumanId = target.id;
      }
    } else if (human.tackleCooldown <= 0) {
      const dx = state.ball.x - human.x;
      const dy = state.ball.y - human.y;
      const dist = Math.hypot(dx, dy) || 1;
      human.vx += (dx / dist) * 148;
      human.vy += (dy / dist) * 148;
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
      const d = Math.hypot(state.ball.x - human.x, state.ball.y - human.y);
      if (d < human.radius + state.ball.radius + 18 && state.ball.z < 26) {
        performShot(human, state.ball, move.x, move.y, shotPower, state.stats, simCallbacks);
      }
    }
  }
}

function stepSimulation(dt) {
  input.update(dt);

  if (
    state.phase === 'paused' ||
    state.phase === 'menu' ||
    state.phase === 'bracket' ||
    state.phase === 'fulltime'
  ) {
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

  if (state.phase === 'penalty' && state.shootout) {
    updateShootout(
      state.shootout,
      dt,
      state.players,
      state.ball,
      input,
      crowd,
      audio,
      state.stats
    );
    crowd.update(dt, state.ball, state.phase);
    audio.setCrowdExcitement(crowd.excitement);

    if (state.shootout.phase === 'done') {
      const s = state.shootout;
      const winnerClub = s.winner === 'red' ? state.clubs.red : state.clubs.blue;
      const note = `${winnerClub.name} wins the penalty shootout ${s.redScore}–${s.blueScore}!`;
      finishMatch(note, s.redScore, s.blueScore);
    }
    return;
  }

  if (state.phase === 'setpiece' && state.setPiece) {
    const done = updateSetPiece(
      state.setPiece,
      dt,
      state.players,
      state.ball,
      input,
      state.stats,
      simCallbacks
    );
    crowd.update(dt, state.ball, state.phase);
    if (done) {
      state.setPiece = null;
      state.phase = 'playing';
    }
    return;
  }

  if (state.phase === 'goal') {
    state.phaseTimer -= dt;
    updateBallPhysics(state.ball, dt, false, simCallbacks);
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
        handleRegulationEnd();
      } else {
        const concededTeam = crowd.celebrationTeam === 'red' ? 'blue' : 'red';
        beginKickoff(concededTeam);
      }
    }
    return;
  }

  // Playing phase
  state.clockRemaining = Math.max(0, state.clockRemaining - dt);
  if (state.foulCooldown > 0) {
    state.foulCooldown = Math.max(0, state.foulCooldown - dt);
  }
  if (state.activeThroughLane) {
    state.activeThroughLane.timer -= dt;
    if (state.activeThroughLane.timer <= 0) {
      state.activeThroughLane = null;
    }
  }

  const owner = getPlayerById(state.players, state.ball.ownerId);
  if (owner) {
    state.stats[owner.team].possessionTime += dt;
  }

  updateHumanControl(dt);
  updateAIPlayers(state.players, state.ball, state.activeHumanId, dt, state.stats, simCallbacks);
  resolvePlayerCollisionsAndBallControl(state.players, state.ball, state.stats, simCallbacks);

  // If a foul switched phase into setpiece, exit playing step cleanly
  if (state.phase !== 'playing') {
    crowd.update(dt, state.ball, state.phase);
    return;
  }

  const scoredTeam = updateBallPhysics(state.ball, dt, true, simCallbacks);
  if (scoredTeam) {
    state.score[scoredTeam] += 1;
    state.phase = 'goal';
    state.phaseTimer = 2.3;
    input.resetActionQueues();
    const club = state.clubs[scoredTeam];
    crowd.triggerGoal(scoredTeam, club.name, club.badge);
    audio.playGoalCheer();
  } else if (state.clockRemaining <= 0 && state.phase === 'playing') {
    handleRegulationEnd();
  }

  crowd.update(dt, state.ball, state.phase);
  audio.setCrowdExcitement(crowd.excitement);
}

function handleRegulationEnd() {
  if (state.score.red === state.score.blue) {
    beginPenaltyShootout(state.mode === 'cup');
  } else {
    finishMatch('Full 2:00 Winter Cup match completed.');
  }
}

// UI button bindings
btnStart.addEventListener('click', startQuickMatch);
btnCup.addEventListener('click', openWinterCup);
btnPenalties.addEventListener('click', startStandalonePenalties);

btnCupPlay.addEventListener('click', () => {
  if (!state.tournament || state.tournament.championId) {
    openWinterCup();
    return;
  }
  const opp = getPlayerOpponentClub(state.tournament);
  applyMatchClubs(getClubById('redcrest'), opp);
  launchStandardMatch();
});
btnCupMenu.addEventListener('click', returnToMenu);

btnResume.addEventListener('click', togglePause);
btnPauseRestart.addEventListener('click', () => {
  if (state.mode === 'penalty') startStandalonePenalties();
  else launchStandardMatch();
});
btnPauseMenu.addEventListener('click', returnToMenu);

btnRestart.addEventListener('click', () => {
  if (state.mode === 'penalty') startStandalonePenalties();
  else launchStandardMatch();
});
btnResultBracket.addEventListener('click', () => {
  if (state.tournament) showBracketScreen();
  else returnToMenu();
});
btnResultMenu.addEventListener('click', returnToMenu);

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
