// Pitch Fever: Winter Cup orchestrator — squads, weather, formations, replays, tournament, penalties, set pieces.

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
import { CLUBS, createTournament, getClubById, getPlayerCurrentMatch, getPlayerOpponentClub, recordPlayerMatchResult } from './tournament.js';
import { getFormation, getSquad, pickStarters } from './names.js';
import { createWeather, updateWeather } from './weather.js';
import { createReplayBuffer, recordReplayFrame, resetReplayBuffer, skipReplay, startReplay, updateReplay } from './replay.js';
import { createShootout, setupPenaltyKick, updateShootout } from './penalties.js';
import { createSetPiece, updateSetPiece } from './setpieces.js';

const MATCH_DURATION_SEC = 120, GOLDEN_GOAL_SEC = 45, GOALS_TO_WIN = 3, FIXED_DT = 1 / 60;
const $ = (id) => document.getElementById(id);
const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const on = (id, fn) => $(id).addEventListener('click', fn);
const canvas = $('game-canvas'), ctx = canvas.getContext('2d');
const overlays = { menu: $('menu-overlay'), teamselect: $('team-select-overlay'), teamsheet: $('team-sheet-overlay'), bracket: $('bracket-overlay'), pause: $('pause-overlay'), result: $('result-overlay') };
const audio = new SoundEngine(), crowd = new CrowdAndFX();
const emptyStats = () => ({ red: { shots: 0, passes: 0, throughBalls: 0, saves: 0, possessionTime: 0 }, blue: { shots: 0, passes: 0, throughBalls: 0, saves: 0, possessionTime: 0 } });

const state = {
  mode: 'quick', phase: 'menu', prevPhaseBeforePause: 'playing', difficulty: 'pro',
  selectedClubId: 'redcrest', formation: '4-4-2', sheetClubId: 'redcrest', sheetReturnPhase: 'menu', selectReturnPhase: 'menu',
  goldenGoal: false, clubs: { red: getClubById('redcrest'), blue: getClubById('glacier') },
  score: { red: 0, blue: 0 }, scorers: [], lastGoalScorer: null,
  clockRemaining: MATCH_DURATION_SEC, matchElapsed: 0, phaseTimer: 0, foulCooldown: 8, kickoffTeam: 'red',
  ball: createBall(), players: createTeams('redcrest', 'glacier', '4-4-2', '4-4-2'), activeHumanId: 5,
  passPreviewTarget: null, throughPreview: null, activeThroughLane: null, setPiece: null, shootout: null, tournament: null,
  weather: createWeather(2026), replay: createReplayBuffer(42, 0.1), muted: false, crowd, stats: emptyStats(), input: null,
};

const trySkipReplay = (minElapsed, code = null) => {
  if (state.phase === 'replay' && code !== 'KeyM' && state.replay.elapsed > minElapsed) {
    skipReplay(state.replay); finishGoalTransition(); return true;
  }
  return false;
};
const input = new InputManager({
  onAnyGesture: (code) => { audio.unlock(); return trySkipReplay(0.25, code); },
  onTogglePause: () => togglePause(),
  onToggleMute: () => { state.muted = audio.toggleMute(); },
  onRestart: () => { if (state.phase === 'fulltime') restartActive(); },
});
state.input = input;
canvas.addEventListener('click', () => trySkipReplay(0.15));

