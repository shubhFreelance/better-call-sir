import { chooseHindi, checkHindi } from "../helpers/hindi";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { validator } from "../helpers/contract";
import { ids } from "../../packages/test-fixtures/src";
import { verifiedStaffSession, cleanupStaffFixtures } from "./staff-fixture";
// The web origin the API accepts; defaults to the standard dev port.
const WEB_ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:3000";
test.use({ trace: "off" });
test.afterEach(async () => cleanupStaffFixtures());
const requestId = "40000000-0000-4000-8000-000000000231",
  otherRequest = "40000000-0000-4000-8000-000000000232",
  candidateId = "50000000-0000-4000-8000-000000000231";
async function mock(page: Page, role = "GUARDIAN", mode = "normal") {
  const reads: string[] = [],
    writes: { key: string | null; body: any }[] = [];
  let fail = mode === "error",
    response = "PENDING",
    unknown = mode === "unknown",
    stale = mode === "stale",
    version = 1;
  let termVersion = 1,
    guardianAccepted =
      !mode.startsWith("terms-") &&
      !["withdrawn", "paused", "unverified"].includes(mode),
    teacherAccepted = ["pro","leap-calendar","free-confirmed"].includes(mode);
  // Single confirmation: the teacher chooses the first class date, then the family confirms once.
  const dayAhead=(n:number)=>{const d=new Date(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date())+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  let teacherAgreed=teacherAccepted||(role==="GUARDIAN"&&mode.startsWith("terms-")),familyAgreed=guardianAccepted&&teacherAccepted,startDay=teacherAgreed?dayAhead(3):null as string|null;
  let proActive=["pro","leap-calendar"].includes(mode);
  const completions: {date:string;completed:boolean;version:number}[] = [];
  const bookedMonth = mode === "leap-calendar" ? "2028-02" : new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date()).slice(0,7);
  const acceptedKeys = new Map<string, unknown>();
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      path = u.pathname,
      now = new Date().toISOString();
    reads.push(path);
    if (path.endsWith("/auth/session"))
      return route.fulfill({
        json: {
          account: {
            id:
              role === "TEACHER"
                ? ids.teacherAccount
                : role === "STUDENT"
                  ? ids.student
                  : ids.guardian,
            name: "Synthetic " + role.toLowerCase(),
            role,
            verified: mode !== "unverified",
          },
          csrfToken: "synthetic-csrf",
        },
      });
    if (path === "/api/v1/dashboard" && role === "TEACHER")
      return route.fulfill({json:{profile:{experience:5,modes:["HOME"],languages:["English"],monthlyPaise:300000,education:null,employment:null,demoOptIn:true,lockInDays:0}}});
    if (path.endsWith("/auth/mfa"))
      return route.fulfill({
        json: {
          enabled: true,
          verifiedUntil: new Date(Date.now() + 600000).toISOString(),
          recoveryCodesRemaining: 8,
        },
      });
    if (path.endsWith("/dashboard/hiring")) {
      if (fail)
        return route.fulfill({
          status: 503,
          json: { code: "UNAVAILABLE", message: "Synthetic unavailable" },
        });
      if (mode === "expired-page" && u.searchParams.has("cursor"))
        return route.fulfill({
          status: 404,
          json: { code: "NOT_FOUND", message: "Synthetic removed page cursor" },
        });
      const section = u.searchParams.get("section") || "ENQUIRIES";
      const enquiry = {
        id: u.searchParams.has("cursor") ? otherRequest : requestId,
        subject: u.searchParams.has("cursor") ? "Science" : "Maths",
        mode: "HOME",
        language: "English",
        locality: "Shankar Nagar",
        discoveryMethod: "ASSISTED",
        status: "OPEN",
        matchStatus: "MATCHED",
        scheduleStatus: "CONFIRMED",
        createdAt: now,
        learner: {
          alias: role === "TEACHER" ? null : "Mira",
          grade: 8,
          board: "CBSE",
        },
        hasSelection: false,
        ...(role === "GUARDIAN" ? { budgetPaise: 300000 } : {}),
        ...(role === "TEACHER"
          ? {
              candidate: {
                id: candidateId,
                version,
                response,
                expiresAt: new Date(Date.now() + 86400000).toISOString(),
                selected: false,
                eligible: true,
              },
            }
          : {}),
      };
      const result = {
        role,
        asOf: now,
        definitionVersion: "hiring-v1",
        section,
        counts: {
          enquiries:
            mode === "pages" || role === "ADMIN" ? 2 : mode === "empty" ? 0 : 1,
          openEnquiries:
            mode === "pages" || role === "ADMIN" ? 2 : mode === "empty" ? 0 : 1,
          pendingResponses: response === "PENDING" ? 1 : 0,
          termsPending: 1,
          activeArrangements: 0,
        },
        enquiries:
          role !== "ADMIN" && section === "ENQUIRIES" && mode !== "empty"
            ? [enquiry]
            : [],
        arrangements:
          role !== "ADMIN" && section === "ARRANGEMENTS" && mode !== "empty"
            ? [
                {
                  id: ids.placement,
                  subject: "Maths",
                  mode: "HOME",
                  status: mode === "terms-closed" ? "CLOSED" : "TERMS_PENDING",
                  guardianAccepted,
                  teacherAccepted,
                  guardianStarted: mode === "classes-started",
                  teacherReceiptConfirmed: mode === "classes-started",
                  learner: { alias: "Mira", grade: 8, board: "CBSE" },
                  teacher: {
                    id: ids.teacher,
                    name: "Synthetic reviewed teacher",
                    status: "APPROVED",
                  },
                  ...(role !== "STUDENT"
                    ? {
                        monthlyPaise: 300029,
                        ...(mode !== "terms-missing"
                          ? {
                              version: termVersion,
                              policyVersion: "development-v1",
                              placementFeePaise: 75007,
                            }
                          : {}),
                      }
                    : {}),
                },
              ]
            : [],
        learners: ["GUARDIAN", "STUDENT"].includes(role)
          ? [{ id: ids.child, alias: "Mira", grade: 8, board: "CBSE" }]
          : [],
        learnersLimited: false,
        nextCursor:
          ["pages", "expired-page"].includes(mode) &&
          !u.searchParams.has("cursor")
            ? requestId
            : null,
        ...(role === "GUARDIAN"
          ? {
              gate: {
                verified: mode !== "unverified",
                consent: mode !== "withdrawn",
                privacyPaused: mode === "paused",
              },
            }
          : {}),
        ...(role === "TEACHER"
          ? {
              profile:
                mode === "empty"
                  ? null
                  : {
                      id: ids.teacher,
                      name: "Synthetic reviewed teacher",
                      status: "APPROVED",
                      subjects: ["Maths"],
                      screeningComplete: true,
                      screeningValidUntil: new Date(
                        Date.now() + 86400000,
                      ).toISOString(),
                      feeTermsAccepted: true,
                    },
            }
          : {}),
        ...(role === "ADMIN"
          ? {
              operations: {
                requests: [
                  { status: "OPEN", matchStatus: "PENDING", count: 2 },
                ],
                teachers: [
                  { status: "SUBMITTED", count: 3 },
                  { status: "APPROVED", count: 4 },
                ],
                arrangements: [{ status: "TERMS_PENDING", count: 1 }],
                openSupport: 2,
                pendingPrivacy: 1,
                failedJobs: 0,
              },
            }
          : {}),
      };
      const check = validator("HiringDashboard");
      expect(check(result), JSON.stringify(check.errors)).toBe(true);
      return route.fulfill({ json: result });
    }
    if(path.startsWith('/api/v1/tuition-bookings/PLACEMENT/')) {
      const booking=()=>({id:ids.placement,kind:'PLACEMENT',version:termVersion,bookingVersion:Number(familyAgreed)+Number(teacherAgreed),month:bookedMonth,...(role==='STUDENT'?{}:{monthlyPaise:300029,...(mode==='terms-missing'?{}:{policyVersion:'development-v1'}),placementFeePaise:75007}),familyConfirmed:familyAgreed,teacherConfirmed:teacherAgreed,confirmed:familyAgreed&&teacherAgreed,startDate:startDay,teacherAgreed,familyAgreed,agreed:familyAgreed&&teacherAgreed,started:false,paused:false,earliestStartDate:dayAhead(0),latestStartDate:dayAhead(90),closed:mode==='terms-closed',canConfirm:role!=='STUDENT'&&!['withdrawn','paused','unverified'].includes(mode),proActive,canMarkCompleted:role==='TEACHER'&&proActive&&familyAgreed&&teacherAgreed,completions:proActive?completions:[]});
      if(req.method()==='GET')return route.fulfill(fail?{status:503,json:{code:'UNAVAILABLE',message:'Synthetic unavailable'}}:{json:booking()});
      const key=req.headers()['idempotency-key'],body=req.postDataJSON();writes.push({key,body});
      if(acceptedKeys.has(key))return route.fulfill({status:201,json:acceptedKeys.get(key)});
      if(path.endsWith('/completions')){const old=completions.find(row=>row.date===body.date);if(old)Object.assign(old,{completed:body.completed,version:old.version+1});else completions.push({date:body.date,completed:body.completed,version:1});return route.fulfill({status:201,json:booking()});}
      expect(req.headers()['x-csrf-token']).toBe('synthetic-csrf');
      if(mode==='terms-stale'&&termVersion===1){termVersion=2;return route.fulfill({status:409,json:{code:'CONFLICT',message:'Synthetic stale hiring terms'}});}
      expect(path.endsWith('/agreements')).toBe(true);expect(body).toMatchObject({expectedVersion:termVersion,confirmed:true,policyVersion:'development-v1'});
      if(role==='TEACHER'){teacherAgreed=true;startDay=body.startDate;}else{expect(body.startDate).toBe(startDay);familyAgreed=true;}
      termVersion++;const result=booking();acceptedKeys.set(key,result);
      if(mode==='terms-saved-refresh')fail=true;
      if(mode==='terms-unknown'&&writes.length===1)return route.fulfill({status:201,contentType:'application/json',body:'unreadable hiring result'});
      return route.fulfill({status:201,json:result});
    }
    if (path === `/api/v1/placements/${ids.placement}/acceptances`) {
      expect(req.method()).toBe("POST");
      expect(req.headers()["x-csrf-token"]).toBe("synthetic-csrf");
      const key = req.headers()["idempotency-key"],
        body = req.postDataJSON();
      writes.push({ key, body });
      if (acceptedKeys.has(key))
        return route.fulfill({ status: 201, json: acceptedKeys.get(key) });
      if (mode === "terms-stale" && termVersion === 1) {
        termVersion = 2;
        return route.fulfill({
          status: 409,
          json: { code: "CONFLICT", message: "Synthetic stale hiring terms" },
        });
      }
      expect(body).toEqual({
        expectedVersion: termVersion,
        action: "ACCEPT_TERMS",
      });
      if (role === "GUARDIAN") guardianAccepted = true;
      else teacherAccepted = true;
      termVersion++;
      const result = {
        id: ids.placement,
        version: termVersion,
        guardianAccepted,
        teacherAccepted,
      };
      acceptedKeys.set(key, result);
      if (mode === "terms-saved-refresh") fail = true;
      if (
        mode === "terms-unknown" &&
        acceptedKeys.size === 1 &&
        writes.length === 1
      )
        return route.fulfill({
          status: 201,
          contentType: "application/json",
          body: "unreadable hiring result",
        });
      return route.fulfill({ status: 201, json: result });
    }
    if (path.endsWith("/responses")) {
      expect(req.method()).toBe("POST");
      expect(req.headers()["x-csrf-token"]).toBe("synthetic-csrf");
      writes.push({
        key: req.headers()["idempotency-key"],
        body: req.postDataJSON(),
      });
      if (stale) {
        stale = false;
        version = 2;
        return route.fulfill({
          status: 409,
          json: { code: "CONFLICT", message: "Synthetic stale opportunity" },
        });
      }
      response = req.postDataJSON().response;
      version = mode === "stale" ? 3 : 2;
      if (mode === "saved-refresh") fail = true;
      if (unknown) {
        unknown = false;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: '{"broken":',
        });
      }
      return route.fulfill({ json: { id: candidateId, response, version } });
    }
    return route.fulfill({
      status: 404,
      json: { code: "NOT_FOUND", message: "No synthetic route" },
    });
  });
  return {
    reads,
    writes,
    fail: () => {
      fail = true;
    },
    recover: () => {
      fail = false;
    },
    revokePro:()=>{proActive=false;},
    seedCompletion:(date:string)=>completions.push({date,completed:true,version:1}),
  };
}
const ready = (page: Page) =>
  expect(page.getByRole("button", { name: "Refresh overview" })).toBeVisible();
