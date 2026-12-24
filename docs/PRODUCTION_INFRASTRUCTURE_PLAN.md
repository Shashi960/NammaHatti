# NammaPete — Affordable Production Infrastructure Plan

## 1. Architecture Requirements (Non-Negotiable)
- **Next.js 16 + Node.js runtime** (no sleeping serverless cold-breaks for workers).
- **MongoDB Replica Set (`rs0`)** with multi-document ACID transactions (`REQUIRE_DB_TRANSACTIONS=true`), `2dsphere` geospatial indexes, and partial unique indexes.
- **Redis** for shared multi-instance rate limiting (`RATE_LIMIT_DRIVER=redis`, `RATE_LIMIT_FAIL_CLOSED=true`).
- **S3-compatible Object Storage (Cloudflare R2)** for public product images and private verification assets.
- **Continuous Background Worker (`scripts/pilot-worker.ts`)** for 20-minute pickup reservation expiry, offer schedule transitions, and expired notification cleanup.
- **HTTPS + Automated Encrypted Backups (`scripts/db-backup.ts`)**.

## 2. Option Comparison

| Component | Option A: VPS-Based Single-Region (Recommended for ₹2,000–₹3,000/mo Pilot) | Option B: Fully Managed Cloud Stack |
| :--- | :--- | :--- |
| **App + Worker + Redis + MongoDB `rs0`** | **Hetzner CX32 (4 vCPU, 8 GB RAM, 80 GB NVMe, 20 TB traffic)** or **DigitalOcean Basic 4GB/8GB Droplet** running Next.js + PM2 (`pilot-worker.ts`) + Redis + MongoDB `rs0` (single-node replica set with WiredTiger journaling & daily off-site encrypted R2 backups) | **Vercel Pro / Render Starter** (App + Background Worker) + **MongoDB Atlas M10** (minimum dedicated tier for full replica-set reliability & VPC peering; M0/M2/M5 shared tiers have connection/op-time/command limits unsuitable for production transactions) + **Upstash Redis** |
| **Object Storage** | Cloudflare R2 (10 GB/mo free, zero egress fees) | Cloudflare R2 (10 GB/mo free) |
| **DNS & TLS** | Cloudflare DNS + Caddy/Nginx Let's Encrypt HTTPS | Cloudflare DNS + Platform TLS |
| **Est. Monthly Cost** | **~₹1,200 – ₹2,400 / month** (incl. domain amortized + off-site R2 backups) | **~₹6,500 – ₹9,500 / month** (Atlas M10 alone is ~$57/mo ≈ ₹4,800+ before GST) |
| **Transaction Guarantees** | Full `rs0` ACID transactions + zero network hop latency | Full `rs0` ACID transactions on Atlas M10+ |
| **Upgrade Path** | Move MongoDB to managed Atlas M10+ and add 2nd app node behind Cloudflare Load Balancer when pilot exceeds 50 shops | Horizontal auto-scaling |

## 3. MongoDB Compatibility Verification
- **Compatible:** Self-managed MongoDB 8.x `rs0` on VPS (tested in this repo), MongoDB Atlas **M10+** dedicated cluster.
- **Incompatible / Not Recommended for Production:** MongoDB Atlas **M0** (500-op/sec / 100-connection cap, no guaranteed SLA, 60-sec transaction limit under shared noisy neighbors) and standalone `mongod` without `--replSet rs0` (rejects `runWithTransaction` when `REQUIRE_DB_TRANSACTIONS=true`).
