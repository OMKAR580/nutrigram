import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");

test("FinalCTASection renders required copy and links to /store", () => {
  const src = fs.readFileSync(
    path.join(frontendRoot, "src/components/cta/FinalCTASection.tsx"),
    "utf8"
  );
  const normalized = src.replace(/\s+/g, " ");
  assert.ok(normalized.includes("Bring Goodness"));
  assert.ok(normalized.includes("Home."));
  assert.ok(
    normalized.includes(
      "Explore thoughtfully selected everyday pantry essentials and find something good for your kitchen."
    )
  );
  assert.ok(src.includes("Explore Our Collection"));
  assert.ok(src.includes('href="/store"'));
  assert.doesNotMatch(src, /\b(discount|limited time|hurry|sale|free shipping)\b/i);
});

test("HomePage mounts FinalCTASection once immediately after WhyChooseSection", () => {
  const pageSrc = fs.readFileSync(
    path.join(frontendRoot, "src/app/page.tsx"),
    "utf8"
  );
  const matches = pageSrc.match(/<FinalCTASection\s*\/>/g) || [];
  assert.equal(matches.length, 1);
  const whyIdx = pageSrc.indexOf("<WhyChooseSection />");
  const ctaIdx = pageSrc.indexOf("<FinalCTASection />");
  assert.ok(whyIdx !== -1 && ctaIdx > whyIdx);
});

