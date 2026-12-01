# SignedChange V2 Phase D: route and navigation inventory

Prepared by SC Designer on 1 Dec 2026 (Africa/Lagos, UTC+1) from the working tree at base commit `79e8a04` on `Gabii2178-patch-1`, plus the uncommitted Phase D changes. Static site under `site/`. API calls go to the Worker (`worker/src/index.js`).

## 1. Customer routes

| Route | Purpose | Header | Footer | Notes |
|---|---|---|---|---|
| `index.html` | Home | Standard menu | Full footer | Hero CTA goes to `app.html` |
| `product.html`, `how.html`, `features.html` | Product pages | Standard | Full | |
| `services.html` | Solutions | Standard | Full | |
| `resources.html`, `blog/*.html` (11), `tools/*.html` (7), `lp/*.html` (3), `stats.html`, `locations.html` | Content and tools | Standard (root-relative `/…` links) | Full footer, root-relative | |
| `pricing.html` | Pricing | Standard (`aria-current` on Pricing) | Full | Still shows Free $0 / Pro Monthly $9 / Pro Lifetime $49 and Buy buttons. Pricing copy is a proposal only (see report, P-3) |
| `about.html`, `faq.html`, `contact.html`, `privacy.html`, `terms.html` | Company and legal | Standard | Full | |
| `app.html` (`#docs`, default) | Documents dashboard | Standard (**Phase D: was Product/Pricing/Documents/Create**) + app sidebar (Documents, Verify, Account) | Short footer | Sidebar on ≥1024px, bar on smaller widths |
| `app.html#create` | Create-a-change wizard (5 steps) | Same | Same | **Phase D: the header "Create a change record" link now opens this on every page** (was `app.html`, the documents list) |
| `app.html#account` | Account: email/password, Google, sessions, key claim, Go Pro card (`#buy`), account key, settings, display currency | Same | Same | **Phase D: Apple, Microsoft and the optional identity check are hidden** |
| `app.html#buy` | Scrolls to the Go Pro card (used by the free-limit path in `app.js`) | Same | Same | Payment markup, not changed |
| `app.html#verify=<token>`, `#reset=<token>` | Email confirmation and password reset links (consumed by `app.js`, then rewritten to `#account`) | Same | Same | Auth: owned by SC Gatekeeper, not changed |
| `verify.html?id=<id>` | Public verify page | Standard (**Phase D: was Product + Create only**) | **Phase D: short footer added** | |
| `sign.html#d=…&t=…&v=…` | Signer page for an invited person (no account) | Brand and preferences only, by design | None | Deliberately minimal for signers; not changed |
| `googlef788a37be151109b.html` | Search Console ownership file | none | none | Not a customer page |

There are no dead internal links. The Phase D regression suite checks all 38 pages with a menu plus every internal `href` on every page.

## 2. Standard primary menu (all 38 pages with a menu, after Phase D)

`Product` → `product.html` · `Solutions` → `services.html` · `Resources` → `resources.html` · `Pricing` → `pricing.html` · `About` → `about.html` · `Account` → `app.html#account` · **`Create a change record`** (amber) → `app.html#create`

- 1200px and wider: inline menu on one 64px row.
- Below 1200px (phones and tablets): the **Menu** button opens the same 7 destinations as a drop-down. Escape closes it. Before Phase D, tablets (768–1199px) wrapped the header onto 2–3 rows (112–156px tall).
- Language (EN/FR) and theme (Light/Dark/System) controls are on the right at every width.

## 3. App sidebar (`app.html`)

`Documents` (`#docs`) · `Verify` (`verify.html`) · `Account` (`#account`). `wizard.js` sets `aria-current`.

## 4. Customer-visible controls for unavailable features

| Control | Location | Backend state | Phase D action |
|---|---|---|---|
| Apple sign-in | `app.html#account` `#oauthApple` | `configuration-pending` (no APPLE_* keys) | Hidden with CSS. Markup, `app.js` and `worker/src/oauth.js` kept |
| Microsoft sign-in | `#oauthMicrosoft` | `configuration-pending` | Hidden with CSS, backend kept |
| Optional identity check | `#idv` and its heading | No provider (`identity.js` needs IDENTITY_MOCK, test only) | Hidden with CSS. `trust.js` and the Worker kept |
| "Email the link" | `#emailLink`, after a link is created | `mail.js deliverInvitation` only supports `MAIL_TRANSPORT=fake`, so it answers "not set up" | Hidden with CSS. Copy, WhatsApp, mailto and native Share stay |
| Google sign-in | `#oauthGoogle` | Ready on the preview (GOOGLE_CLIENT_ID set), pending locally | Kept. The label shows "configuration pending" when not ready |
| Buy / Subscribe, Restore Pro, Gift code | `#buy`, `pricing.html` | Payments disabled on the preview (guard) | **Not changed** (payment markup). See proposals P-1 and P-2 |
| Admin/ops console | `worker/ops-ui` | Not routed (`/ops/` 404) | No customer link exists. Nothing to hide |
