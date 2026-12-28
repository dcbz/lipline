Actual independent fluid simulation: +7% amplitude, 3 degrees incidence, same reef and angled impermeable wall. 91 exact recorded frames, no reshaped or hidden surface. The physical barrel has a greater forward opening later in the ride and real shoulder for big air. The runtime guide derives from supported actual trajectory, with finite rail and longitudinal correction ONLY for a loaded pumping approach, before the sustained dry shoulder. A deliberate full-rail/bank or dive remains independent. The entry grace is only .12s. The guide never places the rider, changes height, creates lift, ignores physical contact or hides water; actual release requires measured rising face and clear swept trajectory.
Neutral actual open tube 1.63s (nearly entire hollow ride), tiny clearance only .07s at exit. GO-only likewise clean; 6/6 early held LIP airs; 16/18 coast exits, 62/72 clean pump approaches, 57 clean aerials, max5.82m. Prior swells both spent ~.5s in <1.8m clearance during mixed-control sweeps. No zero-time air.
Legacy and compact archives identical physical frames; embedded controller/guide metadata only. Companion motion, normal, look and CFD3 data derived from exact recorded geometry.

Solver source: wedge-bank-varied.c; max level 7, side_on 0, mode 26, endtime 6.0, amplitude multiplier 1.07, incidence 3 degrees.
The saved run took 566 physical integration steps, volume 19642 to 19638. Export frames 0–90 using export_angled_long.py, measure_forward_angled19.py, pack_vof.py; bake the exact motion/look/normals using existing scripts at scale 2.4. The raw independent route guide is derived from escape 2.4, climb 2.9, spawn t=.55, z=11, off=14. It retains signature 6263c09c. Compact byte-plane/delta codec is lossless (encode_lossless_cfd.py).
The new wide swell is first by default; the heavier true closeout follows. The older original archive is retained for explicit historical comparisons; CFD62 no longer selects it during recovery. Mobile uses streaming gzip and one decoded recording per page; desktop rotation remains the established path. No iPhone hardware test was performed. Local phone-sized complete heat scored 2300; the original CFD58 recovery test preserved 479 points and 32 seconds; CFD62 repeats this recovery on the approved wide swell instead. Two/three-stroke actual touch input and all six trick actions passed; the camera is dry and unobscured across all 357 sampled frames in portrait and landscape, no abrupt neutral movement.

## Approved foundation (CFD60)

The wider A-frame first swell is the accepted gameplay foundation. Keep
the recorded fluid mesh, support/aperture/velocity samples, adjacent-frame
motion, spawn and rail/launch calibration unchanged during visual passes.
The historical original and genuine heavier closeout are separate recordings;
they do not replace this first wave on replay. See test-wide-wedge.cjs and
test-lossless-cfd.cjs for the pinned behavior and physical data checks.

CFD60 separates recorded lip-contact and wall-reflection injection at
runtime; the maximum of the two exact source channels reproduces the
original baked injection byte-for-byte. Advected foam, physical geometry,
velocities, support and riding physics are unchanged. Resolved detached
droplets and wall splash use separate secondary particle slots from
lip-impact bursts. Particle count remains 24,576 mobile/49,152 desktop.
The actual 390x844 browser completed the same 2,300-point 40-second
heat before and after the change, with matching 18.1 ms frame-time p95.


## CFD62 — retry and coast art

The normal heat-end action is Retry. During mobile navigation the
optional heavy recording can fail or the renderer can be killed. The
recovery path now returns to the approved aframe-107 recording in
single mode for the remainder of that heat, preserving time and points.
If even that download fails, the screen shows Retry instead of selecting
the old recording or repeatedly reloading. Retry uses a fresh handoff
token; a new heat restores the normal wide-first rotation. Initial-load
failure also presents Retry. The private browser fault-injection test
failed both the heavy and wide downloads, then tapped Retry and continued
on aframe-107 at 479 points and 32 seconds.

Visual-only coastline changes: level sandstone beds and vertical joints,
warm PBR grading, irregular coastal heath and ledge-grounded shrubs.
Real shoreward beach, swash and reflecting seawall geometry matrices are
byte-identical to CFD61 (test-coast-visual-lock.cjs). Same six instanced
batches; CFD scene coastline 279,732 triangles. 390x844 desktop-browser
full heat baseline 2,300 pts vs candidate 2,298 pts (normal frame-timing
variation), frame mean 16.91/17.35ms vs 16.94/17.40ms for wide/heavy;
p95 17.1/17.0ms vs 18.1/18.1ms. No JS errors. Deterministic ride and
camera regressions pass; physical archives and ride code remain exactly
unchanged. Not an actual iPhone hardware performance test.


## CFD63 — lower-skin rail recovery

