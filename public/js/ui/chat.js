// Text chat for online games: a floating button with an unread badge that
// opens a bottom drawer with the message list, quick reactions and a text box.
// Transport-agnostic: net.js passes a Firestore transport; tests pass a fake.
//   transport.subscribe(onMessages) -> unsubscribe   (onMessages gets the full sorted list)
//   transport.send({ text })        -> Promise
const QUICK = ['Nice combo!', 'Ouch', 'Your turn!', 'One sec', 'GG'];
const MAX = 300;

export function createChat() {
  const e = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const root = document.createElement('div');
  root.className = 'chat';
  root.hidden = true;
  root.innerHTML = `
    <button type="button" class="chat-fab" aria-label="Open chat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg><span class="chat-badge" hidden>0</span></button>
    <section class="chat-drawer" hidden role="dialog" aria-label="Chat">
      <header><b>Chat</b><button type="button" class="chat-close" aria-label="Close chat">&times;</button></header>
      <ol class="chat-list" aria-live="polite"></ol>
      <div class="chat-quick">${QUICK.map((q) => `<button type="button" data-q="${e(q)}">${e(q)}</button>`).join('')}</div>
      <form class="chat-form"><input class="chat-input" maxlength="${MAX}" placeholder="Message" autocomplete="off" enterkeyhint="send"><button type="submit" class="primary">Send</button></form>
    </section>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const fab = $('.chat-fab'), badge = $('.chat-badge'), drawer = $('.chat-drawer'), list = $('.chat-list'), input = $('.chat-input');

  let transport = null, unsub = null, msgs = [], myUid = null, lastSeen = 0, lastSent = 0, open = false, storeKey = null;
  const readSeen = () => { try { return +localStorage.getItem(storeKey) || 0; } catch { return 0; } };
  const writeSeen = () => { try { localStorage.setItem(storeKey, String(lastSeen)); } catch {} };
  const when = (m) => (typeof m.at === 'number' ? m.at : m.at?.toMillis?.() ?? Date.now());

  function render() {
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    list.innerHTML = msgs.length ? msgs.map((m) => {
      const mine = m.uid === myUid, t = new Date(when(m));
      const time = t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      return `<li class="${mine ? 'mine' : ''}"><span class="who" style="color:${e(m.color || 'inherit')}">${e(mine ? 'You' : m.name || 'Player')}</span><span class="txt">${e(m.text)}</span><time>${time}</time></li>`;
    }).join('') : '<li class="empty">No messages yet. Say hi.</li>';
    if (open || atBottom) list.scrollTop = list.scrollHeight;
    const unread = open ? 0 : msgs.filter((m) => m.uid !== myUid && when(m) > lastSeen).length;
    badge.hidden = !unread; badge.textContent = unread > 9 ? '9+' : String(unread);
    if (open && msgs.length) { lastSeen = Math.max(lastSeen, ...msgs.map(when)); writeSeen(); }
  }

  function setOpen(v) {
    open = v; drawer.hidden = !v; fab.hidden = v;
    render();
    if (v && matchMedia('(pointer:fine)').matches) input.focus();
  }

  async function send(text) {
    text = String(text || '').trim().slice(0, MAX);
    if (!text || !transport) return;
    const now = Date.now();
    if (now - lastSent < 1000) return;
    lastSent = now;
    try { await transport.send({ text }); input.value = ''; }
    catch { input.value = text; list.insertAdjacentHTML('beforeend', '<li class="err">Message not sent. Check your connection.</li>'); list.scrollTop = list.scrollHeight; }
  }

  fab.addEventListener('click', () => setOpen(true));
  $('.chat-close').addEventListener('click', () => setOpen(false));
  $('.chat-form').addEventListener('submit', (ev) => { ev.preventDefault(); send(input.value); });
  root.querySelector('.chat-quick').addEventListener('click', (ev) => { const b = ev.target.closest('[data-q]'); if (b) send(b.dataset.q); });
  document.addEventListener('keydown', (ev) => { if (open && ev.key === 'Escape') setOpen(false); });

  return {
    // Join a game's chat (lobby or in play). Safe to call again for the same game.
    attach(t, { uid, gameKey }) {
      if (transport === t) return;
      this.detach();
      transport = t; myUid = uid; storeKey = `chat-seen-${gameKey}`; lastSeen = readSeen(); msgs = [];
      root.hidden = false; setOpen(false);
      unsub = t.subscribe((m) => { msgs = m; render(); });
    },
    detach() {
      if (unsub) unsub();
      unsub = null; transport = null; msgs = []; root.hidden = true; open = false; drawer.hidden = true; fab.hidden = false;
    },
    get attached() { return !!transport; },
  };
}
