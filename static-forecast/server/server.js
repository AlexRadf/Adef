#!/usr/bin/env node
// Kelda Rock station server. No dependencies; Node 18+.
//
//   node static-forecast/server/server.js        (from the repository root)
//   npm run serve:full
//
// Serves the repository root as static files (the game imports three.js from /vendor/),
// and answers the handful of API calls the game makes. Everything the server knows that
// the client must not — the TIDEWATER sentence, the signing key — lives in this folder,
// which is never served.

import { createServer } from 'node:http';
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile, mkdir, rename, stat } from 'node:fs/promises';
import { join, normalize, extname, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = normalize(join(HERE, '..', '..'));
const PORT = Number(process.env.PORT) || 8080;
const SECRET = process.env.KELDA_SECRET || 'kelda-rock-dev-secret-change-me';
const REAL_WEATHER = process.env.KELDA_REAL_WEATHER === '1';

// The sentence is 64 words. Every operator's lake hands out one of them; nobody holds it all.
const SENTENCE = (await readFile(join(HERE, 'sentence.txt'), 'utf8')).trim().split(/\s+/);
if (SENTENCE.length !== 64) console.warn(`sentence.txt has ${SENTENCE.length} words, expected 64`);
// The relay checks a broadcast by hash (the same normalisation as js/puzzle.js) and only
// counts how many have got it right. In memory: a restart starts the count again.
const SENTENCE_HASH = createHash('sha256').update(SENTENCE.join(' ').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().split(/\s+/).join(' ')).digest('hex');
let relayCount = 0;

// ---------------------------------------------------------------- the keeper
// The person running the game can log in on the relay terminal (halyard/relay.html, login
// "keeper") with KELDA_KEEPER_TOKEN and talk to players: messages to everyone or to one
// operator arrive in the game over the radio and on the terminal, and players can reply.
// Without the token set, keeper login is switched off. Messages are kept in server/data/,
// which is never served; replies store only the operator ID, the time and the text.
const KEEPER = process.env.KELDA_KEEPER_TOKEN || '';
const DATA = join(HERE, 'data'), STORE = join(DATA, 'relay.json');
let relay = { next: 1, out: [], inbox: [] };
try { relay = { ...relay, ...JSON.parse(await readFile(STORE, 'utf8')) }; } catch { /* first run */ }
let saving = Promise.resolve();
const saveRelay = () => (saving = saving.then(async () => {
  await mkdir(DATA, { recursive: true });
  await writeFile(STORE + '.tmp', JSON.stringify(relay)); await rename(STORE + '.tmp', STORE);
}).catch((e) => console.error('relay store:', e.message)));
const clean = (t, n) => String(t || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const OP_RE = /^OP-\d{4}$/;
const keeperFails = new Map();
function keeperOk(req, ip) {
  const f = keeperFails.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - f.t > 15 * 60_000) { f.n = 0; f.t = Date.now(); }
  if (!KEEPER || f.n >= 5) return false;
  const a = Buffer.from(String(req.headers['x-keeper-token'] || '')), b = Buffer.from(KEEPER);
  const ok = a.length === b.length && timingSafeEqual(a, b);
  if (!ok) { f.n++; keeperFails.set(ip, f); }
  return ok;
}
async function body(req) {
  if (req.method !== 'POST') return {};
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 4096) throw new Error('too big'); }
  try { return JSON.parse(raw); } catch { return {}; }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg',
};

