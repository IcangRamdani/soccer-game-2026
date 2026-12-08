// Pitch Fever: Winter Cup main orchestrator — match loop, golden goal, difficulty, tournament, penalties, set pieces.

import { CANVAS_W, CANVAS_H } from './pitch.js';
import { createBall, resetBall, updateBallPhysics } from './physics.js';
import {
  applyPlayerMotion, createTeams, findBestPassTarget, findBestThroughBallTarget,
  getPlayerById, performLeadPass, performShot, performThroughBall,
  resetFormation, resolvePlayerCollisionsAndBallControl, selectActiveHumanPlayer,
} from './players.js';
import { updateAIPlayers, getDifficultyConfig } from './ai.js';
import { CrowdAndFX } from './crowd.js';
import { InputManager } from './input.js';
import { SoundEngine } from './audio.js';
import { renderFrame } from './render.js';
import {
  createTournament, getClubById, getPlayerCurrentMatch,
  getPlayerOpponentClub, recordPlayerMatchResult,
} from './tournament.js';
import { createShootout, setupPenaltyKick, updateShootout } from './penalties.js';
import { createSetPiece, updateSetPiece } from './setpieces.js';

const MATCH_DURATION_SEC = 120;
const GOLDEN_GOAL_SEC = 45;
const GOALS_TO_WIN = 3;
const FIXED_DT = 1 / 60;

const $ = (id) => document.getElementById(id);
const canvas = $('game-canvas');
const ctx = canvas.getContext('2d');
const overlays = { menu: $('menu-overlay'), bracket: $('bracket-overlay'), pause: $('pause-overlay'), result: $('result-overlay') };

const audio = new SoundEngine();
const crowd = new CrowdAndFX();

const createEmptyStats = () => ({
  red: { shots: 0, passes: 0, throughBalls: 0, saves: 0, possessionTime: 0 },
  blue: { shots: 0, passes: 0, throughBalls: 0, saves: 0, possessionTime: 0 },
});

const state = {
  mode: 'quick',
  phase: 'menu',
  prevPhaseBeforePause: 'playing',
  difficulty: 'pro',
  goldenGoal: false,
  clubs: { red: getClubById('redcrest'), blue: getClubById('glacier') },
  score: { red: 0, blue: 0 },
  scorers: [],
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
  onToggleMute: () => { state.muted = audio.toggleMute(); },
});
state.input = input;

function setupCanvasResolution() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(CANVAS_W * dpr);
  canvas.height = Math.round(CANVAS_H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
setupCanvasResolution();
window.addEventListener('resize', setupCanvasResolution);

function showOverlay(key) {
  Object.entries(overlays).forEach(([k, el]) => el.classList.toggle('hidden', k !== key));
}

function setDifficulty(key) {
  state.difficulty = key;
  document.querySelectorAll('.diff-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.diff === key);
  });
  const cfg = getDifficultyConfig(key);
  const label = $('diff-status');
  if (label) label.textContent = `AI: ${cfg.label}`;
}

function returnToMenu() {
  state.phase = 'menu';
  state.goldenGoal = false;
  state.shootout = state.setPiece = state.activeThroughLane = null;
  input.resetActionQueues();
  showOverlay('menu');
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
  state.goldenGoal = false;
  applyMatchClubs(getClubById('redcrest'), getClubById('glacier'));
  state.score.red = state.score.blue = 0;
  state.scorers = [];
  state.clockRemaining = 0;
  state.stats = createEmptyStats();
  beginPenaltyShootout(false);
}

function launchStandardMatch() {
  state.score.red = state.score.blue = 0;
  state.scorers = [];
  state.goldenGoal = false;
  state.clockRemaining = MATCH_DURATION_SEC;
  state.kickoffTeam = 'red';
  state.foulCooldown = 9;
  state.stats = createEmptyStats();
  state.setPiece = state.shootout = state.activeThroughLane = null;
  crowd.confetti.length = crowd.particles.length = crowd.rings.length = 0;
  crowd.celebrationTimer = 0;
  showOverlay(null);
  beginKickoff('red');
}

