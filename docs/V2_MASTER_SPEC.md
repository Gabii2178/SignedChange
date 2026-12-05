# SignedChange V2 — Revised Master Specification (owner message t334u)

> Saved verbatim from the owner's message t334u (41,875 characters), approved for the repo in t337u on 6 Dec 2026. Note: some tables lost their column separators when the text was pasted (for example "DecisionApproved direction…" in 1.1 and "PlanPriceBilling…" in 7.1). The wording below is unchanged.

---

SIGNEDCHANGE V2 — REVISED MASTER SPECIFICATION, IMPLEMENTATION MANDATE & ACCEPTANCE CRITERIA

Document status: Owner-approved V2 direction and implementation specification
Product: SignedChange
Slogan: When agreements change, make it official.
Repository: Gabii2178/SignedChange
Development branch: Gabii2178-patch-1
Preview Worker: signedchange-v2-preview
Production Worker: signedchange-unlock
Production website: https://signedchange.com

PART I — OWNER DECISIONS AND GOVERNING RULES

1.1 Decisions confirmed by the owner

The following decisions are final and govern all V2 implementation work.

DecisionApproved directionV2 scopeComplete product, including customer experience and Operations ConsolePricingImplement the new billing modelMonthly Pro$5 USD per monthYearly Pro$49 USD per yearFree plan3 document creations under existing server-enforced free limitsNew Lifetime salesDiscontinuedExisting Lifetime customersPreserve their existing Lifetime entitlementsBrandPreserve existing SignedChange logo and blue/orange identityVisual directionPremium, professional, modern, simple and trustworthyAuthenticationEmail/password and GoogleApple and Microsoft authenticationDeferredOperations ConsoleIncluded; initially restricted accessDevelopment environmentExisting development branch and isolated previewProductionProtected; no deployment or modification without separate approvalExisting dataPreserve all records, account identities, document ownership and histories

These decisions supersede conflicting older proposals and outdated implementation notes.

1.2 Non-negotiable project boundaries

All agents must obey these rules.

1. Work only on Gabii2178-patch-1.
2. Do not merge into main.
3. Do not deploy to production.
4. Do not modify the production Worker signedchange-unlock.
5. Do not modify production KV, Durable Objects, databases, DNS, routes, secrets, domains or other production infrastructure.
6. Do not delete, reset, overwrite, truncate or reconstruct existing customer data.
7. Do not break existing account IDs, document ownership, signing links, fingerprints, audit history or entitlements.
8. Do not expose secrets, tokens, passwords, API keys, .env files or .dev.vars values in commits, reports, logs or agent prompts.
9. Do not invent test results, browser evidence, deployment IDs or completion claims.
10. Do not send real customer emails or invitations without separate approval for the specific test or action.
11. Use isolated preview and payment sandbox resources for testing.
12. Do not use live PayPal checkout, create live charges, or alter production PayPal plans during preview implementation.
13. Do not modify Gemini functionality or configuration.
14. Do not introduce Apple or Microsoft login buttons while those integrations are deferred.
15. Do not present an unfinished feature as functional.
16. Do not silently change product policy, privacy, data retention or account migration rules.

The owner's approval of the new billing implementation authorizes the implementation and isolated preview testing of the new billing model. It does not authorize live production billing changes.

1.3 Completion language

Every requirement must use one of these statuses:

- NOT STARTED
- IN PROGRESS
- IMPLEMENTED
- INTEGRATED
- TESTED
- DEPLOYED
- ACCEPTED
- BLOCKED
- DEFERRED

Only the owner can mark a requirement ACCEPTED.

A button existing is not proof that its feature works. A unit test passing is not proof that the complete user journey works. A successful preview deployment is not proof that the product is accepted.

PART II — PRODUCT VISION

2.1 Product definition

SignedChange is a professional agreement-change management platform.

It allows two parties to document changes to an existing agreement, review the proposed changes, approve or decline them, and preserve a trustworthy record of what was agreed.

The product must serve:

- Contractors and freelancers.
- Employers and clients.
- Small businesses.
- Independent professionals.
- People managing ongoing work agreements.
- Organisations that need a clear record of agreed changes.

The experience must be understandable to a person who is not technically experienced.

2.2 Product promise

"When agreements change, make it official."

SignedChange should make agreement changes easier to prepare, understand, approve, sign, share, verify and retrieve.

It must not claim to replace legal advice, guarantee enforceability in every jurisdiction, or provide qualified electronic signatures unless those claims are independently substantiated.

2.3 Product quality target

Use the product quality standards associated with leading professional software companies as a benchmark for:

- Product thinking.
- Visual design.
- Interaction design.
- Accessibility.
- Engineering architecture.
- Reliability.
- Security.
- Responsiveness.
- Consistency.
- Testing.
- Customer support.

