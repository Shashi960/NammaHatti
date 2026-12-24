# NammaPete — Dynamic Category & Attribute Engine

## Overview
NammaPete uses a database-driven `Category` (`models/Category.ts`) and `CategoryAttribute` (`models/CategoryAttribute.ts`) architecture so administrators can add new retail categories, subcategories, and category-specific attributes without code changes, new database models, or new product APIs.

## Supported Categories (24 Top-Level + Subcategories)
`groceries`, `vegetables`, `fruits`, `bakery`, `dairy`, `beverages`, `stationery`, `personal-care`, `household`, `pooja`, `hardware`, `electrical` (Lighting, Switches, Wiring, Fans, Extension Boards), `plumbing`, `mobile-accessories`, `electronics`, `clothing` (Men's, Women's, Children's, Traditional), `footwear`, `automobile`, `agriculture`, `kitchenware`, `home-furnishings`, `toys`, `sports`, `general`.

## Attribute Types & Server Validation (`lib/catalog/attributeEngine.ts`)
Supported `dataType`s: `short_text`, `long_text`, `integer`, `decimal`, `boolean`, `single_select`, `multi_select`, `measurement`, `date`.
- Stable `attributeKey` identifiers (`^[a-z][a-z0-9_]{1,48}$`) are stored in MongoDB; English (`labelEn`) and Kannada (`labelKn`) labels are presentation metadata.
- Server validation rejects operator injection (`$...` keys), invalid data types, out-of-range numbers, invalid `allowedValues`, disallowed measurement units, and missing required fields.

## Safe Evolution Policy
- **Label / Order updates:** Never alter `attributeKey` or product identity.
- **Deactivation (`isActive: false`):** Hides the field from new forms while preserving historical attribute values on existing `MasterProduct` and `Product` records.
- **Data type changes:** Blocked in-place (`409 Conflict`); admins must deactivate the old attribute and create a new `attributeKey`.
- **Circular hierarchies:** Blocked in `POST/PATCH /api/admin/categories`.
- **Category deletion:** Blocked (`409 Conflict`) if referenced by `MasterProduct`, `Product`, or child categories.
