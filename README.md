# Touch Footy 3D

A playable 3D game of **Australian touch football** (the NRL Touch / Touch Football Australia format) that runs in the browser. Six a side, six touches, roll the ball, retreat five metres, and find the gap.

Built with **three.js** and **Vite**. All geometry, textures, players and sound are generated in code — no external assets, no server, no plugins.

![field](https://img.shields.io/badge/field-70%C3%9750m-2f8a45) ![players](https://img.shields.io/badge/on%20field-6v6-1f6feb) ![touches](https://img.shields.io/badge/set-6%20touches-e6a817)

## Play it

**Fastest path:** open **`touch-footy-3d.html`** in the repo root. It is a single self-contained file (game, styles and art all inline) — double-click it, no server and no install needed. It needs WebGL2, so use a current Chrome, Edge, Firefox or Safari.

**Dev server:**

```bash
npm install
npm run dev      # http://localhost:5173
```

Production build (also regenerates the standalone file):

```bash
npm run build && npm run preview
```

### If you get a blank page

The root `index.html` is the Vite entry point — it loads `/src/main.js`, which a browser cannot resolve from the file system. Opening it directly gives you a "modules didn't load" screen; that is not the game. Either run `npm run dev`, or open `touch-footy-3d.html` instead. If the page loads but shows an error card, it is almost always WebGL being unavailable (hardware acceleration disabled, or a restricted iframe) — the message on screen will say so.

## Controls

| Key | Action |
| --- | --- |
| `W A S D` / arrows | run (field-relative: `W` attacks the far try line) |
| `Shift` | sprint |
| `Space` | **pass** backwards (hold a direction to pick the side) / **dive** at the ball carrier in defence |
| `C` | switch to the next defender |
| `P` / `Esc` | pause |
| `M` | mute |

On a phone or tablet you get a virtual stick and PASS / SWITCH buttons automatically.

You always control the ball carrier in possession and the nearest defender without it. The big ring under a player marks who you have, the yellow ring marks your pass target, and the yellow line across the field shows the defensive retreat line during a restart.

## The rules in the game

The engine is built on the Touch Football Australia 8th-edition rules (the rules NRL Touch is played under), not rugby league.

- **Six a side**, 70 × 50 m field with 5 m touchdown zones, no goal posts, no kicking.
- **Six touches per set.** A touch is any contact on the body, ball, clothing or hair. Defenders must use minimum force.
- **Roll ball on the mark.** After a touch, the ball is played backwards between the legs where the touch happened — not where the defender stood.
- **Retreat five metres.** All defenders retire 5 m at a roll ball (10 m at a tap) and may only move forward once the dummy half has taken the ball.
- **Backwards passing only.** Passes must go behind the ball carrier.
- **Dummy half restrictions.** The half cannot score, and if the half is touched in possession it is an immediate handover.
- **Turnovers:** sixth touch, dummy half touched, dummy half scores, ball to ground, ball or carrier into touch, intercept (which resets the count to zero).
- **Scoring:** ground the ball on or over the try line without being touched — 1 point. A touch inside 5 m of the line may be played 5 m out.
- **Restarts:** tap at halfway after a try (defence 10 m back), penalty tap, roll ball 5 m infield after the ball goes into touch.
- **Match:** two halves with half-time, possession changing at the break.

Arcade simplifications: there is no referee, so no penalty kicks for fouls, offside or late passes are adjudicated (the AI simply plays onside). Passes are refused rather than penalised when a legal backwards option doesn't exist. Subs are not modelled — six players see out the match.

## How it is built

```
src/
  sim/            rules engine — no DOM, no three.js
    constants.js  field, speeds, difficulty, clubs
    match.js      state machine: touches, roll balls, taps, tries, clock, control
    ai.js         attack shape, support runners, defensive line, dummy-half logic
  render/
    world.js      stadium, turf, markings, crowd, floodlights, sky
    avatar.js     low-poly players with procedural run/touch/roll animation
  ui/ui.js        broadcast HUD, minimap, menus, full-time stats
  audio.js        WebAudio synthesis (whistle, touch, pass, try, crowd)
  app.js          chase camera, input, effects, game loop (renderer injected)
  main.js         boots the world + app, with visible failure screens
scripts/
  build-standalone.mjs  bundles everything into touch-footy-3d.html
tests/
  sim-test.mjs        headless AI-vs-AI matches asserting the laws of the game
  render-test.mjs     jsdom smoke test: scene graph, avatars, HUD
  app-test.mjs        boots the real app loop and plays menu -> match -> try -> pause -> full time
  standalone-test.mjs checks the single-file build and its no-WebGL fallback
  human-bot.mjs       balance harness for the human-controlled path
touch-footy-3d.html   generated single-file build (npm run build:standalone)
```

The simulation is intentionally separate from rendering: `Match` owns positions, the ball, the rules and the events, while the renderer reads it each frame. That means a full match can be played, and verified, without a browser.

### Physics and feel

Movement is velocity-driven steering with acceleration and soft body separation. Passes are ballistic arcs with an interception window (defenders near the flight path can pick them off), and the try is only awarded once the carrier grounds the ball in the in-goal — if a defender touches them first, it is play on.

The defensive line sweeps up as a unit rather than retreating, with a reaction lag per defender; gaps appear because six players cannot cover 50 m, which is what makes a wide pass pay.

### Tuning

All the knobs are in `src/sim/constants.js`: field size, run speeds, and per-difficulty AI speed, line speed, reaction, interception rate and touch reach. Scoring balance can be shifted with the line speed and the defensive spacing in `src/sim/ai.js`.

## Tests

```bash
npm test              # rules invariants + DOM + app loop + standalone build
npm run test:sim
npm run test:render
npm run test:app
npm run test:standalone
```

`test:sim` plays full AI-vs-AI matches and asserts no stuck set pieces, no out-of-bounds or NaN players, no seventh touch, and that matches produce tries. `test:render` builds the entire scene graph, animates avatars and drives the HUD. `test:app` boots the real app against a stub renderer, then clicks through menu → match → try → pause → full time → play again. `test:standalone` confirms the single-file build is self-contained and shows a useful message (not a blank page) when WebGL is missing.

## Browser support

Needs WebGL2 and ES2020 — current Chrome, Edge, Firefox and Safari. Desktop keyboard recommended; touch controls included.
