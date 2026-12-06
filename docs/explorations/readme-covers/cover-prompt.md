# Cover prompt

One shared template. Only the scene sentence changes per game, and the game's own screenshot strip goes in as the reference image.

```
Wide cover illustration for a retro mobile mini game about <one line>. <Scene: hero, setting, the one thing that goes wrong, where each sits in the frame>. <STYLE> <DARK> <NO TEXT>
```

**STYLE**

> Style: crisp hand-placed pixel art at a fairly high resolution, drawn like an illustration, on a dark ground. Match the attached in-game screenshots: the same characters, the same sprite shapes and the same chunky pixels, scaled up into one cover scene. Strictly limited flat palette: near-black indigo #0e0a24 and #1a1440 for the ground, #2a2163 for far shapes, magenta #ff3d9a for the hero, cyan #3de8ff, yellow #ffe65c for lights and rewards, mint #5dfc9a, orange #ff7847 for danger, violet #a77bff for distance, off-white #f4f0ff highlights. One-pixel near-black outline on characters, none on scenery. Shade with dither patterns, never gradients. No blur, no glow, no anti-aliasing, no photo texture. Light from the top left. Every pixel is a clean square on one grid.

**DARK**

> Keep the picture dark overall: about two thirds of the frame is near-black indigo, with color on the characters and a few lights.

**NO TEXT**

> No text, no letters, no numbers, no digits, no signs, no interface, no border, no frame. Ignore the text and the score display in the reference screenshots.

## After generating

```sh
python tools/snap.py raw.png covers/<game>-neon.png covers/<game>-sepia.png 688   # one grid, 19 palette colors, sepia twin
python tools/title.py covers/<game>-neon.png out.png 'Stack|cat' 40 40 110        # optional title in Jersey 10
```

`tools/gen.py` is the call that made these (Gemini 3 Pro Image, 16:9, 2K, one reference image).
