// Rigged glTF characters (skeletal animation) + procedural combat layer.
// Base locomotion = mocap clips from the GLB (Idle/Walk/Run). Sword swings, shield blocks,
// archery and hammering are layered on top by aiming the arm bones in world space, so the
// same code works for any Mixamo-style rig.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SU from 'three/addons/utils/SkeletonUtils.js';
import { WEAPONS, weaponMesh, plankShield, defaultWeapon, toolMesh } from './weapons.js';

// Attach shared retargeted CC0 clips (Quaternius UAL, baked by ../retarget/retarget.html) to a Grab3D rig.
// Hips.position in the bake is a delta in hip-heights; rescale it to this rig's hip rest height.
export function addClips(base, json) {
  if (base.rig !== 'meshy') return;
  const hips = base.scene.getObjectByName('Hips'), h0 = hips.position.clone();
  const clips = json.map(j => { const c = THREE.AnimationClip.parse(j); for (const t of c.tracks) if (t.name === 'Hips.position') { const v = t.values; for (let k = 0; k < v.length; k += 3) { v[k] = h0.x + v[k] * h0.y; v[k + 1] = h0.y + v[k + 1] * h0.y; v[k + 2] = h0.z + v[k + 2] * h0.y; } } return c; });
  const sl = clips.find(c => c.name === 'Slash'); if (sl) { const c2 = sl.clone(); c2.name = 'Slash2'; clips.push(c2); }
  const th = clips.find(c => c.name === 'Thrust'); if (th) { const c2 = th.clone(); c2.name = 'Thrust2'; clips.push(c2); }
  base.animations = base.animations.filter(a => !clips.some(c => c.name === a.name)).concat(clips);
}
export async function loadBase(url) { return prep(await new GLTFLoader().loadAsync(url)); }
// Two rig families: Mixamo ('mixamorig*' bones, faces -Z, clips Idle/Walk/Run) and the Grab3D/Meshy
// 24-bone rig (no prefix, faces +Z, clips walk/run only). For the latter we build an Idle from the
// walk frame where the feet pass each other, and normalise height so data 'scale' stays 'vs human'.
function prep(g) {
  const mix = !!g.scene.getObjectByName('mixamorigHips'); g.rig = mix ? 'mixamo' : 'meshy';
  if (mix) return g;
  g.scene.updateMatrixWorld(true); g.h = new THREE.Box3().setFromObject(g.scene).getSize(new THREE.Vector3()).y;
  const walk = g.animations.find(a => /walk/i.test(a.name)), run = g.animations.find(a => /run/i.test(a.name));
  walk.name = 'Walk'; if (run) run.name = 'Run';
  const m = new THREE.AnimationMixer(g.scene), act = m.clipAction(walk).play(), lf = g.scene.getObjectByName('LeftFoot'), rf = g.scene.getObjectByName('RightFoot');
  let best = 0, bd = 1e9; const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < 40; i++) { const t = walk.duration * i / 40; act.time = t; m.update(0); g.scene.updateMatrixWorld(true); lf.getWorldPosition(a); rf.getWorldPosition(b); const d = Math.abs(a.z - b.z); if (d < bd) { bd = d; best = t; } }
  act.stop(); m.uncacheRoot(g.scene); g.idleT = best;
  const idle = THREE.AnimationUtils.subclip(walk, 'Idle', Math.round(best * 30), Math.round(best * 30) + 1, 30); g.animations.push(idle);
  return g;
}

