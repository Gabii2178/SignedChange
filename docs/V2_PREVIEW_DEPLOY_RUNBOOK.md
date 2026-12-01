# SignedChange V2 — preview build and deploy runbook (proposal, SC Scout, 1 Dec 2026)

Status: **IMPLEMENTED in a working tree only** (not committed, not pushed, never run against Cloudflare).
Target: Worker `signedchange-v2-preview` on `https://signedchange-v2-preview.signedchange.workers.dev`.
Never: production Worker, production KV/DO, signedchange.com DNS/routes, production secrets.

The previous preview pipeline was box-only: `/workspace/sc-build-tools/*.sh` plus per-commit `/workspace/sc-v2-cfpreview-<sha>/` folders (box-only `build-public.mjs`, `preview-entry.js`, and a hand-edited `secret/deploy-put.js` sent through the Cloudflare API).
This runbook replaces that flow with repository files only.

## Files (all in Git)

| File | Role |
|---|---|
| `preview/build-preview.mjs`, `preview/guard-rules.mjs` | Guarded build of `site/` + bundle of `worker/src/preview-entry.js` into `dist/preview/` (gitignored) |
| `worker/src/preview-entry.js` | Fail-closed preview wrapper around `worker/src/index.js` |
| `preview/wrangler.preview.jsonc` | The only preview deploy config. Preview name, preview KV, no routes, dead PayPal stubs |
| `preview/check-preview-env.mjs` | Static + `--predeploy` checker (config, repo ownership, clean pushed commit, build marker = HEAD) |
| `preview/verify-live-preview.mjs` | Post-deploy read-only HTTP check of the live preview |
| `.github/workflows/preview-guard.yml` | CI: checker + `node --test preview/test/*.test.mjs` + guarded build. No deploy, no secrets |

## Three kinds of evidence — keep them separate

1. **Local build evidence**: `dist/preview/public/preview-build.json` (`sourceCommit`), checker and test output. Proves what *would* be deployed. Never proof of deployment.
2. **Deployed version evidence**: the Cloudflare deployment record (deployment id, version id, `workers/message` annotation, created_on), read with GET only. Proves what Cloudflare is serving. Never proof that it works.
3. **Live browser / HTTP evidence**: `verify-live-preview.mjs` output and real browser journeys with screenshots against the preview URL, each timestamped. Only this proves visible behaviour.

## Procedure

0. **One-time owner decisions (before the first config-driven deploy).**
   - `GOOGLE_CLIENT_ID` is today a dashboard plain-text var on the preview. A config deploy replaces dashboard vars with the `vars` block, so it would be dropped and Google sign-in would show “configuration-pending”. Recommended: store it as a secret once (`npx --yes wrangler@4.169.1 secret put GOOGLE_CLIENT_ID --config preview/wrangler.preview.jsonc`), since secrets survive deploys. This is a Cloudflare write and needs owner approval.
   - Secrets expected on the preview (names only, never values in Git): `TOKEN_SECRET`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY` (and `GOOGLE_CLIENT_ID` after the step above). Never set `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`, fixtures or `MAIL_TRANSPORT` on the preview.
   - Wrangler is now pinned as a dev dependency (`worker/package.json`: `"wrangler": "4.169.1"`, integration pass t318u). From `worker/`, `npx wrangler …` uses that exact version; from the repo root `npx --yes wrangler@4.169.1 …` is equivalent. Verified locally: `cd worker && npx wrangler deploy --config ../preview/wrangler.preview.jsonc --dry-run --outdir /tmp/sc-preview-dryrun` lists only preview bindings (PAYMENTS → `a96987e4…`, ENVIRONMENT=preview, loopback PayPal).
   - `GOOGLE_CLIENT_ID` conversion detail: a secret cannot share a name with an existing plain-text var. Either edit the var in the dashboard and change its type to **Secret** (owner types the value), or delete the plain var first and then run `cd worker && npx wrangler secret put GOOGLE_CLIENT_ID --name signedchange-v2-preview` and type the value at the hidden prompt. Never pass the value as a command argument, env var in shell history, or chat.
1. **Check out the exact commit**: fresh clone, `git checkout Gabii2178-patch-1`, `git pull --ff-only`. Record `git rev-parse HEAD`.
2. **Install**: `cd worker && npm ci && cd ..`
3. **Test**: `node preview/check-preview-env.mjs` and `node --test preview/test/*.test.mjs` — all must pass.
4. **Build**: `node preview/build-preview.mjs`
5. **Predeploy gate**: `node preview/check-preview-env.mjs --predeploy` — fails on wrong branch, uncommitted tracked changes, HEAD not on `origin/Gabii2178-patch-1`, missing/stale build marker, forbidden references in the output or a bundle without the guard.
6. **Dry run**: `npx --yes wrangler@4.169.1 deploy --config preview/wrangler.preview.jsonc --dry-run --outdir /tmp/sc-preview-dryrun` and review the printed bindings (name must be `signedchange-v2-preview`).
7. **Owner approval** (standard §6): present branch, commit SHA, target Worker, the dry-run binding list and the test counts. Do not continue without explicit approval.
8. **Deploy**: `npx --yes wrangler@4.169.1 deploy --config preview/wrangler.preview.jsonc --message "preview <sha7> <ticket>"`.
   Authentication is the operator's own Wrangler login or a scoped API token in the environment; never commit it.
9. **Deployed-version evidence (read-only)**: read `GET /accounts/{account}/workers/scripts/signedchange-v2-preview/deployments` and record deployment id, version id, message and time (convert to WAT). Confirm the newest deployment's message contains the SHA from step 1.
10. **Live evidence**: `node preview/verify-live-preview.mjs --expect <full sha> --out <evidence>/live-<sha7>.json`, then the browser journeys with screenshots. Report failures as failures.
11. **Rollback** (approval needed): `npx --yes wrangler@4.169.1 rollback <previous-version-id> --config preview/wrangler.preview.jsonc`.

## What this runbook does not cover

Production (`signedchange-unlock`, signedchange.com) — separate owner approval and a separate config; `worker/wrangler.toml.example` stays the production template and must not be repurposed.
