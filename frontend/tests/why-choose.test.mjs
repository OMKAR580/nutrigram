import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");

test("WhyChooseSection defines 4 concise, claim-safe Nutrigram cards", () => {
  const src = fs.readFileSync(
    path.join(frontendRoot, "src/components/why-choose/WhyChooseSection.tsx"),
    "utf8"
  );

  for (const title of [
    "Thoughtful Selection",
    "Clear Product Details",
    "Easy Product Discovery",
    "Simple Ordering",
  ]) {
    assert.ok(src.includes(title), `Missing card title: ${title}`);
  }

  assert.ok(src.includes("Goodness in"));
  assert.ok(src.includes("Every Choice."));
  assert.ok(
    src.includes("Discover a simpler way to explore everyday pantry essentials.")
  );
  assert.doesNotMatch(
    src,
    /\b(organic|chemical-free|preservative-free|stone-ground|certified|vitamin)\b/i
  );
});

test("CardDeal preserves strip curl algorithm and reduced-motion/cleanup hooks", () => {
  const src = fs.readFileSync(
    path.join(frontendRoot, "src/components/ui/card-deal.tsx"),
    "utf8"
  );
  assert.match(src, /const SEG = 12/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /IntersectionObserver/);
  assert.match(src, /ResizeObserver/);
  assert.match(src, /cancelAnimationFrame\(raf\)/);
});

test("HomePage mounts WhyChooseSection once immediately after StorySection", () => {
  const pageSrc = fs.readFileSync(
    path.join(frontendRoot, "src/app/page.tsx"),
    "utf8"
  );
  const matches = pageSrc.match(/<WhyChooseSection\s*\/>/g) || [];
  assert.equal(matches.length, 1);
  const storyIdx = pageSrc.indexOf("<StorySection />");
  const whyIdx = pageSrc.indexOf("<WhyChooseSection />");
  assert.ok(storyIdx !== -1 && whyIdx > storyIdx);
});
