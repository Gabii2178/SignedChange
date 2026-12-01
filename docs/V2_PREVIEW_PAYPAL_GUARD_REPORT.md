# SignedChange V2 — Phase A preview safety containment (PayPal guard)

Owner task t304u, second task. Local-only work on a fresh clone of `Gabii2178-patch-1` at
`7027982c1196131f8dd21089264f326abe31e507` (`/workspace/sc-paypal-guard`). Report written
Tuesday 1 December 2026, 03:10 WAT.

**Nothing was committed, pushed or deployed. No Cloudflare, secret, PayPal or email action was taken.**
`git status` shows only 5 new untracked files. No tracked file was modified.

## 1. What was built and what was not

### Built (status: IMPLEMENTED and TESTED locally; not deployed, not ACCEPTED)

| # | Item | Status |
|---|---|---|
| 1 | Repo-owned preview build `preview/build-preview.mjs`. It strips all PayPal wiring from the preview copy of the site, uses same-origin API, and fails the build if any production payment reference survives | IMPLEMENTED, TESTED |
| 2 | Shared guard rules and output scanner `preview/guard-rules.mjs` | IMPLEMENTED, TESTED |
| 3 | Repo-owned preview Worker entry `worker/src/preview-entry.js`. It replaces the box-only wrapper and is fail-closed: payment routes return 404, it sends a strict CSP header, and it returns 503 unless the config is preview and the assets are guarded | IMPLEMENTED, TESTED |
| 4 | Automated tests `preview/test/preview-guard.test.mjs`: 15 tests, including 6 that reintroduce production payment resources and require the build to fail | IMPLEMENTED, TESTED (15/15 pass) |
| 5 | `preview/README.md` (how to build and what the guard guarantees) | IMPLEMENTED |
| 6 | Local browser demonstration in headless Chrome, desktop and mobile: 0 PayPal requests on page load, and a forced SDK/hosted-form attempt was blocked by CSP | TESTED (local only) |

### Not built / not done

- **Not deployed to the preview.** The live preview still runs the box-only wrapper and still loads the production PayPal SDK (Phase A risk R1 stays open until an approved preview deployment of this build).
- Not committed or pushed (approval: NO).
- No change to production payment code, pricing, plans, PayPal configuration or the production Worker.
- No wrangler `[env.preview]` config or deploy script was added. Deployment tooling (`upload.mjs`, which uses credentials) is still box-only; see risks.
- Box-only build files were not changed or deleted.
- The preview build does not alter payment *wording* (prices, "Cancel in PayPal", pricing page copy). That is pricing scope and out of scope here. Only the active integration was removed.

## 2. A1 — How the current preview loads PayPal (trace)

Sources at `7027982` (identical to the deployed `b125955` for all code; `7027982` only adds a docs file):

1. **SDK loader, client ID, plan ID**: `site/app.js` lines 309–335. The constants `PP_CLIENT` (the live production PayPal client ID) and `PP_PLAN` (the live Monthly plan ID) are hard-coded at line 310 (values not reproduced here).
   - `loadSmartSub()` (l.315–322) injects `<script src="https://www.paypal.com/sdk/js?client-id=…&vault=true&intent=subscription">`, then `paypal.Buttons({createSubscription})` calls **`actions.subscription.create({plan_id: PP_PLAN, custom_id: acct.id})` in the browser** and `onApprove` → `claimSub()` → `POST /account/paypal-sub`.
   - `loadSmartLife()` (l.324–335) injects a second SDK copy (`intent=capture`, namespace `paypalLife`). `createOrder` → `POST /account/paypal-order`, `onApprove` → `POST /account/paypal-capture`.
   - Both run unconditionally on every `app.html` load (l.322 and l.335).
