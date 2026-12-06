"""snap.py IN OUT_NEON OUT_SEPIA [GRID_W] - snap a generated cover to one pixel grid and the design system palette."""
import sys
import numpy as np
from PIL import Image

ROLES = 'ink void night dusk haze mist paper hot hot-deep ice ice-deep volt volt-deep moss moss-deep ember ember-deep ultra ultra-deep'.split()
NEON = '05030f 0e0a24 1a1440 2a2163 6c5ce0 aea7e6 f4f0ff ff3d9a 9c1463 3de8ff 12779c ffe65c b3791a 5dfc9a 128a5a ff7847 a8321c a77bff 5a2fc2'.split()
SEPIA = '0c0805 1c140d 2b2015 44331f 8a6d48 c7ad84 ecdcbb e0b56c 8a6a3a b39a78 6b573c fff6d6 b89a5e 93794a 55432a e8623a 8c2f17 75603f 45351f'.split()

def rgb(h): return [int(h[i:i + 2], 16) for i in (0, 2, 4)]
def lab(a):
    a = a / 255.0
    a = np.where(a > 0.04045, ((a + 0.055) / 1.055) ** 2.4, a / 12.92)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = a @ m.T / np.array([0.9505, 1.0, 1.089])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)

src, out_neon, out_sepia = sys.argv[1:4]
grid_w = int(sys.argv[4]) if len(sys.argv) > 4 else 344
im = Image.open(src).convert('RGB')
grid_h = round(grid_w * im.height / im.width)
small = np.asarray(im.resize((grid_w, grid_h), Image.BOX), dtype=float)
neon, sepia = np.array([rgb(h) for h in NEON]), np.array([rgb(h) for h in SEPIA])
d = ((lab(small)[:, :, None, :] - lab(neon.astype(float))[None, None]) ** 2).sum(-1)
idx = d.argmin(-1)
scale = 1376 // grid_w
for pal, out in ((neon, out_neon), (sepia, out_sepia)):
    Image.fromarray(pal[idx].astype('uint8')).resize((grid_w * scale, grid_h * scale), Image.NEAREST).save(out, optimize=True)
