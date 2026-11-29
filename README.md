# The Living World — Prototype 001 (web)

Browser prototype of a dark-realist fantasy kingdom sim: a small settlement with 20 named NPCs who choose tasks by needs and utility (no fixed schedules), plus Build / Train / Patrol / Follow.

**Play:** https://cryptogeek01.github.io/living-world-prototype/ (works in iPhone Safari; landscape or portrait).

Controls: drag = pan, pinch = zoom, two-finger twist = rotate, tap a person = card (Follow camera / Train). Bottom bar: Build, People, Army (patrols), Time speed. Add `?h=19` to the URL to start at a given hour.

Tech: plain Three.js r170 (vendored in `vendor/`), no build step. `js/data.js` = roster & buildings, `js/sim.js` = struct-of-arrays needs/utility simulation, `js/main.js` = rendering, camera, UI.
