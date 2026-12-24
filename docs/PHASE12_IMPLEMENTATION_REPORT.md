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
