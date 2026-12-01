// Runs the Devious and Brutal bots off the main thread.
import { mcChoose, LEVELS } from './bot.js';
self.onmessage = (e) => {
  const { id, state, pi, level } = e.data;
  const L = LEVELS[level] || LEVELS.devious;
  const o = mcChoose(state, pi, { budgetMs: state.pending ? L.quick : L.main, maxCands: L.cands });
  self.postMessage({ id, action: o ? o.action : null });
};
