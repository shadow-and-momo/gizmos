// Gizmos rules. Pure functions over a JSON-safe state, so the same code runs
// in the browser, in Node tests and inside bot search.
import { CARDS, COLORS, COLOR_NAME, MARBLES_PER_COLOR, ROW_SIZE, START, LEVEL3_IN_GAME, DISPLAY, END, LEVEL_IDS } from './data.js';

const no = (reason, minor) => ({ ok: false, reason, ...(minor ? { minor: true } : {}) });
const card = (id) => CARDS[id];
const CN = COLOR_NAME;
const sumRing = (r) => COLORS.reduce((a, c) => a + r[c], 0);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- text ----------
const orList = (cs) => cs.map((c) => CN[c]).join(' or ');
export function typeName(c) {
  return { file: 'File', pick: 'Pick', build: 'Build', upgrade: 'Upgrade', converter: 'Converter' }[c.type];
}
export function fxText(fx) {
  if (fx.draw) return `draw ${fx.draw} random energy`;
  if (fx.pick) return `pick ${fx.pick} energy from the row`;
  if (fx.token) return `gain ${fx.token} VP token${fx.token > 1 ? 's' : ''}`;
  if (fx.file) return 'do a free File action';
  if (fx.research) return 'do a free Research action';
  if (fx.buildL1) return 'build a Level 1 gizmo for free';
  return '';
}
export function triggerText(c) {
  if (c.type === 'file') return 'When you File';
  if (c.type === 'pick') return `When you pick ${orList(c.on.colors)}`;
  if (c.type === 'build') {
    if (c.on.fromArchive) return 'When you build from your Archive';
    if (c.on.level) return `When you build a Level ${c.on.level} gizmo`;
    return `When you build a ${orList(c.on.colors)} gizmo`;
  }
  return '';
}
export function effectText(c) {
  if (c.fx) return `${triggerText(c)}: ${fxText(c.fx)}.`;
  if (c.up) {
    const u = c.up, bits = [];
    if (u.storage) bits.push(`+${u.storage} energy storage`);
    if (u.file) bits.push(`+${u.file} Archive space`);
    if (u.research) bits.push(`+${u.research} Research draw`);
    if (u.noFile) bits.push('You can no longer File');
    if (u.noResearch) bits.push('You can no longer Research');
    if (u.vpPerEnergy) bits.push('Worth 1 VP per energy you hold at the end');
    if (u.vpPerToken) bits.push('Worth 1 VP per VP token you hold at the end');
    if (u.archiveDiscount) bits.push('Gizmos built from your Archive cost 1 less');
    if (u.researchDiscount) bits.push('Gizmos built straight from Research cost 1 less');
    if (u.l2Discount) bits.push('Level 2 gizmos cost 1 less');
    return bits.join('. ') + '.';
  }
  if (c.conv) {
    const f = c.conv;
    if (f.length === 2 && f[0].from === f[1].from && f[0].to === 'any') return `Use up to 2 ${CN[f[0].from]} as any colour (once per turn).`;
    return f.map((x) => (x.to === 'double' ? `Use 1 ${CN[x.from]} as 2 ${CN[x.from]}` : x.from === 'any' ? 'Use 1 energy as any colour' : `Use 1 ${CN[x.from]} as any colour`)).join('; ') + ' (once per turn).';
  }
  return '';
}
export function cardTitle(c) {
  if (c.start) return 'Starting gizmo';
  return `L${c.level} ${c.color === 'any' ? 'Generic' : CN[c.color]} ${typeName(c)}`;
}
export function costText(c, cost = c.cost) {
  return c.color === 'any' ? `${cost} energy of any colours` : `${cost} ${CN[c.color]}`;
}
const spendText = (s) => COLORS.filter((c) => s[c]).map((c) => `${s[c]} ${CN[c]}`).join(' + ') || 'nothing';

// ---------- player stats ----------
export function stats(p) {
  const s = { storage: START.storage, file: START.file, research: START.research, noFile: false, noResearch: false, archiveDiscount: 0, researchDiscount: 0, l2Discount: 0, vpPerEnergy: 0, vpPerToken: 0 };
  for (const id of p.built) {
    const u = card(id).up;
    if (!u) continue;
    for (const k of ['storage', 'file', 'research', 'archiveDiscount', 'researchDiscount', 'l2Discount', 'vpPerEnergy', 'vpPerToken']) s[k] += u[k] || 0;
    if (u.noFile) s.noFile = true;
    if (u.noResearch) s.noResearch = true;
  }
  return s;
}
export const space = (p) => stats(p).storage - sumRing(p.ring);

// ---------- dispenser / row ----------
function drawRandom(state, rng) {
  const total = COLORS.reduce((a, c) => a + state.dispenser[c], 0);
  if (!total) return null;
  let r = rng.int(total);
  for (const c of COLORS) { if (r < state.dispenser[c]) { state.dispenser[c]--; return c; } r -= state.dispenser[c]; }
  return null;
}
function refillRow(state, rng) {
  while (state.row.length < ROW_SIZE) { const c = drawRandom(state, rng); if (!c) break; state.row.push(c); }
}
function refillSlot(state, level, slot) {
  state.display[level][slot] = state.decks[level].length ? state.decks[level].shift() : null;
}

