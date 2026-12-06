import { chooseHindi, checkHindi } from "../helpers/hindi";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { validator } from "../helpers/contract";
import { verifiedStaffSession, cleanupStaffFixtures } from "./staff-fixture";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
test.use({ trace: "off" });
test.afterEach(async () => cleanupStaffFixtures());
const actor = "10000000-0000-4000-8000-000000000171",
  person = "10000000-0000-4000-8000-000000000172",
  privacyId = "20000000-0000-4000-8000-000000000171",
  jobId = "30000000-0000-4000-8000-000000000171",
  auditId = "40000000-0000-4000-8000-000000000171",
  child = "50000000-0000-4000-8000-000000000171",
  ledgerId = "60000000-0000-4000-8000-000000000171";
async function mock(page: Page, mode = "normal", role = "ADMIN") {
  const now = new Date().toISOString(),
    reads: string[] = [],
    writes: any[] = [],
    replays = new Map<string, any>();
  let stale = mode === "stale",
    fail = false;
  const flags: any[] = [
    { name: "revision", enabled: true, version: 2 },
    { name: "checkout", enabled: false, version: 1 },
    { name: "proCalls", enabled: false, version: 1 },
    { name: "ai", enabled: false, version: 1 },
  ];
  const p: any = {
    id: privacyId,
    accountId: mode === "self" ? actor : person,
    kind: mode === "deletion" ? "DELETION" : "CORRECTION",
    scope: mode === "deletion" ? "CHILD" : "NOTE",
    resourceId: child,
    reason: "Synthetic owner privacy request",
    correction: mode === "deletion" ? null : "Corrected synthetic note",
    status: "PENDING",
    resolution: null,
    policyVersion: null,
    version: 2,
    createdAt: now,
    updatedAt: now,
  };
  const account = {
      id: person,
      name: "Synthetic guardian",
      role: "GUARDIAN",
      region: "Raipur",
      verified: true,
      disabled: false,
    },
    job = {
      id: jobId,
      type: mode.startsWith("guardian-job:")
        ? mode.slice("guardian-job:".length)
        : "evidence.scan_requested",
      aggregateId: child,
      attempts: 5,
      createdAt: now,
    },
    marker = {
      id: ledgerId,
      privacyRequestId: privacyId,
      accountId: person,
      scope: "CHILD",
      resourceId: child,
      policyVersion: "synthetic-retention-v1",
      retentionReason: "Synthetic reviewed financial and safety retention",
      createdAt: now,
    };
  function check(name: string, value: any) {
    const v = validator(name);
    expect(v(value), JSON.stringify(v.errors)).toBe(true);
    return value;
  }
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    if (path.endsWith("/auth/session"))
      return route.fulfill({
        json: {
          account: {
            id: actor,
            name: "Administrator · synthetic",
            role,
            verified: true,
          },
          csrfToken: "synthetic-csrf",
        },
      });
    if (path.endsWith("/auth/mfa"))
      return route.fulfill({
        json: {
          enabled: true,
          verifiedUntil:
            mode === "mfa" ? null : new Date(Date.now() + 600000).toISOString(),
          recoveryCodesRemaining: 8,
        },
      });
    if (req.method() === "GET") {
      reads.push(path + url.search);
      if (path.endsWith("/dashboard"))
        return route.fulfill({
          json: {
            role,
            window: {
              start: now,
              end: now,
              timezone: "Asia/Kolkata",
              metricVersion: "synthetic",
            },
            metrics: {},
          },
        });
      if (path.endsWith("/admin/console")) {
        if (fail) {
          fail = false;
          return route.fulfill({
            status: 503,
            json: { code: "UNAVAILABLE", message: "Console unavailable" },
          });
        }
        return route.fulfill({
          json: check("AdminConsole", {
            asOf: now,
            mode: "SYNTHETIC_DEVELOPMENT",
            flags,
            accounts: 2,
            pendingPrivacy: 1,
            supply: [
              { region: "Raipur", status: "SUBMITTED", count: 2 },
              { region: "Raipur", status: "APPROVED", count: 4 },
            ],
            supplyLimit: 50,
            commercial: {
              placementExamples: [
                { monthlyPaise: 100000, feePaise: 25000 },
                { monthlyPaise: 600000, feePaise: 150000 },
              ],
              revisionPrices: [
                { minutes: 20, amountPaise: 30000 },
                { minutes: 40, amountPaise: 60000 },
              ],
              currency: "INR",
              editable: false,
            },
            integrations: [
              { name: "Payments", mode: "SANDBOX" },
              { name: "Private meetings", mode: "SANDBOX" },
              { name: "Email OTP", mode: "DEVELOPMENT_ONLY" },
              { name: "Masked calls", mode: "DISABLED" },
            ],
            release: {
              authorized: false,
              status: "BLOCKED",
              providerQualification: "PENDING",
            },
            staffAdministration: "PENDING_INDEPENDENT_APPROVAL_WORKFLOW",
          }),
        });
      }
      if (path.endsWith("/admin/accounts"))
        return route.fulfill({
          json: check("AdminAccountList", {
            items: mode === "empty" ? [] : [account],
            nextCursor: null,
          }),
        });
      if (path.endsWith("/linkage"))
        return route.fulfill({
          json: check("AdminLinkage", {
            account,
            children: [
              {
                id: child,
                guardianId: person,
                studentAccountId: null,
                studentAccessRevokedAt: null,
                alias: "Aarav · synthetic",
                grade: 8,
                board: "CBSE",
              },
            ],
            teacher: null,
            limit: 50,
            editable: false,
          }),
        });
      if (path.endsWith("/admin/privacy-requests"))
        return route.fulfill({
          json: check("AdminPrivacyQueue", {
            items:
              mode === "empty" ||
              (url.searchParams.get("status") &&
                url.searchParams.get("status") !== p.status)
                ? []
                : [p],
            nextCursor: null,
          }),
        });
      if (path.endsWith("/admin/jobs"))
        return route.fulfill({
          json: check("JobQueue", {
            items:
              mode === "empty"
                ? []
                : [
                    job,
                    {
                      ...job,
                      id: "30000000-0000-4000-8000-000000000172",
                      type: "payment.captured",
                    },
                  ],
          }),
        });
      if (path.endsWith("/deletion-ledger"))
        return route.fulfill({
          json: check("DeletionLedger", {
            items: mode === "empty" ? [] : [marker],
            nextCursor: null,
          }),
        });
      if (path.endsWith("/admin/audit")) {
        const second = !!url.searchParams.get("cursor");
        return route.fulfill({
          json: check("AdminAuditList", {
            items:
              mode === "empty"
                ? []
                : [
                    {
                      id: second
                        ? "40000000-0000-4000-8000-000000000172"
                        : auditId,
                      action: "FEATURE_FLAG_CHANGED",
                      aggregateId: "revision",
                      reason: second
                        ? "Synthetic earlier reason"
                        : "Synthetic reviewed reason",
                      createdAt: now,
                    },
                  ],
            nextCursor: mode === "paging" && !second ? auditId : null,
          }),
        });
      }
      return route.fulfill({
        status: 404,
        json: { code: "NOT_FOUND", message: "Missing fixture" },
      });
    }
    const body = req.postDataJSON(),
      key = req.headers()["idempotency-key"];
    writes.push({ path, body, key });
    expect(key).toBeTruthy();
    if (replays.has(key))
      return route.fulfill({ status: 201, json: replays.get(key) });
    let value: any;
    if (path.includes("/flags/")) {
      check("FlagChangeInput", body);
      if (stale) {
        stale = false;
        flags[0].version = 3;
        return route.fulfill({
          status: 409,
          json: { code: "CONFLICT", message: "Flag changed" },
        });
      }
      flags[0].enabled = body.enabled;
      flags[0].version++;
      value = check("ConsoleFlag", { ...flags[0] });
    } else if (path.includes("/privacy-requests/")) {
      check("PrivacyReviewInput", body);
      p.status = body.action === "FULFIL" ? "COMPLETED" : "REJECTED";
      p.resolution = body.reason;
      p.policyVersion = body.policyVersion;
      p.version++;
      value = check("PrivacyRequest", { ...p });
    } else if (path.includes("/jobs/")) {
      check("JobRetryInput", body);
      job.attempts = 0;
      value = check("JobRetryResult", {
        id: job.id,
        status: "PENDING",
        attempts: 0,
      });
    } else {
      check("DeletionReplayInput", body);
      value = check("DeletionReplayResult", {
        status: "REPLAYED",
        deletionRecordId: ledgerId,
      });
    }
    replays.set(key, value);
    if (mode === "unknown" && writes.length === 1) return route.abort();
    if (mode === "refresh" && writes.length === 1) fail = true;
    return route.fulfill({ status: 201, json: value });
  });
  return { reads, writes };
}
async function choose(page: Page, tab: string) {
  await page.goto("/dashboard/admin");
  await page.getByRole("tab", { name: tab, exact: true }).click();
}
async function effects(page: Page) {
  await page
    .getByLabel("Reason for this decision")
    .fill("Synthetic independently reviewed decision");
  await page.getByRole("button", { name: "Review effects and reason" }).click();
  await page
    .getByRole("checkbox", { name: /I reviewed this evidence/ })
    .check();
}
test("administrator role and fresh MFA precede all console queries", async ({
  page,
}) => {
  const s = await mock(page, "normal", "FINANCE");
  await page.goto("/dashboard/admin");
  await expect(
    page.getByText("Administrator access is required for this console."),
  ).toBeVisible();
  expect(s.reads.some((p) => p.includes("/admin/"))).toBe(false);
  await page.unrouteAll();
  const m = await mock(page, "mfa");
  await page.goto("/dashboard/admin");
  await expect(
    page.getByLabel("Authenticator code", { exact: true }),
  ).toBeVisible();
  expect(m.reads.some((p) => p.includes("/admin/"))).toBe(false);
});
test("runtime status shows actual code prices, regional profile counts and blocked activation", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/dashboard/admin");
  await expect(page.getByText("20 minutes · ₹300.00")).toBeVisible();
  await expect(page.getByText(/Live release: blocked/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Review enable checkout" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Review enable ai" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("link", { name: "Teacher screening & private evidence" }),
  ).toHaveAttribute("href", "/dashboard/review");
});
test("people role and exact ID filters inspect minimal supervised linkage", async ({
  page,
}) => {
  const s = await mock(page);
  await choose(page, "People & linkage");
  await page.getByLabel("Exact account ID (optional)").fill("bad");
  await page.getByRole("button", { name: "Apply account ID" }).click();
  await expect(
    page.locator(".admin-workspace").getByRole("alert"),
  ).toContainText("complete account UUID");
  await page.getByLabel("Exact account ID (optional)").fill(person);
  await page.getByRole("button", { name: "Apply account ID" }).click();
  await page.getByLabel("Account role").selectOption("GUARDIAN");
  await page.getByRole("button", { name: "Inspect linkage 10000000" }).click();
  await expect(
    page.getByText("Aarav · synthetic · Class 8, CBSE"),
  ).toBeVisible();
  expect(s.reads.some((p) => p.includes("role=GUARDIAN"))).toBe(true);
  await expect(
    page.getByRole("button", { name: /impersonate|grant role/i }),
  ).toHaveCount(0);
});
test("flag changes require effects review and an exact current version", async ({
  page,
}) => {
  const s = await mock(page);
  await page.goto("/dashboard/admin");
  await page.getByRole("button", { name: "Review pause revision" }).click();
  await effects(page);
  expect(s.writes).toHaveLength(0);
  await expect(
    page.getByRole("tab", { name: "People & linkage" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Confirm reviewed decision" }).click();
  await expect(
    page.getByText("Reviewed decision recorded.", { exact: true }),
  ).toBeVisible();
  expect(s.writes[0].body).toEqual({
    enabled: false,
    expectedVersion: 2,
    reason: "Synthetic independently reviewed decision",
    confirmed: true,
  });
  await page.getByRole("button", { name: "Close recorded decision" }).click();
  await expect(
    page.getByRole("button", { name: "Review enable revision" }),
  ).toBeEnabled();
});
test("uncertain administrator decisions reuse their payload and key", async ({
  page,
}) => {
  const s = await mock(page, "unknown");
  await page.goto("/dashboard/admin");
  await page.getByRole("button", { name: "Review pause revision" }).click();
  await effects(page);
  await page.getByRole("button", { name: "Confirm reviewed decision" }).click();
  await page
    .getByRole("button", { name: "Retry identical administrator decision" })
    .click();
  await expect(
    page.getByText("Reviewed decision recorded.", { exact: true }),
  ).toBeVisible();
  expect(s.writes[1]).toEqual(s.writes[0]);
});
test("stale administrator decisions preserve reasons for renewed review", async ({
  page,
}) => {
  const s = await mock(page, "stale");
  await page.goto("/dashboard/admin");
  await page.getByRole("button", { name: "Review pause revision" }).click();
  await effects(page);
  await page.getByRole("button", { name: "Confirm reviewed decision" }).click();
  await page
    .getByRole("button", { name: "Refresh administrator review" })
    .click();
  await expect(page.getByLabel("Reason for this decision")).toHaveValue(
    "Synthetic independently reviewed decision",
  );
  await effects(page);
  await page.getByRole("button", { name: "Confirm reviewed decision" }).click();
  expect(s.writes[1].body.expectedVersion).toBe(3);
  expect(s.writes[1].key).not.toBe(s.writes[0].key);
});
test("saved flag refresh failures block another decision until recovery", async ({
  page,
}) => {
  const s = await mock(page, "refresh");
  await page.goto("/dashboard/admin");
  await page.getByRole("button", { name: "Review pause revision" }).click();
  await effects(page);
  await page.getByRole("button", { name: "Confirm reviewed decision" }).click();
  await expect(page.getByText(/Your decision was saved/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Close recorded decision" }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Refresh administrator review" })
    .click();
  await page.getByRole("button", { name: "Close recorded decision" }).click();
  expect(s.writes).toHaveLength(1);
});
test("privacy correction review includes evidence, reviewed policy and completed status", async ({
  page,
}) => {
  const s = await mock(page);
  await choose(page, "Privacy review");
  await page
    .getByRole("button", { name: "Review privacy request 20000000" })
    .click();
  await expect(
    page.getByText("Proposed correction: Corrected synthetic note"),
  ).toBeVisible();
  await page.getByLabel("Privacy decision").selectOption("FULFIL");
  await page
    .getByLabel("Reviewed policy version")
    .fill("synthetic-reviewed-v1");
  await effects(page);
  await page.getByRole("button", { name: "Confirm reviewed decision" }).click();
  await page.getByRole("button", { name: "Close recorded decision" }).click();
  await page.getByLabel("Privacy request status").selectOption("COMPLETED");
  await expect(
    page.getByText(
      /Recorded outcome: Synthetic independently reviewed decision/,
    ),
  ).toBeVisible();
  expect(s.writes[0].body.policyVersion).toBe("synthetic-reviewed-v1");
});
test("privacy deletion requires its retention exception before effects review", async ({
  page,
}) => {
  const s = await mock(page, "deletion");
  await choose(page, "Privacy review");
  await page
    .getByRole("button", { name: "Review privacy request 20000000" })
    .click();
  await page.getByLabel("Privacy decision").selectOption("FULFIL");
  await page
    .getByLabel("Reviewed policy version")
    .fill("synthetic-retention-v1");
  await page
    .getByLabel("Reason for this decision")
    .fill("Synthetic deletion assessment");
  await page.getByRole("button", { name: "Review effects and reason" }).click();
  await expect(
    page.locator(".admin-workspace").getByRole("alert"),
  ).toContainText("retention exception");
  await page
    .getByLabel("Approved retention exception")
    .fill("Synthetic financial and safety evidence retention");
  await effects(page);
  await page.getByRole("button", { name: "Confirm reviewed decision" }).click();
  expect(s.writes[0].body.retentionReason).toBe(
    "Synthetic financial and safety evidence retention",
  );
});
test("self privacy review is unavailable and rejection never promises consent restoration", async ({
  page,
}) => {
  await mock(page, "self");
  await choose(page, "Privacy review");
  await expect(
    page.getByRole("button", { name: "Review privacy request 20000000" }),
  ).toBeDisabled();
  await expect(
    page.getByText("Another administrator must review your request."),
  ).toBeVisible();
});
test("private media retry excludes money jobs and records a queued outcome", async ({
  page,
}) => {
  const s = await mock(page);
  await choose(page, "Recovery & backups");
  await expect(
    page.getByRole("button", { name: "Review retry 30000000" }).last(),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Review retry 30000000" })
    .first()
    .click();
  await effects(page);
  await page.getByRole("button", { name: "Confirm reviewed decision" }).click();
  await expect(
    page.getByText("Retry queued; worker processing is not confirmed."),
  ).toBeVisible();
  expect(s.writes[0].body.expectedAttempts).toBe(5);
});
for (const type of [
  "guardian-evidence.scan_requested",
  "privacy.guardian_evidence_delete_requested",
]) {
  test(`guardian private media recovery reviews and queues ${type}`, async ({
    page,
  }) => {
    const s = await mock(page, `guardian-job:${type}`);
    await choose(page, "Recovery & backups");
    await expect(
      page.getByRole("button", { name: "Review retry 30000000" }).last(),
    ).toBeDisabled();
    await page
      .getByRole("button", { name: "Review retry 30000000" })
      .first()
      .click();
    await effects(page);
    await page
      .getByRole("button", { name: "Confirm reviewed decision" })
      .click();
    await expect(
      page.getByText("Retry queued; worker processing is not confirmed."),
    ).toBeVisible();
    expect(s.writes).toHaveLength(1);
    expect(s.writes[0].body.expectedAttempts).toBe(5);
  });
}
test("deletion replay requires a verified restore reference and records only application handling", async ({
  page,
}) => {
  const s = await mock(page);
  await choose(page, "Recovery & backups");
  await page.getByRole("button", { name: "Review replay 60000000" }).click();
  await page
    .getByLabel("Verified restore reference")
    .fill("synthetic-restore-drill-1");
  await effects(page);
  await page.getByRole("button", { name: "Confirm reviewed decision" }).click();
  await expect(
    page.getByText(/Application deletion replay recorded/),
  ).toBeVisible();
  expect(s.writes[0].body.restoreReference).toBe("synthetic-restore-drill-1");
});
test("audit action filters and earlier pages preserve immutable evidence", async ({
  page,
}) => {
  const s = await mock(page, "paging");
  await choose(page, "Audit history");
  await page
    .getByLabel("Exact audit action (optional)")
    .fill("FEATURE_FLAG_CHANGED");
  await page.getByRole("button", { name: "Apply audit action" }).click();
  await page
    .getByRole("button", { name: "Load earlier audit records" })
    .click();
  await expect(page.getByText("Synthetic earlier reason")).toBeVisible();
  expect(s.reads.some((p) => p.includes("action=FEATURE_FLAG_CHANGED"))).toBe(
    true,
  );
});
test("empty private queues give useful empty states", async ({ page }) => {
  await mock(page, "empty");
  await choose(page, "Privacy review");
  await expect(
    page.getByText("No privacy requests in this status."),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Recovery & backups" }).click();
  await expect(
    page.getByText("No recovery jobs in this filter."),
  ).toBeVisible();
  await expect(page.getByText("No deletion markers recorded.")).toBeVisible();
});
test("console and privacy review fit mobile with accessible controls and screenshots", async ({
  page,
}) => {
  await mock(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/dashboard/admin");
  const strip=page.getByRole("tablist");await expect(strip).toHaveCSS("background-color","rgb(238, 245, 243)");
  await expect(strip.getByRole("tab",{selected:true})).toHaveCSS("background-color","rgb(240, 215, 255)");
  expect(await strip.evaluate(el=>Math.abs(el.getBoundingClientRect().width-el.parentElement!.getBoundingClientRect().width))).toBeLessThanOrEqual(1);
  await expect(
    page.getByRole("heading", { name: "Feature controls", exact: true }),
  ).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).include(".admin-workspace").analyze())
      .violations,
  ).toEqual([]);
  const tabs = await page.getByRole("tablist").boundingBox(),
    last = await page.getByRole("tab", { name: "Audit history" }).boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(tabs!.y + tabs!.height);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator(".admin-workspace").screenshot({
    path: "test-results/admin-console-mobile.png",
    style: "nextjs-portal{display:none!important}",
  });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.locator(".admin-workspace").screenshot({
    path: "test-results/admin-console-desktop.png",
    style: "nextjs-portal{display:none!important}",
  });
  await page.getByRole("tab", { name: "Privacy review" }).click();
  await page
    .getByRole("button", { name: "Review privacy request 20000000" })
    .click();
  await page.getByLabel("Privacy decision").selectOption("FULFIL");
  await page
    .getByLabel("Reviewed policy version")
    .fill("synthetic-reviewed-v1");
  await effects(page);
  await page.locator(".care-editor").screenshot({
    path: "test-results/admin-privacy-review-desktop.png",
    style: "nextjs-portal{display:none!important}",
  });
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    (await new AxeBuilder({ page }).include(".admin-workspace").analyze())
      .violations,
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator(".care-editor").screenshot({
    path: "test-results/admin-privacy-review-mobile.png",
    style: "nextjs-portal{display:none!important}",
  });
});
test("real MFA administrator fulfils an isolated correction and reads its persisted audit", async ({
  page,
}) => {
  const env = parseEnv(readFileSync(".env", "utf8")),
    url = new URL(env.DATABASE_URL);
  expect(env.APP_MODE).toBe("development");
  expect(["localhost", "127.0.0.1"]).toContain(url.hostname);
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url.href }),
  });
  try {
    const session = await verifiedStaffSession(page.request),
      owner = await db.account.create({
        data: {
          name: "Synthetic privacy owner " + randomUUID().slice(0, 8),
          verified: true,
        },
      }),
      request = await db.privacyRequest.create({
        data: {
          accountId: owner.id,
          kind: "CORRECTION",
          scope: "ACCOUNT",
          resourceId: owner.id,
          reason: "Synthetic admin browser correction",
          correction: "Corrected synthetic owner",
        },
      });
    await choose(page, "Privacy review");
    await page
      .getByRole("button", {
        name: "Review privacy request " + request.id.slice(0, 8),
      })
      .click();
    await page.getByLabel("Privacy decision").selectOption("FULFIL");
    await page
      .getByLabel("Reviewed policy version")
      .fill("synthetic-reviewed-v1");
    await effects(page);
    await page
      .getByRole("button", { name: "Confirm reviewed decision" })
      .click();
    await expect(
      page.getByText("Reviewed decision recorded.", { exact: true }),
    ).toBeVisible();
    expect(
      (await db.account.findUniqueOrThrow({ where: { id: owner.id } })).name,
    ).toBe("Corrected synthetic owner");
    expect(
      (await db.privacyRequest.findUniqueOrThrow({ where: { id: request.id } }))
        .status,
    ).toBe("COMPLETED");
    expect(
      await db.audit.count({
        where: {
          actorId: session.account.id,
          action: "PRIVACY_REQUEST_REVIEWED",
          aggregateId: request.id,
        },
      }),
    ).toBe(1);
    await page.getByRole("button", { name: "Close recorded decision" }).click();
    await page.getByRole("tab", { name: "Audit history" }).click();
    await page
      .getByLabel("Exact audit action (optional)")
      .fill("PRIVACY_REQUEST_REVIEWED");
    await page.getByRole("button", { name: "Apply audit action" }).click();
    await expect(page.locator(".admin-audit")).toContainText(request.id);
  } finally {
    await db.$disconnect();
  }
});