function setupCanvasResolution() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(CANVAS_W * dpr); canvas.height = Math.round(CANVAS_H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
setupCanvasResolution();
window.addEventListener('resize', setupCanvasResolution);

const showOverlay = (key) => Object.entries(overlays).forEach(([k, el]) => el.classList.toggle('hidden', k !== key));
const defaultOpp = (id) => getClubById(id === 'glacier' ? 'redcrest' : 'glacier');
const oppForm = (id) => ['4-4-2', '4-3-3', '3-5-2'][Math.max(0, CLUBS.findIndex((c) => c.id === id)) % 3];
const applyClubs = (r, b) => { state.clubs.red = r; state.clubs.blue = b; crowd.setClubColors(r.jersey, b.jersey); };
const rebuildTeams = () => { state.players = createTeams(state.clubs.red.id, state.clubs.blue.id, state.formation, oppForm(state.clubs.blue.id)); };

function setDifficulty(key) {
  state.difficulty = key;
  document.querySelectorAll('.diff-btn[data-diff]').forEach((b) => b.classList.toggle('active', b.dataset.diff === key));
  $('diff-status').textContent = `AI: ${getDifficultyConfig(key).label}`;
}

function syncSelectionLabels() {
  const club = getClubById(state.selectedClubId), form = getFormation(state.formation);
  $('menu-club-pill').textContent = club.name;
  $('menu-form-pill').textContent = `WINTER CUP • ${form.label}`;
  $('select-summary').textContent = `${club.name} • ${form.label} (${form.shape})`;
  $('bracket-club-label').textContent = `${club.short} • ${form.shape.toUpperCase()}`;
  document.querySelectorAll('.form-btn[data-form]').forEach((b) => b.classList.toggle('active', b.dataset.form === state.formation));
}

function setClub(id) {
  state.selectedClubId = state.sheetClubId = id;
  applyClubs(getClubById(id), defaultOpp(id));
  rebuildTeams();
  syncSelectionLabels();
  if (state.phase === 'teamselect') renderTeamSelectUI();
  if (state.phase === 'teamsheet') renderTeamSheetUI(id);
}

function setFormation(key) {
  state.formation = getFormation(key).id;
  rebuildTeams();
  syncSelectionLabels();
  if (state.phase === 'teamsheet') renderTeamSheetUI(state.sheetClubId);
  if (state.phase === 'bracket' && state.tournament) renderBracketSheet(state.tournament.playerClubId);
}

function returnToMenu() {
  state.phase = 'menu'; state.goldenGoal = false;
  state.shootout = state.setPiece = state.activeThroughLane = null;
  input.resetActionQueues(); showOverlay('menu');
}

function showTeamSelectScreen(returnTo = 'menu') {
  state.selectReturnPhase = returnTo; state.phase = 'teamselect';
  renderTeamSelectUI(); showOverlay('teamselect');
}

function renderTeamSelectUI() {
  const grid = $('club-grid'); grid.replaceChildren();
  for (const cl of CLUBS) {
    const btn = mk('button', 'club-card' + (cl.id === state.selectedClubId ? ' active' : ''));
    btn.type = 'button'; btn.dataset.club = cl.id;
    const top = mk('div', 'club-top'), sw = mk('span', 'club-badge');
    sw.style.background = `linear-gradient(135deg,${cl.jersey} 55%,${cl.jerseySecondary} 55%)`;
    top.append(sw, mk('span', 'club-nm', cl.name), mk('span', 'club-ovr', `OVR ${Math.round(cl.skill * 100)}`));
    btn.append(top, mk('div', 'club-meta', `${cl.short} • ${cl.pattern} • 11 squad`));
    btn.addEventListener('click', () => setClub(cl.id));
    grid.appendChild(btn);
  }
  syncSelectionLabels();
}

function showTeamSheetScreen(clubId = state.selectedClubId, returnTo = 'menu') {
  state.sheetClubId = clubId; state.sheetReturnPhase = returnTo; state.phase = 'teamsheet';
  renderTeamSheetUI(clubId); showOverlay('teamsheet');
}

function renderTeamSheetUI(clubId) {
  const cl = getClubById(clubId), form = getFormation(state.formation);
  const starters = new Set(pickStarters(clubId, state.formation, 'red').map((p) => p.num));
  $('sheet-tag').textContent = `${cl.short} • OVR ${Math.round(cl.skill * 100)} • 11-PLAYER SQUAD`;
  $('sheet-title').textContent = `${cl.name} — TEAM SHEET`;
  $('sheet-form-badge').textContent = `${form.label} (${form.shape}) • 5 STARTERS`;

  const tabs = $('sheet-club-tabs'); tabs.replaceChildren();
  for (const c of CLUBS) {
    const b = mk('button', 'diff-btn' + (c.id === clubId ? ' active' : ''), c.short);
    b.type = 'button'; b.addEventListener('click', () => { state.sheetClubId = c.id; renderTeamSheetUI(c.id); });
    tabs.appendChild(b);
  }
  const grid = $('sheet-grid'); grid.replaceChildren();
  for (const p of getSquad(clubId)) {
    const st = starters.has(p.num);
    const row = mk('div', 'sheet-row' + (st ? ' starter' : ''));
    row.append(mk('span', 'sh-num', `#${p.num}`), mk('span', `sh-role r-${p.role}`, p.role), mk('span', 'sh-name', p.name), mk('span', 'sh-tag' + (st ? '' : ' sub'), st ? 'STARTER' : 'BENCH'));
    grid.appendChild(row);
  }
}

function startQuickMatch() {
  audio.unlock(); state.mode = 'quick'; state.tournament = null;
  applyClubs(getClubById(state.selectedClubId), defaultOpp(state.selectedClubId));
  launchStandardMatch();
}

function openWinterCup() {
  audio.unlock(); state.mode = 'cup'; state.tournament = createTournament(state.selectedClubId);
  applyClubs(getClubById(state.selectedClubId), getPlayerOpponentClub(state.tournament));
  showBracketScreen();
}

function startStandalonePenalties() {
  audio.unlock(); state.mode = 'penalty'; state.tournament = null; state.goldenGoal = false;
  applyClubs(getClubById(state.selectedClubId), defaultOpp(state.selectedClubId));
  rebuildTeams();
  state.score.red = state.score.blue = 0; state.scorers = []; state.clockRemaining = 0; state.stats = emptyStats();
  beginPenaltyShootout(false);
}

function launchStandardMatch() {
  Object.assign(state, { scorers: [], lastGoalScorer: null, goldenGoal: false, clockRemaining: MATCH_DURATION_SEC, matchElapsed: 0, kickoffTeam: 'red', foulCooldown: 9, stats: emptyStats(), setPiece: null, shootout: null, activeThroughLane: null });
  state.score.red = state.score.blue = 0;
  rebuildTeams();
  state.weather = createWeather(2026 + state.clubs.red.id.charCodeAt(0) * 17);
  resetReplayBuffer(state.replay);
  crowd.confetti.length = crowd.particles.length = crowd.rings.length = 0; crowd.celebrationTimer = 0;
  showOverlay(null); beginKickoff('red');
}

function beginKickoff(team, bannerTitle = 'KICK OFF!', bannerSub = null, bannerColor = '#22c55e') {
  state.kickoffTeam = team; state.setPiece = state.activeThroughLane = null;
  resetReplayBuffer(state.replay);
  resetBall(state.ball); resetFormation(state.players, team); input.resetActionQueues();
  state.activeHumanId = selectActiveHumanPlayer(state.players, state.ball, 5);
  state.phase = 'kickoff'; state.phaseTimer = bannerTitle === 'GOLDEN GOAL' ? 1.5 : 0.85;
  crowd.showBanner(bannerTitle, bannerSub || `${state.clubs[team].name} TO START`, bannerColor, state.phaseTimer);
}

function beginGoldenGoal() {
  state.goldenGoal = true; state.clockRemaining = GOLDEN_GOAL_SEC; audio.playWhistle('short');
  beginKickoff('red', 'GOLDEN GOAL', 'NEXT GOAL WINS!', '#facc15');
}

function beginPenaltyShootout(isCup) {
  showOverlay(null); state.goldenGoal = false; state.setPiece = state.activeThroughLane = null;
  state.shootout = createShootout(state.clubs.red, state.clubs.blue, isCup, state.difficulty);
  setupPenaltyKick(state.shootout, state.players, state.ball); input.resetActionQueues();
  state.phase = 'penalty'; audio.playWhistle('short');
  crowd.showBanner('PENALTY SHOOTOUT', 'BEST OF 5 • AIM & STRIKE!', '#fde047', 1.35);
}

function showBracketScreen() { state.phase = 'bracket'; syncSelectionLabels(); renderBracketUI(state.tournament); showOverlay('bracket'); }

function renderBracketUI(t) {
  const grid = $('bracket-grid'); grid.replaceChildren();
  const active = getPlayerCurrentMatch(t);
  if (t.championId) {
    const ch = getClubById(t.championId), won = t.championId === t.playerClubId;
    $('bracket-tag').textContent = won ? 'CHAMPIONS CROWNED' : 'TOURNAMENT COMPLETE';
    $('bracket-title').textContent = won ? `${ch.name} WIN THE WINTER CUP!` : 'WINTER CUP FINAL BRACKET';
    $('bracket-status').textContent = won ? 'CHAMPIONS — LIFT THE CUP!' : `WINNER: ${ch.name}`;
    $('btn-cup-play').textContent = 'NEW WINTER CUP';
  } else {
    $('bracket-tag').textContent = '8-TEAM KNOCKOUT';
    $('bracket-title').textContent = 'WINTER CUP BRACKET';
    $('bracket-status').textContent = `${t.roundNames[t.roundIndex] || 'WINTER CUP'} NEXT`;
    $('btn-cup-play').textContent = ['PLAY QUARTER-FINAL', 'PLAY SEMI-FINAL', 'PLAY CUP FINAL'][t.roundIndex] || 'PLAY MATCH';
  }
  t.rounds.forEach((fixtures, rIdx) => {
    const col = mk('div', 'bracket-col');
    col.appendChild(mk('div', 'bracket-col-title', t.roundNames[rIdx]));
    fixtures.forEach((fx) => {
      const card = mk('div', 'fx-card' + (active?.id === fx.id ? ' fx-active' : '') + (rIdx === 2 ? ' fx-final' : ''));
      card.append(
        buildFixtureRow(fx.homeId ? getClubById(fx.homeId) : null, fx.played ? fx.homeScore : null, fx.played ? fx.penHome : null, fx.winnerId === fx.homeId && !!fx.winnerId, fx.homeId === t.playerClubId),
        buildFixtureRow(fx.awayId ? getClubById(fx.awayId) : null, fx.played ? fx.awayScore : null, fx.played ? fx.penAway : null, fx.winnerId === fx.awayId && !!fx.winnerId, fx.awayId === t.playerClubId),
      );
      if (fx.played && fx.penHome !== null) card.appendChild(mk('div', 'fx-note', `${fx.id}: ${fx.homeScore}-${fx.awayScore} (${fx.penHome}-${fx.penAway} pens)`));
      col.appendChild(card);
    });
    if (rIdx === 2) {
      const box = mk('div', 'champion-box');
      box.append(mk('div', 'champion-label', 'WINTER CUP TROPHY'), mk('div', 'champion-name', t.championId ? getClubById(t.championId).name : 'TBD — WINNER TAKES ALL'));
      col.appendChild(box);
    }
    grid.appendChild(col);
  });
  renderBracketSheet(t.playerClubId);
}

function renderBracketSheet(clubId) {
  const el = $('bracket-sheet'); if (!el) return;
  el.replaceChildren();
  const cl = getClubById(clubId), starters = new Set(pickStarters(clubId, state.formation, 'red').map((p) => p.num));
  const hd = mk('div', 'bs-head'); hd.append(mk('span', '', `${cl.name} SQUAD (11)`), mk('span', '', state.formation)); el.appendChild(hd);
  for (const p of getSquad(clubId)) {
    const st = starters.has(p.num), row = mk('div', 'bs-row' + (st ? ' starter' : ''));
    row.append(mk('span', 'sh-num', `#${p.num}`), mk('span', `sh-role r-${p.role}`, p.role), mk('span', 'sh-name', p.name), mk('span', 'sh-tag' + (st ? '' : ' sub'), st ? 'XI' : 'SUB'));
    el.appendChild(row);
  }
}

function buildFixtureRow(club, score, pen, isWin, isPl) {
  const row = mk('div', 'fx-row' + (isWin ? ' fx-winner' : '') + (isPl ? ' fx-player' : ''));
  const wrap = mk('div', 'fx-club'), sw = mk('span', 'fx-swatch');
  sw.style.background = club ? `linear-gradient(135deg,${club.jersey} 55%,${club.jerseySecondary} 55%)` : '#334155';
  wrap.append(sw, mk('span', '', club ? club.name : 'TBD'));
  row.append(wrap, mk('span', 'fx-score', score !== null ? (pen !== null ? `${score} (${pen}P)` : String(score)) : '–'));
  return row;
}

function togglePause() {
  if (['playing', 'kickoff', 'setpiece', 'penalty'].includes(state.phase)) { state.prevPhaseBeforePause = state.phase; state.phase = 'paused'; showOverlay('pause'); }
  else if (state.phase === 'paused') { state.phase = state.prevPhaseBeforePause; showOverlay(null); }
}

function recordScorer(team) {
  let sc = getPlayerById(state.players, state.ball.lastTouchPlayerId);
  if (!sc || sc.team !== team) sc = state.players.find((p) => p.team === team && p.role === 'FWD') || state.players.find((p) => p.team === team);
  const minute = state.goldenGoal ? 90 + Math.max(1, Math.round(((GOLDEN_GOAL_SEC - state.clockRemaining) / GOLDEN_GOAL_SEC) * 15))
    : Math.max(1, Math.min(90, Math.round(((MATCH_DURATION_SEC - state.clockRemaining) / MATCH_DURATION_SEC) * 90)));
  const entry = { team, minute, name: sc.name, number: sc.number, golden: state.goldenGoal };
  state.scorers.push(entry);
  return entry;
}

function renderScorersList() {
  for (const team of ['red', 'blue']) {
    const el = $(`scorers-${team}`); el.replaceChildren();
    const list = state.scorers.filter((g) => g.team === team);
    if (!list.length) el.appendChild(mk('div', 'scorer-empty', '—'));
    else for (const g of list) el.appendChild(mk('div', 'scorer-line', `${g.minute}' ${g.name} #${g.number}${g.golden ? ' (GG)' : ''}`));
  }
}

function finishMatch(reason, penR = null, penB = null) {
  state.phase = 'fulltime'; input.resetActionQueues(); audio.playWhistle('fulltime');
  const r = state.mode === 'penalty' && penR !== null ? penR : state.score.red;
  const b = state.mode === 'penalty' && penB !== null ? penB : state.score.blue;
  const rWon = r > b || (r === b && penR !== null && penB !== null && penR > penB);
  const bWon = b > r || (r === b && penR !== null && penB !== null && penB > penR);
  if (state.mode === 'cup' && state.tournament) recordPlayerMatchResult(state.tournament, state.score.red, state.score.blue, penR, penB);

  $('result-tag').textContent = state.mode === 'penalty' ? 'PENALTY SHOOTOUT FINAL' : penR !== null ? `DECIDED ON PENALTIES (${penR}–${penB})`
    : state.goldenGoal ? 'GOLDEN GOAL WINNER' : (r >= GOALS_TO_WIN || b >= GOALS_TO_WIN) ? 'WINTER CUP • FIRST TO 3 GOALS' : 'FULL TIME';
  const hl = $('result-headline');
  hl.textContent = rWon ? `${state.clubs.red.name} WINS!` : bWon ? `${state.clubs.blue.name} WINS!` : 'MATCH DRAW!';
  hl.style.color = rWon ? '#fca5a5' : bWon ? '#7dd3fc' : '#fde047';

  const wonCup = state.mode === 'cup' && state.tournament?.championId === state.tournament?.playerClubId;
  $('result-cup-line').classList.toggle('hidden', !wonCup);
  if (wonCup) $('result-cup-line').textContent = 'CHAMPIONS — lift the cup!';
  $('final-name-red').textContent = state.clubs.red.name; $('final-name-blue').textContent = state.clubs.blue.name;
  $('final-score-red').textContent = String(r); $('final-score-blue').textContent = String(b);
  renderScorersList();

  for (const [k, f] of [['shots', 'shots'], ['passes', 'passes'], ['through', 'throughBalls'], ['saves', 'saves']]) {
    $(`stat-${k}-red`).textContent = String(state.stats.red[f]);
    $(`stat-${k}-blue`).textContent = String(state.stats.blue[f]);
  }
  const tot = state.stats.red.possessionTime + state.stats.blue.possessionTime;
  const rPct = tot > 0.1 ? Math.round((state.stats.red.possessionTime / tot) * 100) : 50;
  $('stat-poss-red').textContent = `${rPct}%`; $('stat-poss-blue').textContent = `${100 - rPct}%`;
  $('result-clock-note').textContent = `${reason} • ${state.formation} • Snow -2C • ${getDifficultyConfig(state.difficulty).label}`;
  $('btn-result-bracket').classList.toggle('hidden', !(state.mode === 'cup' && state.tournament));
  $('btn-restart').textContent = state.mode === 'cup' ? 'REMATCH' : state.mode === 'penalty' ? 'REPLAY SHOOTOUT' : 'PLAY AGAIN';
  showOverlay('result');
}

const simCallbacks = {
  onPass: (_, ball) => { audio.playPass(); crowd.spawnKickBurst(ball.x, ball.y, 0.35, '#e2e8f0'); },
  onThroughBall: (passer, prev, ball) => {
    audio.playPass(); crowd.spawnKickBurst(ball.x, ball.y, 0.55, '#38bdf8');
    state.activeThroughLane = { team: passer.team, fromX: prev.fromX, fromY: prev.fromY, toX: prev.targetX, toY: prev.targetY, runnerId: prev.teammate.id, timer: 4.2, maxTimer: 4.2 };
  },
  onShot: (_, ball, pwr) => { audio.playKick(pwr); crowd.spawnKickBurst(ball.x, ball.y, pwr, '#fde047'); if (pwr > 0.72) crowd.triggerShake(0.14, 3.5); },
  onPostHit: (post) => { audio.playPostClang(); crowd.spawnKickBurst(post.x, post.y, 0.9, '#fff'); crowd.triggerShake(0.24, 6); crowd.showBanner('OFF THE POST!', 'SO CLOSE!', '#facc15', 1.1); },
  onSave: (gk, ball) => { audio.playSave(); crowd.spawnKickBurst(ball.x, ball.y, 0.65, '#38bdf8'); crowd.showBanner('WHAT A SAVE!', `${state.clubs[gk.team].name} KEEPER DENIES IT!`, '#38bdf8', 1.1); },
  onTackle: (w) => { audio.playKick(0.28); crowd.spawnTurfDust(w.x, w.y); },
  onCorner: ({ team, x, y }) => {
    if (state.phase !== 'playing') return;
    resetReplayBuffer(state.replay);
    state.setPiece = createSetPiece('corner', team, x, y, state.players, state.ball);
    state.phase = 'setpiece'; state.activeThroughLane = null; input.resetActionQueues();
    audio.playWhistle('short'); crowd.showBanner('CORNER KICK!', `${state.clubs[team].name} DELIVERY`, '#38bdf8', 1.15);
  },
  onFoul: ({ team, x, y }) => {
    if (state.phase !== 'playing' || state.foulCooldown > 0) return false;
    resetReplayBuffer(state.replay);
    state.foulCooldown = 16; state.setPiece = createSetPiece('freekick', team, x, y, state.players, state.ball);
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
  const move = input.getMoveVector(), hasBall = state.ball.ownerId === human.id;
  state.passPreviewTarget = hasBall ? findBestPassTarget(human, state.players, move.x, move.y) : null;
  state.throughPreview = hasBall ? findBestThroughBallTarget(human, state.players, move.x, move.y) : null;
  applyPlayerMotion(human, move.x, move.y, input.isSprinting(), hasBall, dt, simCallbacks.onSprintDust);

  if (input.consumeThroughBall() && hasBall) {
    const pv = findBestThroughBallTarget(human, state.players, move.x, move.y);
    if (pv) { performThroughBall(human, pv, state.ball, state.stats, simCallbacks); state.activeHumanId = pv.teammate.id; }
  }
  if (input.consumePass()) {
    if (hasBall) {
      const t = findBestPassTarget(human, state.players, move.x, move.y);
      if (t) { performLeadPass(human, t, state.ball, state.stats, simCallbacks); state.activeHumanId = t.id; }
    } else if (human.tackleCooldown <= 0) {
      const dx = state.ball.x - human.x, dy = state.ball.y - human.y, d = Math.hypot(dx, dy) || 1;
      human.vx += (dx / d) * 148; human.vy += (dy / d) * 148; human.kickAnim = 0.2; human.tackleCooldown = 0.42; crowd.spawnTurfDust(human.x, human.y);
    }
  }
  const sp = input.consumeShotRelease();
  if (sp !== null && (hasBall || (state.ball.ownerId === null && Math.hypot(state.ball.x - human.x, state.ball.y - human.y) < human.radius + state.ball.radius + 18 && state.ball.z < 26))) {
    performShot(human, state.ball, move.x, move.y, sp, state.stats, simCallbacks);
  }
}

function finishGoalTransition() {
  resetReplayBuffer(state.replay);
  if (state.goldenGoal) finishMatch('Golden Goal winner in sudden death!');
  else if (state.score.red >= GOALS_TO_WIN || state.score.blue >= GOALS_TO_WIN) finishMatch(`First to ${GOALS_TO_WIN} goals reached in ${Math.round(MATCH_DURATION_SEC - state.clockRemaining)}s!`);
  else if (state.clockRemaining <= 0) handlePeriodEnd();
  else beginKickoff((state.lastGoalScorer?.team || crowd.celebrationTeam) === 'red' ? 'blue' : 'red');
}

function stepSimulation(dt) {
  input.update(dt);
  if (['paused', 'menu', 'bracket', 'teamselect', 'teamsheet', 'fulltime'].includes(state.phase)) { crowd.update(dt, state.ball, state.phase, state.weather); return; }
  if (state.phase === 'kickoff') {
    state.phaseTimer -= dt; crowd.update(dt, state.ball, state.phase, state.weather);
    if (state.phaseTimer <= 0) { state.phase = 'playing'; audio.playWhistle('short'); }
    return;
  }
  if (state.phase === 'penalty' && state.shootout) {
    updateShootout(state.shootout, dt, state.players, state.ball, input, crowd, audio, state.stats);
    crowd.update(dt, state.ball, state.phase, state.weather); audio.setCrowdExcitement(crowd.excitement);
    if (state.shootout.phase === 'done') {
      const s = state.shootout, wc = s.winner === 'red' ? state.clubs.red : state.clubs.blue;
      finishMatch(`${wc.name} wins the penalty shootout ${s.redScore}–${s.blueScore}!`, s.redScore, s.blueScore);
    }
    return;
  }
  if (state.phase === 'setpiece' && state.setPiece) {
    state.matchElapsed += dt; updateWeather(state.weather, dt, state.matchElapsed);
    const done = updateSetPiece(state.setPiece, dt, state.players, state.ball, input, state.stats, simCallbacks);
    recordReplayFrame(state.replay, dt, state.ball, state.players);
    crowd.update(dt, state.ball, state.phase, state.weather);
    if (done) { state.setPiece = null; state.phase = 'playing'; }
    return;
  }
  if (state.phase === 'replay') {
    const rep = updateReplay(state.replay, dt);
    crowd.update(dt, state.ball, 'goal', state.weather); audio.setCrowdExcitement(crowd.excitement);
    if (rep.done) finishGoalTransition();
    return;
  }
  if (state.phase === 'goal') {
    state.phaseTimer -= dt;
    updateBallPhysics(state.ball, dt, false, simCallbacks, state.weather);
    for (const p of state.players) { p.vx *= 0.92; p.vy *= 0.92; p.x += p.vx * dt; p.y += p.vy * dt; }
    if (state.phaseTimer > 0.78) recordReplayFrame(state.replay, dt, state.ball, state.players);
    crowd.update(dt, state.ball, state.phase, state.weather); audio.setCrowdExcitement(crowd.excitement);
    if (state.phaseTimer <= 0) {
      if (startReplay(state.replay, state.lastGoalScorer, 3.0)) { state.phase = 'replay'; crowd.banner = null; input.resetActionQueues(); }
      else finishGoalTransition();
    }
    return;
  }

  state.clockRemaining = Math.max(0, state.clockRemaining - dt);
  state.matchElapsed += dt;
  updateWeather(state.weather, dt, state.matchElapsed);
  if (state.foulCooldown > 0) state.foulCooldown = Math.max(0, state.foulCooldown - dt);
  if (state.activeThroughLane && (state.activeThroughLane.timer -= dt) <= 0) state.activeThroughLane = null;
  const owner = getPlayerById(state.players, state.ball.ownerId);
  if (owner) state.stats[owner.team].possessionTime += dt;

  updateHumanControl(dt);
  updateAIPlayers(state.players, state.ball, state.activeHumanId, dt, state.stats, simCallbacks, state.difficulty);
  resolvePlayerCollisionsAndBallControl(state.players, state.ball, state.stats, simCallbacks);
  if (state.phase !== 'playing') { crowd.update(dt, state.ball, state.phase, state.weather); return; }

  const scored = updateBallPhysics(state.ball, dt, true, simCallbacks, state.weather);
  recordReplayFrame(state.replay, dt, state.ball, state.players);
  if (scored) {
    state.score[scored] += 1;
    const sc = recordScorer(scored), club = state.clubs[scored];
    state.lastGoalScorer = { ...sc, clubName: club.name, badge: club.badge };
    state.phase = 'goal'; state.phaseTimer = 1.25; input.resetActionQueues();
    crowd.triggerGoal(scored, club.name, club.badge, `${state.goldenGoal ? 'GOLDEN GOAL' : 'GOAL'} — ${sc.name} (${sc.number})!`);
    audio.playGoalCheer();
  } else if (state.clockRemaining <= 0 && state.phase === 'playing') handlePeriodEnd();

  crowd.update(dt, state.ball, state.phase, state.weather); audio.setCrowdExcitement(crowd.excitement);
}

function handlePeriodEnd() {
  if (state.score.red === state.score.blue) { if (!state.goldenGoal) beginGoldenGoal(); else beginPenaltyShootout(state.mode === 'cup'); }
  else finishMatch('Full 2:00 Winter Cup match completed.');
}

document.querySelectorAll('.diff-btn[data-diff]').forEach((b) => b.addEventListener('click', () => setDifficulty(b.dataset.diff)));
document.querySelectorAll('.form-btn[data-form]').forEach((b) => b.addEventListener('click', () => setFormation(b.dataset.form)));
on('btn-start', startQuickMatch); on('btn-cup', openWinterCup); on('btn-penalties', startStandalonePenalties);
on('btn-team-select', () => showTeamSelectScreen('menu')); on('btn-team-sheet', () => showTeamSheetScreen(state.selectedClubId, 'menu'));
on('btn-select-quick', startQuickMatch); on('btn-select-cup', openWinterCup);
on('btn-select-sheet', () => showTeamSheetScreen(state.selectedClubId, 'teamselect'));
on('btn-select-back', () => {
  if (state.selectReturnPhase === 'bracket' && state.tournament) {
    if (state.tournament.playerClubId !== state.selectedClubId) state.tournament = createTournament(state.selectedClubId);
    showBracketScreen();
  } else returnToMenu();
});
on('btn-sheet-select', () => showTeamSelectScreen(state.sheetReturnPhase));
on('btn-sheet-play', () => state.sheetReturnPhase === 'bracket' && state.tournament ? showBracketScreen() : startQuickMatch());
on('btn-sheet-back', () => state.sheetReturnPhase === 'teamselect' ? showTeamSelectScreen(state.selectReturnPhase) : (state.sheetReturnPhase === 'bracket' && state.tournament ? showBracketScreen() : returnToMenu()));
on('btn-bracket-select', () => showTeamSelectScreen('bracket')); on('btn-bracket-sheet', () => showTeamSheetScreen(state.selectedClubId, 'bracket'));
on('btn-cup-play', () => { if (!state.tournament || state.tournament.championId) { openWinterCup(); return; } applyClubs(getClubById(state.tournament.playerClubId), getPlayerOpponentClub(state.tournament)); launchStandardMatch(); });
on('btn-cup-menu', returnToMenu); on('btn-resume', togglePause); on('btn-pause-menu', returnToMenu); on('btn-result-menu', returnToMenu);
const restartActive = () => state.mode === 'penalty' ? startStandalonePenalties() : launchStandardMatch();
on('btn-pause-restart', restartActive); on('btn-restart', restartActive);
on('btn-result-bracket', () => state.tournament ? showBracketScreen() : returnToMenu());
syncSelectionLabels();

let lastTime = performance.now(), accumulator = 0;
function frame(now) {
  accumulator += Math.min(0.05, (now - lastTime) / 1000); lastTime = now;
  while (accumulator >= FIXED_DT) { stepSimulation(FIXED_DT); accumulator -= FIXED_DT; }
  renderFrame(ctx, state, now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
