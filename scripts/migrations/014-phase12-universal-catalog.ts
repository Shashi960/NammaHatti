/**
 * Migration 014: Phase 12 Extension — Universal Product Catalog & Dynamic Category Attributes
 * - Dry-run by default; pass --apply to upsert 24 universal categories + subcategories,
 *   seed CategoryAttribute definitions ($setOnInsert only), sync indexes, and apply additive defaults.
 * - Preserves all existing grocery products, custom products, orders, and financial records.
 */
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (m && !process.env[m[1].trim()]) {
        process.env[m[1].trim()] = m[2].trim();
      }
    }
  }
}

loadEnv();

async function main() {
  const apply = process.argv.includes('--apply');
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018/nammamart?replicaSet=rs0';
  await mongoose.connect(uri);

  const { CategoryModel } = await import('../../models/Category');
  const { CategoryAttributeModel } = await import('../../models/CategoryAttribute');
  const { MasterProductModel } = await import('../../models/MasterProduct');
  const { ProductModel } = await import('../../models/Product');
  const { UNIVERSAL_CATEGORIES, UNIVERSAL_CATEGORY_ATTRIBUTES } = await import(
    '../../lib/catalog/universalCategories'
  );

  const [existingCats, existingAttrs, productsMissingSchemaVer] = await Promise.all([
    CategoryModel.countDocuments({}),
    CategoryAttributeModel.countDocuments({}),
    ProductModel.countDocuments({ attributeSchemaVersion: { $exists: false } }),
  ]);

  console.log('================================================================');
  console.log(`MIGRATION 014 — UNIVERSAL CATALOG & ATTRIBUTES (${apply ? 'APPLY' : 'DRY-RUN'})`);
  console.log('================================================================');
  console.log(`Existing Categories: ${existingCats} (seed set: ${UNIVERSAL_CATEGORIES.length})`);
  console.log(
    `Existing CategoryAttributes: ${existingAttrs} (seed set: ${UNIVERSAL_CATEGORY_ATTRIBUTES.length})`
  );
  console.log(`Products needing additive attributeSchemaVersion=1: ${productsMissingSchemaVer}`);

  if (apply) {
    await Promise.all([
      CategoryModel.syncIndexes(),
      CategoryAttributeModel.syncIndexes(),
      MasterProductModel.syncIndexes(),
    ]);

    for (const cat of UNIVERSAL_CATEGORIES) {
      await CategoryModel.updateOne(
        { slug: cat.slug },
        {
          $setOnInsert: {
            ...cat,
            attributeSchemaVersion: 1,
            isActive: true,
          },
        },
        { upsert: true }
      );
    }

    for (const attr of UNIVERSAL_CATEGORY_ATTRIBUTES) {
      await CategoryAttributeModel.updateOne(
        { categorySlug: attr.categorySlug, attributeKey: attr.attributeKey },
        {
          $setOnInsert: {
            ...attr,
            schemaVersion: 1,
            isActive: true,
          },
        },
        { upsert: true }
      );
    }

    await ProductModel.updateMany(
      { attributeSchemaVersion: { $exists: false } },
      { $set: { attributeSchemaVersion: 1 } }
    );

    console.log('Applied Migration 014 categories, dynamic attributes, and additive defaults.');
  } else {
    console.log('Dry-run complete (no writes performed). Pass --apply to apply.');
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration 014 failed:', err);
  process.exit(1);
});