// ---------- paying for a gizmo ----------
// Each converter card can be used once per turn (both of its formulas if it has two).
// Search: which marbles to spend, then whether converters can turn them into the cost.
// Results repeat a lot (same colour/cost across cards and rollouts), so cache them.
const UNITS_CACHE = new Map();
function bestUnits(tokens, target, forms, need = Infinity) {
  const ck = COLORS.map((c) => tokens[c]).join(',') + target + need + forms.map((f) => f.gid + f.from + f.to).join(';');
  const hit = UNITS_CACHE.get(ck);
  if (hit) return hit;
  if (UNITS_CACHE.size > 20000) UNITS_CACHE.clear();
  const res = bestUnitsSearch(tokens, target, forms, need);
  UNITS_CACHE.set(ck, res);
  return res;
}
function bestUnitsSearch(tokens, target, forms, need) {
  // tokens: {red,yellow,blue,black}; forms: [{gid, from, to}]
  // "Any colour" means the player picks ONE colour at conversion time; the
  // energy then is that colour for every later converter (no wildcards).
  let best = { units: -1, used: [] };
  const value = (t) => (target === 'any' ? COLORS.reduce((a, c) => a + t[c], 0) : t[target]);
  // Memo on (energy counts, SET of converters used): the order they were used
  // in doesn't matter, so permutations are explored once (was exponential).
  const seen = new Set();
  const gidsOf = (mask) => [...new Set(forms.filter((_, i) => mask & (1 << i)).map((f) => f.gid))];
  let done = false;
  const dfs = (t, mask) => {
    if (done) return;
    const key = COLORS.map((c) => t[c]).join(',') + '|' + mask;
    if (seen.has(key)) return;
    seen.add(key);
    const v = value(t);
    if (v > best.units) best = { units: v, used: gidsOf(mask) };
    else if (v === best.units) { const g = gidsOf(mask); if (g.length < best.used.length) best = { units: v, used: g }; }
    if (v >= need) { done = true; return; } // enough to pay: stop (search tries fewer converters first)
    forms.forEach((f, i) => {
      if (mask & (1 << i)) return;
      const m2 = mask | (1 << i);
      const srcs = f.from === 'any' ? COLORS : [f.from];
      for (const src of srcs) {
        if (!t[src]) continue;
        if (f.to === 'double') {
          const n = { ...t }; n[src] += 1; // 1 of a colour becomes 2 of that colour
          dfs(n, m2);
        } else {
          // recolour: never useful for generic costs or for energy already of the target colour
          if (target === 'any' || src === target) continue;
          // only recolour into the cost colour or a colour an unused doubler/recolourer consumes
          const useful = new Set([target]);
          forms.forEach((g, j) => { if (!(m2 & (1 << j)) && g.from !== 'any') useful.add(g.from); });
          for (const to of useful) {
            if (to === src) continue;
            const n = { ...t }; n[src]--; n[to]++;
            dfs(n, m2);
          }
        }
      }
    });
  };
  dfs({ ...tokens }, 0);
  return best;
}

export function effectiveCost(p, c, via) {
  if (via === 'free') return 0;
  const s = stats(p);
  let cost = c.cost;
  if (via === 'archive') cost -= s.archiveDiscount;
  if (via === 'research') cost -= s.researchDiscount;
  if (c.level === 2) cost -= s.l2Discount;
  return Math.max(0, cost);
}

// Returns minimal distinct ways to pay: [{ spend: {red..}, conv: [gid] }]
export function payments(state, pi, cid, via) {
  const p = state.players[pi], c = card(cid), cost = effectiveCost(p, c, via);
  if (cost === 0) return [{ spend: { red: 0, yellow: 0, blue: 0, black: 0 }, conv: [] }];
  const forms = [];
  for (const g of p.built) if (card(g).conv && !state.tc.convUsed.includes(g)) card(g).conv.forEach((f) => forms.push({ gid: g, ...f }));
  const target = c.color, ring = p.ring, found = [];
  const works = (s) => {
    if (!forms.length) return target === 'any' ? sumRing(s) >= cost ? { units: sumRing(s), used: [] } : null : s[target] >= cost ? { units: s[target], used: [] } : null;
    const b = bestUnits(s, target, forms, cost);
    return b.units >= cost ? b : null;
  };
  const rec = (i, s, n) => {
    if (i === COLORS.length) {
      if (!n) return;
      const w = works(s);
      if (!w) return;
      // minimal: dropping any one marble must break it
      for (const col of COLORS) if (s[col] && works({ ...s, [col]: s[col] - 1 })) return;
      found.push({ spend: { ...s }, conv: w.used });
      return;
    }
    const col = COLORS[i];
    for (let k = 0; k <= Math.min(ring[col], cost - n); k++) rec(i + 1, { ...s, [col]: k }, n + k);
  };
  rec(0, { red: 0, yellow: 0, blue: 0, black: 0 }, 0);
  found.sort((a, b) => a.conv.length - b.conv.length || sumRing(a.spend) - sumRing(b.spend));
  return found.slice(0, 5);
}

