import { readFileSync } from "node:fs"

/** The admin bootstrapped from BLOOM_ADMIN_EMAIL / BLOOM_ADMIN_PASSWORD when the API starts. */
export const ADMIN = {
  email: process.env.BLOOM_ADMIN_EMAIL ?? "admin@example.com",
  password: process.env.BLOOM_ADMIN_PASSWORD ?? "e2e-admin-password",
}

/** A regular account the setup creates, to check what a non-owner can do. */
export const USER = { email: "barista@example.com", username: "barista", password: "e2e-user-password" }

export const authFile = { admin: "e2e/.auth/admin.json", user: "e2e/.auth/user.json" }
export const seedFile = "e2e/.auth/seed.json"

/** Ids of the rows global-setup created for this run. */
export function seed(): {
  adminBean: number
  userBean: number
  brew: number
  roaster: number
  loginEmail: string
} {
  return JSON.parse(readFileSync(seedFile, "utf8"))
}
