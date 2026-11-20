// Runs the Devious bot off the main thread.
import { mcChoose } from './bot.js';
self.onmessage = (e) => {
  const { id, state, pi } = e.data;
  const quick = !!state.pending; // in-turn choices (chain/research) need less thought
  const o = mcChoose(state, pi, { budgetMs: quick ? 400 : 1200 });
  self.postMessage({ id, action: o ? o.action : null });
};
