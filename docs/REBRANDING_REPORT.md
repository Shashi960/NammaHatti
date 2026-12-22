# NammaPete — Rebranding Transition Report (WayBasket → NammaPete)

**Branch:** `feat/nammapete-rebrand` (branched from `checkpoint-pilot-ready` at `367e7af`)

---

## 1. Scope & Backward Compatibility Guarantees
- Renamed all customer-facing, business-facing, partner-facing, admin-facing, PWA, SEO, legal draft, and printable label surfaces from **WayBasket / LocalMesh** to **NammaPete (ನಮ್ಮ ಪೇಟೆ)**.
- **Preserved unchanged:** MongoDB database name (`localmesh`) and collections, Mongoose models, API routes, session cookie names, JWT claims, environment variable names, historical migrations, storage keys, historical `WB-XXXXX` checkout references, and `waybasket:pkg:` QR payloads (with `nammapete:pkg:` also accepted on scan/lookup).

## 2. Retained Internal Legacy References (By Design)
| Location | Reference Retained | Reason |
| :--- | :--- | :--- |
| `lib/packageLabels.ts` | `waybasket:pkg:<packageId>` | Preserves backward compatibility with existing printed QR labels and Phase 7 QR tests |
| `app/api/health/live/route.ts` | `service: 'waybasket'` | Preserves healthcheck/monitoring compatibility |
| `context/BusinessStoreContext.tsx` | `waybasket_selected_store_id` | Preserves existing browser store-selection state |
| `lib/config.ts` / `services/MapService.ts` | Internal `globalThis` / dev fallback keys | Internal runtime identifiers; zero user-facing impact |
| `package.json` | `"name": "localmesh"` | Internal package identifier |
| `scripts/migrations/*`, `docs/TIER1_ACCEPTANCE_REPORT.md`, `docs/SECURITY_AUDIT.md`, `docs/FINAL_ACCEPTANCE_REPORT.md` | Historical `WayBasket` / `LocalMesh` mentions | Preserved as immutable historical engineering records |

## 3. Proposed Change Requiring Founder Approval
- Migrating newly generated public order references from `WB-XXXXX` to `NP-XXXXX` is documented in `docs/FOUNDER_DECISIONS_REQUIRED.md` and has **not** been activated pending founder sign-off.
