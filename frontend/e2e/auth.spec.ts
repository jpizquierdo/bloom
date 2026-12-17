import { expect, test } from "@playwright/test"

import { USER, seed } from "./fixtures.ts"

test("log in through the form", async ({ page }, testInfo) => {
  // Login is rate limited per account; one pass is enough.
  test.skip(testInfo.project.name === "phone", "desktop only")
  await page.goto("/login")
  await page.getByLabel("Email or username").fill(seed().loginEmail)
  await page.getByLabel("Password").fill("not the password")
  await page.getByRole("button", { name: "Log in" }).click()
  await expect(page.getByText(/incorrect/i)).toBeVisible()

  await page.getByLabel("Password").fill(USER.password)
  await page.getByRole("button", { name: "Log in" }).click()
  await expect(page).toHaveURL("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
})

test("an expired session goes back to the login page without an error toast", async ({ page }) => {
  // The 401 handler reloads the page on /login, which would wipe a toast before we could
  // look for it; record any toast in sessionStorage, which survives the reload.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector("[data-sonner-toast]")) sessionStorage.setItem("toastSeen", "1")
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto("/login")
  await page.evaluate(() => localStorage.setItem("bloom_token", "expired.or.forged"))
  await page.goto("/beans")
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByLabel("Email or username")).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem("toastSeen"))).toBeNull()
})
