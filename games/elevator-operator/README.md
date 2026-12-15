<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A cutaway of a building at night, with a lit elevator car full of people and others waiting on the floors, one of them fuming"></picture>

# Elevator operator

Run the only elevator in a busy building. Get everyone where they are going before tempers boil over.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/elevator-operator/)

You run the only elevator in a busy building, and everyone is in a hurry. Each person shows the floor they want, and their patience runs down while they wait. A shift is five rounds; let three people storm off and it ends early.

## How to play

- Drag up or down to move the car and let go at a floor. Tapping a floor sends the car there.
- Everyone shows the floor they want on their sign. Deliver them quickly for a full tip.
- Go to anyone with a warning over their sign. If they storm off it is a strike, and three strikes end the shift.
- Let several people out at one floor, and keep full tips coming in a row, to multiply the tips.
- A star rides alone and tips a fortune: empty the car and fetch it first.

Best on a phone held upright. A shift is five rounds and takes under five minutes.

## Screenshots

![Title, the coached first round, a busy round with a streak, a patience warning, the star waiting, a round summary, the clean shift result and sepia](../../docs/screenshots/elevator-operator.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/elevator-operator/
```

Run this from the repository root.

## Credits and notes

From the idea in [#6](https://github.com/adamsilverstein/mini-games/issues/6). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `volt` and `hot`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
