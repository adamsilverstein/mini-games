<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A green pool table seen from above, with a dotted aim line from the cue ball through a cyan ball to a magenta ball at the corner pocket"></picture>

# Pocket puzzle

A pool puzzle. Sink every ball before your shots run out.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/pocket-puzzle/)

Every table is a small puzzle: a few balls and only so many shots to sink them all. The aim line shows where the cue ball and the ball it strikes will go, so the work is in finding the order. Match the best solution for a star, and come back for the daily table, which is the same for everyone.

## How to play

- Pull back anywhere and let go to shoot. Pull back into the ring to cancel.
- The aim line shows where the cue ball and the struck ball will go.
- The two turn buttons nudge the aim.
- Clear the table within the shot limit. Match the best solution for a star.
- The daily table is the same for everyone and keeps a streak.

Best on a phone held upright. A game takes about five minutes.

## Screenshots

![Title, aiming, a hard table in sepia, a scratch and a starred win](../../docs/screenshots/pocket-puzzle.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/pocket-puzzle/
```

Run this from the repository root.

## Credits and notes

From the idea in [#2](https://github.com/adamsilverstein/mini-games/issues/2). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `volt` and `ember`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
