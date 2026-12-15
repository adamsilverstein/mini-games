# Cover prompt: Snowball

The cover at the top of the README. To make it again, edit the sections below and run the commands in [tools/covers](../../../tools/covers/README.md).

## About

> a snowball rolling down a moonlit mountain, growing as it rolls, racing an avalanche to the village

## Scene

> A big round white snowball with skiers, a small snowman and a sledge stuck in it rolls down a dark violet moonlit slope from the upper left toward the lower right, leaving a trail. Green pine trees and grey-violet rocks with snow caps line the slope. Behind it at the top left a white avalanche wall with tumbling snow lumps pours down the mountain. Far below at the bottom right a tiny village with yellow lit windows and smoking chimneys waits. A pale crescent moon and stars in the near-black sky.

## Title

`Snow|ball` top-right

## Prompt

Made with Figma's image generator (`gemini-3.1-flash-image`, 16:9) with no reference image, since `gen` was out of Gemini API credits. This is the `tools/covers/prompt.txt` prompt without its lines about the reference screenshots. The picture was too soft for `finish` to find its grid, so it ran with `--px 5.74`.

```text
Wide cover illustration for a retro mobile mini game about a snowball rolling down a moonlit mountain, growing as it rolls, racing an avalanche to the village. A big round white snowball with skiers, a small snowman and a sledge stuck in it rolls down a dark violet moonlit slope from the upper left toward the lower right, leaving a trail. Green pine trees and grey-violet rocks with snow caps line the slope. Behind it at the top left a white avalanche wall with tumbling snow lumps pours down the mountain. Far below at the bottom right a tiny village with yellow lit windows and smoking chimneys waits. A pale crescent moon and stars in the near-black sky. Style: crisp hand-placed pixel art at a fairly high resolution, drawn like an illustration, on a dark ground. Chunky 16-bit era game sprites scaled up into one cover scene. Strictly limited flat palette: near-black indigo #0e0a24 and #1a1440 for the ground, #2a2163 for far shapes, magenta #ff3d9a for the hero, cyan #3de8ff, yellow #ffe65c for lights and rewards, mint #5dfc9a, orange #ff7847 for danger, violet #a77bff for distance, off-white #f4f0ff highlights. One-pixel near-black outline on characters, none on scenery. Shade with dither patterns, never gradients. No blur, no glow, no anti-aliasing, no photo texture. Light from the top left. Every pixel is a clean square on one grid. Keep the picture dark overall: about two thirds of the frame is near-black indigo, with color on the characters and a few lights. Leave a calm dark area in the top right of the frame with nothing important in it. No text, no letters, no numbers, no digits, no signs, no interface, no border, no frame.
```
