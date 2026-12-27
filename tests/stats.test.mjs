import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStats, isComplete, groupEvents, orderEvents, defaultAfterId, analyzePoints, validPoints } from '../js/stats.js';
import { computeTitles, TITLES } from '../js/titles.js';

const m = (A, B, a, b, extra = {}) => ({ id: `${A}${B}${a}${b}`, teamA: A, teamB: B, scoreA: a, scoreB: b, ...extra });
const session = (matches, players = ['A', 'B', 'C', 'D', 'E'], events = []) => ({ players, matches, events });
const pts = (str) => [...str];
const byId = (s) => Object.fromEntries(computeTitles(s).map((t) => [t.id, t]));

const S = session([
  m(['A', 'B'], ['C', 'D'], 21, 10),
  m(['A', 'C'], ['B', 'E'], 21, 19),
  m(['A', 'D'], ['C', 'E'], 15, 21),
  m(['B', 'E'], ['A', 'D'], 21, 12),
], undefined, [{ id: 1, players: ['E'], text: '抽筋了' }]);

test('isComplete', () => {
  assert.ok(isComplete(m(['A', 'B'], ['C', 'D'], 21, 10)));
  assert.ok(!isComplete(m(['A', 'B'], ['C', 'D'], 21, 21)));
  assert.ok(!isComplete(m(['A', 'B'], ['C', 'D'], null, 21)));
  assert.ok(!isComplete(m(['A', 'A'], ['C', 'D'], 21, 5)));
});

test('computeStats:勝敗、連勝、終結連勝、休息', () => {
  const p = Object.fromEntries(computeStats(S).players.map((x) => [x.name, x]));
  assert.deepEqual([p.A.games, p.A.wins, p.A.maxWin, p.A.maxLose], [4, 2, 2, 2]);
  assert.equal(p.C.enders, 1);
  assert.equal(p.E.enders, 1);
  assert.equal(p.D.rests, 1);
});

test('稱號:MVP、連勝終結者、大屠殺、搞笑擔當、開門紅、壓軸王', () => {
  const t = byId(S);
  assert.ok(t.mvp.items.length);
  assert.ok(t.ender.items.some((i) => i.label === 'E'));
  assert.ok(t.massacre.items[0].note.startsWith('21:10'));
  assert.ok(t.eventKing.items.some((i) => i.label === 'E'));
  assert.ok(t.opener.items[0].label.includes('A'));
  assert.ok(t.closer.items[0].label.includes('B'));
  assert.ok(t.rollercoaster.items.length);
});

test('沒有完成的場次就沒有稱號;稱號至少 30 個且 id 不重複', () => {
  assert.deepEqual(computeTitles(session([m(['A', 'B'], ['C', 'D'], null, null)])), []);
  assert.ok(TITLES.length >= 30);
  assert.equal(new Set(TITLES.map((t) => t.id)).size, TITLES.length);
});

test('事件時間軸:依指定場次之後排序,舊資料與已刪除的場次放最後', () => {
  const ms = [m(['A', 'B'], ['C', 'D'], 21, 10), m(['A', 'C'], ['B', 'D'], 21, 19), m(['A', 'D'], ['B', 'C'], null, null)].map((x, i) => ({ ...x, id: `m${i + 1}` }));
  const events = [
    { id: 'e1', text: 'x', afterMatchId: 'm2' }, { id: 'e2', text: 'y', afterMatchId: null },
    { id: 'e3', text: 'old' }, { id: 'e4', text: 'gone', afterMatchId: 'zzz' }, { id: 'e5', text: 'z', afterMatchId: 'm1' },
  ];
  const s = session(ms, ['A', 'B', 'C', 'D'], events);
  assert.deepEqual(orderEvents(s).map((e) => e.id), ['e2', 'e5', 'e1', 'e3', 'e4']);
  assert.equal(groupEvents(s).by.m3.length, 2);
  assert.equal(defaultAfterId(s), 'm2');
  ms.forEach((x) => { x.scoreA = x.scoreB = null; });
  assert.equal(defaultAfterId(s), null);
});

test('得分順序:連續得分、止血、逆轉、崩盤、全程領先', () => {
  const an = analyzePoints(pts('AAAAABBBBA'));
  assert.deepEqual([an.maxRunA, an.maxRunB, an.leadA, an.leadB, an.ended.A, an.ended.B], [5, 4, 5, 0, 1, 1]);
  assert.ok(validPoints({ points: pts('AAB'), scoreA: 2, scoreB: 1 }));
  assert.ok(!validPoints({ points: pts('AAB'), scoreA: 1, scoreB: 2 }));
  assert.ok(!validPoints({ points: null, scoreA: 2, scoreB: 1 }));

  const s = session([
    m(['A', 'B'], ['C', 'D'], 8, 6, { points: pts('BBBBBBAAAAAAAA') }),
    m(['A', 'B'], ['C', 'D'], 5, 1, { points: pts('AABAAA') }),
    m(['A', 'C'], ['B', 'D'], 21, 3, { points: null }),
  ], ['A', 'B', 'C', 'D']);
  const p = Object.fromEntries(computeStats(s).players.map((x) => [x.name, x]));
  assert.deepEqual([p.A.bestComeback, p.A.maxPtRun, p.A.wireWins], [6, 8, 1]);
  assert.deepEqual([p.C.blownLead, p.C.maxPtLose], [6, 8]);
  const t = byId(s);
  assert.ok(t.wave.items[0].note.includes('8'));
  assert.equal(t.comeback.items.length, 2);
  assert.ok(t.collapse.items.some((i) => i.label === 'C'));
  assert.ok(t.blackhole.items.length);
});
