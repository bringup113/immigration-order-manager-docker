/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS runner supports external Playwright. */
const assert = require("node:assert/strict");
const { mkdirSync, readFileSync } = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const base = (process.env.MIGRA_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const orderNo = "CI-FIXTURE-2026091501";
const credentialText = process.env.MIGRA_TEST_CREDENTIAL_FILE
  ? readFileSync(process.env.MIGRA_TEST_CREDENTIAL_FILE, "utf8") : "";
const username = process.env.MIGRA_TEST_USERNAME || credentialText.match(/^账号：(.+)$/m)?.[1];
const password = process.env.MIGRA_TEST_PASSWORD || credentialText.match(/^密码：(.+)$/m)?.[1];
if (!username || !password) throw new Error("Provide isolated browser-test credentials");
const screenshotDir = process.env.MIGRA_MOBILE_SCREENSHOT_DIR;
if (screenshotDir) mkdirSync(screenshotDir, { recursive: true });

(async () => {
  const manifestResponse = await fetch(`${base}/manifest.webmanifest`, { redirect: "manual" });
  assert.equal(manifestResponse.status, 200, "PWA manifest must be public");
  const manifest = await manifestResponse.json();
  assert.equal(manifest.start_url, "/m");
  assert.equal(manifest.scope, "/m");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#f5f6fb");
  assert.equal(manifest.background_color, manifest.theme_color);
  const workerResponse = await fetch(`${base}/sw.js`, { redirect: "manual" });
  assert.equal(workerResponse.status, 200, "service worker must be public");
  assert.match(workerResponse.headers.get("cache-control") || "", /no-cache|no-store/);
  assert.doesNotMatch(await workerResponse.text(), /\/api\//);

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const deepLink = `/m/orders/${orderNo}?tab=finance`;
    await page.goto(`${base}${deepLink}`);
    await page.waitForURL(/\/api\/auth\/login\?/);
    const checkTheme = async () => {
      assert.equal(await page.locator('meta[name="theme-color"]').getAttribute("content"), manifest.theme_color);
    };
    await checkTheme();
    assert.ok(await page.locator(".brand img").evaluate((img) => img.complete && img.naturalWidth > 0));
    const loginUrl = new URL(page.url());
    assert.equal(loginUrl.searchParams.get("return_to"), deepLink);
    await page.locator("#username").fill(username);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "进入系统" }).click();
    await page.waitForURL(`${base}${deepLink}`);
    await page.getByRole("heading", { name: "实际流水" }).waitFor();
    await checkTheme();
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/detail.png`, fullPage: true });
    assert.equal(await page.getByRole("link", { name: "订单收支" }).getAttribute("aria-current"), "page");
    console.log("PASS protected mobile deep link and finance read");
    const detailUrl = base + "/api/orders/" + orderNo + "?section=finance&cashStatus=active&surface=mobile";
    const detail = async () => {
      const response = await page.request.get(detailUrl);
      assert.equal(response.status(), 200, await response.text());
      return response.json();
    };
    const beforeEdit = await detail();
    const original = beforeEdit.cashEntries.find((entry) => entry.id === "cash_ci_fixture");
    assert.ok(original, "fixed cash fixture is available");
    try {
      await page.getByRole("button", { name: "修改CI 测试收款" }).click();
      const editor = page.getByRole("dialog", { name: "修改收款流水" });
      await editor.waitFor();
      assert.equal(await editor.getByLabel(/原币金额/).inputValue(), "50");
      const usdRate = editor.getByLabel("汇率（固定）");
      assert.ok(await usdRate.isVisible());
      assert.equal(await usdRate.inputValue(), "1");
      assert.equal(await usdRate.isEditable(), false);
      await editor.getByLabel("本位币金额（USD）").fill("55");
      assert.equal(await editor.getByLabel(/原币金额/).inputValue(), "55");
      await editor.getByRole("button", { name: "保存修改" }).click();
      await page.getByText("流水修改已保存。").waitFor();
      const changed = await detail();
      assert.equal(changed.cashEntries.length, beforeEdit.cashEntries.length);
      const result = changed.cashEntries.find((entry) => entry.id === original.id);
      assert.equal(Number(result.amount_minor), 5500);
      assert.equal(Number(result.base_amount_minor), 5500);
      assert.equal(Number(result.rate_scaled), 100000000);
      assert.equal(changed.receivedBaseMinor, beforeEdit.receivedBaseMinor + 500);
      const paymentQuery = page.waitForResponse((response) =>
        new URL(response.url()).searchParams.get("cashDirection") === "PAYMENT" && response.ok());
      await page.getByRole("button", { name: "付款", exact: true }).click();
      await paymentQuery;
      await page.getByText("暂无收付款记录。").waitFor();
      await page.getByRole("button", { name: "全部", exact: true }).click();
      await page.getByText("CI 测试收款", { exact: true }).waitFor();
    } finally {
      const current = await detail();
      const row = current.cashEntries.find((entry) => entry.id === original.id);
      if (Number(row.amount_minor) !== Number(original.amount_minor)) {
        const restore = await page.request.post(base + "/api/orders/" + orderNo, {
          headers: { origin: base },
          data: {
            action: "saveCashEntry", entryId: original.id, expectedVersion: current.order.version,
            direction: original.direction, entryDate: original.entry_date, description: original.description,
            currency: original.currency, calculatedField: "baseAmount", amount: String(Number(original.amount_minor) / 100),
            baseAmount: String(Number(original.base_amount_minor) / 100), ratePerUsd: String(original.rate_per_usd),
            notes: original.notes || "", orderPlanId: original.order_plan_id || "",
          },
        });
        assert.equal(restore.status(), 200, await restore.text());
      }
    }
    console.log("PASS mobile cash edit keeps record identity and filters the actual ledger");


    await page.goto(`${base}/m`);
    await page.getByRole("navigation", { name: "手机端主导航" }).getByRole("link").first().waitFor();
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/home.png`, fullPage: true });
    assert.equal(await page.getByRole("navigation", { name: "手机端主导航" }).getByRole("link").count(), 4);
    await page.getByRole("heading", { name: "办理提醒", exact: true }).waitFor();
    await page.goto(`${base}/m/orders`);
    await page.getByText("CI 主申请人").first().waitFor();
    await page.getByRole("button", { name: "筛选与排序" }).click();
    assert.equal(await page.getByLabel("订单排序").inputValue(), "signed_desc");
    assert.deepEqual(await page.getByLabel("订单排序").locator("option").evaluateAll((options) => options.map((option) => option.value)), ["signed_desc", "signed_asc", "created_desc", "updated_desc"]);
    assert.equal(await page.locator('a[href^="/orders"], a[href^="/projects"], a[href^="/agents"], a[href^="/settings"]').count(), 0);
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/orders.png`, fullPage: true });
    await page.getByRole("link", { name: /CI 主申请人.*CI 固定测试项目/ }).first().click();
    await page.waitForURL(new RegExp(`/m/orders/${orderNo}$`));
    await page.getByRole("heading", { name: "办理流程" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "办理与跟进" }).getAttribute("aria-current"), "page");
    assert.equal(await page.getByRole("navigation", { name: "订单详情模块" }).getByRole("link").count(), 4);
    assert.equal(await page.getByText("订单概览").count(), 0);
    console.log("PASS real order list sorting and four-module detail");

    await page.goto(`${base}/m/search`);
    await page.getByRole("textbox", { name: "全局搜索关键词" }).fill("CI 主申请人");
    await page.getByText("CI 固定测试项目 · CI 主申请人").first().waitFor({ timeout: 30000 });
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/search.png`, fullPage: true });
    await page.getByText("CI 固定测试项目 · CI 主申请人").first().click();
    await page.waitForURL(new RegExp(`/m/orders/${orderNo}(\\?[^#]*)?$`));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    console.log("PASS real mobile search and 390px viewport");

    await page.goto(`${base}/m/me`);
    await page.getByRole("link", { name: /登录与安全/ }).click();
    await page.waitForURL(`${base}/m/me/security`);
    await page.getByRole("heading", { name: "修改密码" }).waitFor();
    await page.getByRole("heading", { name: "双重验证" }).waitFor();
    await page.getByRole("heading", { name: "登录设备" }).waitFor();
    assert.equal(await page.locator('a[href^="/orders"], a[href^="/projects"], a[href^="/agents"], a[href^="/settings"]').count(), 0);
    console.log("PASS mobile security and PWA public resources");

    const viewportRoutes = [
      "/m",
      "/m/orders",
      `/m/orders/${orderNo}`,
      `/m/orders/${orderNo}?tab=finance`,
      "/m/search",
      "/m/me",
    ];
    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of viewportRoutes) {
        await page.goto(`${base}${route}`);
        await page.getByRole("navigation", { name: route.includes(orderNo) ? "订单详情模块" : "手机端主导航" }).waitFor();
        if (route.endsWith("?tab=finance")) {
          await page.getByRole("button", { name: "登记付款" }).click();
          const sheet = page.getByRole("dialog", { name: "登记付款" });
          const box = await sheet.boundingBox();
          assert.ok(box.width <= width && Math.abs(box.y + box.height - 844) < 2);
          assert.equal(await sheet.evaluate((element) => element.scrollWidth <= element.clientWidth), true);
          await sheet.getByRole("button", { name: "取消" }).click();
        }
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
          `${route} overflows at ${width}px`,
        );
      }
      const navTargets = await page
        .getByRole("navigation", { name: "手机端主导航" })
        .getByRole("link")
        .evaluateAll((links) => links.map((link) => {
          const rect = link.getBoundingClientRect();
          return { width: rect.width, height: rect.height };
        }));
      assert.equal(
        navTargets.every((target) => target.width >= 44 && target.height >= 44),
        true,
        `navigation touch targets are too small at ${width}px`,
      );
      if (screenshotDir) {
        await page.screenshot({ path: `${screenshotDir}/me-${width}.png`, fullPage: true });
      }
    }
    console.log("PASS 360/390/430px mobile layouts and touch targets");

    const workerScope = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.scope;
    });
    assert.equal(new URL(workerScope).pathname, "/m");
    await page.reload();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const cachedUrls = await page.evaluate(async () => {
      const keys = await caches.keys();
      const requests = await Promise.all(
        keys
          .filter((key) => key.startsWith("migra-mobile-static-"))
          .map(async (key) => (await caches.open(key)).keys()),
      );
      return requests.flat().map((request) => request.url);
    });
    assert.equal(cachedUrls.some((url) => new URL(url).pathname === "/mobile-offline.html"), true);
    assert.equal(cachedUrls.some((url) => new URL(url).pathname.startsWith("/api/")), false);
    assert.equal(cachedUrls.some((url) => new URL(url).pathname === "/m" || new URL(url).pathname.startsWith("/m/")), false);

    await page.context().setOffline(true);
    try {
      await page.goto(`${base}/m/orders`);
      await page.getByRole("heading", { name: "当前没有网络连接" }).waitFor();
      await page.getByText("不会在离线状态保存或补发订单").waitFor();
    } finally {
      await page.context().setOffline(false);
    }
    console.log("PASS scoped service worker, private-data cache boundary and offline fallback");

    await page.goto(`${base}/m/orders/${orderNo}?tab=workflow`);
    await page.getByRole("button", { name: "完成此步" }).click();
    const completeDialog = page.getByRole("dialog", { name: "完成当前步骤" });
    await completeDialog.getByRole("button", { name: "确认完成" }).click();
    await completeDialog.waitFor({ state: "hidden" });
    const currentStepCard = page.locator("article.ios-focus");
    await currentStepCard.getByText("CI 后续流程", { exact: true }).waitFor();
    await currentStepCard.getByText("当前步骤", { exact: true }).waitFor();
    await page.getByRole("button", { name: "记录跟进" }).click();
    assert.equal(await page.getByLabel(/下一步事项|跟进日期/).count(), 0);
    await page.getByRole("textbox", { name: "本次跟进内容" }).fill("CI 手机端跟进");
    assert.equal(await page.locator("#mobile-progress-title").evaluate(element => document.activeElement === element), true);
    assert.equal(await page.getByRole("textbox", { name: "详细说明（可选）" }).count(), 0);
    await page.locator("summary").filter({ hasText: "详细说明（可选）" }).click();
    await page.getByRole("textbox", { name: "详细说明（可选）" }).fill("已通过手机端登记");
    await page.getByRole("button", { name: "保存跟进" }).click();
    await page.getByText("查看记录").waitFor();
    await page.getByText("查看记录").click();
    await page.getByText("CI 手机端跟进").waitFor();
    await page.goto(`${base}/m`);
    await page.getByRole("heading", { name: "最近跟进" }).waitFor();
    await page.getByRole("link", { name: /CI 主申请人.*CI 手机端跟进/ }).click();
    await page.locator("article.ios-focus").getByText("CI 后续流程").waitFor();
    await page.goto(`${base}/m/orders`);
    await page.getByText(/· CI 手机端跟进$/).waitFor();
    await page.goto(`${base}/orders`);
    await page.getByRole("columnheader", { name: "最近跟进" }).waitFor();
    await page.getByRole("cell").getByText("CI 手机端跟进", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS real mobile step completion and follow-up write");

    await page.goto(`${base}/m/orders/${orderNo}?tab=finance`);
    await page.locator("summary").filter({ hasText: "收付款计划" }).click();
    await page.getByRole("button", { name: "登记剩余收款" }).click();
    assert.equal(await page.getByLabel("关联计划（可选）").inputValue(), "plan_ci_fixture");
    assert.equal(await page.getByLabel("收款说明").inputValue(), "CI 应收计划");
    assert.equal(await page.getByLabel("原币金额（USD）").inputValue(), "50.00");
    await page.getByRole("button", { name: "保存收款" }).click();
    await page.getByText("CI 应收计划", { exact: true }).filter({ visible: true }).waitFor();
    await page.getByText("已结清", { exact: true }).filter({ visible: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "登记剩余收款", includeHidden: true }).count(), 0);
    const settled = await detail();
    assert.equal(settled.receivedBaseMinor, beforeEdit.receivedBaseMinor + 5000);
    const added = settled.cashEntries.find((row) => row.description === "CI 应收计划");
    const voidResponse = await page.request.post(base + "/api/orders/" + orderNo, {
      headers: { origin: base },
      data: { action: "voidCashEntry", entryId: added.id, reason: "CI 重算余额", expectedVersion: settled.order.version },
    });
    assert.equal(voidResponse.status(), 200, await voidResponse.text());
    await page.reload();
    await page.locator("summary").filter({ hasText: "收付款计划" }).click();
    await page.getByRole("button", { name: "登记剩余收款" }).click();
    assert.equal(await page.getByLabel("原币金额（USD）").inputValue(), "50.00");
    await page.getByLabel("原币金额（USD）").fill("15");
    await page.getByRole("button", { name: "保存收款" }).click();
    await page.getByText("剩余 USD 35.00").waitFor();
    assert.equal((await detail()).receivedBaseMinor, beforeEdit.receivedBaseMinor + 1500);
    console.log("PASS void recalculates plan balance and partial receipt leaves the correct remainder");
    await page.getByRole("button", { name: "登记付款" }).click();
    await page.getByLabel("付款说明").fill("CI 手机端付款");
    await page.getByLabel("实际币种").selectOption("USD");
    await page.getByLabel("原币金额（USD）").fill("12.34");
    assert.equal(await page.getByLabel("本位币金额（USD）").inputValue(), "12.34");
    assert.equal(await page.getByLabel("汇率（固定）").inputValue(), "1");
    await page.getByLabel("实际币种").selectOption("MYR");
    assert.equal(await page.getByLabel("本位币金额（USD）").inputValue(), "");
    await page.getByLabel("原币金额（MYR）").fill("404");
    assert.equal(await page.getByLabel("本位币金额（USD） · 自动算出").inputValue(), "100.00");
    await page.getByRole("button", { name: "保存付款" }).click();
    await page.getByText("CI 手机端付款", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS real mobile receipt, payment and original-currency settlement");

    await page.getByRole("button", { name: "退款 · CI 应收计划" }).click();
    const refund = page.getByRole("dialog", { name: "退给客户" });
    const refundAmount = refund.getByLabel("退款金额（USD）");
    assert.equal(await refundAmount.inputValue(), "15.00");
    assert.equal(await refund.getByLabel("汇率（固定）").inputValue(), "1");
    assert.equal(await refund.getByLabel("本位币金额（USD）").inputValue(), "15.00");
    await refund.getByLabel("本位币金额（USD）").fill("15.01");
    assert.equal(await refundAmount.inputValue(), "15.01");
    assert.equal(await refund.getByRole("button", { name: "登记退款" }).isDisabled(), true);
    await refund.getByLabel("实际币种").selectOption("MYR");
    const actualRefund = refund.getByLabel("退款金额（MYR）");
    assert.equal(await actualRefund.inputValue(), "");
    await actualRefund.fill("20");
    await refund.getByLabel("本位币金额（USD）").fill("5");
    assert.equal(await refund.getByLabel("汇率（1 USD = ? MYR）").inputValue(), "4");
    await refund.getByText("退后剩余 USD 10.00").waitFor();
    const reversal = refund.getByLabel("本次冲回（USD）");
    assert.equal(await reversal.inputValue(), "5.00");
    await reversal.fill("4.50");
    await refund.getByRole("button", { name: "恢复自动计算" }).click();
    assert.equal(await reversal.inputValue(), "5.00");
    await reversal.fill("4.50");
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/refund-form.png` });
    await refund.getByLabel("退款备注（选填）").fill("退回部分服务费");
    await refund.getByRole("button", { name: "登记退款" }).click();
    await page.getByText("已退 USD 5.00").waitFor();
    const filteredRefunds = page.waitForResponse((response) =>
      new URL(response.url()).searchParams.get("cashDirection") === "REFUND" && response.ok());
    await page.getByRole("button", { name: "退款", exact: true }).click();
    await filteredRefunds;
    await page.waitForFunction(() => document.querySelectorAll(".ios-txn").length === 1);
    await page.getByText("退回部分服务费").waitFor();
    assert.equal(await page.locator(".ios-txn").count(), 1);
    assert.equal((await detail()).receivedBaseMinor, 6000);
    await page.getByText("MYR -20.00", { exact: true }).waitFor();
    await page.getByText(/原流水 .*USD 15.00/).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/refund.png`, fullPage: true });

    await page.setViewportSize({ width: 1440, height: 980 });
    await page.goto(`${base}/orders/${orderNo}?tab=finance`);
    await page.getByRole("button", { name: "收回退款 · CI 手机端付款" }).click();
    const returned = page.getByRole("dialog", { name: "收回退款" });
    assert.equal(await returned.getByLabel("退款金额（MYR）").inputValue(), "404.00");
    await returned.getByLabel("汇率（1 USD = ? MYR）").fill("4");
    assert.equal(await returned.getByLabel("本位币金额（USD）").inputValue(), "101.00");
    assert.equal(await returned.getByRole("button", { name: "登记退款" }).isDisabled(), true);
    await returned.getByRole("combobox").click();
    await page.getByRole("option", { name: /USD/ }).click();
    await returned.getByLabel("退款金额（USD）").fill("100");
    assert.equal(await returned.getByLabel("本位币金额（USD）").inputValue(), "100");
    assert.equal(await returned.getByLabel("汇率（固定）").inputValue(), "1");
    assert.equal(await returned.getByLabel("汇率（固定）").isEditable(), false);
    await returned.getByRole("button", { name: "登记退款" }).click();
    await page.getByText("已全额退款", { exact: true }).waitFor();
    assert.equal((await detail()).paidBaseMinor, 0);
    assert.equal(await page.getByRole("button", { name: "收回退款 · CI 手机端付款" }).count(), 0);
    await page.getByLabel("流水方向").getByRole("button", { name: "退款", exact: true }).click();
    await page.getByText("付款退回", { exact: true }).waitFor();
    await page.getByText("客户退款", { exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelectorAll("table tbody tr").length === 2);
    if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/desktop-refund.png`, fullPage: true });
    const refundRow = page.getByRole("row").filter({ hasText: "退回部分服务费" });
    await refundRow.getByTitle("作废退款").click();
    const confirm = page.getByRole("dialog");
    await confirm.getByLabel("作废原因").fill("核对协议");
    await confirm.getByRole("button", { name: "确认作废" }).click();
    await confirm.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "包含作废记录" }).click();
    await refundRow.getByTitle("恢复").click();
    await confirm.getByLabel("恢复原因").fill("按协商金额恢复");
    await confirm.getByRole("button", { name: "确认恢复" }).click();
    await confirm.getByText(/原记录冲回 USD 4.50.*USD 5.00/).waitFor();
    assert.equal((await detail()).receivedBaseMinor, 6500);
    await confirm.getByRole("button", { name: "按原金额恢复" }).click();
    await confirm.waitFor({ state: "hidden" });
    const restored = await detail();
    assert.equal(restored.receivedBaseMinor, 6000);
    assert.equal(Number(restored.cashEntries.find((entry) => entry.notes === "退回部分服务费").plan_amount_minor), -450);
    console.log("PASS original agreed refund requires explicit confirmation and keeps both amounts");
    await page.setViewportSize({ width: 390, height: 844 });
    console.log("PASS mobile partial receipt refund and desktop full payment return, ledger filters and net totals");

    // EUR 80.02 was rounded from USD 100.02. Reversing the conversion
    // on a notes-only edit would incorrectly book USD 100.03.
    const cashUrl = base + "/api/orders/" + orderNo;
    for (const mobile of [false, true]) {
      const description = mobile ? "CI 手机外币付款" : "CI 桌面外币收款";
      const created = await page.request.post(cashUrl, {
        headers: { origin: base },
        data: {
          action: "saveCashEntry", direction: mobile ? "PAYMENT" : "RECEIPT",
          entryDate: "2026-09-22", description, currency: "EUR",
          baseAmount: "100.02", ratePerUsd: "0.8", calculatedField: "amount",
          planAmount: mobile ? undefined : "98.25",
          orderPlanId: mobile ? "" : "plan_ci_fixture", expectedVersion: (await detail()).order.version,
        },
      });
      assert.equal(created.status(), 201, await created.text());
      const { id } = await created.json();
      const readEntry = async () => (await detail()).cashEntries.find((row) => row.id === id);
      const before = await readEntry();
      assert.equal(Number(before.base_amount_minor), 10002);
      assert.equal(Number(before.amount_minor), 8002);
      await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 980 });
      await page.goto(`${base}${mobile ? "/m" : ""}/orders/${orderNo}?tab=finance`);
      if (mobile) await page.getByRole("button", { name: "修改" + description }).click();
      else await page.getByRole("row").filter({ hasText: description }).getByTitle("修改", { exact: true }).click();
      const editor = page.getByRole("dialog");
      if (!mobile) assert.equal(await editor.getByLabel("本次核销（USD）").inputValue(), "98.25");
      await editor.locator("textarea").fill("仅改备注");
      const saved = page.waitForResponse((response) =>
        response.url() === cashUrl && response.request().method() === "POST");
      await editor.getByRole("button", { name: "保存修改" }).click();
      assert.equal((await saved).status(), 200);
      const after = await readEntry();
      assert.equal(after.notes, "仅改备注");
      for (const key of ["currency", "amount_minor", "base_amount_minor", "rate_scaled", "plan_amount_minor"]) {
        assert.equal(after[key], before[key], key);
      }
    }
    console.log("PASS desktop and mobile notes-only edits preserve booked amounts, rates and allocations");

    const postFinance = async (payload) => {
      const response = await page.request.post(cashUrl, {
        headers: { origin: base }, data: { ...payload, expectedVersion: (await detail()).order.version },
      });
      assert.ok(response.ok(), await response.text());
      return response.json();
    };
    await postFinance({ action: "plan", planType: "PAYABLE", name: "CI 港币计划", currency: "HKD", amount: "450000" });
    const hkd = (await detail()).plans.find((item) => item.name === "CI 港币计划");
    const payment = await postFinance({
      action: "saveCashEntry", direction: "PAYMENT", currency: "USD", amount: "10000",
      ratePerUsd: "1", calculatedField: "baseAmount", orderPlanId: hkd.id,
      entryDate: "2026-09-22", description: "CI 美元付款",
    });
    const readPayment = async () => (await detail()).cashEntries.find((row) => row.id === payment.id);
    assert.equal(Number((await readPayment()).plan_amount_minor), 7840000);
    const paymentEditor = page.getByRole("dialog");
    const allocation = paymentEditor.getByLabel("本次核销（HKD）");
    const savePayment = async () => {
      const response = page.waitForResponse((res) => res.url() === cashUrl && res.request().method() === "POST");
      await paymentEditor.getByRole("button", { name: "保存修改" }).click();
      assert.equal((await response).status(), 200);
      await paymentEditor.waitFor({ state: "hidden" });
    };
    await page.reload();
    await page.getByRole("button", { name: "修改CI 美元付款" }).click();
    await paymentEditor.getByLabel("原币金额（USD）").fill("1000");
    assert.equal(await allocation.inputValue(), "7840.00");
    await savePayment();
    assert.equal(Number((await readPayment()).plan_amount_minor), 784000);
    await page.setViewportSize({ width: 1440, height: 980 });
    await page.goto(`${base}/orders/${orderNo}?tab=finance`);
    await page.getByRole("row").filter({ hasText: "CI 美元付款" }).getByTitle("修改", { exact: true }).click();
    await paymentEditor.getByLabel("本位币金额（USD）").fill("2000");
    assert.equal(await allocation.inputValue(), "15680.00");
    await allocation.fill("16000");
    await savePayment();
    const agreedPayment = await readPayment();
    assert.equal(Number(agreedPayment.plan_amount_minor), 1600000);
    assert.equal(Number(agreedPayment.base_amount_minor), 200000);
    await page.setViewportSize({ width: 390, height: 844 });
    console.log("PASS cash edits recalculate HKD allocations and allow a fresh agreed amount");

    await page.goto(`${base}/m/orders/${orderNo}?tab=people`);
    await page.getByText("CI 辅助材料").waitFor();
    const uploaded = page.waitForResponse((response) => response.url().endsWith("/api/material-files") && response.request().method() === "POST");
    await page.getByRole("button", { name: "CI 主申请人 CI 辅助材料 上传材料" }).click();
    await page.getByLabel("CI 主申请人 CI 辅助材料 选择文件上传").setInputFiles({
      name: "mobile-material.png", mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/ZxkAAAAASUVORK5CYII=", "base64"),
    });
    const uploadResponse = await uploaded;
    assert.equal(uploadResponse.status(), 201);
    const savedFile = await uploadResponse.json();
    await page.getByText(savedFile.storedName).waitFor();
    await page.getByText(savedFile.storedName).locator("..").getByRole("button", { name: "预览" }).click();
    await page.getByRole("dialog", { name: savedFile.storedName }).waitFor();
    assert.equal(await page.getByRole("link", { name: /下载/ }).count(), 0);
    await page.getByRole("dialog", { name: savedFile.storedName }).getByRole("button", { name: "Close" }).click();
    assert.deepEqual(errors, []);
    console.log("PASS real mobile material upload and inline preview");
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
