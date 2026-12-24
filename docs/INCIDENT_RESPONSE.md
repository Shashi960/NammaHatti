# NammaPete — Incident Response Runbook

1. **Emergency Ordering Pause:** Admin toggles `emergencyPause = true` in `/admin/settings` (`503` on new checkouts while preserving active order tracking and PIN verification).
2. **Database / Transaction Failure:** Check `GET /api/health/ready` (`transactionsSupported === true`). Verify MongoDB `rs0` status (`rs.status()`). Never disable `REQUIRE_DB_TRANSACTIONS=true`.
3. **Stuck Reservation / Collected Package:** Run `npx tsx scripts/pilot-worker.ts --once` for uncollected expired reservations; for already-`PICKED_UP` packages, use Admin Custody Resolution (`/admin/orders`) with mandatory reason and `AdminAction` audit log.
4. **Compromised Account / Shop / Partner:** Suspend immediately in `/admin/shops` or `/admin/commuters`; database-backed status check blocks JWT on next request.
5. **Backup & Rollback:** Run `scripts/db-backup.ts` before any recovery action; restore into an isolated database first via `scripts/db-restore.ts --confirm-restore`.
