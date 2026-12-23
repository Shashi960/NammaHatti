# NammaPete — Controlled Synthetic Load Test Report

- **Environment:** Isolated local MongoDB `rs0` (`127.0.0.1:27018`) + Next.js `16.5.0` production server (`next start`, `127.0.0.1:3110`).
- **Workloads Tested (`npm run test:performance`):** Concurrent `GET /api/products?limit=20` and `GET /api/shops?limit=20` at `concurrency=10`, `25`, and `50`, plus concurrent write races (`npm run test:concurrency`).
- **Scope Note:** Local synthetic measurements validate concurrency safety and local read latency; production Core Web Vitals (p75 field LCP/INP/CLS) and multi-instance throughput require staging infrastructure measurements before launch.
