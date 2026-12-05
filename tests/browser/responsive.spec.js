import { test, expect } from "@playwright/test";

const viewports = [
  { name: "small mobile", width: 320, height: 740 },
  { name: "mobile", width: 360, height: 800 },
  { name: "large mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "small desktop", width: 1024, height: 768 },
  { name: "desktop", width: 1440, height: 900 },
];

for (const viewport of viewports) {
  test(`public homepage fits ${viewport.name} (${viewport.width}px)`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto("/");
    await expect(page.locator(".cards .card")).toHaveCount(4);
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
    }));
    expect(dimensions.document, `horizontal overflow: ${JSON.stringify(dimensions)}`).toBeLessThanOrEqual(dimensions.viewport + 1);
    expect(pageErrors).toEqual([]);
  });

  test(`admin sign-in fits ${viewport.name} (${viewport.width}px)`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto("/admin/");
    await expect(page.getByRole("heading", { name: "Administrator Sign In" })).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
    }));
    expect(dimensions.document, `horizontal overflow: ${JSON.stringify(dimensions)}`).toBeLessThanOrEqual(dimensions.viewport + 1);
    expect(pageErrors).toEqual([]);
  });
}

test("public navigation, language switching, branch tabs and inquiry form work", async ({ page }) => {
  await page.route("**/api/public/products**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ products: [], categories: [], content: [] }),
  }));
  let submittedInquiry = null;
  await page.route("**/api/public/inquiries", route => {
    submittedInquiry = JSON.parse(route.request().postData() || "{}");
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
  await page.route("**/api/public/security-config", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ enabled: true, siteKey: "1x00000000000000000000AA" }),
  }));
  await page.route(/challenges\\.cloudflare\\.com\\/turnstile\\/v0\\/api\\.js/, route => route.fulfill({
    status: 200,
    contentType: "application/javascript",
    body: "window.turnstile = { render: function(el, options){ options.callback('qa-turnstile-token'); return 'qa-widget'; }, reset: function(){} };",
  }));

  await page.goto("/");
  await page.getByRole("button", { name: /ENGLISH/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await page.getByRole("button", { name: /বাংলা/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  await page.locator('[data-branch="lazeez"]').click();
  await expect(page.locator("#branch")).toHaveClass(/active/);
  await expect(page.locator("#branchHero h1")).toContainText("Laziz Food");
  await page.getByRole("button", { name: /Information|معلومات/ }).click();
  await expect(page.locator(".inquiry-form")).toBeVisible();
  await expect.poll(() => page.evaluate(() => typeof window.turnstile === "object")).toBe(true);
  await page.locator('.inquiry-form input[name="name"]').fill("QA Test");
  await page.locator('.inquiry-form textarea[name="message"]').fill("Browser QA only");
  await page.locator(".inquiry-form button[type=submit]").click();
  await expect(page.locator(".inquiry-form .panel-status")).toContainText(/received|গ্রহণ|استلام/);
  expect(submittedInquiry.turnstileToken).toBe("qa-turnstile-token");
  await page.getByRole("button", { name: /Back to homepage|العودة/ }).click();
  await expect(page.locator("#home")).toHaveClass(/active/);
});

test("admin sign-in and dashboard navigation work with isolated API fixtures", async ({ page }) => {
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    let body = {};
    if (url.pathname === "/api/auth/me") {
      // Start from a genuinely signed-out state; otherwise the generic 200 fixture
      // makes the application treat an empty response as an existing session.
      await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "unauthorized" }) });
      return;
    } else if (url.pathname === "/api/auth/login") {
      body = { profile: { display_name: "QA Admin", role: "super_admin" } };
    } else if (url.pathname === "/api/public/companies") {
      body = { companies: [] };
    } else if (url.pathname === "/api/admin/products") {
      body = { products: [] };
    } else if (url.pathname === "/api/admin/partnership-investors") {
      body = { records: [] };
    } else if (url.pathname === "/api/admin/orders") {
      body = { orders: [] };
    } else if (url.pathname === "/api/admin/inquiries") {
      body = { inquiries: [] };
    } else if (url.pathname === "/api/admin/content") {
      body = { content: [] };
    } else if (url.pathname === "/api/admin/reviews") {
      body = { reviews: [] };
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });

  await page.goto("/admin/");
  await page.locator("#email").fill("qa@example.test");
  await page.locator("#password").fill("not-a-real-password");
  await page.getByRole("button", { name: "Secure sign in" }).click();
  await expect(page.locator("#dashboard")).toBeVisible();
  await page.getByRole("button", { name: "Orders" }).click();
  await expect(page.locator("#ordersPanel")).toBeVisible();
  await expect(page.locator("#ordersList")).toContainText("No orders yet");
});