const UP = new THREE.Vector3(0, 1, 0), _f = new THREE.Vector3(), _x = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion();
function aim(bone, child, dir, w) {
  if (w <= 0.001) return;
  bone.getWorldPosition(_a); child.getWorldPosition(_b); _b.sub(_a).normalize();
  _q.setFromUnitVectors(_b, dir); _qi.identity().slerp(_q, w);
  bone.getWorldQuaternion(_wq); _wq.premultiply(_qi);
  bone.parent.getWorldQuaternion(_pq); bone.quaternion.copy(_pq.invert().multiply(_wq));
  bone.updateMatrixWorld(true);
}
function twistBone(bone, ang) { _q.setFromAxisAngle(UP, ang); bone.getWorldQuaternion(_wq); _wq.premultiply(_q); bone.parent.getWorldQuaternion(_pq); bone.quaternion.copy(_pq.invert().multiply(_wq)); bone.updateMatrixWorld(true); }
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ss = t => t * t * (3 - 2 * t);
// arm poses in character space [right, up, forward]; each = [elbowDir, handDir]
const P = {
  guardR: [[0.35, -0.75, 0.45], [0.05, 0.35, 1]], windR: [[0.7, 0.45, -0.25], [0.15, 0.95, -0.35]], strikeR: [[0.05, -0.3, 1], [-0.6, -0.55, 0.75]],
  guardL: [[-0.5, -0.7, 0.45], [0.75, 0.1, 0.65]], blockL: [[-0.45, -0.15, 0.85], [0.55, 0.55, 0.65]],
  bowL: [[-0.05, 0.12, 1], [0, 0.12, 1]], bowR: [[0.65, 0.15, -0.55], [-0.75, 0.05, 0.55]],
  hamUpR: [[0.5, 0.25, 0.45], [0.05, 1, 0.3]], hamDnR: [[0.3, -0.55, 0.6], [0, -0.6, 0.85]],
  pointR: [[0.25, 0.05, 1], [0.1, 0.2, 1]],
  restR: [[0.12, -1, 0.02], [0.05, -1, 0.2]], restL: [[-0.12, -1, 0.02], [-0.05, -1, 0.2]],
};