for(const role of ["GUARDIAN","STUDENT","TEACHER"]) for(const hindi of [false,true]) {
  test(`dashboard tabs fill their section for ${role} (${hindi ? "Hindi phone" : "English desktop"})`,async({page})=>{
    if(hindi) await chooseHindi(page);await mock(page,role);await page.setViewportSize({width:hindi?320:1440,height:1000});
    await page.goto("/dashboard");const tabs=page.locator('.hiring-records [role="tablist"]');
    await expect(tabs).toHaveCSS("background-color","rgb(238, 245, 243)");
    await expect(tabs.getByRole("tab",{selected:true})).toHaveCSS("background-color","rgb(240, 215, 255)");
    const dimensions=await tabs.evaluate(el=>({width:el.getBoundingClientRect().width,parent:el.parentElement!.getBoundingClientRect().width,children:[...el.children].map(c=>c.getBoundingClientRect().width)}));
    expect(Math.abs(dimensions.width-dimensions.parent)).toBeLessThanOrEqual(1);expect(Math.abs(dimensions.children[0]-dimensions.children[1])).toBeLessThanOrEqual(1);
    await tabs.getByRole("tab").first().focus();await page.keyboard.press("ArrowRight");
    await expect(tabs.getByRole("tab").nth(1)).toHaveAttribute("aria-selected","true");
    await expect(tabs.getByRole("tab").nth(1)).toHaveCSS("background-color","rgb(240, 215, 255)");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const a=await new AxeBuilder({page}).include(".hiring-records").analyze();expect(a.violations.filter(v=>["serious","critical"].includes(v.impact||""))).toEqual([]);
    await tabs.screenshot({path:`test-results/dashboard-tabs-${role}-${hindi?"hi":"en"}.png`});
  });
}

