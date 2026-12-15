# Cover art

Every game's README opens with a cover: one wide pixel art scene with the game's title set in Jersey 10. Each cover comes in two looks, `cover-neon.png` for the dark GitHub theme and `cover-sepia.png` for the light one, and both live in `games/<game>/media/` next to `cover-prompt.md`, the prompt that made them.

```
games/<game>/media/
  cover-prompt.md   about line, scene, title, and the full prompt sent
  cover-neon.png    the cover in the neon palette
  cover-sepia.png   the same pixels in the sepia palette
```

## Make a cover for a new game

You need [uv](https://docs.astral.sh/uv/) and a Gemini API key, either in `GEMINI_API_KEY` or in the nano-banana-image-editor plugin's config. The game also needs its screenshot strip at `docs/screenshots/<game>.png`, which goes in as the reference image.

1. Copy `games/tide-pool/media/cover-prompt.md` to `games/<game>/media/` and rewrite the three sections:
   - **About**: what the game is about, in a few words. It finishes the sentence "a retro mobile mini game about ...".
   - **Scene**: the hero, the setting, the thing that goes wrong, and where each sits in the frame. Name the hero's colour and keep it close to how the game draws it. Name palette colours for anything that could come out grey.
   - **Title**: the title in backticks, `|` where the line breaks, then where it goes: `top-left`, `top-right`, `bottom-left` or `bottom-right`. The prompt asks the model to keep that corner calm.
2. Ask for a few pictures:

   ```sh
   uv run tools/covers/cover.py gen <game>
   ```

   This writes the full prompt into `cover-prompt.md` and saves three raw pictures in `tools/covers/raw/` (ignored by git). It takes about half a minute a picture.
3. Look at them and pick one. Finish it:

   ```sh
   uv run tools/covers/cover.py finish <game> tools/covers/raw/<game>-2.png
   ```

   This finds the picture's own pixel size, samples the middle of every pixel, maps it to the nearest of the 19 palette colours in `design-system/tokens.css`, sets the title, and saves both looks. Sepia is the same pixels with each palette role swapped for its sepia twin, so the two can not drift apart. A cover comes out around 1400 px wide and a few tens of KB.

   If the picture is too soft for its grid to be found, the title comes out huge or clipped. Give the pixel size with `--px`, for example `--px 5.74` for a 1376 px wide picture on a 240 pixel grid.
4. Look at `cover-neon.png` before keeping it. It should show the game's real hero and setting, sit well next to the other covers, have a clean title and no stray letters or numbers. If not, change the scene and run `gen` again.

## Show it in the README

Put this at the very top of the game's README, as in [template/README.md](../../template/README.md):

```html
<picture><source media="(prefers-color-scheme: light)" srcset="media/cover-sepia.png"><img src="media/cover-neon.png" width="100%" alt="What the cover shows"></picture>
```

## What goes in

- `prompt.txt` is the shared template. Only the about line, the scene and the title corner change from game to game, so the covers read as one family.
- The model is `gemini-3-pro-image`, asked for a 16:9 picture at 2K with the screenshot strip as the only reference. The reference matters more than the words: the model reuses the game's sprites, and it will also copy what it should not, like the floor numbers in Elevator operator, which is why the template asks for no numbers.
