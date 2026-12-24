import type { AttributeDataType } from '@/models/CategoryAttribute';

export interface UniversalCategorySeed {
  slug: string;
  name: string;
  nameEn: string;
  nameKn: string;
  description: string;
  iconName: string;
  parentSlug: string | null;
  displayOrder: number;
  searchAliases: string[];
}

export interface UniversalAttributeSeed {
  categorySlug: string;
  attributeKey: string;
  labelEn: string;
  labelKn: string;
  dataType: AttributeDataType;
  required: boolean;
  allowedValues?: string[];
  minValue?: number;
  maxValue?: number;
  applicableUnits?: string[];
  searchable?: boolean;
  filterable?: boolean;
  variantDefining?: boolean;
  displayOrder: number;
}

export const UNIVERSAL_CATEGORIES: UniversalCategorySeed[] = [
  // 24 Top-level Universal Retail Categories
  { slug: 'groceries', name: 'Grocery & Provisions', nameEn: 'Grocery & Provisions', nameKn: 'ಕಿರಾಣಿ ಮತ್ತು ದಿನಸಿ', description: 'Rice, dals, oils, flours, spices, and staples', iconName: 'ShoppingBag', parentSlug: null, displayOrder: 1, searchAliases: ['kirana', 'dinasi', 'grocery', 'staples'] },
  { slug: 'vegetables', name: 'Vegetables', nameEn: 'Vegetables', nameKn: 'ತರಕಾರಿಗಳು', description: 'Fresh daily vegetables and leafy greens', iconName: 'Leaf', parentSlug: null, displayOrder: 2, searchAliases: ['tarkari', 'veggies', 'greens'] },
  { slug: 'fruits', name: 'Fruits', nameEn: 'Fruits', nameKn: 'ಹಣ್ಣುಗಳು', description: 'Fresh seasonal and local fruits', iconName: 'Apple', parentSlug: null, displayOrder: 3, searchAliases: ['hannu', 'fruits', 'banana'] },
  { slug: 'bakery', name: 'Bakery', nameEn: 'Bakery', nameKn: 'ಬೇಕರಿ', description: 'Bread, buns, rusk, cakes, and baked snacks', iconName: 'Cake', parentSlug: null, displayOrder: 4, searchAliases: ['bread', 'bakery', 'bun'] },
  { slug: 'dairy', name: 'Dairy', nameEn: 'Dairy', nameKn: 'ಹಾಲು ಮತ್ತು ಡೈರಿ', description: 'Milk, curd, ghee, butter, and paneer', iconName: 'Milk', parentSlug: null, displayOrder: 5, searchAliases: ['haalu', 'mosaru', 'tuppa', 'dairy'] },
  { slug: 'beverages', name: 'Snacks & Beverages', nameEn: 'Snacks & Beverages', nameKn: 'ತಿಂಡಿ ಮತ್ತು ಪಾನೀಯಗಳು', description: 'Tea, coffee, biscuits, chips, and drinks', iconName: 'Coffee', parentSlug: null, displayOrder: 6, searchAliases: ['tea', 'coffee', 'snacks', 'biscuits'] },
  { slug: 'stationery', name: 'Stationery', nameEn: 'Stationery', nameKn: 'ಸ್ಟೇಷನರಿ ಮತ್ತು ಪುಸ್ತಕಗಳು', description: 'Notebooks, pens, pencils, and school/office supplies', iconName: 'BookOpen', parentSlug: null, displayOrder: 7, searchAliases: ['notebook', 'pen', 'books'] },
  { slug: 'personal-care', name: 'Personal Care', nameEn: 'Personal Care', nameKn: 'ವೈಯಕ್ತಿಕ ಆರೈಕೆ', description: 'Soaps, toothpaste, hair oil, and hygiene', iconName: 'Sparkles', parentSlug: null, displayOrder: 8, searchAliases: ['soap', 'shampoo', 'toothpaste'] },
  { slug: 'household', name: 'Household Cleaning', nameEn: 'Household Cleaning', nameKn: 'ಮನೆ ಸ್ವಚ್ಛತೆ', description: 'Detergents, dishwash, floor cleaners, and brooms', iconName: 'Home', parentSlug: null, displayOrder: 9, searchAliases: ['detergent', 'cleaner', 'vim', 'lizol'] },
  { slug: 'pooja', name: 'Pooja Essentials', nameEn: 'Pooja Essentials', nameKn: 'ಪೂಜಾ ಸಾಮಗ್ರಿಗಳು', description: 'Agarbatti, camphor, oil, wicks, and pooja items', iconName: 'Flame', parentSlug: null, displayOrder: 10, searchAliases: ['agarbatti', 'pooja', 'karpoora'] },
  { slug: 'hardware', name: 'Hardware', nameEn: 'Hardware', nameKn: 'ಹಾರ್ಡ್‌ವೇರ್', description: 'Fasteners, hand tools, locks, tapes, and adhesives', iconName: 'Hammer', parentSlug: null, displayOrder: 11, searchAliases: ['tools', 'screws', 'nails', 'hardware'] },
  { slug: 'electrical', name: 'Electrical', nameEn: 'Electrical', nameKn: 'ವಿದ್ಯುತ್ ಸಾಮಗ್ರಿಗಳು', description: 'LED bulbs, switches, cables, fans, and boards', iconName: 'Zap', parentSlug: null, displayOrder: 12, searchAliases: ['bulb', 'switch', 'wire', 'fan', 'electrical'] },
  { slug: 'plumbing', name: 'Plumbing', nameEn: 'Plumbing', nameKn: 'ಪ್ಲಂಬಿಂಗ್ ಸಾಮಗ್ರಿಗಳು', description: 'PVC pipes, elbows, taps, valves, and sealants', iconName: 'Wrench', parentSlug: null, displayOrder: 13, searchAliases: ['pipe', 'tap', 'valve', 'plumbing'] },
  { slug: 'mobile-accessories', name: 'Mobile Accessories', nameEn: 'Mobile Accessories', nameKn: 'ಮೊಬೈಲ್ ಪರಿಕರಗಳು', description: 'Chargers, USB cables, earphones, and covers', iconName: 'Smartphone', parentSlug: null, displayOrder: 14, searchAliases: ['charger', 'cable', 'earphones', 'mobile'] },
  { slug: 'electronics', name: 'Electronics', nameEn: 'Electronics', nameKn: 'ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್', description: 'Small appliances, batteries, torches, and gadgets', iconName: 'Tv', parentSlug: null, displayOrder: 15, searchAliases: ['electronics', 'torch', 'battery', 'iron'] },
  { slug: 'clothing', name: 'Clothing', nameEn: 'Clothing', nameKn: 'ಬಟ್ಟೆಗಳು', description: 'Mens, womens, kids, and traditional apparel', iconName: 'Shirt', parentSlug: null, displayOrder: 16, searchAliases: ['shirt', 'saree', 'dhoti', 'clothing'] },
  { slug: 'footwear', name: 'Footwear', nameEn: 'Footwear', nameKn: 'ಪಾದರಕ್ಷೆಗಳು', description: 'Sandals, slippers, school shoes, and rainwear', iconName: 'Footprints', parentSlug: null, displayOrder: 17, searchAliases: ['chappal', 'shoes', 'sandals', 'footwear'] },
  { slug: 'automobile', name: 'Automobile Spare Parts', nameEn: 'Automobile Spare Parts', nameKn: 'ವಾಹನ ಬಿಡಿಭಾಗಗಳು', description: 'Two-wheeler and four-wheeler spares, filters, and oils', iconName: 'Car', parentSlug: null, displayOrder: 18, searchAliases: ['bike parts', 'spark plug', 'engine oil', 'auto'] },
  { slug: 'agriculture', name: 'Agricultural Supplies', nameEn: 'Agricultural Supplies', nameKn: 'ಕೃಷಿ ಸಾಮಗ್ರಿಗಳು', description: 'Farm tools, sprayers, seeds, and irrigation fittings', iconName: 'Sprout', parentSlug: null, displayOrder: 19, searchAliases: ['krishi', 'farm', 'seeds', 'sprayer'] },
  { slug: 'kitchenware', name: 'Kitchenware', nameEn: 'Kitchenware', nameKn: 'ಅಡುಗೆಮನೆ ಸಾಮಗ್ರಿಗಳು', description: 'Utensils, cookers, flasks, and storage containers', iconName: 'Utensils', parentSlug: null, displayOrder: 20, searchAliases: ['vessels', 'cooker', 'steel', 'kitchen'] },
  { slug: 'home-furnishings', name: 'Home Furnishings', nameEn: 'Home Furnishings', nameKn: 'ಗೃಹಾಲಂಕಾರ ವಸ್ತುಗಳು', description: 'Bedsheets, towels, mats, and curtains', iconName: 'Bed', parentSlug: null, displayOrder: 21, searchAliases: ['bedsheet', 'towel', 'mat'] },
  { slug: 'toys', name: 'Toys & Games', nameEn: 'Toys & Games', nameKn: 'ಆಟಿಕೆಗಳು', description: 'Educational toys, board games, and kids play items', iconName: 'Gamepad2', parentSlug: null, displayOrder: 22, searchAliases: ['toys', 'games', 'aatike'] },
  { slug: 'sports', name: 'Sports Accessories', nameEn: 'Sports Accessories', nameKn: 'ಕ್ರೀಡಾ ಸಾಮಗ್ರಿಗಳು', description: 'Cricket, badminton, football, and fitness gear', iconName: 'Trophy', parentSlug: null, displayOrder: 23, searchAliases: ['cricket', 'badminton', 'ball', 'sports'] },
  { slug: 'general', name: 'General Merchandise', nameEn: 'General Merchandise', nameKn: 'ಸಾಮಾನ್ಯ ವಸ್ತುಗಳು', description: 'Umbrellas, raincoats, bags, and assorted local goods', iconName: 'Package', parentSlug: null, displayOrder: 24, searchAliases: ['umbrella', 'bag', 'general'] },

  // Representative Subcategories
  { slug: 'electrical-lighting', name: 'Lighting', nameEn: 'Lighting', nameKn: 'ಬೆಳಕಿನ ಸಾಮಗ್ರಿಗಳು', description: 'LED bulbs, tube lights, and emergency lights', iconName: 'Zap', parentSlug: 'electrical', displayOrder: 1, searchAliases: ['bulb', 'led'] },
  { slug: 'electrical-switches', name: 'Switches', nameEn: 'Switches', nameKn: 'ಸ್ವಿಚ್‌ಗಳು', description: 'Modular switches and sockets', iconName: 'Zap', parentSlug: 'electrical', displayOrder: 2, searchAliases: ['switch', 'socket'] },
  { slug: 'electrical-wiring', name: 'Wiring', nameEn: 'Wiring', nameKn: 'ವೈರಿಂಗ್', description: 'Copper wires and PVC conduits', iconName: 'Zap', parentSlug: 'electrical', displayOrder: 3, searchAliases: ['wire', 'cable'] },
  { slug: 'electrical-fans', name: 'Fans', nameEn: 'Fans', nameKn: 'ಫ್ಯಾನ್‌ಗಳು', description: 'Ceiling, table, and pedestal fans', iconName: 'Zap', parentSlug: 'electrical', displayOrder: 4, searchAliases: ['fan'] },
  { slug: 'electrical-extension-boards', name: 'Extension Boards', nameEn: 'Extension Boards', nameKn: 'ಎಕ್ಸ್‌ಟೆನ್ಶನ್ ಬೋರ್ಡ್', description: 'Surge protectors and power strips', iconName: 'Zap', parentSlug: 'electrical', displayOrder: 5, searchAliases: ['extension', 'spike guard'] },
  { slug: 'clothing-mens', name: "Men's Clothing", nameEn: "Men's Clothing", nameKn: 'ಪುರುಷರ ಬಟ್ಟೆ', description: 'Shirts, trousers, dhotis, and t-shirts', iconName: 'Shirt', parentSlug: 'clothing', displayOrder: 1, searchAliases: ['mens', 'shirt'] },
  { slug: 'clothing-womens', name: "Women's Clothing", nameEn: "Women's Clothing", nameKn: 'ಮಹಿಳೆಯರ ಬಟ್ಟೆ', description: 'Sarees, kurtis, and daily wear', iconName: 'Shirt', parentSlug: 'clothing', displayOrder: 2, searchAliases: ['womens', 'saree', 'kurti'] },
  { slug: 'clothing-childrens', name: "Children's Clothing", nameEn: "Children's Clothing", nameKn: 'ಮಕ್ಕಳ ಬಟ್ಟೆ', description: 'Kids daily and school wear', iconName: 'Shirt', parentSlug: 'clothing', displayOrder: 3, searchAliases: ['kids'] },
  { slug: 'clothing-traditional', name: 'Traditional Clothing', nameEn: 'Traditional Clothing', nameKn: 'ಸಾಂಪ್ರದಾಯಿಕ ಬಟ್ಟೆ', description: 'Panche, silk sarees, and festive wear', iconName: 'Shirt', parentSlug: 'clothing', displayOrder: 4, searchAliases: ['traditional', 'panche'] },
];

