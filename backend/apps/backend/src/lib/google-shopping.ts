// Google Shopping free listings: the product feed Google Merchant Center fetches every day.
//
// AQUENORA sends every shop's products from its own Merchant Center account (a marketplace
// account), so each item names its shop in external_seller_id. Google wants one feed per country
// the products are sold from, priced in that country's currency, so the feed is split by the
// country a shop ships from: app.aquenora.com/google-shopping/ng.xml, /gh.xml, /za.xml...
//
// Which products go in: the same shops as AQUENORA search (left on by the seller, able to take
// orders), unless the seller turned "Show my products on Google Shopping" off; and the same
// products (published, with a photo, in stock or made to order). Digital downloads are left out:
// Google Shopping doesn't list them.
//
// See https://support.google.com/merchants/answer/7052112 (product data specification).

import { acceptsOrders, type DirectPay } from "./checkout"
import { WORLD_BY_CODE } from "./countries"
import { digitalOf, fromPrice, madeToOrderDays, readOptions, totalStock } from "./product-options"
import { productCategory, guessCategory } from "./categories"
import { homeCountry, pricedOptionsFor, type Shipping } from "../modules/seller/shipping"
import { readParcel } from "./parcel"

/** Countries outside Africa with many diaspora buyers: shops that sell abroad get shipping prices for these. */
export const DIASPORA_COUNTRIES = ["GB", "US", "CA", "IE", "DE", "FR", "NL", "IT", "BE", "AE", "AU"] as const

/** Google's product category for each AQUENORA category and subcategory (Google's own names). */
const GOOGLE_CATEGORY: Record<string, string> = {
  "Fashion & clothing": "Apparel & Accessories",
  "Fashion & clothing > Women's clothing": "Apparel & Accessories > Clothing",
  "Fashion & clothing > Men's clothing": "Apparel & Accessories > Clothing",
  "Fashion & clothing > Kids' clothing": "Apparel & Accessories > Clothing",
  "Fashion & clothing > Ankara & African prints": "Apparel & Accessories > Clothing",
  "Fashion & clothing > Shoes": "Apparel & Accessories > Shoes",
  "Fashion & clothing > Bags": "Apparel & Accessories > Handbags, Wallets & Cases",
  "Fashion & clothing > Jewellery & accessories": "Apparel & Accessories > Jewelry",
  "Beauty & hair": "Health & Beauty > Personal Care",
  "Beauty & hair > Wigs & hair": "Health & Beauty > Personal Care > Hair Care",
  "Beauty & hair > Hair care": "Health & Beauty > Personal Care > Hair Care",
  "Beauty & hair > Skincare": "Health & Beauty > Personal Care > Cosmetics > Skin Care",
  "Beauty & hair > Makeup": "Health & Beauty > Personal Care > Cosmetics > Makeup",
  "Beauty & hair > Lashes & nails": "Health & Beauty > Personal Care > Cosmetics",
  "Beauty & hair > Fragrance": "Health & Beauty > Personal Care > Cosmetics > Perfume & Cologne",
  "Food & drinks": "Food, Beverages & Tobacco > Food Items",
  "Food & drinks > Drinks": "Food, Beverages & Tobacco > Beverages",
  "Home & decor": "Home & Garden",
  "Home & decor > Kitchen & utensils": "Home & Garden > Kitchen & Dining",
  "Home & decor > Bedding": "Home & Garden > Linens & Bedding > Bedding",
  "Home & decor > Furniture": "Furniture",
  "Home & decor > Decor": "Home & Garden > Decor",
  "Home & decor > Bathroom": "Home & Garden > Bathroom Accessories",
  "Home & decor > Cleaning": "Home & Garden > Household Supplies",
  "Art & crafts": "Arts & Entertainment > Hobbies & Creative Arts > Arts & Crafts",
  "Art & crafts > Paintings": "Home & Garden > Decor > Artwork",
  "Art & crafts > Sculpture": "Home & Garden > Decor > Artwork",
  "Art & crafts > Prints": "Home & Garden > Decor > Artwork",
}

export type FeedSeller = {
  id: string
  name: string
  handle: string
  category: string
  country_code: string
  currency_code: string
  sells_abroad: boolean
  shipping?: Shipping | null
  marketplace_listed?: boolean | null
  google_shopping?: boolean | null
  paystack_subaccount_code: string | null
  flutterwave?: { subaccount_id?: string } | null
  verification_status?: string | null
  suspended_at?: string | Date | null
  direct_pay?: DirectPay | null
  products?: (FeedProduct | null)[] | null
}

export type FeedProduct = {
  id: string
  title: string
  handle?: string | null
  description?: string | null
  status: string
  thumbnail?: string | null
  images?: ({ url: string; rank?: number | null } | null)[] | null
  metadata?: Record<string, unknown> | null
  variants?: ({ prices?: ({ amount: number | string; currency_code: string } | null)[] | null } | null)[] | null
}

export type GoogleShipping = { country: string; service: string; price: string }

/** One product as Google reads it (attribute names from Google's product data specification). */
export type GoogleItem = {
  id: string
  title: string
  description: string
  link: string
  image_link: string
  additional_image_link: string[]
  availability: "in_stock"
  price: string
  condition: "new"
  brand: string
  identifier_exists: "no"
  product_type: string
  google_product_category?: string
  external_seller_id: string
  shipping: GoogleShipping[]
  max_handling_time?: number
}

