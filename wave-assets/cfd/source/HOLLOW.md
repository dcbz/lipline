# Hollow wedge (mode 10)
The selected recording is a two-phase VOF Navier-Stokes run, with an incident
shoreward (+x) packet and an oblique reflected packet along +z, a deeper reef
and a steep local shoaling section. Grid: 64 m domain, level 7, 0.5 m finest cells.
Bake the physical solver using Basilisk qcc -O2 -fopenmp -Wno-dimensions,
then run `OMP_NUM_THREADS=7 ../wedge-bank-longpeel10 7 1 10 7.0` inside a
new long10 directory. Export frames 0–107 at 0.0625 s spacing using
export_long10.py, then pack_vof.py (same quantized triangle/support mesh).
The recorded sequence includes the end impact; the solver ran through 7 s.
measure_forward_open.py computes the body-sized forward-connected air mask
from the original full 3D fluid field; it is a diagnostic only. Bake motion
with bake_motion.py and visual channels with bake_visual.cjs at scale 2.4.
The optional look archive includes exact foam transport, vertex optics and
the measured forward air diagnostic. If absent the shader computes appearance
from the original physical archive. No support or collision geometry is baked
into this optional archive.
