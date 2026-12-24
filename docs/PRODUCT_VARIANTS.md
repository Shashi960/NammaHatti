# NammaPete — Product Variants Architecture

## Design Principle
Every sellable variant (e.g., `Handloom Cotton Shirt` in `Blue, M` vs `Blue, L` vs `White, M`) is stored as its own distinct `MasterProduct` with an optional `productFamilyId` and a deterministic `variantSignature` computed from `variantDefining` `CategoryAttribute`s.

## Rules & Invariants
- **No automatic combinatorial generation:** Only explicitly created, valid variants exist in `MasterProduct`.
- **Duplicate variant prevention:** `MasterProduct` enforces `uniq_master_identity` (`normalizedName`, `normalizedBrand`, `normalizedSize`, `unit`, `normalizedVariant`) so identical attribute combinations are rejected with `409 Conflict`.
- **Independent shop price & stock:** Each shop `Product` links to one specific `masterProductId` (`uniq_shop_master_product`) and maintains its own `price`, `pricePaise`, `stock`, `availability`, and `offers`. Stock is never pooled across sizes, colors, or wattage variants.
- **Checkout & Inventory:** Atomic stock decrement, reservation, cancellation restoration, and financial ledger entries operate identically across all categories and variants.
