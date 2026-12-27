import test from 'node:test';
import assert from 'node:assert/strict';
import SCHEDULES from '../js/schedules.js';
import { deal, roundSize, resting } from '../js/scheduler.js';
import { importJSON } from '../js/store.js';

const names = (n) => 'ABCDEFGHIJ'.slice(0, n).split('');
const total = (n) => ((n * (n - 1) * (n - 2) * (n - 3)) / 24) * 3;
const key = (m) => [m.teamA.slice().sort().join(), m.teamB.slice().sort().join()].sort().join('|');
const session = (n) => ({ players: names(n), matches: [], queue: [] });
const plays = (players, ms) => players.map((p) => ms.filter((m) => [...m.teamA, ...m.teamB].includes(p)).length);

for (const n of [4, 5, 6, 7, 8, 9, 10]) {
  test(`${n} 人的對戰表:涵蓋全部 ${total(n)} 種對戰各一次,每輪人人場數相同`, () => {
    const rounds = SCHEDULES[n].map((r) => r.split(' '));
    const keys = new Set();
    for (const r of rounds) {
      assert.equal(r.length, rounds[0].length);
      const cnt = new Array(n).fill(0);
      for (const c of r) {
        const d = [...c].map(Number);
        assert.ok(d.length === 4 && new Set(d).size === 4 && d.every((x) => x < n));
        d.forEach((x) => cnt[x]++);
        keys.add([[d[0], d[1]].sort().join(), [d[2], d[3]].sort().join()].sort().join('|'));
      }
      assert.equal(new Set(cnt).size, 1);
    }
    assert.equal(keys.size, total(n));
    assert.equal(rounds.length * rounds[0].length, total(n));
  });

  test(`${n} 人:一場一場發,整個循環不重複,每輪人人場數相同`, () => {
    const s = session(n);
    const R = roundSize(n);
    deal(s, R);
    while (s.matches.length < total(n)) deal(s);
    assert.equal(new Set(s.matches.map(key)).size, total(n));
    for (let i = 0; i < s.matches.length; i += R) assert.equal(new Set(plays(s.players, s.matches.slice(i, i + R))).size, 1);
    deal(s);
    assert.equal(s.matches.length, total(n) + 1);
  });
}

test('一輪的場數', () => {
  assert.deepEqual([3, 4, 5, 6, 7, 8, 9, 10, 11].map(roundSize), [0, 3, 5, 3, 7, 2, 9, 5, 0]);
});

test('每次的順序與誰是幾號都是隨機的', () => {
  const [a, b] = [session(6), session(6)];
  deal(a, 45);
  deal(b, 45);
  assert.notDeepEqual(a.matches.map(key), b.matches.map(key));
});

test('人數不在 4~10 人:不發牌', () => {
  assert.equal(deal(session(3)), false);
  assert.equal(deal({ players: [...names(10), 'K'], matches: [], queue: [] }), false);
});

test('待出清單用完會自動開始下一個循環', () => {
  const s = session(5);
  deal(s, 30);
  assert.equal(new Set(s.matches.slice(0, 15).map(key)).size, 15);
  assert.equal(new Set(s.matches.slice(15).map(key)).size, 15);
});

test('resting', () => {
  assert.deepEqual(resting(names(6), { teamA: ['A', 'B'], teamB: ['C', 'D'] }), ['E', 'F']);
});

test('舊資料(有「輪」)匯入時轉成扁平的 matches', () => {
  const db = { sessions: [] };
  const old = { id: 'x', players: names(4), rounds: [{ matches: [{ id: 1 }] }, { matches: [{ id: 2 }, { id: 3 }] }] };
  assert.equal(importJSON(JSON.stringify({ sessions: [old, { id: 'bad' }] }), db), 1);
  assert.deepEqual(db.sessions[0].matches.map((m) => m.id), [1, 2, 3]);
  assert.deepEqual(db.sessions[0].queue, []);
  assert.equal(db.sessions[0].rounds, undefined);
});
