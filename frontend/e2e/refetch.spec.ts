import { readFileSync } from "node:fs"

import { expect, test } from "@playwright/test"

import { authFile, seed } from "./fixtures.ts"

test.use({ storageState: authFile.admin })

// Coming back to the app refetches (src/main.tsx). A row that changed meanwhile resets the
// dialog editing it, so nothing may refetch while a dialog is open.
test("coming back refreshes the page, but not under a form being filled in", async ({ page, context, request }) => {
  const token = JSON.parse(readFileSync(authFile.admin, "utf8")).origins[0].localStorage[0].value
  const bean = seed().userBean
  const newName = `Renamed bean ${Date.now().toString(36)}`
  const refocus = () =>
    page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })))
  const reconnect = async () => {
    await context.setOffline(true)
    await context.setOffline(false)
  }

  await page.goto(`/beans/${bean}`)
  await page.getByRole("button", { name: "Edit" }).click()
  const name = page.getByRole("dialog").getByLabel("Name")
  await name.fill("Half-typed name")

  // Someone else renames the bean.
  const renamed = await request.patch(`/api/v1/beans/${bean}`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { name: newName },
  })
  expect(renamed.ok()).toBe(true)

  for (const comeBack of [refocus, reconnect]) {
    await comeBack()
    await page.waitForTimeout(500) // long enough for a wrong refetch to land
    await expect(name).toHaveValue("Half-typed name")
  }

  // With the dialog closed, coming back does bring the new name.
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await refocus()
  await expect(page.getByRole("heading", { level: 1, name: newName })).toBeVisible()
})
