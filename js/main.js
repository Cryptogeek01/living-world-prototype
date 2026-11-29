import * as THREE from 'three';
import { ROSTER, WALL_R, BUILD_TYPES, CAMPS } from './data.js';
import { createSim, step, A, A_NAME, hourOf, canPlace, placeSite, orderTrain, orderPatrol, clearPatrol } from './sim.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { loadBase, addClips, Char, makeShieldMat } from './chars.js';
import { GoblinWorld, FX, poseOf } from './combat.js';
import { addStatic, rebuild as rebuildCol } from './collide.js';
import { WEAPONS, WEAPON_IDS } from './weapons.js';
import { Player } from './player.js';
import { updatePairs, trainPose } from './training.js';

// ---------- renderer / scene ----------------------------------------------------------
const canvas = document.getElementById('c');
const isMobile = matchMedia('(pointer:coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x8d9396, 40, 420);
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 1500);
const sim = createSim(ROSTER);
const qh = parseFloat(new URLSearchParams(location.search).get('h')); if (!isNaN(qh)) sim.time = qh * 60;
const qw = parseFloat(new URLSearchParams(location.search).get('warp')); if (qw > 0) for (let k = 0; k < qw * 5; k++) step(sim, 0.1, 2);

const TL = new THREE.TextureLoader();
function tex(name, rep = 1, srgb = true) { const t = TL.load(`assets/tex/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function pbr(n, rep = 1, color = '#ffffff', extra = {}) { return new THREE.MeshStandardMaterial({ map: tex(n + '_diff', rep), normalMap: tex(n + '_nor', rep, false), color, roughness: 0.92, ...extra }); }
const [charBase, envTex, dirtImg, gobBase, warBase, knightBase, animJson, vilBase, womBase, nobleWBase, kingBase] = await Promise.all([
  null, // trooper body retired (pass 5): everyone is on Grab3D rigs
  new RGBELoader().loadAsync('assets/hdri/env_1k.hdr'),
  new Promise(r => { const im = new Image(); im.onload = () => r(im); im.src = 'assets/tex/dirt_diff.jpg'; }),
  loadBase('assets/models/goblin.glb'), loadBase('assets/models/warrior.glb'), loadBase('assets/models/knight.glb'),
  fetch('assets/models/anims.json').then(r => r.json()), loadBase('assets/models/villager.glb'),
  loadBase('assets/models/woman.glb'), loadBase('assets/models/noble_woman.glb'), loadBase('assets/models/king.glb'),
]);
for (const b of [gobBase, warBase, knightBase, vilBase, womBase, nobleWBase, kingBase]) addClips(b, animJson);
womBase.hatCut = true; // herbalist model: hat removed in shader, replaced by a head-wrap
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(envTex).texture; envTex.dispose(); pm.dispose(); }
const rand = (a, b) => a + Math.random() * (b - a);
const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, metalness: 0, flatShading: true, ...o });
function noise(x, z) { return Math.sin(x * .021) * Math.cos(z * .017) * .6 + Math.sin(x * .053 + z * .041) * .3 + Math.sin(z * .11 - x * .07) * .1; }
function heightAt(x, z) { const r = Math.hypot(x, z); const t = THREE.MathUtils.smoothstep(r, 72, 170); return t * (12 + noise(x, z) * 16) + (r > 72 ? noise(x * 3, z * 3) * .6 * t : 0); }

// ---------- sky / lights --------------------------------------------------------------
const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() } },
  vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying vec3 p; void main(){ float h=clamp(p.y*1.6,0.,1.); gl_FragColor=vec4(mix(hor,top,pow(h,.7)),1.); }' });
const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 24, 12), skyMat); scene.add(sky);
const stars = (() => { const g = new THREE.BufferGeometry(), a = []; for (let i = 0; i < 500; i++) { const t = rand(0, 6.28), p = rand(.15, 1.4); a.push(Math.cos(t) * Math.cos(p) * 1100, Math.sin(p) * 1100, Math.sin(t) * Math.cos(p) * 1100); } g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); return new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, color: 0xcfd8ff, transparent: true, fog: false, depthWrite: false })); })();
scene.add(stars);
const hemi = new THREE.HemisphereLight(0xb8c4d0, 0x2a241c, .6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true;
const S = isMobile ? 1024 : 2048; sun.shadow.mapSize.set(S, S);
Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 10, far: 400 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.4;
scene.add(sun, sun.target);

// palette keyframes by hour: [hour, skyTop, horizon/fog, sunColor, sunInt, hemiInt, exposure, windowGlow]
const KEYS = [
  [0, '#060912', '#121a26', '#7d93c4', .9, .34, 1.15, 1.8], [4.8, '#080c16', '#18202c', '#7d93c4', .8, .34, 1.1, 1.6],
  [6.2, '#2a3248', '#8a6656', '#ffa46a', 1.1, .38, 1.0, .9], [8.5, '#41566c', '#8e9295', '#ffe6c4', 2.6, .85, 1.05, .05],
  [16.5, '#3d5065', '#8c8a86', '#ffe2b8', 2.4, .8, 1.05, .05], [18.6, '#2a2540', '#a2603c', '#ff8040', 1.25, .4, 1.05, .9],
  [20.2, '#0b0d18', '#2a2430', '#7a7cb0', .8, .32, 1.1, 1.6], [24, '#060912', '#121a26', '#7d93c4', .9, .34, 1.15, 1.8]];
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function lerpKey(h, idx, isColor, out) {
  let k = 0; while (KEYS[k + 1][0] < h) k++;
  const a = KEYS[k], b = KEYS[k + 1], t = (h - a[0]) / (b[0] - a[0]);
  if (isColor) return out.copy(_c1.set(a[idx])).lerp(_c2.set(b[idx]), t);
  return a[idx] + (b[idx] - a[idx]) * t;
}

// ---------- terrain -------------------------------------------------------------------
{
  const g = new THREE.PlaneGeometry(900, 900, 150, 150); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, col = [];
  const cA = new THREE.Color('#b8b8a4'), cB = new THREE.Color('#8a8e78'), cC = new THREE.Color('#9a9080'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = heightAt(x, z); pos.setY(i, y);
    c.copy(cA).lerp(cB, (noise(x * 4, z * 4) + 1) / 2).lerp(cC, THREE.MathUtils.clamp(y / 30, 0, .6)); col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const t = new THREE.Mesh(g, pbr('grass', 140, '#ffffff', { vertexColors: true, flatShading: false })); t.receiveShadow = true; scene.add(t);
}
// settlement ground decal (paths, fields, dirt) painted on a canvas
{
  const N = 1024, SZ = 150, cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d');
  const w2p = v => (v / SZ + .5) * N;
  const img = x.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { const px = i % N, py = (i / N) | 0, r = Math.hypot(px - N / 2, py - N / 2) / (N / 2); const n = Math.random() * 14 + Math.sin(px * .05) * Math.cos(py * .04) * 6;
    img.data[i * 4] = 70 + n; img.data[i * 4 + 1] = 66 + n; img.data[i * 4 + 2] = 48 + n * .6; img.data[i * 4 + 3] = 70 * (1 - THREE.MathUtils.smoothstep(r, .82, 1)); }
  x.putImageData(img, 0, 0);
  x.globalAlpha = 0.55; x.fillStyle = x.createPattern(dirtImg, 'repeat'); x.fillRect(0, 0, N, N); x.globalAlpha = 1; // light grass/dirt mottling
  { const g2 = x.createRadialGradient(N / 2, N / 2, N * .4, N / 2, N / 2, N / 2); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = g2; x.fillRect(0, 0, N, N); x.globalCompositeOperation = 'source-over'; }
  const dirtPat = x.createPattern(dirtImg, 'repeat');
  x.lineCap = 'round'; x.lineJoin = 'round';
  const path = (pts, wdt, col) => { x.strokeStyle = col; x.lineWidth = wdt / SZ * N; x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(w2p(p[0]), w2p(p[1])) : x.moveTo(w2p(p[0]), w2p(p[1]))); x.stroke(); };
  for (const [wd, col] of [[7, 'rgba(92,76,56,.35)'], [4.5, dirtPat]]) {
    path([[0, 75], [0, 61], [0, 22], [0, 9], [0, -7], [0, -24], [0, -40]], wd, col);
    path([[-28, -2], [0, -2], [28, -2]], wd, col); path([[-28, 15], [0, 16], [29, 16], [32, 28]], wd * .8, col);
    path([[0, 22], [-12, 27], [-30, 28], [-44, 33], [-30, 40]], wd * .7, col); path([[0, 30], [8, 34]], wd * .7, col);
    path([[0, -30], [-26, -21]], wd * .6, col); path([[0, -30], [27, -20]], wd * .6, col); path([[27, -20], [24, -40], [42, -33]], wd * .5, col);
  }
  x.fillStyle = dirtPat; x.beginPath(); x.ellipse(w2p(0), w2p(14), 13 / SZ * N, 9 / SZ * N, 0, 0, 6.3); x.fill();
  x.fillStyle = dirtPat; x.fillRect(w2p(21), w2p(5), 16 / SZ * N, 12 / SZ * N); x.fillRect(w2p(26), w2p(24), 12 / SZ * N, 10 / SZ * N);
  for (let r = 0; r < 14; r++) { x.fillStyle = r % 2 ? 'rgba(70,52,34,.95)' : 'rgba(66,78,40,.95)'; x.fillRect(w2p(-39), w2p(37 + r), 22 / SZ * N, 1 / SZ * N); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const d = new THREE.Mesh(new THREE.PlaneGeometry(SZ, SZ), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  d.rotation.x = -Math.PI / 2; d.position.y = .03; d.receiveShadow = true; scene.add(d);
}

// ---------- shared materials ----------------------------------------------------------
const MAT = {
  plaster: [pbr('plaster', 1, '#d8ccb4'), pbr('plaster', 1, '#c4b296'), pbr('plaster', 1, '#e0d6c0'), pbr('plaster', 1, '#b8a68a')], stone: pbr('stone', 1, '#bdb6aa'), stoneD: pbr('stone', 1, '#8a857c'), stoneL: pbr('stone', 1, '#d4cec2'),
  thatch: [pbr('thatch', 1, '#c8b896'), pbr('thatch', 1, '#b8a888'), pbr('thatch', 1, '#a89878')], slate: pbr('slate', 1, '#9aa0a6'), wood: pbr('wood', 1, '#a08870'), woodD: pbr('wood', 1, '#6a5848'), bark: pbr('bark', 1, '#b0a090'), crimson: M('#8f272b', { side: THREE.DoubleSide }),
  ochre: M('#9a7032', { side: THREE.DoubleSide }), indigo: M('#2f3a6b', { side: THREE.DoubleSide }), straw: M('#8f7a4a'), iron: M('#3d4248', { metalness: .5, roughness: .6 }),
  window: new THREE.MeshStandardMaterial({ color: '#1a1410', emissive: '#ffa04a', emissiveIntensity: 1 }),
  glow: new THREE.MeshBasicMaterial({ color: '#ff7a2a' }),
};
const pick = a => a[(Math.random() * a.length) | 0];
function worldUV(g, w, h, d, tile = 2.5) { const uv = g.attributes.uv, sz = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * sz[f][0] / tile, uv.getY(i) * sz[f][1] / tile); } return g; }
function box(w, h, d, m, x = 0, y = 0, z = 0, cast = true) { const o = new THREE.Mesh(worldUV(new THREE.BoxGeometry(w, h, d), w, h, d), m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; return o; }
function hipRoof(w, d, h, m) { const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1); g.rotateY(Math.PI / 4); { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w + d) / 2.5, uv.getY(i) * h / 1.5); } const o = new THREE.Mesh(g, m); o.scale.set(w * 1.15, h, d * 1.15); o.castShadow = true; return o; }
function gableRoof(w, d, h, m) { const sh = new THREE.Shape([new THREE.Vector2(-d / 2 - .6, 0), new THREE.Vector2(d / 2 + .6, 0), new THREE.Vector2(0, h)]); const g = new THREE.ExtrudeGeometry(sh, { depth: w + 1, bevelEnabled: false }); { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.5, uv.getY(i) / 2.5); } g.translate(0, 0, -(w + 1) / 2); g.rotateY(Math.PI / 2); const o = new THREE.Mesh(g, m); o.castShadow = true; return o; }
const flames = [], lights = [], smokeSrc = [];
const flameTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,230,170,1)'); g.addColorStop(.3, 'rgba(255,140,50,.8)'); g.addColorStop(1, 'rgba(255,80,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
function torch(parent, x, y, z, light = false) {
  const p = box(.12, 1.6, .12, MAT.woodD, x, y - .8, z, false); parent.add(p);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  s.position.set(x, y + .1, z); s.scale.setScalar(1.2); parent.add(s); flames.push(s);
  if (light) { const l = new THREE.PointLight(0xff8a3a, 0, 26, 1.6); l.position.set(x, y + .4, z); parent.add(l); lights.push(l); }
}
function windows(g, w, d, h) { for (const sx of [-w / 4, w / 4]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.6, .7), MAT.window); m.position.set(sx, h * .55, d / 2 + .02); g.add(m); } }

function makeBuilding(b) {
  const g = new THREE.Group(); g.position.set(b.x, 0, b.z); const { w, d, h } = b;
  switch (b.type) {
    case 'house': case 'storage': {
      g.add(box(w + .4, .6, d + .4, MAT.stoneD, 0, .3, 0)); g.add(box(w, h, d, pick(MAT.plaster), 0, h / 2 + .3, 0));
      const r = b.type === 'storage' ? gableRoof(w, d, h * .6, pick(MAT.thatch)) : hipRoof(w, d, h * .75, pick(MAT.thatch)); r.position.y = h + .3 + (b.type === 'storage' ? 0 : h * .375); g.add(r);
      g.add(box(1, 1.8, .1, MAT.woodD, 0, 1.2, d / 2 + .02, false)); windows(g, w, d, h);
      for (const fz of [d / 2 + .04, -d / 2 - .04]) { g.add(box(w, .22, .1, MAT.woodD, 0, h + .2, fz, false)); g.add(box(w, .18, .1, MAT.woodD, 0, h * .5 + .3, fz, false));
        for (const sx of [-1, 1]) { const br = box(.16, Math.hypot(w * .3, h * .45), .1, MAT.woodD, sx * w * .32, h * .78 + .3, fz, false); br.rotation.z = sx * Math.atan2(w * .3, h * .45); g.add(br); } }
      for (const fx of [w / 2 + .04, -w / 2 - .04]) g.add(box(.1, .18, d, MAT.woodD, fx, h * .5 + .3, 0, false));
      for (const s of [-1, 1]) g.add(box(.3, h, .3, MAT.wood, s * w / 2, h / 2 + .3, d / 2, false));
      if (Math.random() < .6) smokeSrc.push([b.x + w * .25, h * 1.6, b.z]); break; }
    case 'hall': {
      g.add(box(w + .6, 1, d + .6, MAT.stone, 0, .5, 0)); g.add(box(w, h * .7, d, MAT.plaster[0], 0, h * .35 + 1, 0));
      const r = gableRoof(w, d, h * .55, MAT.slate); r.position.y = h * .7 + 1; g.add(r);
      for (let i = -2; i <= 2; i++) g.add(box(.45, h * .7, .45, MAT.woodD, i * w / 4.5, h * .35 + 1, d / 2 + .1));
      for (const s of [-1, 1]) { const bn = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 3), MAT.crimson); bn.position.set(s * 2.5, h * .45, d / 2 + .35); g.add(bn); }
      g.add(box(2, 2.8, .1, MAT.woodD, 0, 2.4, d / 2 + .05, false)); windows(g, w * .7, d, h * .9); torch(g, -4, 2.6, d / 2 + 1.4, true); torch(g, 4, 2.6, d / 2 + 1.4); break; }
    case 'keep': {
      g.add(box(w, h, d, MAT.stone, 0, h / 2, 0)); g.add(box(w * .45, h * 1.45, d * .45, MAT.stoneL, -w * .3, h * .72, -d * .2));
      for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { g.add(box(.9, 1, .9, MAT.stone, -w / 2 + .45 + i * (w - .9) / 6, h + .5, s * (d / 2 - .45))); }
      const bn = new THREE.Mesh(new THREE.PlaneGeometry(2, 5), MAT.crimson); bn.position.set(2, h * .6, d / 2 + .05); g.add(bn);
      g.add(box(2.4, 3.6, .2, MAT.woodD, 0, 1.8, d / 2 + .05, false)); torch(g, -2, 3, d / 2 + .8, true); torch(g, 2, 3, d / 2 + .8);
      const p = box(.12, 5, .12, MAT.woodD, -w * .3, h * 1.45 + 2.5, -d * .2); g.add(p); const f = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.3), MAT.crimson); f.position.set(-w * .3 + 1.15, h * 1.45 + 4.2, -d * .2); g.add(f); g.userData.flag = f; break; }
    case 'forge': {
      g.add(box(w, h * .55, d, MAT.stoneD, 0, h * .275, 0)); const r = hipRoof(w, d, h * .6, MAT.thatch[0]); r.position.y = h * .55 + h * .3; g.add(r);
      g.add(box(1.4, h * 1.6, 1.4, MAT.stone, w / 2 - 1, h * .8, -d / 2 + 1)); const o = box(2.4, 1.4, .1, MAT.glow, 0, 1, d / 2 + .02, false); g.add(o);
      g.add(box(.8, .7, .5, MAT.iron, 1.5, .55, d / 2 + 1.5)); // anvil
      const l = new THREE.PointLight(0xff6a20, 0, 30, 1.5); l.position.set(0, 2, d / 2 + 2); g.add(l); lights.push(l); l.userData.forge = true;
      smokeSrc.push([b.x + w / 2 - 1, h * 1.65, b.z - d / 2 + 1, 1]); break; }
    case 'barracks': {
      g.add(box(w, h * .65, d, MAT.stone, 0, h * .325, 0)); const r = gableRoof(w, d, h * .5, MAT.slate); r.position.y = h * .65; g.add(r);
      for (let i = -2; i <= 2; i++) { const bn = new THREE.Mesh(new THREE.PlaneGeometry(.8, 1.8), i % 2 ? MAT.crimson : MAT.ochre); bn.position.set(i * 2.6, h * .4, d / 2 + .03); g.add(bn); }
      torch(g, -w / 2 - .5, 2.6, d / 2 + .5, true); torch(g, w / 2 + .5, 2.6, d / 2 + .5); break; }
    case 'well': {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 1, 10, 1, true), MAT.stoneL); ring.position.y = .5; ring.castShadow = true; g.add(ring);
      for (const s of [-1, 1]) g.add(box(.2, 2.6, .2, MAT.wood, s * 1.3, 1.3, 0)); const r = gableRoof(3, 2.4, 1, MAT.thatch[0]); r.position.y = 2.5; g.add(r); break; }
    case 'market': {
      const cl = [MAT.crimson, MAT.ochre, MAT.indigo, MAT.ochre, MAT.crimson];
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + .3, sx = Math.cos(a) * 5, sz = Math.sin(a) * 3.5; const s = new THREE.Group(); s.position.set(sx, 0, sz); s.rotation.y = -a + Math.PI / 2;
        for (const [px, pz] of [[-1.3, -.8], [1.3, -.8], [-1.3, .8], [1.3, .8]]) s.add(box(.12, 2.4, .12, MAT.wood, px, 1.2, pz, false));
        const aw = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), cl[i]); aw.rotation.x = -Math.PI / 2 + .25; aw.position.y = 2.4; aw.castShadow = true; s.add(aw);
        s.add(box(2.4, .8, 1, MAT.wood, 0, .4, -.2)); s.add(box(.6, .5, .6, MAT.straw, rand(-1, 1), 1, -.2)); g.add(s); }
      torch(g, 0, 2.4, 0, false); break; }
    case 'yard': case 'range': {
      const posts = []; for (let i = 0; i <= 8; i++) { if (i === 4) continue; posts.push([-w / 2 + i * w / 8, -d / 2], [-w / 2 + i * w / 8, d / 2]); } for (let i = 1; i < 6; i++) { posts.push([-w / 2, -d / 2 + i * d / 6], [w / 2, -d / 2 + i * d / 6]); }
      for (const [px, pz] of posts) g.add(box(.15, 1.1, .15, MAT.wood, px, .55, pz, false));
      for (const s of [-1, 1]) for (const sx of [-1, 1]) { const r = box(w / 2 - 1.8, .08, .08, MAT.wood, sx * (w / 4 + .9), .9, s * d / 2, false); g.add(r); } // gate gap mid-rail
      if (b.type === 'yard') { for (let i = 0; i < 4; i++) { const dm = new THREE.Group(); dm.position.set(-5 + i * 3.3, 0, -3); dm.add(box(.12, 1.8, .12, MAT.wood, 0, .9, 0)); dm.add(box(.55, .9, .45, MAT.straw, 0, 1.45, 0)); dm.add(box(1.2, .12, .12, MAT.wood, 0, 1.6, 0)); g.add(dm); }
        g.add(box(3, 1.6, .3, MAT.wood, 4, .8, 4)); for (let i = 0; i < 5; i++) g.add(box(.05, 2, .05, MAT.iron, 2.8 + i * .5, 1, 4.25)); }
      else for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(.8, .8, .2, 16), MAT.straw); t.rotation.x = Math.PI / 2; t.position.set(-3 + i * 3, 1.4, -3.5); t.castShadow = true; g.add(t); g.add(box(.1, 1.4, .1, MAT.wood, -3 + i * 3, .7, -3.6)); }
      break; }
    case 'farm': {
      for (let i = 0; i < 5; i++) { const hs = new THREE.Mesh(new THREE.ConeGeometry(1, 1.6, 7), MAT.straw); hs.position.set(rand(-w / 2, w / 2), .8, d / 2 + rand(-1, 1)); hs.castShadow = true; g.add(hs); }
      for (let i = 0; i <= 10; i++) g.add(box(.12, .9, .12, MAT.wood, -w / 2 + i * w / 10, .45, -d / 2 - .5, false)); break; }
    case 'lookout': {
      for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(.3, h, .3, MAT.wood, px * w / 2.6, h / 2, pz * d / 2.6));
      g.add(box(w, .3, d, MAT.wood, 0, h * .78, 0)); g.add(box(w, .8, .1, MAT.woodD, 0, h * .78 + .5, d / 2)); g.add(box(w, .8, .1, MAT.woodD, 0, h * .78 + .5, -d / 2));
      const r = hipRoof(w, d, 2, MAT.thatch[0]); r.position.y = h + 1; g.add(r); torch(g, w / 2, h * .78 + 1.4, d / 2, false); break; }
    case 'gate': {
      for (const s of [-1, 1]) { g.add(box(4, h, 4, MAT.stone, s * 5, h / 2, 0)); const r = hipRoof(4.4, 4.4, 2.5, MAT.thatch[2]); r.position.set(s * 5, h + 1.25, 0); g.add(r); torch(g, s * 3, 4, -2.4, s < 0); }
      g.add(box(6, 1.6, 2.4, MAT.woodD, 0, h - 1.4, 0)); const bn = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3.4), MAT.crimson); bn.position.set(0, h - 3.6, -1.25); bn.rotation.y = Math.PI; g.add(bn); break; }
  }
  scene.add(g); return g;
}
sim.buildings.forEach(makeBuilding);

// palisade (instanced logs) with repaired stone segments
{
  const logs = [], N = Math.floor(2 * Math.PI * WALL_R / .75);
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, x = Math.sin(a) * WALL_R, z = Math.cos(a) * WALL_R; if (z > 0 && Math.abs(x) < 7.2) continue; logs.push([x, z, a]); }
  const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(.32, .38, 1, 7), MAT.bark, logs.length); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  logs.forEach(([x, z, a], i) => { const h = 5 + Math.random() * 1.2; q.setFromEuler(e.set(rand(-.04, .04), 0, rand(-.04, .04))); m4.compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(1, h, 1)); im.setMatrixAt(i, m4); });
  im.castShadow = im.receiveShadow = true; scene.add(im);
  for (const a of [.9, 2.4, 3.9, 5.2]) { const s = box(9, 4.5, 1.6, MAT.stoneD, Math.sin(a) * (WALL_R + .2), 2.25, Math.cos(a) * (WALL_R + .2)); s.rotation.y = a; scene.add(s); }
}
// forest + ruins + distant mountains (silhouettes in fog)
{
  const trunks = [], crowns = [];
  for (let i = 0; i < (isMobile ? 650 : 1000); i++) { const a = rand(0, 6.28), r = WALL_R + 10 + Math.pow(Math.random(), .7) * 230, x = Math.cos(a) * r, z = Math.sin(a) * r; if (z > 60 && Math.abs(x) < 10 && z < 140) continue; if (x < -10 && x > -60 && z > 60 && z < 85) continue; if (CAMPS.some(c => Math.hypot(c.x - x, c.z - z) < 17)) continue; crowns.push([x, heightAt(x, z), z, rand(.7, 1.5)]); }
  const cg = new THREE.ConeGeometry(2.2, 7, 7); cg.translate(0, 6.5, 0); const tg = new THREE.CylinderGeometry(.25, .35, 3, 5); tg.translate(0, 1.5, 0);
  const ci = new THREE.InstancedMesh(cg, M('#1e2a22'), crowns.length), ti = new THREE.InstancedMesh(tg, MAT.woodD, crowns.length), m4 = new THREE.Matrix4(), col = new THREE.Color();
  crowns.forEach(([x, y, z, s], i) => { m4.makeScale(s, s * rand(.9, 1.4), s).setPosition(x, y - .2, z); ci.setMatrixAt(i, m4); ti.setMatrixAt(i, m4); ci.setColorAt(i, col.setHSL(rand(.25, .36), rand(.15, .3), rand(.1, .17))); });
  ci.castShadow = true; ci.receiveShadow = true; scene.add(ci, ti);
  for (const [x, , z, s] of crowns) if (Math.hypot(x, z) < 200) addStatic({ x, z, r: .4 * s });
  rebuildCol();
  const mg = new THREE.ConeGeometry(1, 1, 6); const mi = new THREE.InstancedMesh(mg, M('#2a2f38'), 46);
  for (let i = 0; i < 46; i++) { const a = i / 46 * 6.28 + rand(-.05, .05), r = rand(330, 430), h = rand(60, 150); m4.makeScale(rand(60, 110), h, rand(60, 110)).setPosition(Math.cos(a) * r, h / 2 - 5, Math.sin(a) * r); mi.setMatrixAt(i, m4); }
  scene.add(mi);
  // ruins of the fallen world: broken stone columns & arches to the north-east
  for (let i = 0; i < 9; i++) { const x = rand(70, 115), z = rand(-110, -60), h = rand(3, 12); const c = box(2, h, 2, MAT.stoneD, x, heightAt(x, z) + h / 2 - .5, z); c.rotation.set(rand(-.15, .15), rand(0, 3), rand(-.15, .15)); scene.add(c); }
  const arch = new THREE.Mesh(new THREE.TorusGeometry(7, 1.2, 6, 12, Math.PI * .75), MAT.stoneD); arch.position.set(92, heightAt(92, -88) - 1, -88); arch.rotation.y = .6; arch.castShadow = true; scene.add(arch);
  // river to the north-east
  const rv = new THREE.Mesh(new THREE.PlaneGeometry(14, 420), new THREE.MeshStandardMaterial({ color: '#1d2a33', roughness: .15, metalness: .3 })); rv.rotation.set(-Math.PI / 2, 0, .7); rv.position.set(150, 3.2, -150); scene.add(rv);
}
// drifting ground mist
const mistTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 40; i++) { const g = x.createRadialGradient(rand(20, 108), rand(20, 108), 0, 64, 64, rand(20, 60)); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } return new THREE.CanvasTexture(c); })();
const mists = []; for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, depthWrite: false, opacity: .2, fog: false })); m.rotation.x = -Math.PI / 2; m.position.set(rand(-120, 120), .5 + i * .2, rand(-120, 120)); m.userData.v = rand(.6, 1.6); scene.add(m); mists.push(m); }
// smoke + embers (single Points objects)
const SMK = 14, smokeGeo = new THREE.BufferGeometry(), smokeP = new Float32Array(smokeSrc.length * SMK * 3), smokeAge = new Float32Array(smokeSrc.length * SMK);
for (let i = 0; i < smokeAge.length; i++) smokeAge[i] = Math.random();
smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokeP, 3));
const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(200,200,200,.5)'); g.addColorStop(1, 'rgba(200,200,200,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const smoke = new THREE.Points(smokeGeo, new THREE.PointsMaterial({ size: 5, map: smokeTex, transparent: true, depthWrite: false, color: 0x8a8a8a, opacity: .55 })); scene.add(smoke);
const forgeB = sim.byId.forge, EMB = 40, embGeo = new THREE.BufferGeometry(), embP = new Float32Array(EMB * 3), embV = new Float32Array(EMB * 4);
embGeo.setAttribute('position', new THREE.BufferAttribute(embP, 3));
const embers = new THREE.Points(embGeo, new THREE.PointsMaterial({ size: .25, color: 0xffa040, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); scene.add(embers);

// ---------- NPC characters (rigged glTF + skeletal animation) ------------------------
const charMats = { clothTex: tex('plaster_diff', 2), woodDark: MAT.woodD,
  shield: ['#8f272b', '#2f3a6b', '#9a7032', '#5a5a36'].map(c => makeShieldMat(tex('wood_diff', 1), c)) };
const NOBLE = /council|diplomat|envoy/i;
function baseFor(r) {
  if (r.soldier) { if (r.bow && r.f) return womBase; if (r.captain || (r.id % 5 === 2 && !/recruit/i.test(r.role))) return knightBase; return /recruit/i.test(r.role) && r.id % 3 !== 0 && !r.f ? vilBase : warBase; }
  if (r.f) return NOBLE.test(r.role) ? nobleWBase : womBase;
  return NOBLE.test(r.role) ? kingBase : vilBase;
}
const figs = ROSTER.map(r => { const c = new Char(baseFor(r), scene, r, charMats); const lbl = document.createElement('div'); lbl.className = 'lbl'; lbl.textContent = r.name.split(' ')[0]; document.getElementById('labels').appendChild(lbl); c.lbl = lbl; return c; });
const fx = new FX(scene);
const raid = new GoblinWorld({ sim, scene, base: gobBase, mats: charMats, labels: document.getElementById('labels'), toast: t => toast(t), heightAt, camera, fx, flameTex, flames, figs });
const player = new Player({ sim, figs, world: raid, fx, canvas, heightAt, toast: t => toast(t), onExit: i => { cam.tx = sim.x[i]; cam.tz = sim.z[i]; cam.dist = 30; } });
window.__player = player;
window.__raid = raid; if (new URLSearchParams(location.search).get('raid')) setTimeout(() => { raid.startRaid(); if (location.search.includes('raid=near')) raid.gobs.forEach((g, k) => { g.x = 2 + k * 1.5; g.z = 50 + (k % 2) * 2; }); }, 1500);
const selRing = new THREE.Mesh(new THREE.RingGeometry(.55, .7, 28), new THREE.MeshBasicMaterial({ color: 0xc9a45c, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false }));
selRing.rotation.x = -Math.PI / 2; selRing.visible = false; scene.add(selRing);

// ---------- camera control ------------------------------------------------------------
const cam = { tx: 0, tz: 4, dist: 85, yaw: 0, fYaw: 0, fDist: 9, follow: -1 };
{ const q = new URLSearchParams(location.search).get('cam'); if (q) { const [x, z, d, y] = q.split(',').map(Number); Object.assign(cam, { tx: x, tz: z, dist: d, yaw: y || 0 }); } }
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(0, 0, 0); let camInit = false;
function updateCamera(dt) {
  let p, l;
  if (player.active) { p = new THREE.Vector3(); l = new THREE.Vector3(); player.camera(p, l, fx.shake); camPos.lerp(p, 1 - Math.exp(-dt * 14)); camLook.lerp(l, 1 - Math.exp(-dt * 18)); camera.position.copy(camPos); camera.lookAt(camLook); return; }
  if (cam.follow >= 0) {
    const i = cam.follow, x = sim.x[i], z = sim.z[i], h = sim.heading[i] + cam.fYaw;
    p = new THREE.Vector3(x - Math.sin(h) * cam.fDist, 2.2 + cam.fDist * .45, z - Math.cos(h) * cam.fDist); l = new THREE.Vector3(x, 1.5, z);
    cam.tx = x; cam.tz = z;
  } else {
    const pitch = THREE.MathUtils.mapLinear(THREE.MathUtils.clamp(cam.dist, 15, 180), 15, 180, .45, 1.05);
    p = new THREE.Vector3(cam.tx + Math.sin(cam.yaw) * Math.cos(pitch) * cam.dist, Math.sin(pitch) * cam.dist, cam.tz + Math.cos(cam.yaw) * Math.cos(pitch) * cam.dist); l = new THREE.Vector3(cam.tx, 0, cam.tz);
  }
  p.y = Math.max(p.y, heightAt(p.x, p.z) + 1.5);
  const k = camInit ? 1 - Math.exp(-dt * (cam.follow >= 0 ? 4 : 10)) : 1; camInit = true;
  camPos.lerp(p, k); camLook.lerp(l, k); camera.position.copy(camPos); camera.lookAt(camLook);
}
const ptrs = new Map(); let gesture = null, tapStart = null;
canvas.addEventListener('pointerdown', e => { if (player.active) return; canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 1) tapStart = { x: e.clientX, y: e.clientY, t: performance.now() }; else tapStart = null; gesture = null; });
canvas.addEventListener('pointermove', e => {
  if (player.active) return; const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (ptrs.size === 1) {
    if (tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 8) return;
    if (cam.follow >= 0) { cam.fYaw -= dx * .008; }
    else { const s = cam.dist * .0022, c = Math.cos(cam.yaw), sn = Math.sin(cam.yaw); cam.tx -= (dx * c + dy * sn) * s; cam.tz -= (-dx * sn + dy * c) * s;
      const r = Math.hypot(cam.tx, cam.tz); if (r > 110) { cam.tx *= 110 / r; cam.tz *= 110 / r; } }
    tapStart = null;
  } else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()]; const d0 = Math.hypot(a.x - b.x, a.y - b.y), an0 = Math.atan2(b.y - a.y, b.x - a.x);
    p.x = e.clientX; p.y = e.clientY; const [a2, b2] = [...ptrs.values()]; const d1 = Math.hypot(a2.x - b2.x, a2.y - b2.y), an1 = Math.atan2(b2.y - a2.y, b2.x - a2.x);
    if (cam.follow >= 0) cam.fDist = THREE.MathUtils.clamp(cam.fDist * d0 / d1, 3, 18); else { cam.dist = THREE.MathUtils.clamp(cam.dist * d0 / d1, 14, 190); cam.yaw -= (an1 - an0); }
  }
  p.x = e.clientX; p.y = e.clientY;
});
const endPtr = e => { if (player.active) { ptrs.clear(); return; } if (tapStart && ptrs.size === 1 && performance.now() - tapStart.t < 450) onTap(e.clientX, e.clientY); ptrs.delete(e.pointerId); tapStart = null; };
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); tapStart = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); if (player.active) return; if (cam.follow >= 0) cam.fDist = THREE.MathUtils.clamp(cam.fDist * (1 + e.deltaY * .001), 3, 18); else cam.dist = THREE.MathUtils.clamp(cam.dist * (1 + e.deltaY * .001), 14, 190); }, { passive: false });
addEventListener('keydown', e => { if (e.key === 'q') cam.yaw += .15; if (e.key === 'e') cam.yaw -= .15; });
document.addEventListener('gesturestart', e => e.preventDefault());

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function groundAt(sx, sy) { ndc.set(sx / innerWidth * 2 - 1, -sy / innerHeight * 2 + 1); ray.setFromCamera(ndc, camera); const v = new THREE.Vector3(); return ray.ray.intersectPlane(ground, v) ? v : null; }
const _v = new THREE.Vector3();
function npcAtScreen(sx, sy) { let best = -1, bd = 34; for (let i = 0; i < sim.n; i++) { if (!figs[i].g.visible) continue; _v.set(sim.x[i], 1.1, sim.z[i]).project(camera); if (_v.z > 1) continue; const d = Math.hypot((_v.x + 1) / 2 * innerWidth - sx, (1 - _v.y) / 2 * innerHeight - sy); if (d < bd) { bd = d; best = i; } } return best; }

// ---------- UI ------------------------------------------------------------------------
const $ = id => document.getElementById(id), sheet = $('sheet');
let mode = null, selected = -1, tab = null, ghost = null, ghostKind = null, ghostPos = null, route = [], routeObjs = [], patrolPick = new Set([0, 2, 11]);
function toast(t) { const d = document.createElement('div'); d.textContent = t; $('toast').appendChild(d); setTimeout(() => d.remove(), 4600); while ($('toast').children.length > 3) $('toast').firstChild.remove(); }
function openSheet(html) { sheet.innerHTML = html; sheet.classList.remove('hidden'); }
function closeSheet() { sheet.classList.add('hidden'); tab = null; document.querySelectorAll('#nav button').forEach(b => b.classList.remove('on')); }
function setTab(t) { if (tab === t) return closeSheet(); tab = t; document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t)); render[t]?.(); }
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => { if (b.dataset.tab === 'time') return cycleSpeed(); exitMode(); selectNpc(-1, true); setTab(b.dataset.tab); });
const speeds = [1, 4, 12]; let speedIx = 0; const GM_PER_SEC = 2; // 1x: 1 real s = 2 game min (a day ≈ 12 min)
function cycleSpeed() { speedIx = (speedIx + 1) % speeds.length; $('speedLbl').textContent = `Time ${speeds[speedIx]}×`; toast(`Time speed ${speeds[speedIx]}×`); }
const render = {
  build() { openSheet(`<h2>Build</h2><div class="sub">Pick a structure, then tap the ground to place it. Builders (Bayo, Alden) will construct it.</div><div class="list">${Object.entries(BUILD_TYPES).map(([k, t]) => `<button data-k="${k}">${t.name}<small>${t.wood} wood · ${t.stone} stone · ${t.hours} h</small></button>`).join('')}</div>`);
    sheet.querySelectorAll('[data-k]').forEach(b => b.onclick = () => startBuild(b.dataset.k)); },
  people() { openSheet(`<h2>People</h2><div class="sub">20 residents. Tap one to inspect.</div><div class="list">${ROSTER.map((r, i) => `<button data-i="${i}">${r.name}<small>${r.role} · ${A_NAME[sim.action[i]]}</small></button>`).join('')}</div>`);
    sheet.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const i = +b.dataset.i; closeSheet(); selectNpc(i); cam.tx = sim.x[i]; cam.tz = sim.z[i]; cam.dist = Math.min(cam.dist, 40); }); },
  army() { const sold = ROSTER.filter(r => r.soldier); const active = sim.order.some(o => o?.type === 'patrol');
    openSheet(`<h2>Army</h2><div class="sub">Choose who patrols, then draw a route (2–8 waypoints) or use the default Gate → Forge → East Lookout.</div><div class="list">${sold.map(r => `<button data-s="${r.id}" class="${patrolPick.has(r.id) ? 'on' : ''}">${r.name}<small>${r.role} · skill ${sim.skill[r.id].toFixed(1)}</small></button>`).join('')}</div>
    <div class="row"><button class="btn crim" id="raidB">⚔ Goblin raid (test)</button></div><div class="row"><button class="btn gold" id="draw">Draw route</button><button class="btn" id="def">Default route</button></div>${active ? '<div class="row"><button class="btn crim" id="stopP">Recall patrols</button></div>' : ''}`);
    sheet.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const i = +b.dataset.s; patrolPick.has(i) ? patrolPick.delete(i) : patrolPick.add(i); b.classList.toggle('on'); });
    $('raidB').onclick = () => { raid.startRaid(); closeSheet(); cam.tx = 20; cam.tz = 50; cam.dist = Math.min(cam.dist, 60); };
    $('draw').onclick = () => startPatrolEdit(); $('def').onclick = () => { route = [[0, 54], [-24, -1], [-28, 1], [0, 2], [40, 34]]; confirmPatrol(); };
    if ($('stopP')) $('stopP').onclick = () => { clearPatrol(sim); clearRoute(); toast('Patrols recalled. Soldiers return to their own choices.'); closeSheet(); }; },
};
function npcCard() {
  const i = selected; if (i < 0) return; const r = ROSTER[i], a = sim.action[i];
  const bar = (n, v, bad) => `<div class="bar"><span>${n}</span><div><i class="${bad && v > .65 ? 'bad' : ''}" style="width:${Math.round(v * 100)}%"></i></div></div>`;
  const doing = a === A.WORK && sim.phase[i] === 1 ? r.workLabel : `${A_NAME[a]}${sim.phase[i] === 0 ? ' → heading to' : ' at'} <em>${sim.target[i] || ''}</em>`;
  const inside = !figs[i].g.visible ? ` <span style="color:#b5a98f">(inside)</span>` : '';
  openSheet(`<h2>${r.name}</h2><div class="sub">${r.role} · age ${r.age}${sim.order[i] ? ` · <span style="color:#c9a45c">order: ${sim.order[i].type}</span>` : ''}</div>
  <div class="task">${doing}${inside}<br><span style="color:#a99e88;font-size:12px">Why: ${sim.reason[i]}</span></div>
  ${bar('Hunger', sim.hunger[i], 1)}${bar('Fatigue', sim.fatigue[i], 1)}${bar('Lonely', sim.social[i], 1)}${bar('Skill', Math.min(1, sim.skill[i] / 5))}<div class="prof">${WEAPON_IDS.map(w => `<span>${w === sim.weapon[i] ? '<b>' : ''}${WEAPONS[w].name}${w === sim.weapon[i] ? '</b>' : ''} ${sim.prof[i][w] | 0}<i style="width:${(sim.prof[i][w] * 4) | 0}px"></i></span>`).join('')}</div>
  <div class="row"><button class="btn gold" id="fol">${cam.follow === i ? 'Stop follow' : 'Follow camera'}</button><button class="btn crim" id="playAs">▶ Play as</button><button class="btn" id="trn">Train</button><button class="btn" id="cls">✕</button></div>`);
  $('fol').onclick = () => (cam.follow === i ? stopFollow() : startFollow(i));
  $('trn').onclick = () => { orderTrain(sim, i); toast(`${r.name.split(' ')[0]} heads to the ${r.name.startsWith('Eveline') ? 'archery range' : 'training yard'}.`); npcCard(); };
  $('cls').onclick = () => selectNpc(-1);
  $('playAs').onclick = () => { stopFollow(); closeSheet(); selected = -1; selRing.visible = false; player.enter(i); };
}
function selectNpc(i, silent) { selected = i; selRing.visible = i >= 0; if (i >= 0) { tab = 'npc'; document.querySelectorAll('#nav button').forEach(b => b.classList.remove('on')); npcCard(); } else if (!silent) closeSheet(); }
function startFollow(i) { cam.follow = i; cam.fYaw = 0; $('followPill').classList.remove('hidden'); $('followName').textContent = 'Following ' + ROSTER[i].name.split(' ')[0]; npcCard(); }
function stopFollow() { cam.follow = -1; cam.dist = Math.max(cam.dist, 35); $('followPill').classList.add('hidden'); if (selected >= 0) npcCard(); }
$('stopFollow').onclick = stopFollow;

function setModeBar(text, btns, bad) { $('modeBar').classList.remove('hidden'); $('modeText').textContent = text; $('modeText').classList.toggle('bad', !!bad); const c = $('modeBtns'); c.innerHTML = ''; for (const [l, f, cls] of btns) { const b = document.createElement('button'); b.textContent = l; if (cls) b.className = cls; b.onclick = f; c.appendChild(b); } }
function exitMode() { mode = null; $('modeBar').classList.add('hidden'); if (ghost) { scene.remove(ghost); ghost = null; } if (!sim.order.some(o => o?.type === 'patrol')) clearRoute(); }
const ghostOK = new THREE.MeshBasicMaterial({ color: 0x6fd27a, transparent: true, opacity: .45, depthWrite: false }), ghostBad = new THREE.MeshBasicMaterial({ color: 0xe0504a, transparent: true, opacity: .45, depthWrite: false });
function startBuild(k) {
  closeSheet(); stopFollow(); mode = 'build'; ghostKind = k; const t = BUILD_TYPES[k];
  ghost = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), ghostOK); body.position.y = t.h / 2; ghost.add(body); ghost.userData.body = body; scene.add(ghost);
  const c = groundAt(innerWidth / 2, innerHeight / 2) || new THREE.Vector3(); moveGhost(c.x, c.z);
}
function moveGhost(x, z) {
  ghostPos = [Math.round(x), Math.round(z)]; ghost.position.set(ghostPos[0], 0, ghostPos[1]);
  const why = canPlace(sim, ghostKind, ...ghostPos); ghost.userData.body.material = why ? ghostBad : ghostOK;
  setModeBar(why ? `✕ ${why}` : `${BUILD_TYPES[ghostKind].name}: tap ground to move`, [['Cancel', exitMode], ['Confirm', () => {
    const w = canPlace(sim, ghostKind, ...ghostPos); if (w) return toast(w); const st = placeSite(sim, ghostKind, ...ghostPos); makeSite(st); exitMode(); }, 'ok']], !!why);
}
function startPatrolEdit() { closeSheet(); stopFollow(); clearRoute(); clearPatrol(sim); mode = 'patrol'; route = []; cam.dist = Math.max(cam.dist, 90); patrolBar(); }
function patrolBar() { setModeBar(`Tap the map to add waypoints (${route.length}/8)`, [['Cancel', () => { route = []; exitMode(); }], ['Undo', () => { route.pop(); drawRoute(); patrolBar(); }], ['Confirm', () => (route.length < 2 ? toast('Add at least 2 waypoints') : confirmPatrol()), 'ok']]); }
const routeMat = new THREE.LineDashedMaterial({ color: 0xc9a45c, dashSize: 1.5, gapSize: 1, transparent: true, opacity: .9 });
function clearRoute() { routeObjs.forEach(o => scene.remove(o)); routeObjs = []; }
function drawRoute() { clearRoute(); if (!route.length) return; route.forEach(([x, z], k) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, 3, 8), new THREE.MeshBasicMaterial({ color: 0xc9a45c })); m.position.set(x, 1.5, z); scene.add(m); routeObjs.push(m); });
  const pts = [...route, route[0]].map(([x, z]) => new THREE.Vector3(x, .4, z)); const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), routeMat); l.computeLineDistances(); scene.add(l); routeObjs.push(l); }
function confirmPatrol() { const ids = [...patrolPick]; if (!ids.length) return toast('Pick at least one soldier in Army'); orderPatrol(sim, ids, route.map(p => [...p])); drawRoute(); mode = null; $('modeBar').classList.add('hidden'); closeSheet();
  toast(`${ids.map(i => ROSTER[i].name.split(' ')[0]).join(', ')} set out on patrol.`); }

function onTap(sx, sy) {
  if (mode === 'build') { const g = groundAt(sx, sy); if (g) moveGhost(g.x, g.z); return; }
  if (mode === 'patrol') { const g = groundAt(sx, sy); if (g && route.length < 8 && Math.hypot(g.x, g.z) < WALL_R - 3) { route.push([g.x, g.z]); drawRoute(); patrolBar(); } return; }
  const i = npcAtScreen(sx, sy); if (i >= 0) return selectNpc(i);
  const g = groundAt(sx, sy); if (g) { const b = [...sim.buildings, ...sim.sites].find(b => Math.abs(b.x - g.x) < b.w / 2 + 1 && Math.abs(b.z - g.z) < b.d / 2 + 1);
    if (b) { const who = ROSTER.filter((r, k) => sim.target[k] === b.name && figsNear(k, b)).map(r => r.name.split(' ')[0]); toast(`${b.name}${b.progress != null ? ` · ${Math.round(b.progress * 100)}% built` : ''}${who.length ? ' · ' + who.join(', ') : ''}`); } }
  if (selected >= 0 && cam.follow < 0) selectNpc(-1);
}
const figsNear = (k, b) => Math.hypot(sim.x[k] - b.x, sim.z[k] - b.z) < Math.max(b.w, b.d) + 4;

// construction sites
const siteObjs = new Map();
function makeSite(st) {
  const g = new THREE.Group(); g.position.set(st.x, 0, st.z); const { w, d, h } = st;
  g.add(box(w + .4, .4, d + .4, MAT.stoneD, 0, .2, 0));
  for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(.18, h + 1, .18, MAT.wood, px * w / 2, (h + 1) / 2, pz * d / 2));
  const rise = box(w * .96, h, d * .96, MAT.plaster[1], 0, 0, 0); rise.scale.y = .01; g.add(rise); g.userData.rise = rise; g.userData.h = h;
  const lbl = document.createElement('div'); lbl.className = 'lbl site'; $('labels').appendChild(lbl); g.userData.lbl = lbl;
  scene.add(g); siteObjs.set(st.id, { g, st });
}
sim.onBuilt = (b, st) => { const o = siteObjs.get(st.id); if (o) { scene.remove(o.g); o.g.userData.lbl.remove(); siteObjs.delete(st.id); } makeBuilding(b); };

// ---------- loop ----------------------------------------------------------------------
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const clock = new THREE.Clock(), tmpC = new THREE.Color(); let uiT = 0, last = '';
const INDOOR = new Set(['house', 'hall', 'keep', 'storage', 'barracks']);
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime, gm = GM_PER_SEC * speeds[speedIx];
  step(sim, dt, gm); player.update(dt); raid.update(dt, clock.elapsedTime, player.active ? player.f : null);
  // day / night
  const h = hourOf(sim.time);
  lerpKey(h, 1, true, skyMat.uniforms.top.value); lerpKey(h, 2, true, skyMat.uniforms.hor.value); scene.fog.color.copy(skyMat.uniforms.hor.value);
  lerpKey(h, 3, true, sun.color); sun.intensity = lerpKey(h, 4); hemi.intensity = lerpKey(h, 5); renderer.toneMappingExposure = lerpKey(h, 6); scene.environmentIntensity = THREE.MathUtils.clamp(hemi.intensity * .9, .08, .7);
  const glow = lerpKey(h, 7); MAT.window.emissiveIntensity = glow; stars.material.opacity = THREE.MathUtils.clamp(glow - .6, 0, 1);
  const day = h > 5.5 && h < 19.8, ang = day ? (h - 6) / 13.8 * Math.PI : Math.PI * .35;
  sun.position.set(cam.tx + Math.cos(ang) * 120 * (day ? 1 : -.6), Math.sin(ang) * 110 + 25, cam.tz - 60); sun.target.position.set(cam.tx, 0, cam.tz);
  scene.fog.near = 30; scene.fog.far = THREE.MathUtils.lerp(260, 420, THREE.MathUtils.clamp(1.6 - glow, 0, 1));
  for (const l of lights) l.intensity = (l.userData.forge ? 18 : 10 * glow) * (0.85 + Math.sin(t * 13 + l.id) * .08 + Math.sin(t * 7.3 + l.id * 2) * .07);
  for (const f of flames) f.scale.setScalar((.9 + Math.sin(t * 15 + f.id) * .12) * (0.6 + glow * .5));
  for (const m of mists) { m.position.x += m.userData.v * dt; if (m.position.x > 110) m.position.x = -110; m.material.opacity = .12 + glow * .12; m.material.color.copy(scene.fog.color).multiplyScalar(1.15); }
  // smoke & embers
  for (let s = 0; s < smokeSrc.length; s++) { const src = smokeSrc[s]; for (let k = 0; k < SMK; k++) { const i = s * SMK + k; smokeAge[i] += dt * (src[3] ? .22 : .14); if (smokeAge[i] > 1) smokeAge[i] -= 1; const a = smokeAge[i];
    smokeP[i * 3] = src[0] + a * 6 + Math.sin(a * 6 + k) * .6; smokeP[i * 3 + 1] = src[1] + a * 12; smokeP[i * 3 + 2] = src[2] + Math.cos(a * 5 + k) * .6; } }
  smokeGeo.attributes.position.needsUpdate = true; smoke.material.color.setScalar(THREE.MathUtils.lerp(.55, .14, THREE.MathUtils.clamp(glow / 1.6, 0, 1)));
  for (let i = 0; i < EMB; i++) { if (embV[i * 4 + 3] <= 0) { embP[i * 3] = forgeB.x + rand(-1, 1); embP[i * 3 + 1] = 1.5; embP[i * 3 + 2] = forgeB.z + forgeB.d / 2 + 1.5; embV[i * 4] = rand(-.6, .6); embV[i * 4 + 1] = rand(1.5, 3); embV[i * 4 + 2] = rand(-.6, .6); embV[i * 4 + 3] = rand(.8, 2); }
    embP[i * 3] += embV[i * 4] * dt; embP[i * 3 + 1] += embV[i * 4 + 1] * dt; embP[i * 3 + 2] += embV[i * 4 + 2] * dt; embV[i * 4 + 3] -= dt; }
  embGeo.attributes.position.needsUpdate = true;
  // NPC visuals
  const showNames = !player.active && cam.follow < 0 && cam.dist < 55; renderer.shadowMap.needsUpdate = true;
  updatePairs(sim, dt, fx, camera.position, A.TRAIN);
  for (let i = 0; i < sim.n; i++) {
    const f = figs[i], x = sim.x[i], z = sim.z[i], a = sim.action[i], ph = sim.phase[i];
    const b = sim.byId[ROSTER[i][a === A.REST ? 'home' : 'work']];
    const indoors = i !== sim.ctrl && ph === 1 && ((a === A.SHELTER) || (a === A.REST && b && INDOOR.has(b.type)) || (a === A.WORK && b && INDOOR.has(b.type) && !['forge'].includes(b.type) && i % 2 === 0));
    f.setVisible(!indoors);
    const sp = Math.hypot(sim.vx[i], sim.vz[i]);
    let tr = sim.heading[i] - (f.hd ?? sim.heading[i]); tr = Math.atan2(Math.sin(tr), Math.cos(tr)); f.hd = (f.hd ?? sim.heading[i]) + tr * Math.min(1, dt * 8);
    let mode = 'idle', u = 0, att = true, hd = f.hd, ov = null; const fs = i === sim.ctrl ? player.f : a === A.FIGHT ? raid.npc[i] : null;
    f.yOff = heightAt(x, z);
    if (fs) { ov = poseOf(fs) || {}; hd = fs.hd; f.hd = hd; const wsp = i === sim.ctrl ? player.speed : fs.walk || 0; mode = wsp > .2 ? 'walk' : 'idle'; sim.vx[i] = 0; f._sp = wsp; }
    else if (ph === 0 && sp > .2) mode = 'walk';
    else if (ph === 1 && a === A.TRAIN) {
      const k = sim.slot[i], sl = k >= 0 ? sim.slots[k] : null, tp = f.real ? trainPose(sim, i, dt, sl) : null;
      if (tp) { ov = tp.ov; if (tp.hd != null) hd = tp.hd; mode = 'idle'; }
      else if (ROSTER[i].name.startsWith('Eveline') || ROSTER[i].name.startsWith('Roran')) { mode = 'bow'; }
      else if (sl && sl.kind === 'inst') { mode = 'inst'; u = (t * .15 + i * .3) % 1; hd = sl.h; }
      else if (sl && (sl.kind === 'pairA' || sl.kind === 'pairB')) {
        const pk = sl.kind === 'pairA' ? k + 1 : k - 1, partner = sim.slots[pk].occ, ready = partner >= 0 && sim.phase[partner] === 1 && sim.action[partner] === A.TRAIN;
        const cyc = t / 2.3 + k * .37; u = cyc % 1; hd = sl.h; mode = ready ? 'spar' : 'drill';
        att = ready ? ((Math.floor(cyc) % 2 === 0) === (sl.kind === 'pairA')) : true;
      } else { mode = 'drill'; u = (t / 1.9) % 1; hd = sl ? sl.h : hd; }
      f.hd = hd;
    } else if (ph === 1 && (a === A.WORK || a === A.BUILD) && f.civ) {
      const wk = a === A.BUILD ? 'proc' : f.civ.work; if (wk === 'proc') { mode = 'work'; u = (t * (.7 + (i % 5) * .08) + i * .21) % 1; } else if (wk !== 'play') { ov = { clip: wk, ow: 0 }; }
    } else if (ph === 1 && (a === A.WORK || a === A.BUILD) && (ROSTER[i].work === 'forge' || ROSTER[i].builder || ROSTER[i].work === 'farms')) { mode = 'work'; u = (t * .9 + i * .21) % 1; }
    if (f.g.visible) { f.update(dt, x, z, hd, mode, u, att, fs ? f._sp : sp, ov); if (!f.real) { f.g.rotation.z = fs?.down ? Math.PI / 2 : 0; if (fs?.down) f.g.position.y = f.yOff + .15; } }
    const lblOn = (showNames || i === selected) && f.g.visible;
    if (lblOn) { _v.set(x, 2.35, z).project(camera); if (_v.z < 1) { f.lbl.style.display = 'block'; f.lbl.style.left = ((_v.x + 1) / 2 * innerWidth) + 'px'; f.lbl.style.top = ((1 - _v.y) / 2 * innerHeight) + 'px'; f.lbl.classList.toggle('sel', i === selected); f.lbl.textContent = i === selected ? ROSTER[i].name : ROSTER[i].name.split(' ')[0]; } else f.lbl.style.display = 'none'; }
    else f.lbl.style.display = 'none';
  }
  if (selected >= 0) { selRing.position.set(sim.x[selected], .08, sim.z[selected]); selRing.visible = figs[selected].g.visible; }
  for (const { g, st } of siteObjs.values()) { const r = g.userData.rise; r.scale.y = Math.max(.01, st.progress); r.position.y = g.userData.h * st.progress / 2 + .4;
    _v.set(st.x, st.h + 2, st.z).project(camera); g.userData.lbl.style.left = ((_v.x + 1) / 2 * innerWidth) + 'px'; g.userData.lbl.style.top = ((1 - _v.y) / 2 * innerHeight) + 'px'; g.userData.lbl.textContent = `${BUILD_TYPES[st.kind].name} · ${Math.round(st.progress * 100)}%`; g.userData.lbl.style.display = _v.z < 1 ? 'block' : 'none'; }
  const kf = sim.byId.keep && scene.children; // flag wave handled cheaply via flames time
  updateCamera(dt);
  renderer.render(scene, camera); raid.labelsPos(camera, _v, innerWidth, innerHeight);
  // UI refresh (4 Hz)
  uiT += dt; if (uiT > .25) { uiT = 0; const d = Math.floor(sim.time / 1440) + 1, hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    $('clock').textContent = `Day ${d} · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; $('wood').textContent = sim.res.wood | 0; $('stone').textContent = sim.res.stone | 0; $('food').textContent = sim.res.food | 0;
    while (sim.events.length) toast(sim.events.shift());
    if (tab === 'npc' && selected >= 0) { const sig = sim.action[selected] + ':' + sim.phase[selected] + ':' + (sim.hunger[selected] * 20 | 0) + (sim.fatigue[selected] * 20 | 0) + (sim.social[selected] * 20 | 0) + (sim.skill[selected] * 10 | 0) + figs[selected].g.visible; if (sig !== last) { last = sig; npcCard(); } }
    if (cam.follow >= 0) $('followName').textContent = `Following ${ROSTER[cam.follow].name.split(' ')[0]}${figs[cam.follow].g.visible ? '' : ' · inside ' + (sim.target[cam.follow] || '')}`; }
}
frame();
setTimeout(() => { $('loading').style.opacity = 0; setTimeout(() => $('loading').remove(), 900); toast('Tap a resident to inspect them. Drag to pan, pinch to zoom & rotate.'); }, 300);
