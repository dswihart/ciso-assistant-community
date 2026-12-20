# Mobile audit (Phase 0)

Scope: Community Edition frontend (`frontend/`), branch `mobile/phase-0` from `v4.5.0`. `enterprise/` untouched.
Goal: usable at 360–768px and installable as a PWA, with desktop (`>= lg`, 1024px) unchanged.

Evidence:
- Screenshots: `frontend/tests/mobile/screenshots/{iphone-15,pixel-7}/` (249 per project, gitignored), per-route status in `_report.jsonl`.
- Static code review of shell, ModelTable, ModelForm, modals and heavy pages.
- Screens checked by eye: `list__applied-controls`, `detail__compliance-assessments`, `modal__applied-controls`, `sidebar__after-toggle`. Other rows marked *(code)* are derived from the shared component they use, not individually inspected.

## 1. Stack and paths

| Package | Locked version (`frontend/pnpm-lock.yaml`) |
|---|---|
| `@sveltejs/kit` | 3.5.2 |
| `svelte` | 5.60.2 |
| `tailwindcss` / `@tailwindcss/vite` | 4.3.5 |
| `@skeletonlabs/skeleton` / `@skeletonlabs/skeleton-svelte` | 5.0.7 |
| `vite` | 8.4.2 |
| `@playwright/test` | 1.66.0 |

Paths relative to `frontend/`:

| Concern | Path |
|---|---|
| Root layout (modal registry, toaster) | `src/routes/+layout.svelte` |
| App shell | `src/routes/(app)/+layout.svelte` (SideBar + AppBar + Breadcrumbs + `<main>`; third-party users get `src/lib/components/RespondentShell/RespondentShell.svelte`) |
| Sidebar | `src/lib/components/SideBar/SideBar.svelte`, `SideBarHeader/Navigation/Category/Item/Footer/Toggle.svelte`, nav data `SideBar/navData.ts`, visibility `SideBar/navVisibility.ts` + `src/lib/utils/sidebar-config.ts` |
| Breadcrumbs | `src/lib/components/Breadcrumbs/Breadcrumbs.svelte` |
| ModelTable | `src/lib/components/ModelTable/ModelTable.svelte` (+ `Pagination`, `RowsPerPage`, `RowCount`, `Search`, `Th`, `ThFilter`, `ColumnSelector`, `BatchActionBar`, `field/*`), row actions `src/lib/components/TableRowActions/TableRowActions.svelte` |
| ModelForm | `src/lib/components/Forms/ModelForm.svelte` dispatching to `Forms/ModelForm/*Form.svelte` (~100); fields in `src/lib/components/Forms/` |
| Modals | store `src/lib/components/Modals/stores.ts`, renderer `Modals/Modal.svelte`, `CreateModal`, `UpdateModal`, `DeleteConfirmModal`, `PromptConfirmModal`, `ConfirmModal` + ~35 others |
| HTML shell / hooks | `src/app.html`, `src/hooks.server.ts`, `src/hooks.client.ts`, `vite.config.ts` |
| Playwright | `playwright.config.ts` (desktop chromium/firefox), `playwright.docs.config.ts`, `playwright.a11y.config.ts`, **new** `playwright.mobile.config.ts` |

PWA today: none. `src/app.html` viewport is `width=device-width` only; no manifest, no theme-color, no apple-touch-icon, no `src/service-worker.ts`, no CSP on frontend routes.

## 2. Cross-cutting findings (fix once, fixes most routes)

IDs referenced from the route table. Severity: **P0** unusable, **P1** awkward, **P2** polish.

