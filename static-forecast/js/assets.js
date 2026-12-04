// Artist models, dropped in over the generated placeholders.
//
// Every replaceable object in the world is built inside a "slot": a group holding the
// generated version. If static-forecast/assets/manifest.json lists a model for that slot's
// id, the model is loaded and the generated meshes are hidden (anything marked keep, such as
// the terminal's live screen or the barometer needle, stays). Collision never changes: it is
// defined in code, so a model only has to look right, not be right. See assets/ASSETS.md.
import { THREE } from './gfx.js';
import { GLTFLoader } from '../../vendor/addons/GLTFLoader.js';
import { clone as cloneSkinned } from '../../vendor/addons/SkeletonUtils.js';

const BASE = new URL('../assets/', import.meta.url);
let manifest = null;
const manifestReady = fetch(new URL('manifest.json', BASE))
  .then((r) => (r.ok ? r.json() : {}))
  .catch(() => ({}))
  .then((m) => { manifest = m || {}; return manifest; });

const loader = new GLTFLoader();
const cache = new Map();
function loadModel(file) {
  if (!cache.has(file)) {
    cache.set(file, loader.loadAsync(new URL(file, BASE).href).catch((e) => {
      console.warn(`[assets] could not load ${file}:`, e && e.message ? e.message : e);
      return null;
    }));
  }
  return cache.get(file);
}

export const assetsReady = manifestReady;
export function modelEntry(id) { return manifest && manifest.models ? manifest.models[id] : null; }

function attached(o) { while (o.parent) o = o.parent; return o.isScene; }

// Make a slot. Put the generated meshes in the returned group, in the parent's coordinates.
// opts.at = [x, y, z] and opts.rotY say where the model's origin goes (its feet, centred).
// opts.tint / opts.opacity recolour a model the way the generated one is coloured (ghosts).
export function slot(parent, id, opts = {}) {
  const g = new THREE.Group();
  g.name = 'slot:' + id;
  g.userData.slot = id;
  parent.add(g);
  manifestReady.then(async () => {
    const e = modelEntry(id);
    if (!e || !e.file) return;
    const gltf = await loadModel(e.file);
    if (!gltf || !g.parent) return;
    const model = cloneSkinned(gltf.scene);
    const at = opts.at || [0, 0, 0], off = e.offset || [0, 0, 0];
    model.position.set(at[0] + off[0], at[1] + off[1], at[2] + off[2]);
    model.rotation.y = (opts.rotY || 0) + ((e.rotY || 0) * Math.PI) / 180;
    model.scale.setScalar(e.scale || 1);
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = e.castShadow !== false; o.receiveShadow = true;
      if (opts.tint || opts.opacity !== undefined) {
        o.material = o.material.clone();
        if (opts.tint) o.material.color.multiply(new THREE.Color(opts.tint));
        if (opts.opacity !== undefined && opts.opacity < 1) { o.material.transparent = true; o.material.opacity = opts.opacity; }
      }
    });
    for (const c of g.children) if (!c.userData.keep) c.visible = false;
    g.add(model);
    g.userData.model = model;
    if (gltf.animations && gltf.animations.length) {
      const mixer = new THREE.AnimationMixer(model);
      for (const clip of gltf.animations) mixer.clipAction(clip).play();
      g.userData.mixer = mixer;
      mixers.add(mixer);
    }
  });
  return g;
}

// Instanced things (pines, grass): swap the geometry and material of an InstancedMesh for
// the first mesh in the model. The model should be a single mesh with a single material.
export function instancedSlot(mesh, id, keepSway) {
  manifestReady.then(async () => {
    const e = modelEntry(id);
    if (!e || !e.file) return;
    const gltf = await loadModel(e.file);
    if (!gltf) return;
    let src = null;
    gltf.scene.traverse((o) => { if (!src && o.isMesh) src = o; });
    if (!src) return;
    const geo = src.geometry.clone();
    src.updateWorldMatrix(true, false);
    geo.applyMatrix4(src.matrixWorld);
    if (e.scale) geo.scale(e.scale, e.scale, e.scale);
    mesh.geometry = geo;
    const m = src.material.clone();
    if (keepSway) { m.onBeforeCompile = mesh.material.onBeforeCompile; m.customProgramCacheKey = mesh.material.customProgramCacheKey; }
    mesh.material = m;
  });
  return mesh;
}

const mixers = new Set();
export function tickAssets(dt) {
  for (const m of mixers) {
    if (!attached(m.getRoot())) { mixers.delete(m); continue; }
    m.update(dt);
  }
}
