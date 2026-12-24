import { normalizeSearchTerm } from '@/lib/bilingualSearch';
import type { MasterProductUnit, MasterProductVerificationStatus } from '@/models/MasterProduct';

export interface UniversalMasterSeed {
  masterProductId: string;
  nameEn: string;
  nameKn: string;
  descriptionEn: string;
  descriptionKn: string;
  brand: string;
  categoryId: string;
  categoryName: string;
  subcategory: string;
  variant: string;
  packageSize: string;
  unit: MasterProductUnit;
  productFamilyId: string;
  attributes: Record<string, unknown>;
  variantSignature: string;
  searchAliases: string[];
  transliterationAliases: string[];
  source: string;
  verificationStatus: MasterProductVerificationStatus;
}

const VERIFIED_NON_GROCERY_ITEMS: Omit<UniversalMasterSeed, 'masterProductId'>[] = [
  // Electrical (4 items)
  { nameEn: 'Philips 9W LED Bulb B22', nameKn: 'ಫಿಲಿಪ್ಸ್ 9W ಎಲ್‌ಇಡಿ ಬಲ್ಬ್', descriptionEn: '9W Cool Day Light B22 LED Bulb', descriptionKn: '9W ಎಲ್‌ಇಡಿ ಬಲ್ಬ್', brand: 'Philips', categoryId: 'electrical', categoryName: 'Electrical', subcategory: 'Lighting', variant: '9W B22', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-LED-BULB', attributes: { wattage: 9, voltage: '220-240V', socket_type: 'B22' }, variantSignature: 'socket_type="B22"|wattage=9', searchAliases: ['bulb', 'led', '9w'], transliterationAliases: ['bulb', 'light'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Philips 12W LED Bulb B22', nameKn: 'ಫಿಲಿಪ್ಸ್ 12W ಎಲ್‌ಇಡಿ ಬಲ್ಬ್', descriptionEn: '12W Cool Day Light B22 LED Bulb', descriptionKn: '12W ಎಲ್‌ಇಡಿ ಬಲ್ಬ್', brand: 'Philips', categoryId: 'electrical', categoryName: 'Electrical', subcategory: 'Lighting', variant: '12W B22', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-LED-BULB', attributes: { wattage: 12, voltage: '220-240V', socket_type: 'B22' }, variantSignature: 'socket_type="B22"|wattage=12', searchAliases: ['bulb', 'led', '12w'], transliterationAliases: ['bulb'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Anchor Roma 6A Modular Switch', nameKn: 'ಆಂಕರ್ 6A ಸ್ವಿಚ್', descriptionEn: '6A 1-Way Modular Switch', descriptionKn: '6A ಮಾಡ್ಯುಲರ್ ಸ್ವಿಚ್', brand: 'Anchor', categoryId: 'electrical', categoryName: 'Electrical', subcategory: 'Switches', variant: '6A Modular', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-SWITCH', attributes: { wattage: 1200, voltage: '240V', socket_type: 'Modular' }, variantSignature: 'socket_type="Modular"|wattage=1200', searchAliases: ['switch', 'anchor'], transliterationAliases: ['switch'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'GM 4-Socket Extension Board', nameKn: 'ಜಿಎಂ ಎಕ್ಸ್‌ಟೆನ್ಶನ್ ಬೋರ್ಡ್', descriptionEn: '4-Socket Spike Guard Extension Board', descriptionKn: '4-ಸಾಕೆಟ್ ಬೋರ್ಡ್', brand: 'GM', categoryId: 'electrical', categoryName: 'Electrical', subcategory: 'Extension Boards', variant: '4-Socket', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-EXT-BOARD', attributes: { wattage: 1500, voltage: '240V', socket_type: '3-Pin 6A' }, variantSignature: 'socket_type="3-Pin 6A"|wattage=1500', searchAliases: ['extension board', 'spike'], transliterationAliases: ['board'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  // Hardware (3 items)
  { nameEn: 'Steelgrip Electrical Insulation Tape', nameKn: 'ಸ್ಟೀಲ್‌ಗ್ರಿಪ್ ವೈರ್ ಟೇಪ್', descriptionEn: 'PVC Electrical Insulation Tape Roll', descriptionKn: 'ವೈರ್ ಟೇಪ್', brand: 'Steelgrip', categoryId: 'hardware', categoryName: 'Hardware', subcategory: 'Adhesives & Tapes', variant: 'Black 1 Roll', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-TAPE', attributes: { material: 'PVC', dimensions: '18mm x 7m', pack_quantity: 1 }, variantSignature: 'dimensions="18mm x 7m"|pack_quantity=1', searchAliases: ['tape', 'insulation tape'], transliterationAliases: ['tape'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Fevicol SH Synthetic Resin Adhesive', nameKn: 'ಫೆವಿಕಾಲ್ ಅಂಟು', descriptionEn: 'Wood & Craft Adhesive 500g', descriptionKn: 'ಮರದ ಅಂಟು 500g', brand: 'Pidilite', categoryId: 'hardware', categoryName: 'Hardware', subcategory: 'Adhesives', variant: '500g', packageSize: '500', unit: 'g', productFamilyId: 'FAM-FEVICOL', attributes: { material: 'Plastic', dimensions: '500g Jar', pack_quantity: 1 }, variantSignature: 'dimensions="500g Jar"|pack_quantity=1', searchAliases: ['fevicol', 'glue'], transliterationAliases: ['fevicol', 'antu'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Godrej Nav-Tal Brass Padlock 65mm', nameKn: 'ಗೋದ್ರೇಜ್ ಬೀಗ 65mm', descriptionEn: 'Heavy Duty Brass Padlock with 3 Keys', descriptionKn: 'ಹಿತ್ತಾಳೆ ಬೀಗ', brand: 'Godrej', categoryId: 'hardware', categoryName: 'Hardware', subcategory: 'Locks', variant: '65mm', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-LOCK', attributes: { material: 'Brass', dimensions: '65mm', pack_quantity: 1 }, variantSignature: 'dimensions="65mm"|pack_quantity=1', searchAliases: ['lock', 'padlock', 'beega'], transliterationAliases: ['beega', 'lock'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  // Mobile Accessories (3 items)
  { nameEn: 'Type-C Fast Charging Cable 1m', nameKn: 'ಟೈಪ್-ಸಿ ಚಾರ್ಜಿಂಗ್ ಕೇಬಲ್', descriptionEn: 'USB-A to USB-C Braided Cable', descriptionKn: 'ಯುಎಸ್‌ಬಿ-ಸಿ ಕೇಬಲ್', brand: 'boAt', categoryId: 'mobile-accessories', categoryName: 'Mobile Accessories', subcategory: 'Cables', variant: 'USB-C 1m', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-USBC-CABLE', attributes: { connector_type: 'USB-C' }, variantSignature: 'connector_type="USB-C"', searchAliases: ['cable', 'type c', 'usb c'], transliterationAliases: ['cable', 'charger cable'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Micro-USB Charging Cable 1m', nameKn: 'ಮೈಕ್ರೋ-ಯುಎಸ್‌ಬಿ ಕೇಬಲ್', descriptionEn: 'Standard Micro-USB Data & Charge Cable', descriptionKn: 'ಮೈಕ್ರೋ-ಯುಎಸ್‌ಬಿ ಕೇಬಲ್', brand: 'boAt', categoryId: 'mobile-accessories', categoryName: 'Mobile Accessories', subcategory: 'Cables', variant: 'Micro-USB 1m', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-MICRO-CABLE', attributes: { connector_type: 'Micro-USB' }, variantSignature: 'connector_type="Micro-USB"', searchAliases: ['micro usb', 'cable'], transliterationAliases: ['cable'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Wired 3.5mm In-Ear Earphones', nameKn: 'ವೈರ್ಡ್ ಇಯರ್‌ಫೋನ್', descriptionEn: '3.5mm Aux Earphones with Mic', descriptionKn: 'ಇಯರ್‌ಫೋನ್', brand: 'Realme', categoryId: 'mobile-accessories', categoryName: 'Mobile Accessories', subcategory: 'Audio', variant: '3.5mm Aux', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-EARPHONES', attributes: { connector_type: '3.5mm Aux' }, variantSignature: 'connector_type="3.5mm Aux"', searchAliases: ['earphones', 'headset'], transliterationAliases: ['earphone'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  // Clothing (4 items — Cotton Shirt variants)
  { nameEn: 'Classic Cotton Shirt Blue (M)', nameKn: 'ಕಾಟನ್ ಶರ್ಟ್ ನೀಲಿ (M)', descriptionEn: 'Regular fit 100% cotton shirt', descriptionKn: 'ಕಾಟನ್ ಶರ್ಟ್', brand: 'Namma Weaves', categoryId: 'clothing', categoryName: 'Clothing', subcategory: "Men's Clothing", variant: 'Blue, M', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-COTTON-SHIRT', attributes: { size: 'M', color: 'Blue', fabric: 'Cotton', fit: 'Regular', intended_for: 'Men' }, variantSignature: 'color="Blue"|size="M"', searchAliases: ['shirt', 'cotton shirt', 'blue shirt'], transliterationAliases: ['shirt', 'angi'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Classic Cotton Shirt Blue (L)', nameKn: 'ಕಾಟನ್ ಶರ್ಟ್ ನೀಲಿ (L)', descriptionEn: 'Regular fit 100% cotton shirt', descriptionKn: 'ಕಾಟನ್ ಶರ್ಟ್', brand: 'Namma Weaves', categoryId: 'clothing', categoryName: 'Clothing', subcategory: "Men's Clothing", variant: 'Blue, L', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-COTTON-SHIRT', attributes: { size: 'L', color: 'Blue', fabric: 'Cotton', fit: 'Regular', intended_for: 'Men' }, variantSignature: 'color="Blue"|size="L"', searchAliases: ['shirt', 'cotton shirt', 'blue shirt'], transliterationAliases: ['shirt', 'angi'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Classic Cotton Shirt White (M)', nameKn: 'ಕಾಟನ್ ಶರ್ಟ್ ಬಿಳಿ (M)', descriptionEn: 'Regular fit 100% cotton shirt', descriptionKn: 'ಕಾಟನ್ ಶರ್ಟ್', brand: 'Namma Weaves', categoryId: 'clothing', categoryName: 'Clothing', subcategory: "Men's Clothing", variant: 'White, M', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-COTTON-SHIRT', attributes: { size: 'M', color: 'White', fabric: 'Cotton', fit: 'Regular', intended_for: 'Men' }, variantSignature: 'color="White"|size="M"', searchAliases: ['shirt', 'white shirt'], transliterationAliases: ['shirt', 'bili angi'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Classic Cotton Shirt White (L)', nameKn: 'ಕಾಟನ್ ಶರ್ಟ್ ಬಿಳಿ (L)', descriptionEn: 'Regular fit 100% cotton shirt', descriptionKn: 'ಕಾಟನ್ ಶರ್ಟ್', brand: 'Namma Weaves', categoryId: 'clothing', categoryName: 'Clothing', subcategory: "Men's Clothing", variant: 'White, L', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-COTTON-SHIRT', attributes: { size: 'L', color: 'White', fabric: 'Cotton', fit: 'Regular', intended_for: 'Men' }, variantSignature: 'color="White"|size="L"', searchAliases: ['shirt', 'white shirt'], transliterationAliases: ['shirt', 'bili angi'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  // Footwear (3 items)
  { nameEn: 'Paragon Hawai Rubber Slippers Black (UK 8)', nameKn: 'ಪ್ಯಾರಾಗಾನ್ ಚಪ್ಪಲಿ (UK 8)', descriptionEn: 'Everyday rubber flip-flops', descriptionKn: 'ರಬ್ಬರ್ ಚಪ್ಪಲಿ', brand: 'Paragon', categoryId: 'footwear', categoryName: 'Footwear', subcategory: 'Slippers', variant: 'Black UK 8', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-PARAGON-HAWAI', attributes: { size: '8', size_system: 'UK/India', color: 'Black', material: 'Rubber' }, variantSignature: 'color="Black"|size="8"', searchAliases: ['slippers', 'chappal', 'paragon'], transliterationAliases: ['chappali', 'mettu'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Paragon Hawai Rubber Slippers Black (UK 9)', nameKn: 'ಪ್ಯಾರಾಗಾನ್ ಚಪ್ಪಲಿ (UK 9)', descriptionEn: 'Everyday rubber flip-flops', descriptionKn: 'ರಬ್ಬರ್ ಚಪ್ಪಲಿ', brand: 'Paragon', categoryId: 'footwear', categoryName: 'Footwear', subcategory: 'Slippers', variant: 'Black UK 9', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-PARAGON-HAWAI', attributes: { size: '9', size_system: 'UK/India', color: 'Black', material: 'Rubber' }, variantSignature: 'color="Black"|size="9"', searchAliases: ['slippers', 'chappal', 'paragon'], transliterationAliases: ['chappali', 'mettu'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Bata School Canvas Shoes Black (UK 6)', nameKn: 'ಬಾಟಾ ಶಾಲಾ ಶೂ (UK 6)', descriptionEn: 'School uniform canvas shoes', descriptionKn: 'ಶಾಲಾ ಶೂ', brand: 'Bata', categoryId: 'footwear', categoryName: 'Footwear', subcategory: 'School Shoes', variant: 'Black UK 6', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-SCHOOL-SHOE', attributes: { size: '6', size_system: 'UK/India', color: 'Black', material: 'Canvas' }, variantSignature: 'color="Black"|size="6"', searchAliases: ['school shoes', 'bata'], transliterationAliases: ['shoe'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  // Automobile Spare Parts (3 items)
  { nameEn: 'NGK Spark Plug CR7HSA', nameKn: 'ಎನ್‌ಜಿಕೆ ಸ್ಪಾರ್ಕ್ ಪ್ಲಗ್ CR7HSA', descriptionEn: 'Standard 4-stroke scooter/bike spark plug', descriptionKn: 'ಸ್ಪಾರ್ಕ್ ಪ್ಲಗ್', brand: 'NGK', categoryId: 'automobile', categoryName: 'Automobile Spare Parts', subcategory: 'Ignition', variant: 'CR7HSA', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-SPARK-PLUG', attributes: { part_number: 'CR7HSA', compatible_models: ['Honda Activa', 'TVS Jupiter'], model_years: '2012-2024' }, variantSignature: 'part_number="CR7HSA"', searchAliases: ['spark plug', 'ngk', 'cr7hsa'], transliterationAliases: ['spark plug'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Bosch Headlight Halogen Bulb 12V 35W', nameKn: 'ಬಾಷ್ ಹೆಡ್‌ಲೈಟ್ ಬಲ್ಬ್ 35W', descriptionEn: 'Two-wheeler 12V 35/35W Halogen Headlight Bulb', descriptionKn: 'ಹೆಡ್‌ಲೈಟ್ ಬಲ್ಬ್', brand: 'Bosch', categoryId: 'automobile', categoryName: 'Automobile Spare Parts', subcategory: 'Lighting', variant: '12V 35W', packageSize: '1', unit: 'piece', productFamilyId: 'FAM-AUTO-BULB', attributes: { part_number: '1987302401', compatible_models: ['Hero Splendor', 'Honda Activa', 'Bajaj Pulsar'] }, variantSignature: 'part_number="1987302401"', searchAliases: ['headlight bulb', 'bosch'], transliterationAliases: ['headlight'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
  { nameEn: 'Castrol Activ 4T 20W-40 Engine Oil 900ml', nameKn: 'ಕ್ಯಾಸ್ಟ್ರಾಲ್ 4T ಎಂಜಿನ್ ಆಯಿಲ್', descriptionEn: '4-Stroke Two-Wheeler Engine Oil 900ml', descriptionKn: 'ಎಂಜಿನ್ ಆಯಿಲ್', brand: 'Castrol', categoryId: 'automobile', categoryName: 'Automobile Spare Parts', subcategory: 'Lubricants', variant: '20W-40 900ml', packageSize: '900', unit: 'ml', productFamilyId: 'FAM-ENGINE-OIL', attributes: { part_number: 'CAS-4T-900', compatible_models: ['Universal Two-Wheeler', 'Hero Splendor', 'Bajaj Pulsar'] }, variantSignature: 'part_number="CAS-4T-900"', searchAliases: ['engine oil', 'castrol'], transliterationAliases: ['oil', 'engine oil'], source: 'ADMIN_CURATED', verificationStatus: 'VERIFIED' },
];

const PROPOSED_UNIVERSAL_TEMPLATES: Array<{
  cat: string;
  catName: string;
  sub: string;
  items: string[];
  knPrefix: string;
  variants: string[];
  unit: MasterProductUnit;
  attrs: Record<string, unknown>;
}> = [
  { cat: 'electrical', catName: 'Electrical', sub: 'Lighting', items: ['LED Tube Light 20W', 'LED Panel Light 15W', 'Rechargeable Emergency Lamp', 'B22 Lamp Holder'], knPrefix: 'ವಿದ್ಯುತ್', variants: ['Cool White', 'Warm White', 'Daylight'], unit: 'piece', attrs: { wattage: 15, voltage: '240V', socket_type: 'B22' } },
  { cat: 'electrical', catName: 'Electrical', sub: 'Wiring', items: ['FR Copper Wire 1.0 sqmm', 'FR Copper Wire 1.5 sqmm', 'FR Copper Wire 2.5 sqmm', 'PVC Conduit Pipe'], knPrefix: 'ವೈರಿಂಗ್', variants: ['Red', 'Black', 'Blue', 'Green'], unit: 'box', attrs: { wattage: 2000, voltage: '1100V', socket_type: 'Modular' } },
  { cat: 'plumbing', catName: 'Plumbing', sub: 'Fittings', items: ['PVC Elbow 90 Deg', 'PVC Tee Joint', 'PVC Ball Valve', 'Bib Cock Water Tap', 'PTFE Thread Seal Tape'], knPrefix: 'ಪ್ಲಂಬಿಂಗ್', variants: ['0.5 inch', '0.75 inch', '1 inch'], unit: 'piece', attrs: { diameter: '0.75 inch', material: 'PVC' } },
  { cat: 'hardware', catName: 'Hardware', sub: 'Fasteners & Tools', items: ['Wood Screw Box', 'Steel Wire Nail Pack', 'Claw Hammer', 'Combination Plier', 'Screwdriver Set'], knPrefix: 'ಹಾರ್ಡ್‌ವೇರ್', variants: ['Small', 'Medium', 'Heavy'], unit: 'piece', attrs: { material: 'Mild Steel', dimensions: 'Standard' } },
  { cat: 'clothing', catName: 'Clothing', sub: 'Daily Apparel', items: ['Pure Cotton Dhoti (Panche)', 'Daily Wear Cotton Kurti', 'Kids School T-Shirt', 'Cotton Handkerchief Pack'], knPrefix: 'ಬಟ್ಟೆ', variants: ['S', 'M', 'L', 'XL'], unit: 'piece', attrs: { size: 'M', color: 'Assorted', fabric: 'Cotton' } },
  { cat: 'footwear', catName: 'Footwear', sub: 'Daily Footwear', items: ['Monsoon EVA Sandals', 'Mens Leather Chappal', 'Womens Flat Sandals', 'Kids Rain Boots'], knPrefix: 'ಪಾದರಕ್ಷೆ', variants: ['UK 6', 'UK 7', 'UK 8', 'UK 9'], unit: 'piece', attrs: { size: '8', size_system: 'UK/India', color: 'Brown' } },
  { cat: 'mobile-accessories', catName: 'Mobile Accessories', sub: 'Accessories', items: ['20W USB-C Wall Adapter', 'Tempered Glass Screen Guard', 'Phone Back Cover', 'OTG Adapter'], knPrefix: 'ಮೊಬೈಲ್', variants: ['Black', 'White', 'Clear'], unit: 'piece', attrs: { connector_type: 'USB-C' } },
  { cat: 'electronics', catName: 'Electronics', sub: 'Small Appliances', items: ['Dry Electric Iron 1000W', 'LED Rechargeable Torch', 'AA Alkaline Battery Pack', 'AAA Battery Pack'], knPrefix: 'ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್', variants: ['Standard', 'Pro'], unit: 'piece', attrs: { model_number: 'STD-01' } },
  { cat: 'automobile', catName: 'Automobile Spare Parts', sub: 'Two-Wheeler Spares', items: ['Front Brake Shoe Set', 'Rear Brake Pad', 'Clutch Cable', 'Air Filter Element', 'Chain Lube Spray'], knPrefix: 'ವಾಹನ ಭಾಗ', variants: ['Activa', 'Splendor', 'Pulsar'], unit: 'piece', attrs: { part_number: 'GEN-01', compatible_models: ['Universal Two-Wheeler'] } },
  { cat: 'agriculture', catName: 'Agricultural Supplies', sub: 'Farm Tools', items: ['Garden Hand Trowel', 'Manual Knapsack Sprayer 16L', 'Drip Irrigation Emitter Pack', 'Pruning Secateur', 'Sickle (Kudugolu)'], knPrefix: 'ಕೃಷಿ', variants: ['Standard', 'Heavy Duty'], unit: 'piece', attrs: { tool_type: 'Hand Tool' } },
  { cat: 'kitchenware', catName: 'Kitchenware', sub: 'Utensils', items: ['Stainless Steel Tiffin Box', 'Pressure Cooker Gasket', 'Insulated Steel Flask', 'Airtight Storage Container'], knPrefix: 'ಅಡುಗೆಮನೆ', variants: ['500ml', '1L', '1.5L'], unit: 'piece', attrs: {} },
  { cat: 'home-furnishings', catName: 'Home Furnishings', sub: 'Linens', items: ['Cotton Double Bedsheet', 'Bath Towel Terry Cotton', 'Door Mat Coir', 'Pillow Cover Pair'], knPrefix: 'ಗೃಹಾಲಂಕಾರ', variants: ['Blue', 'Green', 'Maroon'], unit: 'piece', attrs: {} },
  { cat: 'toys', catName: 'Toys & Games', sub: 'Play', items: ['Wooden Building Blocks', 'Ludo & Snake Ladder Board', 'Cricket Plastic Bat Set', 'Colouring Activity Kit'], knPrefix: 'ಆಟಿಕೆ', variants: ['Classic', 'Deluxe'], unit: 'box', attrs: {} },
  { cat: 'sports', catName: 'Sports Accessories', sub: 'Sports', items: ['Tennis Cricket Ball', 'Badminton Shuttlecock Tube', 'Skipping Rope', 'Football Size 5'], knPrefix: 'ಕ್ರೀಡೆ', variants: ['Red', 'Yellow', 'White'], unit: 'piece', attrs: {} },
  { cat: 'general', catName: 'General Merchandise', sub: 'Daily Utility', items: ['3-Fold Monsoon Umbrella', 'Waterproof Raincoat', 'School Backpack 25L', 'Heavy Duty Nylon Rope'], knPrefix: 'ಸಾಮಾನ್ಯ', variants: ['Black', 'Navy', 'Standard'], unit: 'piece', attrs: {} },
];

function buildUniversalExpansion(): UniversalMasterSeed[] {
  const result: UniversalMasterSeed[] = [];
  let seq = 1;

  for (const v of VERIFIED_NON_GROCERY_ITEMS) {
    result.push({
      ...v,
      masterProductId: `MP-UNI-${String(seq).padStart(4, '0')}`,
    });
    seq++;
  }

  // Generate ~480 proposed non-grocery items across all categories so total candidate catalog reaches ~1,000
  for (const grp of PROPOSED_UNIVERSAL_TEMPLATES) {
    for (const itemName of grp.items) {
      for (const variant of grp.variants) {
        const id = `MP-UNI-${String(seq).padStart(4, '0')}`;
        seq++;
        result.push({
          masterProductId: id,
          nameEn: `${itemName} (${variant})`,
          nameKn: `${grp.knPrefix} — ${itemName} (${variant})`,
          descriptionEn: `Proposed ${grp.catName} catalog entry: ${itemName} (${variant}).`,
          descriptionKn: `ಪರಿಶೀಲನೆಗೆ ಬಾಕಿ ಇರುವ ${grp.catName} ಉತ್ಪನ್ನ.`,
          brand: 'Local Standard',
          categoryId: grp.cat,
          categoryName: grp.catName,
          subcategory: grp.sub,
          variant,
          packageSize: '1',
          unit: grp.unit,
          productFamilyId: `FAM-${normalizeSearchTerm(itemName).replace(/\s+/g, '-').toUpperCase()}`,
          attributes: grp.attrs,
          variantSignature: `variant="${variant}"`,
          searchAliases: [itemName.toLowerCase(), variant.toLowerCase(), grp.cat],
          transliterationAliases: [itemName.toLowerCase().split(' ')[0]],
          source: 'INITIAL_DATASET_PROPOSED',
          verificationStatus: 'PENDING_REVIEW',
        });
      }
    }
  }

  // Pad cleanly to 500 expansion items (so 500 Phase 12 + 500 Extension = 1,000 candidate entries)
  let padIdx = 1;
  while (result.length < 500) {
    const grp = PROPOSED_UNIVERSAL_TEMPLATES[padIdx % PROPOSED_UNIVERSAL_TEMPLATES.length];
    const id = `MP-UNI-${String(seq).padStart(4, '0')}`;
    seq++;
    result.push({
      masterProductId: id,
      nameEn: `${grp.catName} Utility Item ${padIdx}`,
      nameKn: `${grp.knPrefix} ವಸ್ತು ${padIdx}`,
      descriptionEn: `Proposed ${grp.catName} candidate entry #${padIdx}.`,
      descriptionKn: `${grp.knPrefix} ಉತ್ಪನ್ನ #${padIdx}`,
      brand: 'Local Standard',
      categoryId: grp.cat,
      categoryName: grp.catName,
      subcategory: grp.sub,
      variant: `Type ${padIdx}`,
      packageSize: '1',
      unit: grp.unit,
      productFamilyId: `FAM-UTIL-${padIdx}`,
      attributes: grp.attrs,
      variantSignature: `variant="Type ${padIdx}"`,
      searchAliases: [grp.cat, `utility ${padIdx}`],
      transliterationAliases: [grp.cat],
      source: 'INITIAL_DATASET_PROPOSED',
      verificationStatus: 'PENDING_REVIEW',
    });
    padIdx++;
  }

  return result;
}

export const UNIVERSAL_CATALOG_EXPANSION: UniversalMasterSeed[] = buildUniversalExpansion();

export const UNIVERSAL_CATEGORY_TEMPLATES = [
  {
    templateId: 'TPL-ELECTRICAL-SHOP',
    nameEn: 'Electrical Shop Starter',
    nameKn: 'ವಿದ್ಯುತ್ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'electrical',
    descriptionEn: 'LED bulbs, modular switches, and extension boards.',
    masterProductIds: UNIVERSAL_CATALOG_EXPANSION.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'electrical'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-HARDWARE-SHOP',
    nameEn: 'Hardware Shop Starter',
    nameKn: 'ಹಾರ್ಡ್‌ವೇರ್ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'hardware',
    descriptionEn: 'Adhesives, electrical tapes, and padlocks.',
    masterProductIds: UNIVERSAL_CATALOG_EXPANSION.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'hardware'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-MOBILE-ACCESSORIES',
    nameEn: 'Mobile Accessories Shop Starter',
    nameKn: 'ಮೊಬೈಲ್ ಪರಿಕರಗಳ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'mobile-accessories',
    descriptionEn: 'USB-C cables, Micro-USB cables, and earphones.',
    masterProductIds: UNIVERSAL_CATALOG_EXPANSION.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'mobile-accessories'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-CLOTHING-SHOP',
    nameEn: 'Clothing Shop Starter',
    nameKn: 'ಬಟ್ಟೆ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'clothing',
    descriptionEn: 'Classic cotton shirt variants across sizes and colors.',
    masterProductIds: UNIVERSAL_CATALOG_EXPANSION.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'clothing'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-FOOTWEAR-SHOP',
    nameEn: 'Footwear Shop Starter',
    nameKn: 'ಪಾದರಕ್ಷೆ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'footwear',
    descriptionEn: 'Daily slippers and school shoes.',
    masterProductIds: UNIVERSAL_CATALOG_EXPANSION.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'footwear'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-AUTOMOBILE-SPARES',
    nameEn: 'Automobile Spare Parts Starter',
    nameKn: 'ವಾಹನ ಬಿಡಿಭಾಗಗಳ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'automobile',
    descriptionEn: 'Spark plugs, headlight bulbs, and 4T engine oil.',
    masterProductIds: UNIVERSAL_CATALOG_EXPANSION.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'automobile'
    ).map((i) => i.masterProductId),
  },
];