This is a quality benchmark, not an instruction to copy another company's interface or branding.

The product must feel deliberately designed, not assembled from unrelated screens.

PART III — BRAND AND DESIGN SPECIFICATION

3.1 Brand preservation

The current SignedChange logo and existing brand identity must remain recognisable.

Preserve:

- Existing logo artwork and its navy/blue and amber/orange identity.
- Existing blue: #0f4c81.
- Existing amber: #f6a609.
- Existing navy/paper/white design direction.
- The SignedChange name and slogan.

Existing design tokens such as --sc-navy, --sc-amber, paper surfaces and dark theme tokens may be refined consistently, but do not casually replace the established brand palette.

Do not create an unrelated new logo or rebrand the product.

3.2 Visual design principles

The interface must communicate:

- Trust.
- Clarity.
- Professionalism.
- Simplicity.
- Confidence.
- Modernity.
- Consistency.

Avoid:

- Excessive gradients.
- Heavy shadows.
- Unnecessary animation.
- Decorative legal seals.
- Clip-art.
- Stock handshake imagery.
- Excessive cards.
- Crowded layouts.
- Tiny text.
- Inconsistent spacing.
- Excessive colour.
- Fake activity or fake statistics.
- Fake customer testimonials.

3.3 Theme behaviour

Implement:

- Light.
- Dark.
- System preference.

The dark theme applies to application chrome and surrounding interface.

The agreement sheet must remain white, including when the surrounding application is in dark mode. This protects document readability and the consistency of the signing experience.

Theme choice must persist appropriately across navigation and reloads.

3.4 Language behaviour

Implement a visible language selector.

Initial supported languages:

- English.
- French.

Language selection must apply consistently to:

- Public website.
- Registration and login.
- Dashboard.
- Agreement creation.
- Document details.
- Signing and review.
- Verification.
- Notifications and transactional email.
- Error messages.
- Operations Console where applicable.

No screen should be presented as fully translated when important labels or messages remain in the other language.

Do not translate user-entered agreement content automatically without an explicit user action.

3.5 Responsive design and accessibility

The complete product must work on:

- Desktop.
- Laptop.
- Tablet.
- Mobile.

Acceptance requirements:

- No horizontal overflow on supported screen sizes.
- Readable text and sufficient contrast.
- Keyboard-accessible controls.
- Visible focus states.
- Correct form labels.
- Accessible error messages.
- Buttons with clear action labels.
- Adequate touch targets.
- Screen-reader-compatible navigation and status messages.

PART IV — COMPLETE CUSTOMER EXPERIENCE

4.1 Public website

Redesign the website around a clear customer journey.

Required sections:

1. Professional navigation.
2. Clear product-focused hero.
3. Realistic agreement-change product demonstration.
4. How SignedChange works.
5. Contractor/freelancer use cases.
6. Employer/client use cases.
7. Trust and document-integrity explanation.
8. Pricing.
9. Frequently asked questions.
10. Contact/support information.
11. Professional footer.

The first screen must explain what SignedChange does and why someone should use it.

The primary call to action must lead to the correct registration or application flow.

Do not use fabricated testimonials, customer counts, security certifications or legal claims.

4.2 Registration and authentication

Implement a complete customer authentication system.

Email and password

- Account registration.
- Email validation.
- Password validation.
- Password hashing using a secure established method.
- Login.
- Logout.
- Email verification.
- Verification resend with rate limits.
- Forgot-password request.
- Password reset through a secure, expiring, single-use token.
- Clear error and success messages.

Passwords must never be stored or logged in plaintext.

Google authentication

- Google registration.
- Google login.
- Correct OAuth state validation.
- Correct callback handling.
- Secure account linking.
- Protection against account takeover through unsafe email matching.
- Correct handling of denied consent, cancelled login and provider errors.

Deferred providers

Apple and Microsoft are deferred. Do not display unfinished or misleading buttons.

Facebook and TikTok authentication are not part of the approved V2 scope.

Sessions

Implement:

- Secure session creation.
- Session expiry.
- Logout.
- Server-side session revocation.
- Session management.
- Protection against session fixation.
- Secure cookie attributes where applicable.
- Appropriate CSRF protection.
- Rate limits for sensitive endpoints.

Existing account migration

Existing bearer-key accounts must be securely claimable or linkable to the new authentication system.

Preserve:

- Existing account IDs.
- Existing document ownership.
- Existing document history.
- Existing signing links.
- Existing Pro entitlements.
- Existing account relationships.

Migration must be controlled, reversible where technically possible, auditable and tested.

Do not silently discard or replace legacy account records.

4.3 Account recovery and security

Recovery must work for a customer who:

- Forgot their password.
- Lost access to a browser.
- Needs to sign in on another device.
- Has an existing legacy account.
- Needs to revoke a session.

