# NammaPete — Commercial & Pilot Launch Blockers

Technical verification passes locally under `rs0`, **but NammaPete is NOT authorized for public commercial launch until every blocker below is cleared:**

1. **Legal Counsel Review (Mandatory):**
   - `/terms` (Customer Terms of Service — currently `DRAFT-2026-12`)
   - `/privacy` (Privacy Policy & Data Retention — currently `DRAFT-2026-12`)
   - `/shop-agreement` (Merchant Onboarding Agreement — currently `DRAFT-2026-12`)
   - `/partner-agreement` (Delivery Partner Agreement — currently `DRAFT-2026-12`)
   - Explicit Cancellation, Refund, COD Cash-Handling, and Promotional Terms.
2. **Tax & Regulatory Compliance:**
   - Formal GST / TCS applicability and invoicing policy before collecting any taxes.
   - Applicable food/FSSAI or product-category compliance obligations for local merchants.
   - Delivery partner safety, accidental insurance, and local transport compliance review.
3. **Commercial Policy Sign-Off:**
   - Founder sign-off on initial pilot delivery fees, commission %, Urgent `₹50–₹100` bounds, and promotional subsidy budget funding (`promotionBudgetRupees`).
4. **Managed Infrastructure Provisioning (Awaiting Approval):**
   - Production HTTPS domain + reverse proxy (`ALLOW_HTTP_LOCAL=false`), MongoDB replica set (`rs0`), Redis (`RATE_LIMIT_DRIVER=redis`), S3/R2 private & public buckets (`STORAGE_DRIVER=s3`), encrypted offsite backups (`BACKUP_ENCRYPTION_KEY`), and restricted Google Maps keys.
5. **Founder & Physical Rehearsal:**
   - Execution of `docs/FOUNDER_TESTING_GUIDE.md` and `docs/MANUAL_TEST_CHECKLIST.md` on real mobile devices and physical deliveries (not yet executed physically).