| ID | Where | What breaks at 360px | Sev | Proposed fix (all `max-lg:`-gated, `lg+` unchanged) |
|---|---|---|---|---|
| S1 | `(app)/+layout.svelte:47` (used `:183`, `:259`) | `ml-64` / `ml-7` margin at every width; ~104px content with sidebar open, page still overflows when collapsed. Verified in screenshots. | P0 | Class helper returns `ml-64 max-lg:ml-0` / `ml-7 max-lg:ml-0`. |
| S2 | `SideBar/SideBar.svelte:330`, `+layout.svelte:45` | Sidebar is a 256px `h-screen` column, open by default; covers page on first paint. Collapsed leaves 32px sliver + floating chevron. | P0 | Same `SideBar` component gets a drawer variant below `lg`: `max-lg:fixed max-lg:inset-y-0 max-lg:z-50 max-lg:w-[min(18rem,85vw)] max-lg:h-dvh`, translated off-screen when closed, backdrop, Esc/route-change closes. Separate `mobileOpen` state (default closed); desktop `open` logic untouched. `SideBarToggle` `max-lg:hidden`. |
| S3 | no hamburger exists | No way to open nav on mobile. | P0 | New `SideBar/SideBarHamburger.svelte`, `lg:hidden`, 44×44, in AppBar. |
| S4 | `+layout.svelte:183-230` AppBar | Title `text-2xl` + 6 controls in one row; ⌘K search and Get Started pushed off-screen. Verified. | P0 | `max-lg:flex-wrap`, `max-lg:text-lg`, hide description and kbd hint, icon-only buttons. If AppBar goes `max-lg:static`, update `table-mode/+page.svelte:622` selector `.sticky.top-0.z-50`. |
| S5 | `+layout.svelte:259` `<main>` | `p-8` eats 64px. | P1 | `max-lg:p-3`. Adjust `-mx-6 px-6` in `table-mode/+page.svelte:900` to match. |
| S6 | `Breadcrumbs.svelte:76`, `SideBarFooter.svelte:49` | Breadcrumbs clip; user menu positioned off right edge. | P2 | Horizontal scroll on breadcrumbs; clamp menu position to viewport. |
| S7 | `ChatWidget.svelte:717` (only when `chat_mode` flag on) | Fixed `w-[400px] h-[520px]`. | P1 | `max-lg:inset-2 max-lg:w-auto max-lg:h-auto`. |
| T1 | `ModelTable.svelte:1214` header | `h-16`, no wrap, 5–6 controls; Add button off-screen. Verified (Filters button clipped). | P0 | `max-lg:h-auto max-lg:flex-wrap`, search full width. |
| T2 | `TableRowActions.svelte:154-201` | 14px icon targets, delete next to edit. | P0 | `max-lg:min-w-11 max-lg:min-h-11`. |
| T3 | `ModelTable.svelte:1403` | Quick actions are right-click only; iOS has no `contextmenu`. | P1 | `lg:hidden` kebab button opening the same menu. |
| T4 | `Pagination.svelte:62-130`, `ModelTable.svelte:1854` | ~368px wide pager, sticky footer ~100px tall. | P1 | Compact pager (prev/current/next) and 44px targets below `lg`; footer `max-lg:static`. |
| T5 | `ModelTable.svelte:1244` filter popover | `max-w-lg`, no max height. | P1 | `max-lg:max-w-[calc(100vw-1rem)] max-lg:max-h-[70dvh] overflow-y-auto`. |
| T6 | `ModelTable.svelte:1342` | Horizontal scroll works but name column scrolls away; too many columns. | P1 | `layout="cards"` variant of the **same** ModelTable below `lg` (row → card, first 3 columns + actions), or sticky first column. No `MobileModelTable`. |
| T7 | `ModelTable.svelte:201`, `BatchActionBar.svelte` | `hover:overflow-y-auto` clips on touch; batch bar overflows *(code, unverified)*. | P2 | `max-lg:overflow-y-auto`; `flex-wrap`. |
| M1 | `Modal.svelte:100`, ~25 components using `w-modal` / `w-modal-wide` | Modal clipped on **both** sides at 393px. Verified in `modal__applied-controls`. `w-modal*` not defined in `app.css`/`ciso-theme.css`. | P0 | Define `@utility w-modal { width: min(30rem, 100%) }` and `w-modal-wide` (`min(50rem,100%)`) in a new CSS file imported once; Create/Update/Delete modals `max-lg:w-full max-lg:max-w-full`. |
| M2 | `Modal.svelte:93`, `:104`, `:211` | Backdrop has no `dvh` handling; keyboard covers inputs; body `max-h-[400px]`; footer buttons one row. | P1 | Bottom-sheet variant below `lg` (`max-lg:items-end max-lg:p-0`), `max-h-[85dvh]`, `interactive-widget=resizes-content` in viewport meta, `scroll-margin` on focus. |
| F1 | `MarkdownField.svelte:218` | Preview `min-width: {cols}ch` (~640px). | P0 | `min-width: min({cols}ch, 100%)`. |
| F2 | `ModelForm.svelte:431` + 7 forms (`AppliedControlPolicyForm`, `QuantitativeRiskStudyForm`, `MetricInstanceForm`, `DashboardWidgetForm`, …); 73 unprefixed `grid-cols-2+` across `lib`/`routes` | Two-column ref_id/name grid and other grids squeeze to ~140px. Verified (ref_id/Name split). | P1 | `max-lg:grid-cols-1`. |
| F3 | `AutocompleteSelect`, `TreeSelect/TreeSelectNode.svelte:65` | Small option/expand targets. | P2 | 44px rows below `lg`. |
| C1 | `LognormalDistribution.svelte:283`, `LossExceedanceCurve.svelte:456` | `min-width: 600px`. | P0 | `min(600px, 100%)`. |
| C2 | `TimeSeriesChart.svelte:94`, `ActivityTracker.svelte:117` | Fixed 400px. | P1 | `min(400px, 100%)`. |
| C3 | echarts via `echartsTheme.ts` `mountThemeAwareChart` | Resizes (ResizeObserver), but legends/labels crowd. | P1 | One `compact` option inside `mountThemeAwareChart` (legend bottom/scroll, fewer axis labels) instead of per-chart edits. |
| D1 | `Calendar.svelte:147-247` | Side panel 1/3 width (~95px). | P0 | `max-lg:flex-col`, panel as bottom sheet. |
| D2 | `RiskMatrix.svelte:142-221` | 5×5 grid in ~296px, `text-xl` headers. | P1 | `max-lg:text-xs`, or scroll container with `min-w-[420px]`. |
| D3 | `TreeViewItem.svelte` | Indentation eats width on deep requirement trees. | P1 | Smaller indent step below `lg`. |
| D4 | `my-profile/+page.svelte:78`, `analytics/composer/+page.svelte:37`, `applied-controls/flash-mode/+page.svelte:204` | `w-1/2`, `w-1/3`, `w-3/4 h-3/4 min-h-[600px]`. | P1 | `max-lg:w-full max-lg:flex-col`, `max-lg:h-[90dvh]`. |
| D5 | graph / tree / map / experimental visualisation pages | Not usable at 360px by design. | P2 | Keep pan/zoom; show a "best on a larger screen" hint below `md`. No rework. |

