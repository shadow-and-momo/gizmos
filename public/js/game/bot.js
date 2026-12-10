// Gizmos "Devious" bot: Monte Carlo rollouts that maximise the bot's OWN final
// score. For each sensible move it plays the rest of the game out many times
// (every seat driven by a fast heuristic player) and keeps the move with the
// best average final score. It never blocks or targets anyone on purpose.
// Hidden information (deck order, future dispenser draws) is re-sampled for
// every rollout, so the bot can't peek.
import { act, options, currentPlayer } from '../core/engine.js';
import { CARDS, COLORS } from './data.js';
import { rules, stats, sumRing } from './rules.js';

const card = (id) => CARDS[id];

// ---------- fast heuristic player (used inside rollouts) ----------
// Weights tuned by self-play (scripts/tune-policy.mjs). left: 1 at the start -> 0 at the end.
export const PW = {
  token: 3, pick: 2.2, draw: 1.6, act: 2.5, conv: 0.53, stor: 0.13, file: 0.34, res: 0.4, disc: 3.19, noFile: 1.51, noRes: 1,
  buildMin: 2.32, spend: 0, fileMin: 99, fileL3: 0, l3: 0, endVp: 1,
  // From strategy guides (BGA tips, BGA forum, CardsRealm): build-triggered effects
  // matter most, then pick-triggered, then file-triggered; same-colour synergy;
  // pace (each build moves you toward the 16-gizmo end).
  trigBuild: 1.3, trigPick: 1, trigFile: 0.6, syn: 0.8, pace: 0,
};
function gizmoWorth(c, left, W = PW, p = null) {
  let w = c.vp + W.pace * (1 - left * 0.5);
  if (c.fx) {
    const trig = c.type === 'build' ? W.trigBuild : c.type === 'pick' ? W.trigPick : c.type === 'file' ? W.trigFile : 1;
    w += left * trig * (c.fx.token ? W.token * c.fx.token : c.fx.pick ? W.pick * c.fx.pick : c.fx.draw ? W.draw * c.fx.draw : W.act);
  }
  if (p && W.syn) {
    // building this colour fires my build-on-colour gizmos; a build trigger on colours I already own pays off more
    let m = 0;
    for (const g of p.built) {
      const b = card(g);
      if (b.type === 'build' && b.on?.colors && (c.color === 'any' || b.on.colors.includes(c.color))) m++;
      if (c.type === 'build' && c.on?.colors && (b.color === 'any' || c.on.colors.includes(b.color))) m += 0.5 * left;
    }
    w += W.syn * m;
  }
  if (c.conv) w += left * W.conv * c.conv.length;
  if (c.up) {
    const u = c.up;
    w += left * ((u.storage || 0) * W.stor + (u.file || 0) * W.file + (u.research || 0) * W.res + ((u.archiveDiscount || 0) + (u.researchDiscount || 0) + (u.l2Discount || 0)) * W.disc);
    if (u.noFile) w -= W.noFile * left;
    if (u.noResearch) w -= W.noRes * left;
  }
  if (c.level === 3) w += W.l3;
  // late in the game only points matter
  w += W.endVp * (1 - left) * c.vp;
  return w;
}
function progress(state) {
  return Math.max(...state.players.map((q) => Math.max(q.built.filter((g) => card(g).level === 3).length / 4, q.built.length / 16)));
}
// Which colours this player wants: the colours of the gizmos it would most like to build.
function wantedColors(state, pi, left, W = PW) {
  const p = state.players[pi], want = { red: 0, yellow: 0, blue: 0, black: 0 };
  const pool = [...p.archive.map((g) => [g, 1.5]), ...[1, 2, 3].flatMap((lv) => state.display[lv].filter((x) => x != null).map((g) => [g, 1]))];
  for (const [g, k] of pool) {
    const c = card(g);
    const need = c.color === 'any' ? 0 : Math.max(0, c.cost - p.ring[c.color]);
    const v = (gizmoWorth(c, left, W) / Math.max(1, c.cost)) * k / (1 + need * 0.5);
    if (c.color === 'any') COLORS.forEach((x) => (want[x] += v / 4)); else want[c.color] += v;
  }
  return want;
}

