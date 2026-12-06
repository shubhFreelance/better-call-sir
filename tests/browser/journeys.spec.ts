import { test, expect } from "@playwright/test";
import {
  beginGuardian,
  existingLearner,
  reviewGuardian,
  submitGuardian,
} from "./guardian-journey";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { Pool } from "pg";
const guardianFixtureIds: string[] = [];
async function guardianFixture() {
  const config = parseEnv(readFileSync(".env", "utf8")),
    url = new URL(config.DATABASE_URL);
  expect(config.APP_MODE).toBe("development");
  expect(["localhost", "127.0.0.1"]).toContain(url.hostname);
  const pool = new Pool({ connectionString: url.href }),
    id = randomUUID(),
    email = `enquiry-${id}@example.test`;
  try {
    await pool.query(
      'INSERT INTO "Account" (id,name,email,role,verified,phone) VALUES ($1,$2,$3,$4,true,$5)',
      [
        id,
        "Synthetic enquiry guardian",
        email,
        "GUARDIAN",
        "+91000000" + id.replaceAll("-", ""),
      ],
    );
    guardianFixtureIds.push(id);
    await pool.query(
      'INSERT INTO "Child" (id,"guardianId",alias,grade,board,"schoolName","schoolSubjects","learningSpaces") VALUES ($1,$2,$3,8,$4,$5,$6,$7)',
      [
        randomUUID(),
        id,
        "Aarav",
        "CBSE",
        "Synthetic school",
        ["Maths", "Science", "English", "Hindi"],
        // Enquiries need a subject space for the learner.
        JSON.stringify([{ subject: "Maths" }, { subject: "Science" }]),
      ],
    );
  } finally {
    await pool.end();
  }
  return { id, email };
}
async function guardianSession(
  page: import("@playwright/test").Page,
  id: string,
) {
  const response = await page.request.post("/api/v1/dev/session", {
    headers: { Origin: `${WEB_ORIGIN}` },
    data: { accountId: id },
  });
  expect(response.status()).toBe(201);
}

