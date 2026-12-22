# WayBasket Operational Risk & Financial Anomaly Monitoring

## 1. Non-Punitive Signal Policy
`RiskMonitoringService` (`services/RiskMonitoringService.ts`) scans operational tables to surface **informational review alerts** (`RiskAlertModel`).
- Alerts **never** automatically suspend users, confiscate balances, reverse payouts, or accuse any shop, partner, or customer of fraud.
- Every state change (`ACKNOWLEDGED`, `RESOLVED`, `DISMISSED`) requires an authenticated `ADMIN`, a review note (`>= 5` chars), and generates an append-only `AdminAction` log entry.

## 2. Tracked Signal Categories & Deduplication
Deduplicated via partial unique index `uniq_open_risk_alert_dedupe` on `{ dedupeKey }` where `status in ['OPEN', 'ACKNOWLEDGED']`:
- `COD_DISCREPANCY`: Partner-submitted COD cash differs from `expectedAmountPaise` (`UNDERPAYMENT` / `OVERPAYMENT`).
- `UNRECONCILED_COD`: COD cash held > 24h without admin remittance/reconciliation.
- `EXCESSIVE_PIN_FAILURES`: Active package with `>= 3` failed Pickup or Delivery PIN attempts.
- `REPEATED_DELIVERY_FAILURE`: Partner with `>= 2` packages marked `DAMAGED`, `LOST`, or `FAILED_DELIVERY`.
- `UNUSUAL_CANCELLATIONS`: Store with `>= 3` cancellations in past 30 days.
- `STUCK_ACTIVE_ORDER`: Active order uncompleted > 48h.
- `SETTLEMENT_DISCREPANCY`: Settlements marked `FAILED` or `REVERSED`.
- `DUPLICATE_FINANCIAL_EVENT`: Defensive ledger integrity check.