export function fastPolicy(state, pi, eps = 0.08, W = PW) {
  const opts = options(rules, state, pi).filter((o) => o.ok);
  if (opts.length <= 1) return opts[0];
  if (Math.random() < eps) {
    const useful = opts.filter((o) => !(o.action.end || o.action.op === 'none'));
    if (useful.length) return useful[Math.floor(Math.random() * useful.length)];
  }
  const left = 1 - progress(state);
  const p = state.players[pi];
  const P = state.pending;
  const worth = (cid) => gizmoWorth(card(cid), left, W, p);
  const buildScore = (o) => worth(o.action.cid) - W.spend * card(o.action.cid).cost;

  if (P?.type === 'chain') {
    const want = wantedColors(state, pi, left, W);
    let best = null, bv = -1;
    for (const o of opts) {
      const a = o.action;
      let v = 0;
      if (a.end) v = 0.01;
      else if (a.op === 'token') v = 10;
      else if (a.op === 'build') v = 9 + worth(a.cid);
      else if (a.op === 'draw') v = 6;
      else if (a.op === 'pick') v = 5 + want[a.color];
      else if (a.op === 'file') v = 3 + worth(a.cid) * 0.5;
      else if (a.op === 'research') v = 1;
      if (v > bv) { bv = v; best = o; }
    }
    return best;
  }
  if (P?.type === 'resolve') {
    const builds = opts.filter((o) => o.action.op === 'build');
    if (builds.length) return builds.reduce((a, b) => (buildScore(b) > buildScore(a) ? b : a));
    const files = opts.filter((o) => o.action.op === 'file');
    if (files.length) return files.reduce((a, b) => (worth(b.action.cid) > worth(a.action.cid) ? b : a));
    return opts.find((o) => o.action.op === 'none') || opts[0];
  }
  // Main action.
  const builds = opts.filter((o) => o.action.type === 'build');
  if (builds.length) {
    const b = builds.reduce((a, x) => (buildScore(x) > buildScore(a) ? x : a));
    if (buildScore(b) >= W.buildMin || sumRing(p.ring) >= stats(p).storage - 1) return b;
  }
  // Reserve a valuable gizmo we can't afford yet.
  const files = opts.filter((o) => o.action.type === 'file');
  if (files.length) {
    const f = files.reduce((a, b) => (worth(b.action.cid) + W.fileL3 * (card(b.action.cid).level === 3) > worth(a.action.cid) + W.fileL3 * (card(a.action.cid).level === 3) ? b : a));
    if (worth(f.action.cid) + W.fileL3 * (card(f.action.cid).level === 3) >= W.fileMin) return f;
  }
  const picks = opts.filter((o) => o.action.type === 'pick');
  if (picks.length) {
    const want = wantedColors(state, pi, left, W);
    return picks.reduce((a, b) => (want[b.action.color] > want[a.action.color] ? b : a));
  }
  if (files.length) return files.reduce((a, b) => (worth(b.action.cid) > worth(a.action.cid) ? b : a));
  if (builds.length) return builds[0];
  return opts.find((o) => o.action.type === 'research') || opts[0];
}

// Thinking budgets per strength (ms per decision; in-turn choices get less).
export const LEVELS = {
  devious: { main: 1200, quick: 400, cands: 10 },
  brutal: { main: 4000, quick: 1200, cands: 14 },
};

// ---------- rollouts ----------
// Search copies never need the move history (it only slows cloning).
export function lean(state) {
  const { hist, start, ...rest } = state;
  return structuredClone(rest);
}
function hide(state) {
  const s = lean(state);
  return rules.determinize(s);
}
export function rollout(state, pi, cap = 4000, deadline = Infinity) {
  const s = state;
  let guard = 0;
  while (!s.over && guard++ < cap) {
    if ((guard & 7) === 0 && Date.now() > deadline) break; // never overrun the thinking budget
    const cp = currentPlayer(rules, s);
    const o = fastPolicy(s, cp);
    if (!o || !act(rules, s, cp, o.action).ok) break;
  }
  if (!s.over) return rules.score(s, pi).total;
  return s.result.find((r) => r.pi === pi).total;
}

