// Pure-data simulation (no rendering). Struct-of-arrays so it scales to thousands of
// entities; decisions are utility-scored and staggered, never hour-by-hour scripts (v2 §C).
import { setDynamic, steer, resolve } from './collide.js';
import { defaultWeapon, makeProf } from './weapons.js';
import { BUILDINGS, WALL_R, BUILD_TYPES, YARD_SLOTS } from './data.js';

export const A = { IDLE:0, WORK:1, EAT:2, REST:3, SOCIAL:4, TRAIN:5, PATROL:6, BUILD:7, FIGHT:8, SHELTER:9 };
export const A_NAME = ['Idle','Working','Eating','Resting','Socialising','Training','Patrolling','Building','Fighting','Sheltering'];
const OPEN = new Set(['yard','range','farm','market','well']);
const SOLID = new Set(['house','hall','keep','forge','storage','barracks','lookout','well']);

export function createSim(roster) {
  const n = roster.length, F = () => new Float32Array(n);
  const s = {
    n, roster, time: 6.5 * 60, // game minutes since day 0 00:00
    res: { wood: 60, stone: 40, food: 80 },
    x: F(), z: F(), vx: F(), vz: F(), heading: F(), speed: F(),
    hunger: F(), fatigue: F(), social: F(), skill: F(),
    action: new Int8Array(n), phase: new Int8Array(n), tx: F(), tz: F(),
    actEnd: new Float64Array(n), pause: new Float64Array(n), nextThink: new Float64Array(n), wp: new Int16Array(n),
    target: new Array(n).fill(null), reason: new Array(n).fill(''), order: new Array(n).fill(null),
    buildings: BUILDINGS.map(b => ({ ...b })), sites: [], obstacles: [], events: [],
    ctrl: -1, alarm: false, hp: new Float32Array(n).fill(100), grid: new Map(), slot: new Int16Array(n).fill(-1), slots: YARD_SLOTS.map(o => ({ ...o, occ: -1 })),
  };
  s.byId = Object.fromEntries(s.buildings.map(b => [b.id, b]));
  s.weapon = roster.map(r => defaultWeapon(r)); s.prof = roster.map((r, i) => makeProf(r, r.captain ? 4 : r.soldier ? 2.2 : r.age > 50 ? 1 : .5, s.weapon[i]));
  rebuildObstacles(s);
  for (let i = 0; i < n; i++) {
    const h = s.byId[roster[i].home], p = doorPoint(h);
    s.x[i] = p[0] + (Math.random() - .5) * 4; s.z[i] = p[1] + Math.random() * 2;
    s.hunger[i] = Math.random() * .4; s.fatigue[i] = Math.random() * .3; s.social[i] = Math.random() * .5;
    s.speed[i] = (roster[i].age > 60 ? 1.7 : roster[i].child ? 2.6 : 2.3) * (0.9 + Math.random() * .2);
    s.nextThink[i] = s.time + i * 0.5; s.phase[i] = 2; // stagger; decide on first tick
  }
  return s;
}

export function rebuildObstacles(s) {
  s.obstacles = s.buildings.filter(b => SOLID.has(b.type)).map(b => ({ x: b.x, z: b.z, r: Math.max(b.w, b.d) * 0.55 }));
  for (const st of s.sites) s.obstacles.push({ x: st.x, z: st.z, r: Math.max(st.w, st.d) * 0.45 });
  // solid footprints (boxes) + yard/range rail fences (long sides only; short sides stay open)
  const solid = [];
  for (const b of s.buildings) {
    if (b.type === 'well') solid.push({ x: b.x, z: b.z, r: 1.4 });
    else if (b.type === 'gate') continue;
    else if (SOLID.has(b.type)) solid.push({ x: b.x, z: b.z, hw: b.w / 2, hd: b.d / 2 });
    else if (b.type === 'yard' || b.type === 'range') for (const sz of [-1, 1]) for (const sx of [-1, 1]) solid.push({ x: b.x + sx * (b.w / 4 + .9), z: b.z + sz * b.d / 2, hw: b.w / 4 - .9, hd: .12 }); // 3.6m gate gap mid-rail
  }
  for (const st of s.sites) solid.push({ x: st.x, z: st.z, hw: st.w / 2, hd: st.d / 2 });
  setDynamic(solid);
}

