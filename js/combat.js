// Goblin raid + simple real-time melee. Goblins are struct-of-arrays entities with a rank from GOBLIN_RANKS.
import { GOBLIN_RANKS, GOBLIN_NAMES } from './data.js';
import { A, setAlarm } from './sim.js';
import { Char } from './chars.js';

const RANK = Object.fromEntries(GOBLIN_RANKS.map(r => [r.id, r]));
const SPAWNABLE = GOBLIN_RANKS.filter(r => r.enabled && !r.leaderOnly);
const LEADERS = GOBLIN_RANKS.filter(r => r.enabled && r.leaderOnly);
const rnd = (a, b) => a + Math.random() * (b - a);

export class Raid {
  constructor(sim, scene, base, mats, labels, toast) { Object.assign(this, { sim, scene, base, mats, labels, toast }); this.gobs = []; this.npc = {}; this.active = false; }
  start() {
    if (this.active) return this.toast('A raid is already under way.');
    const n = 4 + (Math.random() * 3 | 0), list = [];
    for (const L of LEADERS) if (Math.random() < L.spawnChance) list.push(L);
    while (list.length < n) list.push(SPAWNABLE[Math.random() * SPAWNABLE.length | 0]);
    list.forEach((rk, k) => {
      const name = GOBLIN_NAMES[(Math.random() * GOBLIN_NAMES.length) | 0];
      const r = { id: 100 + k, name, cloth: '#3a2c1e', skinTint: rk.skin, hair: '#222', soldier: 1, noHelm: !rk.gear.helm, noShield: !rk.gear.shield, weaponScale: rk.gear.weaponScale, scale: rk.scale };
      const c = new Char(this.base, this.scene, r, this.mats);
      const lbl = document.createElement('div'); lbl.className = 'lbl gob'; lbl.innerHTML = `<b>${rk.name}</b> ${name}<i><u></u></i>`; this.labels.appendChild(lbl);
      this.gobs.push({ c, lbl, rk, name, hp: rk.hp, x: 70 + rnd(-6, 6) + k, z: 95 + rnd(-6, 6), hd: 0, t: rnd(0, 1), dead: 0, fled: false, target: -1 });
    });
    this.active = true; this.kills = 0; this.wounded = []; setAlarm(this.sim, true);
    const lead = list.find(r => r.leaderOnly);
    this.toast(`⚠ Horn! ${list.length} goblins approach from the south-east${lead ? `, led by a ${lead.name}` : ''}. Civilians run for the keep.`);
  }
  // returns per-NPC fight visual state for the renderer
  update(dt, t) {
    if (!this.active && !this.gobs.length) return;
    const s = this.sim, alive = this.gobs.filter(g => !g.dead && !g.fled);
    // defenders: chase nearest goblin, strike in range
    for (let i = 0; i < s.n; i++) {
      if (s.action[i] !== A.FIGHT) { delete this.npc[i]; continue; }
      const st = this.npc[i] || (this.npc[i] = { t: Math.random(), mode: 'idle', u: 0, hd: s.heading[i], down: false });
      if (s.hp[i] <= 0) { st.down = true; st.mode = 'idle'; s.vx[i] = s.vz[i] = 0; continue; }
      let best = null, bd = 1e9; for (const g of alive) { const d = Math.hypot(g.x - s.x[i], g.z - s.z[i]); if (d < bd) { bd = d; best = g; } }
      if (!best) { st.mode = 'idle'; s.vx[i] = s.vz[i] = 0; continue; }
      const dx = best.x - s.x[i], dz = best.z - s.z[i]; st.hd = Math.atan2(dx, dz); s.heading[i] = st.hd;
      if (bd > 1.5) { const sp = 3.6; s.vx[i] = dx / bd * sp; s.vz[i] = dz / bd * sp; s.x[i] += s.vx[i] * dt; s.z[i] += s.vz[i] * dt; st.mode = 'walk'; }
      else { s.vx[i] = s.vz[i] = 0; const prev = st.t % 1; st.t += dt / 1.7; st.u = st.t % 1; st.mode = 'spar';
        if (prev < 0.45 && st.u >= 0.45) { const dmg = rnd(10, 16) * (1 + s.skill[i] * 0.08); best.hp -= dmg; if (best.hp <= 0 && !best.dead) { best.dead = t; this.kills++; this.toast(`${s.roster[i].name.split(' ')[0]} cut down ${best.rk.name} ${best.name}.`); } } }
    }
    // goblins: head for the gate then the storehouse; attack any defender (or civilian) close by
    const morale = this.gobs.length ? this.kills / this.gobs.length : 0;
    for (const g of this.gobs) {
      if (g.dead) { g.c.update(dt, g.x, g.z, g.hd, 'idle'); g.c.g.rotation.z = Math.min(Math.PI / 2, (t - g.dead) * 4); g.c.g.position.y = 0.15; g.lbl.style.display = 'none'; continue; }
      if (!g.fled && morale > 0.6) { g.fled = true; this.toast(`${g.rk.name} ${g.name} flees into the forest!`); }
      let tx, tz, foe = -1, fd = 1e9;
      for (let i = 0; i < s.n; i++) { if (s.hp[i] <= 0 || (s.action[i] !== A.FIGHT && s.phase[i] === 1 && s.action[i] === A.SHELTER)) continue; const d = Math.hypot(s.x[i] - g.x, s.z[i] - g.z); if (d < fd && d < 12) { fd = d; foe = i; } }
      if (g.fled) { tx = 80; tz = 110; foe = -1; } else if (foe >= 0) { tx = s.x[foe]; tz = s.z[foe]; } else if (g.z > 58) { tx = 0; tz = 64; } else { tx = 27; tz = -18; }
      const dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz); g.hd = Math.atan2(dx, dz);
      let mode = 'walk', sp = 0;
      if (foe >= 0 && fd < 1.4) { mode = 'spar'; const prev = g.t % 1; g.t += dt / g.rk.atk; if (prev < 0.45 && g.t % 1 >= 0.45) { s.hp[foe] -= rnd(...g.rk.dmg); if (s.hp[foe] <= 0) { this.wounded.push(foe); this.toast(`${s.roster[foe].name} is wounded!`); } } }
      else if (d > 0.5) { sp = g.rk.speed * (g.fled ? 1.3 : 1); g.x += dx / d * sp * dt; g.z += dz / d * sp * dt; }
      if (g.fled && Math.hypot(g.x - 80, g.z - 110) < 3) { g.gone = true; }
      g.c.update(dt, g.x, g.z, g.hd, mode === 'walk' && sp === 0 ? 'idle' : mode, g.t % 1, true, sp);
    }
    // cleanup
    for (const g of this.gobs.filter(g => g.gone || (g.dead && t - g.dead > 8))) { g.c.dispose(this.scene); g.lbl.remove(); }
    this.gobs = this.gobs.filter(g => !(g.gone || (g.dead && t - g.dead > 8)));
    if (this.active && !this.gobs.some(g => !g.dead && !g.fled)) {
      this.active = false;
      for (const i of this.wounded) { s.hp[i] = 30; s.reason[i] = 'Recovering from wounds'; }
      setAlarm(s, false); this.npc = {};
      s.events.push(`Raid repelled: ${this.kills} goblins slain, ${this.wounded.length} defenders wounded.`);
    }
  }
  labelsPos(camera, v, W, H) {
    for (const g of this.gobs) { if (g.dead) continue; v.set(g.x, 1.6 * g.rk.scale + 0.6, g.z).project(camera);
      g.lbl.style.display = v.z < 1 ? 'block' : 'none'; g.lbl.style.left = ((v.x + 1) / 2 * W) + 'px'; g.lbl.style.top = ((1 - v.y) / 2 * H) + 'px';
      g.lbl.querySelector('u').style.width = Math.max(0, g.hp / g.rk.hp * 100) + '%'; }
  }
}
