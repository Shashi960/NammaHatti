import { connectDB } from '@/lib/mongodb';
import { MasterProductModel } from '@/models/MasterProduct';
import { ShopTemplateModel } from '@/models/ShopTemplate';
import { normalizeSearchTerm } from '@/lib/bilingualSearch';
import {
  INITIAL_KARNATAKA_CATALOG,
  INITIAL_SHOP_TEMPLATES,
} from '@/lib/catalog/initialKarnatakaCatalog';

async function main() {
  await connectDB();

  let inserted = 0;
  let skippedExisting = 0;

  for (const item of INITIAL_KARNATAKA_CATALOG) {
    const res = await MasterProductModel.updateOne(
      { masterProductId: item.masterProductId },
      {
        $setOnInsert: {
          ...item,
          normalizedName: normalizeSearchTerm(item.nameEn),
          normalizedBrand: normalizeSearchTerm(item.brand),
          normalizedVariant: normalizeSearchTerm(item.variant),
          normalizedPackageSize: normalizeSearchTerm(item.packageSize),
        },
      },
      { upsert: true }
    );
    if (res.upsertedCount > 0) inserted++;
    else skippedExisting++;
  }

  let templatesUpserted = 0;
  for (const tpl of INITIAL_SHOP_TEMPLATES) {
    await ShopTemplateModel.updateOne(
      { templateId: tpl.templateId },
      { $setOnInsert: { ...tpl, isActive: true } },
      { upsert: true }
    );
    templatesUpserted++;
  }

  const [verifiedCount, pendingCount, draftCount, totalCount] = await Promise.all([
    MasterProductModel.countDocuments({ verificationStatus: 'VERIFIED' }),
    MasterProductModel.countDocuments({ verificationStatus: 'PENDING_REVIEW' }),
    MasterProductModel.countDocuments({ verificationStatus: 'DRAFT' }),
    MasterProductModel.countDocuments({}),
  ]);

  console.log(
    JSON.stringify(
      {
        datasetSize: INITIAL_KARNATAKA_CATALOG.length,
        inserted,
        skippedExisting,
        templatesProcessed: templatesUpserted,
        catalogCounts: {
          verified: verifiedCount,
          pendingReview: pendingCount,
          draft: draftCount,
          total: totalCount,
        },
      },
      null,
      2
    )
  );
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed master catalog failed:', err);
  process.exit(1);
});
