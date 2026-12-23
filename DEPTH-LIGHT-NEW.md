# Depth light: contact shading, sun lanes and lit clouds

Tribute New resolves the depth of its opaque hulls once per frame (`post.occlude` in `armada-post-new.js`) and uses it three ways:

- **Contact shading.** Turrets, wing roots and trench seams darken where surfaces meet. The radius follows distance, so fighters and capitals both get it. It is applied before anything translucent, so smoke, shields and engine light are never darkened by the ship behind them. It fades out between 5 and 14 km.
- **Sun lanes.** Hulls, rocks and wrecks in front of the star cut dark lanes through its glare. The glare goes out when the disc is covered.
- **Lit clouds.** Battlefield nebula puffs take light from the star's side, thin out where they meet rocks and hulls instead of slicing them, and clear further from the lens.

| Tier | Contact samples | Lane samples |
| --- | --- | --- |
| Low | off | off |
| Medium | 6 | 14 |
| High | 10 | 24 |
| Ultra | 14 | 32 |

Cloud lighting runs on every tier; the soft edges need depth, so they start at Medium.

When a GPU is still over budget at its lowest render scale, contact shading and lanes switch off until it recovers to 95% scale.

`?depthlight=0` turns contact shading, lanes and soft cloud edges off for comparison. `post.settings.ao` and `post.settings.shafts` set their strength.

Tests: `tests/tribute-new/depth-light.test.cjs`. Real GPU frame time has not been measured; captures so far use a software renderer.
