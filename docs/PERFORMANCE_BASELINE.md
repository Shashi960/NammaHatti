# NammaPete — Performance Baseline & Optimization Report

## Optimizations Implemented (Phase 10 Stage C)
1. **Order Compound Indexes (`models/Order.ts`):** Added `{ customerId: 1, createdAt: -1 }`, `{ shopId: 1, orderStatus: 1, createdAt: -1 }`, and `{ travellerId: 1, orderStatus: 1, createdAt: -1 }` for customer order history, shop fulfilment dashboards, and partner delivery queues.
2. **Database-Level Geospatial & Bounded Queries:** `Product` & `Shop` discovery uses `$geoNear` + compound `{ isArchived, availability, categoryId, price }` indexes before pagination.
3. **Synthetic Load Results (`npm run test:performance`):** Measured locally on Windows 11 + MongoDB `rs0` (port `27018`) + Next.js production server (`127.0.0.1:3110`):
   - `concurrency=10`: `total=174ms`, `p50=166ms`, `p95=171ms`, `p99=171ms`, `errors=0`
   - `concurrency=25`: `total=179ms`, `p50=168ms`, `p95=174ms`, `p99=175ms`, `errors=0`
   - `concurrency=50`: `total=315ms`, `p50=298ms`, `p95=308ms`, `p99=312ms`, `errors=0`
   *(Local synthetic results do not represent production Internet or Flipkart-scale capacity.)*
