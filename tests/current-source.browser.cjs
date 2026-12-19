/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS runner supports external Playwright. */
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const base = (process.env.MIGRA_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const credentialText = process.env.MIGRA_TEST_CREDENTIAL_FILE
  ? readFileSync(process.env.MIGRA_TEST_CREDENTIAL_FILE, "utf8") : "";
const username = process.env.MIGRA_TEST_USERNAME || credentialText.match(/^账号：(.+)$/m)?.[1];
const password = process.env.MIGRA_TEST_PASSWORD || credentialText.match(/^密码：(.+)$/m)?.[1];

if (!username || !password) {
  throw new Error("Set MIGRA_TEST_USERNAME and MIGRA_TEST_PASSWORD");
}

async function choose(page, trigger, optionName) {
  await trigger.click();
  await page.getByRole("option", { name: optionName }).click();
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    headless: true,
  });
  try {
    const page = await browser.newPage({ timezoneId: "UTC" });
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto(`${base}/api/auth/login`);
    await page.locator("#username").fill(username);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "进入系统" }).click();
    await page.waitForURL(`${base}/`);

    const currencyRequests = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/data/currencies") currencyRequests.push(request.url());
    });
    const reminder = page.locator("#reminders tbody tr", { hasText: "CI 当前流程" });
    await reminder.getByRole("link", { name: "打开办理" }).click();
    await page.waitForURL((url) => url.pathname === "/orders/CI-FIXTURE-2026091501");
    const summary = page.getByRole("region", { name: "订单摘要" });
    const tabs = page.getByRole("tablist");
    await summary.waitFor();
    const heading = summary.getByRole("heading", { name: "CI 主申请人" });
    await heading.waitFor();
    const orderActions = summary.getByRole("group", { name: "订单操作" });
    const closeOrder = orderActions.getByRole("button", { name: "正式结案" });
    assert.ok(await closeOrder.isVisible());
    const settingsToggle = summary.getByText("订单设置与备注");
    await settingsToggle.click();
    const agent = summary.locator("#order-agent");
    const save = summary.getByRole("button", { name: "保存", exact: true });
    const signed = summary.locator("#order-signed");
    const notes = summary.locator("#order-notes");
    const saveBox = await save.boundingBox();
    const notesBox = await notes.boundingBox();
    assert.ok(saveBox.y + saveBox.height < notesBox.y);
    assert.ok(Math.abs(saveBox.x + saveBox.width - notesBox.x - notesBox.width) < 1);
    const initialDate = await signed.inputValue();
    const initialNotes = await notes.inputValue();
    const posts = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().includes("/api/orders/")) posts.push(request.postDataJSON());
    });
    const positions = () => summary.locator("#order-agent,#order-owner,#order-signed,#order-notes,button:has-text('保存')").evaluateAll(
      (items) => items.map((item) => {
        const { x, y, width, height } = item.getBoundingClientRect();
        return [x, y, width, height];
      }),
    );
    for (const [index, name] of ["公司直营", "CI 固定测试代理"].entries()) {
      await choose(page, agent, name);
      await signed.fill(index ? initialDate : "2020-01-02");
      await notes.fill(index ? initialNotes : "合并保存测试");
      assert.equal(posts.length, index);
      const before = await positions();
      await save.click();
      await summary.getByText("代理 " + name, { exact: true }).waitFor();
      await summary.getByText("已保存", { exact: true }).waitFor();
      assert.equal(posts.length, index + 1);
      assert.equal(posts[index].action, "updateSettings");
      assert.equal(await save.isDisabled(), true);
      assert.deepEqual(await positions(), before);
    }
    await settingsToggle.click();
    console.log("PASS order agent can be changed and restored in settings");
    const account = page.getByRole("button", { name: "个人菜单" });
    const actions = page.getByRole("navigation", { name: "个人操作" });
    await account.hover();
    await actions.getByRole("link", { name: "个人资料与安全" }).hover();
    await actions.getByRole("button", { name: "退出登录" }).waitFor();
    await heading.hover();
    await actions.waitFor({ state: "hidden" });
    await account.focus();
    await account.press("Enter");
    await actions.waitFor();
    await page.keyboard.press("Escape");
    await actions.waitFor({ state: "hidden" });
    const bar = summary.getByRole("progressbar", { name: "办理进度" });
    const view = page.viewportSize();
    for (const width of [1080, 1520]) {
      await page.setViewportSize({ width, height: view.height });
      const closeBox = await closeOrder.boundingBox();
      const followBox = await orderActions.getByRole("button", { name: "记录跟进" }).boundingBox();
      assert.equal(closeBox.y, followBox.y);
      assert.ok(followBox.x + followBox.width <= width);
      const track = await bar.boundingBox();
      const settings = await summary.getByText("订单设置与备注").boundingBox();
      const gap = settings.x - (track.x + track.width);
      assert.ok(track.width > width / 3 && gap > 0 && gap < 140);
    }
    await page.setViewportSize(view);
    console.log("PASS desktop account hover, keyboard and fluid progress track");
    await page.getByRole("button", { name: "完成此步" }).waitFor();
    await page.getByRole("button", { name: /更多步骤操作 · CI 当前流程/ }).click();
    assert.equal(await page.getByRole("menuitem", { name: "上移" }).isDisabled(), true);
    await page.getByRole("menuitem", { name: "修改" }).waitFor();
    await page.keyboard.press("Escape");
    await summary.getByRole("button", { name: "登记收款" }).click();
    const quickCash = page.getByRole("dialog", { name: "登记收款" });
    await quickCash.getByLabel("原币金额（USD）").waitFor();
    await quickCash.getByRole("button", { name: "取消" }).click();
    await page.getByRole("tab", { name: "办理与跟进" }).click();
    await page.getByRole("tabpanel", { name: "办理与跟进" }).waitFor();
    assert.deepEqual(currencyRequests, []);
    const headerBox = await summary.boundingBox();
    const tabBox = await tabs.boundingBox();
    for (const name of ["订单收支", "申请人与材料", "合同与付款", "办理与跟进", "订单收支"]) {
      await page.getByRole("tab", { name }).click();
      await page.getByRole("tabpanel", { name }).waitFor();
      assert.deepEqual(await summary.boundingBox(), headerBox, name);
      assert.deepEqual(await tabs.boundingBox(), tabBox, name);
    }
    console.log("PASS order summary and tab positions stay fixed across all detail tabs");
    const financeTab = page.getByRole("tab", { name: "订单收支" });
    assert.equal(await financeTab.getAttribute("data-state"), "active");
    console.log("PASS current workflow reminder opens its order module");

    const cashDialog = page.getByRole("dialog", { name: "登记收款" });
    await page.getByRole("button", { name: "登记剩余收款" }).click();
    assert.equal(await cashDialog.getByLabel("原币金额（USD）").inputValue(), "50.00");
    assert.equal(await cashDialog.getByPlaceholder("例如：签约首款").inputValue(), "CI 应收计划");
    assert.match(await cashDialog.getByRole("combobox").last().innerText(), /CI 应收计划/);
    const usdRate = cashDialog.getByLabel("汇率（固定）");
    const usdBase = cashDialog.getByLabel("本位币金额（USD）");
    assert.ok(await usdRate.isVisible());
    assert.equal(await usdRate.inputValue(), "1");
    assert.equal(await usdRate.isEditable(), false);
    assert.equal(await usdBase.inputValue(), "50.00");
    await cashDialog.getByLabel("原币金额（USD）").fill("20");
    assert.equal(await usdBase.inputValue(), "20");
    await usdBase.fill("25.01");
    assert.equal(await cashDialog.getByLabel("原币金额（USD）").inputValue(), "25.01");
    await cashDialog.getByRole("button", { name: "取消" }).click();
    await page.getByRole("button", { name: "登记收款", exact: true }).first().click();
    assert.equal(await cashDialog.getByLabel("原币金额（USD）").inputValue(), "");
    console.log("PASS desktop remaining amount prefill, editable partial payment and clean cancel");
    await cashDialog.waitFor();
    await choose(page, cashDialog.getByRole("combobox").nth(1), /MYR/);
    await cashDialog.getByLabel("原币金额（MYR）").fill("404");
    assert.equal(await cashDialog.getByLabel("本位币金额（USD）").inputValue(), "100.00");
    await cashDialog.getByLabel("本位币金额（USD）").fill("80");
    assert.equal(await cashDialog.getByLabel("汇率（1 USD = ? MYR）").inputValue(), "5.05");
    await cashDialog.getByLabel("汇率（1 USD = ? MYR）").fill("4.04");
    assert.equal(await cashDialog.getByLabel("原币金额（MYR）").inputValue(), "323.20");
    assert.equal(await cashDialog.getByText("改为自动计算").count(), 0);
    await cashDialog.getByRole("button", { name: "取消" }).click();
    console.log("PASS desktop cash fields infer the third value without a manual switch");

    await page.getByRole("button", { name: "收起侧边栏" }).click();
    const rail = page.locator("#desktop-sidebar");
    assert.equal((await rail.boundingBox()).width, 72);
    await rail.getByRole("link", { name: "订单管理" }).click();
    await page.waitForURL(`${base}/orders`);
    await page.reload();
    await page.getByRole("button", { name: "展开侧边栏" }).click();
    assert.equal((await rail.boundingBox()).width, 212);
    console.log("PASS collapsed sidebar links and persistence across navigation and reload");
    await page.goto(`${base}/projects/prj_ci_fixture`);
    const template = page.locator("aside", { hasText: "模板摘要" });
    await template.getByText("办理流程").waitFor();
    assert.match(await template.innerText(), /办理流程\s+1 步\s+收款计划\s+1 项\s+所需材料\s+0 项/);
    await page.goto(`${base}/orders`);
    await page.getByRole("heading", { name: "订单管理" }).waitFor();
    const sortResponse = page.waitForResponse(
      (response) =>
        response.url().includes("/api/data/orders?") &&
        response.url().includes("sort=signed_asc") &&
        response.status() === 200,
    );
    await choose(
      page,
      page.getByRole("combobox", { name: "订单排序" }),
      "签约日期：从旧到新",
    );
    await sortResponse;
    assert.match(
      await page.getByRole("combobox", { name: "订单排序" }).innerText(),
      /从旧到新/,
    );
    const customer = page.getByRole("link", { name: "CI 主申请人", exact: true });
    const processLink = page.getByRole("link", { name: /CI 当前流程/ });
    assert.equal(await customer.getAttribute("href"), await processLink.getAttribute("href"));
    await processLink.click();
    await page.waitForURL(url => url.pathname.endsWith("/CI-FIXTURE-2026091501") && url.searchParams.get("returnTo")?.includes("signed_asc"));
    console.log("PASS order list shortcuts retain the selected server sort");

    await page.goto(`${base}/orders/new`);
    await page.getByRole("heading", { name: "新增订单" }).waitFor();
    const projectSection = page.locator("section", {
      has: page.getByRole("heading", { name: "1. 项目、代理与签约信息" }),
    });
    const signedAt = projectSection.locator('input[type="date"]');
    await signedAt.fill("2024-02-28");
    const projectSelectors = projectSection.getByRole("combobox");
    await choose(page, projectSelectors.nth(0), /CI 固定测试项目/);
    await choose(page, projectSelectors.nth(1), "CI 固定测试代理");

    const workflowSection = page.locator("section", {
      has: page.getByRole("heading", { name: "3. 办理流程" }),
    });
    const plansSection = page.locator("section", {
      has: page.getByRole("heading", { name: "4. 订单收付款计划" }),
    });
    const stepNav = page.getByRole("navigation", { name: "建单步骤" });
    const step = (label) => stepNav.getByRole("button", { name: new RegExp(label + "$") }).click();
    const next = page.getByRole("button", { name: "下一步", exact: true });
    const blocked = async (field) => {
      await page.locator(`#${field}[aria-invalid=true]:focus`).waitFor({ timeout: 5000 });
      await page.getByRole("alert").filter({ hasText: "请" }).first().waitFor();
    };
    await page.waitForFunction(() => document.querySelector("input[readonly]")?.value);
    await step("办理流程");
    await blocked("applicant-0");
    await page.locator("#applicant-0").fill("浏览器仅姓名申请人");
    await page.locator("aside").getByText("浏览器仅姓名申请人").waitFor();
    assert.equal(await page.getByText("护照姓", { exact: true }).isVisible(), false);
    await page.getByRole("button", { name: "直接确认" }).click();
    await page.getByText("应收合计").waitFor();
    await page.getByText("USD 100.00", { exact: true }).waitFor();
    await step("申请人");
    await page.getByRole("button", { name: "新增附属申请人" }).click();
    await page.locator("#applicant-1").fill("   ");
    await next.click();
    await blocked("applicant-1");
    await step("确认创建");
    await blocked("applicant-1");
    await page.locator("#applicant-1").fill("附属姓名");
    await next.click();
    const workflowName = workflowSection.locator("input").first();
    await workflowName.waitFor();
    assert.equal(await workflowName.inputValue(), "CI 浏览器流程");
    const workflowDate = workflowSection.locator('input[type="date"]').first();
    assert.equal(await plansSection.locator('input[type="date"]').count(), 0, "financial plans have no planned date input");
    assert.equal(await workflowDate.inputValue(), "2024-03-06");

    await step("项目与签约");
    await signedAt.fill("2024-03-01");
    await page.waitForFunction(() => document.querySelector("input[readonly]")?.value);
    await step("办理流程");
    assert.equal(await workflowDate.inputValue(), "2024-03-08");
    await workflowDate.fill("2099-01-01");
    await step("项目与签约");
    await signedAt.fill("2024-03-02");
    await page.waitForFunction(() => document.querySelector("input[readonly]")?.value);
    await step("办理流程");
    assert.equal(await workflowDate.inputValue(), "2099-01-01");
    console.log("PASS contract date rebases templates and preserves manual dates");

    await page.getByRole("button", { name: "增加步骤" }).click();
    await next.click();
    await blocked("step-1");
    await page.locator("#step-1").fill("第二步");
    await next.click();
    for (const [index, name] of [[1, "订单应收"], [2, "订单应付"]]) {
      await plansSection.getByRole("button", { name }).click();
      await next.click();
      await blocked(`plan-${index}`);
      await page.locator(`#plan-${index}`).fill(name + "测试");
      await page.locator(`#amount-${index}`).fill("0");
      await step("确认创建");
      await blocked(`amount-${index}`);
      await page.locator(`#amount-${index}`).fill("10");
    }
    await next.click();
    await page.getByRole("button", { name: "增加材料" }).click();
    await next.click();
    await blocked("material-0");
    await page.locator("#material-0").fill("测试材料");
    await next.click();
    console.log("PASS incomplete applicant, workflow, plan and material rows block forward navigation");
    const createButton = page.getByRole("button", { name: "创建订单" });
    await createButton.waitFor({ state: "visible" });
    try {
      await page.waitForFunction(
        () => {
          const button = [...document.querySelectorAll("button")].find((item) =>
            item.textContent?.includes("创建订单"),
          );
          return Boolean(button && !button.disabled);
        },
        undefined,
        { timeout: 15_000 },
      );
    } catch (error) {
      const diagnostics = {
        orderNo: await projectSection.locator("input[readonly]").inputValue(),
        planValues: await plansSection.locator("input").evaluateAll((inputs) =>
          inputs.map((input) => ({ type: input.type, value: input.value })),
        ),
        messages: await page.locator("p.text-rose-700").allTextContents(),
      };
      throw new Error(
        `创建订单按钮未启用：${JSON.stringify(diagnostics)}`,
        { cause: error },
      );
    }
    await createButton.click();
    await page.waitForURL(/\/orders\/[^/?]+$/);
    await page.getByRole("heading", { name: "浏览器仅姓名申请人", exact: true }).waitFor();
    const orderPath = new URL(page.url()).pathname;
    const created = await page.request.get(base + "/api" + orderPath + "?section=workflow");
    assert.equal((await created.json()).progress[0].is_creation, true);
    await page.goto(base + "/m" + orderPath);
    await page.getByText("暂无跟进记录", { exact: true }).waitFor();
    await page.getByText("查看记录").click();
    await page.getByText("订单已创建", { exact: true }).waitFor();
    console.log("PASS name-only order retains the creation event only in history");

    const deepLink = `${base}/orders/CI-FIXTURE-2026091501?tab=finance`;
    await page.goto(deepLink);
    await page.getByRole("tab", { name: "订单收支" }).waitFor();
    await page.context().clearCookies();
    await page.evaluate(() => window.dispatchEvent(new Event("migra-user-changed")));
    await page.waitForURL((url) => url.pathname === "/api/auth/login");
    assert.equal(new URL(page.url()).searchParams.get("return_to"), "/orders/CI-FIXTURE-2026091501?tab=finance");
    await page.locator("#username").fill(username);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "进入系统" }).click();
    await page.waitForURL(deepLink);
    assert.equal(
      await page.getByRole("tab", { name: "订单收支" }).getAttribute("data-state"),
      "active",
    );
    console.log("PASS session expiry and login preserve the order module deep link");

    assert.deepEqual(pageErrors, []);
    console.log("PASS current-source browser flow has no page errors");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