Recovery links and tokens must be:

- Cryptographically secure.
- Expiring.
- Single-use.
- Bound to the correct account.
- Protected against enumeration.
- Excluded from logs and analytics.

4.4 Authenticated document creation

A document creator must be authenticated.

A visitor must not be able to create and publish an agreement anonymously merely by opening the builder.

The application may show an explanatory preview or allow non-persistent exploration, but actual document creation and ownership must require an authenticated account.

Invited signers remain exempt from account creation.

PART V — AGREEMENT MANAGEMENT

5.1 Agreement creation

Create a clear guided workflow.

The workflow should collect the information required to describe the proposed change without overwhelming the user.

Support:

- Agreement title.
- Parties.
- Existing agreement or reference.
- Description of the proposed change.
- Financial changes.
- Schedule and completion-date changes.
- Payment terms.
- Relevant supporting details.
- Applicable agreement-change statement.
- Signer details.

Validation must be clear and field-specific.

Do not invent document IDs, agreement references or signatures.

5.2 Draft management

Users must be able to:

- Start a draft.
- Save a draft.
- Reopen a draft.
- Edit a draft.
- Delete a draft where permitted.
- Review a draft before publication.

A draft must be visibly distinguished from a published or signed agreement.

Where a draft is stored only on the device, explicitly label it as such.

Never imply that a local draft is safely backed up to the server.

5.3 Agreement review

Before publication, show a complete readable summary of the proposed change.

The user must be able to return to the relevant step and correct information.

Show a clear explanation of what happens when the user proceeds.

No agreement should be published before the final confirmation step.

5.4 Publishing and sharing

After publication:

- Create the authoritative agreement record.
- Preserve its ownership.
- Generate the correct signing invitation.
- Display the share link clearly.
- Provide copy and supported sharing actions.
- Explain that the creator should keep the link.
- Show the agreement status.

Do not promise that a signing token can be recovered from another device unless that recovery capability actually exists.

5.5 Invited signing

An invited signer must be able to review and sign without registering an account.

The signing page must:

- Open the correct agreement.
- Validate the invitation token.
- Display the complete agreement sheet.
- Show the parties and proposed changes.
- Show the creator's signature where applicable.
- Show relevant supporting information.
- Provide consent.
- Capture the signer's name and signature.
- Offer a clear decline process.
- Explain completed, declined, expired and cancelled states.

The signing experience must not be cluttered with pricing, registration or unrelated marketing content.

5.6 Decline, cancellation and deletion

Implement the complete state lifecycle.

Support:

- Signing.
- Declining with a reason.
- Cancellation by the authorised creator.
- Deletion under the applicable ownership and retention rules.
- Expiry.
- Completed status.
- Existing status and history retrieval.

Enforce all permissions on the server.

A hidden button is not sufficient access control.

A declined or cancelled document must not accidentally become signable again.

5.7 Versioning and integrity

Implement reliable agreement versioning.

Requirements:

- Preserve previous versions.
- Record changes.
- Identify the current version.
- Support version comparison.
- Bind signing to the correct version.
- Reject stale signing submissions.
- Preserve fingerprints and integrity information.
- Record relevant lifecycle events.

The server, not the browser, is authoritative for document state and integrity.

5.8 PDF and verification

PDF generation must produce a valid, readable and complete document.

Verification must:

- Identify the relevant document.
- Display the verified status.
- Avoid exposing private information unnecessarily.
- Distinguish a valid document from a missing, invalid, expired or inaccessible record.
- Avoid implying legal certification that SignedChange does not provide.

Test PDF access, ownership boundaries, signed-document retrieval and error handling.

PART VI — COMMUNICATIONS AND NOTIFICATIONS

6.1 Transactional email

Implement branded, professional email for:

- Welcome.
- Email verification.
- Password reset.
- Account recovery where applicable.
- Agreement invitations.
- Signing completion.
- Decline notifications.
- Relevant agreement status notifications.

Sender identity:

support@signedchange.com

Do not use termschange@gmail.com as the visible sender identity. It may remain a forwarding destination if configured, but it is not the intended customer-facing sender.

6.2 Email integration

Use the approved email provider adapter, with correct sender-domain verification.

Requirements:

- Server-side delivery.
- Safe template rendering.
- Correct English and French templates.
- Expiring secure links.
- No secrets or passwords in email.
- Delivery failure handling.
- Retry rules that do not create duplicate or misleading messages.
- Appropriate logging without exposing tokens.

The invitation feature must not remain visible as a functional email action if it cannot deliver invitations.

6.3 Safe testing

Use a preview-only mail capture or sink for automated end-to-end tests.

Do not send real customer emails during development.

Any real test email must be separately approved and sent only to an owner-controlled test recipient.

Fake mail delivery is not evidence that real email delivery works.

