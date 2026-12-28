# CFD72 — readable rail and forward-current carry

The previous tests exercised finely timed pump sequences, but independent
ordinary-LIP timing tests found just 36 landed airs in 128 approaches across
four real CFD swells. Holding LIP now loads the rail, including with a neutral
thumb, and buffers the attempt under a roof. A deliberate downward-face stroke,
cutback or dive takes precedence; manual pumping, fin control, and the strict
physical ramp contact, clearance sweep and ballistic launch remain.

A light neutral-rail correction favors the measured open lower-face corridor,
without moving height or position. The longer/harder swells are still less
forgiving; a true closing wall or mistimed climb can still wipe out. The default
wave has 32/32 landed airs in the direct input matrix and 20/20 under the real
touch event implementation, versus 14/32 and zero neutral LIP-only launches
before. Across all four swells the matrix now lands 87/128 attempts.

Forward wash transport is interpolated between recorded velocity frames.
Only positive alongline components contribute, with oblique-direction
weighting; opposing head-on flow cannot contribute. Existing GO and pump drive
do not stack the new extra assist. A controlled neutral 107 ride showed a
measured additional downline speed of 0.26 m/s, no added launch impulse.
The visual direction channel uses the same signed-flow projection.

No wave shape, recording, rider, aerial launch validity, or camera changes.
Run `node test-accessible-lip.cjs`, `node test-easy-lip-touch.cjs`,
`node test-sidewash-carry.cjs`, and the existing round/hero wedge, trick,
rail, restart and camera tests. This is a control and directional-current
improvement, not a new hydrodynamic geometry solution.
