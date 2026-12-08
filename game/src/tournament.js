// Winter Cup 8-team knockout tournament bracket, club identities, and round progression.

export const CLUBS = Object.freeze([
  {
    id: 'redcrest',
    name: 'REDCREST FC',
    short: 'RCR',
    jersey: '#dc2626',
    jerseySecondary: '#f8fafc',
    jerseyShade: '#991b1b',
    trim: '#fde047',
    pattern: 'stripes',
    gkJersey: '#84cc16',
    gkShade: '#4d7c0f',
    gkTrim: '#14532d',
    badge: '#ef4444',
    skill: 0.84,
  },
  {
    id: 'glacier',
    name: 'GLACIER UTD',
    short: 'GLA',
    jersey: '#2563eb',
    jerseySecondary: '#38bdf8',
    jerseyShade: '#1e3a8a',
    trim: '#e0f2fe',
    pattern: 'solid',
    gkJersey: '#f59e0b',
    gkShade: '#b45309',
    gkTrim: '#451a03',
    badge: '#3b82f6',
    skill: 0.78,
  },
  {
    id: 'northwind',
    name: 'NORTHWIND FC',
    short: 'NWA',
    jersey: '#059669',
    jerseySecondary: '#ecfdf5',
    jerseyShade: '#065f46',
    trim: '#a7f3d0',
    pattern: 'hoops',
    gkJersey: '#f97316',
    gkShade: '#c2410c',
    gkTrim: '#431407',
    badge: '#10b981',
    skill: 0.80,
  },
  {
    id: 'silverpeak',
    name: 'SILVERPEAK',
    short: 'SVP',
    jersey: '#4f46e5',
    jerseySecondary: '#facc15',
    jerseyShade: '#312e81',
    trim: '#fef08a',
    pattern: 'sash',
    gkJersey: '#06b6d4',
    gkShade: '#0e7490',
    gkTrim: '#164e63',
    badge: '#6366f1',
    skill: 0.83,
  },
  {
    id: 'fjordline',
    name: 'FJORDLINE SC',
    short: 'FJR',
    jersey: '#0d9488',
    jerseySecondary: '#f1f5f9',
    jerseyShade: '#115e59',
    trim: '#99f6e4',
    pattern: 'stripes',
    gkJersey: '#f43f5e',
    gkShade: '#be123c',
    gkTrim: '#4c0519',
    badge: '#14b8a6',
    skill: 0.76,
  },
  {
    id: 'coppermill',
    name: 'COPPERMILL',
    short: 'CPM',
    jersey: '#ea580c',
    jerseySecondary: '#1e293b',
    jerseyShade: '#9a3412',
    trim: '#fed7aa',
    pattern: 'halves',
    gkJersey: '#38bdf8',
    gkShade: '#0369a1',
    gkTrim: '#0c4a6e',
    badge: '#f97316',
    skill: 0.79,
  },
  {
    id: 'timberfall',
    name: 'TIMBERFALL',
    short: 'TFW',
    jersey: '#7c3aed',
    jerseySecondary: '#e9d5ff',
    jerseyShade: '#4c1d95',
    trim: '#ddd6fe',
    pattern: 'solid',
    gkJersey: '#eab308',
    gkShade: '#a16207',
    gkTrim: '#422006',
    badge: '#8b5cf6',
    skill: 0.77,
  },
  {
    id: 'highland',
    name: 'HIGHLAND FC',
    short: 'HGH',
    jersey: '#ca8a04',
    jerseySecondary: '#1e293b',
    jerseyShade: '#854d0e',
    trim: '#fef9c3',
    pattern: 'stripes',
    gkJersey: '#14b8a6',
    gkShade: '#0f766e',
    gkTrim: '#134e4a',
    badge: '#eab308',
    skill: 0.82,
  },
]);

export function getClubById(id) {
  return CLUBS.find((c) => c.id === id) || CLUBS[0];
}

export function createTournament(playerClubId = 'redcrest') {
  const others = CLUBS.filter((c) => c.id !== playerClubId).map((c) => c.id);
  return {
    playerClubId,
    roundIndex: 0, // 0 = QF, 1 = SF, 2 = Final, 3 = Complete
    roundNames: ['QUARTER-FINALS', 'SEMI-FINALS', 'WINTER CUP FINAL'],
    rounds: [
      [
        makeFixture('QF1', playerClubId, others[0]),
        makeFixture('QF2', others[1], others[2]),
        makeFixture('QF3', others[3], others[4]),
        makeFixture('QF4', others[5], others[6]),
      ],
      [
        makeFixture('SF1', null, null),
        makeFixture('SF2', null, null),
      ],
      [
        makeFixture('FIN', null, null),
      ],
    ],
    championId: null,
    playerEliminated: false,
    seed: 202612,
  };
}