// Every distinct legal way to pay, for the human payment picker. Unlike
// payments() (kept small for bots), this also lists plain payments that skip
// a converter, so the player decides which energy to keep.
export function allPayments(state, pi, cid, via) {
  const p = state.players[pi], c = card(cid), cost = effectiveCost(p, c, via);
  if (cost === 0) return [{ spend: { red: 0, yellow: 0, blue: 0, black: 0 }, conv: [] }];
  const gids = p.built.filter((g) => card(g).conv && !state.tc.convUsed.includes(g));
  const target = c.color, ring = p.ring, seen = new Map();
  for (let mask = 0; mask < 1 << gids.length; mask++) {
    const sub = gids.filter((_, i) => mask & (1 << i));
    const forms = sub.flatMap((g) => card(g).conv.map((f) => ({ gid: g, ...f })));
    const works = (s) => {
      if (!forms.length) return (target === 'any' ? sumRing(s) : s[target]) >= cost ? { used: [] } : null;
      const b = bestUnits(s, target, forms, cost);
      return b.units >= cost ? b : null;
    };
    const rec = (i, s, n) => {
      if (i === COLORS.length) {
        if (!n) return;
        const w = works(s);
        if (!w || w.used.length !== sub.length) return; // every converter in the subset must be needed
        for (const col of COLORS) if (s[col] && works({ ...s, [col]: s[col] - 1 })) return;
        const key = COLORS.map((x) => s[x]).join(',');
        const prev = seen.get(key);
        if (!prev || prev.conv.length > w.used.length) seen.set(key, { spend: { ...s }, conv: w.used });
        return;
      }
      const col = COLORS[i];
      for (let k = 0; k <= Math.min(ring[col], cost - n); k++) rec(i + 1, { ...s, [col]: k }, n + k);
    };
    rec(0, { red: 0, yellow: 0, blue: 0, black: 0 }, 0);
  }
  return [...seen.values()];
}

// How useful the energy left over after paying is: energy that matches gizmos
// you could build next (Archive first, then the display) counts most.
function energyNeeds(state, pi, skip) {
  const p = state.players[pi], need = { red: 0, yellow: 0, blue: 0, black: 0 }, want = { red: 0, yellow: 0, blue: 0, black: 0 };
  const pool = [...p.archive.map((g) => [g, 2]), ...displayCards(state).map((g) => [g, 1 + 0.25 * (card(g).level - 1)])];
  for (const [g, k] of pool) {
    if (g === skip) continue;
    const c = card(g);
    if (c.color === 'any') continue;
    want[c.color] += k * c.vp / Math.max(1, c.cost) + k * 0.5;
    need[c.color] = Math.max(need[c.color], c.cost);
  }
  return { need, want };
}
export function rankPayments(state, pi, cid, via, list = allPayments(state, pi, cid, via)) {
  const p = state.players[pi], { need, want } = energyNeeds(state, pi, cid);
  const score = (pay) => {
    let v = 0;
    for (const col of COLORS) {
      const left = p.ring[col] - pay.spend[col], useful = Math.min(left, need[col]);
      v += useful * (2 + want[col]) + (left - useful) * 1.5;
    }
    return v - pay.conv.length * 0.4;
  };
  return list.map((pay) => ({ ...pay, score: score(pay) })).sort((a, b) => b.score - a.score);
}
export function findPayment(state, pi, cid, via, spend) {
  if (!spend || typeof spend !== 'object') return null;
  const key = COLORS.map((x) => spend[x] | 0).join(',');
  return allPayments(state, pi, cid, via).find((q) => COLORS.map((x) => q.spend[x]).join(',') === key) || null;
}

function payReason(state, pi, cid, via) {
  const p = state.players[pi], c = card(cid), cost = effectiveCost(p, c, via);
  const have = c.color === 'any' ? sumRing(p.ring) : p.ring[c.color];
  return `Needs ${costText(c, cost)}; you have ${have}${c.color === 'any' ? '' : ` ${CN[c.color]}`}${p.built.some((g) => card(g).conv) ? ' and your converters can’t cover the gap' : ''}.`;
}

// ---------- triggers ----------
function matches(g, ev) {
  const c = card(g);
  if (c.type !== ev.kind) return false;
  if (ev.kind === 'file') return true;
  if (ev.kind === 'pick') return c.on.colors.includes(ev.color);
  if (ev.kind === 'build') {
    if (c.on.fromArchive) return ev.via === 'archive';
    if (c.on.level) return ev.level === c.on.level;
    return ev.color === 'any' || c.on.colors.includes(ev.color);
  }
  return false;
}
function fire(state, pi, ev, exclude) {
  const p = state.players[pi], tc = state.tc;
  for (const g of p.built) if (g !== exclude && !tc.used.includes(g) && !tc.eligible.includes(g) && matches(g, ev)) tc.eligible.push(g);
}

function freshTc() { return { used: [], eligible: [], convUsed: [], picksLeft: 0, pickBy: null }; }

// Decide whether the turn continues with choices or ends.
function continueTurn(state, pi) {
  state.pending = null;
  const opts = chainOptions(state, pi);
  if (opts.some((o) => o.ok && !o.action.end)) state.pending = { pi, type: 'chain', prompt: state.tc.picksLeft ? 'Pick your second energy, or stop.' : 'Use a triggered gizmo, or finish your turn.' };
  else { state.tc.picksLeft = 0; }
}

