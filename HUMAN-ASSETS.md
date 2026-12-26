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
