import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { SELLER_MODULE } from "../../src/modules/seller"
import type SellerModuleService from "../../src/modules/seller/service"
import { cleanUpInvites } from "../../src/lib/shop-invites"
import { listedStores } from "../../src/lib/marketplace"

jest.setTimeout(120 * 1000)
const password = "supersecret123"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string; type?: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)
    const tokenOf = (link: string) => decodeURIComponent(link.split("?claim=")[1])

    const ownerHeaders = async () => {
      const reg = await api.post("/auth/user/emailpass/register", { email: "owner@aquenora.com", password })
      const { createUserAccountWorkflow } = await import("@medusajs/medusa/core-flows")
      const authIdentityId = JSON.parse(Buffer.from(reg.data.token.split(".")[1], "base64").toString()).auth_identity_id
      await createUserAccountWorkflow(getContainer()).run({ input: { authIdentityId, userData: { email: "owner@aquenora.com" } } })
      return { headers: { authorization: `Bearer ${(await api.post("/auth/user/emailpass", { email: "owner@aquenora.com", password })).data.token}` } }
    }
    const newLogin = async (email: string) => ({ headers: { authorization: `Bearer ${(await api.post("/auth/seller/emailpass/register", { email, password })).data.token}` } })

    it("claim: owner starts a draft, the web address is held, the seller claims it once and gets the free month by email", async () => {
      const owner = await ownerHeaders()
      expect((await err(api.get("/admin/shop-invites"))).status).toBe(401)
      // Only name, category, country and city: anything else is refused.
      expect((await err(api.post("/admin/shop-invites", { name: "Adire House", category: "Fashion & clothing", country_code: "NG", city: "Ibadan", phone: "0800" }, owner))).status).toBe(400)

      const made = (await api.post("/admin/shop-invites", { name: "Adire House", category: "Fashion & clothing", country_code: "NG", city: "Ibadan" }, owner)).data
      expect(made.invite).toMatchObject({ status: "open", name: "Adire House", handle: "adirehouse", city: "Ibadan" })
      expect(made.link).toContain("?claim=")
      expect(made.message).toContain(made.link)
      expect(made.message).not.toMatch(/pro\b/i)
      const token = tokenOf(made.link)
      // The secret isn't stored, and the list never shows it.
      const [row] = await getContainer().resolve<SellerModuleService>(SELLER_MODULE).listShopInvites({})
      expect(JSON.stringify(row)).not.toContain(token)
      expect(JSON.stringify((await api.get("/admin/shop-invites", owner)).data)).not.toContain(token)

      // A second invite for the same web address is refused.
      expect((await err(api.post("/admin/shop-invites", { name: "Adire-House", category: "Fashion & clothing", country_code: "NG" }, owner))).status).toBe(422)

      // The draft is nowhere public: not a seller, so not in search, the sitemap or the Google feed (all use listedStores or sellers).
      expect(await listedStores(getContainer())).toEqual([])
      const sellers = getContainer().resolve<SellerModuleService>(SELLER_MODULE)
      expect(await sellers.listSellers({ handle: "adirehouse" })).toHaveLength(0)

      // Someone else signing up can't take the held web address.
      const other = await newLogin("other@example.com")
      expect((await err(api.post("/sellers", { name: "Adire House" }, other))).status).toBe(422)

      // Opening the link shows only what the owner typed, and marks it opened.
      const view = await api.get(`/sellers/shop-invites/${token}`)
      expect(view.headers["x-robots-tag"]).toContain("noindex")
      expect(view.data.invite).toMatchObject({ name: "Adire House", handle: "adirehouse", category: "Fashion & clothing", country_code: "NG", city: "Ibadan" })
      expect((await api.get("/admin/shop-invites", owner)).data.invites[0].status).toBe("opened")
      expect((await err(api.get(`/sellers/shop-invites/${token}x`))).status).toBe(404)

      // The seller claims it: the shop gets the held address, and Pro for a month (told by email).
      const ada = await newLogin("ada@adirehouse.ng")
      const { seller } = (await api.post("/sellers", { name: "Adire House", category: "Fashion & clothing", country_code: "NG", city: "Ibadan", invite: token }, ada)).data
      expect(seller).toMatchObject({ handle: "adirehouse", email: "ada@adirehouse.ng", city: "Ibadan" })
      expect(new Date(seller.pro_paid_until).getTime()).toBeGreaterThan(Date.now() + 25 * 86400000)
      const [mail] = await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-shop-claimed" })
      expect(mail.to).toBe("ada@adirehouse.ng")
      expect((mail.data as { text: string }).text).toContain("free until")
      const listed = (await api.get("/admin/shop-invites", owner)).data
      expect(listed.invites[0]).toMatchObject({ status: "claimed", seller_id: seller.id })
      expect(listed.open).toBe(0)

      // The link works once.
      expect((await err(api.get(`/sellers/shop-invites/${token}`))).status).toBe(404)
      const late = await newLogin("late@example.com")
      expect((await err(api.post("/sellers", { name: "Adire House", invite: token }, late))).status).toBe(404)
    })

    it("decline deletes the details at once; cancel, renew and the 30-day clean-up", async () => {
      const owner = await ownerHeaders()
      const sellers = getContainer().resolve<SellerModuleService>(SELLER_MODULE)

      // Decline: the name, address, category and city are gone; a re-invite asks first.
      const a = (await api.post("/admin/shop-invites", { name: "Glow by Tolu", category: "Beauty & hair", country_code: "NG", city: "Lagos" }, owner)).data
      expect((await api.post(`/sellers/shop-invites/${tokenOf(a.link)}/decline`)).data).toEqual({ deleted: true })
      const [declined] = await sellers.listShopInvites({ id: a.invite.id })
      expect(declined).toMatchObject({ status: "declined", name: null, handle: null, category: null, city: null, country_code: null })
      expect((await err(api.get(`/sellers/shop-invites/${tokenOf(a.link)}`))).status).toBe(404)
      const again = await err(api.post("/admin/shop-invites", { name: "GLOW BY TOLU", category: "Beauty & hair", country_code: "NG", city: "lagos" }, owner))
      expect([again.status, again.data.type]).toEqual([409, "declined"])
      expect((await api.post("/admin/shop-invites", { name: "Glow by Tolu", category: "Beauty & hair", country_code: "NG", city: "Lagos", confirm_declined: true }, owner)).status).toBe(201)

      // Cancel ends the link; renew gives a new one (the old one stays dead).
      const b = (await api.post("/admin/shop-invites", { name: "Kente Corner", category: "Art & crafts", country_code: "GH", city: "Accra" }, owner)).data
      expect((await api.post(`/admin/shop-invites/${b.invite.id}`, { action: "cancel" }, owner)).data.invite.status).toBe("cancelled")
      expect((await err(api.get(`/sellers/shop-invites/${tokenOf(b.link)}`))).status).toBe(404)
      const renewed = (await api.post(`/admin/shop-invites/${b.invite.id}`, { action: "renew" }, owner)).data
      expect(renewed.invite.status).toBe("open")
      expect((await api.get(`/sellers/shop-invites/${tokenOf(renewed.link)}`)).data.invite.name).toBe("Kente Corner")
      expect((await err(api.get(`/sellers/shop-invites/${tokenOf(b.link)}`))).status).toBe(404)

      // After 30 days the link ends; 14 days later the draft is deleted.
      const now = Date.now()
      expect(await cleanUpInvites(getContainer(), new Date(now + 31 * 86400000))).toEqual({ expired: 2, deleted: 0 })
      expect((await err(api.get(`/sellers/shop-invites/${tokenOf(renewed.link)}`))).status).toBe(404)
      expect(await cleanUpInvites(getContainer(), new Date(now + 46 * 86400000))).toEqual({ expired: 0, deleted: 2 })
      const left = await sellers.listShopInvites({})
      expect(left.map((i) => i.status)).toEqual(["declined"])

      // A claim after the perk window: no free month.
      const c = (await api.post("/admin/shop-invites", { name: "Mama Put", category: "Food & drinks", country_code: "NG" }, owner)).data
      await sellers.updateShopInvites({ id: c.invite.id, created_at: new Date(now - 8 * 86400000) } as never)
      const login = await newLogin("mama@example.com")
      const { seller } = (await api.post("/sellers", { name: "Mama Put", invite: tokenOf(c.link) }, login)).data
      expect(seller.handle).toBe("mamaput")
      expect(seller.pro_paid_until).toBeNull()
    })
  },
})