// ---------- core sub-actions (shared by main actions and triggered effects) ----------
function doFile(state, pi, cid, ctx) {
  const p = state.players[pi], c = card(cid);
  const lv = c.level, slot = state.display[lv].indexOf(cid);
  refillSlot(state, lv, slot);
  p.archive.push(cid);
  ctx.log(`${ctx.who(pi)} filed a ${cardTitle(c)} (${c.vp} VP).`, { sfx: 'build' });
  fire(state, pi, { kind: 'file' });
}
function doPick(state, pi, color, ctx) {
  const p = state.players[pi], i = state.row.indexOf(color);
  state.row.splice(i, 1);
  p.ring[color]++;
  refillRow(state, ctx.rng);
  ctx.log(`${ctx.who(pi)} picked ${CN[color]}.`, { sfx: 'coin' });
  fire(state, pi, { kind: 'pick', color });
}
function doBuild(state, pi, cid, via, pay, ctx) {
  const p = state.players[pi], c = card(cid);
  for (const col of COLORS) { p.ring[col] -= pay.spend[col]; state.dispenser[col] += pay.spend[col]; }
  pay.conv.forEach((g) => state.tc.convUsed.includes(g) || state.tc.convUsed.push(g));
  if (via === 'archive') p.archive.splice(p.archive.indexOf(cid), 1);
  else if (via === 'research') state.pending.cards.splice(state.pending.cards.indexOf(cid), 1);
  else { const slot = state.display[c.level].indexOf(cid); refillSlot(state, c.level, slot); }
  p.built.push(cid);
  const from = via === 'archive' ? ' from the Archive' : via === 'research' ? ' from Research' : via === 'free' ? ' for free' : '';
  ctx.log(`${ctx.who(pi)} built a ${cardTitle(c)}${from}${via === 'free' ? '' : ` for ${spendText(pay.spend)}`} (${c.vp} VP).`, { sfx: 'build' });
  fire(state, pi, { kind: 'build', color: c.color, level: c.level, via }, cid);
}
function doDraw(state, pi, n, ctx) {
  const p = state.players[pi], got = [];
  for (let k = 0; k < n && space(p) > 0; k++) { const c = drawRandom(state, ctx.rng); if (!c) break; p.ring[c]++; got.push(CN[c]); }
  ctx.log(got.length ? `${ctx.who(pi)} drew ${got.join(', ')} from the dispenser.` : `${ctx.who(pi)} had no room to draw energy.`, { sfx: got.length ? 'coin' : null });
}
function startResearch(state, pi, level, ctx, source) {
  const p = state.players[pi], n = Math.min(stats(p).research, state.decks[level].length);
  const cards = state.decks[level].splice(0, n);
  ctx.log(`${ctx.who(pi)} researched ${n} Level ${level} gizmo${n === 1 ? '' : 's'}.`, { sfx: 'link' });
  state.pending = { pi, type: 'resolve', level, cards, prompt: `Research: you may File or Build one of these ${n} Level ${level} gizmos. The rest go to the bottom of the deck.`, source };
}

// ---------- legality helpers ----------
function canFile(state, pi) {
  const p = state.players[pi], s = stats(p);
  if (s.noFile) return no('One of your Upgrades stops you from Filing for the rest of the game.');
  if (p.archive.length >= s.file) return no(`Your Archive is full (${p.archive.length}/${s.file}). Build from it or get an Upgrade with Archive space.`);
  return { ok: true };
}
function canPick(state, pi) {
  const p = state.players[pi], s = stats(p);
  if (!state.row.length) return no('The energy row is empty.');
  if (sumRing(p.ring) >= s.storage) return no(`Your energy storage is full (${s.storage}). Spend some by building, or get an Upgrade with more storage.`);
  return { ok: true };
}
function canResearch(state, pi, level) {
  const p = state.players[pi], s = stats(p);
  if (s.noResearch) return no('One of your Upgrades stops you from Researching for the rest of the game.');
  if (!state.decks[level].length) return no(`The Level ${level} deck is empty.`, true);
  return { ok: true };
}

const displayCards = (state) => [1, 2, 3].flatMap((lv) => state.display[lv].filter((x) => x != null));

function buildOptions(state, pi, sources, group, actionType, extra = {}) {
  const out = [];
  for (const { cid, via } of sources) {
    const c = card(cid), pays = payments(state, pi, cid, via);
    const eff = effectiveCost(state.players[pi], c, via);
    const where = via === 'archive' ? ' (Archive)' : via === 'research' ? ' (Research)' : '';
    if (!pays.length) {
      out.push({ action: { type: actionType, op: 'build', cid, via, pay: 0, ...extra }, ok: false, reason: payReason(state, pi, cid, via), group, label: `${cardTitle(c)}${where}`, targets: [`c:${cid}`] });
      continue;
    }
    pays.forEach((pay, k) => out.push({
      action: { type: actionType, op: 'build', cid, via, pay: k, ...extra }, ok: true, group, targets: [`c:${cid}`],
      label: `${cardTitle(c)}${where}: ${c.vp} VP`,
      tap: eff === 0 ? 'Build it for free' : `Build it: pay ${spendText(pay.spend)}`,
      tapDetail: pay.conv.length ? `Using ${pay.conv.map((g) => cardTitle(card(g))).join(', ')}` : '',
      detail: `${eff === 0 ? 'Free' : `Pay ${spendText(pay.spend)}`}${pay.conv.length ? ` using ${pay.conv.map((g) => cardTitle(card(g))).join(', ')}` : ''}. ${effectText(c)}`,
    }));
  }
  return out;
}

