// Crazy Tycoon World v3: 3D browser client (three.js)
// Streams chunks around the player, renders bases, hubs, players, items, and the private prison mine.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { createMusic } from './music.js';
import { createSfx } from './sfx.js';
import { createRanchUI } from './ranch.js';   // 🐾 Critter Ranch menu (public/ranch.js)
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { prop, createPropBatch } from './models.js';   // 📦 real 3D props (CC0 glTF models in public/models)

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
  reflectedLight.indirectDiffuse += skyC * rimF * (material.diffuseColor * 0.75 + 0.05);
  reflectedLight.indirectDiffuse += skyC * material.diffuseColor * 0.08;
}
#endif
`;
// ---------- custom shader effects (patched into the standard materials, so lighting/shadows/fog still work) ----------
const SHADER_TIME = { value: 0 }, DETAIL_STR = { value: 1 };   // DETAIL_STR: how strongly the real surface textures show (per quality)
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
let FOG_NEAR = 140, FOG_FAR = 380;   // set per quality level (VIEW_TIERS)   // the server streams lite chunks out to 6 chunks (192 tiles), so the view can reach far
const FOG_WORLD = new THREE.Fog(0xb9d4ee, FOG_NEAR, FOG_FAR), FOG_MINE = new THREE.Fog(0x0c0a12, 25, 70);
scene.fog = FOG_WORLD;
// Near plane 0.25 (not 0.1): depth precision depends almost entirely on it, and a tiny near plane makes far-away surfaces
// a few cm apart flicker (z-fighting). The mine uses 0.12 because you press your face against blocks there.
const NEAR_WORLD = 0.25, NEAR_MINE = 0.12;
const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, NEAR_WORLD, 1600);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color(0x3d7bd9) }, bottom: { value: new THREE.Color(0xd6e8f7) }, sunDir: { value: new THREE.Vector3(30, 55, 18).normalize() }, sunCol: { value: new THREE.Color(0xfff2d0) }, sunAmt: { value: 1 } },
  vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunAmt; varying vec3 vP; void main(){ vec3 d = normalize(vP - cameraPosition); float h = d.y; vec3 c = mix(bottom, top, smoothstep(-0.05, 0.5, h)); float s = max(dot(d, sunDir), 0.); c += sunCol * (pow(s, 900.) * 6. + pow(s, 24.) * 0.35 + pow(s, 4.) * 0.08) * sunAmt; gl_FragColor = vec4(c, 1.); }',
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), skyMat); sky.frustumCulled = false; sky.onBeforeRender = () => sky.position.copy(camera.position); scene.add(sky);
sky.renderOrder = -2;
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
  m.frustumCulled = false; m.renderOrder = -1; scene.add(m); return { m, list };
})();
function tickClouds(dt) {
  const cx = camera.position.x, cz = camera.position.z, m = clouds.m; m.visible = qualityLevel > 0 && !S.inMine;
  if (!m.visible) return;
  for (const cl of clouds.list) {
    cl.x += dt * 2.2; const rx = ((cl.x - cx) % 700 + 1050) % 700 - 350, rz = ((cl.z - cz) % 700 + 1050) % 700 - 350;
    for (const [dx, dy, dz, ps, idx] of cl.puffs) { _m.makeScale(cl.s * ps * 1.4, cl.s * ps * 0.75, cl.s * ps); _m.setPosition(cx + rx + dx * cl.s, cl.y + dy * cl.s, cz + rz + dz * cl.s); m.setMatrixAt(idx, _m); }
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
function syncSize() { renderer.setSize(innerWidth, innerHeight); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); const pr = renderer.getPixelRatio(); gradePass.uniforms.texel.value.set(1 / (innerWidth * pr), 1 / (innerHeight * pr)); }
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); syncSize(); });

// ---------- settings & adaptive graphics quality ----------
const SETTINGS = Object.assign({ adv: {}, quality: 'auto', scale: 'auto', volume: 0.5, music: 0.35, amb: 0.6, sens: 1, fps: false, tpad: false }, (() => { try { return JSON.parse(localStorage.getItem('ct3_settings') || '{}'); } catch { return {}; } })());
const saveSettings = () => { try { localStorage.setItem('ct3_settings', JSON.stringify(SETTINGS)); } catch {} };
const QUALITY_IDS = { extreme: 4, ultra: 3, high: 2, medium: 1, low: 0 };
let qualityLevel = SETTINGS.quality === 'auto' ? 2 : QUALITY_IDS[SETTINGS.quality] ?? 2;
/* 🎛️ Advanced graphics (Menu → Settings): each one overrides the quality preset; 'auto' = what the preset picks */
const ADV = () => (SETTINGS.adv ||= {});
// How far things are drawn, per quality level (low, medium, high, ultra, extreme): machines + ore, full tower detail,
// fog, and how many chunks the server streams around you (lite ring radius).
const VIEW_TIERS = [
  { machine: 36, shell: 80, line: 36, fogNear: 110, fogFar: 300, far: 5 },
  { machine: 42, shell: 95, line: 42, fogNear: 125, fogFar: 340, far: 6 },
  { machine: 48, shell: 110, line: 48, fogNear: 140, fogFar: 380, far: 6 },
  { machine: 70, shell: 180, line: 60, fogNear: 180, fogFar: 480, far: 8 },
  { machine: 90, shell: 240, line: 70, fogNear: 210, fogFar: 540, far: 8 },   /* was 120/320/90/240/620/10: twice the draw calls of Ultra for a little more horizon */
];
const VIEW_NOW = { far: 6 }; let AUTO_DPR = 1, COVER_LOD = 60;
function applyDyn() { if (SETTINGS.scale !== 'auto') return; renderer.setPixelRatio(AUTO_DPR * perf.dyn); aoScale = Math.min(1, (devicePixelRatio || 1) / renderer.getPixelRatio()) * 0.5; syncSize(); }   /* ⚡ dynamic resolution step (no full applyQuality) */
function applyQuality(q) {
  qualityLevel = q;
  // Render scale: Extreme supersamples (renders at 1.5x the screen, e.g. 4K for a 1440p monitor, and scales down: the
  // crispest image); Ultra renders at native res. Menu -> Render scale overrides it.
  const dpr = devicePixelRatio || 1, auto0 = q === 4 ? Math.min(dpr, 2) : q === 3 ? Math.min(dpr, 2) : q === 2 ? Math.min(dpr, 1.5) : q === 1 ? 1 : 0.75;   // >1.5 costs a lot of fill rate on normal PCs
  AUTO_DPR = auto0; const auto = auto0 * (perf.dyn || 1);   /* ⚡ dynamic resolution: trackPerf lowers perf.dyn (down to 60%) while frames are slow */
  renderer.setPixelRatio(SETTINGS.scale === 'auto' ? auto : Math.min(3, dpr * Number(SETTINGS.scale)));
  renderer.shadowMap.needsUpdate = true;
  gradePass.uniforms.sharp.value = q >= 3 ? 0.55 : q === 2 ? 0.35 : 0;
  renderer.shadowMap.enabled = q > 0; renderer.shadowMap.type = q >= 2 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  const A = ADV(), sh0 = A.shadow === undefined || A.shadow === 'auto' ? null : +A.shadow;
  sun.castShadow = sh0 === null ? q > 0 : sh0 > 0; renderer.shadowMap.enabled = sun.castShadow;
  const ao = A.ao && A.ao !== 'auto' ? A.ao : 'off';   /* ⚡ baked AO decals (machines, wall feet) replace the real-time pass on every preset; Advanced can still turn GTAO on */
  gtaoPass.enabled = ao !== 'off';
  if (ao === 'high') { gtaoPass.updateGtaoMaterial({ radius: 0.8, samples: 16 }); gtaoPass.updatePdMaterial({ samples: 8, rings: 2 }); }   /* Extreme was 24 / 16 */
  else if (ao === 'low') { gtaoPass.updateGtaoMaterial({ radius: 0.6, samples: 8 }); gtaoPass.updatePdMaterial({ samples: 6, rings: 2 }); }
  bloomPass.enabled = A.bloom !== 'off'; bloomPass.strength = A.bloom === 'soft' ? 0.25 : 0.42;
  { const ext = q === 4 ? 90 : 45; Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext }); sun.shadow.camera.updateProjectionMatrix(); }
  // 8x MSAA on Extreme at native res; a supersampled frame is already smooth, so it keeps 4x
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) { const want = A.msaa && A.msaa !== 'auto' ? +A.msaa : 4;   /* 8x on Extreme cost a lot of bandwidth for no visible gain */ if (rt.samples !== want) { rt.samples = want; rt.dispose(); } }
  { const k = A.view && A.view !== 'auto' ? +A.view : 1, v0 = VIEW_TIERS[q], v = { machine: v0.machine * k, shell: v0.shell * k, line: v0.line * k, fogNear: v0.fogNear * k, fogFar: v0.fogFar * k, far: Math.max(3, Math.min(10, Math.round(v0.far * k))) };
    VIEW_NOW.far = v.far; COVER_LOD = Math.min(80, 40 + v.machine * 0.4); MACHINE_LOD = v.machine; SHELL_LOD = v.shell; LINE_VIS_DIST = v.line; FOG_NEAR = v.fogNear; FOG_FAR = v.fogFar; if (!S.map) { FOG_WORLD.near = FOG_NEAR; FOG_WORLD.far = FOG_FAR; } if (typeof send === 'function' && S.connected) send({ t: 'farView', r: v.far }); }
  const size = sh0 ? sh0 : q === 4 ? 4096 : q === 3 ? 4096 : q === 2 ? 2048 : 1024;   /* Extreme was 8192 */
  if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  aoScale = Math.min(1, (devicePixelRatio || 1) / renderer.getPixelRatio()) * 0.5;   /* ⚡ GTAO at half resolution (the denoise pass hides it) */
  syncSize();
  DETAIL_STR.value = q === 0 ? 0 : q === 1 ? 0.6 : 1;
}
const perf = { frames: 0, t: 0, fps: 60, lowFor: 0, highFor: 0, ups: 0, dyn: 1, dynLow: 0, dynHigh: 0 };
function trackPerf(dt) {
  perf.frames++; perf.t += dt;
  if (perf.t >= 1) {
    perf.fps = perf.frames / perf.t; perf.frames = 0; perf.t = 0;
    const f = document.getElementById('fps'); if (f) { f.classList.toggle('hidden', !SETTINGS.fps); f.textContent = `${Math.round(perf.fps)} FPS · ${['low', 'medium', 'high', 'ultra', 'extreme'][qualityLevel]}${perf.dyn < 1 ? ` · ${Math.round(perf.dyn * 100)}% res` : ''}`; }
    const goal = Math.min(60, +SETTINGS.fpsCap || 60), r = perf.fps / goal;   /* with a 30 FPS cap, 30 FPS is perfect */
    if (SETTINGS.scale === 'auto' && S.connected && !document.hidden) {   /* ⚡ dynamic resolution: drop 10% after 2 slow seconds, climb back after 6 smooth ones */
      perf.dynLow = r < 0.85 ? perf.dynLow + 1 : 0; perf.dynHigh = r > 0.96 ? perf.dynHigh + 1 : 0;
      if (perf.dynLow >= 2 && perf.dyn > 0.6) { perf.dyn = Math.max(0.6, perf.dyn - 0.1); perf.dynLow = 0; applyDyn(); }
      else if (perf.dynHigh >= 6 && perf.dyn < 1) { perf.dyn = Math.min(1, perf.dyn + 0.1); perf.dynHigh = 0; applyDyn(); }
    }
    if (SETTINGS.quality === 'auto' && S.connected && (SETTINGS.scale !== 'auto' || perf.dyn <= 0.6)) {   /* the preset only steps down once the resolution has nothing left to give */
      perf.lowFor = r < 0.7 ? perf.lowFor + 1 : 0;
      if (perf.lowFor >= 3 && qualityLevel > 0) { applyQuality(qualityLevel - 1); perf.lowFor = 0; perf.highFor = 0; }
      // a short hitch (loading a big area) shouldn't leave you on low graphics forever: try one step back up after
      // 20 smooth seconds, at most twice per session so it can't keep flip-flopping
      perf.highFor = r > 0.96 ? perf.highFor + 1 : 0;
      if (perf.highFor >= 20 && qualityLevel < 2 && perf.ups < 2 && !document.hidden) { perf.ups++; perf.highFor = 0; applyQuality(qualityLevel + 1); }
    }
  }
}

// ---------- sound: effects + ambience (public/sfx.js) and music (public/music.js), all synthesised, no files ----------
let actx = null;
function audio() { if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } } if (actx.state === 'suspended') actx.resume(); return actx; }
addEventListener('pointerdown', () => audio(), { once: true });
// Background music: a composed soundtrack (public/music.js): a lo-fi day groove, a mellow night song and a dark mine song
const music = createMusic({ ctx: () => actx, volume: () => SETTINGS.music, mood: () => (S.inMine || S.inBsm ? 'mine' : (S.night || 0) > 0.55 ? 'night' : 'day') });
music.start();
// Effects and ambience: layered synthesis, reverb that follows where you are, sounds placed in the world, footsteps.
// Big stingers (level up, achievements, medals…) briefly duck the music.
const audioFx = createSfx({ ctx: (create) => (create ? audio() : actx), volume: () => SETTINGS.volume, ambience: () => SETTINGS.amb, onBig: (secs) => music.duck(secs) });
const sfx = (n, o) => audioFx.play(n, o);
// what's under your feet, for footsteps
function surfaceHere() {
  if (S.inMine) return 'stone'; if (S.f > 0 || S.towerChunk) return 'metal';
  const c = chunkAtTile(Math.floor(S.x), Math.floor(S.y)); return c && (c.owner || G.isHubChunk(c.cx, c.cy)) ? 'concrete' : 'grass';
}
const stepper = { d: 0 };
function footsteps(moved, sprint) { stepper.d += moved; const stride = sprint ? 3.1 : 2.4; /* walking is brisk (9 m/s): long strides keep steps at 3-4 a second */ if (stepper.d >= stride) { stepper.d = 0; audioFx.step(surfaceHere(), sprint); } }
// ambience: what's around you (checked a few times a second)
const ambState = { where: 'outdoor', night: 0, busy: 0, belt: 0, next: 0 };
function tickAudio(now) {
  if (!S.inMine) audioFx.listener(S.x, S.y, S.cam.yaw);   // every frame, so placed sounds track you as you walk
  if (now < ambState.next) return; ambState.next = now + 250;
  ambState.where = S.inMine ? 'mine' : S.towerChunk ? 'tower' : 'outdoor'; ambState.night = S.night || 0;
  if (ambState.where === 'tower') { const c = S.chunks.get(S.towerChunk), n = c && c.machines ? c.machines.filter((m) => m.k === 'dropper' && (m.f || 0) === S.f).length : 0; ambState.busy = Math.min(1, n / 10); } else ambState.busy = 0;
  audioFx.tick(ambState);
}

// ---------- textures / materials / geometry ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAX_ANISO; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
const TEX = {
  belt: canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#23272f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f5c542'; g.lineWidth = 6; g.lineCap = 'round'; for (const ox of [12, 44]) { g.beginPath(); g.moveTo(ox - 6, 18); g.lineTo(ox + 6, 32); g.lineTo(ox - 6, 46); g.stroke(); } }),
  awning: canvasTex(64, 64, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fff4e0' : '#e63946'; g.fillRect(i * 8, 0, 8, h); } }),
  rock: canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#2a2530'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }),
};
// Tower floors: light warm tiles (bright albedo: indoors they sit in the shadow of the floor above, lit only by sky fill)
const FLOOR_TEX = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#9a948a'; g.fillRect(0, 0, w, h);
  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    const v = 206 + ((tx + ty) % 2 ? 8 : -6) + Math.floor(Math.random() * 6); g.fillStyle = `rgb(${v + 6},${v + 3},${v})`; g.fillRect(tx * 64 + 2, ty * 64 + 2, 60, 60);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; g.fillRect(tx * 64 + 2 + Math.random() * 58, ty * 64 + 2 + Math.random() * 58, 2, 2); }
  }
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2); g.beginPath(); g.moveTo(64, 0); g.lineTo(64, h); g.moveTo(0, 64); g.lineTo(w, 64); g.stroke();
});
FLOOR_TEX.repeat.set(12, 12);
// Normal maps, painted on canvases at start-up: fine grain + scuffs for every solid surface, tile edges for the floors.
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
const DETAIL_NORMAL = normalTex(256, (x, y) => (_nh(x, y, 1) * 0.35 + _nh(x, y, 4) * 0.4 + _nh(x, y, 16) * 0.25) + (G.hash2(x, y, 5) > 0.997 ? 3 : 0), 1.6);
const FLOOR_NORMAL = normalTex(128, (x, y) => { const gx = Math.min(x % 64, 63 - (x % 64)), gy = Math.min(y % 64, 63 - (y % 64)), groove = Math.min(gx, gy) < 2 ? -1 : 0; return groove * 2 + G.hash2(x, y, 3) * 0.15; }, 2.2);
const FLOOR_MATS = {
  ground: detailMat(new THREE.MeshStandardMaterial({ map: FLOOR_TEX, normalMap: FLOOR_NORMAL, normalScale: new THREE.Vector2(0.7, 0.7), color: 0xb3ab9c, roughness: 0.7, metalness: 0.05, envMapIntensity: 0.45 })),
  upper: detailMat(new THREE.MeshStandardMaterial({ map: FLOOR_TEX, normalMap: FLOOR_NORMAL, normalScale: new THREE.Vector2(0.7, 0.7), color: 0xa39d90, roughness: 0.7, metalness: 0.05, envMapIntensity: 0.45 })),
};
/* 💡 the ceiling of every floor: soft off-white panels with a glowing light panel in each, 2 cm under the slab above */
const CEIL_TEX = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#d9d6cf'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#c4c0b8'; for (const v of [0, 64]) { g.fillRect(v, 0, 3, h); g.fillRect(0, v, w, 3); }
  g.fillStyle = '#fffaf0'; g.fillRect(18, 18, 28, 28); g.fillRect(82, 82, 28, 28);
}); CEIL_TEX.repeat.set(6, 6); CEIL_TEX.userData.keep = true;
const CEIL_GLOW = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(18, 18, 28, 28); g.fillRect(82, 82, 28, 28); });
CEIL_GLOW.repeat.set(6, 6); CEIL_GLOW.userData.keep = true;
const CEIL_MAT = decal(new THREE.MeshStandardMaterial({ map: CEIL_TEX, emissive: 0xfff1d6, emissiveMap: CEIL_GLOW, emissiveIntensity: 1.25, roughness: 0.85 }));
const CEIL_GEO = (() => { const g = new THREE.PlaneGeometry(24, 24); g.rotateX(Math.PI / 2); return g; })();   /* faces down */
const TOWER_GEO_RAW = {
  slab: new THREE.BoxGeometry(24 + 0.4, 0.2, 24 + 0.4), wallX: new THREE.BoxGeometry(24, 3.2 - 0.2, 0.12), wallZ: new THREE.BoxGeometry(0.12, 3.2 - 0.2, 24), post: new THREE.BoxGeometry(0.3, 3.2, 0.3),
  bandX: new THREE.BoxGeometry(24 + 0.5, 0.12, 0.16), bandZ: new THREE.BoxGeometry(0.16, 0.12, 24 - 0.2), pad: new THREE.BoxGeometry(2, 0.06, 2),
};
const MEDAL_GEO = new THREE.OctahedronGeometry(0.7, 0), MEDAL_MAT = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.7, 1.7) });   // >1 so bloom makes them glow   // Floor Medal gems on the tower walls (instance colour = medal)
const TOWER_GEO = Object.fromEntries(Object.entries(TOWER_GEO_RAW).map(([k, g]) => [k, k.startsWith('wall') ? g : bevelled(g)]));   // glass walls stay plain
const TOWER_MATS = {
  glass: fresnelMat(new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, depthWrite: false }), 0.35),
  glass0: fresnelMat(new THREE.MeshStandardMaterial({ color: 0xa5d8ff, transparent: true, opacity: 0.14, roughness: 0.05, metalness: 0.3, depthWrite: false }), 0.35),
  frame: detailMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.7 })),
  band: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  pad: new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 1.4, roughness: 0.4 }),
  lines: new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.08 }),
};
// Shared GPU resources are flagged `keep` so disposeTree() (used when a chunk or button set is rebuilt) frees only
// the per-object geometry/materials/textures and never the shared ones.
const keep = (o) => { o.userData.keep = true; return o; };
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
  if (!m.normalMap) { m.normalMap = DETAIL_NORMAL; m.normalScale.set(0.22, 0.22); }
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vWP;\nattribute float aBevel;\nvarying vec2 vBUv;\nvarying float vBev;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vBUv = uv; vBev = aBevel;
      #ifdef USE_INSTANCING
        vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      #else
        vWP = (modelMatrix * vec4(transformed, 1.)).xyz;
      #endif`);
    sh.fragmentShader = 'varying vec3 vWP;\nvarying vec2 vBUv;\nvarying float vBev;\n' + GLSL_HASH + GLSL_VNOISE + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dn = vnoise(vWP * 2.7) * 0.55 + vnoise(vWP * 9.0) * 0.3 + vnoise(vWP * 31.0) * 0.15;
        diffuseColor.rgb *= 0.86 + dn * 0.26;
        if (vBev > 0.5) {   // bevel: a thin bright edge and a soft darker band just inside it, on every box face
          vec2 fw = max(fwidth(vBUv), vec2(1e-5)), dd = min(vBUv, 1. - vBUv) / fw; float e = min(dd.x, dd.y), far = smoothstep(0.06, 0.18, max(fw.x, fw.y));
          float hl = (1. - smoothstep(0.6, 2.2, e)) * (1. - far), band = (1. - smoothstep(2.2, 7.0, e)) * (1. - far);
          diffuseColor.rgb = diffuseColor.rgb * (1. - 0.18 * band) + 0.16 * hl;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (dn - 0.5) * 0.3, 0.04, 1.0);`);
  };
  m.customProgramCacheKey = () => 'detail';
  return m;
}
// ---------- real surface textures (CC0, public/tex): luminance detail + normal maps, sampled in world space ----------
// The painted textures keep the game's colours; these add photographic grain, scuffs and seams up close, fading out with
// distance so the tiling never shows. Only surfaces facing up get the normal map (floors, ground, paving).
const texLoader = new THREE.TextureLoader();
function fileTex(url, srgb) { const t = texLoader.load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAX_ANISO; t.userData.keep = true; return t; }
const DETAIL_SETS = {
  grass:    { map: { value: fileTex('tex/grass_diff.jpg', true) },    nor: { value: fileTex('tex/grass_nor.jpg') },    avg: 0.3,  scale: 1 / 5, col: 0.9,  bump: 0.8 },
  concrete: { map: { value: fileTex('tex/concrete_diff.jpg', true) }, nor: { value: fileTex('tex/concrete_nor.jpg') }, avg: 0.42, scale: 1 / 3, col: 1.0,  bump: 0.9 },
  metal:    { map: { value: fileTex('tex/metal_diff.jpg', true) },    nor: { value: fileTex('tex/metal_nor.jpg') },    avg: 0.2,  scale: 1 / 4, col: 0.45, bump: 0.8 },
  rock:     { map: { value: fileTex('tex/rock_diff.jpg', true) },     nor: { value: fileTex('tex/rock_nor.jpg') },     avg: 0.3,  scale: 1 / 4, col: 0.9,  bump: 1.0 },
  wood:     { map: { value: fileTex('tex/wood_diff.jpg', true) },     nor: { value: fileTex('tex/wood_nor.jpg') },     avg: 0.3,  scale: 1 / 2, col: 0.8,  bump: 0.7 },
  asphalt:  { map: { value: fileTex('tex/asphalt_diff.jpg', true) },  nor: { value: fileTex('tex/asphalt_nor.jpg') },  avg: 0.25, scale: 1 / 4, col: 0.9,  bump: 0.7 },
};
/* o.tri: also on walls and slopes (each face samples the texture along its own plane: triplanar by dominant axis).
   o.road: 1 = a north-south street runs through this chunk, 2 = east-west, 3 = both: the street gets asphalt, the
   sidewalks concrete (same bands as G.roadAt: road 10..22, walk 8..24 tiles inside the 32-tile chunk). */
function texDetail(m, setName, o = {}) {
  const D = DETAIL_SETS[setName], A = DETAIL_SETS.asphalt, C = DETAIL_SETS.concrete, road = o.road | 0, tri = !!o.tri;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey() : '';
  const f4 = (v) => v.toFixed(4);
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    Object.assign(sh.uniforms, { uDMap: D.map, uDNor: D.nor, uDStr: DETAIL_STR });
    if (road) Object.assign(sh.uniforms, { uAMap: A.map, uANor: A.nor, uCMap: C.map, uCNor: C.nor });
    sh.vertexShader = 'varying vec3 vDW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        vDW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
      #else
        vDW = (modelMatrix * vec4(transformed, 1.)).xyz;
      #endif`);
    const head = 'varying vec3 vDW;\nuniform sampler2D uDMap;\nuniform sampler2D uDNor;\nuniform float uDStr;\n' + (road ? 'uniform sampler2D uAMap;\nuniform sampler2D uANor;\nuniform sampler2D uCMap;\nuniform sampler2D uCNor;\n' : '');
    /* which plane this pixel samples: floors use world XZ; with tri, walls use ZY or XY (dominant axis of the surface normal) */
    const plane = tri ? `vec3 dWN = abs((vec4(normalize(vNormal), 0.) * viewMatrix).xyz);
        int dAx = dWN.y > 0.6 ? 1 : (dWN.x > dWN.z ? 0 : 2);
        vec2 dP = dAx == 1 ? vDW.xz : (dAx == 0 ? vDW.zy : vDW.xy);` : 'int dAx = 1; vec2 dP = vDW.xz;';
    /* street bands (rd: 0 verge, 1 sidewalk, 2 asphalt) */
    const bands = road ? `vec2 dLc = mod(vDW.xz, 32.);
        float dRd = 0.;
        ${road & 1 ? 'dRd = max(dRd, (dLc.x >= 10. && dLc.x < 22.) ? 2. : (dLc.x >= 8. && dLc.x < 24.) ? 1. : 0.);' : ''}
        ${road & 2 ? 'dRd = max(dRd, (dLc.y >= 10. && dLc.y < 22.) ? 2. : (dLc.y >= 8. && dLc.y < 24.) ? 1. : 0.);' : ''}` : 'float dRd = 0.;';
    const pick = (map, Dset, uv) => `texture2D(${map}, ${uv} * ${f4(Dset.scale)})`;
    sh.fragmentShader = head + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dFade = uDStr * (1. - smoothstep(25., 140., distance(vDW, cameraPosition)));
        ${plane}
        ${bands}
        vec3 dTex; float dAvg, dCol;
        if (dRd > 1.5) { dTex = ${road ? pick('uAMap', A, 'dP') + '.rgb' : 'vec3(0.)'}; dAvg = ${A.avg.toFixed(3)}; dCol = ${A.col.toFixed(2)}; }
        else if (dRd > 0.5) { dTex = ${road ? pick('uCMap', C, 'dP') + '.rgb' : 'vec3(0.)'}; dAvg = ${C.avg.toFixed(3)}; dCol = ${C.col.toFixed(2)}; }
        else { dTex = ${pick('uDMap', D, 'dP')}.rgb; dAvg = ${D.avg.toFixed(3)}; dCol = ${D.col.toFixed(2)}; }
        float dLum = dot(dTex, vec3(0.2126, 0.7152, 0.0722)) / dAvg;
        diffuseColor.rgb *= mix(1., clamp(dLum, 0.35, 1.9), dCol * dFade);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 wN = (vec4(normal, 0.) * viewMatrix).xyz;   // view -> world (rotation only)
          bool dOn = dAx == 1 ? wN.y > 0.85 : ${tri ? 'true' : 'false'};
          if (dOn && dFade > 0.) {
            vec3 tn; float bump;
            if (dRd > 1.5) { tn = ${road ? pick('uANor', A, 'dP') + '.xyz' : 'vec3(.5,.5,1.)'}; bump = ${A.bump.toFixed(2)}; }
            else if (dRd > 0.5) { tn = ${road ? pick('uCNor', C, 'dP') + '.xyz' : 'vec3(.5,.5,1.)'}; bump = ${C.bump.toFixed(2)}; }
            else { tn = ${pick('uDNor', D, 'dP')}.xyz; bump = ${D.bump.toFixed(2)}; }
            tn = tn * 2. - 1.;
            /* tangent frame of the sampled plane: U, V along the texture, N out of the surface (sign from the real normal) */
            vec3 U, V, N;
            if (dAx == 1) { U = vec3(1., 0., 0.); V = vec3(0., 0., 1.); N = vec3(0., sign(wN.y), 0.); }
            else if (dAx == 0) { U = vec3(0., 0., 1.); V = vec3(0., 1., 0.); N = vec3(sign(wN.x), 0., 0.); }
            else { U = vec3(1., 0., 0.); V = vec3(0., 1., 0.); N = vec3(0., 0., sign(wN.z)); }
            vec3 dn = normalize(U * tn.x * bump + V * tn.y * bump + N * tn.z);
            normal = normalize(normal + ((viewMatrix * vec4(dn, 0.)).xyz - (viewMatrix * vec4(N, 0.)).xyz) * dFade);   // adds to the existing normal map
          }
        }`);
  };
  m.customProgramCacheKey = () => prevKey + '|tex-' + setName + (tri ? '-tri' : '') + (road ? '-road' + road : '');
  m.needsUpdate = true;
  return m;
}
texDetail(FLOOR_MATS.ground, 'metal'); texDetail(FLOOR_MATS.upper, 'metal');
for (const fm of [FLOOR_MATS.ground, FLOOR_MATS.upper]) { fm.emissive.set(0x9fb4d0); fm.emissiveMap = FLOOR_TEX; fm.emissiveIntensity = 0; }
function std(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (matCache.has(key)) return matCache.get(key);
  const m = keep(new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0.1, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1, transparent: !!o.opacity, opacity: o.opacity ?? 1, depthWrite: !o.opacity }));
  if (!o.emissive && !o.opacity) detailMat(m);
  matCache.set(key, m); return m;
}
const glow = (color, ei = 2.5) => std(color, { emissive: color, ei, rough: 0.4 });
const _decalCache = new Map();
const decalOf = (mat) => { let d = _decalCache.get(mat); if (!d) { d = keep(decal(mat.clone())); _decalCache.set(mat, d); } return d; };
const glowDecal = (c, i) => decalOf(glow(c, i));
const basicWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
const beltMat = new THREE.MeshStandardMaterial({ map: TEX.belt, roughness: 0.8 });
// One belt material per conveyor tier: the chevrons change colour and scroll faster as belts get upgraded
const BELT_MATS = G.BELT_TIERS.map((b, i) => i === 0 ? beltMat : new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.2, emissive: new THREE.Color(b.color), emissiveIntensity: 0.25, map: canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#1b1e25'; g.fillRect(0, 0, w, h); g.strokeStyle = b.color; g.lineWidth = 6 + i; g.lineCap = 'round';
  for (const ox of i >= 2 ? [8, 30, 52] : [12, 44]) { g.beginPath(); g.moveTo(ox - 6, 18); g.lineTo(ox + 6, 32); g.lineTo(ox - 6, 46); g.stroke(); }
}), emissiveMap: null }));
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
const MODELS = {
  belt: [P(box(1, 0.1, 0.86), beltMat, M4(0, 0.05, 0)), P(box(1, 0.16, 0.07), std('#59606b', { metal: 0.6 }), M4(0, 0.08, 0.46)), P(box(1, 0.16, 0.07), std('#59606b', { metal: 0.6 }), M4(0, 0.08, -0.46))],
  // Export Dock: a green loading bay with a lit pad, a funnel, corner posts, a cash sign, and the shipping crate bobbing above
  export: [P(mbox(0.94, 0.18, 0.94, 0.05), std('#166534', { rough: 0.6 }), M4(0, 0.09, 0)), P(box(0.74, 0.02, 0.74), glow('#4ade80', 2), M4(0, 0.19, 0)),
    P(new THREE.CylinderGeometry(0.34, 0.22, 0.18, 20, 1), std('#14532d', { metal: 0.5, rough: 0.35 }), M4(0, 0.29, 0)),
    P(new THREE.TorusGeometry(0.34, 0.03, 8, 24), std('#22c55e', { metal: 0.5, rough: 0.3 }), M4(0, 0.38, 0, Math.PI / 2)),
    ...[0.485, -0.485].map((z) => P(box(0.96, 0.07, 0.025), HAZARD_MAT, M4(0, 0.12, z))),
    P(new THREE.CircleGeometry(0.13, 20), DOLLAR_MAT, M4(-0.512, 0.82, 0, 0, -Math.PI / 2)),
    ...[[0.42, 0.42], [-0.42, 0.42], [0.42, -0.42], [-0.42, -0.42]].map(([x, z]) => P(cyl(0.04, 0.04, 0.42, 10), std('#86efac', { metal: 0.6, rough: 0.3 }), M4(x, 0.39, z))),
    ...[[0.42, 0.42], [-0.42, 0.42], [0.42, -0.42], [-0.42, -0.42]].map(([x, z]) => P(new THREE.SphereGeometry(0.045, 8, 6), glow('#bbf7d0', 2.2), M4(x, 0.63, z))),
    P(cyl(0.15, 0.15, 0.04, 22), glow('#fde047', 1.4), M4(-0.47, 0.82, 0, 0, 0, Math.PI / 2)), P(cyl(0.022, 0.022, 0.28, 8), std('#475569', { metal: 0.6 }), M4(-0.47, 0.58, 0)),
    P(mbox(0.4, 0.4, 0.4, 0.05), std('#b7791f', { rough: 0.9 }), M4(0, 0.6, 0), { anim: 'bob' })],
  // A hopper on legs: ore drops through the funnel and slides down the ramp out of the front (+X)
  dropper: [
    P(mbox(0.92, 0.1, 0.92, 0.03), metalDark, M4(0, 0.05, 0)),
    ...[[0.36, 0.36], [-0.36, 0.36], [0.36, -0.36], [-0.36, -0.36]].map(([x, z]) => P(cyl(0.045, 0.055, 0.95, 10), std('#475569', { metal: 0.6, rough: 0.35 }), M4(x, 0.55, z))),
    P(new THREE.CylinderGeometry(0.4, 0.15, 0.42, 20, 1), std('#eab308', { metal: 0.45, rough: 0.35 }), M4(0, 0.86, 0)),
    P(rbox(0.78, 0.36, 0.78, 0.11, 3), std('#facc15', { metal: 0.3, rough: 0.4 }), M4(0, 1.24, 0)),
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
  myId: null, me: null, x: 0, y: 0, chunks: new Map(), players: new Map(), meteors: [], shields: {}, items: new Map(),
  market: null, contracts: [], project: null, lb: null, event: null, eventEnd: 0, districts: 1,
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
  const R = qualityLevel >= 4 ? 2 : 1, pcx = Math.floor(S.x / CH), pcy = Math.floor(S.y / CH), away = S.inMine || S.inBsm || S.inRanch || S.inCas || S.map;
  for (const cv of S.chunks.values()) { const near = !away && cv.streetSpots && Math.max(Math.abs(cv.cx - pcx), Math.abs(cv.cy - pcy)) <= R;
    if (near && !streetProps.has(cv.k)) streetProps.set(cv.k, cv.streetSpots); else if (!near && streetProps.has(cv.k)) streetProps.delete(cv.k); }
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
    }));

  };
  if (vert) street(false);
  if (hor) street(true);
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
  if (r(8) > 0.4) out.push({ key: 'pcrate', x: X(1.35), y, z: Z(23), ry: 0.3 });
  out.push({ key: 'propane', x: X(23.45), y, z: Z(22.95), ry: r(9) * 6 }); if (r(10) > 0.3) out.push({ key: 'propane', x: X(23), y, z: Z(23.2), ry: r(11) * 6 });
  out.push({ key: 'handtruck', x: X(23.1), y, z: Z(1.1), ry: -0.7 });
  out.push({ key: 'jerrycan', x: X(23.6), y, z: Z(2.4), ry: -Math.PI / 2 }); if (r(12) > 0.5) out.push({ key: 'jerrycan', x: X(23.6), y, z: Z(2.85), ry: -Math.PI / 2 });
  out.push({ key: 'utility2', x: X(18.5), y, z: Z(0.3), ry: 0 });
  if (f > 0 && r(13) > 0.5) out.push({ key: 'wetsign', x: X(11.4 + r(14) * 1.2), y, z: Z(6.5 + Math.floor(r(15) * 3) * 4), ry: r(16) * 6 });
  return out;
}
let floorPropsKey = '';
function updatePropBatches() {
  const t = S.towerChunk && !S.inMine && !S.inBsm && !S.inRanch && !S.inCas && qualityLevel > 0 ? S.towerChunk : null, key = t ? t + '|' + S.f : '';
  if (key !== floorPropsKey) { floorPropsKey = key; if (!key) floorProps.delete('f'); else floorProps.set('f', floorSpots(G.footOf(G.parseCk(t)), S.f)); }
  updateStreetProps(performance.now()); streetProps.update(); floorProps.update();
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
const TREE_MAT = keep(swayMat(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85 }), 0.022, 0));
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
const treeCrownTop = new THREE.ConeGeometry(0.72, 1.7, 7), treeMatCrown = keep(swayMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), 0.035, 1.2));
const treeTrunk = cyl(0.16, 0.22, 1.1, 6), treeCrown = new THREE.ConeGeometry(1.0, 2.4, 7), treeMatT = std('#6b4423'), treeMatC = std('#2f7d32', { rough: 0.8 }), treeMatC2 = std('#a3b33a', { rough: 0.8 });
for (const g of [...Object.values(TOWER_GEO), ...Object.values(ITEM_GEO), depGeo, treeTrunk, treeCrown, treeCrownTop]) keep(g);
for (const m of [...Object.values(TOWER_MATS), ...Object.values(FLOOR_MATS), ...BELT_MATS, basicWhite, depMat]) keep(m);
// 🌑 baked ambient occlusion: soft dark decals under every machine and along the foot of every tower wall. They give the
// grounded look of real-time AO (GTAO) for one draw call per tower, so the presets no longer need the GTAO pass (which
// draws the whole scene a second time).
const AO_TEX = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(0,0,0,0.5)'); r.addColorStop(0.45, 'rgba(0,0,0,0.36)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.clearRect(0, 0, w, w); g.fillStyle = r; g.fillRect(0, 0, w, w); });
const AO_RIM_TEX = canvasTex(8, 64, (g, w, h) => { const r = g.createLinearGradient(0, h, 0, 0); r.addColorStop(0, 'rgba(0,0,0,0.42)'); r.addColorStop(0.35, 'rgba(0,0,0,0.16)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.clearRect(0, 0, w, h); g.fillStyle = r; g.fillRect(0, 0, w, h); });
for (const t of [AO_TEX, AO_RIM_TEX]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
const AO_MAT = keep(decal(new THREE.MeshBasicMaterial({ map: AO_TEX, transparent: true, depthWrite: false })));
const AO_RIM_MAT = keep(decal(new THREE.MeshBasicMaterial({ map: AO_RIM_TEX, transparent: true, depthWrite: false })));
const AO_GEO = keep(new THREE.PlaneGeometry(1.55, 1.55).rotateX(-Math.PI / 2));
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
function treeRebuild() {
  if (!treeDirty) return; treeDirty = false;
  for (const [rk, r] of treeRegs) {
    if (!r.dirty) continue; r.dirty = false; for (const m of r.meshes) { worldRoot.remove(m); m.dispose(); } r.meshes = [];
    const all = [{ m: [], c: [] }, { m: [], c: [] }];
    for (const e of treeByChunk.values()) if (e.rk === rk) for (let kd = 0; kd < 2; kd++) { const d = e.data[kd]; if (!d) continue; for (const v of d.m) all[kd].m.push(v); for (const v of d.c) all[kd].c.push(v); }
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
function chunkDist(k) { const [cx, cy] = G.parseCk(k); return Math.hypot(cx * CH + 16 - S.x, cy * CH + 16 - S.y); }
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
    const mine = d.owner && d.owner.id === S.myId;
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
    this.streetSpots = !d.lite && qualityLevel > 0 && G.isRoadChunk(this.cx, this.cy) ? streetSpots(this) : null; streetProps.delete(this.k); streetAt = 0;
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
    // a floating sign on every dropper: which ore it drops and what one is worth
    this.oreSigns = [];
    for (const m of this.machines) {
      if (m.k !== 'dropper') continue;
      const o = G.oreOfFloor(G.absF(this.owner && this.owner.asc, m.f)), it = G.ITEMS[o], sl = G.slotAt(G.footOf([this.cx, this.cy]), m.x, m.y);
      const sg = cachedSprite(`${it.name} · ${fmt(it.price * G.lineValueMult(sl ? sl.slot : 0, m.f))} each`, { color: it.color === '#2d2d33' ? '#cbd5e1' : it.color, size: 40, scale: 0.34, bg: 'rgba(10,14,24,.7)' });
      sg.position.set(m.x - this.ox + 0.5, (m.f || 0) * G.TOWER.FH + 2.0, m.y - this.oy + 0.5);
      (this.floorGroups[m.f || 0] || this.dyn).add(sg); this.oreSigns.push(sg);
    }
    this.machineMap = new Map(this.machines.map((m) => [m.x + ',' + m.y + ',' + (m.f || 0), m]));
    if (prev) for (const [key, m] of this.machineMap) {   // what's new or upgraded since the last update?
      const o = prev.get(key), h = (m.f || 0) * G.TOWER.FH + 0.45;
      if (!o || o.k !== m.k) { this.pops.set(key, { t0: now, kind: 'new' }); if (m.k !== 'belt' || !o) burstWorld(m.x + 0.5, m.y + 0.5, '#e7e5e4', m.k === 'belt' ? 3 : 10, h); }
      else if (G.levelOf(m) > G.levelOf(o)) { this.pops.set(key, { t0: now, kind: 'up' }); burstWorld(m.x + 0.5, m.y + 0.5, G.TIER_COLORS[Math.min(G.levelOf(m), G.TIER_COLORS.length - 1)], 14, h); }
    }
    if (this.pops.size) for (const e of this.parts) this.writeMatrices(e, performance.now() / 1000);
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
    this.vaultGroup = grp; this.dyn.add(grp);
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
    const themeOf = (f) => G.ITEMS[G.oreOfFloor(G.absF(owner.asc, Math.floor(f / 5) * 5))].color;
    // tower cosmetics (Style menu): glass / neon trim / floor colours override the floor-set theme
    const tc = owner.tc || {}, TC = (s) => (tc[s] && G.COS[tc[s]]) || null, cG = TC('glass'), cT = TC('trim'), cF = TC('floor');
    const glassCol = (f) => (cG ? _c.set(cG.col).lerp(THEME_GLASS, 0.35) : _c.set(themeOf(f)).lerp(THEME_GLASS, 0.6)), trimCol = (f) => (cT ? _c.set(cT.col) : _c.set(themeOf(f))), floorCol = (f) => (cF ? _c.set(cF.col).lerp(THEME_WHITE, cF.shine ? 0.25 : 0.45) : _c.set(themeOf(f)).lerp(THEME_WHITE, 0.72));
    this.tcAnim = [cG && cG.anim && { names: ['wallN', 'wallS', 'wallEW'], c: cG, lerp: THEME_GLASS, k: 0.35 }, cT && cT.anim && { names: ['bandX', 'bandZ'], c: cT }, cF && cF.anim && { names: ['slab'], c: cF, lerp: THEME_WHITE, k: 0.3 }].filter(Boolean);
    const medTier = (f) => +((owner.med || '')[f] || 0), medalCol = (f) => _c.set(G.MEDALS[Math.max(0, medTier(f) - 1)].col);
    this.decorAnim = [];
    // per floor list of [geometry key, x, y, z, colour fn]
    const parts = {
      slab: { geo: TOWER_GEO.slab, mat: FLOOR_MATS.upper, per: [[cx, 0, cz]], from: 1, shadow: true, col: floorCol },
      wallN: { geo: TOWER_GEO.wallX, mat: TOWER_MATS.glass, per: [[cx, 0.1 + H / 2, oz]], col: glassCol },
      wallS: { geo: TOWER_GEO.wallX, mat: TOWER_MATS.glass, per: [[cx, 0.1 + H / 2, oz + N]], from: 1, col: glassCol },
      wallEW: { geo: TOWER_GEO.wallZ, mat: TOWER_MATS.glass, per: [[ox, 0.1 + H / 2, cz], [ox + N, 0.1 + H / 2, cz]], col: glassCol },
      post: { geo: TOWER_GEO.post, mat: frame, per: [[ox, FH / 2, oz], [ox + N, FH / 2, oz], [ox, FH / 2, oz + N], [ox + N, FH / 2, oz + N], [cx, FH / 2, oz], [cx, FH / 2, oz + N], [ox, FH / 2, cz], [ox + N, FH / 2, cz]], shadow: true },
      bandX: { geo: TOWER_GEO.bandX, mat: TOWER_MATS.band, per: [[cx, FH - 0.08, oz], [cx, FH - 0.08, oz + N]], col: trimCol },
      bandZ: { geo: TOWER_GEO.bandZ, mat: TOWER_MATS.band, per: [[ox, FH - 0.08, cz], [ox + N, FH - 0.08, cz]], col: trimCol },
      medal: { geo: MEDAL_GEO, mat: MEDAL_MAT, per: [[cx, FH * 0.5, oz - 0.95], [ox - 0.95, FH * 0.5, cz], [ox + N + 0.95, FH * 0.5, cz]], col: medalCol, skip: (f) => !medTier(f) },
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
    const sign = textSprite(`${owner.name}'s Tower${stars}${owner.online ? '' : ' 💤'}`, { color: TC('sign') ? TC('sign').col : owner.color, size: 64, scale: 1.3, bg: TC('sign') ? 'rgba(10,10,20,.75)' : undefined }); sign.position.set(ox + (dl + dr) / 2, FH + 0.6, oz + N + 0.3); this.dyn.add(sign);
    // empty groups per floor for the machines (so upper floors can be cut away)
    for (let f = 0; f < floors; f++) { const g = new THREE.Group(); g.visible = false; this.floorGroups[f] = g; this.dyn.add(g); }
    // elevator shaft through every floor + roof
    const ex = F.elev.x - this.ox + 1, ez = F.elev.y - this.oy + 1;
    const shaft = new THREE.Mesh(cyl(1.05, 1.05, floors * FH, 20, 1), std('#67e8f9', { emissive: '#22d3ee', ei: 0.4, opacity: 0.12 })); shaft.position.set(ex, (floors * FH) / 2, ez); this.detailGroup.add(shaft);
    const roofG = new THREE.Group(); this.roof = roofG; this.dyn.add(roofG);
    const roof = new THREE.Mesh(box(N + 0.6, 0.35, N + 0.6), frame); roof.position.set(cx, floors * FH + 0.1, cz); roof.castShadow = true; roofG.add(roof);
    const topCol = G.ERA_SETS[setOf(floors - 1)].trim || owner.color;
    const cB = TC('beacon'), cR = TC('roof'), cBn = TC('banner'), cS = TC('sign');
    const beacon = new THREE.Mesh(new THREE.SphereGeometry((0.5 + Math.min(8, owner.asc || 0) * 0.25) * (cB ? cB.size || 1 : 1), 14, 10), glow(cB ? cB.col : topCol, 4)); beacon.position.set(cx, floors * FH + 1.2 + (cR ? 0 : 0), cz); beacon.userData.pulse = true; if (cB && cB.anim) beacon.userData.rainbow = true; roofG.add(beacon);
    if (cR) { roofG.add(makeRoof(cR, cx, floors * FH + 0.27, cz)); beacon.position.y += cR.kind === 3 ? 0 : 0.2; if (cR.kind !== 3 && cR.kind !== 6) beacon.position.x += 9; }
    if (cBn && floors >= 2) for (const bx of [ox + 2.4, ox + N - 2.4]) {   // two banners hanging on the front, above the door
      const h = Math.min(9, floors * FH - 4), b = new THREE.Group(); b.position.set(bx, floors * FH - 0.6 - h / 2, oz + N + 0.24);
      const main = new THREE.Mesh(box(1.5, h, 0.05), std(cBn.col, { rough: 0.8 })); b.add(main); if (cBn.anim) main.userData.rainbow = true;
      for (const sx of [-0.8, 0.8]) { const e = new THREE.Mesh(box(0.12, h, 0.07), std(cBn.col2 || '#fbbf24', { metal: cBn.pat ? 0.8 : 0.1, rough: 0.4 })); e.position.x = sx; b.add(e); }
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.9, 3), std(cBn.col, { rough: 0.8 })); tip.rotation.z = Math.PI; tip.position.y = -h / 2 - 0.4; tip.scale.z = 0.07; b.add(tip);
      this.dyn.add(b); this.signParts = (this.signParts || []).concat(b);
    }
    const tag = textSprite(`🏙️ ${owner.name} · ${floors} floor${floors > 1 ? 's' : ''}${stars}`, { color: '#fde68a', size: 60, scale: 1.6 + Math.min(2.5, floors / 60) }); tag.position.set(cx, floors * FH + 2.4 + Math.min(6, floors / 25), cz); roofG.add(tag);
  }
  // animated tower cosmetics: recolour the affected shell parts a few times a second; spin and recolour roof pieces
  tickTowerCos(t) {
    if (this.roof) this.roof.traverse((o) => { const u = o.userData; if (u.spinY && o !== this.roof) o.rotation.y = t * u.spinY; if (u.spinX) o.rotation.x = t * u.spinX; if (u.spinZ) o.rotation.z = t * u.spinZ; if (u.blink) o.visible = Math.sin(t * 4) > -0.3; if (u.rainbow && ((t * 8) | 0) !== u.rt) { u.rt = (t * 8) | 0; o.material = glow(`hsl(${(Math.floor(t * 6) % 36) * 10}, 100%, 60%)`, 3); } });
    if (this.signParts) for (const b of this.signParts) for (const o of b.children) if (o.userData.rainbow && ((t * 8) | 0) !== o.userData.rt) { o.userData.rt = (t * 8) | 0; o.material = std(`hsl(${(Math.floor(t * 6) % 36) * 10}, 90%, 55%)`, { rough: 0.8 }); }
    if (!this.tcAnim || !this.tcAnim.length || !this.shell || ((t * 12) | 0) === this.tcTick) return; this.tcTick = (t * 12) | 0;
    for (const A of this.tcAnim) for (const e of this.shell) if (A.names.includes(e.name) && e.mesh.instanceColor) {
      const n = e.mesh.instanceColor.count;
      for (let i = 0; i < n; i++) {
        const f = e.from + Math.floor(i / e.per);
        if (A.c.anim === 'rainbow') _c.setHSL((t * 0.08 + f * 0.035) % 1, 0.85, 0.6); else if (A.c.anim === 'galaxy') _c.set(A.c.col).lerp(_c2.set('#22d3ee'), 0.5 + 0.5 * Math.sin(t * 0.8 + f * 0.5)); else _c.set(A.c.col).multiplyScalar(0.55 + 0.45 * Math.sin(t * 2 + f * 0.35));
        if (A.lerp) _c.lerp(A.lerp, A.k); e.mesh.setColorAt(i, _c);
      }
      e.mesh.instanceColor.needsUpdate = true;
    }
  }
  // Hide floors above the one you're standing on when you're inside this tower
  applyCutaway() {
    if (!this.floors) return;
    const inside = this.foot && S.towerChunk === this.k;
    const cut = inside && S.map ? S.f : Infinity;
    const inT = this.foot && S.towerChunk === this.k;
    this.floorGroups.forEach((g, f) => { if (g) g.visible = f <= cut && inT && f === S.f; });   // floor groups now hold the ore signs
    const vis = this.computeVis(); if (cut !== Infinity) vis[1] = Math.min(vis[1], cut);
    if (!this.vis || vis[0] !== this.vis[0] || vis[1] !== this.vis[1]) { this.vis = vis; for (const e of this.parts) this.writeMatrices(e, performance.now() / 1000); }
    const shown = Math.min(this.floors, cut + 1);
    if (this.shell) for (const e of this.shell) e.mesh.count = Math.max(0, shown - e.from - (e.top && cut !== Infinity ? 1 : 0)) * e.per;   /* cut away: the ceiling of the floor you look into goes too */
    if (this.lines) this.lines.geometry.setDrawRange(0, shown * this.linesPerFloor * 2 > 0 ? shown * this.linesPerFloor : 0);
    if (this.roof) this.roof.visible = !inside || !S.map;
    this.cut = cut;
  }  // the ore riding the belts is drawn from these (see renderLineItems): one entry per line
  buildLineVisuals() {
    const F = G.footOf([this.cx, this.cy]), lines = new Map();
    for (const m of this.machines) {
      const sl = G.slotAt(F, m.x, m.y); if (!sl) continue;
      const key = (m.f || 0) * 100 + sl.slot; let L = lines.get(key);
      if (!L) lines.set(key, (L = { f: m.f || 0, slot: sl.slot, x0: F.x0 + G.LINE_SLOTS[sl.slot].x0, y: F.y0 + G.LINE_SLOTS[sl.slot].row, d: -1, belt: 99, upAt: [], e: false }));
      if (m.k === 'dropper') L.d = G.levelOf(m); else if (m.k === 'belt') L.belt = Math.min(L.belt, G.levelOf(m)); else if (m.k === 'upgrader') L.upAt.push(sl.at); else if (m.k === 'export') L.e = true;
    }
    this.vlines = [...lines.values()].filter((L) => L.d >= 0 && L.e).map((L) => {
      const T = G.TOWER.tiers[Math.min(L.d, G.TOWER.tiers.length - 1)], spd = G.BELT_TIERS[Math.min(L.belt === 99 ? 0 : L.belt, G.BELT_TIERS.length - 1)].speed * 3;
      return { f: L.f, x0: L.x0, y: L.y, t: G.oreOfFloor(G.absF(this.owner && this.owner.asc, L.f)), rate: T.rate, cap: spd, speed: spd, gildP: T.gild, len: G.LINES.LEN - 1.2, upAt: L.upAt.map((i) => i - 0.2), seed: L.slot * 7.13 + L.f * 3.7, lastArr: undefined };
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
    if (this.machineGroup) this.machineGroup.visible = near;
    if (this.vaultGroup) this.vaultGroup.visible = near;   // the Tower Core (a dozen parts)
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
    const dt = Math.min(0.1, t - (this.lastT || t)); this.lastT = t;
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
    crates.forEach((m, i) => { m.decompose(v, q, sc); e.setFromQuaternion(q); prop(grp, i % 3 === 2 ? 'crate2' : 'crate', v.x, 0, v.z, { ry: e.y, h: (i % 3 === 2 ? 0.7 : 0.6) * sc.y }); }); }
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
let worksFocus = null;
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
  updateWorksView();
}
const workFrac = (d) => { const st = d.stage; if (st >= G.WORK_STAGES) return 1; const prev = st ? G.WORK_TARGETS[st - 1] : 0, next = G.WORK_TARGETS[st]; return Math.max(0, Math.min(1, (d.pts - prev) / (next - prev))); };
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
  g.font = '500 24px Inter, sans-serif'; g.fillStyle = '#94a3b8'; g.fillText('Built by everyone. Every stage boosts the whole server. Press L to help.', 30, 100);
  S.works.works.forEach((d, i) => {
    const w = WORK_DEF[d.id], y = 160 + i * 128, f = workFrac(d), next = G.WORK_TARGETS[Math.min(d.stage, G.WORK_STAGES - 1)];
    g.font = '700 36px Fredoka, sans-serif'; g.fillStyle = w.color; g.fillText(`${w.icon} ${w.name}`, 30, y);
    g.textAlign = 'right'; g.font = '600 28px Inter, sans-serif'; g.fillStyle = '#e2e8f0'; g.fillText(`Stage ${d.stage}/${G.WORK_STAGES} · ${w.buffText(d.stage)}`, c.width - 30, y); g.textAlign = 'left';
    g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(30, y + 18, c.width - 60, 26); g.fillStyle = w.color; g.fillRect(30, y + 18, (c.width - 60) * f, 26);
    g.font = '500 22px Inter, sans-serif'; g.fillStyle = '#cbd5e1';
    g.fillText(`${fmt(d.pts)} / ${fmt(next)} pts · ${d.builders} builder${d.builders === 1 ? '' : 's'}${d.top.length ? ' · top: ' + d.top.slice(0, 3).map((q) => q.n).join(', ') : ''}`, 30, y + 74);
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
const HEAD_GEO = squircle(HEAD.x, HEAD.y, HEAD.z, HEAD.n);
const headX = (y, z) => HEAD.x * Math.pow(Math.max(0, 1 - Math.abs(y / HEAD.y) ** HEAD.n - Math.abs(z / HEAD.z) ** HEAD.n), 1 / HEAD.n);   /* the skin surface in front of (y, z) */
const _hairCache = new Map();
function hairGeo(front, side, back, puff) {   /* hairline heights (-1 chin .. 1 crown) at the forehead, above the ears and at the nape */
  const k = [front, side, back, puff].join('|'); let g = _hairCache.get(k); if (g) return g;
  g = squircle(HEAD.x, HEAD.y, HEAD.z, HEAD.n, 64, 44, (x, y) => { const hl = x >= 0 ? side + (front - side) * x : side + (side - back) * x, t = Math.max(0, Math.min(1, (y - hl) / 0.09 + 0.5)); return 0.95 + (puff - 0.95) * t * t * (3 - 2 * t); });   /* a soft hairline, no stair steps */
  _hairCache.set(k, g); return g;
}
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
/* the chest: a lathe (narrow waist, broad rounded shoulders), squashed front-to-back */
const TORSO_GEO = (() => {
  const pts = [[0, -0.3], [0.2, -0.3], [0.203, -0.2], [0.215, -0.06], [0.24, 0.08], [0.252, 0.17], [0.24, 0.235], [0.2, 0.275], [0.11, 0.298], [0, 0.303]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, 28), nr = g.attributes.normal; g.scale(0.68, 1, 1);
  for (let i = 0; i < nr.count; i++) { const x = nr.getX(i) / 0.68, y = nr.getY(i), z = nr.getZ(i), L = Math.hypot(x, y, z) || 1; nr.setXYZ(i, x / L, y / L, z / L); }
  g.userData.keep = true; return g; })();
const HIPS_GEO = squircle(0.16, 0.125, 0.215, 2.4, 24, 16);
const _capCache = new Map();
const capsule = (r, len) => { const k = r + '|' + len; let g = _capCache.get(k); if (!g) { g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 5, 14); g.userData.keep = true; _capCache.set(k, g); } return g; };   /* a rounded limb, len end to end */
const _patternMats = new Map();
// a top's material: plain colour, stripes, or a glowing mythic gradient
function topMat(c) {
  if (!c.pattern) return std(c.col, { rough: 0.75 });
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
  if (!h) return std(skin, { rough: 0.6 });
  switch (h.kind) {
    case 'ring': case 'watch': case 'wrist': return std(skin, { rough: 0.6 });
    case 'diamond': case 'crystal': return std(h.col, { rough: 0.05, metal: 0.3, opacity: 0.75, emissive: h.col, ei: 0.25 });
    case 'ghost': return std(h.col, { rough: 0.4, opacity: 0.45, emissive: h.col, ei: 0.6 });
    case 'void': return std(h.col, { rough: 0.3, emissive: '#7c3aed', ei: 1.2 });
    case 'lava': return std('#3f1d0b', { rough: 0.7, emissive: h.col, ei: 1.1 });
    case 'dragon': return std(h.col, { rough: 0.35, metal: 0.35, emissive: h.col, ei: 0.7 });
    case 'mitten': case 'boxing': return std(h.col, { rough: 0.9 });
    default: return std(h.col, { rough: h.metal ? 0.25 : 0.7, metal: h.metal || 0.05 });
  }
}
// a hand hanging from the wrist: palm, three fingers and a thumb (or a mitten / boxing glove / claw)
function handParts(g, h, mat, skin, side) {
  const kind = h && h.kind;
  if (kind === 'boxing' || kind === 'mitten') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), mat); b.scale.set(1, 1.15, 1); b.position.set(0.015, -0.04, 0); b.castShadow = true; g.add(b);
    const cuff = new THREE.Mesh(sbox(0.14, 0.08, 0.14), mat); cuff.position.set(0, 0.07, 0); cuff.castShadow = true; g.add(cuff);
    if (kind === 'boxing') { const c = new THREE.Mesh(sbox(0.2, 0.07, 0.18), std('#f8fafc', { rough: 0.9 })); c.position.set(-0.01, 0.02, 0); c.castShadow = true; g.add(c); }
    return;
  }
  const palm = new THREE.Mesh(ball(0.07, 14, 10), mat); palm.scale.set(0.85, 1.1, 1.02); palm.position.set(0, -0.03, 0); palm.castShadow = true; g.add(palm);
  for (let i = 0; i < 3; i++) {
    const z = (i - 1) * 0.044, f = new THREE.Mesh(capsule(0.02, 0.1), mat); f.position.set(0.004, -0.12, z); f.rotation.z = 0.12; f.castShadow = true; g.add(f);
    if (kind === 'claw' || kind === 'dragon') {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.075, 6), kind === 'dragon' ? glow(h.col, 1.8) : std('#e2e8f0', { metal: 0.9, rough: 0.2 }));
      c.position.set(0, -0.21, z); c.rotation.z = Math.PI; g.add(c);
    }
  }
  const th = new THREE.Mesh(capsule(0.022, 0.08), mat); th.position.set(0.035, -0.06, -side * 0.075); th.rotation.x = side * 0.5; th.castShadow = true; g.add(th);
  if (kind === 'power') { const k = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mat); k.position.set(0.01, -0.06, 0); k.scale.set(1.1, 1.2, 1.1); k.castShadow = true; g.add(k); }
  if (kind === 'wrist') { const w = new THREE.Mesh(sbox(0.15, 0.055, 0.15), glow(h.col, 1.6)); w.position.set(0, 0.075, 0); g.add(w); }
}
function makeHat(id) {
  const c = G.COS[id] || G.COS['hat_' + id]; const kind = c ? c.kind : id, col = c && c.col, c2 = c && c.col2;
  const g = new THREE.Group(), add = (geo, mat, x, y, z, rx = 0, rz = 0, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  switch (kind) {
    case 'hardhat': add(new THREE.SphereGeometry(0.28, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std('#facc15', { rough: 0.4 }), 0, 0, 0); add(cyl(0.34, 0.34, 0.04, 20), std('#eab308'), 0.05, 0, 0); break;
    case 'cowboy': add(cyl(0.48, 0.48, 0.04, 20), std('#92400e'), 0, 0, 0); add(cyl(0.2, 0.25, 0.3, 14), std('#a16207'), 0, 0.18, 0); break;
    case 'party': add(new THREE.ConeGeometry(0.2, 0.55, 14), std('#ec4899'), 0, 0.27, 0); add(new THREE.SphereGeometry(0.06, 8, 6), glow('#fde047', 2), 0, 0.56, 0); break;
    case 'cone': add(new THREE.ConeGeometry(0.24, 0.6, 14), std('#f97316'), 0, 0.3, 0); add(cyl(0.155, 0.17, 0.08, 14), std('#ffffff'), 0, 0.3, 0); break;
    case 'tophat': add(cyl(0.36, 0.36, 0.03, 20), std('#111827'), 0, 0, 0); add(cyl(0.21, 0.21, 0.45, 18), std('#111827'), 0, 0.25, 0); add(cyl(0.215, 0.215, 0.08, 18), std('#dc2626'), 0, 0.1, 0); break;
    case 'wizard': add(new THREE.ConeGeometry(0.3, 0.75, 16), std('#4c1d95'), 0, 0.37, 0, 0, 0.25); add(cyl(0.42, 0.42, 0.03, 20), std('#4c1d95'), 0, 0, 0); add(new THREE.OctahedronGeometry(0.06), glow('#fde047', 3), -0.1, 0.5, 0); break;
    case 'horns': for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.07, 0.3, 8), glow('#dc2626', 1.2), 0, 0.1, s * 0.15, s * 0.5); break;
    case 'crown': { add(cyl(0.24, 0.22, 0.18, 8, 1), std('#ffd23f', { metal: 0.9, rough: 0.2 }), 0, 0.08, 0); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(new THREE.ConeGeometry(0.05, 0.14, 4), std('#ffd23f', { metal: 0.9, rough: 0.2 }), Math.cos(a) * 0.2, 0.22, Math.sin(a) * 0.2); } break; }
    case 'halo': add(new THREE.TorusGeometry(0.25, 0.035, 8, 28), glow('#fef08a', 3), 0, 0.35, 0, Math.PI / 2); break;
    case 'cap': add(new THREE.SphereGeometry(0.235, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(col, { rough: 0.7 }), 0, -0.02, 0); add(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 20, 1, false, 0, Math.PI), std(col, { rough: 0.7 }), 0.1, -0.035, 0, 0, -0.18);   /* brim, tipped down a little */ add(new THREE.SphereGeometry(0.025, 8, 6), std(col, { rough: 0.7 }), 0, 0.215, 0); break;
    case 'beanie': add(new THREE.SphereGeometry(0.235, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), std(col, { rough: 0.9 }), 0, -0.04, 0); add(new THREE.SphereGeometry(0.06, 8, 6), std('#f8fafc', { rough: 0.9 }), 0, 0.2, 0); break;
    case 'bandana': add(new THREE.TorusGeometry(0.212, 0.045, 8, 36), std(col, { rough: 0.8 }), 0, -0.07, 0, Math.PI / 2); for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.03, 0.1, 4, 8), std(col, { rough: 0.8 }), -0.25, -0.12, s * 0.04, s * 0.5, 0, 0.5); break;
    case 'phones': add(new THREE.TorusGeometry(0.24, 0.025, 6, 20, Math.PI), std('#1f2937'), 0, -0.04, 0, 0, 0, Math.PI / 2); for (const s of [-1, 1]) add(cyl(0.08, 0.08, 0.06, 14), std(col, { rough: 0.4 }), 0, -0.12, s * 0.23, Math.PI / 2); break;
    case 'viking': add(new THREE.SphereGeometry(0.235, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std('#94a3b8', { metal: 0.8, rough: 0.3 }), 0, -0.03, 0); for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.05, 0.28, 8), std('#f5f5f4'), 0, 0.12, s * 0.27, s * 0.9); break;
    case 'chef': add(cyl(0.2, 0.2, 0.16, 16), std('#ffffff', { rough: 0.9 }), 0, 0.06, 0); add(new THREE.SphereGeometry(0.26, 14, 10), std('#ffffff', { rough: 0.9 }), 0, 0.26, 0); break;
    case 'pirate': add(new THREE.SphereGeometry(0.235, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), std('#111827', { rough: 0.8 }), 0, -0.07, 0); add(rbox(0.56, 0.2, 0.3, 0.09, 3), std('#111827', { rough: 0.8 }), 0, 0.03, 0); add(new THREE.SphereGeometry(0.035, 10, 8), std('#f5f5f4'), 0.16, 0.07, 0); for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.012, 0.06, 4, 6), std('#f5f5f4'), 0.165, 0.07, 0, s * 0.8); break;
    case 'flower': for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(new THREE.SphereGeometry(0.06, 8, 6), std(['#f472b6', '#fde047', '#a78bfa', '#fb923c'][i % 4]), Math.cos(a) * 0.22, 0.02, Math.sin(a) * 0.22); } break;
    case 'antenna': for (const s of [-1, 1]) { add(cyl(0.012, 0.012, 0.32, 6), std('#1f2937'), 0, 0.14, s * 0.08, s * 0.3); add(new THREE.SphereGeometry(0.045, 8, 6), glow('#84cc16', 1.5), 0, 0.3, s * 0.13); } break;
    case 'propeller': add(new THREE.SphereGeometry(0.235, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std('#ef4444'), 0, -0.02, 0); { const p = add(box(0.5, 0.015, 0.06), std('#facc15'), 0, 0.25, 0); p.userData.spinY = 18; } add(cyl(0.015, 0.015, 0.06, 6), std('#1f2937'), 0, 0.22, 0); break;
    case 'astro': add(new THREE.SphereGeometry(0.34, 18, 14), std('#cbd5e1', { opacity: 0.35, rough: 0.05 }), 0, -0.2, 0); add(new THREE.TorusGeometry(0.3, 0.04, 8, 24), std('#f8fafc'), 0, -0.47, 0, Math.PI / 2); break;
    case 'santa': add(new THREE.ConeGeometry(0.23, 0.42, 14), std('#dc2626', { rough: 0.9 }), -0.05, 0.2, 0, 0, 0.35); add(cyl(0.245, 0.245, 0.07, 16), std('#f8fafc', { rough: 0.9 }), 0, -0.01, 0); add(new THREE.SphereGeometry(0.06, 8, 6), std('#f8fafc'), -0.17, 0.38, 0); break;
    case 'bunny': for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.05, 0.3, 4, 8), std('#f5f5f4', { rough: 0.9 }), 0, 0.25, s * 0.1, s * 0.15); break;
    case 'saturn': add(new THREE.SphereGeometry(0.14, 16, 12), glow('#f59e0b', 1), 0, 0.35, 0); { const r = add(new THREE.TorusGeometry(0.24, 0.02, 6, 30), glow('#fde68a', 2), 0, 0.35, 0, 1.2); r.userData.spinY = 1.5; } break;
    case 'flame': for (let i = 0; i < 5; i++) { const f = add(new THREE.ConeGeometry(0.08 - i * 0.008, 0.3 + (i % 2) * 0.15, 8), glow(i % 2 ? '#fde047' : '#f97316', 3), (i - 2) * 0.05, 0.18, ((i * 7) % 5 - 2) * 0.05); f.userData.flick = i; } break;
    case 'samurai': add(new THREE.SphereGeometry(0.24, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(col, { rough: 0.35, metal: 0.6 }), 0, 0, 0); add(cyl(0.42, 0.42, 0.035, 24), std(col, { rough: 0.4, metal: 0.6 }), 0, 0, 0);
      add(rbox(0.3, 0.12, 0.36, 0.05, 3), std(col, { rough: 0.5, metal: 0.5 }), -0.17, -0.12, 0);
      add(new THREE.CapsuleGeometry(0.025, 0.26, 4, 8), std(c2 || '#fbbf24', { metal: 0.9, rough: 0.2 }), 0.18, 0.15, 0, 0, -0.35);
      for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.045, 0.32, 6), std(c2 || '#fbbf24', { metal: 0.9, rough: 0.2 }), 0, 0.15, s * 0.2, s * 0.95);
      break;
    case 'tricorn': add(cyl(0.44, 0.44, 0.035, 20), std(col, { rough: 0.8 }), 0, 0, 0); add(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(col, { rough: 0.8 }), 0, 0, 0);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; add(rbox(0.34, 0.12, 0.04, 0.02, 2), std(col, { rough: 0.8 }), Math.cos(a) * 0.2, 0.08, Math.sin(a) * 0.2, 0, 0, -a); }
      add(new THREE.SphereGeometry(0.035, 10, 8), std(c2 || '#fbbf24', { metal: 0.8 }), 0.215, 0.08, 0); break;
    case 'jester': add(new THREE.SphereGeometry(0.24, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(col, { rough: 0.9 }), 0, -0.01, 0);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2, cone = add(new THREE.ConeGeometry(0.09, 0.42, 8), std(i % 2 ? (c2 || '#fde047') : col, { rough: 0.9 }), Math.cos(a) * 0.14, 0.22, Math.sin(a) * 0.14);
        cone.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55); add(new THREE.SphereGeometry(0.055, 8, 6), glow(c2 || '#fde047', 1.6), Math.cos(a) * 0.26, 0.42, Math.sin(a) * 0.26); } break;
    case 'catears': for (const s of [-1, 1]) { add(new THREE.ConeGeometry(0.11, 0.26, 4), std(col, { rough: 0.85 }), 0, 0.12, s * 0.14, 0, s * 0.2); add(new THREE.ConeGeometry(0.06, 0.16, 4), std(c2 || '#fbcfe8', { rough: 0.85 }), 0.01, 0.12, s * 0.14, 0, s * 0.2); } break;
    case 'foxears': for (const s of [-1, 1]) { add(new THREE.ConeGeometry(0.1, 0.36, 6), std(col, { rough: 0.9 }), 0, 0.17, s * 0.15, 0, s * 0.16); add(new THREE.ConeGeometry(0.055, 0.13, 6), std(c2 || '#fef3c7', { rough: 0.9 }), 0, 0.33, s * 0.19, 0, s * 0.16); } break;
    case 'mushroom': add(new THREE.SphereGeometry(0.34, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.4), std(col, { rough: 0.7 }), 0, 0.02, 0); add(cyl(0.14, 0.18, 0.14, 12), std(c2 || '#fef3c7', { rough: 0.8 }), 0, -0.05, 0);
      for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; add(new THREE.SphereGeometry(0.05, 8, 6), std('#f8fafc', { rough: 0.6 }), Math.cos(a) * 0.2, 0.2, Math.sin(a) * 0.2); } break;
    case 'headset': add(new THREE.TorusGeometry(0.24, 0.025, 6, 20, Math.PI), std('#1f2937'), 0, -0.02, 0, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) { add(cyl(0.09, 0.09, 0.06, 14), std(col, { rough: 0.4 }), 0, -0.08, s * 0.23, Math.PI / 2); add(cyl(0.06, 0.06, 0.02, 12), glow(col, 1.5), 0.02, -0.08, s * 0.23, Math.PI / 2); }
      add(cyl(0.012, 0.012, 0.18, 6), std('#1f2937'), 0.12, -0.18, -0.23, 0, 0.5); add(new THREE.SphereGeometry(0.035, 8, 6), glow(col, 2), 0.18, -0.26, -0.23); break;
    case 'pumpkin': add(new THREE.SphereGeometry(0.27, 16, 12), std(col, { rough: 0.6 }), -0.09, 0, 0);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; add(new THREE.SphereGeometry(0.05, 8, 6), std('#b45309', { rough: 0.8 }), -0.09, Math.cos(a) * 0.24, Math.sin(a) * 0.24); }
      add(cyl(0.04, 0.05, 0.12, 8), std(c2 || '#4d7c0f', { rough: 0.9 }), -0.05, 0.3, 0); break;
    case 'sombrero': add(cyl(0.5, 0.5, 0.03, 24), std(col, { rough: 0.85 }), 0, 0.01, 0); add(cyl(0.17, 0.22, 0.3, 14), std(col, { rough: 0.85 }), 0, 0.16, 0); add(cyl(0.225, 0.225, 0.06, 16), std(c2 || '#b91c1c', { rough: 0.7 }), 0, 0.04, 0); break;
    case 'laurel': add(new THREE.TorusGeometry(0.22, 0.035, 6, 24), std(c2 || '#4d7c0f', { rough: 0.8 }), 0, 0.14, 0, Math.PI / 2);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; add(new THREE.SphereGeometry(0.045, 8, 6), std(i % 2 ? col : (c2 || '#4d7c0f'), { metal: 0.4, rough: 0.5 }), Math.cos(a) * 0.24, 0.14 + Math.sin(a * 2) * 0.02, Math.sin(a) * 0.24); } break;
  }
  return g;
}
// face cosmetics, drawn on the head (head space: front is +x)
/* Face accessories, head space (front is +x). Cloth and masks are shells: a copy of the skull pushed out where they cover
   (faceShell's weight 0..1, soft at the edges), so they hug the rounded head; glasses and patches sit on the face curve (headX). */
const _faceShells = new Map();
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function faceShell(key, puff, w) { let g = _faceShells.get(key); if (!g) { g = squircle(HEAD.x, HEAD.y, HEAD.z, HEAD.n, 56, 40, (x, y, z) => 0.95 + (puff - 0.95) * w(x, y, z)); _faceShells.set(key, g); } return g; }
const EYE_Y = 0.045, EYE_Z = 0.082, eyeX = headX(EYE_Y, EYE_Z);
function makeFace(c) {
  const g = new THREE.Group(), add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = false; g.add(m); return m; }, col = c.col;
  const strap = (mat, y, tilt = 0) => add(new THREE.TorusGeometry(0.212, 0.016, 6, 40), mat, 0, y, 0, Math.PI / 2 + tilt);   /* a band all the way round the head */
  const lens = (mat, s, sc = 1) => add(EYE_GEO, mat, eyeX + 0.026, EYE_Y, s * EYE_Z, 0, -s * 0.32).scale.set(0.016, 0.054 * sc, 0.062 * sc);   /* in front of the eye, a bit bigger */
  const temples = (mat) => { for (const s of [-1, 1]) add(capsule(0.009, 0.2), mat, 0.05, EYE_Y + 0.01, s * 0.2, 0, 0, Math.PI / 2); };
  const onFace = (geo, mat, y, z, out = 0.004) => { const m = add(geo, mat, headX(y, z) + out, y, z, 0, -Math.atan2(z, 0.2) * 0.9); return m; };
  switch (c.kind) {
    case 'shades': { const dark = std('#111827', { rough: 0.08, metal: 0.5 }); for (const s of [-1, 1]) lens(dark, s, 1.1); add(capsule(0.01, 0.06), std(col, { metal: 0.6 }), eyeX + 0.03, EYE_Y + 0.025, 0, Math.PI / 2); temples(std(col, { metal: 0.6 })); break; }
    case 'glasses': case 'gold3d': for (const s of [-1, 1]) { const fc = col === '#ef4444' && c.kind === 'gold3d' ? (s < 0 ? '#ef4444' : '#22d3ee') : col; add(new THREE.TorusGeometry(0.058, 0.011, 8, 20), std(fc, { metal: 0.5 }), eyeX + 0.03, EYE_Y, s * EYE_Z, 0, Math.PI / 2 - s * 0.32);
        if (c.kind === 'gold3d') add(new THREE.CircleGeometry(0.056, 20), std(s < 0 ? '#ef4444' : '#22d3ee', { opacity: 0.6 }), eyeX + 0.029, EYE_Y, s * EYE_Z, 0, Math.PI / 2 - s * 0.32); }
      add(capsule(0.009, 0.06), std(col, { metal: 0.5 }), eyeX + 0.032, EYE_Y + 0.01, 0, Math.PI / 2); temples(std(col, { metal: 0.5 })); break;
    case 'monocle': add(new THREE.TorusGeometry(0.062, 0.012, 8, 20), std(col, { metal: 0.9, rough: 0.2 }), eyeX + 0.03, EYE_Y, EYE_Z, 0, Math.PI / 2 - 0.32); add(cyl(0.004, 0.004, 0.2, 4), std(col, { metal: 0.9 }), eyeX + 0.02, -0.06, 0.13); break;
    case 'eyepatch': { const m = std('#111827', { rough: 0.6 }); add(EYE_GEO, m, eyeX + 0.012, EYE_Y, -EYE_Z, 0, 0.32).scale.set(0.02, 0.06, 0.055); strap(m, 0.09, 0.35); break; }
    case 'stache': for (const s of [-1, 1]) { const m = add(capsule(0.022, 0.1), std(col, { rough: 0.9 }), headX(-0.045, 0.04) + 0.012, -0.045, s * 0.04, 0, 0, 0); m.rotation.set(Math.PI / 2 + s * 0.35, -s * 0.25, 0, 'YXZ'); } break;
    case 'beard': case 'grayb': add(faceShell('beard', 1.09, (x, y) => smooth(0.3, 0.45, -y) * smooth(-0.5, -0.1, x)), std(col, { rough: 0.95 }), 0, 0, 0);
      for (const s of [-1, 1]) { const m = add(capsule(0.022, 0.1), std(col, { rough: 0.95 }), headX(-0.045, 0.04) + 0.012, -0.045, s * 0.04); m.rotation.set(Math.PI / 2 + s * 0.35, -s * 0.25, 0, 'YXZ'); } break;
    case 'mask': add(faceShell('mask', 1.14, (x, y) => smooth(-0.1, 0.02, -y) * smooth(-0.15, 0.25, x)), std(col, { rough: 0.9 }), 0, 0, 0); break;
    case 'ninja': add(faceShell('ninja', 1.12, (x, y) => 1 - smooth(0.1, 0.03, Math.abs(y - 0.21)) * smooth(0.2, 0.45, x)), std(col, { rough: 0.9 }), 0, 0, 0); break;
    case 'clown': add(new THREE.SphereGeometry(0.05, 14, 10), std(col, { rough: 0.3 }), headX(-0.025, 0) + 0.02, -0.025, 0); break;
    case 'visor': add(faceShell('visor', 1.17, (x, y) => smooth(0.4, 0.3, Math.abs(y - 0.21)) * smooth(0.0, 0.3, x)), glow(col, 2.2), 0, 0, 0).userData.rainbow = c.anim === 'rainbow'; break;   /* a glowing band that wraps the eyes */
    case 'goggles': for (const s of [-1, 1]) { add(new THREE.TorusGeometry(0.062, 0.018, 8, 20), std(col, { metal: 0.8, rough: 0.25 }), eyeX + 0.03, EYE_Y, s * EYE_Z, 0, Math.PI / 2 - s * 0.32); lens(std('#1f2937', { rough: 0.15, metal: 0.4 }), s, 1.05); }
      add(capsule(0.014, 0.06), std(col, { metal: 0.8 }), eyeX + 0.03, EYE_Y + 0.005, 0, Math.PI / 2); strap(std('#3f2a1d', { rough: 0.9 }), EYE_Y + 0.01); break;
    case 'cybermask': add(faceShell('cyber', 1.1, (x, y) => smooth(-0.08, 0.04, -y) * smooth(-0.15, 0.25, x)), std('#111827', { rough: 0.35, metal: 0.5 }), 0, 0, 0);
      add(new THREE.TorusGeometry(0.225, 0.012, 6, 24, 1.3), glow(col, 2), 0, -0.03, 0, Math.PI / 2, 0, -0.65); add(new THREE.TorusGeometry(0.21, 0.012, 6, 24, 1.1), glow(col, 2), 0, -0.15, 0, Math.PI / 2, 0, -0.55); break;
    case 'scarf': add(new THREE.TorusGeometry(0.15, 0.06, 10, 24), std(col, { rough: 0.95 }), 0, -0.24, 0, Math.PI / 2); add(capsule(0.045, 0.24), std(col, { rough: 0.95 }), 0.12, -0.33, 0.08, 0, 0, 0.25); break;
    case 'warpaint': { const m = std(col, { rough: 0.9 }); for (const s of [-1, 1]) for (let i = 0; i < 2; i++) onFace(capsule(0.008, 0.06), m, -0.02 - i * 0.035, s * (0.115 + i * 0.012), -0.002).rotation.x = Math.PI / 2;
      onFace(capsule(0.008, 0.07), m, 0.155, 0, 0).rotation.z = 0; break; }
    case 'lasereye': add(EYE_GEO, std('#111827', { rough: 0.3 }), eyeX + 0.012, EYE_Y, -EYE_Z, 0, 0.32).scale.set(0.02, 0.06, 0.055); add(new THREE.SphereGeometry(0.03, 10, 8), glow(col, 3), eyeX + 0.03, EYE_Y, -EYE_Z); strap(std('#111827', { rough: 0.4 }), 0.09, 0.35); break;
    case 'gasmask': add(faceShell('gas', 1.1, (x, y) => smooth(-0.05, 0.06, -y) * smooth(-0.15, 0.25, x)), std(col, { rough: 0.7 }), 0, 0, 0);
      for (const s of [-1, 1]) add(cyl(0.05, 0.05, 0.05, 14), std('#1f2937', { rough: 0.4 }), headX(-0.07, 0.11) + 0.035, -0.07, s * 0.11, 0, -s * 0.5, Math.PI / 2);
      add(cyl(0.045, 0.045, 0.06, 14), std('#1f2937', { rough: 0.4 }), headX(-0.1, 0) + 0.045, -0.1, 0, 0, 0, Math.PI / 2); break;
    case 'vr': add(rbox(0.09, 0.14, 0.34, 0.04, 3), std('#111827', { rough: 0.25, metal: 0.4 }), eyeX + 0.03, EYE_Y + 0.005, 0); add(rbox(0.02, 0.06, 0.28, 0.01, 2), glow(col, 1.2), eyeX + 0.078, EYE_Y + 0.005, 0); strap(std('#1f2937'), EYE_Y + 0.02); break;
    case 'blush': for (const s of [-1, 1]) onFace(new THREE.SphereGeometry(0.03, 10, 8), std(col, { rough: 0.5, opacity: 0.8 }), -0.03, s * 0.12, -0.012).scale.set(0.35, 0.7, 1.2); add(new THREE.OctahedronGeometry(0.03), glow('#fde047', 2), headX(0.16, 0.14) + 0.02, 0.16, 0.14); break;
  }
  return g;
}
// back cosmetics (back is -x)
function makeBack(c) {
  const g = new THREE.Group(), add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; }, col = c.col, c2 = c.col2;
  switch (c.kind) {
    case 'cape': { const cp = add(box(0.03, 0.95, 0.46), std(col, { rough: 0.85 }), -0.27, 0.98, 0); cp.userData.cape = true; break; }
    case 'pack': add(box(0.18, 0.38, 0.34), std(col, { rough: 0.8 }), -0.27, 1.2, 0); add(box(0.04, 0.16, 0.26), std(col, { rough: 0.8 }), -0.37, 1.12, 0); break;
    case 'wings': { const mat = c.id.endsWith('crystal') ? std(col, { opacity: 0.6, rough: 0.05, emissive: col, ei: 0.5 }) : c.id.endsWith('gold') ? std(col, { metal: 0.9, rough: 0.2, emissive: col, ei: 0.2 }) : std(col, { rough: 0.7 });
      // each wing: a bony top edge and four tapered feathers fanning down and out, shortest near the body
      for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(-0.26, 1.4, s * 0.1);
        const arm = new THREE.Mesh(box(0.05, 0.06, 0.72), mat); arm.position.set(0, 0.12, s * 0.36); arm.rotation.x = -s * 0.25; arm.castShadow = true; w.add(arm);
        for (let i = 0; i < 4; i++) { const len = 0.32 + i * 0.12, f = new THREE.Mesh(box(0.025, len, 0.15), mat); f.position.set(-0.01, 0.12 - len / 2, s * (0.14 + i * 0.16)); f.rotation.x = s * (0.08 + i * 0.1); f.castShadow = true; w.add(f); }
        w.rotation.x = s * 0.5; w.userData.wing = s; g.add(w); } break; }
    case 'jet': for (const s of [-1, 1]) { add(cyl(0.08, 0.08, 0.42, 12), std(col, { metal: 0.8, rough: 0.3 }), -0.3, 1.18, s * 0.1); add(new THREE.ConeGeometry(0.06, 0.18, 10), glow('#f97316', 3), -0.3, 0.88, s * 0.1, Math.PI).userData.flick = s + 2; } break;
    case 'sword': add(box(0.05, 1.1, 0.1), std(col, { metal: 0.9, rough: 0.2 }), -0.27, 1.2, 0, 0.7); add(box(0.06, 0.06, 0.32), std('#b45309'), -0.27, 1.55, 0.22, 0.7); break;
    case 'guitar': add(box(0.08, 0.42, 0.34), std(col, { rough: 0.5 }), -0.28, 1.05, 0, 0.5); add(box(0.04, 0.55, 0.06), std('#3f2a1d'), -0.28, 1.45, 0.25, 0.5); break;
    case 'tank': add(cyl(0.12, 0.12, 0.55, 14), std(col, { metal: 0.6, rough: 0.3 }), -0.3, 1.18, 0); add(cyl(0.04, 0.04, 0.08, 8), std('#1f2937'), -0.3, 1.5, 0); break;
    case 'shield': add(cyl(0.3, 0.3, 0.06, 20), std(col, { rough: 0.5, metal: 0.6 }), -0.26, 1.2, 0, 0, Math.PI / 2);
      add(new THREE.TorusGeometry(0.3, 0.035, 6, 24), std(c2 || '#fbbf24', { metal: 0.8, rough: 0.25 }), -0.26, 1.2, 0, 0, 0, Math.PI / 2);
      add(new THREE.SphereGeometry(0.09, 10, 8), std(c2 || '#fbbf24', { metal: 0.9, rough: 0.2 }), -0.3, 1.2, 0); break;
    case 'quiver': add(cyl(0.09, 0.11, 0.5, 12), std(col, { rough: 0.85 }), -0.3, 1.2, 0.14, 0.15);
      add(new THREE.TorusGeometry(0.09, 0.018, 6, 14), std(c2 || '#fbbf24', { metal: 0.8 }), -0.3, 1.44, 0.14, Math.PI / 2);
      for (let i = 0; i < 4; i++) { add(cyl(0.012, 0.012, 0.36, 5), std('#b45309'), -0.3 + (i - 1.5) * 0.025, 1.52, 0.14 + (i - 1.5) * 0.02, 0.15); add(new THREE.ConeGeometry(0.03, 0.09, 5), std(c2 || '#e2e8f0', { metal: 0.6 }), -0.3 + (i - 1.5) * 0.025, 1.7, 0.14 + (i - 1.5) * 0.02, 0.15); } break;
    case 'parasol': add(cyl(0.018, 0.018, 1.2, 6), std('#78350f', { rough: 0.7 }), -0.32, 1.5, 0);
      add(new THREE.ConeGeometry(0.4, 0.26, 16), std(col, { rough: 0.6 }), -0.32, 2.13, 0).userData.spinY = 1.2;
      add(new THREE.TorusGeometry(0.4, 0.02, 6, 24), std(c2 || '#fde68a', { metal: 0.5 }), -0.32, 2.0, 0, Math.PI / 2); break;
    case 'hoverboard': add(box(0.07, 0.56, 0.26), std(col, { rough: 0.4, metal: 0.4 }), -0.3, 1.0, 0, 0, 0.1);
      add(box(0.02, 0.48, 0.05), glow(c2 || '#7c3aed', 2.4), -0.34, 1.0, 0, 0, 0.1);
      for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.09, 0.02, 6, 14), glow(col, 2), -0.3, 1.29, s * 0.16, 0, 0, Math.PI / 2); break;
    case 'banner': add(cyl(0.02, 0.02, 1.3, 6), std('#78350f', { rough: 0.7 }), -0.32, 1.55, 0);
      add(box(0.03, 0.5, 0.34), std(col, { rough: 0.85 }), -0.32, 1.7, 0).userData.cape = true;
      add(box(0.032, 0.16, 0.2), std(c2 || '#fbbf24', { metal: 0.6 }), -0.32, 1.78, 0);
      add(new THREE.SphereGeometry(0.04, 8, 6), std(c2 || '#fbbf24', { metal: 0.8 }), -0.32, 2.22, 0); break;
    case 'butterfly': { const mat = std(col, { rough: 0.5, opacity: 0.85, emissive: col, ei: 0.15 });
      for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(-0.27, 1.38, s * 0.08); w.userData.wing = s;
        const up = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), mat); up.scale.set(0.12, 1.15, 0.7); up.position.set(-0.02, 0.16, s * 0.2); up.castShadow = true; w.add(up);
        const lo = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), mat); lo.scale.set(0.1, 0.9, 0.65); lo.position.set(-0.02, -0.1, s * 0.16); lo.castShadow = true; w.add(lo); g.add(w); }
      add(cyl(0.025, 0.025, 0.4, 8), std(c2 || '#78350f', { rough: 0.7 }), -0.27, 1.38, 0); break; }
  }
  return g;
}
const AURA_GEO = (() => { const g = new THREE.TorusGeometry(0.58, 0.03, 6, 48); g.userData.keep = true; return g; })();
// an aura: a ring at the feet, orbiting orbs, a rising pillar of light, or a bloom of petals
function makeAura(a) {
  const g = new THREE.Group(), col = a.col === 'rainbow' ? '#ffffff' : a.col, kind = a.kind || 'ring', m = glow(col, 2.2), meshes = [];
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = false; g.add(o); meshes.push(o); return o; };
  if (kind === 'orbit') {
    for (let i = 0; i < 3; i++) { const o = add(new THREE.SphereGeometry(0.075, 10, 8), m, 0.42, 0.4 + i * 0.28, 0); o.userData.orb = i; }
  } else if (kind === 'pillar') {
    const p = add(new THREE.CylinderGeometry(0.32, 0.5, 2.0, 16, 1, true), std(col, { emissive: col, ei: 1.1, opacity: 0.2, rough: 0.4 }), 0, 1.0, 0); p.userData.pillar = 1;
    for (let i = 0; i < 2; i++) { const r = add(AURA_GEO, m, 0, 0.1, 0); r.rotation.x = Math.PI / 2; r.userData.rise = i; }
  } else if (kind === 'bloom') {
    for (let i = 0; i < 8; i++) { const ang = (i / 8) * Math.PI * 2, o = add(new THREE.SphereGeometry(0.1, 8, 6), m, Math.cos(ang) * 0.4, 0.08, Math.sin(ang) * 0.4); o.scale.set(0.5, 1.6, 1); o.rotation.y = -ang; o.userData.petal = i; }
  } else {
    const r = add(AURA_GEO, m, 0, 0.02, 0); r.rotation.x = Math.PI / 2;
  }
  g.userData.auraMeshes = meshes;
  return g;
}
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
    this.label = this.preview ? null : textSprite(name, { color, size: 56, scale: 0.9, bill: true });
    this.rig.add(this.crate, this.stars, this.pick, this.aura);
    if (this.label) { this.label.position.y = 2.25; this.g.add(this.label); }
    if (!this.preview) scene.add(this.g);
    this.styleKey = ''; this.lookK = ''; this.limbs = []; this.yaw = 0; this.walk = 0; this.trailT = 0; this.spd = 0; this.swing = 0; this.lean = 0; this.squash = 0; this.rag = null;
    this.blink = 0; this.blinkT = 2 + Math.random() * 3; this.auraMeshes = []; this.auraParts = [];
    this.applyLook(defaultLook(color));
  }
  // (re)build the body from a look: skin, hair, and every worn cosmetic
  applyLook(L) {
    const key = lookKey(L); if (key === this.lookK) return; this.lookK = key; this.look = L;
    for (const grp of [this.upper, this.lower]) { for (const o of [...grp.children]) { grp.remove(o); disposeTree(o); } }
    this.limbs = []; const eq = L.eq || {}, skin = G.SKIN_TONES[L.sk] || G.SKIN_TONES[1], C = (id) => (id ? G.COS[id] : null);
    const top = C(eq.top) || { style: 'tee', col: L.col || this.color, id: 'base' }, legs = C(eq.legs) || { style: 'pants', col: '#2b4c7e' }, shoes = C(eq.shoes) || { style: 'sneakers', col: '#f1f5f9' }, hand = C(eq.hand);
    const mSkin = std(skin, { rough: 0.6 }), mTop = topMat(top), mTop2 = std(top.col2 || '#f8fafc', { rough: 0.7 }), mLegs = std(legs.col, { rough: 0.8, emissive: legs.glow ? '#6366f1' : '#000000', ei: legs.glow ? 0.6 : 1 }), mShoe = std(shoes.col, { rough: 0.45, metal: shoes.col === '#fbbf24' ? 0.8 : 0.05 }), mSole = std('#e5e7eb', { rough: 0.8 }), mHand = handMat(hand, skin);
    const sl = SLEEVES[top.style] ?? 1; this.mats = { mSkin, mTop, mLegs, sleeve: sl ? mTop : mSkin, fore: sl >= 2 ? mTop : mSkin, shin: legs.style === 'shorts' ? mSkin : mLegs, mShoe, mHand };
    const put = (grp, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; grp.add(m); return m; };
    // torso + pelvis + belt
    put(this.lower, HIPS_GEO, mLegs, 0, AV.hip, 0);
    put(this.lower, cyl(0.218, 0.212, 0.06, 26), std('#1f2937', { rough: 0.5 }), 0, AV.hip + 0.1, 0).scale.set(0.7, 1, 1);
    put(this.lower, mbox(0.05, 0.072, 0.075, 0.012), std('#fbbf24', { metal: 0.8, rough: 0.25 }), 0.152, AV.hip + 0.103, 0);
    this.torso = put(this.upper, TORSO_GEO, mTop, 0, AV.torso, 0);
    put(this.upper, cyl(0.07, 0.075, 0.12, 12), mSkin, 0, 1.5, 0);   /* neck */
    if (top.style === 'jacket') put(this.upper, sbox(0.012, 0.5, 0.16), mTop2, 0.172, AV.torso, 0);
    if (top.style === 'suit') { put(this.upper, sbox(0.012, 0.5, 0.15), std('#f8fafc'), 0.172, AV.torso, 0); put(this.upper, sbox(0.014, 0.34, 0.07), std(top.col2 === '#f8fafc' ? '#dc2626' : top.col2, { rough: 0.5 }), 0.178, 1.2, 0); }
    if (top.style === 'hoodie') { put(this.upper, sbox(0.14, 0.24, 0.42), mTop, -0.2, 1.52, 0); put(this.upper, sbox(0.012, 0.14, 0.3), mTop, 0.173, 1.04, 0); }
    if (top.style === 'armour') {
      put(this.upper, sbox(0.06, 0.42, 0.46), mTop, 0.19, AV.torso, 0); put(this.upper, sbox(0.05, 0.4, 0.44), mTop, -0.19, AV.torso, 0);
      for (const s of [-1, 1]) put(this.upper, sbox(0.2, 0.12, 0.22), mTop, 0, 1.41, s * 0.3);
      put(this.upper, sbox(0.07, 0.05, 0.48), mTop2, 0.2, 1.4, 0); put(this.upper, sbox(0.36, 0.05, 0.52), mTop2, 0, 0.92, 0);
    }
    if (top.style === 'vest') {
      put(this.upper, sbox(0.05, 0.4, 0.4), mTop, 0.19, AV.torso, 0);
      for (const s of [-1, 1]) { put(this.upper, sbox(0.05, 0.1, 0.14), mTop2, 0.22, 1.06, s * 0.11); put(this.upper, sbox(0.05, 0.1, 0.1), mTop2, 0.19, 1.44, s * 0.15); }
    }
    if (top.style === 'robe') {
      put(this.upper, sbox(0.36, 0.72, 0.52), mTop, 0, 1.06, 0);
      put(this.upper, sbox(0.37, 0.09, 0.53), mTop2, 0, 1.22, 0);
      for (const s of [-1, 1]) put(this.upper, sbox(0.02, 0.6, 0.11), mTop2, 0.185, 1.06, s * 0.1);
    }
    if (top.style === 'poncho') {
      put(this.upper, sbox(0.4, 0.38, 0.64), mTop, 0, 1.27, 0);
      for (const s of [-1, 1]) put(this.upper, sbox(0.4, 0.06, 0.05), mTop2, 0, 1.07, s * 0.29);
      put(this.upper, sbox(0.24, 0.1, 0.3), mTop2, 0, 1.46, 0);
    }
    if (top.style === 'jersey') {
      put(this.upper, sbox(0.02, 0.2, 0.3), mTop2, 0.178, 1.28, 0);
      put(this.upper, sbox(0.35, 0.04, 0.51), mTop2, 0, 1.3, 0);
    }
    if (top.style === 'kimono') {
      for (const s of [-1, 1]) put(this.upper, sbox(0.03, 0.52, 0.22), mTop2, 0.185, 1.18, s * 0.11);
      put(this.upper, sbox(0.36, 0.1, 0.52), mTop2, 0, 1.08, 0);
      put(this.upper, sbox(0.08, 0.12, 0.12), mTop2, -0.2, 1.08, 0);
    }
    // head: skull, ears, painted face, hair, hat / face cosmetics
    this.head = new THREE.Group(); this.head.position.y = AV.head; this.upper.add(this.head);
    put(this.head, HEAD_GEO, mSkin, 0, 0, 0);
    for (const s of [-1, 1]) put(this.head, ball(0.05, 12, 8), mSkin, -0.02, 0.01, s * 0.185).scale.set(0.75, 1.2, 0.55);   /* ears */
    const hm = std(G.HAIR_COLORS[L.hc] || G.HAIR_COLORS[1], { rough: 0.7 }), hs = L.hs | 0;
    this.eyes = []; this.faceMesh = null;
    for (const s of [-1, 1]) {   /* eyes follow the curve of the face; brows sit above them in the hair colour */
      const e = put(this.head, EYE_GEO, EYE_MAT, headX(0.045, 0.082) - 0.008, 0.045, s * 0.082); e.scale.set(0.022, 0.05, 0.037); e.rotation.y = -s * 0.32; e.castShadow = false; this.eyes.push(e);
      const b = put(this.head, capsule(0.012, 0.085), hm, headX(0.118, 0.085) + 0.004, 0.118, s * 0.085); b.rotation.set(Math.PI / 2 + s * 0.14, -s * 0.32, 0, 'YXZ'); b.castShadow = false;
    }
    put(this.head, ball(0.024, 12, 8), mSkin, headX(-0.025, 0) + 0.002, -0.025, 0).scale.set(0.8, 0.9, 1);   /* nose */
    put(this.head, MOUTH_GEO, MOUTH_MAT, headX(-0.1, 0) - 0.003, -0.068, 0).castShadow = false;   /* smile */
    if (hs === 0) put(this.head, hairGeo(0.7, 0.35, -0.15, 1.035), hm, 0, 0, 0);
    if (hs >= 1 && hs <= 4 || hs === 6 || hs === 8 || hs === 10) put(this.head, hairGeo(0.64, 0.16, -0.62, 1.085), hm, 0, 0, 0);
    if (hs === 2) for (let i = 0; i < 5; i++) { const s = put(this.head, new THREE.ConeGeometry(0.06, 0.18, 6), hm, -0.12 + (i % 3) * 0.1, 0.3, (i - 2) * 0.08); s.rotation.z = (i % 2 ? 0.3 : -0.2); }
    if (hs === 3) { put(this.head, sbox(0.07, 0.55, 0.42), hm, -0.2, -0.095, 0); for (const z of [-0.2, 0.2]) put(this.head, sbox(0.22, 0.42, 0.03), hm, -0.07, -0.02, z); }
    if (hs === 4) put(this.head, new THREE.SphereGeometry(0.1, 10, 8), hm, -0.24, 0.2, 0);
    if (hs === 5) put(this.head, sbox(0.36, 0.14, 0.08), hm, -0.02, 0.27, 0);
    if (hs === 6) for (let i = 0; i < 7; i++) put(this.head, new THREE.SphereGeometry(0.09, 8, 6), hm, -0.15 + (i % 4) * 0.1, 0.24, ((i * 3) % 5 - 2) * 0.08);
    if (hs === 8) { for (const [x, y, z, r] of [[-0.25, 0.02, 0, 0.1], [-0.28, -0.11, 0, 0.09], [-0.29, -0.22, 0, 0.07]]) put(this.head, new THREE.SphereGeometry(r, 10, 8), hm, x, y, z); put(this.head, sbox(0.08, 0.06, 0.11), std('#111827', { rough: 0.6 }), -0.22, 0.1, 0); }
    if (hs === 9) { put(this.head, new THREE.SphereGeometry(0.15, 12, 10), hm, 0, 0.23, 0); for (const [x, z] of [[-0.12, 0], [0.12, 0], [0, 0.13], [0, -0.13], [-0.09, 0.1], [0.09, -0.1]]) put(this.head, new THREE.SphereGeometry(0.13, 10, 8), hm, x, 0.2, z); }
    if (hs === 10) for (const s of [-1, 1]) { put(this.head, new THREE.SphereGeometry(0.075, 10, 8), hm, 0.1, 0.1, s * 0.2); put(this.head, new THREE.SphereGeometry(0.07, 10, 8), hm, -0.04, 0.02, s * 0.21); put(this.head, new THREE.SphereGeometry(0.06, 10, 8), hm, -0.16, -0.08, s * 0.18); }
    if (hs === 11) { put(this.head, hairGeo(0.62, 0.3, -0.3, 1.07), hm, 0, 0, 0); put(this.head, sbox(0.22, 0.05, 0.34), hm, 0.06, 0.25, 0); }
    this.hatSlot = new THREE.Group(); this.hatSlot.position.y = 0.21; this.head.add(this.hatSlot, this.mask); this.mask.position.y = 0.05;
    if (eq.hat && C(eq.hat)) this.hatSlot.add(makeHat(eq.hat));
    if (eq.face && C(eq.face)) this.head.add(makeFace(C(eq.face)));
    // arms (shoulder and elbow pivots) and legs (hip and knee pivots)
    for (const side of [-1, 1]) {
      const a = new THREE.Group(); a.position.set(0, AV.shoulder, side * 0.33); this.upper.add(a);
      put(a, ball(0.082), sl >= 1 ? mTop : mSkin, 0, -0.01, -side * 0.01);   /* round shoulder: no gap between the chest and the arm */
      put(a, capsule(0.08, 0.34), sl >= 1 ? mTop : mSkin, 0, -0.16, 0);
      const elbow = new THREE.Group(); elbow.position.y = -0.32; a.add(elbow);
      put(elbow, capsule(0.072, 0.32), sl >= 2 ? mTop : mSkin, 0, -0.15, 0);
      const hg = new THREE.Group(); hg.position.set(0.01, -0.36, 0); elbow.add(hg); handParts(hg, hand, mHand, skin, side);
      if (hand && hand.kind === 'watch') put(elbow, sbox(0.15, 0.04, 0.15), glow(hand.col, 1.4), 0, -0.3, 0);
      this.limbs.push({ pivot: a, elbow, side, arm: true, rz: 0, rx: 0, ez: 0 });
      const l = new THREE.Group(); l.position.set(0, AV.hip + 0.02 + side * 0.005, side * 0.11); this.lower.add(l);   // soles clear the floor; left/right tops never at the same height
      put(l, capsule(0.1, 0.44), mLegs, 0, -0.2, 0);
      if (legs.style === 'cargo') for (const s of [-1, 1]) put(l, sbox(0.18, 0.13, 0.05), mLegs, 0, -0.22, s * 0.105);
      const knee = new THREE.Group(); knee.position.y = -0.4; l.add(knee);
      put(knee, capsule(0.088, 0.38), legs.style === 'shorts' ? mSkin : mLegs, 0, -0.17, 0);
      if (legs.style === 'joggers') put(knee, sbox(0.18, 0.05, 0.18), std('#f8fafc'), 0, -0.315, 0);
      if (legs.style === 'greaves') { put(knee, sbox(0.03, 0.26, 0.16), mShoe, 0.09, -0.15, 0); put(knee, sbox(0.06, 0.08, 0.18), mShoe, 0.08, -0.02, 0); }
      if (shoes.style === 'boots') put(knee, sbox(0.26, 0.24, 0.2), mShoe, 0.03, -0.32, 0);
      else if (shoes.style === 'plated') { put(knee, sbox(0.27, 0.22, 0.21), mShoe, 0.03, -0.33, 0); put(knee, sbox(0.02, 0.06, 0.19), glow(shoes.col, 1.5), 0.17, -0.33, 0); }
      else { put(knee, rbox(0.27, 0.13, 0.2, 0.062, 4), mShoe, 0.04, -0.37, 0); put(knee, ball(0.07, 14, 10), mShoe, 0.12, -0.385, 0).scale.set(1, 0.85, 1.4); }   /* rounded sneaker with a toe cap */
      if (shoes.style === 'lightup') put(knee, rbox(0.3, 0.035, 0.2, 0.017, 2), glow(shoes.col, 2.2), 0.06, -0.435, 0);
      else put(knee, rbox(0.3, 0.035, 0.2, 0.017, 2), mSole, 0.06, -0.435, 0);
      if (shoes.style === 'winged') for (const s of [-1, 1]) { const w = put(knee, sbox(0.02, 0.14, 0.12), std(shoes.col2 || '#fbbf24', { metal: 0.5, rough: 0.3 }), -0.06, -0.36, s * 0.13); w.userData.wing = s; }
      if (shoes.style === 'rocket') { const fl = put(knee, new THREE.ConeGeometry(0.05, 0.16, 8), glow('#f97316', 3), -0.08, -0.42, 0); fl.rotation.z = -Math.PI / 2; fl.userData.flick = side; }
      this.limbs.push({ pivot: l, knee, side, arm: false, rz: 0, rx: 0, kz: 0 });
    }
    if (legs.style === 'kilt') { put(this.lower, cyl(0.27, 0.36, 0.29, 12), mLegs, 0, 0.75, 0); put(this.lower, cyl(0.305, 0.365, 0.05, 12), std(legs.col2 || '#dc2626', { rough: 0.85 }), 0, 0.62, 0); }
    if (eq.back && C(eq.back)) this.upper.add(makeBack(C(eq.back)));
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
    this.label = textSprite(`${f.lv ? 'Lv' + f.lv + ' ' : ''}${f.tg ? '[' + f.tg + '] ' : ''}${this.name}`, { color: this.color, size: 56, scale: 0.9, bill: true }); this.label.position.y = 2.25; this.g.add(this.label);
  }
  /* 🚚 the vehicle you haul farm cargo in (k = tier, cg = how full 0..1) */
  setVehicle(k, cg) {
    k = k | 0; const n = k ? Math.round((cg || 0) * 6) : 0; if (k === (this.vehK || 0) && n === (this.vehN || 0)) return; this.vehK = k; this.vehN = n;
    if (this.veh) { this.g.remove(this.veh); disposeTree(this.veh); this.veh = null; }
    if (k) { this.veh = vehicleMesh(k, n); this.g.add(this.veh); }
    this.rig.position.y = VEH_SEAT[k] || 0; if (this.label) this.label.position.y = 2.25 + (VEH_SEAT[k] || 0);
  }
  update(dt, t, x, y, f) {
    if (!this.preview) this.setVehicle(f.vh, f.cg);
    this.setStyle(f); if (f.look) this.applyLook(f.look);
    if (this.trail && Math.hypot(x - this.g.position.x, y - this.g.position.z) > 0.01) { this.trailT += dt; while (this.trailT > 0.03) { this.trailT -= 0.03; trailPuff(x, y, this.trail, t, f.yOff || 0); } }
    if (!f.self) { if (f.rg && f.rg !== this.rgSeen && !this.rag) { const v = f.rv || [0, 0, 0]; this.startRagdoll(v[0], v[1], f.rg, v[2]); } this.rgSeen = f.rg || 0; }
    if (this.rag) { this.tickRagdoll(dt, x, y, f); return; }
    const dx = x - this.g.position.x, dz = y - this.g.position.z, d = Math.hypot(dx, dz), tele = d > 5;
    this.spd += ((tele || dt <= 0 ? 0 : Math.min(16, d / dt)) - this.spd) * Math.min(1, dt * 10);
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
    let dy = this.yaw - this.g.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.g.rotation.y += dy * Math.min(1, dt * 14);
    const run = Math.min(1, this.spd / (G.walkSpeed * G.SPRINT)), moving = this.spd > 0.6 && !air;
    this.walk += this.spd * dt * 1.15;
    const amp = moving ? 0.35 + 0.6 * run : 0, k = Math.min(1, dt * 14);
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
    for (const root of [this.upper, this.lower]) root.traverse((o) => {
      const u = o.userData; if (!u) return;
      if (u.cape) o.rotation.z = 0.08 + Math.min(0.9, this.spd * 0.07) + Math.sin(t * 6) * 0.03 * (moving ? 1 : 0.3);
      else if (u.wing) o.rotation.x = u.wing * (0.45 + Math.sin(t * (air ? 14 : 2.5)) * (air ? 0.35 : 0.08));
      else if (u.flick !== undefined) o.scale.y = 0.8 + Math.sin(t * 24 + u.flick * 2) * 0.25;
      else if (u.spinY) o.rotation.y = t * u.spinY;
      else if (u.rainbow) o.material = glow(`hsl(${(Math.floor(t * 6) % 36) * 10}, 100%, 60%)`, 2.2);   // 36 cached hues
    });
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
    const torso = new THREE.Group(), tl = L(1, 2); mesh(torso, TORSO_GEO, M.mTop, 0).scale.y = Math.max(0.3, tl / 0.6); mesh(torso, HIPS_GEO, M.mLegs, -tl / 2 - 0.02); grp.add(torso);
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
  dispose() { this.endRagdoll(); scene.remove(this.g); for (const grp of [this.upper, this.lower]) for (const o of grp.children) disposeTree(o); }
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
// =====================================================================
// Prison mine (private instance, rendered far from the world)
// =====================================================================
const MINE_ORIGIN = new THREE.Vector3(-4000, 0, -4000);
const mineRoot = new THREE.Group(); mineRoot.position.copy(MINE_ORIGIN); mineRoot.visible = false; scene.add(mineRoot);
const MINE_SZ = (() => { const v = +store.get('ct3_mineSize'); return v >= 4 && v <= G.MINE.maxSize ? v : G.MINE.W; })();   /* last known size: saves a rebuild on login */
let MW = MINE_SZ, MD = MINE_SZ; const MH = G.MINE.H, MINE_CAP = G.MINE.maxSize * G.MINE.maxSize * G.MINE.H;   /* the mine grows with rank: resizeMine() */
const mineIdx = (x, y, z) => (y * MD + z) * MW + x;
// Mine blocks: one shader draws a pixel grain, bevelled edges, and for ore blocks stone with veins of the ore
// (gems glow and pulse). aKind is the block id per instance.
const mineKind = new THREE.InstancedBufferAttribute(new Float32Array(MINE_CAP), 1);
const mineVoxelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.05 });
mineVoxelMat.onBeforeCompile = (sh) => {
  sh.uniforms.uTime = SHADER_TIME;
  sh.vertexShader = 'attribute float aKind;\nvarying float vKind;\nvarying vec3 vLocal;\nvarying vec3 vWorld;\n' + sh.vertexShader
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind; vLocal = position;')
    .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvWorld = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;\n#else\nvWorld = (modelMatrix * vec4(position, 1.)).xyz;\n#endif');
  sh.fragmentShader = 'uniform float uTime;\nvarying float vKind;\nvarying vec3 vLocal;\nvarying vec3 vWorld;\nfloat oreGlow = 0.0;\n' + GLSL_HASH + sh.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 cell = floor(vWorld * 8.0 + 0.001);
      float n = hash13(cell), n2 = hash13(cell + 17.0);
      vec3 base = diffuseColor.rgb, col;
      if (vKind < 1.5) col = base * (0.6 + n * 0.3);                                    // stone: grainy grey
      else if (vKind > 9.5 && vKind < 10.5) col = base * (0.8 + n * 0.3) * (1.0 - 0.35 * step(0.86, hash13(floor(vWorld * 4.0))));   // lucky block
      else if (vKind > 10.5 && vKind < 11.5) { float pb = hash13(floor(vWorld * 6.0)); col = base * (0.5 + pb * 0.6); }                     // gravel: pebbles
      else if (vKind > 13.5 && vKind < 14.5) { col = base * (0.75 + 0.45 * n); oreGlow = 0.9; }                                              // shard crystal
      else if (vKind > 14.5 && vKind < 15.5) { float band = 1.0 - step(0.13, abs(vLocal.y)); col = mix(base * (0.85 + 0.2 * n), vec3(0.94, 0.92, 0.86), band); }   // TNT
      else if (vKind > 15.5 && vKind < 16.5) { float bone = step(0.74, hash13(floor(vWorld * 5.0) + 3.0)); col = mix(base * (0.8 + n * 0.3), vec3(0.93, 0.89, 0.78), bone); }   // fossil
      else if (vKind > 16.5) { float plank = step(0.5, fract(vLocal.y * 2.0 + 0.5)), gb = 1.0 - step(0.06, abs(vLocal.y)); col = mix(base * (0.72 + 0.22 * plank + 0.1 * n), vec3(1.0, 0.78, 0.2), gb); oreGlow = 0.35 * gb; }   // buried treasure
      else {
        float vein = step(0.55, hash13(floor(vWorld * 3.0) + 5.0)) * step(0.4, n2);            // clustered veins of ore in stone
        col = mix(vec3(0.36, 0.37, 0.41) * (0.75 + n * 0.3), base * (0.95 + n * 0.25), vein);
        oreGlow = vein * step(5.5, vKind);
      }
      vec3 a = abs(vLocal) * 2.04;                                                          // bevel: darken the cube's edges
      float m1 = max(a.x, max(a.y, a.z)), m2 = a.x + a.y + a.z - m1 - min(a.x, min(a.y, a.z));
      col *= 1.0 - smoothstep(0.78, 0.98, m2) * 0.38;
      diffuseColor.rgb = col;`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * oreGlow * (0.55 + 0.35 * sin(uTime * 2.2 + vWorld.x * 1.3 + vWorld.y * 0.7));`);
};
mineVoxelMat.customProgramCacheKey = () => 'mineVoxel';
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
function throwBomb(mega) {
  if (!S.inMine || !S.me || !mining.aim) return toast(mining.aim ? 'Aim at a block first.' : 'Aim at a block, then press Q.', 'bad');
  const B = S.me.mine.bombs || {}, kind = mega ? (B.mega > 0 ? 'mega' : null) : B.small > 0 ? 'small' : B.mega > 0 ? 'mega' : null;
  if (!kind) return toast("No bombs! Buy some in the 🛠️ Workshop (mine panel) or find them in Miner's Crates.", 'bad');
  const [x, y, z] = mining.aim; send({ t: 'bomb', kind, x, y, z }); sfx('jump');
}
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
  prop(caveGrp, 'crate', -7, MH + 1.0, cz - 3, { ry: 0.6, h: 0.6 });   /* stacked on the big crate */
  prop(caveGrp, 'lantern', -7.2, MH + 1.6, cz - 3.1, { ry: 0.3 });
  prop(caveGrp, 'hammer', -5.6, MH + 0.95, cz + 0.55, { ry: 1.2, h: 0.85 });
  prop(caveGrp, 'lantern', MW + 5.5, MH + 1.02, cz + 0.4, { h: 0.45 });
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
  const c = camera.position, P = dust.pos; dust.p.visible = qualityLevel > 0;
  for (let i = 0; i < dust.seed.length; i++) { const s = dust.seed[i]; s[3] += dt * 0.35; const x = s[0] + Math.sin(s[3]) * 0.6, y = s[1] + Math.sin(s[3] * 0.7 + i) * 0.4, z = s[2] + Math.cos(s[3] * 0.8) * 0.6;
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
// the pickaxe in your hand (first person): its head takes your pickaxe's colour
scene.add(camera);
const FACE_SHADE = [0.78, 0.62, 1, 0.45, 0.88, 0.7];   // +x -x +y -y +z -z
const shadedMats = (hex) => FACE_SHADE.map((k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), fog: false }));
const fpPick = new THREE.Group(), fpHead = new THREE.Mesh(box(0.4, 0.075, 0.075), shadedMats('#9ca3af'));
{ const handle = new THREE.Mesh(box(0.045, 0.56, 0.045), shadedMats('#8b5a2b')); handle.position.y = -0.06;
  fpHead.position.y = 0.2; const tip1 = new THREE.Mesh(box(0.09, 0.05, 0.05), fpHead.material), tip2 = new THREE.Mesh(box(0.09, 0.05, 0.05), fpHead.material);
  tip1.position.set(0.23, 0.175, 0); tip2.position.set(-0.23, 0.175, 0); tip1.userData.tip = tip2.userData.tip = true;
  fpPick.add(handle, fpHead, tip1, tip2); fpPick.traverse((o) => { o.renderOrder = 10; }); }
fpPick.scale.setScalar(0.75); fpPick.visible = false; camera.add(fpPick);
// First-person hand (bottom right): a sleeve in your colour and a skin-toned hand, flat-shaded like the pickaxe. It bobs
// with your steps, lags a little behind mouse look, rises on a jump, dips on landing and pokes forward when you use
// something (F, or pressing a button). In the mine a fist grips the pickaxe instead.
const fpHand = new THREE.Group(), fpFist = new THREE.Mesh(rbox(0.1, 0.12, 0.1, 0.035, 3), shadedMats('#f1c27d'));
fpFist.position.set(0, -0.27, 0); fpFist.renderOrder = 10; fpPick.add(fpFist);
fpHand.visible = false; fpHand.scale.setScalar(1.22); camera.add(fpHand);
const hand = { ph: 0, swX: 0, swY: 0, lastYaw: 0, lastLook: 0, poke: 9, jump: 0 };
// First-person hand: built from your look (skin, the sleeve of your top, your hand cosmetic) with lit materials, so it
// sits in the scene's light. Two-segment fingers curl a little, the thumb tucks in on the left (it's your right hand).
let handKey = '';
function buildHand(L) {
  const key = lookKey(L); if (key === handKey) return; handKey = key;
  for (const o of [...fpHand.children]) { fpHand.remove(o); disposeTree(o); }
  const eq = L.eq || {}, skin = G.SKIN_TONES[L.sk] || G.SKIN_TONES[1], top = (eq.top && G.COS[eq.top]) || { style: 'tee', col: L.col }, h = eq.hand && G.COS[eq.hand];
  const mSkin = std(skin, { rough: 0.6 }), mHand = handMat(h, skin), sl = SLEEVES[top.style] ?? 1, mSleeve = sl >= 2 ? topMat(top) : mSkin;
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.renderOrder = 10; fpHand.add(m); return m; };
  /* First-person arm after the user's reference (reference/hands.webp): the forearm comes up from the bottom-right corner;
     an open bare hand (skin, or the hand cosmetic you wear), fingers together and gently curved, thumb spread inward; the
     sleeve ends in a ribbed cuff. */
  const mG = mHand;
  add(new THREE.CylinderGeometry(0.034, 0.042, 0.2, 18), mSkin, 0, 0, 0.04, Math.PI / 2);                       // bare wrist, from the heel of the hand to the sleeve
  add(ball(0.036, 14, 10), mSkin, 0, 0, -0.06).scale.set(1.15, 0.8, 1);                                         // rounded wrist joint under the hand
  if (sl >= 2) { add(new THREE.CylinderGeometry(0.05, 0.08, 0.9, 20), mSleeve, 0, 0, 0.58, Math.PI / 2);         // sleeve (long enough to leave the screen)
    for (let i = 0; i < 3; i++) add(new THREE.TorusGeometry(0.05 + i * 0.002, 0.008, 6, 22), mSleeve, 0, 0, 0.135 + i * 0.016); }   // ribbed cuff
  else add(new THREE.CylinderGeometry(0.042, 0.066, 0.9, 18), mSkin, 0, 0, 0.58, Math.PI / 2);                  // bare forearm
  const wr = new THREE.Group(); wr.position.z = -0.03; wr.rotation.x = 0.15; fpHand.add(wr);                    // wrist: the hand tips up a little
  const hg = new THREE.Group(); hg.rotation.z = -0.35; wr.add(hg);                                              // back of the hand toward you, thumb side raised
  const addH = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = hg) => { const m = add(geo, mat, x, y, z, rx, ry, rz); parent.add(m); return m; };
  addH(rbox(0.092, 0.04, 0.1, 0.019, 3), mG, 0, 0, -0.05);                                                      // the hand
  const joint = (parent, x, y, z, curl) => { const j = new THREE.Group(); j.position.set(x, y, z); j.rotation.x = -curl; parent.add(j); return j; };
  const seg = (j, rad, len, mat) => { const m = new THREE.Mesh(capsule(rad, len), mat); m.rotation.x = Math.PI / 2; m.position.z = -len / 2 + rad * 0.6; m.renderOrder = 10; j.add(m); return m; };
  const FINGERS = [[-0.033, 0.05, 0.034, 0.026, 0.0098, 0.12], [-0.011, 0.057, 0.037, 0.028, 0.0104, 0.1], [0.011, 0.055, 0.036, 0.027, 0.0102, 0.12], [0.032, 0.044, 0.029, 0.023, 0.009, 0.17]];   // x, 3 lengths, radius, curl
  FINGERS.forEach(([x, l1, l2, l3, rad, c], i) => {
    const j1 = joint(hg, x, 0, -0.098, c); seg(j1, rad * 1.06, l1, mG);
    const j2 = joint(j1, 0, 0, -l1 + rad * 0.6, c * 1.3); seg(j2, rad, l2, mG);
    const j3 = joint(j2, 0, 0, -l2 + rad * 0.6, c * 1.1); seg(j3, rad * 0.93, l3, mG);
    if (h && h.kind === 'ring' && i === 2) addH(new THREE.TorusGeometry(rad * 1.25, 0.0045, 6, 14), std(h.col, { metal: 0.95, rough: 0.15 }), 0, 0, -l1 * 0.55, 0, 0, 0, j1);
  });
  { const t1 = new THREE.Group(); t1.position.set(-0.04, -0.008, -0.03); t1.rotation.set(-0.15, 0.95, 0, 'YXZ'); hg.add(t1); seg(t1, 0.0155, 0.05, mG);   // thumb: spread out toward the middle
    const t2 = joint(t1, 0, 0, -0.05 + 0.009, 0.25); seg(t2, 0.0138, 0.038, mG); }
  if (h && h.kind === 'watch') { add(box(0.112, 0.112, 0.035), std('#1f2937', { rough: 0.4 }), 0, 0, 0.025); add(box(0.05, 0.01, 0.045), glow(h.col, 2), 0, 0.057, 0.025); }
  if (h && h.kind === 'robot') for (const x of [-0.03, 0, 0.03]) addH(box(0.012, 0.012, 0.012), glow('#22d3ee', 3), x, 0.033, -0.11);
  if (h && (h.kind === 'iron' || h.kind === 'goldg')) add(box(0.114, 0.114, 0.18), mHand, 0, 0, 0.06);   // gauntlet cuff
  fpFist.material = mHand;
}
function handPoke() { hand.poke = 0; }
function updateHand(dt, t) {
  { const L = myLook(); if (L) buildHand(L); }
  const show = !S.inMine && !S.inBsm && !S.inCas && !S.inRanch && firstPerson() && !S.tpd && !S.free && !S.rag && !modalKind; fpHand.visible = show;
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
  const P0 = { x: 0.4, y: -0.26, z: -0.52, rx: 0.62, ry: 0.42, rz: 0.35 }, lift = -(1 - up) * 0.35 + Math.sin(t * 1.7) * 0.004 + air + hand.ly + hand.swY;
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
    let f = 0, r = 0;
    [f, r] = moveFR();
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
function enterMineView(on) {
  if (on && S.map) toggleMap(false);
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
const BSM_ORIGIN = new THREE.Vector3(4000, 0, -4000), BW = G.BSM.W, BD = G.BSM.D;
const bsmRoot = new THREE.Group(); bsmRoot.position.copy(BSM_ORIGIN); bsmRoot.visible = false; scene.add(bsmRoot);
const BSM = { ents: new Map(), bolts: [], boltAt: 0, hp: 100, max: 100, x: BW / 2, y: G.BSM.spawn[1], depth: 1, clear: false, lastShot: 0, recoil: 0, hurt: 0, shake: 0, flash: 0, parts: [], tracers: [], gunId: null, banner: null, killed: new Set(), obs: [], mod: null, lay: 0, ads: 0, rec: 0, swX: 0, swY: 0, sx: 0, sy: 0, swap: 0, decals: [], boom: 0 };
const BSM_THEMES = [
  { name: 'Boiler Rooms', wall: '#57534e', trim: '#b45309', light: '#fcd34d', floor: '#3f3f46' },
  { name: 'Flooded Pipes', wall: '#334155', trim: '#0e7490', light: '#67e8f9', floor: '#1f2937' },
  { name: 'Furnace Halls', wall: '#4c1d1d', trim: '#dc2626', light: '#fb923c', floor: '#292524' },
  { name: 'Rust Vaults', wall: '#44403c', trim: '#a16207', light: '#fde68a', floor: '#3b2f2a' },
  { name: 'Spark Labs', wall: '#1e1b4b', trim: '#7c3aed', light: '#c4b5fd', floor: '#18181b' },
];
const bsmTheme = (d) => BSM_THEMES[Math.floor((d - 1) / 10) % BSM_THEMES.length];
{
  const st = new THREE.Group(), wallM = std('#57534e', { rough: 0.85 }).clone(), trimM = std('#b45309', { metal: 0.6, rough: 0.4 }).clone(), floorM = std('#3f3f46', { rough: 0.95 }).clone(), pipeM = std('#b87333', { metal: 0.8, rough: 0.35 }), darkM = std('#1c1917', { rough: 0.9 });
  const lampM = glow('#fcd34d', 3).clone(), crateM = std('#78350f', { rough: 0.8 }), barrelM = std('#7f1d1d', { metal: 0.4, rough: 0.6 }), H = 4.6;
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; st.add(m); return m; };
  add(box(BW + 1.2, 0.2, BD + 1.2), floorM, BW / 2, -0.1, BD / 2);
  for (let i = 0; i <= BW; i += 3) add(box(0.06, 0.02, BD), darkM, i, 0.01 + 0.02, BD / 2);   /* floor seams sit 2 cm up */
  add(box(BW + 1.2, 0.3, BD + 1.2), darkM, BW / 2, H + 0.15, BD / 2);
  for (const [x, z, w, d] of [[BW / 2, -0.3, BW + 1.2, 0.6], [BW / 2, BD + 0.3, BW + 1.2, 0.6], [-0.3, BD / 2, 0.6, BD], [BW + 0.3, BD / 2, 0.6, BD]]) {
    add(box(w, H, d), wallM, x, H / 2, z); add(box(w + 0.02, 0.35, d + 0.1), trimM, x, 0.18, z);
  }
  // pipes along every wall + some vertical ones
  for (const y of [3.4, 3.8]) {
    for (const z of [0.25, BD - 0.25]) { const p = add(cyl(0.12, 0.12, BW, 10), pipeM, BW / 2, y, z); p.rotation.z = Math.PI / 2; }
    for (const x of [0.25, BW - 0.25]) { const p = add(cyl(0.12, 0.12, BD, 10), pipeM, x, y, BD / 2); p.rotation.x = Math.PI / 2; }
  }
  for (let i = 3; i < BW; i += 6) { add(cyl(0.1, 0.1, H, 8), pipeM, i, H / 2, 0.22); add(cyl(0.1, 0.1, H, 8), pipeM, i, H / 2, BD - 0.22); }
  for (let i = 4; i < BD; i += 8) { add(cyl(0.1, 0.1, H, 8), pipeM, 0.22, H / 2, i); add(cyl(0.1, 0.1, H, 8), pipeM, BW - 0.22, H / 2, i); }
  // ceiling lamps
  for (const [x, z] of [[6, 6], [18, 6], [6, 18], [18, 18], [12, 12]]) { add(box(1.6, 0.12, 0.4), lampM, x, H - 0.08, z); add(box(1.8, 0.08, 0.5), darkM, x, H + 0.0, z); }
  // crates and barrels in the corners (cover-free arena, just dressing)
  for (const [x, z] of [[1.2, 1.2], [BW - 1.2, 1.2], [1.2, BD - 1.2], [BW - 1.2, BD - 1.2]]) { add(box(1.1, 1.1, 1.1), crateM, x, 0.55, z, 0.3); add(box(0.8, 0.8, 0.8), crateM, x + (x < BW / 2 ? 1.1 : -1.1), 0.4, z, -0.4); add(cyl(0.38, 0.38, 1.1, 14), barrelM, x, 0.55, z + (z < BD / 2 ? 1.2 : -1.2)); }
  // the Scrap Crate chest by the arrival spot (open your Scrap Crates here, like the mine's chest)
  { const cx = BW / 2 + 4.5, cz = BD - 0.75, wood = std('#7c2d12', { rough: 0.8 }), band = std('#a1a1aa', { metal: 0.8, rough: 0.35 });
    add(box(1.5, 0.75, 0.85), wood, cx, 0.375, cz); add(box(1.56, 0.32, 0.9), wood, cx, 0.92, cz);
    for (const x of [-0.55, 0.55]) add(box(0.1, 1.1, 0.92), band, cx + x, 0.55, cz);
    add(box(0.22, 0.26, 0.06), glow('#fb923c', 3), cx, 0.72, cz - 0.46); BSM.chest = [cx, cz]; }
  // the hatch frame (the lid and glow ring are separate: they open / light up)
  const [hx, hz] = G.BSM.hatch; add(cyl(1.5, 1.6, 0.1, 32), trimM, hx, 0.05, hz);
  bsmRoot.add(st);
  const r = mergeStatic(st, () => false);
  const lid = new THREE.Group(); lid.position.set(hx - 1.2, 0.12, hz); const lidM = new THREE.Mesh(cyl(1.2, 1.2, 0.08, 28), std('#52525b', { metal: 0.8, rough: 0.35 })); lidM.position.x = 1.2; lid.add(lidM);
  const ringM = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.06, 8, 48), glow('#4ade80', 4).clone()); ringM.rotation.x = Math.PI / 2; ringM.position.set(hx, 0.16, hz); ringM.visible = false;
  // floor number painted on the north wall
  const cv2 = document.createElement('canvas'); cv2.width = 512; cv2.height = 256; const tex = new THREE.CanvasTexture(cv2); tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true })); sign.position.set(hx, 2.6, 0.02 + 0.03);
  const light1 = new THREE.PointLight(0xffd9a0, 20, 20, 1.3); light1.position.set(BW / 2, 3.8, BD / 3); const light2 = light1.clone(); light2.position.set(BW / 2, 3.8, (BD * 2) / 3);
  bsmRoot.add(lid, ringM, sign, light1, light2);
  Object.assign(BSM, { wallM, trimM, floorM, lampM, lid, ring: ringM, signCv: cv2, signTex: tex, lights: [light1, light2] });
  console.log(`basement: ${r.meshes} meshes merged into ${r.merged}`);
}
function bsmApplyTheme(d, boss) {
  const T = bsmTheme(d); BSM.wallM.color.set(T.wall); BSM.trimM.color.set(T.trim); BSM.floorM.color.set(T.floor); BSM.lampM.color.set(T.light); BSM.lampM.emissive.set(T.light);
  for (const l of BSM.lights) l.color.set(T.light);
  const c = BSM.signCv.getContext('2d'); c.clearRect(0, 0, 512, 256); c.font = '900 150px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = 'rgba(0,0,0,.35)'; c.fillText('B' + d, 262, 118); c.fillStyle = G.bsmBossFloor(d) ? '#f87171' : T.light; c.fillText('B' + d, 256, 112);
  c.font = '700 34px system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,.75)'; c.fillText(G.bsmBossFloor(d) ? `⚠ ${G.ENEMIES[boss || G.bsmBoss(d)].name.toUpperCase()} ⚠` : T.name.toUpperCase(), 256, 220); BSM.signTex.needsUpdate = true;
}
// ---- cover blocks for this floor's layout (pillars use the wall material, low cover is crates/barricades)
const bsmCoverRoot = new THREE.Group(); bsmRoot.add(bsmCoverRoot);
const coverM = std('#6b4f2e', { rough: 0.85 }).clone(), stripeM = std('#facc15', { rough: 0.6 });
function bsmBuildCover(lay) {
  for (const o of [...bsmCoverRoot.children]) bsmCoverRoot.remove(o);
  BSM.lay = lay || 0; BSM.obs = G.BSM_LAYOUTS[BSM.lay].obs;
  for (const o of BSM.obs) {
    const w = o[2] - o[0], d = o[3] - o[1], h = o[4], tall = h > 2, cx = (o[0] + o[2]) / 2, cz = (o[1] + o[3]) / 2;
    const m = new THREE.Mesh(box(w, h, d), tall ? BSM.wallM : coverM); m.position.set(cx, h / 2, cz); m.castShadow = m.receiveShadow = true; bsmCoverRoot.add(m);
    const t = new THREE.Mesh(box(w + 0.06, 0.14, d + 0.06), tall ? BSM.trimM : stripeM); t.position.set(cx, tall ? 0.07 : h - 0.05, cz); bsmCoverRoot.add(t);   /* top sits 2 cm above the block */
  }
}
function bsmApplyMod(mod) {
  BSM.mod = mod || null; const dark = mod === 'dark';
  for (const l of BSM.lights) l.intensity = dark ? 3 : 20; BSM.lampM.emissiveIntensity = dark ? 0.3 : 3;
  hemi.intensity = dark ? 0.12 : 0.5; lantern.intensity = dark ? 7 : 3;
}
// ---- enemies: original low-poly scrap creatures
const EM = {};
const emat = (k, c, o) => (EM[k + c] ||= std(c, o));
function makeEnemy(k) {
  const g = new THREE.Group(), E = G.ENEMIES[k], A = { legs: [], spin: null, bob: null };
  const part = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  if (k === 'rat') {
    part(box(0.42, 0.3, 0.78), emat(k, '#8a5a2b', { rough: 0.7, metal: 0.3 }), 0, 0.32, 0); part(box(0.3, 0.26, 0.32), emat(k, '#6b4423', { rough: 0.7 }), 0, 0.38, 0.5);
    for (const x of [-0.08, 0.08]) part(box(0.06, 0.06, 0.03), glow('#ef4444', 5), x, 0.44, 0.67);
    for (const x of [-0.12, 0.12]) part(box(0.1, 0.14, 0.04), emat(k, '#6b4423', { rough: 0.7 }), x, 0.58, 0.44);
    const tail = part(cyl(0.03, 0.015, 0.7, 6), emat(k, '#a1a1aa', { metal: 0.8, rough: 0.3 }), 0, 0.32, -0.7); tail.rotation.x = 1.2;
    for (const [x, z] of [[-0.2, 0.25], [0.2, 0.25], [-0.2, -0.25], [0.2, -0.25]]) A.legs.push(part(box(0.08, 0.2, 0.08), emat(k, '#3f3f46', { metal: 0.6 }), x, 0.1, z));
  } else if (k === 'crawler') {
    part(box(0.95, 0.3, 0.95), emat(k, '#475569', { metal: 0.7, rough: 0.35 }), 0, 0.5, 0); part(box(0.6, 0.18, 0.6), emat(k, '#334155', { metal: 0.7 }), 0, 0.72, 0);
    part(new THREE.SphereGeometry(0.16, 14, 10), glow('#22d3ee', 5), 0, 0.55, 0.5);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.5, L = new THREE.Group(); L.position.set(Math.cos(a) * 0.45, 0.5, Math.sin(a) * 0.45); L.rotation.y = -a; const seg = new THREE.Mesh(box(0.6, 0.07, 0.07), emat(k, '#94a3b8', { metal: 0.8 })); seg.position.x = 0.3; seg.rotation.z = -0.7; seg.castShadow = true; L.add(seg); g.add(L); A.legs.push(L); }
  } else if (k === 'wisp') {
    const core = part(new THREE.IcosahedronGeometry(0.34, 0), glow('#22d3ee', 6), 0, 1.4, 0); const inner = part(new THREE.SphereGeometry(0.15, 10, 8), glow('#ffffff', 6), 0, 1.4, 0);
    const ring = part(new THREE.TorusGeometry(0.55, 0.03, 6, 32), glow('#67e8f9', 4), 0, 1.4, 0); A.spin = ring; A.bob = [core, inner, ring];
  } else if (k === 'spitter') {
    const skin = emat(k, '#4d7c0f', { rough: 0.55, metal: 0.2 }), dark = emat(k, '#1a2e05', { rough: 0.8 });
    const body = part(new THREE.SphereGeometry(0.55, 16, 12), skin, 0, 0.62, 0); body.scale.set(1, 0.8, 1.1);
    const tank = part(cyl(0.26, 0.26, 0.6, 12), glow('#84cc16', 2.5), 0, 0.95, -0.35); tank.rotation.x = 0.5;
    const noz = part(cyl(0.09, 0.14, 0.45, 10), dark, 0, 0.7, 0.55); noz.rotation.x = Math.PI / 2;
    part(new THREE.SphereGeometry(0.07, 8, 6), glow('#d9f99d', 6), 0, 0.7, 0.8);
    for (const x of [-0.2, 0.2]) part(box(0.09, 0.07, 0.03), glow('#facc15', 6), x, 0.9, 0.5);
    for (const [x, z] of [[-0.35, 0.2], [0.35, 0.2], [-0.35, -0.25], [0.35, -0.25]]) A.legs.push(part(box(0.14, 0.3, 0.14), dark, x, 0.15, z));
  } else if (k === 'drone') {
    const shell = emat(k, '#a16207', { metal: 0.8, rough: 0.3 }), dark = emat(k, '#27272a', { metal: 0.6 });
    const hull = part(cyl(0.32, 0.4, 0.18, 16), shell, 0, 1.9, 0), dome = part(new THREE.SphereGeometry(0.22, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, 1.99, 0);
    const eye = part(new THREE.SphereGeometry(0.1, 10, 8), glow('#fde047', 7), 0, 1.86, 0.33);
    A.rotors = []; A.bob = [hull, dome, eye];
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4, arm = part(box(0.5, 0.04, 0.06), dark, Math.cos(a) * 0.45, 1.93, Math.sin(a) * 0.45); arm.rotation.y = -a; A.bob.push(arm);
      const rot = part(box(0.42, 0.015, 0.06), emat(k, '#d4d4d8', { metal: 0.5 }), Math.cos(a) * 0.68, 2.0, Math.sin(a) * 0.68); A.rotors.push(rot); A.bob.push(rot); }
  } else if (k === 'bomber') {
    const shell = emat(k, '#991b1b', { metal: 0.5, rough: 0.4 }), dark = emat(k, '#18181b', { metal: 0.6 });
    part(new THREE.SphereGeometry(0.42, 16, 12), shell, 0, 0.55, 0); part(new THREE.TorusGeometry(0.43, 0.04, 6, 24), dark, 0, 0.55, 0).rotation.x = Math.PI / 2;
    for (const x of [-0.13, 0.13]) part(box(0.1, 0.06, 0.03), glow('#fef08a', 6), x, 0.64, 0.4);
    part(cyl(0.025, 0.025, 0.3, 6), dark, 0, 1.08, 0); const fz = part(new THREE.SphereGeometry(0.07, 8, 6), glow('#ef4444', 4).clone(), 0, 1.25, 0); A.fuse = fz;
    for (const x of [-0.38, 0.38]) { const wh = part(cyl(0.16, 0.16, 0.08, 12), dark, x, 0.16, 0); wh.rotation.z = Math.PI / 2; A.legs.push(wh); }
  } else if (k === 'knight') {
    const plate = emat(k, '#64748b', { metal: 0.85, rough: 0.3 }), dark = emat(k, '#1e293b', { metal: 0.6 });
    part(box(0.7, 0.8, 0.45), plate, 0, 1.25, 0); part(box(0.5, 0.42, 0.45), plate, 0, 1.86, 0); part(box(0.42, 0.06, 0.04), glow('#38bdf8', 6), 0, 1.9, 0.24);
    for (const x of [-0.2, 0.2]) A.legs.push(part(box(0.22, 0.8, 0.26), dark, x, 0.42, 0));
    const sh = part(box(1.0, 1.5, 0.1), emat(k, '#94a3b8', { metal: 0.9, rough: 0.25 }), 0, 1.15, 0.55); A.shield = sh;
    A.shieldBits = [sh, part(box(0.12, 1.2, 0.02), glow('#38bdf8', 3), 0, 1.15, 0.61), part(box(0.8, 0.12, 0.02), glow('#38bdf8', 3), 0, 1.35, 0.61)];
  } else if (k === 'queen') {
    const gold = emat(k, '#ca8a04', { metal: 0.85, rough: 0.3 }), dark = emat(k, '#292524', { metal: 0.6 });
    const b = part(new THREE.SphereGeometry(1.0, 20, 14), gold, 0, 1.5, 0); b.scale.set(1, 1.15, 1.25);
    part(new THREE.SphereGeometry(0.55, 16, 12), dark, 0, 2.55, 0.35);
    for (const x of [-0.22, 0.22]) part(new THREE.SphereGeometry(0.12, 10, 8), glow('#fde047', 7), x, 2.62, 0.82);
    for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.32, cn = part(new THREE.ConeGeometry(0.1, 0.45, 8), glow('#facc15', 3), Math.sin(a) * 0.42, 3.1, 0.3 + Math.cos(a) * 0.1); cn.rotation.z = -a * 0.6; }
    A.wings = [];
    for (const x of [-1, 1]) { const w = new THREE.Group(); w.position.set(x * 0.7, 2.1, -0.4); const pl = new THREE.Mesh(box(1.6, 0.04, 0.9), glow('#fef3c7', 1.2)); pl.position.x = x * 0.8; w.add(pl); g.add(w); A.wings.push(w); }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, L = part(box(0.14, 0.9, 0.14), dark, Math.cos(a) * 0.75, 0.45, Math.sin(a) * 0.75); A.legs.push(L); }
    A.bob = [b];
  } else {
    const big = k === 'warden' ? 1.6 : 1, body = emat(k, k === 'warden' ? '#7f1d1d' : '#c2410c', { metal: 0.6, rough: 0.45 }), dark = emat(k, '#27272a', { metal: 0.6 });
    const b = part(cyl(0.62 * big, 0.7 * big, 1.5 * big, 18), body, 0, 0.95 * big, 0);
    part(new THREE.SphereGeometry(0.62 * big, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), body, 0, 1.7 * big, 0);
    part(box(0.6 * big, 0.38 * big, 0.06), glow(k === 'warden' ? '#ef4444' : '#f97316', 5), 0, 1.0 * big, 0.66 * big);
    part(box(0.7 * big, 0.06, 0.04), dark, 0, 1.12 * big, 0.68 * big + 0.03);
    for (const x of [-0.18, 0.18]) part(box(0.1 * big, 0.08 * big, 0.04), glow(k === 'warden' ? '#fde047' : '#fde68a', 6), x * big, 1.62 * big, 0.55 * big);
    for (const x of [-0.85, 0.85]) { const arm = part(box(0.3 * big, 0.9 * big, 0.3 * big), dark, x * big, 1.0 * big, 0.1); A.legs.push(arm); }
    part(cyl(0.12 * big, 0.12 * big, 0.6 * big, 10), dark, 0.25 * big, 2.2 * big, -0.2 * big);
    if (k === 'warden') for (const x of [-0.45, 0.45]) { const h = part(new THREE.ConeGeometry(0.16, 0.7, 10), emat(k, '#e7e5e4', { rough: 0.5 }), x * big, 2.15 * big, 0.1); h.rotation.z = -x * 0.8; }
    A.bob = [b];
  }
  // health bar (faces the camera)
  const hb = new THREE.Group(), top = { warden: 4.4, queen: 3.6, brute: 2.8, knight: 2.5, drone: 2.5, wisp: 2.0, spitter: 1.5, bomber: 1.5, crawler: 1.15 }[k] || 0.95, w = { rat: 0.5, crawler: 0.7, wisp: 0.6, brute: 1.1, warden: 2.2, queen: 2.2, spitter: 0.8, drone: 0.6, bomber: 0.6, knight: 1.0 }[k] || 0.7;
  if (A.bob) for (const o of A.bob) o.userData.y0 = o.position.y; A.hover = k === 'wisp' || k === 'drone';
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.04, 0.08), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.75, depthWrite: false }));
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.05), new THREE.MeshBasicMaterial({ color: E.boss ? 0xf43f5e : 0xef4444, depthWrite: false })); fill.position.z = 0.01;
  hb.add(back, fill); hb.position.y = top; g.add(hb);
  return { g, A, hb, fill, w, k, x: 0, y: 0, tx: 0, ty: 0, hp: 1, max: 1, pop: 0, base: 1 };
}
// a golden elite: bigger, gold halo under it, gold health bar
function makeElite(v) {
  v.base = 1.35; v.el = true; v.fill.material.color.set('#facc15');
  const halo = new THREE.Mesh(new THREE.TorusGeometry(G.ENEMIES[v.k].r + 0.25, 0.05, 6, 36), glow('#facc15', 5)); halo.rotation.x = Math.PI / 2; halo.position.y = 0.06; v.g.add(halo); v.A.halo = halo;
}
// particles + bolts + tracers
const bPartMesh = new THREE.InstancedMesh(box(0.06, 0.06, 0.06), std('#ffffff', { rough: 0.6 }), 400); bPartMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bPartMesh.setColorAt(0, new THREE.Color()); bPartMesh.count = 0; bPartMesh.frustumCulled = false; bsmRoot.add(bPartMesh);
const boltMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), 80); boltMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); boltMesh.setColorAt(0, new THREE.Color()); boltMesh.count = 0;
const BOLT_COLS = ['#7dd3fc', '#a3e635', '#fde047'].map((x) => new THREE.Color(x).multiplyScalar(1.6));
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
// first-person guns
const fpGun = new THREE.Group(); fpGun.visible = false; fpGun.scale.setScalar(0.42); camera.add(fpGun);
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
function buildGun(id) {
  for (const c of [...fpGun.children]) { fpGun.remove(c); if (c !== muzzle) disposeTree(c); }
  const Gn = G.GUNS[id], metal = gunMat('#2a2e35'), dark = gunMat('#16181d', { metal: 0.7, rough: 0.45 }), mid = gunMat('#5b6472', { metal: 0.8, rough: 0.28 }), acc = gunMat(Gn.color, { metal: 0.55, rough: 0.3, cc: 0.8 }),
    grip = gunMat('#1c1917', { metal: 0.1, rough: 0.85, cc: 0 }), wood = gunMat('#8a5326', { metal: 0.05, rough: 0.55, cc: 0.6 }), brass = gunMat('#c9a03c', { metal: 0.95, rough: 0.2 });
  const gl = glow(Gn.color, 3).clone(); fpGun.userData.glow = gl; fpGun.userData.spin = null; fpGun.userData.drum = null; fpGun.userData.core = null;
  const m = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, par = fpGun) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); par.add(o); return o; };
  const rb = (w, h, d, mat, x, y, z, rx, ry, rz, par, r) => m(rboxGeo(w, h, d, r), mat, x, y, z, rx, ry, rz, par);
  const tube = (r, l, mat, x, y, z, par, seg = 24) => m(new THREE.CylinderGeometry(r, r, l, seg), mat, x, y, z - l / 2, Math.PI / 2, 0, 0, par);   /* from z back to z - l */
  const ring = (r, t, mat, x, y, z, par) => m(new THREE.TorusGeometry(r, t, 10, 28), mat, x, y, z, 0, 0, 0, par);
  const slide = new THREE.Group(); fpGun.add(slide); let len = 0.4, my = 0.03;
  if (id === 'pistol') {   /* Iron Hand Revolver: long barrel with a full underlug, a six-shot cylinder that turns every shot, wooden grip */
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
  // the models reach behind their grip (stocks, hammers): shift everything so the rear sits at the pivot, like a held gun
  { const par = fpGun.parent, p0 = fpGun.position.clone(), r0 = fpGun.rotation.clone(), s0 = fpGun.scale.clone(); if (par) par.remove(fpGun);
    fpGun.position.set(0, 0, 0); fpGun.rotation.set(0, 0, 0); fpGun.scale.setScalar(1); fpGun.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(fpGun), shift = -Math.max(0, bb.max.z); fpGun.userData.top = bb.max.y;
    fpGun.position.copy(p0); fpGun.rotation.copy(r0); fpGun.scale.copy(s0); if (par) par.add(fpGun);
    for (const o of fpGun.children) o.position.z += shift; fpGun.userData.shift = shift; len -= shift; }
  muzzle.position.set(0, my, -len - 0.02); fpGun.add(muzzle); fpGun.userData.len = len; fpGun.userData.slide = slide; fpGun.userData.slideZ = 0;
  flareMat.color.set(id === 'plasma' ? '#a5f3fc' : id === 'smg' ? '#bae6fd' : id === 'rifle' ? '#fed7aa' : '#ffffff'); muzzleLight.color.set(id === 'plasma' ? '#22d3ee' : id === 'rifle' ? '#fb923c' : '#ffc870');
  fpGun.traverse((o) => { if (o.isMesh) { o.castShadow = false; if (o.renderOrder < 6) o.renderOrder = 5; } });
  BSM.gunId = id; BSM.swap = 1;
}
function enterBsmView(on) {
  if (on && S.map) toggleMap(false);
  S.inBsm = on; bsmRoot.visible = on; if (on) { worldRoot.visible = false; mineRoot.visible = false; } else if (!S.inMine) worldRoot.visible = true;
  for (const v of playerViews.values()) v.g.visible = !on;
  scene.fog = on ? FOG_MINE : S.inMine ? FOG_MINE : FOG_WORLD; sky.visible = !on && !S.inMine; hemi.intensity = on ? 0.5 : S.inMine ? 0.55 : 0.8; sun.intensity = on ? 0.25 : S.inMine ? 0.6 : 2.3;
  $('bsmPanel').classList.toggle('hidden', !on); $('bsmBar').classList.toggle('hidden', !on); $('lb').classList.toggle('hidden', on || S.inMine); $('minimapWrap').classList.toggle('hidden', on || S.inMine);
  fpGun.visible = on; if (on) { fpHand.visible = false; fpPick.visible = false; } lantern.intensity = on ? 3 : S.inMine ? 9 : 0; lantern.visible = on || S.inMine; document.body.classList.toggle('bsm', on); if (!on) { BSM.ads = 0; S.mouse.ads = false; } setAutoFire(false);
  if (!on) { for (const v of BSM.ents.values()) { bsmRoot.remove(v.g); disposeTree(v.g); } BSM.ents.clear(); BSM.bolts = []; S.bsmHint = null; }
}
function bsmBanner(text, sub, color = '#fde68a') { const b = $('bsmBanner'); b.innerHTML = ''; b.append(el('div', { class: 'bb1', style: `color:${color}` }, text), sub ? el('div', { class: 'bb2' }, sub) : ''); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
function bsmMsg(m) {
  const now = performance.now();
  if (m.t === 'bsmFloor') { BSM.depth = m.d; BSM.clear = false; BSM.x = m.x; BSM.y = m.y; BSM.z = 0; BSM.vz = 0; BSM.air = false; BSM.slide = null; S.cam.yaw = 0; S.cam.look = 0; BSM.rec = 0; bsmApplyTheme(m.d, m.boss); bsmBuildCover(m.lay); bsmApplyMod(m.mod); BSM.ring.visible = false; BSM.lid.rotation.z = 0; BSM.bolts = []; for (const d of BSM.decals) d.visible = false;
    for (const v of BSM.ents.values()) { bsmRoot.remove(v.g); disposeTree(v.g); } BSM.ents.clear();
    if (m.boss) { const E = G.ENEMIES[m.boss]; bsmBanner(`B${m.d} · BOSS FLOOR`, m.boss === 'queen' ? `${E.icon} The ${E.name} is down here. She calls in drones and fires rings of bolts.` : `${E.icon} The ${E.name} is down here. Dodge-roll (R) through its fire.`, '#f87171'); sfx('boss'); }
    else { const MD = m.mod && G.BSM_MODS[m.mod]; bsmBanner(`B${m.d}`, `${bsmTheme(m.d).name} · ${G.BSM_LAYOUTS[BSM.lay].name}${MD ? ` · ${MD.icon} ${MD.name}: ${MD.desc}` : ''} · step forward or fire to start`, MD ? '#fbbf24' : '#fde68a'); sfx('elevator'); } }
  else if (m.t === 'bt') {
    const seen = new Set();
    for (const [id, ki, x, y, hp, max, fa, fl] of m.e) { seen.add(id); let v = BSM.ents.get(id); const k = Object.keys(G.ENEMIES)[ki];
      if (!v) { v = makeEnemy(k); if (fl & 1) makeElite(v); v.x = v.tx = x; v.y = v.ty = y; v.g.position.set(x, 0, y); if (fa !== undefined) v.g.rotation.y = fa; bsmRoot.add(v.g); BSM.ents.set(id, v); bsmBurst(x, 0.4, y, '#a8a29e', 10, 2); }
      v.tx = x; v.ty = y; if (hp < v.hp) v.pop = 1; v.hp = hp; v.max = max; v.fa = fa; v.fuse = !!(fl & 2);
      if ((fl & 4) && v.A.shieldBits && !v.shieldGone) { v.shieldGone = true; for (const m of v.A.shieldBits) m.visible = false; bsmBurst(x, 1.2, y, '#94a3b8', 26, 4); sfx('clank'); } }   /* Plate Knight's shield broke */
    for (const [id, v] of BSM.ents) if (!seen.has(id)) { const E = G.ENEMIES[v.k]; bsmBurst(v.x, 0.6, v.y, E.color, E.boss ? 60 : 18, E.boss ? 6 : 3.5); bsmRoot.remove(v.g); disposeTree(v.g); BSM.ents.delete(id); }
    BSM.bolts = m.b; BSM.boltAt = now; BSM.hp = m.hp; BSM.max = m.mx;
    for (const o of BSM.bolts) { let ts = 9; for (const ob of BSM.obs || []) if (ob[4] > 1.1) { const h = G.bsmRayBox(o[0], o[1], o[2] || 0, o[3] || 0, ob); if (h && h[0] < ts) ts = h[0]; } o[5] = ts; }   /* when the bolt reaches cover: stop drawing it there */
    if (S.me && S.me.bsm) { const was = S.me.bsm.scrap; S.me.bsm.scrap = m.sc; S.me.bsm.xp = m.xp; if (modalKind === 'armory' && was !== m.sc && now - (BSM.armAt || 0) > 400) { BSM.armAt = now; liveRefresh(); } }
  }
  else if (m.t === 'bsmShot') {
    let kill = false, crt = false, blk = false;
    for (const [id, dmg, crit, dead, blocked] of m.h) { const v = BSM.ents.get(id); if (!v) continue; const top = v.hb.position.y * v.base;
      addFloat(BSM_ORIGIN.x + v.x + (Math.random() - 0.5) * 0.6, top + 0.3 + Math.random() * 0.4, BSM_ORIGIN.z + v.y, blocked ? `🛡 ${fmt(dmg)}` : (crit ? 'CRIT ' : '') + fmt(dmg), blocked ? '#94a3b8' : crit ? '#fde047' : '#fca5a5');
      if (crit) crt = true; if (blocked) { blk = true; bsmBurst(v.x, 1.2, v.y, '#e2e8f0', 6, 3); }
      if (dead) { kill = true; bsmBurst(v.x, 0.6, v.y, G.ENEMIES[v.k].color, v.el ? 40 : 20, 4); } }
    sfx(blk && !kill ? 'clank' : 'hitmark', { crit: crt }); if (kill) { sfx('kill'); sfx('break'); }
    { const ch = $('crosshair'); ch.classList.remove('hitm', 'killm'); void ch.offsetWidth; ch.classList.add(kill ? 'killm' : 'hitm'); }
    if (m.sc > 0) addFloat(camera.position.x, camera.position.y - 0.4, camera.position.z - 1.2, `+🔩 ${fmt(m.sc)}`, '#fbbf24');
  }
  else if (m.t === 'bsmOuch') { BSM.hurt = 1; BSM.shake = Math.min(1, BSM.shake + 0.5); sfx('land'); }
  else if (m.t === 'bsmDodge') { addFloat(camera.position.x, camera.position.y, camera.position.z - 1.5, '✨ DODGED', '#a5f3fc'); }
  else if (m.t === 'bsmClear') { BSM.clear = true; BSM.ring.visible = true; bsmBanner('FLOOR CLEAR', 'Walk onto the green hatch and press F to go deeper', '#4ade80'); sfx('win'); }
  else if (m.t === 'bsmDown') { bsmBanner('KNOCKED OUT', `You fell on B${m.depth}. Back to checkpoint B${G.bsmCheckpoint(m.depth)}.`, '#f87171'); sfx('stomp'); }
  else if (m.t === 'bsmPos') { BSM.x = m.x; BSM.y = m.y; }
  else if (m.t === 'bsmBoom') {
    if (m.n && BSM.nades) { const i = BSM.nades.findIndex((q) => q.id === m.n); if (i >= 0) { bsmRoot.remove(BSM.nades[i].g); BSM.nades.splice(i, 1); } bsmBurst(m.x, m.z || 0.6, m.y, '#fde68a', 30, 9); }
    bsmBurst(m.x, 0.6, m.y, '#f97316', 50, 7); bsmBurst(m.x, 0.4, m.y, '#3f3f46', 25, 4); boomLight.position.set(m.x, 1.2, m.y); BSM.boom = 1; sfx('stomp');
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
    if (!n.stop) { n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt; n.vz -= N.grav * dt; if (n.z <= N.r || G.bsmInObs(n.x, n.y, BSM.obs, n.z) || n.x < 0.2 || n.y < 0.2 || n.x > G.BSM.W - 0.2 || n.y > G.BSM.D - 0.2) n.stop = true; }
    n.spin += dt * 14; n.g.position.set(n.x, Math.max(N.r, n.z), n.y); n.g.rotation.set(n.spin, n.spin * 0.6, 0);
    if (!n.stop && Math.random() < 0.8) BSM.parts.push({ x: n.x, y: n.z, z: n.y, vx: (Math.random() - 0.5) * 0.4, vy: 0.3, vz: (Math.random() - 0.5) * 0.4, t: 0, c: new THREE.Color(Math.random() < 0.5 ? '#fb923c' : '#52525b') });
    if (n.ttl <= 0) { bsmRoot.remove(n.g); BSM.nades.splice(i, 1); } }
}
function bsmFire(now) {
  const b = S.me && S.me.bsm; if (!b) return; const Gn = G.GUNS[b.gun]; if (!Gn) return;
  let spin = 0; if (Gn.rateMax) { const gap = (now - BSM.lastShot) / 1000; spin = BSM.spinGun === b.gun ? Math.max(0, (BSM.spin || 0) - Math.max(0, gap - 0.35) * 1.4) : 0; }
  if (now - BSM.lastShot < 1000 / G.gunRate(b.gun, b.guns[b.gun], spin)) return;
  if (Gn.rateMax) { BSM.spin = Math.min(1, spin + G.gunSpinUp(b.gun, b.guns[b.gun]) * Math.min(0.35, (now - BSM.lastShot) / 1000)); BSM.spinGun = b.gun; }
  BSM.lastShot = now; BSM.recoil = GUN_PUNCH[b.gun] || 1; BSM.flash = 1; sfx('gun', { kind: b.gun, spin: BSM.spin || 0 }); if (fpGun.userData.drum) fpGun.userData.drumT = (fpGun.userData.drumT || 0) + Math.PI / 3;
  const yaw = S.cam.yaw, pitch = S.cam.look, dirs = [], spread = G.gunSpread(b.gun, b.guns[b.gun]) * (1 - 0.6 * BSM.ads);
  for (let k = 0; k < Gn.pellets; k++) dirs.push(k === 0 && Gn.pellets === 1 ? [yaw, pitch] : [yaw + (Math.random() - 0.5) * 2 * spread, pitch + (Math.random() - 0.5) * 2 * spread]);
  // recoil: the view really kicks up (and a little sideways), then settles back by itself
  { const kick = (GUN_KICK[b.gun] || 0.02) * (1 - 0.45 * BSM.ads); S.cam.look = Math.min(1.45, S.cam.look + kick); S.cam.yaw += (Math.random() - 0.5) * kick * (b.gun === 'smg' ? 0.25 : 0.6); BSM.rec += kick; }
  muzzle.userData.front.rotation.z = Math.random() * 6.28; muzzle.userData.front.scale.setScalar(Gn.pellets > 1 ? 1.4 : b.gun === 'smg' ? 0.75 : 1);
  if (b.gun !== 'plasma') { const ex = new THREE.Vector3(0.05, 0.06, -0.12); fpGun.localToWorld(ex); ex.sub(BSM_ORIGIN); const cy = Math.cos(S.cam.yaw), sy = Math.sin(S.cam.yaw);
    BSM.parts.push({ x: ex.x, y: ex.y, z: ex.z, vx: cy * (1.6 + Math.random()) - sy * 0.3, vy: 2 + Math.random(), vz: -sy * (1.6 + Math.random()) - cy * 0.3, t: 0, c: new THREE.Color(b.gun === 'shotgun' ? '#dc2626' : '#d4a537') }); }
  const nid = Gn.nade ? (BSM.nadeId = ((BSM.nadeId || 0) + 1) % 1e6) + 1 : undefined;
  send({ t: 'shoot', yaw: +yaw.toFixed(4), pitch: +pitch.toFixed(4), x: +BSM.x.toFixed(3), y: +BSM.y.toFixed(3), d: dirs.map(([a, p]) => [+a.toFixed(4), +p.toFixed(4)]), nid });
  if (Gn.nade) { bsmLaunchNade(nid, yaw, pitch, Gn); return; }   /* the Boom Tube fires a grenade, not a ray */
  // tracers from the muzzle to exactly where each pellet lands (the same ray test the server uses, on what you see)
  const mw = new THREE.Vector3(); muzzle.getWorldPosition(mw); const p0 = mw.sub(BSM_ORIGIN), seen = [...BSM.ents.values()].map((v) => ({ x: v.x, y: v.y, k: v.k, v }));
  let hitAny = false;
  for (const [a, pt] of dirs) {
    const eye = G.BSM_EYE + (BSM.z || 0) - (BSM.crouch || 0), ray = G.bsmRay(BSM.x, BSM.y, a, pt, seen, Gn.range, eye, Gn.rail ? null : BSM.obs), first = ray.hits[0], t = Gn.rail ? ray.end : first ? first[0] : ray.end;
    const p1 = new THREE.Vector3(BSM.x + ray.dx * t, eye + ray.tp * t, BSM.y + ray.dy * t);
    if (Gn.rail) {   /* Rail Rifle: one beam through walls and everything in line, sparks along it, a jolt */
      for (const [ht, he] of ray.hits) { hitAny = true; he.v.pop = 1; bsmBurst(BSM.x + ray.dx * ht, eye + ray.tp * ht, BSM.y + ray.dy * ht, G.ENEMIES[he.k].color, 9, 3.2); }
      for (let q = 1; q <= 14; q++) { const qt = (t * q) / 15; bsmBurst(BSM.x + ray.dx * qt, eye + ray.tp * qt, BSM.y + ray.dy * qt, q % 2 ? '#c4b5fd' : '#ffffff', 2, 1.2); }
      BSM.shake = Math.max(BSM.shake || 0, 0.55);
    } else if (first) { hitAny = true; first[1].v.pop = 1; bsmBurst(p1.x, p1.y, p1.z, G.ENEMIES[first[1].k].color, 5, 2.5);
      if (Gn.chain) {   /* 🌩️ Storm Coil: zig-zag arcs to each enemy the bolt jumps to */
        const done = new Set([first[1]]); let from = first[1], fp = p1.clone();
        for (let j = 0; j < G.gunChain(b.gun, b.guns[b.gun]); j++) {
          let nx = null, nd = Gn.chain.r; for (const o of seen) { if (done.has(o)) continue; const dd = Math.hypot(o.x - from.x, o.y - from.y); if (dd < nd) { nd = dd; nx = o; } }
          if (!nx) break; done.add(nx); nx.v.pop = 1; const E2 = G.ENEMIES[nx.k], tp = new THREE.Vector3(nx.x, (E2.h[0] + E2.h[1]) / 2, nx.y);
          let a0 = fp; for (let q = 1; q <= 3; q++) { const a1 = q === 3 ? tp : fp.clone().lerp(tp, q / 3).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5)); bsmArc(a0, a1, Gn.color); a0 = a1; }
          bsmBurst(tp.x, tp.y, tp.z, '#a5f3fc', 6, 2.6); from = nx; fp = tp;
        }
      } } else { bsmBurst(p1.x, Math.max(0.05, p1.y), p1.z, '#fde68a', 5, 2.2); if (t < Gn.range - 0.01) bsmMark(p1.x, p1.y, p1.z, ray.n); }
    const tr = BSM.tracers.find((x) => !x.visible); if (!tr) continue;
    const mid = p0.clone().add(p1).multiplyScalar(0.5), len = p0.distanceTo(p1);
    tr.position.copy(mid); tr.lookAt(p1.clone().add(BSM_ORIGIN)); tr.scale.set(Gn.rail ? 0.065 : 0.022, Gn.rail ? 0.065 : 0.022, len); tr.material.color.set(Gn.color); tr.material.opacity = 0.95; tr.visible = true; tr.userData.t = Gn.rail ? 0.32 : 0.07;
    if (Gn.rail) { const core = BSM.tracers.find((x) => !x.visible); if (core) { core.position.copy(mid); core.lookAt(p1.clone().add(BSM_ORIGIN)); core.scale.set(0.025, 0.025, len); core.material.color.set('#ffffff'); core.material.opacity = 1; core.visible = true; core.userData.t = 0.22; } }
  }
  if (hitAny) { const ch = $('crosshair'); ch.classList.remove('hitm'); void ch.offsetWidth; ch.classList.add('hitm'); }
}
/* one short bright line between two points (Basement space), from the tracer pool */
function bsmArc(a, c, color) {
  const tr = BSM.tracers.find((x) => !x.visible); if (!tr) return; const len = a.distanceTo(c); if (len < 0.01) return;
  tr.position.copy(a).add(c).multiplyScalar(0.5); tr.lookAt(c.clone().add(BSM_ORIGIN)); tr.scale.set(0.03, 0.03, len); tr.material.color.set(color); tr.material.opacity = 1; tr.visible = true; tr.userData.t = 0.12;
}
const GUN_KICK = { pistol: 0.06, smg: 0.004, shotgun: 0.065, rifle: 0.075, plasma: 0.014 };   /* camera climb per shot */
const GUN_PUNCH = { pistol: 1.4, smg: 0.25, shotgun: 1.3, rifle: 1.7, plasma: 0.7 };   /* per-shot visual jolt (gun, camera, crosshair); fast guns jolt less so they stay readable */
// Auto-fire: shoot / mine without holding the button (T, or a click in Trackpad mode). Stops when you leave, open a menu or unlock the mouse.
function setAutoFire(on) { S.tpHold = !!on; const ch = $('crosshair'); if (ch) ch.classList.toggle('auto', S.tpHold); }
const holdFire = () => (S.mouse.down === 0 || S.tpHold) && !modalKind;
// Movement tech: jump + double jump (Space), slide (C while moving), slide-jump keeps the slide's speed, momentum in the air
function bsmJump() {
  if (modalKind || document.activeElement === chatInput) return;
  if (!BSM.air) { BSM.vz = G.BSM.jumpV; BSM.air = true; BSM.jumps = 1; if (BSM.slide) { BSM.slide = null; BSM.hop = true; } sfx('jump'); }
  else if (BSM.jumps < G.bsmJumps(S.me && S.me.bsm)) { BSM.vz = G.BSM.jumpV * 0.85; BSM.jumps++; const V = S.vel || { x: 0, y: 0 }; BSM.spin = 1; sfx('jump'); }
}
function bsmSlide() {
  const now = performance.now(), V = S.vel || { x: 0, y: 0 }, sp = Math.hypot(V.x, V.y);
  if (BSM.air || modalKind || sp < 2 || now - (BSM.slideAt || 0) < G.BSM.slideCd) return;
  const k = (G.bsmSpeed(S.me && S.me.bsm) * G.BSM.slideMult) / sp; BSM.slideAt = now; BSM.slide = { until: now + G.BSM.slideMs, vx: V.x * k, vy: V.y * k }; sfx('land');
}
// the top of the low cover you're standing on (or the floor)
function bsmGround(x, y, z) { let h = 0; for (const o of BSM.obs) if (z >= o[4] - 0.08 && o[4] > h && x > o[0] - 0.15 && x < o[2] + 0.15 && y > o[1] - 0.15 && y < o[3] + 0.15) h = o[4]; return h; }
function updateBsm(dt, now, t) {
  const me = S.me, b = me && me.bsm; if (!b) return;   /* no camKeys here: Q / E switch guns in the Basement */
  if (BSM.gunId !== b.gun) buildGun(b.gun);
  // movement (flat floor, same feel as the world: dodge roll on R)
  const V = S.vel || (S.vel = { x: 0, y: 0 }); let tvx = 0, tvy = 0;
  if (!modalKind && document.activeElement !== chatInput) {
    let f = 0, r = 0; [f, r] = moveFR();
    if (f || r) { const yaw = S.cam.yaw; let vx = -Math.sin(yaw) * f + Math.cos(yaw) * r, vz = -Math.cos(yaw) * f - Math.sin(yaw) * r; const l = Math.hypot(vx, vz); const sp = G.bsmSpeed(b) * (S.keys.shift && !BSM.ads ? 1.3 : 1) * (1 - 0.3 * BSM.ads) * moveK(); tvx = (vx / l) * sp; tvy = (vz / l) * sp; }
  }
  if (BSM.slide && now >= BSM.slide.until) BSM.slide = null;
  if (BSM.slide) { const f = (BSM.slide.until - now) / G.BSM.slideMs; V.x = BSM.slide.vx * (0.55 + 0.45 * f); V.y = BSM.slide.vy * (0.55 + 0.45 * f); }
  else { const acc = Math.min(1, dt * (BSM.air ? (BSM.hop ? 1.2 : 4) : 18)); const keep = BSM.air && Math.hypot(V.x, V.y) > Math.hypot(tvx, tvy); if (!keep || tvx || tvy) { V.x += (tvx - V.x) * acc; V.y += (tvy - V.y) * acc; } }
  BSM.z = BSM.z || 0; const ground = bsmGround(BSM.x, BSM.y, BSM.z);
  if (!BSM.air && BSM.z > ground + 0.01) { BSM.air = true; BSM.vz = 0; BSM.jumps = 1; }   /* walked off a crate */
  if (BSM.air) { BSM.vz -= G.BSM.gravity * dt; BSM.z += BSM.vz * dt; if (BSM.z <= ground) { const hard = -BSM.vz; BSM.z = ground; BSM.vz = 0; BSM.air = false; BSM.jumps = 0; BSM.hop = false; BSM.land = Math.min(1, hard / 10); if (hard > 4) sfx('land'); } }
  BSM.land = Math.max(0, (BSM.land || 0) - dt * 4); BSM.spin = Math.max(0, (BSM.spin || 0) - dt * 3);
  BSM.crouch = (BSM.crouch || 0) + ((BSM.slide ? 0.65 : 0) - (BSM.crouch || 0)) * Math.min(1, dt * 14);
  if (S.dash) { if (now < S.dash.until) { V.x = S.dash.vx; V.y = S.dash.vy; } else { S.dash = null; V.x *= 0.3; V.y *= 0.3; } }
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
  camera.rotation.set(S.cam.look + BSM.recoil * 0.02 + (Math.random() - 0.5) * BSM.shake * 0.03 - BSM.land * 0.04, S.cam.yaw + (Math.random() - 0.5) * BSM.shake * 0.03, (BSM.slide ? 0.06 : 0) + Math.sin(BSM.spin * Math.PI) * 0.05, 'YXZ');
  lantern.position.copy(camera.position); lantern.position.y += 0.9; if (myView) myView.g.visible = false;   /* above your head: it lights the room without blowing out the gun in your hands */
  sun.position.set(BSM_ORIGIN.x + BW / 2 + 8, 30, BSM_ORIGIN.z + BD / 2 + 8); sun.target.position.set(BSM_ORIGIN.x + BW / 2, 0, BSM_ORIGIN.z + BD / 2);
  { const ch = $('crosshair'), hide = !!modalKind; if (ch.classList.contains('hidden') !== hide) ch.classList.toggle('hidden', hide); }
  // shooting
  if (holdFire()) bsmFire(now);
  bsmNadeFrame(dt);
  { const Gn2 = G.GUNS[b.gun], hb = $('bbHeat'), now2 = performance.now(), sp = Gn2 && Gn2.rateMax && BSM.spinGun === b.gun ? Math.max(0, (BSM.spin || 0) - Math.max(0, (now2 - BSM.lastShot) / 1000 - 0.35) * 1.4) : 0;
    if (hb) { hb.classList.toggle('hidden', !(Gn2 && Gn2.rateMax)); hb.firstChild.style.width = Math.min(100, sp * 100) + '%'; hb.classList.toggle('ov', sp >= 0.99); }
    if (fpGun.userData.spin) fpGun.userData.spin.rotation.z += dt * (2 + sp * 38);
    if (fpGun.userData.drum) { const d = fpGun.userData.drum, tgt = fpGun.userData.drumT || 0; d.rotation.z += (tgt - d.rotation.z) * Math.min(1, dt * 14); } }
  BSM.recoil = Math.max(0, BSM.recoil - dt * 9); BSM.flash = Math.max(0, BSM.flash - dt * 22);
  { const len = fpGun.userData.len || 0.4, a = BSM.ads, sw = Math.sin(BSM.walk) * 0.012 * Math.min(1, spd / 4) * (1 - 0.8 * a), kick = BSM.recoil * (b.gun === 'shotgun' || b.gun === 'rifle' ? 1.6 : 1);
    BSM.sx += (Math.max(-0.05, Math.min(0.05, -BSM.swX * 0.0005)) - BSM.sx) * Math.min(1, dt * 10); BSM.sy += (Math.max(-0.05, Math.min(0.05, BSM.swY * 0.0005)) - BSM.sy) * Math.min(1, dt * 10); BSM.swX = 0; BSM.swY = 0;
    BSM.swap = Math.max(0, BSM.swap - dt * 4);
    fpGun.position.set((0.13 + sw + BSM.sx * 0.5) * (1 - a), -0.13 + (0.13 - (fpGun.userData.top || 0.08) * fpGun.scale.y - 0.012) * a - Math.abs(sw) * 0.5 + Math.sin(t * 2) * 0.003 * (1 - a) - BSM.sy * 0.3 - BSM.swap * 0.2 - (BSM.slide ? 0.03 : 0) - (BSM.land || 0) * 0.03,
      -0.24 + kick * 0.035 - 0.04 * a);   /* the rear of the gun sits 24 cm in front of your eye */
    fpGun.rotation.set(kick * 0.14 + BSM.sy * 1.5 - BSM.swap * 0.6, 0.02 * (1 - a) + BSM.sx * 1.5, (BSM.slide ? 0.25 : 0) + BSM.sx * -2);
    const sl = fpGun.userData.slide; if (sl) sl.position.z = (fpGun.userData.shift || 0) + Math.min(1, BSM.recoil * 1.4) * (b.gun === 'shotgun' ? 0.06 : 0.035);
    const gl = fpGun.userData.glow; if (gl) gl.emissiveIntensity = 2.2 + BSM.flash * 6 + Math.sin(t * 4) * 0.4;
    if (fpGun.userData.core) fpGun.userData.core.scale.setScalar(1 + BSM.flash * 0.35 + Math.sin(t * 9) * 0.05);
    fpGun.visible = !modalKind; }
  muzzle.visible = BSM.flash > 0.35; muzzle.scale.setScalar(0.45 + BSM.flash * 0.75); muzzleLight.intensity = BSM.flash * 34;
  for (const d of BSM.decals) if (d.visible) { d.userData.t -= dt; d.material.opacity = Math.min(0.85, d.userData.t / 2); if (d.userData.t <= 0) d.visible = false; }
  { const ch = $('crosshair'), V2 = S.vel || { x: 0, y: 0 }, Gn = G.GUNS[b.gun], gap = 5 + (Gn ? G.gunSpread(b.gun, b.guns[b.gun]) : 0) * 260 * (1 - 0.6 * BSM.ads) + BSM.recoil * 9 + Math.min(8, Math.hypot(V2.x, V2.y) * 1.2) + (BSM.air ? 6 : 0);
    ch.style.setProperty('--gap', gap.toFixed(1) + 'px'); ch.classList.toggle('ads', BSM.ads > 0.6); }
  // enemies
  for (const v of BSM.ents.values()) {
    const k = Math.min(1, dt * 12); v.x += (v.tx - v.x) * k; v.y += (v.ty - v.y) * k; v.g.position.set(v.x, 0, v.y);
    const dx = BSM.x - v.x, dy = BSM.y - v.y; let want = v.fa !== undefined ? v.fa : Math.atan2(dx, dy), dr = want - v.g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); v.g.rotation.y += dr * Math.min(1, dt * 10);
    const moving = Math.hypot(v.tx - v.x, v.ty - v.y) > 0.02, ph = t * (v.k === 'rat' ? 22 : 12) + v.x;
    v.A.legs.forEach((L, i) => { if (v.k === 'crawler') L.rotation.z = moving ? Math.sin(ph + i * 1.7) * 0.35 : 0; else if (v.k === 'rat') L.position.y = 0.1 + (moving ? Math.max(0, Math.sin(ph + i * Math.PI / 2)) * 0.06 : 0); else L.rotation.x = Math.sin(t * 4 + i * Math.PI) * 0.4; });
    if (v.A.spin) { v.A.spin.rotation.x = t * 3; v.A.spin.rotation.y = t * 2; }
    if (v.A.hover && v.A.bob) { const off = Math.sin(t * 3 + v.x) * (v.k === 'drone' ? 0.12 : 0.15); for (const o of v.A.bob) o.position.y = o.userData.y0 + off; }
    if (v.A.rotors) for (const r of v.A.rotors) r.rotation.y = t * 40;
    if (v.A.wings) v.A.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * (0.25 + Math.sin(t * 9) * 0.35); });
    if (v.A.fuse) { const on = v.fuse ? Math.sin(t * 40) > 0 : Math.sin(t * 5) > 0.6; v.A.fuse.material.emissiveIntensity = on ? 9 : 1.5; if (v.fuse) v.pop = Math.max(v.pop, 0.5 + Math.sin(t * 30) * 0.5); }
    if (v.A.halo) { v.A.halo.rotation.z = t * 2; v.A.halo.material.emissiveIntensity = 3 + Math.sin(t * 6) * 1.5; }
    v.pop = Math.max(0, v.pop - dt * 8); v.g.scale.setScalar(v.base * (1 + v.pop * 0.08));
    const f = Math.max(0, v.hp / v.max); v.fill.scale.x = Math.max(0.001, f); v.fill.position.x = -(1 - f) * v.w / 2;
    v.hb.quaternion.copy(camera.quaternion); v.hb.visible = f < 0.999 || G.ENEMIES[v.k].boss || v.el;
  }
  // bolts (extrapolated between updates)
  { const age = Math.min(0.15, (now - BSM.boltAt) / 1000); let n = 0;
    for (const o of BSM.bolts) { if (age > o[5]) continue; _m.makeTranslation(o[0] + (o[2] || 0) * age, 1.1, o[1] + (o[3] || 0) * age); boltMesh.setColorAt(n, BOLT_COLS[o[4] || 0]); boltMesh.setMatrixAt(n++, _m); if (n >= 80) break; }
    if (boltMesh.instanceColor) boltMesh.instanceColor.needsUpdate = true;
    flushInst(boltMesh, n); }
  // particles + tracers
  { let n = 0; for (let i = BSM.parts.length - 1; i >= 0; i--) { const p = BSM.parts[i]; p.t += dt; p.vy -= 12 * dt; p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt; if (p.t > 0.9) BSM.parts.splice(i, 1); }
    for (const p of BSM.parts) { _m.makeRotationY(p.t * 7); _m.setPosition(p.x, p.y, p.z); bPartMesh.setMatrixAt(n, _m); bPartMesh.setColorAt(n, p.c); n++; } flushInst(bPartMesh, n); }
  for (const tr of BSM.tracers) if (tr.visible) { tr.userData.t -= dt; tr.material.opacity = Math.max(0, tr.userData.t / 0.07) * 0.9; if (tr.userData.t <= 0) tr.visible = false; }
  // hatch
  if (BSM.clear) { BSM.lid.rotation.z = Math.min(1.9, BSM.lid.rotation.z + dt * 2.5); BSM.ring.material.emissiveIntensity = 3 + Math.sin(t * 5) * 2; }
  const dh = Math.hypot(BSM.x - G.BSM.hatch[0], BSM.y - G.BSM.hatch[1]);
  const dc = Math.hypot(BSM.x - BSM.chest[0], BSM.y - BSM.chest[1]), nk = (me.keys && me.keys.bsm) || 0;
  S.interact = modalKind ? null : BSM.clear && dh < 2.6 ? { d: dh, text: `⬇️ Go down to B${BSM.depth + 1}`, act: () => send({ t: 'bsmDescend' }) } : dc < 2.2 ? { d: dc, text: `🔩 Open the Scrap Crate chest (${nk} key${nk === 1 ? '' : 's'})`, act: () => openModal('crates') } : null;
  // hurt vignette + HUD
  BSM.hurt = Math.max(0, BSM.hurt - dt * 2.5); $('bsmHurt').style.opacity = (BSM.hurt * 0.8 + (BSM.hp / BSM.max < 0.3 ? 0.25 + Math.sin(t * 6) * 0.1 : 0)).toFixed(3);
  if (Math.floor(now / 150) !== BSM.hudTick) { BSM.hudTick = Math.floor(now / 150); updateBsmHud(); }
  setText('where', `The Basement · B${BSM.depth} (${bsmTheme(BSM.depth).name} · ${G.BSM_LAYOUTS[BSM.lay].name}${BSM.mod ? ' · ' + G.BSM_MODS[BSM.mod].icon + ' ' + G.BSM_MODS[BSM.mod].name : ''})`);
}
function updateBsmHud() {
  const me = S.me, b = me && me.bsm; if (!b) return; const run = b.run || {}, L = G.combatLevel(b.xp), x0 = G.SKILL_XP[L] || 0, x1 = G.SKILL_XP[L + 1] || x0 + 1;
  setText('bpRank', 'B' + BSM.depth); setText('bpTitle', 'The Basement'); setText('bpCheck', `Checkpoint B${G.bsmCheckpoint(BSM.depth)} · best B${b.best} · tower +${Math.round((G.bsmTowerMult(me) - 1) * 100)}%`);
  setText('bpDepth', `B${BSM.depth}`); setText('bpLeft', BSM.clear ? 'clear: find the hatch' : `${BSM.ents.size} here`);
  setText('bpHp', `${Math.max(0, BSM.hp)} / ${BSM.max}`); $('bpHpFill').style.width = Math.max(0, (BSM.hp / BSM.max) * 100) + '%';
  $('bbHpFill').style.width = Math.max(0, (BSM.hp / BSM.max) * 100) + '%'; setText('bbHp', `❤️ ${Math.max(0, BSM.hp)}`);
  setText('bpScrap', fmt(b.scrap)); setText('bpLvl', L); $('bpXpFill').style.width = Math.min(100, ((b.xp - x0) / (x1 - x0)) * 100) + '%';
  const nk = (Math.floor(b.best / 5) + 1) * 5; setText('bpNext', `new record B${nk}`); $('bpNextFill').style.width = ((b.best % 5) / 5) * 100 + '%';
  setText('bpRankup', `🎁 Crates (${(me.keys && me.keys.bsm) || 0})`);
  const slots = $('bbGuns'), key = G.GUN_IDS.map((id) => (b.guns[id] !== undefined ? 1 : 0) + (b.gun === id ? 2 : 0)).join('');
  if (slots.dataset.k !== key) { slots.dataset.k = key; slots.innerHTML = ''; G.GUN_IDS.forEach((id, i) => { const own = b.guns[id] !== undefined, Gn = G.GUNS[id]; slots.append(el('div', { class: 'gslot' + (own ? '' : ' locked') + (b.gun === id ? ' on' : ''), title: Gn.name + (own ? '' : ' (locked)') }, own ? Gn.icon : '🔒')); }); slots.prepend(el('div', { class: 'gkey' }, el('kbd', {}, 'Q'))); slots.append(el('div', { class: 'gkey' }, el('kbd', {}, 'E'))); }   /* Q / E cycle guns */
}
$('bpArmory').onclick = () => openModal('armory');
$('bpLeave').onclick = () => send({ t: 'leaveBsm' });
$('bpRankup').onclick = () => openModal('crates');

// =====================================================================
// THE CASINO (walk-in room: slots, Wheel of Fortune, coin flip, roulette, crash, blackjack)
// =====================================================================
// ---------- 🎰 The Casino: a walk-in room with slot machines, a Wheel of Fortune and a coin-flip table ----------
const CAS_ORIGIN = new THREE.Vector3(8000, 0, 8000), CAS_ROOM = { w: 22, d: 18 };
const casRoot = new THREE.Group(); casRoot.position.copy(CAS_ORIGIN); casRoot.visible = false; scene.add(casRoot);
const CAS = { x: 0, y: 6.5, built: false, pick: [], slots: [], wheel: null, coin: null, anim: null, pct: +(store.get('ct3_casPct') || 0.01) || 0.01, machine: 0, hudAt: 0, walk: 0 };
const CAS_SYM_OPTS = { size: 96, scale: 0.55 };
const WHEEL_COL = { 0: '#1f2937', 0.5: '#64748b', 1.2: '#16a34a', 2: '#2563eb', 3: '#9333ea', 6: '#eab308' };
function buildCasino() {
  if (CAS.built) return; CAS.built = true; const R = CAS_ROOM, add = (o) => { casRoot.add(o); return o; }, C = G.CASINO;
  const floor = add(new THREE.Mesh(box(R.w, 0.2, R.d), std('#7f1d1d', { rough: 0.9 }))); floor.position.y = -0.1; floor.receiveShadow = true;
  const wallM = std('#1c1917', { metal: 0.3, rough: 0.6 }), gold = glow('#facc15', 1.6);
  for (const [x, z, w, d] of [[0, -R.d / 2, R.w, 0.4], [0, R.d / 2, R.w, 0.4], [-R.w / 2, 0, 0.4, R.d], [R.w / 2, 0, 0.4, R.d]]) { const m = add(new THREE.Mesh(box(w, 6.2, d), wallM)); m.position.set(x, 3.1, z); }
  const ceil = add(new THREE.Mesh(box(R.w, 0.3, R.d), wallM)); ceil.position.y = 6.35;
  for (const z of [-R.d / 2 + 0.25, R.d / 2 - 0.25]) { const st = add(new THREE.Mesh(box(R.w - 1, 0.1, 0.06), gold)); st.position.set(0, 4.6, z); }
  for (const x of [-R.w / 2 + 0.25, R.w / 2 - 0.25]) { const st = add(new THREE.Mesh(box(0.06, 0.1, R.d - 1), gold)); st.position.set(x, 4.6, 0); }
  { const rug = add(new THREE.Mesh(box(4, 0.04, R.d - 3), std('#b91c1c', { rough: 0.95 }))); rug.position.set(0, 0.02, 0.5); }
  for (const [x, z, col] of [[-6, -3, 0xfbbf24], [6, -3, 0xf472b6], [0, 4, 0xfde68a]]) { const l = add(new THREE.PointLight(col, 34, 26, 1.4)); l.position.set(x, 5.4, z); }
  const sign = cachedSprite('🎰 CASINO · the house has a small edge, bet what you can lose', { color: '#fde047', size: 46, scale: 0.75 }); sign.position.set(0, 5.4, R.d / 2 - 0.6); casRoot.add(sign);
  // three slot machines on the back wall
  for (let k = 0; k < 3; k++) {
    const x = (k - 1) * 4, z = -R.d / 2 + 1.1, body = add(new THREE.Mesh(box(1.8, 2.5, 1), std(['#b91c1c', '#7c3aed', '#0e7490'][k], { metal: 0.5, rough: 0.35 }))); body.position.set(x, 1.25, z); body.castShadow = true; body.userData.act = 'slots'; body.userData.k = k;
    const scr = add(new THREE.Mesh(box(1.5, 0.7, 0.06), std('#fefce8', { rough: 0.6 }))); scr.position.set(x, 1.65, z + 0.52); scr.userData.act = 'slots'; scr.userData.k = k;
    const top = add(new THREE.Mesh(box(1.9, 0.35, 1.05), glow('#facc15', 2.2))); top.position.set(x, 2.68, z);
    const lever = add(new THREE.Mesh(cyl(0.05, 0.05, 0.9, 8), std('#d4d4d8', { metal: 0.9 }))); lever.position.set(x + 1.05, 1.9, z); const knob = add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), glow('#ef4444', 2))); knob.position.set(x + 1.05, 2.38, z);
    const reels = [0, 1, 2].map((i) => { const sp = cachedSprite(C.slots.sym[i][0], CAS_SYM_OPTS); sp.position.set(x + (i - 1) * 0.48, 1.65, z + 0.62); casRoot.add(sp); return sp; });
    const lbl = cachedSprite('🎰 Slots (click)', { color: '#fde68a', size: 40, scale: 0.45 }); lbl.position.set(x, 3.2, z); casRoot.add(lbl);
    CAS.slots.push({ reels, lever, knob }); CAS.pick.push(body, scr);
  }
  // the Wheel of Fortune on the west wall
  { const segs = C.wheel.segs, N = segs.length, tex = canvasTex(512, 512, (g2, w) => { const r = w / 2, a = (Math.PI * 2) / N; g2.translate(r, r);
      for (let i = 0; i < N; i++) { g2.beginPath(); g2.moveTo(0, 0); g2.arc(0, 0, r - 4, i * a, (i + 1) * a); g2.closePath(); g2.fillStyle = WHEEL_COL[segs[i]] || '#334155'; g2.fill(); g2.strokeStyle = '#fde68a'; g2.lineWidth = 3; g2.stroke();
        g2.save(); g2.rotate((i + 0.5) * a); g2.fillStyle = '#fff'; g2.font = 'bold 30px sans-serif'; g2.textAlign = 'right'; g2.textBaseline = 'middle'; g2.fillText(segs[i] ? 'x' + segs[i] : '✖', r - 18, 0); g2.restore(); }
      g2.beginPath(); g2.arc(0, 0, 36, 0, Math.PI * 2); g2.fillStyle = '#facc15'; g2.fill(); });
    const wheel = add(new THREE.Mesh(new THREE.CircleGeometry(2.4, 64), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0x222222 }))); wheel.position.set(-R.w / 2 + 0.45, 3, 0); wheel.rotation.y = Math.PI / 2; wheel.userData.act = 'wheel';
    const rim = add(new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.1, 10, 64), gold)); rim.position.set(-R.w / 2 + 0.45, 3, 0); rim.rotation.y = Math.PI / 2;
    const ptr = add(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 3), glow('#ef4444', 2.5))); ptr.position.set(-R.w / 2 + 0.6, 5.55, 0); ptr.rotation.z = Math.PI;
    const lbl = cachedSprite('🎡 Wheel of Fortune (click)', { color: '#fde68a', size: 40, scale: 0.5 }); lbl.position.set(-R.w / 2 + 1.2, 0.9, -2.2); casRoot.add(lbl);
    const free = add(new THREE.Mesh(box(1.1, 1, 0.8), std('#1f2937', { metal: 0.6 }))); free.position.set(-R.w / 2 + 1.4, 0.5, 2.6); free.userData.act = 'free';
    const ft = add(new THREE.Mesh(box(0.95, 0.1, 0.65), glow('#4ade80', 2.5))); ft.position.set(-R.w / 2 + 1.4, 1.05, 2.6); ft.userData.act = 'free';
    const fl = cachedSprite('🎁 Free daily spin', { color: '#86efac', size: 40, scale: 0.45 }); fl.position.set(-R.w / 2 + 1.4, 1.8, 2.6); casRoot.add(fl);
    CAS.wheel = wheel; CAS.pick.push(wheel, free, ft); }
  // the coin-flip table on the east side
  { const tx = R.w / 2 - 3.2, tz = 0, tbl = add(new THREE.Mesh(cyl(1.4, 1.5, 0.9, 32), std('#14532d', { rough: 0.8 }))); tbl.position.set(tx, 0.45, tz);
    const edge = add(new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.07, 8, 40), gold)); edge.rotation.x = Math.PI / 2; edge.position.set(tx, 0.92, tz);
    const face = (txt, bg) => new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (g2) => { g2.fillStyle = bg; g2.beginPath(); g2.arc(64, 64, 62, 0, 7); g2.fill(); g2.fillStyle = '#422006'; g2.font = 'bold 70px sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(txt, 64, 68); }), metalness: 0.8, roughness: 0.3 });
    const coin = add(new THREE.Mesh(cyl(0.45, 0.45, 0.07, 32), [std('#ca8a04', { metal: 0.9, rough: 0.3 }), face('H', '#facc15'), face('T', '#d4d4d8')])); coin.position.set(tx, 1.0, tz); coin.castShadow = true; CAS.coin = coin; CAS.coinBase = [tx, tz];
    for (const [dz, call, col, txt] of [[-1.9, 'heads', '#facc15', '🟡 Heads (click)'], [1.9, 'tails', '#e5e7eb', '⚪ Tails (click)']]) {
      const b = add(new THREE.Mesh(box(1, 0.9, 0.8), std('#1f2937', { metal: 0.6 }))); b.position.set(tx, 0.45, tz + dz); b.userData.act = call;
      const t2 = add(new THREE.Mesh(box(0.85, 0.1, 0.65), glow(col, 2.4))); t2.position.set(tx, 0.95, tz + dz); t2.userData.act = call;
      const l = cachedSprite(txt, { color: col, size: 40, scale: 0.45 }); l.position.set(tx, 1.7, tz + dz); casRoot.add(l); CAS.pick.push(b, t2); }
    const l = cachedSprite('🪙 Coin Flip · pays x1.94', { color: '#fde68a', size: 40, scale: 0.5 }); l.position.set(tx, 2.4, tz); casRoot.add(l); }
  CAS.solid = [[CAS.coinBase[0], CAS.coinBase[1], 1.9]];
  // 🎲 roulette table (centre-left)
  { const rx = -4.2, rz = 2.2, RO = C.roulette, N = RO.order.length, tbl = add(new THREE.Mesh(box(3.2, 0.9, 3.2), std('#14532d', { rough: 0.8 }))); tbl.position.set(rx, 0.45, rz); tbl.userData.act = 'roulette';
    const bowl = add(new THREE.Mesh(cyl(1.35, 1.2, 0.18, 48), std('#78350f', { metal: 0.3, rough: 0.5 }))); bowl.position.set(rx, 0.99, rz); bowl.userData.act = 'roulette';
    const tex = canvasTex(512, 512, (g2, w) => { const r = w / 2, a = (Math.PI * 2) / N; g2.translate(r, r);
      for (let i = 0; i < N; i++) { const n = RO.order[i]; g2.beginPath(); g2.moveTo(0, 0); g2.arc(0, 0, r - 2, i * a, (i + 1) * a); g2.closePath(); g2.fillStyle = n === 0 ? '#15803d' : RO.red.includes(n) ? '#b91c1c' : '#111827'; g2.fill(); g2.strokeStyle = '#d4af37'; g2.lineWidth = 2; g2.stroke();
        g2.save(); g2.rotate((i + 0.5) * a); g2.fillStyle = '#fff'; g2.font = 'bold 22px sans-serif'; g2.textAlign = 'right'; g2.textBaseline = 'middle'; g2.fillText(String(n), r - 10, 0); g2.restore(); }
      g2.beginPath(); g2.arc(0, 0, r * 0.45, 0, Math.PI * 2); g2.fillStyle = '#a16207'; g2.fill(); });
    const wheelG = new THREE.Group(); wheelG.position.set(rx, 1.1, rz); casRoot.add(wheelG);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.15, 64), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.2 })); disc.rotation.x = -Math.PI / 2; disc.userData.act = 'roulette'; wheelG.add(disc);
    const hub = new THREE.Mesh(cyl(0.12, 0.2, 0.25, 16), std('#d4af37', { metal: 0.9, rough: 0.2 })); hub.position.y = 0.12; wheelG.add(hub);
    const ballPivot = new THREE.Group(); ballPivot.position.set(rx, 1.16, rz); casRoot.add(ballPivot);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), std('#f8fafc', { metal: 0.3, rough: 0.2 })); ball.position.set(1.05, 0, 0); ballPivot.add(ball);
    const l = cachedSprite('🎲 Roulette (pick a bet on the right, then click)', { color: '#fde68a', size: 40, scale: 0.55 }); l.position.set(rx, 2.6, rz); casRoot.add(l);
    CAS.rou = { wheelG, ballPivot, ball, x: rx, z: rz }; CAS.pick.push(tbl, bowl, disc); CAS.solid.push([rx, rz, 2.2]); }
  // 🃏 blackjack table (centre-right)
  { const bx = 3.6, bz = 2.6, tbl = add(new THREE.Mesh(cyl(1.7, 1.8, 0.9, 40, 1, false, 0, Math.PI), std('#166534', { rough: 0.8 }))); tbl.position.set(bx, 0.45, bz); tbl.rotation.y = Math.PI / 2; tbl.userData.act = 'bj';
    const felt = add(new THREE.Mesh(box(3.4, 0.9, 0.2), std('#3f2a14', { rough: 0.7 }))); felt.position.set(bx, 0.45, bz); felt.userData.act = 'bj';
    const l = cachedSprite('🃏 Blackjack (click to deal)', { color: '#fde68a', size: 40, scale: 0.5 }); l.position.set(bx, 2.5, bz - 0.6); casRoot.add(l);
    CAS.bjt = { x: bx, z: bz, cards: [] }; CAS.pick.push(tbl, felt); CAS.solid.push([bx, bz, 1.9]); }
  // 📈 crash screen on the front wall (facing into the room)
  { const cx = 5.5, cz = R.d / 2 - 0.3, cv2 = document.createElement('canvas'); cv2.width = 512; cv2.height = 256; const tex = new THREE.CanvasTexture(cv2); tex.colorSpace = THREE.SRGBColorSpace;
    const scr = add(new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.2), new THREE.MeshBasicMaterial({ map: tex }))); scr.position.set(cx, 3.2, cz); scr.rotation.y = Math.PI; scr.userData.act = 'crash';
    const frame = add(new THREE.Mesh(box(4.6, 2.4, 0.1), std('#111827', { metal: 0.6 }))); frame.position.set(cx, 3.2, cz + 0.08);
    const cons = add(new THREE.Mesh(box(1.4, 1, 0.8), std('#1f2937', { metal: 0.6 }))); cons.position.set(cx, 0.5, cz - 1.6); cons.userData.act = 'crash';
    const ct = add(new THREE.Mesh(box(1.2, 0.1, 0.65), glow('#f472b6', 2.5))); ct.position.set(cx, 1.05, cz - 1.6); ct.userData.act = 'crash';
    const l = cachedSprite('📈 Crash (click: start / cash out)', { color: '#f9a8d4', size: 40, scale: 0.5 }); l.position.set(cx, 1.8, cz - 1.6); casRoot.add(l);
    CAS.crash = { cv: cv2, g: cv2.getContext('2d'), tex, run: null, last: null, drawAt: 0 }; CAS.pick.push(scr, cons, ct); casCrashDraw(); }
}
// the crash screen: the multiplier, a climbing line, and the state of your round
function casCrashDraw() {
  const K = CAS.crash; if (!K) return; const g2 = K.g, W = 512, H2 = 256, R = K.run; g2.fillStyle = '#0b1020'; g2.fillRect(0, 0, W, H2);
  g2.strokeStyle = 'rgba(148,163,184,.2)'; g2.lineWidth = 1; for (let i = 1; i < 5; i++) { g2.beginPath(); g2.moveTo(0, (i * H2) / 5); g2.lineTo(W, (i * H2) / 5); g2.stroke(); }
  let mult = 1, txt = 'Click to start a round', col = '#e2e8f0';
  if (R) { const tt = (performance.now() - R.t0) / 1000; mult = R.end ? R.end : G.crashMult(tt * 1000);
    g2.strokeStyle = R.crashed ? '#ef4444' : '#4ade80'; g2.lineWidth = 4; g2.beginPath(); const span = Math.max(8, tt); for (let x = 0; x <= 60; x++) { const t2 = (x / 60) * Math.min(tt, R.tEnd ?? tt), m = G.crashMult(t2 * 1000); const px = (t2 / span) * (W - 40) + 20, py = H2 - 20 - Math.min(1, Math.log(m) / Math.log(Math.max(2, mult * 1.2))) * (H2 - 60); x ? g2.lineTo(px, py) : g2.moveTo(px, py); } g2.stroke();
    txt = R.crashed ? `CRASHED at x${R.end.toFixed(2)}` : R.out ? `Cashed out at x${R.out.toFixed(2)}!` : `Bet $${fmt(R.bet)} · click to CASH OUT`; col = R.crashed ? '#f87171' : R.out ? '#4ade80' : '#fde68a'; }
  g2.fillStyle = R && R.crashed ? '#f87171' : '#f8fafc'; g2.font = 'bold 84px sans-serif'; g2.textAlign = 'center'; g2.fillText('x' + mult.toFixed(2), W / 2, 120);
  g2.fillStyle = col; g2.font = 'bold 26px sans-serif'; g2.fillText(txt, W / 2, 200); K.tex.needsUpdate = true;
}
// blackjack cards as sprites on the table: the dealer's row across, yours in front
function casBjDraw(st) {
  const T = CAS.bjt; if (!T) return; for (const sp of T.cards) casRoot.remove(sp); T.cards = [];
  const row = (cards, z, y) => cards.forEach((cd, i) => { const red = /[♥♦]/.test(cd), sp = cachedSprite(cd === '??' ? '🂠' : cd, { color: cd === '??' ? '#1e3a8a' : red ? '#b91c1c' : '#111827', bg: '#f8fafc', size: 64, scale: 0.42 }); sp.position.set(T.x + (i - (cards.length - 1) / 2) * 0.5, y, z); casRoot.add(sp); T.cards.push(sp); });
  if (st) { row(st.d, T.z - 0.45, 1.25); row(st.p, T.z + 0.55, 1.15); }
}
function casBet() { const me = S.me; if (!me) return 0; const mx = G.casinoMaxBet(me.cash); return Math.max(G.CASINO.minBet, Math.min(mx, Math.floor(me.cash * CAS.pct))); }
function enterCasView(on) {
  if (on && S.map) toggleMap(false);
  if (on && (S.inMine || S.inBsm)) send({ t: 'leaveMine' });
  S.inCas = on; casRoot.visible = on; worldRoot.visible = !on && !S.inMine && !S.inBsm;
  for (const v of playerViews.values()) v.g.visible = !on;
  $('casHud').classList.toggle('hidden', !on); $('lb').classList.toggle('hidden', on || S.inMine || S.inBsm); $('minimapWrap').classList.toggle('hidden', on || S.inMine || S.inBsm);
  if (on) { buildCasino(); CAS.x = 0; CAS.y = 6.5; S.cam.yaw = 0; S.cam.look = -0.05; fpHand.visible = false; fpPick.visible = false; fpGun.visible = false; scene.fog = null; sky.visible = false; hemi.intensity = 0.55; sun.intensity = 0.3; sfx('elevator'); casHudUpdate(true); }
  else { CAS.anim = null; scene.fog = FOG_WORLD; sky.visible = true; hemi.intensity = 0.8; sun.intensity = 2.3; }
}
// ---------- 🐾 the Critter Ranch: a fenced meadow you walk around in (a client-side place like the Casino, far from the world) ----------
// Resting critters wander the paddock; stations open the Ranch menu tabs: 🥚 Incubator (Eggs), 🍖 Feed trough (Pen), 🏭 Job board (Jobs),
// 🏡 Barn (Upgrades), 📖 Index lectern (Index). Click a critter for its card. Key 4 (or 🚪 Leave) goes back.
const RAN_ORIGIN = new THREE.Vector3(-8000, 0, 8000);
const RAN = { w: 34, d: 26, built: false, x: 0, y: 11, walk: 0, views: new Map(), pick: [], solid: [], hudAt: 0, hatchU: null, egg: null, sig: '' };
const ranRoot = new THREE.Group(); ranRoot.position.copy(RAN_ORIGIN); ranRoot.visible = false; scene.add(ranRoot);
const RAN_SPOTS = { eggs: [-11, 6], pen: [10, 6], jobs: [12.5, 10.5], ups: [0, -14.5], index: [-12.5, 10.5] };
function buildRanch() {
  if (RAN.built) return; RAN.built = true; const W = RAN.w, D = RAN.d, add = (o, act) => { ranRoot.add(o); if (act) { o.userData.act = act; RAN.pick.push(o); } return o; };
  const at = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };
  const label = (txt, x, y, z, col = '#fde68a') => { const sp = cachedSprite(txt, { color: col, size: 44, scale: 0.85 }); sp.position.set(x, y, z); ranRoot.add(sp); return sp; };
  /* ground: wide meadow, the paddock a touch greener, a dirt path from the gate to the barn */
  const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(140, 140), texDetail(new THREE.MeshStandardMaterial({ color: '#5a9a45', roughness: 0.95 }), 'grass'))); ground.rotation.x = -Math.PI / 2;
  const pad = add(new THREE.Mesh(new THREE.PlaneGeometry(W, D), decalOf(std('#6cb552', { rough: 0.95 })))); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.02;
  const path = add(new THREE.Mesh(new THREE.PlaneGeometry(3, D + 6), decalOf(std('#a47a4c', { rough: 1 })))); path.rotation.x = -Math.PI / 2; path.position.set(0, 0.04, 2);
  /* fence: posts all round (a gap for the gate at the front), two rails between them */
  const wood = texDetail(new THREE.MeshStandardMaterial({ color: '#8b5a2b', roughness: 0.8 }), 'wood', { tri: true }), woodL = texDetail(new THREE.MeshStandardMaterial({ color: '#b07a43', roughness: 0.8 }), 'wood', { tri: true }), posts = [];
  for (let x = -W / 2; x <= W / 2 + 0.01; x += 2) { posts.push([x, -D / 2]); if (Math.abs(x) > 2) posts.push([x, D / 2]); }
  for (let z = -D / 2 + 2; z < D / 2 - 0.01; z += 2) { posts.push([-W / 2, z]); posts.push([W / 2, z]); }
  const pm = new THREE.InstancedMesh(box(0.22, 1.3, 0.22), wood, posts.length); posts.forEach(([x, z], i) => pm.setMatrixAt(i, M4(x, 0.65, z))); ranRoot.add(pm);
  for (const y of [0.55, 1.05]) {
    for (const [x0, x1] of [[-W / 2, -2], [2, W / 2]]) add(at(new THREE.Mesh(box(x1 - x0, 0.12, 0.08), woodL), (x0 + x1) / 2, y, D / 2));
    add(at(new THREE.Mesh(box(W, 0.12, 0.08), woodL), 0, y, -D / 2));
    for (const x of [-W / 2, W / 2]) add(at(new THREE.Mesh(box(0.08, 0.12, D), woodL), x, y, 0));
  }
  /* gate arch with the sign */
  for (const x of [-2, 2]) add(at(new THREE.Mesh(box(0.35, 3.4, 0.35), wood), x, 1.7, D / 2));
  add(at(new THREE.Mesh(box(4.8, 0.7, 0.3), woodL), 0, 3.5, D / 2));
  RAN.sign = label('🌾 Farm', 0, 4.3, D / 2, '#fef3c7');
  /* 🏡 the barn (Upgrades) */
  { const bx = 0, bz = -D / 2 - 2.6, red = texDetail(new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.7 }), 'wood', { tri: true }), white = std('#f8fafc', { rough: 0.6 }), roofM = std('#3f3f46', { rough: 0.7 });
    add(at(new THREE.Mesh(box(9, 4.2, 6), red), bx, 2.1, bz), 'farm');
    { const tri = new THREE.Shape(); tri.moveTo(-4.5, 0); tri.lineTo(4.5, 0); tri.lineTo(0, 2.6); tri.closePath(); const gg = new THREE.ExtrudeGeometry(tri, { depth: 6, bevelEnabled: false }); gg.translate(0, 0, -3); add(at(new THREE.Mesh(gg, red), bx, 4.2, bz), 'ups'); }
    for (const s of [-1, 1]) { const r = add(at(new THREE.Mesh(box(5.5, 0.22, 6.6), roofM), bx + s * 2.2, 5.6, bz)); r.rotation.z = -s * Math.atan2(2.6, 4.5); }
    add(at(new THREE.Mesh(box(3.2, 3, 0.12), std('#7f1d1d', { rough: 0.8 })), bx, 1.5, bz + 3.03), 'farm');
    for (const [w2, h2, x2, y2, rz] of [[3.4, 0.14, 0, 3.05, 0], [0.14, 3, -1.65, 1.5, 0], [0.14, 3, 1.65, 1.5, 0], [4.3, 0.14, 0, 1.5, 0.75], [4.3, 0.14, 0, 1.5, -0.75]]) { const t = add(at(new THREE.Mesh(box(w2, h2, 0.06), white), bx + x2, y2, bz + 3.1)); t.rotation.z = rz; }
    add(at(new THREE.Mesh(box(1.2, 1.2, 0.08), std('#fde68a', { emissive: '#f59e0b', ei: 0.6 })), bx, 3.9, bz + 3.05));
    label('🏡 Barn · storage, farm & upgrades (click)', bx, 6.9, bz + 3); RAN.solid.push([bx, bz, 5.2]);
    for (const [hx, hz] of [[-5.6, bz + 2.2], [5.4, bz + 2.6], [6.6, bz + 1.4]]) { const hb = add(at(new THREE.Mesh(cyl(0.6, 0.6, 1.1, 14), std('#e5c56b', { rough: 1 })), hx, 0.6, hz)); hb.rotation.x = Math.PI / 2; RAN.solid.push([hx, hz, 0.9]); } }
  /* 🥚 incubator (Eggs): a pedestal, a glass dome, a big warm egg that wobbles */
  { const [ix, iz] = RAN_SPOTS.eggs; add(at(new THREE.Mesh(cyl(1.3, 1.5, 0.9, 24), std('#475569', { metal: 0.6, rough: 0.4 })), ix, 0.45, iz), 'eggs');
    add(at(new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.08, 8, 32), glow('#fbbf24', 2)), ix, 0.92, iz), 'eggs').rotation.x = Math.PI / 2;
    const egg = add(at(new THREE.Mesh(new THREE.SphereGeometry(0.72, 24, 18), std('#fef3c7', { emissive: '#fbbf24', ei: 0.45, rough: 0.4 })), ix, 1.85, iz), 'eggs'); egg.scale.set(1, 1.3, 1); RAN.egg = egg;
    for (let i = 0; i < 5; i++) { const sp = add(at(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), glow(['#86efac', '#fb923c', '#7dd3fc', '#a3e635', '#facc15'][i], 2)), ix + Math.cos(i * 1.26) * 0.6, 1.85 + Math.sin(i * 2.1) * 0.5, iz + Math.sin(i * 1.26) * 0.6), 'eggs'); sp.userData.spot = 1; egg.attach(sp); }
    add(at(new THREE.Mesh(new THREE.SphereGeometry(1.32, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.18, roughness: 0.05, transmission: 0.6 })), ix, 0.92, iz), 'eggs');
    const l = add(new THREE.PointLight(0xfbbf24, 6, 6, 1.6)); l.position.set(ix, 2.2, iz);
    label('🥚 Incubator · hatch eggs (click)', ix, 3.7, iz); RAN.solid.push([ix, iz, 1.9]); }
  /* 🍖 feed trough (Pen) */
  { const [tx, tz] = RAN_SPOTS.pen; add(at(new THREE.Mesh(box(3.2, 0.7, 1.1), wood), tx, 0.5, tz), 'pen');
    for (const s of [-1, 1]) add(at(new THREE.Mesh(box(0.18, 0.5, 1.0), woodL), tx + s * 1.4, 0.25, tz));
    add(at(new THREE.Mesh(box(2.9, 0.1, 0.85), std('#7c4a1e', { rough: 1 })), tx, 0.86, tz), 'pen');
    for (let i = 0; i < 14; i++) add(at(new THREE.Mesh(new THREE.SphereGeometry(0.11 + G.hash2(i, 3, 1) * 0.06, 8, 6), std(i % 3 ? '#a16207' : '#dc2626', { rough: 0.7 })), tx - 1.25 + G.hash2(i, 1, 2) * 2.5, 0.96, tz - 0.3 + G.hash2(i, 2, 3) * 0.6), 'pen');
    label('🍖 Feed trough · your critters (click)', tx, 2.2, tz); RAN.solid.push([tx - 0.9, tz, 1.1], [tx + 0.9, tz, 1.1]); }
  /* 🏭 job board (Jobs) and 📖 Index lectern, by the gate */
  { const [jx, jz] = RAN_SPOTS.jobs; for (const s of [-1, 1]) add(at(new THREE.Mesh(box(0.18, 2.4, 0.18), wood), jx + s * 1.1, 1.2, jz));
    add(at(new THREE.Mesh(box(2.6, 1.5, 0.12), woodL), jx, 1.65, jz, Math.PI), 'workers');
    for (let i = 0; i < 4; i++) add(at(new THREE.Mesh(box(0.5, 0.6, 0.02), std(['#fef3c7', '#bbf7d0', '#bfdbfe', '#fecaca'][i], { rough: 0.9 })), jx - 0.85 + i * 0.57, 1.7 + (i % 2) * 0.12, jz - 0.075, Math.PI), 'jobs');
    RAN.jobsLbl = label('👷 Job board · farmhands (click)', jx, 2.95, jz); RAN.solid.push([jx, jz, 1.3]);
    const [lx, lz] = RAN_SPOTS.index; add(at(new THREE.Mesh(cyl(0.16, 0.28, 1.1, 10), wood), lx, 0.55, lz), 'index'); add(at(new THREE.Mesh(cyl(0.6, 0.7, 0.12, 16), wood), lx, 0.06, lz), 'index');
    const top = add(at(new THREE.Mesh(box(1.3, 0.1, 0.9), wood), lx, 1.15, lz), 'index'); top.rotation.x = -0.35;
    for (const s of [-1, 1]) { const pg = add(at(new THREE.Mesh(box(0.58, 0.05, 0.78), std('#fef9c3', { emissive: '#fde68a', ei: 0.7 })), lx + s * 0.3, 1.23, lz), 'index'); pg.rotation.set(-0.35, 0, s * 0.12); }
    label('📖 Critter Index (click)', lx, 2.2, lz); RAN.solid.push([lx, lz, 0.8]); }
  /* 📦 real props (public/models): barrels and crates by the barn, a camp fire with benches, planters at the gate, bushes and ferns */
  { const P = (k, x, z, o = {}, r = 0) => { prop(ranRoot, k, x, o.y || 0, z, o); if (r) RAN.solid.push([x, z, r]); };
    P('crate2', -5.6, -12, { ry: 0.4 }, 0.6); P('crate', -6.7, -12.3, { ry: 2, h: 0.55 }, 0.6); P('bucket', -4.7, -11.5, { ry: 1 });
    P('crate', 5.6, -12.2, { ry: 0.2 }, 0.7); P('crate', 5.6, -12.2, { y: 0.62, ry: 0.7, h: 0.5 }); P('crate2', 6.8, -11.9, { ry: -0.3 }, 0.6);
    P('bucket', 11.9, 5.1, { ry: 2 }, 0.35);
    P('firepit', -11, D / 2 + 8.5, {}, 1.3); P('bench', -11, D / 2 + 5.4, { ry: 0 }, 0.9); P('bench', -14.2, D / 2 + 8.5, { ry: Math.PI / 2 }, 0.9);
    P('planter', -3.6, D / 2 + 1.3, { ry: 0 }); P('planter', 3.6, D / 2 + 1.3, { ry: 0 });
    P('lantern', -2.6, D / 2 + 0.2, { h: 0.5 }); P('lantern', 2.6, D / 2 + 0.2, { h: 0.5 });
    for (const [x, z, k, h] of [[-15.6, -11.6, 'shrub', 0.9], [16.3, -12.3, 'shrub', 0.8], [-15.8, 1.5, 'fern', 0.8], [15.8, 1, 'fern', 0.9], [-15.5, 8, 'shrub', 0.7], [15.6, -3, 'fern', 0.7],
      [-6.5, D / 2 + 1.6, 'fern', 0.8], [6.5, D / 2 + 1.8, 'shrub', 0.8], [-9, D / 2 + 1.4, 'shrub', 0.7], [9.5, D / 2 + 1.5, 'fern', 0.8], [1.5, -12.3, 'fern', 0.6], [16.2, 3, 'shrub', 0.6]])
      P(k, x, z, { h, ry: G.hash2(x, z, 5) * 6.28 }); }
  /* a pond, rocks, flowers, trees outside the fence */
  { const pond = add(new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), decalOf(std('#38bdf8', { rough: 0.15, metal: 0.2, emissive: '#0c4a6e', ei: 0.3 })))); pond.rotation.x = -Math.PI / 2; pond.position.set(24, 0.05, -4); pond.scale.set(1.3, 1, 1);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, r = add(at(new THREE.Mesh(new THREE.DodecahedronGeometry(0.35 + G.hash2(i, 7, 1) * 0.25), std('#9ca3af', { rough: 0.9 })), 24 + Math.cos(a) * 4.2, 0.2, -4 + Math.sin(a) * 3.3)); r.rotation.set(i, i * 2, 0); }
    const fl = []; for (let i = 0; i < 70; i++) { const x = (G.hash2(i, 11, 4) - 0.5) * (W - 3), z = (G.hash2(i, 12, 5) - 0.5) * (D - 3); if (Math.abs(x) < 2.5 || (x < -1 && z < 1.6) || (x > 2.5 && z < -0.5)) continue;   /* not on the path, the fields or the coop yards */ fl.push([x, z, i]); }
    const fm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 6, 5), std('#ffffff', { rough: 0.6 }), fl.length); fl.forEach(([x, z, i], k) => { fm.setMatrixAt(k, M4(x, 0.08, z)); fm.setColorAt(k, _c.set(['#f472b6', '#facc15', '#f8fafc', '#a78bfa', '#fb923c'][i % 5])); }); ranRoot.add(fm);
    const trees = []; for (let i = 0; i < 46; i++) { const a = G.hash2(i, 21, 1) * Math.PI * 2, r = 24 + G.hash2(i, 22, 2) * 22; trees.push([Math.cos(a) * r, Math.sin(a) * r * 0.85, G.hash2(i, 23, 3)]); }
    const tm = new THREE.InstancedMesh(TREE_GEO2, TREE_MAT, trees.length); trees.forEach(([x, z, k], i) => { tm.setMatrixAt(i, M4(x, 0, z, 0, k * 6.28, 0, 1 + k * 0.8)); tm.setColorAt(i, _c.setRGB(0.9 + k * 0.1, 1, 0.9)); }); ranRoot.add(tm); }
  buildFarmScene();
  const sunL = add(new THREE.DirectionalLight(0xfff1d6, 1.2)); sunL.position.set(-20, 30, 15); sunL.target.position.set(0, 0, 0); ranRoot.add(sunL.target);
}
/* low-poly critters, one body per shape; colour from its egg, accents from its rarity; bigger with more stars */
const _ranMats = new Map(); const ranMat = (c, o = {}) => { const k = c + JSON.stringify(o); let m = _ranMats.get(k); if (!m) { m = std(c, { rough: 0.55, ...o }); _ranMats.set(k, m); } return m; };
function critterMesh(c) {
  const R0 = window.RANCH, sp = R0.SPECIES[c.s]; if (!sp) return null;
  const g = new THREE.Group(), body = ranMat(sp.color), acc = ranMat(R0.RAR[sp.r].color, R0.RARITIES.indexOf(sp.r) >= 3 ? { emissive: R0.RAR[sp.r].color, ei: 0.5 } : {}), dark = ranMat('#1f2937'), white = ranMat('#ffffff');
  const ball = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); g.add(m); return m; };
  const part = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
  const eyes = (y, z, sp2 = 0.13, r = 0.07) => { for (const s of [-1, 1]) { ball(r, white, s * sp2, y, z); ball(r * 0.55, dark, s * sp2, y, z + r * 0.6); } };
  const legs = (n, y, xs, zs, h = 0.3) => { for (let i = 0; i < n; i++) part(cyl(0.05, 0.05, h, 6), body, (i % 2 ? 1 : -1) * xs, y - h / 2, (i < 2 ? 1 : -1) * zs * (n > 4 ? (i < 2 ? 1 : i < 4 ? 0 : -1) : 1)); };
  let float = 0;
  switch (sp.shape) {
    case 'bun': ball(0.38, body, 0, 0.38, 0, 1, 0.95, 1.05); ball(0.26, body, 0, 0.78, 0.18); for (const s of [-1, 1]) part(new THREE.CapsuleGeometry(0.07, 0.36, 4, 8), acc, s * 0.1, 1.15, 0.12, -0.15, 0, s * 0.18); ball(0.11, white, 0, 0.35, -0.38); eyes(0.84, 0.4, 0.1, 0.06); break;
    case 'mouse': ball(0.36, body, 0, 0.32, 0, 1, 0.85, 1.25); ball(0.22, body, 0, 0.45, 0.4); for (const s of [-1, 1]) part(new THREE.CircleGeometry(0.15, 16), acc, s * 0.16, 0.68, 0.36, 0, 0, 0); part(new THREE.TorusGeometry(0.3, 0.025, 6, 16, Math.PI), acc, 0, 0.3, -0.5, 0, Math.PI / 2, 0); ball(0.05, acc, 0, 0.45, 0.62); eyes(0.52, 0.56, 0.09, 0.05); break;
    case 'quad': ball(0.3, body, 0, 0.6, 0, 1, 0.85, 1.6); legs(4, 0.45, 0.17, 0.3, 0.45); ball(0.24, body, 0, 0.92, 0.5); part(new THREE.ConeGeometry(0.08, 0.22, 8), acc, -0.12, 1.18, 0.48); part(new THREE.ConeGeometry(0.08, 0.22, 8), acc, 0.12, 1.18, 0.48); ball(0.1, acc, 0, 0.62, -0.5); eyes(0.98, 0.68, 0.1, 0.055); break;
    case 'bug': ball(0.36, acc, 0, 0.3, 0, 1, 0.6, 1.2); ball(0.2, dark, 0, 0.28, 0.42); for (let i = 0; i < 4; i++) ball(0.06, dark, (i % 2 ? 1 : -1) * 0.15, 0.48, -0.15 + Math.floor(i / 2) * 0.25); for (const s of [-1, 1]) part(cyl(0.012, 0.012, 0.3, 4), dark, s * 0.08, 0.5, 0.58, 0.6, 0, -s * 0.3); eyes(0.34, 0.58, 0.09, 0.05); float = 0.05; break;
    case 'wyrm': for (let i = 0; i < 6; i++) { const seg = ball(0.26 - i * 0.03, i % 2 ? acc : body, 0, 0.3, -i * 0.34); seg.userData.seg = i; } ball(0.3, body, 0, 0.42, 0.35); for (const s of [-1, 1]) part(new THREE.ConeGeometry(0.06, 0.3, 8), acc, s * 0.14, 0.75, 0.3, -0.4); eyes(0.5, 0.6, 0.12, 0.06); break;
    case 'toad': ball(0.42, body, 0, 0.3, 0, 1.15, 0.7, 1); for (const s of [-1, 1]) { ball(0.13, body, s * 0.2, 0.6, 0.2); ball(0.12, acc, s * 0.32, 0.12, 0.28, 1.4, 0.4, 1); } eyes(0.66, 0.3, 0.2, 0.075); break;
    case 'bird': ball(0.32, body, 0, 0.5, 0, 0.95, 1.1, 1); ball(0.22, body, 0, 0.92, 0.1); part(new THREE.ConeGeometry(0.07, 0.2, 8), ranMat('#f59e0b'), 0, 0.9, 0.36, Math.PI / 2); for (const s of [-1, 1]) { const w = ball(0.22, acc, s * 0.32, 0.55, -0.02, 0.35, 0.9, 1.2); w.userData.wing = s; } legs(2, 0.2, 0.1, 0, 0.22); eyes(1.0, 0.27, 0.09, 0.05); float = 0.15; break;
    case 'imp': ball(0.32, body, 0, 0.5, 0); for (const s of [-1, 1]) { part(new THREE.ConeGeometry(0.06, 0.25, 8), acc, s * 0.17, 0.85, 0.05, 0, 0, -s * 0.3); const w = part(new THREE.CircleGeometry(0.22, 3), acc, s * 0.38, 0.6, -0.15, 0, s * 0.6, 0); w.userData.wing = s; } eyes(0.56, 0.28, 0.11, 0.065); float = 0.5; break;
    case 'blob': { const m = ranMat(sp.color, { transparent: true, opacity: 0.8, emissive: sp.color, ei: 0.25 }); ball(0.45, m, 0, 0.36, 0, 1, 0.8, 1); ball(0.12, acc, 0, 0.36, 0); eyes(0.5, 0.38, 0.13, 0.07); break; }
    case 'golem': part(box(0.6, 0.55, 0.45), body, 0, 0.75, 0); part(box(0.38, 0.32, 0.36), body, 0, 1.2, 0.02); for (const s of [-1, 1]) { part(box(0.18, 0.5, 0.2), acc, s * 0.42, 0.65, 0); part(box(0.18, 0.45, 0.22), body, s * 0.16, 0.24, 0); } part(box(0.2, 0.06, 0.02), glow(R0.RAR[sp.r].color, 2), 0, 1.24, 0.21); break;
    default: ball(0.4, body, 0, 0.4, 0); eyes(0.5, 0.35);
  }
  if (R0.RARITIES.indexOf(sp.r) >= 2) { const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 28), glowDecal(R0.RAR[sp.r].color, 1.5)); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.userData.ring = 1; g.add(ring); }
  if (c.sh) for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), glow('#fef08a', 3)); s.userData.spark = i; g.add(s); }
  g.scale.setScalar(0.85 * (1 + 0.14 * ((c.star || 1) - 1))); g.userData.float = float;
  g.traverse((o) => { if (o.isMesh) { o.userData.u = c.u; } });
  return g;
}
/* keep the 3D critters in step with your ranch: resting ones live in the paddock (new hatches pop out of the incubator) */
function syncRanchCritters() {
  const r = S.me && S.me.ranch; if (!r) return; const R0 = window.RANCH, resting = r.crits;   /* 🌾 every critter lives here now: farmhands work their area */
  const sig = resting.map((c) => `${c.u}:${c.s}:${c.star}:${c.sh ? 1 : 0}:${c.job ? c.job.farm : ''}`).join(','); if (sig === RAN.sig) return; RAN.sig = sig;
  const keep = new Set(resting.map((c) => c.u));
  for (const [u, v] of RAN.views) if (!keep.has(u) || v.key !== `${v.c.s}:${(r.crits.find((c) => c.u === u) || {}).star}`) { ranRoot.remove(v.g); ranRoot.remove(v.lbl); RAN.views.delete(u); }
  for (const c of resting) {
    if (RAN.views.has(c.u)) { const v0 = RAN.views.get(c.u); v0.c = c; if (v0.zone !== (c.job && c.job.farm)) { v0.zone = c.job && c.job.farm; v0.wait = 0; [v0.tx, v0.tz] = ranSpot(v0.zone); } continue; }
    const g = critterMesh(c); if (!g) continue; const sp = R0.SPECIES[c.s], hatched = RAN.hatchU === c.u;
    const [x, z] = hatched ? [RAN_SPOTS.eggs[0] + 1.6, RAN_SPOTS.eggs[1] - 1] : ranSpot(c.job && c.job.farm);
    g.position.set(x, 0, z); g.rotation.y = Math.random() * 6.28; ranRoot.add(g);
    const lbl = cachedSprite(`${c.sh ? '✨ ' : ''}${sp.name} ${'★'.repeat(c.star || 1)}`, { color: R0.RAR[sp.r].color, size: 36, scale: 0.3 }); ranRoot.add(lbl);
    RAN.views.set(c.u, { c, g, lbl, zone: c.job && c.job.farm, key: `${c.s}:${c.star}`, x, z, tx: x, tz: z, wait: hatched ? 2 : Math.random() * 3, ph: Math.random() * 6, pop: hatched ? 0 : 1 });
  }
  const working = r.crits.filter((c) => c.job).length;
  if (RAN.jobsLbl) { const n = cachedSprite(working ? `👷 Job board · ${working} farmhand${working > 1 ? 's' : ''} at work (click)` : '👷 Job board · hire farmhands (click)', { color: '#fde68a', size: 44, scale: 0.85 }); RAN.jobsLbl.material = n.material; RAN.jobsLbl.scale.copy(n.scale); }
}
function ranSpot(zone) { const Z = zone && FARM_Z[zone]; if (Z) return [Z[0] + Math.random() * (Z[2] - Z[0]), Z[1] + Math.random() * (Z[3] - Z[1])];
  for (let i = 0; i < 20; i++) { const x = (Math.random() - 0.5) * (RAN.w - 4), z = -RAN.d / 2 + 3 + Math.random() * (RAN.d - 6); if ((x < -1 && z < 1.6) || (x > 2.5 && z < -0.5)) continue; if (!RAN.solid.some(([sx, sz, sr]) => Math.hypot(x - sx, z - sz) < sr + 0.8) && Math.abs(x) > 1.8) return [x, z]; } return [6, 0]; }
function enterRanchView(on) {
  if (on && !(S.me && S.me.ranchOpen)) return toast('🚧 The Critter Ranch is still being built.');
  if (on && S.map) toggleMap(false);
  if (on && S.inCas) enterCasView(false);
  if (on && (S.inMine || S.inBsm)) send({ t: 'leaveMine' });
  if (on !== !!S.inRanch) send({ t: on ? 'ranchEnter' : 'ranchLeave' });
  S.inRanch = on; ranRoot.visible = on; worldRoot.visible = !on && !S.inMine && !S.inBsm;
  for (const v of playerViews.values()) v.g.visible = !on;
  ranchHud().classList.toggle('hidden', !on); $('lb').classList.toggle('hidden', on || S.inMine || S.inBsm); $('minimapWrap').classList.toggle('hidden', on || S.inMine || S.inBsm);
  if (on) { buildRanch(); RAN.x = 0; RAN.y = RAN.d / 2 + 6; S.cam.yaw = 0; S.cam.look = -0.1; fpHand.visible = false; fpPick.visible = false; fpGun.visible = false; RAN.sig = ''; syncRanchCritters(); sfx('open'); ranchHudUpdate(true);
    FARM_V.sig = ''; syncFarm(true); const n = cachedSprite(`🌾 ${S.me.name}'s Farm`, { color: '#fef3c7', size: 44, scale: 0.6 }); RAN.sign.material = n.material; RAN.sign.scale.copy(n.scale); }
}
let _ranchHud = null;
function ranchHud() {
  if (_ranchHud) return _ranchHud;
  const go = (k) => () => ranchUI().openTab(k);
  _ranchHud = el('div', { id: 'ranchHud', class: 'panel hidden' }, el('div', { class: 'lh-t' }, '🌾 YOUR FARM'), el('div', { class: 'lh-e' }, '🪙 ', el('b', { id: 'ranTreats' }, '0')),
    el('div', { class: 'small', id: 'ranInfo' }, ''), el('div', { class: 'small muted', style: 'margin-top:4px' }, 'Seed to plant:'), el('div', { id: 'ranSeeds', class: 'ran-seeds' }),
    el('div', { class: 'lh-btns' }, el('button', { class: 'btn', onclick: go('farm') }, '🌾 Farm'), el('button', { class: 'btn', onclick: go('market') }, '🏪 Market'), el('button', { class: 'btn', onclick: go('workers') }, '👷 Workers'),
      el('button', { class: 'btn danger', onclick: () => action('ranch') }, '🚪 Leave (4)')),
    el('div', { class: 'small muted' }, 'Click a plot to plant, water and harvest. Click coops to collect. Load your cargo at the dock and haul it to the Capital.'));
  document.body.append(_ranchHud); return _ranchHud;
}
function ranchHudUpdate(force) {
  const now = performance.now(); if (!force && now - RAN.hudAt < 400) return; RAN.hudAt = now;
  const r = S.me && S.me.ranch, R0 = window.RANCH; if (!r) return;
  const fm = r.farm, F0 = window.FARM; if (!fm || !F0) return;
  $('ranTreats').textContent = fmt(Math.floor(r.treats)) + ' Farm Coins';
  const working = r.crits.filter((c) => c.job).length, V = F0.vehicleOf(fm);
  $('ranInfo').textContent = `🌾 Farm Lv ${fm.lv} (${Math.floor((fm.xp / F0.xpForLevel(fm.lv)) * 100)}%) · 🏚️ barn ${F0.countOf(fm.store)}/${F0.barnCap(fm)} · ${V.icon} cargo ${F0.countOf(fm.cargo)}/${V.cap} · 👷 ${working}/${R0.workerCap(r)}`;
  const pick = farmSeed(), key = pick + '|' + fm.lv + '|' + Math.floor(r.treats);
  if (RAN.seedK !== key) { RAN.seedK = key; const box2 = $('ranSeeds'); box2.innerHTML = '';
    for (const C of F0.CROPS) { const open = fm.lv >= C.lv; box2.append(el('button', { class: 'btn' + (C.id === pick ? ' primary' : ''), disabled: !open, title: open ? `${C.name}: 🪙 ${C.seed} a seed · ${C.grow}s watered (×2 dry) · ${C.yield} × ${F0.GOODS[C.id].price}` : `Farm level ${C.lv}`,
      onclick: () => { FARM_V.seed = C.id; RAN.seedK = ''; sfx('click'); ranchHudUpdate(true); } }, open ? `${C.icon} ${C.seed}` : '🔒')); } }
}
function ranchClick() {
  ndc.set(TAPN[0], TAPN[1]); raycaster.setFromCamera(ndc, camera);
  const targets = [...RAN.pick]; for (const v of RAN.views.values()) targets.push(v.g);
  const hit = raycaster.intersectObjects(targets, true).find((h) => !h.object.isSprite); if (!hit || hit.distance > 10) return;
  let o = hit.object; while (o && o.userData.act === undefined && o.userData.u === undefined && o.parent) o = o.parent;
  if (o.userData.u !== undefined) { const v = RAN.views.get(o.userData.u); if (v) { v.hop = 1; sfx('click'); } return ranchUI().openTab('pen', o.userData.u); }
  if (o.userData.act) { const a = o.userData.act; sfx('click'); if (a.startsWith('plot:') || a.startsWith('coop:') || ['buyplot', 'buyslot', 'load', 'stand'].includes(a)) farmAct(a); else ranchUI().openTab(a); }
}
function updateRanch(dt, now, t) {
  const me = S.me; if (!me) return; const V = S.vel || (S.vel = { x: 0, y: 0 }); let tvx = 0, tvy = 0;
  if (!modalKind && document.activeElement !== chatInput) {
    let f = 0, r = 0; [f, r] = moveFR();
    if (f || r) { const yaw = S.cam.yaw, vx = -Math.sin(yaw) * f + Math.cos(yaw) * r, vz = -Math.cos(yaw) * f - Math.sin(yaw) * r, l = Math.hypot(vx, vz), sp = 5.5 * (S.keys.shift ? 1.4 : 1) * moveK(); tvx = (vx / l) * sp; tvy = (vz / l) * sp; }
  }
  const acc = Math.min(1, dt * 14); V.x += (tvx - V.x) * acc; V.y += (tvy - V.y) * acc;
  /* inside the fence, or out through the gate onto the meadow in front */
  const inGate = Math.abs(RAN.x) < 1.6, nx = RAN.x + V.x * dt, ny = RAN.y + V.y * dt;
  RAN.x = Math.max(-RAN.w / 2 + 0.6, Math.min(RAN.w / 2 - 0.6, nx));
  if (ny > RAN.d / 2 - 0.5 && !inGate && RAN.y <= RAN.d / 2 - 0.5) RAN.y = RAN.d / 2 - 0.5; else if (ny < RAN.d / 2 + 0.5 && !inGate && RAN.y >= RAN.d / 2 + 0.5) RAN.y = RAN.d / 2 + 0.5; else RAN.y = Math.max(-RAN.d / 2 + 0.6, Math.min(RAN.d / 2 + 12, ny));
  if (RAN.y > RAN.d / 2) RAN.x = Math.max(-14, Math.min(14, RAN.x));
  for (const [ox, oz, orad] of RAN.solid) { const d = Math.hypot(RAN.x - ox, RAN.y - oz); if (d < orad) { const k = d || 1; RAN.x = ox + ((RAN.x - ox) / k) * orad; RAN.y = oz + ((RAN.y - oz) / k) * orad; } }
  const spd = Math.hypot(V.x, V.y); RAN.walk += spd * dt * 1.6; if (spd > 0.5) footsteps(spd * dt, S.keys.shift);
  setFov(74); camera.position.set(RAN_ORIGIN.x + RAN.x, 1.65 + Math.abs(Math.sin(RAN.walk)) * 0.04 * Math.min(1, spd / 4), RAN_ORIGIN.z + RAN.y); camera.rotation.set(S.cam.look, S.cam.yaw, 0, 'YXZ'); if (myView) myView.g.visible = false;
  { const ch = $('crosshair'), hide = !!modalKind; if (ch.classList.contains('hidden') !== hide) ch.classList.toggle('hidden', hide); }
  syncRanchCritters(); ranchHudUpdate(); if (now - FARM_V.at > 250) { FARM_V.at = now; syncFarm(); } animateFarm(dt, t);
  if (RAN.egg) { RAN.egg.rotation.z = Math.sin(t * 2.2) * 0.08; RAN.egg.rotation.y += dt * 0.5; }
  /* critters wander: pick a spot, walk there (hop / waddle / flutter by shape), idle, repeat; they keep clear of the player */
  const R0 = window.RANCH;
  for (const v of RAN.views.values()) {
    const sp = R0.SPECIES[v.c.s], shape = sp ? sp.shape : '', fl = v.g.userData.float || 0;
    if (v.pop < 1) { v.pop = Math.min(1, v.pop + dt * 1.6); }
    if (v.wait > 0) v.wait -= dt;
    else { const dx = v.tx - v.x, dz = v.tz - v.z, d = Math.hypot(dx, dz);
      if (d < 0.15) { v.wait = 1.5 + Math.random() * 4; [v.tx, v.tz] = !v.zone && Math.random() < 0.25 ? [RAN_SPOTS.pen[0] + (Math.random() - 0.5) * 3, RAN_SPOTS.pen[1] + 1.2 + Math.random()] : ranSpot(v.zone); }
      else { const sp2 = (shape === 'golem' ? 0.7 : shape === 'wyrm' ? 1.1 : 1.3) * dt; v.x += (dx / d) * Math.min(d, sp2); v.z += (dz / d) * Math.min(d, sp2); const want = Math.atan2(dx, dz); let dr = want - v.g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); v.g.rotation.y += dr * Math.min(1, dt * 6); } }
    const pd = Math.hypot(v.x - RAN.x, v.z - RAN.y); if (pd < 1.1) { v.x += ((v.x - RAN.x) / (pd || 1)) * dt * 2; v.z += ((v.z - RAN.y) / (pd || 1)) * dt * 2; }
    v.ph += dt * (v.wait > 0 ? 2 : 9); const moving = v.wait <= 0;
    let y = fl + (fl ? Math.sin(v.ph * 0.5) * 0.12 : 0);
    if (shape === 'bun' || shape === 'toad') y += moving ? Math.abs(Math.sin(v.ph)) * 0.35 : 0; else if (moving) y += Math.abs(Math.sin(v.ph)) * 0.05;
    if (v.hop) { v.hop = Math.max(0, v.hop - dt * 2.2); y += Math.sin(v.hop * Math.PI) * 0.6; }
    v.g.position.set(v.x, y, v.z); const sc = v.g.userData.base || (v.g.userData.base = v.g.scale.x); v.g.scale.setScalar(sc * (0.2 + 0.8 * v.pop) * (1 + (moving ? 0 : Math.sin(v.ph) * 0.03)));
    for (const ch of v.g.children) { if (ch.userData.wing) ch.rotation.z = ch.userData.wing * Math.sin(v.ph * 2.5) * 0.6; if (ch.userData.seg) ch.position.x = Math.sin(v.ph * 0.8 - ch.userData.seg) * 0.12; if (ch.userData.spark !== undefined) { const a = t * 2 + ch.userData.spark * 1.57; ch.position.set(Math.cos(a) * 0.6, 0.9 + Math.sin(a * 1.3) * 0.25, Math.sin(a) * 0.6); } }
    v.lbl.position.set(v.x, y + 1.55 * sc, v.z); v.lbl.visible = pd < 12;
  }
}
// =====================================================================
// 🌾 THE FARM inside the Ranch place: plots, crops, coops, the stand, the loading dock (rules: shared/farm.js = window.FARM)
// =====================================================================
const FARM_Z = { field: [-15.4, -11.2, -1.6, 1.0], coop: [3, -11.6, 15.8, -0.9], stand: [4.5, 14.5, 9, 18.5] };   /* x0, z0, x1, z1 (critter work zones) */
const plotPos = (i) => [-14.4 + (i % 6) * 2.4, -10 + Math.floor(i / 6) * 2.4];
const slotPos = (i) => [4.6 + (i % 4) * 3.4, -9.8 + Math.floor(i / 4) * 3.6];
const FARM_V = { plots: [], slots: [], plotGhost: null, slotGhost: null, at: 0, sig: '', seed: null, standLbl: null, dockLbl: null, dockVeh: null };
/* merge a little group into one mesh per material, so 30 plots of wheat cost ~60 draw calls, not ~600 */
function mergeByMat(g) {
  g.updateMatrixWorld(true); const by = new Map();
  g.traverse((o) => { if (!o.isMesh) return; const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k); if (!geo.attributes.uv) return; (by.get(o.material) || by.set(o.material, []).get(o.material)).push(geo); });
  const out = new THREE.Group();
  for (const [mat, list] of by) { const geo = mergeGeometries(list); for (const q of list) q.dispose(); if (!geo) continue; geo.userData.keep = true; const m = new THREE.Mesh(geo, keep(mat)); m.castShadow = true; m.receiveShadow = true; out.add(m); }
  return out;
}
const _cropTpl = new Map();
function cropMesh(id) {
  if (_cropTpl.has(id)) return _cropTpl.get(id).clone();
  const g = new THREE.Group(), C = window.FARM.cropById(id); if (!C) return g;
  const leaf = ranMat('#4ade80'), leaf2 = ranMat('#16a34a'), col = ranMat(C.color), stem = ranMat('#a16207');
  const add = (geo, mat, x, y, z, rx = 0, rz = 0, s = [1, 1, 1]) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.scale.set(...s); g.add(m); return m; };
  const grid = []; for (const x of [-0.55, 0, 0.55]) for (const z of [-0.55, 0, 0.55]) grid.push([x + (G.hash2(x * 9, z * 9, 3) - 0.5) * 0.15, z + (G.hash2(z * 9, x * 9, 4) - 0.5) * 0.15]);
  switch (id) {
    case 'wheat': for (const [x, z] of grid) for (const k of [-1, 1]) { add(new THREE.CylinderGeometry(0.018, 0.022, 0.75, 4), stem, x + k * 0.08, 0.37, z, k * 0.08, x * 0.15); add(new THREE.CapsuleGeometry(0.045, 0.17, 2, 6), col, x + k * 0.1, 0.82, z, k * 0.08, x * 0.15); } break;
    case 'carrot': for (const [x, z] of grid) { add(new THREE.ConeGeometry(0.075, 0.22, 7), col, x, 0.06, z, Math.PI); for (const k of [-1, 0, 1]) add(new THREE.ConeGeometry(0.045, 0.38, 5), leaf, x + k * 0.05, 0.3, z, 0, k * 0.35); } break;
    case 'tomato': for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) { add(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 4), stem, x, 0.45, z); add(new THREE.SphereGeometry(0.3, 8, 6), leaf2, x, 0.5, z, 0, 0, [1, 1.2, 1]); for (let k = 0; k < 5; k++) add(new THREE.SphereGeometry(0.075, 8, 6), col, x + Math.cos(k * 1.3) * 0.27, 0.35 + (k % 3) * 0.14, z + Math.sin(k * 1.3) * 0.27); } break;
    case 'corn': for (const [x, z] of grid) { add(new THREE.CylinderGeometry(0.035, 0.05, 1.4, 5), leaf2, x, 0.7, z); add(new THREE.CapsuleGeometry(0.06, 0.2, 2, 6), col, x + 0.07, 0.85, z, 0, -0.35); for (const k of [-1, 1]) add(new THREE.ConeGeometry(0.05, 0.6, 3), leaf, x + k * 0.12, 0.6, z, 0, k * 0.8); } break;
    case 'pumpkin': for (const [x, z] of [[-0.4, -0.35], [0.42, 0.25], [-0.2, 0.5]]) { add(new THREE.SphereGeometry(0.32, 12, 8), col, x, 0.22, z, 0, 0, [1, 0.72, 1]); add(new THREE.CylinderGeometry(0.03, 0.045, 0.14, 5), ranMat('#65a30d'), x, 0.5, z); }
      for (const [x, z] of grid) add(new THREE.SphereGeometry(0.16, 6, 4), leaf, x, 0.06, z, 0, 0, [1.2, 0.3, 1.2]); break;
    case 'strawberry': for (const [x, z] of grid) { add(new THREE.SphereGeometry(0.17, 7, 5), leaf, x, 0.12, z, 0, 0, [1, 0.7, 1]); add(new THREE.ConeGeometry(0.065, 0.14, 7), col, x + 0.1, 0.1, z + 0.07, Math.PI); add(new THREE.ConeGeometry(0.06, 0.13, 7), col, x - 0.09, 0.09, z - 0.05, Math.PI); } break;
    case 'melon': for (const [x, z] of [[-0.35, -0.3], [0.38, 0.32]]) add(new THREE.SphereGeometry(0.36, 14, 10), ranMat(C.color, { metal: 0.55, rough: 0.3, emissive: '#a16207', ei: 0.35 }), x, 0.3, z, 0, 0, [1.15, 0.88, 1]);
      for (const [x, z] of grid) add(new THREE.SphereGeometry(0.16, 6, 4), leaf2, x, 0.06, z, 0, 0, [1.2, 0.3, 1.2]); break;
  }
  const t = mergeByMat(g); _cropTpl.set(id, t); return t.clone();
}
const _animTpl = new Map();
function animalMesh(id) {
  if (_animTpl.has(id)) return _animTpl.get(id).clone();
  const g = new THREE.Group(), A = window.FARM.animalById(id), body = ranMat(A.color), dark = ranMat('#1f2937'), pink = ranMat('#f9a8d4'), orange = ranMat('#f59e0b'), red = ranMat('#dc2626');
  const add = (geo, mat, x, y, z, s = [1, 1, 1], rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(...s); m.rotation.z = rz; g.add(m); return m; };
  const S = (r) => new THREE.SphereGeometry(r, 10, 8);
  if (id === 'chicken' || id === 'duck') { add(S(0.2), body, 0, 0.25, 0, [1.25, 1, 1]); add(S(0.12), body, 0.2, 0.42, 0); add(new THREE.ConeGeometry(0.04, 0.1, 6), orange, 0.33, 0.42, 0, [1, id === 'duck' ? 0.6 : 1, id === 'duck' ? 1.8 : 1], -Math.PI / 2); if (id === 'chicken') add(S(0.05), red, 0.2, 0.55, 0, [1.4, 1, 0.5]); for (const s of [-1, 1]) add(S(0.025), dark, 0.28, 0.46, s * 0.07); for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 4), orange, 0, 0.06, s * 0.07); }
  else { const big = id === 'cow' ? 1.35 : 1, sheep = id === 'sheep';
    add(sheep ? new THREE.IcosahedronGeometry(0.32, 1) : S(0.3), body, 0, 0.5 * big, 0, [1.5 * big, 1 * big, 1 * big]); add(S(0.16 * big), sheep ? dark : body, 0.5 * big, 0.62 * big, 0, [1.2, 1, 1]);
    for (const [x, z] of [[0.28, 0.16], [0.28, -0.16], [-0.28, 0.16], [-0.28, -0.16]]) add(new THREE.CylinderGeometry(0.045 * big, 0.04 * big, 0.32 * big, 5), sheep ? dark : body, x * big, 0.16 * big, z * big);
    if (id === 'cow') { add(S(0.09), pink, 0.72 * big, 0.55 * big, 0, [0.8, 0.8, 1.4]); for (const [x, y, z] of [[0, 0.75, 0.25], [-0.2, 0.62, -0.27], [0.15, 0.58, 0.28]]) add(S(0.11), dark, x * big, y * big, z * big, [1.2, 0.8, 0.3]); }
    if (id === 'goat') for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.03, 0.18, 5), ranMat('#78716c'), 0.5, 0.82, s * 0.07, [1, 1, 1], 0.4);
    for (const s of [-1, 1]) add(S(0.025), sheep ? ranMat('#ffffff') : dark, 0.62 * big, 0.68 * big, s * 0.08); }
  const t = mergeByMat(g); _animTpl.set(id, t); return t.clone();
}
const COOP_COL = { chicken: '#b91c1c', duck: '#1d4ed8', goat: '#a16207', cow: '#7f1d1d', sheep: '#15803d' };
function buildFarmScene() {
  const add = (o, act) => { ranRoot.add(o); if (act) { o.userData.act = act; RAN.pick.push(o); } return o; };
  const at = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };
  const D = RAN.d, wood = texDetail(new THREE.MeshStandardMaterial({ color: '#8b5a2b', roughness: 0.8 }), 'wood', { tri: true });
  /* field and coop areas: a dirt bed and a gravel yard (decals, 2 cm and 3 cm above the paddock) */
  const bed = add(new THREE.Mesh(new THREE.PlaneGeometry(15, 13), decalOf(std('#6b4a2b', { rough: 1 })))); bed.rotation.x = -Math.PI / 2; bed.position.set(-8.4, 0.04, -4.8);
  const yard = add(new THREE.Mesh(new THREE.PlaneGeometry(13.6, 11.4), decalOf(std('#a8a29e', { rough: 1 })))); yard.rotation.x = -Math.PI / 2; yard.position.set(9.7, 0.045, -6.2);
  RAN.fieldLbl = cachedSprite('🌾 Fields', { color: '#fde68a', size: 44, scale: 0.8 }); RAN.fieldLbl.position.set(-8.4, 3.2, 1.6); ranRoot.add(RAN.fieldLbl);
  const cl = cachedSprite('🐔 Coops', { color: '#fde68a', size: 44, scale: 0.8 }); cl.position.set(9.7, 3.6, -0.2); ranRoot.add(cl);
  /* 🏪 roadside stand outside the gate (sell here for half price) */
  { const sx = 6.8, sz = D / 2 + 4.2;
    add(at(new THREE.Mesh(box(3, 1, 1.2), wood), sx, 0.5, sz), 'stand');
    add(at(new THREE.Mesh(box(3.2, 0.08, 1.35), std('#e7c9a0', { rough: 0.7 })), sx, 1.04, sz), 'stand');
    for (const [x, z] of [[-1.5, -0.55], [1.5, -0.55], [-1.5, 0.55], [1.5, 0.55]]) add(at(new THREE.Mesh(cyl(0.06, 0.06, 2.6, 6), wood), sx + x, 1.3, sz + z));
    const awn = (() => { const t = TEX.awning.clone(); t.repeat.set(3, 1); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, side: THREE.DoubleSide }); })();
    const aw = add(at(new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.6), awn), sx, 2.65, sz + 0.1), 'stand'); aw.rotation.x = -Math.PI / 2 + 0.3;
    FARM_V.standGoods = new THREE.Group(); FARM_V.standGoods.position.set(sx, 1.08, sz); ranRoot.add(FARM_V.standGoods);
    FARM_V.standLbl = cachedSprite('🏪 Roadside Stand · sell here (half price)', { color: '#fde68a', size: 44, scale: 0.8 }); FARM_V.standLbl.position.set(sx, 3.4, sz); ranRoot.add(FARM_V.standLbl);
    RAN.solid.push([sx - 0.9, sz, 1.0], [sx + 0.9, sz, 1.0]); }
  /* 🚚 loading dock: your vehicle parks here; click it to load the barn into it */
  { const dx = -6.8, dz = D / 2 + 4.2;
    const pad = add(new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3), decalOf(std('#57534e', { rough: 0.9 })))); pad.rotation.x = -Math.PI / 2; pad.position.set(dx, 0.05, dz);
    FARM_V.dock = new THREE.Group(); FARM_V.dock.position.set(dx, 0, dz); FARM_V.dock.rotation.y = Math.PI / 2; ranRoot.add(FARM_V.dock); FARM_V.dock.userData.act = 'load'; RAN.pick.push(FARM_V.dock);
    FARM_V.dockLbl = cachedSprite('🚚 Loading dock · load your cargo (click)', { color: '#fde68a', size: 44, scale: 0.8 }); FARM_V.dockLbl.position.set(dx, 3.2, dz); ranRoot.add(FARM_V.dockLbl);
    RAN.solid.push([dx, dz, 1.3]);
    const sign = cachedSprite('🎪 To the Capital market → leave with a load (4)', { color: '#bbf7d0', size: 40, scale: 0.7 }); sign.position.set(0, 2.2, D / 2 + 11); ranRoot.add(sign); }
}
/* bring plots / coops / stand / dock in line with the farm state (cheap: rebuilt only when something changes) */
function syncFarm(force) {
  const r = S.me && S.me.ranch, fm = r && r.farm, F0 = window.FARM; if (!fm || !F0) return;
  const now = Date.now();
  /* plots */
  for (let i = 0; i < F0.PLOTS_MAX; i++) {
    const P = fm.plots[i], v = FARM_V.plots[i], [x, z] = plotPos(i);
    if (!P) { if (v) { ranRoot.remove(v.g); FARM_V.plots[i] = null; } continue; }
    let w = v; if (!w) {
      const g = new THREE.Group(); g.position.set(x, 0, z); ranRoot.add(g);
      const soil = new THREE.Mesh(box(2.05, 0.12, 2.05), std('#7c5a3a', { rough: 1 })); soil.position.y = 0.06; soil.receiveShadow = true; g.add(soil);
      for (let k = 0; k < 3; k++) { const fur = new THREE.Mesh(box(1.8, 0.05, 0.12), std('#5b3f26', { rough: 1 })); fur.position.set(0, 0.137, -0.6 + k * 0.6); g.add(fur); }
      g.userData.act = 'plot:' + i; RAN.pick.push(g);
      w = FARM_V.plots[i] = { g, soil, crop: null, cid: null, ring: null, lbl: null };
    }
    const prog = F0.progressAt(P, now, r), ready = P.c && prog >= 1;
    w.soil.material = std(P.w && P.c ? '#4a3220' : '#7c5a3a', { rough: P.w && P.c ? 0.55 : 1 });
    if (P.c !== w.cid) { if (w.crop) { w.g.remove(w.crop); w.crop = null; } w.cid = P.c; if (P.c) { w.crop = cropMesh(P.c); w.crop.position.y = 0.16; w.g.add(w.crop); } }
    if (w.crop) { const s = 0.25 + 0.75 * Math.min(1, prog); w.crop.scale.set(0.9 + 0.1 * s, s, 0.9 + 0.1 * s); }
    if (ready && !w.ring) { w.ring = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.2, 32), glowDecal('#fde047', 1.8)); w.ring.rotation.x = -Math.PI / 2; w.ring.position.y = 0.15; w.g.add(w.ring); }
    else if (!ready && w.ring) { w.g.remove(w.ring); w.ring = null; }
    const txt = !P.c ? '➕ plant' : ready ? `✅ ${F0.cropById(P.c).icon} ready` : `${F0.cropById(P.c).icon} ${Math.floor(prog * 100)}%${P.w ? '' : ' 💧?'}`;
    if (w.lblT !== txt) { w.lblT = txt; if (w.lbl) w.g.remove(w.lbl); w.lbl = cachedSprite(txt, { color: ready ? '#fde047' : !P.c ? '#cbd5e1' : '#bbf7d0', size: 36, scale: 0.32 }); w.lbl.position.y = 1.35; w.g.add(w.lbl); }
  }
  /* the next plot for sale: a pegged-out outline with its price */
  { const n = fm.plots.length, cost = n < F0.PLOTS_MAX ? F0.plotCost(n) : 0, key = n + '|' + cost;
    if (FARM_V.plotGhostK !== key) { FARM_V.plotGhostK = key; if (FARM_V.plotGhost) { ranRoot.remove(FARM_V.plotGhost); RAN.pick = RAN.pick.filter((o) => o !== FARM_V.plotGhost); FARM_V.plotGhost = null; }
      if (n < F0.PLOTS_MAX) { const [x, z] = plotPos(n), g = new THREE.Group(); g.position.set(x, 0, z);
        const fr = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.05, 4, 1), glowDecal('#86efac', 1.2)); fr.rotation.set(-Math.PI / 2, 0, Math.PI / 4); fr.scale.setScalar(1.41); fr.position.y = 0.06; g.add(fr);
        const lb = cachedSprite(`🛒 New plot · 🪙 ${fmt(cost)}`, { color: '#86efac', size: 36, scale: 0.34 }); lb.position.y = 0.9; g.add(lb);
        g.userData.act = 'buyplot'; ranRoot.add(g); RAN.pick.push(g); FARM_V.plotGhost = g; } } }
  /* coops */
  for (let i = 0; i < F0.SLOTS_MAX; i++) {
    const S0 = fm.slots[i], v = FARM_V.slots[i], [x, z] = slotPos(i);
    if (!S0) { if (v) { ranRoot.remove(v.g); FARM_V.slots[i] = null; } continue; }
    let w = v; if (!w) { const g = new THREE.Group(); g.position.set(x, 0, z); ranRoot.add(g); g.userData.act = 'coop:' + i; RAN.pick.push(g); w = FARM_V.slots[i] = { g, a: undefined, house: null, pets: [], lbl: null }; }
    if (S0.a !== w.a) {
      w.a = S0.a; if (w.house) w.g.remove(w.house); for (const p of w.pets) w.g.remove(p.m); w.pets = [];
      const h = new THREE.Group();
      if (S0.a) { const col = COOP_COL[S0.a] || '#b91c1c';
        const walls = new THREE.Mesh(box(1.5, 1.0, 1.2), texDetail(new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 }), 'wood', { tri: true })); walls.position.set(-0.7, 0.5, -0.7); walls.castShadow = true; h.add(walls);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.6, 4), std('#3f3f46', { rough: 0.7 })); roof.position.set(-0.7, 1.3, -0.7); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 0.85); h.add(roof);
        const door = new THREE.Mesh(box(0.4, 0.55, 0.04), std('#1f2937')); door.position.set(-0.4, 0.3, -0.08); h.add(door);
        for (const [px, pz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5], [0, 1.5], [0, -1.5], [-1.5, 0], [1.5, 0]]) { const p = new THREE.Mesh(box(0.08, 0.6, 0.08), std('#a16207', { rough: 0.9 })); p.position.set(px, 0.3, pz); h.add(p); }
        for (const [px, pz, w2, d2] of [[0, -1.5, 3, 0.04], [0, 1.5, 3, 0.04], [-1.5, 0, 0.04, 3], [1.5, 0, 0.04, 3]]) { const rl = new THREE.Mesh(box(w2, 0.06, d2), std('#ca8a04', { rough: 0.9 })); rl.position.set(px, 0.45, pz); h.add(rl); }
        const nPets = S0.a === 'cow' || S0.a === 'sheep' ? 2 : 3;
        for (let k = 0; k < nPets; k++) { const m = animalMesh(S0.a); m.scale.setScalar(S0.a === 'chicken' || S0.a === 'duck' ? 1 : 0.8); w.g.add(m); w.pets.push({ m, x: 0.3 + k * 0.3, z: 0.2 + k * 0.25, tx: 0, tz: 0, wait: Math.random() * 2, ph: Math.random() * 6 }); }
      } else {
        const pad = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.35, 4, 1), glowDecal('#fbbf24', 1)); pad.rotation.set(-Math.PI / 2, 0, Math.PI / 4); pad.scale.setScalar(1.41); pad.position.y = 0.07; h.add(pad);
      }
      w.house = h; w.g.add(h);
    }
    const A = S0.a && F0.animalById(S0.a), n = A ? F0.coopCount(S0, now) : 0, txt = A ? `${A.icon} ${F0.GOODS[A.good].icon} ${n}/${A.cap}` : '🐣 Empty coop · buy animals (click)';
    if (w.lblT !== txt) { w.lblT = txt; if (w.lbl) w.g.remove(w.lbl); w.lbl = cachedSprite(txt, { color: A ? (n >= A.cap ? '#fde047' : '#e2e8f0') : '#fbbf24', size: 36, scale: 0.34 }); w.lbl.position.set(0, 2.0, 0); w.g.add(w.lbl); }
  }
  { const n = fm.slots.length, cost = n < F0.SLOTS_MAX ? F0.slotCost(n) : 0, key = n + '|' + cost;
    if (FARM_V.slotGhostK !== key) { FARM_V.slotGhostK = key; if (FARM_V.slotGhost) { ranRoot.remove(FARM_V.slotGhost); RAN.pick = RAN.pick.filter((o) => o !== FARM_V.slotGhost); FARM_V.slotGhost = null; }
      if (n < F0.SLOTS_MAX) { const [x, z] = slotPos(n), g = new THREE.Group(); g.position.set(x, 0, z);
        const fr = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.32, 4, 1), glowDecal('#86efac', 1.2)); fr.rotation.set(-Math.PI / 2, 0, Math.PI / 4); fr.scale.setScalar(1.41); fr.position.y = 0.065; g.add(fr);
        const lb = cachedSprite(`🛒 New coop · 🪙 ${fmt(cost)}`, { color: '#86efac', size: 36, scale: 0.34 }); lb.position.y = 0.9; g.add(lb);
        g.userData.act = 'buyslot'; ranRoot.add(g); RAN.pick.push(g); FARM_V.slotGhost = g; } } }
  /* the stand shows a few of your best goods; the dock shows your vehicle with its load */
  { const top = F0.GOOD_IDS.filter((id) => fm.store[id] > 0).sort((a, b) => F0.GOODS[b].price - F0.GOODS[a].price).slice(0, 4), key = top.join(',');
    if (FARM_V.standK !== key) { FARM_V.standK = key; for (const o of [...FARM_V.standGoods.children]) FARM_V.standGoods.remove(o);
      top.forEach((id, k) => { const sp = cachedSprite(F0.GOODS[id].icon, { size: 64, scale: 0.42 }); sp.position.set(-1.1 + k * 0.73, 0.28, 0); FARM_V.standGoods.add(sp); }); } }
  { const load = F0.countOf(fm.cargo), V = F0.vehicleOf(fm), key = fm.veh + '|' + Math.round((load / V.cap) * 6);
    if (FARM_V.dockK !== key) { FARM_V.dockK = key; for (const o of [...FARM_V.dock.children]) FARM_V.dock.remove(o); const vm = fm.veh ? vehicleMesh(fm.veh, Math.round((load / V.cap) * 6)) : null;
      if (vm) FARM_V.dock.add(vm); else { const c = new THREE.Mesh(box(0.6, 0.45, 0.6), std('#b7791f', { rough: 0.85 })); c.position.y = 0.23; FARM_V.dock.add(c); } }
    const txt = `🚚 ${V.icon} ${V.name} · cargo ${load}/${V.cap} · click to load`; if (FARM_V.dockT !== txt) { FARM_V.dockT = txt; const n2 = cachedSprite(txt, { color: '#fde68a', size: 44, scale: 0.8 }); FARM_V.dockLbl.material = n2.material; FARM_V.dockLbl.scale.copy(n2.scale); } }
}
/* the farm's moving bits: animals potter about their yards, ripe crops sway */
function animateFarm(dt, t) {
  for (const w of FARM_V.slots) if (w) for (const p of w.pets) {
    if (p.wait > 0) p.wait -= dt; else { const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz); if (d < 0.08) { p.wait = 1 + Math.random() * 3; p.tx = -0.2 + Math.random() * 1.5; p.tz = -0.2 + Math.random() * 1.5; } else { p.x += (dx / d) * dt * 0.5; p.z += (dz / d) * dt * 0.5; p.m.rotation.y = Math.atan2(-dz, dx); } }
    p.ph += dt * 6; p.m.position.set(p.x, p.wait > 0 ? 0 : Math.abs(Math.sin(p.ph)) * 0.05, p.z);
  }
  for (const w of FARM_V.plots) if (w && w.ring && w.crop) w.crop.rotation.z = Math.sin(t * 2 + w.g.position.x) * 0.04;
}
/* what clicking a plot / coop does, decided here and checked again by the server */
function farmAct(act) {
  const r = S.me && S.me.ranch, fm = r && r.farm, F0 = window.FARM; if (!fm) return;
  if (act === 'buyplot') return send({ t: 'farmBuy', what: 'plot' });
  if (act === 'buyslot') return send({ t: 'farmBuy', what: 'slot' });
  if (act === 'load') return send({ t: 'farmLoad' });
  if (act === 'stand') return ranchUI().openTab('market');
  if (act.startsWith('plot:')) {
    const i = +act.slice(5), P = fm.plots[i]; if (!P) return;
    if (!P.c) { const seed = farmSeed(); if (!seed) return toast('Pick a seed in the farm panel (top right).', 'err'); return send({ t: 'farmPlant', i, crop: seed }); }
    const prog = F0.progressAt(P, Date.now(), r); if (prog >= 1) return send({ t: 'farmHarvest', i });
    if (!P.w) return send({ t: 'farmWater', i });
    const left = (1 - prog) * F0.growSecs(P, r); return toast(`${F0.cropById(P.c).icon} ${Math.floor(prog * 100)}% grown · about ${left >= 60 ? Math.ceil(left / 60) + ' min' : Math.ceil(left) + ' s'} left`);
  }
  if (act.startsWith('coop:')) { const i = +act.slice(5), S0 = fm.slots[i]; if (!S0) return; if (!S0.a) return ranchUI().openTab('farm'); return send({ t: 'farmCollect', i }); }
}
/* the seed you plant with a click: your pick, or the best one you can afford */
function farmSeed() {
  const r = S.me && S.me.ranch, fm = r && r.farm, F0 = window.FARM; if (!fm) return null;
  const ok = (C) => C && fm.lv >= C.lv && (r.treats || 0) >= C.seed;
  if (FARM_V.seed && ok(F0.cropById(FARM_V.seed))) return FARM_V.seed;
  const best = F0.CROPS.filter(ok).pop(); return best ? best.id : null;
}
// 🚚 vehicles: built facing +X around the player (k = tier 1..5, crates = 0..6 loaded crates)
const VEH_SEAT = [0, 0, 0, 0.45, 0.55, 0.95];
function vehicleMesh(k, crates) {
  const g = new THREE.Group(), add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  const tire = std('#18181b', { rough: 0.8 }), hub = std('#d4d4d8', { metal: 0.8, rough: 0.3 }), crate = std('#b7791f', { rough: 0.85 }), wood = std('#8b5a2b', { rough: 0.85 });
  const wheel = (x, y, z, r, w = 0.18) => { add(cyl(r, r, w, 16), tire, x, y, z, Math.PI / 2); add(cyl(r * 0.5, r * 0.5, w + 0.02, 10), hub, x, y, z, Math.PI / 2); };
  const load = (spots, y0) => { for (let i = 0; i < Math.min(crates, spots.length); i++) { const [x, z, yy] = spots[i]; add(box(0.42, 0.34, 0.42), crate, x, y0 + (yy || 0) + 0.17, z, 0, i * 0.4); } };
  if (k === 1) { const c = std('#16a34a', { metal: 0.3, rough: 0.5 }); add(box(0.8, 0.3, 0.6), c, 0.85, 0.5, 0); wheel(1.3, 0.2, 0, 0.2, 0.1); for (const s of [-1, 1]) add(cyl(0.025, 0.025, 0.9, 6), wood, 0.55, 0.55, s * 0.28, 0, 0, Math.PI / 2 - 0.25); load([[0.85, 0], [0.75, 0.05, 0.3]], 0.5); }
  else if (k === 2) { add(box(1.3, 0.12, 1.0), wood, -1.15, 0.6, 0); for (const s of [-1, 1]) add(box(1.3, 0.3, 0.06), wood, -1.15, 0.78, s * 0.5); wheel(-1.15, 0.45, 0.62, 0.45, 0.1); wheel(-1.15, 0.45, -0.62, 0.45, 0.1); for (const s of [-1, 1]) add(cyl(0.025, 0.025, 1.1, 6), wood, -0.3, 0.75, s * 0.3, 0, 0, Math.PI / 2); load([[-1.4, -0.22], [-1.4, 0.22], [-0.95, -0.22], [-0.95, 0.22], [-1.2, 0, 0.34], [-1.15, 0.2, 0.34]], 0.66); }
  else if (k === 3) { const c = std('#dc2626', { metal: 0.4, rough: 0.4 }); add(box(1.5, 0.35, 0.75), c, 0, 0.55, 0); add(box(0.5, 0.25, 0.6), std('#1f2937'), -0.1, 0.8, 0); add(cyl(0.025, 0.025, 0.8, 6), hub, 0.55, 1.0, 0, Math.PI / 2); for (const [x, z] of [[0.55, 0.5], [0.55, -0.5], [-0.55, 0.5], [-0.55, -0.5]]) wheel(x, 0.3, z, 0.3, 0.22); add(box(0.7, 0.05, 0.8), hub, -0.6, 0.82, 0); load([[-0.6, -0.2], [-0.6, 0.2], [-0.6, 0, 0.34]], 0.84); }
  else if (k === 4) { const c = std('#2563eb', { metal: 0.45, rough: 0.35 }), glass = std('#bae6fd', { metal: 0.2, rough: 0.1, opacity: 0.55 });
    add(box(1.2, 0.95, 1.6), c, 0.35, 1.05, 0); add(box(0.9, 0.55, 1.6), c, 1.35, 0.8, 0); add(box(0.04, 0.5, 1.4), glass, 0.96, 1.3, 0); add(box(2.1, 0.12, 1.7), c, -1.3, 0.6, 0); for (const s of [-1, 1]) add(box(2.1, 0.45, 0.07), c, -1.3, 0.85, s * 0.82); add(box(0.07, 0.45, 1.7), c, -2.32, 0.85, 0);
    for (const [x, z] of [[1.3, 0.78], [1.3, -0.78], [-1.4, 0.78], [-1.4, -0.78]]) wheel(x, 0.4, z, 0.4, 0.26); for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.08, 8, 6), glow('#fef9c3', 2), 1.81, 0.85, s * 0.6);
    load([[-0.7, -0.4], [-0.7, 0.4], [-1.25, -0.4], [-1.25, 0.4], [-1.8, -0.4], [-1.8, 0.4]], 0.66); }
  else if (k === 5) { const c = std('#15803d', { metal: 0.4, rough: 0.4 }), y = std('#facc15', { metal: 0.4, rough: 0.4 });
    add(box(1.7, 0.7, 0.9), c, 0.6, 1.0, 0); wheel(-0.2, 0.7, 0.75, 0.7, 0.4); wheel(-0.2, 0.7, -0.75, 0.7, 0.4); wheel(1.3, 0.42, 0.6, 0.42, 0.25); wheel(1.3, 0.42, -0.6, 0.42, 0.25);
    for (const [x, z] of [[-0.55, 0.45], [-0.55, -0.45], [0.35, 0.45], [0.35, -0.45]]) add(box(0.06, 1.2, 0.06), std('#1f2937'), x, 1.85, z); add(box(1.05, 0.08, 1.0), c, -0.1, 2.48, 0); add(cyl(0.06, 0.06, 0.6, 8), std('#3f3f46'), 1.0, 1.65, 0.25);
    add(box(2.6, 0.15, 1.6), y, -2.6, 0.75, 0); for (const s of [-1, 1]) add(box(2.6, 0.4, 0.06), y, -2.6, 1.0, s * 0.78); wheel(-2.6, 0.4, 0.9, 0.4, 0.22); wheel(-2.6, 0.4, -0.9, 0.4, 0.22); add(cyl(0.04, 0.04, 0.9, 6), std('#3f3f46'), -1.0, 0.75, 0, 0, 0, Math.PI / 2);
    load([[-1.8, -0.4], [-1.8, 0.4], [-2.45, -0.4], [-2.45, 0.4], [-3.1, -0.4], [-3.1, 0.4]], 0.83); }
  return g;
}
/* the world: hauling cargo on the ground puts you in your best vehicle (same rule as the server's haulVeh) */
function myHaul() {
  const fm = S.me && S.me.ranch && S.me.ranch.farm, F0 = window.FARM; if (!fm || !F0 || S.inMine || S.inBsm || S.inRanch || S.inCas || S.f || !(fm.veh > 0)) return { k: 0, cg: 0 };
  const n = F0.countOf(fm.cargo); if (!n) return { k: 0, cg: 0 }; return { k: fm.veh, cg: Math.min(1, n / F0.vehicleOf(fm).cap) };
}
const haulMult = () => { const h = myHaul(); return h.k ? window.FARM.VEHICLES[h.k].speed : 1; };
let _haulChip = null, _haulAt = 0, _mktSign = null, _mktK = '';
function updateHaulUi(now) {
  if (now - _haulAt < 500) return; _haulAt = now;
  const fm = S.me && S.me.ranch && S.me.ranch.farm, F0 = window.FARM; if (!fm || !F0) return;
  const n = F0.countOf(fm.cargo), show = n > 0 && !S.inRanch;
  if (!_haulChip) { _haulChip = el('div', { id: 'haulChip', class: 'panel hidden' }); document.body.append(_haulChip); }
  _haulChip.classList.toggle('hidden', !show);
  if (show) { const V = F0.vehicleOf(fm), worth = Object.entries(fm.cargo).reduce((a, [id, k]) => a + k * F0.GOODS[id].price * F0.demandOf(S.me.farmMkt, id), 0), M = G.hubSites(0, 0).market, d = Math.round(dist(S.x, S.y, M.x, M.y));
    _haulChip.textContent = `${V.icon} Hauling ${n} goods (≈ 🪙 ${fmt(worth)}) → 🎪 Capital market${d > 8 ? ` · ${d} m` : ' · press F to sell!'}`; }
  /* the Farmers Market board in the Capital: live, server-wide prices */
  const mkt = S.me.farmMkt || {}, top = F0.GOOD_IDS.map((id) => [id, F0.demandOf(mkt, id)]).sort((a, b) => b[1] - a[1]), key = top.map(([id, d]) => id + d.toFixed(2)).join();
  if (key !== _mktK) { _mktK = key; if (_mktSign) scene.remove(_mktSign);
    const txt = '🎪 FARMERS MARKET · best now: ' + top.slice(0, 3).map(([id, d]) => `${F0.GOODS[id].icon} ×${d.toFixed(2)}`).join('  ') + '  · flooded: ' + top.slice(-2).map(([id, d]) => `${F0.GOODS[id].icon} ×${d.toFixed(2)}`).join(' ');
    const M = G.hubSites(0, 0).market; _mktSign = cachedSprite(txt, { color: '#fde68a', size: 40, scale: 0.6, bg: 'rgba(10,14,24,.75)' }); _mktSign.position.set(M.x, 6.2, M.y - 3); scene.add(_mktSign); }
  if (_mktSign) _mktSign.visible = !S.inRanch && !S.inMine && !S.inCas;
}
// =====================================================================
// ⛓️ PRISON 3.0 client (rules: shared/prison.js = window.PRISON): 🎯 Momentum target, 🔮 Mana + ☢️ Nuke (N), 🎟️ Tokens HUD
// =====================================================================
const MOMO = { tgt: null, key: '', box: null, glowB: null, hud: null, at: 0, hitAt: 0 };
function momentumTarget(t) {
  if (!MOMO.box) {
    MOMO.box = new THREE.LineSegments(new THREE.EdgesGeometry(boxRaw(1.06, 1.06, 1.06)), new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.95, depthTest: false }));
    MOMO.box.renderOrder = 5; MOMO.glowB = new THREE.Mesh(boxRaw(1.04, 1.04, 1.04), new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
    mineRoot.add(MOMO.box, MOMO.glowB);
  }
  const T = S.me && S.me.mine && S.me.mine.moT, on = !!(S.inMine && !S.inBsm && T && mineBlocks && mineBlocks[mineIdx(T[0], T[1], T[2])]);
  MOMO.box.visible = MOMO.glowB.visible = on; if (!on) return;
  const k = 1 + Math.sin(t * 8) * 0.05; for (const o of [MOMO.box, MOMO.glowB]) { o.position.set(T[0] + 0.5, T[1] + 0.5, T[2] + 0.5); o.scale.setScalar(k); }
  MOMO.box.material.color.setHSL(0.14 - Math.min(0.14, (S.me.mine.mo || 0) * 0.004), 1, 0.6);
  if (Math.random() < 0.25) burst(T[0], T[1], T[2], '#fde047', 1);   /* target particles */
}
function momentumHud(now) {
  if (!MOMO.hud) { MOMO.hud = el('div', { id: 'moHud', class: 'hidden' }, el('div', { class: 'mo-row' }, el('span', { class: 'mo-n' }), el('span', { class: 'mo-m' })), el('div', { class: 'mo-mana' }, el('div', { class: 'mo-mbar' }), el('span', { class: 'mo-mt' })), el('div', { class: 'mo-tok' })); document.body.append(MOMO.hud); }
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
function casPlay(game, extra = {}) {
  if (CAS.anim) return toast('🎰 Wait for this round to finish.');
  if (game === 'free') return send({ t: 'casino', g: 'free' });
  const bet = casBet(); if (!S.me || S.me.cash < G.CASINO.minBet || bet < G.CASINO.minBet) return toast(`🎰 You need at least $${G.CASINO.minBet} to bet.`);
  send({ t: 'casino', g: game, bet, ...extra });
}
function casClick() {
  ndc.set(TAPN[0], TAPN[1]); raycaster.setFromCamera(ndc, camera); const hit = raycaster.intersectObjects(CAS.pick, false)[0]; if (!hit || hit.distance > 9) return;
  const u = hit.object.userData;
  if (u.act === 'roulette') return casRoulette();
  if (u.act === 'crash') return casCrashClick();
  if (u.act === 'bj') return casBjAct(CAS.bj && !CAS.bj.done ? 'hit' : 'deal');
  if (u.act === 'slots') { CAS.machine = u.k || 0; casPlay('slots'); } else if (u.act === 'wheel') casPlay('wheel'); else if (u.act === 'free') casPlay('free'); else if (u.act === 'heads' || u.act === 'tails') casPlay('coin', { pick: u.act });
}
function casResult(m) {
  if (!CAS.built) return; const now = performance.now(), C = G.CASINO;
  if (m.g === 'slots') { const M = CAS.slots[CAS.machine]; CAS.anim = { g: 'slots', m, M, t0: now, len: C.slots.ms }; sfx('reel'); }
  else if (m.g === 'wheel' || m.g === 'free') {
    const N = C.wheel.segs.length, a = (Math.PI * 2) / N, seg = m.g === 'free' ? Math.floor(Math.random() * N) : m.seg, w = CAS.wheel, cur = w.rotation.x;
    const want = Math.PI / 2 + (seg + 0.5) * a, delta = ((((want - cur) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) + Math.PI * 8;
    CAS.anim = { g: 'wheel', m, t0: now, len: C.wheel.ms, from: cur, to: cur + delta }; sfx('reel');
  } else if (m.g === 'coin') { CAS.anim = { g: 'coin', m, t0: now, len: C.coin.ms, turns: 6 + (m.flip === 'tails' ? 0.5 : 0) }; sfx('jump'); }
  else if (m.g === 'roulette') { const RO = C.roulette, N = RO.order.length, a = (Math.PI * 2) / N, i = RO.order.indexOf(m.n), W = CAS.rou, r0 = W.wheelG.rotation.y, r1 = r0 + Math.PI * 2 * 3 + Math.random() * Math.PI * 2;
    const phi = (i + 0.5) * a, tgt = r1 - phi, b0 = W.ballPivot.rotation.y; let b1 = tgt; while (b1 > b0 - Math.PI * 2 * 5) b1 -= Math.PI * 2;
    CAS.anim = { g: 'roulette', m, t0: now, len: C.roulette.ms, r0, r1, b0, b1 }; sfx('reel'); }
  else if (m.g === 'crash') { const K = CAS.crash; if (K && K.run) { K.run.done = true; if (m.out) { K.run.out = m.out; K.run.end = m.out; } else { K.run.crashed = true; K.run.end = m.point; } K.run.tEnd = (performance.now() - K.run.t0) / 1000; casCrashDraw(); casFinish({ m: { ...m, mult: m.out || 0 } }); setTimeout(() => { if (K.run && K.run.done) { K.last = K.run; K.run = null; casCrashDraw(); } }, 2500); } }
}
function casRoulette() { if (!CAS.rpick) return toast('🎲 Pick a roulette bet first (on the right: Red, Black, a dozen, a number...).'); casPlay('roulette', { pick: CAS.rpick }); }
function casCrashClick() { const K = CAS.crash; if (K && K.run && !K.run.done) { send({ t: 'casino', g: 'crashOut' }); return; } if (CAS.anim) return; const bet = casBet(); if (!S.me || bet < G.CASINO.minBet) return toast(`🎰 You need at least $${G.CASINO.minBet} to bet.`); send({ t: 'casino', g: 'crash', bet }); }
function casBjAct(a) { if (a === 'deal') { const bet = casBet(); if (!S.me || bet < G.CASINO.minBet) return toast(`🎰 You need at least $${G.CASINO.minBet} to bet.`); send({ t: 'casino', g: 'bj', a, bet }); } else send({ t: 'casino', g: 'bj', a }); }
function casBjState(m) { CAS.bj = m; casBjDraw(m); sfx('click');
  const el2 = $('casBjTxt'); if (el2) el2.textContent = m.done ? `${m.result.toUpperCase()}: you ${m.pv} vs dealer ${m.dv}${m.win > m.bet ? ` · won $${fmt(m.win)}` : m.win === m.bet ? ' · bet returned' : ` · lost $${fmt(m.bet)}`}` : `You ${m.pv} · dealer shows ${m.dv} · bet $${fmt(m.bet)}`;
  if (m.done) { const good = m.win > m.bet; toast(`🃏 ${m.result}: ${good ? '+$' + fmt(m.win - m.bet) : m.win === m.bet ? 'push' : '−$' + fmt(m.bet)}`, good ? 'good' : 'info'); sfx(good ? 'cash' : m.win === m.bet ? 'click' : 'error'); }
  casHudUpdate(true); }
function casFinish(A) {
  const m = A.m; let text, good;
  if (m.g === 'free') { text = `🎁 Free spin: ${m.label}!`; good = true; }
  else if (m.g === 'roulette') { good = m.win > m.bet; text = `🎲 ${m.n} ${m.n === 0 ? '🟢' : G.CASINO.roulette.red.includes(m.n) ? '🔴' : '⚫'} · ${m.win > 0 ? 'won $' + fmt(m.win) + ' (x' + m.mult + ')' : 'lost $' + fmt(m.bet)}`; }
  else if (m.g === 'crash') { good = m.win > m.bet; text = m.out ? `📈 Cashed out at x${m.out}: $${fmt(m.win)}` : `📈 Crashed at x${m.point.toFixed(2)}: lost $${fmt(m.bet)}`; }
  else { good = m.win > m.bet; text = m.win > m.bet ? `🎉 ${m.g === 'slots' ? m.reels.join(' ') + ' · ' : ''}x${m.mult}: you won $${fmt(m.win)} (+$${fmt(m.win - m.bet)})` : m.win > 0 ? `${m.g === 'slots' ? m.reels.join(' ') + ' · ' : ''}x${m.mult}: $${fmt(m.win)} back (−$${fmt(m.bet - m.win)})` : `${m.g === 'slots' ? m.reels.join(' ') + ' · ' : m.g === 'coin' ? (m.flip === 'heads' ? '🟡 Heads · ' : '⚪ Tails · ') : ''}No luck: −$${fmt(m.bet)}`; }
  toast(text, good ? 'good' : 'info'); sfx(good ? (m.mult >= 30 ? 'win' : 'cash') : 'error'); $('casLast').textContent = text;
}
function updateCas(dt, now, t) {
  const me = S.me; if (!me) return; const V = S.vel || (S.vel = { x: 0, y: 0 }); let tvx = 0, tvy = 0;
  if (!modalKind && document.activeElement !== chatInput) {
    let f = 0, r = 0; [f, r] = moveFR();
    if (f || r) { const yaw = S.cam.yaw, vx = -Math.sin(yaw) * f + Math.cos(yaw) * r, vz = -Math.cos(yaw) * f - Math.sin(yaw) * r, l = Math.hypot(vx, vz), sp = 5 * (S.keys.shift ? 1.4 : 1) * moveK(); tvx = (vx / l) * sp; tvy = (vz / l) * sp; }
  }
  const acc = Math.min(1, dt * 14); V.x += (tvx - V.x) * acc; V.y += (tvy - V.y) * acc;
  CAS.x = Math.max(-CAS_ROOM.w / 2 + 0.8, Math.min(CAS_ROOM.w / 2 - 0.8, CAS.x + V.x * dt)); CAS.y = Math.max(-CAS_ROOM.d / 2 + 2, Math.min(CAS_ROOM.d / 2 - 0.8, CAS.y + V.y * dt));
  for (const [ox, oz, orad] of CAS.solid || []) { const d = Math.hypot(CAS.x - ox, CAS.y - oz); if (d < orad) { const k = (d || 1); CAS.x = ox + ((CAS.x - ox) / k) * orad; CAS.y = oz + ((CAS.y - oz) / k) * orad; } }   /* tables are solid */
  const spd = Math.hypot(V.x, V.y); CAS.walk += spd * dt * 1.6; if (spd > 0.5) footsteps(spd * dt, S.keys.shift);
  setFov(74); camera.position.set(CAS_ORIGIN.x + CAS.x, 1.65 + Math.abs(Math.sin(CAS.walk)) * 0.04 * Math.min(1, spd / 4), CAS_ORIGIN.z + CAS.y); camera.rotation.set(S.cam.look, S.cam.yaw, 0, 'YXZ'); if (myView) myView.g.visible = false;
  { const ch = $('crosshair'), hide = !!modalKind; if (ch.classList.contains('hidden') !== hide) ch.classList.toggle('hidden', hide); }
  // animations: reels flicker and stop one by one, the wheel eases to its segment, the coin flips
  const A = CAS.anim;
  if (A) { const f = Math.min(1, (now - A.t0) / A.len);
    if (A.g === 'slots') { const C = G.CASINO.slots; A.M.reels.forEach((sp, i) => { const stopAt = 0.42 + i * 0.25; let sym; if (f >= stopAt) sym = A.m.reels[i]; else sym = C.sym[Math.floor(now / 70 + i * 2) % C.sym.length][0]; if (sp.userData.sym !== sym) { const n = cachedSprite(sym, CAS_SYM_OPTS); sp.material = n.material; sp.userData.sym = sym; if (f >= stopAt && !sp.userData.stopped) { sp.userData.stopped = true; sfx('click'); } } });
      A.M.lever.rotation.x = f < 0.15 ? f * 6 : 0; }
    else if (A.g === 'wheel') { const e = 1 - Math.pow(1 - f, 3); CAS.wheel.rotation.x = A.from + (A.to - A.from) * e; if (Math.floor(e * 40) !== A.tick) { A.tick = Math.floor(e * 40); if (f < 0.95) sfx('click'); } }
    else if (A.g === 'roulette') { const e = 1 - Math.pow(1 - f, 3), W = CAS.rou; W.wheelG.rotation.y = A.r0 + (A.r1 - A.r0) * e; W.ballPivot.rotation.y = A.b0 + (A.b1 - A.b0) * (1 - Math.pow(1 - f, 2.2)); W.ball.position.x = 1.05 - 0.25 * Math.max(0, (f - 0.6) / 0.4); W.ball.position.y = f > 0.6 ? Math.abs(Math.sin(f * 40)) * 0.05 * (1 - f) : 0; }
    else if (A.g === 'coin') { const C0 = CAS.coin; C0.position.y = 1.0 + Math.sin(f * Math.PI) * 2.2; C0.rotation.x = f * Math.PI * 2 * A.turns; if (f >= 1) { C0.rotation.x = A.m.flip === 'tails' ? Math.PI : 0; C0.position.y = 1.0; } }
    if (f >= 1) { CAS.anim = null; for (const M of CAS.slots) for (const sp of M.reels) sp.userData.stopped = false; casFinish(A); } }
  if (CAS.coin && !A) CAS.coin.rotation.y += dt * 0.6;
  if (CAS.crash && CAS.crash.run && !CAS.crash.run.done && now - CAS.crash.drawAt > 60) { CAS.crash.drawAt = now; casCrashDraw(); }
  { const near = (x, z, r) => Math.hypot(CAS.x - x, CAS.y - z) < r, sec = CAS.rou && near(CAS.rou.x, CAS.rou.z, 4.2) ? 'rou' : CAS.bjt && near(CAS.bjt.x, CAS.bjt.z, 3.8) ? 'bj' : CAS.crash && CAS.y > CAS_ROOM.d / 2 - 5 && CAS.x > 2.5 ? 'crash' : '';
    if (sec !== CAS.sec) { CAS.sec = sec; for (const id of ['casRou', 'casBj', 'casCrash']) $(id).classList.toggle('hidden', id !== { rou: 'casRou', bj: 'casBj', crash: 'casCrash' }[sec]); } }
  casHudUpdate();
}
function casHudUpdate(force) {
  { const K = CAS.crash, b = $('crashBtn'); if (b) { const live = K && K.run && !K.run.done; b.textContent = live ? `💸 Cash out x${G.crashMult(performance.now() - K.run.t0).toFixed(2)}` : '📈 Start a round'; b.classList.toggle('primary', !!live); } }
  const now = performance.now(), me = S.me; if (!me || (!force && now - CAS.hudAt < 250)) return; CAS.hudAt = now;
  $('casCash').textContent = '$' + fmt(me.cash); $('casBet').textContent = '$' + fmt(casBet()); $('casMax').textContent = '$' + fmt(G.casinoMaxBet(me.cash));
  for (const b of document.querySelectorAll('#casHud .cas-pct')) b.classList.toggle('primary', +b.dataset.p === CAS.pct);
  const st = me.stats && me.stats.c ? me.stats.c : {}; $('casStats').textContent = `Bets ${fmt(st.casinoBets || 0)} · won $${fmt(st.casinoWon || 0)} · lost $${fmt(st.casinoLost || 0)}`;
}
$('casLeave').onclick = () => { enterCasView(false); $('casLeave').blur(); };
for (const b of document.querySelectorAll('#casRou .rou-pick')) b.onclick = () => { const t2 = b.dataset.t; if (t2 === 'num') { const n = Math.max(0, Math.min(36, $('rouNum').value | 0)); CAS.rpick = { type: 'num', n }; } else CAS.rpick = { type: t2 }; for (const x of document.querySelectorAll('#casRou .rou-pick')) x.classList.toggle('primary', x === b); $('rouSel').textContent = t2 === 'num' ? 'number ' + CAS.rpick.n + ' (x36)' : b.textContent; b.blur(); };
$('rouSpin').onclick = () => { casRoulette(); $('rouSpin').blur(); };
for (const [id, a] of [['bjDeal', 'deal'], ['bjHit', 'hit'], ['bjStand', 'stand'], ['bjDouble', 'double']]) $(id).onclick = () => { casBjAct(a); $(id).blur(); };
$('crashBtn').onclick = () => { casCrashClick(); $('crashBtn').blur(); };
for (const b of document.querySelectorAll('#casHud .cas-pct')) b.onclick = () => { CAS.pct = +b.dataset.p; store.set('ct3_casPct', String(CAS.pct)); casHudUpdate(true); b.blur(); };

// =====================================================================
// Network
// =====================================================================
let ws = null, authPending = null;
const send = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
function connect(first) {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => {
    if (authPending) { send(authPending); authPending = null; }
    else if (sess.get('ct3_token')) send({ t: 'resume', token: sess.get('ct3_token') });
  };
  ws.onmessage = (e) => { try { handle(JSON.parse(e.data)); } catch (er) { console.error(er); } };
  ws.onclose = (e) => {
    S.connected = false;
    if (e.code === 4000) { reconnecting = false; netNotice(null); $('loginStatus').textContent = 'You logged in somewhere else.'; $('login').classList.remove('hidden'); return; }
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
  for (const c of S.chunks.values()) c.dispose(); S.chunks.clear(); chunkQueue.clear(); S.items.clear();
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
let authKind = 'login', typedLogin = null;
$('authForm').addEventListener('submit', (e) => { e.preventDefault(); const k = e.submitter && e.submitter.id === 'signupBtn' ? 'signup' : 'login'; typedLogin = { user: $('userInput').value.trim(), pass: $('passInput').value }; auth(k); });
$('signupBtn').onclick = () => { authKind = 'signup'; };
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
  if (m.t && m.t.startsWith('ranch')) { if (m.t === 'ranchHatched' && m.c) RAN.hatchU = m.c.u; ranchUI().onMsg(m); return; }   /* 🐾 public/ranch.js */
  switch (m.t) {
    case 'authErr': reconnecting = false; netNotice(null); if (!m.silent) $('loginStatus').textContent = m.text; else sess.del('ct3_token'); $('login').classList.remove('hidden'); break;
    case 'welcome': {
      if (clientVer && m.ver && m.ver !== clientVer) { netNotice('✨ Loading the new version…'); location.reload(); return; }   // reconnected to an updated server
      clientVer = m.ver || clientVer;
      send({ t: 'farView', r: VIEW_NOW.far });   // how far this graphics setting wants to see
      if (reconnecting) { reconnecting = false; serverRestarting = false; netNotice(null); resetWorldView(); toast('Back online!', 'good'); }
      S.connected = true; S.myId = m.id; S.x = m.x; S.y = m.y; S.f = 0; S.towerChunk = null; S.cam.tx = S.x; S.cam.ty = S.y; S.districts = m.districts;
      sess.set('ct3_token', m.token); store.set('ct3_user', m.name); saveLogin();
      $('login').classList.add('hidden'); $('hud').classList.remove('hidden'); $('loginStatus').textContent = '';
      $('chatLog').innerHTML = ''; for (const c of m.chat) addChat(c);
      setEvent(m.event);
      if (!myView) myView = new PlayerView(m.name, m.color); S.myColor = m.color;
      if (m.bossOn) S.bossAlert = true;
      if (m.pickPlot) openModal('plot');
      else if (m.isNew && !store.get('ct3_help')) { store.set('ct3_help', '1'); openModal('help'); }
      else if (m.offline || m.daily) { welcomeData = m; openModal('welcome'); }
      break;
    }
    case 'me': {
      if (S.inCas && (m.inMine || m.inBsm)) enterCasView(false);
      if (S.inRanch && (m.inMine || m.inBsm)) enterRanchView(false);
      if (m.mine) { const sz = G.mineSize(m.mine); if (S.mineSzShown && sz > S.mineSzShown) toast(`⛏️ Your mine grew to ${sz} × ${sz} blocks!`, 'good'); S.mineSzShown = sz; if (sz !== MW) resizeMine(sz); if (!S.reMineDone) { S.reMineDone = true; let re = null; try { re = sessionStorage.getItem('ct3_reMine'); sessionStorage.removeItem('ct3_reMine'); } catch {} if (re && !m.inMine) setTimeout(() => send({ t: 'enterMine' }), 800); } }
      if (!S.newsChecked) { S.newsChecked = true; setTimeout(() => { if (!modalKind && S.me && (S.me.level || 1) >= 3 && store.get('ct3_news') !== G.CHANGELOG[0].id) openModal('news'); }, 2500); }   /* 📰 once per update */
      const prev = S.me; S.me = m;
      if (!S.pollNudged && m.polls && m.polls.some((q) => !q.closed && q.mine === null) && (m.level || 1) >= 3) { S.pollNudged = true; setTimeout(() => toast('🗳️ There is a player poll open! Vote in 📰 News (or at the 🔮 Infuser in your mine).', 'good'), 6000); }
      if (!prev || prev.inMine !== m.inMine) enterMineView(m.inMine);
      if (!prev || !!prev.inBsm !== !!m.inBsm) enterBsmView(!!m.inBsm);
      updateHUD();
      { const ae = document.activeElement, editing = ae && ['SELECT', 'INPUT'].includes(ae.tagName) && $('modal').contains(ae);
        if (modalKind && !prev && !editing) renderModal();   // !prev: a menu opened before your data arrived (e.g. the plot picker) draws now
        else if (modalKind && LIVE_MODALS.includes(modalKind) && !editing) liveRefresh(); }
      break;
    }
    case 'chunks':
      for (const k of m.remove) { S.chunks.get(k)?.dispose(); S.chunks.delete(k); chunkQueue.delete(k); }
      for (const d of m.add) chunkQueue.set(d.k, d);
      if (!S.chunks.size) pumpChunkQueue(1e9); // first load: build everything now
      break;
    case 'chunk': if (chunkQueue.has(m.k)) chunkQueue.set(m.k, m); else if (S.chunks.has(m.k)) { setChunk(m); if (modalKind === 'config' || modalKind === 'tower' || modalKind === 'lines') renderModal(); } break;
    case 'it': {
      const now = performance.now(), a = m.a, old = S.items.get(m.o) || new Map(), next = new Map();
      { const gap = old.stamp ? now - old.stamp : G.TICK_MS; next.iv = old.iv ? old.iv * 0.8 + Math.min(1000, Math.max(150, gap)) * 0.2 : G.TICK_MS; }
      const dur = Math.max(G.TICK_MS, next.iv) * 1.12;
      // Items that vanished were swallowed by an upgrader or Export Dock this tick (on fast belts that can be several
      // tiles further on). Let them finish sliding into that machine instead of disappearing mid-belt.
      for (const [id, o] of old) {
        if (id === 'iv' || id === 'stamp') continue;
        if (a.length && idSet(a).has(id)) continue;
        if (o.dying) { if (now - o.at < o.dur) next.set(id, o); continue; }
        const cur = lerpItem(o, now), end = itemSink(o.x - 0.5, o.y - 0.5, o.f);
        next.set(id, { ...o, fx: cur.x, fy: cur.y, x: end.x, y: end.y, sh: 0, at: now, dur, dying: true, sink: end.key, sinkK: end.k, mine: m.o === S.myId });
      }
      for (let k = 0; k < a.length; k += 6) {
        const id = a[k], x = a[k + 1] + 0.5, y = a[k + 2] + 0.5, o = old.get(id);
        let cur, sh = 0;
        if (o) cur = lerpItem(o, now);
        else {
          // an upgrader's output IS the ore that just rode into its ring: carry on from where that ore is now. On fast
          // belts the ore can drop, ride and pass every upgrader inside one server tick; then follow it back to the dropper.
          let src = itemSource(a[k + 1], a[k + 2], a[k + 3]), done = false;
          for (let guard = 0; src && src.k === 'upgrader' && guard < 6; guard++) {
            for (const [did, d] of next) if (d.dying && d.sink === src.key) { cur = lerpItem(d, now); next.delete(did); done = true; break; }
            if (done) break;
            const back = itemSource(src.tx, src.ty, a[k + 3]); if (!back) break; src = back;
          }
          if (!done) { cur = src || { x, y }; sh = src ? src.h : 0; }
        }
        next.set(id, { fx: cur.x, fy: cur.y, sh, x, y, f: a[k + 3], t: G.ITEM_IDS[a[k + 4]], g: a[k + 5] === 1, at: now, dur });
      }
      next.stamp = now; S.items.set(m.o, next); break;
    }
    case 'w': {
      const seen = new Set();
      for (const p of m.players) {
        if (p.id === S.myId) { S.myFlags = p; continue; }
        seen.add(p.id); let o = S.players.get(p.id);
        if (!o) { o = { rx: p.x, ry: p.y }; S.players.set(p.id, o); }
        if (Math.hypot(o.rx - p.x, o.ry - p.y) > 20) { o.rx = p.x; o.ry = p.y; }
        o.rg = 0; Object.assign(o, p);   // rg (ragdoll seed) is only in the packet while it lasts
        if (!playerViews.has(p.id)) playerViews.set(p.id, new PlayerView(p.n, p.c));
      }
      for (const id of [...S.players.keys()]) if (!seen.has(id)) { S.players.delete(id); playerViews.get(id)?.dispose(); playerViews.delete(id); }
      S.meteors = m.meteors; const now = performance.now(); S.shields = {}; for (const [id, ms] of Object.entries(m.shields)) S.shields[id] = now + ms;
      break;
    }
    case 'works': S.works = m; updateWorksView(); if (modalKind === 'works') liveRefresh(); break;
    case 'workStage': {   // a Great Work finished a stage: fireworks if you're in the Capital
      const site = G.hubSites(0, 0).works[m.id];
      if (site && !S.inMine && dist(S.x, S.y, site.x, site.y) < 90) { sfx('achievement'); for (let i = 0; i < 4; i++) setTimeout(() => burstWorld(site.x + (Math.random() - 0.5) * 8, site.y + (Math.random() - 0.5) * 8, WORK_DEF[m.id].color, 40, 6 + Math.random() * 8), i * 250); }
      break;
    }
    case 'lb': S.lb = m; S.districts = m.districts; renderLB(); break;
    case 'districts': S.districts = m.n; break;
    case 'chat': addChat(m); break;
    case 'look': looks.set(m.id, { v: m.v, look: m.look }); break;
    case 'lineIncome': S.lineIncome = { at: performance.now(), lines: m.lines }; if (modalKind === 'profile' || modalKind === 'lines' || modalKind === 'ranch') renderModal(); break;
    case 'restarting': serverRestarting = true; netNotice('🔄 Updating the game… you\'ll be right back'); break;
    case 'reload': {   // new game files were published: reload (your login is remembered, nothing is lost)
      if (m.ver === clientVer) break;
      let n = 3; netNotice(`✨ Game updated! Reloading in ${n}…`);
      const iv = setInterval(() => { n--; if (n <= 0) { clearInterval(iv); location.reload(); } else netNotice(`✨ Game updated! Reloading in ${n}…`); }, 1000);
      break;
    }
    case 'sfx': sfx(m.n || m.name); break;
    case 'feedbackOk': feedbackDraft.text = ''; if (modalKind === 'feedback') closeModal(); break;
    case 'toast': toast(m.text, m.kind); if (m.kind === 'alarm') { flashAlarm(); sfx('alarm'); } else if (m.kind === 'err') sfx('error'); else if (m.kind === 'good') sfx('notify'); break;
    case 'event': setEvent(m.event); break;
    case 'tp': { const df = (m.f ?? S.f) !== S.f; if (m.z !== undefined || df || Math.hypot(m.x - S.x, m.y - S.y) > 3) { S.jz = +m.z || 0; S.air = false; S.jvz = 0; S.pkOn = -1; if (S.vel) S.vel.x = S.vel.y = 0; if (m.z !== undefined) { S.pkRun = null; sfx('quest'); } } S.x = m.x; S.y = m.y; S.f = m.f ?? S.f; if (df || Math.hypot(S.cam.tx - S.x, S.cam.ty - S.y) > 8) { S.cam.tx = S.x; S.cam.ty = S.y; } if (S.f > 0) S.towerChunk = G.ck(...G.chunkOf(S.x, S.y)); if (df) sfx('elevator'); if (m.ding) sfx('quest'); break; }
    case 'fx': if (m.kind === 'collect') { sfx('collect'); addFloat(m.x, 3, m.y, m.text, '#fde047'); burstWorld(m.x, m.y, '#ffd23f', 50, 2); burstWorld(m.x, m.y, '#fde68a', 25, 3); } else if (m.kind === 'pickup') addFloat(m.x, 1.5, m.y, m.text, '#fff27a'); break;
    case 'mapInfo': if (m.plot) { plotData = m; if (modalKind === 'plot') drawPlotMap(); break; } mapData = m; if (modalKind === 'base') drawLandMap(); break;
    case 'mineState': { const nb = new Uint8Array(Uint8Array.from(atob(m.blocks), (c) => c.charCodeAt(0))); if (nb.length !== MW * MD * MH) resizeMine(Math.round(Math.sqrt(nb.length / MH))); if (nb.length !== MW * MD * MH) break; mineBlocks = nb; } rebuildMine(); mining.target = null; mining.pending = false; mining.opt = []; mining.inst = -1; break;
    case 'mineHit': {
      let changed = false;
      for (const [x, y, z] of m.broken) { const i = mineIdx(x, y, z), id = mineBlocks[i]; mining.opt = mining.opt.filter((o) => o.idx !== i); if (id) { burst(x, y, z, G.blockColor(id, S.me ? S.me.mine.rank : 0), 8); mineBlocks[i] = 0; changed = true; } }
      if (changed) { rebuildMine(); mining.inst = -1; }
      if (m.earned) addFloat(MINE_ORIGIN.x + MW / 2, MH + 2, MINE_ORIGIN.z + MD / 2, `+$${fmt(m.earned)}`, '#4ade80');
      if (m.combo) { MINE_FX.combo.n = m.combo; MINE_FX.combo.cm = m.cm || 1; MINE_FX.combo.at = performance.now(); }
      if (S.me && S.me.mine && m.mo !== undefined) { const M0 = S.me.mine, lost = (M0.mo || 0) >= 5 && !m.mo; M0.mo = m.mo; M0.moT = m.moT; if (m.mana !== undefined) M0.mana = m.mana;
        if (m.mohit) { MOMO.hitAt = performance.now(); if (m.mo % 10 === 0) { addFloat(MINE_ORIGIN.x + m.broken[0][0], m.broken[0][1] + 2, MINE_ORIGIN.z + m.broken[0][2], `🎯 MOMENTUM ${m.mo}!`, '#fde047'); sfx('gem'); } }
        else if (lost) { addFloat(MINE_ORIGIN.x + m.broken[0][0], m.broken[0][1] + 1.6, MINE_ORIGIN.z + m.broken[0][2], '💨 streak lost', '#94a3b8'); } }
      const [hx0, hy0, hz0] = m.at || m.broken[0] || [0, 0, 0], W0 = (v) => v;   // where it happened (mine space)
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
    case 'casinoRes': casResult(m); break;
    case 'crashGo': if (CAS.crash) { CAS.crash.run = { bet: m.bet, t0: performance.now() }; casCrashDraw(); sfx('reel'); } break;
    case 'bjState': casBjState(m); break;
    case 'bt': case 'bsmFloor': case 'bsmShot': case 'bsmOuch': case 'bsmDodge': case 'bsmClear': case 'bsmDown': case 'bsmPos': case 'bsmKey': case 'bsmBoom': case 'bsmElite': case 'bsmGo': case 'mineRush': bsmMsg(m); break;
    case 'bossAlert': if (m.on) { sfx('boss'); S.bossAlert = true; updateBossBar(); } break;
    case 'bossMe': S.bme = { ...m, at: performance.now() }; break;
    case 'bossKO': if (S.boss) addFloat(bossView.pos.x, 10.5, bossView.pos.y, `💀 ${m.n} knocked out · Titan +${fmt(m.heal)} HP`, '#f87171'); break;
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
    } sfx('hit', S.boss ? { x: S.boss.x, z: S.boss.y } : {}); bossView.flash = 0.15; break;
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
}
const bossThrows = [];
// Dodge roll (R in the world): a quick dash with a moment of invulnerability against boss attacks
function dodgeRoll() {
  const now = performance.now();
  if ((S.inMine && !S.inBsm) || !S.connected || S.map || modalKind || S.rag || (S.me && S.me.stunLeft > 0) || now - (S.dodgeAt || 0) < (S.inBsm && S.me ? G.bsmDodgeCd(S.me.bsm) : G.BOSS.dodgeCd)) return;
  let f = 0, r = 0; [f, r] = moveFR();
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
  sfx('level'); toast(`🎁 Opened ${sum.opened} crate${sum.opened > 1 ? 's' : ''}!`, 'good');
  if (!win) return;
  win.innerHTML = '';
  win.append(el('div', {}, `🎁 Opened ${sum.opened} crate${sum.opened > 1 ? 's' : ''}`), el('div', { class: 'crate-sum' }, ...parts.map((x) => el('span', { class: `reel-item ${x.rarity || 'common'}` }, x.label + (x.n > 1 ? ` ×${x.n}` : '')))));
  const strip = document.querySelector('.reel-strip'); if (strip) { strip.innerHTML = ''; strip.style.transform = ''; }
}
function crateResult(m) {
  const reel = document.querySelector('.reel-strip'); if (!reel) { toast(`${G.CRATES[m.kind].icon} ${m.reward.label}`, 'good'); return; }
  const fakeOf = () => { const e = G.rollPool(m.kind); return [e.n, e.r]; };
  reel.innerHTML = ''; const N = 40, WIN = 34, nearAt = Math.random() < 0.3 ? WIN + (Math.random() < 0.5 ? -1 : 1) : -1;   /* a near miss now and then, one side only */
  for (let i = 0; i < N; i++) {
    const it = document.createElement('div');
    if (i === WIN) { it.className = `reel-item ${m.reward.rarity || 'common'}`; it.textContent = m.reward.label; }
    else { const [n, r] = i === nearAt ? [G.poolOf(m.kind).find((e) => e.r === 'legendary').n, 'legendary'] : fakeOf(); it.className = `reel-item ${r}`; it.textContent = n; }   /* a near miss either side */
    reel.append(it);
  }
  const box = reel.parentElement, target = WIN * 128 + 60 - box.clientWidth / 2 + (Math.random() - 0.5) * 60;
  crateSpin = { t: 0, dur: 4.2, target, last: 0, reward: m.reward, reel };
}
function tickCrate(dt) {
  if (!crateSpin) return; const c = crateSpin; c.t += dt;
  const f = Math.min(1, c.t / c.dur), e = 1 - Math.pow(1 - f, 4), x = c.target * e;
  c.reel.style.transform = `translateX(${-x}px)`;
  const idx = Math.floor((x + 60) / 128); if (idx !== c.last) { c.last = idx; sfx('reel'); }
  if (f >= 1) { crateSpin = null; sfx(c.reward.rarity === 'legendary' ? 'achievement' : 'win'); toast(`🎁 You won: ${c.reward.label}`, 'good'); const r = document.getElementById('crateWin'); if (r) r.textContent = `You won: ${c.reward.label}`; }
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
  for (const p of wplist) { const s = 1 - p.t / p.life; _m.makeRotationY(p.t * 8).scale(_ps.setScalar(s + 0.2)); _m.setPosition(p.x, p.y, p.z); wparts.setMatrixAt(n, _m); wparts.setColorAt(n, p.c); n++; }
  flushInst(wparts, n);
}
function setChunk(d) {
  const ex = S.chunks.get(d.k);
  if (ex) ex.setData(d); else S.chunks.set(d.k, new ChunkView(d));
  // refresh neighbour borders when ownership changes
  const [cx, cy] = G.parseCk(d.k);
  for (const [dx, dy] of G.DIRS) { const n = S.chunks.get(G.ck(cx + dx, cy + dy)); if (n && n.owner && d.owner && n.owner.id === d.owner.id && !ex) n.setData(n.data, true); }
}
function lerpItem(it, now) { const v = Math.min(1, (now - it.at) / (it.dur || G.TICK_MS)); return { x: it.fx + (it.x - it.fx) * v, y: it.fy + (it.y - it.fy) * v, h: it.sh ? it.sh * (1 - v) * (1 - v) : 0 }; }
// A brand-new item on a belt came out of the machine pointing at that tile: start it there (droppers: up in the hopper).
// Fast conveyors move an item up to 4 tiles in the same server tick it was dropped, so walk back along the belt to the
// dropper/upgrader it came from; otherwise it would pop into view halfway down the line.
// ---------- 4. Export Docks: coins pop; drops, sales and belt rattle are heard by distance (public/sfx.js near sounds) ----------
let MACHINE_LOD = 48, SHELL_LOD = 110, LINE_VIS_DIST = 48;   // set per quality level (VIEW_TIERS)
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
    const inside = S.towerChunk === cv.k, dx = cv.foot.x0 + 12 - cam.x, dz = cv.foot.y0 + 12 - cam.z;
    if (!inside && dx * dx + dz * dz > LINE_VIS_DIST * LINE_VIS_DIST) continue;
    const [f0, f1] = cv.visibleFloors(), mine = cv.owner && cv.owner.id === S.myId, od = mine && S.me && S.me.boosts ? G.boostMult(Object.fromEntries(Object.keys(S.me.boosts).map((k) => [k, Infinity])), 'prod') : 1;
    for (const L of cv.vlines) {
      if (L.f < f0 || L.f > f1) { L.lastArr = undefined; continue; }
      const rate = Math.min(L.rate * od, L.cap), T = L.len / L.speed, shape = ITEM_SHAPE[L.t], pool = itemPools[shape], y0 = L.f * FH + 0.34;
      const kEnd = Math.floor(sec * rate), kStart = Math.max(Math.floor((sec - T) * rate) + 1, kEnd - 40);
      for (let k = kStart; k <= kEnd; k++) {
        const n = counts[shape]; if (n >= pool.instanceMatrix.count) break;
        const d = (sec - k / rate) * L.speed, gild = hashK(k, L.seed) < L.gildP, up = L.upAt.some((i) => d >= i);
        const x = L.x0 + 0.7 + d, h = d < 0.6 ? 0.95 * (1 - d / 0.6) * (1 - d / 0.6) : 0;
        _m.makeRotationY(t * 1.5 + x); if (gild) _m.scale(GILD_SCALE); _m.setPosition(x, y0 + h + (gild ? Math.sin(t * 6 + x) * 0.04 : 0), L.y + 0.5); pool.setMatrixAt(n, _m);
        pool.setColorAt(n, gild || up ? _gc.copy(ITEM_COLOR[L.t]).lerp(GILD_COLOR, gild ? 0.55 + Math.sin(t * 8 + x) * 0.2 : 0.25) : ITEM_COLOR[L.t]); counts[shape] = n + 1;
        if (gild && wplist.length < 700 && Math.random() < dt * 4) wplist.push({ x: x + (Math.random() - 0.5) * 0.2, y: L.f * FH + 0.5, z: L.y + 0.5 + (Math.random() - 0.5) * 0.2, vx: 0, vy: 0.7, vz: 0, t: 0, life: 0.5, c: GILD_COLOR, g: 0 });
      }
      if (inside && L.f === S.f && !S.inMine) {
        const arr = Math.floor((sec - T) * rate), dockX = L.x0 + G.LINES.LEN - 0.5, ly = L.y + 0.5;
        if (L.lastArr !== undefined && arr > L.lastArr) { if (mine) dockPop({ x: dockX, y: ly, f: L.f, mine: true }, now); nearDock = hear(nearDock, dockX, ly, { gild: hashK(arr, L.seed) < L.gildP }); }
        if (L.lastK !== undefined && kEnd > L.lastK) nearDrop = hear(nearDrop, L.x0 + 0.7, ly);
        L.lastArr = arr; L.lastK = kEnd;
        { const px = Math.max(L.x0, Math.min(L.x0 + G.LINES.LEN, S.x)); belt = Math.max(belt, audioFx.nearGain(Math.hypot(px - S.x, ly - S.y))); }   // the nearest belt sets the rattle
      } else { L.lastArr = undefined; L.lastK = undefined; }
    }
  }
  for (const [k, pool] of Object.entries(itemPools)) flushInst(pool, counts[k]);
  if (nearDrop) sfx('drop', { x: nearDrop.x, z: nearDrop.z, near: true });
  if (nearDock) sfx(nearDock.gild ? 'dockGild' : 'dock', { x: nearDock.x, z: nearDock.z, near: true });
  ambState.belt = belt;
}
function dockPop(it, now) {
  if (!it.mine || S.inMine) return;
  const h = (it.f || 0) * G.TOWER.FH + 0.7;
  for (let i = 0; i < 3; i++) wplist.push({ x: it.x + (Math.random() - 0.5) * 0.3, y: h, z: it.y + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 1.2, vy: 2.2 + Math.random() * 1.5, vz: (Math.random() - 0.5) * 1.2, t: 0, life: 0.7, c: GILD_COLOR, g: 7 });
  while (wplist.length > 900) wplist.shift();
}
function machineAt(x, y, f) { const c = chunkAtTile(x, y); return c && c.machineMap && c.machineMap.get(x + ',' + y + ',' + f); }
// Where an item that left the belt went: follow the belts on from its last tile to the machine that took it
const _idSets = new WeakMap();
function idSet(a) { let st = _idSets.get(a); if (!st) { st = new Set(); for (let k = 0; k < a.length; k += 6) st.add(a[k]); _idSets.set(a, st); } return st; }
function itemSink(x, y, f) {
  let dir = null;
  for (let hop = 0; hop <= G.BELT_TIERS.length; hop++) {
    const m = machineAt(x, y, f);
    if (!m) break;
    if (m.k !== 'belt') { const back = dir && m.k !== 'upgrader' ? 0.3 : 0; return { x: x + 0.5 - (dir ? dir[0] : 0) * back, y: y + 0.5 - (dir ? dir[1] : 0) * back, key: x + ',' + y + ',' + f, k: m.k }; }
    dir = G.DIRS[m.d]; x += dir[0]; y += dir[1];
  }
  return { x: x + 0.5 - (dir ? dir[0] : 0), y: y + 0.5 - (dir ? dir[1] : 0), key: null };
}
function itemSource(x, y, f) {
  for (let hop = 0; hop < G.BELT_TIERS.length; hop++) {
    let prevBelt = null;
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = G.DIRS[d], sx = x - dx, sy = y - dy, m = machineAt(sx, sy, f);
      if (!m || m.d !== d) continue;
      if (m.k === 'upgrader') return { x: sx + 0.5, y: sy + 0.5, h: 0, k: 'upgrader', key: sx + ',' + sy + ',' + f, tx: sx, ty: sy };
      if (m.k !== 'belt') return { x: sx + 0.5 + dx * 0.2, y: sy + 0.5 + dy * 0.2, h: m.k === 'dropper' ? 0.95 : 0.15, k: m.k };
      prevBelt = prevBelt || [sx, sy];
    }
    if (!prevBelt) return null;
    [x, y] = prevBelt;
  }
  return null;
}
function setEvent(e) { S.event = e; S.eventEnd = e ? performance.now() + e.left : 0; $('event').classList.toggle('hidden', !e); }

// =====================================================================
// HUD
// =====================================================================
const etaText = (s) => (s < 60 ? `${Math.ceil(s)}s` : s < 3600 ? `${Math.ceil(s / 60)}m` : s < 86400 ? `${(s / 3600).toFixed(1)}h` : `${(s / 86400).toFixed(1)}d`);
function updateHUD() {
  const me = S.me; if (!me) return;
  { const b = $('tbRanch'); if (b) b.classList.toggle('hidden', !me.ranchOpen); }   /* 🐾 hidden until the Ranch opens */
  $('cash').title = '$' + Math.floor(me.cash).toLocaleString();
  { const v = Math.floor(me.vault || 0), chip = $('chipVault'); if (chip) { chip.classList.toggle('hidden', !(v > 0)); if (v > 0) chip.textContent = `💰 $${fmt(v)} waiting in your Core`; } }
  { const prevCash = S.cashPrev; S.cashPrev = me.cash;   // the counter itself rolls in updateCommon
    if (prevCash !== undefined) { const d = me.cash - prevCash; if (d < -0.5) cashChip(-d, false); else if (d > Math.max(25, prevCash * 0.04)) cashChip(d, true); } } setText('income', '$' + fmt(me.income) + '/s'); setText('net', '$' + fmt(me.net));
  { const cap = G.maxFloorsFor(me.asc), row = $('nextFloorRow');
    if (row) { if (me.floors < cap) { const c = G.floorPrice(me, me.floors), have = 0, full = true; setText('nextFloor', `$${fmt(c)}${me.cash < c && me.income > 0 ? ' · ' + etaText((c - me.cash) / me.income) : ''}`); row.style.setProperty('--p', `${Math.round(Math.min(1, full ? me.cash / c : have / G.LINES.PER_FLOOR) * 100)}%`); row.classList.toggle('ready', full && me.cash >= c); setText('nextFloorLbl', full ? `🏗️ Floor ${me.floors + 1}` : `🔒 Floor ${me.floors + 1}`); row.title = full ? '' : `Complete floor ${me.floors}: every line needs a ${G.floorReqText(me.floors - 1)}`; } else { setText('nextFloor', 'Ascend!'); row.classList.add('ready'); setText('nextFloorLbl', '⭐ Set complete'); } } }
  setText('chipStars', `⭐ ${me.stars || 0}`); $('chipStars').classList.toggle('hidden', !(me.stars > 0) && !Object.keys(me.shop || {}).length);
  setText('chipRank', `⛏️ ${G.RANKS[me.mine.rank]}${me.mine.prestige ? ' P' + me.mine.prestige : ''} · +${Math.round((G.masteryMult(me.mine) - 1) * 100)}% tower`); $('chipRank').title = 'Mine Mastery: every mine rank and prestige boosts what your tower sells';
  { const bb = me.bsm && me.bsm.best || 0, ch = $('chipBsm'); if (ch) { ch.classList.toggle('hidden', !bb); setText(ch, `🔫 B${bb} · +${Math.round((G.bsmTowerMult(me) - 1) * 100)}% tower`); } }
  $('lvlBadge').textContent = me.level; $('xpFill').style.width = `${Math.min(100, (me.xp / me.xpNext) * 100)}%`; $('xpText').textContent = `Level ${me.level} · ${fmt(me.xp)} / ${fmt(me.xpNext)} XP`;
  const keys = me.keys.common + me.keys.rare + me.keys.legendary;
  $('chipKeys').classList.toggle('hidden', !keys); $('chipKeys').textContent = `🔑 ${keys} key${keys > 1 ? 's' : ''}`; $('crateDot').classList.toggle('hidden', !keys);
  { const stored = Object.values(me.boostInv || {}).reduce((a, n) => a + n, 0);
    setHTML('boostChips', Object.entries(me.boosts).map(([k, ms]) => `<span class="chip on" data-boosts="1">${G.BOOSTS[k].icon} ${escHTML(G.BOOSTS[k].name)} ${Math.ceil(ms / 60000)}m</span>`).join('') + (stored ? `<span class="chip boostinv" data-boosts="1">🚀 ${stored} boost${stored > 1 ? 's' : ''} ready · C</span>` : '')); }
  if (modalKind === 'boosts') liveRefresh();
  if (modalKind === 'crates') {   // keep the crate buttons' key counts live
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
  { const top = M.rank >= 25, need = top ? G.prestigeCost(M.prestige) : G.rankCost(M.rank, M.prestige), have = M.shards || 0;
    setText('mpNextLbl', top ? '🌟 Prestige' : `⬆️ Rank ${G.RANKS[M.rank + 1]}`); setText('mpNextVal', `💠 ${fmt(have)} / ${fmt(need)}`); $('mpNextFill').style.width = Math.min(100, (have / need) * 100) + '%'; $('mpNextFill').classList.toggle('ready', have >= need); }
  $('mpBpRow').classList.toggle('hidden', !!G.prisonLv(me, 'autosell')); $('mpSell').classList.toggle('hidden', !!G.prisonLv(me, 'autosell'));
  { const lv = G.skillLevel(M.xp || 0), a = G.SKILL_XP[lv], b = G.SKILL_XP[Math.min(G.MINING_MAX, lv + 1)]; setText('mpLevel', lv >= G.MINING_MAX ? `${lv} (max)` : `Lv ${lv}`); $('mpLevel').title = `${fmt(M.xp || 0)} / ${fmt(b)} XP`; $('mpLevelFill').style.width = lv >= G.MINING_MAX ? '100%' : `${Math.min(100, ((M.xp - a) / (b - a)) * 100)}%`; }
  $('mpBp').textContent = `${used}/${cap}`; $('mpBpFill').style.width = `${Math.min(100, (used / cap) * 100)}%`; setText('mpShards', fmt(M.shards || 0));
  $('mpMult').textContent = 'x' + fmt(G.mineSellMult(M.rank, M.prestige, G.skillLevel(M.xp || 0)));
  { const C = M.ctr && M.ctr.list, best = C && C.length ? C.reduce((a, x) => (x.prog / x.n > a.prog / a.n ? x : a)) : null; setText('mpCtr', best ? `${Math.min(100, Math.floor((best.prog / best.n) * 100))}% · ${C.length} open` : '—');
    const left = (S.mineRush || 0) - performance.now(); setText('mpRush', left > 0 ? `⚡ ${Math.ceil(left / 1000)} s!` : 'soon'); $('mpRush').classList.toggle('up', left > 0); }
  if (mineBlocks) { let left = 0; for (const v of mineBlocks) if (v) left++; const mined = 1 - left / mineBlocks.length, at = G.MINE.resetAt; setText('mpReset', `${Math.round(mined * 100)}%`); $('mpReset').title = `The mine refills at ${Math.round(at * 100)}% mined`; $('mpResetFill').style.width = Math.min(100, (mined / at) * 100) + '%'; }
  $('mpMax').disabled = M.rank >= 25 || (M.shards || 0) < G.rankCost(M.rank, M.prestige);
  $('mpRankup').textContent = M.rank >= 25 ? '🌟 Prestige' : `⬆️ Rank up`;
  $('mpRankup').disabled = (M.shards || 0) < (M.rank >= 25 ? G.prestigeCost(M.prestige) : G.rankCost(M.rank, M.prestige));
}
$('boostChips').addEventListener('click', (e) => { if (e.target.closest('[data-boosts]')) openModal('boosts'); });
$('mpSell').onclick = () => send({ t: 'mineSell' });
$('chipVault').onclick = () => { if (S.inMine) send({ t: 'leaveMine' }); else send({ t: 'travel', to: 'home' }); toast('💰 Walk up to the Tower Core in the middle of your ground floor and press F to collect.', 'info'); };
$('nextFloorRow').onclick = () => openModal('tower');
$('mpRankup').onclick = () => send({ t: S.me && S.me.mine.rank >= 25 ? 'prestige' : 'rankup' });
$('mpLeave').onclick = () => send({ t: 'leaveMine' });
$('mpEnchant').onclick = () => openModal('enchants');
$('mpMax').onclick = () => { send({ t: 'rankupMax' }); $('mpMax').blur(); };
for (const id of ['mpSell', 'mpRankup', 'mpLeave', 'mpEnchant', 'mpMax']) $(id).addEventListener('mouseup', (e) => e.currentTarget.blur());

let lbTab = 'top', prestigeTab = 'tower';
const LB_TABS = {
  players:  { icon: '👥', title: 'Players',  by: 'online now, then level',          val: (r) => (r.on ? '🟢 online' : 'offline'),             cols: [['Level', (r) => 'Lv ' + (r.lv || 1)], ['Where', (r) => r.w || '—']], full: true },
  top:      { icon: '💰', title: 'Tycoons',  by: 'total earned',                    val: (r) => '$' + fmt(r.v),                                 cols: [['Level', (r) => 'Lv ' + (r.lv || 1)], ['🏙️ Floors', (r) => lbInfo(r.n) ? fmt(lbInfo(r.n)[1]) : '—'], ['💵 Cash', (r) => lbInfo(r.n) ? '$' + fmt(lbInfo(r.n)[3]) : '—'], ['Mine', (r) => r.m || '—']],
              sub: (r) => { const I = lbInfo(r.n); return `Lv ${r.lv || 1} · 🏙️ ${I ? I[1] : '?'}F · 💵 $${I ? fmt(I[3]) : '?'}`; } },
  miners:   { icon: '⛏️', title: 'Miners',   by: 'Mine Mastery (tower bonus)',      val: (r) => `+${fmt(Math.round((r.x - 1) * 100))}%`,     cols: [['Rank', (r) => r.r], ['Mining', (r) => 'Lv ' + (r.ml || 1)], ['Blocks', (r) => fmt(r.m || 0)]] },
  builders: { icon: '🏛️', title: 'Builders', by: 'Great Works points',              val: (r) => fmt(r.v),                                       cols: [['Title', (r) => r.r || '—'], ['🏙️', (r) => fmt((r.ws && r.ws.tower) || 0)], ['⛏️', (r) => fmt((r.ws && r.ws.mine) || 0)], ['🔫', (r) => fmt((r.ws && r.ws.bsm) || 0)]] },
  delvers:  { icon: '🔫', title: 'Delvers',  by: 'deepest Basement floor',          val: (r) => 'B' + r.v,                                      cols: [['Combat', (r) => 'Lv ' + (r.cl || 1)], ['Kills', (r) => fmt(r.k || 0)]] },
  ranchers: { icon: '🌾', title: 'Farmers', by: 'Farm Coins earned (stand + Capital market)', val: (r) => '🪙 ' + fmt(r.v || 0), cols: [['Farm', (r) => 'Lv ' + (r.fl || 1)], ['Plots', (r) => fmt(r.pl || 0)], ['Coops', (r) => fmt(r.co || 0)], ['Ride', (r) => (window.FARM ? window.FARM.VEHICLES[r.vh || 0].icon : '')], ['Hauled', (r) => fmt(r.ha || 0)], ['Farmhands', (r) => `${r.w || 0}/${r.cr || 0}`]] },
};
const lbList = (lb, k) => (k === 'top' ? lb.top : lb[k]) || [];
const lbInfo = (n) => (S.lb && S.lb.info && S.lb.info[n]) || null;
const ago = (t) => { if (!t) return '—'; const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : Math.floor(m / 1440) + ' d ago'; };
const playedFor = (s) => (s >= 3600 ? Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' m' : Math.floor(s / 60) + ' m');
/* every stat we know about a player, for the Tab screen (👥 board columns and the details under a clicked row) */
const LB_INFO_COLS = [['Level', (I) => 'Lv ' + I[0]], ['🏙️ Floors', (I) => fmt(I[1]) + (I[2] ? ` · 🔱${I[2]}` : '')], ['💵 Cash', (I) => '$' + fmt(I[3])], ['💰 Earned', (I) => '$' + fmt(I[4])],
  ['⛏️ Mine', (I) => `${I[5]} · Lv ${I[6]}`], ['🔫 Basement', (I) => (I[7] ? 'B' + I[7] : 'none') + ` · ⚔️ Lv ${I[8]}`], ['🐾 Ranch', (I) => (I[14] ? fmt(I[14]) + ' critters · ' + (I[13] || 0) + ' 📖' : 'none')], ['⏱️ Played', (I) => playedFor(I[9])], ['📍 Seen', (I) => I[10] || ago(I[11])]];
let lbOpen = null;   /* the player whose details are open on the Tab screen */
const lbPos = (i) => (i < 3 ? ['🥇', '🥈', '🥉'][i] : String(i + 1));
const lbWho = (r) => el('span', { class: 'lbname' }, el('span', { class: 'dot' + (r.on ? ' on' : '') }), el('b', { style: `color:${r.c}` }, r.n), r.tg ? el('span', { class: 'lbtag' }, r.tg) : null);
// HUD: the top 5 of one board (plus you, if you're further down), one clean line each. Tab opens the full board.
function renderLB() {
  const lb = S.lb; if (!lb) return; const ol = $('lbList'); ol.innerHTML = '';
  if (!LB_TABS[lbTab]) lbTab = 'top';
  const tabs = $('lbTabs'); tabs.innerHTML = '';
  for (const [k, T] of Object.entries(LB_TABS)) tabs.append(el('button', { class: 'lbtab' + (lbTab === k ? ' on' : ''), title: `Top ${T.title}: ${T.by}`, onclick: () => { lbTab = k; uiRemember(); renderLB(); sfx('click'); } }, lbTab === k ? `${T.icon} ${T.title}` : T.icon));
  const T = LB_TABS[lbTab], list = lbTab === 'players' ? lbList(lb, 'players').filter((r) => r.on) : lbList(lb, lbTab), myName = S.me && S.me.name, mi = list.findIndex((r) => r.n === myName);   /* 👥 on the HUD: everyone online */
  const row = (r, i) => el('li', { class: 'lbr' + (r.n === myName ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : '') + (T.sub ? ' sub' : '') }, el('span', { class: 'lbpos' }, lbPos(i)),
    T.sub ? el('span', { class: 'lbwho2' }, lbWho(r), el('span', { class: 'lbsub' }, T.sub(r))) : lbWho(r), el('b', { class: 'lbval' }, T.val(r)));
  const N = lbTab === 'players' ? 12 : 10;   /* 🏆 top 10 on the HUD */
  list.slice(0, N).forEach((r, i) => ol.append(row(r, i)));
  if (mi >= N) ol.append(el('li', { class: 'lbgap' }, '⋯'), row(list[mi], mi));
  if (!list.length) ol.append(el('li', { class: 'lbempty' }, 'Nobody yet. Be the first!'));
  $('online').textContent = `${T.by} · 🟢 ${lb.online} online · Tab: full board`;
  if (modalKind === 'ranks') renderModal();
}
// Full leaderboard (Tab): every board, top 20, with the stats behind each rank
let ranksTab = null;
function renderRanks(body) {
  const lb = S.lb; if (!lb) { body.append(el('div', { class: 'small muted' }, 'Loading…')); return; }
  const cur = ranksTab || lbTab, T = LB_TABS[cur] || LB_TABS.top, list = lbList(lb, cur), myName = S.me && S.me.name;
  body.append(el('div', { class: 'lbtabs' }, ...Object.entries(LB_TABS).map(([k, X]) => el('button', { class: 'lbtab' + (cur === k ? ' on' : ''), onclick: () => { ranksTab = k; sfx('click'); renderModal(); } }, `${X.icon} ${X.title}`))),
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
  const log = $('chatLog'), div = document.createElement('div');
  if (c.from) { const n = document.createElement('b'); n.textContent = c.from + ': '; n.style.color = c.color || '#fff'; div.append(n, document.createTextNode(c.text)); }
  else { div.className = c.kind || 'sys'; div.textContent = c.text; }
  const stick = log.scrollTop + log.clientHeight >= log.scrollHeight - 20; log.append(div); while (log.children.length > 120) log.firstChild.remove(); if (stick) log.scrollTop = log.scrollHeight;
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
const LIVE_MODALS = ['ranch', 'armory', 'prestige', 'works', 'enchants', 'base', 'travel', 'profile', 'tower', 'config', 'lines', 'medals', 'style', 'enchants'];
const feedbackDraft = { cat: 'idea', text: '' };
const ODDS_OPEN = new Set();   /* which crate odds lists are open (survives the menu re-rendering) */
let armoryTab = 'guns', workshopTab = 'ench', profileTab = 'daily', guildForm = { name: '', tag: '' };
// menu hotkeys (used inside menus too: same key closes, another key switches)
// ---------- Hotkeys: ONE table drives the keys, the toolbar badges, the Menu key list and the help ----------
// Menus are letters (mostly their first letter), places are numbers 1-5 (in the Basement Q / E switch guns), Tab = leaderboard, M = map.
const KEY_MODAL = { j: 'goals', b: 'lines', v: 'tower', k: 'prestige', c: 'crates', g: 'style', p: 'profile', o: 'guild', l: 'works', tab: 'ranks' };
const TRAVEL_KEYS = { '1': 'home', '2': 'mine', '3': 'basement', '4': 'ranch', '5': 'capital', '6': 'casino' };
const KEY_GROUPS = [
  ['📋 Menus', [['J', '📜 Goals (objective & daily quests)'], ['B', '🛒 Lines'], ['V', '🏙️ Tower & medals'], ['K', '🌟 Perks (Prestige Shop)'], ['C', '🎁 Crates & boosts'], ['G', '🧍 Style'], ['P', '⭐ Profile & quests'], ['O', '🛡️ Guild'], ['L', '🏛️ Great Works'], ['Tab', '🏆 Leaderboard'], ['M', '🌍 World map'], ['Esc', 'close a menu']]],
  ['🧭 Go to', [['1 · H', '🏠 Your tower'], ['2', '⛏️ Mine'], ['3', '🔫 Basement'], ['4', '🐾 Ranch'], ['5', '👑 Capital'], ['6', '🎰 Casino']]],
  ['🎮 Play', [['WASD', 'walk'], ['Shift', 'sprint'], ['Space', 'jump (twice: ragdoll)'], ['F', 'use / collect / hit the boss'], ['R', 'dodge-roll · mine: back to the top'], ['U · Shift+U', 'upgrade machine · max'], ['Q / E', 'turn · Basement: switch gun'], ['T', 'auto-fire / mine / tap'], ['C', 'Basement: slide'], ['PgUp · PgDn', 'tower floor up / down'], ['Enter', 'chat (/g = guild)'], ['F5 · wheel', '📷 third person'], ['N', '🎥 free camera'], ['Right mouse', 'free the cursor']]],
];
const keysGrid = () => el('div', { class: 'keys-groups' }, ...KEY_GROUPS.map(([t, rows]) => el('div', { class: 'keys-group' }, el('div', { class: 'keys-gt' }, t), ...rows.map(([k, d]) => el('div', { class: 'kv' }, el('kbd', {}, k), el('span', {}, d))))));
// tabs that jump between sibling menus (Crates / Boosts, Tower / Medals)
const navTabs = (cur, list) => el('div', { class: 'lbtabs' }, ...list.map(([k, label]) => el('button', { class: 'lbtab' + (cur === k ? ' on' : ''), onclick: () => { if (k !== cur) { sfx('click'); openModal(k); } } }, label)));
// remembered per menu: scroll position (this session) and the tabs you were on (saved in the browser)
const modalScroll = {}; let uiLoaded = false;
function uiRemember() {
  if (!uiLoaded) { uiLoaded = true; try { const u = JSON.parse(store.get('ct3_ui') || '{}'); if (u.p && u.p !== 'wardrobe') profileTab = u.p; if (u.pr) prestigeTab = u.pr; if (u.st) styleTab = u.st; if (u.ss) styleSlot = u.ss; if (u.ts) towerSlot = u.ts; if (u.tl !== undefined) towerShowLocked = u.tl; if (u.lb && LB_TABS[u.lb]) lbTab = u.lb; } catch {} return; }
  store.set('ct3_ui', JSON.stringify({ p: profileTab, pr: prestigeTab, st: styleTab, ss: styleSlot, ts: towerSlot, tl: towerShowLocked, lb: lbTab }));
}
function openModal(kind, arg) {
  const box = document.querySelector('#modal .modal-box'), switching = kind !== modalKind; if (modalKind && switching) modalScroll[modalKind] = box.scrollTop; if (kind === 'project') kind = 'works'; unlockLook(); if (!modalKind) sfx('open'); if (kind === 'lines' && modalKind !== 'lines') linesFloor = null; modalKind = kind; configTarget = arg || null; $('modal').classList.remove('hidden'); renderModal(); if (switching) box.scrollTop = modalScroll[kind] || 0; if (kind === 'base') requestMap(); }
function closeModal() { if (modalKind) { sfx('close'); modalScroll[modalKind] = document.querySelector('#modal .modal-box').scrollTop; } modalKind = null; $('modal').classList.add('hidden'); }
// Live menus follow your cash/levels, but rebuilding the whole panel on every 4 Hz update made them flicker, cost a
// lot of frame time, and ate clicks (mouse down on a button, the panel is rebuilt, mouse up lands on a new button).
// Now: at most ~1.5 refreshes a second, and never while a mouse button is held inside the panel.
let modalPress = false, liveAt = 0, livePending = false;
$('modal').addEventListener('pointerdown', () => { modalPress = true; });
addEventListener('pointerup', () => { if (!modalPress) return; modalPress = false; if (livePending) setTimeout(liveRefresh, 60); });
function liveRefresh() {
  if (!modalKind) { livePending = false; return; }
  const now = performance.now();
  if (modalPress || now - liveAt < 650) { if (!livePending) { livePending = true; setTimeout(() => { livePending = false; liveRefresh(); }, 700); } return; }
  liveAt = now; livePending = false; renderModal();
}
$('modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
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
// 🐾 the Critter Ranch menu, made on first use (public/ranch.js)
let _ranchUI = null; const ranchUI = () => _ranchUI || (_ranchUI = createRanchUI({ S, send, el, fmt, toast, sfx, openModal, renderModal, closeModal }));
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
  const mine = new Set(S.me.claims), canClaim = (x, y) => false && !owners.has(G.ck(x, y)) && !G.isHubChunk(x, y) && G.DIRS.some(([a, b]) => mine.has(G.ck(x + a, y + b))) && districtOpenC(...G.districtOfChunk(x, y));
  g.clearRect(0, 0, c.width, c.height);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = mapData.cx - r + i, y = mapData.cy - r + j, k = G.ck(x, y), o = owners.get(k), [dx, dy] = G.districtOfChunk(x, y), open = districtOpenC(dx, dy);
    g.fillStyle = G.isHubChunk(x, y) && open ? '#cbbd9c' : o ? o[2] : open && G.isRoadChunk(x, y) ? '#3b3f48' : open ? '#2f5f2c' : '#1a2230';
    g.globalAlpha = o && !mine.has(k) ? 0.65 : 1; g.fillRect(i * cell + 1, j * cell + 1, cell - 2, cell - 2); g.globalAlpha = 1;
    if (mine.has(k)) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(i * cell + 2, j * cell + 2, cell - 4, cell - 4); }
    if (canClaim(x, y)) { g.fillStyle = 'rgba(255,210,63,.35)'; g.fillRect(i * cell + 3, j * cell + 3, cell - 6, cell - 6); g.fillStyle = '#ffd23f'; g.font = `${Math.floor(cell * 0.6)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+', i * cell + cell / 2, j * cell + cell / 2); }
    if (o && o[4]) { g.fillStyle = '#ff4d6d'; g.fillRect(i * cell + cell - 6, j * cell + 2, 4, 4); }
  }
  const [px, py] = G.chunkOf(S.x, S.y); g.fillStyle = '#fff'; g.beginPath(); g.arc((px - mapData.cx + r + 0.5) * cell, (py - mapData.cy + r + 0.5) * cell, cell * 0.2, 0, 7); g.fill();
  c.onclick = (e) => {
    const rect = c.getBoundingClientRect(), i = Math.floor(((e.clientX - rect.left) / rect.width) * N), j = Math.floor(((e.clientY - rect.top) / rect.height) * N);
    const x = mapData.cx - r + i, y = mapData.cy - r + j;
    if (canClaim(x, y)) { if (S.me.cash < G.claimCost(S.me.claims.length)) return toast(`Claiming costs $${fmt(G.claimCost(S.me.claims.length))}.`, 'err'); send({ t: 'claim', cx: x, cy: y }); setTimeout(requestMap, 300); }
    else { const o = owners.get(G.ck(x, y)); if (o) toast(`${o[3]}'s land${o[4] ? ' ⚔️ Contested' : ' 🕊️ Safe'}${o[5] ? ' · online' : ''}`); }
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
function upgradeBtn(label, cost, onclick, primary) {
  const me = S.me; return el('button', { class: 'btn' + (primary ? ' primary' : ''), disabled: !(cost > 0) || me.cash < cost, onclick }, cost > 0 ? `${label}: $${fmt(cost)}` : label);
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
      upgradeBtn('⬆️ Upgrade everything +1', total, () => send({ t: 'upgradeMany', scope: 'all' }), true),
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
const BTN = { list: [], consoles: [], sig: null, hover: null };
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
const _iconCache = new Map();
function buttonIcon(kind, big) {
  const st = BTN_STYLE[kind]; if (!st) return null; const g = new THREE.Group();
  for (const [geo, mat, x, y, z] of st.icon()) { const m = new THREE.Mesh(geo, keep(mat)); m.position.set(x, y, z); m.castShadow = true; g.add(m); }
  g.scale.setScalar(big ? 1.5 : 1); return g;
}
const deskMat = std('#1e293b', { metal: 0.6, rough: 0.4 }), panelMat = std('#334155', { metal: 0.7, rough: 0.3 }), rimMat = std('#cbd5e1', { metal: 0.8, rough: 0.25 }), stripMat = glow('#fde68a', 1.4);
const plinthMat = std('#0f172a', { metal: 0.5, rough: 0.5 }), bezelMat = std('#0b1220', { metal: 0.4, rough: 0.6 }), edgeMat = glow('#38bdf8', 1.6);
function clearButtons() { for (const c of BTN.consoles) { c.removeFromParent(); disposeTree(c); } BTN.consoles = []; BTN.list = []; BTN.hover = null; BTN.spins = []; }
// A desk with a tilted button panel. (x, z) is the desk's centre; it faces +z (south) unless face is given.
const CON_MAT = { hazard: keep(HAZARD_MAT), vent: std('#0b1220', { metal: 0.3, rough: 0.7 }), pipe: std('#475569', { metal: 0.75, rough: 0.3 }), yellow: std('#eab308', { metal: 0.4, rough: 0.4 }),
  amber: glow('#f59e0b', 2.4), green: glow('#4ade80', 2.4), cyan: glow('#22d3ee', 2.2), blue: glow('#38bdf8', 0.9), steel: std('#94a3b8', { metal: 0.85, rough: 0.25 }) };
/* 🗄️ the pedestal under the buttons has its own look per kind: line desks (vents, cable conduit, status lamp), the line-sale
   kiosk (hazard plinth and a beacon on a pole), Build Floor (construction pylons with beacons and a blueprint board) and the
   Upgrade Station (glowing tech columns and a holo ring) */
function consoleDecor(g, style, w, deskH, lamp) {
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  if (style === 'line') {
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
  const strip = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, w * 0.8, 4, 10), stripMat); strip.rotation.z = Math.PI / 2; strip.position.set(0, deskH * 0.55, 0.168);
  const edges = [-1, 1].map((sx) => { const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, deskH - 0.2, 4, 8), edgeMat); e.position.set(sx * (w / 2 - 0.05), 0.07 + (deskH - 0.14) / 2, 0.16); return e; });
  const panel = new THREE.Group(); panel.position.set(0, deskH + 0.03, 0); panel.rotation.x = 0.5;   // tilted toward the player
  panel.add(new THREE.Mesh(rbox(w + 0.06, 0.05, 0.54, 0.024, 2), bezelMat)); { const face = new THREE.Mesh(rbox(w - 0.06, 0.06, 0.42, 0.028, 2), panelMat); face.position.y = 0.012; panel.add(face); }
  if (style === 'buy' || style === 'build') plinth.material = CON_MAT.hazard;
  g.add(plinth, desk, strip, ...edges, panel); consoleDecor(g, style, w, deskH, lamp);
  if (header) { const hs = cachedSprite(header, { color: headerColor, size: 40, scale: big ? 0.55 : 0.36 }); hs.position.set(0, deskH + (big ? 1.0 : 0.74), -0.05); g.add(hs); }
  buttons.forEach((b, i) => {
    const bx = -((n - 1) * gap) / 2 + i * gap, capY = big ? 0.115 : 0.09;
    const bs = BTN_STYLE[b.kind] || BTN_STYLE.dropper, cg = bs.cap === 'cap' ? (big ? BTN_GEO.capBig : BTN_GEO.cap) : BTN_GEO[bs.cap + (big ? 'Big' : '')];
    const cap = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.9, roughness: 0.35, metalness: bs.cap === 'cap' ? 0 : 0.2 }));
    const rim = new THREE.Mesh(big ? BTN_GEO.rimBig : BTN_GEO.rim, rimMat); rim.position.set(bx, 0.045, 0); cap.position.set(bx, capY, 0); panel.add(rim, cap);
    const ic = buttonIcon(b.kind, big); if (ic) { ic.position.set(bx, 0.05, big ? -0.2 : -0.16); ic.rotation.x = -0.5; panel.add(ic); }
    const label = cachedSprite(b.label, { color: '#fff', size: 40, scale: big ? 0.4 : 0.26, bg: 'rgba(0,0,0,.55)' });
    label.position.set(bx, deskH + (big ? 0.55 : 0.38) + (n > 4 && !big ? (i % 2) * 0.13 : 0), 0.1); g.add(label);
    const wp = new THREE.Vector3(bx, 0, 0).applyEuler(g.rotation).add(g.position);
    const bt = { g, cap, capY, label, cost: b.cost, action: b.action, info: b.info, title: b.title, machine: b.machine, big: !!big, press: 0, x: wp.x, z: wp.z, hit: [cap] };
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
  const place = (S0, buttons, header, opts = {}) => { const w = consoleWidth(buttons.length); makeConsole({ x: F.x0 + S0.x0 + 0.1 + w / 2, z: F.y0 + S0.row + 1.45, y: y0, header, buttons, ...opts }); };
  for (let slot = 0; slot < G.LINES.PER_FLOOR; slot++) {
    const L = lineInfo(all, F, f, slot); if (!L) continue;
    const S0 = G.LINE_SLOTS[slot], d = L.dropper, dl = G.levelOf(d), dMax = dl >= G.maxLevel('dropper'), dc = dMax ? 0 : nextCost(d), buttons = [];
    buttons.push({ kind: 'dropper', label: `🏭 ${priceTag(dc)}`, cost: dc, machine: d, title: 'Dropper', action: () => upgradeTarget(d, 1),
      info: upInfo(`Dropper ${G.tierName('dropper', dl)}${dMax ? '' : ' → ' + G.tierName('dropper', dl + 1)}`, G.tierStat('dropper', dl), dMax ? '' : G.tierStat('dropper', dl + 1), dMax) });
    for (const u of L.ups) {
      const ul = G.levelOf(u), uMax = ul >= G.maxLevel('upgrader'), uc = uMax ? 0 : nextCost(u);
      buttons.push({ kind: 'upgrader', label: `✨ ${priceTag(uc)}`, cost: uc, machine: u, title: 'Ore Upgrader', action: () => upgradeTarget(u, 1), info: upInfo('Ore Upgrader', `ore value ×${G.upgraderMult(ul)}`, `×${G.upgraderMult(ul + 1)}`, uMax) });
    }
    if (L.freeAddon) { const ac = G.addonCost(G.absF(S.me.asc, f) + slot / 10, L.ups.length); buttons.push({ kind: 'addon', label: `➕ ${priceTag(ac)}`, cost: ac, title: 'Add an Ore Upgrader', action: () => send({ t: 'buyAddon', f, slot }), info: `Add an Ore Upgrader to this line (${L.ups.length + 1}/${G.LINES.UPG_AT.length})<br><span class="muted">ore riding through is worth ×${G.upgraderMult(0)} or more</span>` }); }
    if (L.exp) { const el_ = G.levelOf(L.exp), eMax = el_ >= G.maxLevel('export'), ec = eMax ? 0 : nextCost(L.exp); buttons.push({ kind: 'export', label: `📦 ${priceTag(ec)}`, cost: ec, machine: L.exp, title: 'Export Dock', action: () => upgradeTarget(L.exp, 1), info: upInfo('Export Dock', G.tierStat('export', el_) || '+0% bonus cash per item', G.tierStat('export', el_ + 1), eMax) }); }
    const LP = G.lineProgress(all, F, f, slot), lpct = Math.round((LP.pts / LP.max) * 100), todo = lpct >= 100 ? '✅ maxed' : `· ${lpct}% upgraded`;
    place(S0, buttons, `Line ${slot + 1} · ${G.ITEMS[G.oreOfFloor(G.absF(S.me.asc, d.f))].name} ${fmt(G.ITEMS[G.oreOfFloor(G.absF(S.me.asc, d.f))].price * G.lineValueMult(slot, d.f))} · ${G.tierName('dropper', dl)} ${todo}`, { headerColor: lpct >= 100 ? '#86efac' : undefined, lamp: lpct >= 100 ? 'green' : 'amber' });
  }
  // 🛒 the next free line slot: a ghost outline on the floor and a console to buy it
  const used = G.usedSlots(all, F, f);
  if (used.size < G.LINES.PER_FLOOR) {
    let slot = 0; while (used.has(slot)) slot++;
    const S0 = G.LINE_SLOTS[slot], cost = G.lineCost(G.absF(S.me.asc, f), used.size);
    const ghost = new THREE.Mesh(box(G.LINES.LEN, 0.04, 0.9), GHOST_MAT); ghost.position.set(F.x0 + S0.x0 + G.LINES.LEN / 2, y0 + 0.03, F.y0 + S0.row + 0.5); btnRoot.add(ghost); BTN.consoles.push(ghost);
    place(S0, [{ kind: 'buy', label: `🛒 ${priceTag(cost)}`, cost, title: 'Buy a conveyor line', action: () => send({ t: 'buyLine', f, slot }), info: `Buy conveyor line ${used.size + 1} of ${G.LINES.PER_FLOOR} on this floor<br><span class="muted">Dropper → conveyors → Export Dock</span>` }], `🛒 Line ${used.size + 1}/${G.LINES.PER_FLOOR} for sale`, { headerColor: '#86efac', style: 'buy' });
  }
  // 🏗️ your top floor: a console that builds the next floor (or tells you to Ascend when the set is full)
  if (f === S.me.floors - 1) {
    const cap = G.maxFloorsFor(S.me.asc), bx = F.x0 + 5.6, bz = F.y0 + 0.75;
    if (S.me.floors < cap) {
      const cost = G.floorPrice(S.me, S.me.floors), nf = S.me.floors + 1, ore = G.oreOfFloor(G.absF(S.me.asc, S.me.floors));
      makeConsole({ x: bx, z: bz, y: y0, big: true, style: 'build', headerColor: '#86efac', header: `🏗️ BUILD FLOOR ${nf}`, buttons: [{ kind: 'build', label: `🏗️ ${priceTag(cost)}`, cost, title: `Build floor ${nf}`, action: () => send({ t: 'buildFloor', n: 1 }),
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
  const buttons = [{ kind: 'all', label: `⬆ All ${priceTag(everything)}`, cost: everything, title: 'Upgrade everything', action: () => send({ t: 'upgradeMany', scope: 'all', f }), info: `Every machine on floor ${f + 1} goes up one level<br><span class="muted">cheapest first, as far as your cash goes</span>` }];
  for (const k of ['dropper', 'upgrader', 'export']) {
    const list = mine.filter((q) => q.k === k); if (!list.length) continue; const cost = bulkCost(list), lowest = Math.min(...list.map(G.levelOf));
    buttons.push({ kind: k === 'export' ? 'export' : k, label: `${ICON[k]} ${priceTag(cost)}`, cost, title: `All ${G.MACHINES[k].name}s`, action: () => send({ t: 'upgradeMany', scope: 'kind', k, f }), info: `All ${list.length} ${G.MACHINES[k].name}s on this floor +1 level<br><span class="muted">lowest is ${G.tierName(k, lowest)}: ${G.tierStat(k, lowest)}</span>` });
  }
  makeConsole({ x: sx, z: sz, y: y0, big: true, style: 'station', header: `🔧 UPGRADE STATION · floor ${f + 1}`, buttons });
}
function pressButton(b) {
  if (!b) return false;
  b.press = 0.2;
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
  const inside = home && S.towerChunk === home.k && !S.inMine && !S.map;
  const sig = inside ? home.machines : null;
  if (sig !== BTN.sig || S.f !== BTN.f || bulkUnlocked() !== BTN.bulk || (S.me && S.me.asc) !== BTN.asc || (S.me && S.me.floors) !== BTN.floors || (S.me && S.me.topLines) !== BTN.top || (S.me && S.me.topReady) !== BTN.ready) { BTN.top = S.me && S.me.topLines; BTN.ready = S.me && S.me.topReady; BTN.sig = sig; BTN.f = S.f; BTN.bulk = bulkUnlocked(); BTN.asc = S.me && S.me.asc; BTN.floors = S.me && S.me.floors; if (inside) { rebuildButtons(home, S.f); const r = mergeStatic(btnRoot, (o) => !!o.userData.btn || o.material === GHOST_MAT); BTN.consoles.push(...r.made); } else clearButtons(); }   /* ~150 console meshes -> a few draws */
  btnRoot.visible = !!inside;
  const locked = aimLocked();
  if (!inside) { $('btnInfo').classList.add('hidden'); $('crosshair').classList.remove('hot'); if (cv.style.cursor) cv.style.cursor = ''; return; }
  // locked: what the crosshair points at · free mouse: what the cursor is over (one cursor either way)
  BTN.hover = !firstPerson() || modalKind ? null : locked ? buttonAt(0, 0) : buttonAt((S.mouse.x / innerWidth) * 2 - 1, -(S.mouse.y / innerHeight) * 2 + 1);
  const want = BTN.hover && !locked ? 'pointer' : ''; if (cv.style.cursor !== want) cv.style.cursor = want;
  const pulse = Math.sin(performance.now() / 250) * 0.25;
  if (BTN.spins) for (const r of BTN.spins) { r.rotation.z += dt * 1.2; r.position.y += Math.sin(performance.now() / 600) * 0.0008; }
  for (const b of BTN.list) {
    const ok = b.cost > 0 && me.cash >= b.cost, col = !(b.cost > 0) ? 0xfacc15 : ok ? 0x22c55e : 0xef4444;
    b.cap.material.color.setHex(col); b.cap.material.emissive.setHex(col); b.cap.material.emissiveIntensity = (b === BTN.hover ? 2.2 : 0.8) + (ok ? pulse : 0);
    b.press = Math.max(0, b.press - dt); b.cap.position.y = b.capY - (b.press > 0 ? 0.05 : 0); b.cap.scale.setScalar(b === BTN.hover ? 1.18 : 1);
  }
  $('crosshair').classList.toggle('hot', !!BTN.hover);
  const bi = $('btnInfo'), hb = BTN.hover;
  if (hb) {
    const ok = hb.cost > 0 && me.cash >= hb.cost, key = hb.info + ok + hb.cost;
    if (bi.dataset.k !== key) { bi.dataset.k = key; bi.innerHTML = `<b>${hb.title}</b><br>${hb.info}<div class="${!(hb.cost > 0) || ok ? 'up' : 'down'}">${!(hb.cost > 0) ? '⭐ Maxed' : ok ? `Click to buy · $${fmt(hb.cost)}` : `Need $${fmt(hb.cost)}`}</div>`; }
    bi.classList.toggle('free', !locked); if (!locked) { bi.style.left = S.mouse.x + 'px'; bi.style.top = S.mouse.y + 22 + 'px'; } else { bi.style.left = ''; bi.style.top = ''; }
    bi.classList.remove('hidden');
  } else bi.classList.add('hidden');
}

// ---------- conveyor lines (replaces the build menu) ----------
let linesFloor = null;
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
  };
  const list = el('div', { class: 'lm-list' });
  for (let slot = 0; slot < cap; slot++) {
    const r = { slot, d: null, row: null };
    r.name = el('span', { class: 'lm-nm' }); r.ips = el('div', { class: 'lm-ips' }); r.info = el('div', { class: 'lm-info small muted' });
    r.fill = el('i'); r.pct = el('span', { class: 'lm-pct small' });
    r.drop = lmBtn('', "Upgrade this line's dropper (right-click: as far as you can afford)", () => r.d && upgradeTarget(r.d, 1), () => r.d && upgradeTarget(r.d, 99));
    r.add = lmBtn('', 'Swap a conveyor of this line for an Ore Upgrader', () => send({ t: 'buyAddon', f: LM.f, slot }));
    r.max = lmBtn('primary', 'Max this line: dropper, Ore Upgraders and Export Dock, as far as your cash goes', () => (r.d ? send({ t: 'upgradeMany', scope: 'slot', f: LM.f, slot }) : send({ t: 'buyLine', f: LM.f, slot })));
    r.row = el('div', { class: 'lm-row' },
      el('div', { class: 'lm-c1' }, el('div', { class: 'lm-t' }, el('b', {}, `${slot + 1}`), swatch(ore), r.name), r.info),
      r.ips, el('div', { class: 'lm-prog' }, el('div', { class: 'lm-bar' }, r.fill), r.pct), r.drop, r.add, r.max);
    LM.rows.push(r); list.append(r.row);
  }
  LM.root = el('div', { class: 'lm' },
    el('h2', {}, '🛒 Conveyor lines'),
    el('div', { class: 'lm-head' }, H.prev, H.pick, H.next, el('div', { class: 'lm-htext' }, H.title, H.sub)),
    el('div', { class: 'lm-bar big' }, H.fill),
    el('div', { class: 'lm-actions' }, H.buy, H.buyAll, H.maxAll, el('span', { class: 'small muted' }, '← → change floor · right-click ⬆ Dropper to max it')),
    list);
  body.append(LM.root);
}
function updateLines() {
  const me = S.me, f = LM.f, H = LM.H, F = G.footOf(me.home), all = myTowerMachines(), cap = G.LINES.PER_FLOOR, cash = me.cash;
  const used = G.usedSlots(all, F, f), af = G.absF(me.asc, f), ore = G.oreOfFloor(af), next = G.lineCost(af, used.size), UPG = G.LINES.UPG_AT.length;
  lmSet(H.prev, 'disabled', f <= 0); lmSet(H.next, 'disabled', f >= me.floors - 1);
  if (H.pick.options.length !== me.floors) { H.pick.innerHTML = ''; for (let i = 0; i < me.floors; i++) H.pick.append(el('option', { value: i }, `Floor ${i + 1}`)); }
  lmSet(H.pick, 'value', String(f));
  lmSet(H.title, 'textContent', `Floor ${f + 1} of ${me.floors} · ${G.ITEMS[ore].name}`);
  const mine = all.filter((q) => (q.f || 0) === f), pr = G.floorProgress(mine, F, f), tier = Math.max(G.medalOfProgress(pr), (me.medals && me.medals[f]) | 0);
  let tot = 0, known = false, floorCheap = Infinity;
  for (const q of mine) if (G.canUpgrade(q.k) && G.levelOf(q) < G.maxLevel(q.k)) floorCheap = Math.min(floorCheap, nextCost(q));
  for (const r of LM.rows) {
    const L = lineInfo(all, F, f, r.slot); r.row.classList.toggle('empty', !L);
    if (!L) {
      r.d = null; lmSet(r.name, 'textContent', 'empty slot'); lmSet(r.info, 'textContent', ''); lmSet(r.ips, 'textContent', ''); lmVis(r.drop, false); lmVis(r.add, false); r.fill.style.width = '0%'; lmSet(r.pct, 'textContent', '');
      const can = used.size < cap; lmVis(r.max, can); lmSet(r.max, 'textContent', `🛒 $${fmt(next)}`); lmSet(r.max, 'disabled', !can || cash < next); continue;
    }
    const d = L.dropper, dl = G.levelOf(d), bl = L.belts.length ? Math.min(...L.belts.map(G.levelOf)) : 0, v = lineIps(f, r.slot); r.d = d;
    if (v !== null) { tot += v; known = true; }
    lmSet(r.name, 'textContent', `${fmt(G.ITEMS[ore].price * G.lineValueMult(r.slot, f))} each`);
    lmSet(r.info, 'textContent', `${G.tierName('dropper', dl)} · ${G.BELT_TIERS[Math.min(3, bl)].name} · ✨ ${L.ups.length}/${UPG}${L.exp ? ' · ' + G.tierName('export', G.levelOf(L.exp)) : ''}`);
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
  lmSet(H.sub, 'textContent', `${used.size}/${cap} lines · 💵 ${known ? '$' + fmt(tot) + '/s' : '…'} · ${tier ? G.MEDALS[tier - 1].icon + ' ' : ''}${medalNeedText({ pr, tier, next: G.MEDALS[tier] || null })}`);
  H.fill.style.width = Math.round(pr.frac * 100) + '%';
  if (used.size < cap) { lmSet(H.buy, 'textContent', `🛒 Buy line ${used.size + 1}: $${fmt(next)}`); lmSet(H.buy, 'disabled', cash < next); } else { lmSet(H.buy, 'textContent', '✅ Floor full'); lmSet(H.buy, 'disabled', true); }
  { const left = cap - used.size; let all = 0; for (let i = 0; i < left; i++) all += G.lineCost(af, used.size + i);
    lmVis(H.buyAll, left > 1); lmSet(H.buyAll, 'textContent', `🛒 Buy all ${left}: $${fmt(all)}`); lmSet(H.buyAll, 'disabled', left < 2 || cash < next); }   /* buys as many as you can afford */
  lmSet(H.maxAll, 'textContent', floorCheap < Infinity ? '⏫ Max the whole floor' : '⭐ Floor maxed'); lmSet(H.maxAll, 'disabled', !(floorCheap < Infinity) || cash < floorCheap);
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
let styleTab = 'me', styleSlot = 'hat', towerSlot = 'glass', towerShowLocked = true, styleSearch = '', styleOwnedOnly = false, towerBuyable = false;
// search box + filter chips above a cosmetics grid (search matches names, rarity and colour words)
function styleTools(extra) {
  const inp = el('input', { class: 'search', type: 'search', placeholder: '🔍 Search…', value: styleSearch, oninput: (e) => { styleSearch = e.target.value; const pos = e.target.selectionStart; renderModal(); const n = document.querySelector('#modalBody input.search'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } });
  return el('div', { class: 'toolrow' }, inp, ...extra);
}
const chip = (label, on, toggle) => el('button', { class: 'chipbtn' + (on ? ' on' : ''), onclick: () => { toggle(); renderModal(); } }, label);
const matchSearch = (it) => !styleSearch || (it.name + ' ' + it.rarity + ' ' + (it.kind || '') + ' ' + (it.style || '')).toLowerCase().includes(styleSearch.toLowerCase());
function cosSwatch(c) {
  const bg = c.col === 'rainbow' || c.anim === 'rainbow' ? 'linear-gradient(90deg,#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7)' : c.col2 ? `linear-gradient(135deg,${c.col} 55%,${c.col2} 55%)` : (c.col || 'rgba(255,255,255,.08)');
  return el('span', { class: 'cswatch', style: `background:${bg}` }, c.col ? '' : G.SLOT_INFO[c.slot][0]);
}
// ---------- live 3D preview in the Style menu ----------
// A tiny second renderer (created on first use) shows your character turning slowly. The canvas is re-appended on every
// modal render because renderModal() wipes #modalBody; rendering only happens while the Character tab is open.
let stylePrev = null;
function stylePrevInit() {
  if (stylePrev) return stylePrev;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(260, 340, false);
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.1;
  const scene = new THREE.Scene(); scene.environment = ROOM_ENV; scene.environmentIntensity = 0.7;
  const camera = new THREE.PerspectiveCamera(34, 260 / 340, 0.1, 40); camera.position.set(2.5, 1.65, 2.9); camera.lookAt(0, 1.02, 0);
  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1f2937, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(3, 6, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xa5b4fc, 1.6); rim.position.set(-4, 3, -3); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.1, 40), new THREE.MeshStandardMaterial({ color: 0x172033, roughness: 0.9, metalness: 0.1 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.02, 6, 48), glow('#38bdf8', 2)); ring.rotation.x = Math.PI / 2; ring.position.y = 0.012; scene.add(ring);
  const pv = new PlayerView('You', '#38bdf8', { preview: true }); scene.add(pv.g);
  stylePrev = { renderer, scene, camera, pv, canvas: renderer.domElement };
  return stylePrev;
}
function stylePreviewPanel() {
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
  return el('div', { class: 'style-preview' }, P.canvas,
    el('div', { class: 'style-preview-btns' },
      el('button', { class: 'btn small-btn', title: 'Put on a random outfit from everything you own', onclick: rand }, '🎲 Random'),
      el('button', { class: 'btn small-btn', title: 'Take off every cosmetic', onclick: strip }, '🧺 Take off')));
}
function stylePreviewTick(dt, t) {
  if (!stylePrev || modalKind !== 'style' || styleTab !== 'me' || !S.me) return;
  const P = stylePrev; P.pv.update(dt, t, 0, 0, { self: true, face: t * 0.45, look: myLook(), yOff: 0 });
  P.renderer.render(P.scene, P.camera);
}
function renderStyle(body, me) {
  body.append(el('div', { class: 'lbtabs' }, ...[['me', '🧍 Character'], ['tower', '🏙️ Tower']].map(([k, label]) => el('button', { class: 'lbtab' + (styleTab === k ? ' on' : ''), onclick: () => { styleTab = k; renderModal(); sfx('click'); } }, label))));
  const tabs = (slots, cur, ownSet, pick) => el('div', { class: 'slot-tabs' }, ...slots.map((s) => { const all = G.cosOfSlot(s), n = all.filter((x) => ownSet.has(x.id)).length; return el('button', { class: 'lbtab' + (cur === s ? ' on' : ''), onclick: () => { pick(s); renderModal(); } }, `${G.SLOT_INFO[s][0]} ${G.SLOT_INFO[s][1]} ${n}/${all.length}`); }));
  if (styleTab === 'me') {
    const c = me.cos, own = new Set(c.own || []), eq = c.eq || {}, right = el('div', { class: 'style-controls' });
    const row = (label, items) => el('div', { class: 'style-row' }, el('span', { class: 'small muted' }, label), ...items);
    right.append(el('h2', {}, '🧍 Your character'),
      row('Skin', G.SKIN_TONES.map((col, i) => el('button', { class: 'sw' + (c.sk === i ? ' on' : ''), style: `background:${col}`, title: 'Skin tone', onclick: () => send({ t: 'setLook', sk: i }) }))),
      row('Hair', G.HAIR_STYLES.map((n, i) => el('button', { class: 'btn small-btn' + (c.hs === i ? ' primary' : ''), onclick: () => send({ t: 'setLook', hs: i }) }, n))),
      row('Hair colour', G.HAIR_COLORS.map((col, i) => el('button', { class: 'sw' + (c.hc === i ? ' on' : ''), style: `background:${col}`, onclick: () => send({ t: 'setLook', hc: i }) }))),
      tabs(G.PLAYER_SLOTS, styleSlot, own, (s) => { styleSlot = s; }));
    right.append(styleTools([chip('Owned only', styleOwnedOnly, () => { styleOwnedOnly = !styleOwnedOnly; })]));
    const cur = eq[styleSlot] || null, list = G.cosOfSlot(styleSlot).filter((it) => matchSearch(it) && (!styleOwnedOnly || own.has(it.id))).sort((a, b) => (own.has(b.id) - own.has(a.id)) || G.RARITY_ORDER.indexOf(a.rarity) - G.RARITY_ORDER.indexOf(b.rarity));
    const grid = el('div', { class: 'cosgrid' });
    grid.append(el('div', { class: 'coscard' + (!cur ? ' on' : ''), onclick: () => send({ t: 'equip', slot: styleSlot, id: null }) }, el('div', { class: 't' }, 'None'), el('div', { class: 'small muted' }, cur ? 'Take it off' : 'Wearing nothing')));
    for (const it of list) {
      const have = own.has(it.id), lvl = Object.entries(G.LEVEL_UNLOCKS).find(([, ref]) => ref.replace(':', '_') === it.id), R = G.COS_RARITY[it.rarity];
      const mil = it.mil !== undefined, unl = mil && G.msDone(me, it.mil);
      grid.append(el('div', { class: 'coscard' + (cur === it.id ? ' on' : have ? '' : unl ? ' buy' : ' locked'), style: `--rc:${R.col}`, onclick: have ? () => send({ t: 'equip', slot: styleSlot, id: it.id }) : unl ? () => send({ t: 'claimCos', id: it.id }) : null },
        cosSwatch(it), el('div', { class: 't' }, it.name), el('div', { class: 'small', style: `color:${R.col}` }, R.name),
        el('div', { class: 'small muted' }, cur === it.id ? '✓ Wearing' : have ? 'Click to wear' : mil ? (unl ? '🏅 Unlocked: click to claim' : `🏅 ${G.MILESTONES[it.mil].text}`) : lvl ? `Level ${lvl[0]}` : '🎁 Crates')));
    }
    right.append(grid, el('div', { class: 'small muted', style: 'margin-top:6px' }, 'Cosmetics drop from crates (C) and 🏅 milestone rewards unlock as you progress in every mode. 🧤 Hands and 🌈 Mythic items are very rare.'));
    body.append(el('div', { class: 'style-layout' }, stylePreviewPanel(), right));
  } else {
    const tc = me.tcos || { own: [], eq: {} }, own = new Set(tc.own), done = G.msCount(me), nextM = G.MILESTONES.find((m, i) => !G.msDone(me, i));
    body.append(el('h2', {}, '🏙️ Tower cosmetics'), el('div', { class: 'small muted' }, `Pieces unlock for free at 🏅 milestones from every mode: ${done}/${G.MILESTONES.length} reached${nextM ? ` · next: ${nextM.text}` : ''}. 🌈 Animated pieces come from crates and the top milestones.`));
    const bar = tabs(G.TOWER_SLOTS, towerSlot, own, (s) => { towerSlot = s; });
    body.append(bar, styleTools([chip('Show locked', towerShowLocked, () => { towerShowLocked = !towerShowLocked; }), chip('Unlocked', towerBuyable, () => { towerBuyable = !towerBuyable; })]));
    const cur = tc.eq[towerSlot] || null, open = (it) => own.has(it.id) || G.cosUnlocked(me, it);
    const list = G.cosOfSlot(towerSlot).filter((it) => matchSearch(it) && (towerShowLocked || open(it) || it.exclusive) && (!towerBuyable || open(it))).sort((a, b) => (open(b) ? 1 : 0) - (open(a) ? 1 : 0) || G.cosMilestone(a) - G.cosMilestone(b));
    const grid = el('div', { class: 'cosgrid' });
    grid.append(el('div', { class: 'coscard' + (!cur ? ' on' : ''), onclick: () => send({ t: 'equip', slot: towerSlot, id: null }) }, el('div', { class: 't' }, 'Default'), el('div', { class: 'small muted' }, 'Your floor-set colours')));
    for (const it of list) {
      const have = own.has(it.id), mi = G.cosMilestone(it), unl = mi >= 0 && G.msDone(me, mi), R = G.COS_RARITY[it.rarity];
      const status = cur === it.id ? '✓ On your tower' : have ? 'Click to use' : it.exclusive ? '🎁 Crate exclusive' : unl ? '🏅 Unlocked: click to claim' : `🔒 ${G.MILESTONES[mi].text}`;
      grid.append(el('div', { class: 'coscard' + (cur === it.id ? ' on' : have ? '' : unl ? ' buy' : ' locked'), style: `--rc:${R.col}`,
        onclick: have ? () => send({ t: 'equip', slot: towerSlot, id: it.id }) : unl ? () => send({ t: 'claimCos', id: it.id }) : null },
        cosSwatch(it), el('div', { class: 't' }, it.name), el('div', { class: 'small', style: `color:${R.col}` }, R.name), el('div', { class: 'small' + (have || unl ? '' : ' muted') }, status)));
    }
    body.append(grid);
  }
}
// tower rooftop pieces (kind 0-9 from the shop, 10-11 crate exclusives)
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
    ['🏙️ Tower', [['Floors now', me.floors], ['Floors built (all time)', n('floorsBuilt')], ['Ascensions', me.asc || 0], ['Climb', G.gateText(G.climbOf(me))], ['Lines bought', n('linesBought')], ['Upgrade levels bought', n('upgradesBought')], ['Ore Upgraders added', n('upgradersAdded')], ['Core Overdrives', n('coreOverdrives')], ['Ore shipped', fmt(st.produced)], ['Ore sold', fmt(st.sold)], ['Boosted / gilded ore', fmt(st.boosted)], ['Floor Medals', me.medalN || 0], ['Elevator rides', n('elevatorRides')]]],
    ['⛏️ Mine', [['Rank', G.RANKS[M.rank] + (M.prestige ? ` · P${M.prestige}` : '')], ['Mining level', G.skillLevel(M.xp || 0)], ['Mine trips', n('mineTrips')], ['Blocks mined', fmt(n('blocksMined'))], ...G.BLOCKS.map((b, i) => (b && n('mined_' + i) ? [`  ${b.name}`, fmt(n('mined_' + i))] : null)).filter(Boolean), ['Lucky Blocks opened', st.lucky || 0], ['Reached the bottom', n('bedrockReached')], ['Shards earned', fmt(n('shardsEarned'))], ['Shards spent', fmt(n('shardsSpent'))], ['Shards now', fmt(M.shards || 0)], ['Rank-ups', n('rankUps')], ['Prestiges', M.prestige || 0], ['Enchant levels bought', n('enchantsBought')], ['Backpack upgrades', n('backpackUpgrades')], ['Backpacks sold', n('backpackSales')], ['Pickaxe', G.PICKAXES[me.pick].name], ['Best combo', n('bestCombo')], ['Quakes', n('proc_quake')], ['Ore Beams', n('proc_beam')], ['Meteors', n('proc_meteor')], ['Shard Pouches', n('pouches')], ['Keysmith keys', n('keysmithKeys')], ['Bombs thrown', n('bombsThrown')], ['Shards from the Ghost Miner', fmt(n('ghostShards'))], ['Mine Contracts', n('mineContracts')], ['Ore Rushes', n('oreRushes')]]],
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
  const body = $('modalBody'), me = S.me, boxEl = body.parentElement, scroll = boxEl.scrollTop, K = modalKind;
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
        card('⛏️ Mine (2)', 'Mine blocks for 💠 Shards, rank A → Z, prestige for 🔶 tokens and perks. Your mine starts 12 × 12 and grows as you rank up and prestige. Mine Mastery raises what your tower sells, forever.'),
        card('🔫 Basement (3)', 'A shooter under your tower. Clear floors for 🔩 Scrap to unlock and upgrade 5 guns: Revolver, SMG, Shotgun, Launcher and the 🌩️ Storm Coil (built from Warden parts). Your deepest floor boosts your tower.'),
        card('🐾 Ranch (4)', 'Walk into your own meadow: hatch critters at the incubator, feed them Treats and send them to work on your lines for extra speed and value.'),
        card('🎰 Casino (6)', 'Slots, the wheel, roulette and Crash. Just for fun: bet cash you can spare.'),
        card('🏡 Your plot', 'Towers stand in blocks of 4 between streets. Move yours any time (free, every 10 minutes): Menu → Account → Move my tower.'),
        card('👑 Capital (5)', 'Great Works (L) the whole server builds for permanent buffs, and the Scrap Titan World Boss every 10–16 minutes (F hits, R dodges).'),
        card('🎁 Rewards', 'Levels, daily quests and achievements (P) pay crate keys. Open them in Crates (C); boosts wait in its Boosts tab.')),
      TOUCH ? el('div', { class: 'notice', style: 'margin-top:10px' }, '📱 On a phone or tablet: put your thumb down anywhere on the left side to walk (the stick appears under it; push past the ring to sprint), drag anywhere else to look (you can also drag the fire / mine button to aim while holding it), tap a console button, machine or table to use it, pinch to zoom the camera. ☰ opens the menus, 💬 the chat. Menu → Settings → Controls sets the button size.') : '',
      el('h3', {}, '⌨️ Keys'), keysGrid());
    return;
  }
  if (K === 'welcome') {
    body.append(el('h2', {}, '👋 Welcome back!'));
    if (welcomeData.offline) { const s = welcomeData.offline.seconds; body.append(el('p', {}, `Your tower kept working for ${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m and made `, el('b', {}, `$${fmt(welcomeData.offline.amount)}`), '. It is waiting in the 💰 Tower Core in the middle of your ground floor: walk up to it and press F to collect.')); }
    if (welcomeData.daily) body.append(el('p', {}, `🔥 Daily streak, day ${welcomeData.daily.streak}: `, el('b', {}, `+$${fmt(welcomeData.daily.amount)}`)));
    body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: closeModal }, "Let's go")));
    return;
  }
  if (!me) return;
  if (K === 'prestige') {
    // 🌟 Perks: permanent upgrades for every mode, each paid with that mode's prestige currency
    if (prestigeTab === 'prison') prestigeTab = 'mine';
    const b = me.bsm || {}, M = me.mine;
    const TABS = {
      tower: { label: '🏙️ Tower', cur: '⭐', curName: 'Prestige Stars', have: me.stars || 0, how: `Earn ⭐ by Ascending your tower (next Ascension: ⭐ ${G.ascendStars(me.asc || 0)}).`, list: G.PRESTIGE_SHOP.map((d) => ({ ...d, lv: G.shopLv(me, d.id), text: d.desc(G.shopLv(me, d.id)) })), buy: (d) => send({ t: 'buyPerk', id: d.id }) },
      mine: { label: '⛏️ Mine', cur: '🔶', curName: 'Prison Tokens', have: M.ptok || 0, how: `Earn 🔶 by prestiging your mine at rank Z (you're at ${G.RANKS[M.rank]}${M.prestige ? ' · P' + M.prestige : ''}).`, list: G.PRISON_SHOP.map((d) => ({ ...d, lv: G.prisonLv(me, d.id), text: d.desc(G.prisonLv(me, d.id)) })), buy: (d) => send({ t: 'buyPrisonPerk', id: d.id }) },
      bsm: { label: '🔫 Basement', cur: '🔥', curName: 'Boss Cores', have: b.cores || 0, how: `Earn 🔥 the first time you beat each boss (every 10th floor; your best is B${b.best || 0}).`, list: G.BSM_SHOP.map((d) => ({ ...d, lv: G.bsmLv(b, d.id), text: d.desc(G.bsmLv(b, d.id)) })), buy: (d) => send({ t: 'buyBsmPerk', id: d.id }) },
    };
    if (!TABS[prestigeTab]) prestigeTab = 'tower';
    body.append(el('div', { class: 'lbtabs' }, ...Object.entries(TABS).map(([k, T]) => el('button', { class: 'lbtab' + (prestigeTab === k ? ' on' : ''), onclick: () => { prestigeTab = k; uiRemember(); renderModal(); sfx('click'); } }, T.label))));
    const T = TABS[prestigeTab];
    const perkGrid = (list, have, cur, buy) => el('div', { class: 'grid perks' }, ...list.map((d) => {
      const maxed = d.lv >= d.max, cost = maxed ? 0 : d.cost(d.lv);
      return el('div', { class: 'card perk' + (maxed ? ' done' : '') },
        el('div', { class: 't' }, `${d.icon} ${d.name}`, el('span', { class: 'perk-lv' }, d.max > 1 ? `${d.lv}/${d.max}` : d.lv ? '✓' : '')),
        d.max > 1 ? el('div', { class: 'bar perk-bar' }, el('div', { style: `width:${(d.lv / d.max) * 100}%` })) : null,
        el('div', { class: 'small muted' }, d.text),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: maxed || have < cost, onclick: () => buy(d) }, maxed ? '✓ Maxed' : `${cur} ${cost}`)));
    }));
    body.append(el('div', { class: 'perk-head' }, el('h2', {}, `🌟 Perks · ${T.label}`), el('div', { class: 'perk-cur' }, `${T.cur} ${fmt(T.have)}`, el('span', { class: 'small muted' }, ` ${T.curName}`))),
      el('div', { class: 'small muted' }, T.how), perkGrid(T.list, T.have, T.cur, T.buy));
  } else if (K === 'lines') {
    if (!G.shopLv(me, 'linesMenu')) { body.append(el('h2', {}, '📋 Lines Menu'), el('div', { class: 'notice' }, 'Run your lines with the consoles on each floor of your tower. The 📋 Lines Menu perk (⭐ 1 in Perks, K) lets you manage every line from anywhere.'), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => openModal('prestige') }, '🌟 Open Perks'))); }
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
    body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn danger', onclick: () => { send({ t: 'logout', token: sess.get('ct3_token') }); sess.del('ct3_token'); location.reload(); } }, '⎋ Log out')));
    refreshBaseText(); drawLandMap();
  } else if (K === 'travel') {
    body.append(el('h2', {}, '🗺️ Fast Travel'), el('div', { class: 'small muted' }, 'Go anywhere in one click. The number keys do the same from anywhere.'));
    const grid = el('div', { class: 'grid' }), place = (key, t, txt, a, btn = 'Go') => el('div', { class: 'card' }, el('div', { class: 't' }, `${t} `, el('kbd', {}, key)), el('div', { class: 'small muted' }, txt),
      el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => { closeModal(); action(a); } }, btn)));
    grid.append(place('2', '⛏️ Mine', `Your private mine: ${G.RANKS[me.mine.rank]} rank, ${G.mineSize ? G.mineSize(me.mine) + ' × ' + G.mineSize(me.mine) : ''} blocks`, 'mine'),
      place('3', '🔫 Basement', `The shooter under your tower: floor B${(me.bsm && me.bsm.cur) || 1}, best B${(me.bsm && me.bsm.best) || 0}`, 'basement'),
      place('4', '🐾 Ranch', me.ranchOpen ? 'Walk your meadow: hatch critters and send them to work on your lines' : '🚧 Still being built', 'ranch', me.ranchOpen ? 'Go' : 'Soon'),
      place('6', '🎰 Casino', 'Slots, the wheel, roulette and Crash', 'casino'));
    grid.prepend(el('div', { class: 'card' }, el('div', { class: 't' }, '🏠 Home ', el('kbd', {}, '1')), el('div', { class: 'small muted' }, 'Your tower'), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => { send({ t: 'travel', to: 'home' }); closeModal(); } }, 'Go'))),
      el('div', { class: 'card' }, el('div', { class: 't' }, `👑 ${G.districtName(0)} `, el('kbd', {}, '5')), el('div', { class: 'small muted' }, 'Great Works, the World Boss and everyone else'), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => { send({ t: 'travel', to: 0 }); closeModal(); } }, 'Travel'))));
    body.append(grid);
  } else if (K === 'works') {
    const Wk = S.works; if (!Wk) return;
    const mine = me.pledge;
    body.append(el('h2', {}, '🏛️ Great Works of the Capital'),
      el('div', { class: 'small muted' }, `The whole server builds these together (${G.WORK_STAGES} stages each). Pick one and set how much of your profit it gets: every stage boosts everyone forever and pays every helper a crate key. Playing any mode helps too: mined blocks and Basement kills add points to your Work.`),
      worksShareSlider(me));
    const eff = Wk.effects, RK = G.CONTRIB_RANKS, r = me.contribRank, nr = RK[r + 1];
    body.append(el('div', { class: 'small' }, `World buffs now: +${Math.round(eff.sell * 100)}% ore value · +${Math.round(eff.drill * 100)}% dropper speed · +${Math.round(eff.gild * 100)}% gilded-ore chance`),
      el('div', { class: 'small' }, 'Your builder rank: ', el('b', {}, r >= 0 ? RK[r].name : 'none yet'), ` · ${fmt(me.contrib)} points${nr ? ` · next: ${nr.name} at ${fmt(nr.pts)} (+1 ${G.CRATES[nr.key].name} key)` : ''}`));
    const grid = el('div', { class: 'grid works' });
    for (const w of G.WORKS) {
      const d = Wk.works.find((x) => x.id === w.id), st = d.stage, done = st >= G.WORK_STAGES, f = workFrac(d), next = G.WORK_TARGETS[Math.min(st, G.WORK_STAGES - 1)], mineW = mine === w.id;
      grid.append(el('div', { class: 'card' + (mineW ? ' sel' : '') }, el('div', { class: 't', style: `color:${w.color}` }, `${w.icon} ${w.name}`),
        el('div', { class: 'small' }, `Stage ${st}/${G.WORK_STAGES} · now ${w.buffText(st)} for everyone`),
        el('div', { class: 'bar' }, el('div', { style: `width:${f * 100}%;background:${w.color}` })),
        el('div', { class: 'small muted' }, done ? '✅ Complete!' : `${fmt(d.pts)} / ${fmt(next)} points → stage ${st + 1}: ${w.buffText(st + 1)}`),
        el('div', { class: 'small muted' }, `${d.builders} builder${d.builders === 1 ? '' : 's'} · you: ${fmt(me.myWorks[w.id] || 0)} pts${d.top.length ? ' · top: ' + d.top.slice(0, 3).map((q) => `${q.n} (${fmt(q.v)})`).join(', ') : ''}`),
        el('div', { class: 'btnrow' }, mineW ? el('span', { class: 'small up' }, '🏗️ Your tower is building this') : el('button', { class: 'btn primary', disabled: done, onclick: () => send({ t: 'pledge', work: w.id }) }, '🏗️ Build this one'))));
    }
    const today = me.workToday || 0;
    body.append(grid, el('div', { class: 'small', style: 'margin-top:8px' }, `Today: ${fmt(today)} / ${fmt(G.WORK_DAILY_FULL)} full-value points${today >= G.WORK_DAILY_FULL ? ` · extra points count ${G.WORK_OVER_CAP * 100}% until tomorrow` : ''}`),
      el('div', { class: 'bar' }, el('div', { style: `width:${Math.min(100, (today / G.WORK_DAILY_FULL) * 100)}%;background:linear-gradient(90deg,#38bdf8,#a78bfa)` })),
      el('div', { class: 'small muted' }, `Richer ore and better docks give more points. Past the daily amount, points count ${G.WORK_OVER_CAP * 100}%.`));
  } else if (K === 'armory') {
    const b = me.bsm, sc = b.scrap;
    if (armoryTab === 'clear') armoryTab = 'guns';
    body.append(el('div', { class: 'lbtabs' }, ...[['guns', '🔫 Guns'], ['perks', '🧰 Perks'], ['floors', '🗺️ Floors'], ['best', '📖 Bestiary'], ['bty', '📜 Bounties'], ['top', '🏆 Top Delvers']].map(([k, label]) => el('button', { class: 'lbtab' + (armoryTab === k ? ' on' : ''), onclick: () => { armoryTab = k; renderModal(); } }, label))));
    body.append(el('h2', {}, '🔫 The Armory'), el('div', {}, '🔩 Scrap: ', el('b', {}, fmt(sc)), el('span', { class: 'small muted' }, ` · Combat level ${G.combatLevel(b.xp)} (+${Math.round((G.bsmDmgBonus(b) - 1) * 100)}% damage) · floor B${b.cur || 1} · best B${b.best} (tower sales +${Math.round((G.bsmTowerMult(me) - 1) * 100)}%) · 🔩 Scrap Crate keys: ${(me.keys && me.keys.bsm) || 0}`)));
    if (armoryTab === 'guns') {
      body.append(el('div', { class: 'grid' }, ...G.GUN_IDS.map((id, i) => { const Gn = G.GUNS[id], own = b.guns[id] !== undefined, L = G.gunLv(b.guns[id]), dps = G.gunDmg(id, L) * Gn.pellets * G.gunRate(id, L, Gn.rateMax ? 0.75 : 0) * G.bsmDmgBonus(b) * (1 + G.bsmCrit(L, id) * (G.bsmCritMult(b) - 1));
        const track = (k) => { const M = G.gunMod(id, k), lv = L[k], maxed = lv >= M.max, cost = maxed ? 0 : G.modCost(id, k, lv);
          return el('div', { class: 'row', style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px' }, el('span', { class: 'small', title: M.desc }, `${M.icon} ${M.name} ${lv}/${M.max}`),
            el('button', { class: 'btn primary', style: 'padding:3px 10px', disabled: maxed || sc < cost, onclick: () => send({ t: 'bsmUpGun', id, mod: k }) }, maxed ? 'MAX' : `🔩 ${fmt(cost)}`)); };
        return el('div', { class: 'card' + (b.gun === id ? ' done' : '') }, el('div', { class: 't' }, `${Gn.icon} ${Gn.name}`),
          el('div', { class: 'small muted' }, `${Gn.role ? Gn.role + ' · ' : ''}${fmt(G.gunDmg(id, L))} dmg${Gn.pellets > 1 ? ' x' + Gn.pellets : ''} · ${Gn.rateMax ? `${G.gunRate(id, L, 0).toFixed(0)}→${G.gunRate(id, L, 1).toFixed(0)}` : G.gunRate(id, L).toFixed(1)}/s · crit ${Math.round(G.bsmCrit(L, id) * 100)}%${Gn.nade ? ` · blast ${G.gunBlast(id, L).toFixed(1)} m` : ` · range ${Gn.range} m`}${Gn.chain ? ` · ${G.gunChain(id, L)} jumps` : ''} · ~${fmt(dps)} DPS`),
          el('div', { class: 'small muted' }, `⚖️ Fully maxed: ~${fmt(G.gunDps(id, { d: 50, r: 20, c: 20 }, b))} DPS to one target${Gn.nade ? ' (every enemy in the blast)' : Gn.chain ? ` + ${G.gunChain(id, L)} jumps` : Gn.pierce > 1 ? ' (through 2 enemies)' : Gn.pellets > 1 ? ' (point blank)' : ''}`),
          ...(own ? [track('d'), track('r'), track('c'), el('div', { class: 'btnrow' }, el('button', { class: 'btn', disabled: b.gun === id, onclick: () => send({ t: 'bsmGun', id }) }, b.gun === id ? '✅ Equipped' : 'Equip'))]
            : Gn.wonder ? (() => { const have = G.wonderParts(b), all = have.length >= G.WONDER_PARTS.length;
              return [el('div', { class: 'small', style: 'margin-top:4px' }, '🧩 Wonder parts (beat each Warden once):'), ...G.WONDER_PARTS.map((w) => el('div', { class: 'small' + (have.includes(w) ? '' : ' muted') }, `${have.includes(w) ? '✅' : '⬜'} ${w.icon} ${w.name}: B${w.d} Warden`)),
                el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: !all || sc < Gn.unlock, onclick: () => send({ t: 'bsmBuyGun', id }) }, all ? `🛠️ Build 🔩 ${fmt(Gn.unlock)}` : `🔒 ${have.length}/${G.WONDER_PARTS.length} parts`))]; })()
            : [el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: b.best < Gn.depth || sc < Gn.unlock, onclick: () => send({ t: 'bsmBuyGun', id }) }, b.best < Gn.depth ? `🔒 Reach B${Gn.depth}` : `Unlock 🔩 ${fmt(Gn.unlock)}`))])); })));
    } else if (armoryTab === 'perks') {
      body.append(el('div', { class: 'grid' }, ...Object.entries(G.PERKS).map(([k, P]) => { const lv = b.perks[k] || 0, maxed = lv >= P.max, cst = maxed ? 0 : G.perkCost(k, lv);
        return el('div', { class: 'card' + (maxed ? ' done' : '') }, el('div', { class: 't' }, `${P.icon} ${P.name} ${lv}/${P.max}`), el('div', { class: 'small muted' }, P.desc), el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: maxed || sc < cst, onclick: () => send({ t: 'bsmPerk', k }) }, maxed ? 'MAX' : `🔩 ${fmt(cst)}`))); })),
        el('div', { class: 'small muted', style: 'margin-top:6px' }, `❤️ Max HP now ${G.bsmMaxHp(b)} (perks + ${5 * (G.combatLevel(b.xp) - 1)} from your Combat level) · ${G.bsmJumps(b)} jumps · dodge-roll every ${(G.bsmDodgeCd(b) / 1000).toFixed(2)} s`));
    } else if (armoryTab === 'floors') {
      const top = G.bsmMaxFloor(b), picks = []; for (let d = 1; d <= top; d += 5) picks.push(d);   /* unlocked checkpoints: B1, B6, B11… */
      const cur = b.cur || 1; if (!picks.includes(cur)) picks.push(cur); picks.sort((x, y) => x - y);
      const go = (d) => { send({ t: 'bsmGoto', d }); if (!S.inBsm) send({ t: 'enterBsm' }); closeModal(); };
      body.append(el('div', { class: 'notice' }, `🗺️ Continue from your saved floor (B${b.cur || 1}) or restart from any checkpoint you've unlocked. A new checkpoint opens every 5 floors.`),
        el('div', { class: 'grid' }, ...picks.map((d) => el('div', { class: 'card' + (d === (b.cur || 1) ? ' done' : '') }, el('div', { class: 't' }, `${d === (b.cur || 1) ? '💾' : '🚩'} B${d}${d === (b.cur || 1) ? ' · saved' : ' · checkpoint'}`),
          el('div', { class: 'small muted' }, `x${G.bsmScrapMult(d).toFixed(1)} Scrap per kill`),
          el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', onclick: () => go(d) }, S.inBsm && BSM.depth === d ? 'Restart' : 'Go'))))));
    } else if (armoryTab === 'top') {
      const L = (S.lb && S.lb.delvers) || [], myName = S.me && S.me.name, mine = L.findIndex((r) => r.n === myName);
      body.append(el('div', { class: 'notice' }, `🏆 The deepest delvers in the world (deepest floor, then kills). Your best: B${b.best}${mine >= 0 ? ` · you're #${mine + 1}!` : ''}`),
        el('ol', { class: 'lblist', style: 'max-height:none' }, ...(L.length ? L.map((r, i) => el('li', { class: 'lbr' + (r.n === myName ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : '') },
          el('span', { class: 'lbpos' }, i < 3 ? ['🥇', '🥈', '🥉'][i] : String(i + 1)), el('span', { class: 'lblv', title: 'Combat level' }, String(r.cl || 1)),
          el('span', { class: 'lbname' }, el('span', { class: 'dot' + (r.on ? ' on' : '') }), r.tg ? el('span', { class: 'lbtag' }, `[${r.tg}]`) : null, el('b', { style: `color:${r.c}` }, r.n), el('span', { class: 'lbsub' }, `${fmt(r.k || 0)} kills · tower +${Math.round(((r.x || 1) - 1) * 100)}%`)),
          el('b', { class: 'lbval' }, `B${r.v}`))) : [el('li', { class: 'lbempty' }, 'Nobody yet. Clear a floor to get on the board!')])));
    } else if (armoryTab === 'best') {
      body.append(el('div', { class: 'notice' }, `📖 Every enemy type has kill milestones (${G.BEST_TIERS.map(fmt).join(' / ')}). Each tier: +5% damage against that type, +5% Scrap from it, and a one-time Scrap reward.`),
        el('div', { class: 'grid' }, ...Object.entries(G.ENEMIES).map(([k, E]) => { const n = b.kills[k] || 0, tier = G.bestTier(n), nxt = G.BEST_TIERS[tier];
          return el('div', { class: 'card' + (tier >= G.BEST_TIERS.length ? ' done' : '') }, el('div', { class: 't' }, `${E.icon} ${E.name} · tier ${tier}/${G.BEST_TIERS.length}`),
            el('div', { class: 'small muted' }, n ? `${fmt(n)} defeated${nxt ? ` · next tier at ${fmt(nxt)} (+🔩 ${fmt(G.bestReward(tier + 1))})` : ' · complete!'}` : `Not met yet · first seen from B${E.from}`),
            el('div', { class: 'bar' }, el('div', { style: `width:${nxt ? Math.min(100, (n / nxt) * 100) : 100}%` }))); })));
    } else {
      const L = (b.bty && b.bty.list) || [];
      body.append(el('div', { class: 'notice' }, `📜 Three new Bounties every day. Each pays 🔩 ${fmt(G.bountyReward(b.best) * 3)} Scrap (grows with your best floor); finish all three for a 💎 Rare key.`),
        el('div', { class: 'grid' }, ...L.map((q) => el('div', { class: 'card' + (q.done ? ' done' : '') }, el('div', { class: 't' }, (q.done ? '✅ ' : '📜 ') + G.bountyText(q)), el('div', { class: 'small muted' }, `${fmt(q.prog)} / ${fmt(q.n)}`), el('div', { class: 'bar' }, el('div', { style: `width:${Math.min(100, (q.prog / q.n) * 100)}%` }))))));
    }
    body.append(el('div', { class: 'btnrow', style: 'margin-top:10px' }, S.inBsm ? el('button', { class: 'btn danger', onclick: () => { closeModal(); send({ t: 'leaveBsm' }); } }, '🚪 Leave the Basement') : el('button', { class: 'btn primary', onclick: () => { closeModal(); send({ t: 'enterBsm' }); } }, '🔫 Go down to the Basement (3)')));
  } else if (K === 'ranch') {
    ranchUI().renderModal(body, me);   /* public/ranch.js */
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
  } else if (K === 'medals') {
    body.append(navTabs('medals', [['tower', '🏙️ Tower'], ['medals', '🏅 Medals']])); renderMedals(body, me);
  } else if (K === 'style') {
    renderStyle(body, me);
  } else if (K === 'tower') {
    const drops = (S.chunks.get(G.ck(me.home[0], me.home[1]))?.machines || []).filter((m) => m.k === 'dropper');
    const byOre = {}; for (const d of drops) { const o = G.oreOfFloor(G.absF(me.asc, d.f)); byOre[o] = (byOre[o] || 0) + G.TOWER.tiers[G.levelOf(d)].rate; }
    body.append(navTabs('tower', [['tower', '🏙️ Tower'], ['medals', '🏅 Medals']]), el('h2', {}, `🏙️ Your Tower: ${me.floors} floor${me.floors > 1 ? 's' : ''}`),
      el('div', { class: 'small muted' }, `Each floor drops a ${G.ORE_STEP}x richer ore than the one below.`),
      drops.length ? el('div', { class: 'grid' }, ...Object.keys(byOre).map((o) => el('div', { class: 'card' }, el('div', { class: 't' }, swatch(o), G.ITEMS[o].name), el('div', { class: 'small' }, `${byOre[o].toFixed(2)} ore/s · $${fmt(G.ITEMS[o].price)} base each`)))) : el('div', { class: 'small muted' }, 'No lines yet. Buy one at the 🛒 console on your floor.'),
      el('div', { class: 'small muted', style: 'margin-top:6px' }, `${drops.length} lines · ⭐ ${me.stars || 0} Prestige Stars (perks: K)`));
    const asc = me.asc || 0, cap = G.maxFloorsFor(asc), set = G.ERA_SETS[Math.min(asc, G.ERA_SETS.length - 1)], inSet = G.floorsInSet(me), pct = Math.min(100, (inSet / cap) * 100);
    body.append(el('h3', {}, `🏢 Floor set ${asc + 1} of ${G.TOWER.MAX_ASC + 1}: ${set.name}${asc ? ' ' + '⭐'.repeat(asc) : ''}`),
      el('div', { class: 'bar' }, el('div', { style: `width:${pct}%;background:linear-gradient(90deg,${set.trim || '#38bdf8'},#a78bfa)` })),
      el('div', { class: 'small muted' }, `Floors 1–${cap}: ${inSet} / ${cap} built · sell prices +${Math.round((G.ascSellMult(asc) - 1) * 100)}% from ascensions`));
    { const top = G.oreOfFloor(G.absF(asc, me.floors - 1)), nf = me.floors, nx = me.floors < cap ? G.oreOfFloor(G.absF(asc, me.floors)) : null;
      body.append(el('div', { class: 'small' }, `💎 Top floor ore: ${G.ITEMS[top].name} (${fmt(G.orePriceAt(asc, nf - 1))})${nx ? ` · next: ${G.ITEMS[nx].name} at floor ${nf + 1} (${fmt(G.orePriceAt(asc, nf))})` : ''}`)); }
    if (me.floors < cap) {
      const fc = G.floorPrice(me, me.floors), full = true;
      body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', disabled: !full || me.cash < fc, onclick: () => send({ t: 'buildFloor', n: 1 }) }, full ? `🏗️ Build floor ${me.floors + 1}: $${fmt(fc)}` : `🔒 Floor ${me.floors + 1}: $${fmt(fc)}`)));
    } else if (asc < G.TOWER.MAX_ASC) {
      const nx = G.ERA_SETS[asc + 1];
      const btn = el('button', { class: 'btn primary', onclick: () => { if (btn.dataset.arm) { send({ t: 'ascend' }); closeModal(); } else { btn.dataset.arm = '1'; btn.textContent = '⚠️ Click again: this resets your cash and machines'; } } }, `⭐ Ascend to ${nx.name}`);
      body.append(el('div', { class: 'card', style: `margin-top:10px;border-color:${nx.trim}` }, el('div', { class: 't' }, `⭐ Floor set complete! Ascend to ${nx.name}`),
        el('div', { class: 'small' }, `Your tower starts again at floor 1 with the next set's richer ores, and the next run is ${G.maxFloorsFor(asc + 1)} floors tall. Cash and lines reset; perks, stars and the mine stay. You earn ⭐ ${G.ascendStars(asc)} Prestige Stars, all ore sells for +${Math.round((G.ascSellMult(asc + 1) - 1) * 100)}% forever, the new floors drop ${nx.name} ores, and a free starter line waits on floor 1.`),
        el('div', { class: 'btnrow' }, btn)));
    } else body.append(el('div', { class: 'small up' }, '🏙️ Maximum height reached! Your tower is complete.'));
    { const run = medalRows(me), nx = run.filter((r) => r.next).sort((a, b) => b.tier - a.tier || b.pr.frac - a.pr.frac)[0];
      body.append(el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, `🏅 Floor Medals: ${me.medalN || 0} (+${((me.medalN || 0) * G.MEDAL_BONUS * 100).toFixed(1)}% ore value)`),
        el('div', { class: 'small muted' }, nx ? `Closest: floor ${nx.f + 1}, ${medalNeedText(nx)}` : 'Finish floors (buy every upgrade) to earn medals.'),)); }
    body.append(upgradeOverview());
  } else if (K === 'elevator') {
    const tc = configTarget, n = tc ? tc.floors : 1;
    body.append(el('h2', {}, `⇅ Elevator: ${tc && tc.owner ? tc.owner.name + "'s Tower" : 'Tower'}`), el('div', { class: 'small muted' }, `You're on floor ${S.f + 1}.`));
    const go = (f) => { send({ t: 'elevator', f }); closeModal(); };
    body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', disabled: S.f === 0, onclick: () => go(0) }, '🚪 Ground'), el('button', { class: 'btn', disabled: S.f === n - 1, onclick: () => go(n - 1) }, `🔝 Top (${n})`),
      el('button', { class: 'btn', disabled: S.f <= 0, onclick: () => go(Math.max(0, S.f - 1)) }, '⬇️ Down one'), el('button', { class: 'btn', disabled: S.f >= n - 1, onclick: () => go(Math.min(n - 1, S.f + 1)) }, '⬆️ Up one')));
    for (let set = Math.floor((n - 1) / G.TOWER.SET); set >= 0; set--) {
      const es = G.ERA_SETS[Math.min((tc && tc.owner && tc.owner.asc) || 0, G.ERA_SETS.length - 1)], grid = el('div', { class: 'floorgrid' });
      for (let f = Math.min(n, (set + 1) * G.TOWER.SET) - 1; f >= set * G.TOWER.SET; f--) grid.append(el('button', { class: 'btn' + (f === S.f ? ' primary' : ''), disabled: f === S.f, onclick: () => go(f) }, f === 0 ? '🚪 1' : String(f + 1)));
      body.append(el('h3', { style: `color:${es.trim || '#a5d8ff'}` }, `${es.name}: floors ${set * G.TOWER.SET + 1}–${Math.min(n, (set + 1) * G.TOWER.SET)}`), grid);
    }  } else if (K === 'goals') {
    const q = G.QUESTS[me.quest], dq = (me.daily && me.daily.quests) || [];
    S.goalKey = me.quest + ':' + dq.map((x) => x.done ? 1 : 0).join(''); store.set('ct3_goalSeen', String(me.quest)); $('goalDot').classList.add('hidden');
    body.append(el('h2', {}, '📜 Goals'));
    if (q) {
      body.append(el('div', { class: 'goal-now' }, el('div', { class: 'gl' }, `Objective ${me.quest + 1} of ${G.QUESTS.length}`), el('div', { class: 'gt' }, q.text),
        el('div', { class: 'gr small' }, `Reward: $${fmt(Math.max(q.reward, (me.prod || 0) * 120))} + XP · completes by itself when you do it`)));
      const next = G.QUESTS.slice(me.quest + 1, me.quest + 3);
      if (next.length) body.append(el('div', { class: 'small muted' }, 'Up next'), el('ol', { class: 'goal-next small muted', start: me.quest + 2 }, ...next.map((x) => el('li', {}, x.text))));
    } else body.append(el('div', { class: 'goal-now' }, el('div', { class: 'gl' }, 'Objectives'), el('div', { class: 'gt' }, `✅ All ${G.QUESTS.length} objectives done. Keep climbing your tower!`)));
    body.append(el('h3', {}, '📅 Daily quests'), dailyGrid(me), el('div', { class: 'small muted', style: 'margin-top:8px' }, 'New quests every day (UTC). Daily login streaks pay up to 7x. Achievements and stats are in ⭐ Profile (P).'));
  } else if (K === 'profile') {
    const pct = Math.min(100, (me.xp / me.xpNext) * 100);
    body.append(el('h2', {}, `⭐ ${store.get('ct3_user') || 'You'}: Level ${me.level}`),
      el('div', { class: 'bar' }, el('div', { style: `width:${pct}%;background:linear-gradient(90deg,#a78bfa,#f0abfc)` })),
      el('div', { class: 'small muted' }, `${fmt(me.xp)} / ${fmt(me.xpNext)} XP · level-ups pay cash, keys and cosmetics`));
    const tabs = el('div', { class: 'tabs' });
    if (profileTab === 'wardrobe') profileTab = 'daily';   // the Wardrobe tab moved to the Style menu (G)
    tabs.className = 'lbtabs';
    for (const [k, label] of [['daily', '📅 Daily quests'], ['ach', '🏆 Achievements'], ['stats', '📊 Stats']]) tabs.append(el('button', { class: 'lbtab' + (profileTab === k ? ' on' : ''), onclick: () => { profileTab = k; renderModal(); } }, label));
    body.append(tabs);
    if (profileTab === 'daily') {
      body.append(dailyGrid(me), el('div', { class: 'small muted', style: 'margin-top:8px' }, 'New quests every day (UTC). Daily login streaks pay up to 7x.'));
    } else if (profileTab === 'ach') {
      const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'], st = me.achStat || {};
      let got = 0; for (const t of G.ACH_TRACKS) got += Math.min(t.tiers.length, me.ach[t.id] || 0);
      body.append(el('div', { class: 'achsum' }, el('b', {}, `🏆 ${got} / ${G.ACH_TIERS} tiers`), el('span', {}, ` · ${fmt(G.achPoints(me.ach))} achievement points`),
        el('div', { class: 'bar' }, el('div', { style: `width:${(got / G.ACH_TIERS) * 100}%;background:linear-gradient(90deg,#f5b301,#f472b6)` }))));
      const cats = [...new Set(G.ACH_TRACKS.map((t) => t.cat))];
      for (const cat of cats) {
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
    body.append(navTabs('boosts', [['crates', '🎁 Crates'], ['boosts', '🚀 Boosts']]), el('h2', {}, '🚀 Boosts'), el('div', { class: 'small muted' }, 'Start a stored boost when you need it. Boosts on the same stat don\'t stack: the strongest one counts.'));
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
  } else if (K === 'crates') {
    body.append(navTabs('crates', [['crates', '🎁 Crates'], ['boosts', '🚀 Boosts']]), el('h2', {}, '🎁 Crates'), el('div', { class: 'small muted' }, 'Open your keys for cash, boosts and cosmetics. Every crate lists all its rewards and odds.'));
    body.append(el('div', { class: 'reel' }, el('div', { class: 'reel-strip' }), el('div', { class: 'reel-mark' })), el('div', { id: 'crateWin', class: 't', style: 'text-align:center;min-height:22px;font-weight:800' }));
    const grid = el('div', { class: 'grid' });
    for (const [k, c] of Object.entries(G.CRATES)) {
      if (c.closed) continue;
      grid.append(el('div', { class: 'card', style: `border-color:${c.color}` }, el('div', { class: 't' }, `${c.icon} ${c.name}`), el('div', { class: 'small muted', id: 'keys_' + k }, `Keys: ${me.keys[k] || 0}`),
        el('div', { class: 'small muted' }, k === 'titan' ? 'From the World Boss: big cash, Boost Packs, Stars, Boss Cores, tokens, legendary keys' : k === 'builder' ? 'From Great Works: cash, tower boosts, Works points, sometimes a Star' : k === 'daily' ? 'From your daily quests: a bit of every mode, plus mode keys' : k === 'mythic' ? 'The rarest: epic+ cosmetics, 3 Stars / tokens / Boss Cores, MEGA jackpots' : k === 'bsm' ? 'Basement: Scrap, Combat XP, free gun & perk upgrades, Basement boosts' : k === 'mine' ? "Shards for your next rank, Mining XP, bombs, mine boosts, rare Mother Lode & Prison Token" : k === 'legendary' ? 'Epic, legendary & 🌈 mythic cosmetics, 3x-long boosts, Boost Packs, Jackpots' : k === 'rare' ? 'Rare & epic cosmetics, 2x-long boosts, cash bundles' : 'Cash, boosts, XP, Shards, keys, common cosmetics'),
        (() => { const d = el('details', { class: 'odds' }); d.open = ODDS_OPEN.has(k); d.ontoggle = () => { if (d.open) ODDS_OPEN.add(k); else ODDS_OPEN.delete(k); }; d.append(el('summary', {}, `📜 All ${G.poolOdds(k).length} rewards & odds`), el('div', { class: 'odds-list' }, ...G.poolOdds(k).sort((a, b2) => b2.pct - a.pct).map((e) => el('div', { class: 'odds-row ' + e.r }, el('span', {}, e.n), el('b', {}, e.pct >= 1 ? e.pct.toFixed(1) + '%' : e.pct.toFixed(2) + '%'))))); return d; })(),
        el('div', { class: 'btnrow' }, el('button', { class: 'btn primary', id: 'open_' + k, disabled: !(me.keys[k] > 0), onclick: () => { if (crateSpin) return; send({ t: 'openCrate', kind: k }); setTimeout(() => { const b = document.getElementById('open_' + k); if (b) b.textContent = `Open (${Math.max(0, (S.me.keys[k] || 0))} left)`; }, 300); } }, `Open (${me.keys[k] || 0})`))));
    }
    body.append(grid);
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
  } else if (K === 'menu') {
    body.append(el('h2', {}, '⚙️ Menu'));
    // a labelled slider row that shows its value as you drag
    const slider = (label, min, max, step, val, fmtV, onInput) => {
      const v = el('span', { class: 'set-val' }, fmtV(val)), r = el('input', { type: 'range', min, max, step, class: 'set-range' }); r.value = val;
      r.oninput = () => { v.textContent = fmtV(+r.value); onInput(+r.value); };
      return el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, label), r, v);
    };
    const pct = (x) => `${Math.round(x * 100)}%`;
    const q = el('select', { class: 'txt set-select' }); for (const [v, l] of [['auto', 'Auto'], ['extreme', 'Extreme (high-end GPUs: max detail + view distance)'], ['ultra', 'Ultra (ambient occlusion, sharp shadows: strong PCs)'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low (fastest)']]) { const o = el('option', { value: v }, l); if (SETTINGS.quality === v) o.selected = true; q.append(o); }
    q.onchange = () => { SETTINGS.quality = q.value; saveSettings(); applyQuality(q.value === 'auto' ? 2 : QUALITY_IDS[q.value]); };
    const rs = el('select', { class: 'txt set-select' }); for (const [v, l] of [['auto', 'Auto (native, lowers itself while the game is slow)'], ['2', '200% (supersampled)'], ['1.5', '150% (supersampled)'], ['1.25', '125%'], ['1', '100% (native)'], ['0.75', '75% (faster)']]) { const o = el('option', { value: v }, l); if (String(SETTINGS.scale) === v) o.selected = true; rs.append(o); }
    rs.onchange = () => { SETTINGS.scale = rs.value; saveSettings(); applyQuality(qualityLevel); };
    const fpsCb = el('input', { type: 'checkbox' }); fpsCb.checked = SETTINGS.fps; fpsCb.onchange = () => { SETTINGS.fps = fpsCb.checked; saveSettings(); };
    const tpCb = el('input', { type: 'checkbox' }); tpCb.checked = !!SETTINGS.tpad; tpCb.onchange = () => { SETTINGS.tpad = tpCb.checked; SETTINGS.tpadAsked = true; saveSettings(); setAutoFire(false); S.mouse.ads = false; renderModal(); };
    const section = (title, ...rows) => el('div', { class: 'set-sec' }, el('div', { class: 'set-title' }, title), ...rows);
    body.append(el('div', { class: 'set-grid' },
      section('🖥️ Graphics',
        el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, 'Quality'), q, el('span', { class: 'set-val muted' }, `${Math.round(perf.fps)} FPS`)),
        el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, 'Render scale'), rs, el('span', { class: 'set-val muted' }, `${Math.round(innerWidth * renderer.getPixelRatio())}×${Math.round(innerHeight * renderer.getPixelRatio())}`)),
        el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, 'FPS counter'), el('label', { class: 'toggle' }, fpsCb, 'Show'), el('span')),
        (() => { const c = el('select', { class: 'txt set-select' }); for (const [v, l] of [['0', 'Off (as fast as the screen)'], ['120', '120 FPS'], ['60', '60 FPS'], ['30', '30 FPS (saves battery)']]) { const o = el('option', { value: v }, l); if (String(SETTINGS.fpsCap || 0) === v) o.selected = true; c.append(o); }
          c.onchange = () => { SETTINGS.fpsCap = +c.value; saveSettings(); perf.lowFor = perf.dynLow = 0; }; return el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, 'FPS limit'), c, el('span')); })(),
        el('div', { class: 'set-sub' }, '🎛️ Advanced (overrides the quality preset; Auto = what the preset picks)'),
        ...[['msaa', 'Anti-aliasing (MSAA)', [['auto', 'Auto'], ['0', 'Off'], ['2', '2×'], ['4', '4×'], ['8', '8×']]],
          ['ao', 'Ambient occlusion', [['auto', 'Auto'], ['off', 'Off'], ['low', 'Low (8 samples)'], ['high', 'High (16 samples)']]],
          ['shadow', 'Shadow resolution', [['auto', 'Auto'], ['0', 'Off'], ['1024', '1024'], ['2048', '2048'], ['4096', '4096'], ['8192', '8192 (very heavy)']]],
          ['view', 'View distance', [['auto', 'Auto'], ['0.6', '60%'], ['0.8', '80%'], ['1', '100%'], ['1.25', '125%'], ['1.5', '150% (heavy)']]],
          ['bloom', 'Bloom glow', [['auto', 'Normal'], ['soft', 'Soft'], ['off', 'Off']]]].map(([k, label, opts]) => {
          const sel = el('select', { class: 'txt set-select' }); for (const [v, l] of opts) { const o = el('option', { value: v }, l); if ((ADV()[k] || 'auto') === v) o.selected = true; sel.append(o); }
          sel.onchange = () => { ADV()[k] = sel.value; saveSettings(); applyQuality(qualityLevel); };
          return el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, label), sel, el('span')); }),
        el('div', { class: 'set-row' }, el('span', { class: 'set-lbl' }, ''), el('button', { class: 'btn', onclick: () => { SETTINGS.adv = {}; saveSettings(); applyQuality(qualityLevel); renderModal(); } }, '↺ Reset advanced'), el('span'))),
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
      el('button', { class: 'btn primary', onclick: () => openModal('feedback') }, '💌 Send feedback'),
      el('button', { class: 'btn', onclick: () => openModal('news') }, '📰 What\'s new'),
      el('button', { class: 'btn', onclick: () => openModal('help') }, '❔ How to play'),
      el('button', { class: 'btn', onclick: () => openModal('base') }, '🏰 Account, land & logout')));
  } else if (K === 'news') {
    store.set('ct3_news', G.CHANGELOG[0].id);
    body.append(el('h2', {}, "📰 What's new"), el('div', { class: 'small muted' }, 'The latest updates, newest first. Ideas or bugs? The 💌 Feedback button sends them straight to us.'), ...pollCards(me));
    for (const e of G.CHANGELOG) body.append(el('div', { class: 'card', style: 'margin-top:10px' }, el('div', { class: 't' }, `${e.title}`, el('span', { class: 'small muted', style: 'margin-left:8px' }, e.date)), el('ul', { class: 'news-list' }, ...e.items.map((x) => el('li', {}, x)))));
  } else if (K === 'feedback') {
    body.append(el('h2', {}, '💌 Send feedback'), el('div', { class: 'small muted' }, 'Found a bug, have an idea, or think something is too slow or too fast? Tell us! Every message is read.'));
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
  } else if (K === 'config') {
    // re-read the machine from the latest chunk data so upgrades show up straight away
    const target = configTarget ? myMachineAt(configTarget.x, configTarget.y, configTarget.f || 0) || configTarget : null;
    if (!target) return closeModal();
    configTarget = target;
    if (G.canUpgrade(target.k)) body.append(upgradePanel(target));
    if (target.k === 'dropper') {
      const o = G.oreOfFloor(G.absF(S.me.asc, target.f));
      body.append(el('div', { class: 'small', style: 'margin-top:8px' }, swatch(o), ` Drops ${G.ITEMS[o].name} ($${fmt(G.ITEMS[o].price)} base each): every dropper on floor ${(target.f || 0) + 1} drops this floor's ore.`));
    } else if (target.k === 'upgrader') body.append(el('div', { class: 'small muted', style: 'margin-top:8px' }, `Ore riding through gets its value multiplied. Each ore can be boosted by up to ${G.UPGRADER_MAX_PASSES} upgraders. Boosted ore glows gold.`));
    else if (target.k === 'belt') body.append(el('div', { class: 'small muted', style: 'margin-top:8px' }, 'Conveyors speed up by themselves: whenever you upgrade this line\'s dropper, its belts get as fast as it needs.'));
  }
  boxEl.scrollTop = scroll;
}
function refreshBaseText() {
  const me = S.me, info = $('baseInfo'); if (!info) return;
  info.textContent = `${me.floors}-floor tower (${me.floors * G.TOWER.size * G.TOWER.size} tiles of floor space) · ⭐ ${me.stars || 0} Prestige Stars`;
  $('landInfo').textContent = `Your tower has ${me.floors} floor${me.floors > 1 ? 's' : ''}. Grow upward from the Tower panel (V).`;
}

// =====================================================================
// Input
// =====================================================================
function action(a) {
  if (S.inCas && ['home', 'mine', 'basement', 'capital', 'map', 'ranch'].includes(a)) enterCasView(false);
  if (S.inRanch && ['home', 'mine', 'basement', 'capital', 'map', 'casino'].includes(a)) enterRanchView(false);
  if (a === 'feedback') openModal('feedback');
  else if (a === 'news') openModal('news');
  else if (a === 'build') openModal('lines');
  else if (a === 'prestige') openModal('prestige');
  else if (a === 'home') send({ t: 'travel', to: 'home' });
  else if (a === 'mine') send(S.inMine ? { t: 'leaveMine' } : { t: 'enterMine' });
  else if (a === 'basement') send(S.inBsm ? { t: 'leaveBsm' } : { t: 'enterBsm' });
  else if (a === 'guild') { send({ t: 'guildList' }); openModal('guild'); }
  else if (a === 'capital') send({ t: 'travel', to: 0 });
  else if (a === 'casino') enterCasView(!S.inCas);
  else if (a === 'ranch') { if (S.me && S.me.ranchOpen) enterRanchView(!S.inRanch); else toast('🚧 The Critter Ranch is still being built.'); }
  else if (a === 'map') toggleMap();
  else openModal(a);
  sfx('click');
}
for (const b of document.querySelectorAll('#toolbar button')) b.onclick = () => { action(b.dataset.act); b.blur(); };
const chatInput = $('chatInput');
addEventListener('keydown', (e) => {
  if (['userInput', 'passInput'].includes(document.activeElement.id)) return;
  if (document.activeElement === chatInput) { if (e.key === 'Enter') { if (chatInput.value.trim()) send({ t: 'chat', text: chatInput.value }); chatInput.value = ''; chatInput.blur(); } else if (e.key === 'Escape') chatInput.blur(); return; }
  if (!S.connected) return;
  const k = e.key.toLowerCase();
  if (e.key === 'Enter') { unlockLook(); chatInput.focus(); e.preventDefault(); return; }
  if (e.key === 'Escape') { if (modalKind) closeModal(); else if (S.map) toggleMap(false); return; }
  if (k === 'n' && !e.repeat && !S.inMine && !S.inBsm && !modalKind && !S.map) { if (S.free) { S.free = null; toast('🎥 Free camera off'); } else { S.free = { x: camera.position.x, y: camera.position.y, z: camera.position.z }; toast('🎥 Free camera: WASD to fly, Space up, Shift down, N to come back.', 'good'); } return; }
  if (e.key === 'F5') { e.preventDefault(); if (!S.inMine && !S.inBsm && !modalKind) setThird(S.tpd ? 0 : 6); return; }   /* 📷 third person */
  if (modalKind) {
    const km = KEY_MODAL[k], ae = document.activeElement, typing = ae && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName);
    if (modalKind === 'lines' && LM.root && !typing && ['arrowleft', 'arrowright', '[', ']', 'pageup', 'pagedown'].includes(k)) { e.preventDefault(); lmGo(LM.f + (['arrowright', ']', 'pageup'].includes(k) ? 1 : -1)); return; }
    if (km && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); if (km === modalKind || (km === 'crates' && modalKind === 'boosts') || (km === 'tower' && modalKind === 'medals')) closeModal(); else action(km); }
    return;
  }
  S.keys[k] = true; if (k === ' ') { e.preventDefault(); if (!e.repeat) { if (S.inBsm) bsmJump(); else worldJump(); } }
  if (S.inBsm && k === 'c') { if (!e.repeat) bsmSlide(); return; }   /* C slides down here (Crates are in the toolbar) */
  if (k === 'f' && S.interact) { S.interact.act(); handPoke(); }
  else if (k === 'n' && S.inMine && !S.inBsm && !e.repeat && !modalKind) throwNuke();
  else if (k === 'r' && S.inMine) { MINE_SPAWN(); toast('Back at the top of your mine.'); }
  else if (k === 'r' && !e.repeat) dodgeRoll();
  else if (S.inBsm && (k === 'q' || k === 'e')) { if (!e.repeat) bsmCycleGun(k === 'e' ? 1 : -1); }
  else if (k === 't' && (S.inBsm || S.inMine) && !e.repeat) { setAutoFire(!S.tpHold); toast(S.tpHold ? (S.inBsm ? '🔥 Auto-fire on (T again to stop)' : '⛏️ Auto-mine on (T again to stop)') : 'Auto-fire off'); }
  else if ((e.key === 'PageUp' || k === ']' || e.key === 'PageDown' || k === '[') && S.towerChunk && S.me && S.towerChunk === G.ck(S.me.home[0], S.me.home[1])) { const up = e.key === 'PageUp' || k === ']'; const nf = Math.max(0, Math.min(S.me.floors - 1, S.f + (up ? 1 : -1))); if (nf !== S.f) send({ t: 'elevator', f: nf }); }
  else if (k === 'h') action('home');
  else if (TRAVEL_KEYS[k] && !e.repeat) action(TRAVEL_KEYS[k]);
  else if (k === 'm') toggleMap();
  else if (KEY_MODAL[k] && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); action(KEY_MODAL[k]); }
  else if (k === 'u') upgradeHovered(e.shiftKey);

});
addEventListener('keyup', (e) => { S.keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { S.keys = {}; S.mouse.down = -1; S.mouse.ads = false; setAutoFire(false); });
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
function setRay() { ndc.set((S.mouse.x / innerWidth) * 2 - 1, -(S.mouse.y / innerHeight) * 2 + 1); raycaster.setFromCamera(ndc, camera); }
const ownsTile = (x, y) => S.me && S.me.claims.includes(G.ck(...G.chunkOf(x, y)));
const chunkAtTile = (x, y) => S.chunks.get(G.ck(...G.chunkOf(x, y)));
const myMachineAt = (x, y, f = S.f) => { if (!ownsTile(x, y)) return null; const c = chunkAtTile(x, y); return c ? c.machineMap.get(x + ',' + y + ',' + f) : null; };
const cv = renderer.domElement;
// ---------- 📱 touch ----------
const TOUCH = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
if (TOUCH) document.body.classList.add('touch');
/* 🕹️ the touch stick: direction (f forward, r right) and how far it is pushed (k); moveFR / moveK feed every movement mode */
const JOY = { on: false, f: 0, r: 0, k: 1 }, TAPN = [0, 0];
function moveFR() { if (JOY.on) return [JOY.f, JOY.r]; let f = 0, r = 0; if (S.keys.w || S.keys.arrowup) f += 1; if (S.keys.s || S.keys.arrowdown) f -= 1; if (S.keys.d || S.keys.arrowright) r += 1; if (S.keys.a || S.keys.arrowleft) r -= 1; return [f, r]; }
function moveK() { return JOY.on ? JOY.k : 1; }
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('mousemove', (e) => {
  if (S.map) {
    const dx = e.clientX - S.mouse.x, dy = e.clientY - S.mouse.y; S.mouse.x = e.clientX; S.mouse.y = e.clientY;
    if (S.mouse.rdrag) { S.cam.yaw -= dx * 0.006 * SETTINGS.sens; S.map.pitch = Math.max(0.45, Math.min(1.5, S.map.pitch + dy * 0.004)); }
    else if (S.mouse.down === 0) mapPan(dx, dy);
    return;
  }
  const dx = e.clientX - S.mouse.x; S.mouse.x = e.clientX; S.mouse.y = e.clientY;
  if (document.pointerLockElement === cv) { mouseLook(e.movementX, e.movementY); return; }
  if (S.mouse.rdrag) { if (firstPerson()) mouseLook(dx * 1.6, (e.clientY - (S.mouse.py ?? e.clientY)) * 1.6); else S.cam.yaw -= dx * 0.006 * SETTINGS.sens; S.mouse.py = e.clientY; return; }
  S.mouse.py = e.clientY;
});
cv.addEventListener('mousedown', (e) => {
  if (S.inCas && !S.map && e.button === 0) { if (document.pointerLockElement !== cv && !TOUCH) { cv.requestPointerLock?.(); return; } casClick(); return; }
  if (S.inRanch && !S.map && e.button === 0) { if (document.pointerLockElement !== cv && !TOUCH) { cv.requestPointerLock?.(); return; } ranchClick(); return; }
  if (S.map) { if (e.button === 0) S.mouse.down = 0; else S.mouse.rdrag = true; S.mouse.x = e.clientX; S.mouse.y = e.clientY; e.preventDefault(); return; }
  if (e.button === 0 && !S.inMine) {
    const locked = document.pointerLockElement === cv, b = locked ? buttonAt(0, 0) : buttonAt((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    if (b && pressButton(b)) { S.mouse.down = -1; return; }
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
addEventListener('mouseup', (e) => { if (e.button === 2 && !SETTINGS.tpad) S.mouse.ads = false; S.mouse.down = -1; S.mouse.rdrag = false; });
// ---------- 📱 touch controls: thumb down anywhere on the left = a floating analog stick, drag anywhere else looks,
// tap presses what you tap (console buttons, casino tables, ranch things), pinch zooms, buttons on the right ----------
if (TOUCH) {
  const ui = document.createElement('div'); ui.id = 'touchUI'; document.body.append(ui);
  const applySize = () => ui.style.setProperty('--tcs', String(SETTINGS.tcSize || 1)); applySize(); window.__tcSize = applySize;
  const buzz = () => { if (SETTINGS.buzz === false) return; try { navigator.vibrate && navigator.vibrate(8); } catch {} };
  const zone = el('div', { class: 'tc-zone' }), stick = el('div', { class: 'tc-stick' }, el('div', { class: 'tc-knob' })), knob = stick.firstChild;
  const B = (id, label, title) => el('button', { class: 'tc-btn', id, title }, label);
  const bJump = B('tcJump', '⤒', 'Jump'), bUse = B('tcUse', '✋', 'Use'), bFire = B('tcFire', '🔥', 'Fire / mine (hold, drag to aim)'), bAim = B('tcAim', '🎯', 'Aim'), bPrev = B('tcPrev', '◀', 'Previous gun'), bNext = B('tcNext', '▶', 'Next gun'), bAuto = B('tcAuto', 'A', 'Auto-fire / mine'), bRoll = B('tcRoll', '🌀', 'Dodge-roll'), bSlide = B('tcSlide', '⬇', 'Slide');
  const bNuke = B('tcNuke', '☢️', 'Nuke (spends Mana)'), bCam = B('tcCam', '📷', 'First / third person'), bTop = B('tcTop', '⏫', 'Back to the top of the mine'), bUp = B('tcUp', '▲', 'Floor up'), bDown = B('tcDown', '▼', 'Floor down');
  const bMenu = el('button', { class: 'tc-menu', title: 'Menus' }, '☰'), bChat = el('button', { class: 'tc-chat', title: 'Chat' }, '💬');
  ui.append(zone, stick, el('div', { class: 'tc-acts' }, bAuto, bAim, bPrev, bNext, bSlide, bRoll, bNuke, bUse, bJump, bFire), el('div', { class: 'tc-side' }, bCam, bTop, bUp, bDown), bMenu, bChat);
  // the toolbar becomes a pop-up grid
  bMenu.onclick = () => { document.body.classList.toggle('tb-open'); sfx('click'); };
  for (const b of document.querySelectorAll('#toolbar button')) b.addEventListener('click', () => document.body.classList.remove('tb-open'));
  bChat.onclick = () => { document.body.classList.toggle('chat-open'); if (document.body.classList.contains('chat-open')) chatInput.focus(); else chatInput.blur(); };
  const look = (dx, dy) => { const k = 2.2 + Math.min(1.6, Math.hypot(dx, dy) * 0.05); mouseLook(dx * k, dy * k); };   /* a fast flick turns a bit further */
  // a button: down / up callbacks; with drag = true the same finger can slide off it to look around (fire + aim at once)
  const press = (btn, down, up, drag) => { let id = null, lx = 0, ly = 0;
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); const t = e.changedTouches[0]; id = t.identifier; lx = t.clientX; ly = t.clientY; btn.classList.add('on'); buzz(); down(); }, { passive: false });
    if (drag) btn.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === id) { look(t.clientX - lx, t.clientY - ly); lx = t.clientX; ly = t.clientY; } }, { passive: false });
    const end = (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === id) { id = null; btn.classList.remove('on'); if (up) up(); } };
    btn.addEventListener('touchend', end, { passive: false }); btn.addEventListener('touchcancel', end); };
  press(bJump, () => { if (S.inBsm) bsmJump(); else worldJump(); });
  press(bUse, () => { if (S.interact) { S.interact.act(); handPoke(); } else { const b = buttonAt(0, 0); if (b) pressButton(b); } });
  press(bFire, () => { S.mouse.down = 0; }, () => { S.mouse.down = -1; }, true);
  press(bAim, () => { S.mouse.ads = !S.mouse.ads; bAim.classList.toggle('lit', S.mouse.ads); }, null, true);
  press(bPrev, () => bsmCycleGun(-1)); press(bNext, () => bsmCycleGun(1));
  press(bAuto, () => { setAutoFire(!S.tpHold); bAuto.classList.toggle('lit', !!S.tpHold); });
  press(bRoll, () => dodgeRoll()); press(bSlide, () => bsmSlide());
  press(bNuke, () => throwNuke());
  press(bCam, () => { setThird(S.tpd ? 0 : 6); });
  press(bTop, () => { MINE_SPAWN(); toast('Back at the top of your mine.'); });
  const floorGo = (d) => { if (!S.me) return; const nf = Math.max(0, Math.min(S.me.floors - 1, S.f + d)); if (nf !== S.f) send({ t: 'elevator', f: nf }); };
  press(bUp, () => floorGo(1)); press(bDown, () => floorGo(-1));
  // what a quick tap does: casino tables / ranch things / console buttons under your finger
  const tapAt = (x, y) => { if (S.map || modalKind) return; S.mouse.x = x; S.mouse.y = y; const nx = (x / innerWidth) * 2 - 1, ny = -(y / innerHeight) * 2 + 1;
    if (S.inCas || S.inRanch) { TAPN[0] = nx; TAPN[1] = ny; try { if (S.inCas) casClick(); else ranchClick(); } finally { TAPN[0] = TAPN[1] = 0; } return; }
    if (S.inMine) return;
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
  cv.addEventListener('touchstart', (e) => { e.preventDefault(); for (const t of e.changedTouches) tc.set(t.identifier, { x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, t0: performance.now() });
    if (tc.size === 2) { const [a, b] = [...tc.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); } }, { passive: false });
  cv.addEventListener('touchmove', (e) => { e.preventDefault();
    for (const t of e.changedTouches) { const o = tc.get(t.identifier); if (!o) continue; const dx = t.clientX - o.x, dy = t.clientY - o.y; o.x = t.clientX; o.y = t.clientY;
      if (tc.size === 1) { if (S.map) mapPan(dx, dy); else if (!modalKind) look(dx, dy); } }
    if (tc.size === 2 && pinch0) { const [a, b] = [...tc.values()], d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), q = pinch0 / d; pinch0 = d;
      if (S.map) S.map.dist = Math.max(MAP_ZOOM[0], Math.min(MAP_ZOOM[1], S.map.dist * q));
      else if (!S.inMine && !S.inBsm && !modalKind) { const z = (S.tpd || 2.9) * q; setThird(z < 3 ? 0 : z); } } }, { passive: false });
  const tEnd = (e) => { for (const t of e.changedTouches) { const o = tc.get(t.identifier); tc.delete(t.identifier); if (!o) continue;
    if (performance.now() - o.t0 < 260 && Math.hypot(t.clientX - o.x0, t.clientY - o.y0) < 12 && !pinch0) tapAt(t.clientX, t.clientY); }
    if (tc.size < 2) pinch0 = 0; };
  cv.addEventListener('touchend', tEnd); cv.addEventListener('touchcancel', tEnd);
  // show only the buttons that make sense where you are
  setInterval(() => { const bsm = !!S.inBsm, mine = !!S.inMine && !bsm, act = bsm || mine, world = !S.inMine && !S.inCas && !S.inRanch && !S.map, P0 = window.PRISON, M = S.me && S.me.mine;
    const hide = !!modalKind || !S.connected; ui.classList.toggle('hidden', hide); if (hide && sid !== null) stickOff();
    const nukeOn = !!(mine && M && P0 && P0.tLv(M, 'nuke') > 0), myTower = !!(world && S.me && S.me.floors > 1 && S.towerChunk && S.towerChunk === G.ck(S.me.home[0], S.me.home[1]));
    bFire.textContent = mine ? '⛏️' : '🔥';
    for (const [b, on] of [[bFire, act], [bAuto, act], [bAim, bsm], [bPrev, bsm], [bNext, bsm], [bSlide, bsm], [bRoll, !mine], [bUse, !bsm], [bNuke, nukeOn], [bTop, mine], [bCam, world && !S.free], [bUp, myTower && S.f < S.me.floors - 1], [bDown, myTower && S.f > 0]]) b.classList.toggle('hidden', !on);
    bNuke.classList.toggle('ready', nukeOn && (M.mana || 0) >= P0.NUKE_COST); bCam.classList.toggle('lit', !!S.tpd); bAuto.classList.toggle('lit', !!S.tpHold);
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
    if (H.works) for (const w of G.WORKS) { const site = H.works[w.id], dw = dist(S.x, S.y, site.x, site.y); if (dw < 14) consider(dw - 3, `${w.icon} Help build ${w.name} (+25% here)`, () => { worksFocus = w.id; openModal('works'); }); }
  }
  { const tc = S.f > 0 ? S.chunks.get(S.towerChunk) : chunkAtTile(Math.floor(S.x), Math.floor(S.y));
    if (tc && tc.foot && G.inFoot(tc.foot, S.x, S.y)) { const de = dist(S.x, S.y, tc.foot.elev.x + 1, tc.foot.elev.y + 1); if (de < 2.4) consider(de - 1, `⇅ Elevator (floor ${S.f + 1} of ${tc.floors})`, () => openModal('elevator', tc)); } }  for (const b of BTN.list) if (b.big && btnRoot.visible) { const d = dist(S.x, S.y, b.x, b.z); if (d < 1.4) consider(d - 0.5, `Press: ${b.title} (${b.cost > 0 ? '$' + fmt(b.cost) : 'maxed'})`, () => pressButton(b)); }
  if (S.pkCpBest && S.f === 0 && (S.pkz || 0) < 0.6) { const P0 = G.PARKOUR.start, d = dist(S.x, S.y, P0.x, P0.y); if (d < 5) consider(d - 1, `🚩 Back up to checkpoint ${S.pkCpBest} (${G.PARKOUR.SECS[S.pkCpBest] || 'top'} next; not timed)`, () => send({ t: 'pkCp' })); }
  { const fm = S.me && S.me.ranch && S.me.ranch.farm, M = G.hubSites(0, 0).market, d = dist(S.x, S.y, M.x, M.y);
    if (fm && S.f === 0 && d < 9 && window.FARM.countOf(fm.cargo) > 0) consider(d - 2, `🎪 Sell your cargo (${window.FARM.countOf(fm.cargo)} goods) at the Farmers Market`, () => send({ t: 'farmSellTown' })); }
  if (S.boss) { const d = dist(S.x, S.y, bossView.pos.x, bossView.pos.y); if (d < G.BOSS.hitRange + 0.5) consider(0, '⚔️ F smash · jump + F slam · hold Z heavy · X throw scrap · R dodge', () => {}); }
  const c = chunkAtTile(Math.floor(S.x), Math.floor(S.y));
  if (c && c.owner) {
    let vault = null; for (const ch of [c, ...G.DIRS.map(([a, b]) => S.chunks.get(G.ck(c.cx + a, c.cy + b)))]) if (ch && ch.vault && ch.owner.id === c.owner.id) vault = ch.vault;
    if (vault && S.f === 0) {
      const dv = dist(S.x, S.y, vault.cx, vault.cy);
      if (c.owner.id === S.myId) {
        const dp = dist(S.x, S.y, vault.cx - 2.2, vault.cy); if (dp < 1.8) consider(dp - 0.5, '⛏️ Enter your Prison Mine', () => send({ t: 'enterMine' }));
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
let lastSend = 0, lastSX = 0, lastSY = 0, lastT = performance.now();
const camTarget = new THREE.Vector3(), v3 = new THREE.Vector3();
let lastDraw = 0, shadowN = 0; const _sunAt = new THREE.Vector3(1e9, 0, 0);
function frame(now) {
  requestAnimationFrame(frame);
  { const cap = +SETTINGS.fpsCap || 0; if (cap && now - lastDraw < 1000 / cap - 1.5) return; lastDraw = now; }   /* ⚡ FPS cap (Settings): skip frames, saves battery and heat */
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now; const t = now / 1000; SHADER_TIME.value = t;
  if (S.connected) { updatePropBatches(); updateHaulUi(now); }
  if (MOMO.hud && (!S.inMine || S.inBsm || !S.connected) && !MOMO.hud.classList.contains('hidden')) MOMO.hud.classList.add('hidden');   /* the Momentum HUD only updates inside the mine: hide it on the way out */
  if (S.connected) { if (S.inBsm) updateBsm(dt, now, t); else if (S.inCas) updateCas(dt, now, t); else if (S.inRanch) updateRanch(dt, now, t); else if (S.inMine) updateMine(dt, now, t); else updateWorld(dt, now, t); updateCommon(dt, now, t); pumpChunkQueue(6); treeRebuild(); tickCrate(dt); tickAudio(now); }
  trackPerf(dt);
  stylePreviewTick(dt, t);
  if (sun.castShadow) { const every = qualityLevel >= 2 ? 2 : 3;   /* ⚡ cached shadows: redraw when the sun box moved, else every 2nd / 3rd frame for moving players and machines */
    if (++shadowN >= every || _sunAt.distanceToSquared(sun.position) > 1e-6) { shadowN = 0; _sunAt.copy(sun.position); renderer.shadowMap.needsUpdate = true; } }
  if (qualityLevel > 0) composer.render(); else renderer.render(scene, camera);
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
let envAt = -1e9, skyEnv = null;
function refreshSkyEnv(now) {
  if (S.inMine) { if (scene.environment !== ROOM_ENV) scene.environment = ROOM_ENV; return; }
  if (now - envAt < 10000 && skyEnv) { if (scene.environment !== skyEnv) scene.environment = skyEnv; return; }
  envAt = now; envGround.material.color.set(0x3d5a32).multiplyScalar(0.25 + 0.75 * (1 - (S.night || 0)));
  const savedPos = envSky.position.clone(); envSky.onBeforeRender = () => {};   // the capture camera sits at the centre
  const rt = pmrem.fromScene(envScene, 0, 0.1, 500); if (skyEnv) skyEnv.dispose(); skyEnv = rt.texture; scene.environment = skyEnv; envSky.position.copy(savedPos);
}
const LAMP_KEY = '#fff1b8' + JSON.stringify({ emissive: '#fff1b8', ei: 3, rough: 0.4 }); let _lampMat = null;   // street-lamp glow follows the night
const SUN_DUSK = new THREE.Color(0xff9a5a), SUN_NIGHT = new THREE.Color(0x8fa8ff);   // reused every frame (no allocations)
function dayNight(now) {
  const ph = (Date.now() % G.DAY_MS) / G.DAY_MS, h = Math.sin(ph * Math.PI * 2); // h: 1 noon … -1 midnight
  const day = THREE.MathUtils.smoothstep(h, -0.25, 0.35), dusk = Math.max(0, 1 - Math.abs(h) / 0.3);
  const mix = (k) => _c1.copy(NIGHT[k]).lerp(DAY[k], day).lerp(DUSK[k], dusk * 0.6);
  skyMat.uniforms.top.value.copy(mix('top')); skyMat.uniforms.bottom.value.copy(mix('bottom')); FOG_WORLD.color.copy(mix('fog'));
  // nights keep enough moonlight + sky fill that factory floors stay readable (they used to go pitch black)
  sun.intensity = 0.35 + day * 2.25; hemi.intensity = 0.55 + day * 0.45; scene.environmentIntensity = 0.32 + day * 0.2;
  sun.color.copy(_c2.set(0xffe7c2).lerp(SUN_DUSK, dusk * 0.7).lerp(SUN_NIGHT, 1 - day));
  // factory work lights: at night the tower floors glow softly (their own texture as the emissive map), like a lit hall
  for (const fm of [FLOOR_MATS.ground, FLOOR_MATS.upper]) fm.emissiveIntensity = (1 - day) * 0.42;
  CEIL_MAT.emissiveIntensity = 1.1 + (1 - day) * 0.9;
  const lamp = _lampMat || (_lampMat = matCache.get(LAMP_KEY)); if (lamp) lamp.emissiveIntensity = 1.5 + (1 - day) * 4;
  S.night = 1 - day; skyMat.uniforms.sunAmt.value = day; refreshSkyEnv(now); skyMat.uniforms.sunCol.value.set(0xfff2d0).lerp(_c2.set(0xff9a5a), dusk * 0.8);
  // stars come out, tower windows glow warm and the neon reads from far away
  stars.material.opacity = Math.max(0, S.night - 0.35) * 1.5 * (0.85 + 0.15 * Math.sin(now / 900)); stars.visible = stars.material.opacity > 0.02 && !S.inMine;
  for (const gm of [TOWER_MATS.glass, TOWER_MATS.glass0]) { gm.emissive.set(0xffc26b); gm.emissiveIntensity = S.night * 0.55; }
  for (const fm of _farMats.values()) fm.emissiveIntensity = 0.15 + S.night * 1.1;
}
// Basement: Q = previous gun, E = next gun (only guns you own; wraps around)
function bsmCycleGun(dir) {
  const b = S.me && S.me.bsm; if (!b) return;
  const own = G.GUN_IDS.filter((id) => b.guns[id] !== undefined); if (own.length < 2) { toast('🔒 Unlock more guns in the 🔫 Armory to switch with Q / E', 'bad'); return; }
  const i = own.indexOf(b.gun), id = own[(i + dir + own.length) % own.length]; send({ t: 'bsmGun', id });
}
function camKeys(dt) { if (!modalKind && document.activeElement !== chatInput) { if (S.keys.q) S.cam.yaw += dt * 2.2 * SETTINGS.sens; if (S.keys.e) S.cam.yaw -= dt * 2.2 * SETTINGS.sens; } }
// ---- World Map view: fly the camera up and look around the whole world (X or the 🗺️ Map button) ----
const mapMarker = new THREE.Group();
{
  const beam = new THREE.Mesh(cyl(0.35, 0.35, 30, 10), std('#fde047', { emissive: '#fde047', ei: 2, opacity: 0.5 })); beam.position.y = 15;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.18, 8, 32), glow('#fde047', 3)); ring.rotation.x = Math.PI / 2; ring.position.y = 0.3;
  const lbl = textSprite('📍 You', { color: '#fde047', size: 64, scale: 2.2, bill: true }); lbl.position.y = 32;
  mapMarker.add(beam, ring, lbl); mapMarker.visible = false; worldRoot.add(mapMarker);
}
const MAP_ZOOM = [30, 320];
function toggleMap(force) {
  const on = force ?? !S.map; if (on === !!S.map) return;
  if (on) {
    if (S.inMine || !S.connected) return;
    unlockLook(); if (modalKind) closeModal();
    S.map = { x: S.x, y: S.y, dist: 95, pitch: 1.05, sent: 0 };
  } else {
    S.map = null; send({ t: 'view', x: null }); FOG_WORLD.near = FOG_NEAR; FOG_WORLD.far = FOG_FAR; mapMarker.visible = false;
  }
  $('mapHint').classList.toggle('hidden', !on); document.querySelector('#toolbar [data-act=map]')?.classList.toggle('active', on);
}
function mapPan(dx, dy) {   // drag in screen pixels: the ground follows the mouse
  const M = S.map, yaw = S.cam.yaw, sc = M.dist * 0.0021;
  M.x += (-Math.cos(yaw) * dx - Math.sin(yaw) * dy) * sc; M.y += (Math.sin(yaw) * dx - Math.cos(yaw) * dy) * sc;
}
function updateMapView(dt, now) {
  const M = S.map;
  if (!modalKind && document.activeElement !== chatInput) {
    let f = 0, r = 0;
    [f, r] = moveFR();
    if (f || r) { const yaw = S.cam.yaw, sp = M.dist * 0.9 * dt * (S.keys.shift ? 2.5 : 1); M.x += (-Math.sin(yaw) * f + Math.cos(yaw) * r) * sp; M.y += (-Math.cos(yaw) * f - Math.sin(yaw) * r) * sp; }
  }
  S.cam.tx = M.x; S.cam.ty = M.y;   // sun, ground and culling follow the map camera
  const p = M.pitch, d = M.dist;
  setFov(48);
  camera.position.set(M.x + Math.sin(S.cam.yaw) * Math.cos(p) * d, Math.sin(p) * d, M.y + Math.cos(S.cam.yaw) * Math.cos(p) * d); camera.lookAt(M.x, 0, M.y);
  FOG_WORLD.near = d * 1.2; FOG_WORLD.far = d * 3.4;
  if (now - M.sent > 250) { M.sent = now; send({ t: 'view', x: Math.round(M.x), y: Math.round(M.y) }); }   // load the chunks around where you look
  mapMarker.visible = true; mapMarker.position.set(S.x, S.f * G.TOWER.FH, S.y); mapMarker.scale.setScalar(Math.max(1, d / 90));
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
function setFov(f) { const near = S.inMine || S.inBsm ? NEAR_MINE : NEAR_WORLD; if (camera.fov !== f || camera.near !== near) { camera.fov = f; camera.near = near; camera.updateProjectionMatrix(); } }
// Space jumps; a second Space in mid-air ragdolls you (everyone nearby sees it)
function worldJump() {
  if (S.free || S.inMine || !S.connected || S.map || modalKind || S.rag || (S.me && S.me.stunLeft > 0)) return;
  if (!S.air) { S.air = true; S.jvz = 7.2; S.jz = (S.jz || 0) + 0.001; S.jumps = 1; sfx('jump'); send({ t: 'jump' }); hand.jump = 1; }
  else if (S.jumps === 1 && !pkNear()) { S.jumps = 2; startMyRagdoll(); }
}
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
  setFov(72);
  camera.position.set(S.x, S.camY + (EYE - 0.7) + (S.jz || 0) - (S.landKick || 0) * 0.12 + (VEH_SEAT[myHaul().k] || 0), S.y);
  camera.rotation.set(S.cam.look, S.cam.yaw, 0, 'YXZ');
  if (S.free) { camera.position.set(S.free.x, S.free.y, S.free.z); return; }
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
let pkBuilt = false, pkSentAt = 0; const pkDyn = [];
const pkTime = () => Date.now() / 1000;   /* everyone's course moves on the wall clock, so players see the same sliders */
const pkNear = () => S.f === 0 && !S.inMine && !S.inBsm && Math.hypot(S.x - G.PARKOUR.ax, S.y - G.PARKOUR.ay) < 16;
function buildParkour() {
  pkBuilt = true; const g = new THREE.Group(), K = G.PARKOUR, N = K.P.length;
  const SEC_COL = ['#38bdf8', '#a78bfa', '#f472b6', '#e2e8f0', '#fb923c', '#4ade80'];
  K.P.forEach((q, i) => {
    const col = q.cp ? '#2dd4bf' : i === N - 1 ? '#fde047' : SEC_COL[q.sec] || '#38bdf8';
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
  const s0 = cachedSprite('🧗 SKY CLIMB · 6 sections · 🏆 daily reward · ⏱️ timed', { color: '#fde68a', size: 44, scale: 0.6 }); s0.position.set(K.start.x, K.start.h + 2.2, K.start.y); g.add(s0);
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
function updateWorld(dt, now, t) {
  if (!pkBuilt && S.connected) buildParkour();
  pkTick(t);
  const me = S.me; camKeys(dt);
  const stunned = me && me.stunLeft > 0;
  // movement with a little momentum (snappy on the ground, floaty in the air), gravity for jumps, no input while ragdolled
  const V = S.vel || (S.vel = { x: 0, y: 0 }); let tvx = 0, tvy = 0, sprint = 1;
  if (S.free) {   /* 🎥 free camera: you stand still, the camera flies (WASD, Space up, Shift down) */
    if (S.inMine || S.inBsm || S.map) S.free = null;
    else if (!modalKind && document.activeElement !== chatInput) { const yaw = S.cam.yaw, cl = Math.cos(S.cam.look), sp = 14 * dt; let f = 0, r = 0, u = 0;
      [f, r] = moveFR(); if (S.keys[' ']) u += 1; if (S.keys.shift) u -= 1;
      S.free.x += (-Math.sin(yaw) * cl * f + Math.cos(yaw) * r) * sp; S.free.z += (-Math.cos(yaw) * cl * f - Math.sin(yaw) * r) * sp; S.free.y = Math.max(0.3, Math.min(400, S.free.y + (Math.sin(S.cam.look) * f + u) * sp)); }
  }
  if (!modalKind && document.activeElement !== chatInput && !stunned && !S.map && !S.rag && !S.free) {
    let f = 0, r = 0;
    [f, r] = moveFR();
    if (f || r) {
      const yaw = S.cam.yaw; let vx = -Math.sin(yaw) * f + Math.cos(yaw) * r, vz = -Math.cos(yaw) * f - Math.sin(yaw) * r; const l = Math.hypot(vx, vz); vx /= l; vz /= l;
      sprint = (S.keys.shift ? G.SPRINT : 1) * haulMult() * moveK(); tvx = vx * G.walkSpeed * sprint; tvy = vz * G.walkSpeed * sprint; S.moving = true;
    }
  }
  const climb = pkNear(), pkT = pkTime();
  { const q = climb && !S.air && S.pkOn >= 0 && G.PARKOUR.P[S.pkOn], c = S.pkCarry, b = q && q.mv && G.pkAt(q, pkT);   /* ride a slider: move with it since last frame */
    if (b && c && c.i === S.pkOn) { S.x += b.x - c.x; S.y += b.y - c.y; } S.pkCarry = b ? { i: S.pkOn, x: b.x, y: b.y } : null; }
  const pkBlk = (x, y) => climb && G.pkHit(x, y, S.jz || 0, pkT) && !G.pkHit(S.x, S.y, S.jz || 0, pkT);   /* already inside one (a slider pushed you)? you can walk out */
  if (!S.rag) {
    const acc = Math.min(1, dt * (S.air ? 6 : 30)); V.x += (tvx - V.x) * acc; V.y += (tvy - V.y) * acc;
    if (S.dash) { if (performance.now() < S.dash.until) { V.x = S.dash.vx; V.y = S.dash.vy; } else { S.dash = null; V.x *= 0.3; V.y *= 0.3; } }
    if (Math.abs(V.x) + Math.abs(V.y) > 0.02) {
      const ox = S.x, oy = S.y, nx = S.x + V.x * dt, ny = S.y + V.y * dt;
      if (!blocked(nx, S.y, now) && !pkBlk(nx, S.y)) S.x = nx; else V.x = 0; if (!blocked(S.x, ny, now) && !pkBlk(S.x, ny)) S.y = ny; else V.y = 0;
      if (!S.air) footsteps(Math.hypot(S.x - ox, S.y - oy), sprint > 1);
    }
  }
  if (S.air) { const z0 = S.jz || 0; S.jvz -= 24 * dt; S.jz += S.jvz * dt;
    if (climb && S.jvz > 0) { const c = G.pkCeil(S.x, S.y, z0, S.jz, pkT); if (c !== null) { S.jz = c; S.jvz = 0; sfx('land'); } }
    const sp = S.jvz <= 0 && climb ? G.pkSupport(S.x, S.y, z0 + 0.12, pkT) : { i: -1, h: 0 };
    if (S.jz <= sp.h) { const hard = -S.jvz; S.jz = sp.h; S.jvz = 0; S.air = false; S.jumps = 0; S.pkOn = sp.i; S.landKick = Math.min(1, hard / 9); if (hard > 3) sfx('land'); } }
  else if (climb || (S.jz || 0) > 0) { const q = S.pkOn >= 0 && G.PARKOUR.P[S.pkOn], zp = Math.max((S.jz || 0) + 0.12, q && q.mv ? G.pkAt(q, pkT).h + 0.01 : 0);   /* a lift that moved a lot since last frame (low fps) still holds you */
    const sp = climb ? G.pkSupport(S.x, S.y, zp, pkT) : { i: -1, h: 0 };
    if (sp.i < 0 && (S.jz || 0) > 0.01) { S.air = true; S.jvz = 0; S.jumps = 1; S.pkOn = -1; }   /* walked off, or the tile faded */
    else { S.jz = sp.h; S.pkOn = sp.i; } }
  S.pkz = S.air ? (climb ? G.pkGround(S.x, S.y, S.jz || 0, pkT) : 0) : S.jz || 0;
  if (climb && !S.air && S.pkOn >= 0) { const q = G.PARKOUR.P[S.pkOn];   /* ⏱️ the clock starts when you leave the start pad; 🚩 checkpoints */
    if (S.pkOn === 0) S.pkRun = { t0: now, cp: 0 };
    else if (q.cp && S.pkRun && q.cp > S.pkRun.cp) { S.pkRun.cp = q.cp; toast(`🚩 Checkpoint ${q.cp} · ${G.PARKOUR.SECS[q.cp - 1]} done · ⏱️ ${((now - S.pkRun.t0) / 1000).toFixed(1)} s. Next: ${G.PARKOUR.SECS[q.cp] || 'the top'}`, 'good'); sfx('quest'); }
    if (q.cp) S.pkCpBest = Math.max(S.pkCpBest || 0, q.cp); }
  { if (!S.air && S.pkOn === G.PARKOUR.P.length - 1 && now - pkSentAt > 30000) { pkSentAt = now; send({ t: 'pkTop', ms: S.pkRun ? Math.round(now - S.pkRun.t0) : 0 }); S.pkRun = null; } }
  S.landKick = Math.max(0, (S.landKick || 0) - dt * 4);
  if (S.rag) tickMyRagdoll(now);
  { const a = +S.cam.yaw.toFixed(2), l = +S.cam.look.toFixed(2), turned = Math.abs(a - (S.sentA ?? 99)) > 0.03 || Math.abs(l - (S.sentL ?? 99)) > 0.04;   /* where you look travels with your moves */
    if (now - lastSend > 66 && (S.x !== lastSX || S.y !== lastSY || (turned && now - lastSend > 110))) { lastSend = now; lastSX = S.x; lastSY = S.y; S.sentA = a; S.sentL = l; send({ t: 'move', x: +S.x.toFixed(3), y: +S.y.toFixed(3), a, l, z: +(S.pkz || 0).toFixed(2) }); } }
  if (!S.map) { S.cam.tx += (S.x - S.cam.tx) * Math.min(1, dt * 18); S.cam.ty += (S.y - S.cam.ty) * Math.min(1, dt * 18); }
  // which tower am I inside? (drives the cut-away view)
  if (S.f === 0) { const c0 = chunkAtTile(Math.floor(S.x), Math.floor(S.y)); S.towerChunk = c0 && c0.foot && G.inFoot(c0.foot, S.x, S.y) ? c0.k : null; }
  S.camY = (S.camY ?? 0) + ((S.f * G.TOWER.FH + 0.8) - (S.camY ?? 0)) * Math.min(1, dt * 8);
  if (S.map) updateMapView(dt, now); else if (S.rag && myView && myView.rag) placeRagCam(); else if (firstPerson()) placeFirstPerson(); else { S.camPk = (S.camPk || 0) + ((S.pkz || 0) - (S.camPk || 0)) * Math.min(1, dt * 6); camTarget.set(S.cam.tx, S.camY + S.camPk, S.cam.ty); placeCamera(camTarget, S.cam.pitch); }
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
    if (!S.air) S.airHit = false;
    if (free && S.keys.f && S.air && !S.airHit && dB < BB.hitRange + BB.atk.air.reach) { S.airHit = true; send({ t: 'hit', k: 'air' }); handPoke(); }
    else if (free && S.keys.f && !S.air && dB < BB.hitRange && now - (S.lastHit || 0) > BB.hitCooldown) { S.lastHit = now; send({ t: 'hit' }); handPoke(); }
    if (free && S.keys.z && !S.zAt) S.zAt = now;
    if (S.zAt && !S.keys.z) { if (free && now - S.zAt >= BB.atk.heavy.hold && dB < BB.hitRange) { send({ t: 'hit', k: 'heavy' }); handPoke(); } S.zAt = 0; }
    if (free && S.keys.x && !S.xWas && me2 && me2.sc > 0) { send({ t: 'hit', k: 'throw' }); handPoke(); } S.xWas = !!S.keys.x;
    { const hud = $('bossMe'), show = dB < 40; hud.classList.toggle('hidden', !show);
      if (show) { const hp = me2 ? me2.hp / me2.max : 1; $('bmHp').style.width = (hp * 100).toFixed(0) + '%'; $('bmScrap').textContent = '🔩 ' + (me2 ? me2.sc : 0);
        const ch = $('bmCharge'), cf = S.zAt ? Math.min(1, (now - S.zAt) / BB.atk.heavy.hold) : 0; ch.classList.toggle('hidden', !S.zAt); ch.classList.toggle('full', cf >= 1); ch.firstChild.style.width = (cf * 100).toFixed(0) + '%';
        const kb = $('bmKo'); kb.classList.toggle('hidden', !ko); if (ko) kb.querySelector('b').textContent = Math.ceil((me2.at + me2.ko - now) / 1000); } }
    { const L = B.sc || []; bossView.scraps.forEach((m, i) => { const c = L[i]; m.visible = !!c; if (c) { m.position.set(c[1], 0.4 + Math.sin(t * 3 + i) * 0.12, c[2]); m.rotation.set(t, t * 1.3, 0); } }); }
    for (let i = bossThrows.length - 1; i >= 0; i--) { const th = bossThrows[i], f = (now - th.t0) / 450; if (f >= 1) { bossThrows.splice(i, 1); burstWorld(P.x, P.y, '#fbbf24', 10, 5); continue; } }
    bossView.thrown.forEach((m, i) => { const th = bossThrows[i]; m.visible = !!th; if (th) { const f = (now - th.t0) / 450; m.position.set(th.x0 + (P.x - th.x0) * f, 1.6 + Math.sin(f * Math.PI) * 4 + 3.4 * f, th.y0 + (P.y - th.y0) * f); m.rotation.set(t * 9, t * 7, 0); } });
    if (Math.floor(now / 500) !== S.bossBarTick) { S.bossBarTick = Math.floor(now / 500); updateBossBar(); }
  } else { bossView.group.visible = false; bossView.lane.visible = false; for (const v of bossView.rain) v.grp.visible = false; for (const m of bossView.scraps) m.visible = false; $('bossMe').classList.add('hidden'); }
  // boss combo HUD
  { const bc = S.bCombo, left = bc ? G.BOSS.comboWindow - (now - bc.at) : 0, h = $('bossCombo'), show = !!(S.boss && bc && bc.n >= 2 && left > 0 && !S.inMine);
    if (h) { h.classList.toggle('hidden', !show); if (show) { h.querySelector('.cn').textContent = bc.n; h.querySelector('.cm').textContent = '×' + G.bossComboMult(bc.n).toFixed(2); h.querySelector('.cbar').style.width = (left / G.BOSS.comboWindow) * 100 + '%'; } } }

  tickWorldParticles(dt, t);
  placeSun(S.cam.tx, S.cam.ty);
  ground.position.set(S.cam.tx, -0.02, S.cam.ty);
  // players
  const ff = S.myFlags || {};
  const _mh = myHaul();
  if (myView && me) { myView.update(dt, t, S.x, S.y, { vh: _mh.k, cg: _mh.cg, sn: stunned, yOff: S.f * G.TOWER.FH + 0.1 + (S.pkz || 0), ...myStyle(), self: true, jz: Math.max(0, (S.jz || 0) - (S.pkz || 0)), face: Math.atan2(Math.cos(S.cam.yaw), -Math.sin(S.cam.yaw)) }); if (!myView.rag) myView.g.visible = !firstPerson() || S.tpd > 0 || !!S.free; }
  updateHand(dt, t);
  for (const [id, p] of S.players) {
    const v = playerViews.get(id); if (!v) continue; const k = Math.min(1, dt * 12); p.rx += (p.x - p.rx) * k; p.ry += (p.y - p.ry) * k;
    const pc = chunkAtTile(Math.floor(p.x), Math.floor(p.y)), pf = p.f || 0;
    v.g.visible = !v.rag && !(pc && pc.cut !== undefined && pf > pc.cut);   // while ragdolled the body is drawn by the ragdoll instead
    v.update(dt, t, p.rx, p.ry, { ...p, look: lookFor(id, p.lq) || undefined, yOff: pf * G.TOWER.FH + 0.1 + (p.pz || 0) });
  }
  // chunks animate
  S.frameN = (S.frameN || 0) + 1;
  for (const c of S.chunks.values()) { if (c.machineGroup || c.vaultGroup || c.detailGroup) { const dx = c.ox + 16 - camera.position.x, dz = c.oy + 16 - camera.position.z, d2 = dx * dx + dz * dz, mine = c.k === S.towerChunk; const hn = c.near ? 1.25 : 1, hs = c.detailShell ? 1.2 : 1; c.setNear(mine || d2 < MACHINE_LOD * MACHINE_LOD * hn * hn); c.setShellLod(mine || d2 < SHELL_LOD * SHELL_LOD * hs * hs); /* margins so a tower at the edge does not flicker */ } }
  { const R2 = COVER_LOD * COVER_LOD; for (const c of S.chunks.values()) if (c.cover) { const dx = c.ox + 16 - camera.position.x, dz = c.oy + 16 - camera.position.z, on = dx * dx + dz * dz < R2 * (c.coverOn ? 1.2 : 1); if (on !== c.coverOn) { c.coverOn = on; for (const m of c.cover) m.visible = on; } } }   /* ⚡ LOD: tiny ground cover only near you */
  for (const c of S.chunks.values()) { if (Math.abs(c.ox + 16 - S.cam.tx) < 60 && Math.abs(c.oy + 16 - S.cam.ty) < 50 && (c.k === S.towerChunk || chunkAtTile(Math.floor(S.x), Math.floor(S.y)) === c || (S.frameN + c.cx) % 4 === 0)) c.animate(t); }
  // items: the ore riding every visible line (computed locally from the line's machines and a shared clock)
  renderLineItems(now, t, dt);
  // meteors
  let mn = 0;
  for (const m of S.meteors) { const age = (m.age || 0) / 1000, fall = Math.max(0, 1 - age / 1.2); _m.makeRotationY(t * 3 + m.id); _m.setPosition(m.x - fall * 8, 0.6 + fall * 40, m.y - fall * 6); meteorMesh.setMatrixAt(mn++, _m); m.age = (m.age || 0) + dt * 1000; }
  flushInst(meteorMesh, mn);
  animateWorks(t);
  BELT_MATS.forEach((m, i) => { m.map.offset.x = -(t * 3 * G.BELT_TIERS[i].speed) % 1; });
  updateButtons(dt);
  S.interact = modalKind ? null : findInteract();
  // HUD bits
  const [dx, dy] = G.districtOfChunk(...G.chunkOf(S.x, S.y)), c = chunkAtTile(Math.floor(S.x), Math.floor(S.y));
  const tcH = S.towerChunk && S.chunks.get(S.towerChunk);   // (floor number in the HUD)
  setText('where', `${districtOpenC(dx, dy) ? G.districtName(districtIdx(dx, dy)) : 'Wilderness'}${c && c.owner ? ' · ' + (c.owner.id === S.myId ? 'your land' : c.owner.name) : ''}${tcH && tcH.floors ? ` · ⇅ Floor ${S.f + 1}/${tcH.floors}` : ''}`);
  if (now - (MM.drawn || 0) >= 33) { MM.drawn = now; drawMinimap(now); }   // ~30 fps: smooth turning, gliding players, eased zoom
}
function updateMine(dt, now, t) {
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
  if (fpPickLv !== S.me.pick) { fpPickLv = S.me.pick; const mats = shadedMats(G.PICKAXES[S.me.pick].color); for (const m of fpHead.material) m.dispose(); fpPick.traverse((o) => { if (o === fpHead || o.userData.tip) o.material = mats; }); }
  fpPick.visible = !modalKind;
  { const ph = holding ? mining.swing % 1 : 0, blow = holding ? Math.sin(Math.min(1, ph * 1.6) * Math.PI) : 0;
    if (!holding) mining.swing = 0;
    fpPick.rotation.set(0.15 - blow * 1.2, -0.35, 0.55 + blow * 0.2); fpPick.position.set(0.34 - blow * 0.06, -0.3 + Math.sin(t * 2) * 0.006 - blow * 0.05, -0.62 - blow * 0.1); }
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
function updateCommon(dt, now, t) {
  tickClouds(dt);
  if (S.me) {   // the cash counter rolls toward the real number instead of jumping
    const target = S.me.cash; S.cashShown ??= target;
    S.cashShown += (target - S.cashShown) * Math.min(1, dt * (target < S.cashShown ? 14 : 6));
    if (Math.abs(target - S.cashShown) < Math.max(0.5, Math.abs(target) * 1e-4)) S.cashShown = target;
    setText('cash', '$' + fmt(S.cashShown));
  }
  for (let i = S.floats.length - 1; i >= 0; i--) {
    const f = S.floats[i]; f.t += dt; f.h += dt * 1.2; v3.set(f.x, f.h, f.y).project(camera);
    f.el.style.left = ((v3.x + 1) / 2) * innerWidth + 'px'; f.el.style.top = ((1 - v3.y) / 2) * innerHeight + 'px'; f.el.style.opacity = String(Math.max(0, 1 - f.t / 1.6));
    if (f.t > 1.6) { f.el.remove(); S.floats.splice(i, 1); }
  }
  const pr = $('prompt'); if (S.interact) { setHTML(pr, '<kbd>F</kbd> ' + escHTML(S.interact.text)); pr.classList.remove('hidden'); } else pr.classList.add('hidden');
  $('channel').classList.add('hidden');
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
window.__ct = { S, send, openModal, closeModal, mining, RAN, MP, fpGun, fpHand, BSM, camera, scene, crack, zAudit, startMyRagdoll, renderer, gtaoPass, bloomPass, sun, audioFx, ambState, audio, stylePrev: () => stylePrev }; // debug hook for the console and the test scripts
