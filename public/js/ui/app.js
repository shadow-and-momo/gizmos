// Generic game shell: setup, turn flow, action picking with reasons, board
// highlighting, tooltips, undo with a lock window, bots, coach, nudges, log,
// final standings, settings. Game-specific drawing comes from game.ui.
import game from '../game/index.js';
import { newGame, act, options, currentPlayer, formatText, replayGame } from '../core/engine.js';
import { chooseAction } from '../core/bots.js';
import { play, setSound, sound } from './sound.js';
import { firebaseConfig } from '../firebase-config.js';

const def = game, ui = game.ui;
export const COLORS = [['Blue', '#1F5FFF'], ['Red', '#E3262E'], ['Orange', '#FF8A00'], ['Magenta', '#D6249F']];
const UNDO_MS = 10000, NUDGE_MS = 120000, BOT_DELAY = 650;
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// Games on this device are saved after every move so they survive a reload.
// (Online games live in Firestore instead.)
const BOT_LEVELS = () => def.botLevels || [['devious', 'Devious'], ['normal', 'Normal']];
const levelName = (l) => (BOT_LEVELS().find(([k]) => k === l) || [l, l.charAt(0).toUpperCase() + l.slice(1)])[1];
const SAVE_KEY = () => `save-${def.id || 'game'}`;
// ---------- personal stats (this device) ----------
const STATS_KEY = () => `stats-${def.id || 'game'}`;
function loadStats() { try { const v = JSON.parse(store.get(STATS_KEY(), 'null')); return v && Array.isArray(v.games) ? v : { games: [], seen: [] }; } catch { return { games: [], seen: [] }; } }
// Record a finished game once, for the person using this device: solo vs bots, or your seat online.
function recordResult() {
  const st = A.S;
  if (!st?.over || !st.result) return null;
  const mine = A.online ? A.view : (humans() === 1 ? st.players.findIndex((p) => !p.bot) : -1);
  if (mine < 0) return null;
  const id = `${st.seed}-${st.players.map((p) => p.name).join('|')}`;
  const S = loadStats();
  if (S.seen.includes(id)) return S.games.find((g) => g.id === id) || null;
  const r = st.result.find((x) => x.pi === mine), others = st.result.filter((x) => x.pi !== mine);
  const prevBest = S.games.reduce((m, g) => Math.max(m, g.score), 0);
  const g = { id, at: Date.now(), n: st.players.length, level: st.settings?.botLevel || 'devious', online: !!A.online,
    score: r.total, place: r.place, won: r.place === 1, best: others.length ? Math.max(...others.map((x) => x.total)) : 0,
    pb: S.games.length > 0 && r.total > prevBest };
  S.games.push(g); S.seen.push(id);
  if (S.games.length > 500) S.games = S.games.slice(-500);
  if (S.seen.length > 600) S.seen = S.seen.slice(-600);
  store.set(STATS_KEY(), JSON.stringify(S));
  return g;
}
function statsHTML() {
  const { games } = loadStats();
  const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '–');
  const avg = (xs) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '–');
  const wins = games.filter((g) => g.won).length;
  let streak = 0; for (let i = games.length - 1; i >= 0 && games[i].won; i--) streak++;
  const tiles = [['Games', games.length], ['Wins', wins], ['Win rate', pct(wins, games.length)], ['Average', avg(games.map((g) => g.score))], ['Best', games.length ? Math.max(...games.map((g) => g.score)) : '–'], ['Win streak', streak]];
  const groups = {};
  for (const g of games) { const k = `${g.online ? 'Online' : levelName(g.level) + ' bots'} · ${g.n}p`; (groups[k] = groups[k] || []).push(g); }
  const rows = Object.entries(groups).sort().map(([k, gs]) => `<tr><td>${esc(k)}</td><td class="num">${gs.length}</td><td class="num">${pct(gs.filter((g) => g.won).length, gs.length)}</td><td class="num">${avg(gs.map((g) => g.score))}</td><td class="num">${Math.max(...gs.map((g) => g.score))}</td></tr>`).join('');
  const recent = games.slice(-10).reverse().map((g) => `<tr><td>${new Date(g.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</td><td>${g.online ? 'Online' : levelName(g.level)} · ${g.n}p</td><td class="num"><b>${g.score}</b>${g.pb ? ' ★' : ''}</td><td class="num">${g.place === 1 ? '1st' : g.place === 2 ? '2nd' : g.place === 3 ? '3rd' : g.place + 'th'}</td><td class="num">${g.won ? `+${g.score - g.best}` : g.score - g.best}</td></tr>`).join('');
  return `<div class="modal" data-act="closeModal"><div class="box statsbox" data-act="noop" role="dialog" aria-modal="true" aria-label="My stats"><h2>My stats</h2>
   ${games.length ? `<div class="stiles">${tiles.map(([k, v]) => `<div class="stile"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
   <h3>By opponents</h3><div class="scroll"><table class="stab"><thead><tr><th>Against</th><th class="num">Games</th><th class="num">Win %</th><th class="num">Avg</th><th class="num">Best</th></tr></thead><tbody>${rows}</tbody></table></div>
   <h3>Recent games</h3><div class="scroll"><table class="stab"><thead><tr><th>Date</th><th>Game</th><th class="num">Score</th><th class="num">Place</th><th class="num">Margin</th></tr></thead><tbody>${recent}</tbody></table></div>
   <p class="sub">★ personal best. Margin is your score minus the best opponent's. Stats are kept on this device.</p>` : '<p>No finished games yet. Your results are recorded here automatically when a game ends.</p>'}
   <div class="row"><button type="button" class="primary" data-act="closeModal">Close</button>${def.review && loadLast() ? '<button type="button" data-act="reviewLast">Review last game</button>' : ''}${games.length ? `<button type="button" data-act="resetStats">${A.resetArm ? 'Tap again to erase all stats' : 'Reset stats'}</button>` : ''}</div></div></div>`;
}
function saveLocal() { if (A.S && !A.online && !A.replay) store.set(SAVE_KEY(), JSON.stringify({ schema: def.schema, view: A.view, state: A.S })); }
function loadSaved() {
  try { const v = JSON.parse(store.get(SAVE_KEY(), 'null')); return v && v.schema === def.schema && v.state && !v.state.over ? v : null; } catch { return null; }
}
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

export const A = {
  S: null, view: 0, online: false, isHost: false, net: null,
  undo: [], undoOwner: null, undoDeadline: 0,
  ui: { group: null, card: null, target: null, note: '' },
  theme: store.get('bg-theme', ui.themes?.[0]?.id || ''),
  setup: { n: Math.min(4, def.maxPlayers), h: 1, bot: 'devious', coach: false, colors: [COLORS[0][1]] },
  modal: null, coachText: '', coachKey: '', coachSeen: {}, myTurns: {},
  lastLog: -1, chimeKey: '', turnKey: '', turnStart: Date.now(), nudged: false, nudgeOff: false,
  tipPinned: false, botTimer: null,
};

// ---------- helpers ----------
const S = () => A.S;
const isHuman = (i) => !!A.S && !!A.S.players[i] && !A.S.players[i].bot;
const humans = () => A.S.players.filter((p) => !p.bot).length;
const useYou = () => A.online || humans() === 1;
const fmt = (t) => formatText(t, A.S, A.view, { useYou: useYou() });
const nameOf = (i) => (useYou() && i === A.view ? 'You' : A.S.players[i].name);
const locked = () => A.S.lockUntil && Date.now() < A.S.lockUntil;
const coachOn = () => !!A.S?.settings?.coach;
const resetPick = () => { A.ui = { group: null, card: null, target: null, note: '' }; };

export function botNames(k, avoid = []) {
  const F = ui.botNames?.first || ['Ada', 'Barnaby', 'Clementine', 'Gideon', 'Harriet', 'Phineas'];
  const L = ui.botNames?.last || ['Coggleworth', 'Thistlewaite', 'Fothergill', 'Kettleby'];
  const out = [], pick = (a) => a[Math.floor(Math.random() * a.length)];
  for (let g = 0; out.length < k && g < 500; g++) {
    const f = pick(F), l = pick(L), n = `${f} ${l}`;
    if (avoid.includes(n) || out.some((o) => o.startsWith(f + ' ') || o.endsWith(' ' + l))) continue;
    out.push(n);
  }
  while (out.length < k) out.push(`Bot ${out.length + 1}`);
  return out;
}

function fixSetupColors() {
  const s = A.setup, used = [];
  s.colors = s.colors.slice(0, s.h).filter((c) => (used.includes(c) ? false : used.push(c)));
  for (const [, c] of COLORS) { if (s.colors.length >= s.h) break; if (!s.colors.includes(c)) s.colors.push(c); }
}

// ---------- starting games ----------
export function begin(state, { view = 0, online = false, isHost = true } = {}) {
  A.S = state; A.view = view; A.online = online; A.isHost = isHost;
  A.undo = []; A.undoOwner = null; A.undoDeadline = 0; A.modal = null; A.lastLog = -1;
  A.coachSeen = {}; A.myTurns = {}; A.coachText = ''; resetPick();
  if (!online && humans() > 1) A.view = firstHumanToMove();
  saveLocal(); render(); schedule();
}

function firstHumanToMove() {
  const cp = currentPlayer(def, A.S);
  return isHuman(cp) ? cp : A.S.players.findIndex((p) => !p.bot);
}

function startOffline() {
  const { n, h, bot, coach } = A.setup;
  fixSetupColors();
  const mine = A.setup.colors.slice(0, h), rest = COLORS.map((c) => c[1]).filter((c) => !mine.includes(c));
  const names = botNames(n - h);
  const seats = Array.from({ length: n }, (_, i) => (i < h
    ? { name: h === 1 ? 'You' : `Player ${i + 1}`, bot: false, color: mine[i] }
    : { name: names[i - h], bot: true, color: rest[i - h] }));
  begin(newGame(def, { seats, settings: { botLevel: bot, coach } }), { view: 0 });
}
export function openSetup() { A.modal = 'setup'; render(); }

// ---------- doing things ----------
function doAction(action) {
  if (A.replay) return;
  const st = A.S, me = A.view, snap = JSON.stringify(st);
  const r = act(def, st, me, action);
  if (!r.ok) { A.ui.note = r.reason; render(); return; }
  if (A.undoOwner !== me) A.undo = [];
  A.undo.push(snap); A.undoOwner = me; A.undoDeadline = 0;
  // Actions that reveal hidden information (e.g. looking at cards) can't be undone,
  // and nothing before them can be either: otherwise undo becomes a way to peek.
  const blocked = def.blocksUndo?.(action, st);
  if (blocked) A.undo = [];
  if (currentPlayer(def, st) !== me && humans() > 1) {
    A.undoDeadline = Date.now() + UNDO_MS; st.lockUntil = A.undoDeadline; st.lockBy = me;
  }
  resetPick(); if (blocked) A.ui.note = def.blocksUndoNote || 'That revealed hidden cards, so it can\'t be undone.';
  if (A.modal === 'sheet') A.modal = null; changed(true);
}

export function changed(local) {
  if (A.online && local && A.net) A.net.push();
  const st = A.S, cp = currentPlayer(def, st);
  if (!A.online && humans() > 1 && !st.over && isHuman(cp) && cp !== A.view) A.modal = 'handoff';
  if (st.over && A.modal !== 'final' && A.modal !== 'hidden-final') A.modal = 'final';
  if (st.over) { A.lastRecord = recordResult(); saveLast(); }
  saveLocal(); render(); schedule();
}

function undo() {
  if (!A.undo.length) return;
  if (A.undoDeadline && Date.now() >= A.undoDeadline) { A.undo = []; render(); return; }
  clearTimeout(A.botTimer);
  A.S = JSON.parse(A.undo.pop()); A.undoDeadline = 0; delete A.S.lockUntil; delete A.S.lockBy;
  A.view = A.undoOwner; A.modal = null; resetPick();
  A.coachText = 'Move undone.';
  if (A.online && A.net) A.net.push(true);
  saveLocal(); render(); schedule();
}

export function schedule() {
  clearTimeout(A.botTimer);
  const st = A.S;
  if (!st || st.over || A.modal === 'setup' || A.replay) return;
  const cp = currentPlayer(def, st);
  if (isHuman(cp) || (A.online && !A.isHost)) return;
  const wait = Math.max(def.botWorker && def.botWorkerLevels?.includes(st.settings?.botLevel || 'devious') ? 250 : BOT_DELAY, (st.lockUntil || 0) - Date.now() + 120);
  A.botTimer = setTimeout(botTurn, wait);
}

function botTurn() {
  const st = A.S;
  if (!st || st.over) return;
  if (locked()) return schedule();
  const cp = currentPlayer(def, st);
  if (isHuman(cp)) return;
  const level = st.settings?.botLevel || 'devious';
  // Games can think in a background worker so the page never freezes.
  if (def.botWorker && def.botWorkerLevels?.includes(level)) {
    if (A.thinking) return;
    let w;
    try { w = A.worker || (A.worker = new Worker(def.botWorker, { type: 'module' })); } catch { w = null; }
    if (w) {
      const id = (A.thinkId = (A.thinkId || 0) + 1);
      A.thinking = true;
      w.onmessage = (e) => {
        if (e.data.id !== id) return;
        A.thinking = false;
        // Ignore a stale answer (undo, new game, or the turn moved on).
        if (A.S !== st || st.over || currentPlayer(def, st) !== cp || !e.data.action) return schedule();
        if (!act(def, st, cp, e.data.action).ok) { const o = chooseAction(def, st, cp, { level: 'normal' }); if (o) act(def, st, cp, o.action); }
        changed(true);
      };
      w.onerror = () => { A.thinking = false; A.worker = null; def.botWorker = null; schedule(); };
      w.postMessage({ id, state: JSON.parse(JSON.stringify(st)), pi: cp, level });
      return;
    }
  }
  const o = chooseAction(def, st, cp, { level });
  if (o) act(def, st, cp, o.action);
  changed(true);
}

// ---------- post-game review ----------
// After a game, every one of your main moves is replayed and scored against
// the best alternatives (by playing the rest of the game out many times).
const LAST_KEY = () => `last-${def.id || 'game'}`;
const canReview = (st) => !!(def.review && st?.over && st.hist && st.start);
function reviewSeat(st, view = A.view) {
  if (A.online) return view;
  const hs = st.players.map((p, i) => (p.bot ? -1 : i)).filter((i) => i >= 0);
  return hs.length === 1 ? hs[0] : hs.includes(view) ? view : -1;
}
function loadLast() { try { const v = JSON.parse(store.get(LAST_KEY(), 'null')); return v && v.schema === def.schema && v.state?.hist ? v : null; } catch { return null; } }
// Keep the latest finished game (and its review) so it can be reviewed after a reload.
function saveLast(review) {
  const st = A.replay ? A.realS : A.S;
  if (!canReview(st)) return;
  const L = loadLast(), same = L && L.state.seed === st.seed && L.state.hist.length === st.hist.length;
  store.set(LAST_KEY(), JSON.stringify({ schema: def.schema, view: reviewSeat(st), state: st, review: review || (same ? L.review : null) }));
}
function startReview(st, view, from) {
  if (!canReview(st)) return;
  const pi = reviewSeat(st, view);
  if (pi < 0) return;
  const key = `${st.seed}-${st.hist.length}-${pi}`;
  A.reviewFrom = from; A.reviewSrc = st; A.rvScroll = 0;
  if (A.review?.key !== key) {
    const L = loadLast();
    if (L?.review?.key === key && L.review.done) A.review = L.review;
    else runReview(st, pi, key);
    A.rvPos = null;
  }
  A.modal = 'review'; render();
}
function runReview(st, pi, key) {
  const R = (A.review = { key, pi, total: 0, turns: [], done: false, error: null });
  let w;
  try { w = A.rworker || (A.rworker = new Worker(def.review.worker, { type: 'module' })); } catch { R.error = "This browser can't run the review."; return; }
  const id = (A.reviewId = (A.reviewId || 0) + 1);
  w.onmessage = (e) => {
    const d = e.data;
    if (d.id !== id || A.review !== R) return;
    if (d.error) R.error = d.error;
    if (d.total != null) R.total = d.total;
    if (d.turn) R.turns.push(d.turn);
    if (d.done) { R.done = true; if (A.reviewSrc === (A.realS || A.S) || A.reviewSrc?.seed === loadLast()?.state.seed) saveLast(R); }
    if (A.modal === 'review') { A.rvScroll = document.querySelector('.rvbox .scroll')?.scrollTop || 0; renderModal(); }
    else if (A.replay) renderReplayBar();
  };
  w.onerror = () => { R.error = 'The review stopped unexpectedly.'; A.rworker = null; if (A.modal === 'review') renderModal(); };
  w.postMessage({ id, state: JSON.parse(JSON.stringify(st)), pi, budgetMs: def.review.budgetMs || 1500 });
}
const mvText = (c, st, pi) => (c?.text ? formatText(c.text, st, pi, { useYou: true }).replace(/\.$/, '') : esc(c?.label || '?'));
function reviewHTML() {
  const R = A.review, st = A.reviewSrc, T = R.turns, pi = R.pi;
  const n = (cls) => T.filter((x) => !x.only && x.cls === cls).length;
  const acc = def.review.accuracy(T);
  const row = (x) => { const k = T.indexOf(x); return `<button type="button" class="rvrow ${x.cls}" data-rv="${k}"><span class="rvt">${x.turn}</span><span class="rvbody"><span class="rvchip ${x.only ? 'only' : x.cls}">${x.only ? 'Only move' : x.label}</span>${esc(mvText(x.actual, st, pi))}${x.cls !== 'best' && !x.only ? `<small>Best: ${esc(mvText(x.best, st, pi))} <b>+${x.gap.toFixed(1)}</b></small>` : ''}</span></button>`; };
  const key = T.filter((x) => !x.only && x.gap >= 2).sort((a, b) => b.gap - a.gap).slice(0, 3);
  const pct = R.total ? Math.round((100 * T.length) / R.total) : 0;
  return `<div class="modal" data-act="closeModal"><div class="box rvbox" data-act="noop" role="dialog" aria-modal="true" aria-label="Game review"><h2>Game review</h2>
   ${R.error ? `<p class="err">${esc(R.error)}</p>` : !R.done ? `<p class="sub">Checking turn ${Math.min(T.length + 1, R.total || 1)} of ${R.total || '…'}. Results appear as they finish.</p><div class="rvprog"><span style="width:${pct}%"></span></div>` : ''}
   <div class="stiles"><div class="stile rvacc"><b>${acc ?? '–'}</b><span>Accuracy</span></div><div class="stile"><b>${n('best')}</b><span>Best</span></div><div class="stile"><b>${n('good')}</b><span>Good</span></div><div class="stile"><b>${n('miss')}</b><span>Missed</span></div><div class="stile"><b>${n('blunder')}</b><span>Big miss</span></div></div>
   <div class="scroll">${key.length ? `<h3>Key turns</h3>${key.map(row).join('')}` : ''}<h3>Every turn</h3>${T.map(row).join('') || '<p class="sub">Working…</p>'}</div>
   <p class="sub">Tap a turn to see it on the board. Each move is scored by playing the rest of the game out many times; <b>+points</b> is the final score you'd expect to gain with the best move. It's an estimate, so gaps under a point are close calls.</p>
   <div class="row"><button type="button" class="primary" data-act="closeModal">Close</button></div></div></div>`;
}
function showTurn(k) {
  const R = A.review, t = R.turns[k];
  if (!t) return;
  if (!A.rvPos) A.rvPos = replayGame(def, A.reviewSrc);
  if (!A.replay) { A.realS = A.S; A.realView = A.view; A.realModal = A.modal; }
  A.replay = { k, show: t.cls === 'best' || t.only ? 'actual' : 'best' };
  A.S = JSON.parse(JSON.stringify(A.rvPos[t.i].state)); A.view = R.pi; A.modal = null; resetPick();
  document.body.classList.add('replaying'); clearTimeout(A.botTimer); render();
}
function exitReplay() {
  A.S = A.realS; A.view = A.realView; A.realS = null; A.replay = null; A.lastLog = -1;
  document.body.classList.remove('replaying');
  A.modal = 'review'; render();
}
function renderReplayBar() {
  let bar = $('rvbar');
  if (!A.replay) { if (bar) bar.hidden = true; return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'rvbar'; bar.className = 'rvbar'; document.body.appendChild(bar); }
  const R = A.review, t = R.turns[A.replay.k], st = A.reviewSrc, pi = R.pi, k = A.replay.k;
  const showing = A.replay.show === 'best' ? t.best : t.actual, diff = t.cls !== 'best' && !t.only;
  bar.hidden = false;
  bar.innerHTML = `<div class="rvhead"><b>Turn ${t.turn}</b> <span class="rvchip ${t.only ? 'only' : t.cls}">${t.only ? 'Only move' : t.label}</span><button type="button" class="rvx" data-act="rvExit" aria-label="Back to review">&times;</button></div>
   <p class="${A.replay.show === 'actual' ? 'on' : ''}"><span>You</span>${esc(mvText(t.actual, st, pi))}<em>≈${t.actual.value.toFixed(1)}</em></p>
   ${diff ? `<p class="${A.replay.show === 'best' ? 'on' : ''}"><span>Best</span>${esc(mvText(t.best, st, pi))}<em>≈${t.best.value.toFixed(1)}</em></p>` : '<p class="sub">That was the best move found.</p>'}
   <div class="row"><button type="button" data-act="rvPrev" ${k ? '' : 'disabled'}>Prev</button>${diff ? `<button type="button" data-act="rvToggle">${A.replay.show === 'best' ? 'See mine' : 'See best'}</button>` : ''}<button type="button" data-act="rvNext" ${k < R.turns.length - 1 ? '' : 'disabled'}>Next</button></div>
   ${showing?.targets?.length ? '' : '<p class="sub">This move has no spot to highlight on the board.</p>'}`;
}

// ---------- coach and nudges ----------
function updateCoach() {
  const st = A.S, me = A.view;
  if (A.replay || !coachOn() || st.over || currentPlayer(def, st) !== me || !isHuman(me)) return;
  const key = `${st.moves}:${me}`;
  if (key === A.coachKey) return;
  A.coachKey = key;
  const n = (A.myTurns[me] = (A.myTurns[me] || 0) + 1), seen = (A.coachSeen[me] ||= {});
  const tips = (def.coach?.(st, me) || [])
    .filter((t) => seen[t.id] === undefined || n - seen[t.id] >= (t.pri >= 8 ? 1 : 3))
    .sort((a, b) => b.pri - a.pri).slice(0, 2);
  tips.forEach((t) => (seen[t.id] = n));
  A.coachText = tips.map((t) => t.text).join('\n') || 'No new advice.';
}

function hint() {
  if (!coachOn()) return;
  const o = chooseAction(def, A.S, A.view, { level: 'devious' });
  A.coachText = o ? `Suggestion: ${o.group}: ${o.label}${o.card != null ? ` (spend ${ui.hand(A.S, A.view).find((c) => c.idx === o.card)?.label})` : ''}.` : 'No legal moves.';
  render();
}

function turnTick() {
  const st = A.S;
  if (!st || A.replay) return;
  const key = `${st.moves}:${currentPlayer(def, st)}`;
  if (key !== A.turnKey) { A.turnKey = key; A.turnStart = Date.now(); A.nudged = false; A.nudgeOff = false; }
  const mine = !st.over && currentPlayer(def, st) === A.view && isHuman(A.view);
  if (mine && !A.nudged && Date.now() - A.turnStart > NUDGE_MS) { A.nudged = true; renderNudge(); }
  if (A.undoDeadline && Date.now() >= A.undoDeadline) { A.undo = []; A.undoDeadline = 0; render(); }
  else if (A.undoDeadline || locked()) renderCountdowns();
  else if (st.lockUntil && !locked()) { delete st.lockUntil; render(); schedule(); }
}

function sounds() {
  const st = A.S, n = st.log.length;
  if (A.replay) { A.lastLog = -1; return; }
  if (A.lastLog < 0 || n < A.lastLog || n - A.lastLog > 12) { A.lastLog = n; return; }
  st.log.slice(A.lastLog).filter((e) => e.sfx).slice(0, 3).forEach((e, k) => setTimeout(() => play(e.sfx, e.pi === A.view ? 1 : 0.5), k * 160));
  A.lastLog = n;
  const key = `${st.moves}:${currentPlayer(def, st)}`;
  if (!st.over && currentPlayer(def, st) === A.view && isHuman(A.view) && key !== A.chimeKey && !locked()) { A.chimeKey = key; play('turn'); }
}

// ---------- rendering ----------
export function render() {
  const st = A.S;
  document.documentElement.style.setProperty('--board-theme', A.theme);
  if (!st) { renderModal(); return; }
  st.players.forEach((p, i) => p.color && document.documentElement.style.setProperty(`--pc${i}`, p.color));
  updateCoach(); sounds();
  renderLeft(); renderBoard(); renderRight(); renderModal(); renderNudge();
}

function renderLeft() {
  const st = A.S, cp = currentPlayer(def, st);
  const order = st.order || st.players.map((_, i) => i);
  const turn = A.replay ? `Replay: your turn ${A.review.turns[A.replay.k].turn}` : st.over ? 'Game over' : isHuman(cp) && (cp === A.view || !A.online) ? `${nameOf(cp)}${nameOf(cp) === 'You' ? 'r' : "'s"} turn` : `${esc(st.players[cp].name)} is taking a turn`;
  const panels = order.map((i, k) => `<div class="pl c${i}${!st.over && cp === i ? ' now' : ''}"><div class="nm"><span class="tpos">${ORD[k]}</span>${esc(nameOf(i))}${st.players[i].bot ? ' <span class="bottag">bot</span>' : ''}</div>${ui.playerSummary(st, i)}</div>`).join('');
  const recent = st.log.slice(-4).reverse().map((e) => `<li>${esc(fmt(e.text))}</li>`).join('');
  const themeSel = ui.themes?.length > 1 ? `<label>Board<select data-chg="theme">${ui.themes.map((t) => `<option value="${t.id}"${t.id === A.theme ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : '';
  $('left').innerHTML = `${ui.brand ? ui.brand() : `<h1>${esc(def.name)}</h1>`}${A.online && A.net ? A.net.bar() : ''}<div class="turn${!st.over && cp === A.view ? ' mine' : ''}">${turn}</div>
   <div class="panels">${panels}</div>${ui.sidebar ? `<div class="side">${ui.sidebar(st, A.view)}</div>` : ''}
   <hr class="groove"><ul class="latest">${recent}</ul><button type="button" class="linkbtn" data-act="openLog">View full game log (${st.log.length})</button>
   <hr class="groove"><div class="setgrid"><label>Sound effects<select data-chg="sfx"><option value="on"${sound.on ? ' selected' : ''}>On</option><option value="off"${sound.on ? '' : ' selected'}>Off</option></select></label>${themeSel}</div>
   <hr class="groove"><div class="row"><button type="button" class="wide" data-act="newGame">${A.online ? (A.isHost ? 'Lobby' : 'Leave') : 'New game'}</button><button type="button" class="wide" data-act="stats">My stats</button></div>`;
}

function highlightSet() {
  const st = A.S, me = A.view, set = new Set();
  if (A.replay) { const t = A.review.turns[A.replay.k]; (t[A.replay.show]?.targets || []).forEach((x) => set.add(x)); return set; }
  if (st.over || currentPlayer(def, st) !== me || !isHuman(me) || locked()) return set;
  if (def.directTap) { options(def, st, me).filter((o) => o.ok).forEach((o) => (o.targets || []).forEach((t) => set.add(t))); return set; }
  if (!A.ui.group) return set;
  options(def, st, me).filter((o) => o.ok && o.group === A.ui.group && (A.ui.card == null || o.card == null || o.card === A.ui.card)).forEach((o) => (o.targets || []).forEach((t) => set.add(t)));
  return set;
}
function renderBoard() { $('map').innerHTML = ui.board(A.S, A.view, { highlight: highlightSet(), theme: A.theme, banner: A.replay ? `Replay · your turn ${A.review.turns[A.replay.k].turn}` : null, opts: !A.replay && def.directTap && currentPlayer(def, A.S) === A.view ? options(def, A.S, A.view).filter((o) => o.ok) : [] }); }

function handHTML(clickable, faded = new Set()) {
  const cards = ui.hand(A.S, A.view), rows = {};
  cards.forEach((c) => (rows[c.row || 'Cards'] ||= []).push(c));
  return Object.entries(rows).map(([row, cs]) => {
    const old = cs.filter((c) => !c.isNew), fresh = cs.filter((c) => c.isNew);
    const grp = (list) => {
      const g = new Map(); list.forEach((c) => (g.get(c.key) || g.set(c.key, []).get(c.key)).push(c));
      return [...g.values()].map((arr) => `<button type="button" class="card${faded.has(arr[0].idx) ? ' dim' : ''}${A.ui.card === arr[0].idx ? ' sel' : ''}" data-card="${arr[0].idx}" ${clickable ? '' : 'aria-disabled="true"'}>${esc(arr[0].label)}${arr.length > 1 ? `<span class="cnt">×${arr.length}</span>` : ''}</button>`).join('');
    };
    return `<div class="hrow"><div class="hlabel">${esc(row)}</div><div class="cards">${grp(old)}${fresh.length ? `<span class="newsep">New</span>${grp(fresh)}` : ''}</div></div>`;
  }).join('') || '<p class="sub">No cards.</p>';
}

function reasonsHTML(list) {
  const seen = new Map();
  // Prefer actionable reasons; "minor" ones (wrong card, space taken) only if nothing else explains it.
  const bad = list.filter((o) => !o.ok && o.reason), major = bad.filter((o) => !o.minor);
  (major.length ? major : bad).forEach((o) => seen.set(o.reason, (seen.get(o.reason) || 0) + 1));
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([r]) => `<p class="why">${esc(fmt(r))}</p>`).join('');
}

function renderRight() {
  const st = A.S, me = A.view, cp = currentPlayer(def, st);
  let h = '';
  renderReplayBar();
  if (A.replay) { $('right').innerHTML = `<p class="step">Replaying your game. The highlighted spots show the move in the bar below.</p>${def.noHand ? '' : `<hr class="groove"><h2>Your hand</h2>${handHTML(false)}`}`; return; }
  const showUndo = A.undo.length && (!A.online || A.undoOwner === me) && (!A.undoDeadline || Date.now() < A.undoDeadline);
  if (showUndo) h += `<button type="button" class="undo" data-act="undo">Undo ${A.online || humans() === 1 ? 'my last move' : `${esc(st.players[A.undoOwner]?.name)}'s last move`}${A.undoDeadline ? ` <b class="usecs"></b><span class="ubar" style="animation-duration:${A.undoDeadline - Date.now()}ms"></span>` : ''}</button>`;
  // The mover can close the undo window early so the next player can go now.
  if (showUndo && A.undoDeadline) h += `<button type="button" class="primary endundo" data-act="endUndo">Done, next player</button>`;
  h += '<div id="nudge"></div>';
  if (coachOn()) h += `<div class="coach"><b>Coach</b><br>${esc(fmt(A.coachText)).replace(/\n/g, '<br>')}</div>`;
  const hand = () => (def.noHand ? '' : `<hr class="groove"><h2>Your hand</h2>${handHTML(false)}`);
  if (st.over) h += `<p class="step"><b>Game over.</b></p><div class="row"><button type="button" class="primary" data-act="showFinal">Final standings</button></div>`;
  else if (cp !== me || !isHuman(me)) h += `<p class="step">Waiting for ${esc(st.players[cp].name)}…</p>${isHuman(me) ? hand() : ''}`;
  else if (locked() && st.lockBy !== me) h += `<p class="step lockmsg">${esc(st.players[st.lockBy].name)} can still undo for <b class="lsecs"></b>. You can play when it runs out.</p>${hand()}`;
  else h += def.directTap ? tapHTML() : actionsHTML();
  if (ui.rulesHtml) h += `<hr class="groove"><details><summary>Quick rules</summary>${ui.rulesHtml}</details>`;
  $('right').innerHTML = h;
  renderCountdowns();
}

function actionsHTML() {
  const st = A.S, me = A.view, all = options(def, st, me);
  if (st.pending && !A.ui.group) A.ui.group = all[0]?.group;
  const groups = [...new Set(all.map((o) => o.group))];
  let h = '';
  if (!A.ui.group) {
    h += `<h2>Your actions</h2><div class="acts">${groups.map((g) => `<button type="button" class="${all.some((o) => o.group === g && o.ok) ? '' : 'dim'}" data-group="${esc(g)}">${esc(g)}</button>`).join('')}${coachOn() ? '<button type="button" data-act="hint">Hint</button>' : ''}</div>`;
    if (A.ui.note) h += `<p class="why">${esc(fmt(A.ui.note))}</p>`;
    return h + (def.noHand ? '' : `<hr class="groove"><h2>Your hand</h2>${handHTML(false)}`);
  }
  const g = all.filter((o) => o.group === A.ui.group), usesCards = g.some((o) => o.card != null);
  h += `<h2>${esc(A.ui.group)}</h2>`;
  if (st.pending?.prompt) h += `<p class="step">${esc(fmt(st.pending.prompt))}</p>`;
  if (usesCards && A.ui.card == null) {
    const okCards = new Set(g.filter((o) => o.ok).map((o) => o.card));
    const faded = new Set(ui.hand(st, me).map((c) => c.idx).filter((i) => !okCards.has(i)));
    h += `<p class="step">Choose a card to spend${g.some((o) => o.targets?.length && o.ok) ? ', or tap a highlighted spot on the board' : ''}.</p>${handHTML(true, faded)}`;
    if (!okCards.size) h += reasonsHTML(g);
  } else {
    let list = g.filter((o) => A.ui.card == null || o.card == null || o.card === A.ui.card);
    if (A.ui.target) list = list.filter((o) => o.targets?.includes(A.ui.target));
    const ok = list.filter((o) => o.ok);
    if (A.ui.card != null) h += `<p class="step">Spending: <b>${esc(ui.hand(st, me).find((c) => c.idx === A.ui.card)?.label)}</b></p>`;
    if (ok.length && ok.some((o) => o.targets?.length) && !A.ui.target) h += '<p class="step">Tap a highlighted spot on the board, or pick from the list.</p>';
    h += `<div class="opts">${ok.map((o) => `<button type="button" class="opt" data-opt="${esc(JSON.stringify(o.action))}">${esc(fmt(o.label))}${o.card != null && A.ui.card == null ? ` <span class="sub">(${esc(ui.hand(st, me).find((c) => c.idx === o.card)?.label)})</span>` : ''}${o.detail ? `<small>${esc(fmt(o.detail))}</small>` : ''}</button>`).join('')}</div>`;
    if (!ok.length) h += reasonsHTML(list);
  }
  if (A.ui.note) h += `<p class="why">${esc(fmt(A.ui.note))}</p>`;
  if (!st.pending) h += '<div class="row"><button type="button" data-act="back">Back</button></div>';
  return h;
}

// Direct-tap games: the board is the input. Only choices with nothing to tap
// (finish turn, take nothing, pass) appear here as buttons.
function tapHTML() {
  const st = A.S, me = A.view, all = options(def, st, me);
  const loose = all.filter((o) => o.ok && !(o.targets || []).length);
  let h = `<p class="step tapprompt">${esc(fmt(st.pending?.prompt || def.tapPrompt || 'Tap something on the board.'))}</p>`;
  if (loose.length || coachOn()) h += `<div class="row">${loose.map((o) => `<button type="button" class="${o.action.end ? 'primary' : ''}" data-opt="${esc(JSON.stringify(o.action))}">${esc(fmt(o.tap || o.label))}</button>`).join('')}${coachOn() && !st.pending ? '<button type="button" data-act="hint">Hint</button>' : ''}</div>`;
  if (A.ui.note) h += `<p class="why">${esc(fmt(A.ui.note))}</p>`;
  return h;
}

function sheetHTML() {
  const st = A.S, me = A.view, t = A.sheet;
  let ok = options(def, st, me).filter((o) => o.ok && (o.targets || []).includes(t));
  let picker = '';
  const paid = ui.payPicker && ok.find((o) => o.action.op === 'build' && o.action.via !== 'free' && !/free/i.test(o.tap || ''));
  if (paid) {
    const a = { ...paid.action }; delete a.pay;
    if (!A.pay || A.pay.t !== t) A.pay = { t, a, spend: null };
    picker = ui.payPicker(st, me, a, A.pay.spend, A.pay.custom);
    ok = ok.filter((o) => !(o.action.op === 'build' && o.action.cid === a.cid && o.action.via === a.via));
  }
  const btns = picker + ok.map((o) => `<button type="button" class="opt" data-opt="${esc(JSON.stringify(o.action))}">${esc(fmt(o.tap || o.label))}${o.tapDetail ? `<small>${esc(fmt(o.tapDetail))}</small>` : ''}</button>`).join('');
  return `<div class="modal sheetwrap" data-act="closeModal"><div class="box sheet" data-act="noop" role="dialog" aria-modal="true"><div class="sheetinfo">${fmt(ui.tooltip(st, t, me))}</div><div class="opts">${btns}</div><div class="row"><button type="button" class="wide" data-act="closeModal">Cancel</button></div></div></div>`;
}

function renderCountdowns() {
  const st = A.S;
  const u = document.querySelector('.usecs');
  if (u && A.undoDeadline) u.textContent = Math.max(1, Math.ceil((A.undoDeadline - Date.now()) / 1000)) + 's';
  const l = document.querySelector('.lsecs');
  if (l && st.lockUntil) l.textContent = Math.max(1, Math.ceil((st.lockUntil - Date.now()) / 1000)) + 's';
}

function renderNudge() {
  const el = $('nudge');
  if (!el) return;
  el.innerHTML = A.nudged && !A.nudgeOff ? `<div class="nudge" role="status">No rush, it's your move whenever you're ready.${coachOn() ? ' Hint is there if you want a suggestion.' : ''} <button type="button" data-act="nudgeOff">Thanks</button></div>` : '';
}

function finalHTML() {
  const st = A.S, res = st.result || [];
  const medal = (p) => (p === 1 ? 'gold' : p === 2 ? 'silver' : p === 3 ? 'bronze' : '');
  const top = res.filter((r) => r.place === 1);
  const title = top.length > 1 ? 'A tie at the top' : `${esc(nameOf(top[0].pi))} ${nameOf(top[0].pi) === 'You' ? 'win' : 'wins'}!`;
  return `<div class="modal"><div class="box fbox" role="dialog" aria-modal="true" aria-label="Final standings"><div class="fribbon">Final standings</div><h2 class="ftitle">${title}</h2>
   <ol class="flist">${res.map((r) => `<li class="fr ${medal(r.place)}"><span class="fpos">${r.place}</span><span class="fbar" style="background:var(--pc${r.pi})"></span><span class="fname"><b>${esc(nameOf(r.pi))}</b><small>${Object.entries(r.breakdown || {}).map(([k, v]) => `${esc(k)} ${v}`).join(' · ')}</small></span><span class="fvp">${r.total}</span></li>`).join('')}</ol>
   ${A.lastRecord ? (() => { const S = loadStats().games, w = S.filter((g) => g.won).length; return `<p class="frec">${A.lastRecord.pb ? '<b>New personal best!</b> ' : ''}Your record: ${w} win${w === 1 ? '' : 's'} in ${S.length} game${S.length === 1 ? '' : 's'}.</p>`; })() : ''}
   <div class="row">${canReview(st) && reviewSeat(st) >= 0 ? '<button type="button" class="primary" data-act="review">Review my game</button>' : ''}<button type="button" class="${canReview(st) ? '' : 'primary'}" data-act="viewBoard">View the board</button><button type="button" data-act="stats">My stats</button>${A.online ? (A.isHost ? '<button type="button" data-act="newGame">Back to lobby</button>' : '') : '<button type="button" data-act="newGame">Play again</button>'}</div></div></div>`;
}

function setupHTML() {
  const s = A.setup; fixSetupColors();
  const sel = (on) => (on ? 'primary' : '');
  const counts = []; for (let n = def.minPlayers; n <= def.maxPlayers; n++) counts.push(n);
  const colorRows = s.colors.map((mine, k) => `<div class="row">${s.h > 1 ? `<span style="min-width:72px">Player ${k + 1}</span>` : ''}<div class="swatches">${COLORS.map(([nm, c]) => { const w = s.colors.indexOf(c); return `<button type="button" class="sw${c === mine ? ' on' : ''}${w >= 0 && w !== k ? ' taken' : ''}" style="background:${c}" data-col="${k}:${c}" aria-label="${nm}"></button>`; }).join('')}</div></div>`).join('');
  return `<div class="modal"><div class="box" role="dialog" aria-modal="true" aria-label="New game"><h2>New game</h2>
   <p>Players</p><div class="row">${counts.map((n) => `<button type="button" class="${sel(s.n === n)}" data-set="n:${n}">${n}</button>`).join('')}</div>
   <p>People (the rest are bots; people take turns on this device)</p><div class="row">${Array.from({ length: s.n }, (_, i) => i + 1).map((h) => `<button type="button" class="${sel(s.h === h)}" data-set="h:${h}">${h}</button>`).join('')}</div>
   <p>${s.h > 1 ? 'Colours' : 'Your colour'}</p>${colorRows}
   <p>Bot strength</p><div class="row">${BOT_LEVELS().map(([k, nm]) => `<button type="button" class="${sel(s.bot === k)}" data-set="bot:${k}">${nm}</button>`).join('')}</div>
   <p>Coach and hints</p><div class="row"><button type="button" class="${sel(s.coach)}" data-set="coach:on">On</button><button type="button" class="${sel(!s.coach)}" data-set="coach:off">Off</button></div>
   <p class="sub">Coach, bot strength and colours are locked once the game starts.</p>
   <div class="row"><button type="button" class="primary wide" data-act="start">Start game</button>${A.S && !A.S.over ? '<button type="button" data-act="closeModal">Keep playing</button>' : !A.S && loadSaved() ? '<button type="button" data-act="resume">Resume your game</button>' : ''}</div></div></div>`;
}

function renderModal() {
  const m = $('modal');
  if (A.modal === 'setup') m.innerHTML = setupHTML();
  else if (A.modal === 'final') m.innerHTML = finalHTML();
  else if (A.modal === 'stats') m.innerHTML = statsHTML();
  else if (A.modal === 'sheet') m.innerHTML = sheetHTML();
  else if (A.modal === 'handoff') m.innerHTML = `<div class="modal solid"><div class="box"><h2>${esc(A.S.players[currentPlayer(def, A.S)].name)}, you're up</h2><p>Pass the device. Your hand stays hidden until you tap below.</p><div class="row"><button type="button" class="primary" data-act="takeTurn">Show my hand</button>${A.undoDeadline ? '<button type="button" data-act="endUndo">Skip the undo wait</button>' : ''}</div></div></div>`;
  else if (A.modal === 'review') m.innerHTML = reviewHTML();
  else if (A.modal === 'log') m.innerHTML = `<div class="modal"><div class="box logbox" role="dialog" aria-modal="true" aria-label="Full game log"><div class="row" style="justify-content:space-between"><h2>Full game log</h2><button type="button" data-act="closeModal">Close</button></div><ol class="flog">${A.S.log.map((e) => `<li class="${e.kind || ''}">${esc(fmt(e.text))}</li>`).join('')}</ol></div></div>`;
  else m.innerHTML = '';
  const l = m.querySelector('.flog'); if (l) l.scrollTop = l.scrollHeight;
  const rv = m.querySelector('.rvbox .scroll'); if (rv && A.rvScroll) rv.scrollTop = A.rvScroll;
}

// ---------- tooltips ----------
const tip = () => $('tip');
function hideTip() { tip().hidden = true; A.tipPinned = false; }
function showTip(html, x, y) {
  const t = tip(); t.innerHTML = fmt(html); t.hidden = false;
  const r = t.getBoundingClientRect();
  let lx = x + 16, ly = y + 16;
  if (lx + r.width > innerWidth - 8) lx = x - r.width - 16;
  if (ly + r.height > innerHeight - 8) ly = Math.max(8, innerHeight - r.height - 8);
  t.style.left = Math.max(8, lx) + 'px'; t.style.top = ly + 'px';
}
function cardTip(idx) {
  const st = A.S, me = A.view, c = ui.hand(st, me).find((x) => x.idx === idx);
  const ok = currentPlayer(def, st) === me ? options(def, st, me).filter((o) => o.ok && o.card === idx) : [];
  const byGroup = {}; ok.forEach((o) => (byGroup[o.group] ||= []).push(o.label));
  return `<b>${esc(c?.label)}</b>${Object.entries(byGroup).map(([g, ls]) => `<div class="t-h">${esc(g)}</div><div>${esc(ls.slice(0, 6).join('; '))}${ls.length > 6 ? ` and ${ls.length - 6} more` : ''}</div>`).join('') || '<div class="sub">Nothing it can do right now.</div>'}`;
}

// ---------- events ----------
const H = {
  newGame() { if (A.online && A.net) return A.net.toLobby(); openSetup(); },
  start() { startOffline(); },
  stats() { A.statsFrom = A.modal; A.resetArm = false; A.modal = 'stats'; render(); },
  resetStats() { if (!A.resetArm) { A.resetArm = true; return render(); } store.set(STATS_KEY(), JSON.stringify({ games: [], seen: loadStats().seen })); A.resetArm = false; render(); },
  endUndo() {
    if (!A.S || !A.undoDeadline) return;
    A.undo = []; A.undoDeadline = 0; delete A.S.lockUntil; delete A.S.lockBy;
    changed(true);
  },
  resume() { const v = loadSaved(); if (v) begin(v.state, { view: v.view }); },
  closeModal() { if (A.modal === 'review') { A.modal = A.reviewFrom === 'stats' ? 'stats' : A.S?.over ? 'final' : null; return render(); }
    A.modal = A.modal === 'stats' && A.statsFrom === 'final' && A.S?.over ? 'final' : null; A.pay = null; render(); schedule(); },
  noop() {},
  showFinal() { A.modal = 'final'; render(); },
  viewBoard() { A.modal = 'hidden-final'; render(); },
  takeTurn() { A.view = currentPlayer(def, A.S); A.modal = null; resetPick(); render(); },
  openLog() { A.modal = 'log'; render(); },
  back() { resetPick(); render(); },
  undo, hint,
  review() { startReview(A.S, A.view, A.modal); },
  reviewLast() { const L = loadLast(); if (L) startReview(L.state, L.view, 'stats'); },
  rvPrev() { if (A.replay.k > 0) showTurn(A.replay.k - 1); },
  rvNext() { if (A.replay.k < A.review.turns.length - 1) showTurn(A.replay.k + 1); },
  rvToggle() { A.replay.show = A.replay.show === 'best' ? 'actual' : 'best'; render(); },
  rvExit() { exitReplay(); },
  nudgeOff() { A.nudgeOff = true; renderNudge(); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-rv],[data-act],[data-group],[data-card],[data-opt],[data-set],[data-col],[data-target],[data-payset],[data-paystep],[data-paycustom]');
  if (!el) { if (A.tipPinned && !e.target.closest('#tip')) hideTip(); return; }
  hideTip();
  if (el.dataset.rv != null) { A.rvScroll = document.querySelector('.rvbox .scroll')?.scrollTop || 0; return showTurn(+el.dataset.rv); }
  if (el.dataset.act) return H[el.dataset.act]?.();
  if (el.dataset.set) {
    const [k, v] = el.dataset.set.split(':');
    if (k === 'n') { A.setup.n = +v; A.setup.h = Math.min(A.setup.h, A.setup.n); }
    if (k === 'h') A.setup.h = +v;
    if (k === 'bot') A.setup.bot = v;
    if (k === 'coach') A.setup.coach = v === 'on';
    return render();
  }
  if (el.dataset.col) {
    fixSetupColors();
    const [k, c] = [+el.dataset.col.split(':')[0], el.dataset.col.split(':')[1]], o = A.setup.colors.indexOf(c);
    if (o >= 0 && o !== k) A.setup.colors[o] = A.setup.colors[k];
    A.setup.colors[k] = c; return render();
  }
  if (!A.S || A.replay || locked() || currentPlayer(def, A.S) !== A.view) return;
  if (el.dataset.group) {
    const g = el.dataset.group, opts = options(def, A.S, A.view).filter((o) => o.group === g);
    if (!opts.some((o) => o.ok)) { A.ui.note = opts.find((o) => o.reason)?.reason || `You can't ${g.toLowerCase()} right now.`; return render(); }
    A.ui = { group: g, card: null, target: null, note: '' };
    const okCards = new Set(opts.filter((o) => o.ok).map((o) => o.card));
    if (okCards.size === 1 && !opts.some((o) => o.ok && o.targets?.length)) A.ui.card = [...okCards][0] ?? null;
    return render();
  }
  if (el.dataset.card && A.ui.group) {
    const idx = +el.dataset.card, opts = options(def, A.S, A.view).filter((o) => o.group === A.ui.group && o.card === idx);
    if (!opts.some((o) => o.ok)) { A.ui.note = opts.find((o) => o.reason)?.reason || "That card can't do this."; return render(); }
    A.ui.card = idx; A.ui.note = ''; return render();
  }
  if (el.dataset.paycustom != null && A.pay) { A.pay.custom = !A.pay.custom; return render(); }
  if (el.dataset.payset && A.pay) { A.pay.spend = JSON.parse(el.dataset.payset); return render(); }
  if (el.dataset.paystep && A.pay) {
    const [col, d] = el.dataset.paystep.split(':');
    if (!A.pay.spend) A.pay.spend = { ...ui.payInfo(A.S, A.view, A.pay.a).ranked[0].spend };
    A.pay.spend[col] = Math.max(0, (A.pay.spend[col] | 0) + +d); return render();
  }
  if (el.dataset.opt) { A.pay = null; return doAction(JSON.parse(el.dataset.opt)); }
  if (el.dataset.target && def.directTap) {
    const t = el.dataset.target;
    const ok = options(def, A.S, A.view).filter((o) => o.ok && o.targets?.includes(t));
    const distinct = [...new Map(ok.map((o) => [JSON.stringify(o.action), o])).values()];
    if (distinct.length === 1 && !(def.sheetFor && def.sheetFor(t, distinct))) return doAction(distinct[0].action);
    if (distinct.length) { A.sheet = t; A.modal = 'sheet'; return render(); }
    return;
  }
  if (el.dataset.target && A.ui.group) {
    const t = el.dataset.target;
    const ok = options(def, A.S, A.view).filter((o) => o.ok && o.group === A.ui.group && o.targets?.includes(t) && (A.ui.card == null || o.card === A.ui.card));
    const distinct = [...new Map(ok.map((o) => [JSON.stringify({ ...o.action, card: undefined }), o])).values()];
    if (distinct.length === 1) return doAction(distinct[0].action);
    A.ui.target = t; return render();
  }
});

document.addEventListener('change', (e) => {
  const s = e.target.closest('select[data-chg]');
  if (!s) return;
  if (s.dataset.chg === 'sfx') setSound(s.value === 'on');
  if (s.dataset.chg === 'theme') { A.theme = s.value; store.set('bg-theme', s.value); }
  s.blur(); render();
});

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && (A.modal === 'log')) H.closeModal(); });

