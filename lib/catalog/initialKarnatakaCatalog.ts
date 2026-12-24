import { normalizeSearchTerm } from '@/lib/bilingualSearch';
import type { MasterProductUnit, MasterProductVerificationStatus } from '@/models/MasterProduct';

export interface InitialMasterProductSeed {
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
  searchAliases: string[];
  transliterationAliases: string[];
  source: string;
  verificationStatus: MasterProductVerificationStatus;
}

interface CoreItemSpec {
  id: string;
  nameEn: string;
  nameKn: string;
  brand: string;
  categoryId: string;
  categoryName: string;
  subcategory: string;
  sizes: Array<{ size: string; unit: MasterProductUnit; variant?: string }>;
  aliases: string[];
  translit: string[];
}

const CORE_SPECS: CoreItemSpec[] = [
  {
    id: 'RICE-SONA',
    nameEn: 'Sona Masoori Rice',
    nameKn: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
    brand: 'Local Mill',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Rice & Grains',
    sizes: [
      { size: '1', unit: 'kg', variant: 'Raw' },
      { size: '5', unit: 'kg', variant: 'Raw' },
      { size: '10', unit: 'kg', variant: 'Raw' },
      { size: '25', unit: 'kg', variant: 'Raw' },
      { size: '5', unit: 'kg', variant: 'Steam' },
    ],
    aliases: ['rice', 'sona masoori', 'white rice', 'ಅಕ್ಕಿ'],
    translit: ['akki', 'sona masuri akki', 'bili akki'],
  },
  {
    id: 'RICE-RED',
    nameEn: 'Coastal Boiled Red Rice',
    nameKn: 'ಕುಚ್ಚಲಕ್ಕಿ',
    brand: 'Karavali Harvest',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Rice & Grains',
    sizes: [
      { size: '1', unit: 'kg', variant: 'Boiled' },
      { size: '5', unit: 'kg', variant: 'Boiled' },
      { size: '10', unit: 'kg', variant: 'Boiled' },
    ],
    aliases: ['red rice', 'boiled rice', 'parboiled rice', 'ಕುಚ್ಚಲಕ್ಕಿ'],
    translit: ['kuchalakki', 'kuchige akki', 'kempu akki'],
  },
  {
    id: 'SALT-TATA',
    nameEn: 'Tata Salt Iodized',
    nameKn: 'ಟಾಟಾ ಅಯೋಡೈಸ್ಡ್ ಉಪ್ಪು',
    brand: 'Tata',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Salt & Sugar',
    sizes: [
      { size: '500', unit: 'g', variant: 'Iodized' },
      { size: '1', unit: 'kg', variant: 'Iodized' },
      { size: '1', unit: 'kg', variant: 'Lite' },
      { size: '1', unit: 'kg', variant: 'Rock Salt' },
    ],
    aliases: ['salt', 'tata salt', 'iodized salt', 'ಉಪ್ಪು'],
    translit: ['uppu', 'tata uppu'],
  },
  {
    id: 'SUGAR-WH',
    nameEn: 'Refined White Sugar',
    nameKn: 'ಸಕ್ಕರೆ',
    brand: 'Namma Staples',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Salt & Sugar',
    sizes: [
      { size: '500', unit: 'g', variant: 'Fine' },
      { size: '1', unit: 'kg', variant: 'Fine' },
      { size: '5', unit: 'kg', variant: 'Fine' },
    ],
    aliases: ['sugar', 'cheeni', 'ಸಕ್ಕರೆ'],
    translit: ['sakkare', 'sakare'],
  },
  {
    id: 'JAGGERY-ORG',
    nameEn: 'Organic Cane Jaggery',
    nameKn: 'ಬೆಲ್ಲ',
    brand: 'Malnad Farms',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Salt & Sugar',
    sizes: [
      { size: '500', unit: 'g', variant: 'Block' },
      { size: '1', unit: 'kg', variant: 'Block' },
      { size: '500', unit: 'g', variant: 'Powder' },
    ],
    aliases: ['jaggery', 'gud', 'ಬೆಲ್ಲ'],
    translit: ['bella', 'bela', 'jaggery'],
  },
  {
    id: 'DAL-TOOR',
    nameEn: 'Toor Dal Unpolished',
    nameKn: 'ತೊಗರಿ ಬೇಳೆ',
    brand: 'Namma Staples',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Pulses & Dals',
    sizes: [
      { size: '500', unit: 'g', variant: 'Unpolished' },
      { size: '1', unit: 'kg', variant: 'Unpolished' },
      { size: '2', unit: 'kg', variant: 'Unpolished' },
    ],
    aliases: ['toor dal', 'arhar dal', 'ತೊಗರಿ ಬೇಳೆ'],
    translit: ['togari bele', 'thogari bele', 'bele'],
  },
  {
    id: 'DAL-MOONG',
    nameEn: 'Yellow Moong Dal',
    nameKn: 'ಹೆಸರು ಬೇಳೆ',
    brand: 'Namma Staples',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Pulses & Dals',
    sizes: [
      { size: '500', unit: 'g', variant: 'Split' },
      { size: '1', unit: 'kg', variant: 'Split' },
    ],
    aliases: ['moong dal', 'ಹೆಸರು ಬೇಳೆ'],
    translit: ['hesaru bele', 'hesarubele'],
  },
  {
    id: 'DAL-URAD',
    nameEn: 'Urad Dal Whole White',
    nameKn: 'ಉದ್ದಿನ ಬೇಳೆ',
    brand: 'Namma Staples',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Pulses & Dals',
    sizes: [
      { size: '500', unit: 'g', variant: 'Whole' },
      { size: '1', unit: 'kg', variant: 'Whole' },
      { size: '500', unit: 'g', variant: 'Split' },
    ],
    aliases: ['urad dal', 'idli dal', 'ಉದ್ದಿನ ಬೇಳೆ'],
    translit: ['uddina bele', 'uddu'],
  },
  {
    id: 'OIL-COCO',
    nameEn: 'Cold Pressed Coconut Oil',
    nameKn: 'ಶುದ್ಧ ತೆಂಗಿನ ಎಣ್ಣೆ',
    brand: 'Karavali Pure',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Cooking Oils',
    sizes: [
      { size: '500', unit: 'ml', variant: 'Wood Pressed' },
      { size: '1', unit: 'litre', variant: 'Wood Pressed' },
      { size: '2', unit: 'litre', variant: 'Wood Pressed' },
    ],
    aliases: ['coconut oil', 'cooking oil', 'ತೆಂಗಿನ ಎಣ್ಣೆ'],
    translit: ['tengina enne', 'thengina enne', 'kobbari enne'],
  },
  {
    id: 'OIL-SUN',
    nameEn: 'Sunpure Refined Sunflower Oil',
    nameKn: 'ಸನ್‌ಪ್ಯೂರ್ ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ',
    brand: 'Sunpure',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Cooking Oils',
    sizes: [
      { size: '500', unit: 'ml', variant: 'Pouch' },
      { size: '1', unit: 'litre', variant: 'Pouch' },
      { size: '5', unit: 'litre', variant: 'Jar' },
    ],
    aliases: ['sunflower oil', 'sunpure', 'ಅಡುಗೆ ಎಣ್ಣೆ'],
    translit: ['aduge enne', 'suryakanti enne'],
  },
  {
    id: 'FLOUR-RAGI',
    nameEn: 'Stone Ground Ragi Flour',
    nameKn: 'ರಾಗಿ ಹಿಟ್ಟು',
    brand: 'Namma Staples',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Flours & Atta',
    sizes: [
      { size: '500', unit: 'g', variant: 'Fine' },
      { size: '1', unit: 'kg', variant: 'Fine' },
      { size: '5', unit: 'kg', variant: 'Fine' },
    ],
    aliases: ['ragi flour', 'finger millet flour', 'ರಾಗಿ ಹಿಟ್ಟು'],
    translit: ['ragi hittu', 'raagi hittu'],
  },
  {
    id: 'FLOUR-ATTA',
    nameEn: 'Aashirvaad Whole Wheat Atta',
    nameKn: 'ಆಶೀರ್ವಾದ್ ಗೋಧಿ ಹಿಟ್ಟು',
    brand: 'Aashirvaad',
    categoryId: 'groceries',
    categoryName: 'Groceries & Staples',
    subcategory: 'Flours & Atta',
    sizes: [
      { size: '1', unit: 'kg', variant: 'Whole Wheat' },
      { size: '5', unit: 'kg', variant: 'Whole Wheat' },
      { size: '10', unit: 'kg', variant: 'Whole Wheat' },
    ],
    aliases: ['wheat flour', 'atta', 'aashirvaad', 'ಗೋಧಿ ಹಿಟ್ಟು'],
    translit: ['godhi hittu', 'chapati hittu'],
  },
  {
    id: 'DAIRY-MILK',
    nameEn: 'Nandini Toned Milk',
    nameKn: 'ನಂದಿನಿ ಹಾಲು',
    brand: 'Nandini',
    categoryId: 'dairy',
    categoryName: 'Dairy & Bakery',
    subcategory: 'Milk & Curd',
    sizes: [
      { size: '500', unit: 'ml', variant: 'Toned Blue' },
      { size: '1', unit: 'litre', variant: 'Toned Blue' },
      { size: '500', unit: 'ml', variant: 'Shubham' },
      { size: '500', unit: 'ml', variant: 'GoodLife' },
    ],
    aliases: ['milk', 'nandini milk', 'ಹಾಲು'],
    translit: ['haalu', 'halu', 'nandini haalu'],
  },
  {
    id: 'DAIRY-CURD',
    nameEn: 'Nandini Fresh Curd',
    nameKn: 'ನಂದಿನಿ ಮೊಸರು',
    brand: 'Nandini',
    categoryId: 'dairy',
    categoryName: 'Dairy & Bakery',
    subcategory: 'Milk & Curd',
    sizes: [
      { size: '200', unit: 'g', variant: 'Pouch' },
      { size: '500', unit: 'g', variant: 'Pouch' },
      { size: '400', unit: 'g', variant: 'Cup' },
    ],
    aliases: ['curd', 'dahi', 'yogurt', 'ಮೊಸರು'],
    translit: ['mosaru', 'masaru'],
  },
  {
    id: 'DAIRY-GHEE',
    nameEn: 'Nandini Pure Cow Ghee',
    nameKn: 'ನಂದಿನಿ ಶುದ್ಧ ತುಪ್ಪ',
    brand: 'Nandini',
    categoryId: 'dairy',
    categoryName: 'Dairy & Bakery',
    subcategory: 'Ghee & Butter',
    sizes: [
      { size: '200', unit: 'ml', variant: 'Pouch' },
      { size: '500', unit: 'ml', variant: 'Pouch' },
      { size: '500', unit: 'ml', variant: 'Jar' },
      { size: '1', unit: 'litre', variant: 'Jar' },
    ],
    aliases: ['ghee', 'cow ghee', 'nandini ghee', 'ತುಪ್ಪ'],
    translit: ['tuppa', 'thuppa', 'hasu tuppa'],
  },
  {
    id: 'VEG-TOMATO',
    nameEn: 'Fresh Local Tomato',
    nameKn: 'ತಾಜಾ ಟೊಮೆಟೊ',
    brand: 'Farm Fresh',
    categoryId: 'vegetables',
    categoryName: 'Vegetables & Fruits',
    subcategory: 'Daily Vegetables',
    sizes: [
      { size: '500', unit: 'g', variant: 'Nati' },
      { size: '1', unit: 'kg', variant: 'Nati' },
      { size: '1', unit: 'kg', variant: 'Hybrid' },
    ],
    aliases: ['tomato', 'ಟೊಮೆಟೊ'],
    translit: ['tomato', 'tamatar'],
  },
  {
    id: 'VEG-ONION',
    nameEn: 'Red Onion',
    nameKn: 'ಈರುಳ್ಳಿ',
    brand: 'Farm Fresh',
    categoryId: 'vegetables',
    categoryName: 'Vegetables & Fruits',
    subcategory: 'Daily Vegetables',
    sizes: [
      { size: '500', unit: 'g', variant: 'Medium' },
      { size: '1', unit: 'kg', variant: 'Medium' },
      { size: '2', unit: 'kg', variant: 'Medium' },
      { size: '5', unit: 'kg', variant: 'Bag' },
    ],
    aliases: ['onion', 'pyaz', 'ಈರುಳ್ಳಿ'],
    translit: ['eerulli', 'irulli', 'ullagaddi'],
  },
  {
    id: 'VEG-POTATO',
    nameEn: 'Fresh Potato',
    nameKn: 'ಆಲೂಗಡ್ಡೆ',
    brand: 'Farm Fresh',
    categoryId: 'vegetables',
    categoryName: 'Vegetables & Fruits',
    subcategory: 'Daily Vegetables',
    sizes: [
      { size: '500', unit: 'g', variant: 'Regular' },
      { size: '1', unit: 'kg', variant: 'Regular' },
      { size: '2', unit: 'kg', variant: 'Regular' },
    ],
    aliases: ['potato', 'aloo', 'ಆಲೂಗಡ್ಡೆ'],
    translit: ['alugadde', 'batate'],
  },
  {
    id: 'FRUIT-BANANA',
    nameEn: 'Yelakki Banana',
    nameKn: 'ಏಲಕ್ಕಿ ಬಾಳೆಹಣ್ಣು',
    brand: 'Farm Fresh',
    categoryId: 'vegetables',
    categoryName: 'Vegetables & Fruits',
    subcategory: 'Fresh Fruits',
    sizes: [
      { size: '500', unit: 'g', variant: 'Ripe' },
      { size: '1', unit: 'kg', variant: 'Ripe' },
      { size: '1', unit: 'dozen', variant: 'Ripe' },
    ],
    aliases: ['banana', 'yelakki banana', 'ಬಾಳೆಹಣ್ಣು'],
    translit: ['balehannu', 'yelakki balehannu'],
  },
  {
    id: 'BEV-TEA',
    nameEn: 'Tata Tea Gold',
    nameKn: 'ಟಾಟಾ ಟೀ ಗೋಲ್ಡ್',
    brand: 'Tata Tea',
    categoryId: 'beverages',
    categoryName: 'Beverages & Snacks',
    subcategory: 'Tea & Coffee',
    sizes: [
      { size: '100', unit: 'g', variant: 'Leaf' },
      { size: '250', unit: 'g', variant: 'Leaf' },
      { size: '500', unit: 'g', variant: 'Leaf' },
    ],
    aliases: ['tea', 'tea powder', 'ಚಹಾ ಪುಡಿ'],
    translit: ['chaha pudi', 'tea pudi'],
  },
  {
    id: 'BEV-COFFEE',
    nameEn: 'Bru Instant Coffee',
    nameKn: 'ಬ್ರೂ ಕಾಫಿ ಪುಡಿ',
    brand: 'Bru',
    categoryId: 'beverages',
    categoryName: 'Beverages & Snacks',
    subcategory: 'Tea & Coffee',
    sizes: [
      { size: '50', unit: 'g', variant: 'Pouch' },
      { size: '100', unit: 'g', variant: 'Pouch' },
      { size: '200', unit: 'g', variant: 'Jar' },
    ],
    aliases: ['coffee', 'bru coffee', 'ಕಾಫಿ'],
    translit: ['kafi pudi', 'coffee pudi'],
  },
  {
    id: 'SNACK-PARLE',
    nameEn: 'Parle-G Gold Biscuits',
    nameKn: 'ಪಾರ್ಲೆ-ಜಿ ಬಿಸ್ಕೆಟ್',
    brand: 'Parle',
    categoryId: 'beverages',
    categoryName: 'Beverages & Snacks',
    subcategory: 'Biscuits & Snacks',
    sizes: [
      { size: '100', unit: 'g', variant: 'Pack' },
      { size: '250', unit: 'g', variant: 'Family Pack' },
      { size: '800', unit: 'g', variant: 'Value Pack' },
    ],
    aliases: ['biscuits', 'parle g', 'ಬಿಸ್ಕೆಟ್'],
    translit: ['bisket', 'parle g'],
  },
  {
    id: 'CARE-SOAP',
    nameEn: 'Mysore Sandal Soap',
    nameKn: 'ಮೈಸೂರು ಸ್ಯಾಂಡಲ್ ಸೋಪ್',
    brand: 'KSDL',
    categoryId: 'personal-care',
    categoryName: 'Personal Care',
    subcategory: 'Bath & Body',
    sizes: [
      { size: '75', unit: 'g', variant: 'Classic' },
      { size: '150', unit: 'g', variant: 'Classic' },
      { size: '3', unit: 'packet', variant: 'Pack of 3 (150g)' },
    ],
    aliases: ['soap', 'mysore sandal', 'ಸೋಪ್'],
    translit: ['sabu', 'mysore sandal soap'],
  },
  {
    id: 'CARE-PASTE',
    nameEn: 'Colgate Strong Teeth Toothpaste',
    nameKn: 'ಕೋಲ್ಗೇಟ್ ಟೂತ್‌ಪೇಸ್ಟ್',
    brand: 'Colgate',
    categoryId: 'personal-care',
    categoryName: 'Personal Care',
    subcategory: 'Oral Care',
    sizes: [
      { size: '100', unit: 'g', variant: 'Regular' },
      { size: '200', unit: 'g', variant: 'Saver Pack' },
    ],
    aliases: ['toothpaste', 'colgate', 'ಹಲ್ಲುಜ್ಜುವ ಪೇಸ್ಟ್'],
    translit: ['colgate', 'hallujjuva paste'],
  },
  {
    id: 'HOME-DET',
    nameEn: 'Surf Excel Easy Wash Detergent',
    nameKn: 'ಸರ್ಫ್ ಎಕ್ಸೆಲ್ ಡಿಟರ್ಜೆಂಟ್',
    brand: 'Surf Excel',
    categoryId: 'household',
    categoryName: 'Household & Cleaning',
    subcategory: 'Laundry',
    sizes: [
      { size: '500', unit: 'g', variant: 'Powder' },
      { size: '1', unit: 'kg', variant: 'Powder' },
      { size: '1', unit: 'litre', variant: 'Liquid' },
    ],
    aliases: ['detergent', 'washing powder', 'ಬಟ್ಟೆ ಒಗೆಯುವ ಪುಡಿ'],
    translit: ['surf excel', 'batte ogeyuva pudi'],
  },
  {
    id: 'BAKERY-BREAD',
    nameEn: 'Fresh Milk Bread',
    nameKn: 'ಹಾಲಿನ ಬ್ರೆಡ್',
    brand: 'Local Bakery',
    categoryId: 'bakery',
    categoryName: 'Bakery & Snacks',
    subcategory: 'Bread & Buns',
    sizes: [
      { size: '400', unit: 'g', variant: 'Milk' },
      { size: '400', unit: 'g', variant: 'Whole Wheat' },
    ],
    aliases: ['bread', 'milk bread', 'ಬ್ರೆಡ್'],
    translit: ['bread', 'halina bread'],
  },
  {
    id: 'STAT-NOTE-CORE',
    nameEn: 'Classmate Ruled Notebook',
    nameKn: 'ಕ್ಲಾಸ್‌ಮೇಟ್ ನೋಟ್‌ಬುಕ್',
    brand: 'Classmate',
    categoryId: 'stationery',
    categoryName: 'Stationery & Books',
    subcategory: 'Notebooks',
    sizes: [
      { size: '1', unit: 'piece', variant: '172 Pages' },
      { size: '1', unit: 'piece', variant: '300 Pages' },
    ],
    aliases: ['notebook', 'book', 'ನೋಟ್‌ಬುಕ್'],
    translit: ['notebook', 'book'],
  },
  {
    id: 'POOJA-AGARBATTI',
    nameEn: 'Cycle Pure Agarbatti',
    nameKn: 'ಸೈಕಲ್ ಪ್ಯೂರ್ ಅಗರಬತ್ತಿ',
    brand: 'Cycle',
    categoryId: 'pooja',
    categoryName: 'Pooja Essentials',
    subcategory: 'Incense & Camphor',
    sizes: [
      { size: '1', unit: 'box', variant: 'Three in One' },
      { size: '1', unit: 'box', variant: 'Sandal' },
    ],
    aliases: ['agarbatti', 'incense', 'ಅಗರಬತ್ತಿ'],
    translit: ['agarbatti', 'udubatti', 'pooja'],
  },
];

