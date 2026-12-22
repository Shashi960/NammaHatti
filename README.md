# NammaPete (ನಮ್ಮ ಪೇಟೆ) — Geographically Dynamic Local-Commerce & Route-Pooled Delivery Platform

> **Local Shops. Local Journeys. Local Connections.**  
> **ನಮ್ಮ ಊರು, ನಮ್ಮ ಅಂಗಡಿ, ನಮ್ಮ ಪೇಟೆ.**  
> NammaPete (formerly WayBasket) empowers local neighbourhood merchants, customers, and verified everyday commuters acting as delivery partners by pooling compatible orders across local shops along existing travel routes.

---

## 🌟 Key Differentiators & Product Concept

Unlike on-demand quick-commerce platforms that deploy dedicated delivery riders for single small orders (causing congestion and unsustainable unit economics), **NammaPete groups compatible orders across multiple local shops along the exact commute path of verified delivery partners**.

- **Route First, Not Dedicated Riders**: Orders are matched to travellers already journeying from Location A to Location B.
- **Geographically Dynamic**: Zero hard-coded cities, towns, or routes. The platform natively functions across any village, town, city, district, or state using MongoDB `2dsphere` GeoJSON indexes and coordinate geometry.
- **Strict Privacy Architecture**: Zero storage of raw identity documents or full residential addresses. Travellers are verified via locality centroids with an enforced 5 km default and a strict 7 km hard cap.
- **Resilient Map Abstraction**: Primary Google Maps JavaScript API with an automatic, crash-proof Haversine formula and SVG coordinate viewer fallback when API credentials are absent.
- **Tamper-Proof Handoff**: Strict state-machine progression governed by a cryptographically generated 6-digit Delivery OTP known only to the customer.

---

## 🏗️ Architecture & Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js 14.2 (App Router), React 18, Tailwind CSS, Lucide Icons, Recharts |
| **Backend & APIs** | Next.js Serverless Route Handlers, Edge-ready middleware |
| **Database** | MongoDB 6+ / Mongoose 8 (`2dsphere` geospatial indexing, text search) |
| **Authentication & RBAC** | `jose` (JWT in HTTP-only cookies), `bcryptjs` password hashing |
| **Maps & Routing** | Google Maps Platform (Places, Geocoding, Directions) + Haversine SVG Fallback |
| **Verification & Privacy** | `KYCService` abstraction (MockKYC + DigiLocker ready), Locality Centroid Cap |

---

## 🚀 Quick Start Guide

### 1. Prerequisites
- **Node.js**: v18.17.0 or higher
- **MongoDB**: Local MongoDB instance running on `mongodb://localhost:27017` or MongoDB Atlas URI

### 2. Installation
```bash
# Clone and enter the repository
cd c:\NammaMart

# Install dependencies
npm install
```

### 3. Environment Configuration
Create or edit `.env.local` (see `.env.example`):
```env
MONGODB_URI=mongodb://127.0.0.1:27018/localmesh?replicaSet=rs0
REQUIRE_DB_TRANSACTIONS=true
JWT_SECRET=CHANGE_ME_TO_A_CRYPTOGRAPHIC_RANDOM_64_CHAR_SECRET
PIN_SECRET=CHANGE_ME_TO_A_SEPARATE_64_CHAR_PIN_SECRET
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=
GOOGLE_MAPS_API_KEY=
```
*(Note: If Google Maps API keys are empty, WayBasket automatically operates with OpenStreetMap/Leaflet & Haversine fallback estimates without crashing. `PIN_SECRET` must differ from `JWT_SECRET` in production).*

### 4. Seed Database
Populate 10 shops, 35+ products, 10 customers, 5 verified travellers, 22 realistic orders, and route pools:
```bash
npm run seed
```

### 5. Start Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Automated Testing

