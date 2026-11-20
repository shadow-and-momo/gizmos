// Presentation for Gizmos. Original look: a "workbench blueprint" style.
// The board is HTML (not SVG) so cards reflow on a phone. Elements carry
// data-tip (tap for details) and data-target (tap to act, when highlighted).
import { CARDS, COLORS, COLOR_NAME as CN, ROW_SIZE } from './data.js';
import { rules, stats, effectText, cardTitle, effectiveCost, payments, sumRing, triggerText, fxText } from './rules.js';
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
const TYPE_ICON = { file: '▤', pick: '◉', build: '⚒', upgrade: '▲', converter: '⇄' };

function cardHTML(cid, { hi, tap, can, glow, small, viewer, state } = {}) {
  const c = card(cid);
  const cost = viewer != null && state && !c.start ? effectiveCost(state.players[viewer], c, 'display') : c.cost;
  const pips = c.start ? '' : c.color === 'any' ? `<span class="cost any">${cost}<small>any</small></span>` : `<span class="cost">${Array.from({ length: c.cost }, (_, k) => dot(c.color, k >= cost ? 'off' : '')).join('')}</span>`;
  return `<div class="gz c-${c.color}${hi ? ' hi' : ''}${can ? ' can' : ''}${glow ? ' glow' : ''}${small ? ' sm' : ''}" data-tip="c:${cid}"${hi || tap ? ` data-target="c:${cid}"` : ''}>${can ? '<span class="canb">Build</span>' : ''}
    <div class="gtop"><span class="lv">${c.start ? 'S' : 'L' + c.level}</span><span class="ty" title="${esc(c.type)}">${TYPE_ICON[c.type]}</span>${c.vp ? `<span class="vp">${c.vp}</span>` : ''}</div>
    ${face(c)}${small ? '' : `<div class="gbot">${pips}</div>`}</div>`;
}

function ringHTML(p, s) {
  return `<span class="ring">${COLORS.map((c) => `<span class="rc">${dot(c)}${p.ring[c]}</span>`).join('')}<span class="lim">${sumRing(p.ring)}/${s.storage}</span></span>`;
}

const GROUPS = [['upgrade', 'Upgrades'], ['converter', 'Converters'], ['file', 'File'], ['pick', 'Pick'], ['build', 'Build']];

function machineHTML(state, pi, viewer, highlight, F = () => ({})) {
  const p = state.players[pi], s = stats(p), tc = state.tc, cp = currentPlayer(rules, state);
  const glow = (g) => cp === pi && state.pending?.type === 'chain' && tc.eligible.includes(g);
  const cols = GROUPS.map(([t, name]) => {
    const ids = p.built.filter((g) => card(g).type === t);
    if (!ids.length) return '';
    return `<div class="mcol"><div class="mlabel">${name}</div><div class="mcards">${ids.map((g) => cardHTML(g, { tap: highlight.has(`c:${g}`), glow: glow(g), small: true })).join('')}</div></div>`;
  }).join('');
  const arch = p.archive.length ? p.archive.map((g) => cardHTML(g, { ...F(`c:${g}`), viewer: pi, state })).join('') : '<span class="sub">empty</span>';
  const limits = `Archive ${p.archive.length}/${s.noFile ? '–' : s.file} · Research ${s.noResearch ? '–' : s.research}`;
  return `<section class="mine"><div class="shead"><b>${pi === viewer ? 'Your machine' : esc(state.players[pi].name)}</b>${ringHTML(p, s)}</div>
    <div class="sub">${limits} · ${p.tokens} VP in tokens</div>
    <div class="arch"><div class="mlabel">Archive</div><div class="acards">${arch}</div></div>
    <div class="machine">${cols}</div></section>`;
}

