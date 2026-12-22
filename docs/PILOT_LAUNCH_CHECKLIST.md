# NammaPete — Controlled Pilot Launch Checklist & Known Blockers

Use this checklist before cutting over from local/staging testing to any real-world controlled pilot.

---

## 1. Mandatory Launch Blockers (Must Clear Before Public Pilot)

- [ ] **Legal Counsel Sign-Off:** Finalize and approve `/terms`, `/privacy`, `/shop-agreement`, `/partner-agreement`, cancellation/refund policy, COD handling disclosures, data-retention policy, and promotional terms (currently marked `DRAFT PLACEHOLDER — REQUIRES LEGAL REVIEW`).
- [ ] **Tax & GST Policy Approval:** Confirm platform GST/TCS applicability before modifying pricing or commission rules to collect taxes.
- [ ] **Cloud S3 / R2 Object Storage:** Provision private + public buckets (`STORAGE_DRIVER=s3`) and disable `ALLOW_LOCAL_UPLOADS`.
- [ ] **Replica-Set Production Database (`rs0`):** Deploy managed or hardened 3-node replica set with `REQUIRE_DB_TRANSACTIONS=true`, TLS, strong DB credentials, and automated daily offsite backups.
- [ ] **Production Secrets & Redis:** Generate unique >=64-char `JWT_SECRET` and distinct `PIN_SECRET`; configure `RATE_LIMIT_DRIVER=redis` with TLS/password `REDIS_URL` and `RATE_LIMIT_FAIL_CLOSED=true`.
- [ ] **HTTPS Domain & Restricted Maps Keys:** Point HTTPS domain cleanly, remove `ALLOW_HTTP_LOCAL`, verify HSTS + CSP headers, and lock Google Maps keys by HTTP referrer / server IP + `MAPS_DAILY_REQUEST_LIMIT`.

---

## 2. Operational Readiness Checklist

- [ ] Run initial admin provisioning via `npm run create-admin` (never expose public admin signup).
- [ ] Verify `/api/health/live` (`200`) and `/api/health/ready` (`200` with all 5 sub-checks true).
- [ ] Run `npx tsx scripts/db-backup.ts` and test an isolated restore (`scripts/db-restore.ts --target-db=... --apply`).
- [ ] Review `/admin/settings`: set initial **pilot commission %, delivery fees, urgent ₹50–₹100 rules, promotion budget cap, active order caps, onboarding toggles, and support contact info** without hard-coding towns/cities.
- [ ] Confirm offline settlement ledger workflow (`/admin/finances` & `/admin/cod`) with pilot operators before onboarding real money orders.
- [ ] Rehearse partner manual verification checklist (live video / in-person ID check without saving Aadhaar/DL/RC images) and shop verification workflow.
