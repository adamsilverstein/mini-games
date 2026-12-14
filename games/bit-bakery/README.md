<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A tiny bakery at night: a customer at the counter with an order bubble showing a cupcake, a croissant and a donut, over a case of pastries"></picture>

# Bit bakery

Run the counter of a tiny bakery. Each customer shows their order for a moment. Box it from memory, in order, before their patience runs out.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/bit-bakery/)

A tiny bakery, a line of customers, and no order slips. Each customer shows what they want for a moment, then you box it from memory, in the same order. Some are in a hurry, some change their mind, and the regulars expect you to remember the usual.

## How to play

- Watch the bubble, then tap the pastries in the same order. Tap the box to take the last one back. On a keyboard, use the digits and Backspace.
- A full box is handed over after a second. Tap the bell, or press Enter, to send it at once.
- Right boxes earn tips, with more for speed and a multiplier up to x4 for boxes right in a row. A wrong or late box costs one of three hearts.
- Some customers are in a hurry, change their mind, want it backwards or cross an item out. A mark beside them says which.
- Remember what the regular orders. Get "the usual" right and a lost heart comes back.

Best on a phone held upright. A shift takes about three minutes.

## Screenshots

![Title, the first order, filling the box, a tip, a crossed out item, a backwards order, a wrong box with the right order above it, and the usual in the sepia look](../../docs/screenshots/bit-bakery.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/bit-bakery/
```

Run this from the repository root.

## Credits and notes

From the idea in [#9](https://github.com/adamsilverstein/mini-games/issues/9). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `volt` and `hot`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
