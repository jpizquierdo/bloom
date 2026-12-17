import { expect, test } from "@playwright/test"

import { authFile, seed } from "./fixtures.ts"

// Everyone reads every row; only its creator or an admin edits it (canEdit in src/lib/auth.ts).
// The API enforces it too; this checks the UI does not offer actions that would be refused.

test.describe("a regular user", () => {
  test.use({ storageState: authFile.user })

  test("cannot edit someone else's bean or its lots", async ({ page }) => {
    await page.goto(`/beans/${seed().adminBean}`)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Merge duplicate" })).toHaveCount(0)
    await expect(page.getByText("250 g").first()).toBeVisible()
    await expect(page.getByRole("button", { name: "Row actions" })).toHaveCount(0)
  })

  test("can edit their own bean", async ({ page }) => {
    await page.goto(`/beans/${seed().userBean}`)
    await expect(page.getByRole("button", { name: "Edit" })).toBeVisible()
  })
})

test.describe("an admin", () => {
  test.use({ storageState: authFile.admin })

  test("can edit anyone's bean", async ({ page }) => {
    await page.goto(`/beans/${seed().userBean}`)
    await expect(page.getByRole("button", { name: "Edit" })).toBeVisible()
  })
})