const swordGeo = (() => { const g = new THREE.BoxGeometry(0.045, 0.85, 0.012); g.translate(0, 0.55, 0); return g; })();
const hiltGeo = (() => { const g = new THREE.BoxGeometry(0.2, 0.035, 0.035); g.translate(0, 0.12, 0); return g; })();
const steel = new THREE.MeshStandardMaterial({ color: '#6f757c', metalness: 0.85, roughness: 0.42 });
const darkIron = new THREE.MeshStandardMaterial({ color: '#3a3d42', metalness: 0.8, roughness: 0.5 });
const helmGeo = (() => { const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(Math.max(0.005, 0.15 * Math.sin((1 - t) * Math.PI / 2) ** 0.8), 0.2 * t)); } const g = new THREE.LatheGeometry(pts, 14); return g; })();
const nasalGeo = new THREE.BoxGeometry(0.025, 0.12, 0.02);
const hoodGeo = new THREE.SphereGeometry(0.155, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
const skirtGeo = new THREE.CylinderGeometry(0.2, 0.34, 0.55, 14, 1, true);

export function makeShieldMat(woodTex, color) {
  return new THREE.MeshStandardMaterial({ map: woodTex, color, roughness: 0.85 });
}

// ---- soldier variety: deterministic per roster id ----
const TINTS = ['#ffffff', '#c9d2e0', '#e2cfb0', '#b9c9b4', '#d9b8b0', '#c8c0d8', '#a8b4bf', '#e6dccb'];
const CAPES = ['#6e1d1d', '#1f3550', '#3c4a2a', '#5a4632', '#2d2d33', '#7a5a1c'];
export function soldierStyle(r) {
  const h = (r.id * 2654435761) >>> 0, pickh = (a, sh) => a[(h >>> sh) % a.length];
  const levy = /recruit/i.test(r.role || '');
  return { helm: r.captain ? 'none' : r.f && !r.bow ? 'great' : levy ? pickh(['kettle', 'nasal', 'none', 'kettle', 'great'], 3) : pickh(['great', 'nasal', 'great', 'kettle', 'none'], 3),
    cape: r.captain || (!levy && (h >>> 7) % 3 === 0), capeCol: r.accent || pickh(CAPES, 9), tint: r.captain ? '#ffffff' : pickh(TINTS, 11),
    build: .93 + ((h >>> 13) % 17) / 100, height: .95 + ((h >>> 17) % 11) / 100 };
}
// ---- civilian identity: occupation → tint, accessories, held tool, work motion ----
export function civStyle(r) {
  const role = (r.role || '').toLowerCase(), o = { tint: '#ffffff', tool: null, hat: null, apron: null, wrap: r.wrap || null, work: 'proc' };
  if (r.child) return { ...o, work: 'play' };
  if (/farm/.test(role)) Object.assign(o, { tint: '#d8cfa8', tool: /hand/.test(role) ? 'bucket' : 'hoe', hat: 'straw', work: /hand/.test(role) ? 'PickUp' : 'proc' });
  else if (/cook/.test(role)) Object.assign(o, { tint: '#e0d6c4', tool: 'ladle', apron: '#e8e2d2', work: 'Push' });
  else if (/smith/.test(role)) Object.assign(o, { tint: '#b8a898', tool: 'smith', apron: '#4a3020', work: 'proc' });
  else if (/merchant|trader/.test(role)) Object.assign(o, { tint: '#e8c890', tool: 'basket', work: 'Talk' });
  else if (/carpenter|mason/.test(role)) Object.assign(o, { tint: '#c8b8a0', tool: /mason/.test(role) ? 'smith' : 'axe', apron: '#6a5038', work: 'proc' });
  else if (/healer/.test(role)) Object.assign(o, { tint: '#efe8d8', tool: 'bag', work: 'Hammer' });
  else if (/wash|water/.test(role)) Object.assign(o, { tint: '#d8d0c8', tool: 'bucket', work: 'PickUp' });
  else if (/council|diplomat|envoy|quartermaster|scholar|historian/.test(role)) Object.assign(o, { tool: 'scroll', work: 'Talk', tint: /scholar|historian/.test(role) ? '#bfc4cc' : '#ffffff' });
  return o;
}
const strawGeo = (() => { const g = new THREE.ConeGeometry(.26, .14, 14, 1, true); return g; })(), strawMat = new THREE.MeshStandardMaterial({ color: '#c8a85a', roughness: 1, side: THREE.DoubleSide });
const apronGeo = (() => { const g = new THREE.PlaneGeometry(.36, .62, 1, 3); g.translate(0, -.31, 0); const p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, -p.getY(k) * .08); return g; })();
const wrapGeo = new THREE.SphereGeometry(.125, 12, 8);
const _hv = new THREE.Vector3(), _hv2 = new THREE.Vector3(), _hq = new THREE.Quaternion();
function helmMesh(kind) {
  const g = new THREE.Group(), add = (geo, mat, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(0, y, z); m.castShadow = true; g.add(m); return m; };
  if (kind === 'great') { // closed great helm: flat top, eye slit, breaths — hides the face entirely
    add(new THREE.CylinderGeometry(.135, .145, .3, 12), steel, .02); add(new THREE.CylinderGeometry(.12, .135, .03, 12), steel, .18);
    add(new THREE.BoxGeometry(.2, .018, .02), darkIron, .06, .14); add(new THREE.BoxGeometry(.022, .14, .02), steel, -.02, .145);
  } else if (kind === 'kettle') { add(new THREE.SphereGeometry(.13, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), steel, .05); add(new THREE.CylinderGeometry(.22, .22, .012, 16), steel, .05); }
  else if (kind === 'nasal') { add(helmGeo, steel, .0); add(nasalGeo, steel, -.0, .145); }
  return g;
}
const capeGeo = (() => { const g = new THREE.PlaneGeometry(.44, .9, 3, 5); g.translate(0, -.45, 0); const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k); p.setZ(k, -Math.pow(-y, 1.3) * .16 + Math.pow(Math.abs(p.getX(k)) * 4, 2) * .05); } g.computeVertexNormals(); return g; })();
// per-material skin tone (head region only, skin-coloured texels) + cloth/armour tint elsewhere
function skinTintShader(mat, tone, tint, headY, band, cut) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTone = { value: tone }; sh.uniforms.uTint = { value: tint }; sh.uniforms.uHead = { value: new THREE.Vector2(headY, band) }; sh.uniforms.uCut = { value: cut || new THREE.Vector4(1e9, 1e9, 0, 0) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y; vPz = position.xz;').replace('varying float vH;', 'varying float vH; varying vec2 vPz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; varying vec2 vPz; uniform vec3 uTone; uniform vec3 uTint; uniform vec2 uHead; uniform vec4 uCut;')
      .replace('void main() {', 'void main() {\nif (vH > uCut.x || (vH > uCut.y && length(vPz - uCut.zw) > .15)) discard;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat hdz = smoothstep(uHead.x - uHead.y, uHead.x + uHead.y, vH); float skn = clamp((diffuseColor.r - diffuseColor.b) * 3.5 - .15, 0., 1.) * hdz;\ndiffuseColor.rgb *= mix(uTint, vec3(1.), hdz) * mix(vec3(1.), uTone, skn);');
  };
  mat.customProgramCacheKey = () => 'skintint';
}
const REF_SKIN = new THREE.Color('#d9a382');