const sign = (s) => createHmac('sha256', SECRET).update(s).digest('hex').slice(0, 16);
const json = (res, code, body, headers = {}) => {
  res.writeHead(code, { 'content-type': TYPES['.json'], 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
};

// A small per-address rate limit for the API, so the fragments can't simply be farmed.
const hits = new Map();
function limited(ip) {
  const now = Date.now(), h = hits.get(ip) || { n: 0, t: now };
  if (now - h.t > 60_000) { h.n = 0; h.t = now; }
  h.n++; hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return h.n > 30;
}

// ---------------------------------------------------------------- API
function fragmentFor(op, first) {
  // An operator ID plus the date of their first night picks their word. Same operator, same word.
  const d = createHash('sha256').update(`${SECRET}|${op}|${first}`).digest();
  const pos = d.readUInt16BE(0) % 64;
  return { pos: pos + 1, word: SENTENCE[pos], sig: sign(`${op}|${pos}`) };
}

let fogCache = { t: 0, fog: false };
async function realFog() {
  if (!REAL_WEATHER) return { fog: process.env.KELDA_FOG === '1', source: 'env' };
  if (Date.now() - fogCache.t < 15 * 60_000) return { fog: fogCache.fog, source: 'cache' };
  try {
    // Open-Meteo needs no key. Weather codes 45 and 48 are fog.
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=59.25&longitude=-4.62&current=weather_code', { signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    const code = j && j.current && j.current.weather_code;
    fogCache = { t: Date.now(), fog: code === 45 || code === 48 };
  } catch { fogCache = { t: Date.now(), fog: false }; }
  return { fog: fogCache.fog, source: 'open-meteo' };
}

async function api(req, res, url, route) {
  const ip = req.socket.remoteAddress || '?';
  if (limited(ip)) return json(res, 429, { status: 'busy', note: 'The relay is busy. Wait a minute.' });
  const op = String(url.searchParams.get('op') || '').slice(0, 16);
  switch (route) {
    case 'tidewater': {
      if (!/^OP-\d{4}$/.test(op)) return json(res, 400, { status: 'no carrier' });
      const first = String(url.searchParams.get('first') || '').slice(0, 10);
      return json(res, 200, { status: 'ok', fragment: fragmentFor(op, first) });
    }
    case 'whisper': {
      const msg = `${op || 'operator'}: the barometer has a word in it. Read it the way I would.`;
      return json(res, 200, { status: 'ok', station: 'kelda-rock', relay: 'open' }, {
        'x-kelda-whisper': msg, 'x-kelda-signature': sign(msg), 'access-control-expose-headers': 'x-kelda-whisper, x-kelda-signature',
      });
    }
    case 'realfog': return json(res, 200, await realFog());
    case 'relay': {
      if (url.searchParams.get('h') !== SENTENCE_HASH) return json(res, 200, { ok: false });
      return json(res, 200, { ok: true, n: ++relayCount });
    }
    case 'relaycount': return json(res, 200, { n: relayCount });
    case 'messages': {
      // What the keeper has said to everyone, or to this operator, since the last one seen.
      const since = Number(url.searchParams.get('since')) || 0;
      const list = relay.out.filter((m) => m.id > since && (m.to === 'all' || m.to === op)).slice(-20).map(({ id, t, text, from }) => ({ id, t, text, from }));
      return json(res, 200, { messages: list });
    }
    case 'reply': {
      const b = await body(req);
      const who = String(b.op || ''), text = clean(b.text, 280);
      if (!OP_RE.test(who) || !text) return json(res, 400, { ok: false });
      const hour = Date.now() - 3600_000;
      if (relay.inbox.filter((m) => m.op === who && m.t > hour).length >= 5) return json(res, 429, { ok: false, note: 'The relay is busy. Try later.' });
      relay.inbox.push({ id: relay.next++, t: Date.now(), op: who, text });
      if (relay.inbox.length > 1000) relay.inbox.splice(0, relay.inbox.length - 1000);
      saveRelay();
      return json(res, 200, { ok: true });
    }
    case 'keeper': {
      if (!keeperOk(req, ip)) return json(res, 403, { ok: false, note: KEEPER ? 'Login incorrect.' : 'Keeper login is switched off on this server.' });
      const b = await body(req);
      switch (b.do) {
        case 'check': return json(res, 200, { ok: true, inbox: relay.inbox.length, out: relay.out.length, relay: relayCount });
        case 'inbox': return json(res, 200, { ok: true, inbox: relay.inbox.slice(-40) });
        case 'sent': return json(res, 200, { ok: true, out: relay.out.slice(-40) });
        case 'send': {
          const to = String(b.to || 'all').trim().toUpperCase() === 'ALL' ? 'all' : String(b.to).trim().toUpperCase();
          const text = clean(b.text, 400), from = clean(b.from, 40) || 'the relay';
          if (!text || (to !== 'all' && !OP_RE.test(to))) return json(res, 400, { ok: false, note: 'Send to ALL or an operator ID like OP-1234.' });
          const m = { id: relay.next++, t: Date.now(), to, text, from };
          relay.out.push(m); if (relay.out.length > 200) relay.out.shift();
          saveRelay();
          return json(res, 200, { ok: true, message: m });
        }
        case 'delete': {
          const id = Number(b.id);
          relay.out = relay.out.filter((m) => m.id !== id); relay.inbox = relay.inbox.filter((m) => m.id !== id);
          saveRelay();
          return json(res, 200, { ok: true });
        }
        default: return json(res, 400, { ok: false });
      }
    }
    case 'verify': {
      // Lets the community check a fragment someone posts is real without the server revealing any other.
      const pos = Number(url.searchParams.get('pos')) - 1, sig = String(url.searchParams.get('sig') || '');
      return json(res, 200, { ok: pos >= 0 && pos < 64 && sig === sign(`${op}|${pos}`) });
    }
    default: return json(res, 404, { status: 'not found' });
  }
}

// ---------------------------------------------------------------- static files
async function serveFile(res, path, code = 200) {
  const body = await readFile(path);
  res.writeHead(code, { 'content-type': TYPES[extname(path).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(body);
}

async function staticFile(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { rel = '/'; }
  const full = normalize(join(ROOT, rel));
  const blocked = [join(ROOT, 'static-forecast', 'server'), join(ROOT, '.git')];
  if (!full.startsWith(ROOT) || blocked.some((b) => full === b || full.startsWith(b + sep)) || rel.split('/').some((p) => p.startsWith('.') && p.length > 1)) {
    return notFound(res, pathname);
  }
  try {
    let p = full, s = await stat(p);
    if (s.isDirectory()) {
      if (!pathname.endsWith('/')) { res.writeHead(301, { location: pathname + '/' }); return res.end(); }
      p = join(p, 'index.html'); s = await stat(p);
    }
    return serveFile(res, p);
  } catch { return notFound(res, pathname); }
}

// Missing pages inside the game's folder get the game's own 404, which is playable.
function notFound(res, pathname) {
  if (pathname.startsWith('/static-forecast/')) return serveFile(res, join(ROOT, 'static-forecast', '404.html'), 404).catch(() => { res.writeHead(404); res.end(); });
  res.writeHead(404, { 'content-type': TYPES['.txt'] }); res.end('Not found');
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const m = url.pathname.match(/^(?:\/static-forecast)?\/api\/([a-z]+)$/);
    if (m) return await api(req, res, url, m[1]).catch((e) => json(res, 400, { ok: false, note: e.message }));
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return await staticFile(req, res, url.pathname);
  } catch (e) {
    console.error(e); if (!res.headersSent) res.writeHead(500); res.end();
  }
}).listen(PORT, () => {
  console.log(`Kelda Rock station server: http://localhost:${PORT}/static-forecast/`);
  if (SECRET.includes('dev-secret')) console.log('  (using the development secret; set KELDA_SECRET for a real deployment)');
  console.log(KEEPER ? '  keeper login is on (relay terminal, login: keeper)' : '  keeper login is off (set KELDA_KEEPER_TOKEN to turn it on)');
});
