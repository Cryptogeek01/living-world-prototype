// Cheap 2D collision for mobile: circles + axis-aligned boxes in a uniform grid, palisade ring
// with a gate gap, steering (repulsion + tangential slide) and radius separation. No physics engine.
import { WALL_R } from './data.js';
const CELL = 8, key = (cx, cz) => cx * 4096 + cz;
const stat = [], dyn = []; let grid = new Map();
export function addStatic(o) { stat.push(o); }                 // {x,z,r} or {x,z,hw,hd}
export function setDynamic(list) { dyn.length = 0; dyn.push(...list); rebuild(); }
export function rebuild() {
  grid = new Map();
  for (const o of stat.concat(dyn)) {
    const ex = o.r ?? o.hw, ez = o.r ?? o.hd;
    for (let cx = Math.floor((o.x - ex) / CELL); cx <= Math.floor((o.x + ex) / CELL); cx++)
      for (let cz = Math.floor((o.z - ez) / CELL); cz <= Math.floor((o.z + ez) / CELL); cz++) { const k = key(cx, cz); (grid.get(k) || grid.set(k, []).get(k)).push(o); }
  }
}
const seen = new Set();
function near(x, z, fn) {
  seen.clear(); const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of grid.get(key(cx + i, cz + j)) || []) if (!seen.has(o)) { seen.add(o); fn(o); }
}
// closest-point normal from obstacle to (x,z); returns [nx, nz, dist]
function sep(o, x, z) {
  if (o.r != null) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz) || 1e-4; return [dx / d, dz / d, d - o.r]; }
  const px = Math.max(o.x - o.hw, Math.min(x, o.x + o.hw)), pz = Math.max(o.z - o.hd, Math.min(z, o.z + o.hd));
  let dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
  if (d < 1e-4) { // inside the box: push out through the nearest face
    const ox = o.hw - Math.abs(x - o.x), oz = o.hd - Math.abs(z - o.z);
    return ox < oz ? [Math.sign(x - o.x) || 1, 0, -ox] : [0, Math.sign(z - o.z) || 1, -oz];
  }
  return [dx / d, dz / d, d];
}
export const inGate = (x, z) => z > 0 && Math.abs(x) < 5.4;
// push a circle of radius r out of everything; px,pz = position before this frame's move (palisade side)
export function resolve(f, r, px, pz) {
  for (let it = 0; it < 2; it++) near(f.x, f.z, o => { const [nx, nz, d] = sep(o, f.x, f.z); if (d < r) { f.x += nx * (r - d); f.z += nz * (r - d); } });
  const rr = Math.hypot(f.x, f.z);
  if (!inGate(f.x, f.z) && Math.abs(rr - WALL_R) < r + .45) { const was = Math.hypot(px ?? f.x, pz ?? f.z), side = was < WALL_R ? WALL_R - r - .45 : WALL_R + r + .45; f.x *= side / rr; f.z *= side / rr; }
}
// steering for path-following NPCs: desired dir (dx,dz) bent around nearby obstacles (slide along faces)
export function steer(x, z, dx, dz, tx, tz, bias = 1) {
  let fx = dx, fz = dz;
  near(x, z, o => {
    const [nx, nz, d] = sep(o, x, z), R = 2.2; if (d > R) return;
    const [, , td] = sep(o, tx, tz); if (td < .5) return; // target is at/inside this obstacle (door) — let it come
    const w = (R - Math.max(0, d)) / R * 2; let ux = -nz, uz = nx; const dt = ux * dx + uz * dz; if (dt < -.15 || (Math.abs(dt) <= .15 && bias < 0)) { ux = -ux; uz = -uz; }
    if (nx * dx + nz * dz < 0) { fx += ux * w + nx * w * .5; fz += uz * w + nz * w * .5; }
  });
  const l = Math.hypot(fx, fz) || 1; return [fx / l, fz / l];
}
// hard radius separation among a list of {x,z} (pair push, half each); O(n^2) only within small lists
export function separate(list, r = .36) {
  const D = r * 2;
  for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
    const A = list[a], B = list[b]; if (A.down || B.down) continue; const dx = B.x - A.x, dz = B.z - A.z, d2 = dx * dx + dz * dz;
    if (d2 < D * D && d2 > 1e-6) { const d = Math.sqrt(d2), p = (D - d) / 2, nx = dx / d, nz = dz / d; const wa = A.fixed ? 0 : B.fixed ? 2 : 1, wb = 2 - wa; A.x -= nx * p * wa; A.z -= nz * p * wa; B.x += nx * p * wb; B.z += nz * p * wb; }
  }
}
