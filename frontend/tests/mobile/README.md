# Mobile screenshots (Phase 0)

Captures full-page screenshots of every (app) route on iPhone 15 (WebKit) and Pixel 7 (Chromium). No assertions.

```sh
cd frontend
export MOBILE_BASE_URL=https://localhost:8443 MOBILE_EMAIL=... MOBILE_PASSWORD=...
pnpm exec playwright install webkit chromium
pnpm exec playwright test -c playwright.mobile.config.ts
```

- Output: `tests/mobile/screenshots/<project>/<slug>.png`
- Per-route log (status, console errors, 5xx responses): `tests/mobile/screenshots/<project>/_report.jsonl`
- Routes: `routes.ts`. Detail ids are resolved at runtime from the list page's first row; no rows means skipped.
- Re-run a subset without wiping screenshots: `MOBILE_KEEP=1`.
- Filter: `--project pixel-7`, `-g "list:"`, `-g "detail:"`, `-g "modal:"`, `-g "sidebar"`.

`links.mobile.ts` has assertions and writes data. It runs only with the ids of demo records, on `desktop-1280`:
`SAVES_REQUIREMENT=<id> SAVES_RISK=<id>`. The audit and the risk assessment must not be locked.
