// Melee combat core: move data, hit resolution, reactions, FX/audio, goblin camps + raids.
import * as THREE from 'three';
import { GOBLIN_RANKS, GOBLIN_NAMES, CAMPS } from './data.js';
import { A, setAlarm } from './sim.js';
import { Char } from './chars.js';
import { WMOVES, WEAPONS, profSpeed, profDmg } from './weapons.js';
import { addStatic, rebuild as rebuildCol, resolve, separate, steer } from './collide.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const ss = t => t * t * (3 - 2 * t);
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lp = (a, b, t) => [lerp3(a[0], b[0], t), lerp3(a[1], b[1], t)];
// arm poses in character space [right, up, forward] as [elbowDir, handDir]
const G_R = [[0.35, -0.75, 0.45], [0.05, 0.35, 1]], G_L = [[-0.5, -0.7, 0.45], [0.75, 0.1, 0.65]], BLK_L = [[-0.45, -0.1, 0.85], [0.55, 0.6, 0.6]];
// MOVES: timings in seconds (windup = anticipation, active = hit window, recover = follow-through)
export const MOVES = {
  slash:    { name: 'Slash',          wind: .22, act: .12, rec: .28, range: 2.1, arc: 150, dmg: 14, react: 'flinch',    lunge: .35, stam: 10, tw: [.55, -.6],
              Rw: [[.85, .25, .05], [.9, .35, -.35]], Rs: [[-.35, 0, .9], [-.95, .05, .35]] },
  backhand: { name: 'Backhand slash', wind: .16, act: .12, rec: .26, range: 2.1, arc: 150, dmg: 15, react: 'flinch',    lunge: .3,  stam: 10, tw: [-.55, .6],
              Rw: [[-.4, .2, .65], [-.9, .35, -.05]], Rs: [[.6, -.05, .7], [.95, .1, .35]] },
  thrust:   { name: 'Thrust',         wind: .2,  act: .1,  rec: .32, range: 2.6, arc: 40,  dmg: 22, react: 'stagger',   lunge: .8,  stam: 14, tw: [.35, -.3],
              Rw: [[.45, -.45, -.65], [.05, 0, 1]], Rs: [[.05, -.05, 1], [0, .05, 1]] },
  overhead: { name: 'Heavy overhead', wind: .42, act: .14, rec: .45, range: 2.3, arc: 60,  dmg: 34, react: 'knockback', lunge: .55, stam: 22, tw: [.25, -.2], shake: .6,
              Rw: [[.45, .85, -.2], [0, 1, -.55]], Rs: [[.1, -.35, 1], [0, -.75, .65]] },
  rising:   { name: 'Rising cut',     wind: .2,  act: .12, rec: .3,  range: 2.1, arc: 90,  dmg: 18, react: 'stagger',   lunge: .4,  stam: 12, tw: [.4, -.35],
              Rw: [[.45, -.85, .15], [-.3, -.9, .4]], Rs: [[.3, .65, .7], [.2, .95, .3]] },
  bash:     { name: 'Shield bash',    wind: .18, act: .12, rec: .3,  range: 1.7, arc: 70,  dmg: 8,  react: 'knockback', lunge: .9,  stam: 12, tw: [-.5, .45], unblockable: true,
              Lw: [[-.65, -.5, -.35], [.4, .05, .9]], Ls: [[-.2, -.15, 1], [.45, .3, .85]] },
  lunge:    { name: 'Lunge thrust',   wind: .1,  act: .12, rec: .34, range: 2.8, arc: 40,  dmg: 26, react: 'stagger',   lunge: 1.9, stam: 12, tw: [.3, -.3],
              Rw: [[.45, -.45, -.65], [.05, 0, 1]], Rs: [[.05, -.05, 1], [0, .05, 1]] },
};
Object.assign(MOVES, WMOVES);
export const DODGE_T = .55;
// arm a fighter with a weapon at a proficiency level (0..10)
export function arm(f, id, lvl) { const W = WEAPONS[id] || WEAPONS.sword_shield; f.weapon = id; f.wspd = W.speed * profSpeed(lvl); f.wdmg = W.dmg * profDmg(lvl); f.canBlock = !W.bow; f.char?.setWeapon?.(id); }
export function weaponMoves(f) { const W = WEAPONS[f.weapon] || WEAPONS.sword_shield; return W.combo.concat([W.heavy, W.alt]); }
export const REACT = { flinch: { dur: .28, push: .25 }, stagger: { dur: .65, push: .7 }, knockback: { dur: .5, push: 1.8 }, guardbreak: { dur: .8, push: .5 } };