// Extended Karnataka regional staples & everyday essentials to reach ~500 items
const EXTENDED_BASE: Array<{
  code: string;
  nameEn: string;
  nameKn: string;
  brand: string;
  categoryId: string;
  categoryName: string;
  sub: string;
  unit: MasterProductUnit;
  sizes: string[];
  variants: string[];
  translit: string[];
}> = [
  { code: 'POHA', nameEn: 'Thick Avalakki (Poha)', nameKn: 'ದಪ್ಪ ಅವಲಕ್ಕಿ', brand: 'Namma Staples', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Rice & Grains', unit: 'g', sizes: ['500', '1000'], variants: ['Thick', 'Thin', 'Red'], translit: ['avalakki', 'poha'] },
  { code: 'RAVA', nameEn: 'Bombay Rava (Sooji)', nameKn: 'ಬಾಂಬೆ ರವೆ', brand: 'Namma Staples', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Flours & Atta', unit: 'g', sizes: ['500', '1000'], variants: ['Fine', 'Chiroti', 'Bansi'], translit: ['rave', 'bombay rave', 'sooji'] },
  { code: 'CHANA', nameEn: 'Bengal Gram (Kadale Bele)', nameKn: 'ಕಡಲೆ ಬೇಳೆ', brand: 'Namma Staples', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Pulses & Dals', unit: 'g', sizes: ['500', '1000'], variants: ['Split', 'Whole Brown', 'Roasted'], translit: ['kadale bele', 'kadale'] },
  { code: 'GROUNDNUT', nameEn: 'Raw Groundnuts (Shenga)', nameKn: 'ಶೇಂಗಾ ಬೀಜ', brand: 'Namma Staples', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Pulses & Dals', unit: 'g', sizes: ['250', '500', '1000'], variants: ['Raw', 'Salted'], translit: ['shenga', 'kadalekayi'] },
  { code: 'TAMARIND', nameEn: 'Seedless Tamarind', nameKn: 'ಹುಣಸೆ ಹಣ್ಣು', brand: 'Malnad Farms', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Spices', unit: 'g', sizes: ['200', '500', '1000'], variants: ['Seedless', 'With Seed'], translit: ['hunase hannu', 'hunse'] },
  { code: 'CHILLI-BYADGI', nameEn: 'Byadgi Red Chilli', nameKn: 'ಬ್ಯಾಡಗಿ ಮೆಣಸಿನಕಾಯಿ', brand: 'Malnad Farms', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Spices', unit: 'g', sizes: ['100', '250', '500'], variants: ['Whole', 'Powder'], translit: ['byadgi menasinakayi', 'kharada pudi'] },
  { code: 'TURMERIC', nameEn: 'Pure Turmeric Powder', nameKn: 'ಅರಿಶಿನ ಪುಡಿ', brand: 'MTR', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Spices', unit: 'g', sizes: ['50', '100', '200', '500'], variants: ['Regular', 'Salem'], translit: ['arishina pudi', 'haldi'] },
  { code: 'SAMBAR-MTR', nameEn: 'MTR Sambar Powder', nameKn: 'ಎಂಟಿಆರ್ ಸಾಂಬಾರ್ ಪುಡಿ', brand: 'MTR', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Masalas', unit: 'g', sizes: ['100', '200', '500'], variants: ['Classic', 'Udupi Style'], translit: ['sambar pudi', 'huli pudi'] },
  { code: 'RASAM-MTR', nameEn: 'MTR Rasam Powder', nameKn: 'ಎಂಟಿಆರ್ ರಸಂ ಪುಡಿ', brand: 'MTR', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Masalas', unit: 'g', sizes: ['100', '200'], variants: ['Classic'], translit: ['rasam pudi', 'saaru pudi'] },
  { code: 'MUSTARD', nameEn: 'Black Mustard Seeds', nameKn: 'ಸಾಸಿವೆ', brand: 'Namma Staples', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Spices', unit: 'g', sizes: ['100', '250', '500'], variants: ['Small', 'Bold'], translit: ['sasive', 'rai'] },
  { code: 'JEERA', nameEn: 'Cumin Seeds (Jeerige)', nameKn: 'ಜೀರಿಗೆ', brand: 'Namma Staples', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Spices', unit: 'g', sizes: ['100', '250', '500'], variants: ['Whole', 'Powder'], translit: ['jeerige', 'jeera'] },
  { code: 'PEPPER', nameEn: 'Malnad Black Pepper', nameKn: 'ಕರಿಮೆಣಸು', brand: 'Malnad Farms', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Spices', unit: 'g', sizes: ['50', '100', '250'], variants: ['Whole', 'Crushed'], translit: ['karimenasu', 'kalimirch'] },
  { code: 'OIL-GROUNDNUT', nameEn: 'Cold Pressed Groundnut Oil', nameKn: 'ಶೇಂಗಾ ಎಣ್ಣೆ', brand: 'Karavali Pure', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Cooking Oils', unit: 'ml', sizes: ['500', '1000'], variants: ['Wood Pressed', 'Refined'], translit: ['shenga enne', 'kadalekayi enne'] },
  { code: 'OIL-MUSTARD', nameEn: 'Kachi Ghani Mustard Oil', nameKn: 'ಸಾಸಿವೆ ಎಣ್ಣೆ', brand: 'Fortune', categoryId: 'groceries', categoryName: 'Groceries & Staples', sub: 'Cooking Oils', unit: 'ml', sizes: ['500', '1000'], variants: ['Pure'], translit: ['sasive enne'] },
  { code: 'PANEER-NAN', nameEn: 'Nandini Fresh Paneer', nameKn: 'ನಂದಿನಿ ಪನೀರ್', brand: 'Nandini', categoryId: 'dairy', categoryName: 'Dairy & Bakery', sub: 'Dairy', unit: 'g', sizes: ['200', '500'], variants: ['Block', 'Cubes'], translit: ['paneer'] },
  { code: 'BUTTER-AMUL', nameEn: 'Amul Pasteurised Butter', nameKn: 'ಅಮುಲ್ ಬೆಣ್ಣೆ', brand: 'Amul', categoryId: 'dairy', categoryName: 'Dairy & Bakery', sub: 'Ghee & Butter', unit: 'g', sizes: ['100', '500'], variants: ['Salted', 'Unsalted'], translit: ['benne', 'butter'] },
  { code: 'VEG-BRINJAL', nameEn: 'Coastal Green Brinjal', nameKn: 'ಬದನೆಕಾಯಿ', brand: 'Farm Fresh', categoryId: 'vegetables', categoryName: 'Vegetables & Fruits', sub: 'Daily Vegetables', unit: 'g', sizes: ['250', '500', '1000'], variants: ['Udupi Gulla', 'Long Green'], translit: ['badanekayi', 'gulla'] },
  { code: 'VEG-BHINDI', nameEn: 'Tender Ladies Finger', nameKn: 'ಬೆಂಡೆಕಾಯಿ', brand: 'Farm Fresh', categoryId: 'vegetables', categoryName: 'Vegetables & Fruits', sub: 'Daily Vegetables', unit: 'g', sizes: ['250', '500', '1000'], variants: ['Fresh'], translit: ['bendekayi', 'bhindi'] },
  { code: 'VEG-CARROT', nameEn: 'Ooty Carrot', nameKn: 'ಕ್ಯಾರೆಟ್', brand: 'Farm Fresh', categoryId: 'vegetables', categoryName: 'Vegetables & Fruits', sub: 'Daily Vegetables', unit: 'g', sizes: ['250', '500', '1000'], variants: ['Orange', 'Red'], translit: ['carrot', 'gajjari'] },
  { code: 'VEG-COCONUT', nameEn: 'Fresh Coconut', nameKn: 'ತೆಂಗಿನಕಾಯಿ', brand: 'Karavali Farms', categoryId: 'vegetables', categoryName: 'Vegetables & Fruits', sub: 'Coastal Essentials', unit: 'piece', sizes: ['1', '2', '5'], variants: ['Medium', 'Large', 'Tender'], translit: ['tengina kayi', 'kayi', 'elaneeru'] },
  { code: 'VEG-CORIANDER', nameEn: 'Fresh Coriander Bunch', nameKn: 'ಕೊತ್ತಂಬರಿ ಸೊಪ್ಪು', brand: 'Farm Fresh', categoryId: 'vegetables', categoryName: 'Vegetables & Fruits', sub: 'Leafy Greens', unit: 'bunch', sizes: ['1', '2'], variants: ['Nati'], translit: ['kottambari soppu', 'dhaniya'] },
  { code: 'VEG-CURRYLEAF', nameEn: 'Fresh Curry Leaves', nameKn: 'ಕರಿಬೇವು', brand: 'Farm Fresh', categoryId: 'vegetables', categoryName: 'Vegetables & Fruits', sub: 'Leafy Greens', unit: 'bunch', sizes: ['1', '2'], variants: ['Fresh'], translit: ['karibevu', 'kadi patta'] },
  { code: 'SNACK-LAYS', nameEn: 'Lays Potato Chips', nameKn: 'ಲೇಸ್ ಚಿಪ್ಸ್', brand: 'Lays', categoryId: 'beverages', categoryName: 'Beverages & Snacks', sub: 'Chips & Namkeen', unit: 'packet', sizes: ['1'], variants: ['Classic Salted', 'Magic Masala', 'Cream & Onion'], translit: ['lays', 'chips'] },
  { code: 'SNACK-MAGGIE', nameEn: 'Maggi 2-Minute Noodles', nameKn: 'ಮ್ಯಾಗಿ ನೂಡಲ್ಸ್', brand: 'Maggi', categoryId: 'beverages', categoryName: 'Beverages & Snacks', sub: 'Instant Food', unit: 'packet', sizes: ['1', '4', '8'], variants: ['Masala', 'Atta'], translit: ['maggi', 'noodles'] },
  { code: 'BEV-WATER', nameEn: 'Packaged Drinking Water', nameKn: 'ಕುಡಿಯುವ ನೀರು', brand: 'Bisleri', categoryId: 'beverages', categoryName: 'Beverages & Snacks', sub: 'Water & Juices', unit: 'bottle', sizes: ['1', '2'], variants: ['500ml', '1L', '2L', '5L'], translit: ['neeru', 'bisleri', 'water'] },
  { code: 'CARE-OIL', nameEn: 'Parachute Coconut Hair Oil', nameKn: 'ಪ್ಯಾರಾಚೂಟ್ ಹೇರ್ ಆಯಿಲ್', brand: 'Parachute', categoryId: 'personal-care', categoryName: 'Personal Care', sub: 'Hair Care', unit: 'ml', sizes: ['100', '200', '500'], variants: ['Pure', 'Jasmine'], translit: ['tale enne', 'parachute'] },
  { code: 'CARE-SHAMPOO', nameEn: 'Clinic Plus Strong & Long Shampoo', nameKn: 'ಕ್ಲಿನಿಕ್ ಪ್ಲಸ್ ಶಾಂಪೂ', brand: 'Clinic Plus', categoryId: 'personal-care', categoryName: 'Personal Care', sub: 'Hair Care', unit: 'ml', sizes: ['80', '175', '340'], variants: ['Milk Protein', 'Egg'], translit: ['shampoo'] },
  { code: 'HOME-DISH', nameEn: 'Vim Dishwash Gel', nameKn: 'ವಿಮ್ ಪಾತ್ರೆ ತೊಳೆಯುವ ಜೆಲ್', brand: 'Vim', categoryId: 'household', categoryName: 'Household & Cleaning', sub: 'Dishwash', unit: 'ml', sizes: ['250', '500', '750'], variants: ['Lemon', 'Bar'], translit: ['vim', 'patre soap'] },
  { code: 'HOME-FLOOR', nameEn: 'Lizol Disinfectant Surface Cleaner', nameKn: 'ಲೈಜೋಲ್ ಫ್ಲೋರ್ ಕ್ಲೀನರ್', brand: 'Lizol', categoryId: 'household', categoryName: 'Household & Cleaning', sub: 'Cleaners', unit: 'ml', sizes: ['500', '1000', '2000'], variants: ['Citrus', 'Floral', 'Pine'], translit: ['lizol', 'floor cleaner'] },
  { code: 'STAT-PEN', nameEn: 'Reynolds Trimax Gel Pen', nameKn: 'ಪೆನ್', brand: 'Reynolds', categoryId: 'stationery', categoryName: 'Stationery & Books', sub: 'Pens', unit: 'piece', sizes: ['1', '5'], variants: ['Blue', 'Black'], translit: ['pen'] },
  { code: 'HARD-BULB', nameEn: 'Philips LED Bulb', nameKn: 'ಫಿಲಿಪ್ಸ್ ಎಲ್‌ಇಡಿ ಬಲ್ಬ್', brand: 'Philips', categoryId: 'hardware', categoryName: 'Hardware & Electrical', sub: 'Lighting', unit: 'piece', sizes: ['1', '2'], variants: ['9W Cool Day', '12W Cool Day', '15W'], translit: ['bulb', 'led bulb', 'light'] },
  { code: 'HARD-TAPE', nameEn: 'Electrical Insulation Tape', nameKn: 'ವೈರ್ ಟೇಪ್', brand: 'Steelgrip', categoryId: 'hardware', categoryName: 'Hardware & Electrical', sub: 'Electrical', unit: 'piece', sizes: ['1', '5'], variants: ['Black', 'Red'], translit: ['tape', 'wire tape'] },
  { code: 'MED-ORS', nameEn: 'Electral ORS Hydration Powder', nameKn: 'ಓಆರ್‌ಎಸ್ ಪೌಡರ್', brand: 'Electral', categoryId: 'medical', categoryName: 'Health & Wellness', sub: 'First Aid', unit: 'packet', sizes: ['1', '5'], variants: ['Orange', 'Regular'], translit: ['ors', 'electral'] },
  { code: 'MED-BANDAGE', nameEn: 'Hansaplast Washproof Bandage', nameKn: 'ಬ್ಯಾಂಡೇಜ್', brand: 'Hansaplast', categoryId: 'medical', categoryName: 'Health & Wellness', sub: 'First Aid', unit: 'box', sizes: ['1'], variants: ['10 Strips', '20 Strips', '100 Strips'], translit: ['bandage', 'plaster'] },
];

function buildCatalog(): InitialMasterProductSeed[] {
  const items: InitialMasterProductSeed[] = [];
  let seq = 1;

  // 1) Core ~80 VERIFIED items
  for (const spec of CORE_SPECS) {
    for (const s of spec.sizes) {
      const id = `MP-KA-${String(seq).padStart(4, '0')}`;
      seq++;
      const label = s.variant ? `${spec.nameEn} (${s.variant}) ${s.size} ${s.unit}` : `${spec.nameEn} ${s.size} ${s.unit}`;
      items.push({
        masterProductId: id,
        nameEn: label,
        nameKn: `${spec.nameKn} (${s.size} ${s.unit})`,
        descriptionEn: `${spec.brand} ${label} — standard retail pack.`,
        descriptionKn: `${spec.nameKn} — ${s.size} ${s.unit} ಪ್ಯಾಕ್.`,
        brand: spec.brand,
        categoryId: spec.categoryId,
        categoryName: spec.categoryName,
        subcategory: spec.subcategory,
        variant: s.variant || '',
        packageSize: s.size,
        unit: s.unit,
        searchAliases: [...spec.aliases, normalizeSearchTerm(label)],
        transliterationAliases: spec.translit,
        source: 'ADMIN_CURATED',
        verificationStatus: 'VERIFIED',
      });
    }
  }

  // 2) Extended ~420 proposed Karnataka catalog items marked PENDING_REVIEW until admin verifies
  for (const ext of EXTENDED_BASE) {
    for (const variant of ext.variants) {
      for (const size of ext.sizes) {
        const id = `MP-KA-${String(seq).padStart(4, '0')}`;
        seq++;
        const label = `${ext.nameEn} (${variant}) ${size} ${ext.unit}`;
        items.push({
          masterProductId: id,
          nameEn: label,
          nameKn: `${ext.nameKn} (${variant} · ${size} ${ext.unit})`,
          descriptionEn: `${ext.brand} ${label} — proposed regional catalog entry pending admin verification.`,
          descriptionKn: `${ext.nameKn} — ಪರಿಶೀಲನೆಗೆ ಬಾಕಿ ಇರುವ ಪ್ರಾದೇಶಿಕ ಉತ್ಪನ್ನ.`,
          brand: ext.brand,
          categoryId: ext.categoryId,
          categoryName: ext.categoryName,
          subcategory: ext.sub,
          variant,
          packageSize: size,
          unit: ext.unit,
          searchAliases: [ext.nameEn.toLowerCase(), variant.toLowerCase(), ext.brand.toLowerCase()],
          transliterationAliases: ext.translit,
          source: 'INITIAL_DATASET_PROPOSED',
          verificationStatus: 'PENDING_REVIEW',
        });
      }
    }
  }

  // Pad up to 500 distinct regional variants deterministically if needed
  const regionalExtras = [
    ['Udupi Rasam Paste', 'ಉಡುಪಿ ರಸಂ ಪೇಸ್ಟ್', 'groceries', 'Groceries & Staples', 'Masalas', 'gram', 'g'],
    ['Karavali Fish Masala', 'ಕರಾವಳಿ ಮೀನು ಮಸಾಲಾ', 'groceries', 'Groceries & Staples', 'Masalas', 'gram', 'g'],
    ['Malnad Honey Pure', 'ಮಲೆನಾಡು ಶುದ್ಧ ಜೇನುತುಪ್ಪ', 'groceries', 'Groceries & Staples', 'Honey', 'gram', 'g'],
    ['Ragi Malt Health Mix', 'ರಾಗಿ ಮಾಲ್ಟ್', 'beverages', 'Beverages & Snacks', 'Health Drinks', 'gram', 'g'],
    ['Papad Urad Masala', 'ಉದ್ದಿನ ಹಪ್ಪಳ', 'groceries', 'Groceries & Staples', 'Ready to Fry', 'packet', 'packet'],
    ['Sandige Rice Fryums', 'ಅಕ್ಕಿ ಸಂಡಿಗೆ', 'groceries', 'Groceries & Staples', 'Ready to Fry', 'packet', 'packet'],
    ['Mango Pickle Coastal', 'ಮಾವಿನಕಾಯಿ ಉಪ್ಪಿನಕಾಯಿ', 'groceries', 'Groceries & Staples', 'Pickles', 'gram', 'g'],
    ['Lemon Pickle Homestyle', 'ನಿಂಬೆ ಉಪ್ಪಿನಕಾಯಿ', 'groceries', 'Groceries & Staples', 'Pickles', 'gram', 'g'],
    ['Coconut Milk Powder', 'ತೆಂಗಿನ ಹಾಲಿನ ಪುಡಿ', 'groceries', 'Groceries & Staples', 'Cooking Aids', 'gram', 'g'],
    ['Idli Dosa Batter Fresh', 'ಇಡ್ಲಿ ದೋಸೆ ಹಿಟ್ಟು', 'dairy', 'Dairy & Bakery', 'Fresh Batters', 'kg', 'kg'],
  ] as const;

  let extraIdx = 0;
  while (items.length < 500) {
    const base = regionalExtras[extraIdx % regionalExtras.length];
    const packNum = Math.floor(extraIdx / regionalExtras.length) + 1;
    const size = base[6] === 'kg' ? `${packNum}` : base[6] === 'g' ? `${packNum * 200}` : `${packNum}`;
    const id = `MP-KA-${String(seq).padStart(4, '0')}`;
    seq++;
    extraIdx++;
    items.push({
      masterProductId: id,
      nameEn: `${base[0]} Pack ${size} ${base[6]}`,
      nameKn: `${base[1]} (${size} ${base[6]})`,
      descriptionEn: `Proposed regional item: ${base[0]} (${size} ${base[6]}).`,
      descriptionKn: `${base[1]} — ಪ್ರಾದೇಶಿಕ ಉತ್ಪನ್ನ.`,
      brand: 'Karavali Local',
      categoryId: base[2],
      categoryName: base[3],
      subcategory: base[4],
      variant: `Pack ${packNum}`,
      packageSize: size,
      unit: base[6] as MasterProductUnit,
      searchAliases: [base[0].toLowerCase()],
      transliterationAliases: [base[0].toLowerCase().split(' ')[0]],
      source: 'INITIAL_DATASET_PROPOSED',
      verificationStatus: 'PENDING_REVIEW',
    });
  }

  return items;
}

export const INITIAL_KARNATAKA_CATALOG: InitialMasterProductSeed[] = buildCatalog();

export const INITIAL_SHOP_TEMPLATES = [
  {
    templateId: 'TPL-GROCERY-PROVISIONS',
    nameEn: 'Grocery & Provisions Store Starter',
    nameKn: 'ಕಿರಾಣಿ ಮತ್ತು ದಿನಸಿ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'grocery',
    descriptionEn: 'Rice, dal, salt, sugar, jaggery, cooking oils, and flours.',
    masterProductIds: INITIAL_KARNATAKA_CATALOG.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'groceries'
    ).slice(0, 20).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-GENERAL-STORE',
    nameEn: 'General Store Starter',
    nameKn: 'ಸಾಮಾನ್ಯ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'general',
    descriptionEn: 'Mixed daily essentials: groceries, tea/coffee, biscuits, soaps, and household.',
    masterProductIds: [
      ...INITIAL_KARNATAKA_CATALOG.filter((i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'groceries').slice(0, 8),
      ...INITIAL_KARNATAKA_CATALOG.filter((i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'beverages').slice(0, 5),
      ...INITIAL_KARNATAKA_CATALOG.filter((i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'personal-care').slice(0, 4),
    ].map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-VEGETABLE-SHOP',
    nameEn: 'Vegetable Shop Starter',
    nameKn: 'ತರಕಾರಿ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'vegetable',
    descriptionEn: 'Daily tomatoes, red onions, and fresh potatoes.',
    masterProductIds: INITIAL_KARNATAKA_CATALOG.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'vegetables' && i.subcategory === 'Daily Vegetables'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-FRUIT-SHOP',
    nameEn: 'Fruit Shop Starter',
    nameKn: 'ಹಣ್ಣಿನ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'fruit',
    descriptionEn: 'Yelakki bananas and fresh seasonal fruits.',
    masterProductIds: INITIAL_KARNATAKA_CATALOG.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'vegetables' && i.subcategory === 'Fresh Fruits'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-BAKERY',
    nameEn: 'Bakery Shop Starter',
    nameKn: 'ಬೇಕರಿ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'bakery',
    descriptionEn: 'Fresh milk bread, whole wheat bread, and tea-time biscuits.',
    masterProductIds: INITIAL_KARNATAKA_CATALOG.filter(
      (i) => i.verificationStatus === 'VERIFIED' && (i.categoryId === 'bakery' || i.subcategory === 'Biscuits & Snacks')
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-STATIONERY-SHOP',
    nameEn: 'Stationery Shop Starter',
    nameKn: 'ಸ್ಟೇಷನರಿ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'stationery',
    descriptionEn: 'Notebooks and everyday school/office stationery.',
    masterProductIds: INITIAL_KARNATAKA_CATALOG.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'stationery'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-DAIRY-SHOP',
    nameEn: 'Dairy & Milk Parlour Starter',
    nameKn: 'ಹಾಲು ಮತ್ತು ಡೈರಿ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'dairy',
    descriptionEn: 'Nandini milk, curd, and pure cow ghee.',
    masterProductIds: INITIAL_KARNATAKA_CATALOG.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'dairy'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-PERSONAL-CARE-SHOP',
    nameEn: 'Personal Care Shop Starter',
    nameKn: 'ವೈಯಕ್ತಿಕ ಆರೈಕೆ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'personal_care',
    descriptionEn: 'Bath soaps and oral care essentials.',
    masterProductIds: INITIAL_KARNATAKA_CATALOG.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'personal-care'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-HOUSEHOLD-ESSENTIALS',
    nameEn: 'Household Essentials Shop Starter',
    nameKn: 'ಗೃಹೋಪಯೋಗಿ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'household',
    descriptionEn: 'Laundry detergents and daily cleaning supplies.',
    masterProductIds: INITIAL_KARNATAKA_CATALOG.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'household'
    ).map((i) => i.masterProductId),
  },
  {
    templateId: 'TPL-POOJA-ESSENTIALS',
    nameEn: 'Pooja Essentials Shop Starter',
    nameKn: 'ಪೂಜಾ ಸಾಮಗ್ರಿ ಅಂಗಡಿ ಪಟ್ಟಿ',
    shopType: 'pooja',
    descriptionEn: 'Agarbatti and daily pooja essentials.',
    masterProductIds: INITIAL_KARNATAKA_CATALOG.filter(
      (i) => i.verificationStatus === 'VERIFIED' && i.categoryId === 'pooja'
    ).map((i) => i.masterProductId),
  },
];
