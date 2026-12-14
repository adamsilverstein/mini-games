# Bit bakery

Run the counter of a tiny bakery. Each customer shows their order for a moment. Box it from memory, in order, before their patience runs out.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/bit-bakery/)

![Title, the first order, filling the box, a tip, a crossed out item, a backwards order, a wrong box with the right order above it, and the usual in the sepia look](../../docs/screenshots/bit-bakery.png)

## How to play

- Watch the bubble, then tap the pastries in the same order. Tap the box to take the last one back. On a keyboard, use the digits and Backspace.
- A full box is handed over after a second. Tap the bell, or press Enter, to send it at once.
- Right boxes earn tips, with more for speed and a multiplier up to x4 for boxes right in a row. A wrong or late box costs one of three hearts.
- Some customers are in a hurry, change their mind, want it backwards or cross an item out. A mark beside them says which.
- Remember what the regular orders. Get "the usual" right and a lost heart comes back.

Best on a phone held upright. A shift takes about three minutes.

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/bit-bakery/
```

Run this from the repository root.
