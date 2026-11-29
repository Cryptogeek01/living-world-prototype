// Weapons: data-driven movesets, procedural low-poly meshes, per-NPC proficiency.
// Each weapon: combo (3 taps), heavy (hold), lunge (attack right after a dodge), alt (BASH button),
// speed / dmg multipliers, shield flag, two-handed flag. Moves live in WMOVES (merged into MOVES).
import * as THREE from 'three';

// arm keyframes in character space [right, up, forward] as [elbowDir, handDir]; L2 = left hand joins the shaft
const two = R => [[R[0][0] - .7, R[0][1], R[0][2] + .1], R[1]];
const K = {
  backR:  [[.8, .1, -.35], [.85, .25, -.5]],  sweepEndL: [[-.45, -.1, .8], [-.95, 0, .3]],   // wide horizontal R→L
  backL:  [[-.3, .15, .5], [-.9, .3, -.2]],   sweepEndR: [[.6, -.05, .7], [.95, .05, .2]],   // backswing L→R
  low:    [[.55, -.8, .1], [.3, -.95, .25]],  high: [[.25, .7, .7], [.1, .95, .35]],          // rising
  diagW:  [[.75, .55, -.2], [.55, .8, -.35]], diagS: [[-.25, -.45, .85], [-.75, -.6, .4]],    // diagonal down-cut
  ovW:    [[.4, .9, -.25], [0, 1, -.6]],      ovS: [[.1, -.35, 1], [0, -.85, .55]],           // overhead chop
  pokeW:  [[.45, -.45, -.65], [.05, 0, 1]],   pokeS: [[.05, -.05, 1], [0, .05, 1]],           // thrust
  hookW:  [[.2, .1, 1], [-.2, .2, 1]],        hookS: [[.7, -.2, .3], [.6, -.3, -.6]],         // reach out, pull back
  drawR:  [[.65, .15, -.55], [-.75, .05, .55]], drawL: [[-.05, .12, 1], [0, .12, 1]],
};
const mv = (name, o) => ({ name, react: 'flinch', lunge: .35, stam: 10, tw: [.4, -.4], clip: 'Slash', st: .45, ...o });
export const WMOVES = {
  // scythe — reaper: huge sweeps, rising reap, hook-and-pull, overhead execution, spinning reap
  reap:     mv('Reaping sweep',    { wind: .3,  act: .16, rec: .34, range: 3.1, arc: 220, dmg: 20, react: 'stagger', lunge: .3, stam: 14, Rw: K.backR, Rs: K.sweepEndL, two: 1, tw: [.8, -.9] }),
  reapB:    mv('Return sweep',     { wind: .24, act: .16, rec: .3,  range: 3.0, arc: 200, dmg: 18, Rw: K.backL, Rs: K.sweepEndR, two: 1, tw: [-.7, .8], clip: 'Slash2' }),
  reapRise: mv('Rising reap',      { wind: .26, act: .14, rec: .34, range: 2.9, arc: 120, dmg: 22, react: 'knockback', Rw: K.low, Rs: K.high, two: 1, clip: 'Slash2' }),
  reapHook: mv('Hook and pull',    { wind: .22, act: .14, rec: .38, range: 3.3, arc: 70,  dmg: 12, react: 'stagger', pull: 1, lunge: .1, Rw: K.hookW, Rs: K.hookS, two: 1, clip: 'Jab', st: .38 }),
  reaper:   mv('Executioner reap', { wind: .55, act: .16, rec: .5,  range: 3.3, arc: 70,  dmg: 42, react: 'knockback', lunge: .6, stam: 24, shake: .7, Rw: K.ovW, Rs: K.ovS, two: 1 }),
  reapSpin: mv('Whirling reap',    { wind: .16, act: .3,  rec: .4,  range: 3.0, arc: 360, dmg: 24, react: 'knockback', lunge: 1.2, stam: 18, Rw: K.backR, Rs: K.sweepEndL, two: 1, tw: [1.2, -1.4], spin: 1 }),
  // axes — chop, diagonal, rising, sweeps, hook (bearded axe pull); never thrust
  diag:     mv('Diagonal chop',    { wind: .22, act: .12, rec: .28, range: 2.0, arc: 110, dmg: 17, Rw: K.diagW, Rs: K.diagS }),
  rise:     mv('Rising swing',     { wind: .2,  act: .12, rec: .3,  range: 2.0, arc: 100, dmg: 16, react: 'stagger', Rw: K.low, Rs: K.high, clip: 'Slash2' }),
  sweep:    mv('Wide sweep',       { wind: .26, act: .14, rec: .32, range: 2.1, arc: 170, dmg: 18, Rw: K.backR, Rs: K.sweepEndL, tw: [.6, -.7] }),
  sweepB:   mv('Backswing',        { wind: .2,  act: .14, rec: .3,  range: 2.1, arc: 160, dmg: 17, Rw: K.backL, Rs: K.sweepEndR, tw: [-.6, .7], clip: 'Slash2' }),
  chop:     mv('Heavy chop',       { wind: .45, act: .14, rec: .45, range: 2.2, arc: 60,  dmg: 34, react: 'knockback', lunge: .55, stam: 22, shake: .6, Rw: K.ovW, Rs: K.ovS }),
  hook:     mv('Beard hook',       { wind: .2,  act: .12, rec: .34, range: 2.2, arc: 70,  dmg: 9,  react: 'stagger', pull: 1, lunge: .1, Rw: K.hookW, Rs: K.hookS, clip: 'Jab', st: .38 }),
  // double axe: same family, two-handed, heavier
  dSweep:   mv('Cleaving sweep',   { wind: .3,  act: .16, rec: .34, range: 2.4, arc: 190, dmg: 24, react: 'stagger', Rw: K.backR, Rs: K.sweepEndL, two: 1, tw: [.8, -.9] }),
  dSweepB:  mv('Return cleave',    { wind: .26, act: .16, rec: .32, range: 2.4, arc: 180, dmg: 22, Rw: K.backL, Rs: K.sweepEndR, two: 1, tw: [-.8, .9], clip: 'Slash2' }),
  dRise:    mv('Rising cleave',    { wind: .26, act: .14, rec: .34, range: 2.3, arc: 110, dmg: 24, react: 'knockback', Rw: K.low, Rs: K.high, two: 1, clip: 'Slash2' }),
  dChop:    mv('Skull splitter',   { wind: .55, act: .16, rec: .5,  range: 2.4, arc: 60,  dmg: 46, react: 'knockback', lunge: .6, stam: 26, shake: .8, Rw: K.ovW, Rs: K.ovS, two: 1 }),
  // spears — thrusts and sweeps
  jab1:     mv('Spear thrust',     { wind: .16, act: .1,  rec: .26, range: 3.0, arc: 30,  dmg: 15, lunge: .6, Rw: K.pokeW, Rs: K.pokeS, clip: 'Thrust', st: .4, tw: [.3, -.3] }),
  jab2:     mv('Double thrust',    { wind: .12, act: .1,  rec: .26, range: 3.0, arc: 30,  dmg: 14, lunge: .5, Rw: K.pokeW, Rs: K.pokeS, clip: 'Thrust2', st: .4, tw: [.3, -.3] }),
  spSweep:  mv('Shaft sweep',      { wind: .24, act: .14, rec: .3,  range: 3.0, arc: 160, dmg: 13, react: 'stagger', Rw: K.backR, Rs: K.sweepEndL, two: 1 }),
  pierce:   mv('Piercing lunge',   { wind: .36, act: .12, rec: .4,  range: 3.6, arc: 25,  dmg: 32, react: 'knockback', lunge: 1.4, stam: 20, shake: .5, Rw: K.pokeW, Rs: K.pokeS, two: 1, clip: 'Thrust', st: .4 }),
  ljab1:    mv('Long thrust',      { wind: .2,  act: .1,  rec: .3,  range: 3.8, arc: 22,  dmg: 17, lunge: .5, Rw: K.pokeW, Rs: K.pokeS, two: 1, clip: 'Thrust', st: .4 }),
  ljab2:    mv('Follow thrust',    { wind: .16, act: .1,  rec: .3,  range: 3.8, arc: 22,  dmg: 16, lunge: .5, Rw: K.pokeW, Rs: K.pokeS, two: 1, clip: 'Thrust2', st: .4 }),
  lSweep:   mv('Long sweep',       { wind: .3,  act: .16, rec: .34, range: 3.7, arc: 170, dmg: 14, react: 'stagger', Rw: K.backR, Rs: K.sweepEndL, two: 1 }),
  butt:     mv('Butt strike',      { wind: .14, act: .1,  rec: .28, range: 1.6, arc: 70,  dmg: 8,  react: 'knockback', lunge: .7, unblockable: true, Rw: K.hookS, Rs: K.pokeS, two: 1, clip: 'Jab', st: .38 }),
  // hammer — slow, heavy, staggering
  hSwing:   mv('Hammer swing',     { wind: .36, act: .14, rec: .4,  range: 2.1, arc: 140, dmg: 24, react: 'stagger', stam: 14, shake: .35, Rw: K.backR, Rs: K.sweepEndL, two: 1, tw: [.7, -.8] }),
  hRise:    mv('Uppercut',         { wind: .34, act: .14, rec: .42, range: 2.0, arc: 90,  dmg: 26, react: 'knockback', stam: 14, shake: .4, Rw: K.low, Rs: K.high, two: 1, clip: 'Slash2' }),
  hDiag:    mv('Crushing blow',    { wind: .38, act: .14, rec: .42, range: 2.1, arc: 100, dmg: 28, react: 'stagger', stam: 16, shake: .45, Rw: K.diagW, Rs: K.diagS, two: 1 }),
  smash:    mv('Earth-shaker',     { wind: .7,  act: .16, rec: .6,  range: 2.4, arc: 90,  dmg: 55, react: 'knockback', lunge: .5, stam: 30, shake: 1, Rw: K.ovW, Rs: K.ovS, two: 1, quake: 1 }),
  // bow
  shoot:    mv('Loose arrow',      { wind: .5,  act: .05, rec: .25, range: 22,  arc: 14,  dmg: 16, lunge: 0, stam: 6, Rw: K.drawR, Rs: K.drawR, Lw: K.drawL, Ls: K.drawL, clip: 'SwordIdle', st: .5, ranged: 1, tw: [0, 0] }),
  aimed:    mv('Aimed shot',       { wind: 1.0, act: .05, rec: .3,  range: 30,  arc: 8,   dmg: 38, react: 'stagger', lunge: 0, stam: 12, Rw: K.drawR, Rs: K.drawR, Lw: K.drawL, Ls: K.drawL, clip: 'SwordIdle', st: .5, ranged: 1, tw: [0, 0] }),
};
for (const m of Object.values(WMOVES)) if (m.two) { m.Lw = two(m.Rw); m.Ls = two(m.Rs); }

