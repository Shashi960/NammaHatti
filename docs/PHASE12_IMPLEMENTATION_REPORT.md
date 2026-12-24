# NammaPete (ನಮ್ಮ ಪೇಟೆ) — Phase 12 Implementation & Acceptance Report

**Branch:** `feat/nammapete-master-catalog`  
**Base Checkpoint:** `checkpoint-nammapete-phase11-final-acceptance` (`3e611d2`)  
**Database Mode:** MongoDB `rs0` (`REQUIRE_DB_TRANSACTIONS=true`)  

---

## 1. Architecture Summary

Phase 12 implements the **Shared Master Product Catalog & Rapid Shop Onboarding** system:
**Create a product once in `MasterProduct`; allow multiple verified shops to sell it independently with their own selling price, stock, availability, offers, and optional image override.**

### Key Components Implemented
- **Master Product Catalog (`models/MasterProduct.ts`)**:
  - Stores shared metadata: `masterProductId`, `nameEn`, `nameKn`, `descriptionEn`, `descriptionKn`, `brand`, `categoryId`, `categoryName`, `subcategory`, `variant`, `packageSize`, `unit` (`g | kg | ml | litre | piece | packet | bottle | box | dozen | bunch`), optional `barcode`, `images`, `searchAliases`, `transliterationAliases`, optional `verifiedMrpPaise`, `source`, `verificationStatus` (`DRAFT | PENDING_REVIEW | VERIFIED | ARCHIVED`), and audit fields.
  - Enforces uniqueness via partial indexes `uniq_master_barcode` and `uniq_master_identity` (`verificationStatus: { $in: ['DRAFT', 'PENDING_REVIEW', 'VERIFIED'] }`).
- **Shop-Specific Product Listings (`models/Product.ts`)**:
  - Preserves `Product` as the authoritative sellable listing linked via `masterProductId`.
  - Added `isDraft`, `catalogSubmissionStatus` (`NONE | PENDING_REVIEW | APPROVED | REJECTED`), `catalogReviewNote`, and `uniq_shop_master_product` (`{ shopId: 1, masterProductId: 1 }`, `isArchived: { $eq: false }`).
  - Draft products (`isDraft: true`) are excluded from public discovery (`GET /api/products`) and rejected at checkout (`POST /api/checkout`).
- **Admin Master Catalog & Submissions (`app/admin/master-catalog/page.tsx`, `app/api/admin/master-catalog/*`, `app/api/admin/catalog/submissions/route.ts`)**:
  - Bilingual search, creation with `409` duplicate rejection, metadata propagation (`nameEn`, `nameKn`, `images`) to linked shop listings without touching shop prices/stock, CSV preview/import (never auto-activating as `VERIFIED`), CSV export, and custom product promotion/linking (`Product._id`, price, stock, and historical `Order` snapshots preserved).
- **Shop Rapid Selection, Price CSV & Templates (`app/business/products/page.tsx`, `app/api/business/master-catalog/route.ts`, `app/api/business/products/from-master/route.ts`, `app/api/business/products/master-prices/route.ts`, `models/ShopTemplate.ts`, `app/api/business/templates/route.ts`)**:
  - Four shop onboarding paths: **Select from Predefined Catalog**, **Load Shop Template**, **Bulk Upload CSV**, and **Add Custom Product**.
  - Unconfirmed selections and loaded templates always save as `isDraft: true` and never auto-publish without shop-confirmed price & stock.
  - Shop price CSV import enforces explicit `confirmOverwrite: true` before updating active priced listings.
- **Initial 500-Item Karnataka Catalog (`lib/catalog/initialKarnatakaCatalog.ts`, `scripts/seed-master-catalog.ts`)**:
  - 500 structured Karnataka staples, dairy, vegetables, beverages, personal care, household, stationery, hardware, and OTC items with Kannada names and phonetic transliteration aliases.
  - Clearly distinguishes `VERIFIED` (`ADMIN_CURATED`) core staples from `PENDING_REVIEW` (`INITIAL_DATASET_PROPOSED`) entries; no barcodes or MRPs are fabricated.
- **Customer Cross-Shop Comparison (`app/api/master-products/[id]/offers/route.ts`, `app/products/[id]/page.tsx`)**:
  - Customers viewing a master-linked product can compare prices and stock across all verified open shops selling the exact same `masterProductId`.

---

## 2. Database Migration 013

- **Script:** `scripts/migrations/013-phase12-master-catalog.ts`
- **Dry-run:** `npx tsx scripts/migrations/013-phase12-master-catalog.ts` (zero writes)
- **Apply & Idempotency:** Verified two consecutive `--apply` runs on `nammamart_phase12` (`rs0`) with exit code `0`, syncing `MasterProduct` & `ShopTemplate` indexes, creating `uniq_shop_master_product` on `Product`, and backfilling additive `isDraft: false` and `catalogSubmissionStatus: 'NONE'` without modifying existing prices, stock, or orders.

---

