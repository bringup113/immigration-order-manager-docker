import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";
import { readReminderOrderGroups } from "../lib/dashboard-reminder-groups.ts";

const databaseUrl = process.env.MIGRA_REMINDER_TEST_DATABASE_URL || process.env.MIGRA_DATABASE_URL;

test("dashboard groups active orders, current steps and secondary tasks consistently", { skip: !databaseUrl }, async () => {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  try {
    await db.query(`
      CREATE TEMP TABLE orders (id text,order_no text,project_name_snapshot text,status text,owner_user_id text DEFAULT 'mine',version int DEFAULT 1,created_at timestamptz DEFAULT NOW());
      CREATE TEMP TABLE users (id text,display_name text);
      INSERT INTO users VALUES ('mine','负责人甲'),('other','负责人乙');
      CREATE TEMP TABLE order_applicants (order_id text,name text,applicant_type text,sequence int);
      CREATE TEMP TABLE order_steps (id text,order_id text,name text,due_date date,status text);
      CREATE TEMP TABLE order_progress (id text,order_id text,next_action text,title text,follow_up_date date,follow_up_done int,progress_date date DEFAULT CURRENT_DATE,details text,created_at timestamptz DEFAULT NOW());
      CREATE TEMP TABLE order_tasks (id text,order_id text,title text,due_date date,status text);
      CREATE TEMP TABLE order_plans (id text,order_id text,plan_type text,due_date date,name text,planned_amount_minor bigint,planned_base_minor bigint);
      CREATE TEMP TABLE order_cash_entries (order_plan_id text,order_id text,status text,direction text,plan_amount_minor bigint,base_amount_minor bigint);
      CREATE TEMP TABLE order_materials (id text,order_id text,applicant_id text,name text,expected_date date);
      CREATE TEMP TABLE material_files (material_id text,status text);
      INSERT INTO orders (id,order_no,project_name_snapshot,status) VALUES ('o','TEST','Test','ACTIVE');
      INSERT INTO order_steps VALUES ('s','o','current step',CURRENT_DATE,'IN_PROGRESS'),('next','o','future step',CURRENT_DATE-1,'PENDING');
      INSERT INTO order_progress (id,order_id,next_action,title,follow_up_date,follow_up_done) VALUES ('g','o','follow','follow',CURRENT_DATE,0);
      INSERT INTO order_tasks VALUES ('t','o','task',CURRENT_DATE,'OPEN');
      INSERT INTO order_plans VALUES ('p','o','RECEIVABLE',CURRENT_DATE-1,'unpaid receipt',10000,10000),('pay','o','PAYABLE',CURRENT_DATE-1,'unpaid payment',10000,10000);
      INSERT INTO order_materials VALUES ('m','o',NULL,'missing material',CURRENT_DATE-1);
    `);
    const source = readFileSync(new URL("../lib/dashboard-query.ts", import.meta.url), "utf8");
    const marker = "const reminderSources = `";
    const start = source.indexOf(marker) + marker.length;
    const end = source.indexOf("`;", start);
    assert.ok(start >= marker.length && end > start);
    const sources = source.slice(start, end)
      .replaceAll("${canReadOrders}", "TRUE").replaceAll("${canReadTasks}", "TRUE")
      .replaceAll("${reminderScope.sql}", "o.id='o'").replaceAll("${sevenDays}", "CURRENT_DATE + 7");
    const visible = async () => (await db.query(`SELECT * FROM (${sources}) reminders ORDER BY reminder_type`)).rows;
    assert.deepEqual((await visible()).map(row => row.reminder_type), ["FOLLOW_UP", "STEP", "TASK"]);
    assert.deepEqual((await visible()).map(row => row.target_tab), ["workflow", "workflow", "workflow"]);
    for (const status of ["PAUSED", "CANCELLED", "REFUNDED", "COMPLETED", "DRAFT"]) {
      await db.query("UPDATE orders SET status=$1", [status]);
      assert.deepEqual(await visible(), [], `${status} orders have no reminders`);
      assert.equal(Number((await db.query(`SELECT COUNT(*) AS n FROM (${sources}) reminders`)).rows[0].n), 0);
    }
    await db.query("UPDATE orders SET status='ACTIVE'");
    assert.equal((await visible()).length, 3, "resuming restores unfinished reminders");
    await db.query(`UPDATE order_steps SET due_date=CURRENT_DATE+8 WHERE id='s'`);
    assert.equal((await visible()).some(row => row.reminder_type === "STEP"), false);
    await db.query(`UPDATE order_steps SET due_date=NULL WHERE id='s'`);
    assert.equal((await visible()).some(row => row.reminder_type === "STEP"), false);
    await db.query(`UPDATE order_steps SET due_date=CURRENT_DATE WHERE id='s'`);
    await db.query(`UPDATE order_tasks SET status='COMPLETED'; UPDATE order_progress SET follow_up_done=1`);
    assert.deepEqual((await visible()).map(row => row.reminder_type), ["STEP"]);
    await db.query(`UPDATE order_tasks SET status='OPEN'; UPDATE order_progress SET follow_up_done=0`);
    await db.query("INSERT INTO order_tasks SELECT 'extra-' || n,'o','extra task ' || n,CURRENT_DATE-1,'OPEN' FROM generate_series(1,40) n");
    const counts = (await db.query(`SELECT COUNT(*) FILTER (WHERE due_date<CURRENT_DATE) AS overdue,COUNT(*) FILTER (WHERE due_date=CURRENT_DATE) AS today,COUNT(*) FILTER (WHERE due_date>CURRENT_DATE) AS week FROM (${sources}) reminders`)).rows[0];
    assert.deepEqual([Number(counts.overdue), Number(counts.today), Number(counts.week)], [40, 3, 0]);
    const adapter = { prepare(sql) { return { bind(...values) { return { async all() {
      let index = 0;
      const result = await db.query(sql.replaceAll("?", () => `$${++index}`), values);
      return { results: result.rows, success: true };
    } }; } }; } };
    const grouped = await readReminderOrderGroups(adapter, sources, [], "TRUE", 1, 5);
    assert.equal(grouped.totalOrders, 1);
    assert.equal(grouped.totalItems, 43);
    assert.equal(grouped.groups[0].reminders.length, 43, "order is not truncated by reminder pagination");
    const today = await readReminderOrderGroups(adapter, sources, [], "due_date=CURRENT_DATE", 1, 5);
    const overdue = await readReminderOrderGroups(adapter, sources, [], "due_date<CURRENT_DATE", 1, 5);
    const future = await readReminderOrderGroups(adapter, sources, [], "due_date>CURRENT_DATE", 1, 5);
    assert.deepEqual([today.totalItems, overdue.totalItems, future.totalItems], [3, 40, 0]);
    await db.query(`
      INSERT INTO orders (id,order_no,project_name_snapshot,status,owner_user_id) SELECT 'other-' || n,'ORDER-' || n,'Other project','ACTIVE','other' FROM generate_series(1,6) n;
      INSERT INTO order_tasks SELECT 'task-' || n,'other-' || n,'task',CURRENT_DATE,'OPEN' FROM generate_series(1,6) n;
    `);
    const allSources = sources.replaceAll("o.id='o'", "TRUE");
    const first = await readReminderOrderGroups(adapter, allSources, [], "TRUE", 1, 5);
    const second = await readReminderOrderGroups(adapter, allSources, [], "TRUE", 2, 5);
    assert.deepEqual([first.totalOrders, first.totalItems], [7, 49]);
    assert.equal(first.groups.length, 5);
    assert.equal(first.groups[0].order_no, "TEST", "current workflow precedes secondary-only orders");
    assert.equal(first.pagination.hasMore, true);
    assert.equal(second.pagination.hasMore, false);
    assert.equal(new Set([...first.groups, ...second.groups].map(group => group.order_no)).size, 7);
    assert.deepEqual((await readReminderOrderGroups(adapter, sources, [], "TRUE", 1, 5)).groups.map(group => group.order_no), ["TEST"]);
    await db.query("UPDATE order_tasks SET due_date=CURRENT_DATE+1 WHERE id='task-6'");
    const priority = await readReminderOrderGroups(adapter, allSources, [], "due_date<=CURRENT_DATE", 1, 5, true);
    assert.equal(priority.totalOrders, 6, "priority combines overdue and today, excluding future due dates");
    assert.equal(priority.groups[0].owner_name, "负责人甲");
    assert.equal(priority.groups[0].order_version, 1);
    assert.equal(priority.groups[0].latest_follow_up, "follow");
    await db.query(`INSERT INTO order_progress (id,order_id,title,details,progress_date,created_at)
      SELECT 'auto',id,'订单已创建','已从项目模板 V1 建立订单独立副本。',CURRENT_DATE+2,created_at FROM orders WHERE id='o'`);
    const withCreation = await readReminderOrderGroups(adapter, sources, [], "TRUE", 1, 5, true);
    assert.equal(withCreation.groups[0].latest_follow_up, "follow");
    await db.query(`INSERT INTO order_progress (id,order_id,title,progress_date)
      VALUES ('manual','o','订单已创建',CURRENT_DATE+1)`);
    const withNote = await readReminderOrderGroups(adapter, sources, [], "TRUE", 1, 5, true);
    assert.equal(withNote.groups[0].latest_follow_up, "订单已创建");
    const assigned = allSources.replaceAll("WHERE TRUE AND TRUE", "WHERE TRUE AND o.owner_user_id='mine'");
    const assignedQueue = await readReminderOrderGroups(adapter, assigned, [], "TRUE", 1, 5, true);
    assert.deepEqual(assignedQueue.groups.map(group => group.order_no), ["TEST"]);
    const noOrdersPermission = allSources.replaceAll("WHERE TRUE AND TRUE AND s.due_date", "WHERE FALSE AND TRUE AND s.due_date").replaceAll("WHERE TRUE AND TRUE AND g.follow_up_date", "WHERE FALSE AND TRUE AND g.follow_up_date");
    assert.deepEqual((await readReminderOrderGroups(adapter, noOrdersPermission, [], "TRUE", 1, 5)).groups.flatMap(group => group.reminders).map(row => row.reminder_type), Array(45).fill("TASK"));
    // Financial overview still uses original-currency allocations, independently of reminder policy.
    await db.query("INSERT INTO order_cash_entries VALUES ('p','o','ACTIVE','RECEIPT',10000,9800)");
    const financeStart = source.indexOf("WITH plans AS MATERIALIZED");
    const financeEnd = source.indexOf("FROM remaining", financeStart) + "FROM remaining".length;
    const outstanding = (await db.query(source.slice(financeStart, financeEnd).replaceAll("${orderScope.sql}", "o.id='o'"))).rows[0];
    assert.equal(Number(outstanding.receivable), 0);
    assert.equal(Number(outstanding.payable), 10000);
  } finally { await db.end(); }
});

