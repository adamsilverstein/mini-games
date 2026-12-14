<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A runner in a magenta scarf leaps over an orange rock on a small green planet, past a yellow lap flag and an orange bird"></picture>

# Tiny planet runner

Run laps around a planet that grows every time you make it round.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/tiny-planet-runner/)

The planet starts out barely bigger than you. Every lap you finish makes it grow and adds scenery, and brings more rocks to jump and birds to duck under. One hit ends the run, so the only question is how many laps you can make.

## How to play

- Tap anywhere to jump. Press longer to jump higher.
- Swipe down to duck under birds.
- Every finished lap makes the planet bigger and adds scenery.
- One hit ends the run. Tap to go again.

Best on a phone held upright. A game takes about five minutes.

## Screenshots

![Title, lap 1, lap 9, lap 12 in sepia and the result](../../docs/screenshots/tiny-planet-runner.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/tiny-planet-runner/
```

Run this from the repository root.

## Credits and notes

From the idea in [#1](https://github.com/adamsilverstein/mini-games/issues/1). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `moss` and `ember`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
