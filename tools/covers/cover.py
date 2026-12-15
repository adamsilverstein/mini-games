# /// script
# requires-python = ">=3.10"
# dependencies = ["google-genai", "pillow", "numpy"]
# ///
"""Make the cover art at the top of a game's README.

    uv run tools/covers/cover.py gen GAME [-n 3] [--raw-dir DIR]
    uv run tools/covers/cover.py finish GAME RAW.png

gen reads games/GAME/media/cover-prompt.md, builds the prompt from
tools/covers/prompt.txt, writes the full prompt back into that file and
asks the image model for N raw pictures, with the game's screenshot strip
as the reference.

finish snaps one raw picture to its own pixel grid and the 19 palette
colours, sets the title in Jersey 10 and saves cover-neon.png and its
sepia twin, cover-sepia.png, next to the prompt.
"""
import argparse
import glob
import json
import os
import re
import sys
import time
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
MODEL = 'gemini-3-pro-image'
FONT = ROOT / 'design-system/fonts/jersey-10-latin-400-normal.woff2'
WIDTH = 1376

# Palette roles in tokens.css order. Sepia is the same roles in the sepia look.
ROLES = 'ink void night dusk haze mist paper hot hot-deep ice ice-deep volt volt-deep moss moss-deep ember ember-deep ultra ultra-deep'.split()
NEON = '05030f 0e0a24 1a1440 2a2163 6c5ce0 aea7e6 f4f0ff ff3d9a 9c1463 3de8ff 12779c ffe65c b3791a 5dfc9a 128a5a ff7847 a8321c a77bff 5a2fc2'.split()
SEPIA = '0c0805 1c140d 2b2015 44331f 8a6d48 c7ad84 ecdcbb e0b56c 8a6a3a b39a78 6b573c fff6d6 b89a5e 93794a 55432a e8623a 8c2f17 75603f 45351f'.split()


def rgb(hexes):
	return np.array([[int(h[i:i + 2], 16) for i in (0, 2, 4)] for h in hexes], dtype=float)


def lab(a):
	a = a / 255.0
	a = np.where(a > 0.04045, ((a + 0.055) / 1.055) ** 2.4, a / 12.92)
	m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
	xyz = a @ m.T / np.array([0.9505, 1.0, 1.089])
	f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
	return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def read_spec(game):
	"""About, scene and title from the game's cover-prompt.md."""
	path = ROOT / 'games' / game / 'media/cover-prompt.md'
	text = path.read_text()

	def section(name):
		m = re.search(r'^## ' + name + r'\n+(.*?)(?=\n## |\Z)', text, re.S | re.M)
		if not m:
			sys.exit(f'{path}: missing "## {name}"')
		return m.group(1).strip()

	title = re.match(r'`([^`]+)`\s+(top|bottom)-(left|right)', section('Title'))
	if not title:
		sys.exit(f'{path}: Title should look like `Tide|pool` top-left')
	return {
		'path': path,
		'text': text,
		'about': section('About').lstrip('> ').strip(),
		'scene': section('Scene').lstrip('> ').strip(),
		'title': title.group(1),
		'v': title.group(2),
		'h': title.group(3),
	}


def build_prompt(spec):
	tpl = (HERE / 'prompt.txt').read_text().strip()
	return tpl.format(about=spec['about'], scene=spec['scene'], space=f"{spec['v']} {spec['h']}")


def api_key():
	if os.environ.get('GEMINI_API_KEY'):
		return os.environ['GEMINI_API_KEY']
	found = glob.glob(os.path.expanduser('~/.claude/plugins/cache/*/nano-banana-image-editor/*/.nano-banana-config.json'))
	if not found:
		sys.exit('Set GEMINI_API_KEY, or set up the nano-banana-image-editor plugin.')
	return json.load(open(sorted(found)[-1]))['gemini']['apiKey']


def gen(args):
	from google import genai
	from google.genai import types

	spec = read_spec(args.game)
	prompt = build_prompt(spec)
	ref = ROOT / 'docs/screenshots' / f'{args.game}.png'
	block = (
		f'## Prompt\n\nSent to `{MODEL}` (16:9, 2K) with `docs/screenshots/{args.game}.png` as the only reference image. '
		'Built by `tools/covers/cover.py` from `tools/covers/prompt.txt`; edit the sections above, not this one.\n\n'
		f'```text\n{prompt}\n```\n'
	)
	text = re.sub(r'\n## Prompt\n.*\Z', '', spec['text'], flags=re.S).rstrip() + '\n\n' + block
	spec['path'].write_text(text)

	client = genai.Client(api_key=api_key())
	cfg = types.GenerateContentConfig(
		response_modalities=['TEXT', 'IMAGE'],
		image_config=types.ImageConfig(aspect_ratio='16:9', image_size='2K'),
	)
	out_dir = Path(args.raw_dir)
	out_dir.mkdir(parents=True, exist_ok=True)
	for i in range(args.n):
		out = out_dir / f'{args.game}-{i + 1}.png'
		for wait in (20, 40, 60, 0):
			try:
				r = client.models.generate_content(model=MODEL, contents=[prompt, Image.open(ref)], config=cfg)
				break
			except genai.errors.ClientError as e:
				# The image model allows a few requests a minute; wait out a 429.
				if e.code != 429 or not wait:
					raise
				print(f'rate limited, trying again in {wait} s')
				time.sleep(wait)
		# The model can return draft images from its thinking before the final one; keep only the final one.
		for part in r.candidates[0].content.parts:
			if part.inline_data and not getattr(part, 'thought', False):
				Image.open(BytesIO(part.inline_data.data)).save(out)
				print('saved', out)
				break
		else:
			print('no image:', r.text)


