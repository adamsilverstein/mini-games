<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A tower of sleepy cats on a green cushion on a rooftop at night, with one more cat hanging on a line above it"></picture>

# Stack cat

Drop sleepy cats onto a wobbly tower. Three falls end the nap.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/stack-cat/)

A pile of sleepy cats wants to nap as high up as it can. Drop them one at a time onto a tower that leans more as it grows, and use the next cat to bring it back. Let three cats fall and the nap is over.

## How to play

- Tap anywhere to drop the cat. A dotted line shows where it will land.
- The tower leans as it grows. An arrow shows which side the next cat should go.
- When the tower is about to topple, a drop on the bright landing bar saves it.
- A cat that falls off costs one of three lives. Every third perfect drop in a row gives one back.

Best on a phone held upright. A game takes about five minutes.

## Screenshots

![Title, the first drops, a tall tower, a lean warning, the collapse, the result and a sepia tower](../../docs/screenshots/stack-cat.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/stack-cat/
```

Run this from the repository root.

## Credits and notes

From the idea in [#4](https://github.com/adamsilverstein/mini-games/issues/4). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `volt` and `ember`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
