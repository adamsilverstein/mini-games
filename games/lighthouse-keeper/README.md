<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A striped lighthouse on a rocky point sweeps its cyan beam across a stormy bay, lighting a small ship between the rocks"></picture>

# Lighthouse keeper

Sweep the lamp across a stormy bay and light the ships home past the rocks.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/lighthouse-keeper/)

A storm is up and ships are feeling their way across the bay in the dark. You keep the lamp, swinging the beam onto each ship in danger so it turns away from the rocks in time. Nights get harder the longer you last, and on later nights the fog rolls in.

## How to play

- Drag sideways anywhere to turn the beam.
- A ship in danger gets brackets and a "!" mark. Hold the light on it for a moment and it turns away.
- A ship left dark is wrecked and costs one of three lives.
- A night with every ship home gives a life back.
- Nights get harder for as long as you last.

Best on a phone held upright. A game takes about five minutes.

## Screenshots

![Title, the first night, a perfect night, fog on night 4, and night 3 and the result in sepia](../../docs/screenshots/lighthouse-keeper.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/lighthouse-keeper/
```

Run this from the repository root.

## Credits and notes

From the idea in [#3](https://github.com/adamsilverstein/mini-games/issues/3). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `volt` and `ember`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
