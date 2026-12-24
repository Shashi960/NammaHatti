# NammaPete — Universal Master Product Catalog

## Architecture
- **Create once, sell across multiple shops:** `MasterProduct` holds shared bilingual metadata (`nameEn`, `nameKn`, `descriptionEn`, `descriptionKn`, `brand`, `categoryId`, `subcategory`, `unit`, `attributes`, `images`, `searchAliases`, `transliterationAliases`).
- **Verification Separation:** Only `VERIFIED` master products appear in `GET /api/business/master-catalog` and shop templates. `PENDING_REVIEW` and `DRAFT` items remain isolated until Admin review in `/admin/master-catalog`.
- **Initial Candidate Dataset (~1,000 entries):**
  - 500 Karnataka grocery & daily-use items (`lib/catalog/initialKarnatakaCatalog.ts`: `85` `ADMIN_CURATED` `VERIFIED`, `415` `INITIAL_DATASET_PROPOSED` `PENDING_REVIEW`).
  - 500 Universal retail expansion items (`lib/catalog/universalCatalogExpansion.ts`: `20` `ADMIN_CURATED` `VERIFIED` across Electrical, Hardware, Mobile Accessories, Clothing, Footwear, Automobile Spares; `480` `INITIAL_DATASET_PROPOSED` `PENDING_REVIEW`).
  - `0` fabricated barcodes, `0` fabricated MRPs, `0` fabricated product photos (all use placeholders until verified imagery is uploaded).