function wireTips() {
  const map = $('map');
  map.addEventListener('mousemove', (e) => {
    if (A.tipPinned || !A.S) return;
    const g = e.target.closest('[data-tip]');
    if (!g) return hideTip();
    showTip(ui.tooltip(A.S, g.dataset.tip, A.view), e.clientX, e.clientY);
  });
  map.addEventListener('mouseleave', () => !A.tipPinned && hideTip());
  map.addEventListener('click', (e) => {
    if (e.target.closest('[data-target]') && (A.ui.group || def.directTap)) return;
    const g = e.target.closest('[data-tip]');
    if (!g || !A.S) return;
    e.stopPropagation(); showTip(ui.tooltip(A.S, g.dataset.tip, A.view), e.clientX, e.clientY); A.tipPinned = true;
  });
  $('right').addEventListener('mouseover', (e) => {
    const c = e.target.closest('[data-card]');
    if (!c || !A.S || !matchMedia('(hover: hover)').matches) return;
    const r = c.getBoundingClientRect(); showTip(cardTip(+c.dataset.card), r.left - 320, r.top);
  });
  $('right').addEventListener('mouseout', (e) => { if (e.target.closest('[data-card]') && !A.tipPinned) hideTip(); });
}

// ---------- boot ----------
export async function boot() {
  wireTips();
  setInterval(turnTick, 250);
  if (firebaseConfig) {
    const net = await import('./net.js');
    A.net = net.init({ def, A, begin, render, schedule, changed, botNames, COLORS, openSetup });
  } else openSetup();
}
if (typeof document !== 'undefined') boot();