test("tab hints explain each workspace and system health shows overall and per-service status", async ({ page }) => {
  await mock(page);
  const ok = { status: "OK" };
  await page.route("**/api/v1/admin/system-health", (route) => route.fulfill({ json: {
    checkedAt: new Date().toISOString(), overall: "DOWN",
    api: { ...ok, uptimeSeconds: 7500, nodeVersion: "v24.0.0", memory: { rssMb: 180, heapUsedMb: 90 }, eventLoopDelayMs: { p50: 10, p99: 30 },
      requests: { windowMinutes: 15, total: 120, perMinute: 8, serverErrors: 0, clientErrors: 2, errorRatePercent: 0, p50Ms: 12, p95Ms: 80, p99Ms: 150 } },
    database: { ...ok, latencyMs: 2 },
    queue: { status: "DOWN", backlog: 3, failed: 0, oldestPendingSeconds: 1320, lastProcessedAt: null },
    email: { ...ok, pending: 0, failedLastDay: 0, oldestPendingSeconds: null },
  } }));
  await page.goto("/dashboard/admin");
  const tab = page.getByRole("tab", { name: "System health", exact: true });
  await tab.hover();
  await expect(page.getByRole("tooltip")).toContainText("queue backlog");
  await tab.click();
  await expect(page.getByRole("status").filter({ hasText: "A service is down or stalled." })).toBeVisible();
  const jobs = page.getByRole("region", { name: "Background jobs", exact: true });
  await expect(jobs).toContainText("Down");
  await expect(jobs).toContainText("22m");
  await expect(page.getByRole("region", { name: "API", exact: true })).toContainText("12 ms / 80 ms / 150 ms");
  await expect(page.getByRole("region", { name: "API", exact: true })).toContainText("2h 5m");
});
test("privacy rejection records a reason without promising restored consent", async ({
  page,
}) => {
  const s = await mock(page);
  await choose(page, "Privacy review");
  await page
    .getByRole("button", { name: "Review privacy request 20000000" })
    .click();
  await page.getByLabel("Privacy decision").selectOption("REJECT");
  await page
    .getByLabel("Reviewed policy version")
    .fill("synthetic-reviewed-v1");
  await effects(page);
  await page.getByRole("button", { name: "Confirm reviewed decision" }).click();
  await page.getByRole("button", { name: "Close recorded decision" }).click();
  await page.getByLabel("Privacy request status").selectOption("REJECTED");
  await expect(
    page.getByText(
      /Recorded outcome: Synthetic independently reviewed decision/,
    ),
  ).toBeVisible();
  expect(s.writes[0].body.action).toBe("REJECT");
  await expect(
    page.getByRole("button", { name: /restore consent|restore approval/i }),
  ).toHaveCount(0);
});

