# Coastal PBR maps

These are CC0 assets from Poly Haven (https://polyhaven.com/license), used under the public-domain dedication. The three map sets are self-hosted; no runtime dependency on Poly Haven or another third-party asset host.

| Files | Source | Creators |
| --- | --- | --- |
| `cliff_*` | [Cliff Side](https://polyhaven.com/a/cliff_side) | Dario Barresi and James Ray Cock (photography), Jenelle van Heerden (processing) |
| `stone_*` | [Worn Rock Natural 01](https://polyhaven.com/a/worn_rock_natural_01) | Dimitrios Savva (photography), Rob Tuytel (processing) |
| `sand_*` | [Coast Sand 01](https://polyhaven.com/a/coast_sand_01) | Rob Tuytel |

Maps were retrieved from the asset API, checked against the published source MD5, and converted to WebP for game delivery. Albedo maps are sRGB; OpenGL tangent-space normal maps and scalar roughness maps are linear. The distant cliff and beach normal maps are 512², and the near breakwall stone normal is 1024². All normal maps use lossless WebP compression. Metalness is zero. The textures do not include the user's reference imagery.
