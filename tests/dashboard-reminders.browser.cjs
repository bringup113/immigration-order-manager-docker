/* eslint-disable @typescript-eslint/no-require-imports -- Standalone browser test uses the CI Playwright runtime. */
const assert = require("node:assert/strict");
const { readFileSync, mkdirSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const pg = require("pg");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const base = process.env.MIGRA_BASE_URL?.replace(/\/$/, "");
const databaseUrl = process.env.MIGRA_DATABASE_URL;
const credentials = process.env.MIGRA_TEST_CREDENTIAL_FILE ? readFileSync(process.env.MIGRA_TEST_CREDENTIAL_FILE, "utf8") : "";
const username = process.env.MIGRA_TEST_USERNAME || credentials.match(/^账号：(.+)$/m)?.[1];
const password = process.env.MIGRA_TEST_PASSWORD || credentials.match(/^密码：(.+)$/m)?.[1];
if (!base || !databaseUrl || !username || !password || process.env.MIGRA_ALLOW_TEST_FIXTURES !== "1") {
  throw new Error("Reminder browser tests require an explicitly isolated application, database and fixture credentials.");
}

(async () => {
  const db = new pg.Client({ connectionString: databaseUrl });
  const tag = randomUUID().slice(0, 8);
  const orderIds = [];
  const orderNos = [];
  let browser;
  await db.connect();
  try {
    for (let index = 0; index < 12; index += 1) {
      const id = `reminder_${tag}_${index}`;
      const orderNo = `REM-${tag}-${index}`;
      const status = index < 7 ? "ACTIVE" : ["PAUSED", "CANCELLED", "REFUNDED", "DRAFT", "COMPLETED"][index - 7];
      const offset = index === 5 ? -2 : index === 6 ? 2 : 0;
      orderIds.push(id);
      orderNos.push(orderNo);
      const inserted = await db.query(`INSERT INTO orders
        (id,order_no,agent_id,project_id,project_code_snapshot,project_name_snapshot,country_snapshot,
         project_revision,status,signed_at,owner_user_id,created_at,updated_at,status_reason,closed_on,closure_result,closed_at,closed_by)
        SELECT $1,$2,agent_id,project_id,project_code_snapshot,project_name_snapshot,country_snapshot,
          project_revision,$3,CURRENT_DATE,owner_user_id,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'isolated reminder fixture',
          CASE WHEN $3='COMPLETED' THEN CURRENT_DATE END,CASE WHEN $3='COMPLETED' THEN 'test closure' END,
          CASE WHEN $3='COMPLETED' THEN CURRENT_TIMESTAMP END,CASE WHEN $3='COMPLETED' THEN owner_user_id END
        FROM orders WHERE id='ord_ci_fixture'`, [id, orderNo, status]);
      assert.equal(inserted.rowCount, 1, "deterministic base fixture must exist");
      await db.query(`INSERT INTO order_applicants (id,order_id,applicant_type,name,sequence)
        VALUES ($1,$2,'MAIN',$3,0)`, [`a_${id}`, id, `提醒样本 ${tag}-${index}`]);
      await db.query(`INSERT INTO order_steps (id,order_id,name,sequence,required,status,due_date,created_at,updated_at)
        VALUES ($1,$2,$3,1,0,$4,CURRENT_DATE+$5::int,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
          ($6,$2,'后续流程不提醒',2,0,'PENDING',CURRENT_DATE,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
      [`s_${id}`, id, `当前流程 ${tag}-${index}`, status === "ACTIVE" ? "IN_PROGRESS" : "PENDING", offset, `next_${id}`]);
      await db.query(`INSERT INTO order_tasks (id,order_id,title,due_date,priority,status,owner_user_id,created_at,updated_at)
        SELECT $1,id,$2,CURRENT_DATE+$3::int,'MEDIUM','OPEN',owner_user_id,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM orders WHERE id=$4`,
      [`t_${id}`, `手动待办 ${tag}-${index}`, offset, id]);
      await db.query(`INSERT INTO order_progress (id,order_id,progress_date,title,next_action,follow_up_date,follow_up_done,pinned,created_at)
        VALUES ($1,$2,CURRENT_DATE,'fixture',$3,CURRENT_DATE+$4::int,0,0,CURRENT_TIMESTAMP)`,
      [`g_${id}`, id, `跟进事项 ${tag}-${index}`, offset]);
    }
    await db.query(`INSERT INTO order_materials (id,order_id,name,required,expected_date,sequence)
      VALUES ($1,$2,'缺失材料不提醒',1,CURRENT_DATE-3,1)`, [`m_${tag}`, orderIds[0]]);
    await db.query(`INSERT INTO order_plans
      (id,order_id,plan_type,sequence,name,currency,planned_amount_minor,budget_rate_scaled,planned_base_minor,due_date)
      VALUES ($1,$2,'RECEIVABLE',1,'旧计划日期不提醒','USD',10000,100000000,10000,CURRENT_DATE-3)`, [`p_${tag}`, orderIds[0]]);

    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
    const context = await browser.newContext({ timezoneId: "UTC" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${base}/api/auth/login`);
    await page.locator("#username").fill(username);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "进入系统" }).click();
    await page.waitForURL(`${base}/`);
    const read = async (path) => {
      const response = await context.request.get(`${base}${path}`);
      assert.equal(response.status(), 200, await response.text());
      return response.json();
    };
    const today = await read("/api/data/dashboard?range=today&view=orders&pageSize=5");
    const later = (await db.query("SELECT (CURRENT_DATE+30)::text AS day")).rows[0].day;
    const shifted = await read(`/api/data/dashboard?range=today&view=orders&day=${later}`);
    assert.equal(shifted.reminderCounts.todayKey, later);
    assert.equal(shifted.reminderItemTotal, 0);
    assert.equal(shifted.reminderCounts.overdue, 22);
    assert.equal(today.reminderPagination.hasMore, true);
    assert.equal(today.reminderOrderTotal, 6);
    assert.equal(today.reminderItemTotal, 16);
    assert.equal(today.reminderGroups.flatMap(group => group.reminders).some(item => ["RECEIPT", "PAYMENT", "MATERIAL"].includes(item.reminder_type)), false);
    for (const surface of ["desktop", "mobile"]) {
      await page.setViewportSize({ width: surface === "mobile" ? 390 : 1440, height: 950 });
      await page.goto(`${base}${surface === "mobile" ? "/m" : "/"}`);
      const desktop = surface === "desktop";
      if (desktop) {
        await page.getByRole("heading", { name: "办理队列" }).waitFor();
        await page.getByRole("button", { name: /^今天/ }).click();
      } else {
        await page.getByRole("heading", { name: "今天要处理", exact: true }).waitFor();
      }
      await page.getByText(desktop ? "涉及 6 张订单，共 16 项提醒" : "6 个订单 · 16 项", { exact: true }).waitFor();
      const groupSelector = desktop ? '#reminders tbody tr' : '#reminders article';
      const card = page.locator(groupSelector).filter({ hasText: `提醒样本 ${tag}-0` });
      if (desktop) {
        const preview = page.locator("[data-reminder-preview]");
        const rows = page.locator(groupSelector);
        const first = rows.nth(0);
        const second = rows.nth(1);
        const other = rows.filter({ hasText: `提醒样本 ${tag}-1` });
        const expected = today.reminderGroups[1];
        const dashboardRequests = [];
        const track = (request) => {
          if (new URL(request.url()).pathname === "/api/data/dashboard") dashboardRequests.push(request.url());
        };
        page.on("request", track);
        await second.getByText(expected.reminders.find(item => item.reminder_type === "STEP").title, { exact: true }).click();
        await preview.getByText(expected.order_no, { exact: true }).waitFor({ timeout: 1500 });
        assert.equal(await second.getByRole("button").getAttribute("aria-pressed"), "true");
        assert.equal(new URL(page.url()).searchParams.get("focus"), expected.order_no);
        await first.locator("td").nth(2).click();
        await preview.getByText(today.reminderGroups[0].order_no, { exact: true }).waitFor({ timeout: 1500 });
        await second.locator("td").nth(1).click();
        await preview.getByText(expected.order_no, { exact: true }).waitFor({ timeout: 1500 });
        await other.locator("summary").click();
        assert.equal(await other.locator("details").evaluate(element => element.open), true);
        assert.equal(new URL(page.url()).searchParams.get("focus"), expected.order_no);
        await other.locator("summary").click();
        await first.getByRole("button").press("Enter");
        await preview.getByText(today.reminderGroups[0].order_no, { exact: true }).waitFor({ timeout: 1500 });
        page.off("request", track);
        assert.deepEqual(dashboardRequests, [], "row selection should reuse already loaded reminders");
        const hasOwners = (await db.query("SELECT EXISTS (SELECT 1 FROM users OFFSET 1) AS multiple")).rows[0].multiple;
        assert.equal(today.reminderCounts.multipleOwners, hasOwners);
        assert.equal(await page.getByRole("columnheader", { name: "负责人" }).count(), Number(hasOwners));
        if (hasOwners) {
          await page.getByRole("button", { name: "我负责的" }).click();
          await page.waitForURL(url => url.searchParams.get("mine") === "1" && !url.searchParams.has("focus"));
          await page.getByRole("button", { name: "全部可见" }).click();
          await page.waitForURL(url => !url.searchParams.has("mine"));
        } else {
          assert.equal(await page.getByRole("button", { name: "我负责的" }).count(), 0);
        }
        await second.getByRole("button").click();
        await preview.getByText(expected.order_no, { exact: true }).waitFor({ timeout: 1500 });
        console.log("PASS desktop queue row switches preview and keeps nested actions independent");
      }
      await card.getByText(`当前流程 ${tag}-0`, { exact: true }).waitFor();
      assert.equal(await card.getByText(`跟进事项 ${tag}-0`, { exact: true }).isVisible(), false);
      await card.locator("summary").click();
      await card.getByText(`跟进事项 ${tag}-0`, { exact: true }).waitFor();
      await card.getByText(`手动待办 ${tag}-0`, { exact: true }).waitFor();
      await card.locator("summary").click();
      assert.equal(await page.getByText("缺失材料不提醒", { exact: true }).count(), 0);
      assert.equal(await page.getByText("旧计划日期不提醒", { exact: true }).count(), 0);
      assert.equal(await page.getByText("后续流程不提醒", { exact: true }).count(), 0);
      await page.getByRole("button", { name: "继续查看提醒", exact: true }).click();
      await page.locator(groupSelector).nth(5).waitFor();
      assert.equal(await page.locator(groupSelector).count(), 6);
      await page.getByRole("button", { name: /^逾期/ }).click();
      await page.locator("#reminders").getByText(`当前流程 ${tag}-5`, { exact: true }).waitFor();
      assert.equal(await page.getByText(`当前流程 ${tag}-0`, { exact: true }).count(), 0);
      await page.getByRole("button", { name: /^今天/ }).click();
      await page.getByText(desktop ? "涉及 6 张订单，共 16 项提醒" : "6 个订单 · 16 项", { exact: true }).waitFor();
      assert.equal(await page.locator(groupSelector).count(), 5, "switching dates resets pagination and reloads counts");
      await page.getByRole("button", { name: /^未来 7 天/ }).click();
      await page.locator("#reminders").getByText(`当前流程 ${tag}-6`, { exact: true }).waitFor();
      assert.equal(await page.getByText(`当前流程 ${tag}-5`, { exact: true }).count(), 0);
      if (process.env.MIGRA_REMINDER_SCREENSHOT_DIR) {
        mkdirSync(process.env.MIGRA_REMINDER_SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({ path: `${process.env.MIGRA_REMINDER_SCREENSHOT_DIR}/${surface}.png`, fullPage: true });
      }
      if (desktop) {
        await page.locator(groupSelector).filter({ hasText: `当前流程 ${tag}-6` }).getByRole("link", { name: "打开办理" }).click();
        await page.waitForURL((url) => url.pathname === `/orders/${orderNos[6]}`);
        assert.equal(new URL(page.url()).searchParams.get("returnTo"), "/?range=week");
      } else {
        await page.getByText(`当前流程 ${tag}-6`, { exact: true }).click();
        await page.waitForURL((url) => url.pathname === `/m/orders/${orderNos[6]}` && url.searchParams.get("range") === "week");
      }
    }
    const detail = await read(`/api/orders/${orderNos[0]}`);
    const paused = await context.request.post(`${base}/api/orders/${orderNos[0]}`, { data: { action: "status", status: "PAUSED", reason: "browser test", expectedVersion: detail.order.version } });
    assert.equal(paused.status(), 200, await paused.text());
    const afterPause = await read("/api/data/dashboard?range=today&view=orders&pageSize=10");
    assert.deepEqual([afterPause.reminderOrderTotal, afterPause.reminderItemTotal], [5, 13]);
    const reminderOnly = await read("/api/data/dashboard?range=today&view=orders&pageSize=10&summary=0");
    assert.deepEqual(reminderOnly.reminderCounts, afterPause.reminderCounts, "reminder-only requests still refresh date counts");
    assert.equal(reminderOnly.activeOrders, 0, "reminder-only requests skip the order summary");
    assert.equal(reminderOnly.receivableMinor, 0, "reminder-only requests skip financial totals");
    assert.deepEqual(reminderOnly.trend, [], "reminder-only requests skip the financial trend");
    assert.equal(afterPause.reminderGroups.some(group => group.order_no === orderNos[0]), false);
    const createPlan = await context.request.post(`${base}/api/orders/${orderNos[0]}`, { data: {
      action: "plan", planType: "PAYABLE", name: "无计划日期", currency: "USD", amount: "100", dueDate: "2099-01-01",
      expectedVersion: (await read(`/api/orders/${orderNos[0]}`)).order.version,
    } });
    assert.ok([200, 201].includes(createPlan.status()), await createPlan.text());
    assert.equal((await read(`/api/orders/${orderNos[0]}`)).plans.find(plan => plan.name === "无计划日期").due_date, null);
    assert.deepEqual(errors, []);
    console.log("PASS desktop/mobile grouped reminders, date ranges, folding, pagination, workflow links, paused exclusion and dateless plans");
  } finally {
    if (browser) await browser.close();
    await db.query("DELETE FROM audit_logs WHERE entity_id=ANY($1::text[])", [[...orderIds, ...orderNos]]);
    await db.query("DELETE FROM orders WHERE id=ANY($1::text[])", [orderIds]);
    await db.query("DELETE FROM search_jobs WHERE entity_type='order' AND entity_id=ANY($1::text[])", [orderIds]);
    await db.end();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
