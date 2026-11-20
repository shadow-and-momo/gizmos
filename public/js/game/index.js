// The one import the shell needs. To build a different game, replace the
// files in js/game/ and keep this export shape.
import { rules } from './rules.js';
import { mcChoose } from './bot.js';
import * as ui from './ui.js';

export const game = {
  ...rules,
  ui,
  // Devious: Monte Carlo rollouts that maximise its own final score.
  botChoose: { devious: (state, pi, { budgetMs = 1200 } = {}) => mcChoose(state, pi, { budgetMs: state.pending ? Math.min(400, budgetMs) : budgetMs }) },
  botWorker: new URL('./botworker.js', import.meta.url).href,
  botWorkerLevels: ['devious'],
};
export default game;