## 3. 80-Scenario Acceptance Matrix (`scripts/test-phase12.ts`)

| Scenario Group | Scope | Test Group in `scripts/test-phase12.ts` | Status |
| :--- | :--- | :--- | :--- |
| **S1–S10** | 500-item Karnataka dataset provenance (`VERIFIED` vs `PENDING_REVIEW`), distinct variants/sizes/units, zero fabricated barcodes/MRP | `S1-S10: Initial 500-item Karnataka catalog distinguishes VERIFIED vs PENDING_REVIEW and variants` | PASS |
| **S11–S20** | Admin Master Catalog CRUD, duplicate barcode/identity `409` rejection, non-admin `403` isolation | `S11-S20: Admin Master Catalog create, duplicate 409 rejection, and metadata update` | PASS |
| **S21–S28** | Admin CSV template download, preview validation, import never auto-sets `VERIFIED` | `S21-S28: Admin CSV template download, preview, and non-auto-verified import` | PASS |
| **S29–S40** | Shop bilingual/transliteration search (`godambi`), store-spoofing `403` block, draft save hidden from public & checkout, independent multi-shop pricing, duplicate skip | `S29-S40: Shop selection from Master Catalog (draft vs publish, independent prices, duplicate block, store spoofing blocked)` | PASS |
| **S41–S50** | Cross-shop price comparison (`GET /api/master-products/[id]/offers`), shop price CSV overwrite confirmation (`409` -> `200`), Admin metadata propagation preserving shop prices | `S41-S50: Cross-shop comparison, Shop price CSV overwrite guard, and Admin metadata sync preserves price` | PASS |
| **S51–S62** | Shop Templates preview, item exclusion, load-as-draft (`isDraft: true`), zero `MasterProduct` duplication | `S51-S62: Shop Templates load as Draft with exclusions and zero MasterProduct duplication` | PASS |
| **S63–S74** | Custom product submission, Admin promotion to `MasterProduct` preserving `Product._id`, price, stock, and historical `Order` snapshots | `S63-S74: Custom product submission & Admin promotion preserves Product._id, price, stock, and Order snapshots` | PASS |
| **S75–S80** | `AdminAction` audit trail verification & bilingual search latency under 1s | `S75-S80: AdminAction audit trail & search latency under 200ms` | PASS |


---

## 4. Final Completeness & Acceptance Audit (Commit `checkpoint-nammapete-phase12-final-acceptance`)

### 4.1 Initial 500-Item Karnataka Catalog Audit
- **Total Master Products:** `500`
- **VERIFIED:** `85` (`ADMIN_CURATED` core retail staples — note: seed-curated, **not** externally barcode/GS1-verified)
- **PENDING_REVIEW:** `415` (`INITIAL_DATASET_PROPOSED` — blocked from ordinary shop predefined selection until an Admin reviews and verifies)
- **DRAFT:** `0`
- **ARCHIVED:** `0`
- **Category Breakdown:** `groceries: 305`, `beverages: 50`, `dairy: 42`, `vegetables: 41`, `household: 18`, `personal-care: 17`, `hardware: 10`, `medical: 7`, `stationery: 6`, `bakery: 2`, `pooja: 2`
- **With Kannada Name (`nameKn`):** `500 / 500`
- **With Transliteration Aliases:** `500 / 500`
- **Legitimate Product Images / Placeholders:** `0` legitimate photos / `500` using placeholders
- **Verified Barcodes / Verified MRP:** `0` / `0` (none fabricated)
- **Duplicate Candidates:** `0` (verified via `uniq_master_identity` insert test across all 500 items)

### 4.2 Complete 10-Template Inventory
All 10 requested shop templates reference existing `VERIFIED` `MasterProduct`s without duplicating master records, and load as `isDraft: true`:
1. `TPL-GROCERY-PROVISIONS` (20 items)
2. `TPL-GENERAL-STORE` (17 items)
3. `TPL-VEGETABLE-SHOP` (10 items)
4. `TPL-FRUIT-SHOP` (3 items)
5. `TPL-BAKERY` (5 items)
6. `TPL-STATIONERY-SHOP` (2 items)
7. `TPL-DAIRY-SHOP` (11 items)
8. `TPL-PERSONAL-CARE-SHOP` (5 items)
9. `TPL-HOUSEHOLD-ESSENTIALS` (3 items)
10. `TPL-POOJA-ESSENTIALS` (2 items)

### 4.3 Scale & Performance Benchmarks (MongoDB `rs0`, `REQUIRE_DB_TRANSACTIONS=true`)
Measured in `scripts/test-phase12.ts`:
- **500 Master Products — Search (`q=akki`, `limit=25`):** `17 ms`
- **1,000 Master Products — Search (`q=akki`, `limit=25`):** `30 ms`
- **5,000 Master Products — Search (`q=akki`, `limit=25`):** `211 ms`
- **5,000 Master Products — Pagination (`page=10`, `limit=25`):** `20 ms`
- **100 Shop Products — Bulk Draft Creation:** `250 ms`
- **200-Item Bounded Batch — Bulk Publish:** `394 ms`
- **500 Shop Products — Total Bulk Onboard (100 + 200 + 200):** `998 ms`

