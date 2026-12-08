# Static Forecast

A quiet first-person browser game. You are the new night operator at the Kelda Rock
Automated Weather Station, 1994. Five nights. Walk the island, read the instruments, build a
forecast at the terminal, broadcast it at midnight, and sleep. **Whatever you broadcast
becomes the next night's weather**, and some weather lets you go where you shouldn't be able to.
The game never says so: players find it out.

It is meant to feel peaceful with a thin edge of unease. It explains almost nothing on screen:
there are no labels on things you can use (Settings → *Labels on things you can use* turns them
on), no narration, and a night ends with a fade to black as you lie down, not a text box.

Plain HTML and ES modules, three.js (from `../vendor/`), no build step. The world is drawn
in first person, in a Firewatch-like style: low-poly shapes, flat colour, and distance that
melts into the sky. All of it is generated, and any object can be swapped for an artist's
model (see [Art](#art)). A few things stay deliberately 2D because they are screens or
the page itself: the loading screen, TIDEWATER, Below the Page and the 404 page.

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
- The station keeps a log of your visits (`kelda.visits`: dates, operator IDs, where you
  stood) in your browser only; nothing is sent anywhere. The game doesn't show it until a
  story moment reveals it. **New operator → Start over** keeps it; **New operator → Clear
  everything** removes it, as does the Uninstall ending. With the Memory setting off, nothing
  new is written. It's documented here so that nobody has to take the game's word for it.

## What lives where

**Client (`js/`)** — everything you can play.

| File | |
|---|---|
| `main.js` | Boot, the first-person loop, nights, broadcasting, secrets, the sea route |
| `world3d.js` | Every 3D area: the island, the Fog Gap, Under the Island, Inside the Sky, the Loading Bar, the radio, the Dream, the Credits climb, the Mirrored Island |
| `look.js` | The post pass: sky-coloured fog with height falloff, sun glow, colour grade, vignette, grain |
| `nature.js` | Terrain, wind-blown grass, pines, horizon ridges, water, glows, chimney smoke |
| `assets.js` | Model slots: loads `assets/manifest.json` and swaps models in over the generated objects |
| `physics3d.js` | AABB physics: heightfield ground, step-up, one-way platforms, pushables, moving platforms |
| `gfx.js` | three.js helpers: blocks, signs, sky dome, rocks, particles |
| `ui.js` | Panels, terminal, settings (including the cut ones), HUD and compass |
| `endings.js` | The seven endings |
| `tidewater.js` | TIDEWATER, the fishing game hidden in the half-built station (2D, on the terminal) |
| `levels.js` | Below the Page (2D, on its own canvas under the game window) |
| `lost404.js` | The playable 404 page (2D: the words are platforms) |
| `puzzle.js` | The relay puzzle: the tape (spectrogram), pigpen, the cipher page, SHA-256 checks |
| `visits.js` | What the station remembers between visits, and which uncertain things are on the island this visit |
| `station.js` | The handset calls from Kirkwall, the power cut, the lantern and the generator repair |
| `music.js` | The placeholder score (generated), and real tracks from `assets/music/` when they're listed |
| `relaymsg.js` | Keeper messages: polling, radio delivery, terminal replies |
| `browser.js` | Tab title, Morse favicon, console, clipboard, print logbook, page takeover |
| `data.js`, `save.js`, `audio.js`, `engine.js` | Content, saves, synthesised sound, input and 2D helpers |

**Server (`server/`)** — never served to the browser by `server.js`.

| Route | |
|---|---|
| `GET api/tidewater?op=&first=` | This operator's TIDEWATER fragment: one word of a 64-word sentence (`server/sentence.txt`), chosen by operator ID and first-night date, signed |
| `GET api/verify?op=&pos=&sig=` | Checks a fragment someone posted is genuine without revealing any other |
| `GET api/whisper?op=` | The network whisper, in a signed response header (the static fallback is `data/ping.json`) |
| `GET api/relay?h=` | Counts a correct broadcast of the sentence (checked by hash); `api/relaycount` reads the count. In memory only |
| `GET api/messages?op=&since=` · `POST api/reply` | Keeper messages for this operator; a player's reply |
| `POST api/keeper` | The keeper console (needs the `x-keeper-token` header) |
| `GET api/realfog` | Whether it's foggy at Kelda Rock tonight. Off by default (`KELDA_FOG=1` forces it); `KELDA_REAL_WEATHER=1` asks Open-Meteo |

### Talking to players (the keeper)

Set `KELDA_KEEPER_TOKEN` to a long random string and restart the server. Then open
`halyard/relay.html`, log in as **`keeper`** with the token as the password, and you get a
console:

- **SEND** to `ALL` or one operator (`OP-1234`), signed as anything (blank = "the relay").
  `{op}` in a message becomes the player's operator ID. Players hear it over the in-game radio
  within about 90 seconds of playing, and it stays on their forecast terminal.
- **INBOX**: replies. Once a player has had a message, their terminal shows *Reply to the
  relay*; anyone logged in to the relay can also leave one. A reply carries only the operator
  ID, the time and up to 280 characters; no addresses are stored.
- **SENT** and **DELETE** (deleting doesn't take it back from players who already have it).

Messages live in `server/data/relay.json` (never served, not in git). Keeper login is off
unless the token is set; five wrong tokens from one address lock it out for 15 minutes. Use
HTTPS in production, since the token travels with each request.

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

### Music

Until there are real tracks, `music.js` generates a quiet placeholder score: slow minor pads, a
low drone, single plucked notes in a long reverb, and now and then a metallic swell or a knock
outside (more often on later nights). To use real music, put files in `assets/music/` and list
them in `assets/music/manifest.json`:

```json
{ "tracks": { "title": "title.mp3", "island": "night.mp3", "sky": "backstage.mp3", "default": "night.mp3" } }
```

Keys are `title` or an area id (`island`, `foggap`, `under`, `sky`, `loadbar`, `radio`, `dream`,
`credits`, `mirror`); `default` covers the rest. A listed track replaces the generated score
there; tracks loop and cross-fade. Settings → Music turns music off.

## Story

[STORY.md](STORY.md) is the full story and the rules for writing more of it (all spoilers).

## Spoilers

<details><summary>The secrets, the routes and the endings</summary>

- **Weather words:** Snow freezes the Fog Gap crossing for a minute; Fog makes fog banks
  solid; Gale pushes you; Rain floods (and fills the crate under the cliff); Clear lets you
  climb the mast into the sky; Calm lowers the lifts.
- **Secret words:** *Edda* on the last night crashes the program (Fatal Exception); on
  earlier nights, a second voice tells you to wait. *unfinished* sends you into the Dream.
  The barometer word unlocks the boat's oars. Your operator ID gets a reply.
- **The Fog Gap:** walk into the fog on the night's wind bearing.
- **Under the Island:** the two loose dock planks have no collision (from night 2). The tide is
  high unless it's raining; falling in washes you back up beside the dock.
- **Inside the Sky:** climb the mast on a Clear night (the painted dome's seams are faintly
  visible overhead then). Behind the sky is a maze of canvas flats with her notes in the dead
  ends and a figure at the end of the longest corridor. At the far end a wall stands across the
  way out; the game hitches every ten seconds, and walking into it during the hitch takes you
  through to the door.
- **The handset** on the back wall of the hut rings once a night: Kirkwall, the mainland relay.
  Night 1 is the only instruction the game gives. Night 4's call is night 1's again, word for
  word. Night 5's is a wrong number. (The lines are placeholders: `COMMS` in `js/data.js`.)
- **The power cut:** the first night after a Gale, Rain or Snow forecast (or night 3 if there
  hasn't been one), the power goes at 20:20, and the terminal and radio with it. Take the
  lantern from beside the hut door to the shed north-west of the hut. Fit the spare fuse from
  the tin on the shelf, then start the generator in the order on the plate above it: fuel
  valve, choke out, primer three times, pull the cord, choke back in (or it stalls). Then the
  breaker. Doing things out of order coughs, sparks or does nothing.
- **The Loading Bar:** press left or right on the loading screen and a little figure walks the bar; walk it to the end. The cut options are at the bottom of Settings afterwards.
- **The radio:** tune the radio to 1043 kHz on night 3 or later (after listening once) and walk inside the waveform.
- **TIDEWATER:** visit the half-built station twice. The pale fish carries your fragment (server only).
- **The sky colours** of the five nights, read as ASCII, are the Halyard archive password.
- **The Morse lamp** on night 5 gives coordinates. Row there with the oars; keep rowing until
  the position overflows; retrace your nights on the Mirrored Island to reach your desk.
- **The station keeps a log**, quietly at first. On the first mirrored visit (or when you come
  back as a new operator) she admits it and why, and only then do these appear: every visit is
  written in the visitors' book on the desk, with the station's own "light left on" entries
  in the gaps between. A lamp marks where you were standing when you
  last left. Coming back, she says how long you were gone and mentions how your last ending
  went. Starting over as a new operator doesn't fool her ("New number, same hands"). The title
  screen shows your last login. Visits 7 and 13, and 14 November, get their own lines.
- **The second visit is slightly wrong:** the boat is tied on the other side of the dock, the
  anemometer spins backwards, the chimney smoke drifts into the wind, the terminal reads
  `00:00 EUD TSACEROF`, and a note in mirror writing appears on the back wall of the hut.
- **The third visit is mirrored:** the whole picture is flipped (controls follow, so it still
  feels normal; the compass is the only thing that isn't fooled). The back-wall note now
  reads properly: *tune 3401*. Tuning the radio to 3401 kHz (night 3+, after listening once)
  plays her recording from "the other side", which points at the TIDEWATER sentence. After
  that, a visit is mirrored now and then. A visit is a return after more than 30 minutes away;
  `?dev&visit=3` pretends.
- **Scratches in the doorframe**, one per visit.
- **Oddities: N of 15** on the title screen counts the seven sometimes-things, the swapped and
  mirrored visits, the mirror note, 3401, and four chapter finds: the tape, the pigpen,
  Martin's letter and the candle. **Endings: N of 7** sits beside it.
- **Things that are only sometimes there,** rolled once per visit and per night, and rarer each
  time you've seen them: a figure at the end of the dock that's gone when you get close; a
  second mug of tea on the desk; small footprints from the hut into the fog on that night's
  bearing (a hint to the Fog Gap); the hut dark until you reach the door; the radio speaking
  by itself; a silhouette in the hut window, seen only from outside, gone once you go in; a light
  blinking out at sea west-north-west (a nudge toward the sea route). `?dev&odd=all` forces
  them all on.
- **Chapters.** After the reveal, each visit is a chapter in a cycle of seven. The book comes
  and goes: a 1994 notebook page; a cassette instead of the book; a magazine clipping (and
  pigpen cut under the doorframe tally); a letter from Martin in 2026 (its first letters
  spell SHE MADE IT); the cipher page; a "copied" visit where words in the book are
  `[unrecoverable]`; a candle for the night the relay was cut. `?dev&chapter=tape` jumps.
- **The Relay (the seventh ending).** TAPE 03 (downloadable WAV) shows `HALYARD/RELAY` in a
  spectrogram. The pigpen spells the key, KETTLE, which is also counted out (A1Z26) under the
  3401 kHz recording and hinted at by "what's always kept warm". The book's cipher page is
  Vigenère with that key: `LOGIN ELISK PASSWORD LEAVE THE LIGHT ON`. The relay
  (`halyard/relay.html`) then wants all 64 words of the sentence; every TIDEWATER lake holds
  one, and the relay shows the word lengths, so a group can fill gaps by guessing. A correct
  broadcast opens "Midnight. The relay is open." on the title: the island full of operators,
  the sentence read out, the credits with her name, and you turn the light off.
- **Endings:** Final Broadcast (any honest forecast on night 5), Fatal Exception (say her
  name on night 5), Credits Too Early (sign off permanently on night 2), Lost Page 404 (fall
  off the bottom of the page below the game), Uninstall (climb the credits to her name),
  Off the Map (the sea route), The Relay (the sentence, put back together).

</details>

## Not built yet

- **Two-operator footprints and one-of-one events.** Tonight's footprints are kept per save
  and shown on the Mirrored Island; nothing is shared between players yet. The server is the
  place to add it.
- **The phone line** and the 3 a.m. London broadcast are client-side only (the broadcast
  checks your clock); nothing is pushed from the server.
- **Real fog** is a stub unless `KELDA_REAL_WEATHER=1`.

## Testing

There is no automated suite for this game yet. It was checked end to end in headless
Chromium (Playwright, SwiftShader WebGL): every instrument, every area transition, all seven
endings, the download, the 404 page, TIDEWATER against the server, the archive password, the
visit phases and chapters, the relay puzzle and the keeper console.
