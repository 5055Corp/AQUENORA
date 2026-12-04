import http from "node:http"
import type { AddressInfo } from "node:net"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"

jest.setTimeout(120 * 1000)
const password = "supersecret123"
const SECRET = "sk_test_fake"

// ---- a fake Paystack API ----
type Tx = { reference: string; amount: number; currency: string; body: Record<string, unknown>; status: string; fees: number }
const paystack = {
  transactions: new Map<string, Tx>(),
  subaccounts: [] as Record<string, unknown>[],
  verifyCalls: 0,
}
const server = http.createServer((req, res) => {
  let body = ""
  req.on("data", (c) => (body += c))
  req.on("end", () => {
    const send = (status: number, json: unknown) => {
      res.writeHead(status, { "content-type": "application/json" })
      res.end(JSON.stringify(json))
    }
    if (req.headers.authorization !== `Bearer ${SECRET}`) return send(401, { status: false, message: "Invalid key" })
    const url = new URL(req.url!, "http://x")
    const data = body ? JSON.parse(body) : {}
    if (req.method === "GET" && url.pathname === "/bank") {
      return send(200, { status: true, message: "ok", data: [{ name: "Access Bank", code: "044", active: true }, { name: "GTBank", code: "058", active: true }] })
    }
    if (req.method === "GET" && url.pathname === "/bank/resolve") {
      if (url.searchParams.get("account_number") === "0000000000") return send(422, { status: false, message: "Could not resolve account name. Check parameters or try again." })
      return send(200, { status: true, message: "ok", data: { account_name: "ADAEZE OKAFOR" } })
    }
    if (url.pathname.startsWith("/subaccount")) {
      paystack.subaccounts.push({ method: req.method, ...data })
      const code = req.method === "PUT" ? url.pathname.split("/").pop() : "ACCT_" + paystack.subaccounts.length
      return send(200, { status: true, message: "ok", data: { subaccount_code: code, account_name: null } })
    }
    if (req.method === "POST" && url.pathname === "/transaction/initialize") {
      paystack.transactions.set(data.reference, { reference: data.reference, amount: data.amount, currency: data.currency, body: data, status: "success", fees: 52000 })
      return send(200, { status: true, message: "ok", data: { authorization_url: `https://checkout.paystack.test/${data.reference}`, access_code: "x", reference: data.reference } })
    }
    if (req.method === "GET" && url.pathname.startsWith("/transaction/verify/")) {
      paystack.verifyCalls++
      const tx = paystack.transactions.get(decodeURIComponent(url.pathname.split("/").pop()!))
      if (!tx) return send(404, { status: false, message: "Transaction reference not found" })
      return send(200, { status: true, message: "ok", data: { id: 1, status: tx.status, reference: tx.reference, amount: tx.amount, currency: tx.currency, fees: tx.fees, authorization: { country_code: "NG" }, metadata: tx.body.metadata } })
    }
    send(404, { status: false, message: "Not found" })
  })
})

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r))
  process.env.PAYSTACK_API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.PAYSTACK_SECRET_KEY = SECRET
  process.env.STORE_DOMAIN = "aquenora.test"
})
afterAll(() => new Promise<void>((r) => server.close(() => r())))

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)

    async function setup() {
      const email = "adaeze@example.com"
      const reg = await api.post("/auth/seller/emailpass/register", { email, password })
      const { seller: created } = (await api.post("/sellers", { name: "Adaeze Ankara House" }, { headers: { authorization: `Bearer ${reg.data.token}` } })).data
      await (getContainer().resolve("seller") as { updateSellers: (d: unknown) => Promise<unknown> }).updateSellers({ id: created.id, verification_status: "verified" })
      const login = await api.post("/auth/seller/emailpass", { email, password })
      const headers = { authorization: `Bearer ${login.data.token}` }
      await api.post("/sellers/me/payouts", { bank_code: "044", account_number: "0123456789" }, { headers })
      const key = await getContainer().resolve(Modules.API_KEY).createApiKeys({ title: "t", type: "publishable", created_by: "t" })
      return { headers, store: { headers: { "x-publishable-api-key": key.token } }, handle: created.handle as string }
    }
    const upload = (headers: Record<string, string>, name: string, body: Buffer, type = "application/pdf") =>
      api.post("/sellers/me/digital-files", body, { headers: { ...headers, "content-type": type, "x-file-name": encodeURIComponent(name) }, transformRequest: [(d: unknown) => d] })
    const buyer = (items: { product_id: string; quantity: number }[], extra: Record<string, unknown> = {}) => ({
      email: "Ngozi@Example.com", name: "Ngozi Adebayo", phone: "+234 801 234 5678", fulfillment: "digital", marketing_opt_in: false,
      return_url: "https://adaezeankarahouse.aquenora.test/", items, ...extra,
    })

    it("sells a downloadable file: private upload, no delivery, instant download with limits", async () => {
      const { headers, store, handle } = await setup()
      const pdf = Buffer.from("%PDF-1.4 Ankara sewing patterns, volume 1 " + "x".repeat(5000))
      expect((await err(upload(headers, "virus.exe", Buffer.from("MZ"), "application/octet-stream"))).status).toBe(400)
      const file = (await upload(headers, "Sewing patterns vol1.pdf", pdf)).data.file
      expect(file).toMatchObject({ name: "Sewing patterns vol1.pdf", size: pdf.length, mime: "application/pdf" })

      // A digital product: no stock needed; the course link is only for buyers.
      const patterns = (await api.post("/sellers/me/products", { title: "Ankara Sewing Patterns", price: 7500, stock: 0, digital: { files: [file], link: "https://course.example.com/ankara" } }, { headers })).data.product
      expect(patterns.digital).toMatchObject({ files: [{ id: file.id, name: "Sewing patterns vol1.pdf" }], link: "https://course.example.com/ankara" })
      expect((await err(api.post("/sellers/me/products", { title: "Empty", price: 100, digital: { files: [] } }, { headers }))).status).toBe(400)
      const gown = (await api.post("/sellers/me/products", { title: "Ankara gown", price: 45000, stock: 2 }, { headers })).data.product

      // Buyers see names and sizes only: never the file id or the link.
      const shop = (await api.get(`/store/sellers/${handle}`, store)).data
      const shown = shop.products.find((p: { id: string }) => p.id === patterns.id)
      expect(shown.digital).toEqual({ files: [{ name: "Sewing patterns vol1.pdf", size: pdf.length, mime: "application/pdf" }], has_link: true })
      expect(JSON.stringify(shop)).not.toContain(file.id)
      expect(JSON.stringify(shop)).not.toContain("course.example.com")

      // A gown can't be "digital"; a downloads-only bag needs no address.
      expect((await err(api.post(`/store/sellers/${handle}/checkout`, buyer([{ product_id: gown.id, quantity: 1 }]), store))).status).toBe(400)
      const started = (await api.post(`/store/sellers/${handle}/checkout`, buyer([{ product_id: patterns.id, quantity: 1 }]), store)).data
      expect(paystack.transactions.get(started.reference)!.amount).toBe(750000)
      const paid = (await api.post("/store/payments/verify", { reference: started.reference }, store)).data
      expect(paid.status).toBe("paid")

      // Delivered straight away; the email has the download link.
      const orders = (await api.get("/sellers/me/orders", { headers })).data.orders
      expect(orders[0]).toMatchObject({ status: "delivered" })
      const mails = (await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-order-confirmed" })) as unknown as { data: { text: string } }[]
      expect(mails[0].data.text).toContain("Your downloads are ready now.")
      expect(mails[0].data.text).toContain("Download your files:")

      const track = (await api.get(`/store/orders/track/${paid.track_token}`, store)).data
      expect(track.order).toMatchObject({ status: "delivered", fulfillment: "digital" })
      expect(track.downloads.files).toEqual([expect.objectContaining({ id: file.id, name: "Sewing patterns vol1.pdf", left: 5 })])
      expect(track.downloads.links).toEqual([{ item: "Ankara Sewing Patterns", url: "https://course.example.com/ankara" }])

      // Download: the real file, as an attachment; 5 times at most.
      const got = await api.get(`/store/orders/track/${paid.track_token}/download?file=${encodeURIComponent(file.id)}`, { ...store, responseType: "arraybuffer" })
      expect(got.headers["content-disposition"]).toContain("attachment")
      expect(Buffer.from(got.data).equals(pdf)).toBe(true)
      for (let i = 0; i < 4; i++) await api.get(`/store/orders/track/${paid.track_token}/download?file=${encodeURIComponent(file.id)}`, store)
      expect((await err(api.get(`/store/orders/track/${paid.track_token}/download?file=${encodeURIComponent(file.id)}`, store))).status).toBe(400)
      expect((await api.get(`/store/orders/track/${paid.track_token}`, store)).data.downloads.files[0].left).toBe(0)
      // Another order's link, or a file not in the order: no.
      expect((await err(api.get(`/store/orders/track/${paid.track_token}/download?file=nope`, store))).status).toBe(404)
      expect((await err(api.get(`/store/orders/track/${paid.track_token.slice(0, -2)}xx/download?file=${encodeURIComponent(file.id)}`, store))).status).toBe(404)
    })
  },
})
