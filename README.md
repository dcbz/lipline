# LIPLINE

[Ride the breakwall](https://dcbz.github.io/lipline/) in a 40-second heat.
Wedge Reef has two rebounds per 12-second wave. The Right gives you a 13-second
line to set up a single hit. Slab Point closes out after 10 seconds.

Steer toward the pocket on the left for barrel points. Watch the pulse bounce
off the wall on your right. Line up with the crossing peak and hit **LIP**
when it lights up. Hit it again on the way up to invert. Land inside the face
to bank the trick. New waves arrive automatically.

- Phone — drag on the left to steer, push up to drive or pull down to climb and
  dive. Hold GO to boost. Use ↻ to skip a wave and ◩ to switch cameras.
- PC — A/D, arrows or mouse to carve, W to drive, S to climb, Shift to boost,
  Space to dive and E or click for LIP. C toggles the wide camera, R skips a wave, M mutes, Esc ends a heat.

Serve the directory with `python3 -m http.server 8765` and open
<http://127.0.0.1:8765/>. WebGL is required.

## Breakwall engine

The main game draws a perspective scene built from geometry. It does not load a
reference frame or background painting. The original artwork remains in the repo
as design reference.

- `ocean.js` solves the linearized shallow-water equations on a 209 × 425
  staggered grid with 0.625 m cells and a 30 Hz fixed step. It evolves elevation
  and depth-integrated horizontal flux over a reef with variable depth. A finite
  oblique swell and side packets start as separate fields so we can measure
  returned energy. The stone wall has zero normal flux. Other edges absorb waves.
- `ride.js` samples the combined height, slopes and current at the board. The
  rail has trim assistance to hold a playable line. Launch depends on the
  measured shore-opposing flow, speed and position on the face. Air follows
  gravity until the board meets the moving surface.
- `water.js` samples the field on a surface mesh. Foam, a swept lip on steep
  crests, wind chop and spray approximate breaking. The height solver cannot
  resolve overturning, entrained air or turbulent impacts. This is a game-scale
  simulation and is not calibrated for predicting real surf.
- `surfer.js` builds the articulated rider and board. `coast.js` builds the
  breakwall and headland. `break.js` handles particles and both cameras.
- `heat.js` handles the controls, score and 40-second heat.

`node test-ocean.cjs` compares the same swell against reflecting and absorbing
boundaries, checks rest and stability, and measures sidewash at the riding line.
`node test-ride.cjs` checks takeoff, inverts, surface contact, misses and wipeouts.
See the browser tests below to check touch and desktop gameplay. Set
`TEST_AIR=1` to play through an invert and the transition to the next wave.

## Open ocean simulator

The [original simulator](https://dcbz.github.io/lipline/simulator.html) is
still available from the menu. The following notes apply to that mode.

Waves are not animations. Every wave on screen is computed by a shallow-water
equations (SWE) solver running live on a 304×304 staggered grid over a 2.4 km
domain, with a bathymetry generated fresh every session — and in **big-wave
mode** those waves are 30-50 m walls: 18-second groundswells shoaling over a
bar crest in 12-20 m of water. The waves you ride are what the solver, the
sand and the swell happen to conspire to build.

### Comic edition

The playable renderer uses a close chase camera, animated graphic ocean and foam
shaders, a higher-density local sea mesh, twin rail spray, and a shaped,
articulated rider with neoprene panels and fins. The coast has denser foliage and
layered sandstone shading, while the HUD is kept compact over the action.
`cover.webp` is concept artwork for the intended visual direction; the game itself
remains procedural real-time 3D rather than a playback of the cover image.

Keyboard: `W/↑` paddle · drive down the face · `A D / ← →` or mouse steer ·
`S/↓` run back up to the lip (rides) / sit down (paddle) · `Shift` sprint (spends
the BOOST gauge, surfing recharges it) · `E` slash / hit lip · `Space` duck-dive ·
`R` respawn · `M` mute.

## On a phone
It runs in the mobile browser with touch controls (landscape is best, nothing to
install):
- **Drag the left half** = analog stick: side-to-side steers and carves; push up to
  paddle / commit down the face; pull down to duck-dive / run back up to the lip
- **GO** = paddle + sprint · **LIP** = slash / hit the lip · **⟲** = respawn
- phones auto-select a lighter render tier (no MSAA, one solver substep/frame,
  lower pixel ratio)

Tap any spot and let the ocean loading bar fill. Touch and desktop use the same
chase camera and physics. You can steer with one thumb while holding GO with the other.

## Big-wave scaling

"20× bigger" is not a multiply of η — a 40 m wave can't break in a bathtub.
The whole world scales: ~8.4× lengths (285→2400 m, 8→60 m offshore), ~2.5×
time (5-7 s windswell → 14-20 s groundswell), Froude-consistent velocities
(rides top out at 50-60 km/h, celerity ~24 m/s). Every gate — engagement
depth, planing threshold, tube radii (4.5-30 m), camera clearances, fog,
spray — is in the scaled meters/seconds, and the camera marches its sightline
to stay above the back of the swell so the wave never blocks you ("behind the
wave" fix). Barrels get a swept translucent lip sheet stitched to their live
contour spines.

## What's actually simulated

| System | Model |
|---|---|
| Ocean | Nonlinear shallow-water equations (C-grid, leapfrog, wet/dry fluxes), 304² over 2400 m. Bicubic (Catmull-Rom, limiter-guarded) resampling in the vertex shader so 8 m grid cells read as smooth faces. |
| Bathymetry | Beach shelf + zig-zag longshore bar + reef peak + rip channels, randomly seeded per session; bar wiggle makes peaks, sections and slabs emerge. |
| Swell | Main groundswell train (14-20 s, oblique phase-tilted crests, peaked Stokes-like profile, grouped by noise → **sets**) + a west cross-swell that injects the **wedge** train; their collision lines stack the biggest walls. |
| Breaking | `B = max(2.35·env/(D+0.5·env), (|∇η|/0.7)·gate(D))` — depth-limited breaker criterion (H≈0.85h) plus a steepness gate; quadratic dissipation on real crests only, which also drives foam, the curl field, and the mean **setup/rip currents** (radiation stress + Jacobi projection). |
| Barrels | Plunge-crests over the bar get a contour-walked spine, advected downwave; radius grows while breaking sustains and collapses otherwise. A lip sheet is swept along the spine — the roof you see behind you. |
| Rider | Buoyant planing body: gravity along the free surface, drag collapse at planing speed, one-sided crest grip, orbital + Stokes + current coupling, `Dη/Dt` air detection, duck-dive, hold-downs. Catch the wave when its shoulder overtakes you. |

## Verification

`node game.js [right|slab|wedge]` runs ~250 s of ocean headless and asserts
stability, breaking statistics and tube/ride events (expect max|η| 30-50 m,
40-80 barrels per session, clean SIM OK). There's also a
`?auto=<spot>&speed=1-5` URL hook for render tests.

`node test-geometry.cjs` additionally checks that the rider geometry and transforms
remain finite in every gameplay mode.

For browser startup tests, serve the checkout with `python3 -m http.server 8765`.
With `playwright-core` and its matching browsers available, run
`node test-start.cjs desktop right`, `node test-start.cjs phone slab`, and
`node test-start.cjs webkit wedge`. Use `node test-start.cjs small wedge` to
test a small phone with storage blocked. These tests click or tap the menu and
wait for the game clock to advance. Set `TEST_URL` to test a deployed build.
