import { mkdirSync, writeFileSync } from "node:fs"

import type { FullConfig } from "@playwright/test"

import { ADMIN, USER, authFile, seedFile } from "./fixtures.ts"

/**
 * Log in once per account and seed through the API. Login is rate limited per account
 * (5 per 15 min), so the specs reuse these sessions instead of logging in themselves.
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0].use.baseURL as string
  const api = (path: string, init: RequestInit = {}, token?: string) =>
    fetch(`${baseURL}/api/v1${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    })
  const login = async (email: string, password: string) => {
    const response = await api("/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: email, password }),
    })
    if (!response.ok) throw new Error(`login ${email}: ${response.status} ${await response.text()}`)
    return ((await response.json()) as { access_token: string }).access_token
  }
  const post = async (token: string, path: string, body: unknown) => {
    const response = await api(path, { method: "POST", body: JSON.stringify(body) }, token)
    if (!response.ok) throw new Error(`POST ${path}: ${response.status} ${await response.text()}`)
    return (await response.json()) as { id: number }
  }

  const adminToken = await login(ADMIN.email, ADMIN.password)
  // The database may survive between local runs; the user then already exists.
  const created = await api("/users", { method: "POST", body: JSON.stringify(USER) }, adminToken)
  if (!created.ok && created.status !== 409) throw new Error(`create user: ${created.status}`)
  const userToken = await login(USER.email, USER.password)

  // A unique run id keeps reruns against the same database from colliding on names.
  const run = Date.now().toString(36)
  // A fresh account for the login-form test, so its attempts never count against the others.
  const loginEmail = `login-${run}@example.com`
  await post(adminToken, "/users", { email: loginEmail, username: `login-${run}`, password: USER.password })
  // A fresh database has no brew methods; only an admin can add one.
  const methods = (await (await api("/brew-methods", {}, adminToken)).json()) as { id: number }[]
  const method = methods[0] ?? (await post(adminToken, "/brew-methods", { name: "V60", category: "pourover" }))
  const adminBean = await post(adminToken, "/beans", { name: `Admin bean ${run}`, roaster: `E2E Roaster ${run}` })
  const userBean = await post(userToken, "/beans", { name: `User bean ${run}`, roaster: `E2E Roaster ${run}` })
  await post(adminToken, `/beans/${adminBean.id}/lots`, { roast_date: "2026-03-01", weight_grams: 250, price: 18.5 })
  const brew = await post(adminToken, "/brews", {
    bean_id: adminBean.id,
    method_id: method.id,
    dose_grams: 15,
    water_grams: 250,
    brew_time_seconds: 180,
  })
  await post(adminToken, `/brews/${brew.id}/tastings`, { overall: 4, descriptors: ["citrus"] })
  const roasters = (await (await api("/roasters", {}, adminToken)).json()) as { id: number; name: string }[]
  const roaster = roasters.find((item) => item.name === `E2E Roaster ${run}`)

  mkdirSync("e2e/.auth", { recursive: true })
  for (const [file, token] of [[authFile.admin, adminToken], [authFile.user, userToken]]) {
    writeFileSync(
      file,
      JSON.stringify({
        cookies: [],
        origins: [{ origin: new URL(baseURL).origin, localStorage: [{ name: "bloom_token", value: token }] }],
      }),
    )
  }
  writeFileSync(
    seedFile,
    JSON.stringify({ adminBean: adminBean.id, userBean: userBean.id, brew: brew.id, roaster: roaster?.id, loginEmail }),
  )
}
