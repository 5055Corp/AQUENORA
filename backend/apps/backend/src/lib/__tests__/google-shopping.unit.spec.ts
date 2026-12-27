import { feedCountries, googleFeed, type FeedProduct, type FeedSeller } from "../google-shopping"

const product = (over: Partial<FeedProduct> = {}): FeedProduct => ({
  id: "prod_1",
  title: "Bone straight wig (22 inch)",
  handle: "bone-straight-wig",
  description: "Soft, full and ready to wear.",
  status: "published",
  thumbnail: null,
  images: [{ url: "https://files.aquenora.com/b.jpg", rank: 1 }, { url: "https://files.aquenora.com/a.jpg", rank: 0 }],
  metadata: { stock: 4, category: "Beauty & hair", subcategory: "Wigs & hair" },
  variants: [{ prices: [{ amount: 85000, currency_code: "ngn" }] }],
  ...over,
})

const seller = (over: Partial<FeedSeller> = {}): FeedSeller => ({
  id: "sel_1",
  name: "Adire House",
  handle: "adirehouse",
  category: "Fashion & clothing",
  country_code: "NG",
  currency_code: "ngn",
  sells_abroad: true,
  paystack_subaccount_code: "ACCT_1",
  verification_status: "verified",
  suspended_at: null,
  marketplace_listed: true,
  google_shopping: true,
  shipping: {
    from: null,
    options: [
      { id: "gig", carrier: "local", name: "GIG Logistics", price: 3500, days: "1-3 days", zone: "domestic", continents: [] },
      { id: "dhl", carrier: "dhl", name: "DHL Express", price: 45000, days: "3-5 days", zone: "international", continents: ["EU", "NA"] },
      { id: "ups", carrier: "ups", name: "UPS Saver", price: 40000, days: "5-7 days", zone: "international", continents: ["EU"] },
    ],
    excluded: ["FR"],
  },
  products: [product()],
  ...over,
})

describe("googleFeed", () => {
  const env = { ...process.env }
  beforeAll(() => {
    process.env.PAYSTACK_SECRET_KEY = "sk_test_x"
    process.env.PAYOUT_COUNTRIES = "NG"
  })
  afterAll(() => {
    process.env = env
  })

  it("turns a product into a Google item", () => {
    const [item] = googleFeed([seller()], "NG", "aquenora.com")
    expect(item).toMatchObject({
      id: "prod_1",
      title: "Bone straight wig (22 inch)",
      link: "https://adirehouse.aquenora.com/p/bone-straight-wig",
      image_link: "https://files.aquenora.com/a.jpg",
      additional_image_link: ["https://files.aquenora.com/b.jpg"],
      availability: "in_stock",
      price: "85000.00 NGN",
      condition: "new",
      brand: "Adire House",
      identifier_exists: "no",
      product_type: "Beauty & hair > Wigs & hair",
      google_product_category: "Health & Beauty > Personal Care > Hair Care",
      external_seller_id: "sel_1",
    })
  })

  it("adds the cheapest delivery price for home and diaspora countries the shop delivers to", () => {
    const [item] = googleFeed([seller()], "NG", "aquenora.com")
    const by = Object.fromEntries(item.shipping.map((s) => [s.country, s]))
    expect(by.NG).toEqual({ country: "NG", service: "GIG Logistics", price: "3500.00 NGN" })
    expect(by.GB.price).toBe("40000.00 NGN")
    expect(by.US.price).toBe("45000.00 NGN")
    expect(by.FR).toBeUndefined() // excluded by the seller
    expect(by.AU).toBeUndefined() // no option covers Oceania
    const local = googleFeed([seller({ sells_abroad: false })], "NG", "aquenora.com")[0]
    expect(local.shipping.map((s) => s.country)).toEqual(["NG"])
  })

  it("uses the lowest price for products with options, and handling time for made to order", () => {
    const options = { groups: [{ name: "Length", choices: [{ label: "12 inch", price: 45000 }, { label: "20 inch", price: 60000 }] }] }
    const [item] = googleFeed([seller({ products: [product({ metadata: { stock: 0, made_to_order: 5, options } })] })], "NG", "aquenora.com")
    expect(item.price).toBe("45000.00 NGN")
    expect(item.max_handling_time).toBe(5)
  })

  it("leaves out products Google can't list", () => {
    const products = [
      product({ id: "draft", status: "draft" }),
      product({ id: "sold-out", metadata: { stock: 0 } }),
      product({ id: "no-photo", images: [], thumbnail: null }),
      product({ id: "hidden", metadata: { stock: 3, hidden_by_aquenora: { reason: "x" } } }),
      product({ id: "ebook", metadata: { stock: 0, digital: { files: [{ id: "f/1", name: "a.pdf", size: 1, mime: "application/pdf" }], link: null } } }),
      product({ id: "free", variants: [{ prices: [{ amount: 0, currency_code: "ngn" }] }] }),
    ]
    expect(googleFeed([seller({ products })], "NG", "aquenora.com")).toEqual([])
  })

  it("only lists shops that are in AQUENORA search, can take orders and haven't turned Google off", () => {
    expect(googleFeed([seller({ google_shopping: false })], "NG")).toEqual([])
    expect(googleFeed([seller({ marketplace_listed: false })], "NG")).toEqual([])
    expect(googleFeed([seller({ verification_status: "pending" })], "NG")).toEqual([])
    expect(googleFeed([seller({ suspended_at: new Date() })], "NG")).toEqual([])
  })

  it("splits shops by the country they ship from", () => {
    const ghana = seller({
      id: "sel_2", handle: "kumasikente", country_code: "GH", currency_code: "ghs", paystack_subaccount_code: null,
      direct_pay: { enabled: true, details: "MTN MoMo 024 000 0000" },
      products: [product({ id: "prod_2", variants: [{ prices: [{ amount: 900, currency_code: "ghs" }] }] })],
    })
    expect(googleFeed([seller(), ghana], "GH", "aquenora.com").map((i) => [i.id, i.price])).toEqual([["prod_2", "900.00 GHS"]])
    expect(googleFeed([seller(), ghana], "ng", "aquenora.com").map((i) => i.id)).toEqual(["prod_1"])
    expect(feedCountries([seller(), ghana], "aquenora.com")).toEqual([{ country: "NG", products: 1 }, { country: "GH", products: 1 }])
  })
})
