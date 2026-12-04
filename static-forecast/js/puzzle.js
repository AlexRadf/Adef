// The relay puzzle's pieces: the tape with a picture in its static, the pigpen scratches, the
// page in Vigenère, and a small SHA-256 for checking answers without shipping them.
// Answers live here only as hashes or lightly scrambled bytes, so the source isn't a walkthrough.
//
// The chain (see STORY.md):
//   TAPE 03 (a sound file)    -> looked at in a spectrogram, it names the relay's address
//   doorframe pigpen (picture)-> the key: KETTLE (also counted out under the 3401 recording)
//   book page (text)          -> Vigenère with that key: the relay login and password
//   TIDEWATER fragments       -> one word of the sentence each; the relay wants all 64

const unhide = (a) => a.map((c, i) => String.fromCharCode(c ^ ((91 + i * 7) % 256))).join('');
const TAPE_TEXT = [19, 35, 37, 41, 54, 44, 193, 163, 193, 223, 237, 233, 246];
const PIG_TEXT = [16, 39, 61, 36, 59, 59];

// The cipher page in the visitors' book. Key: what's always kept warm.
export const CIPHER_PAGE = 'VSZBY IVMLD AECWPHCH VITOP XRI EBRLD SG';

// ---------------------------------------------------------------- the tape
// A few seconds of hiss and a hum like a voice, then a band of tones whose spectrogram draws
// letters, then hiss. Mono, 22050 Hz, so every tone sits well under the limit.
export const TAPE_RATE = 22050;
export function tapeSamples(sr = TAPE_RATE) {
  const text = unhide(TAPE_TEXT);
  const c = document.createElement('canvas'); c.width = 260; c.height = 18;
  const g = c.getContext('2d'); g.font = 'bold 15px monospace'; g.textBaseline = 'top';
  const w = Math.ceil(g.measureText(text).width) + 2; g.fillStyle = '#fff'; g.fillText(text, 1, 1);
  const px = g.getImageData(0, 0, w, 18).data;
  const ROWS = 18, COL = 0.04, lead = 1.6, tail = 1.2;
  const n = Math.floor((lead + w * COL + tail) * sr), out = new Float32Array(n);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const freq = (row) => 1300 + (ROWS - 1 - row) * 330; // top row = highest tone, as a spectrogram draws it
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = rnd() * 0.025;                                                      // tape hiss
    if (t < lead) v += Math.sin(t * 2 * Math.PI * (140 + 30 * Math.sin(t * 9))) * 0.12 * Math.sin(Math.PI * t / lead); // a voice-like hum
    const col = Math.floor((t - lead) / COL);
    if (col >= 0 && col < w) {
      for (let r = 0; r < ROWS; r++) if (px[(r * w + col) * 4 + 3] > 110) v += Math.sin(2 * Math.PI * freq(r) * t) * 0.035;
    }
    out[i] = Math.max(-1, Math.min(1, v));
  }
  return out;
}

export function wavBlob(samples, sr = TAPE_RATE) {
  const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, samples[i] * 32767, true);
  return new Blob([buf], { type: 'audio/wav' });
}

export function playSamples(audio, samples, sr = TAPE_RATE) {
  if (!audio || !audio.ctx) return null;
  const b = audio.ctx.createBuffer(1, samples.length, sr);
  b.copyToChannel(samples, 0);
  const s = audio.ctx.createBufferSource(); s.buffer = b; s.connect(audio.master); s.start();
  return s;
}

