# Rider asset sources

This is an original clothed game character derived from **MakeHuman / MPFB**
art assets under the project's [CC0 asset license](https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md)
and the [MPFB asset license](https://github.com/makehumancommunity/mpfb2/blob/master/LICENSE.md).
No GTA assets, game models, or proprietary textures are used. The body mesh,
morphs and rig weights are from the following official source files.
The game character's wetsuit paint, fin/board, posing, and integration are
LIPLINE-specific work.

Source file (local build filename) | Git blob SHA
--- | ---
[base.obj](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj) | d26635e9326e3cca30778fd7b9c00062b03cce09
[caucasian-male-young.target](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/targets/macrodetails/caucasian-male-young.target) (male.target) | c3b82f92c5ced85599199cd184b0faf3b3fc6881
[universal-male-young-maxmuscle-averageweight.target](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/targets/macrodetails/universal-male-young-maxmuscle-averageweight.target) (athletic.target) | b7c039c7f463fe1f1721b9ab269c7248d9c4f2f7
[rig.game_engine.json](https://github.com/makehumancommunity/mpfb2/blob/master/src/mpfb/data/rigs/standard/rig.game_engine.json) (rig.json) | e0903a1bc1ed7aae1516b1a8d0fe3085bbc6e5f0
[weights.game_engine.json](https://github.com/makehumancommunity/mpfb2/blob/master/src/mpfb/data/rigs/standard/weights.game_engine.json) (weights.json) | c9366e4bfe5d1af69c66ebdf4065874b996af6b1
[basemesh_vertex_groups.json](https://github.com/makehumancommunity/mpfb2/blob/master/src/mpfb/data/mesh_metadata/basemesh_vertex_groups.json) (groups.json) | b7604262dd96d6a6428645897340f10b8a84142e

To regenerate the derived asset, save these files under the names in parentheses
(or base.obj where unchanged) into a directory and run
`python generate-rider.py /path/to/sources rider-human.js` (NumPy required).
The resulting asset is packed vertex geometry, skin weights, and custom
vertex colour/morph processing. Helper geometry is removed except the eyes;
the character is fully in opaque surf sportswear.

The MakeHuman and MPFB programs themselves are GPL/AGPL; their CC0 graphics
assets are separate. Only the art assets are incorporated here, not their
program logic.

## Wet rider art pass

The rider's fabric, fitted cuffs/panels, stitching, zipper, wet skin,
and wet hair are original procedural material fields authored in bind-pose
coordinates. Six distinct Three.js standard PBR surfaces use local-space
color, roughness and derivative-filtered micro-height/normal detail; no new
third-party textures or licenses are required. The scalp locks are generated
from the clothed CC0 head surface and parented to the existing head bone.
The board's deck, rail and slick and the fin rubber/blade have separate
physical material responses. Run `node test-rider-surface.cjs` to validate
the material hooks, invariant bind-pose coordinates, geometry and attachments.

## Grounded rider articulation (CFD61)

Visual-only lumbar/ribcage lift keeps the pelvis on the deck; the actual
recorded aperture controls the extra lift so the heavy closeout can still
force a low profile. The physical pump stroke drives compress/extend,
independent rail grip slides and fin pitch, rather than a generic
cyclical animation. Existing arm/leg IK and aerial tucks remain supported.
No board root, wave mesh, physical ride or camera code changed.

On the real approved wide swell, neutral chest-to-hip separation rises
from 0.151–0.168m to 0.166–0.183m; the climb phase reaches 0.199m.
The two pump phases move the trailing hand about 0.039m and the leading
hand about 0.033m while retaining its exact IK grip. Hip heights and
actual riding scores are unchanged. Run `node test-wide-posture.cjs`,
`ASPECT=.462 EASED=1 node test-wide-camera.cjs` (or `STEM=aframe-1035`
for the heavier recording), and `node test-wide-tricks.cjs`.
Both camera layouts and all six aerial moves passed. A private 390x844
browser baseline/candidate completed the same 2,300-point heat with
matching frame pacing. No direct iPhone hardware benchmark.

## Athletic rider rebuild (CFD67)

Inspired by the user's new reference, rebuilt the original game athlete
from the exact pinned CC0 MakeHuman/MPFB source files above. Stronger
athletic and male morphs; modest dorsal latissimus, trapezius, scapula and
lumbar sculpt with unchanged authoritative rig topology, regenerated
bone landmarks and normalized weights. Adult shirtless bodyboarder
wearing fully opaque tailored navy boardshorts, fin socks, subtle arm
strap, slimmer charcoal rubber pockets/blades and rest-space garment
piping/drape, wet skin detail; no model/texture copied from the reference.
13,524 vertices, 27,036 triangles, 50 bones unchanged in count. Actual
neutral/pump/air score equal to CFD66, grip error <2e-16m, max grounded
pose step .053m, neutral chest/hip arch .170-.195m and raised ankles.
Wide 357/357 and heavy 278/278 framed in portrait/landscape, all prewash
core clear and no abrupt neutral camera relocations. 32/32 human air
approaches, six real touch tricks, spin/invert pose, wipeout and six
PBR surfaces verified. Actual 390x844 browser completed 2300 points,
frame-time p95 16.8ms on both swells, no JavaScript errors. No direct
iPhone hardware benchmark. Water shader, real wave geometry, physics,
control, camera, loading and selection unchanged. Further wave shape
evaluation is separate, not a mesh-only visual deformation.

## Photographic hero and camera pass (CFD69)

The body mesh uses seam-split texture UV vertices with copied welded
normals (14,677 vertices, same 27,036 triangles and 50 bones). A licensed
photographic albedo makes the skin less uniform; the source skin is
reduced to 2048 pixels and cloth-covered UV triangles are themselves
painted opaque in the distributed atlas. The wet micro-normal, clothing
and gear material remain procedural and bind-space stable. Short02's
approved MakeHuman barycentric mapping binds the hairstyle to our exact
morphed head. The fitted 2,061-vertex, 3,344-triangle hairstyle uses
photographic color/alpha and normal maps at 1024 pixels. All three WebP
maps load asynchronously with a groom and skin fallback on stalled or
failed downloads. No source texture contains player or user data.
These are CC0 system assets from the official
[MakeHuman CC0 system pack](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html);
each .mhmat/.mhclo explicitly confirms CC0 (2020). Precisely:
- skins/young_caucasian_male/young_lightskinned_male_diffuse.png SHA256 862a26e335e958b70534cb5f0d7c47ef30ab148a56c42b3e9da969cf76f12963
- hair/short02/short02.mhclo SHA256 625736cdb73e6d094df6e5a2df18f371781f1d2cd37b0ae15795c5d7051c3ec2
- hair/short02/short02.obj SHA256 48f979114adfa712165a69cc55c45a70831af1fb3cba8e2a89120f0c87407b64
- hair/short02/short02_diffuse.png SHA256 47fe33831a3929567c733356dd66243116e05df2ace1f884ddca0080b728229f
- hair/short02/short02_normal.png SHA256 2cfac7619f8eec77dd90df979d912415058f4f0fc16940cba40a8eb1ae6d74b5

To regenerate with NumPy and Pillow:
`python generate-rider.py /path/to/pinned_sources rider-human.js /path/to/young_lightskinned_male_diffuse.png textures/rider-skin.webp /path/to/short02`.
The player has stronger lumbar extension, independent shoulder/rail
grip articulation, curved asymmetric short bodyboard fins, and
anatomical ground knee flex constrained against the actual water surface.
Hidden legacy limb geometry no longer rebuilds per-frame. The higher
resolution wedge has a nearer, trailing shoulder camera; exact
collision/ray constraints remain. The cliff silhouette is steeper,
fractured and layered with actual ledges and denser coastal vegetation.
The locked shoreline, reflecting wall, CFD wave data, water shader,
control and trick physics are unchanged. Verify with
`node test-hero-art.cjs`, the wide posture, round camera and round tricks
tests, and the coastal lock tests.


## Facial material correction (CFD71)

The obsolete scalp cutoff included the forehead, nose, cheeks and eye
sockets, and the shader mistook dark scalp colors for clothing. The
regenerated asset encodes three explicit per-vertex head, scalp, and eye
labels. The face uses skin pigment; only the anatomically curved scalp
hairline receives hair pigment. Separate eye shading restores centered
irises and restrained brows. The existing fitted hair, UVs, topology,
bone landmarks, weights and all non-head positions are unchanged.
`node test-hero-art.cjs` checks frontal head labels, exclusive eye/scalp
regions and both loaded/offline material paths.
