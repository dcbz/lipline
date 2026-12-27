# LIPLINE

[Ride the Wedge](https://dcbz.github.io/lipline/) in a 40-second heat.
Each incoming swell has its own seeded height, timing, reflected sidewash,
and reef profile. Paddle in, hold a line inside the barrel, bottom-turn
into the reflected kicker or the final closeout section, and land a trick.

**LIP arms a release**, rather than granting an arbitrary jump. A loaded
rail and rising physical surface are needed for the main lip, sidewash
kicker, or final bank. Hold LIP after takeoff for the invert, release to
recover; select forward/reverse air spins with steering, or use FINS to
roll and then trigger an ARS. A backflip may be landed backwards and
recovered with a surface half-spin. Failed landings can eject the board
and dunk the rider.

- Phone: drag left/right to carve; push up to drive down the face or pull
  down to climb. GO paddles/boosts; LIP buffers release/holds invert; FINS
  lifts the legs, spins when carving, or rolls in the air. Down + LIP
  selects a backflip. ↻ skips a wave; ◩ switches cameras.
- PC: A/D or arrows/mouse carve; W drives down/paddles; S climbs; Shift
  boosts; E arms the lip/holds invert; F lifts fins/rolls; S + E chooses a
  backflip; F then E/F chains ARS. Space duck-dives; C toggles wide camera;
  R skips a wave; M mutes; Esc ends the heat.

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
  A crest/depth and slope-dependent momentum sink approximates breaking-energy
  loss; the wave inputs are deliberately within a smaller game-scale range.
- `ride.js` samples the combined height, slopes and current at the board. The
  rail follows a player-directed offset from the moving crest, with explicit
  cross-face input and speed control instead of constant automatic steering.
  Launch depends on actual upward board contact and reflected pressure:
  LIP is a short buffer, not a vertical teleport. The physical kicker
  tracks the measured offshore-going packet, and the terminal bank raises
  its own launch section. Air follows gravity until the moving-surface landing.
- `water.js` samples the field on a surface mesh. The overturning section is a connected curved spline; the local
  lip trajectory feeds a falling jet, dense impact billows and aeration
  in the flats behind the running mouth. A solver-derived flow map and
  GPU spray animate surface details. The height solver cannot
  resolve overturning, entrained air or turbulent impacts. This is a game-scale
  simulation and is not calibrated for predicting real surf.
- `surfer.js` builds the articulated rider and board, with leading-hand nose grip, outside hand on the rail, rail-load shoulder movement and split-leg invert/recovery. Bodyboarding technique reference: Rob Barber’s [bottom turn](https://bodyboard-holidays.com/blog/how-do-i-bottom-turn-on-a-bodyboard/), [rail control](https://bodyboard-holidays.com/blog/secrets-to-perfect-bodyboard-rail-control/) and [invert](https://bodyboard-holidays.com/blog/how-to-bust-an-invert-on-a-bodyboard/) coaching notes; reference video playback was unavailable. `coast.js` builds the
  breakwall and headland. `break.js` handles spray, free-trim visual heading along the crest, and both cameras. Close chase follows the measured oblique barrel axis, seeking a dry, unobstructed view.
- `heat.js` handles the controls, score and 40-second heat.

`node test-ocean.cjs` compares the same swell against reflecting and absorbing
boundaries, checks rest and stability, and measures sidewash at the riding line.
`node test-ride.cjs` checks takeoff, inverts, surface contact, misses and wipeouts.
`node test-control.cjs` checks left/right/neutral offset response, peak
elevations across seeds, and actual touch control mapping (climb never dives).
`node test-ramp-contact.cjs` checks that passive LIP presses do not launch,
and committed approaches do. `node test-crest-trim.cjs` checks the actual
crest-relative heading, camera visibility and shared lip-impact trajectory
across seeded swells. `node test-barrel-hold.cjs` and `node test-hollow-volume.cjs`
check open duration and interior area.
See the browser tests below to check touch and desktop gameplay. Set
`TEST_AIR=1` to play through an invert and the transition to the next wave.

## Open ocean simulator

The [original simulator](https://dcbz.github.io/lipline/simulator.html) is
available separately. The following notes apply to that mode.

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

### Crest and rider pass
- Oblique incident side packets reflect offshore while retaining their along-wall movement; the initial wall solution includes its mirrored packet so the boundary starts coherent. The lip/roller rendering is still a sub-grid approximation, not a Navier–Stokes fluid volume.
- A single crest-following surface folds into the hollow. Foam from breaking energy, white lip/roller shading, and cascading spray share that surface. The ride still samples the underlying heightfield; full volumetric contact is future work.
- Continuous deforming limb meshes with fixed-length two-bone IK, a rotating torso, lead hand nose adjustment, trailing hand rail/skim/regrip, finger curl and split legs in the air.
- Run `node test-ocean.cjs`, `node test-ride.cjs`, `node test-control.cjs`, and `node test-visual.cjs` (the last needs the local Three.js build). The visual suite checks geometry, not a rendered screenshot.

### Surface spin and deeper barrel
- Carve first (either direction), then tap **FINS** on touch/mouse or press **F** on desktop. Raising the fins alone does not spin the board. Holding FINS keeps the knees bent and fins clear; a tap buffers the tuck while the 360 completes. A new spin requires a new carve and release/repress.
- The stored carve direction and strength determine angular velocity; the rider slides down the face while the board and body yaw, without swinging the chase camera. The 360 is scored independently of aerial inverts. The surface-spin friction and torque are a gameplay approximation.
- Slightly higher, narrower incoming crests and more pronounced positive/negative displacement of the connected pitching lip create a steeper face and larger hollow.
- `node test-spin.cjs` covers forward/reverse, actual 360 completion, tap/hold semantics, and no spin from lifting alone.

### Rail-drive, wedge and closeout pass
- Corrected the forward/reverse 360 labels without changing the spin animation.
- A descent stores drive; pressure into the face converts that energy into sharper rail response and down-line speed. A committed opposite-rail carve rotates actual velocity towards the pocket, including briefly negative down-line velocity; releasing the rail brings the board downline again. Moderate joystick movements still trim.
- The reflected transport is sampled across the main crest; its measured intersection strengthens and extends the same connected barrel mesh, and the approach line, speed and upward slope determine launch height. This is a gameplay approximation, not a resolved fluid/board-contact solver.
- Every break ends at a shallow bank with a final pitching lip and a wide whitewater band. The closeout offers a distinct final aerial, then the wave washes out. Landing an upright spin or invert in terminal foam is valid; the next wave waits for an aerial to land.
- `node test-turns.cjs` checks acceleration, cutback direction and recovery, larger wedge air from a bottom turn, and the barrel change with/without the reflecting wall. `node test-ride.cjs` now checks the final closeout air and foam.

### Sidewash propulsion and aerial controls
- Positive along-wall velocity carried by the reflected sidewash pushes the board along the line into the peak. The lip releases shoreward horizontal velocity at takeoff; the board naturally banks beachward with its orange slick exposed.
- Tap **LIP** to take off. In the air, LIP with a centred stick performs an invert (the slick rotates up and the legs scissor, then the board recovers), left/right + LIP performs a forward/reverse horizontal air 360, and **ROLL** (formerly FINS while airborne), or up + LIP, performs a full longitudinal barrel roll. Desktop: E, A/D + E, F or W + E. A trick must complete before a safe landing to score its bonus.
- `node test-airs.cjs` verifies reflected-flow speed gain, positive shoreward launch, slick-up invert, both yaw 360 directions, longitudinal barrel roll, and clean landings. The visual geometry test also checks the actual board orientation and fin separation; this is not a rendered phone screenshot.

### Deeper chase camera and A-frame visual pass
- Deep, low follow camera (3.35 m baseline, compared with 2.25 m before); it centres the rider lower in the frame and aims into the approaching section, keeping the seawall on the right and hollow on the left. Exact mesh-ray intersection checks choose a clear position around the fold; a small emergency foreground-only visibility aid runs only if every available sightline is blocked.
- Wave sections now peel over the shoaling bank rather than curling offshore indiscriminately. Bounded nonlinear steepening of measured reflected energy is shared by gameplay and rendering; a visible right-hand shoulder meets the main crest. Advected surface-coordinate ribbons follow the curl and foam, with warmer sun highlights and weathered sandstone.
- Compact board roughly 1.06 x .58 m, altered hand targets, independent chest/hip shifts and compression, asymmetric fin trim and a smoother return from a carve. The human remains a procedural rig.
- `node test-camera.cjs` compares the old and new camera against the exact drawn water triangles, checks projected rider framing at portrait and landscape aspects, and counts emergency occlusion handling. These and `test-visual.cjs` are geometry tests, not GPU screenshots.

### Rebuilt plunging wave and dry chase camera
- Replaced the distorted Gaussian fold with an ordered plunging crest: a monotone upper skin, rounded pitching tip, monotone returning underside, and connected rideable floor. Where the two branches overlap the underside lies between the upper skin and measured floor by construction; the curl smoothly spills when the reflected shoulder fills the hollow.
- A bounded shoaling correction steepens the *actual* shoreward riding face, not just its rendered silhouette. The player, landing checks, and wave geometry sample the same water surface. The linear shallow-water solver remains a reduced model, not a full 3D fluid simulation.
- The camera stays shoreward of the crest projection or above it. It checks the camera's near-volume against the actual wave mesh before choosing the sightline, prefers a view of the approaching shoulder, and orbits higher/outside when required. No shader cutaway. Spray fades next to the lens rather than covering the player.
- `node test-curl.cjs` checks hundreds of cross-sections for self-intersections and continuity with the physical riding floor. `node test-camera.cjs` verifies dry near-plane positions and clear player sightlines.

### Water rendering and full-rider camera
- A layered water material uses reflected sky colour, Fresnel, directional golden sun glints, advected multi-scale ripples and distinct translucent teal lip shading. The crest/roller foam is wider and its dense whitewater, warped cellular bubbles and lace are actually generated by the water shader. More breaking spray is seeded at the falling lip and fades near the lens.
- The chase camera checks the whole transformed rider rig, board corners and fins (not just one above-water point). It tries closer rear/elevated positions, fits the actual projected rider into the screen and preserves downline space. If unavoidable geometry still covers any anchor, a depth-cleared rider-only render keeps the player visible; normal views retain natural water occlusion.
- `node test-rider-camera.cjs` evaluates actual rig anchor visibility/framing during real ride samples. The optional Linux render QA uses Mesa EGL and Pillow/NumPy, renders the actual water GLSL and geometry plus an approximate lit rider, not the complete WebGL scene: `node test-render-export.cjs "$PWD" 2.4 /tmp/frame.json && python test-offscreen-render.py /tmp/frame.json /tmp/frame.png`.

### Physical lip contact and plunging whitewater
- A committed bottom turn now drives relative to the moving crest, all the way from the flats to the inside edge of the curling lip. The board cannot cross through the lip and ride on its roof: the shared face contact limit is 1.76 m from the tracked ridge including rail clearance. Steering away can recover a stalled highline; holding into the pitching lip without releasing eventually wipes out.
- Buffer LIP during the bottom turn and release at actual contact. An incoming reflected shoulder can still serve as a separate wedge ramp; committed climbs wait for contact, rather than automatically jumping from the flats. Steeper physical front-face compression keeps the high contact point above the trough.
- The lip projects outward and plunges farther down, with finite underside thickness and a clear glassy hollow where energy supports it. A real grid foam field is generated by the breaking impact in the shoreward flats, advected by the simulated transports and retained as residual whitewater. The open shoulder ahead stays clear until it breaks.
- `node test-lip-contact.cjs` verifies the board climbs over a metre, never rides across the lip, launches from real crest contact, lands a trick, and leaves foam in the flats. The curl intersections and shared rider floor remain checked by `test-curl.cjs`.

- Cutback posture follows the outside-rail hand pivot, opposite nose-corner lift and head turn toward the return arc; bottom turns lift the inside fin as the rail loads. Reference: Mundo Surf's bodyboard cutback illustration and technique guide.

### Anatomical rider and close shoulder camera
- Replaced the procedural mannequin's body with a continuous anatomical mesh derived from MakeHuman's CC0 base, adult male/athletic morphs and official MPFB skin weights. The clothed character has 13,524 vertices, 27,036 triangles and 50 deformation bones including individual fingers. The existing board, fins and bodyboarding pose solver now drive the anatomical skin. Opaque wetsuit/shorts, skin, hair, eyes and seam colours are part of the derived asset; see `HUMAN-ASSETS.md` for provenance and reproducible generation.
- The close shoulder camera prioritises a position beside and behind the upper body, rather than a far side view. It keeps the upper torso and board prominent and aims into the next section; rear fins may crop during close framing. The existing wide camera is still available, and the visibility assist prevents the lip from hiding the player.
- The cutback and bottom-turn references reinforce rail loading, head/shoulder direction and the role of the trailing fin; the skin follows the original inverse kinematics and finger grip. See Bodyboard Center's [bodyboarding manoeuvre guide](https://www.bodyboardcenter.com/en/pages/bodyboard-tricks).
- `node test-human.cjs` checks the actual skin weights, deformation and bone transforms through a bottom-turn/air sequence. The offscreen renderer now exports the posed skinned mesh along with the real water shader.

### Plunging wave and impact pass
The wave mesher now resolves the crest/overturning/returning-face branches at fixed cross-section columns. A higher rounded crown and a steeper shared shoaling face produce an air cavity rather than a shallow painted curl. The camera uses even/odd surface crossings to distinguish actual water from the air pocket beneath the roof. A separate torn falling-water curtain, shoreward foamy roller and ballistic impact particles are driven by lip strength and plunge, rather than by a static foam decal. The board uses a broad blunt nose with tapered rails and a crescent tail. Rider shoulders, spine, pelvis, arm grips and fins shift independently under rail load.

### Arched trim and open-mouth wedge
The rider now maintains lumbar extension, elbow support and forward head lift in trim and the tube; the hips remain close to the deck. The lip peels earlier, has a rounded edge and retracts more at the advancing shoulder. A multi-probe downline camera visibility score favors readable exits. A layered, impact-driven whitewater cloud (instanced turbulent billows with dense base and fine mist) supplements the falling jet and ballistic droplets. The impact effect is procedural, while the wave crest and face remain driven by the fluid solver.

### Unique wedges and textured coastline
Each new heat selects a seed, and subsequent waves use the next seed. The seed changes incoming swell height/width, the timing, amplitude, direction and spread of each oblique side packet, peel rate, and the depth of two localized shallow banks. Those inputs evolve in the same shallow-water solver; launch sections and barrels are not scripted. The canonical seed 0 stays stable for regression tests. A moderate highline carve was tested against eight different seeded swells; every one reached a barrel and retained a launchable section.

The coastal masonry now uses a beveled, chipped block mesh with tileable sedimentary albedo and bump detail, while cliff layers overlap in sandstone shelves. The shoreline still batches its objects for mobile performance. The foam cloud shader skips invisible instances.

### Water optics and riding refinement
The surface uses measured arc length around each curved cross-section instead of an x-coordinate decal. Multi-scale analytic noise gradients perturb the actual tangent basis of the water, producing coherently flowing capillary ripples, sky/cloud reflections, Schlick Fresnel and microfacet sunlight. Foam uses turbulent grain, pores and opaque aeration instead of the large cellular outline pattern. The lip's foam density is tied to its physical tip location; the rising whitewater billows have finer breakup. Clear-water fragments skip foam shading.
The rider's hands now align the anatomical palm and knuckle axes to the rail, the legs trail more naturally with lighter lateral separation, and the chest/head respond to measured water movement and the upcoming lip. Close-camera fallback samples additional shoulders only when normal lookahead is obstructed.

### Breaking lip spray
- Dynamic droplets are small in world space, are stretched along their projected motion, and slow under drag. A separate layered impact roller and rising whitewater packets follow the plunging trajectory. The old planar transparent curtain is retained only as diagnostic geometry, not drawn.
- `node test-spray.cjs` checks particle size, finite ballistic coordinates, emission strength and restart reset for both quality modes. `node test-impact.cjs` checks both falling and impact packets along with the hollow air pocket. Visual QA still needs WebGL 2.

### Coastal environment
The shoreline now uses a continuous textured sandstone and beach mesh with stepped bedding, two distant terrain layers, varied hipped and modern roofs, sea-facing glazing and balconies, and separate batched Norfolk pine, gum and scrub canopy geometry. A softly shaded procedural cloud field and warm fill light give depth without extra texture downloads. The coast test checks connected terrain, actual roof geometry, textured foliage, and a 440k input triangle ceiling (current coast: about 406k, versus 396k before).

### Barrel clearance and rider contact
The curling return rejoins the solved water farther offshore, giving a taller, wider hollow without changing the rideable floor. The chase camera tests a near-lens cone and searches alternate dry shoulders, prioritizes the actual visible core, and rejects smoothing paths that hide the rider. Board pitch/rail attitude follows its sampled planing chord, fin flex responds to the surface, and decorative roller height is suppressed only under the planing footprint so whitewater does not bury the board. A rare visibility fallback remains for blocked dry/core geometry or multiple hidden limbs. The surface is still a procedural overturning closure on a shallow-water solver, not a fully resolved three-dimensional fluid simulation.

In the 175-frame rig-camera regression, fallback decreased from 84 to 18 frames; zero wet camera positions, near-cone hits or core framing failures. Four additional wedge seeds sampled 72 frames (zero wet positions, one near-cone hit). The contact-floor QA sampled 121 vertices under the rider with maximum 0.124 m deviation from the solved floor. Use `node test-rider-camera.cjs`, `node test-water-material.cjs`, `node test-camera.cjs` and `node test-curl.cjs` to reproduce.

### Connected peeling lip
The sub-grid curling sheet now samples a world-fixed, tapered crest profile, shared by the water and falling-lip particle meshes. Neighbouring samples are weighted by crest continuity, not switched with a binary coherence flag. The shallow-water solution, riding floor and launch collision remain unchanged. The filter preserves separate hollow and spilling shoulders rather than connecting unrelated crests.

`node test-peel.cjs` samples 20,400 sections from five seeded wedge rides: at 0.4 m spacing, abrupt changes in horizontal curl extent greater than 1 m fell from 350 to zero (maximum 3.10 to 0.82 m). The 99th percentile second difference fell from 1.68 to 0.27 m, and the maximum hollow width remained 3.38 m. The original cross-section, rider contact, camera and impact regressions remain in place.

### Reference-driven extended invert
The invert now extends hips away from the deck and reaches toward two rail grips, with a separately timed scissor and fin orientation along the shins. The pelvis, ribcage, elbows, wrists, knees and fins articulate independently; a non-collinear knee pole keeps recovery from flipping IK solutions. The same launch, slick-up roll, scoring and landing physics remain intact. During this trick the chase camera pulls back and looks closer to the actual board/fin anchors rather than cropping the extended pose.

`node test-invert-pose.cjs` measures the full 90 Hz animation: hip separation increases by 0.23 m, the thigh split reaches 122 degrees, fin tips span 2.01 m with 1.17 m vertical separation, and wrist-to-grip error stays within 6 mm. The pose returns to trim. `node test-invert-camera.cjs` checks actual extended aerials in three seeded waves and both screen orientations (118 camera samples, zero wet or out-of-frame samples). The old and new actual skinned meshes were compared in WebGL, and the new invert was triggered in the playable game.

### Complete ride lifecycle and compact air spins
Playable heats now spawn in a paddle-in state, ahead of a moving swell, with alternating arm/fin movement and a physical catch followed by the drop into planing trim. Neutral catches automatically; GO helps paddle, and holding back can miss the takeoff. The new `Line.startRide` entry is used by initial and subsequent waves; `Line.create` retains the already-planing canonical fixture for older mechanic regressions.

A full ride now has meaningful failures: missed takeoff, lingering under a pitching lip, lost rail/hitting the wall, and an unfinished late aerial. Wipeouts eject a tumbling, independently moving board shoreward and upward while the rider is carried below the surface, tumbles, resurfaces and then advances to a new swell. The camera searches for a dry sightline to the separated board. A late trick is not automatically shortened to guarantee a landing. A final ramp leads into a broad, aerated terminal roller across every line; steering and repeated launching are locked out during the short whitewater runout. Successful early tricks and a closeout invert remain scoreable.

Both forward/reverse aerial 360s now lift and draw the ankles toward the hips, arch the chest and use a stable knee solver, followed by a landing extension. The actual WebGL game was playtested through a highline wipeout/resurface/automatic next-wave transition and the seeded paddle, closeout, reverse 360 and crash frames were visually inspected.

`node test-ride-lifecycle.cjs` verifies catches, traversable seeded sections and terminal runout on seven seeds, four distinct wipeout paths, separated board, submerged/resurfaced player, and early forward/reverse 360 and terminal invert landings. `node test-air-spin-pose.cjs` tests the actual skinned rig through both spin curves (feet lift and move nearer the hips, with an arched chest). The terminal roller remains a game-scale closure on the shallow-water solution rather than a full three-dimensional breaking-wave simulation.

`node test-wipe-rig.cjs` verifies the actual separated board world transform in 53 wipeout poses, including 29 submerged samples, a clean reattachment at the next paddle-in, and fully aerated terminal mesh coverage across the playable corridor (405/405 sampled vertices).


### Held inverts, anatomical air-spin hinge and advancing closeout
Press LIP/E to launch, then hold LIP/E in the air for an invert. A short tap still completes the usual invert. Holding maintains the full slick-up layback, and release triggers recovery; landing while held inverted causes a wipeout. The touch/keyboard hold state is separate from the one-shot launch edge, with release-to-land feedback.

The forward and reverse air 360s now retain the thighs trailing the board and flex the shins in the anatomical backward direction. Femur and tibia lengths are fixed; directional blending returns to straight trim without a knee flip. The fins follow the flexed shin axis, rather than remaining flat relative to the board.

The terminal roller no longer exists as a whitewater bank before the wave arrives. At each row, the advancing measured crest gates the onset of aeration, which starts ahead of that lip and expands laterally; as the roller develops, the overhanging lip retracts rather than continuing through the whitewater. The physical contact height and render share this roller closure. At a representative closeout row, five seeds reach 2.07–3.21 m curl projection, then collapse to 0.63 m as the row becomes fully aerated. The same seven seeded waves still catch and reach terminal runout, and a closeout invert remains possible.

Run `node test-hold-invert.cjs`, `node test-air-spin-pose.cjs`, and `node test-terminal-collapse.cjs` for the dedicated regressions; live-game WebGL frames were inspected before and after collapse, at the held apex, and at the corrected reverse 360 pose.


### Wider hollow, longer invert window, backflip and ARS
The curved lip throws farther and higher before falling. Overhang reach increased from 4.58 m to 5.42 m; the maximum hollow width rose from 3.38 m to 4.22 m and the average actual cross-sectional air area rose from 3.96 to 5.82 square metres across five deterministic swells (about 47% more room). The solved riding floor and continuous crest-profile filter remain intact. The whitewater still develops as the same lip collapses; it is not pre-existing.

A slightly stronger measured reflected-lip impulse gives committed wedge airs more time. Invert entry and recovery are quicker; release near the surface adapts smoothly to available airtime rather than requiring an overly long return. A held apex for 75 ticks (0.83 seconds) then release and safe closeout landing is regression-tested. Landing while still held inverted remains a wipeout.

- **Backflip:** after launching, hold S/down-climb and tap E/LIP in the air. Execute a backward pitch flip with a late half-yaw, land tail-first, and slide through a continuous surface 180 to recover downline. The recovery carries existing momentum and ends in foam if the jump was the closeout.
- **ARS:** launch, tap F/ROLL, then tap E/LIP or F/ARS a second time during the roll. The current roll finishes before the added air 360; steer at the second input to choose spin direction. A late/incomplete trick can wipe out.
- `node test-combo-airs.cjs` checks both inputs, reverse ARS, backward touchdown, smooth 180 recovery and both tricks on four ordinary seeded wedges and the terminal launch. `node test-combo-camera.cjs` checks both screen orientations, and `node test-hollow-volume.cjs` integrates the actual air pocket beneath the lip.


### Rounder interior and barrel chase view

The inside of the plunging lip now follows a tangent-matched C-shaped curve: the wall briefly goes offshore from the shared floor, turns vertically and arches back over the rider. The connected crest filter holds a wider hollow farther ahead as the wave peels; the tip continues to drop into its own foamy impact zone. A ragged, aerated falling curtain and billowing impact mist are generated by the same moving lip. These are procedural breaking-wave closures, not resolved fluid dynamics.

The barrel chase camera queries the measured inner pocket’s floor, roof and width, prioritizes dry points with clear rig anchors, and aims along the slanted peeling crest. This exposes the inner face below the roof rather than aiming at the open shoulder. It retains the existing airborne, wipeout and outside-wave camera behavior.

The signed actual pocket-area integration measures 7.22 m² mean (previous mesh 5.82 m²), with a mean width of 3.13 m. In 53 representative inside-barrel camera samples across three seeds, the measured C return, dry camera, unobstructed core and at least two visible inner-face points were present in all frames; the downline air-window probe was visible in 47/53 frames. Run `node test-barrel-view.cjs`, `node test-hollow-volume.cjs`, `node test-curl.cjs`, and `node test-peel.cjs`. The rendered mouth is wider and the visible interior is continuous, but the exact organic oval mouth, wave texture and foam volume remain visual improvement targets.

### Daylight, scanned coastal PBR materials, flow map and GPU spray

The scene now renders to an offscreen linear color buffer (half float when supported) and uses a two-pass, low-resolution soft-knee bloom, emissive sun core, depth-aware screen-space sun scattering, and a restrained final color/edge pass. The sun and primary key light share a direction; handcrafted wave and spray colors are converted to linear space before composition. Sun shafts are a screen-space approximation of volumetric scattering, not a ray-marched 3D participating medium.

The beach, strata and green cap now form a continuous 241-by-61 vertex eroded landscape with irregular coves and sandstone ledges, rather than the old coarse stepped landscape. Real [CC0 PBR albedo, normal and roughness maps](textures/ASSETS.md) are self-hosted and used for the headland, breakwall and beach, with procedural fallback if textures cannot load. Weathered individual rocks, a wider wet/dry sand strip, moving distant shorewash, and smoother foliage shading add detail. The coast remains batched (six instance meshes; about 439,000 triangles including the distant headland layers).

A dynamic 105 × 213 signed velocity flow map is sampled from the actual shallow-water transport fields (main wave plus sidewash, divided by depth). The water shader uses two-phase texture advection along its curved surface coordinates, including foam and ripple detail, and increases local breakup with reflected transport. The flow map changes surface appearance; it does not modify the physics or launch collision.

Crest and impact spray use a GPU analytic particle system on WebGL 2: 49,152 desktop and 24,576 mobile-budget static particles, 256 emitter slots, a 32-tick history at 24 Hz, gravity/drag in the vertex shader, and age-dependent size and opacity. The past emitter position is retained at particle birth to avoid teleporting droplets with the crest. The CPU keeps the board wake and local wall spray, with the previous CPU wave spray available as a compatibility fallback. Immediate mist occlusion of the rider is reduced during ordinary riding, without removing the breaking lip or the terminal foam/wipeout.

Narrow portrait framing adapts chase distance and aim; the 390 × 844 regression covers 114 frames in three seeds (55 in the barrel), with no wet lens or core anchor outside the frame. This is browser geometry testing, not an iPhone GPU performance benchmark.

Run `node test-lighting.cjs` (HDR/fallback target and pass sizes), `node test-portrait-camera.cjs`, `node test-flow-map.cjs` (signed field agreement to within 0.024 m/s), `node test-gpu-spray.cjs` (emitter history, expiration, two budgets and static particle position buffers), `node test-coast.cjs` (geometry/material groups and triangle budget), and the earlier wave, camera and trick regressions. The coast and wave were also inspected in actual WebGL2 during several representative views.

### Sustained hollow sections and shape-driven launch ramps

The crest now holds its projecting crown while the reflected shoulder is opening, delays the plunging drop until the wave has advanced across the shallow bank, and feathers the longitudinal transition through a broader coherent crest filter. The open part of the barrel has only a thin falling veil; its thicker impact billows arrive behind the open mouth instead of collapsing the chamber ahead of the rider. Board wake is now confined to the local three-dimensional planing face rather than painting a long diagonal stripe through the hollow. The terminal whitewater still arises from the advancing crest. The geometry remains folded, with the physical floor shared between rendering and riding.

A new `Ocean.launchRamp(x,z)` profile concentrates measured opposing sidewash across the crest into a distinct outer shoulder, shoreward of the maximum curling projection, and shapes a separate final closeout bank. These displacements are sampled by the same physical heightfield used by the board, camera and rendered water geometry. The outer ramp does not fill the inner barrel. It is not a trigger placed on a flat surface or a decorative patch.

LIP now **arms** the takeoff for a short window. On a flat or high trim line the button does nothing by itself. A proper main-lip approach requires measured up-face motion and contact; the separate wedge shoulder requires actual ramp height, reflected energy, a rising path and contact near its release edge; the final ramp requires its actual rising surface. The initial height is the current sampled water contact, and upward launch velocity is calculated from the actual board trajectory and contact-face slope plus bounded reflected pressure. The user must choose a line and carve into the section. A clean air that lands out in the flats can ride out rather than being falsely scored a wipeout for leaving the tube.

- `node test-barrel-hold.cjs`: matched five-seed comparison increased continuously open windows from 0.93–2.13 seconds to 3.93–5.47 seconds, and mean lip clearance from 1.37 m to 1.80 m. The new acceptance checks require at least 320 open frames, every seed holding more than 3.5 seconds, and mean clearance above 1.65 m.
- `node test-ramp-contact.cjs`: 383 neutral LIP presses during ordinary trim produce zero aerials; six matched input approaches launch with measured vertical rise, five from the distinct outer ramp and one from main-lip contact, and all land a roll. Disabling the reflecting wall removes the outer kicker. The final closeout and held invert, backflip/180 recovery, ARS, wipeout and rail tests remain active. Old neutral-jump test inputs were changed to explicit bottom-turn approaches via `test-ramp-pilot.cjs`; the pilot is test-only and not used in the game.

The actual WebGL ramp approach, airborne departure, and later sustained barrel were inspected on seeded rides. The exact photo-like oval entrance and more detailed, opaque, organic whitewater remain visual refinements; the current closure is not a resolved 3D fluid solver.

## Experimental volumetric wave

Try [the opt-in volume test](https://dcbz.github.io/lipline/?volume=1). The default game remains unchanged. This prototype uses an offline simulated 3D free-surface liquid shell and the existing solved board-contact surface. See [VOLUME-WAVE.md](VOLUME-WAVE.md) for the two bake generators, asset format, limitations and tests.

### Air release controls
Hold LIP (touch) or E (keyboard) before and while driving up the face. Pull the touch stick down or steer left / hold S to climb. A tap also buffers release through the drop. Holding LIP arms the next physical contact, but does not lift the board off flat water. Release the button after takeoff; press again for an air trick. The terminal bank also supports a physical release if the board reaches its rising section. `test-human-air.cjs` drives the real pointer and keyboard handlers using time-based human inputs, not solver-aware ramp selection.

## Complete naturally breaking fluid experiment

[Play the new FLIP-derived wave](https://dcbz.github.io/lipline/?volume=1). See [NATURAL-FLUID.md](NATURAL-FLUID.md) for the unbroken-swell simulation, connected mesh, actual board contact sampling and regression tests. The old shell is available at ?volume=shell.

### Loaded rail and easier physical ramp approach (CFD53)

The current default wave includes a small steering-assistance corridor derived from a successful, unassisted ride along the actual CFD surface. It is tied to the recording signature, uses raw spatial/time coordinates, and is disabled for any different recording until independently regenerated and tested. The assistance only operates while LIP is armed and the rider intentionally carves up the face; it applies bounded rail and downline velocity corrections, not position, upward force, or a timed launch. A rider already on the corridor needs no correction. Ease off the rail or disarm LIP for ordinary free trim.

On mobile, **hold LIP with one thumb and pull the stick down with the other** as the barrel develops; GO is optional. The board still has to cross a rising physical face and clear the swept water surface. Air tricks require a fresh press after release.

Ordinary riding uses a damped, anticipated lower-interface contact response; direct loaded contact is retained on the open ramp. Plunging lips still cause physical wipeouts. Regression commands: `node test-ramp-accessibility.cjs`, `node test-contact-continuity.cjs`, `node test-cfd-aframe-route.cjs`, `node test-real-wipeout.cjs`, and the two camera orientations. To generate a guide for a new validated recording, use `node wave-assets/cfd/source/generate-ramp-guide.cjs path/to/wave.cfd.gz` and retest all routes before replacing the matching guide.

### Supported takeoff and mobile control cues (CFD54)

The paddle and drop now retain a short supported planing phase before a held climb/LIP is applied, with a slightly longer entry when adding GO. An early hold carries forward without needing a second press. LIP held alone does not suppress ordinary trim. Actual ramp rise and swept water clearance still determine the launch; a mistimed later lip hit still wipes out. The touch stick area is visible before dragging, with matching directional cues and separate FINS/GO controls. `node test-takeoff-buffer.cjs` tests 18 early held-input approaches and neutral/GO/LIP-only rides; `node test-real-wipeout.cjs` tests a genuinely missed later section.

### Rail pumping and barrel escape (CFD55)

After dropping in, alternate the vertical stick up (down-face) and down (up-face), or W/S on desktop. Two deliberate strokes of roughly a third of a second per direction build sustained rail momentum. Release the stick to trim out; when the actual open shoulder appears, hold LIP and pull down to hit the outside ramp. GO is optional. Work is accumulated from descent relative to the crest and measured rising fluid under the loaded rail, then applied as bounded planing speed and temporary rail authority. The bounded downline trim correction follows the real measured corridor only with earned pump momentum and releases on a sustained open shoulder. No position, height or launch impulses are faked; the real contact and dry swept release gates are unchanged. `node test-pump-exit.cjs` verifies pumping without LIP can escape and that a player can then choose a launch with a .10–.40s reaction delay. A matched three-pump benchmark reaches 18.77m/s downline versus 15.47m/s without pumping at 2s, and finishes 42m farther down the real bank. Held or rapid-tapped rail input cannot repeatedly award pump energy.


### Independent A-frame swell rotation (CFD56)

The default game starts on the original CFD55 recording, then alternates between it and a heavier independently solved swell at the **same** wall and submerged bank. The second recording uses a 3.5% stronger incident packet in the two-phase fluid solver; its hollow and collapsing lip develop from the recorded water geometry, not procedural mesh deformation. The second barrel has a 25.53 m measured simultaneous collapse span instead of 7.91 m on the original; it can shut down into foam or be escaped with loaded rail pumping and a real outside-ramp release. The two recordings keep their own fingerprint-checked steering reference and smooth camera entry.

The game downloads the next compressed recording in the background, warms its actual contact geometry at the transition, swaps only a complete recording, and keeps the current swell on failure. The known-good original remains first. No new level or separate location is introduced.

Regression coverage: original pump, takeoff, air and wipeout tests remain unchanged. `node test-heavy-wedge.cjs` checks a supported closed barrel with no forward opening, real foam, a pump-only exit, physically measured outside launch and landing, and a late missed air that runs out safely. `node test-wedge-recordings.cjs` checks independent assets, matching wall, no back-to-back repeats and guide fingerprints. `PACKED=wave-assets/cfd/aframe-1035.cfd.gz node test-cfd-aframe-route.cjs` checks eight rides and all six aerial tricks. The stronger recording's 324 timing patterns produced 253 clean exits, 146 clean airs and 50 wipes; it is intentionally a more demanding swell.

### Phone-safe swell handoff (CFD57)

Phones and memory-constrained or narrow browsers now load a new document for a different recorded swell rather than keeping two decoded 3D oceans and GPU meshes alive. The local heat handoff preserves points, remaining time, wave number, seed, and camera selection. A visible loading screen provides a return to the original wave. A failed alternate download automatically resumes on the original, repeating it for the remainder of the heat instead of retrying the unavailable alternate indefinitely. No recording is preloaded into JS memory in phone mode. Desktop still prefetches compressed archives but has a bounded 1.8-second transition wait and abortable asset fetches. An optional single-wave safety link uses ?single=1.

Test with `node test-swell-transition.cjs` for state preservation, memory-mode selection and cancelled stalled requests. The full 40-second neutral phone-width heat and a forced unavailable alternate companion were replayed in a real browser without losing points or restarting the timer. Actual iPhone hardware remains untested.
