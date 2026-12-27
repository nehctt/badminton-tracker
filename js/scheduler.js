import { uid } from './util.js';
import SCHEDULES from './schedules.js';

const shuffle = (a) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const roundSize = (n) => (SCHEDULES[n] ? SCHEDULES[n][0].split(' ').length : 0);

const makeQueue = (players) => {
  const p = shuffle(players);
  return shuffle(SCHEDULES[players.length]).flatMap((round) =>
    shuffle(round.split(' ')).map(([a, b, c, d]) => ({ id: uid(), teamA: [p[a], p[b]], teamB: [p[c], p[d]], scoreA: null, scoreB: null })));
};

export function deal(s, count = 1) {
  if (!SCHEDULES[s.players.length]) return false;
  while (count-- > 0) {
    if (!s.queue.length) s.queue = makeQueue(s.players);
    s.matches.push(s.queue.shift());
  }
  return true;
}

export const resting = (players, m) => players.filter((p) => ![...m.teamA, ...m.teamB].includes(p));
