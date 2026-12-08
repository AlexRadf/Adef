# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

The repository holds two unrelated browser games that share `vendor/` (three.js r160 plus
glTF/geometry addons, committed rather than installed):

- **Slipgate Raid** (repository root): a Quake-skinned raid-encounter simulator with a 2D
  build (`index.html`, `main.js`, `ui/`) and a 3D build (`3d/`) over one shared sim
  (`engine/`, `content/`).
- **Static Forecast** (`static-forecast/`): a first-person narrative game about a 1994
  weather station, with an optional Node server. Its story canon is in
  `static-forecast/STORY.md`.

Both are plain HTML and ES modules. There is no framework, no bundler, no build step and no
npm dependencies. Browsers refuse ES modules over `file://`, so always serve over HTTP, and
serve from the **repository root** because Static Forecast imports `../../vendor/`.

## Commands

```
npm run serve            # python3 -m http.server 8080 (static, both games)
npm run serve:full       # node static-forecast/server/server.js: Static Forecast plus its API (Node 18+)
npm test                 # node --test tests/*.mjs (Slipgate engine tests, about 30 s)
node --test --test-name-pattern="moving cancels" tests/engine.test.mjs   # one test
npm run sim              # node sim.js --runs 200: headless balance runner
node sim.js --runs 500 --style souls --modifiers volcanic,swarm --seed 7 --verbose
node sim.js --game souls --runs 200   # a 3D game mode (wow|quake|overwatch|souls) headlessly (style plus its signature rules)
node sim.js --boss random --seed 4417 --runs 100   # procedural boss, auto-tuned first
```

URLs: `/3d/` (3D raid), `/` (2D raid and balance lab), `/static-forecast/` (add `?dev` for
dev keys and `window.KELDA`).

Static Forecast has no automated suite. Check it end to end in headless Chromium with
Playwright (SwiftShader WebGL is slow, so allow for low frame rates). Useful dev URL switches:
`?dev&visit=N`, `?dev&chapter=<id>`, `?dev&odd=all`.

## Slipgate Raid architecture

- **The sim never touches the DOM.** `engine/tick.js` `step(state, inputs)` advances state;
  renderers read `snapshot()`. This is what lets `sim.js` run thousands of pulls in Node, and
  lets `ui/simworker.js` run them in a worker. Keep it that way.
- **Fixed 10 Hz tick**, all durations in ticks, no delta time. Content is authored in
  **seconds** and hydrated to ticks once at load (`content/load.js`, `TICKS_PER_SECOND` in
  `engine/clock.js`). The phase order inside a tick is load-bearing, because mechanics are
  written against it: tick++, casts and movement landing, auras (periodics, expiry, then
  `onExpire`), cell hazards, boss timeline, bot AI, one queued player action, deaths, win/lose,
  snapshot.
- **All damage and healing go through `applyDamage` / `applyHeal`.** Shields, damage
  reduction, vulnerability, enrage and threat are aura modifiers walked there. Don't add
  special cases elsewhere.
- **Auras carry the game:** one struct with `modifiers`, `periodic`, `onExpire`, `onDispel`
  and `dispelType` (`engine/auras.js`, zero geometry).
- **Positions are continuous `{x, y}`** in sim cells. `distance()` in `engine/geometry.js`
  (Chebyshev) is the single definition of range. In 3D, one cell is three metres (`toSim` in
  `3d/scene.js`).
- **Everything is data in `content/`:** bosses (phases plus timelines), units, abilities,
  auras, bot priority lists (`content/ai/*.json`, with conditions and actions in a registry
  in `engine/ai.js`), parties, modes, modifiers, the four play-style axes (`styles.json`), the
  3D games (`games.json`) and drills. Per-mode rules (momentum, poise, heat, ultimate combos)
  are declared as a `rules` block in `games.json` and read only in `engine/rules.js`.
- **Seeded RNG** (mulberry32) lives on the state: a seed plus an input sequence replays
  identically. Tests rely on this.
