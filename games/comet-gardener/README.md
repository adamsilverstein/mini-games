<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A green gardener in a magenta hat throws a glowing seed in a dotted arc around a violet asteroid, next to a rock in bloom"></picture>

# Comet gardener

Sling seeds from rock to rock through an asteroid field. Every rock has its own pull, so seeds curve, swing and loop.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/comet-gardener/)

A small gardener tends an asteroid field, one bare rock at a time. Every rock has its own pull, so a thrown seed curves, swings round and sometimes loops back. Make every rock bloom across four gardens of eight levels.

## How to play

- Drag back anywhere and let go to throw a seed. The dotted line shows the start of its flight.
- Land a seed on a bare rock to make it bloom. The gardener hops there for the next throw. Bloom every rock to clear the level.
- Lose no seed for three stars. Out of seeds, take one more and settle for one star.
- Swing a seed round a rock or a cloud on its way and it comes back to you.
- A cross in the aim marks a landing with no easy way on.

Best on a phone held upright. There are four gardens of eight levels, and a garden takes a few minutes.

## Screenshots

![Title, the first lesson, the trick lesson, a swing by, a level in full bloom, a later garden with ice and a cloud, the cross on a landing with no easy way on, and the level picker](../../docs/screenshots/comet-gardener.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/comet-gardener/
```

Run this from the repository root.

## Credits and notes

From the idea in [#7](https://github.com/adamsilverstein/mini-games/issues/7). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `ice` and `volt`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