export const WEAPONS = {
  scythe:       { name: 'Scythe',         combo: ['reap', 'reapB', 'reapRise'], heavy: 'reaper', lunge: 'reapSpin', alt: 'reapHook', speed: .95, dmg: 1.1, two: 1 },
  sword_shield: { name: 'Sword & shield', combo: ['slash', 'backhand', 'thrust'], heavy: 'overhead', lunge: 'lunge', alt: 'bash', speed: 1.05, dmg: 1, shield: 1 },
  axe:          { name: 'Axe',            combo: ['diag', 'rise', 'sweep'], heavy: 'chop', lunge: 'sweepB', alt: 'hook', speed: 1.05, dmg: 1.05 },
  axe_shield:   { name: 'Axe & shield',   combo: ['diag', 'sweepB', 'rise'], heavy: 'chop', lunge: 'sweep', alt: 'bash', speed: 1, dmg: 1, shield: 1 },
  double_axe:   { name: 'Double axe',     combo: ['dSweep', 'dSweepB', 'dRise'], heavy: 'dChop', lunge: 'dSweep', alt: 'hook', speed: .85, dmg: 1.15, two: 1 },
  spear_shield: { name: 'Spear & shield', combo: ['jab1', 'jab2', 'spSweep'], heavy: 'pierce', lunge: 'pierce', alt: 'bash', speed: 1.05, dmg: .95, shield: 1 },
  long_spear:   { name: 'Long spear',     combo: ['ljab1', 'ljab2', 'lSweep'], heavy: 'pierce', lunge: 'pierce', alt: 'butt', speed: 1, dmg: 1, two: 1 },
  hammer:       { name: 'War hammer',     combo: ['hSwing', 'hDiag', 'hRise'], heavy: 'smash', lunge: 'hSwing', alt: 'butt', speed: .8, dmg: 1.2, two: 1 },
  bow:          { name: 'Bow',            combo: ['shoot', 'shoot', 'shoot'], heavy: 'aimed', lunge: 'shoot', alt: 'butt', speed: 1, dmg: 1, bow: 1 },
};
export const WEAPON_IDS = Object.keys(WEAPONS);
// proficiency 0..10 per weapon → speed ×(0.82..1.12), damage ×(0.75..1.25)
export const profSpeed = l => .82 + l * .03, profDmg = l => .75 + l * .05;
export function makeProf(r, skill, main) {
  let h = 0; for (const c of r.name) h = (h * 31 + c.charCodeAt(0)) >>> 0; const rnd = () => ((h = (h * 1103515245 + 12345) >>> 0) / 4294967296);
  const base = Math.min(6, 1 + skill * 1.2), p = {};
  for (const w of WEAPON_IDS) p[w] = Math.max(0, Math.min(10, Math.round(base * (.3 + rnd() * .7))));
  p[main] = Math.min(10, Math.round(base + 3 + rnd() * 2)); return p;
}
export function defaultWeapon(r) {
  if (r.bow || r.name.startsWith('Eveline') || r.name.startsWith('Roran')) return 'bow';
  if (r.weapon) return r.weapon; if (!r.soldier) return 'axe';
  return ['sword_shield', 'spear_shield', 'long_spear', 'axe_shield', 'double_axe', 'hammer', 'sword_shield', 'scythe'][r.id % 8];
}

