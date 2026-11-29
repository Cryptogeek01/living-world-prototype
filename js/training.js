// Varied, desynchronised yard training: paired sparring (attack → block → riposte), dummy combos with
// each soldier's own weapon, shield-wall holds with bashes, archery, kneeling blade work, rest breaks.
// Drives the same move data / clips as real combat through fake fighter state fed to poseOf().
import { MOVES, REACT, poseOf } from './combat.js';
import { WEAPONS, profSpeed } from './weapons.js';
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
const S = [], P = new Map();
const W = (sim, i) => WEAPONS[sim.weapon[i]] || WEAPONS.sword_shield;
const speedOf = (sim, i) => W(sim, i).speed * profSpeed(sim.prof[i][sim.weapon[i]]) * rnd(.88, 1.12);
function ft(i) { return S[i] || (S[i] = { act: null, until: 0, gap: rnd(0, 2), f: { combat: true, move: null, blocking: false, react: null }, k: 0, sp: 1, seq: [] }); }
function start(f, id, sp) { const m = MOVES[id]; if (m) f.move = { id, m, t: 0, sp }; }
function tick(f, dt) {
  if (f.move) { f.move.t += dt * f.move.sp; const m = f.move.m; if (f.move.t >= m.wind + m.act + m.rec) { f.move = null; return true; } }
  if (f.react) { f.react.t += dt; if (f.react.t >= REACT[f.react.type].dur) f.react = null; }
  return false;
}
// paired sparring — call once per frame before drawing NPCs
export function updatePairs(sim, dt, fx, camPos, TRAIN) {
  for (let k = 0; k < sim.slots.length; k++) {
    const sl = sim.slots[k]; if (sl.kind !== 'pairA') continue;
    const a = sl.occ, b = sim.slots[k + 1]?.occ; const ok = a >= 0 && b >= 0 && [a, b].every(i => sim.phase[i] === 1 && sim.action[i] === TRAIN);
    if (!ok) { P.delete(k); continue; }
    let p = P.get(k); if (!p) P.set(k, p = { who: [a, b], fa: { combat: true }, fb: { combat: true }, att: Math.random() < .5 ? 0 : 1, gap: rnd(.3, 1.5), n: 0 });
    const F = [p.fa, p.fb], A = F[p.att], D = F[1 - p.att], ai = p.who[p.att], di = p.who[1 - p.att];
    const ended = tick(A, dt); tick(D, dt);
    if (A.move) { const m = A.move.m, tt = A.move.t;
      if (!A.move.res && tt >= m.wind) { A.move.res = 1; // resolve the exchange at the hit frame
        const mx = (sim.x[ai] + sim.x[di]) / 2, mz = (sim.z[ai] + sim.z[di]) / 2, dist = Math.hypot(mx - camPos.x, mz - camPos.z);
        if (D.blocking) { fx.burst(mx, 1.3, mz, 8, [1, .75, .35], 4); fx.sfx('clang', dist); } else { D.react = { type: 'flinch', t: 0 }; fx.sfx('hit', dist + 6); } }
      D.blocking = !D.react && A.move && tt > m.wind * .35 && tt < m.wind + m.act + .1 && A.move.willBlock; }
    else D.blocking = false;
    if (ended) { p.n++; if (Math.random() < .6) { p.att = 1 - p.att; p.gap = rnd(.08, .3); } else p.gap = rnd(.2, .55); if (p.n % (3 + (k % 3)) === 0) p.gap = rnd(1.4, 3.2); }
    if (!A.move && !ended && (p.gap -= dt) <= 0) { const w = W(sim, ai); start(A, Math.random() < .8 ? pick(w.combo) : w.heavy, speedOf(sim, ai)); if (A.move) A.move.willBlock = Math.random() < .78; }
  }
}
// per-NPC training pose; returns { ov, hd } or null (use legacy behaviour)
export function trainPose(sim, i, dt, slot) {
  const w = W(sim, i);
  if (slot && (slot.kind === 'pairA' || slot.kind === 'pairB')) { const p = P.get(slot.kind === 'pairA' ? sim.slot[i] : sim.slot[i] - 1); if (p) { const f = p.who[0] === i ? p.fa : p.fb; return { ov: poseOf(f) || { clip: 'SwordIdle', ow: .3 }, hd: slot.h }; } }
  if (slot && slot.kind === 'inst') return null;
  const s = ft(i), f = s.f, now = performance.now() / 1000;
  if (!s.act || now > s.until) { // pick a new activity (weighted, never all the same)
    const acts = w.bow ? ['archery', 'archery', 'archery', 'rest'] : ['dummy', 'dummy', 'dummy', w.shield ? 'wall' : 'dummy', 'sharpen', 'rest', 'gear'];
    s.act = pick(acts); s.until = now + rnd(10, 28); s.gap = rnd(0, 1.2); s.seq = []; f.move = null; f.blocking = false; s.sp = speedOf(sim, i);
  }
  const hd = slot ? slot.h : null;
  if (s.act === 'rest') return { ov: { clip: i % 2 ? 'Talk' : 'Idle', ow: 0 }, hd };
  if (s.act === 'sharpen') return { ov: { clip: 'Hammer', ow: 0 }, hd };
  if (s.act === 'gear') return { ov: { clip: 'PickUp', ow: 0 }, hd };
  const ended = tick(f, dt);
  if (s.act === 'wall') { // shield wall: hold guard, step-bash on a beat
    if (ended) s.gap = rnd(2, 4.5); f.blocking = !f.move;
    if (!f.move && (s.gap -= dt) <= 0) start(f, w.alt, s.sp);
    return { ov: poseOf(f), hd };
  }
  if (ended) s.gap = s.seq.length ? rnd(.12, .35) : rnd(.9, 2.6);
  if (!f.move && (s.gap -= dt) <= 0) {
    if (!s.seq.length) s.seq = s.act === 'archery' ? [Math.random() < .3 ? w.heavy : w.combo[0]] : w.combo.slice(0, 1 + (Math.random() * 3 | 0)).concat(Math.random() < .3 ? [w.heavy] : []);
    start(f, s.seq.shift(), s.sp);
  }
  return { ov: poseOf(f) || { clip: w.bow ? 'Idle' : 'SwordIdle', ow: .3 }, hd: s.act === 'archery' ? Math.PI : hd };
}