export function board(state, viewer, { highlight = new Set(), theme = 'blueprint', opts = [] } = {}) {
  const me = viewer != null && viewer >= 0 ? viewer : 0;
  // Pulse only during chain reactions and Research choices; on a normal turn
  // everything is simply tappable and affordable gizmos wear a "Build" tag.
  const pend = !!state.pending;
  const canBuild = new Set(opts.filter((o) => o.action.op === 'build' || o.action.type === 'build').map((o) => 'c:' + o.action.cid));
  const F = (id) => ({ tap: highlight.has(id), hi: pend && highlight.has(id), can: canBuild.has(id) });
  const cp = currentPlayer(rules, state);
  // Score strip
  const strip = (state.order || []).map((i) => {
    const p = state.players[i], sc = rules.score(state, i);
    return `<div class="sp pc${i}${!state.over && cp === i ? ' now' : ''}" data-tip="p:${i}"><b>${esc(i === me && state.players.filter((q) => !q.bot).length === 1 ? 'You' : p.name.split(' ')[0])}</b><span>${sc.total} VP · ${p.built.length}/16 · L3 ${p.built.filter((g) => card(g).level === 3).length}/4</span></div>`;
  }).join('');
  // Energy row
  const row = state.row.map((c, i) => `<button type="button" class="marble ${c}${pend && highlight.has(`e:${c}`) ? ' hi' : ''}" data-tip="e:${c}"${highlight.has(`e:${c}`) ? ` data-target="e:${c}"` : ''} aria-label="${CN[c]}"></button>`).join('')
    + Array.from({ length: Math.max(0, ROW_SIZE - state.row.length) }, () => '<span class="marble empty"></span>').join('');
  const disp = COLORS.reduce((a, c) => a + state.dispenser[c], 0);
  // Research results (only the researching player sees the cards)
  let research = '';
  if (state.pending?.type === 'resolve') {
    const P = state.pending;
    research = P.pi === me
      ? `<section class="research"><div class="shead"><b>Research: Level ${P.level}</b><span class="sub">File or Build one</span></div><div class="rcards">${P.cards.map((cid) => cardHTML(cid, { ...F(`c:${cid}`), viewer: me, state })).join('')}</div></section>`
      : `<section class="research"><div class="sub">${esc(state.players[P.pi].name)} is looking at ${P.cards.length} researched gizmos…</div></section>`;
  }
  const levels = [3, 2, 1].map((lv) => `<div class="lrow"><div class="deck l${lv}${highlight.has(`deck:${lv}`) ? ' tap' : ''}" data-tip="deck:${lv}"${highlight.has(`deck:${lv}`) ? ` data-target="deck:${lv}"` : ''}><b>L${lv}</b><span>${state.decks[lv].length}</span></div><div class="lcards n${state.display[lv].length}">${state.display[lv].map((cid) => (cid == null ? '<div class="gz gone"></div>' : cardHTML(cid, { ...F(`c:${cid}`), viewer: me, state }))).join('')}</div></div>`).join('');
  const others = state.order.filter((i) => i !== me).map((i) => machineHTML(state, i, me, new Set())).join('');
  const humansN = state.players.filter((q) => !q.bot).length;
  const turnTxt = state.over ? 'Game over' : cp === me && !state.players[me].bot ? (state.pending?.type === 'chain' ? 'Your turn: chain reaction!' : state.pending?.type === 'resolve' ? 'Your turn: choose from Research' : 'Your turn') : `${esc(state.players[cp].name)} is playing…`;
  return `<div class="gboard theme-${theme}">
    <div class="banner${cp === me && !state.over ? ' mine' : ''}">${turnTxt}${state.endTriggered && !state.over ? ' · <b>final round</b>' : ''}</div>
    <div class="strip">${strip}</div>
    <div class="erow"><div class="mlabel">Energy row <span class="sub">· dispenser ${disp}</span></div><div class="marbles">${row}</div></div>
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
  return `<span class="big">${sc.total}</span> VP · ${p.built.length} gizmos<br>${COLORS.map((c) => `${dot(c)}${p.ring[c]}`).join(' ')} <span class="sub">${sumRing(p.ring)}/${s.storage}</span>`;
}

export function sidebar(state) {
  return `<div class="sub">Decks: L1 ${state.decks[1].length} · L2 ${state.decks[2].length} · L3 ${state.decks[3].length}${state.endTriggered ? ' · <b>Final round!</b>' : ''}</div>`;
}

export function legend() {
  return `<span>${dot('red')}Heat</span><span>${dot('yellow')}Electric</span><span>${dot('blue')}Atomic</span><span>${dot('black')}Battery</span><span>${dot('any')}Any colour</span><span>▲ Upgrade</span><span>⇄ Converter</span><span>▤ File</span><span>◉ Pick</span><span>⚒ Build</span>`;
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
