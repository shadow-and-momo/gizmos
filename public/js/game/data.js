// Gizmos components as data, kept apart from rules logic.
// Sources: CMON rulebook + List of Effects (web PDFs) for counts and rules;
// per-card values cross-checked against a public hobby implementation
// (github.com/Elinia/gizmos-web). Still to be spot-checked against the
// owner's physical cards (see RULES-SPEC.md "Please check").
//
// Energy colours: red = Heat, yellow = Electric, blue = Atomic, black = Battery.

export const COLORS = ['red', 'yellow', 'blue', 'black'];
export const COLOR_NAME = { red: 'Heat (red)', yellow: 'Electric (yellow)', blue: 'Atomic (blue)', black: 'Battery (black)', any: 'Any' };
export const MARBLES_PER_COLOR = 13;
export const ROW_SIZE = 6;
export const START = { storage: 5, file: 1, research: 3 };
export const LEVEL3_IN_GAME = 16;
export const DISPLAY = { 1: 4, 2: 3, 3: 2 };
export const END = { level3: 4, total: 16 }; // total counts the starting gizmo

// Card shape:
//  { id, level, color, cost, vp, type: 'file'|'pick'|'build'|'upgrade'|'converter',
//    on:   trigger details  (pick: {colors}, build: {colors} | {fromArchive} | {level})
//    fx:   triggered effect ({draw:n} | {pick:n} | {token:n} | {file:1} | {research:1} | {buildL1:1})
//    up:   upgrade details  ({storage, file, research, noFile, noResearch, vpPerEnergy, vpPerToken,
//                             archiveDiscount, researchDiscount, l2Discount})
//    conv: converter formulas [{ from: colour|'any', to: 'any'|'double', n }] }
const C = [];
const add = (o) => C.push({ id: C.length, ...o });

// Starting gizmos (one per player): File -> draw 1 random energy.
for (let i = 0; i < 4; i++) add({ level: 0, color: 'any', cost: 0, vp: 0, type: 'file', fx: { draw: 1 }, start: true });

// ---------- Level 1 (36): cost 1, worth 1 VP ----------
const L1 = (o) => add({ level: 1, cost: 1, vp: 1, ...o });
[['yellow', 'blue'], ['blue', 'black'], ['black', 'red'], ['red', 'yellow']]
  .forEach(([c, t]) => L1({ color: c, type: 'build', on: { colors: [t] }, fx: { token: 1 } }));
[['red', 'black'], ['black', 'blue'], ['blue', 'yellow'], ['yellow', 'red']]
  .forEach(([c, t]) => L1({ color: c, type: 'build', on: { colors: [t] }, fx: { pick: 1 } }));
['red', 'black', 'blue', 'yellow'].forEach((c) => L1({ color: c, type: 'upgrade', up: { storage: 1, file: 1 } }));
['red', 'black', 'blue', 'yellow'].forEach((c) => L1({ color: c, type: 'upgrade', up: { storage: 1, research: 1 } }));
['red', 'black', 'blue', 'yellow'].forEach((c) => L1({ color: c, type: 'file', fx: { pick: 1 } }));
[['yellow', 'red'], ['red', 'blue'], ['blue', 'black'], ['black', 'yellow'], ['blue', 'red'], ['red', 'yellow'], ['yellow', 'black'], ['black', 'blue']]
  .forEach(([c, t]) => L1({ color: c, type: 'pick', on: { colors: [t] }, fx: { draw: 1 } }));
[['red', 'blue'], ['red', 'black'], ['yellow', 'blue'], ['yellow', 'black'], ['blue', 'red'], ['blue', 'yellow'], ['black', 'red'], ['black', 'yellow']]
  .forEach(([c, f]) => L1({ color: c, type: 'converter', conv: [{ from: f, to: 'any' }] }));

// ---------- Level 2 (36): VP equals cost ----------
const L2 = (cost, o) => add({ level: 2, cost, vp: cost, ...o });
[['red', 'black'], ['black', 'red'], ['yellow', 'blue'], ['blue', 'yellow'], ['red', 'blue'], ['blue', 'red'], ['yellow', 'black'], ['black', 'yellow']]
  .forEach(([c, f]) => L2(3, { color: c, type: 'converter', conv: [{ from: f, to: 'double' }] }));
[['yellow', 'red'], ['red', 'yellow'], ['blue', 'black'], ['black', 'blue']]
  .forEach(([c, f]) => L2(2, { color: c, type: 'converter', conv: [{ from: f, to: 'any' }, { from: f, to: 'any' }] }));
