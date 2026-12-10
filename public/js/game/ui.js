// Presentation for Gizmos. Original look: a "workbench blueprint" style.
// The board is HTML (not SVG) so cards reflow on a phone. Elements carry
// data-tip (tap for details) and data-target (tap to act, when highlighted).
import { CARDS, COLORS, COLOR_NAME as CN, ROW_SIZE } from './data.js';
import { rules, stats, effectText, cardTitle, effectiveCost, payments, allPayments, rankPayments, sumRing, triggerText, fxText } from './rules.js';
import { currentPlayer } from '../core/engine.js';

const costText2 = (c, n) => (c.color === 'any' ? `${n} energy of any colours` : `${n} ${CN[c.color]}`);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const card = (id) => CARDS[id];
const dot = (c, cls = '') => `<i class="en ${c}${cls ? ' ' + cls : ''}"></i>`;
const dots = (cs) => cs.map((c) => dot(c)).join('<b class="or">/</b>');

export const themes = [{ id: 'blueprint', name: 'Blueprint' }, { id: 'workshop', name: 'Workshop' }];

// Compact card-face effect with energy symbols.
function face(c) {
  if (c.start) return `<span class="fx">File → draw 1</span>`;
  const fx = c.fx;
  const res = fx ? (fx.draw ? `draw ${fx.draw}` : fx.pick ? `pick ${fx.pick}` : fx.token ? `+${fx.token} VP` : fx.file ? 'File' : fx.research ? 'Research' : 'build L1 free') : '';
  if (c.type === 'file') return `<span class="fx">File → ${res}</span>`;
  if (c.type === 'pick') return `<span class="fx">Pick ${dots(c.on.colors)} → ${res}</span>`;
  if (c.type === 'build') {
    const trig = c.on.fromArchive ? 'from Archive' : c.on.level ? `L${c.on.level}` : dots(c.on.colors);
    return `<span class="fx">Build ${trig} → ${res}</span>`;
  }
  if (c.up) {
    const u = c.up, b = [];
    if (u.storage) b.push(`+${u.storage} store`);
    if (u.file) b.push(`+${u.file} archive`);
    if (u.research) b.push(`+${u.research} research`);
    if (u.noFile) b.push('no more File');
    if (u.noResearch) b.push('no more Research');
    if (u.vpPerEnergy) b.push('1 VP / energy');
    if (u.vpPerToken) b.push('1 VP / token');
    if (u.archiveDiscount) b.push('Archive builds −1');
    if (u.researchDiscount) b.push('Research builds −1');
    if (u.l2Discount) b.push('L2 builds −1');
    return `<span class="fx">${b.join(' · ')}</span>`;
  }
  if (c.conv) {
    const f = c.conv;
    if (f.length === 2 && f[0].from === f[1].from && f[0].to === 'any') return `<span class="fx">${dot(f[0].from)}${dot(f[0].from)} → any</span>`;
    return `<span class="fx">${f.map((x) => (x.to === 'double' ? `${dot(x.from)} → ${dot(x.from)}${dot(x.from)}` : `${x.from === 'any' ? dot('any') : dot(x.from)} → any`)).join(' ')}</span>`;
  }
  return '';
}
const TYPE_NAME = { file: 'File', pick: 'Pick', build: 'Build', upgrade: 'Upgrade', converter: 'Converter' };
// All artwork comes from the supplied pack (img/art). Game values are always
// rendered as live text on top of it.
const ART = 'img/art/';
const img = (f, alt = '', cls = '') => `<img src="${ART}${f}" alt="${esc(alt)}"${cls ? ` class="${cls}"` : ''}${alt ? '' : ' aria-hidden="true"'} draggable="false">`;
// Decorative only: three illustrations are supplied, rotated by card id. They don't encode rules.
const illo = (c) => `invention-0${(c.id % 3) + 1}.png`;
const HEADER = { upgrade: 'header-upgrades.png', converter: 'header-converters.png', file: 'header-file.png', pick: 'header-pick.png', build: 'header-build.png' };