// ---------- FX: sparks, camera shake, WebAudio ----------------------------------------
export class FX {
  constructor(scene) {
    this.N = 120; this.p = new Float32Array(this.N * 3); this.v = new Float32Array(this.N * 3); this.life = new Float32Array(this.N); this.c = new Float32Array(this.N * 3); this.k = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.c, 3)); this.g = g;
    this.pts = new THREE.Points(g, new THREE.PointsMaterial({ size: .12, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); this.pts.frustumCulled = false; scene.add(this.pts);
    this.shake = 0; this.ac = null; this.scene = scene;
  }
  blood(x, z, y, s = 1) { // dark ground decals (pooled), fade over ~12 s
    if (!this.dec) { this.dec = []; this.decK = 0; const g = new THREE.CircleGeometry(.35, 9); g.rotateX(-Math.PI / 2);
      for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#3a0606', roughness: .35, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.visible = false; this.scene.add(m); this.dec.push({ m, life: 0 }); } }
    const d = this.dec[this.decK++ % this.dec.length]; d.m.position.set(x + rnd(-.2, .2), y + .03, z + rnd(-.2, .2)); d.m.scale.set(s * rnd(.6, 1.3), 1, s * rnd(.6, 1.3)); d.m.rotation.y = rnd(0, 6); d.m.visible = true; d.life = 12;
  }
  burst(x, y, z, n, col, spd = 4) { for (let i = 0; i < n; i++) { const k = this.k++ % this.N; this.p.set([x, y, z], k * 3); this.v.set([rnd(-1, 1) * spd, rnd(.2, 1.2) * spd, rnd(-1, 1) * spd], k * 3); this.c.set(col, k * 3); this.life[k] = rnd(.25, .5); } }
  update(dt) { for (let k = 0; k < this.N; k++) { if (this.life[k] <= 0) { this.p[k * 3 + 1] = -99; continue; } this.life[k] -= dt; this.v[k * 3 + 1] -= 12 * dt; for (let j = 0; j < 3; j++) this.p[k * 3 + j] += this.v[k * 3 + j] * dt; }
    if (this.dec) for (const d of this.dec) if (d.life > 0) { d.life -= dt; d.m.material.opacity = Math.min(.85, d.life / 3); if (d.life <= 0) d.m.visible = false; }
    this.g.attributes.position.needsUpdate = true; this.shake = Math.max(0, this.shake - dt * 2.5); }
  audio() { if (!this.ac) { try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } } if (this.ac?.state === 'suspended') this.ac.resume(); return this.ac; }
  noise(dur, f, type = 'bandpass', vol = .5, q = 1) { const ac = this.ac; if (!ac) return; const b = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
    const s = ac.createBufferSource(); s.buffer = b; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ac.createGain(); g.gain.value = vol; s.connect(fl).connect(g).connect(ac.destination); s.start(); return { fl, s }; }
  tone(f, dur, vol = .2, type = 'sine', t0 = 0) { const ac = this.ac; if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; const t = ac.currentTime + t0; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur); return o; }
  sfx(kind, dist = 0) {
    if (!this.ac || dist > 45) return; const v = Math.max(.08, 1 - dist / 45);
    if (kind === 'swoosh') { const n = this.noise(.22, 900, 'bandpass', .25 * v, 1.5); n?.fl.frequency.exponentialRampToValueAtTime(2600, this.ac.currentTime + .18); }
    if (kind === 'clang') { [1250, 1870, 2630, 3410].forEach((f, i) => this.tone(f * rnd(.97, 1.03), .5 - i * .08, .12 * v, 'triangle')); this.noise(.06, 4000, 'highpass', .4 * v); }
    if (kind === 'hit') { this.noise(.16, 380, 'lowpass', .9 * v); this.tone(90, .12, .3 * v, 'sine'); }
    if (kind === 'heavy') { this.noise(.3, 220, 'lowpass', 1.1 * v); this.tone(60, .25, .45 * v, 'sine'); }
    if (kind === 'bash') { this.noise(.14, 600, 'lowpass', .9 * v); this.tone(140, .1, .3 * v, 'square'); }
    if (kind === 'horn') { const o = this.tone(110, 2.2, .18, 'sawtooth'); const o2 = this.tone(112.5, 2.2, .12, 'sawtooth'); o?.frequency.linearRampToValueAtTime(98, this.ac.currentTime + 2.2); o2?.frequency.linearRampToValueAtTime(100, this.ac.currentTime + 2.2); }
    if (kind === 'grunt') { const o = this.tone(rnd(160, 220), .18, .12 * v, 'sawtooth'); o?.frequency.exponentialRampToValueAtTime(90, this.ac.currentTime + .18); }
  }
}