function doorPoint(b) {
  if (OPEN.has(b.type)) return [b.x + (Math.random() - .5) * b.w * .7, b.z + (Math.random() - .5) * b.d * .7 + (b.type === 'well' ? 3 : 0)];
  if (b.type === 'gate') return [b.x + (Math.random() - .5) * 6, b.z - 5];
  return [b.x + (Math.random() - .5) * b.w * .5, b.z + b.d / 2 + 1.6];
}

export const hourOf = t => (t / 60) % 24;
const dayFactor = h => (h > 6 && h < 19 ? 1 : h > 5 && h < 21 ? 0.4 : 0.05);

// ---- Decision: score every feasible action; pick best with hysteresis -------------
function think(s, i) {
  const r = s.roster[i], h = hourOf(s.time), df = dayFactor(h), o = s.order[i];
  const hu = s.hunger[i], fa = s.fatigue[i], so = s.social[i];
  const meal = (h > 6.5 && h < 8.5) || (h > 11.5 && h < 13.5) || (h > 18 && h < 20) ? 0.25 : 0;
  const cands = [
    [A.EAT, hu * hu * 1.7 + meal * hu * 2 - (s.res.food <= 0 ? 9 : 0), hu > .6 ? 'Hungry' : meal ? 'Mealtime and a little hungry' : 'Snacking'],
    [A.REST, fa * fa * 1.6 + (h >= 21.5 || h < 5 ? 0.75 : 0), fa > .6 ? 'Exhausted' : h >= 21.5 || h < 5 ? 'Night has fallen' : 'Needs rest'],
    [A.SOCIAL, so * 0.75 + (h > 17 && h < 21.5 ? 0.15 : 0), 'Wants company'],
    [A.WORK, 0.6 * df * (1 - fa * .5), r.child ? 'Lessons are on' : `Duty: ${r.role.toLowerCase()}`],
  ];
  if (r.soldier) cands.push([A.TRAIN, 0.35 * df * (1 - fa), 'Keeping skills sharp']);
  if (r.builder && s.sites.length) cands.push([A.BUILD, 1.05 * Math.max(df, .5) * (1 - fa * .4), 'A construction site needs hands']);
  if (o?.type === 'train') cands.push([A.TRAIN, 1.3 - fa * .6, 'Ordered to train']);
  if (o?.type === 'patrol') cands.push([A.PATROL, 1.15 * Math.max(df, .7) - fa * .5, 'Ordered to patrol']);
  if (s.alarm) cands.push(r.soldier && s.hp[i] > 0 ? [A.FIGHT, 9, 'Raid! Defending the settlement'] : [A.SHELTER, 9, 'Raid! Running for the keep']);
  let best = null, bs = -1e9;
  for (const c of cands) {
    let sc = c[1] + Math.random() * 0.05;
    if (c[0] === s.action[i]) sc += 0.15; // hysteresis — avoid jitter
    if (sc > bs) { bs = sc; best = c; }
  }
  if (best[0] !== s.action[i] || s.phase[i] === 2) start(s, i, best[0], best[2]);
  s.nextThink[i] = s.time + 10 + Math.random() * 8;
}

