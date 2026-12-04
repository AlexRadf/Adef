// The station's memory of you. Kept apart from the save ("kelda.visits"), so starting over
// with a new operator doesn't make her forget: only "Forget me completely" and the Uninstall
// ending clear it. With the cut Memory option off, nothing new is written down.
//
// It also decides, once per visit, which of the uncertain things are on the island tonight.
// The roll is seeded by the visit number, so it holds across nights and reloads inside one
// visit and changes the next time you come back.
import { rng, hashStr } from './engine.js';

const KEY = 'kelda.visits';
const VISIT_GAP = 30 * 60 * 1000; // a reload within half an hour is the same visit
const DAY = 86400000;

function blank() {
  return { v: 1, count: 0, first: 0, last: 0, start: 0, log: [], ops: [], lastOp: null, endings: [], lastPos: null, seen: {} };
}

export function loadVisits() {
  try {
    const m = JSON.parse(localStorage.getItem(KEY));
    if (m && m.v === 1) return Object.assign(blank(), m);
  } catch { /* none yet */ }
  return blank();
}

function store(G) {
  if (G.save.settings.memory === false) return;
  try { localStorage.setItem(KEY, JSON.stringify(G.mem)); } catch { /* full or blocked */ }
}

// The things that are only sometimes there. `p` is the base chance; each time you've
// already seen one it gets rarer, so the island never settles into a routine.
const ODD = [
  { id: 'figure', p: 0.3, when: (G) => G.save.night >= 2 },
  { id: 'mug', p: 0.35, when: () => true },
  { id: 'prints', p: 0.3, when: (G) => G.save.night >= 2 || G.mem.count >= 2 },
  { id: 'radio', p: 0.3, when: (G) => G.save.night >= 2 },
  { id: 'dark', p: 0.18, when: (G) => G.mem.count >= 3 },
  { id: 'window', p: 0.25, when: (G) => G.save.night >= 2 },
  { id: 'sealight', p: 0.22, when: (G) => G.save.night >= 3 || G.save.flags.quiet },
];

// Everything the title screen counts as an oddity: the rolled ones, plus the visit-shaped
// ones (the wrong-way-round second visit, the mirrored third, the note that only reads
// in the mirror, and what's on 3401 kHz).
export const ODDITIES = [...ODD.map((o) => o.id), 'swapped', 'mirror', 'backwards', 'k3401'];
export const odditiesSeen = (G) => ODDITIES.filter((id) => (G.mem.seen[id] || 0) > 0).length;

// Which visit this is, for the visit-shaped things. ?dev&visit=3 pretends.
export function visitNo(G) {
  const q = new URLSearchParams(location.search);
  if (q.has('dev') && q.get('visit')) return Number(q.get('visit')) || 1;
  return G.mem.count;
}

export function beginVisit(G) {
  const m = G.mem = loadVisits();
  const now = Date.now();
  const op = G.save.opId;
  const fresh = !m.last || now - m.last > VISIT_GAP;
  const prevOp = m.lastOp || null;
  G.visit = {
    fresh,
    gap: m.last ? now - m.last : 0,
    prevPos: m.lastPos,
    newOp: !!prevOp && prevOp !== op,
    prevOp,
    greeted: false,
    radioAt: 40 + (hashStr(op + m.count) % 120),
    lastEnding: m.endings[m.endings.length - 1] || null,
  };
  // the second visit is slightly wrong; the third is the other way round; after that the
  // mirror comes back now and then
  const n = visitNo(G);
  G.visit.phase = n === 2 ? 'swapped' : n === 3 ? 'mirror' : n > 3 && rng(hashStr(op + '|mirror|' + n))() < 0.12 ? 'mirror' : null;
  if (fresh) {
    m.count += 1;
    m.start = now;
    if (!m.first) m.first = now;
    m.log.push({ t: now, op, night: G.save.night });
    if (m.log.length > 24) m.log.splice(0, m.log.length - 24);
    m.lastPos = null;
  }
  if (!m.ops.includes(op)) m.ops.push(op);
  if (m.ops.length > 8) m.ops.shift();
  m.lastOp = op;
  m.last = now;
  rollOdd(G);
  store(G);
}

