// Generic turn engine. Knows nothing about any particular game: the game
// definition (see js/game/rules.js) supplies setup, actions, options, scoring.
//
// Contract every game definition implements:
//   id, name, schema, minPlayers, maxPlayers
//   setup(state, ctx)                  build the starting position
//   currentPlayer(state) -> seat       whose turn (ignored while state.pending is set)
//   actions: { type: { check(state, pi, action) -> {ok, reason}, apply(state, pi, action, ctx, checkResult),
//                       pendingOnly?, label? } }
//   options(state, pi) -> [{ action, ok, reason, minor?, group, label, detail, card?, targets? }]
//                         minor: true marks unhelpful reasons (wrong card, space taken) the UI shows last
//   afterAction?(state, pi, action, ctx)  advance turns, draw cards, end rounds/eras
//   isOver(state) -> bool
//   score(state, pi) -> { total, breakdown: {label: value}, tiebreak: [numbers] }
//   evaluate(state, pi) -> number        projected final score, used by bots
//   determinize?(stateCopy, pi) -> state hide what pi can't know before bots search
//   invariants?(state) -> [problems]     checked by the test harness
//   coach?(state, pi) -> [{id, pri, text}]
//   ui: board(), tooltip(), hand(), playerSummary(), sidebar(), legend(), themes, rulesHtml
import { makeRng } from './rng.js';

export const who = (pi) => `{@${pi}}`;
export const whose = (pi) => `{@${pi}'s}`;
const no = (reason) => ({ ok: false, reason });

function ctxFor(state, pi) {
  return {
    rng: makeRng(state),
    who,
    whose,
    // text may contain {@n} / {@n's} tokens; extra may carry {sfx:'build'|'link'|'sell'|...}
    log: (text, extra = {}) => state.log.push({ n: state.log.length + 1, pi, text, ...extra }),
  };
}

export function newGame(def, { seats, seed = (Math.random() * 2 ** 32) >>> 0, settings = {} }) {
  if (seats.length < def.minPlayers || seats.length > def.maxPlayers)
    throw new Error(`${def.name} needs ${def.minPlayers} to ${def.maxPlayers} players.`);
  const state = {
    game: def.id,
    schema: def.schema || 1,
    seed: seed >>> 0,
    settings,
    players: seats.map((s) => ({ name: s.name, bot: !!s.bot, color: s.color || null })),
    log: [],
    pending: null,
    over: false,
    result: null,
    moves: 0,
  };
  def.setup(state, ctxFor(state, null));
  // Move history for the post-game review: the starting position plus every
  // action taken. Rules are deterministic (seeded RNG), so replaying hist from
  // start rebuilds any earlier position exactly. Undo restores it with the state.
  state.start = JSON.stringify(state);
  state.hist = [];
  return state;
}

export function currentPlayer(def, state) {
  return state.pending ? state.pending.pi : def.currentPlayer(state);
}

// All candidate actions for a seat, each with ok + reason. Pending choices
// (optional bonuses, "you may" follow-ups) restrict the list to that choice.
export function options(def, state, pi) {
  if (state.over || currentPlayer(def, state) !== pi) return [];
  const all = def.options(state, pi);
  return all.filter((o) => {
    const A = def.actions[o.action.type];
    return state.pending ? o.action.type === state.pending.type : !A.pendingOnly;
  });
}

export function act(def, state, pi, action) {
  if (state.over) return no('The game is over.');
  if (currentPlayer(def, state) !== pi) return no("It isn't your turn.");
  const A = def.actions[action.type];
  if (!A) return no(`Unknown action "${action.type}".`);
  if (state.pending && action.type !== state.pending.type) return no(state.pending.prompt || 'Finish the current choice first.');
  if (!state.pending && A.pendingOnly) return no('There is nothing to choose right now.');
  const c = A.check(state, pi, action);
  if (!c || !c.ok) return c || no('Not allowed.');
  const ctx = ctxFor(state, pi);
  A.apply(state, pi, action, ctx, c);
  state.moves++;
  if (state.hist) state.hist.push([pi, action]);
  if (!state.pending && def.afterAction) def.afterAction(state, pi, action, ctx);
  if (!state.pending && def.isOver(state)) {
    state.over = true;
    state.result = ranking(def, state);
    ctx.log('Game over.', { kind: 'end', sfx: 'end' });
  }
  return { ok: true };
}

function cmpTb(a = [], b = []) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}

export function ranking(def, state) {
  const rows = state.players.map((p, i) => ({ pi: i, ...def.score(state, i) }));
  rows.sort((a, b) => b.total - a.total || cmpTb(b.tiebreak, a.tiebreak));
  rows.forEach((r, k) => {
    const prev = rows[k - 1];
    r.place = prev && prev.total === r.total && cmpTb(prev.tiebreak, r.tiebreak) === 0 ? prev.place : k + 1;
  });
  return rows;
}

// Render log/coach text for one viewer: their own seat reads "You"/"your".
export function formatText(text, state, viewer, { useYou = true } = {}) {
  let out = String(text).replace(/\{@(\d+)('s)?\}/g, (_, n, s) => {
    const i = +n;
    const me = useYou && i === viewer;
    const name = state.players[i] ? state.players[i].name : `Player ${i + 1}`;
    return s ? (me ? 'your' : `${name}'s`) : me ? 'you' : name;
  });
  return out.charAt(0).toUpperCase() + out.slice(1);
}

// Rebuild every position of a finished (or ongoing) game from its history.
// Returns [{ state, pi, action }] where state is the position before action.
export function replayGame(def, state) {
  if (!state.start || !state.hist) return null;
  const s = JSON.parse(state.start), out = [];
  for (const [pi, action] of state.hist) {
    const before = JSON.parse(JSON.stringify(s));
    out.push({ state: before, pi, action });
    if (!act(def, s, pi, action).ok) return out;
  }
  return out;
}