function beginKickoff(team, bannerTitle = 'KICK OFF!', bannerSub = null, bannerColor = '#22c55e') {
  state.kickoffTeam = team;
  state.setPiece = state.activeThroughLane = null;
  resetBall(state.ball);
  resetFormation(state.players, team);
  input.resetActionQueues();
  state.activeHumanId = selectActiveHumanPlayer(state.players, state.ball, 5);
  state.phase = 'kickoff';
  state.phaseTimer = bannerTitle === 'GOLDEN GOAL' ? 1.5 : 0.85;
  crowd.showBanner(bannerTitle, bannerSub || `${state.clubs[team].name} TO START`, bannerColor, state.phaseTimer);
}

function beginGoldenGoal() {
  state.goldenGoal = true;
  state.clockRemaining = GOLDEN_GOAL_SEC;
  audio.playWhistle('short');
  beginKickoff('red', 'GOLDEN GOAL', 'NEXT GOAL WINS!', '#facc15');
}

function beginPenaltyShootout(isCupMatch) {
  showOverlay(null);
  state.goldenGoal = false;
  state.setPiece = state.activeThroughLane = null;
  state.shootout = createShootout(state.clubs.red, state.clubs.blue, isCupMatch, state.difficulty);
  setupPenaltyKick(state.shootout, state.players, state.ball);
  input.resetActionQueues();
  state.phase = 'penalty';
  audio.playWhistle('short');
  crowd.showBanner('PENALTY SHOOTOUT', 'BEST OF 5 • AIM & STRIKE!', '#fde047', 1.35);
}

function showBracketScreen() {
  state.phase = 'bracket';
  renderBracketUI(state.tournament);
  showOverlay('bracket');
}

function renderBracketUI(t) {
  const grid = $('bracket-grid');
  grid.replaceChildren();
  const active = getPlayerCurrentMatch(t);

  if (t.championId) {
    const champ = getClubById(t.championId);
    const wonCup = t.championId === t.playerClubId;
    $('bracket-tag').textContent = wonCup ? 'CHAMPIONS CROWNED' : 'TOURNAMENT COMPLETE';
    $('bracket-title').textContent = wonCup ? `${champ.name} WIN THE WINTER CUP!` : 'WINTER CUP FINAL BRACKET';
    $('bracket-status').textContent = wonCup ? 'CHAMPIONS — LIFT THE CUP!' : `WINNER: ${champ.name}`;
    $('btn-cup-play').textContent = 'NEW WINTER CUP';
  } else {
    $('bracket-tag').textContent = '8-TEAM KNOCKOUT';
    $('bracket-title').textContent = 'WINTER CUP BRACKET';
    $('bracket-status').textContent = `${t.roundNames[t.roundIndex] || 'WINTER CUP'} NEXT`;
    $('btn-cup-play').textContent = ['PLAY QUARTER-FINAL', 'PLAY SEMI-FINAL', 'PLAY CUP FINAL'][t.roundIndex] || 'PLAY MATCH';
  }

  t.rounds.forEach((fixtures, rIdx) => {
    const col = document.createElement('div');
    col.className = 'bracket-col';
    const title = document.createElement('div');
    title.className = 'bracket-col-title';
    title.textContent = t.roundNames[rIdx];
    col.appendChild(title);

    fixtures.forEach((fx) => {
      const card = document.createElement('div');
      card.className = 'fx-card' + (active && active.id === fx.id ? ' fx-active' : '') + (rIdx === 2 ? ' fx-final' : '');
      card.appendChild(buildFixtureRow(fx.homeId ? getClubById(fx.homeId) : null, fx.played ? fx.homeScore : null, fx.played ? fx.penHome : null, fx.winnerId === fx.homeId && !!fx.winnerId, fx.homeId === t.playerClubId));
      card.appendChild(buildFixtureRow(fx.awayId ? getClubById(fx.awayId) : null, fx.played ? fx.awayScore : null, fx.played ? fx.penAway : null, fx.winnerId === fx.awayId && !!fx.winnerId, fx.awayId === t.playerClubId));
      col.appendChild(card);
    });

    if (rIdx === 2) {
      const box = document.createElement('div');
      box.className = 'champion-box';
      box.innerHTML = `<div class="champion-label">WINTER CUP TROPHY</div><div class="champion-name">${t.championId ? getClubById(t.championId).name : 'TBD — WINNER TAKES ALL'}</div>`;
      col.appendChild(box);
    }
    grid.appendChild(col);
  });
}