PART VII — PRICING AND BILLING MIGRATION

7.1 Approved pricing model

PlanPriceBillingFree$0Existing free allowancePro Monthly$5Every monthPro Yearly$49Every year

Display the comparison figures accurately:

- Monthly: $9 crossed out, $5/month.
- Yearly: $60 crossed out, $49/year.
- The $60 comparison means 12 × $5. It must not be described as a historical yearly price.
- The yearly price must explicitly say per year.

No new Lifetime plan is to be sold.

7.2 Existing Lifetime entitlements

This is a critical data-preservation requirement.

Every existing valid Lifetime entitlement must remain valid.

Specifically:

- Preserve existing acct.pro.type === 'life' records.
- Do not convert Lifetime customers to yearly subscriptions.
- Do not expire Lifetime access because of the pricing migration.
- Do not delete Lifetime transaction records.
- Do not remove existing ownership or entitlement relationships.
- Do not let the new yearly plan be mistaken for the old one-time Lifetime purchase.

New Lifetime checkout must be disabled without breaking historical Lifetime entitlement recognition.

7.3 Billing architecture

The current billing implementation was designed around $9 monthly and $49 one-time Lifetime.

The new model requires a proper migration, not a visual text replacement.

Implement:

- A $5 monthly subscription plan.
- A $49 yearly subscription plan.
- Separate plan identifiers.
- Correct server-side plan validation.
- Correct currency validation.
- Correct billing-period validation.
- Correct subscription lifecycle handling.
- Correct renewal handling.
- Correct expiry calculations.
- Cancellation handling.
- Refund and reversal handling.
- Webhook signature validation.
- Server-side entitlement updates.
- Idempotent payment processing.
- Accurate billing history.
- Correct analytics events.
- Updated terms and customer-facing pricing descriptions.

Do not trust browser-submitted prices or plan identifiers as proof of payment.

The server must independently verify the provider's transaction and subscription state.

7.4 Monthly and yearly entitlement calculations

The yearly plan must not inherit monthly expiry calculations.

Review all current monthly assumptions, including:

- 32-day extension logic.
- 40-day entitlement cap.
- Subscription renewal dates.
- paidThrough.
- Provider next_billing_time.
- Subscription status.
- Cancellation and refund behaviour.

Implement period-aware entitlement calculations for both monthly and yearly subscriptions.

A yearly subscriber must not lose access after approximately one month because the old monthly calculation was reused.

7.5 Billing testing

Use isolated PayPal sandbox resources for preview tests.

Test:

1. Monthly subscription creation.
2. Monthly subscription approval.
3. Monthly entitlement activation.
4. Monthly renewal.
5. Monthly cancellation.
6. Yearly subscription creation.
7. Yearly subscription approval.
8. Yearly entitlement activation.
9. Yearly renewal.
10. Yearly cancellation.
11. Invalid plan rejection.
12. Incorrect amount rejection.
13. Incorrect currency rejection.
14. Invalid webhook rejection.
15. Duplicate webhook handling.
16. Refund and reversal behaviour.
17. Existing Lifetime entitlement preservation.
18. Free-plan limits.
19. New Lifetime checkout disabled.
20. Billing history and customer-facing status.

No live charges or production PayPal changes are permitted during this work.

7.6 Pricing presentation

Update all relevant customer-facing locations:

- Homepage.
- Application pricing section.
- Account upgrade section.
- Billing and subscription views.
- FAQ.
- Terms.
- Email templates.
- Structured metadata.
- Analytics events.
- Any legacy checkout descriptions.

There must be no conflicting $9/month, new Lifetime purchase, or misleading $49 one-time messaging in the new customer experience.

PART VIII — RESTRICTED OPERATIONS CONSOLE

8.1 Inclusion

The Operations Console is part of complete V2.

It must be integrated into the actual application request path, not merely exist as unused files.

8.2 Initial access

Initial access must be limited.

Do not expose an unrestricted administrator interface.

Use server-side role and permission enforcement.

The first release should expose only the minimum operational functions needed for safe monitoring and support.

8.3 Required operational capabilities

Subject to the least-privilege permission model, implement:

- Operational overview.
- Account lookup.
- Agreement lookup.
- Document status inspection.
- Delivery and notification status.
- Billing entitlement inspection.
- Error and reliability monitoring.
- Audit event inspection.
- Restricted support actions where approved.

Sensitive operations must require appropriate permissions and produce audit records.

8.4 Security requirements

- Deny ordinary users by default.
- Verify permissions on every protected server route.
- Do not rely on hiding navigation links.
- Protect sensitive data.
- Record who performed an action.
- Record the action and timestamp.
- Record relevant before/after values where appropriate.
- Avoid exposing passwords, signing tokens, API keys or payment secrets.
- Use least privilege.
- Provide safe failure states.

