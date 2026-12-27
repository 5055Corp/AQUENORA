import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { isTopSeller, resetTopSellers } from "../../src/lib/top-seller"
import { Modules } from "@medusajs/framework/utils"

jest.setTimeout(120 * 1000)

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

beforeAll(() => {
  // Only checked for being set: no Paystack calls happen in these tests.
  process.env.PAYSTACK_SECRET_KEY = "sk_test_marketplace"
})

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    async function seller(email: string, name: string, category = "Fashion & clothing") {
      const password = "supersecret123"
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const { seller } = (await api.post("/sellers", { name, category }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      const login = await api.post("/auth/seller/emailpass", { email, password })
      const headers = { authorization: `Bearer ${login.data.token}` }
      const photo = async () => (await api.post("/sellers/me/uploads", { kind: "product", mime_type: "image/png", data: PNG }, { headers })).data.url
      const product = async (title: string, opts: { photo?: boolean; stock?: number; description?: string } = {}) =>
        (await api.post("/sellers/me/products", {
          title, price: 10000, stock: opts.stock ?? 3, description: opts.description,
          ...(opts.photo === false ? {} : { images: [await photo()] }),
        }, { headers })).data.product
      const canPay = async () => {
        const sellers = getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }
        await sellers.updateSellers({ id: seller.id, paystack_subaccount_code: "ACCT_test", verification_status: "verified" })
      }
      return { seller, headers, product, canPay }
    }

    async function store() {
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      return { headers: { "x-publishable-api-key": key.token } }
    }

    it("Top Seller: verified, 10+ sales or bookings in 90 days, 4.5+ stars once there are 3 reviews", async () => {
      const base = { verified: true, suspended: false, sales: 12, ratings: [5, 5, 4], escalated: false }
      expect(isTopSeller(base)).toBe(true)
      expect(isTopSeller({ ...base, verified: false })).toBe(false)
      expect(isTopSeller({ ...base, sales: 9 })).toBe(false)
      expect(isTopSeller({ ...base, ratings: [5, 4, 3, 4] })).toBe(false)
      expect(isTopSeller({ ...base, ratings: [3, 3] })).toBe(true)
      expect(isTopSeller({ ...base, escalated: true })).toBe(false)
      expect(isTopSeller({ ...base, suspended: true })).toBe(false)
      const opts = await store()
      const shop = await seller("adire@example.com", "Adire House")
      await shop.canPay()
      await shop.product("Indigo kimono")
      resetTopSellers()
      expect((await api.get("/store/sellers/adirehouse", opts)).data.store.top_seller).toBe(false)
      expect((await api.get("/store/marketplace?category=Fashion%20%26%20clothing", opts)).data.stores[0].top_seller).toBe(false)
    })

    it("Google sitemap: lists shops that can take orders; store data names the shop's own domain", async () => {
      const opts = await store()
      const ready = await seller("ready@example.com", "Ready Shop")
      await ready.canPay()
      await ready.product("Indigo kimono")
      const unpaid = await seller("unpaid@example.com", "Unpaid Shop")
      await unpaid.product("Kente scarf")
      const { shops } = (await api.get("/store/sitemap", opts)).data
      expect(shops.map((s: { handle: string }) => s.handle)).toEqual(["readyshop"])
      expect(shops[0].updated_at).toEqual(expect.any(String))
      // No connected domain: the store page uses its aquenora.com address.
      const data = (await api.get("/store/sellers/readyshop", opts)).data
      expect(data.store.domain).toBeNull()
      expect(data.store).not.toHaveProperty("custom_domain")
      expect(data.products[0].handle).toEqual(expect.any(String))
    })

    it("Google Shopping feed: products of shops in search, unless the seller turns Google off; returns policy on the store", async () => {
      const opts = await store()
      const ready = await seller("gs@example.com", "Feed Shop")
      await ready.canPay()
      await ready.product("Indigo kimono")
      const unpaid = await seller("gs-unpaid@example.com", "Unpaid Feed Shop")
      await unpaid.product("Kente scarf")
      const feed = (await api.get("/store/google-shopping?country=NG", opts)).data
      expect(feed.items.map((i: { title: string }) => i.title)).toEqual(["Indigo kimono"])
      expect(feed.items[0]).toMatchObject({
        link: expect.stringMatching(/^https:\/\/feedshop\.aquenora\.com\/p\//),
        price: expect.stringMatching(/^\d+\.\d{2} NGN$/),
        brand: "Feed Shop",
        availability: "in_stock",
        external_seller_id: expect.stringMatching(/^sel_/),
      })
      expect((await api.get("/store/google-shopping", opts)).data.countries).toEqual([{ country: "NG", products: 1 }])
      expect((await api.get("/store/google-shopping?country=GH", opts)).data.items).toEqual([])
      // The seller's switch and returns policy.
      const me = (await api.post("/sellers/me", { google_shopping: false, returns_policy: "  Returns within 7 days.  " }, { headers: ready.headers })).data.seller
      expect(me).toMatchObject({ google_shopping: false, returns_policy: "Returns within 7 days." })
      expect((await api.get("/store/google-shopping?country=NG", opts)).data.items).toEqual([])
      expect((await api.get("/store/sellers/feedshop", opts)).data.store.returns_policy).toBe("Returns within 7 days.")
      expect((await api.post("/sellers/me", { returns_policy: "" }, { headers: ready.headers })).data.seller.returns_policy).toBeNull()
    })

    it("products in other categories: a grocery store's bedsheets show under Home → Bedding", async () => {
      const opts = await store()
      const shop = await seller("anita@example.com", "Grocery Store", "Food & drinks")
      await shop.canPay()
      await shop.product("Peanut")
      const sheets = await shop.product("Black bedsheets")
      type Res = { status: number; data: { message: string } }
      const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)
      expect((await err(api.post(`/sellers/me/products/${sheets.id}`, { category: "Home & decor", subcategory: "Snacks" }, { headers: shop.headers }))).status).toBe(400)
      expect((await err(api.post(`/sellers/me/products/${sheets.id}`, { category: "Cars" }, { headers: shop.headers }))).status).toBe(400)
      const saved = (await api.post(`/sellers/me/products/${sheets.id}`, { category: "Home & decor", subcategory: "Bedding" }, { headers: shop.headers })).data.product
      expect(saved).toMatchObject({ category: "Home & decor", subcategory: "Bedding" })
      const titles = async (q: string) => (await api.get(`/store/marketplace?${q}`, opts)).data
      const home = await titles("category=Home%20%26%20decor")
      expect(home.stores.map((x: { matches: { title: string }[] }) => x.matches.map((m) => m.title))).toEqual([["Black bedsheets"]])
      expect(home.subcategories).toEqual([{ name: "Bedding", count: 1 }])
      expect((await titles("category=Home%20%26%20decor&sub=Kitchen%20%26%20utensils")).stores).toEqual([])
      const food = await titles("category=Food%20%26%20drinks")
      expect(food.stores[0].matches.map((m: { title: string }) => m.title)).toEqual(["Peanut"])
      // A new product with its category straight away.
      const pot = (await api.post("/sellers/me/products", { title: "Pot", price: 9000, category: "Home & decor", subcategory: "Kitchen & utensils" }, { headers: shop.headers })).data.product
      expect(pot).toMatchObject({ category: "Home & decor", subcategory: "Kitchen & utensils" })
      // Home page rows: one per category, the store's bedsheets under Home.
      const rows = (await api.get("/store/marketplace/home", opts)).data.rows as { category: string; products: { title: string }[] }[]
      expect(rows.find((r) => r.category === "Home & decor")?.products.map((p) => p.title)).toEqual(["Black bedsheets"])
      expect(rows.find((r) => r.category === "Food & drinks")?.products.map((p) => p.title)).toEqual(["Peanut"])
    })

    it("shows the seller's city, and lists service providers with services but no products", async () => {
      const opts = await store()
      const shop = await seller("adire@example.com", "Adire House")
      await shop.canPay()
      await shop.product("Indigo kimono")
      expect((await api.post("/sellers/me", { city: "  Ibadan " }, { headers: shop.headers })).data.seller.city).toBe("Ibadan")
      expect((await api.get("/store/sellers/adirehouse", opts)).data.store.city).toBe("Ibadan")
      // Size guide: a small table, shown on the store.
      const guide = { unit: "cm", columns: ["Size", "Bust"], rows: [["S", "84"], ["M", "90"]], note: "Measure at the fullest part." }
      expect((await api.post("/sellers/me", { size_guide: guide }, { headers: shop.headers })).data.seller.size_guide).toEqual(guide)
      expect((await api.get("/store/sellers/adirehouse", opts)).data.store.size_guide).toEqual(guide)
      expect(await api.post("/sellers/me", { size_guide: { ...guide, rows: [["S"]] } }, { headers: shop.headers }).then(() => 200, (e) => e.response.status)).toBe(400)
      const salon = await seller("glow@example.com", "Glow by Ada", "Services & bookings")
      await salon.canPay()
      const sellers = getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown>; createBookingServices: (d: unknown) => Promise<unknown> }
      await sellers.updateSellers({ id: salon.seller.id, booking_settings: { enabled: true } })
      const services = async () => (await api.get("/store/marketplace?category=Services%20%26%20bookings", opts)).data.stores.map((x: { handle: string }) => x.handle)
      expect(await services()).toEqual([])
      await sellers.createBookingServices({ seller_id: salon.seller.id, name: "Braids", duration_min: 180, price: 30000 })
      expect(await services()).toEqual(["glowbyada"])
      const fashion = (await api.get("/store/marketplace?category=Fashion%20%26%20clothing", opts)).data.stores
      expect(fashion[0]).toMatchObject({ handle: "adirehouse", city: "Ibadan" })
      // Clearing it.
      expect((await api.post("/sellers/me", { city: "" }, { headers: shop.headers })).data.seller.city).toBeNull()
    })

    it("finds products across stores, grouped by store, with only listed, payable stores and photographed products", async () => {
      const opts = await store()
      const adire = await seller("a@x.test", "Adire House")
      await adire.canPay()
      await adire.product("Indigo adire kimono")
      await adire.product("Adire tote bag")
      await adire.product("Plain shirt", { description: "Cotton, dyed with adire patterns" })
      await adire.product("Adire scarf, no photo", { photo: false })
      await adire.product("Adire fan, sold out", { stock: 0 })

      const kente = await seller("k@x.test", "Kente Kloset")
      await kente.canPay()
      await kente.product("Adire x kente shirt")
      await kente.product("Kente stole")

      // Can't take payments yet: never shown.
      const unpaid = await seller("u@x.test", "Unpaid Adire")
      await unpaid.product("Adire wrap")

      const res = (await api.get("/store/marketplace?q=ADIRE", opts)).data
      expect(res.stores.map((s: { handle: string }) => s.handle)).toEqual(["adirehouse", "kentekloset"])
      const first = res.stores[0]
      expect(first.match_count).toBe(3)
      // Title matches before description matches.
      expect(first.matches.map((m: { title: string }) => m.title).slice(-1)).toEqual(["Plain shirt"])
      expect(first.matches[0].image).toMatch(/\/static\//)
      expect(first).not.toHaveProperty("paystack_subaccount_code")
      expect(res.total_products).toBe(4)

      // Every word must match.
      expect((await api.get("/store/marketplace?q=kente%20stole", opts)).data.stores.map((s: { handle: string }) => s.handle)).toEqual(["kentekloset"])
      expect((await api.get("/store/marketplace?q=zzz", opts)).data.stores).toEqual([])

      // A seller can hide their store from search.
      await api.post("/sellers/me", { marketplace_listed: false }, { headers: kente.headers })
      expect((await api.get("/store/marketplace?q=adire", opts)).data.stores.map((s: { handle: string }) => s.handle)).toEqual(["adirehouse"])

      const home = (await api.get("/store/marketplace/home", opts)).data
      expect(home.categories).toEqual([{ name: "Fashion & clothing", count: 1 }])
      expect(home.featured.map((s: { handle: string }) => s.handle)).toEqual(["adirehouse"])
      expect(home.trending.length).toBeGreaterThan(0)
      expect(home.trending[0].store).toEqual({ handle: "adirehouse", name: "Adire House" })

      const status = (p: Promise<unknown>) => p.then(() => 200, (e) => e.response.status)
      expect(await status(api.get("/store/marketplace", opts))).toBe(400)
      expect(await status(api.get(`/store/marketplace?q=${"a".repeat(81)}`, opts))).toBe(400)
    })
    it("tells sellers outside Nigeria that payouts are coming soon", async () => {
      const password = "supersecret123"
      const reg = await api.post("/auth/seller/emailpass/register", { email: "gh@x.test", password })
      await api.post("/sellers", { name: "Accra Threads", country_code: "GH" }, { headers: { authorization: `Bearer ${reg.data.token}` } })
      const login = await api.post("/auth/seller/emailpass", { email: "gh@x.test", password })
      const res = await api
        .post("/sellers/me/payouts", { bank_code: "GH001", account_number: "1234567890" }, { headers: { authorization: `Bearer ${login.data.token}` } })
        .catch((e) => e.response)
      expect(res.status).toBe(400)
      expect(res.data.message).toContain("coming soon")
    })
  },
})
