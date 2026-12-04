# SignedChange V2 — handoff for the next coding agent

Prepared 4 Dec 2026 (Africa/Lagos, WAT = UTC+1). Documentation only. Nothing here authorises a deploy or a production change.

## Branch state

- Development branch: `Gabii2178-patch-1`.
- Tip at the time of this handoff: `61c464b7175b589426524a7b3461bd52f89e5b28` (`fix(v2): build m4 contact sheets in Node and isolate the shared-IP browser`), plus the docs-only commit that adds this file.
- `main` is untouched. Do not merge to `main`.

## Phase history (oldest first)

| SHA | Message |
|---|---|
| `e5df2ab` | feat(v2): integrate A-G specialist work (local-tested, not deployed) |
| `bebdf10` | feat(v2): integrate A-G specialist work (… part 2 of 3) |
| `a2fbf6d` | feat(v2): integrate A-G specialist work (… part 3 of 3) |
| `0cd3bc4` | docs(v2): add Phase G pre-deployment report (no code changes) |
| `183a21a` | feat(v2): Phase G remediation - worker, preview guard, CI and review docs (not deployed) |
| `81d46af` | feat(v2): Phase G remediation - owner approval UI, French strings and browser tests (part 2 of 2, not deployed) |
| `61c464b` | fix(v2): build m4 contact sheets in Node and isolate the shared-IP browser |

Longer reports: `docs/V2_PHASE_G_PREDEPLOY_REPORT.md`, `docs/V2_PHASE_G_PROPOSALS.md`, `docs/V2_PHASE_G_FR_EMAIL_REVIEW.md`, `docs/V2_PREVIEW_CREDENTIALS_DEPLOY_REPORT.md`, `docs/V2_PREVIEW_DEPLOY_RUNBOOK.md`.

## CI

