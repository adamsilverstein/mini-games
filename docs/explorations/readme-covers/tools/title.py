"""title.py IN OUT "Title" X Y [SIZE] - set a title on a snapped cover in Jersey 10, on the art grid."""
import sys
from PIL import Image, ImageDraw, ImageFont
src, out, text, x, y = sys.argv[1:6]
size = int(sys.argv[6]) if len(sys.argv) > 6 else 80
im = Image.open(src).convert('RGB')
small = im.resize((im.width // 2, im.height // 2), Image.NEAREST)
d = ImageDraw.Draw(small); d.fontmode = '1'
font = ImageFont.truetype('jersey-10-latin-400-normal.ttf', size)
d.multiline_text((int(x), int(y)), text.replace('|', '\n'), font=font, fill='#f4f0ff', stroke_width=2, stroke_fill='#05030f', spacing=-size // 5)
small.resize(im.size, Image.NEAREST).save(out, optimize=True)
