# NammaPete — Order-Scoped Calling & Contact Privacy

- **Endpoint:** `GET /api/orders/[id]/contact?target=partner|customer|shop` (`Cache-Control: no-store`).
- **Permissions:**
  - `Customer -> Partner`: active delivery states (`TRAVELLER_ASSIGNED`, `PICKED_UP`, `OUT_FOR_DELIVERY`).
  - `Partner -> Customer`: strictly **after** verified physical pickup (`PICKED_UP`, `OUT_FOR_DELIVERY`); `403` pre-pickup.
  - `Partner <-> Shop`: strictly during `TRAVELLER_ASSIGNED`; `403` after pickup/completion/cancellation.
  - `Admin`: authorized with `AdminAction` audit log.
- **UI (`components/calling/OrderContactButton.tsx`):** Native `tel:<phone>` dialer link + copy-number fallback + privacy disclosure that ordinary calls reveal numbers. Architecture supports future masked-calling providers without changing authorization.
