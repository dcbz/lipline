# Wedge revision 49 — physically reflected, extended break

This recording is one incident swell interacting with a rotated real
impermeable tank boundary. The reef is part of the two-phase PLIC-VOF
solver, not a rendered or player-specific ramp. The offshore spectral
parameters were chosen by a higher-resolution 2D section screen (case B)
then calibrated in the 3D tank. The rock wall in beach coordinates is
z = -6 + 0.85(x + 11), not a second wave or an opposing boundary ridge.
The actual current supplies the reflected alongline momentum.

Solver source: wedge-bank-long26.c, mode26, max level7 (0.5m
adaptive cells). Run in a new directory:
OMP_NUM_THREADS=7 ../wedge-bank-long26 7 0 26 7.0

Export frames 0–90, 16Hz, with export_angled_long.py, mark spawn
t=.65,z=7,off=9 in the manifest, then pack with pack_vof.py. The long
downline domain uses 2mm mesh coordinate quantization (meshUnitMM=2)
so positions beyond 32.767m cannot overflow. Support heights and
velocity retain mm precision. Generate physical connected forward
aperture with measure_forward_angled19.py, then bake_motion.py and
bake_visual.cjs at scale2.4. The optical and spray channels derive from
actual local fluid closure, droplets and recorded flow near the slanted
wall. They are not additional solid waves.

The board contacts the continuous interpolated lower fluid interface.
Explicit carves override neutral exit assistance. Air release requires
measured actual climbing, board rise and an unobstructed 90Hz sweep
against the upper physical skin, with horizontal momentum redirected
shoreward. The recorded live surface is never reshaped for a trick.

Verified route (touch): drive down the face at ride time .8s, then
hold LIP while climbing from 1.15s. With the default spawn, eight seed
replays land genuine late air (about 2.24m above local water, launch
position continuous), after about 1.94s in the actual barrel. The
same physical aerial supports invert, forward/reverse 360, barrel roll,
backflip and ARS. Neutral input enters actual closure foam, not a
scripted second wave. See the route, contact, precision and runout
regression tests.

## Supported takeoff (CFD51)

The underlying 91-frame physical recording and its optical/motion channels are unchanged. The bundle manifest now chooses a tested paddle-in at raw time 0.7, raw downline z 10.5 and 14.5 world metres from the moving ridge. Its validation route is lower-face drive at ride time 0.75 s, climb/arm at 1.0 s. These are test timings, not hidden gameplay automation.

The neutral board remains supported throughout paddle-in, drop and ride (maximum surface separation 0.17 m versus the former 3.71 m and 0.87 s unsupported drop). All 43 ordinary steering patterns finish in actual whitewater, while a deliberately mistimed armed lip climb still produces a wipeout. The six tricks and four camera configurations pass on the unchanged measured ramp. Terminal whitewater transition uses actual landed foam and closure, not just the previous takeoff's time threshold.

Recorded frame payload SHA-256 (uncompressed bytes following the CFD2 manifest): cb0fb6dfc9a80681f9ad94ced0db8ebd567dc253d9fd501e391e59a5e4d890f7. No mesh, contact, velocity, spray or aperture samples were altered.
