// Post-game review: replays the game from its move history and scores each of
// one player's main decisions against the best alternatives found by rollouts.
import { replayGame } from '../core/engine.js';
import { analyzeDecision } from './bot.js';
import { rules } from './rules.js';

// Turn ratings by expected points given up versus the best move.
export const RATINGS = [
  [0.75, 'best', 'Best move'],
  [2, 'good', 'Good'],
  [4.5, 'miss', 'Missed chance'],
  [Infinity, 'blunder', 'Big miss'],
];
export const rate = (gap) => RATINGS.find(([max]) => gap < max);

// The decision points to review: pi's main actions (not in-turn follow-ups).
export function decisionPoints(state, pi) {
  const all = replayGame(rules, state);
  if (!all) return null;
  const out = [];
  all.forEach((e, i) => { if (e.pi === pi && !e.state.pending) out.push({ i, turn: out.length + 1, state: e.state, action: e.action }); });
  return out;
}

export function reviewTurn(d, pi, budgetMs) {
  const r = analyzeDecision(d.state, pi, d.action, { budgetMs });
  const [, cls, label] = rate(r.gap);
  return { i: d.i, turn: d.turn, only: r.only, gap: r.gap, cls, label, actual: r.actual, best: r.best, cands: r.cands };
}

// 1–99: how close to the best move you played on average.
export function accuracy(turns) {
  const t = turns.filter((x) => !x.only);
  if (!t.length) return null;
  return Math.max(1, Math.min(99, Math.round(t.reduce((a, x) => a + 99 * Math.exp(-x.gap / 6), 0) / t.length)));
}
