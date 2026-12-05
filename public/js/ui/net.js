// Online play: anonymous sign-in, lobby with seats/colours/bots, and a single
// shared game document synced with version-checked transactions.
// Trust-based: the whole state (including hands) is in the document; the UI
// only shows each player their own hand. Bots run in the host's browser.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, onSnapshot, runTransaction, updateDoc, serverTimestamp, connectFirestoreEmulator, collection, addDoc, query, orderBy, limitToLast } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { firebaseConfig } from '../firebase-config.js';
import { newGame } from '../core/engine.js';
import { createChat } from './chat.js';

export function init(api) {
  const { def, A, begin, changed, botNames, COLORS, openSetup } = api;
  const fb = initializeApp(firebaseConfig), auth = getAuth(fb), db = getFirestore(fb);
  if (['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emu')) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  const $L = document.getElementById('lobby'), $W = document.querySelector('.wrap');
  const e = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const getName = () => { try { return localStorage.getItem('bg-name') || ''; } catch { return ''; } };
  const setName = (n) => { try { localStorage.setItem('bg-name', n); } catch {} };
  let uid = null, code = null, unsub = null, G = null, mySeat = -1, localVersion = 0, saving = false, dirty = false, forceNext = false, lobbyErr = '', started = false;
  const gref = () => doc(db, 'games', code);
  // Chat lives in games/{code}/chat next to the game document.
  const chat = createChat();
  let chatT = null, chatCode = null;
  function chatTransport(c) {
    const col = collection(db, 'games', c, 'chat');
    return {
      subscribe: (cb) => onSnapshot(query(col, orderBy('at'), limitToLast(100)),
        (snap) => cb(snap.docs.map((d) => d.data({ serverTimestamps: 'estimate' }))), () => {}),
      send: ({ text }) => {
        const s = G?.seats?.[mySeat];
        return addDoc(col, { uid, name: (s?.name || getName() || 'Player').slice(0, 20), color: s?.color || null, text, at: serverTimestamp() });
      },
    };
  }
  function syncChat() {
    if (!code || !uid) { chat.detach(); chatT = null; chatCode = null; return; }
    if (chatCode !== code) { chatCode = code; chatT = chatTransport(code); }
    chat.attach(chatT, { uid, gameKey: code });
  }
  const link = () => `${location.origin}${location.pathname}?g=${code}`;

  function toast(t) { const el = document.getElementById('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 3500); }
  function show(html) { $W.hidden = true; $L.hidden = false; $L.innerHTML = `<div class="card2">${html}</div>`; }
  function needName() { const n = (document.getElementById('lb-name')?.value || getName()).trim(); if (!n) { toast('Enter your name first.'); return null; } setName(n); return n; }

  function home(msg) {
    if (unsub) { unsub(); unsub = null; }
    code = null; G = null; A.online = false; started = false; syncChat(); history.replaceState(null, '', location.pathname);
    const counts = []; for (let n = def.minPlayers; n <= def.maxPlayers; n++) counts.push(n);
    show(`<h1>${e(def.name)}</h1><p class="sub">Play with friends online. Bots can fill empty seats.</p>${msg ? `<p class="err">${e(msg)}</p>` : ''}
      <h2>Your name</h2><input id="lb-name" maxlength="20" value="${e(getName())}" placeholder="What friends will see">
      <h2>Start a new game</h2><div class="row">${counts.map((n) => `<button type="button" class="primary" data-lb="create" data-n="${n}">${n} players</button>`).join('')}</div>
      <h2>Join a game</h2><div class="row"><input id="lb-code" maxlength="6" placeholder="Game code" style="flex:1;text-transform:uppercase"><button type="button" data-lb="join">Join</button></div>
      <h2>Practice</h2><button type="button" class="wide" data-lb="offline">Play offline on this device</button>`);
  }

  async function create(n) {
    const name = needName(); if (!name) return;
    const AZ = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    for (let i = 0; i < 8; i++) {
      const c = Array.from({ length: 4 }, () => AZ[Math.floor(Math.random() * AZ.length)]).join(''), ref = doc(db, 'games', c);
      if ((await getDoc(ref)).exists()) continue;
      await setDoc(ref, { code: c, gameId: def.id, hostUid: uid, status: 'lobby', settings: { botLevel: 'devious', coach: false },
        seats: Array.from({ length: n }, (_, k) => (k === 0 ? { uid, name, bot: false, color: COLORS[0][1] } : { uid: null, name: '', bot: false })),
        version: 0, state: null, lastHumanUid: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      return join(c);
    }
    toast('Could not create a game. Try again.');
  }

  function join(c) {
    c = (c || '').trim().toUpperCase(); if (!c) return;
    if (unsub) unsub();
    code = c; localVersion = 0; started = false; history.replaceState(null, '', `?g=${c}`);
    show('<p class="sub">Connecting…</p>');
    unsub = onSnapshot(gref(), (snap) => {
      if (!snap.exists()) return home(`No game found with code ${c}.`);
      G = snap.data();
      if (G.gameId && G.gameId !== def.id) return home('That code belongs to a different game.');
      onGame();
    }, () => home('Could not reach that game. Check the code and your connection.'));
  }

  function onGame() {
    syncChat();
    A.isHost = G.hostUid === uid; mySeat = G.seats.findIndex((s) => s.uid === uid);
    if (G.status === 'lobby') { started = false; A.online = false; localVersion = 0; return renderLobby(); }
    if (mySeat < 0) return show(`<h1>${e(def.name)}</h1><p>Game <b>${e(code)}</b> has already started without you.</p><button type="button" data-lb="home">Back</button>`);
    $L.hidden = true; $W.hidden = false;
    if (G.version !== localVersion) apply();
  }

  function apply() {
    let st; try { st = JSON.parse(G.state); } catch { return; }
    if ((st.schema || 1) !== (def.schema || 1)) return show(`<h1>${e(def.name)}</h1><p>This game was saved by a different version of the app and can't be loaded safely.</p>${A.isHost ? '<button type="button" data-lb="relobby">Back to lobby</button>' : ''} <button type="button" data-lb="home">Home</button>`);
    localVersion = G.version;
    if (!started) { started = true; begin(st, { view: mySeat, online: true, isHost: A.isHost }); return; }
    A.S = st; A.view = mySeat; A.isHost = G.hostUid === uid;
    if (G.lastHumanUid !== uid) { A.undo = []; A.undoDeadline = 0; }
    changed(false);
  }

  function renderLobby() {
    const seats = G.seats, me = mySeat;
    const row = (s, i) => {
      let who, act = '';
      if (s.uid) {
        const taken = seats.filter((x, j) => j !== i && x.uid && x.color).map((x) => x.color);
        const sw = s.uid === uid ? `<span class="swatches" style="display:inline-flex;margin-right:8px">${COLORS.map(([n, c]) => `<button type="button" class="sw${s.color === c ? ' on' : ''}" style="background:${c};${taken.includes(c) ? 'opacity:.25' : ''}" data-lb="col" data-i="${i}" data-c="${c}" ${taken.includes(c) ? 'disabled' : ''} aria-label="${n}"></button>`).join('')}</span>` : `<span class="sw" style="display:inline-block;width:12px;height:12px;min-height:12px;background:${s.color || 'var(--line)'};margin-right:8px"></span>`;
        who = `${sw}<b>${e(s.name)}</b>${s.uid === G.hostUid ? ' <small>(host)</small>' : ''}${s.uid === uid ? ' <small>(you)</small>' : ''}`;
        if (s.uid === uid && !A.isHost) act = `<button type="button" data-lb="leave" data-i="${i}">Leave seat</button>`;
        else if (A.isHost && s.uid !== uid) act = `<button type="button" data-lb="kick" data-i="${i}">Remove</button>`;
      } else if (s.bot) { who = 'Bot'; if (A.isHost) act = `<button type="button" data-lb="bot" data-i="${i}">Open seat</button>`; }
      else { who = '<small>Open seat</small>'; if (me < 0) act += `<button type="button" class="primary" data-lb="sit" data-i="${i}">Sit here</button>`; if (A.isHost) act += ` <button type="button" data-lb="bot" data-i="${i}">Make bot</button>`; }
      return `<div class="seat"><span class="who">Seat ${i + 1}: ${who}</span>${act}</div>`;
    };
    const set = G.settings || {}, on = (b) => (b ? 'primary' : '');
    const counts = []; for (let n = def.minPlayers; n <= def.maxPlayers; n++) counts.push(n);
    show(`<h1>${e(def.name)}</h1><p class="sub">Game code</p><div class="codebox">${e(code)}</div>
      <div class="row"><button type="button" class="primary" data-lb="copy">Copy invite link</button><button type="button" data-lb="home">Leave</button></div>
      <h2>Seats</h2>${seats.map(row).join('')}${me < 0 ? `<h2>Your name</h2><input id="lb-name" maxlength="20" value="${e(getName())}">` : ''}
      ${A.isHost ? `<h2>Players</h2><div class="row">${counts.map((n) => `<button type="button" class="${on(seats.length === n)}" data-lb="size" data-n="${n}">${n}</button>`).join('')}</div>
      <h2>Bot strength</h2><div class="row">${(def.botLevels || [['devious', 'Devious'], ['normal', 'Normal']]).map(([k, nm]) => `<button type="button" class="${on((set.botLevel || 'devious') === k)}" data-lb="setting" data-k="botLevel" data-v="${k}">${nm}</button>`).join('')}</div>
      <h2>Coach and hints</h2><div class="row"><button type="button" class="${on(set.coach)}" data-lb="setting" data-k="coach" data-v="on">On</button><button type="button" class="${on(!set.coach)}" data-lb="setting" data-k="coach" data-v="off">Off</button></div>
      <p class="sub">Open seats become bots when you start. Bots play from your browser, so keep the game open. Settings lock once the game starts.</p>
      <button type="button" class="primary wide" data-lb="start">Start game</button>` : '<p class="sub">Waiting for the host to start.</p>'}
      ${lobbyErr ? `<p class="err">${e(lobbyErr)}</p>` : ''}`);
    lobbyErr = '';
  }

  async function seatTx(fn) {
    try {
      await runTransaction(db, async (tx) => {
        const d = (await tx.get(gref())).data();
        if (d.status !== 'lobby') throw new Error('The game has already started.');
        const seats = d.seats.map((x) => ({ ...x })), r = fn(seats, d);
        if (r) throw new Error(r);
        tx.update(gref(), { seats, updatedAt: serverTimestamp() });
      });
    } catch (err) { lobbyErr = err.message; if (G) renderLobby(); }
  }

  async function startGame() {
    const bots = G.seats.filter((s) => !s.uid);
    const names = botNames(bots.length, G.seats.filter((s) => s.uid).map((s) => s.name));
    const chosen = G.seats.map((s) => (s.uid ? s.color : null)), free = COLORS.map((c) => c[1]).filter((c) => !chosen.includes(c));
    let b = 0;
    const seats = G.seats.map((s, i) => (s.uid ? { ...s, color: chosen[i] || free.shift() } : { uid: null, name: names[b++], bot: true, color: free.shift() }));
    const st = newGame(def, { seats, settings: { botLevel: G.settings?.botLevel || 'devious', coach: !!G.settings?.coach } });
    try {
      await runTransaction(db, async (tx) => {
        if ((await tx.get(gref())).data().status !== 'lobby') throw new Error('Already started.');
        tx.update(gref(), { seats, status: 'playing', state: JSON.stringify(st), version: 1, lastHumanUid: null, updatedAt: serverTimestamp() });
      });
    } catch (err) { lobbyErr = err.message; renderLobby(); }
  }

  function push(force) {
    if (!code || !A.S) return;
    dirty = true; if (force) forceNext = true;
    if (saving) return;
    saving = true;
    (async () => {
      while (dirty) {
        dirty = false;
        const f = forceNext; forceNext = false;
        const st = A.S, me = A.view, out = JSON.stringify(st);
        const lastHuman = st.log.length && st.log[st.log.length - 1].pi === me ? uid : f ? uid : G?.lastHumanUid ?? null;
        let nv = null;
        try {
          await runTransaction(db, async (tx) => {
            const v = (await tx.get(gref())).data().version;
            if (!f && v !== localVersion) throw new Error('conflict');
            nv = v + 1;
            tx.update(gref(), { state: out, version: nv, status: st.over ? 'over' : 'playing', lastHumanUid: lastHuman, updatedAt: serverTimestamp() });
          });
          localVersion = nv;
        } catch (err) {
          if (err.message === 'conflict') { toast('Someone else moved first. Showing the latest game.'); G = (await getDoc(gref())).data(); localVersion = -1; apply(); dirty = false; }
          else toast('Could not save that move. Check your connection.');
        }
      }
      saving = false;
    })();
  }

  async function toLobby() {
    if (A.isHost) {
      if (!confirm('End this game for everyone and go back to the lobby?')) return;
      await updateDoc(gref(), { status: 'lobby', state: null, version: 0, lastHumanUid: null, updatedAt: serverTimestamp() });
    } else if (confirm('Leave this game? You can rejoin with the same link on this device.')) home();
  }

  const bar = () => `<div class="netbar">Game <b>${e(code)}</b> <button type="button" data-lb="copy">Copy invite link</button></div>`;

  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-lb]'); if (!b) return;
    const a = b.dataset.lb, i = +b.dataset.i;
    if (a === 'create') create(+b.dataset.n);
    else if (a === 'join') { if (needName()) join(document.getElementById('lb-code').value); }
    else if (a === 'offline') { if (unsub) unsub(); code = null; syncChat(); A.online = false; $L.hidden = true; $W.hidden = false; openSetup(); }
    else if (a === 'home') home();
    else if (a === 'copy') { try { await navigator.clipboard.writeText(link()); toast('Invite link copied.'); } catch { prompt('Copy this link:', link()); } }
    else if (a === 'sit') { const name = needName(); if (!name) return; seatTx((seats) => { if (seats.some((s) => s.uid === uid)) return 'You already have a seat.'; if (seats[i].uid || seats[i].bot) return 'That seat was just taken.'; const used = seats.filter((x) => x.uid && x.color).map((x) => x.color); seats[i] = { uid, name, bot: false, color: COLORS.map((c) => c[1]).find((c) => !used.includes(c)) || null }; }); }
    else if (a === 'leave' || a === 'kick') seatTx((seats) => { seats[i] = { uid: null, name: '', bot: false }; });
    else if (a === 'bot') seatTx((seats) => { if (seats[i].uid) return 'Someone is sitting there.'; seats[i] = { uid: null, name: '', bot: !seats[i].bot }; });
    else if (a === 'col') { const c = b.dataset.c; seatTx((seats) => { if (seats[i].uid !== uid) return "That isn't your seat."; if (seats.some((x, j) => j !== i && x.uid && x.color === c)) return 'Someone already chose that colour.'; seats[i] = { ...seats[i], color: c }; }); }
    else if (a === 'size') { const n = +b.dataset.n; seatTx((seats) => { while (seats.length < n) seats.push({ uid: null, name: '', bot: false }); while (seats.length > n) { if (seats[seats.length - 1].uid) return 'Remove the player in the last seat first.'; seats.pop(); } }); }
    else if (a === 'setting' && A.isHost) await updateDoc(gref(), { [`settings.${b.dataset.k}`]: b.dataset.k === 'coach' ? b.dataset.v === 'on' : b.dataset.v, updatedAt: serverTimestamp() });
    else if (a === 'start') startGame();
    else if (a === 'relobby') await updateDoc(gref(), { status: 'lobby', state: null, version: 0, lastHumanUid: null, updatedAt: serverTimestamp() });
  });

  onAuthStateChanged(auth, (u) => {
    if (!u || uid) return;
    uid = u.uid;
    const g = new URLSearchParams(location.search).get('g');
    if (g) join(g); else home();
  });
  show('<p class="sub">Connecting…</p>');
  signInAnonymously(auth).catch((err) => show(`<h1>${e(def.name)}</h1><p class="err">Couldn't sign in (${e(err.code || err.message)}). Check that Anonymous sign-in is enabled in Firebase Authentication.</p><button type="button" data-lb="offline">Play offline instead</button>`));

  return { push, toLobby, bar };
}
