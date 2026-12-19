/* eslint-disable @typescript-eslint/no-require-imports -- Standalone browser regression uses the CI Playwright runtime. */
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const base = process.env.MIGRA_BASE_URL?.replace(/\/$/, "");
const credentials = process.env.MIGRA_TEST_CREDENTIAL_FILE
  ? readFileSync(process.env.MIGRA_TEST_CREDENTIAL_FILE, "utf8") : "";
const username = process.env.MIGRA_TEST_USERNAME || credentials.match(/^账号：(.+)$/m)?.[1];
const password = process.env.MIGRA_TEST_PASSWORD || credentials.match(/^密码：(.+)$/m)?.[1];
if (!base || !username || !password) throw new Error("Set explicitly isolated browser-test credentials and MIGRA_BASE_URL.");

function dashboard(range, summary, revised = false) {
  const item = {
    source: "办理流程", source_id: `switch-${range}`, reminder_type: "STEP", target_tab: "workflow",
    due_date: "2026-10-15", order_no: "SWITCH-TEST", title: `范围样本 ${range}`,
    project_name: "局部切换测试", main_applicant: "切换样本",
  };
  return {
    activeOrders: summary ? (revised ? 34 : 12) : 0,
    totalOrders: summary ? 36 : 0, effectiveOrders: summary ? 30 : 0,
    receiptsMinor: summary ? 258024 : 0, paymentsMinor: summary ? 200000 : 0,
    expectedProfitMinor: summary ? 65000 : 0,
    receivableMinor: summary ? 123456 : 0, payableMinor: summary ? 65432 : 0,
    balanceMinor: summary ? 58024 : 0, trend: [], reminders: [],
    reminderGroups: [{ order_no: item.order_no, project_name: item.project_name, main_applicant: item.main_applicant, reminder_count: 1, reminders: [item] }],
    reminderOrderTotal: 1, reminderItemTotal: 1,
    reminderCounts: { todayKey: "2026-10-15", today: 1, overdue: 1, week: 1 },
    reminderPagination: { page: 1, pageSize: 5, hasMore: false },
    access: { orders: true, finance: true, materials: true, tasks: true, ordersWrite: true },
  };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${base}/api/auth/login`);
    await page.locator("#username").fill(username);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "进入系统" }).click();
    await page.waitForURL(`${base}/`);

    for (const surface of ["desktop", "mobile"]) {
      await page.setViewportSize({ width: surface === "mobile" ? 390 : 1440, height: 900 });
      const calls = [];
      let delayed = false;
      let fail = false;
      let revised = false;
      let release;
      await page.route("**/api/data/dashboard?*", async route => {
        const params = new URL(route.request().url()).searchParams;
        calls.push(params);
        if (delayed) await new Promise(resolve => { release = resolve; });
        if (fail) return route.fulfill({ status: 500, json: { error: "局部请求失败样本" } });
        await route.fulfill({ json: dashboard(params.get("range"), params.get("summary") !== "0", revised) }).catch(() => {});
      });
      await page.goto(`${base}${surface === "mobile" ? "/m" : "/?range=today"}`);
      const region = page.getByRole("region", { name: "订单提醒" });
      await region.getByText("范围样本 today", { exact: true }).waitFor();
      assert.equal(calls[0].get("summary"), "1");
      if (surface === "mobile") await page.getByText("订单概况", { exact: true }).click();
      if (surface === "desktop") {
        const overview = page.getByRole("article", { name: "经营概况" });
        for (const value of ["30", "36", "580.24", "650.00", "2,580.24", "2,000.00", "1,234.56", "654.32"]) {
          assert.ok(await overview.getByText(value, { exact: true }).isVisible());
        }
      }
      const outside = () => page.locator("main").evaluate(element => {
        const copy = element.cloneNode(true);
        copy.querySelector("#reminders")?.remove();
        copy.querySelector("[data-reminder-preview]")?.remove();
        return copy.textContent.replace(/\s+/g, " ").trim();
      });
      const before = await outside();
      const navigationRequests = [];
      const recordNavigation = request => {
        if (request.headers()["next-router-prefetch"]) return;
        if (request.isNavigationRequest() || new URL(request.url()).searchParams.has("_rsc")) navigationRequests.push(request.url());
      };
      page.on("request", recordNavigation);
      delayed = true;
      await region.getByRole("button", { name: /^逾期/ }).click();
      await page.waitForFunction(() => new URL(location.href).searchParams.get("range") === "overdue");
      await page.waitForTimeout(100);
      try {
        assert.equal(await outside(), before, `${surface}: only the reminder region may change during loading`);
        assert.deepEqual(navigationRequests, [], `${surface}: range changes must not fetch another document or RSC page`);
        assert.equal(calls.at(-1).get("summary"), "0", "range changes must not reload financial/order summaries");
      } finally {
        delayed = false;
        release?.();
      }
      await region.getByText("范围样本 overdue", { exact: true }).waitFor();
      assert.equal(await outside(), before, "summary-only placeholder values must never replace the existing summary");
      if (surface === "mobile") assert.equal(await page.getByText("在办订单：12", { exact: true }).isVisible(), true);
      delayed = true;
      release = undefined;
      await region.getByRole("button", { name: /^未来 7 天/ }).click();
      const deadline = Date.now() + 5000;
      while (!release && Date.now() < deadline) await page.waitForTimeout(10);
      assert.ok(release, "the delayed reminder request should start");
      const releaseOldRequest = release;
      delayed = false;
      await region.getByRole("button", { name: /^今天/ }).click();
      await region.getByText("范围样本 today", { exact: true }).waitFor();
      releaseOldRequest();
      await page.waitForTimeout(100);
      assert.equal(await region.getByText("范围样本 week", { exact: true }).count(), 0, "a cancelled range request must not overwrite the latest selection");
      assert.equal(await outside(), before);
      fail = true;
      await region.getByRole("button", { name: /^未来 7 天/ }).click();
      await region.getByRole("alert").waitFor();
      assert.equal(await outside(), before, "a reminder failure must not remove unrelated content");
      fail = false;
      await region.getByRole("button", { name: "重试", exact: true }).click();
      await region.getByText("范围样本 week", { exact: true }).waitFor();
      assert.equal(calls.at(-1).get("summary"), "0", "retry refreshes only the failed reminder request");
      await region.getByRole("button", { name: /^今天/ }).click();
      await region.getByText("范围样本 today", { exact: true }).waitFor();
      assert.equal(new URL(page.url()).searchParams.get("range"), surface === "desktop" ? "today" : null);
      assert.equal(await outside(), before);
      if (surface === "mobile") {
        revised = true;
        await page.getByRole("button", { name: "刷新提醒", exact: true }).click();
        await page.getByText("在办订单：34", { exact: true }).waitFor();
        assert.equal(calls.at(-1).get("summary"), "1", "explicit refresh updates the summary too");
      }
      page.off("request", recordNavigation);
      await page.unroute("**/api/data/dashboard?*");
      console.log(`PASS ${surface}: local loading/error/retry, stable summaries, no document/RSC navigation, reminder-only requests and URL synchronization`);
    }
    await context.request.post(`${base}/api/auth/logout`, { headers: { origin: base } });
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