No unrestricted account impersonation, arbitrary data editing or bulk deletion.

PART IX — BACKEND, SECURITY AND RELIABILITY

9.1 Architecture

Review the current architecture before changing it.

Do not replace working systems simply because a new architecture appears more attractive.

Preserve established document and account identifiers and existing compatibility.

The server remains authoritative for:

- Authentication.
- Authorisation.
- Document ownership.
- Agreement state.
- Signing decisions.
- Version integrity.
- Payment verification.
- Entitlements.
- Rate limits.
- Operations permissions.

9.2 Data integrity

All changes must preserve:

- Existing accounts.
- Existing documents.
- Existing signatures.
- Existing agreement history.
- Existing fingerprints.
- Existing invited signing links.
- Existing Lifetime entitlements.
- Existing transaction history.

Use additive, controlled migrations where possible.

Before a migration:

1. Identify affected records.
2. Explain the migration.
3. Demonstrate a safe test against isolated data.
4. Establish rollback or recovery procedures.
5. Verify the result.
6. Preserve an audit trail.

Never reset production data as a shortcut.

9.3 Security review

Review:

- Authentication.
- Session handling.
- Account recovery.
- OAuth state and callback validation.
- Authorisation.
- CSRF.
- XSS.
- Injection.
- Token handling.
- Rate limiting.
- Webhook verification.
- Document access.
- PDF access.
- File handling.
- Sensitive logging.
- Operations Console access.
- Data migration.

Do not claim the application is secure merely because tests pass.

9.4 Reliability

Investigate the unresolved PDF 503 issue rather than assuming it has disappeared.

Test:

- First PDF request after publishing.
- Repeated PDF requests.
- Correct-owner access.
- Wrong-owner access.
- Missing documents.
- Delayed storage visibility.
- Concurrent signing.
- Duplicate submissions.
- Network failures.
- Retry behaviour.
- Worker errors.

Existing limits and quotas must be documented and tested.

If a limit is per Worker instance rather than global, describe it accurately.

PART X — IMPLEMENTATION PLAN

All phases belong to one complete V2 programme. The coordinator must manage dependencies and prevent conflicting parallel changes.

Phase 0 — Independent baseline reassessment

Lead: SC Scout and SC Inspector.

Tasks:

- Confirm branch and commit.
- Inspect all current source and project documentation.
- Inspect the actual live preview.
- Identify stale or conflicting requirements.
- Map frontend and backend routes.
- Map database/storage bindings.
- Map authentication and billing dependencies.
- Audit all unfinished and disconnected features.
- Verify the production/preview separation.
- Produce an updated architecture map.
- Produce an updated gap register.
- Produce an implementation dependency map.

Deliverables:

- Baseline audit.
- Current-state architecture.
- Requirement traceability matrix.
- Updated delivery ledger.
- Risk register.
- Phase plan.

No code changes until the coordinator has established the baseline.

Phase 1 — Backend and security foundation

Lead: SC Gatekeeper and backend specialist.

Tasks:

- Review account and document models.
- Complete authentication foundations.
- Complete server-side permissions.
- Resolve migration risks.
- Review session and token handling.
- Review rate limits.
- Establish consistent API error behaviour.
- Ensure data integrity.
- Establish migration and rollback procedures.

Phase 2 — Complete authentication and account recovery

Lead: SC Gatekeeper.

Tasks:

- Email registration.
- Login.
- Verification.
- Resend verification.
- Forgot password.
- Reset password.
- Google OAuth.
- Account linking.
- Legacy account claiming.
- Session management.
- Session revocation.
- Authentication browser tests.

No unfinished provider buttons.

Phase 3 — Design system and frontend redesign

Lead: SC Designer.

Tasks:

- Establish reusable brand tokens.
- Improve typography.
- Improve spacing and hierarchy.
- Redesign the public website.
- Redesign account pages.
- Redesign dashboard.
- Redesign document creation.
- Redesign review and signing.
- Redesign verification.
- Redesign Operations Console.
- Complete English/French translations.
- Implement theme behaviour.
- Complete responsive and accessibility work.

The current logo and brand colours must remain recognisable.

Phase 4 — Agreement lifecycle and document experience

Lead: SC Agreements.

Tasks:

- Drafts.
- Templates.
- Authenticated document creation.
- Review.
- Publication.
- Invitations.
- Signing.
- Decline.
- Cancellation.
- Deletion.
- Versioning.
- Comparison.
- Integrity checks.
- PDF.
- Verification.
- Dashboard and history.
- Error and retry handling.

Phase 5 — Notifications and communications

Lead: SC Messenger.

Tasks:

