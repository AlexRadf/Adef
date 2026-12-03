#!/usr/bin/env node
// Seal a file so the browser can open it only with the right phrase.
//   node static-forecast/tools/seal.mjs <plaintext-file> <out.json> "<PASSWORD>"
// PBKDF2-SHA-256 (250 000 rounds) derives an AES-256-GCM key. The phrase is normalised the
// same way halyard/archive.html normalises what the player types: upper case, single spaces.
import { readFile, writeFile } from 'node:fs/promises';
import { webcrypto as crypto } from 'node:crypto';

const [src, out, pass] = process.argv.slice(2);
if (!src || !out || !pass) { console.error('usage: seal.mjs <plaintext-file> <out.json> "<PASSWORD>"'); process.exit(1); }
const norm = (s) => s.toUpperCase().replace(/\s+/g, ' ').trim();
const ITER = 250000;
const enc = new TextEncoder();
const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
const base = await crypto.subtle.importKey('raw', enc.encode(norm(pass)), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await readFile(src)));
const b64 = (u) => Buffer.from(u).toString('base64');
await writeFile(out, JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(data) }, null, 1) + '\n');
console.log(`sealed ${src} -> ${out} (${data.length} bytes)`);
