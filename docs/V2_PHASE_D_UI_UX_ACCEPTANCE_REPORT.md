# SignedChange V2 Phase D: UI/UX and navigation report

Agent: SC Designer, assigned by Grok Bot (coordinator). Date: 1 Dec 2026, 03:45 WAT (Africa/Lagos, UTC+1).
Repository `Gabii2178/SignedChange`, branch `Gabii2178-patch-1`, base commit **`79e8a04`** (fresh clone at `/workspace/sc-designer`; head matched the brief).
**Nothing is committed, pushed or deployed.** Every status below describes local, uncommitted working-tree changes tested on a local server with Miniflare. No requirement is ACCEPTED: only the owner can accept.

## 1. What was built and what was not built

**Built (local, uncommitted, tested in headless Chrome):**

1. **Fixed the clipped "Create a change record" header button** on every page. Cause: `#menu .accent { display: inline-block }` beat the `inline-flex` centring (it has higher specificity), and with `line-height: 1` the text sat at the top of the 40px button. Fix: `sc.css`.
2. **One primary menu everywhere.** All 38 pages with a menu now offer the same 7 destinations. `app.html` used to have a different 4-item menu and `verify.html` a 2-item menu. The amber **Create a change record** link now opens the create form (`app.html#create`) instead of the documents list. `verify.html` also gets the standard footer.
3. **Tablet header.** Between 768 and 1199px the header used to wrap onto 2–3 rows (112–156px tall). It now uses the Menu button below 1200px, giving one 64px row at every width in English and French.
4. **Controls for unavailable features are hidden on customer screens:** Apple and Microsoft sign-in, the optional identity check, and "Email the link" (the invitation mailer has no real transport). They are hidden with CSS only. Markup, `app.js`, `trust.js` and all Worker code stay in place, so deleting one CSS rule brings each one back.
5. **French gaps closed:** the documents search placeholder, the display-currency suggestion and the exchange-rate line (in `trust.js`, now through `scT`, with 7 new EN/FR keys), and the theme button's screen-reader label and announcement (`controls.js`).
6. **Preserved:** the Light/Dark/System selector, the EN/FR language selector, the dark navy chrome (`#123B63` light, `#0E1A27` dark) and the white agreement sheet. Browser tests check all of them.
7. **Browser regression suite** `site/test/phase-d-ui.mjs` (Playwright, headless Chrome, local server and Miniflare): **22/22 pass** on the Phase D tree. On the unmodified base `79e8a04` it scores **11/21** (10 failures), so it catches the original defects.
8. **Route and navigation inventory:** `docs/V2_PHASE_D_ROUTE_NAV_INVENTORY.md`.
9. **Before and after screenshots** of 8 key screens at desktop, tablet and mobile, EN and FR, plus dark theme: 47 before and 47 after, all real headless captures.

**Not built (needs approval, belongs to another owner, or deferred):**

- The `#akey` placeholder "Created with your first document" is still English in French. The input is inside the `#buy` card (payment markup), so this is proposal P-1.
- The "Blank (write your own)" template option is still English in French. It comes from `app.js` (`tplOptionLabel`), so this is proposal P-3.
- Pricing copy still says $9/month and $49 Lifetime. Copy change is proposal P-2 only, and needs the owner's review.
- Buy, Restore Pro and Gift code stay visible. They are payment markup and the PayPal preview guard handles them.
- The misleading Google "configuration pending" helper text: `app.js` always shows it, even when Google is ready (P-4).
- Apple/Microsoft and identity markup are hidden, not removed. Removing them from `app.html` is Gatekeeper's call (P-5).
- No preview deployment, so nothing is DEPLOYED or checked on the preview URL.
- `v2-phase-instructions-t300u.md` was never present in `/workspace/signedchange-standards/`, so it was not read.

## 2. Requirements and statuses

The 9 statuses come from the standard. TESTED here means tested locally only: not committed and not deployed.