- Branded transactional email.
- Verification email.
- Password reset email.
- Welcome email.
- Invitation delivery.
- Completion notifications.
- Decline notifications.
- English/French templates.
- Expiry formatting.
- Delivery failure handling.
- Preview mail capture tests.

Phase 6 — Billing and pricing migration

Lead: Dedicated billing engineer, independently reviewed by SC Inspector.

Tasks:

- Sandbox plan setup.
- $5 monthly plan.
- $49 yearly plan.
- Server-side plan validation.
- Period-aware entitlements.
- Webhooks.
- Renewals.
- Cancellation.
- Refunds.
- Existing Lifetime preservation.
- Disable new Lifetime checkout.
- Update all pricing references.
- Billing tests.

Production payment resources remain untouched.

Phase 7 — Operations Console

Lead: SC Admin.

Tasks:

- Integrate operations routes.
- Implement role and permission matrix.
- Implement restricted navigation.
- Implement operational overview.
- Implement approved lookup and inspection tools.
- Implement audit trail.
- Implement sensitive-action safeguards.
- Test unauthorised access.

Phase 8 — Integration and regression

Lead: SC Inspector and coordinator.

Tasks:

- Integrate all specialist changes.
- Resolve conflicts.
- Run full tests.
- Run Node 22 and Node 24 checks.
- Run browser tests.
- Test complete customer journeys.
- Test billing sandbox journeys.
- Test mail capture.
- Test Operations Console.
- Test data preservation.
- Test preview isolation.
- Review accessibility and responsiveness.
- Review all open gaps.

Phase 9 — Preview deployment and owner acceptance

A preview deployment requires a separate owner approval for the specific candidate commit.

Before asking for approval, provide:

- Exact SHA.
- Clean working-tree evidence.
- Branch identity.
- Build hash.
- Preview configuration audit.
- Storage isolation evidence.
- Payment isolation evidence.
- Secret-name audit.
- Dry-run result.
- Test report.
- Rollback target and risk.
- List of known limitations.

After approval, deploy only to signedchange-v2-preview.

Then perform actual browser testing and owner review.

No production deployment is included in this mandate.

PART XI — GROKBOT IMPLEMENTATION MANDATE

11.1 Overall instruction

You are implementing SignedChange V2 under the owner's revised master specification.

The owner has authorised:

- Complete V2 scope.
- New $5 monthly and $49 yearly pricing implementation.
- Isolated billing sandbox testing.
- Complete customer experience.
- Restricted Operations Console.
- Full backend and frontend remediation.

You are not authorised to:

- Merge into main.
- Deploy to production.
- Change production Worker signedchange-unlock.
- Change production storage, DNS, secrets or routes.
- Run live PayPal charges.
- Change Gemini.
- Delete or reset customer data.
- Send real customer emails without separate approval.
- Deploy to preview without a separate approval for the exact candidate commit.

11.2 Specialist responsibilities

SC Scout — Architecture and environment

Owns:

- Repository and branch audit.
- Environment and preview isolation.
- Architecture map.
- Requirement traceability.
- Deployment safety.
- Dependency mapping.
- Risk and gap registers.

SC Gatekeeper — Authentication and security

Owns:

- Email/password authentication.
- Google OAuth.
- Verification.
- Password recovery.
- Sessions.
- Revocation.
- Legacy account migration.
- Server-side access control.
- Authentication security tests.

SC Designer — Product and frontend

Owns:

- Brand-preserving design system.
- Public website.
- Dashboard.
- Account screens.
- Agreement builder.
- Review and signing screens.
- Verification screens.
- Responsive design.
- Accessibility.
- English/French interface consistency.

SC Agreements — Agreement lifecycle

Owns:

- Drafts.
- Templates.
- Creation.
- Publication.
- Signing.
- Decline.
- Cancellation.
- Deletion.
- Versioning.
- Integrity.
- PDF.
- Verification.
- History.

SC Messenger — Communications

Owns:

- Email provider integration.
- Verification messages.
- Password recovery messages.
- Invitation delivery.
- Status notifications.
- Branded English/French templates.
- Delivery error handling.

SC Admin — Operations Console

Owns:

- Restricted operations interface.
- Server-side role and permission model.
- Operational inspection tools.
- Audit trail.
- Access denial tests.
- Safe support operations.

Billing specialist — Pricing and subscriptions

Owns:

- Monthly and yearly sandbox plans.
- Server-side billing verification.
- Period-aware subscription entitlements.
- Renewals.
- Cancellation.
- Refunds.
- Webhooks.
- Lifetime preservation.
- Pricing consistency.
- Billing tests.

SC Inspector — Independent quality assurance

Must not simply approve the work of other agents.

Independently verifies:

- Requirement implementation.
- Security.
- Data preservation.
- UI behaviour.
- Browser behaviour.
- Billing behaviour.
- Email behaviour.
- Operations access.
- Preview isolation.
- Regression risk.
- Test evidence.

