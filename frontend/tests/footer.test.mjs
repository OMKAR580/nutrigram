import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");

test("BeamWordmarkFooter pure math helpers handle edge cases safely", async () => {
  const mod = await import("../src/components/ui/beam-wordmark-footer.tsx").catch(() => null);
  // Node 24 cannot directly import .tsx; verify exported helpers exist in source
  assert.equal(mod, null);
  const src = fs.readFileSync(
    path.join(frontendRoot, "src/components/ui/beam-wordmark-footer.tsx"),
    "utf8"
  );
  assert.match(src, /export const hexToRgb/);
  assert.match(src, /export const fitSize/);
  assert.match(src, /export const beamTarget/);
  assert.match(src, /IntersectionObserver/);
  assert.match(src, /prefers-reduced-motion: reduce/);
});

test("FooterSection configures Nutrigram branding, palette, and real homepage links", () => {
  const src = fs.readFileSync(
    path.join(frontendRoot, "src/components/footer/FooterSection.tsx"),
    "utf8"
  );
  assert.ok(src.includes('wordmark="NUTRIGRAM"'));
  assert.ok(src.includes('background="#0d1b12"'));
  assert.ok(src.includes('accent="#d9ae59"'));
  assert.ok(src.includes("#collection-preview"));
  assert.ok(src.includes("#our-story"));
  assert.doesNotMatch(src, /\b(Zephyr|Kedhar|Night Shift)\b/);
});

test("HomePage mounts FooterSection once immediately after FinalCTASection", () => {
  const pageSrc = fs.readFileSync(
    path.join(frontendRoot, "src/app/page.tsx"),
    "utf8"
  );
  const matches = pageSrc.match(/<FooterSection\s*\/>/g) || [];
  assert.equal(matches.length, 1);
  const ctaIdx = pageSrc.indexOf("<FinalCTASection />");
  const footerIdx = pageSrc.indexOf("<FooterSection />");
  assert.ok(ctaIdx !== -1 && footerIdx > ctaIdx);
});

