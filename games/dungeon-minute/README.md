<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="A magenta hero bumps into an orange slime in a stone dungeon room, with a skeleton, a bat, a key, a chest, spikes and the door out"></picture>

# Dungeon minute

A whole dungeon crawl in sixty seconds. Swipe to move, bump monsters to fight, grab the key and reach the door before the clock runs out.

[![Play now](../../docs/play-now.svg)](https://adamsilverstein.github.io/mini-games/games/dungeon-minute/)

A whole dungeon crawl on a sixty second clock. Each floor hides a key and a door, with monsters to bump out of the way and chests that might help or bite. New floors and felled monsters buy a few more seconds, so the clock decides how deep you get.

## How to play

- Swipe to take a step, and hold a swipe to run. On a keyboard, use the arrow keys.
- Walk into a monster to hit it. Hit first, before it bites. Every third floor the keeper holds the key.
- Find the key, then reach the door. Each new floor adds a few seconds, and every monster felled adds one more.
- Tap to wait a turn (Space on a keyboard), for spikes to drop.
- Chests hold gold, hourglasses, hearts, bombs and scrolls. Tap an item in a pocket to use it, or press 1 or 2. Some chests bite.
- The run ends when the clock or your three hearts run out. Your score is ten a floor plus your gold, and gold banked over every run unlocks the Thief and the Knight.

Best on a phone held upright. A run takes a minute or two.

## Screenshots

![The title, the first floor, deeper floors with spikes, chests and monsters, the last seconds, the result, and the sepia look](../../docs/screenshots/dungeon-minute.png)

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/dungeon-minute/
```

Run this from the repository root.

## Credits and notes

From the idea in [#12](https://github.com/adamsilverstein/mini-games/issues/12). Plays in the shared neon and sepia looks of the [design system](../../docs/design-system.md), leaning on `ember` and `volt`. The cover is generated from the game's screenshots, then snapped to the pixel grid and palette; [media/cover-prompt.md](media/cover-prompt.md) has the prompt and [tools/covers](../../tools/covers/README.md) says how to make it again.