## 3. Route table

Every (app) page route. Generic routes (`[model=urlmodel]`, `/[id]`, `/[id]/edit`) are one row each: they share ModelTable / DetailView / ModelForm, so their breakage is the same for every URL model. "Shot" = screenshot exists for both projects; "skip" = no object id in seed data (see §5).

### 3.1 Generic model routes

| Route | Shot | Breaks at 360px | Fix |
|---|---|---|---|
| `/[model]` list, all `URL_MODEL` values (see `src/lib/utils/types.ts:49`) | yes, all listable models | S1–S4, T1–T7. Add/search off-screen, row actions too small, table overflow. | S1–S4 shell, T1–T6. |
| `/[model]/[id]` generic DetailView | yes where data existed | S1–S5; detail field grid squeezes; related ModelTables inherit T1–T7. | Shell + T*; detail grid `max-lg:grid-cols-1`. |
| `/[model]/[id]/edit` | yes where data existed | S1–S5, F1–F3. | Shell + F*. |
| Create modal from any list (shots: folders, perimeters, applied-controls, assets, risk-assessments) | yes | M1 (clipped both sides), M2, F1, F2. | M1, M2, F1, F2. |
| `/compliance-assessments`, `/evidences`, `/evidence-revisions` third-party variants | detail only for internal user | RespondentShell already stacks *(code)*; forms inherit F*. | F*. |

### 3.2 Dedicated routes