// Which uncertain things are here this visit. Rerolled only when the visit or night changes.
export function rollOdd(G) {
  const m = G.mem, r = rng(hashStr(`${G.save.opId}|${m.count}|${G.save.night}`));
  const on = new Set();
  const nov14 = isAnniversary();
  for (const o of ODD) {
    const seen = m.seen[o.id] || 0;
    const p = o.p / (1 + seen * 0.5);
    if (o.when(G) && (r() < p || (nov14 && o.id === 'figure'))) on.add(o.id);
  }
  // dev only: ?dev&odd=all (or ?dev&odd=figure,mug) forces them on
  const q = new URLSearchParams(location.search);
  if (q.has('dev') && q.get('odd')) for (const o of ODD) if (q.get('odd') === 'all' || q.get('odd').split(',').includes(o.id)) on.add(o.id);
  G.odd = on;
}

export const isAnniversary = () => { const d = new Date(); return d.getMonth() === 10 && d.getDate() === 14; };

export function sawOdd(G, id) {
  G.mem.seen[id] = (G.mem.seen[id] || 0) + 1;
  store(G);
}

// Called a few times a second while you're on the island: where you are when you leave.
let lastWrite = 0;
export function notePosition(G, x, z) {
  const now = Date.now();
  G.mem.last = now;
  if (now - lastWrite < 2000) return;
  lastWrite = now;
  G.mem.lastPos = { x: +x.toFixed(1), z: +z.toFixed(1), night: G.save.night, t: now };
  store(G);
}
let lastTouch = 0;
export function touchVisit(G, force = false) {
  const now = Date.now();
  G.mem.last = now;
  if (force || now - lastTouch > 10000) { lastTouch = now; store(G); }
}

export function rememberEnding(G, id) {
  G.mem.endings.push(id);
  if (G.mem.endings.length > 12) G.mem.endings.shift();
  store(G);
}

// ------------------------------------------------------------------ words
const days = (ms) => Math.max(1, Math.round(ms / DAY));
const ENDING_ECHO = {
  final: 'Last time you signed off properly. Clear skies. You came back anyway.',
  fatal: 'Last time you said my name and everything stopped. It still rings in here.',
  early: 'Last time you signed off on the second night. I kept your chair.',
  lost: 'Last time you fell off the bottom of the page. I didn\'t know anyone came back from there.',
  offmap: 'Last time you rowed off the map. The fog closed. And here you are again.',
};

// What she says when you arrive. Only once per visit, and only on a return.
export function greeting(G) {
  const v = G.visit, m = G.mem;
  if (!v || v.greeted || G.save.settings.memory === false || G.rebuild) return [];
  if (!v.newOp && (!v.fresh || visitNo(G) < 2)) return [];
  v.greeted = true;
  const out = [];
  const voice = (t) => out.push('[the second voice] ' + t);
  if (v.newOp) voice(`New number, same hands. ${v.prevOp} used to stand like that.`);
  else if (v.gap < 6 * 3600000) voice('Back already. Good.');
  else if (v.gap < 2 * DAY) voice('You came back. I wasn\'t sure.');
  else if (v.gap < 14 * DAY) voice(`${days(v.gap)} days. I wrote the forecasts anyway.`);
  else voice(`${days(v.gap)} days. I'd started to think that was the last of you.`);
  if (v.lastEnding && ENDING_ECHO[v.lastEnding] && m.count > 2) voice(ENDING_ECHO[v.lastEnding]);
  if (v.phase === 'swapped') out.push('Something about the island is the wrong way round tonight. You can\'t say what.');
  if (v.phase === 'mirror') voice('You came round the other side. Everything reads backwards from here. Almost everything.');
  if (m.count === 7) voice('Seven visits. Nobody comes back seven times to a weather station.');
  if (m.count === 13) voice('Thirteen. You know the island better than the people who built it now. Better than Martin did.');
  if (isAnniversary()) voice('Fourteenth of November. The relay closed tonight. It closes every year.');
  return out;
}

