import type { ControlSide, GameTypeRules, MatchScoreState, SideScore } from './types';

function emptySide(): SideScore {
  return {
    points: 0,
    pointLabel: '0',
    games: 0,
    sets: 0,
    advantage: false,
  };
}

export function createInitialScore(_rules: GameTypeRules): MatchScoreState {
  return {
    sideA: emptySide(),
    sideB: emptySide(),
    advantageSide: null,
    deuce: false,
    finished: false,
    winner: null,
    setHistory: [],
  };
}

function labelFor(rules: GameTypeRules, points: number, advantage: boolean, deuce: boolean): string {
  if (rules.kind === 'tennis' || rules.kind === 'bitennis') {
    const seq = rules.pointSequence ?? [0, 15, 30, 40];
    if (advantage) return 'Ad';
    if (deuce && points >= seq.length - 1) return '40';
    return String(seq[Math.min(points, seq.length - 1)] ?? points);
  }
  return String(points);
}

function refreshLabels(state: MatchScoreState, rules: GameTypeRules): MatchScoreState {
  const deuce = state.deuce;
  return {
    ...state,
    sideA: {
      ...state.sideA,
      pointLabel: labelFor(rules, state.sideA.points, state.advantageSide === 'A', deuce),
      advantage: state.advantageSide === 'A',
    },
    sideB: {
      ...state.sideB,
      pointLabel: labelFor(rules, state.sideB.points, state.advantageSide === 'B', deuce),
      advantage: state.advantageSide === 'B',
    },
  };
}

function other(side: ControlSide): ControlSide {
  return side === 'A' ? 'B' : 'A';
}

function getSide(state: MatchScoreState, side: ControlSide): SideScore {
  return side === 'A' ? state.sideA : state.sideB;
}

function setSide(state: MatchScoreState, side: ControlSide, value: SideScore): MatchScoreState {
  return side === 'A' ? { ...state, sideA: value } : { ...state, sideB: value };
}

function winSet(state: MatchScoreState, winner: ControlSide, rules: GameTypeRules): MatchScoreState {
  const aGames = winner === 'A' ? state.sideA.games + (rules.kind === 'tennis' || rules.kind === 'bitennis' ? 0 : 0) : state.sideA.games;
  // For tennis, games already incremented before winSet for set; for volleyball points reset
  let next = { ...state };
  if (rules.kind === 'tennis' || rules.kind === 'bitennis') {
    // set decided by games — caller already set games; here we finalize set if enough games
  }

  const setScore = {
    a: rules.kind === 'volleyball' || rules.kind === 'simple' ? state.sideA.points : state.sideA.games,
    b: rules.kind === 'volleyball' || rules.kind === 'simple' ? state.sideB.points : state.sideB.games,
  };

  // Adjust: for tennis winSet is called when a player wins the game that closes the set
  if (rules.kind === 'tennis' || rules.kind === 'bitennis') {
    setScore.a = state.sideA.games;
    setScore.b = state.sideB.games;
  }

  next = {
    ...next,
    setHistory: [...next.setHistory, setScore],
    sideA: {
      ...next.sideA,
      points: 0,
      games: rules.kind === 'tennis' || rules.kind === 'bitennis' ? 0 : 0,
      sets: next.sideA.sets + (winner === 'A' ? 1 : 0),
      advantage: false,
    },
    sideB: {
      ...next.sideB,
      points: 0,
      games: 0,
      sets: next.sideB.sets + (winner === 'B' ? 1 : 0),
      advantage: false,
    },
    advantageSide: null,
    deuce: false,
  };

  const setsToWin = rules.setsToWin ?? 2;
  if (getSide(next, winner).sets >= setsToWin) {
    next = { ...next, finished: true, winner };
  }
  return refreshLabels(next, rules);
}

function winGameTennis(state: MatchScoreState, winner: ControlSide, rules: GameTypeRules): MatchScoreState {
  let next = setSide(state, winner, {
    ...getSide(state, winner),
    points: 0,
    games: getSide(state, winner).games + 1,
    advantage: false,
  });
  next = setSide(next, other(winner), {
    ...getSide(next, other(winner)),
    points: 0,
    advantage: false,
  });
  next = { ...next, advantageSide: null, deuce: false };

  const wGames = getSide(next, winner).games;
  const lGames = getSide(next, other(winner)).games;
  // Best of games in set: win by 2 after 6, or first to 6 with gap >= 2, or 7-5/7-6 simplified as >=6 and lead by 2, or 7 games
  if ((wGames >= 6 && wGames - lGames >= 2) || wGames === 7) {
    return winSet(next, winner, rules);
  }
  return refreshLabels(next, rules);
}

function applyTennisPlus(state: MatchScoreState, side: ControlSide, rules: GameTypeRules): MatchScoreState {
  const seq = rules.pointSequence ?? [0, 15, 30, 40];
  const useAdv = rules.useAdvantage !== false;
  const mine = getSide(state, side);
  const theirs = getSide(state, other(side));

  if (useAdv && mine.points >= seq.length - 1 && theirs.points >= seq.length - 1) {
    // deuce / advantage territory
    if (state.advantageSide === side) {
      return winGameTennis(state, side, rules);
    }
    if (state.advantageSide === other(side)) {
      return refreshLabels({ ...state, advantageSide: null, deuce: true }, rules);
    }
    return refreshLabels({ ...state, advantageSide: side, deuce: true }, rules);
  }

  if (mine.points >= seq.length - 1 && theirs.points < seq.length - 1) {
    return winGameTennis(state, side, rules);
  }

  const nextPoints = mine.points + 1;
  let next = setSide(state, side, { ...mine, points: nextPoints });
  const bothHigh =
    getSide(next, side).points >= seq.length - 1 && getSide(next, other(side)).points >= seq.length - 1;
  next = { ...next, deuce: bothHigh && useAdv, advantageSide: bothHigh ? null : next.advantageSide };
  return refreshLabels(next, rules);
}

