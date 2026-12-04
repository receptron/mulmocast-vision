import test, { after } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { renderHTMLToImage, getRootDir } from "../src/utils";
import { htmlPlugin } from "../src/html_class";
import { decodePng, type DecodedPng } from "./png";

const RENDER_TIMEOUT_MS = 120_000;
const SPLIT_PAGE = { width: 320, height: 180 };
const SLIDE_PAGE = { width: 1536, height: 1024 };
const STRONG = 200;
const FAINT = 60;
const DARK = 128;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mulmocast-vision-render-"));
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const readPng = (file: string): DecodedPng => decodePng(fs.readFileSync(file));

const splitPageHtml = `<!doctype html><html><body style="margin:0">
<div style="display:flex;width:${SPLIT_PAGE.width}px;height:${SPLIT_PAGE.height}px">
<div style="flex:1;background:#ff0000"></div><div style="flex:1;background:#0000ff"></div>
</div></body></html>`;

test("renderHTMLToImage draws the page at the requested size", { timeout: RENDER_TIMEOUT_MS }, async () => {
  const file = path.join(tmpDir, "split.png");
  await renderHTMLToImage(splitPageHtml, file, SPLIT_PAGE.width, SPLIT_PAGE.height);
  const png = readPng(file);
  assert.deepStrictEqual({ width: png.width, height: png.height }, SPLIT_PAGE);
  const left = png.pixelAt(SPLIT_PAGE.width / 4, SPLIT_PAGE.height / 2);
  const right = png.pixelAt((SPLIT_PAGE.width * 3) / 4, SPLIT_PAGE.height / 2);
  assert.ok(left.r > STRONG && left.g < FAINT && left.b < FAINT, `left half should be red, got ${JSON.stringify(left)}`);
  assert.ok(right.b > STRONG && right.r < FAINT && right.g < FAINT, `right half should be blue, got ${JSON.stringify(right)}`);
});

test("htmlPlugin renders a template slide with its Tailwind styles", { timeout: RENDER_TIMEOUT_MS }, async () => {
  const imageFilePath = path.join(tmpDir, "divider.png");
  const htmlFilePath = path.join(tmpDir, "divider.html");
  const plugin = new htmlPlugin({ outputDir: tmpDir, rootDir: getRootDir(), templateOptions: {} });
  await plugin.callNamedFunction("createSectionDividerSlide", { heading: "Render smoke", subheading: "CI" }, { imageFilePath, htmlFilePath });
  assert.ok(fs.readFileSync(htmlFilePath, "utf8").includes("Render smoke"));
  const png = readPng(imageFilePath);
  assert.deepStrictEqual({ width: png.width, height: png.height }, SLIDE_PAGE);
  // The slide's background is a dark indigo gradient; an unstyled page would be white.
  const corner = png.pixelAt(SLIDE_PAGE.width / 2, SLIDE_PAGE.height - 10);
  assert.ok(corner.r < DARK && corner.g < DARK && corner.b > corner.r, `background should be dark blue, got ${JSON.stringify(corner)}`);
});