import { ids } from "../../packages/test-fixtures/src";
import { verifiedStaffSession, cleanupStaffFixtures } from "./staff-fixture";
// The web origin the API accepts; defaults to the standard dev port.
const WEB_ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:3000";
test.afterEach(async () => {
  await cleanupStaffFixtures();
  if (!guardianFixtureIds.length) return;
  const config = parseEnv(readFileSync(".env", "utf8")),
    pool = new Pool({ connectionString: config.DATABASE_URL });
  try {
    await pool.query(
      'UPDATE "Account" SET phone=NULL WHERE id=ANY($1::uuid[])',
      [guardianFixtureIds.splice(0)],
    );
  } finally {
    await pool.end();
  }
});
async function login(page: import("@playwright/test").Page, name: string) {
  if (name === "Operator") {
    await verifiedStaffSession(page.request);
    await page.goto("/dashboard");
    await expect(
      page.getByText(/Welcome, Operator/).first(),
    ).toBeVisible();
    return;
  }
  await page.goto("/login");
  await page.getByText("Development accounts", { exact: true }).click();
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await expect(
    page.getByText(new RegExp(`Welcome, ${name.split(" ")[0]}`)).first(),
  ).toBeVisible();
}
test("public discovery, filters and teacher profile work against the real API", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "A little guidance. A world of possibilities.",
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Meet all teachers" }).click();
  await expect(page.getByText("4 teachers to get to know")).toBeVisible();
  await expect(page.getByText("Demo available", { exact: true })).toHaveCount(
    2,
  );
  await page.getByRole("textbox", { name: "Search teachers" }).fill("Arjun");
  await expect(page.getByText("1 teachers to get to know")).toBeVisible();
  await expect(page.getByText("Demo available", { exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("textbox", { name: "Search teachers" }).fill("Ananya");
  await expect(page.getByText("1 teachers to get to know")).toBeVisible();
  await page.getByRole("link", { name: "Ananya Sharma", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Ananya Sharma", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Recurring tuition is paid directly"),
  ).toBeVisible();
  await expect(
    page.getByText("Demo available · optional before hiring", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/teacher-demo-profile-desktop.png",
    fullPage: true,
  });
});
test("parent intake persists and appears on the private dashboard", async ({
  page,
}) => {
  const owner = await guardianFixture();
  await guardianSession(page, owner.id);
  await page.goto("/onboarding/parent");
  await beginGuardian(page);
  await existingLearner(page);
  await reviewGuardian(page);
  const id = await submitGuardian(page);
  const request = await page.request.get(`/api/v1/requests/${id}`);
  expect((await request.json()).discoveryMethod).toBe("ASSISTED");
  await page.goto("/onboarding/parent");
  await beginGuardian(page);
  await existingLearner(page);
  await reviewGuardian(page, "Synthetic additional enquiry");
  const additional = await submitGuardian(page);
  expect(additional).not.toBe(id);
  expect(
    (await (await page.request.get("/api/v1/onboarding/parent")).json())
      .completedResourceId,
  ).toBe(id);
  expect(
    (await (await page.request.get("/api/v1/onboarding/enquiry")).json())
      .completedResourceId,
  ).toBe(additional);

  await page.goto(`/dashboard/requests?request=${id}`);
  await expect(
    page.getByText(/Tuesday and Thursday after 5pm/).first(),
  ).toBeVisible();
  await expect(
    page.getByText(/Your shortlist is awaiting review/).first(),
  ).toBeVisible();
});
test("discovery tabs support keyboard navigation and preserve manual teacher choice", async ({
  page,
}) => {
  const owner = await guardianFixture();
  await page.goto("/teachers");
  const manual = page.getByRole("tab", { name: /^Search Browse/ });
  const assisted = page.getByRole("tab", { name: /^Let us search for you/ });
  await manual.focus();
  await page.keyboard.press("ArrowRight");
  await expect(assisted).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("link", { name: "Share your criteria" }),
  ).toHaveAttribute("href", "/onboarding/parent?discovery=ASSISTED");
  await page.keyboard.press("ArrowLeft");
  await expect(manual).toHaveAttribute("aria-selected", "true");
  await page.getByLabel("Board", { exact: true }).selectOption("CBSE");
  await page.getByLabel("Class", { exact: true }).selectOption("8");
  await page.getByLabel("Maximum monthly tuition").selectOption("3000");
  await expect(page.getByText("3 teachers to get to know")).toBeVisible();
  await page
    .getByLabel("Locality", { exact: true })
    .selectOption("Shankar Nagar");
  await expect(page.getByText("1 teachers to get to know")).toBeVisible();
  await page.getByRole("link", { name: "Ananya Sharma", exact: true }).click();
  await page.getByRole("link", { name: "Enquire about this teacher" }).click();
  await expect(page).toHaveURL(/\/onboarding\/parent\?teacher=/);
  const teacherId = new URL(page.url()).searchParams.get("teacher");
  expect(teacherId).toBeTruthy();
  await page.getByRole("link", { name: "Sign in with email" }).click();
  await page.getByLabel("Your name").fill("Synthetic enquiry guardian");
  await page.getByLabel("Email address").fill(owner.email);
  const pendingOtp = page.waitForResponse((r) =>
    r.url().endsWith("/auth/otp/request"),
  );
  await page
    .getByRole("button", { name: "Send sign-in code", exact: true })
    .click();
  const otp = await (await pendingOtp).json();
  await page.getByLabel("Six-digit code").fill(otp.developmentCode);
  await page
    .getByRole("button", { name: "Verify and continue", exact: true })
    .click();
  await beginGuardian(page);
  await expect(
    page.getByText("Your chosen teacher", { exact: true }),
  ).toBeVisible();
  await existingLearner(page);
  await reviewGuardian(page, "Monday and Wednesday after 5pm");
  const id = await submitGuardian(page);
  const request = await page.request.get(`/api/v1/requests/${id}`);
  expect(await request.json()).toMatchObject({
    discoveryMethod: "MANUAL",
    preferredTeacherId: teacherId,
    budgetPaise: 300000,
  });
});
test("chosen teacher capabilities prefill the guardian request", async ({
  page,
}) => {
  const owner = await guardianFixture();
  await guardianSession(page, owner.id);
  await page.goto("/teachers/arjun-deshmukh");
  await page.getByRole("link", { name: "Enquire about this teacher" }).click();
  await beginGuardian(page);
  await existingLearner(page);
  await expect(
    page.getByRole("combobox", { name: "Subject", exact: true }),
  ).toHaveValue("Science");
  await expect(page.getByLabel("Lesson format")).toHaveValue("ONLINE");
  await expect(page.getByLabel("Monthly tuition budget (₹)")).toHaveValue(
    "2800",
  );
});
test("student principal has own classes and no parent finance navigation", async ({
  page,
}) => {
  await login(page, "Aarav");
  await expect(
    page.getByRole("link", { name: "Parent Pro", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Private notes", exact: true }),
  ).toHaveCount(0);
  await page.goto("/dashboard/lessons");
  await expect(
    page.getByRole("heading", { name: "Every class, accounted for." }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Attendance & records" }).click();
  await expect(
    page.getByRole("heading", { name: "Maths with Ananya Sharma" }).first(),
  ).toBeVisible();
});
test("role switch and logout clear private pages", async ({ page }) => {
  await login(page, "Kavita");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Sign in to continue." }),
  ).toBeVisible();
  await login(page, "Ananya");
  await expect(
    page.getByRole("heading", { name: "Your teaching application" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Private notes", exact: true }),
  ).toHaveCount(0);
});
test("admin console reads real queues and failed provider controls stay explicit", async ({
  page,
}) => {
  await login(page, "Operator");
  await page
    .getByRole("navigation", { name: "Dashboard" })
    .getByRole("link", { name: "Control console", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Make every decision traceable." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Feature controls" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Current live adapters remain unqualified/),
  ).toBeVisible();
  await expect(page.getByText(/Live release: blocked/)).toBeVisible();
});
test("360px layout has no overflow and labelled keyboard-accessible forms", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await page
    .getByRole("link", { name: "Find a teacher", exact: true })
    .first()
    .click();
  await expect(page.getByText("4 teachers to get to know")).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await login(page, "Kavita");
  await page.goto("/onboarding/parent");
  await beginGuardian(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByLabel("Learner alias")).toBeVisible();
  await page.screenshot({
    path: "test-results/parent-onboarding-mobile.png",
    fullPage: true,
  });
});
test("public discovery has no serious or critical axe accessibility findings", async ({
  page,
}) => {
  await page.goto("/teachers");
  await expect(page.getByText("4 teachers to get to know")).toBeVisible();
  const result = await new AxeBuilder({ page }).analyze();
  expect(
    result.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact || ""),
    ),
  ).toEqual([]);
});
test("homepage screenshot and server-rendered catalog contain real API profiles", async ({
  page,
  request,
}) => {
  const response = await request.get("/");
  expect(await response.text()).toContain("Ananya Sharma");
  const catalog = await request.get("/teachers");
  expect(await catalog.text()).toContain("Ananya Sharma");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Ananya Sharma" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/home-desktop.png",
    fullPage: true,
  });
});

test("guardian arranges and reschedules a demo; no-show reaches operator review", async ({
  page,
  playwright,
}) => {
  const { randomUUID } = await import("node:crypto");
  const operator = await playwright.request.newContext({
    baseURL: `${WEB_ORIGIN}`,
  });
  const teacher = await playwright.request.newContext({
    baseURL: `${WEB_ORIGIN}`,
  });
  const post = async (
    client: import("@playwright/test").APIRequestContext,
    path: string,
    body: unknown,
    csrf = "",
  ) => {
    const response = await client.post("/api/v1" + path, {
      data: body,
      headers: {
        Origin: `${WEB_ORIGIN}`,
        "X-CSRF-Token": csrf,
        "Idempotency-Key": randomUUID(),
      },
    });
    const data = await response.json();
    expect(response.status(), JSON.stringify(data)).toBe(201);
    return data;
  };
  try {
    const op = await verifiedStaffSession(operator);
    const t = await post(teacher, "/dev/session", {
      accountId: ids.teacherAccount,
    });
    await login(page, "Kavita");
    const session = await (
      await page.request.get("/api/v1/auth/session")
    ).json();
    const schedule = "Browser demo " + randomUUID();
    const preferenceStart = new Date();
    preferenceStart.setUTCDate(preferenceStart.getUTCDate() + 44);
    preferenceStart.setUTCHours(6, 0, 0, 0);
    const request = await post(
      page.request,
      "/requests",
      {
        childId: ids.child,
        alias: "Aarav",
        grade: 8,
        board: "CBSE",
        subject: "Maths",
        mode: "HOME",
        language: "English",
        locality: "Shankar Nagar",
        budgetPaise: 400000,
        schedule,
        preferences: {
          timezone: "Asia/Kolkata",
          slots: [
            {
              startsAt: preferenceStart.toISOString(),
              endsAt: new Date(
                preferenceStart.getTime() + 3600000,
              ).toISOString(),
            },
          ],
        },
      },
      session.csrfToken,
    );
    const recommendations = await post(
      operator,
      `/admin/requests/${request.id}/recommendations`,
      { expectedVersion: 1 },
      op.csrfToken,
    );
    const candidate = recommendations.items.find(
      (x: { teacherId: string }) => x.teacherId === ids.teacher,
    );
    await post(
      teacher,
      `/candidates/${candidate.id}/responses`,
      { response: "ACCEPTED", expectedVersion: candidate.version },
      t.csrfToken,
    );
    await post(
      operator,
      `/admin/requests/${request.id}/presentations`,
      {
        expectedVersion: recommendations.requestVersion,
        runId: recommendations.runId,
        candidateIds: [candidate.id],
        reason: "Synthetic operator shortlist review",
      },
      op.csrfToken,
    );
    await page.goto("/dashboard/requests");
    const panel = page.locator(".panel").filter({ hasText: schedule });
    await panel
      .getByRole("button", { name: "Select teacher", exact: true })
      .click();
    await panel
      .getByRole("checkbox", {
        name: /I understand this records my teacher choice/,
      })
      .check();
    await panel.getByRole("button", { name: "Confirm teacher choice" }).click();
    await expect(
      panel.getByText(
        "Teacher choice saved. This does not assign a teacher or start tuition.",
      ),
    ).toBeVisible();
    const selected = await (
      await page.request.get(`/api/v1/requests/${request.id}`)
    ).json();
    expect(selected.selectedCandidateId).toBe(candidate.id);
    expect(selected.status).toBe("OPEN");
    await panel
      .getByRole("button", { name: "Choose & arrange optional demo" })
      .click();
    async function freeDemoStart() {
      const from = new Date(Date.now() + 40 * 86400000);
      const through = new Date(from.getTime() + 7 * 86400000);
      const response = await page.request.get(
        `/api/v1/teachers/${ids.teacher}/availability?${new URLSearchParams({ kind: "DEMO", duration: "30", startsAt: from.toISOString(), endsAt: through.toISOString(), limit: "50" })}`,
      );
      expect(response.ok()).toBe(true);
      const available = (await response.json()).items[0];
      expect(available).toBeTruthy();
      return new Date(new Date(available.startsAt).getTime() + 330 * 60000)
        .toISOString()
        .slice(0, 16);
    }
    const ist = await freeDemoStart();
    await panel.getByLabel("Demo start (IST)").fill(ist);
    await panel
      .getByRole("button", { name: "Propose demo", exact: true })
      .click();
    await expect(
      panel.getByRole("link", { name: /Review demo/ }),
    ).toBeVisible();
    await panel.getByRole("link", { name: /Review demo/ }).click();
    const demos = await (await page.request.get("/api/v1/demos")).json();
    let demo = demos.items.find(
      (d: { requestId: string }) => d.requestId === request.id,
    );
    const card = page.locator(`[data-demo-id="${demo.id}"]`);
    await card.getByRole("button", { name: "Accept demo time" }).click();
    await expect(
      card.getByText(/Guardian accepted · Teacher pending/),
    ).toBeVisible();
    demo = (await (await page.request.get("/api/v1/demos")).json()).items.find(
      (d: { id: string }) => d.id === demo.id,
    );
    await post(
      teacher,
      `/demos/${demo.id}/acceptances`,
      { expectedVersion: demo.version },
      t.csrfToken,
    );
    await page.reload();
    await expect(card.getByText("confirmed", { exact: true })).toBeVisible();
    await card
      .getByRole("button", { name: "Reschedule demo", exact: true })
      .click();
    await card.getByLabel("Demo start (IST)").fill(await freeDemoStart());
    await card
      .getByLabel("Reason for rescheduling")
      .fill("Guardian schedule changed");
    await card.getByRole("button", { name: "Propose new demo time" }).click();
    await expect(
      card.getByText(/Guardian pending · Teacher pending/),
    ).toBeVisible();
    await card.getByRole("button", { name: "Accept demo time" }).click();
    await expect(
      card.getByText(/Guardian accepted · Teacher pending/),
    ).toBeVisible();
    demo = (await (await page.request.get("/api/v1/demos")).json()).items.find(
      (d: { id: string }) => d.id === demo.id,
    );
    await post(
      teacher,
      `/demos/${demo.id}/acceptances`,
      { expectedVersion: demo.version },
      t.csrfToken,
    );
    await page.reload();
    await expect(card.getByText("confirmed", { exact: true })).toBeVisible();
    await card.screenshot({ path: "test-results/demo-confirmed.png" });
    // Move only this synthetic test's confirmed slot into the past to exercise the outcome UI.
    const { Pool } = await import("pg");
    const { readFileSync } = await import("node:fs");
    const { parseEnv } = await import("node:util");
    const connectionString = parseEnv(
      readFileSync(".env", "utf8"),
    ).DATABASE_URL;
    expect(["localhost", "127.0.0.1"]).toContain(
      new URL(connectionString).hostname,
    );
    const db = new Pool({ connectionString });
    try {
      const moved = await db.query(
        `WITH free_slot AS (
          SELECT NOW()::timestamp - n * INTERVAL '1 day' AS start
          FROM generate_series(2, 365) AS days(n)
          WHERE NOT EXISTS (
            SELECT 1 FROM "Reservation" r
            WHERE r."teacherId"=$3 AND r.id<>$1 AND r.status IN ('HOLD','CONFIRMED')
              AND r."startsAt" < NOW()::timestamp - n * INTERVAL '1 day' + INTERVAL '1 hour'
              AND r."endsAt" > NOW()::timestamp - n * INTERVAL '1 day'
          ) ORDER BY n LIMIT 1
        ) UPDATE "Reservation" own SET "startsAt"=free_slot.start, "endsAt"=free_slot.start + INTERVAL '1 hour'
          FROM free_slot WHERE own.id=$1 AND own.kind='DEMO' AND own."guardianId"=$2`,
        [demo.reservationId, ids.guardian, ids.teacher],
      );
      expect(moved.rowCount).toBe(1);
    } finally {
      await db.end();
    }
    await page.reload();
    await card.getByLabel("Demo outcome").selectOption("NO_SHOW");
    await card
      .getByLabel("Outcome details")
      .fill("Teacher did not attend this synthetic demo");
    await card.getByRole("button", { name: "Record demo outcome" }).click();
    await expect(card.getByText(/awaiting operator review/)).toBeVisible();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await login(page, "Operator");
    await page.goto("/dashboard/support");
    await page.getByRole("tab", { name: "Demo disputes", exact: true }).click();
    const queued = page.locator(`[data-dispute-id="${demo.id}"]`);
    await expect(queued).toBeVisible();
    await queued.click();
    await expect(
      page.getByRole("heading", { name: "Linked case evidence", exact: true }),
    ).toBeVisible();
    await page
      .getByLabel("Reviewed outcome", { exact: true })
      .selectOption("NOT_COMPLETED");
    await page
      .getByLabel("Evidence and reason for resolution")
      .fill(
        "Reviewed guardian report and synthetic teacher evidence: no demo took place",
      );
    await page
      .getByRole("button", { name: "Review dispute outcome", exact: true })
      .click();
    await page
      .getByRole("checkbox", { name: /I reviewed the participant evidence/ })
      .check();
    await page
      .getByRole("button", { name: "Confirm dispute resolution", exact: true })
      .click();
    await expect(
      page.getByText(/Dispute outcome recorded. Linked support progress/),
    ).toBeVisible();
    await expect(queued).toHaveCount(0);
  } finally {
    await operator.dispose();
    await teacher.dispose();
  }
});
