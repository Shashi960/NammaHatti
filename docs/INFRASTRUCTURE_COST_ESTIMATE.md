# NammaPete — Infrastructure Cost Estimate (Pilot Target: ₹2,000–₹3,000/month)

> **Note:** Prices below are planning estimates (USD converted at ~₹85/USD; 18% GST applies to Indian billing / reverse-charge where applicable). Do not purchase or provision until founder approval.

## Recommended Pilot Stack (VPS + Cloudflare R2)
| Item | Provider / Spec | Monthly (INR) | Annual (INR) | Limits & Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Domain (`.in` / `.com`)** | Cloudflare / Porkbun | ~₹85 | ~₹1,000 | Renews annually |
| **VPS Compute** | 4 vCPU, 8 GB RAM, 80 GB NVMe SSD | ~₹1,400 – ₹2,100 | ~₹16,800 – ₹25,200 | Runs Next.js, `pilot-worker.ts`, Redis, MongoDB `rs0` |
| **Object Storage + Backups** | Cloudflare R2 (10 GB free, $0.015/GB-mo after) | ₹0 – ₹150 | ₹0 – ₹1,800 | Zero egress fees; stores product photos & encrypted `WBENC1` backups |
| **DNS & SSL** | Cloudflare Free + Let's Encrypt | ₹0 | ₹0 | HTTPS enforced |
| **Total Estimated Pilot Cost** | — | **~₹1,485 – ₹2,335 / mo** | **~₹17,800 – ₹28,000 / yr** | Within ₹2,000–₹3,000/mo target |

## Fully Managed Alternative (For Post-Pilot Scale)
- **MongoDB Atlas M10:** ~₹4,850/mo ($57/mo)
- **Managed App + Worker + Redis:** ~₹2,000–₹3,500/mo
- **Total Managed:** ~₹7,000–₹8,500/mo (exceeds pilot budget; recommended once order volume justifies multi-node managed DB).
