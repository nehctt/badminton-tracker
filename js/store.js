const KEY = 'badminton-tracker:v1';

const upgrade = (s) => {
  if (s.rounds) {
    s.matches = s.rounds.flatMap((r) => r.matches);
    delete s.rounds;
  }
  s.queue ||= [];
  return s;
};

export function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(d?.sessions)) return { ...d, sessions: d.sessions.map(upgrade) };
  } catch {}
  return { sessions: [] };
}

export const save = (db) => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };

export function roster(db) {
  const cnt = {};
  for (const s of db.sessions) for (const p of s.players) cnt[p] = (cnt[p] || 0) + 1;
  return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
}

export const exportJSON = (db) => JSON.stringify({ app: 'badminton-tracker', version: 2, sessions: db.sessions }, null, 2);

export function importJSON(text, db) {
  const d = JSON.parse(text);
  if (!Array.isArray(d?.sessions)) throw new Error('格式不正確');
  const have = new Set(db.sessions.map((s) => s.id));
  const add = d.sessions.filter((s) => s?.id && Array.isArray(s.players) && (s.matches || s.rounds) && !have.has(s.id)).map(upgrade);
  db.sessions.push(...add);
  return add.length;
}