function cardHTML(cid, { hi, tap, can, glow, small, viewer, state } = {}) {
  const c = card(cid);
  const cost = viewer != null && state && !c.start ? effectiveCost(state.players[viewer], c, 'display') : c.cost;
  const pips = c.start ? '' : c.color === 'any' ? `<span class="cost any">${dot('any')}<b>${cost}</b><small>any</small></span>` : `<span class="cost">${Array.from({ length: c.cost }, (_, k) => dot(c.color, k >= cost ? 'off' : '')).join('')}</span>`;
  const target = hi || tap;
  const name = `${cardTitle(c)}${c.vp ? `, ${c.vp} VP` : ''}`;
  const plate = c.start ? '<span class="plate splate">S</span>' : img(`plate-L${c.level}.png`, `Level ${c.level}`, 'plate');
  return `<div class="gz e-${c.color}${hi ? ' hi' : ''}${can ? ' can' : ''}${glow ? ' glow' : ''}${small ? ' sm' : ''}" data-energy="${c.color}" data-tip="c:${cid}"${target ? ` data-target="c:${cid}" tabindex="0" role="button" aria-label="${esc(name)}"` : ''}>
    <div class="gtop">${plate}${img(`type-${c.type}.png`, TYPE_NAME[c.type], 'tyi')}${c.vp ? `<span class="vpm" title="${c.vp} VP"><b>${c.vp}</b></span>` : ''}</div>
    <div class="gbody">${small ? '' : img(illo(c), '', 'illo')}<div class="gtext">${face(c)}${small ? '' : `<div class="gbot">${pips}</div>`}</div></div>${can ? '<span class="canb">Build</span>' : ''}</div>`;
}

function ringHTML(p, s) {
  return `<span class="ring" aria-label="Energy ${sumRing(p.ring)} of ${s.storage}">${COLORS.map((c) => `<span class="rc" title="${CN[c]}">${dot(c)}<b>${p.ring[c]}</b></span>`).join('')}<span class="lim">${sumRing(p.ring)}/${s.storage}</span></span>`;
}

const GROUPS = [['upgrade', 'Upgrades'], ['converter', 'Converters'], ['file', 'File'], ['pick', 'Pick'], ['build', 'Build']];

function machineHTML(state, pi, viewer, highlight, F = () => ({})) {
  const p = state.players[pi], s = stats(p), tc = state.tc, cp = currentPlayer(rules, state);
  const glow = (g) => cp === pi && state.pending?.type === 'chain' && tc.eligible.includes(g);
  const stations = GROUPS.map(([t, name]) => {
    const ids = p.built.filter((g) => card(g).type === t);
    return `<div class="ws ws-${t}${ids.length ? '' : ' empty'}"><div class="wstitle">${img(HEADER[t], name, 'whead')}${ids.length ? `<span class="wsn">${ids.length}</span>` : '<span class="wsnone">None yet</span>'}</div>${ids.length ? `<div class="mcards">${ids.map((g) => cardHTML(g, { tap: highlight.has(`c:${g}`), glow: glow(g), small: true })).join('')}</div>` : ''}</div>`;
  }).join('');
  const arch = p.archive.length ? p.archive.map((g) => cardHTML(g, { ...F(`c:${g}`), viewer: pi, state })).join('') : '<span class="wsempty">Empty</span>';
  const limits = `Archive ${p.archive.length}/${s.noFile ? '–' : s.file} · Research ${s.noResearch ? '–' : s.research}`;
  const title = pi === viewer ? img('header-machine.png', 'Your machine', 'hmachine') : `<span class="plaque">${esc(state.players[pi].name)}</span>`;
  return `<section class="mine pc${pi}"><div class="mhead">${title}<div class="mstats">${limits}<span class="toks">${img('vp-token.png', '', 'tokimg')}${p.tokens} VP in tokens</span></div><div class="inv">${ringHTML(p, s)}</div></div>
    <div class="arch"><div class="archlabel">${img('icon-archive.png', '', 'aicon')}Archive</div><div class="acards">${arch}</div></div>
    <div class="machine">${stations}</div></section>`;
}

