# Static Forecast

A quiet first-person browser game. You are the new night operator at the Kelda Rock
Automated Weather Station, 1994. Five nights. Walk the island, read the instruments, build a
forecast at the terminal, broadcast it at midnight, and sleep. **Whatever you broadcast
becomes the next night's weather**, and some weather lets you go where you shouldn't be able to.

Plain HTML and ES modules, three.js (from `../vendor/`), no build step. Everything is drawn
in first person, in a Firewatch-like style: low-poly shapes, flat colour, and distance that
melts into the sky. All of it is generated, and any object can be swapped for an artist's
model (see [Art](#art)).

## Running it

The game imports three.js from the repository's `vendor/` folder, so serve from the
**repository root**, not from this folder.

```
npm run serve:full                         # the station server: game + API (Node 18+, no dependencies)
open http://localhost:8080/static-forecast/

npm run serve                              # or any static server: everything except the server-side secrets
open http://localhost:8080/static-forecast/
```

With a plain static server the game is fully playable start to finish; the few things that
need the server say so in-game ("NO CARRIER") instead of failing.

Add `?dev` to the URL for development keys: Shift+1..9 jump between areas, Shift+B the area
below the page, Shift+N next night, Shift+L read every instrument, Shift+V cycle the weather.
`window.KELDA` holds the game state in dev mode only.

## Controls

| | |
|---|---|
| Click the window | Look around (pointer lock) |
| W A S D / arrows | Walk · Shift to hurry |
| Space | Jump |
| E | Use whatever the crosshair is on |
| Q / R | Retune the radio, when you're inside it |
| Esc | Menu, always — Steady mode, sound, settings |
| M | Mute |

Touch devices get on-screen buttons and drag-to-look.

## Safety rules the game keeps

- Nothing leaves the tab: no real pop-ups, notifications, permission prompts, or fake
  security warnings. Crash screens are stylised and say they are part of the game.
- Esc always opens the menu. **Steady mode** turns off flicker, shake and glitch effects; a
  photosensitivity warning comes first.
- The clipboard is only changed when you copy text from the in-game terminal.
- Location is never requested. "Real fog" is decided by the server, from the island's own
  coordinates, never yours.
- Erasing data only touches this game's `kelda.*` keys in localStorage.

## What lives where

**Client (`js/`)** — everything you can play.

| File | |
|---|---|
| `main.js` | Boot, the first-person loop, nights, broadcasting, secrets, the sea route |
| `world3d.js` | Every 3D area: the island, the Fog Gap, Under the Island, Inside the Sky, the loading screen and the Loading Bar, the radio, the Dream, the Credits climb, the Mirrored Island, Below the Page |
| `look.js` | The post pass: sky-coloured fog with height falloff, sun glow, colour grade, vignette, grain |
| `nature.js` | Terrain, wind-blown grass, pines, horizon ridges, water, glows, chimney smoke |
| `assets.js` | Model slots: loads `assets/manifest.json` and swaps models in over the generated objects |
| `physics3d.js` | AABB physics: heightfield ground, step-up, one-way platforms, pushables, moving platforms |
| `gfx.js` | three.js helpers: blocks, signs, sky dome, rocks, particles |
| `ui.js` | Panels, terminal, settings (including the cut ones), HUD and compass |
| `endings.js` | The six endings |
| `tidewater.js` | TIDEWATER, the fishing game hidden in the half-built station: a rowboat on an unfinished lake |
| `lost404.js` | The 404 page: plain from above, then you fall into it and walk on the type |
| `browser.js` | Tab title, Morse favicon, console, clipboard, print logbook, page takeover |
| `data.js`, `save.js`, `audio.js`, `engine.js` | Content, saves, synthesised sound, input and 2D helpers |

**Server (`server/`)** — never served to the browser by `server.js`.

| Route | |
|---|---|
| `GET api/tidewater?op=&first=` | This operator's TIDEWATER fragment: one word of a 64-word sentence (`server/sentence.txt`), chosen by operator ID and first-night date, signed |
| `GET api/verify?op=&pos=&sig=` | Checks a fragment someone posted is genuine without revealing any other |
| `GET api/whisper?op=` | The network whisper, in a signed response header (the static fallback is `data/ping.json`) |
| `GET api/realfog` | Whether it's foggy at Kelda Rock tonight. Off by default (`KELDA_FOG=1` forces it); `KELDA_REAL_WEATHER=1` asks Open-Meteo |

Set `KELDA_SECRET` for anything other than local play: it seeds the fragment assignment
and the signatures. The API is rate-limited per address.

**Halyard Interactive (`halyard/`)** — the studio's 1997 website, linked from the game's
header. The staff archive is sealed (`archive.sealed.json`, AES-GCM with a PBKDF2 key) and
opens only with the password hidden in the game. Its source is `server/sealed-src/archive.html`;
re-seal after editing it with:

```
node static-forecast/tools/seal.mjs static-forecast/server/sealed-src/archive.html static-forecast/halyard/archive.sealed.json "<PASSWORD>"
```

## Art

`assets/ASSETS.md` lists every replaceable object (the hut, the furniture, the instruments, the
mast, the dock, the boat, pines, grass, the operator), with its size, anchor point, which way it
faces, and which openings it has to keep. Put a `.glb` in `assets/models/`, add a line to
`assets/manifest.json`, and reload. Collision stays defined in code, so a model can't break
the game. The glTF loader is vendored in `../vendor/addons/`.

**Settings → Graphics: simple** turns off the atmosphere pass and shadows, for slow machines.

## Spoilers

<details><summary>The secrets, the routes and the endings</summary>

- **Weather words:** Snow freezes the Fog Gap crossing for a minute; Fog makes fog banks
  solid; Gale pushes you; Rain floods (and fills the crate under the cliff); Clear lets you
  climb the mast into the sky; Calm lowers the lifts.
- **Secret words:** *Edda* on the last night crashes the program (Fatal Exception); on
  earlier nights, a second voice tells you to wait. *unfinished* sends you into the Dream.
  The barometer word unlocks the boat's oars. Your operator ID gets a reply.
- **The Fog Gap:** walk into the fog on the night's wind bearing.
- **Under the Island:** the two loose dock planks have no collision.
- **Inside the Sky:** climb the mast on a Clear night. The wall stutters every ten seconds; walk through it then.
- **Below the Page:** scroll the browser past the game while standing on the island and the view drops into the page. The gap between the cliffs is as wide as your browser window: make the window narrower. Beyond it is the bottom of the page.
- **The Loading Bar:** while a night is loading, start walking: the bar stops filling, and there is a door at the end of it. The cut options are at the bottom of Settings afterwards.
- **The radio:** tune the radio to 1043 kHz on night 3 or later (after listening once) and walk inside the waveform.
- **TIDEWATER:** visit the half-built station twice. The pale fish carries your fragment (server only).
- **The sky colours** of the five nights, read as ASCII, are the Halyard archive password.
- **The Morse lamp** on night 5 gives coordinates. Row there with the oars; keep rowing until
  the position overflows; retrace your nights on the Mirrored Island to reach your desk.
- **Endings:** Final Broadcast (any honest forecast on night 5), Fatal Exception (say her
  name on night 5), Credits Too Early (sign off permanently on night 2), Lost Page 404 (fall
  off the bottom of the page below the game), Uninstall (climb the credits to her name),
  Off the Map (the sea route).

</details>

## Not built yet

- **Two-operator footprints and one-of-one events.** Tonight's footprints are kept per save
  and shown on the Mirrored Island; nothing is shared between players yet. The server is the
  place to add it.
- **The phone line** and the 3 a.m. London broadcast are client-side only (the broadcast
  checks your clock); nothing is pushed from the server.
- **Real fog** is a stub unless `KELDA_REAL_WEATHER=1`.
- **The finale broadcast** of the assembled 64-word sentence is not wired to an ending yet.

## Testing

There is no automated suite for this game yet. It was checked end to end in headless
Chromium (Playwright, SwiftShader WebGL): every instrument, every area transition, all six
endings, the download, the 404 page, TIDEWATER against the server, and the archive password.
