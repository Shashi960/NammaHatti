# NammaPete — Shop Onboarding Guide (Honnavara–Gunavante Pilot)

## Step-by-Step Shop Onboarding
1. **Registration & Verification:** Shop owner registers on `/register`, applies to become a shop owner on `/business/stores/new`, enters business name, category, verified phone, landmark, opening/closing hours, and pins accurate GPS/map coordinates. Admin approves the store on `/admin/verification`.
2. **Select Predefined Products (`/business/products`):**
   - Click **Load Shop Template** for your shop type (e.g. `TPL-GROCERY-PROVISIONS`, `TPL-ELECTRICAL-SHOP`, `TPL-CLOTHING-SHOP`) and uncheck items you do not sell.
   - Or click **Select from Predefined Catalog (ಪೂರ್ವನಿರ್ಧರಿತ ಪಟ್ಟಿ)** and search in English, Kannada, or transliteration (`akki`, `bella`, `uppu`) across pages.
3. **Enter Selling Prices & Stock:** Save unfinished work as **Draft**, or fill prices & stock directly / via **Bulk Upload CSV** (`Download Drafts Price CSV` -> fill `sellingPriceRupees` & `stock` -> `Preview CSV` -> `Import & Publish Prices`).
4. **Missing Products:** Click **Add New Product** -> save -> click **Submit to Master** for Admin review.
5. **Daily Inventory Maintenance:** Update stock numbers inline after walk-in sales (setting `0` marks `OUT_OF_STOCK`), or toggle temporary store closure in `/business/settings` during holidays/breaks.
