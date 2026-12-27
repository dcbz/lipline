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
