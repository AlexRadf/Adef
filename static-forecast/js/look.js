// The Firewatch-ish look: everything far away melts into the sky gradient behind it.
//
// The scene is drawn into an off-screen target with a depth texture, then one full-screen
// pass does the atmosphere (fog that takes its colour from the sky in the direction you're
// looking, thinner with height so far ridges stand out as layered silhouettes), a warm glow
// around the sun or moon, a little colour grading, a vignette and film grain.
import { THREE, SKY_GLSL, skyUniforms, applySky } from './gfx.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAG = `
precision highp float;
${SKY_GLSL}
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform float cNear; uniform float cFar;
uniform mat4 projInv; uniform mat4 camWorld; uniform vec3 camPos;
uniform float fogNear; uniform float fogFar; uniform float fogMax; uniform float fogBase; uniform float fogFalloff;
uniform vec3 fogTint; uniform float fogTintAmt;
uniform float sat; uniform float contrast; uniform vec3 grade; uniform float vignette; uniform float grain; uniform float time;
uniform vec2 res;
varying vec2 vUv;

float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec3 col = texture2D(tColor, vUv).rgb;
  float d = texture2D(tDepth, vUv).x;
  vec4 v = projInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  v.xyz /= v.w;
  vec3 dir = normalize((camWorld * vec4(v.xyz, 0.0)).xyz);
  if (d < 0.99999) {
    float dist = length(v.xyz);
    float dens = 3.0 / max(fogFar - fogNear, 0.001);
    float f = 1.0 - exp(-max(dist - fogNear, 0.0) * dens);
    // thinner with height: the valleys fill and the ridges stand clear
    float wy = camPos.y + dir.y * dist;
    f *= exp(-max(wy - fogBase, 0.0) * fogFalloff);
    f = min(f, fogMax);
    vec3 fc = mix(skyCol(dir), fogTint, fogTintAmt);
    col = mix(col, fc, f);
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <colorspace_fragment>
  vec3 c = gl_FragColor.rgb;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, sat);
  c = (c - 0.5) * contrast + 0.5;
  c *= grade;
  vec2 q = vUv - 0.5;
  c *= 1.0 - vignette * dot(q, q) * 2.2;
  c += (rand(vUv * res + time) - 0.5) * grain;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export class Look {
  constructor(renderer) {
    this.renderer = renderer;
    const samples = renderer.capabilities.isWebGL2 ? 4 : 0;
    this.target = new THREE.WebGLRenderTarget(4, 4, { samples, type: THREE.HalfFloatType });
    this.target.depthTexture = new THREE.DepthTexture(4, 4);
    this.target.depthTexture.type = THREE.UnsignedIntType;
    this.uniforms = {
      ...skyUniforms(),
      tColor: { value: this.target.texture }, tDepth: { value: this.target.depthTexture },
      cNear: { value: 0.05 }, cFar: { value: 1200 },
      projInv: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() }, camPos: { value: new THREE.Vector3() },
      fogNear: { value: 10 }, fogFar: { value: 120 }, fogMax: { value: 1 }, fogBase: { value: 0 }, fogFalloff: { value: 0 },
      fogTint: { value: new THREE.Color() }, fogTintAmt: { value: 0 },
      sat: { value: 1.08 }, contrast: { value: 1.04 }, grade: { value: new THREE.Vector3(1, 1, 1) },
      vignette: { value: 0.5 }, grain: { value: 0.035 }, time: { value: 0 }, res: { value: new THREE.Vector2(1, 1) },
    };
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false }));
    this.quad.frustumCulled = false;
    this.postScene = new THREE.Scene(); this.postScene.add(this.quad);
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.enabled = true;
  }
  setSize(w, h) {
    const pr = this.renderer.getPixelRatio();
    this.target.setSize(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)));
    this.uniforms.res.value.set(w * pr, h * pr);
  }
  // Copy a level's atmosphere in. `a` is the level's sky/fog/look block.
  setAtmosphere(sky, fog, look = {}) {
    const u = this.uniforms;
    applySky(u, sky);
    u.fogMax.value = look.fogMax ?? 1;
    u.fogBase.value = look.fogBase ?? 0;
    u.fogFalloff.value = look.fogFalloff ?? 0;
    u.fogTint.value.set(fog.color); u.fogTintAmt.value = look.fogTint ?? 0;
    u.sat.value = look.sat ?? 1.08; u.contrast.value = look.contrast ?? 1.04;
    const g = new THREE.Color(look.grade || '#ffffff');
    u.grade.value.set(g.r, g.g, g.b);
    u.vignette.value = look.vignette ?? 0.5;
  }
  render(scene, camera, fog, time, steady) {
    const r = this.renderer, u = this.uniforms;
    if (!this.enabled) { r.setRenderTarget(null); r.render(scene, camera); return; }
    u.fogNear.value = fog.near; u.fogFar.value = fog.far;
    u.cNear.value = camera.near; u.cFar.value = camera.far;
    u.projInv.value.copy(camera.projectionMatrixInverse);
    u.camWorld.value.copy(camera.matrixWorld);
    u.camPos.value.copy(camera.position);
    u.time.value = steady ? 0 : time % 100;
    u.grain.value = steady ? 0.0 : 0.035;
    r.setRenderTarget(this.target);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCam);
  }
}
