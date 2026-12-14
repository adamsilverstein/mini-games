<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A kid on a hill at sunset flies a magenta and yellow kite through a curve of gold rings, with birds and a storm cloud nearby"></picture>

# Kite day

Fly a kite on a breezy hill. Steer it through the rings, read the gusts, reel in when the wind drops, and keep clear of birds, trees and storm clouds until the sun goes down.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/kite-day/)

A breezy afternoon on a hill and a kite to fly until the sun goes down. Steer it through the rings, let out line or reel it in as the wind changes, and keep it clear of birds, trees and storm clouds. At last light every ring counts double.

## How to play

- Drag to steer the kite through the rings. Drag up to let out line, down to reel in. On a keyboard, use the arrow keys.
- Rings in a row build a multiplier up to x8. A missed set knocks it down a step.
- Streaks in the sky mean a gust is coming. When the wind drops, reel in.
- Birds, trees and storm clouds cost one of three hearts. Hearts brought home at sundown add to the score.
- At last light, rings count double.

Best on a phone held upright. An afternoon takes about three minutes.

## Screenshots

![Title, the first ring, a sweep of rings, a close pass by a bird, a storm cloud, last light, the result at sundown, and the sepia look](../../docs/screenshots/kite-day.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/kite-day/
```

Run this from the repository root.

## Credits and notes

From the idea in [#10](https://github.com/adamsilverstein/mini-games/issues/10). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `volt` and `moss`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