function makeFixture(id, homeId, awayId) {
  return {
    id,
    homeId,
    awayId,
    homeScore: null,
    awayScore: null,
    penHome: null,
    penAway: null,
    winnerId: null,
    played: false,
  };
}

function nextRand(tourney) {
  tourney.seed = (tourney.seed * 16807) % 2147483647;
  return (tourney.seed - 1) / 2147483646;
}

export function getPlayerCurrentMatch(tourney) {
  if (!tourney || tourney.playerEliminated || tourney.roundIndex >= 3) return null;
  const round = tourney.rounds[tourney.roundIndex];
  return round.find(
    (m) => !m.played && (m.homeId === tourney.playerClubId || m.awayId === tourney.playerClubId)
  ) || null;
}

export function getPlayerOpponentClub(tourney) {
  const match = getPlayerCurrentMatch(tourney);
  if (!match) return CLUBS[1];
  const oppId = match.homeId === tourney.playerClubId ? match.awayId : match.homeId;
  return getClubById(oppId);
}

export function recordPlayerMatchResult(tourney, playerGoals, oppGoals, penPlayer = null, penOpp = null) {
  const match = getPlayerCurrentMatch(tourney);
  if (!match) return;

  const playerIsHome = match.homeId === tourney.playerClubId;
  match.homeScore = playerIsHome ? playerGoals : oppGoals;
  match.awayScore = playerIsHome ? oppGoals : playerGoals;
  match.penHome = playerIsHome ? penPlayer : penOpp;
  match.penAway = playerIsHome ? penOpp : penPlayer;
  match.played = true;

  const playerWon =
    playerGoals > oppGoals ||
    (playerGoals === oppGoals && penPlayer !== null && penOpp !== null && penPlayer > penOpp);

  match.winnerId = playerWon
    ? tourney.playerClubId
    : (playerIsHome ? match.awayId : match.homeId);

  // Simulate remaining unplayed fixtures in the current round
  const currentRound = tourney.rounds[tourney.roundIndex];
  for (const fx of currentRound) {
    if (!fx.played && fx.homeId && fx.awayId) {
      simulateFixture(tourney, fx);
    }
  }

  // Feed winners into the next round
  if (tourney.roundIndex < 2) {
    const nextRound = tourney.rounds[tourney.roundIndex + 1];
    for (let i = 0; i < nextRound.length; i++) {
      nextRound[i].homeId = currentRound[i * 2].winnerId;
      nextRound[i].awayId = currentRound[i * 2 + 1].winnerId;
    }
  } else {
    tourney.championId = currentRound[0].winnerId;
  }

  if (!playerWon) {
    tourney.playerEliminated = true;
    // Finish simulating remaining rounds so bracket shows full cup story
    while (tourney.roundIndex < 2) {
      tourney.roundIndex += 1;
      const r = tourney.rounds[tourney.roundIndex];
      for (const fx of r) {
        if (!fx.played && fx.homeId && fx.awayId) {
          simulateFixture(tourney, fx);
        }
      }
      if (tourney.roundIndex < 2) {
        const nr = tourney.rounds[tourney.roundIndex + 1];
        for (let i = 0; i < nr.length; i++) {
          nr[i].homeId = r[i * 2].winnerId;
          nr[i].awayId = r[i * 2 + 1].winnerId;
        }
      } else {
        tourney.championId = r[0].winnerId;
      }
    }
    tourney.roundIndex = 3;
  } else {
    tourney.roundIndex += 1;
  }
}

function simulateFixture(tourney, fx) {
  const home = getClubById(fx.homeId);
  const away = getClubById(fx.awayId);
  const bias = (home.skill - away.skill) * 1.4;
  const r1 = nextRand(tourney);
  const r2 = nextRand(tourney);

  let hs = Math.min(3, Math.floor((r1 + Math.max(0, bias)) * 3.3));
  let as = Math.min(3, Math.floor((r2 + Math.max(0, -bias)) * 3.3));
  if (hs === 3 && as === 3) as = 2;

  fx.homeScore = hs;
  fx.awayScore = as;
  fx.played = true;

  if (hs !== as) {
    fx.winnerId = hs > as ? fx.homeId : fx.awayId;
  } else {
    // Penalty shootout tie-breaker
    const homeWinsPen = nextRand(tourney) + bias * 0.4 >= 0.5;
    fx.penHome = homeWinsPen ? 4 : 3;
    fx.penAway = homeWinsPen ? 3 : 4;
    fx.winnerId = homeWinsPen ? fx.homeId : fx.awayId;
  }
}

export function getRoundBannerLabel(tourney) {
  if (!tourney) return 'FRIENDLY';
  if (tourney.roundIndex === 0) return 'CUP QF';
  if (tourney.roundIndex === 1) return 'CUP SEMI';
  if (tourney.roundIndex === 2) return 'CUP FINAL';
  return 'WINTER CUP';
}