test("guardian gets enquiry details, next actions and learner controls without primary class tools", async ({
  page,
}) => {
  const state = await mock(page);
  await page.goto("/dashboard");
  await ready(page);
  await expect(
    page.getByRole("article", { name: "Maths enquiry for Mira" }),
  ).toContainText("Monthly budget");
  await expect(
    page.getByRole("link", { name: "Open enquiry & teacher options" }),
  ).toHaveAttribute("href", `/dashboard/requests?request=${requestId}`);
  await expect(
    page.getByRole("link", { name: "Manage Mira’s access" }),
  ).toHaveAttribute("href", `/dashboard/family?learner=${ids.child}`);
  await page.locator(".hiring-learners-card").screenshot({ path: "test-results/hiring-learners.png" });
  await expect(
    page.getByRole("navigation", { name: "Dashboard" }),
  ).not.toContainText("Revision bookings");
  await expect(
    page.getByRole("navigation", { name: "Dashboard" }),
  ).not.toContainText("Classes & attendance");
  expect(state.reads).not.toContain("/api/v1/dashboard");
  expect(state.reads).not.toContain("/api/v1/dashboard/learning");
});
test("student can explore and see their own enquiry and teacher while purchases and family writes remain absent", async ({
  page,
}) => {
  const state = await mock(page, "STUDENT");
  await page.goto("/dashboard");
  await ready(page);
  await expect(
    page.getByRole("link", { name: "New tuition enquiry" }),
  ).toHaveCount(0);
  await expect(page.getByText("Monthly budget", { exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("tab", { name: "Your teacher", exact: true }).click();
  await expect(
    page.getByRole("article", { name: "Arrangement with Synthetic reviewed teacher", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Recorded monthly terms", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Review arrangement terms" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /Manage Mira|Review your privacy/ }),
  ).toHaveCount(0);
  expect(
    state.reads.some((p) => /finance|notes|dashboard\/learning/.test(p)),
  ).toBe(false);
});
test("guardian verification, consent and privacy pause each give a precise recovery action", async ({
  page,
}) => {
  for (const mode of ["unverified", "withdrawn", "paused"]) {
    await page.unroute("**/api/v1/**");
    await mock(page, "GUARDIAN", mode);
    await page.goto("/dashboard");
    await ready(page);
    await expect(
      page.getByRole("link", { name: "New tuition enquiry" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", {
        name:
          mode === "paused"
            ? "Review privacy request"
            : "Review guardian onboarding",
      }),
    ).toBeVisible();
  }
});
test("teacher application evidence and reviewed opportunity response require acknowledgement and preserve exact body", async ({
  page,
}) => {
  const state = await mock(page, "TEACHER");
  await page.goto("/dashboard");
  await ready(page);
  await expect(
    page.getByText("Recorded and current", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Review opportunity response" })
    .click();
  await expect(
    page.getByRole("button", { name: "Confirm opportunity response" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("tab", { name: /^(Teaching arrangements|Tuitions)$/ }),
  ).toBeDisabled();
  await page.getByLabel("I understand and confirm this response.").check();
  await page
    .getByRole("button", { name: "Confirm opportunity response" })
    .focus();
  await page.keyboard.press("Enter");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "opportunity response was recorded" }),
  ).toBeVisible();
  expect(state.writes[0].body).toEqual({
    response: "ACCEPTED",
    expectedVersion: 1,
  });
  await expect(
    page.getByRole("button", { name: "Review opportunity response" }),
  ).toBeDisabled();
});
test("uncertain teacher response freezes editing and retries the identical key and body", async ({
  page,
}) => {
  const state = await mock(page, "TEACHER", "unknown");
  await page.goto("/dashboard");
  await ready(page);
  await page
    .getByRole("button", { name: "Review opportunity response" })
    .click();
  await page
    .getByLabel("Your response", { exact: true })
    .selectOption("DECLINED");
  await page.getByLabel("I understand and confirm this response.").check();
  await page
    .getByRole("button", { name: "Confirm opportunity response" })
    .click();
  await expect(
    page.getByRole("button", { name: "Retry same decision" }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Your response", { exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Cancel review" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Retry same decision" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "opportunity response was recorded" }),
  ).toBeVisible();
  expect(state.writes).toHaveLength(2);
  expect(state.writes[0]).toEqual(state.writes[1]);
});
test("superadmin has aggregate screening, matching, arrangements and governance drill-downs", async ({
  page,
}) => {
  const state = await mock(page, "ADMIN");
  await page.goto("/dashboard");
  await ready(page);
  for (const name of [
    "Review matching",
    "Review teacher evidence",
    "Privacy, people, controls & audit",
    "Inspect financial records",
  ])
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  await expect(
    page.getByText("Pending privacy requests", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Mira", { exact: true })).toHaveCount(0);
  expect(state.reads.filter((p) => p.includes("admin/accounts"))).toEqual([]);
});
test("pagination keeps full totals and resets when switching to arrangements", async ({
  page,
}) => {
  const state = await mock(page, "GUARDIAN", "pages");
  await page.goto("/dashboard");
  await ready(page);
  await page.locator(".hiring-enquiry .hiring-enquiry-top").first().click();await page.locator(".hiring-records").screenshot({ path: "test-results/hiring-enquiry-list.png" });await page.locator(".hiring-enquiry .hiring-enquiry-top").first().click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    page.getByRole("article", { name: "Science enquiry for Mira" }),
  ).toBeVisible();
  await expect(page.locator(".hiring-pagination-label")).toContainText("page 2");
  await page.getByRole("tab", { name: /^(Teaching arrangements|Tuitions)$/ }).click();
  await expect(
    page.getByRole("article", { name: "Arrangement with Synthetic reviewed teacher", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".hiring-pagination-label")).toContainText("page 1");
  await page.locator(".hiring-records").screenshot({ path: "test-results/hiring-arrangement-list.png" });
  expect(state.reads.some((p) => p.endsWith("/dashboard/hiring"))).toBe(true);
});
test("unavailable and failed refresh states remain distinct from empty enquiries", async ({
  page,
}) => {
  const state = await mock(page, "GUARDIAN", "error");
  await page.goto("/dashboard");
  await expect(
    page.locator(".hiring-overview").getByRole("alert"),
  ).toContainText("not an empty enquiry list");
  state.recover();
  await page.getByRole("button", { name: "Retry hiring overview" }).click();
  await ready(page);
  state.fail();
  await page.getByRole("button", { name: "Refresh overview" }).click();
  await expect(
    page.locator(".hiring-overview").getByRole("alert"),
  ).toContainText("last successful read");
  await expect(
    page.getByRole("article", { name: "Maths enquiry for Mira" }),
  ).toBeVisible();
});
test("profileless teacher has an actionable application empty state", async ({
  page,
}) => {
  await mock(page, "TEACHER", "empty");
  await page.goto("/dashboard");
  await ready(page);
  await expect(
    page.getByText("No teaching application yet.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No current assigned enquiries" }),
  ).toBeVisible();
});
test("all four hiring dashboards have accessible mobile layouts and inspected screenshot artifacts", async ({
  page,
}) => {
  for (const role of ["GUARDIAN", "STUDENT", "TEACHER", "ADMIN"]) {
    await page.unroute("**/api/v1/**");
    await mock(page, role);
    await page.setViewportSize({ width: 1365, height: 950 });
    await page.goto("/dashboard");
    await ready(page);
    await expect(
      page.getByRole("heading", {
        name:
          role === "TEACHER"
            ? "Your teaching application"
            : role === "ADMIN"
              ? "Teacher screening"
              : role === "STUDENT"
                ? "Your learner profile"
                : "Your learners",
        exact: true,
      }).first(),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: `test-results/hiring-${role.toLowerCase()}-desktop.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 360, height: 850 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const r = await new AxeBuilder({ page }).analyze();
    expect(
      r.violations.filter((v) =>
        ["serious", "critical"].includes(v.impact || ""),
      ),
    ).toEqual([]);
    await page.screenshot({
      path: `test-results/hiring-${role.toLowerCase()}-mobile.png`,
      fullPage: true,
    });
  }
});
test("real guardian, student, teacher and MFA admin read scoped hiring data", async ({
  page,
}) => {
  for (const id of [ids.guardian, ids.student, ids.teacherAccount]) {
    const r = await page.request.post("/api/v1/dev/session", {
      data: { accountId: id },
      headers: { Origin: `${WEB_ORIGIN}` },
    });
    expect(r.status()).toBe(201);
    await page.goto("/dashboard");
    await ready(page);
    const body = await (
        await page.request.get("/api/v1/dashboard/hiring")
      ).json(),
      check = validator("HiringDashboard");
    expect(check(body), JSON.stringify(check.errors)).toBe(true);
  }
  await verifiedStaffSession(page.request);
  await page.goto("/dashboard");
  await ready(page);
  await expect(
    page.getByRole("link", { name: "Review matching", exact: true }),
  ).toBeVisible();
});
test("assisted discovery is a primary route and navigation selects its tab on the existing catalog page", async ({
  page,
}) => {
  await page.goto("/teachers");
  await page
    .getByRole("link", { name: "Let us search for you", exact: true })
    .click();
  await expect(
    page.getByRole("tab", { name: /Let us search for you/ }),
  ).toHaveAttribute("aria-selected", "true");
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: /Explore revision sessions/ }),
  ).toHaveCount(0);
});

test("stale teacher response requires a refreshed version and a renewed acknowledgement", async ({
  page,
}) => {
  const state = await mock(page, "TEACHER", "stale");
  await page.goto("/dashboard");
  await ready(page);
  await page
    .getByRole("button", { name: "Review opportunity response" })
    .click();
  await page.getByLabel("I understand and confirm this response.").check();
  await page
    .getByRole("button", { name: "Confirm opportunity response" })
    .click();
  await expect(
    page.getByRole("button", { name: "Reload current enquiries" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reload current enquiries" }).click();
  await expect(
    page.getByLabel("I understand and confirm this response."),
  ).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: "Confirm opportunity response" }),
  ).toBeDisabled();
  await page.getByLabel("I understand and confirm this response.").check();
  await page
    .getByRole("button", { name: "Confirm opportunity response" })
    .click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "opportunity response was recorded" }),
  ).toBeVisible();
  expect(state.writes.map((w) => w.body.expectedVersion)).toEqual([1, 2]);
  expect(state.writes[0].key).not.toBe(state.writes[1].key);
});
test("saved teacher response followed by failed refresh blocks another write until recovery", async ({
  page,
}) => {
  const state = await mock(page, "TEACHER", "saved-refresh");
  await page.goto("/dashboard");
  await ready(page);
  await page
    .getByRole("button", { name: "Review opportunity response" })
    .click();
  await page.getByLabel("I understand and confirm this response.").check();
  await page
    .getByRole("button", { name: "Confirm opportunity response" })
    .click();
  await expect(
    page
      .locator(".hiring-overview")
      .getByRole("alert")
      .filter({ hasText: "decision was saved" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Review opportunity response" }),
  ).toBeDisabled();
  state.recover();
  await page.getByRole("button", { name: "Reload current enquiries" }).click();
  await expect(
    page.getByRole("button", { name: "Reload current enquiries" }),
  ).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
  await expect(
    page.getByRole("button", { name: "Review opportunity response" }),
  ).toBeDisabled();
});

test("an expired scoped page can return to the first page without retrying a foreign cursor", async ({
  page,
}) => {
  await mock(page, "TEACHER", "expired-page");
  await page.goto("/dashboard");
  await ready(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(
    page.locator(".hiring-overview").getByRole("alert"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Return to first page" }).click();
  await ready(page);
  await expect(
    page.getByRole("article", { name: "Maths enquiry" }),
  ).toBeVisible();
});

for(const mode of ['classes-started','free-confirmed'])test('collapsed arrangement start badge follows recorded commencement, not booking: '+mode,async({page})=>{
 await mock(page,'GUARDIAN',mode);await page.goto('/dashboard');await page.getByRole('tab',{name:/^(Teaching arrangements|Tuitions)$/}).click();const card=page.locator('.hiring-arrangement .hiring-enquiry-fold').first();await expect(card).not.toHaveAttribute('open');await expect(card.locator('.arrangement-start-badge')).toHaveCount(mode==='classes-started'?1:0);if(mode==='classes-started'){await expect(card.locator('.arrangement-start-badge')).toHaveText('Classes started');const heading=page.locator('.hiring-arrangements-heading');await expect(heading.locator('h3')).toHaveCSS('margin','0px');await expect(heading.locator('p')).toHaveCSS('margin','0px');await expect(heading.locator(':scope > div')).toHaveCSS('gap','6px');await page.setViewportSize({width:360,height:850});expect((await new AxeBuilder({page}).include('.hiring-arrangement .hiring-enquiry-fold').analyze()).violations).toEqual([]);await card.screenshot({path:'test-results/arrangement-started-badge-phone.png',style:'nextjs-portal{display:none!important}'});await page.locator('.hiring-records').screenshot({path:'test-results/arrangement-section-spacing-phone.png',style:'nextjs-portal{display:none!important}'});}
});

test("arrangements start compact and months reveal an inline calendar with honest activity and completion counts",async({page})=>{
 const state=await mock(page,'GUARDIAN','leap-calendar');state.seedCompletion('2028-02-03');await page.goto('/dashboard');await page.getByRole('tab',{name:/^(Teaching arrangements|Tuitions)$/}).click();const card=page.locator('.hiring-arrangement .hiring-enquiry-fold').first();await expect(card).not.toHaveAttribute('open');await expect(card.locator('.monthly-hiring')).not.toBeVisible();await card.locator(':scope > summary').focus();await page.keyboard.press('Enter');await expect(card).toHaveAttribute('open','');
 const calendar=card.locator('.class-calendar');await expect(calendar.locator('.class-calendar-months button')).toHaveCount(12);await expect(calendar.locator('.class-calendar-grid')).toHaveCount(0);await expect(calendar.locator('.has-tuition')).toHaveCount(1);await expect(calendar.locator('.has-tuition')).toHaveCSS('background-color','rgb(240, 215, 255)');await calendar.getByRole('button',{name:'February 2028',exact:true}).click();await expect(calendar.locator('.class-calendar-grid button')).toHaveCount(29);await expect(calendar).toContainText('Classes recorded complete: 1');await expect(calendar.locator('.class-month-detail')).toHaveCSS('animation-name','class-month-reveal');
 await calendar.getByRole('button',{name:'March 2028',exact:true}).click();await expect(calendar).toContainText('No tuition is recorded for this month.');await expect(calendar.locator('.class-calendar-grid button')).toHaveCount(31);await expect(calendar.locator('.is-completed')).toHaveCount(0);for(const button of await calendar.locator('.class-calendar-grid button').all())await expect(button).toBeDisabled();await calendar.getByLabel('Year',{exact:true}).selectOption('2027');await expect(calendar.locator('.has-tuition')).toHaveCount(0);await expect(calendar.locator('.class-calendar-grid')).toHaveCount(0);await calendar.getByLabel('Year',{exact:true}).selectOption('2028');await calendar.getByRole('button',{name:'February 2028',exact:true}).click();
 await expect(calendar.locator('.class-month-detail')).toHaveCSS('opacity','1');await page.setViewportSize({width:390,height:1000});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect((await new AxeBuilder({page}).include('.hiring-arrangement .hiring-enquiry-fold').analyze()).violations).toEqual([]);await card.screenshot({path:'test-results/compact-arrangement-months-phone.png',style:'nextjs-portal{display:none!important}'});await page.setViewportSize({width:1440,height:1000});await card.screenshot({path:'test-results/compact-arrangement-months-desktop.png',style:'nextjs-portal{display:none!important}'});await card.locator(':scope > summary').click();await expect(card).not.toHaveAttribute('open');expect(state.writes).toHaveLength(0);
});

test("Hindi month selector fits phones and respects reduced motion",async({page})=>{
 await chooseHindi(page);await mock(page,'GUARDIAN','leap-calendar');await page.emulateMedia({reducedMotion:'reduce'});await page.setViewportSize({width:360,height:950});await page.goto('/dashboard');await page.getByRole('tab').last().click();const card=page.locator('.hiring-arrangement .hiring-enquiry-fold').first();await card.locator(':scope > summary').click();await card.locator('.class-calendar-months .has-tuition').click();await expect(card.locator('.class-month-detail')).toHaveCSS('animation-name','none');await expect(card.locator('.class-calendar-grid button')).toHaveCount(29);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect((await new AxeBuilder({page}).include('.hiring-arrangement .hiring-enquiry-fold').analyze()).violations).toEqual([]);await card.screenshot({path:'test-results/compact-arrangement-months-hindi.png',style:'nextjs-portal{display:none!important}'});
});

test("Pro teacher records and corrects completed class dates; expiry hides completion data",async({page})=>{
 const state=await mock(page,'TEACHER','pro');await openTerms(page);
 await page.locator('.class-calendar-months .has-tuition').click();
 const calendar=page.getByRole('region',{name:'Class completion calendar',exact:true}),grid=calendar.locator('.class-calendar-grid');
 const now=new Date(),today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(now),[year,month,day]=today.split('-').map(Number);
 await expect(grid.locator('button')).toHaveCount(new Date(Date.UTC(year,month,0)).getUTCDate());
 const cell=grid.locator('button').nth(day-1);await cell.click();const modal=page.getByRole('dialog',{name:'Record class completion',exact:true});await expect(modal.getByRole('button',{name:'Confirm',exact:true})).toBeDisabled();await modal.getByRole('checkbox').check();await modal.getByRole('button',{name:'Confirm',exact:true}).click();await expect(cell).toHaveClass('is-completed');await expect(page.locator('.arrangement-start-badge')).toHaveText('Classes started');await expect(cell).toHaveCSS('background-color','rgb(240, 215, 255)');expect(state.writes[0].body).toMatchObject({date:today,completed:true,expectedVersion:0});
 await cell.click();await modal.getByRole('checkbox').check();await modal.getByRole('button',{name:'Confirm',exact:true}).click();await expect(cell).not.toHaveClass('is-completed');await expect(page.locator('.arrangement-start-badge')).toHaveCount(0);expect(state.writes[1].body).toMatchObject({date:today,completed:false,expectedVersion:1});
 await cell.click();await modal.getByRole('checkbox').check();await modal.getByRole('button',{name:'Confirm',exact:true}).click();await expect(cell).toHaveClass('is-completed');await page.setViewportSize({width:390,height:900});expect((await new AxeBuilder({page}).include('.monthly-hiring').analyze()).violations).toEqual([]);await page.locator('.monthly-hiring').screenshot({path:'test-results/pro-class-calendar-phone.png',style:'nextjs-portal{display:none!important}'});
 state.revokePro();await page.locator('.monthly-hiring').getByRole('button',{name:'Refresh enquiries',exact:true}).click();await expect(calendar).toContainText('An active Pro membership is required');await expect(grid.locator('.is-completed')).toHaveCount(0);await expect(page.locator('.arrangement-start-badge')).toHaveCount(0);await expect(cell).toBeDisabled();
});

test("Pro family calendar is view-only and leap February has 29 real dates",async({page})=>{
 const state=await mock(page,'GUARDIAN','leap-calendar');state.seedCompletion('2028-02-03');await openTerms(page);await page.locator('.class-calendar-months .has-tuition').click();const calendar=page.getByRole('region',{name:'Class completion calendar',exact:true});await expect(calendar.locator('.class-calendar-grid button')).toHaveCount(29);await expect(calendar.locator('.is-completed')).toHaveCount(1);for(const cell of await calendar.locator('.class-calendar-grid button').all())await expect(cell).toBeDisabled();await expect(page.getByRole('button',{name:'Confirm tuition',exact:true})).toHaveCount(0);expect(state.writes).toHaveLength(0);
});

test("free confirmed family sees a locked calendar without fabricated completion marks",async({page})=>{
 await mock(page,'GUARDIAN','free-confirmed');await openTerms(page);await page.locator('.class-calendar-months .has-tuition').click();const calendar=page.getByRole('region',{name:'Class completion calendar',exact:true});await expect(calendar).toContainText('An active Pro membership is required');await expect(calendar.locator('.is-completed')).toHaveCount(0);for(const cell of await calendar.locator('.class-calendar-grid button').all())await expect(cell).toBeDisabled();
});

async function openTerms(page: Page) {
  await page.goto("/dashboard");
  await page
    .getByRole("tab", { name: /^(Teaching arrangements|Tuitions)$/ })
    .click();
  const card=page.locator(".hiring-arrangement .hiring-enquiry-fold").first();await expect(card).not.toHaveAttribute("open");await card.locator(":scope > summary").click();
  await expect(page.getByRole("region",{name:"Tuition confirmation",exact:true})).toBeVisible();
}
const termsAck = (page: Page) =>
  page.getByRole("checkbox", {
    name: /I will start teaching|I confirm this tuition/,
  });

test("teacher confirms hiring terms from the primary dashboard without classes or financial execution", async ({
  page,
}) => {
  const state = await mock(page, "TEACHER");
  await openTerms(page);
  const review = page.getByRole("region", { name: "Tuition confirmation" });
  await expect(review.getByText("₹3,000.29", { exact: true })).toBeVisible();
  await expect(review).toContainText("Teacher to choose");
  await expect(
    page.getByRole("button", { name: "Confirm and send to family", exact: true }),
  ).toBeDisabled();
  const firstClass=new Date(Date.now()+5*86400000).toISOString().slice(0,10);
  await review.getByLabel("First class date").fill(firstClass);
  await termsAck(page).check();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await review.screenshot({
    path: "test-results/hiring-terms-desktop.png",
    style: "nextjs-portal{display:none!important}",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await review.screenshot({
    path: "test-results/hiring-terms-mobile.png",
    style: "nextjs-portal{display:none!important}",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const findings = await new AxeBuilder({ page }).analyze();
  expect(
    findings.violations.filter((v) =>
      ["serious", "critical"].includes(v.impact || ""),
    ),
  ).toEqual([]);
  await page
    .getByRole("button", { name: "Confirm and send to family", exact: true })
    .click();
  await expect(
    page.getByText("Waiting for the family to confirm. You can still change the date until they do.",{exact:true}),
  ).toBeVisible();
  await expect(review.getByRole("button", { name: "Change first class date", exact: true })).toBeVisible();
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0].body).toEqual({expectedVersion:1,expectedBookingVersion:0,startDate:firstClass,confirmed:true,policyVersion:'development-v1'});
  expect(
    state.reads.some(
      (p) =>
        p.includes("/schedules") ||
        p.includes("/demos") ||
        p.includes("/invoices"),
    ),
  ).toBe(false);
});

test("guardian accepts hiring terms and waits for the teacher; student never gets financial or acceptance controls", async ({
  page,
}) => {
  const state = await mock(page, "GUARDIAN", "terms-first");
  await openTerms(page);
  await expect(page.getByRole("region",{name:"Tuition confirmation",exact:true})).toContainText("This is the only confirmation needed");
  await termsAck(page).check();
  await page
    .getByRole("button", { name: "Confirm tuition", exact: true })
    .click();
  await expect(
    page.getByRole("heading",{name:"Tuition confirmed",exact:true}),
  ).toBeVisible();
  await page.locator(".monthly-hiring").screenshot({path:"test-results/tuition-confirmed-family.png",style:"nextjs-portal{display:none!important}"});
  expect(state.writes).toHaveLength(1);
  await page.unrouteAll();
  await mock(page, "STUDENT");
  await page.reload();
  await page.getByRole("tab", { name: "Your teacher", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Review hiring terms", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Recorded monthly terms", { exact: true }),
  ).toHaveCount(0);
});

for (const mode of ["terms-missing", "terms-closed", "withdrawn", "paused"])
  test(`hiring acceptance stays unavailable for ${mode}`, async ({ page }) => {
    await mock(page, "GUARDIAN", mode);
    await openTerms(page);
    if (mode === "terms-closed")
      await expect(
        page.getByRole("button", { name: "Confirm tuition", exact: true }),
      ).toHaveCount(0);
    else if (await termsAck(page).isVisible()) {
      await termsAck(page).check();
      await expect(
        page.getByRole("button", { name: "Confirm tuition", exact: true }),
      ).toBeDisabled();
    } else
      await expect(
        page.getByText("Confirmation is unavailable right now. Ask for help if this is unexpected.",{exact:true}),
      ).toBeVisible();
  });

test("uncertain hiring acceptance freezes controls and retries the identical body and key", async ({
  page,
}) => {
  const state = await mock(page, "GUARDIAN", "terms-unknown");
  await openTerms(page);
  await termsAck(page).check();
  await page
    .getByRole("button", { name: "Confirm tuition", exact: true })
    .click();
  await expect(
    page.locator(".monthly-hiring").getByRole("button", { name: "Refresh enquiries", exact: true }),
  ).toBeDisabled();
  await expect(termsAck(page)).toBeDisabled();
  await expect(page.getByRole("tab",{name:/^(Enquiry progress|Requests)$/})).toBeDisabled();
  const card=page.locator('.hiring-arrangement .hiring-enquiry-fold').first();await card.locator(':scope > summary').click();await expect(card).toHaveAttribute('open','');
  await page
    .getByRole("button", { name: "Retry same decision", exact: true })
    .click();
  await expect(
    page.getByText("Tuition confirmed.",{exact:true}),
  ).toBeVisible();
  expect(state.writes).toHaveLength(2);
  expect(state.writes[1]).toEqual(state.writes[0]);
});

test("stale hiring terms refresh current version and require renewed acknowledgement", async ({
  page,
}) => {
  const state = await mock(page, "GUARDIAN", "terms-stale");
  await openTerms(page);
  await termsAck(page).check();
  await page
    .getByRole("button", { name: "Confirm tuition", exact: true })
    .click();
  await page.locator(".monthly-hiring")
    .getByRole("button", { name: "Refresh enquiries", exact: true })
    .click();
  await expect(termsAck(page)).not.toBeChecked();
  await termsAck(page).check();
  await page
    .getByRole("button", { name: "Confirm tuition", exact: true })
    .click();
  expect(state.writes.map((w) => w.body.expectedVersion)).toEqual([1, 2]);
});

test("saved hiring acceptance with a failed refresh prevents a duplicate write", async ({
  page,
}) => {
  const state = await mock(page, "GUARDIAN", "terms-saved-refresh");
  await openTerms(page);
  await termsAck(page).check();
  await page
    .getByRole("button", { name: "Confirm tuition", exact: true })
    .click();
  await expect(
    page.getByText(/saved, but current details could not be loaded/),
  ).toBeVisible();
  await expect(page.getByRole("button",{name:"Confirm tuition",exact:true})).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
});

 test("Hindi complete interface — नियुक्ति सारांश और शर्तें", async ({ page }) => {
 await chooseHindi(page);
 await mock(page);
 await page.goto("/dashboard");
 await checkHindi(page);
 await page.setViewportSize({ width: 360, height: 800 });
 await checkHindi(page);
 });

test("my classes shows upcoming, ongoing and completed tuitions for families and earnings for teachers", async ({ page }) => {
  const iso = (n: number) => { const d = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()) + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const item = (over: any) => ({ kind: "PLACEMENT", id: crypto.randomUUID(), state: "UPCOMING", paused: false, confirmed: true, learnerName: "Aarav", familyName: "Kavita Sharma", teacherName: "Rohan Verma", subject: "Maths", mode: "ONLINE", startedOn: iso(3), closedAt: null, createdAt: new Date().toISOString(), monthlyPaise: 300000, monthsTaught: 0, estimatedEarnedPaise: null, ...over });
  const family = { items: [item({}), item({ learnerName: "Tara", subject: "Science", state: "ONGOING", startedOn: iso(-40), monthsTaught: 2 }), item({ learnerName: "Aarav", subject: "English", state: "COMPLETED", startedOn: iso(-120), closedAt: new Date(Date.now() - 20 * 86400000).toISOString(), monthsTaught: 4 })], summary: { upcoming: 1, ongoing: 1, completed: 1, replaced: 0 }, earnings: null };
  const v = validator("TuitionClasses"); expect(v(family), JSON.stringify(v.errors)).toBe(true);
  await mock(page, "GUARDIAN");
  await page.route("**/api/v1/tuition-classes", (route) => route.fulfill({ json: family }));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard");
  const snap = page.locator(".classes-snapshot");
  await expect(snap.locator("[data-state=UPCOMING] dd")).toHaveText("1");
  await expect(snap.locator("[data-state=ONGOING] dd")).toHaveText("1");
  await expect(snap).toContainText("Starts");
  await expect(page.locator(".dashboard-nav-item").filter({ hasText: "Tuitions" }).first()).toBeVisible();
  await snap.screenshot({ path: "test-results/classes-snapshot.png" });
  await snap.getByRole("link", { name: "See all classes" }).click();
  await expect(page).toHaveURL(/\/dashboard\/classes$/);
  const pageEl = page.locator(".my-classes");
  await expect(pageEl.locator(".class-row")).toHaveCount(1);
  await expect(pageEl.locator(".class-row")).toContainText("in 3 days");
  await pageEl.getByRole("button", { name: "Ongoing (1)" }).click();
  await expect(pageEl.locator(".class-row")).toContainText("Tara · Science");
  await expect(pageEl.locator(".class-row")).toContainText("month 2");
  await pageEl.getByRole("button", { name: "Completed (1)" }).click();
  await expect(pageEl.locator(".class-row")).toContainText("Ended");
  expect((await new AxeBuilder({ page }).include(".my-classes").analyze()).violations.filter((x) => ["serious", "critical"].includes(x.impact || ""))).toEqual([]);
  await page.screenshot({ path: "test-results/my-classes-family.png", fullPage: true, style: "nextjs-portal{display:none!important}" });
  await page.unrouteAll();
  const teacher = { items: [item({ state: "ONGOING", startedOn: iso(-60), monthsTaught: 3, estimatedEarnedPaise: 900000 })], summary: { upcoming: 0, ongoing: 1, completed: 0, replaced: 0 }, earnings: { monthlyIncomePaise: 300000, estimatedEarnedPaise: 900000 } };
  expect(v(teacher), JSON.stringify(v.errors)).toBe(true);
  await mock(page, "TEACHER");
  await page.route("**/api/v1/tuition-classes", (route) => route.fulfill({ json: teacher }));
  await page.goto("/dashboard/classes");
  await expect(page.locator(".my-classes .admin-kpi")).toHaveCount(5);
  await expect(page.locator(".my-classes")).toContainText("₹9,000");
  await expect(page.locator(".my-classes")).toContainText("not a payment record");
  await page.locator(".my-classes").getByRole("button", { name: "Ongoing (1)" }).click();
  await expect(page.locator(".my-classes .class-row")).toContainText("Est. earned ₹9,000");
  await page.screenshot({ path: "test-results/my-classes-teacher.png", fullPage: true, style: "nextjs-portal{display:none!important}" });
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("get started guides a new guardian to the next step with an animated journey", async ({ page }) => {
  await mock(page, "GUARDIAN");
  const child = { id: ids.child, guardianId: crypto.randomUUID(), alias: "Mira", grade: 8, board: "CBSE", studentAccountId: null, version: 1, studentAccessRevokedAt: null, schoolName: "Synthetic school", schoolSubjects: ["Maths"], educationStage: "SCHOOL", earlyYearsLevel: null, courseName: null, university: null, studyYear: null, guardianVerificationId: null, learningManagementMode: "GUARDIAN_ONLY", learningManagementVersion: 1 };
  await page.route("**/api/v1/children", (route) => route.fulfill({ json: { items: [child] } }));
  await page.route("**/api/v1/guardian-verifications?limit=50", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route(`**/api/v1/children/${ids.child}/learning-spaces`, (route) => route.fulfill({ json: { learner: {}, spaces: [], version: 0 } }));
  await page.route("**/api/v1/tuition-classes", (route) => route.fulfill({ json: { items: [], summary: { upcoming: 0, ongoing: 0, completed: 0, replaced: 0 }, earnings: null } }));
  await page.route("**/api/v1/direct-enquiries?**", (route) => route.fulfill({ json: { items: [], counts: {}, nextCursor: null } }));
  await page.addInitScript(() => { if (!sessionStorage.getItem("guide-reset")) { localStorage.removeItem("bcs.get-started.hidden"); sessionStorage.setItem("guide-reset", "1"); } });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/dashboard");
  const guide = page.locator(".get-started");
  await expect(guide.getByRole("heading", { name: "Get started" })).toBeVisible();
  await expect(guide.locator(".get-started-list li")).toHaveCount(6);
  await expect(guide.locator(".get-started-list li[data-state=done]")).toHaveCount(3);
  const current = guide.locator(".get-started-list li[data-state=current]");
  await expect(current).toContainText("Choose subjects");
  await expect(current.getByRole("link", { name: "Choose Mira's subjects" })).toHaveAttribute("href", `/dashboard/learning-preferences?learner=${ids.child}`);
  await expect(guide.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
  // The journey plays through and settles on the current step.
  await expect(guide.locator(".journey-node[data-current]")).toContainText("Choose subjects");
  await expect(guide.locator(".journey")).toHaveAttribute("data-settled", "true", { timeout: 15000 });
  await expect(guide.locator(".journey-caption")).toContainText("Step 3");
  await expect(guide.locator(".get-started-error")).toHaveCount(0);
  expect((await new AxeBuilder({ page }).include(".get-started").analyze()).violations.filter((x) => ["serious", "critical"].includes(x.impact || ""))).toEqual([]);
  await guide.screenshot({ path: "test-results/get-started.png" });
  await guide.getByRole("button", { name: "Hide" }).click();
  await expect(page.locator(".get-started")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Show the guide" })).toBeVisible();
  await page.getByRole("button", { name: "Show the guide" }).click();
  await expect(page.locator(".get-started")).toBeVisible();
  // After the first visit the walkthrough does not replay by itself.
  await expect(page.locator(".journey")).toHaveAttribute("data-settled", "true", { timeout: 1000 });
  await expect(page.locator(".journey-caption")).toContainText("Step 3");
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(page.locator(".journey")).not.toHaveAttribute("data-settled", "true");
  await expect(page.locator(".journey")).toHaveAttribute("data-settled", "true", { timeout: 15000 });
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator(".get-started").screenshot({ path: "test-results/get-started-mobile.png" });
});

test("my children shows one card per child with what is missing and direct links", async ({ page }) => {
  await mock(page, "GUARDIAN");
  const base = { guardianId: crypto.randomUUID(), board: "CBSE", version: 1, studentAccessRevokedAt: null, schoolName: "Synthetic school", schoolSubjects: ["Maths", "Science"], educationStage: "SCHOOL", earlyYearsLevel: null, courseName: null, university: null, studyYear: null, guardianVerificationId: null, learningManagementVersion: 1 };
  const mira = { ...base, id: ids.child, alias: "Mira", grade: 8, studentAccountId: crypto.randomUUID(), learningManagementMode: "SHARED" };
  const kabir = { ...base, id: crypto.randomUUID(), alias: "Kabir", grade: 6, studentAccountId: null, learningManagementMode: "GUARDIAN_ONLY" };
  await page.route("**/api/v1/children", (route) => route.fulfill({ json: { items: [mira, kabir] } }));
  await page.route("**/api/v1/children/*/learning-spaces", (route) => route.fulfill({ json: { learner: {}, spaces: route.request().url().includes(ids.child) ? [{ subject: "Maths" }, { subject: "Science" }] : [], version: 1 } }));
  await page.route("**/api/v1/tuition-classes", (route) => route.fulfill({ json: { items: [{ kind: "PLACEMENT", id: crypto.randomUUID(), state: "ONGOING", paused: false, confirmed: true, learnerName: "Mira", familyName: "Synthetic guardian", teacherName: "Rohan Verma", subject: "Maths", mode: "ONLINE", startedOn: "2026-11-01", closedAt: null, createdAt: new Date().toISOString(), monthlyPaise: 300000, monthsTaught: 2, estimatedEarnedPaise: null }], summary: { upcoming: 0, ongoing: 1, completed: 0, replaced: 0 }, earnings: null } }));
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/dashboard/children");
  await expect(page.locator(".dashboard-nav-item.is-active").first()).toContainText("My children");
  await expect(page.locator(".tuitions-hub a[aria-current=page]")).toContainText("All children");
  const cards = page.locator(".my-child");
  await expect(cards).toHaveCount(2);
  const m = page.getByRole("article", { name: "Mira" }), k = page.getByRole("article", { name: "Kabir" });
  await expect(m.locator(".status-badge")).toHaveText("Ready");
  await expect(m).toContainText("1 ongoing · 0 upcoming");
  await expect(m).toContainText("You decide together");
  await expect(m).toContainText("Active");
  await expect(k.locator(".status-badge")).toHaveText("Needs subjects");
  await expect(k.getByRole("link", { name: "Subjects" })).toHaveAttribute("data-todo", "true");
  await expect(k.getByRole("link", { name: "Subjects" })).toHaveAttribute("href", `/dashboard/learning-preferences?learner=${kabir.id}`);
  await expect(k.getByRole("link", { name: "Find a teacher for Kabir" })).toHaveAttribute("href", `/teachers?learner=${kabir.id}`);
  await expect(page.getByRole("link", { name: "Register a new child" })).toHaveAttribute("href", "/guardian-verification");
  expect((await new AxeBuilder({ page }).include(".dashboard-content").analyze()).violations.filter((x) => ["serious", "critical"].includes(x.impact || ""))).toEqual([]);
  await page.locator(".dashboard-content").screenshot({ path: "test-results/my-children.png" });
  const labels = await page.getByRole("navigation", { name: "Dashboard", exact: true }).locator(".dashboard-nav-row > a").allTextContents();
  expect(labels.map((l) => l.trim())).toEqual(["Overview", "Notifications", "My children", "Tuitions", "Find a teacher", "Account"]);
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("how it works explains the six parent steps and the words we use, in English and Hindi", async ({ page }) => {
  await page.goto("/how-it-works");
  await expect(page.getByRole("heading", { name: "How it works", exact: true })).toBeVisible();
  await expect(page.locator(".how-it-works-steps li")).toHaveCount(6);
  await expect(page.locator(".how-it-works-words dt")).toHaveText(["Request", "Tuition", "Class"]);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include(".how-it-works").analyze()).violations).toEqual([]);
  await chooseHindi(page); await page.goto("/how-it-works"); await checkHindi(page);
});
