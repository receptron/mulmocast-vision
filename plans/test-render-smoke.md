# Render smoke test (#86)

## Problem

`yarn test` never launches puppeteer, and `yarn ci_test` only fails when the browser cannot start.
A blank, wrong-size or wrong-colour screenshot passes both.

## Change

- `tests/png.ts`: a small PNG reader on `node:zlib` (8-bit RGB/RGBA, non-interlaced, the format
  puppeteer writes). It returns width, height and a pixel lookup. No new dependency.
- `tests/test_render.ts`, picked up by `yarn test`:
  1. `renderHTMLToImage` on a red-left / blue-right page: PNG size, and the colour at a point in
     each half.
  2. `htmlPlugin` → `createPage` on a real template (`createSectionDividerPage`): 1536×1024 and
     more than one colour.
- Output goes to a temp dir that is removed afterwards.

## Verification

- Green locally and in CI (Chrome is installed before `yarn test` on every OS).
- Break each property and watch it go red: wrong size, swapped colours, a blank page, a missing
  browser.
