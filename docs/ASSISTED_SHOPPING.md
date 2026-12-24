# NammaPete — Assisted Shopping & Universal Lists (`PHASE 13 EXTENSION`)

- **Entry Point:** `/customer/request-anything` (**Request Anything / ಬೇಕಾದ ವಸ್ತುಗಳನ್ನು ಕೇಳಿ**).
- **Modes:** `CUSTOM_ONLY` (unlisted items) and `MIXED` (listed registered-shop items + unlisted items).
- **Feature Controls (`BusinessRules.assistedShopping`):** `enabled`, `assistedMerchantEnabled`, `unregisteredMerchantEnabled`, `mixedRequestsEnabled` all default `false` in production until explicit founder approval; limits default to 15 items/request, 3 images/item, 3 pickup shops/delivery, 3 outstanding requests/customer, 120-minute quotation validity, 60-minute assisted collection deadline.
- **Restricted Moderation:** `lib/catalog/restrictedProducts.ts` blocks regulated/prohibited items server-side.
