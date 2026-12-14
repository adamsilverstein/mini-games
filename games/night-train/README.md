<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A magenta steam train with lit carriages nears a junction where one line runs to a station with waiting passengers and the other ends at a buffer"></picture>

# Night train

Set the points for the last train of the night. Read the signs, pick up passengers, mind the buffers, and reach the sea by sunrise.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/night-train/)

It is the last train of the night, and you are setting the points. Signs before each junction show what waits down every branch: a station, a coal siding, or a buffer that ends the night. Pick up as many passengers as you can and reach the sea by sunrise.

## How to play

- Tap the left or right half of the screen to set the next junction. Tap a junction further ahead to set it early. On a keyboard, use Left and Right.
- Signs before each junction show what every branch holds. A cross is a buffer, and a buffer ends the night.
- Stations add passengers. Stations in a row build a multiplier up to x5, and passing one up drops it a step.
- Take a coal siding when steam runs low, or the train arrives late and misses its bonus.
- Set the points before a tunnel. The screen goes dark inside.

Best on a phone held upright. A night takes about three minutes.

## Screenshots

![Title, the first lesson, fields with a three way junction, forest, a tunnel, mountains, the terminus at sunrise and the sepia look](../../docs/screenshots/night-train.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/night-train/
```

Run this from the repository root.

## Credits and notes

From the idea in [#8](https://github.com/adamsilverstein/mini-games/issues/8). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `volt` and `ice`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
