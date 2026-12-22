# WayBasket — Incident Response & Emergency Runbook

## 1. Emergency Ordering Pause
1. Open `/admin/settings`, enable **Emergency Ordering Pause**, set `emergencyPauseMessage`, and save (`503` blocks all new checkouts immediately while active deliveries continue normally).
2. Alternatively, set `customerOrderingEnabled=false` to keep shop onboarding active while halting customer checkouts (`403`).

## 2. Compromised Account / Misconduct
- **Partner or Shop:** Immediately set status to `SUSPENDED` with a mandatory reason in `/admin/verification` or `/admin/commuters`. Operational access revokes immediately on the next request; active parcels/orders are flagged for admin resolution (`/admin/orders`).

## 3. Database / Redis / Storage Outage
- Check `GET /api/health/ready` (`database`, `transactions`, `storage`, `rateLimit` booleans).
- **Redis Outage in Strict Production:** Shared rate limiting fails closed (`429`) instead of weakening security; restore Redis connectivity before resuming traffic.
- **Database Recovery:** Verify backup integrity (`npx tsx scripts/db-restore.ts --from=<dir>`), restore to an isolated verification DB (`--target-db=<verify_db> --apply`), confirm collection counts, and follow `docs/PRODUCTION_DEPLOYMENT.md` rollback steps.

## 4. Secret Rotation (`JWT_SECRET`, `PIN_SECRET`)
- **PIN Secret Rotation:** Set `PIN_SECRET_PREVIOUS` to the retiring key and `PIN_SECRET` to the new >=64-char secret so active in-flight PINs verify cleanly during the grace window.
- **JWT Secret Rotation:** Rotate `JWT_SECRET` and restart instances (forces clean re-authentication for all sessions).
