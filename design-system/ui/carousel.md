# Carousel

`src/components/ui/carousel/`. A sideways row of pills or tabs that may be wider than its space. It never shows a
scrollbar (the owner's rule). By default, the end with more beyond it fades and shows a round arrow. Hover an arrow and the row
glides; click it and it moves a page. The behaviour is `src/lib/ui/jumpCarousel.ts`.

```svelte
<script lang="ts">import { Carousel } from '../ui/carousel';</script>
<Carousel listClass="pa-syms" role="toolbar" aria-label="Insert maths" noun="symbols" keepFocus>
  {#each tools as t}<button …>{t.label}</button>{/each}
</Carousel>
<!-- the row is itself a component: give it the class car-list -->
<Carousel noun="sections" bare><ToggleGroup.Root class="car-list" … /></Carousel>
```

```astro
<Carousel class="tf-track" listClass="tf-list" noun="types">…</Carousel>   <!-- Carousel.astro -->
```

- `noun` names the arrows ("Earlier units", "Later units"). The arrows are skipped by Tab. The row's own items are
  the way through it from the keyboard.
- `keepFocus`: pressing an arrow doesn't take focus from a text box (a row of buttons that type into one).
- `list` binds the row, to centre a picked pill on load.

The question jumper on paper pages uses the same script with its own class names (`q-jump-*`). A `car-track` or
`car-arrow` written by hand fails the build.

## Option rows in simulation labs

Use `newDesignPhoneLab` for actual sideways option rows in simulations. It activates only on phones using the new
design. Elsewhere the track is a pass-through, the arrows don't render visually, and the row keeps the layout
supplied by the caller. Pass existing classes on `listClass`; Carousel never adds a global `.picker` class.
With `bare`, give the child row the `car-list` class as usual.

```svelte
<Carousel newDesignPhoneLab listClass="picker" noun="reactions" role="group" aria-label="Choose a reaction">
  <!-- existing choices -->
</Carousel>
```

The New Design phone lab variant uses a flat, full-height 24px edge with a contrasting chevron and a 44px-wide
hit target. Its solid fill matches the local stage or drawer surface in each theme; for a custom non-flat surface,
set `--car-option-edge-fill` to the intended solid token. No circle, border, shadow, gradient, or reserved gutter.
At the start show only Later, in the middle both when both directions overflow, at the end only Earlier, and
when all choices fit show neither. Clamp the paint to the scrollport itself, including its exact top, bottom,
and outside edges; never paint over its outer margins. Earlier/later follow reading direction in LTR and RTL. Keep naturally wrapped
choices (including Shapes and Polarity) wrapped and leave non-lab carousels on the default treatment.
Direct lab option buttons with `.chip`/`.fchip` and `aria-pressed` use the compact text-choice treatment:
monospace labels, small rounded corners, a 38px minimum height, and a quiet neutral unselected fill.
A selected option uses the active theme's accent and contrasting ink. This is an exception for choices
inside option strips, not a recoloring of neutral segmented controls. Action, themed-family, and
graded choices retain their specific visual states.

For a local browser check, start the site with `pnpm dev`. Test an overflowing and a fitting row in phone
portrait and landscape in the New Design, then switch to Classic and desktop. Verify the first and last
options keep their padding and hit targets, the flat edge matches the local surface in light and dark, and
earlier/later reverse in RTL.
For optional automation, install Playwright in a scratch project with `pnpm add -D playwright` and
`pnpm exec playwright install chromium`. Playwright is not needed for the app build. Run the actual-route
regression against your local dev or preview server:

```sh
ARSENAL_URL=http://127.0.0.1:4321 PLAYWRIGHT_MODULE=/path/to/scratch/node_modules/playwright \
  node scripts/test-phone-option-strip-edges.mjs
```

Optionally set `CHROMIUM_EXECUTABLE` for a local browser build and `ARSENAL_EVIDENCE_DIR` to save strip crops.
