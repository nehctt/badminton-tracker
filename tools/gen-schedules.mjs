import { MAX_PLAYERS } from '../js/util.js';

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function cycle(n) {
  const R = n === 4 ? 3 : n / gcd(n, 4);
  const t = (4 * R) / n;
  const all = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++)
    for (const code of [[a, b, c, d], [a, c, b, d], [a, d, b, c]]) all.push({ code: code.join(''), players: [a, b, c, d] });

  for (let tries = 0; tries < 1000; tries++) {
    shuffle(all);
    const byPlayer = Array.from({ length: n }, () => []);
    all.forEach((m, i) => m.players.forEach((p) => byPlayer[p].push(i)));
    const used = new Array(all.length).fill(false);
    const need = new Array(n).fill(t);
    const rounds = [];
    let steps = 0;

    const round = (picked) => {
      if (picked.length === R) {
        rounds.push(picked.map((i) => all[i].code).join(' '));
        need.fill(t);
        if (next()) return true;
        need.fill(0);
        rounds.pop();
        return false;
      }
      if (++steps > 20000) return false;
      const p = need.findIndex((x) => x > 0);
      for (const i of byPlayer[p]) {
        if (used[i] || !all[i].players.every((q) => need[q] > 0)) continue;
        used[i] = true;
        all[i].players.forEach((q) => need[q]--);
        const ok = round([...picked, i]);
        all[i].players.forEach((q) => need[q]++);
        used[i] = false;
        if (ok) return true;
        if (steps > 20000) return false;
      }
      return false;
    };

    const next = () => {
      const first = used.indexOf(false);
      if (first < 0) return true;
      used[first] = true;
      all[first].players.forEach((q) => need[q]--);
      const ok = round([first]);
      if (!ok) { used[first] = false; all[first].players.forEach((q) => need[q]++); }
      return ok;
    };

    if (next()) return rounds;
  }
  throw new Error(`找不到 ${n} 人的對戰表`);
}

const out = {};
for (let n = 4; n <= MAX_PLAYERS; n++) out[n] = cycle(n);
console.log('export default {');
for (const n in out) console.log(`  ${n}: [\n${out[n].map((r) => `    "${r}",`).join('\n')}\n  ],`);
console.log('};');