V2 Coordinator

Owns:

- Integration order.
- Shared architecture.
- Conflict resolution.
- Agent boundaries.
- Phase completion.
- Updated documentation.
- Evidence collection.
- Outstanding-task register.
- Final readiness recommendation.

11.3 Parallel work rules

Agents may work in parallel only where their work does not create conflicting edits.

The coordinator must:

1. Establish shared interfaces and contracts.
2. Identify files with overlapping ownership.
3. Assign one owner for shared files.
4. Require integration before dependent work is declared complete.
5. Resolve conflicting implementations centrally.
6. Run regression tests after integration.
7. Keep a cumulative record of unfinished work.

Parallel work does not mean uncontrolled simultaneous edits.

11.4 Required specialist deliverables

Every specialist must provide:

- Scope completed.
- Files changed.
- Architecture decisions.
- Tests executed.
- Exact test results.
- Browser evidence where relevant.
- Known limitations.
- Security implications.
- Data migration implications.
- Dependencies.
- Unfinished work.
- Commit SHA, if committed.
- Confirmation that no forbidden environment was changed.

No unsupported statements such as "everything works" or "production ready."

PART XII — ACCEPTANCE CRITERIA

The following are mandatory acceptance gates. They are not optional recommendations.

A. Product and design

- Existing SignedChange logo preserved.
- Existing blue/orange identity preserved.
- Public website professionally redesigned.
- Clear product explanation.
- Dashboard redesigned.
- Account experience redesigned.
- Agreement builder redesigned.
- Review and signing redesigned.
- Verification redesigned.
- Operations Console redesigned.
- Light, dark and system themes work.
- Agreement sheet remains white.
- English and French are consistently implemented.
- Desktop, tablet and mobile layouts work.
- Accessibility checks completed.
- No placeholder or misleading customer-facing controls.

B. Authentication

- Email registration works.
- Email login works.
- Email verification works end to end.
- Verification resend works.
- Forgot-password request works.
- Password reset works end to end.
- Google login works end to end.
- Google registration works.
- Account linking is safe.
- Session creation works.
- Logout works.
- Session revocation works.
- Expired and invalid tokens are rejected.
- Legacy account claiming is tested.
- Existing account IDs and document ownership remain intact.
- Unauthenticated document creation is blocked.

C. Agreement lifecycle

- Draft creation and editing work.
- Draft persistence is accurately described.
- Templates work.
- Authenticated publication works.
- Review works.
- Invitation link generation works.
- Invited signer can access without an account.
- Correct agreement is displayed.
- Signing works.
- Declining works.
- Cancellation works.
- Deletion works within authorised rules.
- Version history works.
- Version comparison works.
- Stale-version signing is rejected.
- Integrity checks work.
- PDF generation works.
- Verification works.
- Document history is correct.
- Ownership boundaries are enforced.
- Concurrent and duplicate submissions are tested.

D. Email and notifications

- Correct support sender identity.
- Welcome email.
- Verification email.
- Password reset email.
- Invitation email.
- Signing completion notification.
- Decline notification.
- English templates.
- French templates.
- Correct expiry-date formatting.
- Delivery errors handled.
- No duplicate notification side effects.
- Preview mail capture evidence.
- No unauthorised real email sent.

E. Billing and pricing

- Free plan remains $0.
- Free allowance remains correctly enforced.
- Monthly plan is $5/month.
- Yearly plan is $49/year.
- $9 comparison is presented accurately.
- $60 comparison is explained as 12 × $5.
- New Lifetime checkout is disabled.
- Existing Lifetime records remain valid.
- Existing Lifetime customers retain access.
- Monthly sandbox checkout works.
- Yearly sandbox checkout works.
- Monthly renewal works.
- Yearly renewal works.
- Monthly cancellation works.
- Yearly cancellation works.
- Refund/reversal handling works.
- Invalid amounts are rejected.
- Invalid plans are rejected.
- Invalid currency is rejected.
- Invalid webhook signatures are rejected.
- Duplicate webhooks are idempotent.
- Yearly entitlement does not expire after one month.
- Customer billing status is accurate.
- Terms and pricing copy are consistent.
- Analytics values are correct.
- No live charge has been made during preview testing.

F. Operations Console

- Operations routes are integrated.
- Ordinary customers are denied.
- Denial is enforced server-side.
- Initial access is restricted.
- Permission matrix documented.
- Account lookup works within permissions.
- Agreement lookup works within permissions.
- Operational status is accurate.
- Audit trail works.
- Sensitive information is protected.
- Restricted actions are audited.
- No unrestricted destructive actions exist.
- Access-denial browser and API tests pass.

G. Security and data integrity