- `state.playerIds` is a list. Headless runs are always all-bot, whatever the mode says.
- `3d/game.js` owns the 3D loop and wires scene, camera rig, controls, HUD and floaters
  around the same engine. `main.js` (2D) only owns the 100 ms clock.

Balance changes are measured, not guessed. After changing numbers, run `sim.js` over
hundreds of pulls and compare win rates with the ones quoted in `README.md`. A non-monotonic
difficulty curve usually means an AI bug.

## Static Forecast architecture

- `js/main.js` holds the global state object `G` (scene: `title` / `loading` / `play` /
  `sail` / `crash`, the save, the UI, audio). It owns boot, the first-person loop, nights,
  broadcasting and the secrets. Modules receive `G` rather than importing each other's state.
- `js/world3d.js` builds each area as a function in `BUILDERS` (island, foggap, under, sky,
  loadbar, radio, dream, credits, mirror). Collision is AABB, from `js/physics3d.js`, and is
  always defined in code. Models in `assets/manifest.json` (`js/assets.js`) only replace
  visuals.
- `js/look.js` is the post pass. The **Graphics: simple** setting bypasses it.
- `js/station.js` holds per-night state in `G.station`: the handset calls (`COMMS` in
  `js/data.js`, placeholder lines), the power cut and generator repair, and the lantern.
  `world3d.js` builds the objects into `L.st`; `tickStation` drives them from the island's
  update. `js/music.js` generates the placeholder score unless `assets/music/manifest.json`
  lists a track for that area.
- Nights end with `goToBed` (a short camera move and `G.fade`), and the next one opens with
  `wakeUp`. `G.scene === 'cine'` while either plays.
- **Memory between visits** (`js/visits.js`): a visit is a return after more than 30 minutes.
  The visit phase (2 = swapped, 3 = mirrored), oddities and the seven-chapter cycle are
  computed in `beginVisit` after the visit count increments. The log stays hidden until
  `revealed`.
- **The relay puzzle** (`js/puzzle.js`, `halyard/relay.html`): answers ship only as SHA-256
  hashes or XOR-obscured bytes. Never put plaintext answers in client code or comments. The
  synchronous `sha256` exists because `crypto.subtle` needs a secure context.
- **Server** (`static-forecast/server/server.js`, no dependencies) serves the game and
  `api/*`: signed TIDEWATER fragments drawn from `server/sentence.txt`, verify, whisper,
  relay count, keeper messages and replies, and realfog. It must never serve `server/`.
  Runtime data goes to `server/data/` (git-ignored). Env vars: `PORT`, `KELDA_SECRET`,
  `KELDA_KEEPER_TOKEN`, `KELDA_FOG`, `KELDA_REAL_WEATHER`. With a plain static server the
  game must stay fully playable, and server-only features show "NO CARRIER".
- `halyard/archive.sealed.json` is AES-GCM sealed. After editing
  `server/sealed-src/archive.html`, re-seal with `tools/seal.mjs` (the command is in
  `static-forecast/README.md`).

### Rules Static Forecast must keep

- Nothing leaves the tab: no real pop-ups, notifications, permission prompts or fake
  security warnings. Crash screens are stylised and say they are part of the game.
- Esc always opens the menu. Steady mode turns off flicker, shake and glitch effects, and a
  photosensitivity warning comes first.
- The clipboard changes only when the player copies from the in-game terminal.
- Location is never requested.
- Storage uses only `kelda.*` localStorage keys, and erasing touches only those.
- `README.md` documents what the visit log stores. Update it if that changes.
- The game explains almost nothing on screen. Don't add narration, hint text or messages that
  give away a puzzle or say that forecasts become the weather. Interaction labels are off by
  default. Prefer objects, sound and light. The owner writes dialogue, so new lines should be
  marked as placeholders.
- New story text follows the writing rules at the end of `STORY.md`. In particular, Edda
  speaks only from 1997, and the story's open questions stay unanswered.