function start(s, i, act, why) {
  const r = s.roster[i];
  if (s.slot[i] >= 0) { s.slots[s.slot[i]].occ = -1; s.slot[i] = -1; }
  if (act === A.WORK && r.work === 'yard') { act = A.TRAIN; why = r.captain ? 'Duty: drilling the company' : 'Duty: company drill'; }
  s.action[i] = act; s.phase[i] = 0; s.reason[i] = why;
  let b, p, dur = 60 + Math.random() * 60;
  switch (act) {
    case A.WORK: b = s.byId[r.work]; break;
    case A.EAT: b = near(s, i, s.byId.kitchen, s.byId.market); break;
    case A.REST: b = s.byId[r.home]; dur = 90 + Math.random() * 120; break;
    case A.SOCIAL: b = Math.random() < .5 ? s.byId.well : s.byId.market; dur = 40 + Math.random() * 40; break;
    case A.TRAIN: b = r.name.startsWith('Eveline') ? s.byId.range : s.byId.yard; dur = s.order[i]?.type === 'train' ? 120 : 75; break;
    case A.PATROL: { const rt = s.order[i].route; s.pause[i] = 0; s.wp[i] = nearestWp(s, i, rt); p = jitter(rt[s.wp[i]], 1.5); dur = 240; break; }
    case A.SHELTER: b = s.byId.keep; dur = 600; break;
    case A.FIGHT: p = [s.x[i], s.z[i]]; dur = 9999; break;
    case A.BUILD: { const st = s.sites[0]; p = [st.x + (Math.random() - .5) * st.w, st.z + st.d / 2 + 1]; b = null; break; }
  }
  if (act === A.TRAIN && b === s.byId.yard) { // take a formation slot: instructor, sparring pair, or drill line
    let k = -1;
    if (r.captain && s.slots[0].occ < 0) k = 0;
    else k = s.slots.findIndex((o, j) => j > 0 && o.occ < 0);
    if (k >= 0) { s.slots[k].occ = i; s.slot[i] = k; p = [s.slots[k].x, s.slots[k].z]; }
  }
  if (!p) p = doorPoint(b);
  s.target[i] = b ? b.name : act === A.BUILD ? 'construction site' : 'patrol route';
  s.tx[i] = p[0]; s.tz[i] = p[1]; s.actEnd[i] = dur;
}
const near = (s, i, a, b) => (d2(s, i, a) < d2(s, i, b) ? a : b);
const d2 = (s, i, b) => (s.x[i] - b.x) ** 2 + (s.z[i] - b.z) ** 2;
const jitter = (p, k) => [p[0] + (Math.random() - .5) * k, p[1] + (Math.random() - .5) * k];
function nearestWp(s, i, rt) { let k = 0, m = 1e9; rt.forEach((p, j) => { const d = (s.x[i] - p[0]) ** 2 + (s.z[i] - p[1]) ** 2; if (d < m) { m = d; k = j; } }); return k; }

// ---- Tick: needs, steering, performing --------------------------------------------
export function step(s, dtReal, gameMinPerSec) {
  const dm = dtReal * gameMinPerSec, dh = dm / 60; s.time += dm;
  // spatial hash for separation (cell 4u) — O(n) at scale
  const g = s.grid; g.clear();
  for (let i = 0; i < s.n; i++) { const k = ((s.x[i] / 4) | 0) * 1000 + ((s.z[i] / 4) | 0); (g.get(k) || g.set(k, []).get(k)).push(i); }
  for (let i = 0; i < s.n; i++) {
    const act = s.action[i];
    s.hunger[i] = clamp(s.hunger[i] + dh * 0.07); s.social[i] = clamp(s.social[i] + dh * 0.04);
    s.fatigue[i] = clamp(s.fatigue[i] + dh * (act === A.REST && s.phase[i] === 1 ? -0.22 : act === A.TRAIN || act === A.PATROL || act === A.BUILD ? 0.07 : 0.035));
    if (i === s.ctrl || (act === A.FIGHT && s.alarm)) continue; // combat module drives movement
    if (s.time >= s.nextThink[i] && s.phase[i] !== 1) think(s, i);
    if (s.phase[i] === 0) moveTo(s, i, dtReal, gameMinPerSec);
    else if (s.phase[i] === 1) perform(s, i, dm, dh);
    else think(s, i);
  }
}

