# NammaPete — Assisted Partner Fulfillment & Handover

- **Partner Tasks (`/api/partner/assisted-tasks`, `/partner/assisted`):** Distinguishable from normal 20-min orders; uses separate configurable `deadlineMinutes` (default 60 min); masks exact customer address & delivery PIN until verified collection.
- **Handover Verification (`/api/partner/assisted-tasks/[taskId]/collect`):** Registered shops use Pickup PIN; unregistered merchants require `receiptUploadId` (or `adminExceptionAuthorized`) + `actualSpendPaise > 0` (checkbox alone rejected `400`). Delivery requires customer 6-digit Delivery PIN.
