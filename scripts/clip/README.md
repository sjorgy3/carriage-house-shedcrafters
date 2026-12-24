# The home page's build clip

`public/video/build-wide.*` (computers) and `build-square.*` (phones) are drawn from the 3D designer's own models.
To change the sheds, order or timing, edit `clip.js`, then on a Mac, from the project folder, for `wide` and again for `square`:

```bash
node scripts/clip/render.mjs wide /tmp/clip-wide 24
swift scripts/clip/encode.swift /tmp/clip-wide public/video/build-wide.mp4 1240000   # 860000 for square
node scripts/clip/poster.mjs wide /tmp/clip-wide
```
