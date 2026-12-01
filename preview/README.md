# SignedChange preview build and guard (sc-preview-guard/1)

Repo-owned isolation for the V2 preview Worker `signedchange-v2-preview`. It replaces the box-only
`build-public.mjs` and `preview-entry.js` that previously lived outside Git.

Production is not affected: `site/` is still served as-is in production and the production Worker
`signedchange-unlock` keeps `main = src/index.js`. Nothing here is imported by production code.

## Build

```
cd worker && npm ci && cd ..
node preview/build-preview.mjs          # -> dist/preview/public + dist/preview/worker.js (gitignored)
```

The build copies `site/` and, for the preview only:

- points every API constant (`app.js`, `sign.js`, `verify.js`, `trust.js`) at `location.origin`;
- replaces the whole PayPal block in `app.js` (SDK loader, client ID, plan ID, Smart Buttons,
  hosted `webscr` form, `/account/paypal-*` calls) with a disabled stub;
- replaces the two PayPal button containers in `app.html` with a "Checkout is disabled in this
  preview" notice and marks both fallback buttons `disabled`;
- removes every PayPal source from each page's CSP meta tag, and the production API origin;
- disables analytics, sets `noindex`, empties `sitemap.xml`, and blocks robots;
- scans the output and **fails the build** on any PayPal host, SDK URL, Buttons/createOrder/
  subscription.create handler, hosted checkout, payment API route, plan-ID shape, the live client
  or plan ID (read from `site/app.js` at build time, never copied), the production API origin or
  the legacy surge.sh return site;
- writes `preview-build.json` (the marker the Worker requires).

Every rewrite is anchored. If `site/` changes so an anchor no longer matches, the build stops
instead of shipping production payment wiring to the preview.

## Worker entry

`worker/src/preview-entry.js` wraps `index.js` for the preview only. It is fail-closed:

- `/ipn`, `/paypal-webhook`, `/account/paypal-order|capture|sub` and any path containing
  "paypal" return 404 without reaching `index.js`;
- every response carries `script-src 'self'; connect-src 'self'; frame-src 'none';
  form-action 'self'` (plus the rest of a strict CSP);
- it answers 503 unless `ENVIRONMENT=preview`, `PAYPAL_API` and `PAYPAL_VERIFY_URL` are set to
  non-PayPal stubs, and the assets contain the build marker. Raw `site/` assets are refused.

## Tests

```
node --test preview/test/preview-guard.test.mjs
```

Includes failure-mode tests that re-introduce the SDK, the client ID, the plan ID, a checkout
handler, and changed anchors into a scratch copy of `site/` and require the build to fail.
