/**
 * NammaPete — Branding, Localization, PWA & Backward Compatibility Regression Suite
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { BRAND_ASSETS, BRAND_COLORS, BRAND_IDENTITY } from '../lib/brand';
import { TRANSLATIONS } from '../lib/i18n/dictionary';
import { getBrandConfig } from '../lib/config';
import {
  allocateUniqueCheckoutReference,
  generateCheckoutReference,
  generatePackageId,
} from '../lib/crypto';
import { toBusinessRulesDTO } from '../lib/dto';
import { buildPackageQrPayload, extractPackageIdFromQrOrManual, toPackageLabelDTO } from '../lib/packageLabels';

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ FAIL: ${name} -> ${err?.message || err}`);
    failed++;
  }
}

console.log('================================================================');
console.log('NAMMAPETE BRANDING & BACKWARD COMPATIBILITY REGRESSION SUITE');
console.log('================================================================');

check('Brand identity & Kannada spelling match approved constants', () => {
  assert.equal(BRAND_IDENTITY.officialName, 'NammaPete');
  assert.equal(BRAND_IDENTITY.displayNameEn, 'Namma Pete');
  assert.equal(BRAND_IDENTITY.displayNameKn, 'ನಮ್ಮ ಪೇಟೆ');
  assert.equal(BRAND_IDENTITY.roles.business.en, 'NammaPete Business');
  assert.equal(BRAND_IDENTITY.roles.business.kn, 'ನಮ್ಮ ಪೇಟೆ ವ್ಯಾಪಾರ');
  assert.equal(BRAND_IDENTITY.roles.partner.en, 'NammaPete Partner');
  assert.equal(BRAND_IDENTITY.roles.partner.kn, 'ನಮ್ಮ ಪೇಟೆ ವಿತರಣಾ ಪಾಲುದಾರ');
  assert.equal(BRAND_IDENTITY.roles.admin.en, 'NammaPete Admin');
  assert.equal(BRAND_IDENTITY.roles.admin.kn, 'ನಮ್ಮ ಪೇಟೆ ನಿರ್ವಹಣೆ');
  assert.equal(BRAND_COLORS.forestGreen, '#14532D');
  assert.equal(getBrandConfig().name, 'NammaPete');
});

check('Localization dictionary includes English & Kannada role titles', () => {
  assert.equal(TRANSLATIONS.en['brand.name'], 'Namma Pete');
  assert.equal(TRANSLATIONS.en['brand.business'], 'NammaPete Business');
  assert.equal(TRANSLATIONS.en['brand.partner'], 'NammaPete Partner');
  assert.equal(TRANSLATIONS.en['brand.admin'], 'NammaPete Admin');
  assert.equal(TRANSLATIONS.kn['brand.name'], 'ನಮ್ಮ ಪೇಟೆ');
  assert.equal(TRANSLATIONS.kn['brand.business'], 'ನಮ್ಮ ಪೇಟೆ ವ್ಯಾಪಾರ');
  assert.equal(TRANSLATIONS.kn['brand.partner'], 'ನಮ್ಮ ಪೇಟೆ ವಿತರಣಾ ಪಾಲುದಾರ');
  assert.equal(TRANSLATIONS.kn['brand.admin'], 'ನಮ್ಮ ಪೇಟೆ ನಿರ್ವಹಣೆ');
});

check('All 8 official NammaPete logo and icon assets exist in public/brand/', () => {
  for (const rel of Object.values(BRAND_ASSETS)) {
    const abs = path.join(process.cwd(), 'public', rel.replace(/^\//, ''));
    assert.ok(fs.existsSync(abs), `Missing brand asset: ${rel}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 500, `Brand asset too small/corrupt: ${rel}`);
  }
});

check('PWA manifest.json reflects NammaPete identity and preserves scope', () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'public/manifest.json'), 'utf8')
  );
  assert.equal(manifest.name, 'NammaPete');
  assert.equal(manifest.short_name, 'NammaPete');
  assert.equal(manifest.id, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.theme_color, '#14532D');
  assert.equal(manifest.background_color, '#FFF8ED');
  const iconSrcs = manifest.icons.map((i: any) => i.src);
  assert.ok(iconSrcs.includes('/brand/icon-192.png'));
  assert.ok(iconSrcs.includes('/brand/icon-512.png'));
  assert.ok(iconSrcs.includes('/brand/icon-maskable-512.png'));
});

check('Offline fallback & service worker preserve security rules under NammaPete branding', () => {
  const offlineHtml = fs.readFileSync(path.join(process.cwd(), 'public/offline.html'), 'utf8');
  assert.ok(offlineHtml.includes('NammaPete'));
  assert.ok(!offlineHtml.includes('WayBasket'));
  const swJs = fs.readFileSync(path.join(process.cwd(), 'public/sw.js'), 'utf8');
  assert.ok(swJs.includes('nammapete-public-v2'));
  assert.ok(swJs.includes("'/api/'"));
  assert.ok(swJs.includes("'/admin'"));
});

check('Website metadata in app/layout.tsx uses NammaPete SEO title & Noto Sans Kannada', () => {
  const layoutSrc = fs.readFileSync(path.join(process.cwd(), 'app/layout.tsx'), 'utf8');
  assert.ok(layoutSrc.includes('Noto_Sans_Kannada'));
  assert.ok(layoutSrc.includes("themeColor: '#14532D'"));
  assert.ok(layoutSrc.includes('BRAND_IDENTITY.seoTitle'));
});

check('Package labels use NammaPete brand while preserving WB-XXXXX & waybasket:pkg: compatibility', () => {
  const newRef = generateCheckoutReference();
  assert.match(newRef, /^NP-[A-Z0-9]{5,}$/);
  assert.match(generatePackageId(), /^NP-PKG-\d{8}-[A-F0-9]{8}$/);

  const dto = toPackageLabelDTO({
    packageId: 'PK-TEST0001',
    checkoutCode: 'WB-12345',
    shopOrderCode: 'WB-12345-S1',
    orderNumber: 'WB-12345',
    shopId: 'shop1',
    shopName: 'Coastal Provisions',
    sequenceNumber: 1,
    totalOrderPackages: 1,
    destinationLocality: { city: 'Honnavara' },
    custodyState: 'READY_FOR_PICKUP',
    weightKg: 1.5,
  });
  assert.equal(dto.brandName, 'NammaPete');
  assert.equal(dto.checkoutCode, 'WB-12345');
  assert.equal(buildPackageQrPayload('PK-TEST0001'), 'nammapete:pkg:PK-TEST0001');
  assert.equal(extractPackageIdFromQrOrManual('waybasket:pkg:PK-TEST0001'), 'PK-TEST0001');
  assert.equal(extractPackageIdFromQrOrManual('nammapete:pkg:PK-TEST0001'), 'PK-TEST0001');
  assert.equal(toBusinessRulesDTO({ version: 1 })?.supportEmail, 'support@nammapete.local');
});

async function runAsyncChecks() {
  const seen = new Set<string>();
  const refs = await Promise.all(
    Array.from({ length: 25 }, () =>
      allocateUniqueCheckoutReference(async (candidate) => {
        if (seen.has(candidate)) return true;
        seen.add(candidate);
        return false;
      })
    )
  );
  check('Concurrent NP-XXXXX reference allocation produces 25 unique NP-prefixed codes', () => {
    assert.equal(refs.length, 25);
    assert.equal(new Set(refs).size, 25);
    for (const r of refs) {
      assert.match(r, /^NP-[A-Z0-9]{5,}$/);
    }
  });
}

runAsyncChecks()
  .then(() => {
    console.log('================================================================');
    console.log(`NAMMAPETE BRANDING SUITE: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================');
    if (failed > 0) process.exit(1);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