// ---- procedural low-poly meshes. Local +Y = forearm→hand direction; grip at origin ----
const M = {
  steel: new THREE.MeshStandardMaterial({ color: '#7a8088', metalness: .85, roughness: .38 }),
  dark: new THREE.MeshStandardMaterial({ color: '#34373b', metalness: .75, roughness: .5 }),
  wood: new THREE.MeshStandardMaterial({ color: '#5b412a', roughness: .85 }),
  plank: new THREE.MeshStandardMaterial({ color: '#6b5236', roughness: .95 }),
};
const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; return o; };
const shaft = (len, from, r = .022) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), M.wood); o.position.y = from + len / 2; o.castShadow = true; return o; };
export function weaponMesh(id) {
  const g = new THREE.Group();
  if (id === 'scythe') {
    g.add(shaft(1.95, -.55, .024));
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(.45, .2, .95, -.18); sh.quadraticCurveTo(.5, .05, 0, -.09); sh.lineTo(0, 0);
    const bl = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .012, bevelEnabled: false }), M.steel); bl.position.set(0, 1.38, 0); bl.castShadow = true; g.add(bl);
    g.add(box(.07, .1, .05, M.dark, 0, 1.36, 0)); g.add(box(.22, .03, .03, M.wood, .1, .35, 0)); // collar + nib grip
  } else if (id === 'axe' || id === 'axe_shield') { g.add(shaft(.8, -.12)); g.add(box(.2, .16, .02, M.steel, .1, .6, 0)); g.add(box(.05, .08, .05, M.dark, 0, .6, 0)); }
  else if (id === 'double_axe') { g.add(shaft(1.3, -.45, .026)); for (const s of [-1, 1]) g.add(box(.26, .26, .02, M.steel, s * .14, .72, 0)); g.add(box(.06, .12, .06, M.dark, 0, .72, 0)); }
  else if (id === 'spear_shield' || id === 'long_spear') { const L = id === 'long_spear' ? 2.4 : 1.8; g.add(shaft(L, -.5)); const tip = new THREE.Mesh(new THREE.ConeGeometry(.04, .28, 4), M.steel); tip.position.y = L - .5 + .14; g.add(tip); }
  else if (id === 'hammer') { g.add(shaft(1.2, -.4, .026)); g.add(box(.32, .16, .16, M.dark, 0, .76, 0)); g.add(box(.06, .3, .06, M.dark, -.2, .76, 0)); }
  else if (id === 'sword_shield') { g.add(box(.045, .85, .012, M.steel, 0, .55, 0)); g.add(box(.2, .035, .035, M.dark, 0, .12, 0)); }
  return g;
}
export function plankShield() { const g = new THREE.Group(); for (let i = 0; i < 4; i++) g.add(box(.16, .62, .035, M.plank, -.24 + i * .16, (i % 2) * .03, 0)); g.add(box(.62, .06, .05, M.wood, 0, .15, .02), box(.62, .06, .05, M.wood, 0, -.15, .02)); return g; }

