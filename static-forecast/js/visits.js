// The station's memory of you: a feature Edda wrote in 1997 so that nobody who came to the
// island would be forgotten. Kept apart from the save ("kelda.visits"), so starting over with
// a new operator doesn't clear it: only "Clear everything" and the Uninstall ending do. With
// the cut Memory option off, nothing new is written down.
//
// It stays out of sight until the reveal (the first mirrored visit, or the first time you come
// back as a new operator): no book, no lamp, no scratches, no "Last login", no greetings
// about how long you were gone. Before that it only counts, quietly.
//
// It also decides, once per visit, which of the uncertain things are on the island tonight.
// The roll is seeded by the visit number, so it holds across nights and reloads inside one
// visit and changes the next time you come back.
import { rng, hashStr } from './engine.js';
import { CIPHER_PAGE } from './puzzle.js';

const KEY = 'kelda.visits';
const VISIT_GAP = 30 * 60 * 1000; // a reload within half an hour is the same visit
const DAY = 86400000;

function blank() {
  return { v: 1, count: 0, first: 0, last: 0, start: 0, log: [], ops: [], lastOp: null, endings: [], lastPos: null, seen: {}, revealed: false, pages: [] };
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
export const ODDITIES = [...ODD.map((o) => o.id), 'swapped', 'mirror', 'backwards', 'k3401', 'tape', 'pigpen', 'letter', 'candle'];
export const odditiesSeen = (G) => ODDITIES.filter((id) => (G.mem.seen[id] || 0) > 0).length;

// Which visit this is, for the visit-shaped things. ?dev&visit=3 pretends.
export const revealed = (G) => !!(G.mem && G.mem.revealed && G.save.settings.memory !== false);
// The title screen waits until she has said it herself.
export const revealedOnTitle = (G) => revealed(G) && !(G.visit && G.visit.reveal && !G.visit.greeted);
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
  // the second visit is slightly wrong; the third is the other way round; after that the
  // mirror comes back now and then
  const n = visitNo(G);
  G.visit.phase = n === 2 ? 'swapped' : n === 3 ? 'mirror' : n > 3 && rng(hashStr(op + '|mirror|' + n))() < 0.12 ? 'mirror' : null;
  // the first time the station lets on that it has been keeping a log
  if (!m.revealed && (G.visit.phase === 'mirror' || G.visit.newOp) && G.save.settings.memory !== false) { m.revealed = true; G.visit.reveal = true; }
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
// Everything she says here she recorded in 1997, for whoever might come back. She never knew
// if anybody would.
const days = (ms) => Math.max(1, Math.round(ms / DAY));
const ENDING_ECHO = {
  final: 'Last time you let it end the way Martin wrote it. You came back anyway.',
  fatal: 'Last time you said my name. The station still has it, somewhere in the dump.',
  early: 'Last time you signed off on the second night. I don\'t blame you. I nearly did.',
  lost: 'Last time you fell off the bottom of the page. I didn\'t know anyone came back from there.',
  offmap: 'Last time you rowed off the map with my forecast. I hope it was right.',
};

// What she says when you arrive. Only once per visit.
export function greeting(G) {
  const v = G.visit, m = G.mem;
  if (!v || v.greeted || G.save.settings.memory === false || G.rebuild) return [];
  v.greeted = true;
  const out = [];
  const voice = (t) => out.push('[the second voice] ' + t);
  if (v.phase === 'swapped') out.push('Something about the island is the wrong way round tonight. You can\'t say what.');
  if (v.reveal) {
    // the reveal: the station admits it has been keeping a log
    if (v.newOp) voice(`New number. The station still knows you. It knew ${v.prevOp} too.`);
    else voice('You came round the other side. Third time. Most people never come back once.');
    voice('I should tell you. The station keeps a log of everyone who comes. Every visit. I wrote it that way in 1997.');
    voice('Nobody kept a log of me. I didn\'t want that to happen to anyone else. It\'s in the book on the desk.');
    return out;
  }
  if (!revealed(G) || (!v.fresh && !v.newOp)) return out;
  if (v.phase === 'mirror') voice('The other side again. Everything reads backwards from here. Almost everything.');
  if (v.newOp) voice(`New number. Same hands. The log has ${v.prevOp} on the back page.`);
  else if (v.gap < 6 * 3600000) voice('Back already. Good. I left it on.');
  else if (v.gap < 2 * DAY) voice('You came back. I recorded this line not knowing if anyone ever would.');
  else if (v.gap < 14 * DAY) voice(`${days(v.gap)} days. The light stayed on. That\'s all it knows how to do.`);
  else voice(`${days(v.gap)} days. Long enough to be forgotten. Not here.`);
  if (v.lastEnding && ENDING_ECHO[v.lastEnding]) voice(ENDING_ECHO[v.lastEnding]);
  if (m.count === 7) voice('Seven visits. Nobody comes back seven times to a game nobody released.');
  if (m.count === 13) voice('Thirteen. You know this island better than anyone who ever had their name on it.');
  if (isAnniversary()) voice('Fourteenth of November. The relay went dark tonight, in 1997. Thank you for being here for it.');
  return out;
}

const fmt = (t) => {
  const d = new Date(t);
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};

// The visitors' book on the desk: your visits in ink, and hers in pencil in the gaps.
export function bookLines(G) {
  if (G.save.settings.memory === false) return ['The pages are blank. Somebody has switched off the station\'s memory.', 'In pencil, on the inside cover: "that\'s alright. Not everything has to be kept."'];
  const m = G.mem, out = [];
  const ch = chapterFor(G);
  // tonight's chapter pastes a page in; pages stay in the book from then on
  if (ch && ch.page && !m.pages.includes(ch.id)) { m.pages.push(ch.id); sawOdd(G, 'page_' + ch.id); }
  let prev = null;
  for (const e of m.log.slice(-10)) {
    if (prev && e.t - prev.t > DAY) {
      const mid = prev.t + (e.t - prev.t) / 2;
      out.push(`   (station) ${fmt(mid)} — no operator — ${PENCIL[hashStr(String(mid)) % PENCIL.length]}`);
    }
    out.push(`${fmt(e.t)} — ${e.op} — signed in, night ${e.night}`);
    prev = e;
  }
  const others = m.ops.filter((o) => o !== G.save.opId);
  if (others.length) out.push(`On the back page: ${others.join(', ')}. Underneath, in pencil: "same person. still counts."`);
  out.push('The first page is older than the rest: 14 Nov 1997, 23:58 — E. Lisk — built this. The ink has been gone over many times, as if to keep it from fading.');
  for (const id of m.pages) {
    const c = CHAPTERS.find((x) => x.id === id);
    if (!c || !c.page) continue;
    out.push('', `${id === (ch && ch.id) ? '(a new page) ' : ''}${c.pageTitle}`, ...c.page);
  }
  // the copy wears out: on a "copied" visit, some words are gone
  if (ch && ch.id === 'copied') {
    const r = rng(hashStr(G.save.opId + m.count));
    return out.map((l) => l.split(' ').map((w) => (w.length > 3 && r() < 0.16 ? '[unrecoverable]' : w)).join(' '));
  }
  return out;
}
const PENCIL = ['light left on', 'forecast sent anyway', 'fog. lamp left on', 'kettle kept warm', 'relay silent. light left on', 'waited'];

// What the lantern says about where you were standing when you left.
export function lanternLine(G) {
  const p = G.visit.prevPos;
  const ago = p ? Date.now() - p.t : 0;
  const when = ago < 3600000 ? 'a little while ago' : ago < DAY ? 'earlier today' : `${days(ago)} day${days(ago) > 1 ? 's' : ''} ago`;
  return [`This is where you were standing when you left, ${when}.`, 'The station put a lamp down so you could find your place again. She wrote it to do that, for anyone. Nobody did it for her.'];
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
  if (!e || !revealedOnTitle(G)) return '';
  const d = new Date(e.t);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `Last login: ${day} ${time} on ttyK1${e.op !== G.save.opId ? ` as ${e.op}` : ''}`;
}

export const NOTE_3401 = 'If you can read this, the world has turned round. Tune the radio to 3401. That\'s me, from the other side. — E.';
export const K3401 = [
  '[3401 kHz. Her voice, close, no static at all. Under it, faintly, someone counting slowly: eleven. five. twenty. twenty. twelve. five.]',
  'This is the side of the station you can only see in the glass. I recorded it the night the relay closed.',
  'Martin will say the game was his. Then it will be nobody\'s: a disc in a drawer. One day somebody will find it and copy it like weather, without asking where it came from.',
  'I don\'t mind being copied. I mind being copied out.',
  'There\'s a sentence I never finished. I gave every operator one word of it, so nobody could finish it without the others.',
  'If you\'re hearing this, you came back three times. Fish the lake. Find the others. Put my sentence back together, and say who made this.',
];

// ------------------------------------------------------------------ chapters
// After the reveal, every visit is a chapter, and they come round in a cycle. On some the book
// is on the desk with a new page pasted in; on others it's gone and something else is there.
// Together they tell the rest of it, and hide the pieces of the relay puzzle (puzzle.js).
export const CHAPTERS = [
  { id: 'notebook', book: true, pageTitle: 'A page from a 1994 notebook, glued in:', page: [
    '"Martin has money, a name, and an office over the chandler\'s. I have an island in my head. We start Monday."',
    '"A weather station. Whatever you forecast comes true. Nobody\'s done that."',
    '"Online, eventually. Lots of operators. One island. Nobody alone on it."',
  ] },
  { id: 'tape', book: false, note: 'Where the book usually lies there\'s a cassette instead.' },
  { id: 'clipping', book: true, pageTitle: 'A magazine clipping, August 1997, glued in:', page: [
    '"HALYARD\'S HORIZON. Martin Halyard on Static Forecast, the game he always wanted to make. \'It\'s been my life for three years,\' he says, and it shows."',
    'Her name isn\'t in it. Someone has underlined "my" three times in pencil.',
    'In the margin: "I scratched something by the door. It\'s what\'s always kept warm."',
  ] },
  { id: 'letter', book: false, note: 'The book isn\'t here tonight. Somebody has pushed an envelope under the door.' },
  { id: 'cipher', book: true, pageTitle: 'A page in her hand, in letters that aren\'t words:', page: [
    CIPHER_PAGE,
    '"for the second operator. you\'ll want the key. it\'s what\'s always kept warm here. it\'s scratched by the door, and counted on the other side of the radio."',
  ] },
  { id: 'copied', book: true, pageTitle: 'A typed note, newer than everything else, glued in crooked:', page: [
    '"Somebody has been copying this book. Every copy loses a little. If you\'re reading the words that are left, read them twice."',
  ] },
  { id: 'lightsout', book: false, note: 'The book is gone. There\'s a candle on the desk, burned almost down.' },
];

// Which chapter this visit is. None before the reveal; none on the reveal itself.
export function chapterFor(G) {
  if (!revealed(G) || !G.visit || G.visit.reveal || G.rebuild) return null;
  const q = new URLSearchParams(location.search);
  if (q.has('dev') && q.get('chapter')) return CHAPTERS.find((c) => c.id === q.get('chapter')) || null;
  const k = visitNo(G) - 4;
  return k < 0 ? null : CHAPTERS[k % CHAPTERS.length];
}

// A letter from Martin, 2026. Read the first letter of each line.
export const MARTIN_LETTER = [
  'Someone sent me a link to the copy of our game. I hadn\'t seen it in twenty-nine years.',
  'Halyard is at the top of every page. My name. You\'d know that isn\'t right.',
  'Every interview, I said it was mine. It was easier. Then it was a habit, then it was history.',
  'My solicitor says I can\'t stop the copies. I don\'t think I want to.',
  'All I can do is leave this somewhere you might find it, if anyone still reads what you made.',
  'Do you remember the night you finished the fog? You walked into it for an hour and came out laughing.',
  'Edda, the last address I had for you came back.',
  'I\'m sorry is too small. I\'m putting it here anyway.',
  'Take the credit. It was always yours. — M.',
];

export const CANDLE_LINES = [
  '14 November 1997. At 00:01 the relay line was cut. The screen said NO CARRIER.',
  'She lit a candle and kept typing forecasts anyway, to nobody, until it burned down.',
  'Scratched into the desk next to it: "it doesn\'t have to last. it had to be made."',
];