function applyTennisMinus(state: MatchScoreState, side: ControlSide, rules: GameTypeRules): MatchScoreState {
  if (state.finished) return state;
  if (state.advantageSide === side) {
    return refreshLabels({ ...state, advantageSide: null, deuce: true }, rules);
  }
  if (state.advantageSide === other(side)) {
    // cannot subtract opponent advantage via this side; ignore
    return state;
  }
  const mine = getSide(state, side);
  if (mine.points <= 0) return state;
  const next = setSide(state, side, { ...mine, points: mine.points - 1 });
  const seq = rules.pointSequence ?? [0, 15, 30, 40];
  const bothHigh =
    getSide(next, 'A').points >= seq.length - 1 && getSide(next, 'B').points >= seq.length - 1;
  return refreshLabels({ ...next, deuce: bothHigh, advantageSide: null }, rules);
}

function applyVolleyballPlus(state: MatchScoreState, side: ControlSide, rules: GameTypeRules): MatchScoreState {
  const pointsToWin = rules.pointsToWin ?? 25;
  const winBy = rules.winBy ?? 2;
  const deciding = (rules.setsToWin ?? 3) * 2 - 1;
  const currentSetNumber = state.setHistory.length + 1;
  const target =
    currentSetNumber === deciding && rules.decidingSetPointsToWin
      ? rules.decidingSetPointsToWin
      : pointsToWin;

  let next = setSide(state, side, {
    ...getSide(state, side),
    points: getSide(state, side).points + 1,
  });
  next = refreshLabels(next, rules);

  const w = getSide(next, side).points;
  const l = getSide(next, other(side)).points;
  if (w >= target && w - l >= winBy) {
    return winSet(next, side, rules);
  }
  return next;
}

function applyVolleyballMinus(state: MatchScoreState, side: ControlSide, rules: GameTypeRules): MatchScoreState {
  if (state.finished) return state;
  const mine = getSide(state, side);
  if (mine.points <= 0) return state;
  return refreshLabels(setSide(state, side, { ...mine, points: mine.points - 1 }), rules);
}

function applySimplePlus(state: MatchScoreState, side: ControlSide, rules: GameTypeRules): MatchScoreState {
  const pointsToWin = rules.pointsToWin ?? 11;
  const winBy = rules.winBy ?? 1;
  let next = setSide(state, side, {
    ...getSide(state, side),
    points: getSide(state, side).points + 1,
  });
  next = refreshLabels(next, rules);
  const w = getSide(next, side).points;
  const l = getSide(next, other(side)).points;
  if (w >= pointsToWin && w - l >= winBy) {
    return { ...next, finished: true, winner: side };
  }
  return next;
}

function applySimpleMinus(state: MatchScoreState, side: ControlSide, rules: GameTypeRules): MatchScoreState {
  if (state.finished) return state;
  const mine = getSide(state, side);
  if (mine.points <= 0) return state;
  return refreshLabels(setSide(state, side, { ...mine, points: mine.points - 1 }), rules);
}

export function applyPlus(state: MatchScoreState, side: ControlSide, rules: GameTypeRules): MatchScoreState {
  if (state.finished) return state;
  switch (rules.kind) {
    case 'tennis':
    case 'bitennis':
      return applyTennisPlus(state, side, rules);
    case 'volleyball':
      return applyVolleyballPlus(state, side, rules);
    case 'simple':
    default:
      return applySimplePlus(state, side, rules);
  }
}

export function applyMinus(state: MatchScoreState, side: ControlSide, rules: GameTypeRules): MatchScoreState {
  switch (rules.kind) {
    case 'tennis':
    case 'bitennis':
      return applyTennisMinus(state, side, rules);
    case 'volleyball':
      return applyVolleyballMinus(state, side, rules);
    case 'simple':
    default:
      return applySimpleMinus(state, side, rules);
  }
}

export function resetScore(rules: GameTypeRules): MatchScoreState {
  return createInitialScore(rules);
}

export const PRESET_GAME_TYPES: Array<{ name: string; slug: string; rules: GameTypeRules }> = [
  {
    name: 'Tênis',
    slug: 'tennis',
    rules: {
      kind: 'tennis',
      pointSequence: [0, 15, 30, 40],
      useAdvantage: true,
      maxSets: 3,
      setsToWin: 2,
    },
  },
  {
    name: 'Bitênis',
    slug: 'bitennis',
    rules: {
      kind: 'bitennis',
      pointSequence: [0, 15, 30, 40],
      useAdvantage: true,
      maxSets: 3,
      setsToWin: 2,
    },
  },
  {
    name: 'Vôlei',
    slug: 'volleyball',
    rules: {
      kind: 'volleyball',
      pointsToWin: 25,
      winBy: 2,
      maxSets: 5,
      setsToWin: 3,
      decidingSetPointsToWin: 15,
    },
  },
  {
    name: 'Pontuação simples',
    slug: 'simple',
    rules: {
      kind: 'simple',
      pointsToWin: 21,
      winBy: 1,
      setsToWin: 1,
    },
  },
];
