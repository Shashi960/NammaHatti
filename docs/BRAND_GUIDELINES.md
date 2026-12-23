# NammaPete (ನಮ್ಮ ಪೇಟೆ) — Brand Guidelines

**Official Brand Name:** NammaPete  
**English Display Name:** Namma Pete  
**Kannada Display Name:** ನಮ್ಮ ಪೇಟೆ  
**Tagline (English):** Local Shops. Local Journeys. Local Connections.  
**Tagline (Kannada):** ನಮ್ಮ ಊರು, ನಮ್ಮ ಅಂಗಡಿ, ನಮ್ಮ ಪೇಟೆ.

---

## 1. Logo Assets (`public/brand/`)
All raster assets are derived proportionally from the founder-approved NammaPete artwork without modifying or distorting proportions.

| File | Purpose |
| :--- | :--- |
| `public/brand/nammapete-logo.png` | Full logo with Kannada & English wordmarks on warm cream (`#FFF8ED`) |
| `public/brand/nammapete-logo-transparent.png` | Full logo with transparent background |
| `public/brand/nammapete-icon.png` | Basket + route + pin emblem on transparent background |
| `public/brand/favicon.ico` | Multi-size browser favicon (`16x16`, `32x32`, `48x48`) |
| `public/brand/apple-touch-icon.png` | iOS home screen icon (`180x180`) |
| `public/brand/icon-192.png` | PWA icon (`192x192`) |
| `public/brand/icon-512.png` | PWA icon (`512x512`) |
| `public/brand/icon-maskable-512.png` | PWA maskable icon with safe-zone padding (`512x512`) |

---

## 2. Color Palette (`lib/brand.ts` & `tailwind.config.ts`)
| Token | Hex | Usage |
| :--- | :--- | :--- |
| Forest Green (Primary) | `#14532D` | Primary headers, primary buttons, brand emphasis |
| Forest Green Hover | `#106038` | Hover states, verified highlights |
| Coastal Teal (Secondary) | `#087F8C` | Business accents, secondary links, informational badges |
| Sunset Orange (Accent) | `#F97316` | Delivery partner accents, urgent highlights, update CTAs |
| Marigold Gold | `#F59E0B` | Warm logo highlights & rating accents |
| Warm Cream | `#FFF8ED` | Logo framing, warm surfaces, offline/placeholder backdrops |
| Primary Ink | `#17251D` | High-contrast body copy and dark headers |
| White | `#FFFFFF` | Cards, surfaces, text on dark surfaces |

---

## 3. Typography
- **Latin:** `Plus Jakarta Sans` (`--font-sans`)
- **Kannada:** `Noto Sans Kannada` (`--font-kannada`) for crisp Kannada Unicode rendering (`ನಮ್ಮ ಪೇಟೆ`, `ನಮ್ಮ ಪೇಟೆ ವ್ಯಾಪಾರ`, `ನಮ್ಮ ಪೇಟೆ ವಿತರಣಾ ಪಾಲುದಾರ`, `ನಮ್ಮ ಪೇಟೆ ನಿರ್ವಹಣೆ`).

---

## 4. Role Identities
| Role | English | Kannada |
| :--- | :--- | :--- |
| Customer | Namma Pete | ನಮ್ಮ ಪೇಟೆ |
| Business Owner | NammaPete Business | ನಮ್ಮ ಪೇಟೆ ವ್ಯಾಪಾರ |
| Delivery Partner | NammaPete Partner | ನಮ್ಮ ಪೇಟೆ ವಿತರಣಾ ಪಾಲುದಾರ |
| Administrator | NammaPete Admin | ನಮ್ಮ ಪೇಟೆ ನಿರ್ವಹಣೆ |

---

## 5. Public Order References & Backward Compatibility
- **New Public Checkout References:** `NP-XXXXX` (with store child codes `NP-XXXXX-01`, `NP-XXXXX-02`).
- **New QR Payloads:** `nammapete:pkg:<packageId>`.
- **Historical Compatibility:** All historical `WB-XXXXX` orders and `waybasket:pkg:<packageId>` QR labels remain valid and are never rewritten.