function chainOptions(state, pi) {
  const p = state.players[pi], tc = state.tc, out = [], G = 'Chain reaction';
  const pickOpts = (gid) => {
    const chk = canPick(state, pi);
    if (!chk.ok) return [{ action: { type: 'chain', gid, op: 'pick' }, ok: false, reason: chk.reason, group: G, label: 'Pick energy', targets: [] }];
    return [...new Set(state.row)].map((col) => ({ action: { type: 'chain', gid, op: 'pick', color: col }, ok: true, group: G, label: `Pick ${CN[col]}`, detail: gid != null ? `Using ${cardTitle(card(gid))}` : 'Second pick', targets: [`e:${col}`, ...(gid != null ? [`c:${gid}`] : [])] }));
  };
  if (tc.picksLeft > 0) {
    out.push(...pickOpts(null));
    out.push({ action: { type: 'chain', end: true }, ok: true, group: G, label: 'Skip the second pick' });
    return out;
  }
  for (const gid of tc.eligible) {
    const c = card(gid), fx = c.fx, src = cardTitle(c);
    if (fx.draw) {
      const ok = space(p) > 0;
      out.push({ action: { type: 'chain', gid, op: 'draw' }, ok, reason: ok ? undefined : 'Your energy storage is full, so there is nothing to draw into.', group: G, label: `Draw ${fx.draw} random energy`, detail: `Using ${src}`, targets: [`c:${gid}`] });
    } else if (fx.token) out.push({ action: { type: 'chain', gid, op: 'token' }, ok: true, group: G, label: `Take ${fx.token} VP token${fx.token > 1 ? 's' : ''}`, detail: `Using ${src}`, targets: [`c:${gid}`] });
    else if (fx.pick) out.push(...pickOpts(gid).map((o) => ({ ...o, label: fx.pick > 1 ? `${o.label} (1 of 2)` : o.label })));
    else if (fx.file) {
      const chk = canFile(state, pi);
      if (!chk.ok) out.push({ action: { type: 'chain', gid, op: 'file' }, ok: false, reason: chk.reason, group: G, label: 'Free File', targets: [] });
      else displayCards(state).forEach((cid) => out.push({ action: { type: 'chain', gid, op: 'file', cid }, ok: true, group: G, label: `File ${cardTitle(card(cid))} (${card(cid).vp} VP)`, tap: 'File it (free, from your chain)', detail: `Free File using ${src}`, targets: [`c:${cid}`] }));
    } else if (fx.research) {
      [1, 2, 3].forEach((lv) => { const chk = canResearch(state, pi, lv); out.push({ action: { type: 'chain', gid, op: 'research', level: lv }, ok: chk.ok, reason: chk.reason, minor: chk.minor, group: G, label: `Research Level ${lv}`, detail: `Free Research using ${src}`, targets: [`deck:${lv}`] }); });
    } else if (fx.buildL1) {
      const srcs = [...state.display[1].filter((x) => x != null).map((cid) => ({ cid, via: 'free' })), ...p.archive.filter((x) => card(x).level === 1).map((cid) => ({ cid, via: 'free', arch: true }))];
      srcs.forEach(({ cid, arch }) => out.push({ action: { type: 'chain', gid, op: 'build', cid, via: 'free', arch: !!arch, pay: 0 }, ok: true, group: G, label: `Free build: ${cardTitle(card(cid))}${arch ? ' (Archive)' : ''}`, tap: 'Build it for free', tapDetail: `Using ${src}`, detail: effectText(card(cid)), targets: [`c:${cid}`] }));
      if (!srcs.length) out.push({ action: { type: 'chain', gid, op: 'build' }, ok: false, reason: 'No Level 1 gizmo is available to build.', group: G, label: 'Free Level 1 build', targets: [] });
    }
  }
  out.push({ action: { type: 'chain', end: true }, ok: true, group: G, label: tc.eligible.length ? 'Finish turn (skip the rest)' : 'Finish turn' });
  return out;
}

function resolveOptions(state, pi) {
  const P = state.pending, out = [], G = 'Research';
  const f = canFile(state, pi);
  P.cards.forEach((cid) => out.push({ action: { type: 'resolve', op: 'file', cid }, ok: f.ok, reason: f.reason, group: G, label: `File ${cardTitle(card(cid))} (${card(cid).vp} VP)`, tap: 'File it into your Archive', detail: effectText(card(cid)), targets: [`c:${cid}`] }));
  out.push(...buildOptions(state, pi, P.cards.map((cid) => ({ cid, via: 'research' })), G, 'resolve'));
  out.push({ action: { type: 'resolve', op: 'none' }, ok: true, group: G, label: 'Take nothing', detail: 'All the drawn gizmos go to the bottom of the deck.' });
  return out;
}

function mainOptions(state, pi) {
  const p = state.players[pi], out = [];
  const f = canFile(state, pi);
  displayCards(state).forEach((cid) => out.push({ action: { type: 'file', cid }, ok: f.ok, reason: f.reason, group: 'File', label: `${cardTitle(card(cid))} (${card(cid).vp} VP)`, tap: 'File it into your Archive', detail: effectText(card(cid)), targets: [`c:${cid}`] }));
  const pk = canPick(state, pi);
  if (!pk.ok) out.push({ action: { type: 'pick' }, ok: false, reason: pk.reason, group: 'Pick', label: 'Pick energy' });
  else [...new Set(state.row)].forEach((col) => out.push({ action: { type: 'pick', color: col }, ok: true, group: 'Pick', label: `Pick ${CN[col]}`, targets: [`e:${col}`] }));
  const srcs = [...displayCards(state).map((cid) => ({ cid, via: 'display' })), ...p.archive.map((cid) => ({ cid, via: 'archive' }))];
  out.push(...buildOptions(state, pi, srcs, 'Build', 'build'));
  [1, 2, 3].forEach((lv) => { const chk = canResearch(state, pi, lv); out.push({ action: { type: 'research', level: lv }, ok: chk.ok, reason: chk.reason, minor: chk.minor, group: 'Research', label: `Research Level ${lv}`, detail: chk.ok ? `Draw ${Math.min(stats(p).research, state.decks[lv].length)}, then you may File or Build one` : '', targets: [`deck:${lv}`] }); });
  if (!out.some((o) => o.ok)) out.push({ action: { type: 'pass' }, ok: true, group: 'Pass', label: 'Pass (no legal action)' });
  return out;
}