test("overview separates effective plans from net cash across all order states", { skip: !databaseUrl }, async () => {
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  try {
    await db.query(`
      CREATE TEMP TABLE orders(id text, status text, owner_user_id text);
      CREATE TEMP TABLE order_plans(id text, order_id text, plan_type text, planned_amount_minor bigint, planned_base_minor bigint);
      CREATE TEMP TABLE order_cash_entries(order_id text, order_plan_id text, status text, direction text, plan_amount_minor bigint, base_amount_minor bigint);
      INSERT INTO orders VALUES ('a','ACTIVE','me'), ('p','PAUSED','me'), ('c','COMPLETED','me'),
        ('d','DRAFT','me'), ('x','CANCELLED','me'), ('r','REFUNDED','me'), ('other','ACTIVE','other');
      INSERT INTO order_plans SELECT id,id,'RECEIVABLE',8000,1000 FROM orders;
      INSERT INTO order_plans VALUES ('bill','c','PAYABLE',2000,2000);
      INSERT INTO order_cash_entries VALUES
        ('c','c','ACTIVE','RECEIPT',8000,980), ('c','c','ACTIVE','RECEIPT',-1600,-195),
        ('c','bill','ACTIVE','PAYMENT',2000,2000), ('c','bill','ACTIVE','PAYMENT',-500,-500),
        ('c','bill','VOID','PAYMENT',500,500), ('x',NULL,'ACTIVE','PAYMENT',NULL,400),
        ('r',NULL,'ACTIVE','RECEIPT',NULL,200), ('r',NULL,'ACTIVE','RECEIPT',NULL,-200),
        ('d',NULL,'ACTIVE','RECEIPT',NULL,100), ('other','other','ACTIVE','RECEIPT',8000,1000);
    `);
    const source = readFileSync(new URL("../lib/dashboard-query.ts", import.meta.url), "utf8");
    const query = async (start, owner = "me") => {
      const sql = source.split("`" + start)[1].split("`")[0];
      const result = await db.query((start + sql).replaceAll("${orderScope.sql}", "o.owner_user_id=$1"), [owner]);
      return Object.fromEntries(Object.entries(result.rows[0]).map(([k, v]) => [k, Number(v)]));
    };
    assert.deepEqual(await query("SELECT COUNT(*) AS total,"), { total: 6, active: 2, effective: 3 });
    assert.deepEqual(await query("WITH plans AS MATERIALIZED"), { receivable: 2200, payable: 500, expected_profit: 1000 });
    const cash = "SELECT COALESCE(SUM(e.base_amount_minor)";
    assert.deepEqual(await query(cash), { receipts: 885, payments: 1900 });
    assert.deepEqual(await query(cash, "none"), { receipts: 0, payments: 0 });
  } finally {
    await db.end();
  }
});
