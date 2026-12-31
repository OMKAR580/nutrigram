import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");

const {
  STORY_STAGES,
  getActiveStageIndexForProgress,
} = await import("../src/lib/story/storyConfig.ts");

test("STORY_STAGES defines 4 balanced nature-to-kitchen stages with real images", () => {
  assert.equal(STORY_STAGES.length, 4);
  assert.deepEqual(
    STORY_STAGES.map((s) => s.id),
    ["origin", "craft", "freshness", "kitchen"]
  );
  for (const stage of STORY_STAGES) {
    assert.ok(stage.image.startsWith("/images/"));
    const diskPath = path.join(frontendRoot, "public", stage.image.replace(/^\//, ""));
    assert.equal(fs.existsSync(diskPath), true, `Missing stage image: ${diskPath}`);
  }
});

test("getActiveStageIndexForProgress advances 0..3 and handles out-of-range/NaN safely", () => {
  assert.equal(getActiveStageIndexForProgress(-0.2), -1);
  assert.equal(getActiveStageIndexForProgress(0), -1);
  assert.equal(getActiveStageIndexForProgress(0.1), 0);
  assert.equal(getActiveStageIndexForProgress(0.35), 1);
  assert.equal(getActiveStageIndexForProgress(0.65), 2);
  assert.equal(getActiveStageIndexForProgress(0.9), 3);
  assert.equal(getActiveStageIndexForProgress(1.5), 3);
  assert.equal(getActiveStageIndexForProgress(Number.NaN), -1);
});

test("Blender, GLB models, and image-sequence story assets are completely removed", () => {
  assert.equal(fs.existsSync(path.join(frontendRoot, "public/models")), false);
  assert.equal(fs.existsSync(path.join(frontendRoot, "public/story-frames")), false);

  const storySrc = fs.readFileSync(
    path.join(frontendRoot, "src/components/story/StorySection.tsx"),
    "utf8"
  );
  assert.equal(storySrc.includes("three"), false);
  assert.equal(storySrc.includes("story-frames"), false);
  assert.equal(storySrc.includes(".glb"), false);
});

test("HomePage integrates StorySection once alongside existing sections", () => {
  const pageSrc = fs.readFileSync(
    path.join(frontendRoot, "src/app/page.tsx"),
    "utf8"
  );
  const matches = pageSrc.match(/<StorySection\s*\/>/g) || [];
  assert.equal(matches.length, 1);
  assert.match(pageSrc, /<Navbar\s*\/>/);
  assert.match(pageSrc, /<HeroSection\s*\/>/);
  assert.match(pageSrc, /<FeaturedProductsSection\s*\/>/);
  assert.match(pageSrc, /<ShopByCategorySection\s*\/>/);
});
