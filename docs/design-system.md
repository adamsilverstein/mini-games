# Mini games design system

Every game in this repository shares one look: retro pixel art at a fairly high resolution, drawn like an illustration, on a dark ground. This document is the rulebook. The [style guide page](../design-system/index.html) shows the same rules live, and the [starter game](../template/) is a working example to copy.

| Neon | Sepia |
| --- | --- |
| ![Style guide in the neon look](screenshots/neon.png) | ![Style guide in the sepia look](screenshots/sepia.png) |

## Using it in a game

Copy `template/` to `games/<your-game>/` and replace `update()` and `render()` in `game.js`. A game needs one stylesheet and whichever helpers it uses:

```html
<link rel="stylesheet" href="../../design-system/mini.css">
<script type="module">
	import { createStage, createLoop, readPalette, dither, disc, sprite } from '../../design-system/pixel.js';
	import { onLook } from '../../design-system/look.js';
	import { sfx } from '../../design-system/sfx.js';
</script>
```

There is no build step. Serve the repository root with any static server, for example `python3 -m http.server`.

| File | What it holds |
| --- | --- |
| `design-system/tokens.css` | Fonts, both palettes, spacing, type sizes, motion timings |
| `design-system/components.css` | Buttons, HUD, panels, dialogs, switches, meters, cards |
| `design-system/mini.css` | Imports the two files above |
| `design-system/pixel.js` | Stage scaling, game loop, palette lookup, dithering, sprites |
| `design-system/look.js` | Reads, stores and switches the look |
| `design-system/sfx.js` | Shared interface sounds and the mute setting |
| `design-system/icons.svg` | 8 by 8 pixel icons, built by `tools/build-icons.mjs` |
| `design-system/demo-art.js` | Example scenes that follow the art rules below |

## Two looks, one palette

A look is a palette. There are two, and the player picks one for the whole arcade:

- **Neon** is a wet city night: indigo grounds with magenta, cyan and yellow light.
- **Sepia** is the same scene as a toned photograph: one brown hue in steps of brightness, plus a single red for danger.

Both are dark grounds with light marks, so art drawn for one reads correctly in the other.

```mermaid
flowchart LR
	A[Game art names a role<br>p.hot, p.volt, p.ink] --> B{Active look}
	B -->|neon| C[#ff3d9a, #ffe65c, #05030f]
	B -->|sepia| D[#f2d9a8, #fff1c9, #0c0805]
```

**Never write a hex value in a game.** Use the CSS custom properties in styles and `readPalette()` on a canvas, and repaint when `onLook()` fires.

### Grounds and lines

| Role | Use |
| --- | --- |
| `ink` | Outlines on anything the player touches |
| `void` | Sky and empty space; the page background |
| `night` | Panels and near scenery |
| `dusk` | Raised surfaces and far scenery |
| `haze` | Borders and inactive marks |
| `mist` | Secondary text and dim lights |
| `paper` | Text and highlights |

### Signals

Each signal color has a `-deep` partner for shade, and one job across all games.

| Role | Job |
| --- | --- |
| `hot` | The player and the main action |
| `ice` | Things to collect or read |
| `volt` | Score, rewards and lit windows |
| `moss` | Safe ground and growth |
| `ember` | Danger. The one color that stays a color in sepia |
| `ultra` | Atmosphere and distance |

In sepia the signals are a ladder of brightness, brightest first: `volt`, `hot`, `ice`, `moss`, `ultra`. Each step is at least 1.25 to 1 against the next. That is enough to tell a bright thing from a dim one, and not enough to carry meaning alone.

A game's own mood comes from which roles it leans on, not from new colors. Pocket Puzzle is mostly `moss` felt with `volt-deep` rails. Night Train is `night` and `dusk` with `volt` windows. If a brief asks for a color that is not here, pick the nearest role.

### Shape before color

Sepia has one hue, so **nothing may rely on telling two hues apart**. Player, pickup and hazard must differ in shape and in brightness. This rule is also what keeps the neon look readable for color-blind players. The shell follows it too:

| Thing | Told apart by |
| --- | --- |
| Star and mine in the starter game | A star and a square |
| Live score and best score | The live score is underlined |
| A life and a lost life | A filled heart and a hollow one (`heart-empty`) |
| Main button and quiet button | A light face and a dark face |

Check every game in both looks before calling it done.

## Pixel art rules

