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

    it("owner can change the admin login email (current password needed; taken emails refused)", async () => {
      const reg = await api.post("/auth/user/emailpass/register", { email: "Admin.Old@Example.com", password })
      const { createUserAccountWorkflow } = await import("@medusajs/medusa/core-flows")
      const authIdentityId = JSON.parse(Buffer.from(reg.data.token.split(".")[1], "base64").toString()).auth_identity_id
      await createUserAccountWorkflow(getContainer()).run({ input: { authIdentityId, userData: { email: "Admin.Old@Example.com" } } })
      const token = (await api.post("/auth/owner-login", { email: "admin.old@example.com", password })).data.token
      const headers = { authorization: `Bearer ${token}` }

      expect(await status(api.post("/admin/owner-email", { email: "new@example.com", password: "wrong" }, { headers }))).toBe(400)
      // A seller's login is a real account: never taken over.
      const seller = await api.post("/auth/seller/emailpass/register", { email: "shop@example.com", password: "another-pass1" })
      await api.post("/sellers", { name: "Adire House" }, { headers: { authorization: `Bearer ${seller.data.token}` } })
      expect(await status(api.post("/admin/owner-email", { email: "Shop@Example.com", password }, { headers }))).toBe(400)
      expect(await status(api.post("/auth/seller/emailpass", { email: "shop@example.com", password: "another-pass1" }))).toBe(200)
      expect(await status(api.post("/admin/owner-email", { email: "new@example.com", password }))).toBe(401)

      // A half-finished invite left a login with no account for the new email: it doesn't block the change.
      await api.post("/auth/user/emailpass/register", { email: "new.owner@example.com", password: "leftover-pass1" })
      expect((await api.post("/admin/owner-email", { email: "New.Owner@Example.com", password }, { headers })).data.email).toBe("new.owner@example.com")
      // The new email signs in (any capitals, including Medusa's own admin login in lower case); the old one doesn't.
      expect(await status(api.post("/auth/user/emailpass", { email: "new.owner@example.com", password }))).toBe(200)
      expect(await status(api.post("/auth/owner-login", { email: "NEW.OWNER@example.com", password }))).toBe(200)
      expect(await status(api.post("/auth/owner-login", { email: "admin.old@example.com", password }))).toBe(401)
      const me = (await api.get("/admin/users/me", { headers: { authorization: `Bearer ${(await api.post("/auth/user/emailpass", { email: "new.owner@example.com", password })).data.token}` } })).data.user
      expect(me.email).toBe("new.owner@example.com")
    })
  },
})
