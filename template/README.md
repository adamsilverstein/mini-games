<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="One line on what the cover shows: the hero, the setting and what is about to happen"></picture>

# Game name

One or two sentences that say what the game is. Use the same line as the game's cell in the main README.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/game-name/)

Two or three sentences of story: who you are, what you are after and what stands in the way. Draw it from how the game really plays, not from what it could be.

## How to play

- The main control, and what it does. Add the keyboard keys if there are any.
- How to score, and what builds a multiplier or a streak.
- What costs a life or ends the run.
- Any rule a new player would not guess.

Best on a phone held upright. A game takes about five minutes.

## Screenshots

![Name each panel in order: title, the first moments, a harder moment, the result, and the sepia look](../../docs/screenshots/game-name.png)

## Tips

Optional. Delete this section if there is nothing a player would not find on their own.

- One tip per line.

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/game-name/
```

Run this from the repository root.

## Credits and notes

From the idea in [#NN](https://github.com/adamsilverstein/mini-games/issues/NN). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `volt` and `hot`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
