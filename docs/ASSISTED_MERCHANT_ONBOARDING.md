# NammaPete — Assisted Merchant Onboarding & Unregistered Merchants

1. **Self-Managed (`SELF_MANAGED`):** Existing shop owner self-service flow.
2. **NammaPete-Assisted (`ASSISTED`):** Admin assists consenting real shop owners (`/api/admin/assisted-shops`) with explicit `authorizedByOwner: true`, `allowedActions`, expiry, revocation, and clean transition to `SELF_MANAGED` without losing products or orders. Fake owner accounts and impersonation are strictly prohibited.
3. **Unregistered Merchant (`models/UnregisteredMerchant.ts`):** Lightweight reference (`UM-*`) for local merchants not registered on NammaPete. Never classified as `VERIFIED`, never creates marketplace inventory, respects `DECLINED`.
4. **Suggest a Shop (`/api/shop-suggestions`):** Deduplicates by `(shopName, locality)` and aggregates `demandCount` for Admin onboarding prioritization.
