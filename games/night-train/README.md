# Night train

Set the points for the last train of the night. Read the signs, pick up passengers, mind the buffers, and reach the sea by sunrise.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/night-train/)

![Title, the first lesson, fields with a three way junction, forest, a tunnel, mountains, the terminus at sunrise and the sepia look](../../docs/screenshots/night-train.png)

## How to play

- Tap the left or right half of the screen to set the next junction. Tap a junction further ahead to set it early. On a keyboard, use Left and Right.
- Signs before each junction show what every branch holds. A cross is a buffer, and a buffer ends the night.
- Stations add passengers. Stations in a row build a multiplier up to x5, and passing one up drops it a step.
- Take a coal siding when steam runs low, or the train arrives late and misses its bonus.
- Set the points before a tunnel. The screen goes dark inside.

Best on a phone held upright. A night takes about three minutes.

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/night-train/
```

Run this from the repository root.