GitHub Actions run [47227061186](https://github.com/Gabii2178/SignedChange/actions/runs/47227061186) is green (workflow `preview-guard` on this branch). The workflow triggers on push to `Gabii2178-patch-1`. It has no `workflow_dispatch`. Do not edit the workflow unless the owner asks.

## Preview (deployed 4 Dec 2026, t329u)

- Worker: `signedchange-v2-preview` at `https://signedchange-v2-preview.signedchange.workers.dev`.
- Commit served: `61c464b`. Live version: `f210b77c-207a-4fc8-aa24-7b4d2efc8bd9`.
- Preview build hash: `contentSha256` `6dc9afa7aea08b0d0c829975f2c5d78e809c812be7338bebc5768840f4a9b992`, `paymentsDisabled: true`, 0 forbidden references. `/preview-build.json` on the live preview reports the same.
- Four secrets, **names only**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `TOKEN_SECRET` (all `secret_text`; no plain-text `GOOGLE_CLIENT_ID`).
- Email sending is disabled (`MAIL_SEND_ENABLED` is unset; the adapter will not send without `"true"`).
- PayPal is dead-ended (`PAYPAL_API` and `PAYPAL_VERIFY_URL` are `http://127.0.0.1:9/`, `SUB_PLAN_ID` is `PREVIEW-NOT-A-PLAN`, `RECEIVER_EMAIL` is `preview@invalid.example`). Payment routes 404.
- Isolated storage: preview KV `PAYMENTS` `a96987e4…`; preview Durable Object `GIFT_LOCK` `b326cdc9…`. These are not the production IDs.
- Rollback: `npx wrangler rollback e2bfb344-6e9e-4f17-949a-a7fc474b3f28 --name signedchange-v2-preview`. **This restores the old unguarded build** (PayPal SDK still present). Needs owner approval.

## Production

Worker `signedchange-unlock` was not changed (latest deployment still `7ac8b6a9…`, 4 Nov 2026). Production KV `5c355c98…` and DO `4b85e9b1…` were not touched. DNS, routes, Surge and `signedchange.com` were not touched.

## Open items

- The old Resend key and the old Google client secret have not been revoked. The owner / a signed-in browser does that.
- The PDF 503 was **not reproduced** on the new preview (7/7 `/doc/pdf` requests returned 200; `wrangler tail` had 0 exceptions and 0 log lines). The earlier 503s stay unexplained / OPEN.
- Proposals awaiting owner review (not implemented): privacy wording, photo retention, bearer-key expiry/revocation, French transactional email wording. See `docs/V2_PHASE_G_PROPOSALS.md` and `docs/V2_PHASE_G_FR_EMAIL_REVIEW.md`.
- Invitation and reminder emails still print expiry dates as ISO timestamps in English and French.
- Remaining `surge.sh` leftovers are deferred (`site/CNAME`, the `SITE` constant in `site/app.js` used as the PayPal return URL, hosting wording in `site/privacy.html`, `worker/src/email.js:7`). Do not change payment paths without approval.
- Before any production deploy of this branch, the owner must decide: set `MAIL_SEND_ENABLED="true"` and `RESEND_API_KEY` on production (otherwise verify, reset, invitation and notice mail silently stop); confirm no reliance on the removed Brevo fallback; accept the new KV key `sc:fp-epoch:v1` and the new invite caps (5 per agreement, 20 per account per day) and PDF/history per-IP limits; fix the privacy text first.
- The owner should delete the temporary Cloudflare API token used for the 4 Dec preview deploy.

## Standing rules

- No merge to `main`. No production deploy, no production Worker / KV / DO / DNS / secret / payment changes, unless the owner authorises that specific action.
- No preview deploy without a separate owner authorisation.
- No secrets, credentials, `.env`, or `.dev.vars` in commits, logs, prompts or reports. Name secrets; never print values.
- No real Google login and no real email unless the owner authorises it.
- No D1, Cloudflare Access or R2 creation without approval.
- No payment, PayPal or Gemini changes.
- No privacy, retention or bearer-key policy implementation without separate owner approval.
- Never mark a requirement ACCEPTED without owner review. Use only: NOT STARTED, IN PROGRESS, IMPLEMENTED, INTEGRATED, TESTED, DEPLOYED, ACCEPTED, BLOCKED, DEFERRED.
- Do not invent results, SHAs or IDs. Do not force-push, and do not amend a pushed commit.

## How to run tests, predeploy, and a preview deploy

Install once from a clean checkout: `cd worker && npm ci`.

- Full suite (expect 46/46 suites, 1410 checks on 61c464b): `node scripts/test-all.mjs`. Run under Node 22 and Node 24. Browser suites need Google Chrome and `playwright-core` 1.65.1 (`npm install --no-save --no-package-lock --prefix "$TMP/pw" playwright-core@1.65.1`, then `PLAYWRIGHT_CORE=$TMP/pw/node_modules/playwright-core`), and a writable `SC_ARTIFACT_DIR`.
- Faster non-browser group: `npm run test:fast`.
- Preview checks (no deploy): `node preview/check-preview-env.mjs`, `node --test preview/test/*.test.mjs`, `node preview/build-preview.mjs`, then `node preview/check-preview-env.mjs --predeploy`. The last step requires a clean tree whose HEAD is on `origin/Gabii2178-patch-1`. Expected build: 87 files, 0 forbidden references, `contentSha256` `6dc9afa7aea08b0d0c829975f2c5d78e809c812be7338bebc5768840f4a9b992`, `paymentsDisabled: true`.
- Dry run only: `cd worker && npx wrangler deploy --config ../preview/wrangler.preview.jsonc --dry-run --outdir /tmp/sc-preview-dryrun` (wrangler 4.169.1 is pinned in `worker/package.json`).
- Real preview deploy: follow `docs/V2_PREVIEW_DEPLOY_RUNBOOK.md`. Needs explicit owner approval. Use `--name signedchange-v2-preview` / the preview config only. Never point wrangler at `signedchange-unlock`.