// Choose by successive halving: everyone gets rollouts, the weaker half is
// dropped, survivors get more, until the time budget runs out.
export function mcChoose(state, pi, { budgetMs = 1500, maxCands = 10 } = {}) {
  const opts = options(rules, state, pi).filter((o) => o.ok);
  if (opts.length <= 1) return opts[0] || null;
  const t0 = Date.now();
  // Prior: quick one-step look to keep the candidate list manageable.
  let cands = opts.map((o) => {
    const s = lean(state);
    act(rules, s, pi, o.action);
    return { o, prior: rules.evaluate(s, pi), n: 0, sum: 0 };
  }).sort((a, b) => b.prior - a.prior);
  // Always keep the heuristic player's own choice in the running.
  const h = fastPolicy(state, pi, 0);
  const hk = h && JSON.stringify(h.action);
  cands = [...cands.slice(0, maxCands), ...cands.slice(maxCands).filter((c) => JSON.stringify(c.o.action) === hk)];
  const deadline = t0 + budgetMs + 150;
  const run = (c) => { const s = hide(state); act(rules, s, pi, c.o.action); c.sum += rollout(s, pi, 4000, deadline); c.n++; };
  let per = 2;
  while (cands.length > 1 && Date.now() - t0 < budgetMs) {
    for (const c of cands) { for (let k = 0; k < per && Date.now() - t0 < budgetMs; k++) run(c); }
    if (Date.now() - t0 >= budgetMs) break;
    cands.sort((a, b) => b.sum / Math.max(1, b.n) - a.sum / Math.max(1, a.n));
    if (cands.length > 2) cands = cands.slice(0, Math.ceil(cands.length / 2));
    per *= 2;
  }
  const best = cands.filter((c) => c.n).sort((a, b) => b.sum / b.n - a.sum / a.n)[0] || cands[0];
  return best.o;
}

// ---------- post-game review ----------
// Scores every sensible main action at one decision point by rollouts that use
// the same shuffles for every candidate (so differences are fair), and returns
// each candidate's expected final score for pi. Used by the game review.
export function analyzeDecision(state, pi, actual, { budgetMs = 1500, maxCands = 8 } = {}) {
  const t0 = Date.now();
  const key = (a) => JSON.stringify(a);
  const all = options(rules, state, pi).filter((o) => o.ok);
  const ak = key(actual);
  if (!all.some((o) => key(o.action) === ak)) all.push({ action: actual, ok: true, label: '' });
  const describe = (a) => {
    const s = lean(state), n = s.log.length;
    if (!act(rules, s, pi, a).ok) return null;
    const mine = s.log.slice(n).filter((e) => e.pi === pi);
    return (mine[0] || s.log[n] || {}).text || null;
  };
  let cands = all.map((o) => {
    const s = lean(state);
    act(rules, s, pi, o.action);
    return { o, k: key(o.action), prior: rules.evaluate(s, pi), n: 0, sum: 0 };
  }).sort((a, b) => b.prior - a.prior);
  const h = fastPolicy(state, pi, 0), hk = h && key(h.action);
  const keep = new Set(cands.slice(0, maxCands).map((c) => c.k)); keep.add(ak); if (hk) keep.add(hk);
  cands = cands.filter((c) => keep.has(c.k));
  if (cands.length > 1) {
    const deadline = t0 + budgetMs + 200;
    let pruned = false;
    while (Date.now() - t0 < budgetMs) {
      const d = hide(state);
      for (const c of cands) {
        const s = structuredClone(d);
        act(rules, s, pi, c.o.action);
        c.sum += rollout(s, pi, 4000, deadline); c.n++;
      }
      // Halfway, stop spending time on clearly weak moves (yours always stays).
      if (!pruned && Date.now() - t0 > budgetMs / 2 && cands.length > 4) {
        pruned = true;
        cands.sort((a, b) => b.sum / b.n - a.sum / a.n);
        cands = cands.filter((c, i) => i < 4 || c.k === ak);
      }
    }
  }
  const out = cands.map((c) => ({ key: c.k, action: c.o.action, label: c.o.label || '', targets: c.o.targets || [], text: describe(c.o.action), value: c.n ? c.sum / c.n : c.prior, n: c.n }))
    .sort((a, b) => b.value - a.value);
  const mine = out.find((c) => c.key === ak);
  // A move within the noise of the best one counts as the best.
  const best = out[0];
  return { cands: out.slice(0, 5), actual: mine, best, gap: Math.max(0, best.value - mine.value), only: cands.length <= 1 };
}