export function board(state, viewer, { highlight = new Set(), theme = 'blueprint', opts = [], banner = null } = {}) {
  const me = viewer != null && viewer >= 0 ? viewer : 0;
  // Pulse only during chain reactions and Research choices; on a normal turn
  // everything is simply tappable and affordable gizmos wear a "Build" tag.
  const pend = !!state.pending;
  const canBuild = new Set(opts.filter((o) => o.action.op === 'build' || o.action.type === 'build').map((o) => 'c:' + o.action.cid));
  const F = (id) => ({ tap: highlight.has(id), hi: pend && highlight.has(id), can: canBuild.has(id) });
  const cp = currentPlayer(rules, state);
  const strip = (state.order || []).map((i) => {
    const p = state.players[i], sc = rules.score(state, i);
    return `<div class="sp pc${i}${!state.over && cp === i ? ' now' : ''}" data-tip="p:${i}"><b>${esc(i === me && state.players.filter((q) => !q.bot).length === 1 ? 'You' : p.name.split(' ')[0])}</b><span>${sc.total} VP · ${p.built.length}/16 · L3 ${p.built.filter((g) => card(g).level === 3).length}/4</span></div>`;
  }).join('');
  const row = state.row.map((c) => { const t = highlight.has(`e:${c}`); return `<button type="button" class="marble ${c}${pend && t ? ' hi' : ''}" data-energy="${c}" data-tip="e:${c}"${t ? ` data-target="e:${c}"` : ' tabindex="-1"'} aria-label="${CN[c]} energy"></button>`; }).join('')
    + Array.from({ length: Math.max(0, ROW_SIZE - state.row.length) }, () => '<span class="marble empty" aria-hidden="true"></span>').join('');
  const disp = COLORS.reduce((a, c) => a + state.dispenser[c], 0);
  let research = '';
  if (state.pending?.type === 'resolve') {
    const P = state.pending;
    research = P.pi === me
      ? `<section class="research"><div class="shead"><span class="plaque">${img('icon-research.png', '', 'aicon')}Research · Level ${P.level}</span><span class="sub">File or Build one</span></div><div class="rcards">${P.cards.map((cid) => cardHTML(cid, { ...F(`c:${cid}`), viewer: me, state })).join('')}</div></section>`
      : `<section class="research"><div class="sub">${img('icon-research.png', '', 'aicon')} ${esc(state.players[P.pi].name)} is looking at ${P.cards.length} researched gizmos…</div></section>`;
  }
  const levels = [3, 2, 1].map((lv) => { const t = highlight.has(`deck:${lv}`); return `<div class="lrow"><div class="deck l${lv}${t ? ' tap' : ''}" data-tip="deck:${lv}"${t ? ` data-target="deck:${lv}" tabindex="0" role="button" aria-label="Research Level ${lv} deck, ${state.decks[lv].length} left"` : ''}><b>L${lv}</b><span>${state.decks[lv].length}</span></div><div class="lcards n${state.display[lv].length}">${state.display[lv].map((cid) => (cid == null ? '<div class="gz gone" aria-hidden="true"></div>' : cardHTML(cid, { ...F(`c:${cid}`), viewer: me, state }))).join('')}</div></div>`; }).join('');
  const others = state.order.filter((i) => i !== me).map((i) => machineHTML(state, i, me, new Set())).join('');
  const turnTxt = banner ? esc(banner) : state.over ? 'Game over' : cp === me && !state.players[me].bot ? (state.pending?.type === 'chain' ? 'Your turn: chain reaction!' : state.pending?.type === 'resolve' ? 'Your turn: choose from Research' : 'Your turn') : `${esc(state.players[cp].name)} is playing…`;
  return `<div class="gboard theme-${theme}">
    ${['tl', 'tr', 'bl', 'br'].map((k) => img('corner.png', '', `corner ${k}`)).join('')}
    <div class="top">
      <div class="globe" data-tip="disp">${img('disp-globe.png', '', 'globeimg')}<span class="dcount" aria-label="Dispenser: ${disp} energy left">${disp}</span></div>
      <div class="topmain">
        <div class="banner${cp === me && !state.over ? ' mine' : ''}"><span>${turnTxt}${state.endTriggered && !state.over ? ' · <b>final round</b>' : ''}</span></div>
        <div class="strip">${strip}</div>
        <div class="tlabel"><span>Energy row · dispenser ${disp}</span></div>
        <div class="tube">${img('tube-left.png', '', 'tl')}<div class="tm"><div class="marbles">${row}</div></div>${img('tube-right.png', '', 'tr')}</div>
      </div>
    </div>
    ${research}
    <div class="display">${levels}</div>
    ${machineHTML(state, me, me, highlight, F)}
    <details class="opp"${globalThis.__oppOpen ? ' open' : ''}><summary>Opponents' machines</summary>${others}</details>
  </div>`;
}

