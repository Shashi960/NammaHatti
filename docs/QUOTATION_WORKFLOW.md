# NammaPete — Sourcing & Quotation Workflow

- **State Machine (`models/ShoppingRequest.ts`):** `DRAFT -> SUBMITTED -> UNDER_REVIEW -> SOURCING -> QUOTED -> CUSTOMER_APPROVED -> READY_FOR_FULFILLMENT -> IN_FULFILLMENT -> COMPLETED` (plus `CANCELLED`, `EXPIRED`, `UNFULFILLABLE`).
- **Quotations (`/api/admin/assisted-shopping/[id]/quote`):** Item-level availability, unit price in integer paise, merchant type, alternative proposals, delivery fee, assisted fee, `quotationVersion`, and `quotationExpiresAt`.
- **Customer Approval (`PATCH /api/assisted-shopping/requests/[id]`):** Supports full or partial approval; rejects stale `quotationVersion` (`409`) and expired quotes (`400`); atomically decrements listed shop stock and creates `AssistedTask` inside `runWithTransaction`.
