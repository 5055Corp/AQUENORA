// What products are: a category and an optional subcategory. A store has one main category
// (chosen at signup); each product can be in another one (a grocery store selling bedsheets:
// Home & decor → Bedding). Keep in sync with app/src/categories.ts.

export const SUBCATEGORIES: Record<string, string[]> = {
  "Fashion & clothing": ["Women's clothing", "Men's clothing", "Kids' clothing", "Ankara & African prints", "Shoes", "Bags", "Jewellery & accessories", "Fabrics"],
  "Beauty & hair": ["Wigs & hair", "Hair care", "Skincare", "Makeup", "Lashes & nails", "Fragrance"],
  "Food & drinks": ["Groceries", "Snacks", "Drinks", "Spices & soup ingredients", "Cakes & pastries", "Meals"],
  "Home & decor": ["Kitchen & utensils", "Bedding", "Furniture", "Decor", "Bathroom", "Cleaning"],
  "Art & crafts": ["Paintings", "Sculpture", "Crafts", "Prints"],
  "Digital products": ["E-books", "Courses", "Templates", "Music"],
}
export const PRODUCT_CATEGORIES = Object.keys(SUBCATEGORIES)

/** A product's category and subcategory from its metadata (unset or unknown: null). */
export function productCategory(metadata: Record<string, unknown> | null | undefined): { category: string | null; subcategory: string | null } {
  const c = typeof metadata?.category === "string" && SUBCATEGORIES[metadata.category] ? metadata.category : null
  const s = c && typeof metadata?.subcategory === "string" && SUBCATEGORIES[c].includes(metadata.subcategory) ? metadata.subcategory : null
  return { category: c, subcategory: s }
}
