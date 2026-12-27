import { computeStats } from './stats.js';

const f1 = (n) => n.toFixed(1);
const pct = (n) => Math.round(n * 100) + '%';
const pair = (x) => x.names.join(' ＆ ');

const best = (list, keys) => {
  const cmp = (a, b) => { for (const k of keys) { const d = k(a) - k(b); if (Math.abs(d) > 1e-9) return d; } return 0; };
  const top = list.reduce((m, x) => (!m || cmp(x, m) > 0 ? x : m), null);
  return top ? list.filter((x) => cmp(x, top) === 0) : [];
};
const players = (list, note) => list.map((p) => ({ label: p.name, note: note(p) }));
const top = (ok, key, note) => ({ act }) => players(best(act.filter(ok), [].concat(key)), note);
const spread = (ok, key, note) => ({ act }) => {
  const list = act.filter(ok);
  const w = best(list, [key]);
  return players(w.length === list.length && list.length > 2 ? [] : w, note);
};
const pairs = (ok, keys, note) => ({ st }) => best(st.pairs.filter(ok), keys).map((x) => ({ label: pair(x), note: note(x) }));
const matches = (ok, key, label, note) => ({ st }) => best(st.matches.filter(ok), [key]).map((m) => ({ label: label(m), note: note(m) }));

const halves = (p) => {
  const mid = p.results.length >> 1;
  const rate = (a) => (a.length ? a.filter((x) => x === 'W').length / a.length : 0);
  return [rate(p.results.slice(0, mid)), rate(p.results.slice(mid))];
};
const delta = (p) => { const [a, b] = halves(p); return b - a; };
const half = (p) => `${pct(halves(p)[0])} → ${pct(halves(p)[1])}`;
const swing = (p) => Math.max(...p.margins) - Math.min(...p.margins);
const sd = (p) => {
  const mean = p.margins.reduce((a, b) => a + b, 0) / p.margins.length;
  return Math.sqrt(p.margins.reduce((a, b) => a + (b - mean) ** 2, 0) / p.margins.length);
};
const edge = (index) => ({ st }) => {
  const m = st.matches[index < 0 ? st.matches.length + index : index];
  return st.matches.length >= 3 ? [{ label: m.winners.join(' ＆ '), note: `${m.wScore}:${m.lScore} ${index ? '收下壓軸戰' : '拿下開幕戰'}` }] : [];
};

