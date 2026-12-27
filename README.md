# Touch Footy 3D

**by Tao Mihiranga** — the credit shows on the loading card, in the page title, and at the foot of
the menu, pause and full-time screens.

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

## Your teams and your competition

The setup screen is a real match builder, not just a club picker.

- **Team names** — type your own for both sides. The abbreviation is generated from the
  name (or set it yourself, up to four characters) and drives the scorebug crest.
- **Jersey colours** — primary and trim pickers per side. Colours flow straight through to
  the 3D kit, socks, crest and HUD. Picking a stock club resets that side to its kit.
- **Club logo** — upload a PNG, JPG, WebP or SVG (HEIC too, wherever the browser can
  decode it — Safari yes, Chrome no, and the game says so rather than failing silently). It is drawn on the scorebug
  crest and on the player's chest, and is stored with the rest of your setup in
  `localStorage` (wrapped in try/catch so a sandboxed iframe cannot break the game).
- **Format** — *Single match* for a one-off game, or *Competition* for a run of rounds.

Competitions on offer (each is played with the same rules engine, and each has its own
colour and tag):

Touch World Cup · Open Trans-Tasman (OTT) Test Series · Masters Trans-Tasman Test Series ·
Asia Pacific Opens Touch Cup · Asia Pacific Youth Touch Cup (APYTC) · Asia Pacific Seniors
Touch Cup · NRL Touch Premiership · The Championships / National Touch League (NTL) ·
DoorDash National Youth Championships (NYC) · National Schools Cup (NSC) · School Sport
Australia (SSA) Touch Football National Championships · Bristol Paint Aus Open · NSW State
Cup · NSW Junior State Cup · Vawdon Cup · NSWTF All Schools Championships · Queensland All
Schools Touch Football · Gold Coast Titans All Schools · Regional Secondary All Schools ·
VT League · ACT Super League · Local Affiliate / Club Leagues · Social Knockouts & Cash Comps

