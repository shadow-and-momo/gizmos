// Tune the rollout player's weights by self-play: challenger vs champion,
// fast heuristic games (ms each), seats rotated. Usage: node scripts/tune-policy.mjs [rounds] [games] [players]
import { rules } from '../public/js/game/rules.js';
import { newGame, act, currentPlayer } from '../public/js/core/engine.js';
import { fastPolicy, PW } from '../public/js/game/bot.js';
const rounds = +(process.argv[2] || 60), games = +(process.argv[3] || 400), n = +(process.argv[4] || 2);
export function match(Wa, Wb, G, seed, players = n) {
  let wins = 0, sc = 0;
  for (let g = 0; g < G; g++) {
    const s = newGame(rules, { seats: Array.from({ length: players }, (_, i) => ({ name: 'B' + i, bot: true })), seed: seed + g });
    const ch = g % players; let guard = 0;
    while (!s.over && guard++ < 4000) { const cp = currentPlayer(rules, s); const o = fastPolicy(s, cp, 0.05, cp === ch ? Wa : Wb); act(rules, s, cp, o.action); }
    const r = s.result.find((x) => x.pi === ch); if (r.place === 1) wins++; sc += r.total;
  }
  return { rate: wins / G, avg: sc / G };
}
if (process.argv[1].endsWith('tune-policy.mjs')) {
  let champ = { ...PW };
  const base = match(champ, champ, games, 1);
  console.log('baseline self-play avg', base.avg.toFixed(1));
  for (let r = 0; r < rounds; r++) {
    const cand = { ...champ }, keys = Object.keys(cand);
    for (let k = 0; k < 2; k++) { const key = keys[Math.floor(Math.random() * keys.length)]; cand[key] = +Math.max(0, cand[key] * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 1.2).toFixed(2); }
    const m = match(cand, champ, games, 10000 + r * games);
    const fair = 1 / n, keep = m.rate > fair + 0.06;
    if (keep) { const v = match(cand, champ, games, 500000 + r * games); if (v.rate > fair + 0.03) { champ = cand; console.log(`round ${r}: KEPT ${(m.rate * 100).toFixed(0)}% / confirm ${(v.rate * 100).toFixed(0)}% avg ${m.avg.toFixed(1)}`, JSON.stringify(cand)); } }
  }
  console.log('FINAL', JSON.stringify(champ));
}
