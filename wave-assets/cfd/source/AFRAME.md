# A-frame physical wedge (mode 11)

Same real two-phase PLIC-VOF tank and rock-wall reflection as HOLLOW.md.
This incident group is spatially tapered, with longer incoming wavelength,
a slightly curved reef and local end shoal. The secondary group approaches
the impermeable wall obliquely, keeping its reflected alongline momentum.
No analytic air ramp or fitted wave cross-section is added at render time.

Run the Basilisk solver at level 7 (0.5 m finest cells) for 7 s:
`OMP_NUM_THREADS=7 ../wedge-bank-longpeel11 7 1 11 7.0` from a new
long11 run directory. Export frames 0–110 at .0625 s cadence using
export_long11.py, retaining the exact quantized triangle/support data
and incident-crest tracking metadata. Pack with pack_vof.py. Use
measure_forward_open.py on the export and measure_mouth_view.py on the
raw volume to diagnose connected air and direct downline exit rays.
Bake motion with bake_motion.py and visual archive with bake_visual.cjs
at game scale 2.4. The latter includes physical forward air diagnostics.

Initial control tracking follows the dominant recorded incoming crest
offshore rather than an unrelated shoreward rise. A single contiguous
wide aperture is selected per cross-section. Only presentation and
handling assistance use those derived fields; actual collision and release
remain the exact recorded liquid surface and measured contact trajectory.
The GPU mist pass uses the original recorded high-energy impact emitters,
not a separate water wall.