| Route | Shot | Breaks at 360px | Fix |
|---|---|---|---|
| `/` | yes (redirects `/analytics`) | as `/analytics` | — |
| `/analytics` | yes | S1–S4; tab strip clips ("Summary" cut, "Compliance" cut) — verified; KPI cards 2-up at ~150px; charts C3. | Shell; tab strip horizontal scroll; `max-lg:grid-cols-1` on KPI grid; C3. |
| `/analytics/composer` | 400 (needs query) | D4 | D4 |
| `/analytics/gdpr`, `/analytics/tprm` | yes | Shell + C3 *(code)* | Shell, C3 |
| `/applied-controls/[id]` | yes | Shell; detail grid; related tables T* | Shell, T* |
| `/applied-controls/analytics` | yes | Shell + C3 | Shell, C3 |
| `/applied-controls/flash-mode` | yes | D4 (`min-h-[600px]`, `w-3/4`) | D4 |
| `/applied-controls/kanban-mode` | yes | Columns side by side, horizontal scroll *(code)* | `max-lg:snap-x` one column per viewport |
| `/assets/[id]` | yes | Shell, T* | Shell, T* |
| `/assets/graph`, `/assets/tree` | yes | D5 | D5 |
| `/asset-assessments/[id]`, `/action-plan`, `/dependencies` | skip | Shell, T* *(code)* | Shell, T* |
| `/accreditations/[id]`, `/actors/[id]`, `/campaigns/[id]`, `/contracts/[id]`, `/incidents/[id]`, `/projects/[id]`, `/processings/[id]` | yes where seeded (actors), else skip | Shell, detail grid, T* | Shell, T* |
| `/backup-restore` | yes | Shell only | Shell |
| `/business-impact-analysis/[id]` + `/action-plan`, `/dependencies`, `/report`, `/visual` | skip | Shell, T*, D5 for `/visual` *(code)* | Shell, T*, D5 |
| `/calendar`, `/calendar/[year]/[month]` | yes | D1 (side panel ~95px), 7-col month grid cramped | D1; agenda list below `md` |
| `/compliance-assessments/[id]` | yes | **Verified worst page**: header card text broken into 1-word lines, action buttons overlap ("Export"/"Evidences", "Clone"/"Apply"), requirement tree truncated. S1–S5, D3. | Shell; action grid `max-lg:grid-cols-2` with full-width buttons; D3. |
| `/compliance-assessments/[id]/table-mode` | yes (Pixel: >32767px, viewport shot) | Very long; sticky offsets tied to AppBar (S4 note); `-mx-6 px-6` (S5). | S4, S5; per-requirement card layout. |
| `/compliance-assessments/[id]/action-plan`, `/action-plan/analytics`, `/advanced-analytics`, `/evidences-list`, `/flash-mode`, `/assignments` | yes | Shell, T*, C3, D4 (flash-mode) | Shell, T*, C3, D4 |
| `/compliance-assessments/compare`, `/map-from-preview` | 400 (need query) | not assessed | assess in Phase 1 with params |
| `/connected-apps` | yes | Shell, T* | Shell, T* |
| `/dashboards/[id]`, `/dashboards/[id]/layout` | skip | Widget grid fixed columns *(code, unverified)*; layout editor desktop-only | single-column widget grid; `/layout` D5 |
| `/document-containers/[id]/document`, `/document-templates/[id]`, `/document-templates/import`, `/documents`, `/documents/new`, `/documents/[id]/read` | `/documents`, `/document-templates/[id]` yes; rest skip | Shell; editor toolbar width *(code, unverified)* | Shell; toolbar wrap |
| `/dora-incident-reports/[id]`, `/dora-incident-reports/new` | `/new` yes | Shell, F* | Shell, F* |
| `/dpias` | yes | Shell, T* | Shell, T* |
| `/ebios-rm`, `/ebios-rm/[id]` + `/edit`, `/report`, `/visual`, all `workshop-1..5/*` | list yes, rest skip | Workshop cards grid, T*, D5 (`/visual`, ecosystem) *(code)* | Shell, `max-lg:grid-cols-1`, D5 |
| `/entities/graph`, `/entities/tiers`, `/entity-assessments/[id]` | graph/tiers yes | D5; T* | D5, T* |
| `/evidences/review` | yes | Shell; preview pane side-by-side *(code, unverified)* | `max-lg:flex-col` |
| `/experimental` and its 20 sub-pages | yes (`evidence-multifile`, `mapping` >32767px on iPhone) | Mostly D5; `loss-exceedance` C1 **and** a pre-existing page error `Component xAxis.linear is used but not imported` (also desktop). | D5, C1; report page error upstream separately |
| `/experimental/{auditor-preread,mapping,questionnaire-autopilot,library-builder}/[id]/*` | skip (no id source) | not assessed | Phase 1 with seed data |
| `/findings-assessments/[id]`, `/action-plan` | skip | Shell, T* | Shell, T* |
| `/frameworks/[id]`, `/frameworks/[id]/report` | yes | D3 tree indent; report tables T* | D3, T* |
| `/identity-providers`, `/[int]`, `/edit` | redirects to `/analytics` (not enabled) | not assessed | — |
| `/journeys`, `/journeys/[id]` | list yes | Shell *(code)* | Shell |
| `/libraries`, `/loaded-libraries/[id]`, `/stored-libraries/[id]` | yes | Shell, T*, D3 | Shell, T*, D3 |
| `/metric-definitions/[id]`, `/metric-instances/[id]` | skip | C2 (TimeSeriesChart 400px) | C2 |
| `/my-assignments`, `/my-requests`, `/requests`, `/tasks-review`, `/recap`, `/search`, `/scoring-assistant`, `/presets` | yes | Shell, T* | Shell, T* |
| `/my-tasks`, `/auditee-dashboard`, `/auditee-assessments/[id]` | yes / skip | Shell, T* | Shell, T* |
| `/my-profile` | yes | D4 (`w-1/2` columns) | D4 |
| `/my-profile/change-password` | yes | Shell, F* | Shell, F* |
| `/my-profile/settings`, `/setup-mfa` | redirect `/reauthenticate` | `/reauthenticate` shell only | Shell |
| `/object-classifications/[id]`, `/operating-modes/[id]`, `/operational-scenarios/[id]`, `/strategic-scenarios/[id]` | skip | Shell, detail grid *(code)* | Shell |
| `/policies/[id]`, `/policies/[id]/document` | skip | Shell; document view F1 | Shell, F1 |
| `/portal-editor*` | redirects (feature off) | not assessed | — |
| `/posture-assessments/[id]`, `/tree`, `/runs/new`, `/runs/[rid]` | skip | D3, T* *(code)* | D3, T* |
| `/quantitative-risk-studies/[id]` + `/action-plan`, `/executive-summary`, `/key-metrics`; `/quantitative-risk-scenarios/[id]`, `/quantitative-risk-hypotheses/[id]` | skip | C1 (600px min-width charts), F2 | C1, F2 |
| `/quick-forms/[id]/preview`, `/quick-form-responses/[id]` | skip | F* *(code)* | F* |
| `/reference-controls/[id]` | yes | Shell, T* | Shell, T* |
| `/reports`, `/reports/dora-roi`, `/reports/soa` | yes | Shell, F* | Shell, F* |
| `/reports/soa/results` | 400 (needs query) | not assessed | — |
| `/requirement-assessments/[id]`, `/edit` | yes | Title and actions side by side (`+page.svelte:240-265`); F1, F2 | `max-lg:flex-col`; F1, F2 |
| `/requirement-mapping-sets/graph` | yes | D5 | D5 |
| `/responsibility-matrices/[id]` | skip | Wide matrix *(code)* | scroll container + sticky first column |
| `/risk-assessments/[id]` + `/action-plan`, `/action-plan/analytics`, `/analytics`, `/convert-to-quantitative`, `/trajectory` | yes | Shell, T*, D2, C3 | Shell, T*, D2, C3 |
| `/risk-matrices/[id]` | yes | D2 | D2 |
| `/risk-scenarios/[id]`, `/edit` | skip | D2 (inline matrices), F2 | D2, F2 |
| `/ro-to/[id]`, `/edit`, `/stakeholders/[id]/edit` | skip | F* | F* |
| `/security-advisories/[id]`, `/security-exceptions/[id]` | skip | Shell | Shell |
| `/service-accounts*` | redirect `/analytics` | not assessed | — |
| `/settings`, `/settings/webhooks/endpoints/[id]` | settings yes | Tab strip clip, forms F* | tab strip scroll, F* |
| `/task-nodes/[id]`, `/task-templates/[id]`, `/task-templates/analytics` | analytics yes | C3, Shell | C3, Shell |
| `/terminologies`, `/terminologies/[field_path]` | list yes | Shell, T* | Shell, T* |
| `/threat-models/[id]`, `/graph`, `/select` | skip (list 403) | D5 for graph | D5 |
| `/ttp-catalogs`, `/ttp-catalogs/[id]` | 403 for seeded admin | not assessed | — |
| `/users/[id]/edit`, `/disable-mfa`, `/set-password` | yes | F* | F* |
| `/validation-flows`, `/validation-flows/[id]`, `/workflows/[id]` | list yes | Shell, T* | Shell, T* |
| `/vulnerabilities/treemap` | yes | D5 | D5 |
| `/x-rays`, `/x-rays/inspect` | yes | Shell, issue tables T* | Shell, T* |
| Command palette (⌘K) | yes | Trigger off-screen (S4); dialog width *(code)* | S4; `max-lg:inset-x-2` |

