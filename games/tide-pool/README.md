<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A magenta hermit crab in a small shell scuttles across a dark tide pool toward a big yellow shell as a gull's shadow passes between them"></picture>

# Tide pool

A hermit crab outgrows its shell. Scuttle between the waves and hide from the gull to find a bigger one.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/tide-pool/)

The crab's shell pinches a little more with every bite. When the Grow meter is full, run across the pool for the next, bigger shell, five times over before the tide goes out. Waves roll in and a gull is watching, so tuck in time, or hide in the weeds once the shell is too tight to tuck.

## How to play

- Tap a spot and the crab scuttles there. Press and hold to tuck into the shell.
- Eat to fill the Grow meter. When it is full the shell is too tight: run for the marked shell.
- Tuck when a wave or the gull's shadow comes. With a tight shell, hide in the weeds.
- The gull costs one of three lives. Reach the fifth shell before the tide goes out.

Best on a phone held upright. A game takes about five minutes.

## Screenshots

![Title, the first wave, hiding from the gull, the next shell marked, hiding in the weeds, the last shell, the win and sepia](../../docs/screenshots/tide-pool.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/tide-pool/
```

Run this from the repository root.

## Credits and notes

From the idea in [#5](https://github.com/adamsilverstein/mini-games/issues/5). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `ice` and `ember`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
