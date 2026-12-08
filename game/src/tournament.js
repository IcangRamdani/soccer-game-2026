// Winter Cup 8-team knockout tournament bracket, club identities, and round progression.

const c = (id, name, short, jersey, jerseySecondary, jerseyShade, trim, pattern, gkJersey, gkShade, gkTrim, badge, skill) => ({
  id, name, short, jersey, jerseySecondary, jerseyShade, trim, pattern, gkJersey, gkShade, gkTrim, badge, skill,
});

export const CLUBS = Object.freeze([
  c('redcrest', 'REDCREST FC', 'RCR', '#dc2626', '#f8fafc', '#991b1b', '#fde047', 'stripes', '#84cc16', '#4d7c0f', '#14532d', '#ef4444', 0.84),
  c('glacier', 'GLACIER UTD', 'GLA', '#2563eb', '#38bdf8', '#1e3a8a', '#e0f2fe', 'solid', '#f59e0b', '#b45309', '#451a03', '#3b82f6', 0.78),
  c('northwind', 'NORTHWIND FC', 'NWA', '#059669', '#ecfdf5', '#065f46', '#a7f3d0', 'hoops', '#f97316', '#c2410c', '#431407', '#10b981', 0.80),
  c('silverpeak', 'SILVERPEAK', 'SVP', '#4f46e5', '#facc15', '#312e81', '#fef08a', 'sash', '#06b6d4', '#0e7490', '#164e63', '#6366f1', 0.83),
  c('fjordline', 'FJORDLINE SC', 'FJR', '#0d9488', '#f1f5f9', '#115e59', '#99f6e4', 'stripes', '#f43f5e', '#be123c', '#4c0519', '#14b8a6', 0.76),
  c('coppermill', 'COPPERMILL', 'CPM', '#ea580c', '#1e293b', '#9a3412', '#fed7aa', 'halves', '#38bdf8', '#0369a1', '#0c4a6e', '#f97316', 0.79),
  c('timberfall', 'TIMBERFALL', 'TFW', '#7c3aed', '#e9d5ff', '#4c1d95', '#ddd6fe', 'solid', '#eab308', '#a16207', '#422006', '#8b5cf6', 0.77),
  c('highland', 'HIGHLAND FC', 'HGH', '#ca8a04', '#1e293b', '#854d0e', '#fef9c3', 'stripes', '#14b8a6', '#0f766e', '#134e4a', '#eab308', 0.82),
]);

export const getClubById = (id) => CLUBS.find((cl) => cl.id === id) || CLUBS[0];
const makeFixture = (id, homeId, awayId) => ({ id, homeId, awayId, homeScore: null, awayScore: null, penHome: null, penAway: null, winnerId: null, played: false });

export function createTournament(playerClubId = 'redcrest') {
  const o = CLUBS.filter((cl) => cl.id !== playerClubId).map((cl) => cl.id);
  return {
    playerClubId, roundIndex: 0, roundNames: ['QUARTER-FINALS', 'SEMI-FINALS', 'WINTER CUP FINAL'],
    rounds: [
      [makeFixture('QF1', playerClubId, o[0]), makeFixture('QF2', o[1], o[2]), makeFixture('QF3', o[3], o[4]), makeFixture('QF4', o[5], o[6])],
      [makeFixture('SF1', null, null), makeFixture('SF2', null, null)],
      [makeFixture('FIN', null, null)],
    ],
    championId: null, playerEliminated: false, seed: 205223,
  };
}

const nextRand = (t) => ((t.seed = (t.seed * 16807) % 2147483647) - 1) / 2147483646;

export function getPlayerCurrentMatch(t) {
  if (!t || t.playerEliminated || t.roundIndex >= 3) return null;
  return t.rounds[t.roundIndex].find((m) => !m.played && (m.homeId === t.playerClubId || m.awayId === t.playerClubId)) || null;
}

export function getPlayerOpponentClub(t) {
  const m = getPlayerCurrentMatch(t);
  return m ? getClubById(m.homeId === t.playerClubId ? m.awayId : m.homeId) : CLUBS[1];
}

function advanceRound(t, rIdx) {
  const cur = t.rounds[rIdx];
  for (const fx of cur) if (!fx.played && fx.homeId && fx.awayId) simulateFixture(t, fx);
  if (rIdx < 2) {
    const nxt = t.rounds[rIdx + 1];
    for (let i = 0; i < nxt.length; i++) { nxt[i].homeId = cur[i * 2].winnerId; nxt[i].awayId = cur[i * 2 + 1].winnerId; }
  } else t.championId = cur[0].winnerId;
}

export function recordPlayerMatchResult(t, pGoals, oGoals, penP = null, penO = null) {
  const m = getPlayerCurrentMatch(t);
  if (!m) return;
  const isH = m.homeId === t.playerClubId;
  Object.assign(m, { homeScore: isH ? pGoals : oGoals, awayScore: isH ? oGoals : pGoals, penHome: isH ? penP : penO, penAway: isH ? penO : penP, played: true });
  const won = pGoals > oGoals || (pGoals === oGoals && penP !== null && penO !== null && penP > penO);
  m.winnerId = won ? t.playerClubId : (isH ? m.awayId : m.homeId);
  advanceRound(t, t.roundIndex);
  if (!won) { t.playerEliminated = true; while (t.roundIndex < 2) advanceRound(t, ++t.roundIndex); t.roundIndex = 3; }
  else t.roundIndex += 1;
}

function simulateFixture(t, fx) {
  const bias = (getClubById(fx.homeId).skill - getClubById(fx.awayId).skill) * 1.4;
  let hs = Math.min(3, Math.floor((nextRand(t) + Math.max(0, bias)) * 3.3));
  let as = Math.min(3, Math.floor((nextRand(t) + Math.max(0, -bias)) * 3.3));
  if (hs === 3 && as === 3) as = 2;
  fx.homeScore = hs; fx.awayScore = as; fx.played = true;
  if (hs !== as) fx.winnerId = hs > as ? fx.homeId : fx.awayId;
  else { const hp = nextRand(t) + bias * 0.4 >= 0.5; fx.penHome = hp ? 4 : 3; fx.penAway = hp ? 3 : 4; fx.winnerId = hp ? fx.homeId : fx.awayId; }
}

export const getRoundBannerLabel = (t) => !t ? 'FRIENDLY' : (['CUP QF', 'CUP SEMI', 'CUP FINAL'][t.roundIndex] || 'WINTER CUP');