function buildFixtureRow(club, score, penScore, isWinner, isPlayer) {
  const row = document.createElement('div');
  row.className = 'fx-row' + (isWinner ? ' fx-winner' : '') + (isPlayer ? ' fx-player' : '');
  const wrap = document.createElement('div');
  wrap.className = 'fx-club';
  const sw = document.createElement('span');
  sw.className = 'fx-swatch';
  sw.style.background = club ? club.jersey : '#334155';
  const nm = document.createElement('span');
  nm.textContent = club ? club.name : 'TBD';
  wrap.append(sw, nm);
  const sc = document.createElement('span');
  sc.className = 'fx-score';
  sc.textContent = score !== null ? (penScore !== null ? `${score} (${penScore}P)` : String(score)) : '–';
  row.append(wrap, sc);
  return row;
}

function togglePause() {
  if (['playing', 'kickoff', 'setpiece', 'penalty'].includes(state.phase)) {
    state.prevPhaseBeforePause = state.phase;
    state.phase = 'paused';
    showOverlay('pause');
  } else if (state.phase === 'paused') {
    state.phase = state.prevPhaseBeforePause;
    showOverlay(null);
  }
}

function recordScorer(team) {
  let scorer = getPlayerById(state.players, state.ball.lastTouchPlayerId);
  if (!scorer || scorer.team !== team) {
    scorer = state.players.find((p) => p.team === team && p.role === 'FWD') || state.players.find((p) => p.team === team);
  }
  const minute = state.goldenGoal
    ? 90 + Math.max(1, Math.round(((GOLDEN_GOAL_SEC - state.clockRemaining) / GOLDEN_GOAL_SEC) * 15))
    : Math.max(1, Math.min(90, Math.round(((MATCH_DURATION_SEC - state.clockRemaining) / MATCH_DURATION_SEC) * 90)));
  state.scorers.push({ team, minute, name: scorer.name, number: scorer.number, golden: state.goldenGoal });
}

function renderScorersList() {
  for (const team of ['red', 'blue']) {
    const el = $(`scorers-${team}`);
    el.replaceChildren();
    const list = state.scorers.filter((g) => g.team === team);
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'scorer-empty';
      empty.textContent = '—';
      el.appendChild(empty);
    } else {
      for (const g of list) {
        const line = document.createElement('div');
        line.className = 'scorer-line';
        line.textContent = `${g.minute}' ${g.name} #${g.number}${g.golden ? ' (GG)' : ''}`;
        el.appendChild(line);
      }
    }
  }
}

