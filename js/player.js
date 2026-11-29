// "Play as" any NPC: virtual joystick, orbit camera, melee combo input with buffering.
import { startMove, stepFighter, moveProgress, MOVES, arm } from './combat.js';
import { WEAPONS, WEAPON_IDS } from './weapons.js';
import { WALL_R } from './data.js';
import { resolve, separate } from './collide.js';


export class Player {
  constructor(o) { Object.assign(this, o); this.active = false; this.cy = 0; this.pitch = .32; this.dist = 4.6; this.joy = { id: null, x: 0, y: 0 }; this.orb = null; this.keys = {}; this.speed = 0; this.bindUI(); }
  $(id) { return document.getElementById(id); }
  enter(i) {
    const s = this.sim, r = s.roster[i], maxHp = 100 + Math.round(s.skill[i] * 10);
    this.i = i; s.ctrl = i; this.active = true;
    this.f = { isPlayer: true, team: 'human', label: r.name.split(' ')[0], x: s.x[i], z: s.z[i], hd: s.heading[i], hp: maxHp, maxHp, stam: 100, maxStam: 100, char: this.figs[i], radius: .32, dmgScale: 1 + s.skill[i] * .08, combat: false, stamT: 0 };
    this.cy = this.f.hd; this.$('play').classList.remove('hidden'); document.body.classList.add('playing'); this.$('pname').textContent = r.name;
    arm(this.f, s.weapon[i], s.prof[i][s.weapon[i]]); this.showWeapon();
    this.fx.audio(); this.toast(`You are ${r.name}. Left thumb moves; right side turns the camera.`);
  }
  exit() {
    if (!this.active) return; const s = this.sim, i = this.i; s.x[i] = this.f.x; s.z[i] = this.f.z; s.ctrl = -1; s.phase[i] = 2; s.nextThink[i] = s.time;
    this.active = false; this.$('play').classList.add('hidden'); document.body.classList.remove('playing'); this.onExit?.(i);
  }
  bindUI() {
    const hold = (id, down, up) => { const b = this.$(id); b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); b.classList.add('on'); this.fx.audio(); down(); }); const u = e => { b.classList.remove('on'); up?.(); }; b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); };
    hold('bAtk', () => { this.atkDown = performance.now(); this.heavy = false; }, () => { if (this.atkDown != null && !this.heavy) this.attack('tap'); this.atkDown = null; });
    hold('bBlk', () => (this.blockHeld = true), () => (this.blockHeld = false));
    hold('bDdg', () => this.dodge());
    hold('bBash', () => this.attack('bash'));
    this.$('bExit').onclick = () => this.exit();
    this.$('bWpn').onclick = () => this.cycleWeapon();
    const c = this.canvas;
    c.addEventListener('pointerdown', e => { if (!this.active) return; c.setPointerCapture(e.pointerId);
      if (e.pointerType !== 'mouse' && e.clientX < innerWidth * .45 && this.joy.id == null) { this.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }; const j = this.$('joy'); j.style.left = e.clientX + 'px'; j.style.top = e.clientY + 'px'; j.classList.add('on'); }
      else this.orb = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    c.addEventListener('pointermove', e => { if (!this.active) return;
      if (e.pointerId === this.joy.id) { let dx = (e.clientX - this.joy.ox) / 55, dy = (e.clientY - this.joy.oy) / 55; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } this.joy.x = dx; this.joy.y = dy; this.$('knob').style.transform = `translate(${dx * 40}px,${dy * 40}px)`; }
      else if (this.orb && e.pointerId === this.orb.id) { this.cy -= (e.clientX - this.orb.x) * .007; this.pitch = Math.min(1.1, Math.max(.02, this.pitch + (e.clientY - this.orb.y) * .005)); this.orb.x = e.clientX; this.orb.y = e.clientY; this.lastOrbit = performance.now(); } });
    const up = e => { if (e.pointerId === this.joy.id) { this.joy = { id: null, x: 0, y: 0 }; this.$('knob').style.transform = ''; this.$('joy').classList.remove('on'); } if (this.orb && e.pointerId === this.orb.id) this.orb = null; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { if (this.active) this.dist = Math.min(9, Math.max(2.5, this.dist * (1 + e.deltaY * .001))); });
    addEventListener('keydown', e => { if (!this.active) return; const k = e.key.toLowerCase(); if (this.keys[k]) return; this.keys[k] = true; this.fx.audio();
      if (k === 'j') { this.atkDown = performance.now(); this.heavy = false; } if (k === 'k') this.blockHeld = true; if (k === ' ') this.dodge(); if (k === 'l') this.attack('bash'); if (k === 'escape') this.exit(); if (k === 'q') this.cycleWeapon(); });
    addEventListener('keyup', e => { const k = e.key.toLowerCase(); this.keys[k] = false; if (!this.active) return; if (k === 'j') { if (this.atkDown != null && !this.heavy) this.attack('tap'); this.atkDown = null; } if (k === 'k') this.blockHeld = false; });
  }
  cycleWeapon() { const f = this.f; if (!f || f.move) return; const s = this.sim, i = this.i, k = WEAPON_IDS.indexOf(f.weapon), id = WEAPON_IDS[(k + 1) % WEAPON_IDS.length];
    s.weapon[i] = id; arm(f, id, s.prof[i][id]); f.comboK = -1; this.showWeapon(); this.flashMove(WEAPONS[id].name); }
  showWeapon() { const f = this.f, W = WEAPONS[f.weapon], l = this.sim.prof[this.i][f.weapon] | 0; this.$('bWpn').textContent = `⚔ ${W.name} · ${l}/10`; this.$('bBlk').style.opacity = W.bow ? .35 : 1; }
  nearestFoe(maxD = 3.5) { let best = null, bd = maxD; for (const g of this.world.gobs) { if (g.down || g.fled) continue; const d = Math.hypot(g.x - this.f.x, g.z - this.f.z); if (d < bd) { bd = d; best = g; } } return best; }
  attack(kind) {
    const f = this.f; if (!f || f.down || f.react) { this.queue = kind; this.qT = performance.now(); return; }
    const mp = moveProgress(f);
    if (mp) { // buffer input; allow canceling into the next attack during follow-through
      this.queue = kind; this.qT = performance.now();
      if (mp.ph === 2 && mp.t > mp.m.wind + mp.m.act + mp.m.rec * .25) { f.lastMove = f.move.id; f.lastEnd = this.world.t; f.move = null; } else return;
    }
    const t = this.world.t; let id;
    const W = WEAPONS[f.weapon] || WEAPONS.sword_shield, CH = W.combo;
    if (kind === 'heavy') id = W.heavy; else if (kind === 'bash') id = W.alt;
    else if (t - (f.dodgeEnd ?? -9) < .45) id = W.lunge;
    else { const k = f.comboK ?? -1; f.comboK = k >= 0 && k < 2 && CH[k] === f.lastMove && t - (f.lastEnd ?? -9) < .55 ? k + 1 : 0; id = CH[f.comboK]; }
    const foe = this.nearestFoe(W.bow ? 24 : 3.5); if (foe) { const want = Math.atan2(foe.x - f.x, foe.z - f.z); f.hd = want; } // soft lock-on
    if (startMove(f, id)) { this.queue = null; this.flashMove(MOVES[id].name); this.combatT = 4; }
  }
  dodge() { const f = this.f; if (!f || f.down || f.react || f.stam < 18) return; let dx = -Math.sin(f.hd), dz = -Math.cos(f.hd); const d = this.moveDir(); if (d) { const l = Math.hypot(d[0], d[1]) || 1; dx = d[0] / l; dz = d[1] / l; } else { const foe = this.nearestFoe(6); if (foe) { const ax = f.x - foe.x, az = f.z - foe.z, l = Math.hypot(ax, az) || 1; dx = ax / l; dz = az / l; } } // joystick direction, else roll away from the nearest foe
    f.move = null; f.blocking = false; f.dodge = { t: 0, dx, dz }; f.ifr = .4; f.stam -= 18; f.stamT = .6; this.flashMove('Dodge'); }
  moveDir() { let x = this.joy.x, y = this.joy.y; if (this.keys.w || this.keys.arrowup) y = -1; if (this.keys.s || this.keys.arrowdown) y = 1; if (this.keys.a || this.keys.arrowleft) x = -1; if (this.keys.d || this.keys.arrowright) x = 1;
    const m = Math.hypot(x, y); if (m < .15) return null; const fx = Math.sin(this.cy), fz = Math.cos(this.cy), rx = -fz, rz = fx; const k = Math.min(1, m);
    const wx = fx * -y + rx * x, wz = fz * -y + rz * x, l = Math.hypot(wx, wz) || 1; return [wx / l, wz / l, k, (this.keys.shift || (this.keys.w && !this.joy.id && false)) ? 1 : k]; }
  flashMove(n) { const el = this.$('moveName'); el.textContent = n; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  update(dt) {
    if (!this.active) return; const f = this.f, s = this.sim, w = this.world;
    if (this.atkDown != null && !this.heavy && performance.now() - this.atkDown > 280) { this.heavy = true; this.attack('heavy'); }
    if (this.queue && !f.move && !f.react && !f.dodge && performance.now() - this.qT < 450) this.attack(this.queue); else if (this.queue && performance.now() - this.qT >= 450) this.queue = null;
    f.blocking = !!(this.blockHeld && f.canBlock !== false && !f.move && !f.react && !f.dodge && !f.down && f.stam > 0);
    if (f.blocking) this.combatT = 3;
    // stamina
    f.stamT -= dt; if (f.stamT <= 0 && !f.blocking) f.stam = Math.min(f.maxStam, f.stam + 28 * dt); if (f.blocking) f.stam = Math.min(f.maxStam, f.stam + 6 * dt);
    // movement
    this.speed = 0; const d = this.moveDir();
    if (d && !f.move && !f.react && !f.dodge && !f.down) {
      const run = d[2] > .8 && !f.blocking, sp = f.blocking ? 1.3 : run ? 5.4 : 2.2 * d[2] / .8; this.speed = sp;
      f.x += d[0] * sp * dt; f.z += d[1] * sp * dt;
      if (!f.blocking) { let tr = Math.atan2(d[0], d[1]) - f.hd; tr = Math.atan2(Math.sin(tr), Math.cos(tr)); f.hd += tr * Math.min(1, dt * 12); }
      if (performance.now() - (this.lastOrbit || 0) > 1500 && run) { let tr = f.hd - this.cy; tr = Math.atan2(Math.sin(tr), Math.cos(tr)); this.cy += tr * dt * .9; }
    } else if (f.blocking) { const foe = this.nearestFoe(4); if (foe) f.hd = Math.atan2(foe.x - f.x, foe.z - f.z); }
    this.combatT = (this.combatT || 0) - dt; f.combat = this.combatT > 0;
    const foes = w.gobs.filter(g => !g.down && !g.fled);
    stepFighter(f, dt, foes, w);
    // collisions: buildings + palisade (gate gap to the south)
    resolve(f, .38, this.px ?? f.x, this.pz ?? f.z);
    { const others = [{ x: f.x, z: f.z, fixed: false }]; for (let j = 0; j < s.n; j++) if (j !== this.i && Math.abs(s.x[j] - f.x) < 1 && Math.abs(s.z[j] - f.z) < 1) others.push({ x: s.x[j], z: s.z[j], fixed: true });
      for (const g of w.gobs) if (!g.down && Math.abs(g.x - f.x) < 1 && Math.abs(g.z - f.z) < 1) others.push({ x: g.x, z: g.z, fixed: true });
      if (others.length > 1) { separate(others, .36); f.x = others[0].x; f.z = others[0].z; resolve(f, .38, f.x, f.z); } }
    this.px = f.x; this.pz = f.z;
    this.prevR = Math.hypot(f.x, f.z);
    f.yOff = this.heightAt(f.x, f.z);
    s.x[this.i] = f.x; s.z[this.i] = f.z; s.heading[this.i] = f.hd; s.vx[this.i] = s.vz[this.i] = 0;
    // downed → wake at the clinic
    if (f.down && !this.reviving) { this.reviving = true; this.$('downed').classList.remove('hidden');
      setTimeout(() => { f.x = 8; f.z = 41.5; this.px = this.pz = null; f.hp = Math.round(f.maxHp * .6); f.stam = f.maxStam; f.down = null; f.react = null; f.move = null; this.reviving = false; this.$('downed').classList.add('hidden');
        for (const g of w.gobs) if (g.aggro === f) g.aggro = null; this.toast('You wake in Chika\'s clinic, bandaged and sore.'); }, 2600); }
    this.$('hpI').style.width = (f.hp / f.maxHp * 100) + '%'; this.$('stI').style.width = (f.stam / f.maxStam * 100) + '%';
  }
  camera(p, l, shake) {
    const f = this.f, y = (f.yOff || 0) + 1.55, cp = Math.cos(this.pitch);
    l.set(f.x, y, f.z); p.set(f.x - Math.sin(this.cy) * cp * this.dist, y + Math.sin(this.pitch) * this.dist + .3, f.z - Math.cos(this.cy) * cp * this.dist);
    if (shake > 0) { const k = shake * .12; p.x += (Math.random() - .5) * k; p.y += (Math.random() - .5) * k; l.x += (Math.random() - .5) * k * .5; }
  }
}