export function tooltip(state, id, viewer) {
  const me = viewer != null && viewer >= 0 ? viewer : null;
  if (id.startsWith('e:')) {
    const c = id.slice(2);
    return `<b>${CN[c]} energy</b><div>Pick it to add it to your storage. ${state.row.filter((x) => x === c).length} in the row, ${state.dispenser[c]} in the dispenser.</div>`;
  }
  if (id === 'disp') {
    return `<b>Dispenser</b><div>${COLORS.map((c) => `${state.dispenser[c]} ${CN[c]}`).join(' · ')}</div><div class="sub">Picked energy is replaced from here at random; spent energy returns here.</div>`;
  }
  if (id.startsWith('deck:')) {
    const lv = +id.slice(5);
    return `<b>Level ${lv} deck</b><div>${state.decks[lv].length} gizmos left. Research draws ${me != null ? stats(state.players[me]).research : 3} and lets you File or Build one.</div>`;
  }
  if (id.startsWith('p:')) {
    const i = +id.slice(2), p = state.players[i], sc = rules.score(state, i), s = stats(p);
    return `<b>{@${i}}</b><div>${Object.entries(sc.breakdown).map(([k, v]) => `${k} ${v}`).join(' · ')} = ${sc.total} VP</div><div>Energy ${sumRing(p.ring)}/${s.storage} · Archive ${p.archive.length}/${s.file} · ${p.built.length} gizmos</div>`;
  }
  const cid = +id.slice(2), c = card(cid);
  let h = `<b>${esc(cardTitle(c))}</b>${c.vp ? ` · ${c.vp} VP` : ''}<div>${esc(effectText(c))}</div>`;
  if (!c.start) h += `<div class="sub">Cost: ${c.color === 'any' ? `${c.cost} energy, any colours` : `${c.cost} ${CN[c.color]}`}</div>`;
  if (me != null && !state.players[me].built.includes(cid)) {
    const p = state.players[me];
    const via = p.archive.includes(cid) ? 'archive' : state.pending?.cards?.includes(cid) ? 'research' : 'display';
    const owner = state.players.findIndex((q) => q.built.includes(cid) || q.archive.includes(cid));
    if (owner >= 0 && owner !== me) h += `<div class="sub">Owned by {@${owner}}.</div>`;
    else {
      const pays = payments(state, me, cid, via), eff = effectiveCost(p, c, via);
      const have = c.color === 'any' ? sumRing(p.ring) : p.ring[c.color];
      const myTurn = currentPlayer(rules, state) === me && !state.over;
      const pend = state.pending?.type === 'chain' && via !== 'research';
      const payTxt = pays.length ? Object.entries(pays[0].spend).filter(([, n]) => n).map(([k, n]) => `${n} ${CN[k]}`).join(' + ') || 'nothing' : '';
      if (pays.length && myTurn && !pend) h += `<div class="t-h">You can afford it${eff < c.cost ? ` (costs ${eff} after discounts)` : ''}: pay ${payTxt}.</div>`;
      else if (pays.length && pend) h += `<div class="t-no">You've already used this turn's action. Building is an action, so you can build this next turn (pay ${payTxt}).</div>`;
      else if (pays.length) h += `<div class="t-no">Wait for your turn: you could then build it for ${payTxt}.</div>`;
      else h += `<div class="t-no">You can't afford it yet: it needs ${costText2(c, eff)} and you have ${have}${c.color === 'any' ? ' energy' : ` ${CN[c.color]}`}${p.built.some((g) => card(g).conv) ? ', even with your converters' : ''}.</div>`;
    }
  }
  return h;
}

export function hand() { return []; }

export function playerSummary(state, i) {
  const p = state.players[i], sc = rules.score(state, i), s = stats(p);
  return `<div class="psum"><span class="big">${sc.total}</span> VP · ${p.built.length} gizmos</div><div class="pinv">${COLORS.map((c) => `<span title="${CN[c]}">${dot(c)}${p.ring[c]}</span>`).join('')}<span class="cap">${sumRing(p.ring)}/${s.storage}</span></div>`;
}

export function sidebar(state) {
  return `<div class="sub">Decks: L1 ${state.decks[1].length} · L2 ${state.decks[2].length} · L3 ${state.decks[3].length}${state.endTriggered ? ' · <b>Final round!</b>' : ''}</div>`;
}

export function legend() {
  return `${COLORS.map((c) => `<span>${dot(c)}${CN[c].split(' ')[0]}</span>`).join('')}<span>${dot('any')}Any colour</span>${GROUPS.map(([t]) => `<span>${img(`type-${t}.png`, '', 'licon')}${TYPE_NAME[t]}</span>`).join('')}`;
}

export function brand() {
  return `<h1 class="logo">${img('logo.png', 'Gizmos', 'logoimg')}</h1>`;
}