Execute the automated unit, Phase 1–7 HTTP security/functionality, Tier 1 acceptance, and Playwright E2E test suites under MongoDB `rs0` (`REQUIRE_DB_TRANSACTIONS=true`):
```bash
npm run test
npm run test:api
npm run test:phase2
npm run test:phase3
npm run test:phase4
npm run test:phase4b
npm run test:tier1
npm run test:phase5
npm run test:phase6
npm run test:phase7
npm run test:phase8
npm run test:phase9a
npm run test:phase9b
npm run test:phase9c
npm run test:browser
```

---

## 👥 Demo Walkthrough & User Roles

LocalMesh provides pre-seeded accounts for all four user roles. On the `/login` page, you can use the **1-Click Dev Quick-Fill** bar:

| Role | Email | Password | What to Experience |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@demo.local` | `demo1234` | Governance, audit logs, KYC approvals, dynamic fees |
| **Shop Merchant** | `shop@demo.local` | `demo1234` | Inventory, order preparation, mark ready for pickup |
| **Traveller** | `traveller@demo.local` | `demo1234` | Plan trip, match route pools, pickup checklist, OTP delivery handoff |
| **Customer** | `customer@demo.local` | `demo1234` | Multi-shop discovery, cart checkout, order tracking & OTP display |

For detailed step-by-step instructions, see [`docs/demo-guide.md`](file:///c:/NammaMart/docs/demo-guide.md).

---

## 📚 Complete Documentation Index

All core architectural decisions and subsystem guides are located in `/docs`:
- [Final Pilot Acceptance & Handover Report (Phase 9C)](file:///c:/NammaMart/docs/FINAL_ACCEPTANCE_REPORT.md)
- [Pilot Test Plan (Automated vs. Manual)](file:///c:/NammaMart/docs/PILOT_TEST_PLAN.md)
- [Manual Real-Device & Physical Checklist](file:///c:/NammaMart/docs/MANUAL_TEST_CHECKLIST.md)
- [Launch Blockers](file:///c:/NammaMart/docs/LAUNCH_BLOCKERS.md) & [Founder Decisions Required](file:///c:/NammaMart/docs/FOUNDER_DECISIONS_REQUIRED.md)
- [Operational Guides: Customer](file:///c:/NammaMart/docs/CUSTOMER_GUIDE.md) · [Shop](file:///c:/NammaMart/docs/SHOP_ONBOARDING_GUIDE.md) · [Partner](file:///c:/NammaMart/docs/PARTNER_ONBOARDING_GUIDE.md) · [Admin](file:///c:/NammaMart/docs/ADMIN_OPERATIONS_GUIDE.md) · [Incident Response](file:///c:/NammaMart/docs/INCIDENT_RESPONSE.md)
- [Recurring Commute Schedules (Phase 9B)](file:///c:/NammaMart/docs/RECURRING_COMMUTES.md)
- [Customer Product Requests (Phase 9B)](file:///c:/NammaMart/docs/PRODUCT_REQUESTS.md)
- [Notification Centre (Phase 9B)](file:///c:/NammaMart/docs/NOTIFICATIONS.md)
- [PWA & Offline Security Guide (Phase 9B)](file:///c:/NammaMart/docs/PWA_GUIDE.md)
- [English & Kannada Localization (Phase 9B)](file:///c:/NammaMart/docs/LOCALIZATION.md)
- [Production & Staging Deployment Guide (Phase 9A)](file:///c:/NammaMart/docs/PRODUCTION_DEPLOYMENT.md)
- [Environment Configuration Reference (Phase 9A)](file:///c:/NammaMart/docs/ENVIRONMENT_CONFIGURATION.md)
- [Database Backup, Replica Set & Recovery (Phase 9A)](file:///c:/NammaMart/docs/DATABASE_BACKUP_RESTORE.md)
- [Monitoring, Logging & Redaction (Phase 9A)](file:///c:/NammaMart/docs/MONITORING_AND_LOGGING.md)
- [Pilot Infrastructure Cost Estimate (Phase 9A)](file:///c:/NammaMart/docs/INFRASTRUCTURE_COSTS.md)
- [Pilot Launch Checklist & Known Blockers (Phase 9A)](file:///c:/NammaMart/docs/PILOT_LAUNCH_CHECKLIST.md)
- [Production Readiness & Pilot Gate Report](file:///c:/NammaMart/docs/PRODUCTION_READINESS_REPORT.md)
- [Automated Test & Verification Report](file:///c:/NammaMart/docs/TEST_REPORT.md)
- [Financial Ledger & Account Chart (Phase 8)](file:///c:/NammaMart/docs/FINANCIAL_LEDGER.md)
- [Pricing, Promotions, Urgent & Tips Rules (Phase 8)](file:///c:/NammaMart/docs/PRICING_RULES.md)
- [COD Reconciliation Workflow (Phase 8)](file:///c:/NammaMart/docs/COD_RECONCILIATION.md)
- [Partner & Shop Earnings Accounting (Phase 8)](file:///c:/NammaMart/docs/PARTNER_EARNINGS.md)
- [Manual Settlement Workflow (Phase 8)](file:///c:/NammaMart/docs/SETTLEMENT_WORKFLOW.md)
- [Operational Risk Monitoring (Phase 8)](file:///c:/NammaMart/docs/OPERATIONAL_RISK.md)
- [Order Identification & QR Labels (Phase 7)](file:///c:/NammaMart/docs/ORDER_IDENTIFICATION.md)
- [Package Custody Ledger & State Machine (Phase 7)](file:///c:/NammaMart/docs/PACKAGE_CUSTODY.md)
- [Dual PIN Security & Key Rotation (Phase 7)](file:///c:/NammaMart/docs/PIN_SECURITY.md)
- [Customer Marketplace Architecture (Phase 5)](file:///c:/NammaMart/docs/CUSTOMER_MARKETPLACE.md)
- [Geospatial Product Discovery & Benchmarks (Phase 5)](file:///c:/NammaMart/docs/PRODUCT_DISCOVERY.md)
- [Destination-Wise Pooling, Navigation & Live Tracking (Phase 6)](file:///c:/NammaMart/docs/DESTINATION_WISE_POOLING.md)
- [Corridor Route Matching Algorithm (Phase 6)](file:///c:/NammaMart/docs/ROUTE_MATCHING.md)
- [Admin Verification Workflow (Stage A & B)](file:///c:/NammaMart/docs/ADMIN_VERIFICATION_WORKFLOW.md)
- [Delivery Partner Onboarding & Endpoint Inventory (Stage B)](file:///c:/NammaMart/docs/DELIVERY_PARTNER_ONBOARDING.md)
- [Architecture & System Design](file:///c:/NammaMart/docs/architecture.md)
- [Deterministic Route Matching](file:///c:/NammaMart/docs/route-matching.md)
- [KYC & Locality Privacy System](file:///c:/NammaMart/docs/kyc-and-locality.md)
- [Order Lifecycle & State Machine](file:///c:/NammaMart/docs/order-workflow.md)
- [Geographic Location Architecture](file:///c:/NammaMart/docs/location-system.md)
- [Maps & Resilient Fallback](file:///c:/NammaMart/docs/google-maps.md)
- [Database Models & Indexes](file:///c:/NammaMart/docs/database.md)
- [Security, RBAC & Privacy](file:///c:/NammaMart/docs/security.md)
- [Business Model & Pricing Engine](file:///c:/NammaMart/docs/business-model.md)
- [API Reference](file:///c:/NammaMart/docs/api.md)
- [Testing & Quality Assurance](file:///c:/NammaMart/docs/testing.md)
- [Demo Guide & Walkthrough Script](file:///c:/NammaMart/docs/demo-guide.md)
- [Deployment Guide](file:///c:/NammaMart/docs/deployment.md)
- [Future Product Roadmap](file:///c:/NammaMart/docs/future-roadmap.md)
