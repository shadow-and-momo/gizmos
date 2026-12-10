// The one import the shell needs. To build a different game, replace the
// files in js/game/ and keep this export shape.
import { rules } from './rules.js';
import { mcChoose, LEVELS } from './bot.js';
import * as ui from './ui.js';
import { accuracy } from './review.js';

export const game = {
  ...rules,
  ui,
  // Research shows hidden cards: it (and everything before it this turn) can't be undone.
  blocksUndo: (a) => a.type === 'research' || (a.type === 'chain' && a.op === 'research'),
  blocksUndoNote: "You've seen the researched cards, so this turn can't be undone from here.",
  // Devious and Brutal: Monte Carlo rollouts that maximise their own final score;
  // Brutal thinks about 3x longer and considers more candidate moves.
  botLevels: [['normal', 'Normal'], ['devious', 'Devious'], ['brutal', 'Brutal']],
  botChoose: Object.fromEntries(Object.entries(LEVELS).map(([k, L]) => [k, (state, pi) => mcChoose(state, pi, { budgetMs: state.pending ? L.quick : L.main, maxCands: L.cands })])),
  botWorker: new URL('./botworker.js', import.meta.url).href,
  botWorkerLevels: ['devious', 'brutal'],
  // Post-game review (like a word-game "bot" review): scores each of your moves.
  review: { worker: new URL('./reviewworker.js', import.meta.url).href, accuracy, budgetMs: 1500 },
};
export default game;
