# NammaPete — Delivery Unit Economics (Pilot Reference)

> **Policy Guard:** All commercial rates are Admin-configured in `BusinessRules`. Commissions and unlimited free-delivery promotions remain disabled/bounded unless explicitly approved by the founder.

## Example Scenarios (Current Default Rules)
1. **Normal Standard Delivery (1 Shop, ₹95 subtotal):**
   - Customer pays ₹95 merchandise + ₹35 delivery = ₹130.
   - Shop payable: ₹95 (0% commission unless enabled). Partner compensation: ₹28–₹35 (per configured slab/share).
2. **First-Order Free Delivery (Customer subtotal ₹95, 1st order):**
   - Customer pays ₹95 merchandise + ₹0 delivery.
   - **Partner is still paid** from the platform delivery subsidy (`deliverySubsidyPaise`), funded by the Admin-capped promotional budget.
3. **Multi-Shop Compatible Checkout (2 Shops, ₹150 + ₹145 = ₹295 subtotal):**
   - Customer pays **one** ₹35 base delivery fee (not ₹70) when shops are compatible.
4. **Urgent Dedicated Delivery (₹50–₹100 clamped):**
   - Excluded from multi-order pooling and free-delivery promos; partner receives dedicated compensation share (85%).
5. **Cancelled Order:**
   - Pre-pickup cancellation restores shop stock atomically and reverses receivables/payables in `FinancialLedger`.
6. **Shop-Funded Offer Discount:**
   - Discount reduces customer merchandise total and shop payable; partner delivery compensation remains unaffected.