export class Char {
  constructor(base, scene, r, mats) {
    this.r = r; const mix = base.rig === 'mixamo'; this.real = !mix;
    this.root = SU.clone(base.scene); if (mix) this.root.rotation.y = Math.PI; // mixamo faces -Z; turn to +Z
    this.g = new THREE.Group(); this.g.add(this.root); scene.add(this.g);
    const tint = new THREE.Color(r.skinTint || r.cloth).multiplyScalar(1.5);
    if (mix) this.root.traverse(o => { if (o.isMesh) { if (/visor/i.test(o.name)) { o.visible = false; return; } o.material = o.material.clone(); o.material.color.copy(tint); o.material.roughness = 0.9; o.material.metalness = 0.1; o.castShadow = true; o.frustumCulled = false; } });
    else {
      this.style = r.soldier && r.id < 100 ? soldierStyle(r) : null; this.civ = !r.soldier && r.id < 100 ? civStyle(r) : null;
      const sk = new THREE.Color(r.skin || '#d9a382'), tone = new THREE.Vector3(Math.min(1.1, sk.r / REF_SKIN.r), Math.min(1.1, sk.g / REF_SKIN.g), Math.min(1.1, sk.b / REF_SKIN.b));
      const tc = new THREE.Color(this.style ? this.style.tint : this.civ ? this.civ.tint : '#ffffff'), tint = new THREE.Vector3(tc.r, tc.g, tc.b);
      this.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false;
        if (r.id < 100) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox, H = bb.max.y - bb.min.y; o.material = o.material.clone(); skinTintShader(o.material, tone, tint, bb.min.y + H * .845, H * .012, base.hatCut ? new THREE.Vector4(bb.min.y + H * .93, bb.min.y + H * .855, .03, .04) : null); } } });
    }
    const B = n => this.root.getObjectByName((mix ? 'mixamorig' : '') + n);
    this.b = { hips: B('Hips'), head: B('Head'), rA: B('RightArm'), rF: B('RightForeArm'), rH: B('RightHand'), lA: B('LeftArm'), lF: B('LeftForeArm'), lH: B('LeftHand'), spine: B(mix ? 'Spine2' : 'Spine'), headEnd: mix ? null : B('head_end') };
    if (!mix && this.b.head) { this.g.updateMatrixWorld(true); this.hq0 = this.b.head.getWorldQuaternion(new THREE.Quaternion()).invert(); }
    this.mixer = new THREE.AnimationMixer(this.root);
    this.acts = {}; for (const c of base.animations) this.acts[c.name] = this.mixer.clipAction(c);
    this.cur = this.acts.Idle; this.cur.play(); this.mixer.update(Math.random() * 3);
    this.props = new THREE.Group(); scene.add(this.props);
    this.soldier = !!r.soldier;
    const cloth = new THREE.MeshStandardMaterial({ color: r.cloth, roughness: 1, side: THREE.DoubleSide, map: mats.clothTex });
    if (mix) { this.skirt = new THREE.Mesh(skirtGeo, cloth); this.skirt.castShadow = true; this.props.add(this.skirt); }
    if (this.soldier) {
      if (!r.noHelm && mix) { this.helm = new THREE.Group(); const h = new THREE.Mesh(helmGeo, steel); h.castShadow = true; this.helm.add(h);
      const n = new THREE.Mesh(nasalGeo, steel); n.position.set(0, -0.02, 0.15); this.helm.add(n); this.props.add(this.helm); }
      this.mats = mats; this.setWeapon(r.weapon || defaultWeapon(r));
      if (this.style) { if (this.style.helm !== 'none') { this.helm = helmMesh(this.style.helm); this.props.add(this.helm); }
        if (this.style.cape) { this.cape = new THREE.Mesh(capeGeo, new THREE.MeshStandardMaterial({ color: this.style.capeCol, roughness: 1, side: THREE.DoubleSide, map: mats.clothTex })); this.cape.castShadow = true; this.props.add(this.cape); } }
    } else if (!mix && this.civ) {
      const c = this.civ; if (c.tool) { this.sword = toolMesh(c.tool); this.props.add(this.sword); }
      if (c.hat === 'straw') { this.helm = new THREE.Group(); const h = new THREE.Mesh(strawGeo, strawMat); h.position.y = .08; h.castShadow = true; this.helm.add(h); this.props.add(this.helm); }
      if (c.wrap || base.hatCut) { this.helm = new THREE.Group(); const w = new THREE.Mesh(wrapGeo, new THREE.MeshStandardMaterial({ color: c.wrap || '#8a5a2a', roughness: 1, map: mats.clothTex })); w.scale.set(1.08, .95, 1.15); w.position.set(0, .05, -.01); w.castShadow = true; this.helm.add(w);
        const knot = new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 6), w.material); knot.position.set(0, .16, -.03); this.helm.add(knot); this.props.add(this.helm); }
      if (c.apron) { this.cape = new THREE.Mesh(apronGeo, new THREE.MeshStandardMaterial({ color: c.apron, roughness: 1, side: THREE.DoubleSide, map: mats.clothTex })); this.cape.castShadow = true; this.props.add(this.cape); this.apron = true; }
    } else if (mix) {
      this.hood = new THREE.Mesh(hoodGeo, new THREE.MeshStandardMaterial({ color: r.hair, roughness: 1 })); this.props.add(this.hood);
    }
    const sc = r.scale ? r.scale : r.child ? (r.age < 9 ? 0.6 : 0.68) : r.dwarf ? 0.8 : (r.f ? 0.93 : 0.97) + (r.id * 37 % 7) / 100; if (!mix) { const k = 1.8 / base.h; this.root.scale.setScalar(k); if (r.child && this.b.head) this.b.head.scale.setScalar(1.2); }
    const st = this.style; this.g.scale.set((r.dwarf ? 0.95 : sc) * (st ? st.build : 1), sc * (st ? st.height : 1), (r.dwarf ? 0.95 : sc) * (st ? st.build : 1));
    this.pw = 0; this.lw = 0; this.r = r;
  }
  setWeapon(id) {
    for (const k of ['sword', 'shield', 'bowM']) if (this[k]) { this.props.remove(this[k]); this[k] = null; }
    const W = WEAPONS[id] || WEAPONS.sword_shield, r = this.r, mats = this.mats; this.weapon = id; this.bow = !!W.bow;
    if (W.bow) { this.bowM = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.015, 4, 16, Math.PI * 0.9), mats.woodDark); this.props.add(this.bowM); return; }
    this.sword = weaponMesh(id); this.props.add(this.sword);
    if (W.shield) {
      if (r.plank) this.shield = plankShield();
      else { this.shield = new THREE.Group(); const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 20), mats.shield[r.id % mats.shield.length]); sh.rotation.x = Math.PI / 2; sh.castShadow = true;
        const boss = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), darkIron); boss.rotation.x = Math.PI / 2; boss.position.z = 0.02;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 4, 24), darkIron); this.shield.add(sh, boss, rim); }
      this.props.add(this.shield);
    }
  }
  setLoco(name, speed = 1, fade = 0.25) {
    const a = this.acts[name] || this.acts.Idle; if (a !== this.cur) { a.reset(); a.setLoop(THREE.LoopRepeat); a.clampWhenFinished = false; a.play(); this.cur.crossFadeTo(a, fade, false); this.cur = a; }
    a.timeScale = speed;
  }
  // ct = normalised clip time we drive ourselves (synced to move timing); once = play through and hold
  playClip(name, ct, once) {
    const a = this.acts[name]; if (!a) return this.setLoco('Idle');
    if (a !== this.cur) { a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = !!once; a.play(); this.cur.crossFadeTo(a, 0.12, false); this.cur = a; }
    if (ct != null) { a.timeScale = 0; a.time = Math.min(.999, Math.max(0, ct)) * a.getClip().duration; } else a.timeScale = 1;
  }
  // mode: 'walk' | 'idle' | 'spar' | 'drill' | 'inst' | 'bow' | 'work'; u = phase 0..1; attacker flag for spar
  update(dt, x, z, heading, mode, u = 0, attacker = true, speed = 0, ov = null) {
    this.spd = mode === 'walk' ? speed : 0;
    let off = 0; const rc = this.real && ov && ov.clip, gob = this.r.id >= 100;
    if (rc) this.playClip(ov.clip, ov.ct, ov.once);
    else if (mode === 'walk') this.setLoco(speed > 3.2 ? 'Run' : 'Walk', speed > 3.2 ? speed / 5 : speed / 1.6);
    else if (this.real) {
      if ((mode === 'spar' || mode === 'drill') && attacker) this.playClip(mode === 'drill' ? 'Thrust' : 'Slash', u < .8 ? u / .8 : .999);
      else if (mode === 'spar' || mode === 'drill' || ov || gob) this.setLoco('SwordIdle', 1);
      else if (mode === 'inst') this.setLoco('Talk', 1);
      else if (mode === 'work') this.setLoco('Idle', 1);
      else this.setLoco('Idle', 1);
    } else this.setLoco('Idle', 1);
    const fx = Math.sin(heading), fz = Math.cos(heading);
    // footwork: attackers lunge in on the strike, defenders give ground
    if (!ov && (mode === 'spar' || mode === 'drill')) { const bump = Math.max(0, Math.sin(Math.min(1, Math.max(0, (u - 0.3) / 0.45)) * Math.PI)); off = attacker ? bump * 0.35 : -bump * 0.18; }
    this.g.position.set(x + fx * off, this.yOff || 0, z + fz * off); this.g.rotation.y = heading;
    this.mixer.update(dt);
    this.g.updateMatrixWorld(true);
    const want = ov ? (ov.R || ov.L ? 1 : 0) : mode === 'walk' || mode === 'idle' ? 0 : 1; this.pw += (want - this.pw) * Math.min(1, dt * 6);
    const w = this.pw, right = [-fz, 0, fx], fw = [fx, 0, fz];
    const toW = v => new THREE.Vector3(right[0] * v[0] + fw[0] * v[2], v[1], right[2] * v[0] + fw[2] * v[2]).normalize();
    let R = null, L = null;
    if (ov) { R = ov.R; L = ov.L; if (ov.twist) twistBone(this.b.spine, ov.twist * (this.real ? .5 : 1)); }
    else if (mode === 'spar' || mode === 'drill') {
      if (attacker) { R = u < 0.35 ? pl(P.guardR, P.windR, ss(u / 0.35)) : u < 0.5 ? pl(P.windR, P.strikeR, ss((u - 0.35) / 0.15)) : u < 0.8 ? pl(P.strikeR, P.guardR, ss((u - 0.5) / 0.3)) : P.guardR; L = P.guardL; }
      else { R = P.guardR; const bl = u > 0.25 && u < 0.7 ? 1 : u > 0.15 && u <= 0.25 ? (u - 0.15) / 0.1 : u >= 0.7 && u < 0.8 ? 1 - (u - 0.7) / 0.1 : 0; L = pl(P.guardL, P.blockL, ss(bl)); }
    } else if (mode === 'inst') { R = pl(P.guardR, P.pointR, ss(Math.max(0, Math.sin(u * Math.PI * 2)))); L = null; }
    else if (mode === 'bow') { R = P.bowR; L = P.bowL; }
    else if (mode === 'work') { R = u < 0.6 ? pl(P.hamDnR, P.hamUpR, ss(u / 0.6)) : pl(P.hamUpR, P.hamDnR, ss((u - 0.6) / 0.4)); }
    const b = this.b;
    const wl = ov ? 1 : w;
    const ow = this.real ? (ov ? (ov.ow ?? .55) : mode === 'work' ? w * .95 : w * .5) : ov ? Math.max(w, 0.85) : w;
    if (R && ow > 0) { aim(b.rA, b.rF, toW(R[0]), ow); aim(b.rF, b.rH, toW(R[1]), ow); }
    if (L && ow > 0) { aim(b.lA, b.lF, toW(L[0]), this.real && ov && ov.blk ? .85 : ow); aim(b.lF, b.lH, toW(L[1]), this.real && ov && ov.blk ? .85 : ow); }
    this.placeProps(fx, fz);
  }
  placeProps(fx, fz) {
    const b = this.b, yaw = Math.atan2(fx, fz), s = this.g.scale.y;
    const hp = b.hips.getWorldPosition(new THREE.Vector3()); if (this.skirt) this.skirt.position.set(hp.x, hp.y - 0.12 * s, hp.z); if (this.skirt) { this.skirt.rotation.set(0, yaw, 0); this.skirt.scale.setScalar(s); }
    const hd = b.head.getWorldPosition(new THREE.Vector3());
    if (this.helm && this.real) { const he = this.b.headEnd; he.getWorldPosition(_hv2); const hl = _hv2.distanceTo(hd); _hv.copy(hd).lerp(_hv2, .5); this.helm.position.copy(_hv); b.head.getWorldQuaternion(_hq); this.helm.quaternion.copy(_hq); if (this.hq0) this.helm.quaternion.multiply(this.hq0); this.helm.scale.setScalar(hl / .26); }
    else if (this.helm) { this.helm.position.set(hd.x, hd.y + 0.04 * s, hd.z); this.helm.rotation.set(0, yaw, 0); this.helm.scale.setScalar(s); }
    if (this.cape && this.apron) { const hp2 = b.hips.getWorldPosition(_hv); this.cape.position.set(hp2.x + fx * .14 * s, hp2.y + .12 * s, hp2.z + fz * .14 * s); this.cape.rotation.set(-.05, yaw, 0, 'YXZ'); this.cape.scale.setScalar(s); }
    else if (this.cape) { const sp = b.spine.getWorldPosition(_hv); this.cape.position.set(sp.x - fx * .15 * s, sp.y + .14 * s, sp.z - fz * .15 * s); this.cape.rotation.set(.1 + Math.min(.5, (this.spd || 0) * .1), yaw, 0, 'YXZ'); this.cape.scale.set(s * (this.style?.build || 1), s, s); }
    if (this.hood) { this.hood.position.set(hd.x, hd.y + 0.06 * s, hd.z); this.hood.rotation.set(-0.3, yaw, 0); this.hood.scale.setScalar(s); }
    if (this.sword) {
      const h = b.rH.getWorldPosition(new THREE.Vector3()), f = b.rF.getWorldPosition(new THREE.Vector3()); const d = h.clone().sub(f).normalize();
      this.sword.position.copy(h); { const fw = _f.set(fx, 0, fz); _x.copy(fw).addScaledVector(d, -fw.dot(d)).normalize(); _z.crossVectors(_x, d); _m.makeBasis(_x, d, _z); this.sword.quaternion.setFromRotationMatrix(_m); } this.sword.scale.setScalar(s * (this.r.weaponScale || 1));
    }
    if (this.shield) {
      const lf = b.lF.getWorldPosition(new THREE.Vector3()), lh = b.lH.getWorldPosition(new THREE.Vector3()); const mid = lf.clone().lerp(lh, 0.55);
      const fa = lh.clone().sub(lf).normalize(); let n = new THREE.Vector3().crossVectors(fa, UP).normalize();
      const chest = b.spine.getWorldPosition(new THREE.Vector3()); if (n.dot(mid.clone().sub(chest)) < 0) n.negate();
      this.shield.position.copy(mid).addScaledVector(n, 0.06); this.shield.lookAt(mid.clone().addScaledVector(n, 1)); this.shield.scale.setScalar(s);
    }
    if (this.bowM) { const lh = b.lH.getWorldPosition(new THREE.Vector3()); this.bowM.position.copy(lh); this.bowM.rotation.set(0, Math.atan2(fx, fz) + Math.PI / 2, Math.PI / 2 + 0.05); }
  }
  setVisible(v) { this.g.visible = v; this.props.visible = v; }
  dispose(scene) { scene.remove(this.g); scene.remove(this.props); }
}
const pl = (a, b, t) => [lerp3(a[0], b[0], t), lerp3(a[1], b[1], t)];