function finishMatch(reasonText, penRed = null, penBlue = null) {
  state.phase = 'fulltime';
  input.resetActionQueues();
  audio.playWhistle('fulltime');

  const r = state.mode === 'penalty' && penRed !== null ? penRed : state.score.red;
  const b = state.mode === 'penalty' && penBlue !== null ? penBlue : state.score.blue;
  const redWon = r > b || (r === b && penRed !== null && penBlue !== null && penRed > penBlue);
  const blueWon = b > r || (r === b && penRed !== null && penBlue !== null && penBlue > penRed);

  if (state.mode === 'cup' && state.tournament) {
    recordPlayerMatchResult(state.tournament, state.score.red, state.score.blue, penRed, penBlue);
  }

  $('result-tag').textContent = state.mode === 'penalty' ? 'PENALTY SHOOTOUT FINAL'
    : penRed !== null ? `DECIDED ON PENALTIES (${penRed}–${penBlue})`
    : state.goldenGoal ? 'GOLDEN GOAL WINNER'
    : (r >= GOALS_TO_WIN || b >= GOALS_TO_WIN) ? 'WINTER CUP • FIRST TO 3 GOALS'
    : 'FULL TIME';

  const hl = $('result-headline');
  if (redWon) { hl.textContent = `${state.clubs.red.name} WINS!`; hl.style.color = '#fca5a5'; }
  else if (blueWon) { hl.textContent = `${state.clubs.blue.name} WINS!`; hl.style.color = '#7dd3fc'; }
  else { hl.textContent = 'MATCH DRAW!'; hl.style.color = '#fde047'; }

  const wonTournament = state.mode === 'cup' && state.tournament?.championId === state.tournament?.playerClubId;
  const cupLine = $('result-cup-line');
  cupLine.classList.toggle('hidden', !wonTournament);
  if (wonTournament) cupLine.textContent = 'CHAMPIONS — lift the cup!';

  $('final-name-red').textContent = state.clubs.red.name;
  $('final-name-blue').textContent = state.clubs.blue.name;
  $('final-score-red').textContent = String(r);
  $('final-score-blue').textContent = String(b);
  renderScorersList();

  $('stat-shots-red').textContent = String(state.stats.red.shots);
  $('stat-shots-blue').textContent = String(state.stats.blue.shots);
  $('stat-passes-red').textContent = String(state.stats.red.passes);
  $('stat-passes-blue').textContent = String(state.stats.blue.passes);
  $('stat-through-red').textContent = String(state.stats.red.throughBalls);
  $('stat-through-blue').textContent = String(state.stats.blue.throughBalls);
  $('stat-saves-red').textContent = String(state.stats.red.saves);
  $('stat-saves-blue').textContent = String(state.stats.blue.saves);

  const totalPoss = state.stats.red.possessionTime + state.stats.blue.possessionTime;
  const redPct = totalPoss > 0.1 ? Math.round((state.stats.red.possessionTime / totalPoss) * 100) : 50;
  $('stat-poss-red').textContent = `${redPct}%`;
  $('stat-poss-blue').textContent = `${100 - redPct}%`;
  $('result-clock-note').textContent = `${reasonText} • Difficulty: ${getDifficultyConfig(state.difficulty).label}`;

  $('btn-result-bracket').classList.toggle('hidden', !(state.mode === 'cup' && state.tournament));
  $('btn-restart').textContent = state.mode === 'cup' ? 'REMATCH' : state.mode === 'penalty' ? 'REPLAY SHOOTOUT' : 'PLAY AGAIN';
  showOverlay('result');
}