// ---------- the definition ----------
export const rules = {
  id: 'gizmos',
  name: 'Gizmos',
  schema: 1,
  minPlayers: 2,
  maxPlayers: 4,
  noHand: true,
  directTap: true,
  tapPrompt: 'Tap an energy to pick it, a gizmo to build or file it, or a deck to research.',
  sheetFor: (t, opts) => t.startsWith('c:') && opts[0].action.type !== 'chain',
  botWidth: { root: 8, followUp: 4 },
  botDepth: 2,

  setup(state, { rng, log, who }) {
    state.dispenser = Object.fromEntries(COLORS.map((c) => [c, MARBLES_PER_COLOR]));
    state.decks = { 1: rng.shuffle(LEVEL_IDS[1].slice()), 2: rng.shuffle(LEVEL_IDS[2].slice()), 3: rng.shuffle(LEVEL_IDS[3].slice()).slice(0, LEVEL3_IN_GAME) };
    state.display = {};
    for (const lv of [1, 2, 3]) state.display[lv] = state.decks[lv].splice(0, DISPLAY[lv]);
    state.row = [];
    refillRow(state, rng);
    state.players.forEach((p, i) => { p.ring = { red: 0, yellow: 0, blue: 0, black: 0 }; p.tokens = 0; p.archive = []; p.built = [LEVEL_IDS[0][i]]; });
    state.order = rng.shuffle(state.players.map((_, i) => i));
    state.turn = 0; state.endTriggered = false; state.finished = false;
    state.tc = freshTc();
    log(`Turn order was drawn at random: ${state.order.map(who).join(', ')}.`);
  },

  currentPlayer: (state) => state.order[state.turn % state.order.length],

  actions: {
    file: {
      check(state, pi, { cid }) {
        const f = canFile(state, pi); if (!f.ok) return f;
        if (!displayCards(state).includes(cid)) return no('That gizmo is not in the display.', true);
        return { ok: true };
      },
      apply(state, pi, { cid }, ctx) { doFile(state, pi, cid, ctx); continueTurn(state, pi); },
    },
    pick: {
      check(state, pi, { color }) {
        const k = canPick(state, pi); if (!k.ok) return k;
        if (!state.row.includes(color)) return no(`There is no ${CN[color] || 'such'} energy in the row.`, true);
        return { ok: true };
      },
      apply(state, pi, { color }, ctx) { doPick(state, pi, color, ctx); continueTurn(state, pi); },
    },
    build: {
      check(state, pi, { cid, via, pay, spend }) {
        const p = state.players[pi];
        if (via === 'archive' ? !p.archive.includes(cid) : !displayCards(state).includes(cid)) return no('That gizmo is not available to build.', true);
        if (spend) { const q = findPayment(state, pi, cid, via, spend); return q ? { ok: true, pay: q } : no('That energy doesn’t pay for this gizmo exactly.'); }
        const pays = payments(state, pi, cid, via);
        if (!pays[pay]) return no(payReason(state, pi, cid, via));
        return { ok: true, pay: pays[pay] };
      },
      apply(state, pi, { cid, via }, ctx, c) { doBuild(state, pi, cid, via, c.pay, ctx); continueTurn(state, pi); },
    },
    research: {
      check: (state, pi, { level }) => canResearch(state, pi, level),
      apply(state, pi, { level }, ctx) { startResearch(state, pi, level, ctx, 'action'); },
    },
    pass: {
      check: (state, pi) => (mainOptions(state, pi).some((o) => o.ok && o.action.type !== 'pass') ? no('You have a legal action, so you cannot pass.') : { ok: true }),
      apply(state, pi, a, ctx) { ctx.log(`${ctx.who(pi)} could not act and passed.`); },
    },
    resolve: {
      pendingOnly: true,
      check(state, pi, a) {
        const P = state.pending;
        if (a.op === 'none') return { ok: true };
        if (!P.cards.includes(a.cid)) return no('That gizmo was not drawn.', true);
        if (a.op === 'file') return canFile(state, pi);
        if (a.op === 'build' && a.spend) { const q = findPayment(state, pi, a.cid, 'research', a.spend); return q ? { ok: true, pay: q } : no('That energy doesn’t pay for this gizmo exactly.'); }
        if (a.op === 'build') { const pays = payments(state, pi, a.cid, 'research'); return pays[a.pay] ? { ok: true, pay: pays[a.pay] } : no(payReason(state, pi, a.cid, 'research')); }
        return no('Choose File, Build or take nothing.');
      },
      apply(state, pi, a, ctx, c) {
        const P = state.pending;
        if (a.op === 'file') {
          P.cards.splice(P.cards.indexOf(a.cid), 1);
          state.players[pi].archive.push(a.cid);
          ctx.log(`${ctx.who(pi)} filed a ${cardTitle(card(a.cid))} from Research (${card(a.cid).vp} VP).`, { sfx: 'build' });
          fire(state, pi, { kind: 'file' });
        } else if (a.op === 'build') doBuild(state, pi, a.cid, 'research', c.pay, ctx);
        else ctx.log(`${ctx.who(pi)} took nothing from Research.`);
        state.decks[P.level].push(...P.cards);
        continueTurn(state, pi);
      },
    },
    chain: {
      pendingOnly: true,
      check(state, pi, a) {
        if (a.end) return { ok: true };
        const o = chainOptions(state, pi).find((x) => JSON.stringify(x.action) === JSON.stringify(a));
        if (!o) return no('That effect is not available now.', true);
        if (!o.ok) return no(o.reason);
        if (a.op === 'build' && a.via === 'free') return { ok: true, pay: payments(state, pi, a.cid, 'free')[0] };
        return { ok: true };
      },
      apply(state, pi, a, ctx, c) {
        const tc = state.tc;
        if (a.end) { tc.eligible = []; tc.picksLeft = 0; state.pending = null; return; }
        if (a.gid != null) { tc.eligible.splice(tc.eligible.indexOf(a.gid), 1); tc.used.push(a.gid); }
        const fx = a.gid != null ? card(a.gid).fx : { pick: 1 };
        if (a.gid == null) tc.picksLeft = 0;
        if (a.op === 'draw') doDraw(state, pi, fx.draw, ctx);
        else if (a.op === 'token') { state.players[pi].tokens += fx.token; ctx.log(`${ctx.who(pi)} took ${fx.token} VP token${fx.token > 1 ? 's' : ''}.`, { sfx: 'sell' }); }
        else if (a.op === 'pick') { doPick(state, pi, a.color, ctx); if (a.gid != null && fx.pick > 1) tc.picksLeft = fx.pick - 1; }
        else if (a.op === 'file') doFile(state, pi, a.cid, ctx);
        else if (a.op === 'research') { startResearch(state, pi, a.level, ctx, 'chain'); return; }
        else if (a.op === 'build') {
          const p = state.players[pi];
          if (a.arch) { p.archive.splice(p.archive.indexOf(a.cid), 1); p.built.push(a.cid); ctx.log(`${ctx.who(pi)} built a ${cardTitle(card(a.cid))} from the Archive for free (${card(a.cid).vp} VP).`, { sfx: 'build' }); fire(state, pi, { kind: 'build', color: card(a.cid).color, level: 1, via: 'archive' }, a.cid); }
          else doBuild(state, pi, a.cid, 'free', c.pay, ctx);
        }
        continueTurn(state, pi);
      },
    },
  },

  options(state, pi) {
    if (state.pending?.type === 'chain') return chainOptions(state, pi);
    if (state.pending?.type === 'resolve') return resolveOptions(state, pi);
    return mainOptions(state, pi);
  },

  afterAction(state, pi, action, ctx) {
    const p = state.players[pi];
    const l3 = p.built.filter((g) => card(g).level === 3).length;
    if (!state.endTriggered && (l3 >= END.level3 || p.built.length >= END.total)) {
      state.endTriggered = true;
      ctx.log(`${ctx.who(pi)} built ${l3 >= END.level3 ? 'a 4th Level 3 gizmo' : 'a 16th gizmo'}. The game ends once everyone has had the same number of turns.`, { kind: 'end', sfx: 'end' });
    }
    state.tc = freshTc();
    state.turn++;
    if (state.endTriggered && state.turn % state.order.length === 0) state.finished = true;
  },

  isOver: (state) => !!state.finished,

  score(state, pi) {
    const p = state.players[pi], s = stats(p);
    const giz = p.built.reduce((a, g) => a + card(g).vp, 0);
    const energy = sumRing(p.ring);
    const bonus = s.vpPerEnergy * energy + s.vpPerToken * p.tokens;
    const breakdown = { Gizmos: giz, Tokens: p.tokens };
    if (bonus) breakdown.Bonus = bonus;
    return { total: giz + p.tokens + bonus, breakdown, tiebreak: [p.built.length, energy, state.order.indexOf(pi)] };
  },

  // Projected final score for bots: banked points plus the value of energy,
  // archived cards and an engine that will keep paying for the rest of the game.
  // Weights tuned by self-play (scripts/tune.mjs).
  W: { e0: 0.35, e1: 0.35, arch: 0.35, tok: 1.2, pick: 0.9, draw: 0.7, act: 1.0, conv: 0.8, stor: 0.25, file: 0.4, res: 0.15, disc: 0.8, eng: 3, l3: 0, cnt: 0 },
  evaluate(state, pi) {
    const W = this.W, p = state.players[pi], s = stats(p), sc = this.score(state, pi);
    const prog = Math.max(...state.players.map((q) => Math.max(q.built.filter((g) => card(g).level === 3).length / END.level3, q.built.length / END.total)));
    const left = state.finished ? 0 : Math.max(0, 1 - prog); // 1 = start, 0 = end
    const energy = sumRing(p.ring);
    let v = sc.total + energy * (W.e0 + W.e1 * left);
    v += p.archive.reduce((a, g) => a + card(g).vp, 0) * W.arch * left;
    let engine = 0;
    for (const g of p.built) {
      const c = card(g);
      if (c.fx) engine += c.fx.token ? W.tok * c.fx.token : c.fx.pick ? W.pick * c.fx.pick : c.fx.draw ? W.draw * c.fx.draw : W.act;
      if (c.conv) engine += W.conv * c.conv.length;
    }
    engine += (s.storage - START.storage) * W.stor + (s.file - START.file) * W.file + (s.research - START.research) * W.res;
    engine += (s.archiveDiscount + s.researchDiscount + s.l2Discount) * W.disc;
    v += engine * W.eng * left;
    // pacing: count of gizmos (pushes toward the 16 trigger) and Level 3s
    v += W.cnt * p.built.length * left + W.l3 * p.built.filter((g) => card(g).level === 3).length * left;
    return v;
  },

  // Bots must not see deck order or future dispenser draws.
  determinize(state, pi) {
    for (const lv of [1, 2, 3]) {
      const d = state.decks[lv];
      for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    }
    state.seed = (Math.random() * 2 ** 32) >>> 0;
    return state;
  },

  invariants(state) {
    const bad = [];
    for (const c of COLORS) {
      const n = state.dispenser[c] + state.row.filter((x) => x === c).length + state.players.reduce((a, p) => a + p.ring[c], 0);
      if (n !== MARBLES_PER_COLOR) bad.push(`${c} marbles total ${n}`);
      if (state.dispenser[c] < 0) bad.push(`${c} dispenser negative`);
    }
    state.players.forEach((p, i) => {
      const s = stats(p);
      if (sumRing(p.ring) > s.storage) bad.push(`seat ${i} over storage`);
      COLORS.forEach((c) => p.ring[c] < 0 && bad.push(`seat ${i} negative ${c}`));
      if (!s.noFile && p.archive.length > s.file) bad.push(`seat ${i} archive over limit`);
    });
    const all = [...state.decks[1], ...state.decks[2], ...state.decks[3], ...displayCards(state), ...state.players.flatMap((p) => [...p.archive, ...p.built]), ...(state.pending?.cards || [])];
    if (new Set(all).size !== all.length) bad.push('a card is in two places');
    return bad;
  },

  coach(state, pi) {
    const tips = [], p = state.players[pi], s = stats(p);
    if (state.pending) return tips;
    const opts = mainOptions(state, pi).filter((o) => o.ok);
    const builds = opts.filter((o) => o.group === 'Build');
    const best = builds.sort((a, b) => card(b.action.cid).vp - card(a.action.cid).vp)[0];
    if (best) tips.push({ id: 'build-' + best.action.cid, pri: 7, text: `You can build ${best.label.split(':')[0]} now for ${card(best.action.cid).vp} VP.` });
    if (space(p) <= 0) tips.push({ id: 'full', pri: 8, text: 'Your storage is full: build something, or File/Research instead of Picking.' });
    if (!p.built.some((g) => card(g).type === 'converter') && state.turn > state.order.length * 2) tips.push({ id: 'conv', pri: 4, text: 'A Converter lets energy of the wrong colour pay for gizmos.' });
    if (p.archive.length === 0 && !s.noFile) tips.push({ id: 'file', pri: 3, text: 'Filing reserves a gizmo you want and fires your starting gizmo (draw 1 energy).' });
    const l3 = p.built.filter((g) => card(g).level === 3).length;
    if (l3 >= 2) tips.push({ id: 'l3-' + l3, pri: 6, text: `You have ${l3} Level 3 gizmos; the 4th one ends the game.` });
    // Advice from strategy guides (BGA tips page and forum, CardsRealm)
    const mine = (t) => p.built.filter((g) => card(g).type === t);
    const myTurns = Math.floor(state.turn / state.order.length);
    if (myTurns <= 4 && !mine('build').length) {
      const bp = displayCards(state).find((g) => card(g).type === 'build' && card(g).fx?.pick);
      if (bp) tips.push({ id: 'guide-buildpick', pri: 5, text: `Strong players start with "Build → pick" gizmos (like the ${cardTitle(card(bp))}); then "Pick → draw". "File → pick" is the weakest engine.` });
    }
    const myBuildColors = new Set(mine('build').flatMap((g) => card(g).on?.colors || []));
    const syn = builds.find((o) => myBuildColors.has(card(o.action.cid).color));
    if (syn) tips.push({ id: 'guide-syn-' + syn.action.cid, pri: 6, text: `Building the ${cardTitle(card(syn.action.cid))} fires your matching Build gizmos. Stacking one colour is how engines snowball.` });
    if (myTurns >= 4 && mine('upgrade').length === 0) tips.push({ id: 'guide-upg', pri: 4, text: 'Experienced players get at least two Upgrades, early: more storage keeps your engine from stalling.' });
    if (myTurns <= 6 && !mine('converter').length) tips.push({ id: 'guide-conv1', pri: 3, text: 'Cheap Level 1 converters are among the best early buys: they let almost any energy pay.' });
    if (p.archive.length >= 2) tips.push({ id: 'guide-file', pri: 4, text: 'Building usually beats filing: every build also moves you toward the 16-gizmo finish.' });
    const most = Math.max(...state.players.map((q) => q.built.length));
    if (most >= 13 && !state.endTriggered) tips.push({ id: 'guide-pace-' + most, pri: 7, text: `Someone has ${most} gizmos. The game ends at 16, and whoever builds the 16th usually wins. Check who gets the last turn.` });
    const scores = state.players.map((_, i) => this.score(state, i).total), me = scores[pi], top = Math.max(...scores.filter((_, i) => i !== pi));
    if (most >= 11 && me < top - 6 && !s.noResearch) tips.push({ id: 'guide-behind-' + most, pri: 6, text: 'Behind late? Research Level 3 for a big finisher rather than small builds.' });
    return tips;
  },
};

export { card, sumRing, displayCards, cap };
