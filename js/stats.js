const pairKey = (a, b) => (a < b ? `${a}\u0001${b}` : `${b}\u0001${a}`);
const int = Number.isInteger;

export function isComplete(m) {
  const names = [...m.teamA, ...m.teamB];
  return int(m.scoreA) && int(m.scoreB) && m.scoreA >= 0 && m.scoreB >= 0 && m.scoreA !== m.scoreB && names.every(Boolean) && new Set(names).size === 4;
}

export const hasDuplicate = (m) => {
  const names = [...m.teamA, ...m.teamB].filter(Boolean);
  return new Set(names).size !== names.length;
};

export const validPoints = (m) =>
  Array.isArray(m.points) && int(m.scoreA) && int(m.scoreB) && m.points.length === m.scoreA + m.scoreB && m.points.filter((x) => x === 'A').length === m.scoreA;

export function analyzePoints(points) {
  let a = 0, b = 0, run = 0, side = null;
  const r = { leadA: 0, leadB: 0, maxRunA: 0, maxRunB: 0, ended: { A: 0, B: 0 } };
  for (const p of points) {
    if (p === side) run++;
    else { if (side && run >= 4) r.ended[p]++; side = p; run = 1; }
    if (p === 'A') { a++; r.maxRunA = Math.max(r.maxRunA, run); } else { b++; r.maxRunB = Math.max(r.maxRunB, run); }
    r.leadA = Math.max(r.leadA, a - b);
    r.leadB = Math.max(r.leadB, b - a);
  }
  return r;
}

const blank = (name) => ({
  name, games: 0, wins: 0, losses: 0, pf: 0, pa: 0, curWin: 0, curLose: 0, maxWin: 0, maxLose: 0, enders: 0, rests: 0,
  closeGames: 0, closeWins: 0, closeLosses: 0, results: [], margins: [], partners: new Set(),
  maxPtRun: 0, maxPtLose: 0, stopRuns: 0, bestComeback: 0, blownLead: 0, wireWins: 0,
});

export function computeStats(session) {
  const players = Object.fromEntries(session.players.map((p) => [p, blank(p)]));
  const get = (p) => (players[p] ||= blank(p));
  const pairs = {};
  const matches = [];

  for (const m of session.matches.filter(isComplete)) {
    const aWin = m.scoreA > m.scoreB;
    const [winners, losers] = aWin ? [m.teamA, m.teamB] : [m.teamB, m.teamA];
    const [wScore, lScore] = aWin ? [m.scoreA, m.scoreB] : [m.scoreB, m.scoreA];
    const margin = wScore - lScore;

    for (const l of losers) if (get(l).curWin >= 2) for (const w of winners) get(w).enders++;

    const record = (name, won, pf, pa) => {
      const p = get(name);
      p.games++; p.pf += pf; p.pa += pa;
      p.results.push(won ? 'W' : 'L');
      p.margins.push(won ? margin : -margin);
      if (won) { p.wins++; p.curLose = 0; p.maxWin = Math.max(p.maxWin, ++p.curWin); }
      else { p.losses++; p.curWin = 0; p.maxLose = Math.max(p.maxLose, ++p.curLose); }
      if (margin <= 2) { p.closeGames++; won ? p.closeWins++ : p.closeLosses++; }
    };
    winners.forEach((n) => record(n, true, wScore, lScore));
    losers.forEach((n) => record(n, false, lScore, wScore));

    if (validPoints(m)) {
      const an = analyzePoints(m.points);
      for (const [side, team] of [['A', m.teamA], ['B', m.teamB]]) {
        const won = (side === 'A') === aWin;
        const mine = side === 'A' ? an.leadA : an.leadB;
        const theirs = side === 'A' ? an.leadB : an.leadA;
        for (const n of team) {
          const p = get(n);
          p.maxPtRun = Math.max(p.maxPtRun, side === 'A' ? an.maxRunA : an.maxRunB);
          p.maxPtLose = Math.max(p.maxPtLose, side === 'A' ? an.maxRunB : an.maxRunA);
          p.stopRuns += an.ended[side];
          if (won) { p.bestComeback = Math.max(p.bestComeback, theirs); if (theirs <= 0) p.wireWins++; }
          else p.blownLead = Math.max(p.blownLead, mine);
        }
      }
    }

    const on = new Set([...m.teamA, ...m.teamB]);
    for (const p of Object.values(players)) if (!on.has(p.name)) p.rests++;

    for (const [team, won, pf, pa] of [[winners, true, wScore, lScore], [losers, false, lScore, wScore]]) {
      const pr = (pairs[pairKey(...team)] ||= { names: [...team], games: 0, wins: 0, losses: 0 });
      pr.games++;
      won ? pr.wins++ : pr.losses++;
      get(team[0]).partners.add(team[1]);
      get(team[1]).partners.add(team[0]);
    }
    matches.push({ teamA: m.teamA, teamB: m.teamB, scoreA: m.scoreA, scoreB: m.scoreB, winners, losers, wScore, lScore, margin, total: wScore + lScore });
  }

  const rate = (a, b) => (b ? a / b : 0);
  return {
    players: Object.values(players).map((p) => ({ ...p, winRate: rate(p.wins, p.games), diff: p.pf - p.pa, avgPf: rate(p.pf, p.games), avgPa: rate(p.pa, p.games) })),
    pairs: Object.values(pairs).map((p) => ({ ...p, winRate: rate(p.wins, p.games) })),
    matches,
  };
}

export function groupEvents(s) {
  const ids = new Set(s.matches.map((m) => m.id));
  const last = s.matches[s.matches.length - 1]?.id;
  const head = [];
  const by = {};
  for (const e of s.events || []) {
    if (e.afterMatchId === null || !last) head.push(e);
    else (by[ids.has(e.afterMatchId) ? e.afterMatchId : last] ||= []).push(e);
  }
  return { head, by };
}

export function orderEvents(s) {
  const { head, by } = groupEvents(s);
  return [...head, ...s.matches.flatMap((m) => by[m.id] || [])];
}

export const defaultAfterId = (s) => {
  const done = s.matches.filter(isComplete);
  return done.length ? done[done.length - 1].id : null;
};
