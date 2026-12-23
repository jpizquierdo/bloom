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

  // Logging a brew is its own page, with this bean already picked; saving comes back here.
  const beanUrl = page.url()
  await page.getByRole("link", { name: "Log brew" }).click()
  await expect(page.getByRole("combobox", { name: "Bean" })).toContainText(name)
  await page.getByRole("combobox", { name: "Method" }).click()
  await page.getByRole("option").first().click()
  await page.getByLabel("Dose (g)").fill("15")
  await page.getByRole("button", { name: "Log brew" }).click()
  await expect(page.getByText("Brew logged")).toBeVisible()
  await expect(page).toHaveURL(beanUrl)

  // The quick rating on the brews log creates a stars-only tasting.
  await page.goto("/brews")
  const card = page.locator("[data-slot=card]", { hasText: name })
  await card.getByRole("button", { name: "4 stars" }).click()
  await expect(page.getByText("Tasting added")).toBeVisible()
  await expect(card.getByRole("button", { name: "4 stars" })).toHaveAttribute("aria-pressed", "true")

  await page.goto("/tastings")
  await expect(page.locator("[data-slot=card]", { hasText: name })).toBeVisible()
})

test("the timer fills in the brew time and the bloom", async ({ page }) => {
  await page.clock.install()
  await page.goto("/brews/new")
  await page.getByRole("button", { name: "Start" }).click()
  // Saving now would log a brew without its time.
  await expect(page.getByRole("button", { name: "Stop the timer to save" })).toBeDisabled()

  await page.clock.fastForward(45_000)
  await page.getByRole("button", { name: "Bloom" }).click()
  await page.clock.fastForward(100_000)
  await expect(page.getByRole("timer")).toHaveText(/2:(2[5-9]|3\d)/)
  // A double tap must not start over and lose the time.
  await page.getByRole("button", { name: "Stop", exact: true }).dblclick()
  await expect(page.getByRole("button", { name: "Restart" })).toBeVisible()

  // The clock keeps ticking between steps, so allow a few seconds over 45 and 145.
  await page.getByText("More details").click()
  await expect(page.getByLabel("Bloom / pre-infusion (s)")).toHaveValue(/^(4[5-9]|5\d)$/)
  await expect(page.getByLabel("Brew time (s)")).toHaveValue(/^1(4[5-9]|5\d)$/)
})

test.describe("on a phone", () => {
  // The admin's seeded bean has an open lot, so the form offers it.
  test.use({ storageState: authFile.admin })

  // The tab bar is the only navigation there: without it, no page but the dashboard is reachable.
  test("log a brew and move around from the tab bar", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "phone", "the tab bar is phone only")
    await page.goto("/")
    const tabs = page.getByRole("navigation", { name: "Main" })

    await tabs.getByRole("link", { name: "Beans" }).click()
    await expect(page).toHaveURL("/beans")
    await tabs.getByRole("link", { name: "Log brew" }).click()
    await page.getByRole("combobox", { name: "Bean" }).click()
    await page.getByRole("option").first().click()
    await page.getByRole("combobox", { name: "Method" }).click()
    await page.getByRole("option").first().click()
    const dose = page.getByLabel("Dose (g)")
    await dose.fill("15")

    // Sideways, an iPhone is wide enough for the desktop layout; the form must survive that.
    const portrait = page.viewportSize()!
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(page.getByRole("button", { name: "Toggle Sidebar" })).toBeVisible()
    await expect(dose).toHaveValue("15")
    await page.setViewportSize(portrait)

    // Going back asks first, and staying keeps what was typed.
    await page.goBack()
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click()
    await expect(page).toHaveURL("/brews/new")
    await expect(dose).toHaveValue("15")

    // Going back during a slow save must leave the page once, not twice.
    await page.route("**/api/v1/brews", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500))
      await route.continue()
    })
    await page.getByRole("button", { name: "Log brew" }).click()
    await page.goBack()
    await expect(page.getByRole("alertdialog")).toBeVisible()
    await expect(page.getByText("Brew logged")).toBeVisible()
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    await expect(page).toHaveURL("/beans")

    await tabs.getByRole("link", { name: "Brews" }).click()
    await expect(page).toHaveURL("/brews")

    // Everything else is in the sidebar, behind "More".
    await tabs.getByRole("button", { name: "More" }).click()
    await page.getByRole("dialog").getByRole("link", { name: "Tastings" }).click()
    await expect(page).toHaveURL("/tastings")
    await expect(page.getByRole("dialog")).toHaveCount(0)
  })
})