| ID | Requirement | Status | Files | Evidence |
|---|---|---|---|---|
| D-1 | Audit the customer UI; route and navigation inventory | IMPLEMENTED | `docs/V2_PHASE_D_ROUTE_NAV_INVENTORY.md` | Static link scan: 0 dead internal links; findings in section 3 |
| D-2 | Consistent primary navigation; Create opens the form | TESTED | 37 HTML pages, `app.html`, `verify.html` | phase-d-ui: "same 7 destinations (38 pages)", "Create… opens the create form" at 390 and 820px |
| D-3 | Tablet/desktop header on one row, no sideways scroll | TESTED | `site/sc.css` | phase-d-ui: one row and no overflow at 390/820/1024/1280/1440, EN and FR, 5 pages |
| D-4a | French coverage: search placeholder, FX texts, theme label | TESTED | `site/app.html`, `site/trust.js`, `site/controls.js`, `site/i18n/fr.js` | i18n-coverage en 441 / fr 441 / 0 missing; fr-coverage PASS; fr-render PASS; phase-d-ui French scan of 8 key screens PASS |
| D-4b | French: `#akey` placeholder, "Blank (write your own)" option | BLOCKED | `#buy` markup, `app.js` | Needs coordinator approval (P-1, P-3). Reported by phase-d-ui as KNOWN, not counted |
| D-5a | Hide Apple and Microsoft sign-in (keep backend) | TESTED | `site/sc.css` | phase-d-ui account checks (EN 1280, FR 390); oauth code untouched |
| D-5b | Hide "Email the link" (no real mail transport) | TESTED | `site/sc.css` | phase-d-ui; v2-acceptance #24 still passes (backend behaviour unchanged) |
| D-5c | Payment controls on the preview (Buy/Restore/Gift) | BLOCKED | `#buy`, `pricing.html` | Payment markup is out of scope; covered by the PayPal preview guard (P-2) |
| D-6 | Hide the optional identity check until a provider exists | TESTED | `site/sc.css` | phase-d-ui: no identity heading/button visible; trust-browser 12/12 (backend still works) |
| D-7 | Keep the theme selector, language selector, navy chrome and white sheet | TESTED | none removed | phase-d-ui: theme choices, dark navy header, white review sheet in dark theme, EN↔FR switch persists |
| D-8 | Desktop, tablet and mobile verification | TESTED | none | Screenshots at 1440×900, 820×1180 and 390×844; phase-d-ui width sweep |
| D-9 | Browser regression checks for key journeys | TESTED | `site/test/phase-d-ui.mjs`, `phase-d-harness.mjs`, `phase-d-shots.mjs` | 22/22 now; 11/21 on base `79e8a04` |
| D-10 | Fix the clipped "Create a change record" header text | TESTED | `site/sc.css` | phase-d-ui clip check (EN/FR, 5 widths, 5 pages); before/after header crops |
| D-11 | Pricing copy ($5/month, $49/year, no Lifetime) | DEFERRED | none changed | Proposal P-2 for owner review |
| D-12 | Google helper text says "pending" even when Google is ready | BLOCKED | `site/app.js` | Needs coordinator/Gatekeeper approval (P-4) |

No item is DEPLOYED. There is no preview deployment, commit SHA or deployment ID for Phase D.

## 3. Audit findings (summary)

- **Header:** clipped CTA on every page at ≥768px (fixed); 2–3-row header on tablets (fixed); three different menus (fixed).
- **Navigation:** no dead links. Before Phase D the header CTA "Create a change record" landed on the Documents list (fixed). The signer page `sign.html` deliberately has no menu, so a signer with no account stays focused. Kept.
- **Account:** Apple/Microsoft showed "configuration pending" and the identity check could not complete (hidden). Google shows "configuration pending" locally (no client ID). On the preview it is ready, but the helper text still says pending (P-4).
- **Dashboard and wizard:** layout is consistent. The sticky step bar overlaps the catalogue only in full-page captures (a capture artefact, not on screen). At 700–900px the step bar is already static.
- **Pricing:** shows $9 Monthly and $49 Lifetime, which conflicts with the stated $5/month and $49/year (P-2). Buy buttons appear on `pricing.html` and in `#buy` (guarded on the preview).
- **French:** marketing pages and most app screens were already covered. Remaining gaps are listed in D-4a/D-4b. The FX source name ("European Central Bank reference rates via Frankfurter…") comes from the Worker and stays English. A language switch in place does not re-render the FX lines until reload.

## 4. Tests run (exact commands, 1 Dec 2026, local)