export const UNIVERSAL_CATEGORY_ATTRIBUTES: UniversalAttributeSeed[] = [
  // Grocery
  { categorySlug: 'groceries', attributeKey: 'net_weight', labelEn: 'Net Weight', labelKn: 'ನಿವ್ವಳ ತೂಕ', dataType: 'measurement', required: false, applicableUnits: ['g', 'kg', 'ml', 'litre'], searchable: true, filterable: false, variantDefining: true, displayOrder: 1 },
  { categorySlug: 'groceries', attributeKey: 'pack_quantity', labelEn: 'Pack Quantity', labelKn: 'ಪ್ಯಾಕ್ ಪ್ರಮಾಣ', dataType: 'integer', required: false, minValue: 1, maxValue: 500, searchable: false, filterable: false, variantDefining: true, displayOrder: 2 },

  // Vegetables & Fruits
  { categorySlug: 'vegetables', attributeKey: 'variety', labelEn: 'Variety', labelKn: 'ತಳಿ / ವಿಧ', dataType: 'short_text', required: false, searchable: true, filterable: true, variantDefining: true, displayOrder: 1 },
  { categorySlug: 'vegetables', attributeKey: 'grade', labelEn: 'Grade', labelKn: 'ಗುಣಮಟ್ಟ ದರ್ಜೆ', dataType: 'single_select', required: false, allowedValues: ['Grade A', 'Regular', 'Organic'], searchable: false, filterable: true, variantDefining: false, displayOrder: 2 },
  { categorySlug: 'fruits', attributeKey: 'variety', labelEn: 'Variety', labelKn: 'ತಳಿ / ವಿಧ', dataType: 'short_text', required: false, searchable: true, filterable: true, variantDefining: true, displayOrder: 1 },

  // Clothing
  { categorySlug: 'clothing', attributeKey: 'size', labelEn: 'Size', labelKn: 'ಅಳತೆ', dataType: 'single_select', required: true, allowedValues: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free Size'], searchable: true, filterable: true, variantDefining: true, displayOrder: 1 },
  { categorySlug: 'clothing', attributeKey: 'color', labelEn: 'Color', labelKn: 'ಬಣ್ಣ', dataType: 'short_text', required: true, searchable: true, filterable: true, variantDefining: true, displayOrder: 2 },
  { categorySlug: 'clothing', attributeKey: 'fabric', labelEn: 'Fabric', labelKn: 'ಬಟ್ಟೆಯ ವಿಧ', dataType: 'single_select', required: true, allowedValues: ['Cotton', 'Linen', 'Polyester', 'Silk', 'Cotton Blend', 'Denim'], searchable: true, filterable: true, variantDefining: false, displayOrder: 3 },
  { categorySlug: 'clothing', attributeKey: 'fit', labelEn: 'Fit', labelKn: 'ಫಿಟ್', dataType: 'single_select', required: false, allowedValues: ['Regular', 'Slim', 'Relaxed'], searchable: false, filterable: true, variantDefining: false, displayOrder: 4 },
  { categorySlug: 'clothing', attributeKey: 'intended_for', labelEn: 'Intended For', labelKn: 'ಯಾರಿಗಾಗಿ', dataType: 'single_select', required: false, allowedValues: ['Men', 'Women', 'Children', 'Unisex'], searchable: true, filterable: true, variantDefining: false, displayOrder: 5 },

  // Footwear
  { categorySlug: 'footwear', attributeKey: 'size', labelEn: 'Footwear Size', labelKn: 'ಪಾದರಕ್ಷೆ ಅಳತೆ', dataType: 'short_text', required: true, searchable: true, filterable: true, variantDefining: true, displayOrder: 1 },
  { categorySlug: 'footwear', attributeKey: 'size_system', labelEn: 'Size System', labelKn: 'ಅಳತೆ ಪದ್ಧತಿ', dataType: 'single_select', required: true, allowedValues: ['UK/India', 'EU', 'Kids'], searchable: false, filterable: true, variantDefining: false, displayOrder: 2 },
  { categorySlug: 'footwear', attributeKey: 'color', labelEn: 'Color', labelKn: 'ಬಣ್ಣ', dataType: 'short_text', required: true, searchable: true, filterable: true, variantDefining: true, displayOrder: 3 },
  { categorySlug: 'footwear', attributeKey: 'material', labelEn: 'Material', labelKn: 'ಸಾಮಗ್ರಿ', dataType: 'single_select', required: false, allowedValues: ['Rubber', 'EVA', 'Leather', 'Synthetic', 'Canvas'], searchable: true, filterable: true, variantDefining: false, displayOrder: 4 },

  // Electrical
  { categorySlug: 'electrical', attributeKey: 'wattage', labelEn: 'Wattage (W)', labelKn: 'ವ್ಯಾಟೇಜ್ (W)', dataType: 'integer', required: true, minValue: 1, maxValue: 5000, searchable: true, filterable: true, variantDefining: true, displayOrder: 1 },
  { categorySlug: 'electrical', attributeKey: 'voltage', labelEn: 'Voltage', labelKn: 'ವೋಲ್ಟೇಜ್', dataType: 'short_text', required: false, searchable: false, filterable: true, variantDefining: false, displayOrder: 2 },
  { categorySlug: 'electrical', attributeKey: 'socket_type', labelEn: 'Socket / Base Type', labelKn: 'ಸಾಕೆಟ್ ವಿಧ', dataType: 'single_select', required: false, allowedValues: ['B22', 'E27', '2-Pin', '3-Pin 6A', '3-Pin 16A', 'Modular'], searchable: true, filterable: true, variantDefining: true, displayOrder: 3 },
  { categorySlug: 'electrical', attributeKey: 'model_number', labelEn: 'Model Number', labelKn: 'ಮಾಡೆಲ್ ಸಂಖ್ಯೆ', dataType: 'short_text', required: false, searchable: true, filterable: false, variantDefining: false, displayOrder: 4 },

  // Electronics & Mobile Accessories
  { categorySlug: 'electronics', attributeKey: 'model_number', labelEn: 'Model Number', labelKn: 'ಮಾಡೆಲ್ ಸಂಖ್ಯೆ', dataType: 'short_text', required: true, searchable: true, filterable: false, variantDefining: true, displayOrder: 1 },
  { categorySlug: 'electronics', attributeKey: 'tech_specs', labelEn: 'Technical Specifications', labelKn: 'ತಾಂತ್ರಿಕ ವಿವರಗಳು', dataType: 'long_text', required: false, searchable: true, filterable: false, variantDefining: false, displayOrder: 2 },
  { categorySlug: 'mobile-accessories', attributeKey: 'connector_type', labelEn: 'Connector / Port', labelKn: 'ಕನೆಕ್ಟರ್ ವಿಧ', dataType: 'single_select', required: true, allowedValues: ['USB-C', 'Micro-USB', 'Lightning', '3.5mm Aux', 'Universal'], searchable: true, filterable: true, variantDefining: true, displayOrder: 1 },

  // Hardware & Plumbing
  { categorySlug: 'hardware', attributeKey: 'material', labelEn: 'Material', labelKn: 'ಸಾಮಗ್ರಿ', dataType: 'single_select', required: true, allowedValues: ['Mild Steel', 'Stainless Steel', 'Brass', 'PVC', 'Wood', 'Plastic'], searchable: true, filterable: true, variantDefining: false, displayOrder: 1 },
  { categorySlug: 'hardware', attributeKey: 'dimensions', labelEn: 'Dimensions', labelKn: 'ಅಳತೆ', dataType: 'short_text', required: false, searchable: true, filterable: false, variantDefining: true, displayOrder: 2 },
  { categorySlug: 'hardware', attributeKey: 'pack_quantity', labelEn: 'Pack Quantity', labelKn: 'ಪ್ಯಾಕ್ ಪ್ರಮಾಣ', dataType: 'integer', required: false, minValue: 1, maxValue: 1000, searchable: false, filterable: false, variantDefining: true, displayOrder: 3 },
  { categorySlug: 'plumbing', attributeKey: 'diameter', labelEn: 'Pipe / Fitting Diameter', labelKn: 'ವ್ಯಾಸ (Diameter)', dataType: 'single_select', required: true, allowedValues: ['0.5 inch', '0.75 inch', '1 inch', '1.5 inch', '2 inch', '4 inch'], searchable: true, filterable: true, variantDefining: true, displayOrder: 1 },
  { categorySlug: 'plumbing', attributeKey: 'material', labelEn: 'Material', labelKn: 'ಸಾಮಗ್ರಿ', dataType: 'single_select', required: true, allowedValues: ['PVC', 'CPVC', 'UPVC', 'Brass', 'Stainless Steel'], searchable: true, filterable: true, variantDefining: false, displayOrder: 2 },

  // Automobile Spare Parts
  { categorySlug: 'automobile', attributeKey: 'part_number', labelEn: 'Part Number', labelKn: 'ಭಾಗದ ಸಂಖ್ಯೆ', dataType: 'short_text', required: true, searchable: true, filterable: true, variantDefining: true, displayOrder: 1 },
  { categorySlug: 'automobile', attributeKey: 'compatible_models', labelEn: 'Compatible Vehicle Models', labelKn: 'ಹೊಂದಿಕೊಳ್ಳುವ ವಾಹನಗಳು', dataType: 'multi_select', required: true, allowedValues: ['Honda Activa', 'Hero Splendor', 'Bajaj Pulsar', 'TVS Jupiter', 'Maruti Alto', 'Universal Two-Wheeler'], searchable: true, filterable: true, variantDefining: false, displayOrder: 2 },
  { categorySlug: 'automobile', attributeKey: 'model_years', labelEn: 'Applicable Model Years', labelKn: 'ಮಾದರಿ ವರ್ಷಗಳು', dataType: 'short_text', required: false, searchable: false, filterable: false, variantDefining: false, displayOrder: 3 },

  // Stationery
  { categorySlug: 'stationery', attributeKey: 'page_count', labelEn: 'Page Count', labelKn: 'ಪುಟಗಳ ಸಂಖ್ಯೆ', dataType: 'integer', required: false, minValue: 1, maxValue: 2000, searchable: false, filterable: true, variantDefining: true, displayOrder: 1 },
  { categorySlug: 'stationery', attributeKey: 'color', labelEn: 'Ink / Cover Color', labelKn: 'ಬಣ್ಣ', dataType: 'short_text', required: false, searchable: true, filterable: true, variantDefining: true, displayOrder: 2 },

  // Agriculture
  { categorySlug: 'agriculture', attributeKey: 'tool_type', labelEn: 'Tool / Supply Type', labelKn: 'ಕೃಷಿ ಉಪಕರಣ ವಿಧ', dataType: 'single_select', required: true, allowedValues: ['Hand Tool', 'Sprayer', 'Irrigation Fitting', 'Seeds', 'Crop Protection'], searchable: true, filterable: true, variantDefining: false, displayOrder: 1 },
  { categorySlug: 'agriculture', attributeKey: 'dimensions', labelEn: 'Dimensions / Capacity', labelKn: 'ಅಳತೆ / ಸಾಮರ್ಥ್ಯ', dataType: 'short_text', required: false, searchable: true, filterable: false, variantDefining: true, displayOrder: 2 },
];
