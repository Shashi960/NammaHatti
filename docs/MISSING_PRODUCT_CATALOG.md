# NammaPete — Missing-Product Candidates & Demand Analytics

- Unlisted submitted items auto-link exact `VERIFIED` `MasterProduct` matches or create/increment a `MissingProductCandidate` (`models/MissingProductCandidate.ts`) in `PENDING_REVIEW`.
- Admin queue (`/api/admin/missing-products` & `/admin/assisted-shopping`) sorts by `demandCount`, supports `PROMOTE`, `LINK`, `MERGE`, `REJECT`, and aggregates top requested categories without exposing customer identities.