const _p = { x: 0, z: 0 };
function play(s, i) { // children: chase each other / dart about near their spot
  const r = s.roster[i], b = s.byId[r.work] || s.byId.well; let tx = b.x + (Math.random() - .5) * 14, tz = b.z + 3 + (Math.random() - .5) * 10;
  const mates = []; for (let j = 0; j < s.n; j++) if (j !== i && s.roster[j].child && s.action[j] === A.WORK) mates.push(j);
  if (mates.length && Math.random() < .6) { const j = mates[Math.random() * mates.length | 0]; tx = s.x[j] + (Math.random() - .5) * 2; tz = s.z[j] + (Math.random() - .5) * 2; }
  s.tx[i] = tx; s.tz[i] = tz; s.phase[i] = 0; s.speed[i] = 3.4 + Math.random() * 1.2;
}
function moveTo(s, i, dt, gm) {
  let dx = s.tx[i] - s.x[i], dz = s.tz[i] - s.z[i]; const dist = Math.hypot(dx, dz);
  const sp = s.speed[i] * Math.min(3, Math.max(1, gm / 2)) ;
  if (dist < 0.7) { if (s.roster[i].child && s.action[i] === A.WORK && s.roster[i].work === 'well' && Math.random() < .92) { play(s, i); return; } s.phase[i] = 1; s.vx[i] = s.vz[i] = 0; s.actEnd[i] += s.time; return; }
  dx /= dist; dz /= dist; let [fx, fz] = steer(s.x[i], s.z[i], dx, dz, s.tx[i], s.tz[i], i % 2 ? 1 : -1);
  const k = ((s.x[i] / 4) | 0) * 1000 + ((s.z[i] / 4) | 0);
  for (const kk of [k, k + 1, k - 1, k + 1000, k - 1000]) for (const j of s.grid.get(kk) || []) {
    if (j === i) continue; const ox = s.x[i] - s.x[j], oz = s.z[i] - s.z[j], d = ox * ox + oz * oz;
    if (d < 1.2 && d > 1e-4) { fx += ox / d * .25; fz += oz / d * .25; }
  }
  const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
  s.vx[i] += (fx * sp - s.vx[i]) * Math.min(1, dt * 6); s.vz[i] += (fz * sp - s.vz[i]) * Math.min(1, dt * 6);
  const px = s.x[i], pz = s.z[i]; s.x[i] += s.vx[i] * dt; s.z[i] += s.vz[i] * dt;
  _p.x = s.x[i]; _p.z = s.z[i]; resolve(_p, .35, px, pz); s.x[i] = _p.x; s.z[i] = _p.z;
  for (const kk of [k, k + 1, k - 1, k + 1000, k - 1000]) for (const j of s.grid.get(kk) || []) { // hard radius separation
    if (j === i) continue; const ox = s.x[i] - s.x[j], oz = s.z[i] - s.z[j], d = Math.hypot(ox, oz);
    if (d < .7 && d > 1e-3) { const p = (.7 - d) / 2; s.x[i] += ox / d * p; s.z[i] += oz / d * p; if (s.phase[j] === 0 && j !== s.ctrl) { s.x[j] -= ox / d * p; s.z[j] -= oz / d * p; } }
  }
  const rr = Math.hypot(s.x[i], s.z[i]); // stay inside palisade except through gate
  if (rr > WALL_R - 1.5 && Math.abs(s.x[i]) > 5) { s.x[i] *= (WALL_R - 1.5) / rr; s.z[i] *= (WALL_R - 1.5) / rr; }
  s.heading[i] = Math.atan2(s.vx[i], s.vz[i]);
}