Prerequisites: `cd worker && npm ci && npx esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js`; `playwright-core` in `/workspace/pw-tools` (or set `PLAYWRIGHT_CORE`); Chrome at `/usr/bin/google-chrome`.

| Command | Result |
|---|---|
| `node site/test/phase-d-ui.mjs` | **22/22 PASS** |
| `SC_SITE_DIR=<pristine 79e8a04 site> node site/test/phase-d-ui.mjs` | 11/21 (10 FAIL, expected: proves the checks catch the defects) |
| `node site/test/i18n-coverage.mjs` | PASS (en 441, fr 441, 0 missing) |
| `node site/test/fr-coverage.mjs` | PASS |
| `node site/test/fr-render.mjs` | PASS |
| `node site/test/rc-hardening.mjs` | 17/17 PASS |
| `node site/test/trust-browser.mjs` | 12/12 PASS |
| `node site/test/v2-acceptance.mjs` | 31/31 PASS |
| `node site/test/m4-browser.mjs` | 152/154. The same 2 failures appear on pristine `79e8a04` (152/154): "copying a signed document…" (known since Phase A) and "no non-payment external host" (a box Chrome extension `chrome-extension://acfpeoeb…` injects a script; environmental) |

`m4-browser.mjs` was updated in 3 assertions on purpose: the menu breakpoint moved from 768 to 1200px (home layout, header order), and the theme label check accepts the French "sombre". Without these edits, 5 more m4 checks fail, because they encode the old 768px breakpoint.
Logs: `/workspace/signedchange-reports/phase-d/test-logs/`. Payment, billing and live suites were not run (standing payment boundary). Worker suites were not re-run because no Worker file changed.

## 5. Screenshots

`/workspace/signedchange-reports/phase-d/screenshots/` holds `{before,after}-{home,pricing,product,app,create,account,verify,sign}-{desktop,tablet,mobile}-{en,fr}[-dark].png` and `{before,after}-header-app-desktop-{en,fr,en-dark}.png` (47 + 47). Key pairs: `*-header-app-desktop-en.png` (clipped CTA), `*-home-tablet-en.png` (3-row vs 1-row header), `*-account-desktop-{en,fr}.png` (Apple/Microsoft/identity removed, French FX text). All are real headless Chrome captures from the local server. No real person's face or likeness is used.

## 6. Proposals needing approval (not applied)

- **P-1 (coordinator; `#buy` markup):** in `site/app.html` change `<input id="akey" readonly placeholder="Created with your first document">` to add `data-i18n-placeholder="account.keyPh"`, with keys `account.keyPh`: EN "Created with your first document", FR "Créée avec votre premier document". The PayPal guard anchors are not affected.
- **P-2 (owner; pricing copy only):** when plans and checkout are changed by their owners, `pricing.html` and `#buy` would read: Free $0 (3 documents) · Pro Monthly **$5 / month** · Pro Yearly **$49 / year**; remove "Pro Lifetime", "Pay once, no renewals" and "Best value"; replace "Checkout still charges these amounts." with "Prices in USD. Cancel any time." Update the JSON-LD `offers` in `app.html` and `pricing.html` to match. No change before plans and checkout match.
- **P-3 (coordinator; `app.js`):** in `tplOptionLabel` use `window.scT ? scT('tpl.custom') : 'Blank (write your own)'`, as `templates.js` already does.
- **P-4 (Gatekeeper; `app.js loadOauth`):** set `#oauthMsg` to the pending help only when a visible provider is not `ready`; otherwise clear it.
- **P-5 (Gatekeeper):** optionally remove the Apple/Microsoft buttons and the identity block from `app.html` markup instead of hiding them with CSS. The backend stays either way.
- **P-6 (Phase C):** when invitations use a real mail transport, delete the `#emailLink` rule in `sc.css`.

## 7. Limitations

- Local only: no commit, push or preview deploy, so preview behaviour is unverified.
- Hiding is CSS-only. If `sc.css` fails to load, the hidden controls would show (they still fail safely, as before).
- The FX source string from the Worker stays English. FX lines refresh language only on reload.
- `sign.html` was checked without a valid token (error state) in the new suite. The full signing flow is covered by m4/v2-acceptance.
- Off-origin requests are blocked in the Phase D harness, so analytics/PayPal behaviour is not exercised here.
