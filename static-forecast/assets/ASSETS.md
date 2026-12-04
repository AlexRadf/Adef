# Art for Static Forecast

The game ships with no art files: everything you see is generated in code. Any of the
objects below can be replaced by a model. Drop a `.glb` into `assets/models/`, list it in
`assets/manifest.json`, reload. The generated version hides itself and yours appears in its
place; if the file is missing or fails to load, the generated one stays and the console
says why.

```json
{
  "models": {
    "hut":  { "file": "models/hut.glb" },
    "pine": { "file": "models/pine.glb", "scale": 1.1 },
    "boat": { "file": "models/boat.glb", "rotY": 90, "offset": [0, 0.05, 0] }
  }
}
```

| Field | |
|---|---|
| `file` | Path under `assets/`. glTF binary (`.glb`) with textures embedded. |
| `scale` | Uniform scale. Default 1. |
| `rotY` | Extra rotation about the vertical axis, in degrees. |
| `offset` | `[x, y, z]` in metres, added to the anchor. |
| `castShadow` | `false` to stop it casting shadows. |

Animations in the file play on a loop (a flag flapping, a door swinging), so keep idle
animations subtle.

## Conventions

- **Units are metres. Y is up.** Export from Blender with *+Y Up* (the glTF default).
- **The origin is the anchor**: usually the centre of the object's footprint, at floor level.
  The tables below give each anchor in world coordinates so you can check placement.
- **Front faces +Z** (south, toward the player who walks up from the spawn point).
  Use `rotY` if yours faces another way.
- **Collision is not taken from your model.** It is defined in code, so a model only has to
  *look* right. Keep to the footprint and openings listed, or the player will walk through
  your walls or bump into air.
- World: north is −Z, east is +X. The hut sits at the centre of the island.

## The look

Firewatch-style: big, simple shapes; flat colour; few, clean edges; no photo textures.
The game adds the atmosphere (fog that takes its colour from the sky, a warm sun glow,
colour grading, shadows), so models should be lit-neutral. Don't bake lighting in.

- Flat colours via materials or **vertex colours**, or a small palette texture (a 64×64
  swatch atlas is plenty). Avoid detailed albedo textures.
- Bevel nothing smaller than 2 cm. Silhouette matters more than detail.
- Triangle budgets are generous for the hero props (hut, mast, boat: up to ~15k each) and
  tight for anything instanced (pine: ~600, grass tuft: ~60).
- Prefer `MeshStandardMaterial` with roughness ≥ 0.7 and metalness 0. Emissive is fine for
  lamps and screens.

## Slots

### Kelda Rock (the island)

| Slot | Anchor (world) | Size (x × y × z) | Notes |
|---|---|---|---|
| `hut` | 0, 0, 0 | 8 × 3.7 × 5.8 | Walls 2.6 high, 0.2 thick. **Door opening on the +Z wall, centred, 1.2 wide × 2.0 high** — keep it open. Window on the +X wall at z −0.5, from y 1.1 to 1.9. Chimney above the stove at (−3.3, −2.3), top at y 4.1 (smoke comes out there). The interior is otherwise empty: the furniture below is separate. Include the roof and the floor. |
| `desk` | 1.2, 0, −2.45 | 2.0 × 0.75 × 0.7 | Includes the terminal's case on top and a stool at (1.2, 0, −1.6). **The live screen is drawn by the game** at world (1.0, 1.0, −2.355), 0.46 × 0.34, facing +Z: leave a hole or a recess there. |
| `radio` | 3.1, 0, −2.4 | 0.9 × 1.1 × 0.8 | A small table 0.8 high with a valve radio set on it (about 0.6 × 0.32 × 0.36), dial facing +Z. |
| `bunk` | −3.3, 0, 1.1 | 1.0 × 0.6 × 2.2 | Long side along Z. Mattress top at about 0.57. |
| `stove` | −3.3, 0, −2.3 | 0.8 × 1.0 × 0.8 | A small iron stove with a kettle. The chimney pipe belongs to `hut`. |
| `barometer` | −2.6, 1.5, −2.76 | 0.44 diameter, 0.06 deep | Wall-mounted, dial facing +Z. **The needle is drawn by the game**, pivoting at the anchor about 6 cm in front of the wall: keep the dial face flat and clear. |
| `stevenson_screen` | −7, 0, 5 | 0.7 × 1.6 × 0.5 | The white louvred thermometer box on four legs, door facing +Z. |
| `rain_gauge` | −4.5, 0, 7 | 0.28 × 0.56 × 0.28 | Copper or steel cylinder with a funnel top. |
| `drums` | 5.5, 0, −1.1 | 0.6 × 0.9 × 1.4 | Two oil drums at local z −0.4 and +0.4. |
| `mast` | 11, ground, −7 | 0.5 × 14 × 0.5 | A lattice mast. **The ladder is on its +Z face** (rungs about 0.18 in front of the centre) from 0.4 to 14 m: the player climbs there. Guy wires and the lamp at the top are drawn by the game. The ground under it is a low hill; the anchor is at the hill's surface. |
| `anemometer` | hub at mast top (y +14.1) | 1.4 across | **This part spins** about Y. Model the rotor only (three cups on 0.6 m arms), centred on its hub. |
| `dock` | −27, 0, 0 | 18 × 3 × 1.8 | Runs east–west from x −36 to −18. Deck top at y 0, planks 0.12 thick, posts down to −3. Two planks (world x −29 to −27) are the ones that stop being solid from night 2; you can make them look slightly loose. |
| `boat` | the boat's own origin | 2.6 × 0.45 × 1.1 | A small rowing boat, **long side along X**, origin at the centre of the waterline. Also used as the boat you sit in for TIDEWATER. |
| `oars` | inside the boat | 1.8 long | A pair, lying along X at y 0.45, at z ±0.6. Shown only after the barometer word. |
| `pine` | instanced | about 4.2 tall at scale 1 | **One mesh, one material.** Origin at the base of the trunk. Drawn dozens of times and swayed by the wind from the top, so keep the trunk at the origin and the canopy above. ~600 triangles. |
| `grass_tuft` | instanced | about 0.3 tall | **One mesh, one material**, ~60 triangles. Drawn ~8,000 times, each tinted by the game (white vertex colours or a pale texture work best). Origin at the base. |

### People

| Slot | Size | Notes |
|---|---|---|
| `operator` | 1.7 tall | A person in a work coat, origin at the feet, facing +Z, standing. Used for the second operator (a ghost), the figure on the loading bar, the seated "you" on the Mirrored Island, and Edda. The game tints it and makes it see-through where needed, so a plain mid-grey or a light palette works best. |

## Checking your work

Serve the game (`npm run serve:full` from the repository root) and open
`http://localhost:8080/static-forecast/?dev`. Shift+1 jumps to the island; Shift+V cycles the
weather (snow, fog, rain…) and Shift+1 again rebuilds the island in it, so you can see your
model in every light. Esc → Settings →
Graphics: **simple** shows it without the atmosphere and shadows, which is useful for checking
colours.

More slots are easy to add: wrap the generated meshes in `slot(...)` or `toSlot(...)` in
`js/world3d.js`, and add a row here.