[['blue', ['yellow', 'black']], ['blue', ['yellow', 'red']], ['yellow', ['black', 'red']], ['yellow', ['blue', 'black']],
 ['red', ['blue', 'yellow']], ['red', ['blue', 'black']], ['black', ['red', 'blue']], ['black', ['yellow', 'red']]]
  .forEach(([c, t]) => L2(2, { color: c, type: 'build', on: { colors: t }, fx: { pick: 1 } }));
[['yellow', ['red', 'blue']], ['red', ['yellow', 'black']], ['black', ['blue', 'yellow']], ['blue', ['black', 'red']]]
  .forEach(([c, t]) => L2(3, { color: c, type: 'build', on: { colors: t }, fx: { token: 1 } }));
['black', 'blue', 'red', 'yellow'].forEach((c) => L2(3, { color: c, type: 'build', on: { fromArchive: true }, fx: { pick: 2 } }));
[['yellow', ['red', 'blue']], ['red', ['blue', 'black']], ['blue', ['yellow', 'black']], ['black', ['yellow', 'red']]]
  .forEach(([c, t]) => L2(2, { color: c, type: 'pick', on: { colors: t }, fx: { draw: 1 } }));
['black', 'blue', 'red', 'yellow'].forEach((c) => L2(3, { color: c, type: 'upgrade', up: { storage: 2, file: 1, research: 2 } }));

// ---------- Level 3 (36; 16 used per game) ----------
const L3 = (cost, vp, o) => add({ level: 3, cost, vp, ...o });
['blue', 'black'].forEach((c) => L3(4, 4, { color: c, type: 'upgrade', up: { storage: 4 } }));
['red', 'blue'].forEach((c) => L3(4, 7, { color: c, type: 'upgrade', up: { noFile: true } }));
['yellow', 'black'].forEach((c) => L3(4, 8, { color: c, type: 'upgrade', up: { noResearch: true } }));
[0, 1].forEach(() => L3(7, 0, { color: 'any', type: 'upgrade', up: { vpPerEnergy: 1 } }));
[0, 1].forEach(() => L3(7, 0, { color: 'any', type: 'upgrade', up: { vpPerToken: 1 } }));
['red', 'blue'].forEach((c) => L3(5, 5, { color: c, type: 'upgrade', up: { archiveDiscount: 1 } }));
['yellow', 'black'].forEach((c) => L3(6, 6, { color: c, type: 'upgrade', up: { researchDiscount: 1 } }));
['yellow', 'blue'].forEach((c) => L3(4, 4, { color: c, type: 'file', fx: { draw: 3 } }));
['red', 'black'].forEach((c) => L3(4, 4, { color: c, type: 'file', fx: { token: 1 } }));
[['red', ['yellow', 'black']], ['black', ['red', 'blue']]].forEach(([c, t]) => L3(5, 5, { color: c, type: 'build', on: { colors: t }, fx: { token: 2 } }));
['red', 'black'].forEach((c) => L3(6, 6, { color: c, type: 'build', on: { level: 2 }, fx: { pick: 2 } }));
['yellow', 'red'].forEach((c) => L3(5, 5, { color: c, type: 'build', on: { fromArchive: true }, fx: { token: 2 } }));
[['yellow', ['black', 'red']], ['black', ['blue', 'yellow']]].forEach(([c, t]) => L3(5, 5, { color: c, type: 'build', on: { colors: t }, fx: { file: 1 } }));
[['red', ['blue', 'black']], ['blue', ['yellow', 'red']]].forEach(([c, t]) => L3(7, 7, { color: c, type: 'build', on: { colors: t }, fx: { research: 1 } }));
[['yellow', ['blue', 'black']], ['blue', ['yellow', 'red']]].forEach(([c, t]) => L3(6, 6, { color: c, type: 'build', on: { colors: t }, fx: { buildL1: 1 } }));
[['blue', ['black', 'red']], ['black', ['blue', 'yellow']]].forEach(([c, f]) => L3(5, 5, { color: c, type: 'converter', conv: f.map((x) => ({ from: x, to: 'double' })) }));
['red', 'yellow'].forEach((c) => L3(4, 4, { color: c, type: 'converter', conv: [{ from: 'any', to: 'any' }] }));
['yellow', 'blue'].forEach((c) => L3(5, 5, { color: c, type: 'upgrade', up: { l2Discount: 1 } }));

export const CARDS = C;
export const LEVEL_IDS = { 0: [], 1: [], 2: [], 3: [] };
C.forEach((c) => LEVEL_IDS[c.level].push(c.id));
