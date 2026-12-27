Actual independent fluid simulation: +7% amplitude, 3 degrees incidence, same reef and angled impermeable wall. 91 exact recorded frames, no reshaped or hidden surface. The physical barrel has a greater forward opening later in the ride and real shoulder for big air. The runtime guide derives from supported actual trajectory, with finite rail and longitudinal correction ONLY for a loaded pumping approach, before the sustained dry shoulder. A deliberate full-rail/bank or dive remains independent. The entry grace is only .12s. The guide never places the rider, changes height, creates lift, ignores physical contact or hides water; actual release requires measured rising face and clear swept trajectory.
Neutral actual open tube 1.63s (nearly entire hollow ride), tiny clearance only .07s at exit. GO-only likewise clean; 6/6 early held LIP airs; 16/18 coast exits, 62/72 clean pump approaches, 57 clean aerials, max5.82m. Prior swells both spent ~.5s in <1.8m clearance during mixed-control sweeps. No zero-time air.
Legacy and compact archives identical physical frames; embedded controller/guide metadata only. Companion motion, normal, look and CFD3 data derived from exact recorded geometry.

Solver source: wedge-bank-varied.c; max level 7, side_on 0, mode 26, endtime 6.0, amplitude multiplier 1.07, incidence 3 degrees.
The saved run took 566 physical integration steps, volume 19642 to 19638. Export frames 0–90 using export_angled_long.py, measure_forward_angled19.py, pack_vof.py; bake the exact motion/look/normals using existing scripts at scale 2.4. The raw independent route guide is derived from escape 2.4, climb 2.9, spawn t=.55, z=11, off=14. It retains signature 6263c09c. Compact byte-plane/delta codec is lossless (encode_lossless_cfd.py).
The new wide swell is first by default; the heavier true closeout follows. Older original archive remains available as a recovery fallback. Mobile uses streaming gzip and one decoded recording per page; desktop rotation remains the established path. No iPhone hardware test was performed. Local phone-sized complete heat scored 2300; injected failure of the next companion recovered to original with preserved 479 points and 32 seconds. Two/three-stroke actual touch input and all six trick actions passed; the camera is dry and unobscured across all 357 sampled frames in portrait and landscape, no abrupt neutral movement.

## Approved foundation (CFD60)

The wider A-frame first swell is the accepted gameplay foundation. Keep
the recorded fluid mesh, support/aperture/velocity samples, adjacent-frame
motion, spawn and rail/launch calibration unchanged during visual passes.
The original fallback and genuine heavier closeout are separate recordings;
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
