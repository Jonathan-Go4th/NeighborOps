# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/smoke/app.test.ts >> app loads and renders sign-in form
- Location: tests/smoke/app.test.ts:36:1

# Error details

```
Error: browserType.launch: Executable doesn't exist at /Users/navyasgurupadmath/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell
╔════════════════════════════════════════════════════════════╗
║ Looks like Playwright was just installed or updated.       ║
║ Please run the following command to download new browsers: ║
║                                                            ║
║     npx playwright install                                 ║
║                                                            ║
║ <3 Playwright Team                                         ║
╚════════════════════════════════════════════════════════════╝
```

# Test source

```ts
  1  | /**
  2  |  * Smoke tests — Stage 1 PWA wiring
  3  |  *
  4  |  * Verifies:
  5  |  * 1. The Blocks API health endpoint responds (backend reachable).
  6  |  * 2. The React app root loads and renders the sign-in form.
  7  |  *
  8  |  * Requires the full dev stack to be running:
  9  |  *   npm run dev   (or: npm run dev:server + npx vite --port 3100)
  10 |  *
  11 |  * Run with:
  12 |  *   npx playwright test tests/smoke/app.test.ts
  13 |  */
  14 | 
  15 | import { test, expect, chromium } from "@playwright/test";
  16 | 
  17 | const API_BASE = "http://localhost:3001";
  18 | const APP_BASE = "http://localhost:3001";
  19 | 
  20 | // ---------------------------------------------------------------------------
  21 | // 1. API health — the Blocks runtime config endpoint
  22 | // ---------------------------------------------------------------------------
  23 | 
  24 | test("Blocks config endpoint responds with local environment", async () => {
  25 |   const res = await fetch(`${API_BASE}/.aws-blocks/config.json`);
  26 |   expect(res.status).toBe(200);
  27 |   const body = await res.json() as { environment?: string; apiUrl?: string };
  28 |   expect(body.environment).toBe("local");
  29 |   expect(typeof body.apiUrl).toBe("string");
  30 | });
  31 | 
  32 | // ---------------------------------------------------------------------------
  33 | // 2. React app loads and shows the sign-in gate
  34 | // ---------------------------------------------------------------------------
  35 | 
  36 | test("app loads and renders sign-in form", async () => {
> 37 |   const browser = await chromium.launch({ headless: true });
     |                                  ^ Error: browserType.launch: Executable doesn't exist at /Users/navyasgurupadmath/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell
  38 |   const page = await browser.newPage();
  39 | 
  40 |   await page.goto(APP_BASE, { waitUntil: "networkidle" });
  41 | 
  42 |   // The sign-in gate is always shown before authentication
  43 |   await expect(page.getByText("Sign in to NeighborOps")).toBeVisible();
  44 | 
  45 |   // The Blocks Authenticator mounts inside #blocks-auth-container
  46 |   const authContainer = page.locator("#blocks-auth-container");
  47 |   await expect(authContainer).toBeAttached();
  48 | 
  49 |   await browser.close();
  50 | });
  51 | 
```