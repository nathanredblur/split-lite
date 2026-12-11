/**
 * Splitwise's categories, as its CSV export names them, to the app's (see CATEGORY_SECTIONS in
 * mobile/src/components/add-expense/categories.ts). A section's "Other" is the section's own key.
 */
const SPLITWISE_CATEGORIES: Record<string, string> = {
  General: 'general',

  Games: 'games',
  Movies: 'movies',
  Music: 'music',
  Sports: 'sports',
  'Entertainment - Other': 'entertainment',

  'Dining out': 'diningOut',
  Groceries: 'groceries',
  Liquor: 'liquor',
  'Food and drink - Other': 'food',

  Electronics: 'electronics',
  Furniture: 'furniture',
  'Household supplies': 'supplies',
  Maintenance: 'maintenance',
  Mortgage: 'mortgage',
  Pets: 'pets',
  Rent: 'rent',
  Services: 'services',
  'Home - Other': 'home',

  Childcare: 'childcare',
  Clothing: 'clothing',
  Education: 'education',
  Gifts: 'gifts',
  Insurance: 'life',
  'Medical expenses': 'medical',
  Taxes: 'taxes',
  'Life - Other': 'life',

  Bicycle: 'travel',
  'Bus/train': 'bus',
  Car: 'car',
  'Gas/fuel': 'fuel',
  Hotel: 'travel',
  Parking: 'parking',
  Plane: 'plane',
  Taxi: 'taxi',
  'Transportation - Other': 'travel',

  Cleaning: 'cleaning',
  Electricity: 'electricity',
  'Heat/gas': 'gas',
  Trash: 'trash',
  'TV/Phone/Internet': 'internet',
  Water: 'water',
  'Utilities - Other': 'utilities',
};

/** The app's category for a Splitwise one; any the app has no match for is `general`. */
export const toAppCategory = (splitwiseCategory: string) =>
  SPLITWISE_CATEGORIES[splitwiseCategory.trim()] ?? 'general';
