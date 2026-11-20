// Bot strength benchmark: one devious bot against normal bots.
// Usage: node scripts/bench.mjs [games=20] [players=3]
import { rules } from '../public/js/game/rules.js';
import { newGame, act, currentPlayer } from '../public/js/core/engine.js';
import { chooseAction } from '../public/js/core/bots.js';

const games = +(process.argv[2] || 20), n = +(process.argv[3] || 3);
let wins = 0, margin = 0, ms = 0, decisions = 0;
for (let g = 0; g < games; g++) {
  const s = newGame(rules, { seats: Array.from({ length: n }, (_, i) => ({ name: `B${i}`, bot: true })), seed: 500 + g });
  const dev = g % n;
  while (!s.over) {
    const pi = currentPlayer(rules, s), t = Date.now();
    const o = chooseAction(rules, s, pi, { level: pi === dev ? 'devious' : 'normal', budgetMs: 600 });
    if (pi === dev) { ms += Date.now() - t; decisions++; }
    act(rules, s, pi, o.action);
  }
  const me = s.result.find((r) => r.pi === dev), best = Math.max(...s.result.filter((r) => r.pi !== dev).map((r) => r.total));
  if (me.place === 1) wins++;
  margin += me.total - best;
}
console.log(`devious won ${wins}/${games} (${Math.round((100 * wins) / games)}%; fair share ${Math.round(100 / n)}%), average margin ${(margin / games).toFixed(1)}, ${Math.round(ms / decisions)} ms per decision`);