// ---------- fighter mechanics (works for player, soldiers and goblins) ---------------
// fighter: { x,z,hd,hp,maxHp,stam,team, move,react,blocking,dodge,ifr, char, isPlayer, dmgScale }
export function startMove(f, id) {
  if (f.react || f.dodge || f.down) return false; const m = MOVES[id]; if (!m) return false;
  if (f.isPlayer) { if (f.stam < m.stam * .5) return false; f.stam -= m.stam; f.stamT = .6; }
  f.move = { id, m, t: 0, hit: new Set(), sw: false, sp: f.wspd || 1 }; f.blocking = false; return true;
}
export function moveProgress(f) { const mv = f.move; if (!mv) return null; const { m } = mv; return { m, t: mv.t, ph: mv.t < m.wind ? 0 : mv.t < m.wind + m.act ? 1 : 2 }; }
export function stepFighter(f, dt, foes, world) {
  if (f.react) { f.react.t += dt; const R = REACT[f.react.type], k = Math.max(0, 1 - f.react.t / R.dur); f.x += f.react.kx * k * dt * 4; f.z += f.react.kz * k * dt * 4; if (f.react.t >= R.dur) f.react = null; }
  if (f.dodge) { // roll: body turns into the roll direction; travel speed follows the roll clip (no foot sliding)
    const D = DODGE_T, t0 = f.dodge.t; f.dodge.t += dt; const p = u => ss(Math.min(1, Math.max(0, (u - .04) / (D - .12)))), dl = (p(f.dodge.t) - p(t0)) * 3.2;
    f.hd = Math.atan2(f.dodge.dx, f.dodge.dz); f.x += f.dodge.dx * dl; f.z += f.dodge.dz * dl; if (f.dodge.t >= D) { f.dodge = null; f.dodgeEnd = world.t; } }
  if (f.ifr > 0) f.ifr -= dt;
  const mv = f.move; if (!mv) return;
  const { m } = mv, t0 = mv.t; mv.t += dt * (mv.sp || 1);
  // root motion lunge during windup→active
  const a = Math.min(1, Math.max(0, (t0 - m.wind * .6) / (m.wind * .4 + m.act))), b = Math.min(1, Math.max(0, (mv.t - m.wind * .6) / (m.wind * .4 + m.act)));
  const dl = (ss(b) - ss(a)) * m.lunge; f.x += Math.sin(f.hd) * dl; f.z += Math.cos(f.hd) * dl;
  if (!mv.sw && mv.t > m.wind * .7) { mv.sw = true; world.fx.sfx(m.unblockable ? 'grunt' : 'swoosh', world.distCam(f)); }
  if (mv.t >= m.wind && mv.t <= m.wind + m.act) {
    for (const o of foes) {
      if (o.down || o.hp <= 0 || mv.hit.has(o) || o.ifr > 0) continue;
      const dx = o.x - f.x, dz = o.z - f.z, d = Math.hypot(dx, dz); if (d > m.range + (o.radius || .3)) continue;
      let ang = Math.atan2(dx, dz) - f.hd; ang = Math.atan2(Math.sin(ang), Math.cos(ang)); if (Math.abs(ang) > m.arc / 2 * Math.PI / 180) continue;
      mv.hit.add(o); applyHit(f, o, m, dx / (d || 1), dz / (d || 1), world);
    }
  }
  if (mv.t >= m.wind + m.act + m.rec) { f.move = null; f.lastEnd = world.t; f.lastMove = mv.id; }
}
function applyHit(f, o, m, nx, nz, world) {
  const dmg = m.dmg * (f.dmgScale || 1) * (f.wdmg || 1) * rnd(.9, 1.1), hx = (f.x + o.x) / 2, hz = (f.z + o.z) / 2, hy = (o.yOff || 0) + 1.25 * (o.char?.g.scale.y || 1);
  const facing = Math.cos(Math.atan2(-nx, -nz) - o.hd) > .25, dist = world.distCam(o);
  if (o.blocking && facing && !m.unblockable) {
    o.hp -= dmg * .15; o.stam -= dmg * 1.6; world.fx.burst(hx, hy, hz, 14, [1, .75, .35], 5); world.fx.sfx('clang', dist);
    if (o.isPlayer || f.isPlayer) world.fx.shake = Math.max(world.fx.shake, .25);
    if (o.stam <= 0) { o.stam = 0; o.blocking = false; o.move = null; o.react = { type: 'guardbreak', t: 0, kx: nx * REACT.guardbreak.push, kz: nz * REACT.guardbreak.push }; }
    else o.react = { type: 'flinch', t: .1, kx: nx * .4, kz: nz * .4 };
  } else {
    o.hp -= dmg; o.move = null; o.blocking = false; const R = REACT[m.react], pk = m.pull ? -1.1 : 1; o.react = { type: m.react, t: 0, kx: nx * R.push * pk, kz: nz * R.push * pk }; world.fx.blood(o.x - nx * .3, o.z - nz * .3, o.yOff || 0, m.dmg >= 30 ? 1.6 : 1); world.fx.burst(hx, hy, hz, m.dmg >= 30 ? 22 : 12, [.35, .01, .01], 3.5);
    if (o.isPlayer) world.hitstop = Math.max(world.hitstop, .06);
    world.fx.burst(hx, hy, hz, 10, [.55, .05, .03], 3); if (m.unblockable) world.fx.burst(hx, hy, hz, 6, [.9, .8, .6], 3);
    world.fx.sfx(m.dmg >= 30 ? 'heavy' : m.unblockable ? 'bash' : 'hit', dist);
    if (o.isPlayer || f.isPlayer) world.fx.shake = Math.max(world.fx.shake, m.shake || (m.dmg >= 20 ? .4 : .22));
    if (f.isPlayer) world.hitstop = m.dmg >= 30 ? .09 : .05;
  }
  o.onHit?.(f);
  if (o.hp <= 0) { o.hp = 0; o.down = world.t; o.move = null; o.onDown?.(f); }
}
// pose override for Char.update from fighter state
// clip per move: [clip, normalised strike time in that clip]; hit timing stays owned by MOVES (wind/act/rec)
const CLIP = { slash: ['Slash', .45], backhand: ['Slash2', .45], rising: ['Slash2', .45], overhead: ['Slash', .45], thrust: ['Thrust', .4], lunge: ['Thrust2', .4], bash: ['Jab', .38] };
export function poseOf(f, t) {
  if (f.down) return { R: [[.2, -.9, .2], [.1, -.9, .3]], L: [[-.2, -.9, .2], [-.1, -.9, .3]], clip: 'Death', once: true, ow: 0 };
  if (f.react) { const R = REACT[f.react.type], k = 1 - f.react.t / R.dur; return { R: [[.6, -.3, -.3], [.7, .2, -.2]], L: [[-.6, -.2, -.2], [-.5, .4, .2]], twist: -.45 * k * Math.sin(f.react.t * 18), clip: f.react.type === 'flinch' ? 'Hit' : 'HitHead', ct: Math.min(1, f.react.t / R.dur), ow: 0 }; }
  if (f.dodge) return { clip: 'Roll', ct: .04 + .74 * Math.min(1, f.dodge.t / DODGE_T), ow: 0 };
  const mv = f.move;
  if (mv) {
    const m = mv.m, o = movePose(f, mv), [c, st] = m.clip ? [m.clip, m.st] : CLIP[mv.id] || CLIP.slash, tt = mv.t;
    o.clip = c; o.ct = tt < m.wind ? st * tt / m.wind : st + (1 - st) * Math.min(1, (tt - m.wind) / (m.act + m.rec)); o.ow = m.ranged ? .9 : m.two ? .7 : mv.id === 'thrust' || mv.id === 'lunge' ? .45 : .6; return o;
  }
  if (f.combat || f.blocking) return { R: G_R, L: f.blocking ? BLK_L : G_L, twist: 0, clip: 'SwordIdle', ow: .4, blk: f.blocking };
  return null;
}
function movePose(f, mv) {
  {
    const { m } = mv, tt = mv.t; let R = G_R, L = f.blocking ? BLK_L : G_L, tw = 0;
    const k1 = Math.min(1, tt / m.wind), k2 = Math.min(1, Math.max(0, (tt - m.wind) / m.act)), k3 = Math.min(1, Math.max(0, (tt - m.wind - m.act) / m.rec));
    if (m.Rw) R = tt < m.wind ? lp(G_R, m.Rw, ss(k1)) : tt < m.wind + m.act ? lp(m.Rw, m.Rs, ss(k2)) : lp(m.Rs, G_R, ss(k3));
    if (m.Lw) L = tt < m.wind ? lp(G_L, m.Lw, ss(k1)) : tt < m.wind + m.act ? lp(m.Lw, m.Ls, ss(k2)) : lp(m.Ls, G_L, ss(k3));
    tw = tt < m.wind ? m.tw[0] * ss(k1) : tt < m.wind + m.act ? m.tw[0] + (m.tw[1] - m.tw[0]) * ss(k2) : m.tw[1] * (1 - ss(k3));
    return { R, L, twist: tw };
  }
}

