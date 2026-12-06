<picture><source media="(prefers-color-scheme: light)" srcset="covers/tide-pool-sepia.png"><img src="covers/tide-pool-neon.png" width="100%" alt="A hermit crab in a shell that is too small scuttles toward a bigger shell while a gull's shadow crosses the water"></picture>

# Tide pool

A hermit crab outgrows its shell. Scuttle between the waves and hide from the gull to find a bigger one.

[![Play now](https://github.com/adamsilverstein/mini-games/blob/add/game-readmes/docs/play-now.svg?raw=true)](https://adamsilverstein.github.io/mini-games/games/tide-pool/)

| Time | Controls | Looks |
| --- | --- | --- |
| About 5 minutes | Tap, press and hold | Neon and sepia |

## The story

The tide is going out and your shell pinches. Somewhere across the pool sits a bigger one, and then a bigger one after that. Between you and each new home: waves that will roll you over, and a gull that has been watching all morning.

## How to play

| | |
| --- | --- |
| **Tap** | The crab scuttles to that spot. |
| **Press and hold** | Tuck into the shell. |
| **Goal** | Reach the fifth shell before the tide goes out. |
| **A run ends when** | The gull takes your third life, or the tide is gone. |

Eat to fill the Grow meter. When it is full the shell is too tight, so run for the marked shell. Tuck when a wave or the gull's shadow comes. With a tight shell you cannot tuck: hide in the weeds.

## Screenshots

<table>
<tr>
<td align="center" width="25%"><img src="screens/tide-pool-1.png" width="180" alt="Title screen"><br>Title</td>
<td align="center" width="25%"><img src="screens/tide-pool-3.png" width="180" alt="The crab tucked in its shell as the gull passes"><br>Hold to hide</td>
<td align="center" width="25%"><img src="screens/tide-pool-4.png" width="180" alt="The next shell marked across the pool"><br>Run for the new shell</td>
<td align="center" width="25%"><img src="screens/tide-pool-8.png" width="180" alt="The same pool in the sepia look"><br>Sepia</td>
</tr>
</table>

## Tips

- Eat near the weeds. They are the only cover once the shell is tight.
- The gull's shadow shows where it will strike, a moment before it does.

## Run it locally

```sh
python3 -m http.server 8000
# http://localhost:8000/games/tide-pool/
```

Run this from the repository root.

## Credits and notes

Idea from the issue list. Leans on `hot` for the crab, `volt` for shells and `ultra` for the anemones. The cover was generated with Nano Banana from the game's own screenshots, then snapped to the pixel grid and palette; the prompt is in `media/cover-prompt.md`.
