import { expect, test } from "@playwright/test"

import { authFile } from "./fixtures.ts"

test.use({ storageState: authFile.user })

// The core write path, as a regular user: a new bean (and roaster), a bag of it, a brew,
// and a quick rating. If this breaks, the app is not usable.
test("add a bean, a lot and a brew, then rate the brew", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "phone", "one pass is enough for the write path; pages.spec covers phones")
  const name = `Flow bean ${Date.now().toString(36)}`
  const roaster = `Flow Roaster ${Date.now().toString(36)}`

  await page.goto("/beans")
  await page.getByRole("button", { name: "New bean" }).click()
  const beanDialog = page.getByRole("dialog")
  await beanDialog.getByLabel("Name").fill(name)
  await beanDialog.getByRole("combobox", { name: "Roaster" }).click()
  await page.getByPlaceholder("Search or type a new one…").fill(roaster)
  await page.getByRole("option", { name: `Create “${roaster}”` }).click()
  await beanDialog.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Bean added")).toBeVisible()

  // A new bean opens on its own page, where its first lot is added.
  await expect(page).toHaveURL(/\/beans\/\d+$/)
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible()

  await page.getByRole("button", { name: "Add lot" }).click()
  const lotDialog = page.getByRole("dialog")
  await lotDialog.getByLabel("Weight (g)").fill("250")
  await lotDialog.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Lot added")).toBeVisible()
  await expect(page.getByText("250 g").first()).toBeVisible()

  await page.getByRole("button", { name: "Log brew" }).click()
  const brewDialog = page.getByRole("dialog")
  await brewDialog.getByRole("combobox", { name: "Method" }).click()
  await page.getByRole("option").first().click()
  await brewDialog.getByLabel("Dose (g)").fill("15")
  await brewDialog.getByRole("button", { name: "Log brew" }).click()
  await expect(page.getByText("Brew logged")).toBeVisible()

  // The quick rating on the brews log creates a stars-only tasting.
  await page.goto("/brews")
  const card = page.locator("[data-slot=card]", { hasText: name })
  await card.getByRole("button", { name: "4 stars" }).click()
  await expect(page.getByText("Tasting added")).toBeVisible()
  await expect(card.getByRole("button", { name: "4 stars" })).toHaveAttribute("aria-pressed", "true")

  await page.goto("/tastings")
  await expect(page.locator("[data-slot=card]", { hasText: name })).toBeVisible()
})

test.describe("on a phone", () => {
  // The admin's seeded bean has an open lot, so the form offers it.
  test.use({ storageState: authFile.admin })

  // The tab bar is the only navigation there: without it, no page but the dashboard is reachable.
  test("log a brew and move around from the tab bar", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "phone", "the tab bar is phone only")
    await page.goto("/")
    const tabs = page.getByRole("navigation", { name: "Main" })

    await tabs.getByRole("button", { name: "Log brew" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("combobox", { name: "Bean" }).click()
    await page.getByRole("option").first().click()
    await dialog.getByRole("combobox", { name: "Method" }).click()
    await page.getByRole("option").first().click()
    await dialog.getByLabel("Dose (g)").fill("15")

    // Sideways, an iPhone is wide enough for the desktop layout; the form must survive that.
    const portrait = page.viewportSize()!
    await page.setViewportSize({ width: 844, height: 390 })
    // By CSS: an open dialog hides the bar from role queries even while it is there.
    await expect(page.locator('nav[aria-label="Main"]')).toHaveCount(0)
    await expect(dialog.getByLabel("Dose (g)")).toHaveValue("15")
    await page.setViewportSize(portrait)

    await dialog.getByRole("button", { name: "Log brew" }).click()
    await expect(page.getByText("Brew logged")).toBeVisible()

    await tabs.getByRole("link", { name: "Brews" }).click()
    await expect(page).toHaveURL("/brews")

    // Everything else is in the sidebar, behind "More".
    await tabs.getByRole("button", { name: "More" }).click()
    await page.getByRole("dialog").getByRole("link", { name: "Tastings" }).click()
    await expect(page).toHaveURL("/tastings")
    await expect(page.getByRole("dialog")).toHaveCount(0)
  })
})