// ---------------------------------------------------------------- pigpen
// Scratched into the doorframe under the tally. Classic pigpen: two noughts-and-crosses grids
// (the second with dots) for A-R, two crosses (the second with dots) for S-Z.
export function pigpenCanvas() {
  const word = unhide(PIG_TEXT);
  const c = document.createElement('canvas'); c.width = 64 * word.length; c.height = 64;
  const g = c.getContext('2d'); g.strokeStyle = 'rgba(40,24,14,0.9)'; g.fillStyle = 'rgba(40,24,14,0.9)'; g.lineWidth = 3; g.lineCap = 'round';
  [...word].forEach((ch, i) => {
    const k = ch.charCodeAt(0) - 65, x0 = i * 64 + 12, y0 = 12, s = 40;
    const line = (a, b, c2, d) => { g.beginPath(); g.moveTo(x0 + a * s, y0 + b * s); g.lineTo(x0 + c2 * s, y0 + d * s); g.stroke(); };
    const dot = () => { g.beginPath(); g.arc(x0 + s / 2, y0 + s / 2, 3.5, 0, Math.PI * 2); g.fill(); };
    if (k < 18) {
      const p = k % 9, r = Math.floor(p / 3), col = p % 3;
      if (r > 0) line(0, 0, 1, 0); if (r < 2) line(0, 1, 1, 1);
      if (col > 0) line(0, 0, 0, 1); if (col < 2) line(1, 0, 1, 1);
      if (k >= 9) dot();
    } else {
      const p = (k - 18) % 4; // S/W: V, T/X: >, U/Y: <, V/Z: ^
      if (p === 0) { line(0, 0, 0.5, 1); line(0.5, 1, 1, 0); }
      if (p === 1) { line(0, 0, 1, 0.5); line(1, 0.5, 0, 1); }
      if (p === 2) { line(1, 0, 0, 0.5); line(0, 0.5, 1, 1); }
      if (p === 3) { line(0, 1, 0.5, 0); line(0.5, 0, 1, 1); }
      if (k >= 22) dot();
    }
  });
  return c;
}

// ---------------------------------------------------------------- SHA-256
// Small and synchronous, so the relay works on plain http too (crypto.subtle needs https).
export function sha256(msg) {
  const K = [], H = [];
  const isPrime = (n) => { for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
  for (let n = 2, i = 0; i < 64; n++) if (isPrime(n)) {
    if (i < 8) H[i] = (Math.pow(n, 1 / 2) * 2 ** 32) | 0;
    K[i++] = (Math.pow(n, 1 / 3) * 2 ** 32) | 0;
  }
  const bytes = new TextEncoder().encode(msg), l = bytes.length;
  const words = new Array(((l + 8) >> 6) + 1 << 4).fill(0);
  for (let i = 0; i < l; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
  words[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
  words[words.length - 1] = l * 8;
  const ror = (x, n) => (x >>> n) | (x << (32 - n));
  for (let j = 0; j < words.length; j += 16) {
    const w = words.slice(j, j + 16);
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      if (i >= 16) {
        const s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

// The relay's checks. The sentence is normalised: lower case, no punctuation, single spaces.
export const normSentence = (t) => String(t).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().split(/\s+/).join(' ');
export const SENTENCE_HASH = '5f5e0045c563b50f521c00d8d6b5b921d1f0818c756ed44edecbee4e683b363a';
export const LOGIN_HASH = '9dd5a248187b40ba14d8d3ad6f3078164da3c93b7a7277d0f9f2852b9ed269ea';
export const WORD_LENGTHS = [2, 3, 3, 7, 3, 4, 2, 4, 4, 6, 3, 7, 3, 4, 1, 5, 2, 6, 2, 4, 6, 3, 4, 2, 2, 5, 2, 9, 3, 4, 1, 3, 3, 3, 5, 4, 8, 9, 4, 2, 8, 3, 3, 4, 3, 4, 4, 4, 3, 4, 3, 3, 5, 2, 3, 2, 3, 6, 2, 4, 4, 2, 2, 3];
export const checkLogin = (user, pass) => sha256(`${String(user).trim().toLowerCase()}:${String(pass).toUpperCase().replace(/[^A-Z]/g, '')}`) === LOGIN_HASH;
export const checkSentence = (t) => sha256(normSentence(t)) === SENTENCE_HASH;
