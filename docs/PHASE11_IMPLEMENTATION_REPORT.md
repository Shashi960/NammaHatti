# NammaPete (ನಮ್ಮ ಪೇಟೆ) — Phase 11 Implementation Report & Feature Inventory

## 1. Initial Feature Inventory (Mandatory Audit)

| Capability | Audit Status | Existing Assets | Phase 11 Action |
|---|---|---|---|
| Product search & `$geoNear` | **Already Implemented** | `app/api/products/route.ts`, `models/Product.ts` | Extend with bilingual (`nameKn`), `searchAliases`, `transliterationAliases`, `variant`, and shop-scoped UI search |
| Shop-specific product filtering | **Partially Implemented** | `GET /api/products?shopId=...` | Add prominent shop-scoped search bar, category/sort controls, empty-state Request Product CTA on `app/shops/[id]/page.tsx` |
| Bilingual product catalog | **Missing** | `ProductSchema` has English `name` only | Add `nameEn`, `nameKn`, `descriptionEn`, `descriptionKn`, `searchAliases`, `transliterationAliases`, `variant`, `barcode`, `masterProductId` + `lib/bilingualSearch.ts` |
| Admin-assisted catalog management | **Missing** | `AdminActionModel`, `ShopModel` | Add `/api/admin/catalog` + `/admin/catalog` with shop-authorized price/stock guard, audit log & shop notification |
| Bulk product CSV upload | **Missing** | None | Add `/api/business/products/bulk` (template download, preview, duplicate/error reporting, formula-injection guard, idempotent import) |
| Unavailable product requests & shop offers | **Already Implemented** | `models/ProductRequest.ts`, `/api/product-requests/*`, `/customer/requests`, `/business/requests` | Integrate directly into empty search & shop search results; add 48h configurable expiry & category/area shop notifications |
| Regional interactive map | **Partially Implemented** | `OsmLeafletMap.tsx`, `ShopMap.tsx`, `LocationPicker.tsx`, `MapService.ts` | Extend `ShopMap` / `/shops` map view with custom verified NammaPete shop markers, category filters, and OpenStreetMap attribution |
| Custom shop GPS registration | **Partially Implemented** | `Shop.location`, `LocationPicker.tsx` | Add shop GPS capture + accuracy + confirmation timestamp + `nameKn` + entrance photo + manual map pin on `/business/stores/new` |
| Shop-created offers & discounts | **Missing** | `BusinessRules` platform promos only | Add `ShopOffer` & `OfferRedemption` models, `DRAFT→SCHEDULED→ACTIVE→EXPIRED/PAUSED/CANCELLED/EXHAUSTED` lifecycle, PricingService integration, ACID checkout redemption, `/business/offers`, `/customer/offers` |
| Smart notifications & automatic expiry | **Partially Implemented** | `NotificationModel`, `NotificationService.ts` | Add `expiresAt`, `priority`, `actionUrl`, `category`, `status`, audience announcements + `AnnouncementRead`, background expiry cleanup, opt-out preferences |
| Favorite shops | **Missing** | None | Add `FavoriteShop` model + `/api/customer/favorites` + Follow/Unfollow button + `/customer/favorites` |
| Quick reorder | **Missing** | `/orders/[id]` | Add Reorder button on completed orders that revalidates live stock/price/shop status/serviceability into cart |
| Shop opening hours & temp closure | **Partially Implemented** | `openingTime`, `closingTime` strings on `Shop` | Add `weeklyDaysOpen`, `isTemporarilyClosed`, `closureReason`, `acceptingOrders`, holiday hours & checkout enforcement |
| Low-stock notifications | **Missing** | `Product.stock` | Add `lowStockThreshold` + `lastLowStockAlertAt` anti-spam alert on stock decrement |
| Product demand analytics | **Missing** | `ProductRequestModel` | Add `SearchDemandLog` + `/api/analytics/demand` (privacy-safe aggregated shop/admin demand) |
| Simplified role navigation | **Partially Implemented** | `RoleSwitcher`, `CustomerShell`, `BusinessShell`, `PartnerShell`, `AdminShell` | Add role-targeted login entry points & last-role memory on `/login` |
| WhatsApp support links | **Partially Implemented** | `BusinessRules.supportPhone/Email` | Add admin-configurable `whatsappSupportLinks` (`customer`, `business`, `partner`, `community`) with strict sanitization (no PINs/addresses) |
| Master catalog compatibility | **Missing** | `ProductSchema` | Add optional `masterProductId`, `barcode` without migrating existing catalog |
| Database migration | **Requires Migration** | `001`–`011` | Add `scripts/migrations/012-phase11-local-commerce.ts` |

## 2. Deferred Features (Out of Scope for Phase 11)
- Complete POS billing software & physical shop billing integration
- Native Android/iOS apps or separate per-role backends
- Barcode scanning & mandatory master catalog migration
- Independent regional map tile hosting, paid translation APIs, paid SMS/WhatsApp APIs, automated banking settlements, AI demand forecasting