### 3.3 Non-layout problems seen during capture (not mobile-specific, out of scope, noted only)

| Route | Result |
|---|---|
| `/sso-settings`, `/general-settings`, `/feature-flags`, `/permissions` | 500 on iPhone run; `/permissions` also Pixel; `/requirements` 500 on Pixel only. `general-settings`/`feature-flags` passed on rerun: likely timeouts under 2 workers, not confirmed. |
| `/ttp-catalogs`, `/tactics`, `/threat-models`, `/idp-groups`, `/commitments`, `/workflows`, `/workflow-versions` | 403 for the seeded superuser (some Pixel only). |
| `/experimental/loss-exceedance` | `Component xAxis.linear is used but not imported` page error. |

## 4. PWA proposal

New files only, plus one edit to `src/app.html`:

| File | Content |
|---|---|
| `static/manifest.webmanifest` | `name`, `short_name`, `start_url: "/analytics"`, `scope: "/"`, `display: "standalone"`, theme/background colours, icons 192, 512, 512 maskable. |
| `static/icons/*` | Generated once from the largest image in `favicon.ico` (or `ciso.svg` padded to square) + 180px `apple-touch-icon.png`. |
| `static/offline.html` | Static fallback for failed navigations. |
| `src/lib/utils/sw-routes.ts` | Pure `isNeverCached(url, request)` deny-list, unit-tested with vitest. |
| `src/service-worker.ts` | SvelteKit native SW (`$service-worker`), see rules below. |
| `src/app.html` (edit) | viewport `width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content`; `theme-color` light/dark; `<link rel="manifest" crossorigin="use-credentials">`; apple meta. |

