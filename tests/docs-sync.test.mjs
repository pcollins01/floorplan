import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("every docs/*.md guide is indexed in docs/README.md", () => {
  const docsDir = path.join(REPO_ROOT, "docs");
  const index = fs.readFileSync(path.join(docsDir, "README.md"), "utf8");
  const guides = fs
    .readdirSync(docsDir)
    .filter((f) => f.endsWith(".md") && f !== "README.md")
    .sort();
  const missing = guides.filter((g) => !index.includes(g));
  assert.deepEqual(missing, [], `Guides missing from docs/README.md: ${missing.join(", ")}`);
});
