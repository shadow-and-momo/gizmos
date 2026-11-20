// Self-play weight tuning: a challenger weight set vs the current champion,
// greedy (1-ply) bots for speed, seats alternated. Keeps the challenger if it
// wins clearly. Usage: node scripts/tune.mjs [rounds=40] [games=40] [players=2]
import { rules } from '../public/js/game/rules.js';
import { newGame, act, currentPlayer, options } from '../public/js/core/engine.js';
import { utility } from '../public/js/core/bots.js';

const rounds = +(process.argv[2] || 40), games = +(process.argv[3] || 40), n = +(process.argv[4] || 2);
const greedy = (def, s, pi) => {
  let best = null, bv = -Infinity;
  for (const o of options(def, s, pi)) { if (!o.ok) continue; const c = structuredClone(s); if (!act(def, c, pi, o.action).ok) continue; const v = utility(def, c, pi) + Math.random() * 0.3; if (v > bv) { bv = v; best = o; } }
  return best;
};
function match(Wa, Wb, seed) {
  let a = 0, scoreSum = 0;
  for (let g = 0; g < games; g++) {
    const s = newGame(rules, { seats: Array.from({ length: n }, (_, i) => ({ name: 'B' + i, bot: true })), seed: seed + g });
    const ch = g % n;
    let guard = 0;
    while (!s.over && guard++ < 2000) {
      const pi = currentPlayer(rules, s);
      rules.W = pi === ch ? Wa : Wb;
      const o = greedy(rules, s, pi);
      act(rules, s, pi, o.action);
    }
    const r = s.result.find((x) => x.pi === ch);
    if (r.place === 1) a++;
    scoreSum += r.total;
  }
  return { rate: a / games, avg: scoreSum / games };
}
let champ = { ...rules.W };
for (let r = 0; r < rounds; r++) {
  const cand = { ...champ };
  const keys = Object.keys(cand), k = keys[Math.floor(Math.random() * keys.length)], k2 = keys[Math.floor(Math.random() * keys.length)];
  for (const kk of [k, k2]) cand[kk] = Math.max(0, +(cand[kk] * (0.5 + Math.random()) + (Math.random() - 0.5) * 0.4).toFixed(2));
  const m = match(cand, champ, 1000 + r * games);
  const keep = m.rate >= 0.6;
  console.log(`round ${r}: ${k}=${cand[k]} ${k2}=${cand[k2]} -> ${(m.rate * 100).toFixed(0)}% avg ${m.avg.toFixed(1)}${keep ? '  KEPT' : ''}`);
  if (keep) champ = cand;
}
console.log(JSON.stringify(champ));