A competition run gives you 1–5 rounds against rotating opponents, with your own name for it
(leave the field blank to use the competition's name). The HUD shows the competition and the
round; at full time the competition panel lists every result and hands out the title.

## On a phone

The layout is built for thumbs first:

- The touch/stamina panel and the camera chip are hidden on small screens — the scorebug, the
  pitch and the controls are all that is left on screen.
- The big action button says what it will actually do: **PASS** when your side has it, **PLAY**
  at your own restart, **DIVE** in defence. STEP, DUMMY, LONG and SWCH sit above it; there is no
  camera button on the pad (cameras stay on `V` / `1`–`6` and in the pause panel).
- **Drag anywhere on the pitch to look around** — one finger orbits, two fingers pinch to zoom.
  A *Recentre view* pill appears while the view is offset and eases back automatically after a
  few seconds.
- The camera keeps both the ball **and** the player you are steering in frame: it leans the
  focus toward your player and pulls the rig back when the two drift apart, so the action never
  slides off the screen.
- Controls respect iOS safe areas, the joystick and action button are bigger, page scrolling and
  pinch-zoom are disabled over the pitch, and touches / tries / sidesteps give a short haptic
  buzz where the browser supports it.
- **No tutorials on phones.** The warm-up card and the in-match key prompts are for keyboard
  players, so a touch device (or a narrow window) goes straight from *Tap off* to the kick-off
  with nothing over the pitch. The full control list is still a tap away in the pause panel.

## Warm-up before kick-off

*(Keyboard and mouse only — phones skip straight to the kick-off.)*

Pressing **Tap off** opens a warm-up card before the first whistle: **all twelve moves** — run,
pass, long pass, sidestep, dummy, dive for the line, quick play-the-ball, dive on the loose
ball, switch defender, sprint, camera and pause — each with its key, its touch-pad button and
a line on *when to use it*, plus a short "what to do" list (six touches, backwards passes,
where the roll ball comes from). Untick *Show this warm-up before each match* once you know
them.

During the match an on-screen coach shows **which key to press right now** — `Q` when a
defender closes on the ball carrier, `E` to sell a dummy, `K` near the try line, `SPACE` for
a pass or a quick play-the-ball, `C` to switch defenders when defending. Prompts stop after
the first couple of minutes (or once you have used them), and can be turned off in the
warm-up card.

## Controls

| Key | Action |
| --- | --- |
| `W A S D` / arrows | run (field-relative: `W` attacks the far try line) |
| `Shift` | sprint — burns stamina, so pick your moment |
| `Space` | the context button: **pass** backwards when your side has it, **quick play-the-ball** at your own restart, **dive** at the ball in defence |
| `J` | long / cut-out pass (flatter and further than a normal pass) |
| `Q` | **sidestep** — a sharp cut that wrong-foots the nearest defender |
| `E` | **dummy** — sell the pass to freeze the defenders in front of you |
| `K` | **dive** — ground the ball on the line, or dive on a loose ball |
| `C` | switch to the next defender |
| `V` | cycle camera · `1`–`6` pick one directly |
| `P` / `Esc` | pause — freezes the match where it stands (the field stays on screen); the rules panel is a button away |
| `M` | mute |

On a phone or tablet you get a virtual stick plus the context button (PASS / PLAY / DIVE), then STEP, DUMMY, LONG and SWCH — no camera button, and no tutorial cards.

### Moves

| Move | What it does | Cost |
| --- | --- | --- |
| Sidestep (`Q`) | +5.4 m/s lateral burst and a 14% speed lift for 0.4 s; the nearest defender is wrong-footed for ~0.2 s | 7 stamina, 0.85 s cooldown |
| Dummy (`E`) | freezes every defender inside 5.5 m in front of you for 0.38 s — the classic "show and go" | 1.35 s cooldown |
| Long pass (`J`) | picks a wider/deeper target and throws it flatter, for beating a compressed line | — |
| Dive (`K`) | with the ball: lunge at the try line and ground the ball (a 0.1 s grounding window instead of 0.24 s); without it: dive at the ball | — |
| Quick play-the-ball (`Space` at your restart) | rushes your own roll ball and catches defenders who are still walking back | — |
| Sprint (`Shift`) | 100 stamina, 15/s drain, 19/s regen; the HUD bar goes amber then red and sprint is cut off at 4 | stamina |

The AI uses the same moves — it steps and dummies when a defender closes, and now and then rushes its own play-the-ball.

### Cameras

Six rigs, cycled with `V` or picked with `1`–`6` (also in the pause panel):

| Key | Camera | Look |
| --- | --- | --- |
| `1` | Broadcast | the classic TV angle, high and side-on, tracking up and down the field |
| `2` | Behind ball | low and behind the attacking side looking downfield |
| `3` | Chase cam | over the shoulder of the player you are steering |
| `4` | High wide | coaching-box view with the whole line in frame |
| `5` | Sideline | across the field from the far touchline |
| `6` | Orbit | slow orbit for showing off the field |

The camera label sits above the minimap, and each rig keeps the ball in frame (there is a test for exactly that).

You always control the ball carrier in possession and the nearest defender without it. The big ring under a player marks who you have, the yellow ring marks your pass target, and the yellow line across the field shows the defensive retreat line during a restart.

## What you are looking at

Everything is generated in code — there are no image or model files in the repo, which is
what keeps the single-file build self-contained.

- **Players** are articulated humanoids: separate thigh/shin/knee and upper-arm/forearm/elbow
  rigs, hands, boots with studs, a full head (nose, ears, eyes, brows, mouth), four hair styles,
  a club jersey with shoulder yoke, collar, side panels and a numbered back, shorts with a
  contrast stripe, socks with a band, and per-player build/skin/hair variation. Contact shadows
  keep them readable when dynamic shadows are off.
- **The ground** is a 1024² procedural pitch: mowing bands, blade grain, touchline wear, a
  bump map for the light, painted in-goal lettering, 5/10 m guides, hash marks, ring and centre
  spot, plus corner flags on the apron.
- **Around it**: advertising boards on posts, four dugouts with seated subs, a trainer, kit bags,
  an esky and bottles, a five-tier grandstand with aisles and stair rails, ~3.5 k instanced
  spectators (bodies and heads), hanging banners, a broadcast camera platform and
  four floodlight towers with additive glow.
- **Light**: a sun with soft shadow maps, hemisphere fill, sky bounce, a gradient sky dome with a
  sun disc and halo, drifting cloud cards, plus a light CSS grade (vignette and warm lift) over
  the canvas.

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
  app.js          camera rigs, input, effects, game loop (renderer injected)
  render/textures.js  every surface: turf, ball, decals, clouds, crowd banners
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
