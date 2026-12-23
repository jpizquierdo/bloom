import { expect, test } from "@playwright/test"

import { authFile, seed } from "./fixtures.ts"

test.use({ storageState: authFile.admin })

// Every page, as the admin (who sees every page and every action), on desktop and phone.
// This is the check that catches a dependency bump or a refactor breaking a page outright.
const pages = (ids: ReturnType<typeof seed>) => [
  "/",
  "/beans",
  `/beans/${ids.adminBean}`,
  "/brews",
  `/brews/${ids.brew}`,
  "/brews/new",
  `/brews/new?from=${ids.brew}`,
  "/tastings",
  "/roasters",
  `/roasters/${ids.roaster}`,
  "/brew-methods",
  "/grinders",
  "/users",
  "/api-keys",
]

test("every page renders without errors and fits the screen", async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(String(error)))
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()))

  for (const path of pages(seed())) {
    await test.step(path, async () => {
      await page.goto(path)
      await page.waitForLoadState("networkidle")

      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      await expect(page.getByText(/could not be loaded/)).toHaveCount(0)
      expect(errors, "console and page errors").toEqual([])

      // Nothing may push the page sideways (long names, wide tables).
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0)

      // Phones get cards instead of tables (docs/ARCHITECTURE.md, decision 17).
      if (testInfo.project.name === "phone") await expect(page.locator("table")).toHaveCount(0)
    })
  }
})