Service worker rules:
- Precache only `build` (immutable `_app/immutable/*`) and `offline.html`, cache name keyed on `version`; delete old caches on `activate`.
- `fetch` returns **without** `respondWith` (browser default, never touches cache) for: non-GET, cross-origin, any path starting `/api/` or `/fe-api/`, any URL containing `__data.json`, `/mcp`, `/login`, `/logout`, `/sso`, `/password-reset`, `/first-connexion`, `/reauthenticate`, `/trust`, `/select-options`, and requests with `Authorization` or `Range` headers.
- Navigations: network-only, `offline.html` on network failure. Never `cache.put` runtime responses.
- Cache-first only for URLs in `build`.

CSP: none on frontend routes today, so no change needed. If one is added later it needs `worker-src 'self'`, `manifest-src 'self'`, and a nonce/hash for the inline theme script in `app.html`.

Deployment notes: Caddy `tls internal` root must be trusted on the device or the SW will not register; any SSO proxy must allow `/manifest.webmanifest`, `/service-worker.js`, `/icons/*`, `/_app/*` unauthenticated.

## 5. Coverage gaps

- About 130 detail routes skipped: no object of that model in seed data (EBIOS-RM tree, privacy, resilience, quantitative risk, workflows, metrology, threat models, risk scenarios, dashboards, evidences, policies, findings). Rows above marked *(code)* are inferred from shared components.
- No id source: `/experimental/*/[id]`, `/identity-providers/[id]`, `/portal-editor/[id]`, `/terminologies/[field]`, `/documents/[id]/read`, `/posture-assessments/[id]/runs/[rid]`, `/quick-forms/[id]/preview`, `/settings/webhooks/endpoints/[id]`.
- Phase 1 should extend seed data (or reuse `tests/utils/test-utils.ts` `populateDatabase`) before relying on screenshots for these.
- 768px (tablet) not captured; Phase 1 should add an iPad Mini project and a 1280px desktop baseline diff to prove `>= lg` is unchanged.

## 6. Proposed Phase 1 order

1. Shell: S1–S5 (one `SideBar` with drawer variant, hamburger, AppBar wrap). Fixes the P0 on every route.
2. Modals + forms: M1, M2, F1, F2.
3. ModelTable: T1–T6 (`layout="cards"` variant on the same component).
4. Heavy pages: D1–D4, C1–C3; `/compliance-assessments/[id]` action grid.
5. PWA files (§4) + `sw-routes.ts` unit tests.
6. Playwright: add assertions (no horizontal overflow: `document.documentElement.scrollWidth <= innerWidth`), iPad Mini, 1280px desktop visual diff.

## 7. Running the capture

```
cd frontend
MOBILE_BASE_URL=https://localhost:8443 MOBILE_EMAIL=... MOBILE_PASSWORD=... npx -y pnpm@12.15.0 exec playwright test -c playwright.mobile.config.ts
```
Installed pnpm is too old for this repo (`packages field missing or empty`); use `pnpm@12.15.0`. `MOBILE_KEEP=1` keeps existing screenshots on partial re-runs. Details in `frontend/tests/mobile/README.md`.