def pixel_size(gray, lo=3.0, hi=16.0):
	"""The size and offset of the art's pixels along one axis, from where colour changes."""
	edges = np.abs(np.diff(gray, axis=1)).sum(0)
	x = np.arange(edges.size)
	best = []
	for p in np.arange(lo, hi, 0.02):
		z = (edges * np.exp(2j * np.pi * x / p)).sum() / edges.sum()
		best.append((abs(z), p, (np.angle(z) / (2 * np.pi) * p) % p))
	top = max(b[0] for b in best)
	# Fractions of the true size line up with the same edges, so take the largest strong one.
	score, p, phase = max((b for b in best if b[0] > 0.7 * top), key=lambda b: b[1])
	# A change at diff index i means a new art pixel starts at i + 1.
	return p, phase + 1, score


def snap(im, px=None):
	"""Sample the middle of every art pixel and map it to the nearest palette colour."""
	a = np.asarray(im.convert('RGB'), dtype=float)
	gray = a.mean(-1)
	# A soft picture has no grid to find; --px gives the size and only the offsets are found.
	lo, hi = (px, px + 0.01) if px else (3.0, 16.0)
	px, ox, sx = pixel_size(gray, lo, hi)
	py, oy, sy = pixel_size(gray.T, lo, hi)
	p = (px + py) / 2 if abs(px - py) < 0.5 else px
	cols = np.arange(ox + p / 2, a.shape[1] - 1, p)
	rows = np.arange(oy + p / 2, a.shape[0] - 1, p)
	# Average a small patch at each centre to steady dithers and soft edges.
	r = max(1, int(p / 4))
	acc = np.zeros((rows.size, cols.size, 3))
	for dy in range(-r, r + 1):
		for dx in range(-r, r + 1):
			yy = np.clip((rows + dy).astype(int), 0, a.shape[0] - 1)
			xx = np.clip((cols + dx).astype(int), 0, a.shape[1] - 1)
			acc += a[yy][:, xx]
	acc /= (2 * r + 1) ** 2
	d = ((lab(acc)[:, :, None, :] - lab(rgb(NEON))[None, None]) ** 2).sum(-1)
	print(f'pixel size {p:.2f} (x {px:.2f} {sx:.2f}, y {py:.2f} {sy:.2f}), grid {cols.size} x {rows.size}')
	return d.argmin(-1)


def set_title(idx, title, v, h):
	"""Set the title in Jersey 10 on the art grid: paper letters, an ink outline and drop shadow."""
	gh, gw = idx.shape
	lines = title.split('|')
	size = max(16, round(gh * (0.24 if len(lines) == 1 else 0.18)))
	font = ImageFont.truetype(str(FONT), size)
	mask = Image.new('L', (gw, gh))
	draw = ImageDraw.Draw(mask)
	draw.fontmode = '1'
	text = '\n'.join(lines)
	spacing = -round(size * 0.22)
	stroke = max(2, round(size / 28))
	box = draw.multiline_textbbox((0, 0), text, font=font, spacing=spacing, stroke_width=stroke)
	margin = round(gh * 0.07)
	x = margin - box[0] if h == 'left' else gw - margin - box[2]
	y = margin - box[1] if v == 'top' else gh - margin - box[3]
	align = 'left' if h == 'left' else 'right'
	shadow = Image.new('L', (gw, gh))
	ImageDraw.Draw(shadow).multiline_text((x + stroke, y + stroke * 2), text, font=font, fill=255, spacing=spacing, align=align, stroke_width=stroke, stroke_fill=255)
	outline = Image.new('L', (gw, gh))
	ImageDraw.Draw(outline).multiline_text((x, y), text, font=font, fill=255, spacing=spacing, align=align, stroke_width=stroke, stroke_fill=255)
	draw.multiline_text((x, y), text, font=font, fill=255, spacing=spacing, align=align)
	idx = idx.copy()
	idx[np.asarray(shadow) > 127] = ROLES.index('ink')
	idx[np.asarray(outline) > 127] = ROLES.index('ink')
	idx[np.asarray(mask) > 127] = ROLES.index('paper')
	return idx


def finish(args):
	spec = read_spec(args.game)
	idx = snap(Image.open(args.raw), args.px)
	idx = set_title(idx, spec['title'], spec['v'], spec['h'])
	gh, gw = idx.shape
	scale = max(1, round(WIDTH / gw))
	media = spec['path'].parent
	for pal, name in ((NEON, 'cover-neon.png'), (SEPIA, 'cover-sepia.png')):
		img = Image.fromarray(idx.astype('uint8'), 'P')
		img.putpalette(rgb(pal).astype('uint8').flatten().tolist())
		img = img.resize((gw * scale, gh * scale), Image.NEAREST)
		out = media / name
		img.save(out, optimize=True)
		print('saved', out.relative_to(ROOT), f'{img.width} x {img.height}', f'{out.stat().st_size // 1024} KB')


def main():
	ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
	sub = ap.add_subparsers(dest='cmd', required=True)
	g = sub.add_parser('gen', help='ask the image model for raw pictures')
	g.add_argument('game')
	g.add_argument('-n', type=int, default=3, help='how many pictures (default 3)')
	g.add_argument('--raw-dir', default=str(HERE / 'raw'), help='where raw pictures go (default tools/covers/raw, ignored by git)')
	g.set_defaults(fn=gen)
	f = sub.add_parser('finish', help='snap a raw picture and set the title')
	f.add_argument('game')
	f.add_argument('raw')
	f.add_argument('--px', type=float, help='art pixel size in raw pixels, when the picture is too soft to find it')
	f.set_defaults(fn=finish)
	args = ap.parse_args()
	args.fn(args)


if __name__ == '__main__':
	main()
