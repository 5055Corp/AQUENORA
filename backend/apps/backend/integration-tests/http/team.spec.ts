import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"

jest.setTimeout(120 * 1000)
const password = "supersecret123"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    type Res = { status: number; data: { message: string; type?: string } }
    const err = (p: Promise<unknown>): Promise<Res> => p.then(() => ({ status: 200, data: { message: "" } }), (e) => e.response)
    const login = async (email: string) => ({ headers: { authorization: `Bearer ${(await api.post("/auth/seller/emailpass", { email, password })).data.token}` } })

    it("team logins: invite, accept with the invited email, staff limits, removal stops access", async () => {
      const reg = await api.post("/auth/seller/emailpass/register", { email: "owner@example.com", password })
      await api.post("/sellers", { name: "Glow by Ada" }, { headers: { authorization: `Bearer ${reg.data.token}` } })
      const owner = await login("owner@example.com")

      // Invite: an email with the link.
      expect((await err(api.post("/sellers/me/staff", { email: "owner@example.com", name: "Me" }, owner))).status).toBe(400)
      const { staff } = (await api.post("/sellers/me/staff", { email: "Tolu@Example.com", name: "Tolu" }, owner)).data
      expect(staff).toMatchObject({ email: "tolu@example.com", status: "invited" })
      const [mail] = await getContainer().resolve(Modules.NOTIFICATION).listNotifications({ template: "aquenora-staff-invite" })
      const token = decodeURIComponent((mail.data as { text: string }).text.match(/\?staff=([^\s]+)/)![1])
      expect((await api.get(`/sellers/staff-invites/${token}`)).data.invite).toMatchObject({ shop: "Glow by Ada", email: "tolu@example.com" })
      expect((await err(api.get(`/sellers/staff-invites/${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`))).status).toBe(404)

      // Someone else's login can't use the invite.
      const other = await api.post("/auth/seller/emailpass/register", { email: "stranger@example.com", password })
      expect((await err(api.post(`/sellers/staff-invites/${token}/accept`, {}, { headers: { authorization: `Bearer ${other.data.token}` } }))).data.message).toBe("Sign up with tolu@example.com, the email the invite was sent to.")
      // The invited person signs up and joins.
      const tolu = await api.post("/auth/seller/emailpass/register", { email: "tolu@example.com", password })
      expect((await api.post(`/sellers/staff-invites/${token}/accept`, {}, { headers: { authorization: `Bearer ${tolu.data.token}` } })).data).toEqual({ joined: true })
      const st = await login("tolu@example.com")
      const me = (await api.get("/sellers/me", st)).data
      expect(me.seller.name).toBe("Glow by Ada")
      expect(me.staff).toMatchObject({ name: "Tolu" })
      expect((await api.get("/sellers/me", owner)).data.staff).toBeNull()

      // Staff can work on products and everyday settings...
      expect((await api.post("/sellers/me/products", { title: "Hair oil", price: 4000 }, st)).status).toBe(201)
      expect((await api.post("/sellers/me", { collections: [{ id: "oils", name: "Oils" }] }, st)).status).toBe(200)
      expect((await api.get("/sellers/me/orders", st)).status).toBe(200)
      // ...but not money, the plan, the team or the shop's main details.
      for (const path of ["/sellers/me/finance", "/sellers/me/payouts/banks", "/sellers/me/plan", "/sellers/me/staff", "/sellers/me/customers"]) {
        const r = await err(api.get(path, st))
        expect([path, r.status, r.data.type]).toEqual([path, 403, "owner_only"])
      }
      expect((await err(api.post("/sellers/me", { name: "Stolen Shop" }, st))).status).toBe(403)
      expect((await err(api.delete("/sellers/me", st))).status).toBe(403)
      expect((await api.get("/sellers/me/staff", owner)).data.staff).toMatchObject([{ name: "Tolu", status: "active" }])

      // Removing them stops access at once (even with the old token).
      await api.delete(`/sellers/me/staff/${staff.id}`, owner)
      expect((await err(api.get("/sellers/me", st))).status).toBe(401)
      expect((await err(api.post(`/sellers/staff-invites/${token}/accept`, {}, { headers: { authorization: `Bearer ${tolu.data.token}` } }))).status).toBe(404)
    })
  },
})
