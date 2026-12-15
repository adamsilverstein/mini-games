<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A mint-green frog on the centre pin of a big clock flicks its magenta tongue at a fly between the violet and cyan hands, with dragonflies, a firefly and a wasp around the rim"></picture>

# Frog clock

A frog sits in the middle of a clock. Tap a fly to flick its tongue at it, between the sweeping hands, before the clock strikes twelve.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/frog-clock/)

![Title, the first fly, a pinch by the hour hand, a sting, a close shave, the swarm at twelve, the result, and the sepia look](../../docs/screenshots/frog-clock.png)

## How to play

- Tap a fly, or anywhere in line with it, to flick the tongue at it. On a keyboard, the arrow keys aim and Space flicks.
- The hands pinch. Wait for a hand to pass, then flick. A catch made just past the second hand is a close shave, worth four times the points.
- Fireflies are only caught while they glow. Dragonflies circle the rim, so tap a little ahead of them. Golden flies hide behind the minute hand.
- Never eat a wasp. Pinches and stings each cost one of three hearts.
- Every four catches in a row add a step to the multiplier, up to x8. A miss, a pinch, a sting or a long wait ends the row.
- Each hour ends with a swarm, and a lost heart comes back. In the last hour the second hand turns back on the quarter hours.

Works on a phone held either way. A session is three hours by the clock and takes about three and a half minutes.

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/frog-clock/
```

Run this from the repository root.
