// Plays many full bot games headlessly. These catch most rules-engine breakage:
// games that never end, illegal states, non-JSON state, wrong round counts.
// Add game-specific assertions (deck sizes, mat counts, rounds per era) at the bottom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rules, payments } from '../public/js/game/rules.js';
import { CARDS } from '../public/js/game/data.js';
import { newGame, act, options, currentPlayer } from '../public/js/core/engine.js';
import { chooseAction } from '../public/js/core/bots.js';

const seats = (n) => Array.from({ length: n }, (_, i) => ({ name: `Bot ${i + 1}`, bot: true }));

function playOut(state, { level = 'normal', roundTrip = false, max = 5000 } = {}) {
  const trace = [];
  let steps = 0;
  while (!state.over && steps++ < max) {
    if (roundTrip) state = JSON.parse(JSON.stringify(state));
    const pi = currentPlayer(rules, state);
    const opts = options(rules, state, pi);
    assert.ok(opts.some((o) => o.ok), `seat ${pi} has no legal move at step ${steps}`);
    for (const o of opts) if (!o.ok) assert.ok(o.reason, `option ${JSON.stringify(o.action)} is illegal without a reason`);
    const choice = chooseAction(rules, state, pi, { level, budgetMs: 200 });
    const r = act(rules, state, pi, choice.action);
    assert.ok(r.ok, r.reason);
    trace.push([pi, choice.action]);
    const bad = rules.invariants ? rules.invariants(state) : [];
    assert.deepEqual(bad, [], `invariants broken at step ${steps}`);
  }
  return { state, steps, trace };
}

for (let n = rules.minPlayers; n <= rules.maxPlayers; n++) {
  test(`${n}-player games finish with legal states (normal bots)`, () => {
    for (let g = 0; g < 10; g++) {
      const { state } = playOut(newGame(rules, { seats: seats(n), seed: 1000 + g }));
      assert.ok(state.over, 'game should end');
      assert.equal(state.result.length, n);
      assert.ok(state.result.some((r) => r.total > 0), 'someone should score');
    }
  });
}

test('devious bots play complete games', () => {
  const { state } = playOut(newGame(rules, { seats: seats(3), seed: 7 }), { level: 'devious' });
  assert.ok(state.over);
});

test('state survives a JSON round trip every move (online play stores it as JSON)', () => {
  const { state } = playOut(newGame(rules, { seats: seats(4), seed: 42 }), { roundTrip: true });
  assert.ok(state.over);
  assert.ok(JSON.stringify(state).length < 900_000, 'saved game must stay well under the 1 MB Firestore document limit');
});

test('same seed and same moves give the same game (replays and online stay in sync)', () => {
  const a = playOut(newGame(rules, { seats: seats(3), seed: 99 }));
  const b = newGame(rules, { seats: seats(3), seed: 99 });
  for (const [pi, action] of a.trace) assert.ok(act(rules, b, pi, action).ok);
  assert.deepEqual(b.result, a.state.result);
});

test('illegal moves are refused with a reason', () => {
  const s = newGame(rules, { seats: seats(2), seed: 3 });
  const other = 1 - currentPlayer(rules, s);
  const r = act(rules, s, other, { type: 'pick', color: s.row[0] });
  assert.equal(r.ok, false);
  assert.match(r.reason, /turn/);
});

test('component counts match the rulebook', () => {
  assert.equal(CARDS.length, 112);
  assert.deepEqual([0, 1, 2, 3].map((l) => CARDS.filter((c) => c.level === l).length), [4, 36, 36, 36]);
  const s = newGame(rules, { seats: seats(4), seed: 11 });
  assert.equal(s.decks[3].length + s.display[3].length, 16, '16 Level 3 gizmos per game');
  assert.deepEqual([1, 2, 3].map((l) => s.display[l].length), [4, 3, 2]);
  assert.equal(s.row.length, 6);
  for (const p of s.players) assert.equal(p.built.length, 1, 'everyone starts with their starting gizmo');
});

test('filing fires the starting gizmo, which waits for the player to choose', () => {
  const s = newGame(rules, { seats: seats(2), seed: 5 });
  const pi = currentPlayer(rules, s);
  const f = options(rules, s, pi).find((o) => o.ok && o.group === 'File');
  assert.ok(act(rules, s, pi, f.action).ok);
  assert.equal(s.pending?.type, 'chain', 'a File trigger should pause for a choice');
  const draw = options(rules, s, pi).find((o) => o.ok && o.action.op === 'draw');
  assert.ok(draw);
  assert.ok(act(rules, s, pi, draw.action).ok);
  assert.equal(Object.values(s.players[pi].ring).reduce((a, b) => a + b, 0), 1);
  assert.equal(s.pending, null);
  assert.notEqual(currentPlayer(rules, s), pi, 'turn passes once nothing else can trigger');
});

