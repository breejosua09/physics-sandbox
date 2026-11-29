# TumbleYard — Physics Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/breejosua09/physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/breejosua09/physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A complete 2D physics sandbox game that runs offline in a desktop browser from its
own static files. Build with wood beams, metal crates, rubber balls, glass panels,
wheels and boom barrels — then grab, throw, pin, blast and blow them around a yard
with real gravity, stacking, tumbling and collapse.

## Play

Serve the game and open it in a desktop browser:

```sh
node serve.ts
# game/ is on http://localhost:8080
```

No build step, no network request: every script, style and sound is a file under
`game/` (sounds are synthesised live with WebAudio).

## Controls

| Action | How |
| --- | --- |
| Build a part | Pick a part in the toolbar (keys 1–6), click the yard to place it |
| Rotate a part | Q / E — tilt the next part in 15° steps; the ghost preview shows the angle |
| Grab & throw | G, then drag any part |
| Erase a part | D, then click it |
| Pin a part | P, then click it — frozen in mid-air, great for ramps |
| Bomb | B, then click anywhere for a blast |
| Wind | W, hold and drag to blow in that direction |
| Roll a ball | L — a ball rolls out of the pipe on the left |
| Gravity on/off | V — float everything, then drop it all |
| Pause / Reset / Clear | Space / R / C |
| Help | H |

## Challenges

- **Tower 48 m** — stack parts 480 px high and hold them still for 3 s (+200)
- **Bridge the Gap** — span the pit so a ball rolls across to the star (+150)
- **Knock the Star** — knock the gold star off its pedestal (+100)

The status bar shows your score, current tower height, best height (kept between
visits) and parts placed. A tall tower that loses height fast counts as a collapse —
announced with a very honest "RUNTUH!".

## How it is built

- `game/src/physics.js` — the engine: circles and oriented boxes, sequential-impulse
  solving with friction and restitution, sleeping bodies, a mouse spring, blasts
- `game/src/world.js` — the rules: parts, challenges, score, particles, announcements
- `game/src/render.js` — drawing: textured materials, sky and hills, height ruler
- `game/src/input.js` — pointer and keyboard, queued for the main loop
- `game/src/audio.js` — synthesised thuds, pops, booms and chimes (WebAudio)
- `game/src/shots.js` — the four deterministic screenshot scenes
- `game/src/config.js` — every tuning number and colour in one place
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to the output
  directory and writes `dossier.json` with the vendored make.fun library

## Screenshots

The four screenshots in `screenshots/` are real renders of the game's own code,
staged by `shots.json` (`?shot=build|collapse|vehicle|bridge`): parts in motion, a
tower mid-collapse, a car mid-flight off a ramp, and a ball crossing the bridge —
each with the build toolbar and the result of the player's construction visible.

---

<sub>Entered on [make.fun](https://make.fun/?ref=dt03mapj&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