A broad control sweep found a contradictory collision check: the
reachable lower-contact logic would allow a brief rise in a genuinely
open pocket, but the final per-frame height check still immediately
triggered a lip wipeout. Ordinary unarmed contact now allows that
limited recovery, subject to the same board suspension, depth, and
duration checks. When the requested step has no reachable contact, the
rail can scrub shoreward along a continuous sampled lower surface
within its existing horizontal speed bound. No positions or heights
are snapped; no new impulse or artificial air trigger. Armed air
approaches and actual deep/closing water remain subject to wipeouts.

700 representative fixed-step rail, steering, and pump runs, using the
same exact wide and heavy CFD archives: wide clean 191/350 -> 290/350
(99 previously failing runs survived, zero prior successes regressed);
heavy 252/350 -> 265/350 (13 rescued, zero regressions). Max grounded
vertical step 0.138m wide / 0.132m heavy at 90Hz. Neutral and GO-only
routes retain the prior exact scores/timing; established 18/18
takeoffs, wide ramp and all six touch tricks, camera, original true
wipeout and contact tests passed. Actual phone-sized desktop browser
reproduced a false wipeout at 3.067s after a brief ordinary up-face
rail; the same input remained on the face at 5.511s after the fix,
with the same 0.111m maximum grounded step and no JS errors.
No actual iPhone hardware test. Wave mesh, aperture, velocities,
motion, guide data, spawn and all visual/controls code unchanged.

CFD64 mobile loading: direct gzip response streams for the three appearance
companions avoid holding their compressed copies while decoding. Contact CSR
warmup reuses temporary bounds and write-cursor storage; every frame retains
its own exact offsets and triangle references. No recorded geometry,
appearance values, ride control/physics, wave selection or timing changed.
Three fresh-process local Node measurements per recording showed median
sampled peak ArrayBuffer allocation of 217.3 -> 177.1 MB (wide) and
213.1 -> 175.9 MB (heavy), including contact warmup; actual iPhone memory
was not measured. Exact decoded channels/contact refs matched both baseline
hashes; missing/truncated assets and compact 404 fallback were exercised.
Actual 390x844 browser scored 2300 in both baseline and revised full heats
with both recordings and no JS errors, comparable frame pacing. Forced
heavy and wide recovery failures correctly showed Retry and resumed the
approved wide recording at 479 points / 32 seconds. Prior CFD63 rail
recovery tests still pass on both recordings.

CFD65: optional scenery downloads no longer gate readiness beyond a 350ms
grace period. Procedural fallback is present immediately; all three PBR
channels still attach together when their group resolves. The transition
HUD retains its loading cue, including the automatic next-wave tick.
Private 390x844 browser cold-cache test delayed only the heavy-wave cliff
normal texture for 18s. CFD64 remained on the loading overlay after 6s;
CFD65 resumed heavy after about 1.3s from the overlay (479 points / 32s),
completed the full heat at 2300, and Retry returned wide 0/40. Unit tests
cover successful warm load, pending/failed image, atomic late upgrade,
required-wave recovery, HUD cue and identical locked coast geometry.
No water recordings/geometry, physics, inputs, camera or actual textures
changed; actual iPhone hardware has not been tested.

CFD66 visual reference pass: original Bodyboarding THE GAME reel
DheKlPQRNSQ used as visual inspiration, not as a source of assets.
Measured roof thickness now attenuates sea-green transmission, with
a continuous fixed-axis world noise for the flowing surface. Separate
the advected lower-surface foam from actual vertex aeration: upward
facing normal and roof/pocket gates prevent a horizontal foam field
painting the vertical barrel face. Real contact GPU spray has stronger
mist, with the same 24,576 / 49,152 particle budget and source slots.
No geometry, contact, timing, wave guide, selection, controls or physics
changed. More arched prone trim and asymmetrically raised fins in open
barrels; chest/hip support and grip stay continuous; material takes
green reflected light. Slightly closer chase only in the wide open
pocket, retaining all dry-ray, full-rig and optical checks.
Measured neutral ankle above knee (left/right) -0.029/-0.025 to
0.229/0.303 m during open barrel; max grip error < 2e-16 m, largest
grounded pose step 0.053 m. Exact previous scores neutral/pump/air.
Both portrait and landscape: wide 357/357 framed, heavy 278/278 framed,
317/317 and 237/237 prewash core clear, zero neutral sudden relocations.
All six actual touch trick tests, human/invert/spin pose, split foam
and mobile loader tests passed. Actual 390x844 A/B full heat 2300 both;
p95 18.1/18.1 ms baseline vs 18.0/18.1 ms final. No JS errors; no
physical iPhone performance test. Further AAA polish remains open.