test('archive limit, storage limit and research reasons', () => {
  const s = newGame(rules, { seats: seats(2), seed: 8 });
  const pi = currentPlayer(rules, s), p = s.players[pi];
  p.archive.push(s.display[1].shift());
  const f = options(rules, s, pi).find((o) => o.group === 'File');
  assert.equal(f.ok, false); assert.match(f.reason, /Archive is full/);
  p.ring = { red: 2, yellow: 1, blue: 1, black: 1 };
  const pk = options(rules, s, pi).find((o) => o.group === 'Pick');
  assert.equal(pk.ok, false); assert.match(pk.reason, /storage is full/);
});

test('converters chain: Electric -> Heat -> 2 Heat pays 2 Heat', () => {
  const s = newGame(rules, { seats: seats(2), seed: 9 });
  const pi = currentPlayer(rules, s), p = s.players[pi];
  const anyFromYellow = CARDS.find((c) => c.level === 1 && c.conv?.[0].from === 'yellow').id;
  const dblRed = CARDS.find((c) => c.level === 2 && c.conv?.[0].from === 'red' && c.conv[0].to === 'double').id;
  p.built.push(anyFromYellow, dblRed);
  p.ring = { red: 0, yellow: 1, blue: 0, black: 0 };
  const target = CARDS.find((c) => c.level === 2 && c.color === 'red' && c.cost === 2).id;
  const pays = payments(s, pi, target, 'display');
  assert.equal(pays.length, 1);
  assert.equal(pays[0].spend.yellow, 1);
  assert.equal(pays[0].conv.length, 2);
});

test('converted energy keeps one colour: 1 red cannot become 4 blue', () => {
  // Reported case: red->any, yellow x2, blue x2, black x2 converters and 1 red marble.
  const s = newGame(rules, { seats: seats(2), seed: 9 });
  const pi = currentPlayer(rules, s), p = s.players[pi];
  const conv = (from, to) => CARDS.find((c) => c.conv?.length === 1 && c.conv[0].from === from && c.conv[0].to === to).id;
  p.built.push(conv('red', 'any'), conv('yellow', 'double'), conv('blue', 'double'), conv('black', 'double'));
  p.ring = { red: 1, yellow: 0, blue: 0, black: 0 };
  const blue4 = CARDS.find((c) => c.level === 3 && c.color === 'blue' && c.cost === 4).id;
  assert.equal(payments(s, pi, blue4, 'display').length, 0, 'red->blue->2 blue is the most one red can give');
  const blue2 = CARDS.find((c) => c.level === 2 && c.color === 'blue' && c.cost === 2).id;
  const pays = payments(s, pi, blue2, 'display');
  assert.equal(pays.length, 1);
  assert.equal(pays[0].spend.red, 1, 'red -> blue -> 2 blue pays 2 blue');
  p.ring = { red: 1, yellow: 0, blue: 1, black: 0 };
  assert.equal(payments(s, pi, blue4, 'display').length, 0, '1 red + 1 blue gives at most 3 blue (each converter once per turn)');
  p.ring = { red: 1, yellow: 0, blue: 2, black: 0 };
  assert.ok(payments(s, pi, blue4, 'display').some((x) => x.spend.red === 1 && x.spend.blue === 2), '1 red -> blue, plus 1 blue doubled, plus 1 blue = 4 blue');
});

test('the game ends after a full round once someone builds 16 gizmos', () => {
  const s = newGame(rules, { seats: seats(3), seed: 12 });
  const first = s.order[0];
  s.players[first].built.push(...s.decks[1].splice(0, 15));
  const pi = currentPlayer(rules, s);
  assert.equal(pi, first);
  const o = options(rules, s, pi).find((x) => x.ok && x.group === 'Research');
  act(rules, s, pi, o.action);
  act(rules, s, pi, { type: 'resolve', op: 'none' });
  assert.ok(s.endTriggered && !s.over, 'others still get their turn');
  const { state } = playOut(s);
  assert.ok(state.over);
  assert.equal(state.turn, 3);
});

test('move history replays to the identical final position, and the review scores turns', async () => {
  const { replayGame } = await import('../public/js/core/engine.js');
  const { decisionPoints, reviewTurn, accuracy } = await import('../public/js/game/review.js');
  const strip = ({ hist, start, ...rest }) => JSON.stringify(rest);
  for (const seed of [5, 6, 7]) {
    const game = rules; const s = newGame(game, { seats: [0, 1, 2].map((i) => ({ name: 'P' + i, bot: true })), seed });
    let guard = 0;
    while (!s.over && guard++ < 3000) { const cp = currentPlayer(game, s); act(game, s, cp, chooseAction(game, s, cp, { level: 'normal' }).action); }
    const r = replayGame(game, s), last = r[r.length - 1], t = JSON.parse(JSON.stringify(last.state));
    act(game, t, last.pi, last.action);
    assert.equal(strip(t), strip(s));
    if (seed === 5) {
      const pts = decisionPoints(s, 0);
      assert.ok(pts.length > 5);
      const turns = pts.slice(0, 2).map((d) => reviewTurn(d, 0, 150));
      for (const x of turns) { assert.ok(x.gap >= 0); assert.ok(x.actual && x.best); }
      const a = accuracy(turns); assert.ok(a === null || (a >= 1 && a <= 99));
    }
  }
});
