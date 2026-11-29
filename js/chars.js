// Rigged glTF characters (skeletal animation) + procedural combat layer.
// Base locomotion = mocap clips from the GLB (Idle/Walk/Run). Sword swings, shield blocks,
// archery and hammering are layered on top by aiming the arm bones in world space, so the
// same code works for any Mixamo-style rig.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SU from 'three/addons/utils/SkeletonUtils.js';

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

const UP = new THREE.Vector3(0, 1, 0);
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

export class Char {
  constructor(base, scene, r, mats) {
    const mix = base.rig === 'mixamo'; this.real = !mix;
    this.root = SU.clone(base.scene); if (mix) this.root.rotation.y = Math.PI; // mixamo faces -Z; turn to +Z
    this.g = new THREE.Group(); this.g.add(this.root); scene.add(this.g);
    const tint = new THREE.Color(r.skinTint || r.cloth).multiplyScalar(1.5);
    if (mix) this.root.traverse(o => { if (o.isMesh) { if (/visor/i.test(o.name)) { o.visible = false; return; } o.material = o.material.clone(); o.material.color.copy(tint); o.material.roughness = 0.9; o.material.metalness = 0.1; o.castShadow = true; o.frustumCulled = false; } });
    else this.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; if (r.tintReal) { o.material = o.material.clone(); o.material.color.set('#ffffff').lerp(new THREE.Color(r.tintReal), 0.35); } } });
    const B = n => this.root.getObjectByName((mix ? 'mixamorig' : '') + n);
    this.b = { hips: B('Hips'), head: B('Head'), rA: B('RightArm'), rF: B('RightForeArm'), rH: B('RightHand'), lA: B('LeftArm'), lF: B('LeftForeArm'), lH: B('LeftHand'), spine: B(mix ? 'Spine2' : 'Spine') };
    this.mixer = new THREE.AnimationMixer(this.root);
    this.acts = {}; for (const c of base.animations) this.acts[c.name] = this.mixer.clipAction(c);
    this.cur = this.acts.Idle; this.cur.play(); this.mixer.update(Math.random() * 3);
    this.props = new THREE.Group(); scene.add(this.props);
    this.soldier = !!r.soldier; this.bow = r.name.startsWith('Eveline') || r.name.startsWith('Roran');
    const cloth = new THREE.MeshStandardMaterial({ color: r.cloth, roughness: 1, side: THREE.DoubleSide, map: mats.clothTex });
    if (mix) { this.skirt = new THREE.Mesh(skirtGeo, cloth); this.skirt.castShadow = true; this.props.add(this.skirt); }
    if (this.soldier) {
      if (!r.noHelm && mix) { this.helm = new THREE.Group(); const h = new THREE.Mesh(helmGeo, steel); h.castShadow = true; this.helm.add(h);
      const n = new THREE.Mesh(nasalGeo, steel); n.position.set(0, -0.02, 0.15); this.helm.add(n); this.props.add(this.helm); }
      if (!this.bow) {
        this.sword = new THREE.Group(); this.sword.add(new THREE.Mesh(swordGeo, steel), new THREE.Mesh(hiltGeo, darkIron)); this.props.add(this.sword);
        if (!r.noShield) { this.shield = new THREE.Group(); const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 20), mats.shield[r.id % mats.shield.length]); sh.rotation.x = Math.PI / 2; sh.castShadow = true;
        const boss = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), darkIron); boss.rotation.x = Math.PI / 2; boss.position.z = 0.02;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 4, 24), darkIron); this.shield.add(sh, boss, rim); this.props.add(this.shield); }
      } else {
        this.bowM = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.015, 4, 16, Math.PI * 0.9), mats.woodDark); this.props.add(this.bowM);
      }
    } else if (mix) {
      this.hood = new THREE.Mesh(hoodGeo, new THREE.MeshStandardMaterial({ color: r.hair, roughness: 1 })); this.props.add(this.hood);
    }
    const sc = r.scale ? r.scale : r.child ? 0.68 : r.dwarf ? 0.8 : 0.97 + (r.id * 37 % 7) / 100; if (!mix) { const k = 1.8 / base.h; this.root.scale.setScalar(k); }
    this.g.scale.set(r.dwarf ? 0.95 : sc, sc, r.dwarf ? 0.95 : sc);
    this.pw = 0; this.lw = 0; this.r = r;
  }
  setLoco(name, speed = 1) {
    const a = this.acts[name]; if (a !== this.cur) { a.reset().play(); this.cur.crossFadeTo(a, 0.25, false); this.cur = a; }
    a.timeScale = speed;
  }
  // mode: 'walk' | 'idle' | 'spar' | 'drill' | 'inst' | 'bow' | 'work'; u = phase 0..1; attacker flag for spar
  update(dt, x, z, heading, mode, u = 0, attacker = true, speed = 0, ov = null) {
    let off = 0;
    if (mode === 'walk') this.setLoco(speed > 3.2 ? 'Run' : 'Walk', speed > 3.2 ? speed / 5 : speed / 1.6);
    else this.setLoco('Idle', 1);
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
    if (ov) { R = ov.R; L = ov.L; if (ov.twist) twistBone(this.b.spine, ov.twist); }
    else if (mode === 'spar' || mode === 'drill') {
      if (attacker) { R = u < 0.35 ? pl(P.guardR, P.windR, ss(u / 0.35)) : u < 0.5 ? pl(P.windR, P.strikeR, ss((u - 0.35) / 0.15)) : u < 0.8 ? pl(P.strikeR, P.guardR, ss((u - 0.5) / 0.3)) : P.guardR; L = P.guardL; }
      else { R = P.guardR; const bl = u > 0.25 && u < 0.7 ? 1 : u > 0.15 && u <= 0.25 ? (u - 0.15) / 0.1 : u >= 0.7 && u < 0.8 ? 1 - (u - 0.7) / 0.1 : 0; L = pl(P.guardL, P.blockL, ss(bl)); }
    } else if (mode === 'inst') { R = pl(P.guardR, P.pointR, ss(Math.max(0, Math.sin(u * Math.PI * 2)))); L = null; }
    else if (mode === 'bow') { R = P.bowR; L = P.bowL; }
    else if (mode === 'work') { R = u < 0.6 ? pl(P.hamDnR, P.hamUpR, ss(u / 0.6)) : pl(P.hamUpR, P.hamDnR, ss((u - 0.6) / 0.4)); }
    const b = this.b;
    if (this.real && !R && !L && mode !== 'walk') { aim(b.rA, b.rF, toW(P.restR[0]), 1 - w); aim(b.rF, b.rH, toW(P.restR[1]), 1 - w); aim(b.lA, b.lF, toW(P.restL[0]), 1 - w); aim(b.lF, b.lH, toW(P.restL[1]), 1 - w); }
    const wl = ov ? 1 : w;
    if (R) { aim(b.rA, b.rF, toW(R[0]), ov ? Math.max(w, 0.85) : w); aim(b.rF, b.rH, toW(R[1]), ov ? Math.max(w, 0.85) : w); }
    if (L) { aim(b.lA, b.lF, toW(L[0]), ov ? Math.max(w, 0.85) : w); aim(b.lF, b.lH, toW(L[1]), ov ? Math.max(w, 0.85) : w); }
    this.placeProps(fx, fz);
  }
  placeProps(fx, fz) {
    const b = this.b, yaw = Math.atan2(fx, fz), s = this.g.scale.y;
    const hp = b.hips.getWorldPosition(new THREE.Vector3()); if (this.skirt) this.skirt.position.set(hp.x, hp.y - 0.12 * s, hp.z); if (this.skirt) { this.skirt.rotation.set(0, yaw, 0); this.skirt.scale.setScalar(s); }
    const hd = b.head.getWorldPosition(new THREE.Vector3());
    if (this.helm) { this.helm.position.set(hd.x, hd.y + 0.04 * s, hd.z); this.helm.rotation.set(0, yaw, 0); this.helm.scale.setScalar(s); }
    if (this.hood) { this.hood.position.set(hd.x, hd.y + 0.06 * s, hd.z); this.hood.rotation.set(-0.3, yaw, 0); this.hood.scale.setScalar(s); }
    if (this.sword) {
      const h = b.rH.getWorldPosition(new THREE.Vector3()), f = b.rF.getWorldPosition(new THREE.Vector3()); const d = h.clone().sub(f).normalize();
      this.sword.position.copy(h); this.sword.quaternion.setFromUnitVectors(UP, d); this.sword.scale.setScalar(s * (this.r.weaponScale || 1));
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
