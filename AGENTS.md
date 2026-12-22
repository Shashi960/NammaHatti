# WayBasket — Project Standing Rules (AGENTS.md)

## Product
WayBasket (tagline: **Local Shops. Smarter Routes.**) is a real personal startup product, not a college project or a simple CRUD application. It is a geographically dynamic neighbourhood shopping and crowd-delivery marketplace connecting Customers, local Shop owners, verified everyday commuters acting as delivery partners (Travellers), and platform Admins. Commuters collect compatible packages from several shops and deliver them along journeys they already make. The platform pools orders by destination and route to avoid unnecessary trips. Small towns, villages, neighbourhoods and cities must all work.

## Existing Work
The app already has customer, shop, traveller and admin functionality. Inspect it first. Implement the changes; do not only describe them. Do not rebuild from scratch, remove working features, silently delete data, or replace working architecture without a written technical reason. Keep old URLs working through redirects.

## Do Not
- Do not hard-code any city, town, village, locality or route. Honnavar and Gunavante in specification documents are illustrative examples only.
- Do not deploy publicly, enable live payments, run real KYC, or incur paid external service charges without explicit user approval.
- Do not touch any production database or real credentials, and do not commit `.env` files or secrets.
- Do not run destructive commands (dropping databases, force-pushing, deleting directories) without asking first.
- Do not fabricate test results, API responses or verification outcomes. Do not call a feature production-ready because its UI exists, and do not leave buttons or pages that pretend to work.
- Do not store raw Aadhaar numbers or unnecessary identity-document images.
- Do not claim that admin approval guarantees a shop or commuter is genuine.

## Do
- Work on a new Git branch with small, descriptive commits, and create a checkpoint before major changes.
- For every vulnerability or bug: write a failing test that reproduces it first, then fix it, then show the test passing.
- After each phase: run lint, TypeScript checks, automated tests and the production build; test the affected workflows; fix regressions; document remaining limitations; then stop and report before starting the next phase.
- Use integer paise for all money, GeoJSON `[longitude, latitude]` order, explicit response DTOs with field allowlists, and database uniqueness constraints and migrations where needed. Never return raw database documents.
- Separate `DEMO`, `SANDBOX` and `LIVE` modes clearly. Production must never silently fall back to simulated payments or simulated identity verification.
- Label estimated distances as estimates when a straight-line fallback is used. Never present straight-line distance as road distance.

## Security Non-Negotiables
- No public admin registration and no privilege escalation. Admin accounts come only from a secure CLI or seed process.
- Server-side role authorization and resource ownership checks on every endpoint. Hiding a button in the UI is never access control.
- Account status and roles come from the database, so suspended users lose access immediately. No hard-coded production secrets.
- Secure sessions, CSRF protection where cookies authenticate state changes, input validation, and rate limiting.
- Never trust client-submitted prices, discounts, weights, delivery fees, commissions, earnings, totals, verification status or order status.
- Atomic inventory updates, transactional multi-shop checkout, atomic route acceptance, no duplicate assignments, no duplicate earnings, idempotent financial operations.
- Secure PIN and OTP handling. Append-only audit logs for sensitive actions.

## Locality Rule (Preserve)
A commuter must have a verified residential locality. The default delivery radius is **5 km** and the maximum is **7 km**, configurable within those limits. The radius is measured between the commuter's verified residential locality and the customer's delivery location. It does not restrict where the commuter picks up packages: a commuter may collect from shops in another town and deliver within their verified residential area, provided the declared trip is compatible. This replaces the earlier origin and destination proximity check at both ends. Verified residential locality is not proof of current physical location. Commuters cannot change their approved locality directly; changes go through admin approval and re-verification.

## Privacy
Shops never see customer phone numbers or exact addresses. Admins never see passwords, raw Aadhaar numbers, unnecessary identity documents, session secrets, pickup PINs, delivery PINs or payment credentials. Use masked communication or in-app messaging where contact is needed.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