export const TITLES = [
  ['mvp', '🏆', 'MVP', top((p) => p.wins > 0, [(p) => p.wins, (p) => p.winRate, (p) => p.diff], (p) => `${p.wins} 勝`)],
  ['perfect', '👑', '完美無缺', ({ act }) => players(act.filter((p) => p.games >= 3 && !p.losses), (p) => `${p.games} 戰全勝`)],
  ['bestPair', '🤝', '最佳拍檔', pairs((x) => x.wins >= 2, [(x) => x.wins, (x) => x.winRate], (x) => `一起贏 ${x.wins} 場`)],
  ['streak', '🔥', '連勝王', top((p) => p.maxWin >= 2, (p) => p.maxWin, (p) => `${p.maxWin} 連勝`)],
  ['ender', '⚔️', '連勝終結者', top((p) => p.enders > 0, (p) => p.enders, (p) => `終結 ${p.enders} 次連勝`)],
  ['loseStreak', '🪫', '連敗王', top((p) => p.maxLose >= 2, (p) => p.maxLose, (p) => `${p.maxLose} 連敗`)],
  ['mostLoss', '🥀', '苦主', top((p) => p.losses >= 2, [(p) => p.losses, (p) => -p.winRate], (p) => `${p.losses} 敗`)],
  ['winless', '🐢', '今天不是我的日子', ({ act }) => players(act.filter((p) => p.games >= 3 && !p.wins), (p) => `${p.games} 戰 0 勝`)],
  ['worstPair', '💀', '難兄難弟', pairs((x) => x.losses >= 2, [(x) => x.losses, (x) => -x.winRate], (x) => `一起輸 ${x.losses} 場`)],
  ['firepower', '💥', '火力王', top((p) => p.games >= 2, (p) => p.avgPf, (p) => `場均 ${f1(p.avgPf)} 分`)],
  ['wall', '🧱', '鐵壁', top((p) => p.games >= 2, (p) => -p.avgPa, (p) => `場均失 ${f1(p.avgPa)} 分`)],
  ['diffKing', '📈', '淨勝分王', top((p) => p.diff > 0, (p) => p.diff, (p) => `淨勝 ${p.diff} 分`)],
  ['diffDebt', '💸', '分差負債王', top((p) => p.diff < 0, (p) => -p.diff, (p) => `負 ${-p.diff} 分`)],
  ['heart', '😰', '心臟最大顆', top((p) => p.closeGames >= 2, (p) => p.closeGames, (p) => `${p.closeGames} 場膠著戰`)],
  ['clutch', '🧊', '關鍵先生', top((p) => p.closeWins > 0, (p) => p.closeWins, (p) => `險勝 ${p.closeWins} 場`)],
  ['almost', '😭', '與勝利擦身而過', top((p) => p.closeLosses > 0, (p) => p.closeLosses, (p) => `惜敗 ${p.closeLosses} 場`)],
  ['massacre', '🔪', '大屠殺', matches((m) => m.margin >= 8, (m) => m.margin, (m) => m.winners.join(' ＆ '), (m) => `${m.wScore}:${m.lScore} 擊敗 ${m.losers.join(' ＆ ')}`)],
  ['massacred', '🫠', '被屠殺', matches((m) => m.margin >= 8, (m) => m.margin, (m) => m.losers.join(' ＆ '), (m) => `${m.lScore}:${m.wScore} 慘敗`)],
  ['marathon', '⏱️', '馬拉松選手', matches((m) => m.total >= 40, (m) => m.total, (m) => `${m.teamA.join('＆')} vs ${m.teamB.join('＆')}`, (m) => `${m.scoreA}:${m.scoreB},共 ${m.total} 分`)],
  ['worker', '🏃', '勞模', spread(() => true, (p) => p.games, (p) => `${p.games} 場`)],
  ['bench', '🪑', '板凳之王', spread((p) => p.rests > 0, (p) => p.rests, (p) => `休息 ${p.rests} 場`)],
  ['social', '🦋', '社交蝴蝶', spread((p) => p.partners.size >= 3, (p) => p.partners.size, (p) => `搭過 ${p.partners.size} 位`)],
  ['lateBloomer', '🌅', '大器晚成', top((p) => p.games >= 4 && delta(p) >= 0.34, delta, half)],
  ['fade', '🐍', '虎頭蛇尾', top((p) => p.games >= 4 && delta(p) <= -0.34, (p) => -delta(p), half)],
  ['zen', '☯️', '佛系選手', ({ act }) => players(act.filter((p) => p.games >= 4 && p.wins * 2 === p.games), (p) => `${p.wins} 勝 ${p.losses} 敗`)],
  ['eventKing', '🎪', '搞笑擔當', ({ session, st }) => {
    const cnt = {};
    for (const e of session.events || []) for (const n of e.players || []) cnt[n] = (cnt[n] || 0) + 1;
    const w = best(Object.entries(cnt).map(([name, n]) => ({ name, n })), [(x) => x.n]);
    return w.length === st.players.length && w.length > 2 ? [] : w.map((x) => ({ label: x.name, note: `${x.n} 則事件` }));
  }],
  ['rollercoaster', '🎢', '過山車', top((p) => p.games >= 3 && p.wins && p.losses, swing, (p) => `最大贏 ${Math.max(...p.margins)} 分 / 最大輸 ${-Math.min(...p.margins)} 分`)],
  ['steady', '🗿', '穩如泰山', spread((p) => p.games >= 3, (p) => -sd(p), (p) => `分差波動 ${f1(sd(p))}`)],
  ['opener', '🎊', '開門紅', edge(0)],
  ['closer', '🎬', '壓軸王', edge(-1)],
  ['wave', '🌊', '一波流', top((p) => p.maxPtRun >= 5, (p) => p.maxPtRun, (p) => `連續得 ${p.maxPtRun} 分`)],
  ['blackhole', '🕳️', '連失黑洞', top((p) => p.maxPtLose >= 5, (p) => p.maxPtLose, (p) => `連續失 ${p.maxPtLose} 分`)],
  ['stopper', '🩹', '止血大師', top((p) => p.stopRuns >= 1, (p) => p.stopRuns, (p) => `止血 ${p.stopRuns} 次`)],
  ['comeback', '🔁', '逆轉王', top((p) => p.bestComeback >= 5, (p) => p.bestComeback, (p) => `落後 ${p.bestComeback} 分後逆轉`)],
  ['collapse', '📉', '大崩盤', top((p) => p.blownLead >= 5, (p) => p.blownLead, (p) => `領先 ${p.blownLead} 分卻輸了`)],
  ['wire', '🏁', '全程領先', top((p) => p.wireWins >= 2, (p) => p.wireWins, (p) => `${p.wireWins} 場從頭贏到尾`)],
].map(([id, icon, name, calc]) => ({ id, icon, name, calc }));

export function computeTitles(session) {
  const st = computeStats(session);
  const act = st.players.filter((p) => p.games > 0);
  return act.length ? TITLES.map((t) => ({ ...t, items: t.calc({ session, st, act }) })).filter((t) => t.items.length) : [];
}