// ---- civilian work tools (held like weapons: local +Y along forearm→hand, grip at origin) ----
export function toolMesh(id) {
  const g = new THREE.Group();
  if (id === 'hoe') { g.add(shaft(1.5, -.6)); g.add(box(.2, .03, .12, M.dark, 0, .88, .05)); }
  else if (id === 'ladle') { g.add(shaft(.5, -.05, .012)); const c = new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.wood); c.position.y = .46; g.add(c); }
  else if (id === 'smith') { g.add(shaft(.45, -.08, .016)); g.add(box(.14, .07, .07, M.dark, 0, .36, 0)); }
  else if (id === 'axe') { g.add(shaft(.8, -.12)); g.add(box(.18, .14, .02, M.steel, .09, .6, 0)); }
  else if (id === 'bucket') { const b = new THREE.Mesh(new THREE.CylinderGeometry(.13, .1, .24, 10, 1, true), M.plank); b.position.y = -.2; b.material.side = THREE.DoubleSide; g.add(b); }
  else if (id === 'basket') { const b = new THREE.Mesh(new THREE.CylinderGeometry(.2, .15, .16, 10), new THREE.MeshStandardMaterial({ color: '#a8854a', roughness: 1 })); b.position.y = -.1; g.add(b); const fr = new THREE.Mesh(new THREE.SphereGeometry(.07, 6, 4), new THREE.MeshStandardMaterial({ color: '#9a2a1a' })); fr.position.set(.05, 0, 0); g.add(fr); }
  else if (id === 'scroll') { const s = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .3, 6), new THREE.MeshStandardMaterial({ color: '#e6dcc0' })); s.rotation.z = Math.PI / 2; s.position.y = .05; g.add(s); }
  else if (id === 'bag') { g.add(box(.2, .22, .1, new THREE.MeshStandardMaterial({ color: '#5a4030', roughness: 1 }), 0, -.15, 0)); }
  return g;
}