/** Seller fields the feed needs (query.graph). */
export const FEED_SELLER_FIELDS = [
  "id", "name", "handle", "category", "country_code", "currency_code", "sells_abroad", "shipping",
  "marketplace_listed", "google_shopping", "paystack_subaccount_code", "flutterwave", "stripe", "verification_status", "suspended_at", "direct_pay",
  "products.id", "products.title", "products.handle", "products.description", "products.status", "products.thumbnail",
  "products.images.url", "products.images.rank", "products.metadata",
  "products.variants.prices.amount", "products.variants.prices.currency_code",
]

const clean = (s: string | null | undefined, max: number) =>
  String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, max)

/** "45000.00 NGN" */
const money = (n: number, currency: string) => `${(Math.round(n * 100) / 100).toFixed(2)} ${currency.toUpperCase()}`

/** The cheapest delivery option to `country`, as a Google shipping price, or null when the shop doesn't deliver there. */
function shippingTo(seller: FeedSeller, country: string, kg: number): GoogleShipping | null {
  const options = pricedOptionsFor({ country_code: seller.country_code, shipping: seller.shipping }, country, kg)
  if (!options.length) return null
  const cheapest = options.reduce((a, b) => (b.price < a.price ? b : a))
  return { country, service: clean(cheapest.name, 100), price: money(cheapest.price, seller.currency_code) }
}

/** Should this shop's products be on Google? The AQUENORA search rules, plus the seller's Google switch. */
export function shopIsListed(seller: FeedSeller): boolean {
  if (seller.marketplace_listed === false || seller.google_shopping === false) return false
  return acceptsOrders(seller as never)
}

/** One product as a Google item, or null when it shouldn't be listed. */
export function toGoogleItem(seller: FeedSeller, p: FeedProduct, storeDomain: string): GoogleItem | null {
  if (p.status !== "published" || p.metadata?.hidden_by_aquenora) return null
  if (digitalOf(p.metadata)) return null
  const options = readOptions(p.metadata)
  const madeToOrder = madeToOrderDays(p.metadata)
  const stock = totalStock(options, Number(p.metadata?.stock ?? 0) || 0)
  if (!madeToOrder && stock <= 0) return null
  const images = (p.images ?? [])
    .filter((i): i is { url: string; rank?: number | null } => !!i?.url)
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .map((i) => i.url)
  if (!images.length && p.thumbnail) images.push(p.thumbnail)
  const photos = images.filter((u) => /^https?:\/\//i.test(u))
  if (!photos.length) return null
  const price = (p.variants ?? []).flatMap((v) => v?.prices ?? []).find((pr) => pr?.currency_code === seller.currency_code)
  // With options, the lowest price: what the product card and Google's structured data show ("From").
  const amount = fromPrice(options, price ? Number(price.amount) : 0)
  if (!(amount > 0)) return null
  const own = productCategory(p.metadata)
  const category = own.category ?? guessCategory(p.title) ?? seller.category
  if (category === "Digital products") return null
  const subcategory = own.category ? own.subcategory : null
  const type = subcategory ? `${category} > ${subcategory}` : category
  const google = GOOGLE_CATEGORY[type] ?? GOOGLE_CATEGORY[category]
  const home = homeCountry({ country_code: seller.country_code, shipping: seller.shipping })
  // One of this product, for delivery prices by weight.
  const kg = readParcel(p.metadata?.parcel)?.weight_kg ?? seller.shipping?.parcel?.weight_kg ?? 0
  const shipping = [
    ...(home ? [shippingTo(seller, home, kg)] : []),
    ...(seller.sells_abroad ? DIASPORA_COUNTRIES.filter((c) => c !== home).map((c) => shippingTo(seller, c, kg)) : []),
  ].filter((s): s is GoogleShipping => !!s)
  const title = clean(p.title, 150)
  return {
    id: p.id,
    title,
    description: clean(p.description, 5000) || `${title} from ${clean(seller.name, 100)}`,
    link: `https://${seller.handle}.${storeDomain}/p/${encodeURIComponent(p.handle ?? p.id)}`,
    image_link: photos[0],
    additional_image_link: photos.slice(1, 11),
    availability: "in_stock",
    price: money(amount, seller.currency_code),
    condition: "new",
    brand: clean(seller.name, 70),
    identifier_exists: "no",
    product_type: type,
    ...(google ? { google_product_category: google } : {}),
    external_seller_id: seller.id,
    shipping,
    ...(madeToOrder ? { max_handling_time: madeToOrder } : {}),
  }
}

/** The feed for one country: products from shops that ship from there. */
export function googleFeed(sellers: FeedSeller[], country: string, storeDomain = process.env.STORE_DOMAIN || "aquenora.com"): GoogleItem[] {
  const code = country.toUpperCase()
  if (!WORLD_BY_CODE.has(code)) return []
  const items: GoogleItem[] = []
  for (const seller of sellers) {
    if (!shopIsListed(seller)) continue
    if (homeCountry({ country_code: seller.country_code, shipping: seller.shipping }) !== code) continue
    for (const p of seller.products ?? []) {
      const item = p ? toGoogleItem(seller, p, storeDomain) : null
      if (item) items.push(item)
    }
  }
  return items
}

/** Countries that have at least one product, with how many (for the feed list). */
export function feedCountries(sellers: FeedSeller[], storeDomain?: string): { country: string; products: number }[] {
  const counts = new Map<string, number>()
  for (const seller of sellers) {
    const home = homeCountry({ country_code: seller.country_code, shipping: seller.shipping })
    if (!home || !shopIsListed(seller)) continue
    const n = googleFeed([seller], home, storeDomain).length
    if (n) counts.set(home, (counts.get(home) ?? 0) + n)
  }
  return [...counts.entries()].map(([country, products]) => ({ country, products })).sort((a, b) => b.products - a.products)
}