2. **Hosted checkout (legacy fallback)**: `pay()` (l.303–306) builds a POST form to `https://www.paypal.com/cgi-bin/webscr` (`_xclick-subscriptions` $9 / `_xclick` $49) with `notify_url=API+'/ipn'` and `return=SITE+'/app.html?paid=1'`, where `SITE` is the legacy production site `signedchange-app.surge.sh` (l.4). It is wired to `#paySub` / `#payLife` (l.307), which are shown when the SDK fails.
3. **Markup**: `site/app.html` l.283–296 (`#buy`, `#ppSub`, `#ppLife`, `#paySub`, `#payLife`).
4. **Page CSP** (`site/app.html` l.6 meta) explicitly allows PayPal in script-src, img-src, connect-src, form-action and frame-src. Every other page's meta CSP allows `form-action https://www.paypal.com`.
5. **Resume path**: l.381 calls `claimSub()` on load if a saved subscription ID exists.
6. **How the preview neutralised it until now (box-only, not in Git)**:
   - `/workspace/sc-v2-cfpreview-b125955/build-public.mjs` only rewrites API constants to `location.origin` (its regex misses `trust.js`'s spaced form and leaves it relative) and swaps the production API host for `'self'`. **It does not touch PayPal.**
   - `worker/src/preview-entry.js` (box-only) returns 404 for `/ipn`, `/paypal-webhook` and `/account/paypal-*`, and adds the header `content-security-policy: form-action 'self'; frame-src 'none'`. That header blocks PayPal's button iframes and the hosted form. **It does not block the SDK script**, which is why Phase A saw the live SDK load twice and PayPal logger POSTs.
   - Built by `/workspace/sc-build-tools/build-preview.sh`, which depends on `/workspace/sc-v2-cfpreview-5b87e51` (template) and `/workspace/sc-build-tools/node_modules`. **That node_modules folder no longer exists on the box**, so the box-only build cannot currently be re-run as written. This shows how fragile the out-of-repo isolation is.
7. **Server side**: `worker/src/paypal-rest.js` l.5 falls back to the live `https://api-m.paypal.com` when `PAYPAL_API` is unset. `index.js` l.195–196 and 237–238 route the payment endpoints. The preview currently sets `PAYPAL_API` / `PAYPAL_VERIFY_URL` to dead stubs (Phase A).

## 3. A2 — Proposed repository-owned preview guard (implemented locally)

Two independent layers, both in the repo and both fail-closed:

**Layer 1: build time (`preview/build-preview.mjs` + `preview/guard-rules.mjs`)**

- Reads `site/` and writes only to `dist/preview/` (gitignored). It never writes to `site/`.
- Replaces the entire `app.js` payment block, found by exact start/end anchors, with a stub that hides and disables both buttons and keeps `rmsg`, `SK` and a no-op `claimSub()` so the rest of the app still runs. It sets `SITE=location.origin`.
- In `app.html`, it replaces the two PayPal containers with "Checkout is disabled in this preview. No payment can be made here." and marks `#paySub` / `#payLife` as `disabled`.
- Removes every PayPal source from every page's CSP meta. It replaces the production API origin with `'self'` (HTML) or removes it (JS), and makes all 4 API constants `location.origin`.
- It also disables analytics, adds `noindex`, blocks robots and empties `sitemap.xml`. The scanner caught that sitemap.xml lists 28 `surge.sh` production URLs.
- **Anchored rewrites:** if `site/` changes so an anchor doesn't match exactly (count mismatch), the build throws `preview guard: … refusing to build an unsafe preview.`
- **Output scan:** after building, every text asset is scanned for 10 generic rules: PayPal hosts, SDK URL, `.Buttons(`, `subscription.create(`, `createOrder:`, `webscr`/`_xclick`, `/account/paypal-*` calls, the plan-ID shape, the production API origin and surge.sh. It also checks for the live client ID and plan ID, which are read from `site/app.js` at run time so they are never copied into the repo. Any hit deletes the output and fails the build.
- Writes the marker `preview-build.json` `{guard: "sc-preview-guard/1", sourceCommit, paymentsDisabled: true}`.
- Bundles `worker/src/preview-entry.js` to `dist/preview/worker.js` and checks the bundle contains the guard elements.

**Layer 2: runtime (`worker/src/preview-entry.js`, preview Worker only)**

- `/ipn`, `/paypal-webhook`, `/account/paypal-order|capture|sub` (and sub-paths) and **any path containing "paypal"** return 404 before reaching `index.js`.
- Every response carries the header CSP `default-src 'self'; script-src 'self'; … connect-src 'self'; frame-src 'none'; form-action 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`. Browsers enforce both the header and meta CSPs, so the PayPal SDK, frames and hosted form are blocked **even if unguarded assets were somehow served**.
- **Returns 503 (refuses to serve)** if `ENVIRONMENT !== 'preview'`, if `PAYPAL_API` or `PAYPAL_VERIFY_URL` is unset or points at paypal.com (the unset case matters because of the live default in `paypal-rest.js`), if `ASSETS` is missing, or if the assets lack the build marker (for example, raw `site/` deployed directly).
- Same-origin site + API serving as before. Production keeps `main = src/index.js` and never imports this file.

**A6 — How a normal build cannot silently lose isolation:** the production site build is just "serve `site/` as-is", and it is unchanged. The only preview build path in the repo now is `preview/build-preview.mjs`, which cannot emit output containing production payment references (anchors + scan). If someone deploys raw `site/` or a non-guarded build to the preview Worker with this entry, it returns 503 instead of serving. If someone sets production PayPal endpoints on the preview, it returns 503. If the anchors break after a site edit, the build fails loudly. The remaining gap is that deploying the preview Worker with `main = src/index.js` would bypass the entry. That serves no static assets at all, but it would expose the payment API routes. A committed wrangler preview config should pin this (proposed, not done; see risks).

## 4. Files changed (all new, untracked; no tracked file modified)

| File | Lines | Why |
|---|---|---|
| `preview/build-preview.mjs` | 105 | Repo-owned preview build with anchored PayPal removal, same-origin API, output scan, marker, worker bundle (A2, A3, A6) |
| `preview/guard-rules.mjs` | 56 | Forbidden-pattern rules and scanner shared by build and tests. Live IDs are read from source, never stored (A5) |
| `worker/src/preview-entry.js` | 74 | Repo-owned preview Worker entry: payment routes 404, strict CSP header, fail-closed config/marker checks (A3, A6). Replaces the box-only wrapper |
| `preview/test/preview-guard.test.mjs` | 137 | 15 automated tests, including failure modes (A5, A6) |
| `preview/README.md` | 52 | Build/guard documentation |

Full diff: `/workspace/signedchange-reports/paypal-guard/paypal-guard.diff` (454 lines, 5 new files). I checked that the diff does not contain the live client ID or plan ID.

Note: in a Worker module, only handler or class exports are allowed. An early draft exported constants and the runtime refused to start. The tests caught this, and the entry now exports only `default` and `GiftLock`.

## 5. Tests — exact commands and results

Run on the box, 1 December 2026, about 03:00–03:08 WAT, Node v24.22.1. Logs are in `/workspace/signedchange-reports/paypal-guard/logs/`.

**New guard tests** — `node --test preview/test/preview-guard.test.mjs`: **15 tests, 15 pass, 0 fail, 0 skipped, 0 cancelled.**

| Test | Result |
|---|---|
| preview build succeeds on the real site | pass |
| production identifiers are discoverable in production source (scan is meaningful) | pass |
| built preview assets contain no PayPal SDK, client ID, plan ID, checkout handler or production API origin | pass |
| every preview CSP meta drops PayPal sources; API constants same-origin | pass |
| app.js / app.html carry disabled-checkout stub (and app.js parses) | pass |
| build marker written | pass |
| production `site/` not modified by the build (tree hash before = after) | pass |
| FAILS if PayPal SDK tag added to any page | pass |
| FAILS if production client ID reintroduced in another file | pass |
| FAILS if production plan ID reintroduced in another file | pass |
| FAILS if a checkout handler is added outside the guarded block | pass |
| FAILS if app.js payment-block anchors change | pass |
| FAILS if buy-section markup changes | pass |
| scanner flags a raw unguarded copy of `site/` | pass |
| preview Worker (Miniflare): 7 payment paths → 404; CSP header strict with no PayPal; 503 for ENVIRONMENT=production, ENVIRONMENT unset, live PAYPAL_API, PAYPAL_API unset, live PAYPAL_VERIFY_URL, raw `site/` assets without marker | pass |

**Failure-mode demonstration in a scratch copy** (`/tmp/scratch`, log `logs/failure-mode-demo.log`):

1. Added `<script src="https://www.paypal.com/sdk/js?client-id=REINTRODUCED">` to scratch `site/pricing.html` → `node preview/build-preview.mjs --no-worker` **exit 1**: "forbidden production payment/API references in output: pricing.html [paypal-host], pricing.html [paypal-sdk-query]". No output marker was written.
2. Removed the guard's `app.js` rewrite in the scratch build script (simulating a guard regression) → test suite **8 pass / 7 fail**. The scanner also made the build itself refuse.
3. Restored the scratch file → **15/15 pass**. The real working tree was never mutated.

**Regression suites** (unchanged production code; worker bundle `cd worker && ./node_modules/.bin/esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js`):

| Command | Result | vs Phase A |
|---|---|---|
| `node test/access.mjs` | 14/14 | same |
| `node test/accounts.mjs` | 26/26 | same |
| `node test/oauth.mjs` | 48/48 | same |
| `node test/phase4.mjs` | 14/14 | same |
| `node test/phase5.mjs` | 12/12 | same |
| `node test/lifecycle.mjs` | 23/23 | same |
| `node test/lifecycle-draft.mjs` | 31/31 | same |
| `node test/reliability.mjs` | 33/33 | same |
| `node test/sign-race.mjs` | 20/20 | same |
| `node test/three-fixes.mjs` | 16/16 | same |
| `node test/confirming.mjs` | 6/6 | same |
| `node test/m5-audit.mjs` | 13/13 | same |
| `node test/trust.mjs` | 55/55 | same |
| **Worker total** | **311/311** (13 suites) | per-suite counts identical to the Phase A table. The Phase A chat summary quoted "331/331", but that table's 13 rows sum to 311 |
| `node site/test/i18n-coverage.mjs` | PASS (en 435, fr 435, 0 missing) | same |
| `node site/test/fr-coverage.mjs` | PASS | same |
| `node site/test/fr-render.mjs` | PASS | same |
| `node site/test/trust-browser.mjs` | 12/12 | same |
| `node site/test/rc-hardening.mjs` | 17/17 | same |
| `node site/test/v2-acceptance.mjs` | 31/31 | same |
| `node site/test/m4-browser.mjs` | **152/154, 2 FAIL** | Phase A: 153/154 |

The two m4-browser failures are not caused by this change, because `site/` and `worker/src/index.js` are byte-identical to HEAD:

- "copying a signed document opens a new form…" is the **same failure Phase A recorded** (gap: duplicate-document regression).
- "no non-payment external host is contacted" failed because the box's Chrome loads a browser-extension script (`chrome-extension://…/inline/injected.js`). This is an environmental artefact of the box Chrome, also seen in the demo. It is not a site request.

(The billing, smartsub, gift, life, live, v2, v3, email and run worker suites were not run, as in Phase A. Payment suites are out of scope, and some need live or extra fixtures.)

## 6. Production-unchanged evidence (A4)

- `git diff --quiet HEAD` → exit 0. **No tracked file was modified.** `git status` lists only the 5 new files.
- `diff -r` of `site/` against `git archive HEAD` shows no differences. Tree hash `a1fb8c32…6656` is the same for both.
- The production Worker bundle (`esbuild src/index.js`) built from pristine HEAD and from the working tree is **byte-identical**: SHA-256 `cfdb9d53c0aaa81fb7e0338880da6486fe0868d9f759af950db585a812607706` for both. It contains no preview-guard code.
- The guard test "production site/ is not modified by the preview build" passes, so the build is read-only on `site/`.
- Production payment code (`site/app.js` payment block, `paypal-rest.js`, `index.js` payment routes, `wrangler.toml.example`) is untouched.

## 7. Local demonstration (headless Chrome, guarded build via the repo preview entry in Miniflare)

Script: `demo/browser-demo.mjs`. Result: `demo/browser-demo.json`. PayPal hosts were also DNS-blocked in Chrome as a safety net.

- `app.html#buy` on **desktop 1280×900 and mobile 390×844**: 21 requests per load, **0 to PayPal, 0 off-origin**. `window.paypal` and `window.paypalLife` are undefined, there are 0 PayPal scripts and 0 iframes, both buy buttons are hidden and disabled, and both "Checkout is disabled in this preview" notices are shown.
- **Deliberate attack attempt** (force-click both buttons, submit a form to PayPal `webscr`, inject the SDK script): Chrome blocked the form (`form-action 'self'`) and the script (`blockedReason: csp`, by both header and meta CSP). 0 PayPal responses were received, and the page stayed on `app.html`.
- Payment routes on the preview entry: `/account/paypal-sub`, `/account/paypal-order`, `/account/paypal-capture`, `/ipn`, `/paypal-webhook` → all 404.
- The only off-origin item on mobile was the box Chrome extension's injected script (environmental, not a site request).

Screenshots (local build, not the live preview):

![desktop](demo/buy-desktop.png)

![mobile](demo/buy-mobile.png)

Build output: `dist/preview/public` (87 files, tree hash `8f294739…c4a7`), `dist/preview/worker.js` SHA-256 `f768ba95…c60b`.

## 8. A7 — Other production-facing references found (not changed; inventory only)

| Reference | Where | Preview build handling | Risk |
|---|---|---|---|
| Production API Worker `signedchange-unlock…workers.dev` | API constants in `app.js`, `sign.js`, `verify.js`, `trust.js`; CSP meta in about 43 HTML pages; `wrangler.toml.example` name | Rewritten to same-origin / `'self'`; scan-enforced | Repo default is still production. Any build path other than this one points at production |
| Legacy site `signedchange-app.surge.sh` | `app.js` `SITE` (PayPal return URL), `sitemap.xml` (28 URLs), `robots.txt`, `privacy.html`, `CNAME`, `i18n/exact-fr.js`, **`worker/src/email.js` l.7 default site link in emails** | `SITE` → origin; sitemap emptied; robots replaced; CNAME skipped; scan-enforced | `email.js` default: preview emails could link to the old production site if `site` is not passed. Needs a check in Phase C |
| `signedchange.com` | `worker/src/accounts.js` l.81/88 default `MAIL_FROM support@signedchange.com`; `docs.js` PDF footer and verify URL default (l.219–220, 266); canonical/OG tags in HTML | Not changed (branding/canonical) | Preview PDFs and verify QR may point to production `signedchange.com` unless `opts.site` is passed. Preview emails send from the production domain via a live Resend key (Phase A R3) |
| `termschange@gmail.com` (PayPal receiver / support) | `app.js` hosted form `business`, support copy, `index.js`, `paypal-rest.js`, `email.js`, i18n | Hosted form removed in preview; support copy kept | Low |
| Live PayPal API default `https://api-m.paypal.com` | `worker/src/paypal-rest.js` l.5 when `PAYPAL_API` is unset | Preview entry now requires `PAYPAL_API` to be set to a non-PayPal stub, else 503 | Covered on the preview by the guard |
| Google Analytics ID / googletagmanager / Cloudflare Insights | `ga.js`, CSP metas | `ga.js` stubbed; CSP header `script-src 'self'` blocks them | Low |
| Google site verification `googlef788a37be151109b.html`, `CNAME` | `site/` | Skipped in preview | Low |
| `api.frankfurter.app` | `worker/src/fx.js` (server-side FX) | Unchanged | Third-party, not production SignedChange |
| `accounts.google.com`, `resend.com` | `oauth.js`, `accounts.js` | Unchanged (auth/email scope) | Real Google client and live Resend key on the preview (Phase A) |

## 9. Remaining risks and limitations

1. **R1 is still open on the live preview.** It only closes after an approved preview deployment of this build and verification of the real preview URL. Until then, the live preview loads the production SDK. The only protection is the box-only `frame-src 'none'` header.
2. **Deploy tooling is still box-only.** `upload.mjs`, `make-hashmap.mjs` and `session-code.js` (which hold Cloudflare credentials) are not in the repo, and `build-preview.sh` cannot currently run (its `node_modules` is gone). Proposed next step: a committed `worker/wrangler.preview.toml.example` with `main = "src/preview-entry.js"`, assets at `../dist/preview/public` and `ENVIRONMENT=preview`, plus a deploy step that runs the guard tests first. Needs your approval.
3. **Deploying the preview Worker with `main = src/index.js`** would bypass the entry. No assets would be served, but payment API routes would be exposed (they currently point at stubs). This is mitigated only by the PAYPAL_* stubs; risk 2's config would pin it.
4. The anchored rewrite means **any future edit to the `app.js` payment block or buy markup will break the preview build until the guard anchors are updated**. This is intentional (fail-closed), but expect it during the pricing work.
5. Preview payment *copy* ($9 / $49 Lifetime, "Cancel in PayPal") is still shown, with checkout disabled. Pricing is a separate decision.
6. m4-browser duplicate-document failure (pre-existing) and the box-Chrome extension artefact are still unresolved and not caused by this change.
7. The tests require `worker/node_modules` (`npm ci` in `worker/`). Without it the Worker test fails rather than skipping, which is intentional.

## 10. Decision needed from the owner

1. Approve committing these 5 files to `Gabii2178-patch-1`. Pushing requires a separate yes.
2. After that, approve an isolated **preview** deployment of `dist/preview` (built from that commit) to `signedchange-v2-preview`. This includes confirming the preview vars `ENVIRONMENT=preview`, `PAYPAL_API` and `PAYPAL_VERIFY_URL` stubs, which Phase A reported are already set. Then I'd verify the live preview with a browser network capture.
3. Optionally approve the committed preview wrangler config from risk 2.

