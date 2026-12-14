// A product's category and type (subcategory): a grocery store's bedsheets go under
// Home & decor → Bedding. Keep in sync with backend/apps/backend/src/lib/categories.ts.

export const SUBCATEGORIES: Record<string, string[]> = {
  'Fashion & clothing': ["Women's clothing", "Men's clothing", "Kids' clothing", 'Ankara & African prints', 'Shoes', 'Bags', 'Jewellery & accessories', 'Fabrics'],
  'Beauty & hair': ['Wigs & hair', 'Hair care', 'Skincare', 'Makeup', 'Lashes & nails', 'Fragrance'],
  'Food & drinks': ['Groceries', 'Snacks', 'Drinks', 'Spices & soup ingredients', 'Cakes & pastries', 'Meals'],
  'Home & decor': ['Kitchen & utensils', 'Bedding', 'Furniture', 'Decor', 'Bathroom', 'Cleaning'],
  'Art & crafts': ['Paintings', 'Sculpture', 'Crafts', 'Prints'],
  'Digital products': ['E-books', 'Courses', 'Templates', 'Music'],
};
export const PRODUCT_CATEGORIES = Object.keys(SUBCATEGORIES);
