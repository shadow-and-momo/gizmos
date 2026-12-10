// Runs the post-game review off the main thread, one turn at a time.
import { decisionPoints, reviewTurn } from './review.js';
let stop = 0;
self.onmessage = (e) => {
  const { id, state, pi, budgetMs = 1500, cancel } = e.data;
  if (cancel) { stop = id; return; }
  const pts = decisionPoints(state, pi);
  if (!pts) { self.postMessage({ id, error: 'This game has no move history to review.' }); return; }
  self.postMessage({ id, total: pts.length });
  for (const d of pts) {
    if (stop === id) return;
    self.postMessage({ id, turn: reviewTurn(d, pi, budgetMs) });
  }
  self.postMessage({ id, done: true });
};