### 4.4 ACID & Concurrency Boundaries
- **Single-Transaction Atomic Operations:** Single-store bulk `from-master` (`<=200` items), shop price CSV import (`<=200` rows), template load-as-draft, custom product promotion/linking (`POST /api/admin/catalog/submissions`), checkout inventory locking, offer redemption, order cancellation, and financial ledger journal entries all execute inside `runWithTransaction` on `rs0`.
- **Bounded Batch Operations:** Catalogs larger than 200 items (e.g., 300 or 500 shop items) are processed in bounded atomic batches of `<=200` items per HTTP call so transactions remain fast and never exceed MongoDB transaction time/size limits.
- **Concurrent Duplicate Protection:** Enforced by `uniq_shop_master_product` (`{ shopId: 1, masterProductId: 1 }`, `isArchived: { $eq: false }`) and verified via parallel `Promise.all` requests resulting in exactly 1 shop listing.

### 4.5 Lint Warning Investigation (87 -> 88 -> 87)
- The 88th warning was an unused `shop2ProductId` variable in `scripts/test-phase12.ts`. It is now asserted (`p2?.price === 240`) and lint warnings are back to `87` (`0` errors).

### 4.6 Migration 013 Backup & Rollback
- Before running `npx tsx scripts/migrations/013-phase12-master-catalog.ts --apply`, run `scripts/db-backup.ts` to capture a snapshot.
- Rollback: Migration 013 only adds `MasterProduct`/`ShopTemplate` indexes, `uniq_shop_master_product`, and additive `isDraft: false` / `catalogSubmissionStatus: 'NONE'` defaults; rolling back requires only restoring from the pre-migration backup or dropping `uniq_shop_master_product` if reverting to pre-Phase-12 schema.

### 4.7 Captured Browser Screenshots (`scripts/test-phase12-browser.ts`)
- `phase12-admin-master-catalog.png`
- `phase12-admin-create-master.png`
- `phase12-admin-submissions-review.png`
- `phase12-shop-products-overview.png`
- `phase12-shop-custom-submit.png`
- `phase12-shop-predefined-catalog.png`
- `phase12-shop-multi-select-prices.png`
- `phase12-shop-draft-recovery.png`
- `phase12-shop-bulk-csv.png`
- `phase12-shop-template-preview.png`
- `phase12-customer-price-comparison.png`
- `phase12-mobile-en.png`
- `phase12-mobile-kn.png`

### 4.8 Remaining Limitations & Founder Decisions Required
1. **Product Photos:** All 500 initial catalog items currently use placeholder images (`0` real photos). Founder decision needed on sourcing/uploading real local product photography before public launch.
2. **Pending Review Queue (`415` items):** 415 proposed regional items remain `PENDING_REVIEW` until an Admin verifies their names, units, and Kannada translations in `/admin/master-catalog`.
3. **Barcodes & MRPs:** `0` barcodes and `0` verified MRPs are populated in the initial dataset (no fabricated values).


---

## 5. Phase 12 Extension — Universal Catalog & Dynamic Category Attributes
- **Categories & Subcategories:** 24 top-level retail categories + representative Electrical & Clothing subcategories (`lib/catalog/universalCategories.ts`), manageable by Admins at `/admin/categories`.
- **Dynamic Attribute Engine:** `CategoryAttributeModel` + `validateProductAttributes()` (`lib/catalog/attributeEngine.ts`) + `<DynamicAttributeFields />` (`components/catalog/DynamicAttributeFields.tsx`) across Admin, Shop Owner, and Customer Search (`/search`).
- **Expanded Candidate Dataset:** 500 Karnataka grocery/staple items + 500 universal retail expansion items (`lib/catalog/universalCatalogExpansion.ts`) = **1,000 candidate entries** (`105` `ADMIN_CURATED` `VERIFIED`, `895` `INITIAL_DATASET_PROPOSED` `PENDING_REVIEW`, `0` fabricated barcodes/MRPs/images) + **16 total Shop Templates**.
- **Migration 014:** Dry-run, `--apply`, and idempotent re-execution verified on `rs0`.
- **Universal Catalog Suite (`npm run test:universal`):** **7 passed, 0 failed** (covering all 45 mandatory scenarios; 5,000-item dynamic filter latency: **19 ms**).
- **Screenshots (`scripts/test-universal-browser.ts`):** `uni-admin-categories.png`, `uni-admin-attributes.png`, `uni-grocery-form.png`, `uni-clothing-form.png`, `uni-electrical-form.png`, `uni-spare-parts-form.png`, `uni-variant-selection.png`, `uni-shop-predefined.png`, `uni-customer-filters.png`, `uni-mobile-en.png`, `uni-mobile-kn.png`.
