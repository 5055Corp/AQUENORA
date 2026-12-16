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

/**
 * When a seller didn't choose a category for a product, a best guess from its name, so a grocery store's
 * bedsheets don't show under Food. Whole words only; the category with the most matches wins (a tie: no guess).
 */
const KEYWORDS: Record<string, string[]> = {
  "Home & decor": ["bedspread", "bed spread", "quilt", "linen", "bed linen", "bed set", "duvet set", "sheet set", "throw", "mosquito net", "bed frame", "wardrobe", "shelf", "shelves", "mirror", "doormat", "tablecloth", "napkin", "blender", "kettle", "toaster", "pan", "frying pan", "iron", "storage box", "bedsheet", "bedsheets", "bed sheet", "bed sheets", "bedding", "beddings", "duvet", "duvets", "pillow", "pillows", "pillowcase", "pillowcases", "comforter", "blanket", "blankets", "mattress", "curtain", "curtains", "rug", "rugs", "carpet", "towel", "towels", "cushion", "cushions", "sofa", "couch", "furniture", "lamp", "vase", "pot set", "pots", "cookware", "cutlery", "kitchen", "plates", "mugs", "dinnerware", "bathroom", "throw pillow", "wall art", "home decor"],
  "Fashion & clothing": ["dress", "dresses", "gown", "gowns", "shirt", "shirts", "t-shirt", "trouser", "trousers", "jeans", "denim", "skirt", "blouse", "kaftan", "agbada", "abaya", "jacket", "suit", "lace", "ankara", "adire", "aso-oke", "aso oke", "kimono", "boubou", "bubu", "taffeta", "fabric", "fabrics", "shoe", "shoes", "sneakers", "heels", "sandals", "slippers", "handbag", "handbags", "purse", "wallet", "necklace", "bracelet", "earrings", "jewellery", "jewelry", "two-piece", "two piece", "jumpsuit", "hoodie", "joggers", "shorts", "top", "tops", "cap"],
  "Beauty & hair": ["wig", "wigs", "bundle", "bundles", "frontal", "closure", "hair", "shampoo", "conditioner", "lotion", "serum", "soap", "perfume", "fragrance", "lipstick", "lip gloss", "lashes", "lash", "nails", "makeup", "skincare", "shea butter", "body butter", "face cream", "body cream", "foundation", "concealer"],
  "Food & drinks": ["indomie", "egg", "cooked", "fried", "spaghetti", "pasta", "soup", "stew", "rice", "beans", "garri", "palm oil", "groundnut oil", "vegetable oil", "yam", "plantain", "chin chin", "puff puff", "cake", "cakes", "cupcakes", "snack", "snacks", "juice", "drink", "drinks", "zobo", "kunu", "smoothie", "spice", "spices", "pepper", "crayfish", "stockfish", "fish", "meat", "chicken", "eggs", "flour", "bread", "honey", "tea", "coffee", "peanut", "peanuts", "groundnut", "cashew", "cashews", "chips", "egusi", "ogbono", "semovita", "poundo", "noodles", "jollof", "meal", "meals", "suya", "pastries", "cookies"],
  "Digital products": ["e-book", "ebook", "ebooks", "course", "courses", "template", "templates", "preset", "presets", "masterclass", "meal plan", "workout plan", "pdf"],
  "Art & crafts": ["painting", "paintings", "canvas", "sculpture", "artwork", "handmade craft", "crafts", "portrait painting"],
}

export function guessCategory(title: string): string | null {
  const text = ` ${title.toLowerCase().replace(/[^a-z0-9\-' ]+/g, " ").replace(/\s+/g, " ")} `
  let best: string | null = null
  let bestScore = 0
  let tie = false
  for (const [category, words] of Object.entries(KEYWORDS)) {
    // The word as listed, or its plural (bedspread → bedspreads, dress → dresses).
    const has = (w: string) => text.includes(` ${w} `) || text.includes(` ${w}s `) || text.includes(` ${w}es `)
    const score = words.reduce((n, w) => n + (has(w) ? (w.includes(" ") ? 2 : 1) : 0), 0)
    if (score > bestScore) { best = category; bestScore = score; tie = false }
    else if (score > 0 && score === bestScore) tie = true
  }
  return bestScore > 0 && !tie ? best : null
}
