import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

jest.setTimeout(120 * 1000)
const password = "supersecret123"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    const status = (p: Promise<unknown>) => p.then(() => 200, (e) => e.response.status)

    it("owner login: the admin email works in any capitals; wrong details and non-admins get one answer", async () => {
      // The admin login was created with capitals.
      const reg = await api.post("/auth/user/emailpass/register", { email: "Admin.Owner@Example.com", password })
      const { createUserAccountWorkflow } = await import("@medusajs/medusa/core-flows")
      const authIdentityId = JSON.parse(Buffer.from(reg.data.token.split(".")[1], "base64").toString()).auth_identity_id
      await createUserAccountWorkflow(getContainer()).run({ input: { authIdentityId, userData: { email: "admin.owner@example.com" } } })
      // Medusa's own admin login needs the exact capitals.
      expect(await status(api.post("/auth/user/emailpass", { email: "admin.owner@example.com", password }))).toBe(401)

      for (const email of ["admin.owner@example.com", "ADMIN.OWNER@EXAMPLE.COM", " Admin.Owner@Example.com "]) {
        const { token } = (await api.post("/auth/owner-login", { email, password })).data
        expect(await status(api.get("/admin/disputes?status=all", { headers: { authorization: `Bearer ${token}` } }))).toBe(200)
      }
      expect(await status(api.post("/auth/owner-login", { email: "admin.owner@example.com", password: "wrong-password" }))).toBe(401)
      expect(await status(api.post("/auth/owner-login", { email: "nobody@example.com", password }))).toBe(401)

      // A seller's login isn't an admin login.
      const seller = await api.post("/auth/seller/emailpass/register", { email: "shop@example.com", password })
      await api.post("/sellers", { name: "Adire House" }, { headers: { authorization: `Bearer ${seller.data.token}` } })
      expect(await status(api.post("/auth/owner-login", { email: "shop@example.com", password }))).toBe(401)
    })
  },
})
