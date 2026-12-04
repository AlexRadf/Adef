// Messages from the keeper (the person running this copy of the game), through the relay.
// The station server holds them (api/messages); the keeper sends them from the relay terminal.
// They arrive over the radio while you're playing, and wait on the forecast terminal, where
// you can reply. With no server (a plain static copy) this quietly does nothing.
const KEY = 'kelda.inbox';
const POLL = 90_000;

function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && Array.isArray(v.list)) return v; } catch { /* none */ }
  return { last: 0, list: [] };
}
const save = (box) => { try { localStorage.setItem(KEY, JSON.stringify(box)); } catch { /* blocked */ } };

export function installRelayMessages(G) {
  G.inbox = load();
  G.inboxQueue = [];
  let busy = false;
  const poll = async () => {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const r = await fetch(`api/messages?op=${encodeURIComponent(G.save.opId)}&since=${G.inbox.last}`);
      const j = r.ok ? await r.json() : null;
      for (const m of (j && j.messages) || []) {
        if (m.id <= G.inbox.last) continue;
        G.inbox.last = m.id;
        G.inbox.list.push({ id: m.id, t: m.t, text: String(m.text), from: String(m.from || 'the relay'), heard: false });
        G.inboxQueue.push(G.inbox.list[G.inbox.list.length - 1]);
      }
      if (G.inbox.list.length > 30) G.inbox.list.splice(0, G.inbox.list.length - 30);
      save(G.inbox);
    } catch { /* no server: no relay */ }
    busy = false;
  };
  G.pollRelay = poll;
  poll();
  setInterval(poll, POLL);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  // anything that arrived while the game wasn't playing waits until you are
  for (const m of G.inbox.list) if (!m.heard) G.inboxQueue.push(m);
}

// Called every frame: one message at a time, only while you're walking about.
export function tickRelayMessages(G) {
  if (!G.inboxQueue || !G.inboxQueue.length || G.scene !== 'play' || G.ui.open || G.rebuild) return;
  if (G.ui.subQueue.length > 1) return;
  const m = G.inboxQueue.shift();
  m.heard = true; save(G.inbox);
  G.audio.blip(1200, 0.06, 'sine', 0.04); setTimeout(() => G.audio.blip(900, 0.08, 'sine', 0.04), 120);
  G.say(`[${m.from}] ${m.text}`, Math.max(6, m.text.length / 14)); // {op} becomes their operator ID
  G.msg('Something came through on the relay. It\'s on the terminal too.');
}

export async function sendReply(G, text) {
  try {
    const r = await fetch('api/reply', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: G.save.opId, text }) });
    return r.ok;
  } catch { return false; }
}
