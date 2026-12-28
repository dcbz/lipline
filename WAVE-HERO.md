# CFD70 — A-frame swell variation
CFD69's default higher-resolution wedge, textured athlete, coastline,
water optics and game controls remain the foundation. This release adds
a separately simulated wider-shelf swell to the normal rotation, not
a separate level or a render-only modification. The first wedge and
previous approved wide fallback remain unchanged.

## Physical simulation
Same original GPL Basilisk PLIC-VOF two-phase solver and impermeable
angled wall, physical incident bearing 3 degrees. Eight independent
cross-section screens identified a gentler shelf that held an open
curl longer. Run the existing `wave-assets/cfd/source/wedge-bank-round-hi.c`:
```
qcc -O2 -fopenmp wedge-bank-round-hi.c -o wedge-bank-hero -lm
OMP_NUM_THREADS=7 ./wedge-bank-hero 8 0 26 6.0 1.10 3 3.5
```
Observed 1,711 solver steps, 4,073 real seconds, 97 complete saved
snapshots from 0 to 6 seconds. Water volume 19,752 to 19,741 raw m³.
A 3.5 m extra bank span rather than 2.5 m, and incident amplitude
1.10 rather than 1.07; same physical reflection and coast. No geometric
stretch, hollow tube overlay, opposing synthetic wave or artificial ramp
added. Mesh, support/roof, physical contact, motion and aeration are all
from the same numerical frames.

Actual forward-open area 26.427 vs 25.255 raw m², continuous open line
7.342 vs 6.593 m (11.4% longer); maximum width 3.458 vs 3.308 m; useful
forward duration 1.000 vs 0.938 raw seconds. A separate exact mesh
comparison over the gameplay window gives 1.955 vs 1.804 m median
coherent width and 3.370 vs 3.184 m² median cross-section area. More
substantial lip and separate outside shoulder. No implication that
every swell guarantees an exit. This variant is deliberately more
demanding; pump to get outside and time the lip. A straight trim or
an ordinary missed section can end in genuine foam.

## Playability and camera
Both steering guide paths are *independently recorded actual rides*;
the second is used only when the player holds the climb/LIP request
under the roof. The normal pump guide is unchanged for other swells.
The optional candidate-only forward-pocket trim checks the next
actual measured interface. It cannot set rider position, lift,
collision, or launch state. The authored unassisted routes reproduce
and land with the guide disabled; guide fingerprints bind the exact
wave and each measured entry. `generate-hero-guide.cjs` validates
the primary route and `--buffered` independently replays the other.
The true physical reference ramps reach 3.18 and 4.82 m, and real
touch-controlled replay lands all six aerial moves (2.32 m peak).
320/350 ordinary rail/steer patterns finish cleanly, 33/36 ordinary
pumps finish cleanly, 27 patterns still produce real lip catches
and board ejection. All six buffered climb approaches land. 72/72
timed pump approaches clean, 35 clean landed airs, and 18/18 coasts
clean. Previous CFD69 easier-exit tests are unmodified. No iPhone
hardware test claim.

Candidate-only camera aim scores actual forward-connected air points
across its bending barrel rather than looking exclusively toward a
fixed coordinate. Candidate anticipates physical lower-surface rise
and keeps fixed lens/trailing character framing. The approved CFD69
camera path remains untouched. `test-wedge-sightlines.cjs` runs
matched archived mesh and optical companions and measures in-frame
dry sightlines only when a real body-sized opening exists. Test
portrait and landscape and distinguish the deliberate closeout from
pre-wash rider visibility.

## Asset and verification
- Physical CFD2 blocks SHA256
  b0e69cb0b92e3eb66ad4516dc54b3c4b7e039a309f45b2e40d897c9b15e9e785.
- Lossless desktop/mobile decoded appearance, flow, geometry and
  contact index digest:
  354b179689f38f78cdac7a7cb7e37a73df0d691f10e4b984d5e993545de5c5ce.
- Independent recorded route fingerprints f810b088 and 757d68c2.
- Exact current water shader and previous wave recordings preserved.
- Tests: `node test-hero-codec.cjs`, `node test-hero-recordings.cjs`,
  `node test-hero-rail.cjs`, `node test-hero-wedge.cjs`,
  `node test-hero-tricks.cjs`,
  `ASPECT=.462 EASED=1 STEM=aframe-hero node test-wedge-sightlines.cjs`
  and the same with `ASPECT=1.777`. Existing handoff, retry and
  mobile loader tests remain supported.