- Authentication security review completed.
- Authorisation review completed.
- Session security review completed.
- OAuth validation reviewed.
- CSRF and XSS protections reviewed.
- Token handling reviewed.
- Rate limits tested.
- Webhook verification tested.
- Document access tested.
- PDF access tested.
- Sensitive logging reviewed.
- Migration safety demonstrated.
- Existing data preserved.
- Existing signatures preserved.
- Existing signing links preserved.
- Existing account IDs preserved.
- Existing Lifetime entitlements preserved.
- Rollback/recovery plan documented.

H. Reliability and testing

- Full automated suite passes on Node 22.
- Full automated suite passes on Node 24.
- Browser suites pass.
- No unexplained test failures.
- PDF 503 issue investigated and resolved or explicitly blocked with evidence.
- Network failure behaviour tested.
- Retry behaviour tested.
- Concurrent signing tested.
- Preview isolation tested.
- No production payment resources loaded in preview.
- No production API calls from preview.
- Build guard passes.
- Clean candidate commit verified.
- All important journeys tested in an actual browser.

I. Documentation and handover

- Master specification updated.
- Architecture documentation updated.
- API contracts updated.
- Design documentation updated.
- Authentication documentation updated.
- Billing documentation updated.
- Operations documentation updated.
- Delivery ledger updated.
- Gap register updated.
- Deployment history updated.
- Test evidence indexed.
- Known limitations documented.
- Outstanding work consolidated.
- Final handover report prepared.

PART XIII — EXECUTION EVIDENCE AND REVIEW

13.1 Evidence requirements

Every meaningful implementation phase must provide evidence appropriate to the feature.

Evidence may include:

- Commit SHA.
- Changed-file list.
- Automated test output.
- Browser test output.
- Screenshots or screen recordings.
- Network request evidence.
- API response evidence.
- Preview build report.
- Environment isolation report.
- Billing sandbox evidence.
- Email capture evidence.
- Data-preservation checks.
- Security test results.

Do not expose secrets in evidence.

13.2 Five-phase review rule

After every five completed implementation phases, the coordinator must consolidate:

- What was implemented.
- What was integrated.
- What was tested.
- What was deployed.
- What remains incomplete.
- What is blocked.
- What regressed.
- What evidence supports each claim.
- What the next five phases require.

The review must be independently checked by SC Inspector.

13.3 Outstanding-task register

Maintain one cumulative outstanding-task register throughout V2.

Never remove an unfinished item merely because a new phase begins.

An item may only be closed when:

1. Its implementation is complete.
2. Its required tests pass.
3. Its evidence is recorded.
4. Its dependencies are satisfied.
5. The owner accepts it where owner acceptance is required.

PART XIV — FINAL RELEASE AND OWNER ACCEPTANCE

V2 is not complete merely because the code has been committed or the preview has been deployed.

The final acceptance process must demonstrate that a real customer can complete the complete journey:

1. Discover SignedChange.
2. Understand the product.
3. Register.
4. Verify their email.
5. Sign in.
6. Create an agreement change.
7. Review the change.
8. Publish it.
9. Invite another party.
10. Allow the invited party to review without registering.
11. Sign or decline.
12. Notify the relevant party.
13. Retrieve the document.
14. Download the PDF.
15. Verify the document.
16. Manage the account and sessions.
17. Understand their plan and billing status.
18. Use the application in English or French.
19. Use the application on desktop or mobile.

The Operations Console must also be demonstrated to work under its restricted permission model.

The billing journey must be demonstrated with sandbox transactions, not live customer charges.

The product must be tested using the actual preview environment.

Final owner acceptance

Before V2 can be declared accepted, the owner must receive:

- Final implementation report.
- Exact release candidate SHA.
- Updated delivery ledger.
- Updated gap register.
- Full automated test results.
- Browser test evidence.
- Authentication journey evidence.
- Agreement lifecycle evidence.
- Email capture evidence.
- Billing sandbox evidence.
- Operations Console evidence.
- Security review.
- Data-preservation report.
- Preview isolation report.
- Known limitations.
- Rollback plan.

The owner then reviews the actual preview and decides whether V2 is accepted.

No production deployment or main-branch merge is included in this acceptance process. Those actions require separate explicit approval.

FINAL INSTRUCTION TO THE V2 COORDINATOR

Treat this document as the governing V2 specification.

The goal is not to make the current preview look slightly better. The goal is to deliver a complete, coherent, reliable, secure and professionally designed agreement-change product.

Do not rush to declare completion.

Do not prioritise visual polish while leaving critical backend functionality incomplete. Do not prioritise backend implementation while leaving customers with a confusing interface.

Both sides must be delivered together.

Preserve the existing brand. Preserve existing customers and their data. Preserve Lifetime entitlements. Keep development isolated. Prove every important claim.

Build the complete product, test the complete product, and present evidence for the complete product.
