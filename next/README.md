# LIPLINE production slice — first playable presentation experiment
This is a separate entry point, not the current game replacement. It references the exact same physical recordings, ride solver, coastline, UI, retry and loading logic as the current entry. It does not create a fake wave, extend the wave duration, or change scoring/assists. Native engine parity remains future work.

The roof/face zigzag was reproduced with the exact same physically simulated input replay. The optical material multiplied absolute world-space coordinates by a rapidly varying anisotropy scale where the roof joins the lower face, squeezing many noise periods into a few pixels. The fixed metric axis removes that seam without changing geometry, contact, normals or precomputed wave data.

The rider reuses the pinned CC0 MakeHuman/MPFB source and original board/fins (see ../HUMAN-ASSETS.md). The fitted short-sleeve neoprene is now a separate clipped, skinned mesh with matching skin weights, a continuous collar/hem/sleeve silhouette, and wave-shaded materials. The air-pose timeline has a discrete tucked entry, extended invert hold and compact recovery following physical trick progress; hands still target the board and the shared skeleton/anchors are retained.

Aerial framing gradually widens and tilts using the actual rig anchors instead of following a fixed subject point. The geometry-safe lens path and stable wipeout behavior remain unchanged. No native Unity build has been tested: the editor is not installed on the available Mac.

Validation:
- `node next/test-slice.cjs`
- `node test-invert-pose.cjs next/surfer.js`
- `node test-multisection-tricks.cjs`
- Browser A/B: exact physical replay at 90 Hz, same trim, barrel, shoulder exit, invert hold, recovery and landing. Position, time and score match the original; actual invert landing +1001, total 1471.5338.
- Actual iPhone-profile WebKit startup and ride, plus CDP mobile Chromium touch GO/LIP air and clean landing; same-recording Retry requests zero wave files. This is not actual iPhone hardware confirmation.
