# The Living World — Prototype 001 (web)

Browser prototype of a dark-realist fantasy kingdom sim: a small settlement with 20 named NPCs who choose tasks by needs and utility (no fixed schedules), plus Build / Train / Patrol / Follow.

**Play:** https://cryptogeek01.github.io/living-world-prototype/ (works in iPhone Safari; landscape or portrait).

Controls: drag = pan, pinch = zoom, two-finger twist = rotate, tap a person = card (Follow camera / Train). Bottom bar: Build, People, Army (patrols), Time speed. Add `?h=19` to the URL to start at a given hour.

Tech: plain Three.js r170 (vendored in `vendor/`), no build step. `js/data.js` = roster & buildings, `js/sim.js` = struct-of-arrays needs/utility simulation, `js/main.js` = rendering, camera, UI.

**Pass 2:** rigged glTF characters with skeletal animation (walk/run/idle) plus a procedural combat layer (sword swings, shield blocks, archery, hammering), a 28-person garrison/town (20 named + 8 levy recruits), a training yard with sparring pairs, a drill line and an instructor, Poly Haven PBR textures and an HDRI. Sources: see `CREDITS.md`. Debug URL params: `?h=21` (hour), `?warp=30` (pre-simulate minutes), `?cam=x,z,dist,yaw`.

**Goblin raids + ranks:** `GOBLIN_RANKS` in `js/data.js` defines Scavenger, Grunt (tier 0), Raider (tier 1, leader only, 35% chance), and Warrior / Chieftain / Warlord (tiers 2–4, defined but `enabled:false`). Each rank sets HP, damage, speed, size, attack speed, gear and moves. Army → "Goblin raid (test)" spawns 4–6 low-rank goblins from the SE forest. Soldiers engage, civilians shelter in the keep, and goblins flee once 60% have fallen. Nameplates show rank, name and a health bar.

**Play as + melee + camps:** tap a person → "▶ Play as". Left thumb = joystick (push far to run), right-side drag = orbit camera. ATTACK tap ×3 = slash → backhand → thrust; hold = heavy overhead; attack right after DODGE = lunge thrust; BLOCK (hold) blocks frontal hits for stamina; BASH = unblockable shield bash. Desktop: WASD, J attack (hold heavy), K block, Space dodge, L bash, Esc exit. Moves are data in `js/combat.js` (`MOVES`: windup/active/recover timings, range, arc, damage, lunge, reaction). Three goblin camps (`CAMPS` in `js/data.js`) sit outside the palisade. Getting close or attacking provokes the camp, and 25 s later it sends a raid with a war horn. If you're downed, you wake at the clinic.

**Pass 5: animation, weapons, collision.** Grab3D characters run retargeted CC0 Quaternius clips (idle, sword idle, slash, thrust, jab, hit, death, roll, kneel, talk, pick up). There are nine weapons, each with its own moveset (`js/weapons.js`): scythe, sword & shield, axe, axe & shield, double axe, spear & shield, long spear, war hammer and bow. Every NPC has a proficiency level (0–10) for each weapon, which scales speed and damage and is shown on the person card. In play mode, the ⚔ button (or Q) switches weapon. Dodge is a directional roll. Collision (`js/collide.js`) covers boxes and circles for buildings, fences, trees and the camps, the palisade with its gate gap, steering that slides NPCs around obstacles, and radius separation between characters. Yard training (`js/training.js`) is varied and out of sync: paired sparring with blocks and ripostes, dummy combos, shield-wall drills, archery, kneeling blade work and rest breaks.