1. **One grid.** `createStage()` gives a playfield of at least 180 by 320 art pixels, usually about 195 by 420 on a phone. One art pixel is about two CSS pixels and always a whole number of device pixels. Lay out against `stage.width` and `stage.height` and keep anything essential inside the 180 by 320 safe area. In a window narrower than 360 CSS pixels on a 1x screen an art pixel drops to one CSS pixel; phones are 2x or more and are not affected.
2. **Characters are small.** A character is about 16 art pixels wide. Big enough for a face, small enough that every pixel is placed by hand.
3. **Ink outline on what matters.** Anything the player controls, collects or must avoid gets a one-pixel `ink` outline. Scenery has none, so it sits back.
4. **Dither, never blur.** Shade with `dither()` between a color and its deep partner. No gradients, no transparency, no anti-aliasing, no rotation of sprites by arbitrary angles. Use `disc()` for circles.
5. **Light from the top left.** Three tones per object: the deep color, the color, and a `paper` highlight of a pixel or two.
6. **Whole pixels only.** Round positions before drawing. Movement can be smooth in the simulation, but nothing is drawn between pixels.
7. **Original characters.** Draw new characters. Do not copy one from an existing game, film or book.

`demo-art.js` shows all seven in about 250 lines.

![Palette and pixel art rules in the neon look](screenshots/neon-rules.png)

## Type

| Face | Use |
| --- | --- |
| Jersey 10 | Titles, buttons, scores, and any text with a digit in it |
| Pixelify Sans | Instructions, descriptions and labels |

Pixelify's small digits are easy to misread, which is why numbers always go in Jersey 10. Pixelify Sans is for short lines, not paragraphs: a screen in a game gets two short sentences at most. Write in sentence case. Do not set text smaller than `--text-small`. Text that sits on game art takes the `mg-outlined` class.

Both fonts are self-hosted under the SIL Open Font License. The licenses are in `design-system/fonts/`.

## The shell

Every game has the same three screens.

```mermaid
stateDiagram-v2
	[*] --> Title
	Title --> Playing: Play
	Playing --> Paused: pause, or the tab is hidden
	Paused --> Playing: Keep playing
	Playing --> Result: the run ends
	Result --> Playing: one tap
```

- **Title.** Three rows: the name and the controls in one or two sentences at the top, art in the middle, and a Play button with the best score at the bottom where a thumb rests. Nothing overlaps the art.
- **Playing.** The playfield with a HUD across the top: at most two stats on the left and a pause button on the right. Nothing else.
- **Result.** A dialog with the score, the best, and one main button that starts a new run. Restarting takes one tap and under a second.

![Title, playing and result screens in the neon look](screenshots/neon-screens.png)

![The same three screens in the sepia look](screenshots/sepia-screens.png)

The middle row of the title is an empty `.mg-screen__art` element. Ask the stage where it is and draw inside it:

```js
const zone = stage.rect( document.getElementById( 'title-art' ) );
// { x, y, width, height } in art pixels
sprite( ctx, STAR, legend, zone.x + zone.width / 2 - 13, zone.y + zone.height / 2 - 13, 3 );
```

The playfield stays portrait on a wide screen, so a phone on its side gets a narrow column. Type inside a screen is sized from the playfield (`cqw` and `cqh`), not the window, and a short playfield tightens its spacing.

Rules for the parts:

- One main (`hot`) button per screen. Everything else is `mg-btn--quiet`.
- Touch targets are at least 48 CSS pixels. Controls go in the lower two thirds of the screen.
- Score is `volt` and underlined. Meters are `ice` until they run low, then `ember`. Lives are `ember`; a lost life is the hollow heart.
- Panels and cards are outlined in `haze`. A dialog is outlined in `paper`, because it sits on top of everything else.
- Pause and result use the native `<dialog>` with `showModal()`, so focus and the back gesture work.
- Corners are notched by one UI pixel (`--u`). Nothing is rounded, blurred or given a soft shadow.
- Pause when the page is hidden.
- Store progress under `mg-<game>-<key>`, for example `mg-star-catch-best`. The look (`mg-look`) and mute (`mg-muted`) settings are shared.

## Motion

Interface motion is stepped, three to six frames, using `--step-fast`, `--step` and `--step-slow`. Nothing eases. Play runs at 60 frames a second on a fixed update step from `createLoop()`, so a game behaves the same at any frame rate.

When the player asks for reduced motion, the stylesheet turns off interface animation. Games must also drop screen shake, flashes and parallax.

## Sound

Sound is low key and minimal.

- One or two short, soft notes per event. Use `sine` or `triangle` waves; square waves are too harsh.
- Keep volume at or under 0.05 in `note()`.
- Nothing loops. No background music unless the player turns it on.
- Use the shared `sfx` for the shell: `tap`, `confirm`, `back`, `score`, `win`, `lose`.
- Every sound respects the shared mute setting, and no information is carried by sound alone.

## Accessibility checklist

- [ ] Works in both looks, with hazards and pickups distinct by shape.
- [ ] Text contrast is at least 4.5 to 1. The palette roles for text already meet this on the ground tones.
- [ ] Every control is a real `<button>` or input with a visible focus ring and an accessible name.
- [ ] Touch targets are at least 48 CSS pixels.
- [ ] Playable with sound off.
- [ ] Reduced motion removes shake, flashes and parallax.
- [ ] Score changes that matter are announced, for example with an `<output>` element.
