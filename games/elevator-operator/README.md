# Elevator operator

Run the only elevator in a busy building. Get everyone where they are going before tempers boil over.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/elevator-operator/)

![Title, the coached first round, a busy round with a streak, a patience warning, the star waiting, a round summary, the clean shift result and sepia](../../docs/screenshots/elevator-operator.png)

## How to play

- Drag up or down to move the car and let go at a floor. Tapping a floor sends the car there.
- Everyone shows the floor they want on their sign. Deliver them quickly for a full tip.
- Go to anyone with a warning over their sign. If they storm off it is a strike, and three strikes end the shift.
- Let several people out at one floor, and keep full tips coming in a row, to multiply the tips.
- A star rides alone and tips a fortune: empty the car and fetch it first.

Best on a phone held upright. A shift is five rounds and takes under five minutes.

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/elevator-operator/
```

Run this from the repository root.