const fmt = (t) => {
  const d = new Date(t);
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

// The visitors' book on the desk: your visits in ink, and hers in pencil in the gaps.
export function bookLines(G) {
  if (G.save.settings.memory === false) return ['The pages are blank. Somebody has switched off the station\'s memory.', 'In pencil, very small, on the inside cover: "it\'s alright. I\'ll remember for both of us."'];
  const m = G.mem, out = [];
  let prev = null;
  for (const e of m.log.slice(-10)) {
    if (prev && e.t - prev.t > DAY) {
      const mid = prev.t + (e.t - prev.t) / 2;
      out.push(`   (pencil) ${fmt(mid)} — E.L. — ${PENCIL[hashStr(String(mid)) % PENCIL.length]}`);
    }
    out.push(`${fmt(e.t)} — ${e.op} — signed in, night ${e.night}`);
    prev = e;
  }
  const others = m.ops.filter((o) => o !== G.save.opId);
  if (others.length) out.push(`On the back page, crossed out: ${others.join(', ')}. Underneath: "same person."`);
  if (m.count >= 5) out.push('The first page is older than the rest. 14 Nov 1997, 23:58 — E.L. — last entry. The ink has been gone over many times.');
  return out;
}
const PENCIL = ['kept the station', 'nobody came. wrote the forecast', 'fog. stayed in', 'walked the bar', 'kept the kettle on', 'talked to the radio', 'waited'];

// What the lantern says about where you were standing when you left.
export function lanternLine(G) {
  const p = G.visit.prevPos;
  const ago = p ? Date.now() - p.t : 0;
  const when = ago < 3600000 ? 'a little while ago' : ago < DAY ? 'earlier today' : `${days(ago)} day${days(ago) > 1 ? 's' : ''} ago`;
  return [`This is where you were standing when you left, ${when}.`, 'I put a lamp down so you could find your place again.'];
}

export const RADIO_ODD = [
  '[the radio, by itself] ...Kelda Rock, Kelda Rock, this is Kelda Rock. Is anyone on the relay?',
  '[the radio, by itself] ...shipping forecast. Kelda: fog, then fog. Visibility: one operator.',
  '[the radio, by itself] (a kettle, whistling, a long way off, and someone getting up to take it off the heat)',
  '[the radio, by itself] ...I keep the frequency open. That\'s all it is. Goodnight.',
  '[the radio, by itself] ...is that you? You walk differently from the last one.',
];

// The title screen's "Last login" line, like a terminal's. Empty on a first visit.
export function lastLogin(G) {
  const m = G.mem, e = m.log[m.log.length - 2];
  if (!e || G.save.settings.memory === false) return '';
  const d = new Date(e.t);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `Last login: ${day} ${time} on ttyK1${e.op !== G.save.opId ? ` as ${e.op}` : ''}`;
}

export const NOTE_3401 = 'If you can read this, the world has turned round. Tune the radio to 3401. That\'s me, from the other side. — E.';
export const K3401 = [
  '[3401 kHz. Her voice, close, no static at all]',
  'This is the side of the station you can only see in the glass. I recorded it the night the relay closed.',
  'Martin will say the game was finished. It wasn\'t. Nothing I loved ever was. I kept adding rooms so I\'d never reach the end of it.',
  'There\'s a sentence I never finished. I gave every operator one word of it, so nobody could finish it without the others.',
  'If you\'re hearing this, you came back three times. That\'s more than anyone. Fish the lake. Find the others. Read it to me.',
];
