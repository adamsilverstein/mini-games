# Mini games

Mini games you can play in 5 minutes on your phone.

Game ideas are tracked as issues: https://github.com/adamsilverstein/mini-games/issues

## Games

- [Tiny planet runner](games/tiny-planet-runner/): run laps around a planet that grows every time you make it round.
- [Pocket puzzle](games/pocket-puzzle/): a pool puzzle. Sink every ball before your shots run out.
- [Lighthouse keeper](games/lighthouse-keeper/): sweep the lamp across a stormy bay and light the ships home past the rocks.
- [Stack cat](games/stack-cat/): drop sleepy cats onto a wobbly tower. Three falls end the nap.
- [Tide pool](games/tide-pool/): a hermit crab outgrows its shell. Scuttle between the waves and hide from the gull to find a bigger one.
- [Elevator operator](games/elevator-operator/): run the only elevator in a busy building. Get everyone where they are going before tempers boil over.
- [Comet gardener](games/comet-gardener/): sling seeds from rock to rock through an asteroid field. Every rock has its own pull, so seeds curve, swing and loop.
- [Night train](games/night-train/): set the points for the last train of the night. Read the signs, pick up passengers, mind the buffers, and reach the sea by sunrise.
- [Bit bakery](games/bit-bakery/): run the counter of a tiny bakery. Each customer shows their order for a moment. Box it from memory, in order, before their patience runs out.
- [Kite day](games/kite-day/): fly a kite on a breezy hill. Steer it through the rings, read the gusts, reel in when the wind drops, and keep clear of birds, trees and storm clouds until the sun goes down.

## Design system

All games share one look: pixel art on a dark ground, in a neon or a sepia palette. Read [docs/design-system.md](docs/design-system.md) before starting a game.

To see it running, serve the repository root and open the style guide or the starter game:

```sh
python3 -m http.server 8000
# http://localhost:8000/design-system/  style guide
# http://localhost:8000/template/       starter game
```

## Starting a game

Copy `template/` to `games/<your-game>/` and build from there. There is no build step.
