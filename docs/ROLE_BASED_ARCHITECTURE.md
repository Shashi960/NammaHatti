# WayBasket — Role-Based Architecture (Phase 2)

**Updated:** 2026-12-21  
**Branch:** `feat/waybasket-tier1`

WayBasket separates **four distinct operational workspaces** onto one modular monolith backend (`app/`, `components/shells/`, `lib/`). Users never share cross-role UI chrome, and authorization is enforced on **both** Next.js Server Component layouts (`requirePageRole`) and API routes (`getAuthenticatedSession` + `activeRole` + database account-status checks).

---

## 1. The Four Role Interfaces

| Role (`activeRole`) | Brand Label | Workspace Prefix | Primary Navigation (`components/shells/*`) |
| :--- | :--- | :--- | :--- |
| `CUSTOMER` | **WayBasket** | `/customer/*` | Home, Categories, Shops, Search, Cart, My Orders, Profile, Support |
| `SHOP` | **WayBasket Business** | `/business/*` | Dashboard, My Stores, Add New Store, Store Details, Edit Store, Products, Inventory, Orders, Settings, Notifications, Support (plus header Store Switcher) |
| `TRAVELLER` | **WayBasket Partner** | `/partner/*` | Home, Available Routes, My Trips, Active Deliveries, Delivery History, Earnings, Verification, Profile, Support |
| `ADMIN` | **WayBasket Admin** | `/admin/*` | Dashboard, Shops, Commuters, Verification, Orders, Route Pools, Disputes, Audit Logs, Settings |

### Isolation & UX Guarantees
- **Business (`/business/*`):** Excludes customer shopping carts, consumer delivery-location pickers, and checkout controls.
- **Partner (`/partner/*`):** Mobile-first layout with bottom navigation for active routes/deliveries and KYC/locality verification status banner (`PENDING` / `VERIFIED` / `REJECTED` / `SUSPENDED`), without shopping UI.
- **Admin (`/admin/*`):** Desktop-first management sidebar (`Platform Operations`), responsive on smaller screens. Isolated from marketplace role switching.
- **Public Storefront Chrome (`PublicStorefrontChrome`):** Renders customer storefront header/footer on public routes (`/`, `/login`, `/register`, `/help`, `/notifications`), hidden inside `/customer/*`, `/business/*`, `/partner/*`, and `/admin/*` so each shell owns its own chrome exclusively.

---

## 2. Multi-Role Authentication & Role Switching

- **Schema (`models/User.ts` & `models/Shop.ts`):**
  - `roles: UserRole[]` — database-authoritative list of legitimate roles on the account.
  - `activeRole: UserRole` — currently active workspace role, resolved per request from the database (`lib/auth.ts` -> `getAuthenticatedSession()`).
  - **Multi-Store Ownership (Phase 3):** `Shop.ownerId` is the sole authoritative ownership key. Operational reliance on `User.shopId` and `JWT.shopId` has been removed; legacy JWTs carrying `shopId` continue authenticating for active users without granting cross-store elevation.
  - **Role Applications (`POST /api/auth/apply-role`):** Customer accounts can apply to Become a Shop Owner (creating a `PENDING` store + adding `'SHOP'`) or Become a Delivery Partner (starting `PENDING` KYC/locality + adding `'TRAVELLER'`). Verification gates remain enforced server-side.
- **Post-Login Redirects (`lib/redirects.ts`):**
  - `CUSTOMER` -> `/customer/home`
  - `SHOP` -> `/business/dashboard`
  - `TRAVELLER` -> `/partner/home`
  - `ADMIN` -> `/admin/dashboard`
- **Role Switching (`POST /api/auth/switch-role` + `components/shells/RoleSwitcher.tsx`):**
  - Only marketplace roles (`CUSTOMER`, `SHOP`, `TRAVELLER`) present in the authenticated user's database `roles[]` array are eligible.
  - Selecting `ADMIN` via `switch-role`, `/api/auth/register`, or modified request payloads is strictly rejected (`403`).
  - Suspended (`SUSPENDED`) or non-active accounts are blocked immediately on the server (`403`).
  - Successful switching updates `activeRole` in MongoDB, increments `tokenVersion` to invalidate prior session tokens, and reissues a signed HTTP-only session cookie.
  - `RoleSwitcher` renders in `CustomerShell`, `BusinessShell`, and `PartnerShell` headers **only when the user holds > 1 marketplace role**. It never renders in `AdminShell`.

---

## 3. Server-Side Guards & API Boundaries

- **Server Page Guards (`lib/serverPageAuth.ts`):**
  - Every `/customer/layout.tsx`, `/business/layout.tsx`, `/partner/layout.tsx`, `/admin/layout.tsx`, and legacy `/shop/*`, `/traveller/*` page calls `requirePageRole(allowedRoles, currentPath)`.
  - Unauthenticated requests redirect server-side to `/login?redirect=<relativePath>`.
  - Authenticated users whose `activeRole` does not match the target workspace receive `<RoleAccessDenied>` (with a safe link back to their active dashboard) rather than rendering protected workspace content.
- **API Authorization:**
  - `GET /api/business/dashboard` requires `activeRole === 'SHOP'`.
  - `GET /api/partner/dashboard` requires `activeRole === 'TRAVELLER'`.
  - `/api/traveller/*` endpoints require `activeRole === 'TRAVELLER'`.
  - `/api/admin/*` endpoints require `activeRole === 'ADMIN'`.
  - `/api/orders`, `/api/shops`, `/api/products`, `/api/notifications`, `/api/reviews`, `/api/reports` enforce database-resolved `activeRole` and resource ownership.

---

## 4. Legacy URL Redirect Mapping & Open-Redirect Protection

All legacy single-role URLs are server-guarded (`requirePageRole`) before issuing redirects, preserving dynamic `[id]` route params and safe query parameters:

| Legacy URL | Target Workspace URL | Unauthorized Handling |
| :--- | :--- | :--- |
| `/shop/dashboard` | `/business/dashboard` | Login redirect or `<RoleAccessDenied>` |
| `/shop/setup` | `/business/shop-details` | Login redirect or `<RoleAccessDenied>` |
| `/shop/settings` | `/business/settings` | Login redirect or `<RoleAccessDenied>` |
| `/shop/products` | `/business/products` | Login redirect or `<RoleAccessDenied>` |
| `/traveller` | `/partner/home` | Login redirect or `<RoleAccessDenied>` |
| `/traveller/dashboard` | `/partner/home` | Login redirect or `<RoleAccessDenied>` |
| `/traveller/verification` | `/partner/verification` | Login redirect or `<RoleAccessDenied>` |
| `/traveller/trips/new` | `/partner/trips/new` | Login redirect or `<RoleAccessDenied>` |
| `/traveller/trips/[id]/matches` | `/partner/trips/[id]/matches` | Login redirect or `<RoleAccessDenied>` |
| `/traveller/route-pools/[id]` | `/partner/route-pools/[id]` | Login redirect or `<RoleAccessDenied>` |
| `/customer/dashboard` | `/customer/home` | Login redirect or `<RoleAccessDenied>` |

### Open-Redirect Prevention (`sanitizeRelativeRedirect` in `lib/redirects.ts`)
Post-login and `requirePageRole` redirects accept a `redirect` query parameter **only** when it starts with a single `/` and does not begin with `//`, `/\`, contain protocol schemes, or contain control characters. External URLs such as `https://evil.example`, `//evil.example`, or `javascript:alert(1)` are stripped and replaced with the user's authoritative role dashboard path.
