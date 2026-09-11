/**
 * reset-local.ts — wipe local Blocks data and re-seed demo accounts.
 *
 * Usage: node --import tsx aws-blocks/scripts/reset-local.ts
 *
 * What it does:
 * 1. Removes .bb-data/ (the local Blocks persistence directory).
 * 2. Runs setup-local.ts to re-create demo accounts and seed data.
 *
 * Safe to run repeatedly. All data in .bb-data/ is synthetic demo data.
 */

import { rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, "..", "..", ".bb-data");

try {
  await rm(dataDir, { recursive: true, force: true });
  console.log("✓ Cleared .bb-data/");
} catch (err) {
  // Directory may not exist on first run — that is fine.
  console.log("  .bb-data/ not found — skipping removal.");
}

// Dynamically import setup-local so it runs in the same process with a clean state.
await import("./setup-local.js");
