# Mini games

Mini games you can play in 5 minutes on your phone.

Game ideas are tracked as issues: https://github.com/adamsilverstein/mini-games/issues

## Games

Pick a game for how to play, screenshots and a Play now button.

<table>
<tr>
<td align="center" valign="top" width="25%"><a href="games/tiny-planet-runner/"><img src="docs/screenshots/thumbs/tiny-planet-runner.png" width="150" alt="Tiny planet runner"><br><b>Tiny planet runner</b></a><br>Run laps around a planet that grows every time you make it round.</td>
<td align="center" valign="top" width="25%"><a href="games/pocket-puzzle/"><img src="docs/screenshots/thumbs/pocket-puzzle.png" width="150" alt="Pocket puzzle"><br><b>Pocket puzzle</b></a><br>A pool puzzle. Sink every ball before your shots run out.</td>
<td align="center" valign="top" width="25%"><a href="games/lighthouse-keeper/"><img src="docs/screenshots/thumbs/lighthouse-keeper.png" width="150" alt="Lighthouse keeper"><br><b>Lighthouse keeper</b></a><br>Sweep the lamp across a stormy bay and light the ships home past the rocks.</td>
<td align="center" valign="top" width="25%"><a href="games/stack-cat/"><img src="docs/screenshots/thumbs/stack-cat.png" width="150" alt="Stack cat"><br><b>Stack cat</b></a><br>Drop sleepy cats onto a wobbly tower. Three falls end the nap.</td>
</tr>
<tr>
<td align="center" valign="top" width="25%"><a href="games/tide-pool/"><img src="docs/screenshots/thumbs/tide-pool.png" width="150" alt="Tide pool"><br><b>Tide pool</b></a><br>A hermit crab outgrows its shell. Scuttle between the waves and hide from the gull to find a bigger one.</td>
<td align="center" valign="top" width="25%"><a href="games/elevator-operator/"><img src="docs/screenshots/thumbs/elevator-operator.png" width="150" alt="Elevator operator"><br><b>Elevator operator</b></a><br>Run the only elevator in a busy building. Get everyone where they are going before tempers boil over.</td>
<td align="center" valign="top" width="25%"><a href="games/comet-gardener/"><img src="docs/screenshots/thumbs/comet-gardener.png" width="150" alt="Comet gardener"><br><b>Comet gardener</b></a><br>Sling seeds from rock to rock through an asteroid field. Every rock has its own pull, so seeds curve, swing and loop.</td>
<td align="center" valign="top" width="25%"><a href="games/night-train/"><img src="docs/screenshots/thumbs/night-train.png" width="150" alt="Night train"><br><b>Night train</b></a><br>Set the points for the last train of the night. Read the signs, pick up passengers, mind the buffers, and reach the sea by sunrise.</td>
</tr>
<tr>
<td align="center" valign="top" width="25%"><a href="games/bit-bakery/"><img src="docs/screenshots/thumbs/bit-bakery.png" width="150" alt="Bit bakery"><br><b>Bit bakery</b></a><br>Run the counter of a tiny bakery. Each customer shows their order for a moment. Box it from memory, in order, before their patience runs out.</td>
<td align="center" valign="top" width="25%"><a href="games/kite-day/"><img src="docs/screenshots/thumbs/kite-day.png" width="150" alt="Kite day"><br><b>Kite day</b></a><br>Fly a kite on a breezy hill. Steer it through the rings, read the gusts, reel in when the wind drops, and keep clear of birds, trees and storm clouds until the sun goes down.</td>
<td align="center" valign="top" width="25%"><a href="games/frog-clock/"><img src="docs/screenshots/thumbs/frog-clock.png" width="150" alt="Frog clock"><br><b>Frog clock</b></a><br>A frog sits in the middle of a clock. Tap a fly to flick its tongue at it, between the sweeping hands, before the clock strikes twelve.</td>
<td align="center" valign="top" width="25%"><a href="games/dungeon-minute/"><img src="docs/screenshots/thumbs/dungeon-minute.png" width="150" alt="Dungeon minute"><br><b>Dungeon minute</b></a><br>A whole dungeon crawl in sixty seconds. Swipe to move, bump monsters to fight, grab the key and reach the door before the clock runs out.</td>
</tr>
<tr>
<td align="center" valign="top" width="25%"><a href="games/snowball/"><img src="docs/screenshots/thumbs/snowball.png" width="150" alt="Snowball"><br><b>Snowball</b></a><br>Roll a snowball down a mountain. Grow it in the powder, fit it through the gaps, roll up skiers and outrun the avalanche to the village.</td>
</tr>
</table>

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

Each game also needs:

- a `README.md` in its folder, filled in from `template/README.md`, which comes along with the copy
- a cover at the top of that README, made with [tools/covers](tools/covers/README.md): `uv run tools/covers/cover.py gen <your-game>`, then `finish` the picture you like
- a screenshot strip at `docs/screenshots/<your-game>.png` and one 390 px wide panel of it at `docs/screenshots/thumbs/<your-game>.png`
- a cell in the Games table above