export const rulesHtml = `<p class="legend" style="display:flex">${legend()}</p><p>On your turn take <b>one</b> action:</p>
<ul><li><b>File</b>: put a display gizmo in your Archive (it holds 1 to start). Build it later.</li>
<li><b>Pick</b>: take 1 energy from the row (you can hold 5 to start).</li>
<li><b>Build</b>: pay a gizmo's cost in its colour from the display or your Archive. It joins your machine.</li>
<li><b>Research</b>: look at the top 3 of a deck; you may File or Build one.</li></ul>
<p>Gizmos in your machine trigger when you File, Pick or Build to match them; each gizmo works once per turn, and a gizmo you just built can't trigger off its own build. Converters change the colour or amount of energy when you pay. Upgrades are always on.</p>
<p>The game ends after the round in which someone builds their <b>4th Level 3</b> gizmo or their <b>16th gizmo</b> (counting the starter). Most VP wins; ties go to most gizmos, then most energy left.</p>`;

export const botNames = {
  first: ['Ada', 'Nikola', 'Hedy', 'Thaddeus', 'Marie', 'Gustave', 'Ottoline', 'Rube', 'Lovelace', 'Archibald', 'Grace', 'Ignatius'],
  last: ['Sprocket', 'Voltwhistle', 'Cogsworth', 'Fizzlebrook', 'Gearhart', 'Wattley', 'Bolton', 'Spindle', 'Flywheel', 'Coilridge'],
};

// ---------- payment picker ----------
// Shown in the card sheet when a gizmo costs something. The player sets how
// many of each colour to spend; converters are applied automatically when
// needed. The top suggestions keep the energy that fits gizmos you could build next.
const spendKey = (sp) => COLORS.map((c) => sp[c] | 0).join(',');
const spendDots = (sp) => COLORS.flatMap((c) => Array.from({ length: sp[c] | 0 }, () => dot(c))).join('') || 'nothing';
const convNote = (conv) => (conv.length ? `Uses ${conv.map((g) => cardTitle(card(g))).join(', ')}` : '');
export function payInfo(state, me, a) {
  const list = allPayments(state, me, a.cid, a.via);
  return { list, ranked: rankPayments(state, me, a.cid, a.via, list) };
}
export function payPicker(state, me, a, sel, custom) {
  const p = state.players[me], c = card(a.cid), eff = effectiveCost(p, c, a.via);
  const { list, ranked } = payInfo(state, me, a);
  if (!sel) sel = { ...ranked[0].spend };
  const match = list.find((q) => spendKey(q.spend) === spendKey(sel));
  const over = !match && list.some((q) => COLORS.every((x) => q.spend[x] <= (sel[x] | 0)));
  const keeps = (sp) => { const k = COLORS.filter((x) => p.ring[x] - sp[x] > 0).map((x) => `${p.ring[x] - sp[x]}${dot(x)}`).join(' '); return k ? `keeps ${k}` : 'keeps nothing'; };
  const sug = ranked.slice(0, 3).map((q, i) => `<button type="button" class="opt pchoice${spendKey(q.spend) === spendKey(sel) ? ' on' : ''}" data-payset='${JSON.stringify(q.spend)}'><span class="pdots">${spendDots(q.spend)}</span><small>${i === 0 ? 'Best fit · ' : ''}${keeps(q.spend)}${q.conv.length ? ' · ' + esc(convNote(q.conv)) : ''}</small></button>`).join('');
  const steps = COLORS.filter((x) => p.ring[x]).map((x) => `<div class="pstep">${dot(x)}<span class="pname">${esc(CN[x].split(' ')[0])}</span><button type="button" data-paystep="${x}:-1"${(sel[x] | 0) ? '' : ' disabled'}>−</button><b>${sel[x] | 0}</b><button type="button" data-paystep="${x}:1"${(sel[x] | 0) < p.ring[x] ? '' : ' disabled'}>+</button><span class="sub">of ${p.ring[x]}</span></div>`).join('');
  const status = match ? `<span class="pok">Pays the ${eff}${match.conv.length ? ` · ${esc(convNote(match.conv))}` : ''}</span>`
    : over ? `<span class="pbad">That's more than it costs. Take some away.</span>`
    : `<span class="pbad">Not enough to pay ${costText2(c, eff)} yet.</span>`;
  const act = match ? esc(JSON.stringify({ ...a, pay: undefined, spend: match.spend })) : '';
  return `<div class="paybox"><div class="ptitle">Pay ${costText2(c, eff)}${list.length > 1 ? `` : ''}</div>
    <div class="opts">${sug}</div>
    <button type="button" class="plink" data-paycustom>${custom ? 'Hide' : 'Choose the energy yourself'}</button>${custom ? `<div class="pcustom">${steps}</div>` : ''}
    <div class="pstatus">${status}</div>
    <button type="button" class="primary wide"${match ? ` data-opt="${act}"` : ' disabled'}>${match ? `Build: pay ${spendDots(match.spend)}` : 'Build'}</button></div>`;
}