// ---------- goblins: camps + raids ---------------------------------------------------
// goblin arms by rank (reference art: spear + plank shield)
const GOB_WEAPONS = { scavenger: ['spear_shield', 'spear_shield', 'long_spear'], grunt: ['axe', 'double_axe', 'hammer', 'axe_shield'], raider: ['axe_shield', 'scythe'] };
const RANK = Object.fromEntries(GOBLIN_RANKS.map(r => [r.id, r]));
const SPAWNABLE = GOBLIN_RANKS.filter(r => r.enabled && !r.leaderOnly), LEADERS = GOBLIN_RANKS.filter(r => r.enabled && r.leaderOnly);

export class GoblinWorld {
  constructor(o) { Object.assign(this, o); this.gobs = []; this.npc = {}; this.raidActive = false; this.t = 0; this.hitstop = 0; this.player = null; this.camps = CAMPS.map(c => ({ ...c, provokedAt: 0, raidSent: false })); this.camps.forEach(c => this.buildCamp(c)); rebuildCol(); }
  distCam(f) { return Math.hypot(f.x - this.camera.position.x, f.z - this.camera.position.z); }
  spawn(rk, x, z, extra) {
    const name = GOBLIN_NAMES[(Math.random() * GOBLIN_NAMES.length) | 0];
    const wl = GOB_WEAPONS[rk.id] || GOB_WEAPONS.grunt, weapon = wl[Math.random() * wl.length | 0];
    const r = { id: 100 + this.gobs.length, name, cloth: '#3a2c1e', skinTint: rk.skin, hair: '#222', soldier: 1, noHelm: !rk.gear.helm, weapon, plank: 1, weaponScale: .85, scale: rk.scale };
    const c = new Char(this.base, this.scene, r, this.mats);
    const lbl = document.createElement('div'); lbl.className = 'lbl gob'; lbl.innerHTML = `<b>${rk.name}</b> ${name}<i><u></u></i>`; this.labels.appendChild(lbl);
    const g = { char: c, lbl, rk, name, team: 'gob', hp: rk.hp, maxHp: rk.hp, stam: 60, x, z, hd: rnd(0, 6.28), cd: rnd(.5, 1.5), strafe: Math.random() < .5 ? 1 : -1, dmgScale: (rk.dmg[0] + rk.dmg[1]) / 2 / 14, radius: .3 * rk.scale / .7, combat: false, ...extra };
    arm(g, weapon, 2 + rk.tier * 2 + Math.random() * 2 | 0); g.flank = (this.gobs.length % 5 - 2) * .7; g.reach = (MOVES[WEAPONS[weapon].combo[0]].range) * .85;
    g.onHit = (by) => { if (g.camp && by.isPlayer) this.provoke(g.camp); g.aggro = by; };
    g.onDown = (by) => { this.toast(`${by.isPlayer ? 'You' : (by.label || 'A defender')} cut down ${rk.name} ${name}.`); this.kills = (this.kills || 0) + 1; };
    this.gobs.push(g); return g;
  }
  buildCamp(c) {
    const y = this.heightAt(c.x, c.z), grp = new THREE.Group(); grp.position.set(c.x, y, c.z); this.scene.add(grp);
    const M = this.mats, hide = new THREE.MeshStandardMaterial({ color: '#5a4632', roughness: 1, map: M.clothTex, flatShading: true });
    for (let k = 0; k < 3; k++) { const a = k / 3 * 6.28 + .4, tent = new THREE.Mesh(new THREE.ConeGeometry(1.9, 3.2, 7, 1, true), hide); tent.position.set(Math.cos(a) * 6, 1.5, Math.sin(a) * 6); tent.rotation.z = rnd(-.08, .08); tent.castShadow = true; grp.add(tent); addStatic({ x: c.x + tent.position.x, z: c.z + tent.position.z, r: 1.7 });
      for (let p = 0; p < 3; p++) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 4, 4), M.woodDark); pole.position.copy(tent.position); pole.position.y = 2; pole.rotation.set(rnd(-.25, .25), 0, rnd(-.25, .25)); grp.add(pole); } }
    for (let k = 0; k < 2; k++) { const a = k * 3.14 + 1.6, tot = new THREE.Group(); tot.position.set(Math.cos(a) * 9, 0, Math.sin(a) * 9);
      { const pole = new THREE.Mesh(new THREE.CylinderGeometry(.14, .18, 3.4, 6), M.woodDark); pole.position.y = 1.7; pole.castShadow = true; tot.add(pole); }
      const sk = new THREE.Mesh(new THREE.SphereGeometry(.28, 8, 6), new THREE.MeshStandardMaterial({ color: '#cfc4a8', roughness: .8 })); sk.position.y = 3.5; sk.scale.set(1, .85, 1.15); tot.add(sk);
      const horns = new THREE.Mesh(new THREE.TorusGeometry(.4, .05, 4, 10, Math.PI), new THREE.MeshStandardMaterial({ color: '#8a7a60' })); horns.position.y = 3.65; tot.add(horns);
      addStatic({ x: c.x + tot.position.x, z: c.z + tot.position.z, r: .3 }); const rag = new THREE.Mesh(new THREE.PlaneGeometry(.5, .9), new THREE.MeshStandardMaterial({ color: '#6e1d1d', side: THREE.DoubleSide })); rag.position.set(.3, 2.7, 0); tot.add(rag); grp.add(tot); }
    for (let k = 0; k < 14; k++) { const a = k / 14 * 6.28, st = new THREE.Mesh(new THREE.ConeGeometry(.12, 1.6, 4), M.woodDark); st.position.set(Math.cos(a) * 11, .6, Math.sin(a) * 11); st.rotation.set(Math.sin(a) * .5, 0, -Math.cos(a) * .5); if (k % 5 !== 2) grp.add(st); }
    for (let k = 0; k < 5; k++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, 1.2, 5), M.woodDark); l.rotation.set(Math.PI / 2, k * 1.25, 0); l.position.y = .15; grp.add(l); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.8, .18, 5, 10), new THREE.MeshStandardMaterial({ color: '#4a4a46', roughness: 1 })); ring.rotation.x = Math.PI / 2; ring.position.y = .1; grp.add(ring);
    const fire = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); fire.position.y = .8; fire.scale.set(1.6, 2.2, 1); grp.add(fire); this.flames.push(fire);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(5, 20), new THREE.MeshBasicMaterial({ map: this.flameTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: .5 })); glow.rotation.x = -Math.PI / 2; glow.position.y = .06; grp.add(glow);
    c.glow = glow; c.ground = y;
    c.goblins.forEach((id, k) => { const a = k / c.goblins.length * 6.28; this.spawn(RANK[id], c.x + Math.cos(a) * 3.5, c.z + Math.sin(a) * 3.5, { camp: c, state: 'camp', home: [c.x + Math.cos(a) * 3.5, c.z + Math.sin(a) * 3.5] }); });
  }
  provoke(c) { if (!c.provokedAt) { c.provokedAt = this.t; this.toast(`The ${c.name} is roused! Goblins charge.`); this.fx.sfx('grunt', 0); } for (const g of this.gobs) if (g.camp === c && !g.down) g.aggro = this.player; }
  startRaid(origin) {
    if (this.raidActive) return this.toast('A raid is already under way.');
    const ox = origin?.x ?? 76, oz = origin?.z ?? 96, n = 4 + (Math.random() * 3 | 0), list = [];
    for (const L of LEADERS) if (Math.random() < L.spawnChance) list.push(L);
    while (list.length < n) list.push(SPAWNABLE[Math.random() * SPAWNABLE.length | 0]);
    list.forEach((rk, k) => this.spawn(rk, ox + rnd(-4, 4), oz + rnd(-4, 4), { state: 'raid' }));
    this.raidActive = true; this.kills = 0; this.wounded = []; setAlarm(this.sim, true); this.fx.sfx('horn', 0);
    const lead = list.find(r => r.leaderOnly);
    this.toast(`⚠ War horn! ${list.length} goblins march on the settlement${origin?.name ? ` from the ${origin.name}` : ''}${lead ? `, led by a ${lead.name}` : ''}.`);
  }
  humanFighter(i) { // soldier fighter proxy over sim arrays
    const s = this.sim; if (this.npc[i]) return this.npc[i];
    const f = this.npc[i] = { i, team: 'human', label: s.roster[i].name.split(' ')[0], stam: 60, maxHp: 100, cd: rnd(.3, 1), combat: true, radius: .32, dmgScale: 1 + s.skill[i] * .08,
      get x() { return s.x[i]; }, set x(v) { s.x[i] = v; }, get z() { return s.z[i]; }, set z(v) { s.z[i] = v; }, get hp() { return s.hp[i]; }, set hp(v) { s.hp[i] = v; }, get hd() { return s.heading[i]; }, set hd(v) { s.heading[i] = v; } };
    f.char = this.figs[i]; arm(f, s.weapon[i], s.prof[i][s.weapon[i]]); f.onDown = () => { this.wounded?.push(i); this.toast(`${s.roster[i].name} is wounded!`); };
    return f;
  }
  update(dt, t, playerF) {
    this.t = t; this.player = playerF; const s = this.sim;
    if (this.hitstop > 0) { this.hitstop -= dt; dt *= .15; }
    this.fx.update(dt);
    // camps: proximity provocation + delayed retaliation raid
    for (const c of this.camps) {
      if (playerF && !playerF.down && Math.hypot(playerF.x - c.x, playerF.z - c.z) < 15) this.provoke(c);
      if (c.provokedAt && !c.raidSent && t - c.provokedAt > 25 && !this.raidActive) { c.raidSent = true; this.startRaid(c); }
    }
    // defenders (raid) + player form the human side
    const humans = []; if (playerF && !playerF.down) humans.push(playerF);
    for (let i = 0; i < s.n; i++) { if (s.action[i] === A.FIGHT && i !== s.ctrl) { const f = this.humanFighter(i); if (s.hp[i] <= 0) f.down = f.down || t; humans.push(f); } else if (this.npc[i] && i !== s.ctrl) delete this.npc[i]; }
    const live = this.gobs.filter(g => !g.down && !g.fled);
    // soldier AI
    for (const f of humans) {
      if (f.isPlayer || f.down) continue; const px = f.x, pz = f.z;
      let best = null, bd = 1e9; for (const g of live) { const d = Math.hypot(g.x - f.x, g.z - f.z); if (d < bd) { bd = d; best = g; } }
      f.walk = 0;
      if (best && !f.move && !f.react) { f.hd = Math.atan2(best.x - f.x, best.z - f.z);
        if (bd > (WEAPONS[f.weapon]?.bow ? 14 : (MOVES[WEAPONS[f.weapon]?.combo[0]]?.range || 2) * .9)) { const sp = 3.6, [ux, uz] = steer(f.x, f.z, Math.sin(f.hd), Math.cos(f.hd), best.x, best.z); f.x += ux * sp * dt; f.z += uz * sp * dt; f.walk = sp; }
        else if ((f.cd -= dt) <= 0) { const ms = weaponMoves(f); startMove(f, ms[Math.random() * ms.length | 0]); f.cd = rnd(.9, 1.7); } }
      stepFighter(f, dt, live, this); resolve(f, .36, px, pz);
    }
    // goblin AI
    const morale = this.raidActive ? (this.kills || 0) / Math.max(1, this.gobs.filter(g => g.state === 'raid').length) : 0;
    for (const g of this.gobs) {
      g.yOff = this.heightAt(g.x, g.z); g.char.yOff = g.yOff;
      const camD = this.distCam(g), vis = camD < 130; g.char.setVisible(vis);
      if (g.down) { if (vis) { g.char.update(dt, g.x, g.z, g.hd, 'idle', 0, true, 0, poseOf(g)); if (!g.char.real) { g.char.g.rotation.z = Math.min(Math.PI / 2, (t - g.down) * 5); g.char.g.position.y = g.yOff + .15; } } g.lbl.style.display = 'none'; continue; }
      if (g.state === 'raid' && morale > .6 && !g.fled) { g.fled = true; }
      const gpx = g.x, gpz = g.z;
      // pick target
      let foe = null, fd = 1e9;
      if (g.aggro && !g.aggro.down) { foe = g.aggro; fd = Math.hypot(foe.x - g.x, foe.z - g.z); if (g.camp && Math.hypot(g.x - g.camp.x, g.z - g.camp.z) > 50) { g.aggro = null; foe = null; } }
      if (!foe && g.state === 'raid') for (const h of humans) { if (h.down) continue; const d = Math.hypot(h.x - g.x, h.z - g.z); if (d < fd && d < 14) { fd = d; foe = h; } }
      let tx = null, tz = null, sp = 0; g.combat = !!foe && fd < 6;
      if (g.fled) { tx = 85; tz = 115; foe = null; }
      else if (foe) { tx = foe.x; tz = foe.z; }
      else if (g.state === 'raid') { if (g.z > 58) { tx = 0; tz = 66; } else { tx = 27; tz = -18; } }
      else { const hm = g.home; if (Math.hypot(hm[0] - g.x, hm[1] - g.z) > 1) { tx = hm[0]; tz = hm[1]; } else { g.hd += Math.sin(t * .3 + g.x) * dt * .3; } }
      if (!g.move && !g.react && tx != null) {
        let dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz); g.hd = Math.atan2(dx, dz);
        if (foe && d >= g.reach && d < 8) { // flank: approach the foe from this goblin's own angle so packs surround
          const a = Math.atan2(g.x - foe.x, g.z - foe.z) + g.flank * Math.min(1, (d - g.reach) / 3); const fx = foe.x + Math.sin(a) * g.reach * .8, fz = foe.z + Math.cos(a) * g.reach * .8;
          dx = fx - g.x; dz = fz - g.z; const dd = Math.hypot(dx, dz) || 1; d = Math.max(d, g.reach + .01); tx = fx; tz = fz; dx = dx / dd * d; dz = dz / dd * d; }
        if (foe && d < g.reach) { // in range: circle, feint, then commit to a move from this weapon's moveset
          g.x += Math.cos(g.hd) * g.strafe * .9 * dt; g.z -= Math.sin(g.hd) * g.strafe * .9 * dt; if (Math.random() < dt * .4) g.strafe *= -1;
          if (d < 1.3) { g.x -= dx / d * dt; g.z -= dz / d * dt; }
          g.hd = Math.atan2(foe.x - g.x, foe.z - g.z); if ((g.cd -= dt) <= 0) { const ms = weaponMoves(g); startMove(g, ms[Math.random() * ms.length | 0]); g.cd = g.rk.atk + rnd(0, .7); }
        } else if (d > .6) { sp = g.rk.speed * (g.fled ? 1.3 : foe ? 1.15 : g.state === 'camp' ? .6 : 1); const [ux, uz] = steer(g.x, g.z, dx / d, dz / d, tx, tz); g.x += ux * sp * dt; g.z += uz * sp * dt; if (sp > .2) g.hd = Math.atan2(ux, uz); }
      }
      stepFighter(g, dt, humans, this); resolve(g, .32, gpx, gpz);
      if (g.fled && Math.hypot(g.x - 85, g.z - 115) < 4) g.gone = true;
      if (vis) g.char.update(dt, g.x, g.z, g.hd, sp > .2 ? 'walk' : 'idle', 0, true, sp, poseOf(g, t));
    }
    separate(humans.filter(h => !h.isPlayer).concat(live), .36);
    for (const g of this.gobs.filter(g => g.gone || (g.down && t - g.down > 10))) { g.char.dispose(this.scene); g.lbl.remove(); }
    this.gobs = this.gobs.filter(g => !(g.gone || (g.down && t - g.down > 10)));
    if (this.raidActive && !this.gobs.some(g => g.state === 'raid' && !g.down && !g.fled)) {
      this.raidActive = false; for (const i of this.wounded) { s.hp[i] = 30; s.reason[i] = 'Recovering from wounds'; }
      for (const k in this.npc) delete this.npc[k]; setAlarm(s, false);
      s.events.push(`Raid repelled: ${this.kills} goblins slain, ${this.wounded.length} defenders wounded.`);
    }
    for (const c of this.camps) c.glow.material.opacity = .35 + Math.sin(t * 9 + c.x) * .08;
  }
  labelsPos(camera, v, W, H) {
    for (const g of this.gobs) { if (g.down || !g.char.g.visible || this.distCam(g) > 45) { g.lbl.style.display = 'none'; continue; } v.set(g.x, g.yOff + 1.7 * g.rk.scale + .7, g.z).project(camera);
      g.lbl.style.display = v.z < 1 ? 'block' : 'none'; g.lbl.style.left = ((v.x + 1) / 2 * W) + 'px'; g.lbl.style.top = ((1 - v.y) / 2 * H) + 'px';
      g.lbl.querySelector('u').style.width = Math.max(0, g.hp / g.maxHp * 100) + '%'; }
  }
}