test("Hindi complete interface — प्रशासक नियंत्रण और ऑडिट", async ({
  page,
}) => {
  await chooseHindi(page);
  await mock(page);
  await page.goto("/dashboard/admin");
  await checkHindi(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await checkHindi(page);
});
test("super admins see who opened each guardian scan and teacher document, in which browser, and who decided it; staff see their own by tab", async ({ page }) => {
  await mock(page);
  await page.goto("/dashboard/admin");
  await expect(page.getByRole("tab", { name: "System health", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Evidence access", exact: true })).toHaveCount(0);
  const asha = "8a000000-0000-4000-8000-000000000001", ua = "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36 Edg/130.0";
  const base = { openedAt: "2026-12-05T01:15:00.000Z", closedAt: "2026-12-05T01:16:00.000Z", secondsOpen: 48, imageLoaded: true, browser: "Edge on Windows", userAgent: ua,
    viewer: { id: asha, name: "Asha Verma", email: null, role: "REVIEWER" }, decidedBy: { id: asha, name: "Asha Verma" }, decidedAt: "2026-12-05T01:20:00.000Z", currentEvidence: true };
  const guardianView = { ...base, id: "7a000000-0000-4000-8000-000000000001", subject: "GUARDIAN", subjectId: "7a000000-0000-4000-8000-000000000003", evidenceId: "7a000000-0000-4000-8000-000000000002", documentKind: null, mediaType: null, subjectName: "Kritrim", guardianName: "Kamla Mom", status: "APPROVED" };
  const teacherView = { ...base, id: "7a000000-0000-4000-8000-000000000011", subject: "TEACHER", subjectId: "7a000000-0000-4000-8000-000000000013", evidenceId: "7a000000-0000-4000-8000-000000000012", documentKind: "QUALIFICATIONS", mediaType: "image/png", subjectName: "Neha Teacher", guardianName: null, status: "APPROVED", decidedAt: "2026-12-05T01:10:00.000Z" };
  const page1 = (view: unknown) => ({ items: [view], nextCursor: null, summary: { views: 1, reviewed: 1, completed: 1 }, viewers: [{ id: asha, name: "Asha Verma", role: "REVIEWER", views: 1, lastViewedAt: base.openedAt }] });
  const decision = (subject: string, name: string) => ({ items: [{ id: "7a000000-0000-4000-8000-000000000009", subject, subjectId: guardianView.subjectId, decision: "APPROVED", decidedAt: base.decidedAt, reason: "Checks complete", staff: { id: asha, name: "Asha Verma", email: null, role: "REVIEWER" }, subjectName: name, guardianName: subject === "GUARDIAN" ? "Kamla Mom" : null, browser: "Edge on Windows" }], nextCursor: null });
  for (const [name, value] of [["EvidenceAccessLog", page1(guardianView)], ["EvidenceAccessLog", page1(teacherView)], ["GuardianVerificationDecisions", decision("TEACHER", "Neha Teacher")]] as const) { const v = validator(name); expect(v(value), JSON.stringify(v.errors)).toBe(true); }
  const filtered: string[] = [];
  const teacherAsked = (url: string) => new URL(url).searchParams.get("subject") === "TEACHER";
  await page.route("**/api/v1/auth/session", (route) => route.fulfill({ json: { account: { id: actor, name: "Administrator · synthetic", role: "ADMIN", verified: true, superAdmin: true }, csrfToken: "synthetic-csrf" } }));
  await page.route("**/api/v1/admin/evidence-views**", (route) => { const u = route.request().url(); filtered.push(new URL(u).searchParams.get("viewerId") ?? ""); return route.fulfill({ json: page1(teacherAsked(u) ? teacherView : guardianView) }); });
  await page.route("**/api/v1/admin/guardian-verification-decisions**", (route) => route.fulfill({ json: teacherAsked(route.request().url()) ? decision("TEACHER", "Neha Teacher") : decision("GUARDIAN", "Kritrim") }));
  await page.route("**/api/v1/staff/evidence-views**", (route) => { const { viewers, ...mine } = page1(teacherAsked(route.request().url()) ? teacherView : guardianView); return route.fulfill({ json: mine }); });
  await page.goto("/dashboard/admin");
  await page.getByRole("tab", { name: "Evidence access", exact: true }).click();
  const pane = page.getByRole("region", { name: "Evidence access", exact: true });
  await expect(pane.getByRole("tab", { name: "Guardians", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(pane.locator(".evidence-view-facts").first()).toContainText("48 s");
  await expect(pane.locator(".evidence-view-chip").first()).toContainText("Approved by Asha Verma");
  await expect(pane.getByRole("button", { name: "See uploaded document" })).toBeVisible();
  await pane.getByLabel("Staff member").selectOption(asha);
  await expect.poll(() => filtered.at(-1)).toBe(asha);
  await pane.getByRole("tab", { name: "Teachers", exact: true }).click();
  await expect(pane).toContainText("Neha Teacher");
  await expect(pane).toContainText("Document: Qualifications");
  await expect(pane.getByRole("button", { name: "View private evidence: Qualifications" })).toBeVisible();
  await expect(pane.locator(".evidence-view-chip").filter({ hasText: "Opened after the decision" })).toBeVisible();
  await expect(pane.getByRole("heading", { name: "Teacher screening decisions" })).toBeVisible();
  expect((await new AxeBuilder({ page }).include(".evidence-views").analyze()).violations.filter((v) => ["serious", "critical"].includes(v.impact || ""))).toEqual([]);
  await pane.screenshot({ path: "test-results/evidence-access-admin.png" });
  await page.goto("/dashboard/evidence-views");
  const mine = page.locator(".evidence-views"), subnav = page.locator(".dashboard-subnav").first();
  await expect(mine.getByRole("heading", { name: "Scans reviewed by staff" })).toBeVisible();
  await expect(page.locator(".dashboard-nav-item").filter({ hasText: "Scans reviewed by staff" }).first()).toBeVisible();
  await expect(mine.locator(".evidence-view-facts").first()).toContainText("Asha Verma");
  await expect(mine.getByRole("heading", { name: "Relationship decisions" })).toBeVisible();
  await expect(subnav.getByRole("link", { name: "Guardians", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(mine.locator(".evidence-view-summary")).toContainText("Requests reviewed");
  await expect(mine).toContainText("Kritrim");
  await subnav.getByRole("link", { name: "Teachers", exact: true }).click();
  await expect(page).toHaveURL(/subject=teachers/);
  await expect(mine.getByRole("tab", { name: "Teachers", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(mine.locator(".evidence-view-summary")).toContainText("Teachers reviewed");
  await expect(mine).toContainText("Neha Teacher");
  await expect(subnav.getByRole("link", { name: "Teachers", exact: true })).toHaveAttribute("aria-current", "page");
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.screenshot({ path: "test-results/evidence-access-teachers-page.png", style: "nextjs-portal{display:none!important}" });
  await mine.getByRole("tab", { name: "Guardians", exact: true }).click();
  await expect(page).toHaveURL(/subject=guardians/);
  await mine.screenshot({ path: "test-results/evidence-access-mine.png" });
});
test("reviewer overview shows waiting queues, own activity and a 14-day chart with a table view", async ({ page }) => {
  await mock(page, "normal", "REVIEWER");
  const daily = Array.from({ length: 14 }, (_, i) => ({ date: `2026-11-${String(23 + i).padStart(2, "0")}`.replace("2026-11-31", "2026-12-01").replace("2026-11-32", "2026-12-02").replace("2026-11-33", "2026-12-03").replace("2026-11-34", "2026-12-04").replace("2026-11-35", "2026-12-05").replace("2026-11-36", "2026-12-06"), decisions: [0, 1, 2, 0, 3, 1, 0, 0, 2, 4, 1, 0, 2, 3][i], documentsOpened: [1, 2, 3, 0, 4, 2, 1, 0, 3, 5, 2, 1, 3, 4][i] }));
  const overview = { asOf: new Date().toISOString(), teachers: { waiting: 5, changesRequested: 2, approved: 18, suspended: 1 },
    guardians: { waiting: 3, changesRequested: 1, approved: 24, oldestWaitingSince: new Date(Date.now() - 3 * 86400000).toISOString() },
    mine: { decisionsLast7Days: 12, decisionsLast30Days: 31, teacherDecisionsLast30Days: 9, documentsOpenedLast14Days: daily.reduce((n, d) => n + d.documentsOpened, 0), viewedFullyPercent: 92 }, daily };
  const v = validator("StaffOverview"); expect(v(overview), JSON.stringify(v.errors)).toBe(true);
  await page.route("**/api/v1/staff/overview", (route) => route.fulfill({ json: overview }));
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto("/dashboard");
  const desk = page.locator(".staff-overview");
  await expect(desk.getByRole("heading", { name: "Waiting for review" })).toBeVisible();
  const teachers = desk.locator(".staff-overview-queue").filter({ hasText: "Teacher applications" });
  await expect(teachers.locator(".staff-overview-number")).toHaveText("5");
  await expect(teachers.getByRole("link", { name: "Open teacher screening" })).toHaveAttribute("href", "/dashboard/review");
  await expect(desk.locator(".staff-overview-queue").filter({ has: page.getByRole("heading", { name: "Guardian relationships", exact: true }) })).toContainText("Oldest waiting 3 days");
  await expect(desk.locator(".staff-overview-activity")).toContainText("92%");
  await expect(desk.locator(".staff-overview-chart .recharts-bar-rectangle").first()).toBeVisible();
  await desk.getByText("Show as table").click();
  await expect(desk.locator(".staff-overview-table tbody tr")).toHaveCount(14);
  expect((await new AxeBuilder({ page }).include(".staff-overview").analyze()).violations.filter((x) => ["serious", "critical"].includes(x.impact || ""))).toEqual([]);
  await desk.screenshot({ path: "test-results/staff-overview.png" });
  await page.route("**/api/v1/staff/evidence-views**", (route) => route.fulfill({ json: { items: [], nextCursor: null, summary: { views: 0, reviewed: 0, completed: 0 } } }));
  await page.goto("/dashboard/evidence-views");
  await expect(page.getByRole("heading", { name: "Scans you reviewed" })).toBeVisible();
  await expect(page.getByText("You have not opened any guardian report scans yet.")).toBeVisible();
});
test("tuition managers see the tuition register with stages, a recorded contact view, history and private notes", async ({ page }) => {
  await mock(page, "normal", "TUITION_MANAGER");
  const item = (over: any) => ({ kind: "PLACEMENT", id: randomUUID(), region: "Raipur", stage: "AWAITING", status: "TERMS_PENDING", learnerName: "Aarav", familyName: "Kavita Sharma", teacherName: "Rohan Verma",
    subject: "Maths", mode: "ONLINE", monthlyPaise: 400000, placementFeePaise: 200000, familyConfirmed: false, teacherConfirmed: true, startedOn: null, createdAt: new Date().toISOString(), closedAt: null, pausedAt: null, pauseReason: null, ...over });
  const items = [item({}), item({ kind: "INDEPENDENT", learnerName: "Meera Joshi", familyName: "Meera Joshi", teacherName: "Neha Teacher", subject: "Physics", stage: "STARTED", status: "CONFIRMED", familyConfirmed: true, placementFeePaise: null, startedOn: "2026-12-01" })];
  const list = { items, nextCursor: null, region: "Raipur", summary: { awaiting: 1, confirmed: 0, started: 1, paused: 0, closed: 0 } };
  const v = validator("TuitionRegisterPage"); expect(v(list), JSON.stringify(v.errors)).toBe(true);
  const actor = { id: randomUUID(), name: "Rohan Verma", role: "TEACHER" };
  const detail = { ...items[0], timeline: [{ id: randomUUID(), action: "DIRECT_ENQUIRY_ACCEPT", at: new Date().toISOString(), actor, browser: "Chrome on Android", reason: "Teacher accepted" }], notes: [] as any[] };
  const dv = validator("TuitionRegisterDetail"); expect(dv(detail), JSON.stringify(dv.errors)).toBe(true);
  const stages: string[] = [];
  await page.route("**/api/v1/staff/tuitions?**", (route) => { stages.push(new URL(route.request().url()).searchParams.get("stage") ?? "ALL"); route.fulfill({ json: list }); });
  await page.route(`**/api/v1/staff/tuitions/PLACEMENT/${items[0].id}`, (route) => route.fulfill({ json: detail }));
  await page.route(`**/api/v1/staff/tuitions/PLACEMENT/${items[0].id}/contacts`, (route) => route.fulfill({ json: { family: { name: "Kavita Sharma", email: "kavita@example.test", phone: "+919800000001" }, teacher: { name: "Rohan Verma", email: null, phone: "+919800000002" } } }));
  await page.route(`**/api/v1/staff/tuitions/PLACEMENT/${items[0].id}/notes`, (route) => { const note = { id: randomUUID(), body: route.request().postDataJSON().body, at: new Date().toISOString(), author: { id: randomUUID(), name: "Synthetic manager", role: "TUITION_MANAGER" } }; detail.notes.unshift(note); route.fulfill({ status: 201, json: note }); });
  const sent: any[] = [];
  await page.route(`**/api/v1/staff/tuitions/PLACEMENT/${items[0].id}/actions`, (route) => { const body = route.request().postDataJSON(); sent.push(body); Object.assign(items[0], { stage: "PAUSED", pausedAt: new Date().toISOString(), pauseReason: body.reason }); Object.assign(detail, items[0]); list.summary = { ...list.summary, awaiting: 0, paused: 1 }; route.fulfill({ status: 201, json: items[0] }); });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto("/dashboard");
  const reg = page.locator(".tuition-register");
  await expect(reg.getByRole("heading", { name: "Tuitions in Raipur" })).toBeVisible();
  await expect(page.locator(".dashboard-nav-item").filter({ hasText: "Tuition register" }).first()).toBeVisible();
  await expect(reg.locator(".admin-kpi")).toHaveCount(5);
  await expect(reg.locator(".tuition-register-row")).toHaveCount(2);
  await expect(reg.locator(".tuition-register-row").nth(1)).toContainText("Adult student");
  await reg.getByRole("button", { name: "Started", exact: true }).click();
  await expect.poll(() => stages.at(-1)).toBe("STARTED");
  const row = reg.locator(".tuition-register-row").first();
  await row.getByRole("button", { name: "Open record" }).click();
  await expect(row.locator(".tuition-timeline")).toContainText("Teacher accepted the enquiry");
  await expect(row.locator(".tuition-timeline")).toContainText("Chrome on Android");
  await row.getByRole("button", { name: "Show contact details" }).click();
  await expect(row.locator(".tuition-record-contacts")).toContainText("+919800000001");
  await row.getByLabel("New note").fill("Called the family; first class fixed.");
  await row.getByRole("button", { name: "Add note" }).click();
  await expect(row.locator(".tuition-notes")).toContainText("Called the family; first class fixed.");
  await row.getByRole("button", { name: "Pause", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Pause this tuition" });
  await expect(dialog.getByRole("button", { name: "Pause tuition" })).toBeDisabled();
  await dialog.getByLabel("Reason (recorded and shown to staff)").fill("Family travelling for two weeks");
  await dialog.getByRole("button", { name: "Pause tuition" }).click();
  await expect(dialog).toBeHidden();
  expect(sent).toEqual([{ action: "PAUSE", reason: "Family travelling for two weeks", confirmed: true }]);
  await expect(row.locator(".status-badge").first()).toContainText("Paused");
  await expect(row.locator(".tuition-record-actions")).toContainText("Paused: Family travelling for two weeks");
  await expect(row.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Close tuition" }).click();
  await expect(page.getByRole("dialog", { name: "Close this tuition" })).toContainText("cannot be undone");
  await page.screenshot({ path: "test-results/tuition-register-close.png", style: "nextjs-portal{display:none!important}" });
  await page.getByRole("dialog", { name: "Close this tuition" }).getByRole("button", { name: "Cancel" }).click();
  expect((await new AxeBuilder({ page }).include(".tuition-register").analyze()).violations.filter((x) => ["serious", "critical"].includes(x.impact || ""))).toEqual([]);
  await page.screenshot({ path: "test-results/tuition-register.png", fullPage: true, style: "nextjs-portal{display:none!important}" });
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