function perform(s, i, dm, dh) {
  const act = s.action[i], r = s.roster[i];
  if (act === A.EAT) { s.hunger[i] = clamp(s.hunger[i] - dh * 1.4); s.res.food = Math.max(0, s.res.food - dh * 0.6); }
  else if (act === A.SOCIAL) s.social[i] = clamp(s.social[i] - dh * 0.8);
  else if (act === A.WORK) { if (r.work === 'farms') s.res.food += dh * 1.2; if (r.builder) { s.res.wood += dh * 1.6; s.res.stone += dh * 0.9; } s.social[i] = clamp(s.social[i] - dh * .1); }
  else if (act === A.TRAIN) { s.skill[i] += dh * (s.order[i] ? 0.6 : 0.3); const w = s.weapon[i]; s.prof[i][w] = Math.min(10, s.prof[i][w] + dh * .05); }
  else if (act === A.BUILD) {
    const st = s.sites[0];
    if (!st) { s.phase[i] = 2; return; }
    st.progress += dh / st.hours;
    if (st.progress >= 1) completeSite(s, st);
  } else if (act === A.PATROL) { // pause briefly at each waypoint, then walk to the next
    const rt = s.order[i]?.route; if (!rt) { s.phase[i] = 2; return; }
    if (s.pause[i] === 0) s.pause[i] = s.time + 6;
    if (s.time > s.pause[i]) { s.pause[i] = 0; s.wp[i] = (s.wp[i] + 1) % rt.length; const p = jitter(rt[s.wp[i]], 1.5); s.tx[i] = p[0]; s.tz[i] = p[1]; s.phase[i] = 0; s.actEnd[i] -= s.time; return; }
  }
  if (s.phase[i] === 1 && s.time > s.actEnd[i]) {
    if (act === A.TRAIN && s.order[i]?.type === 'train') { s.order[i] = null; s.events.push(`${r.name} finished training (skill ${s.skill[i].toFixed(1)})`); }
    s.phase[i] = 2; // re-decide next tick
  }
}

export function canPlace(s, kind, x, z) {
  const t = BUILD_TYPES[kind];
  if (Math.hypot(x, z) > WALL_R - 6) return 'Outside the palisade';
  for (const b of [...s.buildings, ...s.sites]) {
    const pad = 2.5;
    if (Math.abs(b.x - x) < (b.w + t.w) / 2 + pad && Math.abs(b.z - z) < (b.d + t.d) / 2 + pad) return `Blocked by ${b.name}`;
  }
  if (s.res.wood < t.wood) return 'Not enough wood';
  if (s.res.stone < t.stone) return 'Not enough stone';
  return null;
}
export function placeSite(s, kind, x, z) {
  const t = BUILD_TYPES[kind]; s.res.wood -= t.wood; s.res.stone -= t.stone;
  const st = { id: 'site' + s.sites.length + '_' + Date.now(), kind, name: t.name + ' (under construction)', type: t.type, x, z, w: t.w, d: t.d, h: t.h, hours: t.hours, progress: 0 };
  s.sites.push(st); rebuildObstacles(s);
  for (let i = 0; i < s.n; i++) if (s.roster[i].builder) s.nextThink[i] = s.time; // react now
  s.events.push(`Foundation laid: ${t.name}. Builders are on their way.`);
  return st;
}
function completeSite(s, st) {
  s.sites.splice(s.sites.indexOf(st), 1);
  const b = { id: st.id, name: BUILD_TYPES[st.kind].name, type: st.type, x: st.x, z: st.z, w: st.w, d: st.d, h: st.h, built: true };
  s.buildings.push(b); s.byId[b.id] = b; rebuildObstacles(s);
  s.events.push(`${b.name} completed.`); s.onBuilt?.(b, st);
  for (let i = 0; i < s.n; i++) if (s.action[i] === A.BUILD) s.phase[i] = 2;
}
export function orderTrain(s, i) { s.order[i] = { type: 'train' }; s.nextThink[i] = s.time; s.phase[i] = 2; }
export function orderPatrol(s, ids, route) { for (const i of ids) { s.order[i] = { type: 'patrol', route }; s.phase[i] = 2; } }
export function clearPatrol(s) { for (let i = 0; i < s.n; i++) if (s.order[i]?.type === 'patrol') { s.order[i] = null; s.phase[i] = 2; } }
const clamp = v => (v < 0 ? 0 : v > 1 ? 1 : v);
export function setAlarm(s, on) { s.alarm = on; for (let i = 0; i < s.n; i++) { s.phase[i] = 2; s.nextThink[i] = s.time; } }
