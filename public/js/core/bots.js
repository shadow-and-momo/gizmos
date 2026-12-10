// Game-agnostic bots. "normal" plays the best immediate move (with a little
// noise). "devious" searches: its top candidate moves, its own follow-up
// actions in the same turn, then the next player's likely reply, scoring each
// position relative to the leader so it denies and races instead of just
// maximising its own score. It never sees hidden information: the game's
// determinize() replaces what this seat can't know with a plausible sample.
import { act, options, currentPlayer } from './engine.js';

export function utility(def, state, pi) {
  const v = state.players.map((_, i) => def.evaluate(state, i));
  const others = v.filter((_, i) => i !== pi);
  if (!others.length) return v[pi];
  const max = Math.max(...others);
  const avg = others.reduce((a, b) => a + b, 0) / others.length;
  return v[pi] - (0.7 * max + 0.3 * avg);
}

function after(def, state, pi, action) {
  const { hist: _h, start: _s, ...rest } = state; const s = structuredClone(rest);
  return act(def, s, pi, action).ok ? s : null;
}

function greedy(def, state, pi, noise = 0) {
  let best = null, bv = -Infinity;
  for (const o of options(def, state, pi)) {
    if (!o.ok) continue;
    const s = after(def, state, pi, o.action);
    if (!s) continue;
    const v = utility(def, s, pi) + (noise ? Math.random() * noise : 0);
    if (v > bv) { bv = v; best = o; }
  }
  return best;
}

function look(def, s, pi, depth, t0, budget) {
  if (s.over || depth <= 0 || Date.now() - t0 > budget) return utility(def, s, pi);
  const cp = currentPlayer(def, s);
  if (cp === pi) {
    const kids = options(def, s, pi)
      .filter((o) => o.ok)
      .map((o) => after(def, s, pi, o.action))
      .filter(Boolean)
      .map((k) => ({ k, v: utility(def, k, pi) }))
      .sort((a, b) => b.v - a.v)
      .slice(0, def.botWidth?.followUp ?? 5);
    if (!kids.length) return utility(def, s, pi);
    return Math.max(...kids.map((x) => look(def, x.k, pi, depth - 1, t0, budget)));
  }
  const reply = greedy(def, s, cp);
  const s2 = reply && after(def, s, cp, reply.action);
  return s2 ? look(def, s2, pi, depth - 1, t0, budget) : utility(def, s, pi);
}

export function chooseAction(def, state, pi, { level = 'devious', budgetMs = 900 } = {}) {
  const opts = options(def, state, pi).filter((o) => o.ok);
  if (opts.length <= 1) return opts[0] || null;
  if (level === 'normal') return greedy(def, state, pi, def.botNoise ?? 0.6);
  if (def.botChoose?.[level]) return def.botChoose[level](state, pi, { budgetMs });
  const t0 = Date.now();
  const base = def.determinize ? def.determinize(structuredClone((({ hist, start, ...r }) => r)(state)), pi) : state;
  const ranked = opts
    .map((o) => ({ o, s: after(def, base, pi, o.action) }))
    .filter((x) => x.s)
    .map((x) => ({ ...x, v: utility(def, x.s, pi) }))
    .sort((a, b) => b.v - a.v)
    .slice(0, def.botWidth?.root ?? 10);
  if (!ranked.length) return opts[0];
  let best = ranked[0], bv = -Infinity;
  for (const c of ranked) {
    if (Date.now() - t0 > budgetMs) break;
    const v = look(def, c.s, pi, def.botDepth ?? 2, t0, budgetMs);
    if (v > bv) { bv = v; best = c; }
  }
  // Map back to the real (non-determinized) option list.
  const key = JSON.stringify(best.o.action);
  return opts.find((o) => JSON.stringify(o.action) === key) || best.o;
}
