# NammaPete — Reliability, Error Recovery & Backup Targets

- **Application Error Boundaries:** `app/error.tsx` and `app/loading.tsx` provide clean NammaPete recovery UIs without leaking stack traces or database errors.
- **Idempotent Replay:** `POST /api/checkout` catches `11000` on `(customerId, idempotencyKey)` and replays the committed `CheckoutSession` safely.
- **Side-Effect Isolation:** `notificationService.notify()` executes only after transaction commit.
- **Proposed Operational Targets (Pending Managed Infrastructure Provisioning):**
  - **Target RPO:** <= 15 minutes (continuous oplog / scheduled encrypted snapshots).
  - **Target RTO:** <= 60 minutes (verified isolated restore procedure in `docs/DATABASE_BACKUP_RESTORE.md`).
