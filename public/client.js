// Crazy Tycoon World v3: 3D browser client (three.js)
// Streams chunks around the player, renders bases, hubs, players, items, and the private prison mine.
import * as THREE from 'three';
import { createGraphics } from './graphics.js';
import { workshopDeck, workshopCeiling, workshopProbe, cargoSkin, driveTread } from './world-art.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { createMusic } from './music.js';
import { createSfx } from './sfx.js';
import { createLife } from './life.js';
import { createPortals } from './portals.js';
import { createVips } from './vip.js';   // 🎩 Tower VIPs + ✨ Shiny droppers (F3/F4)   // 🌿 ambient life: townsfolk, pigeons, birds, butterflies, motes (public/life.js)
import { createDiscover } from './discover.js';   // 🧭 FUN-A Things to do (Goals card + pad HUD rows)
import { createTutorial } from './tutorial.js';   // 🧭 P7/B46 First-5-Minutes Guided Tutorial
import { createDopamineUI } from './dopamine-ui.js';   // 🔥🎰🏆 Dopamine HUD, Spin Wheel & World Events
import { createExpeditionsUI } from './expeditions.js';   // 🧭 robot expeditions screen (FUN-I)
import { createLinksUI } from './links.js';   // 🔗 Everything connects panel (public/links.js, FUN-B)
import { createCodexUI } from './codex.js';   // 📖 Ore Codex menu (public/codex.js, F2)
import { createPurrMode } from './purr.js';   // 🐱 Purr Tycoon: full-screen clicker panel (public/purr.js, rules shared/purr.js)
import { createParkourMode } from './parkour.js';   // 🏃 Parkour: courses, moves, HUD and menu (public/parkour.js)
import { createMine } from './mine.js';   // ⛏️ The dig-deeper Mine (public/mine.js, rules shared/mine.js)
import { createPads } from './pads.js';   // 🏭 Tower Pad Prototype (PADS_PROTO=1; public/pads.js)
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildFpHand } from './fphand.js';   // 🧤 first-person hand mesh (public/fphand.js)
import { createBodyKit } from './body.js';   // 🧍 high-poly sculpted character body & hairstyles (public/body.js)
import { createBodyModels } from './bodyglb.js';   // 🧍 the Blender player body (public/models/people), replaces body.js parts once loaded
import { createCosmeticsKit } from './cosmetics.js';   // 👑 sculpted 3D character cosmetics (public/cosmetics.js)
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { prop, createPropBatch, loadKenney, cullProps, loadBlasters, setStylized, deferPropLoads } from './models.js';
deferPropLoads(true);   // ⚡ P8: show the world before fetching prop models; released right after first rendered frame
let _firstFrameDone = false;
const _afterFirstFrameQ = [];
function afterFirstFrame(fn) {
  if (_firstFrameDone) { (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 0)); return; }
  _afterFirstFrameQ.push(fn);
}
function _flushFirstFrame() {
  if (_firstFrameDone) return;
  _firstFrameDone = true;
  const run = () => { deferPropLoads(false); while (_afterFirstFrameQ.length) { const fn = _afterFirstFrameQ.shift(); try { fn(); } catch (e) { console.warn('deferred startup task failed', e); } } };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 500 });
  else setTimeout(run, 0);
}
import { makeBsmKit } from './bsm-models.js';   // 🔫 Basement 2.0 enemy models + zone dressing   // 📦 real 3D props (CC0 glTF models in public/models)

const G = window.G, fmt = G.fmt, CH = G.CHUNK;
const $ = (id) => document.getElementById(id);
// Write-if-changed helpers: setting textContent/innerHTML/classes every frame forces style + layout work even when
// nothing changed, which was a steady source of frame-time spikes.
const _domMemo = new WeakMap();
function setText(e, v) { if (typeof e === 'string') e = $(e); if (!e) return; const m = _domMemo.get(e) || {}; if (m.t !== v) { m.t = v; m.h = undefined; e.textContent = v; _domMemo.set(e, m); } }
function setHTML(e, v) { if (typeof e === 'string') e = $(e); if (!e) return; const m = _domMemo.get(e) || {}; if (m.h !== v) { m.h = v; m.t = undefined; e.innerHTML = v; _domMemo.set(e, m); } }
const escHTML = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/* the login token lives in THIS TAB only (sessionStorage): a reload (game update, crash) keeps you in, a new visit asks you to
   log in (user 2026-11-14: no auto log-in; the browser's password manager fills the form instead) */
const sess = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch {} }, del(k) { try { sessionStorage.removeItem(k); } catch {} } };
try { localStorage.removeItem('ct3_token'); } catch {}   /* old builds kept it forever */
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

// =====================================================================
// Renderer / scene / post
// =====================================================================
// Anti-aliasing happens inside the post-processing (4x MSAA render target), so the canvas itself doesn't need it
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
/* ⚡ asking the GPU for every shader's compile log (getProgramInfoLog) makes the browser WAIT for each shader to finish compiling:
   that was ~40% of the CPU time while loading in. Only test servers (localhost) check; the live game compiles in the background. */
renderer.debug.checkShaderErrors = /^(localhost|127.0.0.1)$/.test(location.hostname);
const MAX_ANISO = Math.min(16, renderer.capabilities.getMaxAnisotropy());   // sharp floors and ground at grazing angles
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;   // crisper and cheaper than the soft filter
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.12;   // AgX: filmic, handles bright neon/sun gracefully
renderer.domElement.id = 'game'; document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
/* 🎨 Cartoon lighting for every lit material (patched into three's shared shader code before anything compiles):
   - a soft sky-coloured rim on edges that face away from you (the bright outline look of cartoon shooters); it follows
     the hemisphere light, so it fades at night and in the mine, and skips up-facing surfaces (floors stay clean)
   - a gentle "wrap" fill, so the shadow side of round things is a coloured mid-tone instead of a dark smudge */
THREE.ShaderChunk.lights_fragment_end += `
#if NUM_HEMI_LIGHTS > 0
{
  float rimF = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.0);
  float upF = dot(geometryNormal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  rimF *= 1.0 - smoothstep(0.35, 0.8, upF);
  vec3 skyC = hemisphereLights[0].skyColor;
  reflectedLight.indirectDiffuse += skyC * rimF * (material.diffuseColor * 0.36 + 0.028);
  reflectedLight.indirectDiffuse += skyC * material.diffuseColor * 0.044;
}
#endif
`;
// ---------- custom shader effects (patched into the standard materials, so lighting/shadows/fog still work) ----------
setStylized(false);   // Keep baked material maps on scanned props.
const SHADER_TIME = { value: 0 }, DETAIL_STR = { value: 1 }, POM_STR = { value: 1.6 };   // DETAIL_STR: surface texture strength; POM_STR: modded-Minecraft-style parallax relief depth
const GLSL_HASH = 'float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }\n';
// Wind: foliage leans and sways a little, each plant a bit out of step with its neighbours
function swayMat(mat, amount, base) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = SHADER_TIME;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 ip = vec3(0.);
      #endif
      float sw = sin(uTime * 1.5 + ip.x * 0.35 + ip.z * 0.27) + 0.35 * sin(uTime * 3.3 + ip.x * 0.9 + ip.z * 0.4);
      float hgt = max(0., position.y + ${base.toFixed(2)});
      transformed.x += sw * ${amount.toFixed(3)} * hgt; transformed.z += sw * ${(amount * 0.55).toFixed(3)} * hgt;`);
  };
  mat.customProgramCacheKey = () => 'sway' + amount + base;
  return mat;
}
// Glass: a fresnel rim, so tower walls catch the light at glancing angles
function fresnelMat(mat, strength) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float frs = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.);
      diffuseColor.a = min(1., diffuseColor.a + frs * ${strength.toFixed(2)});
      totalEmissiveRadiance += vec3(0.65, 0.82, 1.0) * frs * ${(strength * 0.6).toFixed(2)};`);
  };
  mat.customProgramCacheKey = () => 'fresnel' + strength;
  return mat;
}
// Ore on the belts: a slow shimmer in its glow
function shimmerMat(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = SHADER_TIME;
    sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= 0.72 + 0.42 * (0.5 + 0.5 * sin(uTime * 3.2 + vViewPosition.x * 2.1 + vViewPosition.y * 1.7));`);
  };
  mat.customProgramCacheKey = () => 'shimmer';
  return mat;
}
const pmrem = new THREE.PMREMGenerator(renderer);
const ROOM_ENV = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;   // the mine (and the first frames) reflect a neutral room
scene.environment = ROOM_ENV;
scene.environmentIntensity = 0.5;
let FOG_NEAR = 140, FOG_FAR = 380;   // set by the View distance option (VIEW_BASE)   // the server streams lite chunks out to 6 chunks (192 tiles), so the view can reach far
const FOG_WORLD = new THREE.Fog(0xb9d4ee, FOG_NEAR, FOG_FAR), FOG_MINE = new THREE.Fog(0x0c0a12, 25, 70);
scene.fog = FOG_WORLD;
// Near plane 0.25 (not 0.1): depth precision depends almost entirely on it, and a tiny near plane makes far-away surfaces
// a few cm apart flicker (z-fighting). The mine uses 0.12 because you press your face against blocks there.
const NEAR_WORLD = 0.25, NEAR_MINE = 0.12;
const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, NEAR_WORLD, 1600);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { tDay: { value: null }, tDawn: { value: null }, tNight: { value: null }, wSky: { value: new THREE.Vector3(1, 0, 0) }, skyK: { value: 0 }, top: { value: new THREE.Color(0x3d7bd9) }, bottom: { value: new THREE.Color(0xd6e8f7) }, sunDir: { value: new THREE.Vector3(30, 55, 18).normalize() }, sunCol: { value: new THREE.Color(0xfff2d0) }, sunAmt: { value: 1 } },
  vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }',
  fragmentShader: 'uniform sampler2D tDay; uniform sampler2D tDawn; uniform sampler2D tNight; uniform vec3 wSky; uniform float skyK; uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunAmt; varying vec3 vP; void main(){ vec3 d = normalize(vP - cameraPosition); float h = d.y; vec3 c = mix(bottom, top, smoothstep(-0.05, 0.5, h)); if (skyK > 0.) { vec2 su = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(h, -1., 1.)) / 3.14159265 + 0.5); vec3 tx = texture2D(tDay, su).rgb * wSky.x + texture2D(tDawn, su).rgb * wSky.y + texture2D(tNight, su).rgb * wSky.z; c = mix(c, tx, smoothstep(0.03, 0.32, h) * skyK); } float s = max(dot(d, sunDir), 0.); c += sunCol * (pow(s, 900.) * 6. + pow(s, 24.) * 0.35 + pow(s, 4.) * 0.08) * sunAmt; gl_FragColor = vec4(c, 1.); }',
});
// Existing CC0 sky panoramas. Retain the gradient at the horizon to match distance fog.
{
  const loader = new THREE.TextureLoader();
  for (const [name, key] of [['day','tDay'],['morning','tDawn'],['night','tNight']]) {
    loader.load('tex/sky/' + name + '.jpg', t => {
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
      const u = skyMat.uniforms; u[key].value = t;
      if (u.tDay.value && u.tDawn.value && u.tNight.value) u.skyK.value = .56;
    });
  }
}
const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), skyMat); sky.frustumCulled = false; sky.onBeforeRender = () => sky.position.copy(camera.position); scene.add(sky);
sky.renderOrder = -2;
/* 🦖 Sky kaiju: a giant lizard monster standing in the haze on the horizon. A child of the sky (follows the camera, hides with it).
   Basic materials tinted toward the fog colour every frame; dorsal plates glow and pulse (brighter at night), tail sways, head looks around. */
const skyKaiju = (() => {
  const g = new THREE.Group(), GLOW = new THREE.Color(0x6fe0ff), EYE = new THREE.Color(0xffc040);
  const mk = () => new THREE.MeshBasicMaterial({ color: 0x222222, fog: false }), lit = (c) => new THREE.MeshLambertMaterial({ color: c, fog: false }), bodyM = lit(0x2c343c), bellyM = lit(0x4a535b), glowM = mk(), eyeM = mk();
  const SPH = new THREE.SphereGeometry(1, 16, 12), PLATE = new THREE.ConeGeometry(1, 1, 4);
  const add = (geo, m, par, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, ry, rz); o.frustumCulled = false; o.renderOrder = -1; par.add(o); return o; };
  const piv = (par, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); par.add(p); return p; };
  for (const side of [-1, 1]) {   /* legs: thigh, shin, foot with toes */
    add(SPH, bodyM, g, 0, 0.36, side * 0.13, 0.15, 0.21, 0.12, 0, 0, -0.2);
    add(SPH, bodyM, g, 0.03, 0.16, side * 0.14, 0.08, 0.17, 0.08, 0, 0, 0.15);
    add(SPH, bodyM, g, 0.08, 0.025, side * 0.14, 0.13, 0.04, 0.085);
    for (const t of [-1, 0, 1]) add(PLATE, bellyM, g, 0.2, 0.02, side * 0.14 + t * 0.04, 0.015, 0.05, 0.015, 0, 0, -Math.PI / 2);
  }
  const torso = add(SPH, bodyM, g, 0.02, 0.6, 0, 0.2, 0.31, 0.18, 0, 0, -0.18);
  add(SPH, bellyM, g, 0.09, 0.6, 0, 0.13, 0.25, 0.14, 0, 0, -0.2);
  add(SPH, bodyM, g, 0.09, 0.76, 0, 0.15, 0.17, 0.145, 0, 0, -0.3);
  add(SPH, bodyM, g, 0.14, 0.88, 0, 0.09, 0.12, 0.09, 0, 0, -0.5);
  for (const side of [-1, 1]) {   /* small arms held forward with claws */
    const sh = piv(g, 0.15, 0.73, side * 0.14); sh.rotation.z = -0.5;
    add(SPH, bodyM, sh, 0, -0.06, 0, 0.04, 0.08, 0.04);
    const el = piv(sh, 0, -0.13, 0); el.rotation.z = -1.0;
    add(SPH, bodyM, el, 0, -0.05, 0, 0.032, 0.065, 0.032);
    for (const t of [-1, 0, 1]) add(PLATE, bellyM, el, 0.005, -0.12, t * 0.018, 0.008, 0.035, 0.008, 0, 0, Math.PI);
  }
  const head = piv(g, 0.17, 0.95, 0);   /* head: skull, brow, snout, jaw, teeth, glowing eyes */
  add(SPH, bodyM, head, 0.02, 0.02, 0, 0.085, 0.065, 0.07);
  add(SPH, bodyM, head, 0.04, 0.055, 0, 0.06, 0.02, 0.065);
  add(SPH, bodyM, head, 0.11, 0.0, 0, 0.085, 0.042, 0.052, 0, 0, -0.08);
  const jaw = piv(head, 0.03, -0.03, 0);
  add(SPH, bellyM, jaw, 0.07, -0.01, 0, 0.08, 0.024, 0.045, 0, 0, 0.06);
  for (let k = 0; k < 4; k++) for (const side of [-1, 1]) add(PLATE, eyeM, jaw, 0.04 + k * 0.03, 0.012, side * 0.035, 0.006, 0.018, 0.006);
  for (const side of [-1, 1]) add(SPH, eyeM, head, 0.075, 0.04, side * 0.05, 0.016, 0.01, 0.01);
  const plates = [];
  const plate = (par, x, y, sz, tilt) => { const p = add(PLATE, glowM, par, x, y, 0, sz * 0.6, sz * 1.6, 0.012 + sz * 0.1, 0, 0, tilt); plates.push(p); return p; };
  [[0.08, 0.98, 0.04, 0.6], [0.04, 0.93, 0.06, 0.5], [-0.02, 0.88, 0.08, 0.45], [-0.08, 0.81, 0.1, 0.4], [-0.13, 0.72, 0.11, 0.4], [-0.17, 0.62, 0.1, 0.45], [-0.19, 0.52, 0.085, 0.55]].forEach(([x, y, sz, tl]) => plate(g, x, y, sz, tl));
  const tail = []; let par = piv(g, -0.13, 0.42, 0), len = 0.13, r = 0.11;   /* tail: a chain of pivots that curls down to the ground */
  par.rotation.z = 0.55;
  for (let i = 0; i < 9; i++) {
    tail.push(par);
    add(SPH, bodyM, par, -len * 0.5, 0, 0, len * 0.68, r, r * 0.92);
    plate(par, -len * 0.45, r * 0.85, Math.max(0.025, 0.075 - i * 0.007), 0.5);
    const nx = piv(par, -len * 0.85, 0, 0); nx.rotation.z = i < 2 ? 0.1 : -0.12; par = nx; len *= 0.9; r *= 0.78;
  }
  g.scale.setScalar(140); g.position.set(-215, -30, -265); g.rotation.y = 0.4;
  const hz = new THREE.Color(), base = tail.map((p) => p.rotation.z);
  torso.onBeforeRender = () => {
    const t = performance.now() / 1000, n = S.night || 0, pulse = 0.5 + 0.5 * Math.sin(t * 1.4), roar = Math.max(0, Math.sin(t * 0.09) - 0.93) / 0.07;
    hz.copy(FOG_WORLD.color);
    bodyM.emissive.copy(hz).multiplyScalar(0.36 - 0.12 * n); bellyM.emissive.copy(hz).multiplyScalar(0.42 - 0.12 * n); hz.multiplyScalar(0.5);
    glowM.color.copy(hz).lerp(GLOW, Math.min(1, 0.4 + 0.35 * n + 0.25 * pulse + 0.6 * roar));
    eyeM.color.copy(hz).lerp(EYE, 0.45 + 0.45 * n);
    head.rotation.y = Math.sin(t * 0.13) * 0.35; head.rotation.z = Math.sin(t * 0.21) * 0.06 + roar * 0.35; jaw.rotation.z = -roar * 0.45;
    tail.forEach((p, i) => { p.rotation.y = Math.sin(t * 0.5 - i * 0.45) * 0.07; p.rotation.z = base[i] + Math.sin(t * 0.35 - i * 0.3) * 0.02; });
    g.position.y = -30 + Math.sin(t * 0.6) * 0.6;
  };
  g.visible = false; sky.add(g); return g;
})();
/* 🦖 The kaiju is rare: each in-game day (G.DAY_MS) has a 1 in 200 chance, picked by a hash of the day number so every player
   sees the same days. localStorage ctKaiju = '1' forces it on (testing). Called every frame from dayNight(). */
const KAIJU_ODDS = 1 / 200; let _kaijuDay = -1;
function kaijuDayRoll(d) { let h = (d ^ 0x9e3779b9) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; h = (h ^ (h >>> 16)) >>> 0; return h / 4294967296 < KAIJU_ODDS; }
function kaijuTick() {
  const d = Math.floor(Date.now() / G.DAY_MS); if (d === _kaijuDay) return; _kaijuDay = d;
  let force = false; try { force = localStorage.getItem('ctKaiju') === '1'; } catch (e) { /* storage blocked */ }
  const on = force || kaijuDayRoll(d), was = skyKaiju.visible; skyKaiju.visible = on;
  if (on && !was) setTimeout(() => toast('🦖 Something enormous is standing on the horizon… look around!', 'good'), 4000);
}
// stars: fade in at night, follow the camera like the sky
const stars = (() => {
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const u = Math.random(), v = Math.random() * 0.92 + 0.08, th = u * Math.PI * 2, r = Math.sqrt(1 - v * v); pos.set([Math.cos(th) * r * 380, v * 380, Math.sin(th) * r * 380], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  p.frustumCulled = false; p.renderOrder = -1; p.onBeforeRender = () => p.position.copy(camera.position); scene.add(p); return p;
})();
const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x6b8a45, 0.95); scene.add(hemi);   /* warm green bounce from the ground, cool sky above */
// soft clouds: puffy clusters drifting high above, wrapping around the camera; dimmed at night
const clouds = (() => {
  const PUFFS = 10, N = 34, m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xb4c4dc, emissiveIntensity: 0.35, transparent: true, opacity: 0.95, fog: false }), N * PUFFS);
  const list = []; let k = 0;
  for (let i = 0; i < N; i++) { const cl = { x: (Math.random() - 0.5) * 700, z: (Math.random() - 0.5) * 700, y: 95 + Math.random() * 40, s: 7 + Math.random() * 8, puffs: [] }; for (let j = 0; j < PUFFS; j++) { const a = (j / PUFFS) * 2.6 - 1.3; cl.puffs.push([a + (Math.random() - 0.5) * 0.5, (1 - a * a / 1.7) * 0.55 * Math.random(), (Math.random() - 0.5) * 1.2, 0.5 + (1 - Math.abs(a) / 1.3) * 0.55 + Math.random() * 0.25, k++]); } list.push(cl); }   /* a dome: big puffs in the middle, small at the ends */
  m.frustumCulled = false; m.renderOrder = -1; scene.add(m); return { m, list, towers: [] };
})();
function tickClouds(dt) {
  const cx = camera.position.x, cz = camera.position.z, m = clouds.m; m.visible = !!GFX_NOW.clouds && !S.inMine && !S.inPkr;
  if (!m.visible) return;
  /* 🏙️ towers tall enough to reach the clouds (refreshed every second): puffs shrink away as they drift up to a wall, so no cloud ever pokes inside a tower */
  const now = performance.now(), TW = clouds.towers;
  if (now - (clouds.towersAt || 0) > 1000) { clouds.towersAt = now; TW.length = 0; const half = G.TOWER.size / 2;
    for (const cv of S.chunks.values()) if (cv.floors && cv.floors * G.TOWER.FH + 8 > 80) { const F = G.footOf([cv.cx, cv.cy]); TW.push({ x: F.x0 + half, z: F.y0 + half, half, top: cv.floors * G.TOWER.FH + 8 }); } }
  for (const cl of clouds.list) {
    cl.x += dt * 2.2; const rx = ((cl.x - cx) % 700 + 1050) % 700 - 350, rz = ((cl.z - cz) % 700 + 1050) % 700 - 350;
    for (const [dx, dy, dz, ps, idx] of cl.puffs) {
      const px = cx + rx + dx * cl.s, py = cl.y + dy * cl.s, pz = cz + rz + dz * cl.s, r = cl.s * ps * 1.4; let k = 1;
      for (const t of TW) { if (t.top < py - r) continue; const ex = Math.max(Math.abs(px - t.x) - t.half, 0), ez = Math.max(Math.abs(pz - t.z) - t.half, 0), d = Math.hypot(ex, ez);
        if (d < r * 1.2) k = Math.min(k, Math.max(0, (d - r * 0.3) / (r * 0.9))); }   /* scaled radius k·r always stays short of the wall */
      _m.makeScale(cl.s * ps * 1.4 * k + 1e-4, cl.s * ps * 0.75 * k + 1e-4, cl.s * ps * k + 1e-4); _m.setPosition(px, py, pz); m.setMatrixAt(idx, _m);
    }
  }
  m.instanceMatrix.needsUpdate = true;
  const day = 1 - (S.night || 0); m.material.opacity = 0.35 + 0.57 * day; m.material.emissiveIntensity = 0.1 + 0.55 * day;
}
const sun = new THREE.DirectionalLight(0xffe7c2, 2.5);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 420 });
renderer.shadowMap.autoUpdate = false;   /* ⚡ we decide when the shadow map is redrawn (frame(): sun moved, or every SHADOW_EVERY frames for moving things) */
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.045; scene.add(sun, sun.target);
// The sun follows the camera, but in whole shadow-map texels: otherwise shadows slide/shimmer across floors as you move
// (it looks a lot like z-fighting). We move the light, find where the target lands in the shadow camera's space, and nudge
// both light and target so it sits exactly on a texel.
const _sp = new THREE.Vector3(), _so = new THREE.Vector3(), _sm3 = new THREE.Matrix3();
function placeSun(tx, tz) {
  tx = Math.round(tx / 3) * 3; tz = Math.round(tz / 3) * 3;   /* ⚡ move the shadow box in 3 m steps: between steps the cached shadow map stays valid (see SHADOW_EVERY) */
  sun.position.set(tx + 30 * 2.6, 55 * 2.6, tz + 18 * 2.6); sun.target.position.set(tx, 0, tz);
  sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); sun.shadow.updateMatrices(sun);
  const cam = sun.shadow.camera, texel = (cam.right - cam.left) / sun.shadow.mapSize.x;
  _sp.set(tx, 0, tz).applyMatrix4(cam.matrixWorldInverse);
  _so.set(Math.round(_sp.x / texel) * texel - _sp.x, Math.round(_sp.y / texel) * texel - _sp.y, 0).applyMatrix3(_sm3.setFromMatrix4(cam.matrixWorld));
  sun.position.add(_so); sun.target.position.add(_so);
}
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
// Ultra: ground-truth ambient occlusion (soft contact shadows in corners and under machines). Renders the scene's normals
// again, so it roughly doubles draw calls: only on the Ultra setting, never picked by Auto.
const gtaoPass = new GTAOPass(scene, camera, innerWidth, innerHeight);
gtaoPass.enabled = false; gtaoPass.blendIntensity = 0.9;
gtaoPass.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
gtaoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
// AO is soft, so it never needs more than the screen's own resolution: when the frame is supersampled (Extreme), GTAO
// renders at native res and is stretched over the bigger frame. (Full-res GTAO at 1.5x cost ~70% of Extreme's frame.)
let aoScale = 1; { const setSz = gtaoPass.setSize.bind(gtaoPass); gtaoPass.setSize = (w, h) => setSz(Math.max(1, Math.round(w * aoScale)), Math.max(1, Math.round(h * aoScale))); }
composer.addPass(gtaoPass);
/* 🖐️ viewmodel pass: the first-person hand, the mine pickaxe and the Basement gun draw in their own small scene after the
   world (and its AO), with the depth cleared and a 1 cm near plane, so they never clip into walls and are never sliced
   open by the world camera's near plane. Its lights copy the world's sun, sky light, environment, the mine/Basement
   lantern and the muzzle flash every frame. vmSync() puts vmCam where the world camera is (call it before reading a
   viewmodel part's world position). */
const vmScene = new THREE.Scene(), vmCam = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.01, 20); vmScene.add(vmCam);
const vmHemi = new THREE.HemisphereLight(), vmSun = new THREE.DirectionalLight(), vmLamp = new THREE.PointLight(), vmFlash = new THREE.PointLight(); vmScene.add(vmHemi, vmSun, vmSun.target, vmLamp, vmFlash);
const _vmD = new THREE.Vector3();
function vmSync() { camera.updateMatrixWorld(); camera.matrixWorld.decompose(vmCam.position, vmCam.quaternion, vmCam.scale); vmCam.updateMatrixWorld(true); }
/* copy a world point light (colour, strength, range, world position) onto its viewmodel twin */
function vmCopyLight(dst, src) { const on = !!src && src.visible && src.intensity > 0; dst.visible = on; if (!on) return; dst.color.copy(src.color); dst.intensity = src.intensity; dst.distance = src.distance; dst.decay = src.decay; src.getWorldPosition(dst.position); }
function vmDraw(target) {
  if (!vmCam.children.some((c) => c.visible)) return;
  vmSync();
  if (vmCam.fov !== camera.fov || vmCam.aspect !== camera.aspect) { vmCam.fov = camera.fov; vmCam.aspect = camera.aspect; vmCam.updateProjectionMatrix(); }
  vmCopyLight(vmLamp, lantern); vmCopyLight(vmFlash, muzzleLight);   /* both defined further down; vmDraw only runs from frame() */
  vmHemi.color.copy(hemi.color); vmHemi.groundColor.copy(hemi.groundColor); vmHemi.intensity = hemi.visible ? hemi.intensity : 0;
  vmSun.color.copy(sun.color); vmSun.intensity = sun.visible ? sun.intensity : 0; _vmD.subVectors(sun.position, sun.target.position).normalize();
  vmSun.target.position.copy(vmCam.position); vmSun.position.copy(vmCam.position).add(_vmD);
  vmScene.environment = scene.environment; vmScene.environmentIntensity = scene.environmentIntensity;
  const ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(target); renderer.clearDepth(); renderer.render(vmScene, vmCam); renderer.autoClear = ac;
}
const vmPass = new Pass(); vmPass.needsSwap = false; vmPass.render = (r, w, read) => vmDraw(read);
composer.addPass(vmPass);
// subtle glow on genuinely bright things only (neon, gems, lamps); no haze over the whole screen
const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.42, 0.3, 0.92);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());
// a light colour grade: a touch more contrast and saturation, and a soft vignette that pulls the eye to the middle
const gradePass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, vig: { value: 0.24 }, sat: { value: 1.24 }, con: { value: 1.07 }, sharp: { value: 0 }, texel: { value: new THREE.Vector2(1 / innerWidth, 1 / innerHeight) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  // contrast-adaptive sharpening (AMD CAS-style): crisp edges and texture detail at 1440p+ without ringing on hard edges
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float vig; uniform float sat; uniform float con; uniform float sharp; uniform vec2 texel; varying vec2 vUv; void main(){ vec4 t = texture2D(tDiffuse, vUv); vec3 c = t.rgb; if (sharp > 0.) { vec3 n = texture2D(tDiffuse, vUv + vec2(0., texel.y)).rgb, so = texture2D(tDiffuse, vUv - vec2(0., texel.y)).rgb, e = texture2D(tDiffuse, vUv + vec2(texel.x, 0.)).rgb, w = texture2D(tDiffuse, vUv - vec2(texel.x, 0.)).rgb; vec3 mn = min(c, min(min(n, so), min(e, w))), mx = max(c, max(max(n, so), max(e, w))); vec3 amp = sqrt(clamp(min(mn, 1. - mx) / max(mx, 1e-4), 0., 1.)); vec3 wt = -amp * sharp * 0.2; c = clamp((c + (n + so + e + w) * wt) / (1. + 4. * wt), 0., 1.); } float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, sat); c *= mix(vec3(0.95, 0.99, 1.07), vec3(1.05, 1.0, 0.93), smoothstep(0.1, 0.85, l)); c = (c - 0.5) * con + 0.5; vec2 q = vUv - 0.5; c *= 1. - vig * smoothstep(0.25, 0.85, dot(q, q) * 2.2); gl_FragColor = vec4(clamp(c, 0., 1.), t.a); }',
});
composer.addPass(gradePass);
function syncSize() {
  const scale = graphics.resize(GFX_NOW, perf.dyn);
  const nextAO = Math.min(1, (devicePixelRatio || 1) / scale) * (GFX_NOW.aoFull ? 1 : .5);
  if (nextAO !== aoScale) { aoScale = nextAO; gtaoPass.setSize(composer.renderTarget1.width, composer.renderTarget1.height); }
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); syncSize(); });

// ---------- settings & adaptive graphics quality ----------
const SETTINGS = Object.assign({ adv: {}, quality: 'auto', scale: 'auto', volume: 0.5, music: 0.35, amb: 0.6, sens: 1, fps: false, tpad: false }, (() => { try { return JSON.parse(localStorage.getItem('ct3_settings') || '{}'); } catch { return {}; } })());
const saveSettings = () => { try { localStorage.setItem('ct3_settings', JSON.stringify(SETTINGS)); } catch {} };
const QUALITY_IDS = { extreme: 4, ultra: 3, high: 2, medium: 1, low: 0, max: 4 };
const QUALITY_NAMES = ['Low', 'Medium', 'High', 'Ultra', 'Extreme'];
/* 🎛️ Graphics: a preset sets EVERY option below to its value (low → extreme); 🔥 Max pushes them all up; changing any one option
   makes it Custom (SETTINGS.gfx, the full set). Auto picks a preset and steps it down while the game is slow. The 🎨 Look options
   (SETTINGS.look: brightness, colour, field of view) are the player's own and no preset touches them. qualityLevel (0-4) is the
   preset level things like the view-distance tiers and the auto stepping use (Custom keeps the level it came from). */
const GFX_PRESETS = {
  res:    [0.75, 0.9, 1, 1, 1.25],              /* render resolution x the screen's own pixels */
  resCap: [1, 1.25, 1.5, 2, 2.5],               /* presets: at most this many pixels per CSS pixel (high-DPI screens) */
  dyn:    [1, 1, 1, 1, 1],                      /* dynamic resolution: drop to 60% while slow */
  view:   [0.75, 0.88, 1, 1.35, 1.6],           /* x the High view distance */
  props:  [0.55, 0.78, 1, 1.22, 1.55],          /* x 45 m */
  shadow: [0, 1024, 2048, 4096, 4096],          /* shadow map size, 0 = no shadows */
  shdist: [45, 45, 45, 45, 90],                 /* metres around you */
  soft:   [0, 0, 1, 1, 1],
  shHz:   [20, 20, 30, 30, 30],                 /* shadow redraws a second (moving things) */
  ao:     ['off', 'off', 'off', 'off', 'off'],  /* real-time ambient occlusion (baked AO is always on) */
  aoFull: [0, 0, 0, 0, 0],
  msaa:   [0, 2, 4, 4, 4],
  detail: [0.5, 0.85, 1.15, 1.3, 1.45],         /* surface detail textures */
  pom:    [0.6, 1.25, 1.6, 1.9, 2.2],           /* surface relief / Parallax Occlusion Mapping depth */
  sharp:  [0, 0, 0.35, 0.55, 0.55],
  bloom:  [0, 0.42, 0.42, 0.42, 0.42],
  clouds: [0, 1, 1, 1, 1],
};
const GFX_MAX = { res: 1.5, resCap: 4, dyn: 0, view: 2, props: 2, shadow: 8192, shdist: 150, soft: 1, shHz: 60, ao: 'high', aoFull: 1, msaa: 4, detail: 1.5, pom: 2.3, sharp: 0.55, bloom: 0.42, clouds: 1 };
const presetGfx = (q) => Object.fromEntries(Object.entries(GFX_PRESETS).map(([k, a]) => [k, a[q]]));
const gfx = () => (SETTINGS.quality === 'custom' && SETTINGS.gfx ? SETTINGS.gfx : SETTINGS.quality === 'max' ? GFX_MAX : presetGfx(qualityLevel));
const LOOK = () => (SETTINGS.look ||= {});
/* the resolution a set of options really renders at (x native), after a preset's high-DPI cap */
const effRes = (g) => Math.min(4, (devicePixelRatio || 1) * g.res, g.resCap || 4) / (devicePixelRatio || 1);
/* old saves (Advanced overrides on top of a preset): the same values become Custom; brightness / colour / FOV move to Look */
(function migrateGfx() {
  if (SETTINGS.gfxV) return; SETTINGS.gfxV = 1; const A = SETTINGS.adv || {}, L = LOOK(), set = (v) => v !== undefined && v !== 'auto' && v !== '';
  if (set(A.exposure)) L.exposure = +A.exposure; if (set(A.grade)) L.grade = A.grade; if (set(A.fov)) L.fov = +A.fov;
  const perfK = ['msaa', 'ao', 'aores', 'shadow', 'shdist', 'shtype', 'shrate', 'view', 'props', 'detail', 'sharp', 'bloom', 'clouds', 'dynres'];
  if (perfK.some((k) => set(A[k])) || (SETTINGS.scale && SETTINGS.scale !== 'auto')) {
    const q0 = SETTINGS.quality === 'auto' ? 2 : QUALITY_IDS[SETTINGS.quality] ?? 2, g = presetGfx(q0), num = (v, named) => (named && v in named ? named[v] : +v);
    if (SETTINGS.scale && SETTINGS.scale !== 'auto') { g.res = +SETTINGS.scale; g.resCap = 4; }
    if (set(A.msaa)) g.msaa = +A.msaa; if (set(A.ao)) g.ao = A.ao; if (A.aores === 'full') g.aoFull = 1; if (set(A.shadow)) g.shadow = +A.shadow; if (set(A.shdist)) g.shdist = +A.shdist;
    if (set(A.shtype)) g.soft = A.shtype === 'soft' ? 1 : 0; if (set(A.shrate)) g.shHz = { every: 60, half: 30, third: 20 }[A.shrate] || g.shHz;
    if (set(A.view)) g.view = +A.view; if (set(A.props)) g.props = +A.props; if (set(A.detail)) g.detail = +A.detail;
    if (set(A.sharp)) g.sharp = num(A.sharp, { off: 0, low: 0.35, high: 0.55, max: 0.9 }); if (set(A.bloom)) g.bloom = num(A.bloom, { off: 0, soft: 0.25, strong: 0.75 });
    if (A.clouds === 'off') g.clouds = 0; if (A.dynres === 'off') g.dyn = 0;
    SETTINGS.gfx = g; SETTINGS.gfxBase = q0; SETTINGS.quality = 'custom';
  }
  delete SETTINGS.adv; delete SETTINGS.scale; saveSettings();
})();
let qualityLevel = SETTINGS.quality === 'auto' ? 2 : SETTINGS.quality === 'custom' ? SETTINGS.gfxBase ?? 2 : QUALITY_IDS[SETTINGS.quality] ?? 2;
// How far things are drawn at the High preset's view distance (the View distance option scales it): machines + ore, full
// tower detail, conveyor lines, fog, and how many chunks the server streams around you.
const VIEW_BASE = { machine: 48, shell: 110, line: 48, fogNear: 140, fogFar: 380, far: 6 };
const VIEW_NOW = { far: 6 }; let COVER_LOD = 60, GFX_NOW = presetGfx(2);
function applyDyn() { if (GFX_NOW.dyn) syncSize(); }
let FOV_ADD = 0, PROP_K = 1, SHADOW_HZ = 30;   /* field of view (Look), prop draw distance, shadow refresh rate */
function applyQuality(q) {
  qualityLevel = q;
  const draft = graphics.work, g = (GFX_NOW = graphics.resolve(draft || gfx()));
  const L = draft ? { ...draft, fov: draft.fov - 72 } : LOOK();
  perf.dyn = g.dyn ? Math.max(graphics.floor, Math.min(graphics.ceiling, perf.dyn)) : 1;
  renderer.shadowMap.needsUpdate = true;
  gradePass.uniforms.sharp.value = g.sharp;
  { const c = { off: [1, 1, 0], soft: [1.12, 1.03, 0.14], vivid: [1.42, 1.12, 0.3] }[L.grade] || [1.24, 1.07, 0.24]; gradePass.uniforms.sat.value = c[0]; gradePass.uniforms.con.value = c[1]; gradePass.uniforms.vig.value = c[2]; }
  renderer.toneMappingExposure = 1.12 * (L.exposure || 1);
  sun.castShadow = g.shadow > 0; renderer.shadowMap.enabled = sun.castShadow; renderer.shadowMap.type = g.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  gtaoPass.enabled = g.ao !== 'off';   /* ⚡ baked AO decals (machines, wall feet) are always there; this is the real-time pass on top */
  if (g.ao === 'ultra') { gtaoPass.updateGtaoMaterial({ radius: 1.0, samples: 32 }); gtaoPass.updatePdMaterial({ samples: 16, rings: 3 }); }
  else if (g.ao === 'high') { gtaoPass.updateGtaoMaterial({ radius: 0.8, samples: 16 }); gtaoPass.updatePdMaterial({ samples: 8, rings: 2 }); }
  else if (g.ao === 'low') { gtaoPass.updateGtaoMaterial({ radius: 0.6, samples: 8 }); gtaoPass.updatePdMaterial({ samples: 6, rings: 2 }); }
  bloomPass.enabled = g.bloom > 0; bloomPass.strength = g.bloom;
  Object.assign(sun.shadow.camera, { left: -g.shdist, right: g.shdist, top: g.shdist, bottom: -g.shdist }); sun.shadow.camera.updateProjectionMatrix();
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (rt.samples !== g.msaa) { rt.samples = g.msaa; rt.dispose(); }
  { const k = g.view, B = VIEW_BASE; const oldFar = VIEW_NOW.far, lod = graphics.policy.lod / 100; VIEW_NOW.far = Math.max(4, Math.min(16, Math.round(B.far * k))); MACHINE_LOD = B.machine * k * lod; SHELL_LOD = B.shell * k * lod; LINE_VIS_DIST = B.line * k;
    FOG_FAR = Math.min(B.fogFar * k, 1250); FOG_NEAR = Math.min(B.fogNear * k, FOG_FAR * 0.45); ground.scale.setScalar(Math.max(1, (FOG_FAR + 150) * 2 / 600));   /* 🌫️ fog stays within twice the streamed radius (the ground goes on; distant buildings fade out before they stop) */
    if (camera.far < FOG_FAR + 150 || camera.far > 1600) { camera.far = Math.max(1600, FOG_FAR + 150); camera.updateProjectionMatrix(); }
    COVER_LOD = Math.min(80, 40 + MACHINE_LOD * 0.4); if (!S.map) { FOG_WORLD.near = FOG_NEAR; FOG_WORLD.far = FOG_FAR; } if (oldFar !== VIEW_NOW.far && S.connected) send({ t: 'farView', r: VIEW_NOW.far }); }
  const size = Math.min(renderer.capabilities.maxTextureSize || 8192, g.shadow || 1024);
  if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  graphics.configure();
  syncSize();
  DETAIL_STR.value = g.detail ?? 1.15; POM_STR.value = g.pom ?? 1.6; FOV_ADD = L.fov || 0; PROP_K = g.props; SHADOW_HZ = g.shHz;
  const fns = 0.42 + Math.min(1.6, POM_STR.value) * 0.34;
  FLOOR_MATS.ground.normalScale.set(fns, fns); FLOOR_MATS.upper.normalScale.set(fns, fns);
}
const perf = { frames: 0, t: 0, fps: 60, lowFor: 0, highFor: 0, ups: 0, dyn: 1, dynLow: 0, dynHigh: 0, cpu: 0, cpuMs: 0 };
/* 🖥️ the graphics chip the browser actually renders with (a laptop/PC with two GPUs can hand Chrome the weak built-in one, and with
   hardware acceleration off it's a software renderer) */
const GPU_NAME = (() => { try { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String((x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '?').replace(/^ANGLE \((.*)\)$/, '$1').replace(/\s*,?\s*(Direct3D|D3D|vs_\d)\S*.*$/i, '').replace(/^(NVIDIA|AMD|Intel), /, '').replace(/ \(0x[0-9a-f]+\)/gi, ''); } catch { return '?'; } })();
const GPU_WEAK = /swiftshader|llvmpipe|software|basic render|microsoft basic|intel\(r\) (u?hd|iris)|intel.*graphics|radeon\(tm\) graphics|amd radeon graphics|vega \d+ graphics/i.test(GPU_NAME);
/* 📱 Auto starts phones / tablets and weak chips on Medium (fewer pixels, hard 1024 shadows) instead of High, and never climbs past it */
const AUTO_Q = /swiftshader|llvmpipe|software|basic render/i.test(GPU_NAME) ? 0 : GPU_WEAK || matchMedia('(pointer: coarse)').matches ? 1 : 2;
if (SETTINGS.quality === 'auto') qualityLevel = AUTO_Q;
const graphics = createGraphics({
  renderer, composer, scene, camera, sun, grade: gradePass, settings: SETTINGS, perf, ao: gtaoPass, vm: vmPass,
  preset: presetGfx, max: GFX_MAX, auto: AUTO_Q, id: id => QUALITY_IDS[id], level: () => qualityLevel, current: gfx,
  apply: applyQuality, save: saveSettings, drawHands: () => vmDraw(null), gpu: GPU_NAME,
  world: () => S.connected && !S.map && !S.inMine && !S.inBsm && !S.inPkr, textures: () => DETAIL_SETS,
  mirrorFloor: () => {
    if (!S.towerChunk || S.free) return null;
    const foot = S.chunks.get(S.towerChunk)?.foot;
    return foot ? {x:foot.x0+12,z:foot.y0+12,y:S.f*G.TOWER.FH+.108} : null;
  },
  warm: () => warmQ ? warmQ.length + ' groups left' : 'Preparing', rewarm: () => { warmQ = null; warmAt = performance.now() + 250; }, refresh: () => { if (modalKind) renderModal(); }
});
function trackPerf(dt) {
  perf.frames++; perf.t += dt;
  if (perf.t >= 1) {
    const nF = perf.frames; perf.fps = perf.frames / perf.t; perf.frames = 0; perf.t = 0;
    const f = document.getElementById('fps'); if (f) { f.classList.toggle('hidden', !SETTINGS.fps); perf.cpuMs = perf.cpu / Math.max(1, nF); perf.cpu = 0; f.textContent = `${Math.round(perf.fps)} FPS · ${perf.cpuMs.toFixed(1)} ms CPU · ${SETTINGS.quality === 'custom' ? 'custom' : SETTINGS.quality === 'max' ? 'max' : QUALITY_NAMES[qualityLevel].toLowerCase()}${perf.dyn < 1 ? ` · ${Math.round(perf.dyn * 100)}% res` : ''}`; }
    if (graphics.editing || modalKind || document.hidden) return;
    const goal = graphics.goal, r = graphics.adaptive(goal);
    if (GFX_NOW.dyn && S.connected && !document.hidden) {   /* ⚡ dynamic resolution: drop 10% after 2 slow seconds, climb back after 6 smooth ones */
      perf.dynLow = r < 0.85 ? perf.dynLow + 1 : 0; perf.dynHigh = r > 0.96 ? perf.dynHigh + 1 : 0;
      if (perf.dynLow >= 2 && perf.dyn > graphics.floor) { perf.dyn = Math.max(graphics.floor, perf.dyn - 0.05); perf.dynLow = 0; applyDyn(); }
      else if (perf.dynHigh >= 6 && perf.dyn < graphics.ceiling) { perf.dyn = Math.min(graphics.ceiling, perf.dyn + 0.05); perf.dynHigh = 0; applyDyn(); }
    }
    if (SETTINGS.quality === 'auto' && S.connected && (!GFX_NOW.dyn || perf.dyn <= graphics.floor)) {   /* the preset only steps down once the resolution has nothing left to give */
      perf.lowFor = r < 0.7 ? perf.lowFor + 1 : 0;
      if (perf.lowFor >= 3 && qualityLevel > 0) { applyQuality(qualityLevel - 1); perf.lowFor = 0; perf.highFor = 0; }
      // a short hitch (loading a big area) shouldn't leave you on low graphics forever: try one step back up after
      // 20 smooth seconds, at most twice per session so it can't keep flip-flopping
      perf.highFor = r > 0.96 ? perf.highFor + 1 : 0;
      if (perf.highFor >= 20 && qualityLevel < AUTO_Q && perf.ups < 2 && !document.hidden) { perf.ups++; perf.highFor = 0; applyQuality(qualityLevel + 1); }
    }
  }
}

// ---------- sound: effects + ambience (public/sfx.js, synthesised) and music (public/music.js, CC0 loop files) ----------
let actx = null;
function audio() { if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } } if (actx.state === 'suspended') actx.resume(); return actx; }
addEventListener('pointerdown', () => audio(), { once: true });
// 🎵 Background music: CC0 loops (public/music.js, public/music/), a playlist per place: day / night in the world, the mine, the Basement,
// and up on the Sky Climb
const music = createMusic({ ctx: () => actx, volume: () => SETTINGS.music, mood: () => (S.inPkr ? 'climb' : S.inBsm ? 'basement' : S.inMine ? 'mine' : pkNear() && (S.pkz || 0) > 1.5 ? 'climb' : (S.night || 0) > 0.55 ? 'night' : 'day') });
music.start();
// Effects and ambience: layered synthesis, reverb that follows where you are, sounds placed in the world, footsteps.
// Big stingers (level up, achievements, medals…) briefly duck the music.
const audioFx = createSfx({ ctx: (create) => (create ? audio() : actx), volume: () => SETTINGS.volume, ambience: () => SETTINGS.amb, onBig: (secs) => music.duck(secs), grid: () => music.grid() });
const sfx = (n, o) => audioFx.play(n, o);
// what's under your feet, for footsteps
function surfaceHere() {
  if (S.inMine) return 'stone'; if (S.f > 0 || S.towerChunk) return 'metal';
  const c = chunkAtTile(Math.floor(S.x), Math.floor(S.y)); return c && (c.owner || G.isHubChunk(c.cx, c.cy)) ? 'concrete' : 'grass';
}
const stepper = { d: 0, n: 0, s: 2.4 };
/* ⚡ frame-rate independent smoothing: x += (target - x) * damp(k, dt) feels the same at 30, 60 or 240 FPS */
function damp(k, dt) { return 1 - Math.exp(-k * dt); }
function footsteps(moved, sprint) { stepper.d += moved; const stride = sprint ? 3.1 : 2.4; stepper.s = stride; /* walking is brisk (9 m/s): long strides keep steps at 3-4 a second */ if (stepper.d >= stride) { stepper.d -= stride; if (stepper.d > stride) stepper.d = 0; stepper.n++; audioFx.step(surfaceHere(), sprint); } }
// ambience: what's around you (checked a few times a second)
const ambState = { where: 'outdoor', night: 0, busy: 0, belt: 0, next: 0 };
function tickAudio(now) {
  if (!S.inMine) audioFx.listener(S.x, S.y, S.cam.yaw);   // every frame, so placed sounds track you as you walk
  if (now < ambState.next) return; ambState.next = now + 250;
  ambState.where = S.inMine ? 'mine' : (S.towerChunk || S.inPads || (typeof padsMode === 'function' && padsMode().isOpen())) ? 'tower' : 'outdoor'; ambState.night = S.night || 0;
  if (ambState.where === 'tower') {
    const ps = typeof padsMode === 'function' ? padsMode().state() : null;
    if (ps && (ps.inPads || ps.embedded) && ps.themeId) {
      ambState.themeId = ps.themeId;
      ambState.completion = ps.completion || 0;
      ambState.busy = Math.min(1, (ps.completion || 0) * 1.15);
    } else {
      ambState.themeId = null; ambState.completion = 0;
      const c = S.chunks.get(S.towerChunk), n = c && c.machines ? c.machines.filter((m) => m.k === 'dropper' && (m.f || 0) === S.f).length : 0;
      ambState.busy = Math.min(1, n / 10);
    }
  } else { ambState.busy = 0; ambState.themeId = null; ambState.completion = 0; }
  audioFx.tick(ambState);
}

// ---------- textures / materials / geometry ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAX_ANISO; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
const TEX = {
  belt: canvasTex(128,128,g=>driveTread(g,'#ffbf42',0)),
  awning: canvasTex(64, 64, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fff4e0' : '#e63946'; g.fillRect(i * 8, 0, 8, h); } }),
  rock: canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#2a2530'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }),
};
// Tower floors: high-res 512x512 sculpted industrial stone/metal floor slabs with beveled edges, micro-grain & corner rivets
const FLOOR_TEX = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#8b857b'; g.fillRect(0, 0, w, h);
  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    const ox = tx * 256, oy = ty * 256, v = 198 + ((tx + ty) % 2 ? 9 : -7);
    const gr = g.createLinearGradient(ox, oy, ox + 256, oy + 256);
    gr.addColorStop(0, `rgb(${v + 12},${v + 9},${v + 5})`);
    gr.addColorStop(1, `rgb(${v - 8},${v - 10},${v - 13})`);
    g.fillStyle = gr; g.fillRect(ox + 6, oy + 6, 244, 244);
    g.strokeStyle = 'rgba(255,250,240,.28)'; g.lineWidth = 3; g.strokeRect(ox + 9, oy + 9, 238, 238);
    g.strokeStyle = 'rgba(20,18,15,.30)'; g.lineWidth = 3; g.strokeRect(ox + 13, oy + 13, 230, 230);
    for (let i = 0; i < 650; i++) {
      const a = 0.03 + Math.random() * 0.06, dk = Math.random() < 0.55;
      g.fillStyle = dk ? `rgba(18,16,14,${a})` : `rgba(255,252,245,${a * 0.8})`;
      const s = 1 + Math.random() * 4;
      g.fillRect(ox + 12 + Math.random() * 232, oy + 12 + Math.random() * 232, s, s);
    }
    for (const [rx, ry] of [[24, 24], [232, 24], [24, 232], [232, 232]]) {
      g.fillStyle = 'rgba(25,22,20,.38)'; g.beginPath(); g.arc(ox + rx, oy + ry, 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,250,240,.35)'; g.beginPath(); g.arc(ox + rx - 1, oy + ry - 1, 2.5, 0, Math.PI * 2); g.fill();
    }
  }
  g.strokeStyle = 'rgba(18,16,14,.62)'; g.lineWidth = 8;
  g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(256, 0); g.lineTo(256, h); g.moveTo(0, 256); g.lineTo(w, 256); g.stroke();
});
FLOOR_TEX.repeat.set(12, 12);
// Normal maps, painted on canvases at start-up: fine grain + scuffs for every solid surface, deep beveled tile grooves for floors.
function normalTex(size, height, strength) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), img = g.createImageData(size, size), D = img.data, h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = height(x, y);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), o = (y * size + x) * 4;
    D[o] = (-dx / l * 0.5 + 0.5) * 255; D[o + 1] = (-dy / l * 0.5 + 0.5) * 255; D[o + 2] = (1 / l * 0.5 + 0.5) * 255; D[o + 3] = 255;
  }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAX_ANISO; t.userData.keep = true; return t;
}
const _nh = (x, y, s) => G.hash2(Math.floor(x / s), Math.floor(y / s), 13);
const DETAIL_NORMAL = normalTex(256, (x, y) => (_nh(x, y, 1) * 0.35 + _nh(x, y, 4) * 0.4 + _nh(x, y, 16) * 0.25) + (G.hash2(x, y, 5) > 0.997 ? 3 : 0), 2.4);
const FLOOR_NORMAL = normalTex(512, (x, y) => {
  const lx = x % 256, ly = y % 256, gx = Math.min(lx, 255 - lx), gy = Math.min(ly, 255 - ly), edge = Math.min(gx, gy);
  const groove = edge < 4 ? -2.4 : edge < 11 ? -2.4 * (1 - (edge - 4) / 7) : edge < 15 ? 0.25 : 0;
  let rivet = 0;
  for (const [rx, ry] of [[24, 24], [232, 24], [24, 232], [232, 232]]) {
    const d = Math.hypot(lx - rx, ly - ry);
    if (d < 5.5) rivet = 0.7 * (1 - d / 5.5);
  }
  // Very subtle large-scale tile glaze undulation (keeps specular reflections crisp and accurate, not noisy)
  const glaze = (_nh(x, y, 32) - 0.5) * 0.06 + (_nh(x, y, 16) - 0.5) * 0.03;
  return groove + rivet + glaze;
}, 2.6);
// Physically accurate roughness map: polished glazed tile faces (0.14-0.24) vs satin bevels (0.38) vs matte grout (0.94)
const FLOOR_ROUGH = (() => {
  const size = 512, c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), D = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const lx = x % 256, ly = y % 256, gx = Math.min(lx, 255 - lx), gy = Math.min(ly, 255 - ly), edge = Math.min(gx, gy);
    let r = edge < 5 ? 0.95 : edge < 12 ? 0.42 + 0.53 * (1 - (edge - 5) / 7) : 0.17 + _nh(x, y, 24) * 0.08 + _nh(x, y, 8) * 0.04;
    for (const [rx, ry] of [[24, 24], [232, 24], [24, 232], [232, 232]]) {
      if (Math.hypot(lx - rx, ly - ry) < 5.5) r = 0.30;
    }
    const v = Math.round(Math.max(0, Math.min(1, r)) * 255), o = (y * size + x) * 4;
    D[o] = D[o + 1] = D[o + 2] = v; D[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 12); t.anisotropy = MAX_ANISO; t.userData.keep = true; return t;
})();
FLOOR_NORMAL.repeat.set(12, 12);
const DECK_PAINT = canvasTex(1024, 1024, (g,w,h) => workshopDeck(g,w,h,G.LINES));
DECK_PAINT.wrapS = DECK_PAINT.wrapT = THREE.ClampToEdgeWrapping;
DECK_PAINT.userData.keep = true;
const DECK_REFLECT = { value: 1 };
function makeFloorMat(col) {
  const m = new THREE.MeshPhysicalMaterial({
    map: FLOOR_TEX, normalMap: FLOOR_NORMAL, normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: FLOOR_ROUGH, roughness: 1.35, metalness: 0.26,
    clearcoat: 0.32, clearcoatRoughness: 0.85, clearcoatRoughnessMap: FLOOR_ROUGH,
    ior: 1.46, envMapIntensity: 0.78, color: col,
  });
  m.userData.noSurf = true;
  // Project the actual ceiling mask onto the brushed deck. No extra scene render on mobile.
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uDeck:{value:DECK_PAINT}, uStrip:{value:CEIL_GLOW}, uStripPower:DECK_REFLECT });
    const vary = 'varying vec3 vFWP; varying vec2 vDeck;\n';
    sh.vertexShader = vary + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vDeck = position.xz / 24.0 + .5;
      #ifdef USE_INSTANCING
        vFWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      #else
        vFWP = (modelMatrix * vec4(transformed, 1.)).xyz;
      #endif`);
    sh.fragmentShader = vary + 'uniform sampler2D uDeck, uStrip; uniform float uStripPower;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 enamel = texture2D(uDeck, vec2(vDeck.x,1.-vDeck.y)).rgb;
        diffuseColor.rgb *= enamel;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance *= enamel;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 nDeck = normalize((vec4(normal,0.) * viewMatrix).xyz);
        vec3 viewDeck = normalize(cameraPosition-vFWP);
        vec3 ray = reflect(-viewDeck,nDeck);
        vec2 hit = vDeck + ray.xz * (2.975 / (24. * max(.09,ray.y)));
        vec2 edge = abs(hit-.5);
        float inside = 1.-smoothstep(.46,.5,max(edge.x,edge.y));
        float gloss = pow(1.-clamp(roughnessFactor,0.,1.),2.);
        float rim = pow(1.-clamp(dot(nDeck,viewDeck),0.,1.),3.);
        vec3 lightStrip = texture2D(uStrip,hit*6.,1.9+roughnessFactor*3.).rgb;
        reflectedLight.indirectSpecular += lightStrip * (.17+.8*rim) * gloss * inside *
          smoothstep(.07,.22,ray.y) * smoothstep(.7,1.,nDeck.y) * uStripPower;`);
  };
  m.customProgramCacheKey = () => 'workshop-deck-v2';
  return m;
}
const FLOOR_MATS = {
  ground: makeFloorMat(0xe9edf2),
  upper: makeFloorMat(0xdce4ec),
};
const CEIL_TEX = canvasTex(256,256,workshopCeiling);
const CEIL_GLOW = canvasTex(256,256,(g,w,h)=>workshopCeiling(g,w,h,true));
for (const t of [CEIL_TEX,CEIL_GLOW]) { t.repeat.set(6,6); t.userData.keep = true; }
const CEIL_MAT = decal(new THREE.MeshStandardMaterial({ map: CEIL_TEX, emissive: 0xfff9ef, emissiveMap: CEIL_GLOW, emissiveIntensity: 1.85, roughness: .52, metalness: .24 }));
const CEIL_GEO = (() => { const g = new THREE.PlaneGeometry(24, 24); g.rotateX(Math.PI / 2); return g; })();   /* faces down */
const TOWER_GEO_RAW = {
  slab: new THREE.BoxGeometry(24 + 0.4, 0.2, 24 + 0.4), wallX: new THREE.BoxGeometry(24, 3.2 - 0.2, 0.12), wallZ: new THREE.BoxGeometry(0.12, 3.2 - 0.2, 24), post: new THREE.BoxGeometry(0.3, 3.2, 0.3),
  bandX: new THREE.BoxGeometry(24 + 0.5, 0.12, 0.16), bandZ: new THREE.BoxGeometry(0.16, 0.12, 24 - 0.2), pad: new THREE.BoxGeometry(2, 0.06, 2),
};
const MEDAL_GEO = new THREE.OctahedronGeometry(0.7, 0), MEDAL_MAT = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.7, 1.7) });   // >1 so bloom makes them glow   // Floor Medal gems on the tower walls (instance colour = medal)
const TOWER_GEO = Object.fromEntries(Object.entries(TOWER_GEO_RAW).map(([k, g]) => [k, k.startsWith('wall') ? g : bevelled(g)]));   // glass walls stay plain
const TOWER_MATS = {
  glass: fresnelMat(new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, depthWrite: false }), 0.35),
  glassTint: fresnelMat(new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, roughness: 0.05, metalness: 0.2, depthWrite: false }), 0.35),   /* towers wearing a 🪟 glass piece: the tint has to read from outside */
  glass0: fresnelMat(new THREE.MeshStandardMaterial({ color: 0xa5d8ff, transparent: true, opacity: 0.14, roughness: 0.05, metalness: 0.3, depthWrite: false }), 0.35),
  frame: detailMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.7 })),
  band: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  pad: new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 1.4, roughness: 0.4 }),
  lines: new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.08 }),
};
// Shared GPU resources are flagged `keep` so disposeTree() (used when a chunk or button set is rebuilt) frees only
// the per-object geometry/materials/textures and never the shared ones.
const keep = (o) => { o.userData.keep = true; return o; };
// ===== B20: Floor mastery evolution (Bronze -> Diamond trim glow & holographic pedestal) =====
const MASTERY_GEO = {
  trimX: keep(new THREE.BoxGeometry(23.2, 0.08, 0.08)),
  trimZ: keep(new THREE.BoxGeometry(0.08, 0.08, 23.2)),
  pedBase: keep(new THREE.CylinderGeometry(0.42, 0.56, 0.68, 16)),
  pedGem: keep(new THREE.OctahedronGeometry(0.28, 0)),
  pedHalo: keep(new THREE.TorusGeometry(0.46, 0.035, 8, 28).rotateX(Math.PI / 2)),
};
const MASTERY_MATS = {
  trim: keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.4, 1.4) })),
  pedBase: keep(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 })),
  pedGem: keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.8, 1.8), transparent: true, opacity: 0.9 })),
  pedHalo: keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.6), transparent: true, opacity: 0.78 })),
};
// Z-FIGHTING RULE: never put two surfaces that face the same way in the same place. Anything flat laid ON another surface
// (paving, mats, rings, outlines, borders) must sit >= 2 cm above it AND use decal() on its material, which pulls it towards
// the camera in the depth buffer. `npm run check` runs window.__ct.zAudit() and fails on coplanar overlapping surfaces.
function decal(mat, strength = 1) { mat.polygonOffset = true; mat.polygonOffsetFactor = -1 * strength; mat.polygonOffsetUnits = -4 * strength; mat.userData.decal = true; return mat; }
function disposeTree(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry && !o.isSprite && !o.geometry.userData.keep) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) { if (m.userData.keep) continue; if (m.map && !m.map.userData.keep) m.map.dispose(); m.dispose(); }
  });
}
const matCache = new Map();
// Upload only the instances in use, and nothing while a pool stays empty. Re-sending whole 3000-6000 instance buffers every
// frame (ore pools, particles) was the biggest CPU cost in the profile (bufferSubData ~59%).
function flushInst(mesh, n) {
  const was = mesh._fl || 0; mesh.count = n; mesh._fl = n; mesh.visible = n > 0; if (!n && !was) return;   /* an empty instanced mesh still costs a full draw call */
  const k = Math.max(n, 1), m = mesh.instanceMatrix, c = mesh.instanceColor;
  m.clearUpdateRanges(); m.addUpdateRange(0, k * 16); m.needsUpdate = true;
  if (c) { c.clearUpdateRanges(); c.addUpdateRange(0, k * 3); c.needsUpdate = true; }
}
// Surface detail: a soft world-space wear pattern varies colour and shine on every solid (non-glowing, opaque) material,
// so big flat surfaces and machine bodies don't look like flat plastic. One shared shader program ('detail').
const GLSL_VNOISE = 'float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z); }\n';
function detailMat(m) {
  if (!m.normalMap) { m.normalMap = DETAIL_NORMAL; m.normalScale.set(0.18, 0.18); }
  m.onBeforeCompile = (sh) => {
    /* 📷 surface texture + POM relief (skipped when texDetail adds its own set): chosen by how metallic the material is */
    const surf = !m.userData.noSurf, met = m.metalness >= 0.45, SD = DETAIL_SETS[met ? 'metal' : 'plaster'], sc = met ? 1 / 2.2 : 1 / 2.4, sBump = met ? 0.55 : 0.42, sColK = met ? 0.75 : 0.6;
    if (surf) Object.assign(sh.uniforms, { uSMap: SD.map, uSNor: SD.nor, uSStr: DETAIL_STR, uSPom: POM_STR });
    const sHead = surf ? 'uniform sampler2D uSMap;\nuniform sampler2D uSNor;\nuniform float uSStr;\nuniform float uSPom;\nfloat sPomH = 0.5;\n' : '';
    const sCol = surf ? `
        vec3 sWN = (vec4(normalize(vNormal), 0.) * viewMatrix).xyz, sAb = abs(sWN);
        int sAx = sAb.y > 0.6 ? 1 : (sAb.x > sAb.z ? 0 : 2);
        vec3 sU, sV, sN;
        if (sAx == 1) { sU = vec3(1., 0., 0.); sV = vec3(0., 0., 1.); sN = vec3(0., sign(sWN.y), 0.); }
        else if (sAx == 0) { sU = vec3(0., 0., 1.); sV = vec3(0., 1., 0.); sN = vec3(sign(sWN.x), 0., 0.); }
        else { sU = vec3(1., 0., 0.); sV = vec3(0., 1., 0.); sN = vec3(0., 0., sign(sWN.z)); }
        vec2 sP = (sAx == 1 ? vWP.xz : (sAx == 0 ? vWP.zy : vWP.xy)) * ${sc.toFixed(4)};
        float sFade = uSStr * (1. - smoothstep(14., 75., distance(vWP, cameraPosition)));
        float sBias = mix(1.35, 0.0, clamp(uSPom * 2.0, 0., 1.));
        if (sFade > 0.01 && uSPom > 0.02) {
          vec3 sVD = normalize(cameraPosition - vWP);
          vec2 sStep = vec2(dot(sVD, sU), dot(sVD, sV)) / max(abs(dot(sVD, sN)), 0.32) * (0.024 * uSPom * sFade) * 0.25;
          float sCur = 1.0, sH = 0.5;
          for (int i = 0; i < 4; i++) {
            sH = clamp(dot(texture2D(uSMap, sP, sBias).rgb, vec3(0.2126, 0.7152, 0.0722)) / ${(SD.avg * 1.65).toFixed(3)}, 0., 1.);
            if (sCur <= sH) break;
            sP -= sStep; sCur -= 0.25;
          }
          sPomH = sH;
        }
        float sLum = dot(texture2D(uSMap, sP, sBias).rgb, vec3(0.2126, 0.7152, 0.0722)) / ${SD.avg.toFixed(3)};
        diffuseColor.rgb *= mix(1., clamp(sLum, 0.65, 1.42), ${(SD.col * sColK).toFixed(2)} * sFade);
        diffuseColor.rgb *= mix(1., 0.78 + 0.28 * sPomH, clamp(uSPom * 0.5, 0., 1.) * sFade);` : '';
    const sNor = surf ? `
        if (sFade > 0.01 && uSPom > 0.01) {
          vec3 tn = texture2D(uSNor, sP).xyz * 2. - 1.;
          float sb = ${sBump.toFixed(2)} * (0.65 + 1.15 * uSPom);
          vec3 dn2 = normalize(sU * tn.x * sb + sV * tn.y * sb + sN * max(0.2, tn.z));
          normal = normalize(normal + ((viewMatrix * vec4(dn2, 0.)).xyz - (viewMatrix * vec4(sN, 0.)).xyz) * sFade);
        }` : '';
    sh.vertexShader = 'varying vec3 vWP;\nattribute float aBevel;\nvarying vec2 vBUv;\nvarying float vBev;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vBUv = uv; vBev = aBevel;
      #ifdef USE_INSTANCING
        vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      #else
        vWP = (modelMatrix * vec4(transformed, 1.)).xyz;
      #endif`);
    sh.fragmentShader = 'varying vec3 vWP;\nvarying vec2 vBUv;\nvarying float vBev;\n' + sHead + GLSL_HASH + GLSL_VNOISE + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + sNor)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dn = vnoise(vWP * 2.7) * 0.55 + vnoise(vWP * 9.0) * 0.3 + vnoise(vWP * 31.0) * 0.15;
        diffuseColor.rgb *= ${surf ? '0.92 + dn * 0.16' : '0.88 + dn * 0.24'};${sCol}
        if (vBev > 0.5) {   // bevel: a thin bright edge and a soft darker band just inside it, on every box face
          vec2 fw = max(fwidth(vBUv), vec2(1e-5)), dd = min(vBUv, 1. - vBUv) / fw; float e = min(dd.x, dd.y), far = smoothstep(0.06, 0.18, max(fw.x, fw.y));
          float hl = (1. - smoothstep(0.6, 2.2, e)) * (1. - far), band = (1. - smoothstep(2.2, 7.0, e)) * (1. - far);
          diffuseColor.rgb = diffuseColor.rgb * (1. - 0.22 * band) + 0.18 * hl;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (dn - 0.5) * 0.28${surf ? ' + (0.5 - sPomH) * 0.24 * clamp(uSPom * 0.5, 0., 1.)' : ''}, 0.04, 1.0);`);
  };
  m.customProgramCacheKey = () => (m.userData.noSurf ? 'detail0-pom' : 'detail-pom-' + (m.metalness >= 0.45 ? 'm' : 'p'));
  return m;
}
// ---------- real surface textures (CC0, public/tex): luminance detail + normal maps, sampled in world space ----------
// The painted textures keep the game's colours; these add photographic grain, scuffs and seams up close, fading out with
// distance so the tiling never shows. Only surfaces facing up get the normal map (floors, ground, paving).
const texLoader = new THREE.TextureLoader();
function fileTex(url, srgb) { const t = texLoader.load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAX_ANISO; t.userData.keep = true; return t; }
/* rgb: the texture's average colour in linear space (from scripts in the 2026-12-10 NOTES entry); avg = its luminance.
   hue: how much of the texture's own colour variation shows (0 = brightness only, for painted metal / plaster) */
/* Material detail stays legible without parallax on handheld devices. */
const DETAIL_SETS = {
  grass:    { map: { value: fileTex('tex/grass_diff.jpg', true) }, nor: { value: fileTex('tex/grass_nor.jpg') }, rgb: [0.0793, 0.0484, 0.008], scale: 1 / 5, col: 1, bump: 0.8, hue: 0.8 },
  concrete: { map: { value: fileTex('tex/concrete_diff.jpg', true) }, nor: { value: fileTex('tex/concrete_nor.jpg') }, rgb: [0.1903, 0.1592, 0.1059], scale: 1 / 3, col: 1, bump: 0.9, hue: 0.6 },
  metal:    { map: { value: fileTex('tex/metal_diff.jpg', true) }, nor: { value: fileTex('tex/metal_nor.jpg') }, rgb: [0.0231, 0.0503, 0.0744], scale: 1 / 4, col: 0.5, bump: 0.8, hue: 0 },
  rock:     { map: { value: fileTex('tex/rock_diff.jpg', true) }, nor: { value: fileTex('tex/rock_nor.jpg') }, rgb: [0.2291, 0.1449, 0.0828], scale: 1 / 4, col: 1, bump: 1, hue: 0.8 },
  wood:     { map: { value: fileTex('tex/wood_diff.jpg', true) }, nor: { value: fileTex('tex/wood_nor.jpg') }, rgb: [0.1905, 0.1005, 0.0416], scale: 1 / 2, col: 0.9, bump: 0.8, hue: 0.7 },
  asphalt:  { map: { value: fileTex('tex/asphalt_diff.jpg', true) }, nor: { value: fileTex('tex/asphalt_nor.jpg') }, rgb: [0.0999, 0.0829, 0.063], scale: 1 / 4, col: 1, bump: 0.8, hue: 0.5 },
  plaster:  { map: { value: fileTex('tex/plaster_diff.jpg', true) }, nor: { value: fileTex('tex/plaster_nor.jpg') }, rgb: [0.435, 0.3975, 0.3362], scale: 1 / 3, col: 0.9, bump: 0.6, hue: 0 },
  fabric:   { map: { value: fileTex('tex/fabric_diff.jpg', true) }, nor: { value: fileTex('tex/fabric_nor.jpg') }, rgb: [0.0357, 0.0292, 0.0187], scale: 1 / 1.5, col: 0.7, bump: 0.9, hue: 0.3 },
  bark:     { map: { value: fileTex('tex/bark_diff.jpg', true) }, nor: { value: fileTex('tex/bark_nor.jpg') }, rgb: [0.1193, 0.0974, 0.0573], scale: 1 / 1.2, col: 0.9, bump: 1, hue: 0.8 },
  soil:     { map: { value: fileTex('tex/soil_diff.jpg', true) }, nor: { value: fileTex('tex/soil_nor.jpg') }, rgb: [0.125, 0.0866, 0.0487], scale: 1 / 2, col: 1, bump: 1, hue: 0.8 },
  panels:   { map: { value: fileTex('tex/panels_diff.jpg', true) }, nor: { value: fileTex('tex/panels_nor.jpg') }, rgb: [0.629, 0.4984, 0.3553], scale: 1 / 3, col: 0.9, bump: 0.9, hue: 0.5 },
  steel:    { map: { value: fileTex('tex/steel_diff.jpg', true) }, nor: { value: fileTex('tex/steel_nor.jpg') }, rgb: [0.0483, 0.0336, 0.0124], scale: 1 / 1.5, col: 0.6, bump: 1, hue: 0.3 },
};
for (const D of Object.values(DETAIL_SETS)) D.avg = 0.2126 * D.rgb[0] + 0.7152 * D.rgb[1] + 0.0722 * D.rgb[2];
/* ☀️ near-surface brightness. The old shader divided by averages that were 2-4x too high, so these six sets drew at 30-70% of
   their colour up close, and the world's colours and lights were tuned around that. With correct averages the ground came
   out 2-3x brighter ("glowing" at noon), so each set keeps its old near brightness here (fades to 1 with the detail). */
Object.assign(DETAIL_SETS.grass, { gain: 0.47 }); Object.assign(DETAIL_SETS.concrete, { gain: 0.3 }); Object.assign(DETAIL_SETS.metal, { gain: 0.71 });
Object.assign(DETAIL_SETS.rock, { gain: 0.38 }); Object.assign(DETAIL_SETS.wood, { gain: 0.51 }); Object.assign(DETAIL_SETS.asphalt, { gain: 0.47 });
for (const D of Object.values(DETAIL_SETS)) D.gain = D.gain ?? 1;
/* o.tri: also on walls and slopes (each face samples the texture along its own plane: triplanar by dominant axis).
   o.road: 1 = a north-south street runs through this chunk, 2 = east-west, 3 = both: the street gets asphalt, the
   sidewalks concrete (same bands as G.roadAt: road 10..22, walk 8..24 tiles inside the 32-tile chunk). */
function texDetail(m, setName, o = {}) {
  const D = DETAIL_SETS[setName], A = DETAIL_SETS.asphalt, C = DETAIL_SETS.concrete, road = o.road | 0, tri = !!o.tri;
  m.userData.noSurf = true;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey() : '';
  const f4 = (v) => v.toFixed(4);
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    Object.assign(sh.uniforms, { uDMap: D.map, uDNor: D.nor, uDStr: DETAIL_STR, uDPom: POM_STR });
    if (road) Object.assign(sh.uniforms, { uAMap: A.map, uANor: A.nor, uCMap: C.map, uCNor: C.nor });
    sh.vertexShader = 'varying vec3 vDW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        vDW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      #else
        vDW = (modelMatrix * vec4(transformed, 1.)).xyz;
      #endif`);
    const head = 'varying vec3 vDW;\nuniform sampler2D uDMap;\nuniform sampler2D uDNor;\nuniform float uDStr;\nuniform float uDPom;\nfloat dPomH = 0.5;\n' + (road ? 'uniform sampler2D uAMap;\nuniform sampler2D uANor;\nuniform sampler2D uCMap;\nuniform sampler2D uCNor;\n' : '');
    const plane = tri ? `vec3 dWN = (vec4(normalize(vNormal), 0.) * viewMatrix).xyz, dAb = abs(dWN);
        int dAx = dAb.y > 0.6 ? 1 : (dAb.x > dAb.z ? 0 : 2);
        vec2 dP = dAx == 1 ? vDW.xz : (dAx == 0 ? vDW.zy : vDW.xy);` : 'vec3 dWN = vec3(0., 1., 0.); int dAx = 1; vec2 dP = vDW.xz;';
    const bands = road ? `vec2 dLc = mod(vDW.xz, 32.);
        float dRd = 0.;
        ${road & 1 ? 'dRd = max(dRd, (dLc.x >= 10. && dLc.x < 22.) ? 2. : (dLc.x >= 8. && dLc.x < 24.) ? 1. : 0.);' : ''}
        ${road & 2 ? 'dRd = max(dRd, (dLc.y >= 10. && dLc.y < 22.) ? 2. : (dLc.y >= 8. && dLc.y < 24.) ? 1. : 0.);' : ''}` : 'float dRd = 0.;';
    const pick = (map, Dset, uv) => `texture2D(${map}, ${uv} * ${f4(Dset.scale)}, dBias)`;
    const pickT = (map, Dset, uv) => `(${pick(map, Dset, uv)}.rgb * mix(1., clamp(dot(texture2D(${map}, ${uv} * ${f4(Dset.scale * 0.17)} + vec2(.37, .71), dBias * 0.5).rgb, vec3(0.2126, 0.7152, 0.0722)) / ${Dset.avg.toFixed(4)}, 0.6, 1.5), 0.35))`;
    const v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(', ')})`;
    sh.fragmentShader = head + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dDist = distance(vDW, cameraPosition);
        float dFade = uDStr * (1. - smoothstep(45., 220., dDist));
        float dPomFade = clamp(uDPom, 0., 2.5) * (1. - smoothstep(22., 95., dDist));${o.brownOnly ? `
        dFade *= smoothstep(0.0, 0.04, diffuseColor.r - diffuseColor.g);` : ''}
        float dBias = mix(1.6, 0.0, clamp(uDPom * 2.5, 0., 1.));
        ${plane}
        ${bands}
        /* Steep Parallax Occlusion Mapping (8 steps) in world-space tangent frame */
        vec3 dU, dV, dN;
        if (dAx == 1) { dU = vec3(1., 0., 0.); dV = vec3(0., 0., 1.); dN = vec3(0., sign(dWN.y + 1e-4), 0.); }
        else if (dAx == 0) { dU = vec3(0., 0., 1.); dV = vec3(0., 1., 0.); dN = vec3(sign(dWN.x + 1e-4), 0., 0.); }
        else { dU = vec3(1., 0., 0.); dV = vec3(0., 1., 0.); dN = vec3(0., 0., sign(dWN.z + 1e-4)); }
        if (dPomFade > 0.02 && dFade > 0.01) {
          vec3 dVD = normalize(cameraPosition - vDW);
          float dBumpK = dRd > 1.5 ? ${A.bump.toFixed(2)} : (dRd > 0.5 ? ${C.bump.toFixed(2)} : ${D.bump.toFixed(2)});
          vec2 dRay = vec2(dot(dVD, dU), dot(dVD, dV)) / max(abs(dot(dVD, dN)), 0.34) * (0.048 * dPomFade * dBumpK) * 0.125;
          float dCur = 1.0, dH = 0.5;
          for (int i = 0; i < 8; i++) {
            if (dRd > 1.5) dH = clamp(dot(${road ? pick('uAMap', A, 'dP') + '.rgb' : 'vec3(0.5)'}, vec3(0.2126, 0.7152, 0.0722)) / ${(A.avg * 1.65).toFixed(4)}, 0., 1.);
            else if (dRd > 0.5) dH = clamp(dot(${road ? pick('uCMap', C, 'dP') + '.rgb' : 'vec3(0.5)'}, vec3(0.2126, 0.7152, 0.0722)) / ${(C.avg * 1.65).toFixed(4)}, 0., 1.);
            else dH = clamp(dot(${pick('uDMap', D, 'dP')}.rgb, vec3(0.2126, 0.7152, 0.0722)) / ${(D.avg * 1.65).toFixed(4)}, 0., 1.);
            if (dCur <= dH) break;
            dP -= dRay; dCur -= 0.125;
          }
          dPomH = dH;
        }
        vec3 dTex, dRgb; float dAvg, dCol, dHue, dGain;
        if (dRd > 1.5) { dTex = ${road ? pickT('uAMap', A, 'dP') : 'vec3(0.)'}; dRgb = ${v3(A.rgb)}; dAvg = ${A.avg.toFixed(4)}; dCol = ${A.col.toFixed(2)}; dHue = ${A.hue.toFixed(2)}; dGain = ${A.gain.toFixed(2)}; }
        else if (dRd > 0.5) { dTex = ${road ? pickT('uCMap', C, 'dP') : 'vec3(0.)'}; dRgb = ${v3(C.rgb)}; dAvg = ${C.avg.toFixed(4)}; dCol = ${C.col.toFixed(2)}; dHue = ${C.hue.toFixed(2)}; dGain = ${C.gain.toFixed(2)}; }
        else { dTex = ${pickT('uDMap', D, 'dP')}; dRgb = ${v3(D.rgb)}; dAvg = ${D.avg.toFixed(4)}; dCol = ${D.col.toFixed(2)}; dHue = ${D.hue.toFixed(2)}; dGain = ${D.gain.toFixed(2)}; }
        float dLum = clamp(dot(dTex, vec3(0.2126, 0.7152, 0.0722)) / dAvg, 0.28, 2.1);
        vec3 dRel = (dTex + 0.03) / (dRgb + 0.03); dRel /= max(dot(dRel, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
        float dHueK = mix(0.0, dHue * 0.85, clamp(uDPom * 1.5, 0., 1.));
        diffuseColor.rgb *= mix(vec3(1.), dLum * mix(vec3(1.), clamp(dRel, 0.5, 1.6), dHueK), dCol * dFade) * mix(1., dGain, dFade);
        diffuseColor.rgb *= mix(1., 0.68 + 0.38 * dPomH, clamp(dPomFade * 0.55, 0., 1.));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (0.5 - dPomH) * 0.34 * clamp(uDPom * 0.6, 0., 1.), 0.06, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 wN = (vec4(normal, 0.) * viewMatrix).xyz;
          bool dOn = dAx == 1 ? wN.y > 0.75 : ${tri ? 'true' : 'false'};
          if (dOn && dFade > 0.01 && uDPom > 0.01) {
            vec3 tn; float bump;
            if (dRd > 1.5) { tn = ${road ? pick('uANor', A, 'dP') + '.xyz' : 'vec3(.5,.5,1.)'}; bump = ${A.bump.toFixed(2)}; }
            else if (dRd > 0.5) { tn = ${road ? pick('uCNor', C, 'dP') + '.xyz' : 'vec3(.5,.5,1.)'}; bump = ${C.bump.toFixed(2)}; }
            else { tn = ${pick('uDNor', D, 'dP')}.xyz; bump = ${D.bump.toFixed(2)}; }
            tn = tn * 2. - 1.;
            float bStr = bump * (0.85 + 1.45 * uDPom);
            vec3 dn = normalize(dU * tn.x * bStr + dV * tn.y * bStr + dN * max(0.18, tn.z));
            normal = normalize(normal + ((viewMatrix * vec4(dn, 0.)).xyz - (viewMatrix * vec4(dN, 0.)).xyz) * dFade);
          }
        }`);
  };
  m.customProgramCacheKey = () => prevKey + '|tex-pom-' + setName + (tri ? '-tri' : '') + (road ? '-road' + road : '') + (o.brownOnly ? '-brown' : '');
  m.needsUpdate = true;
  return m;
}
for (const fm of [FLOOR_MATS.ground, FLOOR_MATS.upper]) { fm.emissive.set(0x9fb4d0); fm.emissiveMap = FLOOR_TEX; fm.emissiveIntensity = 0; }
function std(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (matCache.has(key)) return matCache.get(key);
  const m = keep(new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0.1, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1, transparent: !!o.opacity, opacity: o.opacity ?? 1, depthWrite: !o.opacity }));
  if (!o.emissive && !o.opacity && !o.plain) detailMat(m);   /* plain: no surface grain (people: it swims over moving skin) */
  matCache.set(key, m); return m;
}
const glow = (color, ei = 2.5) => std(color, { emissive: color, ei, rough: 0.4 });
const _decalCache = new Map();
const decalOf = (mat) => { let d = _decalCache.get(mat); if (!d) { d = keep(decal(mat.clone())); _decalCache.set(mat, d); } return d; };
const glowDecal = (c, i) => decalOf(glow(c, i));
const basicWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
const beltMat = new THREE.MeshStandardMaterial({ map: TEX.belt, roughness: 0.8 });
// One belt material per conveyor tier: the chevrons change colour and scroll faster as belts get upgraded
const BELT_MATS = G.BELT_TIERS.map((b, i) => {
  if (!i) return beltMat;
  const map = canvasTex(128,128,g=>driveTread(g,b.color,i));
  return new THREE.MeshStandardMaterial({ map, roughness:.58, metalness:.24, emissive:0xffffff, emissiveMap:map, emissiveIntensity:.34 });
});
const BELT_RAIL = G.BELT_TIERS.map((b, i) => std(i === 0 ? '#59606b' : b.color, { metal: 0.6, rough: 0.35, emissive: i === 0 ? '#000000' : b.color, ei: i === 0 ? 1 : 0.35 }));
// Every box in the game looks bevelled: the detail shader draws a thin highlight along each face edge (real rounded
// geometry cost 9x the triangles). Shared and cached, so never translate/rotate what box() returns: use boxRaw() for a
// fresh plain box you can modify (or for the mine's voxels).
// boxes look bevelled for free: an aBevel attribute tells the detail shader (detailMat) to draw a thin edge highlight
function bevelled(g) { g.setAttribute('aBevel', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1)); return g; }
const _boxCache = new Map();
const box = (w, h, d) => {
  const k = w + '|' + h + '|' + d; let g = _boxCache.get(k);
  if (!g) { g = bevelled(new THREE.BoxGeometry(w, h, d)); g.userData.keep = true; _boxCache.set(k, g); }
  return g;
};
const boxRaw = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// Soft boxes: real rounded edges. seg 3 = smooth (avatars: few of them), seg 1 = a cheap chamfer (instanced machines).
// r defaults to 30% of the thinnest side; cached and shared like box(), so never transform what it returns.
const _rboxCache = new Map();
const rbox = (w, h, d, r, seg = 3) => {
  const m = Math.min(w, h, d); r = Math.max(0.001, Math.min(r ?? m * 0.3, m / 2 - 0.001)); const k = [w, h, d, r.toFixed(4), seg].join('|'); let g = _rboxCache.get(k);
  if (!g) { g = new RoundedBoxGeometry(w, h, d, seg, r); g.userData.keep = true; _rboxCache.set(k, g); }
  return g;
};
const sbox = (w, h, d) => rbox(w, h, d, Math.min(w, h, d) * 0.32);   /* avatar parts */
const mbox = (w, h, d, r = 0.035) => rbox(w, h, d, r, 1);            /* machine bodies */
const cyl = (rt, rb, h, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s);
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _a = new THREE.Matrix4(), _c = new THREE.Color();

// =====================================================================
// Machine models (facing +X, tile centre at origin)
// =====================================================================
const P = (geo, mat, m, extra = {}) => ({ geo: keep(geo), mat: keep(mat), m: m || new THREE.Matrix4(), ...extra });
const metalDark = std('#3d4350', { metal: 0.5 });
/* 🏭 cartoon machine bits: a chunky bevelled gear, hazard stripes, rivets, pipe elbows */
const GEAR_GEO = (() => { const sh = new THREE.Shape(), T = 10, ro = 0.17, ri = 0.135;
  for (let i = 0; i < T * 4; i++) { const a = (i / (T * 4)) * Math.PI * 2, r = (i % 4 < 2) ? ro : ri; if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  sh.closePath(); const hole = new THREE.Path(); hole.absarc(0, 0, 0.045, 0, Math.PI * 2, true); sh.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 8 }); g.translate(0, 0, -0.02); return g; })();
const HAZARD_MAT = (() => { const t = canvasTex(64, 16, (g, w, h) => { g.fillStyle = '#facc15'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f2937'; for (let x = -16; x < w + 16; x += 16) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 8, h); g.lineTo(x + 16, 0); g.lineTo(x + 8, 0); g.closePath(); g.fill(); } });
  t.repeat.set(3, 1); t.userData.keep = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, metalness: 0.2 }); })();
const RIVET_GEO = new THREE.SphereGeometry(0.022, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), RIVET_MAT = std('#e5e7eb', { metal: 0.85, rough: 0.25 });
const ELBOW_GEO = new THREE.TorusGeometry(0.12, 0.045, 8, 14, Math.PI / 2);
const DOLLAR_MAT = (() => { const t = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#14532d'; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill(); g.fillStyle = '#bbf7d0'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 32, 35); });
  t.userData.keep = true; return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.9, transparent: true, alphaTest: 0.5, roughness: 0.4, side: THREE.DoubleSide }); })();
const cargoMap = keep(canvasTex(128,128,cargoSkin));
const cargoMat = new THREE.MeshStandardMaterial({ map:cargoMap, roughness:.51, metalness:.23, emissive:0xffbb80, emissiveMap:cargoMap, emissiveIntensity:.16 });
const MODELS = {
  belt: [P(box(1, 0.1, 0.86), beltMat, M4(0, 0.05, 0)), P(box(1, 0.16, 0.07), std('#59606b', { metal: 0.6 }), M4(0, 0.08, 0.46)), P(box(1, 0.16, 0.07), std('#59606b', { metal: 0.6 }), M4(0, 0.08, -0.46))],
  // Export Dock: a green loading bay with a lit pad, a funnel, corner posts, a cash sign, and the shipping crate bobbing above
  export: [P(mbox(0.94, 0.18, 0.94, 0.05), std('#1b494d', { metal:.55, rough:.38 }), M4(0, 0.09, 0)), P(box(0.74, 0.02, 0.74), glow('#2cae8a', 1.45), M4(0, 0.19, 0)),
    P(new THREE.CylinderGeometry(0.34, 0.22, 0.18, 20, 1), std('#3c6470', { metal:.74, rough:.29 }), M4(0, 0.29, 0)),
    P(new THREE.TorusGeometry(0.34, 0.03, 8, 24), glow('#32f5b3',1.6), M4(0, 0.38, 0, Math.PI / 2)),
    ...[0.485, -0.485].map((z) => P(box(0.96, 0.07, 0.025), HAZARD_MAT, M4(0, 0.12, z))),
    P(new THREE.CircleGeometry(0.13, 20), DOLLAR_MAT, M4(-0.512, 0.82, 0, 0, -Math.PI / 2)),
    ...[[0.42, 0.42], [-0.42, 0.42], [0.42, -0.42], [-0.42, -0.42]].map(([x, z]) => P(cyl(0.04, 0.04, 0.42, 10), std('#86efac', { metal: 0.6, rough: 0.3 }), M4(x, 0.39, z))),
    ...[[0.42, 0.42], [-0.42, 0.42], [0.42, -0.42], [-0.42, -0.42]].map(([x, z]) => P(new THREE.SphereGeometry(0.045, 8, 6), glow('#bbf7d0', 2.2), M4(x, 0.63, z))),
    P(cyl(0.15, 0.15, 0.04, 22), glow('#fde047', 1.4), M4(-0.47, 0.82, 0, 0, 0, Math.PI / 2)), P(cyl(0.022, 0.022, 0.28, 8), std('#475569', { metal: 0.6 }), M4(-0.47, 0.58, 0)),
    P(mbox(0.4, 0.4, 0.4, 0.025), cargoMat, M4(0, 0.6, 0), { anim: 'bob' })],
  // A hopper on legs: ore drops through the funnel and slides down the ramp out of the front (+X)
  dropper: [
    P(mbox(0.92, 0.1, 0.92, 0.03), metalDark, M4(0, 0.05, 0)),
    ...[[0.36, 0.36], [-0.36, 0.36], [0.36, -0.36], [-0.36, -0.36]].map(([x, z]) => P(cyl(0.045, 0.055, 0.95, 10), std('#475569', { metal: 0.6, rough: 0.35 }), M4(x, 0.55, z))),
    P(new THREE.CylinderGeometry(0.4, 0.15, 0.42, 20, 1), std('#a7b5c4', { metal:.82, rough:.29 }), M4(0, 0.86, 0)),
    P(rbox(0.78, 0.36, 0.78, 0.065, 3), std('#ed9829', { metal:.34, rough:.37 }), M4(0, 1.24, 0)),
    P(rbox(0.8, 0.07, 0.8, 0.03, 2), HAZARD_MAT, M4(0, 1.075, 0)),
    ...[[0.39, 0.25], [0.39, -0.25], [-0.39, 0.25], [-0.39, -0.25]].map(([x, z]) => P(RIVET_GEO, RIVET_MAT, M4(x + Math.sign(x) * 0.005, 1.3, z, 0, 0, -Math.sign(x) * Math.PI / 2))),
    P(cyl(0.045, 0.045, 0.3, 12), std('#64748b', { metal: 0.75, rough: 0.3 }), M4(-0.27, 1.5, 0.27)),
    P(ELBOW_GEO, std('#64748b', { metal: 0.75, rough: 0.3 }), M4(-0.27, 1.65, 0.15, 0, -Math.PI / 2, 0)),
    P(cyl(0.065, 0.055, 0.06, 12), std('#1f2937', { rough: 0.6 }), M4(-0.27, 1.77, 0.12, Math.PI / 2)),
    P(GEAR_GEO, std('#94a3b8', { metal: 0.8, rough: 0.28 }), M4(0, 1.24, -0.415), { anim: 'gear' }),
    P(cyl(0.05, 0.05, 0.06, 12), std('#ef4444', { rough: 0.4 }), M4(0, 1.24, -0.44, Math.PI / 2)),
    P(box(0.62, 0.05, 0.62), basicWhite, M4(0, 1.44, 0), { tint: true }),
    P(box(0.5, 0.05, 0.42), std('#2b303b', { metal: 0.5 }), M4(0.24, 0.42, 0, 0, 0, -0.45)),
    P(mbox(0.08, 0.14, 0.34, 0.03), glow('#fde047', 2.5), M4(0.4, 1.24, 0), { anim: 'pulse' }),
    P(cyl(0.07, 0.07, 0.2, 8), std('#cbd5e1', { metal: 0.8, rough: 0.2 }), M4(0, 1.56, 0), { anim: 'spin' }),
  ],
  // Ore Upgrader: a glowing gate the ore rides through
  upgrader: [
    P(box(1, 0.1, 0.86), std('#2a2335', { rough: 0.8 }), M4(0, 0.05, 0)),
    P(cyl(0.075, 0.085, 1.15, 12), std('#701a75', { metal: 0.5, rough: 0.35 }), M4(0, 0.58, 0.44)),
    P(cyl(0.075, 0.085, 1.15, 12), std('#701a75', { metal: 0.5, rough: 0.35 }), M4(0, 0.58, -0.44)),
    P(new THREE.CapsuleGeometry(0.12, 0.88, 4, 14), std('#a21caf', { metal: 0.4, rough: 0.35 }), M4(0, 1.18, 0, Math.PI / 2)),
    ...[0.44, -0.44].flatMap((z) => [0.38, 0.6, 0.82].map((y) => P(new THREE.TorusGeometry(0.105, 0.025, 8, 18), glow('#e879f9', 1.8), M4(0, y, z, Math.PI / 2)))),
    ...[0.44, -0.44].map((z) => P(cyl(0.12, 0.13, 0.06, 14), std('#4a044e', { metal: 0.5 }), M4(0, 0.03 + 0.11, z))),   // feet
    ...[0.3, -0.3].map((z) => P(new THREE.SphereGeometry(0.05, 8, 6), glow('#f0abfc', 2.5), M4(0.17, 1.18, z))),        // emitter lights on the crossbar
    P(box(0.03, 0.95, 0.74), std('#f0abfc', { emissive: '#e879f9', ei: 1.6, opacity: 0.28 }), M4(0, 0.58, 0)),
    P(new THREE.TorusGeometry(0.38, 0.035, 6, 28), glow('#f0abfc', 3), M4(0, 0.58, 0, 0, Math.PI / 2), { anim: 'scan' }),
    P(new THREE.OctahedronGeometry(0.1), glow('#fde047', 3), M4(0, 1.42, 0), { anim: 'spin' }),
  ],
};
// The model for a machine at an upgrade level: belts change tier, everything else gets a glowing level band
// New machines spring up (overshoot then settle); upgraded ones bulge once
function popScale(pp, now) {
  const x = Math.min(1, (now - pp.t0) / 480);
  if (pp.kind === 'up') return 1 + 0.22 * Math.sin(Math.PI * x);
  const c1 = 1.70158, c3 = c1 + 1, e = 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  return 0.05 + 0.95 * e;
}
const _modelCache = new Map();
const BELT_TOPRAIL = keep(cyl(0.045, 0.045, 1, 14)), BELT_KICK = std('#1f2430', { metal: 0.4, rough: 0.6 }), BELT_ROLLER = keep(cyl(0.05, 0.05, 0.8, 12)), BELT_ROLLER_MAT = std('#9ca3af', { metal: 0.85, rough: 0.25 }), BELT_BOLT = keep(cyl(0.022, 0.022, 0.03, 8)), BOLT_MAT = std('#e5e7eb', { metal: 0.9, rough: 0.2 });
/* 🏭 each conveyor piece of a line has its own look: 1 feed (guards + warning light), 2 and 6 drive (side motor with a
   spinning fan), 3 and 5 upgrader mounts (bolted plates), 4 inspection arch (scanner beam), 7 out-feed (light curtain) */
const BELT_VARIANT = ['', 'in', 'drive', 'mount', 'scan', 'mount', 'drive', 'out'];
const VAR_METAL = std('#64748b', { metal: 0.75, rough: 0.3 }), VAR_DARK = std('#1f2937', { metal: 0.5, rough: 0.5 }), VAR_MOTOR = std('#334155', { metal: 0.7, rough: 0.35 });
const FAN_GEO = (() => { const g = []; for (let i = 0; i < 5; i++) { const b = new THREE.BoxGeometry(0.03, 0.17, 0.012); b.translate(0, 0.085, 0); b.rotateZ((i / 5) * Math.PI * 2); g.push(b); } return keep(mergeGeometries(g)); })();
function beltExtras(v, t) {
  const rail = BELT_RAIL[t], tc = t >= 1 ? G.BELT_TIERS[t].color : '#f59e0b';
  if (v === 'in') return [...[0.47, -0.47].map((z) => P(box(0.86, 0.2, 0.03), rail, M4(0.04, 0.27, z + Math.sign(z) * 0.03, Math.sign(z) * 0.32))),
    P(cyl(0.022, 0.022, 0.5, 8), VAR_METAL, M4(-0.32, 0.38, 0.58)), P(new THREE.SphereGeometry(0.05, 10, 8), glow('#f59e0b', 2.6), M4(-0.32, 0.66, 0.58), { anim: 'pulse' }),
    P(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12), VAR_DARK, M4(-0.32, 0.143, 0.58))];
  if (v === 'drive') return [P(mbox(0.42, 0.26, 0.22, 0.04), VAR_MOTOR, M4(0, 0.16, -0.64)),
    P(cyl(0.11, 0.11, 0.3, 16), std('#475569', { metal: 0.8, rough: 0.25 }), M4(0.05, 0.2, -0.64, 0, 0, Math.PI / 2)),
    ...[-0.06, 0.02, 0.1].map((x) => P(new THREE.TorusGeometry(0.112, 0.012, 6, 16), VAR_METAL, M4(x + 0.05, 0.2, -0.64, 0, Math.PI / 2))),
    P(FAN_GEO, std('#e5e7eb', { metal: 0.6, rough: 0.3 }), M4(-0.23, 0.2, -0.64, 0, Math.PI / 2), { anim: 'gear' }),
    P(cyl(0.035, 0.035, 0.16, 10), VAR_METAL, M4(0.05, 0.13, -0.53, Math.PI / 2)), P(box(0.12, 0.04, 0.08), glow(tc, 1.6), M4(0.05, 0.31, -0.64))];
  if (v === 'mount') return [...[0.56, -0.56].map((z) => P(box(0.5, 0.034, 0.14), HAZARD_MAT, M4(0, 0.027, z))),
    ...[[0.2, 0.56], [-0.2, 0.56], [0.2, -0.56], [-0.2, -0.56]].map(([x, z]) => P(BELT_BOLT, BOLT_MAT, M4(x, 0.058, z)))];
  if (v === 'scan') return [...[0.53, -0.53].map((z) => P(mbox(0.12, 0.92, 0.1, 0.03), VAR_MOTOR, M4(0, 0.46, z))),
    P(mbox(0.16, 0.12, 1.18, 0.04), VAR_MOTOR, M4(0, 0.96, 0)), P(box(0.04, 0.025, 0.96), glow('#ef4444', 3), M4(0, 0.885, 0)),
    P(box(0.012, 0.7, 0.9), std('#fca5a5', { emissive: '#ef4444', ei: 1.4, opacity: 0.16 }), M4(0, 0.5, 0)),
    P(box(0.03, 0.16, 0.24), glow('#38bdf8', 1.3), M4(0.08, 0.96, 0.3)), P(new THREE.SphereGeometry(0.035, 8, 6), glow('#4ade80', 2.5), M4(0.08, 1.06, -0.4), { anim: 'pulse' })];
  if (v === 'out') return [P(box(0.14, 0.05, 0.84), VAR_DARK, M4(0.43, 0.125, 0, 0, 0, -0.25)),
    ...[0.5, -0.5].flatMap((z) => [P(mbox(0.07, 0.78, 0.07, 0.02), VAR_METAL, M4(0.38, 0.39, z)), P(box(0.025, 0.62, 0.025), glow('#4ade80', 2.2), M4(0.38, 0.42, z - Math.sign(z) * 0.045))]),
    ...[-0.25, 0.05].map((x) => P(new THREE.ConeGeometry(0.09, 0.16, 3), glow(tc, 1.2), M4(x, 0.112, 0, 0, 0, -Math.PI / 2)))];
  return [];
}
function modelFor(k, lv, v = '') {
  const key = k + '|' + lv + '|' + v; if (_modelCache.has(key)) return _modelCache.get(key);
  let parts;
  if (k === 'belt') {
    const t = Math.min(lv, BELT_MATS.length - 1), rail = BELT_RAIL[t];
    // belt surface, side rails with a darker kick plate, two rollers peeking out at the tile seams, bolts on the rails
    parts = [P(box(1, 0.1, 0.86), BELT_MATS[t], M4(0, 0.05, 0)), P(box(1, 0.12, 0.07), rail, M4(0, 0.06, 0.46)), P(box(1, 0.12, 0.07), rail, M4(0, 0.06, -0.46)),
      P(BELT_TOPRAIL, rail, M4(0, 0.135, 0.46, 0, 0, Math.PI / 2)), P(BELT_TOPRAIL, rail, M4(0, 0.135, -0.46, 0, 0, Math.PI / 2)),
      P(box(1, 0.05, 0.03), BELT_KICK, M4(0, 0.025, 0.505)), P(box(1, 0.05, 0.03), BELT_KICK, M4(0, 0.025, -0.505)),
      P(BELT_ROLLER, BELT_ROLLER_MAT, M4(0.47, 0.065, 0, Math.PI / 2)), P(BELT_ROLLER, BELT_ROLLER_MAT, M4(-0.03, 0.065, 0, Math.PI / 2)),
      ...[0.3, -0.3].flatMap((x) => [P(BELT_BOLT, BOLT_MAT, M4(x, 0.08, 0.495, Math.PI / 2)), P(BELT_BOLT, BOLT_MAT, M4(x, 0.08, -0.495, Math.PI / 2))])];
    if (t >= 2 && v !== 'in' && v !== 'scan' && v !== 'out') parts.push(P(new THREE.SphereGeometry(0.055, 10, 8), glow(G.BELT_TIERS[t].color, 3), M4(0, 0.17, 0.46)), P(new THREE.SphereGeometry(0.055, 10, 8), glow(G.BELT_TIERS[t].color, 3), M4(0, 0.17, -0.46)));
    parts.push(...beltExtras(v, t));
  } else {
    parts = [...(MODELS[k] || [])];
    if (lv > 0) {
      const col = G.TIER_COLORS[Math.min(lv, G.TIER_COLORS.length - 1)];
      parts.push(P(box(1.0, 0.06, 1.0), glow(col, 1.6 + lv * 0.25), M4(0, 0.03, 0)));
      // small gems on the corners: one per level (max 5 shown)
      const gems = Math.min(5, lv), spots = [[0.44, 0.44], [-0.44, 0.44], [0.44, -0.44], [-0.44, -0.44], [0, 0.48]];
      for (let i = 0; i < gems; i++) parts.push(P(new THREE.OctahedronGeometry(0.06), glow(col, 3), M4(spots[i][0], 0.12, spots[i][1])));
    }
  }
  parts = mergeModelParts(parts);   /* ⚡ one draw call per material instead of one per part (a belt was ~15) */
  _modelCache.set(key, parts); return parts;
}
/* 🏭 Kenney Factory Kit bodies (CC0, public/models/kenney-factory): when the parts arrive, the dropper becomes a tall square
   hopper on legs, the Export Dock gets a round intake hopper and the Ore Upgrader a scanner arch over the belt. Everything
   that tells machines apart (level band + gems from modelFor, the ore-colour plate, gear, lights, scan ring) stays. Until
   then (or if loading fails) the old built-in models are used. */
const KM = (s, x = 0, y = 0, z = 0, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
const moved = (p, m) => ({ ...p, m });
afterFirstFrame(() => loadKenney(['hopper-high-square', 'hopper-round', 'scanner-high']).then((K) => {
  const ken = (n, m) => K.parts[n].map((g) => P(g, K.mat, m));
  const D = MODELS.dropper, E = MODELS.export, U = MODELS.upgrader;
  MODELS.dropper = [D[0], D[1], D[2], D[3], D[4], ...ken('hopper-high-square', KM(0.74, 0, 0.5, 0)),
    moved(D[15], M4(0, 1.3, -0.43)), moved(D[16], M4(0, 1.3, -0.46, Math.PI / 2)), P(box(0.56, 0.04, 0.56), basicWhite, M4(0, 1.5, 0), { tint: true }),
    D[18], moved(D[19], M4(0.43, 1.3, 0)), moved(D[20], M4(0, 1.72, 0))];
  MODELS.export = [E[0], E[1], E[4], E[5], E[6], E[7], E[8], E[9], E[10], E[11], E[12], E[13], E[14], E[15], E[16], ...ken('hopper-round', KM(0.62, 0, 0.19, 0)), moved(E[17], M4(0, 1.05, 0))];
  MODELS.upgrader = [U[0], ...ken('scanner-high', KM([1, 0.95, 0.58], 0, 0.1, 0)), U[12], U[13], U[14], U[15], moved(U[16], M4(0, 1.5, 0))];
  _modelCache.clear();
  for (const cv of S.chunks.values()) if (cv.data && cv.machines && cv.machines.length) cv.setData(cv.data);
}).catch((e) => console.warn('Kenney machine parts did not load, keeping the built-in models', e)));
// ⚡ merge a model's parts that share a material and the same flags into one geometry (each part's matrix baked in).
// Parts animated in their own frame (gear, pulse) stay separate; spin / scan / bob turn the whole machine, so they merge.
function mergeModelParts(parts) {
  const groups = new Map();
  parts.forEach((p, i) => {
    const extra = Object.keys(p).filter((k) => k !== 'geo' && k !== 'mat' && k !== 'm');
    const solo = Array.isArray(p.mat) || p.anim === 'gear' || p.anim === 'pulse' || extra.some((k) => p[k] !== null && typeof p[k] === 'object' || typeof p[k] === 'function');
    const key = solo ? 'solo' + i : p.mat.uuid + '|' + extra.sort().map((k) => k + '=' + p[k]).join(',');
    let L = groups.get(key); if (!L) groups.set(key, (L = [])); L.push(p);
  });
  const out = [];
  for (const L of groups.values()) {
    if (L.length === 1) { out.push(L[0]); continue; }
    const bySig = new Map();
    for (const p of L) { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone(); g.applyMatrix4(p.m); const sig = Object.keys(g.attributes).sort().join(','); let a = bySig.get(sig); if (!a) bySig.set(sig, (a = [])); a.push([g, p]); }
    for (const a of bySig.values()) {
      if (a.length === 1) { a[0][0].dispose(); out.push(a[0][1]); continue; }
      const merged = mergeGeometries(a.map((x) => x[0])); for (const x of a) x[0].dispose();
      if (!merged) { out.push(...a.map((x) => x[1])); continue; }
      const { geo, mat, m, ...extra } = a[0][1]; out.push(P(merged, mat, new THREE.Matrix4(), extra));
    }
  }
  return out;
}
const ITEM_GEO = {
  ore: new THREE.DodecahedronGeometry(0.17), bar: box(0.34, 0.12, 0.18), pane: box(0.3, 0.04, 0.3), gear: cyl(0.17, 0.17, 0.08, 8), coil: new THREE.TorusGeometry(0.1, 0.05, 6, 10),
  beam: box(0.42, 0.12, 0.12), chip: box(0.28, 0.05, 0.22), gem: new THREE.OctahedronGeometry(0.19), motor: cyl(0.13, 0.13, 0.3, 10), box: box(0.28, 0.24, 0.24), robot: box(0.26, 0.34, 0.22), star: new THREE.OctahedronGeometry(0.2),
};
const itemPools = {};
for (const [shape, geo] of Object.entries(ITEM_GEO)) {
  const mat = shape === 'star' ? new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff27a, emissiveIntensity: 2 }) : shape === 'gem' ? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, metalness: 0.25, emissive: 0x303030 }) : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.35 });
  const mesh = new THREE.InstancedMesh(geo, mat, 6000); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, new THREE.Color());
  mesh.castShadow = true; mesh.count = 0; mesh.frustumCulled = false; scene.add(mesh); itemPools[shape] = mesh;
}
// Each ore family has its own shape and shine (grades and floor sets tint it per instance)
{ const crystal = new THREE.OctahedronGeometry(0.2); crystal.scale(0.8, 1.6, 0.8);
  const cube = boxRaw(0.24, 0.24, 0.24); cube.rotateX(Math.PI / 4); cube.rotateZ(Math.PI / 4);
  const shard = new THREE.ConeGeometry(0.12, 0.42, 5);
  const FAM = [
    [new THREE.DodecahedronGeometry(0.18), { rough: 0.55, metal: 0.1, ei: 0.55 }],            // Emberite: glowing coal
    [crystal, { rough: 0.08, metal: 0.15, ei: 0.35 }],                                        // Frostshard: tall ice crystal
    [new THREE.IcosahedronGeometry(0.18, 0), { rough: 0.35, metal: 0.2, ei: 0.3 }],          // Verdantium
    [cube, { rough: 0.85, metal: 0.05, ei: 0.2 }],                                            // Duskstone: rough block
    [new THREE.SphereGeometry(0.17, 7, 5), { rough: 0.3, metal: 0.4, ei: 0.75 }],            // Sunstone: warm glow
    [new THREE.SphereGeometry(0.16, 14, 10), { rough: 0.12, metal: 0.35, ei: 0.12 }],        // Tidepearl: pearl
    [new THREE.TetrahedronGeometry(0.23), { rough: 0.1, metal: 0.85, ei: 0.15 }],            // Stormglass: metallic shard
    [new THREE.OctahedronGeometry(0.19), { rough: 0.06, metal: 0.2, ei: 0.55 }],             // Bloodruby: cut gem
    [shard, { rough: 0.15, metal: 0.3, ei: 0.9 }],                                            // Voidshard: dark spike
    [new THREE.IcosahedronGeometry(0.2, 0), { rough: 0.2, metal: 0.3, ei: 1.3 }],            // Starheart: blazing
  ];
  FAM.forEach(([geo, o], i) => {
    const base = new THREE.Color(G.ORE_BASE[i].color);
    const mat = shimmerMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: o.rough, metalness: o.metal, emissive: base, emissiveIntensity: o.ei }));
    const mesh = new THREE.InstancedMesh(geo, mat, 3000); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, new THREE.Color());
    mesh.castShadow = true; mesh.count = 0; mesh.frustumCulled = false; scene.add(mesh); itemPools['fam' + i] = mesh;
  });
}
const ITEM_SHAPE = {}; for (const k of G.ITEM_IDS) ITEM_SHAPE[k] = G.ITEMS[k].tier !== undefined ? 'fam' + G.ITEMS[k].tier : G.ITEMS[k].shape;
const ITEM_COLOR = {}; for (const k of G.ITEM_IDS) ITEM_COLOR[k] = new THREE.Color(G.ITEMS[k].color);
const GILD_COLOR = new THREE.Color('#ffd23f'), GILD_SCALE = new THREE.Vector3(1.3, 1.3, 1.3), _gc = new THREE.Color();   // gilded / upgraded ore

// Labels that get rebuilt often (upgrade buttons) share one cached texture + material per text, so rebuilding the
// buttons after every purchase doesn't redraw and re-upload dozens of canvases.
const _spriteCache = new Map();
function cachedSprite(text, opts = {}) {
  const key = text + '|' + JSON.stringify(opts);
  let e = _spriteCache.get(key);
  if (!e) {
    const s = textSprite(text, opts); keep(s.material); s.material.map.userData.keep = true;
    e = { mat: s.material, sx: s.scale.x, sy: s.scale.y }; _spriteCache.set(key, e);
    if (_spriteCache.size > 400) { const [k0, old] = _spriteCache.entries().next().value; _spriteCache.delete(k0); old.mat.map.dispose(); old.mat.dispose(); }
  } else { _spriteCache.delete(key); _spriteCache.set(key, e); }   // LRU
  if (!opts.bill) return signMesh(e.mat, e.sx, e.sy, opts.sides || 2);
  const s = new THREE.Sprite(e.mat); s.scale.set(e.sx, e.sy, 1); s.renderOrder = 5; return s;
}
// World text is a fixed sign (it does not turn to follow your view): two panels back to back so it reads correctly from the
// front and the back, or four (a cross) for landmark labels that should read from every side. bill: true keeps the old
// camera-facing label (player nametags, the map's "You" marker).
const _signGeo = new Map();
function signGeo(sides) {
  let g = _signGeo.get(sides); if (g) return g;
  const parts = [new THREE.PlaneGeometry(1, 1), new THREE.PlaneGeometry(1, 1).rotateY(Math.PI)];
  if (sides === 4) parts.push(new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2), new THREE.PlaneGeometry(1, 1).rotateY(-Math.PI / 2));
  g = mergeGeometries(parts); for (const p of parts) p.dispose(); g.userData.keep = true; _signGeo.set(sides, g); return g;
}
function signMesh(mat, sx, sy, sides) { const m = new THREE.Mesh(signGeo(sides), mat); m.scale.set(sx, sy, sides === 4 ? sx : 1); m.renderOrder = 5; return m; }
function textSprite(text, { color = '#fff', size = 64, bg = 'rgba(0,0,0,.45)', scale = 1, bill = false, sides = 2 } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = `700 ${size}px Fredoka, Inter, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + size * 0.8, h = Math.ceil(size * 1.45);
  c.width = w; c.height = h; g.font = `700 ${size}px Fredoka, Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, h / 2); g.fill(); }
  g.lineWidth = size / 8; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(text, w / 2, h / 2 + 2); g.fillStyle = color; g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (!bill) return signMesh(new THREE.MeshBasicMaterial({ map: t, depthWrite: false, transparent: true, fog: false }), (w / h) * 0.7 * scale, 0.7 * scale, sides);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, fog: false }));
  s.scale.set((w / h) * 0.7 * scale, 0.7 * scale, 1); s.renderOrder = 5; return s;
}
function boardTexture(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { c, g: c.getContext('2d'), t }; }

// =====================================================================
// State
// =====================================================================
const S = {
  myId: null, me: null, x: 0, y: 0, chunks: new Map(), players: new Map(), meteors: [], shields: {},
  lb: null, event: null, eventEnd: 0, districts: 1,
  f: 0, towerChunk: null,
  keys: {}, mouse: { x: 0, y: 0, down: -1, rdrag: false },
  cam: { yaw: 0.6, pitch: 0.95, dist: 24, tx: 0, ty: 0, look: 0 }, connected: false, interact: null, floats: [], fx: [], inMine: false,
};
const worldRoot = new THREE.Group(); scene.add(worldRoot);
/* 📦 instanced real props: street furniture for every road chunk in view, and the props on the tower floor you stand on */
/* ⚡ street props cast no shadows and are drawn only on the road chunks next to you (STREET_R), not on every loaded street:
   they were ~600k triangles a frame (twice, with the shadow pass) */
const streetProps = createPropBatch(worldRoot, { shadow: false }), floorProps = createPropBatch(worldRoot);
let streetAt = 0;
function updateStreetProps(now) {
  if (now - streetAt < 600) return; streetAt = now;
  const R = Math.min(5, Math.max(PROP_K >= 1.5 ? 2 : 1, Math.ceil((45 * PROP_K - 16) / CH))), pcx = Math.floor(S.x / CH), pcy = Math.floor(S.y / CH), away = S.inMine || S.inBsm || S.map;
  for (const cv of S.chunks.values()) { const near = !away && cv.streetSpots && Math.max(Math.abs(cv.cx - pcx), Math.abs(cv.cy - pcy)) <= R;
    if (near && !streetProps.has(cv.k)) streetProps.set(cv.k, cv.streetSpots); else if (!near && streetProps.has(cv.k)) streetProps.delete(cv.k); }
}
// 🏭 A tower's yard (Kenney Factory Kit): warning lights by the door, a silo, machines, pipes and crates in the 4-tile margin
// around the footprint. Decoration only (no collision).
function yardSpots(F) {
  const h = (i) => G.hash2(F.x0, F.y0 + i, 91), out = [];
  out.push({ key: 'kLight', x: F.doorX0 - 0.7, y: 0, z: F.y1 + 0.7, ry: 0 }, { key: 'kLight', x: F.doorX1 + 0.7, y: 0, z: F.y1 + 0.7, ry: 0 });
  out.push({ key: 'kSilo', x: F.x1 + 1.7, y: 0, z: F.y0 + 4, ry: h(1) * 6 }); if (h(2) > 0.4) out.push({ key: 'kSilo', x: F.x1 + 1.7, y: 0, z: F.y0 + 7, ry: h(3) * 6 });
  out.push({ key: 'kMachineF', x: F.x1 + 1.8, y: 0, z: F.y0 + 13, ry: -Math.PI / 2 }, { key: 'kPipe', x: F.x1 + 0.8, y: 0, z: F.y0 + 10, ry: Math.PI / 2 });
  out.push({ key: 'kBox', x: F.x1 + 1.4, y: 0, z: F.y0 + 19, ry: h(4) }, { key: 'kBoxS', x: F.x1 + 2.4, y: 0, z: F.y0 + 19.6, ry: h(5) * 3 });
  out.push({ key: 'kMachineW', x: F.x0 - 1.8, y: 0, z: F.y0 + 8, ry: Math.PI / 2 }, { key: 'kHopper', x: F.x0 - 1.7, y: 0, z: F.y0 + 15, ry: 0 });
  if (h(6) > 0.3) out.push({ key: 'kBox', x: F.x0 - 1.5, y: 0, z: F.y0 + 19.5, ry: h(7) }, { key: 'kBox', x: F.x0 - 1.5, y: 0.8, z: F.y0 + 19.5, ry: h(8) * 2 });
  /* 📦 KayKit Resource Bits: fuel drums and building supplies along the sides, bushes by the front door (KayKit City Builder) */
  out.push({ key: 'rFuel', x: F.x1 + 1.7, y: 0, z: F.y0 + 16.2, ry: h(9) * 6 }, { key: 'rPlanks', x: F.x0 - 1.7, y: 0, z: F.y0 + 11.6, ry: Math.PI / 2 });
  out.push({ key: h(10) > 0.5 ? 'rBricks' : 'rParts', x: F.x0 - 1.7, y: 0, z: F.y0 + 4.2, ry: h(11) * 0.6 - 0.3 });
  out.push({ key: 'ccBush', x: F.doorX0 - 1.7, y: 0, z: F.y1 + 0.75, ry: h(12) * 6 }, { key: 'ccBush', x: F.doorX1 + 1.7, y: 0, z: F.y1 + 0.75, ry: h(13) * 6 });
  return out;
}
// Street furniture for a road chunk (world coords). Streets: road band 10..22, sidewalks 8..10 and 22..24 inside the chunk.
function streetSpots(cv) {
  const m3 = (v) => ((v % 3) + 3) % 3, vert = m3(cv.cx) === 2, hor = m3(cv.cy) === 2, out = [], ox = cv.ox, oz = cv.oy;
  const h = (a, b) => G.hash2(cv.cx * 7 + a, cv.cy * 13 + b, 31);
  /* along a street: u runs along it, w across; side -1 = the low sidewalk (w 8.6), +1 = the high one (w 23.4) */
  const street = (alongX) => {
    const at = (u, w) => (alongX ? [ox + u, oz + w] : [ox + w, oz + u]), face = (sd) => (alongX ? (sd < 0 ? 0 : Math.PI) : (sd < 0 ? Math.PI / 2 : -Math.PI / 2));
    const cross = alongX ? vert : hor, us = cross ? [3.5, 28.5] : [3.5, 12, 20, 28.5];
    us.forEach((u, i) => [-1, 1].forEach((sd) => {
      const r = h(i * 2 + (sd > 0 ? 1 : 0), alongX ? 1 : 2), w = sd < 0 ? 8.75 : 23.25, [x, z] = at(u, w), ry = face(sd);
      if (r < 0.28) { out.push({ key: 'bin', x, y: 0, z, ry }); if (r < 0.12) { const [x2, z2] = at(u + 0.75, w); out.push({ key: 'trashbag', x: x2, y: 0, z: z2, ry: r * 40 }); } }
      else if (r < 0.46) { const [x2, z2] = at(u, sd < 0 ? 7.6 : 24.4); out.push({ key: r < 0.37 ? 'utility' : 'utility2', x: x2, y: 0, z: z2, ry }); }
      else if (r < 0.62) out.push({ key: 'bench', x, y: 0, z, ry });
      else if (r < 0.74) { const [x2, z2] = at(u, sd < 0 ? 9.55 : 22.45); out.push({ key: 'ccHydrant', x: x2, y: 0, z: z2, ry }); }   /* 🚒 KayKit City Builder hydrant at the kerb */
    }));

  };
  if (vert) street(false);
  if (hor) street(true);
  /* street lights on alternating sides, a power pole line, signs at crossings, now and then a dumpster or roadworks */
  const kit = (alongX) => {
    const at = (u, w) => (alongX ? [ox + u, oz + w] : [ox + w, oz + u]), face = (sd) => (alongX ? (sd < 0 ? 0 : Math.PI) : (sd < 0 ? Math.PI / 2 : -Math.PI / 2));
    const cross = alongX ? vert : hor, k = alongX ? 3 : 4;
    for (const [u, sd] of cross ? [[6.5, -1], [25.5, 1]] : [[8, -1], [24, 1]]) { const [x, z] = at(u, sd < 0 ? 7.9 : 24.1); out.push({ key: h(k, u) < 0.5 ? 'kLamp' : 'kLamp2', x, y: 0, z, ry: face(sd) + Math.PI / 2 }); }
    if (!cross) { const [x, z] = at(16, 25.6); out.push({ key: 'kPole', x, y: 0, z, ry: alongX ? 0 : Math.PI / 2 }); }
    else { const [x, z] = at(7.2, 7.4); out.push({ key: h(k, 9) < 0.5 ? 'kSignStop' : 'kSignSt', x, y: 0, z, ry: face(-1) });
      { const [tx, tz] = at(24.8, 7.4); out.push({ key: 'ccTraffic', x: tx, y: 0, z: tz, ry: face(-1) }); }   /* 🚦 traffic light on the far corner */
      for (const [u, w] of alongX ? [[9.7, 9.7], [22.3, 22.3]] : [[9.7, 22.3], [22.3, 9.7]]) { const [bx, bz] = at(u, w); out.push({ key: 'dtBollard', x: bx, y: 0, z: bz, ry: 0 }); } }   /* bollards on the 4 kerb corners (each direction places 2 different ones) */
    const r = h(k, 11);
    if (r < 0.2) { const [x, z] = at(17, 24.6); out.push({ key: 'kDumpster', x, y: 0, z, ry: face(1) }); }
    else if (r < 0.32 && !cross) { for (let i = 0; i < 3; i++) { const [x, z] = at(14 + i * 1.2, 11); out.push({ key: 'kCone', x, y: 0, z, ry: i }); } const [x, z] = at(13, 11.2); out.push({ key: 'kBarrier', x, y: 0, z, ry: face(-1) }); const [x2, z2] = at(11.6, 7.6); out.push({ key: 'kSignWarn', x: x2, y: 0, z: z2, ry: face(-1) }); }
  };
  if (vert) kit(false);
  if (hor) kit(true);
  /* 🚗 parked cars at the kerb (Kenney Car Kit), never inside a crossing */
  const CARS = ['cSedan', 'cSedan', 'cSuv', 'cSuv', 'cTaxi', 'cVan', 'cHatch', 'cSedanS', 'cTruck', 'cPolice', 'cDelivery'];
  const park = (alongX) => {
    const at = (u, w) => (alongX ? [ox + u, oz + w] : [ox + w, oz + u]), cross = alongX ? vert : hor, k = alongX ? 5 : 6;
    for (const [u, sd] of cross ? [[3.4, -1], [28.6, 1]] : [[4.5, -1], [12, 1], [19.5, -1], [27.5, 1]]) { if (h(k + 30, u * 3) > 0.42) continue;
      const [x, z] = at(u, sd < 0 ? 11.4 : 20.6), car = CARS[Math.floor(h(k + 40, u * 5) * CARS.length)];
      out.push({ key: car, x, y: 0, z, ry: (alongX ? Math.PI / 2 : 0) + (h(k + 50, u) < 0.5 ? 0 : Math.PI) + (h(k + 60, u) - 0.5) * 0.06 }); }
  };
  if (vert) park(false);
  if (hor) park(true);
  /* 🏭 an industrial lot in the grass beside the road (one per chunk at most) */
  { const r = h(21, 5); const spots = []; for (const [lx, lz] of [[3.5, 3.5], [28.5, 3.5], [3.5, 28.5], [28.5, 28.5]]) spots.push([lx, lz]);
    if (vert && !hor) spots.push([3.5, 16], [28.5, 16]); if (hor && !vert) spots.push([16, 3.5], [16, 28.5]);
    /* 🏡 a house (Kenney City Kit Suburban) facing the road, with a tree and planters */
    const HOUSES = ['hA', 'hC', 'hF', 'hH', 'hK', 'hO'];
    const house = (lx, lz, i) => { const x = ox + lx, z = oz + lz, ry = vert ? (lx < 16 ? Math.PI / 2 : -Math.PI / 2) : (lz < 16 ? 0 : Math.PI), fx = Math.sin(ry), fz = Math.cos(ry);
      out.push({ key: HOUSES[Math.floor(h(26, 9 + i) * HOUSES.length)], x: x - fx * 0.3, y: 0, z: z - fz * 0.3, ry });
      const sx = fz, sz = -fx, side = h(27, 10 + i) < 0.5 ? -1 : 1;   /* a tree beside it, planters by the path */
      out.push({ key: h(28, 11 + i) < 0.5 ? 'hTree' : 'hTreeS', x: x + sx * side * 3.4 + fx * 2.6, y: 0, z: z + sz * side * 3.4 + fz * 2.6, ry: h(29, i) * 6 });
      if (h(30, 12 + i) < 0.6) out.push({ key: 'hPlanter', x: x + fx * 3.5 - sx * side * 1.6, y: 0, z: z + fz * 3.5 - sz * side * 1.6, ry }); };
    const si = Math.floor(h(22, 6) * spots.length);
    if (r < 0.75 && h(25, 9) < 0.5) { house(...spots[si], 0); if (h(31, 13) < 0.45) house(...spots[(si + 1) % spots.length], 1); }
    else if (r < 0.75) { const [lx, lz] = spots[si], x = ox + lx, z = oz + lz, ry = Math.floor(h(23, 7) * 4) * Math.PI / 2, t = h(24, 8);
      if (t < 0.16) out.push({ key: 'kWaterTower', x, y: 0, z, ry });
      else if (t < 0.3) out.push({ key: 'kWindmill', x, y: 0, z, ry });
      else if (t < 0.48) out.push({ key: 'kTankL', x: x - 1, y: 0, z, ry }, { key: 'kTank', x: x + 1.8, y: 0, z: z + 1.2, ry });
      else if (t < 0.68) { const dx = Math.cos(ry) * 1.45, dz = -Math.sin(ry) * 1.45;   /* side by side along the containers' local X (2.78 m wide, 6.1 m long on local Z) in the stack's own frame: no overlap = no z-fighting */
        out.push({ key: 'kCont1', x: x - dx, y: 0, z: z - dz, ry }, { key: 'kCont2', x: x + dx, y: 0, z: z + dz, ry }, { key: 'kCont3', x: x - dx, y: 2.62, z: z - dz, ry: ry + 0.08 }); }
      else if (t < 0.8) out.push({ key: 'kSolar', x, y: 0, z, ry });
      else if (t < 0.9) out.push({ key: 'kBldC', x, y: 0, z, ry }, { key: 'kChimney', x: x + 2.4, y: 0, z: z + 2.4, ry });
      else out.push({ key: 'kBldF', x, y: 0, z, ry }); } }
  return out;
}
// Props on one tower floor (world coords): shelves on the side walls, crates, gas tanks, a hand truck, jerrycans, a power box,
// now and then a wet-floor sign in the aisle. Every floor picks a slightly different set.
function floorSpots(F, f) {
  const y = f * G.TOWER.FH + 0.1, r = (i) => G.hash2(f, i, 57), out = [], X = (lx) => F.x0 + lx, Z = (lz) => F.y0 + lz;
  out.push({ key: 'shelves', x: X(0.45), y, z: Z(6.5), ry: Math.PI / 2 }, { key: 'shelves', x: X(23.55), y, z: Z(10.5), ry: -Math.PI / 2 });
  if (r(1) > 0.35) out.push({ key: 'shelves', x: X(0.45), y, z: Z(14.5), ry: Math.PI / 2 });
  if (r(2) > 0.35) out.push({ key: 'shelves', x: X(23.55), y, z: Z(18.5), ry: -Math.PI / 2 });
  const nc = 1 + Math.floor(r(3) * 3); for (let i = 0; i < nc; i++) out.push({ key: 'pcrate', x: X(0.7), y: y + i * 0.25, z: Z(22.9), ry: (r(4 + i) - 0.5) * 0.4 });
  if (r(8) > 0.4 && f > 0) out.push({ key: 'pcrate', x: X(1.35), y, z: Z(23), ry: 0.3 });
  out.push({ key: 'propane', x: X(23.45), y, z: Z(22.95), ry: r(9) * 6 }); if (r(10) > 0.3 && f > 0) out.push({ key: 'propane', x: X(23), y, z: Z(23.2), ry: r(11) * 6 });
  out.push({ key: 'handtruck', x: X(23.1), y, z: Z(1.1), ry: -0.7 });
  out.push({ key: 'jerrycan', x: X(23.6), y, z: Z(2.4), ry: -Math.PI / 2 }); if (r(12) > 0.5) out.push({ key: 'jerrycan', x: X(23.6), y, z: Z(2.85), ry: -Math.PI / 2 });
  out.push({ key: 'utility2', x: X(18.5), y, z: Z(0.3), ry: 0 });
  out.push({ key: 'kMachine', x: X(21), y, z: Z(1.0), ry: 0 }, { key: 'kScreen', x: X(16), y, z: Z(0.55), ry: 0 }, { key: 'kLight', x: X(9.2), y, z: Z(0.4), ry: 0 });
  if (r(21) > 0.5) out.push({ key: 'kBoxS', x: X(9.9), y, z: Z(0.6), ry: r(22) * 3 });
  out.push({ key: 'toolchest', x: X(0.6), y, z: Z(10.5), ry: Math.PI / 2 }, { key: 'extinguisher', x: X(0.3), y, z: Z(3.4), ry: Math.PI / 2 }, { key: 'extinguisher', x: X(9.5), y, z: Z(23.75), ry: Math.PI });
  if (r(17) > 0.35) out.push({ key: 'rack', x: X(23.5), y, z: Z(6.5), ry: -Math.PI / 2 });
  out.push({ key: 'oiltin', x: X(23.55), y, z: Z(3.3), ry: r(18) * 6 }); if (r(19) > 0.5) out.push({ key: 'oiltin', x: X(23.5), y, z: Z(3.7), ry: r(20) * 6 });
  /* 🛢️ KayKit Resource Bits: a fuel drum on the right wall, a pile of spare parts or a stack of iron bars on the left */
  if (r(23) > 0.3) out.push({ key: 'rFuelB', x: X(23.5), y, z: Z(14.5), ry: r(24) * 6, h: 0.9 });
  if (r(25) > 0.35) out.push({ key: r(26) > 0.5 ? 'rParts' : 'rIronStack', x: X(0.85), y, z: Z(18.6), ry: Math.PI / 2, h: r(26) > 0.5 ? 0.5 : 0.8 });
  if (f > 0 && r(13) > 0.5) out.push({ key: 'wetsign', x: X(11.4 + r(14) * 1.2), y, z: Z(6.5 + Math.floor(r(15) * 3) * 4), ry: r(16) * 6 });
  return out;
}
let floorPropsKey = '', cullN = 0;
function updatePropBatches() {
  const t = S.towerChunk && !S.inMine && !S.inBsm && qualityLevel > 0 ? S.towerChunk : null, key = t ? t + '|' + S.f : '';
  if (key !== floorPropsKey) { floorPropsKey = key; if (!key) floorProps.delete('f'); else floorProps.set('f', floorSpots(G.footOf(G.parseCk(t)), S.f)); }
  updateStreetProps(performance.now());
  /* 👁️ props are only drawn near the camera (Low 25 m … Extreme 70 m; small ones at 55% of that) */
  { const R = 45 * PROP_K; streetProps.update(camera.position, R); floorProps.update(camera.position, R); if (++cullN % 8 === 0) cullProps(camera.position, R); }   /* own counter: S.frameN only counts in the overworld, so the mine/Basement props never got re-culled */
}
for (const p of Object.values(itemPools)) worldRoot.attach(p);

// ground under everything
const groundMat = texDetail(new THREE.MeshStandardMaterial({ color: 0x67b24a, roughness: 1 }), 'grass');
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), groundMat); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.25; groundMat.polygonOffset = true; groundMat.polygonOffsetFactor = 2; groundMat.polygonOffsetUnits = 8; ground.receiveShadow = true; worldRoot.add(ground);

// =====================================================================
// Chunk views
// =====================================================================
const BIOME_COL = ['#6cb84a', '#4b9a3e', '#e8d293', '#a3a296', '#b99c74'];   /* cartoon: lush grass, warm sand and stone */
const BIOME_RGB = BIOME_COL.map((h) => { const c = new THREE.Color(h); return [c.r * 255, c.g * 255, c.b * 255]; });
const TREE_GREENS = ['#2f7d32', '#3a8a3a', '#2a6f3a', '#4a8f2f', '#356e2c'];
// one tree = trunk + two crowns merged into a single geometry with vertex colours (tinted per instance for variety)
const TREE_GEO = (() => {
  const part = (geo, y, rot, hex) => { geo.rotateY(rot); geo.translate(0, y, 0); const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; };
  const g = mergeGeometries([part(new THREE.CylinderGeometry(0.16, 0.22, 1.1, 8), 0.55, 0, '#6b4423'), part(new THREE.ConeGeometry(1.0, 2.4, 12), 1.75, 0, '#2f7d32'), part(new THREE.ConeGeometry(0.72, 1.7, 12), 2.75, 0.5, '#3f8f38')]);
  g.userData.keep = true; return g;
})();
const TREE_GEO2 = (() => {   /* broad-leaf: a trunk with a fork and a cloud of round leaf clumps */
  const part = (g0, x, y, z, hex) => { const geo = g0.index ? g0.toNonIndexed() : g0; geo.translate(x, y, z); const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); geo.deleteAttribute('uv'); return geo; };
  const fork = new THREE.CylinderGeometry(0.07, 0.1, 0.8, 5, 1, true); fork.rotateZ(0.5);
  const g = mergeGeometries([part(new THREE.CylinderGeometry(0.15, 0.24, 1.6, 7, 1, true), 0, 0.8, 0, '#6b4423'), part(fork, -0.25, 1.75, 0, '#6b4423'),
    part(new THREE.IcosahedronGeometry(1.0, 1), 0, 2.45, 0, '#3f8f38'), part(new THREE.IcosahedronGeometry(0.72, 1), 0.62, 2.1, 0.3, '#2f7d32'),
    part(new THREE.IcosahedronGeometry(0.66, 1), -0.5, 2.6, -0.3, '#4a9a3a')]);   /* ~300 triangles: thousands of these are on screen */
  g.userData.keep = true; return g;
})();
const TREE_MAT = keep(texDetail(swayMat(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85 }), 0.022, 0), 'bark', { tri: true, brownOnly: true }));   /* 🌲 bark grain + bumps */
// Ground texture: 8 px per tile. Wild land blends smoothly between biomes (bilinear across tile centres, including the
// neighbouring chunks' edge tiles so there are no seams) with grass speckle; owned land is stone paving with grout lines.
function paintGround(cv, d) {
  const PX = 8, N = CH * PX, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), img = g.createImageData(N, N), D = img.data;
  const ox = cv.ox, oy = cv.oy, owned = !!d.owner, hub = G.isHubChunk(cv.cx, cv.cy), m3 = (v) => ((v % 3) + 3) % 3;
  const road = G.isRoadChunk(cv.cx, cv.cy) ? (m3(cv.cx) === 2 ? 1 : 0) | (m3(cv.cy) === 2 ? 2 : 0) : 0;
  /* manhole covers painted on the road (tile coords of their centres, radius 0.36 tiles) */
  const HOLES = []; { const hh = (a, b) => G.hash2(cv.cx * 7 + a, cv.cy * 13 + b, 31);
    if (road & 1) for (const u of road & 2 ? [5] : [6, 24]) HOLES.push([hh(u, 9) < 0.5 ? 13 : 19, u]);
    if (road & 2) for (const u of road & 1 ? [5] : [6, 24]) HOLES.push([u, hh(u, 9) < 0.5 ? 13 : 19]);
    if ((road & 3) === 3) HOLES.push([16, 16]); }
  const bio = (lx, ly) => (lx >= 0 && ly >= 0 && lx < CH && ly < CH) ? cv.tiles.biome[ly * CH + lx] : G.tileInfo(ox + lx, oy + ly).biome;
  const B = []; for (let ly = -1; ly <= CH; ly++) { const row = []; for (let lx = -1; lx <= CH; lx++) row.push(BIOME_RGB[bio(lx, ly)]); B.push(row); }
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const o = (py * N + px) * 4, lx = px >> 3, ly = py >> 3, n = G.hash2(ox * PX + px, oy * PX + py, 5);
    let r, gg, b;
    const rd = road ? G.roadAt(cv.cx, cv.cy, lx, ly) : 0;
    if (rd === 2) {   /* 🛣️ asphalt with a dashed yellow centre line */
      const v = 66 + (n - 0.5) * 12 + (G.hash2(ox + lx, oy + ly, 77) - 0.5) * 6; r = v; gg = v + 2; b = v + 6;
      let mh = 9; for (const [mx, my] of HOLES) { const dd = Math.hypot((px + 0.5) / PX - mx, (py + 0.5) / PX - my); if (dd < mh) mh = dd; }
      if (mh < 0.4) { const ring = mh > 0.33, grid = ((px >> 1) + (py >> 1)) & 1; const w = ring ? 112 : 46 + grid * 14; r = w; gg = w + 1; b = w + 4; }
      const vert = road & 1, hor = road & 2, cxp = CH * PX / 2, both = vert && hor && G.roadAt(cv.cx, cv.cy, lx, 0) === 2 && G.roadAt(cv.cx, cv.cy, 0, ly) === 2;
      if (!both && ((vert && Math.abs(px + 0.5 - cxp) < 2.5 && ((py >> 4) & 1)) || (hor && Math.abs(py + 0.5 - cxp) < 2.5 && ((px >> 4) & 1)))) { r = 236; gg = 196; b = 60; }
    } else if (rd === 1) {   /* sidewalk slabs with a kerb line */
      const tint = (G.hash2(ox + lx, oy + ly, 98) - 0.5) * 12, edge = (px & 7) === 0 || (py & 7) === 0, base = 176 + tint + (n - 0.5) * 8 - (edge ? 28 : 0);
      r = base; gg = base + 2; b = base + 4;
    } else if (owned || hub) {
      // paving stones: each tile a slab with its own tint, darker grout at the edges
      const tint = (G.hash2(ox + lx, oy + ly, 99) - 0.5) * 16, edge = (px & 7) === 0 || (py & 7) === 0, base = (owned ? 158 : 168) + tint + (n - 0.5) * 10 - (edge ? 34 : 0);
      r = base; gg = base + 3; b = base + (owned ? 9 : 2);
      if (hub && !owned) { r += 14; gg += 6; b -= 8; }
    } else {
      const fx = (px + 0.5) / PX - 0.5, fy = (py + 0.5) / PX - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const a = B[y0 + 1][x0 + 1], bb = B[y0 + 1][x0 + 2], cc = B[y0 + 2][x0 + 1], dd = B[y0 + 2][x0 + 2];
      const mix = (k) => (a[k] * (1 - tx) + bb[k] * tx) * (1 - ty) + (cc[k] * (1 - tx) + dd[k] * tx) * ty;
      const speck = n > 0.93 ? 18 : n < 0.06 ? -16 : (n - 0.5) * 10;
      r = mix(0) + speck; gg = mix(1) + speck * 1.15; b = mix(2) + speck * 0.6;
      /* painted look: big soft patches, sunny yellow-green or deep green, that run across tiles and chunks */
      const wx = (ox * PX + px) / (PX * 9), wy = (oy * PX + py) / (PX * 9), pn = G.vnoise(wx, wy, 41) * 0.65 + G.vnoise(wx * 2.7, wy * 2.7, 42) * 0.35 - 0.5;
      if (gg > r + 15) { r += pn * 34; gg += pn * 26; b += pn * 4; }
    }
    const dep = cv.tiles.dep[ly * CH + lx];
    if (dep) { const k = DEP_RGB[dep - 1]; r = r * 0.6 + k[0] * 0.4; gg = gg * 0.6 + k[1] * 0.4; b = b * 0.6 + k[2] * 0.4; }
    D[o] = r; D[o + 1] = gg; D[o + 2] = b; D[o + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
const DEP_RGB = G.RAWS.map((k) => { const c = new THREE.Color(G.ITEMS[k].color); return [c.r * 255, c.g * 255, c.b * 255]; });
// bushes, grass tufts and flowers for one wild chunk (deterministic, so every player sees the same)
const bushGeo = keep(new THREE.IcosahedronGeometry(0.42, 1)), tuftGeo = keep(new THREE.ConeGeometry(0.07, 0.34, 3)), flowerGeo = keep(new THREE.IcosahedronGeometry(0.07, 0));
const bushMat = swayMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), 0.05, 0.4), tuftMat = swayMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), 0.32, 0.17), flowerMat = swayMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), 0.2, 0.5);
for (const m of [bushMat, tuftMat, flowerMat]) keep(m);
const FLOWER_COLS = ['#f87171', '#fde047', '#f9fafb', '#c084fc', '#fb923c'];
function groundCover(cv) {
  const bush = [], tuft = [], flower = [];
  for (let i = 0; i < 260; i++) {
    const x = G.hash2(cv.cx, cv.cy, 1000 + i) * CH, z = G.hash2(cv.cx, cv.cy, 2000 + i) * CH, ti = Math.floor(z) * CH + Math.floor(x), b = cv.tiles.biome[ti];
    if (cv.tiles.dep[ti] || b === 2 || b === 3 || G.roadAt(cv.cx, cv.cy, Math.floor(x), Math.floor(z))) continue;
    const r = G.hash2(cv.cx * 13 + i, cv.cy, 7);
    if (r < 0.08) bush.push([x, z, r]); else if (r < 0.85) tuft.push([x, z, r]); else if (b === 0) flower.push([x, z, r]);
  }
  const out = [];
  const make = (geo, mat, list, fn) => { if (!list.length) return; const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((p, i) => fn(m, i, ...p)); m.receiveShadow = true; out.push(m); };
  make(bushGeo, bushMat, bush, (m, i, x, z, r) => { const s = 0.7 + r * 4; m.setMatrixAt(i, M4(x, 0.22 * s, z, r * 3, r * 9, 0, s)); _c.set(TREE_GREENS[i % TREE_GREENS.length]).offsetHSL(0, 0, 0.04); m.setColorAt(i, _c); m.castShadow = qualityLevel >= 3; });
  make(tuftGeo, tuftMat, tuft, (m, i, x, z, r) => { m.setMatrixAt(i, M4(x, 0.15, z, (r - 0.5) * 0.4, r * 20, (r - 0.4) * 0.3, 0.8 + r * 0.6)); _c.set('#4f8f3a').offsetHSL((r - 0.5) * 0.04, 0, (r - 0.5) * 0.12); m.setColorAt(i, _c); });
  make(flowerGeo, flowerMat, flower, (m, i, x, z, r) => { m.setMatrixAt(i, M4(x, 0.2, z, 0, 0, 0, 1)); _c.set(FLOWER_COLS[Math.floor(r * 97) % FLOWER_COLS.length]); m.setColorAt(i, _c); });
  return out;
}
const depGeo = new THREE.DodecahedronGeometry(0.24), depMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.15 });
for (const g of [...Object.values(TOWER_GEO), ...Object.values(ITEM_GEO), depGeo]) keep(g);
for (const m of [...Object.values(TOWER_MATS), ...Object.values(FLOOR_MATS), ...BELT_MATS, basicWhite, depMat]) keep(m);
// 🌑 baked ambient occlusion: soft dark decals under every machine and along the foot of every tower wall. They give the
// grounded look of real-time AO (GTAO) for one draw call per tower, so the presets no longer need the GTAO pass (which
// draws the whole scene a second time).
const AO_TEX = canvasTex(96,96,(g,w) => {
  const r = g.createRadialGradient(w/2,w/2,0,w/2,w/2,w/2);
  r.addColorStop(0,'rgba(4,10,19,.86)'); r.addColorStop(.4,'rgba(4,10,19,.6)');
  r.addColorStop(.68,'rgba(4,10,19,.19)'); r.addColorStop(1,'rgba(4,10,19,0)');
  g.fillStyle=r; g.fillRect(0,0,w,w);
});
const AO_RIM_TEX = canvasTex(8, 64, (g, w, h) => { const r = g.createLinearGradient(0, h, 0, 0); r.addColorStop(0, 'rgba(0,0,0,0.42)'); r.addColorStop(0.35, 'rgba(0,0,0,0.16)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.clearRect(0, 0, w, h); g.fillStyle = r; g.fillRect(0, 0, w, h); });
for (const t of [AO_TEX, AO_RIM_TEX]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
const AO_MAT = keep(decal(new THREE.MeshBasicMaterial({ map: AO_TEX, transparent: true, depthWrite: false })));
const AO_RIM_MAT = keep(decal(new THREE.MeshBasicMaterial({ map: AO_RIM_TEX, transparent: true, depthWrite: false })));
const AO_GEO = keep(new THREE.PlaneGeometry(2.12, 2.12).rotateX(-Math.PI / 2));
const AO_RIM_GEO = keep((() => { const N = G.TOWER.size, w = 1.1, side = (ry, x, z) => new THREE.PlaneGeometry(N, w).rotateX(-Math.PI / 2).rotateY(ry).translate(x, 0, z);
  return mergeGeometries([side(0, 0, N / 2 - w / 2), side(Math.PI, 0, -N / 2 + w / 2), side(Math.PI / 2, N / 2 - w / 2, 0), side(-Math.PI / 2, -N / 2 + w / 2, 0)]); })());
// 🌲 ⚡ trees: one instanced mesh per kind per 4x4-chunk region (it was one per kind per chunk). Chunks register their trees
// with treeSet; dirty regions are rebuilt once per frame (treeRebuild), each with its own bounds so off-screen regions are culled.
const TREE_REGION = 4, treeRegs = new Map(), treeByChunk = new Map(); let treeDirty = false;
function treeSet(k, cx, cy, data) {
  const rk = Math.floor(cx / TREE_REGION) + ',' + Math.floor(cy / TREE_REGION);
  if (data && (data[0].c.length || data[1].c.length)) treeByChunk.set(k, { rk, data }); else if (!treeByChunk.delete(k)) return;
  let r = treeRegs.get(rk); if (!r) treeRegs.set(rk, (r = { meshes: [] })); r.dirty = true; treeDirty = true;
}
/* 🌄 far landscape: past the chunks the server streams (16 at most), out to the fog. The terrain is the same deterministic world
   (G.tileInfo biomes, G.roadAt roads), drawn cheaply: one vertex-coloured ground mesh per 8x8-chunk region (8 m cells, 2.5 cm
   under chunk ground and above the big ground plane) and a third of the trees, through the same region tree batches. Only with View distance > 120%.
   A chunk the server sends replaces its far version (its trees too: same treeSet key). */
const FAR_REG = 8, FAR_CELL = 8, farRegs = new Map(); let farAt = 0;
const FAR_MAT = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })), FAR_ROAD = new THREE.Color('#6b7280');
function farChunkTrees(cx, cy) {
  const spots = [];
  for (let i = 0; i < 40; i += 3) {
    const lx = Math.floor(G.hash2(cx, cy, 300 + i) * CH), ly = Math.floor(G.hash2(cx, cy, 500 + i) * CH), b = G.tileInfo(cx * CH + lx, cy * CH + ly).biome;
    if (G.roadAt(cx, cy, lx, ly) || b === 2 || (b !== 1 && G.hash2(lx, ly, 9) > 0.35)) continue; spots.push([lx + 0.5, ly + 0.5, b]);
  }
  if (!spots.length) return null; const kinds = [[], []]; for (const sp of spots) kinds[G.hash2(sp[0] * 5, sp[1] * 11, 23) < (sp[2] === 1 ? 0.2 : 0.55) ? 1 : 0].push(sp);
  return kinds.map((list, kd) => { const m = [], c = []; list.forEach(([x, z]) => { const r = G.hash2(x * 7, z * 3, 1), sc = (kd ? 0.7 : 0.75) + r * 0.8, k = 0.86 + G.hash2(x, z, 11) * 0.28; m.push(...M4(x + cx * CH, 0, z + cy * CH, 0, r * 6.28, 0, sc).elements); c.push(k * 0.96, k, k * 0.9); }); return { m, c }; });
}
function farGround(list) {
  const pos = [], col = [], n = CH / FAR_CELL, c = new THREE.Color();
  for (const [cx, cy] of list) {
    const hub = G.isHubChunk(cx, cy), roadC = G.isRoadChunk(cx, cy);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const lx = i * FAR_CELL, ly = j * FAR_CELL, mid = FAR_CELL / 2;
      let road = false; if (roadC) for (let q = 0; q < FAR_CELL && !road; q++) road = G.roadAt(cx, cy, lx + q, ly + mid) || G.roadAt(cx, cy, lx + mid, ly + q);
      c.set(road ? FAR_ROAD : BIOME_COL[hub ? 4 : G.tileInfo(cx * CH + lx + mid, cy * CH + ly + mid).biome]);
      const x0 = cx * CH + lx, z0 = cy * CH + ly, x1 = x0 + FAR_CELL, z1 = z0 + FAR_CELL;
      pos.push(x0, -0.025, z0, x0, -0.025, z1, x1, -0.025, z0, x1, -0.025, z0, x0, -0.025, z1, x1, -0.025, z1); for (let v = 0; v < 6; v++) col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, FAR_MAT); m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.far = true; return m;
}
function dropFarRegion(r) { worldRoot.remove(r.mesh); r.mesh.geometry.dispose(); for (const k of r.keys) if (!S.chunks.has(k)) treeSet(k, null); }
function updateFarTerrain(now) {
  if (now - farAt < 700) return; farAt = now;
  const on = (S.map || (GFX_NOW.view > 1.2 && !S.f)) && !S.inMine && !S.inBsm;
  const want = new Map();
  if (on) { const [pcx, pcy] = G.chunkOf(S.cam.tx, S.cam.ty), fogLim = S.map ? FOG_WORLD.far : FOG_FAR, RF = Math.min(44, Math.ceil(fogLim / CH) + 2);
    for (let cy = pcy - RF; cy <= pcy + RF; cy++) for (let cx = pcx - RF; cx <= pcx + RF; cx++) { const k = G.ck(cx, cy); if (S.chunks.has(k)) continue;   /* queued chunks keep their far ground until they are built (it sits 2.5 cm under real ground) */
      const rk = Math.floor(cx / FAR_REG) + ',' + Math.floor(cy / FAR_REG); let L = want.get(rk); if (!L) want.set(rk, (L = [])); L.push([cx, cy]); } }
  for (const [rk, r] of farRegs) if (!want.has(rk)) { dropFarRegion(r); farRegs.delete(rk); }
  let built = 0;
  for (const [rk, list] of want) {
    const sig = list.length + ':' + list[0] + ':' + list[list.length - 1] + ':' + list.reduce((a, [x, y]) => a + x * 31 + y * 17, 0); let r = farRegs.get(rk); if (r && r.sig === sig) continue;
    if (built++ >= 6) { farAt = now - 600; continue; }   /* a few regions a tick: no hitch when it all appears */
    const keys = list.map(([x, y]) => G.ck(x, y)); if (r) { worldRoot.remove(r.mesh); r.mesh.geometry.dispose(); for (const k of r.keys) if (!keys.includes(k) && !S.chunks.has(k)) treeSet(k, null); }
    r = { sig, keys, mesh: farGround(list) }; worldRoot.add(r.mesh); r.mesh.updateMatrix(); farRegs.set(rk, r);
    for (const [cx, cy] of list) treeSet(G.ck(cx, cy), farChunkTrees(cx, cy));
  }
}
function treeRebuild() {
  if (!treeDirty) return; treeDirty = false;
  for (const [rk, r] of treeRegs) {
    if (!r.dirty) continue; r.dirty = false; for (const m of r.meshes) { worldRoot.remove(m); m.dispose(); } r.meshes = [];
    const all = [{ m: [], c: [] }, { m: [], c: [] }];
    for (const [tk, e] of treeByChunk) if (e.rk === rk && tk !== SOLOV.clear /* 🤖 FUN-I: no trees in a solo raid's plot */) for (let kd = 0; kd < 2; kd++) { const d = e.data[kd]; if (!d) continue; for (const v of d.m) all[kd].m.push(v); for (const v of d.c) all[kd].c.push(v); }
    all.forEach((d, kd) => { const n = d.c.length / 3; if (!n) return;
      const im = new THREE.InstancedMesh(kd ? TREE_GEO2 : TREE_GEO, TREE_MAT, n); im.instanceMatrix.array.set(d.m); im.setColorAt(0, _c); im.instanceColor.array.set(d.c);
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.castShadow = true; im.computeBoundingSphere(); worldRoot.add(im); r.meshes.push(im); });
    if (!r.meshes.length) treeRegs.delete(rk);
  }
}
const hubs = new Map(); // districtKey -> {group}
const tileCache = new Map();
function cachedTiles(k, cx, cy) {
  let t = tileCache.get(k);
  if (!t) { t = G.chunkTiles(cx, cy); tileCache.set(k, t); if (tileCache.size > 300) tileCache.delete(tileCache.keys().next().value); }
  return t;
}
// Chunks arrive in bursts when you cross a border; build them a couple per frame to avoid hitches.
const chunkQueue = new Map();
function pumpChunkQueue(budgetMs) {
  const t0 = performance.now();
  // nearest first
  const items = [...chunkQueue.values()].sort((a, b) => chunkDist(a.k) - chunkDist(b.k));
  for (const d of items) {
    chunkQueue.delete(d.k);
    setChunk(d);
    if (performance.now() - t0 > budgetMs) break;
  }
}
function chunkDist(k) { const [cx, cy] = G.parseCk(k), rx = S.map ? S.map.x : S.x, ry = S.map ? S.map.y : S.y; return Math.hypot(cx * CH + 16 - rx, cy * CH + 16 - ry); }
class ChunkView {
  constructor(data) {
    this.k = data.k; [this.cx, this.cy] = G.parseCk(data.k);
    this.ox = this.cx * CH; this.oy = this.cy * CH;
    this.group = new THREE.Group(); this.group.position.set(this.ox, 0, this.oy); worldRoot.add(this.group);
    this.dyn = new THREE.Group(); this.group.add(this.dyn);
    this.tiles = cachedTiles(this.k, this.cx, this.cy);
    this.parts = [];
    this.setData(data);
    if (G.isHubChunk(this.cx, this.cy)) ensureHub(...G.districtOfChunk(this.cx, this.cy));
  }
  // Most chunk updates only change machines (buying, upgrading, configuring). Those rebuild just the machine meshes;
  // the terrain, tower shell and signs are rebuilt only when the owner/floors/vault change (or `force`, for borders).
  setData(d, force) {
    this.data = d; this.owner = d.owner; this.machines = d.machines || []; this.vault = d.vault || null;
    const sig = JSON.stringify([d.owner, d.floors || 0, d.vault || null, !!d.lite]); this.lite = !!d.lite;
    if (force || sig !== this.staticSig) { this.staticSig = sig; this.buildStatic(d); }
    else { for (const p of this.parts) { p.mesh.removeFromParent(); p.mesh.dispose(); } this.parts = []; for (const sg of this.oreSigns || []) sg.removeFromParent(); }
    this.buildMachines();
  }
  buildStatic(d) {
    for (const p of this.parts) { p.mesh.removeFromParent(); p.mesh.dispose(); }   // machine meshes live outside dyn
    this.near = undefined; this.nearOnly = []; this.detailShell = undefined;
    disposeTree(this.dyn); this.dyn.clear(); this.parts = []; this.shell = null; this.lines = null; this.texture = null; this.vaultGroup = this.roof = this.coreParts = null;
    // terrain texture
    const c = paintGround(this, d);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAX_ANISO;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(CH, CH), texDetail(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }), d.owner || G.isHubChunk(this.cx, this.cy) ? 'concrete' : 'grass', { road: G.isRoadChunk(this.cx, this.cy) ? (((this.cx % 3) + 3) % 3 === 2 ? 1 : 0) | (((this.cy % 3) + 3) % 3 === 2 ? 2 : 0) : 0 }));
    plane.rotation.x = -Math.PI / 2; plane.position.set(CH / 2, 0, CH / 2); plane.receiveShadow = true; this.dyn.add(plane);
    this.texture = tex;
    // deposits as rock clusters
    let nd = 0; for (const v of this.tiles.dep) if (v) nd++;
    if (nd) {
      const dm = new THREE.InstancedMesh(depGeo, depMat, nd * 2); let n = 0;
      for (let i = 0; i < this.tiles.dep.length; i++) {
        const v = this.tiles.dep[i]; if (!v) continue;
        const lx = i % CH, ly = (i / CH) | 0; _c.set(G.ITEMS[G.RAWS[v - 1]].color);
        for (let k = 0; k < 2; k++) {
          const fr = G.hash2(this.ox + lx, this.oy + ly, 7 + k);
          dm.setMatrixAt(n, M4(lx + 0.25 + 0.5 * fr, 0.06, ly + 0.25 + 0.5 * G.hash2(lx, ly, 3 + k), fr * 3, fr * 5, 0, 0.5 + fr * 0.5)); dm.setColorAt(n, _c); n++;
        }
      }
      dm.count = n; dm.castShadow = true; dm.receiveShadow = true; this.dyn.add(dm);
    }
    // trees on wild land
    let treeData = null;   /* ⚡ trees are drawn by region batches (treeSet), not per chunk */
    if (!d.owner && !G.isHubChunk(this.cx, this.cy)) {
      const spots = [];
      for (let i = 0; i < 40; i++) {
        const lx = Math.floor(G.hash2(this.cx, this.cy, 300 + i) * CH), ly = Math.floor(G.hash2(this.cx, this.cy, 500 + i) * CH), ti = ly * CH + lx;
        const b = this.tiles.biome[ti]; if (G.roadAt(this.cx, this.cy, lx, ly) || this.tiles.dep[ti] || b === 2 || (b !== 1 && G.hash2(lx, ly, 9) > 0.35) || spots.some((q) => q[0] === lx + 0.5 && q[1] === ly + 0.5)) continue; spots.push([lx + 0.5, ly + 0.5, b]);
      }
      if (spots.length) {
        /* pines in the forest biome, mostly broad-leaf trees elsewhere: one instanced mesh per kind (1 draw call each) */
        const kinds = [[], []]; for (const sp of spots) kinds[G.hash2(sp[0] * 5, sp[1] * 11, 23) < (sp[2] === 1 ? 0.2 : 0.55) ? 1 : 0].push(sp);
        treeData = kinds.map((list, kd) => { const m = [], c = [];
          list.forEach(([x, z]) => {
            const r = G.hash2(x * 7, z * 3, 1), sc = (kd ? 0.7 : 0.75) + r * 0.8, k = 0.86 + G.hash2(x, z, 11) * 0.28;
            m.push(...M4(x + this.ox, 0, z + this.oy, 0, r * 6.28, 0, sc).elements); c.push(k * 0.96, k, k * 0.9);
          });
          return { m, c }; });
      }
    }
    treeSet(this.k, this.cx, this.cy, treeData);
    // ground cover on wild land: bushes, grass tufts and a few flowers (cheap: no shadows; skipped on Low)
    this.cover = null; if (!d.owner && !d.lite && !G.isHubChunk(this.cx, this.cy) && qualityLevel > 0) { const gc = groundCover(this); if (gc.length) { this.dyn.add(...gc); this.cover = gc; this.coverOn = true; } }
    this.streetSpots = !d.lite && qualityLevel > 0 ? (G.isRoadChunk(this.cx, this.cy) ? streetSpots(this) : d.vault ? yardSpots(G.footOf([this.cx, this.cy])) : null) : null;   /* 🏭 towers get a factory yard */ streetProps.delete(this.k); streetAt = 0;
    // ownership border + label
    if (d.owner) {
      const edge = glow(d.owner.color, 1.6), strips = [];   // one merged mesh (it used to be four)
      for (const [dx, dy, x, z, sx, sz] of [[0, -1, CH / 2, 0.05, CH, 0.12], [0, 1, CH / 2, CH - 0.05, CH, 0.12], [-1, 0, 0.05, CH / 2, 0.12, CH - 0.24], [1, 0, CH - 0.05, CH / 2, 0.12, CH - 0.24]]) {
        const nb = S.chunks.get(G.ck(this.cx + dx, this.cy + dy));
        if (nb && nb.owner && nb.owner.id === d.owner.id) continue;
        const gq = boxRaw(sx, 0.08, sz); gq.translate(x, 0.05, z); strips.push(gq);
      }
      if (strips.length) { const e = new THREE.Mesh(mergeGeometries(strips), decalOf(edge)); for (const gq of strips) gq.dispose(); this.dyn.add(e); }
    }
    this.floorGroups = []; this.foot = null; this.floors = d.floors || 0;
    if (this.vault) this.buildVault(d.owner);
    if (this.floors) this.buildBuilding(d.owner, this.floors);
  }
  // Machines: ONE instanced mesh per (kind, level, model part) for the whole tower, instances sorted by floor. A 49-floor tower
  // is ~25 draw calls instead of ~1,500. The cut-away shortens each mesh's count (like the shell), animation only touches the
  // floors you can see, and towers far away hide their machines entirely (see setNear / visibleFloors).
  buildMachines() {
    const prev = this.machineMap, now = performance.now(); this.pops ??= new Map();
    if (!this.machineGroup) { this.machineGroup = new THREE.Group(); this.group.add(this.machineGroup); }
    const byKey = {}, nf = Math.max(1, this.floors || 1);
    const FT = G.footOf([this.cx, this.cy]), varOf = (m) => { if (m.k !== 'belt') return ''; const sl = G.slotAt(FT, m.x, m.y); return (sl && BELT_VARIANT[sl.at]) || ''; };
    for (const m of this.machines) { const key = m.k + '|' + G.levelOf(m) + '|' + varOf(m); (byKey[key] = byKey[key] || []).push(m); }
    for (const [key, list] of Object.entries(byKey)) {
      const [k, ls, vr] = key.split('|');
      list.sort((a, b) => (a.f || 0) - (b.f || 0));
      const cum = new Int32Array(nf + 2); for (const m of list) cum[Math.min(nf, (m.f || 0)) + 1]++; for (let f = 1; f < cum.length; f++) cum[f] += cum[f - 1];
      for (const part of modelFor(k, +ls, vr)) {
        const mesh = new THREE.InstancedMesh(part.geo, part.mat, list.length); mesh.castShadow = !part.mat.transparent && !!this.owner && this.owner.id === S.myId; mesh.receiveShadow = true;
        mesh.boundingSphere = new THREE.Sphere();   /* culled by a sphere around the floors being drawn (set in writeMatrices), never by stale instance bounds */
        if (part.tint) mesh.setColorAt(0, _c.set('#ffffff'));
        const entry = { mesh, part, list, cum }; this.parts.push(entry); this.machineGroup.add(mesh);
      }
    }
    if (this.machines.length) {   /* 🌑 baked contact shadows under every machine (one draw call per tower) */
      const list = [...this.machines].sort((a, b) => (a.f || 0) - (b.f || 0)), cum = new Int32Array(nf + 2); for (const m of list) cum[Math.min(nf, (m.f || 0)) + 1]++; for (let f = 1; f < cum.length; f++) cum[f] += cum[f - 1];
      const mesh = new THREE.InstancedMesh(AO_GEO, AO_MAT, list.length); mesh.boundingSphere = new THREE.Sphere(); mesh.renderOrder = 1;
      this.parts.push({ mesh, part: { geo: AO_GEO, mat: AO_MAT, m: new THREE.Matrix4().makeTranslation(0, 0.025, 0) }, list, cum }); this.machineGroup.add(mesh);
    }
    this.buildLineVisuals(); this.vis = this.computeVis(); for (const e of this.parts) this.writeMatrices(e, performance.now() / 1000);
    if (this.machineGroup && padOwned(this.owner)) this.machineGroup.visible = false;
    this.oreSigns = [];   /* no sign over the droppers: the line's console header says ore, value, Mk and income */
    this.machineMap = new Map(this.machines.map((m) => [m.x + ',' + m.y + ',' + (m.f || 0), m]));
    if (prev) for (const [key, m] of this.machineMap) {   // what's new or upgraded since the last update?
      const o = prev.get(key), h = (m.f || 0) * G.TOWER.FH + 0.45;
      if (!o || o.k !== m.k) { this.pops.set(key, { t0: now, kind: 'new' }); if (m.k !== 'belt' || !o) burstWorld(m.x + 0.5, m.y + 0.5, '#e7e5e4', m.k === 'belt' ? 3 : 10, h); }
      else if (G.levelOf(m) > G.levelOf(o)) { this.pops.set(key, { t0: now, kind: 'up' }); burstWorld(m.x + 0.5, m.y + 0.5, G.TIER_COLORS[Math.min(G.levelOf(m), G.TIER_COLORS.length - 1)], 14, h); }
    }
    if (this.pops.size) for (const e of this.parts) this.writeMatrices(e, performance.now() / 1000);
    vips.shinyDecor(this);   /* ✨ rainbow band on Shiny droppers (public/vip.js) */
  }
  // The Tower Core: a glowing reactor in the middle of the ground floor. Offline earnings wait here, the lever is Overdrive,
  // and the purple ring on its side is the portal to your mine.
  buildVault(owner) {
    const v = this.vault, grp = new THREE.Group(); grp.position.set(v.cx - this.ox, 0, v.cy - this.oy);
    const mine = owner.id === S.myId, ring = glow(owner.color, 2);
    const base = new THREE.Mesh(cyl(1.25, 1.45, 0.4, 24), std('#1e293b', { metal: 0.7, rough: 0.3 })); base.position.y = 0.2; base.castShadow = base.receiveShadow = true;
    const trimR = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.06, 6, 40), ring); trimR.rotation.x = Math.PI / 2; trimR.position.y = 0.42;
    const glass = new THREE.Mesh(cyl(0.7, 0.7, 2.2, 20, 1), std('#a5f3fc', { emissive: '#22d3ee', ei: 0.3, opacity: 0.25 })); glass.position.y = 1.5;
    const cap = new THREE.Mesh(cyl(0.85, 0.75, 0.25, 20), std('#334155', { metal: 0.8, rough: 0.25 })); cap.position.y = 2.7; cap.castShadow = true;
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), glow('#67e8f9', 2.4)); core.position.y = 1.5; core.userData.core = true;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.05, 6, 32), glow('#fde047', 2)); halo.position.y = 1.5; halo.userData.halo = true;
    const coins = new THREE.Mesh(cyl(0.5, 0.6, 0.3, 16), std('#ffd23f', { metal: 0.9, rough: 0.2, emissive: '#b45309', ei: 0.4 })); coins.position.set(0, 0.55, 0); coins.userData.coins = true; coins.visible = false;
    const lever = new THREE.Group(); lever.position.set(1.15, 0.4, 0.6);
    const lpost = new THREE.Mesh(box(0.22, 0.5, 0.22), std('#475569', { metal: 0.6 })); lpost.position.y = 0.25;
    const arm = new THREE.Mesh(box(0.08, 0.7, 0.08), std('#cbd5e1', { metal: 0.8 })); arm.position.y = 0.65; arm.rotation.z = -0.5;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), glow('#ef4444', 2)); knob.position.set(0.17, 0.95, 0); knob.userData.knob = true;
    lever.add(lpost, arm, knob);
    const portal = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.12, 8, 24), glow('#a78bfa', 2.5)); portal.position.set(-2.2, 1, 0); portal.rotation.y = Math.PI / 2; portal.userData.spin2 = true;
    const nm = textSprite(`${owner.name}${owner.online ? '' : ' 💤'}`, { color: owner.color, size: 72, scale: 1.2 }); nm.position.y = 4.4;
    grp.add(base, trimR, glass, cap, core, halo, coins, lever, portal, nm);
    if (mine) { const lb = textSprite('⛏️ Mine portal', { color: '#ddd6fe', size: 48, scale: 0.7 }); lb.position.set(-2.2, 2.2, 0); grp.add(lb); }
    this.coreParts = { core, halo, coins, knob, mine, grp, labelKey: '' };
    this.vaultGroup = grp; if (S.me && S.me.padsProto) grp.visible = false; this.dyn.add(grp);
  }
  // The plot itself: a glass tower, 24x24 per floor, with a front door on the ground floor and an elevator.
  // The plot itself: a glass tower, 24x24 per floor, up to 250 floors in sets of 50. Every repeated part (slabs, walls,
  // posts, trim, elevator pads) is one InstancedMesh ordered by floor, so the cut-away just shortens the instance count.
  // Each 50-floor set gets its own glass tint and trim colour, so you can read a tower's progress from far away.
  buildBuilding(owner, floors) {
    const F = G.footOf([this.cx, this.cy]), FH = G.TOWER.FH, N = G.TOWER.size, ox = F.x0 - this.ox, oz = F.y0 - this.oy, cx = ox + N / 2, cz = oz + N / 2;
    this.foot = F; this.shell = [];
    // Floor themes: every ore family (5 floors) tints its floors, glass and neon trim in that ore's colour, so a tower shows
    // how high it has climbed from the outside, and every new family feels like a new place inside.
    const H = FH - 0.2, trim = glow(owner.color, 1.6), frame = TOWER_MATS.frame;
    const setOf = () => Math.min(G.ERA_SETS.length - 1, owner.asc || 0);
    const padTint = !!(S.me && S.me.padsProto && window.PADS && window.PADS.floorMeta && window.PADS.THEMES);
    const themeOf = (f) => {
      if (padTint) {
        const th = window.PADS.THEMES[window.PADS.floorMeta(f).themeId];
        if (th && th.accent) return th.accent;
      }
      return G.ITEMS[G.oreOfFloor(G.absF(owner.asc, Math.floor(f / 5) * 5))].color;
    };
    // tower cosmetics (Style menu): glass / neon trim / floor colours override the floor-set theme
    const tc = owner.tc || {}, TC = (s) => (tc[s] && G.COS[tc[s]]) || null, cG = TC('glass'), cT = TC('trim'), cF = TC('floor');
    const glassCol = (f) => (cG ? tcPatCol(cG, f, floors, _c).lerp(THEME_GLASS, 0.12) : _c.set(themeOf(f)).lerp(THEME_GLASS, padTint ? 0.45 : 0.6)), trimCol = (f) => (cT ? tcPatCol(cT, f, floors, _c) : _c.set(themeOf(f))), floorCol = (f) => (cF ? tcPatCol(cF, f, floors, _c).lerp(THEME_WHITE, cF.shine ? 0.25 : 0.45) : _c.set(themeOf(f)).lerp(THEME_WHITE, 0.72));
    this.tcAnim = [cG && cG.anim && { names: ['wallN', 'wallS', 'wallEW'], c: cG, lerp: THEME_GLASS, k: 0.12 }, cT && cT.anim && { names: ['bandX', 'bandZ'], c: cT }, cF && cF.anim && { names: ['slab'], c: cF, lerp: THEME_WHITE, k: 0.3 }].filter(Boolean);
    const medTier = (f) => +((owner.med || '')[f] || 0), medalCol = (f) => _c.set(G.MEDALS[Math.max(0, medTier(f) - 1)].col);
    this.decorAnim = [];
    // per floor list of [geometry key, x, y, z, colour fn]
    const parts = {
      slab: { geo: TOWER_GEO.slab, mat: FLOOR_MATS.upper, per: [[cx, 0, cz]], from: 1, shadow: true, col: floorCol },
      wallN: { geo: TOWER_GEO.wallX, mat: cG ? TOWER_MATS.glassTint : TOWER_MATS.glass, per: [[cx, 0.1 + H / 2, oz]], col: glassCol },
      wallS: { geo: TOWER_GEO.wallX, mat: cG ? TOWER_MATS.glassTint : TOWER_MATS.glass, per: [[cx, 0.1 + H / 2, oz + N]], from: 1, col: glassCol },
      wallEW: { geo: TOWER_GEO.wallZ, mat: cG ? TOWER_MATS.glassTint : TOWER_MATS.glass, per: [[ox, 0.1 + H / 2, cz], [ox + N, 0.1 + H / 2, cz]], col: glassCol },
      post: { geo: TOWER_GEO.post, mat: frame, per: [[ox, FH / 2, oz], [ox + N, FH / 2, oz], [ox, FH / 2, oz + N], [ox + N, FH / 2, oz + N], [cx, FH / 2, oz], [cx, FH / 2, oz + N], [ox, FH / 2, cz], [ox + N, FH / 2, cz]], shadow: true },
      bandX: { geo: TOWER_GEO.bandX, mat: TOWER_MATS.band, per: [[cx, FH - 0.08, oz], [cx, FH - 0.08, oz + N]], col: trimCol },
      bandZ: { geo: TOWER_GEO.bandZ, mat: TOWER_MATS.band, per: [[ox, FH - 0.08, cz], [ox + N, FH - 0.08, cz]], col: trimCol },
      medal: { geo: MEDAL_GEO, mat: MEDAL_MAT, per: [[cx, FH * 0.5, oz - 0.95], [ox - 0.95, FH * 0.5, cz], [ox + N + 0.95, FH * 0.5, cz]], col: medalCol, skip: (f) => !medTier(f) },
      mTrimX: { geo: MASTERY_GEO.trimX, mat: MASTERY_MATS.trim, per: [[cx, 0.26, oz - 0.14], [cx, 0.26, oz + N + 0.14]], col: medalCol, skip: (f) => !medTier(f) },
      mTrimZ: { geo: MASTERY_GEO.trimZ, mat: MASTERY_MATS.trim, per: [[ox - 0.14, 0.26, cz], [ox + N + 0.14, 0.26, cz]], col: medalCol, skip: (f) => !medTier(f) },
      pedBase: { geo: MASTERY_GEO.pedBase, mat: MASTERY_MATS.pedBase, per: [[ox + N - 2.2, 0.45, oz + 2.0]], skip: (f) => !medTier(f) },
      pedGem: { geo: MASTERY_GEO.pedGem, mat: MASTERY_MATS.pedGem, per: [[ox + N - 2.2, 1.35, oz + 2.0]], col: medalCol, skip: (f) => !medTier(f) },
      pedHalo: { geo: MASTERY_GEO.pedHalo, mat: MASTERY_MATS.pedHalo, per: [[ox + N - 2.2, 1.35, oz + 2.0]], col: medalCol, skip: (f) => medTier(f) < 3 },
      pad: { geo: TOWER_GEO.pad, mat: TOWER_MATS.pad, per: [[F.elev.x - this.ox + 1, 0.14, F.elev.y - this.oy + 1]] },
      ceil: { geo: CEIL_GEO, mat: CEIL_MAT, per: [[cx, FH - 0.125, cz]], top: true },
      aoRim: { geo: AO_RIM_GEO, mat: AO_RIM_MAT, per: [[cx, 0.125, cz]] },   /* 🌑 baked AO along the foot of the walls */
    };
    // everything detailed goes in detailGroup; far away the tower is drawn as one block (farShell) instead
    this.detailGroup = new THREE.Group(); this.dyn.add(this.detailGroup);
    { const gq = new THREE.BoxGeometry(N, floors * FH, N), uv = gq.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * floors);
      this.farShell = new THREE.Mesh(gq, farShellMat(setOf(floors - 1))); this.farShell.position.set(cx, (floors * FH) / 2, cz); this.farShell.visible = false; this.dyn.add(this.farShell); }
    for (const [name, P] of Object.entries(parts)) {
      const from = P.from || 0, n = Math.max(0, floors - from) * P.per.length; if (!n || (P.skip && !/[1-9]/.test(owner.med || ''))) continue;
      const mesh = new THREE.InstancedMesh(P.geo, P.mat, n); mesh.castShadow = !!P.shadow; mesh.receiveShadow = name === 'slab';
      let i = 0;
      for (let f = from; f < floors; f++) for (const [x, y, z] of P.per) { _m.makeTranslation(x, f * FH + y, z); if (P.skip && P.skip(f)) _m.elements[0] = _m.elements[5] = _m.elements[10] = 0; mesh.setMatrixAt(i, _m); if (P.col) mesh.setColorAt(i, P.col(f)); i++; }
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere(); this.detailGroup.add(mesh);
      this.shell.push({ mesh, from, per: P.per.length, name, top: !!P.top });
    }
    // floor tile lines: one geometry for the whole tower, drawn up to the cut-away
    const pts = [];
    for (let f = 0; f < floors; f++) { const y = f * FH + 0.115; for (let i = 0; i <= N; i += 2) pts.push(ox + i, y, oz, ox + i, y, oz + N, ox, y, oz + i, ox + N, y, oz + i); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); lg.computeBoundingSphere();
    this.lines = new THREE.LineSegments(lg, TOWER_MATS.lines); this.nearOnly = []; this.linesPerFloor = pts.length / 3 / floors; this.detailGroup.add(this.lines);
    // ground floor: its own slab, the door gap, the welcome mat and the name sign
    const g0 = new THREE.Group(); this.detailGroup.add(g0); this.nearOnly.push(this.lines);
    const slab0 = new THREE.Mesh(TOWER_GEO.slab, FLOOR_MATS.ground); slab0.position.set(cx, 0, cz); slab0.receiveShadow = true; g0.add(slab0);
    const dl = F.doorX0 - F.x0, dr = F.doorX1 - F.x0;
    for (const [x, w] of [[ox + dl / 2, dl], [ox + (dr + N) / 2, N - dr]]) { const m = new THREE.Mesh(box(w, H, 0.12), TOWER_MATS.glass0); m.position.set(x, 0.1 + H / 2, oz + N); g0.add(m); }
    const head = new THREE.Mesh(box(dr - dl, 0.5, 0.3), trim); head.position.set(ox + (dl + dr) / 2, FH - 0.3, oz + N); g0.add(head);
    const mat = new THREE.Mesh(box(dr - dl, 0.04, 1.6), glowDecal(owner.color, 0.8)); mat.position.set(ox + (dl + dr) / 2, 0.13, oz + N + 0.4); g0.add(mat);
    const stars = !owner.asc ? '' : owner.asc <= 5 ? ' ' + '⭐'.repeat(owner.asc) : ` ⭐×${owner.asc}`;
    const starBadge = owner.star ? ` · ${'★'.repeat(owner.star)}` : '';
    const cSg = TC('sign'), sign = textSprite(`${cSg && cSg.icon ? cSg.icon + ' ' : ''}${owner.name}'s Tower${starBadge}${stars}${owner.online ? '' : ' 💤'}`, { color: cSg ? cSg.col : owner.color, size: 64, scale: 1.3, bg: cSg ? (cSg.bg ? cSg.bg + 'd9' : 'rgba(10,10,20,.75)') : undefined }); sign.position.set(ox + (dl + dr) / 2, FH + 0.6, oz + N + 0.3); this.dyn.add(sign);
    // empty groups per floor for the machines (so upper floors can be cut away)
    for (let f = 0; f < floors; f++) { const g = new THREE.Group(); g.visible = false; this.floorGroups[f] = g; this.dyn.add(g); }
    // elevator shaft through every floor + roof
    const ex = F.elev.x - this.ox + 1, ez = F.elev.y - this.oy + 1;
    const shaft = new THREE.Mesh(cyl(1.05, 1.05, floors * FH, 20, 1), std('#67e8f9', { emissive: '#22d3ee', ei: 0.4, opacity: 0.12 })); shaft.position.set(ex, (floors * FH) / 2, ez); this.detailGroup.add(shaft);
    const roofG = new THREE.Group(); this.roof = roofG; this.dyn.add(roofG);
    const roof = new THREE.Mesh(box(N + 0.6, 0.35, N + 0.6), frame); roof.position.set(cx, floors * FH + 0.1, cz); roof.castShadow = true; roofG.add(roof);
    const topCol = padTint ? themeOf(floors - 1) : (G.ERA_SETS[setOf(floors - 1)].trim || owner.color);
    const cB = TC('beacon'), cR = TC('roof'), cBn = TC('banner');
    const beacon = makeBeacon(cB, (0.5 + Math.min(8, owner.asc || 0) * 0.25) * (cB ? cB.size || 1 : 1), cB ? cB.col : topCol); beacon.position.set(cx, floors * FH + 1.2, cz); beacon.userData.pulse = !(cB && cB.kind === 'skybeam'); roofG.add(beacon);
    if (cR) { roofG.add(makeRoof(cR, cx, floors * FH + 0.27, cz)); beacon.position.y += cR.kind === 3 ? 0 : 0.2; if (cR.kind !== 3 && cR.kind !== 6) beacon.position.x += 9; }
    { const cL = TC('lights'); if (cL) roofG.add(makeLights(cL, cx, floors * FH + 0.28, cz, N)); }
    if (cBn && floors >= 2) for (const bx of [ox + 2.4, ox + N - 2.4]) {   // two banners hanging on the front, above the door
      const h = Math.min(9, floors * FH - 4), b = new THREE.Group(); b.position.set(bx, floors * FH - 0.6 - h / 2, oz + N + 0.24);
      const bp = cBn.pat, royal = bp === 1 || bp === 'royal', cl = (c) => std(c, { rough: 0.8 });
      if (bp === 'split') { for (const [sx, c] of [[-0.375, cBn.col], [0.375, cBn.col2]]) { const p = new THREE.Mesh(box(0.75, h, 0.05), cl(c)); p.position.x = sx; b.add(p); } }
      else if (bp === 'stripes') { [cBn.col, cBn.col2, cBn.col].forEach((c, i) => { const p = new THREE.Mesh(box(1.5, h / 3, 0.05), cl(c)); p.position.y = h / 3 - (i * h) / 3; b.add(p); }); }
      else { const main = new THREE.Mesh(box(1.5, h, 0.05), cl(cBn.col)); b.add(main); if (cBn.anim) main.userData.rainbow = true;
        if (bp === 'emblem') { const e = new THREE.Mesh(cyl(0.5, 0.5, 0.06, 24), glow(cBn.col2, 1.4)); e.rotation.x = Math.PI / 2; e.position.set(0, h / 2 - 1.3, 0.065); b.add(e); } }
      for (const sx of [-0.8, 0.8]) { const e = new THREE.Mesh(box(0.12, h, 0.07), std(royal ? '#fbbf24' : cBn.col3 || cBn.col2 || '#fbbf24', { metal: royal ? 0.8 : 0.1, rough: 0.4 })); e.position.x = sx; b.add(e); }
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.9, 3), std(cBn.col, { rough: 0.8 })); tip.rotation.z = Math.PI; tip.position.y = -h / 2 - 0.4; tip.scale.z = 0.07; b.add(tip);
      this.dyn.add(b); this.signParts = (this.signParts || []).concat(b);
    }
    const tag = textSprite(`🏙️ ${owner.name} · ${floors} floor${floors > 1 ? 's' : ''}${stars}`, { color: '#fde68a', size: 60, scale: 1.6 + Math.min(2.5, floors / 60) }); tag.position.set(cx, floors * FH + 2.4 + Math.min(6, floors / 25), cz); roofG.add(tag);
  }
  // animated tower cosmetics: recolour the affected shell parts a few times a second; spin and recolour roof pieces
  tickTowerCos(t) {
    if (this.roof) this.roof.traverse((o) => { const u = o.userData; if (u.spinYa) o.rotation.y = u.spinYa[0] + t * u.spinYa[1]; if (u.sweepX) o.rotation.x = u.sweepX[0] + u.sweepX[1] * Math.sin(t * u.sweepX[2] + u.sweepX[3]); if (u.flicker) o.scale.set(1 - Math.sin(t * 11 * u.flicker) * 0.08, 1 + Math.sin(t * 13 * u.flicker) * 0.18, 1 - Math.sin(t * 11 * u.flicker) * 0.08); if (u.beamRainbow !== undefined) o.material.color.setHSL((t * 0.12 + u.beamRainbow) % 1, 0.9, 0.6); if (u.spinY && o !== this.roof) o.rotation.y = t * u.spinY; if (u.spinX) o.rotation.x = t * u.spinX; if (u.spinZ) o.rotation.z = t * u.spinZ; if (u.blink) o.visible = Math.sin(t * 4) > -0.3; if (u.rainbow && ((t * 8) | 0) !== u.rt) { u.rt = (t * 8) | 0; o.material = glow(`hsl(${(Math.floor(t * 6) % 36) * 10}, 100%, 60%)`, 3); } });
    if (this.signParts) for (const b of this.signParts) for (const o of b.children) if (o.userData.rainbow && ((t * 8) | 0) !== o.userData.rt) { o.userData.rt = (t * 8) | 0; o.material = std(`hsl(${(Math.floor(t * 6) % 36) * 10}, 90%, 55%)`, { rough: 0.8 }); }
    if (this.shell && this.foot && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const pg = this.shell.find((e) => e.name === 'pedGem');
      if (pg && pg.mesh.count) {
        const px = this.foot.x0 - this.ox + G.TOWER.size - 2.2, pz = this.foot.y0 - this.oy + 2.0, med = (this.owner && this.owner.med) || '';
        for (let f = 0; f < pg.mesh.count; f++) {
          if (!+(med[f] || 0)) continue;
          _m.makeRotationY(t * 1.4 + f * 0.7);
          _m.setPosition(px, f * G.TOWER.FH + 1.35 + Math.sin(t * 2.4 + f) * 0.08, pz);
          pg.mesh.setMatrixAt(f, _m);
        }
        pg.mesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (!this.tcAnim || !this.tcAnim.length || !this.shell || ((t * 12) | 0) === this.tcTick) return; this.tcTick = (t * 12) | 0;
    for (const A of this.tcAnim) for (const e of this.shell) if (A.names.includes(e.name) && e.mesh.instanceColor) {
      const n = e.mesh.instanceColor.count;
      for (let i = 0; i < n; i++) {
        const f = e.from + Math.floor(i / e.per);
        const P = A.c.pal || [A.c.col, A.c.col, A.c.col2 || A.c.col];
        if (A.c.anim === 'wave') _c.set(P[0]).lerp(_c2.set(P[2]), 0.5 + 0.5 * Math.sin(t * 1.6 - f * 0.45));
        else if (A.c.anim === 'chase') { const pos = ((t * 5) % ((this.floors || 1) + 6)) - 3; _c.set(P[0]).lerp(_c2.set(P[2]), Math.max(0, 1 - Math.abs(f - pos) / 2.5)); }
        else if (A.c.anim === 'twinkle') _c.set(tcHash(f * 7.13 + Math.floor(t * 3 + f * 0.37)) > 0.72 ? P[2] : P[1]);
        else if (A.c.anim === 'rainbow') _c.setHSL((t * 0.08 + f * 0.035) % 1, 0.85, 0.6); else if (A.c.anim === 'galaxy') _c.set(A.c.col).lerp(_c2.set('#22d3ee'), 0.5 + 0.5 * Math.sin(t * 0.8 + f * 0.5)); else _c.set(A.c.col).multiplyScalar(0.55 + 0.45 * Math.sin(t * 2 + f * 0.35));
        if (A.lerp) _c.lerp(A.lerp, A.k); e.mesh.setColorAt(i, _c);
      }
      e.mesh.instanceColor.needsUpdate = true;
    }
  }
  // Hide floors above the one you're standing on when you're inside this tower
  applyCutaway() {
    if (!this.floors) return;
    const inside = this.foot && S.towerChunk === this.k;
    const cut = inside && S.map && !S.map.height && S.map.dist < 150 ? S.f : Infinity;
    const inT = this.foot && S.towerChunk === this.k;
    const padHide = padOwned(this.owner);
    this.floorGroups.forEach((g, f) => { if (g) g.visible = !padHide && f <= cut && inT && f === S.f; });   // floor groups now hold the ore signs
    const vis = this.computeVis(); if (cut !== Infinity) vis[1] = Math.min(vis[1], cut);
    if (!this.vis || vis[0] !== this.vis[0] || vis[1] !== this.vis[1]) { this.vis = vis; for (const e of this.parts) this.writeMatrices(e, performance.now() / 1000); }
    const shown = Math.min(this.floors, cut + 1);
    if (this.shell) for (const e of this.shell) e.mesh.count = Math.max(0, shown - e.from - (e.top && cut !== Infinity ? 1 : 0)) * e.per;   /* cut away: the ceiling of the floor you look into goes too */
    if (this.lines) this.lines.geometry.setDrawRange(0, shown * this.linesPerFloor * 2 > 0 ? shown * this.linesPerFloor : 0);
    if (this.roof) this.roof.visible = cut === Infinity;
    if (this.machineGroup) this.machineGroup.visible = !padOwned(this.owner);
    this.cut = cut;
  }  // the ore riding the belts is drawn from these (see renderLineItems): one entry per line
  buildLineVisuals() {
    const F = G.footOf([this.cx, this.cy]), lines = new Map();
    for (const m of this.machines) {
      const sl = G.slotAt(F, m.x, m.y); if (!sl) continue;
      const key = (m.f || 0) * 100 + sl.slot; let L = lines.get(key);
      if (!L) lines.set(key, (L = { f: m.f || 0, slot: sl.slot, x0: F.x0 + G.LINE_SLOTS[sl.slot].x0, y: F.y0 + G.LINE_SLOTS[sl.slot].row, d: -1, belt: 99, upAt: [], e: false }));
      if (m.k === 'dropper') { L.d = G.levelOf(m); L.spec = G.lineSpec(m); } else if (m.k === 'belt') L.belt = Math.min(L.belt, G.levelOf(m)); else if (m.k === 'upgrader') L.upAt.push(sl.at); else if (m.k === 'export') L.e = true;
    }
    this.vlines = [...lines.values()].filter((L) => L.d >= 0 && L.e).map((L) => {
      const T = L.spec, spd = G.BELT_TIERS[Math.min(L.belt === 99 ? 0 : L.belt, G.BELT_TIERS.length - 1)].speed * 3;
      return { f: L.f, x0: L.x0, y: L.y, t: G.oreOfFloor(G.absF(this.owner && this.owner.asc, L.f)), rate: T.rate, cap: spd, speed: spd, gildP: T.gild, len: G.LINES.LEN - 1.2, upAt: L.upAt.map((i) => i - 0.2), seed: L.slot * 7.13 + L.f * 3.7, vt: lineTier(L.f, L.slot), lastArr: undefined };
    });
  }
  // Which floors of this tower can you see right now? (inside: only yours; outside: the ones around your eye height)
  visibleFloors() { return this.vis || this.computeVis(); }
  // Only these floors' machines are drawn: inside a tower just your floor (the slabs hide the rest), outside the few floors
  // around your eye height (you see them through the glass). The rest of a 49-floor tower costs nothing.
  computeVis() {
    const inT = this.foot && S.towerChunk === this.k;
    if (inT) return S.map ? [Math.max(0, S.f - 1), S.f] : [S.f, S.f];
    const fc = Math.floor(camera.position.y / G.TOWER.FH); return [Math.max(0, fc - 3), Math.max(2, fc + 2)];
  }
  // far towers: shell only (machines and signs hidden); close towers: everything
  // far towers: one block; mid-range: the full shell but no machines; close: everything
  setShellLod(detail) {
    if (this.detailShell === detail || !this.detailGroup) return; this.detailShell = detail;
    this.detailGroup.visible = detail; this.farShell.visible = !detail;
  }
  setNear(near) {
    if (this.near === near) return; this.near = near;
    const padHide = padOwned(this.owner);
    if (this.machineGroup) this.machineGroup.visible = near && !padHide;
    if (this.vaultGroup) this.vaultGroup.visible = near && !(S.me && S.me.padsProto);   // the Tower Core (hidden in Pad Rework)
    for (const o of this.nearOnly || []) o.visible = near;
    if (!near) for (const g of this.floorGroups || []) if (g) g.visible = false;
  }
  writeMatrices(entry, t) {
    const { mesh, part, list, cum } = entry, [f0, f1] = this.vis || [0, 1e9], cl = (i) => Math.max(0, Math.min(cum.length - 1, i));
    const j0 = cum[cl(f0)], j1 = cum[cl(f1 + 1)];
    let n = 0;
    for (let j = j0; j < j1; j++, n++) { const m = list[j];
      if (part.tint) mesh.setColorAt(n, _c.set(G.ITEMS[G.oreOfFloor(G.absF(this.owner && this.owner.asc, m.f))].color));
      _m.makeTranslation(m.x - this.ox + 0.5, (m.f || 0) * G.TOWER.FH + 0.1, m.y - this.oy + 0.5); _r.makeRotationY(-m.d * Math.PI / 2); _m.multiply(_r);
      if (this.pops && this.pops.size) { const pp = this.pops.get(m.x + ',' + m.y + ',' + (m.f || 0)); if (pp) { const s = popScale(pp, performance.now()); _a.makeScale(s, s, s); _m.multiply(_a); } }
      if (part.anim === 'spin') { _a.makeRotationY(t * 5 + j); _m.multiply(_a); }
      else if (part.anim === 'scan') { _a.makeRotationY(t * 1.5 + j * 1.3); _m.multiply(_a); }
      else if (part.anim === 'bob') { _a.makeTranslation(0, Math.abs(Math.sin(t * 4 + j)) * 0.12, 0); _m.multiply(_a); }
      _m.multiply(part.m); if (part.anim === 'gear') { _a.makeRotationZ(t * 2.2 + j * 0.7); _m.multiply(_a); } else if (part.anim === 'pulse') { const s = 1 + Math.sin(t * 6 + j) * 0.15; _a.makeScale(s, s, s); _m.multiply(_a); }   /* gear / pulse: in the part's own frame */ mesh.setMatrixAt(n, _m);
    }
    { const a = Math.max(0, f0), b = Math.min(Math.max(1, this.floors || 1), f1 + 1), hh = (b - a) * G.TOWER.FH / 2 + 2;   /* 👁️ the whole drawn slice of the tower: off-screen towers are skipped */
      mesh.boundingSphere.center.set(G.CHUNK / 2, a * G.TOWER.FH + hh - 2, G.CHUNK / 2); mesh.boundingSphere.radius = Math.hypot(G.CHUNK * 0.72, hh); }
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; if (part.tint && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;   /* batches with nothing on the visible floors are skipped */
  }
  animate(t) {
    if (this.pops && this.pops.size) {   // springing machines: rewrite every part until they settle
      const now = performance.now(); for (const e of this.parts) this.writeMatrices(e, t);
      for (const [k, pp] of this.pops) if (now - pp.t0 > 520) this.pops.delete(k);
      if (!this.pops.size) for (const e of this.parts) this.writeMatrices(e, t);
    }
    this.tickTowerCos(t);
    this.applyCutaway(); if (this.roof) for (const c of this.roof.children) { if (c.userData.pulse) c.scale.setScalar(1 + Math.sin(t * 4) * 0.2); if (c.userData.spinY) c.rotation.y = t * c.userData.spinY; if (c.userData.blink) c.visible = Math.sin(t * 5) > 0; if (c.userData.wave) c.rotation.y = Math.sin(t * 2.2) * 0.25; }
    for (const a of this.decorAnim || []) { if (a.kind === 'bob') a.o.position.y = a.y + Math.sin(t * 3) * 0.08; else if (a.kind === 'spin') a.o.rotation.y = t * 0.6; }
    if (this.near !== false) for (const e of this.parts) if (e.part.anim) this.writeMatrices(e, t);
    if (this.vaultGroup) for (const c of this.vaultGroup.children) { if (c.userData.spin) c.rotation.y = t * 2; if (c.userData.spin2) c.rotation.x = t * 1.5; }
    const cp = this.coreParts;
    if (cp) {
      const od = S.me && cp.mine && S.me.boosts && S.me.boosts.overdrive > 0;
      cp.core.rotation.y = t * (od ? 4 : 1.2); cp.core.scale.setScalar(1 + Math.sin(t * (od ? 10 : 3)) * 0.08); cp.halo.rotation.x = Math.PI / 2 + Math.sin(t) * 0.3; cp.halo.rotation.z = t * (od ? 3 : 0.8);
      if (cp.mine && S.me) {
        const v = S.me.vault || 0, ready = !(S.me.coreIn > 0);
        cp.coins.visible = v > 0; cp.coins.scale.set(1, 0.6 + Math.min(4, Math.log10(1 + v) / 2), 1); cp.knob.material = ready ? glow('#4ade80', 2.5) : glow('#ef4444', 1.5);
        const key = (v > 0 ? 'v' + fmt(v) : '') + (ready ? 'r' : 'c');
        if (key !== cp.labelKey) { cp.labelKey = key; if (cp.label) { cp.grp.remove(cp.label); } cp.label = cachedSprite(v > 0 ? `💰 $${fmt(v)} waiting · F to collect` : ready ? '⚡ Overdrive ready · F' : '⚡ Overdrive recharging', { color: v > 0 ? '#fde68a' : ready ? '#86efac' : '#94a3b8', size: 44, scale: 0.6 }); cp.label.position.y = 3.4; cp.grp.add(cp.label); }
      }
    }
  }
  dispose() { worldRoot.remove(this.group); disposeTree(this.group); this.parts = []; streetProps.delete(this.k); treeSet(this.k, this.cx, this.cy, null); }
}

// ---------- hubs ----------
// ⚡ static instanced decor (lamps, planters, benches, stalls…) baked into ONE mesh per material: instance matrices go into
// the vertices and instance colours into vertex colours. Hundreds of draw calls became a few dozen.
let HUB_STATIC = null; const _vcMats = new Map();
function vcMat(m) { let v = _vcMats.get(m); if (!v) { v = m.clone(); v.vertexColors = true; v.onBeforeCompile = m.onBeforeCompile; if (m.customProgramCacheKey) v.customProgramCacheKey = m.customProgramCacheKey; keep(v); _vcMats.set(m, v); } return v; }
function flattenStatic(list, parent) {
  const by = new Map();
  for (const im of list || []) {
    const base = im.geometry.index ? im.geometry.toNonIndexed() : im.geometry.clone();
    for (const k of Object.keys(base.attributes)) if (!['position', 'normal', 'uv'].includes(k)) base.deleteAttribute(k);
    if (!base.attributes.uv) base.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(base.attributes.position.count * 2), 2));
    if (!base.attributes.normal) base.computeVertexNormals();
    const vc = base.attributes.position.count, key = im.material.uuid + '|' + (im.castShadow ? 1 : 0);
    let e = by.get(key); if (!e) by.set(key, (e = { mat: im.material, sh: im.castShadow, geos: [] }));
    for (let i = 0; i < im.count; i++) {
      const g = base.clone(); im.getMatrixAt(i, _m); g.applyMatrix4(_m);
      if (im.instanceColor) im.getColorAt(i, _c); else _c.setRGB(1, 1, 1);
      const col = new Float32Array(vc * 3); for (let v = 0; v < vc; v++) { col[v * 3] = _c.r; col[v * 3 + 1] = _c.g; col[v * 3 + 2] = _c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); e.geos.push(g);
    }
    base.dispose();
  }
  for (const e of by.values()) { const geo = mergeGeometries(e.geos); for (const g of e.geos) g.dispose(); if (!geo) continue; const m = new THREE.Mesh(geo, vcMat(e.mat)); m.castShadow = e.sh; m.receiveShadow = true; parent.add(m); }
}
function ensureHub(dx, dy) {
  const key = G.dk(dx, dy); if (hubs.has(key)) return;
  const H = G.hubSites(dx, dy), grp = new THREE.Group(); worldRoot.add(grp); HUB_STATIC = [];
  const idx = districtIdx(dx, dy);
  // plaza ring & lamps
  const PR = H.size * 0.44, NL = H.capital ? 40 : 16;   // plaza ring radius, lamp count
  const ring = new THREE.Mesh(new THREE.TorusGeometry(PR, 0.15, 6, 120), glow('#ffd23f', 1.5)); ring.rotation.x = Math.PI / 2; ring.position.set(H.center.x, 0.05, H.center.y); grp.add(ring);
  { const tex = FLOOR_TEX.clone(); tex.repeat.set(PR / 3, PR / 3); tex.needsUpdate = true;
    const pave = new THREE.Mesh(new THREE.CircleGeometry(PR, 96), texDetail(decal(new THREE.MeshStandardMaterial({ map: tex, color: 0xc9c0ae, roughness: 0.9 })), 'concrete')); pave.rotation.x = -Math.PI / 2; pave.position.set(H.center.x, 0.03, H.center.y); pave.receiveShadow = true; grp.add(pave); }
  const nm = textSprite(H.capital ? `👑 ${G.districtName(idx)}` : `🏙️ ${G.districtName(idx)} Hub`, { color: '#fde68a', size: 80, scale: H.capital ? 4 : 3 }); nm.position.set(H.center.x, H.capital ? 13 : 9, H.center.y + (H.capital ? 22 : 14)); grp.add(nm);
  /* 🏮 lantern lamp posts: a stepped base, a slim pole with a collar, a cap and a glass lantern around a glowing bulb */
  const lampParts = [[cyl(0.22, 0.3, 0.35, 12), std('#273449', { metal: 0.6, rough: 0.4 }), 0.175], [cyl(0.07, 0.09, 3, 10), std('#1f2937', { metal: 0.6, rough: 0.35 }), 1.85], [new THREE.TorusGeometry(0.11, 0.035, 6, 14), std('#d4a017', { metal: 0.85, rough: 0.3 }), 0.9, Math.PI / 2],
    [cyl(0.14, 0.1, 0.12, 10), std('#1f2937', { metal: 0.6 }), 3.36], [new THREE.CylinderGeometry(0.22, 0.2, 0.42, 8, 1), std('#fff7d6', { opacity: 0.35, rough: 0.1 }), 3.63], [new THREE.SphereGeometry(0.13, 10, 8), glow('#fff1b8', 3), 3.63],
    [new THREE.ConeGeometry(0.3, 0.28, 8), std('#1f2937', { metal: 0.6, rough: 0.35 }), 3.98], [new THREE.SphereGeometry(0.05, 8, 6), std('#d4a017', { metal: 0.85, rough: 0.3 }), 4.15]];
  for (const [geo, mat, y, rx] of lampParts) { const im = new THREE.InstancedMesh(geo, mat, NL); for (let i = 0; i < NL; i++) { const a = (i / NL) * Math.PI * 2; im.setMatrixAt(i, M4(H.center.x + Math.cos(a) * (PR - 2), y, H.center.y + Math.sin(a) * (PR - 2), rx || 0)); } im.castShadow = y < 3.3; HUB_STATIC.push(im); }
  if (H.capital) buildCapitalDecor(H, grp, PR);
  buildCapital(H, grp);
  flattenStatic(HUB_STATIC, grp); HUB_STATIC = null;
  hubs.set(key, { grp, dx, dy });
}

/* 🌳 Capital decor (no collision, kept off the paths: the boss arena in the middle, the monuments, the Sky Climb, spawn) */
function buildCapitalDecor(H, grp, PR) {
  const cx = H.center.x, cz = H.center.y, rnd = seeded(77);
  const many = (geo, mat, list, o = {}) => { const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((m, i) => { im.setMatrixAt(i, m); if (o.col) im.setColorAt(i, _c.set(o.col(i))); }); im.castShadow = !!o.shadow; im.receiveShadow = true; if (HUB_STATIC) HUB_STATIC.push(im); else grp.add(im); return im; };
  const at = (x, z, ry, lx, ly, lz, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { const c = Math.cos(ry), sn = Math.sin(ry); return new THREE.Matrix4().compose(new THREE.Vector3(x + lx * c + lz * sn, ly, z - lx * sn + lz * c), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)); };
  /* the rim of the plaza: planters with a round tree and flowers, and a bench between each pair, facing the middle */
  const skip = (deg) => [[-90, 20], [180, 20], [0, 20], [34, 24], [90, 12], [126, 14], [54, 12]].some(([c, w]) => Math.abs(((deg - c + 540) % 360) - 180) < w);   /* monuments, Sky Climb, spawn */
  const planters = [], benches = [];
  for (let i = 0; i < 36; i++) { const deg = i * 10 + 5; if (skip(deg)) continue; const a = deg * Math.PI / 180, x = cx + Math.cos(a) * (PR - 7), z = cz + Math.sin(a) * (PR - 7); (i % 2 ? benches : planters).push([x, z, -a + Math.PI / 2]); }
  const P = (fn) => planters.map(([x, z, ry]) => fn(x, z, ry)), B = (fn) => benches.map(([x, z, ry]) => fn(x, z, ry));
  many(cyl(1.15, 1.3, 0.7, 20), std('#d6cbb5', { rough: 0.8 }), P((x, z) => at(x, z, 0, 0, 0.35, 0)), { shadow: true });
  many(new THREE.TorusGeometry(1.17, 0.09, 8, 28), std('#b8ad97', { rough: 0.7 }), P((x, z) => at(x, z, 0, 0, 0.7, 0, Math.PI / 2)));
  many(new THREE.CircleGeometry(1.1, 20), std('#5b3a21', { rough: 1 }), P((x, z) => at(x, z, 0, 0, 0.72, 0, -Math.PI / 2)));
  many(cyl(0.13, 0.18, 1.9, 8), std('#7c4a1e', { rough: 0.9 }), P((x, z) => at(x, z, 0, 0, 1.6, 0)), { shadow: true });
  const blob = new THREE.IcosahedronGeometry(0.85, 1), leafCols = ['#4ade80', '#22c55e', '#86efac', '#16a34a'];
  for (const [dx, dy, dz, sc] of [[0, 2.9, 0, 1.15], [0.55, 2.55, 0.3, 0.8], [-0.5, 2.6, -0.35, 0.85]]) many(blob, std('#ffffff', { rough: 0.8 }), P((x, z) => at(x, z, 0, dx, dy, dz, 0, 0, sc, sc * 0.92, sc)), { shadow: true, col: () => leafCols[Math.floor(rnd() * leafCols.length)] });
  const fl = [], flCols = ['#f472b6', '#facc15', '#f87171', '#a78bfa', '#ffffff', '#fb923c'];
  for (const [x, z] of planters) for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2 + rnd(), r = 0.55 + rnd() * 0.4; fl.push(at(x, z, 0, Math.cos(a) * r, 0.76, Math.sin(a) * r, 0, 0, 1, 0.8, 1)); }
  many(new THREE.IcosahedronGeometry(0.11, 0), std('#ffffff', { rough: 0.6 }), fl, { col: () => flCols[Math.floor(rnd() * flCols.length)] });
  /* benches: wooden slats on curly iron legs */
  many(rbox(1.9, 0.08, 0.52, 0.035, 2), std('#b7793a', { rough: 0.8 }), B((x, z, ry) => at(x, z, ry, 0, 0.5, 0)), { shadow: true });
  for (const ly of [0.78, 0.98]) many(rbox(1.9, 0.14, 0.06, 0.025, 2), std('#b7793a', { rough: 0.8 }), B((x, z, ry) => at(x, z, ry, 0, ly, 0.29, 0.12)), { shadow: true });
  for (const lx of [-0.8, 0.8]) { many(rbox(0.07, 0.5, 0.5, 0.03, 2), std('#1f2937', { metal: 0.6, rough: 0.4 }), B((x, z, ry) => at(x, z, ry, lx, 0.25, 0))); many(rbox(0.07, 0.62, 0.07, 0.03, 2), std('#1f2937', { metal: 0.6, rough: 0.4 }), B((x, z, ry) => at(x, z, ry, lx, 0.72, 0.29, 0.12))); }
  /* 🎪 market stalls by the market spot: striped awnings, counters, crates of goods */
  const awn = (() => { const t = TEX.awning.clone(); t.repeat.set(3, 1); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, side: THREE.DoubleSide }); })();
  const stalls = [[-8, 0], [0, -2], [8, 0]].map(([dx, dz]) => [H.market.x + dx, H.market.y + dz, Math.atan2(cx - (H.market.x + dx), cz - (H.market.y + dz))]);
  const S_ = (fn) => stalls.map(([x, z, ry]) => fn(x, z, ry)), goodsCols = ['#f97316', '#facc15', '#ef4444', '#84cc16', '#a855f7'];
  many(rbox(3.2, 1.0, 1.2, 0.08, 2), texDetail(new THREE.MeshStandardMaterial({ color: '#9a6b3f', roughness: 0.8 }), 'wood', { tri: true }), S_((x, z, ry) => at(x, z, ry, 0, 0.5, 0.6)), { shadow: true });
  many(rbox(3.4, 0.08, 1.35, 0.03, 2), std('#e7c9a0', { rough: 0.7 }), S_((x, z, ry) => at(x, z, ry, 0, 1.04, 0.6)));
  for (const lx of [-1.6, 1.6]) for (const lz of [-0.1, 1.2]) many(cyl(0.06, 0.06, 2.9, 8), std('#7c4a1e', { rough: 0.8 }), S_((x, z, ry) => at(x, z, ry, lx, 1.45, lz)), { shadow: true });
  many(new THREE.PlaneGeometry(3.6, 1.7), awn, S_((x, z, ry) => at(x, z, ry, 0, 3.0, 0.55, -Math.PI / 2 + 0.32)), { shadow: true });
  const goods = []; for (const [x, z, ry] of stalls) for (let k = 0; k < 6; k++) goods.push(at(x, z, ry, -1.2 + k * 0.48, 1.2, 0.5 + (k % 2) * 0.25, 0, rnd()));
  many(new THREE.IcosahedronGeometry(0.17, 0), std('#ffffff', { rough: 0.5 }), goods, { col: () => goodsCols[Math.floor(rnd() * goodsCols.length)], shadow: true });
  const crates = []; for (const [x, z, ry] of stalls) for (const [lx, lz] of [[-1.9, 1.6], [1.9, 1.5], [2.2, 0.6]]) { const sy = 0.75 + rnd() * 0.5; crates.push(at(x, z, ry + rnd() * 0.5, lx, 0.3 * sy, lz, 0, 0, 1, sy, 1)); }   /* every crate a different height: no shared tops */
  /* 📦 real crates and barrels (public/models) around the stalls */
  { const v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), e = new THREE.Euler();
    crates.forEach((m, i) => { m.decompose(v, q, sc); e.setFromQuaternion(q); prop(grp, i % 3 === 2 ? 'crate2' : 'crate', v.x, 0, v.z, { ry: e.y, h: (i % 3 === 2 ? 0.7 : 0.6) * sc.y }); });
    /* 🧵 KayKit Resource Bits + Dungeon: bolts of cloth and a barrel stack beside every stall */
    stalls.forEach(([x, z, ry], i) => { const W = (lx, lz) => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
      const [ax, az] = W(-2.9, 0.4), [bx, bz] = W(3.4, 1.4); prop(grp, i === 1 ? 'rGoldBig' : 'rCloth', ax, 0, az, { ry: ry + 0.2, h: i === 1 ? 0.9 : 0.85 }); prop(grp, 'kdBarrels', bx, 0, bz, { ry: ry - 0.3, h: 1.0 }); }); }
  /* 📌 a notice board by the contract spot: a roofed wooden board with pinned notes */
  { const bx = H.board.x, bz = H.board.y, ry = Math.atan2(cx - bx, cz - bz), wood = std('#8b5a2b', { rough: 0.8 });
    many(rbox(4.2, 2.4, 0.18, 0.06, 2), wood, [at(bx, bz, ry, 0, 2.1, 0)], { shadow: true });
    for (const lx of [-1.9, 1.9]) many(cyl(0.12, 0.14, 3.6, 10), wood, [at(bx, bz, ry, lx, 1.8, -0.05)], { shadow: true });
    many(new THREE.CylinderGeometry(0.08, 2.6, 0.7, 4, 1), std('#b91c1c', { rough: 0.6 }), [at(bx, bz, ry, 0, 3.75, 0, 0, 0, 1, 1, 0.32)].map((m) => m.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 4))), { shadow: true });
    const notes = [], noteCols = ['#fef3c7', '#fde68a', '#bfdbfe', '#fbcfe8', '#ffffff'];
    for (let k = 0; k < 9; k++) notes.push(at(bx, bz, ry, -1.5 + (k % 5) * 0.75 + rnd() * 0.1, 2.6 - Math.floor(k / 5) * 0.95 - rnd() * 0.15, 0.115, 0, 0, (rnd() - 0.5) * 0.3));
    many(rbox(0.55, 0.7, 0.02, 0.008, 1), std('#ffffff', { rough: 0.9 }), notes, { col: () => noteCols[Math.floor(rnd() * noteCols.length)] });
    many(new THREE.SphereGeometry(0.04, 6, 4), std('#ef4444', { rough: 0.4 }), notes.map((m) => m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.28, 0.02)))); }
  /* ✨ a mosaic in the paving: a gold eight-point star in the middle and a patterned ring around the arena */
  const mos = canvasTex(512, 512, (g, w) => { g.clearRect(0, 0, w, w); const c = w / 2;
    g.fillStyle = 'rgba(30,58,138,.55)'; g.beginPath(); g.arc(c, c, c - 4, 0, Math.PI * 2); g.fill();
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, r = k % 2 ? c * 0.55 : c * 0.95; g.fillStyle = k % 2 ? '#f59e0b' : '#fde68a'; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a - 0.2) * c * 0.25, c + Math.sin(a - 0.2) * c * 0.25); g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); g.lineTo(c + Math.cos(a + 0.2) * c * 0.25, c + Math.sin(a + 0.2) * c * 0.25); g.fill(); }
    g.strokeStyle = '#fde68a'; g.lineWidth = 8; g.beginPath(); g.arc(c, c, c - 8, 0, Math.PI * 2); g.stroke(); });
  mos.wrapS = mos.wrapT = THREE.ClampToEdgeWrapping;
  const star = new THREE.Mesh(new THREE.CircleGeometry(9, 64), decal(new THREE.MeshStandardMaterial({ map: mos, transparent: true, roughness: 0.6 }), 2)); star.rotation.x = -Math.PI / 2; star.position.set(cx, 0.055, cz); grp.add(star);
  const ringT = canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#c2410c'; g.fillRect(0, 0, w, h); for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#fde68a' : '#fb923c'; g.beginPath(); g.moveTo(k * 32, h / 2); g.lineTo(k * 32 + 16, 4); g.lineTo(k * 32 + 32, h / 2); g.lineTo(k * 32 + 16, h - 4); g.fill(); } });
  ringT.repeat.set(24, 1);
  const rg = new THREE.RingGeometry(31, 32.6, 160, 1), uv = rg.attributes.uv, pp = rg.attributes.position;
  for (let i = 0; i < uv.count; i++) { const x = pp.getX(i), y = pp.getY(i); uv.setXY(i, (Math.atan2(y, x) / (Math.PI * 2) + 0.5), Math.hypot(x, y) > 31.8 ? 1 : 0); }
  const ring = new THREE.Mesh(rg, decal(new THREE.MeshStandardMaterial({ map: ringT, roughness: 0.6 }), 2)); ring.rotation.x = -Math.PI / 2; ring.position.set(cx, 0.08, cz); grp.add(ring);   /* 2.5 cm above the star: no shared height */
}
const _dIdx = new Map();
function districtIdx(dx, dy) { const k = dx + ',' + dy; let v = _dIdx.get(k); if (v === undefined) { v = -1; for (let i = 0; i < 2048; i++) { const [x, y] = G.spiral(i); if (x === dx && y === dy) { v = i; break; } } _dIdx.set(k, v); } return v; }
// =====================================================================
// Great Works: three monuments in the Capital, built by the whole server one stage at a time
// =====================================================================
const WORK_DEF = Object.fromEntries(G.WORKS.map((w) => [w.id, w]));
const worksView = { items: {}, board: null };
function buildCapital(H, grp) {
  for (const w of G.WORKS) {
    const site = H.works[w.id], g = new THREE.Group(); g.position.set(site.x, 0, site.y); grp.add(g);
    const plat = new THREE.Mesh(cyl(10, 10.8, 0.7, 40), std('#9ca3af', { rough: 0.7 })); plat.position.y = 0.35; plat.receiveShadow = plat.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(10.25, 0.14, 6, 90), glow(w.color, 2)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.72;
    const body = new THREE.Group(); body.position.y = 0.7;
    // name + progress labels sit on the plaza side of the platform
    const toC = new THREE.Vector2(H.center.x - site.x, H.center.y - site.y).normalize().multiplyScalar(11.5);
    const title = textSprite(`${w.icon} ${w.name}`, { color: w.color, size: 80, scale: 2.8 }); title.position.set(toC.x, 6.4, toC.y); title.rotation.y = Math.atan2(toC.x, toC.y);   /* faces the plaza centre */
    g.add(plat, rim, body, title);
    worksView.items[w.id] = { g, body, stage: -1, label: null, labelText: '', labelPos: [toC.x, 4.5, toC.y], anim: [] };
  }
  // the big board in the plaza
  const bt = boardTexture(1024, 560); worksView.board = bt;
  const bx = H.center.x, bz = H.center.y + 16;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(13, 7.1), new THREE.MeshBasicMaterial({ map: bt.t, toneMapped: false })); scr.position.set(bx, 6, bz + 0.18);
  const frame = new THREE.Mesh(rbox(13.8, 7.9, 0.3, 0.12, 2), std('#111827', { metal: 0.5 })); frame.position.set(bx, 6, bz);
  for (const x of [-5, 5]) { const leg = new THREE.Mesh(cyl(0.18, 0.24, 2.2, 14), std('#111827')); leg.position.set(bx + x, 1.1, bz); grp.add(leg); }
  grp.add(scr, frame);
  if (H.capital) buildCapitalConveyor(H, grp);
  updateWorksView();
}
// 🤖 BIG Shared Global Robot Conveyor in the Center of the Capital Hub (same live offers for every player)
const capitalConv = { grp: null, beltTex: null, botsGrp: null, bots: [], rollers: [], railMat: null, beacons: [], key: '' };
const CONV_LEN = 20, CONV_W = 3.2;
const _convGltfLoader = new GLTFLoader();
const _convRobotCache = new Map(); // kind -> { scene, h } | 'loading' | 'err'
function getConvRobotKind(rarity) {
  if (rarity === 'rare') return 'drone';
  if (rarity === 'epic' || rarity === 'legendary' || rarity === 'mythic') return 'mech';
  return 'worker';
}
function ensureConvRobot(kind) {
  const cur = _convRobotCache.get(kind);
  if (cur) return cur === 'loading' || cur === 'err' ? null : cur;
  _convRobotCache.set(kind, 'loading');
  _convGltfLoader.load(`/models/robot-${kind}.glb`, (gltf) => {
    const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
    if (!root) { _convRobotCache.set(kind, 'err'); return; }
    root.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(root);
    const sz = new THREE.Vector3(), ctr = new THREE.Vector3();
    bb.getSize(sz); bb.getCenter(ctr);
    const wrap = new THREE.Group();
    root.position.set(-ctr.x, -bb.min.y, -ctr.z);
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      if (o.geometry) o.geometry.userData.keep = true;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m) continue;
        m.userData.keep = true;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
          if (m[k]) m[k].userData.keep = true;
        }
      }
    });
    wrap.add(root);
    _convRobotCache.set(kind, { scene: wrap, h: Math.max(0.25, sz.y) });
    if (capitalConv.botsGrp) { capitalConv.key = ''; syncCapitalConveyor(); }
  }, undefined, () => {
    _convRobotCache.set(kind, 'err');
  });
  return null;
}
function tintConvRobotMaterial(mat, baseCol) {
  const m = mat.clone();
  m.userData.keep = false;
  const rawName = (m.name || '').split('.')[0];
  if (rawName === 'Armor') {
    m.color.copy(baseCol);
    m.metalness = 0.45; m.roughness = 0.30;
  } else if (rawName === 'Trim') {
    m.color.copy(baseCol).lerp(new THREE.Color('#ffffff'), 0.36);
    m.metalness = 0.72; m.roughness = 0.24;
  } else if (rawName === 'DarkMetal') {
    m.color.set('#1e293b').lerp(baseCol, 0.14);
    m.metalness = 0.76; m.roughness = 0.36;
  } else if (rawName === 'VisorGlow') {
    const vc = baseCol.clone().lerp(new THREE.Color('#e0f2fe'), 0.24);
    m.color.copy(vc); m.emissive.copy(vc); m.emissiveIntensity = 2.4; m.roughness = 0.18;
  } else if (rawName === 'CoreGlow') {
    m.color.copy(baseCol); m.emissive.copy(baseCol); m.emissiveIntensity = 2.6; m.roughness = 0.18;
  }
  return m;
}
function mountConvRobot(kind, colHex) {
  const entry = ensureConvRobot(kind);
  const targetH = kind === 'mech' ? 1.65 : kind === 'drone' ? 1.20 : 1.35;
  const hoverY = kind === 'drone' ? 0.22 : 0;
  if (entry) {
    const inst = entry.scene.clone(true);
    const baseCol = new THREE.Color(colHex);
    inst.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      o.castShadow = true; o.receiveShadow = true;
      o.material = Array.isArray(o.material)
        ? o.material.map((m) => tintConvRobotMaterial(m, baseCol))
        : tintConvRobotMaterial(o.material, baseCol);
    });
    const s = targetH / entry.h;
    inst.scale.setScalar(s);
    inst.position.y = 0.18 + hoverY;
    return { node: inst, topY: 0.18 + hoverY + targetH };
  }
  // Clean sculpted fallback while .glb streams in
  const fb = new THREE.Group();
  const armorMat = std(colHex, { metal: 0.45, rough: 0.28 });
  const darkMat = std('#1e293b', { metal: 0.72, rough: 0.34 });
  const visorMat = glow(colHex, 2.4);
  const body = new THREE.Mesh(rbox(0.64, 0.78, 0.50, 0.12, 2), armorMat);
  body.position.y = 0.58; body.castShadow = true; fb.add(body);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), visorMat);
  core.position.set(0, 0.62, 0.27); fb.add(core);
  for (const sx of [-0.40, 0.40]) {
    const pod = new THREE.Mesh(rbox(0.16, 0.34, 0.26, 0.05, 2), darkMat);
    pod.position.set(sx, 0.78, 0); pod.castShadow = true; fb.add(pod);
  }
  const head = new THREE.Mesh(rbox(0.50, 0.38, 0.44, 0.10, 2), std('#e2e8f0', { metal: 0.38, rough: 0.24 }));
  head.position.y = 1.18; head.castShadow = true; fb.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.06), visorMat);
  visor.position.set(0, 1.20, 0.21); fb.add(visor);
  fb.position.y = 0.18 + hoverY;
  return { node: fb, topY: 0.18 + hoverY + 1.42 };
}
function buildCapitalConveyor(H, grp) {
  const cx = H.center.x, cz = H.center.y - 12;
  const g = new THREE.Group(); g.position.set(cx, 0, cz);
  const steelMat = std('#334155', { metal: 0.74, rough: 0.32 });
  const chassisMat = std('#1e293b', { metal: 0.66, rough: 0.30 });
  const darkSteel = std('#0f172a', { metal: 0.80, rough: 0.28 });
  const chromeMat = std('#94a3b8', { metal: 0.84, rough: 0.22 });

  // Stepped brushed-steel foundation plinth (no coplanar overlap)
  const plinth1 = new THREE.Mesh(rbox(CONV_LEN + 2.2, 0.24, CONV_W + 1.8, 0.06, 2), steelMat);
  plinth1.position.y = 0.12; plinth1.castShadow = plinth1.receiveShadow = true; g.add(plinth1);
  const plinth2 = new THREE.Mesh(rbox(CONV_LEN + 1.4, 0.22, CONV_W + 1.1, 0.06, 2), std('#475569', { metal: 0.76, rough: 0.30 }));
  plinth2.position.y = 0.35; plinth2.castShadow = plinth2.receiveShadow = true; g.add(plinth2);

  // Beveled industrial chassis + structural side ribs
  const deck = new THREE.Mesh(rbox(CONV_LEN + 0.6, 0.34, CONV_W + 0.5, 0.08, 2), chassisMat);
  deck.position.y = 0.61; deck.castShadow = deck.receiveShadow = true; g.add(deck);
  for (let rx = -9; rx <= 9; rx += 3) {
    for (const sz of [-CONV_W / 2 - 0.28, CONV_W / 2 + 0.28]) {
      const rib = new THREE.Mesh(rbox(0.24, 0.42, 0.14, 0.03, 1), darkSteel);
      rib.position.set(rx, 0.56, sz); rib.castShadow = true; g.add(rib);
    }
  }

  // Scrolling conveyor belt (sits cleanly 4 cm above chassis top 0.78)
  const bt = TEX.belt.clone(); bt.wrapS = bt.wrapT = THREE.RepeatWrapping; bt.repeat.set(10, 1.5); bt.needsUpdate = true;
  capitalConv.beltTex = bt;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(CONV_LEN, 0.08, CONV_W - 0.38), new THREE.MeshStandardMaterial({ map: bt, roughness: 0.45, metalness: 0.25 }));
  belt.position.y = 0.82; belt.receiveShadow = true; g.add(belt);

  // Rotating cylinder roller drums at both ends (x = ±10.2)
  capitalConv.rollers = [];
  for (const ex of [-10.2, 10.2]) {
    const drumGrp = new THREE.Group();
    drumGrp.position.set(ex, 0.63, 0);
    const drum = new THREE.Mesh(cyl(0.22, 0.22, CONV_W - 0.22, 20), chromeMat);
    drum.rotation.x = Math.PI / 2; drum.castShadow = true; drumGrp.add(drum);
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2;
      const bar = new THREE.Mesh(rbox(0.045, 0.045, CONV_W - 0.26, 0.01, 1), darkSteel);
      bar.position.set(Math.cos(ang) * 0.22, Math.sin(ang) * 0.22, 0);
      bar.rotation.z = ang;
      drumGrp.add(bar);
    }
    g.add(drumGrp);
    capitalConv.rollers.push(drumGrp);
    // Bearing pillow blocks & axle caps
    for (const sz of [-CONV_W / 2 - 0.12, CONV_W / 2 + 0.12]) {
      const cap = new THREE.Mesh(rbox(0.46, 0.44, 0.22, 0.05, 2), darkSteel);
      cap.position.set(ex, 0.63, sz); cap.castShadow = true; g.add(cap);
      const hub = new THREE.Mesh(cyl(0.10, 0.10, 0.06, 14), glow('#38bdf8', 1.8));
      hub.rotation.x = Math.PI / 2; hub.position.set(ex, 0.63, sz + Math.sign(sz) * 0.12); g.add(hub);
    }
  }

  // Translucent glass safety side-shields + pulsing neon status rails
  const railMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.8, roughness: 0.25, metalness: 0.2 });
  capitalConv.railMat = railMat;
  const glassMat = new THREE.MeshStandardMaterial({ color: '#bae6fd', roughness: 0.12, metalness: 0.18, transparent: true, opacity: 0.26, depthWrite: false });
  for (const sz of [-CONV_W / 2 - 0.14, CONV_W / 2 + 0.14]) {
    const rail = new THREE.Mesh(rbox(CONV_LEN + 0.4, 0.10, 0.11, 0.03, 2), railMat);
    rail.position.set(0, 0.90, sz); g.add(rail);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(CONV_LEN - 0.4, 0.56, 0.04), glassMat);
    shield.position.set(0, 1.25, sz); g.add(shield);
    const capRail = new THREE.Mesh(rbox(CONV_LEN - 0.2, 0.06, 0.09, 0.02, 2), chromeMat);
    capRail.position.set(0, 1.56, sz); g.add(capRail);
    for (const sx of [-8, -4, 0, 4, 8]) {
      const clamp = new THREE.Mesh(rbox(0.11, 0.68, 0.11, 0.02, 1), darkSteel);
      clamp.position.set(sx, 1.24, sz); clamp.castShadow = true; g.add(clamp);
    }
  }

  // Curved overhead steel gantry arches (TorusGeometry half-arches at x = -10, 0, +10)
  capitalConv.beacons = [];
  const archR = CONV_W / 2 + 0.55;
  const archBaseY = 2.24;
  for (const ax of [-10, 0, 10]) {
    const accentHex = ax === 0 ? '#38bdf8' : '#facc15';
    for (const az of [-archR, archR]) {
      const post = new THREE.Mesh(rbox(0.42, 2.02, 0.42, 0.06, 2), darkSteel);
      post.position.set(ax, 1.25, az); post.castShadow = true; g.add(post);
      const collar = new THREE.Mesh(rbox(0.50, 0.14, 0.50, 0.03, 1), chromeMat);
      collar.position.set(ax, archBaseY, az); g.add(collar);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(archR, 0.16, 12, 36, Math.PI), steelMat);
    arch.rotation.y = Math.PI / 2;
    arch.position.set(ax, archBaseY, 0);
    arch.castShadow = true; g.add(arch);

    const innerNeon = new THREE.Mesh(new THREE.TorusGeometry(archR - 0.18, 0.035, 8, 36, Math.PI), glow(accentHex, 2.0));
    innerNeon.rotation.y = Math.PI / 2;
    innerNeon.position.set(ax, archBaseY, 0);
    g.add(innerNeon);

    // Glowing overhead spotlight housings beneath the arch crown
    const crownY = archBaseY + archR;
    for (const lz of [-0.72, 0.72]) {
      const housing = new THREE.Mesh(cyl(0.13, 0.18, 0.22, 14), darkSteel);
      housing.position.set(ax, crownY - 0.28, lz);
      housing.rotation.x = lz > 0 ? 0.22 : -0.22;
      housing.castShadow = true; g.add(housing);
      const lens = new THREE.Mesh(cyl(0.15, 0.15, 0.04, 14), glow('#fef08a', 2.4));
      lens.position.y = -0.12;
      housing.add(lens);
    }

    // Animated beacon dome on top of arch crown
    const bBase = new THREE.Mesh(cyl(0.18, 0.22, 0.10, 16), darkSteel);
    bBase.position.set(ax, crownY + 0.18, 0); g.add(bBase);
    const bMat = new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 2.2, roughness: 0.2, metalness: 0.15 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), bMat);
    dome.position.set(ax, crownY + 0.23, 0); g.add(dome);
    const bRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.022, 8, 20), glow(accentHex, 1.9));
    bRing.rotation.x = Math.PI / 2;
    bRing.position.set(ax, crownY + 0.28, 0); g.add(bRing);
    capitalConv.beacons.push({ mat: bMat, ring: bRing });
  }

  const sign = textSprite('🤖 GLOBAL ROBOT CONVEYOR · PRESS F TO HIRE', { color: '#7dd3fc', size: 72, scale: 3.1, bill: true, bg: 'rgba(15,23,42,.86)' });
  sign.position.set(0, 5.45, 0); g.add(sign);
  const botsGrp = new THREE.Group(); g.add(botsGrp);
  grp.add(g);
  capitalConv.grp = g; capitalConv.botsGrp = botsGrp; capitalConv.key = '';
  syncCapitalConveyor();
}
function syncCapitalConveyor() {
  if (!capitalConv.botsGrp) return;
  const offers = Array.isArray(S.globalConveyor) ? S.globalConveyor : [];
  const key = offers.map((o) => `${o.cid}:${o.id}:${o.cost}`).join('|');
  if (key === capitalConv.key) return;
  capitalConv.key = key;
  while (capitalConv.botsGrp.children.length) {
    const ch = capitalConv.botsGrp.children[0];
    disposeTree(ch); capitalConv.botsGrp.remove(ch);
  }
  capitalConv.bots = [];
  const RAR_COL = { common: '#94a3b8', uncommon: '#4ade80', rare: '#38bdf8', epic: '#c084fc', legendary: '#facc15', mythic: '#f472b6' };
  const n = Math.max(1, offers.length);
  for (let i = 0; i < offers.length; i++) {
    const o = offers[i], col = RAR_COL[o.rarity] || '#38bdf8';
    const bg = new THREE.Group();

    // Illuminated circular hover-pallet with glowing rarity ring
    const palletBase = new THREE.Mesh(cyl(0.58, 0.66, 0.10, 24), std('#0f172a', { metal: 0.78, rough: 0.28 }));
    palletBase.position.y = 0.05; palletBase.castShadow = palletBase.receiveShadow = true; bg.add(palletBase);
    const palletDeck = new THREE.Mesh(cyl(0.48, 0.52, 0.06, 24), std('#334155', { metal: 0.68, rough: 0.32 }));
    palletDeck.position.y = 0.13; palletDeck.receiveShadow = true; bg.add(palletDeck);
    const corePad = new THREE.Mesh(cyl(0.36, 0.36, 0.02, 24), glow(col, 1.55));
    corePad.position.y = 0.17; bg.add(corePad);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.60, 0.045, 10, 32), glow(col, 2.3));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.14; bg.add(ring);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const pod = new THREE.Mesh(cyl(0.06, 0.08, 0.06, 10), glow(col, 1.8));
      pod.position.set(Math.cos(a) * 0.54, 0.03, Math.sin(a) * 0.54); bg.add(pod);
    }

    // Mount sculpted Blender .glb robot (or fallback while loading)
    const kind = getConvRobotKind(o.rarity);
    const mounted = mountConvRobot(kind, col);
    bg.add(mounted.node);

    const lbl = textSprite(`${o.icon || '🤖'} ${o.name} · $${fmt(o.cost || 0)}`, { color: col, size: 52, scale: 0.95, bill: true, bg: 'rgba(15,23,42,.85)' });
    lbl.position.y = mounted.topY + 0.44; bg.add(lbl);
    capitalConv.botsGrp.add(bg);
    capitalConv.bots.push({ g: bg, phase: i / n });
  }
}
function updateCapitalConveyor(dt, t) {
  if (!capitalConv.grp) return;
  if (capitalConv.beltTex) capitalConv.beltTex.offset.x = (capitalConv.beltTex.offset.x - dt * 0.55) % 1;
  for (let i = 0; i < capitalConv.rollers.length; i++) {
    capitalConv.rollers[i].rotation.z -= dt * 2.6;
  }
  if (capitalConv.railMat) {
    capitalConv.railMat.emissiveIntensity = 1.45 + Math.sin(t * 2.6) * 0.55;
  }
  for (let i = 0; i < capitalConv.beacons.length; i++) {
    const b = capitalConv.beacons[i];
    b.mat.emissiveIntensity = 1.55 + Math.sin(t * 4.2 + i * 2.1) * 0.95;
    b.ring.rotation.y = t * 2.4 + i;
  }
  const span = CONV_LEN - 2.4;
  for (let i = 0; i < capitalConv.bots.length; i++) {
    const b = capitalConv.bots[i];
    const u = ((t * 0.055 + b.phase) % 1);
    b.g.position.set(-span / 2 + u * span, 0.88 + Math.sin(t * 2.8 + i) * 0.05, 0);
    b.g.rotation.y = Math.sin(t * 1.4 + i) * 0.25;
  }
}
/* 🏗️ Works stages need floors built by the whole server (S.works.floors) */
const workFloors = () => (S.works && S.works.floors) || 0;
const workNext = (d) => G.workFloorTarget(d.id, Math.min(d.stage, G.WORK_STAGES - 1));
const workFrac = (d) => { const st = d.stage; if (st >= G.WORK_STAGES) return 1; const prev = st ? G.workFloorTarget(d.id, st - 1) : 0, next = workNext(d); return Math.max(0, Math.min(1, ((d.fl ?? workFloors()) - prev) / (next - prev))); };   /* d.fl: floors as this Work counts them (T17 focus x1.25) */
const ghostMat = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, depthWrite: false });
// Rebuild one monument for its stage. Every model also shows the NEXT piece as a ghost that fills up with progress.
function buildMonument(id, it, stage) {
  const w = WORK_DEF[id], body = it.body, N = G.WORK_STAGES; disposeTree(body); body.clear(); it.anim = []; it.setProgress = null;
  if (id === 'spire') {   // a tower of stacked, tapering segments with a floating crystal on top
    let y = 0; const segR = (i) => Math.max(1.1, 4.8 - i * (3.75 / N)), H = 65 / N;
    for (let i = 0; i < stage; i++) {
      const r = segR(i), seg = new THREE.Mesh(cyl(r * 0.88, r, H, 8), std(i % 2 ? '#e2e8f0' : '#cbd5e1', { metal: 0.35, rough: 0.35 })); seg.position.y = y + H / 2; seg.castShadow = true; body.add(seg);
      if (i % 5 === 4) { const band = new THREE.Mesh(new THREE.TorusGeometry(r * 0.93, 0.13, 6, 32), glow(w.color, 3)); band.rotation.x = Math.PI / 2; band.position.y = y + H; body.add(band); }
      y += H;
    }
    if (stage < N) { const r = segR(stage), gh = new THREE.Mesh(cyl(r * 0.88, r, H, 8), ghostMat(w.color)); gh.position.y = y; body.add(gh); it.setProgress = (f) => { gh.scale.y = Math.max(0.02, f); gh.position.y = y + (H * f) / 2; }; }
    const top = y + (stage < N ? H : 0) + 1.8, crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.9 + stage * 0.07), glow(w.color, 4)); body.add(crown);
    it.anim.push((t) => { crown.rotation.y = t; crown.position.y = top + Math.sin(t * 2) * 0.25; });
  } else if (id === 'rail') {   // an elevated ring railway: one span per stage, a train runs on the finished part
    const R = 8.3, Hh = 3, span = (2 * Math.PI) / N, len = 2 * R * Math.sin(span / 2) + 0.06;
    const station = new THREE.Mesh(box(4.4, 2.4, 3), std('#1e3a5f', { metal: 0.3 })); station.position.y = 1.2; station.castShadow = true;
    const roof = new THREE.Mesh(box(5.2, 0.3, 3.8), glow(w.color, 1.2)); roof.position.y = 2.55; body.add(station, roof);
    const deckAt = (i, mat) => { const am = (i + 0.5) * span, d = new THREE.Mesh(box(len, 0.35, 1.6), mat); d.position.set(Math.cos(am) * R, Hh + 0.17, Math.sin(am) * R); d.rotation.y = -am - Math.PI / 2; return d; };
    for (let i = 0; i < stage; i++) {
      const a0 = i * span, pil = new THREE.Mesh(box(0.7, Hh, 0.7), std('#64748b', { metal: 0.4 })); pil.position.set(Math.cos(a0) * R, Hh / 2, Math.sin(a0) * R); pil.castShadow = true;
      const deck = deckAt(i, std('#334155', { metal: 0.5 })); deck.castShadow = true;
      for (const z of [-0.5, 0.5]) { const rail = new THREE.Mesh(box(len, 0.06, 0.08), glow(w.color, 2)); rail.position.set(0, 0.2, z); deck.add(rail); }
      body.add(pil, deck);
    }
    if (stage < N) { const gh = deckAt(stage, ghostMat(w.color)); body.add(gh); it.setProgress = (f) => { gh.scale.x = Math.max(0.02, f); }; }
    if (stage > 0) {
      const train = new THREE.Group(); const cars = [];
      for (let c = 0; c < 3; c++) { const car = new THREE.Mesh(box(1.3, 0.8, 0.9), std(c ? '#e2e8f0' : '#ef4444', { metal: 0.4, rough: 0.4 })); car.castShadow = true; train.add(car); cars.push(car); }
      body.add(train); const arc = stage * span;
      it.anim.push((t) => { cars.forEach((car, c) => { let a = ((t * 0.35) % 1) * arc - c * 0.17; if (a < 0) a += stage >= N ? arc : 0; car.visible = a >= 0; car.position.set(Math.cos(a) * R, Hh + 0.8, Math.sin(a) * R); car.rotation.y = -a - Math.PI / 2; }); });
    }
  } else {   // forge: a ring of obelisks that light up one by one around a growing star
    const furnace = new THREE.Mesh(cyl(2.6, 3.2, 2.6, 16), std('#3f1d38', { metal: 0.5, rough: 0.4 })); furnace.position.y = 1.3; furnace.castShadow = true; body.add(furnace);
    const star = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8 + stage * 0.08, 1), glow(w.color, 3 + stage * 0.1)); body.add(star);
    it.anim.push((t) => { star.rotation.y = t * 0.8; star.rotation.x = t * 0.5; star.position.y = 4 + stage * 0.06 + Math.sin(t * 1.5) * 0.3; star.scale.setScalar(1 + Math.sin(t * 3) * 0.05); });
    let ghost = null;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, big = i % 5 === 4, hh = big ? 3.6 : 2.4;
      const mat = i < stage ? glow(w.color, 1.6) : i === stage ? new THREE.MeshStandardMaterial({ color: '#475569', emissive: new THREE.Color(w.color), emissiveIntensity: 0 }) : std('#475569', { rough: 0.6 });
      const ob = new THREE.Mesh(box(0.6, hh, 0.6), mat); ob.position.set(Math.cos(a) * 8.2, hh / 2, Math.sin(a) * 8.2); ob.castShadow = true; body.add(ob);
      if (i === stage) ghost = mat;
    }
    if (ghost) it.setProgress = (f) => { ghost.emissiveIntensity = f * 1.4; };
    if (stage > 0) { const bh = 8 + stage * 1.6, beam = new THREE.Mesh(cyl(0.25, 0.25, bh, 8, 1), new THREE.MeshBasicMaterial({ color: w.color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); beam.position.y = 4 + bh / 2; body.add(beam); }
  }
}
const _wv = new THREE.Vector3();
function updateWorksView() {
  if (!S.works) return;
  for (const d of S.works.works) {
    const it = worksView.items[d.id]; if (!it) continue;
    if (it.stage !== d.stage) { it.stage = d.stage; buildMonument(d.id, it, d.stage); }
    const f = workFrac(d); if (it.setProgress) it.setProgress(f);
    if (it.lastPts !== undefined && d.pts > it.lastPts && it.body && !S.inMine) { it.body.getWorldPosition(_wv); burstWorld(_wv.x, _wv.z, WORK_DEF[d.id].color, 6 + Math.min(14, Math.log10(1 + d.pts - it.lastPts) * 3), 5); }
    it.lastPts = d.pts;
    const text = d.stage >= G.WORK_STAGES ? `Stage ${d.stage}/${G.WORK_STAGES} · COMPLETE` : `Stage ${d.stage}/${G.WORK_STAGES} · ${Math.floor(f * 100)}% to stage ${d.stage + 1}`;
    if (text !== it.labelText) {
      it.labelText = text;
      if (it.label) { it.g.remove(it.label); it.label.material.map.dispose(); it.label.material.dispose(); }
      it.label = textSprite(text, { color: '#fff', size: 56, scale: 1.5 }); it.label.position.set(...it.labelPos); it.label.rotation.y = Math.atan2(it.labelPos[0], it.labelPos[2]); it.g.add(it.label);
    }
  }
  drawWorksBoard();
}
function drawWorksBoard() {
  const bt = worksView.board; if (!bt || !S.works) return; const { g, c, t } = bt;
  g.fillStyle = '#0b1530'; g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'left'; g.font = '700 46px Fredoka, sans-serif'; g.fillStyle = '#fde68a'; g.fillText('🏛️ GREAT WORKS OF THE CAPITAL', 30, 62);
  g.font = '500 24px Inter, sans-serif'; g.fillStyle = '#94a3b8'; g.fillText(`Every floor anyone builds counts: 🏗️ ${fmt(workFloors())} floors built on this server. Press L.`, 30, 100);
  S.works.works.forEach((d, i) => {
    const w = WORK_DEF[d.id], y = 160 + i * 128, f = workFrac(d), next = workNext(d);
    g.font = '700 36px Fredoka, sans-serif'; g.fillStyle = w.color; g.fillText(`${w.icon} ${w.name}`, 30, y);
    g.textAlign = 'right'; g.font = '600 28px Inter, sans-serif'; g.fillStyle = '#e2e8f0'; g.fillText(`Stage ${d.stage}/${G.WORK_STAGES} · ${w.buffText(d.stage)}`, c.width - 30, y); g.textAlign = 'left';
    g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(30, y + 18, c.width - 60, 26); g.fillStyle = w.color; g.fillRect(30, y + 18, (c.width - 60) * f, 26);
    g.font = '500 22px Inter, sans-serif'; g.fillStyle = '#cbd5e1';
    g.fillText(d.stage >= G.WORK_STAGES ? '✅ Complete!' : `🏗️ ${fmt(workFloors())} / ${fmt(next)} floors → stage ${d.stage + 1}`, 30, y + 74);
  });
  t.needsUpdate = true;
}
function animateWorks(t) { for (const it of Object.values(worksView.items)) for (const a of it.anim) a(t); }
// =====================================================================
// Players / meteors / ghost
// =====================================================================
// ---------- player avatars ----------
// An original stylised figure: blocky-but-friendly proportions, a painted face, eight hair styles, and every cosmetic
// slot drawn on it (top / legs / shoes / hat / face / back / aura / hand). The look comes from lookFor() (other players)
// or myLook() (you) and the body is rebuilt only when it changes. Parts hang on a rig so the body can lean, squash and
// jump; arms and legs swing from shoulder / hip pivots with a speed-based gait. A double jump ragdolls it (RAG_MS).
const RAG_MS = 3000, RIG_UP = new THREE.Vector3(0, 1, 0), _rv = new THREE.Vector3();
const AV = { hip: 0.86, torso: 1.2, shoulder: 1.44, head: 1.74 };
const RAG_PTS = [[0, 1.74, 0, 0.22], [0, 1.5, 0, 0.1], [0, 0.9, 0, 0.14], [0, 1.44, -0.33, 0.08], [0, 1.44, 0.33, 0.08], [0.02, 0.76, -0.35, 0.07], [0.02, 0.76, 0.35, 0.07], [0, 0.84, -0.11, 0.09], [0, 0.84, 0.11, 0.09], [0, 0.07, -0.11, 0.08], [0, 0.07, 0.11, 0.08],
  [0.01, 1.12, -0.34, 0.07], [0.01, 1.12, 0.34, 0.07], [0.02, 0.45, -0.11, 0.08], [0.02, 0.45, 0.11, 0.08]];   // x y z radius, avatar space (faces +x); 11-12 elbows, 13-14 knees
const RAG_LINKS = [[0, 1], [1, 2], [1, 3], [1, 4], [3, 4], [3, 11], [11, 5], [4, 12], [12, 6], [2, 7], [2, 8], [7, 8], [7, 13], [13, 9], [8, 14], [14, 10], [3, 7], [4, 8], [3, 8], [4, 7], [0, 3], [0, 4]];
const seeded = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const SLEEVES = { tank: 0, tee: 1, long: 2, hoodie: 2, jacket: 2, suit: 2, armour: 2, vest: 0, robe: 2, poncho: 0, jersey: 1, kimono: 2 };
const defaultLook = (col) => ({ sk: 1, hs: 1, hc: 1, col: col || '#38bdf8', eq: {} });
const lookKey = (L) => L ? `${L.sk}|${L.hs}|${L.hc}|${L.col}|${G.PLAYER_SLOTS.map((s) => L.eq[s] || '').join(',')}` : '';
/* 🧑 Cartoon heads: a smooth squircle skull (rounder than a cube, flatter than a ball) with real 3D eyes, brows, nose and
   mouth; hair is a slightly bigger copy of the skull with a hairline (below it the shell tucks inside the head). */
const HEAD = { x: 0.2, y: 0.215, z: 0.19, n: 2.6 };
function squircle(a, b, c, n, ws = 32, hs = 24, shape) {   /* shape(nx, ny, nz) -> radius factor, nx.. = position / radii */
  const g = new THREE.SphereGeometry(1, ws, hs), p = g.attributes.position, nr = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.pow(Math.abs(x) ** n + Math.abs(y) ** n + Math.abs(z) ** n, 1 / n) || 1, ux = x / k, uy = y / k, uz = z / k, m = shape ? shape(ux, uy, uz) : 1;
    p.setXYZ(i, ux * a * m, uy * b * m, uz * c * m);
    const gx = Math.sign(ux) * Math.abs(ux) ** (n - 1) / a, gy = Math.sign(uy) * Math.abs(uy) ** (n - 1) / b, gz = Math.sign(uz) * Math.abs(uz) ** (n - 1) / c, L = Math.hypot(gx, gy, gz) || 1;
    nr.setXYZ(i, gx / L, gy / L, gz / L);
  }
  g.userData.keep = true; return g;
}
const BODY = createBodyKit(THREE, { std, glow, canvasTex, keep, AV, HEAD });
const BODYM = createBodyModels(THREE, { AV, G }), pstd = (c, o) => std(c, { ...o, plain: 1 });   /* 🧍 BODYM.M = the Blender parts once loaded; pstd = std without surface grain */
const HEAD_GEO = BODY.HEAD_GEO;
const headX = (y, z) => HEAD.x * Math.pow(Math.max(0, 1 - Math.abs(y / HEAD.y) ** HEAD.n - Math.abs(z / HEAD.z) ** HEAD.n), 1 / HEAD.n);   /* the skin surface in front of (y, z) */
const EYE_TEX = (() => { const t = canvasTex(128, 64, (g) => {   /* sphere UVs: the front of the eye is the middle of the texture */
  g.fillStyle = '#fbfbfd'; g.fillRect(0, 0, 128, 64);
  const ir = g.createRadialGradient(64, 32, 2, 64, 33, 16); ir.addColorStop(0, '#9a6a35'); ir.addColorStop(0.6, '#6b4423'); ir.addColorStop(1, '#2b1a10');
  g.fillStyle = ir; g.beginPath(); g.ellipse(64, 33, 15, 17, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#08080c'; g.beginPath(); g.ellipse(64, 33, 7, 8.5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(59, 26, 4, 4.5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(69, 39, 2, 0, Math.PI * 2); g.fill();
}); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.userData.keep = true; return t; })();
const EYE_MAT = keep(new THREE.MeshStandardMaterial({ map: EYE_TEX, roughness: 0.18 }));
const MOUTH_MAT = keep(new THREE.MeshStandardMaterial({ color: '#6b2622', roughness: 0.55 }));
const EYE_GEO = (() => { const g = new THREE.SphereGeometry(1, 20, 14); g.userData.keep = true; return g; })();
const MOUTH_GEO = (() => { const g = new THREE.TorusGeometry(0.04, 0.0085, 8, 18, 1.7); g.rotateZ(-Math.PI / 2 - 0.85); g.rotateY(Math.PI / 2); g.userData.keep = true; return g; })();
const _ballCache = new Map();
const ball = (r, w = 16, h = 12) => { const k = r + '|' + w; let g = _ballCache.get(k); if (!g) { g = new THREE.SphereGeometry(r, w, h); g.userData.keep = true; _ballCache.set(k, g); } return g; };
const TORSO_GEO = BODY.TORSO_GEO;
const HIPS_GEO = BODY.HIPS_GEO;
const _capCache = new Map();
const capsule = (r, len) => { const k = r + '|' + len; let g = _capCache.get(k); if (!g) { g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 5, 14); g.userData.keep = true; _capCache.set(k, g); } return g; };   /* a rounded limb, len end to end */
const _patternMats = new Map();
// a top's material: plain colour, stripes, or a glowing mythic gradient
function topMat(c) {
  if (!c.pattern) return pstd(c.col, { rough: 0.75 });
  const k = c.id; if (_patternMats.has(k)) return _patternMats.get(k);
  const tex = canvasTex(32, 64, (g, w, h) => {
    if (c.pattern === 'stripes') { for (let y = 0; y < h; y += 8) { g.fillStyle = (y / 8) % 2 ? c.col2 : c.col; g.fillRect(0, y, w, 8); } }
    else { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, c.col2); gr.addColorStop(1, c.col); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); } }
  }); tex.userData.keep = true; tex.repeat.set(1, 1);
  const m = keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: c.pattern === 'glow' ? new THREE.Color(c.col2) : 0x000000, emissiveIntensity: c.pattern === 'glow' ? 0.35 : 1, emissiveMap: c.pattern === 'glow' ? tex : null }));
  _patternMats.set(k, m); return m;
}
// a hand cosmetic's material (gloves, metals, crystal, glowing ones) or plain skin
function handMat(h, skin) {
  if (!h) return pstd(skin, { rough: 0.6 });
  switch (h.kind) {
    case 'ring': case 'watch': case 'wrist': return pstd(skin, { rough: 0.6 });
    case 'diamond': case 'crystal': return std(h.col, { rough: 0.05, metal: 0.3, opacity: 0.75, emissive: h.col, ei: 0.25 });
    case 'ghost': return std(h.col, { rough: 0.4, opacity: 0.45, emissive: h.col, ei: 0.6 });
    case 'void': return std(h.col, { rough: 0.3, emissive: '#7c3aed', ei: 1.2 });
    case 'lava': return std('#3f1d0b', { rough: 0.7, emissive: h.col, ei: 1.1 });
    case 'dragon': return std(h.col, { rough: 0.35, metal: 0.35, emissive: h.col, ei: 0.7 });
    case 'mitten': case 'boxing': return std(h.col, { rough: 0.9 });
    default: return pstd(h.col, { rough: h.metal ? 0.25 : 0.7, metal: h.metal || 0.05 });
  }
}
// face shell helper (shared with public/cosmetics.js)
const _faceShells = new Map();
function faceShell(key, puff, w) { let g = _faceShells.get(key); if (!g) { g = squircle(HEAD.x, HEAD.y, HEAD.z, HEAD.n, 56, 40, (x, y, z) => 0.95 + (puff - 0.95) * w(x, y, z)); _faceShells.set(key, g); } return g; }
const EYE_Y = 0.045, EYE_Z = 0.082, eyeX = headX(EYE_Y, EYE_Z);
const { makeHat, makeFace, makeBack, makeAura, handParts, dressTop, dressLeg, dressShoe } = createCosmeticsKit(THREE, {
  G, std: pstd, glow, box, sbox, rbox, mbox, cyl, ball, capsule, faceShell, headX, EYE_GEO, EYE_Y, EYE_Z, eyeX, AV, bodyModels: BODYM,
});
class PlayerView {
  constructor(name, color, opts = {}) {
    this.preview = !!opts.preview;
    this.g = new THREE.Group(); this.rig = new THREE.Group(); this.g.add(this.rig); this.color = color; this.name = name;
    this.upper = new THREE.Group(); this.lower = new THREE.Group(); this.rig.add(this.upper, this.lower);   // the upper body bobs with each step
    this.mask = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.05, 6, 20), glow('#ff3355', 2.5)); this.mask.rotation.x = Math.PI / 2; this.mask.visible = false;
    this.crate = new THREE.Mesh(box(0.55, 0.45, 0.55), std('#b7791f', { emissive: '#ffb020', ei: 0.6 })); this.crate.position.y = 2.2; this.crate.visible = false;
    this.stars = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.05, 4, 12), glow('#fde047', 3)); this.stars.rotation.x = Math.PI / 2; this.stars.position.y = 2.05; this.stars.visible = false;
    this.pick = new THREE.Group(); const handle = new THREE.Mesh(box(0.06, 0.6, 0.06), std('#7c4a1e')); const headP = new THREE.Mesh(box(0.5, 0.1, 0.1), std('#5ef2ff', { metal: 0.8, rough: 0.2 })); headP.position.y = 0.3; this.pick.add(handle, headP); this.pick.position.set(0.1, 0.85, 0.36); this.pick.visible = false;
    this.aura = new THREE.Group(); this.aura.position.y = 0.06; this.aura.visible = false;
    this.label = this.preview ? null : textSprite(name, { color, size: 56, scale: 0.62, bill: true });
    this.rig.add(this.crate, this.stars, this.pick, this.aura);
    if (this.label) { this.label.position.y = 2.25; this.g.add(this.label); }
    if (!this.preview) scene.add(this.g);
    this.styleKey = ''; this.lookK = ''; this.limbs = []; this.yaw = 0; this.walk = 0; this.trailT = 0; this.spd = 0; this.swing = 0; this.lean = 0; this.squash = 0; this.rag = null;
    this.blink = 0; this.blinkT = 2 + Math.random() * 3; this.auraMeshes = []; this.auraParts = [];
    this.applyLook(defaultLook(color));
    if (!BODYM.M) { BODYM.load(); this.offModels = BODYM.whenReady(() => { this.lookK = ''; this.applyLook(this.look); }); }   /* 🧍 swap to the Blender body when it arrives */
  }
  setName(name) {
    if (!name || name === this.name) return;
    this.name = name;
    if (this.label) {
      const y = this.label.position.y;
      this.g.remove(this.label);
      disposeTree(this.label);
      this.label = textSprite(name, { color: this.color, size: 56, scale: 0.62, bill: true });
      this.label.position.y = y;
      this.g.add(this.label);
    }
  }
  // (re)build the body from a look: skin, hair, and every worn cosmetic
  applyLook(L) {
    const key = lookKey(L); if (key === this.lookK) return; this.lookK = key; this.look = L;
    for (const grp of [this.upper, this.lower]) { for (const o of [...grp.children]) { grp.remove(o); disposeTree(o); } }
    this.limbs = []; const eq = L.eq || {}, skin = G.SKIN_TONES[L.sk] || G.SKIN_TONES[1], C = (id) => (id ? G.COS[id] : null);
    const top = C(eq.top) || { style: 'tee', col: L.col || this.color, id: 'base' }, legs = C(eq.legs) || { style: 'pants', col: '#2b4c7e' }, shoes = C(eq.shoes) || { style: 'sneakers', col: '#f1f5f9' }, hand = C(eq.hand);
    const M3 = BODYM.M, mSkin = pstd(skin, { rough: 0.6 }), mTop = topMat(top), mTop2 = pstd(top.col2 || '#f8fafc', { rough: 0.7 }), mLegs = pstd(legs.col, { rough: 0.8, emissive: legs.glow ? '#6366f1' : '#000000', ei: legs.glow ? 0.6 : 1 }), mShoe = pstd(shoes.col, { rough: 0.45, metal: shoes.col === '#fbbf24' ? 0.8 : 0.05 }), mSole = pstd('#e5e7eb', { rough: 0.8 }), mHand = handMat(hand, skin);
    const sl = SLEEVES[top.style] ?? 1; this.mats = { mSkin, mTop, mLegs, sleeve: sl ? mTop : mSkin, fore: sl >= 2 ? mTop : mSkin, shin: legs.style === 'shorts' ? mSkin : mLegs, mShoe, mHand };
    const put = (grp, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; grp.add(m); return m; };
    const A = BODY.ANCHORS, hm = pstd(G.HAIR_COLORS[L.hc] || G.HAIR_COLORS[1], { rough: 0.7 }), hs = L.hs | 0;
    const ctx = M3 && { L, top, legs, shoes, hand, skin, sl, mSkin, mTop, mTop2, mLegs, mShoe, mSole, mHand, hm, std: pstd, glow, put, handParts, dressShoe, eye: { geo: EYE_GEO, mat: EYE_MAT, x: headX(0.045, 0.082) - 0.008 }, mouth: MOUTH_MAT };
    if (M3) BODYM.trunk(this, ctx); else {   /* 🧍 the Blender body, or (still loading) the code-built one */
    // torso + pelvis + belt
    put(this.lower, HIPS_GEO, mLegs, 0, AV.hip, 0);
    put(this.lower, BODY.BELT_GEO, std('#1f2937', { rough: 0.52 }), 0, A.beltY, 0);
    put(this.lower, BODY.BUCKLE_GEO, std('#fbbf24', { metal: 0.85, rough: 0.22 }), A.buckleX, A.beltY + 0.002, 0);
    this.torso = put(this.upper, TORSO_GEO, mTop, 0, AV.torso, 0);
    put(this.upper, BODY.NECK_GEO, mSkin, 0, A.neckY, 0);   /* sculpted anatomical neck */
    dressTop(this.upper, top, mTop, mTop2, put);
    // head: skull, ears, painted face, hair, hat / face cosmetics
    this.head = new THREE.Group(); this.head.position.y = AV.head; this.upper.add(this.head);
    put(this.head, HEAD_GEO, mSkin, 0, 0, 0);
    for (const s of [-1, 1]) { const ear = put(this.head, BODY.EAR_GEO, mSkin, A.earX, A.earY, s * A.earZ); ear.scale.z = s; }   /* sculpted ears */
    this.eyes = []; this.faceMesh = null;
    for (const s of [-1, 1]) {   /* eyes follow the curve of the face; brows sit above them in the hair colour */
      const e = put(this.head, EYE_GEO, EYE_MAT, headX(0.045, 0.082) - 0.008, 0.045, s * 0.082); e.scale.set(0.022, 0.05, 0.037); e.rotation.y = -s * 0.32; e.castShadow = false; this.eyes.push(e);
      const b = put(this.head, capsule(0.012, 0.085), hm, headX(0.118, 0.085) + 0.004, 0.118, s * 0.085); b.rotation.set(Math.PI / 2 + s * 0.14, -s * 0.32, 0, 'YXZ'); b.castShadow = false;
    }
    put(this.head, BODY.NOSE_GEO, mSkin, A.noseX, A.noseY, 0);   /* sculpted nose */
    put(this.head, MOUTH_GEO, MOUTH_MAT, headX(-0.1, 0) - 0.003, A.mouthY, 0).castShadow = false;   /* smile */
    BODY.buildHair(this.head, hs, hm, std);
    }
    this.hatSlot = new THREE.Group(); this.hatSlot.position.y = A.hatY; this.head.add(this.hatSlot, this.mask); this.mask.position.y = 0.05;
    if (eq.hat && C(eq.hat)) this.hatSlot.add(makeHat(eq.hat));
    if (eq.face && C(eq.face)) this.head.add(makeFace(C(eq.face)));
    // arms (shoulder and elbow pivots) and legs (hip and knee pivots)
    if (M3) BODYM.limbs(this, ctx); else for (const side of [-1, 1]) {
      const a = new THREE.Group(); a.position.set(0, AV.shoulder, side * A.shoulderZ); this.upper.add(a);
      put(a, BODY.LIMB_GEOS.shoulderCap, sl >= 1 ? mTop : mSkin, 0, -0.01, -side * 0.01);   /* sculpted deltoid shoulder cap */
      put(a, BODY.LIMB_GEOS.upperArm, sl >= 1 ? mTop : mSkin, 0, -0.16, 0);
      const elbow = new THREE.Group(); elbow.position.y = -0.32; a.add(elbow);
      put(elbow, BODY.LIMB_GEOS.forearm, sl >= 2 ? mTop : mSkin, 0, -0.15, 0);
      const hg = new THREE.Group(); hg.position.set(0.01, -0.36, 0); elbow.add(hg); handParts(hg, hand, mHand, skin, side);
      if (hand && hand.kind === 'watch') put(elbow, sbox(0.15, 0.04, 0.15), glow(hand.col, 1.4), 0, -0.3, 0);
      this.limbs.push({ pivot: a, elbow, side, arm: true, rz: 0, rx: 0, ez: 0 });
      const l = new THREE.Group(); l.position.set(0, AV.hip + 0.02 + side * 0.005, side * A.hipZ); this.lower.add(l);   // soles clear the floor; left/right tops never at the same height
      put(l, BODY.LIMB_GEOS.thigh, mLegs, 0, -0.2, 0);
      const knee = new THREE.Group(); knee.position.y = -0.4; l.add(knee);
      put(knee, BODY.LIMB_GEOS.shin, legs.style === 'shorts' ? mSkin : mLegs, 0, -0.17, 0);
      dressLeg(this.lower, l, knee, legs, mLegs, mShoe, side, put);
      dressShoe(knee, shoes, mShoe, mSole, side, put);
      this.limbs.push({ pivot: l, knee, side, arm: false, rz: 0, rx: 0, kz: 0 });
    }
    if (eq.back && C(eq.back)) this.upper.add(makeBack(C(eq.back)));
    this.animParts = null;   /* ⚡ rebuilt on the next update (see update) */
    const au = C(eq.aura);
    for (const o of [...this.aura.children]) { this.aura.remove(o); disposeTree(o); }
    this.aura.visible = !!au; this.auraDef = au || null; this.auraMeshes = []; this.auraParts = [];
    if (au) { const ag = makeAura(au); this.aura.add(ag); this.auraMeshes = ag.userData.auraMeshes; for (const o of this.auraMeshes) if (o.userData.orb !== undefined || o.userData.petal !== undefined || o.userData.rise !== undefined || o.userData.pillar) this.auraParts.push(o); }
    this.trail = C(eq.trail);
  }
  setStyle(f) {
    const key = `${f.lv}|${f.tg}|${f.pk}`; if (key === this.styleKey) return; this.styleKey = key;
    this.pick.children[1].material = std(G.PICKAXES[f.pk || 0].color, { metal: 0.8, rough: 0.2 });
    if (!this.label) return;
    this.g.remove(this.label); this.label.material.map.dispose();
    this.label = textSprite(`${f.lv ? 'Lv' + f.lv + ' ' : ''}${f.tg ? '[' + f.tg + '] ' : ''}${this.name}`, { color: this.color, size: 56, scale: 0.62, bill: true }); this.label.position.y = 2.25; this.g.add(this.label);
  }
  update(dt, t, x, y, f) {
    this.setStyle(f); if (f.look) this.applyLook(f.look);
    if (this.trail && Math.hypot(x - this.g.position.x, y - this.g.position.z) > 0.01) { this.trailT += dt; while (this.trailT > 0.03) { this.trailT -= 0.03; trailPuff(x, y, this.trail, t, f.yOff || 0); } }
    if (!f.self) { if (f.rg && f.rg !== this.rgSeen && !this.rag) { const v = f.rv || [0, 0, 0]; this.startRagdoll(v[0], v[1], f.rg, v[2]); } this.rgSeen = f.rg || 0; }
    if (this.rag) { this.tickRagdoll(dt, x, y, f); return; }
    const dx = x - this.g.position.x, dz = y - this.g.position.z, d = Math.hypot(dx, dz), tele = d > 5;
    this.spd += ((tele || dt <= 0 ? 0 : Math.min(16, d / dt)) - this.spd) * damp(10, dt);
    if (f.face !== undefined) this.yaw = f.face; else if (f.a !== undefined) this.yaw = Math.atan2(Math.cos(f.a), -Math.sin(f.a)); else if (d > 0.004 && !tele) this.yaw = Math.atan2(-dz, dx);
    { const want = f.l !== undefined && !f.self ? Math.max(-1.1, Math.min(1.1, f.l)) : 0; this.pitch = (this.pitch || 0) + (want - (this.pitch || 0)) * Math.min(1, dt * 12);   /* look up / down: mostly the head, a bit the chest */
      this.head.rotation.z = this.pitch * 0.75; this.upper.rotation.z = this.pitch * 0.18; }
    let jz = f.jz;
    if (jz === undefined) {
      if (f.jn !== undefined && this.jn !== undefined && f.jn !== this.jn) this.jt = 0; this.jn = f.jn;
      if (this.jt !== undefined) { this.jt += dt; jz = 7.2 * this.jt - 12 * this.jt * this.jt; if (jz <= 0) { jz = 0; this.jt = undefined; this.squash = 1; } } else jz = 0;
    } else { if (this.lastJz > 0 && jz === 0) this.squash = 1; this.lastJz = jz; }
    const air = jz > 0.02;
    this.g.position.set(x, (f.yOff || 0) + jz, y);
    let dy = this.yaw - this.g.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.g.rotation.y += dy * damp(14, dt);
    const run = Math.min(1, this.spd / (G.walkSpeed * G.SPRINT)), moving = this.spd > 0.6 && !air;
    this.walk += this.spd * dt * 1.15;
    const amp = moving ? 0.35 + 0.6 * run : 0, k = damp(14, dt);
    this.swing += (Math.sin(this.walk) * amp - this.swing) * k;
    const breathe = Math.sin(t * 2.2), bob = moving ? Math.abs(Math.sin(this.walk)) * (0.04 + 0.07 * run) : breathe * 0.008;
    this.squash = Math.max(0, this.squash - dt * 5);
    this.rig.scale.set(1 + this.squash * 0.12, 1 - this.squash * 0.2, 1 + this.squash * 0.12);
    this.lean += ((air ? 0.1 : -0.2 * run) - this.lean) * Math.min(1, dt * 8); this.rig.rotation.z = this.lean;
    this.upper.position.y = bob; if (this.torso) this.torso.scale.set(1, moving ? 1 : 1 + breathe * 0.015, 1 + (moving ? 0 : breathe * 0.02));
    for (const L of this.limbs) {
      let rz, rx;
      if (air) { rz = L.arm ? -0.3 : L.side * 0.55; rx = L.arm ? -L.side * 1.15 : -L.side * 0.12; }
      else { rz = this.swing * L.side * (L.arm ? -0.85 : 1) + (L.arm && !moving ? breathe * 0.04 : 0); rx = L.arm ? -L.side * (0.06 + 0.1 * run) : 0; }
      L.rz += (rz - L.rz) * k; L.rx += (rx - L.rx) * k; L.pivot.rotation.set(L.rx, 0, L.rz);
      if (L.elbow) { const want = 0.12 + Math.max(0, -L.rz) * 0.7 + (air ? 0.7 : 0); L.ez += (want - L.ez) * k; L.elbow.rotation.z = L.ez; }
      if (L.knee) { const want = -Math.max(0, L.rz) * (0.45 + 0.55 * run) - (air ? 0.6 : 0.04); L.kz += (want - L.kz) * k; L.knee.rotation.z = L.kz; }
    }
    // blinking: a quick painted blink every few seconds
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 1; this.blinkT = 2.5 + Math.random() * 3.5; }
    if (this.blink > 0) this.blink = Math.max(0, this.blink - dt * 7);
    if (this.eyes) { const sy = this.blink > 0.45 ? 0.006 : 0.05; for (const e of this.eyes) e.scale.y = sy; }
    // cosmetics that move: capes flutter with speed, wings flap, flames flicker, propellers spin
    if (!this.animParts) { const L = (this.animParts = []); for (const root of [this.upper, this.lower]) root.traverse((o) => { const u = o.userData; if (u && (u.cape || u.wing || u.flick !== undefined || u.spinY || u.rainbow)) L.push(o); }); }   /* ⚡ only the parts that move */
    for (const o of this.animParts) {
      const u = o.userData;
      if (u.cape) o.rotation.z = 0.08 + Math.min(0.9, this.spd * 0.07) + Math.sin(t * 6) * 0.03 * (moving ? 1 : 0.3);
      else if (u.wing) o.rotation.x = u.wing * (0.45 + Math.sin(t * (air ? 14 : 2.5)) * (air ? 0.35 : 0.08));
      else if (u.flick !== undefined) o.scale.y = 0.8 + Math.sin(t * 24 + u.flick * 2) * 0.25;
      else if (u.spinY) o.rotation.y = t * u.spinY;
      else if (u.rainbow) o.material = glow(`hsl(${(Math.floor(t * 6) % 36) * 10}, 100%, 60%)`, 2.2);   // 36 cached hues
    }
    if (this.aura.visible) {
      const a = this.auraDef, s = 1 + Math.sin(t * 3) * 0.05; this.aura.scale.set(s, s, s);
      const rainbow = a.col === 'rainbow' || a.anim === 'rainbow';
      const rm = rainbow ? glow(`hsl(${(Math.floor(t * 6) % 36) * 10}, 100%, 60%)`, 2.2) : null;
      if (rm) for (const o of this.auraMeshes) if (o.material !== rm) o.material = rm;
      for (const o of this.auraParts) {
        const u = o.userData;
        if (u.orb !== undefined) { const ang = t * 1.6 + u.orb * (Math.PI * 2 / 3); o.position.set(Math.cos(ang) * 0.46, 0.45 + Math.sin(t * 2 + u.orb * 2) * 0.2, Math.sin(ang) * 0.46); }
        else if (u.petal !== undefined) { o.rotation.y = t * 1.2 + u.petal * 0.4; o.position.y = 0.08 + Math.sin(t * 3 + u.petal) * 0.05; }
        else if (u.rise !== undefined) { const f2 = (t * 0.55 + u.rise * 0.5) % 1; o.position.y = 0.1 + f2 * 1.9; const ss = 0.55 + (1 - f2) * 0.7; o.scale.set(ss, ss, ss); }
        else if (u.pillar) o.rotation.y = t * 0.4;
      }
    }
    this.mask.visible = !!f.ct; this.crate.visible = !!f.cr; this.crate.rotation.y = t * 2; this.stars.visible = !!f.sn; this.stars.rotation.z = t * 8;
    if (this.label) this.label.position.y = (f.cr ? 2.8 : 2.25) + bob;
    this.pick.visible = !!f.mining; if (f.mining) this.pick.rotation.z = -0.6 + Math.sin(t * 14) * 0.9;
  }
  // ---- ragdoll ----
  startRagdoll(vx, vz, seed, vy = 0) {
    this.endRagdoll(); const rnd = seeded(seed | 0), yaw = this.g.rotation.y, cs = Math.cos(yaw), sn = Math.sin(yaw), o = this.g.position;
    const fx = cs, fz = -sn, kick = 2 + rnd() * 2.5, spin = (rnd() - 0.5) * 3;
    const pts = RAG_PTS.map(([lx, ly, lz, r]) => {
      const x = o.x + lx * cs + lz * sn, z = o.z - lx * sn + lz * cs, y = o.y + ly * this.rig.scale.y, h = ly / 1.74;
      const ivx = (vx + fx * kick * h + -fz * spin * h) / 90, ivz = (vz + fz * kick * h + fx * spin * h) / 90, ivy = (Math.max(vy, 0) + 1.5 + rnd()) / 90;
      return { x, y, z, px: x - ivx, py: y - ivy, pz: z - ivz, r };
    });
    const links = RAG_LINKS.map(([a, b]) => [a, b, Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y, pts[a].z - pts[b].z)]);
    /* the ragdoll is the same cartoon body as the live character: the chest + hips, capsule limbs with a hand / a shoe at the end */
    const grp = new THREE.Group(), M = this.mats, own = [];
    const mesh = (g, geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); return m; };
    const limb = (r, len, mat, end) => { const g = new THREE.Group(), geo = new THREE.CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 4, 12); own.push(geo); mesh(g, geo, mat, 0); end(g, len / 2); grp.add(g); return g; };
    const L = (a, b) => links.find((l) => l[0] === a && l[1] === b)[2];
    const head = this.head.clone(true); head.userData.shared = true; grp.add(head);   // the real head (hair, face, hat), shared geometry
    const torso = new THREE.Group(), tl = L(1, 2); mesh(torso, (BODYM.M || {}).torso || TORSO_GEO, M.mTop, 0).scale.y = Math.max(0.3, tl / 0.6); mesh(torso, (BODYM.M || {}).hips || HIPS_GEO, M.mLegs, -tl / 2 - 0.02); grp.add(torso);
    /* two segments per limb that bend at the elbow / knee, like the standing character */
    const upper = (a, b) => limb(0.08, L(a, b), M.sleeve, (g, e) => { mesh(g, ball(0.082), M.sleeve, -e); });
    const fore = (a, b) => limb(0.072, L(a, b), M.fore || M.sleeve, (g, e) => { mesh(g, ball(0.073), M.fore || M.sleeve, -e); mesh(g, ball(0.07, 14, 10), M.mHand || M.mSkin, e + 0.05).scale.set(0.85, 1.1, 1.02); });
    const thigh = (a, b) => limb(0.1, L(a, b), M.mLegs, () => {});
    const shin = (a, b) => limb(0.088, L(a, b), M.shin || M.mLegs, (g, e) => { mesh(g, ball(0.09), M.shin || M.mLegs, -e); const sh = mesh(g, rbox(0.2, 0.13, 0.27, 0.06, 4), M.mShoe || M.mLegs, e + 0.04); sh.position.z = 0.04; });
    const parts = { head, torso, arms: [upper(3, 11), fore(11, 5), upper(4, 12), fore(12, 6)], legs: [thigh(7, 13), shin(13, 9), thigh(8, 14), shin(14, 10)], own };
    scene.add(grp); this.g.visible = false;
    this.rag = { pts, links, grp, parts, t: 0, acc: 0 };
  }
  ragPelvis() { return this.rag ? this.rag.pts[2] : null; }
  endRagdoll() {
    if (!this.rag) return; const R = this.rag, p = R.pts[2]; scene.remove(R.grp);
    for (const g of R.parts.own) g.dispose();   // only the limb capsules the ragdoll made (head, chest, hands and shoes share cached geometry)
    this.rag = null; this.g.visible = true; this.g.position.x = p.x; this.g.position.z = p.z; this.squash = 1;
  }
  tickRagdoll(dt, x, y, f) {
    const R = this.rag; R.t += dt; R.acc += Math.min(dt, 0.1); const floor = f.yOff || 0, h = 1 / 90;
    while (R.acc >= h) {
      R.acc -= h;
      for (const p of R.pts) {
        const vx = (p.x - p.px) * 0.995, vy = (p.y - p.py) * 0.995, vz = (p.z - p.pz) * 0.995;
        p.px = p.x; p.py = p.y; p.pz = p.z; p.x += vx; p.y += vy - 24 * h * h; p.z += vz;
        if (p.y < floor + p.r) { p.y = floor + p.r; p.py = p.y + vy * 0.25; p.px = p.x - vx * 0.82; p.pz = p.z - vz * 0.82; }
      }
      for (let it = 0; it < 6; it++) for (const [a, b, len] of R.links) {
        const A = R.pts[a], B = R.pts[b], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, d = Math.hypot(dx, dy, dz) || 1e-6, k = (d - len) / d * 0.5;
        A.x += dx * k; A.y += dy * k; A.z += dz * k; B.x -= dx * k; B.y -= dy * k; B.z -= dz * k;
      }
    }
    if (!f.self) { const p = R.pts[2], k = Math.min(1, dt * 3), ox = (x - p.x) * k, oz = (y - p.z) * k; if (Math.abs(ox) + Math.abs(oz) < 3) for (const q of R.pts) { q.x += ox; q.px += ox; q.z += oz; q.pz += oz; } }
    const P = R.pts, put = (m, a, b) => { m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); _rv.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize(); m.quaternion.setFromUnitVectors(RIG_UP, _rv); };
    R.parts.head.position.set(P[0].x, P[0].y, P[0].z); _rv.set(P[0].x - P[1].x, P[0].y - P[1].y, P[0].z - P[1].z).normalize(); R.parts.head.quaternion.setFromUnitVectors(RIG_UP, _rv);
    put(R.parts.torso, P[2], P[1]); const A = R.parts.arms, Lg = R.parts.legs; put(A[0], P[3], P[11]); put(A[1], P[11], P[5]); put(A[2], P[4], P[12]); put(A[3], P[12], P[6]); put(Lg[0], P[7], P[13]); put(Lg[1], P[13], P[9]); put(Lg[2], P[8], P[14]); put(Lg[3], P[14], P[10]);
    if (R.t * 1000 > RAG_MS && !f.self) this.endRagdoll();
  }
  dispose() { if (this.offModels) this.offModels(); this.endRagdoll(); scene.remove(this.g); for (const grp of [this.upper, this.lower]) for (const o of grp.children) disposeTree(o); }
}
const playerViews = new Map();
let myView = null;
// looks: everyone's character (skin, hair, worn cosmetics), fetched once per version (the snapshot carries lq)
const looks = new Map(), lookAsked = new Map();
function lookFor(id, v) {
  const L = looks.get(id); if (L && L.v === v) return L.look;
  const now = performance.now(), a = lookAsked.get(id); if (!a || (a.v !== v && now - a.t > 400) || now - a.t > 5000) { lookAsked.set(id, { v, t: now }); send({ t: 'look', id }); }
  return L ? L.look : null;
}
const myLook = () => (S.me ? { sk: S.me.cos.sk | 0, hs: S.me.cos.hs | 0, hc: S.me.cos.hc | 0, col: S.myColor || '#38bdf8', eq: S.me.cos.eq || {} } : null);
const meteorMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.45), new THREE.MeshStandardMaterial({ color: 0xfff27a, emissive: 0xffc400, emissiveIntensity: 3 }), 40);
meteorMesh.count = 0; meteorMesh.frustumCulled = false; worldRoot.add(meteorMesh);

/* 👀 FUN-I: a pad tower (yours, or anyone's: owner.pad) shows its pad floor instead of the old conveyor lines */
function padOwned(owner) { return !!(S.me && S.me.padsProto && owner && (owner.id === S.myId || owner.pad)); }
/* the floor of someone else's tower you are standing on (or the ground floor of the one you stand in front of), read-only */
const VISIT = { pads: null, key: '', at: -1e9, v: null };
function visitTowers(dt, now, t, own) {
  let cv = null; if (!own && !S.map && !S.inPads) {
    if (S.towerChunk && S.chunks.get(S.towerChunk)) cv = S.chunks.get(S.towerChunk);
    else if (S.f === 0) { let bd = 9; for (const [cx, cy] of [G.chunkOf(S.x, S.y), G.chunkOf(S.x, S.y - 9), G.chunkOf(S.x - 9, S.y), G.chunkOf(S.x + 9, S.y), G.chunkOf(S.x, S.y + 9)]) { const c = S.chunks.get(G.ck(cx, cy)); if (!c || !c.foot) continue; const F = c.foot, d = Math.hypot(Math.max(F.x0 - S.x, 0, S.x - F.x1), Math.max(F.y0 - S.y, 0, S.y - F.y1)); if (d < bd) { bd = d; cv = c; } } }
    if (cv && !(cv.foot && cv.owner && cv.owner.pad && cv.owner.id !== S.myId)) cv = null; }
  if (!cv) { if (VISIT.key) { VISIT.key = ''; VISIT.v = null; VISIT.pads.viewFloor(dt, t, null, null); } return; }
  const f = S.f || 0, key = cv.owner.id + ':' + f; VISIT.pads ||= createPads({ S, send: () => {}, el, fmt, toast: () => {}, sfx: () => {}, scene, camera, std, glow, box, cyl, decal, glowDecal, moveFR, footsteps, addFloat: null, modalOpen: () => false, typing: () => false });
  if (key !== VISIT.key) { VISIT.key = key; VISIT.v = null; VISIT.at = -1e9; }
  if (now - VISIT.at > 4000) { VISIT.at = now; send({ t: 'padView', id: cv.owner.id, f, n: VISIT.v ? VISIT.v.owned.length : -1 }); }
  VISIT.pads.viewFloor(dt, t, cv.foot, VISIT.v);
}
// ⚔️ RAIDS (rules shared/raid.js, server raid-server.js): laser doors, Collector Pad crates, Capital supply drops, zap beams.
// S.raid = { ownerId: [crates on the pad, door level, door hp 0..1, home cx, home cy] } for towers near you; S.drops = supply drops.
const RAIDV = { doors: new Map(), pads: new Map(), beams: [], zapAt: 0 };
const RAID_PAD_GEO = new THREE.RingGeometry(0.85, 1.2, 32).rotateX(-Math.PI / 2);
const raidCrateMesh = new THREE.InstancedMesh(box(0.5, 0.5, 0.5), std('#facc15', { emissive: '#b45309', ei: 0.6 }), 64); raidCrateMesh.count = 0; raidCrateMesh.frustumCulled = false; worldRoot.add(raidCrateMesh);
const dropMesh = new THREE.InstancedMesh(box(0.9, 0.9, 0.9), std('#f97316', { emissive: '#c2410c', ei: 0.8 }), 4); dropMesh.count = 0; dropMesh.frustumCulled = false; worldRoot.add(dropMesh);
const dropBeam = new THREE.InstancedMesh(cyl(0.18, 0.18, 1, 8, 1), new THREE.MeshBasicMaterial({ color: 0xfdba74, transparent: true, opacity: 0.35, depthWrite: false }), 8); dropBeam.count = 0; dropBeam.frustumCulled = false; worldRoot.add(dropBeam);
for (let i = 0; i < 8; i++) { const b = new THREE.Mesh(box(0.06, 0.06, 1), new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0, depthWrite: false })); b.visible = false; b.userData.life = 0; worldRoot.add(b); RAIDV.beams.push(b); }
function raidBeam(m) {   /* server 'zap': a beam from the shooter to what they hit */
  const o = m.from === S.myId ? { rx: S.x, ry: S.y } : S.players.get(m.from); if (!o) return;
  const b = RAIDV.beams.find((x) => !x.visible) || RAIDV.beams[0], a = new THREE.Vector3(o.rx, 1.25, o.ry), z = new THREE.Vector3(m.x, m.z || 1.2, m.y);
  b.position.copy(a).lerp(z, 0.5); b.scale.set(1, 1, Math.max(0.1, a.distanceTo(z))); b.lookAt(z); b.visible = true; b.userData.life = 0.18; b.material.opacity = 0.9;
  if (dist(S.x, S.y, m.x, m.y) < 20) sfx('gun');
}
function raidZap() {
  const R = S.me && S.me.raid; if (!R || !R.gun) { toast('⚡ Buy a Blaster in ⚔️ Raid (toolbar) to zap laser doors and raiders.'); return; }
  if (S.f > 0 || S.inMine || S.map) return;
  const now = performance.now(); if (now - RAIDV.zapAt < RAID.ZAP_CD * 1000) return;
  camera.getWorldDirection(v3); const fx = v3.x, fz = v3.z, fl = Math.hypot(fx, fz) || 1;
  let best = null; const cand = (x, y, msg) => { const dx = x - S.x, dy = y - S.y, dd = Math.hypot(dx, dy); if (dd > RAID.ZAP_RANGE || dd < 0.2) return;
    const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dy * fz) / (dd * fl)))), sc = ang * (1 + dd / 20); if (ang < 0.45 && (!best || sc < best.sc)) best = { sc, msg }; };
  for (const [id, b] of Object.entries(S.raid || {})) if (String(id) !== String(S.myId) && b[1] > 0 && b[2] > 0) { const F = G.footOf([b[3], b[4]]); cand((F.doorX0 + F.doorX1) / 2, F.y1, { t: 'zap', door: id }); }
  const myF = S.me.home && G.footOf(S.me.home); if (myF) for (const [id, o] of S.players) if (G.inFoot(myF, o.rx, o.ry)) cand(o.rx, o.ry, { t: 'zap', id });
  const bnt = R.bounty && R.bounty.from, esc = new Set((S.escapes || []).map((e) => e.id));   /* FUN-I: a thief who is outside with a crate, or the one you have a bounty on (the server checks whose crate it is) */
  for (const [id, o] of S.players) if ((esc.has(id) && R.underRaid && R.underRaid.by === id) || id === bnt) cand(o.rx, o.ry, { t: 'zap', id });
  if (S.solo) { const q = S.solo; if (q.hp > 0) cand(q.x, q.y, { t: 'zap', solo: 'v' }); q.g.forEach((hp, i) => { if (hp > 0) { const g = RAID.soloGuard(q, i, q.g.length, performance.now() - q.t0); cand(g.x, g.y, { t: 'zap', solo: i }); } }); }   /* 🤖 */
  if (!best) { toast(S.solo ? '⚡ Aim at the shield or a guard (within 12 tiles).' : '⚡ Aim at a laser door, a raider inside your tower, or a thief running off with your crate.'); return; }
  RAIDV.zapAt = now; send(best.msg);
}
/* 🛸 Quaternius SciFi props for the loot: a chest per supply drop, a crate per crate on a Collector Pad (pooled; they move, so no distance cull).
   Until a model has loaded the old box is drawn instead. */
const RAID_PROPS = { drop: [], crate: [] };
function raidProp(kind, i) { const L = RAID_PROPS[kind]; if (!L[i]) { const h = prop(worldRoot, kind === 'drop' ? 'sfChest' : 'sfCrate', 0, 0, 0, { h: kind === 'drop' ? 0.85 : 0.48 }); h.userData.noCull = true; h.visible = false; L[i] = h; } return L[i]; }
/* 🤖 FUN-I: the solo raid vault (S.solo from the server, only you see it): bay + shield + circling guard robots + red rings where shots land */
const SOLOV = { clear: '', grp: null, shots: [], rings: [], bots: [], key: '' };
function soloTrees(k) { if (SOLOV.clear === k) return; for (const c of [SOLOV.clear, k]) { const e = c && treeByChunk.get(c), r = e && treeRegs.get(e.rk); if (r) { r.dirty = true; treeDirty = true; } } SOLOV.clear = k; }
function soloFrame(t, dt) {
  const q = S.solo; if (!q || S.f > 0 || S.inMine) { if (SOLOV.grp) SOLOV.grp.visible = false; return; }
  if (!SOLOV.grp) {
    const g = SOLOV.grp = new THREE.Group(); worldRoot.add(g); const bay = raidBayMesh(); bay.position.y = 0.34; g.add(bay);
    SOLOV.crate = new THREE.Mesh(box(0.7, 0.7, 0.7), std('#facc15', { emissive: '#b45309', ei: 0.6 })); SOLOV.crate.position.y = 0.72; g.add(SOLOV.crate);
    SOLOV.shield = new THREE.Mesh(new THREE.SphereGeometry(2.3, 24, 14), new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide })); SOLOV.shield.position.y = 0.6; g.add(SOLOV.shield);
    SOLOV.edge = new THREE.Mesh(new THREE.RingGeometry(RAID.SOLO_R - 0.35, RAID.SOLO_R, 72).rotateX(-Math.PI / 2), Object.assign(decal(glow('#38bdf8', 0.9).clone()), { transparent: true, depthWrite: false })); SOLOV.edge.position.y = 0.2; g.add(SOLOV.edge);
    for (let i = 0; i < 8; i++) { const r = new THREE.Mesh(new THREE.CircleGeometry(RAID.SOLO_SHOT_R, 28).rotateX(-Math.PI / 2), Object.assign(decal(new THREE.MeshBasicMaterial({ color: 0xff2244 })), { transparent: true, depthWrite: false })); r.visible = false; r.position.y = 0.24 + i * 0.02; g.add(r); SOLOV.rings.push(r); }
  }
  const g = SOLOV.grp, now = performance.now(), ms = now - q.t0; g.visible = true; g.position.set(q.x, 0, q.y); const T = RAID.SOLO[q.tier];
  SOLOV.shield.visible = q.hp > 0; SOLOV.shield.material.opacity = 0.14 + 0.24 * (q.hp / T.hp) + 0.04 * Math.sin(t * 7);
  SOLOV.crate.visible = !q.carry; SOLOV.crate.rotation.y = t; SOLOV.edge.material.color.set(q.carry ? '#4ade80' : '#38bdf8');
  const kind = q.tier >= 3 ? 'mech' : q.tier >= 1 ? 'drone' : 'worker', src = ensureConvRobot(kind), key = q.t0 + kind + (src ? 1 : 0);
  if (SOLOV.key !== key) { SOLOV.key = key; for (const b of SOLOV.bots) g.remove(b); SOLOV.bots = q.g.map(() => { const b = new THREE.Group(); if (src) { const m = src.scene.clone(true); m.scale.setScalar(1.7 / src.h); b.add(m); } else { const m = new THREE.Mesh(box(0.8, 1.5, 0.6), std('#475569')); m.position.y = 0.75; b.add(m); }
    const eye = new THREE.Mesh(box(0.7, 0.1, 0.1), glow('#ff3355', 2)); eye.position.set(0, 2, 0); b.add(eye); g.add(b); return b; }); }
  SOLOV.bots.forEach((b, i) => { b.visible = q.g[i] > 0; const p = RAID.soloGuard({ x: 0, y: 0 }, i, q.g.length, ms); b.position.set(p.x, 0.1, p.y); b.rotation.y = Math.atan2(S.x - q.x - p.x, S.y - q.y - p.y); });
  SOLOV.shots = SOLOV.shots.filter((z) => now - z.at < z.ms + 180); SOLOV.rings.forEach((r, i) => { const z = SOLOV.shots[i]; r.visible = !!z; if (!z) return; const k = (now - z.at) / z.ms; r.position.x = z.x - q.x; r.position.z = z.y - q.y; r.scale.setScalar(k < 1 ? 0.35 + 0.65 * k : 1); r.material.opacity = k < 1 ? 0.35 + 0.3 * k : 0.9; });
}
/* 🏦 FUN-I: the Vault Bay (the thing to defend / steal) by the front door: a gold-rimmed podium + a sign with the crate count */
let _bayGeo = null;
function raidBayMesh() {
  _bayGeo ||= { base: cyl(1.35, 1.5, 0.2, 28), rim: cyl(1.38, 1.38, 0.04, 28), post: box(0.1, 1.5, 0.1), dark: std('#27324a'), gold: std('#facc15', { emissive: '#b45309', ei: 0.45 }) };
  const g = new THREE.Group(), add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); };
  add(_bayGeo.base, _bayGeo.dark, 0, -0.14, 0); add(_bayGeo.rim, _bayGeo.gold, 0, -0.035, 0);
  for (const sx of [-1, 1]) add(_bayGeo.post, _bayGeo.gold, sx * 1.15, 0.7, 0.75);
  return g;
}
function raidBaySign(pm, id, n) {
  const own = id === String(S.myId), R = own && S.me && S.me.raid, txt = own ? `🏦 ${n}/${RAID.CRATE_MAX}${n && R ? ` · $${fmt(R.crateV)}` : ' crates'}` : n ? `💰 ${n} crate${n > 1 ? 's' : ''}` : '🏦 Vault Bay';
  if (pm.userData.signT === txt) return; const old = pm.userData.sign; if (old) { pm.remove(old); old.material.map.dispose(); old.material.dispose(); }
  const sp = textSprite(txt, { color: n ? '#fde047' : '#cbd5e1', size: 40, scale: 0.55, bill: true, bg: 'rgba(15,23,42,.8)' }); sp.position.set(0, 1.75, 0.3); pm.add(sp); pm.userData.sign = sp; pm.userData.signT = txt;
}
function raidFrame(t, dt) {
  soloFrame(t, dt);
  const seen = new Set(), FH = G.TOWER.FH; let cn = 0, cp = 0;
  for (const [id, b] of Object.entries(S.raid || {})) {
    seen.add(id); const [n, lv, hp, hx, hy] = b, F = G.footOf([hx, hy]), pad = RAID.padOf(G.vaultOf([hx, hy]), F);
    let pm = RAIDV.pads.get(id); if (!pm) { pm = new THREE.Mesh(RAID_PAD_GEO, Object.assign(decal(glow('#facc15', 0.9).clone()), { transparent: true, depthWrite: false })); pm.position.set(pad.x, 0.145, pad.y); pm.position.y = 0.32; pm.add(raidBayMesh()); worldRoot.add(pm); RAIDV.pads.set(id, pm); }
    pm.visible = S.f === 0; raidBaySign(pm, id, n);
    pm.material.opacity = n ? 0.6 + 0.3 * Math.sin(t * 5) : 0.35;
    if (S.f === 0) for (let i = 0; i < n && cn + cp < 64; i++) { const px = pad.x + (i % 2 ? 0.3 : -0.3), py = 0.57 + (i >= 2 ? 0.5 : 0), pz = pad.y + (i % 2 ? -0.1 : 0.15), h = raidProp('crate', cp);
      if (h.children.length) { h.position.set(px, py - 0.25, pz); h.rotation.y = 0.3 * i; h.visible = true; cp++; continue; }
      _m.makeRotationY(0.3 * i); _m.setPosition(px, py, pz); raidCrateMesh.setMatrixAt(cn++, _m); }
    let dm = RAIDV.doors.get(id);
    if (lv > 0 && hp > 0) {
      if (!dm) { dm = new THREE.Mesh(box(F.doorX1 - F.doorX0, FH - 0.7, 0.05), new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide })); dm.position.set((F.doorX0 + F.doorX1) / 2, 0.15 + (FH - 0.7) / 2, F.y1); worldRoot.add(dm); RAIDV.doors.set(id, dm); }
      dm.visible = true; dm.material.opacity = (0.18 + 0.32 * hp) * (0.85 + 0.15 * Math.sin(t * 9 + hx)); dm.material.color.setHSL(0.995, 1, 0.42 + 0.12 * hp);
    } else if (dm) dm.visible = false;
  }
  for (const [id, m] of RAIDV.pads) if (!seen.has(id)) { worldRoot.remove(m); m.material.dispose(); if (m.userData.sign) { m.userData.sign.material.map.dispose(); m.userData.sign.material.dispose(); } RAIDV.pads.delete(id); }
  for (const [id, m] of RAIDV.doors) if (!seen.has(id)) { worldRoot.remove(m); m.material.dispose(); RAIDV.doors.delete(id); }
  flushInst(raidCrateMesh, cn); for (let i = cp; i < RAID_PROPS.crate.length; i++) RAID_PROPS.crate[i].visible = false;
  let dn = 0, db = 0; for (const d of S.drops || []) { if (dn >= 4) break; const age = (d.age || 0) / 1000, fall = Math.max(0, 1 - age / RAID.DROP_LAND); d.age = (d.age || 0) + dt * 1000; const k = dn, h = raidProp('drop', k);
    if (h.children.length) { h.position.set(d.x, fall * 50, d.y); h.rotation.y = fall * 6; h.visible = true; } else { _m.makeRotationY(fall * 6); _m.setPosition(d.x, 0.45 + fall * 50, d.y); dropMesh.setMatrixAt(db++, _m); h.visible = false; }
    _m.makeScale(1, 60, 1); _m.setPosition(d.x, 30, d.y); dropBeam.setMatrixAt(k, _m); dn++; }
  for (let i = dn; i < RAID_PROPS.drop.length; i++) RAID_PROPS.drop[i].visible = false;
  let bn = dn; for (const e of S.escapes || []) { if (bn >= 8) break; const o = e.id === S.myId ? null : S.players.get(e.id); if (!o) continue; _m.makeScale(1, 24, 1); _m.setPosition(o.rx, 14, o.ry); dropBeam.setMatrixAt(bn++, _m); }   /* FUN-I: a light over every thief on the run */
  flushInst(dropMesh, db); flushInst(dropBeam, bn);
  for (const b of RAIDV.beams) if (b.visible) { b.userData.life -= dt; b.material.opacity = Math.max(0, b.userData.life / 0.18) * 0.9; if (b.userData.life <= 0) b.visible = false; }
  const R = S.me && S.me.raid, hud = $('raidHud');
  if (hud) {
    let txt = ''; if (R && RAIDV.meR !== R) { RAIDV.meR = R; RAIDV.off = (R.now || Date.now()) - Date.now(); }   /* the server's clock, not this PC's */
    if (R && R.carry) {
      const escLeft = R.escapeUntil ? Math.max(0, Math.ceil((R.escapeUntil - Date.now() - RAIDV.off) / 1000)) : 0;
      txt = escLeft > 0 ? `💰 Escaping with $${fmt(R.carry)} — survive ${escLeft}s!` : `💰 Stolen crate ($${fmt(R.carry)}): run out the front door! (-25% speed)`;
    } else if (S.solo) { const q = S.solo, sec = Math.max(0, Math.ceil((RAID.SOLO_MS - (performance.now() - q.t0)) / 1000)), T = RAID.SOLO[q.tier];
      txt = `${T.icon} ${sec}s · ${'❤️'.repeat(Math.max(0, q.lives - q.hits))} · ${q.carry ? `Run out of the ring with $${fmt(q.loot)}!` : q.hp > 0 ? `Shoot the shield (${TOUCH ? '⚡' : 'Q'}): ${Math.ceil(100 * q.hp / T.hp)}%` : 'Grab the crate!'}`;
    } else if (R && R.underRaid) {
      const el2 = R.underRaid.escapeUntil ? Math.max(0, Math.ceil((R.underRaid.escapeUntil - Date.now() - RAIDV.off) / 1000)) : 0, nm = R.underRaid.name || 'A raider';
      txt = R.underRaid.escapeUntil ? `🏃 ${nm} is running off with $${fmt(R.underRaid.carry)}! Zap them (${TOUCH ? '⚡' : 'Q'}): ${el2}s` : R.underRaid.carry ? `🚨 ${nm} has your crate ($${fmt(R.underRaid.carry)})! Zap them ${RAID.KO_HITS}× (${TOUCH ? '⚡' : 'Q'})` : `🚨 ${nm} is at your front door!`;
    }
    if (hud.dataset.t !== txt) {
      hud.dataset.t = txt;
      hud.innerHTML = '';
      if (txt) {
        hud.append(document.createTextNode(txt));
        if (R && R.underRaid && !R.carry) {
          hud.append(el('button', { class: 'btn primary', style: 'pointer-events:auto;margin-left:10px;padding:3px 10px;font-size:12px', onclick: () => send({ t: 'raidDefend' }) }, '🚨 Defend Lobby'));
        }
      }
      hud.classList.toggle('hidden', !txt);
    }
  }
}
// =====================================================================
// Prison mine (private instance, rendered far from the world)
// =====================================================================
const MINE_ORIGIN = new THREE.Vector3(-4000, 0, -4000);
const mineRoot = new THREE.Group(); mineRoot.position.copy(MINE_ORIGIN); mineRoot.visible = false; scene.add(mineRoot);
const MINE_SZ = (() => { const v = +store.get('ct3_mineSize'); return v >= 4 && v <= G.MINE.maxSize ? v : G.MINE.W; })();   /* last known size: saves a rebuild on login */
let MW = MINE_SZ, MD = MINE_SZ; const MH = G.MINE.H, MINE_CAP = G.MINE.maxSize * G.MINE.maxSize * G.MINE.H;   /* the mine grows with rank: resizeMine() */
const mineIdx = (x, y, z) => (y * MD + z) * MW + x;
// Mine blocks: high-res modded-Minecraft-style POM + procedural 3D heightfield + bumpy analytical normals + protruding glossy ore veins
const mineKind = new THREE.InstancedBufferAttribute(new Float32Array(MINE_CAP), 1);
const mineVoxelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.08 });
mineVoxelMat.onBeforeCompile = (sh) => {
  sh.uniforms.uTime = SHADER_TIME;
  sh.uniforms.uPom = POM_STR;
  sh.vertexShader = 'attribute float aKind;\nvarying float vKind;\nvarying vec3 vLocal;\nvarying vec3 vWorld;\n' + sh.vertexShader
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind; vLocal = position;')
    .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvWorld = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;\n#else\nvWorld = (modelMatrix * vec4(position, 1.)).xyz;\n#endif');
  sh.fragmentShader = `uniform float uTime;\nuniform float uPom;\nvarying float vKind;\nvarying vec3 vLocal;\nvarying vec3 vWorld;\nfloat oreGlow = 0.0;\nfloat mvVein = 0.0;\nfloat mvH = 0.5;\nvec2 mvUv = vec2(0.0);\nvec3 mvCell = vec3(0.0);\nvec3 mvU = vec3(1.,0.,0.);\nvec3 mvV = vec3(0.,1.,0.);\nvec3 mvN = vec3(0.,0.,1.);\n` + GLSL_HASH + GLSL_VNOISE + `
float mvOreMask(vec2 fuv, vec3 cell) {
  vec2 fc = floor(fuv * 3.0);
  vec2 fo = vec2(hash13(vec3(fc, 1.) + cell * 7.), hash13(vec3(fc, 2.) + cell * 7.)) * 0.28 - 0.14;
  float sd = length(fract(fuv * 3.0) - 0.5 - fo);
  float sr = 0.16 + 0.15 * hash13(vec3(fc, 4.) + cell * 7.);
  return step(0.42, hash13(vec3(fc, 3.) + cell * 7.)) * (1.0 - smoothstep(sr - 0.07, sr + 0.04, sd));
}
float mvHeight(vec2 uv, vec3 cell, float kind) {
  // Multi-octave chiseled rock + block edge bevel
  float fbm = vnoise(vec3(uv * 5.0, cell.z)) * 0.45 + vnoise(vec3(uv * 13.0, cell.x + 3.1)) * 0.35 + vnoise(vec3(uv * 29.0, cell.y + 7.7)) * 0.20;
  // Crisp cobblestone/masonry crack grooves
  vec2 q = fract(uv * 2.0 + vec2(fbm * 0.12));
  float crack = smoothstep(0.0, 0.09, min(min(q.x, 1. - q.x), min(q.y, 1. - q.y)));
  float h = 0.28 + fbm * 0.44 * (0.45 + 0.55 * crack);
  if (kind > 10.5 && kind < 11.5) {
    vec2 pg = fract(uv * 5.0);
    float peb = 1.0 - smoothstep(0.18, 0.48, length(pg - 0.5));
    h = 0.22 + peb * 0.65 + fbm * 0.15;
  } else if (kind > 14.5 && kind < 15.5) {
    float stick = abs(sin(uv.x * 18.85));
    float band = 1.0 - step(0.15, abs(fract(uv.y) - 0.5));
    h = mix(0.35 + stick * 0.45, 0.88, band);
  } else if (kind > 16.5) {
    float plank = 0.55 + 0.28 * sin(uv.y * 12.56);
    float band = 1.0 - step(0.08, abs(fract(uv.y) - 0.5));
    h = mix(plank + fbm * 0.12, 0.94, band);
  } else if (kind >= 1.5 && (kind < 9.5 || (kind > 11.5 && kind < 14.5))) {
    float v = mvOreMask(uv, cell);
    h = clamp(h * 0.72 + v * 0.58, 0.0, 1.0);
  }
  return clamp(h, 0.0, 1.0);
}
` + sh.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      mvCell = floor((vWorld - vLocal) * 2.0 + 0.5);
      vec3 al = abs(vLocal);
      if (al.x > al.y && al.x > al.z) { mvUv = vWorld.yz; mvU = vec3(0., 1., 0.); mvV = vec3(0., 0., 1.); mvN = vec3(sign(vLocal.x), 0., 0.); }
      else if (al.y > al.z) { mvUv = vWorld.xz; mvU = vec3(1., 0., 0.); mvV = vec3(0., 0., 1.); mvN = vec3(0., sign(vLocal.y), 0.); }
      else { mvUv = vWorld.xy; mvU = vec3(1., 0., 0.); mvV = vec3(0., 1., 0.); mvN = vec3(0., 0., sign(vLocal.z)); }
      /* 6-step Steep Parallax Occlusion Mapping on every mine block face */
      float mPom = clamp(uPom, 0., 2.5) * (1. - smoothstep(14., 42., distance(vWorld, cameraPosition)));
      if (mPom > 0.02) {
        vec3 vd = normalize(cameraPosition - vWorld);
        vec2 stepUv = vec2(dot(vd, mvU), dot(vd, mvV)) / max(abs(dot(vd, mvN)), 0.35) * (0.042 * mPom) / 6.0;
        float cur = 1.0;
        for (int i = 0; i < 6; i++) {
          mvH = mvHeight(mvUv, mvCell, vKind);
          if (cur <= mvH) break;
          mvUv -= stepUv; cur -= 1.0 / 6.0;
        }
      } else {
        mvH = mvHeight(mvUv, mvCell, vKind);
      }
      float n = hash13(mvCell), fbmC = vnoise(vec3(mvUv * 7.0, mvCell.z)) * 0.6 + vnoise(vec3(mvUv * 19.0, mvCell.x)) * 0.4;
      vec3 base = diffuseColor.rgb, col;
      if (vKind < 1.5) col = base * (0.58 + fbmC * 0.36 + n * 0.10);
      else if (vKind > 9.5 && vKind < 10.5) col = base * (0.78 + fbmC * 0.32) * (1.0 - 0.32 * step(0.84, hash13(floor(vec3(mvUv * 5.0, mvCell.z)))));
      else if (vKind > 10.5 && vKind < 11.5) col = base * (0.52 + mvH * 0.58);
      else if (vKind > 13.5 && vKind < 14.5) { col = base * (0.72 + mvH * 0.48); oreGlow = 0.9; mvVein = 1.0; }
      else if (vKind > 14.5 && vKind < 15.5) { float band = 1.0 - step(0.14, abs(vLocal.y)); col = mix(base * (0.78 + mvH * 0.32), vec3(0.95, 0.93, 0.87), band); }
      else if (vKind > 15.5 && vKind < 16.5) { float bone = step(0.72, hash13(floor(vec3(mvUv * 5.0, mvCell.z)) + 3.0)); col = mix(base * (0.72 + fbmC * 0.32), vec3(0.94, 0.90, 0.78), bone); }
      else if (vKind > 16.5) { float plank = step(0.5, fract(vLocal.y * 2.0 + 0.5)), gb = 1.0 - step(0.07, abs(vLocal.y)); col = mix(base * (0.68 + 0.24 * plank + fbmC * 0.14), vec3(1.0, 0.78, 0.22), gb); oreGlow = 0.35 * gb; mvVein = gb; }
      else {
        mvVein = mvOreMask(mvUv, mvCell);
        col = mix(vec3(0.34, 0.35, 0.40) * (0.62 + fbmC * 0.40 + n * 0.12), base * (0.88 + mvH * 0.38), mvVein);
        oreGlow = mvVein * step(5.5, vKind);
      }
      vec3 a = abs(vLocal) * 2.04;
      float m1 = max(a.x, max(a.y, a.z)), m2 = a.x + a.y + a.z - m1 - min(a.x, min(a.y, a.z));
      col *= (1.0 - smoothstep(0.76, 0.98, m2) * 0.44) * mix(1.0, 0.64 + 0.44 * mvH, clamp(uPom * 0.6, 0., 1.));
      diffuseColor.rgb = col;`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(clamp(0.92 - mvH * 0.25, 0.45, 0.98), 0.16, mvVein);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (uPom > 0.01) {
        float eps = 0.018;
        float hU = mvHeight(mvUv + vec2(eps, 0.0), mvCell, vKind);
        float hV = mvHeight(mvUv + vec2(0.0, eps), mvCell, vKind);
        float bS = (1.6 + 2.2 * uPom) * 0.11;
        vec3 wn = normalize(mvN - mvU * ((hU - mvH) / eps) * bS - mvV * ((hV - mvH) / eps) * bS);
        normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);
      }`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * oreGlow * (0.55 + 0.35 * sin(uTime * 2.2 + vWorld.x * 1.3 + vWorld.y * 0.7));`);
};
mineVoxelMat.customProgramCacheKey = () => 'mineVoxel-pom';
const mineBlockMesh = new THREE.InstancedMesh(boxRaw(0.98, 0.98, 0.98), mineVoxelMat, MINE_CAP);   // plain cubes: the voxel shader draws the bevels
mineBlockMesh.geometry = mineBlockMesh.geometry.clone(); mineBlockMesh.geometry.setAttribute('aKind', mineKind);
mineBlockMesh.castShadow = mineBlockMesh.receiveShadow = true; mineBlockMesh.setColorAt(0, new THREE.Color()); mineRoot.add(mineBlockMesh);
const mineGlowMesh = new THREE.InstancedMesh(boxRaw(1.0, 1.0, 1.0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false }), MINE_CAP);
mineRoot.add(mineGlowMesh);
let mineBlocks = null, mineInstToIdx = [];
// ---------- Prison 2.0 effects: proc enchants, bombs, combo, Mine Bot drones, rock-tinted cave ----------
const MINE_FX = { wallMat: null, rings: [], beams: [], flashes: [], drones: [], themeRank: -1, combo: { n: 0, cm: 1, at: 0 } };
const FX_RING_GEO = (() => { const g = new THREE.RingGeometry(0.85, 1, 48); g.userData.keep = true; return g; })(), FX_BEAM_GEO = keep(boxRaw(1, 0.12, 0.12)), FX_BALL_GEO = (() => { const g = new THREE.SphereGeometry(1, 24, 16); g.userData.keep = true; return g; })();
function fxRing(x, y, z, col, max, life = 0.6) { const m = new THREE.Mesh(FX_RING_GEO, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); mineRoot.add(m); MINE_FX.rings.push({ m, t: 0, life, max }); }
function fxBeam(x0, y, z0, x1, z1, col) { const len = Math.hypot(x1 - x0, z1 - z0) + 1, m = new THREE.Mesh(FX_BEAM_GEO, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending })); m.scale.set(len, 1, 1); m.position.set((x0 + x1) / 2 + 0.5, y + 0.5, (z0 + z1) / 2 + 0.5); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0); mineRoot.add(m); MINE_FX.beams.push({ m, t: 0, life: 0.45 }); }
function fxFlash(x, y, z, col, r, life = 0.5) { const m = new THREE.Mesh(FX_BALL_GEO, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })); m.position.set(x, y, z); mineRoot.add(m); MINE_FX.flashes.push({ m, t: 0, life, r }); }
function tickProcFx(dt, t) {
  for (const L of [MINE_FX.rings, MINE_FX.beams, MINE_FX.flashes]) for (let i = L.length - 1; i >= 0; i--) {
    const e = L[i]; e.t += dt; const k = e.t / e.life; if (k >= 1) { mineRoot.remove(e.m); e.m.material.dispose(); L.splice(i, 1); continue; }
    if (L === MINE_FX.rings) { const s = 0.5 + k * e.max; e.m.scale.set(s, s, s); e.m.material.opacity = 0.9 * (1 - k); }
    else if (L === MINE_FX.beams) { e.m.scale.y = e.m.scale.z = 1 + 2 * Math.sin(k * Math.PI); e.m.material.opacity = 1 - k; }
    else { const s = e.r * (0.3 + 0.7 * Math.sin(Math.min(1, k * 1.6) * Math.PI / 2)); e.m.scale.set(s, s, s); e.m.material.opacity = 0.8 * (1 - k); }
  }
  // Mine Bots: little drones circling over the pit, firing short beams down into the rock
  const want = 0;   /* Mine Bots were retired (Mine 3.5) */
  while (MINE_FX.drones.length < want) {
    const g = new THREE.Group(), body = new THREE.Mesh(box(0.42, 0.18, 0.42), std('#cbd5e1', { metal: 0.8, rough: 0.25 })), eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), glow('#22d3ee', 3)); eye.position.set(0.22, 0, 0);
    const rotor = new THREE.Mesh(cyl(0.34, 0.34, 0.02, 16), std('#1f2937', { opacity: 0.55 })); rotor.position.y = 0.14; const beam = new THREE.Mesh(boxRaw(0.05, 1, 0.05), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(body, eye, rotor, beam); mineRoot.add(g); MINE_FX.drones.push({ g, rotor, beam, seed: MINE_FX.drones.length * 1.7 + 0.3 });
  }
  while (MINE_FX.drones.length > want) { const d = MINE_FX.drones.pop(); mineRoot.remove(d.g); }
  const lvl = S.me ? S.me.mine.botLv || 0 : 0;
  for (const d of MINE_FX.drones) {
    const a = t * (0.25 + 0.03 * d.seed) + d.seed * 2.1, r = 3.5 + (d.seed % 3), x = MW / 2 + Math.cos(a) * r, z = MD / 2 + Math.sin(a) * r, y = MH + 4.4 + Math.sin(t * 2 + d.seed) * 0.4;   /* above head height */
    d.g.position.set(x, y, z); d.g.rotation.y = -a; d.rotor.rotation.y = t * 30;
    const on = Math.sin(t * (2.2 + lvl * 0.2) + d.seed * 3) > 0.2, depth = 3 + ((d.seed * 7) % 6); d.beam.visible = on; d.beam.scale.y = depth; d.beam.position.y = -depth / 2 - 0.1;
    d.beam.material.color.setHSL(0.52 - lvl * 0.03, 1, 0.55);
  }
  // the cave takes the colour of this rank's rock (walls, fog, lantern)
  if (S.me && S.me.mine.rank !== MINE_FX.themeRank && MINE_FX.wallMat) {
    MINE_FX.themeRank = S.me.mine.rank; const th = G.mineTheme(S.me.mine.rank);
    MINE_FX.wallMat.color.set(th.color).lerp(new THREE.Color('#ffffff'), 0.25).multiplyScalar(0.85); if (MINE_FX.caveMat) MINE_FX.caveMat.color.set(th.color).lerp(new THREE.Color('#ffffff'), 0.2).multiplyScalar(0.6);
    FOG_MINE.color.set(th.color).multiplyScalar(0.12); lantern.color.set(th.color).lerp(new THREE.Color('#ffd9a0'), 0.7);
  }
  if (MINE_FX.lavaMat) { MINE_FX.lavaMat.emissiveIntensity = 1.4 + Math.sin(t * 1.3) * 0.35; MINE_FX.lavaLight.intensity = 36 + Math.sin(t * 1.3) * 8; }
  if (MINE_FX.fallTex) MINE_FX.fallTex.offset.y = (t * 0.6) % 1;
  if (MINE_FX.anvilSpark) { MINE_FX.anvilSpark.visible = Math.sin(t * 7) > 0.6; MINE_FX.anvilSpark.rotation.y = t * 9; }
  if (MINE_FX.infOrb) { MINE_FX.infOrb.position.y = MH + 1.35 + Math.sin(t * 2) * 0.12; MINE_FX.infOrb.rotation.y = t; MINE_FX.infRing.rotation.set(t * 0.9, t * 1.3, 0); }
  momentumTarget(t); momentumHud(performance.now());
  // combo HUD
  const cb = MINE_FX.combo, win = G.COMBO.window(S.me ? S.me.mine.ench.frenzy || 0 : 0) * 1000, left = win - (performance.now() - cb.at), el2 = $('comboHud');
  if (el2) { const show = S.inMine && cb.n >= 3 && left > 0; el2.classList.toggle('hidden', !show); if (show) { el2.querySelector('.cn').textContent = cb.n; el2.querySelector('.cm').textContent = '×' + cb.cm.toFixed(2); el2.querySelector('.cbar').style.width = Math.max(0, (left / win) * 100) + '%'; el2.classList.toggle('hot', cb.cm >= 1.3); } }
}
// throw a bomb at the block you're aiming at (Q: Mine Bomb, Shift+Q: Mega Bomb)
const caveGrp = new THREE.Group(); mineRoot.add(caveGrp);   /* everything built around the pit: rebuilt when the mine changes size */
function buildCave() { // the cavern around the pit (Mine 3.0): rock walls and a ceiling with stalactites, glowing crystals, timber supports,
  // a mine-cart track, a lava pool, a waterfall, props and the Workshop anvil. The rock takes each rank's colour (tickProcFx).
  const wallMat = texDetail(new THREE.MeshStandardMaterial({ map: TEX.rock, roughness: 1 }), 'rock', { tri: true }); TEX.rock.repeat.set(6, 3); MINE_FX.wallMat = wallMat;
  const caveTex = TEX.rock.clone(); caveTex.repeat.set(14, 5); caveTex.needsUpdate = true; caveTex.userData.keep = true;
  const caveMat = texDetail(new THREE.MeshStandardMaterial({ map: caveTex, roughness: 1, side: THREE.BackSide, color: 0x8a8090 }), 'rock', { tri: true }); MINE_FX.caveMat = caveMat;
  const cx = MW / 2, cz = MD / 2, add = (o) => { caveGrp.add(o); return o; }, rnd = (() => { let s = 1234; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const lump = (g, amt) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (Math.sin(x * 0.31 + y * 0.17) * Math.cos(z * 0.27 - y * 0.11) + Math.sin(x * 0.9 + z * 0.7) * 0.4) * amt; p.setXYZ(i, x * k, y, z * k); } g.computeVertexNormals(); return g; };
  // the pit: walls and a floor below the blocks
  const pitWalls = [[cx, MH / 2, -0.5, MW + 2, MH, 1], [cx, MH / 2, MD + 0.5, MW + 2, MH, 1], [-0.5, MH / 2, cz, 1, MH, MD], [MW + 0.5, MH / 2, cz, 1, MH, MD], [cx, -0.5, cz, MW + 2, 1, MD + 2]];
  for (const [x, y, z, w, h, d] of pitWalls) { const m = add(new THREE.Mesh(box(w, h, d), wallMat)); m.position.set(x, y, z); m.receiveShadow = true; }
  // the cavern floor around the pit
  for (const [x, z, w, d] of [[cx, -20, 90, 40], [cx, MD + 20, 90, 40], [-20, cz, 40, MD], [MW + 20, cz, 40, MD]]) { const s = add(new THREE.Mesh(box(w, 0.4, d), wallMat)); s.position.set(x, MH - 0.2, z); s.receiveShadow = true; }
  // walls + ceiling (seen from inside), lumpy so they read as rock
  const R = 36, wall = add(new THREE.Mesh(lump(new THREE.CylinderGeometry(R, R, 26, 48, 10, true), 0.08), caveMat)); wall.position.set(cx, MH + 12.5, cz);
  const ceil = add(new THREE.Mesh(lump(new THREE.SphereGeometry(R, 48, 14, 0, Math.PI * 2, 0, Math.PI / 2), 0.06), caveMat)); ceil.scale.y = 0.42; ceil.position.set(cx, MH + 25, cz);
  const rockMat = texDetail(new THREE.MeshStandardMaterial({ color: '#4b4553', roughness: 0.95 }), 'rock', { tri: true });
  for (let i = 0; i < 46; i++) {   // stalactites hanging from the ceiling
    const a = rnd() * Math.PI * 2, r = 6 + rnd() * 26, len = 1.5 + rnd() * 5, c = add(new THREE.Mesh(new THREE.ConeGeometry(0.3 + rnd() * 0.7, len, 6), rockMat));
    c.rotation.x = Math.PI; c.position.set(cx + Math.cos(a) * r, MH + 25 + 13 * Math.sqrt(Math.max(0, 1 - (r / R) ** 2)) - len / 2 - 0.5, cz + Math.sin(a) * r);
  }
  for (let i = 0; i < 26; i++) {   // stalagmites on the cavern floor (outside the track)
    const a = rnd() * Math.PI * 2, r = 20 + rnd() * 13, h = 1 + rnd() * 3.5, c = add(new THREE.Mesh(new THREE.ConeGeometry(0.4 + rnd() * 0.8, h, 6), rockMat)); c.position.set(cx + Math.cos(a) * r, MH + h / 2, cz + Math.sin(a) * r); c.castShadow = true;
  }
  // glowing crystal clusters along the walls, with a few coloured lights
  const crystalCols = ['#5eead4', '#a78bfa', '#f472b6', '#60a5fa', '#fde047'];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rnd() * 0.3, r = 31 + rnd() * 3, col = crystalCols[i % crystalCols.length], gx = cx + Math.cos(a) * r, gz = cz + Math.sin(a) * r, gy = MH + rnd() * 9;
    for (let k = 0; k < 4; k++) { const c = add(new THREE.Mesh(new THREE.OctahedronGeometry(0.35 + rnd() * 0.5), glow(col, 2.2))); c.scale.y = 2.2 + rnd() * 1.6; c.position.set(gx + (rnd() - 0.5) * 1.6, gy + rnd() * 1.2, gz + (rnd() - 0.5) * 1.6); c.rotation.set(rnd() - 0.5, rnd() * 3, rnd() - 0.5); }
    if (i % 4 === 0) { const l = add(new THREE.PointLight(new THREE.Color(col), 18, 20, 1.6)); l.position.set(gx * 0.92 + cx * 0.08, gy + 1.5, gz * 0.92 + cz * 0.08); }
  }
  // timber supports around the rim, lanterns hanging from the beams
  const wood = std('#6b4423', { rough: 0.85 }), woodDark = std('#4a2f18', { rough: 0.9 });
  const posts = [[-1.2, -1.2], [cx, -1.2], [MW + 1.2, -1.2], [-1.2, MD + 1.2], [cx, MD + 1.2], [MW + 1.2, MD + 1.2], [-1.2, cz], [MW + 1.2, cz]];
  for (const [x, z] of posts) { const p = add(new THREE.Mesh(box(0.35, 4.2, 0.35), wood)); p.position.set(x, MH + 2.1, z); p.castShadow = true; }
  for (const [x, z, w, d] of [[cx, -1.2, MW + 2.75, 0.3], [cx, MD + 1.2, MW + 2.75, 0.3], [-1.2, cz, 0.3, MD + 2.75], [MW + 1.2, cz, 0.3, MD + 2.75]]) { const bm = add(new THREE.Mesh(box(w, 0.3, d), woodDark)); bm.position.set(x, MH + 4.35, z); bm.castShadow = true; }
  for (const [x, z] of [[cx * 0.5, -1.2], [cx * 1.5, -1.2], [cx * 0.5, MD + 1.2], [cx * 1.5, MD + 1.2], [-1.2, cz * 0.5], [-1.2, cz * 1.5], [MW + 1.2, cz * 0.5], [MW + 1.2, cz * 1.5]]) {
    const ch = add(new THREE.Mesh(box(0.03, 0.8, 0.03), std('#1f2937'))); ch.position.set(x, MH + 3.8, z);
    const cage = add(new THREE.Mesh(box(0.26, 0.34, 0.26), std('#27272a', { metal: 0.7 }))); cage.position.set(x, MH + 3.25, z);
    const fl = add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), glow('#ffb347', 4))); fl.position.set(x, MH + 3.25, z);
  }
  // a mine-cart track looping around the pit, and two carts
  const T = 3.4, rail = std('#9ca3af', { metal: 0.85, rough: 0.3 }), tie = std('#5b3a1e', { rough: 0.9 });
  const loop = [[-T, -T, MW + T, -T], [MW + T, -T, MW + T, MD + T], [MW + T, MD + T, -T, MD + T], [-T, MD + T, -T, -T]];
  for (const [x0, z0, x1, z1] of loop) {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, nx = -Math.sin(ang), nz = Math.cos(ang);
    for (const s of [-0.45, 0.45]) { const r = add(new THREE.Mesh(box(len + 0.9, 0.08, 0.08), rail)); r.position.set(mx + nx * s, MH + 0.1, mz + nz * s); r.rotation.y = -ang; }
    for (let t = 0; t <= len; t += 0.9) { const k = add(new THREE.Mesh(box(0.22, 0.05, 1.3), tie)); k.position.set(x0 + Math.cos(ang) * t, MH + 0.025, z0 + Math.sin(ang) * t); k.rotation.y = -ang; }
  }
  for (const [x, z, r] of [[MW * 0.3, -T, 0], [MW + T, MD * 0.7, Math.PI / 2]]) {
    const cart = new THREE.Group(); cart.position.set(x, MH + 0.12, z); cart.rotation.y = r; add(cart);
    const body = new THREE.Mesh(box(1.5, 0.75, 1.0), std('#57534e', { metal: 0.6, rough: 0.45 })); body.position.y = 0.55; body.castShadow = true; cart.add(body);
    const load = new THREE.Mesh(box(1.3, 0.2, 0.8), std('#3f3a36')); load.position.y = 0.95; cart.add(load);
    for (let i = 0; i < 5; i++) { const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), glow(['#fbbf24', '#5ef2ff', '#e0245e', '#2ee56b', '#c06cff'][i], 1.4)); o.position.set(-0.45 + i * 0.22, 1.12, (i % 2 - 0.5) * 0.3); cart.add(o); }
    for (const [wx, wz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) { const wh = new THREE.Mesh(cyl(0.16, 0.16, 0.1, 12), std('#27272a', { metal: 0.7 })); wh.rotation.x = Math.PI / 2; wh.position.set(wx, 0.16, wz); cart.add(wh); }
  }
  // a lava pool (glowing, pulsing) and a waterfall
  const lavaMat = keep(new THREE.MeshStandardMaterial({ color: 0x7c2d12, emissive: 0xf97316, emissiveIntensity: 1.6, roughness: 0.6 })); MINE_FX.lavaMat = lavaMat;
  { const lx = -14, lz = MD + 12, pool = add(new THREE.Mesh(new THREE.CircleGeometry(4.2, 40), decal(lavaMat))); pool.rotation.x = -Math.PI / 2; pool.position.set(lx, MH + 0.04, lz);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, rk = add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.6 + rnd() * 0.5), rockMat)); rk.position.set(lx + Math.cos(a) * 4.5, MH + 0.25, lz + Math.sin(a) * 4.5); }
    const l = add(new THREE.PointLight(0xff7a1a, 40, 26, 1.5)); l.position.set(lx, MH + 2.5, lz); MINE_FX.lavaLight = l; }
  { const fallTex = canvasTex(32, 128, (g, w, h) => { g.fillStyle = '#1e3a8a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(186,230,253,${0.25 + Math.random() * 0.5})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 6 + Math.random() * 18); } }); fallTex.userData.keep = true; MINE_FX.fallTex = fallTex;
    const wx = MW + 18, wz = -14, fall = add(new THREE.Mesh(new THREE.PlaneGeometry(4, 18), keep(new THREE.MeshStandardMaterial({ map: fallTex, emissive: 0x60a5fa, emissiveMap: fallTex, emissiveIntensity: 0.9, transparent: true, opacity: 0.85, side: THREE.DoubleSide }))));
    fall.position.set(wx, MH + 9, wz); fall.lookAt(cx, MH + 9, cz);
    const pool = add(new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), decal(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, emissive: 0x3b82f6, emissiveIntensity: 0.5, roughness: 0.15, metalness: 0.2 })))); pool.rotation.x = -Math.PI / 2; pool.position.set(wx - 1.5, MH + 0.04, wz + 1.5); }
  // the sell chest, the Workshop anvil, and some props
  const chest = add(new THREE.Mesh(box(1.2, 0.9, 0.8), std('#a0522d', { rough: 0.8 }))); chest.position.set(MW + 5.5, MH + 0.45, cz); chest.castShadow = true;
  { const lid = add(new THREE.Mesh(box(1.26, 0.12, 0.86), std('#fbbf24', { metal: 0.8, rough: 0.3 }))); lid.position.set(MW + 5.5, MH + 0.96, cz); }
  const chestLbl = textSprite('💰 Sell chest (F)', { color: '#fde68a', size: 48, scale: 0.8 }); chestLbl.position.set(MW + 5.5, MH + 1.8, cz); chestLbl.rotation.y = -Math.PI / 2; add(chestLbl);
  { const ax = -5.5, base = add(new THREE.Mesh(box(0.7, 0.6, 0.7), std('#3f3f46', { metal: 0.6 }))); base.position.set(ax, MH + 0.3, cz);
    const top = add(new THREE.Mesh(box(1.3, 0.35, 0.6), std('#71717a', { metal: 0.85, rough: 0.25 }))); top.position.set(ax, MH + 0.78, cz); top.castShadow = true;
    const horn = add(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 4), std('#71717a', { metal: 0.85, rough: 0.25 }))); horn.rotation.z = Math.PI / 2; horn.position.set(ax + 0.85, MH + 0.8, cz);
    const sparks = add(new THREE.Mesh(new THREE.OctahedronGeometry(0.1), glow('#fde047', 3))); sparks.position.set(ax, MH + 1.1, cz); MINE_FX.anvilSpark = sparks;
    const lbl = textSprite('🛠️ Workshop (F)', { color: '#a5f3fc', size: 48, scale: 0.8 }); lbl.position.set(ax, MH + 1.9, cz); lbl.rotation.y = Math.PI / 2; add(lbl); MINE_FX.anvil = [ax, cz]; }
  /* 🔮 the Infuser: a rune cauldron (Mystery Tomes, runes, the rune poll) */
  { const ix = -5.2, iz = Math.min(MD + 4, cz + 5.5);
    const pot = add(new THREE.Mesh(cyl(0.75, 0.55, 0.8, 20), std('#312e81', { metal: 0.6, rough: 0.35 }))); pot.position.set(ix, MH + 0.4, iz); pot.castShadow = true;
    const rim = add(new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.07, 8, 28), std('#a78bfa', { metal: 0.8, rough: 0.25 }))); rim.rotation.x = Math.PI / 2; rim.position.set(ix, MH + 0.8, iz);
    const brew = add(new THREE.Mesh(new THREE.CircleGeometry(0.68, 24), glow('#c084fc', 1.6))); brew.rotation.x = -Math.PI / 2; brew.position.set(ix, MH + 0.74, iz);
    const orb = add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), glow('#f0abfc', 2.4))); orb.position.set(ix, MH + 1.35, iz); MINE_FX.infOrb = orb;
    const ring = add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 6, 32), glow('#e879f9', 2))); ring.position.set(ix, MH + 1.35, iz); MINE_FX.infRing = ring;
    const l2 = textSprite('🔮 Infuser · runes (F)', { color: '#f0abfc', size: 48, scale: 0.8 }); l2.position.set(ix, MH + 2.2, iz); add(l2); MINE_FX.infuser = [ix, iz]; }
  /* 📦 real props (public/models): barrels of TNT, crates, a lantern and a sledgehammer by the Workshop */
  for (const [x, z, k] of [[MW + 7.5, cz - 2, 'tnt'], [MW + 7.5, cz + 2.2, 'tnt'], [-7.5, cz + 2.5, 'tnt'], [MW + 8.3, cz - 0.1, 'crate2']]) prop(caveGrp, k, x, MH, z, { ry: rnd() * 6.28 });
  for (const [x, z, k, h] of [[MW + 7, cz - 4, 'crate', 0.9], [-7, cz - 3, 'crate2', 1.0], [-8.2, cz - 1.8, 'crate', 0.7]]) prop(caveGrp, k, x, MH, z, { ry: rnd() * 6.28, h });
  /* ⛏️ a miners' camp: a generator, an old tyre, a military crate with an ammo box on it */
  prop(caveGrp, 'generator', MW + 7.6, MH, cz + 4.6, { ry: -1.2, h: 0.75 }); prop(caveGrp, 'tyre', MW + 8.6, MH, cz + 3.4, { ry: 0.4, h: 0.3 });
  for (const [x, z, ry] of [[-6.2, cz - 6, 0], [MW + 6.2, cz - 6, 0], [-6.2, cz + 7, 0], [MW + 6.2, cz + 7, 0]]) prop(caveGrp, 'dSupport', x, MH, z, { ry });
  prop(caveGrp, 'dChest', -8.4, MH, cz + 0.9, { ry: Math.PI / 2 }); prop(caveGrp, 'dBarrel', MW + 8.6, MH, cz + 1.4, {}); prop(caveGrp, 'dBarrel', MW + 8.2, MH, cz + 2.4, { ry: 1 });
  prop(caveGrp, 'dBanner', -9.2, MH, cz - 4.6, { ry: Math.PI / 2 }); prop(caveGrp, 'dRocks', MW + 9, MH, cz - 5.5, { ry: 2 }); prop(caveGrp, 'dStones', -5.4, MH, cz + 5.8, {}); prop(caveGrp, 'dPot', -8.6, MH, cz + 2.2, {});
  prop(caveGrp, 'mcrate', -7.6, MH, cz + 4.8, { ry: 0.3, h: 0.55 }); prop(caveGrp, 'ammo', -7.6, MH + 0.55, cz + 4.8, { ry: 1.1, h: 0.22 });
  prop(caveGrp, 'crate', -7, MH + 1.0, cz - 3, { ry: 0.6, h: 0.6 });   /* stacked on the big crate */
  /* ⛺ Kenney Survival Kit: a tent with a camp fire and a bedroll, a smith's anvil bench, a woodpile, ore and a signpost */
  prop(caveGrp, 'sTent', MW + 9.4, MH, cz + 7.4, { ry: -Math.PI / 2 }); prop(caveGrp, 'sFire', MW + 7.2, MH, cz + 7.6, {}); prop(caveGrp, 'sFireStand', MW + 7.2, MH, cz + 7.6, { ry: 0.3 });
  prop(caveGrp, 'sBedroll', MW + 8.2, MH, cz + 9.3, { ry: 1.4 });
  prop(caveGrp, 'sAnvil', -8.6, MH, cz - 0.9, { ry: Math.PI / 2 }); prop(caveGrp, 'sBench', -8.6, MH, cz + 6.6, { ry: Math.PI / 2 });
  prop(caveGrp, 'sWood', -7.6, MH, cz + 7.9, { ry: 0.4 }); prop(caveGrp, 'sWood', -7.5, MH + 0.18, cz + 7.85, { ry: 0.2 }); prop(caveGrp, 'sStone', MW + 6.4, MH, cz + 9, { ry: 1 });
  prop(caveGrp, 'sSign', -5.2, MH, cz - 7.4, { ry: 0.3 });
  prop(caveGrp, 'lantern', -7.2, MH + 1.6, cz - 3.1, { ry: 0.3 });
  prop(caveGrp, 'hammer', -5.6, MH + 0.95, cz + 0.55, { ry: 1.2, h: 0.85 });
  prop(caveGrp, 'lantern', MW + 5.5, MH + 1.02, cz + 0.4, { h: 0.45 });
  /* 🪨 KayKit Resource Bits: ore piles and bar stacks around the camp */
  prop(caveGrp, 'rIronOre', -9.3, MH, cz - 2.8, { ry: 0.6 }); prop(caveGrp, 'rGoldBars', -7.3, MH, cz + 0.9, { ry: 1.2 });
  prop(caveGrp, 'rGoldOre', MW + 8.3, MH, cz - 7.1, { ry: 2 }); prop(caveGrp, 'rCopperOre', MW + 7.3, MH, cz - 7.5, { ry: 0.4 }); prop(caveGrp, 'rSilverStack', MW + 9.2, MH, cz - 7.3, { ry: 0.3 }); prop(caveGrp, 'rSilverOre', MW + 9.1, MH, cz - 3.6, { ry: 1.1 });
  /* 🔥 KayKit Dungeon + RPG Tools: lit torches by the timber arches, a grindstone, an ale keg, spare tools, the house gold by the sell chest */
  for (const x of [-5.6, MW + 5.6]) prop(caveGrp, 'kdTorch', x, MH, cz - 4.2, { h: 1.3 });
  prop(caveGrp, 'tGrind', -8.7, MH, cz - 6.5, { ry: Math.PI / 2, h: 1.0 });
  prop(caveGrp, 'kdKeg', -9.0, MH, cz + 3.7, { ry: Math.PI / 2, h: 1.15 });
  prop(caveGrp, 'tShovel', -9.4, MH, cz - 1.5, { ry: 0.4 }); prop(caveGrp, 'tPick', MW + 9.3, MH, cz - 1.6, { ry: -0.5 });
  prop(caveGrp, 'rGoldBig', MW + 5.6, MH, cz - 1.5, { ry: 0.2, h: 0.7 }); prop(caveGrp, 'kdCoinsM', MW + 6.3, MH, cz + 1.3, { ry: 1 });
}
// The cavern is ~500 static meshes: merge them into one mesh per material (and vertex layout) so it costs a handful of draw
// calls instead of hundreds (each was drawn again for shadows and ambient occlusion: the mine on Ultra was draw-call bound).
function mergeStatic(root, skip) {
  root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), groups = new Map(), drop = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSprite || skip(o) || !o.geometry) return;
    const mat = o.material; if (Array.isArray(mat) || mat.transparent) return;
    const key = mat.uuid + '|' + Object.keys(o.geometry.attributes).sort().join(',') + '|' + (o.geometry.index ? 'i' : 'n');
    let g = groups.get(key); if (!g) groups.set(key, (g = { mat, list: [], cast: false, recv: false }));
    const geo = o.geometry.clone(); geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); g.list.push(geo); g.cast ||= o.castShadow; g.recv ||= o.receiveShadow; drop.push(o);
  });
  for (const o of drop) o.parent.remove(o);
  const made = [];
  for (const g of groups.values()) { const merged = mergeGeometries(g.list); for (const x of g.list) x.dispose(); if (!merged) continue; const m = new THREE.Mesh(merged, g.mat); m.castShadow = g.cast; m.receiveShadow = g.recv; root.add(m); made.push(m); }
  return { meshes: drop.length, merged: groups.size, made };
}
const mineFlames = [];
function finishCave(trav) {   /* merge the cave's static meshes, freeze their matrices, collect the torch flames */
  const isFlame = (o) => o.isMesh && o.geometry && o.geometry.type === 'SphereGeometry' && o.geometry.parameters.radius === 0.22;
  const r = mergeStatic(caveGrp, (o) => o.userData.prop || o === MINE_FX.anvilSpark || isFlame(o) || (o.geometry && o.geometry.userData.keep && o.geometry === signGeo(2)));
  console.log(`mine cavern ${MW}x${MD}: ${r.meshes} meshes merged into ${r.merged}`);
  trav.traverse((o) => { if (o === mineRoot || o === caveGrp || o === MINE_FX.anvilSpark || isFlame(o)) return; o.updateMatrix(); o.matrixAutoUpdate = false; });   /* static cave: no per-frame matrix work */
  mineFlames.length = 0; caveGrp.traverse((o) => { if (isFlame(o)) mineFlames.push(o); });
}
buildCave(); finishCave(mineRoot);
// a new mine size: rebuild the cave around the pit; the blocks come with the next mineState
function resizeMine(sz) {
  sz = Math.max(4, Math.min(G.MINE.maxSize, sz | 0)); if (sz === MW) return false;
  MW = MD = sz; store.set('ct3_mineSize', String(sz));
  caveGrp.traverse((o) => { if (o.geometry && !o.isSprite && !o.geometry.userData.keep) o.geometry.dispose(); }); caveGrp.clear();
  buildCave(); finishCave(caveGrp); MINE_FX.themeRank = -1;
  if (mineBlocks && mineBlocks.length !== MW * MD * MH) { mineBlocks = null; mineBlockMesh.count = 0; mineGlowMesh.count = 0; }
  if (S.inMine) MINE_SPAWN();
  return true;
}
// Block you're aiming at: thin dark edges, plus Minecraft-style crack stages drawn on a canvas as you mine it
const dust = (() => {
  const n = 260, pos = new Float32Array(n * 3), seed = [];
  for (let i = 0; i < n; i++) { seed.push([Math.random() * 16 - 8, Math.random() * 8 - 3, Math.random() * 16 - 8, Math.random() * 6.28]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd9a0, size: 0.05, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  p.frustumCulled = false; p.visible = false; scene.add(p); return { p, pos, seed };
})();
function tickMineFx(dt, t) {
  for (let i = 0; i < mineFlames.length; i++) { const f = mineFlames[i], k = 0.85 + 0.12 * Math.sin(t * 13 + i * 2.1) + 0.08 * Math.sin(t * 29 + i); f.scale.set(k, k * 1.15, k); }
  const c = camera.position, P = dust.pos, count = Math.round(dust.seed.length * graphics.policy.particles / 100); dust.p.visible = qualityLevel > 0 && count > 0; dust.p.geometry.setDrawRange(0, count);
  for (let i = 0; i < count; i++) { const s = dust.seed[i]; s[3] += dt * 0.35; const x = s[0] + Math.sin(s[3]) * 0.6, y = s[1] + Math.sin(s[3] * 0.7 + i) * 0.4, z = s[2] + Math.cos(s[3] * 0.8) * 0.6;
    P[i * 3] = c.x + (((x - c.x) % 16 + 24) % 16) - 8; P[i * 3 + 1] = c.y + y; P[i * 3 + 2] = c.z + (((z - c.z) % 16 + 24) % 16) - 8; }
  dust.p.geometry.attributes.position.needsUpdate = true;
}
const crack = new THREE.LineSegments(new THREE.EdgesGeometry(boxRaw(1.012, 1.012, 1.012)), new THREE.LineBasicMaterial({ color: 0x0b0b10, transparent: true, opacity: 0.6 })); crack.visible = false; mineRoot.add(crack);
const CRACK_TEX = [];
{ let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // one 16x16 crack pattern grown outwards from the middle; each stage shows more of it (like Minecraft)
  const order = [], seen = new Set(), walkers = [[8, 8], [7, 8], [8, 7], [7, 7]];
  while (order.length < 110) { const w = walkers[Math.floor(rnd() * walkers.length)], d = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]][Math.floor(rnd() * 6)];
    w[0] = Math.max(0, Math.min(15, w[0] + d[0])); w[1] = Math.max(0, Math.min(15, w[1] + d[1])); const k = w[0] + ',' + w[1]; if (!seen.has(k)) { seen.add(k); order.push([w[0], w[1]]); }
    if (rnd() < 0.04 && walkers.length < 9) walkers.push([w[0], w[1]]); }
  for (let st = 1; st <= 6; st++) {
    const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d');
    for (const [x, y] of order.slice(0, Math.round(order.length * st / 6))) { g.fillStyle = 'rgba(10,8,6,.62)'; g.fillRect(x, y, 1, 1); }
    const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; CRACK_TEX.push(t);
  }
}
const crackSkin = new THREE.Mesh(boxRaw(1.008, 1.008, 1.008), new THREE.MeshBasicMaterial({ map: CRACK_TEX[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
crackSkin.visible = false; mineRoot.add(crackSkin);
/* ⛏️ The pickaxe in your hand (first person, in the mine): lit and rounded. A tapered wooden handle with a leather grip and a
   pommel, a curved head in your pickaxe's colour (a long point in front, a flat chisel behind), held by a hand that wraps its
   fingers round the handle, built from your look (skin, hand cosmetic, sleeve). Pick-local axes: handle along +Y, point
   toward -Z. FP_PICK is the resting pose; the swing rotates it about its own X axis. */
scene.add(camera);
const fpPick = new THREE.Group(), fpPickTool = new THREE.Group(), fpGrip = new THREE.Group();
fpPick.add(fpPickTool, fpGrip); fpPick.scale.setScalar(0.82); fpPick.visible = false; vmCam.add(fpPick);   /* drawn by the viewmodel pass */
const FP_PICK = { x: 0.27, y: -0.13, z: -0.5, rx: 0.25, ry: 0.55, rz: 0.22 };
const fpAdd = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.renderOrder = 10; parent.add(m); return m; };
/* a capsule from point a to point b (Vector3s) */
const fpLimb = (parent, a, b, r, mat) => { const d = b.clone().sub(a), len = d.length(); const m = fpAdd(parent, capsule(r, len + 2 * r), mat); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m; };
/* one arm of the pick head: a tapered spike from the middle along dir (-1 front / +1 back), bending down toward its tip;
   sx / sy widen or flatten it (the chisel end is wide and thin) */
function pickArm(len, r0, r1, bend, dir, sx = 1, sy = 1) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 14, 10); g.translate(0, len / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const cx = p.getX(i), L = p.getY(i), cz = p.getZ(i), t = L / len; p.setXYZ(i, cx * sx, cz * sy - bend * t * t * len, dir * L); }
  if (dir > 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const k = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = k; } }   /* that mapping mirrors: keep the faces outward */
  g.computeVertexNormals(); return g;
}
function buildPickTool(lv) {
  for (const o of [...fpPickTool.children]) { fpPickTool.remove(o); disposeTree(o); }
  const P = G.PICKAXES[lv] || G.PICKAXES[0], col = P.color;
  const mWood = std('#9a6233', { rough: 0.72 }), mLeather = std('#3b2416', { rough: 0.9 }), mHead = lv === 0 ? std(col, { rough: 0.7 }) : std(col, { metal: 0.75, rough: 0.28 }), mCollar = std('#374151', { metal: 0.7, rough: 0.35 });
  fpAdd(fpPickTool, new THREE.CylinderGeometry(0.019, 0.024, 0.62, 16), mWood, 0, -0.05, 0);                       // handle
  fpAdd(fpPickTool, new THREE.CylinderGeometry(0.0275, 0.0275, 0.2, 18), mLeather, 0, -0.17, 0);                     // leather grip
  for (const y of [-0.27, -0.07]) fpAdd(fpPickTool, new THREE.TorusGeometry(0.028, 0.005, 6, 20), mLeather, 0, y, 0).rotation.x = Math.PI / 2;   // its bound ends
  fpAdd(fpPickTool, ball(0.03, 16, 12), mWood, 0, -0.365, 0).scale.set(1, 0.7, 1);                                   // pommel
  fpAdd(fpPickTool, rbox(0.062, 0.07, 0.078, 0.018, 3), mCollar, 0, 0.25, 0);                                        // collar round the handle top
  fpAdd(fpPickTool, ball(0.021, 12, 8), mWood, 0, 0.287, 0).scale.set(1, 0.55, 1);                                   // wedged handle end
  fpAdd(fpPickTool, pickArm(0.25, 0.027, 0.003, 0.2, -1), mHead, 0, 0.25, -0.03);                                   // the point
  fpAdd(fpPickTool, pickArm(0.16, 0.027, 0.012, 0.16, 1, 1.45, 0.5), mHead, 0, 0.25, 0.03);                         // the chisel
  if (lv >= 4) for (const x of [-0.032, 0.032]) fpAdd(fpPickTool, ball(0.014, 12, 8), glow(col, 2.2), x, 0.25, 0); // Diamond and up: a gem in the collar
}
/* the gripping hand: four fingers curl round the leather grip (index on top), the thumb lies across the near side, the
   back of the hand on the right; the wrist and forearm (or sleeve) run back toward the bottom-right of the screen */
let gripKey = '';
function buildGrip(L) {
  const key = lookKey(L); if (key === gripKey) return; gripKey = key;
  for (const o of [...fpGrip.children]) { fpGrip.remove(o); disposeTree(o); }
  const eq = L.eq || {}, skin = G.SKIN_TONES[L.sk] || G.SKIN_TONES[1], top = (eq.top && G.COS[eq.top]) || { style: 'tee', col: L.col }, h = eq.hand && G.COS[eq.hand];
  const mSkin = std(skin, { rough: 0.6 }), mH = !h || h.kind === 'glove' ? std(h ? h.col : '#2b2d31', { rough: 0.85 }) : handMat(h, skin), sl = SLEEVES[top.style] ?? 1, mSleeve = sl >= 2 ? topMat(top) : mSkin, V = (x, y, z) => new THREE.Vector3(x, y, z);   /* the same tactical glove as the world hands (buildHand) */
  const GR = 0.0275, A0 = -0.35, ARC = 4.45;   /* grip radius; fingers start front-right and wrap ~255 degrees */
  [[-0.118, 0.0128], [-0.145, 0.0132], [-0.172, 0.0126], [-0.197, 0.0112]].forEach(([y, r], i) => {
    const R = GR + r * 0.9, g = new THREE.TorusGeometry(R, r, 8, 26, ARC); g.rotateX(-Math.PI / 2); g.rotateY(-A0);
    fpAdd(fpGrip, g, mH, 0, y, 0);
    const at = (a) => V(R * Math.cos(A0 - a), y, R * Math.sin(A0 - a));
    fpAdd(fpGrip, ball(r * 1.18, 12, 8), mH).position.copy(at(0));          // knuckle
    fpAdd(fpGrip, ball(r, 12, 8), mH).position.copy(at(ARC));               // fingertip
    if (h && h.kind === 'ring' && i === 2) fpAdd(fpGrip, new THREE.TorusGeometry(r * 1.2, 0.0045, 6, 14), std(h.col, { metal: 0.95, rough: 0.15 })).position.copy(at(0.5));
  });
  fpAdd(fpGrip, ball(1, 18, 14), mH, 0.034, -0.162, 0.018).scale.set(0.03, 0.062, 0.04);                          // back of the hand / palm
  fpAdd(fpGrip, ball(1, 14, 10), mH, 0.024, -0.2, 0.034).scale.set(0.026, 0.03, 0.026);                           // heel of the palm
  fpLimb(fpGrip, V(0.04, -0.15, 0.03), V(0.012, -0.112, 0.046), 0.0155, mH);                                      // thumb, across the near side
  fpLimb(fpGrip, V(0.012, -0.112, 0.046), V(-0.02, -0.104, 0.038), 0.0138, mH);
  const d = V(0.3, -0.72, 0.62).normalize(), w = V(0.04, -0.2, 0.03);                                          // forearm direction, wrist
  const along = (len, r0, r1, mat, from = 0, seg = 18) => { const m = fpAdd(fpGrip, new THREE.CylinderGeometry(r0, r1, len, seg), mat); m.position.copy(w).addScaledVector(d, from + len / 2); m.quaternion.setFromUnitVectors(V(0, 1, 0), d); return m; };
  along(0.14, 0.032, 0.038, mSkin, -0.01);                                                                        // wrist
  if (!h || h.kind === 'glove') { along(0.06, 0.041, 0.043, std('#' + new THREE.Color(h ? h.col : '#2b2d31').multiplyScalar(0.62).getHexString(), { rough: 0.5 }), 0.0); }   // glove cuff
  if (sl >= 2) { along(1.5, 0.05, 0.09, mSleeve, 0.1, 20);
    for (let i = 0; i < 3; i++) { const c = fpAdd(fpGrip, new THREE.TorusGeometry(0.05 + i * 0.002, 0.008, 6, 22), mSleeve); c.position.copy(w).addScaledVector(d, 0.1 + i * 0.016); c.quaternion.setFromUnitVectors(V(0, 0, 1), d); } }
  else along(1.5, 0.036, 0.075, mSkin, 0.08);
  if (h && h.kind === 'watch') { along(0.035, 0.041, 0.041, std('#1f2937', { rough: 0.4 }), 0.05); }
  if (h && (h.kind === 'iron' || h.kind === 'goldg')) along(0.16, 0.05, 0.056, mH, 0.03);                         // gauntlet cuff
}
// First-person hand (bottom right): a sleeve in your colour and a skin-toned hand, flat-shaded like the pickaxe. It bobs
// with your steps, lags a little behind mouse look, rises on a jump, dips on landing and pokes forward when you use
// something (F, or pressing a button). In the mine a fist grips the pickaxe instead.
const fpHand = new THREE.Group();
fpHand.visible = false; fpHand.scale.setScalar(1.22); vmCam.add(fpHand);   /* drawn by the viewmodel pass (vmDraw) */
const hand = { ph: 0, swX: 0, swY: 0, lastYaw: 0, lastLook: 0, poke: 9, jump: 0 };
// First-person hand: built from your look (skin, the sleeve of your top, your hand cosmetic) with lit materials, so it
// sits in the scene's light. Two-segment fingers curl a little, the thumb tucks in on the left (it's your right hand).
let handKey = '';
function buildHand(L) {
  const key = lookKey(L); if (key === handKey) return; handKey = key;
  for (const o of [...fpHand.children]) { fpHand.remove(o); disposeTree(o); }
  const eq = L.eq || {}, skin = G.SKIN_TONES[L.sk] || G.SKIN_TONES[1], top = (eq.top && G.COS[eq.top]) || { style: 'tee', col: L.col }, h = eq.hand && G.COS[eq.hand];
  const sl = SLEEVES[top.style] ?? 1, glove = !h || h.kind === 'glove', gCol = h && glove ? h.col : '#333842';
  /* own plain materials: the shared std() ones carry world-space triplanar detail, which would slide over a hand that moves with the camera */
  const plain = (m) => { const c = m.clone(); c.userData = {}; c.normalMap = null; c.onBeforeCompile = () => {}; return c; };
  const mGlove = glove ? new THREE.MeshStandardMaterial({ color: gCol, roughness: 0.62, metalness: 0.10 }) : plain(handMat(h, skin));
  const mSleeve = sl >= 2 ? plain(topMat(top)) : null;
  const mats = { glove: mGlove, skin: new THREE.MeshStandardMaterial({ color: skin, roughness: 0.52, metalness: 0.02 }), sleeve: mSleeve };
  const arm = buildFpHand(THREE, { mergeVertices }, { mats, glove, handCos: h, wrist: HAND_WRIST, onGlbReady: () => { handKey = ''; }, extras: (g, at, mesh, hg) => {
    if (h && h.kind === 'ring') {
      const r = mesh(new THREE.TorusGeometry(at.ring.r * 1.12, 0.0024, 10, 22), std(h.col, { metal: 0.92, rough: 0.14 }));
      r.position.copy(at.ring.p); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), at.ring.d); hg.add(r);
      const gem = mesh(new THREE.OctahedronGeometry(0.0042, 0), glow(h.col, 1.8));
      gem.position.copy(at.ring.p).add(new THREE.Vector3(0, at.ring.r * 1.15, 0)); hg.add(gem);
    }
    if (h && h.kind === 'watch') {
      const w = mesh(new THREE.CylinderGeometry(0.032, 0.033, 0.018, 24), std('#1e293b', { rough: 0.45 }));
      w.scale.set(1.08, 1, 0.78); w.rotation.x = Math.PI / 2; w.position.set(0, 0, 0.032);
      const bezel = mesh(new THREE.CylinderGeometry(0.0155, 0.0165, 0.005, 20), std('#cbd5e1', { metal: 0.85, rough: 0.2 }));
      bezel.position.set(0, 0.024, 0.032);
      const f = mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.0055, 20), glow(h.col, 1.8));
      f.position.set(0, 0.0245, 0.032);
    }
    if (h && h.kind === 'robot') {
      for (const x of [-0.024, 0, 0.024]) {
        const led = mesh(box(0.008, 0.005, 0.008), glow('#22d3ee', 2.8));
        led.position.set(x, at.knuckles.y + 0.006, at.knuckles.z);
        hg.add(led);
      }
    }
  } });
  arm.scale.setScalar(1.12); fpHand.add(arm);
}
function handPoke() { hand.poke = 0; }
const HAND_WRIST = [0.16, 0.08];   /* natural relaxed wrist extension */
const HAND_P0 = { x: 0.26, y: -0.22, z: -0.42, rx: 0.24, ry: 0.34, rz: 0.38 };   /* resting pose of the first-person arm (camera space) */
function updateHand(dt, t) {
  const show = !S.inMine && !S.inBsm && firstPerson() && !S.tpd && !S.free && !S.rag && !modalKind; fpHand.visible = show;
  if (show) { const L = myLook(); if (L) buildHand(L); }
  if (!show) { hand.lastYaw = S.cam.yaw; hand.lastLook = S.cam.look; hand.raise = 0; return; }
  const V = S.vel || { x: 0, y: 0 }, spd = S.air ? 0 : Math.hypot(V.x, V.y), walk = Math.min(1, spd / G.walkSpeed), run = Math.min(1, spd / (G.walkSpeed * G.SPRINT));
  hand.ph += spd * dt * 1.15;
  let dyaw = S.cam.yaw - hand.lastYaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); const dl = S.cam.look - hand.lastLook; hand.lastYaw = S.cam.yaw; hand.lastLook = S.cam.look;
  const k = Math.min(1, dt * 9); hand.swX += (Math.max(-0.06, Math.min(0.06, dyaw * 0.9)) - hand.swX) * k; hand.swY += (Math.max(-0.05, Math.min(0.05, -dl * 0.7)) - hand.swY) * k;
  hand.poke += dt; const pt = hand.poke, pk = pt < 0.08 ? pt / 0.08 : pt < 0.45 ? Math.exp(-(pt - 0.08) * 9) * Math.cos((pt - 0.08) * 17) : 0;   /* quick jab, springy return */
  hand.raise = Math.min(1, (hand.raise ?? 1) + dt * 3.2); const up = 1 - Math.pow(1 - hand.raise, 3);   /* rises into view */
  if ((S.landKick || 0) > (hand.lk || 0) + 0.05) hand.lv = (hand.lv || 0) - S.landKick * 1.3; hand.lk = S.landKick || 0;   /* landing: a springy dip */
  hand.lv = (hand.lv || 0) + (-(hand.ly || 0) * 140 - (hand.lv || 0) * 13) * dt; hand.ly = (hand.ly || 0) + hand.lv * dt;
  hand.idleT = spd < 0.1 && !S.air ? (hand.idleT || 0) + dt : 0; const gi = hand.idleT > 9 ? (hand.idleT - 9) % 8 : 99, flick = gi < 1 ? Math.sin(gi * Math.PI) : 0;   /* idle: a little wrist turn now and then */
  hand.jump = Math.max(0, hand.jump - dt * 2.5);
  const bx = Math.sin(hand.ph) * (0.016 + 0.014 * run) * walk, by = -Math.abs(Math.cos(hand.ph)) * (0.02 + 0.02 * run) * walk;
  const air = S.air ? Math.max(-0.05, Math.min(0.06, -(S.jvz || 0) * 0.008)) : 0;
  const pump = Math.sin(hand.ph) * 0.05 * run;   /* sprinting: the arm pumps */
  /* the arm rises from the bottom-right corner toward the middle, out to the side like reference/hands.webp */
  const P0 = HAND_P0, lift = -(1 - up) * 0.35 + Math.sin(t * 1.7) * 0.004 + air + hand.ly + hand.swY;
  fpHand.position.set(P0.x + bx + hand.swX - flick * 0.03, P0.y + by + lift, P0.z - pk * 0.14 + pump);
  fpHand.rotation.set(P0.rx - run * 0.15 + pk * 0.25 + hand.jump * 0.15 + pump * 1.6 - (1 - up) * 0.5, P0.ry + hand.swX * 1.5 + flick * 0.35, P0.rz + bx * 2.5 + flick * 0.4, 'YXZ');
}
let fpPickLv = -1;
const particles = new THREE.InstancedMesh(box(0.14, 0.14, 0.14), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), 400);
particles.setColorAt(0, new THREE.Color()); particles.count = 0; particles.frustumCulled = false; mineRoot.add(particles);
const parts = [];
function rebuildMine() {
  if (!mineBlocks) return;
  let n = 0, gn = 0; mineInstToIdx = [];
  for (let y = 0; y < MH; y++) for (let z = 0; z < MD; z++) for (let x = 0; x < MW; x++) {
    const id = mineBlocks[mineIdx(x, y, z)]; if (!id || !mineExposed(x, y, z)) continue;   /* buried blocks can't be seen: drawing only exposed ones cut the mine's triangles several times over */
    _m.makeTranslation(x + 0.5, y + 0.5, z + 0.5); mineBlockMesh.setMatrixAt(n, _m); mineBlockMesh.setColorAt(n, _c.set(G.blockColor(id, S.me ? S.me.mine.rank : 0))); mineKind.array[n] = id; mineInstToIdx[n] = mineIdx(x, y, z); n++;
    if (id >= 6 && id !== 11 && id !== 15 && id !== 16) { mineGlowMesh.setMatrixAt(gn, _m); mineGlowMesh.setColorAt(gn, _c.set(G.BLOCKS[id].color)); gn++; }
  }
  mineBlockMesh.count = n; mineKind.needsUpdate = true; mineBlockMesh.instanceMatrix.needsUpdate = true; if (mineBlockMesh.instanceColor) mineBlockMesh.instanceColor.needsUpdate = true;
  mineGlowMesh.count = gn; mineGlowMesh.instanceMatrix.needsUpdate = true; if (mineGlowMesh.instanceColor) mineGlowMesh.instanceColor.needsUpdate = true;
  mineBlockMesh.computeBoundingSphere();
}
function mineExposed(x, y, z) {   // any open face (you can mine sideways and upward from inside the pit)
  if (y === MH - 1) return true;
  if (!mineBlocks[mineIdx(x, y + 1, z)] || (y > 0 && !mineBlocks[mineIdx(x, y - 1, z)])) return true;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if (nx >= 0 && nz >= 0 && nx < MW && nz < MD && !mineBlocks[mineIdx(nx, y, nz)]) return true; }
  return false;
}
function burst(x, y, z, color, n = 10) {
  for (let i = 0; i < n; i++) parts.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5, vx: (Math.random() - 0.5) * 5, vy: 2 + Math.random() * 4, vz: (Math.random() - 0.5) * 5, t: 0, c: new THREE.Color(color) });
  while (parts.length > 400) parts.shift();
}
const mining = { target: null, prog: 0, pending: false, inst: -1, pulse: 0, swing: 0, kick: 0, opt: [] };
// squash the block you're hitting a little on every swing
function mineInstScale(inst, idx, s) {
  if (inst < 0 || inst >= mineBlockMesh.count || mineInstToIdx[inst] !== idx) return;
  const x = idx % MW, z = Math.floor(idx / MW) % MD, y = Math.floor(idx / (MW * MD));
  _m.makeScale(s, s, s).setPosition(x + 0.5, y + 0.5, z + 0.5); mineBlockMesh.setMatrixAt(inst, _m); mineBlockMesh.instanceMatrix.needsUpdate = true;
}
// ---- first-person mining: you walk around the pit and climb down into it (mine-local coordinates, feet position) ----
const MP = { x: MW + 1.5, y: MH, z: MD / 2, vy: 0, ground: true };
const MINE_SPAWN = () => { MP.x = MW + 2.2; MP.y = MH; MP.z = MD / 2 + 2.5;   /* clear of the rim post (MW+1.2, MD/2) and the cart track (MW+3.4) */ MP.vy = 0; S.cam.yaw = Math.PI / 2; S.cam.look = -0.35; };
const P_R = 0.3, P_H = 1.7, EDGE = 14;
function mineSolid(ix, iy, iz) {
  if (iy < 0) return true;
  if (ix < -EDGE || iz < -EDGE || ix >= MW + EDGE || iz >= MD + EDGE) return true;          // invisible fence at the edge of the cave floor
  if (ix < 0 || iz < 0 || ix >= MW || iz >= MD) return iy < MH;                               // solid rock around the pit, open air above it
  if (iy >= MH) return false;
  return !!(mineBlocks && mineBlocks[mineIdx(ix, iy, iz)]);
}
function mineCollides(x, y, z) {
  for (let ix = Math.floor(x - P_R); ix <= Math.floor(x + P_R); ix++)
    for (let iy = Math.floor(y); iy <= Math.floor(y + P_H - 0.01); iy++)
      for (let iz = Math.floor(z - P_R); iz <= Math.floor(z + P_R); iz++) if (mineSolid(ix, iy, iz)) return true;
  return false;
}
function mineMove(dt) {
  if (!modalKind && document.activeElement !== chatInput) {
    let [f, r] = moveFR();
    if (f || r) {
      const yaw = S.cam.yaw; let vx = -Math.sin(yaw) * f + Math.cos(yaw) * r, vz = -Math.cos(yaw) * f - Math.sin(yaw) * r; const l = Math.hypot(vx, vz); vx /= l; vz /= l;
      const sp = 5 * (S.keys.shift ? 1.5 : 1) * moveK() * dt;
      const ox = MP.x, oz = MP.z;
      if (!mineCollides(MP.x + vx * sp, MP.y, MP.z)) MP.x += vx * sp;
      if (!mineCollides(MP.x, MP.y, MP.z + vz * sp)) MP.z += vz * sp;
      if (MP.ground) footsteps(Math.hypot(MP.x - ox, MP.z - oz) * 1.3, !!S.keys.shift);
    }
    if (S.keys[' '] && MP.ground) { MP.vy = 7.6; MP.ground = false; sfx('jump'); }
  }
  const wasAir = !MP.ground, fall = MP.vy;
  MP.vy = Math.max(-30, MP.vy - 24 * dt);
  const ny = MP.y + MP.vy * dt;
  if (!mineCollides(MP.x, ny, MP.z)) { MP.y = ny; MP.ground = false; }
  else { if (MP.vy < 0) { MP.ground = true; const top = Math.floor(ny) + 1; if (top <= MP.y + 0.6 && !mineCollides(MP.x, top, MP.z)) MP.y = Math.max(MP.y > top ? top : MP.y, top); if (wasAir && fall < -6) sfx('land'); } MP.vy = 0; }
}
const lantern = new THREE.PointLight(0xffd9a0, 0, 18, 1.2); lantern.visible = false; scene.add(lantern);   // a light that exists only in the mine
/* ⛏️ the new Mine (public/mine.js): the server says so with me.mine.v2; the old prison mine below stays for MINE_V2=0 */
let _mine2 = null, mine2Tab = 'forge';
const mine2On = () => !!(S.me && S.me.mine && S.me.mine.v2);
const mine2 = () => _mine2 || (_mine2 = createMine({ MINE: window.MINE, G, S, scene, camera, send, el, fmt, toast, sfx, footsteps, moveFR, moveK, holdFire, box, cyl, std, glow, decal, textSprite, prop, mergeStatic, TOUCH, addFloat, setFov,
  modalOpen: () => !!modalKind, typing: () => document.activeElement === chatInput, voxelMat: mineVoxelMat, CRACK_TEX, vmCam, hemi, sun, sky, lantern, dust: dust.p, tickDust: tickMineFx, hudRoot: $('hud'), where: (t) => setText('where', t),
  pick: { group: fpPick, build: (lv) => { fpPickLv = -1; buildPickTool(lv); }, swing: (dt, t, holding, d) => { const L = myLook(); if (L) buildGrip(L); mining.swing = d.swing; pickSwing(dt, t, holding); d.swing = mining.swing; } },
  panelOpen: () => modalKind === 'mine2', redraw: () => liveRefresh(), close: () => closeModal(), open: (tab) => { mine2Tab = tab; openModal('mine2'); }, openNote: (c) => { mine2Tab = 'forge'; S.mine2Note = c; openModal('mine2'); } }));
function enterMineView(on) {
  if (on && S.map) toggleMap(false);
  if (mine2On() || (_mine2 && _mine2.on())) {
    S.inMine = on; worldRoot.visible = !on; mineRoot.visible = false; for (const v of playerViews.values()) v.g.visible = !on;
    setAutoFire(false); $('lb').classList.toggle('hidden', on); $('minimapWrap').classList.toggle('hidden', on); if (on) fpHand.visible = false; if (modalKind === 'mine2' && !on) closeModal();
    if (!on) { scene.fog = FOG_WORLD; scene.background = null; sky.visible = true; hemi.intensity = 0.8; sun.intensity = 2.3; scene.environmentIntensity = 0.5; lantern.intensity = 0; lantern.visible = false; }
    mine2().enter(on); return;
  }
  S.inMine = on; mineRoot.visible = on; worldRoot.visible = !on;
  for (const v of playerViews.values()) v.g.visible = !on;
  scene.fog = on ? FOG_MINE : FOG_WORLD; sky.visible = !on; hemi.intensity = on ? 0.55 : 0.8; sun.intensity = on ? 0.6 : 2.3;
  scene.environmentIntensity = on ? 0.3 : 0.5;
  setAutoFire(false); $('minePanel').classList.toggle('hidden', !on); $('lb').classList.toggle('hidden', on); $('minimapWrap').classList.toggle('hidden', on);
  lantern.intensity = on ? 9 : 0; lantern.visible = on; fpPick.visible = on; if (on) fpHand.visible = false;   // the world hand is only updated outside the mine dust.p.visible = on && qualityLevel > 0;
  if (on) MINE_SPAWN();
}

// =====================================================================
// The Basement (a shooter side mode under your tower: Scrap, Clearance ranks, Combat level, Armory, Bestiary, Bounties)
// =====================================================================
const BSM_ORIGIN = new THREE.Vector3(4000, 0, -4000); let BW = G.BSM.W, BD = G.BSM.D;   /* the current room's size (rooms differ) */
const bsmRoot = new THREE.Group(); bsmRoot.position.copy(BSM_ORIGIN); bsmRoot.visible = false; scene.add(bsmRoot);
const BSM = { ents: new Map(), drops: new Map(), pu: {}, combo: 0, comboLeft: 0, comboMax: 1, nextIn: 0, chain: true, bolts: [], boltAt: 0, hp: 100, max: 100, x: BW / 2, y: G.BSM.spawn[1], depth: 1, clear: false, lastShot: 0, recoil: 0, recZ: 0, recVZ: 0, recP: 0, recVP: 0, recR: 0, recVR: 0, sprint: 0, reloadT: 0, pumpT: 0, hurt: 0, shake: 0, flash: 0, parts: [], tracers: [], gunId: null, banner: null, killed: new Set(), obs: [], mod: null, lay: 0, ads: 0, rec: 0, swX: 0, swY: 0, sx: 0, sy: 0, swap: 0, decals: [], boom: 0, augEffects: null, strikeReady: false, strikeCd: 0, strikeCdAt: 0, turret: null, turretPos: null, turretAim: 0, turretFlash: 0 };
const bsmTheme = (d) => G.bsmZone(d);   /* Basement 2.0: the zone (shared/game.js BSM_ZONES) sets the look */
const FOG_BSM = new THREE.Fog(0x1a1410, 22, 62);
const BK = makeBsmKit({ std, glow, box, cyl });   /* public/bsm-models.js */
const BSM_IDS = Object.keys(G.ENEMIES);
/* 🗺️ the room shell (floor, outer walls, ceiling, lamps, pipes, corner crates, chest, hatch frame) is built per room size and
   cached; materials, the hatch lid / ring, the floor sign and the two room lights are shared and moved to the current room */
{
  const wallM = texDetail(std('#6b6560', { rough: 0.85 }).clone(), 'panels', { tri: true }), trimM = std('#b45309', { metal: 0.6, rough: 0.4 }).clone(), floorM = texDetail(std('#55555e', { rough: 0.8, metal: 0.5 }).clone(), 'steel'), pipeM = std('#b87333', { metal: 0.8, rough: 0.35 }), darkM = std('#1c1917', { rough: 0.9 });
  const lampM = glow('#fcd34d', 3).clone(), H = 4.6;
  const lid = new THREE.Group(); const lidM = new THREE.Mesh(cyl(1.2, 1.2, 0.08, 28), std('#52525b', { metal: 0.8, rough: 0.35 })); lidM.position.x = 1.2; lid.add(lidM);
  const ringM = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.06, 8, 48), glow('#4ade80', 4).clone()); ringM.rotation.x = Math.PI / 2; ringM.visible = false;
  // floor number painted on the north wall
  const cv2 = document.createElement('canvas'); cv2.width = 512; cv2.height = 256; const tex = new THREE.CanvasTexture(cv2); tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  const light1 = new THREE.PointLight(0xffd9a0, 20, 20, 1.3), light2 = light1.clone();
  bsmRoot.add(lid, ringM, sign, light1, light2);
  Object.assign(BSM, { wallM, trimM, floorM, lampM, lid, ring: ringM, signCv: cv2, signTex: tex, lights: [light1, light2], shells: new Map() });
  function bsmBuildShell(W, D) {
    const root = new THREE.Group(), st = new THREE.Group();
    const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; st.add(m); return m; };
    add(box(W + 1.2, 0.2, D + 1.2), floorM, W / 2, -0.1, D / 2);
    for (let i = 0; i <= W; i += 3) add(box(0.06, 0.02, D), darkM, i, 0.01 + 0.02, D / 2);   /* floor seams sit 2 cm up */
    add(box(W + 1.2, 0.3, D + 1.2), darkM, W / 2, H + 0.15, D / 2);
    for (const [x, z, w, d] of [[W / 2, -0.3, W + 1.2, 0.6], [W / 2, D + 0.3, W + 1.2, 0.6], [-0.3, D / 2, 0.6, D], [W + 0.3, D / 2, 0.6, D]]) {
      add(box(w, H, d), wallM, x, H / 2, z); add(box(w + 0.02, 0.35, d + 0.1), trimM, x, 0.18, z);
    }
    // pipes along every wall + some vertical ones (their own group: only the industrial zones show them)
    const pipesG = new THREE.Group(), addP = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; pipesG.add(m); return m; };
    for (const y of [3.4, 3.8]) {
      for (const z of [0.25, D - 0.25]) { const p = addP(cyl(0.12, 0.12, W, 10), pipeM, W / 2, y, z); p.rotation.z = Math.PI / 2; }
      for (const x of [0.25, W - 0.25]) { const p = addP(cyl(0.12, 0.12, D, 10), pipeM, x, y, D / 2); p.rotation.x = Math.PI / 2; }
    }
    for (let i = 3; i < W; i += 6) { addP(cyl(0.1, 0.1, H, 8), pipeM, i, H / 2, 0.22); addP(cyl(0.1, 0.1, H, 8), pipeM, i, H / 2, D - 0.22); }
    for (let i = 4; i < D; i += 8) { addP(cyl(0.1, 0.1, H, 8), pipeM, 0.22, H / 2, i); addP(cyl(0.1, 0.1, H, 8), pipeM, W - 0.22, H / 2, i); }
    // ceiling lamps: a grid that fits the room
    const nx = W > 26 ? 3 : 2, nz = D > 26 ? 3 : 2;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = (W * (i + 0.5)) / nx, z = (D * (j + 0.5)) / nz; add(box(1.6, 0.12, 0.4), lampM, x, H - 0.08, z); add(box(1.8, 0.08, 0.5), darkM, x, H + 0.0, z); }
    // the Scrap Crate chest by the arrival spot (open your Scrap Crates here, like the mine's chest)
    const cx = W / 2 + 4.5, cz = D - 0.75;
    { const wood = std('#7c2d12', { rough: 0.8 }), band = std('#a1a1aa', { metal: 0.8, rough: 0.35 });
      add(box(1.5, 0.75, 0.85), wood, cx, 0.375, cz); add(box(1.56, 0.32, 0.9), wood, cx, 0.92, cz);
      for (const x of [-0.55, 0.55]) add(box(0.1, 1.1, 0.92), band, cx + x, 0.55, cz);
      add(box(0.22, 0.26, 0.06), glow('#fb923c', 3), cx, 0.72, cz - 0.46); }
    // Pack-a-Punch sits left of the hatch.
    const px = W / 2 - 4.2, pz = 2.2;
    {
      const pBody = std('#1e1b4b', { metal: 0.75, rough: 0.3 }), pTrim = glow('#e879f9', 2.6);
      add(box(1.3, 0.88, 1.0), pBody, px, 0.44, pz); add(box(1.38, 0.12, 1.08), pTrim, px, 0.94, pz); }
    // the hatch frame (the lid and glow ring are shared: they open / light up)
    add(cyl(1.5, 1.6, 0.1, 32), trimM, W / 2, 0.05, 2.2);
    root.add(st, pipesG); const r = mergeStatic(st, () => false); mergeStatic(pipesG, () => false);
    const papOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), glow('#f0abfc', 3.5)); papOrb.position.set(px, 1.48, pz);
    root.add(papOrb);
    const cornerG = new THREE.Group(); root.add(cornerG);
    /* 📦 corner dressing (Kenney Blaster Kit crates, Factory Kit boxes, Mini Dungeon barrels); decoration only */
    for (const [x, z] of [[1.2, 1.2], [W - 1.2, 1.2], [1.2, D - 1.2], [W - 1.2, D - 1.2]]) { const sx = x < W / 2 ? 1 : -1, sz = z < D / 2 ? 1 : -1;
      prop(cornerG, 'bCrateW', x + sx * 0.9, 0, z, { ry: sz > 0 ? 0 : Math.PI, h: 0.5 }); prop(cornerG, 'bCrateS', x + sx * 0.9, 0.48, z + sz * 0.1, { ry: sz > 0 ? 0.15 : Math.PI - 0.15, h: 0.42 });
      prop(cornerG, 'kBox', x, 0, z + sz * 1.4, { ry: 0.3 }); prop(cornerG, 'dBarrel', x + sx * 0.1, 0, z + sz * 2.6, { ry: x }); prop(cornerG, 'dBarrel', x + sx * 1.1, 0, z + sz * 2.4, { ry: z });
      prop(cornerG, 'bCrateM', x + sx * 2.6, 0, z - sz * 0.2, { ry: (sz > 0 ? 0 : Math.PI) + 0.1, h: 0.46 }); }
    prop(cornerG, 'bTarget', W / 2 - 4.5, 1.7, 0.12, { ry: Math.PI / 2, h: 1.1 }); prop(cornerG, 'bTarget', W / 2 + 4.5, 1.7, 0.12, { ry: Math.PI / 2, h: 1.1 });
    bsmRoot.add(root); console.log(`basement ${W}x${D}: ${r.meshes} meshes merged into ${r.merged}`);
    return { root, pipesG, cornerG, chest: [cx, cz], pap: [px, pz], papOrb };
  }
  // switch to the shell for a W x D room (building it the first time), and move the shared pieces into it
  BSM.useRoom = (W, D) => {
    BW = W; BD = D; const key = W + 'x' + D; let sh = BSM.shells.get(key); if (!sh) { sh = bsmBuildShell(W, D); BSM.shells.set(key, sh); }
    for (const o of BSM.shells.values()) o.root.visible = o === sh;
    BSM.shell = sh; BSM.pipesG = sh.pipesG; BSM.cornerG = sh.cornerG; BSM.chest = sh.chest; BSM.pap = sh.pap; BSM.hatch = [W / 2, 2.2]; BSM.spawn = [W / 2, D - 3];
    lid.position.set(W / 2 - 1.2, 0.12, 2.2); ringM.position.set(W / 2, 0.16, 2.2); sign.position.set(W / 2, 2.6, 0.05);
    light1.position.set(W / 2, 3.8, D / 3); light2.position.set(W / 2, 3.8, (D * 2) / 3); light1.distance = light2.distance = Math.max(20, Math.max(W, D) * 0.85);
  };
  BSM.useRoom(BW, BD);
}
function bsmApplyTheme(d, boss, zi = G.bsmZoneIdx(d)) {
  const T = G.BSM_ZONES[zi] || G.BSM_ZONES[0]; BSM.zone = zi;
  BSM.wallM.color.set(T.wall); BSM.trimM.color.set(T.trim); BSM.floorM.color.set(T.floor); BSM.lampM.color.set(T.light); BSM.lampM.emissive.set(T.light);
  for (const l of BSM.lights) l.color.set(T.light); FOG_BSM.color.set(T.fog);
  BSM.pipesG.visible = zi === 0 || zi === 1 || zi === 6; BSM.cornerG.visible = zi === 0;
  BSM.dress ||= new Map(); const dk = zi + '|' + BW + 'x' + BD; if (zi >= 0 && !BSM.dress.has(dk)) { const g = BK.dressZone(zi, BW, BD); BSM.dress.set(dk, g); bsmRoot.add(g); }   /* per zone AND room size */
  for (const [k, g] of BSM.dress) g.visible = k === dk; BSM.curDress = BSM.dress.get(dk); BK.preloadZone(zi); if (zi < 9) BK.preloadZone(zi + 1);
  const c = BSM.signCv.getContext('2d'); c.clearRect(0, 0, 512, 256); c.font = '900 150px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(0,0,0,.35)'; c.fillText('B' + d, 262, 118); c.fillStyle = G.bsmBossFloor(d) ? '#f87171' : T.light; c.fillText('B' + d, 256, 112);
  c.font = '700 34px system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,.75)'; c.fillText(G.bsmBossFloor(d) && boss ? `⚠ ${G.ENEMIES[boss].name.toUpperCase()} ⚠` : T.name.toUpperCase(), 256, 220); BSM.signTex.needsUpdate = true;
}
// ---- cover blocks for this floor's layout (pillars use the wall material, low cover is crates/barricades)
const bsmCoverRoot = new THREE.Group(); bsmRoot.add(bsmCoverRoot);
const coverM = std('#6b4f2e', { rough: 0.85 }).clone(), stripeM = std('#facc15', { rough: 0.6 });
/* per-zone cover materials (bsm-models.js ZONE_LOOK) and floor hazard surfaces */
const COVER_MATS = BK.ZONE_LOOK.map((L) => { const shiny = /neon|crystal|basalt|resin|ice/.test(L.cover);
  return { tall: std(L.tall, { rough: L.cover === 'ice' ? 0.15 : 0.75, metal: L.cover === 'neon' ? 0.6 : 0.15 }), top: shiny ? glow(L.top, L.cover === 'ice' ? 0.8 : 1.5) : std(L.top, { rough: 0.5, metal: 0.4 }),
    low: std(L.low, { rough: L.cover === 'ice' ? 0.15 : 0.8 }), stripe: shiny ? glow(L.stripe, 0.9) : std(L.stripe, { rough: 0.6 }) }; });
const HAZ_MATS = {}; for (const [k, H] of Object.entries(G.BSM_HAZ)) HAZ_MATS[k] = decal(new THREE.MeshStandardMaterial({ color: H.color, emissive: H.color, emissiveIntensity: k === 'lava' ? 1.6 : k === 'acid' || k === 'void' ? 0.9 : 0.25, roughness: k === 'ice' || k === 'water' ? 0.08 : 0.5, metalness: 0.1, transparent: true, opacity: k === 'water' ? 0.72 : k === 'ice' ? 0.8 : 0.92, depthWrite: false }));
function bsmBuildCover(room, zi = 0) {
  for (const o of [...bsmCoverRoot.children]) bsmCoverRoot.remove(o);
  const L = room && room.obs ? room : G.BSM_LAYOUTS[room || 0] || G.BSM_LAYOUTS[0]; BSM.obs = L.obs; BSM.haz = L.haz || []; BSM.roomName = L.name || '';
  const CM = zi ? COVER_MATS[zi] : { tall: BSM.wallM, top: BSM.trimM, low: coverM, stripe: stripeM };
  for (const o of BSM.obs) {
    const w = o[2] - o[0], d = o[3] - o[1], h = o[4], tall = h > 2, cx = (o[0] + o[2]) / 2, cz = (o[1] + o[3]) / 2;
    if (h >= G.BSM_WALL - 0.05) { const m = new THREE.Mesh(box(w, h, d), BSM.wallM); m.position.set(cx, h / 2, cz); m.castShadow = m.receiveShadow = true; bsmCoverRoot.add(m);   /* room-shape wall up to the ceiling */
      const t = new THREE.Mesh(box(w + 0.02, 0.35, d + 0.02), BSM.trimM); t.position.set(cx, 0.18, cz); bsmCoverRoot.add(t); continue; }
    const m = new THREE.Mesh(box(w, h, d), tall ? CM.tall : CM.low); m.position.set(cx, h / 2, cz); m.castShadow = m.receiveShadow = true; bsmCoverRoot.add(m);
    const t = new THREE.Mesh(box(w + 0.06, 0.14, d + 0.06), tall ? CM.top : CM.stripe); t.position.set(cx, tall ? 0.07 : h - 0.05, cz); bsmCoverRoot.add(t);   /* top sits 2 cm above the block */
    if (tall && zi) { const t2 = new THREE.Mesh(box(w + 0.06, 0.1, d + 0.06), CM.top); t2.position.set(cx, h - 0.03, cz); bsmCoverRoot.add(t2); }
  }
  for (const hz of BSM.haz) { const w = hz[2] - hz[0], d = hz[3] - hz[1], m = new THREE.Mesh(boxRaw(w, 0.02, d), HAZ_MATS[hz[4]]); m.position.set((hz[0] + hz[2]) / 2, 0.055, (hz[1] + hz[3]) / 2); m.receiveShadow = true; bsmCoverRoot.add(m); }
}
function bsmApplyMod(mod) {
  BSM.mod = mod || null; const dark = mod === 'dark';
  for (const l of BSM.lights) l.intensity = dark ? 3 : 20; BSM.lampM.emissiveIntensity = dark ? 0.3 : 3;
  hemi.intensity = dark ? 0.12 : 0.5; lantern.intensity = dark ? 7 : 3;
}
// ---- enemies: Basement 2.0 models live in public/bsm-models.js (BK.makeEnemy); here the health bar goes on top
function makeEnemy(k) {
  const m = BK.makeEnemy(k), E = G.ENEMIES[k], hb = new THREE.Group(), w = m.w;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.04, 0.08), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.75, depthWrite: false }));
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.05), new THREE.MeshBasicMaterial({ color: E.boss ? 0xf43f5e : 0xef4444, depthWrite: false })); fill.position.z = 0.01;
  hb.add(back, fill); hb.position.y = m.top; m.g.add(hb);
  return { g: m.g, A: m.A, hb, fill, w, k, x: 0, y: 0, tx: 0, ty: 0, hp: 1, max: 1, pop: 0, base: 1, fl: 0, fade: 1 };
}
// a golden elite: bigger, gold halo under it, gold health bar
function makeElite(v) {
  v.base = 1.35; v.el = true; v.fill.material.color.set('#facc15');
  const halo = new THREE.Mesh(new THREE.TorusGeometry(G.ENEMIES[v.k].r + 0.25, 0.05, 6, 36), glow('#facc15', 5)); halo.rotation.x = Math.PI / 2; halo.position.y = 0.06; v.g.add(halo); v.A.halo = halo;
}
// particles + bolts + tracers
const bPartMesh = new THREE.InstancedMesh(box(0.06, 0.06, 0.06), std('#ffffff', { rough: 0.6 }), 400); bPartMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bPartMesh.setColorAt(0, new THREE.Color()); bPartMesh.count = 0; bPartMesh.frustumCulled = false; bsmRoot.add(bPartMesh);
const boltMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), 80); boltMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); boltMesh.setColorAt(0, new THREE.Color()); boltMesh.count = 0;
const BOLT_COLS = ['#7dd3fc', '#a3e635', '#fde047', '#e0f2fe', '#c084fc', '#fb923c', '#f472b6', '#f5f5f4'].map((x) => new THREE.Color(x).multiplyScalar(1.6));
const boomLight = new THREE.PointLight(0xff8a3d, 0, 14, 1.4); bsmRoot.add(boomLight); boltMesh.frustumCulled = false; bsmRoot.add(boltMesh);
for (let i = 0; i < 14; i++) { const t = new THREE.Mesh(box(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0, depthWrite: false })); t.visible = false; bsmRoot.add(t); BSM.tracers.push(t); }
const scorchTex = canvasTex(64, 64, (g2, w, h) => { const gr = g2.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(10,8,6,.95)'); gr.addColorStop(0.45, 'rgba(25,20,15,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, w, h); });
const BSM_NRM = [null, [0, 1, 0], [0, -1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1]], _zAxis = new THREE.Vector3(0, 0, 1), _nv = new THREE.Vector3();
for (let i = 0; i < 32; i++) { const d = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, opacity: 0 })); d.visible = false; bsmRoot.add(d); BSM.decals.push(d); }
function bsmMark(x, y, z, n) {
  const N = BSM_NRM[n]; if (!N) return; const d = BSM.decals.reduce((a, b) => (!b.visible ? b : !a.visible ? a : (b.userData.t || 0) < (a.userData.t || 0) ? b : a));
  _nv.set(N[0], N[1], N[2]); d.position.set(x + N[0] * 0.02, y + N[1] * 0.02, z + N[2] * 0.02); d.quaternion.setFromUnitVectors(_zAxis, _nv); d.rotateZ(Math.random() * 6.28);
  d.scale.setScalar(0.7 + Math.random() * 0.6); d.userData.t = 6; d.material.opacity = 0.85; d.visible = true;
}
function bsmBurst(x, y, z, color, n, sp = 3) { const c = new THREE.Color(color); for (let i = 0; i < n && BSM.parts.length < 400; i++) BSM.parts.push({ x, y, z, vx: (Math.random() - 0.5) * sp, vy: 1 + Math.random() * sp, vz: (Math.random() - 0.5) * sp, t: 0, c }); }
// ===== Basement 2.0 telegraphs: the red circles / lanes / rings / beams the server resolves (bsmTel), puddles (bsmPool),
// one-off effects (bsmFx), your rockets / saw blades / bomblets (the 'pj' list in 'bt'), flames, the boss bar.
const telMat = (c, op) => decal(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
Object.assign(BSM, { tels: new Map(), rings: [], pools: [], fxs: [], pjv: [], pj: [], dying: [], flames: [] });
const bsmTelY = () => 0.09 + ((BSM.telN = ((BSM.telN || 0) + 1) % 30) * 0.003);   /* each telegraph a few mm apart: no z-fighting when they overlap */
function bsmTelAdd(m) {
  const now = performance.now(), g = new THREE.Group(), col = m.kind === 'blink' ? 0xa855f7 : m.kind === 'charge' ? 0xf97316 : 0xef4444, o = { ...m, t0: now, t1: now + m.ms, g };
  if (m.k === 'circle') {
    const ring = new THREE.Mesh(new THREE.RingGeometry(m.r * 0.92, m.r, 48), telMat(col, 0.95)), fill = new THREE.Mesh(new THREE.CircleGeometry(m.r, 48), telMat(col, 0.35));
    ring.rotation.x = fill.rotation.x = -Math.PI / 2; const y = bsmTelY(); fill.position.y = y; ring.position.y = y + 0.0015; g.add(ring, fill); o.fill = fill; g.position.set(m.x, 0, m.y);
    if (m.kind === 'lob' || m.kind === 'meteor') { const ball = new THREE.Mesh(new THREE.SphereGeometry(m.kind === 'meteor' ? 0.45 : 0.22, 12, 8), glow(m.kind === 'meteor' ? '#f97316' : '#a3e635', 3)); bsmRoot.add(ball); o.ball = ball;
      const v = BSM.ents.get(m.eid); o.from = m.kind === 'meteor' ? [m.x + 2.5, 9, m.y - 2] : v ? [v.x, Math.max(0.8, v.hb.position.y * 0.7), v.y] : [m.x, 6, m.y]; }
    if (m.kind === 'leap') { const v = BSM.ents.get(m.eid); if (v) v.leap = { fx: v.x, fy: v.y, tx: m.x, ty: m.y, t0: now + m.ms * 0.5, t1: now + m.ms, h: G.ENEMIES[v.k].boss ? 3 : 1.6 }; }
    if (m.kind === 'blink') { const v = BSM.ents.get(m.eid); if (v) bsmBurst(v.x, 1, v.y, '#a855f7', 14, 3); }
    sfx(m.kind === 'nova' || m.kind === 'burrow' ? 'rumble' : 'warn');
  } else if (m.k === 'line') {
    const dx = m.x2 - m.x, dy = m.y2 - m.y, L = Math.hypot(dx, dy) || 0.1;
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(L, m.w), telMat(col, m.kind === 'beam' ? 0.2 : 0.3)), fill = new THREE.Mesh(new THREE.PlaneGeometry(1, m.w), telMat(col, 0.5));
    edge.rotation.x = fill.rotation.x = -Math.PI / 2; const y = bsmTelY(); edge.position.set(L / 2, y, 0); fill.position.set(0, y + 0.0015, 0); fill.scale.x = 0.001; g.add(edge, fill);
    g.position.set(m.x, 0, m.y); g.rotation.y = -Math.atan2(dy, dx); o.fill = fill; o.L = L;
    if (m.kind === 'beam') { const dot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), glow('#fecaca', 6)); dot.position.set(0.7, 1.3, 0); g.add(dot); o.dot = dot; }
    sfx(m.kind === 'beam' ? 'charge' : 'warn');
  } else if (m.k === 'ring') {
    const pulse = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.0, 40), telMat(0xf97316, 0.7)); pulse.rotation.x = -Math.PI / 2; pulse.position.y = bsmTelY(); g.add(pulse); o.pulse = pulse; g.position.set(m.x, 0, m.y);
  } else if (m.k === 'sweep') {
    o.beams = []; for (let j = 0; j < (m.beams || 1); j++) { const b = new THREE.Mesh(new THREE.BoxGeometry(m.len, 0.3, m.w), new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending })); b.geometry.translate(m.len / 2, 0, 0); b.position.y = 0.45; g.add(b); o.beams.push(b); }
    g.position.set(m.x, 0, m.y); sfx('charge');
  }
  bsmRoot.add(g); BSM.tels.set(m.id, o);
}
function bsmRingMesh(x, y) { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.5, 56, 1, true), new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); m.position.set(x, 0.3, y); bsmRoot.add(m); return m; }
function bsmFxRing(x, y, r, c, t = 0.45) { const m = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.05, r * 0.8), r, 40), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.16, y); bsmRoot.add(m); BSM.fxs.push({ m, t, t0: t, op: 0.9, grow: 1.2 }); }
function bsmPoolAdd(m) {
  const H = G.BSM_HAZ[m.c] || G.BSM_HAZ.acid, mesh = new THREE.Mesh(new THREE.CircleGeometry(m.r, 32), decal(new THREE.MeshBasicMaterial({ color: H.color, transparent: true, opacity: 0.8, depthWrite: false })));
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(m.x, 0.075 + (BSM.pools.length % 12) * 0.003, m.y); bsmRoot.add(mesh); BSM.pools.push({ m: mesh, until: performance.now() + m.ms });
}
const TURRET_TIER_COLS = ['#f59e0b', '#38bdf8', '#a855f7', '#f43f5e', '#facc15'];
function bsmEnsureTurret() {
  if (BSM.turret) return BSM.turret;
  const g = new THREE.Group(); g.visible = false;
  const baseMat = std('#334155', { metal: 0.8, rough: 0.35 }), darkMat = std('#0f172a', { metal: 0.7, rough: 0.45 });
  const ringMat = glow(TURRET_TIER_COLS[0], 3.2).clone();
  const base = new THREE.Mesh(cyl(0.42, 0.52, 0.24, 8), baseMat); base.position.y = 0.12; base.castShadow = true;
  const ped = new THREE.Mesh(cyl(0.18, 0.26, 0.52, 10), darkMat); ped.position.y = 0.48;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.04, 8, 24), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.24;
  const head = new THREE.Group(); head.position.y = 0.86;
  const body = new THREE.Mesh(box(0.44, 0.3, 0.54), baseMat); body.castShadow = true;
  const optic = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), ringMat); optic.position.set(0, 0.08, 0.26);
  const bL = new THREE.Mesh(cyl(0.04, 0.04, 0.52, 10), darkMat); bL.rotation.x = Math.PI / 2; bL.position.set(-0.11, 0, 0.46);
  const bR = new THREE.Mesh(cyl(0.04, 0.04, 0.52, 10), darkMat); bR.rotation.x = Math.PI / 2; bR.position.set(0.11, 0, 0.46);
  const muz = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  muz.position.set(0, 0, 0.74);
  head.add(body, optic, bL, bR, muz);
  g.add(base, ped, ring, head);
  bsmRoot.add(g);
  BSM.turret = { g, head, ringMat, muz, tier: 0 };
  return BSM.turret;
}
function bsmFxMsg(m) {
  const near = Math.max(0, 1 - Math.hypot(BSM.x - m.x, BSM.y - m.y) / 10);
  if (m.k === 'slam') { bsmBurst(m.x, 0.3, m.y, '#a8a29e', 14 + Math.round(m.r * 5), 3 + m.r); bsmFxRing(m.x, m.y, m.r, 0xfca5a5); bsmMark(m.x, 0, m.y, 1); BSM.shake = Math.min(1, BSM.shake + near * 0.5); sfx('stomp', { vol: 0.5 + near * 0.5 }); }
  else if (m.k === 'beam') { const dx = m.x2 - m.x, dy = m.y2 - m.y, L = Math.hypot(dx, dy) || 0.1, b = new THREE.Mesh(new THREE.BoxGeometry(L, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: 0xffd1d1, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
    b.geometry.translate(L / 2, 0, 0); b.position.set(m.x, 1.3, m.y); b.rotation.y = -Math.atan2(dy, dx); bsmRoot.add(b); BSM.fxs.push({ m: b, t: 0.25, t0: 0.25, op: 1 }); bsmBurst(m.x2, 1.2, m.y2, '#fecaca', 8, 3); sfx('zap'); }
  else if (m.k === 'summon') { bsmBurst(m.x, 0.5, m.y, '#a855f7', 30, 5); bsmFxRing(m.x, m.y, m.r, 0xa855f7, 0.7); }
  else if (m.k === 'heal') { bsmFxRing(m.x, m.y, m.r, 0x4ade80, 0.6); bsmBurst(m.x, 1, m.y, '#4ade80', 12, 2); }
  else if (m.k === 'pop') { bsmBurst(m.x, 0.3, m.y, '#78716c', 22, 4); sfx('break', { vol: 0.5 }); }
  else if (m.k === 'implode') { bsmBurst(m.x, 1, m.y, '#e879f9', 30, 6); bsmFxRing(m.x, m.y, m.r, 0xe879f9, 0.35); }
  else if (m.k === 'thud') { bsmBurst(m.x, 0.4, m.y, '#a8a29e', 16, 4); BSM.shake = Math.min(1, BSM.shake + near * 0.4); sfx('stomp', { vol: 0.3 + near * 0.5 }); }
  else if (m.k === 'strike') {
    const rad = m.r || 14;
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.9, 18, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    outer.position.set(m.x, 9, m.y); bsmRoot.add(outer); BSM.fxs.push({ m: outer, t: 0.9, t0: 0.9, op: 0.85 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 18, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    core.position.set(m.x, 9, m.y); bsmRoot.add(core); BSM.fxs.push({ m: core, t: 0.65, t0: 0.65, op: 1 });
    bsmFxRing(m.x, m.y, rad, 0x38bdf8, 0.85); bsmFxRing(m.x, m.y, rad * 0.55, 0xfef08a, 0.6);
    bsmBurst(m.x, 1.2, m.y, '#38bdf8', 48, 8); bsmBurst(m.x, 0.8, m.y, '#fde047', 30, 6);
    boomLight.position.set(m.x, 2.5, m.y); BSM.boom = 1; BSM.shake = 1;
    sfx('stomp', { vol: 1 }); sfx('zap'); bsmBanner('🛰️ ORBITAL STRIKE', 'Direct orbital impact!', '#38bdf8');
  } else if (m.k === 'turret') {
    BSM.turretAim = Math.atan2(m.x2 - m.x, m.y2 - m.y); BSM.turretFlash = 1;
    const col = TURRET_TIER_COLS[Math.max(0, Math.min(TURRET_TIER_COLS.length - 1, (m.tier || 1) - 1))];
    bsmArc(new THREE.Vector3(m.x, 0.88, m.y), new THREE.Vector3(m.x2, 1.0, m.y2), col);
    bsmBurst(m.x2, 1.0, m.y2, col, 6, 2.6);
  } else if (m.k === 'rico') {
    bsmArc(new THREE.Vector3(m.x, 1.0, m.y), new THREE.Vector3(m.x2, 1.0, m.y2), '#fbbf24');
    bsmBurst(m.x2, 1.0, m.y2, '#fbbf24', 8, 3);
  } else if (m.k === 'arc') {
    const p0 = new THREE.Vector3(m.x, 1.0, m.y), p1 = new THREE.Vector3(m.x2, 1.0, m.y2);
    let a0 = p0;
    for (let q = 1; q <= 3; q++) {
      const a1 = q === 3 ? p1 : p0.clone().lerp(p1, q / 3).add(new THREE.Vector3((Math.random() - 0.5) * 0.45, (Math.random() - 0.5) * 0.45, (Math.random() - 0.5) * 0.45));
      bsmArc(a0, a1, '#7dd3fc'); a0 = a1;
    }
    bsmBurst(m.x2, 1.0, m.y2, '#7dd3fc', 8, 2.8);
  } else if (m.k === 'splash') {
    bsmFxRing(m.x, m.y, m.r || 2.2, 0xf97316, 0.35);
    bsmBurst(m.x, 0.6, m.y, '#fb923c', 12, 3.8);
  }
}
function bsmTelClear() {
  for (const o of BSM.tels.values()) { bsmRoot.remove(o.g); disposeTree(o.g); if (o.ball) { bsmRoot.remove(o.ball); disposeTree(o.ball); } } BSM.tels.clear();
  for (const list of [BSM.rings, BSM.pools, BSM.fxs]) { for (const q of list) { bsmRoot.remove(q.m); disposeTree(q.m); } list.length = 0; }
  for (const d of BSM.dying) { bsmRoot.remove(d.v.g); disposeTree(d.v.g); } BSM.dying.length = 0;
  for (const f of BSM.flames) f.s.visible = false; BSM.pull = null;
  for (const v of BSM.ents.values()) v.leap = null;
}
function bsmTelFrame(dt, now, t) {
  for (const [id, o] of BSM.tels) {
    const f = Math.min(1, (now - o.t0) / Math.max(1, o.t1 - o.t0));
    if (o.k === 'circle') { if (o.kind !== 'blink') { o.fill.scale.setScalar(Math.max(0.001, f)); o.fill.material.opacity = 0.18 + 0.32 * f + (f > 0.75 ? Math.sin(t * 40) * 0.12 : 0); } else o.g.rotation.y = t * 4;
      if (o.ball) { const p0 = o.from; o.ball.position.set(p0[0] + (o.x - p0[0]) * f, o.kind === 'lob' ? p0[1] * (1 - f) + Math.sin(f * Math.PI) * 3 : p0[1] * (1 - f * f), p0[2] + (o.y - p0[2]) * f); if (Math.random() < 0.6) BSM.parts.push({ x: o.ball.position.x, y: o.ball.position.y, z: o.ball.position.z, vx: 0, vy: 0.3, vz: 0, t: 0.45, c: new THREE.Color(o.kind === 'meteor' ? '#fb923c' : '#bef264') }); } }
    else if (o.k === 'line') { o.fill.scale.x = Math.max(0.001, f * o.L); o.fill.position.x = (f * o.L) / 2; if (o.dot) o.dot.scale.setScalar(0.5 + f * 1.4 + Math.sin(t * 30) * 0.1); }
    else if (o.k === 'ring') { o.pulse.scale.setScalar(0.5 + f * 0.9); o.pulse.material.opacity = 0.45 + Math.sin(t * 25) * 0.3; }
    else if (o.k === 'sweep') { const act = now >= o.t1, a = o.a0 + (act ? (o.av * (now - o.t1)) / 1000 : 0);
      o.beams.forEach((b, j) => { b.rotation.y = -(a + (j * Math.PI * 2) / o.beams.length); b.material.opacity = act ? 0.85 + Math.sin(t * 50) * 0.1 : 0.12 + 0.1 * Math.sin(t * 20); b.scale.y = act ? 1 : 0.25; });
      if (act && Math.random() < 0.5) { const j = Math.floor(Math.random() * o.beams.length), aj = a + (j * Math.PI * 2) / o.beams.length, d = Math.random() * o.len; bsmBurst(o.x + Math.cos(aj) * d, 0.45, o.y + Math.sin(aj) * d, '#fecaca', 1, 1.5); } }
    if (now >= (o.k === 'sweep' ? o.t1 + o.dur : o.t1)) {
      if (o.k === 'ring') { BSM.rings.push({ v: o.v, max: o.max, t0: o.t1, m: bsmRingMesh(o.x, o.y) }); sfx('stomp', { vol: 0.6 }); }
      bsmRoot.remove(o.g); disposeTree(o.g); if (o.ball) { bsmRoot.remove(o.ball); disposeTree(o.ball); } BSM.tels.delete(id);
    }
  }
  for (let i = BSM.rings.length - 1; i >= 0; i--) { const w = BSM.rings[i], R = 0.4 + (w.v * (now - w.t0)) / 1000; w.m.scale.set(R, 1, R); w.m.material.opacity = 0.25 + 0.7 * Math.max(0, 1 - R / w.max); if (R > w.max) { bsmRoot.remove(w.m); disposeTree(w.m); BSM.rings.splice(i, 1); } }
  for (let i = BSM.pools.length - 1; i >= 0; i--) { const q = BSM.pools[i], left = (q.until - now) / 1000; q.m.material.opacity = Math.max(0, Math.min(0.8, left)) * (0.8 + Math.sin(t * 3 + i) * 0.12); if (left <= 0) { bsmRoot.remove(q.m); disposeTree(q.m); BSM.pools.splice(i, 1); } }
  for (let i = BSM.fxs.length - 1; i >= 0; i--) { const f = BSM.fxs[i]; f.t -= dt; f.m.material.opacity = Math.max(0, f.t / f.t0) * f.op; if (f.grow) f.m.scale.multiplyScalar(1 + dt * f.grow); if (f.t <= 0) { bsmRoot.remove(f.m); disposeTree(f.m); BSM.fxs.splice(i, 1); } }
  const dz = BSM.curDress; if (dz && dz.userData.float) for (const [r0, y0, ph] of dz.userData.float) { r0.position.y = y0 + Math.sin(t * 0.8 + ph) * 0.25; r0.rotation.y = t * 0.3 + ph; }
  if (BSM.gal) BSM.gal.userData.tick(dt, t);
}
// your rockets (0), saw blades (1) and bomblets (2), extrapolated between server updates; flames
const PJ_GEO = [new THREE.CylinderGeometry(0.05, 0.07, 0.45, 8).rotateX(Math.PI / 2), new THREE.CylinderGeometry(0.3, 0.3, 0.04, 20), new THREE.SphereGeometry(0.1, 10, 8)];
const PJ_MAT = [glow('#fca5a5', 2), std('#e4e4e7', { metal: 0.9, rough: 0.2 }), glow('#fda4af', 3)];
function bsmPjFrame(dt, now, t) {
  const list = BSM.pj || [], age = Math.min(0.15, (now - BSM.boltAt) / 1000);
  while (BSM.pjv.length < list.length) { const g = new THREE.Group(); bsmRoot.add(g); BSM.pjv.push({ g, k: -1 }); }
  BSM.pjv.forEach((v, i) => { const q = list[i]; if (!q) { v.g.visible = false; return; } v.g.visible = true;
    if (v.k !== q[3]) { for (const c of [...v.g.children]) v.g.remove(c); v.k = q[3]; const m = new THREE.Mesh(PJ_GEO[q[3]], PJ_MAT[q[3]]); v.g.add(m); v.m = m;
      if (q[3] === 1) for (let j = 0; j < 10; j++) { const a = (j / 10) * Math.PI * 2, tooth = new THREE.Mesh(box(0.09, 0.03, 0.08), PJ_MAT[1]); tooth.position.set(Math.cos(a) * 0.33, 0, Math.sin(a) * 0.33); tooth.rotation.y = -a; m.add(tooth); } }
    v.g.position.set(q[0] + (q[4] || 0) * age, q[2] + (q[6] || 0) * age, q[1] + (q[5] || 0) * age);
    if (q[3] === 0) { v.g.lookAt(v.g.position.x + (q[4] || 0), v.g.position.y + (q[6] || 0), v.g.position.z + (q[5] || 0)); if (Math.random() < 0.8) BSM.parts.push({ x: v.g.position.x, y: v.g.position.y, z: v.g.position.z, vx: 0, vy: 0.2, vz: 0, t: 0.45, c: new THREE.Color(Math.random() < 0.5 ? '#fb923c' : '#71717a') }); }
    else if (q[3] === 1) { v.m.rotation.y = t * 30; if (Math.random() < 0.3) BSM.parts.push({ x: v.g.position.x, y: v.g.position.y, z: v.g.position.z, vx: (Math.random() - 0.5) * 3, vy: 1, vz: (Math.random() - 0.5) * 3, t: 0.5, c: new THREE.Color('#fde68a') }); }
  });
  for (const f of BSM.flames) { if (!f.s.visible) continue; f.t += dt; f.p.addScaledVector(f.v, dt); f.s.position.copy(f.p); const k = f.t / f.life; f.s.scale.setScalar(0.25 + k * 1.1); f.s.material.opacity = Math.max(0, 1 - k) * 0.9; if (k >= 1) f.s.visible = false; }
}
// 🔥 a puff of fire from the muzzle towards where the pellet lands
function bsmFlame(p0, p1, color) {
  BSM.flameMat ||= new THREE.SpriteMaterial({ map: flareTex, color: 0xffa040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 2; i++) {
    let f = BSM.flames.find((x) => !x.s.visible); if (!f) { if (BSM.flames.length >= 70) return; const s = new THREE.Sprite(BSM.flameMat.clone()); bsmRoot.add(s); f = { s, p: new THREE.Vector3(), v: new THREE.Vector3() }; BSM.flames.push(f); }
    const life = 0.22 + Math.random() * 0.12; f.p.copy(p0); f.v.copy(p1).sub(p0).multiplyScalar(1 / life).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random() * 1.2, (Math.random() - 0.5) * 1.5));
    f.t = 0; f.life = life; f.s.visible = true; f.s.material.color.set(Math.random() < 0.3 ? '#fde047' : color); f.s.position.copy(p0);
  }
}
// player effects: slowed by bolts, wading through water
const bsmHazHere = () => (!BSM.air && (BSM.z || 0) < 0.2 ? G.bsmHazAt(BSM.x, BSM.y, BSM.haz) : null);
const bsmSlowF = (now) => (now < (BSM.slowUntil || 0) ? 1 - (BSM.slowK || 0) : 1) * (bsmHazHere() === 'water' ? 1 - G.BSM_HAZ.water.slow : 1);
// the boss bar at the top of the screen
function bsmBossHud() {
  let boss = null; for (const v of BSM.ents.values()) if (G.ENEMIES[v.k].boss) { boss = v; break; }
  const box0 = $('bsmBoss'); if (!boss) { if (!box0.classList.contains('hidden')) box0.classList.add('hidden'); return; } box0.classList.remove('hidden');
  const E = G.ENEMIES[boss.k], f = Math.max(0, boss.hp / boss.max), ph = E.boss.phases.reduce((n, P, i) => (f <= P.hp ? i : n), 0), sh = !!(boss.fl & 128);
  setText('bsmBossName', `${E.icon} ${E.name}`); setText('bsmBossPh', sh ? '🛡️ Shielded: kill its guards' : `Phase ${ph + 1}/${E.boss.phases.length} · ${fmt(boss.hp)} HP`);
  $('bsmBossFill').style.width = (f * 100).toFixed(1) + '%'; box0.classList.toggle('shield', sh);
}
// debug hooks for scripts/shot-basement.js: every enemy model in a grid / a fixed camera
function bsmGallery(on = true) {
  if (BSM.gal) { bsmRoot.remove(BSM.gal); disposeTree(BSM.gal); BSM.gal = null; } BSM.camOv = null; if (!on) return;
  const g = new THREE.Group(), ks = Object.keys(G.ENEMIES), per = 11; BSM.gal = g; bsmRoot.add(g);
  ks.forEach((k, i) => { const m = BK.makeEnemy(k), E = G.ENEMIES[k], s = E.boss ? 0.42 : 1; m.g.scale.setScalar(s); m.g.position.set(1.6 + (i % per) * 2.1, 0, 3 + Math.floor(i / per) * 3.2); m.g.userData.A = m.A; g.add(m.g); });
  g.userData.tick = (dt, t) => g.children.forEach((c, i) => c.userData.A && c.userData.A.tick && c.userData.A.tick(dt, t, { mv: i % 2 === 0, busy: i % 4 === 1 }));
  BSM.camOv = [BW / 2, 4.3, BD - 0.7, -0.36, 0];
}
function bsmPose(yaw, look, high) { S.cam.yaw = yaw; S.cam.look = look; BSM.camOv = high ? [BW / 2, Math.min(4.35, high), BD - 0.7, -Math.atan2(Math.min(4.35, high) - 0.5, BD / 2 - 0.7), 0] : null; }
// first-person guns
const fpGun = new THREE.Group(); fpGun.visible = false; fpGun.scale.setScalar(0.56); vmCam.add(fpGun);   /* drawn by the viewmodel pass */
const flareTex = canvasTex(128, 128, (g2, w, h) => { g2.translate(64, 64); const gr = g2.createRadialGradient(0, 0, 0, 0, 0, 60); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.25, 'rgba(255,210,120,.85)'); gr.addColorStop(1, 'rgba(255,120,30,0)'); g2.fillStyle = gr;
  for (let i = 0; i < 6; i++) { g2.rotate(Math.PI / 3); g2.beginPath(); g2.moveTo(0, -9); g2.lineTo(i % 2 ? 40 : 62, 0); g2.lineTo(0, 9); g2.fill(); } g2.beginPath(); g2.arc(0, 0, 22, 0, 7); g2.fill(); });
const flareMat = new THREE.MeshBasicMaterial({ map: flareTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff });
const muzzle = new THREE.Group(); muzzle.visible = false;
{ const front = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), flareMat), side = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.26), flareMat); side.rotation.y = Math.PI / 2; side.position.z = -0.12;
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfffbe6 })); muzzle.add(front, side, core); muzzle.userData.front = front; front.renderOrder = side.renderOrder = core.renderOrder = 6; }
const muzzleLight = new THREE.PointLight(0xffc870, 0, 8, 1.5); camera.add(muzzleLight); muzzleLight.position.set(0.25, -0.2, -1);
// rounded parts (extruded rounded rectangles with a bevel) and smooth tubes: guns that read as machined metal, not boxes
function rboxGeo(w, h, d, r = 0.012) {
  r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3); const bv = Math.min(r * 0.6, d / 4), x0 = -w / 2 + bv, y0 = -h / 2 + bv, x1 = w / 2 - bv, y1 = h / 2 - bv, rr = Math.max(0.001, r - bv), S0 = new THREE.Shape();
  S0.moveTo(x0 + rr, y0); S0.lineTo(x1 - rr, y0); S0.quadraticCurveTo(x1, y0, x1, y0 + rr); S0.lineTo(x1, y1 - rr); S0.quadraticCurveTo(x1, y1, x1 - rr, y1); S0.lineTo(x0 + rr, y1); S0.quadraticCurveTo(x0, y1, x0, y1 - rr); S0.lineTo(x0, y0 + rr); S0.quadraticCurveTo(x0, y0, x0 + rr, y0);
  const geo = new THREE.ExtrudeGeometry(S0, { depth: Math.max(0.001, d - 2 * bv), bevelEnabled: true, bevelSize: bv, bevelThickness: bv, bevelSegments: 2, curveSegments: 5 }); geo.center(); geo.computeVertexNormals(); return geo;
}
function gunMat(color, o = {}) { return new THREE.MeshPhysicalMaterial({ color, metalness: o.metal ?? 0.85, roughness: o.rough ?? 0.3, clearcoat: o.cc ?? 0.5, clearcoatRoughness: 0.25, emissive: o.em || 0x000000, emissiveIntensity: o.ei ?? 1 }); }
const BLASTER_OF = { pistol: 'a', smg: 'n', shotgun: 'o', rifle: 'h', plasma: 'p', rail: 'd', minigun: 'q', flamer: 'c', frost: 'i', swarm: 'k', saw: 'b', voidray: 'r' }, BLASTER_LEN = { pistol: 0.42, smg: 0.46, shotgun: 0.44, rifle: 0.54, plasma: 0.56, rail: 0.66, minigun: 0.52, flamer: 0.48, frost: 0.5, swarm: 0.5, saw: 0.46, voidray: 0.54 }, BLASTER_SCALE = { pistol: 1.08, smg: 0.96, shotgun: 0.94, rifle: 0.92, plasma: 0.94, rail: 0.92, minigun: 0.92, flamer: 0.94, frost: 0.94, swarm: 0.94, saw: 0.94, voidray: 0.94 }, SIGHT_Y = { pistol: 0.072, smg: 0.084, shotgun: 0.068, rifle: 0.090, plasma: 0.068, rail: 0.110, minigun: 0.136, flamer: 0.060, frost: 0.060, swarm: 0.112, saw: 0.064, voidray: 0.060 }, BLASTERS = {};
let _blastersLoaded = false;
function ensureBlasters() {
  if (_blastersLoaded) return;
  _blastersLoaded = true;
  loadBlasters(BLASTER_OF).then((K) => { Object.assign(BLASTERS, K); if (BSM.gunId) buildGun(BSM.gunId); });
}
function buildGun(id) {
  ensureBlasters();
  const prevId = BSM.gunId;
  for (const c of [...fpGun.children]) { fpGun.remove(c); if (c !== muzzle) disposeTree(c); }
  const Gn = G.gunDef(id, S.me && S.me.bsm) || G.GUNS[id], metal = gunMat('#2a2e35'), dark = gunMat('#16181d', { metal: 0.7, rough: 0.45 }), mid = gunMat('#5b6472', { metal: 0.8, rough: 0.28 }), acc = gunMat(Gn.color, { metal: 0.55, rough: 0.3, cc: 0.8 }),
    grip = gunMat('#1c1917', { metal: 0.1, rough: 0.85, cc: 0 }), wood = gunMat('#8a5326', { metal: 0.05, rough: 0.55, cc: 0.6 }), brass = gunMat('#c9a03c', { metal: 0.95, rough: 0.2 });
  const gl = glow(Gn.color, 3).clone(); fpGun.userData.glow = gl; fpGun.userData.spin = null; fpGun.userData.drum = null; fpGun.userData.core = null; fpGun.userData.mag = null; fpGun.userData.lhand = null; fpGun.userData.lhandBase = null; fpGun.userData.glb = false;
  const m = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, par = fpGun) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); par.add(o); return o; };
  const rb = (w, h, d, mat, x, y, z, rx, ry, rz, par, r) => m(rboxGeo(w, h, d, r), mat, x, y, z, rx, ry, rz, par);
  const tube = (r, l, mat, x, y, z, par, seg = 24) => m(new THREE.CylinderGeometry(r, r, l, seg), mat, x, y, z - l / 2, Math.PI / 2, 0, 0, par);   /* from z back to z - l */
  const ring = (r, t, mat, x, y, z, par) => m(new THREE.TorusGeometry(r, t, 10, 28), mat, x, y, z, 0, 0, 0, par);
  let slide = new THREE.Group(), len = 0.4, my = 0.03; fpGun.add(slide);
  const kb = BLASTERS[id];
  if (kb) {   /* 🔫 Custom Blender tactical gun + gloved hands (already in meters, barrel down -z) */
    const s = BLASTER_SCALE[id] || 0.95, o = kb.clone(); o.scale.setScalar(s);
    fpGun.add(o); fpGun.userData.glb = true;
    // Tint 'accent' material to the gun/variant colour while keeping glowing amber tritium sights ('_g') intact
    const accCol = new THREE.Color(Gn.color);
    o.traverse((n) => {
      if (!n.isMesh || !n.material) return;
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      for (let i = 0; i < mats.length; i++) {
        if (mats[i].name === 'accent') {
          const cm = mats[i].clone(); cm.color.copy(accCol).multiplyScalar(0.6); cm.emissive.copy(accCol); cm.emissiveIntensity = 2.0;
          if (Array.isArray(n.material)) n.material[i] = cm; else n.material = cm;
          fpGun.userData.glow = cm;
        }
      }
    });
    const sl = o.getObjectByName('slide'), dr = o.getObjectByName('drum'), sp = o.getObjectByName('spin'), mg = o.getObjectByName('mag'), lh = o.getObjectByName('lhand'), mz = o.getObjectByName('muzzle');
    if (sl) { slide = sl; fpGun.userData.slideBaseZ = sl.position.z; }
    if (dr) fpGun.userData.drum = dr;
    if (sp) fpGun.userData.spin = sp;
    if (mg) { fpGun.userData.mag = mg; fpGun.userData.magBaseY = mg.position.y; }
    if (lh) { fpGun.userData.lhand = lh; fpGun.userData.lhandBase = lh.position.clone(); }
    if (mz) { len = -mz.position.z * s; my = mz.position.y * s; }
    else { const bb = kb.userData.bb; len = -bb.min.z * s; my = 0.03 * s; }
    fpGun.userData.sightY = (SIGHT_Y[id] || 0.072) * s;
    if (Gn.tier) { const T = G.GUN_TIERS[Gn.tier - 1]; m(new THREE.OctahedronGeometry(0.011), glow(T.color, 3.5), -0.038 * s, 0.018 * s, -0.05 * s); }   /* kill-tier gem */
  } else if (id === 'pistol') {   /* Iron Hand Revolver: long barrel with a full underlug, a six-shot cylinder that turns every shot, wooden grip */
    len = 0.46; rb(0.05, 0.085, 0.15, metal, 0, 0.004, -0.04, 0, 0, 0, fpGun, 0.014);
    const drum = new THREE.Group(); drum.position.set(0, 0.012, -0.03); fpGun.add(drum); fpGun.userData.drum = drum;
    m(new THREE.CylinderGeometry(0.043, 0.043, 0.1, 6), mid, 0, 0, 0, Math.PI / 2, 0, 0, drum);
    for (let i = 0; i < 6; i++) { const ang = (i / 6) * Math.PI * 2 + Math.PI / 6; m(new THREE.CylinderGeometry(0.011, 0.011, 0.004, 12), dark, Math.cos(ang) * 0.027, Math.sin(ang) * 0.027, -0.0505, Math.PI / 2, 0, 0, drum);
      m(new THREE.CylinderGeometry(0.008, 0.008, 0.102, 8), dark, Math.cos(ang + Math.PI / 6) * 0.04, Math.sin(ang + Math.PI / 6) * 0.04, 0, Math.PI / 2, 0, 0, drum); }
    tube(0.017, 0.33, metal, 0, 0.03, -0.09); tube(0.021, 0.02, dark, 0, 0.03, -0.405); ring(0.019, 0.004, acc, 0, 0.03, -0.42);
    rb(0.026, 0.034, 0.3, dark, 0, 0.0, -0.25, 0, 0, 0, fpGun, 0.01); rb(0.022, 0.012, 0.36, mid, 0, 0.052, -0.21, 0, 0, 0, fpGun, 0.004);
    rb(0.006, 0.022, 0.016, acc, 0, 0.066, -0.39, 0, 0, 0, fpGun, 0.002); rb(0.03, 0.012, 0.016, dark, 0, 0.062, 0.02, 0, 0, 0, fpGun, 0.003);
    rb(0.016, 0.045, 0.03, dark, 0, 0.065, 0.06, -0.5, 0, 0, slide, 0.005);
    m(new THREE.TorusGeometry(0.03, 0.006, 8, 20, Math.PI), dark, 0, -0.045, 0.0, 0, Math.PI / 2, Math.PI);
    rb(0.006, 0.035, 0.008, mid, 0, -0.05, 0.005, 0.3, 0, 0, fpGun, 0.002);
    rb(0.046, 0.15, 0.06, wood, 0, -0.085, 0.045, 0.38, 0, 0, fpGun, 0.024); rb(0.048, 0.03, 0.065, metal, 0, -0.152, 0.072, 0.38, 0, 0, fpGun, 0.01);
    for (const x of [-0.024, 0.024]) m(new THREE.CircleGeometry(0.009, 14), brass, x, -0.075, 0.04, 0, x > 0 ? Math.PI / 2 : -Math.PI / 2);
    rb(0.052, 0.006, 0.12, gl, 0, -0.035, -0.05, 0, 0, 0, fpGun, 0.002); my = 0.03;
  } else if (id === 'smg') {   /* Buzz SMG: boxy receiver, vented shroud, long stick magazine, folding wire stock */
    len = 0.5; rb(0.07, 0.085, 0.3, metal, 0, 0, -0.1, 0, 0, 0, fpGun, 0.018); rb(0.05, 0.016, 0.26, mid, 0, 0.05, -0.1, 0, 0, 0, fpGun, 0.004);
    for (let i = 0; i < 6; i++) rb(0.054, 0.006, 0.012, dark, 0, 0.061, -0.2 + i * 0.035, 0, 0, 0, fpGun, 0.002);
    tube(0.03, 0.17, dark, 0, 0.01, -0.25); for (let i = 0; i < 4; i++) ring(0.03, 0.004, mid, 0, 0.01, -0.28 - i * 0.04); tube(0.012, 0.08, metal, 0, 0.01, -0.42); ring(0.016, 0.005, acc, 0, 0.01, -0.495);
    rb(0.034, 0.22, 0.05, dark, 0, -0.15, -0.16, -0.12, 0, 0, fpGun, 0.008); rb(0.036, 0.02, 0.054, mid, 0, -0.26, -0.175, -0.12, 0, 0, fpGun, 0.006);
    rb(0.045, 0.12, 0.055, grip, 0, -0.1, 0.0, 0.3, 0, 0, fpGun, 0.018); rb(0.04, 0.09, 0.045, grip, 0, -0.08, -0.3, 0.1, 0, 0, fpGun, 0.015);
    for (const x of [-0.024, 0.024]) rb(0.008, 0.008, 0.2, metal, x, -0.005, 0.14, 0, 0, 0, fpGun, 0.003);
    rb(0.056, 0.08, 0.014, dark, 0, -0.025, 0.245, 0, 0, 0, fpGun, 0.005);
    rb(0.014, 0.014, 0.04, acc, 0.042, 0.02, -0.03, 0, 0, 0, slide, 0.004); rb(0.072, 0.007, 0.2, gl, 0, -0.02, -0.1, 0, 0, 0, fpGun, 0.002); my = 0.01;
  } else if (id === 'shotgun') {   /* Scrap Scattergun: double barrel with a wooden pump */
    len = 0.7; rb(0.11, 0.11, 0.24, metal, 0, 0, -0.1, 0, 0, 0, fpGun, 0.025); for (const x of [-0.028, 0.028]) { tube(0.027, 0.5, mid, x, 0.03, -0.2); ring(0.027, 0.005, dark, x, 0.03, -0.7); }
    rb(0.1, 0.012, 0.48, metal, 0, 0.062, -0.44, 0, 0, 0, fpGun, 0.004); m(new THREE.SphereGeometry(0.01, 12, 8), brass, 0, 0.074, -0.68);
    rb(0.1, 0.08, 0.18, wood, 0, -0.035, -0.39, 0, 0, 0, slide, 0.03); for (let i = 0; i < 4; i++) rb(0.102, 0.008, 0.012, grip, 0, -0.035, -0.33 - i * 0.036, 0, 0, 0, slide, 0.003);
    rb(0.075, 0.16, 0.09, wood, 0, -0.11, 0.01, 0.35, 0, 0, fpGun, 0.03); rb(0.08, 0.1, 0.22, wood, 0, -0.055, 0.16, -0.12, 0, 0, fpGun, 0.035);
    for (let i = 0; i < 4; i++) { m(new THREE.CylinderGeometry(0.017, 0.017, 0.07, 14), gunMat('#b91c1c', { metal: 0.1, rough: 0.5 }), 0.062, -0.0, -0.04 - i * 0.04, 0, 0, Math.PI / 2); m(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 14), brass, 0.1, -0.0, -0.04 - i * 0.04, 0, 0, Math.PI / 2); }
    rb(0.112, 0.01, 0.2, gl, 0, 0.02, -0.12, 0, 0, 0, fpGun, 0.003); my = 0.03;
  } else if (id === 'rifle') {   /* Boom Tube: a fat launcher tube over a six-shot drum */
    len = 0.62; tube(0.06, 0.46, mid, 0, 0.03, -0.16, fpGun, 28); tube(0.048, 0.02, dark, 0, 0.03, -0.6); ring(0.06, 0.008, acc, 0, 0.03, -0.62); ring(0.062, 0.007, metal, 0, 0.03, -0.3); ring(0.062, 0.007, metal, 0, 0.03, -0.45);
    m(new THREE.CircleGeometry(0.046, 24), glow('#fb923c', 1.6), 0, 0.03, -0.61, 0, Math.PI);
    const drum = new THREE.Group(); drum.position.set(0, -0.04, -0.07); fpGun.add(drum); fpGun.userData.drum = drum;
    tube(0.085, 0.12, metal, 0, 0, 0.06, drum, 28); for (let i = 0; i < 6; i++) { const ang = (i / 6) * Math.PI * 2; m(new THREE.CylinderGeometry(0.02, 0.02, 0.005, 14), dark, Math.cos(ang) * 0.055, Math.sin(ang) * 0.055, -0.061, Math.PI / 2, 0, 0, drum); m(new THREE.SphereGeometry(0.014, 10, 8), brass, Math.cos(ang) * 0.055, Math.sin(ang) * 0.055, 0.062, 0, 0, 0, drum); }
    rb(0.07, 0.06, 0.2, metal, 0, -0.04, 0.08, 0, 0, 0, fpGun, 0.02); rb(0.055, 0.14, 0.065, grip, 0, -0.13, 0.05, 0.3, 0, 0, fpGun, 0.02); rb(0.05, 0.12, 0.05, grip, 0, -0.07, -0.33, 0, 0, 0, fpGun, 0.018);
    rb(0.012, 0.05, 0.012, acc, 0, 0.11, -0.5, 0, 0, 0, fpGun, 0.004); rb(0.03, 0.035, 0.012, dark, 0, 0.105, -0.06, 0, 0, 0, fpGun, 0.004);
    rb(0.05, 0.05, 0.14, metal, 0, -0.03, 0.22, 0, 0, 0, fpGun, 0.02); rb(0.06, 0.1, 0.03, grip, 0, -0.04, 0.3, 0, 0, 0, fpGun, 0.012); my = 0.03;
  } else {   /* Plasma Lance */
    len = 0.62; rb(0.13, 0.12, 0.34, metal, 0, 0, -0.14, 0, 0, 0, fpGun, 0.035); const core = m(new THREE.SphereGeometry(0.055, 24, 18), gl, 0, 0.09, -0.12); fpGun.userData.core = core;
    m(new THREE.SphereGeometry(0.068, 24, 18), new THREE.MeshPhysicalMaterial({ color: '#cffafe', transparent: true, opacity: 0.25, roughness: 0.05, transmission: 0.5 }), 0, 0.09, -0.12);
    for (let i = 0; i < 4; i++) ring(0.075 - i * 0.006, 0.013, i % 2 ? gl : mid, 0, 0.0, -0.34 - i * 0.06);
    for (let i = 0; i < 3; i++) { const ang = (i / 3) * Math.PI * 2 + Math.PI / 2; m(new THREE.ConeGeometry(0.014, 0.12, 12), mid, Math.cos(ang) * 0.05, Math.sin(ang) * 0.05, -0.6, -Math.PI / 2); }
    rb(0.07, 0.16, 0.085, grip, 0, -0.13, -0.02, 0.22, 0, 0, fpGun, 0.022); rb(0.09, 0.07, 0.16, mid, 0, -0.07, -0.3, 0, 0, 0, fpGun, 0.02); rb(0.135, 0.01, 0.3, gl, 0, -0.04, -0.14, 0, 0, 0, fpGun, 0.003); my = 0;
  }
  // Procedural fallback models reach behind their grip; GLB tactical models already sit at natural grip pivot with sleeves trailing back
  if (!fpGun.userData.glb) {
    const par = fpGun.parent, p0 = fpGun.position.clone(), r0 = fpGun.rotation.clone(), s0 = fpGun.scale.clone(); if (par) par.remove(fpGun);
    fpGun.position.set(0, 0, 0); fpGun.rotation.set(0, 0, 0); fpGun.scale.setScalar(1); fpGun.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(fpGun), shift = -Math.max(0, bb.max.z); fpGun.userData.top = bb.max.y; fpGun.userData.sightY = bb.max.y + 0.012;
    fpGun.position.copy(p0); fpGun.rotation.copy(r0); fpGun.scale.copy(s0); if (par) par.add(fpGun);
    for (const o of fpGun.children) o.position.z += shift; fpGun.userData.shift = shift; len -= shift;
  } else { fpGun.userData.shift = 0; fpGun.userData.top = fpGun.userData.sightY || 0.075; }
  muzzle.position.set(0, my, -len - 0.018); fpGun.add(muzzle); fpGun.userData.slide = slide; fpGun.userData.slideZ = 0;
  flareMat.color.set(id === 'plasma' ? '#a5f3fc' : id === 'smg' ? '#fed7aa' : id === 'rifle' ? '#fed7aa' : G.GUNS[id] && id !== 'pistol' && id !== 'shotgun' ? new THREE.Color(Gn.color).lerp(new THREE.Color('#ffffff'), 0.5) : '#fff4d2'); muzzleLight.color.set(id === 'plasma' ? '#22d3ee' : id === 'rifle' ? '#fb923c' : id === 'pistol' || id === 'shotgun' || id === 'smg' ? '#ffc870' : Gn.color);
  fpGun.traverse((o) => { if (o.isMesh) { o.castShadow = false; if (o.renderOrder < 6) o.renderOrder = 5; } });
  BSM.gunId = id; BSM.gunKey = bsmGunKey(); BSM.swap = 1; BSM.reloadT = 0; BSM.pumpT = 0;
  if (prevId && prevId !== id && S.inBsm) sfx('gunSwap');
}
const bsmHaveGun = (b, id) => !!b && Object.hasOwn(b.guns, id);
const bsmGunState = (b, id) => b.guns[id];
const bsmGunKey = () => { const b = S.me && S.me.bsm; return b ? b.gun + '|' + ((b.gv && b.gv[b.gun]) || '') + '|' + G.gunTier(b, b.gun) + '|' + ((b.pap && b.pap[b.gun]) || 0) : ''; };
function bsmMakeDrop(k, x, y) {
  const D = G.BSM_DROPS[k] || G.BSM_DROPS.double, g = new THREE.Group();
  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glow(D.color, 3.5)); orb.position.y = 0.72;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.04, 8, 28), glow(D.color, 3)); ring.rotation.x = Math.PI / 2; ring.position.y = 0.16;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 2.6, 12, 1, true), new THREE.MeshBasicMaterial({ color: D.color, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); beam.position.y = 1.3;
  g.add(orb, ring, beam); g.position.set(x, 0, y); bsmRoot.add(g);
  return { g, orb, ring, k, x, y, blink: 0 };
}
function enterBsmView(on) {
  if (on) ensureBlasters();
  if (on && S.map) toggleMap(false);
  S.inBsm = on; bsmRoot.visible = on; if (on) { worldRoot.visible = false; mineRoot.visible = false; } else if (!S.inMine) worldRoot.visible = true;
  for (const v of playerViews.values()) v.g.visible = !on;
  scene.fog = on ? FOG_BSM : S.inMine ? FOG_MINE : FOG_WORLD; sky.visible = !on && !S.inMine; hemi.intensity = on ? 0.5 : S.inMine ? 0.55 : 0.8; sun.intensity = on ? 0.25 : S.inMine ? 0.6 : 2.3;
  $('bsmPanel').classList.toggle('hidden', !on); $('bsmBar').classList.toggle('hidden', !on); $('lb').classList.toggle('hidden', on || S.inMine); $('minimapWrap').classList.toggle('hidden', on || S.inMine);
  fpGun.visible = on; if (on) { fpHand.visible = false; fpPick.visible = false; } lantern.intensity = on ? 3 : S.inMine ? 9 : 0; lantern.visible = on || S.inMine; document.body.classList.toggle('bsm', on); if (!on) { BSM.ads = 0; S.mouse.ads = false; } setAutoFire(false);
  if (!on) { for (const v of BSM.ents.values()) { bsmRoot.remove(v.g); disposeTree(v.g); } BSM.ents.clear(); for (const d of BSM.drops.values()) { bsmRoot.remove(d.g); disposeTree(d.g); } BSM.drops.clear(); BSM.pu = {}; BSM.combo = 0; BSM.comboLeft = 0; BSM.nextIn = 0; BSM.bolts = []; BSM.turretPos = null; if (BSM.turret) BSM.turret.g.visible = false; bsmTelClear(); $('bsmBoss').classList.add('hidden'); }
}
function bsmBanner(text, sub, color = '#fde68a') { const b = $('bsmBanner'); b.innerHTML = ''; b.append(el('div', { class: 'bb1', style: `color:${color}` }, text), sub ? el('div', { class: 'bb2' }, sub) : ''); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
function bsmMsg(m) {
  const now = performance.now();
  if (m.t === 'bsmFloor') { BSM.depth = m.d; BSM.clear = false; BSM.nextIn = 0; if (m.chain !== undefined) BSM.chain = !!m.chain; BSM.replay = !!m.replay; BSM.back = m.back || 1; BSM.x = m.x; BSM.y = m.y; BSM.z = 0; BSM.vz = 0; BSM.air = false; BSM.slide = null; S.cam.yaw = 0; S.cam.look = 0; BSM.rec = 0; BSM.slowUntil = 0; BSM.ramp = 0;
    const zi = m.zone ?? G.bsmZoneIdx(m.d), Z = G.BSM_ZONES[zi] || G.BSM_ZONES[0]; bsmTelClear(); if (m.room) BSM.useRoom(m.room.W, m.room.D); bsmApplyTheme(m.d, m.boss, zi); bsmBuildCover(m.room || m.lay, zi); bsmApplyMod(m.mod); BSM.ring.visible = false; BSM.lid.rotation.z = 0; BSM.bolts = []; BSM.pj = []; for (const d of BSM.decals) d.visible = false;
    for (const v of BSM.ents.values()) { v.A.gone = true; bsmRoot.remove(v.g); disposeTree(v.g); } BSM.ents.clear();
    for (const d of BSM.drops.values()) { bsmRoot.remove(d.g); disposeTree(d.g); } BSM.drops.clear();
    const L = m.room || G.BSM_LAYOUTS[0], hz = [...new Set((L.haz || []).map((h) => h[4]))].map((k) => G.BSM_HAZ[k].name);
    if (m.boss) { const E = G.ENEMIES[m.boss]; bsmBanner(`${E.icon} ${E.name.toUpperCase()}`, `B${m.d}${m.replay ? ' · 🔁 boss replay' : ''} · ${E.boss.title}. Watch the floor for red warnings!`, '#f87171'); sfx('boss'); }
    else if ((m.d - 1) % 10 === 0) { const news = Object.values(G.ENEMIES).filter((E) => E.z === zi && !E.boss && !E.spawnOnly); bsmBanner(`${Z.icon} ${Z.name.toUpperCase()}`, `Zone ${zi + 1} · B${m.d}-B${m.d + 9} · ${Z.desc} · ${news.map((E) => E.icon + ' ' + E.name).join(' · ')}`, Z.light); sfx(m.auto ? 'round' : 'elevator'); }
    else { const MD = m.mod && G.BSM_MODS[m.mod]; bsmBanner(m.auto ? `ROUND B${m.d}` : `B${m.d}`, `${Z.icon} ${Z.name} · ${L.name}${hz.length ? ' · ⚠️ ' + hz.join(', ') : ''}${MD ? ` · ${MD.icon} ${MD.name}: ${MD.desc}` : ''}${m.auto ? '' : ' · step forward or fire to start'}`, MD ? '#fbbf24' : Z.light); sfx(m.auto ? 'round' : 'elevator'); } }
  else if (m.t === 'bt') {
    const seen = new Set();
    for (const [id, ki, x, y, hp, max, fa, fl] of m.e) { const k = BSM_IDS[ki]; if (!k) continue; seen.add(id); let v = BSM.ents.get(id);
      if (!v) { v = makeEnemy(k); if (fl & 1) makeElite(v); v.x = v.tx = x; v.y = v.ty = y; v.g.position.set(x, 0, y); if (fa !== undefined) v.g.rotation.y = fa; bsmRoot.add(v.g); BSM.ents.set(id, v); bsmBurst(x, 0.4, y, '#a8a29e', 10, 2); }
      v.tx = x; v.ty = y; if (hp < v.hp) v.pop = 1; v.hp = hp; v.max = max; v.fa = fa; v.fuse = !!(fl & 2); v.fl = fl;
      if ((fl & 4) && v.A.shieldBits && !v.shieldGone) { v.shieldGone = true; for (const sb of v.A.shieldBits) sb.visible = false; bsmBurst(x, 1.2, y, '#94a3b8', 26, 4); sfx('clank'); }   /* a front shield broke */
      if (fl & 128) { if (!v.bubble) { const E = G.ENEMIES[k]; v.bubble = new THREE.Mesh(new THREE.SphereGeometry(E.r + 1, 28, 18), new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending })); v.bubble.position.y = (E.h[0] + E.h[1]) / 2; v.g.add(v.bubble); } v.bubble.visible = true; } else if (v.bubble) v.bubble.visible = false; }
    for (const [id, v] of BSM.ents) if (!seen.has(id)) { const E = G.ENEMIES[v.k]; BSM.ents.delete(id); bsmBurst(v.x, 0.6, v.y, E.color, E.boss ? 60 : 18, E.boss ? 6 : 3.5);
      const keep = v.fl & 32 ? 0 : v.A.die(); if (keep > 0) { v.hb.visible = false; if (v.bubble) v.bubble.visible = false; BSM.dying.push({ v, t: keep }); } else { v.A.gone = true; bsmRoot.remove(v.g); disposeTree(v.g); } }
    if (m.dr) {
      const dSeen = new Set(); let anyNew = false;
      for (const [id, ki, x, y, blink] of m.dr) { const k = G.BSM_DROP_IDS[ki]; if (!k) continue; dSeen.add(id); let d = BSM.drops.get(id); if (!d) { d = bsmMakeDrop(k, x, y); BSM.drops.set(id, d); anyNew = true; } d.blink = blink; }
      for (const [id, d] of BSM.drops) if (!dSeen.has(id)) { BSM.drops.delete(id); bsmRoot.remove(d.g); disposeTree(d.g); }
      if (anyNew) sfx('puDrop');
    }
    BSM.pu = {}; for (const [k, left] of m.pu || []) BSM.pu[k] = left;
    const prevCb = BSM.combo || 0; BSM.combo = m.cb || 0; BSM.comboLeft = m.ct || 0;
    if (BSM.combo > prevCb && [5, 10, 20, 35, 50].includes(BSM.combo)) addFloat(camera.position.x, camera.position.y + 0.1, camera.position.z - 1.4, `🔥 ${BSM.combo} STREAK!`, '#fde047');
    BSM.nextIn = m.nx || 0;
    BSM.turretPos = m.tur || null;
    if (m.sc_chg !== undefined && S.me && S.me.bsmAug) S.me.bsmAug.strikeCharge = m.sc_chg;
    BSM.bolts = m.b; BSM.boltAt = now; BSM.hp = m.hp; BSM.max = m.mx; BSM.pj = m.pj || [];
    for (const o of BSM.bolts) { let ts = 9; for (const ob of BSM.obs || []) if (ob[4] > 1.1) { const h = G.bsmRayBox(o[0], o[1], o[2] || 0, o[3] || 0, ob); if (h && h[0] < ts) ts = h[0]; } o[6] = ts; }   /* when the bolt reaches cover: stop drawing it there */
    if (S.me && S.me.bsm) { const was = S.me.bsm.scrap; S.me.bsm.scrap = m.sc; S.me.bsm.xp = m.xp; if (modalKind === 'armory' && was !== m.sc && now - (BSM.armAt || 0) > 400) { BSM.armAt = now; liveRefresh(); } }
  }
  else if (m.t === 'bsmShot') {
    let kill = false, crt = false, blk = false;
    if (m.rp !== undefined) BSM.ramp = m.rp;
    for (const [id, dmg, crit, dead, blocked] of m.h) { const v = BSM.ents.get(id); if (!v) continue; const top = v.hb.position.y * v.base;
      if (blocked === 2) { if (performance.now() - (v.immAt || 0) > 500) { v.immAt = performance.now(); addFloat(BSM_ORIGIN.x + v.x, top + 0.4, BSM_ORIGIN.z + v.y, G.ENEMIES[v.k].boss ? '🛡️ SHIELDED' : 'IMMUNE', '#94a3b8'); } blk = true; continue; }
      addFloat(BSM_ORIGIN.x + v.x + (Math.random() - 0.5) * 0.6, top + 0.3 + Math.random() * 0.4, BSM_ORIGIN.z + v.y, blocked === 3 ? '🔥 ' + fmt(dmg) : blocked ? `🛡 ${fmt(dmg)}` : (crit ? 'CRIT ' : '') + fmt(dmg), blocked === 3 ? '#fb923c' : blocked ? '#94a3b8' : crit ? '#fde047' : '#fca5a5');
      v.hf = blocked ? 0.45 : crit ? 1 : 0.75;   /* T20: white hit flash (updateBsm) */
      if (dead) BSM.hsMs = Math.max(BSM.hsMs || 0, G.ENEMIES[v.k].boss ? 160 : v.el ? 90 : 50);   /* T20: hitstop length for this volley's kills */
      if (blocked === 3) { if (dead) { kill = true; bsmBurst(v.x, 0.6, v.y, G.ENEMIES[v.k].color, 20, 4); } continue; }
      if (crit) crt = true; if (blocked) { blk = true; bsmBurst(v.x, 1.2, v.y, '#e2e8f0', 6, 3); }
      if (dead) { kill = true; bsmBurst(v.x, 0.6, v.y, G.ENEMIES[v.k].color, v.el ? 40 : 20, 4); } }
    if (!m.dot) sfx(blk && !kill ? 'clank' : 'hitmark', { crit: crt }); if (kill) { BSM.shake = Math.min(1, BSM.shake + 0.08); sfx('kill'); sfx('break'); }
    if (kill && BSM.hsMs && now - (BSM.hsAt || 0) > 300) { BSM.hsAt = now; BSM.hs = now + BSM.hsMs; } BSM.hsMs = 0;   /* T20: a short freeze-frame on kills (at most ~3 a second) */
    { const ch = $('crosshair'); ch.classList.remove('hitm', 'killm'); void ch.offsetWidth; ch.classList.add(kill ? 'killm' : 'hitm'); }
    if (m.sc > 0) addFloat(camera.position.x, camera.position.y - 0.4, camera.position.z - 1.2, `+🔩 ${fmt(m.sc)}`, '#fbbf24');
  }
  else if (m.t === 'bsmDrop') {
    const D = G.BSM_DROPS[m.k];
    if (D) { bsmBanner(`${D.icon} ${D.name.toUpperCase()}`, D.desc + (m.sc > 0 ? ` · +🔩 ${fmt(m.sc)}` : ''), D.color); bsmBurst(m.x, 0.8, m.y, D.color, 34, 5.5); bsmFxRing(m.x, m.y, 1.8, D.color, 0.5); sfx('puGet', { kind: m.k }); if (m.k === 'nuke') BSM.shake = 1; }
  }
  else if (m.t === 'bsmPack') { const Gn = G.gunDef(m.id, S.me && S.me.bsm) || G.GUNS[m.id]; sfx('pack'); if (Gn) bsmBanner(`⚡ PACK-A-PUNCH TIER ${m.lv}`, `${Gn.icon} ${Gn.name} · +${m.lv * 45}% dmg, +${m.lv * 15}% fire rate`, '#f0abfc'); }
  else if (m.t === 'bsmChain') { BSM.chain = !!m.on; BSM.nextIn = m.nextIn || 0; updateBsmHud(); }
  else if (m.t === 'bsmOuch') { BSM.hurt = m.hz ? Math.max(BSM.hurt, 0.45) : 1; BSM.shake = Math.min(1, BSM.shake + (m.hz ? 0.08 : 0.5)); if (!m.hz || now - (BSM.hzSnd || 0) > 600) { BSM.hzSnd = now; sfx('land'); } }
  else if (m.t === 'bsmDodge') { addFloat(camera.position.x, camera.position.y, camera.position.z - 1.5, '✨ DODGED', '#a5f3fc'); }
  else if (m.t === 'bsmClear') { BSM.clear = true; BSM.replay = !!m.replay; BSM.back = m.back || BSM.back; BSM.nextIn = m.nextIn || 0; BSM.ring.visible = true; bsmTelClear(); bsmBanner(G.bsmBossFloor(m.d) ? 'BOSS DEFEATED' : 'FLOOR CLEAR', m.replay ? `Walk onto the green hatch and press F to go back to B${BSM.back}` : G.bsmBossFloor(m.d) ? `Next: ${G.bsmZone(m.d + 1).icon} ${G.bsmZone(m.d + 1).name}. Walk onto the green hatch and press F.` : m.nextIn ? 'Next round in 4s (or step onto the green hatch + F)' : 'Walk onto the green hatch and press F to go deeper', '#4ade80'); sfx('win'); }
  else if (m.t === 'bsmTel') bsmTelAdd(m);
  else if (m.t === 'bsmPool') bsmPoolAdd(m);
  else if (m.t === 'bsmFx') bsmFxMsg(m);
  else if (m.t === 'bsmPhase') { bsmBanner(m.down ? '🛡️ SHIELD DOWN' : `PHASE ${m.n + 1}`, m.text, m.down ? '#60a5fa' : '#f87171'); sfx(m.down ? 'break' : 'boss'); BSM.bossPh = m.n; }
  else if (m.t === 'bsmPull') { BSM.pull = { x: m.x, y: m.y, str: m.str, until: now + m.ms }; sfx('rumble'); }
  else if (m.t === 'bsmSlow') { if (now > (BSM.slowUntil || 0)) BSM.slowK = 0; BSM.slowK = Math.max(BSM.slowK || 0, m.k); BSM.slowUntil = Math.max(BSM.slowUntil || 0, now + m.ms); addFloat(camera.position.x, camera.position.y - 0.2, camera.position.z - 1.4, '🧊 Slowed', '#7dd3fc'); }
  else if (m.t === 'bsmTier') { const T = G.GUN_TIERS[m.tier - 1]; bsmBanner(`${T.icon} ${T.name.toUpperCase()} ${G.GUNS[m.id].name.toUpperCase()}`, `${G.fmt(T.n)} kills · ${G.tierPerks(m.tier).join(' · ')}${m.tier >= G.GUN_TIERS.length ? ' · Mastery: ' + G.GUN_MASTERY[m.id].desc : ''}`, T.color); sfx('achievement'); }
  else if (m.t === 'bsmDown') { bsmBanner('KNOCKED OUT', `You fell on B${m.depth}. Try the floor again!`, '#f87171'); sfx('stomp'); }
  else if (m.t === 'bsmPos') { BSM.x = m.x; BSM.y = m.y; }
  else if (m.t === 'bsmBoom') {
    if (m.n && BSM.nades) { const i = BSM.nades.findIndex((q) => q.id === m.n); if (i >= 0) { bsmRoot.remove(BSM.nades[i].g); BSM.nades.splice(i, 1); } bsmBurst(m.x, m.z || 0.6, m.y, '#fde68a', 30, 9); }
    bsmBurst(m.x, m.z || 0.6, m.y, m.c || '#f97316', m.sm ? 22 : 50, m.sm ? 5 : 7); bsmBurst(m.x, 0.4, m.y, '#3f3f46', m.sm ? 10 : 25, 4); boomLight.position.set(m.x, 1.2, m.y); BSM.boom = m.sm ? 0.6 : 1; sfx(m.sm ? 'break' : 'stomp');
    const d = Math.hypot(BSM.x - m.x, BSM.y - m.y); BSM.shake = Math.min(1, BSM.shake + Math.max(0, 1 - d / 9)); bsmMark(m.x, 0, m.y, 1); }
  else if (m.t === 'bsmGo') { bsmBanner('⚔️ FIGHT!', '', '#fca5a5'); }
  else if (m.t === 'bsmElite') { addFloat(camera.position.x, camera.position.y, camera.position.z - 1.5, '⭐ Elite down: x6 Scrap!', '#facc15'); sfx('lucky'); }
  else if (m.t === 'mineRush') { S.mineRush = performance.now() + m.ms; sfx('lucky'); }
  else if (m.t === 'bsmKey') { addFloat(camera.position.x, camera.position.y, camera.position.z - 1.5, '🔩 Scrap Crate key!', '#fb923c'); sfx('lucky'); }
}
// Boom Tube grenades: flown here with the same physics as the server; the server's bsmBoom (with n = id) sets them off
const NADE_GEO = new THREE.SphereGeometry(0.11, 16, 12), NADE_MAT = gunMat('#3f3f46', { metal: 0.6, rough: 0.4 }), NADE_GLOW = glow('#fb923c', 3);
function bsmLaunchNade(id, yaw, pitch, Gn) {
  const N = Gn.nade, hs = N.speed * Math.cos(pitch), g = new THREE.Group(); g.add(new THREE.Mesh(NADE_GEO, NADE_MAT)); const band = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 20), NADE_GLOW); g.add(band);
  bsmRoot.add(g); BSM.nades = BSM.nades || []; BSM.nades.push({ id, g, x: BSM.x, y: BSM.y, z: G.BSM_EYE + (BSM.z || 0) - 0.15, vx: -Math.sin(yaw) * hs, vy: -Math.cos(yaw) * hs, vz: N.speed * Math.sin(pitch) + N.speed * N.lift, ttl: N.fuse + 0.6, spin: Math.random() * 6 });
  BSM.shake = Math.max(BSM.shake || 0, 0.25);
}
function bsmNadeFrame(dt) {
  const N = G.GUNS.rifle.nade; if (!BSM.nades) return;
  for (let i = BSM.nades.length - 1; i >= 0; i--) { const n = BSM.nades[i]; n.ttl -= dt;
    if (!n.stop) { n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt; n.vz -= N.grav * dt; if (n.z <= N.r || G.bsmInObs(n.x, n.y, BSM.obs, n.z) || n.x < 0.2 || n.y < 0.2 || n.x > BW - 0.2 || n.y > BD - 0.2) n.stop = true; }
    n.spin += dt * 14; n.g.position.set(n.x, Math.max(N.r, n.z), n.y); n.g.rotation.set(n.spin, n.spin * 0.6, 0);
    if (!n.stop && Math.random() < 0.8) BSM.parts.push({ x: n.x, y: n.z, z: n.y, vx: (Math.random() - 0.5) * 0.4, vy: 0.3, vz: (Math.random() - 0.5) * 0.4, t: 0, c: new THREE.Color(Math.random() < 0.5 ? '#fb923c' : '#52525b') });
    if (n.ttl <= 0) { bsmRoot.remove(n.g); BSM.nades.splice(i, 1); } }
}
function bsmFire(now) {
  const b = S.me && S.me.bsm; if (!b) return; const id = b.gun, D = G.gunDef(id, b); if (!D || !bsmHaveGun(b, id)) return; const g = bsmGunState(b, id), L = G.gunLv(g);
  const papLv = (b.pap && b.pap[id]) || 0, pap = G.bsmPapBonus(papLv), od = BSM.pu && BSM.pu.overdrive > 0 ? 1.5 : 1;
  let spin = 0; if (D.rateMax) { const gap = (now - BSM.lastShot) / 1000; spin = BSM.spinGun === id ? Math.max(0, (BSM.spin || 0) - Math.max(0, gap - 0.35) * 1.4) : 0; }
  if (now - BSM.lastShot < 1000 / (G.gunRate(id, g, spin) * D.rateK * pap.rate * od)) return;
  if (D.rateMax) { BSM.spin = Math.min(1, spin + G.gunSpinUp(id, g) * D.spinK * Math.min(0.35, (now - BSM.lastShot) / 1000)); BSM.spinGun = id; }
  const beamy = id === 'flamer' || id === 'voidray' || id === 'frost';
  const punch = GUN_PUNCH[id] || 1, adsK = 1 - 0.45 * BSM.ads;
  BSM.lastShot = now; BSM.recoil = punch; BSM.flash = beamy ? 0.55 : 1; BSM.reloadT = 0;
  // Snappy spring-damper recoil impulse (backward Z kick, muzzle pitch flip, subtle roll snap)
  BSM.recVZ += punch * 1.45 * adsK; BSM.recVP += punch * 4.4 * adsK; BSM.recVR += (Math.random() < 0.5 ? 1 : -1) * punch * 1.5 * adsK;
  if (id === 'shotgun' || id === 'rail') BSM.pumpT = 1;
  sfx('gun', { kind: id, spin: BSM.spin || 0 }); if (fpGun.userData.drum) fpGun.userData.drumT = (fpGun.userData.drumT || 0) + Math.PI / 3;
  const yaw = S.cam.yaw, pitch = S.cam.look, dirs = [], spread = G.gunSpread(id, g) * D.spreadK * (1 - 0.65 * BSM.ads);
  for (let k = 0; k < D.pellets; k++) dirs.push(k === 0 && D.pellets === 1 ? [yaw, pitch] : [yaw + (Math.random() - 0.5) * 2 * spread, pitch + (Math.random() - 0.5) * 2 * spread]);
  // recoil: the view really kicks up (and a little sideways), then settles back by itself
  { const kick = (GUN_KICK[id] || 0.02) * adsK; S.cam.look = Math.min(1.45, S.cam.look + kick); S.cam.yaw += (Math.random() - 0.5) * kick * (id === 'smg' || id === 'minigun' ? 0.25 : 0.55); BSM.rec += kick; }
  muzzle.userData.front.rotation.z = Math.random() * 6.28; muzzle.userData.front.scale.setScalar(D.pellets > 1 && id !== 'flamer' ? 1.45 : id === 'smg' || id === 'minigun' || beamy ? 0.78 : 1.05);
  vmSync(); fpGun.updateWorldMatrix(false, true);   /* the gun lives under vmCam: put it where the camera is now before reading the muzzle / ejection port */
  if (id === 'pistol' || id === 'smg' || id === 'shotgun' || id === 'minigun' || id === 'rail') { const ex = new THREE.Vector3(0.04, 0.045, -0.07); fpGun.localToWorld(ex); ex.sub(BSM_ORIGIN); const cy = Math.cos(S.cam.yaw), sy = Math.sin(S.cam.yaw);
    BSM.parts.push({ x: ex.x, y: ex.y, z: ex.z, vx: cy * (1.8 + Math.random()) - sy * 0.25, vy: 2.1 + Math.random() * 0.8, vz: -sy * (1.8 + Math.random()) - cy * 0.25, t: -0.5, cs: 1, c: new THREE.Color(id === 'shotgun' ? '#dc2626' : '#d4a537') }); }   /* T20: casings bounce (cs) and lie on the floor a moment */
  if (!beamy && Math.random() < 0.75) { const sm = new THREE.Vector3(); muzzle.getWorldPosition(sm); sm.sub(BSM_ORIGIN);
    BSM.parts.push({ x: sm.x, y: sm.y, z: sm.z, vx: (Math.random() - 0.5) * 0.5, vy: 0.9 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.5, t: 0.28, c: new THREE.Color('#9ca3af') }); }
  const nid = D.nade ? (BSM.nadeId = ((BSM.nadeId || 0) + 1) % 1e6) + 1 : undefined;
  send({ t: 'shoot', yaw: +yaw.toFixed(4), pitch: +pitch.toFixed(4), x: +BSM.x.toFixed(3), y: +BSM.y.toFixed(3), d: dirs.map(([a, p]) => [+a.toFixed(4), +p.toFixed(4)]), nid });
  if (D.nade) { bsmLaunchNade(nid, yaw, pitch, D); return; }   /* the Thumper fires a grenade, not a ray */
  if (D.rockets || D.saw) { BSM.shake = Math.max(BSM.shake || 0, 0.3); return; }   /* rockets and blades: the server flies them, they come back in 'bt' */
  // tracers from the muzzle to exactly where each pellet lands (the same ray test the server uses, on what you see)
  const mw = new THREE.Vector3(); muzzle.getWorldPosition(mw); const p0 = mw.sub(BSM_ORIGIN), seen = [...BSM.ents.values()].filter((v) => !(v.fl & 96)).map((v) => ({ x: v.x, y: v.y, k: v.k, v }));
  const chainN = D.chain ? D.chain.n + D.chainAdd + (id === 'plasma' ? Math.floor(L.c / 4) : 0) : 0, beamW = id === 'voidray' ? 0.03 + Math.min(0.09, (BSM.ramp || 0) * 0.006) : id === 'frost' ? 0.045 : D.rail ? 0.065 : 0.022;
  let hitAny = false;
  for (const [a, pt] of dirs) {
    const eye = G.BSM_EYE + (BSM.z || 0) - (BSM.crouch || 0), ray = G.bsmRay(BSM.x, BSM.y, a, pt, seen, D.range, eye, D.rail ? null : BSM.obs, BW, BD), first = ray.hits[0], tt = D.rail ? ray.end : first ? first[0] : ray.end;
    const p1 = new THREE.Vector3(BSM.x + ray.dx * tt, eye + ray.tp * tt, BSM.y + ray.dy * tt);
    if (id === 'flamer') { bsmFlame(p0, p1, D.color); if (first) { hitAny = true; first[1].v.pop = 1; } continue; }   /* 🔥 no tracer: fire */
    if (D.rail) {   /* Rail Lance: one beam through walls and everything in line, sparks along it, a jolt */
      for (const [ht, he] of ray.hits) { hitAny = true; he.v.pop = 1; bsmBurst(BSM.x + ray.dx * ht, eye + ray.tp * ht, BSM.y + ray.dy * ht, D.slow ? '#bae6fd' : G.ENEMIES[he.k].color, 9, 3.2); }
      for (let q = 1; q <= 14; q++) { const qt = (tt * q) / 15; bsmBurst(BSM.x + ray.dx * qt, eye + ray.tp * qt, BSM.y + ray.dy * qt, q % 2 ? D.color : '#ffffff', 2, 1.2); }
      BSM.shake = Math.max(BSM.shake || 0, 0.55);
    } else if (first) { hitAny = true; first[1].v.pop = 1; bsmBurst(p1.x, p1.y, p1.z, id === 'frost' ? '#e0f2fe' : G.ENEMIES[first[1].k].color, 5, 2.5);
      if (D.splash) bsmBurst(p1.x, p1.y, p1.z, '#fbbf24', 8, 4);
      if (chainN) {   /* lightning: zig-zag arcs to each enemy the bolt jumps to */
        const done = new Set([first[1]]); let from = first[1], fp = p1.clone();
        for (let j = 0; j < chainN; j++) {
          let nx = null, nd = D.chain.r; for (const o of seen) { if (done.has(o)) continue; const dd = Math.hypot(o.x - from.x, o.y - from.y); if (dd < nd) { nd = dd; nx = o; } }
          if (!nx) break; done.add(nx); nx.v.pop = 1; const E2 = G.ENEMIES[nx.k], tp = new THREE.Vector3(nx.x, (E2.h[0] + E2.h[1]) / 2, nx.y);
          let a0 = fp; for (let q = 1; q <= 3; q++) { const a1 = q === 3 ? tp : fp.clone().lerp(tp, q / 3).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5)); bsmArc(a0, a1, D.color); a0 = a1; }
          bsmBurst(tp.x, tp.y, tp.z, '#a5f3fc', 6, 2.6); from = nx; fp = tp;
        }
      } } else { bsmBurst(p1.x, Math.max(0.05, p1.y), p1.z, id === 'frost' ? '#e0f2fe' : '#fde68a', 5, 2.2); if (tt < D.range - 0.01 && !beamy) bsmMark(p1.x, p1.y, p1.z, ray.n); }
    if (id === 'frost' && Math.random() < 0.7) { const q = Math.random(); BSM.parts.push({ x: p0.x + (p1.x - p0.x) * q, y: p0.y + (p1.y - p0.y) * q, z: p0.z + (p1.z - p0.z) * q, vx: 0, vy: 0.3, vz: 0, t: 0.3, c: new THREE.Color('#e0f2fe') }); }
    const tr = BSM.tracers.find((x) => !x.visible); if (!tr) continue;
    const mid = p0.clone().add(p1).multiplyScalar(0.5), len = p0.distanceTo(p1);
    tr.position.copy(mid); tr.lookAt(p1.clone().add(BSM_ORIGIN)); tr.scale.set(beamW, beamW, len); tr.material.color.set(papLv ? '#f0abfc' : D.color); tr.material.opacity = 0.95; tr.visible = true; tr.userData.t = D.rail ? 0.32 : beamy ? 0.11 : 0.07;
    if (D.rail || id === 'voidray') { const core = BSM.tracers.find((x) => !x.visible); if (core) { core.position.copy(mid); core.lookAt(p1.clone().add(BSM_ORIGIN)); core.scale.set(beamW * 0.4, beamW * 0.4, len); core.material.color.set('#ffffff'); core.material.opacity = 1; core.visible = true; core.userData.t = D.rail ? 0.22 : 0.1; } }
  }
  if (hitAny) { const ch = $('crosshair'); ch.classList.remove('hitm'); void ch.offsetWidth; ch.classList.add('hitm'); }
}
/* one short bright line between two points (Basement space), from the tracer pool */
function bsmArc(a, c, color) {
  const tr = BSM.tracers.find((x) => !x.visible); if (!tr) return; const len = a.distanceTo(c); if (len < 0.01) return;
  tr.position.copy(a).add(c).multiplyScalar(0.5); tr.lookAt(c.clone().add(BSM_ORIGIN)); tr.scale.set(0.03, 0.03, len); tr.material.color.set(color); tr.material.opacity = 1; tr.visible = true; tr.userData.t = 0.12;
}
const GUN_KICK = { pistol: 0.06, smg: 0.004, shotgun: 0.065, rifle: 0.075, plasma: 0.014, rail: 0.09, minigun: 0.003, flamer: 0.002, frost: 0.004, swarm: 0.05, saw: 0.04, voidray: 0.002 };   /* camera climb per shot */
const GUN_PUNCH = { pistol: 1.4, smg: 0.25, shotgun: 1.3, rifle: 1.7, plasma: 0.7, rail: 1.9, minigun: 0.2, flamer: 0.12, frost: 0.25, swarm: 1.2, saw: 1.0, voidray: 0.12 };   /* per-shot visual jolt (gun, camera, crosshair); fast guns jolt less so they stay readable */
// Auto-fire: shoot / mine without holding the button (T, or a click in Trackpad mode). Stops when you leave, open a menu or unlock the mouse.
function setAutoFire(on) { S.tpHold = !!on; const ch = $('crosshair'); if (ch) ch.classList.toggle('auto', S.tpHold); }
const holdFire = () => (S.mouse.down === 0 || S.tpHold) && !modalKind;
// Movement tech: jump + double jump (Space), slide (C while moving), slide-jump keeps the slide's speed, momentum in the air
function bsmJump() {
  if (modalKind || document.activeElement === chatInput) return;
  if (!BSM.air) { BSM.vz = G.BSM.jumpV; BSM.air = true; BSM.jumps = 1; if (BSM.slide) { BSM.slide = null; BSM.hop = true; } sfx('jump'); }
  else if (BSM.jumps < G.bsmJumps(S.me && S.me.bsm)) { BSM.vz = G.BSM.jumpV * 0.85; BSM.jumps++; BSM.spin = 1; sfx('jump'); }
}
function bsmSlide() {
  const now = performance.now(), V = S.vel || { x: 0, y: 0 }, sp = Math.hypot(V.x, V.y);
  if (BSM.air || modalKind || sp < 2 || now - (BSM.slideAt || 0) < G.BSM.slideCd) return;
  const k = (G.bsmSpeed(S.me && S.me.bsm) * G.BSM.slideMult) / sp; BSM.slideAt = now; BSM.slide = { until: now + G.BSM.slideMs, vx: V.x * k, vy: V.y * k }; sfx('land');
}
// the top of the low cover you're standing on (or the floor)
function bsmGround(x, y, z) { let h = 0; for (const o of BSM.obs) if (z >= o[4] - 0.08 && o[4] > h && x > o[0] - 0.15 && x < o[2] + 0.15 && y > o[1] - 0.15 && y < o[3] + 0.15) h = o[4]; return h; }
const BSM_FLASH_C = new THREE.Color('#ffffff');
function updateBsm(dt, now, t) {
  const me = S.me, b = me && me.bsm; if (!b) return;   /* no camKeys here: Q / E switch guns in the Basement */
  if (BSM.gunId !== b.gun || BSM.gunKey !== bsmGunKey()) buildGun(b.gun);
  // movement (flat floor, same feel as the world: dodge roll on R)
  const V = S.vel || (S.vel = { x: 0, y: 0 }); let tvx = 0, tvy = 0;
  if (!modalKind && document.activeElement !== chatInput) {
    let [f, r] = moveFR();
    if (f || r) { const yaw = S.cam.yaw; let vx = -Math.sin(yaw) * f + Math.cos(yaw) * r, vz = -Math.cos(yaw) * f - Math.sin(yaw) * r; const l = Math.hypot(vx, vz); const sp = G.bsmSpeed(b) * (BSM.pu && BSM.pu.overdrive > 0 ? 1.25 : 1) * (S.keys.shift && !BSM.ads ? 1.3 : 1) * (1 - 0.3 * BSM.ads) * moveK() * bsmSlowF(now); tvx = (vx / l) * sp; tvy = (vz / l) * sp; }
  }
  if (BSM.slide && now >= BSM.slide.until) BSM.slide = null;
  if (BSM.slide) { const f = (BSM.slide.until - now) / G.BSM.slideMs; V.x = BSM.slide.vx * (0.55 + 0.45 * f); V.y = BSM.slide.vy * (0.55 + 0.45 * f); }
  else { const onIce = !BSM.air && bsmHazHere() === 'ice', acc = Math.min(1, dt * (BSM.air ? (BSM.hop ? 1.2 : 4) : onIce ? 2.2 : 18)); const keep = BSM.air && Math.hypot(V.x, V.y) > Math.hypot(tvx, tvy); if (!keep || tvx || tvy) { V.x += (tvx - V.x) * acc; V.y += (tvy - V.y) * acc; } }
  BSM.z = BSM.z || 0; const ground = bsmGround(BSM.x, BSM.y, BSM.z);
  if (!BSM.air && BSM.z > ground + 0.01) { BSM.air = true; BSM.vz = 0; BSM.jumps = 1; }   /* walked off a crate */
  if (BSM.air) { BSM.vz -= G.BSM.gravity * dt; BSM.z += BSM.vz * dt; if (BSM.z <= ground) { const hard = -BSM.vz; BSM.z = ground; BSM.vz = 0; BSM.air = false; BSM.jumps = 0; BSM.hop = false; BSM.land = Math.min(1, hard / 10); if (hard > 4) sfx('land'); } }
  BSM.land = Math.max(0, (BSM.land || 0) - dt * 4); BSM.spin = Math.max(0, (BSM.spin || 0) - dt * 3);
  BSM.crouch = (BSM.crouch || 0) + ((BSM.slide ? 0.65 : 0) - (BSM.crouch || 0)) * Math.min(1, dt * 14);
  if (S.dash) { if (now < S.dash.until) { V.x = S.dash.vx; V.y = S.dash.vy; } else { S.dash = null; V.x *= 0.3; V.y *= 0.3; } }
  if (BSM.pull && now < BSM.pull.until) { const dx = BSM.pull.x - BSM.x, dy = BSM.pull.y - BSM.y, d = Math.hypot(dx, dy) || 1; if (d > 1) { BSM.x += (dx / d) * BSM.pull.str * dt; BSM.y += (dy / d) * BSM.pull.str * dt; } if (Math.random() < 0.5) BSM.parts.push({ x: BSM.x + (Math.random() - 0.5) * 3, y: 0.3 + Math.random(), z: BSM.y + (Math.random() - 0.5) * 3, vx: dx / d * 3, vy: 0.5, vz: dy / d * 3, t: 0.3, c: new THREE.Color('#a855f7') }); }
  const pr = G.BSM.playerR; BSM.x = Math.max(pr, Math.min(BW - pr, BSM.x + V.x * dt)); BSM.y = Math.max(pr, Math.min(BD - pr, BSM.y + V.y * dt));
  [BSM.x, BSM.y] = G.bsmPush(BSM.x, BSM.y, pr, BSM.obs, BSM.z + 0.05);
  if (now - lastSend > 66 && (BSM.x !== lastSX || BSM.y !== lastSY || BSM.air || BSM.z !== BSM.lastSZ)) { lastSend = now; lastSX = BSM.x; lastSY = BSM.y; BSM.lastSZ = BSM.z; send({ t: 'bsmMove', x: +BSM.x.toFixed(3), y: +BSM.y.toFixed(3), z: +BSM.z.toFixed(2) }); }
  const spd = Math.hypot(V.x, V.y); if (!BSM.air && !BSM.slide) BSM.walk = (BSM.walk || 0) + spd * dt * 1.6;
  // camera
  BSM.ads += ((S.mouse.ads && !modalKind && !BSM.slide ? 1 : 0) - BSM.ads) * Math.min(1, dt * 12); if (BSM.ads < 0.002) BSM.ads = 0;
  { const zoom = b.gun === 'rifle' ? 0.55 : 0.7, want = (76 + Math.min(10, Math.max(0, spd - G.BSM.speed) * 2.2)) * (1 - (1 - zoom) * BSM.ads); BSM.fov = (BSM.fov || 76) + (want - (BSM.fov || 76)) * Math.min(1, dt * 12); setFov(Math.round(BSM.fov * 4) / 4); }
  BSM.shake = Math.max(0, BSM.shake - dt * 3);
  if (BSM.rec > 0) { const r = Math.min(BSM.rec, dt * (0.25 + BSM.rec * 6)); if (now - BSM.lastShot > 70) { S.cam.look -= r; BSM.rec -= r; } }   /* recoil settles back once you stop firing */
  BSM.boom = Math.max(0, BSM.boom - dt * 4); boomLight.intensity = BSM.boom * 60;
  camera.position.set(BSM_ORIGIN.x + BSM.x, G.BSM_EYE + BSM.z - BSM.crouch - BSM.land * 0.12 + (BSM.air ? 0 : Math.abs(Math.sin(BSM.walk)) * 0.05 * Math.min(1, spd / 4)), BSM_ORIGIN.z + BSM.y);
  camera.rotation.set(S.cam.look + BSM.recoil * 0.02 + (Math.random() - 0.5) * BSM.shake * graphics.shake * 0.03 - BSM.land * 0.04, S.cam.yaw + (Math.random() - 0.5) * BSM.shake * graphics.shake * 0.03, (BSM.slide ? 0.06 : 0) + Math.sin(BSM.spin * Math.PI) * 0.05, 'YXZ');
  if (BSM.camOv) { const o = BSM.camOv; camera.position.set(BSM_ORIGIN.x + o[0], o[1], BSM_ORIGIN.z + o[2]); camera.rotation.set(o[3], o[4], 0, 'YXZ'); }
  lantern.position.copy(camera.position); lantern.position.y += 0.9; if (myView) myView.g.visible = false;   /* above your head: it lights the room without blowing out the gun in your hands */
  sun.position.set(BSM_ORIGIN.x + BW / 2 + 8, 30, BSM_ORIGIN.z + BD / 2 + 8); sun.target.position.set(BSM_ORIGIN.x + BW / 2, 0, BSM_ORIGIN.z + BD / 2);
  { const ch = $('crosshair'), hide = !!modalKind; if (ch.classList.contains('hidden') !== hide) ch.classList.toggle('hidden', hide); }
  // shooting
  if (holdFire()) bsmFire(now);
  bsmNadeFrame(dt); bsmTelFrame(dt, now, t); bsmPjFrame(dt, now, t);
  if (HAZ_MATS.lava) { HAZ_MATS.lava.emissiveIntensity = 1.4 + Math.sin(t * 2.2) * 0.4; HAZ_MATS.void.emissiveIntensity = 0.8 + Math.sin(t * 1.4) * 0.3; HAZ_MATS.acid.emissiveIntensity = 0.8 + Math.sin(t * 3) * 0.2; }
  { const Gn2 = G.gunDef(b.gun, b), hb = $('bbHeat'), now2 = performance.now(), sp = Gn2 && Gn2.rateMax && BSM.spinGun === b.gun ? Math.max(0, (BSM.spin || 0) - Math.max(0, (now2 - BSM.lastShot) / 1000 - 0.35) * 1.4) : 0;
    if (hb) { hb.classList.toggle('hidden', !(Gn2 && Gn2.rateMax)); hb.firstChild.style.width = Math.min(100, sp * 100) + '%'; hb.classList.toggle('ov', sp >= 0.99); }
    if (fpGun.userData.spin) fpGun.userData.spin.rotation.z += dt * (2 + sp * 38);
    if (fpGun.userData.drum) { const d = fpGun.userData.drum, tgt = fpGun.userData.drumT || 0; d.rotation.z += (tgt - d.rotation.z) * Math.min(1, dt * 14); } }
  BSM.recoil = Math.max(0, BSM.recoil - dt * 10); BSM.flash = Math.max(0, BSM.flash - dt * 24);
  BSM.reloadT = Math.max(0, (BSM.reloadT || 0) - dt * 1.15); BSM.pumpT = Math.max(0, (BSM.pumpT || 0) - dt * 2.1);
  { // Spring-damper recoil physics + tactical sprint cant + Spawn Ops reload tilt
    const dtc = Math.min(0.033, dt);
    BSM.recVZ += (-290 * BSM.recZ - 26 * BSM.recVZ) * dtc; BSM.recZ = Math.max(-0.015, Math.min(0.12, BSM.recZ + BSM.recVZ * dtc));
    BSM.recVP += (-250 * BSM.recP - 22 * BSM.recVP) * dtc; BSM.recP = Math.max(-0.06, Math.min(0.42, BSM.recP + BSM.recVP * dtc));
    BSM.recVR += (-230 * BSM.recR - 20 * BSM.recVR) * dtc; BSM.recR = Math.max(-0.20, Math.min(0.20, BSM.recR + BSM.recVR * dtc));
    const a = BSM.ads, moving = spd > 1.2 && !BSM.air && !BSM.slide;
    const wantSprint = S.keys.shift && moving && a < 0.15 && !holdFire() && BSM.reloadT <= 0 ? 1 : 0;
    BSM.sprint += (wantSprint - BSM.sprint) * Math.min(1, dt * 10);
    const spK = BSM.sprint, rT = BSM.reloadT, rEnv = rT > 0 ? Math.sin(rT * Math.PI) : 0;
    const bobA = Math.min(1, spd / 4.5) * (1 - 0.85 * a), sw = Math.sin(BSM.walk) * (0.012 + spK * 0.010) * bobA, swY = Math.cos(BSM.walk * 2) * (0.006 + spK * 0.006) * bobA;
    BSM.sx += (Math.max(-0.055, Math.min(0.055, -BSM.swX * 0.00055)) - BSM.sx) * Math.min(1, dt * 11); BSM.sy += (Math.max(-0.055, Math.min(0.055, BSM.swY * 0.00055)) - BSM.sy) * Math.min(1, dt * 11); BSM.swX = 0; BSM.swY = 0;
    BSM.swap = Math.max(0, BSM.swap - dt * 4.2);
    const sightY = (fpGun.userData.sightY || 0.072) * fpGun.scale.y;
    const hipX = 0.145 - spK * 0.045 - rEnv * 0.03, hipY = -0.132 - spK * 0.025 + rEnv * 0.025, hipZ = -0.255 + spK * 0.02;
    fpGun.position.set(
      (hipX + sw + BSM.sx * 0.55) * (1 - a) + BSM.sx * 0.08 * a,
      hipY * (1 - a) + (-sightY) * a + swY + Math.sin(t * 2.1) * 0.0025 * (1 - a) - BSM.sy * 0.32 - BSM.swap * 0.22 - (BSM.slide ? 0.035 : 0) - (BSM.land || 0) * 0.035,
      hipZ * (1 - a) + (-0.275) * a + BSM.recZ * (1 - 0.3 * a)
    );
    fpGun.rotation.set(
      BSM.recP * (1 - 0.45 * a) + BSM.sy * 1.55 - BSM.swap * 0.65 - spK * 0.16 + rEnv * 0.24,
      (0.045 + spK * 0.38 + rEnv * 0.28) * (1 - a) + BSM.sx * 1.4,
      BSM.recR + (BSM.slide ? 0.26 : 0) + spK * 0.22 + rEnv * 0.62 + BSM.sx * -2.1
    );
    // Live GLB mechanical joints: slide blowback, shotgun pump, magazine drop/seat, left gloved hand
    const sl = fpGun.userData.slide;
    if (sl) {
      const baseZ = fpGun.userData.glb ? (fpGun.userData.slideBaseZ || 0) : (fpGun.userData.shift || 0);
      const pumpPull = (b.gun === 'shotgun' || b.gun === 'rail') && BSM.pumpT > 0.15 && BSM.pumpT < 0.85 ? Math.sin(((BSM.pumpT - 0.15) / 0.7) * Math.PI) * 0.065 : 0;
      const rackPull = rT > 0.05 && rT < 0.28 ? Math.sin(((rT - 0.05) / 0.23) * Math.PI) * 0.042 : 0;
      const blow = Math.min(1, BSM.recoil * 1.35) * (b.gun === 'pistol' ? 0.042 : b.gun === 'shotgun' ? 0.025 : 0.032);
      sl.position.z = baseZ + Math.max(blow, pumpPull, rackPull);
    }
    const mg = fpGun.userData.mag, lh = fpGun.userData.lhand, lhb = fpGun.userData.lhandBase;
    if (mg) {
      const magDrop = rT > 0.32 && rT < 0.88 ? Math.sin(((rT - 0.32) / 0.56) * Math.PI) * 0.13 : 0;
      mg.position.y = (fpGun.userData.magBaseY || 0) - magDrop;
    }
    if (lh && lhb) {
      const pumpZ = (b.gun === 'shotgun' && BSM.pumpT > 0.15 && BSM.pumpT < 0.85) ? Math.sin(((BSM.pumpT - 0.15) / 0.7) * Math.PI) * 0.065 : 0;
      const magDrop = rT > 0.30 && rT < 0.88 ? Math.sin(((rT - 0.30) / 0.58) * Math.PI) * 0.11 : 0;
      lh.position.set(lhb.x, lhb.y - magDrop, lhb.z + pumpZ);
    }
    const gl = fpGun.userData.glow; if (gl) gl.emissiveIntensity = 1.8 + ((b.pap && b.pap[b.gun]) || 0) * 1.4 + BSM.flash * 5.5 + Math.sin(t * 4) * 0.35;
    if (fpGun.userData.core) fpGun.userData.core.scale.setScalar(1 + BSM.flash * 0.35 + Math.sin(t * 9) * 0.05);
    fpGun.visible = !modalKind; }
  muzzle.visible = BSM.flash > 0.32; muzzle.scale.setScalar(0.5 + BSM.flash * 0.85); muzzleLight.intensity = BSM.flash * 42;
  for (const d of BSM.decals) if (d.visible) { d.userData.t -= dt; d.material.opacity = Math.min(0.85, d.userData.t / 2); if (d.userData.t <= 0) d.visible = false; }
  { const ch = $('crosshair'), V2 = S.vel || { x: 0, y: 0 }, Gn = G.gunDef(b.gun, b), gap = 5 + (Gn ? G.gunSpread(b.gun, bsmGunState(b, b.gun)) * Gn.spreadK : 0) * 260 * (1 - 0.6 * BSM.ads) + BSM.recoil * 9 + Math.min(8, Math.hypot(V2.x, V2.y) * 1.2) + (BSM.air ? 6 : 0);
    ch.style.setProperty('--gap', gap.toFixed(1) + 'px'); ch.classList.toggle('ads', BSM.ads > 0.6); }
  if (BSM.shell) {
    if (BSM.shell.papOrb) { BSM.shell.papOrb.rotation.y = -t * 2.2; BSM.shell.papOrb.position.y = 1.46 + Math.sin(t * 3.5 + 1) * 0.1; }
  }
  for (const d of BSM.drops.values()) {
    d.orb.rotation.y = t * 2.6; d.orb.position.y = 0.72 + Math.sin(t * 4 + d.x) * 0.12;
    d.ring.rotation.z = t * 3; d.g.visible = !d.blink || Math.sin(t * 18) > -0.2;
  }
  // Deployable Auto-Turret 3D mesh
  if (BSM.turretPos) {
    const tu = bsmEnsureTurret(), [tx, ty, tier] = BSM.turretPos;
    if (!tu.g.visible) { tu.g.position.set(tx, 0, ty); tu.g.visible = true; }
    else { tu.g.position.x += (tx - tu.g.position.x) * Math.min(1, dt * 10); tu.g.position.z += (ty - tu.g.position.z) * Math.min(1, dt * 10); }
    if (tu.tier !== tier) { tu.tier = tier; const col = TURRET_TIER_COLS[Math.max(0, Math.min(TURRET_TIER_COLS.length - 1, (tier || 1) - 1))]; tu.ringMat.color.set(col); tu.ringMat.emissive.set(col); }
    const wantAim = BSM.turretFlash > 0.05 ? BSM.turretAim : (BSM.turretAim + Math.sin(t * 1.4) * 0.35);
    let da = wantAim - tu.head.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); tu.head.rotation.y += da * Math.min(1, dt * 12);
    BSM.turretFlash = Math.max(0, (BSM.turretFlash || 0) - dt * 6);
    tu.muz.material.opacity = BSM.turretFlash * 0.9; tu.muz.scale.setScalar(0.6 + BSM.turretFlash * 0.9);
  } else if (BSM.turret) BSM.turret.g.visible = false;
  // enemies (models and their own animation: public/bsm-models.js)
  for (const v of BSM.ents.values()) {
    const ox = v.x, oy = v.y; let air = 0;
    if (v.leap && now >= v.leap.t0) { const f = Math.min(1, (now - v.leap.t0) / Math.max(1, v.leap.t1 - v.leap.t0)); v.x = v.leap.fx + (v.leap.tx - v.leap.fx) * f; v.y = v.leap.fy + (v.leap.ty - v.leap.fy) * f; air = Math.sin(f * Math.PI) * v.leap.h; if (f >= 1) { v.leap = null; v.tx = v.x; v.ty = v.y; } }
    else if (!v.leap) { const k = Math.min(1, dt * 12); v.x += (v.tx - v.x) * k; v.y += (v.ty - v.y) * k; }
    v.g.position.set(v.x, air, v.y);
    const dx = BSM.x - v.x, dy = BSM.y - v.y; let want = v.fa !== undefined ? v.fa : Math.atan2(dx, dy), dr = want - v.g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); v.g.rotation.y += dr * Math.min(1, dt * 10);
    const fl = v.fl || 0, st = { mv: Math.hypot(v.x - ox, v.y - oy) / Math.max(dt, 1e-3) > 0.35 || !!v.leap, busy: !!(fl & 512), under: !!(fl & 32), faded: !!(fl & 64), dash: !!(fl & 256), fuse: !!(fl & 2), air };
    if (v.A.tick) v.A.tick(dt, t, st);
    v.g.visible = !st.under; if (st.under && Math.random() < 0.35) BSM.parts.push({ x: v.x + (Math.random() - 0.5) * 0.8, y: 0.1, z: v.y + (Math.random() - 0.5) * 0.8, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 2, vz: (Math.random() - 0.5) * 2, t: 0.3, c: new THREE.Color('#78716c') });
    if (v.A.fadeMats && v.A.fadeMats.length) { const want2 = st.faded ? 0.15 : 1; if (Math.abs(v.fade - want2) > 0.01) { v.fade += (want2 - v.fade) * Math.min(1, dt * 8); v.A.setFade(v.fade); } }
    if ((fl & 8) && Math.random() < 0.5) BSM.parts.push({ x: v.x + (Math.random() - 0.5) * 0.6, y: 0.4 + Math.random() * Math.max(0.2, v.hb.position.y - 0.4), z: v.y + (Math.random() - 0.5) * 0.6, vx: 0, vy: 2, vz: 0, t: 0.35, c: new THREE.Color(Math.random() < 0.5 ? '#f97316' : '#fde047') });   /* burning */
    if ((fl & 16) && Math.random() < 0.25) BSM.parts.push({ x: v.x + (Math.random() - 0.5) * 0.8, y: 0.2 + Math.random() * v.hb.position.y * 0.8, z: v.y + (Math.random() - 0.5) * 0.8, vx: 0, vy: 0.6, vz: 0, t: 0.4, c: new THREE.Color('#bae6fd') });   /* frozen */
    if (st.dash && Math.random() < 0.8) BSM.parts.push({ x: v.x, y: 0.3, z: v.y, vx: Math.random() - 0.5, vy: 1, vz: Math.random() - 0.5, t: 0.45, c: new THREE.Color('#a8a29e') });
    if (v.bubble && v.bubble.visible) { v.bubble.material.opacity = 0.14 + Math.sin(t * 4) * 0.06; v.bubble.rotation.y = t * 0.5; }
    if (v.A.halo) { v.A.halo.rotation.z = t * 2; v.A.halo.material.emissiveIntensity = 3 + Math.sin(t * 6) * 1.5; }
    if (v.fuse) v.pop = Math.max(v.pop, 0.5 + Math.sin(t * 30) * 0.5);
    v.pop = Math.max(0, v.pop - dt * 8); v.g.scale.setScalar(v.base * (1 + v.pop * 0.08));
    if (v.hf > 0 || v.hfOn) {   /* T20 hit flash: this enemy's lit materials go white for a moment (own copies, made on the first hit) */
      if (!v.fm) { v.fm = []; const own = new Set(v.A.fadeMats || []); v.g.traverse((o) => { if (!o.isMesh || o === v.fill || !o.material || Array.isArray(o.material) || !o.material.emissive) return; if (!own.has(o.material)) o.material = o.material.clone(); v.fm.push({ m: o.material, e: o.material.emissive.clone(), i: o.material.emissiveIntensity }); }); }
      v.hf = Math.max(0, (v.hf || 0) - dt * 9); v.hfOn = v.hf > 0;
      for (const q of v.fm) { q.m.emissive.copy(q.e).lerp(BSM_FLASH_C, v.hf); q.m.emissiveIntensity = q.i + v.hf * 1.4; }
    }
    const f = Math.max(0, v.hp / v.max); v.fill.scale.x = Math.max(0.001, f); v.fill.position.x = -(1 - f) * v.w / 2;
    v.hb.quaternion.copy(camera.quaternion); v.hb.visible = !st.under && (f < 0.999 || !!v.el) && !G.ENEMIES[v.k].boss;
  }
  for (let i = BSM.dying.length - 1; i >= 0; i--) { const d = BSM.dying[i]; d.t -= dt; if (d.v.A.tick) d.v.A.tick(dt, t, {}); if (d.t < 0.35) d.v.g.position.y -= dt * 1.5; if (d.t <= 0) { d.v.A.gone = true; bsmRoot.remove(d.v.g); disposeTree(d.v.g); BSM.dying.splice(i, 1); } }
  // bolts (extrapolated between updates)
  { const age = Math.min(0.15, (now - BSM.boltAt) / 1000); let n = 0;
    for (const o of BSM.bolts) { if (age > o[6]) continue; const bs = o[5] ? 2.2 + Math.sin(t * 12 + n) * 0.3 : 1; _m.makeScale(bs, bs, bs).setPosition(o[0] + (o[2] || 0) * age, 1.1, o[1] + (o[3] || 0) * age); boltMesh.setColorAt(n, BOLT_COLS[o[4] || 0] || BOLT_COLS[0]); boltMesh.setMatrixAt(n++, _m); if (n >= 80) break; }
    if (boltMesh.instanceColor) boltMesh.instanceColor.needsUpdate = true;
    flushInst(boltMesh, n); }
  // particles + tracers
  { let n = 0; for (let i = BSM.parts.length - 1; i >= 0; i--) { const p = BSM.parts[i]; p.t += dt; p.vy -= 12 * dt; p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt; if (p.cs && p.y <= 0.05 && p.vy < 0) { p.vy = p.vy < -1.2 ? -p.vy * 0.35 : 0; p.vx *= 0.45; p.vz *= 0.45; } if (p.t > 0.9) BSM.parts.splice(i, 1); }
    for (const p of BSM.parts) { _m.makeRotationY(p.t * 7); _m.setPosition(p.x, p.y, p.z); bPartMesh.setMatrixAt(n, _m); bPartMesh.setColorAt(n, p.c); n++; } flushInst(bPartMesh, n); }
  for (const tr of BSM.tracers) if (tr.visible) { tr.userData.t -= dt; tr.material.opacity = Math.max(0, tr.userData.t / 0.07) * 0.9; if (tr.userData.t <= 0) tr.visible = false; }
  // Hatch and Pack-a-Punch
  if (BSM.clear) { BSM.lid.rotation.z = Math.min(1.9, BSM.lid.rotation.z + dt * 2.5); BSM.ring.material.emissiveIntensity = 3 + Math.sin(t * 5) * 2; }
  const dh = Math.hypot(BSM.x - BSM.hatch[0], BSM.y - BSM.hatch[1]);
  const dc = Math.hypot(BSM.x - BSM.chest[0], BSM.y - BSM.chest[1]), nk = (me.keys && me.keys.bsm) || 0;
  const dp = BSM.pap ? Math.hypot(BSM.x - BSM.pap[0], BSM.y - BSM.pap[1]) : 99;
  const curGn = G.gunDef(b.gun, b), papLv = (b.pap && b.pap[b.gun]) || 0;
  S.interact = modalKind ? null : BSM.clear && dh < 2.6 ? { d: dh, text: BSM.replay ? `↩️ Back to your saved floor B${BSM.back}` : `⬇️ Go down to B${BSM.depth + 1}`, act: () => send({ t: 'bsmDescend' }) }
    : dp < 2.3 ? { d: dp, text: papLv >= G.BSM_PAP_MAX ? `⚡ ${curGn ? curGn.name : 'Gun'} is Pack-a-Punch Tier III` : `⚡ Pack-a-Punch ${curGn ? curGn.name : ''} → Tier ${papLv + 1} (🔩 ${fmt(G.bsmPackCost(BSM.depth, papLv))})`, act: () => send({ t: 'bsmPack' }) }
    : dc < 2.2 ? { d: dc, text: `🔩 Open the Scrap Crate chest (${nk} key${nk === 1 ? '' : 's'})`, act: () => openModal('crates') } : null;
  // hurt vignette + HUD
  BSM.hurt = Math.max(0, BSM.hurt - dt * 2.5); $('bsmHurt').style.opacity = (BSM.hurt * 0.8 + (BSM.hp / BSM.max < 0.3 ? 0.25 + Math.sin(t * 6) * 0.1 : 0)).toFixed(3);
  if (Math.floor(now / 150) !== BSM.hudTick) { BSM.hudTick = Math.floor(now / 150); updateBsmHud(); }
  setText('where', `The Basement · B${BSM.depth}${BSM.replay ? ' 🔁' : ''} (${bsmTheme(BSM.depth).icon} ${bsmTheme(BSM.depth).name} · ${BSM.roomName || ''}${BSM.mod ? ' · ' + G.BSM_MODS[BSM.mod].icon + ' ' + G.BSM_MODS[BSM.mod].name : ''})`);
}
function updateBsmHud() {
  const me = S.me, b = me && me.bsm; if (!b) return; const L = G.combatLevel(b.xp), x0 = G.SKILL_XP[L] || 0, x1 = G.SKILL_XP[L + 1] || x0 + 1;
  setText('bpRank', 'B' + BSM.depth); setText('bpTitle', 'The Basement'); setText('bpCheck', `Checkpoint B${G.bsmCheckpoint(BSM.depth)} · best B${b.best} · tower +${Math.round((G.bsmTowerMult(me) - 1) * 100)}%`);
  setText('bpDepth', `B${BSM.depth}`); setText('bpLeft', BSM.clear ? (BSM.nextIn > 0 ? `next in ${Math.ceil(BSM.nextIn / 1000)}s` : 'clear: find the hatch') : `${BSM.ents.size} here`);
  setText('bpHp', `${Math.max(0, BSM.hp)} / ${BSM.max}`); $('bpHpFill').style.width = Math.max(0, (BSM.hp / BSM.max) * 100) + '%';
  $('bbHpFill').style.width = Math.max(0, (BSM.hp / BSM.max) * 100) + '%'; setText('bbHp', `❤️ ${Math.max(0, BSM.hp)}`);
  setText('bpScrap', fmt(b.scrap)); setText('bpLvl', L); $('bpXpFill').style.width = Math.min(100, ((b.xp - x0) / (x1 - x0)) * 100) + '%';
  const nk = (Math.floor(b.best / 5) + 1) * 5; setText('bpNext', `new record B${nk}`); $('bpNextFill').style.width = ((b.best % 5) / 5) * 100 + '%';
  setText('bpRankup', `🎁 Crates (${(me.keys && me.keys.bsm) || 0})`);
  { const cb = $('bpChain'); if (cb) { cb.textContent = BSM.chain ? '🔁 Chain: ON' : '⏸ Chain: OFF'; cb.classList.toggle('primary', !!BSM.chain); } }
  { const pw = $('bsmPow'); if (pw) { const active = Object.entries(BSM.pu || {}).filter(([, left]) => left > 0);
      pw.innerHTML = ''; active.forEach(([k, left]) => { const D = G.BSM_DROPS[k]; if (D) pw.append(el('span', { class: 'bsm-pu', style: `border-color:${D.color};color:${D.color}` }, `${D.icon} ${D.name} ${Math.ceil(left / 1000)}s`)); }); }
    const cm = $('bsmCombo'); if (cm) { const c = BSM.combo || 0, on = c >= 2 && (BSM.comboLeft || 0) > 0; cm.classList.toggle('hidden', !on);
      if (on) { const mul = G.bsmComboMult(c), lbl = G.bsmComboLabel(c); setText('bcMult', `×${mul}`); setText('bcTxt', `${c} KILL${lbl ? ' · ' + lbl : ' STREAK'}`);
        $('bcFill').style.width = Math.min(100, (BSM.comboLeft / G.BSM_COMBO.ms) * 100) + '%'; } }
    const rd = $('bsmRadar'); if (rd) { const show = !BSM.clear && BSM.ents.size > 0 && BSM.ents.size <= 3; rd.classList.toggle('hidden', !show);
      if (show) { let best = null, bd = Infinity; for (const v of BSM.ents.values()) { const d = Math.hypot(v.x - BSM.x, v.y - BSM.y); if (d < bd) { bd = d; best = v; } }
        if (best) { const ang = Math.atan2(-(best.x - BSM.x), -(best.y - BSM.y)) - S.cam.yaw, rel = Math.atan2(Math.sin(ang), Math.cos(ang));
          const dir = Math.abs(rel) < 0.45 ? '⬆️' : Math.abs(rel) > 2.6 ? '⬇️' : rel > 0 ? (rel > 1.2 ? '⬅️' : '↖️') : (rel < -1.2 ? '➡️' : '↗️');
          setText('bsmRadar', `🎯 ${BSM.ents.size} left · ${G.ENEMIES[best.k].icon} ${Math.round(bd)} m ${dir}`); } } } }
  const own = G.GUN_IDS.filter((id) => bsmHaveGun(b, id)), slots = $('bbGuns'), key = own.map((id) => id + (b.gun === id ? '*' : '') + ((b.gv && b.gv[id]) || '') + G.gunTier(b, id) + ((b.pap && b.pap[id]) || 0)).join(',');
  if (slots.dataset.k !== key) { slots.dataset.k = key; slots.innerHTML = ''; own.forEach((id) => { const D = G.gunDef(id, b), T = D.tier ? G.GUN_TIERS[D.tier - 1] : null, pv = (b.pap && b.pap[id]) || 0;
      slots.append(el('div', { class: 'gslot' + (b.gun === id ? ' on' : '') + (pv ? ' pap' : ''), title: D.name + (pv ? ` · PaP Tier ${pv}` : '') + (T ? ` · ${T.name}` : ''), style: T ? `box-shadow: inset 0 -3px 0 ${T.color}` : '' }, D.icon, pv ? el('em', {}, '⚡' + 'I'.repeat(pv)) : null)); });
    const locked = G.GUN_IDS.length - own.length; if (locked) slots.append(el('div', { class: 'gslot locked', title: `${locked} more guns in the 🔫 Armory` }, '🔒' + locked));
    slots.prepend(el('div', { class: 'gkey' }, el('kbd', {}, 'Q'))); slots.append(el('div', { class: 'gkey' }, el('kbd', {}, 'E'))); }   /* Q / E cycle guns */
  { const aug = me.bsmAug, AUG = window.BSM_AUG;
    const sb = $('bbStrike'), st = $('bbStrikeTxt'), sf = $('bbStrikeFill');
    if (sb && st && sf) {
      const chg = (aug && aug.strikeCharge) || 0;
      const cdLeft = Math.max(0, (BSM.strikeCd || 0) - (performance.now() - (BSM.strikeCdAt || 0)));
      const ready = chg >= 100 && cdLeft <= 0;
      BSM.strikeReady = ready;
      st.textContent = ready ? 'READY!' : (chg >= 100 && cdLeft > 0) ? `${Math.ceil(cdLeft / 1000)}s` : `${Math.round(chg)}%`;
      sf.style.width = Math.min(100, chg) + '%';
      sb.classList.toggle('ready', ready);
    }
    const tb = $('bbTurret'), tt = $('bbTurretTxt');
    if (tb && tt) {
      const hasTur = !!(aug && aug.turretTier > 0);
      tb.classList.toggle('hidden', !hasTur);
      if (hasTur) { tb.classList.toggle('on', !!aug.turretOn); tt.textContent = `T${aug.turretTier} ${aug.turretOn ? 'ON' : 'OFF'}`; }
    }
    const ab = $('bbAugs');
    if (ab && AUG) {
      const eq = (aug && Array.isArray(aug.equipped)) ? aug.equipped : [];
      const ak = eq.join(',');
      if (ab.dataset.k !== ak) {
        ab.dataset.k = ak; ab.innerHTML = '';
        eq.forEach((id) => { const def = AUG.augmentById(id); if (def) ab.append(el('span', { class: 'bb-aug', title: `${def.name}: ${def.desc}` }, def.icon)); });
      }
    }
  }
  bsmBossHud();
}
$('bpArmory').onclick = () => openModal('armory');
$('bpChain').onclick = () => send({ t: 'bsmChain', on: !BSM.chain });
$('bpLeave').onclick = () => send({ t: 'leaveBsm' });
$('bpRankup').onclick = () => openModal('crates');
if ($('bbStrike')) $('bbStrike').onclick = () => send({ t: 'bsmStrikeFire' });
if ($('bbTurret')) $('bbTurret').onclick = () => send({ t: 'bsmTurretToggle' });

// ===================== 🌿 AMBIENT LIFE (public/life.js does the work) =====================
/* 🚪 portal doors on the ground floor of your tower (public/portals.js): walk up, they open onto a live view of each place */
const portals = createPortals({ THREE, parent: worldRoot, camera, renderer, G, S, sfx: (n) => sfx(n), textSprite: (t, o) => textSprite(t, o) });
const PORTAL_OPTS = { towerHere: () => { const c = S.chunks.get(G.ck(...G.chunkOf(S.x, S.y))); return c && c.foot && c.owner ? { home: [c.cx, c.cy], mine: c.owner.id === S.myId, name: c.owner.name } : null; }, enter: (d) => action(d.act) };
const life = createLife({ THREE, scene, camera, renderer, G, S, CH, chunkAt: (cx, cy) => S.chunks.get(G.ck(cx, cy)), sfx: (n, o) => sfx(n, o) });
/* 🎩 Tower VIPs + ✨ Shiny droppers (public/vip.js, F3/F4) */
const vips = createVips({ THREE, parent: worldRoot, G, S, std, glow, glowDecal, keep, textSprite, sfx: (n, o) => sfx(n, o), send: (m) => send(m), toast: (t, k) => toast(t, k), burstWorld: (...a) => burstWorld(...a), addFloat: (...a) => addFloat(...a) });
const lifePlace = () => (!S.connected ? null : S.map ? 'map' : S.inBsm ? 'bsm' : S.inPkr ? 'pkr' : S.inMine ? 'mine' : 'world');
// ===================== 🏃 PARKOUR (public/parkour.js does the work) =====================
let _pkMode = null;
const pkMode = () => _pkMode || (_pkMode = createParkourMode({ S, send, el, fmt, toast, sfx, scene, camera, setFov, moveFR, moveK, footsteps, cachedSprite, disposeTree, $, openModal, renderModal, closeModal,
  modalOpen: () => !!modalKind, modalKind: () => modalKind, typing: () => document.activeElement === chatInput, applyLook: () => pkApplyLook(),
  drawMe: (x, y, z, dt, t, show, air, face) => { if (!myView) return; myView.g.visible = !!show; if (myView.label) myView.label.visible = !S.inPkr; if (show) myView.update(dt, t, x, y, { yOff: z + 0.02, ...myStyle(), self: true, jz: air, face }); } }));
function pkApplyLook() { const L = pkMode().look(); scene.fog = new THREE.Fog(L.fog, 40, 190); scene.background = new THREE.Color(L.sky); sky.visible = false; hemi.intensity = L.dark ? 0.7 : 0.95; sun.intensity = L.dark ? 1.1 : 2.2; }
function enterPkrView(on) {
  if (on && S.map) toggleMap(false);
  if (on && S.free) S.free = null;
  S.inPkr = on; pkMode().enter(on);
  worldRoot.visible = !on && !S.inMine && !S.inBsm;
  for (const v of playerViews.values()) v.g.visible = !on;
  $('lb').classList.toggle('hidden', on || S.inMine || S.inBsm); $('minimapWrap').classList.toggle('hidden', on || S.inMine || S.inBsm);
  if (on) { pkApplyLook(); clouds.m.visible = false; fpHand.visible = false; fpPick.visible = false; fpGun.visible = false; lantern.visible = false; sfx('open'); }
  else { scene.background = null; scene.fog = S.inBsm ? FOG_BSM : S.inMine ? FOG_MINE : FOG_WORLD; sky.visible = !S.inMine && !S.inBsm; hemi.intensity = S.inMine ? 0.55 : 0.8; sun.intensity = S.inMine ? 0.6 : 2.3; if (myView) myView.g.visible = false; }
}
function updatePkr(dt, now, t) {
  pkMode().update(dt, now, t); fpHand.visible = false; fpPick.visible = false; fpGun.visible = false;
  { const ch = $('crosshair'), hide = !!modalKind; if (ch.classList.contains('hidden') !== hide) ch.classList.toggle('hidden', hide); }
}
// ===================== 🏭 TOWER PAD PROTOTYPE (PADS_PROTO=1; public/pads.js) =====================
let _padsMode = null;
const padsMode = () => _padsMode || (_padsMode = createPads({ S, send, el, fmt, toast, sfx, scene, camera, std, glow, box, cyl, decal, glowDecal, moveFR, footsteps, addFloat,
  modalOpen: () => !!modalKind, openModal: (k) => openModal(k), expLabel: () => expUI().label(S.me), typing: () => document.activeElement === chatInput }));
let _expUI = null; const expUI = () => _expUI || (_expUI = createExpeditionsUI({ S, send, el, fmt, toast, sfx, renderModal, closeModal, modalKind: () => modalKind, openRobots: () => padsMode().openRobotShop('robots') }));   /* 🧭 FUN-I */
let _discover = null; const discover = () => _discover || (_discover = createDiscover({ el, fmt, action, closeModal, openModal, padsMode, $, setText, G }));   /* 🧭 FUN-A */
function enterPadsView(on) {
  if (on && S.map) toggleMap(false);
  if (on && S.free) S.free = null;
  S.inPads = !!on; padsMode().enter(!!on);
  worldRoot.visible = !on && !S.inMine && !S.inBsm && !S.inPkr;
  for (const v of playerViews.values()) v.g.visible = !on && !S.inPkr;
  $('lb').classList.toggle('hidden', on || S.inMine || S.inBsm || S.inPkr);
  $('minimapWrap').classList.toggle('hidden', on || S.inMine || S.inBsm || S.inPkr);
  $('stats').classList.toggle('hidden', !!on);
  if (on) { scene.background = new THREE.Color('#0f172a'); scene.fog = new THREE.Fog('#0f172a', 24, 58); sky.visible = false; clouds.m.visible = false; hemi.intensity = 0.85; sun.intensity = 0.7; fpHand.visible = false; fpPick.visible = false; fpGun.visible = false; lantern.visible = false; sfx('open'); }
  else { scene.background = null; scene.fog = S.inBsm ? FOG_BSM : S.inMine ? FOG_MINE : FOG_WORLD; sky.visible = !S.inMine && !S.inBsm && !S.inPkr; hemi.intensity = S.inMine ? 0.55 : 0.8; sun.intensity = S.inMine ? 0.6 : 2.3; }
}
function updatePads(dt, now, t) {
  padsMode().update(dt, now, t); sky.visible = false; clouds.m.visible = false; fpHand.visible = false; fpPick.visible = false; fpGun.visible = false;
  if (!$('stats').classList.contains('hidden')) $('stats').classList.add('hidden');
  { const ch = $('crosshair'), hide = !!modalKind; if (ch.classList.contains('hidden') !== hide) ch.classList.toggle('hidden', hide); }
}
// =====================================================================
// ⛓️ PRISON 3.0 client (rules: shared/prison.js = window.PRISON): 🎯 Momentum target, 🔮 Mana + ☢️ Nuke (N), 🎟️ Tokens HUD
// =====================================================================
const MOMO = { tgt: null, key: '', box: null, glowB: null, hud: null, at: 0, hitAt: 0 };
// ===== Deepworks • the active companion guides the next precision swing
function guidePet(t, target) {
  const d = S.me?.mine?.deep;
  if (!target || !d) { if (MOMO.pet) MOMO.pet.visible = false; return; }
  if (!MOMO.pet || MOMO.pet.kind !== d.pet) {
    if (MOMO.pet) mineRoot.remove(MOMO.pet);
    const g = MOMO.pet = new THREE.Group(), kind = g.kind = d.pet;
    const ink = std('#14233d'), gem = glow(window.PRISON.PETS[kind].color, 1.1), face = std('#efede0');
    function piece(parent, mat, w,h,l,x,y,z,rz=0) {
      const o = new THREE.Mesh(box(w,h,l), mat); o.position.set(x,y,z); o.rotation.z = rz; parent.add(o);
    }
    piece(g, ink, .27,.25,.19, 0,0,0);
    piece(g, gem, .11,.11,.11, 0,-.13,0, Math.PI/4);
    g.wings = [];
    for (const side of [-1,1]) {
      const wing = new THREE.Group(); wing.position.x = side*.12; g.add(wing); g.wings.push(wing);
      piece(g, kind === 1 ? gem : ink, .065,kind === 1 ? .17 : .1,.055, side*.09,.14,0,-side*.35);
      if (kind === 2) piece(g, face,.115,.12,.04, side*.062,.01,.097);
      piece(g, kind === 2 ? ink : gem,.047,.064,.025, side*.06,.013,.12);
      piece(wing, kind === 0 ? ink : gem,.21,kind === 1 ? .22 : .11,.055,side*.1,.035,0,side*.45);
      piece(wing, kind === 2 ? face : gem,.13,.07,.04,side*.22,kind === 1 ? -.07 : .06,0,-side*.48);
    }
    mineRoot.add(g);
  }
  const pet = MOMO.pet, [x,y,z] = target;
  pet.visible = true;
  pet.position.set(x+.5+.24*Math.sin(t*2),y+1.45+.08*Math.sin(t*4),z+.5);
  pet.rotation.y = Math.atan2(camera.position.x-MINE_ORIGIN.x-pet.position.x,camera.position.z-MINE_ORIGIN.z-pet.position.z);
  pet.wings[0].rotation.z = .65*Math.sin(t*13); pet.wings[1].rotation.z = -pet.wings[0].rotation.z;
}
function deepEvent(M) {
  const g = M.geode;
  return g?.left ? '💎 Double Tokens · ' + g.left + 's' : '💎 Server geode · ' + (g?.hits || 0) + ' / ' + window.PRISON.GEODE;
}
function deepHud(M) {
  const d = M.deep, P = window.PRISON; if (!d) return;
  const n = P.points(d), a = P.ARTS[d.art], max = P.chargeMax(d);
  setText('deepTitle', 'Deepworks › Lv ' + P.pickLevel(d) + (n ? ' · +' + n + ' pts' : ''));
  setText('deepCharge', a.name + ' ' + Math.min(max,d.charge) + '/' + max);
  $('deepFill').style.width = Math.min(100,100*d.charge/max) + '%';
  setText('deepEvent', deepEvent(M) + ' · ' + P.PETS[d.pet].name);
}
function deepPanel(body, M) {
  const P = window.PRISON, d = M.deep, lv = P.pickLevel(d), points = P.points(d);
  const act = (action,i) => send({ t:'deepworks', action,i });
  const section = el('div',{ class:'dw' }, el('div',{ class:'dw-top' },
    el('small',{}, 'Prison mine  /  Pick level ' + lv + (lv === 15 ? ' · MAX' : ' · ' + d.xp + ' / ' + P.pickNeed(lv+1) + ' XP')),
    el('h2',{}, 'Deepworks'),
    el('div',{}, 'Each direct hit earns 1 pick XP and 1 charge. Hit the glowing target for 3 of each. Your build survives Prestige.'),
    el('div',{ id:'dwEvent' }, deepEvent(M) + ' · Pool charge with other miners for 60s of double Tokens.')));
  function row(title,items,fn) {
    section.append(el('h3',{},title),el('div',{class:'dw-grid'},...items.map(fn)));
  }
  function card(title,text,label,action,i,chosen,locked,tone = '#83efdf') {
    return el('button',{ class:chosen ? 'chosen' : locked ? 'locked' : '', style:'--tone:'+tone, disabled:chosen || locked, onclick:()=>act(action,i) },
      el('b',{},title),el('span',{},text),el('em',{},label));
  }
  row('01  /  Charged strike · auto at ' + P.chargeMax(d) + ' charge',P.ARTS,(a,i) =>
    card(a.icon+'  '+a.name,a.desc,i===d.art?'Equipped':'Equip →','art',i,i===d.art,false));
  row('02  /  Companions · ' + d.swings + ' direct hits',P.PETS,(p,i) => {
    const level = P.bond(d.bonds[i]), left = p.unlock-d.swings;
    return card(p.name+' · '+p.kind,'+'+(4+level)*(d.skills[2]===5?2:1)+'% '+p.stat+' · Bond '+level+
      (level===10?' MAX':' · '+(20*level*level-d.bonds[i])+' hits to grow'),
      left>0?'Unlock in '+left+' hits':i===d.pet?'Flying with you':'Bring along →','pet',i,i===d.pet,left>0,p.color);
  });
  row('03  /  Pick skills · ' + points + ' points available',P.PATHS,(path,i) => {
    const n = d.skills[i];
    return card(path.name+'  '+n+'/5',path.perk+' per point. At 5 · '+path.cap+'.',
      n===5?'Mastered':points?'Spend 1 point →':'Level up to train','learn',i,false,!points||n===5,'#ffce86');
  });
  section.append(el('div',{class:'dw-foot'}, el('button',{class:'btn',disabled:lv===points,onclick:()=>act('reset',0)},'Refund all points · Free'),
    el('button',{class:'btn',onclick:()=>openModal('enchants')},'Workshop →')));
  body.append(section);
}
function momentumTarget(t) {
  if (!MOMO.box) {
    MOMO.box = new THREE.LineSegments(new THREE.EdgesGeometry(boxRaw(1.06, 1.06, 1.06)), new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.95, depthTest: false }));
    MOMO.box.renderOrder = 5; MOMO.glowB = new THREE.Mesh(boxRaw(1.04, 1.04, 1.04), new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
    mineRoot.add(MOMO.box, MOMO.glowB);
  }
  const T = S.me && S.me.mine && S.me.mine.moT, on = !!(S.inMine && !S.inBsm && T && mineBlocks && mineBlocks[mineIdx(T[0], T[1], T[2])]);
  guidePet(t, on ? T : null);
  MOMO.box.visible = MOMO.glowB.visible = on; if (!on) return;
  const k = 1 + Math.sin(t * 8) * 0.05; for (const o of [MOMO.box, MOMO.glowB]) { o.position.set(T[0] + 0.5, T[1] + 0.5, T[2] + 0.5); o.scale.setScalar(k); }
  MOMO.box.material.color.setHSL(0.14 - Math.min(0.14, (S.me.mine.mo || 0) * 0.004), 1, 0.6);
  if (Math.random() < 0.25) burst(T[0], T[1], T[2], '#fde047', 1);   /* target particles */
}
function momentumHud(now) {
  if (!MOMO.hud) {
    MOMO.hud = el('div', { id: 'moHud', class: 'hidden' }, el('div', { class: 'mo-row' }, el('span', { class: 'mo-n' }), el('span', { class: 'mo-m' })), el('div', { class: 'mo-mana' }, el('div', { class: 'mo-mbar' }), el('span', { class: 'mo-mt' })), el('div', { class: 'mo-tok' }));
    if (TOUCH) document.body.append(MOMO.hud); else $('deepOpen').before(MOMO.hud);
  }
  if (now - MOMO.at < 120) return; MOMO.at = now;
  const M = S.me && S.me.mine, P0 = window.PRISON, show = !!(S.inMine && !S.inBsm && M && P0); MOMO.hud.classList.toggle('hidden', !show); if (!show) return;
  const mult = P0.momentumMult(M.mo || 0, M, P0.runeBonus(M, 'surge'));
  MOMO.hud.querySelector('.mo-n').textContent = `🎯 MOMENTUM ${M.mo || 0}`; MOMO.hud.querySelector('.mo-m').textContent = `×${mult.toFixed(2)} drops · ×${P0.momentumSpeed(mult).toFixed(2)} speed`;
  MOMO.hud.classList.toggle('hot', now - MOMO.hitAt < 250);
  const cap = M.manaCap || 100, mana = Math.min(cap, M.mana || 0), nk = P0.tLv(M, 'nuke');
  MOMO.hud.querySelector('.mo-mbar').style.width = (mana / cap) * 100 + '%';
  MOMO.hud.querySelector('.mo-mt').textContent = `🔮 ${Math.floor(mana)}/${cap}${nk ? (mana >= P0.NUKE_COST ? ' · N: ☢️ NUKE ready!' : ` · ☢️ at ${P0.NUKE_COST}`) : ''}`;
  MOMO.hud.querySelector('.mo-tok').textContent = `🎟️ ${fmt(M.tok || 0)} Tokens · ✳️ ${fmt(M.ixp || 0)} Infuser XP`;
}
function throwNuke() {
  if (_mine2 && _mine2.on()) return;
  const M = S.me && S.me.mine, P0 = window.PRISON; if (!S.inMine || S.inBsm || !M) return;
  if (!P0.tLv(M, 'nuke')) return toast('☢️ Unlock the Nuke enchant first: Workshop → 🎟️ Tokens.', 'bad');
  if (!mining.aim) return toast('Aim at a block, then press N.', 'bad');
  const [x, y, z] = mining.aim; send({ t: 'nuke', x, y, z });
}
// 📜 a rune reveal when a tome opens, and the result of applying one
function runeCard(r, big) { const P0 = window.PRISON, R = P0.RUNES[r.id]; return el('div', { class: 'rune-card' + (big ? ' big' : ''), style: `--rl:${['#94a3b8', '#94a3b8', '#22c55e', '#3b82f6', '#a855f7', '#f59e0b'][r.lv]}` },
  el('div', { class: 'rune-i' }, R.icon), el('div', { class: 't' }, `${R.name} ${P0.ROMAN[r.lv]}`), el('div', { class: 'small' }, R.desc(r.lv * R.per)),
  r.s !== undefined ? el('div', { class: 'rune-odds' }, el('span', { class: 'ok' }, `✅ ${r.s}%`), el('span', { class: 'meh' }, `💨 ${100 - r.s - r.cf}%`), el('span', { class: 'bad' }, `💥 ${r.cf}%`)) : null); }
function runePop(title, r, cls) {
  const old = document.querySelector('.hatch-pop'); if (old) old.remove();
  const pop = el('div', { class: 'hatch-pop ' + (cls || ''), onclick: () => pop.remove() }, el('div', { class: 'hatch-name' }, title), runeCard(r, true), el('div', { class: 'small muted' }, 'click to close'));
  document.body.append(pop); setTimeout(() => pop.remove(), 3200);
}
// 🗳️ polls (News and the Infuser show them)
function pollCards(me) {
  return (me.polls || []).map((q) => { const tot = q.opts.reduce((a, o) => a + o.n, 0) || 1;
    return el('div', { class: 'card poll', style: 'margin-top:8px' }, el('div', { class: 't' }, `🗳️ ${q.q}`),
      el('div', { class: 'small muted' }, q.closed ? `Closed · winner: ${q.opts[q.win] ? q.opts[q.win].t : '?'}` : `Players decide! Closes in ${Math.max(1, Math.ceil((q.ends - Date.now()) / 3.6e6))} h · you can change your vote until then`),
      ...q.opts.map((o, i) => el('div', { class: 'poll-opt' + (q.mine === i ? ' mine' : '') },
        el('div', { class: 'poll-bar', style: `width:${(o.n / tot) * 100}%` }), el('span', {}, `${q.mine === i ? '✅ ' : ''}${o.t}`), el('b', {}, `${o.n}`),
        q.closed ? null : el('button', { class: 'btn' + (q.mine === i ? ' primary' : ''), style: 'padding:2px 10px', onclick: () => send({ t: 'pollVote', id: q.id, i }) }, q.mine === i ? 'Voted' : 'Vote')))); });
}
// =====================================================================
// Network
// =====================================================================
let _dopUI = null;
function dopUI() {
  if (!_dopUI) _dopUI = createDopamineUI({ send, toast, sfx, fmt });
  return _dopUI;
}
let _tutCtrl = null;
function tutCtrl() {
  if (!_tutCtrl) _tutCtrl = createTutorial({ send, store, toast });
  return _tutCtrl;
}
function tickTutorial() {
  if (!S.me || modalKind === 'plot' || S.mustRename) return;
  const ps = typeof padsMode === 'function' ? padsMode().state() : null;
  tutCtrl().tick({
    owned: (ps && ps.owned) || [],
    earned: (ps && ps.earned) || 0,
    cash: (ps && ps.cash) || (S.me && S.me.cash) || 0,
    roboOpen: !!(ps && ps.roboOpen),
    robotsCount: (ps && ps.robots && ps.robots.inv && ps.robots.inv.length) || 0,
    unlockedFloors: (ps && ps.unlockedFloors) || 1,
    floor: (ps && ps.floor) || 0,
    inMine: !!(S.me && S.me.inMine),
    inBsm: !!(S.me && S.me.inBsm),
    nearPortal: false,
    playtime: (S.me && S.me.playtime) || 0,
  });
}
let ws = null, authPending = null;
const send = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
function connect(first) {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => {
    const tok = sess.get('ct3_token') || store.get('ct3_guest_token');
    if (authPending) { send(authPending); authPending = null; }
    else if (tok) send({ t: 'resume', token: tok });
  };
  ws.onmessage = (e) => { try { handle(JSON.parse(e.data)); } catch (er) { console.error(er); } };
  ws.onclose = (e) => {
    S.connected = false;
    if (e.code === 4000 || e.code === 4003) { reconnecting = false; netNotice(null); $('loginStatus').textContent = e.code === 4003 ? e.reason || 'Disconnected.' : 'You logged in somewhere else.';   /* 4003: kicked, banned or over a limit (server safety.js) */ $('login').classList.remove('hidden'); return; }
    // Once you've been in the game, keep retrying (the server may be restarting for an update) until it's back.
    if (S.myId) {
      if (!reconnecting) { reconnecting = true; retryMs = 800; }
      netNotice(e.code === 4001 || serverRestarting ? '🔄 Updating the game… you\'ll be right back' : '📡 Connection lost. Reconnecting…');
      setTimeout(connect, retryMs); retryMs = Math.min(5000, retryMs * 1.5);
    }
  };
}
let reconnecting = false, retryMs = 800, serverRestarting = false, clientVer = null;
function netNotice(text) {
  let d = $('netNotice');
  if (!text) { d?.classList.add('hidden'); return; }
  if (!d) { d = document.createElement('div'); d.id = 'netNotice'; document.body.append(d); }
  d.textContent = text; d.classList.remove('hidden');
}
// Tear down the old world view after a reconnect; the server sends everything again for the new session
function resetWorldView() {
  for (const c of S.chunks.values()) c.dispose(); S.chunks.clear(); chunkQueue.clear();
  for (const v of playerViews.values()) v.dispose(); playerViews.clear(); S.players.clear();
}
function auth(kind) {
  const user = $('userInput').value.trim(), pass = $('passInput').value;
  if (!user || !pass) { $('loginStatus').textContent = 'Enter a username and password.'; return; }
  $('loginStatus').textContent = '…';
  const msg = { t: kind, user, pass };
  if (ws && ws.readyState === 1) send(msg); else { authPending = msg; connect(); }
}
/* a real <form>: Enter or LOG IN submits it, so browsers offer to save the login and autofill it next time */
let typedLogin = null;
$('authForm').addEventListener('submit', (e) => { e.preventDefault(); const k = e.submitter && e.submitter.id === 'signupBtn' ? 'signup' : 'login'; typedLogin = { user: $('userInput').value.trim(), pass: $('passInput').value }; auth(k); });
if ($('guestBtn')) $('guestBtn').onclick = () => {
  $('loginStatus').textContent = '…';
  const msg = { t: 'guest' };
  if (ws && ws.readyState === 1) send(msg); else { authPending = msg; connect(); }
};
if ($('guestClaimBtn')) $('guestClaimBtn').onclick = () => { openModal('claimGuest'); sfx('click'); };
/* 🔑 "Forgot your password?": username + recovery code + new password (server: onAuth 'recover') */
const showRec = (on) => { $('authForm').classList.toggle('hidden', on); $('recForm').classList.toggle('hidden', !on); $('recStatus').textContent = ''; if (on) { $('recUser').value = $('userInput').value.trim(); ($('recUser').value ? $('recCode') : $('recUser')).focus(); } };
$('forgotBtn').onclick = () => showRec(true); $('recBack').onclick = () => showRec(false);
$('recForm').addEventListener('submit', (e) => {
  e.preventDefault(); const user = $('recUser').value.trim(), code = $('recCode').value.trim(), pass = $('recPass').value;
  if (!user || !code || !pass) { $('recStatus').textContent = 'Fill in all three.'; return; }
  $('recStatus').textContent = '…'; typedLogin = { user, pass }; const msg = { t: 'recover', user, code, pass };
  if (ws && ws.readyState === 1) send(msg); else { authPending = msg; connect(); }
});
/* after a successful typed login: ask the browser to store it (Chrome/Edge show their "Save password?" bubble) */
function saveLogin() {
  const L = typedLogin; typedLogin = null; if (!L || !L.user || !L.pass) return;
  try { if (window.PasswordCredential && navigator.credentials) navigator.credentials.store(new PasswordCredential({ id: L.user, password: L.pass, name: L.user })).catch(() => {}); } catch {}
}
/* 📰 the latest updates on the login page */
{ const box = $('loginNews'); if (box && G.CHANGELOG) { const N = 4; const draw = (n) => { box.innerHTML = '';
    for (const e of G.CHANGELOG.slice(0, n)) box.append(el('div', { class: 'ln-item' }, el('div', { class: 'ln-t' }, e.title, el('span', { class: 'ln-d' }, e.date)), el('ul', {}, ...e.items.slice(0, 3).map((t) => el('li', {}, t)), e.items.length > 3 ? el('li', { class: 'muted' }, `+${e.items.length - 3} more`) : null)));
    if (n < G.CHANGELOG.length) box.append(el('button', { class: 'ln-more', type: 'button', onclick: () => draw(n + 8) }, 'Show older updates')); }; draw(N); } }
/* 🖥️ "Download for Windows": only on Windows PCs, not inside the desktop app itself, and only when the server has the files */
if (/Windows/.test(navigator.userAgent) && !/Electron/.test(navigator.userAgent) && !matchMedia('(pointer: coarse)').matches) fetch('/download/info').then((r) => r.json()).then((d) => {
  const f = (n) => (d.files || []).find((x) => x.name === n); const p = f('CrazyTycoonWorld-Portable.exe'), su = f('CrazyTycoonWorld-Setup.exe'); if (!p && !su) return;
  if (!p) $('dlWinA').href = '/download/CrazyTycoonWorld-Setup.exe'; else $('dlWinA').textContent = `🖥️ Download for Windows (${Math.round(p.size / 1048576)} MB)`;
  if (!p || !su) $('dlWinSetup').remove(); $('dlWin').classList.remove('hidden');
}).catch(() => {});
$('userInput').value = store.get('ct3_user') || '';
connect(true);

function handle(m) {
  if (m.t && m.t.startsWith('pkr')) { pkMode().onMsg(m); return; }   /* 🏃 public/parkour.js */
  if (m.t && m.t.startsWith('purr')) { purrMode().onMsg(m); return; }   /* 🐱 public/purr.js */
  if (m.t === 'feverState' || m.t === 'luckyState' || m.t === 'luckySpinResult' || m.t === 'masteryState' || m.t === 'worldEventState' || m.t === 'worldEvent' || m.t === 'guildWarState') {
    const norm = m.t === 'worldEvent' ? { ...m, t: 'worldEventState' } : m;
    dopUI().onMsg(norm);
    if (m.t === 'feverState' && typeof padsMode === 'function') padsMode().setFever(!!m.feverActive, m.combo || 0);
    if (m.sfx) sfx(m.sfx, m.combo ? { n: m.combo } : undefined);
    return;
  }
  if (m.t === 'roboConveyor') { S.globalConveyor = m.conveyor || []; syncCapitalConveyor(); return; }
  if (m.t === 'roboState') { S.robo = m; if (modalKind === 'exped') expUI().onMsg(m); }   /* 🧭 FUN-I */
  if (m.t === 'padState' || m.t === 'padGot' || m.t === 'roboState') { if (m.t === 'roboState' && Array.isArray(m.conveyor)) { S.globalConveyor = m.conveyor; syncCapitalConveyor(); } padsMode().onMsg(m); if (m.t === 'padState' && !m.embedded && !!S.inPads !== !!m.inPads) enterPadsView(!!m.inPads); tickTutorial(); return; }   /* 🏭🤖 public/pads.js */
  switch (m.t) {
    case 'authErr': reconnecting = false; netNotice(null); if (!m.silent) { $('loginStatus').textContent = m.text; $('recStatus').textContent = m.text; } else { sess.del('ct3_token'); store.del('ct3_guest_token'); } $('login').classList.remove('hidden'); break;
    case 'welcome': {
      if (clientVer && m.ver && m.ver !== clientVer) { netNotice('✨ Loading the new version…'); location.reload(); return; }   // reconnected to an updated server
      clientVer = m.ver || clientVer;
      send({ t: 'farView', r: VIEW_NOW.far });   // how far this graphics setting wants to see
      if (reconnecting) { reconnecting = false; serverRestarting = false; netNotice(null); resetWorldView(); toast('Back online!', 'good'); }
      if (m.pkDay) pkUseDay(m.pkDay, false);
      lbWantSent = ''; S.connected = true; S.myId = m.id; S.x = m.x; S.y = m.y; S.f = 0; S.towerChunk = null; S.cam.tx = S.x; S.cam.ty = S.y; S.districts = m.districts;
      S.isGuest = !!m.isGuest; S.isMod = !!m.isMod; S.mustRename = m.mustRename || null;
      sess.set('ct3_token', m.token); store.set('ct3_user', m.name); saveLogin();
      if (S.isGuest) store.set('ct3_guest_token', m.token);
      $('guestClaimBtn')?.classList.toggle('hidden', !S.isGuest);
      $('modToolbarBtn')?.classList.toggle('hidden', !S.isMod);
      $('login').classList.add('hidden'); $('hud').classList.remove('hidden'); $('loginStatus').textContent = '';
      $('chatLog').innerHTML = ''; for (const c of m.chat) addChat(c);
      setEvent(m.event);
      if (!myView) myView = new PlayerView(m.name, m.color); else myView.setName(m.name); S.myColor = m.color;
      if (m.bossOn) S.bossAlert = true;
      S.recAt = m.recAt || 0; if (!$('recForm').classList.contains('hidden')) showRec(false);
      if (!m.recAt && !m.isNew && !S.isGuest && !S.recNudged) { S.recNudged = true; setTimeout(() => { if (!S.recAt && !S.isGuest) toast('🔑 Make a recovery code so a forgotten password can never lock you out: Your Base → Account security.', 'info'); }, 9000); }
      if (S.mustRename) openModal('forceRename');
      else if (m.pickPlot) openModal('plot');
      else if (m.isNew && !store.get('ct3_help')) { store.set('ct3_help', '1'); openModal('help'); }
      else if (m.offline || m.daily) { welcomeData = m; openModal('welcome'); }
      break;
    }
    case 'recoveryCode': S.recAt = m.at || Date.now(); S.recCode = m; if (S.me && (!modalKind || modalKind === 'base')) openModal('reccode'); else S.recPending = true; break;
    case 'passChanged': if (modalKind === 'base') renderModal(); break;
    case 'guestClaimed': {
      store.del('ct3_guest_token');
      S.isGuest = false;
      $('guestClaimBtn')?.classList.add('hidden');
      if (m.name) {
        store.set('ct3_user', m.name);
        if (S.me) S.me.name = m.name;
        if (myView) myView.setName(m.name);
      }
      if (m.token) sess.set('ct3_token', m.token);
      if (modalKind === 'claimGuest') closeModal();
      toast('💾 Account saved! Your progress is now permanent.', 'good');
      break;
    }
    case 'modList': {
      S.modData = m;
      if (modalKind === 'mod') renderModal();
      break;
    }
    case 'forceRename': {
      S.mustRename = { reason: m.reason || 'Please choose a new username.' };
      openModal('forceRename');
      break;
    }
    case 'renamed': {
      S.mustRename = null;
      if (m.name) {
        store.set('ct3_user', m.name);
        if (S.me) S.me.name = m.name;
        if (myView) myView.setName(m.name);
      }
      if (modalKind === 'forceRename') closeModal();
      toast('✅ Username updated!', 'good');
      break;
    }
    case 'me': {
      if (m.d) { const b = S.me ? { ...S.me } : {}; for (const k in m) if (k !== 'd' && k !== 'del') b[k] = m[k]; if (m.del) for (const k of m.del) delete b[k]; m = b; }   /* 📉 only the changed fields came (server sendMe) */
      if (m.mine) { const sz = G.mineSize(m.mine); if (S.mineSzShown && sz > S.mineSzShown) m.mine.v2 || toast(`⛏️ Your mine grew to ${sz} × ${sz} blocks!`, 'good'); S.mineSzShown = sz; if (sz !== MW && !m.mine.v2) resizeMine(sz); if (!S.reMineDone) { S.reMineDone = true; let re = null; try { re = sessionStorage.getItem('ct3_reMine'); sessionStorage.removeItem('ct3_reMine'); } catch {} if (re && !m.inMine) setTimeout(() => send({ t: 'enterMine' }), 800); } }
      if (!S.newsChecked) {
        S.newsChecked = true;
        setTimeout(() => {
          const latest = G.CHANGELOG && G.CHANGELOG[0];
          if (!latest || !S.me || (S.me.level || 1) < 2) return;
          if (store.get('ct3_news') === latest.id) return;
          const old = document.getElementById('whatsNewBanner');
          if (old) old.remove();
          const bar = el('div', { id: 'whatsNewBanner', style: 'position:fixed;top:62px;left:50%;transform:translateX(-50%);z-index:260;display:flex;align-items:center;gap:10px;padding:7px 14px;border-radius:12px;background:rgba(12,18,32,.92);border:1px solid rgba(56,189,248,.55);color:#e0f2fe;font:600 13px/1.2 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.45)' },
            el('span', {}, `✨ What's New — ${latest.title || latest.id}`),
            el('button', { class: 'btn primary', style: 'padding:3px 10px;font-size:12px', onclick: () => { store.set('ct3_news', latest.id); bar.remove(); openModal('news'); } }, 'View'),
            el('button', { class: 'btn', style: 'padding:2px 8px;font-size:12px', onclick: () => { store.set('ct3_news', latest.id); bar.remove(); } }, '✕')
          );
          document.body.append(bar);
        }, 2500);
      }   /* 📰 B37: non-blocking What's New banner once per update */
      const prev = S.me; S.me = m;
      if (modalKind==='dust' && prev && (prev.dust!==m.dust || prev.cos.v!==m.cos.v || prev.cos.own.length!==m.cos.own.length)) renderModal();
      if (m.mine && S.mineRules !== !!m.mine.v2) { S.mineRules = !!m.mine.v2; G.setMineV2(S.mineRules); }
      if (m.inMine && !m.inBsm && m.mine && !m.mine.v2) deepHud(m.mine);
      if (modalKind === 'deepworks') {
        if (!m.inMine || m.inBsm) closeModal();
        else if (JSON.stringify(prev?.mine?.deep) !== JSON.stringify(m.mine.deep)) renderModal();
        else if ($('dwEvent')) setText('dwEvent', deepEvent(m.mine) + ' · Pool charge with other miners for 60s of double Tokens.');
      }
      if (prev?.freight !== m.freight) updateFreight(m.freight);
      if (!S.pollNudged && m.polls && m.polls.some((q) => !q.closed && q.mine === null) && (m.level || 1) >= 3) { S.pollNudged = true; setTimeout(() => toast('🗳️ There is a player poll open! Vote in 📰 News.', 'good'), 6000); }
      if (!prev || prev.inMine !== m.inMine) enterMineView(m.inMine);
      if (!prev || !!prev.inBsm !== !!m.inBsm) enterBsmView(!!m.inBsm);
      if (!!S.inPkr !== !!m.inPkr) enterPkrView(!!m.inPkr);
      if (!!S.inPads !== !!m.inPads) enterPadsView(!!m.inPads);
      if (m.pad) padsMode().syncCash(m.cash);
      if (m.padLaunchPrompt && !S.padLaunchShown) S.padLaunchPending = true;
      if (m.tut) tutCtrl().sync(m.tut);
      tickTutorial();
      updateHUD();
      { const ae = document.activeElement, editing = ae && ['SELECT', 'INPUT'].includes(ae.tagName) && $('modal').contains(ae);
        if (modalKind && !prev && !editing) renderModal();   // !prev: a menu opened before your data arrived (e.g. the plot picker) draws now
        else if (modalKind && LIVE_MODALS.includes(modalKind) && !editing) liveRefresh(); }
      break;
    }
    case 'padLaunchDone':
      S.padLaunchStep = 1;
      S.padLaunchPending = false;
      if (S.me) S.me.padLaunchPrompt = null;
      if (modalKind === 'padLaunch') closeModal();
      toast(m.choice === 'restart' ? '🔄 Full reset complete! Welcome to the new pad-built tower.' : '🏭 Your tower was converted to the new pad style with all progress kept!', 'good');
      break;
    case 'chunks':
      for (const k of m.remove) { S.chunks.get(k)?.dispose(); S.chunks.delete(k); chunkQueue.delete(k); }
      for (const d of m.add) chunkQueue.set(d.k, d);
      if (!S.chunks.size) pumpChunkQueue(1e9); // first load: build everything now
      break;
    case 'incomeInfo': S.income = { ...m, at: Date.now() }; if (modalKind === 'tower') renderModal(); break;   /* 📊 T12 */
    case 'totw': S.totw = { ...m, _at: Date.now() }; if (modalKind === 'travel' || modalKind === 'ranks') renderModal(); break;   /* 🏆 T18 */
    case 'empireState': S.empire = { ...m, _at: Date.now() }; expUI().onMsg(m); if (modalKind === 'travel' || modalKind === 'ranks') renderModal(); break;   /* 🤝 FUN-E */
    case 'coopList': S.coopList = m.list || []; if (modalKind === 'travel' || modalKind === 'ranks') renderModal(); break;   /* 🤝 FUN-E */
    case 'chunk': if (chunkQueue.has(m.k)) chunkQueue.set(m.k, m); else if (S.chunks.has(m.k)) { setChunk(m); if (modalKind === 'config' || modalKind === 'tower' || modalKind === 'lines') renderModal(); } break;
    case 'w': {
      const seen = new Set();
      for (const p of m.players) {
        if (p.id === S.myId) continue;
        seen.add(p.id); let o = S.players.get(p.id);
        if (!o) { o = { rx: p.x, ry: p.y, rz: p.pz || 0 }; S.players.set(p.id, o); }
        if (Math.hypot(o.rx - p.x, o.ry - p.y) > 20 || (o.f || 0) !== (p.f || 0)) { o.rx = p.x; o.ry = p.y; o.rz = p.pz || 0; o.buf = null; }   /* teleport / elevator: no glide */
        { const now = performance.now(), B = o.buf || (o.buf = []), last = B.length ? B[B.length - 1].t : 0;
          /* the server samples everyone 10 times a second: stamp each sample on that steady beat (drifting slowly toward when it
             really arrived) so network jitter doesn't turn into stutter */
          let st = now; if (last && now - last < 400) { st = last + 100; st += (now - st) * 0.12; st = Math.max(last + 20, Math.min(now, Math.max(now - 90, st))); }
          B.push({ t: st, x: p.x, y: p.y, z: p.pz || 0 }); if (B.length > 8) B.shift(); }
        o.rg = 0; Object.assign(o, p);   // rg (ragdoll seed) is only in the packet while it lasts
        if (!playerViews.has(p.id)) playerViews.set(p.id, new PlayerView(p.n, p.c));
      }
      for (const id of [...S.players.keys()]) if (!seen.has(id)) { S.players.delete(id); playerViews.get(id)?.dispose(); playerViews.delete(id); }
      S.meteors = m.meteors; S.raid = m.raid || {}; S.drops = m.drops || []; S.escapes = m.escapes || []; const now = performance.now(); S.shields = {}; for (const [id, ms] of Object.entries(m.shields)) S.shields[id] = now + ms;
      break;
    }
    case 'works': S.works = m; updateWorksView(); if (modalKind === 'works') liveRefresh(); break;
    case 'workStage': {   // a Great Work finished a stage: fireworks if you're in the Capital
      const site = G.hubSites(0, 0).works[m.id];
      { const D = WORK_DEF[m.id]; if (D) bigMoment({ k: 'works', text: `${D.icon || '🏛️'} GREAT WORK · STAGE ${m.stage}`, sub: `${D.name || ''} grew: everyone's buff is up`, color: D.color }, true); }   /* T22: everyone gets the ceremony (stinger + light), fireworks only near it */
      if (site && !S.inMine && dist(S.x, S.y, site.x, site.y) < 90) { for (let i = 0; i < 4; i++) setTimeout(() => burstWorld(site.x + (Math.random() - 0.5) * 8, site.y + (Math.random() - 0.5) * 8, WORK_DEF[m.id].color, 40, 6 + Math.random() * 8), i * 250); }
      break;
    }
    case 'lb': if (m.you && m.you.info && S.me) m.info[S.me.name] = m.you.info; S.lb = m; S.districts = m.districts; if (m.pkDay) pkUseDay(m.pkDay, false); renderLB(); if (!m.lite && modalKind === 'armory' && armoryTab === 'top') liveRefresh(); break;
    case 'pkDay': pkUseDay(m.d, true); break;
    case 'districts': S.districts = m.n; break;
    case 'chat': addChat(m); if (!m.from && m.text && (m.kind === 'event' || m.kind === 'rare' || m.kind === 'sys')) tickerPush(m.text); break;
    case 'look': looks.set(m.id, { v: m.v, look: m.look }); break;
    case 'weekly':
      S.weekly = {...m,at:performance.now()};
      if ($('weeklyOrder') && (modalKind === 'goals' || modalKind === 'calendar')) $('weeklyOrder').replaceWith(weeklyCard());
      break;
    case 'modules':
      if (modalKind === 'modules' && configTarget.f === m.f) { configTarget.quote = m; S.lineIncome = null; renderModal(); }
      break;
    case 'lineIncome': S.lineIncome = { at: performance.now(), lines: m.lines }; if (modalKind === 'profile' || modalKind === 'lines') renderModal(); break;
    case 'restarting': serverRestarting = true; netNotice('🔄 Updating the game… you\'ll be right back'); break;
    case 'reload': {   // new game files were published: reload (your login is remembered, nothing is lost)
      if (m.ver === clientVer) break;
      let n = 3; netNotice(`✨ Game updated! Reloading in ${n}…`);
      const iv = setInterval(() => { n--; if (n <= 0) { clearInterval(iv); location.reload(); } else netNotice(`✨ Game updated! Reloading in ${n}…`); }, 1000);
      break;
    }
    case 'sfx': { const n = m.n || m.name, mt = JUICE.medalToast; sfx(n === 'medal' && mt && !mt.dia && performance.now() - mt.at < 600 ? 'gem' : n); break; }   /* J6/J11: only Diamond medals get the big stinger */
    case 'runReport': ascCeremony(m.r); break;   /* ⭐ F5/J7: ceremony, then the run report card */
    case 'ascBeam': if (m.id !== S.myId) ascBeam(m.x, m.y, m.k || 0.75); break;
    case 'moment': { const w = crateSpin ? Math.max(0, crateSpin.start + crateSpin.dur - performance.now()) + 500 : 0; setTimeout(() => bigMoment(m, !w && m.k !== 'diamond'), w); break; }   /* the medal sound already came with the medal */   /* T22 (after a crate reel ends) */   /* someone else ascended: their sky beam */
    case 'zap': raidBeam(m); break;
    case 'padView': if (VISIT.key === m.id + ':' + m.f) VISIT.v = m; break;   /* 👀 FUN-I */
    case 'solo': S.solo = m.s ? { ...m.s, t0: performance.now() - m.s.ms } : null; if (!S.solo) SOLOV.shots.length = 0; soloTrees(S.solo ? G.ck(...G.chunkOf(S.solo.x, S.solo.y)) : ''); break;   /* 🤖 FUN-I */
    case 'soloShot': SOLOV.shots.push({ x: m.x, y: m.y, at: performance.now(), ms: m.ms, i: m.i }); break;
    case 'raidTargets': S.raidTargets = m.list || []; if (modalKind === 'raid') liveRefresh(); break;   /* 🎯 FUN-I */
    case 'feedbackOk': feedbackDraft.text = ''; if (modalKind === 'feedback') closeModal(); break;
    case 'toast': toast(m.text, m.kind); if (m.kind === 'alarm') { flashAlarm(); sfx('alarm'); } else if (m.kind === 'err') sfx('error'); else if (m.kind === 'good') { if (/ medal! /.test(m.text)) JUICE.medalToast = { at: performance.now(), dia: /Diamond medal!/.test(m.text) }; sfx(/^⭐ Ascended/.test(m.text) ? 'prestige' : /^🛒 Bought/.test(m.text) ? 'buy' : /^🏗️ (Floor \d+ is built|Built \d+ floors)/.test(m.text) ? 'none' : 'notify'); } break;   /* J5: a new floor plays its own chord (juiceFloorBuilt) */
    case 'event': setEvent(m.event); if (modalKind === 'calendar' && !!m.event !== !!(S.cal && S.cal.event)) send({ t: 'calendar' }); break;
    case 'vipNew': case 'vipGot': case 'shiny': vips.onMsg(m); if (m.t === 'vipGot') showVipReveal(m); if (m.t === 'shiny') tickerPush('✨ BREAKING: A rare Shiny Dropper just rolled in the tower!'); break;   /* 🎩 ✨ F3/F4 (public/vip.js) + B26/B28 */
    case 'droneGot': onDroneGot(m); break;   /* 🛸 B25 Sky Delivery Drone */
    case 'linkState': linksUI().onMsg(m); break;   /* 🔗 FUN-B */
    case 'codex': case 'codexEv': codexUI().onMsg(m); break;   /* 📖 Ore Codex (F2) */
    case 'calendar': S.cal = { ...m, got: performance.now() }; if (modalKind === 'calendar') renderModal(); break;   /* 📅 T6 */
    case 'tp': { const df = (m.f ?? S.f) !== S.f;
      if (m.z === undefined && !df && !m.leftMine && (S.jz || 0) > 0.05 && pkNear()) { S.x = m.x; S.y = m.y; S.air = true; S.jvz = Math.min(0, S.jvz || 0); S.pkOn = -1; S.pkCarry = null; if (S.vel) S.vel.x = S.vel.y = 0; break; }   /* 🧗 a position fix on the Sky Climb keeps your height: you drop onto whatever platform is under you, not straight to the ground */
      if (m.z !== undefined || df || Math.hypot(m.x - S.x, m.y - S.y) > 3) { S.jz = +m.z || 0; S.air = false; S.jvz = 0; S.pkOn = -1; if (S.vel) S.vel.x = S.vel.y = 0; if (m.z !== undefined) { S.pkRun = null; sfx('quest'); } } S.x = m.x; S.y = m.y; S.f = m.f ?? S.f; if (df || Math.hypot(S.cam.tx - S.x, S.cam.ty - S.y) > 8) { S.cam.tx = S.x; S.cam.ty = S.y; } if (S.f > 0) S.towerChunk = G.ck(...G.chunkOf(S.x, S.y)); if (df) sfx('elevator'); if (m.ding) sfx('quest'); break; }
    case 'fx': if (m.kind === 'collect') { sfx('collect'); addFloat(m.x, 3, m.y, m.text, '#fde047'); burstWorld(m.x, m.y, '#ffd23f', 50, 2); burstWorld(m.x, m.y, '#fde68a', 25, 3); } else if (m.kind === 'pickup') addFloat(m.x, 1.5, m.y, m.text, '#fff27a'); break;
    case 'mapInfo': if (m.plot) { plotData = m; if (modalKind === 'plot') drawPlotMap(); break; } mapData = m; if (modalKind === 'base') drawLandMap(); break;
    case 'mineV2State': case 'mineV2Dug': case 'mineV2Blasted': case 'mineV2No': case 'mineV2Fix': case 'mineV2Hurt': case 'mineV2Scanned': case 'mineV2Surge': case 'mineV2Stratum': case 'mineV2Sold': case 'mineV2Upgraded': case 'mineV2Teleport': case 'mineV2Refreshed': case 'mineV2Prestiged': case 'mineV2Left': mine2().onMessage(m); break;
    case 'mineState': { const nb = new Uint8Array(Uint8Array.from(atob(m.blocks), (c) => c.charCodeAt(0))); if (nb.length !== MW * MD * MH) resizeMine(Math.round(Math.sqrt(nb.length / MH))); if (nb.length !== MW * MD * MH) break; mineBlocks = nb; } rebuildMine(); mining.target = null; mining.pending = false; mining.opt = []; mining.inst = -1; break;
    case 'mineHit': {
      if (m.art !== undefined) {
        const [x,y,z] = m.broken[0], a = window.PRISON.ARTS[m.art];
        fxRing(x+.5,y+.8,z+.5,0x58ffee,4,.5); sfx('gem');
        addFloat(MINE_ORIGIN.x+x+.5,y+2,MINE_ORIGIN.z+z+.5,a.icon+' '+a.name+' · '+m.broken.length+' blocks','#75ffeb');
      }
      let changed = false;
      for (const [x, y, z] of m.broken) { const i = mineIdx(x, y, z), id = mineBlocks[i]; mining.opt = mining.opt.filter((o) => o.idx !== i); if (id) { burst(x, y, z, G.blockColor(id, S.me ? S.me.mine.rank : 0), 8); mineBlocks[i] = 0; changed = true; } }
      if (changed) { rebuildMine(); mining.inst = -1; }
      if (m.earned) addFloat(MINE_ORIGIN.x + MW / 2, MH + 2, MINE_ORIGIN.z + MD / 2, `+$${fmt(m.earned)}`, '#4ade80');
      if (m.combo) { MINE_FX.combo.n = m.combo; MINE_FX.combo.cm = m.cm || 1; MINE_FX.combo.at = performance.now(); }
      if (S.me && S.me.mine && m.mo !== undefined) { const M0 = S.me.mine, lost = (M0.mo || 0) >= 5 && !m.mo; M0.mo = m.mo; M0.moT = m.moT; if (m.mana !== undefined) M0.mana = m.mana;
        if (m.mohit) { MOMO.hitAt = performance.now(); if (m.mo % 10 === 0) { addFloat(MINE_ORIGIN.x + m.broken[0][0], m.broken[0][1] + 2, MINE_ORIGIN.z + m.broken[0][2], `🎯 MOMENTUM ${m.mo}!`, '#fde047'); sfx('gem'); } }
        else if (lost) { addFloat(MINE_ORIGIN.x + m.broken[0][0], m.broken[0][1] + 1.6, MINE_ORIGIN.z + m.broken[0][2], '💨 streak lost', '#94a3b8'); } }
      const [hx0, hy0, hz0] = m.at || m.broken[0] || [0, 0, 0];   // where it happened (mine space)
      if (m.proc === 'quake') { fxRing(MW / 2, hy0 + 0.6, MD / 2, 0xfb923c, 9, 0.8); fxRing(MW / 2, hy0 + 0.6, MD / 2, 0xfde047, 6, 0.6); addFloat(MINE_ORIGIN.x + hx0, hy0 + 2, MINE_ORIGIN.z + hz0, '🌋 QUAKE!', '#fb923c'); sfx('stomp'); mining.kick = Math.max(mining.kick, 0.9); }
      else if (m.proc === 'beam') { fxBeam(0, hy0, hz0, MW - 1, hz0, 0x67e8f9); fxBeam(hx0, hy0, 0, hx0, MD - 1, 0x67e8f9); addFloat(MINE_ORIGIN.x + hx0, hy0 + 2, MINE_ORIGIN.z + hz0, '🔆 ORE BEAM!', '#67e8f9'); sfx('overdrive'); }
      else if (m.proc === 'nuke') { fxFlash(hx0 + 0.5, hy0 + 0.5, hz0 + 0.5, 0xa3e635, 7, 0.9); fxRing(hx0 + 0.5, hy0 + 0.6, hz0 + 0.5, 0xbef264, 12, 1.1); fxRing(hx0 + 0.5, hy0 + 0.6, hz0 + 0.5, 0xfde047, 7, 0.7); addFloat(MINE_ORIGIN.x + hx0, hy0 + 3, MINE_ORIGIN.z + hz0, `☢️ NUKE! ${m.broken.length} blocks`, '#bef264'); sfx('stomp'); sfx('overdrive'); mining.kick = Math.max(mining.kick, 1.2); }
      else if (m.proc === 'meteor') { fxFlash(hx0 + 0.5, hy0 + 0.5, hz0 + 0.5, 0xfb7185, 5.5, 0.7); fxRing(hx0 + 0.5, hy0 + 0.6, hz0 + 0.5, 0xfb7185, 8, 0.9); addFloat(MINE_ORIGIN.x + hx0, hy0 + 2.5, MINE_ORIGIN.z + hz0, '☄️ METEOR!', '#fb7185'); sfx('stomp'); sfx('achievement'); mining.kick = Math.max(mining.kick, 1.2); }
      else if (m.proc === 'bomb') { const r = 2.5; fxFlash(hx0 + 0.5, hy0 + 0.5, hz0 + 0.5, 0xfdba74, r + 0.5, 0.55); fxRing(hx0 + 0.5, hy0 + 0.6, hz0 + 0.5, 0xfdba74, r * 2, 0.6); sfx('stomp'); mining.kick = Math.max(mining.kick, m.bomb === 'mega' ? 1 : 0.6); }
      else if (m.boom) addFloat(MINE_ORIGIN.x + m.broken[0][0], MH + 1, MINE_ORIGIN.z + m.broken[0][2], '💥 EXPLOSIVE!', '#fb923c');
      if (m.tnt) for (const [tx, ty, tz] of m.tnt) { fxFlash(tx + 0.5, ty + 0.5, tz + 0.5, 0xef4444, 2.6, 0.45); fxRing(tx + 0.5, ty + 0.6, tz + 0.5, 0xfca5a5, 4, 0.5); }
      if (m.tnt) { sfx('stomp'); mining.kick = Math.max(mining.kick, 0.8); addFloat(MINE_ORIGIN.x + m.tnt[0][0], m.tnt[0][1] + 2, MINE_ORIGIN.z + m.tnt[0][2], m.tnt.length > 1 ? `🧨 CHAIN x${m.tnt.length}!` : '🧨 TNT!', '#f87171'); }
      if (m.crystal) { addFloat(MINE_ORIGIN.x + hx0, hy0 + 1.4, MINE_ORIGIN.z + hz0, `💠 +${fmt(m.crystal)} Shards`, '#5eead4'); sfx('gem'); }
      if (m.treasure) { addFloat(MINE_ORIGIN.x + hx0, hy0 + 1.9, MINE_ORIGIN.z + hz0, `🎁 Treasure! +${fmt(m.treasure)} Shards${m.tkey ? " + ⛏️ key" : ''}`, '#fbbf24'); sfx('lucky'); }
      if (m.pouch) { addFloat(MINE_ORIGIN.x + hx0, hy0 + 1.6, MINE_ORIGIN.z + hz0, `👝 +${fmt(m.pouch)} Shards`, '#a5f3fc'); sfx('cash'); }
      if (m.key) { addFloat(MINE_ORIGIN.x + hx0, hy0 + 2.1, MINE_ORIGIN.z + hz0, "🗝️ Miner's key!", '#fde68a'); sfx('lucky'); }
      if (m.lucky) { addFloat(MINE_ORIGIN.x + m.broken[0][0], MH + 1.5, MINE_ORIGIN.z + m.broken[0][2], `🍀 ${m.lucky}`, '#ffcc00'); sfx('lucky'); }
      if (m.boom && !m.proc) { sfx('break'); mining.kick = Math.max(mining.kick, 0.7); }
      break;
    }
    case 'levelUp':
      sfx('level'); $('luNum').textContent = m.level; $('luReward').textContent = `+$${fmt(m.cash)}${m.key ? ` · ${G.CRATES[m.key].icon} ${G.CRATES[m.key].name} key` : ''}`;
      { const lu = $('levelUp'); lu.classList.add('hidden'); void lu.offsetWidth; lu.classList.remove('hidden'); clearTimeout(lu._t); lu._t = setTimeout(() => lu.classList.add('hidden'), 2600); }
      if (myView) burstWorld(S.x, S.y, '#c4b5fd', 30);
      break;
    case 'runeGot': runePop(`${m.r.lv >= 4 ? '🌟 ' : ''}A rune!`, m.r, m.r.lv >= 4 ? 'rare' : ''); break;
    case 'runeRes': if (m.out === 'success') runePop('✨ Socketed!', m.r, 'rare'); break;
    case 'crate': crateResult(m); break;
    case 'crateAll': crateAllResult(m.sum); break;
    case 'guilds': guildData = m; if (modalKind === 'guild') renderModal(); break;
    case 'bt': case 'bsmFloor': case 'bsmShot': case 'bsmOuch': case 'bsmDodge': case 'bsmClear': case 'bsmDown': case 'bsmPos': case 'bsmKey': case 'bsmBoom': case 'bsmElite': case 'bsmGo': case 'mineRush':
    case 'bsmTel': case 'bsmPool': case 'bsmFx': case 'bsmPhase': case 'bsmPull': case 'bsmSlow': case 'bsmTier': bsmMsg(m); break;
    case 'bsmAugState':
      if (S.me) { S.me.bsmAug = m.bsmAug; if (S.me.bsm && m.scrap !== undefined) S.me.bsm.scrap = m.scrap; }
      BSM.augEffects = m.effects || (window.BSM_AUG ? window.BSM_AUG.activeAugEffects(m.bsmAug) : null);
      BSM.strikeReady = !!m.strikeReady;
      BSM.strikeCd = m.strikeCooldownLeft || 0;
      BSM.strikeCdAt = performance.now();
      if (S.inBsm) updateBsmHud();
      if (modalKind === 'armory' && armoryTab === 'aug') liveRefresh();
      break;
    case 'bossAlert': if (m.on) { sfx('boss'); S.bossAlert = true; updateBossBar(); } break;
    case 'bossMe': S.bme = { ...m, at: performance.now() }; break;
    case 'bossKO': if (S.boss) addFloat(bossView.pos.x, 10.5, bossView.pos.y, `💀 ${m.n} knocked out · Titan +${fmt(m.heal)} HP`, '#f87171'); if (m.id && m.id !== S.myId) (S.bDowns || (S.bDowns = {}))[m.id] = { x: m.x, y: m.y, n: m.n, until: performance.now() + (m.ms || 12000) }; break;
    case 'bossUp': if (S.bDowns && S.bDowns[m.id]) { const d0 = S.bDowns[m.id]; delete S.bDowns[m.id]; if (m.by) { addFloat(d0.x, 2.6, d0.y, `💚 ${m.by} revived ${m.n}`, '#4ade80'); sfx('quest', { x: d0.x, z: d0.y }); } } else if (m.id === S.myId && m.by) sfx('quest'); break;   /* T19 revives */
    case 'bossRev': S.bRevving = m.id ? { id: m.id, at: performance.now(), ms: m.ms || G.BOSS.reviveMs } : null; break;
    case 'bossFx': if (S.boss) { if (m.k === 'throw') bossThrows.push({ x0: m.x, y0: m.y, t0: performance.now() }); else { burstWorld(bossView.pos.x, bossView.pos.y, m.k === 'heavy' ? '#f97316' : '#fde047', m.k === 'heavy' ? 30 : 18, 0.3); sfx('stomp', { x: bossView.pos.x, z: bossView.pos.y }); } } break;
    case 'boss':
      if (!m.boss) { S.boss = null; S.bossAlert = false; S.bme = null; if (m.defeated) { sfx('win'); } if (m.lost) { toast('🤖 The Titan WON this time. No rewards. Work together and keep your HP up next time!', 'err'); sfx('error'); } updateBossBar(); bossView.group.visible = false; break; }
      S.boss = m.boss; S.bossSeen = performance.now(); S.bossAlert = true; updateBossBar(); break;
    case 'bossStomp': S.stomp = { at: performance.now() + m.warn, r: m.r, warn: m.warn }; sfx('boss'); break;
    case 'bossCharge': { const now = performance.now(); S.bCharge = { ...m, at: now + m.warn, len: Math.hypot(m.x1 - m.x0, m.y1 - m.y0) }; sfx('boss'); break; }
    case 'bossRain': S.bRain = { spots: m.spots, r: m.r, warn: m.warn, at: performance.now() + m.warn, played: false }; break;
    case 'bossDaze': S.bDaze = performance.now() + m.ms; if (S.boss) addFloat(bossView.pos.x, 9.5, bossView.pos.y, m.stag ? '😵 STAGGERED! ×2 damage' : '💥 WEAK POINT! ×2 damage', '#fde047'); sfx('lucky'); break;
    case 'bossRage': if (S.boss) addFloat(bossView.pos.x, 10, bossView.pos.y, '🔥 ENRAGED!', '#f87171'); sfx('boss'); break;
    case 'bossDodge': S.bCombo = { n: m.combo, at: performance.now() }; addFloat(S.x, 2.6, S.y, '✨ PERFECT DODGE +3', '#a5f3fc'); sfx('lucky'); break;
    case 'bossHit': {
      const bx = S.boss ? bossView.pos.x : S.x, by = S.boss ? bossView.pos.y : S.y; bossView.flash = 0.18;
      addFloat(bx + (Math.random() - 0.5) * 2, 4 + Math.random() * 1.5, by, `${m.k === 'heavy' ? '🔨 ' : m.k === 'air' ? '⬇️ ' : m.k === 'throw' ? '🔩 ' : ''}${m.back ? 'BACKSTAB ' : ''}${m.weak ? '💥 ' : ''}${m.crit ? 'CRIT ' : ''}-${fmt(m.dmg)}`, m.weak ? '#fb923c' : m.crit ? '#fde047' : '#fca5a5');
      S.bCombo = { n: m.combo || 1, at: performance.now() }; break;
    }
  }
}
// ---------- world boss view ----------
const bossView = { group: new THREE.Group(), flash: 0 };
{
  const g = bossView.group, metal = std('#64748b', { metal: 0.8, rough: 0.35 }), dark = std('#1f2937', { metal: 0.7, rough: 0.4 }), rust = std('#9a3412', { metal: 0.5, rough: 0.7 });
  const torso = new THREE.Mesh(box(4, 4.4, 3), metal); torso.position.y = 5.2; const belly = new THREE.Mesh(box(3.2, 1.2, 3.2), rust); belly.position.y = 3.2;
  const head = new THREE.Mesh(box(2.4, 1.8, 2.2), dark); head.position.y = 8.3; const eye = new THREE.Mesh(box(1.6, 0.35, 0.2), glow('#ff2244', 5)); eye.position.set(0, 8.4, 1.12);
  const legs = [-1.1, 1.1].map((x) => { const l = new THREE.Mesh(box(1.2, 3.2, 1.4), dark); l.position.set(x, 1.6, 0); return l; });
  const arms = [-2.6, 2.6].map((x) => { const a = new THREE.Group(); const up = new THREE.Mesh(box(1.1, 3.4, 1.1), metal); up.position.y = -1.6; const fist = new THREE.Mesh(box(1.6, 1.4, 1.6), rust); fist.position.y = -3.6; a.add(up, fist); a.position.set(x, 6.8, 0); return a; });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), glow('#f97316', 4)); core.position.set(0, 5.4, 1.55);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), decal(new THREE.MeshBasicMaterial({ color: 0xff2244, transparent: true, opacity: 0.6, side: THREE.DoubleSide }))); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; ring.visible = false;
  for (const o of [torso, belly, head, ...legs]) o.castShadow = true;
  g.add(torso, belly, head, eye, core, ring, ...legs, ...arms);
  core.material = core.material.clone(); eye.material = eye.material.clone();
  const stars = new THREE.Group(); for (let i = 0; i < 5; i++) { const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), glow('#fde047', 4)); st.position.set(Math.cos(i * 1.2566) * 1.7, 0, Math.sin(i * 1.2566) * 1.7); stars.add(st); } stars.position.y = 9.9; stars.visible = false; g.add(stars);
  Object.assign(bossView, { arms, ring, core, torso, eye, stars, pos: { x: 0, y: 0 } }); g.visible = false; worldRoot.add(g);
  // telegraphs live in the world (not on the boss): the charge lane and the scrap-rain circles
  const red = (o) => decal(new THREE.MeshBasicMaterial({ color: 0xff2244, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false }));
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), red(0.35)); lane.rotation.x = -Math.PI / 2; lane.position.y = 0.1; lane.visible = false;
  const laneG = new THREE.Group(); laneG.add(lane); worldRoot.add(laneG);
  const rain = []; for (let i = 0; i < 8; i++) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), red(0.25)); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.1;
    const edge = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), red(0.8)); edge.rotation.x = -Math.PI / 2; edge.position.y = 0.13;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7), std('#57534e', { metal: 0.6, rough: 0.5 })); rock.castShadow = true;
    const grp = new THREE.Group(); grp.add(disc, edge, rock); grp.visible = false; worldRoot.add(grp); rain.push({ grp, disc, edge, rock });
  }
  const scrapMat = std('#a8a29e', { metal: 0.7, rough: 0.4 }), scraps = []; for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35), scrapMat); m.castShadow = true; m.visible = false; worldRoot.add(m); scraps.push(m); }
  const thrown = []; for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3), glow('#fbbf24', 2)); m.visible = false; worldRoot.add(m); thrown.push(m); }
  Object.assign(bossView, { laneG, lane, rain, scraps, thrown });
  bossView.downs = []; for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.05, 40), glowDecal('#22c55e', 2)); m.rotation.x = -Math.PI / 2; m.position.y = 0.17; m.visible = false; worldRoot.add(m); bossView.downs.push(m); }   /* T19: green ring under a KO'd teammate */
}
const bossThrows = [];
// Dodge roll (R in the world): a quick dash with a moment of invulnerability against boss attacks
function dodgeRoll() {
  const now = performance.now();
  if ((S.inMine && !S.inBsm) || !S.connected || S.map || modalKind || S.rag || (S.me && S.me.stunLeft > 0) || now - (S.dodgeAt || 0) < (S.inBsm && S.me ? G.bsmDodgeCd(S.me.bsm) : G.BOSS.dodgeCd)) return;
  let [f, r] = moveFR();
  if (!f && !r) f = 1;
  const yaw = S.cam.yaw; let vx = -Math.sin(yaw) * f + Math.cos(yaw) * r, vz = -Math.cos(yaw) * f - Math.sin(yaw) * r; const l = Math.hypot(vx, vz) || 1;
  const sp = (G.BOSS.dodgeDist * 0.85) / 0.22;
  S.dodgeAt = now; S.dash = { until: now + 220, vx: (vx / l) * sp, vy: (vz / l) * sp }; send({ t: 'dodge' }); sfx('jump');
}
function updateBossBar() {
  const bar = $('bossBar'), b = S.boss;
  bar.classList.toggle('hidden', !S.bossAlert || S.inMine);
  if (b) { $('bossFill').style.width = `${Math.max(0, (b.hp / b.max) * 100)}%`; $('bossInfo').textContent = `${fmt(Math.max(0, b.hp))} HP · ${b.fighters} fighting · ${Math.ceil(b.left / 1000)}s left${b.st ? ` · 😵 stagger ${b.st}%` : ''}`; }
  else $('bossInfo').textContent = 'is attacking the Capital!';
  const near = b && dist(S.x, S.y, b.x, b.y) < 60; $('bossGo').classList.toggle('hidden', !!near);
}
$('bossGo').onclick = () => { send({ t: 'travel', to: 0 }); $('bossGo').blur(); };
// ---------- crates ----------
let guildData = null, crateSpin = null;
function crateAllResult(sum) {
  const win = document.getElementById('crateWin');
  // group identical rewards: "⚡ Overdrive (20m) x3"
  const counts = new Map(); for (const it of sum.items) { const e = counts.get(it.label) || { ...it, n: 0 }; e.n++; counts.set(it.label, e); }
  const parts = [...(sum.cash ? [{ label: `💵 $${fmt(sum.cash)}`, rarity: 'common', n: 1 }] : []), ...(sum.shards ? [{ label: `💠 ${fmt(sum.shards)} Shards`, rarity: 'common', n: 1 }] : []), ...(sum.mxp ? [{ label: `⛏️ ${fmt(sum.mxp)} Mining XP`, rarity: 'rare', n: 1 }] : []), ...(sum.scrap ? [{ label: `🔩 ${fmt(sum.scrap)} Scrap`, rarity: 'common', n: 1 }] : []), ...(sum.xp ? [{ label: `✨ ${fmt(sum.xp)} XP`, rarity: 'common', n: 1 }] : []), ...(sum.cxp ? [{ label: `⚔️ ${fmt(sum.cxp)} Combat XP`, rarity: 'uncommon', n: 1 }] : []), ...counts.values()];
  sfx('chest'); toast(`🎁 Opened ${sum.opened} crate${sum.opened > 1 ? 's' : ''}!`, 'good');
  if (!win) return;
  win.innerHTML = '';
  win.append(el('div', {}, `🎁 Opened ${sum.opened} crate${sum.opened > 1 ? 's' : ''}`), el('div', { class: 'crate-sum' }, ...parts.map((x) => el('span', { class: `reel-item ${x.rarity || 'common'}` }, x.label + (x.n > 1 ? ` ×${x.n}` : '')))));
  const strip = document.querySelector('.reel-strip'); if (strip) { strip.innerHTML = ''; strip.style.transform = ''; }
}
function crateResult(m) {
  if (m.reward.bonus) toast('👑 Streak bonus! +1 Legendary key', 'good');
  sfx('chest');
  const reel = document.querySelector('.reel-strip'); if (!reel) { toast(`${G.CRATES[m.kind].icon} ${m.reward.label}`, 'good'); return; }
  const box = reel.parentElement, skipBtn = document.getElementById('crateSkip'), winEl = document.getElementById('crateWin');
  if (box) box.className = 'reel spinning';
  if (winEl) winEl.textContent = '✨ Rolling…';
  reel.innerHTML = ''; const N = 40, WIN = 34;
  for (let i = 0; i < N; i++) {
    const it = document.createElement('div');
    if (i === WIN) { it.className = `reel-item ${m.reward.rarity || 'common'}`; it.textContent = m.reward.label; }
    else { const e = G.rollPool(m.kind, Math.random, S.me); it.className = 'reel-item ' + e.r; it.textContent = e.n; }
    reel.append(it);
  }
  const target = WIN * 128 + 60 - box.clientWidth / 2 + (Math.random() - 0.5) * 44;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  crateSpin = { start: performance.now(), dur: reduced ? 320 : 4200, target, last: 0, reward: m.reward, reel, box, reduced };
  if (skipBtn) { skipBtn.classList.toggle('hidden', reduced); skipBtn.onclick = () => finishCrate(); }
}
function finishCrate() {
  if (!crateSpin) return;
  const c = crateSpin; crateSpin = null;
  c.reel.style.transform = `translateX(${-c.target}px)`;
  const rar = c.reward.rarity || 'common';
  if (c.box) c.box.className = `reel win-${rar}`;
  const skipBtn = document.getElementById('crateSkip'); if (skipBtn) skipBtn.classList.add('hidden');
  sfx(rar === 'legendary' || rar === 'mythic' ? 'achievement' : rar === 'epic' ? 'lucky' : 'win');
  toast(`🎁 You won: ${c.reward.label}`, 'good');
  const r = document.getElementById('crateWin'); if (r) r.textContent = `✨ You won: ${c.reward.label}`;
}
function tickCrate() {
  if (!crateSpin) return; const c = crateSpin;
  const f = Math.min(1, (performance.now() - c.start) / c.dur);
  if (c.reduced) { c.reel.style.transform = `translateX(${-c.target}px)`; if (f >= 1) finishCrate(); return; }
  const e = 1 - Math.pow(1 - f, 4), x = c.target * e;
  c.reel.style.transform = `translateX(${-x}px)`;
  const idx = Math.floor((x + 60) / 128); if (idx !== c.last) { c.last = idx; sfx('reel'); }
  if (f >= 1) finishCrate();
}
// B26: VIP reveal build-up (brief anticipation -> rarity flash/chime, click to skip, reduced-motion safe)
let vipRevEl = null, vipRevTimers = [];
function showVipReveal(m) {
  for (const id of vipRevTimers) clearTimeout(id); vipRevTimers = [];
  if (vipRevEl) { vipRevEl.remove(); vipRevEl = null; }
  const T = (G.VIP && G.VIP.TYPES && G.VIP.TYPES[m.k]) || { icon: '🎩', name: 'VIP Visitor', col: '#fbbf24' };
  const col = m.big ? '#f472b6' : (T.col || '#fbbf24'), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pop = el('div', { class: 'reveal-pop' + (reduced ? '' : ' charging'), style: `--rc:${col}`, title: 'Click to skip / close' });
  const tag = el('div', { class: 'rp-tag' }, reduced ? `${T.icon} ${T.name} Reward` : `${T.icon} ${T.name} is appraising…`);
  const main = el('div', { class: 'rp-main' }, reduced ? (m.text || `${T.name}!`) : '✨ Unsealing VIP Bonus…');
  const sub = el('div', { class: 'rp-sub' }, 'Click to dismiss');
  pop.append(tag, main, sub);
  const close = () => { for (const id of vipRevTimers) clearTimeout(id); vipRevTimers = []; pop.classList.remove('on'); setTimeout(() => pop.remove(), 180); if (vipRevEl === pop) vipRevEl = null; };
  let revealed = reduced;
  const reveal = () => {
    if (revealed) return; revealed = true;
    pop.classList.remove('charging');
    tag.textContent = m.big ? `🌟 JACKPOT · ${T.icon} ${T.name}` : `${T.icon} ${T.name} Reward`;
    main.textContent = m.text || `${T.name} bonus!`;
    sfx(m.big ? 'achievement' : 'gem');
  };
  pop.onclick = () => { if (!revealed) reveal(); else close(); };
  document.body.append(pop); vipRevEl = pop;
  requestAnimationFrame(() => pop.classList.add('on'));
  if (!reduced) vipRevTimers.push(setTimeout(reveal, 550));
  vipRevTimers.push(setTimeout(close, reduced ? 3200 : 4200));
}
// ---------- world particle bursts & trails ----------
const wparts = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }), 900);
wparts.setColorAt(0, new THREE.Color()); wparts.count = 0; wparts.frustumCulled = false; worldRoot.add(wparts);
const wplist = [], _ps = new THREE.Vector3();
function burstWorld(x, y, color, n = 16, h = 1) { for (let i = 0; i < n; i++) wplist.push({ x, y: h, z: y, vx: (Math.random() - 0.5) * 6, vy: 2 + Math.random() * 5, vz: (Math.random() - 0.5) * 6, t: 0, life: 1, c: new THREE.Color(color), g: 9 }); while (wplist.length > 900) wplist.shift(); }
function trailPuff(x, y, def, t, y0 = 0) {
  if (!def || !def.col) return;
  const rainbow = def.col === 'rainbow' || def.anim === 'rainbow';
  const c = rainbow ? new THREE.Color().setHSL((t * 0.5 + Math.random() * 0.25) % 1, 1, 0.6) : new THREE.Color(def.col);
  const anim = def.anim || '';
  const p = { x: x + (Math.random() - 0.5) * 0.4, y: y0 + 0.3 + Math.random() * 0.5, z: y + (Math.random() - 0.5) * 0.4, vx: 0, vy: def.id === 'trail_flame' ? 1.5 : 0.6, vz: 0, t: 0, life: 0.9, c, g: def.id === 'trail_coins' ? 4 : 0 };
  if (anim === 'rise') { p.vy = 1.2 + Math.random() * 1.2; p.life = 1.2; }
  else if (anim === 'fall') { p.y = y0 + 1.7 + Math.random() * 0.6; p.vy = -0.3 - Math.random() * 0.4; p.g = 2.2; p.life = 1.4; }
  else if (anim === 'confetti') { p.vx = (Math.random() - 0.5) * 2.4; p.vz = (Math.random() - 0.5) * 2.4; p.vy = 1.4 + Math.random(); p.g = 5.5; p.life = 1.3; }
  wplist.push(p);
}
function tickWorldParticles(dt, t) {
  let n = 0;
  for (let i = wplist.length - 1; i >= 0; i--) { const p = wplist[i]; p.t += dt; if (p.t > p.life) { wplist.splice(i, 1); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt; }
  for (const p of wplist) { const s = 1 - p.t / p.life; _m.makeRotationY(p.t * 8).scale(_ps.setScalar((s + 0.2) * (p.sz || 1))); _m.setPosition(p.x, p.y, p.z); wparts.setMatrixAt(n, _m); wparts.setColorAt(n, p.c); n++; }
  flushInst(wparts, n);
}
function setChunk(d) {
  const ex = S.chunks.get(d.k);
  if (ex) ex.setData(d); else S.chunks.set(d.k, new ChunkView(d));
  // refresh neighbour borders when ownership changes
  const [cx, cy] = G.parseCk(d.k);
  for (const [dx, dy] of G.DIRS) { const n = S.chunks.get(G.ck(cx + dx, cy + dy)); if (n && n.owner && d.owner && n.owner.id === d.owner.id && !ex) n.setData(n.data, true); }
}
// ---------- 4. Export Docks: coins pop; drops, sales and belt rattle are heard by distance (public/sfx.js near sounds) ----------
let MACHINE_LOD = 48, SHELL_LOD = 110, LINE_VIS_DIST = 48;   // set by the View distance option (VIEW_BASE)
// Far-away towers are one block with a window texture (lit at night), tinted per floor set
const FAR_TEX = (() => { const t = canvasTex(32, 32, (g, w, h) => { g.fillStyle = '#1b2433'; g.fillRect(0, 0, w, h); g.fillStyle = '#9fc4e8'; g.fillRect(2, 6, w - 4, 20); g.fillStyle = '#e2e8f0'; g.fillRect(0, h - 3, w, 3); }); t.userData.keep = true; return t; })();
const FAR_EMIS = (() => { const t = canvasTex(32, 32, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffcf87'; for (let x = 3; x < w - 4; x += 7) g.fillRect(x, 9, 4, 13); }); t.userData.keep = true; return t; })();
const _farMats = new Map();
function farShellMat(set) {
  let m = _farMats.get(set); if (m) return m;
  const es = G.ERA_SETS[Math.min(set, G.ERA_SETS.length - 1)];
  m = keep(new THREE.MeshStandardMaterial({ map: FAR_TEX, color: new THREE.Color(es.glass || '#a5d8ff').lerp(new THREE.Color('#ffffff'), 0.4), emissiveMap: FAR_EMIS, emissive: 0xffffff, emissiveIntensity: 0.15, roughness: 0.3, metalness: 0.4 }));
  _farMats.set(set, m); return m;
}
/* 💰 value tier 0..6 of a line (R28): higher in the tower = worth more = brighter ore, more/bigger dock coins, a higher ka-ching */
function lineTier(f, slot) { return Math.min(6, Math.floor(Math.log2(1 + ((f || 0) + (slot || 0) / 10) / 4))); }
const GILD_SPARK = new THREE.Color('#fffbe6');
const hashK = (k, seed) => { const x = Math.sin(k * 12.9898 + seed * 78.233) * 43758.5453; return x - Math.floor(x); };
// Every line drops ore at its rate and the belts carry it at their speed, so where each piece of ore is right now follows
// from the clock alone: ore k left the hopper at k/rate seconds. Everyone sees the same ore in the same place, and the
// server never has to send it. Arrivals at a dock in your tower (on your floor) pop coins and ding.
function renderLineItems(now, t, dt) {
  const counts = {}; for (const k in itemPools) counts[k] = 0;
  const sec = Date.now() / 1000, FH = G.TOWER.FH, cam = camera.position;
  // line sounds: only the floor you're standing on in the tower you're in; each frame plays just the nearest drop and the nearest sale
  let nearDrop = null, nearDock = null, belt = 0; const hear = (cur, x, z, extra) => { const g = audioFx.nearGain(Math.hypot(x - S.x, z - S.y)); return g > 0.01 && (!cur || g > cur.g) ? { g, x, z, ...extra } : cur; };
  for (const cv of S.chunks.values()) {
    if (!cv.vlines || !cv.vlines.length || !cv.foot || cv.near === false) continue;
    if (padOwned(cv.owner)) continue;   // 🏭 Phase 6: real tower uses pad-built floors instead of legacy lines
    const inside = S.towerChunk === cv.k, dx = cv.foot.x0 + 12 - cam.x, dz = cv.foot.y0 + 12 - cam.z;
    if (!inside && dx * dx + dz * dz > LINE_VIS_DIST * LINE_VIS_DIST) continue;
    const [f0, f1] = cv.visibleFloors(), mine = cv.owner && cv.owner.id === S.myId, od = mine && S.me && S.me.boosts ? G.boostMult(Object.fromEntries(Object.keys(S.me.boosts).map((k) => [k, Infinity])), 'prod') : 1;
    for (const L of cv.vlines) {
      if (L.f < f0 || L.f > f1) { L.lastArr = undefined; continue; }
      const rate = Math.min(L.rate * od, L.cap), T = L.len / L.speed, shape = ITEM_SHAPE[L.t], pool = itemPools[shape], y0 = L.f * FH + 0.34, col = L.col || (L.col = ITEM_COLOR[L.t].clone().multiplyScalar(1 + 0.07 * (L.vt || 0)));
      const kEnd = Math.floor(sec * rate), kStart = Math.max(Math.floor((sec - T) * rate) + 1, kEnd - 40);
      for (let k = kStart; k <= kEnd; k++) {
        const n = counts[shape]; if (n >= pool.instanceMatrix.count) break;
        const d = (sec - k / rate) * L.speed, gild = hashK(k, L.seed) < L.gildP, up = L.upAt.some((i) => d >= i);
        const x = L.x0 + 0.7 + d, h = d < 0.6 ? 0.95 * (1 - d / 0.6) * (1 - d / 0.6) : 0;
        _m.makeRotationY(t * 1.5 + x); if (gild) _m.scale(GILD_SCALE); _m.setPosition(x, y0 + h + (gild ? Math.sin(t * 6 + x) * 0.04 : 0), L.y + 0.5); pool.setMatrixAt(n, _m);
        pool.setColorAt(n, gild || up ? _gc.copy(col).lerp(GILD_COLOR, gild ? 0.55 + Math.sin(t * 8 + x) * 0.2 : 0.25) : col); counts[shape] = n + 1;
        if (gild && wplist.length < 700 && Math.random() < dt * 4) wplist.push({ x: x + (Math.random() - 0.5) * 0.2, y: L.f * FH + 0.5, z: L.y + 0.5 + (Math.random() - 0.5) * 0.2, vx: 0, vy: 0.7, vz: 0, t: 0, life: 0.5, c: GILD_COLOR, g: 0 });
      }
      if (inside && L.f === S.f && !S.inMine) {
        const arr = Math.floor((sec - T) * rate), dockX = L.x0 + G.LINES.LEN - 0.5, ly = L.y + 0.5;
        if (L.lastArr !== undefined && arr > L.lastArr) { const gd = hashK(arr, L.seed) < L.gildP; if (mine) dockPop({ x: dockX, y: ly, f: L.f, mine: true, vt: L.vt, gild: gd }, now); nearDock = hear(nearDock, dockX, ly, { gild: gd, vt: L.vt }); }
        if (L.lastK !== undefined && kEnd > L.lastK) nearDrop = hear(nearDrop, L.x0 + 0.7, ly);
        L.lastArr = arr; L.lastK = kEnd;
        { const px = Math.max(L.x0, Math.min(L.x0 + G.LINES.LEN, S.x)); belt = Math.max(belt, audioFx.nearGain(Math.hypot(px - S.x, ly - S.y))); }   // the nearest belt sets the rattle
      } else { L.lastArr = undefined; L.lastK = undefined; }
    }
  }
  for (const [k, pool] of Object.entries(itemPools)) flushInst(pool, counts[k]);
  if (nearDrop) sfx('drop', { x: nearDrop.x, z: nearDrop.z, near: true });
  if (nearDock) sfx(nearDock.gild ? 'dockGild' : 'dock', { x: nearDock.x, z: nearDock.z, near: true, tier: nearDock.vt });
  ambState.belt = belt;
}
function dockPop(it, now) {
  if (!it.mine || S.inMine) return;
  const h = (it.f || 0) * G.TOWER.FH + 0.7, vt = it.vt || 0, sz = 1 + 0.1 * vt;   /* richer lines pop more, bigger, higher coins; gilded ore adds a white sparkle */
  for (let i = 0; i < 3 + vt; i++) wplist.push({ x: it.x + (Math.random() - 0.5) * 0.3, y: h, z: it.y + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 1.2, vy: 2.2 + 0.25 * vt + Math.random() * 1.5, vz: (Math.random() - 0.5) * 1.2, t: 0, life: 0.7, c: GILD_COLOR, g: 7, sz });
  if (it.gild) for (let i = 0; i < 6; i++) wplist.push({ x: it.x, y: h + 0.2, z: it.y, vx: (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 1.5, vz: (Math.random() - 0.5) * 2, t: 0, life: 0.55, c: GILD_SPARK, g: 1, sz: 0.6 });
  while (wplist.length > 900) wplist.shift();
}
function setEvent(e) { S.event = e; S.eventEnd = e ? performance.now() + e.left : 0; $('event').classList.toggle('hidden', !e); }

// =====================================================================
// Juice (J2-J6, TYCOON-ROADMAP.md): cash roll-up + gold pulse, affordable shimmer, floor-built sweep / lights / beacon, medal gem flight
// =====================================================================
/* Everything here is made lazily (nothing runs at load) and costs nothing while no effect is playing. Common events stay quiet (J11). */
const JUICE = { aff: new Map(), fx: [], cash: {}, pulseAt: -1e9, readyAt: -1e9, geo: null, prev: null };
/* J2: the HUD cash counter eases (out-quad) from what it shows to the new number and lands exactly on it. Pure (tested in Node). */
function cashRoll(tw, target, now) {
  if (tw.to !== target) { const from = tw.v ?? target; tw.from = from; tw.to = target; tw.t0 = now; tw.dur = target < from ? 300 : 900; }
  const k = Math.min(1, (now - tw.t0) / tw.dur), e = 1 - (1 - k) * (1 - k);
  tw.v = k >= 1 ? tw.to : tw.from + (tw.to - tw.from) * e; return tw.v;
}
/* J2: a one-off gain on top of the income stream (vault, rewards, wins…) bigger than 2 s of income (min $100) pulses the counter gold */
function cashPulse(d, income, secs) {
  const extra = d - Math.max(0, income || 0) * Math.min(5, Math.max(0, secs)), now = performance.now();
  if (!(extra > Math.max(100, 2 * (income || 0))) || now - JUICE.pulseAt < 1500) return;
  JUICE.pulseAt = now; const host = document.querySelector('#stats .cash'); if (!host) return;
  host.classList.remove('pulse-gold'); void host.offsetWidth; host.classList.add('pulse-gold');
}
/* J4: true once when `key` flips from not affordable to affordable (seen < 2.5 s ago, at most every 3 s per key). Never constant. */
function juiceAff(key, ok, now, mute) {
  const o = JUICE.aff.get(key), fire = !!(o && !o.ok && ok && !mute && now - o.at < 2500 && now - o.sh > 3000);
  if (o) { o.ok = ok; o.at = now; if (fire) o.sh = now; } else JUICE.aff.set(key, { ok, at: now, sh: -1e9 });   /* no allocation per frame */
  if (JUICE.aff.size > 600) for (const [k, v] of JUICE.aff) if (now - v.at > 10000) JUICE.aff.delete(k);
  if (fire && now - JUICE.readyAt > 2500) { JUICE.readyAt = now; sfx('ready'); }   /* one soft chime for a whole wave of them */
  return fire;
}
function shimmerEl(e) { e.classList.remove('shimmer'); void e.offsetWidth; e.classList.add('shimmer'); setTimeout(() => e.classList.remove('shimmer'), 900); }
/* J4: a few slow sparkles (console buttons) */
const _jv = new THREE.Vector3();
function juiceSpark(x, y, z, col, n) { const c = new THREE.Color(col); for (let i = 0; i < n && wplist.length < 880; i++) wplist.push({ x: x + (Math.random() - 0.5) * 0.2, y, z: z + (Math.random() - 0.5) * 0.2, vx: (Math.random() - 0.5) * 0.8, vy: 0.8 + Math.random() * 0.9, vz: (Math.random() - 0.5) * 0.8, t: 0, life: 0.6, c, g: 1.5, sz: 0.6 }); }
/* J4: Lines menu (B): every button that just became clickable shimmers once */
function juiceLines() {
  const H = LM.H, now = performance.now(); if (!H) return;
  for (const e of [H.buy, H.buyAll, H.maxAll, ...LM.rows.flatMap((r) => [r.drop, r.add, r.max])]) if (juiceAff(e, !e.disabled && e.style.visibility !== 'hidden', now)) shimmerEl(e);
}
// ---------- 3D effects (world coordinates: x = tile x, z = tile y) ----------
function juiceGeo() {
  if (JUICE.geo) return JUICE.geo;
  const N = G.TOWER.size, o = 0.32, L = N + 2 * o + 0.04;   /* the sweep ring sits 32 cm outside the glass (clear of slab edge and posts) */
  return (JUICE.geo = { bandX: keep(new THREE.BoxGeometry(L, 0.32, 0.04)), bandZ: keep(new THREE.BoxGeometry(0.04, 0.32, L)), off: N / 2 + o,
    beam: keep(new THREE.CylinderGeometry(0.55, 0.9, 60, 16, 1, true)), flare: keep(new THREE.IcosahedronGeometry(1.4, 1)) });
}
const juiceMat = (col, k = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
function juiceAdd(obj, dur, tick) { obj.traverse((m) => { m.castShadow = false; m.frustumCulled = false; }); worldRoot.add(obj); JUICE.fx.push({ obj, t0: performance.now(), dur, tick }); }
function juiceTick(now) {
  for (let i = JUICE.fx.length - 1; i >= 0; i--) {
    const e = JUICE.fx[i], k = (now - e.t0) / e.dur;
    if (k >= 1 || !e.obj.parent) { e.obj.removeFromParent(); e.obj.traverse((m) => { if (m.material) m.material.dispose(); }); JUICE.fx.splice(i, 1); if (e.end) e.end(); continue; }
    e.tick(Math.max(0, k), now);
  }
}
const myFoot = () => (S.me && S.me.home ? G.footOf(S.me.home) : null);
/* J5: a floor was built: a light ring sweeps up its glass, its ceiling lights flicker on, a rising chord; every 10th floor a roof beacon */
function juiceFloorBuilt(n, ten) {
  const F = myFoot(); if (!F) return; const FH = G.TOWER.FH, cx = F.x0 + G.TOWER.size / 2, cz = F.y0 + G.TOWER.size / 2, home = S.chunks.get(G.ck(S.me.home[0], S.me.home[1]));
  sfx(ten ? 'floorTen' : 'floorUp');
  if (S.inMine || S.inBsm || S.inPkr) return;
  const inside = home && S.towerChunk === home.k, f = inside ? S.f : n - 1;   /* inside, the floors above are cut away: sweep the floor you're on */
  const Gq = juiceGeo(), ring = new THREE.Group(), mat = juiceMat('#fff3c4');
  for (const s of [-1, 1]) { const a = new THREE.Mesh(Gq.bandX, mat), b = new THREE.Mesh(Gq.bandZ, mat); a.position.set(cx, 0, cz + s * Gq.off); b.position.set(cx + s * Gq.off, 0, cz); ring.add(a, b); }
  juiceAdd(ring, 900, (k) => { ring.position.y = f * FH + 0.3 + (FH - 0.5) * (1 - (1 - k) * (1 - k)); mat.opacity = Math.min(1, k * 6) * (1 - k); });
  if (!inside) {   /* the new floor's ceiling lights: an additive copy of the light strips 4 cm under its ceiling, flickering on, then fading into the real ones */
    const lm = new THREE.MeshBasicMaterial({ map: CEIL_GLOW, color: new THREE.Color('#fff1d6').multiplyScalar(2.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const lit = new THREE.Mesh(CEIL_GEO, lm); lit.position.set(cx, f * FH + FH - 0.125 - 0.04, cz);
    const FLICK = [0, 1, 0, 0, 1, 0, 1, 1, 0, 1];   /* 70 ms steps, then on and fading */
    juiceAdd(lit, 1900, (k, now) => { const s = Math.floor(k * 1900 / 70); lm.opacity = s < FLICK.length ? FLICK[s] : 1 - (k * 1900 - FLICK.length * 70) / (1900 - FLICK.length * 70); });
  }
  if (ten) {   /* 🗼 roof beacon flare: a gold beam and a flash on the roof, seen across the map */
    const top = n * FH + 0.4, bm = juiceMat('#fde047', 1.8), fm = juiceMat('#fff7c2', 2.6), beam = new THREE.Mesh(Gq.beam, bm), flare = new THREE.Mesh(Gq.flare, fm), g = new THREE.Group();
    beam.position.set(cx, top + 30, cz); flare.position.set(cx, top + 1, cz); g.add(beam, flare);
    juiceAdd(g, 3600, (k) => { const a = Math.min(1, k * 8) * (1 - k) * (1 - k); bm.opacity = a * 0.8; fm.opacity = a; beam.scale.set(1 + 0.6 * (1 - k), 1, 1 + 0.6 * (1 - k)); flare.scale.setScalar(0.6 + 1.4 * Math.min(1, k * 5)); });
    burstWorld(cx, cz, '#fde047', 40, top); burstWorld(cx, cz, '#fffbe6', 20, top + 1);
  }
}
/* J6: a medal was earned on floor f (run floor index): gems fly from you (or the floor's centre) to its three wall slots */
function juiceMedal(f, tier) {
  const F = myFoot(), M = G.MEDALS[tier - 1]; if (!F || !M || S.inMine || S.inBsm || S.inPkr) return;
  const FH = G.TOWER.FH, N = G.TOWER.size, cx = F.x0 + N / 2, cz = F.y0 + N / 2, y = f * FH + FH * 0.5, home = S.chunks.get(G.ck(S.me.home[0], S.me.home[1]));
  const here = home && S.towerChunk === home.k && S.f === f, from = here ? new THREE.Vector3(S.x, f * FH + 1.5, S.y) : new THREE.Vector3(cx, f * FH + 1.6, cz);
  const col = new THREE.Color(M.col);
  [[cx, y, F.y0 - 0.95], [F.x0 - 0.95, y, cz], [F.x0 + N + 0.95, y, cz]].forEach(([x, yy, z], i) => {
    const to = new THREE.Vector3(x, yy, z), mid = from.clone().lerp(to, 0.5); mid.y += 2.5;
    const mat = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.8) }), gem = new THREE.Mesh(MEDAL_GEO, mat); gem.position.copy(from); gem.scale.setScalar(0.01);
    const delay = i * 0.12, dur = 1100 + i * 120;
    const fx = { obj: gem, t0: performance.now(), dur, end: () => { burstWorld(x, z, M.col, tier >= 5 ? 26 : 12, yy); burstWorld(x, z, '#fffbe6', tier >= 5 ? 14 : 5, yy); },
      tick: (k) => { const q = Math.max(0, (k * dur / 1000 - delay) / (dur / 1000 - delay)), a = 1 - q;   /* quadratic Bézier from -> mid -> to */
        gem.position.set(a * a * from.x + 2 * a * q * mid.x + q * q * to.x, a * a * from.y + 2 * a * q * mid.y + q * q * to.y, a * a * from.z + 2 * a * q * mid.z + q * q * to.z);
        gem.scale.setScalar(q <= 0 ? 0.01 : 0.35 + 0.35 * Math.sin(q * Math.PI) + 0.3 * q); gem.rotation.y = q * 9;
        if (q > 0 && wplist.length < 800) wplist.push({ x: gem.position.x, y: gem.position.y, z: gem.position.z, vx: 0, vy: 0.2, vz: 0, t: 0, life: 0.45, c: col, g: 0, sz: 0.7 }); } };
    gem.castShadow = false; gem.frustumCulled = false; worldRoot.add(gem); JUICE.fx.push(fx);
  });
}
/* called from updateHUD on every 'me': spots a new floor (J5) and new medals (J6) by comparing with the last one */
function juiceMe(me) {
  const p = JUICE.prev, med = (me.medals || []).slice(); JUICE.prev = { asc: me.asc || 0, floors: me.floors || 1, med };
  if (!p || p.asc !== (me.asc || 0)) return;
  if (me.floors > p.floors) { let ten = false; for (let n = p.floors + 1; n <= me.floors; n++) if (n % 10 === 0) ten = true; juiceFloorBuilt(me.floors, ten); }
  const got = []; for (let f = 0; f < med.length; f++) if ((med[f] | 0) > (p.med[f] | 0)) got.push([f, med[f] | 0]);
  got.sort((a, b) => b[1] - a[1]).slice(0, 2).forEach(([f, t]) => juiceMedal(f, t));   /* a bulk upgrade can finish many floors: fly the best two */
}

// =====================================================================
// HUD
// =====================================================================
const etaText = (s) => (s < 60 ? `${Math.ceil(s)}s` : s < 3600 ? `${Math.ceil(s / 60)}m` : s < 86400 ? `${(s / 3600).toFixed(1)}h` : `${(s / 86400).toFixed(1)}d`);
function updateHUD() {
  const me = S.me; if (!me) return; document.body.classList.toggle('pad-player', !!me.pad);
  $('cash').title = '$' + Math.floor(me.cash).toLocaleString();
  { const v = Math.floor(me.vault || 0), chip = $('chipVault'); if (chip) { chip.classList.toggle('hidden', !(v > 0)); if (v > 0) chip.textContent = `💰 $${fmt(v)} waiting in your ${me.pad ? 'Vault Bay' : 'Core'}`; } }
  { const R = me.raid, full = !!(R && R.crates >= RAID.CRATE_MAX); expUI().badge(me); $('raidDot').classList.toggle('hidden', !full); $('travelDot').classList.toggle('hidden', !(full || (me.exp && me.exp.ready))); }   /* 🧭 FUN-I */
  { const prevCash = S.cashPrev; S.cashPrev = me.cash;   // the counter itself rolls in updateCommon
    if (prevCash !== undefined) { const d = me.cash - prevCash; if (d < -0.5) cashChip(-d, false); else if (d > Math.max(25, prevCash * 0.04)) cashChip(d, true); if (d > 0) cashPulse(d, me.income, (performance.now() - (S.cashPrevAt || 0)) / 1000); } S.cashPrevAt = performance.now(); } setText('income', '$' + fmt(me.income) + '/s'); setText('net', '$' + fmt(me.net));
  { const cap = G.maxFloorsFor(me.asc), row = $('nextFloorRow');
    if (row) { if (me.floors < cap) { const c = G.floorPrice(me, me.floors), have = 0, full = true; setText('nextFloor', `$${fmt(c)}${me.cash < c && me.income > 0 ? ' · ' + etaText((c - me.cash) / me.income) : ''}`); row.style.setProperty('--p', `${Math.round(Math.min(1, full ? me.cash / c : have / G.LINES.PER_FLOOR) * 100)}%`); row.classList.toggle('ready', full && me.cash >= c); setText('nextFloorLbl', full ? `🏗️ Floor ${me.floors + 1}` : `🔒 Floor ${me.floors + 1}`); row.title = full ? '' : `Complete floor ${me.floors}: every line needs a ${G.floorReqText(me.floors - 1)}`; } else { setText('nextFloor', 'Ascend!'); row.classList.add('ready'); setText('nextFloorLbl', '⭐ Set complete'); } } }
  nextGoalHUD(me); discover().hud(me); juiceMe(me);   /* J5 floor built, J6 medals */
  setText('chipStars', `⭐ ${me.stars || 0}`); $('chipStars').classList.toggle('hidden', !(me.stars > 0) && !Object.keys(me.shop || {}).length);
  { const ts = me.towerStar; if (ts) { let sc = $('chipTowerStar'); if (!sc) { sc = el('span', { id: 'chipTowerStar', class: 'chip star-chip', onclick: () => openModal('tower') }); $('chipStars').parentElement.prepend(sc); }
    setText(sc, `${'★'.repeat(ts.s)}${'☆'.repeat(5 - ts.s)} ${ts.s}★`);
    const pt = ts.parts || [0, 0, 0, 0, 0];
    sc.title = `Tower Rating: ${ts.s}/5 ★ (${ts.score}/100)\nFloors ${pt[0]}/25 · Medals ${pt[1]}/25 · Ascensions ${pt[2]}/20 · Style & Modules ${pt[3]}/15 · Likes ${pt[4]}/15` + (ts.s < 5 ? `\nNext ★ at ${ts.next}/100` : '\nMaximum 5★ Landmark!'); } }
  setText('chipRank', `⛏️ ${me.mine.v2 ? (me.mine.v2d || 0) + ' m' + (me.mine.v2pr ? ' P' + me.mine.v2pr : '') : G.RANKS[me.mine.rank] + (me.mine.prestige ? ' P' + me.mine.prestige : '')} · +${Math.round((G.masteryMult(me.mine) - 1) * 100)}% tower`); $('chipRank').title = 'Mine Mastery: the deeper you dig in the Mine, the more your tower sells for';
  { const r = me.pkr, ch = $('chipPkr'); if (ch) { const on = !!(r && (r.stars || r.end)); ch.classList.toggle('hidden', !on); if (on) setText(ch, `🏃 ⭐ ${r.stars} · +${Math.round((G.pkrTowerMult(me) - 1) * 100)}% tower`); } }
  { const bb = me.bsm && me.bsm.best || 0, ch = $('chipBsm'); if (ch) { ch.classList.toggle('hidden', !bb); setText(ch, `🔫 B${bb} · +${Math.round((G.bsmTowerMult(me) - 1) * 100)}% tower`); } }
  $('lvlBadge').textContent = me.level; $('xpFill').style.width = `${Math.min(100, (me.xp / me.xpNext) * 100)}%`; $('xpText').textContent = `Level ${me.level} · ${fmt(me.xp)} / ${fmt(me.xpNext)} XP`;
  const keys = me.keys.common + me.keys.rare + me.keys.legendary;
  $('chipKeys').classList.toggle('hidden', !keys); $('chipKeys').textContent = `🔑 ${keys} key${keys > 1 ? 's' : ''}`; $('crateDot').classList.toggle('hidden', !keys);
  { const stored = Object.values(me.boostInv || {}).reduce((a, n) => a + n, 0), tipMs = me.social && me.social.tipBoostUntil > Date.now() ? me.social.tipBoostUntil - Date.now() : 0;
    setHTML('boostChips', Object.entries(me.boosts).map(([k, ms]) => `<span class="chip on" data-boosts="1">${G.BOOSTS[k].icon} ${escHTML(G.BOOSTS[k].name)} ${Math.ceil(ms / 60000)}m</span>`).join('') + (tipMs > 0 ? `<span class="chip on tip-chip" title="Tipped tower boost: +25% ore value!">💡 Tipped +25% ${Math.ceil(tipMs / 60000)}m</span>` : '') + (stored ? `<span class="chip boostinv" data-boosts="1">🚀 ${stored} boost${stored > 1 ? 's' : ''} ready · C</span>` : '')); }
  if (S.inMine || S.inBsm || S.inPkr) hideVisitorBar();
  if (modalKind === 'boosts') liveRefresh();
  if (modalKind === 'crates') {   // keep the crate buttons' key counts live
    updateCrateProgress(me);
    for (const k of Object.keys(G.CRATES)) { const b = document.getElementById('open_' + k); if (b && !crateSpin) { b.textContent = `Open (${me.keys[k] || 0})`; b.disabled = !(me.keys[k] > 0); } const kt = document.getElementById('keys_' + k); if (kt) kt.textContent = `Keys: ${me.keys[k] || 0}`; }
    const total = Object.values(me.keys).reduce((a, n) => a + (n || 0), 0), ob = document.getElementById('openAll');
    if (ob) { ob.textContent = total ? `🎁 Open all (${total} key${total > 1 ? 's' : ''})` : '🎁 Open all'; ob.disabled = !total; }
  }
  { const q = G.QUESTS[me.quest], dq = (me.daily && me.daily.quests) || [];   /* 📜 Goals (J): a dot on the toolbar button while there is an objective you have not looked at */
    $('goalDot').classList.toggle('hidden', !q || modalKind === 'goals' || store.get('ct3_goalSeen') === String(me.quest));
    if (modalKind === 'goals' && S.goalKey !== me.quest + ':' + dq.map((x) => x.done ? 1 : 0).join('')) renderModal(); }
  $('banner').classList.add('hidden');
  $('stun').classList.toggle('hidden', !(me.stunLeft > 0));
  // mine panel
  const M = me.mine, cap = G.bpCap(M), used = Object.values(M.bp).reduce((a, n) => a + n, 0);
  $('mpRank').textContent = G.RANKS[M.rank]; setText('mpTheme', `${G.mineTheme(M.rank).name} Mine`); $('mpPrestige').textContent = M.prestige ? `🌟 P${M.prestige} · ${G.prestigeTier(M.prestige)}` : 'Rank ' + G.RANKS[M.rank];
  { const top = M.rank >= 25, need = top ? G.prestigeCost(M.prestige) : G.rankCost(M.rank, M.prestige), have = M.shards || 0, q = G.rankQuota(M.rank, M.prestige), rq = M.rq || 0;   /* Shards AND the ⛏️ rank quota (blocks mined at this rank) */
    setText('mpNextLbl', top ? '🌟 Prestige' : `⬆️ Rank ${G.RANKS[M.rank + 1]}`); setText('mpNextVal', `💠 ${fmt(have)} / ${fmt(need)} · ⛏️ ${fmt(Math.min(rq, q))} / ${fmt(q)}`); $('mpNextVal').title = 'Ranking up needs the Shards AND that many blocks mined since your last rank-up (extra blocks carry over)';
    $('mpNextFill').style.width = Math.min(100, Math.min(have / need, rq / q) * 100) + '%'; $('mpNextFill').classList.toggle('ready', G.rankReady(M)); }
  $('mpBpRow').classList.toggle('hidden', !!G.prisonLv(me, 'autosell')); $('mpSell').classList.toggle('hidden', !!G.prisonLv(me, 'autosell'));
  { const lv = G.skillLevel(M.xp || 0), a = G.SKILL_XP[lv], b = G.SKILL_XP[Math.min(G.MINING_MAX, lv + 1)]; setText('mpLevel', lv >= G.MINING_MAX ? `${lv} (max)` : `Lv ${lv}`); $('mpLevel').title = `${fmt(M.xp || 0)} / ${fmt(b)} XP`; $('mpLevelFill').style.width = lv >= G.MINING_MAX ? '100%' : `${Math.min(100, ((M.xp - a) / (b - a)) * 100)}%`; }
  $('mpBp').textContent = `${used}/${cap}`; $('mpBpFill').style.width = `${Math.min(100, (used / cap) * 100)}%`; setText('mpShards', fmt(M.shards || 0));
  $('mpMult').textContent = 'x' + fmt(G.mineSellMult(M.rank, M.prestige, G.skillLevel(M.xp || 0)));
  { const C = M.ctr && M.ctr.list, best = C && C.length ? C.reduce((a, x) => (x.prog / x.n > a.prog / a.n ? x : a)) : null; setText('mpCtr', best ? `${Math.min(100, Math.floor((best.prog / best.n) * 100))}% · ${C.length} open` : '—');
    const left = (S.mineRush || 0) - performance.now(); setText('mpRush', left > 0 ? `⚡ ${Math.ceil(left / 1000)} s!` : 'soon'); $('mpRush').classList.toggle('up', left > 0); }
  if (mineBlocks) { let left = 0; for (const v of mineBlocks) if (v) left++; const mined = 1 - left / mineBlocks.length, at = G.MINE.resetAt; setText('mpReset', `${Math.round(mined * 100)}%`); $('mpReset').title = `The mine refills at ${Math.round(at * 100)}% mined`; $('mpResetFill').style.width = Math.min(100, (mined / at) * 100) + '%'; }
  $('mpMax').disabled = M.rank >= 25 || !G.rankReady(M);
  { const b = $('mpRankup'), armed = b.dataset.arm && Date.now() - +b.dataset.arm < 4000; b.textContent = M.rank >= 25 ? (armed ? '⚠️ Again: back to rank A' : '🌟 Prestige') : `⬆️ Rank up`; }
  $('mpRankup').disabled = !G.rankReady(M);
}
$('boostChips').addEventListener('click', (e) => { if (e.target.closest('[data-boosts]')) openModal('boosts'); });
$('mpSell').onclick = () => send({ t: 'mineSell' });
$('chipVault').onclick = () => { if (S.inMine) send({ t: 'leaveMine' }); else send({ t: 'travel', to: 'home' }); toast(S.me && S.me.pad ? '💰 Walk over the gold Vault Bay by your front door on Floor 1 to collect.' : '💰 Walk up to the Tower Core in the middle of your ground floor and press F to collect.', 'info'); };
$('nextFloorRow').onclick = () => openModal('tower');
/* 🎯 Next goal (R8): the cheapest thing left to buy in your tower (a machine level, an Ore Upgrader, a new line or the next floor)
   and how long until you can afford it. The pick walks every machine, so it is redone every 2 s; the ETA updates every HUD tick. */
const NG = { at: 0, g: null };
function nextGoalPick(me) {
  const cv = S.chunks.get(G.ck(me.home[0], me.home[1])); if (!cv || !cv.machines) return NG.g;   /* tower not loaded (mine, far away): keep the last pick */
  const F = G.footOf(me.home), asc = me.asc || 0, lines = new Map(), used = {}; let g = null;
  const take = (cost, text, floor) => { if (cost > 0 && (!g || cost < g.cost)) g = { cost, text, floor }; };
  for (const m of cv.machines) {
    const sl = G.slotAt(F, m.x, m.y); if (!sl) continue; const f = m.f || 0, key = f * 100 + sl.slot, lv = G.levelOf(m);
    let L = lines.get(key); if (!L) lines.set(key, (L = { f, slot: sl.slot, ups: 0, open: 0 }));
    if (m.k === 'upgrader') L.ups++; else if (m.k === 'belt' && G.LINES.UPG_AT.includes(sl.at)) L.open++; else if (m.k === 'dropper' && sl.at === 0) used[f] = (used[f] || 0) + 1;
    if (G.canUpgrade(m.k) && lv < G.maxLevel(m.k)) take(G.upgradeCost(m.k, lv, 0, G.linePos(me.home, m, asc)), `${G.MACHINES[m.k].name} ${G.tierName(m.k, lv + 1)} · F${f + 1}`);
  }
  for (const L of lines.values()) if (L.open) take(G.addonCost(G.absF(asc, L.f) + L.slot / 10, L.ups), `Ore Upgrader · F${L.f + 1}`);
  for (let f = 0; f < (me.floors || 1); f++) if ((used[f] || 0) < G.LINES.PER_FLOOR) take(G.lineCost(G.absF(asc, f), used[f] || 0), `New line · F${f + 1}`);
  if (me.floors < G.maxFloorsFor(me.asc)) take(G.floorPrice(me, me.floors), 'floor', true);
  return g;
}
// ===== Mountain Express (B12/B21/B49)
function ensureFreightCss() {
  if ($('freight-forecast-css')) return;
  const s = el('style', { id: 'freight-forecast-css' }, `
    .freight .routes button, .freight .fr-inspect, .fr-back-btn { min-height: 44px; touch-action: manipulation; }
    .freight .fr-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .freight .fr-badge { font-size: 11px; padding: 2px 7px; border-radius: 999px; background: #0c1d2e; border: 1px solid #5eead4; color: #99f6e4; letter-spacing: .04em; text-transform: uppercase; }
    .freight .fr-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr)); gap: 6px 12px; margin: 8px 0; font-size: 13px; }
    .freight .fr-row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .freight .fr-verdict { font-weight: 700; }
    .freight .fr-verdict.likely { color: #86efac; }
    .freight .fr-verdict.close { color: #fde047; }
    .freight .fr-verdict.short, .freight .fr-verdict.zero { color: #fda4af; }
    .freight .fr-inspect { width: 100%; justify-content: center; align-items: center; text-align: center; margin: 8px 0; border-color: #38bdf8; color: #e0f2fe; font-weight: 600; }
    .freight .fr-opts { display: grid; gap: 6px; margin-top: 8px; }
    .freight .fr-opt { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; padding: 8px 10px; border-radius: 8px; background: #0b1b2b99; border: 1px solid #ffffff22; font-size: 12.5px; }
    .freight .fr-opt b { color: #f8fafc; }
    .freight .fr-opt .fr-delta { text-align: right; font-weight: 600; }
    .freight .fr-opt .fr-meta { grid-column: 1 / -1; color: #cbd5e1; font-size: 11.5px; }
    .freight .fr-warn { margin-top: 6px; padding: 6px 8px; border-radius: 7px; background: #451a0366; border: 1px solid #fbbf2466; color: #fde68a; font-size: 12px; }
    .freight .fr-route-est { font-size: 12px; opacity: .95; }
    .tp-meter { margin: 8px 0; padding: 8px 10px; border-radius: 9px; background: rgba(15, 23, 42, .65); border: 1px solid rgba(148, 163, 184, .25); font-variant-numeric: tabular-nums; }
    .tp-meter.capped { border-color: rgba(251, 191, 36, .6); }
    .tp-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; font-size: 12.5px; margin-bottom: 5px; }
    .tp-bar { height: 8px; border-radius: 999px; background: rgba(148, 163, 184, .2); overflow: hidden; }
    .tp-bar > i { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #38bdf8, #4ade80); }
    .tp-meter.capped .tp-bar > i { background: linear-gradient(90deg, #f59e0b, #ef4444); }
    .tp-tag { font-size: 11px; font-weight: 700; padding: 1px 6px; border-radius: 6px; background: rgba(245, 158, 11, .2); color: #fde68a; }
    .fr-back-bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 8px; padding: 8px 10px; border-radius: 10px; background: #102339; border: 1px solid #478392; color: #efffff; font-size: 13px; }
    @media (max-width: 520px) {
      .freight { padding: 11px; }
      .freight .fr-opt { grid-template-columns: 1fr; }
      .freight .fr-opt .fr-delta { text-align: left; }
    }
    @media (prefers-reduced-motion: reduce) {
      .tp-bar > i { transition: none !important; }
    }
  `);
  document.head.append(s);
}
function clientDrillMult() {
  const me = S.me;
  if (!me) return 1;
  const worksDrill = (S.works && S.works.effects && S.works.effects.drill) || 0;
  const evDrill = S.event && S.event.type === 'overclock' ? 0.5 : 0;
  let od = 1;
  for (const [k, ms] of Object.entries(me.boosts || {})) {
    const b = G.BOOSTS[k];
    if (b && b.stat === 'prod' && ms > 0 && b.mult > od) od = b.mult;
  }
  return (1 + worksDrill + evDrill) * od * (1 + 0.05 * G.shopLv(me, 'drill'));
}
function throughputMeter(tp, label) {
  ensureFreightCss();
  const pct = Math.round((tp.util || 0) * 100);
  const meter = el('div', { class: 'tp-meter' + (tp.capped ? ' capped' : '') },
    el('div', { class: 'tp-top' },
      el('span', {}, label || 'Throughput'),
      el('b', {}, `${tp.eff.toFixed(2)} / ${tp.cap.toFixed(2)} ore/s (${pct}%)`, tp.capped ? el('span', { class: 'tp-tag', style: 'margin-left:6px' }, `⚠ Belt cap −${tp.wasted.toFixed(2)}/s`) : null)),
    el('div', { class: 'tp-bar' }, el('i', { style: `width:${Math.min(100, pct)}%` })));
  if (tp.capped) {
    meter.append(el('div', { class: 'small muted', style: 'margin-top:4px' }, `Dropper outputs ${tp.raw.toFixed(2)} ore/s, limited by ${tp.cap.toFixed(2)} ore/s belt capacity. Upgrade the dropper tier to raise its belt cap.`));
  }
  return meter;
}
function freightLiveLeft(job) {
  if (!job) return 0;
  const baseMs = job.leftMs != null ? job.leftMs : (job.left || 0) * 1000;
  const elapsed = S.freightSyncAt ? Math.max(0, performance.now() - S.freightSyncAt) : 0;
  return Math.max(0, Math.ceil((baseMs - elapsed) / 1000));
}
function freightVerdictText(p) {
  if (!p) return { text: '', cls: '' };
  if (p.status === 'done') return { text: 'Target reached', cls: 'likely' };
  if (p.status === 'zero') return { text: 'No producing line (0 ore/s)', cls: 'zero' };
  if (p.status === 'likely') return { text: `~${Math.max(1, Math.round(p.spareSec))} s spare`, cls: 'likely' };
  if (p.status === 'close') return { text: 'Too close to call', cls: 'close' };
  return { text: `About ${Math.max(1, Math.round(p.shortBy)).toLocaleString()} ore short`, cls: 'short' };
}
function inspectFreightFloor(f, slot, ore) {
  if (f == null || !S.me) return;
  S.freightInspect = { f, slot, ore };
  if (G.shopLv(S.me, 'linesMenu')) {
    linesFloor = f;
    openModal('lines');
  } else {
    if (!S.inMine && !S.inBsm && !S.inPkr && S.f !== f) send({ t: 'elevator', f });
    openModules(f, slot);
    if (configTarget) configTarget.back = 'goals';
  }
}
function tickFreightClock() {
  const job = S.freightJob;
  if (!job || job.local) return;
  const sec = freightLiveLeft(job);
  const row = $('freightRow');
  if (row && !job.result) {
    const b = row.querySelector('b');
    if (b) b.textContent = Math.floor(job.count * 100 / job.target) + '% · ' + freightTime(sec);
  }
  const cd = $('freightCard')?.querySelector('[data-fr-cd]');
  if (cd) cd.textContent = job.result ? 'Next in ' + freightTime(sec) : freightTime(sec) + ' left';
}
function updateFreight(job) {
  S.freightJob = job;
  S.freightSyncAt = performance.now();
  if (!job || job.local || job.result) S.freightInspect = null;
  clearInterval(S.freightTimer);
  if (job && !job.local) S.freightTimer = setInterval(tickFreightClock, 1000);
  let row = $('freightRow');
  if (!row && job && !job.local && !job.result) {
    row = el('div', { id: 'freightRow', class: 'row goal', onclick: () => openModal('goals') });
    $('nextGoalRow').after(row);
  }
  if (row) {
    if (!job || job.local || job.result) row.remove();
    else row.replaceChildren(el('span', {}, '🚂 ' + G.ITEMS[job.ore].name), el('b', {}, Math.floor(job.count * 100 / job.target) + '% · ' + freightTime(freightLiveLeft(job))));
  }
  if (modalKind === 'goals' && $('freightCard')) $('freightCard').replaceWith(freightCard(job));
}
function freightTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}
// ===== Weekly orders. Refresh only while a board is visible.
function weeklyCard() {
  const w = S.weekly, now = performance.now(), panel = el('section',{id:'weeklyOrder'});
  clearTimeout(S.orderTimer);
  const ask = () => {
    if (modalKind !== 'goals' && modalKind !== 'calendar') return;
    if (!S.orderAsk || performance.now()-S.orderAsk>3000) { S.orderAsk=performance.now(); send({t:'weekly'}); }
    S.orderTimer = setTimeout(ask,8000);
  };
  if (!w || now-w.at>7000) ask(); else S.orderTimer=setTimeout(ask,8000);
  if (!w) { panel.textContent='Loading server order…'; return panel; }
  const bonus = w.week % G.WEEK_JOBS.length, left = Math.max(0,w.left-now+w.at), hours=Math.floor(left/3600000);
  const time = hours>=24 ? Math.floor(hours/24)+'d '+hours%24+'h' : hours+'h '+Math.floor(left/60000)%60+'m';
  const tier = G.WEEK_TIERS.find(t=>t.goal>w.total);
  const row = (...kids)=>el('div',{class:'wo-row'},...kids);
  panel.append(row(el('small',{},'Weekly server order'),el('small',{},time+' left')),
    row(el('strong',{},G.WEEK_JOBS[bonus].name),el('b',{},tier?w.total.toLocaleString()+' / '+tier.goal.toLocaleString()+' pts':'All tiers reached!')),
    el('div',{class:'bar'},el('div',{style:'width:'+(tier?100*w.total/tier.goal:100)+'%'})),
    row(el('span',{},w.count+' contributor'+(w.count===1?'':'s')),el('b',{},'You · '+w.score.toLocaleString()+' pts')));
  const rewards=el('div',{class:'wo-rewards'});
  G.WEEK_TIERS.forEach((t,i)=>{
    const c = G.CRATES[t.key];
    rewards.append(el('div',{class:i<w.paid?'wo-paid':''},el('b',{},c.icon+' '+c.name.replace(' Crate','')),
      el('span',{},i<w.paid?'✓ Key earned':w.total>=t.goal?'Join to earn':t.goal.toLocaleString()+' pts')));
  });
  const jobs=el('div',{}), leaders=el('div',{});
  G.WEEK_JOBS.forEach((j,i)=>{
    const pts=j.pts*(bonus===i?2:1);
    jobs.append(row(el('span',{},j.label),el('b',{class:i===bonus?'wo-hot':''},(i===bonus?'2×  ':'')+'+'+pts+(i===3?' / '+pts*2:''))));
  });
  jobs.append(el('p',{},'Ore · '+w.cargo+'/40 batches today'+(w.cargo<40?' · '+w.ore+'/100 next':'')+'  |  Mine · '+w.mine+'/5'));
  leaders.append(el('small',{},'Top contributors'));
  if (!w.top.length) leaders.append(el('p',{},'Be the first to contribute this week.'));
  w.top.forEach(([name,n],i)=>leaders.append(row(el('span',{},(i+1)+'. '+name),el('b',{},n.toLocaleString()))));
  const details=el('details',{},el('summary',{},'How to score & top helpers'),el('div',{class:'wo-detail'},jobs,leaders),
    el('p',{},'Earn one point to receive each unlocked key automatically, even if you join late. Ore batches reset daily at midnight UTC. A new order starts Monday at 00:00 UTC.'));
  details.open=!!S.orderExpanded; details.ontoggle=()=>{if(details.isConnected) S.orderExpanded=details.open;};
  panel.append(rewards,el('div',{class:'wo-hot'},'Double points · '+G.WEEK_JOBS[bonus].label),details);
  return panel;
}
function freightCard(job) {
  ensureFreightCss();
  const card = el('section', { id: 'freightCard', class: 'freight' });
  const note = text => el('div', { class: 'small', style: 'margin-top:6px' }, text);
  if (!job) {
    card.append(el('strong', {}, '🚂 Mountain Express'), note('Build your first production line to unlock freight runs.'));
    return card;
  }
  const fc = job.forecast || null;
  if (job.local) {
    const oreName = G.ITEMS[job.local.ore]?.name || job.local.ore;
    card.append(el('div', { class: 'fr-head' }, el('strong', {}, '🚂 Mountain Express'), el('span', { class: 'fr-badge' }, 'Estimate · Read-only')));
    const rateLine = fc
      ? `Loading ${oreName} · Your floor ships ${fc.liveRate.toFixed(2)} ore/s${fc.capped ? ` (belt cap ${fc.capRate.toFixed(2)}/s)` : ''} · Keep all normal sales`
      : `Loading ${oreName} · Keep all normal sales`;
    const route = (r, proj) => {
      const v = freightVerdictText(proj);
      const needTxt = proj && proj.neededRate != null ? `${proj.neededRate.toFixed(2)} ore/s needed` : '';
      return el('button', { onclick: () => send({ t: 'freight', rush: r.rush, ore: r.ore, target: r.target }) },
        el('b', {}, r.rush ? '▲ Summit rush' : '◆ Valley local'),
        el('span', {}, `${r.target.toLocaleString()} ore in ${freightTime(r.seconds)}${needTxt ? ' · ' + needTxt : ''}`),
        proj ? el('span', { class: 'fr-route-est fr-verdict ' + v.cls }, `Est: ${v.text}`) : null,
        el('b', {}, 'Start · +$' + fmt(job.pay * (r.rush ? 2 : 1)) + ' →'));
    };
    card.append(note(rateLine),
      el('div', { class: 'routes' }, route(job.local, fc?.local), route(job.summit, fc?.summit)),
      fc?.boostSplit ? el('div', { class: 'fr-warn' }, '⚡ A production boost expires during this route — estimates split at expiry.') : '',   /* FUN-F: DOM append() prints null as text */
      note('Starting locks the server\'s load. Upgrading before starting also raises the target; upgrade after starting to beat Summit. Stay online and finish before ascending. One departure every 10 min.'));
    return card;
  }
  const secLeft = freightLiveLeft(job), oreName = G.ITEMS[job.ore]?.name || job.ore;
  const rem = Math.max(0, job.target - job.count);
  card.append(
    el('div', { class: 'fr-head' },
      el('strong', {}, '🚂 ' + (job.rush ? 'SUMMIT RUSH' : 'VALLEY LOCAL') + ' · ' + oreName),
      el('b', { 'data-fr-cd': '1' }, job.result ? 'Next in ' + freightTime(secLeft) : freightTime(secLeft) + ' left')),
    el('progress', { max: job.target, value: job.count, 'aria-label': 'Ore loaded' }));
  if (job.result) {
    card.append(el('b', {}, (job.result === 'paid' ? 'Delivered! +$' + fmt(job.pay) : 'Train missed · You kept all normal sales') + ' · ' + job.count.toLocaleString() + ' / ' + job.target.toLocaleString()));
    return card;
  }
  const v = freightVerdictText(fc);
  const needRate = fc?.neededRate ?? (rem / Math.max(secLeft, 1));
  const shipRate = fc ? fc.liveRate : 0;
  card.append(
    el('div', { class: 'fr-grid' },
      el('div', { class: 'fr-row' }, el('span', {}, `${rem.toLocaleString()} ore remaining`), el('b', {}, `${needRate.toFixed(2)} ore/s needed`)),
      el('div', { class: 'fr-row' }, el('span', {}, `Your floor ships ${shipRate.toFixed(2)} ore/s`), el('span', { class: 'fr-verdict ' + v.cls }, v.text))),
    el('div', { class: 'small' }, `${job.count.toLocaleString()} / ${job.target.toLocaleString()} loaded · +$${fmt(job.pay)} on delivery · Stay online to load`));
  if (fc?.boostSplit) card.append(el('div', { class: 'fr-warn' }, '⚡ Active speed boost ends before departure — projection splits at expiry.'));
  if (fc?.capped) card.append(el('div', { class: 'fr-warn' }, `⚠ Belt cap active (${fc.liveRate.toFixed(2)} / ${fc.capRate.toFixed(2)} ore/s). Extra speed is lost until a dropper tier raises its belt.`));
  if (fc && fc.floor != null) {
    card.append(el('button', { class: 'fr-inspect', onclick: () => inspectFreightFloor(fc.floor, fc.slot, job.ore) },
      `🔍 Inspect producing floor (Floor ${fc.floor + 1}${fc.slot != null ? ' · Line ' + (fc.slot + 1) : ''})`));
  }
  if (fc && (fc.speedOpt || fc.valueOpt || fc.dropperOpt)) {
    const opts = el('div', { class: 'fr-opts' });
    if (fc.speedOpt) {
      const sp = fc.speedOpt;
      const pv = sp.alreadyFitted ? { text: 'Already fitted', cls: '' } : sp.addedRate <= 1e-9 ? { text: 'Belt capped (+0 ore/s)', cls: 'short' } : freightVerdictText(sp.proj);
      const feeTxt = sp.alreadyFitted ? 'All lines on Speed' : (sp.fee ? `Swap $${fmt(sp.fee)}` : 'Fit free') + (sp.affordable ? ' · Affordable' : ` · Need $${fmt(sp.fee)}`);
      const capTxt = sp.capped && !sp.alreadyFitted ? ` · ${sp.lostPct}% of speed boost lost to belt cap` : '';
      opts.append(el('div', { class: 'fr-opt' },
        el('b', {}, `» Speed module  ${fc.liveRate.toFixed(2)} → ${sp.newRate.toFixed(2)} ore/s`),
        el('span', { class: 'fr-delta fr-verdict ' + pv.cls }, pv.text),
        el('span', { class: 'fr-meta' }, `${feeTxt}${capTxt}`)));
    }
    if (fc.valueOpt) {
      const vo = fc.valueOpt;
      const feeTxt = vo.alreadyFitted ? 'Already fitted' : (vo.fee ? `Swap $${fmt(vo.fee)}` : 'Fit free') + (vo.affordable ? ' · Affordable' : ` · Need $${fmt(vo.fee)}`);
      opts.append(el('div', { class: 'fr-opt' },
        el('b', {}, `◆ Value module  ${fc.liveRate.toFixed(2)} → ${vo.newRate.toFixed(2)} ore/s`),
        el('span', { class: 'fr-delta', style: 'color:#c4b5fd' }, 'More cash only'),
        el('span', { class: 'fr-meta' }, `${feeTxt} · Delivery time unchanged`)));
    }
    if (fc.dropperOpt && (fc.status === 'short' || fc.status === 'close' || fc.capped)) {
      const dr = fc.dropperOpt, dv = freightVerdictText(dr.proj);
      opts.append(el('div', { class: 'fr-opt' },
        el('b', {}, `⬆ Dropper L${dr.slot + 1} → ${G.tierName('dropper', dr.lv)}  ${fc.liveRate.toFixed(2)} → ${dr.newRate.toFixed(2)} ore/s`),
        el('span', { class: 'fr-delta fr-verdict ' + dv.cls }, dv.text),
        el('span', { class: 'fr-meta' }, `Upgrade $${fmt(dr.cost)}${dr.affordable ? ' · Affordable' : ' · Not enough cash'} · Auto-raises belt cap`)));
    }
    card.append(opts);
    if (fc.status === 'short' && !fc.canSave) {
      card.append(note('Nothing affordable can save this run — normal sales keep running.'));
    }
  } else if (fc && fc.status === 'zero') {
    card.append(note('No active line is shipping ' + oreName + '. Build or inspect a line on that ore\'s floor.'));
  }
  return card;
}
function nextGoalHUD(me) {
  const row = $('nextGoalRow'); if (!row) return;
  const now = performance.now(); if (now - NG.at > 2000) { NG.at = now; NG.g = nextGoalPick(me); }
  const g = NG.g; row.classList.toggle('hidden', !g || g.floor); if (!g || g.floor) return;   /* the next floor is already on the row above */
  const ready = me.cash >= g.cost;
  setText('nextGoalLbl', '🎯 ' + g.text); setText('nextGoal', `$${fmt(g.cost)}${ready ? ' · now!' : me.income > 0 ? ' · ' + etaText((g.cost - me.cash) / me.income) : ''}`);
  row.style.setProperty('--p', `${Math.round(Math.min(1, Math.max(0, me.cash / g.cost)) * 100)}%`); row.classList.toggle('ready', ready);
}
{ const r = $('nextGoalRow'); if (r) r.onclick = () => openModal('tower'); }
$('mpRankup').onclick = () => { const b = $('mpRankup'), pr = S.me && S.me.mine.rank >= 25;   /* prestige sends you back to rank A: click twice */
  if (!pr) return send({ t: 'rankup' }); if (b.dataset.arm && Date.now() - +b.dataset.arm < 4000) { delete b.dataset.arm; send({ t: 'prestige' }); return; }
  b.dataset.arm = String(Date.now()); b.textContent = '⚠️ Again: back to rank A'; };
$('mpLeave').onclick = () => send({ t: 'leaveMine' });
$('mpEnchant').onclick = () => openModal('enchants');
$('deepOpen').onclick = () => openModal('deepworks');
$('mpMax').onclick = () => { send({ t: 'rankupMax' }); $('mpMax').blur(); };
for (const id of ['mpSell', 'mpRankup', 'mpLeave', 'mpEnchant', 'mpMax']) $(id).addEventListener('mouseup', (e) => e.currentTarget.blur());

let lbTab = 'top', lbMin = true, prestigeTab = 'tower';
const LB_TABS = {
  players:  { icon: '👥', title: 'Players',  by: 'online now, then level',          val: (r) => (r.on ? '🟢 online' : 'offline'),             cols: [['Level', (r) => 'Lv ' + (r.lv || 1)], ['Where', (r) => r.w || '—']], full: true },
  top:      { icon: '💰', title: 'Tycoons',  by: 'total earned',                    val: (r) => '$' + fmt(r.v),                                 cols: [['Level', (r) => 'Lv ' + (r.lv || 1)], ['🏙️ Floors', (r) => lbInfo(r.n) ? fmt(lbInfo(r.n)[1]) : '—'], ['💵 Cash', (r) => lbInfo(r.n) ? '$' + fmt(lbInfo(r.n)[3]) : '—'], ['Mine', (r) => r.m || '—']],
              sub: (r) => { const I = lbInfo(r.n); return `Lv ${r.lv || 1} · 🏙️ ${I ? I[1] : '?'}F · 💵 $${I ? fmt(I[3]) : '?'}`; } },
  miners:   { icon: '⛏️', title: 'Miners',   by: 'Mine Mastery (tower bonus)',      val: (r) => `+${fmt(Math.round((r.x - 1) * 100))}%`,     cols: [['Rank', (r) => r.r], ['Mining', (r) => 'Lv ' + (r.ml || 1)], ['Blocks', (r) => fmt(r.m || 0)]] },
  builders: { icon: '🏛️', title: 'Builders', by: 'Great Works points',              val: (r) => fmt(r.v),                                       cols: [['Title', (r) => r.r || '—'], ['🏙️', (r) => fmt((r.ws && r.ws.tower) || 0)], ['⛏️', (r) => fmt((r.ws && r.ws.mine) || 0)], ['🔫', (r) => fmt((r.ws && r.ws.bsm) || 0)]] },
  delvers:  { icon: '🔫', title: 'Delvers',  by: 'deepest Basement floor',          val: (r) => 'B' + r.v,                                      cols: [['Combat', (r) => 'Lv ' + (r.cl || 1)], ['Kills', (r) => fmt(r.k || 0)]] },
  runners:  { icon: '🏃', title: 'Runners',  by: 'Parkour stars, then medals and the Endless Spire', val: (r) => '⭐ ' + fmt(r.v || 0), cols: [['🏅 Medals', (r) => fmt(r.md || 0)], ['🗼 Spire', (r) => Math.floor(r.h || 0) + ' m'], ['Tower', (r) => `+${Math.round(((r.x || 1) - 1) * 100)}%`]] },
  climbers: { icon: '🧗', title: 'Climbers', by: 'Sky Climbs beaten (one course a day)', val: (r) => '🧗 ' + fmt(r.v || 0), cols: [["Today", (r) => (r.td ? '✅' : '—')], ["Today's best", (r) => (r.b ? (r.b / 1000).toFixed(1) + ' s' : '—')]] },
  played:   { icon: '⏱️', title: 'Playtime', by: 'time spent online', val: (r) => playedFor(r.v || 0) },
};
const lbList = (lb, k) => (k === 'top' ? lb.top : lb[k]) || [];
const lbInfo = (n) => (S.lb && S.lb.info && S.lb.info[n]) || null;
const ago = (t) => { if (!t) return '—'; const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : Math.floor(m / 1440) + ' d ago'; };
const playedFor = (s) => (s >= 3600 ? Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' m' : Math.floor(s / 60) + ' m');
/* every stat we know about a player, for the Tab screen (👥 board columns and the details under a clicked row) */
const LB_INFO_COLS = [['Level', (I) => 'Lv ' + I[0]], ['🏙️ Floors', (I) => fmt(I[1]) + (I[2] ? ` · 🔱${I[2]}` : '')], ['💵 Cash', (I) => '$' + fmt(I[3])], ['💰 Earned', (I) => '$' + fmt(I[4])],
  ['⛏️ Mine', (I) => `${I[5]} · Lv ${I[6]}`], ['🔫 Basement', (I) => (I[7] ? 'B' + I[7] : 'none') + ` · ⚔️ Lv ${I[8]}`], ['🏃 Parkour', (I) => (I[17] ? '⭐ ' + I[17] : 'none')], ['🧗 Climbs', (I) => fmt(I[15] || 0)], ['⏱️ Played', (I) => playedFor(I[9])], ['📍 Seen', (I) => I[10] || ago(I[11])]];
let lbOpen = null;   /* the player whose details are open on the Tab screen */
const lbPos = (i) => (i < 3 ? ['🥇', '🥈', '🥉'][i] : String(i + 1));
const lbWho = (r) => el('span', { class: 'lbname' }, el('span', { class: 'dot' + (r.on ? ' on' : '') }), el('b', { style: `color:${r.c}` }, r.n), r.tg ? el('span', { class: 'lbtag' }, r.tg) : null);
// HUD: the top 5 of one board (plus you, if you're further down), one clean line each. Tab opens the full board.
function renderLB() {
  const lb = S.lb; if (!lb) return; if (!uiLoaded) uiRemember();   /* the board and fold you picked last time */
  const ol = $('lbList'); ol.innerHTML = '';
  if (!LB_TABS[lbTab]) lbTab = 'top';
  /* 🏆 one board at a time: ◀ ▶ (or the mouse wheel over the title) step through them, — folds the panel down to its title */
  const keys = Object.keys(LB_TABS), idx = keys.indexOf(lbTab), go = (d) => { lbTab = keys[(idx + d + keys.length) % keys.length]; uiRemember(); renderLB(); lbWantCheck(); sfx('click'); };
  const T = LB_TABS[lbTab], tabs = $('lbTabs'); tabs.innerHTML = ''; $('lb').classList.toggle('min', lbMin);
  const ttl = el('div', { class: 'lbttl', title: `${T.title}: ${T.by} · scroll or ◀ ▶ for the other boards` }, `${T.icon} ${T.title}`, el('small', {}, `${idx + 1}/${keys.length}`));
  ttl.onwheel = (e) => { e.preventDefault(); go(e.deltaY > 0 ? 1 : -1); };
  tabs.append(el('button', { class: 'lbnav', title: 'Previous board', onclick: () => go(-1) }, '◀'), ttl, el('button', { class: 'lbnav', title: 'Next board', onclick: () => go(1) }, '▶'),
    el('button', { class: 'lbnav', title: lbMin ? 'Show the board' : 'Fold the board away', onclick: () => { lbMin = !lbMin; uiRemember(); renderLB(); sfx('click'); } }, lbMin ? '▾' : '—'));
  $('lbBy').textContent = T.by;
  const stale = lb.lite && lb.tab !== lbTab;   /* just switched boards: the server sends the new one in a moment */
  const list = stale ? [] : lbTab === 'players' ? lbList(lb, 'players').filter((r) => r.on) : lbList(lb, lbTab), myName = S.me && S.me.name, mi = list.findIndex((r) => r.n === myName);   /* 👥 on the HUD: everyone online */
  const row = (r, i) => el('li', { class: 'lbr' + (r.n === myName ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : '') + (T.sub ? ' sub' : '') }, el('span', { class: 'lbpos' }, lbPos(i)),
    T.sub ? el('span', { class: 'lbwho2' }, lbWho(r), el('span', { class: 'lbsub' }, T.sub(r))) : lbWho(r), el('b', { class: 'lbval' }, T.val(r)));
  const N = lbMin ? 0 : lbTab === 'players' ? 12 : 10;   /* 🏆 top 10 on the HUD (Tab: the full board) */
  list.slice(0, N).forEach((r, i) => ol.append(row(r, i)));
  const you = mi < 0 && !stale && lbTab !== 'players' && lb.you ? lb.you : null;   /* you, further down than the rows the HUD got */
  if (mi >= N && !lbMin) ol.append(el('li', { class: 'lbgap' }, '⋯'), row(list[mi], mi));
  else if (you && !lbMin) ol.append(el('li', { class: 'lbgap' }, '⋯'), row(you.r, you.i));
  if (!list.length && !lbMin) ol.append(el('li', { class: 'lbempty' }, stale ? 'Loading…' : 'Nobody yet. Be the first!'));
  $('online').textContent = `🟢 ${lb.online} online · Tab: every board`;
  if (lbMin) ttl.append(el('small', { class: 'lbme' }, mi >= 0 ? ` · you #${mi + 1}` : you ? ` · you #${you.i + 1}` : ''));
  lbWantCheck();
  if (modalKind === 'ranks') liveRefresh();   /* guarded: not while you scroll or hold the mouse (it used to snap the scrollbar back every 2 s) */
}
/* 🏆 tell the server which board the HUD shows and whether a full board is open (Ranks screen, Top Delvers): it only sends that */
let lbWantSent = '';
function lbWantCheck() { if (!S.connected) return; const full = modalKind === 'ranks' || (modalKind === 'armory' && armoryTab === 'top'), k = lbTab + (full ? '+' : ''); if (k !== lbWantSent) { lbWantSent = k; send({ t: 'lbWant', tab: lbTab, full }); } }
setInterval(lbWantCheck, 300);
// ===== T18: Social (Visitor Bar & Tower of the Week spotlight) =====
let visitorBarKey = '';
function hideVisitorBar() { const b = $('visitorBar'); if (b && !b.classList.contains('hidden')) { b.classList.add('hidden'); visitorBarKey = ''; } }
function updateVisitorBar(c, tcH) {
  const vc = (tcH && tcH.owner) ? tcH : (c && c.owner && c.floors ? c : null);
  if (!S.me || S.inMine || S.inBsm || S.inPkr || S.map || !vc || !vc.owner || vc.owner.id === S.myId) return hideVisitorBar();
  let bar = $('visitorBar');
  if (!bar) { bar = el('div', { id: 'visitorBar', class: 'panel hidden' }); $('hud').append(bar); }
  const o = vc.owner, soc = S.me.social || {}, liked = (soc.liked || []).includes(o.id), tipped = (soc.tipped || []).includes(o.id), tipsLeft = soc.tipsLeft ?? G.SOCIAL.dailyTips;
  const likes = o.likes || 0, wLikes = o.wLikes || 0, oStar = o.star || 1;
  const key = `${o.id}:${likes}:${wLikes}:${oStar}:${liked ? 1 : 0}:${tipped ? 1 : 0}:${tipsLeft}`;
  bar.classList.remove('hidden');
  if (key === visitorBarKey) return;
  visitorBarKey = key;
  const likeBtn = el('button', { class: 'btn small-btn' + (liked ? '' : ' primary'), disabled: liked, onclick: () => { sfx('click'); send({ t: 'likeTower', owner: o.id }); } },
    liked ? `❤️ Liked (${likes})` : `❤️ Like Tower (${likes})`);
  const tipBtn = el('button', { class: 'btn small-btn' + (!tipped && tipsLeft > 0 ? ' primary' : ''), disabled: tipped || tipsLeft <= 0, title: 'Give the owner 5 min of +25% tower value boost and earn XP', onclick: () => { sfx('click'); send({ t: 'tipTower', owner: o.id }); } },
    tipped ? '💡 Tipped ✓' : (tipsLeft > 0 ? `💡 Tip Tower (+25%)` : '💡 0 tips left'));
  bar.replaceChildren(
    el('div', { class: 'vb-info' }, el('span', { class: 'vb-name', style: o.color ? `color:${o.color}` : '' }, `🏙️ ${o.name}'s Tower`, el('span', { class: 'vb-stars', title: `Tower Rating: ${oStar}/5 ★` }, `${'★'.repeat(oStar)} ${oStar}★`)), el('span', { class: 'small muted' }, wLikes ? `❤️ ${wLikes} this week · ${likes} total` : `❤️ ${likes} total`)),
    el('div', { class: 'vb-acts' }, likeBtn, tipBtn, el('button', { class: 'btn small-btn', title: 'Jump to another tower you have not liked yet', onclick: () => { sfx('click'); send({ t: 'visitRandom' }); } }, '🎲 Next'))
  );
}
function totwCard() {
  if (!S.totw || Date.now() - (S.totw._at || 0) > 15000) {
    if (!S.totwAsk || Date.now() - S.totwAsk > 3000) { S.totwAsk = Date.now(); send({ t: 'getTotw' }); }
  }
  const tw = S.totw, card = el('div', { class: 'card totw-card' });
  if (!tw) { card.append(el('div', { class: 't' }, '🏆 Tower of the Week'), el('div', { class: 'small muted' }, 'Loading…')); return card; }
  const w = tw.winner;
  if (!w) {
    card.append(el('div', { class: 't' }, '🏆 Tower of the Week'),
      el('div', { class: 'small muted' }, 'No likes yet this week! Visit another player\'s tower and click ❤️ Like Tower to put them on the spotlight.'));
    return card;
  }
  const leftMs = Math.max(0, (tw.ends || 0) - Date.now()), days = Math.floor(leftMs / 86400000), hrs = Math.floor((leftMs % 86400000) / 3600000);
  const sub = `${w.star ? `${'★'.repeat(w.star)} · ` : ''}${w.floors}F${w.asc ? ` · ⭐ Asc ${w.asc}` : ''} · ❤️ ${w.wLikes} this week (${w.likes} total)${tw.ends ? ` · resets in ${days}d ${hrs}h` : ''}`;
  card.append(
    el('div', { class: 'totw-row' },
      el('div', {},
        el('div', { class: 't' }, '🏆 Tower of the Week · ', el('span', { style: w.color ? `color:${w.color}` : '' }, `${w.name}'s Tower`)),
        el('div', { class: 'small muted' }, sub)),
      el('button', { class: 'btn primary', onclick: () => { sfx('click'); send({ t: 'visitTotw' }); closeModal(); } }, '🚀 Visit')));
  card.append(el('div', { class: 'totw-row small muted' }, el('span', {}, `Top 5 (${G.SOCIAL.totwMin}+ likes) win keys every Monday, #1 a Legendary. Liked the winner? +💎 Rare key.`),
    el('button', { class: 'btn small-btn', onclick: () => { sfx('click'); send({ t: 'visitRandom' }); closeModal(); } }, '🎲 Find a tower to like')));
  return card;
}

// ===== 🤝 FUN-E: Co-Op Contract card (Fast Travel + Ranks): progress comes from play on the server (G.SOCIAL.coopPts)
function coopCard() {
  if (!S.empire || Date.now() - (S.empire._at || 0) > 8000) {
    if (!S.coopAsk || Date.now() - S.coopAsk > 3000) { S.coopAsk = Date.now(); send({ t: 'empireState' }); send({ t: 'coopList' }); }
  }
  const card = el('div', { class: 'card totw-card coop-card' }), E = S.empire, c = E && E.coop, T = (globalThis.EMPIRE && globalThis.EMPIRE.COOP_TIERS) || {};
  card.append(el('div', { class: 't' }, '🤝 Co-Op Contract'));
  if (!E) { card.append(el('div', { class: 'small muted' }, 'Loading…')); return card; }
  const rw = (r) => `${r.keys}× ${(G.CRATES[r.keyKind] || {}).name || r.keyKind} key · ${r.dust} Dust${r.stars ? ` · ⭐ ${r.stars}` : ''}`;
  const open = c && (!c.expired || c.milestones.some((m) => m.unlocked && !m.claimed));
  if (open) {
    const left = Math.max(0, c.expiresAt - Date.now()), h = Math.floor(left / 3600000), mi = Math.floor((left % 3600000) / 60000), pct = Math.min(100, Math.round((c.progress / c.goal) * 100));
    card.append(
      el('div', { class: 'small' }, `${(T[c.tier] || {}).name || c.tier} · ${G.fmt(c.progress)} / ${G.fmt(c.goal)} pts (${pct}%) · ${c.expired ? 'ended' : `${h}h ${mi}m left`}${c.solo ? '' : ` · code ${c.code}`}`),
      el('div', { class: 'coop-bar' }, el('div', { style: `width:${pct}%` })),
      el('div', { class: 'small muted' }, c.members.map((m) => `${m.name} ${G.fmt(m.contributed)}`).join(' · ') + (c.solo ? '' : ` · ${c.members.length}/${c.maxPlayers} players`)),
      el('div', { class: 'coop-ms' }, ...c.milestones.map((m, i) => el('button', { class: 'btn small-btn' + (m.unlocked && !m.claimed ? ' primary' : ''), disabled: !m.unlocked || m.claimed, title: rw(m.rewards),
        onclick: () => { sfx('click'); send({ t: 'coopClaim', tierIdx: i }); } }, m.claimed ? `✓ ${i + 1}` : m.unlocked ? `🎁 Claim ${i + 1}` : `🔒 ${G.fmt(m.target)}: ${rw(m.rewards)}`))),
      el('div', { class: 'small muted' }, `Every mode counts: mining, Basement kills, floors, upgrades, Sky Climbs, dailies.${c.solo ? '' : ` x${G.SOCIAL.coopTogether} points while a crewmate is online.`}`),
      el('button', { class: 'btn small-btn', onclick: () => { if (confirm('Leave this contract? Its progress stays with the crew.')) { sfx('click'); send({ t: 'coopLeave' }); } } }, 'Leave'));
    return card;
  }
  const code = el('input', { class: 'coop-code', maxlength: 8, placeholder: 'CODE', value: S.coopCode || '', oninput: (e) => { S.coopCode = e.target.value; } });
  card.append(
    el('div', { class: 'small muted' }, `A 24 h goal you fill by playing ANY mode (mining, Basement, floors, upgrades, climbs, dailies). Crew contracts take up to 4 players, pay more and give x${G.SOCIAL.coopTogether} points while a crewmate is online.`),
    el('div', { class: 'coop-ms' }, ...['solo', 'bronze', 'silver', 'gold'].map((t) => el('button', { class: 'btn small-btn' + (t === 'bronze' ? ' primary' : ''), title: T[t] ? `Goal ${G.fmt(T[t].goal)} pts · last reward: ${rw(T[t].milestones[2].rewards)}` : '',
      onclick: () => { sfx('click'); send({ t: 'coopCreate', tier: t }); } }, t === 'solo' ? 'Solo' : `👥 ${t[0].toUpperCase() + t.slice(1)} Crew`))),
    el('div', { class: 'coop-ms' }, code, el('button', { class: 'btn small-btn', onclick: () => { const v = code.value.trim(); if (v) { sfx('click'); send({ t: 'coopJoin', code: v }); } } }, 'Join by code')));
  const list = S.coopList || [];
  if (list.length) card.append(el('div', { class: 'small' }, 'Open crews:'), ...list.map((o) => el('div', { class: 'totw-row small' },
    el('span', {}, `${o.name} · host ${o.host} · ${o.n}/${o.max} · ${Math.round((o.progress / o.goal) * 100)}%`),
    el('button', { class: 'btn small-btn primary', onclick: () => { sfx('click'); send({ t: 'coopJoin', code: o.code }); } }, 'Join'))));
  return card;
}
// ===== 📰 Live Comedic Server News Ticker (B28) =====
const COMEDY_HEADLINES = [
  'BREAKING: Local conveyor belt achieves enlightenment, still only moves east.',
  'ECONOMY: Gilded ore prices soar after someone polished a rock really hard.',
  'SAFETY ALERT: Elevator inspectors confirm 250-floor shafts are "mostly vertical".',
  'WEATHER: Light chance of falling meteors; hard hats remain purely fashionable.',
  'RUMOR: Sky Delivery Drones Union demands 5% more aerodynamic propellers.',
  'FINANCE: Analysts baffled as tycoons turn pebbles into interdimensional wealth.',
  'CAPITAL WIRE: Scrap Titan spotted stretching before its next dramatic entrance.',
  'ARCHITECTURE: Glass floor warranty voided if you drop a Diamond medal on it.',
  'MINING REPORT: Deepworks geologists confirm shiny rocks are scientifically cooler.',
  'STYLE DESK: Top hats officially add +100% perceived prestige, 0% aerodynamics.',
  'LOGISTICS: Mountain Express train refuses to wait for anyone, even politely.',
  'PUBLIC NOTICE: Please do not feed the Ore Upgraders after midnight.',
];
const TICKER = { el: null, txt: null, badge: null, btn: null, live: [], idx: 0, nextAt: 0, off: store.get('ct3_ticker_off') === '1' };
function tickerPush(line) {
  if (!line) return;
  const clean = String(line).replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!clean) return;
  TICKER.live.push(clean);
  if (TICKER.live.length > 8) TICKER.live.shift();
  TICKER.nextAt = Math.min(TICKER.nextAt, performance.now() + 1200);
}
function ensureTicker() {
  if (TICKER.el) return TICKER.el;
  const wrap = el('div', { id: 'newsTicker', class: TICKER.off ? 'collapsed' : '' });
  const badge = el('span', { class: 'nt-badge' }, 'NEWS');
  const txt = el('span', { class: 'nt-text' }, COMEDY_HEADLINES[0]);
  const btn = el('button', { class: 'nt-btn', type: 'button', title: TICKER.off ? 'Show news ticker' : 'Hide news ticker', onclick: () => {
    TICKER.off = !TICKER.off; store.set('ct3_ticker_off', TICKER.off ? '1' : '0');
    wrap.classList.toggle('collapsed', TICKER.off);
    btn.textContent = TICKER.off ? '📰' : '✕';
    btn.title = TICKER.off ? 'Show news ticker' : 'Hide news ticker';
    sfx('click');
  } }, TICKER.off ? '📰' : '✕');
  wrap.append(badge, txt, btn);
  $('hud').append(wrap);
  TICKER.el = wrap; TICKER.txt = txt; TICKER.badge = badge; TICKER.btn = btn;
  TICKER.nextAt = performance.now() + 9000;
  return wrap;
}
function tickNewsTicker(now) {
  if (!S.connected || !S.me) return;
  const wrap = ensureTicker();
  const hide = !!(S.inMine || S.inBsm || S.inPkr || S.map || modalKind);
  wrap.classList.toggle('hidden', hide);
  if (hide) return;
  const vb = $('visitorBar');
  wrap.classList.toggle('below-vb', !!(vb && !vb.classList.contains('hidden')));
  if (TICKER.off || now < TICKER.nextAt) return;
  TICKER.nextAt = now + 11000;
  let line = '', isLive = false;
  if (TICKER.live.length) { line = TICKER.live.shift(); isLive = true; }
  else { line = COMEDY_HEADLINES[TICKER.idx % COMEDY_HEADLINES.length]; TICKER.idx++; }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  TICKER.badge.textContent = isLive ? 'LIVE' : 'NEWS';
  if (reduced) { TICKER.txt.textContent = line; TICKER.txt.title = line; return; }
  TICKER.txt.classList.add('swap');
  setTimeout(() => { TICKER.txt.textContent = line; TICKER.txt.title = line; TICKER.txt.classList.remove('swap'); }, 240);
}
// ===== 🛸 Sky Delivery Drones (B25): optional clickable active-play cargo bursts =====
const DRONE = { active: null, nextAt: 0, seq: 1, pill: null, hits: [] };
function buildDroneMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.34, 0.8), std('#0ea5e9', { metal: 0.7, rough: 0.25 }));
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.1, 0.84), glow('#38bdf8', 1.8)); stripe.position.y = 0.04;
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.52), std('#f59e0b', { metal: 0.4, rough: 0.35, emissive: '#b45309', ei: 0.35 })); cargo.position.y = -0.52;
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.56), glow('#fde68a', 1.5)); strap.position.y = -0.52;
  const hit = new THREE.Mesh(new THREE.SphereGeometry(1.45, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
  const rotors = [];
  for (const [rx, rz] of [[-0.68, -0.52], [0.68, -0.52], [-0.68, 0.52], [0.68, 0.52]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.08), std('#334155', { metal: 0.8 })); arm.position.set(rx * 0.72, 0.16, rz * 0.72);   /* FUN-C: arm top was flush with the body top (z-fight) */
    const rot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 12), glow('#bae6fd', 1.2)); rot.position.set(rx, 0.22, rz);
    g.add(arm, rot); rotors.push(rot);
  }
  const lbl = textSprite('🛸 Sky Cargo · Click!', { color: '#fde68a', size: 54, scale: 0.85, bill: true, bg: 'rgba(15,23,42,.82)' }); lbl.position.y = 1.05;
  g.add(body, stripe, cargo, strap, hit, lbl);
  return { g, hit, rotors, lbl };
}
function clearDrone() {
  if (!DRONE.active) return;
  const d = DRONE.active; DRONE.active = null; DRONE.hits = [];
  if (d.g) { worldRoot.remove(d.g); disposeTree(d.g); }
  if (DRONE.pill) DRONE.pill.classList.add('hidden');
}
function claimDrone() {
  if (!DRONE.active || DRONE.active.claimed) return false;
  const d = DRONE.active; d.claimed = true;
  send({ t: 'droneClaim', id: d.id });
  const p = d.g.position;
  burstWorld(p.x, p.z, '#38bdf8', 22, p.y); burstWorld(p.x, p.z, '#fde68a', 18, p.y + 0.4);
  sfx('gem');
  clearDrone();
  DRONE.nextAt = performance.now() + 52000 + Math.random() * 20000;
  return true;
}
function onDroneGot(m) {
  if (m && m.label) {
    addFloat(S.x, S.f * G.TOWER.FH + 2.4, S.y, `🛸 ${m.label}`, '#38bdf8');
    tickerPush(`🛸 SKY EXPRESS: Intercepted cargo drop (${m.label})!`);
  }
}
function clickDrone(nx, ny) {
  if (!DRONE.active || !DRONE.hits.length || S.inMine || S.inBsm || S.inPkr || S.map || modalKind) return false;
  ndc.set(nx, ny); raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(DRONE.hits, false);
  if (hits.length && hits[0].distance < 95) return claimDrone();
  return false;
}
function tickDrones(dt, t, now) {
  if (!S.connected || !S.me || !S.me.home || S.inMine || S.inBsm || S.inPkr || S.map) {
    if (DRONE.pill) DRONE.pill.classList.add('hidden');
    return;
  }
  if (!DRONE.nextAt) DRONE.nextAt = now + 22000 + Math.random() * 14000;
  if (!DRONE.active && now >= DRONE.nextAt) {
    const F = G.footOf(S.me.home), cx = (F.x0 + F.x1) / 2, cz = (F.y0 + F.y1) / 2;
    const ang = Math.random() * Math.PI * 2, R = 20, y = S.f * G.TOWER.FH + 3.4;
    const x0 = cx + Math.cos(ang) * R, z0 = cz + Math.sin(ang) * R;
    const x1 = cx - Math.cos(ang) * R, z1 = cz - Math.sin(ang) * R;
    const m = buildDroneMesh(); m.g.position.set(x0, y, z0); worldRoot.add(m.g);
    DRONE.active = { id: DRONE.seq++, ...m, x0, z0, x1, z1, y, t0: now, dur: 24000, claimed: false };
    DRONE.hits = [m.hit];
    if (!DRONE.pill) {
      DRONE.pill = el('button', { id: 'dronePill', type: 'button', class: 'hidden', onclick: () => claimDrone() }, '🛸 Sky Drone Overhead · Claim Cargo!');
      $('hud').append(DRONE.pill);
    }
    sfx('notify');
  }
  if (!DRONE.active) return;
  const d = DRONE.active, k = (now - d.t0) / d.dur;
  if (k >= 1) { clearDrone(); DRONE.nextAt = now + 50000 + Math.random() * 20000; return; }
  const x = d.x0 + (d.x1 - d.x0) * k, z = d.z0 + (d.z1 - d.z0) * k;
  const bob = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.sin(t * 3.5) * 0.22;
  d.g.position.set(x, d.y + bob, z);
  d.g.rotation.y = Math.atan2(d.x1 - d.x0, d.z1 - d.z0);
  for (const r of d.rotors) r.rotation.y += dt * 22;
  const near = Math.hypot(S.x - x, S.y - z) < 55;
  if (DRONE.pill) DRONE.pill.classList.toggle('hidden', !near || !!modalKind);
}
// Full leaderboard (Tab): every board, top 20, with the stats behind each rank
let ranksTab = null;
function renderRanks(body) {
  const lb = S.lb; if (!lb || lb.lite) { body.append(el('div', { class: 'small muted' }, 'Loading…')); return; }
  const cur = LB_TABS[ranksTab || lbTab] ? ranksTab || lbTab : 'top', T = LB_TABS[cur] || LB_TABS.top, list = lbList(lb, cur), myName = S.me && S.me.name;
  body.append(el('div', { class: 'lbtabs' }, ...Object.entries(LB_TABS).map(([k, X]) => el('button', { class: 'lbtab' + (cur === k ? ' on' : ''), onclick: () => { ranksTab = k; sfx('click'); renderModal(); } }, `${X.icon} ${X.title}`))),
    totwCard(), coopCard(),
    el('h2', {}, `${T.icon} Top ${T.title}`), el('div', { class: 'small muted' }, `Ranked by ${T.by} · 🟢 ${lb.online} online · ${lb.total} players`));
  if (!list.length) { body.append(el('div', { class: 'notice' }, 'Nobody on this board yet. Be the first!')); return; }
  const tb = el('table', { class: 'lbtable' }), cols = T.full ? LB_INFO_COLS.map(([h, f]) => [h, (r) => (lbInfo(r.n) ? f(lbInfo(r.n)) : '—')]) : T.cols;
  tb.append(el('tr', {}, el('th', {}, '#'), el('th', {}, 'Player'), ...cols.map(([h]) => el('th', {}, h)), el('th', { class: 'num' }, T.by.split(' (')[0])));
  list.forEach((r, i) => {
    const open = lbOpen === r.n, I = lbInfo(r.n);
    tb.append(el('tr', { class: (r.n === myName ? 'me ' : '') + (i < 3 ? 'top' + (i + 1) : '') + ' click' + (open ? ' open' : ''), title: 'Click for full player info', onclick: () => { lbOpen = open ? null : r.n; sfx('click'); renderModal(); } },
      el('td', { class: 'pos' }, lbPos(i)), el('td', {}, lbWho(r)), ...cols.map(([, f]) => el('td', { class: 'muted' }, String(f(r)))), el('td', { class: 'num' }, el('b', {}, T.val(r)))));
    if (open && I) tb.append(el('tr', { class: 'lbinfo' }, el('td', { colspan: String(cols.length + 3) }, el('div', { class: 'lbinfogrid' },
      ...LB_INFO_COLS.map(([h, f]) => el('div', {}, el('span', { class: 'small muted' }, h), el('b', {}, f(I)))), I[12] ? el('div', {}, el('span', { class: 'small muted' }, '🛡️ Guild'), el('b', {}, I[12])) : null))));
  });
  body.append(el('div', { class: 'lbscroll' }, tb), el('div', { class: 'small muted', style: 'margin-top:6px' }, 'Click a player for their full info. 👥 Players shows everything for everyone.'));
  if (myName && !list.some((r) => r.n === myName)) body.append(el('div', { class: 'small muted', style: 'margin-top:8px;text-align:center' }, `You're not in the top ${list.length} yet. Keep going!`));
}
function addChat(c) {
  if (c.kind === 'player' && localStorage.getItem('ct_hideChat')) return;   /* 🛡️ /hidechat: players' chat off (system and guild lines still show) */
  const log = $('chatLog'), div = document.createElement('div');
  if (c.from) { const n = document.createElement('b'); n.textContent = c.from + ': '; n.style.color = c.color || '#fff'; div.append(n, document.createTextNode(c.text)); }
  else { div.className = c.kind || 'sys'; div.textContent = c.text; }
  const stick = log.scrollTop + log.clientHeight >= log.scrollHeight - 20; log.append(div); if (c.from) chatWake(); while (log.children.length > 120) log.firstChild.remove(); if (stick) log.scrollTop = log.scrollHeight;
}
function toast(text, kind = 'info') {
  const box = $('toasts'), last = box.lastElementChild;
  if (last && last.dataset.text === text) { const n = (+last.dataset.n || 1) + 1; last.dataset.n = n; last.textContent = `${text} ×${n}`; last.style.animation = 'none'; void last.offsetWidth; last.style.animation = ''; clearTimeout(last._t); last._t = setTimeout(() => last.remove(), 4200); return; }
  return toastNew(text, kind);
}
function toastNew(text, kind) { const d = document.createElement('div'); d.dataset.text = text; d.className = 'toast ' + kind; d.textContent = text; $('toasts').append(d); while ($('toasts').children.length > 4) $('toasts').firstChild.remove(); d._t = setTimeout(() => d.remove(), kind === 'alarm' ? 5000 : 3200); }
let alarmTO = 0;
function flashAlarm() { $('alarm').classList.add('on'); clearTimeout(alarmTO); alarmTO = setTimeout(() => $('alarm').classList.remove('on'), 1400); }
function addFloat(x, h, y, text, color) { const d = document.createElement('div'); d.className = 'float'; d.textContent = text; d.style.color = color; $('floats').append(d); S.floats.push({ x, y, h, el: d, t: 0 }); while (S.floats.length > 30) S.floats.shift().el.remove(); }
// =====================================================================
// Modals
// =====================================================================
let modalKind = null, welcomeData = null, configTarget = null, mapData = null;
const LIVE_MODALS = ['pkr', 'raid', 'exped', 'armory', 'prestige', 'works', 'enchants', 'base', 'travel', 'profile', 'tower', 'config', 'lines', 'medals', 'style'];
const feedbackDraft = { cat: 'idea', text: '' };
const ODDS_OPEN = new Set();   /* which crate odds lists are open (survives the menu re-rendering) */
let armoryTab = 'guns', workshopTab = 'ench', profileTab = 'daily', guildForm = { name: '', tag: '' };
// menu hotkeys (used inside menus too: same key closes, another key switches)
// ---------- Hotkeys: ONE table drives the keys, the toolbar badges, the Menu key list and the help ----------
// Menus are letters (mostly their first letter), places are numbers 1-5 (in the Basement Q / E switch guns), Tab = leaderboard, M = map.
const KEY_MODAL = { j: 'goals', b: 'lines', v: 'tower', k: 'prestige', c: 'crates', g: 'style', p: 'profile', o: 'guild', l: 'works', y: 'links', tab: 'ranks' };
const TRAVEL_KEYS = { '1': 'home', '2': 'mine', '3': 'basement', '4': 'purr', '5': 'capital', '8': 'pkr' };
const KEY_GROUPS = [
  ['📋 Menus', [['J', '📜 Goals (objective & daily quests)'], ['B', '🛒 Lines'], ['V', '🏙️ Tower & medals'], ['K', '🌟 Perks (Prestige Shop)'], ['C', '🎁 Crates & boosts'], ['G', '🧍 Style'], ['P', '⭐ Profile & quests'], ['O', '🛡️ Guild'], ['L', '🏛️ Great Works'], ['Y', '🔗 Links: what every mode gives you'], ['Tab', '🏆 Leaderboard'], ['M', '🌍 World map'], ['Esc', 'close a menu']]],
  ['🧭 Go to', [['1 · H', '🏠 Your tower'], ['2', '⛏️ Mine'], ['3', '🔫 Basement'], ['4', '🐱 Purr Tycoon'], ['5', '👑 Capital'], ['8', '🏃 Parkour']]],
  ['🎮 Play', [['WASD', 'walk'], ['Shift', 'sprint'], ['Space', 'jump (twice: ragdoll)'], ['F', 'use / collect / hit the boss'], ['R', 'dodge-roll · mine: back to the top'], ['U · Shift+U', 'upgrade machine · max'], ['Q / E', 'turn · Basement: switch gun'], ['T', 'auto-fire / mine / tap'], ['C', 'Basement: slide'], ['PgUp · PgDn', 'tower floor up / down'], ['Enter', 'chat (/g = guild)'], ['F5 · wheel', '📷 third person'], ['N', '🎥 free camera'], ['Right mouse', 'free the cursor']]],
];
const keysGrid = () => el('div', { class: 'keys-groups' }, ...KEY_GROUPS.map(([t, rows]) => el('div', { class: 'keys-group' }, el('div', { class: 'keys-gt' }, t), ...rows.map(([k, d]) => el('div', { class: 'kv' }, el('kbd', {}, k), el('span', {}, d))))));
// tabs that jump between sibling menus (Crates / Boosts, Tower / Medals)
const navTabs = (cur, list) => el('div', { class: 'lbtabs' }, ...list.map(([k, label]) => el('button', { class: 'lbtab' + (cur === k ? ' on' : ''), onclick: () => { if (k !== cur) { sfx('click'); openModal(k); } } }, label)));
// remembered per menu: scroll position (this session) and the tabs you were on (saved in the browser)
const modalScroll = {}; let uiLoaded = false;
function uiRemember() {
  if (!uiLoaded) { uiLoaded = true; try { const u = JSON.parse(store.get('ct3_ui') || '{}'); if (u.p && u.p !== 'wardrobe') profileTab = u.p; if (u.pr) prestigeTab = u.pr; if (u.st) styleTab = u.st; if (u.ss) styleSlot = u.ss; if (u.ts) towerSlot = u.ts; if (u.tl !== undefined) towerShowLocked = u.tl; if (u.lb && LB_TABS[u.lb]) lbTab = u.lb; lbMin = u.lm ?? true; } catch {} return; }   /* 🏆 folded until you open it (new players) */
  store.set('ct3_ui', JSON.stringify({ p: profileTab, pr: prestigeTab, st: styleTab, ss: styleSlot, ts: towerSlot, tl: towerShowLocked, lb: lbTab, lm: lbMin }));
}
function openModal(kind, arg) {
  if (S.mustRename && kind !== 'forceRename') return;
  if (kind === 'lines' && S.me && S.me.pad) kind = 'tower';   /* pad towers have no conveyor lines */
  if (modalKind === 'reccode' && kind !== 'reccode' && S.recCode) S.recPending = true;   /* 🔑 another menu pushed the unsaved code away: show it again after */
  const box = document.querySelector('#modal .modal-box'), switching = kind !== modalKind; if (modalKind && switching) modalScroll[modalKind] = box.scrollTop; if (kind === 'project') kind = 'works'; unlockLook(); if (!modalKind) sfx('open'); if (kind === 'lines' && modalKind !== 'lines') linesFloor = null; modalKind = kind; configTarget = arg || null; $('modal').classList.remove('hidden'); document.querySelector('#modal .close')?.classList.toggle('hidden', !!S.mustRename); renderModal(); if (switching) box.scrollTop = modalScroll[kind] || 0; if (kind === 'base') requestMap(); }
function closeModal() { if (S.mustRename) return; if (modalKind === 'reccode' && S.recCode) toast('🔑 Didn’t save your recovery code? Your Base → Account security → "Show my new code again".', 'info'); if (modalKind) { sfx('close'); modalScroll[modalKind] = document.querySelector('#modal .modal-box').scrollTop; } modalKind = null; document.querySelector('#modal .close')?.classList.remove('hidden'); $('modal').classList.add('hidden'); }
// Live menus follow your cash/levels, but rebuilding the whole panel on every 4 Hz update made them flicker, cost a
// lot of frame time, and ate clicks (mouse down on a button, the panel is rebuilt, mouse up lands on a new button).
// Now: at most ~1.5 refreshes a second, and never while a mouse button is held inside the panel.
let modalPress = false, liveAt = 0, livePending = false, modalScrollAt = 0;
{ const box = document.querySelector('#modal .modal-box'), mark = () => { modalScrollAt = performance.now(); };
  box.addEventListener('wheel', mark, { passive: true }); box.addEventListener('scroll', mark, { passive: true, capture: true }); box.addEventListener('touchmove', mark, { passive: true }); }   /* capture: inner scroll boxes too */
/* inner scroll boxes (the leaderboard table, odds lists, tab rows…) keep their position across a menu redraw: matched by class + order */
/* both passes number the scrollable boxes of each class the same way (the n-th scrollable '.lbscroll' …) */
const scrollables = (body) => { const out = [], seen = {}; for (const e of body.querySelectorAll('*')) { if (e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight) continue; const c = e.className || e.tagName; seen[c] = (seen[c] || 0) + 1; out.push([c + '#' + seen[c], e]); } return out; };
function saveInnerScroll(body) { const out = new Map(); if (!body.firstChild) return out; for (const [k, e] of scrollables(body)) if (e.scrollLeft || e.scrollTop) out.set(k, [e.scrollLeft, e.scrollTop]); return out; }
function restoreInnerScroll(body, saved) { if (!saved.size) return; for (const [k, e] of scrollables(body)) { const v = saved.get(k); if (v) { e.scrollLeft = v[0]; e.scrollTop = v[1]; } } }
$('modal').addEventListener('pointerdown', () => { modalPress = true; });
addEventListener('pointerup', () => { if (!modalPress) return; modalPress = false; if (livePending) setTimeout(liveRefresh, 60); });
function liveRefresh() {
  if (!modalKind) { livePending = false; return; }
  const now = performance.now();
  if (modalPress || now - liveAt < 650 || now - modalScrollAt < 900 || (document.activeElement && document.activeElement.classList.contains('coop-code'))) {   /* 🤝 FUN-E: not while typing a Co-Op code */ if (!livePending) { livePending = true; setTimeout(() => { livePending = false; liveRefresh(); }, 700); } return; }
  liveAt = now; livePending = false; renderModal();
}
document.querySelector('#modal .close').onclick = closeModal;
$('modal').addEventListener('mousedown', (e) => { if (e.target === $('modal')) closeModal(); });   // click outside the menu closes it
// Profit split slider for the Great Works: 0% = all cash, 100% = everything your tower sells goes to your Work
function worksShareSlider(me) {
  const share = Math.round((me.workShare ?? G.WORK_SHARE_DEFAULT) * 100);
  const label = (v) => `💵 ${100 - v}% cash  ·  🏛️ ${v}% Great Works`;
  const lab = el('b', {}, label(share)), est = el('div', { class: 'small muted' });
  const estimate = (v) => { const ptsPerSec = (me.prodOre || 0) * G.WORK_POINT_RATE * (v / 100); est.textContent = v && !me.prodOre ? 'Measuring your tower… (estimates appear after about 30 seconds)' : v ? `≈ ${fmt(ptsPerSec * 60)} points a minute for your Work · costs ≈ $${fmt((me.prod || 0) * v / 100)}/s of income` : 'Your tower keeps all its profit. Slide right to help build the Great Works.'; };
  const input = el('input', { type: 'range', min: 0, max: 100, step: 5, value: share, class: 'share-range' });
  input.oninput = () => { lab.textContent = label(+input.value); estimate(+input.value); };
  input.onchange = () => { send({ t: 'workShare', v: +input.value }); sfx('click'); };
  estimate(share);
  return el('div', { class: 'card share-card' }, el('div', { class: 't' }, '⚖️ Where your profit goes'), lab, input, est);
}
let _purr = null; const purrMode = () => _purr || (_purr = createPurrMode({ S, send, fmt, toast, sfx, music, store, audio }));   /* 🐱 Purr Tycoon */
let _linksUI = null; const linksUI = () => _linksUI || (_linksUI = createLinksUI({ send, el, fmt, renderModal, closeModal, action, modalKind: () => modalKind }));   /* 🔗 FUN-B */
let _codexUI = null; const codexUI = () => _codexUI || (_codexUI = createCodexUI({ S, send, el, fmt, toast, sfx, renderModal, modalKind: () => modalKind }));   /* 📖 F2 */
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {   // on* handlers, html, and live properties (disabled / checked / value) are set directly
    if (k.startsWith('on') && typeof v === 'function') e[k] = v; else if (k === 'html') e.innerHTML = v; else if (k === 'disabled' || k === 'checked') e[k] = !!v; else if (k === 'value') e.value = v; else e.setAttribute(k, v);
  }
  for (const kid of kids) if (kid != null) e.append(kid); return e;
}
const swatch = (k) => el('span', { class: 'sw-i', style: `background:${G.ITEMS[k].color};color:${G.ITEMS[k].color}` });
function requestMap() { const [cx, cy] = G.chunkOf(S.x, S.y); send({ t: 'mapInfo', cx, cy, r: 12 }); }
function drawLandMap() {
  const c = document.querySelector('canvas.landmap'); if (!c || !mapData || !S.me) return;
  const g = c.getContext('2d'), r = mapData.r, N = r * 2 + 1, cell = c.width / N, owners = new Map(mapData.claims.map((q) => [G.ck(q[0], q[1]), q]));
  const mine = new Set(S.me.claims);
  g.clearRect(0, 0, c.width, c.height);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = mapData.cx - r + i, y = mapData.cy - r + j, k = G.ck(x, y), o = owners.get(k), [dx, dy] = G.districtOfChunk(x, y), open = districtOpenC(dx, dy);
    g.fillStyle = G.isHubChunk(x, y) && open ? '#cbbd9c' : o ? o[2] : open && G.isRoadChunk(x, y) ? '#3b3f48' : open ? '#2f5f2c' : '#1a2230';
    g.globalAlpha = o && !mine.has(k) ? 0.65 : 1; g.fillRect(i * cell + 1, j * cell + 1, cell - 2, cell - 2); g.globalAlpha = 1;
    if (mine.has(k)) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(i * cell + 2, j * cell + 2, cell - 4, cell - 4); }
    if (o && o[4]) { g.fillStyle = '#ff4d6d'; g.fillRect(i * cell + cell - 6, j * cell + 2, 4, 4); }
  }
  const [px, py] = G.chunkOf(S.x, S.y); g.fillStyle = '#fff'; g.beginPath(); g.arc((px - mapData.cx + r + 0.5) * cell, (py - mapData.cy + r + 0.5) * cell, cell * 0.2, 0, 7); g.fill();
  c.onclick = (e) => {
    const rect = c.getBoundingClientRect(), i = Math.floor(((e.clientX - rect.left) / rect.width) * N), j = Math.floor(((e.clientY - rect.top) / rect.height) * N);
    const x = mapData.cx - r + i, y = mapData.cy - r + j;
    const o = owners.get(G.ck(x, y));
    if (o) toast(`${o[3]}'s land${o[4] ? ' ⚔️ Contested' : ' 🕊️ Safe'}${o[5] ? ' · online' : ''}`);
  };
}
function districtOpenC(dx, dy) { const i = districtIdx(dx, dy); return i >= 0 && i < S.districts; }

// ---------- choose your starting plot ----------
let plotData = null, plotSel = null, plotHover = null;
const BIOME_INFO = [['Meadow', '#5fae4e'], ['Forest', '#2f7d3a'], ['Desert', '#d9b56a'], ['Rocky hills', '#8b8f99']];
function plotBounds() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < S.districts; i++) { const [dx, dy] = G.spiral(i); x0 = Math.min(x0, dx * 8); y0 = Math.min(y0, dy * 8); x1 = Math.max(x1, dx * 8 + 7); y1 = Math.max(y1, dy * 8 + 7); }
  return { x0, y0, x1, y1 };
}
function requestPlots() {
  const b = plotBounds(), cx = Math.round((b.x0 + b.x1) / 2), cy = Math.round((b.y0 + b.y1) / 2), r = Math.min(24, Math.ceil(Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2) + 1);
  send({ t: 'mapInfo', cx, cy, r, plot: 1 });
}
function plotInfo(x, y) {
  const owners = new Map((plotData ? plotData.claims : []).map((q) => [G.ck(q[0], q[1]), q])), k = G.ck(x, y), [dx, dy] = G.districtOfChunk(x, y);
  const open = districtOpenC(dx, dy), hub = G.isHubChunk(x, y), road = G.isRoadChunk(x, y), o = owners.get(k), mineNow = S.me && G.ck(S.me.home[0], S.me.home[1]) === k;
  const biome = hub ? null : BIOME_INFO[G.tileInfo(x * G.CHUNK + 16, y * G.CHUNK + 16).biome] || BIOME_INFO[0];
  const H = G.hubSites(0, 0), toMarket = Math.round(dist(x * G.CHUNK + 16, y * G.CHUNK + 16, H.center.x, H.center.y));
  const neigh = G.DIRS.map(([a, b]) => owners.get(G.ck(x + a, y + b))).filter((q) => q && !(S.me && q[3] === S.me.name)).map((q) => q[3]);
  return { x, y, k, open, hub, road, o, mineNow, biome, toMarket, neigh, free: open && !hub && !road && (!o || mineNow), district: open ? G.districtName(districtIdx(dx, dy)) : null, capital: dx === 0 && dy === 0 };
}
function drawPlotMap() {
  const c = document.querySelector('canvas.plotmap'); if (!c || !plotData) return;
  const g = c.getContext('2d'), r = plotData.r, N = r * 2 + 1, cell = c.width / N;
  g.fillStyle = '#0b1020'; g.fillRect(0, 0, c.width, c.height);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = plotData.cx - r + i, y = plotData.cy - r + j, P = plotInfo(x, y), px = i * cell, py = j * cell;
    if (!P.open) { g.fillStyle = '#111827'; g.fillRect(px + 1, py + 1, cell - 2, cell - 2); continue; }
    if (P.hub) g.fillStyle = '#f5b301';
    else if (P.road) g.fillStyle = '#3b3f48';
    else if (P.o && !P.mineNow) g.fillStyle = P.o[2];
    else g.fillStyle = P.biome[1];
    g.globalAlpha = P.o && !P.mineNow ? 0.55 : 1; g.fillRect(px + 1, py + 1, cell - 2, cell - 2); g.globalAlpha = 1;
    g.font = `${Math.floor(cell * 0.5)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (P.hub) g.fillText('🏪', px + cell / 2, py + cell / 2);
    else if (P.mineNow) g.fillText('🏠', px + cell / 2, py + cell / 2);
    else if (P.o) { g.fillStyle = '#fff'; g.font = `700 ${Math.floor(cell * 0.42)}px sans-serif`; g.fillText(P.o[3][0].toUpperCase(), px + cell / 2, py + cell / 2); }
    const sel = plotSel && plotSel.k === P.k, hov = plotHover && plotHover.k === P.k;
    if (sel || hov) { g.strokeStyle = sel ? '#fff' : 'rgba(255,255,255,.6)'; g.lineWidth = sel ? 3 : 2; g.strokeRect(px + 2, py + 2, cell - 4, cell - 4); }
  }
  // district borders
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = plotData.cx - r + i, y = plotData.cy - r + j; if (((x % 8) + 8) % 8 === 0) { g.beginPath(); g.moveTo(i * cell, j * cell); g.lineTo(i * cell, (j + 1) * cell); g.stroke(); } if (((y % 8) + 8) % 8 === 0) { g.beginPath(); g.moveTo(i * cell, j * cell); g.lineTo((i + 1) * cell, j * cell); g.stroke(); } }
  renderPlotSide();
}
function renderPlotSide() {
  const box = $('plotSide'); if (!box) return;
  const P = plotHover || plotSel; box.innerHTML = '';
  if (!P) { box.append(el('div', { class: 'small muted' }, 'Hover a plot to see what it is like. Green and brown squares are free.')); }
  else if (!P.open) box.append(el('div', { class: 'small muted' }, 'This land has not opened yet. New districts open as the world fills up.'));
  else if (P.road) box.append(el('div', { class: 't' }, '🛣️ Street'), el('div', { class: 'small muted' }, 'Streets keep room between the tower blocks. Nobody can build here.'));
  else if (P.hub) box.append(el('div', { class: 't' }, `🏪 ${P.district} Hub`), el('div', { class: 'small muted' }, P.capital ? 'The Capital: Market, Contracts, the World Project and the Scrap Titan boss.' : 'Market and Contract board. Nobody can build here.'));
  else {
    box.append(el('div', { class: 't' }, P.mineNow ? '🏠 Your plot right now' : P.o ? `🏙️ ${P.o[3]}'s tower` : '🟩 Free plot'),
      el('div', { class: 'small' }, `📍 ${P.district}${P.capital ? ' (the Capital)' : ''}`),
      el('div', { class: 'small' }, `🌿 ${P.biome[0]}`),
      el('div', { class: 'small' }, `👑 ${P.toMarket} tiles to the Capital${P.toMarket < 90 ? ' (very close!)' : ''}`),
      el('div', { class: 'small' }, P.neigh.length ? `👋 Neighbours: ${P.neigh.join(', ')}` : '🌲 No neighbours yet'));
  }
  const sel = plotSel;
  box.append(el('div', { class: 'btnrow', style: 'margin-top:12px' },
    el('button', { class: 'btn primary', disabled: !sel || !sel.free, onclick: () => { if (sel.mineNow && !S.me.pickPlot) return closeModal(); send({ t: 'pickPlot', cx: sel.x, cy: sel.y }); afterPlotPick(); } }, sel ? (sel.mineNow ? '🏠 Keep this one' : sel.free ? (S.me.pickPlot ? '🏡 Move here' : '🏗️ Move my tower here') : sel.road ? '🛣️ Street' : '⛔ Taken') : 'Click a free plot')));
}
function afterPlotPick() { closeModal(); if (!store.get('ct3_help')) { store.set('ct3_help', '1'); setTimeout(() => openModal('help'), 600); } }
// ---------- upgrades ----------
const bulkUnlocked = () => !!S.me && G.shopLv(S.me, 'station') > 0;   /* 🔧 Upgrade Station: a ⭐ Tower perk */
const BULK_LOCK_TEXT = '🔒 "Upgrade all" needs the 🔧 Upgrade Station perk (⭐ 2, Perks → Tower, K).';
const myTowerMachines = () => (S.me ? S.chunks.get(G.ck(S.me.home[0], S.me.home[1]))?.machines || [] : []);
const nextCost = (q) => G.upgradeCost(q.k, G.levelOf(q), 0, S.me ? G.linePos(S.me.home, q, S.me.asc) : q.f || 0);
// Cost to raise every not-yet-maxed machine in the list by one level
const bulkCost = (list) => list.reduce((a, q) => a + (G.levelOf(q) < G.maxLevel(q.k) ? nextCost(q) : 0), 0);
function upgradeTarget(m, n) { send({ t: 'upgrade', x: m.x, y: m.y, f: m.f || 0, n }); }
/* lines that "Upgrade everything" would buy: every slot on each built floor that has no line yet (cost = filling them all; first = cheapest single line) */
function emptyFloorLines() {
  const me = S.me, F = G.footOf(me.home), ms = myTowerMachines(); let cost = 0, first = Infinity, floors = 0;
  for (let f = 0; f < (me.floors || 1); f++) { if (G.usedSlots(ms, F, f).size) continue; floors++; for (let i = 0; i < G.LINES.PER_FLOOR; i++) { const c = G.lineCost(G.absF(me.asc || 0, f), i); cost += c; first = Math.min(first, c); } }
  return { cost, first, floors };
}
/* every existing line's missing Ore Upgraders (the server buys them in "Upgrade everything" too) */
function missingUpgraders() {
  const me = S.me, F = G.footOf(me.home), ms = myTowerMachines(); let cost = 0, first = Infinity, n = 0;
  for (let f = 0; f < (me.floors || 1); f++) for (const slot of G.usedSlots(ms, F, f)) { const S0 = G.LINE_SLOTS[slot]; if (!S0) continue; const y = F.y0 + S0.row, x0 = F.x0 + S0.x0;
    const row = ms.filter((q) => (q.f || 0) === f && q.y === y && q.x >= x0 && q.x < x0 + G.LINES.LEN), at = (i) => row.find((q) => q.x === x0 + i);
    let have = row.filter((q) => q.k === 'upgrader').length; for (const i of G.LINES.UPG_AT) if (at(i) && at(i).k === 'belt') { const c = G.addonCost(G.absF(me.asc || 0, f) + slot / 10, have++); cost += c; first = Math.min(first, c); n++; } }
  return { cost, first, n };
}
function upgradeBtn(label, cost, onclick, primary) {
  const me = S.me, b = el('button', { class: 'btn' + (primary ? ' primary' : ''), disabled: !(cost > 0) || me.cash < cost, onclick }, cost > 0 ? `${label}: $${fmt(cost)}` : label);
  if (juiceAff('ub|' + modalKind + '|' + (configTarget ? [configTarget.x, configTarget.y, configTarget.f | 0].join() : '') + '|' + label.replace(/\d+/g, ''), cost > 0 && me.cash >= cost, performance.now())) b.classList.add('shimmer');   /* J4 */
  return b;
}
function levelPips(k, lv) {
  const pips = el('div', { class: 'pips' });
  for (let i = 0; i <= G.maxLevel(k); i++) pips.append(el('span', { class: i <= lv ? 'on' : '', style: i <= lv ? `background:${G.TIER_COLORS[Math.min(i, G.TIER_COLORS.length - 1)]}` : '' }));
  return pips;
}
function upgradePanel(m) {
  const me = S.me, k = m.k, lv = G.levelOf(m), max = G.maxLevel(k), f = m.f || 0, def = G.MACHINES[k];
  const wrap = el('div', { class: 'upg card' });
  wrap.append(el('div', { class: 't' }, `⬆️ ${def.name} · ${G.tierName(k, lv)}`), levelPips(k, lv));
  if (k === 'dropper' || k === 'belt') {
    const F = G.footOf(me.home), sl = G.slotAt(F, m.x, m.y), L = sl ? lineInfo(myTowerMachines(), F, f, sl.slot) : null;
    if (L && L.dropper) {
      const bl = L.belts.length ? Math.min(...L.belts.map(G.levelOf)) : 0;
      wrap.append(throughputMeter(G.lineThroughput(L.dropper, bl, clientDrillMult()), `Line ${L.slot + 1} throughput vs belt cap`));
    }
  }
  if (lv < max) {
    let cash = me.cash, n = 0, all = 0; for (let l = lv; l < max; l++) { const c = G.upgradeCost(k, l, 0, G.linePos(me.home, m, me.asc)); if (cash < c) break; cash -= c; all += c; n++; }
    wrap.append(el('div', { class: 'upg-next' }, el('span', { class: 'muted' }, G.tierStat(k, lv)), el('b', {}, '  →  '), el('span', { class: 'up' }, `${G.tierName(k, lv + 1)}: ${G.tierStat(k, lv + 1)}`)),
      el('div', { class: 'btnrow' }, upgradeBtn('⬆️ Upgrade', nextCost(m), () => upgradeTarget(m, 1), true), n >= 2 ? upgradeBtn(`⏫ Max out (+${n})`, all, () => upgradeTarget(m, 99)) : ''));
  } else wrap.append(el('div', { class: 'small up', style: 'margin-top:6px' }, `⭐ Max level · ${G.tierStat(k, lv)}`));
  // bulk: this belt line, this floor, the whole tower
  const same = myTowerMachines().filter((q) => q.k === k), floor = same.filter((q) => (q.f || 0) === f);
  const row = el('div', { class: 'btnrow' });
  if (k === 'belt') {
    const F = G.footOf(S.me.home), sl = G.slotAt(F, m.x, m.y), seen = new Set(sl ? myTowerMachines().filter((q) => q.k === 'belt' && (q.f || 0) === f && (G.slotAt(F, q.x, q.y) || {}).slot === sl.slot) : [m]);
    row.append(upgradeBtn(`🔗 This belt line (${seen.size})`, bulkCost([...seen]), () => send({ t: 'upgradeMany', scope: 'line', x: m.x, y: m.y, f })));
  }
  const bulkOk = bulkUnlocked();
  if (bulkOk && floor.length > 1) row.append(upgradeBtn(`🏢 All ${floor.length} on floor ${f + 1}`, bulkCost(floor), () => send({ t: 'upgradeMany', scope: 'kind', k, f })));
  if (bulkOk && same.length > floor.length) row.append(upgradeBtn(`🏙️ All ${same.length} in tower`, bulkCost(same), () => send({ t: 'upgradeMany', scope: 'kind', k })));
  if (row.children.length) wrap.append(el('div', { class: 'small muted', style: 'margin-top:8px' }, 'Bulk upgrades raise each one a level, cheapest first, as far as your cash goes.'), row);
  if (!bulkOk && floor.length > 1) wrap.append(el('div', { class: 'small muted', style: 'margin-top:6px' }, BULK_LOCK_TEXT));
  wrap.append(el('div', { class: 'small muted', style: 'margin-top:6px' }, 'Tip: stand next to a machine and press U to upgrade it (Shift+U maxes it), or use the console in front of each line.'));
  return wrap;
}
function upgradeOverview() {
  const me = S.me, all = myTowerMachines().filter((q) => G.canUpgrade(q.k)), wrap = el('div', {});
  const total = bulkCost(all), maxed = all.filter((q) => G.levelOf(q) >= G.maxLevel(q.k)).length;
  const ok = bulkUnlocked();
  wrap.append(el('h2', { style: 'margin-top:16px' }, '⬆️ Upgrades'),
    el('div', { class: 'small muted' }, `${all.length} upgradable machines · ${maxed} maxed. ${ok ? 'Cheapest upgrades first.' : 'Use the line consoles, or press U next to a machine.'}`),
    !ok ? el('div', { class: 'card', style: 'margin-top:8px;border-color:var(--gold)' }, el('div', { class: 'small' }, BULK_LOCK_TEXT)) : el('div', { class: 'btnrow' },
      (() => { const E = emptyFloorLines(), U = missingUpgraders(), up = Math.min(...all.filter((q) => G.levelOf(q) < G.maxLevel(q.k)).map(nextCost), Infinity), cost = total + E.cost + U.cost;   /* empty floors get lines, lines get their Ore Upgraders */
        const extra = [E.floors ? `fill ${E.floors} empty floor${E.floors > 1 ? 's' : ''}` : '', U.n ? `${U.n} Ore Upgrader${U.n > 1 ? 's' : ''}` : ''].filter(Boolean).join(' + ');
        return el('button', { class: 'btn primary', disabled: !(cost > 0) || me.cash < Math.min(up, E.first, U.first), title: 'Buys lines on empty floors, then every missing Ore Upgrader, then +1 level on everything (cheapest first, as far as your cash goes)', onclick: () => send({ t: 'upgradeMany', scope: 'all' }) },
          `⬆️ Upgrade everything +1${extra ? ' + ' + extra : ''}${cost > 0 ? `: $${fmt(cost)}` : ''}`); })(),
      el('button', { class: 'btn', disabled: !total || me.cash < Math.min(...all.filter((q) => G.levelOf(q) < G.maxLevel(q.k)).map(nextCost), Infinity), onclick: () => send({ t: 'upgradeMany', scope: 'all', max: 1 }) }, '⏫ Spend it all on upgrades')));
  const grid = el('div', { class: 'grid' });
  for (const k of G.MACHINE_ORDER) {
    const list = all.filter((q) => q.k === k); if (!list.length) continue;
    const lvSum = list.reduce((a, q) => a + G.levelOf(q), 0), lowest = Math.min(...list.map(G.levelOf)), cost = bulkCost(list);
    grid.append(el('div', { class: 'card' + (cost === 0 ? ' done' : '') },
      el('div', { class: 't' }, el('span', { class: 'sw-i', style: `background:${G.MACHINES[k].color};color:${G.MACHINES[k].color}` }), `${G.MACHINES[k].name} ×${list.length}`),
      el('div', { class: 'small muted' }, `Lowest: ${G.tierName(k, lowest)} · avg ${(lvSum / list.length + 1).toFixed(1)} / ${G.maxLevel(k) + 1}`),
      el('div', { class: 'small' }, G.tierStat(k, lowest)),
      !ok ? '' : el('div', { class: 'btnrow' }, cost ? upgradeBtn('+1 all', cost, () => send({ t: 'upgradeMany', scope: 'kind', k })) : el('span', { class: 'small up' }, '⭐ All maxed'),
        cost ? el('button', { class: 'btn', disabled: me.cash < Math.min(...list.filter((q) => G.levelOf(q) < G.maxLevel(q.k)).map(nextCost)), onclick: () => send({ t: 'upgradeMany', scope: 'kind', k, max: 1 }) }, '⏫ Max') : '')));
  }
  wrap.append(grid);
  return wrap;
}
function upgradeHovered(max) {
  let m = null;
  { let bd = 1.8; for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const q = myMachineAt(Math.floor(S.x) + ox, Math.floor(S.y) + oy); if (q && G.canUpgrade(q.k)) { const d = dist(S.x, S.y, q.x + 0.5, q.y + 0.5); if (d < bd) { bd = d; m = q; } } } }
  if (!m) return toast('Stand next to one of your machines to upgrade it.', 'err');
  if (!G.canUpgrade(m.k)) return toast(`${G.MACHINES[m.k].name}s don't have upgrades.`, 'err');
  upgradeTarget(m, max ? 99 : 1);
}
// ---------- upgrade consoles ----------
// Every conveyor line has ONE console on the aisle in front of its dropper, with a button per upgrade: 🏭 dropper,
// ➡️ conveyors, ✨ each ore upgrader (➕ to add one), 📦 export dock. Consoles face the aisle and never move, labels are
// small, so a full floor of 10 lines stays readable. Click a button (crosshair, or the mouse while it's free);
// hovering shows what it does. After the first Ascension the Upgrade Station on the north wall upgrades a whole floor.
const btnRoot = new THREE.Group(); worldRoot.add(btnRoot);
const BTN = { list: [], consoles: [], sig: null, hover: null, heads: [], headAt: 0 };
const HOLD = { on: false, next: 0 };   /* 👆 hold click on a tower button: it keeps buying (slow; the Quick Fingers perk makes it faster) */
const dome = (r) => { const g = new THREE.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, 0.55, 1); g.userData.keep = true; return g; };
const BTN_GEO = { cap: dome(0.16), rim: keep(cyl(0.21, 0.23, 0.06, 24)), capBig: dome(0.25), rimBig: keep(cyl(0.32, 0.35, 0.07, 28)),
  oct: keep(cyl(0.15, 0.165, 0.075, 8)), octBig: keep(cyl(0.23, 0.25, 0.09, 8)), sq: rbox(0.25, 0.075, 0.25, 0.035, 2), sqBig: rbox(0.38, 0.09, 0.38, 0.05, 2) };
/* 🔘 every kind of button has its own cap shape and a little 3D icon behind it on the panel */
const ICON_MAT = { gold: std('#facc15', { metal: 0.6, rough: 0.3 }), purple: glow('#e879f9', 1.8), green: glow('#4ade80', 1.6), wood: std('#b7791f', { rough: 0.8 }), band: glow('#4ade80', 1.2),
  dark: std('#334155', { metal: 0.6, rough: 0.35 }), steel: std('#cbd5e1', { metal: 0.85, rough: 0.25 }), sky: glow('#38bdf8', 1.6), orange: std('#f97316', { rough: 0.5 }) };
const BTN_STYLE = {
  dropper:  { cap: 'cap', icon: () => [[new THREE.CylinderGeometry(0.075, 0.025, 0.09, 12), ICON_MAT.gold, 0, 0.05, 0], [cyl(0.012, 0.012, 0.04, 6), ICON_MAT.dark, 0, -0.015, 0]] },
  upgrader: { cap: 'oct', icon: () => [[new THREE.TorusGeometry(0.05, 0.012, 6, 16), ICON_MAT.purple, 0, 0.06, 0], [new THREE.OctahedronGeometry(0.025), ICON_MAT.gold, 0, 0.06, 0]] },
  addon:    { cap: 'oct', icon: () => [[box(0.11, 0.03, 0.03), ICON_MAT.green, 0, 0.06, 0], [box(0.03, 0.11, 0.03), ICON_MAT.green, 0, 0.06, 0]] },
  export:   { cap: 'sq', icon: () => [[box(0.09, 0.08, 0.09), ICON_MAT.wood, 0, 0.045, 0], [box(0.094, 0.018, 0.094), ICON_MAT.band, 0, 0.05, 0]] },
  buy:      { cap: 'sq', icon: () => [[box(0.16, 0.025, 0.07), ICON_MAT.dark, 0, 0.02, 0], [box(0.16, 0.012, 0.012), ICON_MAT.steel, 0, 0.04, 0.036], [box(0.16, 0.012, 0.012), ICON_MAT.steel, 0, 0.04, -0.036], [new THREE.OctahedronGeometry(0.025), ICON_MAT.gold, 0, 0.065, 0]] },
  build:    { cap: 'sq', icon: () => [[box(0.13, 0.05, 0.13), ICON_MAT.sky, 0, 0.03, 0], [box(0.1, 0.05, 0.1), ICON_MAT.steel, 0, 0.085, 0], [box(0.07, 0.05, 0.07), ICON_MAT.sky, 0, 0.14, 0], [cyl(0.006, 0.006, 0.12, 4), ICON_MAT.orange, 0.05, 0.23, 0]] },
  all:      { cap: 'oct', icon: () => [[new THREE.ConeGeometry(0.06, 0.07, 4), ICON_MAT.gold, 0, 0.13, 0], [box(0.035, 0.08, 0.035), ICON_MAT.gold, 0, 0.055, 0]] },
};
function buttonIcon(kind, big) {
  const st = BTN_STYLE[kind]; if (!st) return null; const g = new THREE.Group();
  for (const [geo, mat, x, y, z] of st.icon()) { const m = new THREE.Mesh(geo, keep(mat)); m.position.set(x, y, z); m.castShadow = true; g.add(m); }
  g.scale.setScalar(big ? 1.5 : 1); return g;
}
const deskMat = std('#1e293b', { metal: 0.6, rough: 0.4 }), panelMat = std('#334155', { metal: 0.7, rough: 0.3 }), rimMat = std('#cbd5e1', { metal: 0.8, rough: 0.25 }), stripMat = glow('#fde68a', 1.4);
const plinthMat = std('#0f172a', { metal: 0.5, rough: 0.5 }), bezelMat = std('#0b1220', { metal: 0.4, rough: 0.6 }), edgeMat = glow('#38bdf8', 1.6);
function clearButtons() { for (const c of BTN.consoles) { c.removeFromParent(); disposeTree(c); } BTN.consoles = []; BTN.list = []; BTN.hover = null; BTN.spins = []; BTN.heads = []; }
/* 🏭 Kenney Factory Kit pedestals + buttons (CC0): the desk is a row of Kenney machine bodies, each button is a Kenney floor
   button (its base ring in the kit's colours, its cap shape lit green / red / gold by the price as before), line desks get
   a Kenney lever, the line-sale kiosk a traffic light and Build Floor orange warning posts. Until the parts arrive (or if
   they fail) the built-in shapes are used. */
let KBTN = null;
/* every button is the same Kenney round push button; what it upgrades shows in its housing colour and the emblem on its cap
   (the cap itself still lights green / red / gold for affordable / too expensive / maxed) */
const BTN_KIND = { dropper: ['#f97316', '🏭'], upgrader: ['#a855f7', '✨'], addon: ['#06b6d4', '➕'], export: ['#fde047', '📦'], buy: ['#eab308', '🛒'], build: ['#3b82f6', '🏗️'], all: ['#facc15', '⬆️'] };
const _btnKindMat = new Map();
function btnKindMats(kind) {
  let m = _btnKindMat.get(kind); if (m) return m;
  const [col, icon] = BTN_KIND[kind] || BTN_KIND.dropper, cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const c = cv.getContext('2d'); c.fillStyle = 'rgba(15,23,42,.82)'; c.beginPath(); c.arc(64, 64, 60, 0, Math.PI * 2); c.fill();
  c.lineWidth = 8; c.strokeStyle = col; c.stroke(); c.font = '72px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(icon, 64, 70);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.userData.keep = true;
  m = { base: std(col, { metal: 0.45, rough: 0.4 }), emblem: decal(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })) };
  m.base.userData.keep = true; m.emblem.userData.keep = true; _btnKindMat.set(kind, m); return m;
}
const EMBLEM_GEO = { small: keep(new THREE.CircleGeometry(0.105, 28)), big: keep(new THREE.CircleGeometry(0.16, 32)) };
afterFirstFrame(() => loadKenney(['machine', 'button-floor-round', 'button-floor-square', 'warning-traffic', 'warning-orange', 'lever-single']).then((K) => {
  const geo = (list, sx, sy, sz, dy = 0) => list.map((g) => { const c = g.clone(); c.translate(0, dy, 0); c.scale(sx, sy, sz); c.userData.keep = true; return c; });
  const btn = (n, sx, sy) => { const [base, cap] = K.parts[n]; return { base: geo([base], sx, sy, sx)[0], cap: geo([cap], sx, sy, sx, -cap.boundingBox.min.y)[0], baseH: 0.1 * sy, capH: (cap.boundingBox.max.y - cap.boundingBox.min.y) * sy }; };
  for (const g of K.parts['button-floor-round'].concat(K.parts['button-floor-square'])) g.computeBoundingBox();
  KBTN = { mat: K.mat, parts: K.parts,
    round: btn('button-floor-round', 0.75, 0.85), roundBig: btn('button-floor-round', 1.15, 1.1),
    sq: btn('button-floor-square', 0.23, 0.55), sqBig: btn('button-floor-square', 0.34, 0.75) };
  BTN.sig = {};   /* rebuild the consoles with the new parts */
}).catch((e) => console.warn('Kenney button parts did not load, keeping the built-in consoles', e)));
/* a Kenney part as a mesh in the kit material, fitted into a w x h x d box (bottom centre at x, y, z) */
function kenPart(g, name, x, y, z, w, h, d, ry = 0) {
  const geos = KBTN.parts[name]; let bb = KBTN.bb?.[name];
  if (!bb) { bb = new THREE.Box3(); for (const q of geos) { q.computeBoundingBox(); bb.union(q.boundingBox); } (KBTN.bb ??= {})[name] = bb; }
  const sz = bb.getSize(new THREE.Vector3()), turned = Math.abs(Math.sin(ry)) > 0.5;
  const holder = new THREE.Group(); holder.position.set(x, y, z); holder.rotation.y = ry; holder.scale.set((turned ? d : w) / sz.x, h / sz.y, (turned ? w : d) / sz.z);
  for (const q of geos) { const m = new THREE.Mesh(q, KBTN.mat); m.position.y = -bb.min.y; m.castShadow = m.receiveShadow = true; holder.add(m); }
  g.add(holder); return holder;
}
// A desk with a tilted button panel. (x, z) is the desk's centre; it faces +z (south) unless face is given.
const CON_MAT = { hazard: keep(HAZARD_MAT), vent: std('#0b1220', { metal: 0.3, rough: 0.7 }), pipe: std('#475569', { metal: 0.75, rough: 0.3 }), yellow: std('#eab308', { metal: 0.4, rough: 0.4 }),
  amber: glow('#f59e0b', 2.4), green: glow('#4ade80', 2.4), cyan: glow('#22d3ee', 2.2), blue: glow('#38bdf8', 0.9), steel: std('#94a3b8', { metal: 0.85, rough: 0.25 }) };
/* 🗄️ the pedestal under the buttons has its own look per kind: line desks (vents, cable conduit, status lamp), the line-sale
   kiosk (hazard plinth and a beacon on a pole), Build Floor (construction pylons with beacons and a blueprint board) and the
   Upgrade Station (glowing tech columns and a holo ring) */
function consoleDecor(g, style, w, deskH, lamp) {
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  if (KBTN && style === 'line') {
    kenPart(g, 'lever-single', w / 2 + 0.2, 0, -0.05, 0.22, 0.42, 0.3, Math.PI / 2);
    add(cyl(0.025, 0.025, 0.12, 8), CON_MAT.pipe, -w / 2 + 0.1, deskH + 0.06, -0.22);
    add(new THREE.SphereGeometry(0.045, 10, 8), lamp === 'green' ? CON_MAT.green : CON_MAT.amber, -w / 2 + 0.1, deskH + 0.15, -0.22);
  } else if (KBTN && style === 'buy') {
    kenPart(g, 'warning-traffic', w / 2 + 0.18, 0, -0.2, 0.3, 1.55, 0.3);
  } else if (KBTN && style === 'build') {
    for (const sx of [-1, 1]) { kenPart(g, 'warning-orange', sx * (w / 2 + 0.22), 0, -0.12, 0.26, 1.55, 0.26); add(new THREE.SphereGeometry(0.09, 12, 8), CON_MAT.amber, sx * (w / 2 + 0.22), 1.64, -0.12); }
    add(box(w * 0.8, 0.6, 0.04), CON_MAT.blue, 0, deskH + 0.55, -0.33);
    for (let i = 0; i < 4; i++) add(box(w * 0.78, 0.012, 0.01), CON_MAT.steel, 0, deskH + 0.3 + i * 0.16, -0.305);
  } else if (style === 'line') {
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) add(box(0.02, 0.05, 0.26), CON_MAT.vent, sx * (w / 2 + 0.006), 0.22 + i * 0.12, -0.05);
    add(cyl(0.035, 0.035, deskH - 0.2, 10), CON_MAT.pipe, w / 2 - 0.12, 0.07 + (deskH - 0.2) / 2, -0.3);
    add(new THREE.TorusGeometry(0.08, 0.035, 8, 12, Math.PI / 2), CON_MAT.pipe, w / 2 - 0.2, 0.115, -0.3, 0, 0, Math.PI);
    add(cyl(0.025, 0.025, 0.12, 8), CON_MAT.pipe, -w / 2 + 0.1, deskH + 0.06, -0.22);
    add(new THREE.SphereGeometry(0.045, 10, 8), lamp === 'green' ? CON_MAT.green : CON_MAT.amber, -w / 2 + 0.1, deskH + 0.15, -0.22);
  } else if (style === 'buy') {
    add(cyl(0.03, 0.03, 1.5, 8), CON_MAT.steel, w / 2 + 0.12, 0.82, -0.2);
    add(new THREE.ConeGeometry(0.1, 0.16, 12), CON_MAT.amber, w / 2 + 0.12, 1.65, -0.2);
    add(box(0.05, 0.3, 0.05), CON_MAT.hazard, w / 2 + 0.12, 0.25, -0.2);
  } else if (style === 'build') {
    for (const sx of [-1, 1]) { add(rbox(0.2, 1.5, 0.2, 0.03, 2), CON_MAT.yellow, sx * (w / 2 + 0.22), 0.82, -0.12); for (const y of [0.45, 0.95]) add(box(0.205, 0.12, 0.205), CON_MAT.hazard, sx * (w / 2 + 0.22), y, -0.12); add(new THREE.SphereGeometry(0.09, 12, 8), CON_MAT.amber, sx * (w / 2 + 0.22), 1.66, -0.12); }
    add(box(w * 0.8, 0.6, 0.04), CON_MAT.blue, 0, deskH + 0.55, -0.33);
    for (let i = 0; i < 4; i++) add(box(w * 0.78, 0.012, 0.01), CON_MAT.steel, 0, deskH + 0.3 + i * 0.16, -0.305);
  } else if (style === 'station') {
    for (const sx of [-1, 1]) { add(cyl(0.11, 0.13, 1.6, 14), CON_MAT.steel, sx * (w / 2 + 0.2), 0.87, -0.1); for (const y of [0.5, 0.95, 1.4]) add(new THREE.TorusGeometry(0.135, 0.025, 8, 20), CON_MAT.cyan, sx * (w / 2 + 0.2), y, -0.1, Math.PI / 2); }
    const ring = add(new THREE.TorusGeometry(0.35, 0.022, 8, 32), CON_MAT.cyan, 0, deskH + 1.45, -0.05, Math.PI / 2); (BTN.spins ??= []).push(ring);
  }
}
function makeConsole({ x, z, y, header, buttons, big, face = 0, headerColor = '#fde68a', style = 'line', lamp }) {
  const n = buttons.length, gap = big ? 0.95 : 0.62, w = consoleWidth(n, big), deskH = big ? 1.0 : 0.8;
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = face; btnRoot.add(g); BTN.consoles.push(g);
  // a plinth, the desk with glowing front edges and a lit strip, and a tilted panel with a dark bezel around the buttons
  const plinth = new THREE.Mesh(rbox(w + 0.14, 0.07, 0.58, 0.03, 2), plinthMat); plinth.position.set(0, 0.035, -0.05); plinth.receiveShadow = true;
  const desk = new THREE.Mesh(rbox(w, deskH - 0.07, 0.42, 0.08, 3), deskMat); desk.position.set(0, 0.07 + (deskH - 0.07) / 2, -0.05); desk.castShadow = desk.receiveShadow = true;
  const strip = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, w * 0.8, 4, 10), stripMat); strip.rotation.z = Math.PI / 2; strip.position.set(0, deskH * (big || n <= 4 ? 0.3 : 0.55), 0.168);   /* low, under the price + stat labels (staggered 5+ button desks: between the two label rows) */
  const edges = [-1, 1].map((sx) => { const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, deskH - 0.2, 4, 8), edgeMat); e.position.set(sx * (w / 2 - 0.05), 0.07 + (deskH - 0.14) / 2, 0.16); return e; });
  const panel = new THREE.Group(); panel.position.set(0, deskH + 0.03, 0); panel.rotation.x = 0.5;   // tilted toward the player
  panel.add(new THREE.Mesh(rbox(w + 0.06, 0.05, 0.54, 0.024, 2), bezelMat)); { const face = new THREE.Mesh(rbox(w - 0.06, 0.06, 0.42, 0.028, 2), panelMat); face.position.y = 0.012; panel.add(face); }
  if (style === 'buy' || style === 'build') plinth.material = CON_MAT.hazard;
  if (KBTN) {   /* a row of Kenney machine bodies (turned so their long side runs along the desk) instead of the rounded box */
    const n = Math.max(1, Math.round(w / 1.0)), tw = w / n;
    for (let i = 0; i < n; i++) kenPart(g, 'machine', -w / 2 + tw * (i + 0.5), 0.07, -0.05, tw, deskH - 0.07, 0.42, Math.PI / 2);
    g.add(plinth, strip, panel);
  } else g.add(plinth, desk, strip, ...edges, panel);
  consoleDecor(g, style, w, deskH, lamp);
  if (header) { const hs = cachedSprite(header, { color: headerColor, size: 40, scale: big ? 0.55 : 0.36 }); hs.position.set(0, deskH + (big ? 1.0 : 0.74), -0.05); g.add(hs); g.userData.head = { hs, color: headerColor, scale: big ? 0.55 : 0.36 }; }
  buttons.forEach((b, i) => {
    const bs = BTN_STYLE[b.kind] || BTN_STYLE.dropper, kb = KBTN && KBTN['round' + (big ? 'Big' : '')];
    const bx = -((n - 1) * gap) / 2 + i * gap, capY = kb ? 0.035 + kb.baseH : big ? 0.115 : 0.09;
    const cg = kb ? kb.cap : bs.cap === 'cap' ? (big ? BTN_GEO.capBig : BTN_GEO.cap) : BTN_GEO[bs.cap + (big ? 'Big' : '')];
    const cap = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.9, roughness: 0.35, metalness: bs.cap === 'cap' ? 0 : 0.2 }));
    const rim = kb ? new THREE.Mesh(kb.base, btnKindMats(b.kind).base) : new THREE.Mesh(big ? BTN_GEO.rimBig : BTN_GEO.rim, rimMat); rim.position.set(bx, kb ? 0.035 : 0.045, 0); rim.castShadow = !!kb; cap.position.set(bx, capY, 0); panel.add(rim, cap);
    if (kb) { const em = new THREE.Mesh(EMBLEM_GEO[big ? 'big' : 'small'], btnKindMats(b.kind).emblem); em.rotation.x = -Math.PI / 2; em.position.y = kb.capH + 0.02; em.renderOrder = 2; cap.add(em); }
    const ic = buttonIcon(b.kind, big); if (ic) { ic.position.set(bx, 0.05, big ? -0.2 : -0.16); ic.rotation.x = -0.5; panel.add(ic); }
    /* just the price, on the desk front right below its button (the button's colour + emblem say what it upgrades) */
    const label = cachedSprite(b.socket ? b.label : priceTag(b.cost), { color: b.socket ? '#67e8f9' : !(b.cost > 0) ? '#fde68a' : '#fff', size: 40, scale: big ? 0.4 : 0.26, bg: 'rgba(0,0,0,.55)' });
    const ly = deskH - (big ? 0.2 : 0.11) - (n > 4 && !big ? (i % 2) * 0.36 : 0);   /* price + stat stay clear of the glowing strip */ label.position.set(bx, ly, 0.3); g.add(label);
    if (b.stat && b.cost > 0) { const st = cachedSprite(b.stat, { color: '#86efac', size: 40, scale: big ? 0.26 : 0.15, bg: 'rgba(0,0,0,.78)' }); st.position.set(bx, ly - (big ? 0.22 : 0.145), 0.3); g.add(st); }   /* what the press changes, under the price */
    const wp = new THREE.Vector3(bx, 0, 0).applyEuler(g.rotation).add(g.position);
    const bt = { g, cap, capY, label, cost: b.cost, socket: b.socket, action: b.action, info: b.info, title: b.title, machine: b.machine, big: !!big, press: 0, x: wp.x, z: wp.z, hit: [cap] };
    cap.userData.btn = bt; BTN.list.push(bt);
  });
  return g;
}
const consoleWidth = (n, big) => Math.max(big ? 1.3 : 0.9, n * (big ? 0.95 : 0.62) + 0.25);
const priceTag = (c) => (c > 0 ? '$' + fmt(c) : '⭐ max');
const upInfo = (name, from, to, maxed) => (maxed ? `${name} · ⭐ max level` : `${name}<br><span class="muted">${from}</span> → <span class="up">${to}</span>`);
const THEME_GLASS = new THREE.Color('#bfe3ff'), THEME_WHITE = new THREE.Color('#ffffff');
const GHOST_MAT = keep(decal(new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.22, depthWrite: false })));
// Everything a floor still needs: the missing lines plus completing every line (approximate for unbought lines)
function rebuildButtons(home, f) {
  clearButtons(); if (!home || !home.foot) return;
  const y0 = f * G.TOWER.FH + 0.1, F = home.foot, all = home.machines;
  const place = (S0, buttons, header, opts = {}) => { const w = consoleWidth(buttons.length); return makeConsole({ x: F.x0 + S0.x0 + 0.1 + w / 2, z: F.y0 + S0.row + 1.45, y: y0, header, buttons, ...opts }); };
  for (let slot = 0; slot < G.LINES.PER_FLOOR; slot++) {
    const L = lineInfo(all, F, f, slot); if (!L) continue;
    const S0 = G.LINE_SLOTS[slot], d = L.dropper, sh = !!d.sh, dl = G.levelOf(d), dMax = dl >= G.maxLevel('dropper'), dc = dMax ? 0 : nextCost(d), buttons = [];
    buttons.push({ kind: 'dropper', label: `🏭 ${priceTag(dc)}`, cost: dc, machine: d, title: sh ? '✨ SHINY Dropper' : 'Dropper', stat: dMax ? '' : `${G.TOWER.tiers[dl].rate} → ${G.TOWER.tiers[dl + 1].rate} ore/s`, action: () => upgradeTarget(d, 1),
      info: upInfo(`${sh ? '✨ SHINY ' : ''}Dropper ${G.tierName('dropper', dl)}${dMax ? '' : ' → ' + G.tierName('dropper', dl + 1)}`, G.tierStat('dropper', dl), dMax ? '' : G.tierStat('dropper', dl + 1), dMax) + (sh ? `<br><span class="up">✨ SHINY dropper · ×${G.SHINY.rate} speed!</span>` : '') });
    for (const u of L.ups) {
      const ul = G.levelOf(u), uMax = ul >= G.maxLevel('upgrader'), uc = uMax ? 0 : nextCost(u);
      buttons.push({ kind: 'upgrader', label: `✨ ${priceTag(uc)}`, cost: uc, machine: u, title: 'Ore Upgrader', stat: `×${G.upgraderMult(ul)} → ×${G.upgraderMult(ul + 1)}`, action: () => upgradeTarget(u, 1), info: upInfo('Ore Upgrader', `ore value ×${G.upgraderMult(ul)}`, `×${G.upgraderMult(ul + 1)}`, uMax) });
    }
    if (L.freeAddon) { const ac = G.addonCost(G.absF(S.me.asc, f) + slot / 10, L.ups.length); buttons.push({ kind: 'addon', label: `➕ ${priceTag(ac)}`, cost: ac, title: 'Add an Ore Upgrader', stat: '+1 upgrader', action: () => send({ t: 'buyAddon', f, slot }), info: `Add an Ore Upgrader to this line (${L.ups.length + 1}/${G.LINES.UPG_AT.length})<br><span class="muted">ore riding through is worth ×${G.upgraderMult(0)} or more</span>` }); }
    if (L.exp) { const el_ = G.levelOf(L.exp), eMax = el_ >= G.maxLevel('export'), ec = eMax ? 0 : nextCost(L.exp); buttons.push({ kind: 'export', label: `📦 ${priceTag(ec)}`, cost: ec, machine: L.exp, title: 'Export Dock', stat: `+${Math.round(G.exportBonus(el_) * 100)}% → +${Math.round(G.exportBonus(el_ + 1) * 100)}%`, action: () => upgradeTarget(L.exp, 1), info: upInfo('Export Dock', G.tierStat('export', el_) || '+0% bonus cash per item', G.tierStat('export', el_ + 1), eMax) }); }
    buttons.push({ kind:'addon', socket:true, cost:0, label:G.MODULES[d.mod]?.name || 'Fit', title:'Line modules', info:'◆ Compare Speed, Value and Luck', action:()=>openModules(f,slot) });
    const LP = G.lineProgress(all, F, f, slot), lpct = Math.round((LP.pts / LP.max) * 100), todo = lpct >= 100 ? '✅ maxed' : `· ${lpct}% upgraded`;
    const it = G.ITEMS[G.oreOfFloor(G.absF(S.me.asc, d.f))], text = (v) => `${sh ? '✨ SHINY · ' : ''}${G.tierName('dropper', dl)} · ${it.name} ${fmt(it.price * G.lineValueMult(slot, d.f))} · ${v == null ? '$…' : '$' + fmt(v)}/s ${todo}`, txt = text(lineIps(f, slot));
    const cg = place(S0, buttons, txt, { headerColor: sh ? '#f0abfc' : (lpct >= 100 ? '#86efac' : undefined), lamp: lpct >= 100 ? 'green' : 'amber' });
    if (cg.userData.head) BTN.heads.push({ ...cg.userData.head, f, slot, text, txt });   /* 💵 income per second, kept live by updateButtons */
  }
  // 🛒 the next free line slot: a ghost outline on the floor and a console to buy it
  const used = G.usedSlots(all, F, f);
  if (used.size < G.LINES.PER_FLOOR) {
    let slot = 0; while (used.has(slot)) slot++;
    const S0 = G.LINE_SLOTS[slot], cost = G.lineCost(G.absF(S.me.asc, f), used.size);
    const ghost = new THREE.Mesh(box(G.LINES.LEN, 0.04, 0.9), GHOST_MAT); ghost.position.set(F.x0 + S0.x0 + G.LINES.LEN / 2, y0 + 0.03, F.y0 + S0.row + 0.5); btnRoot.add(ghost); BTN.consoles.push(ghost);
    place(S0, [{ kind: 'buy', label: `🛒 ${priceTag(cost)}`, cost, title: 'Buy a conveyor line', stat: '+1 line', action: () => send({ t: 'buyLine', f, slot }), info: `Buy conveyor line ${used.size + 1} of ${G.LINES.PER_FLOOR} on this floor<br><span class="muted">Dropper → conveyors → Export Dock</span>` }], `🛒 Line ${used.size + 1}/${G.LINES.PER_FLOOR} for sale`, { headerColor: '#86efac', style: 'buy' });
  }
  // 🏗️ your top floor: a console that builds the next floor (or tells you to Ascend when the set is full)
  if (f === S.me.floors - 1) {
    const cap = G.maxFloorsFor(S.me.asc), bx = F.x0 + 5.6, bz = F.y0 + 0.75;
    if (S.me.floors < cap) {
      const cost = G.floorPrice(S.me, S.me.floors), nf = S.me.floors + 1, ore = G.oreOfFloor(G.absF(S.me.asc, S.me.floors));
      makeConsole({ x: bx, z: bz, y: y0, big: true, style: 'build', headerColor: '#86efac', header: `🏗️ BUILD FLOOR ${nf}`, buttons: [{ kind: 'build', label: `🏗️ ${priceTag(cost)}`, cost, title: `Build floor ${nf}`, stat: ore !== G.oreOfFloor(G.absF(S.me.asc, S.me.floors - 1)) ? `+10 slots · 💎 ${G.ITEMS[ore].name}` : '+10 line slots', action: () => send({ t: 'buildFloor', n: 1 }),
        info: `Floor ${nf}: 10 more line slots${ore !== G.oreOfFloor(G.absF(S.me.asc, S.me.floors - 1)) ? `<br><span class="up">💎 New ore: ${G.ITEMS[ore].name} (${fmt(G.orePriceAt(S.me.asc, S.me.floors))} each)</span>` : `<br><span class="muted">drops ${G.ITEMS[ore].name}</span>`}` }] });
    } else { const t = cachedSprite('⭐ Floor set complete! Ascend in the Tower panel (V)', { color: '#fde68a', size: 44, scale: 0.6 }); t.position.set(bx, y0 + 2.2, F.y0 + 0.4); btnRoot.add(t); BTN.consoles.push(t); }
  }
  // 🔧 the Upgrade Station on the north wall: whole-floor upgrades (after the first Ascension)
  const mine = all.filter((q) => (q.f || 0) === f && G.canUpgrade(q.k)); if (!mine.length) return;
  const sx = F.x0 + 12, sz = F.y0 + 0.75;
  if (!bulkUnlocked()) {
    const lock = cachedSprite('🔒 Upgrade Station · a perk in the Prestige Shop (K)', { color: '#94a3b8', size: 40, scale: 0.5 }); lock.position.set(sx, y0 + 2.2, F.y0 + 0.3); btnRoot.add(lock); BTN.consoles.push(lock);
    return;
  }
  const ICON = { dropper: '🏭', upgrader: '✨', export: '📦' }, everything = bulkCost(mine);
  const buttons = [{ kind: 'all', label: `⬆ All ${priceTag(everything)}`, cost: everything, title: 'Upgrade everything', stat: 'every machine +1 level', action: () => send({ t: 'upgradeMany', scope: 'all', f }), info: `Every machine on floor ${f + 1} goes up one level<br><span class="muted">cheapest first, as far as your cash goes</span>` }];
  for (const k of ['dropper', 'upgrader', 'export']) {
    const list = mine.filter((q) => q.k === k); if (!list.length) continue; const cost = bulkCost(list), lowest = Math.min(...list.map(G.levelOf));
    buttons.push({ kind: k === 'export' ? 'export' : k, label: `${ICON[k]} ${priceTag(cost)}`, cost, title: `All ${G.MACHINES[k].name}s`, stat: `${list.length} × +1 level`, action: () => send({ t: 'upgradeMany', scope: 'kind', k, f }), info: `All ${list.length} ${G.MACHINES[k].name}s on this floor +1 level<br><span class="muted">lowest is ${G.tierName(k, lowest)}: ${G.tierStat(k, lowest)}</span>` });
  }
  makeConsole({ x: sx, z: sz, y: y0, big: true, style: 'station', header: `🔧 UPGRADE STATION · floor ${f + 1}`, buttons });
}
function pressButton(b) {
  if (!b) return false;
  b.press = 0.2;
  if (b.socket) { b.action(); return true; }
  if (!(b.cost > 0)) { sfx('error'); toast('That is maxed out!', 'err'); return true; }
  if (S.me.cash < b.cost) { sfx('error'); toast(`You need $${fmt(b.cost)} for that (you have $${fmt(S.me.cash)}).`, 'err'); return true; }
  sfx('place'); handPoke(); b.action();
  const t = b.machine ? { x: b.machine.x + 0.5, y: b.machine.y + 0.5 } : { x: b.x, y: b.z };
  burstWorld(t.x, t.y, '#4ade80', 22, S.f * G.TOWER.FH + 1); burstWorld(t.x, t.y, '#fde68a', 10, S.f * G.TOWER.FH + 1.4);
  return true;
}
// Raycast the buttons from a screen point (NDC); returns the button under it
const _hitList = [];
function buttonAt(nx, ny) {
  if (!BTN.list.length) return null;
  _hitList.length = 0; for (const b of BTN.list) _hitList.push(b.cap);
  ndc.set(nx, ny); raycaster.setFromCamera(ndc, camera);
  const h = raycaster.intersectObjects(_hitList, false)[0]; return h && h.distance < 12 ? h.object.userData.btn : null;
}
function updateButtons(dt) {
  const me = S.me, home = me && S.chunks.get(G.ck(me.home[0], me.home[1]));
  const inside = home && S.towerChunk === home.k && !S.inMine && !S.map && !(me && me.padsProto);
  const sig = inside ? home.machines : null;
  if (sig !== BTN.sig || S.f !== BTN.f || bulkUnlocked() !== BTN.bulk || (S.me && S.me.asc) !== BTN.asc || (S.me && S.me.floors) !== BTN.floors || (S.me && S.me.topLines) !== BTN.top || (S.me && S.me.topReady) !== BTN.ready) { BTN.top = S.me && S.me.topLines; BTN.ready = S.me && S.me.topReady; BTN.sig = sig; BTN.f = S.f; BTN.bulk = bulkUnlocked(); BTN.asc = S.me && S.me.asc; BTN.floors = S.me && S.me.floors; if (inside) { rebuildButtons(home, S.f); const r = mergeStatic(btnRoot, (o) => !!o.userData.btn || o.material === GHOST_MAT); BTN.consoles.push(...r.made); } else clearButtons(); }   /* ~150 console meshes -> a few draws */
  btnRoot.visible = !!inside;
  const locked = aimLocked();
  if (!inside) { HOLD.on = false; $('crosshair').classList.remove('hot'); if (cv.style.cursor) cv.style.cursor = ''; return; }
  // locked: what the crosshair points at · free mouse: what the cursor is over (one cursor either way)
  BTN.hover = !firstPerson() || modalKind ? null : locked ? buttonAt(0, 0) : buttonAt((S.mouse.x / innerWidth) * 2 - 1, -(S.mouse.y / innerHeight) * 2 + 1);
  if (BTN.heads.length && performance.now() - BTN.headAt > 1000) {   /* 💵 line headers: refresh each line's $/s (asks the server every few s) */
    BTN.headAt = performance.now(); wantLineIncome();
    for (const h of BTN.heads) { const t = h.text(lineIps(h.f, h.slot)); if (t === h.txt) continue; h.txt = t; const n = cachedSprite(t, { color: h.color, size: 40, scale: h.scale }); h.hs.material = n.material; h.hs.scale.copy(n.scale); }
  }
  if (HOLD.on) {   /* keep pressing what's under the cursor / crosshair; stop quietly when you can't afford it, it's maxed or you look away */
    const hb = BTN.hover, now = performance.now(); if (hb) HOLD.lost = 0; else HOLD.lost ||= now;   /* a rebuilt console can miss the ray for a frame: only let go after 250 ms off the button */
    if (modalKind || (!hb && now - HOLD.lost > 250)) HOLD.on = false;
    else if (hb && now >= HOLD.next) { if (hb.cost > 0 && me.cash >= hb.cost) { pressButton(hb); HOLD.next = performance.now() + 1000 * G.holdBuyGap(G.shopLv(me, 'holdBuy')); } else HOLD.on = false; }   /* wall clock, so low fps doesn't slow it */
  }
  const want = BTN.hover && !locked ? 'pointer' : ''; if (cv.style.cursor !== want) cv.style.cursor = want;
  const pulse = Math.sin(performance.now() / 250) * 0.25;
  if (BTN.spins) for (const r of BTN.spins) { r.rotation.z += dt * 1.2; r.position.y += Math.sin(performance.now() / 600) * 0.0008; }
  const nowB = performance.now();
  for (const b of BTN.list) {
    const ok = b.cost > 0 && me.cash >= b.cost, col = b.socket ? 0x22d3ee : !(b.cost > 0) ? 0xfacc15 : ok ? 0x22c55e : 0xef4444;
    b.cap.material.color.setHex(col); b.cap.material.emissive.setHex(col); b.cap.material.emissiveIntensity = (b === BTN.hover ? 2.2 : 0.8) + (ok ? pulse : 0);
    b.press = Math.max(0, b.press - dt); b.cap.position.y = b.capY - (b.press > 0 ? (KBTN ? 0.03 : 0.05) : 0); b.cap.scale.setScalar(b === BTN.hover ? 1.18 : 1);
    { const sh = juiceAff(b.jk ??= 'btn' + S.f + ':' + Math.round(b.x * 4) + ',' + Math.round(b.z * 4), ok, nowB, HOLD.on);   /* J4: shimmer once the moment it becomes affordable */
      if (sh) { b.shimAt = nowB; b.cap.getWorldPosition(_jv); juiceSpark(_jv.x, _jv.y + 0.1, _jv.z, '#bbf7d0', 8); }
      if (b.shimAt) { const s = (nowB - b.shimAt) / 700; if (s >= 1) b.shimAt = 0; else { const w = Math.sin(s * Math.PI); b.cap.material.emissiveIntensity += 3 * w; b.cap.scale.multiplyScalar(1 + 0.3 * w); } } }
  }
  $('crosshair').classList.toggle('hot', !!BTN.hover);
}

// ---------- conveyor lines (replaces the build menu) ----------
let linesFloor = null;
// ===== Module bench
function openModules(f,slot) {
  openModal('modules',{ f,slot,back:modalKind === 'lines' ? 'lines' : 'tower' });
  send({ t:'modules',f });
}
function modulePanel(body,q) {
  const { f,quote } = q;
  const floor = el('select',{ class:'lm-pick','aria-label':'Floor',onchange:e=>{
    q.f = +e.target.value; q.slot = null; q.quote = null; renderModal(); send({ t:'modules',f:q.f });
  }});
  for (let i=0;i<S.me.floors;i++) floor.append(el('option',{value:i},'Floor '+(i+1)));
  floor.value = f;
  body.append(el('div',{class:'btnrow'},el('button',{class:'btn',onclick:()=>openModal(q.back)},'← Back'),floor,
    el('button',{class:'btn',onclick:()=>send({t:'modules',f})},'Refresh estimates')));
  if (!quote) return body.append('Checking lines…');
  const r = quote.rows.find(x=>x.slot===q.slot) || quote.rows[0];
  if (!r) return body.append(el('h3',{},'Build a line here to fit a module.'));
  const ore = G.oreOfFloor(G.absF(quote.asc,f)), chips = el('div',{class:'socket-strip'});
  for (const row of quote.rows) {
    const v = G.MODULES[row.current.id];
    chips.append(el('button',{class:'btn',style:'color:'+(v?.color || '#bccada'),'aria-pressed':row===r,onclick:()=>{q.slot=row.slot; renderModal();}},
      (v?.icon || '○')+' '+(row.slot+1)));
  }
  const money = x => '$'+(x<100?x.toFixed(2):fmt(x));
  const stats = x => x.rate.toFixed(2)+' ore/s · '+(100*x.gild).toFixed(1)+'% gilded';
  const panel = el('div',{class:'socket-panel'},el('h2',{},swatch(ore),G.ITEMS[ore].name+' · Line '+(r.slot+1)),chips,
    el('div',{class:'socket-now'},el('strong',{},(G.MODULES[r.current.id]?.name || 'Empty socket')+' · '+money(r.current.ips)+'/s'),el('span',{},stats(r.current))));
  const grid = el('div',{class:'socket-grid'});
  for (const v of r.options) {
    const spec = G.MODULES[v.id], delta = v.ips-r.current.ips, active = v.id===r.current.id;
    const fit = el('button',{class:'btn',disabled:active||!quote.allowed,onclick:()=>{
      send({t:'modules',id:v.id,slot:r.slot,fee:r.fee,f,asc:quote.asc});
    }},active?'Fitted':r.fee?'Swap · $'+fmt(r.fee):'Fit free');
    grid.append(el('div',{class:'socket-card',style:'--tone:'+spec.color},el('strong',{},spec.icon+' '+spec.name),el('span',{},spec.desc),
      el('b',{},money(v.ips)+'/s'),el('span',{},stats(v)),el('span',{style:'color:'+(delta<0?'#fda4af':'#86efac')},
      (delta<0?'−':'+')+money(Math.abs(delta))+'/s'+(v.limited?' · Belt limit':'')),fit));
  }
  panel.append(grid,el('div',{class:'small muted'},quote.allowed?'One module per line. Swaps cost 5% of the line price, rounded up. Modules reset on Ascension. Estimates include current buffs and pledges.':'Visit this floor to fit modules, or unlock the Lines Menu perk for remote access.'));
  body.append(panel);
}
function lineInfo(machines, F, f, slot) {
  const S0 = G.LINE_SLOTS[slot], y = F.y0 + S0.row, x0 = F.x0 + S0.x0, at = (i) => machines.find((q) => q.x === x0 + i && q.y === y && (q.f || 0) === f);
  const dropper = at(0); if (!dropper || dropper.k !== 'dropper') return null;
  const belts = [], ups = [];
  for (let i = 1; i < G.LINES.LEN - 1; i++) { const q = at(i); if (q && q.k === 'belt') belts.push(q); if (q && q.k === 'upgrader') ups.push(q); }
  return { slot, dropper, belts, ups, exp: at(G.LINES.LEN - 1), freeAddon: G.LINES.UPG_AT.some((i) => at(i) && at(i).k === 'belt') };
}
// ---------- Lines menu: built ONCE per floor, then patched in place ----------
// (it used to be rebuilt from scratch on every income/chunk/me update, about once a second, which ate clicks and moved buttons)
// Every floor shows all 10 slots as fixed rows; buttons have fixed widths, so nothing ever shifts under the mouse.
const LM = { root: null, f: -1, rows: [], H: null };
const lmFloor = () => Math.max(0, Math.min(S.me.floors - 1, linesFloor ?? S.f));
const lmSet = (e, k, v) => { if (e[k] !== v) e[k] = v; };
const lmVis = (e, on) => { const v = on ? '' : 'hidden'; if (e.style.visibility !== v) e.style.visibility = v; };
function lmGo(f) { if (!S.me) return; f = Math.max(0, Math.min(S.me.floors - 1, f)); if (f === LM.f) return; linesFloor = f; sfx('click'); renderModal(); }
function lmBtn(cls, title, onclick, onright) {
  const b = el('button', { class: 'btn lm-b ' + cls, title, onclick: (e) => { e.preventDefault(); onclick(e); } });
  if (onright) b.oncontextmenu = (e) => { e.preventDefault(); if (!b.disabled) onright(); };
  return b;
}
function lineUpgradables(all, F, f, slot) { const S0 = G.LINE_SLOTS[slot], y = F.y0 + S0.row, x0 = F.x0 + S0.x0; return all.filter((q) => (q.f || 0) === f && q.y === y && q.x >= x0 && q.x < x0 + G.LINES.LEN && G.canUpgrade(q.k)); }
function renderLines(body) {
  wantLineIncome();
  const f = lmFloor();
  if (!(LM.root && LM.f === f && body.contains(LM.root))) buildLines(body, f);
  updateLines();
}
function buildLines(body, f) {
  const me = S.me, cap = G.LINES.PER_FLOOR, ore = G.oreOfFloor(G.absF(me.asc, f)); LM.f = f; LM.rows = [];
  const H = LM.H = {
    prev: el('button', { class: 'btn', title: 'Floor down (← or [)', onclick: () => lmGo(LM.f - 1) }, '◀'),
    next: el('button', { class: 'btn', title: 'Floor up (→ or ])', onclick: () => lmGo(LM.f + 1) }, '▶'),
    pick: el('select', { class: 'lm-pick', title: 'Jump to a floor', onchange: (e) => lmGo(+e.target.value) }),
    title: el('b', { class: 'lm-title' }), sub: el('div', { class: 'small muted lm-sub' }), fill: el('div', { class: 'lm-fill' }),
    buy: lmBtn('primary lm-wide', 'Buy the next conveyor line on this floor', () => send({ t: 'buyLine', f: LM.f })),
    buyAll: lmBtn('primary lm-wide', 'Buy every free line on this floor (as many as your cash covers)', () => send({ t: 'buyAllLines', f: LM.f })),
    maxAll: lmBtn('lm-wide', 'Upgrade every dropper, Ore Upgrader and Export Dock on this floor, cheapest first, as far as your cash goes', () => send({ t: 'upgradeMany', scope: 'floor', f: LM.f })),
    tpSlot: el('div', {}),
    frBack: el('div', {}),
  };
  const list = el('div', { class: 'lm-list' });
  for (let slot = 0; slot < cap; slot++) {
    const r = { slot, d: null, row: null };
    r.name = el('span', { class: 'lm-nm' }); r.shiny = el('span', { class: 'shiny-tag hidden', title: `Shiny dropper · ×${G.SHINY.rate} speed!` }, '✨ SHINY'); r.ips = el('div', { class: 'lm-ips' }); r.info = el('div', { class: 'lm-info small muted' });
    r.fill = el('i'); r.pct = el('span', { class: 'lm-pct small' });
    r.drop = lmBtn('', "Upgrade this line's dropper (right-click: as far as you can afford)", () => r.d && upgradeTarget(r.d, 1), () => r.d && upgradeTarget(r.d, 99));
    r.add = lmBtn('', 'Swap a conveyor of this line for an Ore Upgrader', () => send({ t: 'buyAddon', f: LM.f, slot }));
    r.max = lmBtn('primary', 'Max this line: dropper, Ore Upgraders and Export Dock, as far as your cash goes', () => (r.d ? send({ t: 'upgradeMany', scope: 'slot', f: LM.f, slot }) : send({ t: 'buyLine', f: LM.f, slot })));
    r.row = el('div', { class: 'lm-row' },
      el('div', { class: 'lm-c1' }, el('div', { class: 'lm-t' }, el('b', {}, `${slot + 1}`), swatch(ore), r.name, r.shiny), r.info),
      r.ips, el('div', { class: 'lm-prog' }, el('div', { class: 'lm-bar' }, r.fill), r.pct), r.drop, r.add, r.max);
    LM.rows.push(r); list.append(r.row);
  }
  LM.root = el('div', { class: 'lm' },
    H.frBack,
    el('h2', {}, '🛒 Conveyor lines'),
    el('div', { class: 'lm-head' }, H.prev, H.pick, H.next, el('div', { class: 'lm-htext' }, H.title, H.sub)),
    el('div', { class: 'lm-bar big' }, H.fill),
    H.tpSlot,
    el('div', { class: 'lm-actions' }, H.buy, H.buyAll, H.maxAll, el('button',{class:'btn',onclick:()=>openModules(f)},'◆ Modules'), el('span', { class: 'small muted' }, TOUCH ? 'Use ◀ ▶ or floor picker · tap ⏫ Max to upgrade a line' : '← → change floor · right-click ⬆ Dropper to max it')),
    list);
  body.append(LM.root);
}
function updateLines() {
  const me = S.me, f = LM.f, H = LM.H, F = G.footOf(me.home), all = myTowerMachines(), cap = G.LINES.PER_FLOOR, cash = me.cash;
  const used = G.usedSlots(all, F, f), af = G.absF(me.asc, f), ore = G.oreOfFloor(af), next = G.lineCost(af, used.size), UPG = G.LINES.UPG_AT.length;
  const drill = clientDrillMult(), floorTpLines = [];
  lmSet(H.prev, 'disabled', f <= 0); lmSet(H.next, 'disabled', f >= me.floors - 1);
  if (H.pick.options.length !== me.floors) { H.pick.innerHTML = ''; for (let i = 0; i < me.floors; i++) H.pick.append(el('option', { value: i }, `Floor ${i + 1}`)); }
  lmSet(H.pick, 'value', String(f));
  lmSet(H.title, 'textContent', `Floor ${f + 1} of ${me.floors} · ${G.ITEMS[ore].name}`);
  const activeJob = me.freight && !me.freight.local && !me.freight.result ? me.freight : null;
  if (activeJob && (S.freightInspect || activeJob.ore === ore)) {
    ensureFreightCss();
    H.frBack.replaceChildren(el('div', { class: 'fr-back-bar' },
      el('span', {}, `🚂 Active freight: ${G.ITEMS[activeJob.ore].name} (${activeJob.count.toLocaleString()}/${activeJob.target.toLocaleString()} · ${freightTime(freightLiveLeft(activeJob))} left)`),
      el('button', { class: 'btn primary fr-back-btn', onclick: () => openModal('goals') }, '← Return to Forecast')));
  } else H.frBack.replaceChildren();
  const mine = all.filter((q) => (q.f || 0) === f), pr = G.floorProgress(mine, F, f), tier = Math.max(G.medalOfProgress(pr), (me.medals && me.medals[f]) | 0);
  let tot = 0, known = false, floorCheap = Infinity, shinyN = 0;
  for (const q of mine) if (G.canUpgrade(q.k) && G.levelOf(q) < G.maxLevel(q.k)) floorCheap = Math.min(floorCheap, nextCost(q));
  for (const r of LM.rows) {
    const L = lineInfo(all, F, f, r.slot); r.row.classList.toggle('empty', !L);
    if (!L) {
      r.d = null; r.row.classList.remove('is-shiny'); r.shiny.classList.add('hidden'); lmSet(r.name, 'textContent', 'empty slot'); lmSet(r.info, 'textContent', ''); lmSet(r.ips, 'textContent', ''); lmVis(r.drop, false); lmVis(r.add, false); r.fill.style.width = '0%'; lmSet(r.pct, 'textContent', '');
      const can = used.size < cap; lmVis(r.max, can); lmSet(r.max, 'textContent', `🛒 $${fmt(next)}`); lmSet(r.max, 'disabled', !can || cash < next); continue;
    }
    const d = L.dropper, sh = !!d.sh, dl = G.levelOf(d), bl = L.belts.length ? Math.min(...L.belts.map(G.levelOf)) : 0, v = lineIps(f, r.slot); r.d = d;
    if (sh) shinyN++;
    r.row.classList.toggle('is-shiny', sh); r.shiny.classList.toggle('hidden', !sh);
    const tp = G.lineThroughput(d, bl, drill);
    floorTpLines.push({ dropper: d, beltLv: bl });
    if (v !== null) { tot += v; known = true; }
    lmSet(r.name, 'textContent', `${fmt(G.ITEMS[ore].price * G.lineValueMult(r.slot, f))} each`);
    lmSet(r.info, 'textContent', `${G.tierName('dropper', dl)} · ${tp.eff.toFixed(2)}/${tp.cap.toFixed(0)} ore/s${tp.capped ? ' ⚠Cap' : ''} · ${G.BELT_TIERS[Math.min(3, bl)].name} · ✨ ${L.ups.length}/${UPG}${L.exp ? ' · ' + G.tierName('export', G.levelOf(L.exp)) : ''}`);
    lmSet(r.ips, 'textContent', v === null ? '…' : `$${fmt(v)}/s`);
    const LP = G.lineProgress(all, F, f, r.slot), pc = Math.round((LP.pts / LP.max) * 100); r.fill.style.width = pc + '%'; lmSet(r.pct, 'textContent', pc >= 100 ? '✅ 100%' : pc + '%');
    lmVis(r.drop, true);
    if (dl < G.maxLevel('dropper')) { const c = nextCost(d); lmSet(r.drop, 'textContent', `⬆ Dropper $${fmt(c)}`); lmSet(r.drop, 'disabled', cash < c); } else { lmSet(r.drop, 'textContent', '⭐ Dropper max'); lmSet(r.drop, 'disabled', true); }
    lmVis(r.add, true);
    if (L.freeAddon) { const c = G.addonCost(af + r.slot / 10, L.ups.length); lmSet(r.add, 'textContent', `✨ Upgrader $${fmt(c)}`); lmSet(r.add, 'disabled', cash < c); } else { lmSet(r.add, 'textContent', `✨ ${L.ups.length}/${UPG} upgraders`); lmSet(r.add, 'disabled', true); }
    const ms = lineUpgradables(all, F, f, r.slot).filter((q) => G.levelOf(q) < G.maxLevel(q.k)), steps = ms.map(nextCost); if (L.freeAddon) steps.push(G.addonCost(af + r.slot / 10, L.ups.length));
    const cheap = steps.length ? Math.min(...steps) : 0; floorCheap = Math.min(floorCheap, cheap || Infinity);   /* Max also buys the missing Ore Upgraders */
    lmVis(r.max, true); lmSet(r.max, 'textContent', steps.length ? '⏫ Max' : '⭐ Maxed'); lmSet(r.max, 'disabled', !steps.length || cash < cheap);
  }
  if (floorTpLines.length) H.tpSlot.replaceChildren(throughputMeter(G.floorThroughput(floorTpLines, drill), `Floor ${f + 1} throughput vs belt cap`));
  else H.tpSlot.replaceChildren();
  lmSet(H.sub, 'textContent', `${used.size}/${cap} lines${shinyN ? ` · ✨ ${shinyN} Shiny` : ''} · 💵 ${known ? '$' + fmt(tot) + '/s' : '…'} · ${tier ? G.MEDALS[tier - 1].icon + ' ' : ''}${medalNeedText({ pr, tier, next: G.MEDALS[tier] || null })}`);
  H.fill.style.width = Math.round(pr.frac * 100) + '%';
  if (used.size < cap) { lmSet(H.buy, 'textContent', `🛒 Buy line ${used.size + 1}: $${fmt(next)}`); lmSet(H.buy, 'disabled', cash < next); } else { lmSet(H.buy, 'textContent', '✅ Floor full'); lmSet(H.buy, 'disabled', true); }
  { const left = cap - used.size; let all = 0; for (let i = 0; i < left; i++) all += G.lineCost(af, used.size + i);
    lmVis(H.buyAll, left > 1); lmSet(H.buyAll, 'textContent', `🛒 Buy all ${left}: $${fmt(all)}`); lmSet(H.buyAll, 'disabled', left < 2 || cash < next); }   /* buys as many as you can afford */
  lmSet(H.maxAll, 'textContent', floorCheap < Infinity ? '⏫ Max the whole floor' : '⭐ Floor maxed'); lmSet(H.maxAll, 'disabled', !(floorCheap < Infinity) || cash < floorCheap);
  juiceLines();   /* J4 */
}
// Floor Medals: finish floors (every upgrade on them) for Bronze -> Diamond (shared/game.js MEDALS), each +0.5% ore value forever
function medalRows(me) {
  const all = myTowerMachines(), F = G.footOf(me.home), byF = new Map(); for (const m of all) { const f = m.f || 0; if (!byF.has(f)) byF.set(f, []); byF.get(f).push(m); }
  const out = []; for (let f = 0; f < me.floors; f++) { const pr = G.floorProgress(byF.get(f) || [], F, f), now = G.medalOfProgress(pr), best = Math.max(now, (me.medals && me.medals[f]) | 0); out.push({ f, pr, tier: best, next: G.MEDALS[best] || null }); }
  return out;
}
const medalNeedText = (r) => (!r.next ? 'All 5 medals!' : r.tier === 0 ? `${r.pr.lines}/${G.LINES.PER_FLOOR} lines for ${r.next.icon}` : `${Math.round(r.pr.frac * 100)}% → ${r.next.icon} at ${Math.round(r.next.at * 100)}%`);
function renderMedals(body, me) {
  const N = me.medalN || 0, run = medalRows(me), runN = run.reduce((a, r) => a + r.tier, 0);
  body.append(el('h2', {}, `🏅 Floor Medals: ${N}`),
    el('div', { class: 'small muted' }, `Finish your floors to earn medals: ${G.MEDALS.map((m) => `${m.icon} ${m.name} (${m.need})`).join(' · ')}. "Upgraded" counts every line, Dropper Mk, Ore Upgrader and its levels, and Export Dock level on the floor. Each medal adds +${G.MEDAL_BONUS * 100}% to everything you sell, forever (Ascension keeps them). Platinum pays a 📦 common key, Diamond a 💎 rare key, and your medals shine on the outside of your tower.`),
    el('div', { class: 'notice' }, `Your medals: +${(N * G.MEDAL_BONUS * 100).toFixed(1)}% ore value${N > runN ? ` (${N - runN} from earlier floor sets)` : ''}`));
  const soon = run.filter((r) => r.next).sort((a, b) => (a.tier ? a.next.at - a.pr.frac : 1 - a.pr.lines / 10) - (b.tier ? b.next.at - b.pr.frac : 1 - b.pr.lines / 10)).slice(0, 3);
  if (soon.length) body.append(el('h3', {}, '⏳ Closest'), el('div', { class: 'small' }, soon.map((r) => `Floor ${r.f + 1}: ${medalNeedText(r)}`).join(' · ')));
  const list = el('div', { class: 'medlist' });
  for (const r of run.slice().reverse()) {
    const pct = r.tier === 0 ? (r.pr.lines / G.LINES.PER_FLOOR) * 100 : Math.min(100, r.pr.frac * 100), col = r.next ? r.next.col : '#fde68a';
    list.append(el('div', { class: 'medrow' }, el('span', {}, `Floor ${r.f + 1}`), el('span', { class: 'medicons' }, G.MEDALS.map((m, i) => (i < r.tier ? m.icon : '◦')).join('')),
      el('div', { class: 'bar' }, el('div', { style: `width:${pct}%;background:${col}` })), el('span', { class: 'small muted' }, medalNeedText(r))));
  }
  body.append(el('h3', {}, 'This floor set'), list);
}
// ---------- Style menu (G): your character (skin, hair, cosmetics) and your tower's cosmetics shop ----------
let styleTab = 'me', styleSlot = 'hat', towerSlot = 'glass', towerShowLocked = true, styleSearch = '', styleOwnedOnly = false, towerBuyable = false, styleRarity = 'all', achCat = 'All';
let styleCamPreset = 'full', styleAutoSpin = true, styleYaw = 0.55;
// search box + filter chips above a cosmetics grid (search matches names, rarity and colour words)
function styleTools(extra) {
  const inp = el('input', { class: 'search', type: 'search', placeholder: '🔍 Search cosmetics…', value: styleSearch, oninput: (e) => { styleSearch = e.target.value; const pos = e.target.selectionStart; renderModal(); const n = document.querySelector('#modalBody input.search'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } });
  return el('div', { class: 'toolrow' }, inp, ...extra);
}
const chip = (label, on, toggle) => el('button', { class: 'chipbtn' + (on ? ' on' : ''), onclick: () => { toggle(); renderModal(); } }, label);
const matchSearch = (it) => (!styleSearch || (it.name + ' ' + it.rarity + ' ' + (it.kind || '') + ' ' + (it.style || '')).toLowerCase().includes(styleSearch.toLowerCase())) && (styleRarity === 'all' || it.rarity === styleRarity);
function cosSwatch(c) {
  const bg = c.col === 'rainbow' || c.anim === 'rainbow' ? 'linear-gradient(90deg,#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7)' : c.pal ? `linear-gradient(135deg,${c.pal[0]},${c.pal[1]},${c.pal[2]})` : c.col2 ? `linear-gradient(135deg,${c.col} 55%,${c.col2} 55%)` : (c.col || 'rgba(255,255,255,.08)');
  return el('span', { class: 'cswatch', style: `background:${bg}` }, c.icon || (c.col && !c.pal ? '' : G.SLOT_INFO[c.slot][0]));
}
// ---------- live 3D preview in the Style menu ----------
// A tiny second renderer (created on first use) shows your character turning slowly (or drag-to-rotate + camera presets).
let stylePrev = null;
function stylePrevInit() {
  if (stylePrev) return stylePrev;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(280, 350, false);
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene(); scene.environment = ROOM_ENV; scene.environmentIntensity = 0.88;
  const camera = new THREE.PerspectiveCamera(32, 280 / 350, 0.1, 40); camera.position.set(2.4, 1.62, 2.8); camera.lookAt(0, 1.02, 0);
  scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.55));
  const key = new THREE.DirectionalLight(0xfffbeb, 2.65); key.position.set(3.2, 5.8, 3.8); scene.add(key);
  const fill = new THREE.DirectionalLight(0xe0f2fe, 0.95); fill.position.set(-3.2, 2.4, 3.6); scene.add(fill);
  const rim = new THREE.DirectionalLight(0x93c5fd, 2.15); rim.position.set(-3.8, 3.4, -3.4); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.1, 44), new THREE.MeshStandardMaterial({ color: 0x172033, roughness: 0.88, metalness: 0.12 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.022, 8, 48), glow('#38bdf8', 2.1)); ring.rotation.x = Math.PI / 2; ring.position.y = 0.012; scene.add(ring);
  const pv = new PlayerView('You', '#38bdf8', { preview: true }); scene.add(pv.g);
  const cv = renderer.domElement;
  let drag = false, lx = 0;
  cv.style.cursor = 'grab';
  cv.onpointerdown = (e) => { drag = true; lx = e.clientX; styleAutoSpin = false; cv.style.cursor = 'grabbing'; try { cv.setPointerCapture(e.pointerId); } catch {} };
  cv.onpointermove = (e) => { if (!drag) return; styleYaw += (e.clientX - lx) * 0.014; lx = e.clientX; };
  const stopDrag = () => { drag = false; cv.style.cursor = 'grab'; };
  cv.onpointerup = stopDrag; cv.onpointercancel = stopDrag;
  stylePrev = { renderer, scene, camera, pv, canvas: cv };
  return stylePrev;
}
function stylePreviewPanel(me) {
  const P = stylePrevInit();
  P.canvas.className = 'style-preview-canvas';
  const rand = () => {
    const own = (S.me && S.me.cos.own) || [];
    for (const slot of G.PLAYER_SLOTS) {
      const pool = own.filter((id) => G.COS[id] && G.COS[id].slot === slot);
      send({ t: 'equip', slot, id: pool.length && Math.random() < 0.85 ? pool[(Math.random() * pool.length) | 0] : null });
    }
    sfx('click'); toast('🎲 Random outfit!', 'info');
  };
  const strip = () => { for (const slot of G.PLAYER_SLOTS) send({ t: 'equip', slot, id: null }); sfx('click'); toast('🧺 Everything off.', 'info'); };
  const camRow = el('div', { class: 'style-cam-row' },
    ...[['full', 'Full'], ['head', 'Head'], ['back', 'Back']].map(([k, lbl]) => el('button', {
      class: 'chipbtn' + (styleCamPreset === k ? ' on' : ''),
      onclick: () => { styleCamPreset = k; if (k === 'back') { styleAutoSpin = false; styleYaw = Math.PI + 0.45; } else if (k === 'head') { styleAutoSpin = false; styleYaw = 0.45; } renderModal(); },
    }, lbl)),
    el('button', { class: 'chipbtn' + (styleAutoSpin ? ' on' : ''), title: 'Toggle turntable spin', onclick: () => { styleAutoSpin = !styleAutoSpin; renderModal(); } }, styleAutoSpin ? '⟳ Spin' : '⏸ Still'));
  const eq = (me && me.cos && me.cos.eq) || {};
  const wornCount = G.PLAYER_SLOTS.filter((s) => eq[s]).length;
  return el('div', { class: 'style-preview' },
    el('div', { class: 'style-canvas-wrap' }, P.canvas, el('span', { class: 'style-drag-hint' }, 'Drag to rotate')),
    camRow,
    el('div', { class: 'style-preview-btns' },
      el('button', { class: 'btn small-btn', title: 'Put on a random outfit from everything you own', onclick: rand }, '🎲 Random'),
      el('button', { class: 'btn small-btn', title: 'Take off every cosmetic', onclick: strip }, `🧺 Clear (${wornCount})`)),
    el('button', { class: 'btn small-btn primary', style: 'width:100%;justify-content:center', onclick: () => { openModal('dust'); sfx('click'); } }, `✧ Dust Studio · ${fmt((me && me.dust) || 0)} Dust`));
}
// ===== Dust Studio
const crateTabs = [['crates','🎁 Crates'],['dust','✧ Dust Studio'],['boosts','🚀 Boosts']];
let dustSlot = 'top', dustPick = null;
function updateCrateProgress(me) {
  setText('dustCount','✧ '+fmt(me.dust||0)+' Dust');
  for(const k of Object.keys(G.CRATES)) {
    const meter=$('pity_'+k); if(!meter) continue;
    const n=me.pity?.[k]||0, chance=Math.round(G.keyChance(n)*100);
    if (meter.dataset.n===String(n)) continue;
    meter.dataset.n=n;
    meter.firstChild.textContent='👑 '+n+' / '+G.PITY_MAX+(chance?' · '+chance+'% bonus on a miss':' · Legendary streak');
    meter.lastChild.firstChild.style.width=(100*n/G.PITY_MAX)+'%';
  }
}
function crateOdds(k,me) {
  const odds=G.poolOdds(k,me).sort((a,b)=>b.pct-a.pct);
  const d=el('details',{class:'odds'});
  d.open=ODDS_OPEN.has(k);
  d.ontoggle=()=>{if (d.open) ODDS_OPEN.add(k); else ODDS_OPEN.delete(k);};
  d.append(el('summary',{},'📜 '+odds.length+' rewards & odds'),el('div',{class:'odds-list'},...odds.map(e=>
    el('div',{class:'odds-row '+e.r},el('span',{},e.id==='scrap'&&!me.bsm.best?'💠 Shards':e.n),el('b',{},e.pct.toFixed(2)+'%')))));
  if (odds.some(e=>e.id==='cos')) d.append(el('p',{},'On a cosmetic roll · '+G.COS_ODDS[k].map((n,i)=>n?G.COS_RARITY[G.RARITY_ORDER[i]].name+' '+n+'%':'').filter(Boolean).join(' · ')));
  return d;
}
function dustStudio(body,me) {
  const pool=G.DUST_ITEMS.filter(c=>c.slot===dustSlot).sort((a,b)=>G.DUST_PRICES[a.rarity]-G.DUST_PRICES[b.rarity]);
  const own=new Set(me.cos.own);
  if (!dustPick || dustPick.slot!==dustSlot) dustPick=pool.find(c=>!own.has(c.id))||pool[0];
  const c=dustPick, price=G.DUST_PRICES[c.rarity], balance=me.dust||0, have=own.has(c.id), wearing=me.cos.eq[c.slot]===c.id;
  const canvas=stylePrevInit().canvas; canvas.className='style-preview-canvas';
  const use=el('button',{class:'btn primary',disabled:have?wearing:balance<price,onclick:()=>{
    if (have) send({t:'equip',slot:c.slot,id:c.id});
    else send({t:'craftStyle',id:c.id});
  }},have?(wearing?'Equipped':'Equip'):balance<price?'Need '+(price-balance)+' more Dust':'Craft · '+price+' Dust');
  const preview=el('div',{class:'dust-focus'},canvas,el('div',{},el('strong',{},c.name),
    el('p',{style:'color:'+G.COS_RARITY[c.rarity].col},G.COS_RARITY[c.rarity].name+' · '+price+' Dust'),use));
  const slots=el('div',{class:'slot-tabs'});
  for(const slot of new Set(G.DUST_ITEMS.map(x=>x.slot))) {
    slots.append(el('button',{class:'lbtab'+(dustSlot===slot?' on':''),onclick:()=>{dustSlot=slot;renderModal();}},G.SLOT_INFO[slot].join(' ')));
  }
  const grid=el('div',{class:'dust-grid'});
  for(const item of pool) grid.append(el('button',{class:'dust-choice','aria-pressed':item.id===c.id,onclick:()=>{
    dustPick=item; renderModal();
  }},cosSwatch(item),el('b',{},item.name),el('span',{},own.has(item.id)?'✓ Owned':'✧ '+G.DUST_PRICES[item.rarity])));
  body.append(navTabs('dust',crateTabs),el('h2',{},'Dust Studio · ✧ '+fmt(balance)),
    el('div',{class:'small muted'},'Try on a look before crafting. Every crate earns 1 Dust. Completed cosmetic tiers pay extra.'),
    el('div',{class:'dust-layout'},preview,el('div',{},slots,grid)));
}
const _prevCamV = new THREE.Vector3();
function stylePreviewTick(dt, t) {
  const studio = modalKind === 'dust' && dustPick;
  if (!stylePrev || (!studio && (modalKind !== 'style' || styleTab !== 'me')) || !S.me) return;
  const look = myLook();
  if (studio) look.eq = { ...look.eq, [dustPick.slot]: dustPick.id };
  if (styleAutoSpin) styleYaw += dt * 0.55;
  const P = stylePrev;
  const camCfg = !studio && styleCamPreset === 'head'
    ? { p: [1.45, 1.92, 1.65], look: [0, 1.72, 0] }
    : !studio && styleCamPreset === 'back'
      ? { p: [2.3, 1.62, 2.55], look: [0, 1.18, 0] }
      : { p: [2.65, 1.72, 3.05], look: [0, 1.12, 0] };
  P.camera.position.lerp(_prevCamV.set(...camCfg.p), Math.min(1, dt * 8));
  P.camera.lookAt(...camCfg.look);
  P.pv.update(dt, t, 0, 0, { self: true, face: styleYaw, look, yOff: 0 });
  P.renderer.render(P.scene, P.camera);
}
function renderStyle(body, me) {
  const charOwn = new Set((me.cos && me.cos.own) || []);
  const towOwn = new Set((me.tcos && me.tcos.own) || []);
  const charAll = G.PLAYER_SLOTS.flatMap((s) => G.cosOfSlot(s));
  const towAll = G.TOWER_SLOTS.flatMap((s) => G.cosOfSlot(s));
  const claimableChar = charAll.filter((it) => !charOwn.has(it.id) && it.mil !== undefined && G.msDone(me, it.mil));
  const claimableTow = towAll.filter((it) => !towOwn.has(it.id) && G.cosUnlocked(me, it));
  const topTabs = el('div', { class: 'lbtabs style-top-tabs' },
    el('button', { class: 'lbtab' + (styleTab === 'me' ? ' on' : ''), onclick: () => { styleTab = 'me'; renderModal(); sfx('click'); } },
      `🧍 Character (${charOwn.size}/${charAll.length})`, claimableChar.length ? el('span', { class: 'tab-badge' }, `+${claimableChar.length}`) : null),
    el('button', { class: 'lbtab' + (styleTab === 'tower' ? ' on' : ''), onclick: () => { styleTab = 'tower'; renderModal(); sfx('click'); } },
      `🏙️ Tower (${towOwn.size}/${towAll.length})`, claimableTow.length ? el('span', { class: 'tab-badge' }, `+${claimableTow.length}`) : null),
    el('button', { class: 'lbtab', onclick: () => { openModal('dust'); sfx('click'); } }, `✧ Dust Studio (${fmt(me.dust || 0)})`));
  body.append(topTabs);

  const tabs = (slots, cur, ownSet, pick, claimCheck) => el('div', { class: 'slot-tabs' }, ...slots.map((s) => {
    const all = G.cosOfSlot(s), n = all.filter((x) => ownSet.has(x.id)).length;
    const ready = all.some((x) => !ownSet.has(x.id) && claimCheck(x));
    return el('button', { class: 'lbtab' + (cur === s ? ' on' : '') + (ready ? ' has-ready' : ''), onclick: () => { pick(s); renderModal(); sfx('click'); } },
      `${G.SLOT_INFO[s][0]} ${G.SLOT_INFO[s][1]} `, el('span', { class: 'slot-cnt' }, `${n}/${all.length}`));
  }));

  const rarityChips = el('div', { class: 'rarity-chips' },
    ...[['all', 'All'], ...G.RARITY_ORDER.map((r) => [r, G.COS_RARITY[r].name])].map(([r, lbl]) => el('button', {
      class: 'chipbtn' + (styleRarity === r ? ' on' : ''),
      style: r !== 'all' ? `--rc:${G.COS_RARITY[r].col}` : '',
      onclick: () => { styleRarity = r; renderModal(); },
    }, lbl)));

  if (styleTab === 'me') {
    const c = me.cos, own = charOwn, eq = c.eq || {}, right = el('div', { class: 'style-controls' });
    const pct = Math.round((own.size / Math.max(1, charAll.length)) * 100);
    const hdr = el('div', { class: 'prog-banner' },
      el('div', { class: 'prog-banner-top' },
        el('div', {}, el('h2', { style: 'margin:0' }, '🧍 Character Wardrobe'),
          el('div', { class: 'small muted' }, `${own.size} / ${charAll.length} collected (${pct}%) · drops from Crates (C), Milestones & Parkour`)),
        claimableChar.length ? el('button', { class: 'btn primary small-btn', onclick: () => { for (const it of claimableChar) send({ t: 'claimCos', id: it.id }); sfx('click'); } }, `🏅 Claim ${claimableChar.length} unlocked`) : null),
      el('div', { class: 'bar' }, el('div', { style: `width:${pct}%;background:linear-gradient(90deg,#38bdf8,#a855f7)` })));
    const row = (label, items) => el('div', { class: 'style-row' }, el('span', { class: 'small muted' }, label), ...items);
    const appear = el('details', { class: 'style-appear' },
      el('summary', {}, '🎨 Appearance · Skin, Hair & Colour'),
      row('Skin', G.SKIN_TONES.map((col, i) => el('button', { class: 'sw' + (c.sk === i ? ' on' : ''), style: `background:${col}`, title: 'Skin tone', onclick: () => send({ t: 'setLook', sk: i }) }))),
      row('Hair', G.HAIR_STYLES.map((n, i) => el('button', { class: 'btn small-btn' + (c.hs === i ? ' primary' : ''), onclick: () => send({ t: 'setLook', hs: i }) }, n))),
      row('Hair colour', G.HAIR_COLORS.map((col, i) => el('button', { class: 'sw' + (c.hc === i ? ' on' : ''), style: `background:${col}`, onclick: () => send({ t: 'setLook', hc: i }) }))));
    right.append(hdr, appear, tabs(G.PLAYER_SLOTS, styleSlot, own, (s) => { styleSlot = s; }, (it) => it.mil !== undefined && G.msDone(me, it.mil)));
    right.append(styleTools([chip('Owned only', styleOwnedOnly, () => { styleOwnedOnly = !styleOwnedOnly; })]), rarityChips);
    const cur = eq[styleSlot] || null;
    const list = G.cosOfSlot(styleSlot).filter((it) => matchSearch(it) && (!styleOwnedOnly || own.has(it.id)))
      .sort((a, b) => {
        const ra = !own.has(a.id) && a.mil !== undefined && G.msDone(me, a.mil) ? 2 : own.has(a.id) ? 1 : 0;
        const rb = !own.has(b.id) && b.mil !== undefined && G.msDone(me, b.mil) ? 2 : own.has(b.id) ? 1 : 0;
        return (rb - ra) || (G.RARITY_ORDER.indexOf(a.rarity) - G.RARITY_ORDER.indexOf(b.rarity));
      });
    const grid = el('div', { class: 'cosgrid' });
    grid.append(el('div', { class: 'coscard' + (!cur ? ' on' : ''), onclick: () => send({ t: 'equip', slot: styleSlot, id: null }) },
      el('span', { class: 'cswatch', style: 'background:rgba(255,255,255,.06)' }, '∅'),
      el('div', { class: 't' }, 'None'), el('div', { class: 'small muted' }, cur ? 'Click to remove' : '✓ Equipped')));
    for (const it of list) {
      const have = own.has(it.id), lvl = Object.entries(G.LEVEL_UNLOCKS).find(([, ref]) => ref.replace(':', '_') === it.id), R = G.COS_RARITY[it.rarity];
      const mil = it.mil !== undefined, unl = mil && G.msDone(me, it.mil);
      const badge = cur === it.id ? '✓ Equipped' : have ? 'Equip' : it.pk ? `🏃 🪙 ${fmt(it.pk)}${it.pkStars ? ` · ⭐${it.pkStars}` : ''}` : mil ? (unl ? '🏅 Claim Free!' : `🏅 ${G.MILESTONES[it.mil].text}`) : lvl ? `⭐ Level ${lvl[0]}` : '🎁 Crates';
      grid.append(el('div', { class: 'coscard' + (cur === it.id ? ' on' : have ? '' : unl ? ' buy' : ' locked'), style: `--rc:${R.col}`, onclick: have ? () => send({ t: 'equip', slot: styleSlot, id: it.id }) : unl ? () => send({ t: 'claimCos', id: it.id }) : null },
        cosSwatch(it), el('div', { class: 't' }, it.name), el('div', { class: 'cos-rar', style: `color:${R.col}` }, R.name),
        el('div', { class: 'cos-st' + (cur === it.id ? ' eq' : unl ? ' claim' : '') }, badge)));
    }
    right.append(grid);
    body.append(el('div', { class: 'style-layout' }, stylePreviewPanel(me), right));
  } else {
    const tc = me.tcos || { own: [], eq: {} }, own = towOwn, done = G.msCount(me), nextM = G.MILESTONES.find((m, i) => !G.msDone(me, i));
    const pct = Math.round((own.size / Math.max(1, towAll.length)) * 100);
    body.append(el('div', { class: 'prog-banner' },
      el('div', { class: 'prog-banner-top' },
        el('div', {}, el('h2', { style: 'margin:0' }, '🏙️ Tower Cosmetics'),
          el('div', { class: 'small muted' }, `🏅 ${done}/${G.MILESTONES.length} milestones reached${nextM ? ` · next: ${nextM.text}` : ''} · ${own.size}/${towAll.length} pieces (${pct}%)`)),
        claimableTow.length ? el('button', { class: 'btn primary small-btn', onclick: () => { for (const it of claimableTow) send({ t: 'claimCos', id: it.id }); sfx('click'); } }, `🏅 Claim ${claimableTow.length} unlocked`) : null),
      el('div', { class: 'bar' }, el('div', { style: `width:${pct}%;background:linear-gradient(90deg,#fbbf24,#f472b6)` }))));
    const bar = tabs(G.TOWER_SLOTS, towerSlot, own, (s) => { towerSlot = s; }, (it) => G.cosUnlocked(me, it));
    body.append(bar, styleTools([chip('Show locked', towerShowLocked, () => { towerShowLocked = !towerShowLocked; }), chip('Unlocked only', towerBuyable, () => { towerBuyable = !towerBuyable; })]), rarityChips);
    const cur = tc.eq[towerSlot] || null, open = (it) => own.has(it.id) || G.cosUnlocked(me, it);
    const list = G.cosOfSlot(towerSlot).filter((it) => matchSearch(it) && (towerShowLocked || open(it) || it.exclusive) && (!towerBuyable || open(it)))
      .sort((a, b) => {
        const ra = !own.has(a.id) && G.cosUnlocked(me, a) ? 2 : own.has(a.id) ? 1 : 0;
        const rb = !own.has(b.id) && G.cosUnlocked(me, b) ? 2 : own.has(b.id) ? 1 : 0;
        return (rb - ra) || (G.cosMilestone(a) - G.cosMilestone(b));
      });
    const grid = el('div', { class: 'cosgrid' });
    grid.append(el('div', { class: 'coscard' + (!cur ? ' on' : ''), onclick: () => send({ t: 'equip', slot: towerSlot, id: null }) },
      el('span', { class: 'cswatch', style: 'background:rgba(255,255,255,.06)' }, '🏙️'),
      el('div', { class: 't' }, 'Default'), el('div', { class: 'small muted' }, 'Floor-set theme')));
    for (const it of list) {
      const have = own.has(it.id), mi = G.cosMilestone(it), unl = mi >= 0 && G.msDone(me, mi), R = G.COS_RARITY[it.rarity];
      const status = cur === it.id ? '✓ On tower' : have ? 'Use' : it.exclusive ? '🎁 Crate exclusive' : unl ? '🏅 Claim Free!' : `🔒 ${G.MILESTONES[mi].text}`;
      grid.append(el('div', { class: 'coscard' + (cur === it.id ? ' on' : have ? '' : unl ? ' buy' : ' locked'), style: `--rc:${R.col}`,
        onclick: have ? () => send({ t: 'equip', slot: towerSlot, id: it.id }) : unl ? () => send({ t: 'claimCos', id: it.id }) : null },
        cosSwatch(it), el('div', { class: 't' }, it.name), el('div', { class: 'cos-rar', style: `color:${R.col}` }, R.name),
        el('div', { class: 'cos-st' + (cur === it.id ? ' eq' : unl ? ' claim' : '') }, status)));
    }
    body.append(grid);
  }
}
// 🏙️ tower pieces v2: per-floor colour patterns, beacon shapes and searchlights (G tower items with pat / pal / kind)
const tcPal = (c) => c.pal || [c.col, c.col, c.col2 || c.col];
function tcPatCol(c, f, floors, out) {
  const p = tcPal(c);
  if (c.pat === 'fade') { const t = floors > 1 ? f / (floors - 1) : 0; return t < 0.5 ? out.set(p[0]).lerp(_c2.set(p[1]), t * 2) : out.set(p[1]).lerp(_c2.set(p[2]), (t - 0.5) * 2); }
  if (c.pat === 'stripes') return out.set(f % 2 ? p[0] : p[1]);
  if (c.pat === 'bands') return out.set(p[Math.floor(f / 5) % 3]);
  return out.set(p[1] || c.col);
}
const tcHash = (x) => { const s = Math.sin(x * 12.9898) * 43758.5453; return s - Math.floor(s); };
const beamMat = (col, op = 0.24) => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
const BEAM_GEO = keep(new THREE.CylinderGeometry(0.25, 3.4, 44, 16, 1, true).translate(0, 22, 0));
function makeBeacon(c, r, col) {
  const k = (c && c.kind) || 'orb', P = c && c.pal ? c.pal : [col, col, col], g = new THREE.Group(), gl = glow(col, 4);
  const add = (geo, mat, x = 0, y = 0, z = 0, par = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); par.add(m); return m; };
  if (k === 'cube') { const m = add(box(r * 1.5, r * 1.5, r * 1.5), gl); m.rotation.x = 0.62; m.userData.spinY = 1.2; }
  else if (k === 'diamond') { const m = add(new THREE.OctahedronGeometry(r * 1.2), gl); m.scale.y = 1.5; m.userData.spinY = 1; }
  else if (k === 'crystal') { add(new THREE.IcosahedronGeometry(r * 1.1, 0), gl).userData.spinY = 0.7; const o = new THREE.Group(); o.userData.spinY = -1.1; g.add(o); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; add(new THREE.OctahedronGeometry(r * 0.35), glow(P[2], 4), Math.cos(a) * r * 2, 0, Math.sin(a) * r * 2, o); } }
  else if (k === 'halo') { add(new THREE.SphereGeometry(r * 0.8, 14, 10), gl); for (const [rx, sp] of [[1.2, 1.5], [-0.9, -1.1]]) { const ring = add(new THREE.TorusGeometry(r * 1.7, r * 0.1, 8, 36), glow(P[2], 3)); ring.rotation.x = rx; ring.userData.spinY = sp; } }
  else if (k === 'twin') { const o = new THREE.Group(); o.userData.spinY = 2; g.add(o); add(new THREE.SphereGeometry(r * 0.7, 14, 10), gl, r * 1.5, 0, 0, o); add(new THREE.SphereGeometry(r * 0.7, 14, 10), glow(P[2], 4), -r * 1.5, 0, 0, o); }
  else if (k === 'flame') { add(new THREE.ConeGeometry(r * 0.95, r * 2.8, 10), gl, 0, r * 0.8, 0).userData.flicker = 1; add(new THREE.ConeGeometry(r * 0.5, r * 1.7, 8), glow(P[2], 5), 0, r * 0.45, 0).userData.flicker = 1.3; }
  else if (k === 'skybeam') { add(new THREE.SphereGeometry(r * 0.8, 14, 10), gl); add(new THREE.CylinderGeometry(r * 0.3, r * 0.55, 70, 12, 1, true), beamMat(col, 0.28), 0, 35, 0); }
  else add(new THREE.SphereGeometry(r, 14, 10), gl);
  if (c && c.anim === 'rainbow') g.traverse((o) => { if (o.isMesh) o.userData.rainbow = true; });
  return g;
}
/* 🔦 searchlights on the four roof corners: up / sweep / cross / spin / party */
function makeLights(c, x, y, z, N) {
  const g = new THREE.Group(), k = c.kind || 'up', P = tcPal(c), h = N / 2 - 0.7; g.position.set(x, y, z);
  [[-h, -h], [h, -h], [h, h], [-h, h]].forEach(([px, pz], i) => {
    const out = Math.atan2(px, pz), col = k === 'party' ? P[i % 3] : k === 'cross' ? (i % 2 ? P[2] : P[1]) : P[1];
    const base = new THREE.Mesh(cyl(0.35, 0.45, 0.5, 10), std('#334155', { metal: 0.7, rough: 0.35 })); base.position.set(px, 0.25, pz); g.add(base);
    const piv = new THREE.Group(); piv.position.set(px, 0.55, pz); piv.rotation.order = 'YXZ'; g.add(piv);
    const tilt = k === 'cross' ? -0.45 : k === 'spin' ? 0.7 : 0.18, sp = k === 'party' ? 1.7 : k === 'spin' ? 0.8 : 0;
    piv.rotation.set(tilt, out, 0); piv.userData.spinYa = sp ? [out, sp * (i % 2 ? -1 : 1)] : null;
    if (k === 'sweep' || k === 'cross' || k === 'party') piv.userData.sweepX = [tilt, k === 'cross' ? 0.25 : 0.4, k === 'party' ? 1.9 : 0.8, i * 1.7];
    const beam = new THREE.Mesh(BEAM_GEO, beamMat(col)); beam.userData.beamRainbow = c.anim === 'rainbow' ? i * 0.25 : undefined; piv.add(beam);
  });
  return g;
}
// tower rooftop pieces (kind 0-9 classic, 10-11 crate exclusives, 12-21 v2 shapes)
function makeRoof(c, x, y, z) {
  const g = new THREE.Group(), m = std(c.col, { metal: 0.75, rough: 0.3 }), add = (geo, mat, px, py, pz, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(px, py, pz); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
  g.position.set(x, y, z);
  switch (c.kind) {
    case 0: add(new THREE.ConeGeometry(1.4, 7, 8), m, 0, 3.5, 0); add(cyl(2.2, 2.6, 1, 8), m, 0, 0.5, 0); break;
    case 1: add(new THREE.SphereGeometry(5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, 0, 0); add(cyl(0.2, 0.2, 2, 8), m, 0, 5.8, 0); break;
    case 2: add(cyl(0.18, 0.3, 9, 8), m, 0, 4.5, 0); for (const h of [3, 5, 7]) add(box(2.4 - h * 0.2, 0.12, 0.12), m, 0, h, 0); add(new THREE.SphereGeometry(0.3, 10, 8), glow('#ef4444', 3), 0, 9.2, 0).userData.blink = true; break;
    case 3: add(cyl(6, 6, 0.3, 32), std('#334155', { rough: 0.7 }), 0, 0.15, 0); add(new THREE.TorusGeometry(5.4, 0.12, 6, 40), glow(c.col, 1.5), 0, 0.34, 0, Math.PI / 2); add(box(0.6, 0.06, 3.4), m, -1, 0.34, 0); add(box(0.6, 0.06, 3.4), m, 1, 0.34, 0); add(box(1.6, 0.06, 0.6), m, 0, 0.34, 0); break;
    case 4: add(new THREE.ConeGeometry(8, 5, 4), m, 0, 2.5, 0, 0, Math.PI / 4); break;
    case 5: add(cyl(0.25, 0.3, 3, 8), m, 0, 1.5, 0); add(new THREE.SphereGeometry(2.4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 3), m, 0, 4.4, 0, Math.PI * 0.75); break;
    case 6: for (const [px, pz] of [[-5, -5], [5, -5], [-5, 5], [5, 5], [0, 0]]) { add(box(3, 0.8, 3), m, px, 0.4, pz); add(new THREE.SphereGeometry(1.3, 10, 8), std('#16a34a', { rough: 0.9 }), px, 1.9, pz); add(cyl(0.15, 0.2, 1, 6), std('#78350f'), px, 1, pz); } break;
    case 7: add(box(4, 6, 4), m, 0, 3, 0); for (const r of [0, 1, 2, 3]) { const a = (r * Math.PI) / 2; add(cyl(1.3, 1.3, 0.1, 24), glow('#fef9c3', 1.2), Math.cos(a) * 2.06, 4.2, Math.sin(a) * 2.06, Math.PI / 2, 0, a + Math.PI / 2); } add(new THREE.ConeGeometry(3, 2.5, 4), m, 0, 7.25, 0, 0, Math.PI / 4); break;
    case 8: { add(cyl(0.25, 0.4, 10, 8), m, 0, 5, 0); const hub = new THREE.Group(); hub.position.set(0.5, 10, 0); for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(box(0.15, 4.5, 0.5), std('#f8fafc')); b.position.y = 2.25; const p = new THREE.Group(); p.rotation.x = (i * Math.PI * 2) / 3; p.add(b); hub.add(p); } hub.userData.spinX = 2; g.add(hub); break; }
    case 9: add(cyl(0.6, 1.6, 10, 4), m, 0, 5, 0, 0, Math.PI / 4); add(new THREE.ConeGeometry(0.85, 1.4, 4), glow(c.col, 1), 0, 10.7, 0, 0, Math.PI / 4); break;
    case 10: for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(new THREE.ConeGeometry(0.6, 3, 4), glow('#22d3ee', 2.5), Math.cos(a) * 4, 1.5, Math.sin(a) * 4).userData.rainbow = true; } add(new THREE.TorusGeometry(4, 0.2, 8, 40), glow('#22d3ee', 2.5), 0, 0.3, 0, Math.PI / 2).userData.rainbow = true; g.userData.spinY = 0.4; break;
    case 11: add(new THREE.SphereGeometry(1.8, 24, 16), std('#020617', { rough: 0.2 }), 0, 4, 0); { const d = add(new THREE.TorusGeometry(3.4, 0.5, 8, 48), glow('#7c3aed', 3), 0, 4, 0, 1.3); d.userData.spinZ = 1.5; } break;
    case 12: { const acc = glow(c.col2 || '#fde68a', 2.2); add(cyl(4.2, 4.6, 1.4, 24), m, 0, 0.7, 0); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(new THREE.ConeGeometry(0.55, 2.2, 6), m, Math.cos(a) * 4.1, 2.5, Math.sin(a) * 4.1); add(new THREE.SphereGeometry(0.35, 10, 8), acc, Math.cos(a) * 4.1, 3.75, Math.sin(a) * 4.1); } add(new THREE.OctahedronGeometry(1.1), acc, 0, 2.6, 0).userData.spinY = 0.8; break; }   /* 👑 Crown */
    case 13: { const white = std('#f8fafc', { rough: 0.5 }), red = std('#dc2626', { rough: 0.5 }); add(cyl(1.4, 2, 8, 16), white, 0, 4, 0); for (const y of [1.5, 4.5]) { const r = (yy) => 2 - (yy / 8) * 0.6 + 0.04; add(cyl(r(y + 0.6), r(y - 0.6), 1.2, 16), red, 0, y, 0); }
      add(cyl(1.1, 1.1, 1.4, 12), glow(c.col2 || '#fde68a', 2.2), 0, 8.7, 0); add(new THREE.ConeGeometry(1.5, 1.4, 12), m, 0, 10.1, 0);
      const bm = new THREE.Group(); bm.position.y = 8.7; bm.userData.spinY = 1.2; g.add(bm); const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 1.8, 20, 10, 1, true), beamMat(c.col2 || '#fde68a', 0.22)); beam.rotation.z = Math.PI / 2; beam.position.x = 10.6; bm.add(beam); break; }   /* 🗼 Lighthouse */
    case 14: { const wall = std('#7f1d1d', { rough: 0.6 }); for (let i = 0; i < 3; i++) { const s = 7 - i * 2; add(box(s * 0.75, 1.2, s * 0.75), wall, 0, i * 2.4 + 0.6, 0); add(new THREE.ConeGeometry(s, 1.4, 4), m, 0, i * 2.4 + 1.9, 0, 0, Math.PI / 4); }
      add(cyl(0.12, 0.2, 2.5, 8), m, 0, 8.6, 0); add(new THREE.SphereGeometry(0.4, 12, 8), glow(c.col2 || '#fde68a', 2.5), 0, 10, 0); break; }   /* 🏯 Pagoda */
    case 15: { const white = std('#f8fafc', { metal: 0.3, rough: 0.4 }); add(cyl(1.3, 1.3, 7, 16), white, 0, 4.5, 0); add(new THREE.ConeGeometry(1.3, 3, 16), m, 0, 9.5, 0);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; add(box(0.15, 2.2, 1.4), m, Math.cos(a) * 1.75, 1.9, Math.sin(a) * 1.75, 0, -a); }
      add(cyl(0.45, 0.45, 0.12, 16), glow(c.col2 || '#22d3ee', 2), 0, 6, 1.31, Math.PI / 2); add(new THREE.ConeGeometry(0.9, 1.6, 12), glow('#f97316', 3), 0, 0.4, 0, Math.PI).userData.flicker = 1.5; break; }   /* 🚀 Rocket */
    case 16: { for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) { add(box(1.6, 1.4, 0.8), m, i * 3.3, 0.7, s * 11.6); add(box(0.8, 1.4, 1.6), m, s * 11.6, 0.7, i * 3.3); }
      for (const [px, pz] of [[-10.6, -10.6], [10.6, -10.6], [10.6, 10.6], [-10.6, 10.6]]) { add(cyl(1.4, 1.5, 4, 12), m, px, 2, pz); add(new THREE.ConeGeometry(1.9, 2.6, 12), std(c.col2 || '#1d4ed8', { rough: 0.6 }), px, 5.3, pz); }
      add(box(4, 3, 4), m, 0, 1.5, 0); add(cyl(0.08, 0.08, 3, 6), m, 0, 4.5, 0); add(box(1.6, 0.9, 0.05), std(c.col2 || '#dc2626', { rough: 0.8 }), 0.8, 5.5, 0); break; }   /* 🏰 Castle */
    case 17: { for (const z of [-1.3, 1.3]) for (const s of [-1, 1]) add(box(0.3, 7.4, 0.3), m, s * 1.6, 3.5, z, 0, 0, s * 0.22);
      const w = new THREE.Group(); w.position.y = 7.2; w.userData.spinZ = 0.35; g.add(w); const acc = glow(c.col2 || '#f472b6', 1.8);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(5, 0.16, 8, 48), m); w.add(rim);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, sp = new THREE.Mesh(box(0.1, 10, 0.1), m); sp.rotation.z = a; w.add(sp); const cab = new THREE.Mesh(box(0.9, 0.9, 1.2), acc); cab.position.set(Math.cos(a) * 5, Math.sin(a) * 5, 0); w.add(cab); } break; }   /* 🎡 Ferris Wheel */
    case 18: { add(cyl(0.6, 1.2, 1.6, 12), m, 0, 0.8, 0); add(new THREE.SphereGeometry(3, 20, 14), new THREE.MeshStandardMaterial({ color: c.col, metalness: 0.7, roughness: 0.3, wireframe: true }), 0, 4.6, 0).userData.spinY = 0.25;
      add(new THREE.SphereGeometry(2.2, 18, 12), glow(c.col2 || '#22d3ee', 1.2), 0, 4.6, 0); const ring = add(new THREE.TorusGeometry(4.1, 0.15, 8, 48), glow(c.col2 || '#22d3ee', 2.4), 0, 4.6, 0); ring.rotation.x = 1.2; ring.userData.spinY = 0.6; break; }   /* 🌐 Globe */
    case 19: { for (const [px, pz] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) add(cyl(0.15, 0.15, 5, 6), m, px, 2.5, pz); add(cyl(2.6, 2.6, 3, 20), m, 0, 6.5, 0);
      add(new THREE.ConeGeometry(2.8, 1.6, 20), m, 0, 8.8, 0); add(new THREE.TorusGeometry(2.66, 0.1, 6, 36), glow(c.col2 || '#38bdf8', 2), 0, 6.5, 0, Math.PI / 2); break; }   /* 🛢️ Water Tower */
    case 20: { const acc = glow(c.col2 || '#a855f7', 2.2); add(cyl(2, 2.6, 1.2, 8), m, 0, 0.6, 0); const gem = add(new THREE.OctahedronGeometry(2.4), acc, 0, 4.8, 0); gem.scale.y = 1.4; gem.userData.spinY = 0.5;
      const o = new THREE.Group(); o.position.y = 4.8; o.userData.spinY = -0.8; g.add(o); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2, s = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), acc); s.position.set(Math.cos(a) * 4, 0, Math.sin(a) * 4); o.add(s); } break; }   /* 💎 Giant Gem */
    case 21: add(cyl(0.12, 0.18, 12, 8), m, 0, 6, 0); add(new THREE.SphereGeometry(0.35, 12, 8), m, 0, 12.2, 0); add(box(4, 2.4, 0.06), std(c.col2 || '#dc2626', { rough: 0.8 }), 2.15, 10.6, 0); add(box(4, 0.5, 0.1), std('#f8fafc', { rough: 0.8 }), 2.15, 10.6, 0); break;   /* 🚩 Flagpole */
  }
  return g;
}
// per-line income from the server ($/s with the line's current upgrades), refreshed every few seconds while you look at it
function wantLineIncome() { const L = S.lineIncome; if (!L || performance.now() - L.at > 3000) { if (!S.lineAsk || performance.now() - S.lineAsk > 2500) { S.lineAsk = performance.now(); send({ t: 'lineIncome' }); } } return L ? L.lines : null; }
const lineIps = (f, slot) => { const L = S.lineIncome; if (!L) return null; const r = L.lines.find((x) => x[0] === f && x[1] === slot); return r ? r[2] : null; };
// Profile -> Stats: everything the game counts about you, by topic
function renderStats(body, me) {
  const st = me.stats || {}, c = st.c || {}, M = me.mine, n = (k) => c[k] || 0, H = (sec) => { sec = Math.floor(sec || 0); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return h ? `${h}h ${m}m` : `${m}m ${sec % 60}s`; };
  const money = (v) => '$' + fmt(v || 0), cosOwn = (me.cos.own || []).length, tOwn = ((me.tcos && me.tcos.own) || []).length;
  const sections = [
    ['⏱️ Time', [['Played', H(st.playtime)], ['In towers', H(n('secTower'))], ['Outdoors', H(n('secOutside'))], ['In the mine', H(n('secMine'))], ['Logins', n('logins')], ['Days played', n('daysPlayed')], ['Best login streak', n('bestStreak')], ['Current streak', me.streak || 0], ['Account age', st.created ? etaText((Date.now() - st.created) / 1000) : '-']]],
    ['💰 Economy', [['Earned in total', money(me.net)], ['Cash now', money(me.cash)], ['Spent on upgrades & more', money(n('cashSpent'))], ['Earned while away', money(n('offlineCash'))], ['Vault collections', n('vaultCollects')], ['Collected from the vault', money(n('vaultCash'))], ['Trader deals', n('tradesMade')], ['Star Ore caught', n('starOre')], ['Cash from meteors', money(n('meteorCash'))], ['Income now', money(me.income) + '/s']]],
    ['🏙️ Tower', [['Floors now', me.floors], ['Floors built (all time)', n('floorsBuilt')], ['Ascensions', me.asc || 0], ['Climb', G.gateText(G.climbOf(me))], ['Lines bought', n('linesBought')], ['Upgrade levels bought', n('upgradesBought')], ['Ore Upgraders added', n('upgradersAdded')], ['✨ Shinies found', n('shiniesFound')], ['🎩 VIPs welcomed', n('vipsMet')], ['Core Overdrives', n('coreOverdrives')], ['Ore shipped', fmt(st.produced)], ['Ore sold', fmt(st.sold)], ['Boosted / gilded ore', fmt(st.boosted)], ['Floor Medals', me.medalN || 0], ['Elevator rides', n('elevatorRides')]]],
    ['⛏️ Mine', [...(M.v2 ? [['Deepest', `${M.v2d || 0} m`], ['Core Prestige', M.v2pr || 0], ['Contracts done', n('mineContracts')], ['Supply Crates opened', n('treasures')]] : [['Rank', G.RANKS[M.rank] + (M.prestige ? ` · P${M.prestige}` : '')]]), ['Mining level', G.skillLevel(M.xp || 0)], ['Mine trips', n('mineTrips')], ['Blocks mined', fmt(n('blocksMined'))], ...G.BLOCKS.map((b, i) => (b && n('mined_' + i) ? [`  ${b.name}`, fmt(n('mined_' + i))] : null)).filter(Boolean), ['Lucky Blocks opened', st.lucky || 0], ['Reached the bottom', n('bedrockReached')], ['Shards earned', fmt(n('shardsEarned'))], ['Shards spent', fmt(n('shardsSpent'))], ['Shards now', fmt(M.shards || 0)], ['Rank-ups', n('rankUps')], ['Prestiges', M.prestige || 0], ['Enchant levels bought', n('enchantsBought')], ['Backpack upgrades', n('backpackUpgrades')], ['Backpacks sold', n('backpackSales')], ['Pickaxe', G.PICKAXES[me.pick].name], ['Best combo', n('bestCombo')], ['Quakes', n('proc_quake')], ['Ore Beams', n('proc_beam')], ['Meteors', n('proc_meteor')], ['Shard Pouches', n('pouches')], ['Keysmith keys', n('keysmithKeys')], ['Bombs thrown', n('bombsThrown')], ['Shards from the Ghost Miner', fmt(n('ghostShards'))], ['Mine Contracts', n('mineContracts')], ['Ore Rushes', n('oreRushes')]]],
    ['🎁 Crates & cosmetics', [['Crates opened', st.crates || 0], ...Object.keys(G.CRATES).map((k) => [`  ${G.CRATES[k].name}s`, n('crates_' + k)]), ...Object.keys(G.CRATES).map((k) => [`${G.CRATES[k].icon} keys earned`, n('keys_' + k)]), ['Keys caught in Key Fall', n('keysCaught')], ['Cosmetics unboxed', n('cosUnboxed')], ...G.RARITY_ORDER.map((r) => [`  ${G.COS_RARITY[r].name}`, n('cos_' + r)]), ['Character cosmetics owned', `${cosOwn} / ${G.COS_LIST.filter((x) => G.PLAYER_SLOTS.includes(x.slot)).length}`], ['Tower cosmetics owned', `${tOwn} / ${G.COS_LIST.filter((x) => G.TOWER_SLOTS.includes(x.slot)).length}`], ['Tower cosmetics bought', n('towerCosBought')], ['Outfit changes', n('outfitChanges')], ['Look changes', n('lookChanges')]]],
    ['🌍 World', [['Distance walked', `${(n('distance') / 1000).toFixed(2)} km`], ['Jumps', n('jumps')], ['Ragdolls', n('ragdolls')], ['Fast travels', n('travels')], ['Basement kills', n('bsmKills')], ['Basement floors cleared', n('bsmFloors')], ['Deepest floor', 'B' + n('bsmBest')], ['Knocked out', n('bsmDeaths')], ['Shots fired', n('bsmShots')], ['Scrap earned', fmt(n('bsmScrap'))], ['Furnace Wardens', n('bsmWardens')], ['Bounties done', n('bsmBounties')], ['Boss swings', n('bossSwings')], ['Dodge rolls', n('dodgeRolls')], ['Perfect dodges', n('perfectDodges')], ['Best boss combo', n('bossBestCombo')], ['Weak-point hits', n('bossWeakHits')], ['Boss hits taken', n('bossHitsTaken')], ['Boss damage', fmt(st.bossDmg || 0)], ['Bosses defeated', st.bossKills || 0]]],
    ['⭐ Progress & social', [['Level', me.level], ['Prestige Stars now', me.stars || 0], ['Stars earned', n('starsEarned')], ['Stars spent', n('starsSpent')], ['Story quests done', me.quest || 0], ['Chat messages', n('chatMessages')], ['Guilds joined', n('guildsJoined')], ['Feedback sent', n('feedbackSent')]]],
  ];
  for (const [title, rows] of sections) body.append(el('h3', {}, title), el('div', { class: 'statgrid' }, ...rows.map(([a, b]) => el('div', { class: 'statrow' + (a.startsWith('  ') ? ' sub' : '') }, el('span', { class: 'muted' }, a.trim()), el('b', {}, String(b))))));
  // 📈 Lines: what every line makes right now with its current upgrades
  const lines = wantLineIncome();
  body.append(el('h3', {}, '📈 Lines (live, with their current upgrades)'));
  if (!lines) { body.append(el('div', { class: 'small muted' }, 'Loading…')); return; }
  if (!lines.length) { body.append(el('div', { class: 'small muted' }, 'No lines yet.')); return; }
  const tot = lines.reduce((a, l) => a + l[2], 0), ore = lines.reduce((a, l) => a + l[3], 0), best = lines.reduce((a, l) => (l[2] > a[2] ? l : a)), worst = lines.reduce((a, l) => (l[2] < a[2] ? l : a)), nm = (l) => `floor ${l[0] + 1} · line ${l[1] + 1}`;
  body.append(el('div', { class: 'statgrid' }, ...[['All lines together', money(tot) + '/s'], ['Per hour', money(tot * 3600)], ['Lines running', lines.length], ['Average line', money(tot / lines.length) + '/s'], ['Ore per second', ore.toFixed(1)], ['Best line', `${nm(best)}: ${money(best[2])}/s`], ['Weakest line', `${nm(worst)}: ${money(worst[2])}/s`], ['Best line share', `${((best[2] / tot) * 100).toFixed(1)}%`]].map(([a, b]) => el('div', { class: 'statrow' }, el('span', { class: 'muted' }, a), el('b', {}, String(b))))));
  const byF = new Map(); for (const l of lines) { if (!byF.has(l[0])) byF.set(l[0], []); byF.get(l[0]).push(l); }
  const list = el('div', { class: 'linestats' }), maxF = Math.max(...[...byF.values()].map((ls) => ls.reduce((a, l) => a + l[2], 0)));
  for (const f of [...byF.keys()].sort((a, b) => b - a)) {
    const ls = byF.get(f).sort((a, b) => a[1] - b[1]), ft = ls.reduce((a, l) => a + l[2], 0), mx = Math.max(...ls.map((l) => l[2]));
    list.append(el('div', { class: 'lsrow' }, el('span', {}, `Floor ${f + 1}`), el('b', {}, money(ft) + '/s'), el('span', { class: 'small muted' }, `${((ft / tot) * 100).toFixed(1)}% · ${ls.length} lines`),
      el('div', { class: 'lsbars', title: ls.map((l) => `Line ${l[1] + 1}: ${money(l[2])}/s · ${l[3]} ore/s`).join('\n') }, ...ls.map((l) => el('i', { style: `height:${Math.max(6, (l[2] / mx) * 100)}%`, title: `Line ${l[1] + 1}: ${money(l[2])}/s · ${l[3]} ore/s` }))),
      el('div', { class: 'bar' }, el('div', { style: `width:${(ft / maxF) * 100}%` }))));
  }
  body.append(list, el('div', { class: 'small muted' }, 'Bars: each line on that floor (hover for its $/s and ore/s). Includes running boosts and events.'));
}
function renderModal() {
  const body = $('modalBody'), me = S.me, boxEl = body.parentElement, scroll = boxEl.scrollTop, K = modalKind, innerScroll = saveInnerScroll(body);
  uiRemember(); boxEl.dataset.kind = K || '';
  if (K === 'base' && body.querySelector('canvas.landmap')) { refreshBaseText(); return; }
  if (K === 'lines' && me && G.shopLv(me, 'linesMenu') && LM.root && body.contains(LM.root) && LM.f === lmFloor()) { wantLineIncome(); updateLines(); return; }
  body.innerHTML = '';
  if (K === 'help') {
    const card = (t, txt) => el('div', { class: 'card help-card' }, el('div', { class: 't' }, t), el('div', { class: 'small' }, txt));
    body.append(el('h2', {}, '❔ How to play'), el('div', { class: 'small muted' }, 'Build a factory tower, climb it for richer ore, and boost it from the side modes.'),
      el('div', { class: 'grid help-grid' },
        card('🏙️ Your tower', `Every floor holds 10 conveyor lines (Dropper → conveyors → Export Dock). Buy and upgrade them at the consoles or in Lines (B). Finish a floor to build the next: each one drops ore ${G.ORE_STEP}x richer. Top out the set and Ascend for ⭐ Stars.`),
        card('🌟 Perks & medals', 'Spend ⭐ Stars on permanent perks (K). Fully upgraded floors earn medals (V → Medals): each one is +0.5% ore value forever.'),
        card('⚡ Tower Core', 'The reactor on your ground floor stores what you earn offline (F to collect). Its Overdrive lever doubles your tower for 2 minutes.'),
        card('⛏️ Mine (2)', S.me && S.me.mine && !S.me.mine.v2 ? 'Mine blocks for 💠 Shards, rank A → Z, prestige for 🔶 tokens and perks. Mine Mastery raises what your tower sells, forever.' : 'Dig down through 8 strata, fill your pack with ore, press R to go up, sell it for 💠 Shards and buy better gear. At 400 m the Core Heart opens Core Prestige. Every 16 m of depth makes your tower sell for more, forever.'),
        card('🔫 Basement (3)', 'A shooter under your tower: 10 zones with their own enemies and a unique boss every 10th floor. Clear floors for 🔩 Scrap to unlock and upgrade 12 guns, rank them up with kills and unlock variants from bosses. Your deepest floor boosts your tower.'),
        card('🏃 Parkour (8)', 'Run 40 courses in 5 worlds (3 ⭐ each: finish, beat the star time, find the 3 💎 gems), race the time trials for medals and climb the Endless Spire. Beat levels to learn moves (double jump, wall jump, dash, glide, grapple); spend 🪙 Run Coins on upgrades and parkour-only cosmetics. Stars, medals and your Spire height lift your tower sales.'),
        card('🏡 Your plot', 'Towers stand in blocks of 4 between streets. Move yours any time (free, every 10 minutes): Menu → Account → Move my tower.'),
        card('👑 Capital (5)', 'Great Works (L) the whole server builds for permanent buffs, and the Scrap Titan World Boss every 10–16 minutes (F hits, R dodges).'),
        card('🎁 Rewards', 'Levels, daily quests and achievements (P) pay crate keys. Open them in Crates (C); boosts wait in its Boosts tab.')),
      TOUCH ? el('div', { class: 'notice', style: 'margin-top:10px' }, '📱 On a phone or tablet: put your thumb down anywhere on the left side to walk (the stick appears under it; push past the ring to sprint), drag anywhere else to look (you can also drag the fire / mine button to aim while holding it), tap a console button, machine or table to use it, pinch to zoom the camera. ☰ opens the menus, 💬 the chat. Menu → Settings → Controls sets the button size.') : '',
      el('h3', {}, '⌨️ Keys'), keysGrid());
    return;
  }
  if (K === 'welcome') {
    body.append(el('h2', {}, '👋 Welcome back!'));
    if (welcomeData.offline) {   /* 👋 While you were away (T4) */
      const o = welcomeData.offline, s = o.seconds, line = (ic, txt, v) => el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, `${ic} ${txt}`), el('b', {}, v));
      body.append(el('p', {}, `While you were away (${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m) your tower kept working:`),
        el('div', { class: 'card' }, line('💰', 'Cash made', `$${fmt(o.amount)}`), o.ores > 0 ? line('📦', 'Ore shipped', fmt(o.ores)) : '', o.works > 0 ? line('🏛️', 'Great Works points', fmt(o.works)) : '', o.keys > 0 ? line('🗝️', 'Crate keys earned', String(o.keys)) : ''));
      if (o.vault > 0 && !welcomeData.collected) body.append(el('div', { class: 'small muted', style: 'margin-top:6px' }, `$${fmt(o.vault)} is waiting in your 💰 Tower Core.`), el('button', { class: 'btn primary', style: 'margin-top:8px', onclick: () => { welcomeData.collected = true; send({ t: 'awayCollect' }); renderModal(); } }, `💰 Collect $${fmt(o.vault)}`));
      else if (welcomeData.collected) body.append(el('div', { class: 'small', style: 'margin-top:6px' }, '✅ Collected!'));
    }
    if (welcomeData.daily) body.append(el('p', {}, `🔥 Daily streak, day ${welcomeData.daily.streak}: `, el('b', {}, `+$${fmt(welcomeData.daily.amount)}`)));
    body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: closeModal }, "Let's go"), el('button', { class: 'btn', onclick: () => openModal('calendar') }, '📅 What\'s coming up')));
    return;
  }
  if (K === 'calendar') {   /* 📅 Event calendar (T6): data from the server's 'calendar' message, counted down here */
    const C = S.cal, ago = C ? performance.now() - C.got : 1e9;
    if ((ago > 20000 || (C && ((C.next.at && C.next.at - C.now - ago < 0) || (C.boss.at && C.boss.at - C.now - ago < 0) || (C.event && C.event.left - ago < 0)))) && performance.now() - (S.calAsk || 0) > 3000) { S.calAsk = performance.now(); send({ t: 'calendar' }); }
    clearTimeout(S.calTick); S.calTick = setTimeout(() => { if (modalKind === 'calendar') renderModal(); }, 1000);
    body.append(el('h2', {}, '📅 Event calendar'), el('div', { class: 'small muted' }, 'What happens next in the world, so you can be there for it. Times are counted from now.'));
    if (!C) { body.append(el('p', {}, 'Loading…')); return; }
    const inT = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const at = (t) => t - C.now - ago, mins = (a) => `${Math.round(a[0] / 60000)}-${Math.round(a[1] / 60000)} min`;
    const card = (t, when, desc) => el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, t, el('span', { class: 'small', style: 'margin-left:8px' }, when)), el('div', { class: 'small muted' }, desc));
    if (C.event) body.append(card(`${C.event.icon} ${C.event.name}`, `🔴 on now, ${inT(C.event.left - ago)} left`, C.event.desc));
    body.append(card(`🌍 Next world event: ${C.next.icon} ${C.next.name}`, C.next.at ? `in ${inT(at(C.next.at))}` : `${mins(C.gap)} after this one ends`, `${C.next.desc} World events run for ${Math.round(C.len / 1000)} s, every ${mins(C.gap)}, while someone is online.`));
    body.append(card(`🤖 Scrap Titan attack`, C.boss.on ? `🔴 attacking now, ${inT(C.boss.left - ago)} left` : `in ${inT(at(C.boss.at))}`, `It attacks the Capital Hub every ${mins(C.every)}. Travel there (5) and fight it for cash, XP and a 🤖 Titan Crate key.`));
    body.append(card('🌅 New day', `in ${inT(at(C.day))}`, 'Daily quests, your daily streak reward and a new Sky Climb course (midnight UTC).'));
    body.append(weeklyCard());
    return;
  }
  if (K === 'forceRename') {
    const reason = (S.mustRename && S.mustRename.reason) || 'A moderator requested that you choose a new username before continuing.';
    const inp = el('input', { class: 'txt', maxlength: 16, placeholder: 'New username (3–16 characters)', autocomplete: 'off', spellcheck: 'false', style: 'width:100%;max-width:340px' });
    const status = el('div', { class: 'small', style: 'color:#fecaca;min-height:18px;margin-top:6px' });
    const submit = () => {
      const name = inp.value.trim();
      if (name.length < 3 || name.length > 16) { status.textContent = 'Username must be 3–16 characters.'; return; }
      status.textContent = '…';
      send({ t: 'submitRename', name });
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    body.append(
      el('h2', {}, '✏️ Username Update Required'),
      el('div', { class: 'notice', style: 'border-color:rgba(248,113,113,.55);background:rgba(248,113,113,.1)' }, `Reason: ${reason}`),
      el('p', { class: 'small muted', style: 'margin-top:10px' }, 'Pick a new username to continue playing. Your tower, cash, and progress stay intact.'),
      el('div', { class: 'btnrow', style: 'margin-top:10px;align-items:center' }, inp, el('button', { class: 'btn primary', onclick: submit }, '✅ Update Username')),
      status
    );
    setTimeout(() => inp.focus(), 30);
    return;
  }
  if (K === 'claimGuest') {
    const uInp = el('input', { class: 'txt', maxlength: 16, placeholder: 'Username (3–16 chars)', autocomplete: 'username', spellcheck: 'false', style: 'width:100%' });
    const pInp = el('input', { class: 'txt', type: 'password', maxlength: 64, placeholder: 'Password (6+ characters)', autocomplete: 'new-password', style: 'width:100%' });
    const status = el('div', { class: 'small', style: 'color:#fecaca;min-height:18px;margin-top:4px' });
    const submit = () => {
      const user = uInp.value.trim(), pass = pInp.value;
      if (user.length < 3 || user.length > 16) { status.textContent = 'Username must be 3–16 characters.'; return; }
      if (pass.length < 6) { status.textContent = 'Password must be at least 6 characters.'; return; }
      status.textContent = 'Saving…';
      typedLogin = { user, pass };
      send({ t: 'claimGuest', user, pass });
    };
    pInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    body.append(
      el('h2', {}, '💾 Save Your Progress'),
      el('div', { class: 'small muted' }, 'Upgrade your guest session into a permanent account with zero disconnect. We never ask for your email.'),
      el('div', { style: 'display:flex;flex-direction:column;gap:8px;max-width:360px;margin-top:12px' },
        uInp, pInp,
        el('div', { class: 'btnrow' },
          el('button', { class: 'btn gold', onclick: submit }, '💾 Save Account'),
          el('button', { class: 'btn', onclick: closeModal }, 'Cancel')),
        status)
    );
    setTimeout(() => uInp.focus(), 30);
    return;
  }
  if (K === 'mod') {
    if (!S.isMod) { closeModal(); return; }
    const tab = S.modTab || 'players';
    const D = S.modData || {};
    const wrap = el('div', { id: 'modDrawer' });
    wrap.append(
      el('h2', {}, '🛡️ Moderation Drawer'),
      el('div', { class: 'lbtabs' },
        ...[['players', '👥 Players'], ['reports', '🚩 Reports'], ['audit', '📋 Audit Log']].map(([k, lbl]) =>
          el('button', { class: 'lbtab' + (tab === k ? ' on' : ''), onclick: () => { S.modTab = k; renderModal(); sfx('click'); } }, lbl)))
    );
    const refresh = (q) => { S.modQuery = q; send({ t: 'modList', q }); };
    const act = (payload) => { send({ t: 'modAct', ...payload }); setTimeout(() => { if (modalKind === 'mod') send({ t: 'modList', q: S.modQuery || '' }); }, 350); };
    if (tab === 'players') {
      const qInp = el('input', { class: 'search', value: S.modQuery || '', placeholder: 'Search username…' });
      qInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); refresh(qInp.value.trim()); } });
      wrap.append(el('div', { class: 'toolrow' },
        qInp,
        el('button', { class: 'btn primary', onclick: () => refresh(qInp.value.trim()) }, '🔍 Search'),
        el('button', { class: 'btn', onclick: () => refresh(qInp.value.trim()) }, '🔄 Refresh')));
      const list = el('div', { class: 'mod-list' });
      const players = D.players || [];
      if (!players.length) list.append(el('div', { class: 'small muted', style: 'padding:12px' }, S.modData ? 'No matching players.' : 'Loading…'));
      for (const raw of players) {
        const u = typeof raw === 'string' ? { name: raw } : raw;
        const isMuted = !!(u.muted || (u.mutedUntil && u.mutedUntil > Date.now()));
        const isBanned = !!u.banned;
        list.append(el('div', { class: 'mod-row' },
          el('div', { class: 'mod-row-info' },
            el('span', { class: 'dot' + (u.online ? ' on' : '') }),
            el('b', {}, u.name || '?'),
            u.isGuest ? el('span', { class: 'mod-badge guest' }, 'GUEST') : null,
            isMuted ? el('span', { class: 'mod-badge muted' }, 'MUTED') : null,
            isBanned ? el('span', { class: 'mod-badge banned' }, 'BANNED') : null,
            u.mustRename ? el('span', { class: 'mod-badge rename' }, 'RENAME') : null,
            u.level ? el('span', { class: 'small muted' }, `Lv ${u.level}${u.floors ? ` · F${u.floors}` : ''}`) : null),
          el('div', { class: 'mod-row-acts' },
            isMuted
              ? el('button', { class: 'btn', onclick: () => act({ act: 'unmute', target: u.name }) }, '🔊 Unmute')
              : el('button', { class: 'btn', onclick: () => act({ act: 'mute', target: u.name, mins: 10 }) }, '🔇 Mute 10m'),
            el('button', { class: 'btn', onclick: () => act({ act: 'kick', target: u.name }) }, '👢 Kick'),
            isBanned
              ? el('button', { class: 'btn', onclick: () => act({ act: 'unban', target: u.name }) }, '✅ Unban')
              : el('button', { class: 'btn danger', onclick: () => act({ act: 'ban', target: u.name }) }, '⛔ Ban'),
            el('button', { class: 'btn', onclick: () => { const reason = prompt(`Force rename reason for ${u.name}:`, 'Inappropriate username'); if (reason !== null) act({ act: 'forceRename', target: u.name, reason: reason.trim() || 'Inappropriate username' }); } }, '✏️ Force Rename'))));
      }
      wrap.append(list);
    } else if (tab === 'reports') {
      const list = el('div', { class: 'mod-list' });
      const reps = D.reports || [];
      if (!reps.length) list.append(el('div', { class: 'small muted', style: 'padding:12px' }, 'No recent reports.'));
      for (const r of reps) list.append(el('div', { class: 'mod-log-line' }, typeof r === 'string' ? r : `${r.at ? `[${new Date(r.at).toLocaleString()}] ` : ''}${r.by || '?'} → ${r.target || '?'}: ${r.text || r.reason || ''}`));
      wrap.append(list);
    } else {
      const list = el('div', { class: 'mod-list' });
      const logs = D.audit || D.log || [];
      if (!logs.length) list.append(el('div', { class: 'small muted', style: 'padding:12px' }, 'No audit log entries yet.'));
      for (const l of logs) list.append(el('div', { class: 'mod-log-line' }, typeof l === 'string' ? l : `${l.at ? `[${new Date(l.at).toLocaleString()}] ` : ''}${l.by || '?'} ${l.act || ''} ${l.target || ''}${l.reason ? ` (${l.reason})` : ''}`));
      wrap.append(list);
    }
    body.append(wrap);
    return;
  }
  if (!me) return;
  if (K === 'mine2') {   /* ⛏️ the Mine's outpost shops (public/mine.js panel) */
    const c = S.mine2Note; if (c) { body.append(el('div', { class: 'card m2-core ready' }, el('div', { class: 't' }, '⛏️ The Mine was rebuilt: dig deeper!'), el('div', { class: 'small' }, `Your old progress came with you: you start at ${c.depth} m with the gear for it${c.prestige ? `, Core Prestige ${c.prestige}` : ''}${c.tokens ? ` and 🔶 ${fmt(c.tokens)} Core Tokens for Talents` : ''}. Your Shards and your tower bonus are unchanged.${c.back > 0 ? ` Your old backpack was sold for 💠 ${fmt(c.back)}.` : ''}`), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => { S.mine2Note = null; closeModal(); } }, 'Start digging')))); }
    mine2().panel(body, mine2Tab, (t) => { mine2Tab = t; S.mine2Note = null; renderModal(); sfx('click'); }); boxEl.scrollTop = scroll; return;
  }
  if (K === 'prestige') {
    // 🌟 Perks: permanent upgrades for every mode, each paid with that mode's prestige currency
    if (prestigeTab === 'prison') prestigeTab = 'mine';
    const b = me.bsm || {}, M = me.mine;
    const TABS = {
      tower: { label: '🏙️ Tower', cur: '⭐', curName: 'Prestige Stars', have: me.stars || 0, how: me.pad ? 'Earn ⭐ the first time you reach Floor 50, 100, 150…' : `Earn ⭐ by Ascending your tower (Ascend now: ⭐ ${ascPreview(me).total} incl. run bonus).`, list: G.PRESTIGE_SHOP.filter((d) => !me.pad || G.padPerkOk(d.id)).map((d) => ({ ...d, lv: G.shopLv(me, d.id), text: ((me.pad && G.PAD_PERKS[d.id]) || d.desc)(G.shopLv(me, d.id)) })), buy: (d) => send({ t: 'buyPerk', id: d.id }) },
      mine: { label: '⛏️ Mine', cur: '🔶', curName: 'Prison Tokens', have: M.ptok || 0, how: `Earn 🔶 by prestiging your mine at rank Z (you're at ${G.RANKS[M.rank]}${M.prestige ? ' · P' + M.prestige : ''}).`, list: G.PRISON_SHOP.map((d) => ({ ...d, lv: G.prisonLv(me, d.id), text: d.desc(G.prisonLv(me, d.id)) })), buy: (d) => send({ t: 'buyPrisonPerk', id: d.id }) },
      bsm: { label: '🔫 Basement', cur: '🔥', curName: 'Boss Cores', have: b.cores || 0, how: `Earn 🔥 ${G.BSM_CORES.n} for every new ${G.BSM_CORES.every}-floor record (B5, B10, B15...; your best is B${b.best || 0}).`, list: G.BSM_SHOP.map((d) => ({ ...d, lv: G.bsmLv(b, d.id), text: d.desc(G.bsmLv(b, d.id)) })), buy: (d) => send({ t: 'buyBsmPerk', id: d.id }) },
    };
    if (M.v2) delete TABS.mine;   /* the new Mine sells its upgrades at its own outpost */
    if (!TABS[prestigeTab]) prestigeTab = 'tower';
    body.append(navTabs('prestige', [['tower', '🏙️ Tower'], ['prestige', '🌟 Perks'], ['goals', '📜 Goals'], ['profile', '⭐ Profile']]));
    body.append(el('div', { class: 'slot-tabs prog-subtabs' }, ...Object.entries(TABS).map(([k, T]) => {
      const canBuy = T.list.some((d) => d.lv < d.max && T.have >= d.cost(d.lv));
      return el('button', { class: 'lbtab' + (prestigeTab === k ? ' on' : '') + (canBuy ? ' has-ready' : ''), onclick: () => { prestigeTab = k; uiRemember(); renderModal(); sfx('click'); } },
        `${T.label} `, el('span', { class: 'slot-cnt' }, `${T.cur} ${fmt(T.have)}`));
    })));
    const T = TABS[prestigeTab];
    const maxedN = T.list.filter((d) => d.lv >= d.max).length, affN = T.list.filter((d) => d.lv < d.max && T.have >= d.cost(d.lv)).length;
    const perkCard = (d, have, cur, buy) => {
      const maxed = d.lv >= d.max, cost = maxed ? 0 : d.cost(d.lv), afford = !maxed && have >= cost;
      return el('div', { class: 'card perk' + (maxed ? ' done' : afford ? ' perk-afford' : '') },
        el('div', { class: 't' }, `${d.icon} ${d.name}`, el('span', { class: 'perk-lv' }, d.max > 1 ? `${d.lv}/${d.max}` : d.lv ? '✓' : '')),
        d.max > 1 ? el('div', { class: 'bar perk-bar' }, el('div', { style: `width:${(d.lv / d.max) * 100}%` })) : null,
        el('div', { class: 'small muted' }, d.text),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: maxed || !afford, onclick: () => buy(d) }, maxed ? '✓ Maxed' : `${cur} ${cost}`)));
    };
    const perkGrid = (list, have, cur, buy) => el('div', { class: 'grid perks' }, ...list.map((d) => perkCard(d, have, cur, buy)));
    const BRANCH_FALLBACK = {
      drill: 'velocity', belts: 'velocity', core: 'velocity', holdBuy: 'velocity', overdrive_chain: 'velocity',
      ore: 'wealth', gild: 'wealth', night: 'wealth', study: 'wealth', keys: 'wealth', midas_ledger: 'wealth',
      station: 'automation', linesMenu: 'automation', mk: 'automation', robot: 'automation', keeper_vault: 'automation',
    };
    const BRANCH_META = [
      { id: 'velocity', title: '⚡ Velocity', color: '#38bdf8' },
      { id: 'wealth', title: '💰 Wealth', color: '#facc15' },
      { id: 'automation', title: '🤖 Automation', color: '#4ade80' },
    ];
    let towerContent = null;
    if (prestigeTab === 'tower') {
      const kp = me.keeper || { slots: 0, saved: [] };
      const slots = Math.max(0, kp.slots || 0);
      const saved = Array.isArray(kp.saved) ? kp.saved : [];
      const curFloor = (S.f || 0);
      const keeperStrip = el('div', { class: 'keeper-strip' },
        el('div', { class: 'ks-head' },
          el('div', { class: 'ks-title' }, `🔐 Keeper Vault (${saved.filter(Boolean).length}/${slots})`),
          el('div', { class: 'small muted' }, slots > 0 ? 'Preserves saved floors across Prestige resets.' : 'Unlock slots at Prestige 2+ or via the Keeper Vault perk.')),
        el('div', { class: 'ks-slots' },
          ...(slots > 0
            ? Array.from({ length: slots }, (_, i) => {
                const entry = saved[i];
                if (entry) {
                  const lbl = entry.label || entry.name || `Floor ${(entry.floor ?? 0) + 1}`;
                  return el('div', { class: 'keeper-slot filled' },
                    el('span', {}, `📌 #${i + 1}: `), el('b', {}, lbl),
                    el('button', { class: 'btn danger', style: 'padding:2px 8px;font-size:11px', onclick: () => send({ t: 'keeperClear', slot: i }) }, '✕ Clear'));
                }
                return el('div', { class: 'keeper-slot' },
                  el('span', { class: 'muted' }, `Slot #${i + 1}: Empty`),
                  el('button', { class: 'btn primary', style: 'padding:2px 8px;font-size:11px', onclick: () => send({ t: 'keeperSet', slot: i, floor: curFloor }) }, `💾 Save F${curFloor + 1}`));
              })
            : [el('div', { class: 'keeper-slot muted' }, '🔒 Locked')])));
      const tree = el('div', { class: 'skill-tree' }, ...BRANCH_META.map((br) => {
        const items = T.list.filter((d) => (d.branch || BRANCH_FALLBACK[d.id] || 'wealth') === br.id);
        const brMax = items.filter((d) => d.lv >= d.max).length;
        return el('div', { class: 'skill-col', style: `--bc:${br.color}` },
          el('div', { class: 'skill-col-head' },
            el('div', { class: 'skill-col-title' }, br.title),
            el('div', { class: 'skill-col-cnt' }, `${brMax}/${items.length}`)),
          ...items.map((d) => perkCard(d, T.have, T.cur, T.buy)));
      }));
      towerContent = [keeperStrip, tree];
    }
    body.append(el('div', { class: 'prog-banner' },
      el('div', { class: 'prog-banner-top' },
        el('div', {}, el('h2', { style: 'margin:0' }, `🌟 Perks · ${T.label}`),
          el('div', { class: 'small muted' }, `${T.how}${affN ? ` · ${affN} ready to buy` : ''}`)),
        el('div', { class: 'perk-cur' }, `${T.cur} ${fmt(T.have)}`, el('span', { class: 'small muted' }, ` ${T.curName}`))),
      el('div', { class: 'bar' }, el('div', { style: `width:${Math.round((maxedN / Math.max(1, T.list.length)) * 100)}%;background:linear-gradient(90deg,#fbbf24,#4ade80)` })),
      el('div', { class: 'small muted' }, `${maxedN} / ${T.list.length} perks maxed`)),
      howFold('prestige', [
        'Permanent upgrades that survive every Ascension and prestige reset.',
        'Tower Perks spend ⭐ Prestige Stars (from Ascending your tower), Mine Perks spend 🔶 Prison Tokens (from Mine Prestige at rank Z), and Basement Perks spend 🔥 Boss Cores (every 5-floor Basement record).',
        'Green-highlighted cards are ready to buy now — switch tabs above to spend each currency.'
      ]),
      ...(towerContent || [perkGrid(T.list, T.have, T.cur, T.buy)]));
  } else if (K === 'lines') {
    if (!G.shopLv(me, 'linesMenu')) { body.append(el('h2', {}, '📋 Lines Menu'), el('div', { class: 'notice' }, `Run your lines with the consoles on each floor of your tower. The 📋 Lines Menu perk (⭐ ${G.PRESTIGE_SHOP.find((d) => d.id === 'linesMenu').cost(0)} in Perks, K) lets you manage every line from anywhere.`), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => openModal('prestige') }, '🌟 Open Perks'))); }
    else renderLines(body);
  } else if (K === 'plot') {
    const moving = !me.pickPlot;
    body.append(el('h2', {}, moving ? '🏗️ Move my tower' : '🏡 Choose your plot'),
      el('div', { class: 'small muted' }, moving ? 'Pick a free square and your whole tower moves there: every floor, line and upgrade comes along. Grey squares are streets. Free; you can move once every 10 minutes.'
        : 'This is where your tower will stand. Pick any free square (grey squares are streets). Plots in the Capital district are close to the Great Works and the World Boss. You can move later from Menu → Account.'));
    const wrap = el('div', { class: 'plotwrap' }), cvp = el('canvas', { class: 'plotmap', width: 520, height: 520 }), side = el('div', { class: 'card plotside', id: 'plotSide' });
    wrap.append(cvp, side); body.append(wrap);
    const cellAt = (e) => { if (!plotData) return null; const r = cvp.getBoundingClientRect(), N = plotData.r * 2 + 1, i = Math.floor(((e.clientX - r.left) / r.width) * N), j = Math.floor(((e.clientY - r.top) / r.height) * N); return plotInfo(plotData.cx - plotData.r + i, plotData.cy - plotData.r + j); };
    cvp.onmousemove = (e) => { const P = cellAt(e); if (!P || (plotHover && plotHover.k === P.k)) return; plotHover = P; drawPlotMap(); };
    cvp.onmouseleave = () => { plotHover = null; drawPlotMap(); };
    cvp.onclick = (e) => { const P = cellAt(e); if (P) { plotSel = P; sfx('click'); drawPlotMap(); } };
    if (!moving) body.append(el('div', { class: 'btnrow' },
      el('button', { class: 'btn', onclick: () => { send({ t: 'pickPlot', keep: true }); afterPlotPick(); } }, '🏠 Keep the plot I was given'),
      el('button', { class: 'btn', onclick: () => { closeModal(); toggleMap(true); toast('Look around, then pick your plot from Menu → Account before you start building.', 'good'); } }, '🌍 Look around first')));
    plotSel = S.me ? plotInfo(S.me.home[0], S.me.home[1]) : null; plotHover = null;
    if (plotData) drawPlotMap(); else renderPlotSide();
    requestPlots();
  } else if (K === 'base') {
    body.append(el('h2', {}, '🏰 Your Base'), el('div', { class: 'small muted', id: 'baseInfo' }));
    if (me.pickPlot) body.append(el('div', { class: 'card', style: 'margin:10px 0;border-color:var(--gold)' }, el('div', { class: 't' }, '🏡 You can still choose where your tower stands'),
      el('div', { class: 'small muted' }, 'Free until you place, upgrade or build anything.'), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => openModal('plot') }, 'Choose my plot'))));
    else body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => openModal('plot') }, '🏗️ Move my tower')));
    body.append(el('h3', {}, 'Land'), el('div', { class: 'small muted', id: 'landInfo' }));
    const cv = el('canvas', { class: 'landmap', width: 500, height: 500 }); body.append(cv);
    body.append(el('div', { class: 'small muted' }, 'Map of the area around you. White outline = your tower. Sand = the Capital. Grey = streets.'));
    { /* 🔑 Account security: recovery code + change password (both ask for the current password) */
      const pw = (ph, ac) => el('input', { class: 'txt', type: 'password', maxlength: 64, placeholder: ph, autocomplete: ac });
      const cur1 = pw('Current password', 'current-password'), cur2 = pw('Current password', 'current-password'), np = pw('New password (6+)', 'new-password');
      const has = !!S.recAt, when = has ? new Date(S.recAt).toLocaleDateString() : '';
      body.append(el('h3', {}, '🔒 Account security'),
        el('div', { class: 'card' }, el('div', { class: 't' }, has ? `🔑 Recovery code: ✅ set up (${when})` : '🔑 Recovery code: ⚠️ not set up yet'),
          el('div', { class: 'small muted' }, has ? 'Lost it? Make a new one: the old code stops working.' : 'Make one now: it is the only way back in if you forget your password.'),
          S.recCode ? el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => openModal('reccode') }, '👀 Show my new code again')) : null,
          el('div', { class: 'acct-row' }, cur1, el('button', { class: 'btn' + (has ? '' : ' primary'), onclick: () => { if (!cur1.value) return toast('Type your current password first.', 'err'); send({ t: 'newRecovery', pass: cur1.value }); cur1.value = ''; } }, has ? 'Make a new code' : 'Make my code'))),
        el('div', { class: 'card' }, el('div', { class: 't' }, '🔒 Change password'),
          el('div', { class: 'acct-row' }, cur2, np, el('button', { class: 'btn', onclick: () => { if (!cur2.value || np.value.length < 6) return toast('Type your current password and a new one (6+ characters).', 'err'); send({ t: 'changePass', pass: cur2.value, newPass: np.value }); cur2.value = ''; np.value = ''; } }, 'Change'))));
    }
    body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn danger', onclick: () => { send({ t: 'logout', token: sess.get('ct3_token') }); sess.del('ct3_token'); store.del('ct3_guest_token'); location.reload(); } }, '⎋ Log out')));
    refreshBaseText(); drawLandMap();
  } else if (K === 'travel') {
    body.append(el('h2', {}, '🗺️ Fast Travel'), el('div', { class: 'small muted' }, 'Go anywhere in one click. The number keys do the same from anywhere.'), totwCard(), coopCard());
    const grid = el('div', { class: 'grid' }), place = (key, t, txt, a, btn = 'Go') => el('div', { class: 'card' }, el('div', { class: 't' }, `${t} `, el('kbd', {}, key)), el('div', { class: 'small muted' }, txt),
      el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => { closeModal(); action(a); } }, btn)));
    grid.append(place('2', '⛏️ Mine', me.mine.v2 ? `Dig deeper, sell ore, upgrade. Your best: ${me.mine.v2d || 0} m` : `Your private mine: ${G.RANKS[me.mine.rank]} rank, ${G.mineSize ? G.mineSize(me.mine) + ' × ' + G.mineSize(me.mine) : ''} blocks`, 'mine'),
      place('3', '🔫 Basement', `The shooter under your tower: floor B${(me.bsm && me.bsm.cur) || 1}, best B${(me.bsm && me.bsm.best) || 0}`, 'basement'),
      place('8', '🏃 Parkour', `Courses, time trials and the Endless Spire: ⭐ ${(me.pkr && me.pkr.stars) || 0} / 120 stars`, 'pkr'),
      place('4', '🐱 Purr Tycoon', 'Pet the cat, adopt units, catch Golden Laser Dots: a cosy clicker panel', 'purr', 'Open'),
      el('div', { class: 'card' }, el('div', { class: 't' }, '🗺️ Expeditions'), el('div', { class: 'small muted' }, expUI().label(me)), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => openModal('exped') }, me.exp && me.exp.ready ? '🎁 Claim' : 'Open'))));   /* 🧭 FUN-I */
    grid.prepend(el('div', { class: 'card' }, el('div', { class: 't' }, '🏠 Home ', el('kbd', {}, '1')), el('div', { class: 'small muted' }, 'Your tower'), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => { send({ t: 'travel', to: 'home' }); closeModal(); } }, 'Go'))),
      el('div', { class: 'card' }, el('div', { class: 't' }, `👑 ${G.districtName(0)} `, el('kbd', {}, '5')), el('div', { class: 'small muted' }, 'Great Works, the World Boss and everyone else'), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => { send({ t: 'travel', to: 0 }); closeModal(); } }, 'Travel'))));
    body.append(grid);
  } else if (K === 'works') {
    const Wk = S.works; if (!Wk) return;
    const mine = me.pledge;
    body.append(el('h2', {}, '🏛️ Great Works of the Capital'),
      el('div', { class: 'small muted' }, `The whole server builds these together (${G.WORK_STAGES} stages each) with floors: every tower floor anyone builds counts for all three Works, the Sky Spire first, the Railway and the Star Forge later. Every stage boosts everyone forever and pays every floor builder a crate key. Points (your profit share, mined blocks, Basement kills) raise your builder rank.`),
      el('div', { class: 'card', style: 'margin:8px 0' }, el('div', { class: 't' }, `🏗️ ${fmt(workFloors())} floors built on this server`),
        el('div', { class: 'small' }, `You: floor ${me.floors} now · ${fmt(G.floorsBuiltOf(me))} floors built in total (Ascensions keep it)`),
        Wk.floorTop && Wk.floorTop.length ? el('div', { class: 'small muted' }, 'Top builders: ' + Wk.floorTop.map((q) => `${q.n} (${fmt(q.v)})`).join(', ')) : ''),
      worksShareSlider(me));
    const eff = Wk.effects, RK = G.CONTRIB_RANKS, r = me.contribRank, nr = RK[r + 1];
    body.append(el('div', { class: 'small' }, `World buffs now: +${Math.round(eff.sell * 100)}% ore value · +${Math.round(eff.drill * 100)}% dropper speed · +${Math.round(eff.gild * 100)}% gilded-ore chance`),
      el('div', { class: 'small' }, 'Your builder rank: ', el('b', {}, r >= 0 ? RK[r].name : 'none yet'), ` · ${fmt(me.contrib)} points${nr ? ` · next: ${nr.name} at ${fmt(nr.pts)} (+1 ${G.CRATES[nr.key].name} key)` : ''}`));
    { const V = Wk.vote, fd = Wk.focus && WORK_DEF[Wk.focus];   /* T17: the Great Works vote */
      if (V) { const left = Math.max(0, Math.ceil((V.ends - Date.now()) / 60000)), can = G.floorsBuiltOf(me) > 0;
        body.append(el('div', { class: 'card', style: 'margin:8px 0;border-color:#a78bfa' }, el('div', { class: 't' }, `🗳️ Vote: which Work should the server focus on next? (${left} min left)`),
          el('div', { class: 'small muted' }, `The winner counts every floor x${G.WORK_VOTE.focus} until the next vote. ${can ? 'One vote each; you can change it until the vote ends.' : 'Build a tower floor to vote.'}`),
          el('div', { class: 'btnrow' }, ...G.WORKS.map((w) => el('button', { class: 'btn' + (me.workVote === w.id ? ' primary' : ''), disabled: !can, onclick: () => send({ t: 'workVote', work: w.id }) }, `${w.icon} ${w.name} · ${(V.n && V.n[w.id]) || 0}${me.workVote === w.id ? ' ✓' : ''}`))))); }
      else if (fd) body.append(el('div', { class: 'small', style: 'margin:6px 0' }, `🎯 Server focus (voted): ${fd.icon} ${fd.name}, every floor counts x${G.WORK_VOTE.focus} for it. A new vote opens when a stage finishes.`)); }
    const grid = el('div', { class: 'grid works' });
    for (const w of G.WORKS) {
      const d = Wk.works.find((x) => x.id === w.id), st = d.stage, done = st >= G.WORK_STAGES, f = workFrac(d), next = workNext(d), mineW = mine === w.id;
      grid.append(el('div', { class: 'card' + (mineW ? ' sel' : '') }, el('div', { class: 't', style: `color:${w.color}` }, `${w.icon} ${w.name}`),
        el('div', { class: 'small' }, `Stage ${st}/${G.WORK_STAGES} · now ${w.buffText(st)} for everyone`),
        el('div', { class: 'bar' }, el('div', { style: `width:${f * 100}%;background:${w.color}` })),
        el('div', { class: 'small muted' }, done ? '✅ Complete!' : `🏗️ ${fmt(d.fl ?? workFloors())} / ${fmt(next)} floors${Wk.focus === w.id ? ` (🎯 x${G.WORK_VOTE.focus})` : ''} → stage ${st + 1}: ${w.buffText(st + 1)}`),
        el('div', { class: 'small muted' }, `${d.builders} builder${d.builders === 1 ? '' : 's'} · you: ${fmt(me.myWorks[w.id] || 0)} pts${d.top.length ? ' · top: ' + d.top.slice(0, 3).map((q) => `${q.n} (${fmt(q.v)})`).join(', ') : ''}`),
        el('div', { class: 'btnrow' }, mineW ? el('span', { class: 'small up' }, '🏗️ Your points go here') : el('button', { class: 'btn primary', disabled: done, onclick: () => send({ t: 'pledge', work: w.id }) }, '🏗️ Give my points here'))));
    }
    const today = me.workToday || 0;
    body.append(grid, el('div', { class: 'small', style: 'margin-top:8px' }, `Today: ${fmt(today)} / ${fmt(G.WORK_DAILY_FULL)} full-value points${today >= G.WORK_DAILY_FULL ? ` · extra points count ${G.WORK_OVER_CAP * 100}% until tomorrow` : ''}`),
      el('div', { class: 'bar' }, el('div', { style: `width:${Math.min(100, (today / G.WORK_DAILY_FULL) * 100)}%;background:linear-gradient(90deg,#38bdf8,#a78bfa)` })),
      el('div', { class: 'small muted' }, `Richer ore and better docks give more points. Past the daily amount, points count ${G.WORK_OVER_CAP * 100}%.`));
  } else if (K === 'armory') {
    const b = me.bsm, sc = b.scrap;
    if (armoryTab === 'clear') armoryTab = 'guns';
    body.append(el('div', { class: 'lbtabs' }, ...[['guns', '🔫 Guns'], ['aug', '⚡ Augments & Turret'], ['vars', '🎨 Variants'], ['perks', '🧰 Perks'], ['floors', '🗺️ Floors & bosses'], ['best', '📖 Bestiary'], ['bty', '📜 Bounties'], ['top', '🏆 Top Delvers']].map(([k, label]) => el('button', { class: 'lbtab' + (armoryTab === k ? ' on' : ''), onclick: () => { armoryTab = k; renderModal(); } }, label))));
    body.append(el('h2', {}, '🔫 The Armory'), el('div', {}, '🔩 Scrap: ', el('b', {}, fmt(sc)), el('span', { class: 'small muted' }, ` · Combat level ${G.combatLevel(b.xp)} (+${Math.round((G.bsmDmgBonus(b) - 1) * 100)}% damage) · floor B${b.cur || 1} · best B${b.best} (tower sales +${Math.round((G.bsmTowerMult(me) - 1) * 100)}%) · 🔩 Scrap Crate keys: ${(me.keys && me.keys.bsm) || 0}`)));
    if (armoryTab === 'guns') {
      body.append(el('div', { class: 'notice' }, '⚡ Armory purchases are permanent. Spend Scrap at Pack-a-Punch beside the hatch to upgrade your equipped gun for this run.'));
      body.append(el('div', { class: 'notice' }, `🏅 Every gun counts its own kills: ${G.GUN_TIERS.map((T) => T.icon + ' ' + fmt(T.n)).join(' · ')}. Each tier gives that gun +10% damage and +10 more Damage levels to buy (Silver also +5% fire rate, Diamond +5% crit, Mythic its Mastery). 🎨 Variants unlock in their own tab.`));
      body.append(el('div', { class: 'grid' }, ...G.GUN_IDS.map((id) => { const Gn = G.GUNS[id], D = G.gunDef(id, b), own = b.guns[id] !== undefined, L = G.gunLv(b.guns[id]), kills = G.gunKills(b, id), t = D.tier, T = t ? G.GUN_TIERS[t - 1] : null, N = G.GUN_TIERS[t];
        const track = (k) => { const M = G.gunMod(id, k), lv = L[k], cap = G.gunCap(b, id, k), maxed = lv >= cap, cost = maxed ? 0 : G.modCost(id, k, lv), more = k === 'd' && t < G.GUN_TIERS.length;
          return el('div', { class: 'row', style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px' }, el('span', { class: 'small', title: M.desc }, `${M.icon} ${M.name} ${lv}/${cap}`),
            el('button', { class: 'btn primary', style: 'padding:3px 10px', disabled: maxed || sc < cost, title: maxed && more ? 'Reach the next kill tier with this gun for +10 Damage levels' : '', onclick: () => send({ t: 'bsmUpGun', id, mod: k }) }, maxed ? (more ? '🔒 next tier' : 'MAX') : `🔩 ${fmt(cost)}`)); };
        const vars = G.VARIANT_IDS.filter((v) => G.GUN_VARIANTS[v].base === id && b.vars && b.vars[v]);
        const stats = `${fmt(G.gunDmg(id, L) * D.dmgK)} dmg${D.pellets > 1 ? ' x' + D.pellets : ''}${D.rockets ? ` x${D.rockets + (id === 'swarm' ? Math.floor(L.c / 5) : 0)} rockets` : ''} · ${D.rateMax ? `${(G.gunRate(id, L, 0) * D.rateK).toFixed(0)}→${(G.gunRate(id, L, 1) * D.rateK).toFixed(0)}` : (G.gunRate(id, L) * D.rateK).toFixed(1)}/s · crit ${Math.round(Math.min(1, G.bsmCrit(L, id) + D.critAdd) * 100)}%${D.nade ? ` · blast ${(G.gunBlast(id, L) * D.blastK).toFixed(1)} m` : ` · range ${D.range} m`}${D.chain ? ` · ${D.chain.n + D.chainAdd + (id === 'plasma' ? Math.floor(L.c / 4) : 0)} jumps` : ''} · ~${fmt(G.gunDps(id, L, b))} DPS`;
        const tierRow = own ? [el('div', { class: 'small', style: `color:${T ? T.color : '#94a3b8'};font-weight:700` }, `${T ? T.icon + ' ' + T.name : '⬜ No tier yet'} · ${fmt(kills)} kills${N ? ` · ${N.icon} ${N.name} at ${fmt(N.n)}` : ` · 🌈 Mastery: ${G.GUN_MASTERY[id].desc}`}`),
          N ? el('div', { class: 'bar' }, el('div', { style: `width:${Math.min(100, ((kills - (T ? T.n : 0)) / (N.n - (T ? T.n : 0))) * 100)}%;background:${N.color}` })) : null] : [];
        const varRow = vars.length ? el('div', { class: 'btnrow', style: 'flex-wrap:wrap;gap:4px' }, el('button', { class: 'btn' + (!D.vid ? ' primary' : ''), style: 'padding:3px 8px', onclick: () => send({ t: 'bsmVar', id, v: null }) }, `${Gn.icon} Standard`),
          ...vars.map((v) => el('button', { class: 'btn' + (D.vid === v ? ' primary' : ''), style: 'padding:3px 8px', onclick: () => send({ t: 'bsmVar', id, v }) }, `${G.GUN_VARIANTS[v].icon} ${G.GUN_VARIANTS[v].name}`))) : null;
        return el('div', { class: 'card' + (b.gun === id ? ' done' : ''), style: D.vid ? `border-color:${D.color}` : '' }, el('div', { class: 't' }, `${D.icon} ${D.name}`), ...tierRow,
          el('div', { class: 'small muted' }, `${Gn.role ? Gn.role + ' · ' : ''}${stats}`), D.vdesc ? el('div', { class: 'small', style: `color:${D.color}` }, `🎨 ${D.vdesc}`) : null,
          el('div', { class: 'small muted' }, `⚖️ Fully maxed (Damage ${G.gunCap(b, id, 'd')}): ~${fmt(G.gunDps(id, { d: G.gunCap(b, id, 'd'), r: 20, c: 20 }, b))} DPS`),
          ...(own ? [track('d'), track('r'), track('c'), varRow, el('div', { class: 'btnrow' }, el('button', { class: 'btn', disabled: b.gun === id, onclick: () => send({ t: 'bsmGun', id }) }, b.gun === id ? '✅ Equipped' : 'Equip'))]
            : Gn.wonder ? (() => { const have = G.wonderParts(b), all = have.length >= G.WONDER_PARTS.length;
              return [el('div', { class: 'small', style: 'margin-top:4px' }, '🧩 Wonder parts (beat each boss once):'), ...G.WONDER_PARTS.map((w) => el('div', { class: 'small' + (have.includes(w) ? '' : ' muted') }, `${have.includes(w) ? '✅' : '⬜'} ${w.icon} ${w.name}: B${w.d} ${G.ENEMIES[G.bsmBoss(w.d)].name}`)),
                el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: !all || sc < Gn.unlock, onclick: () => send({ t: 'bsmBuyGun', id }) }, all ? `🛠️ Build 🔩 ${fmt(Gn.unlock)}` : `🔒 ${have.length}/${G.WONDER_PARTS.length} parts`))]; })()
            : [el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: b.best < Gn.depth || sc < Gn.unlock, onclick: () => send({ t: 'bsmBuyGun', id }) }, b.best < Gn.depth ? `🔒 Reach B${Gn.depth}` : `Unlock 🔩 ${fmt(Gn.unlock)}`))])); })));
    } else if (armoryTab === 'aug') {
      const AUG = window.BSM_AUG, a = (me && me.bsmAug) || (AUG ? AUG.newBsmAug() : { cores: 0, owned: [], equipped: [], strikeCharge: 0, turretTier: 0, turretOn: false });
      const curD = G.gunDef(b.gun, b), curL = G.gunLv(b.guns[b.gun]), curBaseDmg = curD ? G.gunDmg(b.gun, curL) * curD.dmgK * G.bsmDmgBonus(b) : 10;
      const tDps = AUG ? AUG.turretDps(a, curBaseDmg) : 0;
      body.append(el('div', { class: 'notice' }, `⚡ Tactical Cores: `, el('b', {}, String(a.cores || 0)), ` (dropped by Basement bosses on B10, B20, B30…) · Equipped Augments: `, el('b', {}, `${(a.equipped || []).length} / ${AUG ? AUG.MAX_EQUIPPED : 2}`), ` · 🛰️ Orbital Strike: `, el('b', {}, `${Math.round(a.strikeCharge || 0)}%`), ` (press X in Basement at 100%).`));
      if (AUG) {
        body.append(el('h3', { style: 'margin:10px 0 6px' }, '⚡ Gun Augments (equip up to 2)'),
          el('div', { class: 'grid' }, ...AUG.AUGMENT_LIST.map((def) => {
            const own = (a.owned || []).includes(def.id), eq = (a.equipped || []).includes(def.id);
            const full = !eq && (a.equipped || []).length >= AUG.MAX_EQUIPPED;
            return el('div', { class: 'card' + (eq ? ' done' : '') },
              el('div', { class: 't' }, `${def.icon} ${def.name}`),
              el('div', { class: 'small muted' }, def.desc),
              el('div', { class: 'btnrow' }, own
                ? el('button', { class: 'btn' + (eq ? '' : ' primary'), disabled: full, onclick: () => send({ t: 'bsmAugEquip', id: def.id }) }, eq ? '✅ Equipped (Unequip)' : full ? `Slots Full (${AUG.MAX_EQUIPPED}/${AUG.MAX_EQUIPPED})` : 'Equip')
                : el('button', { class: 'btn primary', disabled: (a.cores || 0) < def.cost, onclick: () => send({ t: 'bsmAugBuy', id: def.id }) }, `Unlock · ⚡ ${def.cost} Core${def.cost > 1 ? 's' : ''}`)));
          })));
        const curTier = AUG.turretTierInfo(a.turretTier), nextTier = a.turretTier < AUG.TURRET.maxTier ? AUG.TURRET.tiers[a.turretTier] : null;
        const canBuyTur = !!nextTier && sc >= nextTier.scrapCost && (a.cores || 0) >= nextTier.coreCost;
        body.append(el('h3', { style: 'margin:14px 0 6px' }, '🤖 Deployable Auto-Turret'),
          el('div', { class: 'card' + (a.turretOn ? ' done' : '') },
            el('div', { class: 't' }, curTier ? `${AUG.TURRET.icon} ${curTier.name} (Tier ${curTier.tier}/${AUG.TURRET.maxTier})` : `${AUG.TURRET.icon} Not Built Yet`),
            el('div', { class: 'small muted' }, curTier
              ? `Fire rate ${curTier.fireRate}/s · ${Math.round(curTier.dmgMult * 100)}% gun dmg · ${curTier.range} m range · Est. ${fmt(tDps)} DPS · Active shooting keeps +${Math.round(AUG.TURRET.activeBonusPct * 100)}% dmg while ON.`
              : `Auto-targets nearest Basement enemy with Line of Sight. Active aiming & shooting gets a +${Math.round(AUG.TURRET.activeBonusPct * 100)}% bonus while the turret is active!`),
            nextTier ? el('div', { class: 'small', style: 'margin-top:4px' }, `Next: ${nextTier.name} (${nextTier.fireRate}/s, ${Math.round(nextTier.dmgMult * 100)}% dmg, ${nextTier.range} m)`) : el('div', { class: 'small up', style: 'margin-top:4px' }, '✅ Max Tier reached!'),
            el('div', { class: 'btnrow' },
              nextTier ? el('button', { class: 'btn primary', disabled: !canBuyTur, onclick: () => send({ t: 'bsmTurretBuy' }) }, `${a.turretTier === 0 ? 'Build' : 'Upgrade'} · 🔩 ${fmt(nextTier.scrapCost)}${nextTier.coreCost ? ` + ⚡ ${nextTier.coreCost}` : ''}`) : null,
              a.turretTier > 0 ? el('button', { class: 'btn' + (a.turretOn ? ' primary' : ''), onclick: () => send({ t: 'bsmTurretToggle' }) }, a.turretOn ? '🟢 Turret: ON' : '⚪ Turret: OFF') : null)));
      }
    } else if (armoryTab === 'vars') {
      body.append(el('div', { class: 'notice' }, `🎨 Gun variants: reworked versions of your guns with a new trick and a new look. Two open up each time you beat the boss on ${G.VARIANT_FLOORS.map((d) => 'B' + d).join(', ')}. A variant keeps the gun's upgrades and kill tier; switch back and forth any time, here or on the gun's card.`));
      for (const f of G.VARIANT_FLOORS) { const open = b.best >= f, boss = G.ENEMIES[G.bsmBoss(f)];
        body.append(el('h3', { style: 'margin:12px 0 4px' }, `${open ? '🔓' : '🔒'} B${f} · ${boss.icon} ${boss.name}`), el('div', { class: 'grid' }, ...G.VARIANT_IDS.filter((v) => G.GUN_VARIANTS[v].floor === f).map((v) => {
          const V = G.GUN_VARIANTS[v], have = b.vars && b.vars[v], base = b.guns[V.base] !== undefined, cost = G.variantCost(v), on = b.gv && b.gv[V.base] === v;
          return el('div', { class: 'card' + (on ? ' done' : ''), style: `border-color:${V.color}${open ? '' : ';opacity:.6'}` }, el('div', { class: 't', style: `color:${V.color}` }, `${V.icon} ${V.name}`), el('div', { class: 'small muted' }, `Variant of the ${G.GUNS[V.base].icon} ${G.GUNS[V.base].name}`), el('div', { class: 'small' }, V.desc),
            el('div', { class: 'btnrow' }, have ? el('button', { class: 'btn' + (on ? '' : ' primary'), disabled: on, onclick: () => send({ t: 'bsmVar', id: V.base, v }) }, on ? '✅ Equipped' : 'Equip')
              : el('button', { class: 'btn primary', disabled: !open || !base || sc < cost, onclick: () => send({ t: 'bsmBuyVar', v }) }, !open ? `🔒 Beat B${f}` : !base ? `🔒 Unlock the ${G.GUNS[V.base].name}` : `Unlock 🔩 ${fmt(cost)}`))); })));
      }
    } else if (armoryTab === 'perks') {
      body.append(el('div', { class: 'grid' }, ...Object.entries(G.PERKS).map(([k, P]) => { const lv = b.perks[k] || 0, maxed = lv >= P.max, cst = maxed ? 0 : G.perkCost(k, lv);
        return el('div', { class: 'card' + (maxed ? ' done' : '') }, el('div', { class: 't' }, `${P.icon} ${P.name} ${lv}/${P.max}`), el('div', { class: 'small muted' }, P.desc), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: maxed || sc < cst, onclick: () => send({ t: 'bsmPerk', k }) }, maxed ? 'MAX' : `🔩 ${fmt(cst)}`))); })),
        el('div', { class: 'small muted', style: 'margin-top:6px' }, `❤️ Max HP now ${G.bsmMaxHp(b)} (perks + ${5 * (G.combatLevel(b.xp) - 1)} from your Combat level) · ${G.bsmJumps(b)} jumps · dodge-roll every ${(G.bsmDodgeCd(b) / 1000).toFixed(2)} s`));
    } else if (armoryTab === 'floors') {
      const top = G.bsmMaxFloor(b), picks = []; for (let d = 1; d <= top; d += 5) picks.push(d);   /* unlocked checkpoints: B1, B6, B11… */
      const cur = b.cur || 1; if (!picks.includes(cur)) picks.push(cur); picks.sort((x, y) => x - y);
      const go = (d) => { send({ t: 'bsmGoto', d }); if (!S.inBsm) send({ t: 'enterBsm' }); closeModal(); };
      body.append(el('div', { class: 'notice' }, `🗺️ Continue from your saved floor (B${cur}) or restart from any checkpoint you've unlocked. A new checkpoint opens every 5 floors; a new zone every 10.`),
        el('div', { class: 'grid' }, ...picks.map((d) => { const Z = G.bsmZone(d); return el('div', { class: 'card' + (d === cur ? ' done' : '') }, el('div', { class: 't' }, `${d === cur ? '💾' : '🚩'} B${d}${d === cur ? ' · saved' : ' · checkpoint'}`),
          el('div', { class: 'small muted' }, `${Z.icon} ${Z.name} · x${G.bsmScrapMult(d).toFixed(1)} Scrap per kill`),
          el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => go(d) }, S.inBsm && BSM.depth === d ? 'Restart' : 'Go'))); })));
      const bosses = []; for (let d = 10; d <= Math.max(100, Math.ceil((b.best + 1) / 10) * 10); d += 10) bosses.push(d);
      body.append(el('h3', { style: 'margin:14px 0 4px' }, '⚔️ Boss fights'), el('div', { class: 'small muted' }, 'Replay any boss you have beaten. Your saved floor stays where it is: the hatch takes you back to it afterwards. Each boss drops its 🔩 Scrap Crate key once a day.'),
        el('div', { class: 'grid' }, ...bosses.map((d) => { const E = G.ENEMIES[G.bsmBoss(d)], Z = G.bsmZone(d), won = d <= b.best, lp = G.bsmLoop(d);
          return el('div', { class: 'card', style: `border-color:${Z.trim}${won ? '' : ';opacity:.6'}` }, el('div', { class: 't' }, `${won ? E.icon : '❔'} ${won || d <= b.best + 10 ? E.name : 'Unknown boss'}`), el('div', { class: 'small muted' }, `B${d} · ${Z.icon} ${Z.name}${lp ? ` · round ${lp + 1} (tougher)` : ''}`),
            won || d <= b.best + 10 ? el('div', { class: 'small' }, E.boss.title) : null,
            el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: !won, onclick: () => go(d) }, won ? (S.inBsm && BSM.depth === d ? '🔁 Restart' : '🔁 Replay') : `🔒 Reach B${d}`))); })));
    } else if (armoryTab === 'top') {
      const L = (S.lb && !S.lb.lite && S.lb.delvers) || [], myName = S.me && S.me.name, mine = L.findIndex((r) => r.n === myName);
      body.append(el('div', { class: 'notice' }, `🏆 The deepest delvers in the world (deepest floor, then kills). Your best: B${b.best}${mine >= 0 ? ` · you're #${mine + 1}!` : ''}`),
        el('ol', { class: 'lblist', style: 'max-height:none' }, ...(L.length ? L.map((r, i) => el('li', { class: 'lbr' + (r.n === myName ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : '') },
          el('span', { class: 'lbpos' }, i < 3 ? ['🥇', '🥈', '🥉'][i] : String(i + 1)), el('span', { class: 'lblv', title: 'Combat level' }, String(r.cl || 1)),
          el('span', { class: 'lbname' }, el('span', { class: 'dot' + (r.on ? ' on' : '') }), r.tg ? el('span', { class: 'lbtag' }, `[${r.tg}]`) : null, el('b', { style: `color:${r.c}` }, r.n), el('span', { class: 'lbsub' }, `${fmt(r.k || 0)} kills · tower +${Math.round(((r.x || 1) - 1) * 100)}%`)),
          el('b', { class: 'lbval' }, `B${r.v}`))) : [el('li', { class: 'lbempty' }, 'Nobody yet. Clear a floor to get on the board!')])));
    } else if (armoryTab === 'best') {
      body.append(el('div', { class: 'notice' }, `📖 Every enemy type has kill milestones (${G.BEST_TIERS.map(fmt).join(' / ')}). Each tier: +5% damage against that type, +5% Scrap from it, and a one-time Scrap reward.`));
      G.BSM_ZONES.forEach((Z, zi) => { const list = Object.entries(G.ENEMIES).filter(([, E]) => E.z === zi), seenZ = b.best >= zi * 10;
        body.append(el('h3', { style: 'margin:12px 0 4px' }, `${Z.icon} ${Z.name} · B${zi * 10 + 1}-B${zi * 10 + 10}`), el('div', { class: 'grid' }, ...list.map(([k, E]) => { const n = b.kills[k] || 0, tier = G.bestTier(n), nxt = G.BEST_TIERS[tier], known = n > 0 || seenZ;
          return el('div', { class: 'card' + (tier >= G.BEST_TIERS.length ? ' done' : ''), style: known ? '' : 'opacity:.55' }, el('div', { class: 't' }, `${known ? E.icon : '❔'} ${known ? E.name : '???'}${E.boss ? ' 👑' : ''} · tier ${tier}/${G.BEST_TIERS.length}`),
            el('div', { class: 'small muted' }, n ? `${fmt(n)} defeated${nxt ? ` · next tier at ${fmt(nxt)} (+🔩 ${fmt(G.bestReward(tier + 1))})` : ' · complete!'}` : `Not met yet · ${E.spawnOnly ? 'splits off a bigger enemy' : E.boss ? `boss of B${E.from}` : `first seen on B${E.from}`}`),
            el('div', { class: 'bar' }, el('div', { style: `width:${nxt ? Math.min(100, (n / nxt) * 100) : 100}%` }))); }))); });
    } else {
      const L = (b.bty && b.bty.list) || [];
      body.append(el('div', { class: 'notice' }, `📜 Three new Bounties every day. Each pays 🔩 ${fmt(G.bountyReward(b.best) * 3)} Scrap (grows with your best floor); finish all three for a 💎 Rare key.`),
        el('div', { class: 'grid' }, ...L.map((q) => el('div', { class: 'card' + (q.done ? ' done' : '') }, el('div', { class: 't' }, (q.done ? '✅ ' : '📜 ') + G.bountyText(q)), el('div', { class: 'small muted' }, `${fmt(q.prog)} / ${fmt(q.n)}`), el('div', { class: 'bar' }, el('div', { style: `width:${Math.min(100, (q.prog / q.n) * 100)}%` }))))));
    }
    body.append(el('div', { class: 'btnrow', style: 'margin-top:10px' }, S.inBsm ? el('button', { class: 'btn danger', onclick: () => { closeModal(); send({ t: 'leaveBsm' }); } }, '🚪 Leave the Basement') : el('button', { class: 'btn primary', onclick: () => { closeModal(); send({ t: 'enterBsm' }); } }, '🔫 Go down to the Basement (3)')));
  } else if (K === 'pkr') {
    pkMode().renderModal(body, me);   /* 🏃 public/parkour.js */
  } else if (K === 'deepworks') {
    deepPanel(body, me.mine);
  } else if (K === 'enchants') {
    // 🛠️ Mine Workshop: enchants (core + procs + late), contracts, pickaxes & gear
    if (workshopTab === 'bots' || workshopTab === 'bombs') workshopTab = 'ctr';
    const M = me.mine, sh = M.shards || 0;
    body.append(el('div', { class: 'lbtabs' }, ...[['ench', '✨ Enchants'], ['tok', '🎟️ Tokens'], ['runes', '🔮 Infuser'], ['ctr', '📜 Contracts'], ['gear', '⛏️ Pickaxes & gear']].map(([k, label]) => el('button', { class: 'lbtab' + (workshopTab === k ? ' on' : ''), onclick: () => { workshopTab = k; renderModal(); } }, label))));
    body.append(el('h2', {}, '🛠️ Mine Workshop'), el('div', {}, '💠 Shards: ', el('b', {}, fmt(sh)), ` · 🎟️ ${fmt(M.tok || 0)} · ✳️ ${fmt(M.ixp || 0)}`, el('span', { class: 'small muted' }, ` · block value ×${fmt(G.mineSellMult(M.rank, M.prestige, G.skillLevel(M.xp || 0)))}`)));
    if (workshopTab === 'ench') {
      const card = (k, e) => { const emax = G.enchMax(me, k), l = M.ench[k] || 0, maxed = l >= emax, cost = maxed ? 0 : e.cost(l), chance = e.proc ? ` · now ${(e.proc * l * 100).toFixed(2)}% per block` : '';
        return el('div', { class: 'card' + (maxed ? ' done' : '') }, el('div', { class: 't' }, `${e.icon} ${e.name} ${l}/${emax}`), el('div', { class: 'small muted' }, e.desc + chance),
          el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: maxed || sh < cost || (e.prestige && (M.prestige || 0) < e.prestige), onclick: () => send({ t: 'enchant', key: k }) }, maxed ? 'MAX' : e.prestige && (M.prestige || 0) < e.prestige ? `🔒 Prestige ${e.prestige}` : `💠 ${fmt(cost)}`))); };
      const all = Object.entries(G.ENCHANTS);
      body.append(el('h3', {}, '⛏️ Core'), el('div', { class: 'grid' }, ...all.filter(([, e]) => !e.proc && e.name !== 'Frenzy').map(([k, e]) => card(k, e))),
        el('h3', {}, '⚡ Procs & combo'), el('div', { class: 'grid' }, ...all.filter(([, e]) => e.proc || e.name === 'Frenzy').map(([k, e]) => card(k, e))),
        el('div', { class: 'small muted', style: 'margin-top:6px' }, `🔥 Combo: mine blocks quickly (within ${G.COMBO.window(M.ench.frenzy).toFixed(2)} s of each other) for up to +${Math.round(G.COMBO.cap(M.ench.frenzy) * 100)}% block drops. More mine perks: Perks (K) → Mine.`));
    } else if (workshopTab === 'tok') {
      const P0 = window.PRISON, tok = M.tok || 0;
      body.append(el('div', { class: 'notice' }, `🎟️ Tokens drop from every block you mine (richer blocks drop more). 🎯 Momentum: a block glows yellow in your mine; mine THAT one to build a streak (more drops, faster swings, and +${P0.MANA_PER_HIT} 🔮 Mana each). Mine another block or wait too long and the streak resets. ☢️ Nuke: press N to spend ${P0.NUKE_COST} Mana and blow a big hole.`),
        el('div', {}, '🎟️ Tokens: ', el('b', {}, fmt(tok)), el('span', { class: 'small muted' }, ` · 🔮 Mana ${M.mana || 0}/${M.manaCap || 100} · best streak ${fmt((me.stats && me.stats.bestMomentum) || 0)}`)),
        el('div', { class: 'grid' }, ...Object.entries(P0.TOKEN_ENCH).map(([k, E]) => { const l = P0.tLv(M, k), maxed = l >= E.max, c = maxed ? 0 : E.cost(l);
          const now2 = k === 'momentum' ? `up to ×${(1 + P0.MOMENTUM.cap(l)).toFixed(2)} · ${P0.MOMENTUM.wait(l).toFixed(1)} s to hit the next one` : k === 'nuke' ? (l ? `radius ${P0.nukeRadius(M).toFixed(1)}` : 'locked') : k === 'well' ? `${M.manaCap || 100} max · +${P0.manaRegen(M).toFixed(1)}/s` : `+${l * 10}% Tokens`;
          return el('div', { class: 'card' + (maxed ? ' done' : '') }, el('div', { class: 't' }, `${E.icon} ${E.name} ${l}/${E.max}`), el('div', { class: 'small muted' }, E.desc), el('div', { class: 'small' }, now2),
            el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: maxed || tok < c, onclick: () => send({ t: 'tokenEnchant', key: k }) }, maxed ? 'MAX' : `🎟️ ${fmt(c)}`))); }),
          el('div', { class: 'card' }, el('div', { class: 't' }, `🛡️ Protection Charms ${M.charms || 0}/${P0.CHARM_MAX}`), el('div', { class: 'small muted' }, 'Turns a rune CRITICAL FAIL into a plain fail (used up).'),
            el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: (M.charms || 0) >= P0.CHARM_MAX || tok < P0.CHARM_COST, onclick: () => send({ t: 'charmBuy' }) }, `🎟️ ${P0.CHARM_COST}`)))));
    } else if (workshopTab === 'runes') {
      const P0 = window.PRISON, ixp = M.ixp || 0, ns = P0.sockets(M), rule = P0.RULES[me.runeRule] || P0.RULES.soft;
      body.append(el('div', { class: 'notice' }, `🔮 The Infuser turns ✳️ Infuser XP (you earn it alongside all your Mining XP; your level never drops) into Mystery Tomes. Each tome holds a random rune with rolled odds: ✅ success puts it in your pickaxe, 💨 fail just loses the rune, 💥 critical fail: ${rule.desc.replace('Critical fail: ', '')} (rule: ${rule.name}, voted by players). A 🛡️ Protection Charm saves you once.`),
        el('div', {}, '✳️ Infuser XP: ', el('b', {}, fmt(ixp)), el('span', { class: 'small muted' }, ` · 🛡️ ${M.charms || 0} charm${(M.charms || 0) === 1 ? '' : 's'} · sockets ${ns} (more at Prestige 1, 5 and 15)`)),
        ...pollCards(me).slice(0, 1));
      body.append(el('h3', {}, '⛏️ Your pickaxe'), el('div', { class: 'rune-sockets' }, ...Array.from({ length: ns }, (_, i) => { const r = (M.rs || [])[i]; return r ? el('div', { class: 'rune-sock' }, el('div', { class: 'small muted' }, `Socket ${i + 1}`), runeCard(r)) : el('div', { class: 'rune-sock empty' }, el('div', { class: 'small muted' }, `Socket ${i + 1}`), el('div', { class: 'rune-i' }, '◯'), el('div', { class: 'small muted' }, 'empty')); })));
      body.append(el('h3', {}, '📚 Mystery Tomes'), el('div', { class: 'grid' }, ...P0.TOMES.map((T) => el('div', { class: 'card' }, el('div', { class: 't' }, `${T.icon} ${T.name}`), el('div', { class: 'small muted' }, `a level ${P0.ROMAN[T.lo]}–${P0.ROMAN[T.hi]} rune · ${T.succ[0]}–${T.succ[1]}% success`),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: ixp < T.cost || (M.runes || []).length >= P0.RUNE_BAG, onclick: () => send({ t: 'tomeBuy', id: T.id }) }, `✳️ ${fmt(T.cost)}`))))));
      const bag = M.runes || [];
      body.append(el('h3', {}, `📜 Rune bag ${bag.length}/${P0.RUNE_BAG}`));
      if (!bag.length) body.append(el('div', { class: 'small muted' }, 'No runes yet: open a tome.'));
      else body.append(el('div', { class: 'grid' }, ...bag.map((r, i) => { const same = (M.rs || []).findIndex((x) => x && x.id === r.id);
        const ok = (sl) => (same < 0 || same === sl) && !((M.rs || [])[sl] && M.rs[sl].id === r.id && M.rs[sl].lv >= r.lv);
        return el('div', { class: 'card' }, runeCard(r), el('div', { class: 'btnrow', style: 'flex-wrap:wrap;gap:4px' }, ...Array.from({ length: ns }, (_, sl) => el('button', { class: 'btn' + (ok(sl) ? ' primary' : ''), style: 'padding:3px 8px', disabled: !ok(sl), title: (M.rs || [])[sl] ? `replaces ${P0.RUNES[M.rs[sl].id].name} ${P0.ROMAN[M.rs[sl].lv]}` : 'empty socket', onclick: () => send({ t: 'runeApply', i, slot: sl }) }, `⚒️ Socket ${sl + 1}`)),
          el('button', { class: 'btn', style: 'padding:3px 8px', title: 'Scrap for a little Infuser XP', onclick: () => send({ t: 'runeScrap', i }) }, '♻️'))); })));
    } else if (workshopTab === 'ctr') {
      const C = (M.ctr && M.ctr.list) || [];
      body.append(el('div', { class: 'notice' }, `📜 Three contracts are always open. Finish one for 💠 Shards (a slice of your next rank), Mining XP and sometimes a 🔶 token; every 5th pays a ⛏️ Miner's key. A new one replaces it right away. Done so far: ${(M.ctr && M.ctr.done) || 0}.`),
        C.length ? el('div', { class: 'grid' }, ...C.map((x) => { const def = G.MINE_CONTRACTS.find((d) => d.k === x.k), f = Math.min(1, x.prog / x.n);
          return el('div', { class: 'card' }, el('div', { class: 't' }, def ? def.text(x.n) : x.k), el('div', { class: 'bar' }, el('div', { style: `width:${f * 100}%;background:linear-gradient(90deg,#38bdf8,#4ade80)` })), el('div', { class: 'small muted' }, `${fmt(Math.min(x.prog, x.n))} / ${fmt(x.n)}`)); }))
          : el('div', { class: 'small muted' }, 'Enter your mine to get your first contracts.'),
        el('div', { class: 'small muted', style: 'margin-top:8px' }, `⚡ Ore Rush: every few minutes in your mine, ${G.RUSH.len(M)} s of x${G.RUSH.drops} drops and +${Math.round((G.RUSH.speed - 1) * 100)}% mining speed. The ⚡ Rush Hour enchant makes them longer and more frequent.`));
    } else {
      const np = G.PICKAXES[me.pick + 1], lvl = G.skillLevel(M.xp || 0), l = M.bpLvl || 0, cap = G.bpCap(M), bpc = l >= G.BACKPACK.max ? 0 : G.BACKPACK.cost(l);
      body.append(el('div', { class: 'grid' },
        el('div', { class: 'card' }, el('div', { class: 't' }, `⛏️ ${G.PICKAXES[me.pick].name}`), el('div', { class: 'small muted' }, np ? `Next: ${np.name} (Mining ${np.lvl}${np.pr ? ', Prestige ' + np.pr : ''}, x${np.speed} speed)` : 'The best pickaxe there is.'), np ? el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: lvl < np.lvl || (np.pr && (M.prestige || 0) < np.pr) || sh < G.pickCost(np), onclick: () => send({ t: 'buyPick' }) }, lvl < np.lvl ? `🔒 Mining ${np.lvl}` : np.pr && (M.prestige || 0) < np.pr ? `🔒 Prestige ${np.pr}` : `💠 ${fmt(G.pickCost(np))}`)) : null),
        el('div', { class: 'card' }, el('div', { class: 't' }, `🎒 Backpack ${cap}`), el('div', { class: 'small muted' }, l >= G.BACKPACK.max ? 'Maxed' : `+50% → ${fmt(G.bpCap({ ...M, bpLvl: l + 1 }))} · a 90%+ full bag sells for +25%`), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: l >= G.BACKPACK.max || sh < bpc, onclick: () => send({ t: 'backpack' }) }, l >= G.BACKPACK.max ? 'MAX' : `💠 ${fmt(bpc)}`))),
        (() => { const xl = M.size || 0, xmax = xl >= G.MINE.expandMax, xc = xmax ? 0 : G.mineExpandCost(xl, M.prestige), sz = G.mineSize(M); return el('div', { class: 'card' }, el('div', { class: 't' }, `⛏️ Mine Expansion ${sz}×${sz}`), el('div', { class: 'small muted' }, xmax ? 'Your mine is as big as it gets' : `+${G.MINE.expandStep} blocks wide and deep → ${sz + G.MINE.expandStep}×${sz + G.MINE.expandStep} (more blocks per reset)`), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: xmax || sh < xc, onclick: () => send({ t: 'mineExpand' }) }, xmax ? 'MAX' : `💠 ${fmt(xc)}`))); })()));
    }
  } else if (K === 'ranks') {
    renderRanks(body);
  } else if (K === 'exped') {
    expUI().renderModal(body, me);   /* 🧭 public/expeditions.js (FUN-I) */
  } else if (K === 'links') {
    linksUI().renderModal(body, me);   /* 🔗 public/links.js (FUN-B) */
  } else if (K === 'codex') {
    codexUI().renderModal(body, me, navTabs);   /* 📖 public/codex.js (F2) */
  } else if (K === 'medals') {
    body.append(navTabs('medals', [['tower', '🏙️ Tower'], ['medals', '🏅 Medals'], ['codex', '📖 Codex']])); renderMedals(body, me);
  } else if (K === 'runReport') {
    renderRunReport(body);
  } else if (K === 'style') {
    renderStyle(body, me);
  } else if (K === 'modules') {
    modulePanel(body,configTarget);
  } else if (K === 'tower') {
    const allM = S.chunks.get(G.ck(me.home[0], me.home[1]))?.machines || [], F = G.footOf(me.home), drill = clientDrillMult();
    const drops = allM.filter((m) => m.k === 'dropper');
    const byOre = {};
    for (const d of drops) {
      const o = G.oreOfFloor(G.absF(me.asc, d.f)), sl = G.slotAt(F, d.x, d.y), L = sl ? lineInfo(allM, F, d.f || 0, sl.slot) : null;
      const bl = L && L.belts.length ? Math.min(...L.belts.map(G.levelOf)) : 0, tp = G.lineThroughput(d, bl, drill);
      const cur = byOre[o] || (byOre[o] = { eff: 0, cap: 0, capped: false });
      cur.eff += tp.eff; cur.cap += tp.cap; if (tp.capped) cur.capped = true;
    }
    const asc = me.asc || 0, cap = G.maxFloorsFor(asc), set = G.ERA_SETS[Math.min(asc, G.ERA_SETS.length - 1)], inSet = G.floorsInSet(me), pct = Math.min(100, (inSet / cap) * 100);
    body.append(
      navTabs('tower', [['tower', '🏙️ Tower'], ['prestige', '🌟 Perks'], ['goals', '📜 Goals'], ['profile', '⭐ Profile']]),
      me.pad ? el('span') : el('div', { class: 'slot-tabs prog-subtabs' },
        ...[['tower', '🏙️ Overview'], ['medals', '🏅 Medals'], ['codex', '📖 Ore Codex']].map(([k, lbl]) => el('button', { class: 'lbtab' + (k === 'tower' ? ' on' : ''), onclick: () => { openModal(k); sfx('click'); } }, lbl))),
      el('div', { class: 'prog-kpis' },
        el('div', { class: 'kpi' }, el('span', { class: 'small muted' }, 'Floors'), el('b', {}, `${me.floors} / ${cap}`), el('span', { class: 'small muted' }, `${fmt(G.floorsBuiltOf(me))} all-time`)),
        me.pad ? el('div', { class: 'kpi' }, el('span', { class: 'small muted' }, 'Income'), el('b', {}, `$${fmt(me.income)}/s`), el('span', { class: 'small muted' }, 'all floors')) : el('div', { class: 'kpi' }, el('span', { class: 'small muted' }, 'Ascension'), el('b', {}, `${asc} · ${set.name}`), el('span', { class: 'small muted' }, `+${Math.round((G.ascSellMult(asc) - 1) * 100)}% value`)),
        me.pad ? el('div', { class: 'kpi' }, el('span', { class: 'small muted' }, 'Pad Prestige'), el('b', {}, `🌟 ${padsMode().state().prestige || 0}`), el('span', { class: 'small muted' }, '+50 floors each')) : el('div', { class: 'kpi' }, el('span', { class: 'small muted' }, 'Floor Medals'), el('b', {}, `🏅 ${me.medalN || 0}`), el('span', { class: 'small muted' }, `+${((me.medalN || 0) * G.MEDAL_BONUS * 100).toFixed(1)}% ore`)),
        el('div', { class: 'kpi' }, el('span', { class: 'small muted' }, 'Prestige Stars'), el('b', {}, `⭐ ${fmt(me.stars || 0)}`), el('span', { class: 'small muted' }, me.pad ? 'spend them on Perks' : `${drops.length} active lines`))),
      el('div', { class: 'btnrow', style: 'margin:8px 0' },
        me.pad ? el('span') : el('button', { class: 'btn small-btn', onclick: () => openModules(Math.min(me.floors - 1, S.f || 0)) }, '◆ Modules · ' + drops.filter((d) => d.mod).length + '/' + drops.length),
        el('button', { class: 'btn small-btn', onclick: () => { styleTab = 'tower'; openModal('style'); } }, '🏙️ Tower Cosmetics'),
        el('button', { class: 'btn small-btn', onclick: () => openModal('prestige') }, '🌟 Spend Stars')));
    const hero = el('div', { class: 'prog-banner' },
      el('div', { class: 'prog-banner-top' },
        el('div', {}, el('h3', { style: 'margin:0' }, me.pad ? '🏢 Your tower' : `🏢 Floor set ${asc + 1} of ${G.TOWER.MAX_ASC + 1}: ${set.name}${asc ? ' ' + '⭐'.repeat(Math.min(5, asc)) : ''}`),
          el('div', { class: 'small muted' }, me.pad ? 'Finish a floor to open the next one.' : `Floors 1–${cap}: ${inSet} / ${cap} built · ${G.ORE_STEP}x richer ore per floor`)),
        me.floors < cap && !me.pad ? el('button', { class: 'btn primary', disabled: me.cash < G.floorPrice(me, me.floors), onclick: () => send({ t: 'buildFloor', n: 1 }) }, `🏗️ Build Floor ${me.floors + 1}: $${fmt(G.floorPrice(me, me.floors))}`) : null),
      el('div', { class: 'bar' }, el('div', { style: `width:${pct}%;background:linear-gradient(90deg,${set.trim || '#38bdf8'},#a78bfa)` })));
    if (!me.pad) { const top = G.oreOfFloor(G.absF(asc, me.floors - 1)), nf = me.floors, nx = me.floors < cap ? G.oreOfFloor(G.absF(asc, me.floors)) : null;
      hero.append(el('div', { class: 'small' }, `💎 Top floor ore: ${G.ITEMS[top].name} ($${fmt(G.orePriceAt(asc, nf - 1))})${nx ? ` · next: ${G.ITEMS[nx].name} at floor ${nf + 1} ($${fmt(G.orePriceAt(asc, nf))})` : ''}`)); }
    body.append(hero, howFold('tower', me.pad ? [
      'Walk over a green pad to buy it. Every pad adds machines, speed or value to that floor.',
      'Pick a Focus and a way for each floor: Overdrive the floor you are building, Supply Chain the ones below it.',
      'After Floor 6 you can Prestige: your floors start over, but you earn more forever and can build 50 floors higher.'
    ] : [
      `Each floor holds up to ${G.LINES.PER_FLOOR} conveyor lines (Dropper → belts → Ore Upgraders → Export Dock) and drops ${G.ORE_STEP}× richer ore than the floor below.`,
      'Max out lines on a floor to earn Bronze → Diamond Floor Medals (+0.5% permanent ore value each).',
      'Reach the top of your floor set to Ascend for ⭐ Prestige Stars, unlocking permanent Perks and the next richer ore set.'
    ]), incomeCard());
    if (asc < G.TOWER.MAX_ASC && !me.pad) body.append(ascPayoutCard(me));   /* ⭐ F1 live payout */
    if (me.pad) body.append(el('div', { class: 'small' }, '🏭 Build floors by walking over the pads. Floor 50, 100, 150… each pay ⭐ Prestige Stars the first time you reach them.'));
    else if (me.floors >= cap && asc < G.TOWER.MAX_ASC) {
      const nx = G.ERA_SETS[asc + 1];
      const btn = el('button', { class: 'btn primary', onclick: () => { if (btn.dataset.arm) { send({ t: 'ascend' }); closeModal(); } else { btn.dataset.arm = '1'; btn.textContent = '⚠️ Click again: this resets your cash, vault and machines'; } } }, `⭐ Ascend to ${nx.name}`);
      body.append(el('div', { class: 'card', style: `margin-top:10px;border-color:${nx.trim}` }, el('div', { class: 't' }, `⭐ Floor set complete! Ascend to ${nx.name}`),
        el('div', { class: 'small' }, `Your tower starts again at floor 1 with the next set's richer ores, and the next run is ${G.maxFloorsFor(asc + 1)} floors tall. Cash and lines reset; perks, stars and the mine stay. You earn ⭐ ${ascPreview(me).total} Prestige Stars (${ascPreview(me).base} + ${ascPreview(me).bonus} run bonus), all ore sells for +${Math.round((G.ascSellMult(asc + 1) - 1) * 100)}% forever, the new floors drop ${nx.name} ores, and a free starter line waits on floor 1.`),
        el('div', { class: 'btnrow' }, btn)));
    } else if (me.floors >= cap) body.append(el('div', { class: 'small up' }, '🏙️ Maximum height reached! Your tower is complete.'));
    if (drops.length && !me.pad) {
      body.append(el('h3', {}, '⛏️ Active Ore Production'), el('div', { class: 'grid' }, ...Object.keys(byOre).map((o) => {
        const b = byOre[o], pct = b.cap > 0 ? Math.round((b.eff / b.cap) * 100) : 0;
        return el('div', { class: 'card' }, el('div', { class: 't' }, swatch(o), G.ITEMS[o].name),
          el('div', { class: 'small' }, `${b.eff.toFixed(2)} / ${b.cap.toFixed(0)} ore/s (${pct}% belt cap)${b.capped ? ' · ⚠ Capped' : ''}`),
          el('div', { class: 'small muted' }, `$${fmt(G.ITEMS[o].price)} base each`));
      })));
    } else if (!me.pad) {
      body.append(el('div', { class: 'small muted', style: 'margin-top:6px' }, 'No lines yet. Buy one at the 🛒 console on your floor.'));
    }
    if (!me.pad) { const run = medalRows(me), nx = run.filter((r) => r.next).sort((a, b) => b.tier - a.tier || b.pr.frac - a.pr.frac)[0];
      body.append(el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, `🏅 Floor Medals: ${me.medalN || 0} (+${((me.medalN || 0) * G.MEDAL_BONUS * 100).toFixed(1)}% ore value)`),
        el('div', { class: 'small muted' }, nx ? `Closest: floor ${nx.f + 1}, ${medalNeedText(nx)}` : 'Finish floors (buy every upgrade) to earn medals.'))); }
    { const rg = G.runGoals(me.asc), d = (me.run && me.run.a === (me.asc || 0) && me.run.d) || {}, lines = (me.counts && me.counts.dropper) || 0, open = rg.filter((g) => !d[g.id]);   /* 🏁 run milestones (T8) */
      const rows = (me.pad ? ['floors'] : ['floors', 'lines']).map((k) => open.find((x) => x.kind === k)).filter(Boolean).map((g) => el('div', { class: 'small' }, `${g.icon} ${g.text}: ${fmt(Math.min(g.n, G.runGoalVal(g, me.floors, lines)))} / ${fmt(g.n)} → ${G.CRATES[g.key].icon} ${G.CRATES[g.key].name} key${g.stars ? ` + ⭐ ${g.stars}` : ''}`));
      body.append(el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, `🏁 Run milestones: ${rg.length - open.length} / ${rg.length}`),
        el('div', { class: 'small muted' }, 'Each pays a crate key (and ⭐ every 50 floors) once per run. They start over when you Ascend.'),
        ...(rows.length ? rows : [el('div', { class: 'small up' }, 'Every milestone of this run is done!')]))); }
    body.append(upgradeOverview());
  } else if (K === 'elevator') {
    const tc = configTarget, n = tc ? tc.floors : 1;
    const isMyTower = !!(me && me.home && tc && tc.cx === me.home[0] && tc.cy === me.home[1]);
    const vipFloors = new Map();
    if (isMyTower && me.vip && Array.isArray(me.vip.q)) for (const v of me.vip.q) vipFloors.set(v.f, (vipFloors.get(v.f) || 0) + 1);
    const vipTot = Array.from(vipFloors.values()).reduce((a, b) => a + b, 0);
    body.append(el('h2', {}, `⇅ Elevator: ${tc && tc.owner ? tc.owner.name + "'s Tower" : 'Tower'}`),
      el('div', { class: 'small muted' }, `You're on floor ${S.f + 1}.${vipTot ? ` · 🎩 ${vipTot} VIP${vipTot > 1 ? 's' : ''} waiting in your tower` : ''}`));
    const go = (f) => { send({ t: 'elevator', f }); closeModal(); };
    body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', disabled: S.f === 0, onclick: () => go(0) }, '🚪 Ground'), el('button', { class: 'btn', disabled: S.f === n - 1, onclick: () => go(n - 1) }, `🔝 Top (${n})`),
      el('button', { class: 'btn', disabled: S.f <= 0, onclick: () => go(Math.max(0, S.f - 1)) }, '⬇️ Down one'), el('button', { class: 'btn', disabled: S.f >= n - 1, onclick: () => go(Math.min(n - 1, S.f + 1)) }, '⬆️ Up one')));
    for (let set = Math.floor((n - 1) / G.TOWER.SET); set >= 0; set--) {
      const es = G.ERA_SETS[Math.min((tc && tc.owner && tc.owner.asc) || 0, G.ERA_SETS.length - 1)], grid = el('div', { class: 'floorgrid' });
      for (let f = Math.min(n, (set + 1) * G.TOWER.SET) - 1; f >= set * G.TOWER.SET; f--) {
        const vc = vipFloors.get(f) || 0, lbl = f === 0 ? '🚪 1' : String(f + 1);
        grid.append(el('button', { class: 'btn' + (f === S.f ? ' primary' : '') + (vc ? ' has-vip' : ''), disabled: f === S.f, title: vc ? `Floor ${f + 1} · 🎩 ${vc} waiting VIP${vc > 1 ? 's' : ''}` : `Floor ${f + 1}`, onclick: () => go(f) },
          el('span', {}, lbl), vc ? el('span', { class: 'vip-tag' }, vc > 1 ? `🎩 VIP ×${vc}` : '🎩 VIP') : null));
      }
      body.append(el('h3', { style: `color:${es.trim || '#a5d8ff'}` }, `${es.name}: floors ${set * G.TOWER.SET + 1}–${Math.min(n, (set + 1) * G.TOWER.SET)}`), grid);
    }  } else if (K === 'goals') {
    const q = G.QUESTS[me.quest], dq = (me.daily && me.daily.quests) || [];
    S.goalKey = me.quest + ':' + dq.map((x) => x.done ? 1 : 0).join(''); store.set('ct3_goalSeen', String(me.quest)); $('goalDot').classList.add('hidden');
    body.append(navTabs('goals', [['tower', '🏙️ Tower'], ['prestige', '🌟 Perks'], ['goals', '📜 Goals'], ['profile', '⭐ Profile']]), el('h2', {}, '📜 Goals & Orders'),
      howFold('goals', [
        'Objectives guide your next milestone and complete automatically for cash + XP.',
        'Freight Contracts ask for specific tower ores within a timer — fulfill them for cash, keys, and streak bonuses.',
        'Daily Quests refresh at 00:00 UTC and Weekly Challenges reward big crate keys & Stars across all modes.'
      ]));
    if (q) {
      body.append(el('div', { class: 'goal-now' }, el('div', { class: 'gl' }, `Objective ${me.quest + 1} of ${G.QUESTS.length}`), el('div', { class: 'gt' }, q.text),
        el('div', { class: 'gr small' }, `Reward: $${fmt(Math.max(q.reward, (me.prod || 0) * 120))} + XP · completes by itself when you do it`)));
      const next = G.QUESTS.slice(me.quest + 1, me.quest + 3);
      if (next.length) body.append(el('div', { class: 'small muted' }, 'Up next'), el('ol', { class: 'goal-next small muted', start: me.quest + 2 }, ...next.map((x) => el('li', {}, x.text))));
    } else body.append(el('div', { class: 'goal-now' }, el('div', { class: 'gl' }, 'Objectives'), el('div', { class: 'gt' }, `✅ All ${G.QUESTS.length} objectives done. Keep climbing your tower!`)));
    body.append(discover().card(me));   /* 🧭 FUN-A Things to do */
    body.append(freightCard(me.freight), weeklyCard(), el('h3', {}, '📅 Daily quests'), dailyGrid(me), el('div', { class: 'small muted', style: 'margin-top:8px' }, 'New quests every day (UTC). Daily login streaks pay up to 7x.'));
  } else if (K === 'profile') {
    const pct = Math.min(100, (me.xp / me.xpNext) * 100);
    let gotAch = 0; for (const t of G.ACH_TRACKS) gotAch += Math.min(t.tiers.length, me.ach[t.id] || 0);
    const cosOwned = ((me.cos && me.cos.own) || []).length + ((me.tcos && me.tcos.own) || []).length;
    const cosTotal = G.COS_LIST.length;
    body.append(
      navTabs('profile', [['tower', '🏙️ Tower'], ['prestige', '🌟 Perks'], ['goals', '📜 Goals'], ['profile', '⭐ Profile']]),
      el('div', { class: 'prog-banner' },
        el('div', { class: 'prog-banner-top' },
          el('div', {}, el('h2', { style: 'margin:0' }, `⭐ ${store.get('ct3_user') || 'You'} · Level ${me.level}`),
            el('div', { class: 'small muted' }, `${fmt(me.xp)} / ${fmt(me.xpNext)} XP · level-ups pay cash, keys & cosmetics`)),
          el('div', { class: 'perk-cur' }, `🔥 ${me.streak || 0}d`, el('span', { class: 'small muted' }, ' streak'))),
        el('div', { class: 'bar' }, el('div', { style: `width:${pct}%;background:linear-gradient(90deg,#a78bfa,#f0abfc)` })),
        el('div', { class: 'prog-kpis compact' },
          el('div', { class: 'kpi' }, el('span', { class: 'small muted' }, 'Achievements'), el('b', {}, `${gotAch}/${G.ACH_TIERS}`)),
          el('div', { class: 'kpi' }, el('span', { class: 'small muted' }, 'Ach. Points'), el('b', {}, fmt(G.achPoints(me.ach)))),
          el('div', { class: 'kpi' }, el('span', { class: 'small muted' }, 'Cosmetics'), el('b', {}, `${cosOwned}/${cosTotal}`)),
          el('div', { class: 'kpi' }, el('span', { class: 'small muted' }, 'Milestones'), el('b', {}, `${G.msCount(me)}/${G.MILESTONES.length}`)))));
    if (profileTab === 'wardrobe') profileTab = 'ach';
    body.append(el('div', { class: 'slot-tabs prog-subtabs' },
      ...[['ach', '🏆 Achievements'], ['daily', '📅 Daily quests'], ['stats', '📊 Stats']].map(([k, label]) => el('button', { class: 'lbtab' + (profileTab === k ? ' on' : ''), onclick: () => { profileTab = k; renderModal(); sfx('click'); } }, label))));
    if (profileTab === 'daily') {
      body.append(dailyGrid(me), el('div', { class: 'small muted', style: 'margin-top:8px' }, 'New quests every day (UTC). Daily login streaks pay up to 7x.'));
    } else if (profileTab === 'ach') {
      const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'], st = me.achStat || {};
      const cats = ['All', ...new Set(G.ACH_TRACKS.map((t) => t.cat))];
      if (!cats.includes(achCat)) achCat = 'All';
      body.append(el('div', { class: 'rarity-chips', style: 'margin:8px 0' },
        ...cats.map((c) => el('button', { class: 'chipbtn' + (achCat === c ? ' on' : ''), onclick: () => { achCat = c; renderModal(); } }, c))));
      for (const cat of cats.filter((c) => c !== 'All' && (achCat === 'All' || achCat === c))) {
        body.append(el('h3', {}, cat));
        const grid = el('div', { class: 'grid ach' });
        for (const t of G.ACH_TRACKS.filter((x) => x.cat === cat)) {
          const n = Math.min(t.tiers.length, me.ach[t.id] || 0), done = n >= t.tiers.length, v = st[t.id] || 0, next = t.tiers[n], prev = n ? t.tiers[n - 1] : 0, r = G.achReward(n);
          const f = done ? 1 : Math.max(0, Math.min(1, (v - prev) / (next - prev)));
          const pips = el('div', { class: 'achpips' }); t.tiers.forEach((_, k) => pips.append(el('span', { class: k < n ? 'on' : '' })));
          grid.append(el('div', { class: 'card' + (done ? ' done' : '') },
            el('div', { class: 't' }, `${t.icon} ${t.name}${n ? ' ' + ROMAN[n - 1] : ''}`), pips,
            el('div', { class: 'small' }, done ? '✅ All tiers complete!' : t.desc(next)),
            done ? null : el('div', { class: 'bar' }, el('div', { style: `width:${f * 100}%` })),
            done ? null : el('div', { class: 'small muted' }, `${fmt(v)} / ${fmt(next)} · next: +${fmt(r.xp)} XP${r.key ? ` · ${G.CRATES[r.key].icon} ${G.CRATES[r.key].name} key` : ''}`)));
        }
        body.append(grid);
      }
    } else {
      renderStats(body, me);
    }
  } else if (K === 'boosts') {
    body.append(navTabs('boosts', crateTabs), el('h2', {}, '🚀 Boosts'), el('div', { class: 'small muted' }, 'Start a stored boost when you need it. Boosts on the same stat don\'t stack: the strongest one counts.'));
    const act = Object.entries(me.boosts || {});
    body.append(el('h3', {}, 'Running'), act.length ? el('div', { class: 'grid' }, ...act.map(([k, ms]) => el('div', { class: 'card', style: 'border-color:#22c55e' }, el('div', { class: 't' }, `${G.BOOSTS[k].icon} ${G.BOOSTS[k].name}`), el('div', { class: 'small' }, G.boostText(k)), el('div', { class: 'small up' }, `${Math.ceil(ms / 60000)} min left`))))
      : el('div', { class: 'small muted' }, 'Nothing running.'));
    const ZO = { tower: 0, mine: 1, bsm: 2 }, inv = Object.entries(me.boostInv || {}).filter(([k, n]) => n > 0 && G.BOOSTS[k.split(':')[0]]).sort(([a], [b]) => (ZO[G.BOOSTS[a.split(':')[0]].zone] - ZO[G.BOOSTS[b.split(':')[0]].zone]) || a.localeCompare(b, undefined, { numeric: true }));
    body.append(el('h3', {}, 'Stored'));
    if (!inv.length) body.append(el('div', { class: 'small muted' }, 'No stored boosts. Open crates (C) to find some.'));
    else body.append(el('div', { class: 'grid' }, ...inv.map(([key, n]) => {
      const [id, mins] = key.split(':'), def = G.BOOSTS[id]; if (!def) return '';
      const running = (me.boosts || {})[id] > 0;
      return el('div', { class: 'card' }, el('div', { class: 't' }, `${def.icon} ${def.name}`), el('div', { class: 'small' }, `${{ tower: '🏙️', mine: '⛏️', bsm: '🔫' }[def.zone] || ''} ${G.boostText(id)}`), el('div', { class: 'small muted' }, `${mins} minutes · you have ${n}`),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: running, onclick: () => send({ t: 'useBoost', key }) }, running ? 'Running…' : '▶ Start')));
    })));
  } else if (K === 'dust') {
    dustStudio(body,me);
  } else if (K === 'crates') {
    body.append(navTabs('crates',crateTabs), el('h2', {}, '🎁 Crates · ',el('span',{id:'dustCount'})),
      el('div',{class:'small muted'},'Each opening earns 1 Dust. After 30 misses of the same type, bonus odds rise. At 40, get a Legendary key alongside your prize. A legendary reward or bonus resets that streak.'));
    body.append(el('div', { class: 'reel' }, el('div', { class: 'reel-strip' }), el('div', { class: 'reel-mark' })), el('div', { style: 'text-align:center' }, el('button', { id: 'crateSkip', class: 'btn hidden', type: 'button' }, '⏭️ Skip reveal')), el('div', { id: 'crateWin', class: 't', style: 'text-align:center;min-height:22px;font-weight:800' }));
    const grid = el('div', { class: 'grid' });
    for (const [k, c] of Object.entries(G.CRATES)) {
      grid.append(el('div', { class: 'card', style: `border-color:${c.color}` }, el('div', { class: 't' }, `${c.icon} ${c.name}`), el('div', { class: 'small muted', id: 'keys_' + k }, `Keys: ${me.keys[k] || 0}`),
        el('div',{id:'pity_'+k,class:'crate-meter'},el('span'),el('div',{class:'bar'},el('div'))),
        el('div', { class: 'small muted' }, k === 'titan' ? 'From the World Boss: big cash, Boost Packs, Stars, Boss Cores, tokens, legendary keys' : k === 'builder' ? 'From Great Works: cash, tower boosts, Works points, sometimes a Star' : k === 'daily' ? 'From your daily quests: a bit of every mode, plus mode keys' : k === 'mythic' ? 'The rarest: epic+ cosmetics, 3 Stars / tokens / Boss Cores, MEGA jackpots' : k === 'bsm' ? 'Basement: Scrap, Combat XP, free gun & perk upgrades, Basement boosts' : k === 'mine' ? "Shards for your next rank, Mining XP, bombs, mine boosts, rare Mother Lode & Prison Token" : k === 'legendary' ? 'Epic, legendary & 🌈 mythic cosmetics, 3x-long boosts, Boost Packs, Jackpots' : k === 'rare' ? 'Rare & epic cosmetics, 2x-long boosts, cash bundles' : 'Cash, boosts, XP, Shards, keys, common cosmetics'),
        crateOdds(k,me),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', id: 'open_' + k, disabled: !(me.keys[k] > 0), onclick: () => { if (crateSpin) return; send({ t: 'openCrate', kind: k }); setTimeout(() => { const b = document.getElementById('open_' + k); if (b) b.textContent = `Open (${Math.max(0, (S.me.keys[k] || 0))} left)`; }, 300); } }, `Open (${me.keys[k] || 0})`))));
    }
    body.append(grid);
    updateCrateProgress(me);
    const total = Object.values(me.keys).reduce((a, n) => a + (n || 0), 0);
    body.append(el('div', { class: 'btnrow', style: 'justify-content:center;margin-top:10px' }, el('button', { class: 'btn primary', id: 'openAll', disabled: !total, onclick: () => { if (crateSpin) return; send({ t: 'openAllCrates' }); } }, total ? `🎁 Open all (${total} key${total > 1 ? 's' : ''})` : '🎁 Open all')));
  } else if (K === 'guild') {
    body.append(el('h2', {}, '🛡️ Guilds'));
    if (me.guild) {
      body.append(el('div', {}, `You're in `, el('b', {}, `[${me.guild.tag}] ${me.guild.name}`), me.guild.leader ? ' (leader)' : ''),
        el('div', { class: 'small muted' }, 'Type /g followed by a message to chat with your guild only. Your tag shows on your nameplate and in chat.'));
      const ol = el('ol'); for (const mbr of (guildData && guildData.members) || []) ol.append(el('li', {}, `${mbr.on ? '🟢' : '⚫'} ${mbr.n} · Lv ${mbr.lv} · $${fmt(mbr.net)}`));
      body.append(el('h3', {}, 'Members'), ol, el('div', { class: 'btnrow' }, el('button', { class: 'btn danger', onclick: () => send({ t: 'guildLeave' }) }, 'Leave guild')));
    } else {
      const n = el('input', { class: 'txt', placeholder: 'Guild name', maxlength: 20 }), tg = el('input', { class: 'txt', placeholder: 'TAG', maxlength: 4, style: 'width:80px' });
      n.value = guildForm.name; tg.value = guildForm.tag; n.oninput = () => (guildForm.name = n.value); tg.oninput = () => (guildForm.tag = tg.value);
      body.append(el('h3', {}, 'Found a guild'), el('div', { class: 'btnrow' }, n, tg, el('button', { class: 'btn primary', onclick: () => send({ t: 'guildCreate', name: n.value, tag: tg.value }) }, `Create ($${fmt(G.GUILD.cost)})`)));
    }
    body.append(el('h3', {}, 'Top guilds'));
    const tb = el('table', { class: 'mk' }); tb.append(el('tr', {}, ...['Guild', 'Members', 'Online', 'Total earned', ''].map((h) => el('th', {}, h))));
    for (const g of (guildData && guildData.list) || []) tb.append(el('tr', {}, el('td', {}, el('b', {}, `[${g.tag}] `), g.name), el('td', {}, `${g.members}/${G.GUILD.max}`), el('td', {}, String(g.online)), el('td', {}, '$' + fmt(g.net)),
      el('td', {}, me.guild ? '' : el('button', { class: 'btn', disabled: g.members >= G.GUILD.max, onclick: () => send({ t: 'guildJoin', id: g.id }) }, 'Join'))));
    if (!guildData || !guildData.list.length) tb.append(el('tr', {}, el('td', { colspan: 5, class: 'muted' }, 'No guilds yet. Found the first one!')));
    body.append(tb);
  } else if (K === 'reccode') {   /* 🔑 a recovery code, shown once (the server only keeps a scrambled copy) */
    const R = S.recCode || {}, code = R.code || '';
    const why = R.why === 'recovered' ? 'Your password was changed and every other device was logged out. Your old recovery code is used up: this is your new one.'
      : R.why === 'new' ? 'Your old recovery code no longer works: this one replaces it.'
      : 'Welcome! If you ever forget your password, this code lets you set a new one (login screen → "Forgot your password?").';
    const fileName = `crazy-tycoon-recovery-${S.me.name}.txt`;
    body.append(el('h2', {}, '🔑 Your recovery code'), el('p', {}, why), el('div', { class: 'rec-code' }, code),
      el('p', { class: 'small muted' }, '⚠️ Save it now (write it down, screenshot it, or save the file). It is shown only this once: the game keeps just a scrambled copy and nobody can look it up later. Don\'t share it: anyone with it can change your password.'),
      el('div', { class: 'btnrow' },
        el('button', { class: 'btn', onclick: () => { (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(() => toast('📋 Copied', 'good'), () => toast('Select the code and copy it by hand.', 'err')); } }, '📋 Copy'),
        el('button', { class: 'btn', onclick: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`Crazy Tycoon World recovery code\nUsername: ${S.me.name}\nCode: ${code}\n\nLogin screen -> "Forgot your password?" -> username + this code + a new password.\nUsing it makes a new code; this one then stops working.\n`], { type: 'text/plain' })); a.download = fileName; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } }, '💾 Save as file'),
        el('button', { class: 'btn primary', onclick: () => { S.recCode = null; closeModal(); } }, '✅ I saved it')));
  } else if (K === 'padLaunch') {
    const pr = S.me && S.me.padLaunchPrompt;
    if (!pr) { closeModal(); return; }
    if ((S.padLaunchStep || 1) === 1) {
      body.append(
        el('h2', { style: 'color:#fde047;margin-bottom:6px' }, '🏭 RESTART FOR THE BEST EXPERIENCE?'),
        el('p', {}, 'Crazy Tycoon World now builds every floor from themed 3D buy pads with a tower-wide Robot Team. Starting fresh lets you experience every floor from Floor 1 — or you can keep your tower and convert all progress into the new style.'),
        el('div', { class: 'notice', style: 'margin:10px 0' }, 'Choosing NO, KEEP MY TOWER converts your existing tower so your income never drops. You will only be asked once. Closing this window makes no change.'),
        el('div', { class: 'btnrow', style: 'gap:10px;margin-top:14px' },
          el('button', { class: 'btn danger', style: 'min-height:48px;font-weight:800', onclick: () => { S.padLaunchStep = 2; renderModal(); } }, 'YES, RESTART'),
          el('button', { class: 'btn primary', style: 'min-height:48px;font-weight:800', onclick: () => send({ t: 'padLaunchChoice', choice: 'keep' }) }, 'NO, KEEP MY TOWER'))
      );
    } else {
      const inp = el('input', { class: 'txt', placeholder: 'Type RESTART in caps', autocomplete: 'off', spellcheck: 'false', style: 'min-height:44px' });
      const typeBtn = el('button', { class: 'btn danger', disabled: true, style: 'min-height:44px', onclick: () => send({ t: 'padLaunchChoice', choice: 'restart', confirmText: inp.value.trim() }) }, 'Confirm Full Reset');
      inp.oninput = () => { typeBtn.disabled = inp.value.trim() !== 'RESTART'; };
      let holdTimer = null, holdStart = 0;
      const holdFill = el('span', { style: 'display:inline-block;margin-left:6px;opacity:.9' }, '');
      const holdBtn = el('button', { class: 'btn danger', style: 'min-height:48px;font-weight:800' }, 'Hold 3 s — FULL RESET', holdFill);
      const stopHold = () => { if (holdTimer) { clearInterval(holdTimer); holdTimer = null; } holdStart = 0; holdFill.textContent = ''; };
      const startHold = () => {
        stopHold(); holdStart = performance.now();
        holdTimer = setInterval(() => {
          const ms = performance.now() - holdStart;
          const rem = Math.max(0, (3000 - ms) / 1000);
          holdFill.textContent = `(${rem.toFixed(1)}s)`;
          if (ms >= 3000) { stopHold(); send({ t: 'padLaunchChoice', choice: 'restart', heldMs: Math.round(ms) }); }
        }, 100);
      };
      holdBtn.onpointerdown = startHold; holdBtn.onpointerup = stopHold; holdBtn.onpointerleave = stopHold; holdBtn.onpointercancel = stopHold;
      body.append(
        el('h2', { style: 'color:#f87171;margin-bottom:6px' }, '⚠️ FULL RESET — ERASE ALL GAME PROGRESS?'),
        el('p', { class: 'small' }, 'A server backup of your save is written automatically before erasing. Closing or disconnecting never counts as yes.'),
        el('div', { class: 'notice', style: 'margin:8px 0;border-color:rgba(248,113,113,.5)' },
          el('b', { style: 'color:#fca5a5' }, 'Will be ERASED:'),
          el('ul', { style: 'margin:6px 0 0 18px;padding:0;font-size:12px' }, ...(pr.erased || []).map((t) => el('li', {}, t)))),
        el('div', { class: 'notice', style: 'margin:8px 0;border-color:rgba(74,222,128,.45)' },
          el('b', { style: 'color:#86efac' }, 'Will be KEPT:'),
          el('ul', { style: 'margin:6px 0 0 18px;padding:0;font-size:12px' }, ...(pr.kept || []).map((t) => el('li', {}, t)))),
        el('div', { class: 'btnrow', style: 'gap:8px;margin-top:10px;flex-wrap:wrap' }, holdBtn, el('button', { class: 'btn', style: 'min-height:48px', onclick: () => { stopHold(); S.padLaunchStep = 1; renderModal(); } }, '← Back')),
        el('div', { class: 'btnrow', style: 'gap:8px;margin-top:10px;flex-wrap:wrap' }, inp, typeBtn)
      );
    }
  } else if (K === 'menu') {
    body.append(el('h2', {}, '⚙️ Menu'));
    // a labelled slider row that shows its value as you drag
    const slider = (label, min, max, step, val, fmtV, onInput) => {
      const v = el('span', { class: 'set-val' }, fmtV(val)), r = el('input', { type: 'range', min, max, step, class: 'set-range' }); r.value = val;
      r.oninput = () => { v.textContent = fmtV(+r.value); onInput(+r.value); };
      return el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, label), r, v);
    };
    const pct = (x) => `${Math.round(x * 100)}%`;
    const fpsCb = el('input', { type: 'checkbox' }); fpsCb.checked = SETTINGS.fps; fpsCb.onchange = () => { SETTINGS.fps = fpsCb.checked; saveSettings(); };
    const lifeCb = el('input', { type: 'checkbox' }); lifeCb.checked = SETTINGS.life !== false; lifeCb.onchange = () => { SETTINGS.life = lifeCb.checked; saveSettings(); };
    const cfxCb = el('input', { type: 'checkbox' }); cfxCb.checked = camMotion(); cfxCb.onchange = () => { SETTINGS.camfx = cfxCb.checked; saveSettings(); };
    const tpCb = el('input', { type: 'checkbox' }); tpCb.checked = !!SETTINGS.tpad; tpCb.onchange = () => { SETTINGS.tpad = tpCb.checked; SETTINGS.tpadAsked = true; saveSettings(); setAutoFire(false); S.mouse.ads = false; renderModal(); };
    const SEC_IC = { Graphics: 'graphics', Look: 'look', Display: 'display', Audio: 'audio', Keys: 'keys', Controls: 'controls' };   /* outline icons (Icon collection pack) replace the emoji */
    const section = (title, ...rows) => { const w = title.split(' ').slice(1).join(' '), ic = SEC_IC[w]; return el('div', { class: 'set-sec' }, el('div', { class: 'set-title' }, ...(ic ? [el('img', { class: 'set-ic', src: `ui/icons/o-${ic}.png`, alt: '', draggable: 'false' }), w] : [title])), ...rows); };
    /* ---------- 🖥️ graphics: a preset sets every option; changing one makes it Custom; Look is yours ---------- */
    const g = gfx(), L = LOOK(), mode = SETTINGS.quality, dpr = devicePixelRatio || 1;
    const px = (r) => `${Math.round(innerWidth * dpr * r)}×${Math.round(innerHeight * dpr * r)}`;
    const toCustom = (k, v) => { const c = { ...gfx() }; if (mode !== 'custom') { c.res = +effRes(c).toFixed(2); c.resCap = 4; SETTINGS.gfxBase = qualityLevel; } c[k] = v; SETTINGS.gfx = c; SETTINGS.quality = 'custom'; saveSettings(); applyQuality(qualityLevel); renderModal(); };
    const usePreset = (id) => { SETTINGS.quality = id; saveSettings(); perf.dyn = 1; perf.ups = 0; applyQuality(id === 'auto' ? AUTO_Q : id === 'custom' ? SETTINGS.gfxBase ?? qualityLevel : QUALITY_IDS[id]); renderModal(); };
    const row = (label, ctl, val, tip) => el('div', { class: 'set-row', title: tip || '' }, el('span', { class: 'set-lbl' }, label), ctl, val || el('span'));
    const sel = (label, k, opts, tip) => { const c = el('select', { class: 'txt set-select' }); for (const [v, l] of opts) { const o = el('option', { value: String(v) }, l); if (String(g[k]) === String(v)) o.selected = true; c.append(o); }
      c.onchange = () => toCustom(k, typeof opts[0][0] === 'number' ? +c.value : c.value); return row(label, c, null, tip); };
    const tog = (label, k, on, tip) => { const c = el('input', { type: 'checkbox' }); c.checked = !!g[k]; c.onchange = () => toCustom(k, c.checked ? 1 : 0); return row(label, el('label', { class: 'toggle' }, c, on || 'On'), null, tip); };
    const rng = (label, k, min, max, step, fmtV, tip, v0 = g[k], set = (v) => toCustom(k, v)) => { const v = el('span', { class: 'set-val' }, fmtV(v0)), r = el('input', { type: 'range', min, max, step, class: 'set-range' }); r.value = v0;
      r.oninput = () => { v.textContent = fmtV(+r.value); }; r.onchange = () => set(+r.value); return row(label, r, v, tip); };
    const pctF = (x) => Math.round(x * 100) + '%';
    const presets = [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra'], ['extreme', 'Extreme'], ['max', '🔥 Max'], ...(SETTINGS.gfx ? [['custom', '✏️ Custom']] : [])];
    const status = mode === 'auto' ? `Auto: running the ${QUALITY_NAMES[qualityLevel]} preset. It lowers the resolution, then the preset, while the game is slow.`
      : mode === 'custom' ? 'Custom: your own mix of the options below. Pick a preset to start again from it.'
      : mode === 'max' ? '🔥 Max: everything turned up past Extreme. Needs a strong graphics card.' : `${QUALITY_NAMES[qualityLevel]} preset.`;
    const gfxSec = section('🖥️ Graphics',
      el('button', { id: 'gfxStudio', class: 'btn', onclick: graphics.open }, 'Graphics studio · Preview & benchmark'),
      el('div', { class: 'gfx-presets' }, ...presets.map(([id, l]) => el('button', { class: 'gfx-pre' + (mode === id ? ' on' : ''), onclick: () => usePreset(id) }, l))),
      el('div', { class: 'gfx-status' }, status, el('br'), el('span', { class: 'muted' }, 'Changing any option below switches to Custom.')),
      el('div', { class: 'gfx-live' + (GPU_WEAK ? ' warn' : '') }, `${Math.round(perf.fps)} FPS · rendering ${px(renderer.getPixelRatio() / dpr)} · ${GPU_NAME}`, GPU_WEAK ? el('div', { class: 'small' }, TOUCH ? '⚠️ Low-power mobile GPU detected. Lower Quality or Resolution below for smoother FPS, and close background tabs.' : '⚠️ That isn’t a gaming graphics card. Windows Settings → Display → Graphics → your browser → High performance, and turn on hardware acceleration in the browser.') : null),
      el('div', { class: 'set-sub' }, 'Resolution'),
      rng('Render resolution', 'res', 0.5, 3, 0.05, (x) => `${pctF(x)} · ${px(x)}`, 'How many pixels are drawn, compared with your screen. Over 100% is supersampling (sharper, much heavier).', effRes(g)),
      tog('Dynamic resolution', 'dyn', 'Lower it while slow', 'Drops the resolution (down to 60%) while the game runs slow, and brings it back when it is smooth.'),
      el('div', { class: 'set-sub' }, 'Distance'),
      rng('View distance', 'view', 0.5, 5, 0.05, (x) => `${pctF(x)} · ${Math.round(Math.min(380 * x, 1250))} m`, 'How far the world is drawn (100% = High). Over 120%, a lighter far landscape fills in past the chunks the server sends (~512 m) out to the fog. Up to 500% (~1.25 km): heavy.'),
      rng('Prop distance', 'props', 0.5, 3, 0.05, (x) => `${pctF(x)} · ${Math.round(45 * x)} m`, 'How far small props (cars, crates, plants) are drawn.'),
      el('div', { class: 'set-sub' }, 'Shadows'),
      sel('Shadow quality', 'shadow', [[0, 'Off'], [1024, 'Low (1K)'], [2048, 'Medium (2K)'], [4096, 'High (4K)'], [8192, 'Very high (8K, heavy)'], [16384, 'Extreme (16K, very heavy)']], 'Sharpness of shadows (the shadow map size).'),
      rng('Shadow distance', 'shdist', 20, 300, 5, (x) => x + ' m', 'How far around you things cast shadows. Longer = blurrier unless the quality goes up too.'),
      tog('Soft shadow edges', 'soft'),
      sel('Shadow updates', 'shHz', [[20, '20 a second'], [30, '30 a second'], [60, '60 a second (smoothest)']], 'How often moving things’ shadows are redrawn.'),
      el('div', { class: 'set-sub' }, 'Effects'),
      sel('Anti-aliasing', 'msaa', [[0, 'Off'], [2, '2× MSAA'], [4, '4× MSAA'], [8, '8× MSAA (heavy)']], 'Smooths jagged edges.'),
      sel('Ambient occlusion', 'ao', [['off', 'Off (baked shading only)'], ['low', 'Low'], ['high', 'High (heavy)'], ['ultra', 'Ultra (very heavy)']], 'Real-time contact shadows in corners and under things, on top of the baked shading.'),
      tog('Full-res ambient occlusion', 'aoFull', 'On', 'Sharper ambient occlusion at a big cost (only matters when it is on).'),
      rng('Surface detail', 'detail', 0, 2, 0.05, pctF, 'Strength of the high-res surface textures (stone, bricks, wood grain, metal).'),
      rng('Surface relief (POM)', 'pom', 0, 2.5, 0.05, (x) => (x <= 0.01 ? 'Off (Flat)' : x >= 2.0 ? `${pctF(x)} · Extreme` : pctF(x)), 'Parallax Occlusion Mapping & deep bumpy normal relief on all blocks, floors, roads and walls (like modded Minecraft PBR shaders).', g.pom ?? 1.6),
      rng('Sharpening', 'sharp', 0, 1.2, 0.05, pctF, 'Crisper image after anti-aliasing.'),
      rng('Bloom glow', 'bloom', 0, 1.5, 0.05, (x) => (x <= 0 ? 'Off' : pctF(x / 0.42)), 'Glow around bright lights.'),
      tog('Clouds', 'clouds'));
    const setLook = (k, v) => { L[k] = v; saveSettings(); applyQuality(qualityLevel); };
    const lookSec = section('🎨 Look',
      el('div', { class: 'small muted', style: 'margin:-2px 0 6px' }, 'Yours to set: presets never change these.'),
      rng('Brightness', 'exposure', 0.6, 1.6, 0.01, pctF, null, L.exposure || 1, (v) => setLook('exposure', v)),
      (() => { const c = el('select', { class: 'txt set-select' }); for (const [v, l] of [['', 'Normal'], ['vivid', 'Vivid'], ['soft', 'Soft'], ['off', 'Plain (no grading)']]) { const o = el('option', { value: v }, l); if ((L.grade || '') === v) o.selected = true; c.append(o); } c.onchange = () => setLook('grade', c.value || undefined); return row('Colour', c); })(),
      rng('Field of view', 'fov', -10, 30, 1, (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v) + '°', null, L.fov || 0, (v) => setLook('fov', v)),
      row('', el('button', { class: 'btn', onclick: () => { SETTINGS.look = {}; saveSettings(); applyQuality(qualityLevel); renderModal(); } }, '↺ Default look')));
    const displaySec = section('📊 Display',
      row('FPS counter', el('label', { class: 'toggle' }, fpsCb, 'Show')),
      row('Camera motion', el('label', { class: 'toggle' }, cfxCb, 'Head bob, sprint view, lean')),
      row('Ambient life', el('label', { class: 'toggle' }, lifeCb, 'Townsfolk, birds, critters, motes')),
      (() => { const c = el('select', { class: 'txt set-select' }); for (const [v, l] of [['0', 'Off (as fast as the screen)'], ['240', '240 FPS'], ['165', '165 FPS'], ['144', '144 FPS'], ['120', '120 FPS'], ['60', '60 FPS'], ['30', '30 FPS (saves battery)']]) { const o = el('option', { value: v }, l); if (String(SETTINGS.fpsCap || 0) === v) o.selected = true; c.append(o); }
        c.onchange = () => { SETTINGS.fpsCap = +c.value; saveSettings(); perf.lowFor = perf.dynLow = 0; }; return row('FPS limit', c); })());
    body.append(el('div', { class: 'set-grid' }, gfxSec, el('div', {}, lookSec, displaySec),
      section('🔊 Audio',
        slider('Sound effects', 0, 1, 0.05, SETTINGS.volume, pct, (x) => { SETTINGS.volume = x; saveSettings(); sfx('click'); }),
        slider('Music', 0, 1, 0.05, SETTINGS.music, pct, (x) => { SETTINGS.music = x; saveSettings(); }),
        slider('Ambience', 0, 1, 0.05, SETTINGS.amb, pct, (x) => { SETTINGS.amb = x; saveSettings(); })),
      section('⌨️ Keys', keysGrid()),
      section('🖱️ Controls',
        slider('Camera sensitivity', 0.3, 4, 0.1, SETTINGS.sens, (x) => `${x.toFixed(1)}×`, (x) => { SETTINGS.sens = x; saveSettings(); }),
        TOUCH ? slider('📱 Touch button size', 0.7, 1.4, 0.05, SETTINGS.tcSize || 1, (x) => `${Math.round(x * 100)}%`, (x) => { SETTINGS.tcSize = x; saveSettings(); if (window.__tcSize) window.__tcSize(); }) : '',
        TOUCH ? el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, '📳 Vibrate on button press'), el('label', { class: 'toggle' }, el('input', { type: 'checkbox', checked: SETTINGS.buzz !== false, onchange: (e) => { SETTINGS.buzz = e.target.checked; saveSettings(); } }), 'On'), el('span')) : '',
        el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, '🖐️ Trackpad mode'), el('label', { class: 'toggle' }, tpCb, 'On'), el('span')),
        el('div', { class: 'small muted', style: 'margin-top:4px;line-height:1.45' }, SETTINGS.tpad
          ? 'On: in the Basement and the mine a click starts / stops shooting and mining (no holding), a two-finger click toggles aiming, two-finger scroll looks around (and pans the map), pinch zooms the map. Q / E also turn (in the Basement they switch guns).'
          : 'For laptops: no holding the button down. A click starts / stops shooting and mining, a two-finger click toggles aiming, two-finger scroll looks around. Without it you can still press T for auto-fire and Q / E to turn (Basement: switch guns).'))));
    body.append(el('div', { class: 'set-actions' },
      ...[['feedback', 'feedback', 'Send feedback', ' primary'], ['news', 'news', "What's new", ''], ['help', 'help', 'How to play', ''], ['base', 'account', 'Account, land & logout', '']].map(([m, ic, l, c]) =>   /* tile icons: Tycoon UI Icons pack */
        el('button', { class: 'btn ic-btn' + c, onclick: () => openModal(m) }, el('img', { class: 'tile-ic', src: `ui/icons/t-${ic}.png`, alt: '', draggable: 'false' }), l)), el('button', { class: 'btn ic-btn', onclick: () => openModal('calendar') }, '📅 Event calendar'), el('button', { class: 'btn ic-btn', onclick: () => openModal('codex') }, '📖 Ore Codex')));
  } else if (K === 'raid') {
    const R = me.raid || {}, RD = window.RAID, nD = RD.DOORS[R.door + 1], nG = RD.GUNS[R.gun + 1], now = Date.now() + (RAIDV.off || 0), inc = (x) => (me.prod > 0 ? ` (${Math.round(x / me.prod)} s of your income)` : '');
    if (performance.now() - (S.raidAsk || -1e9) > 4000) { S.raidAsk = performance.now(); send({ t: 'raidTargets' }); }
    body.append(el('h2', {}, '⚔️ Raids & base defence'), el('div', { class: 'small muted' }, `While you play, a 💰 crate lands in your Vault Bay (the gold podium by your front door on Floor 1) every ${RD.CRATE_EVERY / 60} min. Walk over it to bank the cash. Other players can grab one crate and run; you can do the same to them. Banked cash is never at risk, and leftover crates are banked when you log off.`));
    if (!R.ok) body.append(el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, `🔒 Raids open at ${R.need || 'level ' + RD.RAID_LV}`), el('div', { class: 'small muted' }, 'Until then nobody can steal from you either. Crates still land for you to bank.')));
    /* your tower */
    const left = (t) => `${Math.max(1, Math.ceil((t - now) / 60000))} min`;
    body.append(el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, `🏦 Your Vault Bay: ${R.crates || 0} / ${RD.CRATE_MAX} crates ($${fmt(R.crateV || 0)})`),
      el('div', { class: 'small muted' }, `${R.crates >= RD.CRATE_MAX ? 'Full! Bank them before the next one is wasted.' : `Next crate in ${Math.ceil((R.nextCrate || 0) / 1000)} s: $${fmt(R.nextV || 0)}${inc(R.nextV || 0)}.`}${R.shieldUntil > now ? ` 🛡️ Protected from raids for ${left(R.shieldUntil)}.` : ''}`),
      el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => { send({ t: 'travel', to: 'home' }); closeModal(); } }, '🏠 Go to Floor 1'),
        R.bounty ? el('button', { class: 'btn primary', disabled: R.bounty.until > now, title: 'Or zap the thief to take it back now', onclick: () => send({ t: 'raidClaimBounty' }) }, R.bounty.until > now ? `🎯 $${fmt(R.bounty.amt)} on ${R.bounty.name}: zap them, or ${left(R.bounty.until)}` : `🎯 Claim $${fmt(R.bounty.amt)}`) : '')));
    /* targets */
    if (R.ok) { const T = S.raidTargets || [], box = el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, `🎯 Raid someone: up to $${fmt(R.loot || 0)} a crate${R.heistMult > 1 ? ` (🔥 streak ×${R.heistMult})` : ''}`),
        el('div', { class: 'small muted' }, `Loot is capped at ${RD.PAYOUT_CAP_SECS} s of YOUR income, so a big tower is not a jackpot. Break the laser door, touch the Vault Bay, get out and survive ${RD.ESCAPE_MS / 1000} s. The same tower once every ${RD.PAIR_CD_MS / 3600000} h. Each escape in a row pays more (up to ×2) until you get zapped.`));
      if (!T.length) box.append(el('div', { class: 'small', style: 'margin-top:6px' }, 'Nobody else is online right now. Try a solo raid below.'));
      for (const o of T) box.append(el('div', { style: 'display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:7px' }, el('div', { style: 'min-width:0' }, el('b', {}, o.name), el('div', { class: 'small muted' }, o.why || `Floor ${fmt(o.floors)} · ${o.crates} crate${o.crates > 1 ? 's' : ''} · ${o.door ? '🚪 ' + RD.DOORS[o.door].n + (R.gun ? '' : ' (you need a Blaster)') : 'no door'}`)),
        o.why ? '' : el('button', { class: 'btn primary', disabled: !!o.door && !R.gun, onclick: () => { send({ t: 'raidGo', id: o.id }); closeModal(); } }, `Raid · $${fmt(o.loot)}`)));
      body.append(box); }
    if (R.ok && R.solo) { const Q = R.solo, box = el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, '🤖 Solo raids: computer-run vaults'), el('div', { class: 'small muted' }, `No other player needed. Shoot the shield, grab the crate and leave the ring within ${RD.SOLO_MS / 1000} s. Step out of the red circles: ${RD.soloLives(R.door)} hits and you are out (Laser Door II and IV give one more). A win pays a bit less than robbing a player. ${Q.left > 0 ? `Next one in ${Q.left > 90000 ? Math.ceil(Q.left / 60000) + ' min' : Math.ceil(Q.left / 1000) + ' s'}.` : `One win every ${RD.SOLO_CD_MS / 60000} min.`}`));
      RD.SOLO.forEach((T, i) => { const why = me.level < T.lv ? `level ${T.lv}` : R.gun < T.gun ? RD.GUNS[T.gun].n : '';
        box.append(el('div', { style: 'display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:7px' }, el('div', { style: 'min-width:0' }, el('b', {}, `${T.icon} ${T.n}`), el('div', { class: 'small muted' }, `${T.guards} guard${T.guards > 1 ? 's' : ''} · pays ${T.secs} s of your income${Q.best > i ? ' · ✅ beaten' : ''}`)),
          el('button', { class: 'btn' + (why ? '' : ' primary'), disabled: !!why || Q.left > 0 || Q.on, onclick: () => { send({ t: 'soloStart', tier: i }); closeModal(); } }, why ? `🔒 ${why}` : `$${fmt(Q.loot[i])}`))); });
      body.append(box); }
    const buyCard = (icon, title, cur, next, cost, what, desc) => el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, `${icon} ${title}: ${cur}`), el('div', { class: 'small muted' }, desc),
      next ? el('button', { class: 'btn primary', style: 'margin-top:8px', disabled: !R.ok || me.cash < cost, onclick: () => send({ t: 'raidBuy', what }) }, `Buy ${next} · $${fmt(cost)}`) : el('div', { class: 'small', style: 'margin-top:6px' }, '✅ Maxed out'));
    const pct = Math.round(RD.DOOR_CRATE * 100);
    body.append(
      buyCard('🚪', 'Laser Door', R.door ? `${RD.DOORS[R.door].n} (${Math.round(R.doorHp)} / ${R.doorMax} hp, crates +${pct * R.door}%)` : 'none', nD && nD.n + ` (${nD.hp} hp)`, R.doorCost, 'door', `Every level makes your own crates ${pct}% bigger. It also keeps everyone but you and your guild out: raiders have to shoot it down, which warns you. It comes back ${RD.DOOR_DOWN_MS / 1000} s after it breaks.`),
      buyCard('⚡', 'Blaster', R.gun ? `${RD.GUNS[R.gun].n} (${RD.GUNS[R.gun].dmg} damage)` : 'none', nG && nG.n + ` (${nG.dmg} damage)`, R.gunCost, 'gun', `${TOUCH ? '⚡' : 'Q'} zaps laser doors, raiders in your tower and thieves on the run, within ${RD.ZAP_RANGE} tiles. ${RD.KO_HITS} hits knock a raider out: your crate comes back and you earn $${fmt(R.defend || 0)} (once per raider every ${RD.PAIR_CD_MS / 3600000} h).`),
      el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, '📦 Supply Drops'), el('div', { class: 'small muted' }, `Every 4 to 7 minutes one falls into the Capital (orange on the map). First one there gets ${RD.DROP_SECS} s of their income or more, sometimes a key.`)),
      el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, R.peaceful ? '🕊️ Peaceful Mode is on' : '🕊️ Peaceful Mode'), el('div', { class: 'small muted' }, 'Nobody can raid you and you cannot raid. Can be switched once every 24 hours.'),
        el('button', { class: 'btn', style: 'margin-top:8px', disabled: R.peaceCdUntil > now, onclick: () => send({ t: 'raidTogglePeace' }) }, R.peaceCdUntil > now ? `Switch again in ${Math.ceil((R.peaceCdUntil - now) / 3600000)} h` : R.peaceful ? 'Turn raids back on' : 'Turn on')),
      el('div', { class: 'small muted', style: 'margin-top:10px' }, `Your raids: ${R.steals || 0} crates stolen ($${fmt(R.stolen || 0)}) · lost $${fmt(R.lost || 0)} · ${R.kos || 0} raiders knocked out · ${R.drops || 0} supply drops`));
  } else if (K === 'news') {
    store.set('ct3_news', G.CHANGELOG[0].id);
    body.append(el('h2', {}, "📰 What's new"), el('div', { class: 'small muted' }, 'The latest updates, newest first. Ideas or bugs? The 💌 Feedback button sends them straight to us.'), ...pollCards(me));
    for (const e of G.CHANGELOG) body.append(el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, `${e.title}`, el('span', { class: 'small muted', style: 'margin-left:8px' }, e.date)), el('ul', { class: 'news-list' }, ...e.items.map((x) => el('li', {}, x)))));
  } else if (K === 'feedback') {
    body.append(el('h2', {}, '💌 Send feedback'), el('div', { class: 'small muted' }, 'Found a bug, have an idea, or think something is too slow or too fast? Tell us! Every message is read.'));
    const played = (S.me.stats && S.me.stats.playtime) || 0, need = G.FEEDBACK_MIN_PLAY || 0;
    if (played < need) {   /* 💌 the server also refuses feedback before 15 minutes of playtime */
      const left = Math.ceil((need - played) / 60);
      body.append(el('div', { class: 'card' }, el('div', { class: 't' }, '⏱️ Play a little first'), el('div', { class: 'small' }, `You can send feedback once you have played for ${Math.round(need / 60)} minutes. About ${left} minute${left === 1 ? '' : 's'} to go: have a look around, then tell us what you think!`), el('div', { class: 'bar' }, el('div', { style: `width:${Math.min(100, played / need * 100).toFixed(1)}%` }))),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => openModal('menu') }, '◀ Back')));
    } else {
    let cat = feedbackDraft.cat;
    const chips = el('div', { class: 'fb-cats' });
    const drawChips = () => { chips.innerHTML = ''; for (const [k, l] of [['bug', '🐞 Bug'], ['idea', '💡 Idea'], ['balance', '⚖️ Balance'], ['other', '💬 Other']]) chips.append(el('button', { class: 'btn fb-cat' + (cat === k ? ' on' : ''), onclick: () => { cat = feedbackDraft.cat = k; drawChips(); } }, l)); };
    drawChips();
    const ta = el('textarea', { class: 'txt fb-text', maxlength: 5000, rows: 6, placeholder: 'What happened, or what would make the game better?' }); ta.value = feedbackDraft.text;
    const count = el('span', { class: 'small muted' }, `${ta.value.length}/5000`);
    ta.oninput = () => { feedbackDraft.text = ta.value; count.textContent = `${ta.value.length}/5000`; };
    ta.addEventListener('keydown', (e) => e.stopPropagation());   // typing must not move or trigger hotkeys
    const sendBtn = el('button', { class: 'btn primary', onclick: () => { if (ta.value.trim().length < 5) { toast('Write a little more so we know what you mean.', 'bad'); return; } send({ t: 'feedback', cat, text: ta.value }); sendBtn.disabled = true; } }, 'Send');
    body.append(chips, ta, el('div', { class: 'btnrow', style: 'justify-content:space-between;align-items:center' }, count, el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => openModal('menu') }, '◀ Back'), sendBtn)));
    setTimeout(() => ta.focus(), 50);
    }
  } else if (K === 'config') {
    // re-read the machine from the latest chunk data so upgrades show up straight away
    const target = configTarget ? myMachineAt(configTarget.x, configTarget.y, configTarget.f || 0) || configTarget : null;
    if (!target) return closeModal();
    configTarget = target;
    if (G.canUpgrade(target.k)) body.append(upgradePanel(target));
    if (target.k === 'dropper') {
      const o = G.oreOfFloor(G.absF(S.me.asc, target.f));
      if (target.sh) body.append(el('div', { class: 'small', style: 'margin-top:6px' }, el('span', { class: 'shiny-tag' }, '✨ SHINY'), ` Rare Shiny dropper: ×${G.SHINY.rate} production speed!`));
      body.append(el('div', { class: 'small', style: 'margin-top:8px' }, swatch(o), ` Drops ${G.ITEMS[o].name} ($${fmt(G.ITEMS[o].price)} base each): every dropper on floor ${(target.f || 0) + 1} drops this floor's ore.`));
    } else if (target.k === 'upgrader') body.append(el('div', { class: 'small muted', style: 'margin-top:8px' }, `Ore riding through gets its value multiplied. Each ore can be boosted by up to ${G.UPGRADER_MAX_PASSES} upgraders. Boosted ore glows gold.`));
    else if (target.k === 'belt') body.append(el('div', { class: 'small muted', style: 'margin-top:8px' }, 'Conveyors speed up by themselves: whenever you upgrade this line\'s dropper, its belts get as fast as it needs.'));
  }
  boxEl.scrollTop = scroll; restoreInnerScroll(body, innerScroll);
}
function refreshBaseText() {
  const me = S.me, info = $('baseInfo'); if (!info) return;
  info.textContent = `${me.floors}-floor tower (${me.floors * G.TOWER.size * G.TOWER.size} tiles of floor space) · ⭐ ${me.stars || 0} Prestige Stars`;
  $('landInfo').textContent = `Your tower has ${me.floors} floor${me.floors > 1 ? 's' : ''}. Grow upward from the Tower panel (V).`;
}

// =====================================================================
// ⭐ Ascension: live payout (F1), run report card (F5), ceremony + sky beam (J7)
// =====================================================================
/* the payout if you Ascended now: same G.ascendBonus the server pays with (earned = lifetime - run start, medals = this run's floors) */
function ascPreview(me) {
  const earned = Math.max(0, (me.net || 0) - ((me.rs && me.rs.l) || 0)), medals = (me.medals || []).reduce((a, t) => a + Math.min(5, t), 0);
  return { ...G.ascendBonus(me.asc || 0, earned, medals), earned, medals };
}
/* ℹ️ B48: compact collapsible "How this works" explainer (remembers open state across live re-renders) */
function howFold(key, items) {
  const openMap = (S.howOpen ||= {});
  const at = { class: 'how-fold', ontoggle: (e) => { openMap[key] = e.target.open; } };
  if (openMap[key]) at.open = '';
  return el('details', at, el('summary', {}, 'ℹ️ How this works'),
    el('ul', {}, ...items.map((txt) => el('li', {}, txt))));
}
/* 📊 T12 "Why am I earning this?": the server's multiplier categories (incomeInfo), asked for again every 5 s while the Tower panel is open */
function incomeCard() {
  const I = S.income; if (!I || Date.now() - I.at > 5000) send({ t: 'incomeInfo' });
  if (!I) return el('div', { class: 'card small muted', style: 'margin-top:8px' }, '📊 Loading the income breakdown…');
  if (I.pad) {
    const at = { class: 'card', style: 'margin-top:8px', ontoggle: (e) => { S.incomeOpen = e.target.open; } }; if (S.incomeOpen) at.open = '';
    return el('details', at, el('summary', { class: 't', style: 'cursor:pointer' }, `📊 Why am I earning this? $${fmt(I.prod)}/s`),
      el('div', { class: 'small muted' }, 'Your floors make the base income. These bonuses multiply it:'),
      ...(I.pad.length ? I.pad.map(([l, v]) => el('div', { class: 'small' }, el('b', {}, `${l} ×${v < 100 ? +v.toFixed(2) : fmt(v)}`))) : [el('div', { class: 'small muted' }, 'No bonuses yet. Hire robots, try the side modes and Prestige to raise them.')]));
  }
  const x = (v) => `×${v < 100 ? +v.toFixed(2) : fmt(v)}`, sp = I.speed, spd = (1 + sp.turbo) * (1 + sp.works) * sp.boost;
  const rows = I.cats.filter((c) => c.raw > 1.0001).map((c) => el('div', { class: 'small' }, el('b', {}, `${c.icon} ${c.name} ${x(c.val)}`),
    c.val < c.raw - 1e-9 ? el('span', { class: 'muted' }, ` (soft cap past ${x(c.cap)}: ${x(c.raw)} → ${x(c.val)})`) : null,
    c.parts.length ? el('span', { class: 'muted' }, ' · ' + c.parts.map(([l, v]) => `${l} ${v}`).join(', ')) : null));
  const at = { class: 'card', style: 'margin-top:8px', ontoggle: (e) => { S.incomeOpen = e.target.open; } }; if (S.incomeOpen) at.open = '';
  return el('details', at, el('summary', { class: 't', style: 'cursor:pointer' }, `📊 Why am I earning this? Ore value ${x(I.total)} · $${fmt(I.prod)}/s`),
    el('div', { class: 'small muted' }, `Top floor: ${G.ITEMS[I.ore].name} $${fmt(I.base)} ${x(I.total)} = $${fmt(I.base * I.total)} each (before Ore Upgraders, gilding and Export Docks). Categories multiply; the bonuses inside one add up. Past its soft cap a category grows more slowly.`),
    ...(rows.length ? rows : [el('div', { class: 'small muted' }, 'No bonuses yet: Ascend, earn Floor Medals and play the side modes to raise them.')]),
    el('div', { class: 'small' }, `⚙️ Dropper speed ×${+spd.toFixed(2)}` + [sp.turbo ? ` · Turbo Droppers +${Math.round(sp.turbo * 100)}%` : '', sp.works ? ` · Grand Railway +${Math.round(sp.works * 100)}%` : '', sp.boost > 1 ? ` · boost ×${sp.boost}` : '', I.shiny ? ` · ✨ ${I.shiny} Shiny dropper${I.shiny > 1 ? 's' : ''} ×${G.SHINY.rate}` : ''].join('')),
    I.cash > 1 ? el('div', { class: 'small' }, `💵 Cash boost ×${I.cash}`) : null);
}
function ascPayoutCard(me) {
  const B = ascPreview(me), top = me.floors >= G.maxFloorsFor(me.asc || 0);
  const next = B.bonus >= B.cap ? `Run bonus maxed (+${B.cap}, half the base)` : `+1 more at $${fmt(B.nextCash)} earned this run (now $${fmt(B.earned)}) or ${B.nextMedals} medals on this run's floors (now ${B.medals})`;
  return el('div', { class: 'card', style: 'margin-top:8px' }, el('div', { class: 't' }, `⭐ ${top ? 'Ascend now' : `Ascend at floor ${G.maxFloorsFor(me.asc || 0)}`}: +${B.total} ⭐`),
    el('div', { class: 'small' }, `${B.base} base + ${B.bonus} run bonus (💰 +${B.earn} for cash earned, 🏅 +${B.medal} for medals${B.earn + B.medal > B.cap ? `, capped at +${B.cap}` : ''})`),
    el('div', { class: 'small muted' }, next));
}
const durTxt = (ms) => { if (!(ms >= 0)) return '—'; const t = Math.round(ms / 1000), m = Math.floor(t / 60); return m < 1 ? `${t}s` : m < 60 ? `${m}m ${t % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`; };
const durDiff = (a, b) => { if (!(a >= 0) || !(b >= 0)) return ''; const d = a - b, x = Math.abs(d), sg = d < 0 ? '−' : '+'; return x < 1000 ? '±0 s' : x < 60000 ? `${sg}${Math.round(x / 1000)} s` : x < 3600000 ? `${sg}${Math.round(x / 60000)} min` : `${sg}${(x / 3600000).toFixed(1)} h`; };
function renderRunReport(body) {
  const r = S.runRep; if (!r) { body.append(el('div', { class: 'small muted' }, 'No run report yet: Ascend to get one.')); return; }
  const card = (t, big, sub) => el('div', { class: 'card' }, el('div', { class: 'small muted' }, t), el('div', { class: 't', style: 'font-size:1.25em' }, big), sub ? el('div', { class: 'small' }, sub) : null);
  const tot = r.base + r.bonus + r.goalStars;
  body.append(el('h2', {}, `📜 Run report: Ascension ${r.a + 1}`), el('div', { class: 'small muted' }, `Floor set ${r.a + 1} is done. Here is how the run went.`),
    el('div', { class: 'grid' },
      card('⏱️ Run time', durTxt(r.ms), r.pbRun ? el('span', { class: 'up' }, `🏆 PB!${r.bestMs >= 0 ? ' ' + durDiff(r.ms, r.bestMs) : ''}`) : r.lastMs >= 0 && r.ms >= 0 ? `${durDiff(r.ms, r.lastMs)} vs last run` : r.ms < 0 ? 'started before run tracking' : 'first tracked run'),
      card('💰 Cash earned', '$' + fmt(r.earned), `💰 +${r.earn} ⭐`),
      card('🏅 Medals this run', fmt(r.medals), `🏅 +${r.medal} ⭐`),
      card('⭐ Stars this run', `+${tot} ⭐`, `${r.base} base + ${r.bonus} run bonus${r.earn + r.medal > r.bonus ? ` (capped at +${r.cap})` : ''} + ${r.goalStars} from ${r.goals}/${r.goalsAll} run milestones`)),
    el('h3', {}, '🏗️ Time to floor'),
    el('div', { class: 'grid' }, ...r.marks.map(([n, v, last, pb, isPb]) => el('div', { class: 'card' }, el('div', { class: 't' }, `Floor ${n}: ${durTxt(v)}`),
      el('div', { class: 'small' + (isPb ? ' up' : '') }, isPb ? `🏆 PB!${pb >= 0 ? ' ' + durDiff(v, pb) : ''}` : v < 0 ? 'not timed' : pb >= 0 ? `best ${durTxt(pb)}` : ''),
      last >= 0 && v >= 0 ? el('div', { class: 'small muted' }, `${durDiff(v, last)} vs last run`) : null))),
    el('div', { class: 'btnrow', style: 'margin-top:10px' }, el('button', { class: 'btn primary', onclick: () => closeModal() }, `🚀 On to floor set ${r.a + 2}`)));
}
// J7: flash + stinger + the only screen shake in the tower, a ~3 s camera pull-back to the sky beam, then the report card
let ASC = null; const ascBeams = [];
function ascCeremony(r) {
  S.runRep = r; if (!S.me) { openModal('runReport'); return; }
  const F = G.footOf(S.me.home); ASC = { t0: performance.now(), cx: (F.x0 + F.x1) / 2, cz: (F.y0 + F.y1) / 2, opened: false };
  ascBeam(ASC.cx, ASC.cz, 1); sfx('ascend'); setTimeout(() => sfx('prestige'), 1700);   /* the recorded fanfare lands on the riser's chord */
  const fl = document.createElement('div'); fl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:50;opacity:1;background:radial-gradient(circle at 50% 40%,#fff 0%,#fde68a 45%,rgba(167,139,250,0.85) 100%)';
  document.body.append(fl); requestAnimationFrame(() => requestAnimationFrame(() => { fl.style.transition = 'opacity 1.4s ease-out'; fl.style.opacity = '0'; })); setTimeout(() => fl.remove(), 1600);
}
function ascBeam(x, z, k) {
  const cv = chunkAtTile(Math.floor(x), Math.floor(z)), y0 = ((cv && cv.floors) || 1) * G.TOWER.FH, H = 420, g = new THREE.Group();
  for (const [r, c, o] of [[1.1, 0xffffff, 0.9], [3.2, 0xfde68a, 0.45], [6.5, 0xa78bfa, 0.18]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.6, H, 20, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o * k, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.position.y = H / 2; m.userData.o = o * k; g.add(m);
  }
  g.position.set(x, y0, z); g.scale.y = 0.01; scene.add(g); ascBeams.push({ g, t0: performance.now(), life: 9000 });
}
// T22 (R30): the other big moments (Diamond medal, Great Works stage, first legendary): a tinted light burst, a stinger that ducks
// the music, a big title for ~2.5 s, and for your own tower a small sky beam. No camera move (that stays Ascension's). At most one per 6 s.
let momentAt = 0;
function bigMoment(m, withSound) {
  const now = performance.now(); if (now - momentAt < 6000 || ASC) return; momentAt = now;
  const col = m.color || { diamond: '#67e8f9', legendary: '#fbbf24', works: '#a78bfa' }[m.k] || '#fde68a';
  if (withSound) sfx(m.k === 'diamond' ? 'medal' : 'achievement');
  if (m.k !== 'works' && S.me && S.me.home && !S.inMine && !S.inBsm) { const F = G.footOf(S.me.home); ascBeam((F.x0 + F.x1) / 2, (F.y0 + F.y1) / 2, 0.5); }
  const fl = document.createElement('div'); fl.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:50;opacity:0.55;background:radial-gradient(circle at 50% 40%,#fff 0%,${col} 40%,transparent 85%)`;
  const ti = document.createElement('div'); ti.dataset.moment = m.k; ti.style.cssText = `position:fixed;left:50%;top:24%;width:max-content;max-width:92vw;transform:translate(-50%,-50%) scale(0.85);pointer-events:none;z-index:51;text-align:center;opacity:0;transition:opacity .35s ease-out,transform .5s cubic-bezier(.2,1.6,.4,1);font-weight:900;font-size:clamp(26px,5vw,52px);color:#fff;letter-spacing:.04em;text-shadow:0 0 18px ${col},0 3px 0 rgba(0,0,0,.45)`;
  ti.textContent = m.text || ''; if (m.sub) { const sb = document.createElement('div'); sb.style.cssText = 'font-size:clamp(13px,2vw,19px);font-weight:700;letter-spacing:0;opacity:.9;margin-top:6px'; sb.textContent = m.sub; ti.append(sb); }
  document.body.append(fl, ti);
  requestAnimationFrame(() => requestAnimationFrame(() => { fl.style.transition = 'opacity 0.9s ease-out'; fl.style.opacity = '0'; ti.style.opacity = '1'; ti.style.transform = 'translate(-50%,-50%) scale(1)'; }));
  setTimeout(() => { ti.style.transition = 'opacity .6s ease-in'; ti.style.opacity = '0'; }, 2300); setTimeout(() => { fl.remove(); ti.remove(); }, 3000);
}
const _ascQ = new THREE.Quaternion(), _ascV = new THREE.Vector3();
function ascTick(dt, now) {
  for (let i = ascBeams.length - 1; i >= 0; i--) {
    const b = ascBeams[i], t = (now - b.t0) / b.life;
    if (t >= 1) { scene.remove(b.g); b.g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); ascBeams.splice(i, 1); continue; }
    b.g.scale.y = Math.min(1, (now - b.t0) / 700); b.g.rotation.y += dt * 0.6; const fade = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    for (const m of b.g.children) m.material.opacity = m.userData.o * fade * (0.85 + 0.15 * Math.sin(now / 90));
  }
  if (!ASC) return; const e = (now - ASC.t0) / 1000;
  if (e > 3 && !ASC.opened) { ASC.opened = true; openModal('runReport'); }
  if (e > 3.8) { ASC = null; return; }
  if (S.map || S.inMine || S.inBsm) return;
  const sm = (x) => x * x * (3 - 2 * x), k = e < 1.5 ? sm(Math.min(1, e / 1.5)) : e < 2.9 ? 1 : 1 - sm(Math.min(1, (e - 2.9) / 0.9));
  const dx = camera.position.x - ASC.cx, dz = camera.position.z - ASC.cz, d = Math.hypot(dx, dz) || 1, ux = d > 2 ? dx / d : 0.6, uz = d > 2 ? dz / d : 0.8;
  _ascQ.copy(camera.quaternion); _ascV.copy(camera.position);
  camera.position.set(ASC.cx + ux * 62, 34 + e * 4, ASC.cz + uz * 62); camera.lookAt(ASC.cx, 30 + e * 10, ASC.cz);
  camera.position.lerpVectors(_ascV, camera.position, k); camera.quaternion.slerpQuaternions(_ascQ, camera.quaternion.clone(), k);
  if (e < 0.55) { const a = graphics.shake * 0.22 * (1 - e / 0.55); camera.position.x += (Math.random() - 0.5) * a; camera.position.y += (Math.random() - 0.5) * a; }   /* the one screen shake in the tower */
}

// =====================================================================
// Input
// =====================================================================
function action(a) {
  if (a === 'feedback') openModal('feedback');
  else if (a === 'news') openModal('news');
  else if (a === 'build') openModal('lines');
  else if (a === 'prestige') openModal('prestige');
  else if (a === 'home') send({ t: 'travel', to: 'home' });
  else if (a === 'mine') send(S.inMine ? { t: 'leaveMine' } : { t: 'enterMine' });
  else if (a === 'basement') send(S.inBsm ? { t: 'leaveBsm' } : { t: 'enterBsm' });
  else if (a === 'pkr') { if (S.inMine || S.inBsm) { toast('Leave the mine or the Basement first.'); return; } send(S.inPkr ? { t: 'pkrLeave' } : { t: 'pkrEnter' }); }
  else if (a === 'purr') purrMode().toggle();   /* 🐱 */
  else if (a === 'guild') { send({ t: 'guildList' }); openModal('guild'); }
  else if (a === 'mod') { if (!S.isMod) return; send({ t: 'modList', q: S.modQuery || '' }); openModal('mod'); }
  else if (a === 'capital') send({ t: 'travel', to: 0 });
  else if (a === 'map') toggleMap();
  else openModal(a);
  sfx('click');
}
for (const b of document.querySelectorAll('#toolbar button')) b.onclick = () => { action(b.dataset.act); b.blur(); };
/* 🧭 Travel: the places sit in one pop-up above the toolbar (touch: the pop-up grid shows them all, see style.css) */
{ const w = $('tbTravelWrap'), t = $('tbTravel');
  t.onclick = (e) => { e.stopPropagation(); w.classList.toggle('open'); sfx('click'); t.blur(); };
  for (const b of $('tbPop').querySelectorAll('button')) b.addEventListener('click', () => w.classList.remove('open'));
  addEventListener('pointerdown', (e) => { if (!w.contains(e.target)) w.classList.remove('open'); }); }
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.lbtab:not(.on), .tabs .btn:not(.on)'); if (b) sfx('tab'); }, true);   /* menu tabs: the pack's tab sound (plays before the button's own click) */
const chatInput = $('chatInput');
/* 💬 chat fades away when nobody is talking: a new line, hovering or typing brings it back */
const chatIdle = { t: 0 };
function chatWake(ms = 9000) { const c = $('chat'); c.classList.remove('idle'); clearTimeout(chatIdle.t); chatIdle.t = setTimeout(() => { if (document.activeElement !== chatInput && !c.matches(':hover')) c.classList.add('idle'); else chatWake(4000); }, ms); }
chatInput.addEventListener('focus', () => chatWake()); chatInput.addEventListener('blur', () => chatWake(3000)); $('chat').addEventListener('pointerenter', () => chatWake()); chatWake(12000);
addEventListener('keydown', (e) => {
  if (['userInput', 'passInput', 'recUser', 'recCode', 'recPass'].includes(document.activeElement.id)) return;
  if (document.activeElement === chatInput) { if (e.key === 'Enter') { const cv = chatInput.value.trim().toLowerCase(); if (cv === '/hidechat' || cv === '/showchat') { if (cv === '/hidechat') localStorage.setItem('ct_hideChat', '1'); else localStorage.removeItem('ct_hideChat'); toast(cv === '/hidechat' ? '🙈 Player chat hidden. Type /showchat to see it again.' : '💬 Player chat is back.'); } else if (cv) send({ t: 'chat', text: chatInput.value }); chatInput.value = ''; chatInput.blur(); } else if (e.key === 'Escape') chatInput.blur(); return; }
  if (!S.connected) return;
  const k = e.key.toLowerCase();
  if (e.key === 'Enter') { unlockLook(); chatInput.focus(); e.preventDefault(); return; }
  if (e.key === 'Escape') { if (modalKind) closeModal(); else if (S.map) toggleMap(false); return; }
  if (k === 'n' && !e.repeat && !S.inMine && !S.inBsm && !S.inPkr && !modalKind && !S.map) { if (S.free) { S.free = null; toast('🎥 Free camera off'); } else { S.free = { x: camera.position.x, y: camera.position.y, z: camera.position.z }; toast('🎥 Free camera: WASD to fly, Space up, Shift down, N to come back.', 'good'); } return; }
  if (e.key === 'F5') { e.preventDefault(); if (!S.inMine && !S.inBsm && !modalKind) setThird(S.tpd ? 0 : 6); return; }   /* 📷 third person */
  if (modalKind) {
    const km = KEY_MODAL[k], ae = document.activeElement, typing = ae && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName);
    if (modalKind === 'lines' && LM.root && !typing && ['arrowleft', 'arrowright', '[', ']', 'pageup', 'pagedown'].includes(k)) { e.preventDefault(); lmGo(LM.f + (['arrowright', ']', 'pageup'].includes(k) ? 1 : -1)); return; }
    if (km && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); if (km === modalKind || (km === 'crates' && modalKind === 'boosts') || (km === 'tower' && modalKind === 'medals')) closeModal(); else action(km); }
    return;
  }
  if (S.inMine && !S.inBsm && _mine2 && _mine2.on() && 'rqgeb'.includes(k) && k.length === 1 && !e.ctrlKey && !e.metaKey) { if (!e.repeat) _mine2.key(k); e.preventDefault(); return; }   /* ⛏️ recall, scan, satchel, lift, gear */
  S.keys[k] = true; if (k === ' ') { e.preventDefault(); if (!e.repeat) { if (S.inBsm) bsmJump(); else worldJump(); } }
  if (S.inBsm && k === 'c') { if (!e.repeat) bsmSlide(); return; }   /* C slides down here (Crates are in the toolbar) */
  if (k === 'f' && S.interact) { S.interact.act(); handPoke(); }
  else if (k === 'n' && S.inMine && !S.inBsm && !e.repeat && !modalKind) throwNuke();
  else if (k === 'r' && S.inMine) { MINE_SPAWN(); toast('Back at the top of your mine.'); }
  else if (k === 'r' && !e.repeat) dodgeRoll();
  else if (S.inBsm && (k === 'q' || k === 'e')) { if (!e.repeat) bsmCycleGun(k === 'e' ? 1 : -1); }
  else if (S.inBsm && k === 'x') { if (!e.repeat) send({ t: 'bsmStrikeFire' }); }
  else if (S.inBsm && k === 'v') { if (!e.repeat && BSM.reloadT <= 0) { BSM.reloadT = 1; sfx('gunReload'); } }
  else if (k === 'q' && !S.inMine) raidZap();   /* ⚡ raid blaster */
  else if (k === 't' && (S.inBsm || S.inMine) && !e.repeat) { setAutoFire(!S.tpHold); toast(S.tpHold ? (S.inBsm ? '🔥 Auto-fire on (T again to stop)' : '⛏️ Auto-mine on (T again to stop)') : 'Auto-fire off'); }
  else if ((e.key === 'PageUp' || k === ']' || e.key === 'PageDown' || k === '[') && S.towerChunk && S.me && S.towerChunk === G.ck(S.me.home[0], S.me.home[1])) { const up = e.key === 'PageUp' || k === ']'; const nf = Math.max(0, Math.min(S.me.floors - 1, S.f + (up ? 1 : -1))); if (nf !== S.f) send({ t: 'elevator', f: nf }); }
  else if (k === 'h') action('home');
  else if (TRAVEL_KEYS[k] && !e.repeat) action(TRAVEL_KEYS[k]);
  else if (k === 'm' && e.shiftKey && S.isMod) { e.preventDefault(); action('mod'); }
  else if (k === 'm') toggleMap();
  else if (KEY_MODAL[k] && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); action(KEY_MODAL[k]); }
  else if (k === 'u') upgradeHovered(e.shiftKey);

});
addEventListener('keyup', (e) => { S.keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { S.keys = {}; S.mouse.down = -1; S.mouse.ads = false; setAutoFire(false); });
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
function gamePoint(x, y) {
  const b = renderer.domElement.getBoundingClientRect();
  return ndc.set((x - b.left) * 2 / b.width - 1, 1 - (y - b.top) * 2 / b.height);
}
function setRay() { raycaster.setFromCamera(gamePoint(S.mouse.x, S.mouse.y), camera); }
const ownsTile = (x, y) => S.me && S.me.claims.includes(G.ck(...G.chunkOf(x, y)));
const chunkAtTile = (x, y) => S.chunks.get(G.ck(...G.chunkOf(x, y)));
const myMachineAt = (x, y, f = S.f) => { if (!ownsTile(x, y)) return null; const c = chunkAtTile(x, y); return c ? c.machineMap.get(x + ',' + y + ',' + f) : null; };
const cv = renderer.domElement;
// ---------- 📱 touch ----------
const TOUCH = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
if (TOUCH) document.body.classList.add('touch');
/* 🕹️ the touch stick: direction (f forward, r right) and how far it is pushed (k); moveFR / moveK feed every movement mode */
const JOY = { on: false, f: 0, r: 0, k: 1 };
function moveFR() { if (JOY.on) return [JOY.f, JOY.r]; let f = 0, r = 0; if (S.keys.w || S.keys.arrowup) f += 1; if (S.keys.s || S.keys.arrowdown) f -= 1; if (S.keys.d || S.keys.arrowright) r += 1; if (S.keys.a || S.keys.arrowleft) r -= 1; return [f, r]; }
function moveK() { return JOY.on ? JOY.k : 1; }
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('mousemove', (e) => {
  if (S.map) {
    const dx = e.clientX - S.mouse.x, dy = e.clientY - S.mouse.y; S.mouse.x = e.clientX; S.mouse.y = e.clientY;
    if (S.mouse.rdrag) { S.cam.yaw -= dx * 0.006 * SETTINGS.sens; S.map.pitch = Math.max(0.08, Math.min(1.55, S.map.pitch + dy * 0.004)); }
    else if (S.mouse.down === 0) {
      const press = S.map.press;
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
      S.map.press = null;
      mapPan(press ? e.clientX - press.x : dx, press ? e.clientY - press.y : dy);
    }
    return;
  }
  const dx = e.clientX - S.mouse.x; S.mouse.x = e.clientX; S.mouse.y = e.clientY;
  if (document.pointerLockElement === cv) { mouseLook(e.movementX, e.movementY); return; }
  if (S.mouse.rdrag) { if (firstPerson()) mouseLook(dx * 1.6, (e.clientY - (S.mouse.py ?? e.clientY)) * 1.6); else S.cam.yaw -= dx * 0.006 * SETTINGS.sens; S.mouse.py = e.clientY; return; }
  S.mouse.py = e.clientY;
});
cv.addEventListener('mousedown', (e) => {
  if (S.inPkr && !S.map && (e.button === 0 || e.button === 2)) { e.preventDefault(); if (document.pointerLockElement !== cv && !TOUCH) { cv.requestPointerLock?.(); return; } pkMode().click(e.button); return; }   /* 🏃 dash, 🪝 grapple */
  if (S.map) {
    S.map.press = e.button === 0 && !S.mouse.rdrag ? { x: e.clientX, y: e.clientY } : null;
    if (e.button === 0) S.mouse.down = 0; else S.mouse.rdrag = true;
    S.mouse.x = e.clientX; S.mouse.y = e.clientY; e.preventDefault(); return;
  }
  if (e.button === 0 && !S.inMine) {
    const locked = document.pointerLockElement === cv, nx = locked ? 0 : (e.clientX / innerWidth) * 2 - 1, ny = locked ? 0 : -(e.clientY / innerHeight) * 2 + 1;
    if (clickDrone(nx, ny)) { S.mouse.down = -1; return; }
    const b = buttonAt(nx, ny);
    if (b && pressButton(b)) { S.mouse.down = -1; HOLD.on = true; HOLD.next = performance.now() + 1000 * Math.max(0.45, G.holdBuyGap(G.shopLv(S.me, 'holdBuy'))); return; }
  }
  if (SETTINGS.tpad && (S.inBsm || S.inMine) && document.pointerLockElement === cv) {
    if (e.button === 0) { setAutoFire(!S.tpHold); return; }
    if (e.button === 2 && S.inBsm) { S.mouse.ads = !S.mouse.ads; e.preventDefault(); return; }
  }
  if (S.inBsm && e.button === 2) { S.mouse.ads = true; e.preventDefault(); if (document.pointerLockElement !== cv) cv.requestPointerLock?.(); return; }
  if (firstPerson() && e.button === 0 && document.pointerLockElement !== cv) { cv.requestPointerLock?.(); }
  if (e.button === 2 && !S.inMine && !S.map) {   // right-click an upgrade button: buy as many levels as you can afford
    const locked = document.pointerLockElement === cv, b = locked ? buttonAt(0, 0) : buttonAt((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    if (b && b.machine && b.cost > 0 && S.me.cash >= b.cost) { b.press = 0.2; sfx('place'); upgradeTarget(b.machine, 99); e.preventDefault(); return; }
  }
  if (e.button === 2 && !S.inBsm && !SETTINGS.tpad && firstPerson() && document.pointerLockElement === cv) { unlockLook(); e.preventDefault(); return; }   /* right mouse frees the cursor in first person (left click locks it again) */
  if (e.button === 2 || e.button === 1) { S.mouse.rdrag = true; e.preventDefault(); return; }
  S.mouse.down = e.button;
});
addEventListener('blur', () => { HOLD.on = false; });
addEventListener('mouseup', (e) => {
  const press = S.map?.press;
  if (press) {
    S.map.press = null;
    if (e.button === 0 && S.mouse.down === 0 && e.target === cv && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) pickMapTower(e.clientX, e.clientY);
  }
  if (e.button === 0) HOLD.on = false; if (e.button === 2 && !SETTINGS.tpad) S.mouse.ads = false; S.mouse.down = -1; S.mouse.rdrag = false;
});
// ---------- 📱 touch controls: thumb down anywhere on the left = a floating analog stick, drag anywhere else looks,
// tap presses what you tap (console buttons), pinch zooms, buttons on the right ----------
if (TOUCH) {
  const ui = document.createElement('div'); ui.id = 'touchUI'; document.body.append(ui);
  const applySize = () => ui.style.setProperty('--tcs', String(SETTINGS.tcSize || 1)); applySize(); window.__tcSize = applySize;
  const buzz = () => { if (SETTINGS.buzz === false) return; try { navigator.vibrate && navigator.vibrate(8); } catch {} };
  const zone = el('div', { class: 'tc-zone' }), stick = el('div', { class: 'tc-stick' }, el('div', { class: 'tc-knob' })), knob = stick.firstChild;
  const B = (id, label, title) => el('button', { class: 'tc-btn', id, title }, label);
  const bJump = B('tcJump', '⤒', 'Jump'), bUse = B('tcUse', '✋', 'Use'), bFire = B('tcFire', '🔥', 'Fire / mine (hold, drag to aim)'), bAim = B('tcAim', '🎯', 'Aim'), bPrev = B('tcPrev', '◀', 'Previous gun'), bNext = B('tcNext', '▶', 'Next gun'), bAuto = B('tcAuto', 'A', 'Auto-fire / mine'), bRoll = B('tcRoll', '🌀', 'Dodge-roll'), bSlide = B('tcSlide', '⬇', 'Slide');
  const bNuke = B('tcNuke', '☢️', 'Nuke (spends Mana)'), bCam = B('tcCam', '📷', 'First / third person'), bTop = B('tcTop', '⏫', 'Back to the top of the mine'), bUp = B('tcUp', '▲', 'Floor up'), bDown = B('tcDown', '▼', 'Floor down'), bZap = B('tcZap', '⚡', 'Zap (raid blaster)');
  const bMenu = el('button', { class: 'tc-menu', title: 'Menus' }, el('img', { class: 'gl', src: 'ui/icons/g-menu.png', alt: '☰', draggable: 'false' })), bChat = el('button', { class: 'tc-chat', title: 'Chat' }, el('img', { class: 'gl', src: 'ui/icons/g-chat.png', alt: '💬', draggable: 'false' })), bFull = el('button', { class: 'tc-full', title: 'Full screen' }, '⛶');
  ui.append(zone, stick, el('div', { class: 'tc-acts' }, bAuto, bAim, bPrev, bNext, bSlide, bRoll, bNuke, bZap, bUse, bJump, bFire), el('div', { class: 'tc-side' }, bCam, bTop, bUp, bDown), bMenu, bChat, bFull);
  // the toolbar becomes a pop-up grid
  bMenu.onclick = () => { document.body.classList.toggle('tb-open'); sfx('click'); };
  // ⛶ full screen hides the browser's URL bar (Android / iPad). iPhones can't: there, Share → Add to Home Screen opens the game without it.
  const canFull = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen), isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const goFull = () => { try { const d = document.documentElement, p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen(); if (p && p.catch) p.catch(() => {}); } catch {} };
  const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
  bFull.onclick = () => { if (!canFull) return toast('📱 To hide the URL bar on iPhone: tap Share → Add to Home Screen, then open the game from there.', 'good'); if (isFull()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } else goFull(); };
  if (standalone) bFull.classList.add('hidden');
  /* the first tap on the game goes full screen by itself (browsers only allow it from a tap) */
  let autoFull = canFull && !standalone; addEventListener('touchend', () => { if (autoFull && S.connected) { autoFull = false; if (!isFull()) goFull(); } }, { passive: true });
  for (const b of document.querySelectorAll('#toolbar button')) b.addEventListener('click', () => document.body.classList.remove('tb-open'));
  bChat.onclick = () => { document.body.classList.toggle('chat-open'); if (document.body.classList.contains('chat-open')) chatInput.focus(); else chatInput.blur(); };
  const look = (dx, dy) => { const k = 2.2 + Math.min(1.6, Math.hypot(dx, dy) * 0.05); mouseLook(dx * k, dy * k); };   /* a fast flick turns a bit further */
  // a button: down / up callbacks; with drag = true the same finger can slide off it to look around (fire + aim at once)
  const press = (btn, down, up, drag) => { let id = null, lx = 0, ly = 0;
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); const t = e.changedTouches[0]; id = t.identifier; lx = t.clientX; ly = t.clientY; btn.classList.add('on'); buzz(); down(); }, { passive: false });
    if (drag) btn.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === id) { look(t.clientX - lx, t.clientY - ly); lx = t.clientX; ly = t.clientY; } }, { passive: false });
    const end = (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === id) { id = null; btn.classList.remove('on'); if (up) up(); } };
    btn.addEventListener('touchend', end, { passive: false }); btn.addEventListener('touchcancel', end); };
  press(bJump, () => { if (S.inBsm) bsmJump(); else if (S.inMine) S.keys[' '] = true; else worldJump(); }, () => { S.keys[' '] = false; });   /* in the mine: hold = jet */
  press(bZap, () => raidZap());
  press(bUse, () => { if (S.interact) { S.interact.act(); handPoke(); } else { const b = buttonAt(0, 0); if (b) pressButton(b); } });
  press(bFire, () => { S.mouse.down = 0; }, () => { S.mouse.down = -1; }, true);
  press(bAim, () => { S.mouse.ads = !S.mouse.ads; bAim.classList.toggle('lit', S.mouse.ads); }, null, true);
  press(bPrev, () => bsmCycleGun(-1)); press(bNext, () => bsmCycleGun(1));
  press(bAuto, () => { setAutoFire(!S.tpHold); bAuto.classList.toggle('lit', !!S.tpHold); });
  press(bRoll, () => dodgeRoll()); press(bSlide, () => bsmSlide());
  /* the 'F ...' prompt (collect the Tower Core, enter the mine, open a chest...) is a button on touch screens too */
  $('prompt').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (S.interact) { buzz(); S.interact.act(); handPoke(); } }, { passive: false });
  press(bNuke, () => throwNuke());
  press(bCam, () => { setThird(S.tpd ? 0 : 6); });
  press(bTop, () => { if (_mine2 && _mine2.on()) return _mine2.key('r'); MINE_SPAWN(); toast('Back at the top of your mine.'); });
  const floorGo = (d) => { if (!S.me) return; const nf = Math.max(0, Math.min(S.me.floors - 1, S.f + d)); if (nf !== S.f) send({ t: 'elevator', f: nf }); };
  press(bUp, () => floorGo(1)); press(bDown, () => floorGo(-1));
  // what a quick tap does: console buttons under your finger
  const tapAt = (x, y) => { if (S.map || modalKind) return; S.mouse.x = x; S.mouse.y = y; const { x: nx, y: ny } = gamePoint(x, y);
    if (S.inMine) return;
    if (clickDrone(nx, ny)) { buzz(); return; }
    const b = buttonAt(nx, ny); if (b && pressButton(b)) buzz(); };
  // 🕹️ floating analog stick: it appears under your thumb; the further you push, the faster you walk; past the ring = sprint
  let sid = null, sx = 0, sy = 0, t0 = 0, x0 = 0, y0 = 0, far = 0;
  const R = () => 50 * (SETTINGS.tcSize || 1);
  const setStick = (dx, dy) => { const R0 = R(), d = Math.hypot(dx, dy), k = d > R0 ? R0 / d : 1, m = Math.min(1, d / R0), DZ = 0.16; far = Math.max(far, d);
    knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    if (m < DZ) { JOY.f = JOY.r = 0; JOY.k = 0; } else { JOY.f = -dy / d; JOY.r = dx / d; JOY.k = 0.3 + 0.7 * Math.min(1, (m - DZ) / (0.8 - DZ)); }
    const sp = d > R0 * 1.15; S.keys.shift = sp; stick.classList.toggle('sprint', sp); };
  const stickOff = () => { sid = null; JOY.on = false; JOY.f = JOY.r = 0; S.keys.shift = false; knob.style.transform = ''; stick.classList.remove('live', 'sprint'); stick.style.left = stick.style.top = stick.style.bottom = ''; };
  zone.addEventListener('touchstart', (e) => { e.preventDefault(); if (sid !== null) return; const t = e.changedTouches[0], W = stick.offsetWidth / 2;
    sid = t.identifier; t0 = performance.now(); x0 = t.clientX; y0 = t.clientY; far = 0; JOY.on = true;
    sx = Math.max(W + 8, t.clientX); sy = Math.min(innerHeight - W - 8, Math.max(W + 8, t.clientY));
    stick.style.left = (sx - W) + 'px'; stick.style.top = (sy - W) + 'px'; stick.style.bottom = 'auto'; stick.classList.add('live'); setStick(t.clientX - sx, t.clientY - sy); }, { passive: false });
  zone.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === sid) setStick(t.clientX - sx, t.clientY - sy); }, { passive: false });
  const zoneEnd = (e) => { for (const t of e.changedTouches) if (t.identifier === sid) { const tap = performance.now() - t0 < 260 && Math.hypot(t.clientX - x0, t.clientY - y0) < 12; stickOff(); if (tap) tapAt(t.clientX, t.clientY); } };
  zone.addEventListener('touchend', zoneEnd); zone.addEventListener('touchcancel', zoneEnd);
  addEventListener('blur', stickOff);
  // the 3D view: one finger drags to look (or pans the map), a quick tap presses what you tapped, two fingers pinch-zoom (map / third person)
  const tc = new Map(); let pinch0 = 0;
  cv.addEventListener('touchstart', (e) => { e.preventDefault(); for (const t of e.changedTouches) tc.set(t.identifier, { x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, t0: performance.now(), mapTap: S.map });
    if (tc.size > 1) for (const o of tc.values()) o.mapTap = null;
    if (tc.size === 2) { const [a, b] = [...tc.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); } }, { passive: false });
  cv.addEventListener('touchmove', (e) => { e.preventDefault();
    for (const t of e.changedTouches) { const o = tc.get(t.identifier); if (!o) continue; const dx = t.clientX - o.x, dy = t.clientY - o.y; o.x = t.clientX; o.y = t.clientY;
      if (tc.size === 1 && S.map) {
        if (o.mapTap && Math.hypot(o.x - o.x0, o.y - o.y0) < 10) continue;
        mapPan(o.mapTap ? o.x - o.x0 : dx, o.mapTap ? o.y - o.y0 : dy);
        o.mapTap = null;
      } else if (tc.size === 1 && !modalKind) look(dx, dy); }
    if (tc.size === 2 && pinch0) { const [a, b] = [...tc.values()], d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), q = pinch0 / d; pinch0 = d;
      if (S.map) S.map.dist = Math.max(MAP_ZOOM[0], Math.min(MAP_ZOOM[1], S.map.dist * q));
      else if (!S.inMine && !S.inBsm && !modalKind) { const z = (S.tpd || 2.9) * q; setThird(z < 3 ? 0 : z); } } }, { passive: false });
  const tEnd = (e) => { for (const t of e.changedTouches) { const o = tc.get(t.identifier); tc.delete(t.identifier); if (!o) continue;
    if (e.type === 'touchcancel') continue;
    if (S.map) {
      if (o.mapTap === S.map && Math.hypot(t.clientX - o.x0, t.clientY - o.y0) < 10) pickMapTower(t.clientX, t.clientY);
    } else if (performance.now() - o.t0 < 260 && Math.hypot(t.clientX - o.x0, t.clientY - o.y0) < 12 && !pinch0) tapAt(t.clientX, t.clientY); }
    if (tc.size < 2) pinch0 = 0; };
  cv.addEventListener('touchend', tEnd); cv.addEventListener('touchcancel', tEnd);
  // show only the buttons that make sense where you are
  setInterval(() => { const bsm = !!S.inBsm, mine = !!S.inMine && !bsm, act = bsm || mine, world = !S.inMine && !S.map, P0 = window.PRISON, M = S.me && S.me.mine;
    const hide = !!modalKind || !S.connected; ui.classList.toggle('hidden', hide); if (hide && sid !== null) stickOff();
    const nukeOn = !!(mine && M && !M.v2 && P0 && P0.tLv(M, 'nuke') > 0), myTower = !!(world && S.me && S.me.floors > 1 && S.towerChunk && S.towerChunk === G.ck(S.me.home[0], S.me.home[1]));
    bFire.textContent = mine ? '⛏️' : '🔥';
    for (const [b, on] of [[bFire, act], [bAuto, act], [bAim, bsm], [bPrev, bsm], [bNext, bsm], [bSlide, bsm], [bRoll, !mine], [bUse, !bsm], [bNuke, nukeOn], [bZap, world && !S.f && !!(S.me && S.me.raid && S.me.raid.gun)], [bTop, mine], [bCam, world && !S.free], [bUp, myTower && S.f < S.me.floors - 1], [bDown, myTower && S.f > 0]]) b.classList.toggle('hidden', !on);
    bNuke.classList.toggle('ready', nukeOn && (M.mana || 0) >= P0.NUKE_COST); bCam.classList.toggle('lit', !!S.tpd); bAuto.classList.toggle('lit', !!S.tpHold); bUse.classList.toggle('lit', !!S.interact);
    ui.classList.toggle('map', !!S.map); }, 200);
}
let tpadHints = 0;
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1, dx = e.deltaX * unit, dy = e.deltaY * unit;
  const zoom = Math.exp(Math.max(-120, Math.min(120, dy)) * 0.0012 * (e.ctrlKey ? 6 : 1));   /* a mouse notch (100) = ~12%; pinch is ctrl+wheel */
  // looks like a trackpad (sideways scroll, pinch, or tiny fractional steps)? suggest Trackpad mode once
  if (!SETTINGS.tpad && !SETTINGS.tpadAsked && (e.ctrlKey || Math.abs(dx) > 0.5 || (e.deltaMode === 0 && dy % 1 !== 0)) && ++tpadHints > 8) {
    SETTINGS.tpadAsked = true; saveSettings(); toast('🖐️ Using a trackpad? Turn on Trackpad mode in Menu → Settings: a click starts/stops shooting and mining, two-finger scroll looks around.', 'good');
  }
  if (S.map) {
    if (SETTINGS.tpad && !e.ctrlKey) mapPan(-dx, -dy);
    else S.map.dist = Math.max(MAP_ZOOM[0], Math.min(MAP_ZOOM[1], S.map.dist * zoom));
    return;
  }
  if (firstPerson()) { if (SETTINGS.tpad && !e.ctrlKey) mouseLook(dx * 1.4, dy * 1.4); else if (!S.inMine && !S.inBsm) setThird(S.tpd ? (dy < 0 && S.tpd <= 3.05 ? 0 : S.tpd * zoom) : dy > 0 ? 3 : 0); return; }
  S.cam.dist = Math.max(8, Math.min(70, S.cam.dist * zoom));
}, { passive: false });
// pinching over the menus must not zoom the whole page
addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });

// =====================================================================
// Movement & interaction
// =====================================================================
// Solid things on the floor you're on: the vault (ground floor), other bases' shields
function solidAt(wx, wy, now) {
  const x = Math.floor(wx), y = Math.floor(wy), c = chunkAtTile(x, y); if (!c || !c.owner) return false;
  if (S.f === 0) for (const v of [c.vault, ...G.DIRS.map(([a, b]) => S.chunks.get(G.ck(c.cx + a, c.cy + b))?.vault)]) if (v && G.inVault(v, x, y)) return true;
  return false;
}
// Tower walls: upstairs you're boxed in; on the ground floor you can only pass through the front door
function wallHit(ax, ay, bx, by) {
  if (S.f > 0) { const tc = S.chunks.get(S.towerChunk); return !tc || !tc.foot || !G.inFoot(tc.foot, bx, by); }
  for (const p of [[bx, by], [ax, ay]]) { const c = chunkAtTile(Math.floor(p[0]), Math.floor(p[1])); if (c && c.foot) return G.wallBlocks(c.foot, 0, ax, ay, bx, by); }
  return false;
}
function blocked(x, y, now, fx = S.x, fy = S.y) {
  const r = 0.3;
  if (solidAt(x - r, y - r, now) || solidAt(x + r, y - r, now) || solidAt(x - r, y + r, now) || solidAt(x + r, y + r, now)) return true;
  for (const [ox, oy] of [[-r, -r], [r, -r], [-r, r], [r, r]]) if (wallHit(fx + ox, fy + oy, x + ox, y + oy)) return true;
  return false;
}
function findInteract() {
  let best = null; const consider = (d, text, act) => { if (!best || d < best.d) best = { d, text, act }; };
  const [dx, dy] = G.districtOfChunk(...G.chunkOf(S.x, S.y)), H = G.hubSites(dx, dy);
  if (districtOpenC(dx, dy) && S.f === 0) {
    if (dx === 0 && dy === 0) {
      const convX = H.center.x, convZ = H.center.y - 12;
      if (Math.abs(S.x - convX) < 11.5 && Math.abs(S.y - convZ) < 4.5) {
        consider(Math.abs(S.y - convZ) - 2, '🤖 Global Robot Conveyor — Browse & hire robots', () => padsMode().openRobotShop('robots'));
      }
    }
    if (H.works) for (const w of G.WORKS) { const site = H.works[w.id], dw = dist(S.x, S.y, site.x, site.y); if (dw < 14) consider(dw - 3, `${w.icon} Help build ${w.name} (+25% here)`, () => openModal('works')); }
  }
  { const tc = S.f > 0 ? S.chunks.get(S.towerChunk) : chunkAtTile(Math.floor(S.x), Math.floor(S.y));
    if (tc && tc.foot && G.inFoot(tc.foot, S.x, S.y)) { const de = dist(S.x, S.y, tc.foot.elev.x + 1, tc.foot.elev.y + 1); if (de < 2.4) consider(de - 1, `⇅ Elevator (floor ${S.f + 1} of ${tc.floors})`, () => openModal('elevator', tc)); } }  for (const b of BTN.list) if (b.big && btnRoot.visible) { const d = dist(S.x, S.y, b.x, b.z); if (d < 1.4) consider(d - 0.5, `Press: ${b.title} (${b.cost > 0 ? '$' + fmt(b.cost) : 'maxed'})`, () => pressButton(b)); }
  if (S.f === 0) portals.interact(consider, PORTAL_OPTS);
  vips.interact(consider);   /* 🎩 Tower VIPs */
  if (S.pkCpBest && S.f === 0 && (S.pkz || 0) < 0.6) { const P0 = G.PARKOUR.start, d = dist(S.x, S.y, P0.x, P0.y); if (d < 5) consider(d - 1, `🚩 Back up to checkpoint ${S.pkCpBest} (${G.PARKOUR.SECS[S.pkCpBest] || 'top'} next; not timed)`, () => send({ t: 'pkCp' })); }
  if (S.boss && S.revNear) { const R = S.bRevving, f = R ? Math.min(1, (performance.now() - R.at) / R.ms) : 0; consider(-1, R ? `💚 Reviving ${S.revNear.n}... ${Math.round(f * 100)}%` : `💚 ${TOUCH ? 'Tap' : 'Hold F'} to revive ${S.revNear.n} (${G.BOSS.reviveMs / 1000} s)`, () => { if (!S.bRevving) send({ t: 'bossRevive', id: S.revNear.id, on: 1 }); }); }
  if (S.boss) { const d = dist(S.x, S.y, bossView.pos.x, bossView.pos.y); if (d < G.BOSS.hitRange + 0.5) consider(0, '⚔️ F smash · jump + F slam · hold Z heavy · X throw scrap · R dodge', () => {}); }
  const c = chunkAtTile(Math.floor(S.x), Math.floor(S.y));
  if (c && c.owner) {
    let vault = null; for (const ch of [c, ...G.DIRS.map(([a, b]) => S.chunks.get(G.ck(c.cx + a, c.cy + b)))]) if (ch && ch.vault && ch.owner.id === c.owner.id) vault = ch.vault;
    if (vault && S.f === 0 && !(S.me && S.me.padsProto)) {
      const dv = dist(S.x, S.y, vault.cx, vault.cy);
      if (c.owner.id === S.myId) {
        const dp = dist(S.x, S.y, vault.cx - 2.2, vault.cy); if (dp < 1.8) consider(dp - 0.5, '⛏️ Enter the Mine', () => send({ t: 'enterMine' }));
        const db = dist(S.x, S.y, vault.cx + 2.2, vault.cy); if (db < 1.8) consider(db - 0.5, '🔫 Go down to the Basement (M)', () => send({ t: 'enterBsm' }));
        if (dv < G.CORE.reach && dp >= 1.4) {
          if ((S.me.vault || 0) > 0) consider(dv, `💰 Collect $${fmt(S.me.vault)} from your Tower Core`, () => send({ t: 'coreCollect' }));
          else if (!(S.me.coreIn > 0)) consider(dv, `⚡ Pull the Overdrive lever (2× production for ${G.CORE.boostMs / 60000} min)`, () => send({ t: 'coreBoost' }));
          else consider(dv, `⚡ Overdrive recharging: ${Math.ceil(S.me.coreIn / 60000)} min`, () => {});
        }
      }
    }
    if (c.owner.id === S.myId) {
      const lx = Math.floor(S.x), ly = Math.floor(S.y);
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const m = myMachineAt(lx + ox, ly + oy); if (m && G.canUpgrade(m.k)) { const d = dist(S.x, S.y, m.x + 0.5, m.y + 0.5); if (d < 1.6) consider(d + (m.k === 'belt' ? 0.5 : 0), `${G.canUpgrade(m.k) ? 'Upgrade' : 'Configure'} ${G.MACHINES[m.k].name} · ${G.tierName(m.k, G.levelOf(m))}${m.r ? ` (${G.ITEMS[m.r].name})` : ''}`, () => openModal('config', m)); } }
    }
  }
  return best;
}

// =====================================================================
// Main loop
// =====================================================================
let lastSend = 0, lastSX = 0, lastSY = 0, lastT = performance.now(), shadowAt = 0;
const camTarget = new THREE.Vector3(), v3 = new THREE.Vector3();
let lastDraw = 0; const _sunAt = new THREE.Vector3(1e9, 0, 0);
/* ⚡ shader warm-up: ~1 s after you're in, compile the shaders of everything already in the scene (hidden rooms, effects,
   bosses), a few ms per frame, so they don't stall a frame the first time they appear. Once per page load (a full pass
   costs ~10 ms even when nothing is new). renderer.compileAsync is not used: it throws on some of our materials (r170). */
let warmAt = 0, warmQ = null;
function warmShaders(now) {
  if (warmQ && !warmQ.length) return; if (!graphics.canWarm()) return; if (!S.me) return; if (!warmAt) { warmAt = now + 1200; return; } if (now < warmAt) return;
  if (!warmQ) { warmQ = []; const add = (o, d) => { let n = 0; o.traverse(() => n++); if (n > 150 && d < 4) for (const c of o.children) add(c, d + 1); else warmQ.push(o); }; for (const c of scene.children) add(c, 0); }
  const t0 = performance.now();
  while (warmQ.length && performance.now() - t0 < Math.min(2, 100 / graphics.goal)) { const o = warmQ.pop(); if (o.parent || o === scene) { try { renderer.compile(o, camera, scene); graphics.afterCompile(); } catch (e) { console.warn('shader warm-up', e); break; } } }
}
function frame(now) {
  requestAnimationFrame(frame);
  if (_purr && _purr.isOpen()) { lastT = now; return; }   /* 🐱 the Purr Tycoon panel covers the screen: don't draw the world */
  if (graphics.testing) { lastT = now; graphics.render(now, performance.now()); return; }
  const drawFrame = graphics.limit(now, modalKind && !S.inBsm && !S.inPkr);
  const _t0 = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now; const t = now / 1000; SHADER_TIME.value = t;
  if (S.connected && drawFrame) { updatePropBatches(); warmShaders(now); }
  if (S.recPending && S.me && !modalKind) { S.recPending = false; openModal('reccode'); }   /* 🔑 show a new recovery code once nothing else is open */
  if (S.padLaunchPending && !S.padLaunchShown && S.me && S.me.padLaunchPrompt && !modalKind) { S.padLaunchPending = false; S.padLaunchShown = true; S.padLaunchStep = 1; openModal('padLaunch'); }   /* 🚀 one-time Restart/Keep card */
  if (MOMO.hud && (!S.inMine || S.inBsm || !S.connected) && !MOMO.hud.classList.contains('hidden')) MOMO.hud.classList.add('hidden');   /* the Momentum HUD only updates inside the mine: hide it on the way out */
  if (S.connected) { if (S.inBsm) updateBsm(now < (BSM.hs || 0) ? dt * 0.08 : dt, now, t); else if (S.inPads) updatePads(dt, now, t); else if (S.inPkr) updatePkr(dt, now, t); else if (S.inMine) updateMine(dt, now, t); else { updateWorld(dt, now, t); if (S.me && S.me.padsProto) { const _hm = S.chunks.get(G.ck(S.me.home[0], S.me.home[1])); const _ft = _hm ? G.footOf(S.me.home) : null; const _inOwn = !!(_hm && _ft && !S.map && (S.towerChunk === _hm.k || G.inFoot(_ft, S.x, S.y))); if (_hm && _hm.machineGroup && _hm.machineGroup.visible) _hm.machineGroup.visible = false; if (_hm && _hm.vaultGroup && _hm.vaultGroup.visible) _hm.vaultGroup.visible = false; padsMode().updateInTower(dt, now, t, _ft, S.f, _inOwn); visitTowers(dt, now, t, _inOwn); } } updateCommon(dt, now, t); pumpChunkQueue(6); updateFarTerrain(now); treeRebuild(); tickCrate(dt); tickAudio(now); }
  if (!drawFrame) return;
  const drawDt = lastDraw ? Math.min(1, (now - lastDraw) / 1000) : dt; lastDraw = now;
  portals.update(drawDt, t, S.connected && !S.inMine && !S.inBsm && !S.inPkr, PORTAL_OPTS);
  life.update(drawDt, now, t, lifePlace(), { enabled: (graphics.work?.life ?? SETTINGS.life) !== false, quality: qualityLevel, night: S.night || 0 });
  vips.update(dt, t);   /* 🎩 Tower VIPs + ✨ Shiny bands */
  trackPerf(drawDt);
  stylePreviewTick(dt, t);
  if (sun.castShadow) { const hz = SHADOW_HZ;   /* ⚡ cached shadows: redraw when the sun box moved, else 20-60 times a SECOND for moving players and machines (per frame cost 120-240 redraws/s on fast screens) */
    if (now - shadowAt >= 1000 / hz - 1 || _sunAt.distanceToSquared(sun.position) > 1e-6) { shadowAt = now; _sunAt.copy(sun.position); renderer.shadowMap.needsUpdate = true; } }
  if (S.connected) portals.render(graphics.policy.portal || qualityLevel);
  graphics.render(now, _t0);
  if (!_firstFrameDone) _flushFirstFrame();
  perf.cpu += performance.now() - _t0;   /* 📊 time the game's own code + draw submission took this frame (the FPS counter shows the average) */
}
function dailyGrid(me) {   /* the daily quest cards, shown in 📜 Goals (J) and ⭐ Profile (P) */
  const list = el('div', { class: 'grid' });
  for (const q of (me.daily && me.daily.quests) || []) {
    const def = G.DAILY_POOL.find((d) => d.id === q.id); if (!def) continue;
    const prog = q.done ? q.target : Math.min(q.target, Math.max(0, statFor(def) - q.base));
    list.append(el('div', { class: 'card' + (q.done ? ' done' : '') }, el('div', { class: 't' }, def.text(q.target)), el('div', { class: 'bar' }, el('div', { style: `width:${(prog / q.target) * 100}%` })),
      el('div', { class: 'small muted' }, q.done ? '✔ Complete' : `${fmt(prog)} / ${fmt(q.target)} · reward $${fmt(Math.max(40 * me.level, (me.prod || 0) * 300))} + ${G.CRATES[q.key].icon} key`)));
  }
  return list;
}
const statFor = (def) => (S.me && S.me.qstat ? S.me.qstat[def.id] || 0 : 0);
applyQuality(qualityLevel);
const myStyle = () => { const me = S.me; return me ? { lv: me.level, tg: me.guild && me.guild.tag, pk: me.pick, look: myLook() } : {}; };
// ---------- day / night (shared clock, so every player sees the same sky) ----------
const DAY = { top: new THREE.Color(0x2a6fe0), bottom: new THREE.Color(0xd2ecff), fog: new THREE.Color(0xb6daf6) };
const DUSK = { top: new THREE.Color(0x4a2d80), bottom: new THREE.Color(0xff9e5e), fog: new THREE.Color(0xe39a78) };
const NIGHT = { top: new THREE.Color(0x050a1c), bottom: new THREE.Color(0x1b2a4a), fog: new THREE.Color(0x101a30) };
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
// Reflections: every ~10 s the sky (gradient + sun + a ground below the horizon) is captured into an environment map, so
// metal and glass reflect blue sky by day, the sunset at dusk and a dark sky at night.
const envScene = new THREE.Scene(), envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat), envGround = new THREE.Mesh(new THREE.CircleGeometry(400, 24), new THREE.MeshBasicMaterial({ color: 0x3d5a32 }));
envGround.rotation.x = -Math.PI / 2; envGround.position.y = -3; envScene.add(envSky, envGround);
workshopProbe(THREE, envScene);
let skyTarget = null;
let envAt = -1e9, skyEnv = null;
function refreshSkyEnv(now) {
  if (S.inMine) { if (scene.environment !== ROOM_ENV) scene.environment = ROOM_ENV; return; }
  if (now - envAt < 10000 && skyEnv) { if (scene.environment !== skyEnv) scene.environment = skyEnv; return; }
  envAt = now; envGround.material.color.set(0x465468).multiplyScalar(0.25 + 0.75 * (1 - (S.night || 0)));
  const savedPos = envSky.position.clone(); envSky.onBeforeRender = () => {};   // the capture camera sits at the centre
  const rt = pmrem.fromScene(envScene, 0, 0.1, 500);
  skyTarget?.dispose(); skyTarget = rt; skyEnv = rt.texture; scene.environment = skyEnv; envSky.position.copy(savedPos);
}
const LAMP_KEY = '#fff1b8' + JSON.stringify({ emissive: '#fff1b8', ei: 3, rough: 0.4 }); let _lampMat = null;   // street-lamp glow follows the night
const SUN_DUSK = new THREE.Color(0xff9a5a), SUN_NIGHT = new THREE.Color(0x8fa8ff);   // reused every frame (no allocations)
function dayNight(now) {
  const ph = S.dayPh ?? (Date.now() % G.DAY_MS) / G.DAY_MS, h =   /* S.dayPh: debug/screenshot override (0.25 = noon) */
    Math.sin(ph * Math.PI * 2); // h: 1 noon … -1 midnight
  const day = THREE.MathUtils.smoothstep(h, -0.25, 0.35), dusk = Math.max(0, 1 - Math.abs(h) / 0.3);
  const mix = (k) => _c1.copy(NIGHT[k]).lerp(DAY[k], day).lerp(DUSK[k], dusk * 0.6);
  skyMat.uniforms.top.value.copy(mix('top')); skyMat.uniforms.bottom.value.copy(mix('bottom')); FOG_WORLD.color.copy(mix('fog'));
  // nights keep enough moonlight + sky fill that factory floors stay readable (they used to go pitch black)
  sun.intensity = .48 + day * 2.55; hemi.intensity = .48 + day * .33; scene.environmentIntensity = .40 + day * .18;
  hemi.color.set(0x92b3eb).lerp(_c2.set(0xc8e2ff),day);
  hemi.groundColor.set(0x364568).lerp(_c2.set(0x9b8171),day);
  sun.color.copy(_c2.set(0xffe7c2).lerp(SUN_DUSK, dusk * 0.7).lerp(SUN_NIGHT, 1 - day));
  // factory work lights: at night the tower floors glow softly (their own texture as the emissive map), like a lit hall
  for (const fm of [FLOOR_MATS.ground, FLOOR_MATS.upper]) fm.emissiveIntensity = .08 + (1 - day) * .44;
  CEIL_MAT.emissiveIntensity = 1.85 + (1 - day) * .65;
  DECK_REFLECT.value = graphics.policy.reflect === 'Off' ? 0 : (graphics.policy.reflect === 'Planar ground' ? .26 : 1) * (1.15 - day * .32);
  const lamp = _lampMat || (_lampMat = matCache.get(LAMP_KEY)); if (lamp) lamp.emissiveIntensity = 1.5 + (1 - day) * 4;
  kaijuTick(); S.night = 1 - day; skyMat.uniforms.sunAmt.value = day; { const wn = 1 - day, wd = Math.min(1 - wn, dusk), wa = Math.max(0, 1 - wn - wd); skyMat.uniforms.wSky.value.set(wa, wd, wn); } refreshSkyEnv(now); skyMat.uniforms.sunCol.value.set(0xfff2d0).lerp(_c2.set(0xff9a5a), dusk * 0.8);
  // stars come out, tower windows glow warm and the neon reads from far away
  stars.material.opacity = Math.max(0, S.night - 0.35) * 1.5 * (0.85 + 0.15 * Math.sin(now / 900)); stars.visible = stars.material.opacity > 0.02 && !S.inMine;
  for (const gm of [TOWER_MATS.glass, TOWER_MATS.glass0, TOWER_MATS.glassTint]) { gm.emissive.set(0xffc26b); gm.emissiveIntensity = S.night * 0.55; } TOWER_MATS.glassTint.emissiveIntensity = S.night * 0.08;   /* tinted glass keeps its colours at night */
  for (const fm of _farMats.values()) fm.emissiveIntensity = 0.15 + S.night * 1.1;
}
// Basement: Q = previous gun, E = next gun (only guns you own; wraps around)
function bsmCycleGun(dir) {
  const b = S.me && S.me.bsm; if (!b) return;
  const own = G.GUN_IDS.filter((id) => bsmHaveGun(b, id)); if (own.length < 2) { toast('🔒 Unlock another gun in the 🔫 Armory to switch with Q / E', 'bad'); return; }
  const i = own.indexOf(b.gun), id = own[(i + dir + own.length) % own.length]; send({ t: 'bsmGun', id });
}
// Q/E slow camera rotation removed per player feedback (use mouse look or touch drag).
// ---- World Map view: fly the camera up and look around the whole world (X or the 🗺️ Map button) ----
const mapMarker = new THREE.Group();
{
  const beam = new THREE.Mesh(cyl(0.35, 0.35, 30, 10), std('#fde047', { emissive: '#fde047', ei: 2, opacity: 0.5 })); beam.position.y = 15;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.18, 8, 32), glow('#fde047', 3)); ring.rotation.x = Math.PI / 2; ring.position.y = 0.3;
  const lbl = textSprite('📍 You', { color: '#fde047', size: 64, scale: 2.2, bill: true }); lbl.position.y = 32;
  mapMarker.add(beam, ring, lbl); mapMarker.visible = false; worldRoot.add(mapMarker);
}
const MAP_ZOOM = [30, Math.max(1600, 2.4 * G.TOWER.SET * (G.TOWER.MAX_ASC + 1) * G.TOWER.FH)];
function pickMapTower(x, y) {
  if (!S.map || modalKind) return;
  const rect = cv.getBoundingClientRect();
  ndc.set(2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height);
  raycaster.setFromCamera(ndc, camera);
  fitMapTower(raycaster.ray);
}
function fitMapTower(ray = null) {
  const M = S.map; if (!M) return;
  // One box per tower covers the roof and glass sides, including distant low-detail shells.
  const bounds = new THREE.Box3(), hit = new THREE.Vector3();
  let nearest = Infinity, tower;
  for (const c of S.chunks.values()) {
    if (!c.foot || !c.floors) continue;
    const x = c.foot.x0 + G.TOWER.size / 2, y = c.foot.y0 + G.TOWER.size / 2;
    let dist;
    if (ray) {
      bounds.min.set(c.foot.x0, 0, c.foot.y0);
      bounds.max.set(c.foot.x0 + G.TOWER.size, Math.min(c.floors, (c.cut ?? Infinity) + 1) * G.TOWER.FH, c.foot.y0 + G.TOWER.size);
      if (!ray.intersectBox(bounds, hit)) continue;
      dist = ray.origin.distanceTo(hit);
    } else dist = Math.hypot(x - M.x, y - M.y);
    if (dist < nearest) { nearest = dist; tower = { x, y, floors: c.floors }; }
  }
  if (!tower) { if (!ray) toast('Pan closer to a tower first.'); return; }
  M.x = tower.x; M.y = tower.y; M.pitch = 0.18;
  M.height = (tower.floors * G.TOWER.FH + 8) / 2;
  // Fit the vertical span and the widest diagonal at any yaw, leaving space for the HUD.
  const radius = G.TOWER.size / Math.SQRT2, halfFov = Math.tan(Math.PI * 24 / 180);
  const extent = Math.max(M.height + radius * Math.sin(M.pitch), radius / camera.aspect);
  const fill = Math.min(0.67, Math.max(0.4, 1 - 135 / innerHeight));
  M.dist = Math.min(MAP_ZOOM[1], radius + M.height * Math.sin(M.pitch) + extent / (halfFov * fill));
}
$('mapFit').onclick = () => fitMapTower();
$('mapAbove').onclick = () => { if (S.map) Object.assign(S.map, { height: 0, pitch: 1.38, dist: 110 }); };
$('mapLeft').onclick = () => { if (S.map) S.cam.yaw += Math.PI / 6; };
$('mapRight').onclick = () => { if (S.map) S.cam.yaw -= Math.PI / 6; };
$('mapExit').onclick = () => toggleMap(false);
function toggleMap(force) {
  const on = force ?? !S.map; if (on === !!S.map) return;
  if (on) {
    if (S.inMine || !S.connected) return;
    unlockLook(); if (modalKind) closeModal();
    S.map = { x: S.x, y: S.y, dist: 135, height: 0, pitch: 1.05, sent: 0 };
  } else {
    S.map = null; send({ t: 'view', x: null }); FOG_WORLD.near = FOG_NEAR; FOG_WORLD.far = FOG_FAR; mapMarker.visible = false;
    camera.far = Math.max(1600, FOG_FAR + 150); camera.updateProjectionMatrix();
  }
  $('hud').classList.toggle('map-open', on);
  if (on && TOUCH) { const sp = $('mapHint')?.querySelector('span'); if (sp) sp.textContent = 'Tap a tower to focus · drag to pan · pinch to zoom · tap ⟲ ⟳ to orbit'; }
  $('mapHint').classList.toggle('hidden', !on); document.querySelector('#toolbar [data-act=map]')?.classList.toggle('active', on);
}
function mapPan(dx, dy) {   // drag in screen pixels: the ground follows the mouse
  const M = S.map, yaw = S.cam.yaw, sc = M.dist * 0.0021;
  M.x += (-Math.cos(yaw) * dx - Math.sin(yaw) * dy) * sc; M.y += (Math.sin(yaw) * dx - Math.cos(yaw) * dy) * sc;
}
function updateMapView(dt, now) {
  const M = S.map;
  if (!modalKind && document.activeElement !== chatInput) {
    let [f, r] = moveFR();
    if (f || r) { const yaw = S.cam.yaw, sp = M.dist * 0.9 * dt * (S.keys.shift ? 2.5 : 1); M.x += (-Math.sin(yaw) * f + Math.cos(yaw) * r) * sp; M.y += (-Math.cos(yaw) * f - Math.sin(yaw) * r) * sp; }
  }
  S.cam.tx = M.x; S.cam.ty = M.y;   // sun, ground and culling follow the map camera
  const p = M.pitch, d = M.dist;
  setFov(48);
  FOG_WORLD.near = Math.max(450, d * 3.2); FOG_WORLD.far = Math.max(1200, d * 7.5);
  const far = Math.max(2600, FOG_WORLD.far + 500, Math.ceil((d + M.height) / 250) * 1400);
  if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
  camera.position.set(M.x + Math.sin(S.cam.yaw) * Math.cos(p) * d, M.height + Math.sin(p) * d, M.y + Math.cos(S.cam.yaw) * Math.cos(p) * d); camera.lookAt(M.x, M.height, M.y);
  if (now - M.sent > 250) { M.sent = now; send({ t: 'view', x: Math.round(M.x), y: Math.round(M.y) }); }   // load the chunks around where you look
  mapMarker.visible = !M.height; mapMarker.position.set(S.x, S.f * G.TOWER.FH, S.y); mapMarker.scale.setScalar(Math.min(4, Math.max(1, d / 90)));
  mapMarker.children[1].rotation.z = now / 600;
}
// ---- first person: you see through your character's eyes; the mine and the World Map use an overhead view
function firstPerson() { return S.connected && !S.map; }
const aimLocked = () => document.pointerLockElement === cv || TOUCH;
function unlockLook() { if (document.pointerLockElement) document.exitPointerLock(); }
function mouseLook(mx, my) { if (S.inBsm) { BSM.swX += mx; BSM.swY += my; const k = 1 - 0.4 * BSM.ads * (BSM.gunId === 'rifle' ? 1.3 : 1); mx *= k; my *= k; }
  S.cam.yaw -= mx * 0.0025 * SETTINGS.sens; S.cam.look = Math.max(-1.45, Math.min(1.45, S.cam.look - my * 0.0025 * SETTINGS.sens)); }
document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === cv; document.body.classList.toggle('looking', on); if (!on) { setAutoFire(false); if (SETTINGS.tpad) S.mouse.ads = false; } });
const EYE = 1.45;
function setFov(f) { if (f >= 60) f += FOV_ADD; const near = S.inMine || S.inBsm ? NEAR_MINE : NEAR_WORLD; if (camera.fov !== f || camera.near !== near) { camera.fov = f; camera.near = near; camera.updateProjectionMatrix(); } }
// Space jumps; a second Space in mid-air ragdolls you (everyone nearby sees it)
function worldJump() {
  if (S.free || S.inMine || !S.connected || S.map || modalKind || S.rag || (S.me && S.me.stunLeft > 0)) return;
  if (!S.air) { S.air = true; S.jvz = 7.2; S.jz = (S.jz || 0) + 0.001; S.jumps = 1; sfx('jump'); send({ t: 'jump' }); hand.jump = 1; }
  else if (S.jumps === 1 && pkNear() && S.jvz <= 0 && performance.now() - (S.offAt || 0) < 180) { S.jvz = 7.2; S.jumps = 1; S.offAt = 0; sfx('jump'); send({ t: 'jump' }); hand.jump = 1; }   /* 🧗 coyote time: you just stepped off an edge, the jump still counts */
  else if (S.air && S.jvz <= 0 && landingIn() < 0.14) S.jumpBuf = performance.now();   /* ⏱️ jump buffer: about to land, so jump on landing (not the ragdoll) */
  else if (S.jumps === 1 && pkNear()) S.jumpBuf = performance.now();   /* 🧗 on the climb a late press still counts when you land */
  else if (S.jumps === 1 && !pkNear()) { S.jumps = 2; startMyRagdoll(); }
}
function landingIn() { const h = S.air ? S.pkz || 0 : S.jz || 0, z = (S.jz || 0) - h, v = S.jvz || 0; return z <= 0 ? 0 : (v + Math.sqrt(v * v + 48 * z)) / 24; }   /* seconds until you touch down (gravity 24) */
function startMyRagdoll() {
  if (!myView) return; const V = S.vel || { x: 0, y: 0 }, seed = 1 + Math.floor(Math.random() * 2e9);
  myView.startRagdoll(V.x, V.y, seed, S.jvz); S.rag = { until: performance.now() + RAG_MS };
  send({ t: 'rag', seed, vx: +V.x.toFixed(2), vy: +V.y.toFixed(2), vz: +(S.jvz || 0).toFixed(2) }); S.air = false; S.jz = 0; S.jvz = 0; V.x = V.y = 0; sfx('jump');
}
function tickMyRagdoll(now) {
  const p = myView && myView.ragPelvis(); if (p && !blocked(p.x, p.z, now)) { S.x = p.x; S.y = p.z; }
  if (now > S.rag.until || !p) { S.rag = null; if (myView) myView.endRagdoll(); sfx('land'); }
}
// while ragdolled the camera pulls back so you can watch yourself tumble (mouse still orbits)
function placeRagCam() {
  const p = myView.ragPelvis(); setFov(62); const d = 4.6, pitch = 0.42, y0 = p.y + 0.4;
  camera.position.set(p.x + Math.sin(S.cam.yaw) * Math.cos(pitch) * d, y0 + Math.sin(pitch) * d, p.z + Math.cos(S.cam.yaw) * Math.cos(pitch) * d);
  camera.lookAt(p.x, y0, p.z);
}
function setThird(d) { const was = S.tpd || 0; S.tpd = d > 0 ? Math.max(3, Math.min(14, d)) : 0; if (!was && S.tpd && !store.get('ct3_tp')) { store.set('ct3_tp', '1'); toast('📷 Third person: scroll in (or F5) to go back to first person.', 'good'); } }
function placeFirstPerson() {
  const fp = !(S.tpd > 0) && !S.free, A = fp && graphics.policy.bob ? CAMFX.amp : 0;
  setFov(72 + Math.round(CAMFX.fov * 20) / 20);
  const ph = stepper.d / stepper.s, bobY = -A * 0.032 * (0.5 + 0.5 * Math.cos(ph * Math.PI * 2)), sway = A * 0.022 * Math.sin(Math.PI * ph) * (stepper.n & 1 ? 1 : -1);   /* lowest when a foot lands */
  camera.position.set(S.x + Math.cos(S.cam.yaw) * sway, S.camY + (EYE - 0.7) + (S.jz || 0) + CAMFX.land * 0.1 + bobY, S.y - Math.sin(S.cam.yaw) * sway);
  camera.rotation.set(S.cam.look + CAMFX.land * 0.04, S.cam.yaw, fp ? CAMFX.roll + sway * 0.12 : 0, 'YXZ');
  if (S.free) { camera.position.set(S.free.x, S.free.y, S.free.z); camera.rotation.z = 0; return; }
  if (S.tpd > 0) {   /* 📷 pull back behind your shoulder along where you look (shorter indoors so the walls don't swallow it) */
    const inside = S.f > 0 || (S.me && blockedTower()), d = inside ? Math.min(S.tpd, 3.2) : S.tpd, cl = Math.cos(S.cam.look);
    camera.position.x += Math.sin(S.cam.yaw) * cl * d + Math.cos(S.cam.yaw) * 0.55; camera.position.z += Math.cos(S.cam.yaw) * cl * d - Math.sin(S.cam.yaw) * 0.55; camera.position.y = Math.max(S.camY + (S.jz || 0) + 0.3, camera.position.y - Math.sin(S.cam.look) * d + 0.35);
  }
}
function blockedTower() { const F = G.footOf(S.me.home); return S.x >= F.x0 && S.x < F.x1 && S.y >= F.y0 && S.y < F.y1; }
function placeCamera(target, pitch) {
  setFov(48);
  camera.position.set(target.x + Math.sin(S.cam.yaw) * Math.cos(pitch) * S.cam.dist, target.y + Math.sin(pitch) * S.cam.dist, target.z + Math.cos(S.cam.yaw) * Math.cos(pitch) * S.cam.dist);
  camera.lookAt(target);
}
// 🧗 Sky Climb: floating platforms in the Capital (built once; sliders, lifts and ghost tiles move every frame in pkTick)
let pkBuilt = false, pkSentAt = 0, pkGroup = null; const pkDyn = [];
/* 🧗 the server says which day's course is live: swap the shared course and rebuild the platforms (you drop onto whatever is under you) */
function pkUseDay(d, announce) {
  if (!G.pkSetDay(d)) return;
  if (pkGroup) { pkGroup.removeFromParent(); disposeTree(pkGroup); pkGroup = null; } pkDyn.length = 0; pkBuilt = false;
  S.pkCpBest = 0; S.pkRun = null; S.pkCarry = null; if (S.pkOn >= 0) { S.pkOn = -1; if ((S.jz || 0) > 0) { S.air = true; S.jvz = 0; } }
  if (announce) toast(`🧗 A new Sky Climb today: ${G.PARKOUR.SECS.join(' → ')}`, 'good');
}
const pkTime = () => Date.now() / 1000;   /* everyone's course moves on the wall clock, so players see the same sliders */
const pkNear = () => S.f === 0 && !S.inMine && !S.inBsm && Math.hypot(S.x - G.PARKOUR.ax, S.y - G.PARKOUR.ay) < 16;
function buildParkour() {
  pkBuilt = true; const g = new THREE.Group(), K = G.PARKOUR, N = K.P.length; pkGroup = g;
  const SEC_COL = Object.fromEntries(G.PK_SECTIONS.map((x) => [x.id, x.col]));   /* each kind of section keeps its colour, whatever the day's order */
  K.P.forEach((q, i) => {
    const col = q.cp ? '#2dd4bf' : i === N - 1 ? '#fde047' : SEC_COL[q.kind] || '#38bdf8';
    let mat = std(q.cp ? '#134e4a' : '#334155', { metal: 0.5, rough: 0.4 }), rimMat = glow(col, 2.2);
    if (q.bl) { mat = keep(mat.clone()); mat.transparent = true; rimMat = keep(rimMat.clone()); rimMat.transparent = true; }
    const slab = new THREE.Mesh(box(q.sx, G.PK.T, q.sy), mat), rim = new THREE.Mesh(box(q.sx + 0.08, 0.08, q.sy + 0.08), rimMat);
    slab.rotation.y = rim.rotation.y = -q.ro; slab.castShadow = slab.receiveShadow = true;
    const place = (st) => { slab.position.set(st.x, st.h - G.PK.T / 2, st.y); rim.position.set(st.x, st.h - G.PK.T - 0.07, st.y); };   /* the glowing edge sits under the slab */
    place(q); g.add(slab, rim);
    if (q.mv || q.bl) pkDyn.push({ q, slab, rim, mat, rimMat, place });
    if (q.cp) { const f = cachedSprite(`🚩 ${q.cp} · ${K.SECS[q.cp] || 'Top'} next`, { color: '#5eead4', size: 40, scale: 0.45 }); f.position.set(q.x, q.h + 1.9, q.y); g.add(f); }
  });
  const T = K.top, cup = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), glow('#fde047', 4)); cup.position.set(T.x, T.h + 1.4, T.y); g.add(cup); K.cup = cup;
  const pole = new THREE.Mesh(cyl(G.PK.POLE * 0.8, G.PK.POLE, T.h + 3, 12), std('#1e293b', { metal: 0.6 })); pole.position.set(K.ax, (T.h + 3) / 2, K.ay); pole.castShadow = true; g.add(pole);
  const s0 = cachedSprite('🧗 SKY CLIMB · a new course every day · 🏆 daily reward · ⏱️ timed', { color: '#fde68a', size: 44, scale: 0.6 }); s0.position.set(K.start.x, K.start.h + 2.6, K.start.y); g.add(s0);
  const ic = Object.fromEntries(G.PK_SECTIONS.map((x) => [x.id, x.icon])), s2 = cachedSprite('Today: ' + K.order.map((id, i) => `${ic[id]} ${K.SECS[i]}`).join(' → '), { color: '#e2e8f0', size: 40, scale: 0.5 }); s2.position.set(K.start.x, K.start.h + 2.0, K.start.y); g.add(s2);
  const s1 = cachedSprite('🏆 TOP · daily reward', { color: '#fde047', size: 44, scale: 0.55 }); s1.position.set(T.x, T.h + 2.6, T.y); g.add(s1);
  scene.add(g);
}
function pkTick(t) {   /* move the sliders/lifts, fade the ghost tiles (they flicker just before they go) */
  if (!pkBuilt) return; const tt = pkTime();
  for (const d of pkDyn) { const st = G.pkAt(d.q, tt); d.place(st);
    if (d.q.bl) { const B = d.q.bl, fr = (((tt / B.per + B.ph) % 1) + 1) % 1, warn = st.on && fr > B.on - 0.12;
      d.mat.opacity = st.on ? (warn ? 0.45 + 0.4 * (Math.sin(t * 40) > 0) : 1) : 0.1; d.rimMat.opacity = st.on ? 1 : 0.25; d.mat.depthWrite = st.on && !warn; d.slab.castShadow = st.on; } }
  if (G.PARKOUR.cup) G.PARKOUR.cup.rotation.y = t * 1.5;
}
/* 👥 other players: draw them REMOTE_DELAY ms in the past and glide between the two server samples around that time
   (the server sends 10 a second). Past the newest sample they coast on their last speed for a moment, then hold. */
const REMOTE_DELAY = 150;
function remoteGlide(p, now, dt) {
  const B = p.buf; let tx = p.x, ty = p.y, tz = p.pz || 0;
  if (B && B.length) {
    const rt = now - REMOTE_DELAY; let i = B.length - 1; while (i > 0 && B[i].t > rt) i--;
    const a = B[i], b = B[i + 1];
    if (b && rt >= a.t) { const f = Math.min(1, (rt - a.t) / Math.max(1, b.t - a.t)); tx = a.x + (b.x - a.x) * f; ty = a.y + (b.y - a.y) * f; tz = a.z + (b.z - a.z) * f; }
    else if (!b && i > 0) { const q = B[i - 1], over = Math.min(110, rt - a.t), span = Math.max(1, a.t - q.t);   /* past the newest: coast up to 110 ms */
      if (over > 0 && Math.hypot(a.x - q.x, a.y - q.y) < 4) { tx = a.x + ((a.x - q.x) / span) * over; ty = a.y + ((a.y - q.y) / span) * over; } else { tx = a.x; ty = a.y; } tz = a.z; }
    else { tx = a.x; ty = a.y; tz = a.z; }
  }
  const k = damp(30, dt); p.rx += (tx - p.rx) * k; p.ry += (ty - p.ry) * k; p.rz = (p.rz ?? tz) + (tz - (p.rz ?? tz)) * k;   /* a soft edge on coast corrections */
}
/* 🎥 first-person camera feel: head bob in step with the footstep sounds, a little lean into strafes, a wider view while
   sprinting, a springy dip when you land. Menu → Settings → Camera motion turns the bob / lean / FOV kick off. */
const CAMFX = { amp: 0, roll: 0, fov: 0, land: 0, landV: 0 };
const camMotion = () => !graphics.reduced && (graphics.work?.camfx ?? SETTINGS.camfx) !== false;
function tickCamFx(dt, V, sprinting) {
  const sp = S.air || S.free ? 0 : Math.hypot(V.x, V.y), yaw = S.cam.yaw, on = camMotion();
  CAMFX.amp += ((on ? Math.min(1.2, sp / G.walkSpeed) : 0) - CAMFX.amp) * damp(9, dt);
  const side = (V.x * Math.cos(yaw) - V.y * Math.sin(yaw)) / (G.walkSpeed * G.SPRINT);   /* + = moving right */
  CAMFX.roll += ((on && graphics.policy.lean ? -side * 0.03 : 0) - CAMFX.roll) * damp(7, dt);
  CAMFX.fov += ((on && graphics.policy.sprint && sprinting && sp > G.walkSpeed * 1.05 ? 7 : 0) - CAMFX.fov) * damp(5, dt); if (Math.abs(CAMFX.fov) < 0.02) CAMFX.fov = 0;
  const h = Math.min(dt, 0.05); for (let left = dt; left > 1e-4; left -= h) { const st = Math.min(h, left); CAMFX.landV += (-110 * CAMFX.land - 13 * CAMFX.landV) * st; CAMFX.land += CAMFX.landV * st; }   /* spring back up */
}
function updateWorld(dt, now, t) {
  if (!pkBuilt && S.connected) buildParkour();
  pkTick(t);
  const me = S.me;
  updateCapitalConveyor(dt, t);
  if (_dopUI) _dopUI.tick(now);
  const stunned = me && me.stunLeft > 0;
  // movement with a little momentum (snappy on the ground, floaty in the air), gravity for jumps, no input while ragdolled
  const V = S.vel || (S.vel = { x: 0, y: 0 }); let tvx = 0, tvy = 0, sprint = 1;
  if (S.free) {   /* 🎥 free camera: you stand still, the camera flies (WASD, Space up, Shift down) */
    if (S.inMine || S.inBsm || S.map) S.free = null;
    else if (!modalKind && document.activeElement !== chatInput) { const yaw = S.cam.yaw, cl = Math.cos(S.cam.look), sp = 14 * dt; let u = 0;
      let [f, r] = moveFR(); if (S.keys[' ']) u += 1; if (S.keys.shift) u -= 1;
      S.free.x += (-Math.sin(yaw) * cl * f + Math.cos(yaw) * r) * sp; S.free.z += (-Math.cos(yaw) * cl * f - Math.sin(yaw) * r) * sp; S.free.y = Math.max(0.3, Math.min(400, S.free.y + (Math.sin(S.cam.look) * f + u) * sp)); }
  }
  if (!modalKind && document.activeElement !== chatInput && !stunned && !S.map && !S.rag && !S.free && !(S.boss && S.bme && S.bme.ko && performance.now() < S.bme.at + S.bme.ko)) {   /* T19: KO'd = lying down, wait for a revive */
    let [f, r] = moveFR();
    if (f || r) {
      const yaw = S.cam.yaw; let vx = -Math.sin(yaw) * f + Math.cos(yaw) * r, vz = -Math.cos(yaw) * f - Math.sin(yaw) * r; const l = Math.hypot(vx, vz); vx /= l; vz /= l;
      sprint = (S.keys.shift ? G.SPRINT : 1) * moveK(); tvx = vx * G.walkSpeed * sprint; tvy = vz * G.walkSpeed * sprint; S.moving = true;
    }
  }
  const climb = pkNear(), pkT = pkTime();
  { const q = climb && !S.air && S.pkOn >= 0 && G.PARKOUR.P[S.pkOn], c = S.pkCarry, b = q && q.mv && G.pkAt(q, pkT);   /* ride a slider: move with it since last frame */
    if (b && c && c.i === S.pkOn) { S.x += b.x - c.x; S.y += b.y - c.y; } S.pkCarry = b ? { i: S.pkOn, x: b.x, y: b.y } : null; }
  const pkBlk = (x, y) => climb && G.pkHit(x, y, S.jz || 0, pkT) && !G.pkHit(S.x, S.y, S.jz || 0, pkT);   /* already inside one (a slider pushed you)? you can walk out */
  if (!S.rag) {
    const acc = damp(S.air ? 5 : tvx || tvy ? 15 : 22, dt); V.x += (tvx - V.x) * acc; V.y += (tvy - V.y) * acc;   /* a little weight: ~0.15 s to full speed, ~0.1 s to stop */
    if (S.dash) { if (performance.now() < S.dash.until) { V.x = S.dash.vx; V.y = S.dash.vy; } else { S.dash = null; V.x *= 0.3; V.y *= 0.3; } }
    if (Math.abs(V.x) + Math.abs(V.y) > 0.02) {
      const ox = S.x, oy = S.y, nx = S.x + V.x * dt, ny = S.y + V.y * dt;
      const pkOk = (x, y) => { if (!pkBlk(x, y)) return true; const st = G.pkStep(x, y, S.jz || 0, pkT); if (!st) return false;   /* 🧗 a ledge just above your feet: pull yourself up onto it */
        S.jz = st.h; S.air = false; S.jvz = 0; S.jumps = 0; S.pkOn = st.i; return true; };
      if (!blocked(nx, S.y, now) && pkOk(nx, S.y)) S.x = nx; else V.x = 0; if (!blocked(S.x, ny, now) && pkOk(S.x, ny)) S.y = ny; else V.y = 0;
      if (!S.air) footsteps(Math.hypot(S.x - ox, S.y - oy), sprint > 1);
    }
  }
  if (S.air) { const z0 = S.jz || 0; S.jvz -= 24 * dt; S.jz += S.jvz * dt;
    if (climb && S.jvz > 0) { const c = G.pkCeil(S.x, S.y, z0, S.jz, pkT); if (c !== null) { S.jz = c; S.jvz = 0; sfx('land'); } }
    const sp = S.jvz <= 0 && climb ? G.pkSupport(S.x, S.y, z0 + 0.12, pkT) : { i: -1, h: 0 };
    if (S.jz <= sp.h) { const hard = -S.jvz; S.jz = sp.h; S.jvz = 0; S.air = false; S.jumps = 0; S.pkOn = sp.i; S.landKick = Math.min(1, hard / 9); CAMFX.landV = -Math.min(1, hard / 9) * (camMotion() ? 1.7 : 1.1); if (hard > 3) sfx('land');
      if (S.jumpBuf && now - S.jumpBuf < 220) { S.jumpBuf = 0; worldJump(); } } }   /* ⏱️ Space pressed just before landing: jump again right away */
  else if (climb || (S.jz || 0) > 0) { const q = S.pkOn >= 0 && G.PARKOUR.P[S.pkOn], zp = Math.max((S.jz || 0) + 0.12, q && q.mv ? G.pkAt(q, pkT).h + 0.01 : 0);   /* a lift that moved a lot since last frame (low fps) still holds you */
    const sp = climb ? G.pkSupport(S.x, S.y, zp, pkT) : { i: -1, h: 0 };
    const drop = (S.jz || 0) - sp.h, fall = (sp.i < 0 || (sp.i !== S.pkOn && drop > 0.35)) && (S.jz || 0) > 0.01;   /* 🧗 never snap down: a platform further below is landed on by falling (a lift going down still carries you) */
    if (fall) { S.air = true; S.jvz = 0; S.jumps = 1; S.pkOn = -1; S.offAt = now; }   /* walked off, or the tile faded */
    else { S.jz = sp.h; S.pkOn = sp.i; } }
  S.pkz = S.air ? (climb ? G.pkGround(S.x, S.y, S.jz || 0, pkT) : 0) : S.jz || 0;
  if (climb && !S.air && S.pkOn >= 0) { const q = G.PARKOUR.P[S.pkOn];   /* ⏱️ the clock starts when you leave the start pad; 🚩 checkpoints */
    if (S.pkOn === 0) S.pkRun = { t0: now, cp: 0 };
    else if (q.cp && S.pkRun && q.cp > S.pkRun.cp) { S.pkRun.cp = q.cp; toast(`🚩 Checkpoint ${q.cp} · ${G.PARKOUR.SECS[q.cp - 1]} done · ⏱️ ${((now - S.pkRun.t0) / 1000).toFixed(1)} s. Next: ${G.PARKOUR.SECS[q.cp] || 'the top'}`, 'good'); sfx('quest'); }
    if (q.cp) S.pkCpBest = Math.max(S.pkCpBest || 0, q.cp); }
  { if (!S.air && S.pkOn === G.PARKOUR.P.length - 1 && now - pkSentAt > 30000) { pkSentAt = now; send({ t: 'pkTop', ms: S.pkRun ? Math.round(now - S.pkRun.t0) : 0 }); S.pkRun = null; } }
  S.landKick = Math.max(0, (S.landKick || 0) - dt * 4);
  tickCamFx(dt, V, !!S.keys.shift && !!(tvx || tvy));
  if (S.rag) tickMyRagdoll(now);
  { const a = +S.cam.yaw.toFixed(2), l = +S.cam.look.toFixed(2), turned = Math.abs(a - (S.sentA ?? 99)) > 0.03 || Math.abs(l - (S.sentL ?? 99)) > 0.04;   /* where you look travels with your moves */
    if (now - lastSend > 66 && (S.x !== lastSX || S.y !== lastSY || (turned && now - lastSend > 110))) { lastSend = now; lastSX = S.x; lastSY = S.y; S.sentA = a; S.sentL = l; send({ t: 'move', x: +S.x.toFixed(3), y: +S.y.toFixed(3), a, l, z: +(S.pkz || 0).toFixed(2) }); } }
  if (!S.map) { const k = damp(18, dt); S.cam.tx += (S.x - S.cam.tx) * k; S.cam.ty += (S.y - S.cam.ty) * k; }
  // which tower am I inside? (drives the cut-away view)
  if (S.f === 0) { const c0 = chunkAtTile(Math.floor(S.x), Math.floor(S.y)); S.towerChunk = c0 && c0.foot && G.inFoot(c0.foot, S.x, S.y) ? c0.k : null; }
  S.camY = (S.camY ?? 0) + ((S.f * G.TOWER.FH + 0.8) - (S.camY ?? 0)) * damp(8, dt);
  if (S.map) updateMapView(dt, now); else if (S.rag && myView && myView.rag) placeRagCam(); else if (firstPerson()) placeFirstPerson(); else { S.camPk = (S.camPk || 0) + ((S.pkz || 0) - (S.camPk || 0)) * damp(6, dt); camTarget.set(S.cam.tx, S.camY + S.camPk, S.cam.ty); placeCamera(camTarget, S.cam.pitch); }
  ascTick(dt, now);   /* ⭐ J7 ceremony camera + sky beams */
  { const ch = $('crosshair'), hide = !firstPerson() || !!modalKind; if (ch.classList.contains('hidden') !== hide) ch.classList.toggle('hidden', hide); }
  dayNight(now);
  // world boss
  const B = S.boss;
  if (B && now - (S.bossSeen || 0) < 2000) {
    const bg = bossView.group, P = bossView.pos; if (!bg.visible) { P.x = B.x; P.y = B.y; } bg.visible = true;
    // position: replay a charge locally (smooth at 22 m/s), otherwise glide toward the server position
    const C = S.bCharge; let charging = false;
    if (C && now >= C.at) { const f = Math.min(1, ((now - C.at) / 1000) * C.speed / Math.max(C.len, 0.1)); P.x = C.x0 + (C.x1 - C.x0) * f; P.y = C.y0 + (C.y1 - C.y0) * f; charging = f < 1; if (f >= 1 && now - C.at > 600 + (C.len / C.speed) * 1000) S.bCharge = null; }
    else { const k = Math.min(1, dt * 6); P.x += (B.x - P.x) * k; P.y += (B.y - P.y) * k; }
    bg.position.set(P.x, 0, P.y);
    const fx = C ? C.x1 : B.fx !== undefined ? P.x + B.fx : S.x, fy = C ? C.y1 : B.fy !== undefined ? P.y + B.fy : S.y; let want = Math.atan2(-(fy - P.y), fx - P.x) - Math.PI / 2 + Math.PI;
    let dr = want - bg.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); bg.rotation.y += dr * Math.min(1, dt * (charging ? 20 : 5));
    const dazed = (S.bDaze || 0) > now || (B.daze && !(S.bDaze > 0)), rage = !!B.rage, sp = rage ? 5 : 3;
    bossView.arms.forEach((a, i) => (a.rotation.x = charging ? -1.3 : dazed ? 0.35 : Math.sin(t * sp + i * Math.PI) * 0.5));
    bossView.torso.position.y = 5.2 + Math.sin(t * 2) * 0.1; bg.rotation.z = dazed ? Math.sin(t * 3) * 0.08 : 0; bg.rotation.x = charging ? 0.18 : 0;
    bossView.stars.visible = dazed; if (dazed) bossView.stars.rotation.y = t * 4;
    bossView.flash = Math.max(0, bossView.flash - dt);
    const core = bossView.core.material; core.emissive.set(rage ? '#ef4444' : '#f97316'); core.emissiveIntensity = (dazed ? 10 + Math.sin(t * 14) * 6 : 4) + bossView.flash * 40; bossView.core.scale.setScalar(dazed ? 1.5 : 1);
    bossView.eye.material.emissive.set(rage ? '#ff0000' : '#ff2244'); bossView.eye.material.emissiveIntensity = rage ? 8 + Math.sin(t * 10) * 3 : 5;
    if (S.stomp) {
      const left = S.stomp.at - now; bossView.ring.visible = left > -200;
      const f = 1 - Math.max(0, left) / S.stomp.warn; bossView.ring.scale.setScalar(Math.max(0.1, f * S.stomp.r)); bossView.ring.material.opacity = 0.35 + f * 0.5;
      if (left <= 0 && !S.stomp.played) { S.stomp.played = true; sfx('stomp', { x: P.x, z: P.y }); burstWorld(P.x, P.y, '#a8a29e', 40, 0.3); }
      if (left < -300) S.stomp = null;
    } else bossView.ring.visible = false;
    // charge lane: a red strip from the Titan to where it will stop
    if (C && now < C.at + 150) {
      const f = 1 - Math.max(0, C.at - now) / C.warn, ang = Math.atan2(C.y1 - C.y0, C.x1 - C.x0);
      bossView.laneG.position.set((C.x0 + C.x1) / 2, 0, (C.y0 + C.y1) / 2); bossView.laneG.rotation.y = -ang; bossView.lane.scale.set(C.len + 2, C.w * 2, 1);
      bossView.lane.visible = true; bossView.lane.material.opacity = 0.2 + f * 0.45 + (f > 0.7 ? Math.sin(now / 40) * 0.12 : 0);
    } else bossView.lane.visible = false;
    if (charging && Math.random() < dt * 30) burstWorld(P.x, P.y, '#78716c', 3, 0.2);
    // scrap rain: circles fill up, rocks fall in the last half second
    const Rn = S.bRain;
    for (let i = 0; i < bossView.rain.length; i++) {
      const v = bossView.rain[i], sp2 = Rn && Rn.spots[i];
      if (!sp2 || now > Rn.at + 250) { v.grp.visible = false; continue; }
      const left = Rn.at - now, f = 1 - Math.max(0, left) / Rn.warn; v.grp.visible = true; v.grp.position.set(sp2[0], 0, sp2[1]);
      v.disc.scale.setScalar(Rn.r * Math.max(0.05, f)); v.edge.scale.setScalar(Rn.r); v.disc.material.opacity = 0.15 + f * 0.4;
      const drop = Math.max(0, Math.min(1, (500 - left) / 500)); v.rock.visible = left < 500; v.rock.position.y = 22 * (1 - drop) + 0.6; v.rock.rotation.set(t * 5, t * 3, 0);
    }
    if (Rn && now >= Rn.at && !Rn.played) { Rn.played = true; for (const [x, y] of Rn.spots) burstWorld(x, y, '#a8a29e', 14, 0.25); sfx('stomp', { x: Rn.spots[0][0], z: Rn.spots[0][1] }); }
    if (Rn && now > Rn.at + 300) S.bRain = null;
    const BB = G.BOSS, me2 = S.bme, ko = me2 && me2.ko && now < me2.at + me2.ko, dB = dist(S.x, S.y, P.x, P.y), free = !modalKind && document.activeElement !== chatInput && !ko;
    { S.revNear = null; let rd = BB.reviveRange; if (!ko && S.bDowns) for (const id in S.bDowns) { const d0 = S.bDowns[id]; if (now > d0.until) { delete S.bDowns[id]; continue; } const dd = dist(S.x, S.y, d0.x, d0.y); if (dd < rd) { rd = dd; S.revNear = { id, ...d0 }; } }   /* T19: hold F next to a KO'd teammate */
      if (S.bRevving && ((!TOUCH && !S.keys.f) || !S.revNear)) { send({ t: 'bossRevive', on: 0 }); S.bRevving = null; } }
    if (!S.air) S.airHit = false;
    if (S.revNear) { /* holding F revives instead of smashing */ } else if (free && S.keys.f && S.air && !S.airHit && dB < BB.hitRange + BB.atk.air.reach) { S.airHit = true; send({ t: 'hit', k: 'air' }); handPoke(); }
    else if (free && S.keys.f && !S.air && dB < BB.hitRange && now - (S.lastHit || 0) > BB.hitCooldown) { S.lastHit = now; send({ t: 'hit' }); handPoke(); }
    if (free && S.keys.z && !S.zAt) S.zAt = now;
    if (S.zAt && !S.keys.z) { if (free && now - S.zAt >= BB.atk.heavy.hold && dB < BB.hitRange) { send({ t: 'hit', k: 'heavy' }); handPoke(); } S.zAt = 0; }
    if (free && S.keys.x && !S.xWas && me2 && me2.sc > 0) { send({ t: 'hit', k: 'throw' }); handPoke(); } S.xWas = !!S.keys.x;
    { const hud = $('bossMe'), show = dB < 40; hud.classList.toggle('hidden', !show);
      if (show) { const hp = me2 ? me2.hp / me2.max : 1; $('bmHp').style.width = (hp * 100).toFixed(0) + '%'; $('bmScrap').textContent = '🔩 ' + (me2 ? me2.sc : 0);
        const ch = $('bmCharge'), cf = S.zAt ? Math.min(1, (now - S.zAt) / BB.atk.heavy.hold) : 0; ch.classList.toggle('hidden', !S.zAt); ch.classList.toggle('full', cf >= 1); ch.firstChild.style.width = (cf * 100).toFixed(0) + '%';
        const kb = $('bmKo'); kb.classList.toggle('hidden', !ko); if (ko) kb.querySelector('b').textContent = Math.ceil((me2.at + me2.ko - now) / 1000); } }
    { const L = S.bDowns ? Object.values(S.bDowns) : []; bossView.downs.forEach((m, i) => { const d = L[i]; m.visible = !!d; if (d) { m.position.set(d.x, 0.17, d.y); m.scale.setScalar(1 + 0.15 * Math.sin(t * 6)); } }); }
    { const L = B.sc || []; bossView.scraps.forEach((m, i) => { const c = L[i]; m.visible = !!c; if (c) { m.position.set(c[1], 0.4 + Math.sin(t * 3 + i) * 0.12, c[2]); m.rotation.set(t, t * 1.3, 0); } }); }
    for (let i = bossThrows.length - 1; i >= 0; i--) { const th = bossThrows[i], f = (now - th.t0) / 450; if (f >= 1) { bossThrows.splice(i, 1); burstWorld(P.x, P.y, '#fbbf24', 10, 5); continue; } }
    bossView.thrown.forEach((m, i) => { const th = bossThrows[i]; m.visible = !!th; if (th) { const f = (now - th.t0) / 450; m.position.set(th.x0 + (P.x - th.x0) * f, 1.6 + Math.sin(f * Math.PI) * 4 + 3.4 * f, th.y0 + (P.y - th.y0) * f); m.rotation.set(t * 9, t * 7, 0); } });
    if (Math.floor(now / 500) !== S.bossBarTick) { S.bossBarTick = Math.floor(now / 500); updateBossBar(); }
  } else { bossView.group.visible = false; bossView.lane.visible = false; for (const v of bossView.rain) v.grp.visible = false; for (const m of bossView.scraps) m.visible = false; for (const m of bossView.downs) m.visible = false; S.bDowns = null; $('bossMe').classList.add('hidden'); }
  // boss combo HUD
  { const bc = S.bCombo, left = bc ? G.BOSS.comboWindow - (now - bc.at) : 0, h = $('bossCombo'), show = !!(S.boss && bc && bc.n >= 2 && left > 0 && !S.inMine);
    if (h) { h.classList.toggle('hidden', !show); if (show) { h.querySelector('.cn').textContent = bc.n; h.querySelector('.cm').textContent = '×' + G.bossComboMult(bc.n).toFixed(2); h.querySelector('.cbar').style.width = (left / G.BOSS.comboWindow) * 100 + '%'; } } }

  tickWorldParticles(dt, t); juiceTick(now);
  placeSun(S.cam.tx, S.cam.ty);
  ground.scale.setScalar(Math.max(1, (FOG_FAR + 150) / 300, S.map ? S.map.dist * 4.5 / 300 : 0));
  ground.position.set(S.cam.tx, -0.05, S.cam.ty);   /* 2.5 cm under the far landscape, 5 cm under chunk ground */
  // players
  if (myView && me) { myView.update(dt, t, S.x, S.y, { sn: stunned, yOff: S.f * G.TOWER.FH + 0.1 + (S.pkz || 0), ...myStyle(), self: true, jz: Math.max(0, (S.jz || 0) - (S.pkz || 0)), face: Math.atan2(Math.cos(S.cam.yaw), -Math.sin(S.cam.yaw)) }); if (!myView.rag) myView.g.visible = !firstPerson() || S.tpd > 0 || !!S.free; if (myView.label) myView.label.visible = false;   /* 🏷️ you never see your own nametag */ }
  updateHand(dt, t);
  for (const [id, p] of S.players) {
    const v = playerViews.get(id); if (!v) continue; remoteGlide(p, now, dt);
    const pc = chunkAtTile(Math.floor(p.x), Math.floor(p.y)), pf = p.f || 0;
    v.g.visible = !v.rag && !(pc && pc.cut !== undefined && pf > pc.cut);   // while ragdolled the body is drawn by the ragdoll instead
    v.update(dt, t, p.rx, p.ry, { ...p, look: lookFor(id, p.lq) || undefined, yOff: pf * G.TOWER.FH + 0.1 + (p.rz ?? p.pz ?? 0) });
  }
  // chunks animate
  S.frameN = (S.frameN || 0) + 1;
  for (const c of S.chunks.values()) { if (c.machineGroup || c.vaultGroup || c.detailGroup) { const dx = c.ox + 16 - camera.position.x, dz = c.oy + 16 - camera.position.z, d2 = dx * dx + dz * dz, mine = c.k === S.towerChunk; const hn = c.near ? 1.25 : 1, hs = c.detailShell ? 1.2 : 1; c.setNear(mine || d2 < MACHINE_LOD * MACHINE_LOD * hn * hn); c.setShellLod(mine || d2 < SHELL_LOD * SHELL_LOD * hs * hs); /* margins so a tower at the edge does not flicker */ } }
  { const R2 = COVER_LOD * COVER_LOD; for (const c of S.chunks.values()) if (c.cover) { const dx = c.ox + 16 - camera.position.x, dz = c.oy + 16 - camera.position.z, on = dx * dx + dz * dz < R2 * (c.coverOn ? 1.2 : 1); if (on !== c.coverOn || c.coverDensity !== graphics.policy.foliage) { c.coverOn = on; c.coverDensity = graphics.policy.foliage; for (const m of c.cover) { m.visible = on && c.coverDensity > 0; if (m.isInstancedMesh) m.count = Math.round(m.instanceMatrix.count * c.coverDensity / 100); } } } }   /* ⚡ LOD: tiny ground cover only near you */
  for (const c of S.chunks.values()) { if (Math.abs(c.ox + 16 - S.cam.tx) < 60 && Math.abs(c.oy + 16 - S.cam.ty) < 50 && (c.k === S.towerChunk || chunkAtTile(Math.floor(S.x), Math.floor(S.y)) === c || (S.frameN + c.cx) % 4 === 0)) c.animate(t); }
  // items: the ore riding every visible line (computed locally from the line's machines and a shared clock)
  renderLineItems(now, t, dt);
  // meteors
  let mn = 0;
  for (const m of S.meteors) { const age = (m.age || 0) / 1000, fall = Math.max(0, 1 - age / 1.2); _m.makeRotationY(t * 3 + m.id); _m.setPosition(m.x - fall * 8, 0.6 + fall * 40, m.y - fall * 6); meteorMesh.setMatrixAt(mn++, _m); m.age = (m.age || 0) + dt * 1000; }
  flushInst(meteorMesh, mn);
  raidFrame(t, dt);
  animateWorks(t);
  BELT_MATS.forEach((m, i) => { m.map.offset.x = -(t * 3 * G.BELT_TIERS[i].speed) % 1; });
  updateButtons(dt);
  S.interact = modalKind ? null : findInteract();
  // HUD bits
  const [dx, dy] = G.districtOfChunk(...G.chunkOf(S.x, S.y)), c = chunkAtTile(Math.floor(S.x), Math.floor(S.y));
  const tcH = S.towerChunk && S.chunks.get(S.towerChunk);   // (floor number in the HUD)
  setText('where', `${districtOpenC(dx, dy) ? G.districtName(districtIdx(dx, dy)) : 'Wilderness'}${c && c.owner ? ' · ' + (c.owner.id === S.myId ? 'your land' : c.owner.name) : ''}${tcH && tcH.floors ? ` · ⇅ Floor ${S.f + 1}/${tcH.floors}` : ''}`);
  updateVisitorBar(c, tcH);
  tickDrones(dt, t, now);
  tickNewsTicker(now);
  if (now - (MM.drawn || 0) >= 33) { MM.drawn = now; drawMinimap(now); }   // ~30 fps: smooth turning, gliding players, eased zoom
}
function pickSwing(dt, t, holding) {   /* the pickaxe in your hand: swings while you mine, sways a little otherwise */
  { const ph = mining.swing % 1, sm = (u) => u * u * (3 - 2 * u);
    const sw = !holding ? 0 : ph < 0.3 ? 1 - sm(ph / 0.3) * 1.32 : ph < 0.8 ? -0.32 - (ph - 0.3) * 0.08 : -0.36 + 1.36 * ((ph - 0.8) / 0.2) ** 2;   /* 1 = strike, < 0 = wound up */
    if (!holding) mining.swing = 0;
    mining.sw = holding ? sw : (mining.sw || 0) * Math.exp(-dt * 10);
    const b = mining.sw, P = FP_PICK, V = S.vel || { x: 0, y: 0 }, walk = Math.min(1, Math.hypot(V.x, V.y) / G.walkSpeed); mining.bob = (mining.bob || 0) + dt * 9 * walk;
    const bx = Math.sin(mining.bob) * 0.012 * walk, by = -Math.abs(Math.cos(mining.bob)) * 0.016 * walk + Math.sin(t * 1.8) * 0.005;
    fpPick.rotation.set(P.rx - b * 1.05, P.ry - Math.max(0, b) * 0.12, P.rz + bx * 2, 'YXZ');
    fpPick.position.set(P.x + bx - Math.max(0, b) * 0.05, P.y + by - Math.max(0, b) * 0.07 + Math.max(0, -b) * 0.04, P.z - b * 0.07); }
}
function updateMine(dt, now, t) {
  if (_mine2 && _mine2.on()) { if (myView) myView.g.visible = false; const ch = $('crosshair'), hide = !!modalKind; if (ch.classList.contains('hidden') !== hide) ch.classList.toggle('hidden', hide); return _mine2.update(dt, now, t); }
  tickMineFx(dt, t); tickProcFx(dt, t);
  for (let left = dt; left > 0; left -= 1 / 60) mineMove(Math.min(left, 1 / 60));   // small steps: no tunnelling through blocks
  if (mineCollides(MP.x, MP.y, MP.z)) MINE_SPAWN();                                // the mine refilled around you
  setFov(72);
  camera.position.set(MINE_ORIGIN.x + MP.x, MINE_ORIGIN.y + MP.y + 1.55, MINE_ORIGIN.z + MP.z);
  camera.rotation.set(S.cam.look, S.cam.yaw, 0, 'YXZ');
  lantern.position.copy(camera.position);
  const center = v3.set(MINE_ORIGIN.x + MW / 2, MH - 2, MINE_ORIGIN.z + MD / 2);
  sun.position.set(center.x + 10, center.y + 40, center.z + 10); sun.target.position.copy(center);
  if (myView) myView.g.visible = false;
  { const ch = $('crosshair'), hide = !!modalKind; if (ch.classList.contains('hidden') !== hide) ch.classList.toggle('hidden', hide); }
  // hover / mine
  let hoverIdx = -1, hoverInst = -1, hx = 0, hy = 0, hz = 0;
  if (mineBlocks && !modalKind) {
    if (aimLocked()) { ndc.set(0, 0); raycaster.setFromCamera(ndc, camera); } else setRay();
    const hits = raycaster.intersectObject(mineBlockMesh, false);
    if (hits.length && hits[0].instanceId !== undefined && hits[0].distance < 5) {
      const idx = mineInstToIdx[hits[0].instanceId]; hx = idx % MW; hz = Math.floor(idx / MW) % MD; hy = Math.floor(idx / (MW * MD));
      if (mineExposed(hx, hy, hz)) { hoverIdx = idx; hoverInst = hits[0].instanceId; }
    }
  }
  if (hoverIdx >= 0) { crack.visible = true; crack.position.set(hx + 0.5, hy + 0.5, hz + 0.5); mining.aim = [hx, hy, hz]; } else { crack.visible = false; mining.aim = null; }
  const holding = holdFire() && hoverIdx >= 0;
  if (holding && mining.target !== hoverIdx) { mineInstScale(mining.inst, mining.target, 1); mining.target = hoverIdx; mining.prog = 0; mining.inst = hoverInst; }
  if (holding) {
    const id = mineBlocks[hoverIdx], B = G.BLOCKS[id], need = G.breakTime(id, S.me.mine.ench.efficiency, S.me.pick, G.pmSpeed(S.me) * ((S.mineRush || 0) > performance.now() ? G.RUSH.speed : 1));
    const M = S.me.mine, bpFull = !G.prisonLv(S.me, 'autosell') && Object.values(M.bp).reduce((a, n) => a + n, 0) >= G.bpCap(M);
    if (bpFull) { if (!mining.fullWarned) { toast('🎒 Backpack full! Sell at the chest (or buy a bigger backpack).', 'bad'); mining.fullWarned = true; } }
    else {
      mining.fullWarned = false;
      const swingsPer = Math.max(2.5, Math.min(7, 3 / need));   // swing rhythm: quick taps on soft blocks, heavy blows on hard ones
      if (Math.floor(mining.prog * swingsPer) !== Math.floor((mining.prog + dt) * swingsPer)) {
        mining.pulse = 1; sfx('dig', { hard: B.hard });
        const fx = hx + 0.5 + (camera.position.x - MINE_ORIGIN.x - hx - 0.5) * 0.5, fz = hz + 0.5 + (camera.position.z - MINE_ORIGIN.z - hz - 0.5) * 0.5;
        for (let i = 0; i < 3; i++) parts.push({ x: fx, y: hy + 0.6, z: fz, vx: (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * 2.5, vz: (Math.random() - 0.5) * 3, t: 0.5, c: new THREE.Color(B.color) });
      }
      mining.prog += dt; mining.swing += dt * swingsPer;
      const f = Math.min(1, mining.prog / need);
      crackSkin.visible = f > 0.05; crackSkin.position.copy(crack.position); crackSkin.material.map = CRACK_TEX[Math.min(CRACK_TEX.length - 1, Math.floor(f * CRACK_TEX.length))];
      if (f >= 1) {
        // break it NOW (the server confirms; if it refuses, the block comes back)
        send({ t: 'mine', x: hx, y: hy, z: hz });
        mining.opt.push({ idx: hoverIdx, id, t: now });
        burst(hx, hy, hz, B.color, 16); mineBlocks[hoverIdx] = 0; rebuildMine();
        sfx('break'); { const now2 = performance.now(), gap = now2 - (mining.lastBreak || 0); mining.lastBreak = now2; mining.kick = Math.max(mining.kick, 0.12 + 0.38 * Math.min(1, gap / 700)); }   // fast mining = small taps, slow = a firmer thud mining.inst = -1; mining.target = null; mining.prog = 0; crackSkin.visible = false;
        if (id >= 6 && !B.lucky) { sfx('gem'); addFloat(MINE_ORIGIN.x + hx + 0.5, hy + 1.2, MINE_ORIGIN.z + hz + 0.5, `+ ${B.name}`, B.color); }
      }
    }
  } else { if (mining.target !== null) mineInstScale(mining.inst, mining.target, 1); mining.target = null; mining.prog = 0; mining.inst = -1; crackSkin.visible = false; }
  // hit squash on the target block
  mining.pulse = Math.max(0, mining.pulse - dt * 7);
  if (mining.target !== null && mining.inst >= 0) mineInstScale(mining.inst, mining.target, 1 - 0.07 * mining.pulse);
  // blocks the server never confirmed (backpack full, too fast...) come back after a moment
  if (mining.opt.length && now - mining.opt[0].t > 1500) { for (const o of mining.opt.filter((o) => now - o.t > 1500)) if (!mineBlocks[o.idx]) mineBlocks[o.idx] = o.id; mining.opt = mining.opt.filter((o) => now - o.t <= 1500); rebuildMine(); }
  // the pickaxe in your hand: swings while you mine, sways a little otherwise
  if (fpPickLv !== S.me.pick) { fpPickLv = S.me.pick; buildPickTool(S.me.pick); }
  { const L = myLook(); if (L) buildGrip(L); }
  fpPick.visible = !modalKind;
  pickSwing(dt, t, holding);
  mining.kick = Math.max(0, mining.kick - dt * 6);
  if (mining.kick > 0) camera.rotation.x += Math.sin(mining.kick * 9) * 0.005 * mining.kick;
  // particles
  let n = 0;
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.t += dt; p.vy -= 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.t > 1.2) { parts.splice(i, 1); continue; } }
  for (const p of parts) { _m.makeRotationY(p.t * 6); _m.setPosition(p.x, p.y, p.z); particles.setMatrixAt(n, _m); particles.setColorAt(n, p.c); n++; }
  flushInst(particles, n);
  // the sell chest on the rim
  const dc = Math.hypot(MP.x - (MW + 5.5), MP.z - MD / 2), da = MINE_FX.anvil ? Math.hypot(MP.x - MINE_FX.anvil[0], MP.z - MINE_FX.anvil[1]) : 99;
  const di = MINE_FX.infuser ? Math.hypot(MP.x - MINE_FX.infuser[0], MP.z - MINE_FX.infuser[1]) : 99;
  S.interact = !modalKind && di < 2.2 && MP.y >= MH - 0.1 ? { d: di, text: '🔮 Open the Infuser (runes)', act: () => { workshopTab = 'runes'; openModal('enchants'); } } : !modalKind && da < 2.2 && MP.y >= MH - 0.1 ? { d: da, text: '🛠️ Open the Mine Workshop', act: () => openModal('enchants') } : !modalKind && dc < 2.2 && MP.y >= MH - 0.1 ? { d: dc, text: '💠 Sell your backpack for Shards', act: () => send({ t: 'mineSell' }) } : null;
  { const th = G.mineTheme(S.me.mine.rank); setText('where', `${th.name} Mine (rank ${G.RANKS[S.me.mine.rank]})${MP.y < MH - 0.5 ? ` · depth ${Math.ceil(MH - MP.y)}` : ''}`); }
}
function cashChip(amount, gain) {
  const host = document.querySelector('#stats .cash'); if (!host) return;
  const c = document.createElement('span'); c.className = 'cashchip ' + (gain ? 'gain' : 'spend'); c.textContent = (gain ? '+$' : '−$') + fmt(amount);
  host.append(c); setTimeout(() => c.remove(), 1100);
  host.classList.remove('flash-gain', 'flash-spend'); void host.offsetWidth; host.classList.add(gain ? 'flash-gain' : 'flash-spend');
  if (gain && amount > 1000) sfx('cash');
}
/* 🎮 each mode's own HUD: its key live counters, big, at the bottom centre. The tower panel (top left) is the world's HUD;
   the mine and Basement show their own panels. The Sky Climb gets one too. */
const MODEBAR = { at: 0, k: '', flash: 0 };
function modeBarPills(now) {
  const me = S.me; if (!me) return null; const P = (icon, label, val, pct, cls) => ({ icon, label, val: String(val), pct: pct === undefined || pct === null ? null : Math.max(0, Math.min(1, pct)), cls: cls || '' });
  if (S.inBsm && me.bsm) { const b = me.bsm, L = G.combatLevel(b.xp), x0 = G.SKILL_XP[L] || 0, x1 = G.SKILL_XP[L + 1] || x0 + 1;
    return { mode: 'bsm', pills: [P('🕳️', 'Floor · best B' + b.best, 'B' + BSM.depth, null, 'big'), P('👾', BSM.clear ? 'Find the hatch' : 'Enemies', BSM.clear ? 'Clear!' : BSM.ents.size), P('🔩', 'Scrap', fmt(b.scrap || 0)), P('⚔️', 'Combat level', L, (b.xp - x0) / (x1 - x0))] }; }
  if (S.inMine && me.mine.v2) return null;   /* public/mine.js has its own HUD */
  if (S.inMine) { const M = me.mine, cap = G.bpCap(M), used = Object.values(M.bp).reduce((a, n) => a + n, 0), lv = G.skillLevel(M.xp || 0), a = G.SKILL_XP[lv], b2 = G.SKILL_XP[Math.min(G.MINING_MAX, lv + 1)], auto = !!G.prisonLv(me, 'autosell');
    return { mode: 'mine', pills: [auto ? P('💠', 'Shards (auto-sell)', fmt(M.shards || 0), null, 'big') : P('🎒', used >= cap ? 'Backpack full · sell!' : 'Backpack', `${used} / ${cap}`, used / cap, 'big' + (used >= cap ? ' full' : '')),
      ...(auto ? [] : [P('💠', 'Shards', fmt(M.shards || 0))]), P('⛏️', 'Mining level', lv, lv >= G.MINING_MAX ? 1 : ((M.xp || 0) - a) / Math.max(1, b2 - a)),
      P('💲', 'Ore value', $('mpMult').textContent), P('📜', 'Contract', $('mpCtr').textContent), P('⚡', 'Ore Rush', $('mpRush').textContent), P('🕳️', 'Mined', $('mpReset').textContent)] }; }
  if (!S.f && pkNear() && ((S.pkz || 0) > 0.6 || S.pkRun)) { const K = G.PARKOUR, cp = S.pkRun ? S.pkRun.cp : S.pkCpBest || 0;
    return { mode: 'climb', pills: [P('⏱️', S.pkRun ? 'Timed run' : 'Not timed (start pad)', S.pkRun ? ((now - S.pkRun.t0) / 1000).toFixed(1) + ' s' : '—', null, 'big'), P('🚩', 'Checkpoint', `${cp} / ${K.CP.length}`, cp / K.CP.length), P('🧗', 'Next', K.SECS[cp] || 'The top!')] }; }
  return null;
}
/* 🎛️ each mode's top-right panel is its HUD (the counters above) and its buttons sit in one bar at the bottom centre (#modeActions).
   The buttons are moved there once (same elements, same handlers); on touch screens everything stays in the panel. */
const MODE_UI = {
  mine: { panel: () => $('minePanel'), after: () => $('minePanel').querySelector('.mp-head'), move: () => [...$('minePanel').querySelectorAll('.mp-actions'), $('minePanel').querySelector('.mp-hint')] },
  bsm:  { panel: () => $('bsmPanel'), after: () => $('bsmPanel').querySelector('.mp-head'), move: () => [...$('bsmPanel').querySelectorAll('.mp-actions')] },
};
function modeActionsFor(mode) {
  if (TOUCH) return null; const U = MODE_UI[mode], panel = U && U.panel(); if (!panel) return null;
  let bar = $('modeActions'); if (!bar) { bar = el('div', { id: 'modeActions' }); $('hud').append(bar); }
  let grp = bar.querySelector(`[data-m="${mode}"]`);
  if (!grp) { grp = el('div', { class: 'ma-group hidden', 'data-m': mode }); for (const n of U.move()) if (n) grp.append(n); bar.append(grp); panel.classList.add('hud-merged'); }
  return grp;
}
function updateModeBar(now) {
  if (now - MODEBAR.at < 150) return; MODEBAR.at = now;
  const box = $('modeBar'); if (!box) return; const o = S.connected && !S.map ? modeBarPills(now) : null;
  { /* the HUD lives in the mode's panel (top right) when it has one; the buttons bar shows that mode's buttons */
    const U = o && MODE_UI[o.mode], panel = !TOUCH && U && U.panel(), grp = panel ? modeActionsFor(o.mode) : null, bar = $('modeActions');
    if (bar) { for (const g of bar.children) g.classList.toggle('hidden', g !== grp || panel.classList.contains('hidden')); bar.className = o ? 'ma-' + o.mode : ''; }
    const host = panel || $('hud'), anchor = panel ? U.after() : null;
    if (panel && anchor && anchor.nextElementSibling !== box) anchor.after(box); else if (!panel && box.parentElement !== host) host.append(box);
    box.classList.toggle('in-panel', !!panel); }
  $('stats').classList.toggle('hidden', !!(S.inMine || S.inBsm));   /* the tower panel belongs to the world */
  const k = o ? JSON.stringify(o) : ''; if (k === MODEBAR.k) return; MODEBAR.k = k;
  box.classList.toggle('hidden', !o); if (!o) return; box.className = 'mb-' + o.mode + (box.parentElement && box.parentElement.id !== 'hud' ? ' in-panel' : '');
  box.innerHTML = ''; for (const p of o.pills) box.append(el('div', { class: 'mb-pill ' + p.cls }, el('i', {}, p.icon), el('div', { class: 'mb-txt' }, el('b', {}, p.val), el('span', {}, p.label), p.pct === null ? null : el('div', { class: 'mb-bar' }, el('div', { style: `width:${Math.round(p.pct * 100)}%` })))));
}
function updateCommon(dt, now, t) {
  updateModeBar(now);
  tickClouds(dt);
  if (S.me) {   // the cash counter rolls toward the real number instead of jumping
    S.cashShown = cashRoll(JUICE.cash, S.me.cash, now);   /* J2: eased tween, lands exactly on the real number */
    if (S.cashShown !== JUICE.cash.shown) { JUICE.cash.shown = S.cashShown; setText('cash', '$' + fmt(S.cashShown)); }
  }
  for (let i = S.floats.length - 1; i >= 0; i--) {
    const f = S.floats[i]; f.t += dt; f.h += dt * 1.2; v3.set(f.x, f.h, f.y).project(camera);
    f.el.style.left = ((v3.x + 1) / 2) * innerWidth + 'px'; f.el.style.top = ((1 - v3.y) / 2) * innerHeight + 'px'; f.el.style.opacity = String(Math.max(0, 1 - f.t / 1.6));
    if (f.t > 1.6) { f.el.remove(); S.floats.splice(i, 1); }
  }
  const pr = $('prompt'); if (S.interact) { setHTML(pr, (TOUCH ? '👆 Tap here · ' : '<kbd>F</kbd> ') + escHTML(S.interact.text)); pr.classList.remove('hidden'); } else pr.classList.add('hidden');
  if (S.event) setHTML('event', `<div class="ev-title">${S.event.icon} ${S.event.name} <span class="small muted">${Math.max(0, Math.ceil((S.eventEnd - now) / 1000))}s</span></div><div class="small">${S.event.desc}</div>`);
}
const mm = $('minimap'), mctx = mm.getContext('2d');
// ---------- minimap: round, turns with your view, drawn every frame at your screen's resolution ----------
// Terrain: each chunk is painted once into a 64x64 thumbnail (2 px per tile, with grain) and cached; a frame is a few blits.
// Zoom is continuous (wheel / buttons ease toward a target). Players are arrows in their colour, facing where they face;
// your home, the Capital and the World Boss stay pinned to the rim, pointing the way, when they're off the map.
const MM_SIZE = 220, MM = { range: 64, target: 64, thumbs: new Map(), last: 0 };
const mmZoom = (f) => { MM.target = Math.max(22, Math.min(170, MM.target * f)); };
mm.addEventListener('wheel', (e) => { e.preventDefault(); mmZoom(e.deltaY > 0 ? 1.18 : 1 / 1.18); }, { passive: false });
mm.addEventListener('click', () => toggleMap());
for (const [id, f] of [['mmIn', 1 / 1.45], ['mmOut', 1.45]]) { const b = $(id); if (b) b.onclick = (e) => { e.stopPropagation(); mmZoom(f); }; }
function mmResize() { const d = Math.min(3, devicePixelRatio || 1), px = Math.round(MM_SIZE * d); if (mm.width !== px) { mm.width = mm.height = px; } MM.dpr = mm.width / MM_SIZE; }
addEventListener('resize', mmResize); mmResize();
function mmThumb(cv) {
  const key = cv.k + '|' + (cv.owner ? cv.owner.id + cv.owner.color : '') + '|' + (cv.floors || 0); let t = MM.thumbs.get(cv.k);
  if (t && t.key === key) return t.c;
  const R = 2, N = CH * R, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), img = g.createImageData(N, N), D = img.data, hub = G.isHubChunk(cv.cx, cv.cy);
  const road = G.isRoadChunk(cv.cx, cv.cy), m3 = (v) => ((v % 3) + 3) % 3, vert = road && m3(cv.cx) === 2, hor = road && m3(cv.cy) === 2, mid = N / 2;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const lx = px >> 1, ly = py >> 1, i = ly * CH + lx, o = (py * N + px) * 4, n = (G.hash2(cv.ox * R + px, cv.oy * R + py, 5) - 0.5) * 16;
    let rgb;
    if (hub && !cv.owner) { const grid = (cv.ox + lx) % 4 === 0 || (cv.oy + ly) % 4 === 0; rgb = grid ? [176, 164, 134] : [204, 192, 160]; }   // paved plaza
    else if (cv.owner) rgb = [138, 145, 158];
    else rgb = BIOME_RGB[cv.tiles.biome[i]];
    /* 🛣️ streets: dark road with a yellow centre dash, light sidewalks */
    const rd = road ? G.roadAt(cv.cx, cv.cy, lx, ly) : 0;
    if (rd === 2) {
      const inV = vert && G.roadAt(cv.cx, cv.cy, lx, 0) === 2, inH = hor && G.roadAt(cv.cx, cv.cy, 0, ly) === 2;
      rgb = (inV !== inH) && ((inV && (px === mid || px === mid - 1) && (py >> 3) & 1) || (inH && (py === mid || py === mid - 1) && (px >> 3) & 1)) ? [236, 196, 60] : [58, 62, 72];
    } else if (rd === 1) rgb = [190, 192, 196];
    const dep = cv.tiles.dep[i]; if (dep && !cv.owner) { const k = DEP_RGB[dep - 1]; rgb = [rgb[0] * 0.45 + k[0] * 0.55, rgb[1] * 0.45 + k[1] * 0.55, rgb[2] * 0.45 + k[2] * 0.55]; }
    // soft shading toward the bottom-right of every tile: the map reads as ground, not flat paint
    const sh = (px & 1) + (py & 1) === 2 ? -6 : 0;
    D[o] = rgb[0] + n + sh; D[o + 1] = rgb[1] + n + sh; D[o + 2] = rgb[2] + n + sh; D[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  if (cv.owner) { g.strokeStyle = cv.owner.color; g.globalAlpha = 0.9; g.lineWidth = 2; g.strokeRect(1, 1, N - 2, N - 2); g.globalAlpha = 1; }
  MM.thumbs.set(cv.k, { key, c }); if (MM.thumbs.size > 500) MM.thumbs.delete(MM.thumbs.keys().next().value);
  return c;
}
function drawMinimap(now) {
  if (!mm.offsetParent) return;   // hidden (mine, small screens)
  const dt = Math.min(0.1, (now - (MM.last || now)) / 1000); MM.last = now;
  MM.range += (MM.target - MM.range) * Math.min(1, dt * 10);   // smooth zoom
  const d = MM.dpr, W = MM_SIZE, cxp = W / 2, cyp = W / 2, Rr = W / 2 - 3, range = MM.range, sc = Rr / range, yaw = S.cam.yaw, cs = Math.cos(yaw), sn = Math.sin(yaw);
  const toMap = (x, y) => { const ox = (x - S.x) * sc, oy = (y - S.y) * sc; return [ox * cs - oy * sn, ox * sn + oy * cs]; };   // world -> map offset (turned)
  const g = mctx; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, W);
  g.save(); g.beginPath(); g.arc(cxp, cyp, Rr, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#132030'; g.fillRect(0, 0, W, W);
  // the world, turned so the way you're looking points up
  g.save(); g.translate(cxp, cyp); g.rotate(yaw); g.scale(sc, sc); g.translate(-S.x, -S.y); g.imageSmoothingEnabled = range > 60; g.imageSmoothingQuality = 'low';
  const [pcx, pcy] = G.chunkOf(S.x, S.y), rc = Math.ceil(range / CH) + 1;
  for (let dy = -rc; dy <= rc; dy++) for (let dx = -rc; dx <= rc; dx++) { const cv = S.chunks.get(G.ck(pcx + dx, pcy + dy)); if (cv && cv.tiles) g.drawImage(mmThumb(cv), cv.ox, cv.oy, CH, CH); }
  // towers to scale: a soft shadow, the owner's colour, a glow that grows with height; yours pulses gold
  const marks = [], px1 = 1 / sc;
  for (let dy = -rc; dy <= rc; dy++) for (let dx = -rc; dx <= rc; dx++) {
    const cv = S.chunks.get(G.ck(pcx + dx, pcy + dy)); if (!cv || !cv.floors || !cv.owner) continue;
    const F = G.footOf([cv.cx, cv.cy]), w = F.x1 - F.x0, h = F.y1 - F.y0, mine = cv.owner.id === S.myId;
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(F.x0 + 2.5 * px1, F.y0 + 2.5 * px1, w, h);
    g.shadowColor = cv.owner.color; g.shadowBlur = Math.min(18, 3 + cv.floors * 0.4) * d; g.fillStyle = cv.owner.color; g.globalAlpha = 0.9; g.fillRect(F.x0, F.y0, w, h); g.globalAlpha = 1; g.shadowBlur = 0;
    g.lineWidth = (mine ? 2.4 : 1.1) * px1; g.strokeStyle = mine ? `rgba(255,210,63,${0.65 + 0.35 * Math.sin(now / 300)})` : 'rgba(255,255,255,.7)'; g.strokeRect(F.x0, F.y0, w, h);
    if (!mine && cv.floors >= 5) marks.push({ x: F.x0 + w / 2, y: F.y0 + h / 2, text: String(cv.floors) });
  }
  // meteors / falling keys during events
  if (S.drops && S.drops.length) { g.fillStyle = '#fb923c'; for (const d of S.drops) { g.beginPath(); g.arc(d.x, d.y, 3 * px1, 0, 7); g.fill(); } }
  if (S.meteors && S.meteors.length) { g.fillStyle = S.event && S.event.type === 'keyfall' ? '#93c5fd' : '#fde047'; for (const m of S.meteors) { g.beginPath(); g.arc(m.x, m.y, 1.8 * px1, 0, 7); g.fill(); } }
  g.restore();
  // players: arrows in their colour, pointing where they face (positions are the smoothed ones, so they glide)
  for (const [id, p] of S.players) {
    const [mx, my] = toMap(p.rx ?? p.x, p.ry ?? p.y); if (mx * mx + my * my > (Rr - 4) ** 2) continue;
    const v = playerViews.get(id), fr = v ? v.g.rotation.y : 0, ang = Math.atan2(Math.cos(fr), Math.sin(fr)) + yaw;   // their facing on the turned map
    g.save(); g.translate(cxp + mx, cyp + my); g.rotate(ang); g.fillStyle = p.ct ? '#ff4d6d' : p.c || '#f8fafc'; g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(0, -5.5); g.lineTo(4, 4); g.lineTo(0, 2); g.lineTo(-4, 4); g.closePath(); g.fill(); g.stroke(); g.restore();
    if (range < 70 && p.n) { g.font = '600 9px Inter, sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(p.n, cxp + mx, cyp + my - 9); g.fillStyle = '#e2e8f0'; g.fillText(p.n, cxp + mx, cyp + my - 9); }
  }
  // tower heights (upright text)
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const m of marks) { const [mx, my] = toMap(m.x, m.y); if (mx * mx + my * my > (Rr - 10) ** 2) continue; g.font = '700 10px Inter, sans-serif'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(m.text, cxp + mx, cyp + my); g.fillStyle = '#fff'; g.fillText(m.text, cxp + mx, cyp + my); }
  // soft vignette at the edge
  { const vg = g.createRadialGradient(cxp, cyp, Rr * 0.72, cxp, cyp, Rr); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = vg; g.fillRect(0, 0, W, W); }
  g.restore();
  // pins: home, the Capital, district hubs, the boss. On the map they sit where they are; off the map they hug the rim with an arrow
  const pins = [];
  if (S.me && S.me.home) { const F = G.footOf(S.me.home); pins.push({ x: (F.x0 + F.x1) / 2, y: (F.y0 + F.y1) / 2, icon: '🏠', rim: true }); }
  for (const h of hubs.values()) { const H = G.hubSites(h.dx, h.dy), cap = h.dx === 0 && h.dy === 0; pins.push({ x: H.center.x, y: H.center.y, icon: cap ? '👑' : '🏙️', rim: cap }); }
  if (S.boss) pins.push({ x: S.boss.x, y: S.boss.y, icon: '🤖', rim: true, hot: true });
  for (const pn of pins) {
    let [mx, my] = toMap(pn.x, pn.y); const dd = Math.hypot(mx, my), lim = Rr - 13, off = dd > lim;
    if (off && !pn.rim) continue;
    if (off) { mx *= lim / dd; my *= lim / dd; }
    g.save(); g.translate(cxp + mx, cyp + my);
    if (off) { const a = Math.atan2(my, mx); g.rotate(a); g.fillStyle = pn.hot ? '#f87171' : '#fde68a'; g.beginPath(); g.moveTo(12, 0); g.lineTo(7, -4); g.lineTo(7, 4); g.closePath(); g.fill(); g.rotate(-a); g.fillStyle = 'rgba(15,23,42,.85)'; g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill(); }
    if (pn.hot) { g.strokeStyle = `rgba(248,113,113,${0.4 + 0.4 * Math.sin(now / 200)})`; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.stroke(); }
    g.font = (off ? 11 : 13) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(pn.icon, 0, 1); g.restore();
  }
  // you: a gold arrow in the middle, always pointing up (the map turns instead)
  g.save(); g.translate(cxp, cyp); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4 * d;
  g.fillStyle = '#ffd23f'; g.strokeStyle = '#1a1206'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.5); g.lineTo(-6.5, 7); g.closePath(); g.fill(); g.stroke(); g.restore();
  // rim: a ring with tick marks every 30 degrees and N / E / S / W that turn with the map
  g.save(); g.translate(cxp, cyp);
  const rg = g.createLinearGradient(0, -Rr, 0, Rr); rg.addColorStop(0, 'rgba(255,255,255,.35)'); rg.addColorStop(1, 'rgba(255,255,255,.1)');
  g.lineWidth = 3; g.strokeStyle = rg; g.beginPath(); g.arc(0, 0, Rr, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 12; i++) { const a = yaw + (i * Math.PI) / 6; g.strokeStyle = i % 3 ? 'rgba(255,255,255,.25)' : 'rgba(255,255,255,.55)'; g.lineWidth = i % 3 ? 1 : 2; g.beginPath(); g.moveTo(Math.sin(a) * (Rr - 1), -Math.cos(a) * (Rr - 1)); g.lineTo(Math.sin(a) * (Rr - (i % 3 ? 5 : 8)), -Math.cos(a) * (Rr - (i % 3 ? 5 : 8))); g.stroke(); }
  for (const [lbl, k] of [['N', 0], ['E', 1], ['S', 2], ['W', 3]]) {
    const a = yaw + (k * Math.PI) / 2, x = Math.sin(a) * (Rr - 15), y = -Math.cos(a) * (Rr - 15);
    if (lbl === 'N') { g.fillStyle = 'rgba(15,23,42,.9)'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); }
    g.fillStyle = lbl === 'N' ? '#f87171' : 'rgba(226,232,240,.8)'; g.font = `800 ${lbl === 'N' ? 11 : 9}px Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(lbl, x, y + 0.5);
  }
  g.restore();
}
requestAnimationFrame(frame);
// Finds flat pieces whose top faces sit at (almost) the same height and overlap: the recipe for z-fighting. Instanced meshes are
// skipped (machines/trees are proper solids). Used by scripts/check.js.
function zAudit(root = scene) {
  // Flat-topped shapes only (boxes, planes, discs, rings, cylinders): two of those whose top faces sit at (almost) the same
  // height and overlap flicker. Instanced meshes are checked per instance (up to 3000 instances each).
  const FLAT = new Set(['BoxGeometry', 'PlaneGeometry', 'CircleGeometry', 'RingGeometry', 'CylinderGeometry', 'RoundedBoxGeometry']);
  const list = [], out = [], bb = new THREE.Box3(), gb = new THREE.Box3(), im = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  const add = (o, m, box) => { if (!isFinite(box.max.y) || box.max.x - box.min.x < 0.05 || box.max.z - box.min.z < 0.05) return; list.push({ top: box.max.y, x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z, decal: !!m.userData.decal, transparent: !!m.transparent, name: `${o.geometry.type}[${(box.max.x - box.min.x).toFixed(2)}x${(box.max.y - box.min.y).toFixed(2)}x${(box.max.z - box.min.z).toFixed(2)} #${m.color ? m.color.getHexString() : '?'} @${((box.min.x + box.max.x) / 2).toFixed(1)},${box.max.y.toFixed(2)},${((box.min.z + box.max.z) / 2).toFixed(1)}]` }); };
  root.traverseVisible((o) => {
    if (!o.isMesh || o.isSprite || !o.geometry || !FLAT.has(o.geometry.type)) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!m || m.depthTest === false || m.visible === false) return;
    // a box rotated off the axes has no level top face
    const q = new THREE.Quaternion(); o.getWorldQuaternion(q); const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q); if (Math.abs(Math.abs(up.y) - 1) > 1e-3 && o.geometry.type !== 'PlaneGeometry' && o.geometry.type !== 'CircleGeometry' && o.geometry.type !== 'RingGeometry') return;
    if (o.isInstancedMesh) {
      if (o.count > 3000) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, im); im.premultiply(o.matrixWorld); gb.copy(o.geometry.boundingBox).applyMatrix4(im); add(o, m, gb.clone()); }
    } else { bb.setFromObject(o); add(o, m, bb.clone()); }
  });
  list.sort((a, b) => a.top - b.top);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length && list[j].top - list[i].top <= 0.008; j++) {
    const a = list[i], b = list[j]; if (a.decal !== b.decal || (a.transparent && b.transparent)) continue;
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
    if (ox > 0.05 && oz > 0.05) out.push(a.name + ' & ' + b.name);
    if (out.length > 40) return out;
  }
  return out;
}
window.__ct = { mine2: () => mine2(), visit: () => VISIT, solo: () => SOLOV, handP0: HAND_P0, life, portals, bsmGallery, bsmPose, pkMode: () => pkMode(), purr: () => purrMode(), pads: () => padsMode(), S, send, HOLD, BTN, clouds, openModal, closeModal, pkUseDay, music, mining, MP, fpGun, fpHand, fpPick, FP_PICK, BSM, camera, scene, crack, zAudit, startMyRagdoll, renderer, gtaoPass, bloomPass, sun, audioFx, ambState, audio, stylePrev: () => stylePrev }; // debug hook for the console and the test scripts
