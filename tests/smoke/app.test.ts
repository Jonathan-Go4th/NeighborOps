/**
 * Smoke tests — Stage 1 PWA wiring
 *
 * Verifies:
 * 1. The Blocks API health endpoint responds (backend reachable).
 * 2. The React app root loads and renders the sign-in form.
 *
 * Requires the full dev stack to be running:
 *   npm run dev   (or: npm run dev:server + npx vite --port 3100)
 *
 * Run with:
 *   npx playwright test tests/smoke/app.test.ts
 */

import { test, expect, chromium } from "@playwright/test";

const API_BASE = "http://localhost:3001";
const APP_BASE = "http://localhost:3001";

// ---------------------------------------------------------------------------
// 1. API health — the Blocks runtime config endpoint
// ---------------------------------------------------------------------------

test("Blocks config endpoint responds with local environment", async () => {
  const res = await fetch(`${API_BASE}/.aws-blocks/config.json`);
  expect(res.status).toBe(200);
  const body = await res.json() as { environment?: string; apiUrl?: string };
  expect(body.environment).toBe("local");
  expect(typeof body.apiUrl).toBe("string");
});

// ---------------------------------------------------------------------------
// 2. React app loads and shows the sign-in gate
// ---------------------------------------------------------------------------

test("app loads and renders sign-in form", async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  await page.goto(APP_BASE, { waitUntil: "networkidle" });

  // The sign-in gate is always shown before authentication
  await expect(page.getByText("Sign in to NeighborOps")).toBeVisible();

  // The Blocks Authenticator mounts inside #blocks-auth-container
  const authContainer = page.locator("#blocks-auth-container");
  await expect(authContainer).toBeAttached();

  await browser.close();
});