const simCallbacks = {
  onPass: (passer, ball) => { audio.playPass(); crowd.spawnKickBurst(ball.x, ball.y, 0.35, '#e2e8f0'); },
  onThroughBall: (passer, preview, ball) => {
    audio.playPass();
    crowd.spawnKickBurst(ball.x, ball.y, 0.55, '#38bdf8');
    state.activeThroughLane = { team: passer.team, fromX: preview.fromX, fromY: preview.fromY, toX: preview.targetX, toY: preview.targetY, runnerId: preview.teammate.id, timer: 4.2, maxTimer: 4.2 };
  },
  onShot: (shooter, ball, power) => {
    audio.playKick(power);
    crowd.spawnKickBurst(ball.x, ball.y, power, '#fde047');
    if (power > 0.72) crowd.triggerShake(0.14, 3.5);
  },
  onPostHit: (post) => {
    audio.playPostClang(); crowd.spawnKickBurst(post.x, post.y, 0.9, '#ffffff');
    crowd.triggerShake(0.24, 6); crowd.showBanner('OFF THE POST!', 'SO CLOSE!', '#facc15', 1.1);
  },
  onSave: (gk, ball) => {
    audio.playSave(); crowd.spawnKickBurst(ball.x, ball.y, 0.65, '#38bdf8');
    crowd.showBanner('WHAT A SAVE!', `${state.clubs[gk.team].name} KEEPER DENIES IT!`, '#38bdf8', 1.1);
  },
  onTackle: (winner) => { audio.playKick(0.28); crowd.spawnTurfDust(winner.x, winner.y); },
  onCorner: ({ team, x, y }) => {
    if (state.phase !== 'playing') return;
    state.setPiece = createSetPiece('corner', team, x, y, state.players, state.ball);
    state.phase = 'setpiece'; state.activeThroughLane = null; input.resetActionQueues();
    audio.playWhistle('short'); crowd.showBanner('CORNER KICK!', `${state.clubs[team].name} DELIVERY`, '#38bdf8', 1.15);
  },
  onFoul: ({ team, x, y }) => {
    if (state.phase !== 'playing' || state.foulCooldown > 0) return false;
    state.foulCooldown = 16;
    state.setPiece = createSetPiece('freekick', team, x, y, state.players, state.ball);
    state.phase = 'setpiece'; state.activeThroughLane = null; input.resetActionQueues();
    audio.playWhistle('short'); crowd.showBanner('FREE KICK!', `${state.clubs[team].name} SET PIECE`, '#fde047', 1.15);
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
  state.passPreviewTarget = hasBall ? findBestPassTarget(human, state.players, move.x, move.y) : null;
  state.throughPreview = hasBall ? findBestThroughBallTarget(human, state.players, move.x, move.y) : null;

  applyPlayerMotion(human, move.x, move.y, input.isSprinting(), hasBall, dt, simCallbacks.onSprintDust);

  if (input.consumeThroughBall() && hasBall) {
    const preview = findBestThroughBallTarget(human, state.players, move.x, move.y);
    if (preview) { performThroughBall(human, preview, state.ball, state.stats, simCallbacks); state.activeHumanId = preview.teammate.id; }
  }
  if (input.consumePass()) {
    if (hasBall) {
      const target = findBestPassTarget(human, state.players, move.x, move.y);
      if (target) { performLeadPass(human, target, state.ball, state.stats, simCallbacks); state.activeHumanId = target.id; }
    } else if (human.tackleCooldown <= 0) {
      const dx = state.ball.x - human.x, dy = state.ball.y - human.y, dist = Math.hypot(dx, dy) || 1;
      human.vx += (dx / dist) * 148; human.vy += (dy / dist) * 148;
      human.kickAnim = 0.2; human.tackleCooldown = 0.42; crowd.spawnTurfDust(human.x, human.y);
    }
  }
  const shotPower = input.consumeShotRelease();
  if (shotPower !== null && (hasBall || (state.ball.ownerId === null && Math.hypot(state.ball.x - human.x, state.ball.y - human.y) < human.radius + state.ball.radius + 18 && state.ball.z < 26))) {
    performShot(human, state.ball, move.x, move.y, shotPower, state.stats, simCallbacks);
  }
}

function stepSimulation(dt) {
  input.update(dt);
  if (['paused', 'menu', 'bracket', 'fulltime'].includes(state.phase)) { crowd.update(dt, state.ball, state.phase); return; }

  if (state.phase === 'kickoff') {
    state.phaseTimer -= dt;
    crowd.update(dt, state.ball, state.phase);
    if (state.phaseTimer <= 0) { state.phase = 'playing'; audio.playWhistle('short'); }
    return;
  }

  if (state.phase === 'penalty' && state.shootout) {
    updateShootout(state.shootout, dt, state.players, state.ball, input, crowd, audio, state.stats);
    crowd.update(dt, state.ball, state.phase);
    audio.setCrowdExcitement(crowd.excitement);
    if (state.shootout.phase === 'done') {
      const s = state.shootout;
      const wc = s.winner === 'red' ? state.clubs.red : state.clubs.blue;
      finishMatch(`${wc.name} wins the penalty shootout ${s.redScore}–${s.blueScore}!`, s.redScore, s.blueScore);
    }
    return;
  }

  if (state.phase === 'setpiece' && state.setPiece) {
    const done = updateSetPiece(state.setPiece, dt, state.players, state.ball, input, state.stats, simCallbacks);
    crowd.update(dt, state.ball, state.phase);
    if (done) { state.setPiece = null; state.phase = 'playing'; }
    return;
  }

  if (state.phase === 'goal') {
    state.phaseTimer -= dt;
    updateBallPhysics(state.ball, dt, false, simCallbacks);
    for (const p of state.players) { p.vx *= 0.92; p.vy *= 0.92; p.x += p.vx * dt; p.y += p.vy * dt; }
    crowd.update(dt, state.ball, state.phase);
    audio.setCrowdExcitement(crowd.excitement);
    if (state.phaseTimer <= 0) {
      if (state.goldenGoal) {
        finishMatch('Golden Goal winner in sudden death!');
      } else if (state.score.red >= GOALS_TO_WIN || state.score.blue >= GOALS_TO_WIN) {
        finishMatch(`First to ${GOALS_TO_WIN} goals reached in ${Math.round(MATCH_DURATION_SEC - state.clockRemaining)}s!`);
      } else if (state.clockRemaining <= 0) {
        handlePeriodEnd();
      } else {
        beginKickoff(crowd.celebrationTeam === 'red' ? 'blue' : 'red');
      }
    }
    return;
  }

  state.clockRemaining = Math.max(0, state.clockRemaining - dt);
  if (state.foulCooldown > 0) state.foulCooldown = Math.max(0, state.foulCooldown - dt);
  if (state.activeThroughLane && (state.activeThroughLane.timer -= dt) <= 0) state.activeThroughLane = null;

  const owner = getPlayerById(state.players, state.ball.ownerId);
  if (owner) state.stats[owner.team].possessionTime += dt;

  updateHumanControl(dt);
  updateAIPlayers(state.players, state.ball, state.activeHumanId, dt, state.stats, simCallbacks, state.difficulty);
  resolvePlayerCollisionsAndBallControl(state.players, state.ball, state.stats, simCallbacks);
  if (state.phase !== 'playing') { crowd.update(dt, state.ball, state.phase); return; }

  const scoredTeam = updateBallPhysics(state.ball, dt, true, simCallbacks);
  if (scoredTeam) {
    state.score[scoredTeam] += 1;
    recordScorer(scoredTeam);
    state.phase = 'goal';
    state.phaseTimer = 2.3;
    input.resetActionQueues();
    const club = state.clubs[scoredTeam];
    crowd.triggerGoal(scoredTeam, club.name, club.badge, state.goldenGoal ? 'GOLDEN GOAL!' : 'GOAL!');
    audio.playGoalCheer();
  } else if (state.clockRemaining <= 0 && state.phase === 'playing') {
    handlePeriodEnd();
  }

  crowd.update(dt, state.ball, state.phase);
  audio.setCrowdExcitement(crowd.excitement);
}

function handlePeriodEnd() {
  if (state.score.red === state.score.blue) {
    if (!state.goldenGoal) beginGoldenGoal();
    else beginPenaltyShootout(state.mode === 'cup');
  } else {
    finishMatch('Full 2:00 Winter Cup match completed.');
  }
}

document.querySelectorAll('.diff-btn').forEach((btn) => {
  btn.addEventListener('click', () => setDifficulty(btn.dataset.diff));
});
$('btn-start').addEventListener('click', startQuickMatch);
$('btn-cup').addEventListener('click', openWinterCup);
$('btn-penalties').addEventListener('click', startStandalonePenalties);
$('btn-cup-play').addEventListener('click', () => {
  if (!state.tournament || state.tournament.championId) { openWinterCup(); return; }
  applyMatchClubs(getClubById('redcrest'), getPlayerOpponentClub(state.tournament));
  launchStandardMatch();
});
$('btn-cup-menu').addEventListener('click', returnToMenu);
$('btn-resume').addEventListener('click', togglePause);
$('btn-pause-restart').addEventListener('click', () => state.mode === 'penalty' ? startStandalonePenalties() : launchStandardMatch());
$('btn-pause-menu').addEventListener('click', returnToMenu);
$('btn-restart').addEventListener('click', () => state.mode === 'penalty' ? startStandalonePenalties() : launchStandardMatch());
$('btn-result-bracket').addEventListener('click', () => state.tournament ? showBracketScreen() : returnToMenu());
$('btn-result-menu').addEventListener('click', returnToMenu);

let lastTime = performance.now(), accumulator = 0;
function frame(now) {
  accumulator += Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  while (accumulator >= FIXED_DT) { stepSimulation(FIXED_DT); accumulator -= FIXED_DT; }
  renderFrame(ctx, state, now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
